/**
 * The player's tokens (◈) and owned shop items.
 *
 * - Guests: a local wallet in `Save` ('wallet'), applying the same rules as the server (economy.ts).
 *   Local tokens are only for local fun: no wagers, no tables.
 * - Signed in: the balance lives on the server (Supabase, tables jr_*, functions jr_state / jr_earn /
 *   jr_buy in supabase/economy.sql, jr_open / jr_stake / jr_report / jr_result in wagers.sql). The browser
 *   only asks; the server checks daily caps, gaps between claims, plausible scores, prices and ownership,
 *   and decides multiplayer results by the players' majority (it also pays mp.* rewards itself).
 *
 * Content reaches this through `ctx.wallet` (WalletApi in types.ts).
 */
import { Save } from '@/engine/Save';
import { Account } from '@/net/Account';
import type { MatchResult } from './types';
import { FAM_CAP, FREE_ITEMS, PRICE, SOURCE, dailyFor, utcDay, type Fam } from './economy';

export interface EarnResult { got: number; best: boolean; why?: 'cap' | 'fast' | 'bad' | 'off' | 'srv' }
export interface BuyResult { ok: boolean; why?: 'owned' | 'needs' | 'funds' | 'bad' | 'off' }

interface Local {
  bal: number;
  owned: string[];
  day: string;
  /** today's claims per source: [count, tokens] */
  n: Record<string, [number, number]>;
  /** last claim time per source (ms) */
  last: Record<string, number>;
  best: Record<string, number>;
}
const KEY = 'wallet';
const blank = (): Local => ({ bal: 0, owned: [], day: utcDay(), n: {}, last: {}, best: {} });

interface Daily { day: string; c: Record<string, number>; done: string[] }

type Fn = () => void;

class WalletImpl {
  bal = 0;
  private owned = new Set<string>();
  /** true = balance is the server's (signed in and the server answered) */
  server = false;
  /** signed in but the server failed: earning and buying are off until it answers */
  down = false;
  private fns = new Set<Fn>();
  /** Game shows a toast for each earn (set by Game). */
  onEarn: (got: number, src: string, best: boolean) => void = () => {};
  onDaily: (id: string, n: number) => void = () => {};

  constructor() {
    this.loadLocal();
    Account.on(() => void this.refresh());
    if (Account.user) void this.refresh();
  }

  on(fn: Fn): () => void { this.fns.add(fn); return () => this.fns.delete(fn); }
  private emit(): void { this.fns.forEach((f) => f()); }
  owns(id: string): boolean { return FREE_ITEMS.includes(id) || this.owned.has(id); }
  get signedIn(): boolean { return !!Account.user; }
  /** Wagers need a server wallet (signed in + server reachable). */
  get canStake(): boolean { return this.server && !this.down; }

  private loadLocal(): void {
    const l = this.local();
    if (Account.user) return;
    this.server = false;
    this.bal = l.bal;
    this.owned = new Set(l.owned);
  }
  private local(): Local {
    const l = { ...blank(), ...Save.get<Local>(KEY, blank()) };
    if (l.day !== utcDay()) { l.day = utcDay(); l.n = {}; }
    return l;
  }

  /** Re-read the balance (after sign-in/out, or from the shop). */
  async refresh(): Promise<void> {
    if (!Account.user) { this.down = false; this.loadLocal(); this.emit(); return; }
    try {
      const r = await this.rpc<{ bal: number; owned: string[] }>('jr_state', {});
      this.bal = r.bal;
      this.owned = new Set(r.owned ?? []);
      this.server = true;
      this.down = false;
    } catch (e) {
      console.warn('[wallet] server', e);
      this.server = false;
      this.down = true;
      this.bal = 0;
      this.owned = new Set();
    }
    this.emit();
  }

  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const sb = await Account.client();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw error;
    return data as T;
  }

  /** Claim tokens for something done in play. `score` matters for record sources (`rec.*`). */
  async earn(src: string, score = 0): Promise<EarnResult> {
    const rule = SOURCE[src];
    if (!rule) return { got: 0, best: false, why: 'bad' };
    let res: EarnResult;
    if (Account.user) {
      if (this.down) await this.refresh();
      if (this.down) return { got: 0, best: false, why: 'off' };
      try {
        const r = await this.rpc<{ got: number; bal: number; best: boolean; why?: EarnResult['why'] }>('jr_earn', { p_src: src, p_score: Math.floor(score) });
        this.bal = r.bal;
        res = { got: r.got, best: !!r.best, why: r.why ?? undefined };
      } catch (e) { console.warn('[wallet] earn', e); return { got: 0, best: false, why: 'off' }; }
    } else res = this.earnLocal(src, score);
    if (res.got > 0) { this.onEarn(res.got, src, res.best); this.emit(); }
    if (res.best) this.track('record');
    return res;
  }
  private earnLocal(src: string, score: number): EarnResult {
    const r = SOURCE[src];
    const l = this.local();
    const scored = r.max !== undefined;
    if (scored && (score <= 0 || score > r.max!)) return { got: 0, best: false, why: 'bad' };
    const [n] = l.n[src] ?? [0, 0];
    if (n >= r.cap) return { got: 0, best: false, why: 'cap' };
    if (Date.now() - (l.last[src] ?? 0) < r.gap * 1000) return { got: 0, best: false, why: 'fast' };
    let got = r.amount;
    const best = scored && score > (l.best[src] ?? 0);
    if (best) { got += r.bonus ?? 0; l.best[src] = score; }
    const famSum = Object.entries(l.n).filter(([s]) => SOURCE[s]?.fam === r.fam).reduce((a, [, v]) => a + v[1], 0);
    got = Math.max(0, Math.min(got, FAM_CAP[r.fam as Fam] - famSum));
    l.n[src] = [n + 1, (l.n[src]?.[1] ?? 0) + got];
    l.last[src] = Date.now();
    l.bal += got;
    Save.set(KEY, l);
    this.bal = l.bal;
    return { got, best, why: got ? undefined : 'cap' };
  }

  async buy(id: string): Promise<BuyResult> {
    const p = PRICE[id];
    if (!p) return { ok: false, why: 'bad' };
    if (!p.use && this.owns(id)) return { ok: false, why: 'owned' };
    if (p.needs && !this.owns(p.needs)) return { ok: false, why: 'needs' };
    if (this.bal < p.price) return { ok: false, why: 'funds' };
    if (Account.user) {
      if (this.down) return { ok: false, why: 'off' };
      try {
        const r = await this.rpc<{ ok: boolean; bal: number; why?: BuyResult['why'] }>('jr_buy', { p_item: id });
        this.bal = r.bal;
        if (!r.ok) { this.emit(); return { ok: false, why: r.why }; }
        if (!p.use) this.owned.add(id);
      } catch (e) { console.warn('[wallet] buy', e); return { ok: false, why: 'off' }; }
    } else {
      const l = this.local();
      l.bal -= p.price;
      if (!p.use) l.owned.push(id);
      Save.set(KEY, l);
      this.bal = l.bal;
      if (!p.use) this.owned.add(id);
    }
    this.emit();
    return { ok: true };
  }

  // ---- refereed matches + wagers (server only, supabase/wagers.sql) ----
  /** Register a match: mode (MP_MODES id), stake, roster of account ids (me included). */
  async open(match: string, stake: number, mode: string, roster: string[]): Promise<{ ok: boolean; why?: string }> {
    if (!this.canStake) return { ok: false, why: 'off' };
    try { return await this.rpc<{ ok: boolean; why?: string }>('jr_open', { p_match: match, p_stake: stake, p_mode: mode, p_roster: roster }); }
    catch (e) { console.warn('[wallet] open', e); return { ok: false, why: 'off' }; }
  }
  /** Join the match and pay its stake. The opener may register a moment later, so 'none' is retried. */
  async stake(match: string): Promise<{ ok: boolean; why?: string }> {
    if (!this.canStake) return { ok: false, why: 'off' };
    for (let i = 0; i < 8; i++) {
      try {
        const r = await this.rpc<{ ok: boolean; bal: number; why?: string }>('jr_stake', { p_match: match });
        this.bal = r.bal;
        this.emit();
        if (r.ok || r.why !== 'none') return { ok: r.ok, why: r.why };
      } catch (e) { console.warn('[wallet] stake', e); return { ok: false, why: 'off' }; }
      await new Promise((f) => setTimeout(f, 1500));
    }
    return { ok: false, why: 'none' };
  }
  /**
   * Report the result as my referee saw it. The server settles when more than half of the staked players
   * agree; then it pays the pot and the mp.* reward itself. Polls a few times for the outcome.
   */
  async report(match: string, winners: string[], top: string[]): Promise<MatchResult | null> {
    if (!this.canStake) return null;
    try {
      let r = { ok: false, why: '' } as { ok: boolean; why?: string };
      // 'early' = faster than the shortest plausible match: wait a little (clocks differ) and try again
      for (let i = 0; i < 4; i++) {
        r = await this.rpc<{ ok: boolean; why?: string }>('jr_report', { p_match: match, p_win: winners, p_top: top });
        if (r.ok || r.why !== 'early') break;
        await new Promise((f) => setTimeout(f, 4000));
      }
      if (!r.ok) { console.warn('[wallet] report', r.why); return null; }
      for (const wait of [600, 2500, 5000, 9000]) {
        await new Promise((f) => setTimeout(f, wait));
        const m = await this.rpc<MatchResult & { bal: number }>('jr_result', { p_match: match });
        if (!m.settled) continue;
        this.bal = m.bal;
        if (m.reward > 0 && m.src) this.onEarn(m.reward, m.src, false);
        this.emit();
        return m;
      }
    } catch (e) { console.warn('[wallet] report', e); }
    return null;
  }

  // ---- daily tasks ----
  daily(): { id: string; icon: string; n: number; c: number; done: boolean; i: number }[] {
    const d = this.dailyState();
    return dailyFor(d.day).map((q, i) => ({ ...q, i, c: Math.min(q.n, d.c[q.id] ?? 0), done: d.done.includes(q.id) }));
  }
  private dailyState(): Daily {
    const d = Save.get<Daily>('daily', { day: '', c: {}, done: [] });
    return d.day === utcDay() ? d : { day: utcDay(), c: {}, done: [] };
  }
  /** Count progress on a daily task kind ('race', 'mini', 'arena', 'cards', 'web', 'props', 'drive', 'record'). */
  track(id: string, k = 1): void {
    const d = this.dailyState();
    const list = dailyFor(d.day);
    const i = list.findIndex((q) => q.id === id);
    if (i < 0 || d.done.includes(id)) return;
    d.c[id] = (d.c[id] ?? 0) + k;
    if (d.c[id] >= list[i].n) {
      d.done.push(id);
      Save.set('daily', d);
      this.onDaily(id, list[i].n);
      void this.earn('daily.' + i);
      return;
    }
    Save.set('daily', d);
  }
}

export const Wallet = new WalletImpl();
