/**
 * Melody memory on four floor pads. Pad flashes are broadcast so other players
 * in the room see and hear the round.
 */
import type * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import { bestScore } from '@/engine/Save';
import { t } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';

const NOTES = [262, 330, 392, 523];

/** Shared pad flasher: call once per world, returns `flash(i)`. */
export function padFlasher(ctx: WorldContext, pads: THREE.Mesh[]) {
  const local = (i: number) => {
    const m = pads[i].material as THREE.MeshStandardMaterial;
    m.emissiveIntensity = 3;
    Audio.tone(NOTES[i]);
    setTimeout(() => (m.emissiveIntensity = 0.15), 300);
  };
  const off = ctx.net.onEvent('room.pad', (d, from) => from !== ctx.net.myId && local(d as number));
  return {
    flash(i: number) {
      local(i);
      ctx.net.event('room.pad', i);
    },
    dispose: off,
  };
}

export function simon(ctx: WorldContext, flash: (i: number) => void, padAt: (i: number) => boolean, onScore?: (n: number) => void): Minigame {
  let seq: number[] = [], pos = 0, locked = true, timers: number[] = [], over = false, lastPad = -1, alive = false;
  const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));
  const round = () => {
    seq.push((Math.random() * 4) | 0);
    pos = 0;
    locked = true;
    ctx.hud.status(t('g.listen'));
    seq.forEach((p, i) => later(() => flash(p), 900 + i * 550));
    later(() => { locked = false; ctx.hud.status(t('g.yourTurn', { n: seq.length })); }, 900 + seq.length * 550);
  };
  const press = (i: number) => {
    if (locked || over) return;
    flash(i);
    if (i !== seq[pos]) {
      over = true;
      locked = true;
      ctx.sfx('bad');
      const n = seq.length - 1;
      const b = bestScore('simon', n);
      onScore?.(n);
      ctx.hud.status(t('g.over', { n }) + (b.isNew ? ' · ' + t('g.newBest') : ''));
      return;
    }
    pos++;
    if (pos === seq.length) {
      locked = true;
      ctx.hud.status(t('g.correct'));
      later(round, 900);
    }
  };
  const begin = () => {
    timers.forEach(clearTimeout);
    timers = [];
    seq = [];
    over = false;
    round();
  };
  return {
    id: 'simon',
    music: null,
    start() { alive = true; begin(); },
    action(a) {
      if (a === 'use') {
        if (over) { begin(); return true; }
        // stepping on pads is the main input; E also presses the pad you stand on
        for (let i = 0; i < 4; i++) if (padAt(i)) { press(i); return true; }
        return true;
      }
      return false;
    },
    update() {
      if (!alive) return;
      let on = -1;
      for (let i = 0; i < 4; i++) if (padAt(i)) on = i;
      if (on !== lastPad && on >= 0) press(on);
      lastPad = on;
    },
    stop() {
      alive = false;
      timers.forEach(clearTimeout);
      timers = [];
    },
  };
}
