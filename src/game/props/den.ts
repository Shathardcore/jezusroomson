/**
 * Cozy interior props shared by small rooms (the den under the lava, the attic), ported from the
 * classic `room()` helper: striped dotted wallpaper, a round ring rug, shelves with coloured jars,
 * candles with flickering flames and a night window with a crescent moon.
 */
import * as THREE from 'three';
import { box, canvasTex, mat } from '@/engine/build';

export function wallpaperTex(base: string, accent: string, rx = 4, ry = 2): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? accent : 'rgba(0,0,0,.06)'; x.fillRect((i * w) / 8, 0, w / 16, h); }
    x.fillStyle = accent;
    for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) { x.beginPath(); x.arc((i * w) / 4 + w / 8 + (j % 2) * (w / 8), (j * h) / 6 + h / 12, 5, 0, 7); x.fill(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

export function ringRug(colors: string[], sx: number, sz: number): THREE.Mesh {
  const tex = canvasTex(256, 256, (x, w) => {
    const c = w / 2;
    for (let r = 0; r < 9; r++) { x.fillStyle = colors[r % colors.length]; x.beginPath(); x.arc(c, c, c - r * 13, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(255,255,255,.15)';
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; x.beginPath(); x.arc(c + Math.cos(a) * c * 0.55, c + Math.sin(a) * c * 0.55, 6, 0, 7); x.fill(); }
  });
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat(0xc8b8b0, { map: tex, roughness: 1 }, false));
  rug.rotation.x = -Math.PI / 2;
  rug.scale.set(sx, sz, 1);
  rug.receiveShadow = true;
  return rug;
}

/** Two-tier shelf with jars, centred at (x, z) against a wall facing +Z (rotate the group otherwise). */
export function jarShelf(seed = 0): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(0x5a3a22, { roughness: 0.7 });
  const cols = [0xc84a4a, 0x4aa0c8, 0xe0c040, 0x70c060, 0xb070d0];
  for (let k = 0; k < 2; k++) {
    const y = 1.35 + k * 0.6;
    box(1.3, 0.05, 0.3, wood, { parent: g, y });
    box(0.04, 0.18, 0.25, wood, { parent: g, x: -0.6, y: y - 0.1 });
    box(0.04, 0.18, 0.25, wood, { parent: g, x: 0.6, y: y - 0.1 });
    for (let j = 0; j < 4; j++) {
      const h = 0.18 + ((j + k) % 2) * 0.08;
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, h, 12), mat(cols[(j + k * 2 + seed) % 5], { roughness: 0.25, transparent: true, opacity: 0.85 }, false));
      jar.position.set(-0.45 + j * 0.3, y + 0.025 + h / 2, 0);
      jar.castShadow = true;
      g.add(jar);
      box(0.15, 0.03, 0.15, wood, { parent: g, x: -0.45 + j * 0.3, y: y + 0.04 + h, shadow: false }); // lid
    }
  }
  return g;
}

/** Candles; returns an updater that flickers the flames. */
export function candles(root: THREE.Object3D, spots: [number, number, number][]): (t: number) => void {
  const wax = mat(0xf2ead6, { roughness: 0.6 });
  const flameM = new THREE.MeshBasicMaterial({ color: 0xffb040, toneMapped: false });
  const flames = spots.map(([x, y, z]) => {
    box(0.07, 0.18, 0.07, wax, { parent: root, x, y: y + 0.09, z });
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), flameM);
    f.scale.set(1, 1.8, 1);
    f.position.set(x, y + 0.22, z);
    root.add(f);
    const l = new THREE.PointLight(0xffa040, 0.8, 3, 2);
    l.position.set(x, y + 0.3, z);
    root.add(l);
    return { f, l };
  });
  return (t) => flames.forEach(({ f, l }, i) => { const k = 0.85 + Math.sin(t * 11 + i * 2.3) * 0.1 + Math.sin(t * 23 + i) * 0.05; f.scale.y = 1.8 * k; l.intensity = 0.8 * k; });
}

/** A framed night window (stars, crescent moon, hills); faces +Z before rotation. */
export function moonWindow(): THREE.Group {
  const g = new THREE.Group();
  const tex = canvasTex(256, 256, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0a0f2a'); gr.addColorStop(1, '#2a1a4a');
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
    let s = 9; const R = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    x.fillStyle = '#fff'; for (let i = 0; i < 60; i++) x.fillRect(R() * w, R() * h * 0.7, 1.5, 1.5);
    x.fillStyle = '#f6eccc'; x.beginPath(); x.arc(w * 0.7, h * 0.3, 28, 0, 7); x.fill();
    x.fillStyle = '#0a0f2a'; x.beginPath(); x.arc(w * 0.7 + 12, h * 0.3 - 6, 24, 0, 7); x.fill();
    x.fillStyle = '#08060e'; x.beginPath(); x.moveTo(0, h); for (let k = 0; k <= 8; k++) x.lineTo((k * w) / 8, h * 0.75 - R() * h * 0.15); x.lineTo(w, h); x.fill();
  });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: tex }));
  g.add(pane);
  const fr = mat(0x3a2416, { roughness: 0.6 });
  for (const [w, h, x, y] of [[1.32, 0.08, 0, 0.64], [1.32, 0.08, 0, -0.64], [0.08, 1.32, 0.64, 0], [0.08, 1.32, -0.64, 0], [1.2, 0.04, 0, 0], [0.04, 1.2, 0, 0]]) box(w, h, 0.06, fr, { parent: g, x, y, z: 0.02, shadow: false });
  return g;
}
