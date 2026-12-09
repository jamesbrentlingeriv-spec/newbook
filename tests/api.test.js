import test from 'node:test';
import assert from 'node:assert/strict';
import { GET as getMeta } from '../api/meta.js';
import { POST as postRecommendStream } from '../api/recommend/stream.js';

test('Vercel api/meta GET handler returns genres, tags, and sources', async () => {
  const res = await getMeta();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.genres) && body.genres.length > 0);
  assert.ok(Array.isArray(body.popularTags) && body.popularTags.length > 0);
  assert.ok(Array.isArray(body.availableSources) && body.availableSources.length > 0);
});

test('Vercel api/recommend/stream POST handler returns SSE stream headers and events', async () => {
  const req = new Request('http://localhost/api/recommend/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'erotica',
      sources: ['openLibrary']
    })
  });

  const res = await postRecommendStream(req);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);

  const text = await res.text();
  assert.ok(text.includes('event: status'));
  assert.ok(text.includes('event: result'));
});
