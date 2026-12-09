import { CONFIG } from '../config.js';
import { decodeHtml, fetchWithTimeout, stripHtml } from '../utils/html.js';
import { normalizeBook, mergeBooks } from '../utils/normalize.js';

const BASE_URL = 'https://www.goodreads.com';

/**
 * Parses Goodreads /search?q=... HTML into normalized book items.
 */
export function parseGoodreadsSearchHtml(html) {
  if (!html) return [];
  const rows = [...html.matchAll(/<tr[^>]*itemtype="http:\/\/schema\.org\/Book"[^>]*>([\s\S]*?)<\/tr>/g)];
  const results = [];

  for (const [, row] of rows) {
    const titleMatch = row.match(/class="bookTitle"[^>]*href="([^"]+)"[\s\S]*?<span[^>]*>([^<]+)<\/span>/);
    if (!titleMatch) continue;

    const rawPath = decodeHtml(titleMatch[1]).split('?')[0];
    const url = rawPath.startsWith('http') ? rawPath : `${BASE_URL}${rawPath}`;
    const title = decodeHtml(titleMatch[2]).trim();

    const authorMatch = row.match(/class="authorName"[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/);
    const author = authorMatch ? decodeHtml(authorMatch[1]).trim() : 'Unknown Author';

    const imgMatch = row.match(/<img[^>]*class="bookCover"[^>]*src="([^"]+)"/);
    const coverUrl = imgMatch ? decodeHtml(imgMatch[1]) : '';

    const ratingMatch = row.match(/(\d\.\d{1,2})\s+avg rating\s*(?:&mdash;|—|-)\s*([\d,]+)\s+rating/);
    const rating = ratingMatch ? parseFloat(ratingMatch[1]) : null;
    const ratingCount = ratingMatch ? parseInt(ratingMatch[2].replace(/,/g, ''), 10) : 0;

    const yearMatch = row.match(/published\s+(\d{4})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;

    results.push(
      normalizeBook({
        source: 'goodreads',
        title,
        author,
        url,
        coverUrl,
        rating,
        ratingCount,
        year,
        tags: ['goodreads']
      })
    );
  }

  return results;
}

/**
 * Parses Goodreads /shelf/show/<slug> HTML into normalized book items.
 */
export function parseGoodreadsShelfHtml(html, shelfSlug = '') {
  if (!html) return [];
  const items = [...html.matchAll(/<div class="elementList"[^>]*>([\s\S]*?)<\/div>\s*<div class="clear"/g)];
  const results = [];

  for (const [, block] of items) {
    const titleMatch = block.match(/class="bookTitle"[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/);
    if (!titleMatch) continue;

    const rawPath = decodeHtml(titleMatch[1]).split('?')[0];
    const url = rawPath.startsWith('http') ? rawPath : `${BASE_URL}${rawPath}`;
    const title = decodeHtml(titleMatch[2]).trim();

    const authorMatch = block.match(/class="authorName"[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/);
    const author = authorMatch ? decodeHtml(authorMatch[1]).trim() : 'Unknown Author';

    const imgMatch = block.match(/<img[^>]*src="([^"]+)"/);
    const coverUrl = imgMatch ? decodeHtml(imgMatch[1]) : '';

    const ratingMatch = block.match(/avg rating\s+(\d\.\d{1,2})\s*(?:&mdash;|—|-)\s*([\d,]+)\s+rating/);
    const rating = ratingMatch ? parseFloat(ratingMatch[1]) : null;
    const ratingCount = ratingMatch ? parseInt(ratingMatch[2].replace(/,/g, ''), 10) : 0;

    const yearMatch = block.match(/published\s+(\d{4})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;

    const shelfTags = shelfSlug ? [shelfSlug] : [];
    const emMatches = [...block.matchAll(/<em>([^<]+)<\/em>/g)].map(m => decodeHtml(m[1]));

    results.push(
      normalizeBook({
        source: 'goodreads',
        title,
        author,
        url,
        coverUrl,
        rating,
        ratingCount,
        year,
        tags: [...shelfTags, ...emMatches]
      })
    );
  }

  return results;
}

/**
 * Extracts synopsis, genre tags, and high-res cover from a Goodreads book page's __NEXT_DATA__.
 */
export function parseGoodreadsBookDetailHtml(html) {
  if (!html) return null;
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;

  try {
    const json = JSON.parse(match[1]);
    const apollo = json?.props?.pageProps?.apolloState || {};
    const bookKey = Object.keys(apollo).find(k => k.startsWith('Book:'));
    if (!bookKey) return null;

    const book = apollo[bookKey];
    const workRef = book.work?.__ref;
    const work = workRef ? apollo[workRef] : null;
    const stats = work?.stats;

    const description =
      stripHtml(book['description({"stripped":true})'] || book.description || '') || '';
    const genres = (book.bookGenres || [])
      .map(g => g?.genre?.name)
      .filter(Boolean);

    return {
      description: description.slice(0, 1200),
      tags: genres,
      coverUrl: book.imageUrl || '',
      rating: typeof stats?.averageRating === 'number' ? Math.round(stats.averageRating * 100) / 100 : null,
      ratingCount: typeof stats?.ratingsCount === 'number' ? stats.ratingsCount : 0
    };
  } catch {
    return null;
  }
}

async function fetchGoodreadsBookDetails(url) {
  try {
    const res = await fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs);
    if (!res.ok) return null;
    const html = await res.text();
    return parseGoodreadsBookDetailHtml(html);
  } catch {
    return null;
  }
}

/**
 * Surfs Goodreads search and genre/tag shelves, then enriches top candidates with synopses and genres.
 */
export async function surfGoodreads({ queries = [], shelfSlugs = [], enrichTop = 8 }) {
  const tasks = [];

  for (const q of queries.slice(0, 3)) {
    const url = `${BASE_URL}/search?q=${encodeURIComponent(q)}`;
    tasks.push(
      fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs)
        .then(r => (r.ok ? r.text() : ''))
        .then(parseGoodreadsSearchHtml)
        .catch(() => [])
    );
  }

  for (const slug of shelfSlugs.slice(0, 2)) {
    const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const url = `${BASE_URL}/shelf/show/${encodeURIComponent(cleanSlug)}`;
    tasks.push(
      fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs)
        .then(r => (r.ok ? r.text() : ''))
        .then(html => parseGoodreadsShelfHtml(html, cleanSlug))
        .catch(() => [])
    );
  }

  const batches = await Promise.all(tasks);
  const merged = mergeBooks(batches.flat());

  // Enrich top results that don't yet have a synopsis or high-res cover
  const toEnrich = merged
    .filter(b => b.urls.goodreads && (!b.description || b.tags.length < 3))
    .slice(0, enrichTop);

  await Promise.all(
    toEnrich.map(async book => {
      const detail = await fetchGoodreadsBookDetails(book.urls.goodreads);
      if (!detail) return;
      if (detail.description) book.description = detail.description;
      if (detail.coverUrl) book.coverUrl = detail.coverUrl;
      if (detail.tags?.length) {
        const mergedTags = new Set([...book.tags, ...detail.tags.map(t => t.toLowerCase())]);
        book.tags = Array.from(mergedTags).slice(0, 14);
      }
      if (detail.rating && !book.rating) book.rating = detail.rating;
      if (detail.ratingCount && !book.ratingCount) book.ratingCount = detail.ratingCount;
    })
  );

  return merged;
}
