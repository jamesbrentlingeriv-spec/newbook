import { CONFIG } from '../config.js';
import { fetchWithTimeout } from '../utils/html.js';
import { rankBooksDeterministic } from '../utils/ranker.js';

const FALLBACK_FREE_MODELS = [
  { id: 'openrouter/free', name: 'Free Models Router (Auto)', context_length: 200000 },
  { id: 'google/gemma-4-31b-it:free', name: 'Google: Gemma 4 31B (free)', context_length: 262144 },
  { id: 'google/gemma-4-26b-a4b-it:free', name: 'Google: Gemma 4 26B A4B (free)', context_length: 262144 },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'NVIDIA: Nemotron 3 Ultra (free)', context_length: 1000000 },
  { id: 'nvidia/nemotron-3.5-lightning:free', name: 'NVIDIA: Nemotron 3.5 Lightning (free)', context_length: 1000000 },
  { id: 'meta/muse-ember-1.1:free', name: 'Meta: Muse Ember 1.1 (free)', context_length: 1048576 }
];

let cachedFreeModels = null;
let cachedAt = 0;
const CACHE_TTL_MS = 15 * 60 * 1000;

/**
 * Ensures only zero-cost OpenRouter models (:free or openrouter/free) are used.
 */
export function ensureFreeModelId(modelId) {
  if (!modelId || typeof modelId !== 'string') return 'openrouter/free';
  const trimmed = modelId.trim();
  if (trimmed === 'openrouter/free' || trimmed.endsWith(':free')) return trimmed;
  return 'openrouter/free';
}

/**
 * Fetches live zero-cost models from OpenRouter API, with 15-minute in-memory caching.
 */
export async function getFreeModels() {
  if (cachedFreeModels && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedFreeModels;
  }

  try {
    const res = await fetchWithTimeout(`${CONFIG.openRouterBaseUrl}/models`, {}, CONFIG.requestTimeoutMs);
    if (!res.ok) return FALLBACK_FREE_MODELS;
    const json = await res.json();
    const list = (json.data || [])
      .filter(m => m.id === 'openrouter/free' || m.id.endsWith(':free'))
      .map(m => ({
        id: m.id,
        name: m.name || m.id,
        context_length: m.context_length || 0
      }))
      .sort((a, b) => {
        if (a.id === 'openrouter/free') return -1;
        if (b.id === 'openrouter/free') return 1;
        return a.name.localeCompare(b.name);
      });

    if (list.length > 0) {
      cachedFreeModels = list;
      cachedAt = Date.now();
      return list;
    }
  } catch {
    // Fall back to known free models list
  }

  return FALLBACK_FREE_MODELS;
}

/**
 * Extracts a JSON object from an LLM response that may contain markdown code fences.
 */
export function extractJsonFromText(text) {
  if (!text || typeof text !== 'string') return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text.trim();

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Calls OpenRouter chat completions using free-tier models with automatic fallback.
 */
async function callOpenRouterChat({ apiKey, model, messages, temperature = 0.4, maxTokens = 1400 }) {
  const primary = ensureFreeModelId(model || CONFIG.defaultOpenRouterModel);
  const candidates = Array.from(
    new Set([primary, 'openrouter/free', 'google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-lightning:free'])
  );

  let lastError = null;
  for (const modelId of candidates) {
    try {
      const res = await fetchWithTimeout(
        `${CONFIG.openRouterBaseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.VERCEL_URL
              ? `https://${process.env.VERCEL_URL}`
              : 'http://localhost:3000',
            'X-Title': 'VelvetShelf Erotica Book Recommender'
          },
          body: JSON.stringify({
            model: modelId,
            messages,
            temperature,
            max_tokens: maxTokens
          })
        },
        CONFIG.aiTimeoutMs
      );

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        lastError = new Error(`OpenRouter (${modelId}) HTTP ${res.status}: ${errBody.slice(0, 180)}`);
        if (res.status === 401 || res.status === 403) {
          throw lastError;
        }
        continue;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        lastError = new Error(`Empty response from ${modelId}`);
        continue;
      }

      return { content, modelUsed: data.model || modelId };
    } catch (err) {
      lastError = err;
      if (err?.message?.includes('HTTP 401') || err?.message?.includes('HTTP 403')) {
        throw err;
      }
    }
  }

  throw lastError || new Error('All OpenRouter free models failed');
}

/**
 * Stage 1: Uses OpenRouter free AI to translate user search preferences into optimal
 * website search queries and Goodreads/OpenLibrary shelf slugs.
 */
export async function generateSearchStrategy(criteria, { apiKey, model }) {
  if (!apiKey) return null;

  const prompt = [
    `User request for adult romance / erotica books:`,
    `- Search query / vibe: ${criteria.query || '(none)'}`,
    `- Author: ${criteria.author || '(any)'}`,
    `- Genre: ${criteria.genre || '(any)'}`,
    `- Desired tags/tropes: ${(criteria.tags || []).join(', ') || '(none)'}`,
    `- Excluded tags/topics: ${(criteria.excludeTags || []).join(', ') || '(none)'}`,
    `- Spice level: ${criteria.spiceLevel || 'any'}`,
    ``,
    `Return ONLY valid JSON with:`,
    `{`,
    `  "searchQueries": ["2 to 3 concise book search queries for Goodreads/Apple Books/Wattpad"],`,
    `  "shelfSlugs": ["1 to 2 hyphenated Goodreads shelf slugs, e.g. dark-romance, enemies-to-lovers, erotica"]`,
    `}`
  ].join('\n');

  try {
    const { content, modelUsed } = await callOpenRouterChat({
      apiKey,
      model,
      temperature: 0.3,
      maxTokens: 350,
      messages: [
        {
          role: 'system',
          content:
            'You are a romance and adult fiction discovery strategist. Output strictly valid JSON with no prose.'
        },
        { role: 'user', content: prompt }
      ]
    });
    const parsed = extractJsonFromText(content);
    if (!parsed) return null;
    return {
      searchQueries: Array.isArray(parsed.searchQueries) ? parsed.searchQueries.slice(0, 3) : [],
      shelfSlugs: Array.isArray(parsed.shelfSlugs) ? parsed.shelfSlugs.slice(0, 2) : [],
      modelUsed
    };
  } catch {
    return null;
  }
}

/**
 * Stage 2: Uses OpenRouter free AI to curate, rank, and explain the best live-surfed books.
 * Grounded strictly on the candidate list so zero books or URLs are hallucinated.
 */
export async function curateRecommendations(books, criteria, { apiKey, model }) {
  const preRanked = rankBooksDeterministic(books, criteria);
  const candidates = preRanked.slice(0, 24);

  if (!apiKey || candidates.length === 0) {
    return {
      recommendations: preRanked.slice(0, 18),
      aiUsed: false,
      modelUsed: null,
      curatorNote: apiKey
        ? 'No matching books were returned from the selected websites to curate.'
        : 'Showing smart multi-site ranked matches. Add a free OpenRouter API key in Settings to unlock AI trope curation and personalized match notes.',
      suggestedFollowUps: []
    };
  }

  const catalog = candidates.map((b, index) => ({
    index,
    title: b.title,
    author: b.author,
    sources: b.sources,
    rating: b.rating,
    ratingCount: b.ratingCount,
    year: b.year,
    tags: b.tags.slice(0, 8),
    synopsis: (b.description || '').slice(0, 320)
  }));

  const userMessage = [
    `USER PREFERENCES:`,
    `- Query / Vibe: ${criteria.query || '(open exploration)'}`,
    `- Author: ${criteria.author || '(any)'}`,
    `- Genre: ${criteria.genre || '(any)'}`,
    `- Tropes / Tags: ${(criteria.tags || []).join(', ') || '(none)'}`,
    `- Exclude: ${(criteria.excludeTags || []).join(', ') || '(none)'}`,
    `- Desired Spice Level: ${criteria.spiceLevel || 'any'}`,
    ``,
    `LIVE-SURFED BOOK CANDIDATES (JSON):`,
    JSON.stringify(catalog),
    ``,
    `Select up to 12 best-matching adult romance / erotica books ONLY from the candidate indices above.`,
    `Do NOT invent books or indices. Respect excluded tags strictly.`,
    `Return ONLY valid JSON matching:`,
    `{`,
    `  "curatorNote": "1-2 sentence overview of the picks and websites surfaced",`,
    `  "suggestedFollowUps": ["3 concise follow-up search ideas"],`,
    `  "picks": [`,
    `    {`,
    `      "index": 0,`,
    `      "matchScore": 95,`,
    `      "spiceLevel": 4,`,
    `      "whyItFits": "2 engaging sentences explaining why this fits the user's query, author vibe, or tropes.",`,
    `      "tropeHighlights": ["tag1", "tag2", "tag3"],`,
    `      "contentNotes": "brief tasteful note on major themes/kinks if evident, or empty string"`,
    `    }`,
    `  ]`,
    `}`
  ].join('\n');

  try {
    const { content, modelUsed } = await callOpenRouterChat({
      apiKey,
      model,
      temperature: 0.45,
      maxTokens: 1800,
      messages: [
        {
          role: 'system',
          content:
            'You are VelvetShelf, a knowledgeable, tasteful adult romance and erotica book sommelier. You recommend ONLY from the provided live-surfed book catalog indices and output strictly valid JSON.'
        },
        { role: 'user', content: userMessage }
      ]
    });

    const parsed = extractJsonFromText(content);
    if (!parsed || !Array.isArray(parsed.picks) || parsed.picks.length === 0) {
      throw new Error('AI response could not be parsed as recommendation JSON');
    }

    const usedIndices = new Set();
    const curated = [];

    for (const pick of parsed.picks) {
      const idx = Number(pick.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= candidates.length || usedIndices.has(idx)) {
        continue;
      }
      usedIndices.add(idx);
      const base = candidates[idx];
      curated.push({
        ...base,
        matchScore: Math.max(40, Math.min(99, Number(pick.matchScore) || base.matchScore)),
        spiceLevel: Math.max(1, Math.min(5, Number(pick.spiceLevel) || base.spiceLevel)),
        whyItFits: typeof pick.whyItFits === 'string' && pick.whyItFits.trim()
          ? pick.whyItFits.trim()
          : base.whyItFits,
        tropeHighlights: Array.isArray(pick.tropeHighlights) && pick.tropeHighlights.length
          ? pick.tropeHighlights.slice(0, 5)
          : base.tropeHighlights,
        contentNotes: typeof pick.contentNotes === 'string' ? pick.contentNotes.trim() : '',
        aiCurated: true
      });
    }

    // Append remaining pre-ranked books below AI picks so users can browse the full surfed pool
    for (let i = 0; i < preRanked.length && curated.length < 24; i++) {
      const candidate = preRanked[i];
      if (!curated.some(c => c.id === candidate.id)) {
        curated.push({ ...candidate, aiCurated: false });
      }
    }

    return {
      recommendations: curated,
      aiUsed: true,
      modelUsed,
      curatorNote: typeof parsed.curatorNote === 'string' ? parsed.curatorNote.trim() : '',
      suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
        ? parsed.suggestedFollowUps.slice(0, 3)
        : []
    };
  } catch (err) {
    return {
      recommendations: preRanked.slice(0, 18),
      aiUsed: false,
      modelUsed: null,
      aiError: err?.message || 'OpenRouter free AI unavailable',
      curatorNote:
        'OpenRouter AI hit a temporary error or rate limit, so results are ranked using multi-site trope & rating matching.',
      suggestedFollowUps: []
    };
  }
}
