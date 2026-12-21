/**
 * Infinite procedural city: 30 m cells, roads on cell borders, one building per cell
 * (hash from the classic game so the layout stays familiar). ~10% of cells are parks.
 */
import { CHURCH_SOLIDS, WALLH, inChurch } from './church';

export const CELL = 30;
export const ROAD = 5; // half width of the road strip around each cell border

export interface Bld { x0: number; z0: number; w: number; d: number; h: number; c: number }

export function bld(cx: number, cz: number): Bld | null {
  if (cx === 0 && (cz === -1 || cz === 0)) return null; // arrival plaza + the church cell
  let h = ((cx * 73856093) ^ (cz * 19349663)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  if (h % 1000 < 100) return null;
  // B5: more open ground (dirt, skate plazas, lakes) away from the plaza, where nothing else looks for houses
  if (h % 1000 < 190 && !(cx >= -3 && cx <= 3 && cz >= -3 && cz <= 2)) return null;
  const w = 10 + ((h >>> 3) % 7), d = 10 + ((h >>> 6) % 7), hh = 10 + ((h >>> 9) % 50);
  return { x0: cx * CELL + 6 + ((h >>> 12) % (19 - w)), z0: cz * CELL + 6 + ((h >>> 15) % (19 - d)), w, d, h: hh, c: (h >>> 18) % 5 };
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
  const b = bld(Math.floor(x / CELL), Math.floor(z / CELL));
  return !!b && !!fn(b.x0, b.z0, b.x0 + b.w, b.z0 + b.d, b.h);
}

/** All solid boxes within `cells` cells of (x, z) (for web anchors and camera tests). */
export function solidsAround(x: number, z: number, cells = 2): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  const cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL);
  for (let i = -cells; i <= cells; i++) for (let j = -cells; j <= cells; j++) {
    const b = bld(cx0 + i, cz0 + j);
    if (b) out.push([b.x0, b.z0, b.x0 + b.w, b.z0 + b.d, b.h]);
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
  let g = Math.max(terrainH(x, z), kitTop(x, z, y, step, m));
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
export type Zone = 'park' | 'lake' | 'dirt' | 'skate';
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
/** Ground height of the off-road cells (0 elsewhere). Smooth hills, flat 3 m border so kerbs meet the street. */
export function terrainH(x: number, z: number): number {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const u = x - cx * CELL, v = z - cz * CELL;
  if (u < 5.6 || u > 24.4 || v < 5.6 || v > 24.4) return 0;
  if (zone(cx, cz) !== 'dirt') return 0;
  const e0 = Math.min(u - 5.6, 24.4 - u, v - 5.6, 24.4 - v) / 3;
  const e = e0 >= 1 ? 1 : e0 * e0 * (3 - 2 * e0);
  let h = 0;
  for (const [hx, hz, r, a] of HILLS[hillsOf(cx, cz)]) h += a * Math.exp(-((u - hx) ** 2 + (v - hz) ** 2) / (r * r));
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
  let g = 0;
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
