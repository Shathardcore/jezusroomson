/**
 * City visuals (classic round-10 look): five facade styles, rooftop clutter, lawns with curbs,
 * leafy and conifer street trees, bushes, lamp posts, parks with ponds/fountains/flowers/benches,
 * the gothic church on cell (0,0), road ground and the home portal. Everything is instanced and
 * re-placed around the player when they cross a cell.
 */
import * as THREE from 'three';
import { box, canvasTex, cyl, mat, rng } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { blvdSamples } from './blvd';
import { buildChurch } from './church';
import { facadeMaterial, STYLES } from './facades';
import { CELL, bld, cellBase, cityGround, cityHitY, closedH, closedV, crossingGone, DISTRICT, blvdPath, groundH, hillsOf, onClosedRoad, rampAxis, roofBits, streetH, zone } from './gen';
import { shopSpots } from './shops';

const R = 4; // cells streamed around the player in each direction

function groundTexture(): THREE.CanvasTexture {
  const t = canvasTex(1024, 1024, (c, w) => {
    const k = w / CELL; // px per meter
    c.fillStyle = '#4a4d55';
    c.fillRect(0, 0, w, w);
    const r = rng(3);
    for (let i = 0; i < 40000; i++) { c.fillStyle = `rgba(255,255,255,${r() * 0.04})`; c.fillRect(r() * w, r() * w, 2, 2); }
    // sidewalk ring (block interior from 5.5 m to 24.5 m is pavement)
    c.fillStyle = '#9a9ca2';
    c.fillRect(5 * k, 5 * k, 20 * k, 20 * k);
    c.fillStyle = '#b4b6bc';
    c.fillRect(5.4 * k, 5.4 * k, 19.2 * k, 19.2 * k);
    c.strokeStyle = 'rgba(0,0,0,.18)';
    for (let i = 6; i < 25; i += 1.5) { c.beginPath(); c.moveTo(5.4 * k, i * k); c.lineTo(24.6 * k, i * k); c.stroke(); c.beginPath(); c.moveTo(i * k, 5.4 * k); c.lineTo(i * k, 24.6 * k); c.stroke(); }
    // centre lines (road centres at 0 and 30) only between the crossings, never through an intersection
    c.fillStyle = '#e8d070';
    for (let d = 9.2; d + 1.6 <= 21.2; d += 3) {
      for (const [x, y, ww, hh] of [[d, -0.08, 1.6, 0.16], [d, CELL - 0.08, 1.6, 0.16], [-0.08, d, 0.16, 1.6], [CELL - 0.08, d, 0.16, 1.6]]) c.fillRect(x * k, y * k, ww * k, hh * k);
    }
    // zebra crossings on all four arms of every intersection (texture wraps: each corner is a quarter)
    c.fillStyle = 'rgba(238,238,238,.9)';
    for (const a of [5.4, CELL - 5.4 - 2.6]) {
      for (let q = -4.4; q < 4.4; q += 0.9) {
        const v = ((q % CELL) + CELL) % CELL;
        c.fillRect(a * k, v * k, 2.6 * k, 0.45 * k); // crossing the x-road (stripes run along x)
        c.fillRect(v * k, a * k, 0.45 * k, 2.6 * k); // crossing the z-road
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/** Hash in [0,1) from the classic code, so trees/lamps land where they used to. */
function hs(a: number, b: number, k = 0): number {
  let h = ((a * 73856093) ^ (b * 19349663) ^ (k * 83492791)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h % 100000) / 100000;
}

function grassTex(): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x) => {
    const r = rng(5);
    x.fillStyle = '#3c6a2e'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) { const v = r(); x.fillStyle = v < 0.33 ? 'rgba(30,70,24,.55)' : v < 0.66 ? 'rgba(90,140,60,.45)' : 'rgba(56,104,40,.5)'; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 2 + r() * 4); }
    for (let i = 0; i < 30; i++) { x.fillStyle = ['#f4e04a', '#ffffff', '#e86a9a'][i % 3]; x.fillRect(r() * 256, r() * 256, 3, 3); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** Boulevard asphalt: u across the 7 m road, v along it (12 m a repeat): kerb-side white lines, a dashed yellow middle. */
function blvdTex(): THREE.CanvasTexture {
  const t = canvasTex(128, 512, (c, w, h) => {
    const r = rng(17);
    c.fillStyle = '#4a4d55'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) { c.fillStyle = `rgba(255,255,255,${r() * 0.05})`; c.fillRect(r() * w, r() * h, 2, 2); }
    c.fillStyle = 'rgba(238,238,238,.85)';
    c.fillRect(w * 0.035, 0, w * 0.03, h); c.fillRect(w * 0.935, 0, w * 0.03, h);
    c.fillStyle = '#e8d070';
    c.fillRect(w * 0.488, h * 0.1, w * 0.024, h * 0.4);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** Paving of merged lots (where a road used to be): the sidewalk's light slabs. */
function paveTex(): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x) => {
    const r = rng(9);
    x.fillStyle = '#b4b6bc'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.05})`; x.fillRect(r() * 256, r() * 256, 2, 2); }
    x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.stroke(); x.beginPath(); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** Lawns use world-space UVs so the grass keeps its scale on any size. */
function worldUV(m: THREE.MeshStandardMaterial, k: number) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvec4 gw = modelMatrix * instanceMatrix * vec4(position,1.); vGW = gw.xz * ${k.toFixed(3)};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vGW);');
  };
  return m;
}

export type BrkType = 't' | 'l' | 'u' | 'n' | 'h' | 'b' | 'f';
/** A breakable prop: tree, lamp post, bush, bench, hydrant, bin. `parts` are its instances. */
export interface Brk { key: string; type: BrkType; x: number; z: number; /** ground under it */ y: number; s: number; dir: number; color?: number; parts: [THREE.InstancedMesh, number][] }
const BINC = [0x3a6a4a, 0x2a4a7a, 0x5a5a62];
const LEAF = [0x4f9a3a, 0x3f8a44, 0x6aaa3a, 0x2f7a4a, 0x8ab040, 0xc87a2a];
const FLW = [0xff5a7a, 0xffd23a, 0xffffff, 0xb05aff, 0xff8a3a];

export function buildCity() {
  const root = new THREE.Group();
  const IM = (geo: THREE.BufferGeometry, m: THREE.Material, cap: number, shadow = false, colored = false) => {
    const im = new THREE.InstancedMesh(geo, m, cap);
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = shadow;
    im.receiveShadow = true;
    if (colored) { const c = new THREE.Color(1, 1, 1); for (let i = 0; i < cap; i++) im.setColorAt(i, c); }
    root.add(im);
    return im;
  };
  const BG = new THREE.BoxGeometry(1, 1, 1);
  const FM = Array.from({ length: STYLES }, (_, i) => facadeMaterial(i));
  const BM = FM.map((m) => IM(BG, m, 60, true, true));
  const PG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const M = (c: number, o: Parameters<typeof mat>[1] = {}) => mat(c, o, false);
  const lawn = IM(PG, worldUV(new THREE.MeshStandardMaterial({ map: grassTex(), roughness: 1 }), 0.25), 900);
  const curb = IM(BG, M(0x9a9ca2, { roughness: 0.9 }), 900);
  const pave = IM(PG, worldUV(new THREE.MeshStandardMaterial({ map: paveTex(), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 1 / 6), 120);
  const trunk = IM(new THREE.CylinderGeometry(0.13, 0.2, 1.7, 7), M(0x6a4a32, { roughness: 1 }), 900, true);
  // foliage is double-sided: a camera inside a crown still sees leaves around it (+ the green veil, foliage.ts)
  const leafA = IM(new THREE.IcosahedronGeometry(1.25, 1), M(0xffffff, { roughness: 0.85, flatShading: true, side: THREE.DoubleSide }), 900, true, true);
  const leafB = IM(new THREE.IcosahedronGeometry(0.85, 1), M(0xffffff, { roughness: 0.85, flatShading: true, side: THREE.DoubleSide }), 900, true, true);
  const cone1 = IM(new THREE.ConeGeometry(1.25, 2.4, 8), M(0xffffff, { roughness: 0.9, flatShading: true, side: THREE.DoubleSide }), 300, true, true);
  const cone2 = IM(new THREE.ConeGeometry(0.9, 1.9, 8), M(0xffffff, { roughness: 0.9, flatShading: true, side: THREE.DoubleSide }), 300, true, true);
  const bush = IM(new THREE.IcosahedronGeometry(0.55, 1), M(0xffffff, { roughness: 0.9, flatShading: true, side: THREE.DoubleSide }), 1400, false, true);
  const poleM = M(0x2a2e36, { metalness: 0.6, roughness: 0.4 });
  const pole = IM(new THREE.CylinderGeometry(0.06, 0.08, 4.6, 8), poleM, 700, true);
  const arm = IM(new THREE.BoxGeometry(0.08, 0.08, 1.2), poleM, 700);
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffd890, emissiveIntensity: 0.25 });
  const lamp = IM(new THREE.BoxGeometry(0.42, 0.12, 0.6), lampM, 700);
  const benchS = IM(new THREE.BoxGeometry(1.6, 0.08, 0.45), M(0x8a5a32, { roughness: 0.8 }), 120, true);
  const benchL = IM(new THREE.BoxGeometry(1.5, 0.42, 0.4), M(0x2a2a30, { metalness: 0.5, roughness: 0.5 }), 120);
  const pond = IM(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a8ac0, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.88 }), 40);
  const rim = IM(new THREE.TorusGeometry(1, 0.09, 6, 40).rotateX(Math.PI / 2), M(0xb8b2a6, { roughness: 0.8 }), 40);
  const fount = IM(new THREE.CylinderGeometry(0.35, 0.55, 1.1, 16), M(0xc8c2b6, { roughness: 0.7 }), 40, true);
  const jetM = new THREE.MeshStandardMaterial({ color: 0xcff0ff, emissive: 0x8ad0ff, emissiveIntensity: 0.5, transparent: true, opacity: 0.55, depthWrite: false });
  const jet = IM(new THREE.ConeGeometry(0.35, 1.8, 12, 1, true), jetM, 40);
  const flower = IM(new THREE.IcosahedronGeometry(0.13, 0), M(0xffffff, { roughness: 0.6 }), 2400, false, true);
  const para = IM(BG, M(0x8a8c92, { roughness: 0.9 }), 400, true);
  const ac = IM(new THREE.BoxGeometry(1.2, 0.8, 1), M(0xb8bcc4, { metalness: 0.4, roughness: 0.5 }), 300, true);
  const acFan = IM(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 14), M(0x2a2e36, { roughness: 0.6 }), 300);
  const tank = IM(new THREE.CylinderGeometry(1, 1, 1.6, 14), M(0x8a6a4a, { roughness: 0.9 }), 90, true);
  const leg = IM(new THREE.BoxGeometry(0.14, 0.9, 0.14), M(0x4a4038, { roughness: 0.8, metalness: 0.3 }), 360, true);
  const tankBase = IM(new THREE.BoxGeometry(2.2, 0.08, 2.2), M(0x4a4038, { roughness: 0.8, metalness: 0.3 }), 90);
  const antBase = IM(new THREE.BoxGeometry(0.5, 0.3, 0.5), M(0x6a6e78, { roughness: 0.6 }), 90);
  const tankR = IM(new THREE.ConeGeometry(1.05, 0.6, 14), M(0x6a4a32, { roughness: 0.9 }), 90, true);
  const ant = IM(new THREE.CylinderGeometry(0.05, 0.08, 6, 6), M(0x9aa0aa, { metalness: 0.7, roughness: 0.3 }), 90);
  const antM = new THREE.MeshBasicMaterial({ color: 0xff3030 });
  const antL = IM(new THREE.SphereGeometry(0.16, 8, 6), antM, 90);
  const hyd = IM(new THREE.CylinderGeometry(0.16, 0.2, 0.84, 10), M(0xc8302a, { roughness: 0.5, metalness: 0.3 }), 300, true);
  const hydCap = IM(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(0xd8d0c0, { roughness: 0.4, metalness: 0.5 }), 300);
  const bin = IM(new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12), M(0xffffff, { roughness: 0.6, metalness: 0.3 }), 300, true, true);
  const plinth = IM(BG, M(0x8a847a, { roughness: 0.95 }), 60, true);
  const ALL = [plinth, hyd, hydCap, bin, lawn, curb, pave, trunk, leafA, leafB, cone1, cone2, bush, pole, arm, lamp, benchS, benchL, pond, rim, fount, jet, flower, para, ac, acFan, tank, leg, tankBase, antBase, tankR, ant, antL, ...BM];

  // ground: one height-mapped tile per cell, made when it comes into view and kept while near (streets
  // climb between crossings, blocks are flat terraces with a grassy bank; gen.ts groundH). Normals come
  // from the height function itself, so neighbouring tiles light the same across their seam.
  const groundTex = groundTexture();
  const groundM = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.7, metalness: 0.05, vertexColors: true });
  const SAMP = [0, 2.5, 5, 5.6, 6.35, 7.1, 7.85, 8.6, 12, 15, 18, 21.4, 22.15, 22.9, 23.65, 24.4, 25, 27.5, 30];
  const NS = SAMP.length;
  // banks (slope between the street and a higher / lower terrace) get real grass, not tinted paving
  const bankM = new THREE.MeshStandardMaterial({ map: grassTex(), roughness: 1 });
  bankM.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGW = (modelMatrix * vec4(position, 1.)).xz * 0.25;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vGW);');
  };
  // merged-lot paving is part of the ground itself (it follows every curve of the old road: no asphalt seeping through)
  const lotM = new THREE.MeshStandardMaterial({ map: paveTex(), roughness: 0.85 });
  lotM.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGW = (modelMatrix * vec4(position, 1.)).xz / 6.;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGW;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vGW);');
  };
  const tileMats = [groundM, bankM, lotM];
  /** Height of the ground tile mesh itself at (x, z) (same triangles as makeTile). */
  const tileH = (x: number, z: number): number => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), u = x - cx * CELL, v = z - cz * CELL;
    let i = 0, j = 0;
    while (i < NS - 2 && SAMP[i + 1] <= u) i++;
    while (j < NS - 2 && SAMP[j + 1] <= v) j++;
    const fu = (u - SAMP[i]) / (SAMP[i + 1] - SAMP[i]), fv = (v - SAMP[j]) / (SAMP[j + 1] - SAMP[j]);
    const X = (k: number) => cx * CELL + SAMP[k], Z = (k: number) => cz * CELL + SAMP[k];
    const h00 = groundH(X(i), Z(j)), h10 = groundH(X(i + 1), Z(j)), h01 = groundH(X(i), Z(j + 1));
    if (fu + fv <= 1) return h00 + fu * (h10 - h00) + fv * (h01 - h00);
    const h11 = groundH(X(i + 1), Z(j + 1));
    return h11 + (1 - fu) * (h01 - h11) + (1 - fv) * (h10 - h11);
  };
  const tiles = new Map<string, THREE.Mesh>();
  const tileGroup = new THREE.Group();
  root.add(tileGroup);
  const makeTile = (cx: number, cz: number): THREE.Mesh => {
    const bk = new Float32Array(NS * NS), pos = new Float32Array(NS * NS * 3), uv = new Float32Array(NS * NS * 2), col = new Float32Array(NS * NS * 3), nor = new Float32Array(NS * NS * 3);
    const e = 0.35;
    for (let j = 0; j < NS; j++) for (let i = 0; i < NS; i++) {
      const x = cx * CELL + SAMP[i], z = cz * CELL + SAMP[j], k = j * NS + i;
      const y = groundH(x, z);
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      uv[k * 2] = SAMP[i] / CELL; uv[k * 2 + 1] = 1 - SAMP[j] / CELL;
      const nx = groundH(x - e, z) - groundH(x + e, z), nz = groundH(x, z - e) - groundH(x, z + e), nl = Math.hypot(nx, 2 * e, nz);
      nor[k * 3] = nx / nl; nor[k * 3 + 1] = (2 * e) / nl; nor[k * 3 + 2] = nz / nl;
      // the bank between the sidewalk and a higher / lower terrace is grass
      // only the slope from the kerb (5.6 m) to the terrace (8.6 m) is a bank, and only where the levels differ
      const u = SAMP[i], v = SAMP[j];
      const d = Math.min(u - 5.6, CELL - 5.6 - u, v - 5.6, CELL - 5.6 - v);
      const bank = d >= -0.01 && d < 2.99 ? Math.min(1, Math.abs(cellBase(cx, cz) - streetH(x, z)) * 4) : 0;
      bk[k] = bank;
      col[k * 3] = 1 - bank * 0.58; col[k * 3 + 1] = 1 - bank * 0.3; col[k * 3 + 2] = 1 - bank * 0.66;
    }
    // split the quads: paving first, then the grassy bank (its own material group)
    const pav: number[] = [], grass: number[] = [], lot: number[] = [];
    const blvdTile = zone(cx, cz) === 'blvd';
    const cW = closedV(cx, cz), cE = closedV(cx + 1, cz), cS = closedH(cx, cz), cN = closedH(cx, cz + 1);
    for (let j = 0; j < NS - 1; j++) for (let i = 0; i < NS - 1; i++) {
      const a = j * NS + i, q = [a, a + NS, a + 1, a + 1, a + NS, a + NS + 1];
      const onBank = SAMP[i] >= 5.6 && SAMP[i + 1] <= 24.4 && SAMP[j] >= 5.6 && SAMP[j + 1] <= 24.4 && Math.min(bk[a], bk[a + 1], bk[a + NS], bk[a + NS + 1]) > 0.5;
      const mx = cx * CELL + (SAMP[i] + SAMP[i + 1]) / 2, mz = cz * CELL + (SAMP[j] + SAMP[j + 1]) / 2;
      const lotQ = onClosedRoad(mx, mz);
      // a boulevard's blocks (and the old roads between them) are one lawn the street winds through
      // grass up to the old (closed) roads; a 2.25 m paved sidewalk stays along every open road
      const park = blvdTile && (cW || SAMP[i] >= 7.85) && (cE || SAMP[i + 1] <= 22.15) && (cS || SAMP[j] >= 7.85) && (cN || SAMP[j + 1] <= 22.15);
      (onBank || park ? grass : lotQ ? lot : pav).push(...q);
    }
    const g = new THREE.BufferGeometry();
    g.setIndex([...pav, ...grass, ...lot]);
    g.addGroup(0, pav.length, 0);
    if (grass.length) g.addGroup(pav.length, grass.length, 1);
    if (lot.length) g.addGroup(pav.length + grass.length, lot.length, 2);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, tileMats);
    m.receiveShadow = true;
    return m;
  };
  const GR = 8;
  const buildGround = (cx0: number, cz0: number) => {
    const want = new Set<string>();
    for (let i = -GR; i < GR; i++) for (let j = -GR; j < GR; j++) {
      const cx = cx0 + i, cz = cz0 + j, k = cx + ',' + cz;
      want.add(k);
      if (!tiles.has(k)) { const m = makeTile(cx, cz); tiles.set(k, m); tileGroup.add(m); }
    }
    for (const [k, m] of tiles) if (!want.has(k)) { tileGroup.remove(m); m.geometry.dispose(); tiles.delete(k); }
  };

  const church = buildChurch();
  root.add(church.group);

  // home portal (back to the room)
  const portal = new THREE.Group();
  portal.position.set(0, 0, -4.5);
  root.add(portal);
  const frameM = mat(0x222a30, { metalness: 0.6, roughness: 0.4 });
  box(0.4, 3, 0.4, frameM, { parent: portal, x: -1.2, y: 1.5 });
  box(0.4, 3, 0.4, frameM, { parent: portal, x: 1.2, y: 1.5 });
  box(2.8, 0.4, 0.4, frameM, { parent: portal, y: 3.1 });
  const portalPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.8), new THREE.MeshBasicMaterial({ color: 0x66ffee, transparent: true, opacity: 0.5, side: THREE.DoubleSide, toneMapped: false }));
  portalPlane.position.y = 1.5;
  portal.add(portalPlane);
  const portalLight = new THREE.PointLight(0x66ffee, 6, 10, 2);
  portalLight.position.y = 1.6;
  portal.add(portalLight);
  cyl(1.8, 1.8, 0.06, mat(0x334048, { roughness: 0.3, metalness: 0.5 }), { parent: portal, y: 0.03 }, 32);

  // daylight: soft sky + low sun through the haze
  const hemi = new THREE.HemisphereLight(0xe4ecf6, 0x5e5c58, 1.5);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 260 });
  sun.shadow.bias = -0.0004;
  root.add(sun, sun.target);

  const col = new Collision();
  col.test = (x, z, r, y) => cityHitY(x, z, r, y);
  col.groundFn = (x, z, y) => cityGround(x, z, y, col.radius + 0.05);

  const O = new THREE.Object3D();
  const C = new THREE.Color();
  /** Height every placed instance stands on (ground under it; houses and roofs use their terrace). */
  let lift: (x: number, z: number) => number = groundH;
  let pitch = 0;
  const put = (m: THREE.InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, colr?: number): number => {
    if (m.count >= m.instanceMatrix.count) return -1;
    O.position.set(x, y + lift(x, z), z);
    O.rotation.set(pitch, ry, 0, 'YXZ');
    O.scale.set(sx, sy, sz);
    O.updateMatrix();
    m.setMatrixAt(m.count, O.matrix);
    if (colr !== undefined) m.setColorAt(m.count, C.setHex(colr));
    return m.count++;
  };
  // ---- breakables: registered while streaming, skipped while broken (see destruct.ts) ----
  const breakables: Brk[] = [];
  const broken = new Map<string, number>();
  let skip = false;
  // keep shop entrances clear of trees, hydrants and benches
  const doors = shopSpots().map((sp) => sp.door);
  /** Start a breakable; returns false if it is broken (then nothing is placed). */
  const brk = (type: BrkType, x: number, z: number, s: number, dir = 0): Brk | null => {
    const key = `${type}${Math.round(x * 10)},${Math.round(z * 10)}`;
    skip = broken.has(key) || doors.some((d) => Math.hypot(d.x - x, d.z - z) < 3.6) || nearBlvd(x, z, 5);
    if (skip) return null;
    const b: Brk = { key, type, x, z, y: groundH(x, z), s, dir, parts: [] };
    breakables.push(b);
    return b;
  };
  const putB = (b: Brk | null, m: THREE.InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, colr?: number) => {
    if (skip || !b) return;
    const i = put(m, x, y, z, sx, sy, sz, ry, colr);
    if (i >= 0) b.parts.push([m, i]);
  };
  const tree = (x: number, z: number, r: number, k: number) => {
    const s = 0.8 + r * 0.6;
    const b = brk('t', x, z, s);
    putB(b, trunk, x, 0.85 * s, z, s, s, s, r * 6);
    if (hs(x | 0, z | 0, 7) < 0.28) {
      putB(b, cone1, x, 2.6 * s, z, s, s, s, r * 6, 0x2f6a3a);
      putB(b, cone2, x, 3.7 * s, z, s, s, s, r * 3, 0x3a7a44);
      if (b) b.color = 0x2f6a3a;
      return;
    }
    const lc = LEAF[Math.floor(r * 5.99)] ?? LEAF[k % 4];
    putB(b, leafA, x, 2.6 * s, z, s, s * 0.9, s, r * 6, lc);
    putB(b, leafB, x + 0.55 * s, 3.3 * s, z - 0.3 * s, s, s, s, r * 3, lc);
    if (b) b.color = lc;
  };
  const lawnR = (x0: number, z0: number, x1: number, z1: number) => {
    // a flat lawn must not hang over a sloping bank: clip it to the terrace if its corners disagree
    const ys = [groundH(x0, z0), groundH(x1, z0), groundH(x0, z1), groundH(x1, z1)];
    if (Math.max(...ys) - Math.min(...ys) > 0.12) {
      const ox = Math.floor((x0 + x1) / 2 / CELL) * CELL, oz = Math.floor((z0 + z1) / 2 / CELL) * CELL;
      x0 = Math.max(x0, ox + 8.9); z0 = Math.max(z0, oz + 8.9); x1 = Math.min(x1, ox + 21.1); z1 = Math.min(z1, oz + 21.1);
    }
    if (x1 - x0 < 0.8 || z1 - z0 < 0.8) return;
    put(lawn, (x0 + x1) / 2, 0.025, (z0 + z1) / 2, x1 - x0, 1, z1 - z0);
    put(curb, (x0 + x1) / 2, 0.05, z0, x1 - x0 + 0.2, 0.1, 0.18);
    put(curb, (x0 + x1) / 2, 0.05, z1, x1 - x0 + 0.2, 0.1, 0.18);
    put(curb, x0, 0.05, (z0 + z1) / 2, 0.18, 0.1, z1 - z0);
    put(curb, x1, 0.05, (z0 + z1) / 2, 0.18, 0.1, z1 - z0);
  };

  // ---- boulevards: winding streets through strips of 3 merged blocks (gen.ts blvdPath) ----
  const asphaltM = new THREE.MeshStandardMaterial({ map: blvdTex(), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const walkM = new THREE.MeshStandardMaterial({ map: paveTex(), roughness: 0.85 });
  walkM.onBeforeCompile = lotM.onBeforeCompile;
  const curbM = M(0x9a9ca2, { roughness: 0.8, side: THREE.DoubleSide });
  interface BlvdRun { g: THREE.Group; pts: THREE.Vector3[]; box: [number, number, number, number] }
  const blvds = new Map<string, BlvdRun>();
  const activeBlvd: BlvdRun[] = [];
  const nearBlvd = (x: number, z: number, r: number): boolean => {
    for (const b of activeBlvd) {
      if (x < b.box[0] - r || x > b.box[2] + r || z < b.box[1] - r || z > b.box[3] + r) continue;
      for (const p of b.pts) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true;
    }
    return false;
  };
  const makeBlvd = (path: [number, number][]): BlvdRun => {
    const pts = blvdSamples(path), n = pts.length - 1;
    let len = 0;
    for (let i = 1; i <= n; i++) len += pts[i].distanceTo(pts[i - 1]);
    const W = 3.5, SW = 5.2, KERB = 0.22, ROAD = 0.09; // a little above the ground: the coarse ground tiles never poke through
    // one strip of quads across [a, b] (offsets from the centre line), y = ground + lift
    const strip = (a: number, b: number, la: number, lb: number, uvAcross: boolean, i0 = 0, i1 = n) => {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      const cols = Math.max(1, Math.ceil(Math.abs(b - a) / 0.9));
      let dist = 0;
      for (let i = i0; i <= i1; i++) {
        const p = pts[i], q = pts[Math.min(n, i + 1)], o = pts[Math.max(0, i - 1)];
        const tx = q.x - o.x, tz = q.z - o.z, tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
        if (i > i0) dist += p.distanceTo(pts[i - 1]);
        for (let q2 = 0; q2 <= cols; q2++) {
          const u = q2 / cols, off = a + (b - a) * u, lift = la + (lb - la) * u;
          const x = p.x + nx * off, z = p.z + nz * off;
          // never under the ground tiles (they are flat between their own coarse samples)
          pos.push(x, Math.max(groundH(x, z), tileH(x, z)) + lift, z);
          uv.push(uvAcross ? u : x / 6, uvAcross ? dist / 12 : z / 6);
        }
        if (i < i1) {
          const k = (i - i0) * (cols + 1), r = cols + 1;
          for (let q2 = 0; q2 < cols; q2++) idx.push(k + q2, k + q2 + 1, k + q2 + r, k + q2 + 1, k + q2 + r + 1, k + q2 + r);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    const g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.receiveShadow = true; g.add(o); };
    // the asphalt begins at the cross road's kerb line (2.6 m in), so its edge lines never run onto that road
    const s0 = Math.ceil(2.6 / (len / n));
    add(strip(-W, W, ROAD, ROAD, true, s0, n - s0), asphaltM);
    // sidewalks on both sides, a kerb face down to the road
    // the walks stop at the cross roads' own sidewalks (the path starts 3.6 m before them)
    const e = Math.ceil(3.6 / (len / n));
    add(strip(W, SW, KERB, KERB, false, e, n - e), walkM);
    add(strip(-SW, -W, KERB, KERB, false, e, n - e), walkM);
    add(strip(W, W + 0.001, ROAD, KERB, true, e, n - e), curbM);
    add(strip(-W - 0.001, -W, KERB, ROAD, true, e, n - e), curbM);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const p of pts) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
    return { g, pts, box: [x0, z0, x1, z1] };
  };
  const streamBlvd = (cx0: number, cz0: number) => {
    activeBlvd.length = 0;
    const want = new Set<string>();
    const b0x = Math.floor(cx0 / DISTRICT), b0z = Math.floor(cz0 / DISTRICT);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const k = b0x + i + ',' + (b0z + j);
      const path = blvdPath(b0x + i, b0z + j);
      if (!path) continue;
      want.add(k);
      let b = blvds.get(k);
      if (!b) { b = makeBlvd(path); blvds.set(k, b); root.add(b.g); }
      activeBlvd.push(b);
    }
    for (const [k, b] of blvds) if (!want.has(k)) { root.remove(b.g); b.g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); }); blvds.delete(k); }
  };

  let lcx = 1e9, lcz = 1e9;
  /** Re-place instances around (x,z) when the player crosses a cell. */
  const stream = (x: number, z: number, force = false) => {
    const cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL);
    sun.position.set(x - 60, 90, z + 45);
    sun.target.position.set(x, 0, z);
    if (!force && cx0 === lcx && cz0 === lcz) return;
    lcx = cx0; lcz = cz0;
    buildGround(cx0, cz0);
    streamBlvd(cx0, cz0);
    for (const m of ALL) m.count = 0;
    breakables.length = 0;
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      const cx = cx0 + dx, cz = cz0 + dz, ox = cx * CELL, oz = cz * CELL;
      const b = bld(cx, cz), isChurch = cx === 0 && cz === 0, plaza = cx === 0 && cz === -1;
      // a dirt yard with a ramp: nothing on the sidewalks of its run-up and landing sides (sides: -x, +x, -z, +z)
      const [rax, raz] = zone(cx, cz) === 'dirt' && hillsOf(cx, cz) !== 3 ? rampAxis(cx, cz) : [0, 0];
      const lane = (side: number) => (rax !== 0 && side < 2) || (raz !== 0 && side >= 2);
      // sidewalk trees and lamps
      for (let side = 0; side < 4; side++) for (let q = 0; q < 3; q++) {
        if (lane(side)) continue;
        const t = [8.8, 15, 21.2][q], r = hs(cx * 4 + side, cz, q);
        const [tx, tz] = side === 0 ? [ox + 5.45, oz + t] : side === 1 ? [ox + 24.55, oz + t] : side === 2 ? [ox + t, oz + 5.45] : [ox + t, oz + 24.55];
        if ((isChurch && side > 0) || (plaza && side === 3 && Math.abs(tx) < 3)) continue;
        // a crown must not grow into a house wall
        if (b && tx > b.x0 - 1.3 && tx < b.x0 + b.w + 1.3 && tz > b.z0 - 1.3 && tz < b.z0 + b.d + 1.3) continue;
        if (r < 0.62) tree(tx, tz, r, side + q);
      }
      for (let side = 0; side < 2; side++) {
        if (lane(side)) continue;
        const lz = oz + (isChurch && !side ? 7.5 : side ? 18.1 : 11.9), lx = ox + (side ? 24.6 : 5.4), s = side ? 1 : -1;
        const b = brk('l', lx, lz, 1, s);
        putB(b, pole, lx, 2.3, lz, 1, 1, 1);
        putB(b, arm, lx + s * 0.55, 4.55, lz, 1, 1, 1, Math.PI / 2);
        putB(b, lamp, lx + s * 1.1, 4.48, lz, 1, 1, 1, Math.PI / 2);
        // a fire hydrant or a bin next to every other lamp
        const hz = lz + (side ? -1.6 : 1.6), hr = hs(cx * 7 + side, cz, 61), hx = lx - s * 0.1;
        if (hr < 0.35) { const h = brk('h', hx, hz, 1); putB(h, hyd, hx, 0.42, hz, 1, 1, 1); putB(h, hydCap, hx, 0.86, hz, 1, 1, 1); }
        else if (hr < 0.7) { const h = brk('b', hx, hz, 1); putB(h, bin, hx, 0.45, hz, 1, 1, 1, 0, BINC[(hr * 30) % 3 | 0]); if (h) h.color = 0x3a6a4a; }
      }
      // merged lots: the road to the east / north of this cell is gone → paving, a lawn island, trees, benches
      for (const east of [true, false]) {
        if (!(east ? closedV(cx + 1, cz) : closedH(cx, cz + 1))) continue;
        if (zone(cx, cz) === 'blvd') continue; // the boulevard runs over the old road: no bed or benches there
        const X = east ? ox + CELL : ox + 15, Z = east ? oz + 15 : oz + CELL;
        // the old road may climb: paving and the lawn bed are laid in short tilted strips along it
        const ux = east ? 0 : 1, uz = east ? 1 : 0, ry = east ? 0 : Math.PI / 2;
        const strip = (m: THREE.InstancedMesh, y: number, len: number, wide: number, thick: number, n: number) => {
          const sl = (len * 2) / n;
          for (let q = 0; q < n; q++) {
            const a = -len + sl * q, cxp = X + ux * (a + sl / 2), czp = Z + uz * (a + sl / 2);
            const h0 = groundH(X + ux * a, Z + uz * a), h1 = groundH(X + ux * (a + sl), Z + uz * (a + sl));
            pitch = -Math.atan2(h1 - h0, sl);
            put(m, cxp, y, czp, wide * 2, thick, sl + 0.02, ry);
          }
          pitch = 0;
        };
        // a raised lawn bed in the middle (kerb 15 cm, so it never fights with the paving)
        strip(lawn, 0.13, 7.2, 2.4, 1, 9);
        strip(curb, 0.06, 7.2, 2.5, 0.12, 9);
        for (const k of [-1, 1]) {
          const tx = east ? X : X + k * 5, tz = east ? Z + k * 5 : Z;
          tree(tx, tz, hs(cx * 3 + (east ? 1 : 2), cz, 90 + k), k + 2);
          // benches at the ends of the bed, across the old road (level there even when the road climbs)
          const bxp = east ? X : X + k * 8.6, bzp = east ? Z + k * 8.6 : Z, ry = east ? 0 : Math.PI / 2;
          const q = brk('n', bxp, bzp, 1);
          putB(q, benchS, bxp, 0.45, bzp, 1, 1, 1, ry);
          putB(q, benchL, bxp, 0.2, bzp, 1, 1, 1, ry);
        }
        for (let f = 0; f < 10; f++) put(flower, X + (east ? Math.cos(f * 2.1) * 1.6 : (f - 4.5) * 1.3), 0.24, Z + (east ? (f - 4.5) * 1.3 : Math.sin(f * 2.1) * 1.6), 1, 1, 1, 0, FLW[f % 5]);
      }
      // the middle of a 2×2 lot: the crossing at this cell's far corner is paved over too, with a round bed
      if (crossingGone(cx + 1, cz + 1)) {
        const X = ox + CELL, Z = oz + CELL;
        put(lawn, X, 0.13, Z, 4.6, 1, 4.6);
        put(curb, X, 0.06, Z, 4.8, 0.12, 4.8);
        tree(X, Z, hs(cx, cz, 95), 1);
        for (let f = 0; f < 12; f++) put(flower, X + Math.cos(f * 0.52) * 1.8, 0.24, Z + Math.sin(f * 0.52) * 1.8, 1, 1, 1, 0, FLW[f % 5]);
      }
      if (isChurch || plaza) continue;
      if (b) {
        const st = b.c % STYLES, hh = hs(cx, cz, 3);
        C.setHSL([0.03, 0.58, 0.1, 0.45, 0.62][st] + (hh - 0.5) * 0.06, st === 1 || st === 4 ? 0.15 : 0.25 + hh * 0.2, 0.6 + hh * 0.16);
        lift = () => b.y;
        put(BM[st], b.x0 + b.w / 2, b.h / 2, b.z0 + b.d / 2, b.w, b.h, b.d, 0, C.getHex());
        // a plinth under the house where the bank drops below its terrace
        put(plinth, b.x0 + b.w / 2, -2, b.z0 + b.d / 2, b.w + 0.04, 4, b.d + 0.04);
        const x0 = b.x0, z0 = b.z0, x1 = b.x0 + b.w, z1 = b.z0 + b.d, y = b.h;
        put(para, (x0 + x1) / 2, y + 0.25, z0 + 0.12, b.w, 0.5, 0.24);
        put(para, (x0 + x1) / 2, y + 0.25, z1 - 0.12, b.w, 0.5, 0.24);
        put(para, x0 + 0.12, y + 0.25, (z0 + z1) / 2, 0.24, 0.5, b.d);
        put(para, x1 - 0.12, y + 0.25, (z0 + z1) / 2, 0.24, 0.5, b.d);
        // rooftop clutter stands on the roof (gen.ts roofBits: the same boxes are solid)
        const rb = roofBits(cx, cz);
        for (const [ax, az] of rb.ac) { put(ac, ax, y + 0.4, az, 1, 1, 1); put(acFan, ax, y + 0.81, az, 1, 1, 1); }
        if (rb.tank) {
          const [tx, tz] = rb.tank;
          for (const [lx, lz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) put(leg, tx + lx, y + 0.45, tz + lz, 1, 1, 1);
          put(tankBase, tx, y + 0.93, tz, 1, 1, 1);
          put(tank, tx, y + 1.78, tz, 1, 1, 1); put(tankR, tx, y + 2.88, tz, 1, 1, 1);
        }
        if (rb.ant) { const [nx, nz] = rb.ant; put(antBase, nx, y + 0.15, nz, 1, 1, 1); put(ant, nx, y + 3, nz, 1, 1, 1); put(antL, nx, y + 6.1, nz, 1, 1, 1); }
        lift = groundH;
        // lawns around the house, hedges in front, trees on wide sides
        const L0 = 5.6 + ox, L1 = 24.4 + ox, M0 = 5.6 + oz, M1 = 24.4 + oz, g = 0.7;
        lawnR(L0 + 0.3, M0 + 0.3, x0 - g, M1 - 0.3);
        lawnR(x1 + g, M0 + 0.3, L1 - 0.3, M1 - 0.3);
        lawnR(Math.max(L0 + 0.3, x0 - g), M0 + 0.3, Math.min(L1 - 0.3, x1 + g), z0 - g);
        lawnR(Math.max(L0 + 0.3, x0 - g), z1 + g, Math.min(L1 - 0.3, x1 + g), M1 - 0.3);
        for (let k = 0; k < Math.floor(b.w / 2.2); k++) {
          const bx = x0 + 1 + k * 2.2;
          if (z0 - M0 > 2.2) { const q = brk('u', bx, z0 - 1.15, 1); putB(q, bush, bx, 0.35, z0 - 1.15, 1, 0.8, 1, k, LEAF[k % 4]); if (q) q.color = LEAF[k % 4]; }
          if (M1 - z1 > 2.2) { const q = brk('u', bx, z1 + 1.15, 1); putB(q, bush, bx, 0.35, z1 + 1.15, 1, 0.8, 1, k, LEAF[(k + 1) % 4]); if (q) q.color = LEAF[(k + 1) % 4]; }
        }
        if (x0 - L0 > 4.5) for (let k = 0; k < 3; k++) tree((L0 + x0) / 2, M0 + 3 + k * 6.5, hs(cx, cz, 20 + k), k);
        if (L1 - x1 > 4.5) for (let k = 0; k < 3; k++) tree((x1 + L1) / 2, M0 + 3 + k * 6.5, hs(cx, cz, 30 + k), k);
      } else if (zone(cx, cz) === 'lake') {
        // lake (water, sand, footbridge: kit.ts): a ring of trees around it
        for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2 + hs(cx, cz, 80); tree(ox + 15 + Math.cos(a) * 9.6, oz + 15 + Math.sin(a) * 9.6, hs(cx, cz, 81 + k), k); }
      } else if (zone(cx, cz) === 'park') {
        // park: four lawns, pond with fountain or a flower bed, trees, benches
        const pcx = ox + 15, pcz = oz + 15, r0 = hs(cx, cz, 40);
        lawnR(ox + 5.9, oz + 5.9, ox + 13.9, oz + 13.9); lawnR(ox + 16.1, oz + 5.9, ox + 24.1, oz + 13.9);
        lawnR(ox + 5.9, oz + 16.1, ox + 13.9, oz + 24.1); lawnR(ox + 16.1, oz + 16.1, ox + 24.1, oz + 24.1);
        if (r0 < 0.5) { put(pond, pcx, 0.06, pcz, 3.4, 1, 3.4); put(rim, pcx, 0.08, pcz, 3.4, 1, 3.4); const f = brk('f', pcx, pcz, 1); putB(f, fount, pcx, 0.55, pcz, 1, 1, 1); putB(f, jet, pcx, 1.9, pcz, 1, 1, 1); }
        else { const f = brk('f', pcx, pcz, 2.4); putB(f, fount, pcx, 0.3, pcz, 2.4, 0.5, 2.4); for (let k = 0; k < 30; k++) { const fa = (k / 30) * Math.PI * 2; put(flower, pcx + Math.cos(fa) * 1.6, 0.45, pcz + Math.sin(fa) * 1.6, 1, 1, 1, 0, FLW[k % 5]); } }
        [[10, 10], [20, 10], [10, 20], [20, 20]].forEach(([qx, qz], i) => {
          tree(ox + qx + (i % 2 ? 2 : -2), oz + qz + (i < 2 ? -2 : 2), hs(cx, cz, 50 + i), i);
          for (let f = 0; f < 14; f++) put(flower, ox + qx + (i % 2 ? -1.5 : 1.5) + Math.cos(f) * 0.9, 0.14, oz + qz + (i < 2 ? 1.5 : -1.5) + Math.sin(f * 1.7) * 0.9, 1, 1, 1, 0, FLW[(f + i) % 5]);
        });
        for (const [qx, qz, ry] of [[15, 10.6, 0], [15, 19.4, Math.PI], [10.6, 15, Math.PI / 2], [19.4, 15, -Math.PI / 2]]) {
          const q = brk('n', ox + qx, oz + qz, 1);
          putB(q, benchS, ox + qx, 0.45, oz + qz, 1, 1, 1, ry);
          putB(q, benchL, ox + qx, 0.2, oz + qz, 1, 1, 1, ry);
        }
      }
    }
    // the boulevards: an avenue of trees both sides, a lamp every 24 m (only on the boulevard's own ground, never on a cross road)
    const inBlvd = (x: number, z: number): boolean => {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), u = x - cx * CELL, v = z - cz * CELL;
      return zone(cx, cz) === 'blvd' && (onClosedRoad(x, z) || (u >= 5.8 && u <= 24.2 && v >= 5.8 && v <= 24.2));
    };
    for (const b of activeBlvd) {
      const P = b.pts, n = P.length - 1;
      for (let i = 12; i < n - 12; i += 8) {
        const p = P[i], q = P[i + 1], o = P[i - 1];
        const tx = q.x - o.x, tz = q.z - o.z, tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
        for (const sd of [-1, 1]) {
          const x = p.x + nx * 6.6 * sd, z = p.z + nz * 6.6 * sd;
          if (inBlvd(x, z) && !cityHitY(x, z, 0.6, groundH(x, z) + 0.5)) tree(x, z, hs(Math.round(x), Math.round(z), 7), i + sd);
        }
        if (i % 32 === 12) {
          const sd = (i / 32) % 2 ? 1 : -1, lx = p.x + nx * 5.5 * sd, lz = p.z + nz * 5.5 * sd, ry = Math.atan2(-nx * sd, -nz * sd);
          if (!inBlvd(lx, lz)) continue;
          const l = brk('l', lx, lz, 1, sd);
          putB(l, pole, lx, 2.3, lz, 1, 1, 1);
          putB(l, arm, lx - nx * sd * 0.55, 4.55, lz - nz * sd * 0.55, 1, 1, 1, ry);
          putB(l, lamp, lx - nx * sd * 1.1, 4.48, lz - nz * sd * 1.1, 1, 1, 1, ry);
        }
      }
    }
    skip = false;
    for (const m of ALL) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    for (const m of ALL) m.computeBoundingSphere();
  };
  stream(0, 0, true);

  let night = false;
  const setNight = (n: boolean) => {
    night = n;
    for (const m of FM) m.emissiveIntensity = n ? 1.15 : 0.32;
    lampM.emissiveIntensity = n ? 2.2 : 0.25;
    sun.intensity = n ? 0.1 : 2.2;
    hemi.intensity = n ? 0.75 : 1.5;
    church.setNight(n);
  };
  const tick = (t: number) => {
    antM.color.setHex(Math.sin(t * 3) > 0 ? 0xff3030 : 0x501010);
    jetM.opacity = 0.45 + 0.15 * Math.sin(t * 9);
    church.update(t);
    return night;
  };

  /** Double-sided crowns on foot (inside = leaves around you); one-sided from a car, so its camera sees through a crown. */
  const leafMats = [leafA, leafB, cone1, cone2, bush].map((m) => m.material as THREE.Material);
  const setLeafSide = (double: boolean) => { for (const m of leafMats) m.side = double ? THREE.DoubleSide : THREE.FrontSide; };
  return { root, col, stream, setLeafSide, portal, portalPlane, hemi, sun, setNight, tick, breakables, broken, lampM, church };
}
