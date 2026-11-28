import type { LockerCategory } from '../types/wardrobe';

export interface LockerDefinition {
  id: LockerCategory;
  label: string;
  shortLabel: string;
  description: string;
  subCategories: string[];
}

export const LOCKERS: LockerDefinition[] = [
  {
    id: 'tops',
    label: 'Tops & Innerwear',
    shortLabel: 'Tops',
    description: 'Boxy tees, baby tees, ribbed knits, corsets, and inner layers.',
    subCategories: [
      'Oversized Boxy Tee',
      'Baby Tee',
      'Cropped Tank',
      'Ribbed Knit',
      'Henley',
      'Polo',
      'Corset Top',
      'Tunic',
      'Manset / Inner Turtleneck',
    ],
  },
  {
    id: 'outerwear',
    label: 'Outerwear & Jackets',
    shortLabel: 'Jackets',
    description: 'Hoodies, gorpcore shells, varsity jackets, blazers, and abaya outers.',
    subCategories: [
      'Zip-Up Hoodie',
      'Pullover Hoodie',
      'Heavyweight Hoodie',
      'Crewneck',
      'Varsity Jacket',
      'Bomber Jacket',
      'Windbreaker',
      'Gorpcore Outdoor Shell',
      'UV-Protection Running Jacket',
      'Puffer Jacket',
      'Trench Coat',
      'Cropped Blazer',
      'Denim Jacket',
      'Cardigan',
      'Kimono Outer',
      'Jubah / Abaya Outer',
    ],
  },
  {
    id: 'bottoms',
    label: 'Bottoms Locker',
    shortLabel: 'Bottoms',
    description: 'Cargos, parachute pants, wide denim, jorts, and pleated skirts.',
    subCategories: [
      'Baggy Cargo Pants',
      'Parachute Pants',
      'Corduroy Trousers',
      'Wide-Leg Denim',
      'Jorts (Jean Shorts)',
      'Pleated Mini Skirt',
      'Pleated Midi Skirt',
      'Maxi Skirt',
      'Culottes',
      'Chino Pants',
      'Sweatpants',
      'Track Pants',
      'Tailored Trousers',
    ],
  },
  {
    id: 'modest',
    label: 'Hijab & One-Piece',
    shortLabel: 'Modest',
    description: 'Pashmina, instant hijabs, gamis, abaya, kaftan, and one-piece sets.',
    subCategories: [
      'Pashmina Hijab',
      'Square / Segi Empat Hijab',
      'Bergo / Instant Hijab',
      'Turban',
      'Ciput / Inner Hijab',
      'Gamis / Abaya',
      'Jubah',
      'Kaftan',
      'Jumpsuit',
      'Overalls',
      'Sundress',
    ],
  },
  {
    id: 'footwear',
    label: 'Footwear Locker',
    shortLabel: 'Shoes',
    description: 'Chunky dad sneakers, retro runners, loafers, boots, and Mary Janes.',
    subCategories: [
      'Chunky Dad Sneakers',
      'Retro Runners',
      'Loafers',
      'Platform Boots',
      'Mary Janes',
      'Slides / Mules',
      'High-Top Canvas',
    ],
  },
  {
    id: 'accessories',
    label: 'Accessories & Extras',
    shortLabel: 'Extras',
    description: 'Caps, Y2K sunglasses, sling bags, claw clips, belts, and layered jewelry.',
    subCategories: [
      'Dad Cap',
      'Beanie',
      'Balaclava',
      'Bucket Hat',
      'Bando / Headband',
      'Claw Clip',
      'Y2K / Bayonetta Sunglasses',
      'Crossbody / Sling Bag',
      'Tote Bag',
      'Shoulder Bag',
      'Statement Belt',
      'Layered Necklaces',
      'Watch',
      'Socks / Leg Warmers',
    ],
  },
];

export const AESTHETIC_TAGS: string[] = [
  'Y2K',
  'Gorpcore',
  'Coquette',
  'Blokecore',
  'Clean Girl',
  'Streetwear',
  'Old Money',
  'Skena',
  'Acubi',
  'Dark Academia',
];

export const MATERIAL_PATTERN_TAGS: string[] = [
  'Corduroy',
  'Crinkle Nylon',
  'Fleece',
  'Raw Denim',
  'Polkadot',
  'Plaid',
  'Distressed',
  'Heavyweight Cotton',
  'Crinkle Chiffon',
  'Ribbed Knit',
  'Mesh & Leather',
];

export const SKIN_UNDERTONES: string[] = [
  'Warm Golden / Olive',
  'Neutral / Balanced',
  'Cool / Rosy',
  'Warm Deep / Rich',
  'Light Neutral',
];

export const HIJAB_SUBCATEGORIES = new Set([
  'Pashmina Hijab',
  'Square / Segi Empat Hijab',
  'Bergo / Instant Hijab',
  'Turban',
  'Ciput / Inner Hijab',
]);

export const ONE_PIECE_SUBCATEGORIES = new Set([
  'Gamis / Abaya',
  'Jubah',
  'Kaftan',
  'Jumpsuit',
  'Overalls',
  'Sundress',
]);

export const HEADWEAR_ACCESSORY_SUBCATEGORIES = new Set([
  'Dad Cap',
  'Beanie',
  'Balaclava',
  'Bucket Hat',
  'Bando / Headband',
]);

export function getLockerMeta(locker: LockerCategory): LockerDefinition {
  return LOCKERS.find((l) => l.id === locker) ?? LOCKERS[0];
}

export function getSubCategoriesForLocker(locker: LockerCategory): string[] {
  return getLockerMeta(locker).subCategories;
}

export interface TaxonomyMatch {
  locker: LockerCategory;
  lockerLabel: string;
  subCategory: string;
}

export function searchTaxonomy(query: string): TaxonomyMatch[] {
  const q = query.trim().toLowerCase();
  const results: TaxonomyMatch[] = [];
  for (const locker of LOCKERS) {
    for (const sub of locker.subCategories) {
      if (!q || sub.toLowerCase().includes(q) || locker.label.toLowerCase().includes(q)) {
        results.push({
          locker: locker.id,
          lockerLabel: locker.shortLabel,
          subCategory: sub,
        });
      }
    }
  }
  return results;
}
