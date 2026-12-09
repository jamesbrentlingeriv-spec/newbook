import { CONFIG } from '../config.js';
import { fetchWithTimeout } from '../utils/html.js';
import { mergeBooks, normalizeBook } from '../utils/normalize.js';

/**
 * Parses Wattpad v3 story search JSON into normalized book records.
 */
export function parseWattpadJson(data) {
  const stories = data?.stories || [];
  return stories
    .filter(s => s.title)
    .map(s => {
      // Derive an approximate 5-star proxy only when voteCount/readCount are rich; keep rating null so readers see real reads/votes
      return normalizeBook({
        source: 'wattpad',
        title: s.title,
        author: s.user?.fullname || s.user?.name || 'Wattpad Author',
        description: s.description || '',
        coverUrl: s.cover || '',
        rating: null,
        ratingCount: s.voteCount || 0,
        readCount: s.readCount || 0,
        year: s.createDate ? parseInt(String(s.createDate).slice(0, 4), 10) : null,
        tags: s.tags || [],
        mature: Boolean(s.mature),
        url: s.url || ''
      });
    });
}

/**
 * Surfs Wattpad's catalog (including mature stories) for query/tags.
 */
export async function surfWattpad({ queries = [] }) {
  const tasks = queries.slice(0, 2).map(q => {
    const url = `https://www.wattpad.com/api/v3/stories?query=${encodeURIComponent(q)}&limit=16&mature=1`;
    return fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs)
      .then(r => (r.ok ? r.json() : { stories: [] }))
      .then(parseWattpadJson)
      .catch(() => []);
  });

  const batches = await Promise.all(tasks);
  return mergeBooks(batches.flat());
}
