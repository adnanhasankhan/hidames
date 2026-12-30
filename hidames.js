// ==========================================================================
// HIDAMES - HOMEPAGE CONTROLLER
// Loads Trending/Latest, Featured games & Categories dynamically from HIDAMES_CATALOG
// ==========================================================================

document.addEventListener('DOMContentLoaded', async () => {
  const searchForm = document.getElementById('heroSearchForm');
  const searchInput = document.getElementById('heroSearchInput');
  if (searchForm && searchInput) {
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = searchInput.value.trim();
      window.location.href = q
        ? `exploregames.html?q=${encodeURIComponent(q)}`
        : 'exploregames.html';
    });
  }

  if (!window.HIDAMES_CATALOG) return;

  const catalog = window.HIDAMES_CATALOG;
  const [categories, allGames] = await Promise.all([
    catalog.loadCategories(),
    catalog.loadAll()
  ]);

  // 1. Trending Games (genuine GameMonetize hot feed, or honest Latest Games fallback)
  const trendingGrid = document.getElementById('homeTrendingGrid');
  if (trendingGrid) {
    const trendingGames = await catalog.loadTrending();
    const tEyebrow = document.getElementById('homeTrendingEyebrow');
    const tHeading = document.getElementById('homeTrendingHeading');
    const tNote = document.getElementById('homeTrendingNote');

    if (catalog._trendingStatus && catalog._trendingStatus.live && trendingGames.length > 0) {
      if (tEyebrow) tEyebrow.textContent = 'LIVE FEED';
      if (tHeading) tHeading.textContent = 'Trending Games';
      if (tNote) tNote.textContent = 'Official GameMonetize feed (hot)';
      trendingGrid.innerHTML = trendingGames.slice(0, 10).map(g => catalog.renderGameCard(g)).join('');
    } else {
      if (tEyebrow) tEyebrow.textContent = 'RECENTLY ADDED';
      if (tHeading) tHeading.textContent = 'Latest Games';
      if (tNote) tNote.textContent = 'Live trending feed unavailable — showing newest games';
      const sortedRecent = [...allGames].sort((a, b) => {
        const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
        const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
        return tb - ta;
      });
      trendingGrid.innerHTML = sortedRecent.slice(0, 10).map(g => catalog.renderGameCard(g)).join('');
    }
  }

  // 2. Featured Games
  const featuredGrid = document.getElementById('homeFeaturedGrid');
  if (featuredGrid) {
    const featured = allGames.filter(g => g.featured);
    const list = (featured.length > 0 ? featured : allGames).slice(0, 10);
    featuredGrid.innerHTML = list.map(g => catalog.renderGameCard(g)).join('');
  }

  // 3. Browse by Category (only DB-supported categories with games or seeded list)
  const catsGrid = document.getElementById('homeCategoriesGrid');
  if (catsGrid) {
    const activeSlugs = new Set(allGames.map(g => g.categorySlug));
    const displayCats = categories.filter(c => activeSlugs.has(c.slug));
    const finalCats = displayCats.length > 0 ? displayCats : categories;
    catsGrid.innerHTML = finalCats.map(c => `
      <a href="exploregames.html?category=${encodeURIComponent(c.slug)}" class="home-cat-tile">
        <span class="home-cat-icon">${catalog.escapeHtml(c.icon)}</span>
        <span class="home-cat-name">${catalog.escapeHtml(c.name)}</span>
      </a>
    `).join('');
  }
});
