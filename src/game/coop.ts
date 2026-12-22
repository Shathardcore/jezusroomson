/**
 * One shared match without a server (megalodon, Kotoridor, the mine).
 *
 * Everybody simulates their own hero, weapons and incoming damage, so controls never lag. The enemies, bosses and the
 * clock belong to the "lead": the first player of the match who is still there. Everyone sends one packet `{p, w?}`
 * a few times a second: `p` = my hero, shots and hits, `w` = the world, only from the lead. All players hold a full
 * copy of the world, so when the lead leaves or freezes the next one simply carries on (`onLead`).
 */
import type { EvStart } from './events';
import type { WorldContext } from './types';

export interface CoopMate<P> { id: string; name: string; /** index in the match = colour */ i: number; at: number; p: P | null; gone: boolean }

export interface CoopHooks<P, W> {
  me(): P;
  world(): W;
  onMate(m: CoopMate<P>, p: P): void;
  onWorld(w: W): void;
  /** I run the enemies from now on */
  onLead?(): void;
  onGone?(m: CoopMate<P>): void;
}

/** Colour of player number i of a match. */
export const COOP_COL = ['#5be3a8', '#6ab8ff', '#ffb04a', '#ff7ac0', '#c9a0ff', '#ffe45a', '#ff6a5a', '#8af0ff'];

/** silent this long = gone (a closed tab, lost internet); the first packet may take longer (loading) */
const LOST = 4000, GRACE = 12000;
/** the whole match sends about this many packets a second (free Supabase tier) */
const BUDGET = 45;

export class Coop<P, W> {
  readonly mates: CoopMate<P>[];
  lead: boolean;
  /** match index of the current lead (mod players); only grows, so a player who froze doesn't take the world back */
  private from = 0;
  private sendT = 0;
  private last = performance.now();
  private offs: (() => void)[] = [];
  private closed = false;

  constructor(private ctx: WorldContext, private e: EvStart, private tag: string, private h: CoopHooks<P, W>) {
    const now = performance.now();
    this.mates = e.players.map((id, i) => ({ id, name: ctx.net.nameOf(id), i, at: now + GRACE, p: null, gone: false })).filter((m) => m.id !== ctx.net.myId);
    this.lead = e.players[0] === ctx.net.myId;
    this.offs.push(ctx.net.onEvent(tag, (d, from) => this.recv(d as { s: string; l: number; p?: P; w?: W; bye?: 1 }, from)));
  }
  get meI(): number { return Math.max(0, this.e.players.indexOf(this.ctx.net.myId)); }
  /** Mates still in the match. */
  get here(): CoopMate<P>[] { return this.mates.filter((m) => !m.gone); }
  mate(id: string): CoopMate<P> | undefined { return this.mates.find((m) => m.id === id); }
  get hz(): number { return Math.max(5, Math.min(10, BUDGET / (this.here.length + 1))); }

  private recv(d: { s: string; l: number; p?: P; w?: W; bye?: 1 }, from: string): void {
    const m = this.mate(from);
    if (this.closed || !m || d.s !== this.e.id) return;
    if (d.bye) { this.drop(m); return; }
    m.gone = false;
    // the lead only moves forward; whoever is behind (it froze and was replaced) gives the world up
    if (d.l > this.from) { this.from = d.l; this.lead = false; this.elect(); }
    m.at = performance.now();
    if (d.p) { m.p = d.p; this.h.onMate(m, d.p); }
    if (d.w && !this.lead && m.i === this.from % this.e.players.length) this.h.onWorld(d.w);
  }
  private drop(m: CoopMate<P>): void {
    if (m.gone) return;
    m.gone = true;
    this.h.onGone?.(m);
    this.elect();
  }
  /** Move the lead on while its owner is gone. */
  private elect(): void {
    const n = this.e.players.length, me = this.meI;
    for (let k = 0; k < n; k++) {
      const i = this.from % n;
      if (i === me % n || !this.mates.find((m) => m.i === i)?.gone) break;
      this.from++;
    }
    const lead = this.from % n === me;
    if (lead && !this.lead) { this.lead = true; this.h.onLead?.(); }
    this.lead = lead;
  }
  /** Every frame. */
  tick(): void {
    if (this.closed) return;
    const now = performance.now(), gap = now - this.last;
    this.last = now;
    // my own tab froze: nobody is lost, give the others time to be heard again
    if (gap > 1500) for (const m of this.mates) m.at = Math.max(m.at, now);
    for (const m of this.mates) if (!m.gone && now - m.at > LOST) this.drop(m);
    if ((this.sendT -= gap / 1000) > 0) return;
    this.sendT = Math.max(-0.05, this.sendT) + 1 / this.hz;
    this.send();
  }
  send(): void {
    if (this.closed) return;
    this.ctx.net.event(this.tag, { s: this.e.id, l: this.from, p: this.h.me(), ...(this.lead ? { w: this.h.world() } : {}) });
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.ctx.net.event(this.tag, { s: this.e.id, l: this.from, bye: 1 });
    this.offs.forEach((f) => f());
  }
}

// ---------- compact numbers: JSON-safe base-91 digits, so 250 enemies fit into ~2 KB ----------
const AB = Array.from({ length: 92 }, (_, i) => String.fromCharCode(35 + i)).filter((c) => c !== '\\').join('');
const N = AB.length;
const IX = Object.fromEntries([...AB].map((c, i) => [c, i])) as Record<string, number>;
/** Signed limit of a 2-digit number. */
export const HALF = (N * N) >> 1;
/** 0 … 91^w − 1 */
export function pk(v: number, w: number): string {
  let n = Math.max(0, Math.min(N ** w - 1, Math.round(v) || 0)), s = '';
  for (let i = 0; i < w; i++) { s = AB[n % N] + s; n = Math.floor(n / N); }
  return s;
}
/** signed, 2 digits: ±4140 */
export const pks = (v: number): string => pk(Math.max(-HALF, Math.min(HALF, Math.round(v) || 0)) + HALF, 2);
export class Unpack {
  i = 0;
  constructor(private s: string) {}
  get more(): boolean { return this.i < this.s.length; }
  n(w: number): number { let v = 0; for (let k = 0; k < w; k++) v = v * N + (IX[this.s[this.i++]] ?? 0); return v; }
  s2(): number { return this.n(2) - HALF; }
}
