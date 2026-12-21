/**
 * Limited destructibility (classic round 12, extended): a car hitting a tree, lamp post, bush, bench,
 * hydrant or bin knocks it over (leaves, sparks, a water geyser); hard crashes into a shop front smash
 * its window. Buildings stay whole (FPS). Breaks are sent to the other players by key (the props are
 * placed by a hash, so everyone has the same ones). Broken props come back after a while, out of sight.
 */
import * as THREE from 'three';
import type { WorldContext } from '@/game/types';
import { canvasTex } from '@/engine/build';
import type { CityFx } from './fx';
import type { Brk } from './layout';
import type { Vehicle } from './vehicles';
import { CELL, bld, groundH } from './gen';

interface Deb { g: THREE.Group; type: Brk['type']; th: number; w: number; ax: THREE.Vector3; dx: number; dz: number; sl: number; life: number; age: number; lamp?: THREE.Mesh; spray?: number; x: number; y: number; z: number }
interface Win { m: THREE.Mesh; key: string; x: number; z: number }

const RAD: Record<Brk['type'], number> = { t: 0.38, l: 0.22, u: 0.55, n: 0.8, h: 0.25, b: 0.35, f: 0.5 };
const SLOW: Record<Brk['type'], number> = { t: 0.7, l: 0.84, u: 0.95, n: 0.9, h: 0.88, b: 0.96, f: 0.55 };
const DMG: Record<Brk['type'], number> = { t: 10, l: 6, u: 0, n: 2, h: 5, b: 0, f: 14 };
/** radius of a prop (fountains come in two sizes) */
const radOf = (b: Brk) => RAD[b.type] * (b.type === 'f' ? b.s : 1);
const BACK_AFTER = 120; // s

function holeTex(): THREE.CanvasTexture {
  return canvasTex(256, 160, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(8,10,14,.92)';
    c.beginPath();
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, r = 0.62 + Math.sin(i * 7.3) * 0.18 + ((i * 37) % 11) * 0.02;
      const x = w / 2 + Math.cos(a) * r * w * 0.48, y = h / 2 + Math.sin(a) * r * h * 0.48;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.fill();
    c.strokeStyle = 'rgba(210,235,255,.75)';
    c.lineWidth = 1.5;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      c.beginPath();
      c.moveTo(w / 2 + Math.cos(a) * w * 0.3, h / 2 + Math.sin(a) * h * 0.3);
      c.lineTo(w / 2 + Math.cos(a + 0.1) * w * 0.5, h / 2 + Math.sin(a + 0.1) * h * 0.5);
      c.stroke();
    }
  });
}

export class Destruct {
  private debs: Deb[] = [];
  private wins: Win[] = [];
  private matC = new Map<string, THREE.Material>();
  private holeM: THREE.MeshBasicMaterial;
  private off: () => void;
  private C = new THREE.Color();
  private M = new THREE.Matrix4();

  constructor(private ctx: WorldContext, private root: THREE.Object3D, private fx: CityFx, private C0: { breakables: Brk[]; broken: Map<string, number>; lampM: THREE.MeshStandardMaterial }) {
    this.holeM = new THREE.MeshBasicMaterial({ map: holeTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.off = ctx.net.onEvent('city.brk', (d, from) => {
      if (from === ctx.net.myId) return;
      const e = d as { k: string; vx: number; vz: number; w?: [number, number, number, number] };
      if (e.w) this.window(e.w[0], e.w[1], e.w[2], e.w[3], false);
      else {
        const b = this.C0.breakables.find((q) => q.key === e.k);
        if (b) this.breakIt(b, e.vx, e.vz, false);
        else this.C0.broken.set(e.k, performance.now() / 1000);
      }
    });
  }

  private matOf(m: THREE.InstancedMesh, i: number): THREE.Material {
    let k = m.uuid;
    if (m.instanceColor) { m.getColorAt(i, this.C); k += this.C.getHexString(); }
    let mt = this.matC.get(k);
    if (!mt) {
      mt = (m.material as THREE.MeshStandardMaterial).clone();
      if (m.instanceColor) (mt as THREE.MeshStandardMaterial).color.copy(this.C);
      this.matC.set(k, mt);
    }
    return mt;
  }

  /** Knock a prop over with the car's velocity. */
  breakIt(b: Brk, vx: number, vz: number, send = true): void {
    if (this.C0.broken.has(b.key)) return;
    this.C0.broken.set(b.key, performance.now() / 1000);
    const idx = this.C0.breakables.indexOf(b);
    if (idx >= 0) this.C0.breakables.splice(idx, 1);
    const g = new THREE.Group();
    g.position.set(b.x, b.y, b.z);
    this.root.add(g);
    const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3();
    let lamp: THREE.Mesh | undefined;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const [m, i] of b.parts) {
      m.getMatrixAt(i, this.M);
      this.M.decompose(P, Q, S);
      const mesh = new THREE.Mesh(m.geometry, this.matOf(m, i));
      mesh.position.set(P.x - b.x, P.y - b.y, P.z - b.z);
      mesh.quaternion.copy(Q);
      mesh.scale.copy(S);
      mesh.castShadow = true;
      g.add(mesh);
      if (m.material === this.C0.lampM) { mesh.material = this.C0.lampM.clone(); lamp = mesh; }
      m.setMatrixAt(i, zero);
      m.instanceMatrix.needsUpdate = true;
    }
    const sp = Math.hypot(vx, vz) || 1, dx = vx / sp, dz = vz / sp;
    const flat = b.type === 'u' || b.type === 'f';
    const d: Deb = { g, type: b.type, th: 0, w: flat ? 0 : 1.2 + sp * 0.1, ax: new THREE.Vector3(dz, 0, -dx), dx, dz, sl: sp * (b.type === 't' ? 0.3 : b.type === 'b' || b.type === 'n' ? 0.7 : 0.45), life: b.type === 'u' ? 1.4 : b.type === 'f' ? 16 : 9, age: 0, lamp, x: b.x, y: b.y, z: b.z };
    const fx = this.fx;
    switch (b.type) {
      case 't': fx.leaf(b.x, b.y + 2.6 * b.s, b.z, 34, b.color ?? 0x4f9a3a, vx, vz, 1.6); this.ctx.sfx('crack'); break;
      case 'l': fx.spark(b.x + b.dir * 1.1, b.y + 4.4, b.z, 24); this.ctx.sfx('hit'); break;
      case 'u': fx.leaf(b.x, b.y + 0.5, b.z, 22, b.color ?? 0x4f9a3a, vx, vz, 0.9); break;
      case 'n': fx.debris(b.x, b.y + 0.5, b.z, 6, 0x8a5a32, 4); this.ctx.sfx('crack'); break;
      case 'h': d.spray = 9; this.ctx.sfx('water'); break;
      case 'b': fx.debris(b.x, b.y + 0.6, b.z, 8, 0xd8d0c0, 4); break;
      case 'f':
        // the basin cracks, stone chunks fly and the pipe turns into a big geyser
        fx.debris(b.x, b.y + 0.7, b.z, 18, 0xc8c2b6, 7);
        fx.debris(b.x, b.y + 0.5, b.z, 8, 0x8a8478, 5);
        d.spray = 14;
        this.ctx.sfx('crack');
        this.ctx.sfx('water');
        break;
    }
    this.debs.push(d);
    while (this.debs.length > 18) { const o = this.debs.shift()!; this.root.remove(o.g); }
    if (send) { this.ctx.net.event('city.brk', { k: b.key, vx: Math.round(vx), vz: Math.round(vz) }); this.ctx.wallet.track('props'); }
  }

  /** Gunfire: nearest breakable prop along a ray (vertical cylinders). Small props break on any hit, trees and lamps need a heavy one. */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number): { d: number; hit: (dmg: number) => void } | null {
    let best = max, hitB: Brk | null = null;
    const H: Record<Brk['type'], number> = { t: 4.5, l: 4.8, u: 1.1, n: 1, h: 0.9, b: 1.2, f: 1.1 };
    for (const b of this.C0.breakables) {
      const ex = b.x - o.x, ez = b.z - o.z;
      if (Math.abs(ex) > max + 2 || Math.abs(ez) > max + 2) continue;
      const a = d.x * d.x + d.z * d.z;
      if (a < 1e-6) continue;
      const r = radOf(b) * (b.type === 't' ? 0.7 : 1.1);
      const bb = -2 * (ex * d.x + ez * d.z), c = ex * ex + ez * ez - r * r;
      const disc = bb * bb - 4 * a * c;
      if (disc < 0) continue;
      const t0 = (-bb - Math.sqrt(disc)) / (2 * a);
      if (t0 <= 0 || t0 >= best) continue;
      const y = o.y + d.y * t0;
      if (y < b.y || y > b.y + H[b.type] * (b.s || 1)) continue;
      best = t0; hitB = b;
    }
    if (!hitB) return null;
    const b = hitB;
    return { d: best, hit: (dmg) => { if (b.type === 't' || b.type === 'l' || b.type === 'f' ? dmg >= 40 : true) this.breakIt(b, d.x * 6, d.z * 6); } };
  }

  /** Smash a shop window on the wall at (x, z) facing (nx, nz). */
  window(x: number, z: number, nx: number, nz: number, send = true): void {
    const key = `${Math.round(x / 3)},${Math.round(z / 3)}`;
    if (this.wins.some((w) => w.key === key)) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.2), this.holeM);
    const hb = bld(Math.floor((x - nx * 0.5) / CELL), Math.floor((z - nz * 0.5) / CELL));
    const gy = hb ? hb.y : groundH(x, z);
    m.position.set(x + nx * 0.03, gy + 1.55, z + nz * 0.03);
    m.rotation.y = Math.atan2(nx, nz);
    this.root.add(m);
    this.wins.push({ m, key, x, z });
    while (this.wins.length > 24) { const o = this.wins.shift()!; this.root.remove(o.m); }
    this.fx.glass(x + nx * 0.2, gy + 1.5, z + nz * 0.2, nx, nz, 40);
    this.ctx.sfx('glass');
    if (send) this.ctx.net.event('city.brk', { k: key, vx: 0, vz: 0, w: [Math.round(x * 10) / 10, Math.round(z * 10) / 10, nx, nz] });
  }

  /** A car crashed into a building wall at (x, z) with this impact speed. */
  wallHit(v: Vehicle, impact: number): void {
    if (impact < 8) return;
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    const sg = Math.sign(v.speed) || 1;
    const px = v.x - s * (v.def.len / 2 + 0.3) * sg, pz = v.z - c * (v.def.len / 2 + 0.3) * sg;
    const b = bld(Math.floor(px / CELL), Math.floor(pz / CELL));
    if (!b) return;
    // nearest face of the building to the impact point
    const d = [px - b.x0, b.x0 + b.w - px, pz - b.z0, b.z0 + b.d - pz].map(Math.abs);
    const k = d.indexOf(Math.min(...d));
    const n = [[-1, 0], [1, 0], [0, -1], [0, 1]][k];
    const wx = k === 0 ? b.x0 : k === 1 ? b.x0 + b.w : THREE.MathUtils.clamp(px, b.x0 + 1.6, b.x0 + b.w - 1.6);
    const wz = k === 2 ? b.z0 : k === 3 ? b.z0 + b.d : THREE.MathUtils.clamp(pz, b.z0 + 1.6, b.z0 + b.d - 1.6);
    this.window(wx, wz, n[0], n[1]);
  }

  /** Props in the way of a moving vehicle. */
  scan(v: Vehicle, mine: boolean): void {
    const sp = Math.hypot(v.vx, v.vz);
    // high on a bridge deck or in the air over a jump: the street props are below
    if (sp < 3 || v.y - groundH(v.x, v.z) > 1.6) return;
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    const fx = -s, fz = -c, rx = c, rz = -s;
    const hl = v.def.len / 2, hw = v.def.wid / 2;
    const list = this.C0.breakables;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      const ex = b.x - v.x, ez = b.z - v.z;
      if (ex * ex + ez * ez > (hl + 2) * (hl + 2)) continue;
      const r = radOf(b);
      if (Math.abs(ex * fx + ez * fz) < hl + r && Math.abs(ex * rx + ez * rz) < hw + r) {
        this.breakIt(b, v.vx, v.vz, mine);
        v.vx *= SLOW[b.type]; v.vz *= SLOW[b.type];
        if (DMG[b.type]) v.damage(DMG[b.type] * (mine ? 0.5 : 1), null);
      }
    }
  }

  update(dt: number, time: number, px: number, pz: number): void {
    for (let i = this.debs.length - 1; i >= 0; i--) {
      const d = this.debs[i];
      d.age += dt;
      if (d.type === 'u' || d.type === 'f') {
        const k = Math.min(1, d.age / 0.25);
        if (d.type === 'u') d.g.scale.set(1 + k * 0.3, 1 - k * 0.85, 1 + k * 0.3);
        else d.g.scale.set(1 + k * 0.15, 1 - k * 0.7, 1 + k * 0.15);
      } else {
        if (d.th < 1.52) {
          d.w += (4.5 * Math.sin(d.th + 0.15) + 1.2) * dt;
          d.th += d.w * dt;
          if (d.th >= 1.52) {
            d.th = 1.52;
            if (d.w > 1.4) {
              d.w = -d.w * 0.22; d.th = 1.5;
              if (d.type === 't') this.fx.leaf(d.g.position.x + d.dx * 3, d.y + 0.6, d.g.position.z + d.dz * 3, 12, 0x4f9a3a, 0, 0, 2);
              else if (d.type === 'l') this.fx.spark(d.g.position.x + d.dx * 4, d.y + 0.3, d.g.position.z + d.dz * 4, 10);
              this.ctx.sfx('thud');
            } else d.w = 0;
          }
        }
        d.g.quaternion.setFromAxisAngle(d.ax, Math.max(0, d.th));
        d.g.position.x += d.dx * d.sl * dt;
        d.g.position.z += d.dz * d.sl * dt;
        d.sl *= Math.exp(-3.5 * dt);
        if (d.lamp) (d.lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = d.age < 0.6 && Math.random() < 0.5 ? 3 : 0;
      }
      if (d.spray !== undefined && d.spray > 0) {
        d.spray -= dt;
        for (let k = 0; k < (d.type === 'f' ? 5 : 2); k++) this.fx.spray(d.x, d.y + (d.type === 'f' ? 0.4 : 0.7), d.z);
      }
      if (d.age > d.life) {
        d.g.position.y -= dt * 0.5;
        if (d.age > d.life + 2.2) { this.root.remove(d.g); this.debs.splice(i, 1); }
      }
    }
    // let broken props grow back when far away and long ago
    if ((time | 0) % 5 === 0) {
      const now = performance.now() / 1000;
      for (const [k, t0] of this.C0.broken) {
        if (now - t0 < BACK_AFTER) continue;
        const [bx, bz] = k.slice(1).split(',').map((q) => +q / 10);
        if (Math.hypot(bx - px, bz - pz) > 75) this.C0.broken.delete(k);
      }
      for (let i = this.wins.length - 1; i >= 0; i--) {
        const w = this.wins[i];
        if (Math.hypot(w.x - px, w.z - pz) > 160) { this.root.remove(w.m); this.wins.splice(i, 1); }
      }
    }
  }

  dispose(): void {
    this.off();
    for (const m of this.matC.values()) m.dispose();
  }
}
