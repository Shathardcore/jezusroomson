/**
 * Infinite procedural city: 30 m cells, roads on cell borders, one building per cell
 * (hash from the classic game so the layout stays familiar). ~10% of cells are parks.
 */
import { CHURCH_SOLIDS } from './church';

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

/** Nearest road line coordinate (multiples of CELL). */
export const roadLine = (v: number) => Math.round(v / CELL) * CELL;
