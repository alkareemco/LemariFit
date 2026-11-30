import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHfTryOnPlan,
  extractGradioSseError,
  extractGradioSseOutputUrl,
  formatFriendlyHfError,
} from './hfTryOn';
import type { WardrobeItem } from '../types/wardrobe';

const makeItem = (
  id: string,
  locker: WardrobeItem['locker'],
  extra: Partial<WardrobeItem> = {},
): WardrobeItem => ({
  id,
  name: id,
  locker,
  subCategory: locker,
  colorPalette: 'Neutral',
  colorHex: '#333333',
  materialPattern: 'Cotton',
  aesthetics: ['Streetwear'],
  warmthLevel: 'light',
  isOnePiece: false,
  isHijabOrHeadwear: false,
  createdAt: 1,
  ...extra,
});

test('buildHfTryOnPlan prioritizes outerwear over inner tee, includes bottoms, and leaves hijab/footwear/bag as overlays', () => {
  const items: WardrobeItem[] = [
    makeItem('tee', 'tops'),
    makeItem('jacket', 'outerwear'),
    makeItem('cargos', 'bottoms'),
    makeItem('hijab', 'modest', { isHijabOrHeadwear: true }),
    makeItem('sneakers', 'footwear'),
    makeItem('bag', 'accessories'),
  ];

  const plan = buildHfTryOnPlan(items);
  assert.equal(plan.upperItem?.id, 'jacket');
  assert.equal(plan.bottomItem?.id, 'cargos');
  assert.deepEqual(
    plan.overlayItems.map((i) => i.id),
    ['hijab', 'sneakers', 'bag'],
  );
});

test('buildHfTryOnPlan uses one-piece gamis as upperItem and skips separate bottoms', () => {
  const items: WardrobeItem[] = [
    makeItem('gamis', 'modest', { isOnePiece: true }),
    makeItem('pants', 'bottoms'),
    makeItem('hijab', 'modest', { isHijabOrHeadwear: true }),
  ];

  const plan = buildHfTryOnPlan(items);
  assert.equal(plan.upperItem?.id, 'gamis');
  assert.equal(plan.bottomItem, null);
  assert.deepEqual(
    plan.overlayItems.map((i) => i.id),
    ['hijab'],
  );
});

test('extractGradioSseOutputUrl parses Gradio 4 and Gradio 5 SSE output URLs cleanly', () => {
  const gradio4 = [
    'event: heartbeat',
    'data: null',
    '',
    'event: complete',
    'data: [{"path": "/tmp/gradio/abc/image.png", "url": "https://yisol-idm-vton.hf.space/file=/tmp/gradio/abc/image.png"}]',
  ].join('\n');

  const gradio5 = [
    'event: complete',
    'data: [[{"image": {"path": "/tmp/gradio/xyz/image.webp", "url": "https://levihsu-ootdiffusion.hf.space/gradio_api/file=/tmp/gradio/xyz/image.webp"}}]]',
  ].join('\n');

  assert.equal(
    extractGradioSseOutputUrl(gradio4),
    'https://yisol-idm-vton.hf.space/file=/tmp/gradio/abc/image.png',
  );
  assert.equal(
    extractGradioSseOutputUrl(gradio5, 'https://levihsu-ootdiffusion.hf.space'),
    'https://levihsu-ootdiffusion.hf.space/gradio_api/file=/tmp/gradio/xyz/image.webp',
  );
  assert.equal(extractGradioSseOutputUrl('event: error\ndata: null'), null);
});

test('extractGradioSseError unwraps JSON errors and formatFriendlyHfError produces clean Indonesian notice', () => {
  const sseErr = [
    'event: error',
    'data: {"error": "You have exceeded your ZeroGPU quota (90s requested vs. 0s left)."}',
  ].join('\n');

  const extracted = extractGradioSseError(sseErr);
  assert.equal(extracted, 'You have exceeded your ZeroGPU quota (90s requested vs. 0s left).');

  const friendly = formatFriendlyHfError(extracted ?? '');
  assert.equal(friendly.includes('{'), false);
  assert.ok(friendly.includes('ZeroGPU'));
  assert.ok(friendly.includes('Local Neural AI'));
});

