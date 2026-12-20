/** Attic: the Dealer waits under the roof beams. Blackjack, 3 wins → netherite scrap. Hatch → room. */
import * as THREE from 'three';
import { giveTape } from '@/game/tapes';
import { Save } from '@/engine/Save';
import { box, cyl, glow, mat, noiseTex, sphere, woodPlanks } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { t } from '@/i18n';
import { Avatar } from '@/game/Avatar';
import { candles, jarShelf, ringRug } from '@/game/props/den';
import type { World, WorldFactory } from '@/game/types';
import { blackjackSurface } from '@/minigames/blackjack';
import { T21Table, twentyOne } from '@/minigames/twentyone';
import { drawFelt } from '@/minigames/twentyone/felt';
import { TeaTable, teaParty } from '@/minigames/tea';

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const P = { parent: root };
  const floorT = woodPlanks('#6a4d3d', 9, 4);
  floorT.repeat.set(2, 1.5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), mat(0xffffff, { map: floorT, roughness: 0.7 }, false));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  // pitched roof: two slopes meeting at y=3.6 along x
  const roofT = woodPlanks('#4a3428', 14, 6);
  roofT.repeat.set(1, 3);
  const roofM = mat(0xffffff, { map: roofT, roughness: 0.85, side: THREE.DoubleSide }, false);
  // Roof: knee walls 1.2 m at z = ±2.7, ridge at 3.8 m. Walkable strip keeps heads under the slope.
  const EAVE = 2.7, KNEE = 1.2, RIDGE = 3.8;
  const slope = Math.hypot(EAVE, RIDGE - KNEE), ang = Math.atan2(EAVE, RIDGE - KNEE);
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(8, slope + 0.1), roofM);
    r.position.set(0, (KNEE + RIDGE) / 2, (s * EAVE) / 2);
    r.rotation.x = -s * ang;
    r.receiveShadow = true;
    root.add(r);
  }
  const gableM = mat(0xffffff, { map: noiseTex('#3a2c3f', 0.1, 4), roughness: 0.95, side: THREE.DoubleSide }, false);
  for (const s of [-1, 1]) box(8, KNEE, 0.1, gableM, { ...P, y: KNEE / 2, z: s * (EAVE + 0.05) });
  const gable = new THREE.Shape();
  gable.moveTo(-EAVE, 0); gable.lineTo(EAVE, 0); gable.lineTo(EAVE, KNEE); gable.lineTo(0, RIDGE); gable.lineTo(-EAVE, KNEE);
  for (const s of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.ShapeGeometry(gable), gableM);
    g.position.x = s * 4;
    g.rotation.y = Math.PI / 2;
    root.add(g);
  }
  // round window with moonlight
  const win = new THREE.Mesh(new THREE.CircleGeometry(0.45, 32), new THREE.MeshBasicMaterial({ color: 0x9fb4ff, toneMapped: false }));
  win.position.set(3.98, 2.2, 0);
  win.rotation.y = -Math.PI / 2;
  root.add(win);
  const moon = new THREE.SpotLight(0x9fb4ff, 25, 12, 0.5, 0.6, 1.5);
  moon.position.set(3.9, 2.2, 0);
  moon.target.position.set(-1, 0, 0.5);
  moon.castShadow = true;
  root.add(moon, moon.target);
  // beams + clutter
  const beam = mat(0x5a3a22, { roughness: 0.7 });
  box(8, 0.25, 0.25, beam, { ...P, y: RIDGE - 0.2 });
  // collar ties: end exactly under the slope (roof height 2.6 m ⇒ |z| ≈ 1.25)
  for (const x of [-2.6, 0, 2.6]) box(0.2, 0.2, 2.3, beam, { ...P, x, y: 2.6 });
  const crate = mat(0x7a5a3a, { roughness: 0.8 });
  box(0.8, 0.6, 0.8, crate, { ...P, x: -3, y: 0.3, z: -1.9 }, 0.03);
  box(0.7, 0.5, 0.7, crate, { ...P, x: -2.9, y: 0.85, z: -1.8, ry: 0.3 }, 0.03);
  box(0.9, 0.7, 0.9, crate, { ...P, x: 3, y: 0.35, z: -1.8 }, 0.03);
  cyl(0.35, 0.35, 0.9, mat(0x6a4a30), { ...P, x: 3.1, y: 0.45, z: 1.8 }, 20); // barrel
  // fairy lights along the ridge
  for (let i = 0; i < 16; i++) sphere(0.04, glow([0xffd24a, 0xff6a8a, 0x5be3a8, 0x6aa3ff][i % 4], 4), { ...P, x: -3.75 + i * 0.5, y: RIDGE - 0.4 - Math.abs(Math.sin(i * 0.8)) * 0.12, z: 0.18, shadow: false }, 8);
  const warm = new THREE.PointLight(0xffd39a, 8, 10, 1.6);
  warm.position.set(0, 2.2, 0.3);
  // bare bulb on a cord hanging from the collar tie (the light sits inside it)
  cyl(0.008, 0.008, 0.3, mat(0x111111), { ...P, y: 2.4, z: 0.3, shadow: false }, 6);
  sphere(0.07, glow(0xffd39a, 3), { ...P, y: 2.2, z: 0.3, shadow: false }, 12);
  warm.castShadow = true;
  root.add(warm);
  root.add(new THREE.HemisphereLight(0x9a88b4, 0x3a2418, 0.65));

  // cosy bits (classic): rug under the table, jar shelf on the knee wall, candles on the crates
  const rug = ringRug(['#2a4a6a', '#c8a04a', '#1a3048', '#e0c890'], 2.4, 1.7);
  rug.position.y = 0.012;
  root.add(rug);
  const shelf = jarShelf(2);
  shelf.position.set(-3.82, 0, 0.6);
  shelf.rotation.y = Math.PI / 2;
  root.add(shelf);
  const flicker = candles(root, [[-3, 1.1, -1.8], [3.3, 0.7, -2.05]]);

  // ---- blackjack table + dealer ----
  const felt = mat(0x1d5a3a, { roughness: 0.95 });
  const wood = mat(0x4a2418, { roughness: 0.4, metalness: 0.1 });
  cyl(1.25, 1.25, 0.08, felt, { ...P, y: 0.86 }, 48);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.07, 12, 64), wood);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 0.9, 0);
  root.add(rim);
  cyl(0.15, 0.3, 0.86, wood, { ...P, y: 0.43 });
  const surf = blackjackSurface();
  surf.mesh.position.set(0, 0.905, 0.05);
  root.add(surf.mesh);
  const dealer = new Avatar({ id: 'dealer', name: '', shirt: 0x1a1a22, pants: 0x1a1a22, skin: 0xe0b090, hair: 0x6a1a2a, shoes: 0x111111 });
  dealer.root.position.set(0, 0.2, -1.25);
  dealer.root.rotation.y = Math.PI;
  dealer.sit(true);
  root.add(dealer.root);
  box(0.6, 0.65, 0.6, wood, { ...P, y: 0.325, z: -1.4 }, 0.05);
  // hatch down
  box(1, 0.04, 0.8, mat(0x5a4636, { roughness: 0.6 }), { ...P, x: 0.8, y: 0.02, z: 1.75 }, 0.01);

  // «Двадцать одно»: shared table state, mirrored on the felt for everyone in the attic
  const table = new T21Table(ctx, 'attic', t('t21.dealer'));
  const feltC = surf.canvas.getContext('2d')!;
  const offFelt = table.onChange((st) => { drawFelt(feltC, st); surf.tex.needsUpdate = true; });
  drawFelt(feltC, table.state);
  surf.tex.needsUpdate = true;

  // «Чаепитие»: a tea set on the crate by the dealer
  const porcelain = mat(0xf0e6d4, { roughness: 0.35 });
  const pot = sphere(0.13, porcelain, { ...P, x: 2.8, y: 0.81, z: -1.65 }, 16);
  pot.scale.y = 0.85;
  cyl(0.02, 0.035, 0.16, porcelain, { ...P, x: 2.93, y: 0.85, z: -1.65, rz: -0.9 }, 8);
  sphere(0.05, porcelain, { ...P, x: 2.8, y: 0.92, z: -1.65 }, 10);
  for (const [x, z] of [[3.05, -1.45], [2.65, -1.4], [3.12, -1.75]]) cyl(0.04, 0.03, 0.06, porcelain, { ...P, x, y: 0.73, z }, 10);
  const tea = new TeaTable(ctx, 'attic', t('t21.dealer'));

  const col = new Collision();
  col.bounds = { x0: -3.8, z0: -2.0, x1: 3.8, z1: 2.0 };
  col.addC(0, 0, 2.3, 2.3);
  col.addC(-3, -1.9, 0.9, 0.9);
  col.addC(3, -1.8, 1, 1);
  col.addC(3.1, 1.8, 0.8, 0.8);

  const world: World = {
    id: 'attic',
    root,
    collision: col,
    spawn: { x: 0.8, z: 1.65, yaw: 0 },
    env: { background: 0x1a1426, fog: { color: 0x1a1426, density: 0.02 }, envIntensity: 0.3 },
    interactables: [
      {
        id: 'bj', label: () => t('it.t21') + (ctx.items.has('scrap') || ctx.items.has('hammer') ? ' ✓' : ''), at: new THREE.Vector3(0, 0.95, 0), radius: 2.4,
        use: () => ctx.startMinigame(twentyOne(ctx, table, () => { if (Save.get('rec.t21.wins', 0) >= 3) giveTape(ctx, 'attic'); if (!ctx.items.has('hammer') && ctx.items.give('scrap')) ctx.hud.toast(t('at.scrap'), true, 5000); })),
      },
      {
        id: 'tea', label: () => t('it.tea') + (ctx.flag('ach.tea') ? ' ✓' : ''), at: new THREE.Vector3(2.85, 0.85, -1.6), radius: 1.6,
        use: () => ctx.startMinigame(teaParty(ctx, tea, () => { if (!ctx.items.has('hammer') && ctx.items.give('scrap')) ctx.hud.toast(t('at.scrap'), true, 5000); })),
      },
      { id: 'hatch', label: 'it.down', at: new THREE.Vector3(0.8, 0.05, 1.75), radius: 1.3, use: () => ctx.goTo('room', { x: 0.8, z: 1.2, yaw: Math.PI }) },
    ],
    ceiling: 1.6,
    update(dt, time) {
      table.update(dt);
      tea.update(dt);
      dealer.update(dt);
      flicker(time);
    },
    dispose() {
      dealer.dispose();
      offFelt();
      table.dispose();
      tea.dispose();
    },
  };
  return world;
};
export default factory;
