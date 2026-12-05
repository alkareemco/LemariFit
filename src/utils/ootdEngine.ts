import type { OotdRecommendation, WardrobeItem } from '../types/wardrobe';

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickBySeed<T>(items: T[], seed: number, offset: number): T | null {
  if (items.length === 0) return null;
  const idx = (seed + offset) % items.length;
  return items[idx];
}

function buildPairingRationale(
  top: WardrobeItem | null,
  outer: WardrobeItem | null,
  bottom: WardrobeItem | null,
  footwear: WardrobeItem | null,
): { headline: string; rationale: string; dominantVibe: string } {
  const vibes = new Map<string, number>();
  for (const item of [top, outer, bottom, footwear]) {
    if (!item) continue;
    for (const tag of item.aesthetics) {
      vibes.set(tag, (vibes.get(tag) ?? 0) + 1);
    }
  }
  let dominantVibe = 'Effortless Street';
  let bestCount = 0;
  for (const [tag, count] of vibes.entries()) {
    if (count > bestCount) {
      bestCount = count;
      dominantVibe = tag;
    }
  }

  if (top && top.isOnePiece) {
    const outerNote = outer ? ` layered with ${outer.colorPalette} ${outer.subCategory}` : '';
    const shoeNote = footwear ? ` grounded by ${footwear.subCategory}` : '';
    return {
      headline: `${dominantVibe} One-Piece Silhouette`,
      rationale: `Fluid drape pairing: ${top.colorPalette} ${top.subCategory}${outerNote}${shoeNote}.`,
      dominantVibe,
    };
  }

  if (top && bottom && outer) {
    return {
      headline: `${dominantVibe} Layered Contrast`,
      rationale: `Color-blocked balance: ${outer.colorPalette} ${outer.subCategory} over ${top.colorPalette} ${top.subCategory} + ${bottom.colorPalette} ${bottom.subCategory}.`,
      dominantVibe,
    };
  }

  if (top && bottom) {
    return {
      headline: `${dominantVibe} Clean Daily Fit`,
      rationale: `Proportion-balanced duo: ${top.colorPalette} ${top.subCategory} paired with ${bottom.colorPalette} ${bottom.subCategory}.`,
      dominantVibe,
    };
  }

  return {
    headline: 'Starter Wardrobe Edit',
    rationale: 'Add tops and bottoms into your lockers to unlock full multi-layer daily styling.',
    dominantVibe,
  };
}

export function getTodayDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateDailyOotd(
  items: WardrobeItem[],
  dateKey: string = getTodayDateKey(),
  shuffleIndex: number = 0,
): OotdRecommendation {
  const seed = hashString(`${dateKey}::${shuffleIndex}`);

  const onePieces = items.filter((item) => item.locker === 'modest' && item.isOnePiece);
  const tops = items.filter((item) => item.locker === 'tops');
  const outerwears = items.filter((item) => item.locker === 'outerwear');
  const bottoms = items.filter((item) => item.locker === 'bottoms');
  const hijabs = items.filter((item) => item.locker === 'modest' && item.isHijabOrHeadwear);
  const footwears = items.filter((item) => item.locker === 'footwear');
  const accessories = items.filter((item) => item.locker === 'accessories');

  const useOnePiece =
    onePieces.length > 0 &&
    (tops.length === 0 || (shuffleIndex > 0 && (seed + shuffleIndex) % 4 === 3));

  const sortPhotoFirst = (arr: WardrobeItem[]) =>
    shuffleIndex === 0
      ? [...arr].sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)))
      : arr;

  const selectedTop = useOnePiece
    ? pickBySeed(sortPhotoFirst(onePieces), seed, 1)
    : pickBySeed(sortPhotoFirst(tops), shuffleIndex === 0 ? 0 : seed, shuffleIndex);

  const selectedBottom = useOnePiece
    ? null
    : pickBySeed(
        sortPhotoFirst(bottoms),
        shuffleIndex === 0 ? 0 : seed,
        shuffleIndex === 0 ? 0 : shuffleIndex * 3 + 2,
      );

  // Choose outerwear on most shuffles unless none exist or light warm-weather turn
  const includeOuter = outerwears.length > 0 && (shuffleIndex % 3 !== 2 || tops.length === 0);
  const selectedOuter = includeOuter
    ? pickBySeed(
        sortPhotoFirst(outerwears),
        shuffleIndex === 0 ? 0 : seed,
        shuffleIndex === 0 ? 0 : shuffleIndex * 2 + 5,
      )
    : null;

  // Hijab/headwear is opt-in on shuffle so daily OOTD stays practical for open-hair portraits
  const includeHeadwear = hijabs.length > 0 && shuffleIndex > 0 && shuffleIndex % 2 === 1;
  const selectedHijab = includeHeadwear
    ? pickBySeed(sortPhotoFirst(hijabs), seed, shuffleIndex + 7)
    : null;
  const selectedFootwear = pickBySeed(
    sortPhotoFirst(footwears),
    shuffleIndex === 0 ? 0 : seed,
    shuffleIndex === 0 ? 0 : shuffleIndex + 11,
  );
  const selectedAccessory = pickBySeed(
    sortPhotoFirst(accessories),
    shuffleIndex === 0 ? 0 : seed,
    shuffleIndex === 0 ? 0 : shuffleIndex * 2 + 13,
  );

  const { headline, rationale, dominantVibe } = buildPairingRationale(
    selectedTop,
    selectedOuter,
    selectedBottom,
    selectedFootwear,
  );

  return {
    dateKey,
    shuffleIndex,
    top: selectedTop,
    outerwear: selectedOuter,
    bottom: selectedBottom,
    headwear: selectedHijab,
    footwear: selectedFootwear,
    accessory: selectedAccessory,
    headline,
    rationale,
    dominantVibe,
  };
}
