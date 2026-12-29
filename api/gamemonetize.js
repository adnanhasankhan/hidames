// Vercel Serverless Function: Official GameMonetize Publisher JSON Feed Proxy
// Configure GAMEMONETIZE_FEED_URL in Vercel Project Settings -> Environment Variables
// Example from GameMonetize RSS Builder: https://gamemonetize.com/feed.php?format=json&amount=60
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const feedUrl = process.env.GAMEMONETIZE_FEED_URL;
  if (!feedUrl) {
    return res.status(200).json({
      configured: false,
      games: [],
      message: 'Set GAMEMONETIZE_FEED_URL in Vercel Environment Variables using your official GameMonetize RSS/JSON Builder URL.'
    });
  }

  try {
    const response = await fetch(feedUrl, {
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      return res.status(200).json({
        configured: true,
        games: [],
        error: `GameMonetize feed returned HTTP ${response.status}`
      });
    }

    const data = await response.json();
    const games = Array.isArray(data) ? data : (Array.isArray(data.games) ? data.games : []);

    // Cache on Vercel edge CDN for 1 hour to protect performance & publisher quota
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=600');
    return res.status(200).json({
      configured: true,
      count: games.length,
      games
    });
  } catch (err) {
    return res.status(200).json({
      configured: true,
      games: [],
      error: err.message || 'Unable to fetch GameMonetize feed'
    });
  }
}
