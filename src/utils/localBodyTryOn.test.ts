import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTopGarmentCutout,
  borderFloodCutout,
  computeBodyAnchorLayout,
  type PoseLandmark,
} from './localBodyTryOn';

function buildStandingPoseLandmarks(): PoseLandmark[] {
  const landmarks: PoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    visibility: 0.95,
  }));

  landmarks[0] = { x: 0.5, y: 0.14 }; // nose
  landmarks[2] = { x: 0.53, y: 0.12 }; // left eye
  landmarks[5] = { x: 0.47, y: 0.12 }; // right eye
  landmarks[7] = { x: 0.56, y: 0.13 }; // left ear
  landmarks[8] = { x: 0.44, y: 0.13 }; // right ear
  landmarks[11] = { x: 0.62, y: 0.28 }; // left shoulder
  landmarks[12] = { x: 0.38, y: 0.28 }; // right shoulder
  landmarks[23] = { x: 0.57, y: 0.54 }; // left hip
  landmarks[24] = { x: 0.43, y: 0.54 }; // right hip
  landmarks[25] = { x: 0.56, y: 0.72 }; // left knee
  landmarks[26] = { x: 0.44, y: 0.72 }; // right knee
  landmarks[27] = { x: 0.55, y: 0.9 }; // left ankle
  landmarks[28] = { x: 0.45, y: 0.9 }; // right ankle
  landmarks[31] = { x: 0.57, y: 0.94 }; // left foot index
  landmarks[32] = { x: 0.43, y: 0.94 }; // right foot index

  return landmarks;
}

test('computeBodyAnchorLayout aligns anatomical zones top-to-bottom', () => {
  const layout = computeBodyAnchorLayout(buildStandingPoseLandmarks(), 720, 960);
  assert.ok(layout);

  // Sunglasses at eye level, headwear above eyes, top below shoulders, bottoms below hips, shoes near ankles
  assert.ok(layout.headwear.cy < layout.sunglasses.cy);
  assert.ok(layout.sunglasses.cy < layout.top.cy);
  assert.ok(layout.top.cy < layout.bottoms.cy);
  assert.ok(layout.bottoms.cy < layout.leftFoot.cy);
  assert.ok(layout.outerwear.width > layout.top.width);
  assert.ok(layout.leftFoot.cx > layout.rightFoot.cx);
});

test('borderFloodCutout removes studio background while keeping interior white logo/stripes intact', () => {
  const w = 10;
  const h = 10;
  const pixels = new Uint8ClampedArray(w * h * 4);

  // Fill entire image with off-white studio background (245, 245, 245)
  for (let i = 0; i < w * h; i++) {
    pixels[i * 4] = 245;
    pixels[i * 4 + 1] = 245;
    pixels[i * 4 + 2] = 245;
    pixels[i * 4 + 3] = 255;
  }

  // Draw dark navy shirt box in center (x: 2..7, y: 2..7)
  for (let y = 2; y <= 7; y++) {
    for (let x = 2; x <= 7; x++) {
      const idx = (y * w + x) * 4;
      pixels[idx] = 25;
      pixels[idx + 1] = 35;
      pixels[idx + 2] = 55;
      pixels[idx + 3] = 255;
    }
  }

  // Put a white graphic logo inside the dark shirt at (4..5, 4..5) — must NOT be erased!
  for (let y = 4; y <= 5; y++) {
    for (let x = 4; x <= 5; x++) {
      const idx = (y * w + x) * 4;
      pixels[idx] = 245;
      pixels[idx + 1] = 245;
      pixels[idx + 2] = 245;
      pixels[idx + 3] = 255;
    }
  }

  const crop = borderFloodCutout(pixels, w, h);

  // Corner background should be transparent
  assert.equal(pixels[3], 0);
  // Dark shirt pixel at (2,2) should be opaque
  assert.equal(pixels[(2 * w + 2) * 4 + 3], 255);
  // Interior white graphic at (4,4) should remain opaque!
  assert.equal(pixels[(4 * w + 4) * 4 + 3], 255);
  assert.equal(crop.minX, 2);
  assert.equal(crop.minY, 2);
  assert.equal(crop.cropWidth, 6);
  assert.equal(crop.cropHeight, 6);
});

test('analyzeTopGarmentCutout separates hood and splayed sleeves from central torso', () => {
  const w = 40;
  const h = 40;
  const pixels = new Uint8ClampedArray(w * h * 4);

  const paintRect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        pixels[(y * w + x) * 4 + 3] = 255;
      }
    }
  };

  // Standing hood (y: 0..9, x: 15..24, width=10)
  paintRect(15, 0, 24, 9);
  // Central torso (y: 10..39, x: 10..29, width=20)
  paintRect(10, 10, 29, 39);
  // Separated splayed sleeves (y: 12..32, x: 1..7 and 32..38)
  paintRect(1, 12, 7, 32);
  paintRect(32, 12, 38, 32);

  const structure = analyzeTopGarmentCutout(pixels, w, h);
  assert.equal(structure.torsoLeft, 10);
  assert.equal(structure.torsoRight, 29);
  assert.equal(structure.shoulderY, 10);
});

