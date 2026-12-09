import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeHtml, stripHtml } from '../src/utils/html.js';
import { makeDedupeKey, mergeBooks, normalizeBook } from '../src/utils/normalize.js';
import { estimateSpiceLevel, rankBooksDeterministic } from '../src/utils/ranker.js';
import { ensureFreeModelId, extractJsonFromText } from '../src/ai/openrouter.js';

test('decodeHtml and stripHtml clean entities and tags', () => {
  assert.equal(decodeHtml('Sweet &amp; Spicy &#39;Romance&#39;'), "Sweet & Spicy 'Romance'");
  assert.equal(stripHtml('<p>First line.<br/>Second &mdash; line.</p>'), 'First line. Second — line.');
});

test('makeDedupeKey strips series tags and punctuation', () => {
  const k1 = makeDedupeKey('Haunting Adeline (Cat and Mouse, #1)', 'H.D. Carlton');
  const k2 = makeDedupeKey('Haunting Adeline', 'H.D. Carlton');
  assert.equal(k1, k2);
});

test('mergeBooks combines sources, URLs, tags, and picks richest metadata', () => {
  const gr = normalizeBook({
    source: 'goodreads',
    title: 'Neon Gods (Dark Olympus, #1)',
    author: 'Katee Robert',
    coverUrl: 'https://example.com/_SX50_.jpg',
    rating: 3.9,
    ratingCount: 150000,
    tags: ['erotica', 'mythology'],
    url: 'https://www.goodreads.com/book/show/1'
  });

  const apple = normalizeBook({
    source: 'appleBooks',
    title: 'Neon Gods',
    author: 'Katee Robert',
    description: 'A deliciously steamy modern Hades and Persephone retelling full of tension and desire.',
    coverUrl: 'https://example.com/400x400bb.jpg',
    rating: 4.5,
    ratingCount: 200,
    price: '$5.99',
    tags: ['Erotic Romance'],
    url: 'https://books.apple.com/us/book/1'
  });

  const merged = mergeBooks([gr, apple]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].sources, ['goodreads', 'appleBooks']);
  assert.equal(merged[0].coverUrl, 'https://example.com/400x400bb.jpg');
  assert.equal(merged[0].price, '$5.99');
  assert.equal(merged[0].rating, 3.9);
  assert.ok(merged[0].tags.includes('erotic romance'));
  assert.ok(merged[0].urls.goodreads && merged[0].urls.appleBooks);
});

test('rankBooksDeterministic respects excludeTags and scores trope/author matches higher', () => {
  const books = [
    normalizeBook({
      source: 'goodreads',
      title: 'Velvet Shadows',
      author: 'Sierra Simone',
      description: 'An explicit BDSM enemies to lovers erotic romance.',
      tags: ['enemies-to-lovers', 'bdsm', 'erotica'],
      rating: 4.4,
      ratingCount: 5000
    }),
    normalizeBook({
      source: 'appleBooks',
      title: 'Cheating Hearts',
      author: 'Other Author',
      description: 'A tale involving cheating and betrayal.',
      tags: ['contemporary'],
      rating: 3.5,
      ratingCount: 10
    })
  ];

  const ranked = rankBooksDeterministic(books, {
    query: 'enemies to lovers',
    author: 'Sierra Simone',
    tags: ['bdsm'],
    excludeTags: ['cheating'],
    spiceLevel: 'scorching'
  });

  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].title, 'Velvet Shadows');
  assert.ok(estimateSpiceLevel(ranked[0]) >= 4);
});

test('OpenRouter helpers enforce free models and extract fenced JSON', () => {
  assert.equal(ensureFreeModelId('openai/gpt-4o'), 'openrouter/free');
  assert.equal(ensureFreeModelId('google/gemma-4-31b-it:free'), 'google/gemma-4-31b-it:free');

  const parsed = extractJsonFromText('Here is your result:\n```json\n{"picks":[{"index":0}]}\n```');
  assert.deepEqual(parsed, { picks: [{ index: 0 }] });
});
