import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { AVAILABLE_SOURCES, CONFIG, GENRES, POPULAR_TAGS, ROOT_DIR } from './config.js';
import { surfAllSites } from './scrapers/index.js';
import { curateRecommendations, generateSearchStrategy, getFreeModels } from './ai/openrouter.js';

const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function parseCriteria(body = {}) {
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

function resolveAiSettings(body = {}) {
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
async function runRecommendationPipeline(body, emit = () => {}) {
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

function serveStaticFile(reqPath, res) {
  const safePath = path.normalize(reqPath === '/' ? '/index.html' : reqPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  fs.createReadStream(fullPath).pipe(res);
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'GET' && reqUrl.pathname === '/api/meta') {
      return sendJson(res, 200, {
        genres: GENRES,
        popularTags: POPULAR_TAGS,
        availableSources: AVAILABLE_SOURCES,
        hasServerKey: Boolean(CONFIG.openRouterApiKey),
        defaultModel: CONFIG.defaultOpenRouterModel
      });
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/models') {
      const models = await getFreeModels();
      return sendJson(res, 200, { models });
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/recommend') {
      try {
        const body = await readJsonBody(req);
        const result = await runRecommendationPipeline(body);
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 400, { error: err?.message || 'Recommendation failed' });
      }
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/recommend/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive'
      });

      const sendSse = (event, data) => {
        if (res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        const body = await readJsonBody(req);
        const result = await runRecommendationPipeline(body, sendSse);
        sendSse('result', result);
      } catch (err) {
        sendSse('error', { message: err?.message || 'Recommendation failed' });
      } finally {
        if (!res.writableEnded) res.end();
      }
      return;
    }

    if (req.method === 'GET') {
      return serveStaticFile(reqUrl.pathname, res);
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const server = createAppServer();
  server.listen(CONFIG.port, () => {
    console.log(`VelvetShelf listening on http://localhost:${CONFIG.port}`);
  });
}
