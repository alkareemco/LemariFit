import type { BodyProfile, WardrobeItem } from '../types/wardrobe';
import type { BodyAnchorLayout } from './localBodyTryOn';
import { isHijabSubCategoryOrLabel } from './wardrobeRules';

const IDM_VTON_HOSTS = [
  'https://yisol-idm-vton.hf.space',
  'https://nymbo-virtual-try-on.hf.space',
] as const;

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
      return `hijab/scarf: exact ${base}, wrapped neatly around the head covering hair, ears, chin-line, and neck completely down onto the collarbones matching Image reference color, pattern, and fabric`;
    }
    return `headwear: exact ${base}, worn naturally on the head matching Image reference color, shape, and texture`;
  }
  if (item.locker === 'outerwear') {
    return hasInnerAndOuter
      ? `outerwear jacket: ${base}, worn clearly on the person's shoulders, chest, and arms layered OPEN/UNZIPPED over the inner shirt so both the jacket and inner shirt color/neckline stay clearly visible`
      : `outerwear jacket: ${base}, worn clearly on the person's upper body covering the shoulders, torso, and arms naturally (replacing Image 1's outer top)`;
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
    return `bottoms: ${base}, worn naturally on the legs from waist to ankles`;
  }
  if (item.locker === 'footwear') {
    return `footwear: ${base}, worn cleanly on both feet standing on the floor`;
  }
  return `accessory: ${base}, integrated naturally with realistic strap and lighting`;
}

export function isZeroGpuQuotaError(rawMessage: string): boolean {
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('zerogpu quota') ||
    lower.includes('exceeded your zerogpu') ||
    lower.includes('no gpu was available') ||
    lower.includes('zerogpu queue') ||
    lower.includes('0s left') ||
    (lower.includes('429') && lower.includes('quota'))
  );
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
    'Photorealistic full-body fashion lookbook edit of the exact person in Image 1.',
    'Strictly maintain Image 1 exact wide full-body camera distance, head-to-toe framing (full head, face, hair, torso, legs, and shoes completely visible), zoom level, aspect ratio, natural standing pose, facial identity, skin tone, body proportions, and original background and lighting — DO NOT crop, zoom in, or turn into a close-up portrait, and NEVER add black bars or letterbox borders.',
    clauses.length > 0
      ? `Dress the person in Image 1 with ALL of the following selected items simultaneously: ${clauses.join('; ')}.`
      : 'Keep the person styled cleanly in cohesive modern fashion.',
    'Every garment must appear on the person in Image 1 matching its exact reference photo color, hue, print/pattern, fabric texture, and full-length silhouette without hallucinating white shirts or omitting the jacket/outerwear.',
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

const KWAI_KOLORS_HOST = 'https://kwai-kolors-kolors-virtual-try-on.hf.space';
let clientZeroGpuCooldownUntil = 0;

function isClientZeroGpuOnCooldown(): boolean {
  return Date.now() < clientZeroGpuCooldownUntil;
}

function markClientZeroGpuQuotaHit(): void {
  // Pause direct client ZeroGPU requests for 5 minutes so we don't burn 45s cascading against blocked IP
  clientZeroGpuCooldownUntil = Date.now() + 5 * 60 * 1000;
}

export function formatFriendlyHfError(rawMessage: string): string {
  const clean = unwrapJsonErrorString(rawMessage).replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();

  if (isZeroGpuQuotaError(lower)) {
    return 'Kuota harian gratis server HuggingFace ZeroGPU habis — otomatis dialihkan ke Local Neural AI (Unlimited, tanpa kuota).';
  }
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('invalid token')) {
    return 'Token HuggingFace tidak valid — dialihkan ke Local Neural AI (Unlimited).';
  }
  if (
    lower.includes('queue') ||
    lower.includes('busy') ||
    lower.includes('too many users') ||
    lower.includes('timed out') ||
    lower.includes('abort') ||
    lower.includes('503')
  ) {
    return 'Antrean GPU cloud sedang penuh — otomatis dialihkan ke Local Neural AI (Unlimited).';
  }
  if (!clean) {
    return 'Server cloud sedang penuh — otomatis dialihkan ke Local Neural AI (Unlimited).';
  }
  return `Server cloud belum merespons (${clean}) — otomatis dialihkan ke Local Neural AI (Unlimited).`;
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
  maxDim: number = 768,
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
      0.88,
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
  steps: number = 4,
  timeoutMs: number = 48000,
  loraAdapter: string = 'None',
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
        loraAdapter,
        0,
        true,
        1,
        steps,
        1,
        true,
        false,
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

export function computeAspectPreservingSize(
  width: number,
  height: number,
  targetArea: number = 786432,
): { width: number; height: number } {
  const safeW = Number.isFinite(width) && width > 0 ? width : 768;
  const safeH = Number.isFinite(height) && height > 0 ? height : 1024;
  const aspect = safeW / safeH;
  const rawW = Math.sqrt(targetArea * aspect);
  const rawH = Math.sqrt(targetArea / aspect);
  const cap = 1216;
  const clampScale = Math.min(1, cap / Math.max(rawW, rawH));
  const snap32 = (v: number) => Math.max(512, Math.min(cap, Math.round(v / 32) * 32));
  return { width: snap32(rawW * clampScale), height: snap32(rawH * clampScale) };
}

async function callQwenTurboLightningHost(
  personBlob: Blob,
  garmentBlobs: Blob[],
  prompt: string,
  steps: number = 4,
  timeoutMs: number = 48000,
  targetSize: { width: number; height: number } = { width: 768, height: 1024 },
): Promise<string> {
  const uploaded = await Promise.all([
    uploadGradioFile(QWEN_TURBO_HOST, '/gradio_api/upload', '/gradio_api/file=', personBlob, 'person.jpg'),
    ...garmentBlobs.map((blob, i) =>
      uploadGradioFile(QWEN_TURBO_HOST, '/gradio_api/upload', '/gradio_api/file=', blob, `garment_${i + 1}.jpg`),
    ),
  ]);

  const { width: outW, height: outH } = computeAspectPreservingSize(
    targetSize.width,
    targetSize.height,
  );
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
  steps: number = 4,
  timeoutMs: number = 48000,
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
  timeoutMs: number = 45000,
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
      data: [personFile, prompt, '', garmentFile, 0, true, 1, 4, true, 72, 768, false, false],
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

async function callKwaiKolorsHost(
  personBlob: Blob,
  garmentBlob: Blob,
  timeoutMs: number = 45000,
): Promise<string> {
  const [personFile, garmentFile] = await Promise.all([
    uploadGradioFile(KWAI_KOLORS_HOST, '/upload', '/file=', personBlob, 'person.jpg'),
    uploadGradioFile(KWAI_KOLORS_HOST, '/upload', '/file=', garmentBlob, 'garment.jpg'),
  ]);

  const sessionHash = Math.random().toString(36).slice(2, 12);
  const joinRes = await fetch(`${KWAI_KOLORS_HOST}/queue/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: [personFile, garmentFile, 0, true],
      fn_index: 2,
      session_hash: sessionHash,
    }),
  });

  if (!joinRes.ok) {
    throw new Error(`Kwai Kolors queue failed (${joinRes.status}).`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const streamRes = await fetch(`${KWAI_KOLORS_HOST}/queue/data?session_hash=${sessionHash}`, {
      signal: controller.signal,
    });
    if (!streamRes.body) {
      throw new Error('Kwai Kolors stream unavailable.');
    }

    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        try {
          const msg = JSON.parse(trimmed.slice(5).trim()) as {
            msg?: string;
            log?: string;
            output?: { data?: unknown[] };
          };
          if (msg.log && msg.log.toLowerCase().includes('too many users')) {
            throw new Error('Kwai Kolors queue busy (Too many users)');
          }
          if (msg.msg === 'process_completed') {
            const first = msg.output?.data?.[0] as { url?: string; path?: string } | string | undefined;
            const outUrl =
              typeof first === 'string'
                ? first
                : first?.url || (first?.path ? `${KWAI_KOLORS_HOST}/file=${first.path}` : null);
            if (!outUrl) {
              throw new Error(String(msg.output?.data?.[2] || 'Kwai Kolors queue busy'));
            }
            if (outUrl.startsWith('data:image/')) return outUrl;
            const imgRes = await fetch(outUrl);
            if (!imgRes.ok) throw new Error('Failed downloading Kwai Kolors output.');
            return await blobToDataUrl(await imgRes.blob());
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('Kwai Kolors')) throw err;
        }
      }
    }

    throw new Error('Kwai Kolors stream closed early.');
  } finally {
    controller.abort();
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
  const { maskBlob = null, autoMask = true, steps = 16, timeoutMs = 55000 } = options;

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
  timeoutMs: number = 55000,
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
      data: [personFile, garmentFile, category, 1, 18, 2, -1],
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
  const timer = setTimeout(() => controller.abort(), 70000);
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
    srcToBlobWithSize(personDataUrl, 768),
    srcToBlobWithSize(garmentUrl, 512, true),
  ]);

  let lastError: Error = new Error('All cloud GPU mirrors are busy right now.');

  if (!isClientZeroGpuOnCooldown()) {
    if (category === 'Lower-body') {
      try {
        return await callOotDiffusionHost(personInfo.blob, garmentInfo.blob, 'Lower-body', 55000);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (isZeroGpuQuotaError(lastError.message)) markClientZeroGpuQuotaHit();
      }

      if (!isClientZeroGpuOnCooldown()) {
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
            onProgress?.(`Switching to cloud mirror for ${garmentDesc}...`);
            return await callIdmVtonHost(host, personInfo.blob, garmentInfo.blob, garmentDesc, {
              maskBlob,
              autoMask: false,
              steps: 16,
              timeoutMs: 55000,
            });
          } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));
            if (isZeroGpuQuotaError(lastError.message)) {
              markClientZeroGpuQuotaHit();
              break;
            }
          }
        }
      }
    } else {
      for (let i = 0; i < IDM_VTON_HOSTS.length; i++) {
        const host = IDM_VTON_HOSTS[i];
        try {
          if (i > 0) {
            onProgress?.('Primary ZeroGPU busy — switching to backup HF Space...');
          }
          return await callIdmVtonHost(host, personInfo.blob, garmentInfo.blob, garmentDesc, {
            autoMask: true,
            steps: 16,
            timeoutMs: 55000,
          });
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          if (isZeroGpuQuotaError(lastError.message)) {
            markClientZeroGpuQuotaHit();
            break;
          }
        }
      }

      if (!isClientZeroGpuOnCooldown()) {
        try {
          onProgress?.('Switching to HuggingFace OOTDiffusion GPU...');
          return await callOotDiffusionHost(personInfo.blob, garmentInfo.blob, category, 55000);
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
          if (isZeroGpuQuotaError(lastError.message)) markClientZeroGpuQuotaHit();
        }
      }
    }
  }

  // Try non-ZeroGPU Kwai-Kolors before falling back to server relay
  if (category === 'Upper-body' || category === 'Dress') {
    try {
      onProgress?.('Mencoba cloud bebas-kuota (Kwai-Kolors)...');
      return await callKwaiKolorsHost(personInfo.blob, garmentInfo.blob, 38000);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  try {
    onProgress?.('Dialihkan ke Server Cloud Relay...');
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
  // Keep person aspect & clarity (~960px long edge) while compacting garments to 512px
  const [personInfo, ...garmentInfos] = await Promise.all([
    srcToBlobWithSize(personDataUrl, 960),
    ...garmentUrls.map((u) => srcToBlobWithSize(u, 512, true)),
  ]);
  const garmentBlobs = garmentInfos.map((g) => g.blob);
  const outDims = computeAspectPreservingSize(personInfo.width, personInfo.height);

  let lastError: Error = new Error('Qwen-Image-Edit ZeroGPU queue busy.');

  if (!isClientZeroGpuOnCooldown()) {
    const attempts: Array<{ label: string; run: () => Promise<string> }> = [];
    if (garmentBlobs.length > 0) {
      attempts.push({
        label: `${stageLabel} (Qwen Rapid-AIO 1-Pass)...`,
        run: () => callQwenAet256Host(personInfo.blob, garmentBlobs, prompt, steps, 48000),
      });
      attempts.push({
        label: `${stageLabel} (Qwen 2511 Turbo Mirror)...`,
        run: () =>
          callQwenTurboLightningHost(
            personInfo.blob,
            garmentBlobs,
            prompt,
            steps,
            48000,
            outDims,
          ),
      });
      if (garmentBlobs.length === 1) {
        attempts.push({
          label: `${stageLabel} (Qwen Identity-Lock Mirror)...`,
          run: () => callQwenKulkasEditHost(personInfo.blob, garmentBlobs[0], prompt, 45000),
        });
      }
      attempts.push({
        label: `${stageLabel} (Qwen Studio Mirror)...`,
        run: () => callQwenFastLorasHost(personInfo.blob, garmentBlobs, prompt, steps, 48000),
      });
    } else {
      attempts.push({
        label: `${stageLabel} (Qwen 2511 Turbo)...`,
        run: () =>
          callQwenTurboLightningHost(
            personInfo.blob,
            [],
            prompt,
            steps,
            48000,
            outDims,
          ),
      });
      attempts.push({
        label: `${stageLabel} (Qwen Studio Mirror)...`,
        run: () => callQwenFastLorasHost(personInfo.blob, [], prompt, steps, 48000),
      });
    }

    for (const attempt of attempts) {
      try {
        onProgress?.(attempt.label);
        return await attempt.run();
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (isZeroGpuQuotaError(lastError.message)) {
          // Immediately break out of client-IP ZeroGPU mirrors and route to Server Relay IP
          markClientZeroGpuQuotaHit();
          break;
        }
      }
    }
  } else {
    lastError = new Error('You have exceeded your ZeroGPU quota on this device IP.');
  }

  try {
    onProgress?.(`${stageLabel} (Server Cloud Relay)...`);
    const [personB64, ...garmentB64s] = await Promise.all([
      blobToDataUrl(personInfo.blob),
      ...garmentBlobs.map((b) => blobToDataUrl(b)),
    ]);
    return await callServerHfRelay({
      mode: 'qwen-full',
      personDataUrl: personB64,
      garmentDataUrls: garmentB64s,
      prompt,
      targetWidth: outDims.width,
      targetHeight: outDims.height,
    });
  } catch {
    throw lastError;
  }
}

export async function renderHfGenerativeTryOn(
  profile: BodyProfile,
  items: WardrobeItem[],
  onProgress?: (stage: string) => void,
): Promise<HfGenerativeResult> {
  // Unified 1-Pass 4-Step Qwen Economy Pipeline: merges all chosen slots (incl. hijab/headwear)
  // into a single 4-step GPU call (~4-5x lower ZeroGPU quota consumption than the old 2-stage flow).
  const { photoItems, prompt } = buildQwenOutfitPrompt(items);
  const summaryLabel = items.map((i) => i.name).slice(0, 3).join(', ');

  let qwenFailure: Error | null = null;
  if (photoItems.length > 0) {
    try {
      const generatedUrl = await runQwenMirrors(
        profile.photoDataUrl,
        photoItems.map((i) => i.imageUrl!),
        prompt,
        4,
        `Memadukan ${summaryLabel}`,
        onProgress,
      );
      return { imageUrl: generatedUrl, notice: null };
    } catch (err) {
      qwenFailure = err instanceof Error ? err : new Error(String(err));
    }
  }

  // If ZeroGPU quota is exhausted on BOTH client IP & relay, try non-ZeroGPU Kwai-Kolors once,
  // otherwise immediately exit cleanly into unlimited Local Neural AI without waiting 60s on blocked mirrors.
  const primaryGarment =
    items.find((i) => i.locker === 'outerwear' || (i.locker === 'modest' && i.isOnePiece)) ??
    items.find((i) => i.locker === 'tops') ??
    items.find((i) => i.locker === 'bottoms') ??
    null;

  if (qwenFailure && isZeroGpuQuotaError(qwenFailure.message)) {
    if (primaryGarment?.imageUrl && primaryGarment.locker !== 'bottoms') {
      try {
        onProgress?.('Kuota ZeroGPU habis — mencoba cloud bebas-kuota (Kwai-Kolors)...');
        const [pInfo, gInfo] = await Promise.all([
          srcToBlobWithSize(profile.photoDataUrl, 768),
          srcToBlobWithSize(primaryGarment.imageUrl, 512, true),
        ]);
        const kolorsUrl = await callKwaiKolorsHost(pInfo.blob, gInfo.blob, 36000);
        return {
          imageUrl: kolorsUrl,
          notice: `Hasil dirender lewat server bebas-kuota Kwai-Kolors (${primaryGarment.name}).`,
        };
      } catch {
        // Fall cleanly to unlimited Local Neural AI
      }
    }
    throw new Error(formatFriendlyHfError(qwenFailure.message));
  }

  // Fallback for non-quota Qwen errors: VTON node (Upper -> Bottom) + non-ZeroGPU mirror
  const topItem = items.find((i) => i.locker === 'tops') ?? null;
  const outerItem =
    items.find((i) => i.locker === 'outerwear' || (i.locker === 'modest' && i.isOnePiece)) ?? null;
  const bottomItem = outerItem?.isOnePiece ? null : items.find((i) => i.locker === 'bottoms') ?? null;

  const firstTarget = topItem ?? outerItem ?? bottomItem;
  if (!firstTarget?.imageUrl) {
    throw new Error(formatFriendlyHfError(qwenFailure?.message || ''));
  }

  const category =
    firstTarget.locker === 'bottoms'
      ? 'Lower-body'
      : firstTarget.isOnePiece
        ? 'Dress'
        : 'Upper-body';

  onProgress?.(`VTON Mirror: Memadukan ${firstTarget.name}...`);
  const fallbackUrl = await runHfTryOnStepWithMirrors(
    profile.photoDataUrl,
    firstTarget.imageUrl,
    category,
    `${firstTarget.colorPalette} ${firstTarget.subCategory} ${firstTarget.name}`,
    onProgress,
  );

  return {
    imageUrl: fallbackUrl,
    notice: null,
  };
}

/**
 * Optional 1-tap cloud AI pose + studio harmonizer using Qwen AnyPose against Alya's demo photo.
 * Keeps Image 1's face, skin tone, and outfit while matching Alya's upright full-body pose and studio.
 */
export async function harmonizeAvatarPoseWithCloudAi(
  personDataUrl: string,
  referencePoseUrl: string = '/src/assets/images/demo_avatar_model_1795864702523.jpg',
  onProgress?: (stage: string) => void,
): Promise<string> {
  onProgress?.('Menyiapkan foto avatar & referensi pose Alya...');
  const [personInfo, refInfo] = await Promise.all([
    srcToBlobWithSize(personDataUrl, 960),
    srcToBlobWithSize(referencePoseUrl, 768),
  ]);

  const prompt = [
    'Studio full-body lookbook edit preserving the exact person in Image 1.',
    'Keep Image 1 exact facial identity, expression, skin tone, hair or hijab, complete outfit (shirt, jacket, bottoms, shoes), and natural body build unchanged.',
    'Transfer ONLY the clean upright front-facing standing pose (arms relaxed naturally by the sides), wide full head-to-toe 3:4 framing, soft gallery studio lighting, seamless warm cream paper wall, and light oak studio floor from Image 2.',
    'DO NOT copy Image 2 clothing or face — strictly keep Image 1 person and clothes, with zero cropping and NO black bars.',
  ].join(' ');

  let lastErr: Error = new Error('Pose AI Cloud sedang sibuk.');
  if (!isClientZeroGpuOnCooldown()) {
    try {
      onProgress?.('Menyamakan pose berdiri & studio via Qwen AnyPose...');
      return await callQwenAet256Host(personInfo.blob, [refInfo.blob], prompt, 4, 52000, 'AnyPose');
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (isZeroGpuQuotaError(lastErr.message)) {
        markClientZeroGpuQuotaHit();
      }
    }
  } else {
    lastErr = new Error('You have exceeded your ZeroGPU quota on this device IP.');
  }

  try {
    onProgress?.('Mengalihkan Pose AI ke Server Cloud Relay...');
    const [personB64, refB64] = await Promise.all([
      blobToDataUrl(personInfo.blob),
      blobToDataUrl(refInfo.blob),
    ]);
    return await callServerHfRelay({
      mode: 'qwen-full',
      personDataUrl: personB64,
      garmentDataUrls: [refB64],
      prompt,
      loraAdapter: 'AnyPose',
      targetWidth: 720,
      targetHeight: 960,
    });
  } catch {
    if (isZeroGpuQuotaError(lastErr.message)) {
      throw new Error(
        'Kuota Pose AI Cloud sedang habis — foto Avatar tetap rapi memakai Standar Studio Lokal (Alya).',
      );
    }
    throw new Error(
      `Pose AI Cloud belum merespons (${unwrapJsonErrorString(lastErr.message) || 'antrean penuh'}) — memakai Standar Studio Lokal (Alya).`,
    );
  }
}
