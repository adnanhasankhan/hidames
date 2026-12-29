/* ==========================================================================
   HIDAMES PLATFORM CONFIGURATION
   Configure your real Supabase credentials & GameMonetize proxy here.
   ========================================================================== */

window.HIDAMES_CONFIG = {
  // Supabase Project Credentials (required for User Accounts, Developer Uploads & Admin Approval)
  SUPABASE_URL: window.HIDAMES_SUPABASE_URL || '',
  SUPABASE_ANON_KEY: window.HIDAMES_SUPABASE_ANON_KEY || '',

  // Vercel Serverless Endpoint that proxies your official GameMonetize Publisher JSON feed
  // (Set GAMEMONETIZE_FEED_URL in Vercel Environment Variables)
  GAMEMONETIZE_API: '/api/gamemonetize',

  // Admin email allowlist (client UI guard; real enforcement happens via Supabase RLS)
  ADMIN_EMAILS: []
};

window.HIDAMES_AUTH = {
  client: null,

  isConfigured() {
    const cfg = window.HIDAMES_CONFIG;
    return Boolean(
      window.supabase &&
      cfg.SUPABASE_URL &&
      cfg.SUPABASE_ANON_KEY &&
      !cfg.SUPABASE_URL.includes('YOUR_')
    );
  },

  getClient() {
    if (!this.isConfigured()) return null;
    if (!this.client) {
      const cfg = window.HIDAMES_CONFIG;
      this.client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    }
    return this.client;
  },

  async getSession() {
    const client = this.getClient();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data ? data.session : null;
  },

  async getUser() {
    const session = await this.getSession();
    return session ? session.user : null;
  },

  async signIn(email, password) {
    const client = this.getClient();
    if (!client) {
      throw new Error('Supabase is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in js/hidames-config.js.');
    }
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async signUp(email, password, displayName) {
    const client = this.getClient();
    if (!client) {
      throw new Error('Supabase is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in js/hidames-config.js.');
    }
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName, role: 'player' } }
    });
    if (error) throw error;
    return data;
  },

  async signOut() {
    const client = this.getClient();
    if (!client) return;
    await client.auth.signOut();
  }
};
