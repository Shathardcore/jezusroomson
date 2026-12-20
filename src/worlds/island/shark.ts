/** The megalodon for the island ending. Mouth-relative helpers for the swallow shot. */
import * as THREE from 'three';
import { mat } from '@/engine/build';

export const SHARK_SCALE = 3.6;
export const MOUTH_LOCAL = new THREE.Vector3(0, -1.5, 7.8);

export function makeShark() {
  const shark = new THREE.Group();
  shark.rotation.order = 'YXZ';
  const jaw = new THREE.Group();
  const grey = mat(0x5d6e82, { roughness: 0.55 }), white = mat(0xe9eff3, { roughness: 0.55 }), tooth = mat(0xfffbe8, { roughness: 0.3 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, p: THREE.Object3D = shark) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = true;
    p.add(o);
    return o;
  };
  const S = new THREE.SphereGeometry(1, 24, 16);
  add(S, grey, 0, 0, 0, 2.3, 2.2, 7.2);
  add(S, white, 0, -0.75, 0.4, 2.1, 1.5, 6.9);
  add(new THREE.ConeGeometry(1.7, 3.6, 18), grey, 0, 0.15, 8.2).rotation.x = Math.PI / 2;
  add(new THREE.ConeGeometry(1.5, 4, 4), grey, 0, 3.9, -0.8, 1, 1, 0.5).rotation.x = -0.4;
  add(new THREE.ConeGeometry(1.7, 5.5, 14), grey, 0, 0, -9).rotation.x = -Math.PI / 2;
  add(new THREE.BoxGeometry(0.4, 6, 2), grey, 0, 1.4, -12.4).rotation.x = 0.55;
  add(new THREE.BoxGeometry(0.35, 3.8, 1.6), grey, 0, -1.7, -12).rotation.x = -0.55;
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(4.2, 0.3, 2), grey, s * 3.7, -1.4, 3).rotation.z = s * 0.45;
    add(new THREE.SphereGeometry(0.28, 10, 8), mat(0x050505, { roughness: 0.1 }), s * 1.55, 0.7, 6.2);
  }
  add(new THREE.BoxGeometry(3.2, 0.35, 3.6), mat(0x7a1a22), 0, -1.45, 6.6);
  const T = new THREE.ConeGeometry(0.2, 0.75, 6);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) add(T, tooth, s * 1.5, -1.85, 4.6 + i * 0.55).rotation.z = Math.PI;
  jaw.position.set(0, -1.5, 5);
  shark.add(jaw);
  add(new THREE.BoxGeometry(3.4, 0.5, 5), white, 0, -0.2, 2.5, 1, 1, 1, jaw);
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) add(T, tooth, s * 1.5, 0.45, 0.6 + i * 0.55, 1, 1, 1, jaw);
  shark.scale.setScalar(SHARK_SCALE);
  shark.visible = false;
  return { shark, jaw };
}

/** Height of the leap along its path, u ∈ [0,1]. */
export function leapHeight(u: number): number {
  const P = [[0, -14], [0.28, 11], [0.6, 2.5], [1, -16]];
  for (let i = 0; i < 3; i++) {
    if (u <= P[i + 1][0]) {
      let k = (u - P[i][0]) / (P[i + 1][0] - P[i][0]);
      k = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, k)))) / 2;
      return P[i][1] + (P[i + 1][1] - P[i][1]) * k;
    }
  }
  return P[3][1];
}
