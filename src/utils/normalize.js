import { stripHtml } from './html.js';

/**
 * Produces a canonical key for deduplicating books across different websites.
 * Strips trailing series annotations like "(Cat and Mouse, #1)" before normalizing.
 */
export function makeDedupeKey(title, author) {
  const cleanTitle = (title || '')
    .toLowerCase()
    .replace(/\([^)]*#\d+[^)]*\)/g, '')
    .replace(/\([^)]*book\s*\d+[^)]*\)/gi, '')
    .replace(/:\s*a\s+.*romance.*$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const cleanAuthor = (author || '')
    .toLowerCase()
    .split(',')[0]
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  return `${cleanTitle}::${cleanAuthor}`;
}

/**
 * Cleans and deduplicates an array of genre/trope tags.
 */
export function normalizeTags(tags = []) {
  const seen = new Set();
  const out = [];
  for (const raw of tags) {
    if (!raw || typeof raw !== 'string') continue;
    const tag = raw.trim().replace(/^#+/, '').toLowerCase();
    if (!tag || tag.length > 36) continue;
    if (tag === 'books' || tag === 'fiction' || tag === 'general' || tag === 'accessible_book') continue;
    if (!seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out.slice(0, 14);
}

/**
 * Normalizes a raw book entry from any scraper into a unified VelvetShelf book record.
 */
export function normalizeBook(raw) {
  const title = stripHtml(raw.title || '').slice(0, 180) || 'Untitled';
  const author = stripHtml(raw.author || '') || 'Unknown Author';
  const description = stripHtml(raw.description || '').slice(0, 1200);
  const rating = typeof raw.rating === 'number' && !Number.isNaN(raw.rating)
    ? Math.round(raw.rating * 100) / 100
    : null;
  const ratingCount = typeof raw.ratingCount === 'number' && !Number.isNaN(raw.ratingCount)
    ? raw.ratingCount
    : 0;

  return {
    id: makeDedupeKey(title, author) || `${raw.source}:${title}`,
    title,
    author,
    description,
    coverUrl: raw.coverUrl || '',
    rating,
    ratingCount,
    year: raw.year || null,
    price: raw.price || null,
    readCount: raw.readCount || null,
    tags: normalizeTags(raw.tags || []),
    sources: [raw.source],
    urls: raw.url ? { [raw.source]: raw.url } : {},
    mature: Boolean(raw.mature)
  };
}

/**
 * Merges duplicate books discovered across multiple websites, preserving the richest
 * cover, synopsis, rating, tags, and all source links.
 */
export function mergeBooks(books) {
  const map = new Map();

  for (const item of books) {
    const book = item.sources ? item : normalizeBook(item);
    const key = book.id;
    const existing = map.get(key);

    if (!existing) {
      map.set(key, book);
      continue;
    }

    for (const src of book.sources) {
      if (!existing.sources.includes(src)) existing.sources.push(src);
    }
    Object.assign(existing.urls, book.urls);

    if ((book.description?.length || 0) > (existing.description?.length || 0)) {
      existing.description = book.description;
    }
    if (!existing.coverUrl || existing.coverUrl.includes('_SX50_') || existing.coverUrl.includes('_SY75_')) {
      if (book.coverUrl) existing.coverUrl = book.coverUrl;
    }
    if ((book.ratingCount || 0) > (existing.ratingCount || 0) && book.rating) {
      existing.rating = book.rating;
      existing.ratingCount = book.ratingCount;
    } else if (!existing.rating && book.rating) {
      existing.rating = book.rating;
      existing.ratingCount = book.ratingCount;
    }
    if (!existing.year && book.year) existing.year = book.year;
    if (!existing.price && book.price) existing.price = book.price;
    if (!existing.readCount && book.readCount) existing.readCount = book.readCount;
    existing.mature = existing.mature || book.mature;
    existing.tags = normalizeTags([...existing.tags, ...book.tags]);
  }

  return Array.from(map.values());
}
