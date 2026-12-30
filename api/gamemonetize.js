// Vercel Serverless Function: Official GameMonetize Publisher JSON Feed Proxy
// Configure GAMEMONETIZE_FEED_URL in Vercel Project Settings -> Environment Variables
// Official format: https://gamemonetize.com/feed.php?format=0&num=60&page=1&type=html5&sort=popular
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const baseFeedUrl = process.env.GAMEMONETIZE_FEED_URL;
  if (!baseFeedUrl) {
    return res.status(200).json({
      configured: false,
      games: [],
      message: 'Set GAMEMONETIZE_FEED_URL in Vercel Environment Variables using your official GameMonetize RSS/JSON Builder URL.'
    });
  }

  try {
    const targetUrl = new URL(baseFeedUrl);

    // Force JSON format (GameMonetize format=0 returns JSON)
    if (!targetUrl.searchParams.has('format')) {
      targetUrl.searchParams.set('format', '0');
    }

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

    const response = await fetch(targetUrl.toString(), {
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      return res.status(200).json({
        configured: true,
        games: [],
        error: `GameMonetize feed returned HTTP ${response.status}`
      });
    }

    const rawText = await response.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch (parseErr) {
      return res.status(200).json({
        configured: true,
        games: [],
        error: 'Feed did not return valid JSON. Make sure GAMEMONETIZE_FEED_URL uses format=0 (JSON).'
      });
    }

    const rawList = Array.isArray(data) ? data : (Array.isArray(data.games) ? data.games : []);
    const seenUrls = new Set();
    const games = [];

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const title = String(item.title || '').trim();
      const gameUrl = String(item.url || '').trim();
      const thumbUrl = String(item.thumb || item.image || '').trim();

      // Skip invalid or non-HTTPS playable URLs
      if (!title || !gameUrl.startsWith('https://')) continue;
      const key = gameUrl.toLowerCase();
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);

      games.push({
        id: String(item.id || item.gameID || '').trim(),
        title,
        description: String(item.description || '').trim(),
        instructions: String(item.instructions || '').trim(),
        url: gameUrl,
        thumb: thumbUrl.startsWith('https://') ? thumbUrl : '',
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
