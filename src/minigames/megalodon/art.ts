/**
 * Hand-drawn canvas art that replaces the emoji in «Желудок мегалодона»:
 * game sprites (fish, crab, shark, skull, ghast, orange, cat, tape) and badge icons
 * for weapons/passives (cards + HUD). Keyed by the old emoji so tables stay readable.
 * Painter(x, z, s): z = canvas side, s = nominal size; draw centred at z/2.
 */
type C = CanvasRenderingContext2D;
export type Painter = (x: C, z: number, s: number) => void;

const TAU = Math.PI * 2;
const circ = (x: C, cx: number, cy: number, r: number, fill: string | CanvasGradient) => { x.fillStyle = fill; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill(); };
const ell = (x: C, cx: number, cy: number, rx: number, ry: number, rot: number, fill: string | CanvasGradient) => { x.fillStyle = fill; x.beginPath(); x.ellipse(cx, cy, rx, ry, rot, 0, TAU); x.fill(); };
const poly = (x: C, pts: number[], fill: string | CanvasGradient) => { x.fillStyle = fill; x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath(); x.fill(); };
const rad = (x: C, cx: number, cy: number, r: number, a: string, b: string) => { const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r * 1.05); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
const rr = (x: C, X: number, Y: number, w: number, h: number, r: number) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };
const eye = (x: C, cx: number, cy: number, r: number) => { circ(x, cx, cy, r, '#fff'); circ(x, cx - r * 0.2, cy, r * 0.55, '#141018'); circ(x, cx - r * 0.4, cy - r * 0.3, r * 0.2, '#fff'); };
const outline = (x: C, w: number, col = 'rgba(10,4,12,.75)') => { x.lineWidth = w; x.strokeStyle = col; x.lineJoin = 'round'; x.stroke(); };

/** Game-world sprites (enemies, shots). */
export const SPRITES: Record<string, Painter> = {
  '🐟'(x, z, s) {
    const cx = z / 2, cy = z / 2, r = s * 0.34;
    poly(x, [cx + r * 0.75, cy, cx + r * 1.35, cy - r * 0.62, cx + r * 1.2, cy, cx + r * 1.35, cy + r * 0.62], '#2f86c8');
    poly(x, [cx - r * 0.1, cy - r * 0.5, cx + r * 0.35, cy - r * 0.95, cx + r * 0.5, cy - r * 0.45], '#3a9ad8');
    x.beginPath(); x.ellipse(cx, cy, r, r * 0.58, 0, 0, TAU); x.fillStyle = rad(x, cx, cy, r, '#bfe8ff', '#2a74b8'); x.fill(); outline(x, s * 0.03);
    x.strokeStyle = 'rgba(20,60,110,.45)'; x.lineWidth = s * 0.025; x.beginPath(); x.arc(cx - r * 0.35, cy, r * 0.45, -0.9, 0.9); x.stroke();
    eye(x, cx - r * 0.6, cy - r * 0.12, r * 0.17);
  },
  '🦀'(x, z, s) { crab(x, z, s, false); },
  '🦈'(x, z, s) {
    const cx = z / 2, cy = z / 2 + s * 0.04, r = s * 0.4;
    poly(x, [cx + r * 0.7, cy, cx + r * 1.2, cy - r * 0.55, cx + r * 1.05, cy, cx + r * 1.2, cy + r * 0.45], '#5d6f86');
    poly(x, [cx - r * 0.05, cy - r * 0.3, cx + r * 0.25, cy - r * 0.95, cx + r * 0.45, cy - r * 0.28], '#6c7f98');
    x.beginPath(); x.moveTo(cx - r * 1.1, cy + r * 0.05); x.quadraticCurveTo(cx - r * 0.4, cy - r * 0.55, cx + r * 0.8, cy - r * 0.1); x.quadraticCurveTo(cx + r * 0.2, cy + r * 0.5, cx - r * 1.1, cy + r * 0.05);
    x.fillStyle = rad(x, cx, cy, r, '#a9b9cc', '#4a5a70'); x.fill(); outline(x, s * 0.03);
    x.beginPath(); x.moveTo(cx - r * 1.05, cy + r * 0.08); x.quadraticCurveTo(cx - r * 0.2, cy + r * 0.38, cx + r * 0.6, cy + r * 0.02); x.quadraticCurveTo(cx - r * 0.3, cy + r * 0.2, cx - r * 1.05, cy + r * 0.08); x.fillStyle = '#eef3f8'; x.fill();
    x.fillStyle = '#fff'; for (let i = 0; i < 4; i++) poly(x, [cx - r * 0.95 + i * r * 0.12, cy + r * 0.06, cx - r * 0.89 + i * r * 0.12, cy + r * 0.17, cx - r * 0.83 + i * r * 0.12, cy + r * 0.06], '#fff');
    circ(x, cx - r * 0.62, cy - r * 0.14, r * 0.07, '#0b0b12');
    x.strokeStyle = 'rgba(30,40,55,.6)'; x.lineWidth = s * 0.02; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(cx - r * 0.35 + i * r * 0.1, cy - r * 0.12); x.lineTo(cx - r * 0.4 + i * r * 0.1, cy + r * 0.06); x.stroke(); }
  },
  '💀'(x, z, s) {
    const cx = z / 2, cy = z / 2 - s * 0.04, r = s * 0.34;
    x.beginPath(); x.arc(cx, cy, r, Math.PI * 0.82, Math.PI * 2.18); x.lineTo(cx + r * 0.5, cy + r * 1.05); x.lineTo(cx - r * 0.5, cy + r * 1.05); x.closePath();
    x.fillStyle = rad(x, cx, cy, r * 1.2, '#fffaf0', '#c9bfa8'); x.fill(); outline(x, s * 0.035);
    ell(x, cx - r * 0.38, cy + r * 0.12, r * 0.26, r * 0.3, 0.2, '#1a0f14'); ell(x, cx + r * 0.38, cy + r * 0.12, r * 0.26, r * 0.3, -0.2, '#1a0f14');
    circ(x, cx - r * 0.38, cy + r * 0.14, r * 0.07, '#ff4a6a'); circ(x, cx + r * 0.38, cy + r * 0.14, r * 0.07, '#ff4a6a');
    poly(x, [cx, cy + r * 0.38, cx - r * 0.1, cy + r * 0.58, cx + r * 0.1, cy + r * 0.58], '#1a0f14');
    x.strokeStyle = '#1a0f14'; x.lineWidth = s * 0.025; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(cx + i * r * 0.17, cy + r * 0.75); x.lineTo(cx + i * r * 0.17, cy + r * 1.02); x.stroke(); }
  },
  '👻'(x, z, s) {
    // boss: a Nether ghast, square body, crying, tentacles
    const cx = z / 2, cy = z / 2 - s * 0.1, h = s * 0.38;
    x.fillStyle = '#d8d0d6'; for (let i = 0; i < 5; i++) { const tx = cx - h * 0.8 + i * h * 0.4; rr(x, tx - h * 0.08, cy + h * 0.8, h * 0.16, h * (0.55 + ((i * 37) % 5) * 0.08), h * 0.06); x.fill(); }
    rr(x, cx - h, cy - h, h * 2, h * 2, h * 0.14); x.fillStyle = rad(x, cx, cy, h * 1.4, '#ffffff', '#cfc6cc'); x.fill(); outline(x, s * 0.03);
    x.fillStyle = '#2a2228'; x.fillRect(cx - h * 0.62, cy - h * 0.2, h * 0.42, h * 0.12); x.fillRect(cx + h * 0.2, cy - h * 0.2, h * 0.42, h * 0.12);
    x.fillStyle = '#c0283a'; x.fillRect(cx - h * 0.5, cy - h * 0.08, h * 0.12, h * 0.42); x.fillRect(cx + h * 0.38, cy - h * 0.08, h * 0.12, h * 0.42);
    x.fillStyle = '#2a2228'; x.fillRect(cx - h * 0.3, cy + h * 0.38, h * 0.6, h * 0.22);
  },
  '🍊'(x, z, s) {
    const cx = z / 2, cy = z / 2 + s * 0.04, r = s * 0.38;
    x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fillStyle = rad(x, cx, cy, r, '#ffd27a', '#e86a0c'); x.fill(); outline(x, s * 0.04, 'rgba(110,40,0,.6)');
    x.fillStyle = 'rgba(160,60,0,.28)'; for (let i = 0; i < 7; i++) circ(x, cx + Math.cos(i * 2.3) * r * 0.55, cy + Math.sin(i * 2.3) * r * 0.55, s * 0.025, 'rgba(160,60,0,.28)');
    circ(x, cx - r * 0.35, cy - r * 0.38, r * 0.16, 'rgba(255,255,255,.55)');
    ell(x, cx + r * 0.28, cy - r * 0.95, r * 0.34, r * 0.16, -0.5, '#3fa83a');
    x.strokeStyle = '#5a3a10'; x.lineWidth = s * 0.05; x.beginPath(); x.moveTo(cx, cy - r * 0.85); x.lineTo(cx + r * 0.05, cy - r * 1.05); x.stroke();
  },
  '🐈'(x, z, s) {
    const cx = z / 2, cy = z / 2 + s * 0.06, r = s * 0.33;
    for (const d of [-1, 1]) poly(x, [cx + d * r * 0.85, cy - r * 0.35, cx + d * r * 0.75, cy - r * 1.15, cx + d * r * 0.2, cy - r * 0.8], '#e8893a');
    for (const d of [-1, 1]) poly(x, [cx + d * r * 0.74, cy - r * 0.48, cx + d * r * 0.7, cy - r * 0.95, cx + d * r * 0.36, cy - r * 0.75], '#ffb0b8');
    x.beginPath(); x.ellipse(cx, cy, r, r * 0.86, 0, 0, TAU); x.fillStyle = rad(x, cx, cy, r, '#ffc27a', '#d96e22'); x.fill(); outline(x, s * 0.03);
    x.strokeStyle = '#a84a10'; x.lineWidth = s * 0.04; for (const dx of [-0.25, 0, 0.25]) { x.beginPath(); x.moveTo(cx + dx * r, cy - r * 0.84); x.lineTo(cx + dx * r * 1.1, cy - r * 0.55); x.stroke(); }
    for (const d of [-1, 1]) { ell(x, cx + d * r * 0.38, cy - r * 0.05, r * 0.16, r * 0.2, 0, '#c8ff6a'); ell(x, cx + d * r * 0.38, cy - r * 0.05, r * 0.05, r * 0.17, 0, '#141018'); }
    poly(x, [cx - r * 0.1, cy + r * 0.22, cx + r * 0.1, cy + r * 0.22, cx, cy + r * 0.34], '#ff7a8a');
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = s * 0.018; for (const d of [-1, 1]) for (const k of [-0.1, 0.08]) { x.beginPath(); x.moveTo(cx + d * r * 0.25, cy + r * 0.32); x.lineTo(cx + d * r * 1.1, cy + r * (0.25 + k * 2)); x.stroke(); }
  },
  '📼'(x, z, s) {
    const cx = z / 2, cy = z / 2, w = s * 0.86, h = s * 0.56;
    rr(x, cx - w / 2, cy - h / 2, w, h, s * 0.06); x.fillStyle = '#1e1a24'; x.fill(); outline(x, s * 0.03, 'rgba(0,0,0,.8)');
    rr(x, cx - w * 0.4, cy - h * 0.38, w * 0.8, h * 0.42, s * 0.03); x.fillStyle = '#f0e2b0'; x.fill();
    x.fillStyle = '#e8506a'; x.fillRect(cx - w * 0.4, cy - h * 0.26, w * 0.8, h * 0.08);
    rr(x, cx - w * 0.26, cy - h * 0.2, w * 0.52, h * 0.22, s * 0.04); x.fillStyle = '#2a2430'; x.fill();
    for (const d of [-1, 1]) { circ(x, cx + d * w * 0.15, cy - h * 0.09, s * 0.06, '#fff'); circ(x, cx + d * w * 0.15, cy - h * 0.09, s * 0.025, '#2a2430'); }
    poly(x, [cx - w * 0.3, cy + h / 2, cx - w * 0.22, cy + h * 0.2, cx + w * 0.22, cy + h * 0.2, cx + w * 0.3, cy + h / 2], '#2e2836');
  },
};

function crab(x: C, z: number, s: number, king: boolean) {
  const cx = z / 2, cy = z / 2, r = s * 0.34;
  const dark = king ? '#8a1a10' : '#9a3a12', mid = king ? '#e04a2a' : '#ef6a2a';
  x.strokeStyle = dark; x.lineWidth = s * 0.045; x.lineCap = 'round';
  for (let i = 0; i < 3; i++) for (const d of [-1, 1]) { x.beginPath(); x.moveTo(cx + d * r * 0.6, cy + r * 0.1 + i * r * 0.18); x.lineTo(cx + d * r * 1.25, cy + r * 0.25 + i * r * 0.3); x.lineTo(cx + d * r * 1.35, cy + r * 0.6 + i * r * 0.3); x.stroke(); }
  for (const d of [-1, 1]) {
    ell(x, cx + d * r * 1.15, cy - r * 0.75, r * 0.42, r * 0.3, d * 0.5, mid);
    poly(x, [cx + d * r * 1.15, cy - r * 0.75, cx + d * r * 1.55, cy - r, cx + d * r * 1.5, cy - r * 0.65], '#3a0a06');
  }
  x.beginPath(); x.ellipse(cx, cy, r, r * 0.72, 0, 0, TAU); x.fillStyle = rad(x, cx, cy, r, king ? '#ff8a5a' : '#ffa060', king ? '#a8200e' : '#c0441a'); x.fill(); outline(x, s * 0.03);
  for (const d of [-1, 1]) { x.strokeStyle = dark; x.lineWidth = s * 0.03; x.beginPath(); x.moveTo(cx + d * r * 0.3, cy - r * 0.5); x.lineTo(cx + d * r * 0.3, cy - r * 0.75); x.stroke(); eye(x, cx + d * r * 0.3, cy - r * 0.78, s * 0.06); }
  if (king) poly(x, [cx - r * 0.4, cy - r * 0.45, cx - r * 0.3, cy - r * 0.15 - r * 0.6, cx - r * 0.1, cy - r * 0.5, cx, cy - r * 0.82, cx + r * 0.1, cy - r * 0.5, cx + r * 0.3, cy - r * 0.75, cx + r * 0.4, cy - r * 0.45], '#ffd24a');
}
export const crabKing: Painter = (x, z, s) => crab(x, z, s, true);

// ---------------------------------------------------------------- badge icons
type Glyph = (x: C, c: number, u: number) => void; // c = centre, u = unit (≈ glyph radius)
const W = '#fff';
const GLYPHS: Record<string, [string, Glyph]> = {
  // weapons
  '🍊': ['#ff9a3a', (x, c, u) => SPRITES['🍊'](x, c * 2, u * 2.3)],
  '🐈': ['#ffb04a', (x, c, u) => SPRITES['🐈'](x, c * 2, u * 2.3)],
  '📼': ['#e8506a', (x, c, u) => SPRITES['📼'](x, c * 2, u * 2.2)],
  '🔨': ['#c9a46a', (x, c, u) => { x.save(); x.translate(c, c); x.rotate(-0.6); rr(x, -u * 0.12, -u * 0.5, u * 0.24, u * 1.5, u * 0.08); x.fillStyle = '#b07a3a'; x.fill(); rr(x, -u * 0.7, -u * 0.85, u * 1.4, u * 0.55, u * 0.1); x.fillStyle = '#c8ccd8'; x.fill(); x.fillStyle = '#8a90a0'; x.fillRect(-u * 0.7, -u * 0.45, u * 1.4, u * 0.13); x.restore(); }],
  '🔊': ['#ff6aa8', (x, c, u) => { poly(x, [c - u * 0.8, c - u * 0.3, c - u * 0.4, c - u * 0.3, c, c - u * 0.75, c, c + u * 0.75, c - u * 0.4, c + u * 0.3, c - u * 0.8, c + u * 0.3], W); x.strokeStyle = W; x.lineWidth = u * 0.14; x.lineCap = 'round'; for (const k of [0.4, 0.75]) { x.beginPath(); x.arc(c + u * 0.05, c, u * k, -0.8, 0.8); x.stroke(); } }],
  '💡': ['#ffe066', (x, c, u) => { circ(x, c, c - u * 0.2, u * 0.6, rad(x, c, c - u * 0.2, u * 0.6, '#fffbe0', '#ffd23c')); x.fillStyle = '#b8bcc8'; x.fillRect(c - u * 0.28, c + u * 0.38, u * 0.56, u * 0.4); x.strokeStyle = '#ff9a3a'; x.lineWidth = u * 0.08; x.beginPath(); x.moveTo(c - u * 0.18, c + u * 0.1); x.lineTo(c - u * 0.05, c - u * 0.3); x.lineTo(c + u * 0.05, c + u * 0.05); x.lineTo(c + u * 0.18, c - u * 0.3); x.stroke(); }],
  '🫧': ['#8ad8ff', (x, c, u) => { for (const [dx, dy, r] of [[-0.3, 0.15, 0.5], [0.42, -0.3, 0.36], [0.38, 0.5, 0.22]]) { x.strokeStyle = W; x.lineWidth = u * 0.09; x.fillStyle = 'rgba(180,230,255,.3)'; x.beginPath(); x.arc(c + dx * u, c + dy * u, r * u, 0, TAU); x.fill(); x.stroke(); circ(x, c + (dx - r * 0.35) * u, c + (dy - r * 0.35) * u, r * u * 0.22, W); } }],
  // passives
  '👟': ['#6ad8ff', (x, c, u) => { x.beginPath(); x.moveTo(c - u * 0.8, c + u * 0.45); x.lineTo(c - u * 0.7, c - u * 0.35); x.lineTo(c - u * 0.25, c - u * 0.35); x.quadraticCurveTo(c, c + u * 0.05, c + u * 0.8, c + u * 0.15); x.lineTo(c + u * 0.85, c + u * 0.45); x.closePath(); x.fillStyle = W; x.fill(); x.fillStyle = '#2a6aa0'; x.fillRect(c - u * 0.85, c + u * 0.38, u * 1.7, u * 0.14); for (let i = 0; i < 3; i++) { x.strokeStyle = W; x.lineWidth = u * 0.08; x.beginPath(); x.moveTo(c - u * 1.05, c - u * 0.25 + i * u * 0.25); x.lineTo(c - u * 0.85, c - u * 0.25 + i * u * 0.25); x.stroke(); } }],
  '❤️': ['#ff5a7a', (x, c, u) => heart(x, c, c, u, '#fff')],
  '🧲': ['#ff5a5a', (x, c, u) => { x.lineWidth = u * 0.4; x.strokeStyle = '#ff6a6a'; x.lineCap = 'butt'; x.beginPath(); x.moveTo(c - u * 0.55, c - u * 0.55); x.lineTo(c - u * 0.55, c + u * 0.05); x.arc(c, c + u * 0.05, u * 0.55, Math.PI, 0, true); x.lineTo(c + u * 0.55, c - u * 0.55); x.stroke(); x.fillStyle = '#e8ecf4'; x.fillRect(c - u * 0.75, c - u * 0.9, u * 0.4, u * 0.36); x.fillRect(c + u * 0.35, c - u * 0.9, u * 0.4, u * 0.36); }],
  '☕': ['#c98a5a', (x, c, u) => { rr(x, c - u * 0.6, c - u * 0.3, u * 1.0, u * 0.95, u * 0.15); x.fillStyle = W; x.fill(); x.strokeStyle = W; x.lineWidth = u * 0.14; x.beginPath(); x.arc(c + u * 0.45, c + u * 0.12, u * 0.22, -1.4, 1.4); x.stroke(); x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = u * 0.08; for (const dx of [-0.3, 0]) { x.beginPath(); x.moveTo(c + dx * u, c - u * 0.45); x.quadraticCurveTo(c + (dx + 0.15) * u, c - u * 0.65, c + dx * u, c - u * 0.85); x.stroke(); } }],
  '🥊': ['#ff4a4a', (x, c, u) => { ell(x, c + u * 0.1, c - u * 0.1, u * 0.62, u * 0.55, 0, W); ell(x, c - u * 0.45, c + u * 0.05, u * 0.25, u * 0.32, 0.3, W); rr(x, c - u * 0.35, c + u * 0.35, u * 0.8, u * 0.45, u * 0.08); x.fillStyle = '#ffd0d0'; x.fill(); }],
  '🩹': ['#ffb08a', (x, c, u) => { x.save(); x.translate(c, c); x.rotate(-0.7); rr(x, -u * 0.95, -u * 0.32, u * 1.9, u * 0.64, u * 0.3); x.fillStyle = W; x.fill(); x.fillStyle = '#ffd8c0'; x.fillRect(-u * 0.32, -u * 0.32, u * 0.64, u * 0.64); x.restore(); }],
  '🧘': ['#a98aff', (x, c, u) => { circ(x, c, c - u * 0.55, u * 0.22, W); x.beginPath(); x.moveTo(c - u * 0.3, c - u * 0.25); x.lineTo(c + u * 0.3, c - u * 0.25); x.lineTo(c + u * 0.2, c + u * 0.25); x.lineTo(c - u * 0.2, c + u * 0.25); x.closePath(); x.fillStyle = W; x.fill(); ell(x, c, c + u * 0.42, u * 0.85, u * 0.2, 0, W); x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = u * 0.06; x.beginPath(); x.arc(c, c - u * 0.1, u * 0.95, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); }],
  '🐾': ['#7dff9a', (x, c, u) => { ell(x, c, c + u * 0.25, u * 0.4, u * 0.34, 0, W); for (const [dx, dy] of [[-0.5, -0.2], [-0.18, -0.55], [0.18, -0.55], [0.5, -0.2]]) ell(x, c + dx * u, c + dy * u, u * 0.15, u * 0.2, 0, W); }],
  '💨': ['#bfe8ff', (x, c, u) => { x.strokeStyle = W; x.lineCap = 'round'; x.lineWidth = u * 0.15; for (const [y, l] of [[-0.45, 1.3], [0, 1.6], [0.45, 1.1]]) { x.beginPath(); x.moveTo(c - u * 0.8, c + y * u); x.lineTo(c - u * 0.8 + l * u, c + y * u); x.stroke(); } x.beginPath(); x.arc(c + u * 0.5, c - u * 0.2, u * 0.25, Math.PI * 0.5, Math.PI * 1.9); x.stroke(); }],
  '🌵': ['#5ac85a', (x, c, u) => { rr(x, c - u * 0.18, c - u * 0.85, u * 0.36, u * 1.7, u * 0.18); x.fillStyle = W; x.fill(); rr(x, c - u * 0.7, c - u * 0.4, u * 0.28, u * 0.7, u * 0.14); x.fill(); rr(x, c - u * 0.7, c + u * 0.1, u * 0.6, u * 0.24, u * 0.12); x.fill(); rr(x, c + u * 0.42, c - u * 0.6, u * 0.28, u * 0.6, u * 0.14); x.fill(); rr(x, c + u * 0.1, c - u * 0.18, u * 0.6, u * 0.24, u * 0.12); x.fill(); }],
  '🦇': ['#c06aff', (x, c, u) => { x.beginPath(); x.moveTo(c, c - u * 0.15); x.quadraticCurveTo(c - u * 0.5, c - u * 0.7, c - u * 1.0, c - u * 0.35); x.quadraticCurveTo(c - u * 0.75, c + u * 0.05, c - u * 0.55, c + u * 0.3); x.quadraticCurveTo(c - u * 0.3, c + u * 0.05, c, c + u * 0.35); x.quadraticCurveTo(c + u * 0.3, c + u * 0.05, c + u * 0.55, c + u * 0.3); x.quadraticCurveTo(c + u * 0.75, c + u * 0.05, c + u * 1.0, c - u * 0.35); x.quadraticCurveTo(c + u * 0.5, c - u * 0.7, c, c - u * 0.15); x.fillStyle = W; x.fill(); circ(x, c - u * 0.1, c - u * 0.02, u * 0.05, '#c03050'); circ(x, c + u * 0.1, c - u * 0.02, u * 0.05, '#c03050'); }],
  '💥': ['#ffb04a', (x, c, u) => { const p: number[] = []; for (let i = 0; i < 16; i++) { const r = (i % 2 ? 0.45 : 0.95) * u, a = (i / 16) * TAU; p.push(c + Math.cos(a) * r, c + Math.sin(a) * r); } poly(x, p, W); circ(x, c, c, u * 0.35, '#ffe066'); }],
  '📚': ['#6aa3ff', (x, c, u) => { for (const [y, col] of [[0.35, '#fff'], [-0.05, '#ffe0a0'], [-0.45, '#fff']] as [number, string][]) { rr(x, c - u * 0.8, c + y * u - u * 0.17, u * 1.6, u * 0.34, u * 0.06); x.fillStyle = col; x.fill(); } }],
  '🦷': ['#fff2d0', (x, c, u) => { x.beginPath(); x.moveTo(c - u * 0.6, c - u * 0.4); x.quadraticCurveTo(c - u * 0.6, c - u * 0.85, c - u * 0.2, c - u * 0.75); x.quadraticCurveTo(c, c - u * 0.65, c + u * 0.2, c - u * 0.75); x.quadraticCurveTo(c + u * 0.6, c - u * 0.85, c + u * 0.6, c - u * 0.4); x.quadraticCurveTo(c + u * 0.55, c + u * 0.2, c + u * 0.35, c + u * 0.85); x.lineTo(c + u * 0.1, c + u * 0.2); x.lineTo(c - u * 0.1, c + u * 0.2); x.lineTo(c - u * 0.35, c + u * 0.85); x.quadraticCurveTo(c - u * 0.55, c + u * 0.2, c - u * 0.6, c - u * 0.4); x.fillStyle = W; x.fill(); }],
  '🐢': ['#5ac88a', (x, c, u) => { for (const [dx, dy] of [[-0.6, -0.45], [0.6, -0.45], [-0.6, 0.45], [0.6, 0.45]]) ell(x, c + dx * u, c + dy * u, u * 0.2, u * 0.15, 0, '#d0ffd8'); circ(x, c, c - u * 0.85, u * 0.2, '#d0ffd8'); ell(x, c, c, u * 0.7, u * 0.6, 0, W); x.strokeStyle = '#5ac88a'; x.lineWidth = u * 0.08; const h: number[] = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; h.push(c + Math.cos(a) * u * 0.32, c + Math.sin(a) * u * 0.28); } x.beginPath(); x.moveTo(h[0], h[1]); for (let i = 2; i < 12; i += 2) x.lineTo(h[i], h[i + 1]); x.closePath(); x.stroke(); }],
  '❄️': ['#9ae0ff', (x, c, u) => { x.strokeStyle = W; x.lineWidth = u * 0.13; x.lineCap = 'round'; for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; x.beginPath(); x.moveTo(c - Math.cos(a) * u * 0.85, c - Math.sin(a) * u * 0.85); x.lineTo(c + Math.cos(a) * u * 0.85, c + Math.sin(a) * u * 0.85); x.stroke(); } for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, px = c + Math.cos(a) * u * 0.55, py = c + Math.sin(a) * u * 0.55; for (const d of [-0.6, 0.6]) { x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a + d) * u * 0.25, py + Math.sin(a + d) * u * 0.25); x.stroke(); } } }],
  '📢': ['#ffd23c', (x, c, u) => { poly(x, [c - u * 0.75, c - u * 0.2, c + u * 0.45, c - u * 0.75, c + u * 0.45, c + u * 0.75, c - u * 0.75, c + u * 0.2], W); rr(x, c - u * 0.9, c - u * 0.25, u * 0.3, u * 0.5, u * 0.08); x.fill(); x.fillStyle = W; x.fillRect(c - u * 0.55, c + u * 0.15, u * 0.2, u * 0.55); x.strokeStyle = W; x.lineWidth = u * 0.1; x.lineCap = 'round'; for (const a of [-0.5, 0, 0.5]) { x.beginPath(); x.moveTo(c + u * 0.65, c + Math.sin(a) * u * 0.4); x.lineTo(c + u * 0.95, c + Math.sin(a) * u * 0.7); x.stroke(); } }],
};
function heart(x: C, cx: number, cy: number, u: number, col: string) {
  x.beginPath(); x.moveTo(cx, cy + u * 0.75);
  x.bezierCurveTo(cx - u * 1.1, cy, cx - u * 0.7, cy - u * 0.95, cx, cy - u * 0.4);
  x.bezierCurveTo(cx + u * 0.7, cy - u * 0.95, cx + u * 1.1, cy, cx, cy + u * 0.75);
  x.fillStyle = col; x.fill();
}

const badgeCache = new Map<string, HTMLCanvasElement>();
/** Square badge (rounded tile, tinted ring, glyph) for cards and the HUD. `ic` = old emoji key. */
export function badge(ic: string, px: number): HTMLCanvasElement {
  const k = ic + px;
  let cv = badgeCache.get(k);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const x = cv.getContext('2d')!;
  const [tint, g] = GLYPHS[ic] ?? ['#888', (xx: C, c: number, u: number) => { xx.font = `${u * 1.6}px sans-serif`; xx.textAlign = 'center'; xx.textBaseline = 'middle'; xx.fillText(ic, c, c); }];
  const c = px / 2, m = px * 0.06;
  rr(x, m, m, px - m * 2, px - m * 2, px * 0.22);
  const bg = x.createLinearGradient(0, 0, 0, px); bg.addColorStop(0, '#3a1e3e'); bg.addColorStop(1, '#170a18');
  x.fillStyle = bg; x.fill();
  x.lineWidth = px * 0.06; x.strokeStyle = tint; x.stroke();
  x.save(); x.globalAlpha = 0.22; circ(x, c, c, px * 0.34, tint); x.restore();
  g(x, c, px * 0.3);
  badgeCache.set(k, cv);
  return cv;
}
/** Two badges side by side with a plus (weapon fusion). */
export function fusionBadge(a: string, b: string, px: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = px * 2; cv.height = px;
  const x = cv.getContext('2d')!;
  x.drawImage(badge(a, px), 0, 0); x.drawImage(badge(b, px), px, 0);
  circ(x, px, px / 2, px * 0.16, '#ffd24a');
  x.fillStyle = '#2a1020'; x.fillRect(px - px * 0.1, px / 2 - px * 0.025, px * 0.2, px * 0.05); x.fillRect(px - px * 0.025, px / 2 - px * 0.1, px * 0.05, px * 0.2);
  return cv;
}
