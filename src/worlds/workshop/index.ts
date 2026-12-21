/**
 * Workshop («Мастерская»): a hall in the city with three miniatures. Walk up to one + E: the editor of
 * that kind opens (race tracks, plane ring courses, laser puzzles). Tracks and rings are raced in the
 * city (PLAY hands the level over, the city brings you back here after the finish); laser puzzles are
 * played right here in the lab at the back of the hall.
 */
import * as THREE from 'three';
import type { Interactable, World, WorldFactory } from '@/game/types';
import { t } from '@/i18n';
import { workshopSpot } from '../city/shops';
import { openWorkshop } from './editor';
import { LaserLab } from './lab';
import { buildWorkshop, HALL, PLINTHS } from './layout';
import { PLAY, PREMADE, type AnyLevel, type Level, type LevelKind } from './levels';

const factory: WorldFactory = (ctx) => {
  const L = buildWorkshop();
  const lab = new LaserLab(ctx, L.root);
  if (!lab.level) lab.load(PREMADE.find((l) => l.kind === 'laser') as Level<'laser'>);

  const play = (lv: AnyLevel) => {
    if (lv.kind === 'laser') {
      lab.load(lv as Level<'laser'>);
      ctx.player.pos.set(0, 0, -1.6);
      ctx.player.yaw = 0;
      return;
    }
    PLAY.level = lv;
    PLAY.back = true;
    ctx.goTo('city');
  };
  const open = (kind: LevelKind) => openWorkshop(ctx, kind, { play });

  const out = () => {
    const w = workshopSpot();
    ctx.goTo('city', { x: w.door.x + w.n.x * 2.6, z: w.door.z + w.n.z * 2.6, yaw: Math.atan2(-w.n.x, -w.n.z) });
  };
  const its: Interactable[] = [
    ...PLINTHS.map((p): Interactable => ({
      id: 'ws.' + p.kind, radius: 2.6, at: new THREE.Vector3(p.x, 1.3, p.z),
      label: () => t(('ws.open.' + p.kind) as never),
      use: () => { ctx.sfx('ui'); open(p.kind); },
    })),
    { id: 'ws.exit', radius: 2.6, noAim: true, at: new THREE.Vector3(0, 1.4, HALL.z - 0.4), label: () => t('ws.exit'), use: () => { ctx.sfx('door'); out(); } },
    ...lab.interactables,
  ];

  // back from a race: reopen the editor list of that kind
  const ret = PLAY.ret;
  PLAY.ret = null;
  let retT = ret ? 0.6 : -1;
  if (!ret) ctx.hud.toast(t('ws.hello'), false, 6000);

  const world: World = {
    id: 'workshop',
    root: L.root,
    collision: L.col,
    spawn: ret ? { x: ret.kind === 'track' ? -7 : 0, z: 6.4, yaw: 0 } : { x: 0, z: HALL.z - 2, yaw: 0 },
    env: { background: 0x16121f, envIntensity: 0.5, grade: 'room' },
    interactables: its,
    music: 'room',
    update(dt, time) {
      L.tick(time, dt);
      lab.update(dt, time);
      if (retT >= 0 && (retT -= dt) < 0 && ret) open(ret.kind);
    },
    dev: {
      'Трасса: холмы': () => play(PREMADE[0]),
      'Кольца: крыши': () => play(PREMADE[2]),
    },
    dispose() { lab.dispose(); },
  };
  return world;
};
export default factory;
