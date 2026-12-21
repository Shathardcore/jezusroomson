/**
 * Arena: the flat roof of a tall block above the foggy city at dusk.
 * Main roof 64×44 m (feet height 0), parapet all round, two stairwell huts (team bases),
 * two raised decks with stairs (high ground for the rifle), AC units, crates, skylights,
 * a water tower, string lights and the neon JEZUSROOMSON billboard. Below: the city skyline in fog.
 */
import * as THREE from 'three';
import { box, cyl, glow, mat, noiseTex, rng } from '@/engine/build';
import { Collision, type AABB } from '@/engine/Collision';
import type { RayBox } from '@/game/ballistics';
import { facadeMaterial, STYLES } from '../city/facades';

export const HX = 32, HZ = 22;
/** Team bases (stairwell huts): spawn just in front of the door. */
export const BASES = { a: new THREE.Vector3(-24.6, 0, 0), b: new THREE.Vector3(24.6, 0, 0) };
/** Free-for-all spawn points (spread over the roof, away from the decks). */
export const SPAWNS: [number, number][] = [
  [-26, -16], [-26, 16], [26, -16], [26, 16], [-12, -18], [12, 18], [-12, 18], [12, -18], [0, -8], [0, 8], [-20, 0], [20, 0],
];
/** Where pickups may appear (zone mode spreads guns here; ffa/cap put the launcher on the north deck). */
export const PICK_SPOTS: [number, number, number][] = [
  [0, -15, 1.5], [0, 15, 1.5], [-18, -10, 0], [18, 10, 0], [-18, 10, 0], [18, -10, 0], [-8, 0, 0], [8, 0, 0],
  [-24, -18, 0], [24, 18, 0], [-24, 18, 0], [24, -18, 0], [-6, -19, 0], [6, 19, 0], [-29, 8, 0], [29, -8, 0],
];
/** Lobby kiosk (match terminal) and the stair door back to the city. */
export const KIOSK = new THREE.Vector3(-21, 0, 6.5);
export const EXIT = new THREE.Vector3(-29.9, 0, -4.2);

/** Things that break: wooden crates (splinter, then gone until the next match) and red barrels (explode). */
export interface Breakable { kind: 'crate' | 'barrel'; mesh: THREE.Object3D; box: AABB; at: THREE.Vector3; hp: number }
/** Loose props that tumble from bullets and blasts (cosmetic, every client simulates its own). */
export interface Loose { obj: THREE.Object3D; h: number; r: number; mass: number }
export const CRATE_HP = 110, BARREL_HP = 45, BARREL_R = 4.6, BARREL_DMG = 95;

export function buildArena() {
  const root = new THREE.Group();
  const C = new Collision();
  C.bounds = { x0: -HX, z0: -HZ, x1: HX, z1: HZ };
  const R = rng(41);
  const rb = (b: AABB, o: { vh?: number; ry0?: number; mat?: RayBox['mat'] }) => Object.assign(b as AABB & RayBox, o);
  /** extra boxes bullets hit but players never touch (parapet, tank, billboard) */
  const rayOnly: RayBox[] = [];
  const breakables: Breakable[] = [];
  const loose: Loose[] = [];

  // ---- roof slab: tar with seams and stains
  const tarTex = noiseTex('#4a4652', 0.1, 12, 512);
  tarTex.wrapS = tarTex.wrapT = THREE.RepeatWrapping;
  tarTex.repeat.set(10, 7);
  const tarM = new THREE.MeshStandardMaterial({ map: tarTex, roughness: 0.92, color: 0xbfb8cc });
  box(HX * 2 + 1.2, 1.2, HZ * 2 + 1.2, tarM, { parent: root, y: -0.6 }).receiveShadow = true;
  const seamM = mat(0x3a3742, { roughness: 1 });
  for (let x = -HX + 8; x < HX; x += 8) box(0.08, 0.02, HZ * 2, seamM, { parent: root, x, y: 0.011, shadow: false });
  for (let z = -HZ + 8; z < HZ; z += 8) box(HX * 2, 0.02, 0.08, seamM, { parent: root, z, y: 0.012, shadow: false });
  // walkway tiles to the huts (paler concrete)
  const tileM = mat(0x8a8494, { roughness: 0.85 });
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) box(1.4, 0.04, 1.4, tileM, { parent: root, x: s * (24.5 - i * 1.6), y: 0.02, z: 0, shadow: false });

  // ---- parapet (visual 1.1 m, collision = outer bounds) with a metal cap
  const brickM = mat(0x6a5a6e, { roughness: 0.9 });
  const capM = mat(0x9a96a2, { roughness: 0.5, metalness: 0.4 });
  for (const s of [-1, 1]) {
    box(HX * 2 + 1.2, 1.1, 0.6, brickM, { parent: root, z: s * (HZ + 0.3), y: 0.55 });
    box(HX * 2 + 1.4, 0.08, 0.75, capM, { parent: root, z: s * (HZ + 0.3), y: 1.14 });
    box(0.6, 1.1, HZ * 2 + 1.2, brickM, { parent: root, x: s * (HX + 0.3), y: 0.55 });
    box(0.75, 0.08, HZ * 2 + 1.4, capM, { parent: root, x: s * (HX + 0.3), y: 1.14 });
  }

  rayOnly.push(
    { x0: -HX - 0.6, x1: HX + 0.6, z0: -HZ - 0.6, z1: -HZ, top: 1.18 }, { x0: -HX - 0.6, x1: HX + 0.6, z0: HZ, z1: HZ + 0.6, top: 1.18 },
    { x0: -HX - 0.6, x1: -HX, z0: -HZ, z1: HZ, top: 1.18 }, { x0: HX, x1: HX + 0.6, z0: -HZ, z1: HZ, top: 1.18 },
  );

  // ---- stairwell huts (team bases): 6×6, 3.4 m, door facing the centre
  const hutM = mat(0x7a6a80, { roughness: 0.85 });
  const doorM = mat(0x2a2430, { roughness: 0.5, metalness: 0.4 });
  const teamC = { a: 0x4aa8ff, b: 0xff5a6a };
  for (const [s, k] of [[-1, 'a'], [1, 'b']] as const) {
    const cx = s * 29;
    box(6, 3.4, 8, hutM, { parent: root, x: cx, y: 1.7 });
    box(6.3, 0.2, 8.3, capM, { parent: root, x: cx, y: 3.5 });
    rb(C.addC(cx, 0, 6, 8), { vh: 3.6 });
    box(0.1, 2.3, 1.4, doorM, { parent: root, x: cx - s * 3.02, y: 1.15 });
    box(0.06, 0.12, 1.6, glow(teamC[k], 2.4), { parent: root, x: cx - s * 3.04, y: 2.5, shadow: false });
    const lamp = new THREE.PointLight(teamC[k], 6, 9, 1.8);
    lamp.position.set(cx - s * 3.6, 2.6, 0);
    root.add(lamp);
    // team stripe on the floor
    box(0.3, 0.03, 8, glow(teamC[k], 0.6), { parent: root, x: cx - s * 4.2, y: 0.02, shadow: false });
  }
  // the lobby kiosk (match terminal) next to the blue hut
  box(0.9, 1.25, 0.6, doorM, { parent: root, x: KIOSK.x, y: 0.62, z: KIOSK.z });
  box(0.8, 0.5, 0.05, glow(0x5be3a8, 1.4), { parent: root, x: KIOSK.x, y: 1.1, z: KIOSK.z + 0.31, rx: -0.3, shadow: false });
  rb(C.addC(KIOSK.x, KIOSK.z, 0.9, 0.6), { vh: 1.25 });
  // exit door on the side of the blue hut (back to the city)
  // (the hut's side wall is at z = -4: the door lies flat on it, facing -Z)
  box(1.4, 2.3, 0.1, doorM, { parent: root, x: EXIT.x, y: 1.15, z: -4.03 });
  box(1.6, 0.12, 0.06, glow(0xffd24a, 2), { parent: root, x: EXIT.x, y: 2.5, z: -4.06, shadow: false });

  // ---- raised decks (north and south) with stairs on both ends: 10×5 at 1.5 m
  const deckM = mat(0x5a5262, { roughness: 0.7, metalness: 0.3 });
  const railM = mat(0x2a2632, { roughness: 0.4, metalness: 0.6 });
  for (const s of [-1, 1]) {
    const z = s * 15;
    box(10, 0.25, 5, deckM, { parent: root, y: 1.38, z });
    for (const lx of [-4.6, 4.6]) for (const lz of [-2.2, 2.2]) box(0.25, 1.38, 0.25, railM, { parent: root, x: lx, y: 0.69, z: z + lz });
    rb(C.add(-5, z - 2.5, 5, z + 2.5, 1.5), { ry0: 1.25 });
    // back rail (towards the parapet) so you can't fall off; front stays open to jump down
    box(10, 0.06, 0.06, railM, { parent: root, y: 2.4, z: z + s * 2.45 });
    for (let i = 0; i <= 5; i++) box(0.06, 0.9, 0.06, railM, { parent: root, x: -5 + i * 2, y: 1.95, z: z + s * 2.45 });
    // stairs, 5 steps of 0.3 m on both short ends
    for (const e of [-1, 1]) for (let k = 0; k < 5; k++) {
      const top = 0.3 * (k + 1);
      const x0 = e * (5 + (4 - k) * 0.55 + 0.55);
      box(0.55, top, 2.2, deckM, { parent: root, x: x0 - e * 0.275, y: top / 2, z });
      C.add(x0 - e * 0.55, z - 1.1, x0, z + 1.1, top);
    }
  }

  // ---- cover: AC units (1 m, climbable with a jump), crates, skylights, chimneys
  const acM = mat(0xb8b4c0, { roughness: 0.45, metalness: 0.5 });
  const ventM = mat(0x2a2832, { roughness: 0.6, metalness: 0.6 });
  const fans: THREE.Mesh[] = [];
  const ac = (x: number, z: number, ry = 0) => {
    const w = ry ? 1.4 : 2.2, d = ry ? 2.2 : 1.4;
    box(w, 1, d, acM, { parent: root, x, y: 0.5, z });
    const f = cyl(0.42, 0.42, 0.05, ventM, { parent: root, x, y: 1.03, z }, 16);
    const blade = box(0.78, 0.02, 0.12, acM, { parent: f, y: 0.04 });
    void blade;
    fans.push(f);
    C.addC(x, z, w, d, 1);
  };
  ac(-12, -8); ac(12, 8); ac(-12, 8, 1); ac(12, -8, 1); ac(-20, -14); ac(20, 14); ac(4, 0, 1); ac(-4, 0, 1);
  const crateM = mat(0x8a6a48, { roughness: 0.85 });
  const crate = (x: number, z: number, h = 1, s = 1.1) => {
    const m = box(s, h, s, crateM, { parent: root, x, y: h / 2, z, ry: R() * 0.4 });
    const b = rb(C.addC(x, z, s, s, h, 'cr' + breakables.length), { mat: 'wood' });
    breakables.push({ kind: 'crate', mesh: m, box: b, at: new THREE.Vector3(x, h / 2, z), hp: CRATE_HP });
  };
  crate(-8, -16); crate(-6.9, -16.3, 1.6); crate(8, 16); crate(6.9, 16.3, 1.6); crate(-22, 10); crate(22, -10); crate(-16, 19); crate(16, -19);
  crate(0, -5, 0.9, 1.4); crate(0, 5, 0.9, 1.4);
  const glassM = new THREE.MeshStandardMaterial({ color: 0x9ad0ff, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45, emissive: 0x3a5a8a, emissiveIntensity: 0.5 });
  for (const [x, z] of [[-18, 0], [18, 0]] as const) {
    box(3, 0.3, 4, glassM, { parent: root, x, y: 0.15, z, shadow: false });
    box(3.2, 0.32, 0.12, capM, { parent: root, x, y: 0.16, z: z - 2 });
    box(3.2, 0.32, 0.12, capM, { parent: root, x, y: 0.16, z: z + 2 });
    rb(C.addC(x, z, 3, 4, 0.3), { mat: 'glass' });
  }
  for (const [x, z] of [[-30, -20], [30, 20], [-26, 20], [26, -20]] as const) { box(0.9, 2.4, 0.9, brickM, { parent: root, x, y: 1.2, z }); rb(C.addC(x, z, 0.9, 0.9), { vh: 2.4 }); }

  // ---- water tower on legs (south-east corner): legs are thin colliders, you can walk under
  const tankM = mat(0x7a5a40, { roughness: 0.8 });
  const wt = new THREE.Group();
  wt.position.set(23, 0, -15);
  root.add(wt);
  for (const [lx, lz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) { box(0.2, 4.2, 0.2, railM, { parent: wt, x: lx, y: 2.1, z: lz }); rb(C.addC(23 + lx, -15 + lz, 0.22, 0.22), { vh: 4.2 }); }
  rayOnly.push({ x0: 21.5, x1: 24.5, z0: -16.5, z1: -13.5, top: 7.4, ry0: 4.2 });
  cyl(2.1, 2.1, 3, tankM, { parent: wt, y: 5.7 }, 20);
  cyl(0.2, 2.3, 1.1, mat(0x4a3a30, { roughness: 0.8 }), { parent: wt, y: 7.75 }, 20);
  for (let i = 0; i < 3; i++) cyl(2.15, 2.15, 0.08, railM, { parent: wt, y: 4.6 + i * 1.1 }, 20);

  // ---- neon billboard on the north parapet
  const bb = new THREE.Group();
  bb.position.set(0, 0, -HZ - 1.2);
  root.add(bb);
  for (const x of [-7, 7]) box(0.25, 5.5, 0.25, railM, { parent: bb, x, y: 2.75, z: -0.3 });
  box(15, 3, 0.2, mat(0x1a1424, { roughness: 0.7 }), { parent: bb, y: 4.4 });
  const nc = document.createElement('canvas');
  nc.width = 1024; nc.height = 192;
  const nx = nc.getContext('2d')!;
  nx.fillStyle = '#120c1c'; nx.fillRect(0, 0, 1024, 192);
  nx.font = '900 118px "Bricolage Grotesque", system-ui, sans-serif';
  nx.textAlign = 'center'; nx.textBaseline = 'middle';
  nx.shadowColor = '#ff4adf'; nx.shadowBlur = 28; nx.fillStyle = '#ff4adf';
  nx.fillText('JEZUSROOMSON', 512, 100);
  nx.shadowBlur = 0; nx.fillStyle = '#ffd8f6'; nx.fillText('JEZUSROOMSON', 512, 100);
  const ntx = new THREE.CanvasTexture(nc);
  ntx.colorSpace = THREE.SRGBColorSpace;
  ntx.anisotropy = 8;
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 2.74), new THREE.MeshBasicMaterial({ map: ntx, toneMapped: false }));
  neon.position.set(0, 4.4, 0.12);
  bb.add(neon);
  const neonL = new THREE.PointLight(0xff4adf, 14, 22, 1.6);
  neonL.position.set(0, 4.4, 2.5);
  bb.add(neonL);
  rayOnly.push({ x0: -7.5, x1: 7.5, z0: -HZ - 1.4, z1: -HZ - 1.1, top: 5.9, ry0: 2.9 });

  // ---- more cover (mirrored through the centre so both bases get the same lanes)
  const concM = mat(0xa8a2b0, { roughness: 0.9 });
  const stripeM = mat(0xffc23a, { roughness: 0.6 });
  // jersey barriers around the capture point: hip-high, you shoot over them
  const jersey = (x: number, z: number, along: 'x' | 'z') => {
    const w = along === 'x' ? 2.4 : 0.6, d = along === 'x' ? 0.6 : 2.4;
    box(w, 0.95, d, concM, { parent: root, x, y: 0.475, z }, 0.08);
    box(along === 'x' ? 2.42 : 0.62, 0.12, along === 'x' ? 0.62 : 2.42, stripeM, { parent: root, x, y: 0.72, z, shadow: false });
    C.addC(x, z, w, d, 0.95);
  };
  jersey(-8, -4, 'z'); jersey(8, 4, 'z'); jersey(-3.5, 9, 'x'); jersey(3.5, -9, 'x');
  // brick half walls with a metal cap on the side lanes
  const halfWall = (x: number, z: number, along: 'x' | 'z') => {
    const w = along === 'x' ? 3 : 0.4, d = along === 'x' ? 0.4 : 3;
    box(w, 1.15, d, brickM, { parent: root, x, y: 0.575, z });
    box(w + 0.12, 0.06, d + 0.12, capM, { parent: root, x, y: 1.18, z });
    C.addC(x, z, w, d, 1.2);
  };
  halfWall(-16, -6, 'x'); halfWall(16, 6, 'x'); halfWall(-14, 13, 'z'); halfWall(14, -13, 'z');
  // air ducts in front of the decks: long, chest-high, with round vents
  const ductM = mat(0xc4c0cc, { roughness: 0.35, metalness: 0.7 });
  for (const s of [-1, 1]) {
    const z = s * 11;
    box(6, 0.8, 0.9, ductM, { parent: root, x: 0, y: 0.48, z });
    for (const x of [-3.2, 3.2]) box(0.3, 0.08, 1.1, railM, { parent: root, x, y: 0.04, z, shadow: false });
    for (const x of [-1.6, 1.6]) { cyl(0.22, 0.22, 0.5, ductM, { parent: root, x, y: 1.1, z }, 12); cyl(0.3, 0.3, 0.06, ventM, { parent: root, x, y: 1.36, z }, 12); }
    C.addC(0, z, 6, 0.9, 0.88);
  }
  // storage sheds on the flanks (tall: break line of sight)
  const shedM = mat(0x5a6a7a, { roughness: 0.6, metalness: 0.5 });
  for (const s of [-1, 1]) {
    const x = s * 13, z = s * -15;
    box(3.6, 2.6, 2.4, shedM, { parent: root, x, y: 1.3, z });
    for (let i = 0; i < 7; i++) box(0.05, 2.5, 2.42, railM, { parent: root, x: x - 1.5 + i * 0.5, y: 1.3, z, shadow: false });
    box(3.8, 0.1, 2.6, capM, { parent: root, x, y: 2.65, z });
    rb(C.addC(x, z, 3.6, 2.4), { vh: 2.7 });
  }
  // antenna platform (mirror of the water tower): jump up for a view over the west half
  {
    const x = -23, z = 15;
    box(3.2, 1, 3.2, deckM, { parent: root, x, y: 0.5, z });
    C.addC(x, z, 3.2, 3.2, 1);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.9, 18, 8, 0, Math.PI * 2, 0, 1.1), mat(0xe8e4ee, { roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }));
    dish.position.set(x + 0.6, 2.1, z + 0.6);
    dish.rotation.set(-0.9, 0.8, 0);
    dish.castShadow = true;
    root.add(dish);
    box(0.1, 1.2, 0.1, railM, { parent: root, x: x + 0.6, y: 1.6, z: z + 0.6 });
    box(0.06, 4.5, 0.06, railM, { parent: root, x: x - 1.2, y: 3.25, z: z - 1.2 });
    box(0.12, 0.12, 0.12, glow(0xff3a4a, 3), { parent: root, x: x - 1.2, y: 5.5, z: z - 1.2, shadow: false });
  }
  // red barrels: shoot them and they go off (chain reactions welcome)
  const barrelM = mat(0xc22a2a, { roughness: 0.45, metalness: 0.4 });
  const hazM = glow(0xffd24a, 0.5);
  for (const [x, z] of [[-6.5, 9.5], [6.5, -9.5], [-15.5, -3.6], [15.5, 3.6], [-10, -19], [10, 19]] as const) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    cyl(0.4, 0.4, 1, barrelM, { parent: g, y: 0.5 }, 16);
    for (const y of [0.18, 0.82]) cyl(0.415, 0.415, 0.05, railM, { parent: g, y }, 16);
    cyl(0.41, 0.41, 0.14, hazM, { parent: g, y: 0.5 }, 16);
    cyl(0.07, 0.07, 0.06, railM, { parent: g, x: 0.18, y: 1.02 }, 8);
    root.add(g);
    const b = C.addC(x, z, 0.8, 0.8, 1, 'bx' + breakables.length);
    breakables.push({ kind: 'barrel', mesh: g, box: b, at: new THREE.Vector3(x, 0.5, z), hp: BARREL_HP });
  }
  // loose props: cones, paint buckets, cardboard boxes, a tyre
  const coneM = mat(0xff7a2a, { roughness: 0.6 });
  const whiteM = mat(0xf2eef6, { roughness: 0.5 });
  const cardM = mat(0xb08a5a, { roughness: 0.9 });
  const tyreM = mat(0x1e1c22, { roughness: 0.9 });
  const looseAt: [string, number, number][] = [
    ['cone', -20.5, -2.4], ['cone', -20.5, 2.4], ['cone', 20.5, 2.4], ['cone', 20.5, -2.4], ['cone', -9.2, 6.4], ['cone', 9.2, -6.4],
    ['bucket', -11.4, -6.9], ['bucket', 11.4, 6.9], ['bucket', -1.2, 12.3], ['bucket', 1.2, -12.3],
    ['card', -18.6, 12.2], ['card', 18.6, -12.2], ['card', -5.8, -14.1], ['card', 5.8, 14.1], ['card', 26.2, 6.5], ['card', -26.2, -6.5],
    ['tyre', -3, 4.2], ['tyre', 3, -4.2],
  ];
  for (const [k, x, z] of looseAt) {
    const g = new THREE.Group();
    let h = 0.2, r = 0.2, mass = 0.6;
    if (k === 'cone') {
      cyl(0.03, 0.17, 0.48, coneM, { parent: g }, 12);
      cyl(0.11, 0.135, 0.09, whiteM, { parent: g, y: 0.02 }, 12);
      box(0.4, 0.04, 0.4, coneM, { parent: g, y: -0.22 });
      h = 0.25; r = 0.18; mass = 0.4;
    } else if (k === 'bucket') {
      cyl(0.17, 0.14, 0.34, whiteM, { parent: g }, 14);
      cyl(0.172, 0.172, 0.07, mat(0x4aa8ff, { roughness: 0.5 }), { parent: g, y: 0.08 }, 14);
      h = 0.17; r = 0.17; mass = 0.7;
    } else if (k === 'card') {
      box(0.55, 0.4, 0.45, cardM, { parent: g });
      box(0.56, 0.05, 0.1, mat(0xd8c8a0, { roughness: 0.9 }), { parent: g, y: 0.18, shadow: false });
      h = 0.2; r = 0.25; mass = 0.5;
    } else {
      const ty = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.12, 8, 18), tyreM);
      ty.rotation.x = Math.PI / 2;
      ty.castShadow = true;
      g.add(ty);
      h = 0.12; r = 0.4; mass = 1.4;
    }
    g.position.set(x, h, z);
    g.rotation.y = R() * 6;
    root.add(g);
    loose.push({ obj: g, h, r, mass });
  }

  // ---- string lights (classic fairy lights) between poles over the middle
  const poleM = railM;
  const bulbs: THREE.Vector3[] = [];
  const poles: [number, number][] = [[-14, -20.5], [14, -20.5], [14, 20.5], [-14, 20.5]];
  for (const [x, z] of poles) { box(0.12, 4.5, 0.12, poleM, { parent: root, x, y: 2.25, z }); rb(C.addC(x, z, 0.14, 0.14), { vh: 4.5 }); }
  const lines: [number, number, number, number][] = [[-14, -20.5, 14, 20.5], [14, -20.5, -14, 20.5], [-14, -20.5, 14, -20.5], [-14, 20.5, 14, 20.5]];
  for (const [x0, z0, x1, z1] of lines) {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.3);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      bulbs.push(new THREE.Vector3(x0 + (x1 - x0) * k, 4.4 - Math.sin(k * Math.PI) * 1.1, z0 + (z1 - z0) * k));
    }
  }
  const bulbG = new THREE.SphereGeometry(0.07, 8, 6);
  const bulbM = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const lightsIM = new THREE.InstancedMesh(bulbG, bulbM, bulbs.length);
  const pal = [0xffd27a, 0xff6ad5, 0x7ad8ff, 0x9aff8a];
  const tmpM = new THREE.Matrix4(), tc = new THREE.Color();
  bulbs.forEach((p, i) => { tmpM.makeTranslation(p.x, p.y, p.z); lightsIM.setMatrixAt(i, tmpM); lightsIM.setColorAt(i, tc.setHex(pal[i % 4]).multiplyScalar(2.2)); });
  root.add(lightsIM);
  const warm = new THREE.PointLight(0xffc890, 10, 30, 1.5);
  warm.position.set(0, 4, 0);
  root.add(warm);

  // ---- sky light: low violet-orange dusk sun + hemisphere
  const hemi = new THREE.HemisphereLight(0xd8c8f0, 0x3a3048, 1.1);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb48a, 2.2);
  sun.position.set(-40, 26, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -36; sc.right = 36; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 120;
  sun.shadow.bias = -0.0005;
  root.add(sun, sun.target);

  // ---- the city below: instanced facade boxes in fog (same materials as the city)
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const per: THREE.Matrix4[][] = Array.from({ length: STYLES }, () => []);
  for (let gx = -6; gx <= 6; gx++) for (let gz = -6; gz <= 6; gz++) {
    const cx = gx * 26, cz = gz * 26;
    if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue;
    const w = 12 + R() * 10, d = 12 + R() * 10;
    const near = Math.max(Math.abs(gx), Math.abs(gz)) <= 2;
    const top = near ? -10 + R() * 26 : -4 - R() * 30;
    const bottom = -90;
    const h = top - bottom;
    per[Math.floor(R() * STYLES)].push(new THREE.Matrix4().compose(new THREE.Vector3(cx + (R() - 0.5) * 6, bottom + h / 2, cz + (R() - 0.5) * 6), new THREE.Quaternion(), new THREE.Vector3(w, h, d)));
  }
  // our own block's walls (under the parapet)
  per[2].push(new THREE.Matrix4().compose(new THREE.Vector3(0, -45.6, 0), new THREE.Quaternion(), new THREE.Vector3(HX * 2 + 1.2, 89, HZ * 2 + 1.2)));
  per.forEach((ms, s) => {
    if (!ms.length) return;
    const im = new THREE.InstancedMesh(geo, facadeMaterial(s), ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.frustumCulled = false;
    root.add(im);
  });

  return { root, C, fans, lightsIM, bulbCount: bulbs.length, rayOnly, breakables, loose };
}
