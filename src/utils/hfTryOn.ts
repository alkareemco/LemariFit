import type { BodyProfile, WardrobeItem } from '../types/wardrobe';
import type { BodyAnchorLayout } from './localBodyTryOn';

const IDM_VTON_BASE = 'https://yisol-idm-vton.hf.space';

export interface GradioFileData {
  path: string;
  url: string;
  orig_name: string;
  meta: { _type: 'gradio.FileData' };
}

export interface HfTryOnPlan {
  upperItem: WardrobeItem | null;
  bottomItem: WardrobeItem | null;
  overlayItems: WardrobeItem[];
}

/**
 * Separates selected items into:
 * 1) Generative upper/one-piece diffusion target,
 * 2) Generative lower-body diffusion target (skipped if upper is a full-length one-piece),
 * 3) Overlay accessories/headwear/footwear composited cleanly after diffusion.
 */
export function buildHfTryOnPlan(items: WardrobeItem[]): HfTryOnPlan {
  const onePiece = items.find((i) => i.locker === 'modest' && i.isOnePiece) ?? null;
  const outerwear = items.find((i) => i.locker === 'outerwear') ?? null;
  const top = items.find((i) => i.locker === 'tops') ?? null;
  const upperItem = onePiece ?? outerwear ?? top ?? null;

  const bottomItem = onePiece
    ? null
    : items.find((i) => i.locker === 'bottoms') ?? null;

  const usedIds = new Set<string>();
  if (upperItem) usedIds.add(upperItem.id);
  if (bottomItem) usedIds.add(bottomItem.id);

  const overlayItems = items.filter((item) => {
    if (usedIds.has(item.id)) return false;
    if (item.locker === 'tops' && outerwear) return false;
    if (item.locker === 'bottoms' && onePiece) return false;
    return true;
  });

  return { upperItem, bottomItem, overlayItems };
}

/**
 * Parses Gradio 4 SSE text returned by /call/tryon/{event_id} to extract the generated output URL.
 */
export function extractGradioSseOutputUrl(sseText: string): string | null {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('event:')) {
      currentEvent = trimmed.slice(6).trim().toLowerCase();
      continue;
    }
    if (trimmed.startsWith('data:') && currentEvent === 'complete') {
      const jsonStr = trimmed.slice(5).trim();
      try {
        const parsed = JSON.parse(jsonStr) as Array<{ url?: string; path?: string } | string>;
        const first = parsed?.[0];
        if (typeof first === 'string' && first.startsWith('http')) {
          return first;
        }
        if (first && typeof first === 'object') {
          if (typeof first.url === 'string' && first.url) return first.url;
          if (typeof first.path === 'string' && first.path) {
            return `${IDM_VTON_BASE}/file=${first.path}`;
          }
        }
      } catch {
        return null;
      }
    }
  }

  return null;
}

function getHfHeaders(): Record<string, string> {
  const token = (import.meta.env?.VITE_HF_TOKEN as string | undefined)?.trim();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

async function srcToBlob(
  src: string,
  maxDim: number = 1024,
  preferCleanBackground: boolean = false,
): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const res = await fetch(src);
    return await res.blob();
  }

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = src;
  });

  if (!img) {
    const res = await fetch(src);
    return await res.blob();
  }

  const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (preferCleanBackground) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed encoding image blob'))),
      'image/jpeg',
      0.9,
    );
  });
}

async function uploadToIdmVton(blob: Blob, filename: string): Promise<GradioFileData> {
  const form = new FormData();
  form.append('files', blob, filename);

  const res = await fetch(`${IDM_VTON_BASE}/upload`, {
    method: 'POST',
    headers: getHfHeaders(),
    body: form,
  });

  if (!res.ok) {
    throw new Error(`HuggingFace upload failed (${res.status}).`);
  }

  const paths = (await res.json()) as string[];
  const path = paths?.[0];
  if (!path) {
    throw new Error('HuggingFace upload returned empty file path.');
  }

  return {
    path,
    url: `${IDM_VTON_BASE}/file=${path}`,
    orig_name: filename,
    meta: { _type: 'gradio.FileData' },
  };
}

async function callIdmVton(
  personBlob: Blob,
  garmentBlob: Blob,
  garmentDesc: string,
  options: {
    maskBlob?: Blob | null;
    autoMask?: boolean;
    steps?: number;
    timeoutMs?: number;
  } = {},
): Promise<string> {
  const { maskBlob = null, autoMask = true, steps = 22, timeoutMs = 45000 } = options;

  const [personFile, garmentFile, maskFile] = await Promise.all([
    uploadToIdmVton(personBlob, 'person.jpg'),
    uploadToIdmVton(garmentBlob, 'garment.jpg'),
    maskBlob ? uploadToIdmVton(maskBlob, 'mask.png') : Promise.resolve(null),
  ]);

  const editorPayload = {
    background: personFile,
    layers: maskFile ? [maskFile] : [],
    composite: personFile,
  };

  const callRes = await fetch(`${IDM_VTON_BASE}/call/tryon`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getHfHeaders(),
    },
    body: JSON.stringify({
      data: [editorPayload, garmentFile, garmentDesc, autoMask, false, steps, 42],
    }),
  });

  if (!callRes.ok) {
    throw new Error(`HuggingFace Try-On request failed (${callRes.status}).`);
  }

  const callJson = (await callRes.json()) as { event_id?: string };
  if (!callJson.event_id) {
    throw new Error('HuggingFace Try-On did not return an event_id.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const sseRes = await fetch(`${IDM_VTON_BASE}/call/tryon/${callJson.event_id}`, {
      headers: getHfHeaders(),
      signal: controller.signal,
    });
    const sseText = await sseRes.text();
    const outUrl = extractGradioSseOutputUrl(sseText);
    if (!outUrl) {
      throw new Error('HuggingFace Space ZeroGPU queue did not return an image.');
    }

    const outImgRes = await fetch(outUrl);
    if (!outImgRes.ok) {
      throw new Error(`Failed downloading generated HuggingFace image (${outImgRes.status}).`);
    }
    const outBlob = await outImgRes.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : outUrl);
      reader.onerror = () => reject(new Error('Failed converting HuggingFace result.'));
      reader.readAsDataURL(outBlob);
    });
  } finally {
    clearTimeout(timer);
  }
}

export function buildLowerBodyMaskBlob(
  width: number,
  height: number,
  layout: BodyAnchorLayout | null,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#FFFFFF';
    if (layout) {
      const topY = Math.max(0, layout.waistTopY - layout.torsoHeight * 0.04);
      const bottomY = Math.min(height, layout.bottoms.cy + layout.bottoms.height * 0.5);
      const halfW = Math.max(layout.bottoms.width * 0.52, layout.shoulderSpan * 0.62);
      const leftX = Math.max(0, layout.bottoms.cx - halfW);
      const boxW = Math.min(width - leftX, halfW * 2);
      ctx.beginPath();
      ctx.roundRect(leftX, topY, boxW, Math.max(20, bottomY - topY), 24);
      ctx.fill();

      // Keep wearer's wrists/hands intact when arms hang beside hips
      const clearHand = (x: number, y: number) => {
        if (y > topY && y < bottomY) {
          ctx.save();
          ctx.globalCompositeOperation = 'destination-out';
          ctx.beginPath();
          ctx.arc(x, y, layout.shoulderSpan * 0.16, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      };
      clearHand(layout.viewerLeftArm.wrist.x, layout.viewerLeftArm.wrist.y);
      clearHand(layout.viewerRightArm.wrist.x, layout.viewerRightArm.wrist.y);
    } else {
      ctx.fillRect(width * 0.24, height * 0.42, width * 0.52, height * 0.5);
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed creating lower-body mask'))),
      'image/png',
    );
  });
}

async function prepareCleanGarmentBlob(item: WardrobeItem): Promise<Blob | null> {
  if (!item.imageUrl) return null;
  return await srcToBlob(item.imageUrl, 768, true);
}

export async function renderHfGenerativeTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  onProgress?: (stage: string) => void,
): Promise<string> {
  const plan = buildHfTryOnPlan(items);
  let currentDataUrl = profile.photoDataUrl;
  const fallbackOverlayItems = [...plan.overlayItems];

  if (plan.upperItem) {
    const garmentBlob = await prepareCleanGarmentBlob(plan.upperItem);
    if (garmentBlob) {
      onProgress?.(`HF AI Try-On: Generating ${plan.upperItem.name}...`);
      const personBlob = await srcToBlob(currentDataUrl, 1024);
      const desc = `${plan.upperItem.colorPalette} ${plan.upperItem.subCategory} ${plan.upperItem.name}`;
      currentDataUrl = await callIdmVton(personBlob, garmentBlob, desc, {
        autoMask: true,
        steps: 22,
        timeoutMs: 45000,
      });
    }
  }

  if (plan.bottomItem) {
    const bottomBlob = await prepareCleanGarmentBlob(plan.bottomItem);
    if (bottomBlob) {
      try {
        onProgress?.(`HF AI Try-On: Fitting ${plan.bottomItem.name}...`);
        const { detectPoseLayoutFromDataUrl } = await import('./localBodyTryOn');
        const poseInfo = await detectPoseLayoutFromDataUrl(currentDataUrl);
        const maskBlob = await buildLowerBodyMaskBlob(
          poseInfo.width,
          poseInfo.height,
          poseInfo.layout,
        );
        const personBlob = await srcToBlob(currentDataUrl, 1024);
        const desc = `${plan.bottomItem.colorPalette} ${plan.bottomItem.subCategory} ${plan.bottomItem.name}`;
        currentDataUrl = await callIdmVton(personBlob, bottomBlob, desc, {
          maskBlob,
          autoMask: false,
          steps: 22,
          timeoutMs: 45000,
        });
      } catch {
        // Keep Pass 1 diffusion garment and composite bottoms cleanly via local Neural AI
        fallbackOverlayItems.unshift(plan.bottomItem);
      }
    }
  }

  if (fallbackOverlayItems.length > 0) {
    onProgress?.('HF AI Try-On: Finishing headwear, footwear & accessories...');
    const { renderLocalPoseTryOn } = await import('./localBodyTryOn');
    const finished = await renderLocalPoseTryOn(
      { ...profile, photoDataUrl: currentDataUrl },
      fallbackOverlayItems,
      { onProgress },
    );
    if (finished.imageUrl) {
      currentDataUrl = finished.imageUrl;
    }
  }

  return currentDataUrl;
}
