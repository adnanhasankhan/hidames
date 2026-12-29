/* ==========================================================================
   HIDAMES ADMIN MODERATION CONTROLLER
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  const configured = window.HIDAMES_AUTH && window.HIDAMES_AUTH.isConfigured();
  document.getElementById('adminBackendNotice').classList.toggle('hidden', configured);

  const loginCard = document.getElementById('adminLoginCard');
  const queueSection = document.getElementById('adminQueueSection');
  let filterMode = 'pending';

  async function checkAdminSession() {
    if (!configured) return;
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) {
      loginCard.classList.remove('hidden');
      queueSection.classList.add('hidden');
      return;
    }

    const sb = window.HIDAMES_AUTH.getClient();
    const { data: profile } = await sb.from('profiles').select('role').eq('id', user.id).single();
    if (!profile || profile.role !== 'admin') {
      document.getElementById('adminAuthMsg').textContent = 'Access denied: this account does not have admin role.';
      return;
    }

    loginCard.classList.add('hidden');
    queueSection.classList.remove('hidden');
    await loadQueue();
  }

  async function loadQueue() {
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return;

    let query = sb.from('games').select('*').order('created_at', { ascending: false });
    if (filterMode === 'pending') query = query.eq('status', 'pending');

    const { data, error } = await query;
    const listEl = document.getElementById('adminGamesList');
    if (error || !Array.isArray(data) || data.length === 0) {
      listEl.innerHTML = '<p class="muted-empty">No submissions in this queue.</p>';
      return;
    }

    listEl.innerHTML = data.map(g => `
      <div class="dev-game-row">
        <div class="dev-game-left">
          <img class="dev-game-thumb" src="${g.thumbnail_url || ''}" alt="${g.title}">
          <div>
            <div class="dev-game-title">${g.title}</div>
            <div class="dev-game-meta">By ${g.developer_name || 'Developer'} • ${g.category} • ${g.hosting_method}</div>
          </div>
        </div>
        <div class="dev-game-actions">
          <span class="status-pill status-${g.status}">${g.status}</span>
          ${g.hosting_method === 'iframe' ? `<button type="button" class="btn-outline" onclick="adminPreviewGame('${g.title.replace(/'/g, '')}', '${g.game_url}')">Preview</button>` : ''}
          <button type="button" class="btn-gold" onclick="adminModerate('${g.id}', 'approved')">Approve</button>
          <button type="button" class="btn-outline" onclick="adminModerate('${g.id}', 'changes_requested')">Request Edit</button>
          <button type="button" class="btn-outline" onclick="adminModerate('${g.id}', 'rejected')">Reject</button>
          <button type="button" class="btn-outline" onclick="adminToggleFeatured('${g.id}', ${!g.is_featured})">${g.is_featured ? '★ Featured' : '☆ Feature'}</button>
        </div>
      </div>
    `).join('');
  }

  window.adminPreviewGame = function (title, url) {
    document.getElementById('previewGameTitle').textContent = `Sandbox Preview: ${title}`;
    document.getElementById('adminPreviewFrame').src = url;
    document.getElementById('adminPreviewModal').classList.remove('hidden');
  };

  window.adminModerate = async function (id, newStatus) {
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return;
    const feedback = newStatus === 'approved'
      ? 'Approved for HIDAMES!'
      : (prompt('Enter feedback for the developer:') || '');

    const { error } = await sb.from('games').update({
      status: newStatus,
      admin_feedback: feedback
    }).eq('id', id);

    if (error) alert(error.message);
    else await loadQueue();
  };

  window.adminToggleFeatured = async function (id, nextVal) {
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return;
    await sb.from('games').update({ is_featured: nextVal }).eq('id', id);
    await loadQueue();
  };

  document.getElementById('adminLoginBtn').onclick = async () => {
    const email = document.getElementById('adminEmail').value.trim();
    const pass = document.getElementById('adminPassword').value;
    const msg = document.getElementById('adminAuthMsg');
    try {
      msg.textContent = 'Signing in...';
      await window.HIDAMES_AUTH.signIn(email, pass);
      await checkAdminSession();
    } catch (err) {
      msg.textContent = err.message;
    }
  };

  document.getElementById('adminSignOutBtn').onclick = async () => {
    await window.HIDAMES_AUTH.signOut();
    window.location.reload();
  };

  document.getElementById('filterPendingBtn').onclick = () => { filterMode = 'pending'; loadQueue(); };
  document.getElementById('filterAllBtn').onclick = () => { filterMode = 'all'; loadQueue(); };
  document.getElementById('adminRefreshBtn').onclick = loadQueue;
  document.getElementById('closeAdminPreviewBtn').onclick = () => {
    document.getElementById('adminPreviewFrame').src = 'about:blank';
    document.getElementById('adminPreviewModal').classList.add('hidden');
  };

  await checkAdminSession();
});
