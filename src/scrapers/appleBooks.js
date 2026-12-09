import { CONFIG } from '../config.js';
import { fetchWithTimeout } from '../utils/html.js';
import { mergeBooks, normalizeBook } from '../utils/normalize.js';

/**
 * Parses Apple Books / iTunes Search API JSON into normalized book entries.
 */
export function parseAppleBooksJson(data) {
  const items = data?.results || [];
  return items
    .filter(item => item.trackName)
    .map(item => {
      const coverUrl = item.artworkUrl100
        ? item.artworkUrl100.replace(/100x100bb/i, '400x400bb')
        : item.artworkUrl60 || '';
      const year = item.releaseDate ? parseInt(String(item.releaseDate).slice(0, 4), 10) : null;

      return normalizeBook({
        source: 'appleBooks',
        title: item.trackName,
        author: item.artistName || 'Unknown Author',
        description: item.description || '',
        coverUrl,
        rating: typeof item.averageUserRating === 'number' ? item.averageUserRating : null,
        ratingCount: typeof item.userRatingCount === 'number' ? item.userRatingCount : 0,
        year,
        price: item.formattedPrice || null,
        tags: item.genres || [],
        url: item.trackViewUrl || ''
      });
    });
}

/**
 * Surfs Apple Books ebook store for matching titles, authors, genres, and tropes.
 */
export async function surfAppleBooks({ queries = [] }) {
  const tasks = queries.slice(0, 3).map(q => {
    const url = `https://itunes.apple.com/search?media=ebook&entity=ebook&limit=20&term=${encodeURIComponent(q)}`;
    return fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs)
      .then(r => (r.ok ? r.json() : { results: [] }))
      .then(parseAppleBooksJson)
      .catch(() => []);
  });

  const batches = await Promise.all(tasks);
  return mergeBooks(batches.flat());
}
