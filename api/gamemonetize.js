// Vercel Serverless Function: Official GameMonetize Publisher JSON Feed Proxy
// Configure GAMEMONETIZE_FEED_URL in Vercel Project Settings -> Environment Variables
// Official format: https://gamemonetize.com/feed.php?format=0&num=60&type=html5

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

async function fetchJsonFeed(urlObj) {
  const response = await fetch(urlObj.toString(), {
    headers: {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0 (compatible; HIDAMES-Bot/1.0; +https://hidames.vercel.app)'
    },
    redirect: 'follow'
  });

  if (!response.ok) {
    return { ok: false, error: `GameMonetize feed returned HTTP ${response.status}` };
  }

  const rawText = await response.text();
  if (!rawText || !rawText.trim()) {
    return { ok: true, list: [] };
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch (parseErr) {
    const snippet = rawText.replace(/\s+/g, ' ').slice(0, 120);
    return {
      ok: false,
      error: `Feed did not return valid JSON (make sure format=0 is set). Preview: ${snippet}`
    };
  }

  const list = Array.isArray(data)
    ? data
    : (Array.isArray(data.games) ? data.games : []);
  return { ok: true, list };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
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
    const targetUrl = new URL(baseFeedUrl);

    // Force JSON format (GameMonetize format=0 returns JSON)
    targetUrl.searchParams.set('format', '0');

    // Optional safe query passthrough for Admin Importer & Pagination
    const reqNum = Number(req.query && req.query.num);
    if (Number.isFinite(reqNum) && reqNum >= 1 && reqNum <= 100) {
      targetUrl.searchParams.set('num', String(Math.floor(reqNum)));
    }

    const reqPage = Number(req.query && req.query.page);
    if (Number.isFinite(reqPage) && reqPage >= 1 && reqPage <= 50) {
      targetUrl.searchParams.set('page', String(Math.floor(reqPage)));
    }

    const reqSort = String((req.query && req.query.sort) || '').trim().toLowerCase();
    if (['popular', 'newest', 'best', 'hot'].includes(reqSort)) {
      targetUrl.searchParams.set('sort', reqSort);
    }

    const reqType = String((req.query && req.query.type) || '').trim().toLowerCase();
    if (['html5', 'mobile'].includes(reqType)) {
      targetUrl.searchParams.set('type', reqType);
    }

    // Only allow official HTTPS GameMonetize feed hosts (prevents SSRF)
    const allowedHosts = ['gamemonetize.com', 'www.gamemonetize.com', 'rss.gamemonetize.com'];
    if (targetUrl.protocol !== 'https:' || !allowedHosts.includes(targetUrl.hostname.toLowerCase())) {
      return res.status(200).json({
        configured: true,
        games: [],
        error: 'GAMEMONETIZE_FEED_URL must use an official https://gamemonetize.com feed URL.'
      });
    }

    let result = await fetchJsonFeed(targetUrl);

    // If passing sort or type caused an empty list or error, retry cleanly with just format/num/page
    if ((!result.ok || result.list.length === 0) && (targetUrl.searchParams.has('sort') || targetUrl.searchParams.has('type'))) {
      const fallbackUrl = new URL(baseFeedUrl);
      fallbackUrl.searchParams.set('format', '0');
      if (targetUrl.searchParams.has('num')) fallbackUrl.searchParams.set('num', targetUrl.searchParams.get('num'));
      if (targetUrl.searchParams.has('page')) fallbackUrl.searchParams.set('page', targetUrl.searchParams.get('page'));
      const retry = await fetchJsonFeed(fallbackUrl);
      if (retry.ok && retry.list.length > 0) {
        result = retry;
      }
    }

    if (!result.ok) {
      return res.status(200).json({
        configured: true,
        games: [],
        error: result.error
      });
    }

    const seenUrls = new Set();
    const games = [];

    for (const item of result.list) {
      if (!item || typeof item !== 'object') continue;
      const title = String(item.title || '').trim();
      const gameUrl = normalizeHttpsUrl(item.url);
      const thumbUrl = normalizeHttpsUrl(item.thumb || item.image || '');

      if (!title || !gameUrl) continue;
      const key = gameUrl.toLowerCase();
      if (seenUrls.has(key)) continue;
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

    // Optional keyword filter
    const search = String((req.query && req.query.q) || '').trim().toLowerCase();
    const filtered = search
      ? games.filter(g =>
          g.title.toLowerCase().includes(search) ||
          g.category.toLowerCase().includes(search) ||
          g.tags.toLowerCase().includes(search)
        )
      : games;

    // Cache on Vercel edge CDN for 1 hour to protect performance & publisher quota
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=600');
    return res.status(200).json({
      configured: true,
      rawCount: result.list.length,
      count: filtered.length,
      games: filtered
    });
  } catch (err) {
    return res.status(200).json({
      configured: true,
      games: [],
      error: err.message || 'Unable to fetch GameMonetize feed'
    });
  }
}
