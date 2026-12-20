/** Snake on a canvas screen (the PC monitor in the room). Solo. */
import type * as THREE from 'three';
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

export function snake(ctx: WorldContext, screen: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }, onScore?: (n: number) => void): Minigame {
  const c = screen.canvas.getContext('2d')!;
  let body: P[] = [], dir: P = { x: 1, y: 0 }, next: P = dir, food: P = { x: 0, y: 0 };
  let score = 0, acc = 0, dead = false, running = false;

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
    dir = next = { x: 1, y: 0 };
    score = 0;
    dead = false;
    running = true;
    place();
    ctx.hud.status(t('g.score', { n: 0 }));
    draw();
  };
  const step = () => {
    dir = next;
    const h = { x: body[0].x + dir.x, y: body[0].y + dir.y };
    if (h.x < 0 || h.y < 0 || h.x >= W || h.y >= H || body.some((s) => s.x === h.x && s.y === h.y)) {
      dead = true;
      running = false;
      ctx.sfx('over');
      const b = bestScore('snake', score);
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
    } else body.pop();
    draw();
  };
  const turn = (x: number, y: number) => {
    if (x === -dir.x && y === -dir.y) return;
    next = { x, y };
  };

  return {
    id: 'snake',
    music: 'fight',
    fov: 46,
    wantsDirs: true,
    start: reset,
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
      if (!running) return;
      acc += dt;
      const period = Math.max(0.07, 0.14 - score * 0.003);
      while (acc >= period && running) { acc -= period; step(); }
    },
    stop() {
      running = false;
      drawTerminal(c);
      screen.tex.needsUpdate = true;
    },
  };
}
