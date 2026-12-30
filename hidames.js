// ==========================================================================
// HIDAMES - HOMEPAGE CONTROLLER
// Loads featured games & categories dynamically from HIDAMES_CATALOG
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

  const [categories, allGames] = await Promise.all([
    window.HIDAMES_CATALOG.loadCategories(),
    window.HIDAMES_CATALOG.loadAll()
  ]);

  const featuredGrid = document.getElementById('homeFeaturedGrid');
  if (featuredGrid) {
    const featured = allGames.filter(g => g.featured);
    const list = (featured.length > 0 ? featured : allGames).slice(0, 8);
    featuredGrid.innerHTML = list.map(g => window.HIDAMES_CATALOG.renderGameCard(g)).join('');
  }

  const catsGrid = document.getElementById('homeCategoriesGrid');
  if (catsGrid) {
    catsGrid.innerHTML = categories.map(c => `
      <a href="exploregames.html?category=${encodeURIComponent(c.slug)}" class="home-cat-tile">
        <span class="home-cat-icon">${window.HIDAMES_CATALOG.escapeHtml(c.icon)}</span>
        <span class="home-cat-name">${window.HIDAMES_CATALOG.escapeHtml(c.name)}</span>
      </a>
    `).join('');
  }
});
