/* ==========================================================================
   HIDAMES USER PROGRESSION, FAVORITES & HISTORY SYNC
   - Syncs permanent profile, level, XP, favorites & play history to Supabase
   - All XP/Level mutations happen server-side via SECURITY DEFINER RPC
   - Falls back gracefully to localStorage for signed-out guests or offline mode
   ========================================================================== */

(function () {
  const FAVORITES_CACHE_KEY = 'hidames_favorites_v1';

  function getLevelInfo(xpInput) {
    const xp = Math.max(0, Math.floor(Number(xpInput) || 0));
    const level = Math.floor(Math.sqrt(xp / 100)) + 1;
    const currentFloorXp = (level - 1) * (level - 1) * 100;
    const nextLevelXp = level * level * 100;
    const span = Math.max(1, nextLevelXp - currentFloorXp);
    const pct = Math.min(100, Math.max(0, ((xp - currentFloorXp) / span) * 100));
    return { level, xp, currentFloorXp, nextLevelXp, pct };
  }

  function getAchievements(profile, favCount = 0) {
    const plays = Number((profile && profile.total_games_played) || 0);
    const level = Number((profile && profile.level) || 1);
    const xp = Number((profile && profile.xp) || 0);

    return [
      { id: 'first-play', icon: '🎮', name: 'First Launch', desc: 'Play your first game on HIDAMES.', unlocked: plays >= 1 },
      { id: 'gamer-5', icon: '🔥', name: 'Regular Player', desc: 'Play 5 games total.', unlocked: plays >= 5 },
      { id: 'gamer-25', icon: '🏆', name: 'Arcade Veteran', desc: 'Play 25 games total.', unlocked: plays >= 25 },
      { id: 'fav-3', icon: '❤️', name: 'Curator', desc: 'Save 3 favourite games.', unlocked: favCount >= 3 },
      { id: 'lvl-3', icon: '⭐', name: 'Rising Star', desc: 'Reach Level 3.', unlocked: level >= 3 },
      { id: 'xp-1000', icon: '👑', name: 'Gold Legend', desc: 'Earn 1,000 XP.', unlocked: xp >= 1000 }
    ];
  }

  async function fetchProfile() {
    if (!window.HIDAMES_AUTH) return null;
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) return null;
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return null;

    const { data, error } = await sb
      .from('profiles')
      .select('id, display_name, username, bio, avatar_url, role, level, xp, total_games_played, created_at')
      .eq('id', user.id)
      .maybeSingle();

    if (error) return { _error: error.message, id: user.id, email: user.email, created_at: user.created_at, level: 1, xp: 0, total_games_played: 0 };

    return {
      ...(data || { id: user.id, display_name: user.email.split('@')[0], level: 1, xp: 0, total_games_played: 0, created_at: user.created_at }),
      email: user.email
    };
  }

  async function fetchFavorites() {
    if (!window.HIDAMES_AUTH) return [];
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) return [];
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return [];

    const { data, error } = await sb
      .from('user_favorites')
      .select('game_key, game_title, thumbnail_url, category, play_url, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) return [];
    try {
      localStorage.setItem(FAVORITES_CACHE_KEY, JSON.stringify(data.map(r => r.game_key)));
    } catch (e) {}
    return data;
  }

  async function toggleFavoriteRemote(game) {
    if (!window.HIDAMES_AUTH || !game || !game.id) return null;
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) return null;
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return null;

    const key = String(game.id);
    const { data: existing } = await sb
      .from('user_favorites')
      .select('id')
      .eq('user_id', user.id)
      .eq('game_key', key)
      .maybeSingle();

    if (existing) {
      await sb.from('user_favorites').delete().eq('id', existing.id);
      return false;
    } else {
      const href = window.HIDAMES_CATALOG ? window.HIDAMES_CATALOG.getPlayHref(game) : '';
      await sb.from('user_favorites').insert({
        user_id: user.id,
        game_key: key,
        game_title: String(game.title || 'HIDAMES Game').slice(0, 120),
        thumbnail_url: String(game.thumbnail || '').slice(0, 600),
        category: String(game.category || 'Arcade').slice(0, 60),
        play_url: String(href || '').slice(0, 400)
      });
      return true;
    }
  }

  async function fetchHistory(limit = 24) {
    if (!window.HIDAMES_AUTH) return [];
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) return [];
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return [];

    const { data, error } = await sb
      .from('user_game_history')
      .select('game_key, game_title, thumbnail_url, category, play_url, play_count, last_played_at')
      .eq('user_id', user.id)
      .order('last_played_at', { ascending: false })
      .limit(limit);

    return !error && Array.isArray(data) ? data : [];
  }

  async function recordPlayRemote(game) {
    if (!window.HIDAMES_AUTH || !game || !game.id) return null;
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) return null;
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return null;

    const href = window.HIDAMES_CATALOG ? window.HIDAMES_CATALOG.getPlayHref(game) : '';
    try {
      const { data, error } = await sb.rpc('record_user_game_play', {
        p_game_key: String(game.id),
        p_game_title: String(game.title || 'HIDAMES Game'),
        p_thumbnail_url: String(game.thumbnail || ''),
        p_category: String(game.category || 'Arcade'),
        p_play_url: String(href || ''),
        p_db_game_id: game.dbId || null
      });
      if (!error && data && data.ok) return data;
    } catch (e) {}
    return null;
  }

  async function updateProfile(displayName, username, bio) {
    if (!window.HIDAMES_AUTH) return { ok: false, error: 'Auth unavailable.' };
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return { ok: false, error: 'Supabase not configured.' };
    const { data, error } = await sb.rpc('update_user_profile', {
      p_display_name: displayName,
      p_username: username,
      p_bio: bio
    });
    if (error) return { ok: false, error: error.message };
    return data || { ok: false, error: 'Unable to update profile.' };
  }

  async function saveGameProgress(gameKey, progressData) {
    if (!window.HIDAMES_AUTH || !gameKey) return false;
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) return false;
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return false;

    const { error } = await sb.from('user_game_saves').upsert({
      user_id: user.id,
      game_key: String(gameKey),
      progress_data: progressData || {},
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,game_key' });

    return !error;
  }

  async function loadGameProgress(gameKey) {
    if (!window.HIDAMES_AUTH || !gameKey) return null;
    const user = await window.HIDAMES_AUTH.getUser();
    if (!user) return null;
    const sb = window.HIDAMES_AUTH.getClient();
    if (!sb) return null;

    const { data, error } = await sb
      .from('user_game_saves')
      .select('progress_data, updated_at')
      .eq('user_id', user.id)
      .eq('game_key', String(gameKey))
      .maybeSingle();

    return !error && data ? data : null;
  }

  window.HIDAMES_USER = {
    getLevelInfo,
    getAchievements,
    fetchProfile,
    fetchFavorites,
    toggleFavoriteRemote,
    fetchHistory,
    recordPlayRemote,
    updateProfile,
    saveGameProgress,
    loadGameProgress
  };
})();
