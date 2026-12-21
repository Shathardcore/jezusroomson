/**
 * City facades, ported from the classic game (round 10): five styles drawn on 256×384 canvases
 * (top two thirds = two storeys × two bays, bottom third = ground-floor shops) plus an emissive map
 * for lit windows and signs. The material maps them in building space so storeys stay 3.5 m tall.
 *   0 brick + white frames + striped awnings · 1 blue glass office · 2 beige stone + shop sign
 *   3 mint pastel with balconies + scalloped awnings · 4 dark tower with a neon shop front
 */
import * as THREE from 'three';
import { rng } from '@/engine/build';

export const STYLES = 5;
const ROOF = [0x6a6a70, 0x4a5866, 0x7a7468, 0x8a8a86, 0x3a3c44];

function facade(style: number): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const c = document.createElement('canvas'), e = document.createElement('canvas');
  c.width = e.width = 256; c.height = e.height = 384;
  const x = c.getContext('2d')!, ex = e.getContext('2d')!;
  ex.fillStyle = '#000'; ex.fillRect(0, 0, 256, 384);
  const R = rng(101 + style * 17);
  const glass = (gx: number, gy: number, w: number, h: number, lit: boolean, warm: boolean) => {
    const g = x.createLinearGradient(gx, gy, gx + w, gy + h);
    g.addColorStop(0, '#5e7a9a'); g.addColorStop(0.5, '#2c3c56'); g.addColorStop(1, '#1a2436');
    x.fillStyle = g; x.fillRect(gx, gy, w, h);
    x.fillStyle = 'rgba(255,255,255,.18)';
    x.beginPath(); x.moveTo(gx, gy + h * 0.55); x.lineTo(gx + w * 0.45, gy); x.lineTo(gx + w * 0.62, gy); x.lineTo(gx, gy + h * 0.85); x.fill();
    if (lit) {
      x.fillStyle = warm ? 'rgba(255,214,140,.55)' : 'rgba(200,230,255,.45)'; x.fillRect(gx, gy, w, h);
      ex.fillStyle = warm ? '#ffd28a' : '#cfe8ff'; ex.fillRect(gx + 2, gy + 2, w - 4, h - 4);
    }
  };
  if (style === 0) {
    x.fillStyle = '#9a5442'; x.fillRect(0, 0, 256, 384);
    for (let r = 0; r < 48; r++) { x.fillStyle = 'rgba(60,25,18,.5)'; x.fillRect(0, r * 8, 256, 1.5); for (let k = 0; k < 9; k++) x.fillRect(((r % 2) * 16 + k * 32) % 256, r * 8, 1.5, 8); }
    for (let f = 0; f < 2; f++) for (let b = 0; b < 2; b++) {
      const gx = b * 128 + 34, gy = f * 128 + 22;
      x.fillStyle = '#efe6da'; x.fillRect(gx - 6, gy - 6, 72, 92);
      glass(gx, gy, 60, 80, R() < 0.38, true);
      x.fillStyle = '#efe6da'; x.fillRect(gx + 28, gy, 4, 80); x.fillRect(gx, gy + 36, 60, 4);
      x.fillStyle = '#d8cbb8'; x.fillRect(gx - 10, gy + 84, 80, 8);
    }
    x.fillStyle = '#3a2a24'; x.fillRect(0, 256, 256, 128);
    for (let b = 0; b < 2; b++) {
      glass(b * 128 + 10, 286, 108, 84, R() < 0.7, true);
      const aw = ['#c0392b', '#2e7d5b', '#2a5ab0'][(R() * 3) | 0];
      for (let s = 0; s < 9; s++) { x.fillStyle = s % 2 ? '#f4efe6' : aw; x.fillRect(b * 128 + 6 + s * 13, 262, 13, 20); }
    }
  } else if (style === 1) {
    const g = x.createLinearGradient(0, 0, 0, 384); g.addColorStop(0, '#355575'); g.addColorStop(1, '#1f3248');
    x.fillStyle = g; x.fillRect(0, 0, 256, 384);
    for (let f = 0; f < 2; f++) { for (let p = 0; p < 8; p++) glass(p * 32 + 2, f * 128 + 14, 28, 110, R() < 0.3, R() < 0.5); x.fillStyle = '#9aa8b8'; x.fillRect(0, f * 128, 256, 12); }
    x.fillStyle = '#2a3440'; x.fillRect(0, 256, 256, 128);
    for (let p = 0; p < 4; p++) glass(p * 64 + 4, 272, 56, 108, R() < 0.75, true);
    x.fillStyle = '#c8d2dc'; x.fillRect(0, 256, 256, 10);
  } else if (style === 2) {
    x.fillStyle = '#c2b6a0'; x.fillRect(0, 0, 256, 384);
    for (let n = 0; n < 900; n++) { x.fillStyle = `rgba(0,0,0,${R() * 0.06})`; x.fillRect(R() * 256, R() * 384, 2, 2); }
    for (let f = 0; f < 2; f++) {
      x.fillStyle = '#a89c86'; x.fillRect(0, f * 128 + 104, 256, 10);
      for (let b = 0; b < 2; b++) { glass(b * 128 + 12, f * 128 + 34, 104, 58, R() < 0.35, true); x.fillStyle = '#e6dccb'; x.fillRect(b * 128 + 62, f * 128 + 34, 4, 58); }
    }
    x.fillStyle = '#5a5852'; x.fillRect(0, 256, 256, 128);
    const sc = ['#e0a030', '#d0402a', '#3a9ad0', '#6ac04a'][(R() * 4) | 0];
    x.fillStyle = sc; x.fillRect(8, 262, 240, 22); ex.fillStyle = sc; ex.fillRect(8, 262, 240, 22);
    glass(12, 292, 150, 84, R() < 0.7, true);
    x.fillStyle = '#2a2826'; x.fillRect(176, 292, 64, 88); x.fillStyle = '#d9b24a'; x.fillRect(228, 334, 5, 8);
  } else if (style === 3) {
    x.fillStyle = '#9fd2c0'; x.fillRect(0, 0, 256, 384);
    for (let f = 0; f < 2; f++) for (let b = 0; b < 2; b++) {
      const gx = b * 128 + 30, gy = f * 128 + 18;
      x.fillStyle = '#f6f2ea'; x.fillRect(gx - 5, gy - 5, 78, 84);
      glass(gx, gy, 68, 74, R() < 0.4, true);
      x.fillStyle = 'rgba(240,240,235,.95)'; x.fillRect(gx - 12, gy + 62, 92, 5);
      for (let q = 0; q < 10; q++) x.fillRect(gx - 10 + q * 9.5, gy + 52, 2.5, 12);
      x.fillRect(gx - 12, gy + 50, 92, 3);
    }
    x.fillStyle = '#f4ecd8'; x.fillRect(0, 256, 256, 128);
    for (let b = 0; b < 2; b++) {
      glass(b * 128 + 14, 292, 100, 84, R() < 0.75, true);
      for (let s = 0; s < 8; s++) {
        x.fillStyle = s % 2 ? '#ffffff' : '#e07a8a';
        x.beginPath(); x.moveTo(b * 128 + 8 + s * 14, 262); x.lineTo(b * 128 + 22 + s * 14, 262); x.lineTo(b * 128 + 22 + s * 14, 282); x.arc(b * 128 + 15 + s * 14, 282, 7, 0, Math.PI); x.fill();
      }
    }
  } else {
    x.fillStyle = '#2c3038'; x.fillRect(0, 0, 256, 384);
    for (let f = 0; f < 2; f++) for (let p = 0; p < 4; p++) { glass(p * 64 + 14, f * 128 + 16, 36, 96, R() < 0.35, R() < 0.6); x.fillStyle = '#5c6474'; x.fillRect(p * 64 + 4, f * 128, 4, 128); }
    x.fillStyle = '#1a1c22'; x.fillRect(0, 256, 256, 128);
    const nc = ['#ff3ad0', '#3affe0', '#ffd23a'][(R() * 3) | 0];
    x.strokeStyle = nc; x.lineWidth = 5; x.strokeRect(20, 266, 216, 18);
    ex.strokeStyle = nc; ex.lineWidth = 7; ex.strokeRect(20, 266, 216, 18);
    glass(20, 296, 216, 80, R() < 0.8, false);
  }
  const t = new THREE.CanvasTexture(c), te = new THREE.CanvasTexture(e);
  for (const q of [t, te]) { q.colorSpace = THREE.SRGBColorSpace; q.anisotropy = 8; q.wrapS = THREE.RepeatWrapping; }
  return [t, te];
}

/** One material per style; `night` drives the window glow. */
export function facadeMaterial(style: number): THREE.MeshStandardMaterial {
  const [map, em] = facade(style);
  const m = new THREE.MeshStandardMaterial({
    map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0.32,
    roughness: style === 1 ? 0.55 : style === 4 ? 0.62 : 0.86, metalness: style === 1 ? 0.12 : style === 4 ? 0.08 : 0.02, envMapIntensity: 0.3,
  });
  const roofC = new THREE.Color(ROOF[style]);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.roofC = { value: roofC };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vB;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 ip = instanceMatrix[3].xyz;
        vec3 lp = position * sc;
        float wy = lp.y + sc.y * .5;
        float wx = abs(normal.x) > .5 ? lp.z * sign(normal.x) + sc.z * .5 : -lp.x * sign(normal.z) + sc.x * .5;
        // whole bays across every face and whole storeys up every wall, so no window is cut at a corner or the roof
        float fw = abs(normal.x) > .5 ? sc.z : sc.x;
        float bw = fw / max(1., floor(fw / 6. + .5));
        wx += floor(fract(ip.x * .137 + ip.z * .071) * 2.) * bw * .5;
        float up = max(0., sc.y - 3.5);
        float sh = up > 0. ? up / max(1., floor(up / 3.5 + .5)) : 3.5;
        vB = vec3(wx / bw, wy < 3.5 ? wy / 3.5 : 1. + (wy - 3.5) / sh, normal.y);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vB; uniform vec3 roofC;')
      .replace('#include <map_fragment>', `
        float roof = step(.5, vB.z);
        vec2 bu = vB.y < 1. ? vec2(fract(vB.x), clamp(vB.y, 0., 1.) / 3.) : vec2(fract(vB.x), 1. / 3. + fract((vB.y - 1.) * .5) * 2. / 3.);
        diffuseColor.rgb *= mix(texture2D(map, bu).rgb, roofC, roof);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= texture2D(emissiveMap, bu).rgb * (1. - roof);');
  };
  return m;
}
