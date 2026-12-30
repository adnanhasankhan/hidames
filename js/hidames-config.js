/* ==========================================================================
   HIDAMES PLATFORM CONFIGURATION
   Supports both Vercel Environment Variables (/api/public-config) and
   direct client config. NEVER place SUPABASE_SERVICE_ROLE_KEY in frontend code.
   ========================================================================== */

window.HIDAMES_CONFIG = {
  SUPABASE_URL: window.HIDAMES_SUPABASE_URL || 'https://broayzunkvrxxvtasvqq.supabase.co',
  SUPABASE_ANON_KEY: window.HIDAMES_SUPABASE_ANON_KEY || 'sb_publishable_nvuVJr5hys6oUO01_61enQ_xCdhsBKq',
  GAMEMONETIZE_API: '/api/gamemonetize'
};

window.HIDAMES_AUTH = {
  client: null,
  _envLoaded: false,

  async ensureConfig() {
    if (this.isConfigured() || this._envLoaded) return;
    this._envLoaded = true;
    try {
      const res = await fetch('/api/public-config');
      if (res.ok) {
        const cfg = await res.json();
        if (cfg.supabaseUrl) window.HIDAMES_CONFIG.SUPABASE_URL = cfg.supabaseUrl;
        if (cfg.supabaseAnonKey) window.HIDAMES_CONFIG.SUPABASE_ANON_KEY = cfg.supabaseAnonKey;
      }
    } catch (e) {}
  },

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
    await this.ensureConfig();
    const client = this.getClient();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data ? data.session : null;
  },

  async getUser() {
    const session = await this.getSession();
    return session ? session.user : null;
  },

  async isAdmin() {
    const user = await this.getUser();
    if (!user) return { ok: false, reason: 'unauthenticated', user: null };
    const client = this.getClient();
    const { data: profile, error } = await client
      .from('profiles')
      .select('id, display_name, role')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      // Fallback: check SECURITY DEFINER RPC in case direct table grants are restricted
      const { data: rpcIsAdmin, error: rpcError } = await client.rpc('is_admin');
      if (!rpcError) {
        if (rpcIsAdmin === true) {
          return { ok: true, user, profile: { id: user.id, role: 'admin' } };
        }
        return { ok: false, reason: 'forbidden', error: 'This account does not have admin role.', user, profile: null };
      }

      if (error.code === '42501' || /permission denied/i.test(error.message || '')) {
        return {
          ok: false,
          reason: 'permission_denied',
          error: 'permission denied for table profiles. Run supabase-schema.sql (Section 5 grants) in Supabase SQL Editor.',
          user,
          profile: null
        };
      }
      return { ok: false, reason: 'error', error: error.message, user, profile: null };
    }
    if (!profile) {
      return { ok: false, reason: 'no_profile', error: `No row in public.profiles for user ${user.id}`, user, profile: null };
    }
    if (profile.role !== 'admin') {
      return { ok: false, reason: 'forbidden', error: `Current role is "${profile.role}" (expected "admin")`, user, profile };
    }
    return { ok: true, user, profile };
  },

  async signIn(email, password) {
    await this.ensureConfig();
    const client = this.getClient();
    if (!client) {
      throw new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in Vercel Environment Variables or js/hidames-config.js.');
    }
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async signUp(email, password, displayName, username = '') {
    await this.ensureConfig();
    const client = this.getClient();
    if (!client) {
      throw new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in Vercel Environment Variables or js/hidames-config.js.');
    }
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName,
          username: username || displayName,
          role: 'player'
        }
      }
    });
    if (error) throw error;
    return data;
  },

  async resetPassword(email) {
    await this.ensureConfig();
    const client = this.getClient();
    if (!client) {
      throw new Error('Supabase is not configured.');
    }
    const redirectTo = `${window.location.origin}/login.html`;
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
    return true;
  },

  async signOut() {
    const client = this.getClient();
    if (!client) return;
    await client.auth.signOut();
  }
};
