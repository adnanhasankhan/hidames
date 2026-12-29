/* ==========================================================================
   HIDAMES SHARED UI (MOBILE NAV, ACCOUNT MODAL, FAVORITE & RECENT EVENTS)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  // Mobile menu toggle
  const menuBtn = document.getElementById('mobileMenuBtn');
  const drawer = document.getElementById('mobileDrawer');
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      const isOpen = drawer.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(isOpen));
    });
  }

  // Global favorite & recently played delegation
  document.addEventListener('click', (e) => {
    const favBtn = e.target.closest('[data-fav-id]');
    if (favBtn && window.HIDAMES_CATALOG) {
      e.preventDefault();
      const id = favBtn.dataset.favId;
      const nowFav = window.HIDAMES_CATALOG.toggleFavorite(id);
      favBtn.classList.toggle('active', nowFav);
      favBtn.textContent = nowFav ? '♥' : '♡';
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

  initAccountModal();
});

async function initAccountModal() {
  const accountBtn = document.getElementById('navAccountBtn');
  if (!accountBtn) return;

  // Update button label if logged in via Supabase
  if (window.HIDAMES_AUTH) {
    const user = await window.HIDAMES_AUTH.getUser();
    if (user) {
      const name = (user.user_metadata && user.user_metadata.display_name) || user.email.split('@')[0];
      accountBtn.textContent = name;
      accountBtn.title = `Signed in as ${user.email}`;
    }
  }

  accountBtn.addEventListener('click', async () => {
    const modal = document.getElementById('authModal');
    if (!modal) {
      window.location.href = 'developers.html';
      return;
    }
    modal.classList.remove('hidden');
    renderAuthModalState();
  });

  const closeBtn = document.getElementById('closeAuthModalBtn');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      document.getElementById('authModal').classList.add('hidden');
    });
  }
}

async function renderAuthModalState() {
  const notice = document.getElementById('authBackendNotice');
  const formWrap = document.getElementById('authFormWrap');
  const profileWrap = document.getElementById('authProfileWrap');
  if (!notice || !formWrap || !profileWrap) return;

  const configured = window.HIDAMES_AUTH && window.HIDAMES_AUTH.isConfigured();
  notice.classList.toggle('hidden', configured);

  if (!configured) {
    formWrap.classList.remove('hidden');
    profileWrap.classList.add('hidden');
    return;
  }

  const user = await window.HIDAMES_AUTH.getUser();
  if (user) {
    formWrap.classList.add('hidden');
    profileWrap.classList.remove('hidden');
    const emailEl = document.getElementById('authUserEmail');
    if (emailEl) emailEl.textContent = user.email;
  } else {
    formWrap.classList.remove('hidden');
    profileWrap.classList.add('hidden');
  }
}

window.handleHidamesAuthSubmit = async function (mode) {
  const email = (document.getElementById('authEmailInput').value || '').trim();
  const password = document.getElementById('authPasswordInput').value || '';
  const name = (document.getElementById('authNameInput') ? document.getElementById('authNameInput').value : '').trim();
  const msgEl = document.getElementById('authStatusMsg');

  if (!email || !password) {
    if (msgEl) msgEl.textContent = 'Please enter your email and password.';
    return;
  }

  try {
    if (msgEl) msgEl.textContent = mode === 'signup' ? 'Creating account...' : 'Signing in...';
    if (mode === 'signup') {
      await window.HIDAMES_AUTH.signUp(email, password, name || email.split('@')[0]);
      if (msgEl) msgEl.textContent = 'Account created! Check your email to confirm if required.';
    } else {
      await window.HIDAMES_AUTH.signIn(email, password);
      window.location.reload();
    }
  } catch (err) {
    if (msgEl) msgEl.textContent = err.message || 'Authentication failed.';
  }
};

window.handleHidamesSignOut = async function () {
  await window.HIDAMES_AUTH.signOut();
  window.location.reload();
};
