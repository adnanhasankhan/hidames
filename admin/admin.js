/* ==========================================================================
   HIDAMES PRIVATE ADMIN DASHBOARD CONTROLLER
   - Enforces server-side Supabase Auth + profiles.role === 'admin'
   - Complete CRUD, Thumbnail Upload, GameMonetize Curation, Categories
   ========================================================================== */

(function () {
  let sb = null;
  let adminUser = null;
  let allGames = [];
  let categories = [];
  let currentPage = 1;
  const PAGE_SIZE = 10;
  let pendingDeleteId = null;

  document.addEventListener('DOMContentLoaded', async () => {
    await window.HIDAMES_AUTH.ensureConfig();
    const check = await window.HIDAMES_AUTH.isAdmin();

    if (!check.ok) {
      window.location.replace('login.html');
      return;
    }

    sb = window.HIDAMES_AUTH.getClient();
    adminUser = check.user;
    document.getElementById('adminUserEmail').textContent = adminUser.email;
    document.getElementById('adminAuthGate').classList.add('hidden');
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
    showToast._timer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `game-${Date.now()}`;
  }

  window.switchAdminView = function (view) {
    const titles = {
      dashboard: 'Dashboard Overview',
      games: 'Game Management',
      gamemonetize: 'GameMonetize Integration',
      categories: 'Manage Categories'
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
    document.getElementById('addCategoryForm').addEventListener('submit', handleAddCategory);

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
    await Promise.all([fetchCategories(), fetchGames()]);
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
      categories = window.HIDAMES_CATALOG.CATEGORIES.map((c, idx) => ({
        slug: c.slug, name: c.name, icon: c.icon, display_order: idx + 1
      }));
    }

    const opts = categories.map(c => `<option value="${c.slug}">${c.icon || ''} ${c.name}</option>`).join('');
    document.getElementById('fCategory').innerHTML = opts;
    document.getElementById('gmCategory').innerHTML = opts;
    document.getElementById('adminCatFilter').innerHTML = `<option value="all">All Categories</option>${opts}`;
  }

  async function fetchGames() {
    const { data, error } = await sb
      .from('games')
      .select('*')
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      showToast(`Error loading games: ${error.message}`, true);
      allGames = [];
      return;
    }
    allGames = data || [];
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

    // Recently Added
    const recent = [...allGames]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 5);

    document.getElementById('recentGamesList').innerHTML = recent.length === 0
      ? '<p class="empty-msg">No games in database yet. Click "+ Add Game" to add your first title.</p>'
      : recent.map(g => renderGameRowHtml(g, true)).join('');

    // Category stats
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
            <span>${slug}</span>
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
      const mQ = !q || g.title.toLowerCase().includes(q) || (g.slug || '').toLowerCase().includes(q) || (g.description || '').toLowerCase().includes(q);
      const mC = cat === 'all' || g.category === cat;
      const mS = st === 'all' || g.status === st;
      return mQ && mC && mS;
    });

    if (sort === 'newest') {
      list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    } else if (sort === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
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
    return `
      <div class="admin-game-row">
        <div class="game-row-info">
          <img class="game-row-thumb" src="${g.thumbnail_url || ''}" alt="${g.title}" loading="lazy">
          <div>
            <div class="game-row-title">${g.title} ${g.is_featured ? '★' : ''}</div>
            <div class="game-row-meta">
              ${g.category} • ${g.source || 'community'} • Order: ${g.display_order || 0}
            </div>
          </div>
        </div>
        <div class="game-row-actions">
          <span class="pill pill-${g.status}">${isPub ? 'Published' : g.status}</span>
          ${!compact ? `
            <button type="button" class="btn-outline" onclick="adminTogglePublish('${g.id}', '${isPub ? 'draft' : 'approved'}')">${isPub ? 'Unpublish' : 'Publish'}</button>
            <button type="button" class="btn-outline" onclick="adminToggleFeatured('${g.id}', ${!g.is_featured})">${g.is_featured ? 'Unfeature' : 'Feature'}</button>
            <button type="button" class="btn-outline" onclick="adminPreview('${g.title.replace(/'/g, '')}', '${g.game_url}')">Preview</button>
            <button type="button" class="btn-outline" onclick="adminEditGame('${g.id}')">Edit</button>
            <button type="button" class="btn-danger" onclick="adminAskDelete('${g.id}', '${g.title.replace(/'/g, '')}')">Delete</button>
          ` : `
            <button type="button" class="btn-outline" onclick="adminEditGame('${g.id}')">Edit</button>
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
        hosting_method: document.getElementById('fHosting').value,
        display_order: Number(document.getElementById('fOrder').value) || 0,
        game_url: document.getElementById('fGameUrl').value.trim(),
        thumbnail_url: thumbnailUrl,
        status: document.getElementById('fStatus').value,
        is_featured: document.getElementById('fFeatured').checked,
        updated_at: new Date().toISOString()
      };

      // Prevent duplicates on insert
      if (!editId) {
        const dup = allGames.find(g => g.slug === slug || g.game_url === payload.game_url);
        if (dup) throw new Error(`Duplicate entry detected: "${dup.title}" already uses this slug or URL.`);
        payload.developer_id = adminUser.id;
        payload.developer_name = payload.source === 'hidames' ? 'HIDAMES' : (payload.source === 'gamemonetize' ? 'GameMonetize' : 'HIDAMES Admin');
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
    const { error } = await sb.from('games').update({ status: nextStatus }).eq('id', id);
    if (error) showToast(error.message, true);
    else {
      showToast(nextStatus === 'approved' ? 'Game published!' : 'Game moved to draft.');
      await refreshAll();
    }
  };

  window.adminToggleFeatured = async function (id, nextVal) {
    const { error } = await sb.from('games').update({ is_featured: nextVal }).eq('id', id);
    if (error) showToast(error.message, true);
    else {
      showToast(nextVal ? 'Added to Featured!' : 'Removed from Featured.');
      await refreshAll();
    }
  };

  window.adminPreview = function (title, url) {
    document.getElementById('sandboxTitle').textContent = `Isolated Preview: ${title}`;
    document.getElementById('sandboxFrame').src = url;
    document.getElementById('sandboxPreviewModal').classList.remove('hidden');
  };

  window.adminAskDelete = function (id, title) {
    pendingDeleteId = id;
    document.getElementById('deleteConfirmText').textContent = `Are you sure you want to permanently delete "${title}"?`;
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

    if (allGames.some(g => g.slug === slug || g.game_url === embedUrl)) {
      showToast('This GameMonetize game is already in your database.', true);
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

  // GameMonetize Feed Importer
  async function loadGameMonetizeFeed() {
    const listEl = document.getElementById('gmFeedImportList');
    listEl.innerHTML = '<p class="empty-msg">Fetching official GameMonetize feed...</p>';

    try {
      const res = await fetch(window.HIDAMES_CONFIG.GAMEMONETIZE_API);
      const data = await res.json();
      if (!data.configured) {
        listEl.innerHTML = '<p class="empty-msg">GAMEMONETIZE_FEED_URL is not configured in Vercel Environment Variables yet.</p>';
        return;
      }

      const feedGames = (data.games || []).slice(0, 30);
      if (feedGames.length === 0) {
        listEl.innerHTML = '<p class="empty-msg">Feed returned 0 games.</p>';
        return;
      }

      window._gmFeedCache = feedGames;
      listEl.innerHTML = feedGames.map((item, idx) => {
        const exists = allGames.some(g => g.game_url === item.url || g.slug === slugify(item.title));
        return `
          <div class="admin-game-row">
            <div class="game-row-info">
              <img class="game-row-thumb" src="${item.thumb || item.image || ''}" alt="${item.title}" loading="lazy">
              <div>
                <div class="game-row-title">${item.title}</div>
                <div class="game-row-meta">${item.category || 'Arcade'}</div>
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
      listEl.innerHTML = `<p class="empty-msg">Failed to load feed: ${err.message}</p>`;
    }
  }

  window.importGmFromFeed = async function (idx) {
    const item = window._gmFeedCache && window._gmFeedCache[idx];
    if (!item) return;

    const { error } = await sb.from('games').insert({
      developer_id: adminUser.id,
      developer_name: 'GameMonetize',
      title: String(item.title || 'GameMonetize Game'),
      slug: slugify(item.title),
      category: slugify(item.category || 'arcade'),
      source: 'gamemonetize',
      hosting_method: 'iframe',
      game_url: item.url,
      thumbnail_url: item.thumb || item.image || '',
      description: String(item.description || 'Play directly in your browser.'),
      instructions: String(item.instructions || ''),
      status: 'approved'
    });

    if (error) showToast(error.message, true);
    else {
      showToast(`Imported "${item.title}"!`);
      await refreshAll();
      await loadGameMonetizeFeed();
    }
  };

  // Categories Management
  function renderCategoriesList() {
    const el = document.getElementById('adminCategoriesList');
    el.innerHTML = categories.map(c => `
      <div class="admin-game-row">
        <div class="game-row-info">
          <div style="font-size:20px;">${c.icon || '🎮'}</div>
          <div>
            <div class="game-row-title">${c.name}</div>
            <div class="game-row-meta">Slug: ${c.slug}</div>
          </div>
        </div>
      </div>
    `).join('');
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
})();
