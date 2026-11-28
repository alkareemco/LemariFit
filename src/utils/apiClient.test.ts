import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractJsonFromModelText,
  IMAGE_SYNTHESIS_MODELS,
  isModelUnavailableError,
  parseJsonSafely,
  postGeminiWithModelFallback,
  TEXT_MULTIMODAL_MODELS,
} from './apiClient';

test('parseJsonSafely detects HTML SPA fallback instead of throwing Unexpected token <', async () => {
  const htmlResponse = new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });
  const result = await parseJsonSafely(htmlResponse);
  assert.equal(result.isHtmlFallback, true);
  assert.equal(result.data, null);
});

test('parseJsonSafely parses valid JSON payloads and error JSON cleanly', async () => {
  const okResponse = new Response(JSON.stringify({ matchScore: 92 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const okResult = await parseJsonSafely<{ matchScore: number }>(okResponse);
  assert.equal(okResult.isHtmlFallback, false);
  assert.equal(okResult.data?.matchScore, 92);

  const errResponse = new Response(JSON.stringify({ error: 'Quota exceeded' }), {
    status: 429,
    headers: { 'Content-Type': 'application/json' },
  });
  const errResult = await parseJsonSafely(errResponse);
  assert.equal(errResult.isHtmlFallback, false);
  assert.equal(errResult.errorMessage, 'Quota exceeded');
});

test('direct REST model lists exclude retired gemini-2.5-flash models', () => {
  assert.ok(!TEXT_MULTIMODAL_MODELS.some((m) => m.includes('2.5')));
  assert.ok(!IMAGE_SYNTHESIS_MODELS.some((m) => m.includes('2.5')));
  assert.equal(TEXT_MULTIMODAL_MODELS[0], 'gemini-3.8-flash');
});

test('postGeminiWithModelFallback falls back when first model is unavailable and forwards x-goog-api-key', async () => {
  const seenUrls: string[] = [];
  const seenKeys: string[] = [];

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    seenUrls.push(url);
    const headers = init?.headers as Record<string, string>;
    seenKeys.push(headers['x-goog-api-key']);

    if (seenUrls.length === 1) {
      return new Response(
        JSON.stringify({
          error: {
            message: 'This model models/gemini-3.8-flash is not found for API version v1beta.',
          },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '```json\n{"matchScore":94}\n```' }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const payload = await postGeminiWithModelFallback(
    'AQ.Ab8TestKey',
    ['gemini-3.8-flash', 'gemini-4-hydrogen'],
    { contents: [] },
    mockFetch,
  );

  assert.equal(seenUrls.length, 2);
  assert.ok(seenUrls[0].includes('models/gemini-3.8-flash:generateContent'));
  assert.ok(seenUrls[1].includes('models/gemini-4-hydrogen:generateContent'));
  assert.deepEqual(seenKeys, ['AQ.Ab8TestKey', 'AQ.Ab8TestKey']);

  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const parsed = extractJsonFromModelText<{ matchScore: number }>(text);
  assert.equal(parsed.matchScore, 94);
  assert.equal(isModelUnavailableError(404, 'not found'), true);
  assert.equal(isModelUnavailableError(429, 'RESOURCE_EXHAUSTED'), false);
});
