/**
 * City minimap (bottom right): streets and blocks around me, turned so that up is where I look.
 * Shows the arrival plaza (the city centre, with the portal home), the church, other players (their
 * colour + first letter), and the current job / race target. Whatever is off the map sits on the rim
 * as an arrow with the distance, so the centre and friends can always be found. M zooms out.
 */
import { t } from '@/i18n';
import { bld, CELL } from './gen';

export interface MapDot { x: number; z: number; label: string; color: string; kind: 'player' | 'target' | 'home' }

const SIZE = 172;
const NEAR = 95; // metres from the centre of the map to its rim
const FAR = 380;

export class Minimap {
  private el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private t = 0;
  private range = NEAR;
  private want = NEAR;
  private off: () => void;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'minimap';
    this.cv = document.createElement('canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = this.cv.height = Math.round(SIZE * dpr);
    this.g = this.cv.getContext('2d')!;
    this.g.scale(dpr, dpr);
    const hint = document.createElement('small');
    hint.textContent = t('mm.hint');
    this.el.append(this.cv, hint);
    document.getElementById('hud')?.append(this.el); // #ui is the menu's and is cleared when it closes
    const kd = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.repeat || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      this.want = this.want === NEAR ? FAR : NEAR;
      this.el.classList.toggle('far', this.want === FAR);
    };
    addEventListener('keydown', kd);
    this.off = () => removeEventListener('keydown', kd);
  }

  set visible(v: boolean) { this.el.style.display = v ? '' : 'none'; }

  /** `yaw`: where I look (0 = -Z, as the player's yaw). Redraws ~20 times a second. */
  update(dt: number, px: number, pz: number, yaw: number, dots: MapDot[]): void {
    this.range += (this.want - this.range) * Math.min(1, dt * 6);
    if ((this.t -= dt) > 0) return;
    this.t = 0.05;
    const g = this.g, R = SIZE / 2, k = R / this.range;
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath();
    g.arc(R, R, R - 1, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(14,12,24,.78)';
    g.fillRect(0, 0, SIZE, SIZE);
    // world → map: rotate so my view direction points up
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const map = (x: number, z: number): [number, number] => {
      const dx = x - px, dz = z - pz;
      // forward (-sin yaw, -cos yaw) → up, right (cos yaw, -sin yaw) → right
      const right = dx * c - dz * s, fwd = -dx * s - dz * c;
      return [R + right * k, R - fwd * k];
    };
    g.save();
    g.translate(R, R);
    g.rotate(yaw);
    g.scale(k, k);
    g.translate(-px, -pz);
    // blocks: lawns of every cell, buildings on top, then the road strips
    const r = this.range * 1.45;
    const cx0 = Math.floor((px - r) / CELL), cx1 = Math.floor((px + r) / CELL);
    const cz0 = Math.floor((pz - r) / CELL), cz1 = Math.floor((pz + r) / CELL);
    g.fillStyle = 'rgba(70,74,92,.55)';
    for (let i = cx0; i <= cx1; i++) for (let j = cz0; j <= cz1; j++) g.fillRect(i * CELL + 5, j * CELL + 5, CELL - 10, CELL - 10);
    g.fillStyle = 'rgba(150,140,190,.75)';
    for (let i = cx0; i <= cx1; i++) for (let j = cz0; j <= cz1; j++) {
      const b = bld(i, j);
      if (b) g.fillRect(b.x0, b.z0, b.w, b.d);
    }
    // the church cell and the arrival plaza
    g.fillStyle = 'rgba(255,210,74,.55)';
    g.fillRect(12, 10.4, 11.4, 11.2);
    g.fillStyle = 'rgba(91,227,168,.35)';
    g.fillRect(5, -25, 20, 20);
    g.restore();
    // north tick on the rim
    const [nx, ny] = rim(R, map(px, pz - 1000));
    g.fillStyle = 'rgba(241,236,248,.75)';
    g.font = '700 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t('mm.north'), nx, ny);
    // dots: inside → marker, outside → arrow on the rim with the distance
    for (const d of dots) {
      const [x, y] = map(d.x, d.z);
      const dist = Math.hypot(d.x - px, d.z - pz);
      const inside = Math.hypot(x - R, y - R) < R - 10;
      const [ex, ey] = inside ? [x, y] : rim(R, [x, y], 12);
      g.fillStyle = d.color;
      g.strokeStyle = '#0e0c18';
      g.lineWidth = 2;
      if (!inside) {
        const a = Math.atan2(y - R, x - R);
        g.save();
        g.translate(ex, ey);
        g.rotate(a);
        g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, -6); g.lineTo(-5, 6); g.closePath();
        g.stroke(); g.fill();
        g.restore();
        g.font = '700 9px system-ui, sans-serif';
        g.fillStyle = '#f1ecf8';
        const tx = ex - Math.cos(a) * 16, ty = ey - Math.sin(a) * 12;
        g.fillText(`${d.label} ${dist >= 1000 ? (dist / 1000).toFixed(1) + 'k' : Math.round(dist)}`, tx, ty);
        continue;
      }
      if (d.kind === 'home') {
        g.beginPath(); g.moveTo(ex, ey - 7); g.lineTo(ex + 7, ey); g.lineTo(ex + 4, ey); g.lineTo(ex + 4, ey + 6); g.lineTo(ex - 4, ey + 6); g.lineTo(ex - 4, ey); g.lineTo(ex - 7, ey); g.closePath();
        g.stroke(); g.fill();
      } else if (d.kind === 'target') {
        g.beginPath(); g.arc(ex, ey, 6, 0, Math.PI * 2); g.stroke(); g.fill();
        g.beginPath(); g.arc(ex, ey, 10, 0, Math.PI * 2); g.strokeStyle = d.color; g.lineWidth = 1.5; g.stroke();
      } else {
        g.beginPath(); g.arc(ex, ey, 6.5, 0, Math.PI * 2); g.stroke(); g.fill();
        g.fillStyle = '#0e0c18';
        g.font = '800 9px system-ui, sans-serif';
        g.fillText(d.label.slice(0, 1).toUpperCase(), ex, ey + 0.5);
      }
    }
    g.restore();
    // me: an arrow in the middle, always pointing up; the rim
    g.fillStyle = '#ffd24a';
    g.strokeStyle = '#0e0c18';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(R, R - 8); g.lineTo(R + 6, R + 6); g.lineTo(R, R + 3); g.lineTo(R - 6, R + 6); g.closePath();
    g.stroke(); g.fill();
    g.beginPath();
    g.arc(R, R, R - 1.5, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,255,255,.28)';
    g.lineWidth = 2;
    g.stroke();
  }

  dispose(): void { this.off(); this.el.remove(); }
}

/** Clamp a map point onto the rim (inset by `m`). */
function rim(R: number, [x, y]: [number, number], m = 9): [number, number] {
  const a = Math.atan2(y - R, x - R);
  return [R + Math.cos(a) * (R - m), R + Math.sin(a) * (R - m)];
}
