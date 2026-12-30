/* ==========================================================================
   HIDAMES - EXPLORE GAMES DYNAMIC CONTROLLER
   Connects to HIDAMES Originals, Supabase `games` & `game_categories`,
   and optional official GameMonetize publisher feed.
   Uses ONLY real play counts / flags — never invents fake numbers.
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

  let allGames = [];
  let categories = [];
  let selectedCategory = 'all';

  // Read initial ?category= or ?q= from URL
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

  function renderStatusLine() {
    const dbCount = catalog._dbStatus ? catalog._dbStatus.count : 0;
    const gmCfg = catalog._gmStatus ? catalog._gmStatus.configured : false;
    const gmCount = catalog._gmStatus ? catalog._gmStatus.count : 0;

    const parts = [`${allGames.length} playable games loaded`];
    if (dbCount > 0) parts.push(`${dbCount} from Supabase`);
    if (gmCfg && gmCount > 0) parts.push(`${gmCount} from GameMonetize feed`);
    else if (!gmCfg) parts.push('GameMonetize feed awaiting Vercel GAMEMONETIZE_FEED_URL');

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
    // 1. Featured Games
    const featured = allGames.filter(g => g.featured);
    renderSection('featuredGrid', 'featuredSection', featured.slice(0, 8));

    // 2. Most Popular Games (admin-marked popular + real plays sorted descending)
    const popular = [...allGames]
      .filter(g => g.isPopular || g.featured || g.plays > 0)
      .sort((a, b) => (b.plays - a.plays) || (Number(b.isPopular) - Number(a.isPopular)) || (Number(b.featured) - Number(a.featured)));
    const popNote = document.getElementById('popularNote');
    if (popNote) {
      const hasRealPlays = allGames.some(g => g.plays > 0);
      popNote.textContent = hasRealPlays
        ? 'Ranked by verified plays & featured picks'
        : 'Curated picks — real play counts appear as players play';
    }
    renderSection('popularGrid', 'popularSection', popular.slice(0, 8));

    // 3. Trending Games (recently added + hot flagged)
    const trending = [...allGames]
      .sort((a, b) => {
        const aScore = (a.isPopular ? 2 : 0) + (a.isNew ? 1 : 0);
        const bScore = (b.isPopular ? 2 : 0) + (b.isNew ? 1 : 0);
        if (bScore !== aScore) return bScore - aScore;
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
    renderSection('trendingGrid', 'trendingSection', trending.slice(0, 8));

    // 4. Most Played Games (STRICTLY real play counts from Supabase)
    const withRealPlays = [...allGames]
      .filter(g => g.plays > 0)
      .sort((a, b) => b.plays - a.plays);
    const mpNote = document.getElementById('mostPlayedNote');
    if (withRealPlays.length > 0) {
      if (mpNote) mpNote.textContent = 'Live rankings from Supabase play counter';
      renderSection('mostPlayedGrid', 'mostPlayedSection', withRealPlays.slice(0, 8));
    } else {
      if (mpNote) mpNote.textContent = 'No play counts recorded yet (no fake data shown)';
      renderSection('mostPlayedGrid', 'mostPlayedSection', [], 'Play counts will appear here automatically once visitors launch published games stored in Supabase.');
    }

    // 5. Recently Added
    const recent = [...allGames]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    renderSection('recentGrid', 'recentSection', recent.slice(0, 8));

    // 6. Browse by Category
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
          <span class="browse-cat-desc">${catalog.escapeHtml(c.desc)}</span>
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
      filteredGrid.innerHTML = '';
      noGamesMsg.classList.remove('hidden');
    } else {
      noGamesMsg.classList.add('hidden');
      filteredGrid.innerHTML = matches.map(g => catalog.renderGameCard(g)).join('');
    }
  }
});
