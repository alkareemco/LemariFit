import * as ort from 'onnxruntime-web/wasm';

export interface RmbgMaskBounds {
  minX: number;
  minY: number;
  cropWidth: number;
  cropHeight: number;
  foregroundRatio: number;
}

const U2NETP_INPUT_SIZE = 320;
const IMAGENET_MEAN = [0.485, 0.456, 0.406] as const;
const IMAGENET_STD = [0.229, 0.224, 0.225] as const;

/**
 * Converts RGBA pixel buffer (already resized to 320x320) into NCHW Float32 tensor
 * with ImageNet normalization matching u2netp.onnx preprocessing.
 */
export function prepareRmbgInputTensor(
  rgba: Uint8ClampedArray,
  size: number = U2NETP_INPUT_SIZE,
): Float32Array {
  const planeSize = size * size;
  const tensor = new Float32Array(3 * planeSize);
  const inv255 = 1 / 255;

  for (let i = 0; i < planeSize; i++) {
    const p = i * 4;
    tensor[i] = (rgba[p] * inv255 - IMAGENET_MEAN[0]) / IMAGENET_STD[0];
    tensor[planeSize + i] = (rgba[p + 1] * inv255 - IMAGENET_MEAN[1]) / IMAGENET_STD[1];
    tensor[2 * planeSize + i] = (rgba[p + 2] * inv255 - IMAGENET_MEAN[2]) / IMAGENET_STD[2];
  }

  return tensor;
}

/**
 * Normalizes raw U2-Net / RMBG output logits/probabilities into 0..255 alpha bytes.
 */
export function normalizeRmbgAlpha(rawOutput: Float32Array): Uint8ClampedArray {
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = 0; i < rawOutput.length; i++) {
    const v = rawOutput[i];
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }

  const range = maxVal - minVal;
  const alpha = new Uint8ClampedArray(rawOutput.length);
  if (range < 1e-6) {
    alpha.fill(255);
    return alpha;
  }

  for (let i = 0; i < rawOutput.length; i++) {
    const norm = (rawOutput[i] - minVal) / range;
    const sharpened = norm < 0.1 ? 0 : norm > 0.9 ? 1 : (norm - 0.1) / 0.8;
    alpha[i] = Math.max(0, Math.min(255, Math.round(sharpened * 255)));
  }

  return alpha;
}

export function computeRmbgCropBounds(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 38,
): RmbgMaskBounds {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let fgCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = alpha[y * width + x];
      if (a >= threshold) {
        fgCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const foregroundRatio = fgCount / Math.max(1, width * height);
  if (maxX < minX || maxY < minY) {
    return { minX: 0, minY: 0, cropWidth: width, cropHeight: height, foregroundRatio };
  }

  return {
    minX,
    minY,
    cropWidth: maxX - minX + 1,
    cropHeight: maxY - minY + 1,
    foregroundRatio,
  };
}

let cachedSessionPromise: Promise<ort.InferenceSession> | null = null;
let inferenceQueue: Promise<unknown> = Promise.resolve();

function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const run = inferenceQueue.then(task, task);
  inferenceQueue = run.catch(() => undefined);
  return run;
}

async function getRmbgSession(): Promise<ort.InferenceSession> {
  if (!cachedSessionPromise) {
    cachedSessionPromise = (async () => {
      const baseHref = typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
      ort.env.wasm.wasmPaths = {
        mjs: new URL('hf-models/ort/ort-wasm-simd-threaded.mjs', baseHref).href,
        wasm: new URL('hf-models/ort/ort-wasm-simd-threaded.wasm', baseHref).href,
      };
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;

      const localModelUrl = new URL('hf-models/u2netp/u2netp.onnx', baseHref).href;
      try {
        return await ort.InferenceSession.create(localModelUrl, {
          executionProviders: ['wasm'],
        });
      } catch {
        return await ort.InferenceSession.create(
          'https://huggingface.co/tomjackson2023/rembg/resolve/main/u2netp.onnx',
          { executionProviders: ['wasm'] },
        );
      }
    })();
  }
  return cachedSessionPromise;
}

export interface RmbgSubjectCutout {
  canvas: HTMLCanvasElement;
  bounds: RmbgMaskBounds;
  sourceWidth: number;
  sourceHeight: number;
}

const garmentCutoutCache = new Map<string, HTMLCanvasElement>();
const subjectCutoutCache = new Map<string, RmbgSubjectCutout>();

function cacheCutoutEntry<V>(cache: Map<string, V>, key: string, value: V) {
  if (!key) return;
  if (cache.size >= 24) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

async function runU2NetCutout(
  img: HTMLImageElement,
  maxDim: number,
  featherPx: number,
): Promise<RmbgSubjectCutout | null> {
  if (typeof document === 'undefined') return null;

  return runSerialized(async () => {
    try {
      const session = await getRmbgSession();

      // 1. Prepare 320x320 tensor input
      const inputCanvas = document.createElement('canvas');
      inputCanvas.width = U2NETP_INPUT_SIZE;
      inputCanvas.height = U2NETP_INPUT_SIZE;
      const iCtx = inputCanvas.getContext('2d');
      if (!iCtx) return null;
      iCtx.drawImage(img, 0, 0, U2NETP_INPUT_SIZE, U2NETP_INPUT_SIZE);
      const inputRgba = iCtx.getImageData(0, 0, U2NETP_INPUT_SIZE, U2NETP_INPUT_SIZE).data;

      const tensorData = prepareRmbgInputTensor(inputRgba, U2NETP_INPUT_SIZE);
      const inputTensor = new ort.Tensor('float32', tensorData, [
        1,
        3,
        U2NETP_INPUT_SIZE,
        U2NETP_INPUT_SIZE,
      ]);

      const inputName = session.inputNames[0] || 'input.1';
      const results = await session.run({ [inputName]: inputTensor });
      const outputName = session.outputNames[0] || '1959';
      const outputTensor = results[outputName];
      if (!outputTensor || !(outputTensor.data instanceof Float32Array)) {
        return null;
      }

      // 2. Normalize 320x320 alpha map & scale smoothly onto target image
      const maskAlpha = normalizeRmbgAlpha(outputTensor.data);
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = U2NETP_INPUT_SIZE;
      maskCanvas.height = U2NETP_INPUT_SIZE;
      const mCtx = maskCanvas.getContext('2d');
      if (!mCtx) return null;
      const maskImgData = mCtx.createImageData(U2NETP_INPUT_SIZE, U2NETP_INPUT_SIZE);
      for (let i = 0; i < maskAlpha.length; i++) {
        maskImgData.data[i * 4] = 255;
        maskImgData.data[i * 4 + 1] = 255;
        maskImgData.data[i * 4 + 2] = 255;
        maskImgData.data[i * 4 + 3] = maskAlpha[i];
      }
      mCtx.putImageData(maskImgData, 0, 0);

      // 3. Apply neural alpha mask to resized source image
      const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
      const outW = Math.max(1, Math.round(img.width * scale));
      const outH = Math.max(1, Math.round(img.height * scale));

      const masked = document.createElement('canvas');
      masked.width = outW;
      masked.height = outH;
      const oCtx = masked.getContext('2d');
      if (!oCtx) return null;

      oCtx.drawImage(img, 0, 0, outW, outH);
      oCtx.globalCompositeOperation = 'destination-in';
      if (featherPx > 0) {
        try {
          oCtx.filter = `blur(${featherPx}px)`;
        } catch {
          // Ignore unsupported filter on legacy WebView
        }
      }
      oCtx.drawImage(maskCanvas, 0, 0, outW, outH);
      try {
        oCtx.filter = 'none';
      } catch {
        // Ignore unsupported filter reset
      }
      oCtx.globalCompositeOperation = 'source-over';

      const outRgba = oCtx.getImageData(0, 0, outW, outH).data;
      const outAlpha = new Uint8ClampedArray(outW * outH);
      for (let i = 0; i < outAlpha.length; i++) {
        outAlpha[i] = outRgba[i * 4 + 3];
      }

      const bounds = computeRmbgCropBounds(outAlpha, outW, outH);
      if (bounds.foregroundRatio < 0.03 || bounds.foregroundRatio > 0.96) {
        return null;
      }

      const cropped = document.createElement('canvas');
      cropped.width = bounds.cropWidth;
      cropped.height = bounds.cropHeight;
      const cCtx = cropped.getContext('2d');
      const finalCanvas = cCtx
        ? (() => {
            cCtx.drawImage(
              masked,
              bounds.minX,
              bounds.minY,
              bounds.cropWidth,
              bounds.cropHeight,
              0,
              0,
              bounds.cropWidth,
              bounds.cropHeight,
            );
            return cropped;
          })()
        : masked;

      return {
        canvas: finalCanvas,
        bounds,
        sourceWidth: outW,
        sourceHeight: outH,
      };
    } catch {
      return null;
    }
  });
}

/**
 * Runs local U2-Net Portable (4.4MB, 320x320) neural background removal via ONNX Runtime Web
 * for garment cutouts (560px max dim).
 */
export async function segmentGarmentWithRmbg(
  img: HTMLImageElement,
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined') return null;

  const cacheKey = img.currentSrc || img.src || '';
  if (cacheKey && garmentCutoutCache.has(cacheKey)) {
    return garmentCutoutCache.get(cacheKey)!;
  }

  const cutout = await runU2NetCutout(img, 560, 0);
  if (!cutout || cutout.bounds.foregroundRatio < 0.04) {
    return null;
  }

  cacheCutoutEntry(garmentCutoutCache, cacheKey, cutout.canvas);
  return cutout.canvas;
}

/**
 * Runs local U2-Net Portable neural background removal at portrait resolution (up to 960px)
 * with light 0.75px alpha feathering for clean studio avatar compositing.
 */
export async function segmentSubjectWithRmbg(
  img: HTMLImageElement,
  maxDim: number = 960,
): Promise<RmbgSubjectCutout | null> {
  if (typeof document === 'undefined') return null;

  const baseKey = img.currentSrc || img.src || '';
  const cacheKey = baseKey ? `${baseKey}::${maxDim}` : '';
  if (cacheKey && subjectCutoutCache.has(cacheKey)) {
    return subjectCutoutCache.get(cacheKey)!;
  }

  const cutout = await runU2NetCutout(img, maxDim, 0.75);
  if (!cutout) return null;

  cacheCutoutEntry(subjectCutoutCache, cacheKey, cutout);
  return cutout;
}
