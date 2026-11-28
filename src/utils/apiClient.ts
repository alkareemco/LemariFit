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

async function scanViaDirectGeminiRest(
  apiKey: string,
  imageBase64: string,
  mimeType: string,
): Promise<ScanApiResult> {
  const endpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
  const promptText = [
    'Analyze this single fashion item or accessory for a Gen Z / Gen Alpha virtual wardrobe app.',
    'Classify it into one main_category: "tops", "outerwear", "bottoms", "modest", "footwear", or "accessories".',
    'Pick the closest sub_category from modern fashion lexicon (e.g., Oversized Boxy Tee, Baby Tee, Gorpcore Outdoor Shell, Zip-Up Hoodie, Baggy Cargo Pants, Wide-Leg Denim, Pashmina Hijab, Gamis / Abaya, Retro Runners, Y2K / Bayonetta Sunglasses, Crossbody / Sling Bag).',
    'Return JSON with: item_name, main_category, sub_category, color_palette, color_hex (CSS hex), pattern_material, aesthetic_vibe (array of 2-3 tags), and warmth_level ("light", "medium", or "warm").',
  ].join(' ');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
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
    }),
  });

  const payload = (await response.json()) as {
    error?: { message?: string };
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  if (!response.ok) {
    throw new Error(payload.error?.message || `Gemini API failed (${response.status}).`);
  }

  const text = payload.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? '{}';
  return JSON.parse(text.trim()) as ScanApiResult;
}

async function tryOnViaDirectGeminiRest(
  apiKey: string,
  profile: BodyProfile,
  items: WardrobeItem[],
): Promise<TryOnApiResult> {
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

  const critiqueEndpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
  const critiqueRes = await fetch(critiqueEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts: critiqueParts }],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    }),
  });

  const critiquePayload = (await critiqueRes.json()) as {
    error?: { message?: string };
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  if (!critiqueRes.ok) {
    throw new Error(critiquePayload.error?.message || `Gemini critique failed (${critiqueRes.status}).`);
  }

  const critiqueRaw = critiquePayload.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? '{}';
  const critiqueParsed = JSON.parse(critiqueRaw.trim()) as TryOnCritique;

  let generatedImageUrl: string | null = null;
  let tryOnImageError: string | null = null;

  try {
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

    const imageEndpoint =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent';
    const imgRes = await fetch(imageEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: vtoParts }],
      }),
    });

    const imgPayload = (await imgRes.json()) as {
      error?: { message?: string };
      candidates?: Array<{
        content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
      }>;
    };

    if (!imgRes.ok) {
      throw new Error(imgPayload.error?.message || `Image synthesis failed (${imgRes.status}).`);
    }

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
  const response = await fetch(`${baseUrl}/api/gemini/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });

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
): Promise<TryOnApiResult> {
  const baseUrl = getApiBaseUrl();
  const response = await fetch(`${baseUrl}/api/gemini/tryon`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile, items }),
  });

  const parsed = await parseJsonSafely<TryOnApiResult>(response);
  if (parsed.data?.critique) {
    return parsed.data;
  }

  if (parsed.isHtmlFallback) {
    const buildKey = getBuildTimeGeminiKey();
    if (buildKey) {
      return tryOnViaDirectGeminiRest(buildKey, profile, items);
    }
    throw new Error(
      'Standalone APK has no local /api server. Add GEMINI_API_KEY (or VITE_API_BASE_URL) in GitHub Secrets and rebuild the APK.',
    );
  }

  throw new Error(parsed.errorMessage || 'Could not generate Virtual Try-On right now.');
}
