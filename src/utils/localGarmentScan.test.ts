import test from 'node:test';
import assert from 'node:assert/strict';
import { localScanConfidenceHint, type LocalScanResult } from './localGarmentScan';
import { buildLocalStylingCritique } from './localStylist';
import type { BodyProfile, WardrobeItem } from '../types/wardrobe';

test('localScanConfidenceHint mentions free local scan', () => {
  const sample: LocalScanResult = { color_hex: '#224466' };
  const hint = localScanConfidenceHint(sample);
  assert.match(hint, /gratis/i);
  assert.match(hint, /#224466/);
});

test('buildLocalStylingCritique returns practical score and Indonesian advice', () => {
  const profile: BodyProfile = {
    id: 'p1',
    name: 'Alya',
    photoDataUrl: 'data:image/jpeg;base64,xx',
    skinUndertone: 'Warm Golden',
    stylePreference: 'Streetwear',
    createdAt: Date.now(),
  };

  const items: WardrobeItem[] = [
    {
      id: 't1',
      name: 'Boxy Tee',
      locker: 'tops',
      subCategory: 'Oversized Boxy Tee',
      colorPalette: 'Warm Terracotta',
      colorHex: '#C45C26',
      materialPattern: 'Cotton',
      aesthetics: ['Streetwear'],
      warmthLevel: 'medium',
      createdAt: Date.now(),
    },
    {
      id: 'b1',
      name: 'Cargo',
      locker: 'bottoms',
      subCategory: 'Baggy Cargo Pants',
      colorPalette: 'Charcoal Grey',
      colorHex: '#2F343A',
      materialPattern: 'Twill',
      aesthetics: ['Streetwear', 'Gorpcore'],
      warmthLevel: 'medium',
      createdAt: Date.now(),
    },
  ];

  const critique = buildLocalStylingCritique(profile, items);
  assert.ok(critique.matchScore >= 62 && critique.matchScore <= 97);
  assert.ok(critique.stylistAdvice.length > 20);
  assert.ok(critique.skinToneHarmony.length > 10);
  assert.match(critique.colorNotes, /Terracotta|Charcoal/i);
});
