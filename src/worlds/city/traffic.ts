/**
 * Every local vehicle in the city: AI traffic on right-hand lanes, cars parked at the kerb, the player's
 * car and wrecks. Handles car-to-car collisions (circle chains + impulses, so heavy vehicles shove light
 * ones), damage (smoke → fire → explosion) and theft (the AI driver is thrown out).
 * Multiplayer: one client (the traffic master, see netcars.ts) simulates every AI/parked/wrecked car and
 * broadcasts them; the others run the fleet as a `mirror`: cars follow the snapshots, and whatever my
 * own car does to them (bumps, bullets) goes to the master as an event.
 */
import * as THREE from 'three';
import { armOpen, CELL, cityHit, onClosedRoad } from './gen';
import { mouthsNear, type Mouth } from './blvd';
import type { CityFx } from './fx';
import { buildVehicle, circlesOf, COLORS, VDEFS, Vehicle, VKINDS, type VKind } from './vehicles';
import type { Rim } from '@/game/economy';

const LANE = 2.3;
const KERB = 3.9;
const MAX_AI = 12;
const MAX_PARKED = 7;

export type Role = 'ai' | 'parked' | 'mine' | 'wreck';
export interface Car {
  v: Vehicle;
  role: Role;
  /** lane heading for AI */
  laneH: number;
  cruise: number;
  cur: number;
  stopT: number;
  /** an NPC sits behind the wheel (thrown out on theft) */
  driver: boolean;
  burn: number;
  age: number;
  /** keep forever (race car, story car) */
  keep?: boolean;
  smokeT: number;
  /** network id given by the traffic master (0 = this client only) */
  nid: number;
  /** left by me on a mirror client: waiting for the master to adopt it under this tag */
  pend?: string;
  pendT?: number;
  /** player id of the owner of a bought car ('' = city car) */
  owner?: string;
  /** AI: seconds held up by someone in the way, honk cooldown, sideways offset from the lane while driving round them */
  wait?: number; honkT?: number; off?: number; offT?: number;
  /** AI: the turn planned at the next crossing (t: 0 straight, 1 left, -1 right) and the arc being driven */
  plan?: { X: number; Z: number; t: number; mouth?: Mouth };
  /** on a boulevard: the lane polyline, the next point, the turn out at its end (±1) */
  route?: { m: Mouth; i: number; out: number; inArc: boolean };
  /** boulevard mouths already passed by (not taken), so the choice is made once */
  seenMouth?: Mouth;
  arc?: { cx: number; cz: number; nx: number; nz: number; fx: number; fz: number; r: number; th: number; h1: number };
  /** mirror: latest snapshot (position, heading, velocity, receive time in s) */
  net?: { x: number; z: number; h: number; vx: number; vz: number; at: number; brake: boolean };
}
/** Another player's car, seen as an obstacle. */
export interface Proxy { id: string; x: number; z: number; h: number; kind: VKind; vx: number; vz: number }

export interface FleetHooks {
  sfx(n: 'thud' | 'boom' | 'glass' | 'hurt' | 'door'): void;
  /** My car hit another player's car: tell them (impulse in m/s on their car). */
  bumpRemote(id: string, ix: number, iz: number): void;
  /** Explosion at (x, z): push the player if close. */
  blast(x: number, z: number): void;
  /** Big hit on my car (camera shake strength 0..1). */
  shake(k: number): void;
  /** Mirror only: my car shoved a synced car (impulse m/s, damage) — the master applies it. */
  netHit?(c: Car, ix: number, iz: number, dmg: number, front: boolean): void;
  /** An AI driver honks at (x, z). */
  honk?(x: number, z: number): void;
  /** Can my camera see the point (x, z) (in the view, not hidden by fog)? Cars never pop in or out there. */
  seen?(x: number, z: number): boolean;
  /** Mirror only: damage to a synced car (bullets, blasts). */
  netDamage?(c: Car, amount: number, front: boolean | null): void;
}
/** A point traffic is spawned around (every player in the city, on the master). */
export interface Center { x: number; z: number }

const nearestIdx = (L: [number, number][], x: number, z: number): number => {
  let bi = 0, bd = 1e9;
  for (let i = 0; i < L.length; i++) { const d = (L[i][0] - x) ** 2 + (L[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
  return bi;
};
const pick = (): VKind => {
  const tot = VKINDS.reduce((a, k) => a + VDEFS[k].freq, 0);
  let r = Math.random() * tot;
  for (const k of VKINDS) if ((r -= VDEFS[k].freq) <= 0) return k;
  return 'sedan';
};

export class Fleet {
  cars: Car[] = [];
  mine: Car | null = null;
  /** follow the master's snapshots instead of simulating traffic */
  mirror = false;
  private nextNid = 1;
  constructor(private root: THREE.Object3D, private fx: CityFx, private hooks: FleetHooks) {}

  add(kind: VKind, color: number, x: number, z: number, h: number, role: Role, rim: Rim = 'steel'): Car {
    const v = new Vehicle(kind, color, buildVehicle(kind, color, rim));
    v.rim = rim;
    v.x = x; v.z = z; v.heading = h;
    v.hug(0);
    v.place(0, false);
    this.root.add(v.mesh.root);
    const c: Car = { v, role, laneH: h, cruise: 0, cur: 0, stopT: 0, driver: role === 'ai', burn: 0, age: 0, smokeT: 0, nid: 0 };
    this.cars.push(c);
    return c;
  }
  remove(c: Car): void {
    this.root.remove(c.v.mesh.root);
    const i = this.cars.indexOf(c);
    if (i >= 0) this.cars.splice(i, 1);
    if (this.mine === c) this.mine = null;
  }

  byNid(n: number): Car | null { return n ? this.cars.find((c) => c.nid === n) ?? null : null; }
  /** Master: give a car its network id. */
  assignNid(c: Car): number {
    if (!c.nid) c.nid = this.nextNid++;
    return c.nid;
  }
  /** Master after a hand-over: continue numbering after the ids already in use. */
  resumeNids(): void { this.nextNid = Math.max(this.nextNid, ...this.cars.map((c) => c.nid + 1)); }

  /** In my view and near enough to be seen through the fog: nothing may appear or vanish there. */
  private inSight(x: number, z: number, px: number, pz: number): boolean {
    return Math.hypot(x - px, z - pz) < 125 && (this.hooks.seen?.(x, z) ?? false);
  }
  private free(x: number, z: number, r: number): boolean {
    return !this.cars.some((c) => Math.hypot(c.v.x - x, c.v.z - z) < r);
  }
  private spawnAI(px: number, pz: number, centers: Center[]): void {
    for (let tries = 0; tries < 20; tries++) {
      const alongX = Math.random() < 0.5;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const d = (55 + Math.random() * 75) * (Math.random() < 0.5 ? -1 : 1);
      const line = Math.round((alongX ? pz : px) / CELL + ((Math.random() * 4 - 2) | 0)) * CELL;
      const h = alongX ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : dir > 0 ? Math.PI : 0;
      const rx = Math.cos(h), rz = -Math.sin(h);
      const x = alongX ? px + d : line + rx * LANE;
      const z = alongX ? line + rz * LANE : pz + d;
      if (!this.free(x, z, 14) || onClosedRoad(x, z) || centers.some((q) => Math.hypot(q.x - x, q.z - z) < 50) || this.inSight(x, z, px, pz)) continue;
      const kind = pick();
      const c = this.add(kind, COLORS[(Math.random() * COLORS.length) | 0], x, z, h, 'ai');
      const def = VDEFS[kind];
      c.cruise = Math.min(def.max * 0.42, 7 + Math.random() * 5) * (kind === 'bus' ? 0.8 : 1);
      c.cur = c.cruise;
      c.v.speed = c.cur;
      return;
    }
  }
  private spawnParked(px: number, pz: number, centers: Center[]): void {
    for (let tries = 0; tries < 20; tries++) {
      const alongX = Math.random() < 0.5;
      const side = Math.random() < 0.5 ? -1 : 1;
      const d = (30 + Math.random() * 60) * (Math.random() < 0.5 ? -1 : 1);
      const line = Math.round((alongX ? pz : px) / CELL + ((Math.random() * 4 - 2) | 0)) * CELL;
      let along = (alongX ? px : pz) + d;
      const m = ((along % CELL) + CELL) % CELL;
      if (m < 9 || m > 21) along += 15 - m;
      const x = alongX ? along : line + side * KERB, z = alongX ? line + side * KERB : along;
      const h = alongX ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? 0 : Math.PI;
      if (!this.free(x, z, 9) || cityHit(x, z, 1.2) || onClosedRoad(x, z) || centers.some((q) => Math.hypot(q.x - x, q.z - z) < 25) || this.inSight(x, z, px, pz)) continue;
      let kind = pick();
      if (kind === 'bus') kind = 'van';
      this.add(kind, COLORS[(Math.random() * COLORS.length) | 0], x, z, h, 'parked');
      return;
    }
  }

  /**
   * `obstacles`: points AI cars brake for (players on foot). `proxies`: other players' cars.
   * `centers`: every player in the city (traffic lives around all of them; [me] offline).
   */
  update(dt: number, px: number, pz: number, obstacles: { x: number; z: number }[], proxies: Proxy[], centers: Center[] = [{ x: px, z: pz }]): void {
    if (this.mirror) { this.follow(dt, proxies); return; }
    const n = Math.max(1, centers.length);
    const nAI = this.cars.filter((c) => c.role === 'ai').length;
    const at = centers[(Math.random() * n) | 0] ?? { x: px, z: pz };
    if (nAI < Math.min(28, MAX_AI + 8 * (n - 1))) this.spawnAI(at.x, at.z, centers);
    if (this.cars.filter((c) => c.role === 'parked').length < Math.min(16, MAX_PARKED + 4 * (n - 1))) this.spawnParked(at.x, at.z, centers);
    const blocked = (x: number, z: number) => cityHit(x, z, 0.1);
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i], v = c.v;
      c.age += dt;
      if (c !== this.mine && !c.keep && !centers.some((q) => Math.hypot(v.x - q.x, v.z - q.z) < 150) && (!this.inSight(v.x, v.z, px, pz) || !centers.some((q) => Math.hypot(v.x - q.x, v.z - q.z) < 220))) { this.remove(c); continue; }
      if (c.role === 'ai' && v.stun <= 0) this.driveAI(c, dt, obstacles, proxies);
      else if (c !== this.mine) {
        v.coast(dt, blocked);
        // a knocked AI car that ends up back in its lane drives on
        if (c.role === 'ai' && v.stun <= 0) this.resumeOrPark(c);
      }
      this.burnStep(c, dt);
    }
    this.collide(proxies);
  }

  /** Mirror step: synced cars glide to the master's last snapshot (extrapolated by their speed). */
  private follow(dt: number, proxies: Proxy[]): void {
    const now = performance.now() / 1000;
    const k = Math.min(1, dt * 9);
    for (const c of this.cars) {
      c.age += dt;
      const v = c.v, q = c.net;
      if (c === this.mine || !q) { if (c !== this.mine) v.coast(dt, (x, z) => cityHit(x, z, 0.1)); this.burnStep(c, dt); continue; }
      const age = Math.min(0.5, now - q.at);
      const tx = q.x + q.vx * age, tz = q.z + q.vz * age;
      if (Math.hypot(tx - v.x, tz - v.z) > 8) { v.x = tx; v.z = tz; v.heading = q.h; }
      v.x += (tx - v.x) * k;
      v.z += (tz - v.z) * k;
      let dh = q.h - v.heading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      v.heading += dh * k;
      v.vx = q.vx; v.vz = q.vz;
      v.steer = THREE.MathUtils.clamp(dh * 3, -0.5, 0.5);
      v.hug(dt);
      v.place(dt, q.brake);
      this.burnStep(c, dt);
    }
    this.collide(proxies);
  }

  private driveAI(c: Car, dt: number, obstacles: { x: number; z: number }[], proxies: Proxy[]): void {
    const v = c.v;
    const fx = -Math.sin(c.laneH), fz = -Math.cos(c.laneH);
    let target = c.stopT > 0 ? 0 : c.cruise;
    c.stopT -= dt;
    const reach = 7 + v.def.len * 0.5 + c.cur * 0.4;
    const ahead = (ox: number, oz: number, range: number, wide = 2.2) => {
      const dx = ox - v.x, dz = oz - v.z;
      const fwd = dx * fx + dz * fz;
      return fwd > 0 && fwd < range && Math.abs(dx * -fz + dz * fx) < wide;
    };
    // people (players on foot, my car, friends' cars) in the way: brake, honk, then drive round them
    let person = false;
    for (const o of obstacles) if (ahead(o.x, o.z, reach)) { target = 0; person = true; }
    for (const o of this.cars) if (o !== c && ahead(o.v.x, o.v.z, reach + o.v.def.len * 0.5)) {
      target = Math.min(target, o.role === 'ai' ? Math.max(0, o.cur - 2) : 0);
      if (o === this.mine) person = true;
    }
    for (const o of proxies) if (ahead(o.x, o.z, reach + 2)) { target = 0; person = true; }
    c.wait = person ? (c.wait ?? 0) + dt : Math.max(0, (c.wait ?? 0) - dt * 2);
    c.honkT = (c.honkT ?? 0) - dt;
    if (person && c.wait > 0.7 && c.honkT <= 0) { c.honkT = 1.6 + Math.random() * 1.5; this.hooks.honk?.(v.x, v.z); }
    if (c.wait > 3 && !(c.offT && c.offT > 0)) c.offT = 5; // give up waiting: pull out into the other lane
    if (c.offT && c.offT > 0) { c.offT -= dt; if (target === 0 && (c.off ?? 0) < -3.5) target = c.cruise * 0.6; }
    // slow down for a planned turn (and through the bend)
    if (c.arc || (c.plan && c.plan.t !== 0)) target = Math.min(target, c.arc ? 6.5 : 7.5);
    if (c.route) target = Math.min(target, 9);
    c.cur += (target - c.cur) * Math.min(1, dt * (target < c.cur ? 4 : 1.1));
    const step = c.cur * dt;
    if (c.arc) {
      // driving the bend: a quarter circle tangent to both lanes
      const a = c.arc;
      a.th = Math.min(Math.PI / 2, a.th + step / a.r);
      const co = Math.cos(a.th), si = Math.sin(a.th);
      v.x = a.cx - a.nx * co * a.r + a.fx * si * a.r;
      v.z = a.cz - a.nz * co * a.r + a.fz * si * a.r;
      const tx = a.nx * si + a.fx * co, tz = a.nz * si + a.fz * co;
      v.heading = Math.atan2(-tx, -tz);
      v.vx = tx * c.cur; v.vz = tz * c.cur;
      v.steer = a.h1 > c.laneH ? 0.45 : -0.45;
      if (a.th >= Math.PI / 2) {
        c.laneH = a.h1; v.heading = a.h1; c.arc = undefined; c.plan = undefined;
        if (c.route?.inArc) { c.route.inArc = false; c.route.i = nearestIdx(c.route.m.lane, v.x, v.z); }
      }
      v.yawV = 0;
      v.hug(dt);
      v.place(dt, false);
      return;
    }
    if (c.route && !c.route.inArc) {
      // along the boulevard's lane polyline
      const r = c.route, L = r.m.lane;
      let left = step;
      while (left > 0 && r.i < L.length - 1) {
        const [tx, tz] = L[r.i + 1], dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz);
        if (d <= left) { v.x = tx; v.z = tz; left -= d; r.i++; }
        else { v.x += (dx / d) * left; v.z += (dz / d) * left; left = 0; }
      }
      const j = Math.min(L.length - 1, r.i + 2), k = Math.max(0, r.i - 1);
      const hw = Math.atan2(-(L[j][0] - L[k][0]), -(L[j][1] - L[k][1]));
      let dh = hw - v.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      v.heading += dh * Math.min(1, dt * 8);
      c.laneH = v.heading;
      v.vx = -Math.sin(v.heading) * c.cur; v.vz = -Math.cos(v.heading) * c.cur;
      v.steer = THREE.MathUtils.clamp(dh * 3, -0.5, 0.5);
      // the end: square up to the axis and swing out into the cross road on an arc (its mouth = a virtual crossing)
      const ax = -Math.sin(r.m.hd), az = -Math.cos(r.m.hd);
      const sEnd = (r.m.ex - v.x) * ax + (r.m.ez - v.z) * az;
      const R = r.out < 0 ? 5.5 : 7.5, entry = r.out < 0 ? LANE + R : R - LANE;
      if (sEnd <= entry || r.i >= L.length - 1) {
        c.laneH = r.m.hd;
        c.route = undefined;
        this.startArc(c, r.m.ex, r.m.ez, r.out, entry);
      }
      v.yawV = 0;
      v.hug(dt);
      v.place(dt, false);
      return;
    }
    const alongX = Math.abs(fx) > 0.5;
    const pos = alongX ? v.x : v.z;
    const next = pos + (alongX ? fx : fz) * step;
    const crossed = Math.floor(pos / CELL) !== Math.floor(next / CELL);
    v.x += fx * step;
    v.z += fz * step;
    // sideways: towards the other lane while overtaking someone, then back
    const want = c.offT && c.offT > 0 ? -2 * LANE : 0, off0 = c.off ?? 0;
    const off1 = off0 + THREE.MathUtils.clamp(want - off0, -dt * 2.6, dt * 2.6);
    if (off1 !== off0) {
      const rx0 = Math.cos(c.laneH), rz0 = -Math.sin(c.laneH);
      v.x += rx0 * (off1 - off0); v.z += rz0 * (off1 - off0);
      c.off = off1;
      if (Math.abs(off1 - off0) > 1e-4) target = Math.max(target, 0);
    }
    v.vx = fx * c.cur; v.vz = fz * c.cur;
    // the next crossing ahead: plan the turn early (brake before it), then swing through it on an arc
    const X = alongX ? Math.round((v.x + fx * 15) / CELL) : Math.round(v.x / CELL);
    const Z = alongX ? Math.round(v.z / CELL) : Math.round((v.z + fz * 15) / CELL);
    const cX = X * CELL, cZ = Z * CELL;
    const sAhead = (cX - v.x) * fx + (cZ - v.z) * fz;
    const open = (t: number) => { const h = c.laneH + (t * Math.PI) / 2; return armOpen(X, Z, Math.round(-Math.sin(h)), Math.round(-Math.cos(h))); };
    if (sAhead > 0 && sAhead < 26 && !c.plan?.mouth && (!c.plan || c.plan.X !== X || c.plan.Z !== Z)) {
      const turns = [1, -1].filter(open);
      let t = 0;
      if (!open(0) || (turns.length && Math.random() < (v.kind === 'bus' ? 0.25 : 0.45))) t = turns.length ? turns[(Math.random() * turns.length) | 0] : 2;
      if (c.offT && c.offT > 0 && open(0)) t = 0; // overtaking: keep straight
      c.plan = { X, Z, t };
    }
    // a boulevard opening off this road ahead (on my side): sometimes take it
    if (!c.plan?.mouth && (!c.plan || c.plan.t === 0 || sAhead > 20)) {
      const rx = Math.cos(c.laneH), rz = -Math.sin(c.laneH);
      for (const m of mouthsNear(v.x, v.z, LANE)) {
        if (m === c.seenMouth) continue;
        const sM = (m.x - v.x) * fx + (m.z - v.z) * fz, lat = (m.x - v.x) * rx + (m.z - v.z) * rz;
        if (sM < 9 || sM > 24 || Math.abs(lat + LANE) > 1.2) continue;
        let d = m.hd - c.laneH; d = Math.atan2(Math.sin(d), Math.cos(d));
        const t = Math.round(d / (Math.PI / 2));
        c.seenMouth = m;
        if ((t === 1 || t === -1) && Math.random() < 0.4 && !(c.offT && c.offT > 0)) c.plan = { X: NaN, Z: NaN, t, mouth: m };
        break;
      }
    }
    if (c.plan?.mouth) {
      const m = c.plan.mouth, t = c.plan.t, R = t < 0 ? 5.5 : 7.5, entry = t < 0 ? LANE + R : R - LANE;
      const sM = (m.x - v.x) * fx + (m.z - v.z) * fz;
      if (sM <= entry) {
        c.route = { m, i: 0, out: Math.random() < 0.5 ? 1 : -1, inArc: true };
        this.startArc(c, m.x, m.z, t, entry);
        c.plan = undefined;
      }
    }
    let turn = 0;
    if (c.plan && (c.plan.t === 1 || c.plan.t === -1) && c.plan.X === X && c.plan.Z === Z) {
      const t = c.plan.t, R = t < 0 ? 5.5 : 7.5;
      const entry = t < 0 ? LANE + R : R - LANE; // distance of the arc start before the crossing's middle
      if (sAhead < entry - 1.5 && open(0)) c.plan.t = 0; // too late for the bend (just spawned): go on straight
      else if (sAhead <= entry) this.startArc(c, cX, cZ, t, entry);
    } else if (crossed && c.plan && c.plan.t === 2) turn = 2;
    if (crossed && c.plan && c.plan.t === 0) c.plan = undefined;
    if (turn) {
      c.off = 0; c.offT = 0; c.plan = undefined;
      c.laneH += (turn * Math.PI) / 2;
      const rx = Math.cos(c.laneH), rz = -Math.sin(c.laneH);
      if (!alongX !== (turn === 2)) v.z = Math.round(v.z / CELL) * CELL + rz * LANE;
      else v.x = Math.round(v.x / CELL) * CELL + rx * LANE;
    }
    let dh = c.laneH - v.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    v.heading += dh * Math.min(1, dt * 5);
    v.yawV = 0;
    v.steer = THREE.MathUtils.clamp(dh, -0.5, 0.5);
    v.hug(dt);
    v.place(dt, c.cur < c.cruise * 0.5);
  }

  /** Swing through the corner at (cX, cZ) (a crossing, or a boulevard mouth) on a quarter circle, t = 1 left / -1 right. */
  private startArc(c: Car, cX: number, cZ: number, t: number, entry: number): void {
    const v = c.v, R = t < 0 ? 5.5 : 7.5;
    const fx = -Math.sin(c.laneH), fz = -Math.cos(c.laneH), rx = Math.cos(c.laneH), rz = -Math.sin(c.laneH);
    const nx = t < 0 ? rx : -rx, nz = t < 0 ? rz : -rz; // towards the inside of the bend
    // the car's lane line, the entry point on it, and the arc's centre
    const lx = cX + rx * LANE, lz = cZ + rz * LANE;
    const ex = lx - fx * entry, ez = lz - fz * entry;
    c.off = 0; c.offT = 0;
    c.arc = { cx: ex + nx * R, cz: ez + nz * R, nx, nz, fx, fz, r: R, th: 0, h1: c.laneH + (t * Math.PI) / 2 };
    // ease onto the entry point (a few cm on a crossing; up to a metre coming off a boulevard)
    v.x = ex; v.z = ez;
  }

  private resumeOrPark(c: Car): void {
    const v = c.v;
    // knocked off a bend or a boulevard: the driver gives up there (hazard lights, stealable)
    if (c.arc || c.route) { c.arc = undefined; c.route = undefined; c.plan = undefined; c.role = 'parked'; return; }
    c.plan = undefined;
    const alongX = Math.abs(Math.sin(c.laneH)) > 0.5;
    const rx = Math.cos(c.laneH), rz = -Math.sin(c.laneH);
    const want = alongX ? Math.round(v.z / CELL) * CELL + rz * LANE : Math.round(v.x / CELL) * CELL + rx * LANE;
    const off = Math.abs((alongX ? v.z : v.x) - want);
    let dh = c.laneH - v.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    if (off < 1.6 && Math.abs(dh) < 0.5 && v.hp > v.def.hp * 0.3) {
      if (alongX) v.z = want; else v.x = want;
      c.cur = 0;
      c.stopT = 1;
    } else c.role = 'parked'; // the driver gave up: stays in the car with hazard lights (stealable)
  }

  private burnStep(c: Car, dt: number): void {
    const v = c.v;
    const k = v.hp / v.def.hp;
    if (k > 0.5 && !v.wrecked) return;
    c.smokeT -= dt;
    const s = Math.sin(v.heading), co = Math.cos(v.heading);
    const hx = v.x - s * (v.def.len / 2 - 0.7), hz = v.z - co * (v.def.len / 2 - 0.7);
    if (c.smokeT <= 0) {
      c.smokeT = v.wrecked ? 0.08 : k < 0.25 ? 0.1 : 0.22;
      this.fx.puff(hx, 1.1, hz, v.wrecked || k < 0.25 ? 0.85 : 0.2, v.wrecked ? 1.4 : 1);
      if (v.wrecked ? c.burn < 6 : k < 0.2) this.fx.flame(hx, 1, hz, v.wrecked ? 1.4 : 0.8);
    }
    if (v.wrecked) {
      if (c.burn >= 0) {
        c.burn += dt;
        if (c.burn > 4.5) {
          c.burn = -1;
          this.fx.boom(v.x, v.z);
          this.hooks.sfx('boom');
          this.hooks.blast(v.x, v.z);
          for (const o of this.cars) {
            if (o === c || (this.mirror && o !== this.mine)) continue;
            const dx = o.v.x - v.x, dz = o.v.z - v.z, d = Math.hypot(dx, dz);
            if (d < 9) {
              const k2 = ((9 - d) / 9) * 9 / o.v.mass;
              o.v.vx += (dx / (d || 1)) * k2; o.v.vz += (dz / (d || 1)) * k2;
              o.v.yawV += (Math.random() - 0.5) * 2;
              o.v.stun = 2;
              this.damage(o, (9 - d) * 6, null);
            }
          }
        }
      }
      c.role = c.role === 'mine' ? 'mine' : 'wreck';
      if (c.age > 60 && c !== this.mine) c.keep = false;
    }
  }

  /** Apply damage (handles crumple + wreck). */
  damage(c: Car, amount: number, front: boolean | null): void {
    if (this.mirror && c !== this.mine && c.nid) { if (amount > 0) this.hooks.netDamage?.(c, amount, front); return; }
    if (c.v.damage(amount * (c === this.mine ? 0.55 : 1), front)) {
      c.burn = 0;
      c.age = 0;
      if (c.role === 'ai') c.role = 'wreck';
      this.hooks.sfx('thud');
    }
  }

  private collide(proxies: Proxy[]): void {
    const cs = this.cars;
    const tmpA: [number, number][] = [], tmpB: [number, number][] = [];
    const centers = (v: { x: number; z: number; heading: number; circles: [number, number][] }, out: [number, number][]) => {
      out.length = 0;
      const s = Math.sin(v.heading), c = Math.cos(v.heading);
      for (const [o] of v.circles) out.push([v.x + s * o, v.z + c * o]);
      return out;
    };
    const solve = (a: Vehicle, b: Vehicle | null, bx: { x: number; z: number; heading: number; circles: [number, number][]; vx: number; vz: number; mass: number }, ca: Car, cb: Car | null, remoteId?: string) => {
      const reach = (a.def.len + (b ? b.def.len : 9)) / 2 + 0.5;
      if (Math.abs(a.x - bx.x) > reach || Math.abs(a.z - bx.z) > reach) return;
      const A = centers(a, tmpA), B = centers(bx, tmpB);
      let best = 0, nx = 0, nz = 0, ia = 0;
      for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
        const dx = A[i][0] - B[j][0], dz = A[i][1] - B[j][1];
        const d = Math.hypot(dx, dz), pen = a.circles[i][1] + bx.circles[j][1] - d;
        if (pen > best) { best = pen; nx = dx / (d || 1); nz = dz / (d || 1); ia = i; }
      }
      if (best <= 0) return;
      const ma = a.mass, mb = bx.mass;
      const aKin = ca.role === 'ai' && a.stun <= 0, bKin = !!cb && cb.role === 'ai' && b!.stun <= 0;
      // a synced car on a mirror client is moved by the master: push only my car, report the hit
      const netB = !!cb && this.mirror && cb !== this.mine && !!cb.nid;
      // separate
      const sa = remoteId || netB ? 1 : mb / (ma + mb), sb = 1 - sa;
      a.x += nx * best * sa; a.z += nz * best * sa;
      if (b) { b.x -= nx * best * sb; b.z -= nz * best * sb; }
      // impulse
      const vn = (a.vx - bx.vx) * nx + (a.vz - bx.vz) * nz;
      if (vn >= 0) return;
      const j = (-(1 + 0.25) * vn) / (1 / ma + 1 / mb);
      const dva = j / ma, dvb = j / mb;
      a.vx += nx * dva; a.vz += nz * dva;
      const ra = a.circles[ia][0];
      const sA = Math.sin(a.heading), cA = Math.cos(a.heading);
      const rax = sA * ra, raz = cA * ra;
      a.yawV += ((raz * nx - rax * nz) * dva) / (a.def.len * a.def.len / 12 + 0.5);
      if (b && !netB) {
        b.vx -= nx * dvb; b.vz -= nz * dvb;
        b.yawV -= ((raz * nx - rax * nz) * dvb) / (b.def.len * b.def.len / 12 + 0.5) * 0.5;
      }
      const fa = (-Math.sin(a.heading) * -nx + -Math.cos(a.heading) * -nz) > 0.3;
      if (dva > 2.2) { a.stun = Math.max(a.stun, aKin ? 3 : 0.6); if (aKin) ca.stopT = 0; }
      else if (aKin) { ca.stopT = 1.5; ca.cur = 0; a.speed = 0; }
      if (netB) {
        const fb = (-Math.sin(b!.heading) * nx + -Math.cos(b!.heading) * nz) > 0.3;
        this.hooks.netHit?.(cb!, -nx * dvb, -nz * dvb, Math.max(0, dvb - 4) * 6, fb);
      } else if (b && cb) {
        if (dvb > 2.2) b.stun = Math.max(b.stun, bKin ? 3 : 0.6);
        else if (bKin) { cb.stopT = 1.5; cb.cur = 0; b.speed = 0; }
      }
      const hard = Math.max(dva, dvb);
      if (hard > 3) {
        this.fx.spark((a.x + bx.x) / 2, 0.6, (a.z + bx.z) / 2, Math.min(20, (hard * 2) | 0));
        if (ca === this.mine || cb === this.mine) { this.hooks.sfx('thud'); this.hooks.shake(Math.min(1, hard / 14)); }
      }
      this.damage(ca, Math.max(0, dva - 4) * 6, fa);
      if (cb && !netB) {
        const fb = (-Math.sin(b!.heading) * nx + -Math.cos(b!.heading) * nz) > 0.3;
        this.damage(cb, Math.max(0, dvb - 4) * 6, fb);
      }
      if (remoteId && ca === this.mine) this.hooks.bumpRemote(remoteId, -nx * dvb, -nz * dvb);
    };
    if (this.mirror) {
      const m = this.mine;
      if (m) for (const o of cs) if (o !== m) solve(m.v, o.v, o.v, m, o);
    } else for (let i = 0; i < cs.length; i++) {
      const a = cs[i];
      for (let j = i + 1; j < cs.length; j++) solve(a.v, cs[j].v, cs[j].v, a, cs[j]);
    }
    if (this.mine) for (const p of proxies) {
      const def = VDEFS[p.kind];
      solve(this.mine.v, null, { x: p.x, z: p.z, heading: p.h, circles: circlesOf(def), vx: p.vx, vz: p.vz, mass: def.mass }, this.mine, null, p.id);
    }
  }

  /** Closest car to (x, z) within r (edge distance), optionally filtered. */
  nearest(x: number, z: number, r: number, ok: (c: Car) => boolean = () => true): Car | null {
    let best: Car | null = null, bd = r;
    for (const c of this.cars) {
      if (!ok(c)) continue;
      const d = this.edgeDist(c.v, x, z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  /** Distance from a point to the car's body outline (0 inside). */
  edgeDist(v: Vehicle, x: number, z: number): number {
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    const dx = x - v.x, dz = z - v.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const ex = Math.max(0, Math.abs(lx) - v.def.wid / 2), ez = Math.max(0, Math.abs(lz) - v.def.len / 2);
    return Math.hypot(ex, ez);
  }

  dispose(): void {
    for (const c of [...this.cars]) this.remove(c);
  }
}
