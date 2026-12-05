import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHfTryOnPlan,
  buildQwenOutfitPrompt,
  computeAspectPreservingSize,
  extractGradioSseError,
  extractGradioSseOutputUrl,
  formatFriendlyHfError,
  isZeroGpuQuotaError,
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

test('buildQwenOutfitPrompt preserves inner tee alongside open outerwear and includes exact color hex cues', () => {
  const items: WardrobeItem[] = [
    makeItem('tee', 'tops', { imageUrl: '/tee.jpg', colorHex: '#1E293B', colorPalette: 'Washed Charcoal' }),
    makeItem('jacket', 'outerwear', { imageUrl: '/jacket.jpg', colorHex: '#6B7B6E', colorPalette: 'Sage Olive' }),
    makeItem('cargos', 'bottoms', { imageUrl: '/cargos.jpg', colorHex: '#E5DFD3' }),
    makeItem('sneakers', 'footwear', { imageUrl: '/shoes.jpg' }),
    makeItem('bag', 'accessories'),
  ];

  const { photoItems, prompt } = buildQwenOutfitPrompt(items);
  assert.deepEqual(
    photoItems.map((i) => i.id),
    ['tee', 'jacket', 'cargos', 'sneakers'],
  );
  assert.ok(prompt.includes('#1E293B'));
  assert.ok(prompt.includes('OPEN/UNZIPPED'));
  assert.ok(prompt.includes('bag'));
  assert.ok(prompt.includes('head-to-toe framing'));
  assert.ok(prompt.includes('DO NOT crop, zoom in, or turn into a close-up portrait'));
  assert.ok(prompt.includes('NEVER add black bars'));
  assert.ok(prompt.includes('original background'));
  assert.equal(prompt.includes('studio background'), false);
  assert.ok(prompt.includes('without hallucinating white shirts'));

  const withCap = buildQwenOutfitPrompt([
    makeItem('cap', 'accessories', { subCategory: 'Baseball Cap', isHijabOrHeadwear: true, imageUrl: '/cap.jpg' }),
  ]);
  assert.ok(withCap.prompt.includes('headwear:'));
  assert.equal(withCap.prompt.includes('hijab/scarf:'), false);
});

test('extractGradioSseOutputUrl parses Gradio 4, Gradio 5 Gallery, and Qwen data:image SSE outputs cleanly', () => {
  const gradio4 = [
    'event: heartbeat',
    'data: null',
    '',
    'event: complete',
    'data: [{"path": "/tmp/gradio/abc/image.png", "url": "https://yisol-idm-vton.hf.space/file=/tmp/gradio/abc/image.png"}]',
  ].join('\n');

  const gradio5 = [
    'event: complete',
    'data: [[{"image": {"path": "/tmp/gradio/xyz/image.webp"}}]]',
  ].join('\n');

  const qwenDataUrl = [
    'event: complete',
    'data: [{"image": "data:image/png;base64,iVBORw0KGgo=", "seed": 42, "status": "success"}]',
  ].join('\n');

  assert.equal(
    extractGradioSseOutputUrl(gradio4),
    'https://yisol-idm-vton.hf.space/file=/tmp/gradio/abc/image.png',
  );
  assert.equal(
    extractGradioSseOutputUrl(gradio5, 'https://lpx55-qwen-image-edit-2511-turbo-lightning.hf.space'),
    'https://lpx55-qwen-image-edit-2511-turbo-lightning.hf.space/gradio_api/file=/tmp/gradio/xyz/image.webp',
  );
  assert.equal(
    extractGradioSseOutputUrl(qwenDataUrl, 'https://prithivmlmods-qwen-image-edit-2511-loras-fast.hf.space'),
    'data:image/png;base64,iVBORw0KGgo=',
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
  assert.ok(friendly.includes('Unlimited'));
  assert.equal(isZeroGpuQuotaError(extracted ?? ''), true);
  assert.equal(isZeroGpuQuotaError('No GPU was available after 60s'), true);
  assert.equal(isZeroGpuQuotaError('Temporary 503 queue busy'), false);
});

test('computeAspectPreservingSize preserves portrait 9:16 and 3:4 ratios on 32px lattice', () => {
  const tall = computeAspectPreservingSize(432, 768);
  assert.ok(tall.height > tall.width);
  assert.equal(tall.width % 32, 0);
  assert.equal(tall.height % 32, 0);
  assert.ok(Math.abs(tall.width / tall.height - 9 / 16) < 0.05);

  const portrait = computeAspectPreservingSize(768, 1024);
  assert.deepEqual(portrait, { width: 768, height: 1024 });
});

