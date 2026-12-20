/**
 * «Змеиный край» creatures, drawn top-down in the same style as the player's snake: a dark outline,
 * a flat base colour, a darker belly side, a soft highlight and big readable eyes. Every sprite faces
 * +x in its own frame (the caller rotates it) and animates from the global clock, so walking legs,
 * wings and tails keep moving even while the creature waits.
 */
import type { Boss, Ent } from './sim';

const OUT = 'rgba(10,10,20,.88)';
const hexN = (h: string) => parseInt(h.slice(1), 16);
function tone(hex: string, k: number): string {
  const n = hexN(hex), f = (v: number) => Math.max(0, Math.min(255, k > 1 ? v + (255 - v) * (k - 1) : v * k) | 0);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

type W2S = (x: number, y: number) => [number, number];

class Pen {
  constructor(readonly X: CanvasRenderingContext2D, readonly lw: number, readonly white: boolean) {}
  c(hex: string, k = 1) { return this.white ? '#fff' : tone(hex, k); }
  /** Outlined filled shape. */
  shape(path: () => void, fill: string, lw = this.lw) {
    const X = this.X;
    X.beginPath(); path();
    X.lineJoin = 'round'; X.lineCap = 'round';
    X.strokeStyle = OUT; X.lineWidth = lw * 2; X.stroke();
    X.fillStyle = fill; X.fill();
  }
  ell(x: number, y: number, rx: number, ry: number, fill: string, rot = 0) { this.shape(() => this.X.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, 6.3), fill); }
  /** Flat fill, no outline. */
  dot(x: number, y: number, rx: number, ry: number, fill: string, rot = 0) { const X = this.X; X.fillStyle = fill; X.beginPath(); X.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, 6.3); X.fill(); }
  /** A stroked limb with an outline underneath. */
  limb(pts: number[], w: number, col: string) {
    const X = this.X;
    X.lineJoin = 'round'; X.lineCap = 'round';
    for (const [st, lw] of [[OUT, w + this.lw * 2], [col, w]] as [string, number][]) {
      X.strokeStyle = st; X.lineWidth = lw; X.beginPath(); X.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) X.lineTo(pts[i], pts[i + 1]);
      X.stroke();
    }
  }
  /** Eye pair looking forward: white ball + pupil + glint. */
  eyes(x: number, dy: number, rr: number, pupil = '#111', white = '#fff') {
    for (const s of [-1, 1]) {
      this.ell(x, s * dy, rr, rr, this.white ? '#fff' : white);
      this.dot(x + rr * 0.3, s * dy, rr * 0.55, rr * 0.55, this.white ? '#fff' : pupil);
      this.dot(x + rr * 0.05, s * dy - rr * 0.35, rr * 0.22, rr * 0.22, 'rgba(255,255,255,.9)');
    }
  }
  /** Soft top-left shine on a body. */
  shine(x: number, y: number, rx: number, ry: number, a = 0.28) { this.dot(x, y, rx, ry, `rgba(255,255,255,${a})`); }
}

export function drawEnemy(X: CanvasRenderingContext2D, S: number, DPR: number, w2s: W2S, e: Ent, T: number) {
  const q = w2s(e.x, e.y), r = e.r * S, fl = e.fl > 0, ph = T + e.id * 0.37;
  // shadow + a thin danger ring on the ground
  X.fillStyle = 'rgba(0,0,0,.28)'; X.beginPath(); X.ellipse(q[0], q[1] + r * 0.55, r * 1.05, r * 0.4, 0, 0, 6.3); X.fill();
  X.strokeStyle = 'rgba(255,60,80,.7)'; X.lineWidth = 1.6 * DPR; X.beginPath(); X.ellipse(q[0], q[1] + r * 0.55, r * 1.25, r * 0.5, 0, 0, 6.3); X.stroke();
  let hy = e.fly ? q[1] - S * (0.9 + 0.1 * Math.sin(ph * 6)) : q[1];
  const hop = e.k === 'frog' && (e.hop ?? 0) > 0 ? Math.sin((1 - (e.hop ?? 0) / 0.35) * Math.PI) : 0;
  hy -= hop * S * 0.3;
  X.save(); X.translate(q[0], hy);
  const roll = e.k === 'hedge' && e.st === 'roll';
  X.rotate(roll ? e.t * 20 : e.a || 0);
  if (hop) X.scale(1 + hop * 0.15, 1 + hop * 0.15);
  const p = new Pen(X, Math.max(1, 1.3 * DPR), fl), c = e.col;
  const sw = (sp: number, amp = 1) => Math.sin(ph * sp) * amp;
  switch (e.k) {
    case 'mouse': {
      // tail, legs, teardrop body pointing forward, round ears, pink nose, whiskers
      const tw = sw(9, r * 0.5);
      p.limb([-r * 0.9, 0, -r * 1.6, tw * 0.6, -r * 2.3, -tw * 0.4], Math.max(1.5, r * 0.14), p.c('#e8a0a8'));
      for (const s of [-1, 1]) for (const fx of [0.45, -0.45]) { const k = sw(18 + fx, r * 0.18) * s; p.limb([r * fx, s * r * 0.5, r * fx + k, s * r * 0.82], Math.max(1.5, r * 0.16), p.c('#e8a0a8')); }
      p.shape(() => { X.moveTo(r * 1.15, 0); X.quadraticCurveTo(r * 0.6, -r * 0.78, -r * 0.55, -r * 0.62); X.quadraticCurveTo(-r * 1.05, 0, -r * 0.55, r * 0.62); X.quadraticCurveTo(r * 0.6, r * 0.78, r * 1.15, 0); }, p.c(c));
      p.dot(-r * 0.15, 0, r * 0.55, r * 0.3, p.c(c, 1.18));
      for (const s of [-1, 1]) { p.ell(r * 0.2, s * r * 0.58, r * 0.34, r * 0.3, p.c(c)); p.dot(r * 0.22, s * r * 0.6, r * 0.2, r * 0.17, p.c('#f0a0b0')); }
      p.eyes(r * 0.62, r * 0.24, r * 0.15);
      p.dot(r * 1.14, 0, r * 0.13, r * 0.13, p.c('#ff7a9a'));
      X.strokeStyle = 'rgba(255,255,255,.6)'; X.lineWidth = Math.max(1, 0.8 * DPR);
      for (const s of [-1, 1]) { X.beginPath(); X.moveTo(r, s * r * 0.12); X.lineTo(r * 1.4, s * r * 0.45); X.moveTo(r, s * r * 0.12); X.lineTo(r * 1.45, s * r * 0.15); X.stroke(); }
      break;
    }
    case 'beetle': {
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const fx = r * (0.45 - i * 0.45), k = sw(16 + i * 2.1, r * 0.22) * (i % 2 ? -1 : 1); p.limb([fx, s * r * 0.55, fx + k + r * 0.15, s * r * 1.05, fx + k - r * 0.05, s * r * 1.3], Math.max(1.4, r * 0.1), p.c('#1a1726')); }
      // mandibles + head
      for (const s of [-1, 1]) p.limb([r * 1.0, s * r * 0.15, r * 1.35, s * r * 0.32, r * 1.45, s * r * 0.08], Math.max(1.4, r * 0.11), p.c('#1a1726'));
      p.ell(r * 0.85, 0, r * 0.36, r * 0.4, p.c('#1a1726'));
      p.ell(r * 0.48, 0, r * 0.28, r * 0.55, p.c(c, 0.8));
      // shell halves
      for (const s of [-1, 1]) p.shape(() => { X.moveTo(r * 0.3, 0); X.quadraticCurveTo(r * 0.35, s * r * 0.85, -r * 0.6, s * r * 0.7); X.quadraticCurveTo(-r * 1.15, s * r * 0.3, -r * 1.0, 0); X.closePath(); }, p.c(c));
      p.shine(-r * 0.1, -r * 0.38, r * 0.4, r * 0.14, 0.35);
      p.dot(-r * 0.45, r * 0.4, r * 0.3, r * 0.12, fl ? '#fff' : 'rgba(140,120,255,.35)');
      p.eyes(r * 0.98, r * 0.22, r * 0.09, '#111', '#ffcf6a');
      break;
    }
    case 'hedge': {
      const sp = p.c('#3a2a1c'), tip = p.c('#d8c8a8');
      if (roll) {
        X.fillStyle = sp; X.beginPath();
        for (let i = 0; i < 16; i++) { const a = i * 0.393, a2 = a + 0.196; X.lineTo(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3); X.lineTo(Math.cos(a2) * r * 0.85, Math.sin(a2) * r * 0.85); }
        X.closePath(); X.strokeStyle = OUT; X.lineWidth = p.lw * 2; X.stroke(); X.fill();
        p.ell(0, 0, r * 0.85, r * 0.85, p.c(c, 0.8));
        for (let i = 0; i < 8; i++) { const a = i * 0.785; p.dot(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.1, r * 0.1, tip); }
        break;
      }
      for (const s of [-1, 1]) for (const fx of [0.4, -0.4]) p.limb([r * fx, s * r * 0.6, r * fx + sw(10, r * 0.15) * s, s * r * 0.85], Math.max(1.4, r * 0.14), p.c('#e8c8a0', 0.8));
      // spikes fan out over the back half
      X.fillStyle = sp; X.strokeStyle = OUT; X.lineWidth = p.lw * 2;
      X.beginPath();
      for (let i = 0; i <= 12; i++) { const a = Math.PI * 0.42 + i * (Math.PI * 1.16 / 12), a2 = a + 0.13, R = r * (1.32 + (i % 2) * 0.12); X.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); X.lineTo(Math.cos(a2) * R, Math.sin(a2) * R); }
      X.closePath(); X.stroke(); X.fill();
      for (let i = 0; i <= 12; i += 2) { const a = Math.PI * 0.42 + i * (Math.PI * 1.16 / 12) + 0.13, R = r * 1.22; p.dot(Math.cos(a) * R, Math.sin(a) * R, r * 0.07, r * 0.07, tip); }
      p.ell(-r * 0.05, 0, r * 0.85, r * 0.78, p.c(c));
      p.shine(-r * 0.25, -r * 0.3, r * 0.35, r * 0.18, 0.18);
      // snout
      p.shape(() => { X.moveTo(r * 0.35, -r * 0.5); X.quadraticCurveTo(r * 1.35, -r * 0.2, r * 1.3, 0); X.quadraticCurveTo(r * 1.35, r * 0.2, r * 0.35, r * 0.5); X.closePath(); }, p.c('#e8c8a0'));
      p.dot(r * 1.3, 0, r * 0.14, r * 0.14, p.c('#1a1010'));
      p.eyes(r * 0.62, r * 0.27, r * 0.12);
      if (e.st === 'tel') p.dot(0, 0, r * 1.4, r * 1.4, `rgba(255,80,60,${0.15 + 0.15 * Math.sin(T * 30)})`);
      break;
    }
    case 'frog': {
      const fold = hop ? 1 - hop : 1;
      // folded back legs, small front legs
      for (const s of [-1, 1]) {
        p.limb([-r * 0.4, s * r * 0.55, -r * (0.3 + 0.9 * (1 - fold)), s * r * (1.0 - 0.2 * (1 - fold)), -r * (1.0 + 0.6 * (1 - fold)), s * r * 0.75], Math.max(2, r * 0.26), p.c(c, 0.82));
        p.dot(-r * (1.05 + 0.6 * (1 - fold)), s * r * 0.75, r * 0.18, r * 0.22, p.c(c, 0.7));
        p.limb([r * 0.45, s * r * 0.5, r * 0.75, s * r * 0.8], Math.max(1.6, r * 0.16), p.c(c, 0.82));
      }
      const puff = e.st === 'tel' ? 0.12 + 0.08 * Math.sin(T * 40) : 0;
      p.ell(0, 0, r * (1.0 + puff), r * (0.82 + puff), p.c(c));
      p.dot(-r * 0.2, 0, r * 0.6, r * 0.45, p.c(c, 1.15));
      for (const [x, y, k] of [[-0.35, 0.3, 0.16], [-0.1, -0.38, 0.12], [-0.6, -0.1, 0.1]]) p.dot(r * x, r * y, r * k, r * k, p.c(c, 0.65));
      p.eyes(r * 0.42, r * 0.42, r * 0.26, '#111', p.c('#fff6b0'));
      if (e.st === 'tongue') {
        const L = 5.5 * S * Math.min(1, e.t * 8);
        p.limb([r * 0.9, 0, L, 0], Math.max(3, 3.5 * DPR), p.c('#ff6a9a'));
        p.ell(L, 0, 4 * DPR, 4 * DPR, p.c('#ff8ab0'));
      }
      break;
    }
    case 'hawk': {
      const fw = Math.sin(ph * 12), span = r * (2.2 + fw * 0.35), wc = p.c(c), wd = p.c(c, 0.7);
      // tail fan
      p.shape(() => { X.moveTo(-r * 0.5, 0); X.lineTo(-r * 1.45, -r * 0.45); X.lineTo(-r * 1.6, 0); X.lineTo(-r * 1.45, r * 0.45); X.closePath(); }, wd);
      // broad wings with notched feather tips
      for (const sd of [-1, 1]) {
        p.shape(() => {
          X.moveTo(r * 0.3, sd * r * 0.2);
          X.quadraticCurveTo(r * 0.5, sd * span * 0.55, r * 0.05, sd * span);
          for (let i = 1; i <= 5; i++) X.lineTo(-r * (0.05 + i * 0.2), sd * (span - (i % 2) * r * 0.3 - i * r * 0.16));
          X.quadraticCurveTo(-r * 1.0, sd * span * 0.4, -r * 0.45, sd * r * 0.2);
          X.closePath();
        }, wc);
        X.strokeStyle = fl ? '#fff' : 'rgba(0,0,0,.22)'; X.lineWidth = Math.max(1, DPR);
        for (let i = 1; i <= 3; i++) { X.beginPath(); X.moveTo(r * 0.05 - i * r * 0.15, sd * r * 0.45); X.lineTo(-r * (0.05 + i * 0.27), sd * span * 0.8); X.stroke(); }
        p.dot(r * 0.1, sd * span * 0.45, r * 0.22, r * 0.12, fl ? '#fff' : 'rgba(255,255,255,.18)');
      }
      p.ell(0, 0, r * 0.75, r * 0.38, wd);
      p.shine(-r * 0.1, -r * 0.12, r * 0.35, r * 0.1, 0.22);
      p.ell(r * 0.72, 0, r * 0.32, r * 0.3, p.c(c, 1.25));
      p.shape(() => { X.moveTo(r * 1.35, 0); X.quadraticCurveTo(r * 1.15, -r * 0.18, r * 0.98, -r * 0.14); X.lineTo(r * 0.98, r * 0.14); X.quadraticCurveTo(r * 1.15, r * 0.18, r * 1.35, 0); }, p.c('#f0c040'));
      p.eyes(r * 0.85, r * 0.17, r * 0.09, '#111', p.c('#ffd04a'));
      break;
    }
    case 'scorp': {
      const leg = p.c(c, 0.7);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const fx = r * (0.35 - i * 0.32), k = sw(14 + i, r * 0.18) * (i % 2 ? -1 : 1); p.limb([fx, s * r * 0.4, fx + k, s * r * 0.85, fx + k - r * 0.2, s * r * 1.05], Math.max(1.3, r * 0.09), leg); }
      // pincers
      for (const s of [-1, 1]) {
        const snap = 0.25 + 0.15 * Math.max(0, Math.sin(ph * 5 + s));
        p.limb([r * 0.5, s * r * 0.3, r * 0.95, s * r * 0.75, r * 1.25, s * r * 0.6], Math.max(1.6, r * 0.15), leg);
        p.shape(() => { X.ellipse(r * 1.4, s * r * 0.55, r * 0.3, r * 0.2, 0, 0, 6.3); }, p.c(c));
        X.strokeStyle = OUT; X.lineWidth = p.lw * 1.6; X.beginPath(); X.moveTo(r * 1.45, s * r * 0.55); X.lineTo(r * 1.75, s * r * (0.55 - snap)); X.moveTo(r * 1.45, s * r * 0.55); X.lineTo(r * 1.75, s * r * (0.55 + snap * 0.4)); X.stroke();
      }
      // segmented body
      p.ell(r * 0.45, 0, r * 0.4, r * 0.38, p.c(c));
      for (let i = 0; i < 3; i++) p.ell(-r * (0.05 + i * 0.32), 0, r * 0.3, r * (0.5 - i * 0.06), p.c(c, 1 - i * 0.06));
      p.shine(r * 0.35, -r * 0.15, r * 0.2, r * 0.1, 0.3);
      // tail: segments trailing back, the tip curling forward over the body; it lifts before a shot
      const up = Math.min(1, e.t / 1.6), sway = Math.sin(ph * 2.2) * r * 0.12;
      const tp: [number, number][] = [[-r * 0.95, sway * 0.3], [-r * 1.3, sway * 0.6], [-r * 1.6, sway], [-r * 1.75, sway * 0.8 - r * 0.05], [-r * (1.6 - up * 0.2), sway * 0.4 - r * 0.15]];
      tp.forEach(([x, y], i) => p.ell(x, y, r * (0.24 - i * 0.025) * (1 + (i === 4 ? up * 0.25 : 0)), r * (0.22 - i * 0.02), p.c(c, 0.95 + i * 0.03)));
      const [sx, sy] = tp[4];
      p.shape(() => { X.moveTo(sx + r * 0.1, sy - r * 0.08); X.quadraticCurveTo(sx + r * 0.4, sy - r * 0.15, sx + r * 0.5, sy + r * 0.02); X.lineTo(sx + r * 0.1, sy + r * 0.1); X.closePath(); }, p.c('#ffd04a'));
      if (up > 0.8) p.dot(sx + r * 0.3, sy, r * 0.3, r * 0.3, `rgba(255,210,80,${0.3 + 0.3 * Math.sin(T * 30)})`);
      p.eyes(r * 0.68, r * 0.13, r * 0.08, '#111', '#ff8a5a');
      break;
    }
    case 'slug': {
      const wv = sw(4, 0.06);
      p.shape(() => {
        X.moveTo(r * 1.05, 0);
        X.quadraticCurveTo(r * 0.9, -r * (0.62 + wv), 0, -r * (0.66 - wv));
        X.quadraticCurveTo(-r * 1.1, -r * 0.6, -r * 1.55, 0);
        X.quadraticCurveTo(-r * 1.1, r * 0.6, 0, r * (0.66 - wv));
        X.quadraticCurveTo(r * 0.9, r * (0.62 + wv), r * 1.05, 0);
      }, p.c(c));
      p.dot(-r * 0.25, 0, r * 0.95, r * 0.35, p.c(c, 0.85));
      p.ell(r * 0.15, 0, r * 0.55, r * 0.48, p.c(c, 1.12));
      for (const [x, y] of [[-0.55, 0.2], [-0.9, -0.15], [-0.3, -0.25]]) p.dot(r * x, r * y, r * 0.09, r * 0.09, p.c(c, 0.6));
      p.shine(r * 0.15, -r * 0.2, r * 0.4, r * 0.12, 0.4);
      for (const s of [-1, 1]) {
        const wob = sw(6 + s, r * 0.08);
        p.limb([r * 0.8, s * r * 0.2, r * 1.35, s * (r * 0.55 + wob)], Math.max(1.4, r * 0.1), p.c(c, 0.9));
        p.ell(r * 1.38, s * (r * 0.57 + wob), r * 0.14, r * 0.14, p.c('#fff'));
        p.dot(r * 1.44, s * (r * 0.57 + wob), r * 0.07, r * 0.07, p.c('#111'));
      }
      break;
    }
    case 'crab': {
      const leg = p.c(c, 0.75), scut = sw(20, r * 0.15);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const fx = r * (0.25 - i * 0.35), k = (i % 2 ? scut : -scut) * s; p.limb([fx, s * r * 0.8, fx - r * 0.15 + k, s * r * 1.3, fx - r * 0.35 + k, s * r * 1.5], Math.max(1.5, r * 0.11), leg); }
      for (const s of [-1, 1]) {
        p.limb([r * 0.45, s * r * 0.7, r * 0.9, s * r * 0.85], Math.max(2, r * 0.17), leg);
        const open = 0.15 + 0.12 * Math.max(0, Math.sin(ph * 4 + s * 1.3));
        p.shape(() => { X.ellipse(r * 1.15, s * r * 0.72, r * 0.4, r * 0.28, s * 0.25, 0, 6.3); }, p.c(c, 1.05));
        p.shape(() => { X.moveTo(r * 1.4, s * r * 0.55); X.lineTo(r * 1.85, s * r * (0.5 - open)); X.lineTo(r * 1.5, s * r * 0.75); X.closePath(); }, p.c(c, 1.05));
        p.shape(() => { X.moveTo(r * 1.45, s * r * 0.8); X.lineTo(r * 1.8, s * r * (0.82 + open * 0.5)); X.lineTo(r * 1.4, s * r * 0.92); X.closePath(); }, p.c(c, 0.95));
        p.shine(r * 1.05, s * r * 0.72 - r * 0.1, r * 0.15, r * 0.07, 0.35);
      }
      p.ell(0, 0, r * 0.8, r * 1.05, p.c(c));
      p.dot(-r * 0.1, 0, r * 0.55, r * 0.8, p.c(c, 0.9));
      p.shine(r * 0.15, -r * 0.35, r * 0.3, r * 0.18, 0.3);
      for (const s of [-1, 1]) { p.limb([r * 0.6, s * r * 0.25, r * 0.95, s * r * 0.3], Math.max(1.2, r * 0.08), leg); }
      p.eyes(r * 0.98, r * 0.3, r * 0.12);
      break;
    }
    case 'fbug': {
      const fuse = e.st === 'fuse', blink = fuse && Math.floor(e.t * 14) % 2 === 1;
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const fx = r * (0.35 - i * 0.35); p.limb([fx, s * r * 0.5, fx + sw(22 + i, r * 0.15), s * r * 0.95], Math.max(1.2, r * 0.09), p.c('#2a1a14')); }
      // flickering wings
      const wf = 0.6 + 0.4 * Math.abs(Math.sin(ph * 30));
      for (const s of [-1, 1]) p.dot(-r * 0.1, s * r * 0.55, r * 0.7, r * 0.35 * wf, fl ? '#fff' : 'rgba(255,230,200,.45)', s * -0.5);
      p.ell(-r * 0.3, 0, r * 0.75, r * 0.65, blink ? '#fff' : p.c('#ffd04a'));
      if (!fl) { X.globalCompositeOperation = 'lighter'; p.dot(-r * 0.35, 0, r * (1.1 + (fuse ? 0.4 : 0.15) * Math.sin(T * 12)), r * 0.95, 'rgba(255,140,40,.28)'); X.globalCompositeOperation = 'source-over'; }
      for (let i = 0; i < 2; i++) { X.strokeStyle = fl ? '#fff' : 'rgba(120,40,0,.55)'; X.lineWidth = Math.max(1, DPR); X.beginPath(); X.moveTo(-r * (0.15 + i * 0.35), -r * 0.55); X.lineTo(-r * (0.15 + i * 0.35), r * 0.55); X.stroke(); }
      p.ell(r * 0.45, 0, r * 0.42, r * 0.45, p.c(c, 0.55));
      for (const s of [-1, 1]) p.limb([r * 0.75, s * r * 0.15, r * 1.15, s * r * 0.4], Math.max(1, r * 0.06), p.c('#2a1a14'));
      p.eyes(r * 0.65, r * 0.2, r * 0.1, '#111', '#ffefb0');
      break;
    }
    case 'shade': {
      // wisps trailing behind, a dark core, glowing eyes
      X.globalAlpha = 0.9;
      for (let i = 0; i < 3; i++) {
        const s = i - 1, wv = Math.sin(ph * 6 + i * 2) * r * 0.3;
        p.limb([-r * 0.3, s * r * 0.4, -r * 1.2, s * r * 0.6 + wv, -r * 1.9, s * r * 0.45 - wv], r * (0.45 - Math.abs(s) * 0.12), fl ? '#fff' : '#1a0f26');
      }
      X.fillStyle = fl ? '#fff' : '#1a0f26'; X.strokeStyle = 'rgba(180,90,255,.55)'; X.lineWidth = 2 * DPR;
      X.beginPath(); for (let i = 0; i <= 14; i++) { const a = (i / 14) * 6.283, rr = r * (1 + 0.18 * Math.sin(T * 8 + i * 2.3 + e.id)); X.lineTo(Math.cos(a) * rr * 1.05, Math.sin(a) * rr * 0.92); } X.closePath(); X.stroke(); X.fill();
      X.globalAlpha = 1;
      if (!fl) { X.globalCompositeOperation = 'lighter'; p.dot(r * 0.4, 0, r * 0.8, r * 0.7, 'rgba(255,40,110,.16)'); X.globalCompositeOperation = 'source-over'; }
      for (const s of [-1, 1]) { p.dot(r * 0.4, s * r * 0.3, r * 0.2, r * 0.13, '#ff3a6a', s * 0.4); p.dot(r * 0.45, s * r * 0.3, r * 0.08, r * 0.06, '#fff'); }
      break;
    }
  }
  X.restore();
  if (e.hp < e.mhp && e.k !== 'mouse') {
    const bw = Math.max(r * 2, 16 * DPR), by = hy - r * 1.35 - 6 * DPR;
    X.fillStyle = 'rgba(10,10,20,.75)'; X.fillRect(q[0] - bw / 2 - DPR, by - DPR, bw + 2 * DPR, 5 * DPR);
    X.fillStyle = '#ff5a4a'; X.fillRect(q[0] - bw / 2, by, bw * Math.max(0, e.hp / e.mhp), 3 * DPR);
  }
}

/** The land's boss: a big armoured lizard with a back crest in its second colour. */
export function drawBoss(X: CanvasRenderingContext2D, S: number, DPR: number, w2s: W2S, b: Boss, T: number) {
  const q = w2s(b.x, b.y), r = b.r * S, z = b.z * S;
  X.fillStyle = 'rgba(0,0,0,.32)'; X.beginPath(); X.ellipse(q[0], q[1] + r * 0.5, r * 1.5 * (1 - z / (S * 4)), r * 0.55, 0, 0, 6.3); X.fill();
  X.save(); X.translate(q[0], q[1] - z); X.rotate(b.a || 0);
  const p = new Pen(X, Math.max(1.5, 2 * DPR), b.fl > 0), c = b.c, c2 = b.c2;
  const walk = b.st === 'charge' && b.t > 0.8 ? 26 : 7, sw = Math.sin(T * walk);
  // tail: tapering segments swinging
  const seg: [number, number, number][] = [];
  for (let i = 0; i < 6; i++) { const k = i / 5; seg.push([-r * (1.1 + k * 1.6), Math.sin(T * 3 - i * 0.6) * r * 0.35 * k, r * (0.42 - k * 0.3)]); }
  for (let i = seg.length - 1; i >= 0; i--) p.ell(seg[i][0], seg[i][1], seg[i][2] * 1.2, seg[i][2], p.c(c, 0.9 - i * 0.03));
  // legs
  for (const s of [-1, 1]) for (const [fx, ph] of [[0.45, 0], [-0.75, Math.PI]] as [number, number][]) {
    const k = Math.sin(T * walk + ph) * r * 0.25 * s;
    p.limb([r * fx, s * r * 0.55, r * fx + k + r * 0.1, s * r * 1.0], Math.max(3, r * 0.26), p.c(c, 0.78));
    for (let t = -1; t <= 1; t++) p.limb([r * fx + k + r * 0.1, s * r * 1.0, r * fx + k + r * (0.25 + t * 0.12), s * r * 1.18], Math.max(1.5, r * 0.07), p.c(c2));
  }
  // body
  p.ell(-r * 0.35, 0, r * 1.15, r * 0.72, p.c(c));
  p.dot(-r * 0.45, 0, r * 0.85, r * 0.42, p.c(c, 0.85));
  // crest along the spine
  for (let i = 0; i < 6; i++) {
    const x = r * (0.35 - i * 0.32), h = r * (0.28 - Math.abs(i - 2) * 0.03);
    p.shape(() => { X.moveTo(x + r * 0.13, 0); X.lineTo(x - r * 0.05, -h * 0.55); X.lineTo(x - h * 0.9, 0); X.lineTo(x - r * 0.05, h * 0.55); X.closePath(); }, p.c(c2));
  }
  p.shine(-r * 0.15, -r * 0.4, r * 0.55, r * 0.12, 0.2);
  // head with jaw that opens while attacking
  const open = b.st !== 'idle' ? 0.2 + 0.1 * Math.sin(T * 20) : 0.04 + 0.03 * sw;
  p.shape(() => { X.moveTo(r * 0.55, -r * 0.42); X.quadraticCurveTo(r * 1.6, -r * 0.5, r * 1.75, -r * open); X.lineTo(r * 0.9, 0); X.lineTo(r * 1.75, r * open); X.quadraticCurveTo(r * 1.6, r * 0.5, r * 0.55, r * 0.42); X.closePath(); }, p.c(c, 1.08));
  if (open > 0.1) { p.dot(r * 1.3, 0, r * 0.4, r * open * 0.8, b.fl > 0 ? '#fff' : '#5a1020'); }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.dot(r * (1.05 + i * 0.2), s * r * (open + 0.03), r * 0.04, r * 0.06, '#fff');
  p.shine(r * 1.0, -r * 0.25, r * 0.3, r * 0.08, 0.25);
  const eyeC = b.phase === 2 ? '#ff2a2a' : '#ffd04a';
  for (const s of [-1, 1]) {
    p.ell(r * 0.95, s * r * 0.33, r * 0.16, r * 0.13, p.c(eyeC));
    p.dot(r * 1.0, s * r * 0.33, r * 0.045, r * 0.11, '#111');
    if (b.phase === 2 && b.fl <= 0) { X.globalCompositeOperation = 'lighter'; p.dot(r * 0.95, s * r * 0.33, r * 0.35, r * 0.3, 'rgba(255,40,40,.25)'); X.globalCompositeOperation = 'source-over'; }
  }
  X.restore();
}
