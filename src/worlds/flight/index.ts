/** Dragon flight through rings above the snowy valley. Completing it gives the cellar key. */
import * as THREE from 'three';
import { tapeSpot } from '@/game/tapes';
import { Cycle } from '@/game/cycle';

const NG_TRACKS: [number, number, number][][] = [
  [[-6, 9, -34], [14, 7, -58], [-10, 13, -82], [-36, 20, -70], [-50, 14, -40], [-38, 9, -10], [-12, 16, 10], [18, 24, 0], [34, 14, -26]],
  [[6, 7, -30], [-8, 19, -48], [10, 9, -64], [-14, 27, -74], [-34, 11, -58], [-30, 31, -30], [-8, 9, -16], [16, 28, -8], [30, 13, -34]],
];
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import { makeDragon, type Dragon } from '@/game/props/dragon';
import { DragonRide } from '@/game/props/dragonRide';
import type { World, WorldFactory } from '@/game/types';
import { buildFlight, terrainH } from './layout';

const fmt = (s: number) => s.toFixed(1) + ' s';

const factory: WorldFactory = (ctx) => {
  const F = buildFlight();
  const { player, input, engine, hud } = ctx;
  const dragon = makeDragon();
  F.root.add(dragon.root);
  // NG+ cycles fly other, tighter tracks (classic round 8)
  const ngL = Cycle.level(), ringK = [1, 0.86, 0.74][ngL];
  if (ngL) {
    const pts = NG_TRACKS[ngL - 1].map(([px, py, pz]) => new THREE.Vector3(px, Math.max(py, terrainH(px, pz) + 7), pz));
    F.rings.forEach((r, i) => {
      const p = pts[i];
      r.grp.position.copy(p);
      if (pts[i + 1]) r.grp.lookAt(pts[i + 1]);
      else r.grp.lookAt(p.clone().multiplyScalar(2).sub(pts[i - 1]));
      r.grp.scale.setScalar(ringK);
      r.pos.copy(p);
      r.n.set(0, 0, 1).applyQuaternion(r.grp.quaternion);
    });
  }
  const dragonAt = new THREE.Vector3();
  const tape = tapeSpot(ctx, 'flight', F.root, new THREE.Vector3(-22, Math.max(30, terrainH(-22, -52) + 8), -52), { scale: 9, from: () => dragonAt.copy(ride.pos) });
  // other players' dragons follow their avatars
  const mounts = new Map<THREE.Object3D, Dragon>();

  const ride = new DragonRide({ floor: (px, pz) => terrainH(px, pz) + 2.2, ceil: 120, center: new THREE.Vector3(), radius: 240 });
  ride.reset(1.4, 3, -6, 0, 0.15);
  let time = 0, idx = 0, done = false, doneT = 0, missT = 0;
  const P = ride.pos;
  const { x, y, z } = P;
  const best = () => Save.get<number>('best.flight', 0);

  const paintRings = () =>
    F.rings.forEach((r, i) => {
      const c = i < idx ? 0x55ff99 : i === idx ? 0xffd24a : i === F.rings.length - 1 ? 0xffb0ff : 0x66e0ff;
      r.m.color.setHex(c);
      r.m.emissive.setHex(c);
      r.m.emissiveIntensity = i === idx ? 3 : i < idx ? 0.6 : 1.4;
      (r.halo.material as THREE.MeshBasicMaterial).color.setHex(c);
      (r.halo.material as THREE.MeshBasicMaterial).opacity = i === idx ? 0.3 : 0.1;
    });
  paintRings();
  hud.toast(t('fl.hint'), false, 6000);
  player.avatar.root.visible = true;
  player.avatar.sit(true);
  player.mount = 'dragon';
  player.avatar.state.speed = 0;

  const unQuit = input.on('action', (a) => {
    if (a === 'quit') home();
    if ((a === 'use' || a === 'jump') && !done && ride.boost()) ctx.sfx('whoosh');
  });
  const home = () => ctx.goTo('room', { x: 1.4, z: -1.8, yaw: Math.PI });

  const update = (dt: number, tt: number) => {
    ride.step(dt, input);
    ride.pose(dragon, player, dt, tt);
    // chase camera, kept out of the home house and above the snow
    ride.camera(engine.camera, dt, (c) => {
      if (Math.abs(c.x) < 5.2 && Math.abs(c.z) < 4.4) c.y = Math.max(c.y, 7.4);
      c.y = Math.max(c.y, terrainH(c.x, c.z) + 2.5);
    });

    F.tick(tt, engine.camera.position, dt);
    tape.update(tt);

    // ---- rings ----
    if (!done) {
      time += dt;
      hud.status(`${t('fl.ring', { n: idx, total: F.rings.length })} · ${t('fl.time', { s: fmt(time) })}`);
      const r = F.rings[idx];
      r.grp.scale.setScalar(ringK * (1 + 0.06 * Math.sin(tt * 5)));
      const d1 = P.clone().sub(r.pos).dot(r.n);
      const d0 = ride.prev.clone().sub(r.pos).dot(r.n);
      if (Math.sign(d0) !== Math.sign(d1)) {
        const lat = P.clone().sub(r.pos).addScaledVector(r.n, -d1).length();
        if (lat < 5.8 * ringK) {
          r.grp.scale.setScalar(ringK);
          idx++;
          ctx.sfx('pickup');
          ride.spd = Math.max(ride.spd, 27);
          paintRings();
          if (idx >= F.rings.length) {
            done = true;
            doneT = 3.5;
            ctx.sfx('flip');
            const b = best();
            if (!b || time < b) { Save.set('best.flight', time); hud.toast('🏆 ' + t('g.newBest') + ' ' + fmt(time), true); }
            hud.status(t('fl.done') + ' ' + t('fl.time', { s: fmt(time) }));
            if (!ctx.items.give('key')) hud.toast(t('fl.done'));
            ctx.net.event('flight.done', time);
          }
        } else if (lat < 15 && missT <= 0) { hud.toast(t('fl.miss'), false, 1400); missT = 2; }
      }
      missT -= dt;
    } else if ((doneT -= dt) <= 0) {
      doneT = 1e9;
      home();
    }

    // remote players: give each of them a dragon
    const roots = new Set(ctx.net.remoteRoots('flight', 'dragon'));
    for (const [rt, d] of mounts) if (!roots.has(rt)) { rt.remove(d.root); mounts.delete(rt); }
    for (const rt of roots) {
      let d = mounts.get(rt);
      if (!d) {
        d = makeDragon(0x3d2f52, 0xb08a60, 0x2a5a8a);
        rt.add(d.root);
        mounts.set(rt, d);
      }
      d.flap(tt, 0.45);
      d.root.position.copy(d.seat).negate();
    }
  };

  const world: World = {
    id: 'flight',
    root: F.root,
    collision: F.col,
    spawn: { x, z, yaw: 0, y },
    env: { background: 0x0b1d3d, fog: { color: 0x34607a, density: 0.0028 }, envIntensity: 0.5 },
    interactables: [],
    customControl: true,
    update,
    dispose() {
      unQuit();
      ride.stopSound();
      for (const [rt, d] of mounts) rt.remove(d.root);
      player.avatar.sit(false);
      player.avatar.root.quaternion.identity();
      hud.status('');
      engine.camera.fov = Save.get('fov', 72);
    },
  };
  return world;
};
export default factory;
