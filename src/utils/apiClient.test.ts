import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonSafely } from './apiClient';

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
