import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRmbgCropBounds,
  normalizeRmbgAlpha,
  prepareRmbgInputTensor,
} from './rmbgSegmenter';

test('prepareRmbgInputTensor rescales RGBA 0..255 with ImageNet mean/std NCHW planes', () => {
  // 2x2 image: (0, 255, 128, 255) on all 4 pixels
  const rgba = new Uint8ClampedArray([
    0, 255, 128, 255,
    0, 255, 128, 255,
    0, 255, 128, 255,
    0, 255, 128, 255,
  ]);
  const tensor = prepareRmbgInputTensor(rgba, 2);
  assert.equal(tensor.length, 12);
  // Red channel = (0 - 0.485) / 0.229
  assert.ok(Math.abs(tensor[0] - -0.485 / 0.229) < 1e-4);
  // Green channel = (1 - 0.456) / 0.224
  assert.ok(Math.abs(tensor[4] - (1 - 0.456) / 0.224) < 1e-4);
  // Blue channel = (128/255 - 0.406) / 0.225
  assert.ok(Math.abs(tensor[8] - (128 / 255 - 0.406) / 0.225) < 1e-4);
});

test('normalizeRmbgAlpha stretches logits cleanly into 0..255 alpha bounds', () => {
  const raw = new Float32Array([0.1, 0.5, 0.9, 1.0]);
  const alpha = normalizeRmbgAlpha(raw);
  assert.equal(alpha[0], 0);
  assert.equal(alpha[3], 255);
  assert.ok(alpha[1] > 100 && alpha[1] < 160);
});

test('computeRmbgCropBounds finds tight opaque subject bounding box', () => {
  const alpha = new Uint8ClampedArray(6 * 6);
  // Paint 3x2 box at x: 2..4, y: 1..2
  for (let y = 1; y <= 2; y++) {
    for (let x = 2; x <= 4; x++) {
      alpha[y * 6 + x] = 240;
    }
  }
  const bounds = computeRmbgCropBounds(alpha, 6, 6);
  assert.equal(bounds.minX, 2);
  assert.equal(bounds.minY, 1);
  assert.equal(bounds.cropWidth, 3);
  assert.equal(bounds.cropHeight, 2);
});
