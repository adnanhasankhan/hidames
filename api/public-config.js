// Exposes ONLY safe public client configuration from Vercel Environment Variables.
// NEVER expose SUPABASE_SERVICE_ROLE_KEY here.
export default function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=60');
  return res.status(200).json({
    supabaseUrl:
      process.env.SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      'https://broayzunkvrxxvtasvqq.supabase.co',
    supabaseAnonKey:
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
      'sb_publishable_nvuVJr5hys6oUO01_61enQ_xCdhsBKq'
  });
}
