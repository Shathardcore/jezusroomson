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
import { makeDragon } from '@/game/props/dragon';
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
  const tape = tapeSpot(ctx, 'flight', F.root, new THREE.Vector3(-22, Math.max(30, terrainH(-22, -52) + 8), -52), { scale: 9, from: () => dragonAt.set(x, y, z) });
  // other players' dragons follow their avatars
  const mounts = new Map<THREE.Object3D, THREE.Group>();

  let x = 1.4, y = 3, z = -6, yaw = 0, pitch = 0.15, roll = 0, spd = 0, time = 0, idx = 0, done = false, doneT = 0, missT = 0;
  const fwd = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const camPos = new THREE.Vector3(1.4, 8, 3);
  const camLook = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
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
    if (a === 'use' || a === 'jump') spd = Math.max(spd, 24);
  });
  const home = () => ctx.goTo('room', { x: 1.4, z: -1.8, yaw: Math.PI });

  const update = (dt: number, tt: number) => {
    // ---- controls (keyboard, touch joystick, gamepad, mouse) ----
    const mv = input.move;
    const [mx, my] = input.consumeLook();
    // keys: W dives, S climbs (as in the classic game); mouse: up = climb
    const st = THREE.MathUtils.clamp(-mv.x - mx * 0.01, -1.5, 1.5);
    const inv = input.invertFlight ? -1 : 1;
    pitch = THREE.MathUtils.clamp(pitch - inv * (mv.y * 1.1 * dt + my * 0.0025), -1.2, 1.2);
    roll += (st * 0.95 - roll) * Math.min(1, dt * 3.5);
    yaw += (roll * 1.25 + st * 0.3) * dt;
    const target = 18 + (input.run ? -8 : 0) + (spd > 22 ? 6 : 0);
    spd += (target - spd) * Math.min(1, dt * 1.5);
    const cp = Math.cos(pitch);
    fwd.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    prev.set(x, y, z);
    x += fwd.x * spd * dt;
    y += fwd.y * spd * dt;
    z += fwd.z * spd * dt;
    const ground = terrainH(x, z) + 2.2;
    if (y < ground) { y = ground; if (pitch < 0) pitch += dt * 1.5; }
    if (y > 120) { y = 120; if (pitch > 0) pitch -= dt * 1.2; }
    const rr = Math.hypot(x, z);
    if (rr > 240) { x *= 240 / rr; z *= 240 / rr; }
    dragon.root.position.set(x, y, z);
    dragon.root.rotation.set(pitch, yaw, roll, 'YXZ');
    dragon.flap(tt, THREE.MathUtils.clamp(-fwd.y * 2 + 0.4, 0, 1));
    // rider
    q.setFromEuler(e.set(pitch, yaw, roll));
    const seat = dragon.seat.clone().applyQuaternion(q).add(dragon.root.position);
    player.pos.copy(seat);
    player.yaw = yaw;
    player.pitch = pitch;
    player.avatar.root.position.copy(seat);
    player.avatar.root.quaternion.copy(q);
    player.avatar.update(dt);
    // chase camera
    const back = new THREE.Vector3(0, 3.6, 10).applyQuaternion(new THREE.Quaternion().setFromEuler(e.set(pitch * 0.5, yaw, 0)));
    camPos.lerp(back.add(dragon.root.position), Math.min(1, dt * 4));
    camLook.lerp(fwd.clone().multiplyScalar(6).add(dragon.root.position), Math.min(1, dt * 6));
    // keep the chase camera out of the home house and above the snow
    if (Math.abs(camPos.x) < 5.2 && Math.abs(camPos.z) < 4.4) camPos.y = Math.max(camPos.y, 7.4);
    camPos.y = Math.max(camPos.y, terrainH(camPos.x, camPos.z) + 2.5);
    engine.camera.position.copy(camPos);
    engine.camera.lookAt(camLook);
    engine.camera.rotateZ(-roll * 0.25);
    engine.camera.fov += (70 + (spd - 18) * 0.8 - engine.camera.fov) * Math.min(1, dt * 3);
    engine.camera.updateProjectionMatrix();

    F.tick(tt, engine.camera.position, dt);
    tape.update(tt);

    // ---- rings ----
    if (!done) {
      time += dt;
      hud.status(`${t('fl.ring', { n: idx, total: F.rings.length })} · ${t('fl.time', { s: fmt(time) })}`);
      const r = F.rings[idx];
      r.grp.scale.setScalar(ringK * (1 + 0.06 * Math.sin(tt * 5)));
      const d1 = new THREE.Vector3(x, y, z).sub(r.pos).dot(r.n);
      const d0 = prev.clone().sub(r.pos).dot(r.n);
      if (Math.sign(d0) !== Math.sign(d1)) {
        const lat = new THREE.Vector3(x, y, z).sub(r.pos).addScaledVector(r.n, -d1).length();
        if (lat < 5.8 * ringK) {
          r.grp.scale.setScalar(ringK);
          idx++;
          ctx.sfx('pickup');
          spd = 30;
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
    for (const [rt, d] of mounts) if (!roots.has(rt)) { rt.remove(d); mounts.delete(rt); }
    for (const rt of roots) {
      let d = mounts.get(rt);
      if (!d) {
        const md = makeDragon(0x3a2f4a, 0xb08a60, 0x2a5a8a);
        d = md.root;
        d.position.copy(md.seat).negate();
        rt.add(d);
        mounts.set(rt, d);
      }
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
      for (const [rt, d] of mounts) rt.remove(d);
      player.avatar.sit(false);
      player.avatar.root.quaternion.identity();
      hud.status('');
      engine.camera.fov = Save.get('fov', 72);
    },
  };
  return world;
};
export default factory;
