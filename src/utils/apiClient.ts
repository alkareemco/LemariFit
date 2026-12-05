import type { BodyProfile, TryOnCritique, WardrobeItem } from '../types/wardrobe';
import { downscaleDataUrl, splitDataUrl } from './imageUtils';
import { renderHfGenerativeTryOn } from './hfTryOn';
import { renderLocalPoseTryOn } from './localBodyTryOn';
import { renderStudioTryOnComposite } from './studioComposite';
import { buildTryOnCacheKey } from './wardrobeRules';

export type TryOnVisualMode = 'hf-diffusion' | 'local-pose' | 'studio-board';

const tryOnVisualCache = new Map<
  string,
  {
    generatedImageUrl: string | null;
    tryOnImageError: string | null;
    isCompositeFallback: boolean;
    visualSource: 'hf-diffusion' | 'local-pose' | 'studio-board';
  }
>();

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
  isCompositeFallback?: boolean;
  visualSource?: 'hf-diffusion' | 'local-pose' | 'studio-board';
}

export interface TryOnRequestOptions {
  onProgress?: (stage: string) => void;
  onCritiqueReady?: (critique: TryOnCritique) => void;
  visualMode?: TryOnVisualMode;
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
  maxDimension: number = 480,
): Promise<{ mimeType: string; data: string } | null> {
  if (!src) return null;

  let dataUrl = src;
  if (!splitDataUrl(src)) {
    try {
      const res = await fetch(src);
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(new Error('Failed converting asset blob'));
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }

  const shrunk = await downscaleDataUrl(dataUrl, maxDimension, 0.72);
  const parsed = splitDataUrl(shrunk);
  return parsed ? { mimeType: parsed.mimeType, data: parsed.base64 } : null;
}

export const TEXT_MULTIMODAL_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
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
  const rawDataUrl = `data:${mimeType || 'image/jpeg'};base64,${imageBase64}`;
  const shrunk = await downscaleDataUrl(rawDataUrl, 640, 0.78);
  const shrunkParsed = splitDataUrl(shrunk);

  const promptText = [
    'Analyze this single fashion item or accessory photographed by the user for a virtual wardrobe app.',
    'Focus ONLY on the garment/item itself and ignore any bedsheet, floor, hanger, wall, or room background.',
    'Classify it into one main_category: "tops", "outerwear", "bottoms", "modest", "footwear", or "accessories".',
    'Pick the closest sub_category (e.g., Oversized Boxy Tee, Baby Tee, Gorpcore Outdoor Shell, Zip-Up Hoodie, Baggy Cargo Pants, Wide-Leg Denim, Pashmina Hijab, Square / Segi Empat Hijab, Bergo / Instant Hijab, Gamis / Abaya, Baseball Cap / Beanie, Retro Runners, Y2K / Bayonetta Sunglasses, Crossbody / Sling Bag).',
    'Return JSON with: item_name (descriptive short name), main_category, sub_category, color_palette (accurate shade name), color_hex (exact dominant CSS hex color of the garment only), pattern_material (exact visible fabric or motif), aesthetic_vibe (array of 2-3 tags), and warmth_level ("light", "medium", or "warm").',
  ].join(' ');

  const payload = await postGeminiWithModelFallback(
    apiKey,
    TEXT_MULTIMODAL_MODELS,
    {
      contents: [
        {
          parts: [
            {
              inlineData: {
                mimeType: shrunkParsed?.mimeType || mimeType || 'image/jpeg',
                data: shrunkParsed?.base64 || imageBase64,
              },
            },
            { text: promptText },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    },
    fetch,
    400,
    28000,
  );

  const text = payload.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? '{}';
  return extractJsonFromModelText(text) as ScanApiResult;
}

async function buildLocalVisualResult(
  profile: BodyProfile,
  items: WardrobeItem[],
  critique: TryOnCritique,
  visualMode: TryOnVisualMode,
  onProgress?: (stage: string) => void,
): Promise<{
  generatedImageUrl: string | null;
  tryOnImageError: string | null;
  isCompositeFallback: boolean;
  visualSource: 'hf-diffusion' | 'local-pose' | 'studio-board';
}> {
  const cacheKey = buildTryOnCacheKey(profile, items, visualMode);
  const cached = tryOnVisualCache.get(cacheKey);
  if (cached && cached.generatedImageUrl && (cached.visualSource === visualMode || visualMode === 'local-pose' || visualMode === 'studio-board')) {
    onProgress?.('Memuat hasil tersimpan (hemat kuota)...');
    return cached;
  }

  const rememberResult = (res: {
    generatedImageUrl: string | null;
    tryOnImageError: string | null;
    isCompositeFallback: boolean;
    visualSource: 'hf-diffusion' | 'local-pose' | 'studio-board';
  }) => {
    if (res.generatedImageUrl) {
      if (tryOnVisualCache.size >= 24) {
        const oldestKey = tryOnVisualCache.keys().next().value;
        if (oldestKey) tryOnVisualCache.delete(oldestKey);
      }
      tryOnVisualCache.set(cacheKey, res);
    }
    return res;
  };

  if (visualMode === 'studio-board') {
    onProgress?.('Composing 3:4 Studio Fit Board on device...');
    const boardUrl = await renderStudioTryOnComposite(profile, items, critique);
    return rememberResult({
      generatedImageUrl: boardUrl,
      tryOnImageError: null,
      isCompositeFallback: true,
      visualSource: 'studio-board',
    });
  }

  let hfFallbackReason: string | null = null;
  if (visualMode === 'hf-diffusion') {
    try {
      const itemSummary = items.map((i) => i.name).slice(0, 3).join(', ');
      onProgress?.(`Menghubungkan Qwen & HF AI untuk ${itemSummary}...`);
      const hfResult = await renderHfGenerativeTryOn(profile, items, onProgress);
      return rememberResult({
        generatedImageUrl: hfResult.imageUrl,
        tryOnImageError: hfResult.notice,
        isCompositeFallback: false,
        visualSource: 'hf-diffusion',
      });
    } catch (err) {
      hfFallbackReason =
        err instanceof Error ? err.message : 'Server cloud sedang penuh — dialihkan ke Local Neural AI (Unlimited).';
    }
  }

  onProgress?.('Menjalankan Local Neural AI (Unlimited, tanpa kuota)...');
  const poseResult = await renderLocalPoseTryOn(profile, items, { onProgress });
  if (poseResult.imageUrl && poseResult.poseDetected) {
    return rememberResult({
      generatedImageUrl: poseResult.imageUrl,
      tryOnImageError: hfFallbackReason || null,
      isCompositeFallback: false,
      visualSource: 'local-pose',
    });
  }

  // Automatic fallback to Studio Fit Board if photo had no clear full-body pose
  const boardUrl = await renderStudioTryOnComposite(profile, items, critique);
  return rememberResult({
    generatedImageUrl: boardUrl,
    tryOnImageError:
      hfFallbackReason ||
      'No full-body pose detected in portrait — rendered Studio Fit Board instead.',
    isCompositeFallback: true,
    visualSource: 'studio-board',
  });
}

async function tryOnViaDirectGeminiRest(
  apiKey: string,
  profile: BodyProfile,
  items: WardrobeItem[],
  options: TryOnRequestOptions = {},
): Promise<TryOnApiResult> {
  const { onProgress, onCritiqueReady, visualMode = 'hf-diffusion' } = options;
  onProgress?.('Step 1/2: Analyzing outfit & skin-tone harmony...');

  const [profileInline, ...itemInlines] = await Promise.all([
    resolveImageToInlineData(profile.photoDataUrl, 480),
    ...items.slice(0, 6).map((item) => resolveImageToInlineData(item.imageUrl, 360)),
  ]);

  const itemDescriptions = items
    .map(
      (item, i) =>
        `${i + 1}. [${item.locker.toUpperCase()}] ${item.name} (${item.subCategory}) — Color: ${item.colorPalette}, Material: ${item.materialPattern}, Vibes: ${item.aesthetics.join(', ')}`,
    )
    .join('\n');

  const critiquePrompt = [
    `You are a Gen Z / Gen Alpha virtual stylist evaluating an outfit try-on for "${profile.name}".`,
    `Skin undertone: ${profile.skinUndertone}. Style preference: ${profile.stylePreference}.`,
    `Selected pieces:\n${itemDescriptions}`,
    'Return JSON with keys: matchScore (percentage integer 0-100, e.g. 75-96 when cohesive, never return single-digit 0-9 out of 10), skinToneHarmony (string), stylistAdvice (string in natural Bahasa Indonesia + Gen-Z fashion terms), and colorNotes (string).',
  ].join('\n\n');

  const critiqueParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (profileInline) critiqueParts.push({ inlineData: profileInline });
  for (const part of itemInlines) {
    if (part) critiqueParts.push({ inlineData: part });
  }
  critiqueParts.push({ text: critiquePrompt });

  let critiquePayload: GeminiGenerateContentPayload;
  try {
    critiquePayload = await postGeminiWithModelFallback(
      apiKey,
      TEXT_MULTIMODAL_MODELS,
      {
        contents: [{ parts: critiqueParts }],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      },
      fetch,
      300,
      35000,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    const isUploadTimeout =
      message.toLowerCase().includes('timed out') ||
      message.toLowerCase().includes('network') ||
      message.toLowerCase().includes('high demand');
    if (!isUploadTimeout) {
      throw err;
    }

    onProgress?.('Step 1/2: Switching to fast styling analysis...');
    critiquePayload = await postGeminiWithModelFallback(
      apiKey,
      TEXT_MULTIMODAL_MODELS,
      {
        contents: [{ parts: [{ text: critiquePrompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      },
      fetch,
      300,
      18000,
    );
  }

  const critiqueRaw = critiquePayload.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? '{}';
  const critiqueParsed = extractJsonFromModelText(critiqueRaw) as Partial<TryOnCritique>;

  const critique: TryOnCritique = {
    matchScore: Math.max(1, Math.min(100, Number(critiqueParsed.matchScore) || 85)),
    skinToneHarmony: critiqueParsed.skinToneHarmony || 'Balanced palette harmony.',
    stylistAdvice: critiqueParsed.stylistAdvice || 'Clean silhouette pairing!',
    colorNotes: critiqueParsed.colorNotes || '',
  };

  onCritiqueReady?.(critique);

  const visual = await buildLocalVisualResult(profile, items, critique, visualMode, onProgress);

  return {
    critique,
    generatedImageUrl: visual.generatedImageUrl,
    tryOnImageError: visual.tryOnImageError,
    isCompositeFallback: visual.isCompositeFallback,
    visualSource: visual.visualSource,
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

function buildOfflineStylingCritique(
  profile: BodyProfile,
  items: WardrobeItem[],
): TryOnCritique {
  const palettes = items.map((i) => i.colorPalette).filter(Boolean).slice(0, 3).join(', ');
  const styles = Array.from(new Set(items.flatMap((i) => i.aesthetics))).slice(0, 3).join(' & ');
  const summaryNames = items.map((i) => i.name).slice(0, 3).join(' + ');

  return {
    matchScore: 87,
    skinToneHarmony: `Kombinasi warna ${palettes || 'netral lembut'} selaras dengan ${profile.skinUndertone} undertone milik ${profile.name} sehingga wajah terlihat lebih cerah dan seimbang.`,
    stylistAdvice: `Vibe ${styles || profile.stylePreference} dari paduan ${summaryNames} ini udah solid banget—siluetnya proporsional dan rapi buat daily look maupun hangout.`,
    colorNotes: palettes || 'Balanced studio palette',
  };
}

export async function requestVirtualTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  options: TryOnRequestOptions = {},
): Promise<TryOnApiResult> {
  const { onProgress, onCritiqueReady, visualMode = 'hf-diffusion' } = options;
  const itemSummary = items.map((i) => i.name).slice(0, 3).join(', ');
  onProgress?.(`Menganalisis harmoni warna & memadukan ${itemSummary}...`);
  const baseUrl = getApiBaseUrl();

  const critiquePromise = (async (): Promise<{
    critique: TryOnCritique;
    note: string | null;
    htmlFallback: boolean;
  }> => {
    try {
      const response = await fetchWithTimeout(
        `${baseUrl}/api/gemini/tryon`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profile, items }),
        },
        14000,
      );

      const parsed = await parseJsonSafely<TryOnApiResult>(response);
      if (parsed.data?.critique) {
        onCritiqueReady?.(parsed.data.critique);
        return { critique: parsed.data.critique, note: null, htmlFallback: false };
      }
      if (parsed.isHtmlFallback) {
        return {
          critique: buildOfflineStylingCritique(profile, items),
          note: null,
          htmlFallback: true,
        };
      }
      return {
        critique: buildOfflineStylingCritique(profile, items),
        note: parsed.errorMessage
          ? `Stylist critique switched to offline styling notes (${parsed.errorMessage}).`
          : null,
        htmlFallback: false,
      };
    } catch {
      return {
        critique: buildOfflineStylingCritique(profile, items),
        note: null,
        htmlFallback: false,
      };
    }
  })();

  if (visualMode === 'studio-board') {
    const critiqueRes = await critiquePromise;
    if (critiqueRes.htmlFallback) {
      const buildKey = getBuildTimeGeminiKey();
      if (buildKey) {
        return tryOnViaDirectGeminiRest(buildKey, profile, items, options);
      }
    }
    onCritiqueReady?.(critiqueRes.critique);
    const visual = await buildLocalVisualResult(
      profile,
      items,
      critiqueRes.critique,
      visualMode,
      onProgress,
    );
    return {
      critique: critiqueRes.critique,
      generatedImageUrl: visual.generatedImageUrl,
      tryOnImageError: visual.tryOnImageError ?? critiqueRes.note,
      isCompositeFallback: visual.isCompositeFallback,
      visualSource: visual.visualSource,
    };
  }

  // Launch HF AI / Local Neural AI immediately at t=0 without waiting on critique text latency
  const placeholderCritique = buildOfflineStylingCritique(profile, items);
  const [critiqueRes, visual] = await Promise.all([
    critiquePromise,
    buildLocalVisualResult(profile, items, placeholderCritique, visualMode, onProgress),
  ]);

  let finalCritique = critiqueRes.critique;
  if (critiqueRes.htmlFallback) {
    const buildKey = getBuildTimeGeminiKey();
    if (buildKey) {
      // Reuse direct REST critique while keeping already-rendered visual image
      try {
        const directRes = await tryOnViaDirectGeminiRest(buildKey, profile, items, {
          ...options,
          visualMode: 'studio-board',
        });
        finalCritique = directRes.critique;
      } catch {
        // Keep offline styling critique cleanly
      }
    }
  }

  onCritiqueReady?.(finalCritique);
  return {
    critique: finalCritique,
    generatedImageUrl: visual.generatedImageUrl,
    tryOnImageError: visual.tryOnImageError ?? critiqueRes.note,
    isCompositeFallback: visual.isCompositeFallback,
    visualSource: visual.visualSource,
  };
}
