# VelvetShelf — Live Multi-Site Erotica & Romance Book Recommender

VelvetShelf surfs popular book websites in real time based on your search query, author, genre, tropes/tags, excluded warnings, and desired spice level—then uses **OpenRouter's free AI tier** (`openrouter/free` and `:free` models) to plan searches and curate personalized recommendations grounded strictly in live-discovered books.

## Websites Surfed Live
- **Goodreads** — keyword search, genre/trope shelves, ratings, and full `__NEXT_DATA__` synopses & tags
- **Apple Books** — published ebook catalog, descriptions, prices, genres, and reader ratings
- **Open Library** — subject catalogs, metadata, covers, and literary erotica
- **Wattpad** — mature & indie community romance/erotica serials with tags and read/vote counts
- **Internet Archive** — optional archival & classic erotic literature search

## Quick Start

1. **Install nothing** (zero external dependencies; runs natively on Node.js >= 20):
   ```bash
   npm start
   ```
   *(Uses `node --use-system-ca src/server.js` to support system TLS certificates on Windows.)*

2. Open `http://localhost:3000` in your browser.

3. **(Optional) Configure your free OpenRouter API key**:
   - Get a free key at [openrouter.ai/keys](https://openrouter.ai/keys).
   - Either paste it directly in the **OpenRouter Free AI** modal in the web UI (saved in browser `localStorage`), **or** copy `.env.example` to `.env` and set `OPENROUTER_API_KEY=...`.
   - VelvetShelf restricts AI calls to zero-cost models (`openrouter/free` auto-router or `:free` variants). Without an API key, it still surfs all websites and ranks matches deterministically.

## Running Tests

```bash
npm test
```

## Deploying to Vercel

This repository includes [vercel.json](vercel.json) and Web-Standard Serverless Functions in `api/` (`api/meta.js`, `api/models.js`, `api/recommend.js`, `api/recommend/stream.js`) alongside the static frontend in `public/`.

1. Push to GitHub and import the repository in Vercel (or run `vercel --prod`).
2. *(Optional)* Add `OPENROUTER_API_KEY` in Vercel Project Settings -> Environment Variables (users can also enter their own free key in the browser UI).

