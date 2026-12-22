/**
 * «Глубинный тир» simulation: a first-person minecart shooting gallery through the Nether mine.
 * Pure (three.js math only, no DOM, seeded RNG), so a node bot can balance it and a crew riding together
 * (`crew`, net.ts) builds the same tunnel, monsters and crates on every machine from one seed.
 *
 * What changed against the classic:
 *  - the cart rides a smoothed (centripetal) track and the view follows a look-ahead chord, so it
 *    no longer wobbles; the cart is fixed to the track, only the gun follows the mouse;
 *  - every threat has a readable wind-up and can be shot or dodged by leaning (A / D);
 *  - weapon crates cycle between three weapons: shoot it on the icon you want. The same weapon
 *    again levels it up (3 levels), so the run is built from the crates you choose to take.
 */
import * as THREE from 'three';
import type { Crew } from './net';

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- zones
export interface Sec { u: number; key: string; fog: number; fd: number; hemi: number; acc: number; rock: [number, number, number]; r: number; sp: number; lava?: boolean; water?: boolean; ore: [number, number] }
export const SEC: Sec[] = [
  { u: 0, key: 'adit', fog: 0x0b0604, fd: 0.05, hemi: 0x6a4a3a, acc: 0xff9a50, rock: [0.05, 0.35, 0.09], r: 2.7, sp: 7.2, ore: [0.08, 0.48] },
  { u: 0.2, key: 'grotto', fog: 0x0a0716, fd: 0.04, hemi: 0x5a4ab0, acc: 0x9a6aff, rock: [0.72, 0.22, 0.08], r: 3.5, sp: 7.8, ore: [0.78, 0.5] },
  { u: 0.4, key: 'lava', fog: 0x2a0903, fd: 0.03, hemi: 0xa0482a, acc: 0xff6a20, rock: [0.02, 0.45, 0.07], r: 4.3, sp: 8.2, lava: true, ore: [0.06, 0.05] },
  { u: 0.6, key: 'flood', fog: 0x031418, fd: 0.06, hemi: 0x2a6070, acc: 0x4ad0ff, rock: [0.52, 0.22, 0.07], r: 2.7, sp: 7.8, water: true, ore: [0.5, 0.45] },
  { u: 0.78, key: 'cavein', fog: 0x0e0a07, fd: 0.045, hemi: 0x6a5a4a, acc: 0xffb070, rock: [0.07, 0.16, 0.1], r: 3, sp: 10, ore: [0.08, 0.1] },
  { u: 0.95, key: 'lair', fog: 0x160604, fd: 0.028, hemi: 0x9a3a2a, acc: 0xff5a2a, rock: [0.01, 0.4, 0.07], r: 7, sp: 0, ore: [0.05, 0.02] },
];
export const BOSS_U = 0.95;
export function secI(u: number): number { for (let i = SEC.length - 1; i > 0; i--) if (u >= SEC[i].u) return i; return 0; }

// ---------------------------------------------------------------- weapons
export type WKind = 'rev' | 'shot' | 'mini' | 'rail' | 'gl' | 'tesla';
export interface WDef { ic: string; col: number; rate: number[]; dmg: number[]; ammo: number[] }
/** Per level (1..3). Revolver has a magazine instead of ammo. */
export const WEAP: Record<WKind, WDef> = {
  rev: { ic: '🔫', col: 0x7affd0, rate: [0.2], dmg: [1], ammo: [8] },
  shot: { ic: '💥', col: 0xffb040, rate: [0.62, 0.56, 0.5], dmg: [0.75, 0.8, 0.85], ammo: [9, 12, 15] },
  mini: { ic: '⚡', col: 0xffd040, rate: [0.07, 0.06, 0.052], dmg: [0.45, 0.5, 0.55], ammo: [80, 110, 140] },
  rail: { ic: '➶', col: 0x6ad8ff, rate: [0.6, 0.52, 0.45], dmg: [3, 4, 5], ammo: [7, 9, 12] },
  gl: { ic: '✸', col: 0xc06aff, rate: [0.65, 0.58, 0.5], dmg: [2.5, 3, 3.5], ammo: [6, 8, 10] },
  tesla: { ic: '🌩', col: 0x9ad8ff, rate: [0.24, 0.21, 0.18], dmg: [1.1, 1.3, 1.5], ammo: [26, 34, 44] },
};
export const POWER: WKind[] = ['shot', 'mini', 'rail', 'gl', 'tesla'];
export const PELLETS = [6, 8, 10], GL_R = [2.2, 2.7, 3.2], CHAIN = [3, 4, 6];
const MAG = 8, RELOAD = 1.0;

// ---------------------------------------------------------------- entities
export type EK = 'bat' | 'slime' | 'tnt' | 'gem' | 'crate' | 'heart' | 'sent' | 'spider' | 'fall' | 'gey' | 'rock' | 'fire';
export interface Ent {
  id: number; k: EK; s: number; x: number; y: number; p: V3; r: number; hp: number; hp0: number; sc: number;
  st: number; t: number; dead: boolean; fl: number; free: boolean;
  v?: V3; grav?: number; life?: number; big?: boolean; side?: number; opts?: WKind[]; ph?: number; y0?: number; yb?: number; dv?: V3; ox?: number; oy?: number;
}
/** Someone a monster can go for. `lat`/`up`: place in the cart, m from the rails. */
export interface Prey { eye: V3; lat: number; up: number; lean: number }
export interface Weak { lp: V3; hp: number; hp0: number; dead: boolean; fl: number }
export interface Boss {
  base: V3; p: V3; ax: V3; az: V3; y0: number; t: number; ph: number; open: boolean; oT: number; lid: number; atk: number; bat: number; crate: number;
  weak: Weak[]; eye: { hp: number; hp0: number; fl: number }; beam: { id: number; st: number; t: number; L: number; n: number; hit: boolean } | null; dying: number; dead: boolean;
}
export type Ev =
  | { k: 'shot'; w: WKind; from: V3; to: V3[] } | { k: 'hit'; p: V3 } | { k: 'ric'; p: V3 } | { k: 'kill'; e: Ent; p: V3; sc: number; m: number }
  | { k: 'boom'; p: V3; R: number; big: boolean } | { k: 'zap'; pts: V3[] } | { k: 'hurt' } | { k: 'pick'; w: WKind | 'heart'; lv: number; p: V3 }
  | { k: 'sec'; i: number } | { k: 'snd'; n: string; p?: V3 } | { k: 'bossHit'; p: V3; n: number } | { k: 'weakDown'; p: V3 } | { k: 'back' } | { k: 'wOut' };

export interface Input { fire: boolean; lean: number; ax: number; ay: number; reload: boolean }

/** Difficulty knobs (kept together for the bot). */
export const BAL = {
  hp: 5, inv: 1.0, batAct: 24, batHover: 1.55, batDive: 8, batKeep: 7, slimeHp: 2, bigHp: 4, sentHp: 3, sentCd: [2.2, 3.0], rockSp: 10,
  spiderHp: 2, spiderLunge: 7, spiderSp: 6.5, fallHp: 2, crateEvery: 0.075, slot: 6.1,
  bossWeak: 8, bossEye: 65,
  /** seconds a knocked out rider of a crew lies in the cart */
  back: 12,
};

// ---------------------------------------------------------------- track
export class Track {
  readonly curve: THREE.CatmullRomCurve3;
  readonly len: number;
  private P: V3[] = []; private T: V3[] = []; private S: V3[] = [];
  static readonly STEP = 0.5;
  constructor(rnd: () => number) {
    const pts: V3[] = [];
    let x = 0, y = 0, z = 0, a = 0;
    const NP = 44;
    for (let i = 0; i < NP; i++) {
      pts.push(new V3(x, y, z));
      const uu = i / NP;
      // gentle, bounded heading changes (the classic one zig-zagged ±0.6 rad per node)
      a += Math.sin(i * 0.7) * 0.22 + (rnd() - 0.5) * 0.14;
      x += Math.sin(a) * 16; z -= Math.cos(a) * 16;
      y -= i < 3 || i > NP - 4 ? 0 : uu > 0.78 && uu < 0.94 ? 1.6 + rnd() * 0.8 : uu > 0.4 && uu < 0.6 ? 0.2 + rnd() * 0.5 : 0.4 + rnd() * 0.8;
    }
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.len = this.curve.getLength();
    const n = Math.ceil(this.len / Track.STEP) + 2;
    for (let i = 0; i <= n; i++) {
      const u = cl((i * Track.STEP) / this.len, 0, 1);
      const p = this.curve.getPointAt(u), t = this.curve.getTangentAt(u);
      this.P.push(p); this.T.push(t); this.S.push(new V3(-t.z, 0, t.x).normalize());
    }
  }
  private ix(s: number): [number, number] { const f = cl(s, 0, this.len) / Track.STEP, i = Math.min(this.P.length - 2, Math.floor(f)); return [i, f - i]; }
  pos(s: number, out = new V3()): V3 { const [i, f] = this.ix(s); return out.lerpVectors(this.P[i], this.P[i + 1], f); }
  tan(s: number, out = new V3()): V3 { const [i, f] = this.ix(s); return out.lerpVectors(this.T[i], this.T[i + 1], f).normalize(); }
  side(s: number, out = new V3()): V3 { const [i, f] = this.ix(s); return out.lerpVectors(this.S[i], this.S[i + 1], f).normalize(); }
  at(s: number, x: number, y: number, out = new V3()): V3 { const sd = this.side(s, _a); return this.pos(s, out).addScaledVector(sd, x).addScaledVector(UP, y); }
}
const _a = new V3(), _b = new V3(), _c = new V3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

/** ray / sphere: distance along the ray or -1. */
function raySphere(o: V3, d: V3, c: V3, r: number): number {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, h = b * b - cc;
  if (h < 0) return -1;
  const t = -b - Math.sqrt(h);
  return t > 0 ? t : -1;
}

// ---------------------------------------------------------------- sim
export class MineSim {
  seed: number;
  readonly track: Track;
  readonly len: number;
  t = 0; s = 0; sp = 7; u = 0; secIdx = -1;
  hp = BAL.hp; max = BAL.hp; inv = 0; hurtT = 0;
  score = 0; kills = 0; combo = 0; comboT = 0; bestC = 0; shots = 0; hits = 0;
  w: WKind = 'rev'; wl = 1; ammo = MAG; rel = 0; relS = 0; cd = 0; kick = 0;
  lean = 0; ax = 0; ay = 0;
  readonly eye = new V3(); readonly q = new THREE.Quaternion(); readonly baseQ = new THREE.Quaternion(); readonly dir = new V3();
  private fwd = new V3(); private roll = 0;
  E: Ent[] = []; boss: Boss | null = null;
  ev: Ev[] = [];
  over: '' | 'win' | 'dead' = ''; endT = 0;
  hs = 0; slow = 0; shake = 0;
  nid = 0; private clk = 0; beamN = 0;
  /** Shared ride; null = alone. */
  crew: Crew | null = null;
  /** My place in the cart: side, height, metres behind the front row. */
  seat = { x: 0, y: 0, z: 0 };
  /** Knocked out; back on my feet after `backT` s, or at once when somebody shoots a heart. */
  down = false; backT = 0;

  constructor(seed: number, readonly n = 1) {
    this.seed = seed >>> 0 || 1;
    this.track = new Track(() => this.rnd());
    this.len = this.track.len;
    this.sp = SEC[0].sp;
    this.track.tan(4, this.fwd);
    this.populate();
    this.pose(0);
  }
  rnd(a = 0, b = 1): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return a + (this.seed / 4294967296) * (b - a); }
  /** Cosmetic randomness (particles, sway) must not touch the gameplay RNG. */
  private fr(a = 0, b = 1): number { return a + Math.random() * (b - a); }

  // ---------------------------------------------------------------- placement
  private ent(k: EK, s: number, x: number, y: number, o: Partial<Ent> = {}): Ent {
    const e: Ent = { id: ++this.nid, k, s, x, y, p: this.track.at(s, x, y), r: 0.4, hp: 1, hp0: 1, sc: 100, st: 0, t: 0, dead: false, fl: 0, free: false, ...o };
    e.hp0 = e.hp;
    this.E.push(e);
    return e;
  }
  private bats(s: number, n: number) {
    n += Math.ceil((this.n - 1) * 0.7);
    for (let i = 0; i < n; i++) this.ent('bat', s + i * 0.9, this.rnd(-1.4, 1.4), this.rnd(1.3, 2.6), { r: 0.42, sc: 100, ph: this.rnd(0, 6), ox: this.rnd(-1.3, 1.3), oy: this.rnd(-0.3, 0.5) });
  }
  private crate(s: number) {
    const pool = POWER.slice();
    const opts: WKind[] = [];
    while (opts.length < 3) opts.push(pool.splice(Math.floor(this.rnd() * pool.length), 1)[0]);
    this.ent('crate', s, (this.rnd() < 0.5 ? -1 : 1) * this.rnd(0.7, 1.3), this.rnd(1.7, 2.3), { r: 0.55, sc: 50, opts, ph: this.rnd(0, 3) });
  }
  private populate() {
    const L = this.len, more = this.n - 1, n = Math.floor(L / (BAL.slot / (1 + 0.22 * more)));
    let lastCrate = 0.02, lastHeart = 0;
    for (let i = 5; i < n; i++) {
      const u = i / n;
      if (u > 0.935) break;
      const s = u * L, si = secI(u), r = this.rnd(), R0 = SEC[si].r, sd = this.rnd() < 0.5 ? -1 : 1;
      if (u - lastCrate > BAL.crateEvery) { lastCrate = u + this.rnd(0, 0.02); for (let c = 0; c <= more; c += 2) this.crate(s + c * 1.5); if (more % 2) this.crate(s + 1.5); continue; }
      if (u - lastHeart > 0.2 && this.rnd() < 0.3) { lastHeart = u; this.ent('heart', s, sd * this.rnd(0.8, 1.3), this.rnd(1.7, 2.3), { r: 0.5, sc: 50 }); continue; }
      // a breather slot now and then keeps the pacing readable
      if (this.rnd() < 0.12) continue;
      if (si === 0) {
        if (r < 0.4) this.bats(s, 2); else if (r < 0.62) this.ent('slime', s, 0, 0, { hp: BAL.slimeHp, r: 0.55, sc: 150 });
        else if (r < 0.76) this.ent('tnt', s, sd * 1.15, 0, { r: 0.5, sc: 50 }); else this.ent('gem', s, sd * this.rnd(1.3, 1.8), this.rnd(0.6, 2.2), { r: 0.38, sc: 250 });
      } else if (si === 1) {
        if (r < 0.36) this.bats(s, 3); else if (r < 0.6) this.ent('sent', s, sd * R0 * 0.95, this.rnd(1.4, 2.6), { hp: BAL.sentHp, r: 0.5, sc: 300, ph: this.rnd(0.8, 1.8) });
        else if (r < 0.84) this.ent('gem', s, sd * this.rnd(1.3, 2.2), this.rnd(0.6, 2.6), { r: 0.38, sc: 250 }); else this.ent('tnt', s, sd * 1.15, 0, { r: 0.5, sc: 50 });
      } else if (si === 2) {
        if (r < 0.38) this.ent('gey', s, sd * this.rnd(1.6, 3), -3, { r: 0, sc: 0 }); else if (r < 0.62) this.ent('slime', s, 0, 0, { hp: BAL.bigHp, big: true, r: 0.78, sc: 250 });
        else if (r < 0.82) this.bats(s, 2); else this.ent('gem', s, sd * this.rnd(1.2, 2.2), this.rnd(1.2, 2.8), { r: 0.38, sc: 250 });
      } else if (si === 3) {
        if (r < 0.4) { const y0 = R0 * 0.9 + 0.6; this.ent('spider', s, this.rnd(-0.9, 0.9), y0, { hp: BAL.spiderHp, r: 0.45, sc: 200, y0, yb: 1.6 + this.rnd(0, 0.6) }); }
        else if (r < 0.62) this.bats(s, 2); else if (r < 0.82) this.ent('slime', s, 0, 0, { hp: BAL.slimeHp, r: 0.55, sc: 150 }); else this.ent('gem', s, sd * this.rnd(1.1, 1.6), this.rnd(0.8, 2), { r: 0.38, sc: 250 });
      } else if (si === 4) {
        if (r < 0.4) this.ent('fall', s, this.rnd(-0.3, 0.3), R0 * 0.9 + 0.4, { hp: BAL.fallHp, r: 0.7, sc: 150 });
        else if (r < 0.6) this.bats(s, this.rnd() < 0.5 ? 3 : 4); else if (r < 0.8) this.ent('sent', s, sd * R0 * 0.95, this.rnd(1.3, 2.3), { hp: BAL.sentHp, r: 0.5, sc: 300, ph: this.rnd(0.5, 1.3) });
        else this.ent('tnt', s, sd * 1.15, 0, { r: 0.5, sc: 50 });
      }
    }
  }
  /** My sim owns monsters and the guardian (alone or leading a shared ride). */
  get owner(): boolean { return !this.crew || this.crew.lead; }
  private me(): Prey { return { eye: this.eye, lat: this.seat.x + this.lean * 1.1, up: 1.35 + this.seat.y, lean: this.lean }; }
  /** Whom a new shot is aimed at. */
  private prey(): Prey { return this.crew?.prey(this.rnd()) ?? this.me(); }
  /** Whose eyes monster `e` chases: the same answer on every machine. */
  private goal(e: Ent): V3 { return this.crew?.goal(e.id) ?? this.eye; }
  /** A monster made during the ride (the lead tells the others). */
  private spawn(k: EK, s: number, x: number, y: number, o: Partial<Ent>): Ent { const e = this.ent(k, s, x, y, o); this.crew?.born(e); return e; }
  /** The same on the other machines. */
  addEnt(id: number, k: EK, s: number, x: number, y: number, o: Partial<Ent>): Ent { const e = this.ent(k, s, x, y, o); e.id = id; this.nid = Math.max(this.nid, id); return e; }

  // ---------------------------------------------------------------- camera
  private pose(dt: number) {
    const tr = this.track, s = this.s;
    const p = tr.pos(s, _a), ahead = tr.pos(s + 5, _b);
    const target = ahead.sub(p).normalize();
    if (dt <= 0) this.fwd.copy(target); else this.fwd.lerp(target, Math.min(1, dt * 3.5)).normalize();
    const t1 = tr.tan(s, _c), t2 = tr.tan(s + 4, new V3());
    const curv = t1.x * t2.z - t1.z * t2.x;
    const rollT = cl(-curv * 1.2, -0.07, 0.07) * (this.sp / 8) - this.lean * 0.05;
    this.roll += (rollT - this.roll) * Math.min(1, dt * 3);
    const bob = Math.sin(this.t * this.sp * 1.6) * 0.012 * (this.sp / 8);
    this.eye.copy(p).addScaledVector(UP, 1.35 + this.seat.y + bob).addScaledVector(tr.side(s, _b), this.seat.x + this.lean * 1.1).addScaledVector(this.fwd, -this.seat.z);
    _m.lookAt(_c.set(0, 0, 0), this.fwd, UP);
    this.baseQ.setFromRotationMatrix(_m);
    _e.set(this.ay + this.kick, -this.ax, this.roll, 'YXZ');
    this.q.copy(this.baseQ).multiply(_q.setFromEuler(_e));
    this.dir.set(0, 0, -1).applyQuaternion(this.q);
  }
  /** aim angles (ax, ay) that point at a world point — for the bot and touch aim-assist. */
  aimAt(p: V3): [number, number] {
    const l = _a.subVectors(p, this.eye).normalize().applyQuaternion(_q.copy(this.baseQ).invert());
    return [Math.atan2(l.x, -l.z), Math.asin(cl(l.y, -1, 1)) - this.kick];
  }

  // ---------------------------------------------------------------- combat
  mult(): number { return Math.min(5, 1 + Math.floor(this.combo / 3)); }
  private gain(sc: number) { this.score += sc; }
  private kill(e: Ent, p: V3, quiet = false) {
    if (e.dead) return;
    e.dead = true;
    this.kills++;
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = 1.8;
    this.bestC = Math.max(this.bestC, this.combo);
    const m = this.mult(), sc = e.sc * m;
    this.gain(sc);
    this.ev.push({ k: 'kill', e, p: p.clone(), sc: quiet ? 0 : sc, m });
    if (!quiet) this.hs = Math.max(this.hs, 0.035);
    this.crew?.claim(e, true);
    this.split(e);
    if (e.k === 'crate') this.takeWeapon(e.opts![this.crateIdx(e)], p);
    else if (e.k === 'heart') { this.hp = Math.min(this.max, this.hp + 1); this.ev.push({ k: 'pick', w: 'heart', lv: 0, p: p.clone() }); }
    else if (e.k === 'tnt') this.boom(e.p.clone().add(new V3(0, 0.4, 0)), 5, true);
    else if (e.k === 'sent') this.shake = Math.max(this.shake, 0.25);
  }
  /** The big slime splits into two that hang off the sides of the rails: the middle stays clear, they only hurt if you lean into them. */
  private split(e: Ent) {
    if (e.k === 'slime' && e.big && this.owner) for (const sd of [-1, 1]) this.spawn('slime', e.s + 2, sd * 1.0, 0.05, { hp: 1, r: 0.4, sc: 80, side: sd });
  }
  /** Shot by a mate: no reward for me, except that a heart brings me back. */
  fellBy(e: Ent) {
    if (e.dead) return;
    e.dead = true;
    this.ev.push({ k: 'kill', e, p: e.p.clone(), sc: 0, m: 1 });
    if (e.k === 'tnt') { this.ev.push({ k: 'boom', p: e.p.clone(), R: 5, big: true }); this.shake = Math.max(this.shake, 0.5); }
    if (e.k === 'heart') this.comeBack();
    this.split(e);
  }
  /** My hit after all: the lead counted our shots together and mine was the last. */
  mine(e: Ent) { this.kill(e, e.p.clone()); }
  comeBack() {
    if (!this.down || this.over) return;
    this.down = false; this.hp = 2; this.inv = 2;
    this.ev.push({ k: 'back' });
  }
  /** It got me: nobody else has to deal with it. */
  private bite(e: Ent, why: string) { e.dead = true; this.crew?.claim(e, false); this.hurt(1, why); }
  crateIdx(e: Ent): number { return Math.floor((this.t + (e.ph ?? 0)) / 1.15) % (e.opts?.length ?? 1); }
  private takeWeapon(k: WKind, p: V3) {
    if (this.w === k) this.wl = Math.min(3, this.wl + 1); else { this.w = k; this.wl = 1; }
    this.ammo = WEAP[k].ammo[this.wl - 1];
    this.rel = 0; this.cd = 0;
    this.ev.push({ k: 'pick', w: k, lv: this.wl, p: p.clone() });
  }
  private damage(e: Ent, n: number, p: V3) {
    if (e.dead) return;
    this.crew?.hit(e, n);
    e.hp -= n; e.fl = 0.09; this.hits++;
    if (e.hp <= 0.001) this.kill(e, p); else this.ev.push({ k: 'hit', p: p.clone() });
  }
  /** Debug: what hurt us (for the balance bot). */
  why: Record<string, number> = {};
  private hurt(n = 1, why = '?') {
    if (this.over || this.inv > 0 || this.down) return;
    this.why[why] = (this.why[why] ?? 0) + 1;
    this.hp -= n; this.hurtT = 1; this.inv = BAL.inv; this.combo = 0; this.shake = Math.max(this.shake, 0.55); this.slow = 0.18;
    this.ev.push({ k: 'hurt' });
    if (this.hp > 0) return;
    this.hp = 0;
    if (this.crew) { this.down = true; this.backT = BAL.back; this.rel = 0; } else { this.over = 'dead'; this.slow = 0.6; }
  }
  private boom(p: V3, R: number, big: boolean, dmg = big ? 99 : 2) {
    this.ev.push({ k: 'boom', p: p.clone(), R, big });
    this.shake = Math.max(this.shake, big ? 0.7 : 0.25);
    if (big) this.slow = Math.max(this.slow, 0.3);
    for (const e of this.E) {
      if (e.dead || e.k === 'gey' || e.k === 'crate' || e.k === 'heart' || e.p.distanceTo(p) > R + e.r) continue;
      if (e.k === 'tnt') { e.st = -0.12; continue; } // chain reaction a moment later
      this.damage(e, dmg, e.p);
    }
    const B = this.boss;
    if (B && !B.dying && B.ph > 0 && !big) {
      B.weak.forEach((w) => { if (!w.dead && this.bossPt(w.lp, _a).distanceTo(p) < R * 0.8) this.hitWeak(w, dmg * 0.5, _a); });
      if (this.eyeOpen() && this.bossPt(EYE, _a).distanceTo(p) < R * 0.8 + 0.9) this.hitEye(dmg * 0.5, _a);
    }
  }

  /** Centre of an entity's hit sphere. Dynamite and slimes are drawn standing on `p`, so aim at their middle. */
  private hitC(e: Ent): V3 {
    const lift = e.k === 'tnt' ? 0.42 : e.k === 'slime' && !e.side ? (e.big ? 0.42 : e.hp0 === 1 ? 0.18 : 0.3) : 0;
    return lift ? _c.copy(e.p).addScaledVector(UP, lift) : e.p;
  }

  // ---------------------------------------------------------------- shooting
  private reload() {
    if (this.w !== 'rev' || this.rel > 0 || this.ammo >= MAG) return;
    this.rel = RELOAD; this.relS = 0;
    this.ev.push({ k: 'snd', n: 'magout' });
  }
  /** Everything a ray can hit, nearest first. */
  private trace(o: V3, d: V3, maxD = 70): { t: number; e?: Ent; weak?: Weak; eye?: boolean; armor?: boolean }[] {
    const out: { t: number; e?: Ent; weak?: Weak; eye?: boolean; armor?: boolean }[] = [];
    for (const e of this.E) {
      if (e.dead || e.k === 'gey' || e.p.distanceTo(o) > maxD) continue;
      const tt = raySphere(o, d, this.hitC(e), e.r);
      if (tt > 0) out.push({ t: tt, e });
    }
    const B = this.boss;
    if (B && B.ph > 0 && !B.dying) {
      for (const w of B.weak) if (!w.dead) { const tt = raySphere(o, d, this.bossPt(w.lp, _a), 0.55); if (tt > 0) out.push({ t: tt, weak: w }); }
      const te = raySphere(o, d, this.bossPt(EYE, _a), 0.95);
      if (te > 0) out.push({ t: te, eye: this.eyeOpen(), armor: !this.eyeOpen() });
      const tb = raySphere(o, d, B.p, 2.6);
      if (tb > 0) out.push({ t: tb + 0.6, armor: true });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  private shootRay(o: V3, d: V3, dmg: number, pierce: boolean): V3 {
    const hits = this.trace(o, d);
    let end = o.clone().addScaledVector(d, 45);
    for (const h of hits) {
      const p = o.clone().addScaledVector(d, h.t);
      end = p;
      if (h.weak) { this.hitWeak(h.weak, dmg, p); if (!pierce) break; continue; }
      if (h.eye) { this.hitEye(dmg, p); if (!pierce) break; continue; }
      if (h.armor) { this.ev.push({ k: 'ric', p }); break; }
      if (h.e) { this.damage(h.e, dmg, p); if (!pierce) break; }
    }
    return end;
  }
  private fire() {
    const k = this.w, lv = this.wl - 1, D = WEAP[k];
    if (this.rel > 0 || this.cd > 0) return;
    if (k === 'rev' && this.ammo <= 0) { this.ev.push({ k: 'snd', n: 'empty' }); this.reload(); return; }
    this.shots++;
    const h0 = this.hits;
    this.ammo--;
    this.cd = D.rate[Math.min(lv, D.rate.length - 1)];
    const dmg = D.dmg[Math.min(lv, D.dmg.length - 1)], o = this.eye, ends: V3[] = [];
    this.kick += k === 'mini' ? 0.008 : k === 'shot' || k === 'rail' ? 0.05 : 0.028;
    this.shake = Math.max(this.shake, k === 'mini' ? 0.04 : k === 'shot' ? 0.14 : 0.08);
    if (k === 'shot') {
      const n = PELLETS[lv], sp = 0.06;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.fr(0, 0.5), rr = sp * Math.sqrt(this.fr(0.15, 1));
        const d = this.dirOff(Math.cos(a) * rr, Math.sin(a) * rr);
        ends.push(this.shootRay(o, d, dmg, false));
      }
    } else if (k === 'mini') {
      const sp = 0.018;
      ends.push(this.shootRay(o, this.dirOff(this.fr(-sp, sp), this.fr(-sp, sp)), dmg, false));
    } else if (k === 'rail') {
      ends.push(this.shootRay(o, this.dir, dmg, true));
    } else if (k === 'gl') {
      const hits = this.trace(o, this.dir, 60);
      const h = hits.find((x) => !x.armor) ?? hits[0];
      const p = o.clone().addScaledVector(this.dir, h ? h.t : 28);
      ends.push(p);
      this.boom(p, GL_R[lv], false, dmg);
    } else if (k === 'tesla') {
      const hits = this.trace(o, this.dir, 50);
      const h = hits[0];
      const p = o.clone().addScaledVector(this.dir, h ? h.t : 30);
      ends.push(p);
      if (h?.weak) this.hitWeak(h.weak, dmg, p); else if (h?.eye) this.hitEye(dmg, p); else if (h?.armor) this.ev.push({ k: 'ric', p });
      else if (h?.e) this.damage(h.e, dmg, p);
      // chain to the nearest living things around the impact (even after a miss nearby)
      const pts = [p.clone()], seen = new Set<Ent>(h?.e ? [h.e] : []);
      let from = p;
      for (let c = 0; c < CHAIN[lv]; c++) {
        let best: Ent | null = null, bd = 6.5;
        for (const e of this.E) {
          if (e.dead || seen.has(e) || e.k === 'gey' || e.k === 'crate' || e.k === 'heart' || e.k === 'tnt' || e.k === 'gem') continue;
          const dd = e.p.distanceTo(from);
          if (dd < bd) { bd = dd; best = e; }
        }
        if (!best) break;
        seen.add(best); pts.push(best.p.clone()); from = best.p;
        this.damage(best, dmg * 0.8, best.p);
      }
      if (pts.length > 1) this.ev.push({ k: 'zap', pts });
    } else {
      ends.push(this.shootRay(o, this.dir, dmg, false));
    }
    if (this.hits > h0) this.hits = h0 + 1; // one shot = one hit for accuracy, however many pellets landed
    this.ev.push({ k: 'shot', w: k, from: o.clone(), to: ends });
    if (k !== 'rev' && this.ammo <= 0) { this.w = 'rev'; this.wl = 1; this.ammo = MAG; this.ev.push({ k: 'wOut' }); }
    else if (k === 'rev' && this.ammo <= 0) this.reload();
  }
  private dirOff(dx: number, dy: number): V3 {
    _e.set(this.ay + this.kick + dy, -this.ax - dx, this.roll, 'YXZ');
    return new V3(0, 0, -1).applyQuaternion(_q.copy(this.baseQ).multiply(new THREE.Quaternion().setFromEuler(_e)));
  }

  // ---------------------------------------------------------------- boss
  bossPt(lp: V3, out: V3): V3 { const B = this.boss!; return out.copy(B.p).addScaledVector(B.ax, lp.x).addScaledVector(UP, lp.y).addScaledVector(B.az, lp.z); }
  eyeOpen(): boolean { const B = this.boss; return !!B && B.ph >= 2 && B.open && B.weak.every((w) => w.dead); }
  private mkBoss() {
    const tr = this.track, s = BOSS_U * this.len + 0.025 * this.len;
    const p = tr.pos(s), t = tr.tan(s);
    const base = p.clone().addScaledVector(t, -2), tough = 1 + 0.8 * (this.n - 1);
    const B: Boss = {
      base, p: base.clone().add(new V3(0, -3, 0)), ax: new V3(), az: new V3(), y0: p.y + 2.4, t: 0, ph: 0, open: false, oT: 0, lid: 1, atk: 2.6, bat: 7, crate: 4,
      weak: [[-2, 1.4], [2, 1.4], [-1.7, -1.5], [1.7, -1.5]].map(([x, y]) => ({ lp: new V3(x, y, 1.15), hp: BAL.bossWeak * tough, hp0: BAL.bossWeak * tough, dead: false, fl: 0 })),
      eye: { hp: BAL.bossEye * tough, hp0: BAL.bossEye * tough, fl: 0 }, beam: null, dying: 0, dead: false,
    };
    this.boss = B;
    this.ev.push({ k: 'snd', n: 'roar' });
    this.shake = 0.8;
  }
  bossHp(): [number, number] {
    const B = this.boss; if (!B) return [0, 1];
    return [B.weak.reduce((a, w) => a + Math.max(0, w.hp), 0) + Math.max(0, B.eye.hp), B.weak.reduce((a, w) => a + w.hp0, 0) + B.eye.hp0];
  }
  private hitWeak(w: Weak, n: number, p: V3) {
    if (w.dead) return;
    this.hits++;
    this.ev.push({ k: 'bossHit', p: p.clone(), n });
    this.crew?.bossHit(this.boss!.weak.indexOf(w), n);
    this.bossDmg(this.boss!.weak.indexOf(w), n);
  }
  /** `i` = weak spot, 4 = the eye. Off the lead's machine it only predicts: the lead says when something breaks. */
  bossDmg(i: number, n: number) {
    const B = this.boss;
    if (!B || B.dying) return;
    const w = B.weak[i] ?? B.eye;
    w.fl = 0.09;
    w.hp = this.owner ? w.hp - n : Math.max(0.01, w.hp - n);
    if (w.hp > 0) return;
    if (i < 4) this.weakDown(i); else this.eyeDown();
  }
  weakDown(i: number) {
    const w = this.boss!.weak[i];
    if (w.dead) return;
    w.dead = true; w.hp = 0;
    this.gain(500 * this.mult());
    this.ev.push({ k: 'weakDown', p: this.bossPt(w.lp, new V3()) });
    this.shake = 0.6; this.hs = 0.12;
    if (this.owner) for (let k = 0; k < 3; k++) this.spawnRock(this.bossPt(EYE, new V3()), 8, 1.4);
  }
  eyeDown() {
    const B = this.boss!;
    if (B.dying) return;
    B.eye.hp = 0;
    B.dying = 2.2; B.beam = null;
    this.slow = 1.4; this.shake = 1;
    this.ev.push({ k: 'snd', n: 'roar' });
    for (const e of this.E) if (e.free) e.dead = true;
  }
  private hitEye(n: number, p: V3) {
    const B = this.boss!;
    if (B.dying) return;
    this.hits++;
    this.ev.push({ k: 'bossHit', p: p.clone(), n });
    this.crew?.bossHit(4, n);
    this.bossDmg(4, n);
  }
  private spawnRock(from: V3, spd: number, spread: number) {
    const T = this.prey().eye.clone().add(new V3(this.rnd(-1, 1) * spread, this.rnd(-0.4, 0.4), 0));
    this.spawn('rock', 0, 0, 0, { p: from.clone(), v: T.sub(from).normalize().multiplyScalar(spd), life: 7, free: true, r: 0.45, sc: 40 });
  }
  private bossStep(dt: number) {
    const B = this.boss!, own = this.owner;
    B.t += dt;
    B.az.subVectors(this.crew ? this.track.pos(this.s, _a) : this.eye, B.p).setY(0).normalize();
    B.ax.crossVectors(UP, B.az).normalize();
    const eyeW = this.bossPt(EYE, new V3());
    if (B.dying > 0) {
      B.dying -= dt;
      if (B.dying <= 0) {
        B.dead = true;
        this.boom(eyeW, 1, true);
        this.gain(3000);
        this.over = 'win'; this.endT = 1.3;
      }
      return;
    }
    if (B.ph === 0) {
      B.p.y += (B.y0 - B.p.y) * Math.min(1, dt * 1.4);
      this.shake = Math.max(this.shake, 0.15);
      if (B.t > 2.4) B.ph = 1;
      return;
    }
    if (own && B.ph === 1 && B.weak.every((w) => w.dead)) { B.ph = 2; B.open = true; B.oT = 3.8; B.atk = 1.8; this.ev.push({ k: 'snd', n: 'roar' }); this.shake = 0.7; }
    if (own && B.ph === 2 && B.eye.hp <= B.eye.hp0 * 0.5) { B.ph = 3; this.ev.push({ k: 'snd', n: 'roar' }); this.shake = 0.8; this.hs = 0.15; }
    const ph = B.ph, sway = ph === 3 ? Math.sin(B.t * 0.9) * 2.2 : 0;
    const sd = this.track.side(BOSS_U * this.len + 0.025 * this.len, _b);
    B.p.copy(B.base).addScaledVector(sd, sway);
    B.p.y = B.y0 + Math.sin(B.t * 1.3) * 0.3;
    for (const w of B.weak) if (w.fl > 0) w.fl -= dt;
    if (B.eye.fl > 0) B.eye.fl -= dt;
    if (ph >= 2) {
      B.oT -= dt;
      if (B.oT <= 0 && own) { B.open = !B.open; B.oT = B.open ? (ph === 3 ? 3 : 3.8) : ph === 3 ? 1.3 : 1.7; }
      B.lid += ((B.open ? 0 : 1) - B.lid) * Math.min(1, dt * 10);
    }
    if (own) this.bossActs(dt, eyeW);
    if (B.beam) this.beamStep(dt);
  }
  /** Attacks and reinforcements (only where the guardian is run). */
  private bossActs(dt: number, eyeW: V3) {
    const B = this.boss!, ph = B.ph;
    B.atk -= dt;
    if (B.atk <= 0 && !B.beam) {
      if (ph >= 2 && this.rnd() < (ph === 3 ? 0.5 : 0.38)) {
        B.beam = { id: ++this.beamN, st: 0, t: 0, L: Math.round(cl(this.prey().lean, -1, 1)), n: ph === 3 && this.rnd() < 0.5 ? 2 : 1, hit: false };
        this.ev.push({ k: 'snd', n: 'charge' });
      } else {
        const n = ph === 3 ? 3 : 2;
        for (let i = 0; i < n; i++) this.spawnRock(eyeW.clone().add(new V3(this.rnd(-1.5, 1.5), this.rnd(-0.5, 0.5), 0)), ph === 3 ? 9.5 : 8.5, 1.0);
        this.ev.push({ k: 'snd', n: 'crack' });
      }
      B.atk = ph === 1 ? 2.6 : ph === 2 ? 2.3 : 1.9;
    }
    B.bat -= dt;
    if (B.bat <= 0) {
      B.bat = ph === 3 ? 7 : 9;
      for (let j = 0; j < (ph === 3 ? 3 : 2); j++) {
        const e = this.ent('bat', 0, 0, 0, { p: eyeW.clone().add(new V3(this.rnd(-3, 3), this.rnd(-1, 2), 0)), r: 0.42, sc: 100, ph: this.rnd(0, 6), ox: this.rnd(-1.3, 1.3), oy: this.rnd(-0.3, 0.5), free: true });
        e.st = 1; e.t = -0.4 * j;
        this.crew?.born(e);
      }
    }
    B.crate -= dt;
    if (B.crate <= 0) {
      B.crate = 11;
      const pool = POWER.slice(), opts: WKind[] = [];
      while (opts.length < 3) opts.push(pool.splice(Math.floor(this.rnd() * pool.length), 1)[0]);
      const sd2 = this.rnd() < 0.5 ? -1 : 1;
      this.spawn(this.hp < 3 && this.rnd() < 0.5 ? 'heart' : 'crate', this.s + 6, sd2 * 1.2, 2.2, { r: 0.55, sc: 50, opts, ph: this.rnd(0, 3) });
    }
  }
  private beamStep(dt: number) {
    const B = this.boss!, bm = B.beam!;
    bm.t += dt;
    if (bm.st === 0 && bm.t > 1.1) { bm.st = 1; bm.t = 0; this.ev.push({ k: 'snd', n: 'beam' }); this.shake = Math.max(this.shake, 0.35); }
    else if (bm.st === 1) {
      if (!bm.hit && Math.abs(this.lean - bm.L) < 0.5) { bm.hit = true; this.hurt(1, 'beam'); }
      if (bm.t > 0.5) {
        B.beam = bm.n > 1 && this.owner ? { id: ++this.beamN, st: 0, t: 0.35, L: Math.round(cl(this.prey().lean, -1, 1)), n: 1, hit: false } : null;
        if (B.beam) this.ev.push({ k: 'snd', n: 'charge' });
      }
    }
  }
  /** World-space beam start/end for the renderer. */
  beamLine(out1: V3, out2: V3): boolean {
    const B = this.boss;
    if (!B?.beam) return false;
    this.bossPt(EYE, out1);
    const sd = this.track.side(this.s, _b);
    out2.copy(this.eye).addScaledVector(sd, (B.beam.L - this.lean) * 1.1);
    return true;
  }

  // ---------------------------------------------------------------- step
  step(dt: number, inp: Input) {
    if (this.over === 'win') { this.endT -= dt; this.t += dt; this.pose(dt); return; }
    if (this.over === 'dead') { this.t += dt; this.sp *= Math.max(0, 1 - dt * 2); this.s += this.sp * dt; this.pose(dt); return; }
    this.t += dt;
    this.inv = Math.max(0, this.inv - dt);
    this.hurtT = Math.max(0, this.hurtT - dt * 1.5);
    this.comboT -= dt; if (this.comboT <= 0) this.combo = 0;
    this.shake = Math.max(0, this.shake - dt * 2);
    this.kick *= Math.max(0, 1 - dt * 10);
    this.lean += (cl(inp.lean, -1, 1) - this.lean) * Math.min(1, dt * 14);
    this.ax = cl(inp.ax, -0.85, 0.85); this.ay = cl(inp.ay, -0.5, 0.6);
    // weapon
    if (this.rel > 0) {
      this.rel -= dt;
      const f = 1 - this.rel / RELOAD;
      if (f > 0.55 && this.relS === 0) { this.relS = 1; this.ev.push({ k: 'snd', n: 'magin' }); }
      if (f > 0.85 && this.relS === 1) { this.relS = 2; this.ev.push({ k: 'snd', n: 'cock' }); }
      if (this.rel <= 0) { this.rel = 0; this.ammo = MAG; }
    }
    this.cd -= dt;
    if (inp.reload && !this.down) this.reload();
    // ride
    if (this.s >= BOSS_U * this.len - 0.05) this.s = BOSS_U * this.len;
    this.u = this.s >= BOSS_U * this.len ? BOSS_U : this.s / this.len;
    const si = secI(this.u);
    if (si !== this.secIdx) { this.secIdx = si; this.ev.push({ k: 'sec', i: si }); }
    if (this.u < BOSS_U) {
      const a = SEC[si], b = SEC[Math.min(si + 1, SEC.length - 1)];
      const k = b === a ? 0 : cl((this.u - (b.u - 0.025)) / 0.025, 0, 1);
      const tsp = a.sp + (b.sp - a.sp) * k;
      this.sp += (tsp - this.sp) * Math.min(1, dt * 0.8);
      this.s = Math.min(BOSS_U * this.len, this.s + this.sp * dt);
    } else {
      this.sp *= Math.max(0, 1 - dt * 2);
      if (!this.boss) this.mkBoss();
    }
    this.clk += this.sp * dt;
    if (this.clk > 2.6) { this.clk = 0; this.ev.push({ k: 'snd', n: 'clack' }); }
    this.pose(dt);
    if (this.down && (this.backT -= dt) <= 0) this.comeBack();
    if (inp.fire && !this.down) this.fire();
    // entities
    const my = this.s, eye = this.eye;
    for (const e of this.E) {
      if (e.dead) continue;
      e.t += dt;
      if (e.fl > 0) e.fl -= dt;
      const d = e.free ? 0 : e.s - my;
      switch (e.k) {
        case 'bat': this.batStep(e, d, dt); break;
        case 'slime':
          if (e.side) {
            if (d < 0.9 && d > -1 && this.lean * e.side > 0.35 && !this.down) { this.bite(e, 'slimeSide'); this.ev.push({ k: 'snd', n: 'splat', p: e.p.clone() }); }
          } else if (d < 0.9 && d > -1) { e.dead = true; this.hurt(1, 'slime'); this.sp *= 0.55; this.ev.push({ k: 'snd', n: 'splat', p: e.p.clone() }); }
          break;
        case 'tnt': if (e.st < 0) { e.st += dt; if (e.st >= 0) this.kill(e, e.p, true); } break;
        case 'sent':
          if (d < 30 && d > 4) {
            e.ph! -= dt;
            if (e.ph! <= 0) { if (this.owner) { e.ph = this.rnd(BAL.sentCd[0], BAL.sentCd[1]); this.throwRock(e.p, BAL.rockSp); } else e.ph = BAL.sentCd[0]; }
          }
          break;
        case 'gey':
          if (!e.st && d < 20) { e.st = 1; if (this.owner) this.spawnFire(e.p.clone()); }
          break;
        case 'spider': this.spiderStep(e, d, dt); break;
        case 'fall': this.fallStep(e, d, dt); break;
        case 'rock': case 'fire': {
          e.life! -= dt;
          if (e.grav) e.v!.y -= e.grav * dt;
          e.p.addScaledVector(e.v!, dt);
          if (!this.down && e.p.distanceTo(eye) < 0.8) this.bite(e, e.k + (this.boss ? 'B' : ''));
          else if (e.life! <= 0) e.dead = true;
          break;
        }
        default: break;
      }
      if (!e.free && d < -6) e.dead = true;
    }
    if (this.E.length > 80) this.E = this.E.filter((e) => !e.dead);
    if (this.boss && !this.boss.dead) this.bossStep(dt);
  }
  private batStep(e: Ent, d: number, dt: number) {
    if (!e.st && d < BAL.batAct) { e.st = 1; e.t = -this.fr(0, 0.6); }
    if (!e.st) return;
    const eye = this.goal(e);
    e.ph! += dt * 14;
    if (e.st === 1) {
      // hover ahead of the cart and screech before diving
      const tgt = _a.copy(eye).addScaledVector(this.fwd, BAL.batKeep).addScaledVector(this.track.side(this.s, _b), Math.sin(e.ph! * 0.25 + e.ox!) * 1.5).add(_c.set(0, 0.25 + e.oy! * 0.5, 0));
      e.p.lerp(tgt, Math.min(1, dt * 3.2));
      if (e.t > BAL.batHover) { e.st = 2; e.dv = eye.clone().sub(e.p).normalize(); e.t = 0; this.ev.push({ k: 'snd', n: 'batd', p: e.p.clone() }); }
    } else {
      e.p.addScaledVector(e.dv!, dt * BAL.batDive);
      // the cart keeps moving: bats re-home a little in the first moment of the dive
      if (e.t < 0.15) e.dv!.lerp(_a.subVectors(eye, e.p).normalize(), dt * 6).normalize();
      if (!this.down && e.p.distanceTo(this.eye) < 0.8) this.bite(e, 'bat' + (this.boss ? 'B' : ''));
      else if (e.t > 3.5) e.dead = true;
    }
  }
  private spiderStep(e: Ent, d: number, dt: number) {
    const base = this.track.pos(e.s, _a).y;
    if (e.st === 0 && d < 18) { e.st = 1; e.t = 0; this.ev.push({ k: 'snd', n: 'hiss', p: e.p.clone() }); }
    if (e.st === 1) {
      const k = cl(e.t * 1.6, 0, 1);
      e.p.y = base + e.y0! - (e.y0! - e.yb!) * k;
      if (k >= 1) e.st = 2;
    }
    if (e.st === 2 && d < BAL.spiderLunge) { e.st = 3; e.t = 0; this.ev.push({ k: 'snd', n: 'hiss', p: e.p.clone() }); }
    if (e.st === 3) {
      // short crouch, then the jump
      if (e.t > 0.35) {
        const v = _b.subVectors(this.goal(e), e.p), L = v.length();
        e.p.addScaledVector(v.normalize(), Math.min(L, dt * BAL.spiderSp));
        if (!this.down && e.p.distanceTo(this.eye) < 0.8) this.bite(e, 'spider');
        else if (e.t > 4) e.dead = true;
      }
    }
  }
  private fallStep(e: Ent, d: number, dt: number) {
    const gy = this.track.pos(e.s, _a).y + 0.5;
    if (e.st === 0 && d < this.sp * 2.2) e.st = 1;
    if (e.st === 1 && d < this.sp * 1.1) { e.st = 2; e.v = new V3(); this.ev.push({ k: 'snd', n: 'crack', p: e.p.clone() }); }
    if (e.st === 2) {
      e.v!.y -= 18 * dt; e.p.y += e.v!.y * dt;
      if (e.p.y <= gy) { e.p.y = gy; e.st = 3; this.shake = Math.max(this.shake, 0.3); this.ev.push({ k: 'snd', n: 'crack', p: e.p.clone() }); }
    }
    if (e.st >= 2 && d < 0.9 && d > -0.9 && e.p.y < gy + 1.9) { e.dead = true; this.hurt(1, 'fall'); }
  }
  private throwRock(from: V3, spd: number) {
    // lead the cart: aim where the eye will be when the rock arrives
    const g = this.prey(), dist = from.distanceTo(g.eye), tt = dist / (spd + this.sp);
    const T = this.track.at(this.s + this.sp * tt, g.lat, g.up).add(new V3(this.rnd(-0.25, 0.25), this.rnd(-0.2, 0.2), 0));
    this.spawn('rock', 0, 0, 0, { p: from.clone(), v: T.sub(from).normalize().multiplyScalar(spd), life: 6, free: true, r: 0.45, sc: 40 });
    this.ev.push({ k: 'snd', n: 'crack', p: from.clone() });
  }
  private spawnFire(from: V3) {
    const T = 1.4, g = this.prey(), tgt = this.track.at(this.s + this.sp * T, g.lat + this.rnd(-0.4, 0.4), g.up + 0.05);
    const v = tgt.sub(from).divideScalar(T);
    v.y += 0.5 * 9 * T;
    this.spawn('fire', 0, 0, 0, { p: from.clone(), v, grav: 9, life: 4, free: true, r: 0.5, sc: 60 });
    this.ev.push({ k: 'snd', n: 'fire', p: from.clone() });
  }

  /** Final score: base + survival + accuracy. */
  final(): number {
    const acc = this.shots ? this.hits / this.shots : 0;
    return Math.round(this.score + (this.over === 'win' ? this.hp * 500 + Math.round(acc * 2000) : 0));
  }
  rank(): string {
    const acc = this.shots ? this.hits / this.shots : 0;
    const s = this.final() * (0.7 + acc * 0.5) * (this.over === 'win' ? 1 : 0.5);
    return s > 70000 ? 'S' : s > 56000 ? 'A' : s > 42000 ? 'B' : s > 28000 ? 'C' : 'D';
  }
}
export const EYE = new V3(0, 0.3, 1.1);
