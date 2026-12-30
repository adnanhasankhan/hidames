/* ==========================================================================
   HIDAMES - EXPLORE GAMES DYNAMIC CONTROLLER
   - Loads categories from Supabase `game_categories` (fallback to supported defaults)
   - Loads approved games from Supabase + HIDAMES Originals + GameMonetize feed
   - Fetches genuine GameMonetize hot feed for Trending Games; clearly falls back
     to Recently Added Games when live feed is unconfigured (never fakes rankings)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const catalog = window.HIDAMES_CATALOG;
  const searchInput = document.getElementById('gameSearch');
  const sourceFilter = document.getElementById('sourceFilter');
  const chipsRow = document.getElementById('categoryChipsRow');
  const statusEl = document.getElementById('catalogStatus');
  const filteredSection = document.getElementById('filteredSection');
  const filteredHeading = document.getElementById('filteredHeading');
  const filteredGrid = document.getElementById('filteredGrid');
  const noGamesMsg = document.getElementById('noGamesMessage');
  const curatedSections = document.getElementById('curatedSections');
  const clearFiltersBtn = document.getElementById('clearFiltersBtn');
  const loadMoreBtn = document.getElementById('loadMoreBtn');

  let allGames = [];
  let trendingGames = [];
  let categories = [];
  let selectedCategory = 'all';
  let currentMatches = [];
  let visibleCount = 60;
  const LOAD_STEP = 60;

  const urlParams = new URLSearchParams(window.location.search);
  const initialCat = urlParams.get('category');
  const initialQ = urlParams.get('q');
  if (initialCat) selectedCategory = initialCat.toLowerCase();
  if (initialQ) searchInput.value = initialQ;

  try {
    [categories, allGames] = await Promise.all([
      catalog.loadCategories(),
      catalog.loadAll()
    ]);
    trendingGames = await catalog.loadTrending();
  } catch (err) {
    statusEl.textContent = `Unable to load full catalog: ${err.message}`;
  }

  renderStatusLine();
  renderCategoryChips();
  renderCuratedSections();
  applyFilters();

  searchInput.addEventListener('input', applyFilters);
  sourceFilter.addEventListener('change', applyFilters);
  clearFiltersBtn.addEventListener('click', () => {
    selectedCategory = 'all';
    searchInput.value = '';
    sourceFilter.value = 'all';
    syncChipActive();
    applyFilters();
  });

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', () => {
      visibleCount += LOAD_STEP;
      renderFilteredSlice();
    });
  }

  function renderStatusLine() {
    const dbCount = catalog._dbStatus ? catalog._dbStatus.count : 0;
    const gmCfg = catalog._gmStatus ? catalog._gmStatus.configured : false;
    const gmCount = catalog._gmStatus ? catalog._gmStatus.count : 0;

    const parts = [`${allGames.length} playable games loaded`];
    if (dbCount > 0) parts.push(`${dbCount} from Supabase`);
    if (gmCfg && gmCount > 0) parts.push(`${gmCount} from GameMonetize`);
    else if (!gmCfg) parts.push('Live GameMonetize feed awaiting GAMEMONETIZE_FEED_URL');

    statusEl.textContent = parts.join(' • ');
  }

  function renderCategoryChips() {
    const counts = {};
    allGames.forEach(g => {
      counts[g.categorySlug] = (counts[g.categorySlug] || 0) + 1;
      (g.tags || []).forEach(t => {
        if (t !== g.categorySlug) counts[t] = (counts[t] || 0) + 1;
      });
    });

    const chipHtml = [
      `<button type="button" class="cat-chip ${selectedCategory === 'all' ? 'active' : ''}" data-category="all">All Games (${allGames.length})</button>`,
      ...categories.map(c => {
        const count = counts[c.slug] || 0;
        const active = selectedCategory === c.slug ? 'active' : '';
        return `<button type="button" class="cat-chip ${active}" data-category="${catalog.escapeHtml(c.slug)}">${catalog.escapeHtml(c.icon)} ${catalog.escapeHtml(c.name)}${count > 0 ? ` (${count})` : ''}</button>`;
      })
    ].join('');

    chipsRow.innerHTML = chipHtml;
    chipsRow.querySelectorAll('.cat-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedCategory = btn.dataset.category || 'all';
        syncChipActive();
        applyFilters();
      });
    });
  }

  function syncChipActive() {
    chipsRow.querySelectorAll('.cat-chip').forEach(btn => {
      btn.classList.toggle('active', (btn.dataset.category || 'all') === selectedCategory);
    });
  }

  function renderSection(gridId, sectionId, items, emptyMessage = '') {
    const section = document.getElementById(sectionId);
    const grid = document.getElementById(gridId);
    if (!section || !grid) return;

    if (!items || items.length === 0) {
      if (emptyMessage) {
        section.classList.remove('hidden');
        grid.innerHTML = `<p class="empty-catalog-msg" style="grid-column:1/-1;">${catalog.escapeHtml(emptyMessage)}</p>`;
      } else {
        section.classList.add('hidden');
      }
      return;
    }

    section.classList.remove('hidden');
    grid.innerHTML = items.map(g => catalog.renderGameCard(g)).join('');
  }

  function renderCuratedSections() {
    // 1. Trending Games (Genuine GameMonetize hot feed OR honest Recently Added label)
    const tEyebrow = document.getElementById('trendingEyebrow');
    const tHeading = document.getElementById('trendingHeading');
    const tNote = document.getElementById('trendingNote');

    if (catalog._trendingStatus && catalog._trendingStatus.live && trendingGames.length > 0) {
      tEyebrow.textContent = 'GAMEMONETIZE HOT FEED';
      tHeading.textContent = 'Trending Games';
      tNote.textContent = catalog._trendingStatus.sourceLabel;
      renderSection('trendingGrid', 'trendingSection', trendingGames.slice(0, 10));
    } else {
      const fallbackRecent = [...allGames]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      tEyebrow.textContent = 'RECENTLY ADDED';
      tHeading.textContent = 'Latest Games';
      tNote.textContent = 'Live trending feed unconfigured — showing recently added instead';
      renderSection('trendingGrid', 'trendingSection', fallbackRecent.slice(0, 10));
    }

    // 2. Featured Games
    const featured = allGames.filter(g => g.featured);
    renderSection('featuredGrid', 'featuredSection', featured.slice(0, 10));

    // 3. Browse by Category (compact Poki-inspired cards)
    const catGrid = document.getElementById('browseCategoriesGrid');
    const counts = {};
    allGames.forEach(g => {
      counts[g.categorySlug] = (counts[g.categorySlug] || 0) + 1;
      (g.tags || []).forEach(t => {
        if (t !== g.categorySlug) counts[t] = (counts[t] || 0) + 1;
      });
    });

    catGrid.innerHTML = categories.map(c => {
      const count = counts[c.slug] || 0;
      return `
        <button type="button" class="browse-cat-card" data-browse-cat="${catalog.escapeHtml(c.slug)}">
          <span class="browse-cat-icon">${catalog.escapeHtml(c.icon)}</span>
          <span class="browse-cat-name">${catalog.escapeHtml(c.name)}</span>
          <span class="browse-cat-count">${count} ${count === 1 ? 'game' : 'games'}</span>
        </button>
      `;
    }).join('');

    catGrid.querySelectorAll('.browse-cat-card').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedCategory = btn.dataset.browseCat;
        syncChipActive();
        applyFilters();
        filteredSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    // 4. Most Popular Games
    const popular = [...allGames]
      .filter(g => g.isPopular || g.featured || g.plays > 0)
      .sort((a, b) => (b.plays - a.plays) || (Number(b.isPopular) - Number(a.isPopular)) || (Number(b.featured) - Number(a.featured)));
    const popNote = document.getElementById('popularNote');
    if (popNote) {
      const hasRealPlays = allGames.some(g => g.plays > 0);
      popNote.textContent = hasRealPlays
        ? 'Sorted by verified plays & curated picks'
        : 'Curated picks — play counts appear as users play';
    }
    renderSection('popularGrid', 'popularSection', popular.slice(0, 10));

    // 5. Most Played Games (STRICTLY real Supabase plays > 0)
    const withRealPlays = [...allGames]
      .filter(g => g.plays > 0)
      .sort((a, b) => b.plays - a.plays);
    const mpNote = document.getElementById('mostPlayedNote');
    if (withRealPlays.length > 0) {
      if (mpNote) mpNote.textContent = 'Live rankings from Supabase play counts';
      renderSection('mostPlayedGrid', 'mostPlayedSection', withRealPlays.slice(0, 10));
    } else {
      if (mpNote) mpNote.textContent = 'No play counts recorded yet (never faked)';
      renderSection('mostPlayedGrid', 'mostPlayedSection', [], 'Play counts update automatically once visitors play published games stored in Supabase.');
    }

    // 6. Recently Added
    const recent = [...allGames]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    renderSection('recentGrid', 'recentSection', recent.slice(0, 10));
  }

  function applyFilters() {
    const q = searchInput.value.trim().toLowerCase();
    const src = sourceFilter.value;
    const isFiltering = Boolean(q) || selectedCategory !== 'all' || src !== 'all';

    if (!isFiltering) {
      filteredSection.classList.add('hidden');
      curatedSections.classList.remove('hidden');
      return;
    }

    const matches = allGames.filter(g => {
      const matchesCat = selectedCategory === 'all' ||
        g.categorySlug === selectedCategory ||
        (Array.isArray(g.tags) && g.tags.includes(selectedCategory));
      const matchesSrc = src === 'all' || g.source === src;
      const matchesQ = !q ||
        g.title.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        (Array.isArray(g.tags) && g.tags.some(t => t.includes(q)));
      return matchesCat && matchesSrc && matchesQ;
    });

    curatedSections.classList.add('hidden');
    filteredSection.classList.remove('hidden');

    const catObj = categories.find(c => c.slug === selectedCategory);
    filteredHeading.textContent = catObj
      ? `${catObj.name} Games (${matches.length})`
      : `Matching Games (${matches.length})`;

    if (matches.length === 0) {
      currentMatches = [];
      filteredGrid.innerHTML = '';
      if (loadMoreBtn) loadMoreBtn.classList.add('hidden');
      noGamesMsg.classList.remove('hidden');
    } else {
      noGamesMsg.classList.add('hidden');
      currentMatches = matches;
      visibleCount = LOAD_STEP;
      renderFilteredSlice();
    }
  }

  function renderFilteredSlice() {
    const slice = currentMatches.slice(0, visibleCount);
    filteredGrid.innerHTML = slice.map(g => catalog.renderGameCard(g)).join('');
    if (loadMoreBtn) {
      const remaining = currentMatches.length - slice.length;
      if (remaining > 0) {
        loadMoreBtn.classList.remove('hidden');
        loadMoreBtn.textContent = `Load More (${remaining} remaining)`;
      } else {
        loadMoreBtn.classList.add('hidden');
      }
    }
  }
});
