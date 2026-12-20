/**
 * Drawn art for the «Двадцать одно» trick cards: one vector icon per trick (no emoji), used on the
 * HUD buttons, on the HUD slam card and on the 3D card that flies onto the table.
 */
import { t, type Key } from '@/i18n';
import type { TrickId } from './rules';

export const TRICK_COLOR: Record<TrickId, string> = {
  peek: '#7ad8ff', undo: '#b4a2ff', push: '#ff9a4a', t17: '#ffd24a', t24: '#ffd24a', t27: '#ffd24a',
  up: '#ff5a7a', shield: '#5be3a8', exact: '#ffe08a', swap: '#c58aff', burn: '#ff6a2a',
};

/** Draws the icon of `id` centred at (cx, cy), `s` = icon size in px. */
export function drawTrickIcon(c: CanvasRenderingContext2D, id: TrickId, cx: number, cy: number, s: number, color = TRICK_COLOR[id]): void {
  c.save();
  c.translate(cx, cy);
  c.scale(s / 100, s / 100);
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = c.fillStyle = color;
  c.lineWidth = 9;
  const arrowHead = (x: number, y: number, ang: number, k = 18) => {
    c.beginPath();
    c.moveTo(x + Math.cos(ang) * k, y + Math.sin(ang) * k);
    c.lineTo(x + Math.cos(ang + 2.4) * k, y + Math.sin(ang + 2.4) * k);
    c.lineTo(x + Math.cos(ang - 2.4) * k, y + Math.sin(ang - 2.4) * k);
    c.closePath();
    c.fill();
  };
  switch (id) {
    case 'peek':
      c.beginPath(); c.moveTo(-44, 0); c.quadraticCurveTo(0, -42, 44, 0); c.quadraticCurveTo(0, 42, -44, 0); c.closePath(); c.stroke();
      c.beginPath(); c.arc(0, 0, 15, 0, 7); c.fill();
      c.fillStyle = '#10101a'; c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill();
      break;
    case 'undo':
      c.beginPath(); c.arc(4, 6, 30, Math.PI * 1.05, Math.PI * 2.55); c.stroke();
      arrowHead(-28, 2, -Math.PI / 2 - 0.3, 20);
      break;
    case 'push':
      // a card with an arrow shoving it
      c.lineWidth = 7;
      c.strokeRect(10, -32, 34, 52);
      c.lineWidth = 9;
      c.beginPath(); c.moveTo(-46, 0); c.lineTo(-6, 0); c.stroke();
      arrowHead(2, 0, 0, 18);
      break;
    case 't17': case 't24': case 't27':
      c.beginPath(); c.arc(0, 0, 40, 0, 7); c.lineWidth = 6; c.stroke();
      c.beginPath(); c.arc(0, 0, 28, 0, 7); c.globalAlpha = 0.35; c.stroke(); c.globalAlpha = 1;
      c.font = '800 40px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(id.slice(1), 0, 3);
      break;
    case 'up':
      for (const y of [-12, 14]) { c.beginPath(); c.moveTo(-30, y + 14); c.lineTo(0, y - 16); c.lineTo(30, y + 14); c.stroke(); }
      break;
    case 'shield':
      c.beginPath(); c.moveTo(0, -42); c.lineTo(36, -28); c.quadraticCurveTo(36, 22, 0, 44); c.quadraticCurveTo(-36, 22, -36, -28); c.closePath();
      c.globalAlpha = 0.25; c.fill(); c.globalAlpha = 1; c.stroke();
      c.beginPath(); c.moveTo(0, -30); c.lineTo(0, 30); c.lineWidth = 6; c.stroke();
      break;
    case 'exact':
      c.beginPath(); c.arc(0, 0, 32, 0, 7); c.stroke();
      c.beginPath(); c.arc(0, 0, 8, 0, 7); c.fill();
      for (const a of [0, 1, 2, 3]) { const r = (a * Math.PI) / 2; c.beginPath(); c.moveTo(Math.cos(r) * 22, Math.sin(r) * 22); c.lineTo(Math.cos(r) * 46, Math.sin(r) * 46); c.stroke(); }
      break;
    case 'swap':
      c.beginPath(); c.moveTo(-36, -14); c.lineTo(30, -14); c.stroke(); arrowHead(36, -14, 0, 16);
      c.beginPath(); c.moveTo(36, 16); c.lineTo(-30, 16); c.stroke(); arrowHead(-36, 16, Math.PI, 16);
      break;
    case 'burn':
      c.beginPath();
      c.moveTo(0, 44); c.bezierCurveTo(-40, 40, -40, 0, -14, -20); c.bezierCurveTo(-14, -4, -4, 2, 0, 4);
      c.bezierCurveTo(-6, -20, 6, -36, 10, -46); c.bezierCurveTo(16, -24, 40, -8, 34, 18); c.bezierCurveTo(30, 36, 16, 44, 0, 44);
      c.globalAlpha = 0.3; c.fill(); c.globalAlpha = 1; c.stroke();
      c.fillStyle = '#ffe08a'; c.beginPath(); c.moveTo(2, 38); c.bezierCurveTo(-16, 34, -14, 14, -2, 6); c.bezierCurveTo(4, 16, 18, 18, 14, 30); c.closePath(); c.fill();
      break;
  }
  c.restore();
}

/** Small icon canvas for the HUD (crisp on hi-dpi). */
export function trickIconEl(id: TrickId, px = 26, color?: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  const d = Math.min(3, Math.max(1, Math.round(devicePixelRatio || 1)));
  cv.width = cv.height = px * d;
  cv.style.width = cv.style.height = px + 'px';
  drawTrickIcon(cv.getContext('2d')!, id, (px * d) / 2, (px * d) / 2, px * d * 0.9, color);
  return cv;
}

/** Full card face (portrait, w×h): dark lacquer, coloured frame, big icon, the trick's name. */
export function drawTrickCard(c: CanvasRenderingContext2D, id: TrickId, w: number, h: number): void {
  const col = TRICK_COLOR[id];
  c.clearRect(0, 0, w, h);
  const r = w * 0.09;
  c.save();
  c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, r); c.clip();
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2a1838'); g.addColorStop(1, '#120a1c');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  // radial glow behind the icon
  const rg = c.createRadialGradient(w / 2, h * 0.42, 4, w / 2, h * 0.42, w * 0.55);
  rg.addColorStop(0, col + '66'); rg.addColorStop(1, col + '00');
  c.fillStyle = rg; c.fillRect(0, 0, w, h);
  // diamond pattern
  c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 2;
  for (let k = -h; k < w + h; k += 22) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + h, h); c.stroke(); c.beginPath(); c.moveTo(k, h); c.lineTo(k + h, 0); c.stroke(); }
  c.restore();
  c.strokeStyle = col; c.lineWidth = w * 0.035;
  c.beginPath(); c.roundRect(w * 0.05, w * 0.05, w * 0.9, h - w * 0.1, r * 0.8); c.stroke();
  c.strokeStyle = 'rgba(255,230,180,.35)'; c.lineWidth = 2;
  c.beginPath(); c.roundRect(w * 0.1, w * 0.1, w * 0.8, h - w * 0.2, r * 0.6); c.stroke();
  c.shadowColor = col; c.shadowBlur = w * 0.12;
  drawTrickIcon(c, id, w / 2, h * 0.42, w * 0.62);
  c.shadowBlur = 0;
  c.fillStyle = '#fff4e0';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  let fs = Math.round(w * 0.14);
  const name = t(('tk.' + id) as Key);
  c.font = `800 ${fs}px "Bricolage Grotesque", system-ui, sans-serif`;
  while (c.measureText(name).width > w * 0.78 && fs > 10) { fs--; c.font = `800 ${fs}px "Bricolage Grotesque", system-ui, sans-serif`; }
  c.fillText(name, w / 2, h * 0.8);
}

/** Card back (the deck / trick backs): burgundy with a gold lattice. */
export function drawCardBack(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = '#5a1222'; c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, w * 0.09); c.fill();
  c.strokeStyle = '#d9b05a'; c.lineWidth = w * 0.03; c.strokeRect(w * 0.1, w * 0.1, w * 0.8, h - w * 0.2);
  c.save(); c.beginPath(); c.rect(w * 0.12, w * 0.12, w * 0.76, h - w * 0.24); c.clip();
  c.strokeStyle = 'rgba(217,176,90,.45)'; c.lineWidth = 2;
  for (let k = -h; k < w + h; k += 18) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + h, h); c.stroke(); c.beginPath(); c.moveTo(k, h); c.lineTo(k + h, 0); c.stroke(); }
  c.restore();
  c.fillStyle = '#d9b05a'; c.font = `800 ${Math.round(w * 0.22)}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('21', w / 2, h / 2);
}
