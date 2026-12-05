import { computeRmbgCropBounds, segmentSubjectWithRmbg } from './rmbgSegmenter';

export const ALYA_STUDIO_WIDTH = 720;
export const ALYA_STUDIO_HEIGHT = 960;

export interface AlyaStudioPlacementInput {
  cropWidth: number;
  cropHeight: number;
  torsoTiltRad?: number;
  canvasWidth?: number;
  canvasHeight?: number;
  topRatio?: number;
  bottomRatio?: number;
  maxWidthRatio?: number;
}

export interface AlyaStudioPlacementResult {
  drawWidth: number;
  drawHeight: number;
  centerX: number;
  centerY: number;
  rotationRad: number;
  footY: number;
  shadowWidth: number;
}

/**
 * Pure geometric placement aligning any segmented standing full-body cutout onto
 * Alya's 720x960 studio template (crown ~6.8%, soles ~95.5%, centered & upright).
 */
export function computeAlyaStudioPlacement(
  input: AlyaStudioPlacementInput,
): AlyaStudioPlacementResult {
  const canvasWidth = input.canvasWidth ?? ALYA_STUDIO_WIDTH;
  const canvasHeight = input.canvasHeight ?? ALYA_STUDIO_HEIGHT;
  const topRatio = input.topRatio ?? 0.068;
  const bottomRatio = input.bottomRatio ?? 0.955;
  const maxWidthRatio = input.maxWidthRatio ?? 0.72;

  const cropW = Math.max(1, input.cropWidth);
  const cropH = Math.max(1, input.cropHeight);
  const rawTilt = Number.isFinite(input.torsoTiltRad) ? (input.torsoTiltRad as number) : 0;
  // Negate detected shoulder slope angle to bring slanted handheld shots back to upright vertical
  const rotationRad = Math.max(-0.22, Math.min(0.22, -rawTilt)) || 0;

  const absCos = Math.abs(Math.cos(rotationRad));
  const absSin = Math.abs(Math.sin(rotationRad));
  const rotatedW = cropW * absCos + cropH * absSin;
  const rotatedH = cropW * absSin + cropH * absCos;

  const targetSpanH = canvasHeight * (bottomRatio - topRatio);
  const maxAllowedW = canvasWidth * maxWidthRatio;
  const scale = Math.min(targetSpanH / Math.max(1, rotatedH), maxAllowedW / Math.max(1, rotatedW));

  const drawWidth = cropW * scale;
  const drawHeight = cropH * scale;
  const scaledRotatedW = rotatedW * scale;
  const scaledRotatedH = rotatedH * scale;

  const footY = canvasHeight * bottomRatio;
  const centerX = canvasWidth / 2;
  const centerY = footY - scaledRotatedH / 2;
  const shadowWidth = Math.max(
    canvasWidth * 0.16,
    Math.min(canvasWidth * 0.44, scaledRotatedW * 0.62),
  );

  return {
    drawWidth,
    drawHeight,
    centerX,
    centerY,
    rotationRad,
    footY,
    shadowWidth,
  };
}

/**
 * Computes subtle studio lighting normalization so dark indoor photos blend naturally
 * onto Alya's soft gallery studio backdrop without blowing out highlights.
 */
export function computeSubjectLightingFilter(avgLuma: number): string {
  if (!Number.isFinite(avgLuma)) {
    return 'brightness(1.03) contrast(1.02) saturate(1.03)';
  }
  if (avgLuma < 85) {
    return 'brightness(1.13) contrast(1.04) saturate(1.04)';
  }
  if (avgLuma < 115) {
    return 'brightness(1.07) contrast(1.03) saturate(1.03)';
  }
  return 'brightness(1.02) contrast(1.02) saturate(1.02)';
}

/**
 * Renders Alya's exact seamless warm-cream backdrop rolling onto a light oak studio floor.
 */
export function drawAlyaStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number = ALYA_STUDIO_WIDTH,
  height: number = ALYA_STUDIO_HEIGHT,
): void {
  const horizonY = Math.round(height * 0.858);

  // 1. Warm cream seamless studio paper wall
  const wallGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  wallGrad.addColorStop(0, '#EFE4D0');
  wallGrad.addColorStop(0.56, '#EAE0CB');
  wallGrad.addColorStop(0.84, '#E0D1B6');
  wallGrad.addColorStop(0.95, '#D2C0A1');
  wallGrad.addColorStop(1, '#BCAA89');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, width, horizonY);

  // 2. Soft centered studio key-light glow behind the model
  const keyGlow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.37,
    width * 0.08,
    width * 0.5,
    height * 0.4,
    width * 0.72,
  );
  keyGlow.addColorStop(0, 'rgba(255, 251, 243, 0.42)');
  keyGlow.addColorStop(0.6, 'rgba(255, 249, 238, 0.14)');
  keyGlow.addColorStop(1, 'rgba(255, 249, 238, 0)');
  ctx.fillStyle = keyGlow;
  ctx.fillRect(0, 0, width, horizonY);

  // 3. Seamless backdrop floor roll specular + soft crease line
  const rollGlow = ctx.createLinearGradient(0, horizonY - height * 0.045, 0, horizonY);
  rollGlow.addColorStop(0, 'rgba(255, 251, 244, 0)');
  rollGlow.addColorStop(0.45, 'rgba(255, 251, 244, 0.24)');
  rollGlow.addColorStop(0.85, 'rgba(130, 108, 78, 0.12)');
  rollGlow.addColorStop(1, 'rgba(98, 78, 52, 0.28)');
  ctx.fillStyle = rollGlow;
  ctx.fillRect(0, horizonY - height * 0.045, width, height * 0.045);

  // 4. Light oak studio floorboards below horizonY
  const floorGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  floorGrad.addColorStop(0, '#D8BF9B');
  floorGrad.addColorStop(0.24, '#E2CAA7');
  floorGrad.addColorStop(1, '#D7BA92');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Subtle floor horizon edge
  ctx.fillStyle = 'rgba(108, 84, 56, 0.22)';
  ctx.fillRect(0, horizonY, width, 1.5);

  // Perspective plank seams
  const plankOffsets = [0.18, 0.42, 0.71];
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(136, 105, 70, 0.16)';
  plankOffsets.forEach((t, idx) => {
    const py = Math.round(horizonY + (height - horizonY) * t) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(width, py);
    ctx.stroke();

    // Staggered subtle vertical plank joints
    const nextPy =
      idx + 1 < plankOffsets.length
        ? Math.round(horizonY + (height - horizonY) * plankOffsets[idx + 1])
        : height;
    const jointX = Math.round(width * (idx % 2 === 0 ? 0.34 : 0.67)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(jointX, py);
    ctx.lineTo(jointX, nextPy);
    ctx.stroke();
  });
}

function drawFootContactShadows(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  footY: number,
  shadowWidth: number,
): void {
  const drawRadialEllipse = (rx: number, ry: number, cy: number, centerAlpha: number) => {
    ctx.save();
    ctx.translate(centerX, cy);
    ctx.scale(1, ry / Math.max(1, rx));
    const grad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    grad.addColorStop(0, `rgba(54, 40, 24, ${centerAlpha})`);
    grad.addColorStop(0.65, `rgba(54, 40, 24, ${centerAlpha * 0.42})`);
    grad.addColorStop(1, 'rgba(54, 40, 24, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Wide ambient bounce shadow + tight shoe-sole contact shadow
  drawRadialEllipse(shadowWidth * 0.62, 12, footY - 1, 0.24);
  drawRadialEllipse(shadowWidth * 0.42, 5.5, footY, 0.36);
}

function measureForegroundLuma(canvas: HTMLCanvasElement): number {
  const ctx = canvas.getContext('2d');
  if (!ctx) return 128;
  const sampleW = Math.min(96, canvas.width);
  const sampleH = Math.min(128, canvas.height);
  const tmp = document.createElement('canvas');
  tmp.width = sampleW;
  tmp.height = sampleH;
  const tCtx = tmp.getContext('2d');
  if (!tCtx) return 128;
  tCtx.drawImage(canvas, 0, 0, sampleW, sampleH);
  const data = tCtx.getImageData(0, 0, sampleW, sampleH).data;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 120) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      count++;
    }
  }
  return count > 0 ? sum / count : 128;
}

function rotateAndTrimCutout(
  cutoutCanvas: HTMLCanvasElement,
  rotationRad: number,
): HTMLCanvasElement {
  if (Math.abs(rotationRad) < 0.008) {
    return cutoutCanvas;
  }

  const absCos = Math.abs(Math.cos(rotationRad));
  const absSin = Math.abs(Math.sin(rotationRad));
  const rotW = Math.max(1, Math.ceil(cutoutCanvas.width * absCos + cutoutCanvas.height * absSin));
  const rotH = Math.max(1, Math.ceil(cutoutCanvas.width * absSin + cutoutCanvas.height * absCos));

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rCtx = rotCanvas.getContext('2d');
  if (!rCtx) return cutoutCanvas;

  rCtx.save();
  rCtx.translate(rotW / 2, rotH / 2);
  rCtx.rotate(rotationRad);
  rCtx.drawImage(cutoutCanvas, -cutoutCanvas.width / 2, -cutoutCanvas.height / 2);
  rCtx.restore();

  const rgba = rCtx.getImageData(0, 0, rotW, rotH).data;
  const alpha = new Uint8ClampedArray(rotW * rotH);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = rgba[i * 4 + 3];
  }
  const tight = computeRmbgCropBounds(alpha, rotW, rotH, 38);
  if (tight.cropWidth < 4 || tight.cropHeight < 4) {
    return rotCanvas;
  }

  const trimmed = document.createElement('canvas');
  trimmed.width = tight.cropWidth;
  trimmed.height = tight.cropHeight;
  const tCtx = trimmed.getContext('2d');
  if (!tCtx) return rotCanvas;
  tCtx.drawImage(
    rotCanvas,
    tight.minX,
    tight.minY,
    tight.cropWidth,
    tight.cropHeight,
    0,
    0,
    tight.cropWidth,
    tight.cropHeight,
  );
  return trimmed;
}

async function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export interface StandardizedAvatarResult {
  dataUrl: string;
  usedSegmentation: boolean;
  straightenedDeg: number;
}

/**
 * 100% local & unlimited avatar standardizer:
 * 1. Segments full-body subject with bundled U2-Net (`u2netp.onnx`) at 960px resolution.
 * 2. Detects shoulder slope via MediaPipe Pose and straightens posture upright.
 * 3. Scales & aligns crown-to-shoes cleanly onto Alya's 720x960 warm cream studio backdrop + oak floor.
 */
export async function standardizeAvatarToStudioLook(
  photoDataUrl: string,
  onProgress?: (stage: string) => void,
): Promise<StandardizedAvatarResult> {
  if (typeof document === 'undefined') {
    return { dataUrl: photoDataUrl, usedSegmentation: false, straightenedDeg: 0 };
  }

  const img = await loadHtmlImage(photoDataUrl);
  if (!img) {
    return { dataUrl: photoDataUrl, usedSegmentation: false, straightenedDeg: 0 };
  }

  onProgress?.('Memisahkan subjek full-body dari background asli...');
  const { detectPoseLayoutFromDataUrl } = await import('./localBodyTryOn');
  const [cutout, poseInfo] = await Promise.all([
    segmentSubjectWithRmbg(img, 960),
    detectPoseLayoutFromDataUrl(photoDataUrl),
  ]);

  const torsoTiltRad = poseInfo.layout?.torsoAngle ?? 0;

  if (cutout) {
    onProgress?.('Menegakkan postur & menata pencahayaan studio Alya...');
    const initialRot = Math.max(-0.22, Math.min(0.22, -torsoTiltRad));
    const uprightCutout = rotateAndTrimCutout(cutout.canvas, initialRot);
    const placement = computeAlyaStudioPlacement({
      cropWidth: uprightCutout.width,
      cropHeight: uprightCutout.height,
      torsoTiltRad: 0,
      canvasWidth: ALYA_STUDIO_WIDTH,
      canvasHeight: ALYA_STUDIO_HEIGHT,
    });

    const outCanvas = document.createElement('canvas');
    outCanvas.width = ALYA_STUDIO_WIDTH;
    outCanvas.height = ALYA_STUDIO_HEIGHT;
    const ctx = outCanvas.getContext('2d');
    if (ctx) {
      drawAlyaStudioBackdrop(ctx, ALYA_STUDIO_WIDTH, ALYA_STUDIO_HEIGHT);
      drawFootContactShadows(ctx, placement.centerX, placement.footY, placement.shadowWidth);

      const avgLuma = measureForegroundLuma(uprightCutout);
      const lightingFilter = computeSubjectLightingFilter(avgLuma);
      ctx.save();
      try {
        ctx.filter = lightingFilter;
      } catch {
        // Ignore unsupported canvas filter
      }
      ctx.drawImage(
        uprightCutout,
        placement.centerX - placement.drawWidth / 2,
        placement.centerY - placement.drawHeight / 2,
        placement.drawWidth,
        placement.drawHeight,
      );
      ctx.restore();

      return {
        dataUrl: outCanvas.toDataURL('image/jpeg', 0.9),
        usedSegmentation: true,
        straightenedDeg: Math.round((Math.abs(initialRot) * 180) / Math.PI),
      };
    }
  }

  // Fallback if segmentation returns null: letterbox cleanly onto Alya's studio backdrop
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.width = ALYA_STUDIO_WIDTH;
  fallbackCanvas.height = ALYA_STUDIO_HEIGHT;
  const fCtx = fallbackCanvas.getContext('2d');
  if (!fCtx) {
    return { dataUrl: photoDataUrl, usedSegmentation: false, straightenedDeg: 0 };
  }

  drawAlyaStudioBackdrop(fCtx, ALYA_STUDIO_WIDTH, ALYA_STUDIO_HEIGHT);
  const placement = computeAlyaStudioPlacement({
    cropWidth: img.width,
    cropHeight: img.height,
    torsoTiltRad: 0,
    canvasWidth: ALYA_STUDIO_WIDTH,
    canvasHeight: ALYA_STUDIO_HEIGHT,
    topRatio: 0.04,
    bottomRatio: 0.96,
    maxWidthRatio: 0.88,
  });
  fCtx.drawImage(
    img,
    placement.centerX - placement.drawWidth / 2,
    placement.centerY - placement.drawHeight / 2,
    placement.drawWidth,
    placement.drawHeight,
  );
  return {
    dataUrl: fallbackCanvas.toDataURL('image/jpeg', 0.9),
    usedSegmentation: false,
    straightenedDeg: 0,
  };
}
