/**
 * Cheap physics for gunfights, shared by the city and the arena. Nothing here talks to the network:
 * every client runs it from what it already sees (shots, explosions, deaths), so it costs no messages.
 * - Bullets are real projectiles (speed + gravity drop), drawn as short glowing streaks.
 * - Casings jump out of the ejection port, spin and bounce on the floor with a tink.
 * - Impacts throw sparks (metal/concrete) or chips (wood) and leave a bullet hole on the surface.
 * - Loose bodies (buckets, cones, barrels on the roof) tumble from bullets and explosions.
 * - Bodies of knocked-out characters topple over in the direction of the last hit.
 * Everything is pooled (instanced meshes), so a long burst stays cheap.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export interface PhysEnv {
  /** walkable height under a point (feet height `y` decides which platform) */
  ground(x: number, z: number, y: number): number;
  /** solid at this point (walls, the sides of boxes taller than a step) */
  blocked(x: number, z: number, y: number): boolean;
}

export const GRAV = 9.8;
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _c = new THREE.Color();

/**
 * Ray against a set of upright boxes plus the floor y = 0. A box spans x0..x1, z0..z1 and in height
 * `ry0 ?? 0` .. `vh ?? top` (walls with top = Infinity use `wallTop` unless they give their visual height `vh`).
 * Returns distance, normal and the box (null for the floor).
 */
export interface RayBox { x0: number; z0: number; x1: number; z1: number; top: number; off?: boolean; vh?: number; ry0?: number; mat?: 'hard' | 'wood' | 'glass' }
export function rayBoxes(boxes: Iterable<RayBox>, o: THREE.Vector3, d: THREE.Vector3, max: number, floor = 0, wallTop = 6): { t: number; n: THREE.Vector3; b: RayBox | null } | null {
  let best = max, n: THREE.Vector3 | null = null, hit: RayBox | null = null;
  if (d.y < -1e-6) { const t = (floor - o.y) / d.y; if (t > 0 && t < best) { best = t; n = new THREE.Vector3(0, 1, 0); } }
  const lo = [0, 0, 0], hi = [0, 0, 0], oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
  for (const b of boxes) {
    if (b.off) continue;
    lo[0] = b.x0; lo[1] = b.ry0 ?? 0; lo[2] = b.z0;
    hi[0] = b.x1; hi[1] = b.vh ?? (b.top === Infinity ? wallTop : b.top); hi[2] = b.z1;
    let t0 = 0, t1 = best, ax = -1, sg = 0, ok = true;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < lo[k] || oo[k] > hi[k]) { ok = false; break; } continue; }
      let a = (lo[k] - oo[k]) / dd[k], c = (hi[k] - oo[k]) / dd[k], s = -1;
      if (a > c) { const x = a; a = c; c = x; s = 1; }
      if (a > t0) { t0 = a; ax = k; sg = s; }
      if (c < t1) t1 = c;
      if (t0 > t1) { ok = false; break; }
    }
    if (!ok || ax < 0 || t0 <= 0 || t0 >= best) continue;
    best = t0;
    hit = b;
    n = new THREE.Vector3(ax === 0 ? sg : 0, ax === 1 ? sg : 0, ax === 2 ? sg : 0);
  }
  return n ? { t: best, n, b: hit } : null;
}

// ------------------------------------------------------------------ instanced particle pools
interface P { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; life: number; max: number; size: number; rest: boolean; kind: number }

class Pool {
  readonly mesh: THREE.InstancedMesh;
  readonly items: (P | null)[];
  private next = 0;
  constructor(geo: THREE.BufferGeometry, m: THREE.Material, readonly cap: number, root: THREE.Object3D) {
    this.mesh = new THREE.InstancedMesh(geo, m, cap);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.items = new Array(cap).fill(null);
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) this.mesh.setMatrixAt(i, _m);
    root.add(this.mesh);
  }
  spawn(p: THREE.Vector3, v: THREE.Vector3, life: number, size: number, color?: number, kind = 0): P {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    const it: P = { p: p.clone(), v: v.clone(), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: new THREE.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30), life, max: life, size, rest: false, kind };
    this.items[i] = it;
    if (color !== undefined) { this.mesh.setColorAt(i, _c.setHex(color)); if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
    return it;
  }
  write(i: number, p: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3): void { _m.compose(p, q, s); this.mesh.setMatrixAt(i, _m); }
  hide(i: number): void { this.items[i] = null; _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m); }
  clear(): void { for (let i = 0; i < this.cap; i++) this.hide(i); this.mesh.instanceMatrix.needsUpdate = true; }
}

// ------------------------------------------------------------------ loose bodies
export interface Body {
  obj: THREE.Object3D;
  /** half height when upright, radius when lying (cylinders) / half size (boxes) */
  h: number; r: number;
  mass: number;
  v: THREE.Vector3; w: THREE.Vector3;
  rest: boolean;
  /** home position/rotation (respawn) */
  home: THREE.Vector3; homeQ: THREE.Quaternion;
  /** temporary body (a dropped gun): removed when it runs out */
  ttl?: number;
}

// ------------------------------------------------------------------ toppling bodies of knocked-out characters
interface Corpse { g: THREE.Object3D; axis: THREE.Vector3; ang: number; angV: number; v: THREE.Vector3; t: number; y0: number; settled: boolean }

export class Phys {
  private sparks: Pool;
  private chips: Pool;
  private shells: Pool;
  private holes: Pool;
  readonly bodies: Body[] = [];
  private corpses: Corpse[] = [];
  private tinkT = 0;
  /** called for audible events (casing on the floor, body thud) */
  onSound: (name: 'shell' | 'thud', at: THREE.Vector3) => void = () => {};

  constructor(private root: THREE.Object3D, private env: PhysEnv) {
    const sparkG = new THREE.BoxGeometry(0.02, 0.02, 0.16);
    const sparkM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.sparks = new Pool(sparkG, sparkM, 160, root);
    const chipG = new THREE.BoxGeometry(1, 0.6, 0.8);
    this.chips = new Pool(chipG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 140, root);
    const shellG = new THREE.CylinderGeometry(0.0065, 0.0065, 0.026, 6).rotateZ(Math.PI / 2);
    this.shells = new Pool(shellG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.9 }), 90, root);
    const holeG = new THREE.PlaneGeometry(0.11, 0.11);
    // soft round mark: dark centre, feathered edge (bullet holes and scorch marks)
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const cx = cv.getContext('2d')!;
    // alphaMap reads the green channel: white centre fading to black
    cx.fillStyle = '#000'; cx.fillRect(0, 0, 64, 64);
    const gr = cx.createRadialGradient(32, 32, 0, 32, 32, 31);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, '#e0e0e0'); gr.addColorStop(0.65, '#555'); gr.addColorStop(1, '#000');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const holeM = new THREE.MeshBasicMaterial({ color: 0x15111c, alphaMap: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.holes = new Pool(holeG, holeM, 120, root);
  }

  // ---------------------------------------------------------------- spawners
  /** Hot sparks flying off a hard surface (normal n). */
  spark(p: THREE.Vector3, n: THREE.Vector3, count = 6, color = 0xffc070, speed = 7): void {
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.2) * 2, (Math.random() - 0.5) * 2).addScaledVector(n, 1.6).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.sparks.spawn(p, v, 0.18 + Math.random() * 0.22, 1, color);
    }
  }
  /** Chips / dust / splinters that fall and bounce. */
  chip(p: THREE.Vector3, n: THREE.Vector3, count: number, color: number, speed = 3.5, size = 0.035, life = 1.6): void {
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.4, (Math.random() - 0.5) * 2).addScaledVector(n, 1.2).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      _c.setHex(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12);
      this.chips.spawn(p, v, life * (0.7 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.9), _c.getHex());
    }
  }
  /** A spent casing (shotgun shell = red, long life on the floor). */
  shell(p: THREE.Vector3, v: THREE.Vector3, shotgun = false): void {
    this.shells.spawn(p, v, 7, shotgun ? 2.4 : 1, shotgun ? 0xb02a32 : 0xb8903a);
  }
  /** Bullet hole on a surface. */
  hole(p: THREE.Vector3, n: THREE.Vector3): void {
    const it = this.holes.spawn(p.clone().addScaledVector(n, 0.012), n, 14, 0.7 + Math.random() * 0.6);
    it.rest = true;
    const i = this.holes.items.indexOf(it);
    _q.setFromUnitVectors(_v.set(0, 0, 1), n);
    this.holes.write(i, it.p, _q, _s.setScalar(it.size));
    this.holes.mesh.instanceMatrix.needsUpdate = true;
  }
  /** Standard impact: what the surface looks like decides sparks vs chips. */
  impact(p: THREE.Vector3, n: THREE.Vector3, mat: 'hard' | 'wood' | 'glass' | 'flesh' = 'hard', big = false): void {
    if (mat === 'flesh') { this.spark(p, n, big ? 7 : 4, 0xff7a9a, 3.5); return; }
    if (mat === 'wood') { this.chip(p, n, big ? 8 : 4, 0x8a6a48, 3.2, 0.04); this.spark(p, n, 1, 0xffe0a0, 4); }
    else if (mat === 'glass') { this.chip(p, n, big ? 8 : 4, 0xbfe4ff, 3, 0.03, 1); this.spark(p, n, 2, 0xcfefff, 5); }
    else { this.spark(p, n, big ? 9 : 5); this.chip(p, n, big ? 4 : 2, 0x6a6474, 2.2, 0.022, 0.9); }
    this.hole(p, n);
  }
  /** Explosion debris (with sparks), no hole. */
  burst(p: THREE.Vector3, r: number): void {
    this.spark(p, UP, 22, 0xffa040, 12 + r * 2);
    this.chip(p, UP, 12, 0x3a3440, 4 + r * 0.6, 0.06, 2.2);
    // scorch mark on the floor under it
    const g = this.env.ground(p.x, p.z, p.y + 0.5);
    if (p.y - g < 1.5) {
      const it = this.holes.spawn(_v.set(p.x, g + 0.015, p.z), UP, 20, (r * 0.32) / 0.055);
      it.rest = true;
      const i = this.holes.items.indexOf(it);
      _q.setFromUnitVectors(_v.set(0, 0, 1), UP);
      this.holes.write(i, it.p, _q, _s.setScalar(it.size));
      this.holes.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- loose bodies
  addBody(obj: THREE.Object3D, h: number, r: number, mass = 1): Body {
    const b: Body = { obj, h, r, mass, v: new THREE.Vector3(), w: new THREE.Vector3(), rest: true, home: obj.position.clone(), homeQ: obj.quaternion.clone() };
    this.bodies.push(b);
    return b;
  }
  /** Push a body (velocity change ∝ 1/mass) with some spin. */
  push(b: Body, dv: THREE.Vector3, spin = 1): void {
    b.v.addScaledVector(dv, 1 / b.mass);
    const s = (dv.length() / b.mass) * spin;
    b.w.x += (Math.random() - 0.5) * s * 4; b.w.y += (Math.random() - 0.5) * s * 2; b.w.z += (Math.random() - 0.5) * s * 4;
    b.rest = false;
  }
  /** Ray against loose bodies (spheres of radius max(h, r)). */
  rayBody(o: THREE.Vector3, d: THREE.Vector3, max: number): { b: Body; t: number } | null {
    let best: { b: Body; t: number } | null = null;
    for (const b of this.bodies) {
      if (!b.obj.visible) continue;
      const rr = Math.max(b.h, b.r) * 0.9;
      const ox = o.x - b.obj.position.x, oy = o.y - b.obj.position.y, oz = o.z - b.obj.position.z;
      const bb = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - rr * rr;
      const disc = bb * bb - cc;
      if (disc < 0) continue;
      const t = -bb - Math.sqrt(disc);
      if (t > 0 && t < (best?.t ?? max)) best = { b, t };
    }
    return best;
  }
  /** Explosion: throws bodies away from p. */
  blast(p: THREE.Vector3, r: number, power = 12): void {
    for (const b of this.bodies) {
      if (!b.obj.visible) continue;
      _v.subVectors(b.obj.position, p);
      const d = _v.length();
      if (d > r * 1.6) continue;
      _v.y = Math.max(_v.y, 0.2) + 0.6;
      this.push(b, _v.normalize().multiplyScalar(power * (1 - d / (r * 1.6))), 1.5);
    }
  }

  // ---------------------------------------------------------------- corpses
  /** Toppling copy of a character (the live one is hidden or moved away by its owner). */
  corpse(src: THREE.Object3D, push: THREE.Vector3, onDropGun?: (g: THREE.Object3D) => void): void {
    if (src.position.y < -1) return;
    const g = cloneSkinned(src);
    g.visible = true;
    const drop: THREE.Object3D[] = [];
    g.traverse((o) => { if ((o as THREE.Sprite).isSprite || o.userData.noCorpse) drop.push(o); else if (o.userData.gun) drop.push(o); o.visible = o.visible || o === g; });
    for (const o of drop) {
      if (o.userData.gun && onDropGun) { o.updateWorldMatrix(true, false); const w = new THREE.Object3D(); o.matrixWorld.decompose(w.position, w.quaternion, w.scale); o.removeFromParent(); o.position.copy(w.position); o.quaternion.copy(w.quaternion); onDropGun(o); }
      else o.removeFromParent();
    }
    g.position.copy(src.position);
    g.quaternion.copy(src.quaternion);
    this.root.add(g);
    const dir = _v.copy(push).setY(0);
    if (dir.lengthSq() < 1e-4) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    dir.normalize();
    const axis = new THREE.Vector3().crossVectors(UP, dir).normalize();
    const kick = Math.min(6, push.length());
    this.corpses.push({ g, axis, ang: 0.05, angV: 1.2 + kick * 0.5, v: dir.clone().multiplyScalar(Math.min(4, kick * 0.6)), t: 0, y0: src.position.y, settled: false });
    if (this.corpses.length > 10) this.removeCorpse(0);
  }
  private baseQ = new Map<Corpse, THREE.Quaternion>();
  private removeCorpse(i: number): void {
    const c = this.corpses[i];
    c.g.removeFromParent();
    this.baseQ.delete(c);
    this.corpses.splice(i, 1);
  }

  // ---------------------------------------------------------------- step
  step(dt: number): void {
    const env = this.env;
    this.tinkT -= dt;
    // sparks: straight streaks along velocity, light gravity
    const sp = this.sparks;
    for (let i = 0; i < sp.cap; i++) {
      const s = sp.items[i];
      if (!s) continue;
      s.life -= dt;
      if (s.life <= 0) { sp.hide(i); continue; }
      s.v.y -= GRAV * 0.6 * dt;
      s.p.addScaledVector(s.v, dt);
      const sc = s.life / s.max;
      _q.setFromUnitVectors(_v.set(0, 0, 1), _s.copy(s.v).normalize());
      sp.write(i, s.p, _q, _s.set(sc, sc, Math.min(3, s.v.length() * 0.06) * sc + 0.2));
    }
    sp.mesh.instanceMatrix.needsUpdate = true;
    // chips and casings: tumbling, bounce, settle
    for (const pool of [this.chips, this.shells]) {
      const isShell = pool === this.shells;
      for (let i = 0; i < pool.cap; i++) {
        const c = pool.items[i];
        if (!c) continue;
        c.life -= dt;
        if (c.life <= 0) { pool.hide(i); continue; }
        if (!c.rest) {
          c.v.y -= GRAV * dt;
          const nx = c.p.x + c.v.x * dt, nz = c.p.z + c.v.z * dt;
          if (env.blocked(nx, nz, c.p.y)) { c.v.x *= -0.4; c.v.z *= -0.4; } else { c.p.x = nx; c.p.z = nz; }
          c.p.y += c.v.y * dt;
          const g = env.ground(c.p.x, c.p.z, c.p.y + 0.3) + (isShell ? 0.01 : c.size * 0.3);
          if (c.p.y < g) {
            c.p.y = g;
            if (c.v.y < -0.8) {
              c.v.y *= -0.38; c.v.x *= 0.6; c.v.z *= 0.6; c.w.multiplyScalar(0.6);
              if (isShell && this.tinkT <= 0) { this.tinkT = 0.06; this.onSound('shell', c.p); }
            } else { c.v.set(0, 0, 0); c.rest = true; c.r.x = isShell ? 0 : c.r.x; c.r.z = isShell ? 0 : Math.round(c.r.z / (Math.PI / 2)) * (Math.PI / 2); }
          }
          c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
        }
        const fade = Math.min(1, c.life / 0.4);
        _q.setFromEuler(c.r);
        if (isShell) pool.write(i, c.p, _q, _s.set(c.size, 1, 1).multiplyScalar(fade));
        else pool.write(i, c.p, _q, _s.setScalar(c.size * fade));
      }
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
    // bullet holes fade at the end
    const hp = this.holes;
    for (let i = 0; i < hp.cap; i++) {
      const h = hp.items[i];
      if (!h) continue;
      h.life -= dt;
      if (h.life <= 0) { hp.hide(i); hp.mesh.instanceMatrix.needsUpdate = true; continue; }
      if (h.life < 1) { _q.setFromUnitVectors(_v.set(0, 0, 1), h.v); hp.write(i, h.p, _q, _s.setScalar(h.size * h.life)); hp.mesh.instanceMatrix.needsUpdate = true; }
    }
    // loose bodies
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.ttl !== undefined && (b.ttl -= dt) <= 0) { b.obj.removeFromParent(); this.bodies.splice(i, 1); continue; }
      if (b.rest || !b.obj.visible) continue;
      const o = b.obj;
      b.v.y -= GRAV * dt;
      const nx = o.position.x + b.v.x * dt, nz = o.position.z + b.v.z * dt;
      if (env.blocked(nx, o.position.z, o.position.y - b.h + 0.05)) { b.v.x *= -0.45; b.w.multiplyScalar(0.7); } else o.position.x = nx;
      if (env.blocked(o.position.x, nz, o.position.y - b.h + 0.05)) { b.v.z *= -0.45; b.w.multiplyScalar(0.7); } else o.position.z = nz;
      o.position.y += b.v.y * dt;
      // how far the body reaches down depends on how it lies: upright = h, on its side = r
      const upY = _v.set(0, 1, 0).applyQuaternion(o.quaternion).y;
      const reach = Math.abs(upY) * b.h + (1 - Math.abs(upY)) * b.r;
      const g = env.ground(o.position.x, o.position.z, o.position.y - reach + 0.3);
      let onFloor = false;
      if (o.position.y - reach < g) {
        o.position.y = g + reach;
        onFloor = true;
        if (b.v.y < -1.2) { if (b.v.y < -3) this.onSound('thud', o.position); b.v.y *= -0.3; } else b.v.y = 0;
        const f = Math.exp(-dt * 5);
        b.v.x *= f; b.v.z *= f;
        b.w.multiplyScalar(Math.exp(-dt * 4));
      }
      // spin
      const wl = b.w.length();
      if (wl > 1e-3) { _q.setFromAxisAngle(_s.copy(b.w).divideScalar(wl), wl * dt); o.quaternion.premultiply(_q); }
      if (onFloor) {
        // settle: upright if mostly up, else on the side (keep the heading of the long axis)
        const up = _v.set(0, 1, 0).applyQuaternion(o.quaternion);
        const target = new THREE.Quaternion();
        if (Math.abs(up.y) > 0.6) target.setFromUnitVectors(up, _s.set(0, Math.sign(up.y), 0)).multiply(o.quaternion);
        else { const flat = _s.set(up.x, 0, up.z).normalize(); target.setFromUnitVectors(up, flat).multiply(o.quaternion); }
        o.quaternion.slerp(target, Math.min(1, dt * 6));
        if (b.v.lengthSq() < 0.02 && b.w.lengthSq() < 0.05 && Math.abs(b.v.y) < 0.1) { b.rest = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); }
      }
    }
    // corpses: fall like a plank around the feet, slide, then sink away
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.t += dt;
      if (!this.baseQ.has(c)) this.baseQ.set(c, c.g.quaternion.clone());
      if (!c.settled) {
        c.angV += (GRAV * 1.5 / 1.7) * Math.sin(c.ang) * dt;
        c.ang += c.angV * dt;
        if (c.ang >= 1.5) { c.ang = 1.5; if (c.angV > 2.5) { c.angV *= -0.25; this.onSound('thud', c.g.position); } else c.settled = true; }
      }
      const nx = c.g.position.x + c.v.x * dt, nz = c.g.position.z + c.v.z * dt;
      if (!env.blocked(nx, nz, c.y0 + 0.3)) { c.g.position.x = nx; c.g.position.z = nz; }
      c.v.multiplyScalar(Math.exp(-dt * 3));
      const g = env.ground(c.g.position.x, c.g.position.z, c.y0 + 0.4);
      c.g.position.y = g - (c.t > 4 ? (c.t - 4) * 0.5 : 0) + Math.sin(c.ang) * 0.12;
      c.g.quaternion.setFromAxisAngle(c.axis, c.ang).multiply(this.baseQ.get(c)!);
      if (c.t > 5.5) this.removeCorpse(i);
    }
  }

  clear(): void {
    this.sparks.clear(); this.chips.clear(); this.shells.clear(); this.holes.clear();
    while (this.corpses.length) this.removeCorpse(0);
  }
  dispose(): void {
    this.clear();
    for (let i = this.bodies.length - 1; i >= 0; i--) if (this.bodies[i].ttl !== undefined) { this.bodies[i].obj.removeFromParent(); this.bodies.splice(i, 1); }
    for (const p of [this.sparks, this.chips, this.shells, this.holes]) { p.mesh.removeFromParent(); p.mesh.dispose(); (p.mesh.material as THREE.Material).dispose(); }
  }
}
