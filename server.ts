import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(input?: string): { mimeType: string; data: string } | null {
  if (!input) return null;
  const match = input.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  if (input.startsWith('/src/assets/images/')) {
    const fileName = path.basename(input);
    const candidates = [
      path.join(__dirname, 'src', 'assets', 'images', fileName),
      path.join(__dirname, 'dist', 'src', 'assets', 'images', fileName),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const buffer = fs.readFileSync(candidate);
        return { mimeType: 'image/jpeg', data: buffer.toString('base64') };
      }
    }
  }
  return null;
}

function isTransientServerError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('try again later')
  );
}

async function generateWithTextFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
) {
  const models = ['gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'] as const;
  let lastErr: unknown;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const maxAttempts = i === 0 ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await Promise.race([
          ai.models.generateContent({ ...params, model }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('503 model timed out')), 12000),
          ),
        ]);
      } catch (err) {
        lastErr = err;
        if (!isTransientServerError(err)) {
          throw err;
        }
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
      }
    }
  }
  throw lastErr;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API quota reached. Try again shortly or upgrade to a billing-enabled API key.',
    };
  }
  if (isTransientServerError(err)) {
    return {
      status: 503,
      message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.',
    };
  }
  return {
    status: 500,
    message: rawMessage || 'Unexpected Gemini API error.',
  };
}

async function startServer() {
  const app = express();
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', async (_req, res) => {
    let leffa: unknown = null;
    try {
      const r = await fetch(`${(process.env.VTON_PROXY_URL || 'http://127.0.0.1:7861').replace(/\/+$/, '')}/health`);
      leffa = await r.json();
    } catch {
      leffa = { ok: false };
    }
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiClient()),
      generativeVton: 'leffa-open-source',
      defaultTryOnMode: 'hf-diffusion',
      leffa,
    });
  });

  app.post('/api/gemini/scan', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: string;
        mimeType?: string;
      };

      if (!imageBase64) {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets, or tag manually below.',
        });
        return;
      }

      const response = await generateWithTextFallback(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'image/jpeg',
                data: imageBase64,
              },
            },
            {
              text: [
                'Analyze this single fashion item or accessory photographed by the user for a virtual wardrobe app.',
                'Focus ONLY on the garment/item itself and ignore any bedsheet, floor, hanger, wall, or room background.',
                'Classify it into one main_category: "tops", "outerwear", "bottoms", "modest", "footwear", or "accessories".',
                'Pick the closest sub_category (e.g., Oversized Boxy Tee, Baby Tee, Gorpcore Outdoor Shell, Zip-Up Hoodie, Baggy Cargo Pants, Wide-Leg Denim, Pashmina Hijab, Square / Segi Empat Hijab, Bergo / Instant Hijab, Gamis / Abaya, Baseball Cap / Beanie, Retro Runners, Y2K / Bayonetta Sunglasses, Crossbody / Sling Bag).',
                'Also return a concise item_name, accurate color_palette, exact dominant garment CSS color_hex (ignoring background), exact visible pattern_material, 2-3 aesthetic_vibe tags (from Y2K, Gorpcore, Coquette, Blokecore, Clean Girl, Streetwear, Old Money, Skena, Acubi, Dark Academia), and warmth_level ("light", "medium", or "warm").',
              ].join(' '),
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              item_name: { type: Type.STRING },
              main_category: { type: Type.STRING },
              sub_category: { type: Type.STRING },
              color_palette: { type: Type.STRING },
              color_hex: { type: Type.STRING },
              pattern_material: { type: Type.STRING },
              aesthetic_vibe: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              warmth_level: { type: Type.STRING },
            },
            required: [
              'item_name',
              'main_category',
              'sub_category',
              'color_palette',
              'color_hex',
              'pattern_material',
              'aesthetic_vibe',
              'warmth_level',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/gemini/tryon', async (req, res) => {
    try {
      const { profile, items, skipAiImage } = req.body as {
        profile?: {
          name: string;
          skinUndertone: string;
          stylePreference: string;
          photoDataUrl: string;
        };
        items?: Array<{
          id: string;
          name: string;
          locker: string;
          subCategory: string;
          colorPalette: string;
          materialPattern: string;
          aesthetics: string[];
        }>;
        skipAiImage?: boolean;
      };

      if (!profile || !items || items.length === 0) {
        res.status(400).json({ error: 'Select a body profile and at least one wardrobe item.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const profilePart = parseDataUrl(profile.photoDataUrl);
      const itemDescriptions = items
        .map(
          (item, i) =>
            `${i + 1}. [${item.locker.toUpperCase()}] ${item.name} (${item.subCategory}) — Color: ${item.colorPalette}, Material: ${item.materialPattern}, Vibes: ${item.aesthetics.join(', ')}`,
        )
        .join('\n');

      const critiqueParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (profilePart) {
        critiqueParts.push({ inlineData: profilePart });
      }

      critiqueParts.push({
        text: [
          `You are a Gen Z / Gen Alpha virtual stylist evaluating an outfit try-on for "${profile.name}".`,
          `Skin undertone: ${profile.skinUndertone}. Style preference: ${profile.stylePreference}.`,
          `Selected pieces:\n${itemDescriptions}`,
          'Evaluate how cohesive the outfit is on a percentage scale (matchScore 0-100, e.g., 74-96 for cohesive outfits, never a 1-10 score), whether the color palette complements their skin undertone (especially if borrowing clothes), and give honest, encouraging, trendy stylist advice mixing crisp Bahasa Indonesia & Gen-Z fashion terms naturally.',
          'Also output a concise visualPrompt describing this exact person wearing all selected pieces naturally in a clean warm studio lookbook photo.',
        ].join('\n\n'),
      });

      const critiqueResponse = await generateWithTextFallback(ai, {
        contents: { parts: critiqueParts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matchScore: { type: Type.INTEGER },
              skinToneHarmony: { type: Type.STRING },
              stylistAdvice: { type: Type.STRING },
              colorNotes: { type: Type.STRING },
              visualPrompt: { type: Type.STRING },
            },
            required: ['matchScore', 'skinToneHarmony', 'stylistAdvice', 'colorNotes', 'visualPrompt'],
          },
        },
      });

      const critique = JSON.parse((critiqueResponse.text ?? '{}').trim()) as {
        matchScore: number;
        skinToneHarmony: string;
        stylistAdvice: string;
        colorNotes: string;
        visualPrompt: string;
      };

      res.json({
        critique: {
          matchScore: Math.max(1, Math.min(100, Number(critique.matchScore) || 85)),
          skinToneHarmony: critique.skinToneHarmony,
          stylistAdvice: critique.stylistAdvice,
          colorNotes: critique.colorNotes,
        },
        generatedImageUrl: null,
        tryOnImageError: null,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Photorealistic open-source Leffa VTON (HF ZeroGPU or local Gradio)
  const vtonProxyBase = (process.env.VTON_PROXY_URL || 'http://127.0.0.1:7861').replace(/\/+$/, '');

  app.get('/api/vton/health', async (_req, res) => {
    try {
      const r = await fetch(`${vtonProxyBase}/health`);
      const data = await r.json();
      res.status(r.ok ? 200 : 503).json(data);
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'VTON proxy offline',
        hint: 'Start: python3 services/vton/server.py',
      });
    }
  });

  app.post('/api/vton/tryon', async (req, res) => {
    try {
      const r = await fetch(`${vtonProxyBase}/tryon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body),
      });
      const data = await r.json();
      if (!r.ok) {
        res.status(r.status).json({ error: data.detail || data.error || 'Leffa try-on failed' });
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'VTON proxy unreachable',
      });
    }
  });

  app.post('/api/vton/tryon/multi', async (req, res) => {
    try {
      const r = await fetch(`${vtonProxyBase}/tryon/multi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body),
      });
      const data = await r.json();
      if (!r.ok) {
        res.status(r.status).json({ error: data.detail || data.error || 'Leffa multi try-on failed' });
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'VTON proxy unreachable',
      });
    }
  });

  app.post('/api/hf/tryon', async (req, res) => {
    try {
      const {
        mode = 'single',
        personDataUrl,
        garmentDataUrl,
        garmentDataUrls = [],
        prompt = '',
        category = 'Upper-body',
        garmentDesc = 'garment',
      } = req.body as {
        mode?: 'single' | 'qwen-full';
        personDataUrl?: string;
        garmentDataUrl?: string;
        garmentDataUrls?: string[];
        prompt?: string;
        category?: 'Upper-body' | 'Lower-body' | 'Dress';
        garmentDesc?: string;
      };

      const pParsed = parseDataUrl(personDataUrl);
      if (!pParsed) {
        res.status(400).json({ error: 'Missing personDataUrl.' });
        return;
      }

      const hfHeaders: Record<string, string> = process.env.HF_TOKEN?.trim()
        ? { Authorization: `Bearer ${process.env.HF_TOKEN.trim()}` }
        : {};

      const uploadFile = async (
        host: string,
        upPath: string,
        filePrefix: string,
        parsedImg: { mimeType: string; data: string },
        filename: string,
      ) => {
        const form = new FormData();
        form.append(
          'files',
          new Blob([Buffer.from(parsedImg.data, 'base64')], { type: parsedImg.mimeType }),
          filename,
        );
        const r = await fetch(`${host}${upPath}`, { method: 'POST', headers: hfHeaders, body: form });
        if (!r.ok) throw new Error(`Upload failed (${r.status})`);
        const arr = (await r.json()) as string[];
        return {
          path: arr[0],
          url: `${host}${filePrefix}${arr[0]}`,
          orig_name: filename,
          meta: { _type: 'gradio.FileData' },
        };
      };

      const fetchImgDataUrl = async (url: string) => {
        if (url.startsWith('data:image/')) return url;
        const imgRes = await fetch(url, { headers: hfHeaders });
        if (!imgRes.ok) throw new Error(`Image fetch failed (${imgRes.status})`);
        const buf = Buffer.from(await imgRes.arrayBuffer());
        const mime = imgRes.headers.get('content-type') || 'image/png';
        return `data:${mime};base64,${buf.toString('base64')}`;
      };

      const extractUrlFromSse = (sseText: string): string | null => {
        let currentEvent = '';
        for (const line of sseText.split(/\r?\n/)) {
          const t = line.trim();
          if (t.startsWith('event:')) {
            currentEvent = t.slice(6).trim().toLowerCase();
          } else if (t.startsWith('data:') && currentEvent === 'complete') {
            try {
              const parsed = JSON.parse(t.slice(5).trim()) as unknown[];
              const first = Array.isArray(parsed[0]) ? parsed[0][0] : parsed[0];
              if (typeof first === 'string' && (first.startsWith('http') || first.startsWith('data:image/'))) {
                return first;
              }
              if (first && typeof first === 'object') {
                const obj = first as { url?: string; image?: string | { url?: string } };
                if (typeof obj.image === 'string') return obj.image;
                return obj.image?.url || obj.url || null;
              }
            } catch {
              return null;
            }
          }
        }
        return null;
      };

      const extractErrorFromSse = (sseText: string): string | null => {
        let currentEvent = '';
        for (const line of sseText.split(/\r?\n/)) {
          const t = line.trim();
          if (t.startsWith('event:')) {
            currentEvent = t.slice(6).trim().toLowerCase();
          } else if (t.startsWith('data:') && currentEvent === 'error') {
            const raw = t.slice(5).trim();
            if (raw.startsWith('{') && raw.endsWith('}')) {
              try {
                const parsed = JSON.parse(raw) as { error?: string; message?: string };
                return parsed.error || parsed.message || raw;
              } catch {
                return raw;
              }
            }
            return raw && raw !== 'null' ? raw : 'ZeroGPU queue busy';
          }
        }
        return null;
      };

      if (mode === 'qwen-full') {
        const garmentParsedList = garmentDataUrls
          .map((u) => parseDataUrl(u))
          .filter((x): x is { mimeType: string; data: string } => Boolean(x));
        if (garmentParsedList.length === 0) {
          res.status(400).json({ error: 'Missing garmentDataUrls for Qwen try-on.' });
          return;
        }

        const qwenCandidates: Array<() => Promise<string>> = [
          async () => {
            const host = 'https://aet256-qwen-image-edit-rapid-aio-loras-experimental.hf.space';
            const files = await Promise.all([
              uploadFile(host, '/gradio_api/upload', '/gradio_api/file=', pParsed, 'person.jpg'),
              ...garmentParsedList.map((g, i) =>
                uploadFile(host, '/gradio_api/upload', '/gradio_api/file=', g, `g_${i + 1}.jpg`),
              ),
            ]);
            const extras = files.slice(2).map((f) => ({ image: f, caption: null }));
            const callRes = await fetch(`${host}/gradio_api/call/infer`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...hfHeaders },
              body: JSON.stringify({
                data: [files[0], files[1], extras, prompt, 'None', 0, true, 1, 6, 0, false, true, false, 32, 0, 'qwen', false, true, 0.35],
              }),
            });
            if (!callRes.ok) throw new Error(`Qwen Rapid AIO failed (${callRes.status})`);
            const { event_id } = (await callRes.json()) as { event_id?: string };
            if (!event_id) throw new Error('Qwen Rapid AIO missing event_id');
            const sse = await fetch(`${host}/gradio_api/call/infer/${event_id}`, {
              headers: hfHeaders,
            }).then((r) => r.text());
            const outUrl = extractUrlFromSse(sse);
            if (!outUrl) throw new Error(extractErrorFromSse(sse) || 'Qwen Rapid AIO returned no image');
            return await fetchImgDataUrl(outUrl);
          },
          async () => {
            const host = 'https://lpx55-qwen-image-edit-2511-turbo-lightning.hf.space';
            const files = await Promise.all([
              uploadFile(host, '/gradio_api/upload', '/gradio_api/file=', pParsed, 'person.jpg'),
              ...garmentParsedList.map((g, i) =>
                uploadFile(host, '/gradio_api/upload', '/gradio_api/file=', g, `g_${i + 1}.jpg`),
              ),
            ]);
            const gallery = files.map((f) => ({ image: f, caption: null }));
            const callRes = await fetch(`${host}/gradio_api/call/infer`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...hfHeaders },
              body: JSON.stringify({ data: [gallery, prompt, 0, true, 1, 6, 1024, 768, false, 1] }),
            });
            if (!callRes.ok) throw new Error(`Qwen Turbo failed (${callRes.status})`);
            const { event_id } = (await callRes.json()) as { event_id?: string };
            if (!event_id) throw new Error('Qwen Turbo missing event_id');
            const sse = await fetch(`${host}/gradio_api/call/infer/${event_id}`, {
              headers: hfHeaders,
            }).then((r) => r.text());
            const outUrl = extractUrlFromSse(sse);
            if (!outUrl) throw new Error(extractErrorFromSse(sse) || 'Qwen Turbo returned no image');
            return await fetchImgDataUrl(outUrl);
          },
          async () => {
            const host = 'https://prithivmlmods-qwen-image-edit-2511-loras-fast.hf.space';
            const allB64 = [personDataUrl!, ...garmentDataUrls].slice(0, 7);
            const callRes = await fetch(`${host}/gradio_api/call/edit_image`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...hfHeaders },
              body: JSON.stringify({
                data: [JSON.stringify(allB64), prompt, 'Studio-DeLight', 0, true, 1, 6],
              }),
            });
            if (!callRes.ok) throw new Error(`Qwen LoRAs Fast failed (${callRes.status})`);
            const { event_id } = (await callRes.json()) as { event_id?: string };
            if (!event_id) throw new Error('Qwen LoRAs Fast missing event_id');
            const sse = await fetch(`${host}/gradio_api/call/edit_image/${event_id}`, {
              headers: hfHeaders,
            }).then((r) => r.text());
            const outUrl = extractUrlFromSse(sse);
            if (!outUrl) throw new Error(extractErrorFromSse(sse) || 'Qwen LoRAs Fast returned no image');
            return await fetchImgDataUrl(outUrl);
          },
        ];

        let qwenErr: unknown;
        for (const runQwen of qwenCandidates) {
          try {
            const imageUrl = await runQwen();
            res.json({ imageUrl });
            return;
          } catch (err) {
            qwenErr = err;
          }
        }
        res.status(503).json({
          error: qwenErr instanceof Error ? qwenErr.message : 'Qwen relay unavailable.',
        });
        return;
      }

      const gParsed = parseDataUrl(garmentDataUrl);
      if (!gParsed) {
        res.status(400).json({ error: 'Missing garmentDataUrl.' });
        return;
      }

      const runIdmMirror = async (host: string) => {
        const [pf, gf] = await Promise.all([
          uploadFile(host, '/upload', '/file=', pParsed, 'person.jpg'),
          uploadFile(host, '/upload', '/file=', gParsed, 'garment.jpg'),
        ]);
        const callRes = await fetch(`${host}/call/tryon`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hfHeaders },
          body: JSON.stringify({
            data: [{ background: pf, layers: [], composite: pf }, gf, garmentDesc, true, false, 18, 42],
          }),
        });
        if (!callRes.ok) throw new Error(`IDM-VTON failed (${callRes.status})`);
        const { event_id } = (await callRes.json()) as { event_id?: string };
        if (!event_id) throw new Error('IDM-VTON missing event_id');
        const sse = await fetch(`${host}/call/tryon/${event_id}`, { headers: hfHeaders }).then((r) =>
          r.text(),
        );
        const outUrl = extractUrlFromSse(sse);
        if (!outUrl) throw new Error(extractErrorFromSse(sse) || 'IDM-VTON returned no image');
        return await fetchImgDataUrl(outUrl);
      };

      const candidates: Array<() => Promise<string>> = [
        async () => {
          const host = 'https://levihsu-ootdiffusion.hf.space';
          const [pf, gf] = await Promise.all([
            uploadFile(host, '/gradio_api/upload', '/gradio_api/file=', pParsed, 'person.jpg'),
            uploadFile(host, '/gradio_api/upload', '/gradio_api/file=', gParsed, 'garment.jpg'),
          ]);
          const callRes = await fetch(`${host}/gradio_api/call/process_dc`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...hfHeaders },
            body: JSON.stringify({ data: [pf, gf, category, 1, 20, 2, -1] }),
          });
          if (!callRes.ok) throw new Error(`OOTDiffusion failed (${callRes.status})`);
          const { event_id } = (await callRes.json()) as { event_id?: string };
          if (!event_id) throw new Error('OOTDiffusion missing event_id');
          const sse = await fetch(`${host}/gradio_api/call/process_dc/${event_id}`, {
            headers: hfHeaders,
          }).then((r) => r.text());
          const outUrl = extractUrlFromSse(sse);
          if (!outUrl) throw new Error(extractErrorFromSse(sse) || 'OOTDiffusion returned no image');
          return await fetchImgDataUrl(outUrl);
        },
        () => runIdmMirror('https://yisol-idm-vton.hf.space'),
        () => runIdmMirror('https://nymbo-virtual-try-on.hf.space'),
      ];

      let lastErr: unknown;
      for (const runCandidate of candidates) {
        try {
          const imageUrl = await runCandidate();
          res.json({ imageUrl });
          return;
        } catch (err) {
          lastErr = err;
        }
      }

      res.status(503).json({
        error: lastErr instanceof Error ? lastErr.message : 'HuggingFace relay unavailable.',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'HF relay error.' });
    }
  });

  if (isProduction) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LemariFit server running at http://localhost:${PORT}`);
  });
}

startServer();
