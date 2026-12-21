/**
 * Gothic church on city cell (0,0), ported from the classic `webhero` module: two towers with
 * openwork spires, buttresses, a pitched nave roof with a flèche, rose window and stained glass,
 * an arched portal facing -X, and an interior (chequered floor, columns, pews, altar, candles,
 * chandeliers). The mirror puzzle and the web-slinger hook into `CHURCH` later.
 */
import * as THREE from 'three';

export const WALLH = 15, TOWH = 34;
/** Short pews in the side aisles, between the columns, facing the altar (+X). */
const PEWS: [number, number][] = [11.5, 20.5].flatMap((z) => [13.0, 15.55, 18.15, 20.8].map((x) => [x, z] as [number, number]));
/** Solid footprints [x0, z0, x1, z1, top] in world space. */
export const CHURCH_SOLIDS: [number, number, number, number, number][] = (() => {
  const s: [number, number, number, number, number][] = [
    [8, 8.6, 12, 13, TOWH], [8, 19, 12, 23.4, TOWH], [8, 13, 8.8, 14.5, WALLH + 3], [8, 17.5, 8.8, 19, WALLH + 3],
    [12, 10.4, 22.6, 11, WALLH], [12, 21, 22.6, 21.6, WALLH], [22.6, 10.4, 23.4, 21.6, WALLH],
  ];
  for (const x of [13.55, 16.85, 20.15]) { s.push([x - 0.45, 8.4, x + 0.45, 10.4, 11]); s.push([x - 0.45, 21.6, x + 0.45, 23.6, 11]); }
  for (const x of [14.25, 16.85, 19.45]) { s.push([x - 0.38, 12.02, x + 0.38, 12.78, WALLH]); s.push([x - 0.38, 19.22, x + 0.38, 19.98, WALLH]); }
  s.push([21.55, 14.7, 22.45, 17.3, 1.1]); // altar
  for (const [x, z] of PEWS) s.push([x - 0.27, z - 0.46, x + 0.27, z + 0.46, 1.0]);
  return s;
})();
export const inChurch = (x: number, z: number) => x > 8.8 && x < 22.6 && z > 11 && z < 21;

const cnv = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function stoneTex(base: string, dark: string, seed: number) {
  const c = cnv(256, 256), x = c.getContext('2d')!;
  let s = seed; const R = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) { const off = (r % 2) * 32; for (let k = -1; k < 5; k++) { const l = R() * 2 - 1; x.fillStyle = l > 0 ? `rgba(255,245,235,${l * 0.09})` : `rgba(0,0,0,${-l * 0.16})`; x.fillRect(k * 64 + off + 2, r * 32 + 2, 60, 28); } }
  x.fillStyle = dark;
  for (let r = 0; r <= 8; r++) x.fillRect(0, r * 32 - 1, 256, 2);
  for (let r = 0; r < 8; r++) { const o = (r % 2) * 32; for (let k = 0; k < 5; k++) x.fillRect(k * 64 + o - 1, r * 32, 2, 32); }
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${R() * 0.08})`; x.fillRect(R() * 256, R() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function shingleTex() {
  const c = cnv(128, 128), x = c.getContext('2d')!;
  x.fillStyle = '#3a3646'; x.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 8; r++) for (let k = -1; k < 9; k++) {
    const cx = k * 16 + (r % 2) * 8, cy = r * 16;
    x.fillStyle = (r + k) % 3 ? '#4a4558' : '#433f52';
    x.beginPath(); x.moveTo(cx - 8, cy); x.lineTo(cx + 8, cy); x.lineTo(cx + 8, cy + 10); x.quadraticCurveTo(cx, cy + 20, cx - 8, cy + 10); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(10,8,16,.6)'; x.lineWidth = 1.5; x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 10);
  return t;
}
/** The nave vault: deep blue paint with gold stars and gilded rib lines (a painted gothic ceiling). */
function vaultTex() {
  const c = cnv(512, 512), x = c.getContext('2d')!;
  const g = x.createRadialGradient(256, 256, 40, 256, 256, 360);
  g.addColorStop(0, '#2a2a6a'); g.addColorStop(1, '#14143a');
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  let s = 5; const R = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 140; i++) {
    const px = R() * 512, py = R() * 512, r = 3 + R() * 4;
    x.fillStyle = '#e8c060';
    x.beginPath();
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? r * 0.45 : r; x.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); }
    x.closePath(); x.fill();
  }
  x.strokeStyle = '#c9a24a'; x.lineWidth = 6;
  x.beginPath(); x.moveTo(0, 0); x.lineTo(512, 512); x.moveTo(512, 0); x.lineTo(0, 512); x.stroke();
  x.lineWidth = 10; x.strokeRect(5, 5, 502, 502);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 1);
  return t;
}

function glassTex(round: boolean) {
  const c = cnv(128, 256), x = c.getContext('2d')!;
  const P = ['#b0203a', '#2a3fb0', '#d9a020', '#1f8a55', '#7a2ab0', '#2a8ad0'];
  let s = round ? 7 : 3; const R = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  x.save(); x.beginPath();
  if (round) x.arc(64, 128, 62, 0, 7);
  else { x.moveTo(4, 256); x.lineTo(4, 80); x.quadraticCurveTo(8, 14, 64, 2); x.quadraticCurveTo(120, 14, 124, 80); x.lineTo(124, 256); x.closePath(); }
  x.clip();
  if (round) {
    for (let r = 0; r < 5; r++) for (let k = 0; k < 16; k++) { x.fillStyle = P[(r * 3 + k) % P.length]; x.beginPath(); x.moveTo(64, 128); x.arc(64, 128, 62 - r * 12, (k / 16) * 6.283, ((k + 1) / 16) * 6.283); x.fill(); }
    x.strokeStyle = '#0a0608'; x.lineWidth = 3;
    for (let k = 0; k < 16; k++) { x.beginPath(); x.moveTo(64, 128); x.lineTo(64 + Math.cos((k / 16) * 6.283) * 62, 128 + Math.sin((k / 16) * 6.283) * 62); x.stroke(); }
    for (let r = 1; r < 5; r++) { x.beginPath(); x.arc(64, 128, 62 - r * 12, 0, 7); x.stroke(); }
  } else {
    for (let y = 0; y < 256; y += 22) for (let xx = 0; xx < 128; xx += 21) { x.fillStyle = P[(R() * P.length) | 0]; x.fillRect(xx, y, 21, 22); }
    x.strokeStyle = '#0a0608'; x.lineWidth = 3;
    for (let y = 0; y < 256; y += 22) { x.beginPath(); x.moveTo(0, y); x.lineTo(128, y); x.stroke(); }
    for (let xx = 0; xx < 128; xx += 21) { x.beginPath(); x.moveTo(xx, 0); x.lineTo(xx, 256); x.stroke(); }
    x.lineWidth = 5; x.beginPath(); x.moveTo(64, 0); x.lineTo(64, 256); x.stroke(); x.beginPath(); x.arc(64, 70, 26, 0, 7); x.stroke();
  }
  x.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildChurch() {
  const G = new THREE.Group();
  const stoneM = new THREE.MeshStandardMaterial({ map: stoneTex('#8a8494', 'rgba(30,24,38,.7)', 11), roughness: 0.93 });
  const roofM = new THREE.MeshStandardMaterial({ map: stoneTex('#44404f', 'rgba(10,8,14,.8)', 23), roughness: 0.8, metalness: 0.1 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x0c0a12, roughness: 1 });
  // columns: bricks along a 15 m shaft need their own repeat (they were stretched into stripes)
  const colT = stoneTex('#8a8494', 'rgba(30,24,38,.7)', 17); colT.repeat.set(1, 4);
  const colM = new THREE.MeshStandardMaterial({ map: colT, roughness: 0.9 });
  // arches, ribs and spire pinnacles: dressed stone without brick lines (a brick map smeared over a torus)
  const dressedM = new THREE.MeshStandardMaterial({ color: 0x9a94a6, roughness: 0.85 });
  // spires: slate shingles in rows, repeated round the cone
  const spireM = new THREE.MeshStandardMaterial({ map: shingleTex(), roughness: 0.75, metalness: 0.1 });
  const goldM = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.85, roughness: 0.3 });
  const uvBox = (g: THREE.BoxGeometry, w: number, h: number, d: number, s: number) => {
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) {
      const U = f < 2 ? d : w, Vv = f < 2 ? h : f < 4 ? d : h;
      for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, (uv.getX(i) * U) / s, (uv.getY(i) * Vv) / s); }
    }
    uv.needsUpdate = true;
    return g;
  };
  const sb = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = stoneM, noUV = false) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (!noUV) uvBox(g, w, h, d, 4);
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    G.add(o);
    return o;
  };
  const cone = (r: number, h: number, seg: number, m: THREE.Material, x: number, y: number, z: number, hs = 1) => {
    const o = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg, hs), m);
    o.position.set(x, y, z);
    o.castShadow = true;
    G.add(o);
    return o;
  };
  // walls and facade
  sb(10.6, WALLH, 0.6, 17.3, WALLH / 2, 10.7); sb(10.6, WALLH, 0.6, 17.3, WALLH / 2, 21.3); sb(0.8, WALLH, 11.2, 23, WALLH / 2, 16);
  sb(0.8, WALLH + 3, 1.5, 8.4, (WALLH + 3) / 2, 13.75); sb(0.8, WALLH + 3, 1.5, 8.4, (WALLH + 3) / 2, 18.25); sb(0.8, WALLH + 3 - 6.4, 3, 8.4, 6.4 + (WALLH + 3 - 6.4) / 2, 16);
  sb(3.4, WALLH + 2, 0.4, 10.2, (WALLH + 2) / 2, 13.2); sb(3.4, WALLH + 2, 0.4, 10.2, (WALLH + 2) / 2, 18.8);
  const tri = (x: number, z0: number, z1: number, y0: number, y1: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x, y0, z0, x, y0, z1, x, y1, (z0 + z1) / 2], 3));
    // world-scaled UVs (4 m per tile, like every wall), so the bricks match the wall under the gable
    g.setAttribute('uv', new THREE.Float32BufferAttribute([z0 / 4, y0 / 4, z1 / 4, y0 / 4, (z0 + z1) / 8, y1 / 4], 2));
    g.computeVertexNormals();
    const m = stoneM.clone(); m.side = THREE.DoubleSide;
    G.add(new THREE.Mesh(g, m));
  };
  tri(8, 13, 19, WALLH + 3, WALLH + 8); tri(23.4, 10.4, 21.6, WALLH, WALLH + 7.3); tri(12, 10.4, 21.6, WALLH, WALLH + 7.3);
  // nave roof + flèche
  const ra = Math.atan2(7, 5.6), rl = Math.hypot(5.6, 7) + 0.7;
  sb(11.8, 0.4, rl, 17.6, WALLH + 3.6, 13.2, roofM).rotation.x = -ra;
  sb(11.8, 0.4, rl, 17.6, WALLH + 3.6, 18.8, roofM).rotation.x = ra;
  sb(11.9, 0.3, 0.35, 17.6, WALLH + 7.2, 16, goldM, true);
  cone(0.9, 13, 8, spireM, 18.5, WALLH + 13, 16);
  sb(1.6, 2.4, 1.6, 18.5, WALLH + 6.8, 16);
  // towers with openwork spires
  for (const z of [10.8, 21.2]) {
    sb(4, TOWH, 4.4, 10, TOWH / 2, z);
    for (let lv = 0; lv < 3; lv++) {
      const y = 10 + lv * 8;
      for (const [fx, fz, ry] of [[7.98, z, -Math.PI / 2], [12.02, z, Math.PI / 2], [10, z < 16 ? 8.58 : 23.42, z < 16 ? Math.PI : 0]]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(1.2, lv === 2 ? 5 : 3.6), darkM);
        w.position.set(fx, y + 3, fz); w.rotation.y = ry; G.add(w);
      }
    }
    sb(4.6, 0.6, 5, 10, TOWH + 0.3, z, goldM, true);
    cone(2.4, 27, 8, spireM, 10, TOWH + 13.5, z, 6);
    for (let h = 2; h < 25; h += 3) {
      const rr = 2.4 * (1 - h / 27);
      for (let e = 0; e < 8; e++) {
        const a = (e / 8) * Math.PI * 2 + Math.PI / 8;
        const c = cone(0.16, 0.7, 4, dressedM, 10 + Math.cos(a) * rr, TOWH + h, z + Math.sin(a) * rr);
        c.rotation.z = -Math.cos(a) * 0.6; c.rotation.x = Math.sin(a) * 0.6; c.castShadow = false;
      }
    }
    cone(0.25, 2.4, 6, goldM, 10, TOWH + 28, z);
    const fc = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1), goldM); fc.position.set(10, TOWH + 28.6, z); G.add(fc);
    for (const [ox, oz] of [[-1.9, -2.1], [1.9, -2.1], [-1.9, 2.1], [1.9, 2.1]]) {
      cone(0.45, 6, 4, spireM, 10 + ox, TOWH + 3.2, z + oz);
      cone(0.3, 3.2, 4, dressedM, 10 + ox, TOWH - 9, z + oz * 1.08);
    }
  }
  // flying buttresses
  for (const x of [13.55, 16.85, 20.15]) for (const [z, s] of [[9.4, 1], [22.6, -1]]) {
    sb(0.9, 11, 2, x, 5.5, z);
    cone(0.5, 3.4, 4, dressedM, x, 12.7, z);
    sb(0.5, 0.5, 2.6, x, 12.4, z + s * 1.25, stoneM, true).rotation.x = s * 0.55;
    sb(0.4, 0.4, 2.3, x, 9.9, z + s * 1.15, stoneM, true).rotation.x = s * 0.75;
  }
  for (const x of [13.55, 16.85, 20.15, 22.6]) for (const z of [10.4, 21.6]) cone(0.35, 2.6, 4, dressedM, x, WALLH + 1.3, z);
  // portal: three receding arches, open doors
  for (let ar = 0; ar < 3; ar++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(1.6 + ar * 0.35, 0.13, 6, 18, Math.PI), dressedM);
    t.position.set(7.9 - ar * 0.18, 6.4, 16); t.rotation.y = Math.PI / 2; G.add(t);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 6.4, 8), dressedM); c.position.set(7.9 - ar * 0.18, 3.2, 16 + s * (1.6 + ar * 0.35)); G.add(c); }
  }
  const woodM = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.8 });
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(8.05, 0, 16 + s * 1.5);
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.12, 6, 1.5), woodM);
    d.position.set(0.75 * Math.sin(1.2), 3, -s * 0.75 * Math.cos(1.2)); d.rotation.y = -s * 1.2; d.castShadow = true;
    g.add(d); G.add(g);
  }
  // stained glass (lit from inside at night via emissive)
  // stained glass is opaque leaded glass: alpha only cuts the arch shape (transparent panes over a wall read as ghosts)
  const gT = glassTex(false);
  const glassM = new THREE.MeshStandardMaterial({ map: gT, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: gT, emissiveIntensity: 0.35, roughness: 0.2 });
  const roseT = glassTex(true);
  const roseM = new THREE.MeshStandardMaterial({ map: roseT, emissiveMap: roseT, emissive: 0xffffff, emissiveIntensity: 0.45, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.2 });
  const gp = (w: number, h: number, x: number, y: number, z: number, ry: number, m: THREE.Material = glassM) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.y = ry; G.add(p); return p;
  };
  for (const x of [15.2, 18.5, 21.5]) { gp(1.7, 6.4, x, 9.6, 10.38, Math.PI); gp(1.7, 6.4, x, 9.6, 11.02, 0); gp(1.7, 6.4, x, 9.6, 21.62, 0); gp(1.7, 6.4, x, 9.6, 20.98, Math.PI); }
  gp(2, 7, 23.42, 8.6, 16, Math.PI / 2); gp(2, 7, 22.58, 8.6, 16, -Math.PI / 2);
  gp(4.4, 8.8, 7.98, 11.6, 16, -Math.PI / 2, roseM); gp(4.4, 8.8, 8.82, 11.6, 16, Math.PI / 2, roseM);
  // interior
  const fc = cnv(256, 256), fx = fc.getContext('2d')!;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { fx.fillStyle = (i + j) % 2 ? '#141118' : '#3c3642'; fx.fillRect(i * 32, j * 32, 32, 32); }
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(4, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 10.6), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.35, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(15.9, 0.08, 16); floor.receiveShadow = true; G.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 10.2), new THREE.MeshStandardMaterial({ map: vaultTex(), roughness: 0.8, side: THREE.DoubleSide, emissive: 0x20204a, emissiveIntensity: 0.4 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(15.9, WALLH - 0.05, 16); G.add(ceil);
  for (const x of [14.25, 16.85, 19.45]) {
    for (const z of [12.4, 19.6]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, WALLH, 12), colM); c.position.set(x, WALLH / 2, z); c.castShadow = true; G.add(c);
      sb(0.9, 0.4, 0.9, x, 10.6, z); sb(0.95, 0.3, 0.95, x, 0.15, z);
    }
    const rib = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.14, 6, 24, Math.PI), dressedM); rib.position.set(x, 10.8, 16); rib.rotation.y = Math.PI / 2; G.add(rib);
  }
  for (const z of [12.4, 19.6]) { const r = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.3, 0.3), dressedM); r.position.set(17, 10.75, z); G.add(r); }
  const flameM = new THREE.MeshBasicMaterial({ color: 0xffb050, toneMapped: false }), waxM = new THREE.MeshStandardMaterial({ color: 0xece2c8, roughness: 0.6 });
  const flames: THREE.Mesh[] = [];
  const candle = (x: number, y: number, z: number) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), waxM); c.position.set(x, y + 0.15, z); G.add(c);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), flameM); f.position.set(x, y + 0.36, z); f.scale.y = 1.8; G.add(f); flames.push(f);
  };
  const pewM = new THREE.MeshStandardMaterial({ color: 0x4a2c1c, roughness: 0.75 });
  for (const [x, z] of PEWS) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    for (const b of [[0.9, 0.08, 0.42, 0, 0.45, 0], [0.9, 0.5, 0.06, 0, 0.75, 0.2], [0.06, 0.45, 0.42, -0.43, 0.22, 0], [0.06, 0.45, 0.42, 0.43, 0.22, 0]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b[0], b[1], b[2]), pewM); m.position.set(b[3], b[4], b[5]); m.castShadow = true; g.add(m);
    }
    g.rotation.y = -Math.PI / 2; G.add(g);
  }
  sb(0.9, 1.1, 2.6, 22, 0.55, 16, new THREE.MeshStandardMaterial({ color: 0x4a1020, roughness: 0.8 }), true);
  for (const z of [15.1, 16, 16.9]) candle(22, 1.1, z);
  for (const z of [11.3, 20.7]) for (const x of [21.4, 22.2]) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.18, 1.1, 6), goldM); st.position.set(x, 0.55, z); G.add(st); candle(x, 1.1, z);
  }
  for (const x of [15.6, 19.6]) {
    const ch = new THREE.Group(); ch.position.set(x, 10, 16);
    const t = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.05, 6, 24), goldM); t.rotation.x = Math.PI / 2; ch.add(t);
    const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5, 4), goldM); rp.position.y = 2.5; ch.add(rp);
    G.add(ch);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; candle(x + Math.cos(a) * 1.1, 9.95, 16 + Math.sin(a) * 1.1); }
  }
  const lPurple = new THREE.PointLight(0x8a5aff, 8, 26, 1.8); lPurple.position.set(16, 11, 16); G.add(lPurple);
  const lWarm = new THREE.PointLight(0xffa860, 6, 14, 1.8); lWarm.position.set(12, 3, 16); G.add(lWarm);
  const lAltar = new THREE.PointLight(0xffb060, 4, 9, 1.8); lAltar.position.set(21, 2.2, 16); G.add(lAltar);
  return {
    group: G,
    setNight(n: boolean) { glassM.emissiveIntensity = n ? 1.1 : 0.35; roseM.emissiveIntensity = n ? 1.4 : 0.45; },
    update(t: number) { flames.forEach((f, i) => (f.scale.y = 1.6 + Math.sin(t * 13 + i * 1.7) * 0.25)); },
  };
}
