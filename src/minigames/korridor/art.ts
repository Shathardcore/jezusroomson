/**
 * Drawn icons for «Которидор» (no emoji): rune / weapon / shop badges for the cards and the HUD,
 * plus plain glyphs (heart, coin, dash, leak) for the HUD bar. Canvas-painted once and cached
 * as data URLs, so they can sit in <img> tags anywhere.
 */
type C = CanvasRenderingContext2D;
type Glyph = (x: C, c: number, u: number) => void; // c = centre, u = unit (≈ glyph radius)

const TAU = Math.PI * 2, W = '#fff';
const circ = (x: C, cx: number, cy: number, r: number, f: string | CanvasGradient) => { x.fillStyle = f; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill(); };
const ell = (x: C, cx: number, cy: number, rx: number, ry: number, rot: number, f: string) => { x.fillStyle = f; x.beginPath(); x.ellipse(cx, cy, rx, ry, rot, 0, TAU); x.fill(); };
const poly = (x: C, p: number[], f: string) => { x.fillStyle = f; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.closePath(); x.fill(); };
const line = (x: C, w: number, col: string, ...p: number[]) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); };
const rr = (x: C, X: number, Y: number, w: number, h: number, r: number, f: string) => { x.fillStyle = f; x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); };
const rad = (x: C, cx: number, cy: number, r: number, a: string, b: string) => { const g = x.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.05, cx, cy, r); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
function heart(x: C, cx: number, cy: number, u: number, col: string | CanvasGradient) {
  x.beginPath(); x.moveTo(cx, cy + u * 0.8);
  x.bezierCurveTo(cx - u * 1.15, cy, cx - u * 0.75, cy - u * 1.0, cx, cy - u * 0.42);
  x.bezierCurveTo(cx + u * 0.75, cy - u * 1.0, cx + u * 1.15, cy, cx, cy + u * 0.8);
  x.fillStyle = col; x.fill();
}
function bolt(x: C, c: number, u: number, col: string) { poly(x, [c + u * 0.15, c - u * 0.95, c - u * 0.55, c + u * 0.12, c - u * 0.05, c + u * 0.12, c - u * 0.2, c + u * 0.95, c + u * 0.55, c - u * 0.15, c + u * 0.05, c - u * 0.15], col); }
function paw(x: C, cx: number, cy: number, u: number, col: string) {
  ell(x, cx, cy + u * 0.28, u * 0.42, u * 0.36, 0, col);
  for (const [dx, dy] of [[-0.52, -0.18], [-0.2, -0.55], [0.2, -0.55], [0.52, -0.18]]) ell(x, cx + dx * u, cy + dy * u, u * 0.16, u * 0.21, dx * 0.4, col);
}
function yarnBall(x: C, cx: number, cy: number, u: number) {
  circ(x, cx, cy, u * 0.78, rad(x, cx, cy, u * 0.78, '#ffc0e0', '#e0408a'));
  x.save(); x.beginPath(); x.arc(cx, cy, u * 0.78, 0, TAU); x.clip();
  x.strokeStyle = 'rgba(120,10,60,.55)'; x.lineWidth = u * 0.08;
  for (let i = -2; i <= 2; i++) { x.beginPath(); x.ellipse(cx + i * u * 0.12, cy, u * 0.25 + Math.abs(i) * u * 0.1, u * 0.9, 0.6, 0, TAU); x.stroke(); }
  x.restore();
  line(x, u * 0.08, '#ff8ac0', cx + u * 0.6, cy + u * 0.5, cx + u * 0.85, cy + u * 0.9, cx + u * 0.6, cy + u * 0.95);
}
function cat(x: C, c: number, u: number, col: string) {
  poly(x, [c - u * 0.62, c - u * 0.2, c - u * 0.5, c - u * 0.85, c - u * 0.15, c - u * 0.42], col);
  poly(x, [c + u * 0.62, c - u * 0.2, c + u * 0.5, c - u * 0.85, c + u * 0.15, c - u * 0.42], col);
  ell(x, c, c + u * 0.05, u * 0.68, u * 0.58, 0, col);
  ell(x, c - u * 0.26, c, u * 0.1, u * 0.14, 0, '#2a1830'); ell(x, c + u * 0.26, c, u * 0.1, u * 0.14, 0, '#2a1830');
  poly(x, [c - u * 0.08, c + u * 0.2, c + u * 0.08, c + u * 0.2, c, c + u * 0.3], '#ff7a9a');
}
function fish(x: C, c: number, u: number, col: string) {
  poly(x, [c + u * 0.45, c, c + u * 0.95, c - u * 0.45, c + u * 0.95, c + u * 0.45], col);
  ell(x, c - u * 0.12, c, u * 0.7, u * 0.42, 0, col);
  circ(x, c - u * 0.5, c - u * 0.08, u * 0.08, '#1a2a40');
}
function star(x: C, cx: number, cy: number, r: number, n: number, k: number, col: string) {
  const p: number[] = [];
  for (let i = 0; i < n * 2; i++) { const rr2 = i % 2 ? r * k : r, a = (i / (n * 2)) * TAU - Math.PI / 2; p.push(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); }
  poly(x, p, col);
}
function snow(x: C, c: number, u: number, col: string) {
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; line(x, u * 0.13, col, c - Math.cos(a) * u * 0.85, c - Math.sin(a) * u * 0.85, c + Math.cos(a) * u * 0.85, c + Math.sin(a) * u * 0.85); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, px = c + Math.cos(a) * u * 0.55, py = c + Math.sin(a) * u * 0.55; for (const d of [-0.65, 0.65]) line(x, u * 0.1, col, px, py, px + Math.cos(a + d) * u * 0.26, py + Math.sin(a + d) * u * 0.26); }
}

/** [ring tint, painter] per id. */
const GLYPHS: Record<string, [string, Glyph]> = {
  // weapons
  claw: ['#7affd0', (x, c, u) => { for (const k of [-1, 0, 1]) { x.save(); x.translate(c + k * u * 0.42, c); x.rotate(0.35); x.beginPath(); x.moveTo(-u * 0.1, u * 0.85); x.quadraticCurveTo(u * 0.35, 0, -u * 0.05, -u * 0.9); x.quadraticCurveTo(u * 0.1, 0, -u * 0.3, u * 0.75); x.fillStyle = W; x.fill(); x.restore(); } }],
  yarn: ['#ff6ab0', (x, c, u) => yarnBall(x, c, c, u)],
  laser: ['#ff4a5a', (x, c, u) => { x.save(); x.translate(c, c); x.rotate(-0.7); rr(x, -u * 0.18, -u * 0.2, u * 0.36, u * 1.1, u * 0.1, '#c8ccd8'); rr(x, -u * 0.18, u * 0.55, u * 0.36, u * 0.35, u * 0.08, '#6a6a7a'); circ(x, 0, -u * 0.28, u * 0.16, '#ff3a4a'); x.restore(); line(x, u * 0.14, '#ff6a7a', c - u * 0.15, c - u * 0.2, c - u * 0.95, c - u * 0.95); circ(x, c - u * 0.95, c - u * 0.95, u * 0.12, '#ffd0d0'); }],
  // runes
  rate: ['#ffe066', (x, c, u) => bolt(x, c, u, W)],
  dmg: ['#ffb04a', (x, c, u) => { star(x, c, c, u * 0.95, 8, 0.48, W); circ(x, c, c, u * 0.3, '#ffe066'); }],
  multi: ['#6ad8ff', (x, c, u) => { for (const a of [-0.45, 0, 0.45]) { x.save(); x.translate(c, c + u * 0.75); x.rotate(a); rr(x, -u * 0.07, -u * 1.45, u * 0.14, u * 1.2, u * 0.05, W); poly(x, [0, -u * 1.7, -u * 0.18, -u * 1.38, u * 0.18, -u * 1.38], W); x.restore(); } }],
  pierce: ['#c8d0ff', (x, c, u) => { x.save(); x.translate(c, c); x.rotate(-Math.PI / 4); poly(x, [0, -u * 1.05, -u * 0.15, -u * 0.25, u * 0.15, -u * 0.25], W); rr(x, -u * 0.4, -u * 0.25, u * 0.8, u * 0.12, u * 0.04, '#c8a060'); rr(x, -u * 0.08, -u * 0.13, u * 0.16, u * 0.6, u * 0.05, '#8a5a3a'); circ(x, 0, u * 0.55, u * 0.1, '#ffd24a'); x.restore(); }],
  bounce: ['#9affb0', (x, c, u) => { line(x, u * 0.14, W, c - u * 0.8, c + u * 0.7, c - u * 0.1, c - u * 0.6, c + u * 0.5, c + u * 0.4); poly(x, [c + u * 0.85, c + u * 0.85, c + u * 0.25, c + u * 0.62, c + u * 0.7, c + u * 0.2], W); line(x, u * 0.1, 'rgba(255,255,255,.5)', c - u * 0.9, c - u * 0.85, c + u * 0.9, c - u * 0.85); }],
  kitten: ['#ffb04a', (x, c, u) => cat(x, c, u, W)],
  crit: ['#ff5a6a', (x, c, u) => { x.strokeStyle = W; x.lineWidth = u * 0.12; for (const r of [0.85, 0.5]) { x.beginPath(); x.arc(c, c, u * r, 0, TAU); x.stroke(); } circ(x, c, c, u * 0.18, W); for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) line(x, u * 0.12, W, c + dx * u * 0.95, c + dy * u * 0.95, c + dx * u * 0.65, c + dy * u * 0.65); }],
  frost: ['#9ae0ff', (x, c, u) => snow(x, c, u, W)],
  blast: ['#ff7a2a', (x, c, u) => { x.beginPath(); x.moveTo(c, c - u); x.bezierCurveTo(c + u * 0.9, c - u * 0.2, c + u * 0.75, c + u * 0.9, c, c + u * 0.9); x.bezierCurveTo(c - u * 0.75, c + u * 0.9, c - u * 0.9, c - u * 0.1, c - u * 0.3, c - u * 0.45); x.quadraticCurveTo(c - u * 0.25, c - u * 0.05, c, c - u); x.fillStyle = W; x.fill(); x.beginPath(); x.moveTo(c, c - u * 0.1); x.bezierCurveTo(c + u * 0.45, c + u * 0.3, c + u * 0.35, c + u * 0.8, c, c + u * 0.8); x.bezierCurveTo(c - u * 0.35, c + u * 0.8, c - u * 0.4, c + u * 0.35, c, c - u * 0.1); x.fillStyle = '#ffb04a'; x.fill(); }],
  chain: ['#c8b0ff', (x, c, u) => { ell(x, c - u * 0.2, c - u * 0.45, u * 0.55, u * 0.32, 0, W); ell(x, c + u * 0.3, c - u * 0.5, u * 0.45, u * 0.35, 0, W); bolt(x, c + u * 0.1, u * 0.65, '#ffe066'); }],
  dash: ['#bfe8ff', (x, c, u) => { for (const [y, l] of [[-0.45, 1.3], [0, 1.6], [0.45, 1.1]]) line(x, u * 0.15, W, c - u * 0.8, c + y * u, c - u * 0.8 + l * u, c + y * u); x.strokeStyle = W; x.lineWidth = u * 0.15; x.beginPath(); x.arc(c + u * 0.5, c - u * 0.2, u * 0.25, Math.PI * 0.5, Math.PI * 1.9); x.stroke(); }],
  leech: ['#ff4a6a', (x, c, u) => { x.beginPath(); x.moveTo(c, c - u * 0.95); x.bezierCurveTo(c + u * 0.2, c - u * 0.5, c + u * 0.7, c, c + u * 0.7, c + u * 0.35); x.arc(c, c + u * 0.35, u * 0.7, 0, Math.PI); x.bezierCurveTo(c - u * 0.7, c, c - u * 0.2, c - u * 0.5, c, c - u * 0.95); x.fillStyle = W; x.fill(); ell(x, c - u * 0.28, c + u * 0.3, u * 0.12, u * 0.2, 0, '#ffb0c0'); }],
  beat: ['#ff6aa8', (x, c, u) => { ell(x, c - u * 0.45, c + u * 0.55, u * 0.3, u * 0.22, -0.4, W); ell(x, c + u * 0.45, c + u * 0.35, u * 0.3, u * 0.22, -0.4, W); line(x, u * 0.12, W, c - u * 0.2, c + u * 0.5, c - u * 0.2, c - u * 0.75, c + u * 0.7, c - u * 0.95, c + u * 0.7, c + u * 0.3); }],
  purr: ['#9ad0ff', (x, c, u) => { x.beginPath(); x.moveTo(c, c - u * 0.95); x.lineTo(c + u * 0.8, c - u * 0.6); x.quadraticCurveTo(c + u * 0.75, c + u * 0.55, c, c + u * 0.95); x.quadraticCurveTo(c - u * 0.75, c + u * 0.55, c - u * 0.8, c - u * 0.6); x.closePath(); x.fillStyle = W; x.fill(); paw(x, c, c + u * 0.05, u * 0.5, '#5a9ad8'); }],
  fish: ['#6ab8ff', (x, c, u) => fish(x, c, u, W)],
  storm: ['#7affd0', (x, c, u) => { x.strokeStyle = W; x.lineCap = 'round'; for (let i = 0; i < 4; i++) { x.lineWidth = u * (0.16 - i * 0.025); x.beginPath(); x.ellipse(c + i * u * 0.08, c - u * 0.55 + i * u * 0.42, u * (0.9 - i * 0.2), u * 0.14, 0, 0.2, TAU - 0.6); x.stroke(); } }],
  chaos: ['#ff6ab0', (x, c, u) => { yarnBall(x, c - u * 0.35, c - u * 0.3, u * 0.7); yarnBall(x, c + u * 0.42, c + u * 0.38, u * 0.55); line(x, u * 0.08, 'rgba(255,255,255,.6)', c - u * 0.95, c + u * 0.85, c - u * 0.2, c + u * 0.2); }],
  cryo: ['#bfefff', (x, c, u) => { poly(x, [c, c - u * 0.95, c + u * 0.8, c - u * 0.35, c + u * 0.55, c + u * 0.8, c - u * 0.55, c + u * 0.8, c - u * 0.8, c - u * 0.35], 'rgba(220,250,255,.95)'); poly(x, [c, c - u * 0.95, c + u * 0.2, c + u * 0.8, c - u * 0.55, c + u * 0.8, c - u * 0.8, c - u * 0.35], 'rgba(160,220,255,.9)'); line(x, u * 0.1, '#ff4a5a', c - u, c + u * 0.1, c + u, c + u * 0.1); }],
  fireworks: ['#ffd24a', (x, c, u) => { for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; line(x, u * 0.11, i % 2 ? '#ff8ac0' : W, c + Math.cos(a) * u * 0.3, c + Math.sin(a) * u * 0.3, c + Math.cos(a) * u * 0.9, c + Math.sin(a) * u * 0.9); } circ(x, c, c, u * 0.18, '#ffe066'); }],
  // shop
  maxhp: ['#ff5a7a', (x, c, u) => { heart(x, c, c + u * 0.05, u, W); line(x, u * 0.14, '#ff5a7a', c - u * 0.3, c, c + u * 0.3, c); line(x, u * 0.14, '#ff5a7a', c, c - u * 0.3, c, c + u * 0.3); }],
  collar: ['#ff9a4a', (x, c, u) => { x.strokeStyle = '#e0503a'; x.lineWidth = u * 0.3; x.beginPath(); x.ellipse(c, c - u * 0.15, u * 0.75, u * 0.5, 0, 0, Math.PI); x.stroke(); circ(x, c, c + u * 0.55, u * 0.3, rad(x, c, c + u * 0.55, u * 0.3, '#fff6c0', '#e0a020')); line(x, u * 0.06, '#8a5a10', c - u * 0.2, c + u * 0.55, c + u * 0.2, c + u * 0.55); }],
  magnet: ['#ff5a5a', (x, c, u) => { x.lineWidth = u * 0.4; x.strokeStyle = '#ff6a6a'; x.beginPath(); x.moveTo(c - u * 0.55, c - u * 0.55); x.lineTo(c - u * 0.55, c + u * 0.05); x.arc(c, c + u * 0.05, u * 0.55, Math.PI, 0, true); x.lineTo(c + u * 0.55, c - u * 0.55); x.stroke(); x.fillStyle = '#e8ecf4'; x.fillRect(c - u * 0.75, c - u * 0.9, u * 0.4, u * 0.36); x.fillRect(c + u * 0.35, c - u * 0.9, u * 0.4, u * 0.36); }],
  extra: ['#c08aff', (x, c, u) => { rr(x, c - u * 0.6, c - u * 0.75, u * 1.2, u * 1.5, u * 0.12, '#f4e6c8'); for (let i = 0; i < 3; i++) rr(x, c - u * 0.42, c - u * 0.45 + i * u * 0.3, u * 0.84, u * 0.08, u * 0.03, '#a08060'); star(x, c + u * 0.45, c + u * 0.45, u * 0.42, 4, 0.4, '#ffe066'); }],
  heal: ['#ffb08a', (x, c, u) => { x.save(); x.translate(c, c); x.rotate(-0.7); rr(x, -u * 0.95, -u * 0.32, u * 1.9, u * 0.64, u * 0.3, W); x.fillStyle = '#ffd8c0'; x.fillRect(-u * 0.32, -u * 0.32, u * 0.64, u * 0.64); x.restore(); }],
};

/** Plain HUD glyphs (no tile). */
const PLAIN: Record<string, Glyph> = {
  heart: (x, c, u) => heart(x, c, c, u, rad(x, c, c, u, '#ffb0bc', '#ff3a5a')),
  heartOff: (x, c, u) => heart(x, c, c, u, 'rgba(255,255,255,.18)'),
  coin: (x, c, u) => { circ(x, c, c, u * 0.9, '#a86a00'); circ(x, c, c, u * 0.78, rad(x, c, c, u * 0.78, '#fff2a0', '#e0a020')); x.strokeStyle = 'rgba(140,80,0,.7)'; x.lineWidth = u * 0.1; x.beginPath(); x.arc(c, c, u * 0.52, 0, TAU); x.stroke(); paw(x, c, c + u * 0.05, u * 0.38, 'rgba(140,80,0,.8)'); },
  dash: (x, c, u) => GLYPHS.dash[1](x, c, u),
  paw: (x, c, u) => paw(x, c, c, u, '#ffd27a'),
};

const cache = new Map<string, string>();
function make(key: string, px: number, draw: (x: C) => void): string {
  let url = cache.get(key);
  if (url) return url;
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  draw(cv.getContext('2d')!);
  url = cv.toDataURL();
  cache.set(key, url);
  return url;
}
/** Square badge (rounded tile, tinted ring, glyph) as an image URL. */
export function badgeUrl(id: string, px = 96): string {
  return make('b' + id + px, px, (x) => {
    const [tint, g] = GLYPHS[id] ?? ['#888', () => {}];
    const c = px / 2, m = px * 0.06;
    x.beginPath(); x.roundRect(m, m, px - m * 2, px - m * 2, px * 0.22);
    const bg = x.createLinearGradient(0, 0, 0, px); bg.addColorStop(0, '#3a1e3e'); bg.addColorStop(1, '#170a18');
    x.fillStyle = bg; x.fill();
    x.lineWidth = px * 0.06; x.strokeStyle = tint; x.stroke();
    x.save(); x.globalAlpha = 0.22; circ(x, c, c, px * 0.34, tint); x.restore();
    g(x, c, px * 0.3);
  });
}
/** Plain glyph (heart, coin, dash…) as an image URL. */
export function iconUrl(id: string, px = 48): string {
  return make('p' + id + px, px, (x) => PLAIN[id]?.(x, px / 2, px * 0.42));
}
export function img(url: string, cls = ''): HTMLImageElement {
  const i = document.createElement('img');
  i.src = url; i.alt = ''; i.draggable = false;
  if (cls) i.className = cls;
  return i;
}
