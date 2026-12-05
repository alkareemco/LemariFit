import type { BodyProfile, WardrobeItem } from '../types/wardrobe';
import type { BodyAnchorLayout } from './localBodyTryOn';
import { getRuntimeApiBaseUrl } from './runtimeConfig';
import { isHijabSubCategoryOrLabel } from './wardrobeRules';

const IDM_VTON_HOSTS = [
  'https://nymbo-virtual-try-on.hf.space',
  'https://yisol-idm-vton.hf.space',
] as const;

/** Open-source Leffa Space — used directly from APK when no private VTON server is set. */
const LEFFA_HOST = 'https://franciszzj-leffa.hf.space';

const OOT_DIFFUSION_HOST = 'https://levihsu-ootdiffusion.hf.space';
const QWEN_AET256_HOST = 'https://aet256-qwen-image-edit-rapid-aio-loras-experimental.hf.space';
const QWEN_TURBO_HOST = 'https://lpx55-qwen-image-edit-2511-turbo-lightning.hf.space';
const QWEN_LORAS_FAST_HOST = 'https://prithivmlmods-qwen-image-edit-2511-loras-fast.hf.space';
const QWEN_KULKAS_HOST = 'https://kulkas2pintu-qwen-edit-image.hf.space';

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

export interface HfGenerativeResult {
  imageUrl: string;
  notice: string | null;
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

function describeGarmentSlot(item: WardrobeItem, hasInnerAndOuter: boolean): string {
  const hexTag = /^#[0-9A-Fa-f]{6}$/.test(item.colorHex) ? ` (exact color ${item.colorHex})` : '';
  const base = `${item.colorPalette}${hexTag} ${item.materialPattern} ${item.subCategory} (${item.name})`
    .replace(/\s+/g, ' ')
    .trim();

  if (item.isHijabOrHeadwear || (item.locker === 'modest' && !item.isOnePiece)) {
    const isHijab = isHijabSubCategoryOrLabel(`${item.name} ${item.subCategory}`);
    if (isHijab) {
      return `hijab/scarf: exact ${base}, draped neatly covering hair, ears, and neck matching Image reference color, pattern, and fabric`;
    }
    return `headwear: exact ${base}, worn naturally on the head matching Image reference color, shape, and texture`;
  }
  if (item.locker === 'outerwear') {
    return hasInnerAndOuter
      ? `outerwear jacket: ${base}, layered OPEN/UNZIPPED over the inner shirt so the inner shirt color and neckline stay clearly visible`
      : `outerwear jacket: ${base}, worn naturally over the shoulders and arms with realistic sleeve creases`;
  }
  if (item.locker === 'modest' && item.isOnePiece) {
    return `full-length one-piece dress/gamis: ${base}, flowing naturally from shoulders to ankles`;
  }
  if (item.locker === 'tops') {
    return hasInnerAndOuter
      ? `inner top: ${base}, strictly replacing Image 1's original shirt and clearly visible underneath the open outerwear`
      : `top: ${base}, fitted naturally over the torso strictly replacing Image 1's shirt`;
  }
  if (item.locker === 'bottoms') {
    return `bottoms: ${base}, worn naturally from waist to ankles`;
  }
  if (item.locker === 'footwear') {
    return `footwear: ${base}, worn cleanly on both feet standing on the floor`;
  }
  return `accessory: ${base}, integrated naturally with realistic strap and lighting`;
}

export function buildQwenOutfitPrompt(items: WardrobeItem[]): {
  photoItems: WardrobeItem[];
  prompt: string;
} {
  const hasOnePiece = items.some((i) => i.locker === 'modest' && i.isOnePiece);
  const filtered = items.filter((item) => {
    if (hasOnePiece && (item.locker === 'bottoms' || item.locker === 'tops')) return false;
    return true;
  });

  const hasInnerAndOuter =
    filtered.some((i) => i.locker === 'tops') &&
    filtered.some((i) => i.locker === 'outerwear');

  const priority: Record<string, number> = {
    tops: 0,
    outerwear: 1,
    modest: 2,
    bottoms: 3,
    footwear: 4,
    accessories: 5,
  };
  const sorted = [...filtered].sort((a, b) => (priority[a.locker] ?? 9) - (priority[b.locker] ?? 9));

  const photoItems = sorted.filter((i) => Boolean(i.imageUrl)).slice(0, 6);
  const photoIds = new Set(photoItems.map((i) => i.id));
  const textOnlyItems = sorted.filter((i) => !photoIds.has(i.id));

  const clauses: string[] = [];
  photoItems.forEach((item, idx) => {
    clauses.push(`strictly match Image ${idx + 2} as ${describeGarmentSlot(item, hasInnerAndOuter)}`);
  });
  textOnlyItems.forEach((item) => {
    clauses.push(`also wear ${describeGarmentSlot(item, hasInnerAndOuter)}`);
  });

  const prompt = [
    'Photorealistic full-body fashion lookbook edit of Image 1.',
    'Strictly maintain Image 1 exact wide full-body camera distance, head-to-toe framing, zoom level, aspect ratio, natural standing pose, facial identity, skin tone, body proportions, and original background and lighting — DO NOT crop, zoom in, or turn into a close-up portrait.',
    clauses.length > 0
      ? `Replace ONLY the selected worn items naturally: ${clauses.join('; ')}.`
      : 'Keep the person styled cleanly in cohesive modern fashion.',
    'Every garment must match the exact reference photo color, hue, print/pattern, fabric texture, and full-length silhouette without hallucinating white shirts or wrong colors.',
  ].join(' ');

  return { photoItems, prompt };
}

/**
 * Parses Gradio 4 (`[{url}]`), Gradio 5 (`[[{image: {url}}]]`), and API dict (`{"image": "data:image/..."}`) SSE text.
 */
export function extractGradioSseOutputUrl(
  sseText: string,
  baseHost: string = IDM_VTON_HOSTS[0],
): string | null {
  const lines = sseText.split(/\r?\n/);
  let currentEvent = '';
  const isGradio4Host =
    baseHost.includes('idm-vton') || baseHost.includes('virtual-try-on');

  const resolveItemUrl = (entry: unknown): string | null => {
    if (!entry) return null;
    if (
      typeof entry === 'string' &&
      (entry.startsWith('http') || entry.startsWith('data:image/'))
    ) {
      return entry;
    }
    if (typeof entry === 'object') {
      const obj = entry as {
        url?: string;
        path?: string;
        image?: string | { url?: string; path?: string };
      };
      if (obj.image) {
        return resolveItemUrl(obj.image);
      }
      if (typeof obj.url === 'string' && obj.url) return obj.url;
      if (typeof obj.path === 'string' && obj.path) {
        const prefix = isGradio4Host ? '/file=' : '/gradio_api/file=';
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
  return getRuntimeApiBaseUrl();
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

    if (outUrl.startsWith('data:image/')) {
      return outUrl;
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

async function callQwenAet256Host(
  personBlob: Blob,
  garmentBlobs: Blob[],
  prompt: string,
  steps: number = 6,
  timeoutMs: number = 55000,
): Promise<string> {
  if (garmentBlobs.length === 0) {
    throw new Error('Qwen Rapid AIO requires at least one reference garment.');
  }

  const uploaded = await Promise.all([
    uploadGradioFile(QWEN_AET256_HOST, '/gradio_api/upload', '/gradio_api/file=', personBlob, 'person.jpg'),
    ...garmentBlobs.map((blob, i) =>
      uploadGradioFile(QWEN_AET256_HOST, '/gradio_api/upload', '/gradio_api/file=', blob, `garment_${i + 1}.jpg`),
    ),
  ]);

  const img1 = uploaded[0];
  const img2 = uploaded[1];
  const extras = uploaded.slice(2).map((fileData) => ({ image: fileData, caption: null }));

  const callRes = await fetch(`${QWEN_AET256_HOST}/gradio_api/call/infer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getHfHeaders(),
    },
    body: JSON.stringify({
      data: [
        img1,
        img2,
        extras,
        prompt,
        'None',
        0,
        true,
        1,
        steps,
        0,
        false,
        true,
        false,
        32,
        0,
        'qwen',
        false,
        true,
        0.35,
      ],
    }),
  });

  if (!callRes.ok) {
    throw new Error(`Qwen Rapid AIO failed (${callRes.status}).`);
  }

  const callJson = (await callRes.json()) as { event_id?: string };
  if (!callJson.event_id) {
    throw new Error('Qwen Rapid AIO did not return an event_id.');
  }

  return await fetchSseResultAsDataUrl(
    QWEN_AET256_HOST,
    '/gradio_api/call/infer',
    callJson.event_id,
    timeoutMs,
  );
}

function snapDimTo32(val: number, fallback: number): number {
  const safe = Number.isFinite(val) && val > 0 ? val : fallback;
  const clamped = Math.max(512, Math.min(1280, safe));
  return Math.round(clamped / 32) * 32;
}

async function callQwenTurboLightningHost(
  personBlob: Blob,
  garmentBlobs: Blob[],
  prompt: string,
  steps: number = 6,
  timeoutMs: number = 55000,
  targetSize: { width: number; height: number } = { width: 768, height: 1024 },
): Promise<string> {
  const uploaded = await Promise.all([
    uploadGradioFile(QWEN_TURBO_HOST, '/gradio_api/upload', '/gradio_api/file=', personBlob, 'person.jpg'),
    ...garmentBlobs.map((blob, i) =>
      uploadGradioFile(QWEN_TURBO_HOST, '/gradio_api/upload', '/gradio_api/file=', blob, `garment_${i + 1}.jpg`),
    ),
  ]);

  const outW = snapDimTo32(targetSize.width, 768);
  const outH = snapDimTo32(targetSize.height, 1024);
  const gallery = uploaded.map((fileData) => ({ image: fileData, caption: null }));
  const callRes = await fetch(`${QWEN_TURBO_HOST}/gradio_api/call/infer`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getHfHeaders(),
    },
    body: JSON.stringify({
      data: [gallery, prompt, 0, true, 1, steps, outH, outW, false, 1],
    }),
  });

  if (!callRes.ok) {
    throw new Error(`Qwen Turbo Lightning failed (${callRes.status}).`);
  }

  const callJson = (await callRes.json()) as { event_id?: string };
  if (!callJson.event_id) {
    throw new Error('Qwen Turbo Lightning did not return an event_id.');
  }

  return await fetchSseResultAsDataUrl(
    QWEN_TURBO_HOST,
    '/gradio_api/call/infer',
    callJson.event_id,
    timeoutMs,
  );
}

async function callQwenFastLorasHost(
  personBlob: Blob,
  garmentBlobs: Blob[],
  prompt: string,
  steps: number = 6,
  timeoutMs: number = 55000,
): Promise<string> {
  const b64List = await Promise.all([personBlob, ...garmentBlobs].map((b) => blobToDataUrl(b)));
  const callRes = await fetch(`${QWEN_LORAS_FAST_HOST}/gradio_api/call/edit_image`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getHfHeaders(),
    },
    body: JSON.stringify({
      data: [JSON.stringify(b64List), prompt, 'Studio-DeLight', 0, true, 1, steps],
    }),
  });

  if (!callRes.ok) {
    throw new Error(`Qwen LoRAs Fast failed (${callRes.status}).`);
  }

  const callJson = (await callRes.json()) as { event_id?: string };
  if (!callJson.event_id) {
    throw new Error('Qwen LoRAs Fast did not return an event_id.');
  }

  return await fetchSseResultAsDataUrl(
    QWEN_LORAS_FAST_HOST,
    '/gradio_api/call/edit_image',
    callJson.event_id,
    timeoutMs,
  );
}

async function callQwenKulkasEditHost(
  personBlob: Blob,
  garmentBlob: Blob,
  prompt: string,
  timeoutMs: number = 50000,
): Promise<string> {
  const [personFile, garmentFile] = await Promise.all([
    uploadGradioFile(QWEN_KULKAS_HOST, '/gradio_api/upload', '/gradio_api/file=', personBlob, 'person.jpg'),
    uploadGradioFile(QWEN_KULKAS_HOST, '/gradio_api/upload', '/gradio_api/file=', garmentBlob, 'garment.jpg'),
  ]);

  const callRes = await fetch(`${QWEN_KULKAS_HOST}/gradio_api/call/edit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getHfHeaders(),
    },
    body: JSON.stringify({
      data: [personFile, prompt, '', garmentFile, 0, true, 1, 4, true, 72, 1024, false, false],
    }),
  });

  if (!callRes.ok) {
    throw new Error(`Qwen Edit Space failed (${callRes.status}).`);
  }

  const callJson = (await callRes.json()) as { event_id?: string };
  if (!callJson.event_id) {
    throw new Error('Qwen Edit Space did not return an event_id.');
  }

  return await fetchSseResultAsDataUrl(
    QWEN_KULKAS_HOST,
    '/gradio_api/call/edit',
    callJson.event_id,
    timeoutMs,
  );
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
  payload: Record<string, unknown>,
): Promise<string> {
  const baseUrl = getApiBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    const res = await fetch(`${baseUrl}/api/hf/tryon`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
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
    return await callServerHfRelay({
      personDataUrl: personB64,
      garmentDataUrl: garmentB64,
      category,
      garmentDesc,
    });
  } catch (relayErr) {
    const finalMsg = lastError?.message || (relayErr instanceof Error ? relayErr.message : '');
    throw new Error(formatFriendlyHfError(finalMsg));
  }
}

async function runQwenMirrors(
  personDataUrl: string,
  garmentUrls: string[],
  prompt: string,
  steps: number,
  stageLabel: string,
  onProgress?: (stage: string) => void,
): Promise<string> {
  const [personInfo, ...garmentInfos] = await Promise.all([
    srcToBlobWithSize(personDataUrl, 1024),
    ...garmentUrls.map((u) => srcToBlobWithSize(u, 768, true)),
  ]);
  const garmentBlobs = garmentInfos.map((g) => g.blob);

  let lastError: Error = new Error('Qwen-Image-Edit ZeroGPU queue busy.');

  if (garmentBlobs.length > 0) {
    try {
      onProgress?.(`${stageLabel} (Qwen Rapid-AIO Full-Body)...`);
      return await callQwenAet256Host(personInfo.blob, garmentBlobs, prompt, steps, 55000);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }

    try {
      onProgress?.(`${stageLabel} (Qwen 2511 Turbo Mirror)...`);
      return await callQwenTurboLightningHost(
        personInfo.blob,
        garmentBlobs,
        prompt,
        steps,
        55000,
        { width: personInfo.width, height: personInfo.height },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }

    if (garmentBlobs.length === 1) {
      try {
        onProgress?.(`${stageLabel} (Qwen Identity-Lock Mirror)...`);
        return await callQwenKulkasEditHost(personInfo.blob, garmentBlobs[0], prompt, 50000);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    try {
      onProgress?.(`${stageLabel} (Qwen Studio Mirror)...`);
      return await callQwenFastLorasHost(personInfo.blob, garmentBlobs, prompt, steps, 55000);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  } else {
    try {
      onProgress?.(`${stageLabel} (Qwen 2511 Turbo)...`);
      return await callQwenTurboLightningHost(
        personInfo.blob,
        [],
        prompt,
        steps,
        55000,
        { width: personInfo.width, height: personInfo.height },
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
    try {
      onProgress?.(`${stageLabel} (Qwen Studio Mirror)...`);
      return await callQwenFastLorasHost(personInfo.blob, [], prompt, steps, 55000);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  try {
    onProgress?.(`${stageLabel} (Server Qwen Relay)...`);
    const [personB64, ...garmentB64s] = await Promise.all([
      blobToDataUrl(personInfo.blob),
      ...garmentBlobs.map((b) => blobToDataUrl(b)),
    ]);
    return await callServerHfRelay({
      mode: 'qwen-full',
      personDataUrl: personB64,
      garmentDataUrls: garmentB64s,
      prompt,
    });
  } catch {
    throw lastError;
  }
}

function isHeadwearSlot(item: WardrobeItem): boolean {
  return Boolean(item.isHijabOrHeadwear || (item.locker === 'modest' && !item.isOnePiece));
}

function mapItemToLeffaType(item: WardrobeItem): 'upper_body' | 'lower_body' | 'dresses' | null {
  if (item.locker === 'modest' && item.isOnePiece) return 'dresses';
  if (item.locker === 'tops' || item.locker === 'outerwear') return 'upper_body';
  if (item.locker === 'bottoms') return 'lower_body';
  return null;
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

/** Direct Gradio call to Leffa Space — works from APK without a private backend. */
async function callLeffaHostDirect(
  personBlob: Blob,
  garmentBlob: Blob,
  garmentType: 'upper_body' | 'lower_body' | 'dresses',
  timeoutMs: number = 90000,
): Promise<string> {
  const [personFile, garmentFile] = await Promise.all([
    uploadGradioFile(LEFFA_HOST, '/gradio_api/upload', '/gradio_api/file=', personBlob, 'person.jpg'),
    uploadGradioFile(
      LEFFA_HOST,
      '/gradio_api/upload',
      '/gradio_api/file=',
      garmentBlob,
      'garment.jpg',
    ),
  ]);

  const callRes = await fetch(`${LEFFA_HOST}/gradio_api/call/leffa_predict_vt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getHfHeaders(),
    },
    body: JSON.stringify({
      data: [
        personFile,
        garmentFile,
        true,
        30,
        2.5,
        42,
        'viton_hd',
        garmentType,
        false,
      ],
    }),
  });
  if (!callRes.ok) {
    throw new Error(`Leffa Space failed (${callRes.status})`);
  }
  const { event_id } = (await callRes.json()) as { event_id?: string };
  if (!event_id) throw new Error('Leffa missing event_id');
  return fetchSseResultAsDataUrl(
    LEFFA_HOST,
    '/gradio_api/call/leffa_predict_vt',
    event_id,
    timeoutMs,
  );
}

async function runOnlineClientVton(
  personDataUrl: string,
  garments: Array<{ dataUrl: string; type: 'upper_body' | 'lower_body' | 'dresses'; desc: string }>,
  onProgress?: (stage: string) => void,
): Promise<string> {
  let current = personDataUrl;
  for (let i = 0; i < garments.length; i++) {
    const g = garments[i];
    const preferIdm = i > 0;
    onProgress?.(
      preferIdm
        ? `Online IDM-VTON: lapisan ${g.desc}...`
        : `Online Leffa: merekayasa ${g.desc} fotorealistik...`,
    );
    const [personBlob, garmentBlob] = await Promise.all([
      dataUrlToBlob(current),
      srcToBlobWithSize(g.dataUrl, 768, true).then((x) => x.blob),
    ]);

    if (!preferIdm) {
      try {
        current = await callLeffaHostDirect(personBlob, garmentBlob, g.type, 90000);
        continue;
      } catch {
        // fall through to IDM
      }
    }

    const category =
      g.type === 'dresses' ? 'Dress' : g.type === 'lower_body' ? 'Lower-body' : 'Upper-body';
    current = await runHfTryOnStepWithMirrors(current, g.dataUrl, category, g.desc, onProgress);
  }
  return current;
}

async function runLeffaGenerativeTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  onProgress?: (stage: string) => void,
): Promise<string> {
  const garments: Array<{
    dataUrl: string;
    type: 'upper_body' | 'lower_body' | 'dresses';
    desc: string;
  }> = [];
  const onePiece = items.find((i) => i.locker === 'modest' && i.isOnePiece && i.imageUrl);
  const outer = items.find((i) => i.locker === 'outerwear' && i.imageUrl);
  const top = items.find((i) => i.locker === 'tops' && i.imageUrl);
  const bottom = items.find((i) => i.locker === 'bottoms' && i.imageUrl);

  if (onePiece?.imageUrl) {
    garments.push({
      dataUrl: onePiece.imageUrl,
      type: 'dresses',
      desc: onePiece.name,
    });
  } else {
    if (top?.imageUrl) {
      garments.push({ dataUrl: top.imageUrl, type: 'upper_body', desc: top.name });
    }
    if (outer?.imageUrl && !top?.imageUrl) {
      garments.push({ dataUrl: outer.imageUrl, type: 'upper_body', desc: outer.name });
    }
    if (bottom?.imageUrl) {
      garments.push({ dataUrl: bottom.imageUrl, type: 'lower_body', desc: bottom.name });
    }
  }

  if (garments.length === 0) {
    throw new Error('Tidak ada item atasan/bawahan dengan foto untuk Leffa VTON.');
  }

  const names = garments.map((g) => g.desc).slice(0, 3).join(', ');
  onProgress?.(
    `AI generatif Leffa (open-source): menyatukan ${names} ke tubuh secara fotorealistik...`,
  );

  const toAbsoluteDataUrl = async (src: string): Promise<string> => {
    if (src.startsWith('data:')) return src;
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Gagal memuat referensi garment (${res.status})`);
    const blob = await res.blob();
    return blobToDataUrl(blob);
  };

  const personDataUrl = await toAbsoluteDataUrl(profile.photoDataUrl);
  const resolvedGarments = await Promise.all(
    garments.map(async (g) => ({
      dataUrl: await toAbsoluteDataUrl(g.dataUrl),
      type: g.type,
      desc: g.desc,
    })),
  );

  const baseUrl = getApiBaseUrl();

  // 1) Preferred: APK → Python GPU server → imageUrl back to APK
  if (baseUrl) {
    try {
      onProgress?.('Mengirim foto ke server Python GPU…');
      const body = JSON.stringify({
        personDataUrl,
        garments: resolvedGarments,
        steps: 30,
        seed: 42,
        accelerate: true,
      });
      // Full Express stack: /api/vton/* ; bare Python proxy: /tryon/*
      let response = await fetch(`${baseUrl}/api/vton/tryon/multi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (response.status === 404) {
        response = await fetch(`${baseUrl}/tryon/multi`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
      }
      const rawText = await response.text();
      const looksHtml =
        rawText.trim().startsWith('<!DOCTYPE') || rawText.trim().startsWith('<html');
      if (!looksHtml) {
        const payload = JSON.parse(rawText || '{}') as {
          imageUrl?: string;
          error?: string;
          detail?: string;
        };
        if (response.ok && payload.imageUrl) {
          onProgress?.('Hasil dari GPU diterima — menampilkan di APK…');
          if (top?.imageUrl && outer?.imageUrl && !onePiece) {
            try {
              onProgress?.(`AI generatif: melapisi ${outer.name} terbuka di atas kaos...`);
              return await runQwenMirrors(
                payload.imageUrl,
                [outer.imageUrl],
                `Keep Image 1 identity, pose, face, and lower body identical. Layer the ${outer.colorPalette} ${outer.subCategory} from Image 2 worn OPEN/UNZIPPED over the existing top so the inner shirt stays visible at the neckline.`,
                6,
                `Leffa+Qwen: layer ${outer.name}`,
                onProgress,
              );
            } catch {
              return payload.imageUrl;
            }
          }
          return payload.imageUrl;
        }
        throw new Error(payload.error || payload.detail || `GPU server gagal (${response.status})`);
      }
    } catch (gpuErr) {
      onProgress?.(
        `Server GPU tidak merespons (${gpuErr instanceof Error ? gpuErr.message.slice(0, 60) : 'error'}) — fallback Spaces…`,
      );
      // fall through to direct online Spaces
    }
  }

  // 2) APK / standalone online mode — call open-source Spaces from the device
  onProgress?.('Mode APK online: memanggil Leffa/IDM Spaces langsung...');
  let result = await runOnlineClientVton(personDataUrl, resolvedGarments, onProgress);

  if (top?.imageUrl && outer?.imageUrl && !onePiece) {
    try {
      onProgress?.(`AI generatif: melapisi ${outer.name} terbuka di atas kaos...`);
      result = await runQwenMirrors(
        result,
        [outer.imageUrl],
        `Keep Image 1 identity, pose, face, and lower body identical. Layer the ${outer.colorPalette} ${outer.subCategory} from Image 2 worn OPEN/UNZIPPED over the existing top so the inner shirt stays visible at the neckline.`,
        6,
        `Leffa+Qwen: layer ${outer.name}`,
        onProgress,
      );
    } catch {
      // keep base result
    }
  }

  return result;
}

export async function renderHfGenerativeTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  onProgress?: (stage: string) => void,
): Promise<HfGenerativeResult> {
  // Primary: open-source Leffa diffusion VTON (photorealistic body blend)
  try {
    const leffaUrl = await runLeffaGenerativeTryOn(profile, items, onProgress);
    const headwearItem = items.find(isHeadwearSlot) ?? null;
    if (headwearItem?.imageUrl) {
      try {
        const hexTag = /^#[0-9A-Fa-f]{6}$/.test(headwearItem.colorHex)
          ? ` exact shade ${headwearItem.colorHex}`
          : '';
        const isHijab = isHijabSubCategoryOrLabel(`${headwearItem.name} ${headwearItem.subCategory}`);
        onProgress?.(`AI generatif: mengunci ${headwearItem.name}...`);
        const withHead = await runQwenMirrors(
          leffaUrl,
          [headwearItem.imageUrl],
          isHijab
            ? `Keep Image 1 full-body pose, face, and clothes. Drape ONLY the EXACT ${headwearItem.colorPalette}${hexTag} ${headwearItem.subCategory} from Image 2 over hair/ears/neck naturally.`
            : `Keep Image 1 full-body pose, face, and clothes. Place ONLY the EXACT ${headwearItem.colorPalette}${hexTag} ${headwearItem.subCategory} from Image 2 on the head.`,
          8,
          `Leffa+Qwen headwear`,
          onProgress,
        );
        return { imageUrl: withHead, notice: null };
      } catch {
        return {
          imageUrl: leffaUrl,
          notice: `Leffa sudah menyatukan outfit ke tubuh; ${headwearItem.name} dilewati (antrean penuh).`,
        };
      }
    }
    return { imageUrl: leffaUrl, notice: null };
  } catch (leffaErr) {
    onProgress?.(
      `Leffa sibuk (${leffaErr instanceof Error ? leffaErr.message.slice(0, 80) : 'error'}) — mencoba Qwen Image Edit...`,
    );
  }

  // 2-Stage Pipeline when headwear/hijab is also chosen; 1-Stage when only body items are chosen
  const headwearItem = items.find(isHeadwearSlot) ?? null;
  const bodyItems = items.filter((i) => i.id !== headwearItem?.id);

  let qwenFailure: Error | null = null;
  let currentDataUrl = profile.photoDataUrl;
  let stage1Succeeded = bodyItems.length === 0;

  if (bodyItems.length > 0) {
    const { photoItems, prompt } = buildQwenOutfitPrompt(bodyItems);
    const bodyLabel = bodyItems.map((i) => i.name).slice(0, 3).join(', ');
    const stagePrefix = headwearItem?.imageUrl ? 'Tahap 1/2' : 'Tahap 1/1';
    try {
      currentDataUrl = await runQwenMirrors(
        currentDataUrl,
        photoItems.map((i) => i.imageUrl!),
        prompt,
        6,
        `${stagePrefix}: Memadukan ${bodyLabel}`,
        onProgress,
      );
      stage1Succeeded = true;
    } catch (err) {
      qwenFailure = err instanceof Error ? err : new Error(String(err));
    }
  }

  if (stage1Succeeded && headwearItem?.imageUrl) {
    const hexTag = /^#[0-9A-Fa-f]{6}$/.test(headwearItem.colorHex)
      ? ` exact shade ${headwearItem.colorHex}`
      : '';
    const isHijab = isHijabSubCategoryOrLabel(`${headwearItem.name} ${headwearItem.subCategory}`);
    const stagePrefix = bodyItems.length > 0 ? 'Tahap 2/2' : 'Tahap 1/1';
    const headwearPrompt = isHijab
      ? [
          'Keep the exact full-body head-to-toe camera distance, wide composition, zoom level, pose, face, expression, ALL worn tops, outerwear, pants/skirt, shoes, accessories, and original background from Image 1 completely unchanged — DO NOT zoom in or crop to a close-up portrait.',
          `Modify ONLY the head hair/ears/neck area to drape the EXACT ${headwearItem.colorPalette}${hexTag} ${headwearItem.materialPattern} ${headwearItem.subCategory} shown in Image 2 neatly and naturally.`,
          'Preserve the entire full-body outfit from shoulders down to feet identical to Image 1.',
        ].join(' ')
      : [
          'Keep the exact full-body head-to-toe camera distance, wide composition, zoom level, pose, face, ALL worn tops, outerwear, pants/skirt, shoes, and original background from Image 1 completely unchanged — DO NOT zoom in or crop to a close-up portrait.',
          `Place ONLY the EXACT ${headwearItem.colorPalette}${hexTag} ${headwearItem.materialPattern} ${headwearItem.subCategory} shown in Image 2 naturally on top of the head.`,
          'Preserve the entire full-body outfit from shoulders down to feet identical to Image 1.',
        ].join(' ');

    try {
      currentDataUrl = await runQwenMirrors(
        currentDataUrl,
        [headwearItem.imageUrl],
        headwearPrompt,
        8,
        `${stagePrefix}: Mengunci ${headwearItem.name}`,
        onProgress,
      );
      return { imageUrl: currentDataUrl, notice: null };
    } catch {
      if (bodyItems.length > 0) {
        return {
          imageUrl: currentDataUrl,
          notice: `Outfit badan sudah dipadukan Qwen AI; ${headwearItem.name} dilewati karena antrean tahap ke-2 penuh.`,
        };
      }
    }
  }

  if (stage1Succeeded && currentDataUrl !== profile.photoDataUrl) {
    return { imageUrl: currentDataUrl, notice: null };
  }

  // Fallback: Pixel-faithful IDM-VTON (inner tee -> outer/jacket) + OOTDiffusion (bottoms)
  const topItem = items.find((i) => i.locker === 'tops') ?? null;
  const outerItem = items.find((i) => i.locker === 'outerwear' || (i.locker === 'modest' && i.isOnePiece)) ?? null;
  const bottomItem = outerItem?.isOnePiece ? null : items.find((i) => i.locker === 'bottoms') ?? null;

  if (!topItem?.imageUrl && !outerItem?.imageUrl && !bottomItem?.imageUrl) {
    throw new Error(formatFriendlyHfError(qwenFailure?.message || ''));
  }

  let fallbackUrl = profile.photoDataUrl;
  let generatedClothing = false;

  if (topItem?.imageUrl) {
    onProgress?.(`VTON Node: Mengganti kaos dalam (${topItem.name})...`);
    fallbackUrl = await runHfTryOnStepWithMirrors(
      fallbackUrl,
      topItem.imageUrl,
      'Upper-body',
      `${topItem.colorPalette} ${topItem.subCategory} ${topItem.name}`,
      onProgress,
    );
    generatedClothing = true;
  }

  if (outerItem?.imageUrl) {
    if (topItem?.imageUrl) {
      // Layer outerwear OPEN over the dark/colored inner tee via dedicated Qwen pass
      try {
        fallbackUrl = await runQwenMirrors(
          fallbackUrl,
          [outerItem.imageUrl],
          `Strictly keep the exact ${topItem.colorPalette} (${topItem.colorHex}) inner shirt from Image 1 clearly visible at the neckline and chest! Layer the ${outerItem.colorPalette} ${outerItem.subCategory} from Image 2 worn OPEN/UNZIPPED over it.`,
          6,
          `VTON Node: Melapisi ${outerItem.name} di atas ${topItem.name}`,
          onProgress,
        );
        generatedClothing = true;
      } catch {
        // Keep exact inner tee if open-layer pass busy
      }
    } else {
      onProgress?.(`VTON Node: Generating ${outerItem.name}...`);
      const category = outerItem.isOnePiece ? 'Dress' : 'Upper-body';
      fallbackUrl = await runHfTryOnStepWithMirrors(
        fallbackUrl,
        outerItem.imageUrl,
        category,
        `${outerItem.colorPalette} ${outerItem.subCategory} ${outerItem.name}`,
        onProgress,
      );
      generatedClothing = true;
    }
  }

  if (bottomItem?.imageUrl) {
    onProgress?.(`VTON Node: Fitting ${bottomItem.name}...`);
    try {
      fallbackUrl = await runHfTryOnStepWithMirrors(
        fallbackUrl,
        bottomItem.imageUrl,
        'Lower-body',
        `${bottomItem.colorPalette} ${bottomItem.subCategory} ${bottomItem.name}`,
        onProgress,
      );
      generatedClothing = true;
    } catch (err) {
      if (!generatedClothing) {
        throw err instanceof Error ? err : new Error(formatFriendlyHfError(String(err)));
      }
    }
  }

  let headwearBlended = !headwearItem;
  if (headwearItem?.imageUrl) {
    const isHijab = isHijabSubCategoryOrLabel(`${headwearItem.name} ${headwearItem.subCategory}`);
    const fallbackHeadwearPrompt = isHijab
      ? `Strictly preserve Image 1 clothes, face, and original background. Wrap ONLY the hair, ears, and neck with the EXACT ${headwearItem.colorPalette} (${headwearItem.colorHex}) ${headwearItem.materialPattern} ${headwearItem.subCategory} from Image 2.`
      : `Strictly preserve Image 1 clothes, face, and original background. Wear ONLY the EXACT ${headwearItem.colorPalette} (${headwearItem.colorHex}) ${headwearItem.subCategory} from Image 2 naturally on the head.`;
    try {
      fallbackUrl = await runQwenMirrors(
        fallbackUrl,
        [headwearItem.imageUrl],
        fallbackHeadwearPrompt,
        8,
        `VTON Node: Mengunci ${headwearItem.name}`,
        onProgress,
      );
      headwearBlended = true;
    } catch {
      headwearBlended = false;
    }
  }

  return {
    imageUrl: fallbackUrl,
    notice: !headwearBlended && headwearItem
      ? `Atasan & bawahan sudah dipadukan AI; ${headwearItem.name} dilewati karena antrean Qwen penuh.`
      : null,
  };
}
