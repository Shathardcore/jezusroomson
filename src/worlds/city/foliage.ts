/**
 * Walking (or pushing the camera) into a tree crown or a bush: the leaves do not vanish, the screen goes
 * green with leaves round the edges, stronger the deeper you are. Crowns are drawn double-sided (layout.ts)
 * so from inside you still see the foliage around you.
 */
import type * as THREE from 'three';
import type { Brk } from './layout';

let pattern: string | null = null;
function leafPattern(): string {
  if (pattern) return pattern;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const greens = ['#2f6a2a', '#3f8a34', '#4f9a3a', '#6aaa3a', '#245a22', '#88b848'];
  for (let i = 0; i < 260; i++) {
    const x = r() * 512, y = r() * 512, l = 18 + r() * 34, a = r() * Math.PI * 2;
    const col = greens[(r() * greens.length) | 0], al = 0.55 + r() * 0.4;
    // drawn 9 times (wrapped) so the tile has no seams
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      g.save(); g.translate(x + ox, y + oy); g.rotate(a);
      g.fillStyle = col;
      g.globalAlpha = al;
      g.beginPath(); g.ellipse(0, 0, l, l * 0.42, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(20,50,16,.5)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke();
      g.restore();
    }
  }
  return (pattern = c.toDataURL('image/png'));
}

export class LeafVeil {
  private el: HTMLDivElement;
  private k = 0;
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'leafveil';
    // green tint over everything + a ring of leaves that thins towards the middle (you still see out)
    const leaves = document.createElement('div');
    leaves.style.backgroundImage = `url(${leafPattern()})`;
    this.el.append(leaves);
    document.getElementById('hud')?.prepend(this.el); // under the rest of the HUD
  }
  /** How deep the camera is inside foliage (0..1) → veil opacity. */
  update(dt: number, cam: THREE.Vector3, brks: Brk[]): void {
    let d = 0;
    const sph = (x: number, y: number, z: number, r: number, sy = 1) => {
      const dx = cam.x - x, dy = (cam.y - y) / sy, dz = cam.z - z;
      const q = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
      if (q < 1) d = Math.max(d, 1 - q);
    };
    for (const b of brks) {
      if (Math.abs(b.x - cam.x) > 4 || Math.abs(b.z - cam.z) > 4) continue;
      const s = b.s;
      if (b.type === 't') {
        if (b.color === 0x2f6a3a) { sph(b.x, 2.7 * s, b.z, 1.2 * s); sph(b.x, 3.6 * s, b.z, 0.9 * s); }
        else { sph(b.x, 2.6 * s, b.z, 1.3 * s, 0.9); sph(b.x + 0.55 * s, 3.3 * s, b.z - 0.3 * s, 0.9 * s); }
      } else if (b.type === 'u') sph(b.x, 0.35, b.z, 0.62, 0.8);
    }
    const want = d > 0 ? Math.min(0.95, 0.5 + d * 1.4) : 0;
    this.k += (want - this.k) * Math.min(1, dt * 10);
    this.el.style.opacity = this.k < 0.01 ? '0' : this.k.toFixed(3);
  }
  dispose(): void { this.el.remove(); }
}
