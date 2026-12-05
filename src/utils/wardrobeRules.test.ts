import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCKERS, searchTaxonomy, AESTHETIC_TAGS } from '../data/taxonomy';
import { generateDailyOotd } from './ootdEngine';
import {
  buildTryOnCacheKey,
  buildTryOnLoadingPlan,
  createValidatedWardrobeItem,
  filterWardrobeItems,
  inferItemFlags,
  normalizeLockerCategory,
  resolveTryOnItems,
  validateBodyProfileInput,
} from './wardrobeRules';
import type { BodyProfile, TryOnSelection, WardrobeItem } from '../types/wardrobe';

const sampleItems: WardrobeItem[] = [
  {
    id: 'w1',
    name: 'Washed Navy Boxy Tee',
    locker: 'tops',
    subCategory: 'Oversized Boxy Tee',
    colorPalette: 'Washed Navy',
    colorHex: '#1E293B',
    materialPattern: 'Heavyweight Cotton',
    aesthetics: ['Streetwear', 'Skena'],
    warmthLevel: 'light',
    createdAt: 1,
  },
  {
    id: 'w2',
    name: 'Sage Gorpcore Shell',
    locker: 'outerwear',
    subCategory: 'Gorpcore Outdoor Shell',
    colorPalette: 'Sage Olive',
    colorHex: '#6B7A5A',
    materialPattern: 'Crinkle Nylon',
    aesthetics: ['Gorpcore', 'Streetwear'],
    warmthLevel: 'medium',
    createdAt: 2,
  },
  {
    id: 'w3',
    name: 'Cream Corduroy Cargos',
    locker: 'bottoms',
    subCategory: 'Baggy Cargo Pants',
    colorPalette: 'Cream Ivory',
    colorHex: '#E8E0D2',
    materialPattern: 'Corduroy',
    aesthetics: ['Streetwear', 'Gorpcore'],
    warmthLevel: 'medium',
    createdAt: 3,
  },
  {
    id: 'w4',
    name: 'Oat Crinkle Pashmina',
    locker: 'modest',
    subCategory: 'Pashmina Hijab',
    colorPalette: 'Oat Sand',
    colorHex: '#D2C1A8',
    materialPattern: 'Crinkle Chiffon',
    aesthetics: ['Clean Girl'],
    warmthLevel: 'light',
    isHijabOrHeadwear: true,
    createdAt: 4,
  },
  {
    id: 'w5',
    name: 'Silver Retro Runners',
    locker: 'footwear',
    subCategory: 'Retro Runners',
    colorPalette: 'Cream & Silver',
    colorHex: '#CBD5E1',
    materialPattern: 'Mesh & Leather',
    aesthetics: ['Y2K', 'Blokecore'],
    warmthLevel: 'medium',
    createdAt: 5,
  },
  {
    id: 'w6',
    name: 'Bayonetta Shades',
    locker: 'accessories',
    subCategory: 'Y2K / Bayonetta Sunglasses',
    colorPalette: 'Matte Black',
    colorHex: '#18181B',
    materialPattern: 'Acetate',
    aesthetics: ['Y2K', 'Acubi'],
    warmthLevel: 'light',
    createdAt: 6,
  },
];

const sampleProfiles: BodyProfile[] = [
  {
    id: 'p1',
    name: 'Alya',
    photoDataUrl: '/src/assets/images/demo_avatar_model_1795864702523.jpg',
    skinUndertone: 'Warm Golden / Olive',
    stylePreference: 'Gorpcore & Modest Streetwear',
    createdAt: 1,
  },
];

test('taxonomy covers all 6 lockers and Gen Z/Alpha aesthetics', () => {
  assert.equal(LOCKERS.length, 6);
  assert.ok(AESTHETIC_TAGS.includes('Gorpcore'));
  assert.ok(AESTHETIC_TAGS.includes('Skena'));
  assert.ok(AESTHETIC_TAGS.includes('Acubi'));
  const gorpMatches = searchTaxonomy('Gorpcore');
  assert.equal(gorpMatches.length, 1);
  assert.equal(gorpMatches[0].locker, 'outerwear');
});

test('daily OOTD engine is deterministic for the same date and shuffleIndex', () => {
  const fitA = generateDailyOotd(sampleItems, '2026-11-28', 0);
  const fitB = generateDailyOotd(sampleItems, '2026-11-28', 0);
  assert.deepEqual(fitA, fitB);
  assert.ok(fitA.top);
  assert.ok(fitA.bottom);
  assert.ok(fitA.rationale.length > 10);
});

test('wardrobe locker normalization and custom item creation work', () => {
  assert.equal(normalizeLockerCategory('UV-Protection Running Jacket'), 'outerwear');
  assert.equal(normalizeLockerCategory('Gamis / Abaya'), 'modest');
  assert.equal(normalizeLockerCategory('Mary Janes'), 'footwear');

  const custom = createValidatedWardrobeItem({
    name: 'Custom Polkadot Tunic',
    locker: 'modest',
    subCategory: 'Gamis / Abaya',
    colorPalette: 'Espresso Polkadot',
    materialPattern: 'Polkadot',
    aesthetics: ['Coquette'],
    warmthLevel: 'light',
    customLabel: 'Modest Raya Fit',
  });
  assert.equal(custom.isOnePiece, true);
  assert.equal(custom.customLabel, 'Modest Raya Fit');
});

test('Try-On slot resolution allows None in every garment slot', () => {
  const emptySelection: TryOnSelection = {
    profileId: 'p1',
    topId: null,
    outerwearId: null,
    bottomId: null,
    headwearId: null,
    footwearId: null,
    accessoryIds: [],
  };
  const emptyResolved = resolveTryOnItems(emptySelection, sampleItems, sampleProfiles);
  assert.equal(emptyResolved.profile?.name, 'Alya');
  assert.equal(emptyResolved.hasGarments, false);

  const layeredSelection: TryOnSelection = {
    profileId: 'p1',
    topId: 'w1',
    outerwearId: 'w2',
    bottomId: 'w3',
    headwearId: null,
    footwearId: 'w5',
    accessoryIds: ['w6'],
  };
  const resolved = resolveTryOnItems(layeredSelection, sampleItems, sampleProfiles);
  assert.equal(resolved.selectedItems.length, 5);
  assert.equal(resolved.headwear, null);
});

test('body profile validation rejects empty name or missing photo', () => {
  assert.equal(
    validateBodyProfileInput({
      name: '',
      photoDataUrl: 'data:image/png;base64,abc',
      skinUndertone: 'Neutral / Balanced',
      stylePreference: 'Streetwear',
    }).valid,
    false,
  );
  assert.equal(
    validateBodyProfileInput({
      name: 'Adek',
      photoDataUrl: '',
      skinUndertone: 'Warm Golden / Olive',
      stylePreference: 'Blokecore',
    }).valid,
    false,
  );
  assert.equal(
    validateBodyProfileInput({
      name: 'Adek',
      photoDataUrl: 'data:image/png;base64,abc',
      skinUndertone: 'Warm Golden / Olive',
      stylePreference: 'Blokecore',
    }).valid,
    true,
  );
});

test('wardrobe filter matches locker, aesthetic tag, and search query', () => {
  const filtered = filterWardrobeItems(sampleItems, 'outerwear', 'Gorpcore', 'shell');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'w2');
});

test('inferItemFlags detects custom scanned Indonesian and English headwear and one-piece terms', () => {
  assert.deepEqual(inferItemFlags('modest', 'Kerudung Segi Empat Silk'), {
    isOnePiece: false,
    isHijabOrHeadwear: true,
  });
  assert.deepEqual(inferItemFlags('modest', 'Abaya Dubai Satin'), {
    isOnePiece: true,
    isHijabOrHeadwear: false,
  });
  assert.deepEqual(inferItemFlags('accessories', 'Topi Baseball'), {
    isOnePiece: false,
    isHijabOrHeadwear: true,
  });
});

test('buildTryOnLoadingPlan uses 1-pass quota-saver ETA for Qwen and Unlimited label for Local Neural AI', () => {
  const bodyOnlyPlan = buildTryOnLoadingPlan([sampleItems[0], sampleItems[2]], 'hf-diffusion');
  assert.equal(bodyOnlyPlan.hasHeadwearStep, false);
  assert.ok(bodyOnlyPlan.etaLabel.includes('10–24'));
  assert.ok(bodyOnlyPlan.steps.some((s) => s.includes('Hemat Kuota')));

  const withHijabPlan = buildTryOnLoadingPlan([sampleItems[0], sampleItems[3]], 'hf-diffusion');
  assert.equal(withHijabPlan.hasHeadwearStep, true);
  assert.ok(withHijabPlan.steps.some((s) => s.includes('Oat Crinkle Pashmina')));
  assert.ok(withHijabPlan.etaLabel.includes('10–24'));

  const localPlan = buildTryOnLoadingPlan([sampleItems[0], sampleItems[1]], 'local-pose');
  assert.ok(localPlan.etaLabel.includes('Unlimited'));
});

test('buildTryOnCacheKey is order-independent for identical items and distinct across visual modes', () => {
  const k1 = buildTryOnCacheKey(sampleProfiles[0], [sampleItems[0], sampleItems[1]], 'hf-diffusion');
  const k2 = buildTryOnCacheKey(sampleProfiles[0], [sampleItems[1], sampleItems[0]], 'hf-diffusion');
  const k3 = buildTryOnCacheKey(sampleProfiles[0], [sampleItems[0], sampleItems[1]], 'local-pose');

  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});
