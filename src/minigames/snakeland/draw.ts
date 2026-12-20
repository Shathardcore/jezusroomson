/** «Змеиный край» renderer: chunked tile canvases, 2.5D rocks/trees, y-sorted creatures, minimap with fog. */
import { BI, type Biome } from './defs';
import { N, type Boss, type Ent, type SnakeLand } from './sim';

const CS = 16, TP = 24;
const hexN = (h: string) => parseInt(h.slice(1), 16);
function mixc(a: string, b: string, k: number) { const n = hexN(a), m = hexN(b), c = (sh: number) => Math.round(((n >> sh) & 255) * (1 - k) + ((m >> sh) & 255) * k); return '#' + ((1 << 24) + (c(16) << 16) + (c(8) << 8) + c(0)).toString(16).slice(1); }
function shade(hex: string, k: number) { const n = hexN(hex), f = (v: number) => Math.max(0, Math.min(255, (v * k) | 0)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
const GND = new Map<Biome, { b: string; a: string; t: string }>();
function gnd(B: Biome) { let g = GND.get(B); if (!g) { const dk = B.lava ? '#16141a' : B.ice ? '#5a6a80' : '#1c2430', b = mixc(B.base, dk, B.ice ? 0.32 : B.lava ? 0.45 : 0.3); g = { b, a: mixc(b, B.alt, 0.3), t: mixc(b, B.tall, 0.35) }; GND.set(B, g); } return g; }
const rngOf = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export interface View { X: CanvasRenderingContext2D; w: number; h: number; DPR: number; S: number; mouse: { x: number; y: number; on: boolean }; label: (k: 'nest' | 'boss' | 'portal') => string; useKey: string }

export class LandDraw {
  cam = { x: N / 2, y: N / 2 };
  private chunks = new Map<string, HTMLCanvasElement>();
  private mapV = -1; private fogV = -1; private lvl = -1;
  private mini = document.createElement('canvas'); private fogC = document.createElement('canvas');
  constructor(readonly mm: HTMLCanvasElement) { this.mini.width = this.mini.height = N; this.fogC.width = this.fogC.height = N; mm.width = mm.height = N; }

  private chunk(s: SnakeLand, cx: number, cy: number) {
    const key = cx + ',' + cy;
    let c = this.chunks.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = c.height = CS * TP;
    const x = c.getContext('2d')!, B = s.bi, r = rngOf(cx * 131 + cy * 71 + s.lv * 7), T = s.T, g = gnd(B);
    for (let j = 0; j < CS; j++) for (let i = 0; i < CS; i++) {
      const tx = cx * CS + i, ty = cy * CS + j;
      if (tx >= N || ty >= N) continue;
      const t = T[ty * N + tx], px = i * TP, py = j * TP;
      let col = t === 2 ? g.a : t === 1 ? g.t : t === 6 ? shade(g.b, 1.1) : g.b;
      if (t === 3) col = B.lava ? B.liq : shade(B.liq, 0.8);
      if (t === 4 || t === 5) col = shade(g.b, 0.9);
      x.fillStyle = col; x.fillRect(px, py, TP, TP);
      if (t === 3) {
        x.fillStyle = B.lava ? 'rgba(255,220,80,.35)' : 'rgba(255,255,255,.12)';
        for (let k = 0; k < 2; k++) x.fillRect(px + r() * 18, py + r() * 20, 6 + r() * 8, 2);
        const edge = B.lava ? 'rgba(40,10,0,.45)' : 'rgba(255,255,255,.22)';
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          if (s.tile(tx + dx, ty + dy) === 3) continue;
          if (dy === -1) { x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(px, py, TP, 7); }
          x.fillStyle = edge;
          if (dy === 1) x.fillRect(px, py + TP - 3, TP, 3);
          if (dx === -1) x.fillRect(px, py, 3, TP);
          if (dx === 1) x.fillRect(px + TP - 3, py, 3, TP);
        }
      } else {
        x.fillStyle = 'rgba(0,0,0,.07)'; for (let k = 0; k < 3; k++) x.fillRect(px + r() * 22, py + r() * 22, 2, 2);
        x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(px + r() * 22, py + r() * 22, 2, 2);
      }
      if (t === 1) { x.strokeStyle = shade(g.t, 0.8); x.lineWidth = 2; for (let k = 0; k < 4; k++) { const gx = px + 3 + r() * 18, gy = py + 8 + r() * 14; x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx - 2 + r() * 4, gy - 7); x.stroke(); } }
      if (t === 4 || t === 5) { x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(px - 2, py + 4, TP + 4, TP); }
    }
    this.chunks.set(key, c);
    return c;
  }

  render(s: SnakeLand, v: View) {
    const { X, w, h, S, DPR } = v, P = s.p, cam = this.cam;
    if (this.lvl !== s.lv) { this.lvl = s.lv; this.chunks.clear(); this.mapV = -1; cam.x = P.x; cam.y = P.y; }
    X.setTransform(1, 0, 0, 1, 0, 0); X.fillStyle = '#0d0b14'; X.fillRect(0, 0, w, h);
    const lk = v.mouse.on ? 1.2 : 0.6, lx = P.x + Math.cos(P.aim) * lk, ly = P.y + Math.sin(P.aim) * lk;
    if (Math.hypot(lx - cam.x, ly - cam.y) > 8) { cam.x = lx; cam.y = ly; }
    cam.x += (lx - cam.x) * 0.12; cam.y += (ly - cam.y) * 0.12;
    const sh = s.shake > 0 ? s.shake * S * 0.4 : 0;
    X.setTransform(1, 0, 0, 1, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    const W2S = (x: number, y: number): [number, number] => [(x - cam.x) * S + w / 2, (y - cam.y) * S + h / 2];
    const x0 = cam.x - w / 2 / S, y0 = cam.y - h / 2 / S, x1 = cam.x + w / 2 / S, y1 = cam.y + h / 2 / S;
    const vis = (x: number, y: number, m = 1) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
    X.imageSmoothingEnabled = false;
    for (let cy = Math.max(0, Math.floor(y0 / CS)); cy <= Math.min(N / CS - 1, Math.floor(y1 / CS)); cy++)
      for (let cx = Math.max(0, Math.floor(x0 / CS)); cx <= Math.min(N / CS - 1, Math.floor(x1 / CS)); cx++) { const p = W2S(cx * CS, cy * CS); X.drawImage(this.chunk(s, cx, cy), p[0], p[1], CS * S + 1, CS * S + 1); }
    X.imageSmoothingEnabled = true;
    this.blocks(s, X, S, W2S, x0, y0, x1, y1);
    // flowers
    for (const d of s.decor) { if (!vis(d.x, d.y)) continue; const p = W2S(d.x, d.y); X.fillStyle = d.k ? 'rgba(255,240,120,.9)' : 'rgba(255,140,190,.9)'; for (let i = 0; i < 3; i++) { X.beginPath(); X.arc(p[0] + (i - 1) * S * 0.18, p[1] + Math.sin(i * 2 + d.s * 9) * S * 0.12, S * 0.06, 0, 6.3); X.fill(); } }
    // telegraphs
    for (const g of s.TG) {
      const p = W2S(g.x, g.y), k = g.t / g.l;
      X.save();
      if (g.k === 'slime') { X.fillStyle = `rgba(160,220,90,${0.35 * (1 - k)})`; X.beginPath(); X.arc(p[0], p[1], g.r * S, 0, 6.3); X.fill(); }
      else if (g.k === 'line') { X.translate(p[0], p[1]); X.rotate(g.a!); X.fillStyle = g.c ? `rgba(255,90,150,${0.2 + 0.35 * k})` : `rgba(255,60,60,${0.15 + 0.35 * k})`; X.fillRect(0, (-g.w! * S) / 2, g.len! * S, g.w! * S); X.fillStyle = 'rgba(255,255,255,.5)'; X.fillRect(0, -1, g.len! * S * k, 2); }
      else if (g.k === 'circ') { X.strokeStyle = 'rgba(255,60,60,.8)'; X.lineWidth = 2 * DPR; X.fillStyle = `rgba(255,60,60,${0.12 + 0.25 * k})`; X.beginPath(); X.arc(p[0], p[1], g.r * S, 0, 6.3); X.fill(); X.stroke(); X.beginPath(); X.arc(p[0], p[1], g.r * S * k, 0, 6.3); X.stroke(); }
      else if (g.k === 'wave') { X.strokeStyle = `rgba(255,200,120,${1 - k})`; X.lineWidth = 0.35 * S; X.beginPath(); X.arc(p[0], p[1], Math.max(1, g.r * S), 0, 6.3); X.stroke(); }
      X.restore();
    }
    // items
    for (const it of s.items) {
      if (!vis(it.x, it.y)) continue;
      const p = W2S(it.x, it.y);
      if (it.k === 'apple') { X.fillStyle = '#fff'; X.beginPath(); X.arc(p[0], p[1], S * 0.2 + 2 * DPR, 0, 6.3); X.fill(); X.fillStyle = '#e43a3a'; X.beginPath(); X.arc(p[0], p[1], S * 0.2, 0, 6.3); X.fill(); X.fillStyle = '#4ac04a'; X.fillRect(p[0], p[1] - S * 0.3, S * 0.12, S * 0.08); }
      else if (it.k === 'chest') {
        X.fillStyle = 'rgba(0,0,0,.3)'; X.fillRect(p[0] - S * 0.36, p[1] + S * 0.18, S * 0.72, S * 0.12);
        X.fillStyle = it.open ? '#5a3e22' : it.gold ? '#e8b030' : '#9a6a3a'; X.fillRect(p[0] - S * 0.34, p[1] - S * 0.22, S * 0.68, S * 0.44);
        X.fillStyle = it.gold ? '#fff3b0' : '#e8c24a'; X.fillRect(p[0] - S * 0.06, p[1] - S * 0.06, S * 0.12, S * 0.14);
        if (!it.open) { X.fillStyle = 'rgba(255,255,255,.25)'; X.fillRect(p[0] - S * 0.34, p[1] - S * 0.22, S * 0.68, S * 0.08); }
      } else {
        X.fillStyle = '#6a6f80'; X.fillRect(p[0] - S * 0.2, p[1] - S * 0.7, S * 0.4, S * 0.9);
        X.fillStyle = it.open ? '#444' : `hsl(${(s.t * 60) % 360},80%,70%)`; X.beginPath(); X.arc(p[0], p[1] - S * 0.45, S * 0.12, 0, 6.3); X.fill();
      }
      if (s.near === it) { X.fillStyle = '#fff'; X.font = `bold ${13 * DPR}px system-ui`; X.textAlign = 'center'; X.fillText(v.useKey, p[0], p[1] - S * 0.85); }
    }
    // nests
    for (const n of s.nests) {
      const p = W2S(n.x, n.y);
      if (n.dead) { X.fillStyle = 'rgba(40,30,20,.6)'; X.beginPath(); X.ellipse(p[0], p[1], S, S * 0.6, 0, 0, 6.3); X.fill(); continue; }
      X.strokeStyle = `rgba(255,208,74,${0.6 + 0.3 * Math.sin(s.t * 4)})`; X.lineWidth = 3 * DPR; X.beginPath(); X.ellipse(p[0], p[1], S * 1.3, S * 0.92, 0, 0, 6.3); X.stroke();
      X.fillStyle = n.fl > 0 ? '#fff' : '#6a4a2a'; X.beginPath(); X.ellipse(p[0], p[1], S * 1.1, S * 0.75, 0, 0, 6.3); X.fill();
      X.fillStyle = '#3a2618'; for (let i = 0; i < 3; i++) { X.beginPath(); X.arc(p[0] + (i - 1) * S * 0.4, p[1] - S * 0.1 + Math.sin(i) * S * 0.15, S * 0.14, 0, 6.3); X.fill(); }
      X.fillStyle = 'rgba(0,0,0,.5)'; X.fillRect(p[0] - S * 0.7, p[1] - S * 1.05, S * 1.4, S * 0.12);
      X.fillStyle = '#ff6a4a'; X.fillRect(p[0] - S * 0.7, p[1] - S * 1.05, (S * 1.4 * n.hp) / n.mhp, S * 0.12);
    }
    if (s.portal) { const pp = W2S(s.portal.x, s.portal.y); for (let r = 0; r < 5; r++) { X.strokeStyle = `hsla(${(s.t * 120 + r * 40) % 360},90%,65%,${0.8 - r * 0.12})`; X.lineWidth = 3 * DPR; X.beginPath(); X.arc(pp[0], pp[1], S * (0.3 + r * 0.18 + 0.06 * Math.sin(s.t * 4 + r)), 0, 6.3); X.stroke(); } }
    // pickups
    for (const p of s.PU) {
      const q = W2S(p.x, p.y + Math.sin(s.t * 5 + p.x) * 0.06);
      if (p.k === 'coin') { X.fillStyle = '#6ee7c0'; X.beginPath(); X.moveTo(q[0], q[1] - S * 0.16); X.lineTo(q[0] + S * 0.11, q[1]); X.lineTo(q[0], q[1] + S * 0.16); X.lineTo(q[0] - S * 0.11, q[1]); X.fill(); }
      else { X.fillStyle = '#e43a3a'; X.beginPath(); X.arc(q[0], q[1], S * 0.16, 0, 6.3); X.fill(); }
    }
    // creatures, y-sorted
    const L: (Ent | Boss | { me: true; y: number })[] = s.E.filter((e) => vis(e.x, e.y, 2));
    if (s.boss) L.push(s.boss);
    L.push({ me: true, y: P.y });
    L.sort((a, b) => a.y - b.y);
    for (const e of L) { if ('me' in e) this.snake(s, v, W2S); else if ('boss' in e && e.boss) this.boss(s, X, S, DPR, W2S, e); else this.enemy(X, S, DPR, W2S, e as Ent); }
    if (P.w.id === 'thorn') for (const p of P.w.pts) { const q = W2S(p.x, p.y); X.fillStyle = '#9ad05a'; X.save(); X.translate(q[0], q[1]); X.rotate(s.t * 8); X.beginPath(); for (let i = 0; i < 4; i++) { X.lineTo(Math.cos(i * 1.57) * S * 0.22, Math.sin(i * 1.57) * S * 0.22); X.lineTo(Math.cos(i * 1.57 + 0.78) * S * 0.08, Math.sin(i * 1.57 + 0.78) * S * 0.08); } X.fill(); X.restore(); }
    // shots
    for (const b of s.B) {
      const q = W2S(b.x, b.y - (b.z ?? 0));
      X.fillStyle = b.c;
      if (b.boom) { X.save(); X.translate(q[0], q[1]); X.rotate(b.t * 18); X.beginPath(); X.moveTo(-S * 0.3, 0); X.quadraticCurveTo(0, -S * 0.25, S * 0.3, 0); X.quadraticCurveTo(0, -S * 0.08, -S * 0.3, 0); X.fill(); X.restore(); continue; }
      if (b.egg) { const sh2 = W2S(b.x, b.y); X.fillStyle = 'rgba(0,0,0,.25)'; X.beginPath(); X.ellipse(sh2[0], sh2[1], S * 0.18, S * 0.08, 0, 0, 6.3); X.fill(); X.fillStyle = b.c; }
      X.beginPath(); X.arc(q[0], q[1], b.r * S, 0, 6.3); X.fill();
      X.fillStyle = 'rgba(255,255,255,.6)'; X.beginPath(); X.arc(q[0] - b.r * S * 0.3, q[1] - b.r * S * 0.3, b.r * S * 0.4, 0, 6.3); X.fill();
    }
    for (const b of s.EB) { const q = W2S(b.x, b.y); X.fillStyle = 'rgba(255,40,60,.35)'; X.beginPath(); X.arc(q[0], q[1], b.r * S * (1.6 + 0.25 * Math.sin(s.t * 14)), 0, 6.3); X.fill(); X.fillStyle = b.c; X.beginPath(); X.arc(q[0], q[1], b.r * S, 0, 6.3); X.fill(); X.strokeStyle = 'rgba(0,0,0,.5)'; X.lineWidth = 2; X.stroke(); }
    // fx
    X.textAlign = 'center';
    for (const f of s.FX) {
      const k = f.t / f.l;
      if (f.bolt) { X.strokeStyle = `rgba(170,220,255,${1 - k})`; X.lineWidth = 3 * DPR; X.beginPath(); f.bolt.forEach((p, i) => { const q = W2S(p.x + (i ? (Math.random() - 0.5) * 0.2 : 0), p.y + (i ? (Math.random() - 0.5) * 0.2 : 0)); if (i) X.lineTo(q[0], q[1]); else X.moveTo(q[0], q[1]); }); X.stroke(); continue; }
      const q = W2S(f.x, f.y);
      if (f.ring) { X.strokeStyle = `rgba(255,220,150,${1 - k})`; X.lineWidth = 4 * DPR; X.beginPath(); X.arc(q[0], q[1], f.ring * S * (0.4 + k * 0.6), 0, 6.3); X.stroke(); continue; }
      X.globalAlpha = 1 - k;
      if (f.txt) { X.fillStyle = f.c!; X.font = `bold ${14 * DPR}px system-ui`; X.strokeStyle = 'rgba(0,0,0,.7)'; X.lineWidth = 3; X.strokeText(f.txt, q[0], q[1]); X.fillText(f.txt, q[0], q[1]); }
      else { X.fillStyle = f.c!; X.beginPath(); X.arc(q[0], q[1], f.s! * S, 0, 6.3); X.fill(); }
      X.globalAlpha = 1;
    }
    // vignette, night, lava glow, hurt flash
    X.setTransform(1, 0, 0, 1, 0, 0);
    const gr = X.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, s.lv >= BI.length ? 'rgba(5,0,20,.75)' : 'rgba(0,0,0,.4)');
    X.fillStyle = gr; X.fillRect(0, 0, w, h);
    if (s.bi.lava) { X.fillStyle = `rgba(255,80,20,${0.025 + 0.02 * Math.sin(s.t * 2)})`; X.fillRect(0, 0, w, h); }
    if (P.inv > 0 && !s.over) { X.fillStyle = `rgba(255,0,40,${P.inv * 0.18})`; X.fillRect(0, 0, w, h); }
    // goal arrows (next to the head + at the screen edge)
    const tg = s.target();
    if (tg) {
      const dT = Math.hypot(tg.x - P.x, tg.y - P.y), a = Math.atan2(tg.y - P.y, tg.x - P.x), col = tg.kind === 'boss' ? '#ff5a6a' : tg.kind === 'portal' ? '#7ab8ff' : '#ffd04a', pul = 1 + 0.15 * Math.sin(s.t * 6);
      const hp = W2S(P.x, P.y);
      X.save(); X.translate(hp[0] + Math.cos(a) * S * 1.6, hp[1] + Math.sin(a) * S * 1.6); X.rotate(a); X.globalAlpha = 0.85; X.fillStyle = col;
      X.beginPath(); X.moveTo(S * 0.5 * pul, 0); X.lineTo(-S * 0.2, -S * 0.3); X.lineTo(-S * 0.05, 0); X.lineTo(-S * 0.2, S * 0.3); X.fill(); X.restore(); X.globalAlpha = 1;
      if (dT > 7) {
        const R = Math.min(w, h) * 0.42;
        const ex = Math.max(60 * DPR, Math.min(w - 60 * DPR, w / 2 + Math.cos(a) * R * (w > h ? 1.5 : 1))), ey = Math.max(60 * DPR, Math.min(h - 60 * DPR, h / 2 + Math.sin(a) * R));
        X.save(); X.translate(ex, ey);
        X.save(); X.rotate(a); X.scale(pul, pul); X.shadowColor = col; X.shadowBlur = 18 * DPR; X.fillStyle = col;
        X.beginPath(); X.moveTo(30 * DPR, 0); X.lineTo(-14 * DPR, -20 * DPR); X.lineTo(-5 * DPR, 0); X.lineTo(-14 * DPR, 20 * DPR); X.fill(); X.restore();
        const lab = `${v.label(tg.kind)} · ${Math.round(dT)} м`;
        X.fillStyle = '#fff'; X.font = `bold ${13 * DPR}px system-ui`; X.textAlign = 'center'; X.strokeStyle = 'rgba(0,0,0,.8)'; X.lineWidth = 4 * DPR;
        X.strokeText(lab, 0, -34 * DPR); X.fillText(lab, 0, -34 * DPR); X.restore();
      }
    }
    if (v.mouse.on) { X.strokeStyle = 'rgba(255,255,255,.8)'; X.lineWidth = 2 * DPR; X.beginPath(); X.arc(v.mouse.x * DPR, v.mouse.y * DPR, 8 * DPR, 0, 6.3); X.stroke(); }
    this.minimap(s);
  }

  private blocks(s: SnakeLand, X: CanvasRenderingContext2D, S: number, W2S: (x: number, y: number) => [number, number], x0: number, y0: number, x1: number, y1: number) {
    const B = s.bi, T = s.T, H = S * 0.5;
    const top = shade(B.sol, 1.25), side = shade(B.sol, 0.62), edge = 'rgba(255,255,255,.28)';
    const ty0 = Math.max(0, Math.floor(y0) - 1), ty1 = Math.min(N - 1, Math.ceil(y1) + 1), tx0 = Math.max(0, Math.floor(x0) - 1), tx1 = Math.min(N - 1, Math.ceil(x1) + 1);
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const t = T[y * N + x];
      if (t !== 4 && t !== 5) continue;
      const p = W2S(x, y), X0 = Math.round(p[0]), Y0 = Math.round(p[1]), w = Math.round(p[0] + S) - X0;
      if (t === 4) {
        const dn = s.tile(x, y + 1) === 4, up = s.tile(x, y - 1) === 4, lf = s.tile(x - 1, y) === 4, rt = s.tile(x + 1, y) === 4;
        if (!dn) { X.fillStyle = side; X.fillRect(X0, Y0 + S - H, w, H + 1); X.fillStyle = 'rgba(0,0,0,.18)'; X.fillRect(X0, Y0 + S - H * 0.35, w, H * 0.35 + 1); }
        X.fillStyle = top; X.fillRect(X0, Y0 - H, w, S + 1);
        X.fillStyle = edge; if (!up) X.fillRect(X0, Y0 - H, w, Math.max(2, S * 0.08)); if (!lf) X.fillRect(X0, Y0 - H, Math.max(2, S * 0.06), S);
        X.fillStyle = 'rgba(0,0,0,.22)'; if (!rt) X.fillRect(X0 + w - Math.max(2, S * 0.06), Y0 - H, Math.max(2, S * 0.06), S);
        if ((x * 7 + y * 13) % 5 === 0) { X.fillStyle = 'rgba(0,0,0,.12)'; X.fillRect(X0 + w * 0.25, Y0 - H + S * 0.3, w * 0.3, S * 0.08); }
      } else {
        const cx = X0 + w / 2, by = Y0 + S * 0.8;
        if (B.cactus) {
          X.fillStyle = shade(B.tree, 0.7); X.fillRect(cx - S * 0.13, by - S * 1.15, S * 0.26, S * 1.15);
          X.fillStyle = B.tree; X.fillRect(cx - S * 0.13, by - S * 1.15, S * 0.17, S * 1.15); X.fillRect(cx - S * 0.42, by - S * 0.75, S * 0.3, S * 0.12); X.fillRect(cx - S * 0.42, by - S, S * 0.12, S * 0.36); X.fillRect(cx + S * 0.13, by - S * 0.6, S * 0.3, S * 0.12); X.fillRect(cx + S * 0.31, by - S * 0.9, S * 0.12, S * 0.4);
        } else {
          X.fillStyle = B.trunk; X.fillRect(cx - S * 0.09, by - S * 0.6, S * 0.18, S * 0.6);
          const cr = S * 0.48, cy = by - S * 0.95;
          X.fillStyle = shade(B.tree, 0.65); X.beginPath(); X.arc(cx, cy + S * 0.08, cr, 0, 6.3); X.fill();
          X.fillStyle = B.tree; X.beginPath(); X.arc(cx, cy, cr * 0.95, 0, 6.3); X.fill();
          X.fillStyle = shade(B.tree, 1.35); X.beginPath(); X.arc(cx - cr * 0.3, cy - cr * 0.3, cr * 0.45, 0, 6.3); X.fill();
          if (B.ice) { X.fillStyle = 'rgba(255,255,255,.8)'; X.beginPath(); X.arc(cx, cy - cr * 0.2, cr * 0.75, 3.4, 6.0); X.fill(); }
        }
      }
    }
  }

  private snake(s: SnakeLand, v: View, W2S: (x: number, y: number) => [number, number]) {
    const { X, S, DPR } = v, P = s.p, segs = s.bodySegs(), c = P.c.col, n = segs.length;
    if (P.inv > 0 && Math.floor(P.inv * 20) % 2 && !s.over) X.globalAlpha = 0.5;
    X.fillStyle = 'rgba(0,0,0,.25)';
    for (let i = n - 1; i >= 0; i--) { const q = W2S(segs[i].x, segs[i].y); X.beginPath(); X.ellipse(q[0] + S * 0.05, q[1] + S * 0.12, S * 0.26 * (1 - (i / n) * 0.45), S * 0.14, 0, 0, 6.3); X.fill(); }
    for (let i = n - 1; i >= 0; i--) {
      const sg = segs[i], q = W2S(sg.x, sg.y - (sg.z || 0)), rr = S * 0.3 * (1 - (i / n) * 0.5);
      X.fillStyle = 'rgba(10,10,20,.85)'; X.beginPath(); X.arc(q[0], q[1], rr + 1.8 * DPR, 0, 6.3); X.fill();
      X.fillStyle = i % 3 === 1 ? c[1] : c[0]; X.beginPath(); X.arc(q[0], q[1], rr, 0, 6.3); X.fill();
      X.fillStyle = 'rgba(255,255,255,.18)'; X.beginPath(); X.arc(q[0] - rr * 0.3, q[1] - rr * 0.35, rr * 0.4, 0, 6.3); X.fill();
    }
    if (P.c.id === 'neo') { X.globalCompositeOperation = 'lighter'; X.fillStyle = 'rgba(110,231,192,.12)'; const hq = W2S(P.x, P.y); X.beginPath(); X.arc(hq[0], hq[1], S * 1.4, 0, 6.3); X.fill(); X.globalCompositeOperation = 'source-over'; }
    const hq0 = W2S(P.x, P.y);
    X.strokeStyle = 'rgba(255,255,255,.75)'; X.lineWidth = 2 * DPR; X.beginPath(); X.ellipse(hq0[0], hq0[1] + S * 0.12, S * 0.5, S * 0.24, 0, 0, 6.3); X.stroke();
    const hq = W2S(P.x, P.y - P.jz);
    X.save(); X.translate(hq[0], hq[1]); X.rotate(P.a);
    if (P.hood >= 0) { X.fillStyle = P.hood === 0 ? c[0] : 'rgba(80,80,80,.7)'; X.beginPath(); X.ellipse(-S * 0.05, 0, S * 0.25, S * 0.48, 0, 0, 6.3); X.fill(); }
    X.fillStyle = 'rgba(10,10,20,.9)'; X.beginPath(); X.ellipse(S * 0.08, 0, S * 0.38 + 2 * DPR, S * 0.3 + 2 * DPR, 0, 0, 6.3); X.fill();
    X.fillStyle = c[0]; X.beginPath(); X.ellipse(S * 0.08, 0, S * 0.38, S * 0.3, 0, 0, 6.3); X.fill();
    X.fillStyle = '#fff'; X.beginPath(); X.arc(S * 0.2, -S * 0.14, S * 0.09, 0, 6.3); X.arc(S * 0.2, S * 0.14, S * 0.09, 0, 6.3); X.fill();
    X.fillStyle = '#111'; X.beginPath(); X.arc(S * 0.24, -S * 0.14, S * 0.05, 0, 6.3); X.arc(S * 0.24, S * 0.14, S * 0.05, 0, 6.3); X.fill();
    if (Math.sin(s.t * 7) > 0.6) { X.strokeStyle = '#ff3a5a'; X.lineWidth = 2 * DPR; X.beginPath(); X.moveTo(S * 0.44, 0); X.lineTo(S * 0.66, 0); X.lineTo(S * 0.74, -S * 0.06); X.moveTo(S * 0.66, 0); X.lineTo(S * 0.74, S * 0.06); X.stroke(); }
    X.restore(); X.globalAlpha = 1;
  }

  private enemy(X: CanvasRenderingContext2D, S: number, DPR: number, W2S: (x: number, y: number) => [number, number], e: Ent) {
    const q = W2S(e.x, e.y), r = e.r * S, fl = e.fl > 0;
    X.fillStyle = 'rgba(0,0,0,.25)'; X.beginPath(); X.ellipse(q[0], q[1] + r * 0.6, r * 0.9, r * 0.35, 0, 0, 6.3); X.fill();
    X.strokeStyle = 'rgba(255,60,70,.85)'; X.lineWidth = 2 * DPR; X.beginPath(); X.ellipse(q[0], q[1] + r * 0.6, r * 1.05, r * 0.42, 0, 0, 6.3); X.stroke();
    let hy = e.fly ? q[1] - S * (0.9 + 0.1 * Math.sin(e.t * 6)) : q[1];
    if (e.k === 'frog' && (e.hop ?? 0) > 0) hy -= S * 0.25;
    X.save(); X.translate(q[0], hy); X.rotate(e.k === 'hedge' && e.st === 'roll' ? e.t * 20 : e.a || 0);
    const col = fl ? '#fff' : e.col;
    X.fillStyle = col;
    switch (e.k) {
      case 'mouse': X.beginPath(); X.ellipse(0, 0, r * 1.1, r * 0.7, 0, 0, 6.3); X.fill(); X.fillStyle = fl ? '#fff' : '#e8a0a8'; X.beginPath(); X.arc(r * 0.6, -r * 0.55, r * 0.3, 0, 6.3); X.arc(r * 0.6, r * 0.55, r * 0.3, 0, 6.3); X.fill(); X.strokeStyle = col; X.lineWidth = 2; X.beginPath(); X.moveTo(-r, 0); X.quadraticCurveTo(-r * 1.8, r * 0.6, -r * 2.2, 0); X.stroke(); break;
      case 'beetle': X.beginPath(); X.ellipse(0, 0, r, r * 0.8, 0, 0, 6.3); X.fill(); X.strokeStyle = 'rgba(255,255,255,.3)'; X.lineWidth = 2; X.beginPath(); X.moveTo(-r, 0); X.lineTo(r * 0.6, 0); X.stroke(); X.fillStyle = '#111'; X.beginPath(); X.arc(r * 0.9, 0, r * 0.35, 0, 6.3); X.fill(); break;
      case 'hedge': X.fillStyle = fl ? '#fff' : '#4a3a2a'; for (let i = 0; i < 12; i++) { X.beginPath(); X.moveTo(Math.cos(i * 0.52) * r * 0.6, Math.sin(i * 0.52) * r * 0.6); X.lineTo(Math.cos(i * 0.52 + 0.26) * r * 1.35, Math.sin(i * 0.52 + 0.26) * r * 1.35); X.lineTo(Math.cos(i * 0.52 + 0.52) * r * 0.6, Math.sin(i * 0.52 + 0.52) * r * 0.6); X.fill(); } X.fillStyle = col; X.beginPath(); X.arc(0, 0, r * 0.85, 0, 6.3); X.fill(); X.fillStyle = '#e8c8a0'; X.beginPath(); X.arc(r * 0.7, 0, r * 0.35, 0, 6.3); X.fill(); break;
      case 'frog': X.beginPath(); X.ellipse(0, 0, r, r * 0.85, 0, 0, 6.3); X.fill(); X.fillStyle = '#fff'; X.beginPath(); X.arc(r * 0.5, -r * 0.5, r * 0.3, 0, 6.3); X.arc(r * 0.5, r * 0.5, r * 0.3, 0, 6.3); X.fill(); X.fillStyle = '#111'; X.beginPath(); X.arc(r * 0.6, -r * 0.5, r * 0.14, 0, 6.3); X.arc(r * 0.6, r * 0.5, r * 0.14, 0, 6.3); X.fill(); if (e.st === 'tongue') { X.strokeStyle = '#ff6a9a'; X.lineWidth = 4 * DPR; X.beginPath(); X.moveTo(r, 0); X.lineTo(5.5 * S * Math.min(1, e.t * 8), 0); X.stroke(); } break;
      case 'hawk': { const fw = Math.sin(e.t * 12) * r * 0.4; X.beginPath(); X.moveTo(r * 1.1, 0); X.lineTo(-r * 0.3, -r * 2.2 - fw); X.lineTo(-r * 0.7, 0); X.lineTo(-r * 0.3, r * 2.2 + fw); X.closePath(); X.fill(); X.fillStyle = '#e8c24a'; X.beginPath(); X.moveTo(r * 1.4, 0); X.lineTo(r * 1.05, -r * 0.15); X.lineTo(r * 1.05, r * 0.15); X.fill(); break; }
      case 'scorp': X.beginPath(); X.ellipse(0, 0, r, r * 0.7, 0, 0, 6.3); X.fill(); X.strokeStyle = col; X.lineWidth = 3 * DPR; X.beginPath(); X.moveTo(-r, 0); X.quadraticCurveTo(-r * 2, -r * 1.2, -r * 0.6, -r * 1.4); X.stroke(); X.beginPath(); X.arc(r * 1.1, -r * 0.5, r * 0.3, 0, 6.3); X.arc(r * 1.1, r * 0.5, r * 0.3, 0, 6.3); X.fill(); break;
      case 'slug': X.beginPath(); X.ellipse(0, 0, r * 1.2, r * 0.7, 0, 0, 6.3); X.fill(); X.strokeStyle = col; X.lineWidth = 2; X.beginPath(); X.moveTo(r, -r * 0.3); X.lineTo(r * 1.5, -r * 0.7); X.moveTo(r, r * 0.3); X.lineTo(r * 1.5, r * 0.7); X.stroke(); break;
      case 'crab': X.beginPath(); X.ellipse(0, 0, r * 0.9, r * 1.1, 0, 0, 6.3); X.fill(); X.beginPath(); X.arc(r * 0.9, -r * 0.9, r * 0.4, 0, 6.3); X.arc(r * 0.9, r * 0.9, r * 0.4, 0, 6.3); X.fill(); X.fillStyle = '#111'; X.beginPath(); X.arc(r * 0.5, -r * 0.25, r * 0.12, 0, 6.3); X.arc(r * 0.5, r * 0.25, r * 0.12, 0, 6.3); X.fill(); break;
      case 'shade': X.globalAlpha = 0.85; X.fillStyle = fl ? '#fff' : '#1a0f26'; X.beginPath(); for (let i = 0; i < 10; i++) { const rr = r * (1 + 0.25 * Math.sin(e.t * 8 + i * 2)); X.lineTo(Math.cos(i * 0.628) * rr, Math.sin(i * 0.628) * rr); } X.fill(); X.globalAlpha = 1; X.fillStyle = '#ff3a6a'; X.beginPath(); X.arc(r * 0.35, -r * 0.3, r * 0.15, 0, 6.3); X.arc(r * 0.35, r * 0.3, r * 0.15, 0, 6.3); X.fill(); break;
      case 'fbug': X.beginPath(); X.arc(0, 0, r, 0, 6.3); X.fill(); X.fillStyle = e.st === 'fuse' && Math.floor(e.t * 14) % 2 ? '#fff' : '#ffd04a'; X.beginPath(); X.arc(-r * 0.2, 0, r * 0.5, 0, 6.3); X.fill(); break;
    }
    X.restore();
    if (e.hp < e.mhp && e.k !== 'mouse') { X.fillStyle = 'rgba(0,0,0,.5)'; X.fillRect(q[0] - r, hy - r - 6 * DPR, r * 2, 3 * DPR); X.fillStyle = '#ff6a4a'; X.fillRect(q[0] - r, hy - r - 6 * DPR, r * 2 * Math.max(0, e.hp / e.mhp), 3 * DPR); }
  }

  private boss(s: SnakeLand, X: CanvasRenderingContext2D, S: number, DPR: number, W2S: (x: number, y: number) => [number, number], b: Boss) {
    const q = W2S(b.x, b.y), r = b.r * S, z = b.z * S;
    X.fillStyle = 'rgba(0,0,0,.3)'; X.beginPath(); X.ellipse(q[0], q[1] + r * 0.5, r * 1.2 * (1 - z / (S * 4)), r * 0.45, 0, 0, 6.3); X.fill();
    X.save(); X.translate(q[0], q[1] - z); X.rotate(b.a || 0); X.shadowColor = 'rgba(0,0,0,.9)'; X.shadowBlur = 8 * DPR;
    const col = b.fl > 0 ? '#fff' : b.c;
    X.fillStyle = col; X.beginPath(); X.ellipse(-r * 0.4, 0, r * 1.2, r * 0.75, 0, 0, 6.3); X.fill();
    X.fillStyle = b.c2; for (let i = 0; i < 4; i++) { X.beginPath(); X.arc(-r * 1.2 + i * r * 0.5, 0, r * 0.16, 0, 6.3); X.fill(); }
    X.fillStyle = col; X.beginPath(); X.ellipse(r * 0.75, 0, r * 0.55, r * 0.45, 0, 0, 6.3); X.fill();
    X.strokeStyle = col; X.lineWidth = r * 0.25; X.beginPath(); X.moveTo(-r * 1.5, 0); X.quadraticCurveTo(-r * 2.2, r * 0.8 * Math.sin(s.t * 3), -r * 2.6, 0); X.stroke();
    X.fillStyle = b.phase === 2 ? '#ff2a2a' : '#ffd04a'; X.beginPath(); X.arc(r, -r * 0.2, r * 0.11, 0, 6.3); X.arc(r, r * 0.2, r * 0.11, 0, 6.3); X.fill();
    X.restore();
  }

  private minimap(s: SnakeLand) {
    const MX = this.mm.getContext('2d')!;
    if (this.mapV !== s.mapV) {
      this.mapV = s.mapV;
      const B = s.bi, x = this.mini.getContext('2d')!, id = x.createImageData(N, N);
      const hex = (h: string) => { const n = hexN(h); return [n >> 16, (n >> 8) & 255, n & 255]; };
      const cols: number[][] = [hex(B.base), hex(B.tall), hex(B.alt), hex(B.liq), hex(B.sol), hex(B.tree), hex(B.base).map((q) => Math.min(255, (q * 1.2) | 0))];
      for (let i = 0; i < N * N; i++) { const c = cols[s.T[i]]; id.data[i * 4] = c[0]; id.data[i * 4 + 1] = c[1]; id.data[i * 4 + 2] = c[2]; id.data[i * 4 + 3] = 255; }
      x.putImageData(id, 0, 0);
      this.fogV = -1;
    }
    if (this.fogV !== s.fogV) {
      this.fogV = s.fogV;
      const f = this.fogC.getContext('2d')!, id = f.createImageData(N, N);
      for (let i = 0; i < N * N; i++) id.data[i * 4 + 3] = s.FOG[i] ? 0 : 235;
      f.putImageData(id, 0, 0);
    }
    MX.clearRect(0, 0, N, N); MX.drawImage(this.mini, 0, 0); MX.drawImage(this.fogC, 0, 0);
    const blink = Math.floor(s.t * 3) % 2 === 0;
    for (const n of s.nests) { MX.fillStyle = n.dead ? '#555' : blink ? '#ffd04a' : '#ff6a4a'; MX.fillRect(n.x - 3, n.y - 3, 6, 6); }
    for (const it of s.items) { if (it.k === 'apple' || it.open || !s.FOG[Math.floor(it.y) * N + Math.floor(it.x)]) continue; MX.fillStyle = it.k === 'chest' ? '#ffd04a' : '#7ab8ff'; MX.fillRect(it.x - 1, it.y - 1, 2, 2); }
    if (s.boss) { MX.fillStyle = '#ff2a4a'; MX.fillRect(s.boss.x - 3, s.boss.y - 3, 6, 6); }
    if (s.portal) { MX.fillStyle = '#7ab8ff'; MX.fillRect(s.portal.x - 3, s.portal.y - 3, 6, 6); }
    MX.fillStyle = '#fff'; MX.fillRect(s.p.x - 2, s.p.y - 2, 4, 4);
  }
}
