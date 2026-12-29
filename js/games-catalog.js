/* ==========================================================================
   HIDAMES CENTRALIZED GAME CATALOG
   Unified schema across:
   1. HIDAMES Originals (Ludo, Snakes & Ladders, Puzzle Studio)
   2. GameMonetize Partner Feed (Official Publisher JSON Feed via /api/gamemonetize)
   3. Community Developer Games (Approved via Supabase)
   ========================================================================== */

(function () {
  function svgThumb(bg1, bg2, emoji, title) {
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
      <text x="320" y="318" font-family="Arial, sans-serif" font-weight="900" font-size="30" fill="#ffffff" text-anchor="middle" letter-spacing="2">${title}</text>
      <text x="320" y="352" font-family="Arial, sans-serif" font-weight="700" font-size="13" fill="#d5ad65" text-anchor="middle" letter-spacing="4">HIDAMES ORIGINAL</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const CATEGORIES = [
    { slug: 'action', name: 'Action', icon: '⚡', desc: 'Fast-paced combat and reflex challenges.' },
    { slug: 'adventure', name: 'Adventure', icon: '🧭', desc: 'Explore worlds and uncover quests.' },
    { slug: 'arcade', name: 'Arcade', icon: '🕹️', desc: 'Classic high-score arcade hits.' },
    { slug: 'racing', name: 'Racing', icon: '🏎️', desc: 'High-speed tracks and drift challenges.' },
    { slug: 'puzzle', name: 'Puzzle', icon: '🧩', desc: 'Brain teasers, logic & image puzzles.' },
    { slug: 'sports', name: 'Sports', icon: '⚽', desc: 'Football, basketball, cricket & more.' },
    { slug: 'strategy', name: 'Strategy', icon: '♟️', desc: 'Tactical planning and smart moves.' },
    { slug: 'multiplayer', name: 'Multiplayer', icon: '🌐', desc: 'Real-time rooms with voice talk.' },
    { slug: 'two-player', name: 'Two Player', icon: '👥', desc: 'Pass & play or criss-cross duels.' },
    { slug: 'casual', name: 'Casual', icon: '✨', desc: 'Quick, relaxing pick-up-and-play fun.' },
    { slug: 'board-games', name: 'Board Games', icon: '🎲', desc: 'Classic tabletop favorites online.' },
    { slug: 'simulation', name: 'Simulation', icon: '🛠️', desc: 'Build, manage, and simulate worlds.' }
  ];

  // HIDAMES Originals (existing playable games preserved with their original HTML pages)
  const ORIGINALS = [
    {
      id: 'hidames-ludo',
      title: 'HIDAMES Ludo',
      description: 'Play classic Ludo King style matches with 2–4 players, team modes, criss-cross colors, smart AI, online rooms, and live voice talk.',
      instructions: 'Roll a 6 to release a token. Land on opponents to capture them. Reach the center home with an exact roll.',
      category: 'Board Games',
      categorySlug: 'board-games',
      tags: ['board-games', 'multiplayer', 'two-player', 'strategy'],
      thumbnail: svgThumb('#1a1410', '#0c0c0e', '🎲', 'LUDO'),
      source: 'hidames',
      sourceLabel: 'HIDAMES Original',
      hostingMethod: 'internal',
      playUrl: 'ludo.html',
      status: 'published',
      featured: true,
      isNew: false,
      popularity: 995,
      createdAt: '2026-11-18'
    },
    {
      id: 'hidames-snakes',
      title: 'HIDAMES Snakes & Ladders',
      description: 'Climb ladders, dodge snakes, and race to 100 in Classic or Random Fair Board layouts with AI, online rooms, and voice chat.',
      instructions: 'Roll the dice to climb from 1 to 100. Ladders boost you upward; snake heads slide you down.',
      category: 'Board Games',
      categorySlug: 'board-games',
      tags: ['board-games', 'multiplayer', 'two-player', 'casual'],
      thumbnail: svgThumb('#121f18', '#0c0c0e', '🐍', 'SNAKES & LADDERS'),
      source: 'hidames',
      sourceLabel: 'HIDAMES Original',
      hostingMethod: 'internal',
      playUrl: 'snakes.html',
      status: 'published',
      featured: true,
      isNew: true,
      popularity: 960,
      createdAt: '2026-12-26'
    },
    {
      id: 'hidames-puzzle',
      title: 'HIDAMES Puzzle Studio',
      description: 'Solve infinite random image puzzles from Lorem Picsum or generate custom AI art puzzles with Easy, Medium, and Hard grids.',
      instructions: 'Choose Swap/Drag or Slide mode. Arrange every tile into its matching position to complete the artwork.',
      category: 'Puzzle',
      categorySlug: 'puzzle',
      tags: ['puzzle', 'casual', 'strategy'],
      thumbnail: svgThumb('#1a1724', '#0c0c0e', '🧩', 'PUZZLE STUDIO'),
      source: 'hidames',
      sourceLabel: 'HIDAMES Original',
      hostingMethod: 'internal',
      playUrl: 'puzzle.html',
      status: 'published',
      featured: true,
      isNew: true,
      popularity: 940,
      createdAt: '2026-12-26'
    }
  ];

  function slugifyCategory(cat) {
    const raw = String(cat || 'arcade').trim().toLowerCase();
    const map = {
      'action': 'action',
      'adventure': 'adventure',
      'arcade': 'arcade',
      'racing': 'racing',
      'puzzle': 'puzzle',
      'puzzles': 'puzzle',
      'sports': 'sports',
      'strategy': 'strategy',
      'multiplayer': 'multiplayer',
      '2 player': 'two-player',
      'two player': 'two-player',
      '2-player': 'two-player',
      'casual': 'casual',
      'board': 'board-games',
      'board games': 'board-games',
      'simulation': 'simulation'
    };
    if (map[raw]) return map[raw];
    const match = CATEGORIES.find(c => raw.includes(c.slug) || raw.includes(c.name.toLowerCase()));
    return match ? match.slug : 'arcade';
  }

  function normalizeCategoryName(slug) {
    const found = CATEGORIES.find(c => c.slug === slug);
    return found ? found.name : 'Arcade';
  }

  function mapGameMonetizeItem(item) {
    const slug = slugifyCategory(item.category);
    const id = `gm-${item.id || item.gameID || encodeURIComponent(item.title || '').slice(0, 24)}`;
    return {
      id,
      title: String(item.title || 'Partner Game'),
      description: String(item.description || 'Play this HTML5 partner game directly in your browser.'),
      instructions: String(item.instructions || 'Use mouse, keyboard, or touch controls shown in-game.'),
      category: normalizeCategoryName(slug),
      categorySlug: slug,
      tags: [slug],
      thumbnail: String(item.thumb || item.image || ''),
      source: 'gamemonetize',
      sourceLabel: 'GameMonetize',
      hostingMethod: 'iframe',
      embedUrl: String(item.url || ''),
      width: Number(item.width) || 800,
      height: Number(item.height) || 600,
      status: 'published',
      featured: false,
      isNew: false,
      popularity: 700,
      createdAt: item.date || '2026-12-01'
    };
  }

  function mapCommunityItem(row) {
    const slug = slugifyCategory(row.category);
    const src = row.source || 'community';
    const sourceLabel = src === 'gamemonetize'
      ? 'GameMonetize'
      : (src === 'hidames' ? 'HIDAMES Original' : (row.developer_name ? `By ${row.developer_name}` : 'Community'));
    return {
      id: row.slug || `comm-${row.id}`,
      dbId: row.id,
      slug: row.slug || `comm-${row.id}`,
      title: row.title,
      description: row.description || '',
      instructions: row.instructions || '',
      category: normalizeCategoryName(slug),
      categorySlug: slug,
      tags: [slug, row.mobile_compatible ? 'casual' : ''].filter(Boolean),
      thumbnail: row.thumbnail_url || svgThumb('#18181f', '#0c0c0e', '🎮', row.title),
      source: src,
      sourceLabel,
      hostingMethod: row.hosting_method || 'iframe',
      playUrl: row.hosting_method === 'internal' ? row.game_url : '',
      embedUrl: row.hosting_method === 'internal' ? '' : (row.game_url || ''),
      status: row.status || 'approved',
      featured: Boolean(row.is_featured),
      isNew: true,
      displayOrder: Number(row.display_order || 0),
      popularity: Number(row.plays || 500) + (row.is_popular ? 300 : 0) + (row.is_featured ? 150 : 0),
      createdAt: row.created_at || '2026-12-27'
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
    _cachedAll: null,
    _gmStatus: { configured: false, count: 0, error: null },
    _communityStatus: { configured: false, count: 0, error: null },

    async loadAll(forceRefresh = false) {
      if (this._cachedAll && !forceRefresh) return this._cachedAll;

      const byId = new Map();
      const seenTitles = new Set();

      ORIGINALS.forEach(g => {
        byId.set(g.id, g);
        seenTitles.add(g.title.toLowerCase());
      });

      // 1. Official GameMonetize Feed via Vercel Serverless Proxy
      try {
        const res = await fetch(window.HIDAMES_CONFIG.GAMEMONETIZE_API, { cache: 'default' });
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
            if (g.embedUrl && !byId.has(g.id) && !seenTitles.has(g.title.toLowerCase())) {
              byId.set(g.id, g);
              seenTitles.add(g.title.toLowerCase());
            }
          });
        }
      } catch (e) {
        this._gmStatus = { configured: false, count: 0, error: 'Feed endpoint unreachable' };
      }

      // 2. Published/Approved Games from Supabase (Admin-curated, GameMonetize & Community)
      await window.HIDAMES_AUTH.ensureConfig();
      const sb = window.HIDAMES_AUTH.getClient();
      if (sb) {
        try {
          const { data, error } = await sb
            .from('games')
            .select('*')
            .eq('status', 'approved')
            .order('display_order', { ascending: true })
            .order('created_at', { ascending: false })
            .limit(200);
          if (!error && Array.isArray(data)) {
            this._communityStatus = { configured: true, count: data.length, error: null };
            data.forEach(row => {
              const g = mapCommunityItem(row);
              if (!byId.has(g.id) && !seenTitles.has(g.title.toLowerCase())) {
                byId.set(g.id, g);
                seenTitles.add(g.title.toLowerCase());
              }
            });
          } else {
            this._communityStatus = { configured: true, count: 0, error: error ? error.message : null };
          }
        } catch (e) {
          this._communityStatus = { configured: true, count: 0, error: e.message };
        }
      }

      this._cachedAll = Array.from(byId.values());
      return this._cachedAll;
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

    renderGameCard(game) {
      const href = this.getPlayHref(game);
      const isFav = this.isFavorite(game.id);
      return `
        <article class="game-card" data-id="${game.id}" data-category="${game.categorySlug}" data-source="${game.source}">
          <div class="game-thumb-wrap">
            <img src="${game.thumbnail}" alt="${game.title}" loading="lazy" decoding="async">
            <span class="game-source-pill">${game.sourceLabel}</span>
            ${game.isNew ? '<span class="game-new-pill">NEW</span>' : ''}
            <button type="button" class="fav-toggle-btn ${isFav ? 'active' : ''}" data-fav-id="${game.id}" aria-label="Toggle favorite" title="Favorite">
              ${isFav ? '♥' : '♡'}
            </button>
          </div>
          <div class="game-card-body">
            <div class="game-card-meta">
              <span class="game-cat-label">${game.category}</span>
            </div>
            <h3 class="game-card-title">${game.title}</h3>
            <p class="game-card-desc">${game.description}</p>
            <div class="game-card-actions">
              <a href="${href}" class="btn-gold" data-play-id="${game.id}">Play Now</a>
            </div>
          </div>
        </article>
      `;
    }
  };
})();
