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
  const w = 10 + ((h >>> 3) % 7), d = 10 + ((h >>> 6) % 7), hh = 10 + ((h >>> 9) % 50);
  return { x0: cx * CELL + 6 + ((h >>> 12) % (19 - w)), z0: cz * CELL + 6 + ((h >>> 15) % (19 - d)), w, d, h: hh, c: (h >>> 18) % 5 };
}

export function cityHit(x: number, z: number, r: number): boolean {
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
export function cityHitY(x: number, z: number, r: number, y: number): boolean {
  return eachSolid(x, z, (x0, z0, x1, z1, top) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r && top > y + 0.4);
}

/**
 * Highest surface at (x, z) that feet at height `y` can stand on (roofs, church roof, 0 = street).
 * `m` widens every roof by the walker's radius: walls block a body `r` away from them, so a roof that
 * ended exactly at the wall let you step off into that band and fall into a pocket you could not leave.
 */
export function cityGround(x: number, z: number, y: number, m = 0): number {
  let g = 0;
  eachSolid(x, z, (x0, z0, x1, z1, top) => {
    if (x >= x0 - m && x <= x1 + m && z >= z0 - m && z <= z1 + m && top <= y + 0.45 && top > g) g = top;
  });
  if (x >= 12 && x <= 23.4 && z >= 10.4 && z <= 21.6 && !(inChurch(x, z) && y < WALLH - 0.5)) {
    const rh = roofH(z);
    if (rh <= y + 0.6 && rh > g) g = rh;
  }
  return g;
}

/** Nearest road line coordinate (multiples of CELL). */
export const roadLine = (v: number) => Math.round(v / CELL) * CELL;
