/**
 * Crayon-on-paper kit for the drawn world (same hand as the classic kid drawing behind the door):
 * paper grain, wobbly outlines, crayon scribble fills. Everything is MeshBasic (unlit, like a drawing).
 */
import * as THREE from 'three';
import { canvasTex, rng } from '@/engine/build';

export type C = CanvasRenderingContext2D;

export function crayonKit(seed = 14) {
  const R0 = rng(seed);
  const R = (a: number, b: number) => a + R0() * (b - a);
  const scrib = (x: C, col: string, x0: number, y0: number, w: number, h: number, n: number, lw = 3, ang: number | null = null) => {
    x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'round'; x.globalAlpha = 0.85;
    for (let i = 0; i < n; i++) {
      const a = ang === null ? R(-0.6, 0.6) : ang + R(-0.15, 0.15), cx = x0 + R(0, w), cy = y0 + R(0, h), l = R(10, 40);
      x.beginPath(); x.moveTo(cx - Math.cos(a) * l, cy - Math.sin(a) * l);
      x.quadraticCurveTo(cx + R(-4, 4), cy + R(-4, 4), cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke();
    }
    x.globalAlpha = 1;
  };
  const wob = (x: C, pts: number[][], col: string, lw = 5) => {
    x.strokeStyle = col; x.lineWidth = lw; x.lineJoin = 'round'; x.lineCap = 'round'; x.beginPath();
    pts.forEach((p, i) => { const px = p[0] + R(-2, 2), py = p[1] + R(-2, 2); if (i) x.lineTo(px, py); else x.moveTo(px, py); });
    x.stroke();
  };
  const circ = (cx: number, cy: number, r: number, n = 30) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const paper = (x: C, w: number, h: number, col = '#fbf7ec') => {
    x.fillStyle = col; x.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h) / 180; i++) { x.fillStyle = `rgba(120,100,60,${R(0.02, 0.06)})`; x.fillRect(R(0, w), R(0, h), 1, 1); }
  };
  const tex = (w: number, h: number, f: (x: C, w: number, h: number) => void, rep?: [number, number]) => {
    const t = canvasTex(w, h, f);
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); }
    return t;
  };
  /** Unlit drawing material (slightly dimmed so bloom does not blow the paper out). */
  const B = (map: THREE.Texture, o: THREE.MeshBasicMaterialParameters = {}) =>
    new THREE.MeshBasicMaterial({ map, toneMapped: false, color: 0xa4a4a4, ...o });
  const S = (map: THREE.Texture) => new THREE.SpriteMaterial({ map, toneMapped: false, color: 0xa4a4a4 });
  /** Cut-out: a drawing on a thin double-sided card with alpha. */
  const cut = (map: THREE.Texture) => B(map, { transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  return { R, scrib, wob, circ, paper, tex, B, S, cut };
}
export type Kit = ReturnType<typeof crayonKit>;

/** Crayon colours handed to players in the co-op games (index = player slot). */
export const CRAYONS = [
  { css: '#ff4a4a', hex: 0xff4a4a, key: 'dw.c.red' },
  { css: '#3f7dff', hex: 0x3f7dff, key: 'dw.c.blue' },
  { css: '#ffd23b', hex: 0xffd23b, key: 'dw.c.yellow' },
  { css: '#3fc85a', hex: 0x3fc85a, key: 'dw.c.green' },
] as const;
/** Two crayons on one tile = their mix. */
export const mixCss = (a: number, b: number) => {
  const k = [a, b].sort().join('');
  return ({ '01': '#9a4ad8', '02': '#ff9a2a', '03': '#8a7a2a', '12': '#3fbf9a', '13': '#2a9aa8', '23': '#a8e03a' } as Record<string, string>)[k] ?? '#777';
};
