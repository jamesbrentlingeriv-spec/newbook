import { GENRES } from '../config.js';
import { mergeBooks } from '../utils/normalize.js';
import { surfGoodreads } from './goodreads.js';
import { surfAppleBooks } from './appleBooks.js';
import { surfOpenLibrary } from './openLibrary.js';
import { surfWattpad } from './wattpad.js';
import { surfArchiveOrg } from './archiveOrg.js';

/**
 * Builds targeted search queries and Goodreads/OpenLibrary shelf slugs from user inputs
 * plus optional AI-suggested expansions.
 */
export function buildSearchPlan(criteria, aiPlan = null) {
  const { query = '', author = '', genre = '', tags = [] } = criteria;
  const genreObj = GENRES.find(g => g.id === genre || g.label.toLowerCase() === genre.toLowerCase());
  const genreQuery = genreObj ? genreObj.query : genre || 'erotica romance';
  const topTags = tags.slice(0, 3).map(t => t.replace(/-/g, ' '));

  const queries = new Set();

  if (aiPlan?.searchQueries?.length) {
    for (const q of aiPlan.searchQueries) {
      if (q && typeof q === 'string') queries.add(q.trim());
    }
  }

  const primaryParts = [query, author, ...topTags].filter(Boolean);
  if (primaryParts.length > 0) {
    // Ensure adult romance/erotica context when user didn't already include it
    const combined = primaryParts.join(' ');
    const hasAdultCue = /erotic|smut|spicy|bdsm|romance|kink|nsfw|steamy/i.test(combined);
    queries.add(hasAdultCue ? combined : `${combined} ${genreQuery}`.trim());
  }

  if (author) {
    queries.add(`${author} ${genreQuery}`.trim());
  }

  if (query && !author) {
    queries.add(`${query} ${genreQuery}`.trim());
  }

  if (queries.size === 0) {
    queries.add(`${genreQuery} ${topTags.join(' ')}`.trim() || 'erotic romance');
  }

  const shelfSlugs = new Set();
  if (aiPlan?.shelfSlugs?.length) {
    for (const slug of aiPlan.shelfSlugs) {
      if (slug && typeof slug === 'string') shelfSlugs.add(slug.trim().toLowerCase());
    }
  }
  if (genreObj?.shelf) shelfSlugs.add(genreObj.shelf);
  for (const tag of tags.slice(0, 2)) {
    shelfSlugs.add(tag.toLowerCase().replace(/\s+/g, '-'));
  }
  if (shelfSlugs.size === 0) shelfSlugs.add('erotica');

  return {
    queries: Array.from(queries).slice(0, 3),
    shelfSlugs: Array.from(shelfSlugs).slice(0, 3),
    author
  };
}

/**
 * Surfs all enabled websites in parallel, reports per-site progress, and returns
 * a deduplicated, merged pool of books.
 */
export async function surfAllSites(criteria, aiPlan = null, onProgress = () => {}) {
  const enabledSources = criteria.sources?.length
    ? criteria.sources
    : ['goodreads', 'appleBooks', 'openLibrary', 'wattpad'];

  const plan = buildSearchPlan(criteria, aiPlan);
  const runners = {
    goodreads: () =>
      surfGoodreads({
        queries: plan.queries,
        shelfSlugs: plan.shelfSlugs,
        enrichTop: 8
      }),
    appleBooks: () => surfAppleBooks({ queries: plan.queries }),
    openLibrary: () =>
      surfOpenLibrary({
        queries: plan.queries,
        author: plan.author,
        subjectSlugs: plan.shelfSlugs
      }),
    wattpad: () => surfWattpad({ queries: plan.queries }),
    archiveOrg: () => surfArchiveOrg({ queries: plan.queries, author: plan.author })
  };

  const sourceStats = [];
  const allResults = [];

  await Promise.all(
    enabledSources
      .filter(id => runners[id])
      .map(async id => {
        const startedAt = Date.now();
        onProgress({ type: 'site_start', source: id });
        try {
          const books = await runners[id]();
          const durationMs = Date.now() - startedAt;
          const stat = { source: id, count: books.length, durationMs, status: 'ok' };
          sourceStats.push(stat);
          allResults.push(...books);
          onProgress({ type: 'site_done', ...stat });
        } catch (err) {
          const durationMs = Date.now() - startedAt;
          const stat = {
            source: id,
            count: 0,
            durationMs,
            status: 'error',
            error: err?.message || 'Failed to reach site'
          };
          sourceStats.push(stat);
          onProgress({ type: 'site_done', ...stat });
        }
      })
  );

  const merged = mergeBooks(allResults);
  return { books: merged, sourceStats, searchPlan: plan };
}
