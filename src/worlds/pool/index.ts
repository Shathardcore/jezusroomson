/**
 * Pool finale: a glass pavilion hanging over a glowing rift. Credits board, the familiar
 * furniture and a sleeping dog. Jumping into the pool → the dog wakes up → epilogue.
 */
import { korridor } from '@/minigames/korridor';
import * as THREE from 'three';
import { Cycle } from '@/game/cycle';
import { tapeSpot } from '@/game/tapes';
import { box, canvasTex, cyl, glow, mat, noiseTex, rng, sphere } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { makeWater } from '@/engine/water';
import { t } from '@/i18n';
import { makeDogBed } from '@/game/props/dog';
import type { World, WorldFactory } from '@/game/types';

const W = 14, D = 12, H = 5;
const POOL = { x0: -2.95, x1: 2.95, z0: -2.78, z1: 0.48 };

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const P = { parent: root };
  const r = rng(77);

  // ---- floor: pale tiles ----
  const tiles = canvasTex(512, 512, (c, w) => {
    c.fillStyle = '#c9d6dc';
    c.fillRect(0, 0, w, w);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        c.fillStyle = `hsl(200,${10 + r() * 8}%,${78 + r() * 8}%)`;
        c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
      }
  });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  const floorM = mat(0xa8b4bc, { map: tiles, roughness: 0.35, metalness: 0.05 }, false);
  // floor with a hole for the pool
  const fs = new THREE.Shape();
  fs.moveTo(-W / 2, -D / 2); fs.lineTo(W / 2, -D / 2); fs.lineTo(W / 2, D / 2); fs.lineTo(-W / 2, D / 2);
  const hole = new THREE.Path();
  hole.moveTo(POOL.x0, -POOL.z0); hole.lineTo(POOL.x1, -POOL.z0); hole.lineTo(POOL.x1, -POOL.z1); hole.lineTo(POOL.x0, -POOL.z1);
  fs.holes.push(hole);
  const fg = new THREE.ShapeGeometry(fs);
  fg.attributes.uv.array.forEach((_, i, a) => ((a as Float32Array)[i] = (a as Float32Array)[i] / 4));
  const floor = new THREE.Mesh(fg, floorM);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  // slab under the floor (seen from outside through the glass)
  box(W + 0.4, 0.6, D + 0.4, mat(0x1c2230, { roughness: 0.6 }), { ...P, y: -0.31 });

  // ---- pool basin + water ----
  const pw = POOL.x1 - POOL.x0, pd = POOL.z1 - POOL.z0, pcx = (POOL.x0 + POOL.x1) / 2, pcz = (POOL.z0 + POOL.z1) / 2;
  const basinT = canvasTex(256, 256, (c, w) => {
    c.fillStyle = '#1a6f95';
    c.fillRect(0, 0, w, w);
    c.strokeStyle = 'rgba(255,255,255,.35)';
    for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32, w); c.moveTo(0, i * 32); c.lineTo(w, i * 32); c.stroke(); }
  });
  basinT.wrapS = basinT.wrapT = THREE.RepeatWrapping;
  basinT.repeat.set(3, 2);
  const basinM = mat(0xffffff, { map: basinT, roughness: 0.3, side: THREE.BackSide }, false);
  const basin = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.6, pd), basinM);
  basin.position.set(pcx, -0.8, pcz);
  root.add(basin);
  const water = makeWater(pw, pd, { color: 0x2aa6d0, opacity: 0.82, repeat: 2, emissive: 0x0a3a50 });
  water.mesh.position.set(pcx, 0.12, pcz);
  root.add(water.mesh);
  const rimM = mat(0xdfe8ee, { roughness: 0.35 });
  box(pw + 0.56, 0.42, 0.28, rimM, { ...P, x: pcx, y: 0.21, z: POOL.z0 - 0.14 }, 0.04);
  box(pw + 0.56, 0.42, 0.28, rimM, { ...P, x: pcx, y: 0.21, z: POOL.z1 + 0.14 }, 0.04);
  box(0.28, 0.42, pd, rimM, { ...P, x: POOL.x0 - 0.14, y: 0.21, z: pcz }, 0.04);
  box(0.28, 0.42, pd, rimM, { ...P, x: POOL.x1 + 0.14, y: 0.21, z: pcz }, 0.04);
  const poolLight = new THREE.PointLight(0x4fd8ff, 6, 7, 1.5);
  poolLight.position.set(pcx, -0.3, pcz);
  root.add(poolLight);
  // diving board
  box(0.6, 0.08, 1.6, mat(0xf2f2f2, { roughness: 0.4 }), { ...P, x: 0, y: 0.62, z: POOL.z1 + 0.9 }, 0.03);
  cyl(0.08, 0.08, 0.6, mat(0x9aa3ad, { metalness: 0.8, roughness: 0.3 }), { ...P, x: 0, y: 0.3, z: POOL.z1 + 1.4 });

  // ---- glass pavilion ----
  const frameM = mat(0x1a1f2a, { metalness: 0.7, roughness: 0.35 });
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
  const backM = mat(0x202334, { roughness: 0.8 });
  // solid back wall (credits board) and glass elsewhere
  box(W, H, 0.25, backM, { ...P, y: H / 2, z: -D / 2 });
  for (const s of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(D, H), glassM);
    g.position.set(s * W / 2, H / 2, 0);
    g.rotation.y = Math.PI / 2;
    root.add(g);
    for (let i = 0; i <= 6; i++) box(0.1, H, 0.1, frameM, { ...P, x: s * W / 2, y: H / 2, z: -D / 2 + i * 2 });
  }
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), glassM);
  front.position.set(0, H / 2, D / 2);
  root.add(front);
  for (let i = 0; i <= 7; i++) box(0.1, H, 0.1, frameM, { ...P, x: -W / 2 + i * 2, y: H / 2, z: D / 2 });
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(W, D), glassM);
  roof.rotation.x = Math.PI / 2;
  roof.position.y = H;
  root.add(roof);
  for (let i = 0; i <= 6; i++) box(W, 0.12, 0.12, frameM, { ...P, y: H, z: -D / 2 + i * 2 });
  box(W + 0.2, 0.2, 0.2, frameM, { ...P, y: 0.1, z: D / 2 });

  // ---- outside: the rift ----
  const out = new THREE.Group();
  root.add(out);
  const rockM = mat(0xffffff, { map: noiseTex('#2a2c3a', 0.18, 5), roughness: 0.95 }, false);
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -60 + (i >> 1) * 6 + r() * 3;
    const w = 8 + r() * 10, h = 20 + r() * 30;
    const m = box(w, h, 6 + r() * 4, rockM, { parent: out, x: side * (18 + r() * 6 + w / 2), y: -h / 2 - 2 + r() * 6, z, ry: r() * 0.5, shadow: false });
    m.castShadow = false;
  }
  // glowing crack deep below
  const riftM = new THREE.MeshBasicMaterial({ color: 0x7a4dff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const rift = new THREE.Mesh(new THREE.PlaneGeometry(5, 160), riftM);
  rift.rotation.x = -Math.PI / 2;
  rift.position.y = -40;
  out.add(rift);
  const riftCore = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 160), new THREE.MeshBasicMaterial({ color: 0xc9b8ff, toneMapped: false, fog: false }));
  riftCore.rotation.x = -Math.PI / 2;
  riftCore.position.y = -39.9;
  out.add(riftCore);
  const riftLight = new THREE.PointLight(0x8a5aff, 40, 60, 1.2);
  riftLight.position.set(0, -12, 0);
  out.add(riftLight);
  // floating rocks + stars
  const floaters: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = 12 + r() * 18;
    const m = box(1 + r() * 2, 0.8 + r() * 1.5, 1 + r() * 2, rockM, { parent: out, x: Math.cos(a) * d, y: -4 + r() * 10, z: Math.sin(a) * d, ry: r() * 3, rx: r(), shadow: false }, 0.2);
    m.userData.p = r() * 6;
    floaters.push(m);
  }
  const sp = new Float32Array(900);
  for (let i = 0; i < 300; i++) {
    const v = new THREE.Vector3(r() - 0.5, r() * 0.8 + 0.1, r() - 0.5).normalize().multiplyScalar(140);
    sp.set([v.x, v.y, v.z], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  out.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 0.6, fog: false, toneMapped: false })));

  // ---- credits board ----
  const credits = canvasTex(1024, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#091020'); g.addColorStop(1, '#0c2a3a');
    c.fillStyle = g; c.fillRect(0, 0, 1024, 512);
    c.strokeStyle = '#5be3a8'; c.lineWidth = 5; c.strokeRect(16, 16, 992, 480);
    c.textAlign = 'center';
    c.fillStyle = '#e8fff7'; c.font = 'bold 64px sans-serif'; c.fillText(t('pl.title'), 512, 120);
    c.fillStyle = '#b9d8d3'; c.font = '34px sans-serif'; c.fillText(t('pl.sub'), 512, 195);
    c.font = '30px sans-serif'; c.fillText(t('pl.line'), 512, 275);
    c.fillStyle = '#5be3a8'; c.font = 'bold 40px sans-serif'; c.fillText(t('pl.end'), 512, 360);
    if (ctx.flag('ach.ghast')) { c.fillStyle = '#ffd27a'; c.font = 'bold 26px sans-serif'; c.fillText('👻 GHAST ✓', 512, 430); }
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.1), new THREE.MeshBasicMaterial({ map: credits, toneMapped: false }));
  board.position.set(0, 2.6, -D / 2 + 0.14);
  root.add(board);

  // ---- familiar furniture, rearranged ----
  const wood = mat(0x5a4636, { roughness: 0.6 });
  box(1.6, 0.06, 0.7, wood, { ...P, x: -4.6, y: 0.75, z: -4.8 }, 0.02); // desk
  for (const x of [-5.3, -3.9]) box(0.06, 0.75, 0.6, wood, { ...P, x, y: 0.375, z: -4.8 });
  box(0.9, 0.55, 0.05, mat(0x111111), { ...P, x: -4.6, y: 1.12, z: -5.0 }, 0.02);
  box(0.84, 0.48, 0.01, glow(0x5be3a8, 0.9), { ...P, x: -4.6, y: 1.12, z: -4.97, shadow: false });
  box(0.7, 1.9, 0.7, mat(0x1a1d26, { metalness: 0.5, roughness: 0.4 }), { ...P, x: 5.5, y: 0.95, z: -4.9 }, 0.03); // rack
  const leds: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) leds.push(box(0.05, 0.03, 0.01, glow(i % 3 ? 0x5be3a8 : 0xff5a5a, 2), { parent: root, x: 5.3 + (i % 2) * 0.15, y: 0.5 + i * 0.18, z: -4.54, shadow: false }));
  box(4.6, 0.04, 2.8, mat(0x57415f, { roughness: 1 }), { ...P, x: 1.5, y: 0.02, z: 3.7 }); // rug
  box(4.3, 0.02, 2.5, mat(0x795d77, { roughness: 1 }), { ...P, x: 1.5, y: 0.045, z: 3.7 });
  box(0.9, 0.42, 0.9, mat(0x3a4a6a, { roughness: 0.9 }), { ...P, x: 2.6, y: 0.21, z: 3.4 }, 0.15); // pouf
  // plants
  for (const [x, z] of [[-6.2, -5.2], [6.2, 5.2], [6.2, -2]]) {
    cyl(0.3, 0.24, 0.5, mat(0xdcd3c4), { ...P, x, y: 0.25, z });
    for (let k = 0; k < 6; k++) { const l = sphere(0.22, mat(0x3f8a4a, { roughness: 0.8 }), { ...P, x: x + Math.cos(k) * 0.18, y: 0.7 + k * 0.08, z: z + Math.sin(k) * 0.18 }, 10); l.scale.set(1, 1.6, 0.5); l.rotation.y = k; }
  }
  const dog = makeDogBed();
  dog.group.position.set(-4.35, 0, 3.55);
  root.add(dog.group);

  // tiny ghast that followed you here (ghast achievement)
  let ghast: THREE.Group | null = null;
  if (ctx.flag('ach.ghast')) {
    ghast = new THREE.Group();
    box(0.6, 0.6, 0.6, mat(0xf2f2f2, { roughness: 0.6 }), { parent: ghast }, 0.04);
    for (const s of [-1, 1]) box(0.1, 0.04, 0.01, mat(0x333333), { parent: ghast, x: s * 0.13, y: 0.08, z: 0.31, shadow: false });
    box(0.16, 0.06, 0.01, mat(0x555555), { parent: ghast, y: -0.1, z: 0.31, shadow: false });
    for (let i = 0; i < 6; i++) box(0.06, 0.35, 0.06, mat(0xe8e8e8), { parent: ghast, x: -0.2 + (i % 3) * 0.2, y: -0.45, z: i < 3 ? -0.15 : 0.15 });
    root.add(ghast);
  }

  // ---- light ----
  const warm = new THREE.PointLight(0xffc17c, 8, 16, 1.4);
  warm.position.set(-1.5, 3.6, 2.7);
  warm.castShadow = true;
  root.add(warm);
  const cool = new THREE.DirectionalLight(0x9fc8ff, 1.2);
  cool.position.set(6, 10, 4);
  cool.castShadow = true;
  cool.shadow.mapSize.set(1024, 1024);
  Object.assign(cool.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  root.add(cool);
  root.add(new THREE.HemisphereLight(0x7acbdc, 0x102638, 0.6));

  // ---- collision ----
  const col = new Collision();
  col.bounds = { x0: -W / 2 + 0.2, z0: -D / 2 + 0.3, x1: W / 2 - 0.2, z1: D / 2 - 0.2 };
  const inPool = (x: number, z: number) => x > POOL.x0 && x < POOL.x1 && z > POOL.z0 && z < POOL.z1;
  col.groundFn = (x, z) => (inPool(x, z) ? -0.7 : 0);
  col.add(POOL.x0 - 0.28, POOL.z0 - 0.28, POOL.x1 + 0.28, POOL.z0, 0.42);
  col.add(POOL.x0 - 0.28, POOL.z1, POOL.x1 + 0.28, POOL.z1 + 0.28, 0.42);
  col.add(POOL.x0 - 0.28, POOL.z0, POOL.x0, POOL.z1, 0.42);
  col.add(POOL.x1, POOL.z0, POOL.x1 + 0.28, POOL.z1, 0.42);
  col.addC(-0.0, POOL.z1 + 0.9, 0.6, 1.6, 0.66); // diving board
  col.addC(-4.35, 3.55, 3.9, 2.7);
  col.addC(-4.6, -4.8, 1.7, 0.8);
  col.addC(5.5, -4.9, 0.8, 0.8);
  col.addC(2.6, 3.4, 0.9, 0.9, 0.42);

  const tape = tapeSpot(ctx, 'pool', root, new THREE.Vector3(5.45, 0.6, -3.95), { scale: 1.6 });

  // ---- ending: jump in → dog wakes up → epilogue ----
  let ending = -1;
  const cam = ctx.engine.camera;
  const camPos = new THREE.Vector3(-4.35, 2.45, 5.75), camLook = new THREE.Vector3(-4.35, 1.38, 4.27);
  const startEnding = () => {
    if (ending >= 0) return;
    ending = 0;
    ctx.sfx('water');
    ctx.player.frozen = true;
    ctx.hud.prompt(null);
  };

  const offEnd = ctx.net.onEvent('pool.end', startEnding);
  const world: World = {
    id: 'pool',
    root,
    collision: col,
    spawn: { x: 0, z: 4.5, yaw: 0 },
    env: { background: 0x071c30, fog: { color: 0x071c30, density: 0.012 }, envIntensity: 0.5 },
    interactables: [
      {
        id: 'glass', label: 'it.glass', at: new THREE.Vector3(W / 2, 1.5, 1), radius: 1.6, noAim: true,
        enabled: () => ending < 0,
        use: () => {
          if (!ctx.items.has('hammer')) { ctx.sfx('bad'); ctx.hud.toast(t('q.needHammer')); return; }
          ctx.sfx('glass');
          ctx.startMinigame(korridor(ctx));
        },
      },
    ],
    get customControl() { return ending >= 0; },
    dispose() { offEnd(); },
    update(dt, time) {
      water.tick(time);
      tape.update(time);
      poolLight.intensity = 6 + Math.sin(time * 1.3) * 1.2;
      riftM.opacity = 0.7 + Math.sin(time * 0.9) * 0.2;
      floaters.forEach((m) => { m.position.y += Math.sin(time * 0.5 + m.userData.p) * dt * 0.15; m.rotation.y += dt * 0.05; });
      leds.forEach((l, i) => (l.visible = Math.sin(time * (3 + i) + i) > -0.3));
      if (ghast) {
        ghast.position.set(2.1 + Math.sin(time * 0.65) * 1.1, 1.8 + Math.sin(time * 1.6) * 0.35, -1.1 + Math.cos(time * 0.65) * 0.8);
        ghast.rotation.y = time * 0.55;
      }
      if (ending < 0) {
        dog.animate(time);
        const p = ctx.player.pos;
        // one jumps in → the whole group wakes up together (the dog wakes everyone)
        if (inPool(p.x, p.z) && p.y < 0.1) ctx.net.event('pool.end');
        return;
      }
      ending += dt;
      const awake = ending > 2.15 && ending < 3.65;
      dog.setEyes(awake);
      dog.animate(time, awake);
      cam.position.lerp(camPos, Math.min(1, dt * (ending < 0.2 ? 30 : 2)));
      cam.lookAt(camLook);
      if (ending > 5.9 && ending < 100) {
        ending = 100;
        ctx.player.frozen = false;
        if (!ctx.flag('story.dog')) { ctx.flag('story.dog', true); ctx.hud.toast(t('dog.unlock'), true, 4000); }
        // every wake is one more NG+ cycle; the third leads to the padded cell
        ctx.goTo(Cycle.wake() >= 3 ? 'pad' : 'epilogue');
      }
    },
  };
  setTimeout(() => ctx.hud.toast(t('pl.hint'), false, 4500), 900);
  return world;
};
export default factory;
