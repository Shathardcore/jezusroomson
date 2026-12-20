/**
 * Procedural rigged body. One skinned mesh (body regions = material groups) on an 19-bone skeleton,
 * built from vertical lofts with smooth joint weights. `body` 0 = masculine … 1 = feminine build.
 * Geometry is cached per (style, body%) and shared between avatars; each avatar owns its skeleton.
 */
import * as THREE from 'three';
import { hairGeometries, type HairStyle } from './hair';
import type { TopKind, BottomKind, ShoeKind } from './outfits';

export interface Garments { top: TopKind; bottom: BottomKind; shoe: ShoeKind }

export type BodyStyle = 'facet' | 'soft' | 'sculpt';
export const BODY_STYLES: BodyStyle[] = ['facet', 'soft', 'sculpt'];

/** Material slots (geometry groups). */
export const SLOT = { skin: 0, top: 1, bottom: 2, shoes: 3, hair: 4, accent: 5, eye: 6, white: 7, iris: 8, lip: 9, sole: 10, trim: 11 } as const;
export const SLOTS = 12;

export const B = {
  hips: 0, spine: 1, chest: 2, neck: 3, head: 4,
  shL: 5, armL: 6, foreL: 7, handL: 8, shR: 9, armR: 10, foreR: 11, handR: 12,
  thighL: 13, shinL: 14, footL: 15, thighR: 16, shinR: 17, footR: 18,
} as const;
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 0, 16, 17];

interface StyleDef {
  radial: number; ringStep: number; flat: boolean; head: number; limb: number; detail: boolean; neon: boolean;
  /** Vertical squash of legs / torso (cartoon proportions). */
  kLeg: number; kTorso: number;
}
const STYLE: Record<BodyStyle, StyleDef> = {
  facet: { radial: 8, ringStep: 0.045, flat: true, head: 1.12, limb: 1.08, detail: false, neon: true, kLeg: 1, kTorso: 1 },
  soft: { radial: 18, ringStep: 0.02, flat: false, head: 1.62, limb: 1.26, detail: false, neon: false, kLeg: 0.8, kTorso: 0.9 },
  sculpt: { radial: 22, ringStep: 0.016, flat: false, head: 1.0, limb: 1.0, detail: true, neon: false, kLeg: 1, kTorso: 1 },
};
export const headRadius = (s: BodyStyle): number => 0.108 * STYLE[s].head;
/** Head centre above the head bone. */
export const headCenterY = (s: BodyStyle): number => headRadius(s) * (STYLE[s].head > 1.2 ? 0.84 : 0.92);
export const styleFlat = (s: BodyStyle): boolean => STYLE[s].flat;
export const styleNeon = (s: BodyStyle): boolean => STYLE[s].neon;

const L = THREE.MathUtils.lerp;
const sm = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
type Key = number[];
/** Interpolate a [y, ...values] key table (descending y) smoothly. */
function keyAt(keys: Key[], y: number): number[] {
  if (y >= keys[0][0]) return keys[0].slice(1);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (y >= b[0]) {
      const f = sm(0, 1, (a[0] - y) / (a[0] - b[0]));
      return a.slice(1).map((v, j) => L(v, b[j + 1], f));
    }
  }
  return keys[keys.length - 1].slice(1);
}
const mixKeys = (m: Key[], f: Key[], t: number): Key[] => m.map((k, i) => k.map((v, j) => L(v, f[i][j], t)));

/** Joint positions (bind pose, metres, feet at y=0, face toward -z). */
/** Height remap: legs and torso are squashed, everything above the neck only shifts down. */
function yMap(style: BodyStyle): (y: number) => number {
  const { kLeg, kTorso } = STYLE[style];
  const hip = 0.93, neck = 1.47;
  return (y) => (y < hip ? y * kLeg : y < neck ? hip * kLeg + (y - hip) * kTorso : hip * kLeg + (neck - hip) * kTorso + (y - neck));
}
export function joints(t: number, style: BodyStyle): THREE.Vector3[] {
  const m = yMap(style);
  return jointsRaw(t).map((v) => v.setY(m(v.y)));
}
function jointsRaw(t: number): THREE.Vector3[] {
  const sw = L(0.19, 0.158, t), hx = L(0.088, 0.098, t);
  const neckY = 1.47, headY = 1.535;
  const P: [number, number, number][] = [
    [0, 0.93, 0], [0, 1.05, 0], [0, 1.23, 0], [0, neckY, 0], [0, headY, 0],
    [-0.05, 1.4, 0], [-sw, 1.4, 0.005], [-sw - 0.005, 1.14, 0.01], [-sw - 0.01, 0.885, 0.0],
    [0.05, 1.4, 0], [sw, 1.4, 0.005], [sw + 0.005, 1.14, 0.01], [sw + 0.01, 0.885, 0.0],
    [-hx, 0.9, 0], [-hx, 0.5, 0.005], [-hx, 0.085, 0.01],
    [hx, 0.9, 0], [hx, 0.5, 0.005], [hx, 0.085, 0.01],
  ];
  return P.map((p) => new THREE.Vector3(...p));
}

export function makeSkeleton(t: number, style: BodyStyle): { bones: THREE.Bone[]; skeleton: THREE.Skeleton } {
  const J = joints(t, style);
  const bones = J.map(() => new THREE.Bone());
  bones.forEach((b, i) => {
    const p = PARENT[i];
    b.position.copy(J[i]);
    if (p >= 0) { b.position.sub(J[p]); bones[p].add(b); }
  });
  return { bones, skeleton: new THREE.Skeleton(bones) };
}

class Builder {
  constructor(private map: (y: number) => number) {}
  pos: number[] = []; si: number[] = []; sw: number[] = [];
  idx: number[][] = Array.from({ length: SLOTS }, () => []);
  vert(x: number, y: number, z: number, w: [number, number][]): number {
    this.pos.push(x, this.map(y), z);
    const ws = w.filter((e) => e[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const tot = ws.reduce((a, e) => a + e[1], 0) || 1;
    for (let i = 0; i < 4; i++) { this.si.push(ws[i]?.[0] ?? 0); this.sw.push(ws[i] ? ws[i][1] / tot : 0); }
    return this.pos.length / 3 - 1;
  }
  tri(slot: number, a: number, b: number, c: number): void { this.idx[slot].push(a, b, c); }
  /** Add an ordinary geometry (already in bind space) with per-vertex weights. */
  geom(g: THREE.BufferGeometry, slot: number, w: (p: THREE.Vector3) => [number, number][]): void {
    const gi = g.index ? g : g;
    const p = gi.getAttribute('position');
    const v = new THREE.Vector3();
    const base: number[] = [];
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); base.push(this.vert(v.x, v.y, v.z, w(v))); }
    const ix = gi.index;
    if (ix) for (let i = 0; i < ix.count; i += 3) this.tri(slot, base[ix.getX(i)], base[ix.getX(i + 1)], base[ix.getX(i + 2)]);
    else for (let i = 0; i < p.count; i += 3) this.tri(slot, base[i], base[i + 1], base[i + 2]);
    g.dispose();
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    const all: number[] = [];
    this.idx.forEach((ix, slot) => { if (ix.length) { g.addGroup(all.length, ix.length, slot); all.push(...ix); } });
    g.setIndex(all);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 0.6; // poses reach outside the bind pose
    return g;
  }
}

interface Sec { rx: number; rf: number; rb: number; dx?: number; dz?: number; bump?: (th: number) => number }
interface LoftOpts {
  y0: number; y1: number; x: number; z?: number; step: number; radial: number;
  sec: (y: number) => Sec; w: (y: number) => [number, number][]; slot: (y: number, th: number) => number;
  capTop?: boolean; capBot?: boolean; inflate?: number;
}
function loft(b: Builder, o: LoftOpts): void {
  const n = Math.max(1, Math.round((o.y0 - o.y1) / o.step));
  const rings: number[][] = [];
  const ys: number[] = [];
  const inf = o.inflate ?? 0;
  for (let i = 0; i <= n; i++) {
    const y = L(o.y0, o.y1, i / n);
    ys.push(y);
    const s = o.sec(y), w = o.w(y), ring: number[] = [];
    for (let k = 0; k < o.radial; k++) {
      const th = (k / o.radial) * Math.PI * 2 + Math.PI / o.radial;
      const c = Math.cos(th), sn = Math.sin(th);
      const m = 1 + (s.bump?.(th) ?? 0);
      ring.push(b.vert(o.x + (s.dx ?? 0) + (s.rx + inf) * c * m, y, (o.z ?? 0) + (s.dz ?? 0) + (sn < 0 ? s.rf + inf : s.rb + inf) * sn * m, w));
    }
    rings.push(ring);
  }
  const R = o.radial;
  for (let i = 0; i < n; i++) {
    const ym = (ys[i] + ys[i + 1]) / 2;
    for (let k = 0; k < R; k++) {
      const slot = o.slot(ym, ((k + 1) / R) * Math.PI * 2);
      const a = rings[i][k], bb = rings[i][(k + 1) % R], c = rings[i + 1][k], d = rings[i + 1][(k + 1) % R];
      b.tri(slot, a, bb, c); b.tri(slot, bb, d, c);
    }
  }
  const cap = (ring: number[], y: number, up: boolean, slot: number): void => {
    const s = o.sec(y);
    const ctr = b.vert(o.x + (s.dx ?? 0), y + (up ? 1 : -1) * Math.min(s.rx, s.rf) * 0.35, (o.z ?? 0) + (s.dz ?? 0), o.w(y));
    for (let k = 0; k < R; k++) up ? b.tri(slot, ctr, ring[(k + 1) % R], ring[k]) : b.tri(slot, ctr, ring[k], ring[(k + 1) % R]);
  };
  if (o.capTop) cap(rings[0], o.y0, true, o.slot(o.y0, FRONT));
  if (o.capBot) cap(rings[n], o.y1, false, o.slot(o.y1, FRONT));
}

/** Bone weights along a vertical chain: boundaries (descending) between `above` and `below` bones. */
function chain(y: number, bounds: [number, number, number, number][]): [number, number][] {
  for (const [by, up, dn, w] of bounds) {
    if (y > by + w) return [[up, 1]];
    if (y >= by - w) { const f = sm(by - w, by + w, y); return [[up, f], [dn, 1 - f]]; }
  }
  const last = bounds[bounds.length - 1];
  return [[last[2], 1]];
}
const lobe = (th: number, c: number, wd: number): number => { let d = th - c; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.exp(-((d / wd) ** 2)); };
const FRONT = -Math.PI / 2, BACK = Math.PI / 2;

const TORSO_M: Key[] = [
  [1.53, 0.052, 0.05, 0.052], [1.485, 0.07, 0.06, 0.065], [1.455, 0.14, 0.072, 0.075], [1.42, 0.168, 0.088, 0.088], [1.38, 0.178, 0.1, 0.092], [1.3, 0.185, 0.11, 0.095],
  [1.2, 0.172, 0.11, 0.092], [1.08, 0.152, 0.095, 0.085], [1.0, 0.158, 0.09, 0.095], [0.9, 0.165, 0.095, 0.105], [0.8, 0.12, 0.08, 0.085],
];
const TORSO_F: Key[] = [
  [1.53, 0.045, 0.044, 0.046], [1.485, 0.058, 0.05, 0.056], [1.455, 0.118, 0.062, 0.064], [1.42, 0.14, 0.075, 0.075], [1.38, 0.148, 0.082, 0.078], [1.3, 0.15, 0.088, 0.08],
  [1.2, 0.138, 0.085, 0.078], [1.08, 0.118, 0.074, 0.074], [1.0, 0.152, 0.08, 0.095], [0.9, 0.183, 0.092, 0.118], [0.8, 0.128, 0.082, 0.092],
];
const LEG_M: Key[] = [[0.98, 0.092], [0.86, 0.088], [0.66, 0.07], [0.52, 0.054], [0.47, 0.052], [0.38, 0.062], [0.24, 0.048], [0.12, 0.039], [0.07, 0.039]];
const LEG_F: Key[] = [[0.98, 0.098], [0.86, 0.098], [0.66, 0.074], [0.52, 0.05], [0.47, 0.048], [0.38, 0.057], [0.24, 0.044], [0.12, 0.034], [0.07, 0.035]];
const ARM_M: Key[] = [[1.425, 0.048], [1.4, 0.06], [1.26, 0.05], [1.15, 0.04], [1.08, 0.043], [0.96, 0.034], [0.885, 0.028], [0.865, 0.026]];
const ARM_F: Key[] = [[1.42, 0.04], [1.4, 0.048], [1.26, 0.04], [1.15, 0.032], [1.08, 0.034], [0.96, 0.027], [0.885, 0.023], [0.865, 0.021]];

export interface BodyGeo { geo: THREE.BufferGeometry; t: number; style: BodyStyle }
const cache = new Map<string, BodyGeo>();
export function bodyGeometry(style: BodyStyle, body: number, hair: HairStyle, gw: Garments): BodyGeo {
  const t = Math.round(Math.min(1, Math.max(0, body)) * 20) / 20;
  const key = [style, t, hair, gw.top, gw.bottom, gw.shoe].join();
  let g = cache.get(key);
  if (!g) cache.set(key, (g = { geo: buildBody(style, t, hair, gw), t, style }));
  return g;
}

function buildBody(style: BodyStyle, t: number, hair: HairStyle, gw: Garments): THREE.BufferGeometry {
  const S = STYLE[style];
  const J = jointsRaw(t);
  const b = new Builder(yMap(style));
  const R = S.radial;
  // ---- torso + neck
  const tk = mixKeys(TORSO_M, TORSO_F, t);
  const torsoW = (y: number): [number, number][] => chain(y, [[1.53, B.head, B.neck, 0.03], [1.455, B.neck, B.chest, 0.035], [1.15, B.chest, B.spine, 0.06], [0.99, B.spine, B.hips, 0.05]]);
  const top = gw.top, bottom = gw.bottom, shoe = gw.shoe;
  const fd = (th: number): number => Math.abs(Math.atan2(Math.sin(th - FRONT), Math.cos(th - FRONT)));
  const neckline = top === 'hoodie' || top === 'jacket' ? 1.47 : top === 'tank' ? 1.43 : 1.455;
  const hem = top === 'robe' ? 0.6 : 1.02;
  const torsoSlot = (y: number, th: number): number => {
    if (y > neckline) return SLOT.skin;
    if (top === 'tank' && y > 1.36 && fd(th) > 0.5 && fd(th) < 2.6 && Math.abs(Math.cos(th)) > 0.75) return SLOT.skin; // open shoulders
    if (y > hem) {
      if (top === 'jacket' && fd(th) < 0.3 && y < neckline - 0.005) return SLOT.trim;
      if (top === 'apron' && fd(th) < 1.05 && y < 1.36) return SLOT.trim;
      if (top === 'hoodie' && fd(th) < 0.65 && y < 1.13 && y > 1.04) return SLOT.trim;
      return SLOT.top;
    }
    return SLOT.bottom;
  };
  const torsoSec = (y: number): Sec => {
      const [rx, rf, rb] = keyAt(tk, Math.min(1.53, y));
      return {
        rx, rf, rb,
        bump: (th) => {
          const bust = (0.05 + 0.32 * t) * (lobe(th, FRONT - 0.55, 0.42) + lobe(th, FRONT + 0.55, 0.42)) * Math.exp(-(((y - 1.235) / (0.06 + 0.012 * t)) ** 2)) * (0.25 + t * 0.75);
          const glute = (0.07 + 0.12 * t) * (lobe(th, BACK - 0.6, 0.5) + lobe(th, BACK + 0.6, 0.5)) * Math.exp(-(((y - 0.89) / 0.07) ** 2));
          const pec = (1 - t) * 0.06 * lobe(th, FRONT, 0.9) * Math.exp(-(((y - 1.3) / 0.06) ** 2));
          return bust + glute + pec;
        },
      };
  };
  loft(b, { y0: 1.56, y1: 0.8, x: 0, step: S.ringStep, radial: R + 4, capBot: true, sec: torsoSec, w: torsoW, slot: torsoSlot });
  const band = (y0: number, y1: number, inflate: number, slot: number, x = 0, z = 0, sec = torsoSec, w = torsoW, radial = R + 4): void =>
    loft(b, { y0, y1, x, z, step: S.ringStep, radial, inflate, sec, w, slot: () => slot });
  if (top !== 'tank') band(neckline + 0.012, neckline - 0.004, 0.004, top === 'jacket' ? SLOT.trim : SLOT.top); // collar
  if (top === 'hoodie') {
    const hood = new THREE.SphereGeometry(0.1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    hood.rotateX(Math.PI * 0.62);
    hood.scale(1.25, 0.75, 1.0);
    hood.translate(0, 1.47, 0.05);
    b.geom(hood, SLOT.top, (p) => (p.y > 1.48 ? [[B.neck, 0.5], [B.chest, 0.5]] : [[B.chest, 1]]));
    band(1.135, 1.035, 0.008, SLOT.trim, 0, 0, (y) => ({ ...torsoSec(y), bump: (th) => (fd(th) < 0.62 ? 0 : -0.5) }));
  }
  if (top === 'robe' || top === 'apron') band(1.04, 1.01, 0.008, SLOT.accent);
  // skirts and tunics: flared shell over the hips that follows the thighs a little
  const flare = (y0: number, y1: number, slot: number, out: number): void => loft(b, {
    y0, y1, x: 0, step: S.ringStep, radial: R + 8, capBot: false,
    sec: (y) => { const k = keyAt(tk, Math.max(0.8, Math.min(y0, y))); const f = sm(y0, y1, y); const e = 0.012 + f * out; return { rx: k[0] + e, rf: k[1] + e, rb: k[2] + e }; },
    w: (y) => { const f = sm(y0 - 0.06, y1, y) * 0.55; return [[B.hips, 1 - f], [B.thighL, f / 2], [B.thighR, f / 2]]; },
    slot: () => slot,
  });
  if (top === 'robe') flare(1.02, 0.56, SLOT.top, 0.09);
  if (bottom === 'skirt') flare(1.03, 0.64, SLOT.bottom, 0.08);
  // ---- legs
  const lk = mixKeys(LEG_M, LEG_F, t);
  for (const side of [-1, 1]) {
    const th = side < 0 ? B.thighL : B.thighR, sh = th + 1, ft = th + 2, x = J[th].x;
    const legW = (y: number): [number, number][] => chain(y, [[0.93, B.hips, th, 0.05], [0.5, th, sh, 0.05], [0.1, sh, ft, 0.03]]);
    const legSec = (y: number): Sec => {
        const r = keyAt(lk, y)[0] * S.limb;
        const calf = Math.exp(-(((y - 0.37) / 0.08) ** 2)) * 0.012;
        return { rx: r * 0.98, rf: r * 0.97 - calf * 0.4, rb: r + calf, dx: side * sm(0.8, 0.98, y) * -0.012, bump: (a) => 0.06 * t * lobe(a, side < 0 ? Math.PI : 0, 0.7) * Math.exp(-(((y - 0.8) / 0.1) ** 2)) };
    };
    loft(b, {
      y0: 0.98, y1: 0.07, x, step: S.ringStep, radial: R, capBot: true,
      sec: legSec,
      w: legW,
      slot: (y) => {
        if (shoe === 'boots' && y < 0.27) return SLOT.shoes;
        if (shoe === 'sneakers' && y < 0.115) return SLOT.shoes;
        if (bottom === 'shorts') return y > 0.6 ? SLOT.bottom : SLOT.skin;
        if (bottom === 'skirt') return y > 0.8 ? SLOT.bottom : SLOT.skin;
        return y > 0.11 ? SLOT.bottom : SLOT.skin;
      },
    });
    const lb = (y0: number, y1: number, inf: number, slot: number): void => band(y0, y1, inf, slot, x, 0, legSec, legW, R);
    if (bottom === 'shorts') lb(0.63, 0.585, 0.008, SLOT.bottom);
    if (bottom === 'joggers') lb(0.16, 0.115, 0.007, SLOT.bottom);
    if (bottom === 'jeans') lb(0.135, 0.115, 0.004, SLOT.bottom);
    if (shoe === 'boots') lb(0.29, 0.255, 0.008, SLOT.shoes);
    if (shoe === 'sneakers') lb(0.125, 0.105, 0.006, SLOT.sole);
    // foot / shoe
    const boot = shoe === 'boots', bare = shoe === 'bare';
    const fg = S.flat ? new THREE.BoxGeometry(0.095, 0.075, 0.25, 1, 1, 2) : new THREE.CapsuleGeometry(bare ? 0.04 : 0.048, bare ? 0.13 : 0.15, 4, 12);
    if (!S.flat) { fg.rotateX(Math.PI / 2); fg.scale(boot ? 1.08 : 1.0, boot ? 0.95 : 0.78, 1); }
    const fp = fg.getAttribute('position');
    for (let i = 0; i < fp.count; i++) { // flatten the sole, taper the toe
      let y = fp.getY(i); const z = fp.getZ(i);
      if (y < -0.012) y = Math.max(y, -0.034);
      const toe = sm(0.0, -0.12, z);
      fp.setXYZ(i, fp.getX(i) * (1 - toe * 0.15), y * (1 - toe * 0.25) - toe * 0.004, z);
    }
    fg.translate(x, 0.036, -0.045);
    b.geom(fg, bare ? SLOT.skin : SLOT.shoes, (p) => (p.z > 0.01 && p.y > 0.06 ? [[sh, 0.5], [ft, 0.5]] : [[ft, 1]]));
    if (S.neon || !bare) {
      const sole = new THREE.CapsuleGeometry(0.05, 0.155, 3, 12);
      sole.rotateX(Math.PI / 2);
      sole.scale(boot ? 1.1 : 1.04, 0.16, 1.03);
      sole.translate(x, 0.008, -0.045);
      b.geom(sole, S.neon ? SLOT.accent : SLOT.sole, () => [[ft, 1]]);
    }
  }
  // ---- arms + hands
  const ak = mixKeys(ARM_M, ARM_F, t);
  const sleeve = top === 'tank' ? 2 : top === 'tee' || top === 'apron' ? 1.25 : 0.9;
  for (const side of [-1, 1]) {
    const up = side < 0 ? B.armL : B.armR, fo = up + 1, hd = up + 2, x = J[up].x, z = J[up].z;
    const armSec = (y: number): Sec => ({ rx: keyAt(ak, y)[0] * S.limb, rf: keyAt(ak, y)[0] * S.limb * 0.95, rb: keyAt(ak, y)[0] * S.limb * 0.95, dx: -side * 0.025 * sm(1.36, 1.425, y) });
    const armW = (y: number): [number, number][] => chain(y, [[1.41, B.chest, up, 0.03], [1.14, up, fo, 0.045], [0.9, fo, hd, 0.025]]);
    loft(b, {
      y0: 1.425, y1: 0.865, x, z, step: S.ringStep, radial: Math.max(6, R - 4), capTop: true,
      sec: armSec, w: armW,
      slot: (y) => (y > sleeve ? SLOT.top : SLOT.skin),
    });
    const ab = (y0: number, y1: number, inf: number, slot: number): void => band(y0, y1, inf, slot, x, z, armSec, armW, Math.max(6, R - 4));
    if (top === 'tee' || top === 'apron') ab(1.27, 1.235, 0.007, SLOT.top);
    else if (sleeve < 1) ab(0.93, 0.895, 0.006, top === 'jacket' ? SLOT.top : SLOT.top);
    const hw = L(0.058, 0.05, t) * S.limb;
    const hg = S.flat ? new THREE.BoxGeometry(hw * 0.75, 0.1, hw * 1.5, 1, 2, 1) : new THREE.SphereGeometry(1, 12, 10);
    if (!S.flat) hg.scale(hw * 0.45, 0.07, hw * 0.9);
    hg.translate(x + side * 0.004, 0.885 - 0.075, z - 0.004);
    b.geom(hg, SLOT.skin, () => [[hd, 1]]);
    const thumb = S.flat ? new THREE.BoxGeometry(0.02, 0.05, 0.022) : new THREE.CapsuleGeometry(0.012, 0.03, 3, 8);
    thumb.rotateX(-0.4);
    thumb.translate(x - side * 0.01, 0.885 - 0.045, z - hw * 0.75);
    b.geom(thumb, SLOT.skin, () => [[hd, 1]]);
  }
  // ---- head
  const hr = 0.108 * S.head;
  const hy = J[B.head].y + hr * (S.head > 1.2 ? 0.84 : 0.92);
  const hg = S.flat ? new THREE.IcosahedronGeometry(hr, 1) : new THREE.SphereGeometry(hr, 28, 20);
  const hp = hg.getAttribute('position');
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const ny = y / hr;
    const big = S.head > 1.2;
    y *= big ? 1.02 : 1.12;
    const jaw = sm(0.1, -0.85, ny);
    x *= big ? 1 - jaw * L(0.1, 0.16, t) - 0.03 + Math.exp(-(((ny + 0.35) / 0.25) ** 2)) * 0.03 : 1 - jaw * L(0.26, 0.34, t) - 0.08;
    if (big && y < 0) y *= 1 - 0.08 * sm(0.3, 0.9, Math.abs(x) / hr);
    z *= (z < 0 ? 0.98 : 1.02) * (1 - jaw * 0.12);
    if (z < 0 && S.detail) { // brow + cheek planes
      const brow = Math.exp(-(((ny - 0.2) / 0.1) ** 2)) * (1 - t * 0.5) * 0.012;
      z -= brow;
    }
    hp.setXYZ(i, x, y, z);
  }
  hg.translate(0, hy, 0.005);
  b.geom(hg, SLOT.skin, () => [[B.head, 1]]);
  if (S.detail) {
    const nose = new THREE.ConeGeometry(0.016, 0.045, 6);
    nose.rotateX(-1.25);
    nose.scale(1, 1, 0.9);
    nose.translate(0, hy - 0.012, -hr * 0.93);
    b.geom(nose, SLOT.skin, () => [[B.head, 1]]);
    for (const s of [-1, 1]) {
      const ear = new THREE.SphereGeometry(0.024, 8, 6);
      ear.scale(0.45, 1, 0.8);
      ear.translate(s * hr * 0.86, hy - 0.005, 0.01);
      b.geom(ear, SLOT.skin, () => [[B.head, 1]]);
    }
  }
  if (S.head > 1.2) cartoonFace(b, t, hr, hy);
  else {
  // face: sclera + iris, brows, mouth (brows use the hair colour)
    const big = S.head > 1.2;
    const eyeR = (big ? 0.022 : 0.0155) * (1 + t * 0.1);
    const ez = -hr * 0.9;
    const surf = (x: number, y: number): number => -Math.sqrt(Math.max(0, hr * hr - x * x - ((y - hy) / 1.12) ** 2)) * 0.98;
    for (const s of [-1, 1]) {
      const ex = s * hr * (big ? 0.38 : 0.36), ey = hy + hr * (big ? -0.05 : 0.02);
      const zz = Math.min(ez, surf(ex, ey));
      const w = S.flat ? new THREE.OctahedronGeometry(eyeR, 0) : new THREE.SphereGeometry(eyeR, 12, 8);
      w.scale(1.15, big ? 1.25 : 0.85, 0.45);
      w.translate(ex, ey, zz + eyeR * 0.15);
      b.geom(w, SLOT.white, () => [[B.head, 1]]);
      const ir = S.flat ? new THREE.OctahedronGeometry(eyeR * 0.62, 0) : new THREE.SphereGeometry(eyeR * 0.62, 10, 8);
      ir.scale(1, big ? 1.15 : 1, 0.4);
      ir.translate(ex - s * eyeR * 0.08, ey - eyeR * 0.05, zz - eyeR * 0.28);
      b.geom(ir, SLOT.eye, () => [[B.head, 1]]);
      const bw = eyeR * 2.3, by = ey + eyeR * (big ? 1.9 : 1.55);
      const br = new THREE.BoxGeometry(bw, eyeR * L(0.42, 0.28, t), eyeR * 0.5);
      br.rotateZ(-s * L(0.06, 0.16, t));
      br.translate(ex + s * eyeR * 0.15, by, Math.min(ez, surf(ex, by)) - eyeR * 0.05);
      b.geom(br, SLOT.hair, () => [[B.head, 1]]);
    }
    const my = hy - hr * (big ? 0.42 : 0.5);
    const mouth = new THREE.BoxGeometry(hr * L(0.34, 0.3, t), hr * 0.035, hr * 0.06);
    mouth.translate(0, my, surf(0, my) * 0.985);
    b.geom(mouth, SLOT.eye, () => [[B.head, 1]]);
  }
  // hair
  for (const g of hairGeometries(hair, hr, hy, !S.flat)) b.geom(g, SLOT.hair, () => [[B.head, 1]]);
  // neon bands (facet look)
  if (S.neon) {
    for (const side of [-1, 1]) {
      const up = side < 0 ? B.armL : B.armR, x = J[up].x, z = J[up].z;
      loft(b, { y0: 1.27, y1: 1.245, x, z, step: 1, radial: Math.max(6, R - 4), inflate: 0.006, sec: (y) => ({ rx: keyAt(ak, y)[0] * S.limb, rf: keyAt(ak, y)[0] * S.limb * 0.95, rb: keyAt(ak, y)[0] * S.limb * 0.95 }), w: () => [[up, 1]], slot: () => SLOT.accent });
    }
    loft(b, { y0: 1.035, y1: 1.005, x: 0, step: 1, radial: R + 4, inflate: 0.006, sec: (y) => { const [rx, rf, rb] = keyAt(tk, y); return { rx, rf, rb }; }, w: torsoW, slot: () => SLOT.accent });
  }
  return b.build();
}

/** Big expressive cartoon face: oval eyes with iris, pupil and highlight, button nose, ears, smile. */
function cartoonFace(b: Builder, t: number, hr: number, hy: number): void {
  const head = (): [number, number][] => [[B.head, 1]];
  const surf = (x: number, y: number): number => -Math.sqrt(Math.max(0, hr * hr - x * x - (y - hy) ** 2)) * 0.995;
  const add = (g: THREE.BufferGeometry, slot: number): void => b.geom(g, slot, head);
  const eyeR = hr * L(0.2, 0.215, t);
  for (const s of [-1, 1]) {
    const ex = s * hr * 0.37, ey = hy - hr * 0.02;
    const zz = surf(ex, ey);
    // white: oval lens that sits on the skull, tilted to follow its curve
    const yaw = Math.asin(ex / hr) * 0.9;
    const put = (g: THREE.BufferGeometry, dz: number, dx = 0, dy = 0): THREE.BufferGeometry => {
      g.translate(dx, dy, dz);
      g.rotateY(-yaw);
      g.translate(ex, ey, zz);
      return g;
    };
    const w = new THREE.SphereGeometry(eyeR, 20, 14);
    w.scale(0.9, 1.15, 0.5);
    add(put(w, eyeR * 0.12), SLOT.white);
    const ir = new THREE.SphereGeometry(eyeR * 0.62, 16, 12);
    ir.scale(1, 1.1, 0.35);
    add(put(ir, -eyeR * 0.3, -s * eyeR * 0.04, -eyeR * 0.08), SLOT.iris);
    const pu = new THREE.SphereGeometry(eyeR * 0.34, 12, 10);
    pu.scale(1, 1.1, 0.3);
    add(put(pu, -eyeR * 0.36, -s * eyeR * 0.04, -eyeR * 0.08), SLOT.eye);
    const hl = new THREE.SphereGeometry(eyeR * 0.15, 8, 6);
    hl.scale(1, 1, 0.4);
    add(put(hl, -eyeR * 0.43, eyeR * 0.2, eyeR * 0.22), SLOT.white);
    const hl2 = new THREE.SphereGeometry(eyeR * 0.07, 6, 5);
    add(put(hl2, -eyeR * 0.42, -eyeR * 0.18, -eyeR * 0.3), SLOT.white);
    // upper lid line (thicker for feminine builds) with a little flick at the outer corner
    const ln = new THREE.TorusGeometry(eyeR, eyeR * L(0.07, 0.12, t), 5, 20, Math.PI * 0.78);
    ln.rotateZ(Math.PI * 0.11);
    ln.scale(0.92, 1.17, 0.3);
    add(put(ln, -eyeR * 0.3), SLOT.eye);
    if (t > 0.4) {
      const fl = new THREE.CapsuleGeometry(eyeR * 0.06 * sm(0.4, 0.9, t) + 0.001, eyeR * 0.3, 3, 6);
      fl.rotateZ(s * -1.0);
      add(put(fl, -eyeR * 0.3, s * eyeR * 0.98, eyeR * 0.55), SLOT.eye);
    }
    // brow: soft rounded bar
    const br = new THREE.CapsuleGeometry(eyeR * L(0.16, 0.11, t), eyeR * 0.95, 4, 8);
    br.rotateZ(Math.PI / 2 - s * L(0.1, 0.2, t));
    add(put(br, -eyeR * 0.1, s * eyeR * 0.05, eyeR * 1.42), SLOT.hair);
    // ear
    const ear = new THREE.SphereGeometry(hr * 0.2, 14, 10);
    ear.scale(0.5, 1, 0.8);
    ear.translate(s * hr * 0.97, hy - hr * 0.12, hr * 0.05);
    add(ear, SLOT.skin);
  }
  const ny = hy - hr * 0.3;
  const nose = new THREE.SphereGeometry(hr * 0.1, 14, 10);
  nose.scale(1.2, 0.9, 1);
  nose.translate(0, ny, surf(0, ny) - hr * 0.02);
  add(nose, SLOT.skin);
  const my = hy - hr * 0.55;
  const mw = hr * 0.22;
  const mouth = new THREE.TorusGeometry(mw, hr * 0.022, 6, 16, Math.PI * 0.7);
  mouth.rotateZ(Math.PI + Math.PI * 0.15);
  mouth.scale(1, 0.55, 1);
  mouth.translate(0, my + mw * 0.55, surf(0, my) + hr * 0.01);
  add(mouth, SLOT.lip);
}
