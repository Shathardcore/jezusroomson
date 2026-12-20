/**
 * Desert island epilogue: crashed plane, a castaway with the last orange. Throwing the
 * orange into the sea wakes the megalodon, which swallows the island → THE END.
 * The ending is a net event, so everybody on the island watches it together.
 */
import { megalodon } from '@/minigames/megalodon';
import * as THREE from 'three';
import { tapeSpot } from '@/game/tapes';
import { box, cyl, mat, rng, sphere } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { makeWater } from '@/engine/water';
import { t, type Key } from '@/i18n';
import { Avatar } from '@/game/Avatar';
import { ITEMS, type ItemId } from '@/game/items';
import type { World, WorldFactory } from '@/game/types';
import { MOUTH_LOCAL, SHARK_SCALE, leapHeight, makeShark } from './shark';

const MAN = new THREE.Vector3(2.2, 0, -1.2);
const PLANE = { x: -6, z: -3 };
/** Quest flags cleared by "Play again" (outfits and achievements stay). */
const QUEST_FLAGS = ['room.cat0', 'room.cat1', 'room.window', 'city.catsDone'];

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const land = new THREE.Group();
  const tape = tapeSpot(ctx, 'island', land, new THREE.Vector3(-10.2, 0.55, 2.4), { scale: 1.8, beam: true });
  root.add(land);
  const L = { parent: land };
  const r = rng(9);

  // ---- sea, sand, sun ----
  const sea = makeWater(700, 700, { color: 0x0f5f9a, repeat: 90, emissive: 0x02182a });
  sea.mesh.position.y = -0.7;
  root.add(sea.mesh);
  cyl(14.8, 15.4, 0.12, mat(0x7fd8e8, { roughness: 0.3, transparent: true, opacity: 0.7 }), { ...L, y: -0.64 }, 64); // shallows
  cyl(12, 13.6, 1.4, mat(0xd9bd7a, { roughness: 0.95 }), { ...L, y: -0.7 }, 64);
  for (let i = 0; i < 30; i++) {
    const a = r() * Math.PI * 2, d = r() * 11;
    sphere(0.05 + r() * 0.08, mat(i % 3 ? 0xf4e8d0 : 0xf2a7a0, { roughness: 0.6 }), { ...L, x: Math.cos(a) * d, y: 0.02, z: Math.sin(a) * d }, 8).scale.y = 0.4;
  }
  const sun = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false, toneMapped: false }));
  sun.position.set(70, 55, -110);
  root.add(sun);
  const sunL = new THREE.DirectionalLight(0xfff0d0, 2.2);
  sunL.position.set(35, 40, -30);
  sunL.castShadow = true;
  sunL.shadow.mapSize.set(2048, 2048);
  Object.assign(sunL.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 120 });
  root.add(sunL);
  root.add(new THREE.HemisphereLight(0x9fd0ff, 0xc8b27a, 0.55));

  // ---- palms ----
  const trunkM = mat(0x8a6a3a, { roughness: 0.9 }), leafM = mat(0x3f9a4a, { roughness: 0.7, side: THREE.DoubleSide });
  const palm = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    land.add(g);
    for (let i = 0; i < 6; i++) cyl(0.2 * s - i * 0.012, 0.24 * s - i * 0.012, 0.8 * s, trunkM, { parent: g, x: i * 0.06 * s, y: 0.4 * s + i * 0.78 * s, rz: -0.05 }, 10);
    const top = new THREE.Group();
    top.position.set(0.36 * s, 4.7 * s, 0);
    g.add(top);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.7 * s, 2.6 * s), leafM);
      leaf.geometry.translate(0, 1.3 * s, 0);
      leaf.rotation.set(1.05, (i / 7) * Math.PI * 2, 0, 'YXZ');
      leaf.castShadow = true;
      top.add(leaf);
    }
    for (let i = 0; i < 3; i++) sphere(0.16 * s, mat(0x5a3a1a), { parent: top, x: Math.cos(i * 2) * 0.2, y: -0.15, z: Math.sin(i * 2) * 0.2 }, 10);
    return top;
  };
  const tops = [palm(5.5, 3.5, 1), palm(-2.5, 6.5, 0.85), palm(7.5, -4.5, 1.1), palm(-8.5, 4, 0.9)];

  // ---- crashed plane + smoke ----
  const planeG = new THREE.Group();
  planeG.position.set(PLANE.x, 0, PLANE.z);
  planeG.rotation.set(0, 1.3, 0.08);
  land.add(planeG);
  const hull = mat(0xd8d8e0, { roughness: 0.45, metalness: 0.4 }), burnt = mat(0x3a3a40, { roughness: 0.9 });
  cyl(0.9, 0.9, 6.5, hull, { parent: planeG, y: 0.8, rx: Math.PI / 2 }, 20);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.9, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), hull);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.8, 3.25);
  planeG.add(nose);
  box(7, 0.14, 1.3, hull, { parent: planeG, x: 1, y: 0.55, z: 0.4, rz: -0.15 });
  box(2.2, 0.14, 1.2, burnt, { parent: planeG, x: -3.2, y: 0.25, z: 0.6, rz: 0.4, ry: 0.4 }); // broken wing
  box(0.14, 1.6, 1.1, hull, { parent: planeG, y: 1.7, z: -3.1 });
  box(2.2, 0.1, 0.8, hull, { parent: planeG, y: 1.0, z: -3.1 });
  for (let i = 0; i < 5; i++) box(0.4, 0.3, 0.05, mat(0x223344, { roughness: 0.1, metalness: 0.5 }), { parent: planeG, x: 0.89, y: 1.1, z: 2 - i * 0.9, ry: Math.PI / 2, shadow: false });
  const eng = cyl(0.5, 0.5, 1.5, burnt, { ...L, x: 3, y: 0.4, z: 4, rz: Math.PI / 2, ry: 0.6 }, 16);
  eng.castShadow = true;
  for (let i = 0; i < 6; i++) box(0.5 + i * 0.15, 0.1, 0.4, i % 2 ? hull : burnt, { ...L, x: -3 - r() * 6, y: 0.05, z: -1 - r() * 6, ry: i });
  const smokeM = Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial({ color: 0x666a70, transparent: true, opacity: 0.25, depthWrite: false }));
  const smoke = smokeM.map((m, i) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 8), m);
    s.userData.o = i / smokeM.length;
    land.add(s);
    return s;
  });
  // campfire + SOS stones
  for (let i = 0; i < 8; i++) sphere(0.14, mat(0x777777), { ...L, x: MAN.x + 1.2 + Math.cos(i * 0.8) * 0.4, y: 0.05, z: MAN.z + 0.9 + Math.sin(i * 0.8) * 0.4 }, 8);
  const fire = new THREE.PointLight(0xff8a3a, 2, 6);
  fire.position.set(MAN.x + 1.2, 0.5, MAN.z + 0.9);
  land.add(fire);
  const sosM = mat(0x8a8a8a, { roughness: 0.9 });
  [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [2, 4]].forEach(([a, b], i) =>
    sphere(0.16, sosM, { ...L, x: 4 + a * 0.35 + (i > 20 ? 1 : 0), y: 0.04, z: 6.5 - b * 0.35 }, 8));

  // ---- castaway ----
  const man = new Avatar({ id: 'man', name: '', shirt: 0xf2e6c8, pants: 0x3a6a8a, skin: 0xc98a5a, hair: 0x6a6a6a, shoes: 0xc98a5a, hat: 'cap', hatColor: 0xff9a1f }, '');
  man.root.position.copy(MAN);
  man.root.rotation.y = -0.3 + Math.PI;
  man.sit(true);
  land.add(man.root);
  cyl(0.35, 0.4, 0.4, trunkM, { ...L, x: MAN.x, y: 0.2, z: MAN.z - 0.05, rz: Math.PI / 2 }, 12); // log seat
  let talk = 0;
  const say = (k: number) => {
    const line = t(`is.m${Math.min(k, 4)}` as Key);
    man.say(line, 4.2);
    ctx.hud.toast(line, false, 4200);
  };

  // ---- ending ----
  const { shark, jaw } = makeShark();
  root.add(shark);
  const orange = sphere(0.16, mat(0xff9a1f, { emissive: 0x803000, emissiveIntensity: 0.5 }), { parent: root }, 14);
  orange.visible = false;
  const splash = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.8, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  splash.rotation.x = -Math.PI / 2;
  splash.visible = false;
  root.add(splash);

  let endT = -1;
  const F: Record<string, boolean> = {};
  const from = new THREE.Vector3(), to = new THREE.Vector3(), look = new THREE.Vector3(), off = new THREE.Vector3(), eye = new THREE.Vector3();
  const side = new THREE.Vector3(46, 10, 26);
  const cam = ctx.engine.camera;
  const startEnd = (d: unknown) => {
    if (endT >= 0) return;
    const { x, z } = d as { x: number; z: number };
    const rr = Math.hypot(x, z) || 1;
    from.set(x, 1.4, z);
    to.set((x / rr) * (rr + 9), -0.65, (z / rr) * (rr + 9));
    look.copy(to);
    orange.position.copy(from);
    orange.visible = true;
    endT = 0;
    ctx.player.frozen = true;
    ctx.hud.prompt(null);
    ctx.sfx('whoosh');
  };
  const offs = [ctx.net.onEvent('isl.end', startEnd)];

  // THE END overlay (DOM, removed on dispose)
  const endEl = document.createElement('div');
  endEl.style.cssText = 'position:fixed;inset:0;z-index:90;background:#000;display:grid;place-content:center;justify-items:center;gap:28px;opacity:0;pointer-events:none;transition:opacity 1.8s ease;color:#fff;text-align:center;font-family:inherit';
  const title = document.createElement('div');
  title.textContent = t('end.title');
  title.style.cssText = 'font-size:clamp(56px,15vw,170px);font-weight:700;letter-spacing:.14em;text-indent:.14em;line-height:1';
  const sub = document.createElement('div');
  sub.style.cssText = 'opacity:.7;font-size:16px';
  const again = document.createElement('button');
  again.textContent = t('end.again');
  again.style.cssText = 'font:inherit;font-size:17px;font-weight:700;padding:12px 26px;border-radius:14px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff;cursor:pointer';
  again.addEventListener('click', () => {
    (Object.keys(ITEMS) as ItemId[]).forEach((id) => ctx.items.take(id));
    QUEST_FLAGS.forEach((f) => ctx.flag(f, false));
    endEl.style.opacity = '0';
    endEl.style.pointerEvents = 'none';
    ctx.player.frozen = false;
    ctx.input.lock();
    ctx.goTo('room', { x: 0.4, z: 1.6, yaw: 0 });
  });
  const resist = document.createElement('button');
  resist.textContent = t('end.resist');
  resist.style.cssText = again.style.cssText + ';background:#ff7a8a;color:#2a0510;border:0';
  resist.addEventListener('click', () => {
    endEl.style.opacity = '0';
    endEl.style.pointerEvents = 'none';
    ctx.startMinigame(megalodon(ctx));
  });
  endEl.append(title, sub, resist, again);
  document.body.appendChild(endEl);
  const showEnd = () => {
    const first = !ctx.flag('story.end');
    ctx.flag('story.end', true);
    sub.textContent = first ? t('end.unlock') : '';
    ctx.input.unlock();
    endEl.style.opacity = '1';
    endEl.style.pointerEvents = 'auto';
  };

  const endStep = (dt: number) => {
    endT += dt;
    const T = endT;
    eye.set(ctx.player.pos.x, 1.6 + ctx.player.pos.y, ctx.player.pos.z);
    if (T < 1.1) {
      const u = T / 1.1;
      orange.position.lerpVectors(from, to, u);
      orange.position.y += 3 * Math.sin(Math.PI * u);
      cam.position.copy(eye);
      cam.lookAt(orange.position);
      return;
    }
    if (!F.sp) { F.sp = true; orange.visible = false; splash.position.copy(to); splash.visible = true; ctx.sfx('water'); }
    const k0 = T - 1.1;
    splash.scale.setScalar(1 + k0 * 5);
    (splash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - k0 * 0.7);
    if (k0 > 1.2) splash.visible = false;
    const tgt = new THREE.Vector3(0, 4, 0);
    if (T >= 1.4 && T < 4.4) {
      if (!F.fin) { F.fin = true; shark.visible = true; jaw.rotation.x = 0; ctx.hud.toast(t('is.deep'), false, 2600); ctx.sfx('roar'); }
      const a = (T - 4.4) * 0.85;
      shark.position.set(Math.sin(a) * 38, -7.5, -Math.cos(a) * 38);
      shark.rotation.set(0, Math.atan2(Math.cos(a), Math.sin(a)), 0);
      tgt.set(shark.position.x, 3, shark.position.z);
    } else if (T >= 4.4 && T < 8) {
      const u = (T - 4.4) / 3.6;
      if (!F.lp) { F.lp = true; ctx.sfx('roar'); ctx.sfx('boom'); }
      const hy = leapHeight(u), hz = -45 + 72 * u, hy2 = leapHeight(Math.min(1, u + 0.012)), hz2 = -45 + 72 * (u + 0.012);
      shark.rotation.set(Math.atan2(-(hy2 - hy), hz2 - hz), 0, 0);
      off.copy(MOUTH_LOCAL).multiplyScalar(SHARK_SCALE).applyEuler(shark.rotation);
      shark.position.set(0, hy, hz).sub(off);
      const o = u < 0.1 ? 0 : u < 0.4 ? (u - 0.1) / 0.3 : u < 0.6 ? 1 : Math.max(0, 1 - (u - 0.6) / 0.07);
      jaw.rotation.x = 1.05 * o;
      if (u >= 0.6 && !F.bt) { F.bt = true; ctx.sfx('boom'); ctx.sfx('roar'); }
      const k = Math.min(1, Math.max(0, (u - 0.6) / 0.14));
      if (k > 0) {
        land.scale.setScalar(Math.max(0.02, 1 - k * 0.98));
        land.position.set(0, hy, hz).multiplyScalar(k);
        land.rotation.y = k * 5;
        land.visible = k < 1;
      }
      tgt.set(0, 4, hz * 0.35 - 3);
    } else if (T >= 8) {
      shark.visible = false;
      if (!F.fd) { F.fd = true; ctx.hud.fade(true); ctx.sfx('water'); }
      if (T > 9.8 && !F.end) { F.end = true; showEnd(); }
      return;
    }
    let s = Math.min(1, Math.max(0, (T - 3.4) / 1.2));
    s = s * s * (3 - 2 * s);
    cam.position.copy(eye).lerp(side, s);
    look.lerp(tgt, 1 - Math.exp(-5 * dt));
    cam.lookAt(look);
  };

  // ---- collision ----
  const col = new Collision();
  col.test = (x, z) => Math.hypot(x, z) > 12.3 || Math.hypot(x - PLANE.x, z - PLANE.z) < 3.4 || Math.hypot(x - MAN.x, z - MAN.z) < 0.8;

  const world: World = {
    id: 'island',
    root,
    collision: col,
    spawn: { x: 0, z: 7, yaw: 0 },
    env: { background: 0x4fa8e8, fog: { color: 0x8cc8ee, density: 0.0035 }, envIntensity: 0.35 },
    interactables: [
      {
        id: 'man', label: 'is.talk', at: new THREE.Vector3(MAN.x, 1.1, MAN.z), radius: 3.2,
        enabled: () => endT < 0,
        use: () => {
          ctx.sfx('click');
          say(talk);
          if (talk === 3 && !ctx.items.has('orange')) {
            ctx.items.give('orange');
            setTimeout(() => ctx.items.has('orange') && endT < 0 && ctx.hud.toast(t('is.throwHint'), true, 4000), 4600);
          }
          talk++;
        },
      },
      {
        id: 'throw', label: 'is.throw', at: new THREE.Vector3(), radius: 1e9, noAim: true,
        enabled: () => endT < 0 && ctx.items.has('orange') && Math.hypot(ctx.player.pos.x, ctx.player.pos.z) > 9.8,
        use: () => {
          ctx.items.take('orange');
          ctx.net.event('isl.end', { x: ctx.player.pos.x, z: ctx.player.pos.z });
        },
      },
    ],
    get customControl() { return endT >= 0; },
    update(dt, time) {
      tape.update(time);
      sea.tick(time);
      smoke.forEach((m) => {
        const k = (time * 0.18 + m.userData.o) % 1;
        m.position.set(PLANE.x + 0.7 + k * 2.5, 1.6 + k * 7, PLANE.z + k * 1.2);
        m.scale.setScalar(1 + k * 2.2);
        (m.material as THREE.MeshBasicMaterial).opacity = 0.4 * (1 - k);
      });
      tops.forEach((p, i) => (p.rotation.z = Math.sin(time * 0.8 + i) * 0.05));
      fire.intensity = 2 + Math.sin(time * 13) * 0.4 + Math.sin(time * 7) * 0.3;
      man.update(dt);
      if (endT >= 0) endStep(dt);
    },
    dispose() {
      offs.forEach((f) => f());
      man.dispose();
      endEl.remove();
      ctx.hud.fade(false);
    },
  };
  setTimeout(() => ctx.hud.toast(t('is.wake'), false, 5000), 900);
  return world;
};
export default factory;
