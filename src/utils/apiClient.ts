import type { BodyProfile, TryOnCritique, WardrobeItem } from '../types/wardrobe';
import { splitDataUrl } from './imageUtils';

export interface ScanApiResult {
  item_name?: string;
  main_category?: string;
  sub_category?: string;
  color_palette?: string;
  color_hex?: string;
  pattern_material?: string;
  aesthetic_vibe?: string[];
  warmth_level?: string;
}

export interface TryOnApiResult {
  critique: TryOnCritique;
  generatedImageUrl: string | null;
  tryOnImageError: string | null;
}

export async function parseJsonSafely<T>(response: Response): Promise<{
  isHtmlFallback: boolean;
  data: T | null;
  errorMessage?: string;
}> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<')
  ) {
    return {
      isHtmlFallback: true,
      data: null,
      errorMessage: 'API route returned HTML instead of JSON (standalone static/APK environment).',
    };
  }

  try {
    const parsed = JSON.parse(trimmed || '{}') as T & { error?: string };
    if (!response.ok) {
      return {
        isHtmlFallback: false,
        data: null,
        errorMessage: parsed.error || `Request failed with status ${response.status}`,
      };
    }
    return { isHtmlFallback: false, data: parsed };
  } catch {
    return {
      isHtmlFallback: false,
      data: null,
      errorMessage: `Unexpected server response (${response.status}).`,
    };
  }
}

function getApiBaseUrl(): string {
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!envBase) return '';
  return envBase.replace(/\/+$/, '');
}

function getBuildTimeGeminiKey(): string | null {
  const key = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

async function resolveImageToInlineData(
  src?: string,
): Promise<{ mimeType: string; data: string } | null> {
  if (!src) return null;
  const split = splitDataUrl(src);
  if (split) {
    return { mimeType: split.mimeType, data: split.base64 };
  }

  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Failed converting asset blob'));
      reader.readAsDataURL(blob);
    });
    const parsed = splitDataUrl(dataUrl);
    return parsed ? { mimeType: parsed.mimeType, data: parsed.base64 } : null;
  } catch {
    return null;
  }
}

export const TEXT_MULTIMODAL_MODELS = [
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

export const IMAGE_SYNTHESIS_MODELS = [
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
] as const;

export function isModelUnavailableError(status: number, message: string): boolean {
  if (status === 404) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('no longer available') ||
    lower.includes('is not found') ||
    lower.includes('not supported for generatecontent') ||
    lower.includes('deprecated') ||
    (status === 400 && lower.includes('model'))
  );
}

export function isTransientOverloadError(status: number, message: string): boolean {
  if (status === 503 || status === 502 || status === 504) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('try again later') ||
    lower.includes('unavailable')
  );
}

export function extractJsonFromModelText<T = Record<string, unknown>>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}') as T;
}

interface GeminiGenerateContentPayload {
  error?: { message?: string };
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: { data?: string; mimeType?: string };
      }>;
    };
  }>;
}

function waitMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function postGeminiWithModelFallback(
  apiKey: string,
  models: readonly string[],
  body: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
  retryDelayMs = 400,
  timeoutMs = 22000,
): Promise<GeminiGenerateContentPayload> {
  let lastErrorMessage = 'Gemini API request failed.';

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    let response: Response;
    try {
      response = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(body),
        },
        timeoutMs,
        fetchImpl,
      );
    } catch (err) {
      lastErrorMessage = err instanceof Error ? err.message : 'Network error calling Gemini.';
      if (i < models.length - 1) {
        await waitMs(retryDelayMs);
        continue;
      }
      throw new Error(lastErrorMessage);
    }

    const rawText = await response.text();
    let payload: GeminiGenerateContentPayload = {};
    try {
      payload = JSON.parse(rawText || '{}') as GeminiGenerateContentPayload;
    } catch {
      lastErrorMessage = `Unexpected Gemini response (${response.status}).`;
      if (i < models.length - 1 && (response.status === 404 || response.status >= 500)) {
        await waitMs(retryDelayMs);
        continue;
      }
      throw new Error(lastErrorMessage);
    }

    if (response.ok) {
      return payload;
    }

    lastErrorMessage = payload.error?.message || `Gemini API failed (${response.status}).`;

    if (
      i < models.length - 1 &&
      (isModelUnavailableError(response.status, lastErrorMessage) ||
        isTransientOverloadError(response.status, lastErrorMessage))
    ) {
      await waitMs(retryDelayMs);
      continue;
    }

    throw new Error(lastErrorMessage);
  }

  throw new Error(lastErrorMessage);
}

async function scanViaDirectGeminiRest(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
): Promise<ScanApiResult> {
  const promptText = [
    'Analyze this single fashion item or accessory for a Gen Z / Gen Alpha virtual wardrobe app.',
    'Classify it into one main_category: "tops", "outerwear", "bottoms", "modest", "footwear", or "accessories".',
    'Pick the closest sub_category from modern fashion lexicon (e.g., Oversized Boxy Tee, Baby Tee, Gorpcore Outdoor Shell, Zip-Up Hoodie, Baggy Cargo Pants, Wide-Leg Denim, Pashmina Hijab, Gamis / Abaya, Retro Runners, Y2K / Bayonetta Sunglasses, Crossbody / Sling Bag).',
    'Return JSON with: item_name, main_category, sub_category, color_palette, color_hex (CSS hex), pattern_material, aesthetic_vibe (array of 2-3 tags), and warmth_level ("light", "medium", or "warm").',
  ].join(' ');

  const payload = await postGeminiWithModelFallback(apiKey, TEXT_MULTIMODAL_MODELS, {
    contents: [
      {
        parts: [
          { inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } },
          { text: promptText },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
    },
  });

  const text = payload.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? '{}';
  return extractJsonFromModelText(text) as ScanApiResult;
}

async function tryOnViaDirectGeminiRest(
  apiKey: string,
  profile: BodyProfile,
  items: WardrobeItem[],
  onProgress?: (stage: string) => void,
): Promise<TryOnApiResult> {
  onProgress?.('Step 1/2: Evaluating skin-tone harmony & fit score...');
  const profileInline = await resolveImageToInlineData(profile.photoDataUrl);
  const itemInlines = await Promise.all(items.map((item) => resolveImageToInlineData(item.imageUrl)));

  const itemDescriptions = items
    .map(
      (item, i) =>
        `${i + 1}. [${item.locker.toUpperCase()}] ${item.name} (${item.subCategory}) — Color: ${item.colorPalette}, Material: ${item.materialPattern}, Vibes: ${item.aesthetics.join(', ')}`,
    )
    .join('\n');

  const critiqueParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (profileInline) critiqueParts.push({ inlineData: profileInline });
  for (const part of itemInlines) {
    if (part) critiqueParts.push({ inlineData: part });
  }
  critiqueParts.push({
    text: [
      `You are a Gen Z / Gen Alpha virtual stylist evaluating an outfit try-on for "${profile.name}".`,
      `Skin undertone: ${profile.skinUndertone}. Style preference: ${profile.stylePreference}.`,
      `Selected pieces:\n${itemDescriptions}`,
      'Return JSON with keys: matchScore (integer 1-100), skinToneHarmony (string), stylistAdvice (string in natural Bahasa Indonesia + Gen-Z fashion terms), colorNotes (string), and visualPrompt (string describing the studio virtual try-on look).',
    ].join('\n\n'),
  });

  const critiquePayload = await postGeminiWithModelFallback(
    apiKey,
    TEXT_MULTIMODAL_MODELS,
    {
      contents: [{ parts: critiqueParts }],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    },
    fetch,
    400,
    22000,
  );

  const critiqueRaw = critiquePayload.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? '{}';
  const critiqueParsed = extractJsonFromModelText(critiqueRaw) as Partial<TryOnCritique> & {
    visualPrompt?: string;
  };

  let generatedImageUrl: string | null = null;
  let tryOnImageError: string | null = null;

  try {
    onProgress?.('Step 2/2: Rendering Virtual Try-On photo (10–25s)...');
    const vtoParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (profileInline) vtoParts.push({ inlineData: profileInline });
    for (const part of itemInlines) {
      if (part) vtoParts.push({ inlineData: part });
    }
    vtoParts.push({
      text: [
        'Edit the full-body reference photo of the person in the first image so they are wearing the exact outfit pieces provided:',
        itemDescriptions,
        `Styling direction: ${critiqueParsed.visualPrompt || 'Natural layered fit, studio editorial lighting, warm alabaster background.'}`,
        'Preserve the person face, skin tone, proportions, and natural pose faithfully while realistically layering all selected garments and accessories.',
      ].join('\n'),
    });

    const imgPayload = await postGeminiWithModelFallback(
      apiKey,
      IMAGE_SYNTHESIS_MODELS,
      {
        contents: [{ parts: vtoParts }],
        generationConfig: {
          imageConfig: {
            aspectRatio: '3:4',
          },
        },
      },
      fetch,
      400,
      35000,
    );

    const imgPart = imgPayload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (imgPart?.inlineData?.data) {
      const mime = imgPart.inlineData.mimeType || 'image/png';
      generatedImageUrl = `data:${mime};base64,${imgPart.inlineData.data}`;
    }
  } catch (err) {
    tryOnImageError = err instanceof Error ? err.message : 'Virtual Try-On image synthesis unavailable.';
  }

  return {
    critique: {
      matchScore: Math.max(1, Math.min(100, Number(critiqueParsed.matchScore) || 85)),
      skinToneHarmony: critiqueParsed.skinToneHarmony || 'Balanced palette harmony.',
      stylistAdvice: critiqueParsed.stylistAdvice || 'Clean silhouette pairing!',
      colorNotes: critiqueParsed.colorNotes || '',
    },
    generatedImageUrl,
    tryOnImageError,
  };
}

export async function requestGarmentScan(
  imageBase64: string,
  mimeType: string,
): Promise<ScanApiResult> {
  const baseUrl = getApiBaseUrl();
  const response = await fetchWithTimeout(
    `${baseUrl}/api/gemini/scan`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, mimeType }),
    },
    25000,
  );

  const parsed = await parseJsonSafely<ScanApiResult>(response);
  if (parsed.data) {
    return parsed.data;
  }

  if (parsed.isHtmlFallback) {
    const buildKey = getBuildTimeGeminiKey();
    if (buildKey) {
      return scanViaDirectGeminiRest(buildKey, imageBase64, mimeType);
    }
    throw new Error(
      'Standalone APK needs GEMINI_API_KEY (or VITE_API_BASE_URL) in GitHub Repository Secrets before building.',
    );
  }

  throw new Error(parsed.errorMessage || 'Auto-classification unavailable right now.');
}

export async function requestVirtualTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  onProgress?: (stage: string) => void,
): Promise<TryOnApiResult> {
  onProgress?.('Connecting to Virtual Stylist...');
  const baseUrl = getApiBaseUrl();
  const response = await fetchWithTimeout(
    `${baseUrl}/api/gemini/tryon`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, items }),
    },
    55000,
  );

  const parsed = await parseJsonSafely<TryOnApiResult>(response);
  if (parsed.data?.critique) {
    return parsed.data;
  }

  if (parsed.isHtmlFallback) {
    const buildKey = getBuildTimeGeminiKey();
    if (buildKey) {
      return tryOnViaDirectGeminiRest(buildKey, profile, items, onProgress);
    }
    throw new Error(
      'Standalone APK has no local /api server. Add GEMINI_API_KEY (or VITE_API_BASE_URL) in GitHub Secrets and rebuild the APK.',
    );
  }

  throw new Error(parsed.errorMessage || 'Could not generate Virtual Try-On right now.');
}
