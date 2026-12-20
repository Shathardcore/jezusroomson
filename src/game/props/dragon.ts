/**
 * Procedural dragon mount in the classic's faceted low-poly look. Faces -Z.
 *
 * The body is ONE lofted, flat-shaded tube from snout to tail spade, rebuilt every frame from an
 * animated spine: the neck leans into turns, the head looks where you steer, the tail whips the other
 * way and waves. Wings are jointed (shoulder → elbow → wrist → three fingers) with a membrane
 * stretched between the bones; they beat with a fast downstroke, fold on the upstroke and spread
 * into a still glide when diving. The body bobs with each beat.
 *
 * `seat` = rider position in root space (includes the bob, read it after `flap`).
 * Per frame: `steer(turn, climb)` (optional, both about −1…1), then `flap(t, strength 0…1)`.
 */
import * as THREE from 'three';

export interface Dragon {
  root: THREE.Group;
  seat: THREE.Vector3;
  flap(t: number, strength: number): void;
  steer(turn: number, climb: number): void;
  roar(): void;
  /** Current downstroke push 0…1, for wing-beat audio. */
  readonly beat: number;
}

const V = THREE.Vector3;
const UP = new V(0, 1, 0);
const TAU = Math.PI * 2;

/** Triangle soup: first build records colours, later builds only overwrite positions. */
class Soup {
  geo = new THREE.BufferGeometry();
  private p: number[] = [];
  private c: number[] = [];
  private arr: Float32Array | null = null;
  private i = 0;
  private col = new THREE.Color();
  begin() { this.i = 0; }
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.ColorRepresentation, jitter = 0.07) {
    const A = this.arr;
    if (A) {
      let i = this.i;
      A[i++] = a.x; A[i++] = a.y; A[i++] = a.z; A[i++] = b.x; A[i++] = b.y; A[i++] = b.z; A[i++] = c.x; A[i++] = c.y; A[i++] = c.z;
      this.i = i;
      return;
    }
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    // per-face shade jitter: the faceted «hand-cut» look of the classic low-poly worlds
    this.col.set(color).multiplyScalar(1 + (Math.random() * 2 - 1) * jitter);
    for (let k = 0; k < 3; k++) this.c.push(this.col.r, this.col.g, this.col.b);
  }
  end() {
    if (this.arr) { (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; return; }
    this.arr = new Float32Array(this.p);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.arr, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    this.geo.boundingSphere = new THREE.Sphere(new V(), 16);
    this.p = []; this.c = [];
  }
}

/** Ring of `n` points around `P` (top first, then towards `side`). `ridge` lifts the top vertex. */
function ring(out: THREE.Vector3[], P: THREE.Vector3, T: THREE.Vector3, w: number, h: number, ridge = 1, keel = 1, upRef = UP) {
  const side = new V().crossVectors(upRef, T);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const up = new V().crossVectors(T, side).normalize();
  const n = out.length;
  for (let j = 0; j < n; j++) {
    const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a);
    const k = c > 0.99 ? ridge : c < -0.99 ? keel : 1;
    out[j].copy(P).addScaledVector(side, s * w).addScaledVector(up, c * h * k);
  }
}

/** Skin between two rings: outward-facing quads as two triangles. `shade(j)` picks a colour per strip. */
function skin(S: Soup, A: THREE.Vector3[], B: THREE.Vector3[], shade: (j: number) => THREE.ColorRepresentation) {
  const n = A.length;
  for (let j = 0; j < n; j++) {
    const j1 = (j + 1) % n, c = shade(j);
    S.tri(A[j], B[j], A[j1], c);
    S.tri(A[j1], B[j], B[j1], c);
  }
}

const mkRing = (n: number) => Array.from({ length: n }, () => new V());

/** Tapered prism between a and b (bones, legs, claws). */
const PR: Record<number, [THREE.Vector3[], THREE.Vector3[]]> = {};
const PT = new V(), PX = new V(1, 0, 0);
function prism(S: Soup, a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, color: THREE.ColorRepresentation, n = 4) {
  const [R1, R2] = (PR[n] ??= [mkRing(n), mkRing(n)]);
  PT.subVectors(b, a).normalize();
  const ref = Math.abs(PT.y) > 0.9 ? PX : UP;
  ring(R1, a, PT, r1, r1, 1, 1, ref);
  ring(R2, b, PT, r2, r2, 1, 1, ref);
  skin(S, R1, R2, () => color);
  caps(S, R1, R2, color);
}
function caps(S: Soup, A: THREE.Vector3[], B: THREE.Vector3[], color: THREE.ColorRepresentation) {
  for (let j = 1; j < A.length - 1; j++) { S.tri(A[0], A[j], A[j + 1], color); S.tri(B[0], B[j + 1], B[j], color); }
}

// spine nodes, snout → tail tip: [z, y, half-width, half-height]
const HEAD_N = 7; // 0..6 = head (moves rigidly around node 6)
const NODES: [number, number, number, number][] = [
  [-8.05, 0.6, 0.02, 0.02], [-7.9, 0.62, 0.17, 0.11], [-7.45, 0.69, 0.27, 0.18], [-6.95, 0.79, 0.36, 0.26],
  [-6.45, 0.9, 0.5, 0.37], [-6.0, 0.9, 0.47, 0.38], [-5.55, 0.78, 0.33, 0.34],
  [-4.9, 0.62, 0.34, 0.38], [-4.2, 0.47, 0.4, 0.44], [-3.5, 0.33, 0.5, 0.52], [-2.8, 0.2, 0.65, 0.63],
  [-2.0, 0.08, 0.86, 0.8], [-1.0, 0.04, 1.02, 0.9], [0.0, 0.04, 1.0, 0.86], [1.0, 0.02, 0.88, 0.76], [2.0, 0.0, 0.7, 0.62], [2.9, -0.02, 0.53, 0.49],
];
const TAIL0 = NODES.length;
for (let i = 1; i <= 15; i++) {
  const u = i / 15;
  NODES.push([2.9 + i * 0.52, -0.04 - u * 0.1, 0.5 * Math.pow(1 - u, 1.15) + 0.03, 0.46 * Math.pow(1 - u, 1.15) + 0.03]);
}
const NN = NODES.length;
const SIDES = 8;

export function makeDragon(scale = 0x2c3754, belly = 0xb98a5a, membrane = 0x86243f): Dragon {
  const root = new THREE.Group();
  root.name = 'dragon';
  const body = new THREE.Group();
  root.add(body);

  const scC = new THREE.Color(scale);
  const SC = scC.getHex(), SC_D = scC.clone().multiplyScalar(0.62).getHex();
  const SC_L2 = scC.clone().lerp(new THREE.Color(0x8aa0d0), 0.07).getHex();
  const BEL = belly, BEL_D = new THREE.Color(belly).multiplyScalar(0.8).getHex();
  const HORN = 0xe6d8b8, HORN_D = 0xb8a684;
  const memC = new THREE.Color(membrane);
  const MEM_A = memC.getHex(), MEM_B = memC.clone().multiplyScalar(0.82).getHex(), MEM_C = memC.clone().lerp(new THREE.Color(0xff8a6a), 0.15).getHex();

  const M_BODY = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.62, metalness: 0.18 });
  const M_MEM = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide, emissive: memC.clone().multiplyScalar(0.22) });
  const M_EYE = new THREE.MeshBasicMaterial({ color: 0xffc13a, toneMapped: false });
  const M_EMBER = new THREE.MeshBasicMaterial({ color: 0xff6a20, toneMapped: false });
  const mesh = (S: Soup, m: THREE.Material, p: THREE.Object3D = body) => {
    S.end();
    const o = new THREE.Mesh(S.geo, m);
    o.castShadow = true;
    o.frustumCulled = false;
    p.add(o);
    return o;
  };

  // ---------- static parts: legs, saddle ----------
  const legs = new Soup();
  for (const s of [-1, 1]) {
    // front legs, tucked under the chest
    const sh = new V(s * 0.6, -0.4, -1.7), el = new V(s * 0.72, -0.95, -1.35), pw = new V(s * 0.58, -1.08, -1.9);
    prism(legs, sh, el, 0.24, 0.16, SC, 5);
    prism(legs, el, pw, 0.15, 0.11, SC, 5);
    for (const c of [-1, 0, 1]) prism(legs, pw, pw.clone().add(new V(c * 0.08 + s * 0.03, -0.12, -0.22)), 0.045, 0.005, HORN, 3);
    // hind legs trail backwards like a diving bird's
    const hp = new V(s * 0.66, -0.2, 1.5), kn = new V(s * 0.8, -0.82, 1.1), an = new V(s * 0.66, -1.0, 2.05), ft = new V(s * 0.6, -1.02, 2.6);
    prism(legs, hp, kn, 0.38, 0.22, SC, 5);
    prism(legs, kn, an, 0.2, 0.12, SC, 5);
    prism(legs, an, ft, 0.12, 0.08, SC, 4);
    for (const c of [-1, 0, 1]) prism(legs, ft, ft.clone().add(new V(c * 0.09, -0.04, 0.28)), 0.05, 0.005, HORN, 3);
  }
  // saddle on a purple saddle cloth (the room's colours), with a brass pommel and a girth strap
  const sad = new Soup();
  {
    const bodyAt = (z: number) => {
      let i = 11;
      while (i < 16 && NODES[i + 1][0] < z) i++;
      const [z0, y0, w0, h0] = NODES[i], [z1, y1, w1, h1] = NODES[i + 1], u = (z - z0) / (z1 - z0);
      return [y0 + (y1 - y0) * u, w0 + (w1 - w0) * u, h0 + (h1 - h0) * u];
    };
    const FWD = new V(0, 0, 1);
    const R = [-1.75, -0.95, -0.15].map((z) => {
      const [y, w, h] = bodyAt(z), r = mkRing(SIDES);
      ring(r, new V(0, y, z), FWD, w * 1.05, h * 1.05, 1.2, 0.86);
      return r;
    });
    const cloth = (j: number) => (j === 5 || j === 2 ? 0xd9a43a : 0x4b2a78);
    for (let i = 0; i < 2; i++) {
      for (const j of [5, 6, 7, 0, 1, 2]) {
        const j1 = (j + 1) % SIDES;
        sad.tri(R[i][j], R[i + 1][j], R[i][j1], cloth(j));
        sad.tri(R[i][j1], R[i + 1][j], R[i + 1][j1], cloth(j));
      }
    }
    const A = mkRing(6), B = mkRing(6);
    ring(A, new V(0, 1.19, -1.5), FWD, 0.36, 0.08);
    ring(B, new V(0, 1.17, -0.45), FWD, 0.42, 0.08);
    skin(sad, A, B, () => 0x5a2e1c);
    caps(sad, A, B, 0x4a2416);
    prism(sad, new V(0, 1.2, -1.45), new V(0, 1.5, -1.58), 0.08, 0.055, 0xd9a43a, 5);
    prism(sad, new V(0, 1.2, -0.5), new V(0, 1.32, -0.42), 0.13, 0.13, 0x4a2416, 5);
    const st = mkRing(SIDES);
    const [y, w, h] = bodyAt(-0.95);
    ring(st, new V(0, y, -0.95), FWD, w * 1.07, h * 1.07, 1.2, 0.86);
    for (let k = 0; k < SIDES; k++) prism(sad, st[k], st[(k + 1) % SIDES], 0.05, 0.05, 0x2e160c, 4);
  }
  mesh(legs, M_BODY);
  mesh(sad, M_BODY);

  // ---------- animated body loft ----------
  const loft = new Soup();
  const P = NODES.map(([z, y]) => new V(0, y, z));
  const BASE = P.map((p) => p.clone());
  const T = P.map(() => new V());
  const rings = NODES.map(() => mkRing(SIDES));
  const head = new THREE.Group();
  body.add(head);
  const headQ = new THREE.Quaternion(), headE = new THREE.Euler(0, 0, 0, 'YXZ');
  const shadeBody = (i: number) => (j: number) => {
    // j: 0 top-right strip … 7 top-left; the two bottom strips are belly plates
    if (j === 3 || j === 4) return i < HEAD_N - 2 ? BEL_D : BEL;
    if (j === 7 || j === 0) return SC_D;
    return i % 2 ? SC : SC_L2;
  };
  const spikeAt = (i: number) => (i >= 7 && i < 11) || (i >= 14 && i < NN - 3);
  const tmpA = new V(), tmpB = new V(), tmpC = new V(), side = new V(), upv = new V();

  const buildLoft = () => {
    for (let i = 0; i < NN; i++) {
      T[i].subVectors(P[Math.min(NN - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      const [, , w, h] = NODES[i];
      ring(rings[i], P[i], T[i], w, h, i >= 7 ? 1.2 : 1.08, 0.86);
    }
    loft.begin();
    for (let i = 0; i < NN - 1; i++) skin(loft, rings[i], rings[i + 1], shadeBody(i));
    // dorsal spikes: little double-sided fins on the ridge (none under the saddle)
    for (let i = 0; i < NN - 2; i++) {
      if (!spikeAt(i)) continue;
      const a = rings[i][0], b = rings[i + 1][0];
      const hgt = i < 11 ? 0.3 : 0.42 * Math.pow(1 - (i - 14) / (NN - 14), 0.8) + 0.06;
      side.crossVectors(UP, T[i]).normalize();
      upv.crossVectors(T[i], side).normalize();
      tmpC.copy(a).addScaledVector(upv, hgt).addScaledVector(T[i], 0.32);
      loft.tri(a, tmpC, b, SC_D);
      loft.tri(b, tmpC, a, SC_D);
    }
    // tail spade: a flat diamond around the last nodes
    const L = NN - 3, tip = P[NN - 1];
    side.crossVectors(UP, T[L]).normalize();
    for (const s of [-1, 1]) {
      tmpA.copy(P[L]).addScaledVector(side, s * 0.4).addScaledVector(T[L], 0.2);
      tmpB.copy(tip).addScaledVector(T[L], 0.3);
      loft.tri(P[L - 1], tmpA, tmpB, SC_D);
      loft.tri(tmpB, tmpA, P[L - 1], SC_D);
    }
    loft.end();
  };

  // head features: eyes, brows, horns, frills, jaw (head group sits on node 4 = skull)
  const headObj = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = head) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    p.add(o);
    return o;
  };
  const feat = new Soup();
  const horn = (base: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, c = HORN) =>
    prism(feat, base, base.clone().addScaledVector(dir.normalize(), len), r, 0.01, c, 5);
  const EYE_G = new THREE.OctahedronGeometry(0.1, 0);
  for (const s of [-1, 1]) {
    headObj(EYE_G, M_EYE, s * 0.42, 0.12, -0.1).scale.set(0.8, 0.55, 1.5);
    // brow ridge over the eye
    prism(feat, new V(s * 0.26, 0.28, -0.32), new V(s * 0.42, 0.24, 0.12), 0.09, 0.05, SC_D, 4);
    horn(new V(s * 0.22, 0.3, 0.1), new V(s * 0.35, 0.42, 1), 1.25, 0.12);
    horn(new V(s * 0.38, 0.12, 0.22), new V(s * 0.8, 0.05, 1), 0.6, 0.07, HORN_D);
    for (let k = 0; k < 3; k++) horn(new V(s * 0.42, -0.08 - k * 0.07, 0.05 + k * 0.17), new V(s * 1, -0.25, 0.7), 0.34 - k * 0.06, 0.05, SC_D);
    // upper fangs
    for (let k = 0; k < 3; k++) {
      const z = -0.55 - k * 0.32, x = s * (0.27 - k * 0.05);
      prism(feat, new V(x, -0.2, z), new V(x * 0.98, -0.36, z - 0.03), 0.035, 0.004, HORN, 3);
    }
  }
  horn(new V(0, 0.08, -1.2), new V(0, 1, -0.2), 0.2, 0.06);
  mesh(feat, M_BODY, head);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.2, 0.25);
  head.add(jaw);
  {
    const J = new Soup();
    const jn: [number, number, number, number][] = [[0.05, -0.06, 0.3, 0.12], [-0.45, -0.12, 0.33, 0.12], [-0.95, -0.14, 0.25, 0.09], [-1.45, -0.12, 0.13, 0.055], [-1.62, -0.11, 0.02, 0.02]];
    const R = jn.map(() => mkRing(6));
    jn.forEach(([z, y, w, h], i) => ring(R[i], new V(0, y, z), new V(0, 0, -1), w, h, 0.6, 0.9));
    for (let i = 0; i < jn.length - 1; i++) skin(J, R[i], R[i + 1], (j) => (j === 2 || j === 3 ? BEL_D : SC));
    for (let j = 1; j < 5; j++) J.tri(R[0][0], R[0][j], R[0][j + 1], SC_D);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const z = -0.5 - k * 0.32, x = s * (0.24 - k * 0.05);
      prism(J, new V(x, -0.02, z), new V(x, 0.12, z + 0.02), 0.03, 0.004, HORN, 3);
    }
    mesh(J, M_BODY, jaw);
    // ember glow in the throat, only visible when the jaw drops
    headObj(new THREE.BoxGeometry(0.3, 0.05, 0.9), M_EMBER, 0, -0.27, -0.45);
  }

  // ---------- wings ----------
  const wings = [-1, 1].map((s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.78, 0.55, -1.3);
    body.add(g);
    return { s, g, bones: new Soup(), mem: new Soup() };
  });
  const J = { O: new V(), E: new V(), W: new V(), T1: new V(), T2: new V(), T3: new V(), B: new V(), S1: new V(), S2: new V(), S3: new V(), C: new V() };
  const rotZ = (v: THREE.Vector3, a: number) => { const c = Math.cos(a), s = Math.sin(a), x = v.x; v.x = x * c - v.y * s; v.y = x * s + v.y * c; return v; };
  const rotY = (v: THREE.Vector3, a: number) => { const c = Math.cos(a), s = Math.sin(a), x = v.x; v.x = x * c + v.z * s; v.z = -x * s + v.z * c; return v; };
  const UA = new V(1.75, 0.3, 0.3), FA = new V(1.7, 0.15, -0.75), F1 = new V(3.7, -0.25, 0.55), F2 = new V(3.0, -0.3, 2.0), F3 = new V(1.75, -0.25, 2.95);
  const seg = (base: THREE.Vector3, v: THREE.Vector3, s: number, elev: number, sweep: number, out: THREE.Vector3) => {
    out.set(v.x * s, v.y, v.z);
    rotY(out, -s * sweep);
    rotZ(out, s * elev);
    return out.add(base);
  };
  const sagP = (a: THREE.Vector3, b: THREE.Vector3, d: number, out: THREE.Vector3) => out.addVectors(a, b).multiplyScalar(0.5).add(tmpA.set(0, d, 0.32));

  const buildWing = (w: (typeof wings)[number], e1: number, e2: number, e3: number, fold: number, bulge: number) => {
    const { s } = w;
    J.O.set(0, 0, 0);
    seg(J.O, UA, s, e1, fold * 0.25, J.E);
    seg(J.E, FA, s, e2, fold * 0.55, J.W);
    const spread = 1 - fold * 0.38;
    seg(J.W, tmpB.copy(F1).multiplyScalar(spread), s, e3, fold * 0.9, J.T1);
    seg(J.W, tmpB.copy(F2).multiplyScalar(spread), s, e3 - 0.05, fold * 0.75, J.T2);
    seg(J.W, tmpB.copy(F3).multiplyScalar(spread), s, e3 - 0.1, fold * 0.55, J.T3);
    J.B.set(s * 0.12, -0.3, 3.0);
    const d = -0.16 + bulge * 0.34;
    sagP(J.T1, J.T2, d, J.S1); sagP(J.T2, J.T3, d, J.S2); sagP(J.T3, J.B, d * 0.8, J.S3);
    J.C.copy(J.W).add(tmpA.set(s * 0.05, 0.28, -0.2));
    const B = w.bones;
    B.begin();
    prism(B, J.O, J.E, 0.17, 0.13, SC, 5);
    prism(B, J.E, J.W, 0.13, 0.1, SC, 5);
    prism(B, J.W, J.T1, 0.08, 0.02, SC_D, 4);
    prism(B, J.W, J.T2, 0.07, 0.02, SC_D, 4);
    prism(B, J.W, J.T3, 0.06, 0.02, SC_D, 4);
    prism(B, J.W, J.C, 0.07, 0.005, HORN, 4);
    B.end();
    const M = w.mem;
    M.begin();
    // mirrored wings need mirrored winding so «front» stays up on both sides
    const t = s > 0 ? (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, col: number) => M.tri(a, b, c, col, 0.05) : (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, col: number) => M.tri(a, c, b, col, 0.05);
    t(J.W, J.S1, J.T1, MEM_C); t(J.W, J.T2, J.S1, MEM_A);
    t(J.W, J.S2, J.T2, MEM_B); t(J.W, J.T3, J.S2, MEM_A);
    t(J.W, J.S3, J.T3, MEM_B); t(J.W, J.B, J.S3, MEM_C);
    t(J.W, J.E, J.B, MEM_A); t(J.E, J.O, J.B, MEM_B); t(J.O, J.E, J.W, MEM_C);
    M.end();
  };

  // ---------- state ----------
  let lastT = -1, phase = 0, k = 0.5, turn = 0, climb = 0, turnT = 0, climbT = 0, roarT = 0, beat = 0;
  // the sit pose puts the hips 0.48 above the avatar root, so the root goes that far below the saddle
  const seatBase = new V(0, 1.27 - 0.48, -0.95);
  const seat = seatBase.clone();
  const headLocal = NODES.slice(0, HEAD_N).map(([z, y]) => new V(0, y, z).sub(new V(0, NODES[HEAD_N - 1][1], NODES[HEAD_N - 1][0])));
  const skullLocal = headLocal[4].clone();

  const animate = (t: number, dt: number) => {
    turn += (turnT - turn) * Math.min(1, dt * 3);
    climb += (climbT - climb) * Math.min(1, dt * 2.5);
    roarT = Math.max(0, roarT - dt);
    // wing beat: faster downstroke, slower recovery; frequency and amplitude grow with effort
    const amp = 0.05 + 0.66 * k;
    const down = Math.sin(phase) > 0;
    phase = (phase + dt * TAU * (0.45 + 1.05 * k) * (down ? 1.25 : 0.8)) % TAU;
    const c = Math.cos(phase), sn = Math.sin(phase);
    beat = Math.max(0, sn) * amp;
    const tremble = Math.sin(t * 9.3) * 0.012 * (1 - k);
    const glide = 1 - Math.min(1, k * 2.2);
    const tuck = Math.max(0, -climb - 0.25) * 0.9 * glide;
    const e1 = 0.16 + amp * c + tremble;
    const e2 = 0.06 + amp * 1.1 * Math.cos(phase - 0.55) - 0.05 * glide;
    const e3 = -0.06 + amp * 1.2 * Math.cos(phase - 1.05) - 0.1 * glide;
    const fold = Math.min(1, Math.max(0, -Math.sin(phase - 0.35)) * amp * 0.9 + tuck);
    for (const w of wings) {
      // outer wing lags on the inside of a turn, digs in on the outside
      const tw = turn * w.s * 0.12;
      buildWing(w, e1 + tw, e2 + tw * 1.4, e3 + tw * 1.8, fold, Math.max(0, sn) * amp);
    }
    // body bob: rises on the downstroke
    const bob = -0.17 * amp * c;
    body.position.y = bob;
    body.rotation.x = 0.035 * amp * sn;
    seat.copy(seatBase);
    seat.y += bob;

    // spine: chest/hips stay, neck leans into the turn, tail swings out and waves
    for (let i = HEAD_N; i < TAIL0; i++) P[i].copy(BASE[i]);
    for (let i = HEAD_N; i < 11; i++) {
      const u = Math.pow((11 - i) / 4, 1.6);
      P[i].x += (turn * 0.95 + Math.sin(t * 0.8) * 0.12) * u;
      P[i].y += (climb * 0.45 + Math.sin(t * 1.1) * 0.06 - bob * 0.4) * u;
    }
    for (let i = TAIL0; i < NN; i++) {
      const u = (i - TAIL0 + 1) / (NN - TAIL0);
      P[i].copy(BASE[i]);
      P[i].x += Math.sin(t * 2.1 - u * 4.2) * 0.42 * Math.pow(u, 1.3) - turn * 1.6 * u * u;
      P[i].y += Math.sin(t * 1.5 - u * 3.3) * 0.18 * u - climb * 0.45 * u * u - bob * 0.9 * u;
    }
    // head: rigid around node 6, looks where you steer
    const roarK = roarT > 0 ? Math.sin(Math.min(1, (1.3 - roarT) / 0.25) * Math.PI * 0.5) * Math.min(1, roarT / 0.3) : 0;
    headE.set(-climb * 0.3 + Math.sin(t * 1.3) * 0.05 + roarK * 0.35, turn * 0.42 + Math.sin(t * 0.9) * 0.08, -turn * 0.15);
    headQ.setFromEuler(headE);
    const anchor = P[HEAD_N - 1].copy(BASE[HEAD_N - 1]);
    anchor.x += turn * 1.15 + Math.sin(t * 0.8) * 0.12;
    anchor.y += climb * 0.55 + Math.sin(t * 1.1) * 0.06 - bob * 0.4;
    for (let i = 0; i < HEAD_N - 1; i++) P[i].copy(headLocal[i]).applyQuaternion(headQ).add(anchor);
    head.position.copy(skullLocal).applyQuaternion(headQ).add(anchor);
    head.quaternion.copy(headQ);
    jaw.rotation.x = -(0.05 + Math.max(0, Math.sin(t * 1.7)) * 0.04 + roarK * 0.5);
    buildLoft();
  };
  animate(0, 0.016);
  mesh(loft, M_BODY);
  for (const w of wings) { mesh(w.bones, M_BODY, w.g); mesh(w.mem, M_MEM, w.g); }

  return {
    root,
    seat,
    get beat() { return beat; },
    steer(tn, cl) {
      turnT = THREE.MathUtils.clamp(tn, -1, 1);
      climbT = THREE.MathUtils.clamp(cl, -1, 1);
    },
    roar() { roarT = 1.3; },
    flap(t, strength) {
      const dt = lastT < 0 ? 0.016 : THREE.MathUtils.clamp(t - lastT, 0, 0.1);
      lastT = t;
      k += (THREE.MathUtils.clamp(strength, 0, 1) - k) * Math.min(1, dt * 2.2);
      animate(t, dt);
    },
  };
}
