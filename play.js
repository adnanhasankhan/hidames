/* ==========================================================================
   HIDAMES GAME PLAYER CONTROLLER
   Sandboxed iframe embedding, Fullscreen (Desktop + Mobile), Loader,
   Error Retry, Real Play Tracking via Supabase RPC & Related Games
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const gameId = params.get('id');

  const allGames = await window.HIDAMES_CATALOG.loadAll();
  const game = allGames.find(g => g.id === gameId);

  const loader = document.getElementById('playerLoader');
  const errorBox = document.getElementById('playerError');
  const errorText = document.getElementById('playerErrorText');
  const retryBtn = document.getElementById('retryGameBtn');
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

  document.title = `${game.title} — HIDAMES`;
  document.getElementById('playTitle').textContent = game.title;
  document.getElementById('playCategory').textContent = game.category;
  document.getElementById('playDescription').textContent = game.description;
  document.getElementById('playInstructions').textContent = game.instructions || 'Use mouse, keyboard, or touch controls.';

  function updateSourceNote() {
    const playsText = window.HIDAMES_CATALOG.formatPlays(game.plays);
    const parts = [`Source: ${game.sourceLabel} (Isolated Sandbox)`];
    if (playsText) parts.push(playsText);
    document.getElementById('playSourceNote').textContent = parts.join(' • ');
  }
  updateSourceNote();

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
    if (window.HIDAMES_USER) {
      window.HIDAMES_USER.toggleFavoriteRemote(game).catch(() => {});
    }
    syncFav();
  });

  // Load authorized embed URL with retry support
  let loadTimer = null;
  let playRecorded = false;

  function loadGameFrame() {
    clearTimeout(loadTimer);
    errorBox.classList.add('hidden');
    iframe.classList.add('hidden');
    loader.classList.remove('hidden');

    if (!game.embedUrl || !game.embedUrl.startsWith('https://')) {
      loader.classList.add('hidden');
      errorBox.classList.remove('hidden');
      errorText.textContent = 'This game does not have a valid HTTPS embed URL.';
      return;
    }

    retryBtn.classList.remove('hidden');
    loadTimer = setTimeout(() => {
      if (iframe.classList.contains('hidden')) {
        loader.classList.add('hidden');
        errorBox.classList.remove('hidden');
        errorText.textContent = 'The game took too long to respond or blocked embedding.';
      }
    }, 15000);

    iframe.src = game.embedUrl;
  }

  iframe.addEventListener('load', async () => {
    if (!iframe.getAttribute('src') || iframe.getAttribute('src') === 'about:blank') return;
    clearTimeout(loadTimer);
    loader.classList.add('hidden');
    iframe.classList.remove('hidden');

    if (!playRecorded) {
      playRecorded = true;
      const result = await window.HIDAMES_CATALOG.recordPlay(game);
      if (result && typeof result.plays === 'number') {
        updateSourceNote();
      }
      if (result && result.userProgress && result.userProgress.xp_awarded > 0) {
        const xpEl = document.getElementById('playXpNote');
        if (xpEl) {
          xpEl.textContent = `+${result.userProgress.xp_awarded} XP earned • Level ${result.userProgress.level} (${result.userProgress.xp} XP total)`;
          xpEl.classList.remove('hidden');
        }
      }
    }
  });

  iframe.addEventListener('error', () => {
    clearTimeout(loadTimer);
    loader.classList.add('hidden');
    errorBox.classList.remove('hidden');
    errorText.textContent = 'This game failed to load. Try again or pick another game.';
  });

  retryBtn.addEventListener('click', loadGameFrame);
  loadGameFrame();

  // Fullscreen toggle (desktop + mobile WebKit fallback)
  const fsBtn = document.getElementById('fullscreenBtn');
  const viewport = document.getElementById('playerViewport');

  function syncFsLabel() {
    const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    fsBtn.textContent = active ? '⤢ Exit Fullscreen' : '⛶ Fullscreen';
  }

  document.addEventListener('fullscreenchange', syncFsLabel);
  document.addEventListener('webkitfullscreenchange', syncFsLabel);

  fsBtn.addEventListener('click', () => {
    const isFs = document.fullscreenElement || document.webkitFullscreenElement;
    if (isFs) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } else if (viewport.requestFullscreen) {
      viewport.requestFullscreen().catch(() => {});
    } else if (viewport.webkitRequestFullscreen) {
      viewport.webkitRequestFullscreen();
    } else if (iframe.requestFullscreen) {
      iframe.requestFullscreen().catch(() => {});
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
