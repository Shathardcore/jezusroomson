/**
 * «Желудок мегалодона» for several players: one stomach, the same enemies for everybody (see game/coop.ts).
 * The lead's enemies go out as a packed snapshot; the others run the same chase code between snapshots, drift towards
 * the real positions and report their hits. XP gems are personal copies, kills belong to whoever landed the last hit.
 */
import { Coop, Unpack, pk, pks, type CoopMate } from '@/game/coop';
import type { EvStart } from '@/game/events';
import type { WorldContext } from '@/game/types';
import { BOSSES, ENEMIES, SWARMS, WKEYS, type EKey, type WKey } from './defs';
import type { Enemy, Shot, Sim } from './sim';

const EKEYS = Object.keys(ENEMIES) as EKey[];
/** farther than this from the middle of the team nobody goes */
const LEASH = 1300;

/** 0 = fighting, 1 = knocked out, 2 = choosing a card (can't be hurt) */
export type MateSt = 0 | 1 | 2;
export interface MP {
  x: number; y: number; f: number; m: number; h: number; s: MateSt; l: number;
  /** weapon levels as digits, area %, chill level, view size */
  w: string; a: number; c: number; v: number;
  /** weapon picked · final score · kills · revive progress % */
  r: number; q: number; k: number; b: number; t: number;
  hit?: string; sh?: string; fx?: number[][];
}
interface MW { t: number; x: number; y: number; e: string; k?: string; b?: number[][]; m?: [string, number][]; o?: '' | 'win' | 'dead' }

export interface Mate { m: CoopMate<MP>; p: MP; x: number; y: number; walk: number; cats: number }
export interface Ghost { k: WKey; x: number; y: number; vx: number; vy: number; r: number; age: number; l: number; o: Mate }

export class Party {
  readonly coop: Coop<MP, MW>;
  readonly mates = new Map<string, Mate>();
  /** mates' shots, only drawn */
  shots: Ghost[] = [];
  sim: Sim | null = null;
  picked = false; choosing = false; view = 900; moving = false;
  /** the fight has begun (everyone took a weapon) */
  on = false;
  private hits = new Map<number, { e: Enemy; d: number; x: number; y: number }>();
  private outSh = ''; private nSh = 0; private outFx: number[][] = [];
  private outK = ''; private outB: number[][] = []; private outM: [string, number][] = [];
  /** enemies I have finished off, waiting for the lead's word */
  private dead = new Map<number, number>();

  constructor(ctx: WorldContext, private e: EvStart) {
    this.coop = new Coop<MP, MW>(ctx, e, 'meg.co', {
      me: () => this.packMe(),
      world: () => this.packWorld(),
      onMate: (m, p) => this.gotMate(m, p),
      onWorld: (w) => this.gotWorld(w),
      onLead: () => {
        const s = this.sim;
        if (!s) return;
        s.bosses = BOSSES.filter((b) => b[0] > s.t); s.swarms = SWARMS.filter((v) => v > s.t);
        s.takeIds();
      },
      onGone: (m) => { this.mates.delete(m.id); this.shots = this.shots.filter((g) => g.o.m !== m); },
    });
  }
  get lead(): boolean { return this.coop.lead; }
  /** players in the fight, me included */
  get n(): number { return this.mates.size + 1; }
  get chill(): number { let c = 0; this.mates.forEach((m) => (c = Math.max(c, m.p.c))); return c; }
  get waiting(): CoopMate<MP>[] { return this.coop.here.filter((m) => !m.p?.r); }

  /** Enemies appear outside everybody's screen. */
  widest(): number { let v = this.view; this.mates.forEach((m) => (v = Math.max(v, m.p.v))); return v; }

  // ---------- used by the sim ----------
  target(x: number, y: number): { x: number; y: number } {
    const s = this.sim!;
    let b: { x: number; y: number } = s.p, bd = s.down ? Infinity : (s.p.x - x) ** 2 + (s.p.y - y) ** 2;
    this.mates.forEach((m) => { if (m.p.s === 1) return; const d = (m.x - x) ** 2 + (m.y - y) ** 2; if (d < bd) { bd = d; b = m; } });
    return b;
  }
  /** A random fighter to spawn around. */
  someone(r: number): { x: number; y: number } {
    const a: { x: number; y: number }[] = [...this.mates.values()].filter((m) => m.p.s !== 1);
    if (!this.sim!.down || !a.length) a.push(this.sim!.p);
    return a[Math.floor(r * a.length)];
  }
  near(x: number, y: number, R: number): boolean { return [...this.mates.values()].some((m) => m.p.s !== 1 && Math.hypot(m.x - x, m.y - y) < R); }
  leash(p: { x: number; y: number }): void {
    if (!this.mates.size) return;
    let x = 0, y = 0;
    this.mates.forEach((m) => { x += m.x; y += m.y; });
    x /= this.mates.size; y /= this.mates.size;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d > LEASH) { p.x = x + ((p.x - x) / d) * LEASH; p.y = y + ((p.y - y) / d) * LEASH; }
  }
  hit(e: Enemy, d: number, kx: number, ky: number): void {
    const h = this.hits.get(e.id);
    if (h) { h.d += d; h.x += kx; h.y += ky; } else this.hits.set(e.id, { e, d, x: kx, y: ky });
  }
  gone(e: Enemy): void { this.dead.set(e.id, performance.now() + 900); }
  killed(e: Enemy): void { this.outK += pk(e.id, 2) + pk(EKEYS.indexOf(e.type), 1) + pks(e.x - this.cx) + pks(e.y - this.cy) + pk(e.by ? this.e.players.indexOf(e.by) : this.coop.meI, 1); }
  tell(m: string, t: number): void { this.outM.push([m, t]); }
  bullets(b: { x: number; y: number; vx: number; vy: number; r: number }[]): void { for (const o of b) this.outB.push([o.x, o.y, o.vx, o.vy, o.r].map(Math.round)); }
  shot(b: Shot): void {
    const p = this.sim!.p;
    if (this.nSh >= 14) return;
    this.nSh++;
    this.outSh += pk(WKEYS.indexOf(b.k), 1) + pks(b.x - p.x) + pks(b.y - p.y) + pks(b.vx) + pks(b.vy) + pk(b.r, 1);
  }
  show(kind: number, x: number, y: number, a: number, b: number): void { if (this.outFx.length < 10) this.outFx.push([kind, x, y, a, b].map(Math.round)); }

  // ---------- packets ----------
  private cx = 0; private cy = 0;
  private packMe(): MP {
    const s = this.sim;
    if (!s) return { x: 0, y: 0, f: 1, m: 0, h: 1, s: 0, l: 1, w: '', a: 100, c: 0, v: 900, r: 0, q: 0, k: 0, b: 0, t: 0 };
    const out: MP = {
      x: Math.round(s.p.x), y: Math.round(s.p.y), f: s.p.face, m: this.moving ? 1 : 0, h: +(s.p.hp / s.maxHp()).toFixed(2), s: s.down ? 1 : this.choosing ? 2 : 0, l: s.lv,
      w: WKEYS.map((k) => s.W[k].lv).join(''), a: Math.round(s.areaK() * 100), c: s.P.chill, v: Math.round(this.view), r: this.picked ? 1 : 0,
      q: s.final(), k: s.kills, b: Math.round(s.rev * 100), t: Math.floor(s.t),
    };
    if (this.hits.size && !this.lead) {
      out.hit = '';
      for (const [id, h] of this.hits) out.hit += pk(id, 2) + pk(Math.ceil(h.d), 2) + pk(h.x / 20 + 45, 1) + pk(h.y / 20 + 45, 1);
    }
    this.hits.clear();
    if (this.outSh) out.sh = this.outSh;
    if (this.outFx.length) out.fx = this.outFx;
    this.outSh = ''; this.nSh = 0; this.outFx = [];
    return out;
  }
  private packWorld(): MW {
    const s = this.sim;
    if (!s || !this.on) return { t: -1, x: 0, y: 0, e: '' };
    let e = '';
    for (const o of s.E) if (o.hp > 0) e += pk(o.id, 2) + pk(EKEYS.indexOf(o.type), 1) + pks(o.x - this.cx) + pks(o.y - this.cy) + pk(Math.ceil(o.hp), 2);
    const w: MW = { t: +s.t.toFixed(2), x: this.cx, y: this.cy, e };
    if (this.outK) w.k = this.outK;
    if (this.outB.length) w.b = this.outB;
    if (this.outM.length) w.m = this.outM;
    if (s.over) w.o = s.over;
    this.outK = ''; this.outB = []; this.outM = [];
    // packed positions are relative to where I stand (kills are packed as they happen, so move the origin only here)
    this.cx = Math.round(s.p.x); this.cy = Math.round(s.p.y);
    return w;
  }
  private gotMate(m: CoopMate<MP>, p: MP): void {
    let g = this.mates.get(m.id);
    if (!g) this.mates.set(m.id, (g = { m, p, x: p.x, y: p.y, walk: 0, cats: 0 }));
    g.p = p;
    const s = this.sim;
    if (!s) return;
    if (p.hit && this.lead) {
      const by = new Map(s.E.map((e) => [e.id, e])), u = new Unpack(p.hit);
      while (u.more) {
        const e = by.get(u.n(2)), d = u.n(2), kx = (u.n(1) - 45) * 20, ky = (u.n(1) - 45) * 20;
        if (!e || e.hp <= 0) continue;
        e.hp -= d; e.by = m.id; e.kx += kx; e.ky += ky; e.fl = 0.08;
      }
    }
    if (p.sh) {
      const u = new Unpack(p.sh);
      while (u.more) {
        const k = WKEYS[u.n(1)], x = p.x + u.s2(), y = p.y + u.s2(), vx = u.s2(), vy = u.s2(), r = u.n(1);
        if (this.shots.length < 160) this.shots.push({ k, x, y, vx, vy, r, age: 0, l: k === 'orange' ? 1.05 : k === 'tape' ? 2.6 : 2.2, o: g });
      }
    }
    for (const [kind, x, y, a, b] of p.fx ?? []) s.fx.push(kind ? { kind: 'zap', x, y, x2: a, y2: b, t: 0, l: 0.18 } : { kind: 'ring', x, y, R: a, t: 0, l: 0.4 });
  }
  private gotWorld(w: MW): void {
    const s = this.sim;
    if (w.t < 0) return;
    this.on = true;
    if (!s || s.over) return;
    const dt = w.t - s.t;
    s.t = Math.abs(dt) > 0.6 ? w.t : s.t + dt * 0.15;
    const now = performance.now();
    this.dead.forEach((till, id) => { if (now > till) this.dead.delete(id); });
    const mine = new Map(s.E.map((e) => [e.id, e])), next: Enemy[] = [];
    if (w.k) {
      const u = new Unpack(w.k);
      while (u.more) {
        const id = u.n(2), type = EKEYS[u.n(1)], x = w.x + u.s2(), y = w.y + u.s2(), by = u.n(1);
        const e = mine.get(id) ?? s.mk(id, type, x, y);
        mine.delete(id);
        s.fallen(e, by === this.coop.meI);
      }
    }
    const u = new Unpack(w.e);
    while (u.more) {
      const id = u.n(2), type = EKEYS[u.n(1)], x = w.x + u.s2(), y = w.y + u.s2(), hp = u.n(2);
      if (this.dead.has(id)) continue;
      let e = mine.get(id);
      if (!e || e.type !== type) { e = s.mk(id, type, x, y); e.hp = hp; e.max = Math.max(hp, e.max); }
      else {
        if (hp < e.hp - 1) { e.hp = hp; e.fl = Math.max(e.fl, 0.08); }
        e.cx = x - e.x; e.cy = y - e.y;
        if (Math.hypot(e.cx, e.cy) > 260) { e.x = x; e.y = y; e.cx = e.cy = 0; }
      }
      next.push(e);
    }
    s.E = next;
    for (const [x, y, vx, vy, r] of w.b ?? []) s.EB.push({ x, y, vx, vy, r, l: 4 });
    for (const [m, t] of w.m ?? []) { s.say(m, t); if (m.startsWith('boss:')) s.onSfx('boss'); }
    if (w.o) { s.over = w.o; s.E.length = 0; }
  }

  /** Every frame, after the sim's step. */
  step(dt: number): void {
    const s = this.sim;
    this.mates.forEach((m) => {
      const k = Math.min(1, dt * 12), dx = m.p.x - m.x, dy = m.p.y - m.y;
      if (Math.hypot(dx, dy) > 400) { m.x = m.p.x; m.y = m.p.y; } else { m.x += dx * k; m.y += dy * k; }
      if (m.p.m) m.walk += dt * 10;
      m.cats += dt * 3;
    });
    if (s) {
      for (const b of this.shots) {
        b.age += dt;
        if (b.k === 'tape' && b.age > 0.55) { const dx = b.o.x - b.x, dy = b.o.y - b.y, d = Math.hypot(dx, dy) || 1; b.vx += ((dx / d) * 900 - b.vx) * dt * 3; b.vy += ((dy / d) * 900 - b.vy) * dt * 3; if (d < 20) b.l = 0; }
        else if (b.k !== 'orange') { b.vx *= 1 - dt * (b.k === 'tape' ? 1.6 : 0.4); b.vy *= 1 - dt * (b.k === 'tape' ? 1.6 : 0.4); }
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.k !== 'tape' && s.E.some((e) => Math.abs(e.x - b.x) < e.r + b.r && Math.abs(e.y - b.y) < e.r + b.r)) { b.l = 0; if (b.k === 'bubbles') s.fx.push({ kind: 'pop', x: b.x, y: b.y, t: 0, l: 0.35, R: 50 }); }
      }
      this.shots = this.shots.filter((b) => b.age < b.l);
      if (this.lead && this.on && !s.over && s.down && [...this.mates.values()].every((m) => m.p.s === 1)) { s.over = 'dead'; s.onSfx('die'); }
    }
    this.coop.tick();
  }
}
