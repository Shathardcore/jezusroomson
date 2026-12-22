/**
 * «Которидор» for a squad: every player's cat holds the same corridor (see game/coop.ts). The lead's dogs, boss,
 * boulders and clock go to everyone; hits come back. Mates' shots are not sent: they fire non-stop, so each machine
 * draws them from the mate's weapon stats. A dog bites only the cat that sees it bite, so dodging is fair with any ping.
 */
import { Coop, Unpack, pk, pks, type CoopMate } from '@/game/coop';
import type { EvStart } from '@/game/events';
import type { WorldContext } from '@/game/types';
import { FAR, HW, KCOL, LINE, TAILX, type Bolt, type Boss, type Chest, type DKind, type Dog, type Haz, type Sim, type WKind } from './sim';

const KINDS = Object.keys(KCOL) as DKind[];
const WK: WKind[] = ['claw', 'yarn', 'laser'];
const MODES: Boss['mode'][] = ['walk', 'wind', 'charge', 'back'];
/** hp as 2 logarithmic digits (0.2 % steps, any size) */
const lg = (v: number) => pk(Math.log(Math.max(0, v) + 1) * 500, 2);
const unlg = (n: number) => Math.exp(n / 500) - 1;

/** 0 = fighting, 1 = knocked out, 2 = reading a card (untouchable) */
export interface KP {
  x: number; h: number; m: number; s: 0 | 1 | 2; w: number; n: number; rt: number; kt: number; pu: number;
  /** weapon picked · tier whose shop I have left · wants the endless mode */
  r: number; dn: number; en: number;
  q: number; k: number; c: number; b: number;
  hit?: string; bh?: number; ch?: [number, number][];
}
interface KW {
  t: number; sT: number; eT: number; st: number; en: number; cl: number; lk: number; d: string; k?: string;
  b?: number[][]; z?: [number, number, number, number][]; c?: number[][]; co?: number[][]; L?: number; o?: 1;
  /** boss: x, z, hp, hp0, t, mode, mt, tx */
  B?: number[];
}
export interface KMate { m: CoopMate<KP>; p: KP; x: number; w: WKind; fireT: number; famT: number; fl: number[]; beams: { x: number; z: number; w: number; src: number }[] }

export class Party {
  readonly coop: Coop<KP, KW>;
  readonly mates = new Map<string, KMate>();
  /** mates' shots, only drawn */
  bolts: Bolt[] = [];
  sim: Sim | null = null;
  picked = false; on = false; shopDone = 0; wantEndless = false;
  /** the lead moved to the next tier / into the endless mode: close the shop */
  onStage: () => void = () => {};
  private hits = new Map<number, { d: Dog; a: number; b: number; push: number }>();
  private bh = 0; private ch = new Map<number, number>();
  private outK = ''; private outB: number[][] = []; private outZ: [number, number, number, number][] = []; private outCo: number[][] = []; private outL = 0;
  private dead = new Map<number, number>();

  constructor(ctx: WorldContext, private e: EvStart) {
    this.coop = new Coop<KP, KW>(ctx, e, 'korr.co', {
      me: () => this.packMe(),
      world: () => this.packWorld(),
      onMate: (m, p) => this.gotMate(m, p),
      onWorld: (w) => this.gotWorld(w),
      onLead: () => this.sim?.takeOver(),
      onGone: (m) => this.mates.delete(m.id),
    });
  }
  get lead(): boolean { return this.coop.lead; }
  get n(): number { return this.mates.size + 1; }
  get waiting(): CoopMate<KP>[] { return this.coop.here.filter((m) => !m.p?.r); }
  /** Mates still in the shop of tier `st`. */
  shopping(st: number): CoopMate<KP>[] { return this.coop.here.filter((m) => m.p && m.p.dn < st); }
  /** How many want to go on after the win, and whether that is everybody. */
  get endless(): [number, boolean] { const h = this.coop.here, k = h.filter((m) => m.p?.en).length + (this.wantEndless ? 1 : 0); return [k, k === h.length + 1]; }

  // ---------- used by the sim ----------
  private xs(): number[] {
    const a = [...this.mates.values()].filter((m) => m.p.s !== 1).map((m) => m.x);
    if (!this.sim!.down || !a.length) a.push(this.sim!.x);
    return a;
  }
  prey(x: number): number { let b = 0, bd = Infinity; for (const v of this.xs()) { const d = Math.abs(v - x); if (d < bd) { bd = d; b = v; } } return b; }
  aim(r: number): number { const a = this.xs(); return a[Math.floor(r * a.length)]; }
  near(x: number, R: number): boolean { return [...this.mates.values()].some((m) => m.p.s !== 1 && Math.abs(m.x - x) < R); }
  private h(d: Dog) { let h = this.hits.get(d.id); if (!h) this.hits.set(d.id, (h = { d, a: 0, b: 0, push: 0 })); return h; }
  hit(d: Dog, shield: number, hp: number): void { if (this.lead) return; const h = this.h(d); h.a += shield; h.b += hp; }
  push(d: Dog, dz: number): void { if (!this.lead) this.h(d).push += dz; }
  bossHit(v: number): void { this.bh += v; }
  chestHit(c: Chest, v: number): void { if (!this.lead) this.ch.set(c.id, (this.ch.get(c.id) ?? 0) + v); }
  gone(d: Dog): void { this.dead.set(d.id, performance.now() + 900); }
  /** by: '' = me, '-' = nobody (a bomb went off by itself) */
  killed(d: Dog, by: string): void { this.outK += pk(d.id, 2) + pk(KINDS.indexOf(d.k), 1) + pks(d.x * 100) + pks(d.z * 80) + pk(by === '-' ? 90 : by ? this.e.players.indexOf(by) : this.coop.meI, 1); }
  bone(x: number, z: number, vx: number, vz: number): void { if (this.lead) this.outB.push([x, z, vx, vz].map((v) => Math.round(v * 100))); }
  haz(h: Haz): void { if (this.lead) this.outZ.push([h.k === 'rock' ? 0 : 1, h.lane, Math.round(h.z * 100), h.id]); }
  opened(c: Chest): void { this.outCo.push([c.id, Math.round(c.x * 100), Math.round(c.z * 100)]); }
  leaked(): void { this.outL++; }

  // ---------- packets ----------
  private packMe(): KP {
    const s = this.sim;
    if (!s) return { x: 0, h: 1, m: 1, s: 0, w: 0, n: 1, rt: 1, kt: 0, pu: 0, r: 0, dn: 0, en: 0, q: 0, k: 0, c: 0, b: 0 };
    const st = s.stats();
    const out: KP = {
      x: Math.round(s.x * 100), h: s.hp, m: s.max, s: s.down ? 1 : s.guard ? 2 : 0, w: WK.indexOf(s.weapon), n: st.multi, rt: +st.rate.toFixed(1), kt: st.kittens, pu: s.purrOn ? 1 : 0,
      r: this.picked ? 1 : 0, dn: this.shopDone, en: this.wantEndless ? 1 : 0, q: s.final(), k: s.kills, c: s.maxCombo, b: Math.round(s.rev * 100),
    };
    if (!this.lead) {
      if (this.hits.size) {
        out.hit = '';
        for (const [id, h] of this.hits) out.hit += pk(id, 2) + lg(h.a) + lg(h.b) + pk(h.push * 10, 1) + pk((h.d.slow > 0 ? 1 : 0) + (h.d.frz > 0 ? 2 : 0), 1);
      }
      if (this.bh) out.bh = +this.bh.toFixed(2);
      if (this.ch.size) out.ch = [...this.ch].map(([i, v]) => [i, +v.toFixed(1)]);
    }
    this.hits.clear(); this.ch.clear(); this.bh = 0;
    return out;
  }
  private packWorld(): KW {
    const s = this.sim;
    if (!s || !this.on) return { t: -1, sT: 0, eT: 0, st: 1, en: 0, cl: 0, lk: 0, d: '' };
    let d = '';
    for (const o of s.D) if (o.hp > 0) d += pk(o.id, 2) + pk(KINDS.indexOf(o.k) * 6 + (o.go ? 3 : 0) + (o.frz > 0 ? 2 : o.slow > 0 ? 1 : 0), 1) + pks(o.x * 100) + pks(o.z * 80) + lg(o.hp) + (o.k === 'shield' ? lg(o.shp) : '');
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const w: KW = { t: r2(s.t), sT: r2(Math.max(-9, s.sT)), eT: r2(s.eT), st: s.stage, en: s.endless ? 1 : 0, cl: s.stageClear ? 1 : 0, lk: s.leak, d };
    if (this.outK) w.k = this.outK;
    if (this.outB.length) w.b = this.outB;
    if (this.outZ.length) w.z = this.outZ;
    if (this.outCo.length) w.co = this.outCo;
    if (this.outL) w.L = this.outL;
    if (s.chests.length) w.c = s.chests.map((c) => [c.id, Math.round(c.x * 100), Math.round(c.z * 100), r2(c.hp), c.hp0]);
    if (s.boss) { const B = s.boss; w.B = [B.x, B.z, B.hp, B.hp0, B.t, MODES.indexOf(B.mode), B.mt, B.tx].map(r2); }
    if (s.over === 'dead') w.o = 1;
    this.outK = ''; this.outB = []; this.outZ = []; this.outCo = []; this.outL = 0;
    return w;
  }
  private gotMate(m: CoopMate<KP>, p: KP): void {
    let g = this.mates.get(m.id);
    if (!g) this.mates.set(m.id, (g = { m, p, x: p.x / 100, w: 'claw', fireT: 0, famT: 0, fl: [0, 0, 0, 0], beams: [] }));
    g.p = p; g.w = WK[p.w] ?? 'claw';
    const s = this.sim;
    if (!s || !this.lead) return;
    if (p.hit) {
      const by = new Map(s.D.map((d) => [d.id, d])), u = new Unpack(p.hit);
      while (u.more) {
        const d = by.get(u.n(2)), a = unlg(u.n(2)), b = unlg(u.n(2)), push = u.n(1) / 10, f = u.n(1);
        if (d && d.hp > 0) s.hitBy(d, m.id, a, b, push, f);
      }
    }
    if (p.bh && s.boss) { s.boss.hp -= p.bh; s.boss.slow = 0.4; if (s.boss.hp <= 0) s.bossDown(); }
    for (const [id, v] of p.ch ?? []) { const i = s.chests.findIndex((c) => c.id === id); if (i < 0) continue; s.chests[i].hp -= v; s.chests[i].flash = 0.07; if (s.chests[i].hp <= 0) s.openChest(i); }
  }
  private gotWorld(w: KW): void {
    const s = this.sim;
    if (w.t < 0) return;
    this.on = true;
    if (!s) return;
    if (w.en && !s.endless) { s.goEndless(); this.wantEndless = false; this.onStage(); }
    if (s.over) return;
    while (w.st > s.stage && !w.en) { if (!s.stageClear) s.bossDown(); s.nextStage(); this.onStage(); }
    const slew = (a: number, b: number) => (Math.abs(b - a) > 0.4 ? b : a + (b - a) * 0.15);
    s.t = slew(s.t, w.t); s.sT = slew(s.sT, w.sT); s.eT = slew(s.eT, w.eT);
    s.leak = w.lk;
    for (let i = 0; i < (w.L ?? 0); i++) s.leaked();
    // boss
    if (w.B && !s.stageClear) {
      const [x, z, hp, hp0, t, mode, mt, tx] = w.B;
      if (!s.boss) { s.bossIn(hp0); s.boss!.z = z; }
      const B = s.boss!;
      B.hp = hp < B.hp * 0.99 || hp > B.hp + hp0 * 0.05 ? hp : B.hp; B.t = t; B.tx = tx;
      if (B.mode !== MODES[mode]) { B.mode = MODES[mode]; B.mt = mt; if (B.mode === 'charge') B.hitP = false; }
      if (Math.abs(B.z - z) > 3.5) B.z = z;
      if (B.mode !== 'walk') B.x += (x - B.x) * 0.5;
    }
    // dogs
    const now = performance.now();
    this.dead.forEach((till, id) => { if (now > till) this.dead.delete(id); });
    const mine = new Map(s.D.map((d) => [d.id, d])), next: Dog[] = [];
    if (w.k) {
      const u = new Unpack(w.k);
      while (u.more) {
        const id = u.n(2), k = KINDS[u.n(1)], x = u.s2() / 100, z = u.s2() / 80, by = u.n(1);
        const d = mine.get(id) ?? s.mkDog(id, k, x, z);
        mine.delete(id);
        s.D = s.D.filter((o) => o !== d);
        s.fallen(d, by === this.coop.meI);
      }
    }
    const u = new Unpack(w.d);
    while (u.more) {
      const id = u.n(2), f = u.n(1), k = KINDS[Math.floor(f / 6)], x = u.s2() / 100, z = u.s2() / 80, hp = unlg(u.n(2)), shp = k === 'shield' ? unlg(u.n(2)) : 0;
      if (this.dead.has(id)) continue;
      let d = mine.get(id);
      mine.delete(id);
      if (!d || d.k !== k) { d = s.mkDog(id, k, x, z); d.hp = hp; d.shp = shp; }
      else {
        if (hp < d.hp * 0.985 - 0.02) { d.hp = hp; d.flash = 0.06; }
        d.shp = Math.min(d.shp, shp);
        d.cx = x - d.x; d.cz = z - d.z;
        if (Math.abs(d.cz) > 6) { d.x = x; d.z = z; d.cx = d.cz = 0; }
      }
      d.go = f % 6 >= 3;
      const st = f % 3;
      if (st === 2) d.frz = Math.max(d.frz, 0.25); else if (st === 1) d.slow = Math.max(d.slow, 0.25);
      next.push(d);
    }
    // the lead saw these cross the line already: here they still run the last steps, and may bite me
    if (!w.cl) mine.forEach((d) => { if (d.z > LINE - 2.5) { d.cx = d.cz = 0; next.push(d); } });
    s.D = next;
    for (const b of w.b ?? []) s.E.push({ x: b[0] / 100, z: b[1] / 100, vx: b[2] / 100, vz: b[3] / 100, r: 0 });
    for (const [k, lane, z, id] of w.z ?? []) s.hazIn(k ? 'wave' : 'rock', lane, z / 100, id);
    for (const [, x, z] of w.co ?? []) s.loot({ x: x / 100, z: z / 100 });
    s.chests = (w.c ?? []).map(([id, x, z, hp, hp0]) => {
      const c = s.chests.find((o) => o.id === id) ?? { id, x: x / 100, z: z / 100, hp, hp0, flash: 0, wob: 0 };
      if (hp < c.hp) { c.hp = hp; c.flash = 0.07; }
      return c;
    });
    if (w.cl && !s.stageClear) s.bossDown();
    if (w.o) s.over = 'dead';
  }

  /** Every frame, after the sim's step. */
  step(dt: number): void {
    const s = this.sim;
    this.mates.forEach((m) => { m.x += (m.p.x / 100 - m.x) * Math.min(1, dt * 14); for (let i = 0; i < 4; i++) m.fl[i] = Math.max(0, m.fl[i] - dt); });
    if (s) {
      this.mates.forEach((m) => this.shoot(m, s, dt));
      for (const b of this.bolts) {
        b.l -= dt; b.x += b.vx * dt; b.z += b.vz * dt;
        if (Math.abs(b.x) > HW - 0.1) { if (b.b-- > 0) b.vx = -b.vx; else b.l = 0; }
        if (b.z < FAR || (s.boss && Math.abs(s.boss.x - b.x) < 1.3 && Math.abs(s.boss.z - b.z) < 1.1) || s.D.some((d) => Math.abs(d.x - b.x) < 0.45 * d.s && Math.abs(d.z - b.z) < 0.4 * d.s)) b.l = 0;
      }
      this.bolts = this.bolts.filter((b) => b.l > 0);
      if (this.lead && this.on && !s.over && s.down && [...this.mates.values()].every((m) => m.p.s === 1)) s.over = 'dead';
    }
    this.coop.tick();
  }
  private shoot(m: KMate, s: Sim, dt: number): void {
    m.beams.length = 0;
    if (m.p.s === 1 || !m.p.r || !this.on || s.stageClear || s.over) return;
    const kx = (f: number) => s.kittenX(f, m.x);
    if (m.w === 'laser') {
      for (let i = 0; i < m.p.n + m.p.kt; i++) {
        const kit = i - m.p.n, x = kit >= 0 ? kx(kit) : Math.max(-HW + 0.2, Math.min(HW - 0.2, m.x + (i - (m.p.n - 1) / 2) * 0.5));
        let z = FAR;
        for (const d of s.D) if (d.z < 0.2 && d.z > z && Math.abs(d.x - x) < 0.12 + 0.28 * d.s) z = d.z;
        if (s.boss && Math.abs(s.boss.x - x) < 1.3) z = Math.max(z, s.boss.z + 0.9);
        m.beams.push({ x, z, w: kit >= 0 ? 0.13 : 0.2, src: kit >= 0 ? kit + 1 : 0 });
        m.fl[kit >= 0 ? kit + 1 : 0] = 0.05;
      }
      return;
    }
    const yarn = m.w === 'yarn', v = yarn ? 11 : 18;
    const shot = (x: number, z: number, n: number, who: number) => {
      m.fl[who] = 0.07;
      for (let i = 0; i < n && this.bolts.length < 160; i++) {
        const a = (i - (n - 1) / 2) * (yarn ? 0.22 : 0.15);
        this.bolts.push({ k: m.w as 'claw' | 'yarn', x, z, z0: z, vx: Math.sin(a) * v, vz: -Math.cos(a) * v, dmg: 0, p: 0, b: yarn ? 1 : 0, bn: false, hit: new Set(), l: 3, r: yarn ? 0.3 : 0.09, split: false });
      }
    };
    if ((m.fireT -= dt) <= 0) { m.fireT = 1 / m.p.rt; shot(m.x + TAILX, -0.3, m.p.n, 0); }
    if (m.p.kt && (m.famT -= dt) <= 0) { m.famT = 1.6 / m.p.rt; for (let f = 0; f < m.p.kt; f++) shot(kx(f) + (f % 2 ? 1 : -1) * TAILX * 0.6, 0.1, 1, f + 1); }
  }
}
