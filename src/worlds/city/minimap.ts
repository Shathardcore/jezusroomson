/**
 * City minimap (bottom right): streets and blocks around me, turned so that up is where I look.
 * Shows the arrival plaza (the city centre, with the portal home), the church, other players (their
 * colour + first letter), and the current job / race target. Whatever is off the map sits on the rim
 * as an arrow with the distance, so the centre and friends can always be found.
 * M opens the full city map (north up, wheel = zoom, drag = pan, click = waypoint, legend); M / Esc closes it.
 */
import { t, type Key } from '@/i18n';
import { bld, CELL, closedH, closedV, crossingGone, zone, type Zone } from './gen';

export interface MapDot {
  x: number; z: number; label: string; color: string;
  kind: 'player' | 'target' | 'home' | 'poi';
  /** poi: emoji drawn as a line icon (ui/icons.ts tints canvas text); minor ones hide when zoomed out */
  icon?: string; minor?: boolean;
}
/** POI labels that are ids (the city passes ids for a few places) → text keys. */
const LABELS: Record<string, Key> = { workshop: 'mm.k.workshop', church: 'mm.k.church', booth: 'mm.k.booth', repair: 'mm.k.repair' };
const ZONE_FILL: Record<Zone, string> = { park: 'rgba(70,150,80,.6)', lake: 'rgba(60,120,200,.65)', dirt: 'rgba(150,110,70,.6)', skate: 'rgba(120,110,150,.6)', blvd: 'rgba(90,120,96,.6)' };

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
  /** full-screen map */
  private big: HTMLDivElement | null = null;
  private bigCv: HTMLCanvasElement | null = null;
  private view = { x: 0, z: 0, r: 260 };
  private last = { px: 0, pz: 0, yaw: 0, dots: [] as MapDot[] };
  /** a point the player marked on the big map (shown as a target until reached or cleared) */
  waypoint: { x: number; z: number } | null = null;

  get open(): boolean { return !!this.big; }

  constructor(private onOpen: (open: boolean) => void = () => {}) {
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
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      if (e.code === 'Escape' && this.big) { e.stopImmediatePropagation(); e.preventDefault(); this.toggle(false); return; }
      if (e.code !== 'KeyM' || e.repeat) return;
      if (!this.big && document.querySelector('#ui > *')) return; // a menu / shop is open
      this.toggle(!this.big);
    };
    addEventListener('keydown', kd, true);
    this.off = () => { removeEventListener('keydown', kd, true); this.toggle(false); };
  }

  /** Open / close the full city map. */
  toggle(on: boolean): void {
    if (on === !!this.big) return;
    if (!on) { this.big?.remove(); this.big = this.bigCv = null; this.onOpen(false); return; }
    const wrap = document.createElement('div');
    wrap.className = 'citymap';
    const cv = document.createElement('canvas');
    const side = document.createElement('div');
    side.className = 'citymap-side';
    const title = document.createElement('h2');
    title.textContent = t('mm.title');
    const legend = document.createElement('div');
    legend.className = 'citymap-legend';
    const seen = new Set<string>();
    for (const d of this.last.dots) {
      if (d.kind !== 'poi' || !d.icon || seen.has(d.icon + d.label)) continue;
      if (d.minor && seen.has(d.icon)) continue;
      seen.add(d.icon + d.label); seen.add(d.icon);
      const row = document.createElement('div');
      const ic = document.createElement('b');
      ic.textContent = d.icon; ic.style.color = d.color;
      const tx = document.createElement('span');
      tx.textContent = d.minor ? t(('mm.k.' + d.label) as Key) : d.label in LABELS ? t(LABELS[d.label]) : d.label;
      row.append(ic, tx);
      legend.append(row);
    }
    const hint = document.createElement('small');
    hint.textContent = t('mm.bigHint');
    side.append(title, legend, hint);
    wrap.append(cv, side);
    document.getElementById('hud')?.append(wrap);
    this.big = wrap; this.bigCv = cv;
    this.view = { x: this.last.px, z: this.last.pz, r: 260 };
    // wheel = zoom, drag = pan, click = waypoint (click it again to clear)
    let drag: { x: number; y: number; moved: boolean } | null = null;
    const toWorld = (ex: number, ey: number) => {
      const rc = cv.getBoundingClientRect(), k = (rc.width / 2) / this.view.r;
      return { x: this.view.x + (ex - rc.left - rc.width / 2) / k, z: this.view.z + (ey - rc.top - rc.height / 2) / k };
    };
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.view.r = Math.min(900, Math.max(90, this.view.r * (e.deltaY > 0 ? 1.15 : 1 / 1.15))); });
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const rc = cv.getBoundingClientRect(), k = (rc.width / 2) / this.view.r;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (!drag.moved) return;
      this.view.x -= dx / k; this.view.z -= dy / k;
      drag.x = e.clientX; drag.y = e.clientY;
    });
    cv.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved) {
        const w = toWorld(e.clientX, e.clientY);
        const rc = cv.getBoundingClientRect(), k = (rc.width / 2) / this.view.r;
        this.waypoint = this.waypoint && Math.hypot(this.waypoint.x - w.x, this.waypoint.z - w.z) * k < 14 ? null : w;
      }
      drag = null;
    });
    this.onOpen(true);
  }

  set visible(v: boolean) { this.el.style.display = v ? '' : 'none'; }

  /** `yaw`: where I look (0 = -Z, as the player's yaw). Redraws ~20 times a second. */
  update(dt: number, px: number, pz: number, yaw: number, dots: MapDot[]): void {
    this.last = { px, pz, yaw, dots };
    if (this.waypoint && Math.hypot(this.waypoint.x - px, this.waypoint.z - pz) < 8) this.waypoint = null;
    if (this.big) this.drawBig(px, pz, yaw, dots);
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
    drawCells(g, px, pz, this.range * 1.45);
    g.restore();
    // north tick on the rim
    const [nx, ny] = rim(R, map(px, pz - 1000));
    g.fillStyle = 'rgba(241,236,248,.75)';
    g.font = '700 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t('mm.north'), nx, ny);
    // places: icons, only while on the map (no rim arrows, they would bury the friends)
    g.font = '12px system-ui, sans-serif';
    for (const d of dots) {
      if (d.kind !== 'poi' || (d.minor && this.want === FAR)) continue;
      const [x, y] = map(d.x, d.z);
      if (Math.hypot(x - R, y - R) > R - 8) continue;
      g.fillStyle = 'rgba(14,12,24,.85)';
      g.beginPath(); g.arc(x, y, 7.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = d.color; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = d.color;
      g.fillText(d.icon ?? '•', x, y + 0.5);
    }
    // dots: inside → marker, outside → arrow on the rim with the distance
    for (const d of dots) {
      if (d.kind === 'poi') continue;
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

  /** The full map: north up, my arrow turns, labels next to the places. */
  private drawBig(px: number, pz: number, yaw: number, dots: MapDot[]): void {
    const cv = this.bigCv!;
    const S = Math.round(Math.min(innerWidth - 300, innerHeight - 60, 900));
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(S * dpr)) { cv.width = cv.height = Math.round(S * dpr); cv.style.width = cv.style.height = S + 'px'; }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R = S / 2, k = R / this.view.r, vx = this.view.x, vz = this.view.z;
    const map = (x: number, z: number): [number, number] => [R + (x - vx) * k, R + (z - vz) * k];
    g.fillStyle = '#0e0c18';
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(56,58,72,1)';
    g.fillRect(0, 0, S, S);
    g.save();
    g.translate(R, R); g.scale(k, k); g.translate(-vx, -vz);
    drawCells(g, vx, vz, this.view.r * 1.5);
    g.restore();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // places with their names
    for (const d of dots) {
      if (d.kind !== 'poi' || (d.minor && this.view.r > 420)) continue;
      const [x, y] = map(d.x, d.z);
      if (x < -20 || y < -20 || x > S + 20 || y > S + 20) continue;
      g.fillStyle = 'rgba(14,12,24,.9)';
      g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
      g.strokeStyle = d.color; g.lineWidth = 1.6; g.stroke();
      g.font = '15px system-ui, sans-serif';
      g.fillStyle = d.color;
      g.fillText(d.icon ?? '•', x, y + 0.5);
      if (!d.minor && this.view.r < 520) {
        g.font = '700 11px system-ui, sans-serif';
        const name = d.label in LABELS ? t(LABELS[d.label]) : d.label;
        const w = g.measureText(name).width + 10;
        g.fillStyle = 'rgba(14,12,24,.78)';
        g.fillRect(x - w / 2, y + 14, w, 16);
        g.fillStyle = '#f1ecf8';
        g.fillText(name, x, y + 22.5);
      }
    }
    // home, friends, targets, the waypoint
    const all = this.waypoint ? [...dots, { x: this.waypoint.x, z: this.waypoint.z, label: t('mm.wp'), color: '#7ad0ff', kind: 'target' as const }] : dots;
    for (const d of all) {
      if (d.kind === 'poi') continue;
      const [x, y] = map(d.x, d.z);
      g.fillStyle = d.color; g.strokeStyle = '#0e0c18'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, d.kind === 'target' ? 7 : 8, 0, Math.PI * 2); g.stroke(); g.fill();
      if (d.kind === 'target') { g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.strokeStyle = d.color; g.lineWidth = 2; g.stroke(); }
      g.font = '700 11px system-ui, sans-serif';
      g.fillStyle = '#f1ecf8';
      g.fillText(d.label, x, y - 17);
    }
    // me
    const [mx, my] = map(px, pz);
    g.save();
    g.translate(mx, my); g.rotate(-yaw);
    g.fillStyle = '#ffd24a'; g.strokeStyle = '#0e0c18'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath();
    g.stroke(); g.fill();
    g.restore();
    // north + scale bar
    g.font = '800 14px system-ui, sans-serif';
    g.fillStyle = '#f1ecf8';
    g.fillText(t('mm.north') + ' ↑', S - 28, 20);
    const bar = this.view.r > 400 ? 200 : this.view.r > 180 ? 100 : 50;
    g.fillRect(16, S - 22, bar * k, 3);
    g.font = '700 11px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(`${bar} м`, 16, S - 32);
  }

  dispose(): void { this.off(); this.el.remove(); }
}

/** Clamp a map point onto the rim (inset by `m`). */
function rim(R: number, [x, y]: [number, number], m = 9): [number, number] {
  const a = Math.atan2(y - R, x - R);
  return [R + Math.cos(a) * (R - m), R + Math.sin(a) * (R - m)];
}

/** Blocks of the city around (px, pz) within r metres, in world units (the caller sets the transform). */
function drawCells(g: CanvasRenderingContext2D, px: number, pz: number, r: number): void {
    // blocks: lawns of every cell, buildings on top, then the road strips
    const cx0 = Math.floor((px - r) / CELL), cx1 = Math.floor((px + r) / CELL);
    const cz0 = Math.floor((pz - r) / CELL), cz1 = Math.floor((pz + r) / CELL);
    g.fillStyle = 'rgba(70,74,92,.55)';
    for (let i = cx0; i <= cx1; i++) for (let j = cz0; j <= cz1; j++) {
      const zn = zone(i, j);
      g.fillStyle = zn ? ZONE_FILL[zn] : 'rgba(70,74,92,.55)';
      g.fillRect(i * CELL + 5, j * CELL + 5, CELL - 10, CELL - 10);
    }
    // merged lots: the road between two blocks is gone
    g.fillStyle = 'rgba(90,120,96,.6)';
    for (let i = cx0; i <= cx1; i++) for (let j = cz0; j <= cz1; j++) {
      if (closedV(i + 1, j)) g.fillRect((i + 1) * CELL - 5, j * CELL + 5, 10, CELL - 10);
      if (closedH(i, j + 1)) g.fillRect(i * CELL + 5, (j + 1) * CELL - 5, CELL - 10, 10);
      if (crossingGone(i + 1, j + 1)) g.fillRect((i + 1) * CELL - 5, (j + 1) * CELL - 5, 10, 10);
    }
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
}
