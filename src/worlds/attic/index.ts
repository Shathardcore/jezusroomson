/** Attic: the Dealer waits under the roof beams. Blackjack, 3 wins → netherite scrap. Hatch → room. */
import * as THREE from 'three';
import { box, cyl, glow, mat, noiseTex, sphere, woodPlanks } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { t } from '@/i18n';
import { Avatar } from '@/game/Avatar';
import type { World, WorldFactory } from '@/game/types';
import { blackjack, blackjackSurface } from '@/minigames/blackjack';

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
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(8, 4.1), roofM);
    r.position.set(0, 2.05, s * 1.6);
    r.rotation.x = s * -0.89 + (s > 0 ? Math.PI : 0);
    r.rotation.order = 'YXZ';
    r.receiveShadow = true;
    root.add(r);
  }
  const gableM = mat(0xffffff, { map: noiseTex('#3a2c3f', 0.1, 4), roughness: 0.95, side: THREE.DoubleSide }, false);
  const gable = new THREE.Shape();
  gable.moveTo(-3, 0); gable.lineTo(3, 0); gable.lineTo(3, 0.5); gable.lineTo(0, 3.6); gable.lineTo(-3, 0.5);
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
  box(8, 0.25, 0.25, beam, { ...P, y: 3.45 });
  for (const x of [-2.6, 0, 2.6]) box(0.22, 0.22, 4.4, beam, { ...P, x, y: 2.3 });
  const crate = mat(0x7a5a3a, { roughness: 0.8 });
  box(0.8, 0.6, 0.8, crate, { ...P, x: -3, y: 0.3, z: -1.9 }, 0.03);
  box(0.7, 0.5, 0.7, crate, { ...P, x: -2.9, y: 0.85, z: -1.8, ry: 0.3 }, 0.03);
  box(0.9, 0.7, 0.9, crate, { ...P, x: 3, y: 0.35, z: -1.8 }, 0.03);
  cyl(0.35, 0.35, 0.9, mat(0x6a4a30), { ...P, x: 3.1, y: 0.45, z: 1.8 }, 20); // barrel
  // fairy lights along the ridge
  for (let i = 0; i < 16; i++) sphere(0.04, glow([0xffd24a, 0xff6a8a, 0x5be3a8, 0x6aa3ff][i % 4], 4), { ...P, x: -3.75 + i * 0.5, y: 3.3 - Math.abs(Math.sin(i * 0.8)) * 0.12, z: 0.15, shadow: false }, 8);
  const warm = new THREE.PointLight(0xffd39a, 8, 10, 1.6);
  warm.position.set(0, 2.6, 0.5);
  warm.castShadow = true;
  root.add(warm);
  root.add(new THREE.HemisphereLight(0x8a7aa0, 0x2a1a14, 0.4));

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
  const dealer = new Avatar({ id: 'dealer', name: '', shirt: 0x1a1a22, pants: 0x1a1a22, skin: 0xe0b090, hair: 0x6a1a2a, shoes: 0x111111 }, 'Барыга');
  dealer.root.position.set(0, 0.05, -1.25);
  dealer.root.rotation.y = Math.PI;
  dealer.sit(true);
  root.add(dealer.root);
  box(0.6, 0.5, 0.6, wood, { ...P, y: 0.25, z: -1.35 }, 0.05);
  // hatch down
  box(1, 0.04, 0.8, mat(0x5a4636, { roughness: 0.6 }), { ...P, x: 0.8, y: 0.02, z: 2.2 }, 0.01);

  const col = new Collision();
  col.bounds = { x0: -3.8, z0: -2.4, x1: 3.8, z1: 2.6 };
  col.addC(0, 0, 2.6, 2.6);
  col.addC(-3, -1.9, 0.9, 0.9);
  col.addC(3, -1.8, 1, 1);
  col.addC(3.1, 1.8, 0.8, 0.8);

  const world: World = {
    id: 'attic',
    root,
    collision: col,
    spawn: { x: 0.8, z: 1.6, yaw: 0 },
    env: { background: 0x1a1426, fog: { color: 0x1a1426, density: 0.02 }, envIntensity: 0.3 },
    interactables: [
      {
        id: 'bj', label: () => t('it.blackjack') + (ctx.items.has('scrap') || ctx.items.has('hammer') ? ' ✓' : ''), at: new THREE.Vector3(0, 0.95, 0), radius: 2.4,
        use: () => ctx.startMinigame(blackjack(ctx, surf, 3, () => { ctx.stopMinigame(); if (ctx.items.give('scrap')) ctx.hud.toast(t('at.scrap'), true, 5000); })),
      },
      { id: 'hatch', label: 'it.down', at: new THREE.Vector3(0.8, 0.05, 2.2), radius: 1.3, use: () => ctx.goTo('room', { x: 0.8, z: 1.2, yaw: Math.PI }) },
    ],
    ceiling: 1.6,
    update(dt) {
      dealer.update(dt);
    },
    dispose() {
      dealer.dispose();
    },
  };
  return world;
};
export default factory;
