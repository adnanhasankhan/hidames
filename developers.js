/* ==========================================================================
   HIDAMES DEVELOPER PORTAL CONTROLLER
   Connects to Supabase Auth + PostgreSQL + Storage (Honest Backend Guard)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  populateCategories();
  setupSidebarNavigation();
  setupHostingMethodToggle();
  await syncDeveloperState();
});

function populateCategories() {
  const sel = document.getElementById('subCategory');
  if (!sel || !window.HIDAMES_CATALOG) return;
  sel.innerHTML = window.HIDAMES_CATALOG.CATEGORIES.map(c =>
    `<option value="${c.slug}">${c.name}</option>`
  ).join('');
}

function setupSidebarNavigation() {
  const buttons = document.querySelectorAll('.side-nav-btn');
  const views = document.querySelectorAll('.dev-view');

  function showView(viewKey) {
    buttons.forEach(b => b.classList.toggle('active', b.dataset.view === viewKey));
    views.forEach(v => v.classList.toggle('hidden', v.id !== `view-${viewKey}`));
  }

  buttons.forEach(btn => {
    btn.addEventListener('click', () => showView(btn.dataset.view));
  });

  const jumpBtn = document.getElementById('quickSubmitJumpBtn');
  if (jumpBtn) jumpBtn.addEventListener('click', () => showView('submit'));

  const authBtn = document.getElementById('devAuthBtn');
  if (authBtn) authBtn.addEventListener('click', () => showView('profile'));
}

function setupHostingMethodToggle() {
  const methodSel = document.getElementById('subHostingMethod');
  const urlWrap = document.getElementById('subUrlWrap');
  const zipWrap = document.getElementById('subZipWrap');
  if (!methodSel) return;

  methodSel.addEventListener('change', () => {
    const isZip = methodSel.value === 'zip';
    urlWrap.classList.toggle('hidden', isZip);
    zipWrap.classList.toggle('hidden', !isZip);
  });
}

async function syncDeveloperState() {
  const configured = window.HIDAMES_AUTH && window.HIDAMES_AUTH.isConfigured();
  document.getElementById('devBackendNotice').classList.toggle('hidden', configured);

  const submitBtn = document.getElementById('submitGameBtn');
  if (!configured && submitBtn) {
    submitBtn.disabled = true;
    submitBtn.style.opacity = '0.55';
    document.getElementById('submitStatusMsg').textContent = 'Connect Supabase in js/hidames-config.js to enable game submissions.';
  }

  const user = configured ? await window.HIDAMES_AUTH.getUser() : null;
  const authBtn = document.getElementById('devAuthBtn');
  const signedOut = document.getElementById('devProfileSignedOut');
  const signedIn = document.getElementById('devProfileSignedIn');

  if (user) {
    const name = (user.user_metadata && user.user_metadata.display_name) || user.email.split('@')[0];
    if (authBtn) authBtn.textContent = name;
    signedOut.classList.add('hidden');
    signedIn.classList.remove('hidden');
    document.getElementById('devSignedEmail').textContent = user.email;
    await loadDeveloperGames(user);
  } else {
    if (authBtn) authBtn.textContent = 'Login';
    signedOut.classList.remove('hidden');
    signedIn.classList.add('hidden');
  }

  // Auth buttons
  document.getElementById('devSignInBtn').onclick = async () => {
    const email = document.getElementById('devEmailInput').value.trim();
    const pass = document.getElementById('devPasswordInput').value;
    const msg = document.getElementById('devAuthStatus');
    try {
      msg.textContent = 'Signing in...';
      await window.HIDAMES_AUTH.signIn(email, pass);
      window.location.reload();
    } catch (err) {
      msg.textContent = err.message;
    }
  };

  document.getElementById('devSignUpBtn').onclick = async () => {
    const name = document.getElementById('devNameInput').value.trim();
    const email = document.getElementById('devEmailInput').value.trim();
    const pass = document.getElementById('devPasswordInput').value;
    const msg = document.getElementById('devAuthStatus');
    try {
      msg.textContent = 'Registering developer account...';
      await window.HIDAMES_AUTH.signUp(email, pass, name || 'Developer');
      msg.textContent = 'Developer account created! Check your inbox if email verification is enabled.';
    } catch (err) {
      msg.textContent = err.message;
    }
  };

  document.getElementById('devSignOutBtn').onclick = async () => {
    await window.HIDAMES_AUTH.signOut();
    window.location.reload();
  };

  document.getElementById('refreshDevGamesBtn').onclick = () => {
    if (user) loadDeveloperGames(user);
  };

  // Game Submission Handler
  const form = document.getElementById('submitGameForm');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const msg = document.getElementById('submitStatusMsg');

    if (!configured) {
      msg.textContent = 'Supabase backend is not configured.';
      return;
    }
    const activeUser = await window.HIDAMES_AUTH.getUser();
    if (!activeUser) {
      msg.textContent = 'Please sign in under the Profile tab first.';
      return;
    }

    const sb = window.HIDAMES_AUTH.getClient();
    const hosting = document.getElementById('subHostingMethod').value;
    const title = document.getElementById('subTitle').value.trim();
    const category = document.getElementById('subCategory').value;
    const description = document.getElementById('subDesc').value.trim();
    const instructions = document.getElementById('subInstructions').value.trim();
    const devName = document.getElementById('subDevName').value.trim();
    const mobileCompat = document.getElementById('subMobileCompat').checked;
    const thumbFile = document.getElementById('subThumbFile').files[0];

    try {
      msg.textContent = 'Validating and uploading submission...';
      let thumbnailUrl = '';
      if (thumbFile) {
        const ext = thumbFile.name.split('.').pop().toLowerCase();
        const path = `${activeUser.id}/${Date.now()}.${ext}`;
        const { error: upErr } = await sb.storage.from('game-thumbnails').upload(path, thumbFile);
        if (upErr) throw upErr;
        const { data: pub } = sb.storage.from('game-thumbnails').getPublicUrl(path);
        thumbnailUrl = pub.publicUrl;
      }

      let gameUrl = '';
      if (hosting === 'zip') {
        const zipFile = document.getElementById('subZipFile').files[0];
        if (!zipFile || !zipFile.name.toLowerCase().endsWith('.zip')) {
          throw new Error('Please attach a valid .zip HTML5 game build.');
        }
        if (zipFile.size > 25 * 1024 * 1024) {
          throw new Error('ZIP file must be 25 MB or smaller.');
        }
        const zipPath = `${activeUser.id}/${Date.now()}-${zipFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error: zErr } = await sb.storage.from('game-uploads').upload(zipPath, zipFile);
        if (zErr) throw zErr;
        gameUrl = zipPath;
      } else {
        gameUrl = document.getElementById('subGameUrl').value.trim();
        if (!gameUrl.startsWith('https://')) {
          throw new Error('External game URL must start with https://');
        }
      }

      const { error: insErr } = await sb.from('games').insert({
        developer_id: activeUser.id,
        developer_name: devName,
        title,
        description,
        instructions,
        category,
        thumbnail_url: thumbnailUrl,
        hosting_method: hosting,
        game_url: gameUrl,
        mobile_compatible: mobileCompat,
        status: 'pending'
      });
      if (insErr) throw insErr;

      msg.textContent = 'Submitted! Your game is now Pending Admin Review.';
      form.reset();
      await loadDeveloperGames(activeUser);
    } catch (err) {
      msg.textContent = err.message || 'Submission failed.';
    }
  };
}

async function loadDeveloperGames(user) {
  const sb = window.HIDAMES_AUTH.getClient();
  if (!sb) return;

  const { data, error } = await sb
    .from('games')
    .select('*')
    .eq('developer_id', user.id)
    .order('created_at', { ascending: false });

  if (error || !Array.isArray(data)) return;

  document.getElementById('kpiTotal').textContent = data.length;
  document.getElementById('kpiApproved').textContent = data.filter(g => g.status === 'approved').length;
  document.getElementById('kpiPending').textContent = data.filter(g => g.status === 'pending').length;
  document.getElementById('kpiRejected').textContent = data.filter(g => g.status === 'rejected' || g.status === 'changes_requested').length;

  const html = data.length === 0
    ? '<p class="muted-empty">No games submitted yet. Click "+ Submit Your Game" to publish your first title.</p>'
    : data.map(g => `
      <div class="dev-game-row">
        <div class="dev-game-left">
          <img class="dev-game-thumb" src="${g.thumbnail_url || ''}" alt="${g.title}">
          <div>
            <div class="dev-game-title">${g.title}</div>
            <div class="dev-game-meta">${g.category} • ${g.hosting_method.toUpperCase()} • ${new Date(g.created_at).toLocaleDateString()}</div>
            ${g.admin_feedback ? `<div class="dev-game-feedback">Admin Feedback: ${g.admin_feedback}</div>` : ''}
          </div>
        </div>
        <div class="dev-game-actions">
          <span class="status-pill status-${g.status}">${g.status.replace('_', ' ')}</span>
          ${g.status === 'approved' ? `<a href="play.html?id=comm-${g.id}" class="btn-outline">Play</a>` : ''}
        </div>
      </div>
    `).join('');

  document.getElementById('overviewGamesList').innerHTML = html;
  document.getElementById('allDevGamesList').innerHTML = html;

  const feed = document.getElementById('devHistoryFeed');
  feed.innerHTML = data.slice(0, 5).map(g =>
    `<div><strong style="color:#fff;">${g.title}</strong> — ${g.status}</div>`
  ).join('') || '<p class="muted-empty">No recent activity.</p>';
}
