/**
 * The den under the lava: the shell game with the girls (2 wins → attic ring).
 * One girl runs the cups from behind a draped table (her hands shuffle with them), two more egg
 * you on. Bar with a lit back shelf, a velvet corner with a hookah, stacks of «товар».
 * The door leads back to the Nether.
 */
import * as THREE from 'three';
import { giveTape } from '@/game/tapes';
import { box, canvasTex, cyl, glow, mat, sphere, woodPlanks } from '@/engine/build';
import { candles, jarShelf, moonWindow, ringRug, wallpaperTex } from '@/game/props/den';
import { chair, crate, garland, hookah, neonSign, painting, sofa } from '@/game/props/furniture';
import { Collision } from '@/engine/Collision';
import { t } from '@/i18n';
import { Avatar } from '@/game/Avatar';
import type { World, WorldFactory } from '@/game/types';
import { shellProps, shells } from '@/minigames/shells';

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const P = { parent: root };
  // ---- room 10 × 8 × 3.4 ----
  const floorT = woodPlanks('#3a2420', 12, 8);
  floorT.repeat.set(2, 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), mat(0xffffff, { map: floorT, roughness: 0.4 }, false));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  // classic striped wallpaper with dots (one material per wall so the stripes keep their width)
  for (const [w, x, z, ry] of [[10, 0, -4, 0], [10, 0, 4, Math.PI], [8, -5, 0, Math.PI / 2], [8, 5, 0, -Math.PI / 2]] as const) {
    const wallM = mat(0xffffff, { map: wallpaperTex('#4a1a26', 'rgba(220,140,90,.16)', w / 2.2, 1.6), roughness: 0.92 }, false);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.4), wallM);
    m.position.set(x, 1.7, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    root.add(m);
  }
  // ceiling: dark boards between heavy beams
  const ceilT = woodPlanks('#1e0e0c', 10, 5);
  ceilT.repeat.set(2, 1);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), mat(0xffffff, { map: ceilT, roughness: 0.9 }, false));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 3.4;
  root.add(ceil);
  const beamM = mat(0x2a1410, { roughness: 0.7 });
  for (const x of [-3.4, -1.1, 1.2, 3.5]) box(0.22, 0.24, 8, beamM, { ...P, x, y: 3.28 });
  // wainscoting with a rail, crown moulding, skirting
  const panel = mat(0x2a1210, { roughness: 0.5 });
  const trim = mat(0x5a2a1a, { roughness: 0.4, metalness: 0.15 });
  for (const [w, x, z, ry] of [[10, 0, -3.97, 0], [10, 0, 3.97, 0], [8, -4.97, 0, Math.PI / 2], [8, 4.97, 0, Math.PI / 2]] as const) {
    box(w, 1, 0.05, panel, { ...P, x, y: 0.5, z, ry });
    box(w, 0.06, 0.09, trim, { ...P, x, y: 1.02, z, ry, shadow: false });
    box(w, 0.12, 0.1, trim, { ...P, x, y: 3.34, z, ry, shadow: false });
    // raised panels on the wainscot
    const n = Math.round(w / 0.9);
    for (let i = 0; i < n; i++) {
      const off = -w / 2 + (i + 0.5) * (w / n);
      const px = ry ? x : x + off, pz = ry ? z + off : z;
      box(w / n - 0.16, 0.6, 0.02, trim, { ...P, x: px + (ry ? Math.sign(-x) * 0.03 : 0), y: 0.5, z: pz + (ry ? 0 : Math.sign(-z) * 0.03), ry, shadow: false });
    }
  }
  // neon sign
  const sign = neonSign('БАРЫГА', '#ff3a6a', 2.6, 0.7, '800 96px "Bricolage Grotesque", system-ui');
  sign.g.position.set(0, 2.5, -3.97);
  sign.light.intensity = 6;
  sign.light.distance = 7;
  root.add(sign.g);
  // fairy lights along the walls under the moulding
  const bulbs = [
    ...garland(root, new THREE.Vector3(-4.9, 3.15, -3.9), new THREE.Vector3(4.9, 3.15, -3.9), 26, 0.22),
    ...garland(root, new THREE.Vector3(-4.9, 3.15, -3.9), new THREE.Vector3(-4.9, 3.15, 3.9), 22, 0.22),
    ...garland(root, new THREE.Vector3(4.9, 3.15, -3.9), new THREE.Vector3(4.9, 3.15, 3.9), 22, 0.22),
  ];

  // ---- shell game: draped table under a hanging lamp ----
  const wood = mat(0x4a2418, { roughness: 0.4, metalness: 0.1 });
  const lamp = new THREE.SpotLight(0xffe2b0, 20, 8, 0.6, 0.5, 1.5);
  lamp.position.set(0, 3.0, -1.2);
  lamp.target.position.set(0, 0, -1.2);
  lamp.castShadow = true;
  root.add(lamp, lamp.target);
  cyl(0.006, 0.006, 0.42, mat(0x111111), { ...P, y: 3.19, z: -1.2, shadow: false }, 6);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.3, 24, 1, true), mat(0x3a1020, { side: THREE.DoubleSide, roughness: 0.4 }));
  shade.position.set(0, 2.85, -1.2);
  root.add(shade);
  const fringeM = mat(0xd9b05a, { metalness: 0.6, roughness: 0.4 });
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; box(0.012, 0.09, 0.012, fringeM, { ...P, x: Math.cos(a) * 0.39, y: 2.66, z: -1.2 + Math.sin(a) * 0.39, shadow: false }); }
  sphere(0.08, glow(0xfff0c0, 6), { ...P, y: 2.76, z: -1.2, shadow: false }, 10);
  const shellAt = new THREE.Vector3(0, 0.82, -1.2);
  const felt = mat(0x1d5a3a, { roughness: 0.95 });
  const cloth = mat(0x4e0a1e, { roughness: 0.95 });
  box(1.3, 0.04, 0.8, felt, { ...P, x: shellAt.x, y: 0.8, z: shellAt.z }, 0.01);
  box(1.36, 0.02, 0.86, mat(0xd9b05a, { metalness: 0.7, roughness: 0.35 }), { ...P, x: shellAt.x, y: 0.775, z: shellAt.z, shadow: false });
  // velvet skirt with folds down to the floor
  for (let i = 0; i < 13; i++) box(0.11, 0.76, 0.03, cloth, { ...P, x: shellAt.x - 0.6 + i * 0.1, y: 0.39, z: shellAt.z + 0.42 + (i % 2) * 0.015 });
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) box(0.03, 0.76, 0.11, cloth, { ...P, x: shellAt.x + s * (0.66 + (i % 2) * 0.015), y: 0.39, z: shellAt.z - 0.35 + i * 0.1 });
  box(1.3, 0.76, 0.03, cloth, { ...P, x: shellAt.x, y: 0.39, z: shellAt.z - 0.4 });
  // gold fringe along the hem
  for (let i = 0; i < 34; i++) box(0.012, 0.07, 0.012, fringeM, { ...P, x: shellAt.x - 0.66 + i * 0.04, y: 0.05, z: shellAt.z + 0.445, shadow: false });
  for (const s of [-1, 1]) for (let i = 0; i < 20; i++) box(0.012, 0.07, 0.012, fringeM, { ...P, x: shellAt.x + s * 0.685, y: 0.05, z: shellAt.z - 0.38 + i * 0.04, shadow: false });
  // the bank: banknote bricks and loose chips on the operator's side
  const cash = mat(0x5a8a4a, { roughness: 0.8 });
  const band = mat(0xe0d0a0, { roughness: 0.7 });
  for (const [x, z, n] of [[-0.5, -0.27, 3], [-0.36, -0.29, 2], [0.48, -0.26, 1]] as const) for (let k = 0; k < n; k++) {
    box(0.15, 0.03, 0.07, cash, { ...P, x: shellAt.x + x, y: 0.835 + k * 0.031, z: shellAt.z + z, ry: k * 0.15 });
    box(0.03, 0.032, 0.072, band, { ...P, x: shellAt.x + x, y: 0.835 + k * 0.031, z: shellAt.z + z, ry: k * 0.15, shadow: false });
  }
  const rug = ringRug(['#7a1a2a', '#b8862a', '#5a1020', '#d8b070'], 2.6, 1.9);
  rug.position.set(shellAt.x, 0.012, shellAt.z + 0.3);
  root.add(rug);
  // jar shelf right of the sign (the bar's bottle shelf is on the left)
  const jars = jarShelf(1);
  jars.position.set(2.6, 0, -3.8);
  root.add(jars);
  const S = shellProps(root, shellAt);
  S.ball.visible = false;
  // the operator sits behind the table on a stool; two friends cheer either side
  const stool = chair(wood, mat(0x6a2a5a, { roughness: 0.9 }), 0, 0.62);
  stool.position.set(shellAt.x, 0, shellAt.z - 0.78);
  root.add(stool);
  const looks = [
    { shirt: 0x8a5aff, skin: 0xf0c8a0, hair: 0xf2d38a },
    { shirt: 0xff5a8a, skin: 0xd9a37a, hair: 0x2a1a10 },
    { shirt: 0x5ae3ff, skin: 0xc08060, hair: 0x8a2a1a },
  ];
  const girls = looks.map((l, i) => {
    const a = new Avatar({ id: 'girl' + i, name: '', shirt: l.shirt, pants: 0x2a2030, skin: l.skin, hair: l.hair, shoes: 0x2a2030, ...(i === 0 ? { acc: 'shades' as const, accColor: 0x14111f } : {}) }, undefined, { style: 'soft', body: 0.9 });
    root.add(a.root);
    return a;
  });
  const op = girls[0];
  op.root.position.set(shellAt.x, 0.16, shellAt.z - 0.72);
  op.root.rotation.y = Math.PI;
  op.sit(true);
  op.state.pose = 'deal';
  for (const [i, s] of [[1, -1], [2, 1]] as const) {
    girls[i].root.position.set(shellAt.x + s * 1.0, 0, shellAt.z - 0.35);
    girls[i].root.rotation.y = Math.PI + s * 0.5;
  }

  // ---- the bar: counter with a brass foot rail, stools, a lit back shelf ----
  const barX = -3.4, barZ = -2.55;
  const top = mat(0x1a0a08, { roughness: 0.25, metalness: 0.1 });
  const brass = mat(0xd9a84a, { metalness: 0.9, roughness: 0.3 });
  box(3.1, 0.06, 0.7, top, { ...P, x: barX, y: 1.08, z: barZ }, 0.02);
  box(3, 1.05, 0.55, wood, { ...P, x: barX, y: 0.52, z: barZ - 0.05 });
  for (let i = 0; i < 12; i++) box(0.04, 0.95, 0.02, trim, { ...P, x: barX - 1.4 + i * 0.255, y: 0.5, z: barZ + 0.235, shadow: false });
  const rail = cyl(0.025, 0.025, 3, brass, { ...P, x: barX, y: 0.2, z: barZ + 0.36, rz: Math.PI / 2 }, 10);
  rail.castShadow = false;
  for (let i = 0; i < 3; i++) {
    const st = chair(wood, mat(0x6a2a5a, { roughness: 0.9 }), 0, 0.72);
    st.position.set(barX - 1 + i * 1, 0, barZ + 0.75);
    root.add(st);
  }
  // back shelf: two tiers of bottles over a glowing strip, a mirror behind
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.9), mat(0x2a2a38, { metalness: 0.95, roughness: 0.12 }));
  mirror.position.set(barX, 1.65, -3.96);
  root.add(mirror);
  for (const y of [1.25, 1.75]) {
    box(3, 0.04, 0.26, wood, { ...P, x: barX, y, z: -3.8 });
    box(2.9, 0.015, 0.02, glow(0xff7aa0, 3), { ...P, x: barX, y: y - 0.025, z: -3.68, shadow: false });
  }
  const bottleCols = [0x3a8a5a, 0x8a3a2a, 0xd9b45a, 0x5a3a8a, 0x2a6a8a];
  for (const [k, y] of [[0, 1.27], [1, 1.77]] as const) for (let i = 0; i < 9; i++) {
    const h = 0.22 + ((i * 7 + k) % 3) * 0.05;
    const m = mat(bottleCols[(i + k * 2) % 5], { roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.82 });
    cyl(0.045, 0.05, h, m, { ...P, x: barX - 1.3 + i * 0.32, y: y + h / 2, z: -3.8 }, 12);
    cyl(0.015, 0.03, 0.08, m, { ...P, x: barX - 1.3 + i * 0.32, y: y + h + 0.04, z: -3.8, shadow: false }, 8);
  }
  // glasses and a bottle on the counter
  const glassM = mat(0xe0e8ff, { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 });
  for (const x of [-4.3, -4.1, -2.9]) cyl(0.035, 0.03, 0.09, glassM, { ...P, x, y: 1.155, z: barZ + 0.1 }, 12);
  const flicker = candles(root, [[-4.6, 1.1, barZ], [-2.25, 1.1, barZ]]);

  // ---- the velvet corner: sofa, low table, hookah, floor lamp ----
  const velvet = mat(0x5a1a4a, { roughness: 0.85 });
  const so = sofa(velvet, wood, 2.1);
  so.position.set(4.45, 0, 1.1);
  so.rotation.y = -Math.PI / 2;
  root.add(so);
  box(1.0, 0.05, 0.6, top, { ...P, x: 3.35, y: 0.42, z: 1.1 }, 0.02);
  for (const x of [-0.42, 0.42]) for (const z of [-0.24, 0.24]) cyl(0.025, 0.02, 0.4, wood, { ...P, x: 3.35 + x, y: 0.2, z: 1.1 + z }, 8);
  const hk = hookah();
  hk.g.position.set(3.25, 0.445, 1.0);
  hk.g.scale.setScalar(0.8);
  root.add(hk.g);
  for (const [x, z] of [[3.6, 1.3], [3.7, 0.95]]) cyl(0.035, 0.03, 0.08, glassM, { ...P, x, y: 0.485, z }, 12);
  // floor lamp with a fringed shade
  cyl(0.15, 0.17, 0.04, brass, { ...P, x: 4.5, y: 0.02, z: -0.3 }, 16);
  cyl(0.015, 0.015, 1.5, brass, { ...P, x: 4.5, y: 0.77, z: -0.3 }, 8);
  const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.26, 20, 1, true), mat(0xc8506a, { roughness: 0.8, side: THREE.DoubleSide, emissive: 0xff7a5a, emissiveIntensity: 0.35 }));
  fl.position.set(4.5, 1.6, -0.3);
  root.add(fl);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; box(0.01, 0.07, 0.01, fringeM, { ...P, x: 4.5 + Math.cos(a) * 0.26, y: 1.44, z: -0.3 + Math.sin(a) * 0.26, shadow: false }); }
  const floorLamp = new THREE.PointLight(0xff9a6a, 3, 5, 1.6);
  floorLamp.position.set(4.5, 1.5, -0.3);
  root.add(floorLamp);

  // ---- «товар»: crates in the back right corner, a safe ----
  const cr = [crate(0.8, 0.6, 0.7, 'ТОВАР', 0), crate(0.7, 0.55, 0.6, '', 1), crate(0.75, 0.5, 0.65, 'ТОВАР', 2), crate(0.6, 0.45, 0.55, '', 0)];
  const crPos: [number, number, number, number][] = [[4.3, 0, -3.4, 0.1], [3.5, 0, -3.45, -0.15], [4.25, 0.6, -3.35, -0.2], [3.55, 0.55, -3.45, 0.3]];
  cr.forEach((c, i) => { const [x, y, z, r] = crPos[i]; c.position.set(x, y, z); c.rotation.y = r; root.add(c); });
  const safeM = mat(0x2a3a3a, { metalness: 0.6, roughness: 0.4 });
  box(0.6, 0.75, 0.55, safeM, { ...P, x: 4.55, y: 0.375, z: -2.4, ry: -0.2 }, 0.03);
  const dial = cyl(0.07, 0.07, 0.03, brass, { ...P, x: 4.27, y: 0.45, z: -2.45, rz: Math.PI / 2, ry: -0.2 }, 18);
  dial.rotation.set(0, -0.2, Math.PI / 2);

  // ---- walls: framed pictures, a night window with curtains ----
  const pic1 = painting(0.7, 0.95, 0xc8a050, (c, w, h) => {
    c.fillStyle = '#1a1030'; c.fillRect(0, 0, w, h);
    // three cups and a ball: the den's own poster
    c.fillStyle = '#b8402a';
    for (const x of [0.25, 0.5, 0.75]) { c.beginPath(); c.moveTo(w * x - 26, h * 0.62); c.lineTo(w * x - 16, h * 0.38); c.lineTo(w * x + 16, h * 0.38); c.lineTo(w * x + 26, h * 0.62); c.fill(); }
    c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(w * 0.5, h * 0.7, 10, 0, 7); c.fill();
    c.fillStyle = '#ff9ab8'; c.font = '800 34px system-ui'; c.textAlign = 'center'; c.fillText('ГДЕ ШАРИК?', w / 2, h * 0.2);
    c.fillStyle = '#d9b05a'; c.font = '700 20px system-ui'; c.fillText('ставки до утра', w / 2, h * 0.9);
  });
  pic1.position.set(-4.95, 1.95, 0.4); pic1.rotation.y = Math.PI / 2; root.add(pic1);
  const pic2 = painting(0.6, 0.6, 0x8a6a3a, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); g.addColorStop(0, '#ff6a8a'); g.addColorStop(1, '#2a0a1a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1a0a10'; c.font = '800 150px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('♥', w / 2, h / 2 + 8);
  });
  pic2.position.set(-4.95, 2.0, -1.2); pic2.rotation.y = Math.PI / 2; root.add(pic2);
  const wnd = moonWindow();
  wnd.position.set(3.0, 1.9, 3.96);
  wnd.rotation.y = Math.PI;
  root.add(wnd);
  const curtainT = canvasTex(64, 256, (c, w, h) => {
    for (let x = 0; x < w; x++) { const k = 0.55 + 0.45 * Math.sin((x / w) * Math.PI * 6); c.fillStyle = `rgb(${Math.round(190 * k)},${Math.round(30 * k)},${Math.round(110 * k)})`; c.fillRect(x, 0, 1, h); }
  });
  for (const s of [-1, 1]) {
    const cu = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.3), mat(0xffffff, { map: curtainT, roughness: 0.9, side: THREE.DoubleSide }, false));
    cu.position.set(3.0 + s * 0.85, 1.75, 3.9);
    cu.rotation.y = Math.PI;
    root.add(cu);
  }
  cyl(0.02, 0.02, 2.4, brass, { ...P, x: 3.0, y: 2.92, z: 3.88, rz: Math.PI / 2, shadow: false }, 8);

  // ---- exit door with a frame ----
  box(1.2, 2.3, 0.08, mat(0x2a1410, { roughness: 0.6 }), { ...P, x: -3.4, y: 1.15, z: 3.96 });
  for (const [w, h, x, y] of [[1.4, 0.1, -3.4, 2.35], [0.1, 2.35, -4.05, 1.175], [0.1, 2.35, -2.75, 1.175]] as const) box(w, h, 0.12, trim, { ...P, x, y, z: 3.94 });
  for (const y of [0.6, 1.7]) box(0.9, 0.7, 0.02, trim, { ...P, x: -3.4, y, z: 3.91, shadow: false });
  sphere(0.05, brass, { ...P, x: -3.0, y: 1.1, z: 3.88 }, 10);

  root.add(new THREE.HemisphereLight(0xffb0a0, 0x2a0c0c, 0.55));
  const warm = new THREE.PointLight(0xffb070, 5, 12, 1.6);
  warm.position.set(1.5, 2.8, 1.5);
  root.add(warm);
  const barLight = new THREE.PointLight(0xff7aa0, 2.5, 4, 2);
  barLight.position.set(barX, 1.5, -3.4);
  root.add(barLight);

  const col = new Collision();
  col.bounds = { x0: -4.8, z0: -3.8, x1: 4.8, z1: 3.8 };
  col.addC(shellAt.x, shellAt.z - 0.15, 2.6, 1.7);
  col.add(-4.95, -2.95, -1.85, -2.15);
  col.add(3.95, 0.0, 4.95, 2.2); // sofa
  col.add(2.8, 0.75, 3.9, 1.45); // low table
  col.add(3.1, -3.95, 4.95, -2.05); // crates + safe
  col.addC(4.5, -0.3, 0.4, 0.4); // floor lamp

  const win = (losses: number) => {
    ctx.stopMinigame();
    // flawless game → golden cassette (classic rule)
    if (!losses) giveTape(ctx, 'table');
    if (ctx.items.give('ring')) ctx.hud.toast(t('tb.ring'), true, 5000);
  };

  // the operator's hands follow the cups: shuffle pose while any cup moves
  const lastCup = S.cups.map((c) => c.position.clone());
  let busy = 0;
  const world: World = {
    id: 'table',
    root,
    collision: col,
    spawn: { x: -3.4, z: 3, yaw: 0 },
    env: { background: 0x120808, fog: { color: 0x120808, density: 0.03 }, envIntensity: 0.3 },
    interactables: [
      { id: 'shells', label: () => t('it.shells') + (ctx.items.has('ring') ? ' ✓' : ''), at: shellAt.clone(), radius: 2.2, use: () => ctx.startMinigame(shells(ctx, S, 2, win)) },
      { id: 'door', label: 'it.exit', at: new THREE.Vector3(-3.4, 1.2, 3.95), radius: 1.6, use: () => ctx.goTo('nether') },
    ],
    ceiling: 1.5,
    update(dt, time) {
      let moved = false;
      S.cups.forEach((c, i) => { if (c.position.distanceToSquared(lastCup[i]) > 1e-7) moved = true; lastCup[i].copy(c.position); });
      busy = moved ? 0.25 : Math.max(0, busy - dt);
      op.state.pose = busy > 0 ? 'shuffle' : 'deal';
      girls.forEach((g, i) => {
        g.update(dt);
        if (i && !g.state.emote && Math.random() < dt * 0.06) g.act((['laugh', 'wave', 'heart'] as const)[(i + ((time * 7) | 0)) % 3], 2.4);
      });
      sign.light.intensity = 5 + Math.sin(time * 9) * 0.6 + (Math.random() < 0.01 ? -4 : 0);
      sign.mat.opacity = sign.light.intensity < 2 ? 0.4 : 1;
      hk.coal.emissiveIntensity = 1.6 + Math.sin(time * 2.3) * 0.6;
      bulbs.forEach((b, i) => { (b.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.6 + Math.sin(time * 1.4 + i * 1.7) * 1.4; });
      flicker(time);
    },
    ambient(dt, time) {
      girls.forEach((g) => g.update(dt));
      flicker(time);
    },
    dispose() {
      girls.forEach((g) => g.dispose());
    },
  };
  return world;
};
export default factory;
