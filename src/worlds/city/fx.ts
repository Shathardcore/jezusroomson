/**
 * Cheap particle pools for the city (one instanced mesh per kind, no per-particle objects):
 * smoke and fire from damaged cars, sparks from lamp posts and scraped metal, leaves from trees,
 * glass shards from shop windows, chunky debris. Particles fade by shrinking.
 */
import * as THREE from 'three';
import { groundH } from './gen';

interface P { life: number; max: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; grow: number; spin: number; a: number; drag: number; g: number; floor: boolean; fy: number }

class Pool {
  readonly im: THREE.InstancedMesh;
  private ps: P[] = [];
  private k = 0;
  private any = false;
  private O = new THREE.Object3D();
  private C = new THREE.Color();
  constructor(geo: THREE.BufferGeometry, m: THREE.Material, readonly n: number, private stretch = false) {
    this.im = new THREE.InstancedMesh(geo, m, n);
    this.im.frustumCulled = false;
    this.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) {
      this.im.setMatrixAt(i, zero);
      this.im.setColorAt(i, this.C.setHex(0xffffff));
      this.ps.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, grow: 0, spin: 0, a: 0, drag: 0, g: 0, floor: true, fy: 0 });
    }
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: { life: number; s: number; color: number; grow?: number; drag?: number; g?: number; spin?: number; floor?: boolean }): void {
    const i = this.k++ % this.n;
    const p = this.ps[i];
    Object.assign(p, { life: o.life, max: o.life, x, y, z, vx, vy, vz, s: o.s, grow: o.grow ?? 0, drag: o.drag ?? 0, g: o.g ?? 0, spin: o.spin ?? 0, a: Math.random() * 6, floor: o.floor ?? true, fy: (o.floor ?? true) ? groundH(x, z) + 0.03 : 0 });
    this.im.setColorAt(i, this.C.setHex(o.color));
    this.im.instanceColor!.needsUpdate = true;
    this.any = true;
  }
  step(dt: number): void {
    if (!this.any) return;
    let live = false;
    const O = this.O;
    for (let i = 0; i < this.n; i++) {
      const p = this.ps[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { O.scale.setScalar(0); O.updateMatrix(); this.im.setMatrixAt(i, O.matrix); continue; }
      live = true;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor && p.y < p.fy) { p.y = p.fy; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.5; }
      p.a += p.spin * dt;
      const u = p.life / p.max;
      const sc = (p.s + p.grow * (1 - u)) * Math.min(1, u * 3);
      O.position.set(p.x, p.y, p.z);
      if (this.stretch) {
        O.scale.set(sc, sc, sc * (1 + Math.hypot(p.vx, p.vy, p.vz) * 0.5));
        O.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      } else {
        O.rotation.set(p.a, p.a * 0.7, p.a * 0.3);
        O.scale.setScalar(sc);
      }
      O.updateMatrix();
      this.im.setMatrixAt(i, O.matrix);
    }
    this.im.instanceMatrix.needsUpdate = true;
    this.any = live;
  }
  clear(): void {
    for (const p of this.ps) p.life = Math.min(p.life, 0.001);
    this.any = true;
  }
}

export class CityFx {
  readonly root = new THREE.Group();
  private smoke = new Pool(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false, flatShading: true }), 90);
  private fire = new Pool(new THREE.IcosahedronGeometry(0.35, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 70);
  private sparks = new Pool(new THREE.BoxGeometry(0.04, 0.04, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, toneMapped: false }), 120, true);
  private leaves = new Pool(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9 }), 220);
  private shards = new Pool(new THREE.TetrahedronGeometry(0.16, 0), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.6 }), 160);
  private water = new Pool(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.7, emissive: 0x204060 }), 160);
  private chunks = new Pool(new THREE.BoxGeometry(0.22, 0.14, 0.3), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 80);
  /** explosion flash (one light, always in the scene so shaders don't recompile) */
  readonly flash = new THREE.PointLight(0xffa040, 0, 30, 1.6);
  private flashT = 0;

  constructor() {
    for (const p of [this.smoke, this.fire, this.sparks, this.leaves, this.shards, this.chunks, this.water]) this.root.add(p.im);
    this.root.add(this.flash);
  }
  private r = (k: number) => (Math.random() - 0.5) * k;

  puff(x: number, y: number, z: number, dark: number, big = 1): void {
    const c = new THREE.Color(0x9a9aa0).lerp(new THREE.Color(0x1a1a1c), dark).getHex();
    this.smoke.add(x + this.r(0.4), y, z + this.r(0.4), this.r(0.6), 1.2 + Math.random(), this.r(0.6), { life: 1.6 + Math.random(), s: 0.35 * big, grow: 1.2 * big, drag: 0.6, g: -0.3, spin: this.r(2), color: c });
  }
  flame(x: number, y: number, z: number, k = 1): void {
    this.fire.add(x + this.r(0.6 * k), y, z + this.r(0.6 * k), this.r(0.4), 1.5 + Math.random() * 1.5, this.r(0.4), { life: 0.5 + Math.random() * 0.4, s: 0.5 * k, grow: -0.3 * k, drag: 1, g: -1, spin: 3, color: Math.random() < 0.5 ? 0xff7a20 : 0xffc040, floor: false });
  }
  spark(x: number, y: number, z: number, n: number, sp = 6): void {
    for (let i = 0; i < n; i++) this.sparks.add(x, y, z, this.r(sp), Math.random() * sp * 0.7, this.r(sp), { life: 0.35 + Math.random() * 0.4, s: 1, g: 14, color: Math.random() < 0.6 ? 0xffd070 : 0xff9040 });
  }
  leaf(x: number, y: number, z: number, n: number, color: number, vx = 0, vz = 0, spread = 1.4): void {
    for (let i = 0; i < n; i++) {
      const c = new THREE.Color(color).offsetHSL(this.r(0.04), 0, this.r(0.12)).getHex();
      this.leaves.add(x + this.r(spread), y + this.r(spread), z + this.r(spread), vx * 0.35 + this.r(5), 1 + Math.random() * 4, vz * 0.35 + this.r(5), { life: 2.5 + Math.random() * 2, s: 1, drag: 1.6, g: 5, spin: 4 + Math.random() * 6, color: c });
    }
  }
  glass(x: number, y: number, z: number, nx: number, nz: number, n: number, w = 2.6): void {
    for (let i = 0; i < n; i++) {
      const u = this.r(w);
      this.shards.add(x - nz * u, y + this.r(1.6), z + nx * u, nx * (2 + Math.random() * 5) + this.r(2), Math.random() * 3, nz * (2 + Math.random() * 5) + this.r(2), { life: 1.6 + Math.random() * 1.5, s: 0.6 + Math.random() * 0.8, g: 12, spin: 8 + Math.random() * 8, color: Math.random() < 0.5 ? 0xcfe6ff : 0x9ab8d0 });
    }
  }
  debris(x: number, y: number, z: number, n: number, color: number, sp = 6): void {
    for (let i = 0; i < n; i++) this.chunks.add(x + this.r(0.6), y + this.r(0.4), z + this.r(0.6), this.r(sp), 2 + Math.random() * sp, this.r(sp), { life: 2 + Math.random() * 1.5, s: 0.6 + Math.random() * 0.9, g: 13, spin: 6, color });
  }
  /** Hydrant geyser drop. */
  spray(x: number, y: number, z: number): void {
    this.water.add(x + this.r(0.15), y, z + this.r(0.15), this.r(1.6), 7 + Math.random() * 3, this.r(1.6), { life: 1.2 + Math.random() * 0.5, s: 0.8 + Math.random() * 0.8, g: 9, color: Math.random() < 0.5 ? 0xcfeaff : 0x8ac0e8 });
  }
  boom(x: number, z: number): void {
    this.flash.position.set(x, 2, z);
    this.flashT = 0.6;
    for (let i = 0; i < 26; i++) this.fire.add(x + this.r(2), 0.6 + Math.random(), z + this.r(2), this.r(9), 3 + Math.random() * 6, this.r(9), { life: 0.6 + Math.random() * 0.5, s: 1.2, grow: 0.6, drag: 2.4, g: -1, spin: 3, color: Math.random() < 0.5 ? 0xff6a10 : 0xffd040, floor: false });
    for (let i = 0; i < 14; i++) this.smoke.add(x + this.r(2), 1 + Math.random(), z + this.r(2), this.r(4), 2 + Math.random() * 3, this.r(4), { life: 2.5 + Math.random() * 1.5, s: 0.8, grow: 2.2, drag: 1.2, g: -0.4, spin: 1, color: 0x2a2624 });
    this.debris(x, 1, z, 14, 0x1a1614, 9);
    this.spark(x, 1, z, 30, 12);
  }
  step(dt: number): void {
    for (const p of [this.smoke, this.fire, this.sparks, this.leaves, this.shards, this.chunks, this.water]) p.step(dt);
    if (this.flashT > 0) { this.flashT -= dt; this.flash.intensity = Math.max(0, this.flashT) * 120; }
  }
  clear(): void {
    for (const p of [this.smoke, this.fire, this.sparks, this.leaves, this.shards, this.chunks, this.water]) p.clear();
  }
}
