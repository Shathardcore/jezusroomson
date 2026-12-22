/**
 * Infinite procedural city: 30 m cells, roads on cell borders, one building per cell
 * (hash from the classic game so the layout stays familiar). ~10% of cells are parks.
 */
import { CHURCH_SOLIDS, WALLH, inChurch } from './church';

export const CELL = 30;
export const ROAD = 5; // half width of the road strip around each cell border

// ---------------------------------------------------------------------------------------------
// Relief: every crossing has its own height, streets climb between crossings (flat across each
// intersection), every block is a flat terrace at the mean height of its four corners, joined to
// the sidewalk by a 3 m bank. The plaza around the church (and the overpass yards) stays at 0.
// ---------------------------------------------------------------------------------------------
const NODES = new Map<number, number>();
function rawNode(i: number, j: number): number {
  // broad hills (a few blocks wide) plus a little per-crossing jitter
  const n = 0.6 * Math.sin(i * 0.42 + j * 0.13 + 1.7) + 0.5 * Math.sin(j * 0.37 - i * 0.21 + 0.4) + 0.4 * (zh(i, j, 77) - 0.5);
  return Math.max(0, 10 + 11 * n);
}
/** Target heights before slope limiting: 0 on the plaza box, one low level under the overpass. */
function wantNode(i: number, j: number): number {
  if (i >= -1 && i <= 2 && j >= -2 && j <= 2) return 0;
  if (i >= -4 && i <= -2 && j >= 0 && j <= 1) return 3;
  return rawNode(i, j);
}
/** Steepest allowed height change between neighbouring crossings (m per block). */
const SLOPE = 5.5;
/** Height of the crossing at (i·CELL, j·CELL): the slope-limited envelope of wantNode (no street is a cliff). */
export function nodeH(i: number, j: number): number {
  const key = (i + 4096) * 8192 + (j + 4096);
  let h = NODES.get(key);
  if (h !== undefined) return h;
  h = Infinity;
  for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) h = Math.min(h, wantNode(i + a, j + b) + SLOPE * Math.hypot(a, b));
  h = Math.round(h * 4) / 4;
  NODES.set(key, h);
  return h;
}
/** 0..1 across a cell, flat (0 / 1) over the 5 m crossing at each end. */
const ease = (t: number) => { const u = Math.min(1, Math.max(0, (t * CELL - 5) / (CELL - 10))); return u * u * (3 - 2 * u); };
/** Street level: blends the four surrounding crossings (exact on every road, flat on crossings). */
export function streetH(x: number, z: number): number {
  const fx = x / CELL, fz = z / CELL, i = Math.floor(fx), j = Math.floor(fz);
  const u = ease(fx - i), v = ease(fz - j);
  const a = nodeH(i, j), b = nodeH(i + 1, j), c = nodeH(i, j + 1), d = nodeH(i + 1, j + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
/** The block's terrace height (mean of its four crossings). */
export const cellBase = (cx: number, cz: number) => (nodeH(cx, cz) + nodeH(cx + 1, cz) + nodeH(cx, cz + 1) + nodeH(cx + 1, cz + 1)) / 4;
/** Ground level without zone shapes: street, sidewalk, then a bank up/down to the block's terrace. */
export function groundH(x: number, z: number): number {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const u = x - cx * CELL, v = z - cz * CELL;
  const s = streetH(x, z);
  const d = Math.min(u - 5.6, CELL - 5.6 - u, v - 5.6, CELL - 5.6 - v);
  if (d <= 0 || smoothCell(cx, cz)) return s; // a boulevard's lawn has no terrace: one smooth slope with its street
  const k = Math.min(1, d / 3), w = k * k * (3 - 2 * k);
  return s + (cellBase(cx, cz) - s) * w;
}

/** A house: footprint, height h above its base y (the block's terrace), facade style c. Roof = y + h. */
export interface Bld { x0: number; z0: number; w: number; d: number; h: number; c: number; y: number }

export function bld(cx: number, cz: number): Bld | null {
  if (cx === 0 && (cz === -1 || cz === 0)) return null; // arrival plaza + the church cell
  if (blvdCell(cx, cz)) return null; // a boulevard winds through here
  let h = ((cx * 73856093) ^ (cz * 19349663)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  if (h % 1000 < 100) return null;
  // B5: more open ground (dirt, skate plazas, lakes) away from the plaza, where nothing else looks for houses
  if (h % 1000 < 190 && !(cx >= -3 && cx <= 3 && cz >= -3 && cz <= 2)) return null;
  const w = 10 + ((h >>> 3) % 7), d = 10 + ((h >>> 6) % 7), hh = 10 + ((h >>> 9) % 50);
  return { x0: cx * CELL + 6 + ((h >>> 12) % (19 - w)), z0: cz * CELL + 6 + ((h >>> 15) % (19 - d)), w, d, h: hh, c: (h >>> 18) % 5, y: cellBase(cx, cz) };
}

export function cityHit(x: number, z: number, r: number): boolean {
  if (kitHit(x, z, r, 0, 0.6, 1.5)) return true;
  if (x > 5 && x < 26 && z > 6 && z < 26) {
    for (const [x0, z0, x1, z1] of CHURCH_SOLIDS) if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return true;
    return false;
  }
  const b = bld(Math.floor(x / CELL), Math.floor(z / CELL));
  return !!b && x > b.x0 - r && x < b.x0 + b.w + r && z > b.z0 - r && z < b.z0 + b.d + r;
}

/** Extra solids added at run time (puzzle blocks etc): [x0, z0, x1, z1, top]. */
export const EXTRA_SOLIDS: [number, number, number, number, number][] = [];
const nearChurch = (x: number, z: number) => x > 5 && x < 26 && z > 6 && z < 26;
/** Church nave roof height over z (pitched, ridge along x at z = 16). */
export const roofH = (z: number) => WALLH + 0.3 + 7 * (1 - Math.abs(z - 16) / 5.6);

/** Visit the solid boxes around (x, z): buildings, church parts, extras. Return true from `fn` to stop. */
export function eachSolid(x: number, z: number, fn: (x0: number, z0: number, x1: number, z1: number, top: number) => boolean | void): boolean {
  if (nearChurch(x, z)) {
    for (const s of CHURCH_SOLIDS) if (fn(s[0], s[1], s[2], s[3], s[4])) return true;
    for (const s of EXTRA_SOLIDS) if (fn(s[0], s[1], s[2], s[3], s[4])) return true;
    if (x > 5 && x < 26 && z > 6 && z < 26 && Math.floor(x / CELL) === 0 && Math.floor(z / CELL) === 0) return false;
  }
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const b = bld(cx, cz);
  if (!b) return false;
  if (fn(b.x0, b.z0, b.x0 + b.w, b.z0 + b.d, b.y + b.h)) return true;
  for (const r of roofBits(cx, cz).solid) if (fn(r[0], r[1], r[2], r[3], r[4])) return true;
  return false;
}

/** All solid boxes within `cells` cells of (x, z) (for web anchors and camera tests). */
export function solidsAround(x: number, z: number, cells = 2): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  const cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL);
  for (let i = -cells; i <= cells; i++) for (let j = -cells; j <= cells; j++) {
    const b = bld(cx0 + i, cz0 + j);
    if (b) { out.push([b.x0, b.z0, b.x0 + b.w, b.z0 + b.d, b.y + b.h]); for (const r of roofBits(cx0 + i, cz0 + j).solid) out.push(r); }
  }
  if (Math.abs(x - 16) < (cells + 1) * CELL && Math.abs(z - 16) < (cells + 1) * CELL) {
    for (const s of CHURCH_SOLIDS) out.push(s);
    out.push([12, 10.4, 23.4, 21.6, WALLH + 5]); // nave roof (anchor on the ridge area)
  }
  return out;
}

/** 3D walk test: blocked by any solid whose top is above the feet + step. */
export function cityHitY(x: number, z: number, r: number, y: number, step = 0.4, body = 1.7, reach = 0.5): boolean {
  if (kitHit(x, z, r, y, step, body, reach)) return true;
  return eachSolid(x, z, (x0, z0, x1, z1, top) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r && top > y + step);
}
/** Car body test (drives over kerbs, ramps and bridge decks up to 0.7 m above its wheels). */
export const carHit = (x: number, z: number, r: number, y: number): boolean => cityHitY(x, z, r, y, 0.7, 1.4, 2.6);

/**
 * Highest surface at (x, z) that feet at height `y` can stand on (roofs, church roof, 0 = street).
 * `m` widens every roof by the walker's radius: walls block a body `r` away from them, so a roof that
 * ended exactly at the wall let you step off into that band and fall into a pocket you could not leave.
 */
export function cityGround(x: number, z: number, y: number, m = 0, step = 0.45): number {
  const kt = kitTop(x, z, y, step, m);
  let g = Math.max(terrainH(x, z), kt);
  eachSolid(x, z, (x0, z0, x1, z1, top) => {
    if (x >= x0 - m && x <= x1 + m && z >= z0 - m && z <= z1 + m && top <= y + step && top > g) g = top;
  });
  if (x >= 12 && x <= 23.4 && z >= 10.4 && z <= 21.6 && !(inChurch(x, z) && y < WALLH - 0.5)) {
    const rh = roofH(z);
    if (rh <= y + 0.6 && rh > g) g = rh;
  }
  return g;
}

/** Nearest road line coordinate (multiples of CELL). */
export const roadLine = (v: number) => Math.round(v / CELL) * CELL;

// ---------------------------------------------------------------------------------------------
// B5 terrain zones + the props kit's colliders (shapes and meshes live in kit.ts)
// ---------------------------------------------------------------------------------------------
/** blvd = a houseless cell of a boulevard (a winding street through a strip of 3 merged blocks). */
export type Zone = 'park' | 'lake' | 'dirt' | 'skate' | 'blvd';
const ZONE_FIX: Record<string, Zone> = { '-4,0': 'dirt', '-3,0': 'dirt', '2,-1': 'skate', '-2,1': 'lake', '1,-3': 'park', '4,1': 'skate', '-1,3': 'dirt' };
function zh(cx: number, cz: number, k: number): number {
  let h = ((cx * 73856093) ^ (cz * 19349663) ^ (k * 83492791)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h % 100000) / 100000;
}
/** What an open cell (no house) holds. null = a house, the church or the arrival plaza. */
export function zone(cx: number, cz: number): Zone | null {
  if (cx === 0 && (cz === -1 || cz === 0)) return null;
  if (bld(cx, cz)) return null;
  if (blvdCell(cx, cz) && blvdOk(Math.floor(cx / SB), Math.floor(cz / SB))) return 'blvd';
  const f = ZONE_FIX[cx + ',' + cz];
  if (f) return f;
  const r = zh(cx, cz, 91);
  return r < 0.3 ? 'park' : r < 0.5 ? 'lake' : r < 0.78 ? 'dirt' : 'skate';
}
/** Hill layouts for dirt cells: [x, z, radius, height] in cell-local metres. Variant 3 keeps the middle row flat for the overpass. */
export const HILLS: [number, number, number, number][][] = [
  [[11, 11, 4, 2.4], [20, 19, 5, 3.2], [19.5, 9, 3, 1.5], [9, 21, 3.5, 1.9]],
  [[15, 15, 5.5, 3.6], [8, 8.5, 3, 1.3], [22, 22, 3, 1.7], [22, 8, 2.5, 1.1]],
  [[10, 15, 3, 2.0], [15, 15, 3, 2.6], [20, 15, 3, 2.0], [15, 8, 3.5, 1.5], [15, 22, 3.5, 1.5]],
  [[10, 8.5, 3, 2.2], [20, 9, 3.2, 1.7], [11, 22, 3.4, 2.4], [20, 21.5, 2.8, 1.5]],
];
export const hillsOf = (cx: number, cz: number): number => (cx === -4 || cx === -3) && cz === 0 ? 3 : Math.floor(zh(cx, cz, 92) * 3);
/**
 * Direction a dirt yard's ramp jumps (unit [x, z]): the car comes in from the road on the opposite side,
 * straight through the open middle of the yard. Prefers a side whose road still exists (not merged into a lot).
 */
export function rampAxis(cx: number, cz: number): [number, number] {
  const D: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const k0 = Math.floor(zh(cx, cz, 93) * 4);
  for (let i = 0; i < 4; i++) {
    const [ax, az] = D[(k0 + i) % 4];
    // entry road point: centre of the side the car comes from
    const ex = cx * CELL + 15 - ax * 15, ez = cz * CELL + 15 - az * 15;
    if (!onClosedRoad(ex, ez)) return [ax, az];
  }
  return D[k0];
}
/** Ground height of the off-road cells (0 elsewhere). Smooth hills, flat 3 m border so kerbs meet the street. */
export function terrainH(x: number, z: number): number {
  return groundH(x, z) + zoneH(x, z);
}
/** Zone ground (dirt hills, lake bowl) relative to the block's terrace; 0 elsewhere. */
export function zoneH(x: number, z: number): number {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const u = x - cx * CELL, v = z - cz * CELL;
  if (u < 5.6 || u > 24.4 || v < 5.6 || v > 24.4) return 0;
  const zn = zone(cx, cz);
  if (zn === 'lake') return lakeH(u, v);
  if (zn !== 'dirt') return 0;
  const hv = hillsOf(cx, cz);
  const [ax, az] = hv === 3 ? [0, 0] : rampAxis(cx, cz);
  return dirtLocalH(hv, ax, az, u, v);
}
/** Dirt yard height at cell-local (u, v) for hill variant hv; (ax, az) = ramp axis whose run-up lane is flattened ([0, 0] = none). */
export function dirtLocalH(hv: number, ax: number, az: number, u: number, v: number): number {
  if (u < 5.6 || u > 24.4 || v < 5.6 || v > 24.4) return 0;
  const e0 = Math.min(u - 5.6, 24.4 - u, v - 5.6, 24.4 - v) / 3;
  const e = e0 >= 1 ? 1 : e0 * e0 * (3 - 2 * e0);
  let h = 0;
  for (const [hx, hz, r, a] of HILLS[hv]) h += a * Math.exp(-((u - hx) ** 2 + (v - hz) ** 2) / (r * r));
  if (ax || az) {
    // the ramp's run-up lane through the middle of the yard is flat (no hill to climb before the jump)
    const side = Math.abs((u - 15) * az - (v - 15) * ax);
    const k = side < 3.5 ? 0 : side > 6.5 ? 1 : (side - 3.5) / 3;
    h *= k * k * (3 - 2 * k);
  }
  return e * (h + 0.12 * Math.sin(u * 1.3) * Math.sin(v * 1.1) + 0.12);
}

/**
 * A collider of the kit: an oriented box (centre, yaw as cos/sin, half sizes) whose top can slope along
 * its local z (h0 at -hd, h1 at +hd). `y0` = underside (bridge decks let traffic pass below).
 */
export interface KPart { x: number; z: number; c: number; s: number; hw: number; hd: number; y0: number; h0: number; h1: number; /** slope a body may be climbing onto this part with (bridge decks continue their ramps) */ sl?: number }
const KIT = new Map<string, KPart[]>();
const TAGGED = new Map<string, [string, KPart][]>();
const READY = new Set<string>();
let zoneParts: ((cx: number, cz: number) => KPart[]) | null = null;
const zoneDone = new Set<string>();
/** kit.ts registers the generator of the permanent zone pieces (lazy, per cell). */
export function setZoneParts(fn: (cx: number, cz: number) => KPart[]): void { zoneParts = fn; }
function insert(p: KPart, tag: string | null): void {
  const ex = Math.abs(p.c) * p.hw + Math.abs(p.s) * p.hd + 1.6, ez = Math.abs(p.s) * p.hw + Math.abs(p.c) * p.hd + 1.6;
  for (let cx = Math.floor((p.x - ex) / CELL); cx <= Math.floor((p.x + ex) / CELL); cx++) for (let cz = Math.floor((p.z - ez) / CELL); cz <= Math.floor((p.z + ez) / CELL); cz++) {
    const k = cx + ',' + cz;
    let l = KIT.get(k);
    if (!l) KIT.set(k, (l = []));
    l.push(p);
    if (tag) { let tl = TAGGED.get(tag); if (!tl) TAGGED.set(tag, (tl = [])); tl.push([k, p]); }
  }
}
/** Add colliders for a temporary layout (an editor track); remove them with `kitRemove(tag)`. */
export function kitAdd(parts: KPart[], tag: string): void { for (const p of parts) insert(p, tag); }
export function kitRemove(tag: string): void {
  for (const [k, p] of TAGGED.get(tag) ?? []) { const l = KIT.get(k); if (l) { const i = l.indexOf(p); if (i >= 0) l.splice(i, 1); } }
  TAGGED.delete(tag);
}
function partsAt(x: number, z: number): KPart[] | undefined {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), k = cx + ',' + cz;
  if (!READY.has(k) && zoneParts) {
    READY.add(k);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const n = (cx + i) + ',' + (cz + j);
      if (zoneDone.has(n)) continue;
      zoneDone.add(n);
      for (const p of zoneParts(cx + i, cz + j)) insert(p, null);
    }
  }
  return KIT.get(k);
}
/** Surface height of a part over (x, z) widened by m, or -1 when outside. */
function surf(p: KPart, x: number, z: number, m: number): number {
  const dx = x - p.x, dz = z - p.z;
  const lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c;
  if (lx < -p.hw - m || lx > p.hw + m || lz < -p.hd - m || lz > p.hd + m) return -1;
  if (p.h0 === p.h1) return p.h0;
  const f = (Math.min(p.hd, Math.max(-p.hd, lz)) + p.hd) / (2 * p.hd);
  return p.h0 + (p.h1 - p.h0) * f;
}
/** Highest kit surface reachable from feet height y (step up at most `step`). */
export function kitTop(x: number, z: number, y: number, step: number, m = 0): number {
  const l = partsAt(x, z);
  let g = -1e9;
  if (l) for (const p of l) { const h = surf(p, x, z, m); if (h > g && h <= y + step && p.y0 <= y + step) g = h; }
  return g;
}
/**
 * A body of radius r, feet at y and `body` tall, is blocked by a kit part rising more than `step` above its feet.
 * On a slope the probe may be `reach` metres ahead of where the body stands (a car's bumper), so it may be higher by slope × reach.
 */
export function kitHit(x: number, z: number, r: number, y: number, step: number, body: number, reach = 0.5): boolean {
  const l = partsAt(x, z);
  if (l) for (const p of l) {
    const h = surf(p, x, z, r);
    const lim = y + step + (p.sl ?? (p.h0 !== p.h1 ? Math.abs(p.h1 - p.h0) / (2 * p.hd) : 0)) * reach;
    if (h > lim && p.y0 < y + body) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Lakes have a real bowl now (wade in, cars splash and bog down)
// ---------------------------------------------------------------------------------------------
export const LAKE_R = 6.4; // inside the flat terrace (the bank ends 6.4 m from the block's middle)
/** Depth of the lake bowl at cell-local (u, v): 0 on the shore, about -1.15 in the middle. */
export function lakeH(u: number, v: number): number {
  const d = Math.hypot(u - 15, v - 15) / LAKE_R;
  return d >= 1 ? 0 : -1.15 * (1 - d * d) * Math.min(1, (1 - d) * 4);
}
/** Is (x, z) in lake water? */
export function inLake(x: number, z: number): boolean {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  return Math.hypot(x - cx * CELL - 15, z - cz * CELL - 15) < LAKE_R && zone(cx, cz) === 'lake';
}

// ---------------------------------------------------------------------------------------------
// Rooftop clutter (AC units, water towers, antennas): one deterministic list shared by the look
// (layout.ts) and the colliders, so nothing floats and nothing can be walked through.
// ---------------------------------------------------------------------------------------------
export interface RoofBits {
  ac: [number, number][];
  tank: [number, number] | null;
  ant: [number, number] | null;
  /** solids as [x0, z0, x1, z1, top] */
  solid: [number, number, number, number, number][];
}
const ROOFS = new Map<string, RoofBits>();
const CLEAR_ROOFS = new Set<string>();
/** Keep a roof free of clutter (airfield pad, the bone roof). */
export function clearRoof(cx: number, cz: number): void { CLEAR_ROOFS.add(cx + ',' + cz); ROOFS.delete(cx + ',' + cz); }
export function roofBits(cx: number, cz: number): RoofBits {
  const k = cx + ',' + cz;
  let r = ROOFS.get(k);
  if (r) return r;
  r = { ac: [], tank: null, ant: null, solid: [] };
  const b = bld(cx, cz);
  if (b && !CLEAR_ROOFS.has(k)) {
    const x0 = b.x0, z0 = b.z0, x1 = b.x0 + b.w, z1 = b.z0 + b.d, y = b.y + b.h;
    const na = 1 + Math.floor(zh(cx, cz, 5) * 3);
    for (let a = 0; a < na; a++) {
      const ax = x0 + 2 + zh(cx, cz, 10 + a) * (b.w - 4), az = z1 - 1.6 - a * 1.6;
      r.ac.push([ax, az]);
      r.solid.push([ax - 0.6, az - 0.5, ax + 0.6, az + 0.5, y + 0.8]);
    }
    if (b.h > 18 && zh(cx, cz, 6) < 0.55) {
      r.tank = [x1 - 2.2, z0 + 2.2];
      r.solid.push([x1 - 3.2, z0 + 1.2, x1 - 1.2, z0 + 3.2, y + 3.1]);
    }
    if (b.h > 38) r.ant = [x0 + 2, z0 + 2];
  }
  ROOFS.set(k, r);
  return r;
}

// ---------------------------------------------------------------------------------------------
// Merged lots: some road segments between two blocks are gone, so the blocks join into one lot
// (like the arrival plaza). Never two missing arms at one crossing, never on race routes or next
// to the plaza / special houses, so traffic always has a way on.
// Segment H(i, L): the road along x at z = L·CELL, from x = i·CELL to (i+1)·CELL (cells (i, L-1) | (i, L)).
// Segment V(L, j): the road along z at x = L·CELL, from z = j·CELL to (j+1)·CELL (cells (L-1, j) | (L, j)).
// ---------------------------------------------------------------------------------------------
const RES_CELLS = new Set<string>();
const RES_SEGS = new Set<string>();
const resFns: (() => [number, number][])[] = [];
/** Cells whose roads must stay (shops, workshop, airfield…), given lazily. */
export function reserveCells(fn: () => [number, number][]): void { resFns.push(fn); }
/** A route along road lines (race tracks): every segment it uses stays a road. */
export function reserveRoute(pts: { x: number; z: number }[]): void {
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1];
    if (Math.abs(a.z - b.z) < 1) { // along x on z = L·CELL
      const L = Math.round(a.z / CELL);
      for (let i = Math.floor(Math.min(a.x, b.x) / CELL); i < Math.ceil(Math.max(a.x, b.x) / CELL); i++) RES_SEGS.add(`H${i},${L}`);
    } else if (Math.abs(a.x - b.x) < 1) {
      const L = Math.round(a.x / CELL);
      for (let j = Math.floor(Math.min(a.z, b.z) / CELL); j < Math.ceil(Math.max(a.z, b.z) / CELL); j++) RES_SEGS.add(`V${L},${j}`);
    }
  }
}
let resReady = false;
function okCell(cx: number, cz: number): boolean {
  if (!resReady) { resReady = true; for (const f of resFns) for (const [a, b] of f()) RES_CELLS.add(a + ',' + b); }
  if (cx >= -1 && cx <= 1 && cz >= -2 && cz <= 1) return false; // the plaza, the church and their streets
  return !RES_CELLS.has(cx + ',' + cz);
}
// Lot shapes: the map is cut into 5×5-cell districts; a district may hold one merged lot whose cells
// all lie in its first 4×4 (so two lots never share a crossing). Shapes: pairs, 2×2 squares, strips of 3–4,
// L, T, plus and long-L. A crossing loses 0, 1, 2 (a bend / a through road) or all 4 arms (the square's middle
// is paved over); never 3 (no dead ends), so traffic always has a way on.
const SB = 5;
// Boulevards: some districts trade their lot for a strip of 3 houseless blocks with a winding street through
// them, from the road on one end to the road on the other. Picked by hash alone (bld() asks too), checked
// against reserved cells / race routes when the district is built; a rejected one just leaves open cells.
interface Blvd { cells: [number, number][]; axis: 'x' | 'z'; sign: number }
const BLVD = new Map<string, Blvd | null>();
const BLVD_OK = new Set<string>();
function blvdOf(bx: number, bz: number): Blvd | null {
  const k = bx + ',' + bz;
  if (BLVD.has(k)) return BLVD.get(k)!;
  let b: Blvd | null = null;
  if (zh(bx, bz, 951) < 0.45) {
    const axis = zh(bx, bz, 952) < 0.5 ? 'x' : 'z';
    const a = (zh(bx, bz, 953) * 2) | 0, c = (zh(bx, bz, 954) * 4) | 0;
    const cells = [0, 1, 2].map((q) => (axis === 'x' ? [bx * SB + a + q, bz * SB + c] : [bx * SB + c, bz * SB + a + q]) as [number, number]);
    // never over the plaza, the church, the overpass yards or a fixed yard
    const bad = cells.some(([x, z]) => (x >= -1 && x <= 1 && z >= -2 && z <= 1) || (x >= -4 && x <= -2 && z >= 0 && z <= 1) || ZONE_FIX[x + ',' + z]);
    if (!bad) b = { cells, axis, sign: zh(bx, bz, 955) < 0.5 ? -1 : 1 };
  }
  BLVD.set(k, b);
  return b;
}
const blvdCell = (cx: number, cz: number): boolean => !!blvdOf(Math.floor(cx / SB), Math.floor(cz / SB))?.cells.some(([x, z]) => x === cx && z === cz);
const blvdOk = (bx: number, bz: number): boolean => { district(bx, bz); return BLVD_OK.has(bx + ',' + bz); };
const SMOOTH = new Map<string, boolean>();
/** A boulevard cell (validated): its ground is the smooth street surface, no terrace and no banks. */
function smoothCell(cx: number, cz: number): boolean {
  const k = cx + ',' + cz;
  let v = SMOOTH.get(k);
  if (v === undefined) { v = blvdCell(cx, cz) && blvdOk(Math.floor(cx / SB), Math.floor(cz / SB)); SMOOTH.set(k, v); }
  return v;
}
/** Centre line of the boulevard through district (bx, bz) (world x, z), or null. Starts and ends on the
 *  edge of the cross roads, leaving them square; snakes through the 3 blocks in between. */
/** Boulevard of district (bx, bz): its axis ('x' = runs along x) and centre-line points, or null. */
export function blvdInfo(bx: number, bz: number): { axis: 'x' | 'z'; path: [number, number][] } | null {
  const b = blvdOf(bx, bz), path = blvdPath(bx, bz);
  return b && path ? { axis: b.axis, path } : null;
}
export function blvdPath(bx: number, bz: number): [number, number][] | null {
  const b = blvdOf(bx, bz);
  if (!b || !blvdOk(bx, bz)) return null;
  const [x0, z0] = b.cells[0], A = 6 * b.sign;
  // along the strip: u from the first block's road line, v across (0 = the strip's middle line)
  // straight for the first and last ~8 m (cars swing in and out there on an arc), a long S between
  const pts: [number, number][] = [[2, 0], [5.2, 0], [10, 0], [18, -A * 0.5], [30, -A], [45, 0], [60, A], [72, A * 0.5], [80, 0], [84.8, 0], [88, 0]];
  return pts.map(([u, v]) => (b.axis === 'x' ? [x0 * CELL + u, z0 * CELL + 15 + v] : [x0 * CELL + 15 + v, z0 * CELL + u]));
}
/** District size in cells (boulevards and lots are per district). */
export const DISTRICT = SB;
const SHAPES: [number, number][][] = [
  [[0, 0], [1, 0]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [1, 0], [2, 0], [3, 0]],
  [[0, 0], [1, 0], [2, 0], [3, 0]],
  [[0, 0], [1, 0], [2, 0], [2, 1]],
  [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
  [[0, 0], [1, 0], [2, 0], [1, 1]],
  [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
  [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [0, 2]],
  [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [3, 1]],
];
/** Closed road segments ('H i,L' / 'V L,j') of the district (bx, bz). */
const DIST = new Map<string, Set<string>>();
function district(bx: number, bz: number): Set<string> {
  const dk = bx + ',' + bz;
  let out = DIST.get(dk);
  if (out) return out;
  out = new Set<string>();
  DIST.set(dk, out);
  const bv = blvdOf(bx, bz);
  if (bv) {
    const segs = bv.axis === 'x' ? [`V${bv.cells[1][0]},${bv.cells[1][1]}`, `V${bv.cells[2][0]},${bv.cells[2][1]}`] : [`H${bv.cells[1][0]},${bv.cells[1][1]}`, `H${bv.cells[2][0]},${bv.cells[2][1]}`];
    if (bv.cells.every(([x, z]) => okCell(x, z)) && !segs.some((k) => RES_SEGS.has(k))) {
      BLVD_OK.add(bx + ',' + bz);
      for (const k of segs) out.add(k);
      return out;
    }
  }
  if (zh(bx, bz, 901) < 0.1) return out; // a plain district: every road stays
  for (let attempt = 0; attempt < 14; attempt++) {
    const r = (k: number) => zh(bx * 7 + attempt, bz * 5 + k, 917 + k);
    const base = SHAPES[(r(0) * SHAPES.length) | 0];
    const rot = (r(1) * 4) | 0, flip = r(2) < 0.5;
    let cells = base.map(([x, z]) => { let [u, v] = flip ? [z, x] : [x, z]; for (let q = 0; q < rot; q++) [u, v] = [-v, u]; return [u, v] as [number, number]; });
    const mx = Math.min(...cells.map((c) => c[0])), mz = Math.min(...cells.map((c) => c[1]));
    cells = cells.map(([x, z]) => [x - mx, z - mz]);
    const w = Math.max(...cells.map((c) => c[0])) + 1, d = Math.max(...cells.map((c) => c[1])) + 1;
    const ox = (r(3) * (4 - w + 1)) | 0, oz = (r(4) * (4 - d + 1)) | 0;
    const abs = cells.map(([x, z]) => [bx * SB + ox + x, bz * SB + oz + z] as [number, number]);
    if (!abs.every(([x, z]) => okCell(x, z))) continue;
    const has = new Set(abs.map(([x, z]) => x + ',' + z));
    const segs: string[] = [];
    for (const [x, z] of abs) {
      if (has.has(x + 1 + ',' + z)) segs.push(`V${x + 1},${z}`); // the road between (x, z) and (x + 1, z)
      if (has.has(x + ',' + (z + 1))) segs.push(`H${x},${z + 1}`);
    }
    if (segs.some((k) => RES_SEGS.has(k) || k === 'V-3,0')) continue;
    // arms lost per crossing: 3 would leave a dead end
    const lost = new Map<string, number>();
    for (const k of segs) {
      const [a, b] = k.slice(1).split(',').map(Number);
      const ends = k[0] === 'H' ? [[a, b], [a + 1, b]] : [[a, b], [a, b + 1]];
      for (const [X, Z] of ends) lost.set(X + ',' + Z, (lost.get(X + ',' + Z) ?? 0) + 1);
    }
    if ([...lost.values()].some((n) => n === 3)) continue;
    for (const k of segs) out.add(k);
    break;
  }
  return out;
}
function closed(h: boolean, a: number, b: number): boolean {
  // the segment's cells decide its district (both cells of an inner segment are in the same one)
  const [cx, cz] = h ? [a, b] : [a, b];
  return district(Math.floor(cx / SB), Math.floor(cz / SB)).has((h ? 'H' : 'V') + a + ',' + b);
}
/** All four arms of the crossing at road lines (X, Z) are gone: it lies inside a merged lot. */
export function crossingGone(X: number, Z: number): boolean {
  return closed(true, X - 1, Z) && closed(true, X, Z) && closed(false, X, Z - 1) && closed(false, X, Z);
}
/** The road along x at z = L·CELL between x = i·CELL and (i+1)·CELL is gone (a merged lot). */
export const closedH = (i: number, L: number): boolean => closed(true, i, L);
/** The road along z at x = L·CELL between z = j·CELL and (j+1)·CELL is gone. */
export const closedV = (L: number, j: number): boolean => closed(false, L, j);
/** Is (x, z) on a road segment that became part of a lot (not in a crossing)? */
export function onClosedRoad(x: number, z: number): boolean {
  const X = Math.round(x / CELL), Z = Math.round(z / CELL);
  const dx = Math.abs(x - X * CELL), dz = Math.abs(z - Z * CELL);
  if (dz <= 5 && dx > 5) return closedH(Math.floor(x / CELL), Z);
  if (dx <= 5 && dz > 5) return closedV(X, Math.floor(z / CELL));
  if (dx <= 5 && dz <= 5) return crossingGone(X, Z);
  return false;
}
/** Can traffic drive from the crossing at road lines (X, Z) in direction (dx, dz) (unit axis)? */
export function armOpen(X: number, Z: number, dx: number, dz: number): boolean {
  if (dx > 0) return !closedH(X, Z);
  if (dx < 0) return !closedH(X - 1, Z);
  if (dz > 0) return !closedV(X, Z);
  return !closedV(X, Z - 1);
}
