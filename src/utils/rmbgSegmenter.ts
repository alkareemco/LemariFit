import * as ort from 'onnxruntime-web/wasm';

export interface RmbgMaskBounds {
  minX: number;
  minY: number;
  cropWidth: number;
  cropHeight: number;
  foregroundRatio: number;
}

const RMBG_INPUT_SIZE = 1024;

/**
 * Converts RGBA pixel buffer (already resized to 1024x1024) into NCHW Float32 tensor
 * matching briaai/RMBG-1.4 preprocessor_config.json (mean=0.5, std=1.0, rescale=1/255).
 */
export function prepareRmbgInputTensor(
  rgba: Uint8ClampedArray,
  size: number = RMBG_INPUT_SIZE,
): Float32Array {
  const planeSize = size * size;
  const tensor = new Float32Array(3 * planeSize);
  const inv255 = 1 / 255;

  for (let i = 0; i < planeSize; i++) {
    const p = i * 4;
    tensor[i] = rgba[p] * inv255 - 0.5;
    tensor[planeSize + i] = rgba[p + 1] * inv255 - 0.5;
    tensor[2 * planeSize + i] = rgba[p + 2] * inv255 - 0.5;
  }

  return tensor;
}

/**
 * Normalizes raw RMBG-1.4 output logits/probabilities into 0..255 alpha bytes.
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
    // Slight contrast push keeps crisp garment edges while preserving soft shadows
    const sharpened = norm < 0.08 ? 0 : norm > 0.92 ? 1 : (norm - 0.08) / 0.84;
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
const cutoutCache = new Map<string, HTMLCanvasElement>();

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

      const localModelUrl = new URL('hf-models/rmbg-1.4/model_quantized.onnx', baseHref).href;
      try {
        return await ort.InferenceSession.create(localModelUrl, {
          executionProviders: ['wasm'],
        });
      } catch {
        return await ort.InferenceSession.create(
          'https://huggingface.co/briaai/RMBG-1.4/resolve/main/onnx/model_quantized.onnx',
          { executionProviders: ['wasm'] },
        );
      }
    })();
  }
  return cachedSessionPromise;
}

/**
 * Runs briaai/RMBG-1.4 quantized neural background removal completely locally via ONNX Runtime Web.
 * Serialized for single-threaded WASM safety and cached per image src for instant reuse.
 */
export async function segmentGarmentWithRmbg(
  img: HTMLImageElement,
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined') return null;

  const cacheKey = img.currentSrc || img.src || '';
  if (cacheKey && cutoutCache.has(cacheKey)) {
    return cutoutCache.get(cacheKey)!;
  }

  return runSerialized(async () => {
    if (cacheKey && cutoutCache.has(cacheKey)) {
      return cutoutCache.get(cacheKey)!;
    }

    try {
      const session = await getRmbgSession();

      // 1. Prepare 1024x1024 tensor input for RMBG-1.4
      const inputCanvas = document.createElement('canvas');
      inputCanvas.width = RMBG_INPUT_SIZE;
      inputCanvas.height = RMBG_INPUT_SIZE;
      const iCtx = inputCanvas.getContext('2d');
      if (!iCtx) return null;
      iCtx.drawImage(img, 0, 0, RMBG_INPUT_SIZE, RMBG_INPUT_SIZE);
      const inputRgba = iCtx.getImageData(0, 0, RMBG_INPUT_SIZE, RMBG_INPUT_SIZE).data;

      const tensorData = prepareRmbgInputTensor(inputRgba, RMBG_INPUT_SIZE);
      const inputTensor = new ort.Tensor('float32', tensorData, [
        1,
        3,
        RMBG_INPUT_SIZE,
        RMBG_INPUT_SIZE,
      ]);

      const inputName = session.inputNames[0] || 'input';
      const results = await session.run({ [inputName]: inputTensor });
      const outputName = session.outputNames[0] || 'output';
      const outputTensor = results[outputName];
      if (!outputTensor || !(outputTensor.data instanceof Float32Array)) {
        return null;
      }

      // 2. Normalize 1024x1024 alpha map & scale back to original crisp aspect ratio
      const maskAlpha1024 = normalizeRmbgAlpha(outputTensor.data);
      const maskCanvas1024 = document.createElement('canvas');
      maskCanvas1024.width = RMBG_INPUT_SIZE;
      maskCanvas1024.height = RMBG_INPUT_SIZE;
      const mCtx = maskCanvas1024.getContext('2d');
      if (!mCtx) return null;
      const maskImgData = mCtx.createImageData(RMBG_INPUT_SIZE, RMBG_INPUT_SIZE);
      for (let i = 0; i < maskAlpha1024.length; i++) {
        maskImgData.data[i * 4] = 255;
        maskImgData.data[i * 4 + 1] = 255;
        maskImgData.data[i * 4 + 2] = 255;
        maskImgData.data[i * 4 + 3] = maskAlpha1024[i];
      }
      mCtx.putImageData(maskImgData, 0, 0);

      // 3. Apply neural alpha mask to resized garment image (max 560px)
      const maxDim = 560;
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
      oCtx.drawImage(maskCanvas1024, 0, 0, outW, outH);
      oCtx.globalCompositeOperation = 'source-over';

      const outRgba = oCtx.getImageData(0, 0, outW, outH).data;
      const outAlpha = new Uint8ClampedArray(outW * outH);
      for (let i = 0; i < outAlpha.length; i++) {
        outAlpha[i] = outRgba[i * 4 + 3];
      }

      const bounds = computeRmbgCropBounds(outAlpha, outW, outH);
      if (bounds.foregroundRatio < 0.04 || bounds.foregroundRatio > 0.96) {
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

      if (cacheKey) {
        if (cutoutCache.size >= 24) {
          const oldestKey = cutoutCache.keys().next().value;
          if (oldestKey) cutoutCache.delete(oldestKey);
        }
        cutoutCache.set(cacheKey, finalCanvas);
      }

      return finalCanvas;
    } catch {
      return null;
    }
  });
}
