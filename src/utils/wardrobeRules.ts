import {
  HEADWEAR_ACCESSORY_SUBCATEGORIES,
  HIJAB_SUBCATEGORIES,
  ONE_PIECE_SUBCATEGORIES,
} from '../data/taxonomy';
import type {
  BodyProfile,
  LockerCategory,
  TryOnSelection,
  WardrobeItem,
  WarmthLevel,
} from '../types/wardrobe';

export function normalizeLockerCategory(raw: string): LockerCategory {
  const val = raw.trim().toLowerCase();
  if (
    val.includes('outer') ||
    val.includes('jacket') ||
    val.includes('hoodie') ||
    val.includes('coat') ||
    val.includes('blazer') ||
    val.includes('cardigan') ||
    val.includes('crewneck') ||
    val.includes('windbreaker') ||
    val.includes('puffer') ||
    val.includes('kimono')
  ) {
    return 'outerwear';
  }
  if (
    val.includes('bottom') ||
    val.includes('pant') ||
    val.includes('skirt') ||
    val.includes('denim') ||
    val.includes('cargo') ||
    val.includes('jorts') ||
    val.includes('trouser') ||
    val.includes('culotte') ||
    val.includes('chino')
  ) {
    return 'bottoms';
  }
  if (
    val.includes('modest') ||
    val.includes('hijab') ||
    val.includes('pashmina') ||
    val.includes('bergo') ||
    val.includes('turban') ||
    val.includes('ciput') ||
    val.includes('gamis') ||
    val.includes('abaya') ||
    val.includes('jubah') ||
    val.includes('kaftan') ||
    val.includes('jumpsuit') ||
    val.includes('overall') ||
    val.includes('sundress') ||
    val.includes('one-piece') ||
    val.includes('dress')
  ) {
    return 'modest';
  }
  if (
    val.includes('foot') ||
    val.includes('shoe') ||
    val.includes('sneaker') ||
    val.includes('runner') ||
    val.includes('boot') ||
    val.includes('loafer') ||
    val.includes('mary jane') ||
    val.includes('slide') ||
    val.includes('mule') ||
    val.includes('canvas')
  ) {
    return 'footwear';
  }
  if (
    val.includes('acc') ||
    val.includes('bag') ||
    val.includes('hat') ||
    val.includes('glass') ||
    val.includes('cap') ||
    val.includes('beanie') ||
    val.includes('balaclava') ||
    val.includes('bando') ||
    val.includes('headband') ||
    val.includes('clip') ||
    val.includes('belt') ||
    val.includes('necklace') ||
    val.includes('watch') ||
    val.includes('sock') ||
    val.includes('jewelry')
  ) {
    return 'accessories';
  }
  return 'tops';
}

export function normalizeWarmthLevel(raw: string): WarmthLevel {
  const val = raw.trim().toLowerCase();
  if (val === 'warm' || val === 'heavy') return 'warm';
  if (val === 'light' || val === 'breezy') return 'light';
  return 'medium';
}

export function isHijabSubCategoryOrLabel(text: string): boolean {
  const val = text.trim().toLowerCase();
  return (
    val.includes('hijab') ||
    val.includes('pashmina') ||
    val.includes('kerudung') ||
    val.includes('khimar') ||
    val.includes('bergo') ||
    val.includes('ciput') ||
    val.includes('segi empat') ||
    val.includes('turban') ||
    val.includes('scarf') ||
    val.includes('shawl') ||
    val.includes('voal')
  );
}

export function inferItemFlags(locker: LockerCategory, subCategory: string): {
  isOnePiece: boolean;
  isHijabOrHeadwear: boolean;
} {
  const val = subCategory.trim().toLowerCase();
  const matchesOnePieceKeyword =
    val.includes('gamis') ||
    val.includes('abaya') ||
    val.includes('kaftan') ||
    val.includes('jubah') ||
    val.includes('dress') ||
    val.includes('jumpsuit') ||
    val.includes('overall') ||
    val.includes('one-piece') ||
    val.includes('one piece');

  const matchesHeadwearKeyword =
    isHijabSubCategoryOrLabel(val) ||
    val.includes('cap') ||
    val.includes('hat') ||
    val.includes('beanie') ||
    val.includes('beret') ||
    val.includes('baret') ||
    val.includes('topi') ||
    val.includes('balaclava') ||
    val.includes('headband') ||
    val.includes('bando');

  const isOnePiece =
    locker === 'modest' && (ONE_PIECE_SUBCATEGORIES.has(subCategory) || matchesOnePieceKeyword);
  const isHijabOrHeadwear =
    (locker === 'modest' && (HIJAB_SUBCATEGORIES.has(subCategory) || (matchesHeadwearKeyword && !isOnePiece))) ||
    (locker === 'accessories' && (HEADWEAR_ACCESSORY_SUBCATEGORIES.has(subCategory) || matchesHeadwearKeyword));
  return { isOnePiece, isHijabOrHeadwear };
}

export interface TryOnLoadingPlan {
  minSeconds: number;
  maxSeconds: number;
  etaLabel: string;
  steps: string[];
  hasHeadwearStep: boolean;
}

export function buildTryOnCacheKey(
  profile: BodyProfile,
  items: WardrobeItem[],
  visualMode: 'hf-diffusion' | 'local-pose' | 'studio-board',
): string {
  const itemSig = items
    .map((i) => `${i.id}:${i.imageUrl?.slice(0, 32) ?? i.colorHex}`)
    .sort()
    .join('|');
  const photoSig = `${profile.id}:${profile.photoDataUrl.length}:${profile.photoDataUrl.slice(-24)}`;
  return `${visualMode}::${photoSig}::${itemSig}`;
}

export function buildTryOnLoadingPlan(
  items: WardrobeItem[],
  visualMode: 'hf-diffusion' | 'local-pose' | 'studio-board',
): TryOnLoadingPlan {
  const headwearItem =
    items.find((i) => i.isHijabOrHeadwear || (i.locker === 'modest' && !i.isOnePiece)) ?? null;
  const itemSummary = items.map((i) => i.name).slice(0, 3).join(', ');

  if (visualMode === 'studio-board') {
    return {
      minSeconds: 1,
      maxSeconds: 3,
      etaLabel: 'Estimasi ±1–3 dtk · Unlimited',
      steps: [
        'Analisis warna kulit & proporsi outfit',
        `Menyusun Studio Fit Board (${items.length} item)`,
      ],
      hasHeadwearStep: Boolean(headwearItem),
    };
  }

  if (visualMode === 'local-pose') {
    return {
      minSeconds: 3,
      maxSeconds: 8,
      etaLabel: 'Estimasi ±3–8 dtk · Unlimited (Tanpa Kuota)',
      steps: [
        'Analisis kecocokan warna & pose tubuh (MediaPipe)',
        `Segmentasi U2-Net pada ${items.length} foto item`,
        `Menyelaraskan pencahayaan & melapis outfit ke model`,
      ],
      hasHeadwearStep: Boolean(headwearItem),
    };
  }

  const steps: string[] = [
    'Analisis warna kulit & harmoni gaya',
    `Memadukan ${itemSummary || `${items.length} item`} (Qwen 1-Pass Hemat Kuota)`,
  ];

  return {
    minSeconds: 10,
    maxSeconds: 24,
    etaLabel: 'Estimasi ±10–24 dtk (Mode Hemat Kuota)',
    steps,
    hasHeadwearStep: Boolean(headwearItem),
  };
}

export function createValidatedWardrobeItem(input: {
  id?: string;
  name: string;
  locker: LockerCategory;
  subCategory: string;
  colorPalette: string;
  colorHex?: string;
  materialPattern: string;
  aesthetics: string[];
  warmthLevel: WarmthLevel;
  imageUrl?: string;
  customLabel?: string;
}): WardrobeItem {
  const cleanName = input.name.trim() || input.subCategory.trim() || 'Untitled Piece';
  const cleanSub = input.subCategory.trim() || 'Custom Piece';
  const flags = inferItemFlags(input.locker, cleanSub);

  return {
    id: input.id ?? `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    locker: input.locker,
    subCategory: cleanSub,
    colorPalette: input.colorPalette.trim() || 'Neutral',
    colorHex: input.colorHex ?? '#111827',
    materialPattern: input.materialPattern.trim() || 'Cotton',
    aesthetics: input.aesthetics.length > 0 ? input.aesthetics : ['Streetwear'],
    warmthLevel: input.warmthLevel,
    imageUrl: input.imageUrl,
    isOnePiece: flags.isOnePiece,
    isHijabOrHeadwear: flags.isHijabOrHeadwear,
    customLabel: input.customLabel?.trim() || undefined,
    isDemo: false,
    createdAt: Date.now(),
  };
}

export function validateBodyProfileInput(input: {
  name: string;
  photoDataUrl: string;
  skinUndertone: string;
  stylePreference: string;
}): { valid: boolean; error?: string } {
  if (!input.name.trim()) {
    return { valid: false, error: 'Enter a profile name (e.g. Me, Adek, or Bestie).' };
  }
  if (!input.photoDataUrl.trim()) {
    return { valid: false, error: 'Upload or snap a full-body photo for virtual try-on.' };
  }
  return { valid: true };
}

export function resolveTryOnItems(
  selection: TryOnSelection,
  items: WardrobeItem[],
  profiles: BodyProfile[],
): {
  profile: BodyProfile | null;
  selectedItems: WardrobeItem[];
  hasGarments: boolean;
  topOrOnePiece: WardrobeItem | null;
  outerwear: WardrobeItem | null;
  bottom: WardrobeItem | null;
  headwear: WardrobeItem | null;
  footwear: WardrobeItem | null;
  accessories: WardrobeItem[];
} {
  const byId = new Map(items.map((item) => [item.id, item]));
  const profile = profiles.find((p) => p.id === selection.profileId) ?? null;

  const topOrOnePiece = selection.topId ? byId.get(selection.topId) ?? null : null;
  const outerwear = selection.outerwearId ? byId.get(selection.outerwearId) ?? null : null;
  // If user chose a One-Piece (like Gamis/Abaya), bottom slot can still be overridden or null ("None")
  const bottom = selection.bottomId ? byId.get(selection.bottomId) ?? null : null;
  const headwear = selection.headwearId ? byId.get(selection.headwearId) ?? null : null;
  const footwear = selection.footwearId ? byId.get(selection.footwearId) ?? null : null;
  const accessories = selection.accessoryIds
    .map((id) => byId.get(id))
    .filter((item): item is WardrobeItem => Boolean(item));

  const selectedItems = [
    topOrOnePiece,
    outerwear,
    bottom,
    headwear,
    footwear,
    ...accessories,
  ].filter((item): item is WardrobeItem => Boolean(item));

  return {
    profile,
    selectedItems,
    hasGarments: selectedItems.length > 0,
    topOrOnePiece,
    outerwear,
    bottom,
    headwear,
    footwear,
    accessories,
  };
}

export function filterWardrobeItems(
  items: WardrobeItem[],
  locker: LockerCategory | 'all',
  aestheticFilter: string | 'all',
  searchQuery: string,
): WardrobeItem[] {
  const q = searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (locker !== 'all' && item.locker !== locker) return false;
    if (aestheticFilter !== 'all' && !item.aesthetics.includes(aestheticFilter)) return false;
    if (!q) return true;
    const haystack = [
      item.name,
      item.subCategory,
      item.colorPalette,
      item.materialPattern,
      item.customLabel ?? '',
      ...item.aesthetics,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
