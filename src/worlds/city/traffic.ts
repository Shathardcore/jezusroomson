/** Ambient traffic: cars follow right-hand lanes on the road grid and turn at intersections. */
import * as THREE from 'three';
import { makeCar, type CarMesh } from '@/game/props/car';
import { CELL } from './gen';

const COLORS = [0x2878bc, 0xb33d35, 0xc5a33b, 0x4b8d63, 0x777c88, 0x6d4a9c, 0xd1d5d8, 0x1d1f24];
const LANE = 2.3;
const MAX = 14;

interface TCar { m: CarMesh; x: number; z: number; h: number; vis: number; speed: number; v: number; stopT: number }

export class Traffic {
  cars: TCar[] = [];
  constructor(private root: THREE.Object3D) {}

  private spawn(px: number, pz: number): void {
    for (let tries = 0; tries < 20; tries++) {
      const alongX = Math.random() < 0.5;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const d = (30 + Math.random() * 70) * (Math.random() < 0.5 ? -1 : 1);
      const line = Math.round((alongX ? pz : px) / CELL + (Math.random() * 4 - 2) | 0) * CELL;
      const h = alongX ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : dir > 0 ? Math.PI : 0;
      const rx = Math.cos(h), rz = -Math.sin(h);
      const x = alongX ? px + d : line + rx * LANE;
      const z = alongX ? line + rz * LANE : pz + d;
      if (this.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 12)) continue;
      const m = makeCar(COLORS[(Math.random() * COLORS.length) | 0]);
      this.root.add(m.root);
      const speed = 7 + Math.random() * 5;
      this.cars.push({ m, x, z, h, vis: h, speed, v: speed, stopT: 0 });
      return;
    }
  }

  /** `obstacles`: points cars must not drive into (player, player's car). */
  update(dt: number, px: number, pz: number, obstacles: { x: number; z: number }[]): void {
    while (this.cars.length < MAX) this.spawn(px, pz);
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      if (Math.hypot(c.x - px, c.z - pz) > 130) {
        this.root.remove(c.m.root);
        this.cars.splice(i, 1);
        continue;
      }
      const fx = -Math.sin(c.h), fz = -Math.cos(c.h);
      // brake for anything ahead
      let target = c.stopT > 0 ? 0 : c.speed;
      c.stopT -= dt;
      const ahead = (ox: number, oz: number, range: number) => {
        const dx = ox - c.x, dz = oz - c.z;
        const fwd = dx * fx + dz * fz;
        const side = Math.abs(dx * -fz + dz * fx);
        return fwd > 0 && fwd < range && side < 2.2;
      };
      for (const o of obstacles) if (ahead(o.x, o.z, 9)) target = 0;
      for (const o of this.cars) if (o !== c && ahead(o.x, o.z, 8)) target = Math.min(target, 0);
      c.v += (target - c.v) * Math.min(1, dt * (target < c.v ? 4 : 1.2));
      const step = c.v * dt;
      // intersection: when crossing the centre of a cross street, maybe turn
      const alongX = Math.abs(fx) > 0.5;
      const pos = alongX ? c.x : c.z;
      const next = pos + (alongX ? fx : fz) * step;
      const crossed = Math.floor(pos / CELL) !== Math.floor(next / CELL);
      c.x += fx * step;
      c.z += fz * step;
      if (crossed && Math.random() < 0.45) {
        const turn = Math.random() < 0.5 ? 1 : -1;
        c.h += (turn * Math.PI) / 2;
        const nAlongX = !alongX;
        const nh = c.h;
        const rx = Math.cos(nh), rz = -Math.sin(nh);
        // snap onto the new lane
        if (nAlongX) c.z = Math.round(c.z / CELL) * CELL + rz * LANE;
        else c.x = Math.round(c.x / CELL) * CELL + rx * LANE;
      }
      let dh = c.h - c.vis;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      c.vis += dh * Math.min(1, dt * 5);
      c.m.root.position.set(c.x, 0, c.z);
      c.m.root.rotation.y = c.vis;
      for (const w of c.m.wheels) w.rotation.x -= step / 0.37;
      c.m.brake.emissiveIntensity = c.v < c.speed * 0.5 ? 4 : 1;
    }
  }
  /** Bump a traffic car (stops it for a moment). Returns the car hit, if any. */
  hit(x: number, z: number, r: number): TCar | null {
    for (const c of this.cars) if (Math.hypot(c.x - x, c.z - z) < r) { c.stopT = 2.5; c.v = 0; return c; }
    return null;
  }
  dispose(): void {
    for (const c of this.cars) this.root.remove(c.m.root);
    this.cars = [];
  }
}
