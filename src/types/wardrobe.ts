export type LockerCategory =
  | 'tops'
  | 'outerwear'
  | 'bottoms'
  | 'modest'
  | 'footwear'
  | 'accessories';

export type WarmthLevel = 'light' | 'medium' | 'warm';

export type SvgVariant =
  | 'zip-hoodie'
  | 'raw-denim'
  | 'pleated-skirt'
  | 'sunglasses'
  | 'sling-bag'
  | 'gamis'
  | 'varsity'
  | 'cap'
  | 'generic-top'
  | 'generic-outer'
  | 'generic-bottom'
  | 'generic-modest'
  | 'generic-shoe'
  | 'generic-acc';

export interface WardrobeItem {
  id: string;
  name: string;
  locker: LockerCategory;
  subCategory: string;
  colorPalette: string;
  colorHex: string;
  materialPattern: string;
  aesthetics: string[];
  warmthLevel: WarmthLevel;
  imageUrl?: string;
  svgVariant?: SvgVariant;
  isOnePiece?: boolean;
  isHijabOrHeadwear?: boolean;
  customLabel?: string;
  isDemo?: boolean;
  createdAt: number;
}

export interface BodyProfile {
  id: string;
  name: string;
  photoDataUrl: string;
  skinUndertone: string;
  stylePreference: string;
  notes?: string;
  isDemo?: boolean;
  createdAt: number;
}

export interface TryOnSelection {
  profileId: string | null;
  topId: string | null;
  outerwearId: string | null;
  bottomId: string | null;
  headwearId: string | null;
  footwearId: string | null;
  accessoryIds: string[];
}

export interface TryOnCritique {
  matchScore: number;
  skinToneHarmony: string;
  stylistAdvice: string;
  colorNotes: string;
  visualPrompt?: string;
}

export interface LookbookEntry {
  id: string;
  profileId: string;
  profileName: string;
  itemIds: string[];
  selectedSummary: string[];
  generatedImageUrl: string | null;
  fallbackPreviewItems: Array<{
    id: string;
    name: string;
    locker: LockerCategory;
    imageUrl?: string;
    svgVariant?: SvgVariant;
    colorHex: string;
  }>;
  matchScore: number;
  skinToneHarmony: string;
  stylistAdvice: string;
  createdAt: number;
}

export interface OotdRecommendation {
  dateKey: string;
  shuffleIndex: number;
  top: WardrobeItem | null;
  outerwear: WardrobeItem | null;
  bottom: WardrobeItem | null;
  headwear: WardrobeItem | null;
  footwear: WardrobeItem | null;
  accessory: WardrobeItem | null;
  headline: string;
  rationale: string;
  dominantVibe: string;
}
