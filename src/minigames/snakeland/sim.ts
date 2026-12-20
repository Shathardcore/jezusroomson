/**
 * «Змеиный край» simulation: five open lands, each with three nests and a boss; the snake shoots
 * on its own (aim follows the mouse or the nearest threat), jumps over waves, levels up through
 * cards. Pure and seeded: versus runs share maps, loot and spawns. Cosmetic noise uses Math.random.
 */
import { BI, BR, BRW, CH, EN, WP, type BKey, type Biome, type Char, type CId, type EKind, type Meta, type PerkId, type WId } from './defs';

export const N = 128;
/** tiles: 0 grass, 1 tall grass, 2 variant, 3 liquid, 4 rock, 5 tree, 6 path */
export interface Pt { x: number; y: number }
export interface Wpn { id: WId; l: number; cd: number; u: Partial<Record<BKey, number>>; ph: number; pts: Pt[] }
export interface Ent extends Pt { id: number; k: EKind; hp: number; mhp: number; sp: number; r: number; xp: number; dmg: number; col: string; fly?: boolean; st: string; t: number; a: number; fl: number; dead?: boolean; hitW?: boolean; nest?: Nest | null; psn?: { t: number; d: number } | null; pt?: number; ra?: number; hop?: number; ha?: number; tx?: number; ty?: number; boss?: false }
export interface Boss extends Pt { boss: true; r: number; hp: number; mhp: number; c: string; c2: string; at: string[]; st: string; t: number; a: number; fl: number; phase: number; sp: number; z: number; ph: number; ca: number; tx: number; ty: number; sx: number; sy: number; hitW?: boolean; dead?: boolean }
export interface Nest extends Pt { hp: number; mhp: number; t: number; dead: boolean; k: EKind; fl: number }
export interface Item extends Pt { k: 'chest' | 'shrine' | 'apple'; open?: boolean; gold?: boolean }
export interface Shot extends Pt { vx: number; vy: number; t: number; l: number; dmg: number; r: number; c: string; pr: number; bn: number; hit: Record<string, 1>; poison: number; boom?: boolean; egg?: boolean; x0?: number; y0?: number; tx?: number; ty?: number; R?: number; z?: number }
export interface EShot extends Pt { vx: number; vy: number; t: number; l: number; r: number; dmg: number; c: string }
export interface Tg extends Pt { k: 'slime' | 'line' | 'circ' | 'wave'; t: number; l: number; r: number; a?: number; len?: number; w?: number; c?: string; rock?: boolean; done?: boolean; v?: number; dmg?: number; hitP?: boolean }
export interface Fx extends Pt { vx?: number; vy?: number; t: number; l: number; c?: string; s?: number; txt?: string; bolt?: Pt[]; ring?: number }
export interface Pu extends Pt { k: 'coin' | 'apple'; v: number }
export interface Opt { ic: string; key: string; arg?: Record<string, string | number>; dk: string; f: () => void }
export interface Card { title: string; arg?: Record<string, string | number>; sub: string; opts: Opt[] }

export interface Player extends Pt {
  c: Char; vx: number; vy: number; a: number; aim: number; aimD: number; hp: number; mhp: number; sp: number; dmgK: number; crit: number; mag: number;
  inv: number; jz: number; jt: number; jcd: number; jcdM: number; lv: number; xp: number; next: number; trail: (Pt & { z: number })[]; len: number; bodyK: number;
  w: Wpn; regen: number; quake: number; hood: number; coinK: number; safe: Pt; bodyT: number; rate: number;
}

const rngOf = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function vnoise(seed: number) {
  const r = rngOf(seed), g: number[] = [];
  for (let i = 0; i < 64 * 64; i++) g.push(r());
  const v = (x: number, y: number) => g[((y & 63) << 6) | (x & 63)];
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = sm(x - x0), fy = sm(y - y0); const a = v(x0, y0), b = v(x0 + 1, y0), c = v(x0, y0 + 1), d = v(x0 + 1, y0 + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
}
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Tunables (checked with the node bot, see docs/HANDOFF.md). */
export const BAL = {
  nestHp: 240, hpK: 0.55, bossHp: 1200, xpFade: 240, crowd: 18, crowdLv: 5, spMin: 0.45,
  eDmg0: 0.8, eDmgLv: 0.2, angry: 300, iframes: 0.8, healNext: 0.5,
};

export class SnakeLand {
  T = new Uint8Array(N * N); FOG = new Uint8Array(N * N); decor: (Pt & { k: number; s: number })[] = [];
  p!: Player; bi!: Biome; lv = 0; score = 0; kills = 0; coins = 0; t = 0; lt = 0;
  nests: Nest[] = []; items: Item[] = []; E: Ent[] = []; B: Shot[] = []; EB: EShot[] = []; FX: Fx[] = []; TG: Tg[] = []; PU: Pu[] = [];
  boss: Boss | null = null; portal: (Pt & { t: number }) | null = null;
  cards: Card[] = []; pendLv = 0; over: '' | 'dead' | 'win' = ''; endless = false; done = 0;
  shake = 0; hitstop = 0; msg = ''; msgArg: Record<string, string | number> = {}; msgT = 0; near: Item | null = null;
  /** sounds / achievements / versus */
  ev: string[] = [];
  wave = false; landT = 0; mapV = 0;
  private rnd: () => number; private eid = 0; private spT = 1; private hpK = 1; private pT = 0; private pW = false; private shT = 0; private rkT = 0; private angry = false; private seed: number;

  constructor(seed: number, ch: CId, wp: WId, meta: Meta, readonly versus = false) {
    this.seed = seed >>> 0 || 1;
    this.rnd = rngOf(this.seed);
    const c = CH.find((q) => q.id === ch) ?? CH[0], up = (k: keyof Meta['up']) => meta.up[k] ?? 0;
    const mhp = c.hp + up('hp') * 10;
    this.p = {
      c, x: N / 2, y: N / 2, vx: 0, vy: 0, a: 0, aim: 0, aimD: 5, hp: mhp, mhp, sp: c.sp * (1 + up('sp') * 0.04), dmgK: (c.dmgK ?? 1) * (1 + up('dmg') * 0.06),
      crit: c.crit ?? 0, mag: 1.4 + up('mag') * 0.5, inv: 0, jz: 0, jt: 0, jcd: 0, jcdM: 1.5, lv: 1, xp: 0, next: 8, trail: [], len: c.len, bodyK: c.bodyK ?? 1,
      w: { id: wp, l: 1, cd: 0, u: {}, ph: 0, pts: [] }, regen: 0, quake: c.quake ?? 0, hood: c.hood ? 0 : -1, coinK: c.coinK ?? 1, safe: { x: N / 2, y: N / 2 }, bodyT: 0, rate: 0,
    };
    this.startLevel(0);
  }

  // ---------- world ----------
  tile(x: number, y: number) { x = Math.floor(x); y = Math.floor(y); return x < 0 || y < 0 || x >= N || y >= N ? 4 : this.T[y * N + x]; }
  sol(x: number, y: number) { const t = this.tile(x, y); return t === 3 || t === 4 || t === 5 ? t : 0; }
  private gen(lv: number) {
    const seed = this.seed + lv * 977, T = this.T, c = N / 2, rnd = this.rnd;
    const n1 = vnoise(seed + 1), n2 = vnoise(seed + 2), n3 = vnoise(seed + 3);
    this.FOG.fill(0); this.decor = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const h = n1(x / 13, y / 13) * 0.7 + n1(x / 5, y / 5) * 0.3, m = n2(x / 8, y / 8), q = n3(x / 6, y / 6), d = Math.hypot(x - c, y - c);
      let t = 0;
      if (h < 0.3) t = 3; else if (m > 0.7 && h > 0.36) t = q > 0.5 ? 5 : 4; else if (m > 0.56) t = 1; else if (h > 0.6) t = 2;
      if (x < 2 || y < 2 || x >= N - 2 || y >= N - 2) t = 4;
      if (d < 10) t = d < 5 ? 6 : t === 3 || t === 4 || t === 5 ? 0 : t;
      T[y * N + x] = t;
    }
    const nests: Nest[] = [], a0 = rnd() * 6.28;
    for (let i = 0; i < 3; i++) {
      const a = a0 + i * 2.094 + (rnd() - 0.5) * 0.6, r = 32 + rnd() * 14, nx = c + Math.cos(a) * r, ny = c + Math.sin(a) * r;
      this.clear(nx, ny, 3.5); this.path(c, c, nx, ny);
      nests.push({ x: nx, y: ny, hp: 0, mhp: 0, t: 2, dead: false, k: 'beetle', fl: 0 });
    }
    const items: Item[] = [];
    for (let i = 0; i < 14; i++) { const p = this.landPt(12, 58); if (p) items.push({ k: 'chest', ...p }); }
    for (let i = 0; i < 3; i++) { const p = this.landPt(18, 56); if (p) { this.clear(p.x, p.y, 1.5); items.push({ k: 'shrine', ...p }); } }
    for (let i = 0; i < 40; i++) { const p = this.landPt(6, 60); if (p) items.push({ k: 'apple', ...p }); }
    for (let i = 0; i < 70; i++) { const p = this.landPt(4, 62); if (p) this.decor.push({ ...p, k: rnd() < 0.5 ? 0 : 1, s: rnd() }); }
    this.nests = nests; this.items = items;
  }
  private clear(x: number, y: number, r: number) {
    for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) { const tx = Math.floor(x + i), ty = Math.floor(y + j); if (tx > 2 && ty > 2 && tx < N - 2 && ty < N - 2 && i * i + j * j <= r * r) this.T[ty * N + tx] = 6; }
  }
  private path(x0: number, y0: number, x1: number, y1: number) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t + Math.sin(t * 9 + x0) * 2, y = y0 + (y1 - y0) * t + Math.cos(t * 7 + y0) * 2;
      // 2-wide and always clear (the classic left random holes: a nest could end up walled in)
      for (let j = -1; j <= 0; j++) for (let k = -1; k <= 0; k++) { const ix = Math.floor(x) + k, iy = Math.floor(y) + j; if (ix > 2 && iy > 2 && ix < N - 2 && iy < N - 2) { const o = this.T[iy * N + ix]; if (o === 3 || o === 4 || o === 5 || this.rnd() < 0.6) this.T[iy * N + ix] = 6; } }
    }
  }
  private landPt(r0: number, r1: number): Pt | null {
    for (let k = 0; k < 60; k++) {
      const a = this.rnd() * 6.28, r = r0 + this.rnd() * (r1 - r0), x = N / 2 + Math.cos(a) * r, y = N / 2 + Math.sin(a) * r;
      const t = this.T[Math.floor(y) * N + Math.floor(x)];
      if (t !== 3 && t !== 4 && t !== 5) return { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 };
    }
    return null;
  }
  startLevel(lv: number) {
    this.lv = lv; this.bi = BI[lv % BI.length]; this.gen(lv);
    const hpK = (this.hpK = 1 + BAL.hpK * lv + (lv >= BI.length ? 0.4 : 0));
    for (const n of this.nests) { n.mhp = n.hp = Math.round(BAL.nestHp * hpK); n.k = this.bi.en[1 + Math.floor(this.rnd() * (this.bi.en.length - 1))]; }
    this.E = []; this.B = []; this.EB = []; this.FX = []; this.TG = []; this.PU = []; this.boss = null; this.portal = null;
    this.spT = 1; this.lt = 0; this.pT = 0; this.pW = false; this.shT = 0; this.rkT = 0; this.angry = false; this.landT = 0;
    const p = this.p; p.x = p.y = N / 2 + 0.5; p.trail = []; p.vx = p.vy = 0; p.safe = { x: p.x, y: p.y };
    this.mapV++;
    this.say(lv >= BI.length ? 'sl.m.landN' : 'sl.m.land', { n: lv + 1, b: lv % BI.length });
  }
  private say(k: string, a: Record<string, string | number> = {}) { this.msg = k; this.msgArg = a; this.msgT = 2.6; }

  // ---------- helpers ----------
  private blocked(x: number, y: number, r: number, fly?: boolean) { return !fly && !!(this.sol(x - r, y - r) || this.sol(x + r, y - r) || this.sol(x - r, y + r) || this.sol(x + r, y + r)); }
  private moveC(o: Pt & { hitW?: boolean }, dx: number, dy: number, r: number, fly?: boolean) {
    if (!this.blocked(o.x + dx, o.y, r, fly)) o.x += dx; else o.hitW = true;
    if (!this.blocked(o.x, o.y + dy, r, fly)) o.y += dy; else o.hitW = true;
  }
  part(x: number, y: number, c: string, n: number, sp = 3, life = 0.5, sz = 0.12) {
    if (this.FX.length > 700) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = (0.3 + Math.random()) * sp; this.FX.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, l: life * (0.6 + Math.random() * 0.6), c, s: sz * (0.6 + Math.random() * 0.8) }); }
  }
  pop(x: number, y: number, txt: string, c = '#fff') { if (this.FX.length < 760) this.FX.push({ x, y, vx: 0, vy: -1.4, t: 0, l: 0.8, txt, c }); }
  private U(k: BKey) { return this.p.w.u[k] ?? 0; }

  // ---------- weapons ----------
  private shot(x: number, y: number, a: number, sp: number, l: number, dmg: number, r: number, c: string, ex: Partial<Shot> = {}) {
    const b: Shot = { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, l, dmg, r, c, pr: this.U('prc'), bn: this.U('bnc'), hit: {}, poison: this.p.w.id === 'spit' ? this.U('spc') : 0, ...ex };
    this.B.push(b); return b;
  }
  private fire(dt: number) {
    const p = this.p, w = p.w, d = WP[w.id];
    if (d.passive) return;
    w.cd -= dt;
    if (w.cd > 0) return;
    const a = p.aim, dm = d.dmg * (1 + 0.15 * this.U('dmg')) * p.dmgK, rk = 1 + 0.3 * this.U('size'), sk = 1 + 0.15 * this.U('spd'), cn = this.U('cnt');
    const hx = p.x + Math.cos(a) * 0.45, hy = p.y + Math.sin(a) * 0.45;
    if (w.id === 'spit') { const n = 1 + cn; for (let i = 0; i < n; i++) this.shot(hx, hy, a + (i - (n - 1) / 2) * 0.12, 14 * sk, 0.7 * sk, dm, 0.18 * rk, '#9af0ff'); this.ev.push('spit'); }
    else if (w.id === 'fan') { const n = 5 + cn * 2, spr = 0.9 + 0.15 * this.U('spc'); for (let i = 0; i < n; i++) this.shot(hx, hy, a + (i / (n - 1) - 0.5) * spr, 10, 0.5 * (1 + 0.12 * this.U('spc')), dm, 0.16 * rk, '#a8ff6a'); this.ev.push('fan'); }
    else if (w.id === 'fang') { const n = 1 + cn; for (let i = 0; i < n; i++) { const b = this.shot(hx, hy, a + (i - (n - 1) / 2) * 0.4, 11 * sk, 2.4 + 0.9 * this.U('spc'), dm, 0.3 * rk, '#fff6e0', { boom: true }); b.pr = 99; } this.ev.push('fang'); }
    else if (w.id === 'egg') {
      const n = 1 + cn;
      for (let i = 0; i < n; i++) { const D = Math.min(7, p.aimD || 6), a2 = a + (i - (n - 1) / 2) * 0.35; this.B.push({ x: hx, y: hy, x0: hx, y0: hy, tx: p.x + Math.cos(a2) * D, ty: p.y + Math.sin(a2) * D, vx: 0, vy: 0, t: 0, l: 0.7, dmg: dm, egg: true, R: (1.5 + 0.35 * this.U('spc')) * (1 + 0.15 * this.U('size')), r: 0.2 * rk, c: '#fff8e8', bn: this.U('bnc'), pr: 0, hit: {}, poison: 0 }); }
      this.ev.push('egg');
    } else if (w.id === 'bolt') {
      const ch = 2 + cn + this.U('bnc'), jr = 4 + 0.8 * this.U('spc'), hit: Record<string, 1> = {}, pts: Pt[] = [{ x: hx, y: hy }];
      let from: Pt = { x: hx, y: hy };
      for (let i = 0; i < ch; i++) {
        let best: Ent | Boss | Nest | null = null, bd = i ? jr : 8;
        for (const e of this.E) { if (hit[e.id] || e.dead) continue; const dd = dist(from, e); if (dd < bd) { bd = dd; best = e; } }
        if (this.boss && !hit.boss && dist(from, this.boss) < bd + this.boss.r) best = this.boss;
        if (!best) for (const n of this.nests) { if (!n.dead && !hit['n' + n.x] && dist(from, n) < bd + 1) { best = n; break; } }
        if (!best) break;
        if ('mhp' in best && 'k' in best && !('st' in best)) { hit['n' + best.x] = 1; this.dmgN(best as Nest, dm); }
        else { hit[(best as Boss).boss ? 'boss' : (best as Ent).id] = 1; this.dmgE(best as Ent | Boss, dm, from); }
        pts.push({ x: best.x, y: best.y }); from = best;
      }
      if (pts.length < 2) pts.push({ x: hx + Math.cos(a) * 4, y: hy + Math.sin(a) * 4 });
      this.FX.push({ x: hx, y: hy, bolt: pts, t: 0, l: 0.18 }); this.ev.push('bolt');
    }
    w.cd = d.cd * Math.pow(0.9, this.U('rate')) * (1 - Math.min(0.5, p.rate));
  }
  private thorns(dt: number) {
    const p = this.p, w = p.w;
    if (w.id !== 'thorn') return;
    const n = 3 + this.U('cnt'), R = 1.9 * (1 + 0.15 * this.U('size'));
    w.ph += dt * (3.2 + 0.8 * this.U('spc')); w.pts = [];
    for (let i = 0; i < n; i++) { const a = w.ph + (i * 6.283) / n; w.pts.push({ x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R }); }
    w.cd -= dt;
    if (w.cd > 0) return;
    w.cd = 0.25 * Math.pow(0.9, this.U('rate')) * (1 - Math.min(0.5, p.rate));
    const dm = WP.thorn.dmg * (1 + 0.15 * this.U('dmg')) * p.dmgK;
    for (const q of w.pts) {
      for (const e of this.E) if (!e.dead && dist(q, e) < e.r + 0.3) this.dmgE(e, dm, q);
      if (this.boss && dist(q, this.boss) < this.boss.r + 0.3) this.dmgE(this.boss, dm, q);
      for (const ns of this.nests) if (!ns.dead && dist(q, ns) < 1.2) this.dmgN(ns, dm);
    }
  }
  private nearE(o: Pt, R: number, skip: Record<string, 1>) { let best: Ent | null = null, bd = R; for (const e of this.E) { if (e.dead || skip[e.id]) continue; const d = dist(o, e); if (d < bd) { bd = d; best = e; } } return best; }

  // ---------- damage ----------
  private dmgE(e: Ent | Boss, d: number, from?: Pt) {
    if (e.dead) return;
    const cr = Math.random() < this.p.crit;
    if (cr) d *= 2;
    e.hp -= d; e.fl = 0.12;
    if (from) { const a = Math.atan2(e.y - from.y, e.x - from.x), kb = e.boss ? 0.05 : 0.25; this.moveC(e, Math.cos(a) * kb, Math.sin(a) * kb, e.r, !e.boss && (e as Ent).fly); }
    if (this.FX.length < 500) this.pop(e.x, e.y - 0.5, Math.round(d) + (cr ? '!' : ''), cr ? '#ffd04a' : '#fff');
    if (e.hp <= 0) this.kill(e);
  }
  private dmgN(n: Nest, d: number) {
    if (n.dead) return;
    n.hp -= d; n.fl = 0.12;
    if (n.hp > 0) return;
    n.dead = true; this.shake = 0.5; this.ev.push('nest');
    this.part(n.x, n.y, '#6a4a2a', 40, 5, 0.8, 0.2);
    this.score += 200 * (this.lv + 1); this.gainXp(12 + this.lv * 4);
    this.items.push({ k: 'chest', x: n.x, y: n.y, gold: true });
    const left = this.nests.filter((q) => !q.dead).length;
    if (left) this.say('sl.m.nest', { n: left }); else this.spawnBoss();
    this.mapV++;
  }
  private kill(e: Ent | Boss) {
    if (e.dead) return;
    e.dead = true;
    if (e.boss) { this.bossDown(); return; }
    this.kills++; this.score += 10 * (1 + this.lv);
    this.part(e.x, e.y, e.col || '#fff', 12, 3.5, 0.45); this.ev.push('kill');
    this.gainXp(e.xp);
    if (this.rnd() < 0.35) this.PU.push({ k: 'coin', x: e.x, y: e.y, v: 1 });
    if ((e.k === 'mouse' && this.rnd() < 0.25) || this.rnd() < 0.04) this.PU.push({ k: 'apple', x: e.x + 0.2, y: e.y, v: 1 });
    if (e.k === 'fbug') this.boom(e.x, e.y, 1.4, 0);
  }
  hurt(d: number, src?: Pt) {
    const p = this.p;
    if (p.inv > 0 || p.jz > 0.15 || this.over) return;
    if (p.hood === 0) { p.hood = 8; this.pop(p.x, p.y - 0.7, '🛡', '#e8c24a'); this.ev.push('hood'); p.inv = 0.6; return; }
    p.hp -= d; p.inv = BAL.iframes; this.shake = 0.35; this.hitstop = 0.06; this.ev.push('hurt');
    this.part(p.x, p.y, '#ff5a6a', 10, 3, 0.4);
    if (src) { const a = Math.atan2(p.y - src.y, p.x - src.x); p.vx += Math.cos(a) * 6; p.vy += Math.sin(a) * 6; }
    if (p.hp <= 0) { p.hp = 0; this.over = 'dead'; this.shake = 0.8; this.ev.push('die'); for (let i = 0; i < 5; i++) this.part(p.x, p.y, p.c.col[0], 14, 4, 0.8); }
  }
  private boom(x: number, y: number, R: number, dmgP: number, dm = 0) {
    this.part(x, y, '#ffb04a', 26, 6, 0.5, 0.2); this.part(x, y, '#555', 12, 3, 0.8, 0.25);
    this.shake = Math.max(this.shake, 0.3); this.ev.push('boom');
    this.FX.push({ ring: R, x, y, t: 0, l: 0.3 });
    const o = { x, y };
    if (dm) {
      for (const e of this.E) if (!e.dead && dist(e, o) < R + e.r) this.dmgE(e, dm, o);
      if (this.boss && dist(this.boss, o) < R + this.boss.r) this.dmgE(this.boss, dm, o);
      for (const n of this.nests) if (!n.dead && dist(n, o) < R + 1) this.dmgN(n, dm);
    }
    if (dmgP && dist(this.p, o) < R) this.hurt(dmgP, o);
  }
  private gainXp(v: number) {
    // staying too long in one land fades XP (classic: from 200 s) — the run should move on
    if (this.lt > 200) v *= Math.max(0.2, 1 - (this.lt - 200) / BAL.xpFade);
    if (this.portal) v *= 0.3;
    const p = this.p;
    p.xp += v;
    while (p.xp >= p.next) { p.xp -= p.next; p.lv++; p.next = Math.round(10 + p.lv * 8 + Math.pow(p.lv, 1.85)); this.pendLv++; }
  }

  // ---------- cards ----------
  wOpts(n: number): Opt[] {
    const w = this.p.w, L: Opt[] = [];
    for (const k of BRW[w.id]) {
      const b = BR[k], u = this.U(k);
      if (u >= b.max) continue;
      L.push({ ic: b.i, key: 'sl.opt.br', arg: { w: w.id, b: k, n: u + 1, m: b.max }, dk: k === 'spc' ? 'sl.spc.' + w.id : 'sl.brd.' + k, f: () => { w.u[k] = u + 1; w.l++; } });
    }
    this.shuffle(L);
    return L.slice(0, n);
  }
  private shuffle<T>(L: T[]) { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; }
  perkPool(): Opt[] {
    const p = this.p, W2 = this.wOpts(2);
    const pk = (id: PerkId | 'quake2', ic: string, f: () => void): Opt => ({ ic, key: 'sl.pk.' + id, dk: 'sl.pkd.' + id, f });
    const R: Opt[] = [
      pk('fangs', '💪', () => (p.dmgK *= 1.1)), pk('flex', '💨', () => (p.sp *= 1.07)), pk('hide', '❤️', () => { p.mhp += 20; p.hp = Math.min(p.mhp, p.hp + 40); }),
      pk('spring', '⤴', () => (p.jcdM *= 0.8)), pk('longer', '🐍', () => { p.len += 2; p.bodyK += 0.35; }), pk('sense', '🧲', () => (p.mag += 1)),
      pk('crit', '🎯', () => (p.crit += 0.08)), pk('venom', '⏱', () => (p.rate += 0.12)), pk('molt', '🌿', () => (p.regen += 1)),
      p.quake ? pk('quake2', '💥', () => p.quake++) : pk('quake', '💥', () => (p.quake = 1)),
    ];
    // no filler: each of these has a cap
    const capped = (o: Opt) => (o.key === 'sl.pk.venom' && p.rate >= 0.48) || (o.key === 'sl.pk.crit' && p.crit >= 0.5) || (o.key === 'sl.pk.spring' && p.jcdM < 0.6) || (o.key === 'sl.pk.sense' && p.mag > 5);
    this.shuffle(R);
    const rest = R.filter((o) => !capped(o));
    const out = W2.concat(rest.slice(0, 3 - W2.length));
    if (this.rnd() < 0.35 && rest.length > 3 && out.length > 1) out[1] = rest[3];
    return out;
  }
  pick(o: Opt | null) { if (o) o.f(); this.cards.shift(); this.ev.push('pick'); }

  // ---------- enemies ----------
  spawnE(k: EKind, x: number, y: number): Ent {
    const d = EN[k], pl = 1 + 0.07 * (this.p.lv - 1), hp = d.hp * this.hpK * pl;
    const e: Ent = { id: ++this.eid, k, x, y, hp, mhp: hp, sp: d.sp * (1 + this.lv * 0.05), r: d.r, xp: d.xp, dmg: d.dmg * (BAL.eDmg0 + this.lv * BAL.eDmgLv + 0.015 * (this.p.lv - 1)), col: d.col, fly: d.fly, st: 'go', t: this.rnd() * 2, a: 0, fl: 0 };
    this.E.push(e); return e;
  }
  private ambient(dt: number) {
    this.spT -= dt;
    if (this.spT > 0 || this.E.length >= BAL.crowd + this.lv * BAL.crowdLv + Math.min(12, this.p.lv)) return;
    this.spT = Math.max(BAL.spMin, 2 - this.lv * 0.3 - this.lt / 150 - this.p.lv * 0.03);
    for (let k = 0; k < 6; k++) {
      const a = this.rnd() * 6.28, r = 11 + this.rnd() * 4, x = this.p.x + Math.cos(a) * r, y = this.p.y + Math.sin(a) * r;
      const kind = this.bi.en[Math.floor(this.rnd() * this.bi.en.length)];
      if ((!EN[kind].fly && this.blocked(x, y, 0.4)) || x < 3 || y < 3 || x > N - 3 || y > N - 3) continue;
      this.spawnE(kind, x, y); break;
    }
  }
  private eStep(e: Ent, dt: number) {
    const P = this.p, d = dist(e, P), a = Math.atan2(P.y - e.y, P.x - e.x);
    e.t += dt;
    if (e.fl > 0) e.fl -= dt;
    if (e.psn) { e.psn.t -= dt; e.hp -= e.psn.d * dt; if (Math.random() < dt * 6) this.part(e.x, e.y, '#8aff6a', 1, 1, 0.4); if (e.hp <= 0) { this.kill(e); return; } if (e.psn.t <= 0) e.psn = null; }
    let mv = 0, ma = a;
    if (d > 30 && !e.nest) { e.dead = true; return; }
    switch (e.k) {
      case 'mouse': ma = a + Math.PI + Math.sin(e.t * 3) * 0.8; mv = d < 6 ? e.sp : e.sp * 0.3; break;
      case 'shade': mv = e.sp * (1 + 0.25 * Math.sin(e.t * 3)); break;
      case 'beetle': case 'crab': mv = e.sp; if (e.k === 'crab') ma = a + Math.sin(e.t * 2) * 0.9; break;
      case 'slug': mv = e.sp; if ((e.pt = (e.pt ?? 0) - dt) <= 0) { e.pt = 0.7; this.TG.push({ k: 'slime', x: e.x, y: e.y, t: 0, l: 5, r: 0.7 }); } break;
      case 'hedge':
        if (e.st === 'go') { mv = e.sp; if (d < 6 && e.t > 2) { e.st = 'tel'; e.t = 0; e.ra = a; this.TG.push({ k: 'line', x: e.x, y: e.y, a, len: 9, w: 0.7, t: 0, l: 0.8, r: 0 }); } }
        else if (e.st === 'tel') { if (e.t > 0.8) { e.st = 'roll'; e.t = 0; } }
        else if (e.st === 'roll') { mv = 11; ma = e.ra!; if (e.t > 0.9 || e.hitW) { e.st = 'go'; e.t = 0; e.hitW = false; } }
        break;
      case 'frog':
        if (e.st === 'go') {
          if (e.t > 1.1) { e.t = 0; e.hop = 0.35; e.ha = a + (this.rnd() - 0.5) * 1.2; }
          if ((e.hop ?? 0) > 0) { e.hop! -= dt; mv = 4.5; ma = e.ha!; }
          if (d < 5.2 && e.t > 0.5 && this.rnd() < dt * 1.5) { e.st = 'tel'; e.t = 0; e.ra = a; this.TG.push({ k: 'line', x: e.x, y: e.y, a, len: 5.5, w: 0.35, t: 0, l: 0.6, c: '#ff6a9a', r: 0 }); }
        } else if (e.st === 'tel') {
          if (e.t > 0.6) { e.st = 'tongue'; e.t = 0; for (let s = 0; s <= 5.5; s += 0.3) { const px = e.x + Math.cos(e.ra!) * s, py = e.y + Math.sin(e.ra!) * s; if (Math.hypot(P.x - px, P.y - py) < 0.5) { this.hurt(e.dmg, e); break; } } }
        } else if (e.t > 0.25) { e.st = 'go'; e.t = 0; }
        break;
      case 'hawk':
        if (e.st === 'go') { ma = a + 1.3; mv = e.sp; if (d > 7) ma = a; if (e.t > 3 && d < 9) { e.st = 'tel'; e.t = 0; e.tx = P.x; e.ty = P.y; this.TG.push({ k: 'circ', x: P.x, y: P.y, r: 1.2, t: 0, l: 1 }); } }
        else if (e.st === 'tel') {
          const dd = Math.hypot(e.tx! - e.x, e.ty! - e.y); ma = Math.atan2(e.ty! - e.y, e.tx! - e.x); mv = Math.min(dd / Math.max(0.05, 1 - e.t), 14);
          if (e.t >= 1) { e.st = 'go'; e.t = 0; if (Math.hypot(P.x - e.tx!, P.y - e.ty!) < 1.25) this.hurt(e.dmg, e); this.part(e.tx!, e.ty!, '#d8c8a8', 8, 2, 0.4); }
        }
        break;
      case 'scorp': mv = d > 5.5 ? e.sp : d < 4 ? -e.sp : 0; if (e.t > 1.6 && d < 9) { e.t = 0; this.EB.push({ x: e.x, y: e.y, vx: Math.cos(a) * 5.5, vy: Math.sin(a) * 5.5, t: 0, l: 2, r: 0.2, dmg: e.dmg, c: '#ffd04a' }); } break;
      case 'fbug':
        mv = e.st === 'fuse' ? 0 : e.sp;
        if (e.st === 'go' && d < 1.6) { e.st = 'fuse'; e.t = 0; this.TG.push({ k: 'circ', x: e.x, y: e.y, r: 1.6, t: 0, l: 0.6 }); }
        if (e.st === 'fuse' && e.t > 0.6) { e.dead = true; this.boom(e.x, e.y, 1.6, e.dmg, 20); this.kills++; this.gainXp(e.xp); }
        break;
    }
    if (e.nest && d > 16) { ma = Math.atan2(e.nest.y - e.y, e.nest.x - e.x); mv = e.sp * 0.6; }
    if (mv) {
      e.a = ma;
      const ox = e.x, oy = e.y;
      this.moveC(e, Math.cos(ma) * mv * dt, Math.sin(ma) * mv * dt, e.r * 0.8, e.fly);
      if (e.x === ox && e.y === oy && e.k !== 'hedge') this.moveC(e, Math.cos(ma + 1.5) * mv * dt, Math.sin(ma + 1.5) * mv * dt, e.r * 0.8, e.fly);
    }
    if (e.dmg && e.k !== 'hawk' && e.k !== 'frog' && e.k !== 'fbug' && d < e.r + 0.35) this.hurt(e.dmg, e);
  }
  private sep() {
    const E = this.E;
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
      const a = E[i], b = E[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
      if (d > 0 && d < m) { const p = (m - d) / 2 / d; if (!this.blocked(a.x - dx * p, a.y - dy * p, a.r * 0.8, a.fly)) { a.x -= dx * p; a.y -= dy * p; } if (!this.blocked(b.x + dx * p, b.y + dy * p, b.r * 0.8, b.fly)) { b.x += dx * p; b.y += dy * p; } }
    }
  }
  /** Shades: the land's pressure, also what a rival's destroyed nest sends you in versus. */
  shadeWave(n: number, k = 1) {
    for (let i = 0; i < n; i++) for (let t = 0; t < 12; t++) {
      const a = Math.random() * 6.28, r = 9 + Math.random() * 4, x = this.p.x + Math.cos(a) * r, y = this.p.y + Math.sin(a) * r;
      if (x < 3 || y < 3 || x > N - 3 || y > N - 3 || this.blocked(x, y, 0.4)) continue;
      const e = this.spawnE('shade', x, y); e.hp = e.mhp = e.hp * k; break;
    }
  }
  curse(n: number) { this.shadeWave(n, 0.8); this.say('sl.m.cursed'); this.ev.push('cursed'); }
  private pressure(dt: number) {
    if (this.portal) {
      this.pT += dt;
      if (!this.pW) { this.pW = true; this.say('sl.m.crumble'); }
      this.shT -= dt;
      if (this.shT <= 0) { this.shT = Math.max(1.2, 4 - this.pT / 15); this.shadeWave(1 + Math.floor(this.pT / 20), 1 + (0.25 * this.pT) / 20); this.ev.push('shade'); }
      if (this.pT > 30) { this.rkT -= dt; if (this.rkT <= 0) { this.rkT = Math.max(0.6, 2.2 - this.pT / 40); const P = this.p; this.TG.push({ k: 'circ', x: P.x + P.vx * 0.8 + (this.rnd() - 0.5) * 2, y: P.y + P.vy * 0.8 + (this.rnd() - 0.5) * 2, r: 1.3, t: 0, l: 1, rock: true }); } }
    } else if (this.lt > BAL.angry) {
      this.shT -= dt;
      if (this.shT <= 0) { this.shT = Math.max(2, 7 - (this.lt - BAL.angry) / 30); this.shadeWave(1); if (!this.angry) { this.angry = true; this.say('sl.m.angry'); } }
    }
  }
  private nestStep(n: Nest, dt: number) {
    if (n.dead) return;
    if (n.fl > 0) n.fl -= dt;
    if (dist(n, this.p) >= 16) return;
    n.t -= dt;
    if (n.t > 0) return;
    n.t = Math.max(2.5, 5.5 - this.lv * 0.5);
    if (this.E.filter((e) => e.nest === n).length >= 6) return;
    for (let i = 0; i < 2; i++) { const e = this.spawnE(n.k, n.x + (this.rnd() - 0.5) * 2, n.y + (this.rnd() - 0.5) * 2); e.nest = n; }
    this.part(n.x, n.y, '#6a4a2a', 8, 2, 0.5);
  }
  private spawnBoss() {
    const B = this.bi.boss, c = N / 2 + 0.5, hp = BAL.bossHp * this.hpK * (1 + 0.05 * this.p.lv);
    this.boss = { boss: true, x: c, y: c - 6, r: 1.1, hp, mhp: hp, c: B.c, c2: B.c2, at: B.at, st: 'idle', t: 0, a: 0, fl: 0, phase: 1, sp: 2.6 + this.lv * 0.2, z: 0, ph: 0, ca: 0, tx: 0, ty: 0, sx: 0, sy: 0 };
    this.say('sl.m.boss', { b: this.lv % BI.length }); this.ev.push('boss'); this.shake = 0.6;
    for (let i = 0; i < 16; i++) this.part(c, c - 6, '#000', 3, 4, 0.8, 0.3);
  }
  private bossStep(b: Boss, dt: number) {
    const P = this.p, d = dist(b, P), a = Math.atan2(P.y - b.y, P.x - b.x), lv = this.lv;
    b.t += dt;
    if (b.fl > 0) b.fl -= dt;
    if (b.hp < b.mhp * 0.5 && b.phase === 1) { b.phase = 2; this.say('sl.m.rage'); this.ev.push('boss'); }
    const fast = b.phase === 2 ? 1.3 : 1;
    if (b.st === 'idle') {
      b.a = a;
      if (d > 2.2) this.moveC(b, Math.cos(a) * b.sp * fast * dt, Math.sin(a) * b.sp * fast * dt, 0.7);
      if (b.t > 1.7 / fast) {
        b.t = 0; b.st = b.at[Math.floor(this.rnd() * b.at.length)]; b.ph = 0;
        if (b.st === 'charge') { b.ca = a; this.TG.push({ k: 'line', x: b.x, y: b.y, a, len: 14, w: 1.6, t: 0, l: 0.8, r: 0 }); }
        if (b.st === 'slam' && this.blocked(P.x, P.y, 0.7)) b.st = 'ring';
        if (b.st === 'slam') { b.tx = P.x; b.ty = P.y; b.sx = b.x; b.sy = b.y; this.TG.push({ k: 'circ', x: P.x, y: P.y, r: 2, t: 0, l: 0.9 }); }
      }
    } else if (b.st === 'charge') {
      if (b.t > 0.8) { const v = 15 * fast; this.moveC(b, Math.cos(b.ca) * v * dt, Math.sin(b.ca) * v * dt, 0.7); if (b.t > 1.55 || b.hitW) { b.hitW = false; b.st = 'idle'; b.t = 0; this.shake = 0.3; } }
    } else if (b.st === 'ring') {
      if (b.t > 0.4 && b.ph < (b.phase === 2 ? 3 : 2) && b.t > 0.4 + b.ph * 0.55) {
        const n = 14 + lv * 2, o = b.ph * 0.2;
        for (let i = 0; i < n; i++) { const aa = o + (i * 6.283) / n; this.EB.push({ x: b.x, y: b.y, vx: Math.cos(aa) * 4.6, vy: Math.sin(aa) * 4.6, t: 0, l: 4, r: 0.24, dmg: 12 + lv * 3, c: b.c }); }
        b.ph++; this.ev.push('ring');
      }
      if (b.t > 2) { b.st = 'idle'; b.t = 0; }
    } else if (b.st === 'summon') {
      if (b.t > 0.5 && !b.ph) { b.ph = 1; for (let i = 0; i < 3 + lv; i++) { const k = this.bi.en[1 + Math.floor(this.rnd() * (this.bi.en.length - 1))]; this.spawnE(k, b.x + Math.cos(i * 2) * 2, b.y + Math.sin(i * 2) * 2); } this.part(b.x, b.y, '#fff', 16, 4, 0.5); }
      if (b.t > 1.2) { b.st = 'idle'; b.t = 0; }
    } else if (b.st === 'slam') {
      const u = Math.min(1, b.t / 0.9);
      b.x = b.sx + (b.tx - b.sx) * u; b.y = b.sy + (b.ty - b.sy) * u; b.z = Math.sin(u * Math.PI) * 2.5;
      if (u >= 1 && !b.ph) { b.ph = 1; b.z = 0; this.shake = 0.7; this.ev.push('boom'); if (dist(P, b) < 2) this.hurt(20 + lv * 4, b); this.TG.push({ k: 'wave', x: b.x, y: b.y, r: 0, v: 6.5, t: 0, l: 1.6, dmg: 14 + lv * 3 }); }
      if (b.t > 1.5) { b.st = 'idle'; b.t = 0; }
    }
    if (b.st !== 'slam' && d < b.r + 0.3) this.hurt(20 + lv * 5, b);
  }
  private bossDown() {
    const b = this.boss!;
    this.shake = 1; this.ev.push('bossDown');
    for (let i = 0; i < 5; i++) this.part(b.x + (Math.random() - 0.5) * 2, b.y + (Math.random() - 0.5) * 2, b.c, 20, 6, 0.9, 0.25);
    this.score += 1000 * (this.lv + 1); this.gainXp(30 + this.lv * 10);
    for (let i = 0; i < 12; i++) this.PU.push({ k: 'coin', x: b.x + (this.rnd() - 0.5) * 3, y: b.y + (this.rnd() - 0.5) * 3, v: 3 });
    this.boss = null; this.portal = { x: N / 2 + 0.5, y: N / 2 + 0.5, t: 0 };
    this.done = Math.max(this.done, this.lv + 1);
    this.say('sl.m.bossDown', { b: this.lv % BI.length }); this.mapV++;
  }

  // ---------- player ----------
  bodySegs() {
    const out: (Pt & { z: number })[] = [], tr = this.p.trail;
    let acc = 0, need = 0;
    for (let i = 0; i < tr.length && out.length < this.p.len; i++) {
      if (i === 0) { out.push(tr[0]); need = 0.27; continue; }
      acc += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].y - tr[i - 1].y);
      if (acc >= need) { out.push(tr[i]); need += 0.27; }
    }
    return out;
  }
  jump() { const P = this.p; if (this.over || P.jt > 0 || P.jcd > 0) return; P.jt = 0.6; P.jcd = P.jcdM; P.vx *= 1.25; P.vy *= 1.25; this.ev.push('jump'); }
  private land() {
    const P = this.p;
    if (this.sol(P.x, P.y) || this.blocked(P.x, P.y, 0.2)) { P.x = P.safe.x; P.y = P.safe.y; P.vx = P.vy = 0; this.part(P.x, P.y, '#fff', 8, 2, 0.3); this.ev.push('splash'); }
    else { this.ev.push('land'); this.part(P.x, P.y, 'rgba(255,255,255,.7)', 6, 2, 0.3); }
    if (P.quake) this.boom(P.x, P.y, 1.6 + P.quake * 0.5, 0, 14 * P.quake * P.dmgK);
  }
  private nearItem() { let b: Item | null = null, bd = 1.3; for (const it of this.items) { if (it.k === 'apple' || it.open) continue; const d = dist(it, this.p); if (d < bd) { bd = d; b = it; } } return b; }
  use() {
    const it = this.near;
    if (!it || this.over) return;
    it.open = true;
    if (it.k === 'chest') {
      this.ev.push('chest'); this.part(it.x, it.y, '#ffd04a', 18, 3, 0.6);
      const c = Math.round((it.gold ? 12 : 4) * this.p.coinK); this.coins += c; this.pop(it.x, it.y - 0.6, '+' + c + ' ◆', '#6ee7c0');
      const opts = this.wOpts(it.gold ? 3 : 2);
      if (!opts.length) { this.p.dmgK *= 1.1; this.pop(it.x, it.y - 1, '+10% 💥', '#ffd04a'); return; }
      this.cards.push({ title: 'sl.c.chest', sub: 'sl.c.chestS', opts });
    } else { this.ev.push('shrine'); this.part(it.x, it.y, '#7ab8ff', 24, 3, 0.8); this.cards.push({ title: 'sl.c.shrine', sub: 'sl.c.shrineS', opts: this.perkPool() }); }
    this.mapV++;
  }
  /** Continue into the next land after the portal card (heals half). */
  nextLand() { const lv = this.lv + 1; this.p.hp = Math.min(this.p.mhp, this.p.hp + this.p.mhp * BAL.healNext); this.startLevel(lv); }

  // ---------- step ----------
  /** ix,iy move input; aim: angle+distance or null for auto-aim. Returns 'portal' when the land is done. */
  step(dt: number, ix: number, iy: number, aim: { a: number; d: number } | null): '' | 'portal' {
    if (this.over) { this.fxStep(dt); return ''; }
    this.t += dt; this.lt += dt; this.landT += dt;
    if (this.msgT > 0) this.msgT -= dt;
    if (this.hitstop > 0) { this.hitstop -= dt; return ''; }
    const P = this.p;
    const il = Math.hypot(ix, iy);
    if (il > 1) { ix /= il; iy /= il; }
    let slow = this.tile(P.x, P.y) === 1 ? 0.85 : 1;
    if (this.TG.some((g) => g.k === 'slime' && Math.hypot(P.x - g.x, P.y - g.y) < g.r)) slow *= 0.55;
    const acc = this.bi.ice && P.jz <= 0 ? 2.2 : 14;
    P.vx += (ix * P.sp * slow - P.vx) * Math.min(1, acc * dt); P.vy += (iy * P.sp * slow - P.vy) * Math.min(1, acc * dt);
    if (il > 0.1) { const ta = Math.atan2(iy, ix), da = ((ta - P.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI; P.a += da * Math.min(1, dt * 12); }
    const air = P.jz > 0.05;
    this.moveC(P, P.vx * dt, P.vy * dt, 0.28, air);
    if (P.jt > 0) { P.jt -= dt; const u = 1 - P.jt / 0.6; P.jz = Math.sin(Math.max(0, Math.min(1, u)) * Math.PI) * 1.1; if (P.jt <= 0) { P.jz = 0; this.land(); } } else P.jz = 0;
    if (P.jcd > 0) P.jcd -= dt;
    if (!air && !this.sol(P.x, P.y) && Math.hypot(P.x - P.safe.x, P.y - P.safe.y) > 0.6) P.safe = { x: P.x, y: P.y };
    const lt = P.trail[0];
    if (!lt || Math.hypot(lt.x - P.x, lt.y - P.y) > 0.09) { P.trail.unshift({ x: P.x, y: P.y, z: P.jz }); if (P.trail.length > P.len * 5 + 10) P.trail.length = P.len * 5 + 10; }
    if (P.inv > 0) P.inv -= dt;
    if (P.hood > 0) { P.hood -= dt; if (P.hood <= 0) P.hood = 0; }
    if (P.regen) P.hp = Math.min(P.mhp, P.hp + P.regen * dt);
    // aim
    if (aim) { P.aim = aim.a; P.aimD = aim.d; }
    else {
      let best: Pt | null = null, bd = 9;
      for (const e of this.E) { if (e.dead || e.k === 'mouse') continue; const dd = dist(e, P); if (dd < bd) { bd = dd; best = e; } }
      if (this.boss && dist(this.boss, P) < 12) best = this.boss;
      for (const n of this.nests) if (!n.dead && dist(n, P) < bd) { bd = dist(n, P); best = n; }
      if (best) { P.aim = Math.atan2(best.y - P.y, best.x - P.x); P.aimD = dist(best, P); } else { P.aim = P.a; P.aimD = 5; }
    }
    this.fire(dt); this.thorns(dt);
    // the body hurts what it touches
    P.bodyT -= dt;
    if (P.bodyT <= 0) {
      P.bodyT = 0.3;
      const segs = this.bodySegs();
      for (const e of this.E) { if (e.dead || e.fly) continue; for (let i = 3; i < segs.length; i += 2) if (Math.hypot(segs[i].x - e.x, segs[i].y - e.y) < e.r + 0.25) { this.dmgE(e, 4 * P.bodyK * P.dmgK, segs[i]); break; } }
    }
    this.pressure(dt); this.ambient(dt);
    for (let i = this.E.length - 1; i >= 0; i--) { const e = this.E[i]; if (!e) continue; this.eStep(e, dt); if (e.dead) this.E.splice(i, 1); }
    this.sep();
    for (const n of this.nests) this.nestStep(n, dt);
    if (this.boss) this.bossStep(this.boss, dt);
    this.shots(dt);
    // pickups
    for (let i = this.PU.length - 1; i >= 0; i--) {
      const p = this.PU[i], dp = dist(p, P);
      if (dp < P.mag) { const a = Math.atan2(P.y - p.y, P.x - p.x); p.x += Math.cos(a) * dt * 9; p.y += Math.sin(a) * dt * 9; }
      if (dp < 0.5) { this.PU.splice(i, 1); if (p.k === 'coin') { this.coins += p.v * P.coinK; this.ev.push('coin'); } else { P.hp = Math.min(P.mhp, P.hp + 15); this.ev.push('apple'); this.pop(P.x, P.y - 0.6, '+15', '#7aff9a'); } }
    }
    for (let i = this.items.length - 1; i >= 0; i--) { const it = this.items[i]; if (it.k === 'apple' && dist(it, P) < 0.6) { this.items.splice(i, 1); P.hp = Math.min(P.mhp, P.hp + 8); this.ev.push('apple'); this.pop(P.x, P.y - 0.6, '+8', '#7aff9a'); } }
    this.near = this.nearItem();
    // crawling onto a chest or a shrine opens it (no use key)
    if (this.near && !this.cards.length && P.jz < 0.15 && dist(this.near, P) < 0.9) this.use();
    this.fxStep(dt);
    this.reveal();
    if (this.pendLv > 0 && !this.cards.length) { this.pendLv--; this.ev.push('lvl'); this.cards.push({ title: 'sl.c.lv', arg: { n: P.lv }, sub: 'sl.c.lvS', opts: this.perkPool() }); }
    if (this.shake > 0) this.shake -= dt * 1.6;
    if (this.portal) { this.portal.t += dt; if (dist(this.portal, P) < 0.8) return 'portal'; }
    return '';
  }
  private shots(dt: number) {
    const P = this.p;
    for (let i = this.B.length - 1; i >= 0; i--) {
      const b = this.B[i];
      b.t += dt;
      let gone = b.t > b.l;
      if (b.egg) {
        const u = Math.min(1, b.t / b.l);
        b.x = b.x0! + (b.tx! - b.x0!) * u; b.y = b.y0! + (b.ty! - b.y0!) * u; b.z = Math.sin(u * Math.PI) * 1.6;
        if (u >= 1) { this.boom(b.x, b.y, b.R!, 0, b.dmg); gone = true; if (b.bn > 0) { const nt = this.nearE(b, 5.5, {}); if (nt) { b.bn--; b.x0 = b.x; b.y0 = b.y; b.tx = nt.x; b.ty = nt.y; b.t = 0; b.l = 0.5; gone = false; } } }
      } else {
        if (b.boom && b.t > 0.5) { const ra = Math.atan2(P.y - b.y, P.x - b.x); b.vx += (Math.cos(ra) * 13 - b.vx) * dt * 4; b.vy += (Math.sin(ra) * 13 - b.vy) * dt * 4; if (dist(b, P) < 0.5) gone = true; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        const tt = this.tile(b.x, b.y);
        if (!b.boom && (tt === 4 || tt === 5)) {
          if (b.bn > 0) { b.bn--; b.x -= b.vx * dt; b.y -= b.vy * dt; const tA = this.tile(b.x + b.vx * dt * 2, b.y); if (tA === 4 || tA === 5) b.vx = -b.vx; else b.vy = -b.vy; this.part(b.x, b.y, b.c, 3, 2, 0.2); }
          else { gone = true; this.part(b.x, b.y, b.c, 4, 2, 0.2); }
        }
        for (let j = 0; j < this.E.length && !gone; j++) {
          const e = this.E[j];
          if (e.dead || b.hit[e.id]) continue;
          if (Math.hypot(e.x - b.x, e.y - b.y) >= e.r + b.r) continue;
          this.dmgE(e, b.dmg, b);
          if (b.poison) e.psn = { t: 2 + b.poison, d: b.dmg * 0.18 * b.poison };
          b.hit[e.id] = 1;
          if (b.pr > 0) b.pr--;
          else if (b.bn > 0 && !b.boom) { const nt = this.nearE(b, 6, b.hit); if (nt) { b.bn--; const sp = Math.hypot(b.vx, b.vy), a = Math.atan2(nt.y - b.y, nt.x - b.x); b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.t = Math.min(b.t, b.l * 0.4); } else gone = true; }
          else gone = true;
        }
        if (!gone && this.boss && !b.hit.boss && Math.hypot(this.boss.x - b.x, this.boss.y - b.y) < this.boss.r + b.r) { this.dmgE(this.boss, b.dmg, b); b.hit.boss = 1; if (!b.boom && b.pr <= 0) gone = true; }
        if (!gone) for (const n of this.nests) { if (gone || n.dead || b.hit['n' + n.x] || Math.hypot(n.x - b.x, n.y - b.y) >= 1.1 + b.r) continue; this.dmgN(n, b.dmg); b.hit['n' + n.x] = 1; if (!b.boom && b.pr <= 0) gone = true; }
      }
      if (gone) this.B.splice(i, 1);
    }
    for (let i = this.EB.length - 1; i >= 0; i--) {
      const b = this.EB[i];
      b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt;
      const s = this.sol(b.x, b.y);
      if (b.t > b.l || s === 4 || s === 5) { this.EB.splice(i, 1); continue; }
      if (Math.hypot(P.x - b.x, P.y - b.y) < 0.3 + b.r && P.jz < 0.15 && P.inv <= 0) { this.hurt(b.dmg, b); this.EB.splice(i, 1); }
    }
    for (let i = this.TG.length - 1; i >= 0; i--) {
      const g = this.TG[i];
      g.t += dt;
      if (g.rock && g.t >= g.l && !g.done) { g.done = true; this.part(g.x, g.y, '#777', 12, 3, 0.5, 0.2); this.shake = Math.max(this.shake, 0.25); this.ev.push('boom'); if (Math.hypot(P.x - g.x, P.y - g.y) < g.r) this.hurt(18 + this.lv * 5, g); }
      if (g.k === 'wave') {
        g.r += g.v! * dt;
        if (!g.hitP && Math.abs(Math.hypot(P.x - g.x, P.y - g.y) - g.r) < 0.4) { g.hitP = true; if (P.jz < 0.2) this.hurt(g.dmg!, g); else if (!this.wave) { this.wave = true; this.ev.push('wave'); } }
      }
      if (g.t > g.l) this.TG.splice(i, 1);
    }
  }
  private fxStep(dt: number) {
    for (let i = this.FX.length - 1; i >= 0; i--) { const f = this.FX[i]; f.t += dt; if (f.vx != null) { f.x += f.vx * dt; f.y += f.vy! * dt; f.vx *= 0.92; f.vy! *= 0.92; } if (f.t > f.l) this.FX.splice(i, 1); }
  }
  fogV = 0;
  private reveal() {
    const R = 10, cx = Math.floor(this.p.x), cy = Math.floor(this.p.y);
    let ch = false;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { if (i * i + j * j > R * R) continue; const x = cx + i, y = cy + j; if (x < 0 || y < 0 || x >= N || y >= N) continue; const k = y * N + x; if (!this.FOG[k]) { this.FOG[k] = 1; ch = true; } }
    if (ch) this.fogV++;
  }
  /** The goal arrow: nearest nest, then the boss, then the portal. */
  target(): (Pt & { kind: 'nest' | 'boss' | 'portal' }) | null {
    if (this.portal) return { ...this.portal, kind: 'portal' };
    if (this.boss) return { x: this.boss.x, y: this.boss.y, kind: 'boss' };
    let bd = 1e9, t: Nest | null = null;
    for (const n of this.nests) { if (n.dead) continue; const d = dist(n, this.p); if (d < bd) { bd = d; t = n; } }
    return t ? { x: t.x, y: t.y, kind: 'nest' } : null;
  }
  final() { return Math.round(this.score); }
}
