/**
 * The den under the lava: the shell game with the girls (2 wins → attic ring).
 * The door leads back to the Nether.
 */
import * as THREE from 'three';
import { giveTape } from '@/game/tapes';
import { box, canvasTex, cyl, glow, mat, sphere, woodPlanks } from '@/engine/build';
import { candles, jarShelf, moonWindow, ringRug, wallpaperTex } from '@/game/props/den';
import { Collision } from '@/engine/Collision';
import { t } from '@/i18n';
import { Avatar } from '@/game/Avatar';
import type { World, WorldFactory } from '@/game/types';
import { shellProps, shells } from '@/minigames/shells';

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const P = { parent: root };
  // ---- room 10 × 8 ----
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
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), mat(0x120808));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 3.4;
  root.add(ceil);
  // wainscoting
  const panel = mat(0x2a1210, { roughness: 0.5 });
  box(10, 1, 0.05, panel, { ...P, y: 0.5, z: -3.97 });
  box(0.05, 1, 8, panel, { ...P, x: -4.97, y: 0.5 });
  box(0.05, 1, 8, panel, { ...P, x: 4.97, y: 0.5 });
  // neon sign
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.7),
    new THREE.MeshBasicMaterial({
      toneMapped: false, transparent: true,
      map: canvasTex(512, 140, (c) => {
        c.font = '800 96px "Bricolage Grotesque", system-ui';
        c.textAlign = 'center';
        c.shadowColor = '#ff3a6a';
        c.shadowBlur = 30;
        c.fillStyle = '#ff9ab8';
        c.fillText('БАРЫГА', 256, 104);
      }),
    }),
  );
  sign.position.set(0, 2.5, -3.95);
  root.add(sign);
  const neon = new THREE.PointLight(0xff3a6a, 6, 7, 2);
  neon.position.set(0, 2.4, -3.4);
  root.add(neon);

  // ---- shell game table under a hanging lamp ----
  const wood = mat(0x4a2418, { roughness: 0.4, metalness: 0.1 });
  const lamp = new THREE.SpotLight(0xffe2b0, 20, 8, 0.6, 0.5, 1.5);
  lamp.position.set(0, 3.2, -1.2);
  lamp.target.position.set(0, 0, -1.2);
  lamp.castShadow = true;
  root.add(lamp, lamp.target);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.3, 24, 1, true), mat(0x3a1020, { side: THREE.DoubleSide, roughness: 0.4 }));
  shade.position.set(0, 2.85, -1.2);
  root.add(shade);
  sphere(0.08, glow(0xfff0c0, 6), { ...P, y: 2.76, z: -1.2, shadow: false }, 10);
  const shellAt = new THREE.Vector3(0, 0.82, -1.2);
  cyl(0.75, 0.75, 0.06, mat(0x1d5a3a, { roughness: 0.95 }), { ...P, x: shellAt.x, y: 0.79, z: shellAt.z }, 40);
  cyl(0.08, 0.2, 0.78, wood, { ...P, x: shellAt.x, y: 0.39, z: shellAt.z });
  const rug = ringRug(['#7a1a2a', '#b8862a', '#5a1020', '#d8b070'], 2.6, 1.9);
  rug.position.set(shellAt.x, 0.012, shellAt.z + 0.3);
  root.add(rug);
  // jar shelves either side of the sign, a night window, candles on the bar
  // the left one sits higher, above the bottle shelf of the bar
  for (const x of [-2.6, 2.6]) { const sh = jarShelf(x > 0 ? 1 : 0); sh.position.set(x, x < 0 ? 0.5 : 0, -3.8); root.add(sh); }
  const wnd = moonWindow();
  wnd.position.set(3.4, 1.9, 3.96);
  wnd.rotation.y = Math.PI;
  root.add(wnd);
  const S = shellProps(root, shellAt);
  S.ball.visible = false;
  const girls = [0xd9a37a, 0xf0c8a0, 0xc08060].map((skin, i) => {
    const a = new Avatar({ id: 'girl' + i, name: '', shirt: [0xff5a8a, 0x8a5aff, 0x5ae3ff][i], pants: 0x2a2030, skin, hair: [0x2a1a10, 0xf2d38a, 0x8a2a1a][i], shoes: 0x2a2030 });
    const ang = -0.6 + i * 0.6;
    a.root.position.set(shellAt.x + 1.05 * Math.sin(ang), 0, shellAt.z - 1.05 * Math.cos(ang));
    a.root.rotation.y = Math.PI + ang;
    root.add(a.root);
    return a;
  });

  // ---- exit door + bar decor ----
  box(1.2, 2.3, 0.08, mat(0x2a1410, { roughness: 0.6 }), { ...P, x: -3.4, y: 1.15, z: 3.96 });
  sphere(0.05, mat(0xd9c27a, { metalness: 0.9, roughness: 0.3 }), { ...P, x: -3.0, y: 1.1, z: 3.9 }, 10);
  box(3, 1.05, 0.6, wood, { ...P, x: -3.4, y: 0.52, z: -2.6 }, 0.04);
  for (let i = 0; i < 7; i++) cyl(0.05, 0.06, 0.3, mat([0x3a8a5a, 0x8a3a2a, 0xd9b45a][i % 3], { roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.85 }), { ...P, x: -4.6 + i * 0.35, y: 1.2, z: -3.7 }, 12);
  box(3, 0.05, 0.3, wood, { ...P, x: -3.4, y: 1.03, z: -3.75 });
  const flicker = candles(root, [[-4.4, 1.05, -2.6], [-2.5, 1.05, -2.6]]);
  root.add(new THREE.HemisphereLight(0xffb0a0, 0x2a0c0c, 0.6));
  const warm = new THREE.PointLight(0xffb070, 6, 12, 1.6);
  warm.position.set(1.5, 2.8, 1.5);
  root.add(warm);

  const col = new Collision();
  col.bounds = { x0: -4.8, z0: -3.8, x1: 4.8, z1: 3.8 };
  col.addC(shellAt.x, shellAt.z, 2.4, 2.2);
  col.add(-4.9, -2.9, -1.9, -2.3);

  const win = (losses: number) => {
    ctx.stopMinigame();
    // flawless game → golden cassette (classic rule)
    if (!losses) giveTape(ctx, 'table');
    if (ctx.items.give('ring')) ctx.hud.toast(t('tb.ring'), true, 5000);
  };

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
      girls.forEach((g, i) => {
        g.update(dt);
        if (!g.state.emote && Math.random() < dt * 0.05) g.emote((['laugh', 'wave', 'heart'] as const)[i]);
      });
      neon.intensity = 5 + Math.sin(time * 9) * 0.6 + (Math.random() < 0.01 ? -4 : 0);
      flicker(time);
    },
    dispose() {
      girls.forEach((g) => g.dispose());
    },
  };
  return world;
};
export default factory;
