/** Sleeping dog on its bed (pool finale). `setEyes(open)` for the wake-up shot. */
import * as THREE from 'three';
import { box, mat, sphere } from '@/engine/build';

export function makeDogBed() {
  const g = new THREE.Group();
  const P = { parent: g };
  box(3.75, 0.32, 2.55, mat(0x4a2c32), { ...P, y: 0.36 }, 0.05);
  box(3.85, 0.26, 2.62, mat(0x9b6b72, { roughness: 0.9 }), { ...P, y: 0.63 }, 0.08);
  box(3.4, 0.12, 2.15, mat(0xd5b6ad, { roughness: 0.95 }), { ...P, y: 0.82 }, 0.05);
  box(1.35, 0.32, 0.72, mat(0xe8d8c6, { roughness: 0.95 }), { ...P, y: 0.99, z: -0.68 }, 0.12);
  for (const [x, z] of [[-1.55, -0.95], [1.55, -0.95], [-1.55, 0.95], [1.55, 0.95]]) box(0.16, 0.52, 0.16, mat(0x3c2528), { ...P, x, y: 0.24, z });

  const dog = new THREE.Group();
  dog.position.set(0, 0.91, 0.03);
  g.add(dog);
  const fur = mat(0xb77a45, { roughness: 0.9 }), light = mat(0xe2bd86, { roughness: 0.9 }), dark = mat(0x54382b, { roughness: 0.9 });
  const part = (m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, parent: THREE.Object3D = dog) => {
    const s = sphere(1, m, { parent, x, y, z }, 18);
    s.scale.set(sx, sy, sz);
    return s;
  };
  const body = part(fur, 0, 0.18, -0.28, 0.76, 0.36, 1.0);
  part(light, 0, 0.03, -0.22, 0.62, 0.12, 0.72);
  const head = new THREE.Group();
  head.position.set(0, 0.42, 0.62);
  dog.add(head);
  part(fur, 0, 0, 0, 0.48, 0.44, 0.48, head);
  part(light, 0, -0.19, 0.38, 0.28, 0.19, 0.24, head);
  part(mat(0x21191a, { roughness: 0.3 }), 0, -0.12, 0.6, 0.09, 0.09, 0.07, head);
  for (const s of [-1, 1]) {
    const ear = part(dark, s * 0.4, 0.02, -0.15, 0.19, 0.34, 0.15, head);
    ear.rotation.z = -s * 0.35;
    part(fur, s * 0.42, 0.06, 0.36, 0.27, 0.13, 0.25);
    part(fur, s * 0.38, 0.02, -0.76, 0.22, 0.16, 0.28);
  }
  const closed = new THREE.Group(), open = new THREE.Group();
  head.add(closed, open);
  for (const s of [-1, 1]) {
    box(0.15, 0.035, 0.035, dark, { parent: closed, x: s * 0.18, y: 0.06, z: 0.455, shadow: false });
    sphere(0.09, mat(0xfff5e7, { roughness: 0.3 }), { parent: open, x: s * 0.18, y: 0.07, z: 0.455, shadow: false }, 12);
    sphere(0.045, mat(0x17151a, { roughness: 0.2 }), { parent: open, x: s * 0.18, y: 0.07, z: 0.53, shadow: false }, 10);
  }
  open.visible = false;
  const tail = part(fur, 0, 0.36, -1.12, 0.08, 0.08, 0.34);
  tail.rotation.x = 0.8;

  return {
    group: g,
    setEyes(o: boolean) { open.visible = o; closed.visible = !o; },
    /** Breathing + dreaming twitches. */
    animate(t: number, awake = false) {
      body.scale.y = 0.36 * (1 + 0.03 * Math.sin(t * 2.2));
      head.rotation.x = awake ? -0.06 : Math.sin(t * 2.2) * 0.02;
      head.rotation.z = Math.sin(t * 1.4) * 0.015 + (awake ? -0.05 : 0);
      tail.rotation.y = awake ? Math.sin(t * 14) * 0.5 : 0;
    },
  };
}
