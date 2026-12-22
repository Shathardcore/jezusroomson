/**
 * Canvas board of «Карандашград»: a crayon drawing on paper. The static sheet (tiles, names, prices)
 * is drawn once per language; owners, floors, tokens and dice are drawn on top every frame
 * while something moves.
 */
import { t } from '@/i18n';
import { circle, FONT, hatch, line, paper, rect, rng, text, type G } from '../crayon';
import { PCOL } from '../shell';
import { GROUPS, MAX_LV, N, TILES, tileName, type Mono } from './rules';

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

/** Third die of the quick mode: 1–3 pips, a bus, or the pencil man. */
function third(g: G, x: number, y: number, v: number, tilt: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.fillStyle = '#ffe9a8';
  g.beginPath();
  g.roundRect(-34, -34, 68, 68, 14);
  g.fill();
  rect(g, -34, -34, 68, 68, INK, 3, v * 5 + 1);
  g.fillStyle = INK;
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.lineCap = 'round';
  if (v >= 1 && v <= 3) {
    const P: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]] };
    for (const [a, b] of P[v]) { g.beginPath(); g.arc(a * 16, b * 16, 6, 0, Math.PI * 2); g.fill(); }
  } else if (v === 4) {
    // bus: body, windows, wheels
    g.strokeRect(-22, -12, 44, 22);
    for (let i = 0; i < 3; i++) g.strokeRect(-17 + i * 13, -7, 8, 7);
    g.beginPath(); g.arc(-12, 13, 5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(12, 13, 5, 0, Math.PI * 2); g.fill();
  } else if (v === 5) {
    // pencil man: round head, stick body, pencil-tip legs
    g.beginPath(); g.arc(0, -16, 7, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(0, -9); g.lineTo(0, 8);
    g.moveTo(-12, -3); g.lineTo(12, -3);
    g.moveTo(0, 8); g.lineTo(-9, 22);
    g.moveTo(0, 8); g.lineTo(9, 22);
    g.stroke();
  }
  g.restore();
}

/** Centre of a square on the sheet. */
export function tileXY(k: number): [number, number] {
  const [c, r] = cellOf(k);
  return [c * C + C / 2, r * C + C / 2];
}
/** Where the card deck lies in the middle of the board. */
export const DECK: [number, number] = [S / 2, S * 0.78];
export const CENTRE: [number, number] = [S / 2, S * 0.49];

/**
 * One visual effect of a game action: coins flying between tokens / to the bank, a rising label,
 * a stamp on a bought lot, a ring flash, a floor popping up, a splash in the Puddle, a card leaving the deck.
 * `at` / `dur` are in seconds of View.clock.
 */
export interface Fx {
  k: 'coin' | 'float' | 'stamp' | 'flash' | 'pop' | 'splash' | 'card';
  at: number;
  dur: number;
  a: [number, number];
  b?: [number, number];
  s?: string;
  c?: string;
  n?: number;
}

export interface View {
  /** Effects in play (index.ts adds them from state changes and drops the finished ones). */
  fx: Fx[];
  /** Seconds, for effects and pulses. */
  clock: number;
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
    if (tl.mort) {
      hatch(g, x + 8, y + 8, C - 16, C - 16, 'rgba(60,50,70,.35)', 0.5, k);
      // turns left before the bank takes it
      g.fillStyle = '#fffdf6';
      g.beginPath(); g.arc(x + C - 24, y + C - 24, 15, 0, Math.PI * 2); g.fill();
      circle(g, x + C - 24, y + C - 24, 15, '#c23d8e', null, 2.5, k);
      g.fillStyle = '#c23d8e';
      g.font = `800 16px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(tl.mort), x + C - 24, y + C - 23);
    }
    if (tl.lv && TILES[k].k === 'lot') {
      const [bx, by, bw, bh] = band(k);
      const wide = bw > bh;
      if (tl.lv >= MAX_LV) {
        // the tower: one tall block with windows
        const tw = wide ? 54 : 26, th = wide ? 26 : 54;
        const hx = bx + bw / 2 - tw / 2, hy = by + bh / 2 - th / 2;
        g.fillStyle = '#ffd34d';
        g.fillRect(hx, hy, tw, th);
        rect(g, hx, hy, tw, th, INK, 3, k + 7);
        for (let i = 0; i < 3; i++) {
          const wx = wide ? hx + 8 + i * 16 : hx + 9, wy = wide ? hy + 9 : hy + 8 + i * 16;
          g.fillStyle = INK;
          g.fillRect(wx, wy, 7, 7);
        }
      } else {
        for (let i = 0; i < tl.lv; i++) {
          const hx = wide ? bx + 10 + i * 24 : bx + bw / 2 - 8;
          const hy = wide ? by + bh / 2 - 6 : by + 14 + i * 24;
          g.fillStyle = '#fffdf6';
          g.fillRect(hx, hy, 16, 16);
          rect(g, hx, hy, 16, 16, INK, 2.2, i + k);
          line(g, hx - 2, hy + 1, hx + 8, hy - 7, INK, 2.2); line(g, hx + 8, hy - 7, hx + 18, hy + 1, INK, 2.2);
        }
      }
    }
  });
  if (v.sel >= 0) {
    const [c, r] = cellOf(v.sel);
    rect(g, c * C + 3, r * C + 3, C - 6, C - 6, '#ffb020', 6, 99);
  }
  // the lot under the hammer pulses; the bus shows where each choice leads
  const pulse = 0.5 + 0.5 * Math.sin(v.clock * 6);
  if (st.stage === 'auction' && st.auc) {
    const [c, r] = cellOf(st.auc.t);
    g.save();
    g.globalAlpha = 0.5 + 0.5 * pulse;
    rect(g, c * C + 2 - pulse * 4, r * C + 2 - pulse * 4, C - 4 + pulse * 8, C - 4 + pulse * 8, '#ffd34d', 7, 5);
    g.restore();
    gavel(g, c * C + C / 2, r * C + C / 2 - 10, -0.6 + pulse * 0.5);
  }
  if (st.stage === 'bus' && st.phase === 'play') {
    const p = st.seats[st.turn], [d1, d2] = st.dice;
    [d1, d2, d1 + d2].forEach((n, i) => {
      const [x, y] = tileXY((p.pos + n) % N);
      g.save();
      g.globalAlpha = 0.65 + 0.35 * pulse;
      g.fillStyle = i === 2 ? '#ffb020' : '#ffe9a8';
      g.beginPath(); g.arc(x, y - 30, 20, 0, Math.PI * 2); g.fill();
      g.restore();
      circle(g, x, y - 30, 20, INK, null, 2.5, i + 40);
      g.fillStyle = INK;
      g.font = `800 20px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(n), x, y - 29);
    });
  }
  deck(g, st.deck.length);
  // centre: round, piggy bank, dice
  text(g, st.rounds ? t('mo.round', { r: Math.min(st.round, st.rounds), n: st.rounds }) : t('mo.round0', { r: st.round }), S / 2, S * 0.44, S * 0.5, 26, INK, 0.02, 700);
  text(g, t('mo.pot', { m: st.pot }), S / 2, S * 0.49, S * 0.5, 24, '#c23d8e', -0.02, 700);
  const rolling = v.roll < 1;
  const r = rng(Math.floor(v.roll * 12) + st.rollN * 5);
  const a = rolling ? 1 + Math.floor(r() * 6) : st.dice[0], b = rolling ? 1 + Math.floor(r() * 6) : st.dice[1];
  const jit = rolling ? (r() - 0.5) * 0.8 : 0;
  const dx = st.quick ? 80 : 48;
  die(g, S / 2 - dx, S * 0.6 + (rolling ? -Math.sin(v.roll * Math.PI) * 40 : 0), a, -0.15 + jit);
  die(g, S / 2 + (st.quick ? 0 : dx), S * 0.6 + (rolling ? -Math.sin(v.roll * Math.PI) * 30 : 0), b, 0.12 - jit);
  if (st.quick) third(g, S / 2 + dx, S * 0.6 + (rolling ? -Math.sin(v.roll * Math.PI) * 35 : 0), rolling ? 1 + Math.floor(r() * 5) : st.d3, 0.08 + jit);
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
      if (st.teams && st.seats[i].team >= 0) circle(g, x, y, 23, st.seats[i].team ? '#3aa0e0' : '#e0508a', null, 3, i + 3);
      circle(g, x, y, 17, i === st.turn ? '#fff' : INK, null, i === st.turn ? 4 : 2.5, i);
      g.fillStyle = INK;
      g.font = `800 18px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText((st.seats[i].name[0] ?? '?').toUpperCase(), x, y + 1);
      if (i === v.me) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 13, y - 13, 5, 0, Math.PI * 2); g.fill(); }
    });
  }
  drawFx(g, v);
}

/** The card pile in the middle: a few stacked crayon cards with a question mark. */
function deck(g: G, n: number): void {
  const [x, y] = DECK;
  const layers = Math.max(1, Math.min(4, Math.ceil(n / 4)));
  for (let i = layers - 1; i >= 0; i--) {
    g.save();
    g.translate(x + i * 3, y - i * 4);
    g.rotate(-0.06 + i * 0.03);
    g.fillStyle = '#ffd9ef';
    g.beginPath(); g.roundRect(-46, -30, 92, 60, 9); g.fill();
    rect(g, -46, -30, 92, 60, INK, 2.5, 60 + i);
    if (!i) { g.fillStyle = '#b0408a'; g.font = `800 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 0, 2); }
    g.restore();
  }
}

function gavel(g: G, x: number, y: number, a: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.fillStyle = '#c98a4a';
  g.fillRect(-3, -2, 6, 34);
  g.fillRect(-15, -12, 30, 14);
  rect(g, -15, -12, 30, 14, INK, 2.5, 3);
  g.restore();
}

const ease = (x: number) => 1 - (1 - x) * (1 - x);
function label(g: G, s: string, x: number, y: number, col: string, size: number): void {
  g.font = `800 ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = '#fffdf6';
  g.strokeText(s, x, y);
  g.fillStyle = col;
  g.fillText(s, x, y);
}
function coin(g: G, x: number, y: number, r: number): void {
  g.fillStyle = '#ffd34d';
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  circle(g, x, y, r, '#a8741a', null, 2.2, Math.round(x));
  g.fillStyle = '#a8741a';
  g.beginPath(); g.arc(x, y, r * 0.35, 0, Math.PI * 2); g.fill();
}

function drawFx(g: G, v: View): void {
  for (const f of v.fx) {
    const u = (v.clock - f.at) / f.dur;
    if (u < 0 || u > 1) continue;
    const [ax, ay] = f.a;
    g.save();
    switch (f.k) {
      case 'coin': {
        // a little stream of coins along an arc, the amount rides with the last one
        const [bx, by] = f.b ?? f.a;
        const n = f.n ?? 5;
        for (let i = 0; i < n; i++) {
          const q = Math.min(1, Math.max(0, (u * 1.6 - i * 0.12)));
          if (q <= 0 || q >= 1) continue;
          const e = ease(q);
          const x = ax + (bx - ax) * e, y = ay + (by - ay) * e - Math.sin(q * Math.PI) * 90;
          coin(g, x, y, 11);
        }
        if (f.s) { g.globalAlpha = Math.min(1, (1 - u) * 3); label(g, f.s, bx, by - 40 - u * 30, f.c ?? INK, 28); }
        break;
      }
      case 'float':
        g.globalAlpha = Math.min(1, (1 - u) * 2.5);
        label(g, f.s ?? '', ax, ay - 30 - ease(u) * 50, f.c ?? INK, 30);
        break;
      case 'stamp': {
        // the owner's round stamp drops onto the lot
        const k = u < 0.35 ? 2.2 - ease(u / 0.35) * 1.2 : 1;
        g.globalAlpha = u > 0.75 ? (1 - u) * 4 : 1;
        g.translate(ax, ay);
        g.rotate(-0.25);
        g.scale(k, k);
        g.lineWidth = 6;
        g.strokeStyle = f.c ?? INK;
        g.beginPath(); g.arc(0, 0, 36, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.arc(0, 0, 27, 0, Math.PI * 2); g.stroke();
        label(g, f.s ?? '', 0, 1, f.c ?? INK, 22);
        break;
      }
      case 'flash': {
        const w = C * (0.9 + u * 0.5);
        g.globalAlpha = 1 - u;
        g.lineWidth = 8;
        g.strokeStyle = f.c ?? '#fff';
        g.strokeRect(ax - w / 2, ay - w / 2, w, w);
        break;
      }
      case 'pop': {
        // a floor goes up: little crayon rays around the lot
        g.globalAlpha = 1 - u;
        g.strokeStyle = f.c ?? '#ffb020';
        g.lineWidth = 5;
        g.lineCap = 'round';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2, r0 = 30 + ease(u) * 30, r1 = r0 + 18;
          g.beginPath(); g.moveTo(ax + Math.cos(a) * r0, ay + Math.sin(a) * r0); g.lineTo(ax + Math.cos(a) * r1, ay + Math.sin(a) * r1); g.stroke();
        }
        if (f.s) label(g, f.s, ax, ay - 60 - u * 20, f.c ?? '#ffb020', 24);
        break;
      }
      case 'splash': {
        g.strokeStyle = '#3aa0e0';
        g.lineWidth = 5;
        for (let i = 0; i < 3; i++) {
          const q = u * 1.4 - i * 0.2;
          if (q <= 0 || q >= 1) continue;
          g.globalAlpha = 1 - q;
          g.beginPath(); g.ellipse(ax, ay + 10, 20 + q * 60, 8 + q * 22, 0, 0, Math.PI * 2); g.stroke();
        }
        g.fillStyle = '#3aa0e0';
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI * (0.15 + (i / 5) * 0.7), h = Math.sin(Math.min(1, u * 1.5) * Math.PI) * 50;
          g.globalAlpha = 1 - u;
          g.beginPath(); g.arc(ax + Math.cos(a) * (20 + u * 50), ay + Math.sin(a) * h, 6, 0, Math.PI * 2); g.fill();
        }
        break;
      }
      case 'card': {
        // a card slides off the deck towards the player who drew it
        const [bx, by] = f.b ?? f.a;
        const e = ease(u);
        g.translate(ax + (bx - ax) * e, ay + (by - ay) * e - Math.sin(u * Math.PI) * 60);
        g.rotate(u * 0.8);
        g.scale(1 - u * 0.5, 1 - u * 0.5);
        g.fillStyle = '#ffd9ef';
        g.beginPath(); g.roundRect(-46, -30, 92, 60, 9); g.fill();
        rect(g, -46, -30, 92, 60, INK, 2.5, 70);
        break;
      }
    }
    g.restore();
  }
}
