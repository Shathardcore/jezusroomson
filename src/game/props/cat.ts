/**
 * Cute procedural cat (room quest, the pad, the epilogue). Chibi proportions: big round head,
 * big shiny eyes, pink ears and nose, white muzzle and paws, short legs, a tail that curls up
 * behind the back. Faces +X. `accent` = stripes/back patch, `eye` = iris colour.
 */
import * as THREE from 'three';
import { mat, sphere } from '@/engine/build';

export function makeCat(body: number, accent: number, eye: number): THREE.Group {
  const c = new THREE.Group();
  const B = mat(body, { roughness: 0.9 });
  const A = mat(accent, { roughness: 0.9 });
  const Wt = mat(0xf6f1ea, { roughness: 0.9 });
  const Pk = mat(0xff9fb0, { roughness: 0.7 });
  const Ek = mat(0x0e0b12, { roughness: 0.15 });
  const Ir = mat(eye, { emissive: eye, emissiveIntensity: 0.35, roughness: 0.2 });
  const Hl = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const S = (r: number, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, shadow = true) => {
    const o = sphere(r, m, { parent: c, x, y, z, shadow }, 18);
    o.scale.set(sx, sy, sz);
    return o;
  };
  // body, back patch, chest
  S(0.15, B, -0.02, 0.17, 0, 1.45, 1.0, 0.95);
  S(0.1, A, -0.06, 0.25, 0, 1.6, 0.55, 0.9);
  S(0.09, Wt, 0.1, 0.15, 0, 0.9, 1.1, 1.0);
  // legs with white paws
  for (const [x, z] of [[0.1, 0.07], [0.1, -0.07], [-0.13, 0.075], [-0.13, -0.075]]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.06, 4, 8), B);
    leg.position.set(x, 0.07, z);
    leg.castShadow = true;
    c.add(leg);
    S(0.04, Wt, x + 0.01, 0.03, z, 1.2, 0.7, 1.0);
  }
  // head
  const hx = 0.2, hy = 0.35;
  S(0.15, B, hx, hy, 0, 0.95, 0.88, 1.08);
  S(0.055, A, hx - 0.03, hy + 0.11, 0, 1.4, 0.45, 1.1, false); // forehead stripe
  S(0.06, Wt, hx + 0.11, hy - 0.05, 0.035, 0.7, 0.65, 0.8, false); // muzzle cheeks
  S(0.06, Wt, hx + 0.11, hy - 0.05, -0.035, 0.7, 0.65, 0.8, false);
  S(0.017, Pk, hx + 0.155, hy - 0.025, 0, 0.8, 0.7, 1.2, false); // nose
  for (const s of [-1, 1]) {
    // ears: outer + pink inner
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.1, 10), B);
    ear.position.set(hx - 0.01, hy + 0.13, s * 0.075);
    ear.rotation.x = s * 0.32;
    ear.castShadow = true;
    c.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.065, 8), Pk);
    inner.position.set(hx + 0.012, hy + 0.125, s * 0.073);
    inner.rotation.x = s * 0.32;
    c.add(inner);
    // big eyes: dark ball, coloured iris, two highlights
    S(0.042, Ek, hx + 0.11, hy + 0.025, s * 0.062, 0.55, 1.15, 1.0, false);
    S(0.03, Ir, hx + 0.126, hy + 0.02, s * 0.062, 0.4, 1.05, 0.9, false);
    S(0.012, Hl, hx + 0.138, hy + 0.045, s * 0.07, 1, 1, 1, false);
    S(0.006, Hl, hx + 0.14, hy + 0.005, s * 0.055, 1, 1, 1, false);
    // blush
    S(0.022, Pk, hx + 0.1, hy - 0.04, s * 0.095, 0.4, 0.6, 1.0, false);
  }
  // tail: curls up behind the back (pivot at the rump, sways sideways)
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(-0.22, 0.2, 0);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.1, 0.05, 0), new THREE.Vector3(-0.14, 0.17, 0), new THREE.Vector3(-0.1, 0.28, 0), new THREE.Vector3(-0.03, 0.31, 0)]);
  const tm = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.026, 8, false), B);
  tm.castShadow = true;
  tail.add(tm);
  const tip = sphere(0.03, A, { parent: tail, x: -0.03, y: 0.31 }, 10);
  tip.castShadow = true;
  c.add(tail);
  return c;
}

/** Idle animation: tail sway + breathing. */
export function animateCat(cat: THREE.Object3D, t: number, seed = 0): void {
  const tail = cat.getObjectByName('tail');
  if (tail) { tail.rotation.x = Math.sin(t * 2.2 + seed) * 0.4; tail.rotation.z = Math.sin(t * 1.1 + seed) * 0.08; }
  cat.scale.y = 1 + Math.sin(t * 1.8 + seed) * 0.02;
}
