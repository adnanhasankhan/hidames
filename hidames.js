/* ==========================================================================
   HIDAMES HOMEPAGE CONTROLLER
   Renders Originals, Featured, Popular, New Games, Categories & Live Search
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  renderCategories();

  const allGames = await window.HIDAMES_CATALOG.loadAll();
  renderHomepageSections(allGames);
  setupHeroSearch(allGames);
  updateCollectionMeta();
});

function renderCategories() {
  const grid = document.getElementById('categoriesGrid');
  if (!grid || !window.HIDAMES_CATALOG) return;

  grid.innerHTML = window.HIDAMES_CATALOG.CATEGORIES.map(cat => `
    <a href="exploregames.html?category=${encodeURIComponent(cat.slug)}" class="category-tile">
      <div class="category-icon" aria-hidden="true">${cat.icon}</div>
      <div>
        <h3>${cat.name}</h3>
        <p>${cat.desc}</p>
      </div>
    </a>
  `).join('');
}

function renderHomepageSections(games) {
  const catalog = window.HIDAMES_CATALOG;

  const originals = games.filter(g => g.source === 'hidames');
  const featured = games.filter(g => g.featured).slice(0, 6);
  const popular = [...games].sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 10);
  const newest = [...games].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6);

  const originalsEl = document.getElementById('originalsGrid');
  const featuredEl = document.getElementById('featuredGrid');
  const popularEl = document.getElementById('popularRow');
  const newEl = document.getElementById('newGamesGrid');

  if (originalsEl) originalsEl.innerHTML = originals.map(g => catalog.renderGameCard(g)).join('');
  if (featuredEl) featuredEl.innerHTML = featured.map(g => catalog.renderGameCard(g)).join('');
  if (popularEl) popularEl.innerHTML = popular.map(g => catalog.renderGameCard(g)).join('');
  if (newEl) newEl.innerHTML = newest.map(g => catalog.renderGameCard(g)).join('');
}

function updateCollectionMeta() {
  const gmDesc = document.getElementById('gmCollectionDesc');
  const gmStatus = window.HIDAMES_CATALOG._gmStatus;
  if (gmDesc && gmStatus) {
    if (gmStatus.configured && gmStatus.count > 0) {
      gmDesc.textContent = `${gmStatus.count} authorized partner games ready to play`;
    } else if (!gmStatus.configured) {
      gmDesc.textContent = 'Partner feed ready — connect GAMEMONETIZE_FEED_URL in Vercel';
    }
  }
}

function setupHeroSearch(games) {
  const form = document.getElementById('heroSearchForm');
  const input = document.getElementById('heroSearchInput');
  const suggestions = document.getElementById('searchSuggestions');
  if (!form || !input || !suggestions) return;

  function updateSuggestions() {
    const q = input.value.trim().toLowerCase();
    if (!q) {
      suggestions.classList.add('hidden');
      suggestions.innerHTML = '';
      return;
    }

    const matches = games.filter(g =>
      g.title.toLowerCase().includes(q) ||
      g.category.toLowerCase().includes(q)
    ).slice(0, 6);

    if (matches.length === 0) {
      suggestions.innerHTML = `
        <a href="exploregames.html?q=${encodeURIComponent(input.value.trim())}" class="suggestion-item">
          <span class="suggestion-title">Search all games for "${input.value.trim()}"</span>
          <span class="suggestion-cat">Explore →</span>
        </a>
      `;
    } else {
      suggestions.innerHTML = matches.map(g => `
        <a href="${window.HIDAMES_CATALOG.getPlayHref(g)}" class="suggestion-item" data-play-id="${g.id}">
          <span class="suggestion-title">${g.title}</span>
          <span class="suggestion-cat">${g.category} • ${g.sourceLabel}</span>
        </a>
      `).join('');
    }
    suggestions.classList.remove('hidden');
  }

  input.addEventListener('input', updateSuggestions);
  input.addEventListener('focus', updateSuggestions);

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.hero-search-wrap')) {
      suggestions.classList.add('hidden');
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    window.location.href = q ? `exploregames.html?q=${encodeURIComponent(q)}` : 'exploregames.html';
  });
}
