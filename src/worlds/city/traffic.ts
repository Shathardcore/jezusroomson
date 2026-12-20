/**
 * Every local vehicle in the city: AI traffic on right-hand lanes, cars parked at the kerb, the player's
 * car and wrecks. Handles car-to-car collisions (circle chains + impulses, so heavy vehicles shove light
 * ones), damage (smoke → fire → explosion) and theft (the AI driver is thrown out).
 * Traffic is simulated per client (not synced): it is ambience, other players only see each other's cars.
 */
import * as THREE from 'three';
import { CELL, cityHit } from './gen';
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
}

const pick = (): VKind => {
  const tot = VKINDS.reduce((a, k) => a + VDEFS[k].freq, 0);
  let r = Math.random() * tot;
  for (const k of VKINDS) if ((r -= VDEFS[k].freq) <= 0) return k;
  return 'sedan';
};

export class Fleet {
  cars: Car[] = [];
  mine: Car | null = null;
  constructor(private root: THREE.Object3D, private fx: CityFx, private hooks: FleetHooks) {}

  add(kind: VKind, color: number, x: number, z: number, h: number, role: Role, rim: Rim = 'steel'): Car {
    const v = new Vehicle(kind, color, buildVehicle(kind, color, rim));
    v.rim = rim;
    v.x = x; v.z = z; v.heading = h;
    v.place(0, false);
    this.root.add(v.mesh.root);
    const c: Car = { v, role, laneH: h, cruise: 0, cur: 0, stopT: 0, driver: role === 'ai', burn: 0, age: 0, smokeT: 0 };
    this.cars.push(c);
    return c;
  }
  remove(c: Car): void {
    this.root.remove(c.v.mesh.root);
    const i = this.cars.indexOf(c);
    if (i >= 0) this.cars.splice(i, 1);
    if (this.mine === c) this.mine = null;
  }

  private free(x: number, z: number, r: number): boolean {
    return !this.cars.some((c) => Math.hypot(c.v.x - x, c.v.z - z) < r);
  }
  private spawnAI(px: number, pz: number): void {
    for (let tries = 0; tries < 20; tries++) {
      const alongX = Math.random() < 0.5;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const d = (35 + Math.random() * 65) * (Math.random() < 0.5 ? -1 : 1);
      const line = Math.round((alongX ? pz : px) / CELL + ((Math.random() * 4 - 2) | 0)) * CELL;
      const h = alongX ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : dir > 0 ? Math.PI : 0;
      const rx = Math.cos(h), rz = -Math.sin(h);
      const x = alongX ? px + d : line + rx * LANE;
      const z = alongX ? line + rz * LANE : pz + d;
      if (!this.free(x, z, 14)) continue;
      const kind = pick();
      const c = this.add(kind, COLORS[(Math.random() * COLORS.length) | 0], x, z, h, 'ai');
      const def = VDEFS[kind];
      c.cruise = Math.min(def.max * 0.42, 7 + Math.random() * 5) * (kind === 'bus' ? 0.8 : 1);
      c.cur = c.cruise;
      c.v.speed = c.cur;
      return;
    }
  }
  private spawnParked(px: number, pz: number): void {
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
      if (!this.free(x, z, 9) || cityHit(x, z, 1.2)) continue;
      let kind = pick();
      if (kind === 'bus') kind = 'van';
      this.add(kind, COLORS[(Math.random() * COLORS.length) | 0], x, z, h, 'parked');
      return;
    }
  }

  /** `obstacles`: points AI cars brake for (the player on foot). `proxies`: other players' cars. */
  update(dt: number, px: number, pz: number, obstacles: { x: number; z: number }[], proxies: Proxy[]): void {
    const nAI = this.cars.filter((c) => c.role === 'ai').length;
    if (nAI < MAX_AI) this.spawnAI(px, pz);
    if (this.cars.filter((c) => c.role === 'parked').length < MAX_PARKED) this.spawnParked(px, pz);
    const blocked = (x: number, z: number) => cityHit(x, z, 0.1);
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i], v = c.v;
      c.age += dt;
      if (c !== this.mine && !c.keep && Math.hypot(v.x - px, v.z - pz) > 140) { this.remove(c); continue; }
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
    for (const o of obstacles) if (ahead(o.x, o.z, reach)) target = 0;
    for (const o of this.cars) if (o !== c && ahead(o.v.x, o.v.z, reach + o.v.def.len * 0.5)) target = Math.min(target, o.role === 'ai' ? Math.max(0, o.cur - 2) : 0);
    for (const o of proxies) if (ahead(o.x, o.z, reach + 2)) target = 0;
    c.cur += (target - c.cur) * Math.min(1, dt * (target < c.cur ? 4 : 1.1));
    const step = c.cur * dt;
    const alongX = Math.abs(fx) > 0.5;
    const pos = alongX ? v.x : v.z;
    const next = pos + (alongX ? fx : fz) * step;
    const crossed = Math.floor(pos / CELL) !== Math.floor(next / CELL);
    v.x += fx * step;
    v.z += fz * step;
    v.vx = fx * c.cur; v.vz = fz * c.cur;
    if (crossed && Math.random() < (v.kind === 'bus' ? 0.25 : 0.45)) {
      const turn = Math.random() < 0.5 ? 1 : -1;
      c.laneH += (turn * Math.PI) / 2;
      const rx = Math.cos(c.laneH), rz = -Math.sin(c.laneH);
      if (!alongX) v.z = Math.round(v.z / CELL) * CELL + rz * LANE;
      else v.x = Math.round(v.x / CELL) * CELL + rx * LANE;
    }
    let dh = c.laneH - v.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    v.heading += dh * Math.min(1, dt * 5);
    v.yawV = 0;
    v.steer = THREE.MathUtils.clamp(dh, -0.5, 0.5);
    v.place(dt, c.cur < c.cruise * 0.5);
  }

  private resumeOrPark(c: Car): void {
    const v = c.v;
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
            if (o === c) continue;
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
      // separate
      const sa = remoteId ? 1 : mb / (ma + mb), sb = 1 - sa;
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
      if (b) {
        b.vx -= nx * dvb; b.vz -= nz * dvb;
        b.yawV -= ((raz * nx - rax * nz) * dvb) / (b.def.len * b.def.len / 12 + 0.5) * 0.5;
      }
      const fa = (-Math.sin(a.heading) * -nx + -Math.cos(a.heading) * -nz) > 0.3;
      if (dva > 2.2) { a.stun = Math.max(a.stun, aKin ? 3 : 0.6); if (aKin) ca.stopT = 0; }
      else if (aKin) { ca.stopT = 1.5; ca.cur = 0; a.speed = 0; }
      if (b && cb) {
        if (dvb > 2.2) b.stun = Math.max(b.stun, bKin ? 3 : 0.6);
        else if (bKin) { cb.stopT = 1.5; cb.cur = 0; b.speed = 0; }
      }
      const hard = Math.max(dva, dvb);
      if (hard > 3) {
        this.fx.spark((a.x + bx.x) / 2, 0.6, (a.z + bx.z) / 2, Math.min(20, (hard * 2) | 0));
        if (ca === this.mine || cb === this.mine) { this.hooks.sfx('thud'); this.hooks.shake(Math.min(1, hard / 14)); }
      }
      this.damage(ca, Math.max(0, dva - 4) * 6, fa);
      if (cb) {
        const fb = (-Math.sin(b!.heading) * nx + -Math.cos(b!.heading) * nz) > 0.3;
        this.damage(cb, Math.max(0, dvb - 4) * 6, fb);
      }
      if (remoteId && ca === this.mine) this.hooks.bumpRemote(remoteId, -nx * dvb, -nz * dvb);
    };
    for (let i = 0; i < cs.length; i++) {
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
