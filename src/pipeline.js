import { AVAILABLE_SOURCES, CONFIG, GENRES, POPULAR_TAGS } from './config.js';
import { surfAllSites } from './scrapers/index.js';
import { curateRecommendations, generateSearchStrategy } from './ai/openrouter.js';

/**
 * Returns static metadata for the VelvetShelf UI.
 */
export function getMetaPayload() {
  return {
    genres: GENRES,
    popularTags: POPULAR_TAGS,
    availableSources: AVAILABLE_SOURCES,
    hasServerKey: Boolean(CONFIG.openRouterApiKey),
    defaultModel: CONFIG.defaultOpenRouterModel
  };
}

/**
 * Normalizes recommendation request fields from JSON body.
 */
export function parseCriteria(body = {}) {
  const toList = val =>
    Array.isArray(val)
      ? val.map(String).map(s => s.trim()).filter(Boolean)
      : typeof val === 'string'
        ? val.split(',').map(s => s.trim()).filter(Boolean)
        : [];

  return {
    query: typeof body.query === 'string' ? body.query.trim() : '',
    author: typeof body.author === 'string' ? body.author.trim() : '',
    genre: typeof body.genre === 'string' ? body.genre.trim() : '',
    tags: toList(body.tags),
    excludeTags: toList(body.excludeTags),
    spiceLevel: typeof body.spiceLevel === 'string' ? body.spiceLevel.trim() : 'any',
    sources: Array.isArray(body.sources) && body.sources.length ? body.sources : undefined
  };
}

/**
 * Resolves OpenRouter API key and free model selection from request or server env.
 */
export function resolveAiSettings(body = {}) {
  const userKey = typeof body.openRouterApiKey === 'string' ? body.openRouterApiKey.trim() : '';
  const model = typeof body.model === 'string' ? body.model.trim() : CONFIG.defaultOpenRouterModel;
  return {
    apiKey: userKey || CONFIG.openRouterApiKey || '',
    model: model || 'openrouter/free'
  };
}

/**
 * Executes the full pipeline: AI query planning -> live multi-site surfing -> AI curation.
 */
export async function runRecommendationPipeline(body, emit = () => {}) {
  const criteria = parseCriteria(body);
  const aiOpts = resolveAiSettings(body);

  let aiPlan = null;
  if (aiOpts.apiKey) {
    emit('status', {
      stage: 'planning',
      message: 'Asking OpenRouter free AI to plan search queries & genre shelves...'
    });
    aiPlan = await generateSearchStrategy(criteria, aiOpts);
  }

  emit('status', {
    stage: 'surfing',
    message: 'Surfing selected book websites in parallel...'
  });

  const { books, sourceStats, searchPlan } = await surfAllSites(criteria, aiPlan, progress => {
    emit('site', progress);
  });

  emit('status', {
    stage: 'curating',
    message: aiOpts.apiKey
      ? `Curating ${books.length} discovered books with OpenRouter (${aiOpts.model})...`
      : `Scoring ${books.length} discovered books across sources...`
  });

  const curated = await curateRecommendations(books, criteria, aiOpts);

  return {
    ...curated,
    totalFound: books.length,
    sourceStats,
    searchPlan
  };
}
