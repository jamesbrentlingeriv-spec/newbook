import { CONFIG } from '../config.js';
import { fetchWithTimeout } from '../utils/html.js';
import { mergeBooks, normalizeBook } from '../utils/normalize.js';

/**
 * Parses Internet Archive advancedsearch JSON into normalized book entries.
 */
export function parseArchiveOrgJson(data) {
  const docs = data?.response?.docs || [];
  return docs
    .filter(d => d.title && d.identifier)
    .map(d => {
      const creator = Array.isArray(d.creator) ? d.creator[0] : d.creator || 'Unknown Author';
      const subject = Array.isArray(d.subject) ? d.subject : d.subject ? [d.subject] : [];
      const description = Array.isArray(d.description) ? d.description.join(' ') : d.description || '';

      return normalizeBook({
        source: 'archiveOrg',
        title: d.title,
        author: creator,
        description,
        coverUrl: `https://archive.org/services/img/${d.identifier}`,
        year: d.year ? parseInt(String(d.year).slice(0, 4), 10) : null,
        readCount: typeof d.downloads === 'number' ? d.downloads : null,
        tags: subject.slice(0, 10),
        url: `https://archive.org/details/${d.identifier}`
      });
    });
}

/**
 * Surfs Internet Archive text collections for classic/archival erotica and romance.
 */
export async function surfArchiveOrg({ queries = [], author = '' }) {
  const tasks = queries.slice(0, 1).map(q => {
    const terms = [q, author].filter(Boolean).join(' ');
    const lucene = `mediatype:texts AND (${terms.split(/\s+/).filter(Boolean).slice(0, 6).join(' AND ')})`;
    const params = new URLSearchParams({
      q: lucene,
      output: 'json',
      rows: '12',
      sort: 'downloads desc'
    });
    ['identifier', 'title', 'creator', 'subject', 'description', 'year', 'downloads'].forEach(f =>
      params.append('fl[]', f)
    );
    const url = `https://archive.org/advancedsearch.php?${params.toString()}`;
    return fetchWithTimeout(url, {}, CONFIG.requestTimeoutMs)
      .then(r => (r.ok ? r.json() : {}))
      .then(parseArchiveOrgJson)
      .catch(() => []);
  });

  const batches = await Promise.all(tasks);
  return mergeBooks(batches.flat());
}
