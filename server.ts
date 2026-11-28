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
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  let lastErr: unknown;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent({ ...params, model });
      } catch (err) {
        lastErr = err;
        if (!isTransientServerError(err)) {
          throw err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 600));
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

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, geminiConfigured: Boolean(getGeminiClient()) });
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
                'Analyze this single fashion item or accessory for a Gen Z / Gen Alpha virtual wardrobe app.',
                'Classify it into one main_category: "tops", "outerwear", "bottoms", "modest", "footwear", or "accessories".',
                'Pick the closest sub_category from modern fashion lexicon (e.g., Oversized Boxy Tee, Baby Tee, Gorpcore Outdoor Shell, Zip-Up Hoodie, Baggy Cargo Pants, Wide-Leg Denim, Pashmina Hijab, Gamis / Abaya, Retro Runners, Y2K / Bayonetta Sunglasses, Crossbody / Sling Bag).',
                'Also return a concise item_name, color_palette, a matching CSS hex color_hex, pattern_material, 2-3 aesthetic_vibe tags (from Y2K, Gorpcore, Coquette, Blokecore, Clean Girl, Streetwear, Old Money, Skena, Acubi, Dark Academia), and warmth_level ("light", "medium", or "warm").',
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
      for (const item of items) {
        const imgPart = parseDataUrl((item as { imageUrl?: string }).imageUrl);
        if (imgPart) {
          critiqueParts.push({ inlineData: imgPart });
        }
      }

      critiqueParts.push({
        text: [
          `You are a Gen Z / Gen Alpha virtual stylist evaluating an outfit try-on for "${profile.name}".`,
          `Skin undertone: ${profile.skinUndertone}. Style preference: ${profile.stylePreference}.`,
          `Selected pieces:\n${itemDescriptions}`,
          'Evaluate how cohesive the outfit is, whether the color palette complements their skin undertone (especially if borrowing clothes), and give honest, encouraging, trendy stylist advice mixing crisp Bahasa Indonesia & Gen-Z fashion terms naturally.',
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

      let generatedImageUrl: string | null = null;
      let tryOnImageError: string | null = null;

      if (skipAiImage) {
        tryOnImageError = 'Instant Studio Card selected (AI photo render skipped).';
      } else {
        try {
        const vtoParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
        if (profilePart) {
          vtoParts.push({ inlineData: profilePart });
        }
        for (const item of items) {
          const imgPart = parseDataUrl((item as { imageUrl?: string }).imageUrl);
          if (imgPart) {
            vtoParts.push({ inlineData: imgPart });
          }
        }
        vtoParts.push({
          text: [
            'Edit the full-body reference photo of the person in the first image so they are wearing the exact outfit pieces provided:',
            itemDescriptions,
            `Styling direction: ${critique.visualPrompt || 'Natural layered fit, studio editorial lighting, warm alabaster background.'}`,
            'Preserve the person face, skin tone, proportions, and natural pose faithfully while realistically layering all selected garments and accessories.',
          ].join('\n'),
        });

        const imageResp = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite-image',
          contents: { parts: vtoParts },
          config: {
            imageConfig: {
              aspectRatio: '3:4',
            },
          },
        });

        for (const part of imageResp.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType || 'image/png';
            generatedImageUrl = `data:${mime};base64,${part.inlineData.data}`;
            break;
          }
        }
      } catch (imgErr) {
        const formatted = formatGeminiError(imgErr);
        tryOnImageError = formatted.message;
      }
      }

      res.json({
        critique: {
          matchScore: Math.max(1, Math.min(100, Number(critique.matchScore) || 85)),
          skinToneHarmony: critique.skinToneHarmony,
          stylistAdvice: critique.stylistAdvice,
          colorNotes: critique.colorNotes,
        },
        generatedImageUrl,
        tryOnImageError,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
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
