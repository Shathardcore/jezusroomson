/** Snake on a canvas screen (the PC monitor in the room). Solo. */
import * as THREE from 'three';
import { bestScore } from '@/engine/Save';
import { t } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';

const W = 20, H = 12, CELL = 16;
type P = { x: number; y: number };

export function drawTerminal(c: CanvasRenderingContext2D, lines = ['$ ssh root@msk', 'wg0: up', 'uptime ok_']): void {
  c.fillStyle = '#0d0b16';
  c.fillRect(0, 0, 320, 192);
  c.fillStyle = '#5be3a8';
  c.font = '18px ui-monospace, monospace';
  lines.forEach((l, i) => c.fillText(l, 14, 34 + i * 32));
  c.fillStyle = '#2f7d5c';
  c.fillRect(14, 132, 130, 7);
}

/**
 * At 20 points the snake breaks out (classic): with the desk lamp ON a gate of squares opens on the
 * right edge (crawl in → «Большая змейка»); in the DARK the screen glitches into «Змеиный край».
 */
/**
 * Camera glide onto the PC monitor while a screen game runs: starts from wherever the camera is
 * (so snake → Big Snake doesn't jump), and on exit turns the player to face the screen so the
 * cut back to their own view is small.
 */
export function screenCam(ctx: WorldContext, mesh?: THREE.Object3D) {
  const from = new THREE.Vector3(), fromQ = new THREE.Quaternion(), to = new THREE.Vector3(), toQ = new THREE.Quaternion(), c = new THREE.Vector3();
  let k = 0, on = false;
  return {
    start() {
      if (!mesh) return;
      const cam = ctx.engine.camera;
      from.copy(cam.position); fromQ.copy(cam.quaternion);
      mesh.updateWorldMatrix(true, false);
      mesh.getWorldPosition(c);
      const n = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
      // fit the 1.12 × 0.66 screen with a margin at the game's 46° FOV, wider on narrow windows
      const tv = Math.tan(THREE.MathUtils.degToRad(23)), d = Math.min(2.4, Math.max(0.42 / tv, 0.64 / (tv * Math.max(0.3, cam.aspect))));
      to.copy(c).addScaledVector(n, d);
      toQ.setFromRotationMatrix(new THREE.Matrix4().lookAt(to, c, new THREE.Vector3(0, 1, 0)));
      k = 0; on = true;
    },
    update(dt: number) {
      if (!on) return;
      k = Math.min(1, k + dt * 2.4);
      const e = k * k * (3 - 2 * k), cam = ctx.engine.camera;
      cam.position.lerpVectors(from, to, e);
      cam.quaternion.slerpQuaternions(fromQ, toQ, e);
      ctx.player.avatar.root.visible = false;
    },
    end() {
      if (!on) return;
      on = false;
      const p = ctx.player, eye = p.eye(), dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z;
      p.yaw = Math.atan2(-dx, -dz);
      p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
  };
}

export interface SnakeExits { lamp: () => boolean; onGate: () => void; onDark: () => void }
const GX = W - 1, GO = [5, 6], GF = [[GX, 3], [GX, 4], [GX, 7], [GX, 8], [GX - 1, 3], [GX - 1, 8]];

export function snake(ctx: WorldContext, screen: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; mesh?: THREE.Object3D }, onScore?: (n: number) => void, exits?: SnakeExits): Minigame {
  const c = screen.canvas.getContext('2d')!;
  const view = screenCam(ctx, screen.mesh);
  let body: P[] = [], dir: P = { x: 1, y: 0 }, q: P[] = [], food: P = { x: 0, y: 0 };
  let score = 0, acc = 0, dead = false, running = false, gateOn = false, leaving = 0, leaveK: 'gate' | 'dark' | null = null, gt = 0;

  const place = () => {
    do food = { x: (Math.random() * W) | 0, y: (Math.random() * H) | 0 };
    while (body.some((s) => s.x === food.x && s.y === food.y));
  };
  const draw = () => {
    c.fillStyle = '#0d0b16';
    c.fillRect(0, 0, 320, 192);
    c.strokeStyle = 'rgba(91,227,168,.06)';
    for (let x = 0; x <= W; x++) { c.beginPath(); c.moveTo(x * CELL, 0); c.lineTo(x * CELL, 192); c.stroke(); }
    c.fillStyle = '#ff6b6b';
    c.beginPath();
    c.arc(food.x * CELL + 8, food.y * CELL + 8, 6, 0, Math.PI * 2);
    c.fill();
    if (gateOn) {
      GF.forEach(([x, y], i) => { c.fillStyle = `hsl(${(gt * 90 + i * 40) % 360},80%,65%)`; c.fillRect(x * CELL + 1, y * CELL + 1, 14, 14); });
      GO.forEach((y) => { c.fillStyle = `rgba(255,255,255,${0.25 + 0.2 * Math.sin(gt * 6 + y)})`; c.fillRect(GX * CELL + 2, y * CELL + 1, 12, 14); });
    }
    body.forEach((s, i) => {
      c.fillStyle = dead ? '#8a8aa0' : i === 0 ? '#9cf5cf' : '#5be3a8';
      c.beginPath();
      c.roundRect(s.x * CELL + 1, s.y * CELL + 1, 14, 14, 4);
      c.fill();
    });
    if (dead) {
      c.fillStyle = 'rgba(13,11,22,.7)';
      c.fillRect(0, 70, 320, 50);
      c.fillStyle = '#fff';
      c.font = '22px ui-monospace, monospace';
      c.textAlign = 'center';
      c.fillText(`GAME OVER: ${score}`, 160, 102);
      c.textAlign = 'left';
    }
    screen.tex.needsUpdate = true;
  };
  const reset = () => {
    body = [{ x: 5, y: 6 }, { x: 4, y: 6 }, { x: 3, y: 6 }];
    dir = { x: 1, y: 0 };
    q = [];
    score = 0;
    dead = false;
    running = true;
    gateOn = false;
    leaving = 0; leaveK = null;
    place();
    ctx.hud.status(t('g.score', { n: 0 }));
    draw();
  };
  const step = () => {
    const n = q.shift();
    if (n && !(n.x === -dir.x && n.y === -dir.y)) dir = n;
    // the monitor frame wraps: crawl out of one edge, come back in on the opposite one
    const h = { x: (body[0].x + dir.x + W) % W, y: (body[0].y + dir.y + H) % H };
    if (gateOn && h.x === GX && GO.includes(h.y)) { body[0] = h; leaving = 0.85; leaveK = 'gate'; ctx.sfx('whoosh'); return; }
    if (gateOn && GF.some(([x, y]) => x === h.x && y === h.y)) { /* the gate frame is a wall */ h.x = -1; }
    if (h.x < 0 || body.some((s) => s.x === h.x && s.y === h.y)) {
      dead = true;
      running = false;
      ctx.sfx('over');
      const b = bestScore('snake', score);
      if (score > 0) { void ctx.wallet.earn('rec.snake', score); ctx.wallet.track('mini'); }
      onScore?.(score);
      ctx.hud.status(t('g.over', { n: score }) + (b.isNew ? ' · ' + t('g.newBest') : ' · ' + t('g.best', { n: b.best })));
      draw();
      return;
    }
    body.unshift(h);
    if (h.x === food.x && h.y === food.y) {
      score++;
      ctx.sfx('pickup');
      place();
      ctx.hud.status(t('g.score', { n: score }));
      if (score >= 20 && exits && !gateOn && !leaveK) {
        if (exits.lamp()) { gateOn = true; ctx.sfx('portal'); ctx.hud.toast(t('bs.gate')); }
        else { leaving = 1.1; leaveK = 'dark'; ctx.sfx('roar'); }
      }
    } else body.pop();
    draw();
  };
  // queued turns: two quick presses (W then A) both land on consecutive steps
  const turn = (x: number, y: number) => {
    const l = q.length ? q[q.length - 1] : dir;
    if ((x === -l.x && y === -l.y) || (x === l.x && y === l.y)) return;
    if (q.length < 3) q.push({ x, y });
  };

  return {
    id: 'snake',
    music: 'fight',
    fov: 46,
    wantsDirs: true,
    start() { view.start(); reset(); },
    action(a) {
      switch (a) {
        case 'up': turn(0, -1); return true;
        case 'down': turn(0, 1); return true;
        case 'left': turn(-1, 0); return true;
        case 'right': turn(1, 0); return true;
        case 'use': case 'jump': if (dead) reset(); return true;
      }
      return false;
    },
    update(dt) {
      gt += dt;
      view.update(dt);
      if (leaveK) {
        leaving -= dt;
        if (leaveK === 'gate') {
          // the snake slides into the gate, the screen whitens
          if (body.length > 1 && Math.random() < dt * 18) body.pop();
          draw();
          c.fillStyle = `rgba(255,255,255,${Math.min(0.9, (0.85 - leaving) * 1.2)})`; c.fillRect(0, 0, 320, 192); screen.tex.needsUpdate = true;
        } else {
          c.fillStyle = `rgb(${(Math.random() * 60) | 0},0,${(Math.random() * 80) | 0})`; c.fillRect(0, 0, 320, 192);
          for (let i = 0; i < 14; i++) { c.fillStyle = ['#6ee7c0', '#ff6fd8', '#ffd04a', '#3fae5a'][i % 4]; c.fillRect(Math.random() * 320, Math.random() * 192, Math.random() * 120, 3 + Math.random() * 8); }
          c.fillStyle = '#fff'; c.font = 'bold 20px monospace'; c.fillText(Math.floor(leaving * 10) % 2 ? t('sl.glitch1') : t('sl.glitch2'), 70, 104);
          screen.tex.needsUpdate = true;
        }
        if (leaving <= 0) { const k = leaveK; leaveK = null; running = false; if (k === 'gate') exits!.onGate(); else exits!.onDark(); }
        return;
      }
      if (gateOn && !dead) draw();
      if (!running) return;
      acc += dt;
      const period = Math.max(0.07, 0.14 - score * 0.003);
      while (acc >= period && running) { acc -= period; step(); }
    },
    stop() {
      running = false;
      view.end();
      drawTerminal(c);
      screen.tex.needsUpdate = true;
    },
  };
}
