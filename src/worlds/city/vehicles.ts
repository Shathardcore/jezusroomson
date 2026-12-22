/**
 * City vehicles: seven kinds (sedan, hatch, taxi, sport, van, pickup, bus), each with its own size,
 * weight, handling and seats. `Vehicle` is a small rigid body on the XZ plane (world velocity + yaw
 * rate), so cars can drift, push each other, spin out and take damage. Faces -Z, origin on the ground.
 *
 * Seats: 0 = driver, then passengers (others sit there only by walking up and pressing the seat key),
 * and one `pet` seat per vehicle (pets come with the shops in the economy block).
 */
import * as THREE from 'three';
import { mat } from '@/engine/build';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

// ---------------------------------------------------------------------------------------------
// Car bodies: side profiles (f = metres towards the nose, y = height) extruded across the width with
// rounded edges, wheel arches cut into the sills, a glasshouse of pillars + panes, lights, grille,
// mirrors, door seams. Built once per kind into a few merged geometries (one per material), so a car
// costs about a dozen draw calls however detailed it is.
// ---------------------------------------------------------------------------------------------
type PCmd = [number, number] | [number, number, number, number];
type Bucket = 'paint' | 'trim' | 'glass' | 'dglass' | 'seat' | 'chrome' | 'white' | 'sign' | 'fTrim' | 'fHead' | 'bTrim' | 'bTail' | 'plate';
interface Template { geo: Partial<Record<Bucket, THREE.BufferGeometry>>; wr: number; wz: number[]; wx: number }
const TEMPLATES = new Map<VKind, Template>();
const ZV = new THREE.Vector3(0, 0, 1);

class Kit {
  parts = new Map<Bucket, THREE.BufferGeometry[]>();
  add(b: Bucket, g: THREE.BufferGeometry): void {
    let l = this.parts.get(b);
    if (!l) this.parts.set(b, (l = []));
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((n.attributes.position.count) * 2), 2));
    n.clearGroups();
    l.push(n);
  }
  /** rounded box at (x, y, f) — f is towards the nose (world z = -f) */
  box(b: Bucket, w: number, h: number, d: number, x: number, y: number, f: number, r = 0, rx = 0, ry = 0): void {
    const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)) : new THREE.BoxGeometry(w, h, d);
    g.rotateX(rx); g.rotateY(ry);
    g.translate(x, y, -f);
    this.add(b, g);
  }
  /** square rod between two points (x, y, f) */
  rod(b: Bucket, p: [number, number, number], q: [number, number, number], t: number, t2 = t): void {
    const a = new THREE.Vector3(p[0], p[1], -p[2]), c = new THREE.Vector3(q[0], q[1], -q[2]);
    const d = c.clone().sub(a), len = d.length();
    const g = new THREE.BoxGeometry(t, t2, len);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ZV, d.normalize()));
    g.translate((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2);
    this.add(b, g);
  }
  /** flat pane through four (x, y, f) corners */
  quad(b: Bucket, pts: [number, number, number][]): void {
    const v = pts.map(([x, y, f]) => [x, y, -f]);
    const pos = [...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    this.add(b, g);
  }
  /** side-profile polygon (f, y) as a flat pane on the side at x */
  pane(b: Bucket, pts: [number, number][], x: number): void {
    const s = new THREE.Shape(pts.map(([f, y]) => new THREE.Vector2(f, y)));
    const g = new THREE.ShapeGeometry(s);
    g.rotateY(Math.PI / 2); // shape x (f) → world z = -f, normal → +x
    g.translate(x, 0, 0);
    this.add(b, g);
  }
  /** side profile extruded across the width `w` with rounded edges */
  slab(b: Bucket, shape: THREE.Shape, w: number, bev: number, x = 0): void {
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, w - 2 * bev), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 3, curveSegments: 10 });
    g.translate(0, 0, -(w - 2 * bev) / 2);
    g.rotateY(Math.PI / 2);
    g.translate(x, 0, 0);
    this.add(b, g);
  }
  build(): Template['geo'] {
    const out: Template['geo'] = {};
    for (const [b, l] of this.parts) { const m = mergeGeometries(l, false); if (m) { m.computeBoundingSphere(); out[b] = m; } }
    return out;
  }
}

/** Lower body: along the bottom from the tail (f0) to the nose (f1) with wheel arches, then `top` from the nose back over the top. */
function lowerShape(f0: number, f1: number, bottom: number, wr: number, arches: number[], top: PCmd[]): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(f0, bottom);
  const r = wr + 0.09;
  for (const a of [...arches].sort((p, q) => p - q)) {
    const k = Math.asin(THREE.MathUtils.clamp((bottom - wr) / r, -1, 1));
    s.lineTo(a - r * Math.cos(k), bottom);
    s.absarc(a, wr, r, Math.PI - k, k, true);
  }
  s.lineTo(f1, bottom);
  for (const c of top) if (c.length === 2) s.lineTo(c[0], c[1]); else s.quadraticCurveTo(c[0], c[1], c[2], c[3]);
  s.closePath();
  return s;
}
const polyShape = (pts: [number, number][]) => new THREE.Shape(pts.map(([f, y]) => new THREE.Vector2(f, y)));

/**
 * Glasshouse: windshield base A0 → top A1, roof to R1, rear glass top R1 → base R0 (all (f, y)), width cw.
 * Pillars + roof in paint, panes in glass (see-through, so passengers show), a B pillar at fb.
 */
function cabin(k: Kit, cw: number, A0: [number, number], A1: [number, number], R1: [number, number], R0: [number, number], fb: number | null, glass: Bucket = 'glass'): void {
  const hw = cw / 2, t = 0.07;
  // roof panel: a thin slab following the roof line with a soft crown
  const rs = new THREE.Shape();
  rs.moveTo(A1[0] + 0.06, A1[1] - 0.05);
  rs.quadraticCurveTo((A1[0] + R1[0]) / 2, Math.max(A1[1], R1[1]) + 0.06, R1[0] - 0.06, R1[1] - 0.05);
  rs.lineTo(R1[0] - 0.02, R1[1] - 0.1);
  rs.lineTo(A1[0] + 0.02, A1[1] - 0.1);
  rs.closePath();
  k.slab('paint', rs, cw + 0.04, 0.035);
  for (const s of [-1, 1]) {
    const x = s * (hw - t / 2);
    k.rod('paint', [x, A0[1], A0[0]], [x, A1[1] - 0.04, A1[0]], t, 0.09);
    k.rod('paint', [x, R0[1], R0[0]], [x, R1[1] - 0.04, R1[0]], t, 0.12);
    if (fb !== null) {
      const yb = A1[1] + ((R1[1] - A1[1]) * (A1[0] - fb)) / Math.max(0.01, A1[0] - R1[0]);
      k.rod('trim', [x, A0[1], fb], [x, yb - 0.05, fb], t + 0.005, 0.1);
    }
    // side window: the outline inset from the pillars
    const i = 0.06;
    const ys = Math.min(A0[1], R0[1]) + 0.03;
    const fa = A0[0] - (A0[0] - A1[0]) * 0.08, fr = R0[0] + (R1[0] - R0[0]) * 0.08;
    k.pane(glass, [[fa - i, ys], [A1[0] - i * 0.5, A1[1] - 0.08], [R1[0] + i * 0.5, R1[1] - 0.08], [fr + i, ys]], s * (hw - 0.01));
  }
  // windshield + rear glass
  const g = hw - 0.05;
  k.quad(glass, [[-g, A0[1], A0[0]], [g, A0[1], A0[0]], [g, A1[1] - 0.05, A1[0]], [-g, A1[1] - 0.05, A1[0]]]);
  k.quad(glass, [[-g, R0[1], R0[0]], [-g, R1[1] - 0.05, R1[0]], [g, R1[1] - 0.05, R1[0]], [g, R0[1], R0[0]]]);
  // wipers + mirrors
  for (const s of [-1, 1]) {
    k.rod('trim', [s * 0.05, A0[1] + 0.03, A0[0] - 0.04], [s * 0.55, A0[1] + 0.06, A0[0] - 0.1], 0.025);
    k.box('paint', 0.18, 0.12, 0.1, s * (hw + 0.12), A0[1] + 0.08, A0[0] - 0.12, 0.04);
    k.box('glass', 0.012, 0.08, 0.07, s * (hw + 0.215), A0[1] + 0.08, A0[0] - 0.12);
  }
}

/** Lights, grille, bumpers, plates, sills, seams: the common dress of a body. */
function dress(k: Kit, o: { L: number; W: number; f1: number; f0: number; yl: number; hw: number; yb: number; sill: number; arches: number[]; wr: number; seams: number[]; ys: [number, number]; grille?: boolean; round?: boolean }): void {
  const { W, f1, f0, yl, hw, yb } = o;
  for (const s of [-1, 1]) {
    // headlights: a lens in a dark bezel, a little wrapped round the corner
    k.box('fTrim', 0.5, 0.2, 0.08, s * hw, yl, f1 - 0.01, 0.04);
    if (o.round) k.box('fHead', 0.22, 0.22, 0.06, s * hw, yl, f1 + 0.02, 0.1);
    else k.box('fHead', 0.42, 0.13, 0.06, s * hw, yl, f1 + 0.02, 0.05);
    k.box('fHead', 0.1, 0.05, 0.05, s * (hw - 0.05), yl - 0.15, f1 + 0.01, 0.02); // fog/indicator
    // tail lights
    k.box('bTrim', 0.46, 0.18, 0.07, s * (hw + 0.02), yl + 0.04, f0 + 0.01, 0.04);
    k.box('bTail', 0.4, 0.12, 0.06, s * (hw + 0.02), yl + 0.04, f0 - 0.02, 0.04);
  }
  if (o.grille !== false) {
    k.box('fTrim', hw * 2 - 0.45, 0.2, 0.07, 0, yl - 0.03, f1, 0.05);
    for (let i = -2; i <= 2; i++) k.box('chrome', 0.03, 0.14, 0.04, i * ((hw * 2 - 0.6) / 5), yl - 0.03, f1 + 0.03);
  }
  // bumpers
  k.box('fTrim', W + 0.04, 0.2, 0.22, 0, yb, f1 - 0.04, 0.08);
  k.box('bTrim', W + 0.04, 0.2, 0.22, 0, yb, f0 + 0.04, 0.08);
  k.box('plate', 0.46, 0.12, 0.02, 0, yb + 0.02, f1 + 0.075);
  k.box('plate', 0.46, 0.12, 0.02, 0, yb + 0.16, f0 - 0.04);
  // sills between the arches, door seams and handles
  const [ra, fa] = [Math.min(...o.arches), Math.max(...o.arches)];
  const r = o.wr + 0.12;
  for (const s of [-1, 1]) {
    k.box('trim', 0.05, 0.09, fa - ra - 2 * r, s * (W / 2 + 0.005), o.sill, (ra + fa) / 2);
    for (const f of o.seams) k.box('trim', 0.012, o.ys[1] - o.ys[0], 0.014, s * (W / 2 + 0.004), (o.ys[0] + o.ys[1]) / 2, f);
    for (const f of o.seams.slice(0, -1)) k.box('chrome', 0.03, 0.035, 0.14, s * (W / 2 + 0.012), o.ys[1] - 0.08, f - 0.22, 0.012);
  }
}

function template(kind: VKind): Template {
  let t = TEMPLATES.get(kind);
  if (t) return t;
  const d = VDEFS[kind], L = d.len, W = d.wid, k = new Kit();
  const h = L / 2;
  let wr = 0.37, wz = [-1.3, 1.35], wx = W / 2 - 0.02;
  const arch = (zs: number[]) => zs.map((z) => -z);
  switch (kind) {
    case 'sedan': case 'taxi': {
      const A = arch(wz);
      k.slab('paint', lowerShape(-h, h, 0.26, wr, A, [[h, 0.5], [h + 0.04, 0.68, h - 0.12, 0.8], [h - 0.6, 0.9], [0.78, 0.98], [-1.42, 0.98], [-h + 0.25, 0.97], [-h - 0.02, 0.92, -h - 0.02, 0.72], [-h, 0.45]]), W, 0.12);
      cabin(k, 1.56, [0.78, 0.98], [0.0, 1.5], [-0.92, 1.5], [-1.42, 0.98], -0.42);
      k.box('seat', 1.5, 0.36, 0.55, 0, 0.92, -0.85, 0.08);
      k.box('seat', 1.5, 0.3, 0.12, 0, 0.98, 0.05, 0.05);
      dress(k, { L, W, f1: h, f0: -h, yl: 0.72, hw: 0.62, yb: 0.42, sill: 0.33, arches: A, wr, seams: [0.66, -0.42, -1.3], ys: [0.42, 0.95] });
      if (kind === 'taxi') {
        k.box('sign', 0.62, 0.2, 0.28, 0, 1.63, -0.45, 0.06);
        for (const s of [-1, 1]) for (let i = 0; i < 9; i++) k.box(i % 2 ? 'white' : 'trim', 0.012, 0.09, 0.28, s * (W / 2 + 0.006), 0.78, 1.1 - i * 0.28);
      }
      break;
    }
    case 'hatch': {
      wr = 0.33; wz = [-1.0, 1.0];
      const A = arch(wz);
      k.slab('paint', lowerShape(-h, h, 0.24, wr, A, [[h, 0.48], [h + 0.04, 0.66, h - 0.12, 0.78], [h - 0.5, 0.86], [0.78, 0.94], [-1.42, 0.98], [-h - 0.02, 1.0, -h - 0.02, 0.82], [-h, 0.42]]), W, 0.12);
      cabin(k, 1.46, [0.78, 0.94], [0.12, 1.48], [-1.2, 1.48], [-1.5, 0.98], -0.3);
      dress(k, { L, W, f1: h, f0: -h, yl: 0.68, hw: 0.56, yb: 0.38, sill: 0.3, arches: A, wr, seams: [0.62, -0.3, -1.2], ys: [0.4, 0.92], round: true });
      break;
    }
    case 'sport': {
      wr = 0.36; wz = [-1.35, 1.4];
      const A = arch(wz);
      k.slab('paint', lowerShape(-h, h, 0.22, wr, A, [[h, 0.38], [h + 0.06, 0.52, h - 0.2, 0.62], [0.5, 0.78], [0.05, 0.8], [-0.5, 0.8], [-1.2, 0.84], [-h + 0.15, 0.86], [-h - 0.02, 0.84, -h - 0.02, 0.62], [-h, 0.38]]), W, 0.14);
      // side scoops + a ducktail
      for (const s of [-1, 1]) k.box('trim', 0.03, 0.16, 0.5, s * (W / 2 + 0.002), 0.55, -0.85, 0.04);
      k.box('paint', W - 0.3, 0.06, 0.3, 0, 0.9, -h + 0.18, 0.03, -0.12);
      // open top: windshield in a thin frame, roll hoop, seats
      const g = 0.7;
      k.quad('glass', [[-g, 0.8, 0.12], [g, 0.8, 0.12], [g, 1.12, -0.12], [-g, 1.12, -0.12]]);
      k.rod('trim', [-g - 0.03, 1.13, -0.13], [g + 0.03, 1.13, -0.13], 0.06);
      for (const s of [-1, 1]) { k.rod('trim', [s * (g + 0.03), 0.8, 0.13], [s * (g + 0.03), 1.13, -0.13], 0.05); k.box('paint', 0.18, 0.1, 0.09, s * (W / 2 + 0.08), 0.86, 0.0, 0.04); }
      k.box('seat', 1.5, 0.3, 0.12, 0, 0.84, -0.75, 0.05);
      for (const s of [-1, 1]) k.box('seat', 0.6, 0.5, 0.12, s * 0.4, 0.98, -0.62, 0.06);
      for (const s of [-1, 1]) k.rod('trim', [s * 0.62, 0.8, -0.85], [s * 0.62, 1.12, -0.85], 0.08);
      k.rod('trim', [-0.62, 1.12, -0.85], [0.62, 1.12, -0.85], 0.08);
      // wing on struts
      k.box('trim', 1.7, 0.05, 0.34, 0, 1.06, -1.95, 0.02);
      for (const s of [-1, 1]) k.box('trim', 0.06, 0.2, 0.1, s * 0.6, 0.94, -1.95);
      for (const s of [-1, 1]) k.box('white', 0.2, 0.012, L - 0.9, s * 0.2, 0.805, 0.05);
      dress(k, { L, W, f1: h, f0: -h, yl: 0.5, hw: 0.64, yb: 0.32, sill: 0.28, arches: A, wr, seams: [0.4, -0.55], ys: [0.36, 0.74], grille: false });
      k.box('fTrim', 1.0, 0.1, 0.06, 0, 0.3, h + 0.02, 0.03);
      break;
    }
    case 'van': {
      wr = 0.38; wz = [-1.45, 1.45];
      const A = arch(wz);
      k.slab('paint', lowerShape(-h, h, 0.3, wr, A, [[h, 0.5], [h + 0.05, 0.95, h - 0.2, 1.05], [1.6, 1.8], [1.45, 2.0, 1.2, 2.02], [-h + 0.12, 2.02], [-h - 0.02, 2.0, -h, 1.86], [-h, 0.5]]), W, 0.14);
      k.quad('dglass', [[-0.86, 1.1, h - 0.24], [0.86, 1.1, h - 0.24], [0.86, 1.86, 1.62], [-0.86, 1.86, 1.62]].map(([x, y, f]) => [x, y, f + 0.03]) as [number, number, number][]);
      for (const s of [-1, 1]) {
        k.pane('dglass', [[h - 0.32, 1.15], [1.62, 1.82], [0.95, 1.82], [0.95, 1.15]], s * (W / 2 + 0.006));
        k.pane('dglass', [[0.55, 1.25], [0.55, 1.8], [-1.6, 1.8], [-1.6, 1.25]], s * (W / 2 + 0.006));
        k.box('white', 0.012, 0.1, L - 0.4, s * (W / 2 + 0.008), 0.98, 0);
      }
      for (const s of [-1, 1]) k.quad('dglass', [[s * 0.1, 1.3, -h - 0.02], [s * 0.8, 1.3, -h - 0.02], [s * 0.8, 1.82, -h - 0.02], [s * 0.1, 1.82, -h - 0.02]]);
      for (const s of [-1, 1]) k.box('paint', 0.2, 0.16, 0.1, s * (W / 2 + 0.12), 1.3, h - 0.45, 0.04);
      k.rod('trim', [0, 1.0, -h - 0.04], [0, 1.85, -h - 0.04], 0.02);
      dress(k, { L, W, f1: h, f0: -h, yl: 0.8, hw: 0.68, yb: 0.45, sill: 0.36, arches: A, wr, seams: [0.92, -0.3, -0.35], ys: [0.45, 1.85] });
      break;
    }
    case 'pickup': {
      wr = 0.41; wz = [-1.4, 1.4];
      const A = arch(wz);
      k.slab('paint', lowerShape(-h, h, 0.36, wr, A, [[h, 0.56], [h + 0.04, 0.88, h - 0.12, 0.98], [h - 0.5, 1.04], [0.62, 1.08], [-h + 0.05, 1.08], [-h, 0.56]]), W, 0.12);
      // cab
      k.slab('paint', polyShape([[0.62, 1.07], [0.3, 1.83], [-0.92, 1.85], [-0.98, 1.07]]), 1.72, 0.07);
      k.quad('dglass', [[-0.74, 1.14, 0.58], [0.74, 1.14, 0.58], [0.74, 1.76, 0.33], [-0.74, 1.76, 0.33]].map(([x, y, f]) => [x, y, f + 0.012]) as [number, number, number][]);
      k.quad('dglass', [[-0.7, 1.2, -0.99], [-0.7, 1.74, -0.99], [0.7, 1.74, -0.99], [0.7, 1.2, -0.99]]);
      for (const s of [-1, 1]) {
        k.pane('dglass', [[0.5, 1.15], [0.28, 1.74], [-0.85, 1.75], [-0.87, 1.15]], s * 0.865);
        // bed walls + top rails
        k.box('paint', 0.08, 0.36, 2.0, s * (W / 2 - 0.04), 1.25, -1.25, 0.03);
        k.box('trim', 0.1, 0.04, 2.0, s * (W / 2 - 0.04), 1.44, -1.25, 0.02);
      }
      k.box('paint', W - 0.04, 0.36, 0.08, 0, 1.25, -h + 0.06, 0.03);
      k.box('trim', 1.72, 0.05, 2.0, 0, 1.1, -1.25);
      k.box('chrome', 1.4, 0.05, 0.05, 0, 1.92, -0.3); // roof lamp bar
      for (let i = -1; i <= 1; i++) k.box('fHead', 0.16, 0.08, 0.06, i * 0.4, 1.92, -0.25, 0.03);
      for (const s of [-1, 1]) k.box('paint', 0.2, 0.16, 0.1, s * 1.02, 1.32, 0.45, 0.04);
      dress(k, { L, W, f1: h, f0: -h, yl: 0.82, hw: 0.64, yb: 0.5, sill: 0.42, arches: A, wr, seams: [0.55, -0.95], ys: [0.55, 1.05] });
      break;
    }
    case 'bus': {
      wr = 0.5; wz = [-2.9, 2.7]; wx = W / 2 - 0.08;
      const A = arch(wz);
      k.slab('paint', lowerShape(-h, h, 0.38, wr, A, [[h, 0.6], [h + 0.04, 2.65], [h + 0.02, 2.85, h - 0.25, 2.88], [-h + 0.25, 2.88], [-h - 0.02, 2.85, -h, 2.65], [-h, 0.6]]), W, 0.16);
      k.quad('dglass', [[-1.08, 1.2, h + 0.045], [1.08, 1.2, h + 0.045], [1.08, 2.45, h + 0.045], [-1.08, 2.45, h + 0.045]]);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) { const f = 3.0 - i * 1.22; k.pane('dglass', [[f, 1.55], [f, 2.5], [f - 1.1, 2.5], [f - 1.1, 1.55]], s * (W / 2 + 0.006)); }
        k.box('white', 0.012, 0.16, L - 0.5, s * (W / 2 + 0.008), 1.25, 0);
        k.box('paint', 0.2, 0.3, 0.1, s * (W / 2 + 0.16), 2.2, h - 0.2, 0.04);
      }
      k.box('trim', 0.03, 1.9, 1.0, W / 2 + 0.01, 1.4, 3.3); // door
      k.box('trim', 1.6, 0.28, 0.06, 0, 2.65, h + 0.05, 0.03);
      k.box('sign', 1.4, 0.18, 0.04, 0, 2.65, h + 0.08);
      k.box('trim', 1.9, 0.08, 1.2, 0, 2.95, -1.5, 0.03); // roof unit
      dress(k, { L, W, f1: h, f0: -h, yl: 0.85, hw: 0.88, yb: 0.52, sill: 0.45, arches: A, wr, seams: [3.8, 2.8], ys: [0.6, 2.6] });
      break;
    }
  }
  t = { geo: k.build(), wr, wz, wx };
  TEMPLATES.set(kind, t);
  return t;
}

const glassM = new THREE.MeshPhysicalMaterial({ color: 0x1e2a38, roughness: 0.06, metalness: 0.3, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
const darkGlass = new THREE.MeshStandardMaterial({ color: 0x141c26, roughness: 0.12, metalness: 0.5, side: THREE.DoubleSide });
const headM = mat(0xfff2c0, { emissive: 0xffe8b0, emissiveIntensity: 3 }, false);
const trimM = mat(0x15181f, { roughness: 0.6 });
const seatM = mat(0x2a2a30, { roughness: 0.9 });
const tireM = mat(0x17191d, { roughness: 0.92 });
const rimM = mat(0xb8bcc8, { metalness: 0.9, roughness: 0.3 });
const chromeM = mat(0xd8dce6, { metalness: 1, roughness: 0.15 }, false);
const whiteM = mat(0xf2f0ea, { roughness: 0.5 }, false);
const plateM = mat(0xeeeef2, { roughness: 0.5, emissive: 0x303030, emissiveIntensity: 0.3 }, false);
const signM = mat(0xffffff, { emissive: 0xfff0c0, emissiveIntensity: 1.2 }, false);
const busSignM = mat(0x101010, { emissive: 0xffa020, emissiveIntensity: 1.5 }, false);
export const charM = mat(0x1a1614, { roughness: 1, metalness: 0.2 });

/** Paint is shared per colour (cached), so 20 cars of 10 colours cost 10 materials. */
const paintOf = (c: number) => {
  // light paints (white, silver, yellow) blew out under the sun + bloom: keep them satin, not mirror
  const l = new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l;
  return l > 0.55
    ? mat(c, { roughness: 0.42, metalness: 0.15, physical: true, clearcoat: 0.5, clearcoatRoughness: 0.3 } as never)
    : mat(c, { roughness: 0.3, metalness: 0.45, physical: true, clearcoat: 1, clearcoatRoughness: 0.1 } as never);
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
  const tp = template(kind);
  const paint = paintOf(kind === 'taxi' ? 0xf2c230 : color);
  const brake = mat(0xff2020, { emissive: 0xff1010, emissiveIntensity: 1 }, false);
  const glass: THREE.Mesh[] = [];
  const front: THREE.Object3D[] = [], back: THREE.Object3D[] = [];
  const MATS: Record<Bucket, THREE.Material> = {
    paint, trim: trimM, glass: glassM, dglass: darkGlass, seat: seatM, chrome: chromeM, white: whiteM,
    sign: kind === 'bus' ? busSignM : signM, fTrim: trimM, fHead: headM, bTrim: trimM, bTail: brake, plate: plateM,
  };
  for (const [b, g] of Object.entries(tp.geo) as [Bucket, THREE.BufferGeometry][]) {
    const m = new THREE.Mesh(g, MATS[b]);
    m.castShadow = b === 'paint';
    m.receiveShadow = b === 'paint';
    body.add(m);
    if (b === 'glass' || b === 'dglass') { glass.push(m); m.renderOrder = 1; }
    if (b === 'fTrim' || b === 'fHead') front.push(m);
    if (b === 'bTrim' || b === 'bTail') back.push(m);
  }
  const [tyreGeo, rimGeo] = wheelGeos(tp.wr);
  const wheels: THREE.Mesh[] = [];
  const fr: THREE.Group[] = [];
  for (const z of tp.wz) for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(s * tp.wx, tp.wr, z);
    root.add(g);
    const w = new THREE.Mesh(tyreGeo, tireM);
    w.castShadow = true;
    const r = new THREE.Mesh(rimGeo, RIM_M[rim] ?? rimM);
    r.scale.x = s; // dish faces outwards on both sides
    w.add(r);
    g.add(w);
    wheels.push(w);
    if (z < 0) fr.push(g);
  }
  return { root, body, wheels, front: fr, brake, paint, glass, ends: [front, back], wr: tp.wr };
}
const wheelCache = new Map<number, [THREE.BufferGeometry, THREE.BufferGeometry]>();
/** Tyre: rounded lathe profile with a sidewall bulge. Rim: dished disc, five spokes, hub cap (one merged geometry). */
function wheelGeos(r: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  let g = wheelCache.get(r);
  if (g) return g;
  const w = 0.27, ri = r * 0.66;
  const prof: THREE.Vector2[] = [];
  const n = 6;
  prof.push(new THREE.Vector2(ri, -w / 2));
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI / 2; prof.push(new THREE.Vector2(r - 0.06 + Math.cos(a) * 0.06, -w / 2 + 0.06 + Math.sin(a) * 0.06)); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; prof.push(new THREE.Vector2(r - 0.06 + Math.cos(a) * 0.06, w / 2 - 0.06 + Math.sin(a) * 0.06)); }
  prof.push(new THREE.Vector2(ri, w / 2));
  const tyre = new THREE.LatheGeometry(prof, 22).rotateZ(Math.PI / 2);
  const parts: THREE.BufferGeometry[] = [];
  const P = (geo: THREE.BufferGeometry) => { const q = geo.index ? geo.toNonIndexed() : geo; q.deleteAttribute('uv'); parts.push(q); };
  P(new THREE.CylinderGeometry(ri, ri, 0.04, 22).rotateZ(Math.PI / 2).translate(0.07, 0, 0)); // dish
  P(new THREE.TorusGeometry(ri - 0.01, 0.025, 6, 22).rotateY(Math.PI / 2).translate(0.11, 0, 0)); // lip
  for (let i = 0; i < 5; i++) {
    const s = new THREE.BoxGeometry(0.05, ri * 0.92, 0.07).translate(0, ri * 0.46, 0).rotateX((i / 5) * Math.PI * 2).translate(0.11, 0, 0);
    P(s);
  }
  P(new THREE.CylinderGeometry(ri * 0.3, ri * 0.34, 0.08, 12).rotateZ(Math.PI / 2).translate(0.12, 0, 0)); // hub
  const rimG = mergeGeometries(parts, false)!;
  rimG.computeVertexNormals();
  wheelCache.set(r, (g = [tyre, rimG]));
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
      this.vy -= 17 * dt;
      this.y += this.vy * dt;
      if (this.y <= g) {
        // impact = falling speed relative to the ground's own slope under the car (landing on a downhill is soft)
        const gs = (gf(this.x + this.vx * 0.05, this.z + this.vz * 0.05, this.y + 0.7) - g) / 0.05;
        this.landed = Math.max(0, Math.min(-this.vy, gs - this.vy));
        this.y = g; this.vy = 0; this.air = false;
      }
    } else if (g < this.y - 0.3 && this.vy > -1) {
      // the ground fell away under a moving car: airborne with the speed it had going up (a ramp lip kicks a bit)
      this.air = true;
      if (this.vy > 1) this.vy *= 1.2;
    } else {
      // over a crest the street drops away faster than gravity can pull the car down: it leaves the ground
      // (no magnet: a fast car takes off from the top of a hill, a slow one rolls over it)
      const fall = this.y + this.vy * dt - 8.5 * dt * dt;
      if (dt > 0 && g < fall - 0.015 && Math.abs(this.speed) > 8) {
        this.air = true;
        this.vy -= 17 * dt;
        this.y = fall;
      } else {
        const nv = (g - this.y) / Math.max(dt, 1e-3);
        this.vy += (THREE.MathUtils.clamp(nv, -12, 16) - this.vy) * Math.min(1, dt * 30);
        this.y = g;
      }
    }
    // body pitch from the ground under the front and rear axles (in the air: nose follows the flight)
    const want = this.air
      ? THREE.MathUtils.clamp(Math.atan2(this.vy, Math.max(4, Math.abs(this.speed))) * 0.8, -0.5, 0.5)
      : Math.atan2(gf(this.x - s * hl, this.z - c * hl, this.y + 0.6) - gf(this.x + s * hl, this.z + c * hl, this.y + 0.6), hl * 2);
    this.slope += (want - this.slope) * Math.min(1, dt * (this.air ? 3 : 12));
  }

  /** Update the mesh (also used by AI traffic that moves the car itself). */
  /** Kinematic cars (AI traffic, mirrored cars): sit on the street and pitch with its slope. */
  hug(dt: number): void {
    const gf = Vehicle.ground;
    if (!gf) return;
    const g = gf(this.x, this.z, this.y + 0.5);
    this.y = dt > 0 && Math.abs(g - this.y) < 2 ? this.y + (g - this.y) * Math.min(1, dt * 20) : g;
    this.air = false; this.vy = 0;
    const s = Math.sin(this.heading), c = Math.cos(this.heading), hl = this.def.len * 0.4;
    const want = Math.atan2(gf(this.x - s * hl, this.z - c * hl, this.y + 0.6) - gf(this.x + s * hl, this.z + c * hl, this.y + 0.6), hl * 2);
    this.slope = dt > 0 ? this.slope + (want - this.slope) * Math.min(1, dt * 12) : want;
  }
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
