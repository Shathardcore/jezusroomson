/**
 * Server rack repair — co-op. The host runs the failure loop and owns the state
 * (shared key `rack`); any player aiming at the red unit can fix it.
 */
import type * as THREE from 'three';
import { bestScore } from '@/engine/Save';
import { t } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';

interface RackState { on: boolean; bad: number; lives: number; score: number; seq: number }
const IDLE: RackState = { on: false, bad: -1, lives: 3, score: 0, seq: 0 };

export interface RackUnit { front: THREE.Mesh; led: THREE.Mesh; base: number }

export function rackCoop(ctx: WorldContext, units: RackUnit[], onScore?: (n: number) => void) {
  let timer = 0; // host only: seconds until the current unit fails / next spawns
  let s: RackState = ctx.shared.get('rack', IDLE);
  let playing = false;

  const paint = () => {
    units.forEach((u, i) => {
      const on = i === s.bad;
      const m = u.front.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = on ? 1.4 : 0;
      (u.led.material as THREE.MeshBasicMaterial).color.setHex(on ? 0xff4040 : u.base);
    });
    if (playing) ctx.hud.status(s.on ? t('g.lives', { l: s.lives, n: s.score }) : t('g.over', { n: s.score }));
  };
  const push = (n: Partial<RackState>) => ctx.shared.set('rack', { ...s, ...n, seq: s.seq + 1 });
  const offState = ctx.shared.watch('rack', (v) => {
    const prev = s;
    s = v as RackState;
    if (prev.on && !s.on && playing) {
      ctx.sfx('over');
      const b = bestScore('rack', s.score);
      if (s.score > 0) { void ctx.wallet.earn('rec.rack', s.score); ctx.wallet.track('mini'); }
      onScore?.(s.score);
      if (b.isNew) ctx.hud.toast(t('g.newBest'), true);
    }
    paint();
  });
  const offStart = ctx.net.onEvent('rack.start', () => {
    if (!ctx.net.isHost || s.on) return;
    timer = 0.9;
    push({ ...IDLE, on: true, bad: -1 });
  });
  const offFix = ctx.net.onEvent('rack.fix', (d) => {
    if (!ctx.net.isHost || !s.on || d !== s.bad) return;
    timer = Math.max(0.25, 0.8 - s.score * 0.02);
    push({ bad: -1, score: s.score + 1 });
  });
  const offFixed = ctx.net.onEvent('rack.fix', () => ctx.sfx('fix'));

  return {
    /** Host loop — call every frame. */
    update(dt: number) {
      if (!ctx.net.isHost || !s.on) return;
      timer -= dt;
      if (timer > 0) return;
      if (s.bad < 0) {
        // spawn a failure; more players → faster
        const n = Math.max(1, ctx.net.playersIn('room').length);
        timer = Math.max(0.9, 2.3 - s.score * 0.07) / Math.sqrt(n);
        push({ bad: (Math.random() * units.length) | 0 });
        ctx.net.event('rack.alarm');
      } else {
        const lives = s.lives - 1;
        timer = 0.5;
        push({ bad: -1, lives, on: lives > 0 });
        ctx.net.event('rack.miss');
      }
    },
    minigame(): Minigame {
      return {
        id: 'rack',
        start() {
          playing = true;
          if (!s.on) ctx.net.event('rack.start');
          ctx.hud.toast(ctx.net.online ? t('g.coop') : t('g.quit'));
          paint();
        },
        action(a) {
          if (a === 'use' && !s.on) { ctx.net.event('rack.start'); return true; }
          return false;
        },
        aimHit(obj) {
          const i = obj.userData.unit as number | undefined;
          if (i === undefined) return;
          if (i === s.bad) ctx.net.event('rack.fix', i);
          else ctx.sfx('bad');
        },
        stop() { playing = false; },
      };
    },
    dispose() { offState(); offStart(); offFix(); offFixed(); },
  };
}
