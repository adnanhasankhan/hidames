/* ==========================================================================
   HIDAMES PRIVATE ADMIN DASHBOARD CONTROLLER
   - Enforces server-side Supabase Auth + profiles.role === 'admin'
   - Complete CRUD, Thumbnail Upload, GameMonetize Bulk Import, Categories
   - Strict duplicate prevention, HTML escaping & real play counts
   ========================================================================== */

(function () {
  let sb = null;
  let adminUser = null;
  let allGames = [];
  let categories = [];
  let users = [];
  let currentPage = 1;
  const PAGE_SIZE = 20;
  let pendingDeleteId = null;
  let bulkCancelRequested = false;

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeThumb(url) {
    const u = String(url || '').trim();
    return u.startsWith('https://') || u.startsWith('data:image/')
      ? esc(u)
      : esc(window.HIDAMES_CATALOG.FALLBACK_THUMB);
  }

  function showAccessDenied(reasonText) {
    document.getElementById('adminAuthGate').classList.add('hidden');
    document.getElementById('adminApp').classList.add('hidden');
    const deniedEl = document.getElementById('adminAccessDenied');
    deniedEl.classList.remove('hidden');
    const reasonEl = document.getElementById('accessDeniedReason');
    if (reasonEl && reasonText) {
      reasonEl.textContent = reasonText;
    }
    const deniedLogoutBtn = document.getElementById('deniedLogoutBtn');
    if (deniedLogoutBtn) {
      deniedLogoutBtn.onclick = async () => {
        await window.HIDAMES_AUTH.signOut();
        window.location.replace('login.html');
      };
    }
  }

  async function verifyAdminServerSide(session) {
    if (!session || !session.access_token) {
      return { ok: false, status: 401, reason: 'unauthenticated' };
    }
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${session.access_token}`
        },
        cache: 'no-store'
      });
      if (res.status === 404 || res.status === 405) {
        // Fallback for local static previews without Vercel serverless functions
        const localCheck = await window.HIDAMES_AUTH.isAdmin();
        return {
          ok: localCheck.ok,
          status: localCheck.ok ? 200 : (localCheck.reason === 'unauthenticated' ? 401 : 403),
          reason: localCheck.reason,
          error: localCheck.error,
          user: localCheck.user
        };
      }
      const payload = await res.json().catch(() => ({}));
      return {
        ok: res.ok && payload.ok === true,
        status: res.status,
        reason: payload.reason || (res.status === 401 ? 'unauthenticated' : 'forbidden'),
        error: payload.error || ''
      };
    } catch (err) {
      // Fallback to Supabase RPC check if endpoint is unreachable
      const localCheck = await window.HIDAMES_AUTH.isAdmin();
      return {
        ok: localCheck.ok,
        status: localCheck.ok ? 200 : (localCheck.reason === 'unauthenticated' ? 401 : 403),
        reason: localCheck.reason,
        error: localCheck.error,
        user: localCheck.user
      };
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await window.HIDAMES_AUTH.ensureConfig();
    const session = await window.HIDAMES_AUTH.getSession();

    // 1. Unauthenticated visitors -> redirect to admin login page
    if (!session || !session.user) {
      window.location.replace('login.html');
      return;
    }

    // 2. Server-side JWT + database is_admin() verification
    const verified = await verifyAdminServerSide(session);
    if (!verified.ok) {
      if (verified.status === 401 || verified.reason === 'unauthenticated') {
        window.location.replace('login.html');
        return;
      }
      // 3. Authenticated non-admin -> render explicit 403 Access Denied view
      showAccessDenied(
        verified.error || 'Access denied: your account does not have administrator privileges.'
      );
      return;
    }

    sb = window.HIDAMES_AUTH.getClient();
    adminUser = session.user;
    document.getElementById('adminUserEmail').textContent = adminUser.email;
    document.getElementById('adminAuthGate').classList.add('hidden');
    document.getElementById('adminAccessDenied').classList.add('hidden');
    document.getElementById('adminApp').classList.remove('hidden');

    bindUIEvents();
    await refreshAll();
  });

  function showToast(msg, isError = false) {
    const t = document.getElementById('adminToast');
    t.textContent = msg;
    t.classList.toggle('error', isError);
    t.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add('hidden'), 3600);
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `game-${Date.now()}`;
  }

  function isDuplicateGame(slug, gameUrl, excludeId = null) {
    const normSlug = slugify(slug);
    const normUrl = String(gameUrl || '').trim().toLowerCase();
    return allGames.find(g => {
      if (excludeId && g.id === excludeId) return false;
      const gUrl = String(g.game_url || '').trim().toLowerCase();
      return (g.slug && g.slug.toLowerCase() === normSlug) || (normUrl && gUrl === normUrl);
    });
  }

  window.switchAdminView = function (view) {
    const titles = {
      dashboard: 'Dashboard Overview',
      games: 'Game Management',
      gamemonetize: 'GameMonetize Integration',
      categories: 'Manage Categories',
      users: 'Users & Roles'
    };
    document.getElementById('topbarTitle').textContent = titles[view] || 'Admin';
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    document.querySelectorAll('.admin-view').forEach(sec => {
      sec.classList.toggle('hidden', sec.id !== `view-${view}`);
    });
    document.getElementById('adminSidebar').classList.remove('open');
  };

  function bindUIEvents() {
    document.querySelectorAll('.sidebar-nav .nav-item').forEach(btn => {
      btn.addEventListener('click', () => switchAdminView(btn.dataset.view));
    });

    document.getElementById('mobileNavToggle').addEventListener('click', () => {
      document.getElementById('adminSidebar').classList.toggle('open');
    });

    document.getElementById('adminLogoutBtn').addEventListener('click', async () => {
      await window.HIDAMES_AUTH.signOut();
      window.location.replace('login.html');
    });

    document.getElementById('refreshAllBtn').addEventListener('click', refreshAll);
    document.getElementById('openAddGameBtn').addEventListener('click', () => openGameModal(null));
    document.getElementById('closeGameModalBtn').addEventListener('click', closeGameModal);
    document.getElementById('cancelGameModalBtn').addEventListener('click', closeGameModal);

    document.getElementById('fTitle').addEventListener('input', (e) => {
      if (!document.getElementById('editGameId').value) {
        document.getElementById('fSlug').value = slugify(e.target.value);
      }
    });

    document.getElementById('adminGameForm').addEventListener('submit', handleSaveGame);
    document.getElementById('gmQuickAddForm').addEventListener('submit', handleGmQuickAdd);
    document.getElementById('loadGmFeedBtn').addEventListener('click', loadGameMonetizeFeed);
    document.getElementById('nextGmPageBtn').addEventListener('click', () => {
      const pageInput = document.getElementById('gmFeedPage');
      pageInput.value = String(Math.max(1, Number(pageInput.value) || 1) + 1);
      loadGameMonetizeFeed();
    });
    document.getElementById('importAllGmBtn').addEventListener('click', importAllNewFromFeed);
    document.getElementById('bulkImport500Btn').addEventListener('click', runBulkImportGames);
    document.getElementById('bulkCancelBtn').addEventListener('click', () => {
      bulkCancelRequested = true;
      document.getElementById('bulkCancelBtn').disabled = true;
    });
    document.getElementById('addCategoryForm').addEventListener('submit', handleAddCategory);
    document.getElementById('refreshUsersBtn').addEventListener('click', fetchUsers);
    ['adminUsersSearch', 'adminUsersRoleFilter'].forEach(id => {
      document.getElementById(id).addEventListener('input', renderUsersList);
    });

    // Search / Filter / Sort / Pagination
    ['adminSearchInput', 'adminCatFilter', 'adminStatusFilter', 'adminSortSelect'].forEach(id => {
      document.getElementById(id).addEventListener('input', () => {
        currentPage = 1;
        renderGamesTable();
      });
    });

    document.getElementById('prevPageBtn').addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        renderGamesTable();
      }
    });
    document.getElementById('nextPageBtn').addEventListener('click', () => {
      currentPage++;
      renderGamesTable();
    });

    // Delete modal
    document.getElementById('cancelDeleteBtn').addEventListener('click', () => {
      pendingDeleteId = null;
      document.getElementById('deleteConfirmModal').classList.add('hidden');
    });
    document.getElementById('confirmDeleteBtn').addEventListener('click', executeDeleteGame);

    // Sandbox preview modal
    document.getElementById('closeSandboxBtn').addEventListener('click', () => {
      document.getElementById('sandboxFrame').src = 'about:blank';
      document.getElementById('sandboxPreviewModal').classList.add('hidden');
    });
  }

  async function refreshAll() {
    await Promise.all([fetchCategories(), fetchGames(), fetchUsers()]);
    renderDashboard();
    renderGamesTable();
    renderCategoriesList();
  }

  async function fetchCategories() {
    const { data, error } = await sb
      .from('game_categories')
      .select('*')
      .order('display_order', { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      categories = data;
    } else {
      if (error) showToast(`Categories error: ${error.message}`, true);
      categories = window.HIDAMES_CATALOG.CATEGORIES.map((c, idx) => ({
        slug: c.slug, name: c.name, icon: c.icon, display_order: idx + 1
      }));
    }

    const opts = categories.map(c => `<option value="${esc(c.slug)}">${esc(c.icon || '')} ${esc(c.name)}</option>`).join('');
    document.getElementById('fCategory').innerHTML = opts;
    document.getElementById('gmCategory').innerHTML = opts;
    document.getElementById('adminCatFilter').innerHTML = `<option value="all">All Categories</option>${opts}`;
  }

  async function fetchGames() {
    const collected = [];
    const CHUNK = 1000;
    let offset = 0;

    while (offset < 5000) {
      const { data, error } = await sb
        .from('games')
        .select('*')
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false })
        .range(offset, offset + CHUNK - 1);

      if (error) {
        showToast(`Error loading games: ${error.message}`, true);
        allGames = collected;
        return;
      }
      if (!Array.isArray(data) || data.length === 0) break;
      collected.push(...data);
      if (data.length < CHUNK) break;
      offset += CHUNK;
    }

    allGames = collected;
  }

  function renderDashboard() {
    const total = allGames.length;
    const published = allGames.filter(g => g.status === 'approved').length;
    const drafts = allGames.filter(g => g.status === 'draft' || g.status === 'pending').length;
    const featured = allGames.filter(g => g.is_featured).length;

    document.getElementById('statTotal').textContent = total;
    document.getElementById('statPublished').textContent = published;
    document.getElementById('statDraft').textContent = drafts;
    document.getElementById('statFeatured').textContent = featured;

    const recent = [...allGames]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 5);

    document.getElementById('recentGamesList').innerHTML = recent.length === 0
      ? '<p class="empty-msg">No games in database yet. Use GameMonetize Import or "+ Add Game".</p>'
      : recent.map(g => renderGameRowHtml(g, true)).join('');

    const counts = {};
    allGames.forEach(g => {
      counts[g.category] = (counts[g.category] || 0) + 1;
    });
    const maxCount = Math.max(1, ...Object.values(counts));

    const statsEl = document.getElementById('categoryStatsList');
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    statsEl.innerHTML = entries.length === 0
      ? '<p class="empty-msg">Category stats appear once games are added.</p>'
      : entries.map(([slug, count]) => `
        <div class="cat-stat-row">
          <div class="cat-stat-top">
            <span>${esc(slug)}</span>
            <span style="color:var(--gold);">${count}</span>
          </div>
          <div class="cat-bar-track">
            <div class="cat-bar-fill" style="width:${(count / maxCount) * 100}%"></div>
          </div>
        </div>
      `).join('');
  }

  function renderGamesTable() {
    const q = document.getElementById('adminSearchInput').value.trim().toLowerCase();
    const cat = document.getElementById('adminCatFilter').value;
    const st = document.getElementById('adminStatusFilter').value;
    const sort = document.getElementById('adminSortSelect').value;

    let list = allGames.filter(g => {
      const mQ = !q || String(g.title || '').toLowerCase().includes(q) || String(g.slug || '').toLowerCase().includes(q) || String(g.description || '').toLowerCase().includes(q);
      const mC = cat === 'all' || g.category === cat;
      const mS = st === 'all' || g.status === st;
      return mQ && mC && mS;
    });

    if (sort === 'newest') {
      list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    } else if (sort === 'title') {
      list.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    } else {
      list.sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    }

    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    const slice = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    document.getElementById('adminPageInfo').textContent = `Page ${currentPage} of ${totalPages} (${list.length} games)`;
    document.getElementById('prevPageBtn').disabled = currentPage <= 1;
    document.getElementById('nextPageBtn').disabled = currentPage >= totalPages;

    const container = document.getElementById('adminGamesTable');
    container.innerHTML = slice.length === 0
      ? '<p class="empty-msg">No games matched your current filters.</p>'
      : slice.map(g => renderGameRowHtml(g, false)).join('');
  }

  function renderGameRowHtml(g, compact) {
    const isPub = g.status === 'approved';
    const playsText = Number(g.plays || 0) > 0 ? ` • ${Number(g.plays)} plays` : '';
    const idAttr = esc(g.id);
    return `
      <div class="admin-game-row">
        <div class="game-row-info">
          <img class="game-row-thumb" src="${safeThumb(g.thumbnail_url)}" alt="${esc(g.title)}" loading="lazy" onerror="this.onerror=null;this.src=window.HIDAMES_CATALOG.FALLBACK_THUMB;">
          <div>
            <div class="game-row-title">${esc(g.title)} ${g.is_featured ? '★' : ''} ${g.is_popular ? '🔥' : ''}</div>
            <div class="game-row-meta">
              ${esc(g.category)} • ${esc(g.source || 'community')} • Order: ${Number(g.display_order || 0)}${playsText}
            </div>
          </div>
        </div>
        <div class="game-row-actions">
          <span class="pill pill-${esc(g.status)}">${isPub ? 'Published' : esc(g.status)}</span>
          ${!compact ? `
            <button type="button" class="btn-outline" onclick="adminTogglePublish('${idAttr}', '${isPub ? 'draft' : 'approved'}')">${isPub ? 'Unpublish' : 'Publish'}</button>
            <button type="button" class="btn-outline" onclick="adminToggleFeatured('${idAttr}', ${!g.is_featured})">${g.is_featured ? 'Unfeature' : 'Feature'}</button>
            <button type="button" class="btn-outline" onclick="adminTogglePopular('${idAttr}', ${!g.is_popular})">${g.is_popular ? 'Unmark Hot' : 'Mark Hot'}</button>
            <button type="button" class="btn-outline" onclick="adminPreviewById('${idAttr}')">Preview</button>
            <button type="button" class="btn-outline" onclick="adminEditGame('${idAttr}')">Edit</button>
            <button type="button" class="btn-danger" onclick="adminAskDeleteById('${idAttr}')">Delete</button>
          ` : `
            <button type="button" class="btn-outline" onclick="adminEditGame('${idAttr}')">Edit</button>
          `}
        </div>
      </div>
    `;
  }

  function openGameModal(game) {
    document.getElementById('gameModalTitle').textContent = game ? 'Edit Game' : 'Add New Game';
    document.getElementById('editGameId').value = game ? game.id : '';
    document.getElementById('fTitle').value = game ? game.title : '';
    document.getElementById('fSlug').value = game ? (game.slug || slugify(game.title)) : '';
    document.getElementById('fCategory').value = game ? game.category : (categories[0] ? categories[0].slug : 'arcade');
    document.getElementById('fSource').value = game ? (game.source || 'community') : 'community';
    document.getElementById('fDesc').value = game ? game.description : '';
    document.getElementById('fHosting').value = game ? (game.hosting_method || 'iframe') : 'iframe';
    document.getElementById('fOrder').value = game ? (game.display_order || 0) : 0;
    document.getElementById('fGameUrl').value = game ? game.game_url : '';
    document.getElementById('fThumbUrl').value = game ? (game.thumbnail_url || '') : '';
    document.getElementById('fThumbFile').value = '';
    document.getElementById('fStatus').value = game ? game.status : 'approved';
    document.getElementById('fFeatured').checked = game ? Boolean(game.is_featured) : false;
    document.getElementById('fPopular').checked = game ? Boolean(game.is_popular) : false;

    document.getElementById('gameFormModal').classList.remove('hidden');
  }

  function closeGameModal() {
    document.getElementById('gameFormModal').classList.add('hidden');
  }

  async function uploadThumbnailIfAny(file) {
    if (!file) return null;
    const ext = file.name.split('.').pop().toLowerCase();
    const path = `${adminUser.id}/${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('game-thumbnails').upload(path, file);
    if (error) throw error;
    const { data } = sb.storage.from('game-thumbnails').getPublicUrl(path);
    return data.publicUrl;
  }

  async function handleSaveGame(e) {
    e.preventDefault();
    const btn = document.getElementById('saveGameBtn');
    btn.disabled = true;

    try {
      const editId = document.getElementById('editGameId').value;
      const title = document.getElementById('fTitle').value.trim();
      const slug = slugify(document.getElementById('fSlug').value || title);
      const gameUrl = document.getElementById('fGameUrl').value.trim();
      const hosting = document.getElementById('fHosting').value;

      if (hosting === 'iframe' && !gameUrl.startsWith('https://')) {
        throw new Error('External game embed URL must start with https://');
      }

      const dup = isDuplicateGame(slug, gameUrl, editId || null);
      if (dup) {
        throw new Error(`Duplicate entry detected: "${dup.title}" already uses this slug or URL.`);
      }

      const thumbFile = document.getElementById('fThumbFile').files[0];
      let thumbnailUrl = document.getElementById('fThumbUrl').value.trim();
      if (thumbFile) {
        thumbnailUrl = await uploadThumbnailIfAny(thumbFile);
      }

      const payload = {
        title,
        slug,
        category: document.getElementById('fCategory').value,
        source: document.getElementById('fSource').value,
        description: document.getElementById('fDesc').value.trim(),
        hosting_method: hosting,
        display_order: Number(document.getElementById('fOrder').value) || 0,
        game_url: gameUrl,
        thumbnail_url: thumbnailUrl,
        status: document.getElementById('fStatus').value,
        is_featured: document.getElementById('fFeatured').checked,
        is_popular: document.getElementById('fPopular').checked,
        updated_at: new Date().toISOString()
      };

      if (!editId) {
        payload.developer_id = adminUser.id;
        payload.developer_name = payload.source === 'hidames'
          ? 'HIDAMES'
          : (payload.source === 'gamemonetize' ? 'GameMonetize' : 'HIDAMES Admin');
      }

      const { error } = editId
        ? await sb.from('games').update(payload).eq('id', editId)
        : await sb.from('games').insert(payload);

      if (error) throw error;

      closeGameModal();
      showToast(editId ? 'Game updated successfully!' : 'Game added successfully!');
      await refreshAll();
    } catch (err) {
      showToast(err.message || 'Failed to save game', true);
    } finally {
      btn.disabled = false;
    }
  }

  // Global row actions
  window.adminEditGame = function (id) {
    const g = allGames.find(x => x.id === id);
    if (g) openGameModal(g);
  };

  window.adminTogglePublish = async function (id, nextStatus) {
    const { error } = await sb.from('games').update({ status: nextStatus, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) showToast(error.message, true);
    else {
      showToast(nextStatus === 'approved' ? 'Game published!' : 'Game moved to draft.');
      await refreshAll();
    }
  };

  window.adminToggleFeatured = async function (id, nextVal) {
    const { error } = await sb.from('games').update({ is_featured: nextVal, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) showToast(error.message, true);
    else {
      showToast(nextVal ? 'Added to Featured!' : 'Removed from Featured.');
      await refreshAll();
    }
  };

  window.adminTogglePopular = async function (id, nextVal) {
    const { error } = await sb.from('games').update({ is_popular: nextVal, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) showToast(error.message, true);
    else {
      showToast(nextVal ? 'Marked as Popular / Hot!' : 'Unmarked from Popular.');
      await refreshAll();
    }
  };

  window.adminPreviewById = function (id) {
    const g = allGames.find(x => x.id === id);
    if (!g) return;
    let previewUrl = '';
    if (g.hosting_method === 'internal') {
      const clean = String(g.game_url || '').replace(/^\/+/, '');
      if (/^[a-z0-9_-]+\.html$/i.test(clean)) previewUrl = `../${clean}`;
    } else if (String(g.game_url || '').startsWith('https://')) {
      previewUrl = g.game_url;
    }
    if (!previewUrl) {
      showToast('Invalid or unsupported preview URL (HTTPS required).', true);
      return;
    }
    document.getElementById('sandboxTitle').textContent = `Isolated Preview: ${g.title}`;
    document.getElementById('sandboxFrame').src = previewUrl;
    document.getElementById('sandboxPreviewModal').classList.remove('hidden');
  };

  window.adminAskDeleteById = function (id) {
    const g = allGames.find(x => x.id === id);
    if (!g) return;
    pendingDeleteId = id;
    document.getElementById('deleteConfirmText').textContent = `Are you sure you want to permanently delete "${g.title}"?`;
    document.getElementById('deleteConfirmModal').classList.remove('hidden');
  };

  async function executeDeleteGame() {
    if (!pendingDeleteId) return;
    const { error } = await sb.from('games').delete().eq('id', pendingDeleteId);
    document.getElementById('deleteConfirmModal').classList.add('hidden');
    pendingDeleteId = null;

    if (error) showToast(error.message, true);
    else {
      showToast('Game deleted.');
      await refreshAll();
    }
  }

  // GameMonetize Manual Add
  async function handleGmQuickAdd(e) {
    e.preventDefault();
    const title = document.getElementById('gmTitle').value.trim();
    const embedUrl = document.getElementById('gmEmbedUrl').value.trim();
    const thumbUrl = document.getElementById('gmThumbUrl').value.trim();
    const slug = slugify(title);

    if (!embedUrl.startsWith('https://') || !thumbUrl.startsWith('https://')) {
      showToast('Embed URL and Thumbnail URL must start with https://', true);
      return;
    }

    const dup = isDuplicateGame(slug, embedUrl);
    if (dup) {
      showToast(`Duplicate skipped: "${dup.title}" is already in your database.`, true);
      return;
    }

    const { error } = await sb.from('games').insert({
      developer_id: adminUser.id,
      developer_name: 'GameMonetize',
      title,
      slug,
      category: document.getElementById('gmCategory').value,
      source: 'gamemonetize',
      hosting_method: 'iframe',
      game_url: embedUrl,
      thumbnail_url: thumbUrl,
      description: document.getElementById('gmDesc').value.trim(),
      status: document.getElementById('gmPublishNow').checked ? 'approved' : 'draft',
      is_featured: document.getElementById('gmFeaturedNow').checked
    });

    if (error) showToast(error.message, true);
    else {
      e.target.reset();
      showToast('GameMonetize game saved!');
      await refreshAll();
    }
  }

  // GameMonetize Official Feed Importer
  function buildGmRowPayload(item) {
    const slug = slugify(item.title);
    const catSlug = window.HIDAMES_CATALOG.slugifyCategory(item.category, item.tags, item.title);
    const tagList = String(item.tags || '')
      .split(',')
      .map(t => t.trim().toLowerCase())
      .filter(Boolean);

    return {
      developer_id: adminUser.id,
      developer_name: 'GameMonetize',
      title: String(item.title || 'GameMonetize Game').trim(),
      slug,
      category: catSlug,
      source: 'gamemonetize',
      hosting_method: 'iframe',
      game_url: item.url,
      thumbnail_url: item.thumb || '',
      description: String(item.description || 'Play directly in your browser on HIDAMES.').trim(),
      instructions: String(item.instructions || 'Use mouse, keyboard, or touch controls shown in-game.').trim(),
      mobile_compatible: true,
      metadata: {
        provider_id: item.id || null,
        width: Number(item.width) || 800,
        height: Number(item.height) || 600,
        tags: tagList
      },
      status: 'approved'
    };
  }

  let _lastLoadedUrlSet = new Set();

  async function loadGameMonetizeFeed() {
    const listEl = document.getElementById('gmFeedImportList');
    const summaryEl = document.getElementById('gmFeedSummary');
    const diagEl = document.getElementById('gmFeedDiagnostics');
    const importAllBtn = document.getElementById('importAllGmBtn');

    importAllBtn.classList.add('hidden');
    summaryEl.textContent = '';
    diagEl.classList.add('hidden');
    listEl.innerHTML = '<p class="empty-msg">Fetching fresh GameMonetize feed (no cache)...</p>';

    const endpoint = (document.getElementById('gmFeedEndpoint') && document.getElementById('gmFeedEndpoint').value) || 'auto';
    const category = (document.getElementById('gmFeedCategory') && document.getElementById('gmFeedCategory').value) || 'All';
    const sort = document.getElementById('gmFeedSort').value;
    const type = document.getElementById('gmFeedType').value;
    const num = document.getElementById('gmFeedNum').value;
    const page = Math.max(1, Number(document.getElementById('gmFeedPage').value) || 1);
    const q = document.getElementById('gmFeedSearch').value.trim();

    const params = new URLSearchParams({
      sort,
      type,
      num,
      page: String(page),
      fresh: '1',
      _t: String(Date.now())
    });
    if (endpoint === 'rss') params.set('endpoint', 'rss');
    if (category && category !== 'All') params.set('category', category);
    if (q) params.set('q', q);

    try {
      const apiUrl = `${window.HIDAMES_CONFIG.GAMEMONETIZE_API}?${params.toString()}`;
      console.log('[Admin GM] Requesting:', apiUrl);
      const res = await fetch(apiUrl, { cache: 'no-store' });
      const data = await res.json();
      console.log('[Admin GM] Response meta:', {
        configured: data.configured,
        requestUrl: data.requestUrl,
        rawCount: data.rawCount,
        count: data.count,
        duplicatesRemoved: data.duplicatesRemoved,
        skippedInvalid: data.skippedInvalid,
        totalCount: data.totalCount,
        hasPaginationMeta: data.hasPaginationMeta
      });

      if (!data.configured) {
        listEl.innerHTML = '<p class="empty-msg">GAMEMONETIZE_FEED_URL is not configured in Vercel Environment Variables yet. Add it, Save, and Redeploy.</p>';
        return;
      }

      diagEl.classList.remove('hidden');
      diagEl.innerHTML = `
        <strong>Upstream URL:</strong> ${esc(data.requestUrl || '—')}<br>
        <strong>Endpoint:</strong> ${esc(data.feedEndpoint || '—')} | <strong>Fresh (no cache):</strong> ${data.fresh ? 'Yes' : 'No'} | <strong>Raw returned:</strong> ${Number(data.rawCount ?? 0)} | <strong>Unique valid:</strong> ${Number(data.count ?? 0)} | <strong>Duplicates removed:</strong> ${Number(data.duplicatesRemoved ?? 0)} | <strong>Skipped invalid:</strong> ${Number(data.skippedInvalid ?? 0)} | <strong>Provider totalCount:</strong> ${data.totalCount !== null && data.totalCount !== undefined ? Number(data.totalCount) : 'Not provided by GameMonetize'}
      `;

      if (data.error) {
        listEl.innerHTML = `<p class="empty-msg">${esc(data.error)}</p>`;
        return;
      }

      const feedGames = Array.isArray(data.games) ? data.games : [];
      if (feedGames.length === 0) {
        listEl.innerHTML = '<p class="empty-msg">Feed returned 0 matching games.</p>';
        return;
      }

      const currentUrlSet = new Set(feedGames.map(g => String(g.url || '').toLowerCase()));
      let sameAsPrevCount = 0;
      if (_lastLoadedUrlSet.size > 0) {
        currentUrlSet.forEach(u => { if (_lastLoadedUrlSet.has(u)) sameAsPrevCount++; });
      }
      const repeatWarning = (_lastLoadedUrlSet.size > 0 && sameAsPrevCount === currentUrlSet.size)
        ? ' • ⚠️ Same set as previous load! Try switching Endpoint to "RSS/JSON Feed" + picking a different Category, or use "⚡ Import Best Games Now".'
        : '';
      _lastLoadedUrlSet = currentUrlSet;

      window._gmFeedCache = feedGames;
      const newCount = feedGames.filter(item => !isDuplicateGame(slugify(item.title), item.url)).length;
      summaryEl.textContent = `Showing ALL ${feedGames.length} fetched games • ${newCount} new ready to import • ${feedGames.length - newCount} already in database${repeatWarning}`;
      if (newCount > 0) importAllBtn.classList.remove('hidden');

      // Display EVERY fetched record (never truncated at 60)
      listEl.innerHTML = feedGames.map((item, idx) => {
        const exists = Boolean(isDuplicateGame(slugify(item.title), item.url));
        const mappedCat = window.HIDAMES_CATALOG.normalizeCategoryName(
          window.HIDAMES_CATALOG.slugifyCategory(item.category, item.tags, item.title)
        );
        return `
          <div class="admin-game-row">
            <div class="game-row-info">
              <img class="game-row-thumb" src="${safeThumb(item.thumb)}" alt="${esc(item.title)}" loading="lazy" onerror="this.onerror=null;this.src=window.HIDAMES_CATALOG.FALLBACK_THUMB;">
              <div>
                <div class="game-row-title">${idx + 1}. ${esc(item.title)}</div>
                <div class="game-row-meta">${esc(item.category || 'Arcade')} → ${esc(mappedCat)}</div>
              </div>
            </div>
            <div class="game-row-actions">
              ${exists
                ? '<span class="pill pill-approved">Already Imported</span>'
                : `<button type="button" class="btn-gold" onclick="importGmFromFeed(${idx})">+ Import &amp; Publish</button>`
              }
            </div>
          </div>
        `;
      }).join('');
    } catch (err) {
      listEl.innerHTML = `<p class="empty-msg">Failed to load feed: ${esc(err.message)}</p>`;
    }
  }

  window.importGmFromFeed = async function (idx) {
    const item = window._gmFeedCache && window._gmFeedCache[idx];
    if (!item) return;

    const payload = buildGmRowPayload(item);
    if (isDuplicateGame(payload.slug, payload.game_url)) {
      showToast('Already imported — skipped duplicate.');
      return;
    }

    const { error } = await sb.from('games').insert(payload);
    if (error) showToast(error.message, true);
    else {
      showToast(`Imported "${item.title}"!`);
      await refreshAll();
      await loadGameMonetizeFeed();
    }
  };

  async function importAllNewFromFeed() {
    const cache = window._gmFeedCache || [];
    const newPayloads = [];
    const seenSlugs = new Set();
    const seenUrls = new Set();

    for (const item of cache) {
      const payload = buildGmRowPayload(item);
      if (isDuplicateGame(payload.slug, payload.game_url)) continue;
      if (seenSlugs.has(payload.slug) || seenUrls.has(payload.game_url.toLowerCase())) continue;
      seenSlugs.add(payload.slug);
      seenUrls.add(payload.game_url.toLowerCase());
      newPayloads.push(payload);
    }

    if (newPayloads.length === 0) {
      showToast('All loaded games are already in your database.');
      return;
    }

    const btn = document.getElementById('importAllGmBtn');
    btn.disabled = true;
    btn.textContent = `Importing ${newPayloads.length}...`;

    try {
      const { error } = await sb.from('games').insert(newPayloads);
      if (error) throw error;
      showToast(`Imported & published ${newPayloads.length} games!`);
      await refreshAll();
      await loadGameMonetizeFeed();
    } catch (err) {
      showToast(`Bulk import error: ${err.message}`, true);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Import All New';
    }
  }

  // Multi-strategy Bulk Importer (100 / 250 / 500 / 1000 genuine unique GameMonetize games)
  // Strategy 1: Fresh paginated requests on primary GAMEMONETIZE_FEED_URL (num=100, page=1..N)
  // Strategy 2 (auto-fallback if feed.php repeats the same page or caps at 60):
  //   Official rss.gamemonetize.com/rssfeed.php?format=json across categories & popularity sorts
  async function runBulkImportGames() {
    const targetCount = Math.max(50, Math.min(1000, Number(document.getElementById('gmBulkTarget').value) || 500));
    const sort = document.getElementById('gmBulkSort').value || 'popular';
    const type = document.getElementById('gmBulkType').value || 'html5';
    const markTopPopular = document.getElementById('gmBulkMarkPopular').checked;

    const btn = document.getElementById('bulkImport500Btn');
    const cancelBtn = document.getElementById('bulkCancelBtn');
    const progressWrap = document.getElementById('gmBulkProgressWrap');
    const progressFill = document.getElementById('gmBulkProgressFill');
    const statusEl = document.getElementById('gmBulkStatus');
    const logEl = document.getElementById('gmBulkLog');

    function appendLog(line) {
      console.log('[GM Bulk]', line);
      if (!logEl) return;
      const div = document.createElement('div');
      div.textContent = line;
      logEl.appendChild(div);
      logEl.scrollTop = logEl.scrollHeight;
    }

    bulkCancelRequested = false;
    btn.disabled = true;
    cancelBtn.disabled = false;
    cancelBtn.classList.remove('hidden');
    progressWrap.classList.remove('hidden');
    progressFill.style.width = '4%';
    if (logEl) logEl.innerHTML = '';
    statusEl.textContent = `Scanning existing database (${allGames.length} games)...`;

    const existingSlugs = new Set(allGames.map(g => String(g.slug || '').toLowerCase()).filter(Boolean));
    const existingUrls = new Set(allGames.map(g => String(g.game_url || '').trim().toLowerCase()).filter(Boolean));
    const seenFeedUrls = new Set();
    const hasExistingFeatured = allGames.some(g => g.is_featured);
    const hasExistingPopular = allGames.some(g => g.is_popular);
    const baseDisplayOrder = allGames.reduce((max, g) => Math.max(max, Number(g.display_order || 0)), 0);

    let totalRawFetched = 0;
    let totalImported = 0;
    let totalSkipped = 0;
    let totalFailed = 0;
    let primaryPaginationIgnored = false;

    async function processFeedItems(feedGames, label) {
      let newInBatch = 0;
      const newPayloads = [];
      for (const item of feedGames) {
        if (totalImported + newPayloads.length >= targetCount) break;
        if (!item || !item.url || !String(item.url).startsWith('https://')) {
          totalSkipped++;
          continue;
        }
        const rawUrlKey = String(item.url).trim().toLowerCase();
        if (seenFeedUrls.has(rawUrlKey)) {
          totalSkipped++;
          continue;
        }
        seenFeedUrls.add(rawUrlKey);
        newInBatch++;

        const payload = buildGmRowPayload(item);
        const urlKey = String(payload.game_url || '').trim().toLowerCase();
        if (existingSlugs.has(payload.slug) || existingUrls.has(urlKey)) {
          totalSkipped++;
          continue;
        }
        existingSlugs.add(payload.slug);
        existingUrls.add(urlKey);

        const rankIndex = totalImported + newPayloads.length;
        if (markTopPopular && rankIndex < 60 && (baseDisplayOrder === 0 || !hasExistingPopular)) {
          payload.is_popular = true;
        }
        if (!hasExistingFeatured && rankIndex < 12) {
          payload.is_featured = true;
        }
        payload.display_order = baseDisplayOrder + rankIndex + 1;
        newPayloads.push(payload);
      }

      const BATCH = 50;
      let insertedHere = 0;
      for (let i = 0; i < newPayloads.length; i += BATCH) {
        if (bulkCancelRequested) break;
        const chunk = newPayloads.slice(i, i + BATCH);
        const { error: batchErr } = await sb.from('games').insert(chunk);
        if (!batchErr) {
          insertedHere += chunk.length;
          totalImported += chunk.length;
        } else {
          for (const row of chunk) {
            const { error: singleErr } = await sb.from('games').insert(row);
            if (!singleErr) { insertedHere++; totalImported++; }
            else if (singleErr.code === '23505') totalSkipped++;
            else totalFailed++;
          }
        }
        const pct = Math.min(100, Math.round((totalImported / targetCount) * 100));
        progressFill.style.width = `${Math.max(4, pct)}%`;
        statusEl.textContent = `${totalImported}/${targetCount} new games added • ${totalSkipped} skipped • ${totalRawFetched} raw fetched`;
      }

      appendLog(`${label}: ${feedGames.length} returned, ${newInBatch} unseen URLs, ${insertedHere} inserted to DB.`);
      return newInBatch;
    }

    try {
      // Strategy 1: Primary feed.php pagination (num=100, page=1..N, fresh=1)
      const PER_PAGE = 100;
      const MAX_PAGES = Math.min(15, Math.ceil(targetCount / PER_PAGE) + 3);

      for (let page = 1; page <= MAX_PAGES; page++) {
        if (bulkCancelRequested || totalImported >= targetCount) break;
        statusEl.textContent = `Fetching primary feed page ${page} (fresh)...`;
        const params = new URLSearchParams({
          sort,
          type,
          num: String(PER_PAGE),
          page: String(page),
          fresh: '1',
          _t: String(Date.now())
        });
        const res = await fetch(`${window.HIDAMES_CONFIG.GAMEMONETIZE_API}?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json();
        if (!data.configured) throw new Error('GAMEMONETIZE_FEED_URL is not configured in Vercel Environment Variables.');
        if (data.error) throw new Error(data.error);

        const feedGames = Array.isArray(data.games) ? data.games : [];
        totalRawFetched += Number(data.rawCount || feedGames.length);
        if (feedGames.length === 0) {
          appendLog(`Primary page ${page}: 0 games returned.`);
          break;
        }

        const unseen = await processFeedItems(feedGames, `Primary p${page} (${data.feedEndpoint || 'feed'})`);
        if (page > 1 && unseen === 0) {
          primaryPaginationIgnored = true;
          appendLog('Detected primary feed repeating the same games on page > 1. Switching to official RSS/JSON category & popularity feeds...');
          break;
        }
      }

      // Strategy 2: Official rss.gamemonetize.com/rssfeed.php?format=json across categories & sorts
      if (!bulkCancelRequested && totalImported < targetCount) {
        const categoriesToSweep = [
          'All', 'Action', 'Arcade', 'Puzzle', 'Racing', 'Shooting', 'Sports',
          'Adventure', 'Girls', 'Boys', 'Soccer', 'Multiplayer', '3D',
          'Stickman', 'Hypercasual', 'Cooking', '.IO', 'Bejeweled', 'Clickers'
        ];
        const sortsToSweep = [sort, 'newest', 'mostplayed', 'hotgames', 'bestgames']
          .filter((v, i, arr) => arr.indexOf(v) === i);

        // First request: amount=All with selected sort
        for (const pop of sortsToSweep) {
          if (bulkCancelRequested || totalImported >= targetCount) break;
          statusEl.textContent = `Fetching RSS/JSON feed (All / ${pop})...`;
          const params = new URLSearchParams({
            endpoint: 'rss',
            category: 'All',
            sort: pop,
            type,
            amount: 'All',
            fresh: '1',
            _t: String(Date.now())
          });
          const res = await fetch(`${window.HIDAMES_CONFIG.GAMEMONETIZE_API}?${params.toString()}`, { cache: 'no-store' });
          const data = await res.json();
          if (data.error) {
            appendLog(`RSS All/${pop} error: ${data.error}`);
            continue;
          }
          const feedGames = Array.isArray(data.games) ? data.games : [];
          totalRawFetched += Number(data.rawCount || feedGames.length);
          if (feedGames.length > 0) {
            await processFeedItems(feedGames, `RSS All/${pop}`);
          }
        }

        // Category sweep if still below target
        for (const cat of categoriesToSweep) {
          if (bulkCancelRequested || totalImported >= targetCount) break;
          if (cat === 'All') continue;
          statusEl.textContent = `Fetching RSS/JSON category: ${cat} (${totalImported}/${targetCount})...`;
          const params = new URLSearchParams({
            endpoint: 'rss',
            category: cat,
            sort,
            type,
            amount: 'All',
            fresh: '1',
            _t: String(Date.now())
          });
          const res = await fetch(`${window.HIDAMES_CONFIG.GAMEMONETIZE_API}?${params.toString()}`, { cache: 'no-store' });
          const data = await res.json();
          if (data.error) {
            appendLog(`RSS ${cat} error: ${data.error}`);
            continue;
          }
          const feedGames = Array.isArray(data.games) ? data.games : [];
          totalRawFetched += Number(data.rawCount || feedGames.length);
          if (feedGames.length > 0) {
            await processFeedItems(feedGames, `RSS ${cat}`);
          }
        }
      }

      const pct = Math.min(100, Math.round((totalImported / targetCount) * 100));
      progressFill.style.width = `${Math.max(pct, totalImported > 0 ? 5 : 0)}%`;
      const summary = bulkCancelRequested
        ? `Stopped. Added ${totalImported} new games (${totalRawFetched} raw fetched, ${totalSkipped} skipped).`
        : `Finished! Added ${totalImported} new games to Supabase (${totalRawFetched} raw fetched, ${seenFeedUrls.size} unique URLs seen, ${totalSkipped} duplicates/existing skipped${totalFailed ? `, ${totalFailed} errors` : ''})${primaryPaginationIgnored ? ' — Note: feed.php ignored page>1, switched to RSS/JSON categories.' : ''}`;
      statusEl.textContent = summary;
      appendLog(summary);
      showToast(`Added ${totalImported} new games!`, totalImported === 0 && totalFailed > 0);
      await refreshAll();
    } catch (err) {
      statusEl.textContent = `Import stopped: ${err.message}`;
      appendLog(`ERROR: ${err.message}`);
      showToast(err.message || 'Bulk import failed.', true);
    } finally {
      btn.disabled = false;
      cancelBtn.classList.add('hidden');
      cancelBtn.disabled = false;
      bulkCancelRequested = false;
    }
  }

  // Categories Management
  function renderCategoriesList() {
    const el = document.getElementById('adminCategoriesList');
    el.innerHTML = categories.map(c => {
      const count = allGames.filter(g => g.category === c.slug).length;
      return `
        <div class="admin-game-row">
          <div class="game-row-info">
            <div style="font-size:20px;">${esc(c.icon || '🎮')}</div>
            <div>
              <div class="game-row-title">${esc(c.name)}</div>
              <div class="game-row-meta">Slug: ${esc(c.slug)} • ${count} games</div>
            </div>
          </div>
          <div class="game-row-actions">
            <button type="button" class="btn-danger" onclick="adminDeleteCategory('${esc(c.slug)}')">Delete</button>
          </div>
        </div>
      `;
    }).join('');
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    const name = document.getElementById('newCatName').value.trim();
    const icon = document.getElementById('newCatIcon').value.trim() || '🎮';
    const slug = slugify(name);

    const { error } = await sb.from('game_categories').insert({
      slug,
      name,
      icon,
      display_order: categories.length + 1
    });

    if (error) showToast(error.message, true);
    else {
      e.target.reset();
      showToast(`Category "${name}" added!`);
      await refreshAll();
    }
  }

  window.adminDeleteCategory = async function (slug) {
    if (!confirm(`Delete category "${slug}"? Games assigned to this category won't be deleted.`)) return;
    const { error } = await sb.from('game_categories').delete().eq('slug', slug);
    if (error) showToast(error.message, true);
    else {
      showToast(`Category "${slug}" deleted.`);
      await refreshAll();
    }
  };

  // Users & Roles Management (backed by admin-only SECURITY DEFINER RPCs)
  async function fetchUsers() {
    const listEl = document.getElementById('adminUsersList');
    if (!listEl) return;

    const { data, error } = await sb.rpc('admin_list_users');
    if (error) {
      users = [];
      listEl.innerHTML = `<p class="empty-msg">Unable to load users: ${esc(error.message)}. Run the updated supabase-schema.sql to enable user management RPCs.</p>`;
      return;
    }
    users = Array.isArray(data) ? data : [];
    renderUsersList();
  }

  function renderUsersList() {
    const listEl = document.getElementById('adminUsersList');
    if (!listEl) return;

    const q = (document.getElementById('adminUsersSearch').value || '').trim().toLowerCase();
    const roleFilter = document.getElementById('adminUsersRoleFilter').value || 'all';

    const filtered = users.filter(u => {
      const mR = roleFilter === 'all' || u.role === roleFilter;
      const mQ = !q ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.display_name || '').toLowerCase().includes(q);
      return mR && mQ;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = '<p class="empty-msg">No matching users found.</p>';
      return;
    }

    listEl.innerHTML = filtered.map(u => {
      const isSelf = adminUser && u.id === adminUser.id;
      const joined = u.created_at ? new Date(u.created_at).toLocaleDateString() : '—';
      return `
        <div class="admin-game-row">
          <div class="game-row-info">
            <div>
              <div class="game-row-title">${esc(u.display_name || u.username || 'Player')} ${u.username ? `<span style="color:var(--gold);font-size:12px;">@${esc(u.username)}</span>` : ''} ${isSelf ? '<span class="pill pill-approved">You</span>' : ''}</div>
              <div class="game-row-meta">
                ${esc(u.email || '—')} • Level ${Number(u.level || 1)} (${Number(u.xp || 0)} XP) • ${Number(u.total_games_played || 0)} plays • Joined ${joined}
              </div>
            </div>
          </div>
          <div class="game-row-actions">
            <select class="role-select" aria-label="Change role for ${esc(u.email || u.display_name || 'user')}" ${isSelf ? 'disabled' : ''} onchange="adminChangeUserRole('${esc(u.id)}', this.value)">
              <option value="player" ${u.role === 'player' ? 'selected' : ''}>Player</option>
              <option value="developer" ${u.role === 'developer' ? 'selected' : ''}>Developer</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
            </select>
          </div>
        </div>
      `;
    }).join('');
  }

  window.adminChangeUserRole = async function (targetUserId, newRole) {
    const { data, error } = await sb.rpc('admin_set_user_role', {
      target_user_id: targetUserId,
      new_role: newRole
    });
    if (error) {
      showToast(error.message, true);
      await fetchUsers();
      return;
    }
    if (!data || data.ok !== true) {
      showToast((data && data.error) || 'Failed to update role.', true);
      await fetchUsers();
      return;
    }
    showToast(`Updated user role to "${newRole}".`);
    await fetchUsers();
  };
})();
