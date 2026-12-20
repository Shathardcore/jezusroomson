/**
 * Arena: the flat roof of a tall block above the foggy city at dusk.
 * Main roof 64×44 m (feet height 0), parapet all round, two stairwell huts (team bases),
 * two raised decks with stairs (high ground for the rifle), AC units, crates, skylights,
 * a water tower, string lights and the neon JEZUSROOMSON billboard. Below: the city skyline in fog.
 */
import * as THREE from 'three';
import { box, cyl, glow, mat, noiseTex, rng } from '@/engine/build';
import { Collision } from '@/engine/Collision';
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

export function buildArena() {
  const root = new THREE.Group();
  const C = new Collision();
  C.bounds = { x0: -HX, z0: -HZ, x1: HX, z1: HZ };
  const R = rng(41);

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

  // ---- stairwell huts (team bases): 6×6, 3.4 m, door facing the centre
  const hutM = mat(0x7a6a80, { roughness: 0.85 });
  const doorM = mat(0x2a2430, { roughness: 0.5, metalness: 0.4 });
  const teamC = { a: 0x4aa8ff, b: 0xff5a6a };
  for (const [s, k] of [[-1, 'a'], [1, 'b']] as const) {
    const cx = s * 29;
    box(6, 3.4, 8, hutM, { parent: root, x: cx, y: 1.7 });
    box(6.3, 0.2, 8.3, capM, { parent: root, x: cx, y: 3.5 });
    C.addC(cx, 0, 6, 8);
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
  C.addC(KIOSK.x, KIOSK.z, 0.9, 0.6);
  // exit door on the side of the blue hut (back to the city)
  box(0.1, 2.3, 1.4, doorM, { parent: root, x: EXIT.x + 0.02, y: 1.15, z: EXIT.z });
  box(0.06, 0.12, 1.6, glow(0xffd24a, 2), { parent: root, x: EXIT.x, y: 2.5, z: EXIT.z, shadow: false });

  // ---- raised decks (north and south) with stairs on both ends: 10×5 at 1.5 m
  const deckM = mat(0x5a5262, { roughness: 0.7, metalness: 0.3 });
  const railM = mat(0x2a2632, { roughness: 0.4, metalness: 0.6 });
  for (const s of [-1, 1]) {
    const z = s * 15;
    box(10, 0.25, 5, deckM, { parent: root, y: 1.38, z });
    for (const lx of [-4.6, 4.6]) for (const lz of [-2.2, 2.2]) box(0.25, 1.38, 0.25, railM, { parent: root, x: lx, y: 0.69, z: z + lz });
    C.add(-5, z - 2.5, 5, z + 2.5, 1.5);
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
  const crate = (x: number, z: number, h = 1, s = 1.1) => { box(s, h, s, crateM, { parent: root, x, y: h / 2, z, ry: R() * 0.4 }); C.addC(x, z, s, s, h); };
  crate(-8, -16); crate(-6.9, -16.3, 1.6); crate(8, 16); crate(6.9, 16.3, 1.6); crate(-22, 10); crate(22, -10); crate(-16, 19); crate(16, -19);
  crate(0, -5, 0.9, 1.4); crate(0, 5, 0.9, 1.4);
  const glassM = new THREE.MeshStandardMaterial({ color: 0x9ad0ff, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45, emissive: 0x3a5a8a, emissiveIntensity: 0.5 });
  for (const [x, z] of [[-18, 0], [18, 0]] as const) {
    box(3, 0.3, 4, glassM, { parent: root, x, y: 0.15, z, shadow: false });
    box(3.2, 0.32, 0.12, capM, { parent: root, x, y: 0.16, z: z - 2 });
    box(3.2, 0.32, 0.12, capM, { parent: root, x, y: 0.16, z: z + 2 });
    C.addC(x, z, 3, 4, 0.3);
  }
  for (const [x, z] of [[-30, -20], [30, 20], [-26, 20], [26, -20]] as const) { box(0.9, 2.4, 0.9, brickM, { parent: root, x, y: 1.2, z }); C.addC(x, z, 0.9, 0.9); }

  // ---- water tower on legs (south-east corner): legs are thin colliders, you can walk under
  const tankM = mat(0x7a5a40, { roughness: 0.8 });
  const wt = new THREE.Group();
  wt.position.set(23, 0, -15);
  root.add(wt);
  for (const [lx, lz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) { box(0.2, 4.2, 0.2, railM, { parent: wt, x: lx, y: 2.1, z: lz }); C.addC(23 + lx, -15 + lz, 0.22, 0.22); }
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

  // ---- string lights (classic fairy lights) between poles over the middle
  const poleM = railM;
  const bulbs: THREE.Vector3[] = [];
  const poles: [number, number][] = [[-14, -20.5], [14, -20.5], [14, 20.5], [-14, 20.5]];
  for (const [x, z] of poles) { box(0.12, 4.5, 0.12, poleM, { parent: root, x, y: 2.25, z }); C.addC(x, z, 0.14, 0.14); }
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

  return { root, C, fans, lightsIM, bulbCount: bulbs.length };
}
