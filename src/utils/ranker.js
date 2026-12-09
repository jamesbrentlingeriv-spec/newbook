const SPICE_KEYWORDS_HIGH = [
  'erotica',
  'erotic romance',
  'bdsm',
  'explicit',
  'smut',
  'filthy',
  'steamy',
  'kink',
  'taboo',
  'reverse harem',
  'dark romance',
  'spicy',
  'dominant',
  'submission',
  'menage'
];

const SPICE_KEYWORDS_MED = [
  'romance',
  'sensual',
  'passion',
  'desire',
  'seduction',
  'paranormal romance',
  'contemporary romance',
  'historical romance',
  'tension',
  'heat'
];

/**
 * Estimates a 1-5 spice flame rating from tags, genres, and synopsis keywords.
 */
export function estimateSpiceLevel(book) {
  const haystack = `${book.title} ${book.description} ${(book.tags || []).join(' ')}`.toLowerCase();
  let hits = 0;
  for (const kw of SPICE_KEYWORDS_HIGH) {
    if (haystack.includes(kw)) hits += 1;
  }
  if (hits >= 3) return 5;
  if (hits === 2) return 4;
  if (hits === 1 || book.mature) return 3;

  for (const kw of SPICE_KEYWORDS_MED) {
    if (haystack.includes(kw)) return 2;
  }
  return 2;
}

/**
 * Filters out books matching any user-excluded keywords/tags and scores remaining
 * candidates deterministically. Serves both as pre-AI shortlister and no-key fallback.
 */
export function rankBooksDeterministic(books, criteria) {
  const {
    query = '',
    author = '',
    genre = '',
    tags = [],
    excludeTags = [],
    spiceLevel = 'any'
  } = criteria;

  const queryTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 2);
  const authorNeedle = author.toLowerCase().trim();
  const genreTokens = genre.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const tagList = tags.map(t => t.toLowerCase().trim()).filter(Boolean);
  const excludeList = excludeTags.map(t => t.toLowerCase().trim()).filter(Boolean);

  const scored = [];
  for (const book of books) {
    const haystack = `${book.title} ${book.author} ${book.description} ${(book.tags || []).join(' ')}`.toLowerCase();

    if (excludeList.some(ex => haystack.includes(ex))) {
      continue;
    }

    let score = 20;
    const matchedTropes = [];

    if (authorNeedle && book.author.toLowerCase().includes(authorNeedle)) {
      score += 35;
    }

    for (const token of queryTokens) {
      if (book.title.toLowerCase().includes(token)) score += 10;
      else if (haystack.includes(token)) score += 5;
    }

    for (const gt of genreTokens) {
      if (haystack.includes(gt)) score += 6;
    }

    for (const tag of tagList) {
      const normalized = tag.replace(/-/g, ' ');
      if (haystack.includes(tag) || haystack.includes(normalized)) {
        score += 12;
        matchedTropes.push(tag);
      }
    }

    const spice = estimateSpiceLevel(book);
    if (spiceLevel === 'scorching' && spice >= 4) score += 12;
    else if (spiceLevel === 'steamy' && spice >= 3) score += 10;
    else if (spiceLevel === 'warm' && spice <= 3) score += 8;

    // Reward metadata richness and community validation
    if (book.description && book.description.length > 80) score += 8;
    if (book.coverUrl) score += 4;
    if (book.sources.length > 1) score += 6;
    if (book.rating && book.rating >= 3.8) score += Math.round((book.rating - 3.5) * 8);
    if (book.ratingCount > 500) score += 5;

    const matchScore = Math.max(35, Math.min(98, score));
    const whyParts = [];
    if (authorNeedle && book.author.toLowerCase().includes(authorNeedle)) {
      whyParts.push(`Matches author "${book.author}"`);
    }
    if (matchedTropes.length > 0) {
      whyParts.push(`Hits requested tropes (${matchedTropes.slice(0, 3).join(', ')})`);
    }
    if (book.rating) {
      whyParts.push(`Rated ${book.rating}/5${book.ratingCount ? ` across ${book.ratingCount.toLocaleString()} readers` : ''}`);
    }
    if (whyParts.length === 0) {
      whyParts.push(`Discovered across ${book.sources.join(' & ')} matching your search vibe`);
    }

    scored.push({
      ...book,
      spiceLevel: spice,
      matchScore,
      tropeHighlights: matchedTropes.length ? matchedTropes : book.tags.slice(0, 4),
      whyItFits: `${whyParts.join('. ')}.`,
      contentNotes: ''
    });
  }

  return scored.sort((a, b) => b.matchScore - a.matchScore || (b.ratingCount || 0) - (a.ratingCount || 0));
}
