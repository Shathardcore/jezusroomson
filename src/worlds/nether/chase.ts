/**
 * Ghast chase (classic `flightMode === "ghast"`): deflecting a fireball angers the ghasts,
 * a dragon swoops in and you must fly through 9 Nether rings while a pack of ghasts hunts you.
 * Caught within 4.6 m → defeat; all rings + 14 m gap → win (achievement «Теннис с гастом»).
 * Runs inside the nether world: while active the world reports `customControl` and this drives the camera.
 */
import * as THREE from 'three';
import { glow } from '@/engine/build';
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import { makeDragon } from '@/game/props/dragon';
import type { WorldContext } from '@/game/types';

const RING_PTS: [number, number, number][] = [[0, 7, -9], [5, 9, -15], [12, 10, -12], [15, 12, -4], [9, 11, 5], [0, 12, 9], [-10, 10, 4], [-15, 13, -7], [-7, 14, -17]];
const CATCH_T = 1.6;

export function ghastChase(ctx: WorldContext, root: THREE.Object3D, ghastProto: THREE.Object3D, groundH: (x: number, z: number) => number) {
  const { player, input, engine, hud } = ctx;
  const grp = new THREE.Group();
  grp.visible = false;
  root.add(grp);
  const dragon = makeDragon();
  grp.add(dragon.root);
  const rings = RING_PTS.map((p, i) => {
    const g = new THREE.Group();
    g.position.set(...p);
    const nx = RING_PTS[i + 1], pv = RING_PTS[i - 1];
    if (nx) g.lookAt(...nx);
    else g.lookAt(p[0] * 2 - pv[0], p[1] * 2 - pv[1], p[2] * 2 - pv[2]);
    const m = glow(0xffb04a, 2.5).clone() as THREE.MeshStandardMaterial;
    const tor = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.42, 10, 40), m);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(4.2, 1.2, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff7138, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    g.add(tor, halo);
    grp.add(g);
    return { g, m, halo, pos: g.position.clone(), n: new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion) };
  });
  const chasers: THREE.Object3D[] = [];
  for (let i = 0; i < 9; i++) {
    const g = ghastProto.clone(true);
    g.scale.setScalar(0.6);
    grp.add(g);
    chasers.push(g);
  }

  let on = false, phase: 'catch' | 'fly' | 'end' = 'catch', ph = 0, endT = 0, idx = 0, missT = 0;
  let x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, spd = 18, boost = 0;
  const origin = new THREE.Vector3(), from = new THREE.Vector3();
  const fwd = new THREE.Vector3(), prev = new THREE.Vector3(), camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3();

  const paint = () => rings.forEach((r, i) => {
    const c = i < idx ? 0x68ffb0 : i === idx ? 0xffdf63 : 0xff884a;
    r.m.color.setHex(c); r.m.emissive.setHex(c);
    r.m.emissiveIntensity = i === idx ? 3 : i < idx ? 0.5 : 1.4;
    (r.halo.material as THREE.MeshBasicMaterial).color.setHex(c);
    (r.halo.material as THREE.MeshBasicMaterial).opacity = i === idx ? 0.34 : i < idx ? 0.08 : 0.18;
  });

  const stop = (respawn: { x: number; z: number; yaw: number }) => {
    on = false;
    grp.visible = false;
    player.mount = '';
    player.avatar.sit(false);
    player.avatar.root.quaternion.identity();
    player.avatar.root.visible = player.thirdPerson;
    player.pos.set(respawn.x, groundH(respawn.x, respawn.z), respawn.z);
    player.yaw = respawn.yaw;
    player.pitch = 0;
    player.vy = 0;
    engine.camera.fov = Save.get('fov', 72);
    engine.camera.updateProjectionMatrix();
    hud.status('');
  };

  const unAct = input.on('action', (a) => { if (on && phase === 'fly' && (a === 'use' || a === 'jump')) boost = 1.2; });

  return {
    get active() { return on; },
    start() {
      if (on) return;
      on = true;
      grp.visible = true;
      phase = 'catch'; ph = 0; idx = 0; boost = 0; spd = 18;
      from.copy(player.pos);
      x = player.pos.x; z = player.pos.z; y = Math.max(player.pos.y + 4, 5);
      yaw = Math.atan2(-(RING_PTS[0][0] - x), -(RING_PTS[0][2] - z));
      pitch = 0.1; roll = 0;
      origin.set(x, y, z);
      chasers.forEach((g, i) => {
        const a = (i * Math.PI * 2) / 9;
        g.position.set(x + Math.cos(a) * 6 + Math.sin(yaw) * 20, y + Math.sin(a) * 3 + 2, z + Math.sin(a) * 6 + Math.cos(yaw) * 20);
      });
      paint();
      camPos.copy(engine.camera.position);
      camLook.copy(player.pos);
      player.mount = 'dragon';
      player.avatar.root.visible = true;
      player.avatar.sit(true);
      ctx.sfx('roar');
      hud.toast(t('ne.chase'), true, 3200);
    },
    update(dt: number, tt: number) {
      if (!on) return;
      // ---- dragon swoops in and picks you up ----
      if (phase === 'catch') {
        ph += dt;
        const s = Math.min(1, ph / CATCH_T), k = 1 - (1 - s) * (1 - s);
        dragon.root.position.set(x + Math.sin(yaw) * 20 * (1 - k), y + 9 * (1 - k), z + Math.cos(yaw) * 20 * (1 - k));
        dragon.root.rotation.set(0.3 * (1 - k), yaw, 0, 'YXZ');
        dragon.flap(tt, 1);
        const seat = dragon.seat.clone().applyQuaternion(dragon.root.quaternion).add(dragon.root.position);
        v.copy(from).lerp(seat, s * s);
        player.pos.copy(v);
        player.avatar.root.position.copy(v);
        player.avatar.root.quaternion.copy(dragon.root.quaternion);
        player.avatar.update(dt);
        engine.camera.position.lerp(v.clone().add(new THREE.Vector3(Math.sin(yaw + 0.9) * 11, 6, Math.cos(yaw + 0.9) * 11)), Math.min(1, dt * 3));
        engine.camera.lookAt(v);
        if (s >= 1) {
          phase = 'fly';
          camPos.set(0, 3.6, 10).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(dragon.root.position);
          camLook.copy(dragon.root.position);
          hud.toast(t('ne.chaseGo'), false, 1800);
        }
        return;
      }
      // ---- flying ----
      if (phase === 'fly') {
        const mv = input.move;
        const [mx, my] = input.consumeLook();
        const st = THREE.MathUtils.clamp(-mv.x - mx * 0.01, -1.5, 1.5);
        const inv = input.invertFlight ? -1 : 1;
        pitch = THREE.MathUtils.clamp(pitch - inv * (mv.y * 1.1 * dt + my * 0.0025), -1.1, 1.1);
        roll += (st * 0.95 - roll) * Math.min(1, dt * 3.5);
        yaw += (roll * 1.25 + st * 0.3) * dt;
        boost = Math.max(0, boost - dt);
        const target = 18 + (input.run ? -8 : 0) + (boost > 0 ? 12 : 0);
        spd += (target - spd) * Math.min(1, dt * 1.5);
      } else spd += (14 - spd) * Math.min(1, dt);
      const cp = Math.cos(pitch);
      fwd.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
      prev.set(x, y, z);
      x += fwd.x * spd * dt; y += fwd.y * spd * dt; z += fwd.z * spd * dt;
      const floor = Math.max(1.5, groundH(x, z) + 2);
      if (y < floor) { y = floor; if (pitch < 0) pitch += dt * 1.5; }
      if (y > 16) { y = 16; if (pitch > 0) pitch -= dt * 1.2; }
      const rr = Math.hypot(x - origin.x, z - origin.z);
      if (rr > 82) { x = origin.x + ((x - origin.x) * 82) / rr; z = origin.z + ((z - origin.z) * 82) / rr; }
      dragon.root.position.set(x, y, z);
      dragon.root.rotation.set(pitch, yaw, roll, 'YXZ');
      dragon.flap(tt, THREE.MathUtils.clamp(-fwd.y * 2 + 0.4, 0, 1));
      q.setFromEuler(e.set(pitch, yaw, roll));
      const seat = dragon.seat.clone().applyQuaternion(q).add(dragon.root.position);
      player.pos.copy(seat);
      player.yaw = yaw;
      player.pitch = pitch;
      player.avatar.root.position.copy(seat);
      player.avatar.root.quaternion.copy(q);
      player.avatar.update(dt);
      const back = new THREE.Vector3(0, 3.6, 10).applyQuaternion(new THREE.Quaternion().setFromEuler(e.set(pitch * 0.5, yaw, 0)));
      camPos.lerp(back.add(dragon.root.position), Math.min(1, dt * 4));
      camPos.y = Math.min(17, Math.max(camPos.y, groundH(camPos.x, camPos.z) + 1.5));
      camLook.lerp(fwd.clone().multiplyScalar(6).add(dragon.root.position), Math.min(1, dt * 6));
      engine.camera.position.copy(camPos);
      engine.camera.lookAt(camLook);
      engine.camera.rotateZ(-roll * 0.25);
      engine.camera.fov += (70 + (spd - 18) * 0.8 - engine.camera.fov) * Math.min(1, dt * 3);
      engine.camera.updateProjectionMatrix();

      // ghasts hunt the dragon
      let gap = 1e9;
      chasers.forEach((g, i) => {
        v.copy(dragon.root.position).sub(g.position);
        const d = v.length();
        gap = Math.min(gap, d);
        if (phase === 'fly' && d > 0.001) g.position.addScaledVector(v, ((14.5 + (i % 3) * 0.9) * dt) / d);
        g.lookAt(dragon.root.position);
        g.position.y += Math.sin(tt * 2 + i) * dt * 0.5;
      });
      rings.forEach((r, i) => r.g.scale.setScalar(1 + Math.sin(tt * 3.4 - i * 0.45) * 0.045));

      if (phase === 'end') {
        if ((endT -= dt) <= 0) stop({ x: 0, z: -1.6, yaw: Math.PI });
        return;
      }
      if (gap < 4.6) {
        phase = 'end'; endT = 2.6;
        ctx.sfx('boom');
        hud.status('');
        hud.toast(t('ne.chaseLost'), false, 3500);
        return;
      }
      const r = rings[idx];
      if (r) {
        const d1 = v.set(x, y, z).sub(r.pos).dot(r.n), d0 = prev.clone().sub(r.pos).dot(r.n);
        if (Math.sign(d0) !== Math.sign(d1)) {
          const lat = v.set(x, y, z).sub(r.pos).addScaledVector(r.n, -d1).length();
          if (lat < 5.4) { idx++; paint(); ctx.sfx('pickup'); boost = Math.max(boost, 0.8); }
          else if (lat < 9 && missT <= 0) { hud.toast(t('fl.miss'), false, 1200); missT = 2; }
        }
        missT -= dt;
      }
      const travel = dragon.root.position.distanceTo(origin);
      if (idx < rings.length) hud.status(t('ne.chaseHud', { n: idx, total: rings.length, m: Math.round(gap) }));
      else hud.status(t('ne.chaseGap', { m: Math.round(gap) }));
      if (idx >= rings.length && travel > 30 && gap > 14) {
        phase = 'end'; endT = 2.8;
        ctx.sfx('win');
        ctx.flag('ne.chaseDone', true);
        if (!ctx.flag('ach.ghast')) { ctx.flag('ach.ghast', true); hud.toast('🏆 ' + t('ne.ghastAch'), true, 4000); }
        else hud.toast(t('ne.chaseWin'), true, 3000);
      }
    },
    dispose() { unAct(); if (on) stop({ x: 0, z: -1.6, yaw: Math.PI }); },
  };
}
