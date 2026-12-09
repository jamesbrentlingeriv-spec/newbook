import { CONFIG } from '../config.js';
import { fetchWithTimeout } from '../utils/html.js';
import { mergeBooks, normalizeBook } from '../utils/normalize.js';

/**
 * Parses Open Library search.json response into normalized book records.
 */
export function parseOpenLibrarySearchJson(data) {
  const docs = data?.docs || [];
  return docs
    .filter(d => d.title)
    .map(d => {
      const firstSentence = Array.isArray(d.first_sentence)
        ? d.first_sentence[0]
        : typeof d.first_sentence === 'string'
          ? d.first_sentence
          : '';
      const subjects = Array.isArray(d.subject) ? d.subject.slice(0, 10) : [];
      const coverUrl = d.cover_i
        ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`
        : '';

      return normalizeBook({
        source: 'openLibrary',
        title: d.title,
        author: Array.isArray(d.author_name) ? d.author_name[0] : 'Unknown Author',
        description: firstSentence || (subjects.length ? `Subjects: ${subjects.slice(0, 6).join(', ')}.` : ''),
        coverUrl,
        rating: typeof d.ratings_average === 'number' ? d.ratings_average : null,
        ratingCount: typeof d.ratings_count === 'number' ? d.ratings_count : 0,
        year: d.first_publish_year || null,
        tags: subjects,
        url: d.key ? `https://openlibrary.org${d.key}` : ''
      });
    });
}

/**
 * Parses Open Library /subjects/<slug>.json response into normalized book records.
 */
export function parseOpenLibrarySubjectJson(data, subjectSlug = '') {
  const works = data?.works || [];
  return works
    .filter(w => w.title)
    .map(w => ({
      ...normalizeBook({
        source: 'openLibrary',
        title: w.title,
        author: w.authors?.[0]?.name || 'Unknown Author',
        description: w.subject?.length ? `Topics: ${w.subject.slice(0, 8).join(', ')}.` : '',
        coverUrl: w.cover_id ? `https://covers.openlibrary.org/b/id/${w.cover_id}-L.jpg` : '',
        year: w.first_publish_year || null,
        tags: [subjectSlug, ...(w.subject || []).slice(0, 8)],
        url: w.key ? `https://openlibrary.org${w.key}` : ''
      })
    }));
}

/**
 * Surfs Open Library by search query, author, and subject tags.
 */
export async function surfOpenLibrary({ queries = [], author = '', subjectSlugs = [] }) {
  const tasks = [];

  for (const q of queries.slice(0, 2)) {
    const params = new URLSearchParams({
      q,
      limit: '16',
      fields: 'key,title,author_name,subject,first_publish_year,cover_i,ratings_average,ratings_count,first_sentence'
    });
    if (author) params.set('author', author);
    const url = `https://openlibrary.org/search.json?${params.toString()}`;
    tasks.push(
      fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs)
        .then(r => (r.ok ? r.json() : { docs: [] }))
        .then(parseOpenLibrarySearchJson)
        .catch(() => [])
    );
  }

  for (const slug of subjectSlugs.slice(0, 1)) {
    const clean = slug.toLowerCase().replace(/-/g, '_').replace(/[^a-z0-9_]+/g, '');
    if (!clean) continue;
    const url = `https://openlibrary.org/subjects/${encodeURIComponent(clean)}.json?limit=12`;
    tasks.push(
      fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs)
        .then(r => (r.ok ? r.json() : { works: [] }))
        .then(data => parseOpenLibrarySubjectJson(data, clean))
        .catch(() => [])
    );
  }

  const batches = await Promise.all(tasks);
  return mergeBooks(batches.flat());
}
