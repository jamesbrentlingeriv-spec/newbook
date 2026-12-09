import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Loads key=value pairs from .env in project root without overwriting existing env vars.
 */
export function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnv();

export const CONFIG = {
  port: Number(process.env.PORT) || 3000,
  openRouterApiKey: process.env.OPENROUTER_API_KEY || '',
  defaultOpenRouterModel: process.env.OPENROUTER_MODEL || 'openrouter/free',
  openRouterBaseUrl: 'https://openrouter.ai/api/v1',
  requestTimeoutMs: 12000,
  aiTimeoutMs: 25000
};

export const GENRES = [
  { id: 'erotica', label: 'Erotica', shelf: 'erotica', query: 'erotica' },
  { id: 'erotic-romance', label: 'Erotic Romance', shelf: 'erotic-romance', query: 'erotic romance' },
  { id: 'dark-romance', label: 'Dark Romance', shelf: 'dark-romance', query: 'dark romance' },
  { id: 'contemporary', label: 'Contemporary Steamy', shelf: 'contemporary-romance', query: 'steamy contemporary romance' },
  { id: 'bdsm', label: 'BDSM & Kink', shelf: 'bdsm', query: 'bdsm romance erotica' },
  { id: 'paranormal', label: 'Paranormal & Monster', shelf: 'monster-romance', query: 'paranormal monster romance erotica' },
  { id: 'romantasy', label: 'Romantasy & Fae', shelf: 'fantasy-romance', query: 'spicy fantasy romance' },
  { id: 'historical', label: 'Historical & Regency', shelf: 'historical-romance', query: 'steamy historical romance' },
  { id: 'reverse-harem', label: 'Reverse Harem / Why Choose', shelf: 'reverse-harem', query: 'reverse harem romance' },
  { id: 'sapphic', label: 'Sapphic / WLW', shelf: 'lesbian-romance', query: 'sapphic erotic romance' },
  { id: 'mm-romance', label: 'MM / Queer Erotica', shelf: 'm-m-romance', query: 'mm erotic romance' },
  { id: 'scifi-alien', label: 'Sci-Fi & Alien', shelf: 'alien-romance', query: 'alien sci-fi romance' }
];

export const POPULAR_TAGS = [
  'enemies-to-lovers',
  'forced-proximity',
  'grumpy-sunshine',
  'age-gap',
  'fake-dating',
  'slow-burn',
  'forbidden',
  'bdsm',
  'praise',
  'reverse-harem',
  'billionaire',
  'mafia',
  'monster',
  'vampire',
  'fae',
  'second-chance',
  'friends-to-lovers',
  'small-town',
  'taboo',
  'alpha',
  'dark-academia',
  'historical'
];

export const AVAILABLE_SOURCES = [
  { id: 'goodreads', label: 'Goodreads', description: 'Search, genre shelves, ratings & synopses' },
  { id: 'appleBooks', label: 'Apple Books', description: 'Published ebook catalog, prices & genres' },
  { id: 'openLibrary', label: 'Open Library', description: 'Subjects, metadata & literary erotica' },
  { id: 'wattpad', label: 'Wattpad', description: 'Indie & mature community romance serials' },
  { id: 'archiveOrg', label: 'Internet Archive', description: 'Classic & archival erotic literature' }
];
