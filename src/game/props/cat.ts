/** Cute procedural cat (used in the room quest and later in the city). Faces +X. */
import * as THREE from 'three';
import { mat, sphere } from '@/engine/build';

export function makeCat(body: number, accent: number, eye: number): THREE.Group {
  const c = new THREE.Group();
  const B = mat(body, { roughness: 0.85 });
  const A = mat(accent, { roughness: 0.85 });
  const cap = (r: number, l: number, m: THREE.Material, x: number, y: number, z: number, rz = 0, rx = 0) => {
    const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m);
    o.position.set(x, y, z);
    o.rotation.set(rx, 0, rz);
    o.castShadow = true;
    c.add(o);
    return o;
  };
  cap(0.13, 0.28, B, 0, 0.22, 0, Math.PI / 2); // body
  cap(0.08, 0.1, A, 0.02, 0.27, 0, Math.PI / 2).scale.set(1, 1, 1.4); // back patch
  const head = sphere(0.13, B, { parent: c, x: 0.3, y: 0.34 }, 16);
  head.scale.set(1, 0.92, 1.05);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 6), B);
    ear.position.set(0.31, 0.46, s * 0.07);
    ear.rotation.x = s * 0.25;
    ear.castShadow = true;
    c.add(ear);
    sphere(0.025, mat(eye, { emissive: eye, emissiveIntensity: 0.6, roughness: 0.2 }), { parent: c, x: 0.42, y: 0.36, z: s * 0.05, shadow: false }, 8);
    for (const fx of [-0.15, 0.15]) cap(0.035, 0.1, B, fx, 0.08, s * 0.08);
  }
  sphere(0.02, mat(0xff9aa8), { parent: c, x: 0.43, y: 0.32, shadow: false }, 6); // nose
  const tail = cap(0.03, 0.3, A, -0.3, 0.36, 0, -0.7);
  tail.name = 'tail';
  return c;
}

/** Idle animation: tail sway + breathing. */
export function animateCat(cat: THREE.Object3D, t: number, seed = 0): void {
  const tail = cat.getObjectByName('tail');
  if (tail) tail.rotation.z = -0.7 + Math.sin(t * 2.2 + seed) * 0.35;
  cat.scale.y = 1 + Math.sin(t * 1.8 + seed) * 0.02;
}
