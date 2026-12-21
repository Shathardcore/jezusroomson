/**
 * Crayon-on-paper drawing helpers for the drawn-world games (canvas 2D, seeded so a board
 * looks the same every redraw): wobbly lines, hatched fills, paper grain, hand-ish text.
 */
export type G = CanvasRenderingContext2D;

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}
export const FONT = "'Bricolage Grotesque', system-ui, sans-serif";

/** Paper sheet with faint grain and a few fibres. */
export function paper(g: G, w: number, h: number, seed = 7, tone = '#fbf4e4'): void {
  const r = rng(seed);
  g.fillStyle = tone;
  g.fillRect(0, 0, w, h);
  g.save();
  for (let i = 0; i < (w * h) / 900; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,90,60,.05)' : 'rgba(255,255,255,.25)';
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
  g.strokeStyle = 'rgba(140,110,80,.07)';
  g.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const x = r() * w, y = r() * h, a = r() * Math.PI;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); g.stroke();
  }
  g.restore();
}

/** A crayon stroke: two slightly offset wobbly passes with a dry, broken edge. */
export function line(g: G, x1: number, y1: number, x2: number, y2: number, color: string, w = 3, r = rng(x1 * 31 + y1 * 17 + x2)): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(2, Math.round(len / 14));
  g.save();
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    g.globalAlpha = pass ? 0.55 : 0.9;
    g.lineWidth = w * (pass ? 0.6 : 1);
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const j = (r() - 0.5) * w * 0.9;
      const x = x1 + (x2 - x1) * k + (pass ? 1 : 0) + j * ((y2 - y1) / (len || 1));
      const y = y1 + (y2 - y1) * k + (pass ? -1 : 0) - j * ((x2 - x1) / (len || 1));
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.stroke();
  }
  g.restore();
}
export function rect(g: G, x: number, y: number, w: number, h: number, color: string, lw = 3, seed = 1): void {
  const r = rng(seed + x * 7 + y * 13);
  const o = () => (r() - 0.5) * 3;
  line(g, x + o(), y + o(), x + w + o(), y + o(), color, lw, r);
  line(g, x + w + o(), y + o(), x + w + o(), y + h + o(), color, lw, r);
  line(g, x + w + o(), y + h + o(), x + o(), y + h + o(), color, lw, r);
  line(g, x + o(), y + h + o(), x + o(), y + o(), color, lw, r);
}
/** Hatched crayon fill (diagonal strokes, a second lighter pass across). */
export function hatch(g: G, x: number, y: number, w: number, h: number, color: string, dense = 1, seed = 3): void {
  const r = rng(seed + Math.round(x * 3 + y * 5));
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = color;
  g.lineCap = 'round';
  const gap = 5 / dense;
  for (let pass = 0; pass < 2; pass++) {
    g.globalAlpha = pass ? 0.35 : 0.75;
    g.lineWidth = pass ? 2 : 3.2;
    const dir = pass ? -1 : 1;
    for (let d = -h; d < w + h; d += gap + r() * 2) {
      g.beginPath();
      g.moveTo(x + d + (r() - 0.5) * 3, y - 2);
      g.lineTo(x + d + dir * h + (r() - 0.5) * 3, y + h + 2);
      g.stroke();
    }
  }
  g.restore();
}
export function circle(g: G, x: number, y: number, rad: number, color: string, fill: string | null = null, lw = 3, seed = 5): void {
  const r = rng(seed + Math.round(x + y * 3));
  g.save();
  if (fill) {
    g.fillStyle = fill;
    g.globalAlpha = 0.85;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.lineCap = 'round';
  g.beginPath();
  const n = 22, a0 = r() * 6;
  for (let i = 0; i <= n + 2; i++) {
    const a = a0 + (i / n) * Math.PI * 2;
    const rr = rad + (r() - 0.5) * lw * 0.8;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.stroke();
  g.restore();
}
/** Text that wraps to `w`, centred, slightly tilted like handwriting. */
export function text(g: G, s: string, x: number, y: number, w: number, size: number, color: string, tilt = 0, weight = 800): void {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let sz = size;
  const lines = (): string[] => {
    g.font = `${weight} ${sz}px ${FONT}`;
    const out: string[] = [];
    let cur = '';
    for (const word of s.split(/\s+/)) {
      const tryS = cur ? cur + ' ' + word : word;
      if (g.measureText(tryS).width > w && cur) { out.push(cur); cur = word; } else cur = tryS;
    }
    if (cur) out.push(cur);
    return out;
  };
  let ls = lines();
  while ((ls.length > 3 || ls.some((l) => g.measureText(l).width > w)) && sz > 8) { sz -= 1; ls = lines(); }
  const lh = sz * 1.05;
  ls.forEach((l, i) => g.fillText(l, 0, (i - (ls.length - 1) / 2) * lh));
  g.restore();
}
