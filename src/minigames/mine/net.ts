/**
 * «Глубинный тир» for a crew: everyone sits in one cart (see game/coop.ts). The tunnel and its monsters are built from
 * one seed on every machine and move by the same code; the lead adds what is decided on the way (rocks, bats, the
 * guardian's attacks), the cart's place and the hit points. Whoever lands the last shot says so at once and gets the
 * points and the crate; dodging is judged on the dodger's own machine.
 */
import * as THREE from 'three';
import { Coop, Unpack, pk, pks, type CoopMate } from '@/game/coop';
import type { EvStart } from '@/game/events';
import { gameData } from '@/game/games';
import type { WorldContext } from '@/game/types';
import { WEAP, type EK, type Ent, type Ev, type MineSim, type Prey, type WKind } from './sim';

const EK_: EK[] = ['bat', 'slime', 'tnt', 'gem', 'crate', 'heart', 'sent', 'spider', 'fall', 'gey', 'rock', 'fire'];
const WK = Object.keys(WEAP) as WKind[];
const UP = new THREE.Vector3(0, 1, 0);
/** Two rows; the back one sits higher and looks over the front. For two: one in front, one behind, so they see each other. */
export const SEATS = [{ x: -0.42, y: 0, z: 0 }, { x: 0.42, y: 0, z: 0 }, { x: -0.42, y: 0.45, z: 1.6 }, { x: 0.42, y: 0.45, z: 1.6 }];
export const seatOf = (i: number, n: number) => SEATS[n === 2 && i === 1 ? 3 : i % 4];

export interface CP {
  l: number; ax: number; ay: number; h: number; m: number; s: 0 | 1; b: number; w: number; wl: number;
  q: number; k: number; a: number; c: number;
  hit?: string; kl?: string; bh?: [number, number][]; sh?: string;
}
interface CW {
  t: number; s: number; sp: number;
  /** dead monsters + who (91-digit: 90 = nobody) · hp of the wounded · moving ones · new ones */
  k?: string; h?: string; a?: string; n?: unknown[][];
  /** guardian: t, ph, open, oT, 4 weak spots, eye, dying */
  B?: number[]; bm?: number[]; o?: 1;
}
export interface Rider { m: CoopMate<CP>; p: CP; seat: typeof SEATS[0]; lean: number; ax: number; ay: number; eye: THREE.Vector3; q: THREE.Quaternion; fire: number }

export class Crew {
  readonly coop: Coop<CP, CW>;
  readonly riders = new Map<string, Rider>();
  readonly n: number; readonly seed: number;
  sim: MineSim | null = null;
  on = false;
  /** mates' shots to draw: whose, weapon, where to */
  shots: { r: Rider; w: WKind; to: THREE.Vector3 }[] = [];
  private hits = new Map<number, number>(); private bh = new Map<number, number>();
  private claims = ''; private outK = ''; private outN: unknown[][] = []; private outSh = ''; private nSh = 0;
  private beam = 0;

  constructor(ctx: WorldContext, private e: EvStart) {
    this.n = Math.min(4, e.players.length);
    this.seed = gameData(e).seed;
    this.coop = new Coop<CP, CW>(ctx, e, 'mine.co', {
      me: () => this.packMe(),
      world: () => this.packWorld(),
      onMate: (m, p) => this.gotMate(m, p),
      onWorld: (w) => this.gotWorld(w),
      onLead: () => { if (this.sim) { this.sim.nid += 500; this.sim.beamN = this.beam + 10; } },
      onGone: (m) => this.riders.delete(m.id),
    });
  }
  get lead(): boolean { return this.coop.lead; }
  board(sim: MineSim): void { this.sim = sim; sim.crew = this; sim.seat = { ...seatOf(this.coop.meI, this.n) }; }

  // ---------- used by the sim ----------
  private all(): Prey[] {
    const s = this.sim!, a: Prey[] = [];
    this.riders.forEach((r) => { if (!r.p.s) a.push({ eye: r.eye, lat: r.seat.x + r.lean * 1.1, up: 1.35 + r.seat.y, lean: r.lean }); });
    if (!s.down || !a.length) a.push({ eye: s.eye, lat: s.seat.x + s.lean * 1.1, up: 1.35 + s.seat.y, lean: s.lean });
    return a;
  }
  prey(r: number): Prey { const a = this.all(); return a[Math.floor(r * a.length)]; }
  /** Player number (id mod crew) or the next one who can fight. */
  goal(id: number): THREE.Vector3 {
    const s = this.sim!, n = this.e.players.length;
    for (let k = 0; k < n; k++) {
      const i = (id + k) % n;
      if (i === this.coop.meI) { if (!s.down) return s.eye; continue; }
      for (const r of this.riders.values()) if (r.m.i === i && !r.p.s) return r.eye;
    }
    return s.eye;
  }
  hit(e: Ent, n: number): void { if (!this.lead) this.hits.set(e.id, (this.hits.get(e.id) ?? 0) + n); }
  bossHit(i: number, n: number): void { if (!this.lead) this.bh.set(i, (this.bh.get(i) ?? 0) + n); }
  /** I shot it down (`shot`) or it bit me. */
  claim(e: Ent, shot: boolean): void {
    if (this.lead) this.outK += pk(e.id, 2) + pk(shot ? this.coop.meI : 90, 1);
    else this.claims += pk(e.id, 2) + pk(shot ? 1 : 0, 1);
  }
  born(e: Ent): void {
    if (!this.lead) return;
    const r = (v: number) => Math.round(v * 100) / 100, v3 = (v?: THREE.Vector3) => v && [r(v.x), r(v.y), r(v.z)];
    this.outN.push([e.id, EK_.indexOf(e.k), r(e.s), r(e.x), r(e.y), v3(e.p), { r: e.r, hp: e.hp, sc: e.sc, st: e.st, t: r(e.t), free: e.free, grav: e.grav, life: e.life, side: e.side, opts: e.opts, ph: e.ph, ox: e.ox, oy: e.oy }, v3(e.v)]);
  }
  /** My shots, for the others to see. */
  seen(ev: Ev & { k: 'shot' }): void {
    if (this.nSh >= 5) return;
    this.nSh++;
    const o = this.sim!.eye, to = ev.to[ev.to.length >> 1] ?? o;
    this.outSh += pk(WK.indexOf(ev.w), 1) + pks((to.x - o.x) * 40) + pks((to.y - o.y) * 40) + pks((to.z - o.z) * 40);
  }

  // ---------- packets ----------
  private packMe(): CP {
    const s = this.sim;
    if (!s) return { l: 0, ax: 0, ay: 0, h: 5, m: 5, s: 0, b: 0, w: 0, wl: 1, q: 0, k: 0, a: 0, c: 0 };
    const h = (v: number) => Math.round(v * 100);
    const out: CP = { l: h(s.lean), ax: h(s.ax), ay: h(s.ay), h: s.hp, m: s.max, s: s.down ? 1 : 0, b: Math.ceil(Math.max(0, s.backT)), w: WK.indexOf(s.w), wl: s.wl, q: s.final(), k: s.kills, a: s.shots ? Math.round((s.hits / s.shots) * 100) : 0, c: s.bestC };
    if (this.hits.size) { out.hit = ''; for (const [id, d] of this.hits) out.hit += pk(id, 2) + pk(d * 20, 2); }
    if (this.claims) out.kl = this.claims;
    if (this.bh.size) out.bh = [...this.bh].map(([i, d]) => [i, Math.round(d * 100) / 100]);
    if (this.outSh) out.sh = this.outSh;
    this.hits.clear(); this.bh.clear(); this.claims = ''; this.outSh = ''; this.nSh = 0;
    return out;
  }
  private packWorld(): CW {
    const s = this.sim;
    if (!s || !this.on) return { t: -1, s: 0, sp: 0 };
    const r = (v: number) => Math.round(v * 100) / 100, o = s.track.pos(s.s);
    const w: CW = { t: r(s.t), s: r(s.s), sp: r(s.sp) };
    let h = '', a = '';
    for (const e of s.E) {
      if (e.dead) continue;
      if (e.hp < e.hp0) h += pk(e.id, 2) + pk(e.hp * 20, 2);
      if (e.st > 0 && (e.k === 'bat' || e.k === 'spider' || e.k === 'fall') && a.length < 900) a += pk(e.id, 2) + pk(e.st, 1) + pk((e.t + 2) * 100, 2) + pks((e.p.x - o.x) * 80) + pks((e.p.y - o.y) * 80) + pks((e.p.z - o.z) * 80);
    }
    if (h) w.h = h;
    if (a) w.a = a;
    if (this.outK) w.k = this.outK;
    if (this.outN.length) w.n = this.outN;
    const B = s.boss;
    if (B) {
      w.B = [B.t, B.ph, B.open ? 1 : 0, B.oT, ...B.weak.map((x) => (x.dead ? 0 : x.hp)), B.eye.hp, B.dying > 0 ? 1 : 0].map(r);
      if (B.beam) w.bm = [B.beam.id, B.beam.st, B.beam.t, B.beam.L].map(r);
    }
    if (s.over === 'dead') w.o = 1;
    this.outK = ''; this.outN = [];
    return w;
  }
  private gotMate(m: CoopMate<CP>, p: CP): void {
    let r = this.riders.get(m.id);
    if (!r) this.riders.set(m.id, (r = { m, p, seat: seatOf(m.i, this.n), lean: 0, ax: 0, ay: 0, eye: new THREE.Vector3(), q: new THREE.Quaternion(), fire: 0 }));
    r.p = p;
    const s = this.sim;
    if (!s) return;
    if (p.sh) {
      const u = new Unpack(p.sh);
      while (u.more) { const w = WK[u.n(1)], x = u.s2() / 40, y = u.s2() / 40, z = u.s2() / 40; if (this.shots.length < 30) this.shots.push({ r, w, to: new THREE.Vector3(x, y, z).add(r.eye) }); }
    }
    if (!this.lead) return;
    const by = new Map(s.E.map((e) => [e.id, e]));
    if (p.kl) {
      const u = new Unpack(p.kl);
      while (u.more) {
        const id = u.n(2), shot = u.n(1), e = by.get(id);
        if (!e || e.dead) continue;
        this.outK += pk(id, 2) + pk(shot ? m.i : 90, 1);
        if (shot) s.fellBy(e); else e.dead = true;
      }
    }
    if (p.hit) {
      const u = new Unpack(p.hit);
      while (u.more) {
        const id = u.n(2), d = u.n(2) / 20, e = by.get(id);
        if (!e || e.dead) continue;
        e.hp -= d; e.fl = 0.09;
        if (e.hp <= 0.01) { this.outK += pk(id, 2) + pk(m.i, 1); s.fellBy(e); }
      }
    }
    for (const [i, d] of p.bh ?? []) s.bossDmg(i, d);
  }
  private gotWorld(w: CW): void {
    const s = this.sim;
    if (w.t < 0 || !s || !this.on || s.over) return;
    // the cart
    const to = w.s + w.sp * 0.08, d = to - s.s;
    s.s = Math.abs(d) > 3 ? to : s.s + d * 0.15;
    s.sp += (w.sp - s.sp) * 0.3;
    s.t = Math.abs(w.t - s.t) > 0.5 ? w.t : s.t + (w.t - s.t) * 0.15;
    for (const [id, k, es, x, y, p, o, v] of (w.n ?? []) as [number, number, number, number, number, number[], Partial<Ent>, number[] | null][]) {
      if (s.E.some((e) => e.id === id)) continue;
      const clean = Object.fromEntries(Object.entries(o).filter(([, q]) => q !== undefined && q !== null));
      s.addEnt(id, EK_[k], es, x, y, { ...clean, p: new THREE.Vector3(...(p as [number, number, number])), ...(v ? { v: new THREE.Vector3(...(v as [number, number, number])) } : {}) });
      if (EK_[k] === 'rock' || EK_[k] === 'fire') s.ev.push({ k: 'snd', n: k === 11 ? 'fire' : 'crack', p: new THREE.Vector3(...(p as [number, number, number])) });
    }
    const by = new Map(s.E.map((e) => [e.id, e]));
    if (w.k) {
      const u = new Unpack(w.k);
      while (u.more) {
        const e = by.get(u.n(2)), who = u.n(1);
        if (!e || e.dead) continue;
        if (who === 90) e.dead = true; else if (who === this.coop.meI) s.mine(e); else s.fellBy(e);
      }
    }
    if (w.h) { const u = new Unpack(w.h); while (u.more) { const e = by.get(u.n(2)), hp = u.n(2) / 20; if (e && !e.dead && hp < e.hp) { e.hp = hp; e.fl = 0.06; } } }
    if (w.a) {
      const u = new Unpack(w.a), o = s.track.pos(w.s);
      while (u.more) {
        const e = by.get(u.n(2)), st = u.n(1), t = u.n(2) / 100 - 2, x = o.x + u.s2() / 80, y = o.y + u.s2() / 80, z = o.z + u.s2() / 80;
        if (!e || e.dead) continue;
        if (st > e.st) {
          e.st = st; e.t = t;
          if (e.k === 'bat' && st === 2) e.dv = this.goal(e.id).clone().sub(e.p).normalize();
          if (e.k === 'fall' && !e.v) e.v = new THREE.Vector3();
        } else if (st === e.st && Math.abs(e.t - t) > 0.25) e.t += (t - e.t) * 0.5;
        if (st === e.st) e.p.lerp(_v.set(x, y, z), 0.3);
      }
    }
    // the guardian
    const B = s.boss;
    if (w.B && B) {
      const [t, ph, open, oT, a, b, c, d2, eye, dying] = w.B;
      if (Math.abs(B.t - t) > 0.3) B.t = t; else B.t += (t - B.t) * 0.2;
      if (ph > B.ph) { B.ph = ph; if (ph > 1) { s.ev.push({ k: 'snd', n: 'roar' }); s.shake = 0.8; } }
      B.open = !!open; B.oT = oT;
      [a, b, c, d2].forEach((hp, i) => { if (hp <= 0) s.weakDown(i); else B.weak[i].hp = Math.min(B.weak[i].hp, hp); });
      B.eye.hp = Math.min(B.eye.hp, Math.max(0.01, eye));
      if (w.bm && w.bm[0] > this.beam && !B.beam) { this.beam = w.bm[0]; B.beam = { id: w.bm[0], st: w.bm[1], t: w.bm[2], L: w.bm[3], n: 1, hit: false }; s.ev.push({ k: 'snd', n: 'charge' }); }
      if (dying) s.eyeDown();
    }
    if (w.o) { s.over = 'dead'; s.slow = 0.6; }
  }

  /** Every frame, after the sim's step. */
  step(dt: number): void {
    const s = this.sim;
    if (s) {
      const o = s.track.pos(s.s, _v), sd = s.track.side(s.s, _w), k = Math.min(1, dt * 14);
      this.riders.forEach((r) => {
        r.lean += (r.p.l / 100 - r.lean) * k; r.ax += (r.p.ax / 100 - r.ax) * k; r.ay += (r.p.ay / 100 - r.ay) * k;
        r.fire = Math.max(0, r.fire - dt * 8);
        r.eye.copy(o).addScaledVector(UP, 1.35 + r.seat.y).addScaledVector(sd, r.seat.x + r.lean * 1.1).add(_z.set(0, 0, r.seat.z).applyQuaternion(s.baseQ));
        r.q.copy(s.baseQ).multiply(_q.setFromEuler(_e.set(r.ay, -r.ax, 0, 'YXZ')));
      });
      if (this.lead && this.on && !s.over && s.down && [...this.riders.values()].every((r) => r.p.s)) { s.over = 'dead'; s.slow = 0.6; }
    }
    this.coop.tick();
  }
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _z = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
