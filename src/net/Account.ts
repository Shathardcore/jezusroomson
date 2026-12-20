/**
 * Optional player account (Supabase Auth): Steam, Google, or email + password.
 *
 * - Guests never touch this module's network side; their progress stays in `Save` (local only).
 * - Steam sign-in goes through the classic project's edge function `steam-auth`, which sends the
 *   player back to `?r=<url>` with Supabase tokens in the #hash, like Google and email links do.
 * - Everything server-side that comes later (tokens/currency, shared records, wagers) must key on
 *   `Account.user.id` and talk to Supabase through `Account.client()` with the player's JWT.
 *   Never trust anything the browser claims about balances; see docs/HANDOFF.md → Economy.
 */
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { SUPABASE_URL } from '@/config';
import { Save } from '@/engine/Save';
import { supabase } from './supabase';

export type Provider = 'steam' | 'google' | 'email';

/** What the game knows about a signed-in player. Extend here (not in UI code) when the server grows. */
export interface Profile {
  /** Supabase auth user id (uuid): the key for every server-side table. */
  id: string;
  provider: Provider;
  /** Display name: own nick if set, else the provider's name, else the email prefix. */
  name: string;
  avatar: string;
  email: string;
  steamId: string;
  createdAt: string;
  /** Raw user_metadata for future fields. */
  meta: Record<string, unknown>;
}

/** Error codes the UI translates (`acc.e.<code>`); anything else is shown as Supabase's text. */
export type AccErr =
  | 'creds' | 'unconfirmed' | 'exists' | 'weak' | 'email' | 'rate' | 'net' | 'redirect' | 'steam' | 'short';

export class AccountError extends Error {
  constructor(public code: AccErr | null, msg: string) { super(msg); }
}

type Listener = (p: Profile | null) => void;
const AUTH_KEY = 'jr3.auth';

/** Where every auth flow comes back to: this page without query or hash (matches the allow-list `…/jezusroomson/**`). */
const back = () => location.origin + location.pathname;

function slim(u: User): Profile {
  const m = (u.user_metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const steamId = str(m.steam_id);
  const prov = steamId ? 'steam' : u.app_metadata?.provider === 'google' ? 'google' : 'email';
  const name = (str(m.nick) || str(m.name) || str(m.full_name) || str(m.given_name) || (u.email ?? '').split('@')[0] || 'Player').slice(0, 16);
  return {
    id: u.id, provider: prov, name, steamId, meta: m, createdAt: u.created_at,
    avatar: str(m.avatar_url) || str(m.picture), email: u.email ?? '',
  };
}

function mapErr(e: unknown): AccountError {
  const err = e as { code?: string; message?: string; status?: number; name?: string };
  const msg = err?.message ?? String(e);
  const c = err?.code ?? '';
  const code: AccErr | null =
    c === 'invalid_credentials' || /invalid login/i.test(msg) ? 'creds'
    : c === 'email_not_confirmed' || /not confirmed/i.test(msg) ? 'unconfirmed'
    : c === 'user_already_exists' || c === 'email_exists' || /already registered/i.test(msg) ? 'exists'
    : c === 'weak_password' || /password should/i.test(msg) ? 'weak'
    : c === 'email_address_invalid' || c === 'validation_failed' || /invalid.*email|email.*invalid/i.test(msg) ? 'email'
    : c.startsWith('over_') || err?.status === 429 ? 'rate'
    : err?.name === 'AuthRetryableFetchError' || /fetch|network/i.test(msg) ? 'net'
    : null;
  return new AccountError(code, msg);
}

class AccountImpl {
  user: Profile | null = null;
  /** True while the player came back from a "reset password" mail and must choose a new password. */
  recovery = false;
  /** Error text returned by a provider redirect (shown once in the account panel). */
  redirectError = '';
  /** Set right after an email confirmation link signed the player in. */
  justConfirmed = false;
  private sb: SupabaseClient | null = null;
  private started: Promise<void> | null = null;
  private fns = new Set<Listener>();

  /** Call once at boot. Loads supabase-js only if there is a stored session or a redirect to finish. */
  init(): Promise<void> {
    const h = location.hash;
    const redirect = /access_token=|error_description=|error=/.test(h);
    let stored = false;
    try { stored = !!localStorage.getItem(AUTH_KEY); } catch { /* private mode */ }
    if (!redirect && !stored) return Promise.resolve();
    return this.start(redirect ? h : '');
  }

  private start(hash = ''): Promise<void> {
    this.started ??= (async () => {
      const p = new URLSearchParams(hash.replace(/^#/, ''));
      if (hash) history.replaceState(null, '', location.pathname + location.search);
      let sb: SupabaseClient;
      try { sb = this.sb = await supabase(); } catch { this.redirectError = 'net'; return; }
      sb.auth.onAuthStateChange((ev, s) => {
        if (ev === 'PASSWORD_RECOVERY') this.recovery = true;
        // defer: calling auth methods inside this callback can deadlock supabase-js
        setTimeout(() => this.apply(s), 0);
      });
      if (p.get('error_description') || p.get('error')) {
        this.redirectError = (p.get('error_description') || p.get('error') || '').replace(/\+/g, ' ');
      } else if (p.get('access_token') && p.get('refresh_token')) {
        if (p.get('type') === 'recovery') this.recovery = true;
        if (p.get('type') === 'signup') this.justConfirmed = true;
        const { error } = await sb.auth.setSession({ access_token: p.get('access_token')!, refresh_token: p.get('refresh_token')! });
        if (error) this.redirectError = mapErr(error).message;
      }
      const { data } = await sb.auth.getSession();
      this.apply(data.session);
    })();
    return this.started;
  }

  private apply(s: Session | null): void {
    const before = JSON.stringify(this.user);
    this.user = s?.user ? slim(s.user) : null;
    if (this.user) {
      const nick = Save.get('nick', '');
      if (!nick || /^Player\d*$/.test(nick)) Save.set('nick', this.user.name);
    }
    if (JSON.stringify(this.user) !== before) this.fns.forEach((f) => f(this.user));
  }

  /** Subscribe to sign-in / sign-out. Returns an unsubscribe function. */
  on(fn: Listener): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }

  /** The shared Supabase client (with the player's session if signed in), for RPCs and tables. */
  async client(): Promise<SupabaseClient> {
    await this.start();
    return this.sb ?? supabase();
  }

  /** Current access token (JWT) for edge functions, or null for guests. */
  async token(): Promise<string | null> {
    if (!this.user) return null;
    const { data } = await (await this.client()).auth.getSession();
    return data.session?.access_token ?? null;
  }

  /** Leaves the page for Steam / Google and comes back signed in. */
  async signIn(provider: 'steam' | 'google'): Promise<void> {
    if (provider === 'steam') {
      location.href = `${SUPABASE_URL}/functions/v1/steam-auth?r=${encodeURIComponent(back())}`;
      return;
    }
    const sb = await this.client();
    const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: back() } });
    if (error) throw mapErr(error);
  }

  async signInEmail(email: string, password: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw mapErr(error);
  }

  /** Creates an account. Confirm email is ON, so the player must click the link in the mail first. */
  async signUpEmail(email: string, password: string, nick: string): Promise<void> {
    if (password.length < 6) throw new AccountError('short', 'short');
    const sb = await this.client();
    const { data, error } = await sb.auth.signUp({
      email: email.trim(), password,
      options: { emailRedirectTo: back(), data: { nick: nick.trim().slice(0, 16) || undefined } },
    });
    if (error) throw mapErr(error);
    // with confirmation on, an already registered address returns a user without identities instead of an error
    if (data.user && !data.user.identities?.length) throw new AccountError('exists', 'exists');
  }

  async resendConfirm(email: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: back() } });
    if (error) throw mapErr(error);
  }

  async resetPassword(email: string): Promise<void> {
    const sb = await this.client();
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: back() });
    if (error) throw mapErr(error);
  }

  async setPassword(password: string): Promise<void> {
    if (password.length < 6) throw new AccountError('short', 'short');
    const sb = await this.client();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw mapErr(error);
    this.recovery = false;
  }

  /** Stores the nick on the account (user_metadata.nick) so it follows the player to other devices. */
  async setName(nick: string): Promise<void> {
    const n = nick.trim().slice(0, 16);
    if (!n) return;
    Save.set('nick', n);
    const sb = await this.client();
    const { data, error } = await sb.auth.updateUser({ data: { nick: n } });
    if (error) throw mapErr(error);
    if (data.user) this.apply({ user: data.user } as Session);
  }

  async signOut(): Promise<void> {
    const sb = await this.client();
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    this.recovery = false;
    this.apply(null);
  }
}

export const Account = new AccountImpl();
