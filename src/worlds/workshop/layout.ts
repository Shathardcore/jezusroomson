/**
 * The workshop hall behind the purple garage door in the city: the room's striped wallpaper and fairy
 * lights on a big scale, a neon sign, workbenches and tool walls, three plinths with miniatures
 * (race track, plane in rings, laser box: walk up + E opens that editor) and the laser lab floor at the back.
 */
import * as THREE from 'three';
import { box, canvasTex, cyl, label, mat, rng, woodPlanks } from '@/engine/build';
import { Collision } from '@/engine/Collision';

export const HALL = { x: 13, z: 11, h: 7 };
/** Laser lab grid centre (back of the hall) and cell size. */
export const LAB = { x: 0, z: -6.6, cell: 1.3 };
export const PLINTHS = [
  { kind: 'track' as const, x: -7, z: 3.2, color: 0xffd24a },
  { kind: 'rings' as const, x: 0, z: 3.2, color: 0x4ae0ff },
  { kind: 'laser' as const, x: 7, z: 3.2, color: 0xff4a6a },
];

function wallpaper(): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#463670'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 64) { x.fillStyle = 'rgba(255,255,255,.04)'; x.fillRect(i, 0, 28, h); x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(i + 28, 0, 4, h); }
    for (let y = 0; y < h; y += 64) for (let xx = 0; xx < w; xx += 64) {
      x.fillStyle = 'rgba(210,190,255,.07)';
      x.beginPath(); x.moveTo(xx + 14, y + 16); x.lineTo(xx + 22, y + 32); x.lineTo(xx + 14, y + 48); x.lineTo(xx + 6, y + 32); x.closePath(); x.fill();
    }
    const r = rng(4);
    for (let n = 0; n < 3600; n++) { x.fillStyle = `rgba(0,0,0,${r() * 0.05})`; x.fillRect(r() * w, r() * h, 2, 2); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function neonSign(text: string, color: string, w: number, h: number): THREE.Mesh {
  const tex = canvasTex(1024, Math.round((1024 * h) / w), (c, cw, ch) => {
    c.clearRect(0, 0, cw, ch);
    c.font = `900 ${Math.round(ch * 0.62)}px "Bricolage Grotesque", system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = color; c.shadowBlur = 30;
    c.fillStyle = color; c.fillText(text, cw / 2, ch / 2);
    c.shadowBlur = 8; c.fillStyle = '#fff'; c.globalAlpha = 0.75; c.fillText(text, cw / 2, ch / 2);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
}

export interface Mini { kind: 'track' | 'rings' | 'laser'; g: THREE.Group; spin: THREE.Object3D; bits: THREE.Object3D[] }

export function buildWorkshop() {
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = { x0: -HALL.x + 0.3, z0: -HALL.z + 0.3, x1: HALL.x - 0.3, z1: HALL.z - 0.3 };
  const P = { parent: root };

  // ---- shell ----
  const floorT = woodPlanks('#b88a52', 14, 5);
  floorT.repeat.set(6, 5);
  box(HALL.x * 2, 0.1, HALL.z * 2, mat(0xffffff, { map: floorT, roughness: 0.75 }), { ...P, y: -0.05 });
  const wt = wallpaper();
  wt.repeat.set(10, 3);
  const wallM = mat(0xffffff, { map: wt, roughness: 0.9 });
  const wt2 = wallpaper();
  wt2.repeat.set(8.5, 3);
  const wallM2 = mat(0xffffff, { map: wt2, roughness: 0.9 });
  box(HALL.x * 2, HALL.h, 0.3, wallM, { ...P, y: HALL.h / 2, z: -HALL.z });
  box(HALL.x * 2, HALL.h, 0.3, wallM, { ...P, y: HALL.h / 2, z: HALL.z });
  box(0.3, HALL.h, HALL.z * 2, wallM2, { ...P, x: -HALL.x, y: HALL.h / 2 });
  box(0.3, HALL.h, HALL.z * 2, wallM2, { ...P, x: HALL.x, y: HALL.h / 2 });
  const wain = mat(0x2a2036, { roughness: 0.7 });
  box(HALL.x * 2, 1.1, 0.34, wain, { ...P, y: 0.55, z: -HALL.z + 0.02 });
  box(HALL.x * 2, 1.1, 0.34, wain, { ...P, y: 0.55, z: HALL.z - 0.02 });
  box(0.34, 1.1, HALL.z * 2, wain, { ...P, x: -HALL.x + 0.02, y: 0.55 });
  box(0.34, 1.1, HALL.z * 2, wain, { ...P, x: HALL.x - 0.02, y: 0.55 });
  // dark ceiling with stars and steel beams
  const ceilT = canvasTex(512, 512, (c, w) => {
    c.fillStyle = '#16121f'; c.fillRect(0, 0, w, w);
    const r = rng(8);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(255,240,255,${0.2 + r() * 0.6})`; const s = r() < 0.1 ? 3 : 1.5; c.fillRect(r() * w, r() * w, s, s); }
  });
  box(HALL.x * 2, 0.2, HALL.z * 2, mat(0xffffff, { map: ceilT, roughness: 1, emissive: 0xffffff, emissiveMap: ceilT, emissiveIntensity: 0.4 }), { ...P, y: HALL.h + 0.1, shadow: false });
  const beamM = mat(0x2a2e38, { metalness: 0.6, roughness: 0.4 });
  for (let z = -8; z <= 8; z += 4) box(HALL.x * 2, 0.35, 0.3, beamM, { ...P, y: HALL.h - 0.2, z });

  // ---- fairy lights hanging between the beams ----
  const bulbG = new THREE.SphereGeometry(0.06, 8, 6);
  const bulbCols = [0xffc46b, 0xff8fd0, 0x7fe0ff, 0xb9ff8a];
  const bulbs: { m: THREE.Mesh; c: THREE.Color; ph: number }[] = [];
  const wireM = new THREE.LineBasicMaterial({ color: 0x111111 });
  for (let z = -8; z <= 8; z += 4) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) {
      const x = -HALL.x + 0.4 + (i / 60) * (HALL.x * 2 - 0.8);
      const sag = 0.55 * Math.abs(Math.sin((i / 60) * Math.PI * 4));
      pts.push(new THREE.Vector3(x, HALL.h - 0.4 - sag, z + 0.2));
      if (i % 2 === 0) {
        const c = new THREE.Color(bulbCols[(i / 2 + z) & 3]);
        const m = new THREE.Mesh(bulbG, new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false }));
        m.position.set(x, HALL.h - 0.48 - sag, z + 0.2);
        root.add(m);
        bulbs.push({ m, c, ph: i * 0.7 + z });
      }
    }
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM));
  }

  // ---- neon sign on the back wall + the exit door ----
  const sign = neonSign('МАСТЕРСКАЯ', '#c87aff', 9, 1.6);
  sign.position.set(0, 5.4, -HALL.z + 0.18);
  root.add(sign);
  const sub = neonSign('ЛАЗЕРНАЯ ЛАБОРАТОРИЯ', '#ff5a7a', 6, 0.6);
  sub.position.set(0, 4.35, -HALL.z + 0.18);
  root.add(sub);
  const doorM = mat(0x2a2236, { roughness: 0.6, metalness: 0.5 });
  box(4.2, 3.4, 0.12, doorM, { ...P, y: 1.7, z: HALL.z - 0.2 });
  const purple = new THREE.MeshBasicMaterial({ color: 0xb46bff, toneMapped: false });
  for (const s of [-1, 1]) box(0.08, 3.6, 0.06, purple, { ...P, x: s * 2.2, y: 1.8, z: HALL.z - 0.28, shadow: false });
  box(4.5, 0.08, 0.06, purple, { ...P, y: 3.55, z: HALL.z - 0.28, shadow: false });
  const exitSign = neonSign('ВЫХОД В ГОРОД', '#5be3a8', 3, 0.42);
  exitSign.position.set(0, 4.05, HALL.z - 0.2);
  exitSign.rotation.y = Math.PI;
  root.add(exitSign);

  // ---- workbenches and tool walls along the sides ----
  const benchTop = mat(0x7a5236, { roughness: 0.7 });
  const benchLeg = mat(0x2a2e38, { metalness: 0.5, roughness: 0.5 });
  const pegM = mat(0x3a2c4a, { roughness: 0.9 });
  const toolCols = [0xff4ad0, 0x4ae0ff, 0xffd24a, 0x7aff5a, 0xff7a3a];
  const r = rng(12);
  for (const s of [-1, 1]) for (const z of [-1.5, 6.5]) {
    const x = s * (HALL.x - 0.8);
    box(1.2, 0.08, 3.4, benchTop, { ...P, x, y: 0.95, z });
    for (const dz of [-1.5, 1.5]) for (const dx of [-0.45, 0.45]) box(0.08, 0.95, 0.08, benchLeg, { ...P, x: x + dx, y: 0.47, z: z + dz });
    col.addC(x, z, 1.3, 3.5, 0.99);
    box(0.06, 1.6, 3.4, pegM, { ...P, x: s * (HALL.x - 0.17), y: 2.1, z });
    for (let k = 0; k < 6; k++) {
      const c = toolCols[(k + (z > 0 ? 2 : 0)) % 5];
      box(0.05, 0.4 + r() * 0.5, 0.1, mat(c, { roughness: 0.4, metalness: 0.4 }), { ...P, x: s * (HALL.x - 0.22), y: 2.1 + (r() - 0.5) * 0.6, z: z - 1.4 + k * 0.56 });
    }
    // little boxes, a vice and a lamp on each bench
    for (let k = 0; k < 3; k++) box(0.4, 0.25 + r() * 0.2, 0.35, mat(toolCols[k], { roughness: 0.6 }), { ...P, x: x + (r() - 0.5) * 0.4, y: 1.1, z: z - 1.1 + k * 0.9 });
    const lamp = new THREE.PointLight(0xffd8a0, 3, 6, 2);
    lamp.position.set(x - s * 0.4, 2.2, z);
    root.add(lamp);
  }

  // ---- the three plinths with miniatures ----
  const minis: Mini[] = [];
  const plinthM = mat(0x241c30, { roughness: 0.5, metalness: 0.3 });
  const rimM = (c: number) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  for (const pl of PLINTHS) {
    const g = new THREE.Group();
    g.position.set(pl.x, 0, pl.z);
    root.add(g);
    cyl(1.25, 1.4, 0.95, plinthM, { parent: g, y: 0.47 }, 6);
    cyl(1.22, 1.22, 0.04, mat(0x16121f, { roughness: 0.3, metalness: 0.6 }), { parent: g, y: 0.96 }, 6);
    const rim = new THREE.Mesh(new THREE.RingGeometry(1.16, 1.27, 6).rotateX(-Math.PI / 2), rimM(pl.color));
    rim.position.y = 0.985;
    g.add(rim);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.85, 6).rotateX(-Math.PI / 2), rimM(pl.color));
    ring.position.y = 0.02;
    g.add(ring);
    col.addC(pl.x, pl.z, 2.4, 2.4, Infinity);
    const name = { track: 'ГОНКИ', rings: 'КОЛЬЦА', laser: 'ЛАЗЕРЫ' }[pl.kind];
    const lab = neonSign(name, '#' + pl.color.toString(16).padStart(6, '0'), 2.6, 0.55);
    lab.position.set(0, 2.35, 0);
    g.add(lab);
    const spin = new THREE.Group();
    spin.position.y = 1.0;
    spin.scale.setScalar(1.35);
    g.add(spin);
    const bits: THREE.Object3D[] = [];
    if (pl.kind === 'track') {
      const road = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.13, 4, 32).rotateX(Math.PI / 2), mat(0x4a4d55, { roughness: 0.8 }));
      road.scale.set(1, 0.3, 0.7);
      road.position.y = 0.03;
      spin.add(road);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.3), mat(0xc98a4a));
      ramp.position.set(0.75, 0.08, 0);
      ramp.rotation.x = 0.3;
      spin.add(ramp);
      for (const a of [1.2, 2.6, 4.4]) { const b = box(0.04, 0.04, 0.16, mat(a > 2 ? 0xff5a4a : 0xeeeae2), { parent: spin, x: Math.cos(a) * 0.95, y: 0.05, z: Math.sin(a) * 0.66 }); b.rotation.y = -a; }
      const car = new THREE.Group();
      box(0.14, 0.07, 0.26, mat(0xb03030, { metalness: 0.4, roughness: 0.3 }), { parent: car, y: 0.06 });
      box(0.12, 0.05, 0.12, mat(0x1a1a22, { metalness: 0.5, roughness: 0.2 }), { parent: car, y: 0.115, z: 0.02 });
      spin.add(car);
      bits.push(car);
    } else if (pl.kind === 'rings') {
      const gold = new THREE.MeshBasicMaterial({ color: 0xffd24a, toneMapped: false });
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        const rg = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 20), gold);
        rg.position.set(Math.cos(a) * 0.8, 0.5 + 0.25 * Math.sin(a * 2), Math.sin(a) * 0.8);
        rg.rotation.y = -a;
        spin.add(rg);
      }
      const plane = new THREE.Group();
      box(0.06, 0.06, 0.34, mat(0xd8dce4, { metalness: 0.4, roughness: 0.3 }), { parent: plane });
      box(0.4, 0.015, 0.09, mat(0xff4ad0, { roughness: 0.4 }), { parent: plane, z: -0.02 });
      box(0.14, 0.012, 0.05, mat(0xff4ad0, { roughness: 0.4 }), { parent: plane, z: 0.15 });
      spin.add(plane);
      bits.push(plane);
      // tiny roofs
      for (let k = 0; k < 5; k++) box(0.2, 0.1 + k * 0.06, 0.2, mat(0x8a8c98, { roughness: 0.8 }), { parent: spin, x: -0.5 + k * 0.25, y: 0.05 + k * 0.03, z: (k % 2 ? 0.2 : -0.25) });
    } else {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) box(0.27, 0.02, 0.27, mat(0x16121c, { roughness: 0.4, metalness: 0.5 }), { parent: spin, x: -0.45 + i * 0.3, y: 0.01, z: -0.3 + j * 0.3 });
      const red = new THREE.MeshBasicMaterial({ color: 0xff2a3a, toneMapped: false });
      const b1 = box(0.9, 0.015, 0.015, red, { parent: spin, x: -0.15, y: 0.1, z: -0.3, shadow: false });
      const b2 = box(0.015, 0.015, 0.6, red, { parent: spin, x: 0.3, y: 0.1, z: 0, shadow: false });
      bits.push(b1, b2);
      const mir = box(0.02, 0.14, 0.18, mat(0xe8eeff, { metalness: 1, roughness: 0.05 }), { parent: spin, x: 0.3, y: 0.1, z: -0.3 });
      mir.rotation.y = Math.PI / 4;
      box(0.12, 0.1, 0.1, mat(0xc9a24a, { metalness: 0.8, roughness: 0.3 }), { parent: spin, x: -0.6, y: 0.08, z: -0.3 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), mat(0x8a6aff, { emissive: 0x4a2aff, emissiveIntensity: 1, flatShading: true }));
      gem.position.set(0.3, 0.12, 0.3);
      spin.add(gem);
    }
    const light = new THREE.PointLight(pl.color, 5, 5, 2);
    light.position.set(0, 2, 0);
    g.add(light);
    minis.push({ kind: pl.kind, g, spin, bits });
  }

  // ---- laser lab floor frame (plates are built by the lab for each puzzle) ----
  box(11.4, 0.04, 7.4, mat(0x1a1424, { roughness: 0.5, metalness: 0.4 }), { ...P, x: LAB.x, y: 0.02, z: LAB.z });
  for (const [x, z, w, d] of [[0, LAB.z - 3.7, 11.4, 0.06], [0, LAB.z + 3.7, 11.4, 0.06], [-5.7, LAB.z, 0.06, 7.4], [5.7, LAB.z, 0.06, 7.4]]) box(w, 0.05, d, new THREE.MeshBasicMaterial({ color: 0xff4a6a, toneMapped: false }), { ...P, x, y: 0.05, z, shadow: false });

  // ---- light ----
  root.add(new THREE.HemisphereLight(0xc8b8ff, 0x2a1a30, 1.1));
  const key = new THREE.DirectionalLight(0xffe8d0, 1.2);
  key.position.set(6, 12, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 13, bottom: -13, near: 1, far: 40 });
  root.add(key);
  for (const [x, z, c] of [[-8, -6, 0xff8fd0], [8, -6, 0x7fe0ff], [0, 7, 0xffc46b]] as const) {
    const l = new THREE.PointLight(c, 8, 14, 1.6);
    l.position.set(x, 5, z);
    root.add(l);
  }
  void label;

  const tick = (t: number, dt: number) => {
    for (const b of bulbs) {
      const k = 0.55 + 0.45 * Math.sin(t * 2.2 + b.ph);
      (b.m.material as THREE.MeshBasicMaterial).color.copy(b.c).multiplyScalar(0.45 + k * 0.9);
    }
    (sign.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * 37) > 0.97 ? 0.6 : 1;
    for (const m of minis) {
      m.spin.rotation.y += dt * 0.25;
      if (m.kind === 'track') { const a = t * 1.6; m.bits[0].position.set(Math.cos(a) * 0.75, Math.max(0, Math.sin(a * 1) > 0.97 ? 0.1 : 0), Math.sin(a) * 0.53); m.bits[0].rotation.y = -a; }
      if (m.kind === 'rings') { const a = t * 1.1; m.bits[0].position.set(Math.cos(a) * 0.8, 0.5 + 0.25 * Math.sin(a * 2), Math.sin(a) * 0.8); m.bits[0].rotation.set(0, -a + Math.PI, Math.sin(a * 2) * 0.4); }
      if (m.kind === 'laser') { const k = 0.6 + 0.4 * Math.sin(t * 9); m.bits.forEach((b) => b.scale.set(b.scale.x, k, b.scale.z)); }
    }
  };

  return { root, col, minis, tick };
}
