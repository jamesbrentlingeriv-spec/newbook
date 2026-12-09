const STORAGE_KEYS = {
  apiKey: 'velvetshelf_openrouter_key',
  model: 'velvetshelf_openrouter_model',
  shelf: 'velvetshelf_saved_books'
};

const SOURCE_LABELS = {
  goodreads: 'Goodreads',
  appleBooks: 'Apple Books',
  openLibrary: 'Open Library',
  wattpad: 'Wattpad',
  archiveOrg: 'Internet Archive'
};

const state = {
  meta: null,
  selectedTags: new Set(),
  customTags: [],
  selectedSources: new Set(['goodreads', 'appleBooks', 'openLibrary', 'wattpad']),
  savedShelf: loadSavedShelf(),
  openRouterApiKey: localStorage.getItem(STORAGE_KEYS.apiKey) || '',
  model: localStorage.getItem(STORAGE_KEYS.model) || 'openrouter/free',
  lastResults: []
};

const els = {
  searchForm: document.getElementById('searchForm'),
  queryInput: document.getElementById('queryInput'),
  authorInput: document.getElementById('authorInput'),
  genreSelect: document.getElementById('genreSelect'),
  spiceSelect: document.getElementById('spiceSelect'),
  excludeInput: document.getElementById('excludeInput'),
  customTagInput: document.getElementById('customTagInput'),
  tagsContainer: document.getElementById('tagsContainer'),
  sourcesContainer: document.getElementById('sourcesContainer'),
  searchBtn: document.getElementById('searchBtn'),
  progressPanel: document.getElementById('progressPanel'),
  progressMessage: document.getElementById('progressMessage'),
  siteProgressList: document.getElementById('siteProgressList'),
  curatorBanner: document.getElementById('curatorBanner'),
  curatorBadge: document.getElementById('curatorBadge'),
  curatorStats: document.getElementById('curatorStats'),
  curatorNote: document.getElementById('curatorNote'),
  followUpsRow: document.getElementById('followUpsRow'),
  emptyState: document.getElementById('emptyState'),
  resultsGrid: document.getElementById('resultsGrid'),
  openAiSettingsBtn: document.getElementById('openAiSettingsBtn'),
  aiStatusDot: document.getElementById('aiStatusDot'),
  aiStatusLabel: document.getElementById('aiStatusLabel'),
  settingsModal: document.getElementById('settingsModal'),
  apiKeyInput: document.getElementById('apiKeyInput'),
  serverKeyHint: document.getElementById('serverKeyHint'),
  modelSelect: document.getElementById('modelSelect'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  clearKeyBtn: document.getElementById('clearKeyBtn'),
  openShelfBtn: document.getElementById('openShelfBtn'),
  shelfCountBadge: document.getElementById('shelfCountBadge'),
  shelfDrawer: document.getElementById('shelfDrawer'),
  shelfList: document.getElementById('shelfList'),
  exportMarkdownBtn: document.getElementById('exportMarkdownBtn'),
  clearShelfBtn: document.getElementById('clearShelfBtn')
};

function loadSavedShelf() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.shelf);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistShelf() {
  localStorage.setItem(STORAGE_KEYS.shelf, JSON.stringify(state.savedShelf));
  els.shelfCountBadge.textContent = String(state.savedShelf.length);
}

function updateAiStatusIndicator() {
  const ready = Boolean(state.openRouterApiKey || state.meta?.hasServerKey);
  els.aiStatusDot.classList.toggle('ready', ready);
  els.aiStatusLabel.textContent = ready
    ? `AI: ${state.model.replace(':free', '')}`
    : 'Add Free OpenRouter Key';
}

function renderTags() {
  const allTags = [...(state.meta?.popularTags || []), ...state.customTags];
  els.tagsContainer.innerHTML = '';
  for (const tag of allTags) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tag-pill ${state.selectedTags.has(tag) ? 'active' : ''}`;
    btn.textContent = `#${tag}`;
    btn.addEventListener('click', () => {
      if (state.selectedTags.has(tag)) state.selectedTags.delete(tag);
      else state.selectedTags.add(tag);
      renderTags();
    });
    els.tagsContainer.appendChild(btn);
  }
}

function renderSources() {
  els.sourcesContainer.innerHTML = '';
  for (const src of state.meta?.availableSources || []) {
    const label = document.createElement('label');
    const checked = state.selectedSources.has(src.id);
    label.className = `source-toggle ${checked ? 'checked' : ''}`;
    label.title = src.description;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = checked;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) state.selectedSources.add(src.id);
      else if (state.selectedSources.size > 1) state.selectedSources.delete(src.id);
      else checkbox.checked = true;
      renderSources();
    });

    const span = document.createElement('span');
    span.textContent = src.label;
    label.append(checkbox, span);
    els.sourcesContainer.appendChild(label);
  }
}

async function init() {
  persistShelf();
  const [metaRes, modelsRes] = await Promise.all([
    fetch('/api/meta').then(r => r.json()),
    fetch('/api/models').then(r => r.json()).catch(() => ({ models: [] }))
  ]);

  state.meta = metaRes;
  if (!localStorage.getItem(STORAGE_KEYS.model) && metaRes.defaultModel) {
    state.model = metaRes.defaultModel;
  }

  for (const g of metaRes.genres || []) {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.label;
    els.genreSelect.appendChild(opt);
  }

  if (modelsRes.models?.length) {
    els.modelSelect.innerHTML = '';
    for (const m of modelsRes.models) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = `${m.name} (${m.id})`;
      els.modelSelect.appendChild(opt);
    }
  }
  els.modelSelect.value = state.model;
  els.apiKeyInput.value = state.openRouterApiKey;
  els.serverKeyHint.textContent = metaRes.hasServerKey
    ? 'Server .env OPENROUTER_API_KEY detected (used automatically if left blank here).'
    : 'No server key configured in .env. Paste your free OpenRouter key above to enable AI curation.';

  renderTags();
  renderSources();
  updateAiStatusIndicator();
}

function renderSiteChips(siteMap) {
  els.siteProgressList.innerHTML = '';
  for (const [source, info] of siteMap.entries()) {
    const chip = document.createElement('span');
    const label = SOURCE_LABELS[source] || source;
    if (info.status === 'pending') {
      chip.className = 'site-chip';
      chip.textContent = `${label}: surfing...`;
    } else if (info.status === 'ok') {
      chip.className = 'site-chip done';
      chip.textContent = `${label}: ${info.count} books (${(info.durationMs / 1000).toFixed(1)}s)`;
    } else {
      chip.className = 'site-chip error';
      chip.textContent = `${label}: unavailable`;
    }
    els.siteProgressList.appendChild(chip);
  }
}

function formatFlames(level) {
  const n = Math.max(1, Math.min(5, Number(level) || 2));
  return `${'🔥'.repeat(n)}${'·'.repeat(5 - n)}`;
}

function createBookCard(book) {
  const card = document.createElement('article');
  card.className = 'book-card';

  const coverWrap = document.createElement('div');
  coverWrap.className = 'book-cover-wrap';

  if (book.coverUrl) {
    const img = document.createElement('img');
    img.className = 'book-cover';
    img.src = book.coverUrl;
    img.alt = `${book.title} cover`;
    img.loading = 'lazy';
    img.onerror = () => {
      const fallback = document.createElement('div');
      fallback.className = 'book-cover-fallback';
      fallback.textContent = book.title.slice(0, 48);
      img.replaceWith(fallback);
    };
    coverWrap.appendChild(img);
  } else {
    const fallback = document.createElement('div');
    fallback.className = 'book-cover-fallback';
    fallback.textContent = book.title.slice(0, 48);
    coverWrap.appendChild(fallback);
  }

  const spice = document.createElement('div');
  spice.className = 'spice-meter';
  spice.title = `Estimated spice: ${book.spiceLevel || 3}/5`;
  spice.textContent = formatFlames(book.spiceLevel);
  coverWrap.appendChild(spice);

  const body = document.createElement('div');
  body.className = 'book-body';

  const headerRow = document.createElement('div');
  headerRow.className = 'book-header-row';

  const titleWrap = document.createElement('div');
  const titleEl = document.createElement('h3');
  titleEl.className = 'book-title';
  titleEl.textContent = book.title;
  const authorEl = document.createElement('p');
  authorEl.className = 'book-author';
  authorEl.textContent = `by ${book.author}`;
  titleWrap.append(titleEl, authorEl);

  const matchBadge = document.createElement('span');
  matchBadge.className = 'match-badge';
  matchBadge.textContent = `${book.matchScore || 80}% match`;
  headerRow.append(titleWrap, matchBadge);

  const metaLine = document.createElement('div');
  metaLine.className = 'book-meta-line';
  const metaItems = [];
  if (book.rating) {
    metaItems.push(`★ ${book.rating}${book.ratingCount ? ` (${book.ratingCount.toLocaleString()})` : ''}`);
  }
  if (book.readCount) metaItems.push(`${book.readCount.toLocaleString()} reads`);
  if (book.year) metaItems.push(String(book.year));
  if (book.price) metaItems.push(book.price);
  if (book.aiCurated) metaItems.push('AI Pick');
  metaLine.textContent = metaItems.join(' · ') || `Found on ${book.sources.map(s => SOURCE_LABELS[s] || s).join(', ')}`;

  const whyBox = document.createElement('div');
  whyBox.className = 'why-box';
  whyBox.textContent = book.whyItFits || 'Matches your search filters across live romance catalogs.';

  body.append(headerRow, metaLine, whyBox);

  if (book.contentNotes) {
    const noteEl = document.createElement('div');
    noteEl.className = 'content-note';
    noteEl.textContent = `Themes / Notes: ${book.contentNotes}`;
    body.appendChild(noteEl);
  }

  if (book.description) {
    const syn = document.createElement('p');
    syn.className = 'book-synopsis';
    syn.textContent = book.description;
    body.appendChild(syn);

    if (book.description.length > 180) {
      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'expand-btn';
      expandBtn.textContent = 'Read full synopsis';
      expandBtn.addEventListener('click', () => {
        const expanded = syn.classList.toggle('expanded');
        expandBtn.textContent = expanded ? 'Show less' : 'Read full synopsis';
      });
      body.appendChild(expandBtn);
    }
  }

  const tropes = book.tropeHighlights?.length ? book.tropeHighlights : book.tags?.slice(0, 5) || [];
  if (tropes.length) {
    const tropeRow = document.createElement('div');
    tropeRow.className = 'trope-row';
    for (const t of tropes.slice(0, 6)) {
      const chip = document.createElement('span');
      chip.className = 'trope-chip';
      chip.textContent = `#${t}`;
      tropeRow.appendChild(chip);
    }
    body.appendChild(tropeRow);
  }

  const footer = document.createElement('div');
  footer.className = 'book-footer';

  const links = document.createElement('div');
  links.className = 'source-links';
  for (const [src, url] of Object.entries(book.urls || {})) {
    if (!url) continue;
    const a = document.createElement('a');
    a.className = 'source-link';
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = SOURCE_LABELS[src] || src;
    links.appendChild(a);
  }

  const actions = document.createElement('div');
  actions.className = 'card-actions';

  const similarBtn = document.createElement('button');
  similarBtn.type = 'button';
  similarBtn.className = 'btn btn-ghost btn-sm';
  similarBtn.textContent = 'More like this';
  similarBtn.addEventListener('click', () => {
    els.queryInput.value = `books similar to "${book.title}" ${(book.tropeHighlights || []).slice(0, 2).join(' ')}`.trim();
    els.authorInput.value = book.author !== 'Unknown Author' ? book.author : '';
    runSearch();
  });

  const isSaved = state.savedShelf.some(b => b.id === book.id);
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = `btn btn-sm ${isSaved ? 'btn-primary' : 'btn-secondary'}`;
  saveBtn.textContent = isSaved ? 'Saved' : 'Save';
  saveBtn.addEventListener('click', () => {
    const idx = state.savedShelf.findIndex(b => b.id === book.id);
    if (idx === -1) {
      state.savedShelf.unshift(book);
      saveBtn.className = 'btn btn-sm btn-primary';
      saveBtn.textContent = 'Saved';
    } else {
      state.savedShelf.splice(idx, 1);
      saveBtn.className = 'btn btn-sm btn-secondary';
      saveBtn.textContent = 'Save';
    }
    persistShelf();
  });

  actions.append(similarBtn, saveBtn);
  footer.append(links, actions);
  body.appendChild(footer);

  card.append(coverWrap, body);
  return card;
}

function renderResults(payload) {
  state.lastResults = payload.recommendations || [];
  els.emptyState.classList.add('hidden');
  els.curatorBanner.classList.remove('hidden');

  els.curatorBadge.textContent = payload.aiUsed
    ? `AI Curated · ${payload.modelUsed || state.model}`
    : 'Smart Ranked (No AI Key / Fallback)';

  const sourceSummary = (payload.sourceStats || [])
    .filter(s => s.status === 'ok')
    .map(s => `${SOURCE_LABELS[s.source] || s.source} (${s.count})`)
    .join(', ');
  els.curatorStats.textContent = `${payload.totalFound || 0} unique books merged from ${sourceSummary}`;

  els.curatorNote.textContent = payload.aiError
    ? `${payload.curatorNote} (${payload.aiError})`
    : payload.curatorNote || '';

  els.followUpsRow.innerHTML = '';
  if (payload.suggestedFollowUps?.length) {
    els.followUpsRow.classList.remove('hidden');
    const lbl = document.createElement('span');
    lbl.className = 'preset-label';
    lbl.textContent = 'Explore next:';
    els.followUpsRow.appendChild(lbl);

    for (const suggestion of payload.suggestedFollowUps) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'preset-chip';
      chip.textContent = suggestion;
      chip.addEventListener('click', () => {
        els.queryInput.value = suggestion;
        runSearch();
      });
      els.followUpsRow.appendChild(chip);
    }
  } else {
    els.followUpsRow.classList.add('hidden');
  }

  els.resultsGrid.innerHTML = '';
  if (!state.lastResults.length) {
    els.emptyState.classList.remove('hidden');
    els.emptyState.querySelector('h2').textContent = 'No matching books found';
    els.emptyState.querySelector('p').textContent =
      'Try broadening your query, clearing exclude terms, or enabling additional book websites.';
    return;
  }

  for (const book of state.lastResults) {
    els.resultsGrid.appendChild(createBookCard(book));
  }
}

async function runSearch() {
  const payload = {
    query: els.queryInput.value.trim(),
    author: els.authorInput.value.trim(),
    genre: els.genreSelect.value,
    spiceLevel: els.spiceSelect.value,
    tags: Array.from(state.selectedTags),
    excludeTags: els.excludeInput.value.split(',').map(s => s.trim()).filter(Boolean),
    sources: Array.from(state.selectedSources),
    openRouterApiKey: state.openRouterApiKey,
    model: state.model
  };

  els.searchBtn.disabled = true;
  els.searchBtn.textContent = 'Surfing...';
  els.progressPanel.classList.remove('hidden');
  els.progressMessage.textContent = 'Starting live discovery across selected book websites...';

  const siteMap = new Map();
  for (const s of payload.sources) siteMap.set(s, { status: 'pending' });
  renderSiteChips(siteMap);

  try {
    const res = await fetch('/api/recommend/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res.ok || !res.body) {
      throw new Error(`Server returned HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';

      for (const chunk of chunks) {
        const lines = chunk.split('\n');
        let eventName = 'message';
        let dataRaw = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          if (line.startsWith('data:')) dataRaw += line.slice(5).trim();
        }
        if (!dataRaw) continue;
        const data = JSON.parse(dataRaw);

        if (eventName === 'status') {
          els.progressMessage.textContent = data.message;
        } else if (eventName === 'site') {
          if (data.type === 'site_start') {
            siteMap.set(data.source, { status: 'pending' });
          } else if (data.type === 'site_done') {
            siteMap.set(data.source, data);
          }
          renderSiteChips(siteMap);
        } else if (eventName === 'result') {
          renderResults(data);
        } else if (eventName === 'error') {
          throw new Error(data.message);
        }
      }
    }
  } catch (err) {
    els.curatorBanner.classList.remove('hidden');
    els.curatorBadge.textContent = 'Error';
    els.curatorNote.textContent = err?.message || 'Failed to complete recommendation search.';
  } finally {
    els.searchBtn.disabled = false;
    els.searchBtn.textContent = 'Surf & Recommend';
    els.progressPanel.classList.add('hidden');
  }
}

function renderShelfDrawer() {
  els.shelfList.innerHTML = '';
  if (!state.savedShelf.length) {
    els.shelfList.innerHTML = '<p class="muted-text">No books saved yet. Click Save on any recommendation card.</p>';
    return;
  }

  for (const book of state.savedShelf) {
    const item = document.createElement('div');
    item.className = 'shelf-item';

    const info = document.createElement('div');
    const h4 = document.createElement('h4');
    h4.textContent = book.title;
    const p = document.createElement('p');
    p.textContent = `by ${book.author} · ${formatFlames(book.spiceLevel)}`;

    const links = document.createElement('div');
    links.className = 'source-links';
    for (const [src, url] of Object.entries(book.urls || {})) {
      const a = document.createElement('a');
      a.className = 'source-link';
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = SOURCE_LABELS[src] || src;
      links.appendChild(a);
    }
    info.append(h4, p, links);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-ghost btn-sm';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
      state.savedShelf = state.savedShelf.filter(b => b.id !== book.id);
      persistShelf();
      renderShelfDrawer();
    });

    item.append(info, removeBtn);
    els.shelfList.appendChild(item);
  }
}

// Event Listeners
els.searchForm.addEventListener('submit', e => {
  e.preventDefault();
  runSearch();
});

els.customTagInput.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const tag = els.customTagInput.value.trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-');
  if (!tag) return;
  if (!state.meta?.popularTags?.includes(tag) && !state.customTags.includes(tag)) {
    state.customTags.push(tag);
  }
  state.selectedTags.add(tag);
  els.customTagInput.value = '';
  renderTags();
});

document.querySelectorAll('.preset-chip').forEach(btn => {
  btn.addEventListener('click', () => {
    els.queryInput.value = btn.dataset.query || '';
    els.genreSelect.value = btn.dataset.genre || '';
    els.spiceSelect.value = btn.dataset.spice || 'steamy';
    els.authorInput.value = '';
    runSearch();
  });
});

els.openAiSettingsBtn.addEventListener('click', () => {
  els.settingsModal.classList.remove('hidden');
});

els.saveSettingsBtn.addEventListener('click', () => {
  state.openRouterApiKey = els.apiKeyInput.value.trim();
  state.model = els.modelSelect.value || 'openrouter/free';
  localStorage.setItem(STORAGE_KEYS.apiKey, state.openRouterApiKey);
  localStorage.setItem(STORAGE_KEYS.model, state.model);
  updateAiStatusIndicator();
  els.settingsModal.classList.add('hidden');
});

els.clearKeyBtn.addEventListener('click', () => {
  state.openRouterApiKey = '';
  els.apiKeyInput.value = '';
  localStorage.removeItem(STORAGE_KEYS.apiKey);
  updateAiStatusIndicator();
});

els.openShelfBtn.addEventListener('click', () => {
  renderShelfDrawer();
  els.shelfDrawer.classList.remove('hidden');
});

els.clearShelfBtn.addEventListener('click', () => {
  state.savedShelf = [];
  persistShelf();
  renderShelfDrawer();
});

els.exportMarkdownBtn.addEventListener('click', () => {
  if (!state.savedShelf.length) return;
  const md = [
    '# VelvetShelf Reading List',
    '',
    ...state.savedShelf.map(b => {
      const firstUrl = Object.values(b.urls || {})[0] || '';
      return `- **${b.title}** by ${b.author} (${formatFlames(b.spiceLevel)})${firstUrl ? ` — [Link](${firstUrl})` : ''}\n  - ${b.whyItFits || b.description || ''}`;
    })
  ].join('\n');

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'velvetshelf-reading-list.md';
  a.click();
  URL.revokeObjectURL(url);
});

document.querySelectorAll('[data-close-modal]').forEach(el => {
  el.addEventListener('click', () => {
    document.getElementById(el.dataset.closeModal)?.classList.add('hidden');
  });
});

init();
