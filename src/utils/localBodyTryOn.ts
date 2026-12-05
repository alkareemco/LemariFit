import type { BodyProfile, WardrobeItem } from '../types/wardrobe';
import { isHijabSubCategoryOrLabel } from './wardrobeRules';
import {
  validateFullBodyPoseLandmarks,
  type AvatarPoseValidationResult,
} from './avatarValidation';

export interface PoseLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface AnchorBox {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
}

export interface ArmAnchor {
  shoulder: { x: number; y: number };
  elbow: { x: number; y: number };
  wrist: { x: number; y: number };
  length: number;
  angle: number;
}

export interface BodyAnchorLayout {
  torsoAngle: number;
  eyeAngle: number;
  neckTopY: number;
  waistTopY: number;
  shoulderSpan: number;
  torsoHeight: number;
  shoulderMid: { x: number; y: number };
  hipMid: { x: number; y: number };
  faceOval: { cx: number; cy: number; rx: number; ry: number };
  viewerRightArm: ArmAnchor; // person's right arm (viewer left side of photo)
  viewerLeftArm: ArmAnchor;  // person's left arm (viewer right side of photo)
  top: AnchorBox;
  outerwear: AnchorBox;
  onePiece: AnchorBox;
  bottoms: AnchorBox;
  hijab: AnchorBox;
  headwear: AnchorBox;
  sunglasses: AnchorBox;
  leftFoot: AnchorBox;
  rightFoot: AnchorBox;
  bag: AnchorBox;
}

function dist2D(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function clampAngle(rad: number, maxAbs = 0.42): number {
  let a = rad;
  while (a > Math.PI / 2) a -= Math.PI;
  while (a < -Math.PI / 2) a += Math.PI;
  return Math.max(-maxAbs, Math.min(maxAbs, a));
}

export function computeBodyAnchorLayout(
  landmarks: PoseLandmark[],
  canvasWidth: number,
  canvasHeight: number,
): BodyAnchorLayout | null {
  if (!landmarks || landmarks.length < 29) return null;

  const pt = (idx: number) => ({
    x: landmarks[idx].x * canvasWidth,
    y: landmarks[idx].y * canvasHeight,
    vis: landmarks[idx].visibility ?? 1,
  });

  const nose = pt(0);
  const leftEye = pt(2);
  const rightEye = pt(5);
  const leftEar = pt(7);
  const rightEar = pt(8);
  const mouthLeft = landmarks[9] ? pt(9) : { x: nose.x + 8, y: nose.y + 18, vis: 1 };
  const mouthRight = landmarks[10] ? pt(10) : { x: nose.x - 8, y: nose.y + 18, vis: 1 };
  const ls = pt(11);
  const rs = pt(12);
  const le = landmarks[13] ? pt(13) : { x: ls.x + 12, y: ls.y + 90, vis: 0.7 };
  const re = landmarks[14] ? pt(14) : { x: rs.x - 12, y: rs.y + 90, vis: 0.7 };
  const lw = landmarks[15] ? pt(15) : { x: le.x + 6, y: le.y + 85, vis: 0.7 };
  const rw = landmarks[16] ? pt(16) : { x: re.x - 6, y: re.y + 85, vis: 0.7 };
  const lh = pt(23);
  const rh = pt(24);
  const la = pt(27);
  const ra = pt(28);
  const lf = landmarks[31] ? pt(31) : { x: la.x + 8, y: la.y + 16, vis: la.vis };
  const rf = landmarks[32] ? pt(32) : { x: ra.x - 8, y: ra.y + 16, vis: ra.vis };

  const shoulderSpan = Math.max(
    canvasWidth * 0.14,
    dist2D(ls.x, ls.y, rs.x, rs.y),
  );
  const hipSpan = Math.max(
    shoulderSpan * 0.68,
    dist2D(lh.x, lh.y, rh.x, rh.y),
  );

  const shoulderMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  const hipMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const ankleMid = {
    x: (la.x + ra.x) / 2,
    y: Math.max(hipMid.y + shoulderSpan * 0.9, (la.y + ra.y) / 2),
  };

  const torsoHeight = Math.max(
    shoulderSpan * 0.9,
    dist2D(shoulderMid.x, shoulderMid.y, hipMid.x, hipMid.y),
  );
  const legHeight = Math.max(
    torsoHeight * 0.95,
    dist2D(hipMid.x, hipMid.y, ankleMid.x, ankleMid.y),
  );

  const torsoAngle = clampAngle(Math.atan2(ls.y - rs.y, ls.x - rs.x));
  const eyeAngle = clampAngle(Math.atan2(leftEye.y - rightEye.y, leftEye.x - rightEye.x), 0.35);

  const eyeMid = { x: (leftEye.x + rightEye.x) / 2, y: (leftEye.y + rightEye.y) / 2 };
  const mouthMidY = (mouthLeft.y + mouthRight.y) / 2;
  const eyeSpan = Math.max(shoulderSpan * 0.18, dist2D(leftEye.x, leftEye.y, rightEye.x, rightEye.y));
  const earSpan = Math.max(shoulderSpan * 0.32, dist2D(leftEar.x, leftEar.y, rightEar.x, rightEar.y));
  const headWidth = Math.max(earSpan * 1.38, shoulderSpan * 0.45);
  const headHeight = Math.max(headWidth * 1.24, Math.abs(shoulderMid.y - eyeMid.y) * 1.12);

  const faceCx = (nose.x + eyeMid.x) / 2;
  const faceCy = eyeMid.y * 0.42 + mouthMidY * 0.58;
  const neckTopY = Math.max(mouthMidY + headHeight * 0.16, shoulderMid.y - torsoHeight * 0.14);

  const footBaseW = Math.max(shoulderSpan * 0.22, dist2D(la.x, la.y, lf.x, lf.y) * 0.92);
  const footBaseH = footBaseW * 0.62;

  const waistTopY = hipMid.y - torsoHeight * 0.14;
  const hemBottomY = Math.max(la.y, ra.y) + shoulderSpan * 0.11;
  const fullBottomH = Math.max(legHeight * 1.12, hemBottomY - waistTopY);

  // Natural crown-to-clavicle hijab wrap framing forehead, cheeks, chin, and neck cleanly
  const crownTopY = eyeMid.y - headHeight * 0.62;
  const drapeBottomY = shoulderMid.y + torsoHeight * 0.04;
  const hijabH = Math.max(headHeight * 1.66, drapeBottomY - crownTopY);
  const hijabCy = (crownTopY + drapeBottomY) / 2;

  const rightArmLen = Math.max(torsoHeight * 0.85, dist2D(rs.x, rs.y, rw.x, rw.y));
  const leftArmLen = Math.max(torsoHeight * 0.85, dist2D(ls.x, ls.y, lw.x, lw.y));

  return {
    torsoAngle,
    eyeAngle,
    neckTopY,
    waistTopY,
    shoulderSpan,
    torsoHeight,
    shoulderMid,
    hipMid,
    faceOval: {
      cx: faceCx,
      cy: eyeMid.y * 0.48 + mouthMidY * 0.52,
      rx: headWidth * 0.305,
      ry: headHeight * 0.365,
    },
    viewerRightArm: {
      shoulder: { x: rs.x, y: rs.y },
      elbow: { x: re.x, y: re.y },
      wrist: { x: rw.x, y: rw.y },
      length: rightArmLen,
      angle: Math.atan2(rw.y - rs.y, rw.x - rs.x),
    },
    viewerLeftArm: {
      shoulder: { x: ls.x, y: ls.y },
      elbow: { x: le.x, y: le.y },
      wrist: { x: lw.x, y: lw.y },
      length: leftArmLen,
      angle: Math.atan2(lw.y - ls.y, lw.x - ls.x),
    },
    top: {
      cx: shoulderMid.x * 0.55 + hipMid.x * 0.45,
      cy: shoulderMid.y + torsoHeight * 0.46,
      width: shoulderSpan * 1.38,
      height: torsoHeight * 1.2,
      angle: torsoAngle,
    },
    outerwear: {
      cx: shoulderMid.x * 0.55 + hipMid.x * 0.45,
      cy: shoulderMid.y + torsoHeight * 0.46,
      width: shoulderSpan * 1.44,
      height: torsoHeight * 1.26,
      angle: torsoAngle,
    },
    onePiece: {
      cx: shoulderMid.x * 0.4 + hipMid.x * 0.35 + ankleMid.x * 0.25,
      cy: (shoulderMid.y + ankleMid.y) / 2 + torsoHeight * 0.04,
      width: Math.max(shoulderSpan * 1.64, hipSpan * 2.1),
      height: torsoHeight * 0.98 + legHeight * 1.04,
      angle: torsoAngle * 0.5,
    },
    bottoms: {
      cx: hipMid.x * 0.55 + ankleMid.x * 0.45,
      cy: waistTopY + fullBottomH * 0.5,
      width: Math.max(hipSpan * 2.02, shoulderSpan * 1.28),
      height: fullBottomH,
      angle: clampAngle(Math.atan2(ankleMid.x - hipMid.x, ankleMid.y - hipMid.y) * -0.45, 0.2),
    },
    hijab: {
      cx: faceCx,
      cy: hijabCy,
      width: headWidth * 1.42,
      height: hijabH,
      angle: eyeAngle * 0.45,
    },
    headwear: {
      cx: eyeMid.x,
      cy: eyeMid.y - headHeight * 0.48,
      width: headWidth * 1.26,
      height: headHeight * 0.72,
      angle: eyeAngle,
    },
    sunglasses: {
      cx: eyeMid.x,
      cy: eyeMid.y,
      width: eyeSpan * 2.28,
      height: eyeSpan * 0.9,
      angle: eyeAngle,
    },
    leftFoot: {
      cx: la.x * 0.45 + lf.x * 0.55,
      cy: la.y * 0.36 + lf.y * 0.64,
      width: footBaseW * 0.78,
      height: footBaseH * 0.78,
      angle: 0.04,
    },
    rightFoot: {
      cx: ra.x * 0.45 + rf.x * 0.55,
      cy: ra.y * 0.36 + rf.y * 0.64,
      width: footBaseW * 0.78,
      height: footBaseH * 0.78,
      angle: -0.04,
    },
    bag: {
      cx: Math.min(canvasWidth * 0.85, Math.max(lh.x, rh.x) + shoulderSpan * 0.14),
      cy: hipMid.y + torsoHeight * 0.02,
      width: shoulderSpan * 0.54,
      height: shoulderSpan * 0.44,
      angle: -0.18,
    },
  };
}

export interface TopGarmentStructure {
  torsoLeft: number;
  torsoRight: number;
  shoulderY: number;
}

/**
 * Finds the torso body column & shoulder line on flat-lay tops/jackets so splayed sleeves
 * and standing hoods don't shrink the garment torso onto the wearer's stomach.
 */
export function analyzeTopGarmentCutout(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): TopGarmentStructure {
  const rowSpans: Array<{ left: number; right: number; span: number }> = [];
  const midX = Math.floor(width / 2);

  for (let y = 0; y < height; y++) {
    let cLeft = midX;
    let cRight = midX;
    const midAlpha = pixels[(y * width + midX) * 4 + 3];

    if (midAlpha > 36) {
      while (cLeft > 0 && pixels[(y * width + cLeft - 1) * 4 + 3] > 36) cLeft--;
      while (cRight + 1 < width && pixels[(y * width + cRight + 1) * 4 + 3] > 36) cRight++;
      rowSpans.push({ left: cLeft, right: cRight, span: cRight - cLeft + 1 });
    } else {
      let minX = width;
      let maxX = -1;
      for (let x = 0; x < width; x++) {
        if (pixels[(y * width + x) * 4 + 3] > 36) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
      rowSpans.push(
        maxX >= minX
          ? { left: minX, right: maxX, span: maxX - minX + 1 }
          : { left: 0, right: width - 1, span: 0 },
      );
    }
  }

  const hemLefts: number[] = [];
  const hemRights: number[] = [];
  const yStart = Math.floor(height * 0.62);
  const yEnd = Math.floor(height * 0.92);
  for (let y = yStart; y <= yEnd; y++) {
    const r = rowSpans[y];
    if (r && r.span >= width * 0.24) {
      hemLefts.push(r.left);
      hemRights.push(r.right);
    }
  }

  if (hemLefts.length === 0) {
    return {
      torsoLeft: Math.round(width * 0.16),
      torsoRight: Math.round(width * 0.84),
      shoulderY: 0,
    };
  }

  hemLefts.sort((a, b) => a - b);
  hemRights.sort((a, b) => a - b);
  const torsoLeft = hemLefts[Math.floor(hemLefts.length / 2)];
  const torsoRight = hemRights[Math.floor(hemRights.length / 2)];
  const torsoWidth = Math.max(width * 0.3, torsoRight - torsoLeft + 1);

  let shoulderY = 0;
  const scanLimit = Math.floor(height * 0.5);
  for (let y = 0; y < scanLimit; y++) {
    const r = rowSpans[y];
    if (r && r.span >= torsoWidth * 0.88) {
      shoulderY = y;
      break;
    }
  }

  if (shoulderY < height * 0.08) {
    shoulderY = 0;
  }

  return { torsoLeft, torsoRight, shoulderY };
}

export interface CutoutCrop {
  minX: number;
  minY: number;
  cropWidth: number;
  cropHeight: number;
  removedRatio: number;
}

function sampleEdgeColor(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  predicate: (x: number, y: number) => boolean,
): [number, number, number] | null {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (predicate(x, y)) {
        const idx = (y * width + x) * 4;
        if (pixels[idx + 3] > 20) {
          rs.push(pixels[idx]);
          gs.push(pixels[idx + 1]);
          bs.push(pixels[idx + 2]);
        }
      }
    }
  }
  if (rs.length === 0) return null;
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const m = Math.floor(rs.length / 2);
  return [rs[m], gs[m], bs[m]];
}

/**
 * Edge-aware connected-BFS border flood-fill cutout on RGBA pixels.
 * Uses multi-border edge seeding (handles window frames alongside studio walls)
 * and local step continuity so tonal outfits don't shred into vertical streaks.
 */
export function borderFloodCutout(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): CutoutCrop {
  const total = width * height;
  if (total === 0) {
    return { minX: 0, minY: 0, cropWidth: width, cropHeight: height, removedRatio: 0 };
  }

  const globalBg = sampleEdgeColor(
    pixels,
    width,
    height,
    (x, y) => x < 2 || x >= width - 2 || y < 2 || y >= height - 2,
  );
  if (!globalBg) {
    return computeAlphaBounds(pixels, width, height, 0);
  }
  const [bgR, bgG, bgB] = globalBg;

  const edgeColors = [
    globalBg,
    sampleEdgeColor(pixels, width, height, (x) => x < 2),
    sampleEdgeColor(pixels, width, height, (x) => x >= width - 2),
    sampleEdgeColor(pixels, width, height, (_x, y) => y < 2),
    sampleEdgeColor(pixels, width, height, (_x, y) => y >= height - 2),
  ].filter((c): c is [number, number, number] => c !== null);

  // Sample center 36% patch to gauge contrast between garment and studio backdrop
  const cR: number[] = [];
  const cG: number[] = [];
  const cB: number[] = [];
  const x0 = Math.floor(width * 0.32);
  const x1 = Math.ceil(width * 0.68);
  const y0 = Math.floor(height * 0.32);
  const y1 = Math.ceil(height * 0.68);
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const idx = (y * width + x) * 4;
      if (pixels[idx + 3] > 20) {
        cR.push(pixels[idx]);
        cG.push(pixels[idx + 1]);
        cB.push(pixels[idx + 2]);
      }
    }
  }
  let centerBorderDiff = 120;
  if (cR.length > 0) {
    cR.sort((a, b) => a - b);
    cG.sort((a, b) => a - b);
    cB.sort((a, b) => a - b);
    const cm = Math.floor(cR.length / 2);
    centerBorderDiff = Math.hypot(cR[cm] - bgR, cG[cm] - bgG, cB[cm] - bgB);
  }

  const isLowContrastTonal = centerBorderDiff < 42;
  const hardThreshold = isLowContrastTonal
    ? 20
    : Math.min(44, Math.max(18, centerBorderDiff * 0.62));
  const softThreshold = hardThreshold + 16;
  const stepThreshold = isLowContrastTonal ? 11 : 28;

  const colorDist = (idx: number) =>
    Math.hypot(pixels[idx] - bgR, pixels[idx + 1] - bgG, pixels[idx + 2] - bgB);

  const minEdgeDist = (idx: number) => {
    let minD = Infinity;
    for (const [er, eg, eb] of edgeColors) {
      const d = Math.hypot(pixels[idx] - er, pixels[idx + 1] - eg, pixels[idx + 2] - eb);
      if (d < minD) minD = d;
    }
    return minD;
  };

  const stepDist = (idxA: number, idxB: number) =>
    Math.hypot(
      pixels[idxA] - pixels[idxB],
      pixels[idxA + 1] - pixels[idxB + 1],
      pixels[idxA + 2] - pixels[idxB + 2],
    );

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const seedBorder = (x: number, y: number) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    const idx = pos * 4;
    if (pixels[idx + 3] < 20 || minEdgeDist(idx) <= hardThreshold) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < width; x++) {
    seedBorder(x, 0);
    seedBorder(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    seedBorder(0, y);
    seedBorder(width - 1, y);
  }

  const tryStep = (fromIdx: number, nx: number, ny: number) => {
    const pos = ny * width + nx;
    if (visited[pos]) return;
    const idx = pos * 4;
    if (
      pixels[idx + 3] < 20 ||
      (minEdgeDist(idx) <= hardThreshold && stepDist(fromIdx, idx) <= stepThreshold)
    ) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % width;
    const y = (pos - x) / width;
    const fromIdx = pos * 4;

    if (x > 0) tryStep(fromIdx, x - 1, y);
    if (x + 1 < width) tryStep(fromIdx, x + 1, y);
    if (y > 0) tryStep(fromIdx, x, y - 1);
    if (y + 1 < height) tryStep(fromIdx, x, y + 1);
  }

  const removedRatio = tail / total;
  if (removedRatio > 0.86 || removedRatio < 0.02) {
    return { minX: 0, minY: 0, cropWidth: width, cropHeight: height, removedRatio };
  }

  if (isLowContrastTonal && width >= 24) {
    const maxHoleSpan = Math.max(3, Math.round(width * 0.04));
    for (let y = 1; y < height - 1; y++) {
      let x = 0;
      while (x < width) {
        if (!visited[y * width + x]) {
          let gx = x + 1;
          while (gx < width && visited[y * width + gx]) gx++;
          const gap = gx - x - 1;
          if (gap > 0 && gap <= maxHoleSpan && gx < width) {
            for (let fx = x + 1; fx < gx; fx++) {
              visited[y * width + fx] = 0;
            }
          }
          x = gx;
        } else {
          x++;
        }
      }
    }
  }

  let keptOpaqueCount = 0;
  for (let i = 0; i < total; i++) {
    if (visited[i]) {
      pixels[i * 4 + 3] = 0;
      continue;
    }
    const x = i % width;
    const y = (i - x) / width;
    const touchesBg =
      (x > 0 && visited[i - 1]) ||
      (x + 1 < width && visited[i + 1]) ||
      (y > 0 && visited[i - width]) ||
      (y + 1 < height && visited[i + width]);
    if (touchesBg) {
      const d = colorDist(i * 4);
      if (d < softThreshold) {
        const factor = Math.max(0, Math.min(1, (d - hardThreshold) / (softThreshold - hardThreshold)));
        pixels[i * 4 + 3] = Math.round(pixels[i * 4 + 3] * factor);
      }
    }
    if (pixels[i * 4 + 3] > 36) keptOpaqueCount++;
  }

  const crop = computeAlphaBounds(pixels, width, height, removedRatio);
  const boxArea = Math.max(1, crop.cropWidth * crop.cropHeight);
  const fillDensity = keptOpaqueCount / boxArea;

  if (isLowContrastTonal && width >= 24 && fillDensity < 0.56) {
    for (let i = 0; i < total; i++) {
      pixels[i * 4 + 3] = 255;
    }
    return { minX: 0, minY: 0, cropWidth: width, cropHeight: height, removedRatio: 0 };
  }

  return crop;
}

function computeAlphaBounds(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  removedRatio: number,
): CutoutCrop {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = pixels[(y * width + x) * 4 + 3];
      if (a > 36) {
        const hasNeighbor =
          (x + 1 < width && pixels[(y * width + x + 1) * 4 + 3] > 36) ||
          (y + 1 < height && pixels[((y + 1) * width + x) * 4 + 3] > 36) ||
          width <= 12;
        if (hasNeighbor) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { minX: 0, minY: 0, cropWidth: width, cropHeight: height, removedRatio };
  }

  return {
    minX,
    minY,
    cropWidth: maxX - minX + 1,
    cropHeight: maxY - minY + 1,
    removedRatio,
  };
}

let cachedPoseLandmarkerPromise: Promise<import('@mediapipe/tasks-vision').PoseLandmarker> | null =
  null;
let cachedAvatarValidatorPromise: Promise<import('@mediapipe/tasks-vision').PoseLandmarker> | null =
  null;

async function createPoseLandmarker(
  outputSegmentationMasks: boolean,
): Promise<import('@mediapipe/tasks-vision').PoseLandmarker> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');

  let vision;
  try {
    vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
  } catch {
    vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm',
    );
  }

  try {
    return await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: './mediapipe/models/pose_landmarker_lite.task',
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      numPoses: 1,
      outputSegmentationMasks,
    });
  } catch {
    return await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
        delegate: 'CPU',
      },
      runningMode: 'IMAGE',
      numPoses: 1,
      outputSegmentationMasks,
    });
  }
}

async function getPoseLandmarker(): Promise<import('@mediapipe/tasks-vision').PoseLandmarker> {
  if (!cachedPoseLandmarkerPromise) {
    cachedPoseLandmarkerPromise = createPoseLandmarker(true);
  }
  return cachedPoseLandmarkerPromise;
}

async function getAvatarValidatorLandmarker(): Promise<
  import('@mediapipe/tasks-vision').PoseLandmarker
> {
  if (!cachedAvatarValidatorPromise) {
    cachedAvatarValidatorPromise = createPoseLandmarker(false);
  }
  return cachedAvatarValidatorPromise;
}

function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function makeCutoutCanvasAsync(
  img: HTMLImageElement,
  useNeural: boolean = true,
): Promise<{ canvas: HTMLCanvasElement; isPhotoCutout: boolean }> {
  if (useNeural) {
    try {
      const { segmentGarmentWithRmbg } = await import('./rmbgSegmenter');
      const neuralCutout = await segmentGarmentWithRmbg(img);
      if (neuralCutout) {
        return { canvas: neuralCutout, isPhotoCutout: true };
      }
    } catch {
      // Fallback cleanly to edge-aware border flood-fill
    }
  }

  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const temp = document.createElement('canvas');
  temp.width = w;
  temp.height = h;
  const tCtx = temp.getContext('2d');
  if (!tCtx) return { canvas: temp, isPhotoCutout: false };

  tCtx.drawImage(img, 0, 0, w, h);
  const imageData = tCtx.getImageData(0, 0, w, h);
  const crop = borderFloodCutout(imageData.data, w, h);
  tCtx.putImageData(imageData, 0, 0);

  if (crop.removedRatio < 0.02 || crop.removedRatio > 0.86) {
    const insetX = Math.round(w * 0.2);
    const insetY = Math.round(h * 0.08);
    const trimW = Math.max(1, w - insetX * 2);
    const trimH = Math.max(1, h - insetY * 2);

    const trimmed = document.createElement('canvas');
    trimmed.width = trimW;
    trimmed.height = trimH;
    const rCtx = trimmed.getContext('2d');
    if (!rCtx) return { canvas: temp, isPhotoCutout: false };
    rCtx.drawImage(temp, insetX, insetY, trimW, trimH, 0, 0, trimW, trimH);
    return { canvas: trimmed, isPhotoCutout: false };
  }

  const cropped = document.createElement('canvas');
  cropped.width = crop.cropWidth;
  cropped.height = crop.cropHeight;
  const cCtx = cropped.getContext('2d');
  if (!cCtx) return { canvas: temp, isPhotoCutout: true };
  cCtx.drawImage(
    temp,
    crop.minX,
    crop.minY,
    crop.cropWidth,
    crop.cropHeight,
    0,
    0,
    crop.cropWidth,
    crop.cropHeight,
  );
  return { canvas: cropped, isPhotoCutout: true };
}

function makeSilhouetteGarmentFallback(item: WardrobeItem): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 240;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const fill = /^#[0-9A-Fa-f]{6}$/.test(item.colorHex) ? item.colorHex : '#374151';
  const label = `${item.name} ${item.subCategory}`.toLowerCase();
  ctx.fillStyle = fill;

  if (item.locker === 'accessories' && (label.includes('bag') || label.includes('sling') || label.includes('tote'))) {
    ctx.beginPath();
    ctx.moveTo(24, 72);
    ctx.quadraticCurveTo(120, 108, 216, 72);
    ctx.quadraticCurveTo(206, 178, 120, 186);
    ctx.quadraticCurveTo(34, 178, 24, 72);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(48, 92);
    ctx.quadraticCurveTo(120, 122, 192, 92);
    ctx.stroke();
  } else if (
    item.locker === 'accessories' &&
    (label.includes('shade') || label.includes('sunglass') || label.includes('glass'))
  ) {
    ctx.strokeStyle = fill;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(22, 86, 86, 54, 24);
    ctx.roundRect(132, 86, 86, 54, 24);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(108, 108);
    ctx.lineTo(132, 108);
    ctx.stroke();
  } else if (item.locker === 'bottoms') {
    ctx.beginPath();
    ctx.moveTo(56, 20);
    ctx.lineTo(184, 20);
    ctx.lineTo(196, 224);
    ctx.lineTo(132, 224);
    ctx.lineTo(120, 108);
    ctx.lineTo(108, 224);
    ctx.lineTo(44, 224);
    ctx.closePath();
    ctx.fill();
  } else if (item.locker === 'footwear') {
    ctx.beginPath();
    ctx.roundRect(30, 110, 180, 90, 26);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(64, 24);
    ctx.lineTo(176, 24);
    ctx.lineTo(222, 86);
    ctx.lineTo(188, 112);
    ctx.lineTo(174, 84);
    ctx.lineTo(174, 218);
    ctx.lineTo(66, 218);
    ctx.lineTo(66, 84);
    ctx.lineTo(52, 112);
    ctx.lineTo(18, 86);
    ctx.closePath();
    ctx.fill();
  }
  return c;
}

/**
 * Tailored Pashmina / Hijab drape covering hair, ears, chin-line, and neck with
 * softly diffused fabric weave (no harsh tabletop lines) and sculpted studio drape shadows.
 */
function drawTailoredHijabDrape(
  ctx: CanvasRenderingContext2D,
  item: WardrobeItem,
  box: AnchorBox,
  faceOval: { cx: number; cy: number; rx: number; ry: number },
  sourceCanvas?: HTMLCanvasElement,
) {
  const fill = /^#[0-9A-Fa-f]{6}$/.test(item.colorHex) ? item.colorHex : '#D6C7B2';

  const temp = document.createElement('canvas');
  temp.width = ctx.canvas.width;
  temp.height = ctx.canvas.height;
  const tCtx = temp.getContext('2d');
  if (!tCtx) return;

  tCtx.save();
  tCtx.translate(box.cx, box.cy);
  tCtx.rotate(box.angle);

  const w = box.width;
  const h = box.height;

  // Natural tapered wrap around crown, cheeks, chin, and upper collarbones
  tCtx.beginPath();
  tCtx.moveTo(-w * 0.44, -h * 0.06);
  tCtx.bezierCurveTo(-w * 0.44, -h * 0.52, w * 0.44, -h * 0.52, w * 0.44, -h * 0.06);
  tCtx.bezierCurveTo(w * 0.45, h * 0.16, w * 0.38, h * 0.36, w * 0.22, h * 0.44);
  tCtx.quadraticCurveTo(0, h * 0.5, -w * 0.22, h * 0.44);
  tCtx.bezierCurveTo(-w * 0.38, h * 0.36, -w * 0.45, h * 0.16, -w * 0.44, -h * 0.06);
  tCtx.closePath();
  tCtx.clip();

  tCtx.fillStyle = fill;
  tCtx.fillRect(-w / 2, -h / 2, w, h);

  if (sourceCanvas) {
    const sx = Math.round(sourceCanvas.width * 0.34);
    const sy = Math.round(sourceCanvas.height * 0.34);
    const sw = Math.max(1, Math.round(sourceCanvas.width * 0.32));
    const sh = Math.max(1, Math.round(sourceCanvas.height * 0.32));
    tCtx.filter = 'blur(12px) saturate(0.95)';
    tCtx.globalAlpha = 0.34;
    tCtx.drawImage(sourceCanvas, sx, sy, sw, sh, -w * 0.55, -h * 0.55, w * 1.1, h * 1.1);
    tCtx.filter = 'none';
    tCtx.globalAlpha = 1;
  }

  // Sculpted wrap fold & ambient shading
  const grad = tCtx.createLinearGradient(-w * 0.42, -h * 0.42, w * 0.42, h * 0.44);
  grad.addColorStop(0, 'rgba(255,255,255,0.20)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.02)');
  grad.addColorStop(0.75, 'rgba(0,0,0,0.11)');
  grad.addColorStop(1, 'rgba(0,0,0,0.19)');
  tCtx.fillStyle = grad;
  tCtx.fillRect(-w / 2, -h / 2, w, h);

  // Subtle curved under-chin chiffon fold line
  tCtx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
  tCtx.lineWidth = Math.max(1.5, w * 0.014);
  tCtx.beginPath();
  tCtx.moveTo(-w * 0.24, h * 0.11);
  tCtx.quadraticCurveTo(0, h * 0.26, w * 0.24, h * 0.11);
  tCtx.stroke();
  tCtx.restore();

  // Soft feathered face window hugging forehead, cheeks, and chin cleanly
  tCtx.save();
  tCtx.globalCompositeOperation = 'destination-out';
  tCtx.filter = 'blur(4px)';
  tCtx.fillStyle = '#000';
  tCtx.beginPath();
  tCtx.ellipse(faceOval.cx, faceOval.cy - faceOval.ry * 0.05, faceOval.rx * 0.98, faceOval.ry * 0.96, 0, 0, Math.PI * 2);
  tCtx.fill();
  tCtx.filter = 'none';
  tCtx.restore();

  ctx.save();
  ctx.globalAlpha = 0.96;
  ctx.shadowColor = 'rgba(17, 24, 39, 0.16)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  ctx.drawImage(temp, 0, 0);
  ctx.restore();
}

/**
 * Draws a sleek fitted sleeve capsule overlapping the natural shoulder socket
 * (zero bare armpit or shoulder gaps) along shoulder -> elbow/wrist.
 */
function drawSleeveCapsule(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  arm: ArmAnchor,
  armReach: number,
  sleeveRadius: number,
) {
  const endX = arm.shoulder.x + (arm.wrist.x - arm.shoulder.x) * armReach;
  const endY = arm.shoulder.y + (arm.wrist.y - arm.shoulder.y) * armReach;

  ctx.save();
  ctx.shadowColor = 'rgba(17, 24, 39, 0.16)';
  ctx.shadowBlur = 7;
  ctx.beginPath();
  const dx = endX - arm.shoulder.x;
  const dy = endY - arm.shoulder.y;
  const len = Math.max(10, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  // Wider cap overlapping torso shoulder seam cleanly down to tapered forearm/cuff
  const rTop = sleeveRadius;
  const rBot = sleeveRadius * 0.78;
  ctx.moveTo(arm.shoulder.x + nx * rTop, arm.shoulder.y + ny * rTop);
  ctx.arc(arm.shoulder.x, arm.shoulder.y, rTop, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(endX - nx * rBot, endY - ny * rBot);
  ctx.arc(endX, endY, rBot, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
  ctx.clip();

  const midX = (arm.shoulder.x + endX) / 2;
  const midY = (arm.shoulder.y + endY) / 2;
  const boxAngle = Math.atan2(dy, dx) - Math.PI / 2;

  ctx.translate(midX, midY);
  ctx.rotate(boxAngle);
  ctx.drawImage(
    source,
    sx,
    sy,
    Math.max(1, sw),
    Math.max(1, sh),
    -rTop * 1.15,
    -len * 0.56,
    rTop * 2.3,
    len * 1.14,
  );
  ctx.restore();
}

function drawTopWithPoseParts(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  box: AnchorBox,
  layout: BodyAnchorLayout,
  options: { isOuterwear: boolean },
) {
  const sCtx = source.getContext('2d');
  if (!sCtx) {
    drawAnchorCanvas(ctx, source, box);
    return;
  }

  const w = source.width;
  const h = source.height;
  const pixels = sCtx.getImageData(0, 0, w, h).data;
  const structure = analyzeTopGarmentCutout(pixels, w, h);
  const torsoW = Math.max(12, structure.torsoRight - structure.torsoLeft + 1);
  const torsoH = Math.max(12, h - structure.shoulderY);

  // 1. Optional hood behind collar/neck (protected below face oval)
  if (structure.shoulderY > h * 0.08) {
    const hoodPad = Math.round(torsoW * 0.08);
    const hsx = Math.max(0, structure.torsoLeft - hoodPad);
    const hsw = Math.min(w - hsx, torsoW + hoodPad * 2);
    const hoodDestH = (structure.shoulderY / torsoH) * box.height * 0.85;
    const hoodDestW = box.width * 0.56;
    const hoodTop = box.cy - box.height / 2 - hoodDestH * 0.62;

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      0,
      Math.max(0, layout.faceOval.cy + layout.faceOval.ry * 0.68),
      ctx.canvas.width,
      ctx.canvas.height,
    );
    ctx.clip();
    ctx.translate(box.cx, hoodTop + hoodDestH / 2);
    ctx.rotate(box.angle);
    ctx.drawImage(source, hsx, 0, hsw, structure.shoulderY, -hoodDestW / 2, -hoodDestH / 2, hoodDestW, hoodDestH);
    ctx.restore();
  }

  // 2. Fitted arm-capsule sleeves nestled smoothly over natural deltoid shoulder caps
  const isLongSleeve = options.isOuterwear || torsoH > w * 0.58;
  const armReach = options.isOuterwear ? 0.92 : 0.42;
  const sleeveRadius = layout.shoulderSpan * (options.isOuterwear ? 0.192 : 0.175);
  const sleeveH = Math.round(torsoH * (isLongSleeve ? 0.82 : 0.52));

  if (structure.torsoLeft > w * 0.06) {
    drawSleeveCapsule(
      ctx,
      source,
      0,
      structure.shoulderY,
      structure.torsoLeft,
      sleeveH,
      {
        ...layout.viewerRightArm,
        shoulder: {
          x: layout.viewerRightArm.shoulder.x + layout.shoulderSpan * 0.015,
          y: layout.viewerRightArm.shoulder.y - layout.torsoHeight * 0.012,
        },
      },
      armReach,
      sleeveRadius,
    );
  }

  if (w - structure.torsoRight > w * 0.06) {
    drawSleeveCapsule(
      ctx,
      source,
      structure.torsoRight,
      structure.shoulderY,
      w - structure.torsoRight,
      sleeveH,
      {
        ...layout.viewerLeftArm,
        shoulder: {
          x: layout.viewerLeftArm.shoulder.x - layout.shoulderSpan * 0.015,
          y: layout.viewerLeftArm.shoulder.y - layout.torsoHeight * 0.012,
        },
      },
      armReach,
      sleeveRadius,
    );
  }

  // 3. Central torso garment clipped to a natural sloped-shoulder & neckline silhouette
  ctx.save();
  ctx.shadowColor = 'rgba(17, 24, 39, 0.22)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);

  const bw = box.width;
  const bh = box.height;
  ctx.beginPath();
  ctx.moveTo(-bw * 0.495, -bh * 0.375);
  ctx.quadraticCurveTo(-bw * 0.36, -bh * 0.48, -bw * 0.22, -bh * 0.49);
  ctx.quadraticCurveTo(0, -bh * 0.43, bw * 0.22, -bh * 0.49);
  ctx.quadraticCurveTo(bw * 0.36, -bh * 0.48, bw * 0.495, -bh * 0.375);
  ctx.lineTo(bw * 0.47, bh * 0.46);
  ctx.quadraticCurveTo(0, bh * 0.5, -bw * 0.47, bh * 0.46);
  ctx.closePath();
  ctx.clip();

  ctx.drawImage(
    source,
    structure.torsoLeft,
    structure.shoulderY,
    torsoW,
    torsoH,
    -bw / 2,
    -bh / 2,
    bw,
    bh,
  );
  ctx.restore();
}

function buildExpandedLegMaskCanvas(
  maskData: Float32Array,
  maskW: number,
  maskH: number,
  targetW: number,
  targetH: number,
  waistTopY: number,
): HTMLCanvasElement {
  const raw = document.createElement('canvas');
  raw.width = maskW;
  raw.height = maskH;
  const rCtx = raw.getContext('2d');
  if (rCtx) {
    const imgData = rCtx.createImageData(maskW, maskH);
    for (let i = 0; i < maskData.length; i++) {
      const v = maskData[i];
      const alpha = v > 0.28 ? 255 : 0;
      imgData.data[i * 4 + 3] = alpha;
    }
    rCtx.putImageData(imgData, 0, 0);
  }

  // Dilate softly outward so baggy cargos keep relaxed leg silhouette while zero room backdrop leaks
  const dilated = document.createElement('canvas');
  dilated.width = targetW;
  dilated.height = targetH;
  const dCtx = dilated.getContext('2d');
  if (dCtx) {
    dCtx.filter = 'blur(9px)';
    dCtx.drawImage(raw, 0, 0, targetW, targetH);
    dCtx.filter = 'none';
    const dImg = dCtx.getImageData(0, 0, targetW, targetH);
    for (let i = 3; i < dImg.data.length; i += 4) {
      dImg.data[i] = dImg.data[i] > 42 ? 255 : 0;
    }
    dCtx.putImageData(dImg, 0, 0);

    dCtx.globalCompositeOperation = 'destination-out';
    dCtx.fillRect(0, 0, targetW, Math.max(0, waistTopY));
    dCtx.globalCompositeOperation = 'source-over';
  }
  return dilated;
}

function drawBottomsFromCutout(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  box: AnchorBox,
  isPhotoCutout: boolean,
  legMaskCanvas: HTMLCanvasElement | null,
) {
  if (!isPhotoCutout && legMaskCanvas) {
    const layer = document.createElement('canvas');
    layer.width = ctx.canvas.width;
    layer.height = ctx.canvas.height;
    const lCtx = layer.getContext('2d');
    if (lCtx) {
      lCtx.save();
      lCtx.translate(box.cx, box.cy);
      lCtx.rotate(box.angle);
      lCtx.drawImage(source, 0, 0, source.width, source.height, -box.width / 2, -box.height / 2, box.width, box.height);
      lCtx.restore();

      lCtx.globalCompositeOperation = 'destination-in';
      lCtx.drawImage(legMaskCanvas, 0, 0);
      lCtx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.shadowColor = 'rgba(17, 24, 39, 0.16)';
      ctx.shadowBlur = 8;
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
      return;
    }
  }

  ctx.save();
  ctx.shadowColor = 'rgba(17, 24, 39, 0.18)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);
  ctx.drawImage(source, 0, 0, source.width, source.height, -box.width / 2, -box.height / 2, box.width, box.height);
  ctx.restore();
}

function drawCrossbodySlingBag(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  item: WardrobeItem,
  layout: BodyAnchorLayout,
) {
  const strapColor = /^#[0-9A-Fa-f]{6}$/.test(item.colorHex) ? item.colorHex : '#334155';
  const startX = layout.viewerRightArm.shoulder.x + layout.shoulderSpan * 0.12;
  const startY = layout.viewerRightArm.shoulder.y - layout.torsoHeight * 0.04;
  const endX = layout.bag.cx;
  const endY = layout.bag.cy - layout.bag.height * 0.12;

  ctx.save();
  ctx.strokeStyle = strapColor;
  ctx.lineWidth = Math.max(4, layout.shoulderSpan * 0.045);
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(17, 24, 39, 0.2)';
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(
    (startX + endX) / 2 - layout.shoulderSpan * 0.05,
    (startY + endY) / 2 + layout.torsoHeight * 0.06,
    endX,
    endY,
  );
  ctx.stroke();
  ctx.restore();

  drawAnchorCanvas(ctx, source, layout.bag, { alpha: 0.98 });
}

function drawAnchorCanvas(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  box: AnchorBox,
  options: { flipX?: boolean; alpha?: number; cropRightFraction?: number } = {},
) {
  ctx.save();
  ctx.globalAlpha = options.alpha ?? 0.96;
  ctx.shadowColor = 'rgba(17, 24, 39, 0.2)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);
  if (options.flipX) ctx.scale(-1, 1);

  const sw = options.cropRightFraction
    ? Math.max(1, Math.round(source.width * options.cropRightFraction))
    : source.width;
  ctx.drawImage(source, 0, 0, sw, source.height, -box.width / 2, -box.height / 2, box.width, box.height);
  ctx.restore();
}

export interface LocalTryOnRenderResult {
  imageUrl: string | null;
  poseDetected: boolean;
}

export async function detectPoseLayoutFromDataUrl(
  src: string,
): Promise<{ width: number; height: number; layout: BodyAnchorLayout | null }> {
  const targetW = 720;
  const targetH = 960;
  const img = await loadImage(src);
  if (!img || typeof document === 'undefined') {
    return { width: targetW, height: targetH, layout: null };
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { width: targetW, height: targetH, layout: null };

  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let drawX = 0;
  let drawY = 0;
  if (imgRatio > boxRatio) {
    drawH = targetH;
    drawW = targetH * imgRatio;
    drawX = -(drawW - targetW) / 2;
  } else {
    drawW = targetW;
    drawH = targetW / Math.max(0.01, imgRatio);
    drawY = -(drawH - targetH) / 4;
  }
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  try {
    const landmarker = await getPoseLandmarker();
    const detection = landmarker.detect(canvas);
    const firstPose = detection.landmarks?.[0];
    const layout = firstPose ? computeBodyAnchorLayout(firstPose, targetW, targetH) : null;
    detection.close();
    return { width: targetW, height: targetH, layout };
  } catch {
    return { width: targetW, height: targetH, layout: null };
  }
}

export async function validateFullBodyAvatarFromDataUrl(
  src: string,
): Promise<AvatarPoseValidationResult> {
  const img = await loadImage(src);
  if (!img || typeof document === 'undefined') {
    return validateFullBodyPoseLandmarks(null);
  }

  // Fixed 720x960 letterbox (contain) keeps MediaPipe buffer stable while never cropping top/bottom edges
  const targetW = 720;
  const targetH = 960;
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return validateFullBodyPoseLandmarks(null);

  ctx.fillStyle = '#F5F5F5';
  ctx.fillRect(0, 0, targetW, targetH);

  const scale = Math.min(targetW / Math.max(1, img.width), targetH / Math.max(1, img.height));
  const drawW = Math.max(1, Math.round(img.width * scale));
  const drawH = Math.max(1, Math.round(img.height * scale));
  const drawX = Math.round((targetW - drawW) / 2);
  const drawY = Math.round((targetH - drawH) / 2);
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  try {
    const landmarker = await getAvatarValidatorLandmarker();
    const detection = landmarker.detect(canvas);
    const rawPose = detection.landmarks?.[0] ?? null;
    const remapped = rawPose
      ? rawPose.map((pt) => ({
          ...pt,
          x: (pt.x * targetW - drawX) / drawW,
          y: (pt.y * targetH - drawY) / drawH,
        }))
      : null;
    const result = validateFullBodyPoseLandmarks(remapped);
    detection.close();
    return result;
  } catch {
    cachedAvatarValidatorPromise = null;
    return validateFullBodyPoseLandmarks(null);
  }
}

function isDrapedHijabItem(item: WardrobeItem): boolean {
  const isHeadwear = item.isHijabOrHeadwear || (item.locker === 'modest' && !item.isOnePiece);
  if (!isHeadwear) return false;
  return isHijabSubCategoryOrLabel(`${item.name} ${item.subCategory}`);
}

export interface LocalTryOnOptions {
  onProgress?: (stage: string) => void;
  neuralBudgetMs?: number;
}

export async function renderLocalPoseTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  options: LocalTryOnOptions = {},
): Promise<LocalTryOnRenderResult> {
  if (typeof document === 'undefined' || items.length === 0) {
    return { imageUrl: null, poseDetected: false };
  }

  const profileImg = await loadImage(profile.photoDataUrl);
  if (!profileImg) {
    return { imageUrl: null, poseDetected: false };
  }

  const targetW = 720;
  const targetH = 960;
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = targetW;
  baseCanvas.height = targetH;
  const baseCtx = baseCanvas.getContext('2d');
  if (!baseCtx) {
    return { imageUrl: null, poseDetected: false };
  }

  const imgRatio = profileImg.width / Math.max(1, profileImg.height);
  const boxRatio = targetW / targetH;
  let drawW = targetW;
  let drawH = targetH;
  let drawX = 0;
  let drawY = 0;

  if (imgRatio > boxRatio) {
    drawH = targetH;
    drawW = targetH * imgRatio;
    drawX = -(drawW - targetW) / 2;
  } else {
    drawW = targetW;
    drawH = targetW / Math.max(0.01, imgRatio);
    drawY = -(drawH - targetH) / 4;
  }
  baseCtx.drawImage(profileImg, drawX, drawY, drawW, drawH);

  let layout: BodyAnchorLayout | null = null;
  let legMaskCanvas: HTMLCanvasElement | null = null;

  try {
    options.onProgress?.('Local Neural AI: Mapping body landmarks (MediaPipe Pose)...');
    const landmarker = await getPoseLandmarker();
    const detection = landmarker.detect(baseCanvas);
    const firstPose = detection.landmarks?.[0];
    if (firstPose) {
      layout = computeBodyAnchorLayout(firstPose, targetW, targetH);
    }
    const segMask = detection.segmentationMasks?.[0];
    if (segMask && layout) {
      const floatMask = segMask.getAsFloat32Array();
      legMaskCanvas = buildExpandedLegMaskCanvas(
        floatMask,
        segMask.width,
        segMask.height,
        targetW,
        targetH,
        layout.waistTopY,
      );
      segMask.close();
    }
    detection.close();
  } catch {
    layout = null;
  }

  if (!layout) {
    return { imageUrl: null, poseDetected: false };
  }

  const hasOnePiece = items.some((item) => item.locker === 'modest' && item.isOnePiece);
  const visibleItems = items.filter((item) => !(hasOnePiece && item.locker === 'tops'));

  const neuralStart = Date.now();
  const neuralBudgetMs = options.neuralBudgetMs ?? 25000;
  const priorityOrder: Record<string, number> = {
    outerwear: 0,
    modest: 1,
    bottoms: 2,
    tops: 3,
    accessories: 4,
    footwear: 5,
  };
  const orderedItems = [...visibleItems].sort(
    (a, b) => (priorityOrder[a.locker] ?? 9) - (priorityOrder[b.locker] ?? 9),
  );
  const loadedImages = await Promise.all(orderedItems.map((item) => loadImage(item.imageUrl)));

  const cutouts: Array<{ item: WardrobeItem; canvas: HTMLCanvasElement; isPhotoCutout: boolean }> = [];
  for (let i = 0; i < orderedItems.length; i++) {
    const item = orderedItems[i];
    const img = loadedImages[i];
    if (!img) {
      cutouts.push({
        item,
        canvas: makeSilhouetteGarmentFallback(item),
        isPhotoCutout: true,
      });
      continue;
    }

    // Hijab draping extracts a central chiffon texture swatch, so skip full U-Net segmentation
    if (isDrapedHijabItem(item)) {
      const maxDim = 360;
      const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
      const swatch = document.createElement('canvas');
      swatch.width = Math.max(1, Math.round(img.width * scale));
      swatch.height = Math.max(1, Math.round(img.height * scale));
      swatch.getContext('2d')?.drawImage(img, 0, 0, swatch.width, swatch.height);
      cutouts.push({ item, canvas: swatch, isPhotoCutout: true });
      continue;
    }

    const withinBudget = Date.now() - neuralStart < neuralBudgetMs;
    if (withinBudget) {
      options.onProgress?.(`Local Neural AI: Segmenting ${item.name} (U2-Net)...`);
    }
    const res = await makeCutoutCanvasAsync(img, withinBudget);
    cutouts.push({ item, canvas: res.canvas, isPhotoCutout: res.isPhotoCutout });
  }

  const bottomsList = cutouts.filter((c) => c.item.locker === 'bottoms');
  const onePieceList = cutouts.filter((c) => c.item.locker === 'modest' && c.item.isOnePiece);
  const topList = cutouts.filter((c) => c.item.locker === 'tops');
  const outerList = cutouts.filter((c) => c.item.locker === 'outerwear');
  const footwearList = cutouts.filter((c) => c.item.locker === 'footwear');
  const headwearList = cutouts.filter(
    (c) => c.item.isHijabOrHeadwear || (c.item.locker === 'modest' && !c.item.isOnePiece),
  );
  const accessoryList = cutouts.filter(
    (c) => c.item.locker === 'accessories' && !c.item.isHijabOrHeadwear,
  );

  for (const entry of bottomsList) {
    drawBottomsFromCutout(baseCtx, entry.canvas, layout.bottoms, entry.isPhotoCutout, legMaskCanvas);
  }

  for (const entry of onePieceList) {
    drawTopWithPoseParts(baseCtx, entry.canvas, layout.onePiece, layout, { isOuterwear: true });
  }

  for (const entry of topList) {
    drawTopWithPoseParts(baseCtx, entry.canvas, layout.top, layout, { isOuterwear: false });
  }

  for (const entry of outerList) {
    drawTopWithPoseParts(baseCtx, entry.canvas, layout.outerwear, layout, { isOuterwear: true });
  }

  for (const entry of footwearList) {
    const widePair = entry.canvas.width > entry.canvas.height * 1.15;
    const cropFraction = widePair ? 0.85 : undefined;
    drawAnchorCanvas(baseCtx, entry.canvas, layout.leftFoot, { cropRightFraction: cropFraction });
    drawAnchorCanvas(baseCtx, entry.canvas, layout.rightFoot, {
      flipX: true,
      cropRightFraction: cropFraction,
    });
  }

  for (const entry of headwearList) {
    const isHijab = isHijabSubCategoryOrLabel(`${entry.item.name} ${entry.item.subCategory}`);

    if (isHijab) {
      drawTailoredHijabDrape(baseCtx, entry.item, layout.hijab, layout.faceOval, entry.canvas);
    } else {
      drawAnchorCanvas(baseCtx, entry.canvas, layout.headwear, { alpha: 0.95 });
    }
  }

  for (const entry of accessoryList) {
    const label = `${entry.item.name} ${entry.item.subCategory}`.toLowerCase();
    if (
      label.includes('sunglass') ||
      label.includes('glasses') ||
      label.includes('shades') ||
      label.includes('kacamata')
    ) {
      drawAnchorCanvas(baseCtx, entry.canvas, layout.sunglasses, { alpha: 0.94 });
    } else if (label.includes('bag') || label.includes('sling') || label.includes('tote')) {
      drawCrossbodySlingBag(baseCtx, entry.canvas, entry.item, layout);
    } else {
      drawAnchorCanvas(baseCtx, entry.canvas, layout.bag, { alpha: 0.94 });
    }
  }

  return {
    imageUrl: baseCanvas.toDataURL('image/jpeg', 0.9),
    poseDetected: true,
  };
}
