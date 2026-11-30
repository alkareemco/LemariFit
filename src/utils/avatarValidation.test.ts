import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFullBodyPoseLandmarks, type AvatarPoseLandmark } from './avatarValidation';

function makeStandingPose(overrides: Record<number, Partial<AvatarPoseLandmark>> = {}): AvatarPoseLandmark[] {
  const pts: AvatarPoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    visibility: 0.95,
  }));

  pts[0] = { x: 0.5, y: 0.14, visibility: 0.98 }; // nose
  pts[2] = { x: 0.48, y: 0.13, visibility: 0.98 };
  pts[5] = { x: 0.52, y: 0.13, visibility: 0.98 };
  pts[11] = { x: 0.42, y: 0.27, visibility: 0.98 }; // left shoulder
  pts[12] = { x: 0.58, y: 0.27, visibility: 0.98 }; // right shoulder
  pts[23] = { x: 0.44, y: 0.52, visibility: 0.96 }; // left hip
  pts[24] = { x: 0.56, y: 0.52, visibility: 0.96 }; // right hip
  pts[25] = { x: 0.44, y: 0.71, visibility: 0.95 }; // left knee
  pts[26] = { x: 0.56, y: 0.71, visibility: 0.95 }; // right knee
  pts[27] = { x: 0.45, y: 0.88, visibility: 0.92 }; // left ankle
  pts[28] = { x: 0.55, y: 0.88, visibility: 0.92 }; // right ankle

  for (const [idxStr, patch] of Object.entries(overrides)) {
    const idx = Number(idxStr);
    pts[idx] = { ...pts[idx], ...patch };
  }
  return pts;
}

test('validateFullBodyPoseLandmarks accepts demo-like head-to-toe standing pose', () => {
  const res = validateFullBodyPoseLandmarks(makeStandingPose());
  assert.equal(res.valid, true);
  assert.equal(res.reason, null);
  assert.deepEqual(res.detectedParts, {
    head: true,
    torso: true,
    hips: true,
    knees: true,
    ankles: true,
    fullSpanOk: true,
  });
});

test('validateFullBodyPoseLandmarks rejects empty/missing pose', () => {
  const res = validateFullBodyPoseLandmarks([]);
  assert.equal(res.valid, false);
  assert.ok(res.reason?.includes('tidak terdeteksi'));
});

test('validateFullBodyPoseLandmarks rejects half-body or closeup photo without visible knees/ankles', () => {
  const closeupPose = makeStandingPose({
    23: { y: 0.92, visibility: 0.1 },
    24: { y: 0.92, visibility: 0.1 },
    25: { y: 1.08, visibility: 0.05 },
    26: { y: 1.08, visibility: 0.05 },
    27: { y: 1.25, visibility: 0.02 },
    28: { y: 1.25, visibility: 0.02 },
  });
  const res = validateFullBodyPoseLandmarks(closeupPose);
  assert.equal(res.valid, false);
  assert.equal(res.detectedParts.ankles, false);
  assert.ok(res.reason?.includes('ditolak'));
});

test('validateFullBodyPoseLandmarks rejects cropped head', () => {
  const headless = makeStandingPose({
    0: { y: -0.05, visibility: 0.1 },
    2: { y: -0.05, visibility: 0.1 },
    5: { y: -0.05, visibility: 0.1 },
  });
  const res = validateFullBodyPoseLandmarks(headless);
  assert.equal(res.valid, false);
  assert.equal(res.detectedParts.head, false);
  assert.ok(res.reason?.includes('kepala'));
});

test('validateFullBodyPoseLandmarks rejects tiny far-away subject (<42% frame height)', () => {
  const tiny = makeStandingPose({
    0: { y: 0.45, visibility: 0.9 },
    11: { y: 0.50, visibility: 0.9 },
    12: { y: 0.50, visibility: 0.9 },
    23: { y: 0.60, visibility: 0.9 },
    24: { y: 0.60, visibility: 0.9 },
    25: { y: 0.68, visibility: 0.9 },
    26: { y: 0.68, visibility: 0.9 },
    27: { y: 0.74, visibility: 0.9 },
    28: { y: 0.74, visibility: 0.9 },
  });
  const res = validateFullBodyPoseLandmarks(tiny);
  assert.equal(res.valid, false);
  assert.equal(res.detectedParts.fullSpanOk, false);
});
