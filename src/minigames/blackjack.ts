/**
 * Blackjack against the dealer, drawn onto a canvas texture lying on the table.
 * E / Space = hit, Q-less: F = stand (also mouse buttons on touch via the action pad).
 */
import * as THREE from 'three';
import { t } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';

interface Card { r: number; s: number }
const SUITS = ['♠', '♥', '♦', '♣'];
const RANK = (r: number) => (r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r));
const val = (h: Card[]) => {
  let tot = 0, aces = 0;
  for (const c of h) { tot += c.r === 1 ? 11 : Math.min(10, c.r); if (c.r === 1) aces++; }
  while (tot > 21 && aces--) tot -= 10;
  return tot;
};

export function blackjackSurface(): { mesh: THREE.Mesh; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.25), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, transparent: true }));
  mesh.rotation.x = -Math.PI / 2;
  return { mesh, canvas, tex };
}

export function blackjack(ctx: WorldContext, surf: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }, need: number, onWin: () => void): Minigame {
  const c = surf.canvas.getContext('2d')!;
  let deck: Card[] = [], P: Card[] = [], D: Card[] = [], st: 'idle' | 'play' | 'done' = 'idle', wins = 0, losses = 0, msg = '';
  const draw = (): Card => {
    if (!deck.length) {
      for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ r, s });
      for (let i = deck.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [deck[i], deck[j]] = [deck[j], deck[i]]; }
    }
    ctx.sfx('click');
    return deck.pop()!;
  };
  const card = (x: number, y: number, cd: Card | null) => {
    c.save();
    c.translate(x, y);
    c.fillStyle = cd ? '#e6dfcf' : '#7a1f2b';
    c.shadowColor = 'rgba(0,0,0,.5)';
    c.shadowBlur = 12;
    c.beginPath();
    c.roundRect(0, 0, 110, 160, 12);
    c.fill();
    c.shadowBlur = 0;
    if (cd) {
      c.fillStyle = cd.s === 1 || cd.s === 2 ? '#c8202a' : '#1a1a22';
      c.font = 'bold 40px Georgia, serif';
      c.fillText(RANK(cd.r), 12, 46);
      c.font = '56px Georgia, serif';
      c.fillText(SUITS[cd.s], 30, 120);
    } else {
      c.strokeStyle = '#e8c070';
      c.lineWidth = 3;
      c.strokeRect(10, 10, 90, 140);
    }
    c.restore();
  };
  const render = (reveal: boolean) => {
    c.clearRect(0, 0, 1024, 640);
    c.fillStyle = 'rgba(232,192,112,.85)';
    c.font = '600 34px system-ui, sans-serif';
    D.forEach((cd, i) => card(250 + i * 125, 40, i === 1 && !reveal ? null : cd));
    P.forEach((cd, i) => card(250 + i * 125, 420, cd));
    c.fillText(reveal ? `${val(D)}` : '?', 120, 130);
    c.fillText(`${val(P)}`, 120, 510);
    c.textAlign = 'center';
    c.fillText(msg, 512, 330);
    c.textAlign = 'left';
    surf.tex.needsUpdate = true;
  };
  const deal = () => {
    P = [draw(), draw()];
    D = [draw(), draw()];
    st = 'play';
    msg = t('bj.turn');
    render(false);
    if (val(P) === 21) stand();
  };
  const end = (m: 'win' | 'lose' | 'push', text: string) => {
    st = 'done';
    msg = text;
    if (m === 'win') { wins++; ctx.sfx('fix'); } else if (m === 'lose') { losses++; ctx.sfx('bad'); }
    render(true);
    ctx.hud.status(t('bj.score', { w: wins, l: losses, need }));
    if (wins >= need) { setTimeout(onWin, 900); }
  };
  const hit = () => {
    if (st !== 'play') return;
    P.push(draw());
    if (val(P) > 21) end('lose', t('bj.bust'));
    else render(false);
  };
  const stand = () => {
    if (st !== 'play') return;
    while (val(D) < 17) D.push(draw());
    const p = val(P), d = val(D);
    if (p === 21 && P.length === 2) end('win', t('bj.natural'));
    else if (d > 21 || p > d) end('win', t('bj.win'));
    else if (p < d) end('lose', t('bj.lose'));
    else end('push', t('bj.push'));
  };
  return {
    id: 'blackjack',
    fov: 50,
    start() {
      ctx.hud.status(t('bj.help', { need }));
      deal();
    },
    action(a) {
      if (a === 'use' || a === 'up') { if (st === 'play') hit(); else deal(); return true; }
      if (a === 'jump' || a === 'down') { if (st === 'play') stand(); else deal(); return true; }
      return false;
    },
    stop() {
      c.clearRect(0, 0, 1024, 640);
      surf.tex.needsUpdate = true;
    },
  };
}
