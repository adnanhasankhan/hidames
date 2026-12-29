/* ==========================================================================
   HIDAMES EXPLORE GAMES CONTROLLER
   Search, 12 Categories, Source Filter, Sort, Pagination, Favorites & Recent
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);

  const state = {
    query: params.get('q') || '',
    category: params.get('category') || 'all',
    source: params.get('source') || 'all',
    sort: params.get('sort') || 'popular',
    pageSize: 12,
    visibleLimit: 12
  };

  const searchInput = document.getElementById('gameSearch');
  const sortSelect = document.getElementById('sortSelect');
  const loadMoreBtn = document.getElementById('loadMoreBtn');
  const resetBtn = document.getElementById('resetFiltersBtn');

  if (searchInput) searchInput.value = state.query;
  if (sortSelect) sortSelect.value = state.sort;

  renderCategoryPills(state.category);
  syncSourceTabs(state.source);

  const allGames = await window.HIDAMES_CATALOG.loadAll();

  // Show honest notice if GameMonetize feed URL isn't configured in Vercel
  const gmStatus = window.HIDAMES_CATALOG._gmStatus;
  const gmNotice = document.getElementById('gmFeedNotice');
  if (gmNotice && gmStatus && !gmStatus.configured && (state.source === 'all' || state.source === 'gamemonetize')) {
    gmNotice.classList.remove('hidden');
  }

  function renderRecent() {
    const recentIds = window.HIDAMES_CATALOG.getRecent();
    const section = document.getElementById('recentSection');
    const row = document.getElementById('recentRow');
    if (!section || !row) return;

    const recentGames = recentIds
      .map(id => allGames.find(g => g.id === id))
      .filter(Boolean)
      .slice(0, 6);

    if (recentGames.length === 0) {
      section.classList.add('hidden');
      return;
    }

    section.classList.remove('hidden');
    row.innerHTML = recentGames.map(g => window.HIDAMES_CATALOG.renderGameCard(g)).join('');
  }

  function applyFilters() {
    const q = state.query.trim().toLowerCase();
    const favs = new Set(window.HIDAMES_CATALOG.getFavorites());

    let filtered = allGames.filter(g => {
      const matchesQ = !q ||
        g.title.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        (g.tags || []).some(t => t.includes(q));

      const matchesCat = state.category === 'all' ||
        g.categorySlug === state.category ||
        (g.tags || []).includes(state.category);

      let matchesSource = true;
      if (state.source === 'favorites') matchesSource = favs.has(g.id);
      else if (state.source !== 'all') matchesSource = g.source === state.source;

      return matchesQ && matchesCat && matchesSource;
    });

    if (state.sort === 'newest') {
      filtered.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    } else if (state.sort === 'title') {
      filtered.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      filtered.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
    }

    const total = filtered.length;
    const shown = filtered.slice(0, state.visibleLimit);

    const grid = document.getElementById('exploreGrid');
    const emptyEl = document.getElementById('noGamesMessage');
    const countEl = document.getElementById('resultsCount');
    const loadMoreWrap = document.getElementById('loadMoreWrap');

    if (countEl) {
      countEl.textContent = `Showing ${shown.length} of ${total} game${total === 1 ? '' : 's'}`;
    }

    if (total === 0) {
      grid.innerHTML = '';
      emptyEl.classList.remove('hidden');
      loadMoreWrap.classList.add('hidden');
    } else {
      emptyEl.classList.add('hidden');
      grid.innerHTML = shown.map(g => window.HIDAMES_CATALOG.renderGameCard(g)).join('');
      loadMoreWrap.classList.toggle('hidden', shown.length >= total);
    }
  }

  function renderCategoryPills(activeSlug) {
    const container = document.getElementById('categoryPills');
    if (!container) return;

    const allBtn = `<button type="button" class="cat-pill ${activeSlug === 'all' ? 'active' : ''}" data-cat="all">All Categories</button>`;
    const catBtns = window.HIDAMES_CATALOG.CATEGORIES.map(c => `
      <button type="button" class="cat-pill ${activeSlug === c.slug ? 'active' : ''}" data-cat="${c.slug}">${c.icon} ${c.name}</button>
    `).join('');

    container.innerHTML = allBtn + catBtns;
    container.querySelectorAll('.cat-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.cat;
        state.visibleLimit = state.pageSize;
        container.querySelectorAll('.cat-pill').forEach(b => b.classList.toggle('active', b === btn));
        applyFilters();
      });
    });
  }

  function syncSourceTabs(activeSource) {
    document.querySelectorAll('#sourceTabs .source-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.source === activeSource);
    });
  }

  document.querySelectorAll('#sourceTabs .source-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      state.source = tab.dataset.source;
      state.visibleLimit = state.pageSize;
      syncSourceTabs(state.source);
      if (gmNotice && gmStatus && !gmStatus.configured) {
        gmNotice.classList.toggle('hidden', state.source !== 'all' && state.source !== 'gamemonetize');
      }
      applyFilters();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      state.query = searchInput.value;
      state.visibleLimit = state.pageSize;
      applyFilters();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      state.sort = sortSelect.value;
      applyFilters();
    });
  }

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', () => {
      state.visibleLimit += state.pageSize;
      applyFilters();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      state.query = '';
      state.category = 'all';
      state.source = 'all';
      state.visibleLimit = state.pageSize;
      if (searchInput) searchInput.value = '';
      syncSourceTabs('all');
      renderCategoryPills('all');
      applyFilters();
    });
  }

  document.addEventListener('hidames:favorites-changed', () => {
    if (state.source === 'favorites') applyFilters();
  });

  renderRecent();
  applyFilters();
});
