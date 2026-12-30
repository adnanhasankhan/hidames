/* ==========================================================================
   HIDAMES SHARED UI
   - Smooth mobile hamburger navigation (auto-closes on link tap / Escape)
   - Global password visibility eye toggle ([data-toggle-password])
   - Permanent Supabase account nav status (links to login.html / profile.html)
   - Favorites sync with Supabase (falls back to localStorage for guests)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  initMobileDrawer();
  initPasswordToggles();
  initGlobalInteractions();
  initAccountNavButton();
});

function initMobileDrawer() {
  const menuBtn = document.getElementById('mobileMenuBtn');
  const drawer = document.getElementById('mobileDrawer');
  if (!menuBtn || !drawer) return;

  function setMenu(open) {
    drawer.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.textContent = open ? '✕' : '☰';
  }

  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenu(!drawer.classList.contains('open'));
  });

  // Close drawer smoothly after clicking any link inside it
  drawer.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => setMenu(false));
  });

  // Close when clicking outside
  document.addEventListener('click', (e) => {
    if (drawer.classList.contains('open') && !drawer.contains(e.target) && !menuBtn.contains(e.target)) {
      setMenu(false);
    }
  });

  // Close on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) {
      setMenu(false);
    }
  });
}

function initPasswordToggles() {
  document.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('[data-toggle-password]');
    if (!toggleBtn) return;

    const targetId = toggleBtn.dataset.togglePassword;
    const input = document.getElementById(targetId);
    if (!input) return;

    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    toggleBtn.setAttribute('aria-pressed', String(!showing));
    toggleBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    toggleBtn.title = showing ? 'Show password' : 'Hide password';

    const openIcon = toggleBtn.querySelector('.eye-open');
    const closedIcon = toggleBtn.querySelector('.eye-closed');
    if (openIcon && closedIcon) {
      openIcon.classList.toggle('hidden', !showing);
      closedIcon.classList.toggle('hidden', showing);
    }
  });
}

function initGlobalInteractions() {
  // Favorite & recently played delegation
  document.addEventListener('click', async (e) => {
    const favBtn = e.target.closest('[data-fav-id]');
    if (favBtn && window.HIDAMES_CATALOG) {
      e.preventDefault();
      e.stopPropagation();
      const id = favBtn.dataset.favId;
      const nowFav = window.HIDAMES_CATALOG.toggleFavorite(id);
      favBtn.classList.toggle('active', nowFav);
      favBtn.textContent = nowFav ? '♥' : '♡';

      // Sync to Supabase if user is signed in
      if (window.HIDAMES_USER && window.HIDAMES_CATALOG._cachedAll) {
        const game = window.HIDAMES_CATALOG._cachedAll.find(g => g.id === id);
        if (game) {
          window.HIDAMES_USER.toggleFavoriteRemote(game).catch(() => {});
        }
      }

      document.dispatchEvent(new CustomEvent('hidames:favorites-changed', { detail: { id, nowFav } }));
      return;
    }

    const playLink = e.target.closest('[data-play-id]');
    if (playLink && window.HIDAMES_CATALOG) {
      window.HIDAMES_CATALOG.recordRecent(playLink.dataset.playId);
    }
  });

  // Search icon focuses search bar or navigates to Explore Games
  const navSearchBtn = document.getElementById('navSearchBtn');
  if (navSearchBtn) {
    navSearchBtn.addEventListener('click', () => {
      const input = document.getElementById('heroSearchInput') || document.getElementById('gameSearch');
      if (input) {
        input.focus();
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        window.location.href = 'exploregames.html';
      }
    });
  }
}

async function initAccountNavButton() {
  const accountBtn = document.getElementById('navAccountBtn');
  if (!accountBtn) return;

  let signedInUser = null;
  if (window.HIDAMES_AUTH) {
    try {
      await window.HIDAMES_AUTH.ensureConfig();
      signedInUser = await window.HIDAMES_AUTH.getUser();
      if (signedInUser) {
        const name = (signedInUser.user_metadata && signedInUser.user_metadata.display_name) || signedInUser.email.split('@')[0];
        const shortName = name.length > 10 ? `${name.slice(0, 9)}…` : name;
        accountBtn.textContent = `👤 ${shortName}`;
        accountBtn.title = `My Profile (${signedInUser.email})`;

        // Sync favourites list quietly for heart badges
        if (window.HIDAMES_USER) {
          window.HIDAMES_USER.fetchFavorites().catch(() => {});
        }
      } else {
        accountBtn.textContent = 'Login';
      }
    } catch (e) {}
  }

  accountBtn.addEventListener('click', () => {
    window.location.href = signedInUser ? 'profile.html' : 'login.html';
  });
}
