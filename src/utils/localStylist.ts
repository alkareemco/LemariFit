import type { BodyProfile, TryOnCritique, WardrobeItem } from '../types/wardrobe';

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = hex.trim().match(/^#?([0-9A-Fa-f]{6})$/);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const lin = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function undertoneBias(skin: string): 'warm' | 'cool' | 'neutral' {
  const s = skin.toLowerCase();
  if (s.includes('warm') || s.includes('golden') || s.includes('olive') || s.includes('peach')) {
    return 'warm';
  }
  if (s.includes('cool') || s.includes('pink') || s.includes('rosy') || s.includes('blue')) {
    return 'cool';
  }
  return 'neutral';
}

function colorTemperature(hex: string): 'warm' | 'cool' | 'neutral' {
  const rgb = parseHex(hex);
  if (!rgb) return 'neutral';
  const { r, g, b } = rgb;
  if (Math.abs(r - b) < 18 && Math.abs(r - g) < 18) return 'neutral';
  return r + g * 0.35 > b + 12 ? 'warm' : 'cool';
}

function vibeOverlapScore(items: WardrobeItem[], preference: string): number {
  const pref = preference.toLowerCase();
  const tags = items.flatMap((i) => i.aesthetics.map((a) => a.toLowerCase()));
  if (tags.length === 0) return 8;
  const hits = tags.filter((t) => pref.includes(t) || t.includes(pref.split(' ')[0] || '')).length;
  return Math.min(18, 6 + hits * 4);
}

function contrastScore(items: WardrobeItem[]): number {
  const lumas = items
    .map((i) => parseHex(i.colorHex))
    .filter((x): x is { r: number; g: number; b: number } => Boolean(x))
    .map(relativeLuminance);
  if (lumas.length < 2) return 10;
  const min = Math.min(...lumas);
  const max = Math.max(...lumas);
  const spread = max - min;
  if (spread > 0.55) return 14;
  if (spread > 0.28) return 16;
  if (spread > 0.12) return 12;
  return 8;
}

function layeringScore(items: WardrobeItem[]): number {
  const hasTop = items.some((i) => i.locker === 'tops' || (i.locker === 'modest' && i.isOnePiece));
  const hasBottom = items.some((i) => i.locker === 'bottoms');
  const hasOuter = items.some((i) => i.locker === 'outerwear');
  const hasOnePiece = items.some((i) => i.locker === 'modest' && i.isOnePiece);
  if (hasOnePiece) return hasOuter ? 16 : 14;
  if (hasTop && hasBottom && hasOuter) return 18;
  if (hasTop && hasBottom) return 15;
  if (hasTop || hasBottom) return 9;
  return 6;
}

function skinHarmonyScore(items: WardrobeItem[], skin: string): {
  score: number;
  note: string;
} {
  const bias = undertoneBias(skin);
  const temps = items.map((i) => colorTemperature(i.colorHex));
  const warm = temps.filter((t) => t === 'warm').length;
  const cool = temps.filter((t) => t === 'cool').length;
  const neutral = temps.filter((t) => t === 'neutral').length;

  let score = 12;
  let note = '';

  if (bias === 'warm') {
    score = 10 + warm * 3 + neutral * 2 - cool;
    note =
      warm >= cool
        ? `Undertone hangat kamu saling mengangkat dengan nada ${warm > 0 ? 'warm/terracotta' : 'netral'} di outfit ini — kulit terlihat lebih hidup.`
        : `Ada aksen cool yang cukup kuat; coba tambah aksen emas/krem biar tetap selaras dengan undertone hangatmu.`;
  } else if (bias === 'cool') {
    score = 10 + cool * 3 + neutral * 2 - warm;
    note =
      cool >= warm
        ? `Undertone cool kamu cocok dengan palette kebiruan/abu lembut — wajah terlihat lebih cerah dan rapi.`
        : `Palette cenderung hangat; kalau mau lebih flattering, sisipkan navy, soft grey, atau lilac.`;
  } else {
    score = 12 + neutral * 2 + Math.min(warm, cool) * 2;
    note = `Undertone netral memberi fleksibilitas: kontras warna di look ini tetap seimbang tanpa mengalahkan wajah.`;
  }

  return { score: Math.max(6, Math.min(22, score)), note };
}

/**
 * Practical on-device stylist — free, unlimited, no API.
 * Scores cohesion from layering, contrast, undertone, and vibe overlap.
 */
export function buildLocalStylingCritique(
  profile: BodyProfile,
  items: WardrobeItem[],
): TryOnCritique {
  const palettes = items.map((i) => i.colorPalette).filter(Boolean).slice(0, 3);
  const styles = Array.from(new Set(items.flatMap((i) => i.aesthetics))).slice(0, 3);
  const names = items.map((i) => i.name).slice(0, 3);
  const skin = skinHarmonyScore(items, profile.skinUndertone);
  const layer = layeringScore(items);
  const contrast = contrastScore(items);
  const vibe = vibeOverlapScore(items, profile.stylePreference);

  const raw = 48 + skin.score + layer + contrast + vibe;
  const matchScore = Math.max(62, Math.min(97, Math.round(raw)));

  const occasionHint =
    items.some((i) => i.warmthLevel === 'warm')
      ? 'cocok buat AC mall / sore angin'
      : items.some((i) => i.warmthLevel === 'light')
        ? 'ringan buat aktivitas siang'
        : 'balance buat daily campus / hangout';

  const stylistAdvice = [
    `Paduan ${names.join(' + ') || 'item pilihanmu'} udah ${matchScore >= 85 ? 'solid banget' : 'cukup rapi'} buat vibe ${styles.join(' & ') || profile.stylePreference}.`,
    `Siluetnya ${layer >= 15 ? 'berlapis proporsional' : 'simpel clean'} — ${occasionHint}.`,
    matchScore < 80
      ? 'Tips cepat: samakan 1 elemen (warna ATAU texture) biar look lebih nyatu.'
      : 'Tinggal finishing aksesoris/sepatu biar makin “finished look”.',
  ].join(' ');

  return {
    matchScore,
    skinToneHarmony: skin.note,
    stylistAdvice,
    colorNotes: palettes.length
      ? `Palette aktif: ${palettes.join(', ')}.`
      : 'Balanced studio palette.',
  };
}
