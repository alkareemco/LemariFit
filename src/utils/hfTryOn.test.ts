import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHfTryOnPlan,
  buildQwenOutfitPrompt,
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

test('buildQwenOutfitPrompt includes hijab, jacket, cargos, sneakers and describes icon-only accessories cleanly', () => {
  const items: WardrobeItem[] = [
    makeItem('tee', 'tops', { imageUrl: '/tee.jpg' }),
    makeItem('jacket', 'outerwear', { imageUrl: '/jacket.jpg' }),
    makeItem('cargos', 'bottoms', { imageUrl: '/cargos.jpg' }),
    makeItem('hijab', 'modest', { isHijabOrHeadwear: true, imageUrl: '/hijab.jpg' }),
    makeItem('sneakers', 'footwear', { imageUrl: '/shoes.jpg' }),
    makeItem('bag', 'accessories'),
  ];

  const { photoItems, prompt } = buildQwenOutfitPrompt(items);
  // Tee is omitted when outerwear covers it; hijab/jacket/cargos/sneakers all sent to Qwen
  assert.deepEqual(
    photoItems.map((i) => i.id),
    ['hijab', 'jacket', 'cargos', 'sneakers'],
  );
  assert.ok(prompt.includes('Image 1'));
  assert.ok(prompt.includes('Image 2'));
  assert.ok(prompt.includes('Image 5'));
  assert.ok(prompt.includes('bag'));
  assert.ok(prompt.includes('no pasted stickers'));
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
  assert.ok(friendly.includes('Local Neural AI'));
});

