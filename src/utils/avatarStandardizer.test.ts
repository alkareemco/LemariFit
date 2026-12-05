import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALYA_STUDIO_HEIGHT,
  ALYA_STUDIO_WIDTH,
  computeAlyaStudioPlacement,
  computeSubjectLightingFilter,
} from './avatarStandardizer';

test('computeAlyaStudioPlacement centers upright full-body cutout matching Alya frame proportions', () => {
  const res = computeAlyaStudioPlacement({
    cropWidth: 320,
    cropHeight: 880,
    torsoTiltRad: 0,
  });

  assert.equal(res.centerX, ALYA_STUDIO_WIDTH / 2);
  assert.equal(res.rotationRad, 0);
  // Bottom sits right at 95.5% of 960px height
  assert.ok(Math.abs(res.footY - ALYA_STUDIO_HEIGHT * 0.955) < 0.01);
  // Top crown sits near 6.8% of 960px height
  const crownY = res.centerY - res.drawHeight / 2;
  assert.ok(Math.abs(crownY - ALYA_STUDIO_HEIGHT * 0.068) < 1);
  // Aspect ratio strictly preserved
  assert.ok(Math.abs(res.drawWidth / res.drawHeight - 320 / 880) < 0.001);
});

test('computeAlyaStudioPlacement negates and clamps extreme torsoTiltRad while anchoring feet to floor', () => {
  const res = computeAlyaStudioPlacement({
    cropWidth: 500,
    cropHeight: 700,
    torsoTiltRad: 0.65,
  });

  // Negated and clamped to -0.22 rad
  assert.equal(res.rotationRad, -0.22);
  assert.ok(res.drawWidth <= ALYA_STUDIO_WIDTH * 0.72 + 1);
  assert.ok(res.shadowWidth >= ALYA_STUDIO_WIDTH * 0.16);
  assert.ok(res.shadowWidth <= ALYA_STUDIO_WIDTH * 0.44);
  assert.equal(res.footY, ALYA_STUDIO_HEIGHT * 0.955);
});

test('computeSubjectLightingFilter lifts very dark indoor photos without over-brightening bright studio shots', () => {
  const darkFilter = computeSubjectLightingFilter(65);
  const brightFilter = computeSubjectLightingFilter(145);

  assert.ok(darkFilter.includes('brightness(1.13)'));
  assert.ok(brightFilter.includes('brightness(1.02)'));
});
