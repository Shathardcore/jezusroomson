/**
 * Procedural hairstyles for the cartoon head. Each style is a sculpted shell (cap that can drape down,
 * with pointed locks along its edge and a tucked-in rim) plus optional extra masses (tail, bun, spikes).
 * Coordinates are bind space; the caller skins everything to the head bone.
 */
import * as THREE from 'three';

export const HAIRSTYLES = ['crop', 'swept', 'spiky', 'bob', 'long', 'pony', 'bun', 'none'] as const;
export type HairStyle = (typeof HAIRSTYLES)[number];
export const defaultHair = (body: number): HairStyle => (body < 0.5 ? 'crop' : 'long');

interface Shell {
  front: number; side: number; back: number; // polar extent (fraction of PI) of the hairline
  len: number; sideLen: number; frontLen?: number; // drape below the hairline, in head radii
  locks: number; lockAmp: number; // number of locks around the head, tip length in head radii
  sweep?: number; volume?: number; flare?: number;
}
const SHELLS: Record<Exclude<HairStyle, 'none'>, Shell> = {
  crop: { front: 0.3, side: 0.5, back: 0.62, len: 0.1, sideLen: 0, locks: 22, lockAmp: 0.16, volume: 0.1 },
  swept: { front: 0.3, side: 0.53, back: 0.64, len: 0.2, sideLen: 0.12, locks: 16, lockAmp: 0.22, sweep: 0.09, volume: 0.14 },
  spiky: { front: 0.28, side: 0.5, back: 0.6, len: 0.05, sideLen: 0, locks: 26, lockAmp: 0.12, volume: 0.06 },
  bob: { front: 0.33, side: 0.55, back: 0.62, len: 0.75, sideLen: 0.65, frontLen: 0, locks: 30, lockAmp: 0.12, sweep: 0.05, volume: 0.12, flare: 0.1 },
  long: { front: 0.32, side: 0.55, back: 0.62, len: 1.7, sideLen: 1.2, frontLen: 0, locks: 26, lockAmp: 0.22, sweep: 0.06, volume: 0.12, flare: 0.05 },
  pony: { front: 0.32, side: 0.56, back: 0.63, len: 0, sideLen: 0, locks: 34, lockAmp: 0.08, sweep: 0.04, volume: 0.05 },
  bun: { front: 0.32, side: 0.56, back: 0.63, len: 0, sideLen: 0, locks: 34, lockAmp: 0.08, volume: 0.05 },
};

export function hairGeometries(style: HairStyle, hr: number, hy: number, smooth = true): THREE.BufferGeometry[] {
  if (style === 'none') return [];
  const out = [shell(SHELLS[style], hr, hy, smooth)];
  if (style === 'pony') out.push(tail(hr, hy, smooth));
  if (style === 'bun') {
    const b = new THREE.SphereGeometry(hr * 0.36, smooth ? 18 : 8, smooth ? 12 : 6);
    b.scale(1, 0.9, 0.95);
    b.translate(0, hy + hr * 0.78, hr * 0.42);
    out.push(b);
  }
  if (style === 'spiky') {
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, pol = 0.22 + (i % 2) * 0.16;
      const dir = new THREE.Vector3(Math.sin(a) * Math.sin(pol * Math.PI), Math.cos(pol * Math.PI), Math.cos(a) * Math.sin(pol * Math.PI) * 0.9 + 0.25).normalize();
      const c = new THREE.ConeGeometry(hr * 0.2, hr * 0.55, smooth ? 8 : 4);
      c.translate(0, hr * 0.27, 0);
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      c.translate(dir.x * hr * 0.85, hy + dir.y * hr * 0.85, dir.z * hr * 0.85);
      out.push(c);
    }
  }
  return out;
}

function shell(o: Shell, hr: number, hy: number, smooth: boolean): THREE.BufferGeometry {
  const cols = smooth ? Math.max(48, o.locks * 4) : o.locks * 2, rows = smooth ? 22 : 7;
  const R = hr * 1.075;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    for (let k = 0; k < cols; k++) {
      const ph = (k / cols) * Math.PI * 2; // 0 = back (+z), PI = front (-z)
      const c = Math.cos(ph), sn = Math.sin(ph);
      const wb = Math.max(0, c) ** 2, wf = Math.max(0, -c) ** 2, ws = sn * sn;
      const pol = (o.back * wb + o.front * wf + o.side * ws + (o.sweep ?? 0) * sn * Math.max(0, -c)) * Math.PI;
      const drape = (o.len * wb + o.sideLen * ws + (o.frontLen ?? 0) * wf) * hr;
      // pointed locks: triangle wave around the head, stronger on the fringe
      const tri = Math.abs(((ph * o.locks) / (Math.PI * 2) + 0.5) % 1 - 0.5) * 2; // 0 at lock centre
      const tip = (1 - tri) ** 1.6 * o.lockAmp * hr * (0.6 + 0.4 * wf + (drape > 0 ? 0.6 : 0));
      const arc = pol * R + drape + tip;
      const s = u * arc;
      const p = Math.min(s / R, pol);
      const below = Math.max(0, s - pol * R);
      const vol = 1 + (o.volume ?? 0) * Math.cos(p) ** 2 + (o.flare ?? 0) * (below / hr) * 0.5;
      const tuck = 1 - 0.07 * THREE.MathUtils.smoothstep(u, 0.8, 1); // rim curls toward the head
      const rr = (R * Math.sin(p) + (drape > 0 ? below * 0.08 : 0)) * vol * tuck;
      const y = hy + R * Math.cos(p) * (1 + (o.volume ?? 0) * 0.5) - below;
      pos.push(sn * rr, i === 0 ? y + hr * 0.04 : y, c * rr + hr * 0.04 * (1 - p / Math.PI));
    }
  }
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) {
    const a = i * cols + k, b = i * cols + ((k + 1) % cols), c = a + cols, d = b + cols;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Ponytail: tapered tube along a curve from the back of the head. */
function tail(hr: number, hy: number, smooth: boolean): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, hy + hr * 0.35, hr * 0.92),
    new THREE.Vector3(0, hy + hr * 0.25, hr * 1.3),
    new THREE.Vector3(0, hy - hr * 0.4, hr * 1.38),
    new THREE.Vector3(0, hy - hr * 1.2, hr * 1.2),
  ]);
  const n = smooth ? 20 : 6, m = smooth ? 12 : 5;
  const pos: number[] = [];
  const idx: number[] = [];
  const fr = curve.computeFrenetFrames(n, false);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = curve.getPointAt(u);
    const r = hr * (0.12 + 0.2 * Math.sin(Math.min(1, u * 1.3) * Math.PI) ** 0.8) * (1 - u * 0.6) + (i === n ? -hr * 0.1 : 0);
    for (let k = 0; k < m; k++) {
      const a = (k / m) * Math.PI * 2;
      const v = fr.normals[i].clone().multiplyScalar(Math.cos(a) * r).addScaledVector(fr.binormals[i], Math.sin(a) * r);
      pos.push(p.x + v.x, p.y + v.y, p.z + v.z);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
    const a = i * m + k, b = i * m + ((k + 1) % m), c = a + m, d = b + m;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
