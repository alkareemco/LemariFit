import { AESTHETIC_TAGS, getSubCategoriesForLocker } from '../data/taxonomy';
import type { LockerCategory } from '../types/wardrobe';

export interface LocalScanResult {
  item_name?: string;
  main_category?: string;
  sub_category?: string;
  color_palette?: string;
  color_hex?: string;
  pattern_material?: string;
  aesthetic_vibe?: string[];
  warmth_level?: string;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b]
    .map((v) => clampByte(v).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return { h: h * 360, s, l };
}

function colorDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

function nameColor(rgb: Rgb): string {
  const { h, s, l } = rgbToHsl(rgb);
  if (l < 0.12) return 'Deep Black';
  if (l > 0.9 && s < 0.12) return 'Bright White';
  if (s < 0.1) {
    if (l < 0.3) return 'Charcoal Grey';
    if (l < 0.55) return 'Cool Mid Grey';
    return 'Soft Light Grey';
  }
  if (h < 18 || h >= 345) return l < 0.35 ? 'Deep Burgundy' : l > 0.7 ? 'Soft Blush Pink' : 'Warm Red';
  if (h < 45) return l < 0.4 ? 'Rust Orange' : 'Warm Terracotta';
  if (h < 70) return l < 0.45 ? 'Mustard Gold' : 'Sunny Yellow';
  if (h < 160) return l < 0.35 ? 'Forest Green' : l > 0.65 ? 'Mint Soft' : 'Fresh Olive';
  if (h < 200) return l < 0.4 ? 'Teal Deep' : 'Aqua Soft';
  if (h < 255) return l < 0.35 ? 'Navy Blue' : l > 0.7 ? 'Sky Soft Blue' : 'Cobalt Blue';
  if (h < 290) return l < 0.4 ? 'Deep Indigo' : 'Soft Lilac';
  if (h < 330) return l < 0.4 ? 'Plum Berry' : 'Dusty Mauve';
  return 'Soft Rose';
}

function guessMaterial(rgb: Rgb, aspect: number): string {
  const { s, l } = rgbToHsl(rgb);
  if (s < 0.08 && l < 0.35) return 'Heavyweight Cotton';
  if (s < 0.12 && l > 0.7) return 'Lightweight Cotton';
  if (s > 0.45 && l > 0.45) return 'Satin Finish';
  if (aspect > 1.35) return 'Flowing Chiffon / Soft Drape';
  if (aspect < 0.75) return 'Structured Denim / Twill';
  if (l < 0.28) return 'Matte Jersey Knit';
  return 'Everyday Cotton Blend';
}

function guessAesthetics(rgb: Rgb, locker: LockerCategory): string[] {
  const { h, s, l } = rgbToHsl(rgb);
  const picks: string[] = [];

  if (locker === 'modest') picks.push('Clean Girl');
  if (s < 0.15 && l > 0.55) picks.push('Old Money', 'Clean Girl');
  else if (s < 0.2 && l < 0.35) picks.push('Acubi', 'Dark Academia');
  else if (h >= 80 && h <= 160 && s > 0.25) picks.push('Gorpcore', 'Streetwear');
  else if (h < 40 || h > 330) picks.push('Y2K', 'Coquette');
  else if (h >= 200 && h <= 260) picks.push('Streetwear', 'Skena');
  else picks.push('Streetwear', 'Blokecore');

  const unique = Array.from(new Set(picks)).filter((tag) => AESTHETIC_TAGS.includes(tag));
  while (unique.length < 2) {
    const fallback = AESTHETIC_TAGS[unique.length % AESTHETIC_TAGS.length];
    if (!unique.includes(fallback)) unique.push(fallback);
    else break;
  }
  return unique.slice(0, 3);
}

function guessWarmth(rgb: Rgb): 'light' | 'medium' | 'warm' {
  const { l } = rgbToHsl(rgb);
  if (l > 0.62) return 'light';
  if (l < 0.28) return 'warm';
  return 'medium';
}

function guessLockerAndSub(
  aspect: number,
  rgb: Rgb,
): { locker: LockerCategory; sub: string } {
  const { s, l } = rgbToHsl(rgb);

  // Tall soft silhouette → hijab / one-piece lean
  if (aspect > 1.55 && s > 0.08) {
    return { locker: 'modest', sub: getSubCategoriesForLocker('modest')[0] };
  }
  // Wide short crop → accessories / sunglasses lean
  if (aspect < 0.55) {
    return { locker: 'accessories', sub: getSubCategoriesForLocker('accessories')[0] };
  }
  // Squarish dark → outerwear
  if (aspect >= 0.85 && aspect <= 1.15 && l < 0.4) {
    return { locker: 'outerwear', sub: getSubCategoriesForLocker('outerwear')[0] };
  }
  // Tall structured → bottoms
  if (aspect > 1.25 && aspect <= 1.55 && s < 0.35) {
    return { locker: 'bottoms', sub: getSubCategoriesForLocker('bottoms')[0] };
  }
  // Very wide footwear-ish
  if (aspect < 0.7 && l < 0.55) {
    return { locker: 'footwear', sub: getSubCategoriesForLocker('footwear')[0] };
  }
  return { locker: 'tops', sub: getSubCategoriesForLocker('tops')[0] };
}

async function loadImageData(dataUrl: string): Promise<ImageData | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 220;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(ctx.getImageData(0, 0, width, height));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function extractDominantRgb(imageData: ImageData): { rgb: Rgb; aspect: number } {
  const { data, width, height } = imageData;
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();

  // Sample center crop to ignore bedsheet/floor edges
  const x0 = Math.floor(width * 0.18);
  const x1 = Math.floor(width * 0.82);
  const y0 = Math.floor(height * 0.12);
  const y1 = Math.floor(height * 0.88);

  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * width + x) * 4;
      const a = data[i + 3];
      if (a < 180) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const { s, l } = rgbToHsl({ r, g, b });
      // Skip near-white background and near-black shadows
      if (l > 0.92 || l < 0.04) continue;
      if (s < 0.04 && l > 0.78) continue;

      const key = `${r >> 4}_${g >> 4}_${b >> 4}`;
      const prev = buckets.get(key);
      if (prev) {
        prev.count += 1;
        prev.r += r;
        prev.g += g;
        prev.b += b;
      } else {
        buckets.set(key, { count: 1, r, g, b });
      }
    }
  }

  let best = { count: 0, r: 80, g: 80, b: 90 };
  for (const bucket of buckets.values()) {
    if (bucket.count > best.count) best = bucket;
  }

  const rgb =
    best.count > 0
      ? {
          r: best.r / best.count,
          g: best.g / best.count,
          b: best.b / best.count,
        }
      : { r: 80, g: 80, b: 90 };

  return {
    rgb: { r: clampByte(rgb.r), g: clampByte(rgb.g), b: clampByte(rgb.b) },
    aspect: height / Math.max(1, width),
  };
}

/**
 * On-device garment analysis — no API key, no quota, unlimited.
 * Uses center-crop color clustering + silhouette heuristics.
 */
export async function scanGarmentLocally(
  imageBase64: string,
  mimeType: string = 'image/jpeg',
): Promise<LocalScanResult> {
  const dataUrl = imageBase64.startsWith('data:')
    ? imageBase64
    : `data:${mimeType};base64,${imageBase64}`;

  const imageData = await loadImageData(dataUrl);
  const fallbackRgb: Rgb = { r: 55, g: 65, b: 81 };
  const { rgb, aspect } = imageData
    ? extractDominantRgb(imageData)
    : { rgb: fallbackRgb, aspect: 1.1 };

  const { locker, sub } = guessLockerAndSub(aspect, rgb);
  const colorPalette = nameColor(rgb);
  const colorHex = rgbToHex(rgb);
  const pattern = guessMaterial(rgb, aspect);
  const aesthetics = guessAesthetics(rgb, locker);
  const warmth = guessWarmth(rgb);

  return {
    item_name: `${colorPalette} ${sub}`,
    main_category: locker,
    sub_category: sub,
    color_palette: colorPalette,
    color_hex: colorHex,
    pattern_material: pattern,
    aesthetic_vibe: aesthetics,
    warmth_level: warmth,
  };
}

export function localScanConfidenceHint(result: LocalScanResult): string {
  const hex = result.color_hex || '#1F2937';
  return `Scan lokal gratis · warna dominan ${hex} · tanpa kuota API`;
}

export function rgbDistanceForTests(a: Rgb, b: Rgb): number {
  return colorDistance(a, b);
}
