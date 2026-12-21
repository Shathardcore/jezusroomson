/**
 * Canvas board of «Карандашград»: a crayon drawing on paper. The static sheet (tiles, names, prices)
 * is drawn once per language; owners, floors, tokens and dice are drawn on top every frame
 * while something moves.
 */
import { t } from '@/i18n';
import { circle, FONT, hatch, line, paper, rect, rng, text, type G } from '../crayon';
import { PCOL } from '../shell';
import { GROUPS, N, TILES, tileName, type Mono } from './rules';

export const S = 1000;
const C = S / 8;
const INK = '#3a2a4a';

export function cellOf(k: number): [number, number] {
  if (k <= 7) return [7 - k, 7];
  if (k <= 14) return [0, 7 - (k - 7)];
  if (k <= 21) return [k - 14, 0];
  return [7, k - 21];
}
export function tileAt(x: number, y: number): number {
  const col = Math.floor(x / C), row = Math.floor(y / C);
  for (let k = 0; k < N; k++) { const [c, r] = cellOf(k); if (c === col && r === row) return k; }
  return -1;
}
/** Which side the district band sits on (towards the middle of the board). */
function band(k: number): [number, number, number, number] {
  const [c, r] = cellOf(k);
  const x = c * C, y = r * C, b = C * 0.24;
  if (r === 7) return [x, y, C, b];
  if (c === 0) return [x + C - b, y, b, C];
  if (r === 0) return [x, y + C - b, C, b];
  return [x, y, b, C];
}

function drawStatic(g: G): void {
  paper(g, S, S, 11);
  // inner field: a faint crayon city
  hatch(g, C + 10, C + 10, S - 2 * C - 20, S - 2 * C - 20, 'rgba(180,140,220,.18)', 0.4, 9);
  for (let k = 0; k < N; k++) {
    const d = TILES[k];
    const [c, r] = cellOf(k);
    const x = c * C, y = r * C;
    const corner = k % 7 === 0;
    if (d.k === 'lot') { const [bx, by, bw, bh] = band(k); hatch(g, bx + 3, by + 3, bw - 6, bh - 6, GROUPS[d.g!].c, 1.3, k * 11); }
    rect(g, x + 2, y + 2, C - 4, C - 4, INK, 2.4, k * 7);
    const [bx, by, bw, bh] = d.k === 'lot' ? band(k) : [x, y, 0, 0];
    // text area = the cell minus the band
    let tx = x + C / 2, ty = y + C / 2;
    if (d.k === 'lot') {
      if (bh < C) ty = by === y ? y + C * 0.6 : y + C * 0.4;
      else tx = bx === x ? x + C * 0.6 : x + C * 0.4;
    }
    const tw = d.k === 'lot' && bw < C ? C * 0.66 : C * 0.86;
    const r0 = rng(k * 97);
    const tilt = (r0() - 0.5) * 0.08;
    const name = t(tileName(k));
    if (corner) {
      if (d.k === 'start') {
        line(g, x + 30, y + 40, x + 95, y + 40, '#3bb85c', 6); line(g, x + 95, y + 40, x + 78, y + 26, '#3bb85c', 6); line(g, x + 95, y + 40, x + 78, y + 54, '#3bb85c', 6);
        text(g, name, x + C / 2, y + 76, C - 16, 22, INK, -0.05);
        text(g, '+200', x + C / 2, y + 102, C - 16, 15, '#3bb85c', 0.03);
      } else if (d.k === 'puddle') {
        circle(g, x + C / 2, y + C * 0.42, 34, '#3a7bd5', 'rgba(110,170,255,.55)', 3, 3);
        text(g, name, x + C / 2, y + C * 0.82, C - 14, 20, INK, 0.04);
      } else if (d.k === 'piggy') {
        circle(g, x + C / 2, y + C * 0.4, 30, '#c23d8e', 'rgba(255,150,200,.6)', 3, 8);
        line(g, x + C / 2 - 10, y + C * 0.4 - 30, x + C / 2 + 10, y + C * 0.4 - 30, INK, 4);
        text(g, name, x + C / 2, y + C * 0.82, C - 14, 20, INK, -0.04);
      } else {
        for (let i = 0; i < 5; i++) circle(g, x + 28 + i * 17, y + 38 + (i % 2) * 14, 7, '#3a7bd5', 'rgba(110,170,255,.7)', 2, i);
        text(g, name, x + C / 2, y + C * 0.76, C - 14, 20, INK, 0.05);
      }
      continue;
    }
    if (d.k === 'card') {
      text(g, '?', tx, ty - 12, C, 54, '#9b46d0', tilt * 3);
      text(g, name, tx, ty + 34, tw, 14, INK, tilt);
    } else if (d.k === 'tax') {
      text(g, name, tx, ty - 14, tw, 17, INK, tilt);
      text(g, '−' + d.tax, tx, ty + 28, tw, 20, '#d0384a', -tilt);
    } else {
      if (d.k === 'tram') {
        // a paper plane / boat doodle
        const px = tx, py = ty - 26;
        line(g, px - 26, py + 6, px + 26, py - 8, INK, 2.4); line(g, px + 26, py - 8, px - 8, py + 14, INK, 2.4); line(g, px - 8, py + 14, px - 26, py + 6, INK, 2.4);
      }
      text(g, name, tx, ty - (d.k === 'tram' ? 0 : 10), tw, 17, INK, tilt);
      text(g, String(d.price), tx, ty + 30, tw, 16, '#7a5a30', -tilt, 700);
    }
  }
  text(g, t('pg.mono'), S / 2, S * 0.33, S * 0.6, 70, '#b0408a', -0.06);
  line(g, S * 0.27, S * 0.385, S * 0.73, S * 0.37, '#ffb020', 7);
}

const cache = new Map<string, HTMLCanvasElement>();
function sheet(): HTMLCanvasElement {
  const key = t(tileName(1));
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = S;
    drawStatic(c.getContext('2d')!);
    cache.set(key, c);
  }
  return c;
}

function die(g: G, x: number, y: number, v: number, tilt: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.fillStyle = '#fffdf6';
  g.beginPath();
  g.roundRect(-34, -34, 68, 68, 14);
  g.fill();
  rect(g, -34, -34, 68, 68, INK, 3, v * 3);
  const P: Record<number, [number, number][]> = {
    1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  };
  g.fillStyle = INK;
  for (const [a, b] of P[v] ?? []) { g.beginPath(); g.arc(a * 16, b * 16, 6, 0, Math.PI * 2); g.fill(); }
  g.restore();
}

export interface View {
  /** Shown token position per seat (animated towards the real one). */
  pos: number[];
  sel: number;
  /** Dice animation 0..1 (1 = settled). */
  roll: number;
  me: number;
}

export function draw(g: G, st: Mono, v: View): void {
  g.drawImage(sheet(), 0, 0);
  // owners, mortgages, floors
  st.tiles.forEach((tl, k) => {
    if (tl.own < 0) return;
    const [c, r] = cellOf(k);
    const x = c * C, y = r * C;
    const col = PCOL[tl.own % PCOL.length];
    g.save();
    g.globalAlpha = 0.9;
    rect(g, x + 8, y + 8, C - 16, C - 16, col, 5, k);
    g.restore();
    if (tl.mort) hatch(g, x + 8, y + 8, C - 16, C - 16, 'rgba(60,50,70,.35)', 0.5, k);
    if (tl.lv && TILES[k].k === 'lot') {
      const [bx, by, bw, bh] = band(k);
      for (let i = 0; i < tl.lv; i++) {
        const hx = bw > bh ? bx + 18 + i * 30 : bx + bw / 2 - 10;
        const hy = bw > bh ? by + bh / 2 - 10 : by + 18 + i * 30;
        g.fillStyle = '#fffdf6';
        g.fillRect(hx, hy, 20, 20);
        rect(g, hx, hy, 20, 20, INK, 2.5, i + k);
        line(g, hx - 2, hy + 1, hx + 10, hy - 9, INK, 2.5); line(g, hx + 10, hy - 9, hx + 22, hy + 1, INK, 2.5);
      }
    }
  });
  if (v.sel >= 0) {
    const [c, r] = cellOf(v.sel);
    rect(g, c * C + 3, r * C + 3, C - 6, C - 6, '#ffb020', 6, 99);
  }
  // centre: round, piggy bank, dice
  text(g, t('mo.round', { r: Math.min(st.round, st.rounds), n: st.rounds }), S / 2, S * 0.44, S * 0.5, 26, INK, 0.02, 700);
  text(g, t('mo.pot', { m: st.pot }), S / 2, S * 0.49, S * 0.5, 24, '#c23d8e', -0.02, 700);
  const rolling = v.roll < 1;
  const r = rng(Math.floor(v.roll * 12) + st.rollN * 5);
  const a = rolling ? 1 + Math.floor(r() * 6) : st.dice[0], b = rolling ? 1 + Math.floor(r() * 6) : st.dice[1];
  const jit = rolling ? (r() - 0.5) * 0.8 : 0;
  die(g, S / 2 - 48, S * 0.6 + (rolling ? -Math.sin(v.roll * Math.PI) * 40 : 0), a, -0.15 + jit);
  die(g, S / 2 + 48, S * 0.6 + (rolling ? -Math.sin(v.roll * Math.PI) * 30 : 0), b, 0.12 - jit);
  // tokens
  const at = new Map<number, number[]>();
  st.seats.forEach((s, i) => { if (s.out) return; const p = v.pos[i] ?? s.pos; at.set(p, [...(at.get(p) ?? []), i]); });
  for (const [k, list] of at) {
    const [c, r2] = cellOf(k);
    list.forEach((i, n) => {
      const ox = (n % 3) - 1, oy = Math.floor(n / 3) - 0.5 * (list.length > 3 ? 1 : 0);
      const x = c * C + C / 2 + ox * 30, y = r2 * C + C / 2 + oy * 32 + (list.length > 3 ? 0 : 6);
      const col = PCOL[i % PCOL.length];
      g.save();
      g.shadowColor = 'rgba(0,0,0,.35)';
      g.shadowBlur = 6;
      g.shadowOffsetY = 3;
      g.fillStyle = col;
      g.beginPath(); g.arc(x, y, 17, 0, Math.PI * 2); g.fill();
      g.restore();
      circle(g, x, y, 17, i === st.turn ? '#fff' : INK, null, i === st.turn ? 4 : 2.5, i);
      g.fillStyle = INK;
      g.font = `800 18px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText((st.seats[i].name[0] ?? '?').toUpperCase(), x, y + 1);
      if (i === v.me) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 13, y - 13, 5, 0, Math.PI * 2); g.fill(); }
    });
  }
}
