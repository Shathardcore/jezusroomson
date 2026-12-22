/**
 * City props kit (B5): ramps, kickers, bridges, the road overpass, road barriers, tyre stacks, breakable
 * banners, boost pads, cones and skate pieces (quarter pipes, ledges, rails). One `Piece` = type +
 * position + yaw; `pieceParts` gives its colliders (gen.ts KPart: real tops, sloped ramps, bridge decks
 * with room underneath), `pieceMesh` its look. The same pieces build the open zones of the city
 * (off-road dirt with hills, skate plazas, lakes with a footbridge) and the editor's race tracks.
 * `KitLayer` streams the zone meshes around the player and runs the triggers (banners tear, cones fly,
 * boost pads fire the nitro) for both.
 */
import * as THREE from 'three';
import { canvasTex, mat, rng, woodPlanks } from '@/engine/build';
import { CELL, cellBase, dirtLocalH, groundH, hillsOf, rampAxis, kitAdd, kitRemove, LAKE_R, lakeH, setZoneParts, terrainH, zone, type KPart } from './gen';
import type { CityFx } from './fx';
import type { Vehicle } from './vehicles';

export type PieceType = 'ramp' | 'kicker' | 'bridge' | 'overpass' | 'barrier' | 'tires' | 'banner' | 'billboard' | 'boost' | 'cones' | 'quarter' | 'ledge' | 'rail' | 'arch' | 'rock' | 'gwall';
export interface Piece { t: PieceType; x: number; z: number; r: number; /** banner text */ s?: string }

/** Footprint (local width × length) and editor colour of every piece; length runs along local +z (ramps rise that way). */
export const FOOT: Record<PieceType, { w: number; l: number; col: string }> = {
  ramp: { w: 5, l: 7, col: '#c98a4a' },
  kicker: { w: 4, l: 3, col: '#e0a860' },
  bridge: { w: 6.4, l: 34, col: '#8a96a8' },
  overpass: { w: 7, l: 40, col: '#8a96a8' },
  barrier: { w: 0.7, l: 4, col: '#ff5a4a' },
  tires: { w: 1.4, l: 1.4, col: '#30323a' },
  banner: { w: 10.8, l: 0.6, col: '#ff5ad0' },
  billboard: { w: 8, l: 1.2, col: '#ffd24a' },
  boost: { w: 3.2, l: 4, col: '#4ae0ff' },
  cones: { w: 3, l: 0.6, col: '#ff9a2a' },
  quarter: { w: 6, l: 3.2, col: '#b8b6b0' },
  ledge: { w: 3, l: 1, col: '#a8a6a0' },
  rail: { w: 0.2, l: 5, col: '#d8dce4' },
  arch: { w: 2.6, l: 16, col: '#9a6a3a' },
  rock: { w: 2.2, l: 2.2, col: '#7a7468' },
  gwall: { w: 0.3, l: 9, col: '#b46bff' },
};
/** Pieces the race-track editor offers (order = palette). */
export const TRACK_KIT: PieceType[] = ['ramp', 'kicker', 'bridge', 'barrier', 'billboard', 'banner', 'tires', 'boost', 'cones'];
/** Billboard panel: bottom / top above its base. Only a car in the air reaches it; it breaks only at BB_SPEED or more. */
export const BB = { y0: 3.6, y1: 7.0, hw: 3.8 };
export const BB_SPEED = 17;

// ---------------- colliders ----------------
type L = [number, number, number, number, number, number, number, number?]; // local x, z, hw, hd, y0, h0, h1, deck slope
const BR = { ramp: 11, deck: 12, h: 4.4 };
const OV = { ramp: 12, deck: 16, h: 4.8 };
function localParts(p: Piece): L[] {
  switch (p.t) {
    case 'ramp': return [[0, 0, 2.5, 3.5, 0, 0, 1.9]];
    case 'kicker': return [[0, 0, 2, 1.5, 0, 0, 0.9]];
    case 'bridge': case 'overpass': {
      const D = p.t === 'bridge' ? BR : OV, w = FOOT[p.t].w / 2, e = D.deck / 2 + D.ramp / 2;
      return [
        [0, -e, w, D.ramp / 2, 0, 0, D.h], [0, 0, w, D.deck / 2, D.h - 0.6, D.h, D.h, D.h / D.ramp], [0, e, w, D.ramp / 2, 0, D.h, 0],
        // rails along the deck and ramps keep a car on it; pillars under the deck ends
        [-w + 0.12, 0, 0.12, D.deck / 2, D.h, D.h + 1, D.h + 1], [w - 0.12, 0, 0.12, D.deck / 2, D.h, D.h + 1, D.h + 1],
        [0, -D.deck / 2 + 0.6, w - 0.6, 0.45, 0, D.h - 0.6, D.h - 0.6], [0, D.deck / 2 - 0.6, w - 0.6, 0.45, 0, D.h - 0.6, D.h - 0.6],
      ];
    }
    case 'barrier': return [[0, 0, 0.32, 2, 0, 0.9, 0.9]];
    case 'tires': return [[0, 0, 0.65, 0.65, 0, 0.95, 0.95]];
    case 'banner': return [[-5.2, 0, 0.15, 0.15, 0, 4.4, 4.4], [5.2, 0, 0.15, 0.15, 0, 4.4, 4.4]];
    case 'billboard': return [[-2.9, 0.3, 0.2, 0.2, 0, BB.y1 + 0.6, BB.y1 + 0.6], [2.9, 0.3, 0.2, 0.2, 0, BB.y1 + 0.6, BB.y1 + 0.6]];
    case 'quarter': return [[0, 0, 3, 1.6, 0, 0, 2.1], [0, 1.75, 3, 0.15, 0, 2.3, 2.3]];
    case 'ledge': return [[0, 0, 1.5, 0.5, 0, 0.5, 0.5]];
    case 'rail': return [[0, 0, 0.1, 2.5, 0, 0.6, 0.6]];
    case 'arch': return [[0, -5.5, 1.3, 2.5, 0, 0, 1.1], [0, 0, 1.3, 3, 0.6, 1.1, 1.1, 0.22], [0, 5.5, 1.3, 2.5, 0, 1.1, 0], [-1.2, 0, 0.08, 8, 1.1, 2.1, 2.1], [1.2, 0, 0.08, 8, 1.1, 2.1, 2.1]];
    case 'rock': return [[0, 0, 0.9, 0.9, 0, 1.1, 1.1]];
    case 'gwall': return [[0, 0, 0.15, 4.5, 0, 1.2, 1.2]];
    default: return [];
  }
}
export function pieceParts(p: Piece): KPart[] {
  const c = Math.cos(p.r), s = Math.sin(p.r);
  return localParts(p).map(([lx, lz, hw, hd, y0, h0, h1, sl]) => ({ x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, c, s, hw, hd, y0, h0, h1, sl }));
}

// ---------------- meshes ----------------
const geoC = new Map<string, THREE.BufferGeometry>();
function G(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoC.get(key);
  if (!g) geoC.set(key, (g = make()));
  return g;
}
/** Box w×len whose top slopes from h0 (at -z) to h1 (at +z); flat shaded. */
function wedge(w: number, len: number, h0: number, h1: number): THREE.BufferGeometry {
  return G(`w${w},${len},${h0},${h1}`, () => {
    const g = new THREE.BoxGeometry(w, 1, len).translate(0, 0.5, 0);
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) if (a.getY(i) > 0.5) a.setY(i, Math.max(0.02, h0 + ((a.getZ(i) + len / 2) / len) * (h1 - h0)));
    const n = g.toNonIndexed();
    n.computeVertexNormals();
    return n;
  });
}
/** Quarter pipe: curved ramp (circle quarter of radius h) over length l. */
function quarterGeo(w: number, l: number, h: number): THREE.BufferGeometry {
  return G(`q${w},${l},${h}`, () => {
    const sh = new THREE.Shape();
    sh.moveTo(-l / 2, 0);
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; sh.lineTo(-l / 2 + Math.sin(a) * l, h - Math.cos(a) * h); }
    sh.lineTo(l / 2 + 0.3, h);
    sh.lineTo(l / 2 + 0.3, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
    g.rotateY(-Math.PI / 2).translate(w / 2, 0, 0);
    return g;
  });
}
const BG = new THREE.BoxGeometry(1, 1, 1);
const M = {
  wood: () => mat(0xffffff, { map: plankTex(), roughness: 0.85 }),
  steel: mat(0x50545e, { metalness: 0.6, roughness: 0.4 }),
  conc: mat(0xb4b2ac, { roughness: 0.95 }),
  concD: mat(0x8e8c86, { roughness: 0.95 }),
  red: mat(0xc8302a, { roughness: 0.6 }),
  white: mat(0xeeeae2, { roughness: 0.6 }),
  rubber: mat(0x1e2026, { roughness: 0.95 }),
  yellow: mat(0xffc832, { roughness: 0.6 }),
  orange: mat(0xff7a1a, { roughness: 0.6 }),
  rock: mat(0x8a8274, { roughness: 1, flatShading: true }),
  rail: mat(0xd8dce4, { metalness: 0.9, roughness: 0.2 }),
};
let plank: THREE.MeshStandardMaterial | null = null;
function plankTex(): THREE.Texture {
  const t = woodPlanks('#9a6a3a', 10, 9);
  t.repeat.set(1, 2);
  return t;
}
const woodM = () => (plank ??= M.wood());
let chevM: THREE.MeshStandardMaterial | null = null;
function chevron(): THREE.MeshStandardMaterial {
  if (chevM) return chevM;
  const t = canvasTex(128, 32, (c) => {
    c.fillStyle = '#ffc832'; c.fillRect(0, 0, 128, 32);
    c.fillStyle = '#16121f';
    for (let i = -1; i < 9; i++) { c.beginPath(); c.moveTo(i * 16, 0); c.lineTo(i * 16 + 8, 0); c.lineTo(i * 16 + 20, 32); c.lineTo(i * 16 + 12, 32); c.fill(); }
  });
  return (chevM = mat(0xffffff, { map: t, roughness: 0.6, emissive: 0x2a2000, emissiveIntensity: 0.2 }));
}
const neon = (c: number) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
const NEON = { pink: neon(0xff4ad0), cyan: neon(0x4ae0ff), gold: neon(0xffd24a) };
const bannerTex = new Map<string, THREE.Texture>();
function bannerMat(text: string): THREE.MeshStandardMaterial {
  let t = bannerTex.get(text);
  if (!t) {
    t = canvasTex(512, 128, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#2a0f3e'); g.addColorStop(0.5, '#4a1460'); g.addColorStop(1, '#2a0f3e');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffd24a'; c.fillRect(0, 0, w, 7); c.fillRect(0, h - 7, w, 7);
      c.font = `900 ${h * 0.5}px system-ui, sans-serif`;
      const tw = c.measureText(text).width; // long slogans shrink to fit between the poles
      if (tw > w * 0.9) c.font = `900 ${Math.floor((h * 0.5 * w * 0.9) / tw)}px system-ui, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = '#ff4ad0'; c.shadowBlur = 18;
      c.fillStyle = '#ffe8ff';
      c.fillText(text, w / 2, h / 2 + 3);
    });
    bannerTex.set(text, t);
  }
  return mat(0xffffff, { map: t, side: THREE.FrontSide, roughness: 0.9, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 }, false);
}
let frm: THREE.MeshStandardMaterial | null = null;
const frameM = () => (frm ??= mat(0x2a2632, { metalness: 0.5, roughness: 0.5 }));
const BB_THEMES: [string, string, string][] = [['#ff4ad0', '#2a0f3e', '#ffe8ff'], ['#4ae0ff', '#0e1e3a', '#e8fbff'], ['#ffd24a', '#3a1a0a', '#fff4d0'], ['#7aff5a', '#0f2a14', '#eaffe4']];
const bbTex = new Map<string, THREE.MeshStandardMaterial>();
/** A billboard ad: big neon slogan on a gradient, a frame of bulbs; the back is plain sheet metal. */
function billboardMat(text: string, back = false): THREE.MeshStandardMaterial {
  const key = back ? '#back' : text;
  let m = bbTex.get(key);
  if (m) return m;
  let hsh = 0;
  for (const ch of text) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  const [neonC, bg, fg] = BB_THEMES[hsh % BB_THEMES.length];
  const t = canvasTex(1024, 512, (c, w, h) => {
    if (back) {
      c.fillStyle = '#4a4852'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#3a3842';
      for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 6, h);
      c.fillStyle = '#5a5862'; c.fillRect(0, h / 2 - 10, w, 20); c.fillRect(0, 40, w, 14); c.fillRect(0, h - 54, w, 14);
      return;
    }
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, bg); g.addColorStop(0.55, '#1a1026'); g.addColorStop(1, bg);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // diagonal speed stripes
    c.globalAlpha = 0.18; c.fillStyle = neonC;
    for (let k = -4; k < 12; k++) { c.beginPath(); c.moveTo(k * 120, h); c.lineTo(k * 120 + 60, h); c.lineTo(k * 120 + 260, 0); c.lineTo(k * 120 + 200, 0); c.fill(); }
    c.globalAlpha = 1;
    // bulbs round the edge
    c.fillStyle = '#fff6c8';
    for (let x = 24; x < w; x += 48) { c.beginPath(); c.arc(x, 18, 7, 0, 7); c.arc(x, h - 18, 7, 0, 7); c.fill(); }
    c.font = `900 ${h * 0.34}px system-ui, sans-serif`;
    const tw = c.measureText(text).width;
    if (tw > w * 0.88) c.font = `900 ${Math.floor((h * 0.34 * w * 0.88) / tw)}px system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = neonC; c.shadowBlur = 30;
    c.fillStyle = fg;
    c.fillText(text, w / 2, h * 0.46);
    c.shadowBlur = 0;
    c.font = `700 ${h * 0.08}px system-ui, sans-serif`;
    c.fillStyle = neonC;
    c.fillText('◆ JEZUSROOMSON ◆', w / 2, h * 0.8);
  });
  m = mat(0xffffff, { map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: back ? null : t, emissiveIntensity: back ? 0 : 0.55 }, false);
  bbTex.set(key, m);
  return m;
}
function bx(g: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, shadow = true): THREE.Mesh {
  const o = new THREE.Mesh(BG, m);
  o.position.set(x, y, z); o.scale.set(w, h, d); o.rotation.y = ry;
  o.castShadow = shadow; o.receiveShadow = true;
  g.add(o);
  return o;
}
function mesh(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow; o.receiveShadow = true;
  g.add(o);
  return o;
}
const cylG = (rt: number, rb: number, h: number, n = 10) => G(`c${rt},${rb},${h},${n}`, () => new THREE.CylinderGeometry(rt, rb, h, n));

/** Trigger zone of a piece (banner cloth, cones, boost pad), local box. */
export interface Trig { kind: 'banner' | 'cones' | 'boost' | 'billboard'; x: number; z: number; c: number; s: number; hw: number; hd: number; y1: number; obj: THREE.Object3D; down: number; color: number; /** bottom of the zone (billboard panel) */ y0?: number }

export function pieceMesh(p: Piece, trig?: Trig[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.r;
  const T = (kind: Trig['kind'], obj: THREE.Object3D, hw: number, hd: number, y1: number, color: number) =>
    trig?.push({ kind, x: p.x, z: p.z, c: Math.cos(p.r), s: Math.sin(p.r), hw, hd, y1, obj, down: 0, color });
  switch (p.t) {
    case 'ramp': case 'kicker': {
      const [w, l, h] = p.t === 'ramp' ? [5, 7, 1.9] : [4, 3, 0.9];
      mesh(g, wedge(w, l, 0, h), woodM());
      for (const s of [-1, 1]) bx(g, M.steel, s * (w / 2 + 0.05), h / 2, l / 2 - 0.1, 0.12, h, 0.12);
      bx(g, chevron(), 0, h + 0.01, l / 2 - 0.18, w, 0.04, 0.3, 0, false);
      bx(g, NEON.pink, 0, 0.05, -l / 2 - 0.05, w, 0.06, 0.1, 0, false);
      break;
    }
    case 'bridge': case 'overpass': {
      const D = p.t === 'bridge' ? BR : OV, w = FOOT[p.t].w, e = D.deck / 2 + D.ramp / 2;
      mesh(g, wedge(w, D.ramp, 0, D.h), M.conc, 0, 0, -e);
      mesh(g, wedge(w, D.ramp, D.h, 0), M.conc, 0, 0, e);
      bx(g, M.conc, 0, D.h - 0.3, 0, w, 0.6, D.deck);
      bx(g, M.concD, 0, D.h - 0.65, 0, w - 0.4, 0.1, D.deck - 0.4);
      for (const s of [-1, 1]) {
        bx(g, M.steel, s * (w / 2 - 0.12), D.h + 0.95, 0, 0.1, 0.1, D.deck + 0.2);
        for (let k = 0; k <= 6; k++) bx(g, M.steel, s * (w / 2 - 0.12), D.h + 0.5, -D.deck / 2 + (k * D.deck) / 6, 0.08, 1, 0.08);
        bx(g, NEON.cyan, s * (w / 2 + 0.02), D.h - 0.35, 0, 0.04, 0.12, D.deck, 0, false);
        bx(g, M.white, s * (w / 2 - 0.2), 0.3, -e, 0.25, 0.6, D.ramp * 0.9, 0);
        bx(g, M.white, s * (w / 2 - 0.2), 0.3, e, 0.25, 0.6, D.ramp * 0.9, 0);
      }
      for (const z of [-D.deck / 2 + 0.6, D.deck / 2 - 0.6]) bx(g, M.concD, 0, (D.h - 0.6) / 2, z, w - 1.2, D.h - 0.6, 0.9);
      bx(g, chevron(), 0, D.h + 0.02, -D.deck / 2, w - 0.6, 0.03, 0.4, 0, false);
      bx(g, chevron(), 0, D.h + 0.02, D.deck / 2, w - 0.6, 0.03, 0.4, 0, false);
      break;
    }
    case 'barrier': {
      // jersey barrier: wide foot, narrow top, red/white sections
      for (let k = 0; k < 2; k++) {
        const m = k ? M.white : M.red, z = -1 + k * 2;
        bx(g, m, 0, 0.18, z, 0.64, 0.36, 1.96);
        bx(g, m, 0, 0.62, z, 0.34, 0.56, 1.96);
      }
      bx(g, NEON.gold, 0, 0.91, 0, 0.06, 0.03, 3.9, 0, false);
      break;
    }
    case 'tires': {
      for (let k = 0; k < 3; k++) {
        const t = mesh(g, G('tire', () => new THREE.TorusGeometry(0.48, 0.18, 8, 16).rotateX(Math.PI / 2)), M.rubber, 0, 0.18 + k * 0.3, 0);
        t.rotation.y = k * 0.7;
      }
      mesh(g, cylG(0.3, 0.3, 0.02, 12), M.yellow, 0, 0.92, 0);
      break;
    }
    case 'banner': {
      for (const s of [-1, 1]) {
        mesh(g, cylG(0.1, 0.12, 4.4, 8), M.steel, s * 5.2, 2.2, 0);
        mesh(g, cylG(0.16, 0.16, 0.12, 8), NEON.gold, s * 5.2, 4.45, 0, false);
      }
      const cloth = new THREE.Mesh(G('cloth', () => new THREE.PlaneGeometry(10.2, 2.1, 12, 2)), bannerMat(p.s ?? 'JEZUSROOMSON'));
      cloth.position.y = 3.05;
      // two one-sided faces: a double-sided cloth showed the text mirrored from behind
      const back = new THREE.Mesh(cloth.geometry, cloth.material);
      back.rotation.y = Math.PI;
      cloth.add(back);
      g.add(cloth);
      T('banner', cloth, 5.2, 0.6, 4.2, 0xff4ad0);
      break;
    }
    case 'billboard': {
      // two steel legs, a catwalk, the lit panel (ad on the front, struts on the back), lamps on arms
      for (const sx of [-1, 1]) {
        bx(g, M.steel, sx * 2.9, (BB.y1 + 0.6) / 2, 0.3, 0.28, BB.y1 + 0.6, 0.28);
        bx(g, M.concD, sx * 2.9, 0.15, 0.3, 0.8, 0.3, 0.8);
        for (let k = 0; k < 4; k++) bx(g, M.steel, sx * 2.9, 0.6 + k * 0.75, 0.48, 0.5, 0.04, 0.04, 0, false); // ladder rungs
      }
      const panel = new THREE.Group();
      g.add(panel);
      const H = BB.y1 - BB.y0, cy = (BB.y0 + BB.y1) / 2;
      bx(panel, M.steel, 0, BB.y0 - 0.12, 0.55, 8.2, 0.08, 1.1); // catwalk
      bx(panel, M.rail, 0, BB.y0 + 0.45, 1.08, 8.2, 0.04, 0.04, 0, false);
      bx(panel, frameM(), 0, cy, 0, 7.8, H + 0.3, 0.3);
      const ad = new THREE.Mesh(G('bbAd', () => new THREE.PlaneGeometry(7.4, H - 0.1)), billboardMat(p.s ?? ADS[0]));
      ad.position.set(0, cy, -0.16);
      ad.rotation.y = Math.PI; // the ad faces the way a car comes flying in (local -z)
      panel.add(ad);
      const back = new THREE.Mesh(G('bbAd', () => new THREE.PlaneGeometry(7.4, H - 0.1)), billboardMat((p.s ?? ADS[0]) + ' ', true));
      back.position.set(0, cy, 0.16);
      panel.add(back);
      for (let k = -1; k <= 1; k++) {
        bx(panel, M.steel, k * 2.6, BB.y1 + 0.35, -0.55, 0.06, 0.06, 0.9, 0, false);
        bx(panel, NEON.gold, k * 2.6, BB.y1 + 0.3, -1.0, 0.5, 0.08, 0.16, 0, false);
      }
      T('billboard', panel, BB.hw, 0.6, BB.y1, 0xffd24a);
      if (trig) trig[trig.length - 1].y0 = BB.y0;
      break;
    }
    case 'boost': {
      bx(g, M.concD, 0, 0.03, 0, 3.2, 0.06, 4, 0, false);
      const arrows = new THREE.Group();
      g.add(arrows);
      for (let k = 0; k < 3; k++) {
        const a = mesh(arrows, G('arrow', () => { const s = new THREE.Shape(); s.moveTo(-1.1, -0.3); s.lineTo(0, 0.5); s.lineTo(1.1, -0.3); s.lineTo(1.1, -0.75); s.lineTo(0, 0.05); s.lineTo(-1.1, -0.75); return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.PI); }), NEON.cyan, 0, 0.07, -1.2 + k * 1.2, false);
        a.scale.setScalar(0.9);
      }
      T('boost', arrows, 1.6, 2, 1.5, 0x4ae0ff);
      break;
    }
    case 'cones': {
      const set = new THREE.Group();
      g.add(set);
      for (let k = 0; k < 4; k++) {
        const c = mesh(set, cylG(0.04, 0.22, 0.7, 10), M.orange, -1.2 + k * 0.8, 0.35, 0);
        mesh(c, cylG(0.12, 0.17, 0.12, 10), M.white, 0, 0.02, 0, false);
      }
      T('cones', set, 1.5, 0.4, 1, 0xff7a1a);
      break;
    }
    case 'quarter': {
      mesh(g, quarterGeo(6, 3.2, 2.1), M.conc, 0, 0, 0);
      bx(g, M.rail, 0, 2.15, 1.62, 6, 0.08, 0.08);
      bx(g, M.concD, 0, 1.15, 1.75, 6.04, 2.3, 0.3); // a hair wider than the curve: no shared side faces (they flickered)
      bx(g, NEON.pink, 0, 0.04, -1.62, 6, 0.04, 0.06, 0, false);
      break;
    }
    case 'ledge': {
      bx(g, M.conc, 0, 0.25, 0, 3, 0.5, 1);
      bx(g, M.rail, 0, 0.5, 0.48, 3, 0.04, 0.06);
      break;
    }
    case 'rail': {
      bx(g, M.rail, 0, 0.6, 0, 0.08, 0.08, 5);
      for (const z of [-2.2, 2.2]) bx(g, M.steel, 0, 0.3, z, 0.06, 0.6, 0.06);
      break;
    }
    case 'arch': {
      mesh(g, wedge(2.6, 5, 0, 1.1), woodM(), 0, 0, -5.5);
      mesh(g, wedge(2.6, 5, 1.1, 0), woodM(), 0, 0, 5.5);
      bx(g, woodM(), 0, 1.0, 0, 2.6, 0.2, 6);
      for (const s of [-1, 1]) {
        bx(g, woodM(), s * 1.2, 2.05, 0, 0.12, 0.12, 6.4);
        for (let k = -3; k <= 3; k++) bx(g, woodM(), s * 1.2, 1.55, k * 1.05, 0.1, 1, 0.1);
        for (const z of [-2.6, 2.6]) bx(g, woodM(), s * 1, 0.45, z, 0.25, 0.9, 0.25);
      }
      break;
    }
    case 'gwall': {
      const w = bx(g, M.concD, 0, 0.6, 0, 0.3, 1.2, 9);
      w.material = skateMat();
      bx(g, NEON.pink, 0, 1.21, 0, 0.32, 0.03, 9, 0, false);
      break;
    }
    case 'rock': {
      const r = mesh(g, G('rock', () => new THREE.DodecahedronGeometry(1, 0)), M.rock, 0, 0.55, 0);
      r.scale.set(1, 0.65, 0.9);
      r.rotation.set(0.3, p.x, 0.2);
      break;
    }
  }
  return g;
}

// ---------------- zones (permanent pieces of the open cells) ----------------
const hz = (a: number, b: number, k: number) => {
  let h = ((a * 73856093) ^ (b * 19349663) ^ (k * 83492791)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h % 100000) / 100000;
};
const ADS = ['JEZUSROOMSON', 'КОТОТАКСИ 24/7', 'МАСТЕРСКАЯ', 'ГОНКИ ПО ГОРОДУ', 'НЕ ВРЕЗАЙСЯ', 'СКЕЙТ-ПАРК', 'ЖЕТОНЫ ◈', 'ЗООМАГАЗИН', 'ЛЕТАЙ ВЫШЕ', 'ДОПРЫГНИ'];
/** Every permanent piece owned by a cell (zone props; dirt yards get a billboard their ramp aims at). */
export function zonePieces(cx: number, cz: number): Piece[] {
  const out: Piece[] = [];
  const ox = cx * CELL, oz = cz * CELL;
  const z = zone(cx, cz);
  const at = (t: PieceType, x: number, zz: number, r = 0, s?: string) => out.push({ t, x: ox + x, z: oz + zz, r, s });
  if (z === 'dirt') {
    const v = hillsOf(cx, cz);
    const [ax, az] = v === 3 ? [0, 0] : rampAxis(cx, cz);
    // barriers around the yard with an opening in the middle of every side; the run-up side stays fully open
    for (const k of [7.6, 22.4]) for (const side of [-1, 1]) {
      const along = 15 + side * 5.4;
      const entryX = ax !== 0 && k === (ax > 0 ? 7.6 : 22.4), entryZ = az !== 0 && k === (az > 0 ? 7.6 : 22.4);
      if (!(v === 3 && ((cx === -4 && k === 22.4) || (cx === -3 && k === 7.6))) && !entryX) at('barrier', k, along, 0);
      if (!entryZ) at('barrier', along, k, Math.PI / 2);
    }
    if (v === 3) {
      if (cx === -4) at('overpass', 25.5 + 4.5, 15, Math.PI / 2);
      // a billboard past each end of the overpass: only a car flying off the deck at speed reaches it
      at('billboard', cx === -4 ? 6 : 24, 15, cx === -4 ? -Math.PI / 2 : Math.PI / 2, ADS[cx === -4 ? 8 : 9]);
      const tx = cx === -4 ? 8 : 22;
      at('tires', tx, 15 + 3.4); at('tires', tx, 15 - 3.4);
      at('kicker', cx === -4 ? 12 : 18, 22.5, cx === -4 ? Math.PI / 2 : -Math.PI / 2);
    } else {
      // the ramp: come in from the road (≈ 17 m of flat run-up through the open side), jump at the far side
      const ry = Math.atan2(ax, az);
      const P = (d: number): [number, number] => [15 + ax * d, 15 + az * d];
      at('ramp', ...P(1), ry);
      // the billboard the ramp aims at: low cars pass under it, a slow jump bounces off, a fast one smashes it
      at('billboard', ...P(9), ry, ADS[Math.floor(hz(cx, cz, 5) * ADS.length)]);
      // rocks and tyres only in the yard's corners: the run-up, the jump and the landing stay clear
      const corners: [number, number][] = [[8.6, 8.6], [21.4, 8.6], [8.6, 21.4], [21.4, 21.4]];
      corners.forEach(([x, zz], k) => { if (hz(cx, cz, 10 + k) < 0.6) at(k % 2 ? 'rock' : 'tires', x, zz, hz(cx, cz, 20 + k) * 6); });
    }
  } else if (z === 'skate') {
    at('quarter', 15, 8.2, Math.PI); at('quarter', 15, 21.8, 0);
    at('kicker', 11.5, 13, 0); at('ledge', 18.5, 13.5, Math.PI / 2); at('kicker', 11.5, 17, Math.PI);
    at('rail', 18.5, 17.8, 0); at('ledge', 9, 21, 0); at('rail', 21.5, 15, 0);
    at('gwall', 6.4, 15, 0); at('gwall', 23.6, 15, 0);
  } else if (z === 'lake') {
    at('arch', 15, 15, hz(cx, cz, 4) < 0.5 ? 0 : Math.PI / 2);
  }
  return out;
}
/** Zone pieces stand on the terrain (a ramp on a dirt hill): their colliders are lifted like their meshes (KitLayer.placed). */
const baseOf = (p: Piece) => (p.t === 'overpass' || p.t === 'banner' ? groundH(p.x, p.z) : Math.max(groundH(p.x, p.z), terrainH(p.x, p.z) - 0.15));
/** Colliders of a piece standing on the ground under its middle (streets climb, yards have hills). */
const liftedParts = (p: Piece): KPart[] => {
  const b = baseOf(p);
  return pieceParts(p).map((q) => ({ ...q, y0: q.y0 > 0 ? q.y0 + b : b - 3, h0: q.h0 + b, h1: q.h1 + b }));
};
setZoneParts((cx, cz) => zonePieces(cx, cz).flatMap(liftedParts));

// ---------------- zone ground meshes ----------------
const SKIRT = new Set<PieceType>(['quarter', 'ledge', 'gwall', 'kicker', 'barrier']);
const dirtGeo = new Map<string, THREE.BufferGeometry>();
function dirtGround(v: number, ax = 0, az = 0): THREE.BufferGeometry {
  const key = `${v}:${ax},${az}`;
  const cached = dirtGeo.get(key);
  if (cached) return cached;
  const n = 40, S = 19.2;
  const g = new THREE.PlaneGeometry(S, S, n, n).rotateX(-Math.PI / 2).translate(15, 0, 15);
  const a = g.attributes.position;
  // sample the real height on a fake cell that uses variant v (heights depend on the local position only)
  const col: number[] = [];
  const r = rng(11 + v);
  const C = new THREE.Color();
  for (let i = 0; i < a.count; i++) {
    const u = a.getX(i), w = a.getZ(i);
    const h = dirtLocalH(v, ax, az, u, w);
    a.setY(i, h + 0.02);
    const k = r();
    C.setHSL(0.07 + k * 0.02, 0.42 + k * 0.1, 0.27 + h * 0.03 + k * 0.05, THREE.SRGBColorSpace);
    if (h < 0.25 && k > 0.72) C.setHSL(0.24, 0.38, 0.3, THREE.SRGBColorSpace);
    col.push(C.r, C.g, C.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const ni = g.toNonIndexed();
  ni.computeVertexNormals();
  dirtGeo.set(key, ni);
  return ni;
}
const dirtM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
let skateM: THREE.MeshStandardMaterial | null = null;
function skateMat(): THREE.MeshStandardMaterial {
  if (skateM) return skateM;
  const r = rng(21);
  const t = canvasTex(512, 512, (c, w) => {
    c.fillStyle = '#a9a7a1'; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(0,0,0,${r() * 0.05})`; c.fillRect(r() * w, r() * w, 2, 2); }
    c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 2;
    for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8, w); c.stroke(); c.beginPath(); c.moveTo(0, i * w / 8); c.lineTo(w, i * w / 8); c.stroke(); }
    // graffiti blobs in the classic neon colours
    const cols = ['#ff4ad0', '#4ae0ff', '#ffd24a', '#7aff5a', '#b46bff'];
    for (let k = 0; k < 14; k++) {
      c.strokeStyle = cols[k % 5]; c.globalAlpha = 0.55; c.lineWidth = 6 + r() * 8; c.lineCap = 'round';
      c.beginPath(); let x = r() * w, y = r() * w; c.moveTo(x, y);
      for (let q = 0; q < 5; q++) { x += (r() - 0.5) * 90; y += (r() - 0.5) * 90; c.quadraticCurveTo(x + 20, y - 20, x, y); }
      c.stroke();
    }
    c.globalAlpha = 1;
  });
  return (skateM = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
}
const waterM = new THREE.MeshStandardMaterial({ color: 0x2f6aa0, roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -16 });
const lakeBedM = mat(0x3a5a4a, { roughness: 1 });
const lawnM = mat(0x3f6e30, { roughness: 1, flatShading: true });
const sandM = mat(0xcab88a, { roughness: 1 });

/** Lay a cell-local zone surface over the relief: every vertex follows the street→terrace bank (gen.ts groundH)
 *  relative to the terrace the zone group stands on. Own geometry per cell, freed when the cell unloads. */
function drape(cx: number, cz: number, geo: THREE.BufferGeometry, ox: number, oz: number): THREE.BufferGeometry {
  const g = geo.clone(), a = g.attributes.position, base = cellBase(cx, cz);
  const x0 = cx * CELL + ox, z0 = cz * CELL + oz;
  for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + groundH(x0 + a.getX(i), z0 + a.getZ(i)) - base);
  g.computeVertexNormals();
  g.userData.draped = true;
  return g;
}
// zone surfaces lie a few cm over the ground tiles: pull them forward in depth so the tiles never show through
for (const m of [dirtM, lawnM]) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
sandM.polygonOffset = true; sandM.polygonOffsetFactor = -3; sandM.polygonOffsetUnits = -8; // sand over the lawn, water over both
function zoneGround(cx: number, cz: number, g: THREE.Group): void {
  const z = zone(cx, cz);
  const dm = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, zz: number) =>
    mesh(g, drape(cx, cz, geo, x, zz), m, x, y, zz, false);
  if (z === 'dirt') {
    const hv = hillsOf(cx, cz);
    const [ax, az] = hv === 3 ? [0, 0] : rampAxis(cx, cz);
    dm(dirtGround(hv, ax, az), dirtM, 0, 0, 0).receiveShadow = true;
  }
  else if (z === 'skate') {
    const s = dm(G('slab', () => new THREE.PlaneGeometry(18.8, 18.8, 24, 24).rotateX(-Math.PI / 2)), skateMat(), 15, 0.025, 15);
    s.receiveShadow = true;
  } else if (z === 'lake') {
    dm(G('lawnL', () => new THREE.PlaneGeometry(18.8, 18.8, 24, 24).rotateX(-Math.PI / 2)), lawnM, 15, 0.02, 15);
    dm(G('sand', () => new THREE.RingGeometry(0.01, 8.4, 28, 6).rotateX(-Math.PI / 2)), sandM, 15, 0.035, 15);
    dm(G('lakeBed', () => {
      // the bowl under the water (gen.ts lakeH): wade in up to the waist, cars bog down
      const b = new THREE.RingGeometry(0.01, LAKE_R + 0.2, 36, 8).rotateX(-Math.PI / 2);
      const a = b.attributes.position;
      for (let i = 0; i < a.count; i++) a.setY(i, lakeH(15 + a.getX(i), 15 + a.getZ(i)) + 0.03);
      b.computeVertexNormals();
      return b;
    }), lakeBedM, 15, 0, 15).receiveShadow = true;
    // the water stays level: keep it on the flat terrace (the bank ends 6.4 m from the middle)
    mesh(g, G('lake', () => new THREE.CircleGeometry(LAKE_R, 36).rotateX(-Math.PI / 2)), waterM, 15, 0.06, 15, false);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      const rx = 15 + Math.cos(a) * 6.8, rz = 15 + Math.sin(a) * 6.8;
      mesh(g, G('reed', () => new THREE.ConeGeometry(0.12, 1.1, 5)), lawnM, rx, 0.5 + terrainH(cx * CELL + rx, cz * CELL + rz) - cellBase(cx, cz), rz);
    }
  }
}
export { terrainH };

// ---------------- the streamed layer + triggers ----------------
export class KitLayer {
  readonly root = new THREE.Group();
  private cells = new Map<string, { g: THREE.Group; trig: Trig[] }>();
  private temp = new Map<string, { g: THREE.Group; trig: Trig[] }>();
  private lcx = 1e9; private lcz = 1e9;
  /** Things torn down by a car (banners, cones): key → seconds until they are back. */
  private down = new Map<THREE.Object3D, number>();
  /** Count of trigger hits per layout tag (races score torn banners). */
  hits = new Map<string, number>();

  /** A car hit a billboard: smashed (fast) or bounced off (too slow). */
  onBillboard?: (smashed: boolean, speed: number) => void;
  constructor(private fx: CityFx, private sfx: (n: 'thud' | 'whoosh' | 'pop' | 'kick') => void) {}

  stream(x: number, z: number): void {
    const cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL);
    if (cx0 === this.lcx && cz0 === this.lcz) return;
    this.lcx = cx0; this.lcz = cz0;
    const want = new Set<string>();
    const R = 3;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const cx = cx0 + i, cz = cz0 + j, k = cx + ',' + cz;
      want.add(k);
      if (this.cells.has(k)) continue;
      const g = new THREE.Group(), trig: Trig[] = [];
      const zg = new THREE.Group();
      zg.position.set(cx * CELL, cellBase(cx, cz), cz * CELL);
      zoneGround(cx, cz, zg);
      if (zg.children.length) g.add(zg);
      for (const p of zonePieces(cx, cz)) g.add(this.placed(p, trig));
      this.root.add(g);
      this.cells.set(k, { g, trig });
    }
    for (const [k, c] of this.cells) if (!want.has(k)) {
      this.root.remove(c.g); this.cells.delete(k);
      c.g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.userData.draped) m.geometry.dispose(); });
    }
  }
  /** Piece mesh standing on the terrain (a ramp on a dirt hill sits on the ground under its middle). */
  private placed(p: Piece, trig: Trig[]): THREE.Group {
    const n = trig.length;
    const m = pieceMesh(p, trig);
    m.position.y = baseOf(p);
    // on a bank (a skate wall at the edge of a sloping yard): a concrete foot down to the ground, never hanging in the air
    if (SKIRT.has(p.t)) {
      // the piece's own footprint (unrotated), its corners on the ground in the world
      const px = m.position.x, py = m.position.y, pz = m.position.z, r = m.rotation.y;
      m.position.set(0, 0, 0); m.rotation.y = 0;
      const bb = new THREE.Box3().setFromObject(m);
      m.position.set(px, py, pz); m.rotation.y = r;
      const c = Math.cos(r), sn = Math.sin(r);
      let lo = 0;
      for (const [u, w] of [[bb.min.x, bb.min.z], [bb.max.x, bb.min.z], [bb.min.x, bb.max.z], [bb.max.x, bb.max.z], [(bb.min.x + bb.max.x) / 2, (bb.min.z + bb.max.z) / 2]])
        lo = Math.min(lo, terrainH(px + u * c + w * sn, pz - u * sn + w * c) - py);
      if (lo < -0.04) {
        const foot = new THREE.Mesh(BG, M.concD);
        foot.scale.set(bb.max.x - bb.min.x - 0.04, -lo + 0.1, bb.max.z - bb.min.z - 0.04);
        foot.position.set((bb.min.x + bb.max.x) / 2, (lo - 0.1) / 2, (bb.min.z + bb.max.z) / 2);
        foot.castShadow = true; foot.receiveShadow = true;
        m.add(foot);
      }
    }
    for (let i = n; i < trig.length; i++) { trig[i].y1 += m.position.y; if (trig[i].y0 !== undefined) trig[i].y0! += m.position.y; }
    return m;
  }

  /** Spawn an editor layout (meshes + colliders + triggers) under a tag. */
  addLayout(tag: string, pieces: Piece[]): void {
    this.removeLayout(tag);
    const g = new THREE.Group(), trig: Trig[] = [];
    for (const p of pieces) g.add(this.placed(p, trig));
    this.root.add(g);
    this.temp.set(tag, { g, trig });
    kitAdd(pieces.flatMap(liftedParts), tag);
    this.hits.set(tag, 0);
  }
  removeLayout(tag: string): void {
    const l = this.temp.get(tag);
    if (!l) return;
    this.root.remove(l.g);
    this.temp.delete(tag);
    kitRemove(tag);
  }
  /** Reset torn banners/cones of a layout (race restart). */
  resetLayout(tag: string): void {
    for (const t of this.temp.get(tag)?.trig ?? []) { t.obj.visible = true; t.obj.scale.setScalar(1); this.down.delete(t.obj); }
    this.hits.set(tag, 0);
  }

  /** Car (or null) vs triggers; runs the respawn timers. */
  update(dt: number, v: Vehicle | null, time: number): void {
    for (const [o, t] of this.down) {
      const n = t - dt;
      if (n <= 0) { o.visible = true; o.scale.setScalar(0.01); this.down.delete(o); } else this.down.set(o, n);
    }
    const all = [...this.cells.values(), ...this.temp.values()];
    for (const c of all) for (const t of c.trig) {
      if (t.obj.visible && t.obj.scale.x < 1) t.obj.scale.setScalar(Math.min(1, t.obj.scale.x + dt * 2));
      if (t.kind === 'boost') t.obj.children.forEach((a, i) => { (a as THREE.Mesh).position.y = 0.07 + Math.max(0, Math.sin(time * 8 - i * 1.2)) * 0.06; });
    }
    if (!v) return;
    const sp = Math.hypot(v.vx, v.vz);
    if (sp < 3) return;
    for (const [tag, c] of [...[...this.cells.values()].map((q) => ['', q] as const), ...[...this.temp].map(([k, q]) => [k, q] as const)]) for (const t of c.trig) {
      if (!t.obj.visible || v.y > t.y1) continue;
      const dx = v.x - t.x, dz = v.z - t.z;
      const lx = dx * t.c - dz * t.s, lz = dx * t.s + dz * t.c;
      if (Math.abs(lx) > t.hw + 0.8 || Math.abs(lz) > t.hd + 1.2) continue;
      if (t.kind === 'billboard') {
        // only a car in the air whose body reaches the panel touches it
        if (v.y + 1.3 < (t.y0 ?? 0)) continue;
        const vn = v.vx * t.s + v.vz * t.c; // speed along the panel normal
        const fast = Math.hypot(v.vx, v.vz, v.vy) >= BB_SPEED;
        if (!fast) {
          // bounce off the steel: back the car out of the panel and kill its push into it
          if (vn * lz < 0) { v.vx -= 1.7 * vn * t.s; v.vz -= 1.7 * vn * t.c; }
          const out = (t.hd + 1.25) * Math.sign(lz || 1) - lz;
          v.x += t.s * out; v.z += t.c * out;
          if (time - t.down > 0.5) { t.down = time; this.sfx('thud'); this.onBillboard?.(false, Math.abs(vn)); }
          continue;
        }
        t.obj.visible = false;
        this.down.set(t.obj, 60);
        const wy = v.y + 1;
        this.fx.debris(v.x, wy, v.z, 40, 0xffd24a, 8 + sp * 0.3);
        this.fx.debris(v.x, wy + 1, v.z, 30, 0x2a2632, 6 + sp * 0.25);
        this.fx.spark(v.x, wy, v.z, 24);
        this.sfx('thud');
        this.onBillboard?.(true, sp);
        if (tag) this.hits.set(tag, (this.hits.get(tag) ?? 0) + 1);
        v.vx *= 0.9; v.vz *= 0.9;
        continue;
      }
      if (t.kind === 'boost') { v.nitro = Math.max(v.nitro, 1.4); if (time - t.down > 1) { this.sfx('whoosh'); t.down = time; } continue; }
      t.obj.visible = false;
      this.down.set(t.obj, t.kind === 'banner' ? 40 : 25);
      const wx = t.kind === 'banner' ? v.x : t.x, wz = t.kind === 'banner' ? v.z : t.z;
      this.fx.debris(wx, t.kind === 'banner' ? 3 : 0.5, wz, t.kind === 'banner' ? 26 : 10, t.color, 6 + sp * 0.3);
      this.sfx(t.kind === 'banner' ? 'thud' : 'kick');
      if (tag) this.hits.set(tag, (this.hits.get(tag) ?? 0) + 1);
      v.vx *= 0.96; v.vz *= 0.96;
    }
  }

  dispose(): void {
    for (const k of [...this.temp.keys()]) this.removeLayout(k);
    this.root.clear();
    this.cells.clear();
  }
}
