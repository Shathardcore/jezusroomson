/**
 * Small helpers to build procedural scenes quickly (the whole game is code-generated,
 * no model files). Geometries and materials are cached so repeated props stay cheap.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type MatOpts = THREE.MeshStandardMaterialParameters & { physical?: boolean };
const matCache = new Map<string, THREE.Material>();

/** Standard PBR material, cached by params when `cache` is true. */
export function mat(color: THREE.ColorRepresentation, o: MatOpts = {}, cache = true): THREE.MeshStandardMaterial {
  const key = cache && !o.map ? JSON.stringify([color, o]) : '';
  if (key && matCache.has(key)) return matCache.get(key) as THREE.MeshStandardMaterial;
  const { physical, ...rest } = o;
  const p = { color, roughness: 0.8, metalness: 0.05, ...rest };
  const m = physical ? new THREE.MeshPhysicalMaterial(p) : new THREE.MeshStandardMaterial(p);
  if (key) matCache.set(key, m);
  return m;
}
export function glow(color: THREE.ColorRepresentation, intensity = 1.5): THREE.MeshStandardMaterial {
  return mat(color, { emissive: color, emissiveIntensity: intensity }, false);
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = make()));
  return g as T;
}

export interface Place {
  x?: number; y?: number; z?: number;
  rx?: number; ry?: number; rz?: number;
  parent?: THREE.Object3D;
  shadow?: boolean;
}
function place<T extends THREE.Object3D>(o: T, p: Place): T {
  o.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
  o.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  if (p.shadow !== false) {
    o.castShadow = true;
    o.receiveShadow = true;
  }
  p.parent?.add(o);
  return o;
}

export function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], p: Place = {}, radius = 0): THREE.Mesh {
  const g = radius > 0
    ? geo(`rb${w},${h},${d},${radius}`, () => new RoundedBoxGeometry(w, h, d, 3, radius))
    : geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
  return place(new THREE.Mesh(g, m), p);
}
export function cyl(rt: number, rb: number, h: number, m: THREE.Material, p: Place = {}, seg = 24): THREE.Mesh {
  return place(new THREE.Mesh(geo(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), m), p);
}
export function sphere(r: number, m: THREE.Material, p: Place = {}, seg = 20): THREE.Mesh {
  return place(new THREE.Mesh(geo(`s${r},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75))), m), p);
}
export function plane(w: number, h: number, m: THREE.Material, p: Place = {}): THREE.Mesh {
  return place(new THREE.Mesh(geo(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h)), m), p);
}

/** Canvas texture helper. */
export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Deterministic PRNG so procedural textures look the same every load. */
export function rng(seed = 1): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function woodPlanks(base = '#7a5a48', planks = 8, seed = 3): THREE.CanvasTexture {
  const r = rng(seed);
  const t = canvasTex(512, 512, (c, w, h) => {
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const tint = 0.85 + r() * 0.3;
      c.fillStyle = shade(base, tint);
      c.fillRect(0, i * ph, w, ph);
      for (let k = 0; k < 40; k++) {
        c.strokeStyle = `rgba(40,22,12,${0.05 + r() * 0.08})`;
        c.lineWidth = 1 + r() * 2;
        const y = i * ph + r() * ph;
        c.beginPath();
        c.moveTo(0, y);
        c.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 8, w * 0.6, y + (r() - 0.5) * 8, w, y);
        c.stroke();
      }
      c.fillStyle = 'rgba(20,10,5,.55)';
      c.fillRect(0, i * ph, w, 2);
      const cut = r() * w;
      c.fillRect(cut, i * ph, 2, ph);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function noiseTex(base: string, amount = 0.08, seed = 7, size = 256): THREE.CanvasTexture {
  const r = rng(seed);
  const t = canvasTex(size, size, (c, w, h) => {
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h * 0.08; i++) {
      c.fillStyle = r() < 0.5 ? `rgba(0,0,0,${amount * r()})` : `rgba(255,255,255,${amount * r() * 0.6})`;
      c.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Text label on a plane (signs, tags). */
export function label(text: string, w: number, h: number, o: { bg?: string; fg?: string; font?: string } = {}): THREE.Mesh {
  const tex = canvasTex(256, Math.round((256 * h) / w), (c, cw, ch) => {
    c.fillStyle = o.bg ?? '#d9dde6';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = o.fg ?? '#2b3340';
    c.font = o.font ?? `bold ${Math.round(ch * 0.6)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, cw / 2, ch / 2);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
}

/** Dispose all geometries/materials/textures under an object that are NOT shared via the caches. */
export function disposeTree(root: THREE.Object3D): void {
  const cachedG = new Set(geoCache.values());
  const cachedM = new Set(matCache.values());
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !cachedG.has(m.geometry)) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mm of mats) {
      if (cachedM.has(mm)) continue;
      for (const v of Object.values(mm)) if (v instanceof THREE.Texture) v.dispose();
      mm.dispose();
    }
  });
}

/** Additive point sprites whose screen size is clamped and that fade out right at the camera,
 *  so a particle drifting through the eye never becomes a full-screen flash. */
export function softPoints(geo: THREE.BufferGeometry, o: { map: THREE.Texture; color: THREE.ColorRepresentation; size: number; opacity: number; maxPx?: number; near?: number }): THREE.Points {
  const m = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: o.map }, uColor: { value: new THREE.Color(o.color) }, uSize: { value: o.size }, uOp: { value: o.opacity }, uScale: { value: 500 }, uMax: { value: o.maxPx ?? 7 }, uNear: { value: o.near ?? 1.2 } },
    vertexShader: `uniform float uSize,uScale,uMax,uNear;varying float vA;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float d=-mv.z;
      gl_PointSize=min(uSize*uScale/max(d,.01),uMax);vA=smoothstep(uNear*.3,uNear,d);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform sampler2D uMap;uniform vec3 uColor;uniform float uOp;varying float vA;
      void main(){vec4 t=texture2D(uMap,gl_PointCoord);gl_FragColor=vec4(uColor*t.rgb,t.a*uOp*vA);}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(geo, m);
  p.onBeforeRender = (r) => { m.uniforms.uScale.value = r.domElement.height * 0.5; };
  return p;
}
