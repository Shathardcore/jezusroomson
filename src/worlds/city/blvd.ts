/** Boulevard curves shared by the look (layout.ts) and the traffic (traffic.ts): one sampling, so cars follow the drawn road. */
import * as THREE from 'three';
import { blvdInfo, CELL, DISTRICT } from './gen';

/** Points along the centre line of a boulevard path, ~0.8 m apart. */
export function blvdSamples(path: [number, number][]): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  return curve.getSpacedPoints(Math.ceil(curve.getLength() / 0.8));
}

/** A way into a boulevard for traffic: the mouth on the cross road, the heading into it, the lane to follow and where it comes out. */
export interface Mouth { x: number; z: number; hd: number; lane: [number, number][]; ex: number; ez: number }
const cache = new Map<string, Mouth[]>();
/** Both ways (forward, backward) through the boulevard of district (bx, bz); lanes keep to the right. */
export function mouthsOf(bx: number, bz: number, laneOff: number): Mouth[] {
  const k = bx + ',' + bz;
  let m = cache.get(k);
  if (m) return m;
  m = [];
  const info = blvdInfo(bx, bz);
  if (info) {
    const c = blvdSamples(info.path).map((p) => [p.x, p.z] as [number, number]);
    for (const pts of [c, [...c].reverse()]) {
      const lane = pts.map(([x, z], i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
        // heading h: forward = (-sin h, -cos h), right = (cos h, -sin h) (the game's lane convention)
        const h = Math.atan2(-tx / tl, -tz / tl);
        return [x + Math.cos(h) * laneOff, z - Math.sin(h) * laneOff] as [number, number];
      });
      // the mouths sit on the cross roads' centre lines (2 m before the first point, along the axis)
      const [x0, z0] = pts[0], [x1, z1] = pts[pts.length - 1];
      const dx = Math.sign(x1 - x0) * (info.axis === 'x' ? 1 : 0), dz = Math.sign(z1 - z0) * (info.axis === 'z' ? 1 : 0);
      const mx = x0 - dx * 2, mz = z0 - dz * 2, ex = x1 + dx * 2, ez = z1 + dz * 2;
      m.push({ x: mx, z: mz, hd: Math.atan2(-dx, -dz), lane, ex, ez });
    }
  }
  cache.set(k, m);
  return m;
}
/** Every boulevard way near (x, z). */
export function mouthsNear(x: number, z: number, laneOff: number): Mouth[] {
  const bx = Math.floor(x / CELL / DISTRICT), bz = Math.floor(z / CELL / DISTRICT);
  const out: Mouth[] = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...mouthsOf(bx + i, bz + j, laneOff));
  return out;
}
