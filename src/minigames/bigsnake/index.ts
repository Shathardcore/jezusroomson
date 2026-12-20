/**
 * «Большая змейка» on the room PC monitor (320×192 canvas): the head stays in the middle and the
 * world scrolls; Space hops over three cells and the head pops out of the monitor in 3D.
 * Versus: everyone who starts within 20 s gets the same map; ringing a big foe or the octopus
 * sends a foe into the rivals' worlds; a 1 Hz status line feeds a small scoreboard on the screen.
 */
import * as THREE from 'three';
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';
import { screenCam } from '../snake';
import { BigSnake, EK, MAXHP, W, H } from './sim';

const VW = 320, VH = 192, RACE = 'bsn.race';
interface Racer { name: string; score: number; len: number; over: boolean }
export interface Screen { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; mesh?: THREE.Mesh }

export function bigSnake(ctx: WorldContext, screen: Screen, onEnd?: (b: BigSnake) => void): Minigame {
  const X = screen.canvas.getContext('2d')!;
  let B: BigSnake | null = null, seed = (Math.random() * 1e9) | 0, raceStart = 0, sendT = 0, banked = false;
  const racers = new Map<string, Racer>();
  const offs: (() => void)[] = [];
  const view = screenCam(ctx, screen.mesh);

  // ---------- 3D: the jump arcs out of the monitor ----------
  // A jump is an arc over three cells. Every piece of the snake whose (interpolated) position lies
  // inside an active arc is drawn as a 3D cube lifted off the screen and skipped on the canvas, so
  // the head, then the body, rise out of the monitor and dive back into it on the landing cell.
  interface Arc { fx: number; fy: number; dx: number; dy: number; seen: boolean; age: number }
  const arcs: Arc[] = [];
  const popG = new THREE.Group();
  const pm = new THREE.MeshLambertMaterial({ color: 0x5be3a8, emissive: 0x2f9a72 }), pd = new THREE.MeshBasicMaterial({ color: 0x0d0b16 });
  const unit = new THREE.BoxGeometry(1, 1, 1), eyeG = new THREE.BoxGeometry(0.18, 0.18, 0.05);
  const pHead = new THREE.Mesh(unit, pm);
  const pEye1 = new THREE.Mesh(eyeG, pd), pEye2 = pEye1.clone();
  pHead.add(pEye1, pEye2);
  const pbm = new THREE.MeshLambertMaterial({ color: 0x46c491, emissive: 0x1c6e50 });
  const pBody = Array.from({ length: 6 }, () => new THREE.Mesh(unit, pbm));
  popG.add(pHead, ...pBody);
  screen.mesh?.add(popG);
  const LIFT = 0.13, SW = 1.12, SH = 0.66;
  /** Arc height (0..1) of a piece at grid position (x, y), or -1 if it isn't inside a jump. */
  const arcK = (x: number, y: number, px: number, py: number): number => {
    for (const a of arcs) {
      const along = (x - a.fx) * a.dx + (y - a.fy) * a.dy, side = Math.abs((x - a.fx) * a.dy - (y - a.fy) * a.dx);
      const pAlong = (px - a.fx) * a.dx + (py - a.fy) * a.dy, pSide = Math.abs((px - a.fx) * a.dy - (py - a.fy) * a.dx);
      if (side < 0.01 && pSide < 0.01 && along > 0.001 && along < 2.999 && pAlong <= along) { a.seen = true; return Math.sin((along / 3) * Math.PI); }
    }
    return -1;
  };
  const place3d = (m: THREE.Mesh, cx: number, cy: number, cs: number, z: number, grow: number) => {
    const lift = z * LIFT, depth = cs * (0.25 + 0.75 * Math.min(1, z * 3));
    m.visible = true;
    m.scale.set(cs * grow, cs * grow, depth);
    m.position.set((cx / VW - 0.5) * SW, (0.5 - cy / VH) * SH, lift + depth * 0.5 - cs * 0.12);
  };
  const hide3d = () => { pHead.visible = false; pBody.forEach((m) => (m.visible = false)); };
  hide3d();

  // ---------- draw ----------
  const draw = () => {
    const b = B!, h = b.s[0];
    const C = VH / (12 + 2 * b.zoom), HX = Math.ceil(VW / C / 2) + 1, HY = Math.ceil(VH / C / 2) + 1;
    const jA = b.jStep > 0, jk = jA ? Math.min(1, (b.jStep - 1 + b.sf) / 3) : 0, sf = b.sf;
    const h1 = b.s[1] ?? h, vhx = h1.x + (h.x - h1.x) * sf, vhy = h1.y + (h.y - h1.y) * sf;
    const shx = b.shake > 0 ? (Math.random() - 0.5) * 4 * (b.shake / 0.25) : 0, shy = b.shake > 0 ? (Math.random() - 0.5) * 4 * (b.shake / 0.25) : 0;
    const ox = VW / 2 - (vhx + 0.5) * C + shx, oy = VH / 2 - (vhy + 0.5) * C + shy;
    const sx = (x: number) => Math.round(ox + x * C), sy = (y: number) => Math.round(oy + y * C);
    const cell = (x: number, y: number, p: number, col: string) => { const a = sx(x), c = sy(y); X.fillStyle = col; X.fillRect(a + p, c + p, sx(x + 1) - a - 2 * p, sy(y + 1) - c - 2 * p); };
    const hcx = Math.round(ox + vhx * C), hcy = Math.round(oy + vhy * C);
    X.fillStyle = '#0d0b16'; X.fillRect(0, 0, VW, VH);
    const gx0 = Math.floor(vhx - HX - 2), gy0 = Math.floor(vhy - HY - 2), gx1 = Math.ceil(vhx + HX + 2), gy1 = Math.ceil(vhy + HY + 2);
    for (let y = gy0; y <= gy1; y++) for (let x = gx0; x <= gx1; x++) if ((x + y) % 2) cell(x, y, 0, 'rgba(91,227,168,.05)');
    for (let y = gy0; y <= gy1; y++) for (let x = gx0; x <= gx1; x++) {
      if (!b.rock(x, y)) continue;
      cell(x, y, 1, x < 0 || y < 0 || x >= W || y >= H ? '#2a2638' : '#4a4660');
      X.fillStyle = 'rgba(255,255,255,.1)'; X.fillRect(sx(x) + 1, sy(y) + 1, sx(x + 1) - sx(x) - 2, 2);
    }
    const o = b.oct;
    if (!o.dead) { X.fillStyle = 'rgba(150,80,255,.06)'; X.beginPath(); X.arc(sx(W / 2), sy(H / 2), 14 * C, 0, 7); X.fill(); }
    X.shadowBlur = 6;
    for (const a of b.ap) {
      if (a.x < gx0 || a.x > gx1 || a.y < gy0 || a.y > gy1) continue;
      const c = a.g ? '#ffd24a' : a.b ? '#5aa8ff' : a.h ? '#ff9ad0' : '#ff6b6b';
      X.shadowColor = c; cell(a.x, a.y, Math.max(2, C * 0.2), c);
    }
    X.shadowBlur = 0;
    for (const e of b.E) {
      const K = EK[e.s], px = sx(e.x), py = sy(e.y), s = sx(e.x + e.s) - px;
      X.fillStyle = K.col; X.fillRect(px + 1, py + 1, s - 2, s - 2);
      X.fillStyle = 'rgba(0,0,0,.35)'; X.fillRect(px + 3, py + 3, s - 6, s - 6);
      X.fillStyle = K.col; X.fillRect(px + 4, py + 4, s - 8, s - 8);
      X.fillStyle = '#0d0b16';
      const ex = px + s / 2, ey = py + s / 2 - 1;
      X.fillRect(ex - 3, ey - 1, 2, 2); X.fillRect(ex + 1, ey - 1, 2, 2);
      if (e.sent) { X.strokeStyle = '#ff5a6a'; X.lineWidth = 1; X.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1); }
    }
    if (!o.dead) {
      for (const c of b.tentCells()) {
        const tip = c.k === c.L - 1;
        X.fillStyle = o.warn > 0 && Math.floor(o.warn * 10) % 2 ? '#fff' : tip ? '#e070ff' : '#a050d0';
        X.fillRect(sx(c.x) + 1, sy(c.y) + 1, C - 2, C - 2);
        X.fillStyle = 'rgba(255,200,255,.35)'; X.beginPath(); X.arc(sx(c.x) + C / 2, sy(c.y) + C / 2, 2, 0, 7); X.fill();
      }
      const cx = sx(o.x - 2), cy = sy(o.y - 2);
      X.fillStyle = '#9040c0'; X.fillRect(cx + 1, cy + 1, 4 * C - 2, 4 * C - 2);
      X.fillStyle = '#b060e0'; X.fillRect(cx + 4, cy + 4, 4 * C - 8, 2 * C);
      X.fillStyle = '#fff'; X.fillRect(cx + C * 0.9, cy + C * 1.3, 8, 8); X.fillRect(cx + C * 2.4, cy + C * 1.3, 8, 8);
      X.fillStyle = '#1a0a2a';
      const lk = h.x > o.x ? 2 : 0;
      X.fillRect(cx + C * 0.9 + 3 + lk, cy + C * 1.3 + 3, 4, 4); X.fillRect(cx + C * 2.4 + 3 + lk, cy + C * 1.3 + 3, 4, 4);
      if (o.caps) { X.fillStyle = '#ffd24a'; X.fillRect(cx + 4, cy + 4 * C - 6, 4 * C - 8, 2); }
    }
    // snake, strictly on cells; pieces inside a jump arc are drawn in 3D instead
    const n = b.s.length, blink = b.inv > 0 && Math.floor(b.inv * 12) % 2;
    hide3d();
    for (const a of arcs) { a.seen = false; }
    const cs3 = (SW / VW) * C;
    let used = 0;
    const visAt = (i: number): [number, number, number, number] => {
      const cur = b.s[i], prev = i + 1 < n ? b.s[i + 1] : b.lastTail ?? cur;
      return [prev.x + (cur.x - prev.x) * sf, prev.y + (cur.y - prev.y) * sf, prev.x, prev.y];
    };
    const airborne: { i: number; x: number; y: number; z: number }[] = [];
    for (let i = 0; i < n && arcs.length; i++) {
      const [vx, vy, px, py] = i === 0 ? [vhx, vhy, h1.x, h1.y] : visAt(i);
      const z = arcK(vx, vy, px, py);
      if (z >= 0) airborne.push({ i, x: vx, y: vy, z });
    }
    const air = new Set(airborne.map((p) => p.i));
    for (let i = arcs.length - 1; i >= 0; i--) { const a = arcs[i]; a.age += 1; if ((a.seen === false && a.age > 3 && !b.air) || a.age > 600) arcs.splice(i, 1); }
    if (!blink) {
      for (let i = n - 1; i >= 1; i--) {
        if (air.has(i)) continue;
        const sg = b.s[i], k = 1 - (i / Math.max(8, n)) * 0.55;
        const bc = b.over && !b.win ? '#8a8aa0' : `rgba(91,227,168,${k})`;
        if (i === n - 1 && b.lastTail && sf < 1 && n > 1) {
          const tl = b.lastTail, tx2 = tl.x + (sg.x - tl.x) * sf, ty2 = tl.y + (sg.y - tl.y) * sf;
          const x0 = Math.min(tx2, sg.x), y0 = Math.min(ty2, sg.y), x1 = Math.max(tx2, sg.x) + 1, y1 = Math.max(ty2, sg.y) + 1;
          X.fillStyle = bc; X.fillRect(Math.round(ox + x0 * C) + 1, Math.round(oy + y0 * C) + 1, Math.round((x1 - x0) * C) - 2, Math.round((y1 - y0) * C) - 2);
        } else cell(sg.x, sg.y, 1, bc);
      }
      if (!air.has(0)) {
        const hs = sx(h.x + 1) - sx(h.x), hw = hs - 2;
        const hx = Math.round(hcx + 1), hy = Math.round(hcy + 1);
        X.fillStyle = b.over && !b.win ? '#8a8aa0' : '#5be3a8'; X.fillRect(hx, hy, Math.round(hw), Math.round(hw));
        const d = b.dir, e1 = Math.max(2, Math.round(hw * 0.16)), ex2 = d.x ? (d.x > 0 ? hw * 0.62 : hw * 0.2) : hw * 0.24, ey2 = d.y ? (d.y > 0 ? hw * 0.62 : hw * 0.2) : hw * 0.24;
        X.fillStyle = '#0d0b16';
        X.fillRect(Math.round(hx + ex2), Math.round(hy + ey2), e1, e1);
        X.fillRect(Math.round(hx + (d.x ? ex2 : hw * 0.62)), Math.round(hy + (d.y ? ey2 : hw * 0.62)), e1, e1);
      }
      // airborne pieces: shadow on the screen + a lifted cube
      for (const p of airborne) {
        const cx = ox + (p.x + 0.5) * C, cy = oy + (p.y + 0.5) * C, sh = 1 - p.z * 0.5;
        X.fillStyle = `rgba(0,0,0,${0.35 * sh})`; X.beginPath(); X.ellipse(cx, cy, C * 0.45 * sh, C * 0.45 * sh, 0, 0, 7); X.fill();
        X.strokeStyle = `rgba(91,227,168,${0.25 * sh})`; X.lineWidth = 1; X.strokeRect(cx - C / 2 + 1, cy - C / 2 + 1, C - 2, C - 2);
        if (p.i === 0) {
          place3d(pHead, cx, cy, cs3, p.z, 0.92 * (1 + p.z * 0.25));
          const d = b.dir, z = p.z;
          const tilt = z * 0.5 * (1 - 2 * jk);
          pHead.rotation.set(-d.y * tilt, -d.x * tilt, 0);
          pEye1.position.set(d.x * 0.2 + (d.y ? -0.2 : 0), -d.y * 0.2 + (d.x ? 0.2 : 0), 0.52);
          pEye2.position.set(d.x * 0.2 + (d.y ? 0.2 : 0), -d.y * 0.2 + (d.x ? -0.2 : 0), 0.52);
        } else if (used < pBody.length) {
          const m = pBody[used++];
          m.rotation.set(0, 0, 0);
          place3d(m, cx, cy, cs3, p.z, 0.86 * (1 + p.z * 0.15));
        }
      }
    }
    for (const q of b.fx) { X.globalAlpha = 1 - q.t / q.l; X.fillStyle = q.c; const sz = q.big ? C * 2 : 3; X.fillRect(Math.round(ox + q.x * C) - sz / 2, Math.round(oy + q.y * C) - sz / 2, sz, sz); }
    X.globalAlpha = 1;
    // arrow to the octopus once you are long enough to ring it
    if (!o.dead && b.s.length >= 18) {
      const dx = o.x - h.x, dy = o.y - h.y;
      if (Math.hypot(dx, dy) > 14) {
        const a = Math.atan2(dy, dx), R = Math.min(VW, VH) / 2 - 14;
        X.save(); X.translate(VW / 2 + Math.cos(a) * R * 1.55, VH / 2 + Math.sin(a) * R); X.rotate(a);
        X.fillStyle = `hsl(280,80%,${60 + 10 * Math.sin(b.t * 6)}%)`; X.beginPath(); X.moveTo(8, 0); X.lineTo(-5, -6); X.lineTo(-5, 6); X.fill(); X.restore();
      }
    }
    // HUD strip
    X.fillStyle = 'rgba(13,11,22,.72)'; X.fillRect(0, 0, VW, 15);
    X.font = '11px monospace'; X.textBaseline = 'middle';
    X.fillStyle = '#ff6b6b'; X.fillText('♥'.repeat(Math.max(0, b.hp)) + '♡'.repeat(Math.max(0, Math.min(MAXHP, 3) - b.hp)), 5, 8);
    X.fillStyle = '#5be3a8'; X.fillText(t('bs.len', { n: b.s.length }), 58, 8);
    X.fillStyle = 'rgba(238,232,247,.85)'; X.fillText(t('bs.score', { n: b.score }), 128, 8);
    X.fillStyle = b.jumpCd > 0 || b.air ? 'rgba(238,232,247,.35)' : '#ffd24a'; X.fillText(t('bs.jump'), 236, 8);
    // versus board
    if (racers.size > 1) {
      const rows = [...racers.entries()].sort((p, q) => q[1].score - p[1].score).slice(0, 4);
      X.fillStyle = 'rgba(13,11,22,.6)'; X.fillRect(VW - 104, 17, 102, 4 + rows.length * 11);
      X.font = '9px monospace';
      rows.forEach(([id, r], i) => { X.fillStyle = id === ctx.net.myId ? '#5be3a8' : r.over ? 'rgba(238,232,247,.45)' : '#eee8f7'; X.fillText(`${i + 1}.${r.name.slice(0, 8)} ${r.score}`, VW - 100, 23 + i * 11); });
    }
    if (b.msgT > 0 || b.over) {
      X.fillStyle = 'rgba(13,11,22,.74)'; X.fillRect(0, VH / 2 + 24, VW, 38);
      X.textAlign = 'center'; X.fillStyle = '#fff'; X.font = 'bold 15px monospace';
      const best = Save.get('rec.bsnake', 0);
      const m1 = b.over ? t(b.win ? 'bs.win' : 'bs.over', { n: b.score }) : tr(b.msg), m2 = b.over ? (b.score >= best && b.score > 0 ? t('bs.newBest') + ' · ' : t('bs.best', { n: best }) + ' · ') + t('bs.again') : tr(b.msg2);
      X.fillText(m1, VW / 2, VH / 2 + 36);
      X.font = '10px monospace'; X.fillStyle = 'rgba(238,232,247,.8)'; X.fillText(m2, VW / 2, VH / 2 + 52);
      X.textAlign = 'left';
    }
    X.textBaseline = 'alphabetic';
    screen.tex.needsUpdate = true;
    if (blink) hide3d();
  };
  const tr = (k: string) => (k.startsWith('bs.') ? t(k as Key) : k);

  // ---------- versus ----------
  const joinRace = () => {
    if (!ctx.net.online) return;
    const r = ctx.shared.get<{ seed: number; at: number } | null>(RACE, null);
    if (r && Date.now() - r.at < 20000) { seed = r.seed; raceStart = r.at; }
    else { raceStart = Date.now(); ctx.shared.set(RACE, { seed, at: raceStart }); ctx.net.event('bsn.open', { name: ctx.net.nameOf(ctx.net.myId) }); }
  };
  offs.push(
    ctx.net.onEvent('bsn.st', (d, from) => { const v = d as { s: number; score: number; len: number; over: boolean }; if (v.s === raceStart) racers.set(from, { name: ctx.net.nameOf(from), score: v.score, len: v.len, over: v.over }); }),
    ctx.net.onEvent('bsn.curse', (d, from) => { const v = d as { s: number; size: 1 | 2 | 3 }; if (from !== ctx.net.myId && v.s === raceStart && B && !B.over) { B.curse(v.size); B.note('bs.m.cursed', ctx.net.nameOf(from), 1.6); } }),
    ctx.net.onEvent('bsn.open', (d, from) => { if (from !== ctx.net.myId) ctx.hud.toast(t('bs.raceOpen', { p: String((d as { name?: string }).name ?? '') }), false, 5000); }),
  );
  const sendStatus = () => { if (ctx.net.online && B) { ctx.net.event('bsn.st', { s: raceStart, score: B.score, len: B.s.length, over: B.over }); racers.set(ctx.net.myId, { name: ctx.net.nameOf(ctx.net.myId), score: B.score, len: B.s.length, over: B.over }); } };

  const bank = () => {
    if (!B || banked) return;
    banked = true;
    if (B.score > Save.get('rec.bsnake', 0)) Save.set('rec.bsnake', B.score);
    void ctx.wallet.earn('rec.bsnake', B.score); ctx.wallet.track('mini');
    sendStatus();
    onEnd?.(B);
  };
  const begin = () => {
    racers.clear();
    arcs.length = 0;
    joinRace();
    B = new BigSnake(seed, ctx.net.online);
    banked = false;
    seed = (Math.random() * 1e9) | 0;
  };
  const events = () => {
    const b = B!;
    for (const e of b.ev) {
      switch (e) {
        case 'eat': ctx.sfx('blip'); break;
        case 'bonus': ctx.sfx('pickup'); break;
        case 'hurt': ctx.sfx('bad'); if (!b.air && b.jStep === 0) arcs.length = 0; break; // crashed on landing: drop back onto the screen
        case 'over': ctx.sfx('over'); bank(); break;
        case 'jump': ctx.sfx('jump'); arcs.push({ fx: b.jumpFrom.x, fy: b.jumpFrom.y, dx: b.dir.x, dy: b.dir.y, seen: false, age: 0 }); break;
        case 'land': ctx.sfx('land'); break;
        case 'deny': ctx.sfx('click'); break;
        case 'ring': ctx.sfx('gate'); break;
        case 'slam': ctx.sfx('whoosh'); break;
        case 'cursed': ctx.sfx('bad'); break;
        case 'octHit': ctx.sfx('roar'); if (ctx.net.online) ctx.net.event('bsn.curse', { s: raceStart, size: 3 }); break;
        case 'octDead': ctx.sfx('win'); if (!ctx.flag('ach.bsnBoss')) { ctx.flag('ach.bsnBoss', true); ctx.hud.toast('🐙 ' + t('bs.ach'), true, 4000); } bank(); break;
        case 'cap3': ctx.sfx('fix'); if (!ctx.flag('ach.bsnTrap')) { ctx.flag('ach.bsnTrap', true); ctx.hud.toast('🔲 ' + t('bs.achTrap'), true); } if (ctx.net.online) ctx.net.event('bsn.curse', { s: raceStart, size: 2 }); break;
        case 'cap2': ctx.sfx('fix'); break;
        case 'cap1': ctx.sfx('pop'); break;
        default: break;
      }
    }
    b.ev.length = 0;
  };

  return {
    id: 'bigsnake',
    fov: 46,
    wantsDirs: true,
    start() { view.start(); begin(); draw(); },
    action(a) {
      if (!B) return false;
      switch (a) {
        case 'up': B.turn(0, -1); return true;
        case 'down': B.turn(0, 1); return true;
        case 'left': B.turn(-1, 0); return true;
        case 'right': B.turn(1, 0); return true;
        case 'jump': if (B.over) { begin(); return true; } B.jump(); return true;
        case 'use': if (B.over) begin(); return true;
      }
      return false;
    },
    update(dt) {
      view.update(dt);
      if (!B) return;
      B.update(dt);
      events();
      if ((sendT += dt) > 1) { sendT = 0; sendStatus(); }
      draw();
    },
    stop() {
      if (B && !B.over && B.score > 0) bank();
      offs.forEach((f) => f());
      popG.removeFromParent();
      unit.dispose(); eyeG.dispose(); pm.dispose(); pbm.dispose(); pd.dispose();
      view.end();
      ctx.hud.status('');
    },
  };
}
