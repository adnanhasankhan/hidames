// Vercel Serverless Function: Official GameMonetize JSON Feed Proxy
// Supports BOTH official GameMonetize endpoints:
//   1. https://gamemonetize.com/feed.php?format=0&num=100&page=1&type=html5
//   2. https://rss.gamemonetize.com/rssfeed.php?format=json&amount=100&category=All&type=html5&popularity=newest&company=All
// Configure GAMEMONETIZE_FEED_URL in Vercel Project Settings -> Environment Variables.

const ALLOWED_HOSTS = ['gamemonetize.com', 'www.gamemonetize.com', 'rss.gamemonetize.com'];

const RSS_POPULARITY_MAP = {
  popular: 'mostplayed',
  mostplayed: 'mostplayed',
  hot: 'hotgames',
  hotgames: 'hotgames',
  best: 'bestgames',
  bestgames: 'bestgames',
  newest: 'newest'
};

function normalizeHttpsUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('https://')) return s;
  // Upgrade http -> https only for official GameMonetize CDN hosts
  if (/^http:\/\/([a-z0-9-]+\.)*gamemonetize\.(com|co)(\/|$)/i.test(s)) {
    return s.replace(/^http:\/\//i, 'https://');
  }
  return '';
}

async function fetchJsonFeed(urlStr, isFresh) {
  const response = await fetch(urlStr, {
    headers: {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (compatible; HIDAMES-Bot/1.0; +https://hidames.vercel.app)'
    },
    redirect: 'follow',
    cache: isFresh ? 'no-store' : 'default'
  });

  if (!response.ok) {
    return { ok: false, status: response.status, error: `GameMonetize feed returned HTTP ${response.status}` };
  }

  const rawText = await response.text();
  if (!rawText || !rawText.trim()) {
    return { ok: true, status: response.status, list: [], meta: null };
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch (parseErr) {
    const snippet = rawText.replace(/\s+/g, ' ').slice(0, 140);
    return {
      ok: false,
      status: response.status,
      error: `Feed did not return valid JSON (ensure format=0 or format=json). Preview: ${snippet}`
    };
  }

  if (Array.isArray(data)) {
    return { ok: true, status: response.status, list: data, meta: null };
  }

  const list = Array.isArray(data.games)
    ? data.games
    : (Array.isArray(data.data) ? data.data : []);
  const totalCandidate = data.total ?? data.total_games ?? data.totalCount ?? null;
  const pageCandidate = data.page ?? data.current_page ?? null;
  const totalPagesCandidate = data.total_pages ?? data.totalPages ?? null;

  const meta = (totalCandidate !== null || pageCandidate !== null || totalPagesCandidate !== null)
    ? {
        totalCount: Number.isFinite(Number(totalCandidate)) ? Number(totalCandidate) : null,
        currentPage: Number.isFinite(Number(pageCandidate)) ? Number(pageCandidate) : null,
        totalPages: Number.isFinite(Number(totalPagesCandidate)) ? Number(totalPagesCandidate) : null
      }
    : null;

  return { ok: true, status: response.status, list, meta };
}

function buildUpstreamUrl(baseFeedUrl, query) {
  const forceRss = String(query.endpoint || '').trim().toLowerCase() === 'rss';
  let targetUrl = forceRss
    ? new URL('https://rss.gamemonetize.com/rssfeed.php')
    : new URL(baseFeedUrl);

  const isRss = targetUrl.pathname.toLowerCase().includes('rssfeed.php');

  const reqNumRaw = Number(query.num);
  const reqNum = Number.isFinite(reqNumRaw) && reqNumRaw >= 1
    ? Math.min(500, Math.floor(reqNumRaw))
    : null;

  const reqPageRaw = Number(query.page);
  const reqPage = Number.isFinite(reqPageRaw) && reqPageRaw >= 1
    ? Math.min(50, Math.floor(reqPageRaw))
    : null;

  const reqSort = String(query.sort || '').trim().toLowerCase();
  const reqType = String(query.type || '').trim().toLowerCase();
  const reqCategory = String(query.category || '').trim();
  const reqAmount = String(query.amount || '').trim();

  if (isRss) {
    targetUrl.searchParams.set('format', 'json');
    if (!targetUrl.searchParams.has('company')) targetUrl.searchParams.set('company', 'All');
    if (reqAmount && /^all$/i.test(reqAmount)) {
      targetUrl.searchParams.set('amount', 'All');
    } else if (reqNum) {
      targetUrl.searchParams.set('amount', String(reqNum));
    } else if (!targetUrl.searchParams.has('amount')) {
      targetUrl.searchParams.set('amount', 'All');
    }

    if (reqCategory) {
      targetUrl.searchParams.set('category', reqCategory);
    } else if (!targetUrl.searchParams.has('category')) {
      targetUrl.searchParams.set('category', 'All');
    }

    if (['html5', 'mobile'].includes(reqType)) {
      targetUrl.searchParams.set('type', reqType);
    } else if (!targetUrl.searchParams.has('type')) {
      targetUrl.searchParams.set('type', 'html5');
    }

    if (reqSort && RSS_POPULARITY_MAP[reqSort]) {
      targetUrl.searchParams.set('popularity', RSS_POPULARITY_MAP[reqSort]);
    } else if (!targetUrl.searchParams.has('popularity')) {
      targetUrl.searchParams.set('popularity', 'newest');
    }
  } else {
    // feed.php endpoint
    targetUrl.searchParams.set('format', '0');
    if (reqNum) targetUrl.searchParams.set('num', String(reqNum));
    if (reqPage) targetUrl.searchParams.set('page', String(reqPage));
    if (['popular', 'newest', 'best', 'hot'].includes(reqSort)) {
      targetUrl.searchParams.set('sort', reqSort);
    }
    if (['html5', 'mobile'].includes(reqType)) {
      targetUrl.searchParams.set('type', reqType);
    }
    if (reqCategory && reqCategory.toLowerCase() !== 'all') {
      targetUrl.searchParams.set('category', reqCategory);
    }
  }

  return { targetUrl, isRss };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const query = req.query || {};
  const isFresh = query.fresh === '1' || query.fresh === 'true' || Boolean(query._t);

  // Admin fresh requests must never be cached by Vercel Edge or browser
  if (isFresh) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  } else {
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=600');
  }

  const baseFeedUrl = (process.env.GAMEMONETIZE_FEED_URL || '').trim();
  if (!baseFeedUrl) {
    return res.status(200).json({
      configured: false,
      games: [],
      message: 'GAMEMONETIZE_FEED_URL is missing in Vercel Environment Variables. Add it, Save, and Redeploy.'
    });
  }

  try {
    const { targetUrl, isRss } = buildUpstreamUrl(baseFeedUrl, query);

    if (targetUrl.protocol !== 'https:' || !ALLOWED_HOSTS.includes(targetUrl.hostname.toLowerCase())) {
      return res.status(200).json({
        configured: true,
        games: [],
        error: 'GAMEMONETIZE_FEED_URL must use an official https://gamemonetize.com or https://rss.gamemonetize.com URL.'
      });
    }

    console.log('[GameMonetize Proxy] Fetching:', targetUrl.toString(), { isFresh, isRss });

    let result = await fetchJsonFeed(targetUrl.toString(), isFresh);
    let actualUrlUsed = targetUrl.toString();

    // If passing optional sort/type/category caused failure or 0 rows on feed.php, retry cleanly
    if (!isRss && (!result.ok || result.list.length === 0) && (targetUrl.searchParams.has('sort') || targetUrl.searchParams.has('type') || targetUrl.searchParams.has('category'))) {
      const retryUrl = new URL(baseFeedUrl);
      retryUrl.searchParams.set('format', '0');
      if (targetUrl.searchParams.has('num')) retryUrl.searchParams.set('num', targetUrl.searchParams.get('num'));
      if (targetUrl.searchParams.has('page')) retryUrl.searchParams.set('page', targetUrl.searchParams.get('page'));
      console.log('[GameMonetize Proxy] Retrying without optional filters:', retryUrl.toString());
      const retry = await fetchJsonFeed(retryUrl.toString(), isFresh);
      if (retry.ok && retry.list.length > 0) {
        result = retry;
        actualUrlUsed = retryUrl.toString();
      }
    }

    if (!result.ok) {
      return res.status(200).json({
        configured: true,
        requestUrl: actualUrlUsed,
        feedEndpoint: isRss ? 'rssfeed.php' : 'feed.php',
        fresh: isFresh,
        games: [],
        error: result.error
      });
    }

    const seenUrls = new Set();
    const games = [];
    let skippedInvalid = 0;
    let duplicatesRemoved = 0;

    for (const item of result.list) {
      if (!item || typeof item !== 'object') {
        skippedInvalid++;
        continue;
      }
      const title = String(item.title || '').trim();
      const gameUrl = normalizeHttpsUrl(item.url);
      const thumbUrl = normalizeHttpsUrl(item.thumb || item.image || '');

      if (!title || !gameUrl) {
        skippedInvalid++;
        continue;
      }
      const key = gameUrl.toLowerCase();
      if (seenUrls.has(key)) {
        duplicatesRemoved++;
        continue;
      }
      seenUrls.add(key);

      games.push({
        id: String(item.id || item.gameID || '').trim(),
        title,
        description: String(item.description || '').trim(),
        instructions: String(item.instructions || '').trim(),
        url: gameUrl,
        thumb: thumbUrl,
        category: String(item.category || 'Arcade').trim(),
        tags: String(item.tags || '').trim(),
        width: Number(item.width) || 800,
        height: Number(item.height) || 600,
        date: item.date || null
      });
    }

    const search = String(query.q || '').trim().toLowerCase();
    const filtered = search
      ? games.filter(g =>
          g.title.toLowerCase().includes(search) ||
          g.category.toLowerCase().includes(search) ||
          g.tags.toLowerCase().includes(search)
        )
      : games;

    console.log('[GameMonetize Proxy] Result:', {
      url: actualUrlUsed,
      rawCount: result.list.length,
      uniqueValid: games.length,
      filteredCount: filtered.length,
      duplicatesRemoved,
      skippedInvalid,
      hasMeta: Boolean(result.meta)
    });

    return res.status(200).json({
      configured: true,
      requestUrl: actualUrlUsed,
      feedEndpoint: isRss ? 'rssfeed.php' : 'feed.php',
      fresh: isFresh,
      rawCount: result.list.length,
      duplicatesRemoved,
      skippedInvalid,
      count: filtered.length,
      totalCount: result.meta ? result.meta.totalCount : null,
      hasPaginationMeta: Boolean(result.meta),
      paginationMeta: result.meta,
      games: filtered
    });
  } catch (err) {
    console.error('[GameMonetize Proxy] Error:', err);
    return res.status(200).json({
      configured: true,
      fresh: isFresh,
      games: [],
      error: err.message || 'Unable to fetch GameMonetize feed'
    });
  }
}
