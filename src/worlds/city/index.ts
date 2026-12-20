/** Foggy daytime city (turns dark during the dog ambush): on foot or by car, ambient traffic, story missions, portal home. */
import * as THREE from 'three';
import { t } from '@/i18n';
import { tapeSpot } from '@/game/tapes';
import { makeCar, Vehicle } from '@/game/props/car';
import type { World, WorldFactory } from '@/game/types';
import { cityHit } from './gen';
import { buildCity } from './layout';
import { CityMissions } from './missions';
import { Traffic } from './traffic';

const DAY = { fog: 0xa6b4c6, bg: 0xa6b4c6, hemi: 0xe4ecf6, ground: 0x5e5c58 };
const DARK = { fog: 0x52123a, bg: 0x52123a, hemi: 0xc0508e, ground: 0x2a0a18 };

const factory: WorldFactory = (ctx) => {
  const C = buildCity();
  const { player, input, engine, hud } = ctx;
  const car = new Vehicle(makeCar(0xb03030, { lights: true }));
  car.x = 3; car.z = 1.1; car.heading = -Math.PI / 2;
  C.root.add(car.mesh.root);
  car.step(0, 0, 0, false, () => false);
  const traffic = new Traffic(C.root);
  // golden cassette on a far crossroads, marked by a beam over the roofs
  const tapeAt = new THREE.Vector3();
  const tape = tapeSpot(ctx, 'city', C.root, new THREE.Vector3(-60, 1.1, -120), { scale: 3, beam: true, from: () => (inCar ? tapeAt.set(car.x, 1, car.z) : tapeAt.set(player.pos.x, player.pos.y + 0.9, player.pos.z)) });
  let inCar = false;
  // a glitching sidewalk tile: step on it and you fall into the backrooms (classic secret)
  const glitch = (() => {
    let gx = 9, gz = 8;
    for (let k = 0; k < 400; k++) { const x = -14 + ((k * 7.31) % 28), z = -2 + ((k * 3.77) % 16); if (Math.hypot(x, z - 0.5) >= 6 && !cityHit(x, z, 0.8)) { gx = x; gz = z; break; } }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ color: 0xc9b45a, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(gx, 0.03, gz);
    C.root.add(m);
    return m;
  })();
  let nitro = 3; // seconds of boost available
  const camPos = new THREE.Vector3(0, 6, 10);
  const remoteCars = new Map<THREE.Object3D, THREE.Group>();

  let night = false;
  const setMood = (dark: boolean) => {
    night = dark;
    const m = dark ? DARK : DAY;
    const sc = engine.scene;
    (sc.fog as THREE.FogExp2 | null)?.color.setHex(m.fog);
    if (sc.fog) (sc.fog as THREE.FogExp2).density = dark ? 0.024 : 0.012;
    sc.background = new THREE.Color(m.bg);
    C.hemi.color.setHex(m.hemi);
    C.hemi.groundColor.setHex(m.ground);
    C.setNight(dark);
    engine.grade.set(dark ? 'cityNight' : 'city', false);
  };
  const missions = new CityMissions(ctx, C.root, setMood);

  const enter = () => {
    inCar = true;
    player.mount = 'car';
    player.avatar.sit(true);
    ctx.sfx('door');
    hud.toast(t('ci.drive'), false, 5000);
    missions.begin();
  };
  const exit = () => {
    const s = Math.sin(car.heading), c = Math.cos(car.heading);
    for (const side of [1, -1, 0]) {
      const x = car.x + c * 2.2 * side + (side === 0 ? s * 3 : 0), z = car.z - s * 2.2 * side + (side === 0 ? c * 3 : 0);
      if (!cityHit(x, z, 0.4)) { player.pos.set(x, 0, z); break; }
    }
    player.yaw = car.heading;
    inCar = false;
    player.mount = '';
    player.avatar.sit(false);
    car.speed = 0;
    ctx.sfx('door');
  };

  const offKeys = (() => {
    const kd = (e: KeyboardEvent) => {
      if (!inCar || input.blocked) return;
      if (e.code === 'KeyH' && !e.repeat) { ctx.sfx('horn'); ctx.net.event('city.horn'); }
    };
    addEventListener('keydown', kd);
    return () => removeEventListener('keydown', kd);
  })();

  const update = (dt: number, time: number) => {
    let px = player.pos.x, pz = player.pos.z;
    if (inCar) {
      const mv = input.move;
      if (input.run && nitro > 0) { car.nitro = 0.1; nitro -= dt; } else nitro = Math.min(3, nitro + dt * 0.25);
      const crashed = car.step(dt, mv.y, -mv.x, input.held('Space'), (x, z) => cityHit(x, z, 0.1));
      if (crashed) { ctx.sfx('thud'); }
      const hitCar = traffic.hit(car.x, car.z, 3);
      if (hitCar && Math.abs(car.speed) > 3) { car.speed *= -0.4; ctx.sfx('thud'); }
      px = car.x; pz = car.z;
      // seat the avatar
      const seat = new THREE.Vector3(-0.4, 0.42, 0.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), car.heading);
      player.pos.set(car.x + seat.x, seat.y, car.z + seat.z);
      player.yaw = car.heading;
      player.avatar.root.position.copy(player.pos);
      player.avatar.root.rotation.y = car.heading;
      player.avatar.root.visible = true;
      player.avatar.update(dt);
      // chase camera (mouse orbits a bit)
      input.consumeLook();
      const back = new THREE.Vector3(0, 3.2, 8.5 + Math.abs(car.speed) * 0.08).applyAxisAngle(new THREE.Vector3(0, 1, 0), car.heading);
      camPos.lerp(back.add(new THREE.Vector3(car.x, 0, car.z)), Math.min(1, dt * 5));
      engine.camera.position.copy(camPos);
      engine.camera.lookAt(car.x, 1.2, car.z);
      engine.camera.fov += (72 + Math.abs(car.speed) * 0.5 + (car.nitro > 0 ? 8 : 0) - engine.camera.fov) * Math.min(1, dt * 3);
      engine.camera.updateProjectionMatrix();
      hud.prompt(null);
    } else if (Math.hypot(px, pz + 4.5) < 1.1) {
      ctx.goTo('room', { x: -1.6, z: 1.0, yaw: 0 });
    }
    C.stream(px, pz);
    C.tick(time);
    tape.update(time);
    (glitch.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.25 * Math.sin(time * 13) * Math.sin(time * 3.1);
    if (!inCar && Math.hypot(player.pos.x - glitch.position.x, player.pos.z - glitch.position.z) < 0.5) { glitch.position.y = -99; ctx.sfx('whoosh'); ctx.goTo('backrooms'); }
    traffic.update(dt, px, pz, [{ x: car.x, z: car.z }, { x: player.pos.x, z: player.pos.z }]);
    (C.portalPlane.material as THREE.MeshBasicMaterial).opacity = 0.4 + Math.sin(time * 3) * 0.12;
    const target = missions.update(dt, time, car, inCar);
    if (target) {
      const yaw = inCar ? car.heading : player.yaw;
      const ang = Math.atan2(-(target.x - px), -(target.z - pz)) - yaw;
      hud.compass(-Math.atan2(Math.sin(ang), Math.cos(ang)), `${target.label} · ${Math.round(Math.hypot(target.x - px, target.z - pz))} m`);
    } else hud.compass(null);
    // remote players driving get a car under them
    const roots = new Set(ctx.net.remoteRoots('city', 'car'));
    for (const [rt, m] of remoteCars) if (!roots.has(rt)) { rt.remove(m); remoteCars.delete(rt); }
    for (const rt of roots) if (!remoteCars.has(rt)) {
      const m = makeCar(0x3a6ad0).root;
      m.position.set(0.4, -0.42, -0.1);
      rt.add(m);
      remoteCars.set(rt, m);
    }
  };

  const offHorn = ctx.net.onEvent('city.horn', (_d, from) => from !== ctx.net.myId && ctx.sfx('horn'));
  setMood(missions.stage === 'dogs');

  const world: World = {
    id: 'city',
    root: C.root,
    collision: C.col,
    spawn: { x: 0, z: -1.5, yaw: Math.PI },
    env: { background: DAY.bg, fog: { color: DAY.fog, density: 0.012 }, envIntensity: 0.6, grade: missions.stage === 'dogs' ? 'cityNight' : 'city' },
    interactables: [
      {
        id: 'car', label: () => (inCar ? t('ci.exit') : t('ci.car')), at: car.mesh.root.position, radius: 3.6, noAim: true,
        use: () => (inCar ? exit() : enter()),
      },
    ],
    get customControl() {
      return inCar;
    },
    get music() {
      return night ? 'night' as const : 'city' as const;
    },
    update,
    dispose() {
      offKeys();
      offHorn();
      missions.dispose();
      traffic.dispose();
      for (const [rt, m] of remoteCars) rt.remove(m);
      hud.compass(null);
      player.avatar.sit(false);
    },
  };
  return world;
};
export default factory;
