/**
 * «Желудок мегалодона» simulation (no DOM). In a shared fight (`party`) the lead's sim spawns and moves the
 * enemies; on the other machines the same code only predicts them between the lead's snapshots (`net.ts`). Weapons read their stats from `WEAPONS` and the global modifiers below;
 * fusions put one weapon's attack on another weapon's anchors and scale with BOTH weapons' levels
 * and with the same modifiers (so a bass aura riding the orange slices grows with bass width).
 */
import type { Party } from './net';
import { BOSSES, ENEMIES, MAX_LV, P_SLOTS, PKEYS, RUN_SECONDS, SWARMS, WEAPONS, WKEYS, need, type EKey, type PKey, type WKey, type WStat } from './defs';

export interface Enemy { id: number; /** who hit it last ('' = me) */ by: string; /** correction towards the lead's position */ cx: number; cy: number; type: EKey; x: number; y: number; hp: number; max: number; sp: number; dmg: number; r: number; xp: number; boss: boolean; kx: number; ky: number; fl: number; cd: Map<string, number>; at: number; dash: number; dvx: number; dvy: number; ph: number; dh: number }
export interface Shot { k: WKey; x: number; y: number; vx: number; vy: number; dmg: number; r: number; l: number; pr: number; hit: Set<Enemy>; age: number; mini: boolean; area: number; stick?: Enemy | null }
export interface Fusion { c: WKey; p: WKey }
export type Choice = { kind: 'w'; k: WKey } | { kind: 'p'; k: PKey } | { kind: 'heal' };
export interface Fx { x: number; y: number; t: number; l: number; R?: number; c?: string; x2?: number; y2?: number; kind: 'ring' | 'spark' | 'zap' | 'pop' }

export class Sim {
  t = 0; score = 0; kills = 0; lv = 1; xp = 0; over: '' | 'win' | 'dead' = '';
  p = { x: 0, y: 0, hp: 100, inv: 0, fx: 1, fy: 0, face: 1, walk: 0 };
  W: Record<WKey, { lv: number; t: number; a: number; R: number; pos: { x: number; y: number }[] }>;
  P = Object.fromEntries(PKEYS.map((k) => [k, 0])) as Record<PKey, number>;
  F: Fusion[] = [];
  E: Enemy[] = []; B: Shot[] = []; EB: { x: number; y: number; vx: number; vy: number; r: number; l: number }[] = [];
  gems: { x: number; y: number; v: number; m: boolean }[] = []; fx: Fx[] = []; nums: { x: number; y: number; t: number; v: number }[] = [];
  trail: { x: number; y: number; t: number; l: number }[] = [];
  /** Levels waiting for a card, fusions waiting for a card. */
  pend = 0; fusePend = 0; stillT = 0; shake = 0; pulse = 0; msg = ''; msgT = 0;
  private spawnT = 0; private beatT = 0; private trT = 0; private trTick = 0; dashT = 0; dashCD = 0; private dashId = 0; private dvx = 0; private dvy = 0;
  bosses = BOSSES.slice(); swarms = SWARMS.slice(); private seed: number; private nid = 0;
  /** Shared fight; null = alone. */
  party: Party | null = null;
  /** Knocked out: a mate standing next to me brings me back (`rev` 0…1). */
  down = false; rev = 0;
  /** Sound hooks for the shell. */
  onSfx: (n: string) => void = () => {};
  /** Extra anchors from hammer slams (for fusions). */
  private hamA: { x: number; y: number; die: number; cd: Map<string, number> }[] = [];
  private anchorCd = new Map<object, Map<string, number>>();

  constructor(seed: number, first: WKey) {
    this.seed = seed >>> 0 || 1;
    this.W = Object.fromEntries(WKEYS.map((k) => [k, { lv: 0, t: 0, a: 0, R: 0, pos: [] }])) as unknown as Sim['W'];
    this.W[first].lv = 1;
  }
  rnd(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  say(s: string, t = 2.5): void { this.msg = s; this.msgT = t; }

  // ---------- modifiers ----------
  maxHp(): number { return 100 + this.P.hp * 20; }
  stillK(): number { return this.P.still ? 1 + this.P.still * 0.22 * Math.min(1, this.stillT / 0.8) : 1; }
  dmgK(): number { return (1 + this.P.dmg * 0.15) * this.stillK(); }
  cdK(): number { return 1 - this.P.cd * 0.08; }
  areaK(): number { return 1 + this.P.area * 0.1; }
  armK(): number { return Math.max(0.3, 1 - this.P.armor * 0.08); }
  xpK(): number { return 1 + this.P.xp * 0.2; }
  st(k: WKey, lv = this.W[k].lv): WStat { return WEAPONS[k].stats[Math.max(0, Math.min(MAX_LV, lv) - 1)]; }
  owned(): WKey[] { return WKEYS.filter((k) => this.W[k].lv > 0); }
  pOwned(): PKey[] { return PKEYS.filter((k) => this.P[k] > 0); }

  // ---------- cards ----------
  /** 3 random upgrades. Never offers a diluted filler: when everything owned is maxed the pool is empty → heal. */
  choices(): Choice[] {
    const pool: Choice[] = [];
    for (const k of this.owned()) if (this.W[k].lv < MAX_LV) pool.push({ kind: 'w', k });
    const full = this.pOwned().length >= P_SLOTS;
    for (const k of PKEYS) if (this.P[k] < MAX_LV && (this.P[k] > 0 || !full)) pool.push({ kind: 'p', k });
    const out: Choice[] = [];
    while (out.length < 3 && pool.length) out.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
    return out;
  }
  /** True once no upgrade can be offered anymore (every weapon and passive slot maxed). */
  maxed(): boolean { return this.choices().length === 0; }
  apply(c: Choice): void {
    if (c.kind === 'heal') this.p.hp = Math.min(this.maxHp(), this.p.hp + 40);
    else if (c.kind === 'w') this.W[c.k].lv++;
    else { this.P[c.k]++; if (c.k === 'hp') this.p.hp = Math.min(this.maxHp(), this.p.hp + 30); }
  }
  /** Second weapon is offered at level 6, third at level 14. */
  wantsWeapon(): boolean { const n = this.owned().length; return (n < 2 && this.lv >= 6) || (n < 3 && this.lv >= 14); }
  weaponOffer(): WKey[] {
    const pool = WKEYS.filter((k) => !this.W[k].lv), out: WKey[] = [];
    while (out.length < 3 && pool.length) out.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
    return out;
  }
  fuseCarriers(): WKey[] { return this.owned().filter((c) => this.fusePayloads(c).length); }
  fusePayloads(c: WKey): WKey[] { return this.owned().filter((p) => p !== c && !this.F.some((f) => f.c === c && f.p === p)); }

  // ---------- combat helpers ----------
  /** My sim owns the enemies (alone or leading a shared fight). */
  get owner(): boolean { return !this.party || this.party.lead; }
  private hurt(e: Enemy, dmg: number, kx = 0, ky = 0): void {
    dmg *= this.dmgK();
    if (Math.random() < this.P.crit * 0.08) dmg *= 2;
    if (!this.owner) this.party!.hit(e, dmg, kx, ky);
    e.hp -= dmg; e.by = ''; e.fl = 0.12; e.kx += kx; e.ky += ky;
    if (this.nums.length < 50) this.nums.push({ x: e.x, y: e.y - e.r, t: 0, v: Math.round(dmg) });
    this.onSfx('hit');
  }
  private nearestTo(x: number, y: number, R: number, skip?: Set<Enemy>): Enemy | null {
    let b: Enemy | null = null, bd = R * R;
    for (const e of this.E) { if (skip?.has(e)) continue; const d = (e.x - x) ** 2 + (e.y - y) ** 2; if (d < bd) { bd = d; b = e; } }
    return b;
  }
  private nearest(n: number): Enemy[] {
    return this.E.map((e) => ({ e, d: (e.x - this.p.x) ** 2 + (e.y - this.p.y) ** 2 })).sort((a, b) => a.d - b.d).slice(0, n).map((a) => a.e);
  }
  private tick(m: Map<string, number>, key: string, dt: number, cd: number, start = Math.random() * 0.3): boolean {
    const v = (m.get(key) ?? start) - dt;
    if (v <= 0) { m.set(key, cd); return true; }
    m.set(key, v);
    return false;
  }
  private spawn(type: EKey, ang?: number, dist?: number, vw = 900): void {
    const a = ang ?? this.rnd() * Math.PI * 2, R = dist ?? vw * 0.62 + 50, c = this.party?.someone(this.rnd()) ?? this.p;
    this.nid = this.nid % 8000 + 1;
    this.E.push(this.mk(this.nid, type, c.x + Math.cos(a) * R, c.y + Math.sin(a) * R));
  }
  /** Ids go on after the previous lead's. */
  takeIds(): void { this.nid = (this.E.reduce((m, e) => Math.max(m, e.id), this.nid) + 200) % 8000; }
  mk(id: number, type: EKey, x: number, y: number): Enemy {
    const d = ENEMIES[type], n = this.party?.n ?? 1;
    const hp = d.boss ? d.hp * (1 + 0.8 * (n - 1)) : d.hp * (1 + this.t / 150) * (1 + 0.12 * (n - 1));
    return { id, by: '', cx: 0, cy: 0, type, x, y, hp, max: hp, sp: d.sp * (d.boss ? 1 : Math.min(1.5, 1 + this.t / 600)), dmg: d.dmg, r: d.r, xp: d.xp, boss: !!d.boss, kx: 0, ky: 0, fl: 0, cd: new Map(), at: 0, dash: 0, dvx: 0, dvy: 0, ph: (id * 2.4) % 6, dh: -1 };
  }
  private pickType(): EKey {
    const t = this.t, r = this.rnd();
    if (t > 200 && r < 0.14) return 'skull';
    if (t > 150 && r < 0.3) return 'shark';
    if (t > 90 && r < 0.45) return 'crab';
    if (t > 40 && r < 0.6) return 'jelly';
    return 'fish';
  }
  tryDash(): void {
    if (!this.P.dash || this.down || this.dashCD > 0 || this.dashT > 0) return;
    this.dashCD = Math.max(0.9, 3.2 - this.P.dash * 0.45); this.dashT = 0.16; this.dashId++;
    const l = Math.hypot(this.p.fx, this.p.fy) || 1;
    this.dvx = (this.p.fx / l) * 950; this.dvy = (this.p.fy / l) * 950;
    this.p.inv = Math.max(this.p.inv, 0.3);
    this.onSfx('dash');
  }

  // ---------- one attack of weapon `k` (level-scaled) from point (x,y) ----------
  /** `mul` scales damage, `am` area, used by fusions (mini versions on anchors). */
  private fire(k: WKey, s: WStat, x: number, y: number, mul: number, am: number, mini: boolean, dirx: number, diry: number): void {
    const A = this.areaK() * am, n0 = this.B.length;
    if (k === 'orange') {
      const tg: Enemy[] = mini ? [this.nearestTo(x, y, 320)].filter(Boolean) as Enemy[] : this.nearest(s.n);
      for (const e of tg) { const a = Math.atan2(e.y - y, e.x - x); this.B.push({ k, x, y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, dmg: s.dmg * mul, r: s.area * A, l: 1.05, pr: s.pierce, hit: new Set(), age: 0, mini, area: 0 }); }
      if (tg.length && !mini) this.onSfx('shot');
    } else if (k === 'hammer') {
      const R = s.area * A;
      this.fx.push({ kind: 'ring', x, y, t: 0, l: 0.4, R });
      if (!mini) this.party?.show(0, x, y, R, 0);
      if (!mini) { this.shake = 0.25; this.onSfx('slam'); }
      for (const e of this.E) { const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy) || 1; if (d < R + e.r) this.hurt(e, s.dmg * mul, (dx / d) * 240, (dy / d) * 240); }
      // hammer as a carrier leaves shock-points on its rim for a moment
      if (!mini && this.F.some((f) => f.c === 'hammer')) for (let i = 0; i < 8; i++) { const a = i * 0.785 + this.t; this.hamA.push({ x: x + Math.cos(a) * R, y: y + Math.sin(a) * R, die: this.t + 1.8, cd: new Map() }); }
    } else if (k === 'tape') {
      const n = mini ? 1 : s.n, tg = mini ? null : this.nearestTo(x, y, 420), base = mini ? this.rnd() * Math.PI * 2 : tg ? Math.atan2(tg.y - y, tg.x - x) : Math.atan2(diry, dirx);
      for (let i = 0; i < n; i++) { const a = base + (i - (n - 1) / 2) * 0.5; this.B.push({ k, x, y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, dmg: s.dmg * mul, r: s.area * A, l: 2.6, pr: 999, hit: new Set(), age: 0, mini, area: 0 }); }
      if (!mini) this.onSfx('shot');
    } else if (k === 'aura') {
      const R = (mini ? s.area * 0.5 : s.area) * A;
      for (const e of this.E) if (Math.hypot(e.x - x, e.y - y) < R + e.r) this.hurt(e, s.dmg * mul);
    } else if (k === 'garland') {
      let from = { x, y }; const hit = new Set<Enemy>(); const n = mini ? Math.max(2, s.n - 3) : s.n;
      for (let i = 0; i < n; i++) {
        const e = this.nearestTo(from.x, from.y, s.area * A, hit);
        if (!e) break;
        hit.add(e);
        this.fx.push({ kind: 'zap', x: from.x, y: from.y, x2: e.x, y2: e.y, t: 0, l: 0.18 });
        if (!mini) this.party?.show(1, from.x, from.y, e.x, e.y);
        this.hurt(e, s.dmg * mul * (1 - i * 0.06));
        from = e;
      }
      if (hit.size && !mini) this.onSfx('zap');
    } else if (k === 'bubbles') {
      const n = mini ? 1 : s.n;
      for (let i = 0; i < n; i++) {
        const a = this.rnd() * Math.PI * 2;
        this.B.push({ k, x, y, vx: Math.cos(a) * s.speed, vy: Math.sin(a) * s.speed, dmg: s.dmg * mul, r: 11, l: 4, pr: 1, hit: new Set(), age: 0, mini, area: s.area * A * (mini ? 0.7 : 1), stick: null });
      }
      if (!mini) this.onSfx('bubble');
    }
    if (this.party) for (let i = n0; i < this.B.length; i++) this.party.shot(this.B[i]);
  }

  private anchors(c: WKey): { x: number; y: number; key: object }[] {
    if (c === 'orange' || c === 'tape' || c === 'bubbles') return this.B.filter((b) => b.k === c && !b.mini).map((b) => ({ x: b.x, y: b.y, key: b }));
    if (c === 'cats') return this.W.cats.pos.map((q, i) => ({ x: q.x, y: q.y, key: this.W.cats.pos[i] }));
    if (c === 'aura') {
      const R = this.st('aura').area * this.areaK();
      return [0, 1, 2, 3].map((i) => { const a = this.t * 1.4 + i * 1.571; return { x: this.p.x + Math.cos(a) * R, y: this.p.y + Math.sin(a) * R, key: this.W.aura.pos[i] ??= { x: 0, y: 0 } }; });
    }
    if (c === 'garland') return this.E.filter((e) => e.fl > 0.08).slice(0, 4).map((e) => ({ x: e.x, y: e.y, key: e }));
    if (c === 'hammer') return this.hamA.map((h) => ({ x: h.x, y: h.y, key: h }));
    return [];
  }
  /** Fusions: payload attack on each carrier anchor. Payload stats come from its own level; the carrier adds +12%/level. */
  private fuseStep(dt: number): void {
    this.hamA = this.hamA.filter((o) => this.t < o.die);
    this.F.forEach((f, fi) => {
      const ps = this.st(f.p), mul = 0.5 * (1 + this.W[f.c].lv * 0.12), key = 'f' + fi;
      const cd = (f.p === 'aura' ? 0.35 : f.p === 'cats' ? 0.35 : ps.cd * 1.25) * this.cdK();
      for (const an of this.anchors(f.c)) {
        let m = this.anchorCd.get(an.key);
        if (!m) this.anchorCd.set(an.key, (m = new Map()));
        if (f.p === 'cats') {
          // a little cat circling the anchor; orbit radius grows with the cats' own orbit
          const ca = this.t * 6 + fi, rr = 18 + ps.area * 0.12 * this.areaK(), cx = an.x + Math.cos(ca) * rr, cy = an.y + Math.sin(ca) * rr;
          this.fx.push({ kind: 'spark', x: cx, y: cy, t: 0, l: 0.05, c: '🐈' });
          if (this.tick(m, key, dt, cd)) for (const e of this.E) if (Math.abs(e.x - cx) < e.r + 12 && Math.abs(e.y - cy) < e.r + 12) this.hurt(e, ps.dmg * mul, (e.x - cx) * 0.6, (e.y - cy) * 0.6);
        } else if (this.tick(m, key, dt, cd)) {
          this.fire(f.p, ps, an.x, an.y, mul, 1, true, 1, 0);
          if (f.p === 'aura') this.fx.push({ kind: 'ring', x: an.x, y: an.y, t: 0, l: 0.25, R: ps.area * 0.5 * this.areaK(), c: '#ff6aa8' });
        }
      }
    });
  }

  // ---------- frame ----------
  step(dt: number, mx: number, my: number, vw: number): void {
    if (this.over) return;
    const p = this.p;
    this.t += dt;
    if (this.msgT > 0) this.msgT -= dt;
    if (this.t >= RUN_SECONDS && this.owner) { this.E.length = 0; this.over = 'win'; this.onSfx('win'); return; }
    if (this.down) { mx = my = 0; if (this.party!.near(p.x, p.y, 60)) { if ((this.rev += dt / 3) >= 1) this.revive(0.4); } else this.rev = Math.max(0, this.rev - dt / 3); }
    // movement
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const spd = 165 * (1 + this.P.speed * 0.1);
    p.x += mx * spd * dt; p.y += my * spd * dt;
    if (ml > 0.1) { p.fx = mx; p.fy = my; if (Math.abs(mx) > 0.1) p.face = mx > 0 ? 1 : -1; p.walk += dt * 10; this.stillT = 0; } else this.stillT += dt;
    if (this.party) this.party.leash(p);
    this.dashCD -= dt;
    if (this.dashT > 0) {
      this.dashT -= dt; p.x += this.dvx * dt; p.y += this.dvy * dt;
      for (const e of this.E) if (e.dh !== this.dashId && Math.hypot(e.x - p.x, e.y - p.y) < e.r + 22) { e.dh = this.dashId; this.hurt(e, 18 + this.P.dash * 10, this.dvx * 0.25, this.dvy * 0.25); }
    }
    if (this.P.trail) {
      this.trT -= dt;
      if (this.trT <= 0 && ml > 0.1) { this.trT = 0.09; this.trail.push({ x: p.x, y: p.y, t: 0, l: 1.1 + this.P.trail * 0.35 }); }
    }
    this.trail = this.trail.filter((q) => (q.t += dt) < q.l);
    this.trTick -= dt;
    if (this.trTick <= 0 && this.trail.length) {
      this.trTick = 0.3;
      const tr = (16 + this.P.trail * 2) * this.areaK();
      for (const e of this.E) for (let i = 0; i < this.trail.length; i += 2) { const q = this.trail[i]; if (Math.abs(e.x - q.x) < tr + e.r && Math.abs(e.y - q.y) < tr + e.r) { this.hurt(e, 3 + this.P.trail * 2.5); break; } }
    }
    p.inv = Math.max(0, p.inv - dt);
    if (this.P.regen && !this.down) p.hp = Math.min(this.maxHp(), p.hp + this.P.regen * 0.5 * dt);
    // heartbeat
    this.beatT -= dt;
    if (this.beatT <= 0) { this.beatT = Math.max(0.55, 0.95 - this.t / 700); this.onSfx('beat'); this.pulse = 1; }
    this.pulse = Math.max(0, this.pulse - dt * 2.5);
    // spawns
    const own = this.owner, crowd = this.party ? 1 + 0.6 * (this.party.n - 1) : 1;
    this.spawnT -= dt;
    if (own && this.spawnT <= 0 && this.E.length < (this.party ? 260 : 340)) { this.spawnT = 1 / (1.1 + this.t / 22) / crowd; this.spawn(this.pickType(), undefined, undefined, vw); if (this.t > 100 && this.rnd() < 0.3) this.spawn(this.pickType(), undefined, undefined, vw); }
    if (own && this.swarms.length && this.t >= this.swarms[0]) { this.swarms.shift(); for (let i = 0; i < 34; i++) this.spawn('fish', (i / 34) * Math.PI * 2, undefined, vw); this.tell('swarm'); }
    if (own && this.bosses.length && this.t >= this.bosses[0][0]) { const b = this.bosses.shift()![1]; this.spawn(b, undefined, undefined, vw); this.onSfx('boss'); this.tell('boss:' + b); }
    // weapons
    if (!this.down) for (const k of this.owned()) {
      const w = this.W[k], s = this.st(k);
      if (k === 'cats') {
        w.a += dt * (2.6 + s.speed);
        const R = s.area * this.areaK();
        w.pos = Array.from({ length: s.n }, (_, i) => { const a = w.a + (i * Math.PI * 2) / s.n; return { x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R }; });
        continue;
      }
      if (k === 'aura') { w.R = s.area * this.areaK(); }
      w.t -= dt;
      if (w.t > 0) continue;
      w.t = s.cd * this.cdK();
      this.fire(k, s, p.x, p.y, 1, 1, false, p.fx, p.fy);
    }
    // shots
    const bk = this.stillK();
    for (let i = this.B.length - 1; i >= 0; i--) {
      const b = this.B[i];
      b.l -= dt; b.age += dt;
      if (b.k === 'tape') {
        if (b.age > 0.55) { const dx = p.x - b.x, dy = p.y - b.y, dd = Math.hypot(dx, dy) || 1; b.vx += ((dx / dd) * 900 - b.vx) * dt * 3; b.vy += ((dy / dd) * 900 - b.vy) * dt * 3; if (dd < 20 && b.age > 0.8) { this.B.splice(i, 1); continue; } }
        else { b.vx *= 1 - dt * 1.6; b.vy *= 1 - dt * 1.6; }
        // re-hit the same enemy after a short while
        if (b.age % 0.35 < dt) b.hit.clear();
      }
      if (b.k === 'bubbles') {
        if (b.stick && b.stick.hp > 0) { b.x = b.stick.x; b.y = b.stick.y - b.stick.r * 0.3; }
        else { b.vx *= 1 - dt * 0.4; b.vy *= 1 - dt * 0.4; const e = this.nearestTo(b.x, b.y, 220); if (e) { b.vx += (e.x - b.x) * dt * 0.8; b.vy += (e.y - b.y) * dt * 0.8; } }
        const popNow = b.l <= 0 || (b.stick && b.age > 0.7);
        if (popNow) {
          this.fx.push({ kind: 'pop', x: b.x, y: b.y, t: 0, l: 0.35, R: b.area });
          for (const e of this.E) if (Math.hypot(e.x - b.x, e.y - b.y) < b.area + e.r) this.hurt(e, b.dmg, (e.x - b.x) * 0.8, (e.y - b.y) * 0.8);
          this.onSfx('pop');
          this.B.splice(i, 1);
          continue;
        }
      }
      b.x += b.vx * dt * bk; b.y += b.vy * dt * bk;
      if (b.l <= 0) { this.B.splice(i, 1); continue; }
      if (b.k === 'bubbles' && b.stick) continue;
      for (const e of this.E) {
        if (Math.abs(e.x - b.x) > e.r + b.r || Math.abs(e.y - b.y) > e.r + b.r || b.hit.has(e)) continue;
        if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) {
          if (b.k === 'bubbles') { b.stick = e; b.age = 0; break; }
          this.hurt(e, b.dmg, b.vx * 0.15, b.vy * 0.15);
          b.hit.add(e);
          if (--b.pr <= 0) { this.B.splice(i, 1); break; }
        }
      }
    }
    if (!this.down) this.fuseStep(dt);
    // enemy bullets
    for (let i = this.EB.length - 1; i >= 0; i--) {
      const b = this.EB[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.l -= dt;
      if (b.l <= 0) { this.EB.splice(i, 1); continue; }
      if (Math.hypot(b.x - p.x, b.y - p.y) < b.r + 11 && p.inv <= 0 && !this.down) { this.EB.splice(i, 1); this.damage(12); if (this.over) return; }
    }
    // enemies
    const cats = this.W.cats, cs = cats.lv && !this.down ? this.st('cats') : null, chill = Math.max(this.P.chill, this.party?.chill ?? 0);
    const grid = new Map<number, Enemy[]>();
    for (const e of this.E) { const k = (((e.x / 40) | 0) * 7919) ^ ((e.y / 40) | 0); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(e); }
    for (let i = this.E.length - 1; i >= 0; i--) {
      const e = this.E[i];
      if (e.hp <= 0) { if (own) this.kill(i); else { this.party!.gone(e); this.E.splice(i, 1); } continue; }
      const tg = this.party ? this.party.target(e.x, e.y) : p;
      const dx = tg.x - e.x, dy = tg.y - e.y, d = Math.hypot(dx, dy) || 1, dMe = tg === p ? d : Math.hypot(p.x - e.x, p.y - e.y);
      let s = e.sp * (1 - chill * 0.06);
      if (e.boss && own) s = this.bossAI(e, dt, s, dx / d, dy / d, vw);
      if (e.type === 'jelly') s *= 0.6 + 0.6 * Math.abs(Math.sin(this.t * 2 + e.ph));
      e.x += ((dx / d) * s + e.kx) * dt; e.y += ((dy / d) * s + e.ky) * dt;
      if (e.cx || e.cy) { const q = Math.min(1, dt * 7), ox = e.cx * q, oy = e.cy * q; e.x += ox; e.y += oy; e.cx -= ox; e.cy -= oy; }
      e.kx *= 1 - Math.min(1, dt * 6); e.ky *= 1 - Math.min(1, dt * 6); e.fl = Math.max(0, e.fl - dt);
      if (!e.boss) {
        const nb = grid.get((((e.x / 40) | 0) * 7919) ^ ((e.y / 40) | 0));
        if (nb) for (let j = 0; j < nb.length && j < 8; j++) { const o = nb[j]; if (o === e) continue; const sx = e.x - o.x, sy = e.y - o.y, sd = Math.hypot(sx, sy); if (sd > 0 && sd < e.r + o.r) { const pu = (e.r + o.r - sd) * 0.5; e.x += (sx / sd) * pu; e.y += (sy / sd) * pu; } }
      }
      // despawn only well past the spawn ring: on big screens (1440p+) the ring itself was beyond 1400, so every enemy vanished on spawn
      if (d > Math.max(1400, vw * 0.62 + 450) && !e.boss && own) { this.E.splice(i, 1); continue; }
      if (cs && this.tick(e.cd, 'cat', dt, 0, 0)) {
        for (const q of cats.pos) if (Math.hypot(q.x - e.x, q.y - e.y) < e.r + 16) { this.hurt(e, cs.dmg, (e.x - p.x) * 0.8, (e.y - p.y) * 0.8); e.cd.set('cat', cs.cd); break; }
      }
      if (this.P.thorns && !this.down && dMe < e.r + 16 && this.tick(e.cd, 'th', dt, 0.4, 0)) this.hurt(e, 6 + this.P.thorns * 6);
      if (dMe < e.r + 14 && p.inv <= 0 && !this.down) { this.damage(e.dmg); if (this.over) return; }
    }
    // xp gems
    const mag = 95 + this.P.magnet * 35;
    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i], gx = p.x - g.x, gy = p.y - g.y, gd = Math.hypot(gx, gy) || 1;
      if (gd < mag || g.m) { g.m = true; const gs = Math.max(260, gd * 5); g.x += (gx / gd) * gs * dt; g.y += (gy / gd) * gs * dt; }
      if (gd < 16) { this.gain(g.v * this.xpK() * (crowd > 1 ? 1.15 / crowd : 1)); this.gems.splice(i, 1); this.onSfx('gem'); }
      else if (gd > Math.max(1600, vw * 0.62 + 650)) this.gems.splice(i, 1);
    }
    this.fx = this.fx.filter((f) => (f.t += dt) < f.l);
    this.nums = this.nums.filter((n) => { n.t += dt; n.y -= dt * 40; return n.t < 0.6; });
    this.shake = Math.max(0, this.shake - dt);
  }
  /** XP in; once nothing is left to upgrade, levels just heal and give score (no more pauses). */
  private gain(v: number): void {
    this.xp += v;
    while (this.xp >= need(this.lv)) {
      this.xp -= need(this.lv);
      this.lv++;
      if (this.maxed() && !this.wantsWeapon()) { this.p.hp = Math.min(this.maxHp(), this.p.hp + 15); this.score += 100; this.say('maxed', 1.2); }
      else this.pend = Math.min(this.pend + 1, 3); // never stack more than 3 cards
    }
  }
  private damage(d: number): void {
    const p = this.p;
    p.hp -= d * this.armK(); p.inv = 0.5; this.shake = 0.2; this.onSfx('hurt');
    if (p.hp <= 0) {
      p.hp = 0; this.onSfx('die');
      if (this.party) { this.down = true; this.rev = 0; this.dashT = 0; this.say('down', 3); } else this.over = 'dead';
    }
  }
  revive(k: number): void {
    if (!this.down) return;
    this.down = false; this.rev = 0;
    this.p.hp = this.maxHp() * k; this.p.inv = 2;
    this.fx.push({ kind: 'ring', x: this.p.x, y: this.p.y, t: 0, l: 0.5, R: 90, c: '#7dff9a' });
    this.onSfx('lvl');
  }
  /** A message for the whole team. */
  private tell(m: string, t = 2.5): void { this.say(m, t); this.party?.tell(m, t); }
  private kill(i: number): void {
    const e = this.E[i];
    this.E.splice(i, 1);
    this.party?.killed(e);
    this.fallen(e, !e.by);
  }
  /** What a dead enemy leaves for me; `mine` = my hit finished it. */
  fallen(e: Enemy, mine: boolean): void {
    if (mine) this.kills++;
    if (e.boss) this.score += 1500; // a boss is everyone's work
    else if (mine) this.score += 10 + Math.floor(this.t / 30) * 2;
    if (mine && this.P.vamp && !this.down && Math.random() < 0.07 * this.P.vamp) this.p.hp = Math.min(this.maxHp(), this.p.hp + 3 + this.P.vamp);
    if (mine && this.P.boom) { const R = (40 + this.P.boom * 8) * this.areaK(); this.fx.push({ kind: 'ring', x: e.x, y: e.y, t: 0, l: 0.25, R, c: '#ffb04a' }); for (const o of this.E) if (o !== e && Math.hypot(o.x - e.x, o.y - e.y) < R + o.r) this.hurt(o, 6 + this.P.boom * 5); }
    // everyone gets their own copy of the gems; bosses drop a handful of gems (not a flood → no level-up storm)
    const n = e.boss ? 6 : 1;
    for (let k = 0; k < n; k++) this.gems.push({ x: e.x + (Math.random() - 0.5) * e.r, y: e.y + (Math.random() - 0.5) * e.r, v: e.xp / (e.boss ? 1 : 1), m: false });
    if (e.boss) { this.revive(0.4); this.p.hp = Math.min(this.maxHp(), this.p.hp + 40); this.fusePend++; this.EB.length = 0; this.say('bossDown:' + e.type, 2.8); }
    for (let k = 0; k < 5 && this.fx.length < 300; k++) this.fx.push({ kind: 'spark', x: e.x, y: e.y, t: 0, l: 0.3, c: e.boss ? '#ffd24a' : '#ff8aa0' });
    this.onSfx('kill');
  }
  private bossAI(e: Enemy, dt: number, s: number, ux: number, uy: number, vw: number): number {
    e.at += dt;
    if (e.type === 'crabK') {
      if (e.dash > 0) { e.dash -= dt; e.kx = e.dvx; e.ky = e.dvy; return 0; }
      if (e.at > 3.2) { e.at = 0; e.dash = 0.7; e.dvx = ux * 330; e.dvy = uy * 330; this.onSfx('slam'); this.shake = 0.15; }
      return e.at > 2.6 ? s * 0.2 : s;
    }
    if (e.type === 'ghast') {
      if (e.at > 2.6) {
        e.at = 0;
        const n = this.t > 200 ? 14 : 10;
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + this.t; this.EB.push({ x: e.x, y: e.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, r: 9, l: 4 }); }
        this.EB.push({ x: e.x, y: e.y, vx: ux * 230, vy: uy * 230, r: 11, l: 4 });
        this.party?.bullets(this.EB.slice(-n - 1));
        this.onSfx('shot');
      }
      return s;
    }
    if (e.type === 'angler') {
      if (e.at > 5.5) { e.at = 0; for (let j = 0; j < 8; j++) { const a = (j / 8) * Math.PI * 2; this.spawn('fish', a, 1, vw); const f = this.E[this.E.length - 1]; f.x = e.x + Math.cos(a) * 70; f.y = e.y + Math.sin(a) * 70; } this.tell('angler', 1.5); }
      return s * (1 + 0.5 * Math.max(0, Math.sin(this.t * 1.3)));
    }
    return s;
  }
  /** Final score (classic formula). */
  final(): number { return this.score + this.lv * 50 + Math.floor(this.t) * 3 + (this.over === 'win' ? 2000 + Math.round(Math.max(0, this.p.hp)) * 10 : 0); }
}
