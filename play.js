/* ==========================================================================
   HIDAMES GAME PLAYER CONTROLLER
   Sandboxed iframe embedding, Fullscreen, Loader, Error Fallback & Related
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('id');

  const allGames = await window.HIDAMES_CATALOG.loadAll();
  const game = allGames.find(g => g.id === gameId);

  const loader = document.getElementById('playerLoader');
  const errorBox = document.getElementById('playerError');
  const errorText = document.getElementById('playerErrorText');
  const iframe = document.getElementById('gameIframe');

  if (!game) {
    loader.classList.add('hidden');
    errorBox.classList.remove('hidden');
    errorText.textContent = 'Game not found or unavailable.';
    document.getElementById('playTitle').textContent = 'Game Not Found';
    renderRelated(allGames, null);
    return;
  }

  // HIDAMES-owned games load their original game pages directly
  if (game.hostingMethod === 'internal' && game.playUrl) {
    window.HIDAMES_CATALOG.recordRecent(game.id);
    window.location.replace(game.playUrl);
    return;
  }

  window.HIDAMES_CATALOG.recordRecent(game.id);

  document.title = `${game.title} — HIDAMES`;
  document.getElementById('playTitle').textContent = game.title;
  document.getElementById('playCategory').textContent = game.category;
  document.getElementById('playDescription').textContent = game.description;
  document.getElementById('playInstructions').textContent = game.instructions || 'Use mouse, keyboard, or touch controls.';
  document.getElementById('playSourceNote').textContent = `Source: ${game.sourceLabel} (Isolated Sandbox)`;

  // Favorite button
  const favBtn = document.getElementById('playFavBtn');
  function syncFav() {
    const active = window.HIDAMES_CATALOG.isFavorite(game.id);
    favBtn.textContent = active ? '♥ Favorited' : '♡ Favorite';
    favBtn.style.borderColor = active ? '#ff5c77' : '';
    favBtn.style.color = active ? '#ff5c77' : '';
  }
  syncFav();
  favBtn.addEventListener('click', () => {
    window.HIDAMES_CATALOG.toggleFavorite(game.id);
    syncFav();
  });

  // Load authorized embed URL
  if (!game.embedUrl) {
    loader.classList.add('hidden');
    errorBox.classList.remove('hidden');
    errorText.textContent = 'This game does not have a valid embed URL.';
  } else {
    const loadTimer = setTimeout(() => {
      if (iframe.classList.contains('hidden')) {
        loader.classList.add('hidden');
        errorBox.classList.remove('hidden');
        errorText.textContent = 'The external game took too long to respond or blocked embedding.';
      }
    }, 15000);

    iframe.addEventListener('load', () => {
      clearTimeout(loadTimer);
      loader.classList.add('hidden');
      iframe.classList.remove('hidden');
    });

    iframe.addEventListener('error', () => {
      clearTimeout(loadTimer);
      loader.classList.add('hidden');
      errorBox.classList.remove('hidden');
    });

    iframe.src = game.embedUrl;
  }

  // Fullscreen toggle
  const fsBtn = document.getElementById('fullscreenBtn');
  const viewport = document.getElementById('playerViewport');
  fsBtn.addEventListener('click', () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (viewport.requestFullscreen) {
      viewport.requestFullscreen().catch(() => {});
    }
  });

  renderRelated(allGames, game);
});

function renderRelated(allGames, currentGame) {
  const grid = document.getElementById('relatedGrid');
  if (!grid) return;

  let related = allGames.filter(g => !currentGame || g.id !== currentGame.id);
  if (currentGame) {
    const sameCat = related.filter(g => g.categorySlug === currentGame.categorySlug);
    const others = related.filter(g => g.categorySlug !== currentGame.categorySlug);
    related = [...sameCat, ...others];
    document.getElementById('relatedHeading').textContent = `More ${currentGame.category} Games`;
  }

  grid.innerHTML = related.slice(0, 4).map(g => window.HIDAMES_CATALOG.renderGameCard(g)).join('');
}
