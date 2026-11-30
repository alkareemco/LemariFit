import type { BodyProfile, WardrobeItem } from '../types/wardrobe';
import type { BodyAnchorLayout } from './localBodyTryOn';

const IDM_VTON_HOSTS = [
  'https://yisol-idm-vton.hf.space',
  'https://nymbo-virtual-try-on.hf.space',
] as const;

const OOT_DIFFUSION_HOST = 'https://levihsu-ootdiffusion.hf.space';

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
 * Parses Gradio 4 (`[{url}]`) & Gradio 5 (`[[{image: {url}}]]`) SSE text from HF Spaces.
 */
export function extractGradioSseOutputUrl(
  sseText: string,
  baseHost: string = IDM_VTON_HOSTS[0],
): string | null {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';

  const resolveItemUrl = (entry: unknown): string | null => {
    if (!entry) return null;
    if (typeof entry === 'string' && entry.startsWith('http')) return entry;
    if (typeof entry === 'object') {
      const obj = entry as {
        url?: string;
        path?: string;
        image?: { url?: string; path?: string };
      };
      if (obj.image) {
        return resolveItemUrl(obj.image);
      }
      if (typeof obj.url === 'string' && obj.url) return obj.url;
      if (typeof obj.path === 'string' && obj.path) {
        const prefix = baseHost.includes('ootdiffusion') ? '/gradio_api/file=' : '/file=';
        return `${baseHost}${prefix}${obj.path}`;
      }
    }
    return null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('event:')) {
      currentEvent = trimmed.slice(6).trim().toLowerCase();
      continue;
    }
    if (trimmed.startsWith('data:') && currentEvent === 'complete') {
      const jsonStr = trimmed.slice(5).trim();
      try {
        const parsed = JSON.parse(jsonStr) as unknown[];
        const first = parsed?.[0];
        if (Array.isArray(first)) {
          const nestedUrl = resolveItemUrl(first[0]);
          if (nestedUrl) return nestedUrl;
        }
        const directUrl = resolveItemUrl(first);
        if (directUrl) return directUrl;
      } catch {
        return null;
      }
    }
  }

  return null;
}

function unwrapJsonErrorString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: string; message?: string; detail?: string };
      return parsed.error || parsed.message || parsed.detail || trimmed;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

export function extractGradioSseError(sseText: string): string | null {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('event:')) {
      currentEvent = trimmed.slice(6).trim().toLowerCase();
      continue;
    }
    if (trimmed.startsWith('data:') && currentEvent === 'error') {
      const raw = trimmed.slice(5).trim();
      if (raw && raw !== 'null') return unwrapJsonErrorString(raw);
      return 'HuggingFace Space ZeroGPU queue returned an error.';
    }
  }
  return null;
}

export function formatFriendlyHfError(rawMessage: string): string {
  const clean = unwrapJsonErrorString(rawMessage).replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();

  if (lower.includes('zerogpu quota') || lower.includes('exceeded your zerogpu')) {
    return 'Kuota antrean gratis HuggingFace ZeroGPU di IP ini sedang habis — dialihkan ke Local Neural AI (U2-Net + Pose).';
  }
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('invalid token')) {
    return 'Token HuggingFace tidak valid — dialihkan ke Local Neural AI (U2-Net + Pose).';
  }
  if (
    lower.includes('queue') ||
    lower.includes('busy') ||
    lower.includes('timed out') ||
    lower.includes('abort') ||
    lower.includes('503')
  ) {
    return 'Server HuggingFace sedang penuh atau sibuk — dialihkan ke Local Neural AI (U2-Net + Pose).';
  }
  if (!clean) {
    return 'Server HuggingFace sedang sibuk — dialihkan ke Local Neural AI (U2-Net + Pose).';
  }
  return `Server HuggingFace belum merespons (${clean}) — dialihkan ke Local Neural AI (U2-Net + Pose).`;
}

function getHfHeaders(): Record<string, string> {
  const token = (import.meta.env?.VITE_HF_TOKEN as string | undefined)?.trim();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

function getApiBaseUrl(): string {
  const envBase = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!envBase) return '';
  return envBase.replace(/\/+$/, '');
}

async function srcToBlobWithSize(
  src: string,
  maxDim: number = 1024,
  preferCleanBackground: boolean = false,
): Promise<{ blob: Blob; width: number; height: number }> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const res = await fetch(src);
    return { blob: await res.blob(), width: 768, height: 1024 };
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
    return { blob: await res.blob(), width: 768, height: 1024 };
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

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed encoding image blob'))),
      'image/jpeg',
      0.9,
    );
  });

  return { blob, width: w, height: h };
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed converting HuggingFace result.'));
    reader.readAsDataURL(blob);
  });
}

async function uploadGradioFile(
  baseHost: string,
  uploadPath: string,
  filePrefix: string,
  blob: Blob,
  filename: string,
): Promise<GradioFileData> {
  const form = new FormData();
  form.append('files', blob, filename);

  const res = await fetch(`${baseHost}${uploadPath}`, {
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
    url: `${baseHost}${filePrefix}${path}`,
    orig_name: filename,
    meta: { _type: 'gradio.FileData' },
  };
}

async function fetchSseResultAsDataUrl(
  baseHost: string,
  callEndpoint: string,
  eventId: string,
  timeoutMs: number,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const sseRes = await fetch(`${baseHost}${callEndpoint}/${eventId}`, {
      headers: getHfHeaders(),
      signal: controller.signal,
    });
    const sseText = await sseRes.text();
    const outUrl = extractGradioSseOutputUrl(sseText, baseHost);
    if (!outUrl) {
      const sseErr = extractGradioSseError(sseText);
      throw new Error(sseErr || 'HuggingFace ZeroGPU queue busy or timed out.');
    }

    const outImgRes = await fetch(outUrl);
    if (!outImgRes.ok) {
      throw new Error(`Failed downloading generated HuggingFace image (${outImgRes.status}).`);
    }
    const outBlob = await outImgRes.blob();
    return await blobToDataUrl(outBlob);
  } finally {
    clearTimeout(timer);
  }
}

async function callIdmVtonHost(
  host: string,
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
  const { maskBlob = null, autoMask = true, steps = 18, timeoutMs = 65000 } = options;

  const [personFile, garmentFile, maskFile] = await Promise.all([
    uploadGradioFile(host, '/upload', '/file=', personBlob, 'person.jpg'),
    uploadGradioFile(host, '/upload', '/file=', garmentBlob, 'garment.jpg'),
    maskBlob
      ? uploadGradioFile(host, '/upload', '/file=', maskBlob, 'mask.png')
      : Promise.resolve(null),
  ]);

  const editorPayload = {
    background: personFile,
    layers: maskFile ? [maskFile] : [],
    composite: personFile,
  };

  const callRes = await fetch(`${host}/call/tryon`, {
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

  return await fetchSseResultAsDataUrl(host, '/call/tryon', callJson.event_id, timeoutMs);
}

async function callOotDiffusionHost(
  personBlob: Blob,
  garmentBlob: Blob,
  category: 'Upper-body' | 'Lower-body' | 'Dress',
  timeoutMs: number = 65000,
): Promise<string> {
  const [personFile, garmentFile] = await Promise.all([
    uploadGradioFile(OOT_DIFFUSION_HOST, '/gradio_api/upload', '/gradio_api/file=', personBlob, 'person.jpg'),
    uploadGradioFile(OOT_DIFFUSION_HOST, '/gradio_api/upload', '/gradio_api/file=', garmentBlob, 'garment.jpg'),
  ]);

  const callRes = await fetch(`${OOT_DIFFUSION_HOST}/gradio_api/call/process_dc`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getHfHeaders(),
    },
    body: JSON.stringify({
      data: [personFile, garmentFile, category, 1, 20, 2, -1],
    }),
  });

  if (!callRes.ok) {
    throw new Error(`OOTDiffusion request failed (${callRes.status}).`);
  }

  const callJson = (await callRes.json()) as { event_id?: string };
  if (!callJson.event_id) {
    throw new Error('OOTDiffusion did not return an event_id.');
  }

  return await fetchSseResultAsDataUrl(
    OOT_DIFFUSION_HOST,
    '/gradio_api/call/process_dc',
    callJson.event_id,
    timeoutMs,
  );
}

async function callServerHfRelay(
  personDataUrl: string,
  garmentDataUrl: string,
  category: 'Upper-body' | 'Lower-body' | 'Dress',
  garmentDesc: string,
): Promise<string> {
  const baseUrl = getApiBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    const res = await fetch(`${baseUrl}/api/hf/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personDataUrl, garmentDataUrl, category, garmentDesc }),
      signal: controller.signal,
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html') || !res.ok) {
      throw new Error(`Relay unavailable (${res.status})`);
    }
    const json = (await res.json()) as { imageUrl?: string; error?: string };
    if (!json.imageUrl) {
      throw new Error(json.error || 'Relay did not return an image.');
    }
    return json.imageUrl;
  } finally {
    clearTimeout(timer);
  }
}

export function buildLowerBodyMaskBlob(
  width: number,
  height: number,
  layout: BodyAnchorLayout | null,
  layoutWidth: number = width,
  layoutHeight: number = height,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#FFFFFF';
    if (layout) {
      const sx = width / Math.max(1, layoutWidth);
      const sy = height / Math.max(1, layoutHeight);
      const topY = Math.max(0, (layout.waistTopY - layout.torsoHeight * 0.04) * sy);
      const bottomY = Math.min(height, (layout.bottoms.cy + layout.bottoms.height * 0.5) * sy);
      const halfW = Math.max(layout.bottoms.width * 0.52, layout.shoulderSpan * 0.62) * sx;
      const cx = layout.bottoms.cx * sx;
      const leftX = Math.max(0, cx - halfW);
      const boxW = Math.min(width - leftX, halfW * 2);
      ctx.beginPath();
      ctx.roundRect(leftX, topY, boxW, Math.max(20, bottomY - topY), 24);
      ctx.fill();

      const clearHand = (hx: number, hy: number) => {
        const px = hx * sx;
        const py = hy * sy;
        if (py > topY && py < bottomY) {
          ctx.save();
          ctx.globalCompositeOperation = 'destination-out';
          ctx.beginPath();
          ctx.arc(px, py, layout.shoulderSpan * 0.16 * sx, 0, Math.PI * 2);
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

async function runHfTryOnStepWithMirrors(
  personDataUrl: string,
  garmentUrl: string,
  category: 'Upper-body' | 'Lower-body' | 'Dress',
  garmentDesc: string,
  onProgress?: (stage: string) => void,
): Promise<string> {
  const [personInfo, garmentInfo] = await Promise.all([
    srcToBlobWithSize(personDataUrl, 1024),
    srcToBlobWithSize(garmentUrl, 768, true),
  ]);

  let lastError: Error = new Error('All HuggingFace ZeroGPU mirrors are busy right now.');

  if (category === 'Lower-body') {
    // 1) Prefer OOTDiffusion for bottoms (fast ~14s native Lower-body parsing, zero manual mask distortion)
    try {
      return await callOotDiffusionHost(personInfo.blob, garmentInfo.blob, 'Lower-body', 65000);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }

    // 2) Fallback to IDM-VTON mirrors with pixel-matched lower-body mask
    const { detectPoseLayoutFromDataUrl } = await import('./localBodyTryOn');
    const poseInfo = await detectPoseLayoutFromDataUrl(personDataUrl);
    const maskBlob = await buildLowerBodyMaskBlob(
      personInfo.width,
      personInfo.height,
      poseInfo.layout,
      poseInfo.width,
      poseInfo.height,
    );

    for (const host of IDM_VTON_HOSTS) {
      try {
        onProgress?.(`Switching to HuggingFace mirror for ${garmentDesc}...`);
        return await callIdmVtonHost(host, personInfo.blob, garmentInfo.blob, garmentDesc, {
          maskBlob,
          autoMask: false,
          steps: 18,
          timeoutMs: 65000,
        });
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }
  } else {
    // 1) Upper-body / Dress: try both IDM-VTON ZeroGPU mirrors first
    for (let i = 0; i < IDM_VTON_HOSTS.length; i++) {
      const host = IDM_VTON_HOSTS[i];
      try {
        if (i > 0) {
          onProgress?.('Primary ZeroGPU busy — switching to backup HF Space...');
        }
        return await callIdmVtonHost(host, personInfo.blob, garmentInfo.blob, garmentDesc, {
          autoMask: true,
          steps: 18,
          timeoutMs: 65000,
        });
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    // 2) Fallback to OOTDiffusion native Upper-body / Dress
    try {
      onProgress?.('Switching to HuggingFace OOTDiffusion GPU...');
      return await callOotDiffusionHost(personInfo.blob, garmentInfo.blob, category, 65000);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  // 3) Final server-side IP relay fallback when running against Express /api server
  try {
    onProgress?.('Retrying via server HuggingFace relay...');
    const [personB64, garmentB64] = await Promise.all([
      blobToDataUrl(personInfo.blob),
      blobToDataUrl(garmentInfo.blob),
    ]);
    return await callServerHfRelay(personB64, garmentB64, category, garmentDesc);
  } catch (relayErr) {
    const finalMsg = lastError?.message || (relayErr instanceof Error ? relayErr.message : '');
    throw new Error(formatFriendlyHfError(finalMsg));
  }
}

export async function renderHfGenerativeTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  onProgress?: (stage: string) => void,
): Promise<string> {
  const plan = buildHfTryOnPlan(items);
  let currentDataUrl = profile.photoDataUrl;
  const fallbackOverlayItems = [...plan.overlayItems];

  if (plan.upperItem?.imageUrl) {
    onProgress?.(`HF AI Try-On: Generating ${plan.upperItem.name}...`);
    const category = plan.upperItem.isOnePiece ? 'Dress' : 'Upper-body';
    const desc = `${plan.upperItem.colorPalette} ${plan.upperItem.subCategory} ${plan.upperItem.name}`;
    currentDataUrl = await runHfTryOnStepWithMirrors(
      currentDataUrl,
      plan.upperItem.imageUrl,
      category,
      desc,
      onProgress,
    );
  }

  if (plan.bottomItem?.imageUrl) {
    onProgress?.(`HF AI Try-On: Fitting ${plan.bottomItem.name}...`);
    const desc = `${plan.bottomItem.colorPalette} ${plan.bottomItem.subCategory} ${plan.bottomItem.name}`;
    try {
      currentDataUrl = await runHfTryOnStepWithMirrors(
        currentDataUrl,
        plan.bottomItem.imageUrl,
        'Lower-body',
        desc,
        onProgress,
      );
    } catch (err) {
      if (!plan.upperItem) {
        throw err instanceof Error ? err : new Error(formatFriendlyHfError(String(err)));
      }
      // Keep Pass 1 upper garment intact and layer bottoms fast locally
      fallbackOverlayItems.unshift(plan.bottomItem);
    }
  }

  if (fallbackOverlayItems.length > 0) {
    onProgress?.('HF AI Try-On: Finishing headwear, footwear & accessories...');
    const { renderLocalPoseTryOn } = await import('./localBodyTryOn');
    const finished = await renderLocalPoseTryOn(
      { ...profile, photoDataUrl: currentDataUrl },
      fallbackOverlayItems,
      { onProgress, neuralBudgetMs: 12000 },
    );
    if (finished.imageUrl) {
      currentDataUrl = finished.imageUrl;
    }
  }

  return currentDataUrl;
}
