/** Procedural dragon mount. Faces -Z, rider seat at local (0, 1, 0). Call `flap(t, k)` each frame. */
import * as THREE from 'three';
import { mat, sphere } from '@/engine/build';

export interface Dragon { root: THREE.Group; flap(t: number, strength: number): void }

export function makeDragon(color = 0x3a7a6a, belly = 0xd9c08a, wing = 0x2a5a8a): Dragon {
  const root = new THREE.Group();
  const B = mat(color, { roughness: 0.45, metalness: 0.15 });
  const Y = mat(belly, { roughness: 0.6 });
  const W = mat(wing, { roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
  const horn = mat(0xe8e2d0, { roughness: 0.4 });
  const add = (m: THREE.Mesh, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    root.add(m);
    return m;
  };
  const cap = (r: number, l: number, m: THREE.Material) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 14), m);
  add(cap(0.55, 2.2, B), 0, 0.2, 0, Math.PI / 2).scale.set(1, 1, 0.9);
  add(cap(0.42, 1.8, Y), 0, -0.05, 0, Math.PI / 2).scale.set(0.9, 1, 0.7);
  add(cap(0.28, 1.2, B), 0, 0.75, -1.65, Math.PI / 2 - 0.7);
  const head = new THREE.Group();
  head.position.set(0, 1.25, -2.25);
  root.add(head);
  const skull = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.5, 6, 12), B);
  skull.rotation.x = Math.PI / 2;
  skull.castShadow = true;
  head.add(skull);
  const snout = sphere(0.22, B, { parent: head, z: -0.45, y: -0.05 }, 14);
  snout.scale.set(1, 0.7, 1.2);
  for (const s of [-1, 1]) {
    sphere(0.06, mat(0xffd24a, { emissive: 0xffaa22, emissiveIntensity: 2 }, false), { parent: head, x: s * 0.2, y: 0.12, z: -0.2, shadow: false }, 10);
    const h = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 8), horn);
    h.position.set(s * 0.15, 0.3, 0.2);
    h.rotation.x = 0.9;
    head.add(h);
  }
  // spikes along the back
  for (let i = 0; i < 7; i++) add(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 6), horn), 0, 0.78 - Math.abs(i - 2) * 0.04, -1 + i * 0.45, -0.3);
  // tail
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = root;
  let z = 1.4;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 0.2 : 0, i === 0 ? z : 0.55);
    const m = cap(0.32 - i * 0.045, 0.4, B);
    m.rotation.x = Math.PI / 2;
    m.position.z = 0.3;
    m.castShadow = true;
    seg.add(m);
    parent.add(seg);
    tail.push(seg);
    parent = seg;
    z = 0;
  }
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.5, 4), W);
  fin.rotation.x = Math.PI / 2;
  fin.position.z = 0.7;
  parent.add(fin);
  // wings: shoulder pivots with a membrane shape
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(3.4, 0.5);
  wingShape.lineTo(3.0, -0.4);
  wingShape.lineTo(2.2, -0.2);
  wingShape.lineTo(1.6, -1.1);
  wingShape.lineTo(0.9, -0.5);
  wingShape.lineTo(0, -1.3);
  const wingGeo = new THREE.ShapeGeometry(wingShape);
  wingGeo.rotateX(-Math.PI / 2);
  const wings = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * 0.45, 0.55, -0.5);
    const w = new THREE.Mesh(wingGeo, W);
    w.scale.x = s;
    w.castShadow = true;
    p.add(w);
    root.add(p);
    return { p, s };
  });
  // legs tucked
  for (const s of [-1, 1]) for (const zz of [-0.7, 0.8]) add(cap(0.12, 0.35, B), s * 0.4, -0.35, zz, 0.9);

  return {
    root,
    flap(t, k) {
      const a = Math.sin(t * (5 + k * 3)) * (0.35 + k * 0.45);
      for (const w of wings) w.p.rotation.z = w.s * (a + 0.1);
      tail.forEach((s, i) => (s.rotation.y = Math.sin(t * 2.5 - i * 0.6) * 0.12));
      head.rotation.x = Math.sin(t * 1.3) * 0.05;
    },
  };
}
