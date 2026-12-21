/**
 * City vehicles: seven kinds (sedan, hatch, taxi, sport, van, pickup, bus), each with its own size,
 * weight, handling and seats. `Vehicle` is a small rigid body on the XZ plane (world velocity + yaw
 * rate), so cars can drift, push each other, spin out and take damage. Faces -Z, origin on the ground.
 *
 * Seats: 0 = driver, then passengers (others sit there only by walking up and pressing the seat key),
 * and one `pet` seat per vehicle (pets come with the shops in the economy block).
 */
import * as THREE from 'three';
import { box, mat } from '@/engine/build';
import type { Rim } from '@/game/economy';

export type VKind = 'sedan' | 'hatch' | 'taxi' | 'sport' | 'van' | 'pickup' | 'bus';
export const VKINDS: VKind[] = ['sedan', 'hatch', 'taxi', 'sport', 'van', 'pickup', 'bus'];

export interface Seat { x: number; y: number; z: number; pet?: boolean }

export interface VDef {
  len: number; wid: number;
  /** relative weight (sedan = 1.3) */
  mass: number;
  /** top speed m/s, acceleration m/s², braking m/s² */
  max: number; acc: number; brake: number;
  /** wheelbase (turning), max steer angle, lateral grip (1/s) */
  wb: number; steer: number; grip: number;
  hp: number;
  seats: Seat[];
  /** traffic spawn weight */
  freq: number;
  /** camera distance behind */
  cam: number;
}

const S = (x: number, y: number, z: number, pet = false): Seat => ({ x, y, z, pet });
export const VDEFS: Record<VKind, VDef> = {
  sedan: { len: 4.2, wid: 1.84, mass: 1.3, max: 27, acc: 11, brake: 22, wb: 2.6, steer: 0.6, grip: 9, hp: 100, freq: 4, cam: 8.5,
    seats: [S(-0.4, 0.17, 0.1), S(0.4, 0.17, 0.1), S(-0.42, 0.22, 1.0), S(0.42, 0.22, 1.0), S(0, 0.7, 1.05, true)] },
  hatch: { len: 3.2, wid: 1.7, mass: 1.0, max: 24, acc: 12, brake: 22, wb: 2.0, steer: 0.62, grip: 10, hp: 80, freq: 3, cam: 7.5,
    seats: [S(-0.38, 0.15, -0.05), S(0.38, 0.15, -0.05), S(0, 0.66, 0.85, true)] },
  taxi: { len: 4.2, wid: 1.84, mass: 1.3, max: 26, acc: 11, brake: 22, wb: 2.6, steer: 0.6, grip: 9, hp: 100, freq: 2, cam: 8.5,
    seats: [S(-0.4, 0.17, 0.1), S(0.4, 0.17, 0.1), S(-0.42, 0.22, 1.0), S(0.42, 0.22, 1.0), S(0, 0.7, 1.05, true)] },
  sport: { len: 4.3, wid: 1.9, mass: 1.2, max: 36, acc: 16, brake: 26, wb: 2.7, steer: 0.55, grip: 11, hp: 90, freq: 0.6, cam: 8,
    seats: [S(-0.4, 0.1, 0.25), S(0.4, 0.1, 0.25), S(0, 0.5, 1.15, true)] },
  van: { len: 4.6, wid: 1.96, mass: 2.0, max: 22, acc: 8, brake: 18, wb: 2.9, steer: 0.58, grip: 8, hp: 140, freq: 1.5, cam: 9.5,
    seats: [S(-0.45, 0.5, -1.05), S(0.45, 0.5, -1.05), S(-0.5, 0.5, 0.3), S(0.5, 0.5, 0.3), S(-0.5, 0.5, 1.3), S(0.5, 0.5, 1.3), S(0, 0.75, 1.6, true)] },
  pickup: { len: 4.6, wid: 1.9, mass: 1.8, max: 25, acc: 10, brake: 20, wb: 2.9, steer: 0.58, grip: 8.5, hp: 130, freq: 1.5, cam: 9,
    seats: [S(-0.42, 0.36, -0.45), S(0.42, 0.36, -0.45), S(-0.5, 0.82, 1.2), S(0.5, 0.82, 1.2), S(0, 0.95, 1.9, true)] },
  bus: { len: 8.8, wid: 2.4, mass: 5, max: 18, acc: 5.5, brake: 14, wb: 5.4, steer: 0.62, grip: 7, hp: 260, freq: 0.8, cam: 13,
    seats: [S(-0.7, 0.95, -3.35), S(-0.6, 0.95, -1.6), S(0.6, 0.95, -1.6), S(-0.6, 0.95, -0.2), S(0.6, 0.95, -0.2), S(-0.6, 0.95, 1.2), S(0.6, 0.95, 1.2), S(-0.6, 0.95, 2.6), S(0.6, 0.95, 2.6), S(0, 1.1, 3.5, true)] },
};

export const COLORS = [0x2878bc, 0xb33d35, 0xc5a33b, 0x4b8d63, 0x777c88, 0x6d4a9c, 0xd1d5d8, 0x1d1f24, 0xd86a2a, 0x2a9a9a];

export interface VMesh {
  root: THREE.Group;
  /** tilts with acceleration and cornering */
  body: THREE.Group;
  wheels: THREE.Mesh[];
  front: THREE.Group[];
  brake: THREE.MeshStandardMaterial;
  paint: THREE.Material;
  glass: THREE.Mesh[];
  /** end parts that crumple on hard hits: [front, back] */
  ends: [THREE.Object3D[], THREE.Object3D[]];
  /** wheel radius */
  wr: number;
}

const glassM = new THREE.MeshPhysicalMaterial({ color: 0x223040, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.42 });
const darkGlass = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.15, metalness: 0.4 });
const headM = mat(0xfff2c0, { emissive: 0xffe8b0, emissiveIntensity: 3 }, false);
const trimM = mat(0x15181f, { roughness: 0.6 });
const seatM = mat(0x2a2a30, { roughness: 0.9 });
const tireM = mat(0x15171b, { roughness: 0.95 });
const rimM = mat(0xb8bcc8, { metalness: 0.9, roughness: 0.3 });
export const charM = mat(0x1a1614, { roughness: 1, metalness: 0.2 });

/** Paint is shared per colour (cached), so 20 cars of 10 colours cost 10 materials. */
const paintOf = (c: number) => {
  // light paints (white, silver, yellow) blew out under the sun + bloom: keep them satin, not mirror
  const l = new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l;
  return l > 0.55
    ? mat(c, { roughness: 0.5, metalness: 0.12, physical: true, clearcoat: 0.35, clearcoatRoughness: 0.35 } as never)
    : mat(c, { roughness: 0.28, metalness: 0.5, physical: true, clearcoat: 1, clearcoatRoughness: 0.12 } as never);
};

/** Rim materials (tuning garage). */
const RIM_M: Record<Rim, THREE.Material> = {
  steel: mat(0xb8bcc8, { metalness: 0.9, roughness: 0.3 }),
  chrome: mat(0xf2f4ff, { metalness: 1, roughness: 0.06 }),
  black: mat(0x18181e, { metalness: 0.7, roughness: 0.35 }),
  gold: mat(0xffc24a, { metalness: 1, roughness: 0.18 }),
  neon: mat(0x3af0ff, { metalness: 0.3, roughness: 0.3, emissive: 0x3af0ff, emissiveIntensity: 2.2 }),
};
export function buildVehicle(kind: VKind, color: number, rim: Rim = 'steel'): VMesh {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const d = VDEFS[kind];
  const paint = paintOf(kind === 'taxi' ? 0xf2c230 : color);
  const brake = mat(0xff2020, { emissive: 0xff1010, emissiveIntensity: 1 }, false);
  const P = { parent: body };
  const glass: THREE.Mesh[] = [];
  const front: THREE.Object3D[] = [], back: THREE.Object3D[] = [];
  const L = d.len, W = d.wid;
  const lights = (y: number, hw: number) => {
    for (const s of [-1, 1]) {
      front.push(box(0.4, 0.14, 0.06, headM, { ...P, x: s * hw, y, z: -L / 2 - 0.01, shadow: false }, 0.03));
      back.push(box(0.4, 0.12, 0.06, brake, { ...P, x: s * hw, y: y + 0.02, z: L / 2 + 0.01, shadow: false }, 0.03));
    }
  };
  const bumpers = (y: number) => {
    front.push(box(W + 0.04, 0.18, 0.2, trimM, { ...P, y, z: -L / 2 + 0.05 }, 0.05));
    back.push(box(W + 0.04, 0.18, 0.2, trimM, { ...P, y, z: L / 2 - 0.05 }, 0.05));
  };
  const cabin = (w: number, h: number, l: number, y: number, z: number, roofPaint = true) => {
    glass.push(box(w, h, l, glassM, { ...P, y, z, shadow: false }, 0.06));
    if (roofPaint) box(w + 0.06, 0.07, l - 0.2, paint, { ...P, y: y + h / 2 + 0.02, z }, 0.03);
    for (const s of [-1, 1]) for (const pz of [z - l / 2 + 0.28, z + l / 2 - 0.08]) box(0.07, h, 0.07, paint, { ...P, x: s * (w / 2 - 0.02), y, z: pz });
  };
  let wr = 0.37, wz: number[] = [-1.3, 1.35], wx = W / 2 - 0.02;
  switch (kind) {
    case 'sedan':
    case 'taxi':
      box(W, 0.55, L - 0.1, paint, { ...P, y: 0.62 }, 0.18);
      cabin(1.5, 0.62, 2.0, 1.2, 0.25);
      box(1.5, 0.35, 0.6, seatM, { ...P, y: 0.95, z: 0.85 }, 0.08);
      bumpers(0.45); lights(0.72, 0.6);
      if (kind === 'taxi') {
        box(1.86, 0.1, 3.0, trimM, { ...P, y: 0.72 });
        box(0.55, 0.2, 0.26, mat(0xffffff, { emissive: 0xfff0c0, emissiveIntensity: 1.2 }), { ...P, y: 1.66, z: 0.25 }, 0.05);
      }
      break;
    case 'hatch':
      box(W, 0.55, L - 0.1, paint, { ...P, y: 0.6 }, 0.18);
      cabin(1.42, 0.64, 1.7, 1.2, 0.25);
      bumpers(0.42); lights(0.68, 0.56);
      wr = 0.33; wz = [-1.0, 1.0];
      break;
    case 'sport':
      box(W, 0.42, L - 0.1, paint, { ...P, y: 0.48 }, 0.16);
      box(W - 0.1, 0.12, 1.3, paint, { ...P, y: 0.74, z: -1.3 }, 0.05);
      // open top (a convertible: big cartoon heads fit, and it reads as the fun car)
      glass.push(box(1.5, 0.36, 0.06, glassM, { ...P, y: 0.9, z: -0.42, rx: 0.5, shadow: false }, 0.03));
      box(1.56, 0.06, 0.08, paint, { ...P, y: 1.07, z: -0.33 });
      box(1.5, 0.3, 0.12, seatM, { ...P, y: 0.82, z: 0.75 }, 0.05);
      for (const s of [-1, 1]) box(0.1, 0.4, 0.1, trimM, { ...P, x: s * 0.62, y: 0.92, z: 0.85 });
      box(1.34, 0.1, 0.1, trimM, { ...P, y: 1.12, z: 0.85 });
      box(1.7, 0.06, 0.34, trimM, { ...P, y: 1.02, z: 1.95 });
      for (const s of [-1, 1]) box(0.06, 0.28, 0.12, trimM, { ...P, x: s * 0.7, y: 0.86, z: 1.95 });
      for (const s of [-1, 1]) box(0.05, 0.04, L - 0.8, mat(0xffffff, { roughness: 0.4 }), { ...P, x: s * 0.25, y: 0.7, z: 0 });
      bumpers(0.36); lights(0.56, 0.62);
      wr = 0.36; wz = [-1.35, 1.4];
      break;
    case 'van':
      box(W, 1.6, L - 0.1, paint, { ...P, y: 1.15 }, 0.14);
      glass.push(box(1.76, 0.6, 0.06, darkGlass, { ...P, y: 1.55, z: -L / 2 + 0.03, shadow: false }));
      for (const s of [-1, 1]) glass.push(box(0.06, 0.5, 0.95, darkGlass, { ...P, x: s * (W / 2 + 0.01), y: 1.55, z: -1.5, shadow: false }));
      box(W + 0.02, 0.12, L - 0.08, mat(0xe9e6df, { roughness: 0.6 }), { ...P, y: 0.8 });
      bumpers(0.45); lights(0.7, 0.66);
      wr = 0.38; wz = [-1.45, 1.45];
      break;
    case 'pickup':
      box(W, 0.6, L - 0.1, paint, { ...P, y: 0.7 }, 0.14);
      box(1.7, 0.84, 1.5, paint, { ...P, y: 1.41, z: -0.5 }, 0.1);
      glass.push(box(1.5, 0.56, 0.06, darkGlass, { ...P, y: 1.45, z: -1.26, shadow: false }));
      for (const s of [-1, 1]) {
        glass.push(box(0.06, 0.5, 0.9, darkGlass, { ...P, x: s * 0.86, y: 1.47, z: -0.5, shadow: false }));
        box(0.08, 0.34, 1.9, paint, { ...P, x: s * 0.9, y: 1.15, z: 1.25 });
      }
      box(W, 0.34, 0.08, paint, { ...P, y: 1.15, z: L / 2 - 0.08 });
      box(1.72, 0.05, 1.9, mat(0x2a2a2e, { roughness: 0.9 }), { ...P, y: 1.0, z: 1.25 });
      bumpers(0.45); lights(0.74, 0.62);
      wr = 0.41; wz = [-1.4, 1.4];
      break;
    case 'bus': {
      box(W, 2.4, L - 0.1, paint, { ...P, y: 1.62 }, 0.16);
      glass.push(box(W + 0.03, 0.8, L - 1.4, darkGlass, { ...P, y: 2.1, z: 0.35, shadow: false }));
      glass.push(box(2.1, 1.1, 0.06, darkGlass, { ...P, y: 1.95, z: -L / 2 + 0.03, shadow: false }));
      box(W + 0.03, 0.15, L - 0.08, mat(0xf1efe6, { roughness: 0.6 }), { ...P, y: 1.1 });
      box(1.6, 0.3, 0.06, mat(0x101010, { emissive: 0xffa020, emissiveIntensity: 1.5 }), { ...P, y: 2.65, z: -L / 2 - 0.01 });
      bumpers(0.5); lights(0.8, 0.86);
      wr = 0.5; wz = [-2.9, 2.7]; wx = W / 2 - 0.08;
      break;
    }
  }
  const [wheelGeo, hubGeo] = wheelGeos(wr);
  const wheels: THREE.Mesh[] = [];
  const fr: THREE.Group[] = [];
  for (const z of wz) for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(s * wx, wr, z);
    root.add(g);
    const w = new THREE.Mesh(wheelGeo, tireM);
    w.castShadow = true;
    w.add(new THREE.Mesh(hubGeo, RIM_M[rim] ?? rimM));
    g.add(w);
    wheels.push(w);
    if (z < 0) fr.push(g);
  }
  // shadows only from the two biggest parts: a car is ~15 meshes and the shadow pass doubles draw calls
  const parts: [THREE.Mesh, number][] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = false;
    m.geometry.computeBoundingBox();
    const sz = m.geometry.boundingBox!.getSize(new THREE.Vector3());
    parts.push([m, sz.x * sz.y * sz.z * m.scale.x * m.scale.y * m.scale.z]);
  });
  parts.sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([m]) => (m.castShadow = true));
  return { root, body, wheels, front: fr, brake, paint, glass, ends: [front, back], wr };
}
const wheelCache = new Map<number, [THREE.BufferGeometry, THREE.BufferGeometry]>();
function wheelGeos(r: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  let g = wheelCache.get(r);
  if (!g) wheelCache.set(r, (g = [new THREE.CylinderGeometry(r, r, 0.28, 18).rotateZ(Math.PI / 2), new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.3, 10).rotateZ(Math.PI / 2)]));
  return g;
}

/** Collision circles along the length: [offset along -Z axis, radius]. */
export function circlesOf(def: VDef): [number, number][] {
  const r = def.wid / 2;
  const n = Math.max(2, Math.round(def.len / def.wid));
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([-(def.len / 2 - r) + ((def.len - 2 * r) * i) / (n - 1), r]);
  return out;
}

/** Arcade rigid body. Heading 0 = facing -Z. Velocity is in world space so it can slide and be pushed. */
export class Vehicle {
  /** Height of the ground under the wheels (ramps, bridges, hills): set by the city (vehicles stay flat without it). */
  static ground: ((x: number, z: number, y: number) => number) | null = null;
  x = 0; z = 0; heading = 0;
  /** wheel height above the street, vertical speed, airborne (jumps off ramps) */
  y = 0; vy = 0; air = false;
  /** last landing speed (m/s down) for the bump sound / damage, cleared by the reader */
  landed = 0;
  private slope = 0;
  vx = 0; vz = 0; yawV = 0;
  steer = 0;
  nitro = 0;
  hp: number;
  /** seconds of being knocked around (traffic AI lets physics run) */
  stun = 0;
  wrecked = false;
  /** visual body tilt */
  private pitchV = 0; private rollV = 0;
  readonly def: VDef;
  readonly circles: [number, number][];
  /** last frame's sideways slip (m/s), for tyre sound */
  slip = 0;
  /** remote/AI bookkeeping */
  tag = '';
  /** engine sound / power multiplier (tuning: engine level) */
  power = 1;
  /** lateral grip multiplier (tuning: handling level) */
  gripK = 1;
  rim: Rim = 'steel';
  /** this is one of my bought cars (tuning applies, it never despawns) */
  own = false;

  /** 0..1: how much the car is sliding sideways on purpose (handbrake drift), recovers after release */
  drift = 0;
  private ends0: [THREE.Vector3, THREE.Euler][] = [];

  constructor(readonly kind: VKind, readonly color: number, readonly mesh: VMesh) {
    this.def = VDEFS[kind];
    this.hp = this.def.hp;
    this.circles = circlesOf(this.def);
    for (const o of [...mesh.ends[0], ...mesh.ends[1]]) this.ends0.push([o.position.clone(), o.rotation.clone()]);
  }

  /** Repair station: full health, crumpled ends straightened (a burnt wreck stays a wreck). */
  repair(): boolean {
    if (this.wrecked || this.hp >= this.def.hp) return false;
    this.hp = this.def.hp;
    [...this.mesh.ends[0], ...this.mesh.ends[1]].forEach((o, i) => { o.position.copy(this.ends0[i][0]); o.rotation.copy(this.ends0[i][1]); });
    return true;
  }

  get mass(): number { return this.def.mass; }
  /** forward speed (m/s, signed) */
  get speed(): number { return -Math.sin(this.heading) * this.vx - Math.cos(this.heading) * this.vz; }
  set speed(v: number) {
    this.vx = -Math.sin(this.heading) * v;
    this.vz = -Math.cos(this.heading) * v;
  }

  /** Driven step. throttle -1..1, steer -1..1 (positive = left). Returns impact speed into walls (0 if none). */
  drive(dt: number, throttle: number, steerIn: number, handbrake: boolean, blocked: (x: number, z: number, y: number) => boolean): number {
    const d = this.def;
    // in the air the wheels do nothing: keep the momentum, a little steering for style
    if (this.air) { throttle = 0; handbrake = false; steerIn *= 0.3; }
    const dmg = this.wrecked ? 0 : this.hp < d.hp * 0.25 ? 0.55 : 1;
    if (this.wrecked) { throttle = 0; handbrake = true; }
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const fx = -s, fz = -c, rx = c, rz = -s;
    let f = this.vx * fx + this.vz * fz;
    let l = this.vx * rx + this.vz * rz;
    if (this.air) {
      this.steer += (steerIn * d.steer - this.steer) * Math.min(1, dt * 7);
      this.yawV *= Math.exp(-dt * 1.5);
      this.nitro = Math.max(0, this.nitro - dt);
      this.slip = 0;
      return this.integrate(dt, blocked, false);
    }
    const top = (d.max * this.power + (this.nitro > 0 ? 11 : 0)) * dmg;
    if (throttle > 0) f += (f < -0.5 ? d.brake : d.acc * this.power * (this.nitro > 0 ? 1.6 : 1) * Math.max(0, 1 - Math.max(0, f) / top)) * throttle * dt;
    else if (throttle < 0) f += (f > 0.5 ? -d.brake : -d.acc * 0.6 * (f > -9 ? 1 : 0)) * -throttle * dt;
    else f -= Math.sign(f) * Math.min(Math.abs(f), 2.4 * dt);
    // handbrake: a drift, not a stop. With throttle held the car keeps most of its speed while sliding.
    const sliding = handbrake && Math.abs(f) > 6;
    this.drift = sliding ? Math.min(1, this.drift + dt * 4) : Math.max(0, this.drift - dt * (throttle > 0 ? 1.1 : 2.2));
    if (handbrake) f -= Math.sign(f) * Math.min(Math.abs(f), (throttle > 0 ? 2.2 : 7) * dt);
    if (f > top) f += (top - f) * Math.min(1, dt * 2);
    // steering: less lock at speed so the car stays controllable
    const lock = d.steer / (1 + Math.max(0, Math.abs(f) - 8) * 0.035);
    this.steer += (steerIn * lock - this.steer) * Math.min(1, dt * 7);
    const grip = THREE.MathUtils.lerp(d.grip * this.gripK, 1.5, this.drift) * (this.stun > 0 ? 0.35 : 1);
    l *= Math.exp(-dt * grip);
    // part of the lost sideways speed turns into forward speed while drifting (you exit the corner fast)
    if (this.drift > 0 && throttle > 0) f += Math.min(Math.abs(l) * 0.8 * dt, 3 * dt) * Math.sign(f || 1);
    this.slip = Math.abs(l);
    const want = (f / d.wb) * Math.tan(this.steer) * (1 + this.drift * 0.7) * (0.85 + this.gripK * 0.15);
    this.yawV += (want - this.yawV) * Math.min(1, dt * (this.stun > 0 ? 1.5 : 9));
    this.vx = fx * f + rx * l;
    this.vz = fz * f + rz * l;
    this.nitro = Math.max(0, this.nitro - dt);
    this.stun = Math.max(0, this.stun - dt);
    const ax = (f - this.lastF) / Math.max(dt, 1e-3);
    this.lastF = f;
    this.pitchV += (THREE.MathUtils.clamp(ax * 0.004, -0.05, 0.05) - this.pitchV) * Math.min(1, dt * 5);
    this.rollV += (THREE.MathUtils.clamp(-this.yawV * f * 0.006 - l * 0.012, -0.09, 0.09) - this.rollV) * Math.min(1, dt * 6);
    return this.integrate(dt, blocked, throttle < 0 || handbrake);
  }
  private lastF = 0;

  /** Free slide (stunned/parked/AI-knocked cars): friction only. */
  coast(dt: number, blocked: (x: number, z: number, y: number) => boolean): number {
    const k = this.air ? 1 : Math.exp(-dt * (this.stun > 0 ? 1.6 : 4));
    this.vx *= k; this.vz *= k;
    this.yawV *= Math.exp(-dt * 2.5);
    this.stun = Math.max(0, this.stun - dt);
    this.pitchV *= 0.9; this.rollV *= 0.9;
    this.slip = 0;
    return this.integrate(dt, blocked, true);
  }

  /** Move with wall probes; returns the impact speed lost against walls. */
  private integrate(dt: number, blocked: (x: number, z: number, y: number) => boolean, braking: boolean): number {
    const n = Math.max(1, Math.ceil((Math.hypot(this.vx, this.vz) * dt) / 0.45));
    const h = dt / n;
    let impact = 0;
    const hl = this.def.len / 2 - 0.1, hw = this.def.wid / 2 - 0.08;
    for (let i = 0; i < n; i++) {
      this.heading += this.yawV * h;
      const s = Math.sin(this.heading), c = Math.cos(this.heading);
      const hit = (px: number, pz: number) => {
        for (const [ox, oz] of [[-hw, -hl], [hw, -hl], [-hw, hl], [hw, hl], [-hw, 0], [hw, 0]]) if (blocked(px + ox * c + oz * s, pz - ox * s + oz * c, this.y)) return true;
        return false;
      };
      const nx = this.x + this.vx * h, nz = this.z + this.vz * h;
      if (!hit(nx, nz)) { this.x = nx; this.z = nz; continue; }
      if (!hit(nx, this.z)) { impact = Math.max(impact, Math.abs(this.vz)); this.x = nx; this.vz *= -0.25; }
      else if (!hit(this.x, nz)) { impact = Math.max(impact, Math.abs(this.vx)); this.z = nz; this.vx *= -0.25; }
      else {
        impact = Math.max(impact, Math.hypot(this.vx, this.vz));
        this.vx *= -0.25; this.vz *= -0.25;
        this.heading -= this.yawV * h;
        if (hit(this.x, this.z)) { this.x -= Math.sin(this.heading) * 0.05; } // unstuck nudge
      }
      this.yawV *= 0.6;
    }
    this.vertical(dt);
    this.place(dt, braking);
    return impact;
  }

  /** Follow the ground (ramps, decks, hills), fly off crests, land. */
  private vertical(dt: number): void {
    const gf = Vehicle.ground;
    if (!gf) return;
    const s = Math.sin(this.heading), c = Math.cos(this.heading), hl = this.def.len * 0.4;
    const g = gf(this.x, this.z, this.y);
    if (this.air) {
      this.vy -= 24 * dt;
      this.y += this.vy * dt;
      if (this.y <= g) {
        this.landed = Math.max(0, -this.vy);
        this.y = g; this.vy = 0; this.air = false;
      }
    } else if (g < this.y - 0.3 && this.vy > -1) {
      // the ground fell away under a moving car: airborne with the speed it had going up
      this.air = true;
    } else {
      const nv = (g - this.y) / Math.max(dt, 1e-3);
      this.vy = THREE.MathUtils.clamp(nv, -12, 16);
      this.y = g;
    }
    // body pitch from the ground under the front and rear axles (in the air: nose follows the flight)
    const want = this.air
      ? THREE.MathUtils.clamp(Math.atan2(this.vy, Math.max(4, Math.abs(this.speed))) * 0.8, -0.5, 0.5)
      : Math.atan2(gf(this.x - s * hl, this.z - c * hl, this.y + 0.6) - gf(this.x + s * hl, this.z + c * hl, this.y + 0.6), hl * 2);
    this.slope += (want - this.slope) * Math.min(1, dt * (this.air ? 3 : 12));
  }

  /** Update the mesh (also used by AI traffic that moves the car itself). */
  place(dt: number, braking: boolean): void {
    const m = this.mesh;
    m.root.position.set(this.x, this.y, this.z);
    m.root.rotation.set(this.slope, this.heading, 0, 'YXZ');
    m.body.rotation.set(this.pitchV, 0, this.rollV);
    const f = this.speed;
    for (const w of m.wheels) w.rotation.x -= (f * dt) / m.wr;
    for (const g of m.front) g.rotation.y = this.steer;
    m.brake.emissiveIntensity = braking && Math.abs(f) > 0.5 ? 4 : 1;
  }

  /** Seat position in world space. */
  seatWorld(i: number, out = new THREE.Vector3()): THREE.Vector3 {
    const st = this.def.seats[Math.min(i, this.def.seats.length - 1)];
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.x + st.x * c + st.z * s, st.y + this.y, this.z - st.x * s + st.z * c);
  }
  /** Index of the pet seat. */
  get petSeat(): number { return this.def.seats.findIndex((q) => q.pet); }
  /** Passenger seat indices (not driver, not pet). */
  get passSeats(): number[] { return this.def.seats.map((q, i) => (i > 0 && !q.pet ? i : -1)).filter((i) => i > 0); }

  /** Damage; returns true when this hit wrecked the vehicle. */
  damage(amount: number, frontHit: boolean | null): boolean {
    if (this.wrecked || amount <= 0) return false;
    this.hp -= amount;
    if (frontHit !== null && amount > 8) crumple(this.mesh, frontHit, amount);
    if (this.hp <= 0) {
      this.wrecked = true;
      charVehicle(this.mesh);
      return true;
    }
    return false;
  }
  /** Mirror a health value from the network (other client's simulation): dents, then the burnt shell. */
  syncHp(hp: number): void {
    if (this.wrecked) return;
    if (hp < this.hp - 8) this.damage(this.hp - hp, Math.random() < 0.6);
    else if (hp > this.hp + 1 && hp >= this.def.hp) this.repair();
    else if (hp < this.hp) this.damage(this.hp - hp, null);
    if (hp <= 0 && !this.wrecked) this.damage(1e6, null);
  }
}

/** The hit end moves in a little and gets a crooked tilt. */
export function crumple(mesh: VMesh, front: boolean, amount: number): void {
  for (const o of mesh.ends[front ? 0 : 1]) {
    o.position.z += (front ? 1 : -1) * Math.min(0.12, amount * 0.004);
    o.rotation.y += (Math.random() - 0.5) * 0.12;
    o.rotation.z += (Math.random() - 0.5) * 0.1;
  }
}
/**
 * Burnt shell: every body part turns to char. Effects parented to the car (nitro flames, lights) are
 * marked `userData.fx` and skipped: they used to turn black and stayed black on every later car.
 */
export function charVehicle(mesh: VMesh): void {
  const rims = Object.values(RIM_M);
  const walk = (o: THREE.Object3D) => {
    if (o.userData.fx) return;
    const mm = o as THREE.Mesh;
    if (mm.isMesh && mm.material !== tireM && !rims.includes(mm.material as THREE.Material)) mm.material = charM;
    for (const ch of o.children) walk(ch);
  };
  walk(mesh.root);
  for (const g of mesh.glass) g.visible = false;
}
