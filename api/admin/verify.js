// Vercel Serverless Endpoint: Server-side Admin Authorization Verification
// Verifies the caller's Supabase JWT and checks public.is_admin() on the database.
// NEVER exposes SUPABASE_SERVICE_ROLE_KEY or trusts client-side role flags.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return res.status(401).json({ ok: false, reason: 'unauthenticated', error: 'Missing authorization token.' });
  }

  const accessToken = match[1].trim();
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    'https://broayzunkvrxxvtasvqq.supabase.co';
  const supabaseAnonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
    'sb_publishable_nvuVJr5hys6oUO01_61enQ_xCdhsBKq';

  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(500).json({ ok: false, reason: 'config_error', error: 'Supabase environment variables are missing.' });
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, '');

  try {
    // 1. Validate the JWT directly with Supabase Auth
    const userRes = await fetch(`${baseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!userRes.ok) {
      return res.status(401).json({ ok: false, reason: 'unauthenticated', error: 'Invalid or expired session.' });
    }

    const user = await userRes.json();
    if (!user || !user.id) {
      return res.status(401).json({ ok: false, reason: 'unauthenticated', error: 'Invalid user session.' });
    }

    // 2. Verify admin role strictly via database SECURITY DEFINER RPC
    const rpcRes = await fetch(`${baseUrl}/rest/v1/rpc/is_admin`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: '{}'
    });

    if (!rpcRes.ok) {
      const errText = await rpcRes.text();
      return res.status(403).json({
        ok: false,
        reason: 'rpc_error',
        error: `Admin verification failed (HTTP ${rpcRes.status}). Make sure supabase-schema.sql has been executed.`,
        detail: errText.slice(0, 200)
      });
    }

    const isAdmin = await rpcRes.json();
    if (isAdmin !== true) {
      return res.status(403).json({
        ok: false,
        reason: 'forbidden',
        error: 'Access denied: this account does not have administrator privileges.'
      });
    }

    return res.status(200).json({
      ok: true,
      user: {
        id: user.id,
        email: user.email || ''
      }
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      reason: 'server_error',
      error: 'Unable to verify administrator privileges right now.'
    });
  }
}
