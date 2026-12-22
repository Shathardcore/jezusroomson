/**
 * People on the sidewalks: walkers stroll round the blocks and cross at the zebras (cars brake for them),
 * jump out of the way of a fast car, get bowled over if they don't, and shout at the driver.
 * Decorative and local to every client (not synced). They appear and vanish only out of the player's sight.
 */
import * as THREE from 'three';
import { Avatar } from '@/game/Avatar';
import { ACCS, BOTTOMS, HATS, TOPS, type Fit } from '@/game/outfits';
import { HAIRSTYLES } from '@/game/hair';
import { t } from '@/i18n';
import { CELL, cityHit, groundH } from './gen';

const SIDE = 5.8; // walking line: just inside the kerb, before any house (houses start 6 m in)
const MAX = 18;
const SKIN = [0xf2d2b6, 0xe3b48f, 0xc98d62, 0x9a6440, 0x6e4529, 0xf6dcc6];

interface Walker {
  a: Avatar;
  x: number; z: number; y: number;
  /** corner node: crossing (X, Z), side (sx, sz) */
  X: number; Z: number; sx: number; sz: number;
  /** target node */
  tX: number; tZ: number; tsx: number; tsz: number;
  spd: number; h: number;
  /** on the road (crossing it): cars brake for them */
  road: boolean;
  /** flung by a car: velocity, time on the ground afterwards */
  fly: { vx: number; vy: number; vz: number; spin: number } | null;
  down: number;
  dodge: number;
  wait: number;
  /** the corner I came from (never straight back), dodge direction */
  pX: number; pZ: number; psx: number; psz: number; dx: number; dz: number;
}
export interface CarLike { x: number; z: number; vx: number; vz: number; speed: number }

const pickOf = <T,>(a: readonly T[], r = Math.random()) => a[Math.floor(r * a.length) % a.length];
const hsl = (h: number, s: number, l: number) => new THREE.Color().setHSL(h, s, l).getHex();

function randomFit(): Fit {
  const top = pickOf(TOPS.filter((t) => t !== 'robe' && t !== 'apron'));
  const hat = Math.random() < 0.7 ? 'none' : pickOf(HATS.filter((h) => ['cap', 'beanie', 'cowboy', 'tophat'].includes(h)));
  const acc = Math.random() < 0.6 ? 'none' : pickOf(ACCS.filter((h) => ['glasses', 'shades', 'headphones', 'scarf'].includes(h)));
  return {
    top, topC: hsl(Math.random(), 0.25 + Math.random() * 0.45, 0.3 + Math.random() * 0.4),
    bottom: pickOf(BOTTOMS), bottomC: hsl(0.55 + Math.random() * 0.2, 0.1 + Math.random() * 0.4, 0.15 + Math.random() * 0.35),
    shoe: Math.random() < 0.7 ? 'sneakers' : 'boots', shoeC: hsl(Math.random(), 0.1, 0.15 + Math.random() * 0.7),
    hat, hatC: hsl(Math.random(), 0.4, 0.4),
    acc, accC: hsl(Math.random(), 0.3, 0.3),
    skin: pickOf(SKIN), hairC: hsl(0.05 + Math.random() * 0.08, 0.3 + Math.random() * 0.4, 0.08 + Math.random() * 0.45),
    trimC: 0, glow: false,
  } as Fit;
}

export class Pedestrians {
  readonly root = new THREE.Group();
  private list: Walker[] = [];
  private spawnT = 0;
  constructor(private seen: (x: number, z: number) => boolean, private sfx: (x: number, z: number) => void) {}
  private shout(w: Walker): void {
    w.a.say(pickOf(t('ci.ped.hey').split('|')), 2.5);
    this.sfx(w.x, w.z);
  }

  private nodePos(X: number, Z: number, sx: number, sz: number): [number, number] {
    return [X * CELL + sx * SIDE, Z * CELL + sz * SIDE];
  }
  /** Next corner: along the block edge (x or z) or across the road (x or z); never straight back. */
  private next(w: Walker): void {
    const opts: [number, number, number, number, boolean][] = [
      [w.X + w.sx, w.Z, -w.sx, w.sz, false], [w.X, w.Z + w.sz, w.sx, -w.sz, false],
      [w.X, w.Z, -w.sx, w.sz, true], [w.X, w.Z, w.sx, -w.sz, true],
    ];
    const ok = opts.filter(([X, Z, sx, sz]) => {
      if (X === w.pX && Z === w.pZ && sx === w.psx && sz === w.psz) return false;
      const [x, z] = this.nodePos(X, Z, sx, sz);
      return !cityHit(x, z, 0.3);
    });
    // a walk along the block is likelier than crossing
    const pool = ok.length ? ok : opts;
    const along = pool.filter((o) => !o[4]);
    const o = along.length && Math.random() < 0.65 ? pickOf(along) : pickOf(pool);
    w.tX = o[0]; w.tZ = o[1]; w.tsx = o[2]; w.tsz = o[3];
    w.road = o[4];
  }

  private spawn(px: number, pz: number): void {
    for (let tries = 0; tries < 12; tries++) {
      const X = Math.round(px / CELL) + ((Math.random() * 7) | 0) - 3, Z = Math.round(pz / CELL) + ((Math.random() * 7) | 0) - 3;
      const sx = Math.random() < 0.5 ? -1 : 1, sz = Math.random() < 0.5 ? -1 : 1;
      const [x, z] = this.nodePos(X, Z, sx, sz);
      const d = Math.hypot(x - px, z - pz);
      if (d < 25 || d > 100 || (d < 120 && this.seen(x, z)) || cityHit(x, z, 0.4)) continue;
      if (this.list.some((w) => Math.hypot(w.x - x, w.z - z) < 4)) continue;
      const look = { style: 'soft' as const, body: Math.random(), hair: pickOf(HAIRSTYLES.filter((h) => h !== 'none')) };
      const a = new Avatar(randomFit(), undefined, look);
      const w: Walker = { a, x, z, y: groundH(x, z), X, Z, sx, sz, tX: X, tZ: Z, tsx: sx, tsz: sz, spd: 1.2 + Math.random() * 0.6, h: 0, road: false, fly: null, down: 0, dodge: 0, wait: 0, pX: 1e9, pZ: 1e9, psx: 0, psz: 0, dx: 0, dz: 0 };
      this.next(w);
      a.root.position.set(x, w.y, z);
      this.root.add(a.root);
      this.list.push(w);
      return;
    }
  }

  /** People on the road right now (cars brake for them). */
  crossing(): { x: number; z: number }[] {
    return this.list.filter((w) => w.road && !w.fly && w.down <= 0).map((w) => ({ x: w.x, z: w.z }));
  }

  update(dt: number, px: number, pz: number, cars: CarLike[]): void {
    this.spawnT -= dt;
    if (this.list.length < MAX && this.spawnT <= 0) { this.spawnT = 0.4; this.spawn(px, pz); }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const w = this.list[i];
      const d = Math.hypot(w.x - px, w.z - pz);
      if (d > 160 || (d > 110 && !this.seen(w.x, w.z))) { this.root.remove(w.a.root); w.a.dispose(); this.list.splice(i, 1); continue; }
      if (d > 140) continue; // far: frozen (hidden by the fog)
      const a = w.a;
      if (w.fly) {
        // bowled over by a car
        const f = w.fly;
        f.vy -= 20 * dt;
        w.x += f.vx * dt; w.z += f.vz * dt; w.y += f.vy * dt;
        a.root.rotation.x += f.spin * dt;
        const g = groundH(w.x, w.z);
        if (w.y <= g) { w.y = g; w.fly = null; w.down = 2.2; a.root.rotation.x = -Math.PI / 2; }
        a.root.position.set(w.x, w.y, w.z);
        a.state.speed = 0; a.state.air = true;
        a.update(dt);
        continue;
      }
      if (w.down > 0) {
        w.down -= dt;
        if (w.down <= 0) { a.root.rotation.x = 0; a.emote('angry'); this.shout(w); w.wait = 1.6; }
        a.state.speed = 0; a.state.air = false;
        a.update(dt);
        continue;
      }
      // a fast car coming at me: jump aside, or get hit
      for (const c of cars) {
        const sp = Math.hypot(c.vx, c.vz);
        if (sp < 4) continue;
        const dx = w.x - c.x, dz = w.z - c.z, dd = Math.hypot(dx, dz);
        if (dd > 9) continue;
        const along = (dx * c.vx + dz * c.vz) / sp, side = (dx * c.vz - dz * c.vx) / sp;
        if (dd < 1.9 && along > -1.2) {
          w.fly = { vx: c.vx * 0.7 + (dx / (dd || 1)) * 3, vy: 3 + sp * 0.25, vz: c.vz * 0.7 + (dz / (dd || 1)) * 3, spin: 6 + Math.random() * 6 };
          this.shout(w);
          break;
        }
        if (along > 0 && along < sp * 0.9 && Math.abs(side) < 2.2 && w.dodge <= 0) {
          // leap sideways, away from the car's path
          const s = side >= 0 ? 1 : -1, nx = c.vz / sp * s, nz = -c.vx / sp * s;
          w.fly = null;
          w.dodge = 0.45;
          w.x += nx * 0.1; w.z += nz * 0.1;
          w.dx = nx; w.dz = nz;
          a.state.air = true;
        }
      }
      if (w.fly) continue;
      if (w.dodge > 0) {
        w.dodge -= dt;
        if (!cityHit(w.x + w.dx * 5 * dt, w.z + w.dz * 5 * dt, 0.3)) { w.x += w.dx * 5 * dt; w.z += w.dz * 5 * dt; }
        if (w.dodge <= 0) { a.state.air = false; a.emote(Math.random() < 0.5 ? 'angry' : 'shrug'); w.wait = 1.2; this.shout(w); }
      } else if (w.wait > 0) {
        w.wait -= dt;
        a.state.speed = 0;
      } else {
        const [tx, tz] = this.nodePos(w.tX, w.tZ, w.tsx, w.tsz);
        const dx = tx - w.x, dz = tz - w.z, dd = Math.hypot(dx, dz);
        // wait at the kerb while a car is close to the crossing
        if (w.road && dd > 9 && cars.some((c) => Math.hypot(c.x - w.x, c.z - w.z) < 12 && Math.hypot(c.vx, c.vz) > 2)) {
          a.state.speed = 0;
        } else if (dd < 0.2) {
          w.pX = w.X; w.pZ = w.Z; w.psx = w.sx; w.psz = w.sz;
          w.X = w.tX; w.Z = w.tZ; w.sx = w.tsx; w.sz = w.tsz;
          w.road = false;
          if (Math.random() < 0.08) { w.wait = 2 + Math.random() * 3; if (Math.random() < 0.4) a.emote(pickOf(['wave', 'shrug', 'laugh'] as const)); }
          this.next(w);
        } else {
          const st = Math.min(dd, w.spd * dt);
          w.x += (dx / dd) * st; w.z += (dz / dd) * st;
          const hw = Math.atan2(-dx, -dz);
          let dh = hw - w.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          w.h += dh * Math.min(1, dt * 8);
          a.state.speed = w.spd / 2.4;
        }
      }
      w.y += (groundH(w.x, w.z) - w.y) * Math.min(1, dt * 12);
      a.root.position.set(w.x, w.y, w.z);
      a.root.rotation.set(0, w.h, 0);
      a.update(dt);
    }
  }

  dispose(): void {
    for (const w of this.list) { this.root.remove(w.a.root); w.a.dispose(); }
    this.list.length = 0;
  }
}
