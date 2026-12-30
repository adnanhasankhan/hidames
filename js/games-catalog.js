/* ==========================================================================
   HIDAMES CENTRALIZED GAME CATALOG
   Unified schema across:
   1. HIDAMES Originals (Ludo, Snakes & Ladders, Puzzle Studio)
   2. Published Games in Supabase (Admin-curated, GameMonetize & Community)
   3. Optional Live GameMonetize Partner Feed (/api/gamemonetize)
   Honest metrics: uses ONLY genuine play counts from Supabase or verified
   provider metadata. Never invents fake player counts or ratings.
   ========================================================================== */

(function () {
  function svgThumb(bg1, bg2, emoji, title, subtitle = 'HIDAMES ORIGINAL') {
    const safeTitle = String(title || 'GAME')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#g)"/>
      <circle cx="320" cy="170" r="88" fill="rgba(213,173,101,0.14)" stroke="#d5ad65" stroke-width="2"/>
      <text x="320" y="196" font-size="82" text-anchor="middle">${emoji}</text>
      <text x="320" y="318" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#ffffff" text-anchor="middle" letter-spacing="2">${safeTitle}</text>
      <text x="320" y="352" font-family="Arial, sans-serif" font-weight="700" font-size="13" fill="#d5ad65" text-anchor="middle" letter-spacing="4">${subtitle}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const FALLBACK_THUMB = svgThumb('#17171b', '#0c0c0e', '🎮', 'HIDAMES GAME', 'PLAY ONLINE');

  const CATEGORIES = [
    { slug: 'action', name: 'Action', icon: '⚡', desc: 'Fast-paced combat and reflex challenges.' },
    { slug: 'adventure', name: 'Adventure', icon: '🧭', desc: 'Explore worlds and uncover quests.' },
    { slug: 'racing', name: 'Racing', icon: '🏎️', desc: 'High-speed tracks and drift challenges.' },
    { slug: 'sports', name: 'Sports', icon: '🏅', desc: 'Basketball, cricket, tennis & athletics.' },
    { slug: 'football', name: 'Football', icon: '⚽', desc: 'Soccer matches, free kicks & tournaments.' },
    { slug: 'shooting', name: 'Shooting', icon: '🎯', desc: 'Aim, tactical shooters & target battles.' },
    { slug: 'puzzle', name: 'Puzzle', icon: '🧩', desc: 'Brain teasers, logic & image puzzles.' },
    { slug: 'multiplayer', name: 'Multiplayer', icon: '🌐', desc: 'Real-time rooms with friends online.' },
    { slug: 'arcade', name: 'Arcade', icon: '🕹️', desc: 'Classic high-score arcade hits.' },
    { slug: 'strategy', name: 'Strategy', icon: '♟️', desc: 'Tactical planning and smart moves.' },
    { slug: 'casual', name: 'Casual', icon: '✨', desc: 'Quick, relaxing pick-up-and-play fun.' },
    { slug: 'girls', name: 'Girls', icon: '💖', desc: 'Fashion, makeover, cooking & creative fun.' },
    { slug: 'brain-games', name: 'Brain Games', icon: '🧠', desc: 'Memory, math, trivia & mind challenges.' },
    { slug: 'kids-games', name: 'Kids Games', icon: '🎈', desc: 'Fun, family-friendly browser games.' },
    { slug: 'two-player', name: 'Two Player', icon: '👥', desc: 'Pass & play or criss-cross duels.' },
    { slug: 'board-games', name: 'Board Games', icon: '🎲', desc: 'Classic tabletop favorites online.' },
    { slug: 'simulation', name: 'Simulation', icon: '🛠️', desc: 'Build, manage, and simulate worlds.' }
  ];

  // HIDAMES Originals (existing playable games preserved with their original HTML pages)
  const ORIGINALS = [
    {
      id: 'hidames-ludo',
      dbId: null,
      title: 'HIDAMES Ludo',
      description: 'Play classic Ludo matches with 2–4 players, team modes, criss-cross colors, multi-player rankings, smart AI, and online rooms.',
      instructions: 'Roll a 6 to release a token. Land on opponents to capture them. Reach the center home with an exact roll.',
      category: 'Board Games',
      categorySlug: 'board-games',
      tags: ['board-games', 'multiplayer', 'two-player', 'strategy', 'casual'],
      thumbnail: svgThumb('#1a1410', '#0c0c0e', '🎲', 'LUDO'),
      source: 'hidames',
      sourceLabel: 'HIDAMES Original',
      hostingMethod: 'internal',
      playUrl: 'ludo.html',
      status: 'approved',
      featured: true,
      isPopular: true,
      isNew: false,
      plays: 0,
      hasVerifiedPlays: false,
      createdAt: '2026-11-18'
    },
    {
      id: 'hidames-snakes',
      dbId: null,
      title: 'HIDAMES Snakes & Ladders',
      description: 'Climb ladders, dodge snakes, and race to 100 with full classic rules, Random Fair Board option, AI opponents, and rankings.',
      instructions: 'Roll the dice to climb from 1 to 100. Ladders boost you upward; snake heads slide you down.',
      category: 'Board Games',
      categorySlug: 'board-games',
      tags: ['board-games', 'multiplayer', 'two-player', 'casual', 'kids-games'],
      thumbnail: svgThumb('#121f18', '#0c0c0e', '🐍', 'SNAKES & LADDERS'),
      source: 'hidames',
      sourceLabel: 'HIDAMES Original',
      hostingMethod: 'internal',
      playUrl: 'snakes.html',
      status: 'approved',
      featured: true,
      isPopular: true,
      isNew: true,
      plays: 0,
      hasVerifiedPlays: false,
      createdAt: '2026-12-26'
    },
    {
      id: 'hidames-puzzle',
      dbId: null,
      title: 'HIDAMES Puzzle Studio',
      description: 'Solve infinite random image puzzles across Easy (3×3), Medium (4×4), and Hard (5×5) levels in Swap or Slide mode.',
      instructions: 'Choose Swap/Drag or Slide mode. Arrange every tile into its matching position to complete the artwork.',
      category: 'Puzzle',
      categorySlug: 'puzzle',
      tags: ['puzzle', 'brain-games', 'casual', 'kids-games'],
      thumbnail: svgThumb('#1a1724', '#0c0c0e', '🧩', 'PUZZLE STUDIO'),
      source: 'hidames',
      sourceLabel: 'HIDAMES Original',
      hostingMethod: 'internal',
      playUrl: 'puzzle.html',
      status: 'approved',
      featured: true,
      isPopular: true,
      isNew: true,
      plays: 0,
      hasVerifiedPlays: false,
      createdAt: '2026-12-26'
    }
  ];

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugifyCategory(cat, tagsText = '', titleText = '') {
    const raw = String(cat || '').trim().toLowerCase();
    const combined = `${raw} ${String(tagsText || '').toLowerCase()} ${String(titleText || '').toLowerCase()}`;

    // Check specific requested categories first
    if (/\b(football|soccer|penalty|fifa|world cup)\b/.test(combined) && (raw.includes('sport') || raw.includes('football') || raw.includes('soccer'))) {
      return 'football';
    }
    if (raw.includes('football') || raw.includes('soccer')) return 'football';
    if (raw.includes('shoot') || raw.includes('gun') || raw.includes('sniper') || raw.includes('fps')) return 'shooting';
    if (raw.includes('brain') || raw.includes('trivia') || raw.includes('quiz') || raw.includes('math') || raw.includes('memory')) return 'brain-games';
    if (raw.includes('girl') || raw.includes('dress') || raw.includes('fashion') || raw.includes('makeup') || raw.includes('cooking') || raw.includes('princess')) return 'girls';
    if (raw.includes('kid') || raw.includes('baby') || raw.includes('junior') || raw.includes('educational')) return 'kids-games';
    if (raw.includes('2 player') || raw.includes('two player') || raw.includes('2-player')) return 'two-player';
    if (raw.includes('board') || raw.includes('ludo') || raw.includes('chess')) return 'board-games';
    if (raw.includes('driving') || raw.includes('racing') || raw.includes('car')) return 'racing';
    if (raw.includes('multiplayer') || raw.includes('.io')) return 'multiplayer';
    if (raw.includes('puzzle')) return 'puzzle';
    if (raw.includes('sport')) return 'sports';
    if (raw.includes('strateg')) return 'strategy';
    if (raw.includes('adventur')) return 'adventure';
    if (raw.includes('simulat')) return 'simulation';
    if (raw.includes('casual') || raw.includes('hypercasual')) return 'casual';
    if (raw.includes('action') || raw.includes('fight')) return 'action';
    if (raw.includes('arcade') || raw.includes('clicker')) return 'arcade';

    const exact = CATEGORIES.find(c => c.slug === raw || c.name.toLowerCase() === raw);
    return exact ? exact.slug : 'arcade';
  }

  function normalizeCategoryName(slug) {
    const found = CATEGORIES.find(c => c.slug === slug);
    return found ? found.name : 'Arcade';
  }

  function mapGameMonetizeItem(item) {
    const slug = slugifyCategory(item.category, item.tags, item.title);
    const rawTags = String(item.tags || '')
      .split(',')
      .map(t => t.trim().toLowerCase())
      .filter(Boolean);
    const extraTagCats = [];
    if (rawTags.some(t => t.includes('soccer') || t.includes('football'))) extraTagCats.push('football');
    if (rawTags.some(t => t.includes('shoot') || t.includes('sniper'))) extraTagCats.push('shooting');
    if (rawTags.some(t => t.includes('brain') || t.includes('logic') || t.includes('quiz'))) extraTagCats.push('brain-games');
    if (rawTags.some(t => t.includes('kid') || t.includes('family'))) extraTagCats.push('kids-games');
    if (rawTags.some(t => t.includes('multiplayer'))) extraTagCats.push('multiplayer');
    if (rawTags.some(t => t.includes('2 player') || t.includes('2player'))) extraTagCats.push('two-player');

    const safeId = item.id
      ? `gm-${String(item.id).replace(/[^a-zA-Z0-9_-]/g, '')}`
      : `gm-${String(item.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`;

    return {
      id: safeId,
      dbId: null,
      title: String(item.title || 'Partner Game').trim(),
      description: String(item.description || 'Play this HTML5 game directly in your browser.').trim(),
      instructions: String(item.instructions || 'Use mouse, keyboard, or touch controls shown in-game.').trim(),
      category: normalizeCategoryName(slug),
      categorySlug: slug,
      tags: Array.from(new Set([slug, ...extraTagCats])),
      thumbnail: item.thumb && item.thumb.startsWith('https://') ? item.thumb : FALLBACK_THUMB,
      source: 'gamemonetize',
      sourceLabel: 'GameMonetize',
      hostingMethod: 'iframe',
      embedUrl: String(item.url || '').trim(),
      width: Number(item.width) || 800,
      height: Number(item.height) || 600,
      status: 'approved',
      featured: false,
      isPopular: false,
      isNew: false,
      plays: 0,
      hasVerifiedPlays: false,
      createdAt: item.date || null
    };
  }

  function mapSupabaseItem(row) {
    const slug = slugifyCategory(row.category, (row.metadata && row.metadata.tags) || '', row.title);
    const src = row.source || 'community';
    const sourceLabel = src === 'gamemonetize'
      ? 'GameMonetize'
      : (src === 'hidames' ? 'HIDAMES Original' : (row.developer_name ? `By ${row.developer_name}` : 'Community'));
    const plays = Number(row.plays || 0);
    const metaTags = row.metadata && Array.isArray(row.metadata.tags)
      ? row.metadata.tags.map(t => String(t).toLowerCase())
      : [];

    const createdMs = row.created_at ? Date.parse(row.created_at) : 0;
    const isRecent = createdMs > 0 && (Date.now() - createdMs) <= 14 * 24 * 60 * 60 * 1000;

    return {
      id: row.slug || `comm-${row.id}`,
      dbId: row.id,
      slug: row.slug || `comm-${row.id}`,
      title: row.title,
      description: row.description || '',
      instructions: row.instructions || '',
      category: normalizeCategoryName(slug),
      categorySlug: slug,
      tags: Array.from(new Set([slug, ...metaTags])),
      thumbnail: row.thumbnail_url || svgThumb('#18181f', '#0c0c0e', '🎮', row.title, sourceLabel.toUpperCase()),
      source: src,
      sourceLabel,
      hostingMethod: row.hosting_method || 'iframe',
      playUrl: row.hosting_method === 'internal' ? row.game_url : '',
      embedUrl: row.hosting_method === 'internal' ? '' : (row.game_url || ''),
      status: row.status || 'approved',
      featured: Boolean(row.is_featured),
      isPopular: Boolean(row.is_popular),
      isNew: isRecent,
      displayOrder: Number(row.display_order || 0),
      plays,
      hasVerifiedPlays: plays > 0,
      createdAt: row.created_at || null
    };
  }

  const STORAGE_FAVS = 'hidames_favorites_v1';
  const STORAGE_RECENT = 'hidames_recent_v1';

  function readList(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  window.HIDAMES_CATALOG = {
    CATEGORIES,
    ORIGINALS,
    FALLBACK_THUMB,
    slugifyCategory,
    normalizeCategoryName,
    escapeHtml,
    _cachedAll: null,
    _cachedCategories: null,
    _cachedTrending: null,
    _gmStatus: { configured: false, count: 0, error: null },
    _trendingStatus: { live: false, sourceLabel: 'Recently Added (GameMonetize feed not configured)', count: 0 },
    _dbStatus: { configured: false, count: 0, error: null },

    async loadCategories(forceRefresh = false) {
      if (this._cachedCategories && !forceRefresh) return this._cachedCategories;

      await window.HIDAMES_AUTH.ensureConfig();
      const sb = window.HIDAMES_AUTH.getClient();
      if (sb) {
        try {
          const { data, error } = await sb
            .from('game_categories')
            .select('*')
            .order('display_order', { ascending: true });
          if (!error && Array.isArray(data) && data.length > 0) {
            this._cachedCategories = data.map(c => ({
              slug: c.slug,
              name: c.name,
              icon: c.icon || '🎮',
              desc: c.description || ''
            }));
            return this._cachedCategories;
          }
        } catch (e) {}
      }

      this._cachedCategories = CATEGORIES;
      return this._cachedCategories;
    },

    async loadAll(forceRefresh = false) {
      if (this._cachedAll && !forceRefresh) return this._cachedAll;

      const byId = new Map();
      const seenUrls = new Set();
      const seenTitles = new Set();

      function registerGame(g) {
        if (!g || !g.title) return;
        const normTitle = g.title.trim().toLowerCase();
        const normUrl = String(g.embedUrl || g.playUrl || '').trim().toLowerCase();
        if (byId.has(g.id) || seenTitles.has(normTitle)) return;
        if (normUrl && seenUrls.has(normUrl)) return;
        byId.set(g.id, g);
        seenTitles.add(normTitle);
        if (normUrl) seenUrls.add(normUrl);
      }

      // 1. HIDAMES Originals
      ORIGINALS.forEach(registerGame);

      // 2. Published/Approved Games from Supabase (primary persisted source)
      await window.HIDAMES_AUTH.ensureConfig();
      const sb = window.HIDAMES_AUTH.getClient();
      if (sb) {
        try {
          const allRows = [];
          const PAGE = 1000;
          let offset = 0;
          let lastError = null;
          while (offset < 3000) {
            const { data, error } = await sb
              .from('games')
              .select('*')
              .eq('status', 'approved')
              .order('display_order', { ascending: true })
              .order('created_at', { ascending: false })
              .range(offset, offset + PAGE - 1);
            if (error) { lastError = error; break; }
            if (!Array.isArray(data) || data.length === 0) break;
            allRows.push(...data);
            if (data.length < PAGE) break;
            offset += PAGE;
          }
          if (!lastError && allRows.length > 0) {
            this._dbStatus = { configured: true, count: allRows.length, error: null };
            allRows.forEach(row => registerGame(mapSupabaseItem(row)));
          } else {
            this._dbStatus = { configured: true, count: 0, error: lastError ? lastError.message : null };
          }
        } catch (e) {
          this._dbStatus = { configured: true, count: 0, error: e.message };
        }
      }

      // 3. Official GameMonetize Partner Feed via Vercel Serverless Proxy (if configured)
      try {
        const res = await fetch(`${window.HIDAMES_CONFIG.GAMEMONETIZE_API}?num=60&sort=popular&type=html5`, { cache: 'default' });
        if (res.ok) {
          const payload = await res.json();
          const list = Array.isArray(payload.games) ? payload.games : [];
          this._gmStatus = {
            configured: Boolean(payload.configured),
            count: list.length,
            error: payload.error || null
          };
          list.forEach(raw => {
            const g = mapGameMonetizeItem(raw);
            if (g.embedUrl) registerGame(g);
          });
        }
      } catch (e) {
        this._gmStatus = { configured: false, count: 0, error: 'Feed endpoint unreachable' };
      }

      this._cachedAll = Array.from(byId.values());
      return this._cachedAll;
    },

    async loadTrending() {
      if (this._cachedTrending) return this._cachedTrending;
      try {
        const res = await fetch(`${window.HIDAMES_CONFIG.GAMEMONETIZE_API}?num=15&page=1&sort=hot&type=html5`, { cache: 'default' });
        if (res.ok) {
          const payload = await res.json();
          const list = Array.isArray(payload.games) ? payload.games : [];
          if (payload.configured && list.length > 0) {
            const seen = new Set();
            const mapped = [];
            for (const raw of list) {
              const g = mapGameMonetizeItem(raw);
              const urlKey = g.embedUrl.toLowerCase();
              if (!g.embedUrl || seen.has(urlKey)) continue;
              seen.add(urlKey);
              // Prefer matching DB record if already imported so plays/slug align
              if (this._cachedAll) {
                const match = this._cachedAll.find(x => (x.embedUrl && x.embedUrl.toLowerCase() === urlKey) || x.title.toLowerCase() === g.title.toLowerCase());
                if (match) { mapped.push(match); continue; }
              }
              mapped.push(g);
            }
            this._trendingStatus = {
              live: true,
              sourceLabel: 'Official GameMonetize Feed (sort=hot, cached 1h)',
              count: mapped.length
            };
            this._cachedTrending = mapped;
            return mapped;
          }
        }
      } catch (e) {}

      this._trendingStatus = {
        live: false,
        sourceLabel: 'Recently Added Games (live GameMonetize hot feed unavailable)',
        count: 0
      };
      this._cachedTrending = [];
      return [];
    },

    async recordPlay(game) {
      if (!game) return null;
      this.recordRecent(game.id);

      // Signed-in permanent XP, level & gaming history sync
      if (window.HIDAMES_USER && window.HIDAMES_AUTH) {
        const user = await window.HIDAMES_AUTH.getUser();
        if (user) {
          const res = await window.HIDAMES_USER.recordPlayRemote(game);
          if (res && res.ok) {
            if (game.dbId && res.xp_awarded > 0) {
              game.plays = Number(game.plays || 0) + 1;
              game.hasVerifiedPlays = true;
            }
            return { userProgress: res, plays: game.plays };
          }
        }
      }

      // Guest visitor: increment public approved game counter once per session
      if (!game.dbId) return null;
      const sessionKey = `hidames_played_${game.dbId}`;
      try {
        if (sessionStorage.getItem(sessionKey)) return null;
        sessionStorage.setItem(sessionKey, '1');
      } catch (e) {}

      const sb = window.HIDAMES_AUTH && window.HIDAMES_AUTH.getClient();
      if (!sb) return null;
      try {
        const { data, error } = await sb.rpc('increment_game_plays', { target_game_id: game.dbId });
        if (!error && typeof data === 'number') {
          game.plays = data;
          game.hasVerifiedPlays = data > 0;
          return { plays: data };
        }
      } catch (e) {}
      return null;
    },

    getPlayHref(game) {
      if (game.hostingMethod === 'internal' && game.playUrl) {
        return game.playUrl;
      }
      return `play.html?id=${encodeURIComponent(game.id)}`;
    },

    getFavorites() {
      return readList(STORAGE_FAVS);
    },

    isFavorite(gameId) {
      return this.getFavorites().includes(gameId);
    },

    toggleFavorite(gameId) {
      const favs = this.getFavorites();
      const idx = favs.indexOf(gameId);
      if (idx === -1) favs.unshift(gameId);
      else favs.splice(idx, 1);
      localStorage.setItem(STORAGE_FAVS, JSON.stringify(favs.slice(0, 60)));
      return idx === -1;
    },

    getRecent() {
      return readList(STORAGE_RECENT);
    },

    recordRecent(gameId) {
      const recent = this.getRecent().filter(id => id !== gameId);
      recent.unshift(gameId);
      localStorage.setItem(STORAGE_RECENT, JSON.stringify(recent.slice(0, 24)));
    },

    formatPlays(plays) {
      const n = Number(plays || 0);
      if (n <= 0) return '';
      if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M plays`;
      if (n >= 1000) return `${(n / 1000).toFixed(1)}K plays`;
      return `${n} ${n === 1 ? 'play' : 'plays'}`;
    },

    renderGameCard(game) {
      const href = this.getPlayHref(game);
      const isFav = this.isFavorite(game.id);
      const safeTitle = escapeHtml(game.title);
      const safeCat = escapeHtml(game.category);
      const safeSource = escapeHtml(game.sourceLabel);
      const safeThumb = escapeHtml(game.thumbnail || FALLBACK_THUMB);
      const playsText = this.formatPlays(game.plays);

      return `
        <article class="game-card" data-id="${escapeHtml(game.id)}" data-category="${escapeHtml(game.categorySlug)}" data-source="${escapeHtml(game.source)}">
          <button type="button" class="fav-toggle-btn ${isFav ? 'active' : ''}" data-fav-id="${escapeHtml(game.id)}" aria-label="Toggle favorite for ${safeTitle}" title="Favourite">
            ${isFav ? '♥' : '♡'}
          </button>
          <a href="${href}" class="game-card-link" data-play-id="${escapeHtml(game.id)}">
            <div class="game-thumb-wrap">
              <img src="${safeThumb}" alt="${safeTitle}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=window.HIDAMES_CATALOG.FALLBACK_THUMB;">
              <span class="game-source-pill">${safeSource}</span>
              ${game.isNew ? '<span class="game-new-pill">NEW</span>' : ''}
              <div class="game-hover-play"><span>▶ PLAY</span></div>
            </div>
            <div class="game-card-body">
              <h3 class="game-card-title">${safeTitle}</h3>
              <div class="game-card-meta">
                <span class="game-cat-label">${safeCat}</span>
                ${playsText ? `<span class="game-plays-label">${escapeHtml(playsText)}</span>` : ''}
              </div>
            </div>
          </a>
        </article>
      `;
    }
  };
})();
