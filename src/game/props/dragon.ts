/**
 * Procedural dragon mount, ported from the classic game's final dragon: slate scales, tan belly,
 * horned head with glowing eyes, curved neck, tucked legs, an 11-segment tail that waves,
 * and bat wings (arm bones, three fingers, sagging membrane). Faces -Z.
 * `seat` is the rider position in root space. Call `flap(t, k)` each frame.
 */
import * as THREE from 'three';
import { mat } from '@/engine/build';

export interface Dragon { root: THREE.Group; seat: THREE.Vector3; flap(t: number, strength: number): void }

const V = THREE.Vector3;

export function makeDragon(scale = 0x27303f, belly = 0xa0744c, membrane = 0x8a2a3e): Dragon {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(1.25);
  root.add(body);
  const SC = mat(scale, { roughness: 0.55, metalness: 0.25 });
  const SC2 = mat(new THREE.Color(scale).multiplyScalar(0.65).getHex(), { roughness: 0.6, metalness: 0.3 });
  const BEL = mat(belly, { roughness: 0.75 });
  const HRN = mat(0xd9cdb4, { roughness: 0.5 });
  const MEM = new THREE.MeshStandardMaterial({ color: membrane, roughness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.94, emissive: new THREE.Color(membrane).multiplyScalar(0.35), emissiveIntensity: 1 });
  const EYE = new THREE.MeshBasicMaterial({ color: 0xffc13a, toneMapped: false });
  const MOUTH = new THREE.MeshBasicMaterial({ color: 0xff6a20, toneMapped: false });
  const SPH = new THREE.SphereGeometry(1, 16, 12);

  const sph = (r: number, sx: number, sy: number, sz: number, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = body) => {
    const o = new THREE.Mesh(SPH, m);
    o.scale.set(r * sx, r * sy, r * sz);
    o.position.set(x, y, z);
    o.castShadow = true;
    p.add(o);
    return o;
  };
  const cone = (r: number, h: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, p: THREE.Object3D = body) => {
    const o = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), m);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    p.add(o);
    return o;
  };
  const bone = (a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, m: THREE.Material, p: THREE.Object3D) => {
    const d = new V().subVectors(b, a);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), 8), m);
    o.position.copy(a).add(b).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new V(0, 1, 0), d.normalize());
    o.castShadow = true;
    p.add(o);
  };

  // torso: chest, back, belly
  sph(1, 0.82, 0.74, 1.5, SC, 0, 0, -0.9);
  sph(1, 0.74, 0.66, 1.7, SC, 0, -0.02, 0.9);
  sph(1, 0.6, 0.42, 1.9, BEL, 0, -0.34, 0);
  // dorsal spikes, only behind the rider
  for (let i = 0; i < 6; i++) cone(0.13 - 0.012 * i, 0.5 - 0.04 * i, SC2, 0, 0.62 - 0.05 * i, 0.9 + i * 0.55, -0.5);
  // neck curving forward and up
  for (const [y, z, r] of [[0.15, -2.0, 0.55], [0.22, -2.7, 0.47], [0.3, -3.35, 0.4], [0.36, -3.95, 0.35], [0.4, -4.5, 0.31]]) {
    sph(r, 1, 0.9, 1.25, SC, 0, y, z);
    sph(r * 0.82, 0.8, 0.55, 1.1, BEL, 0, y - r * 0.45, z);
  }
  // head
  const H = new THREE.Group();
  H.position.set(0, 0.36, -5.0);
  H.scale.setScalar(1.2);
  body.add(H);
  sph(0.42, 1, 0.78, 1.15, SC, 0, 0, 0, H);
  sph(0.3, 1, 0.62, 1.5, SC, 0, -0.03, -0.55, H);
  sph(0.12, 1.6, 0.6, 1, SC2, 0, 0.06, -0.98, H);
  sph(0.26, 1, 0.6, 1.6, SC, 0, 0.02, -0.62, H);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.16, -0.12);
  H.add(jaw);
  sph(0.22, 1, 0.3, 2, BEL, 0, -0.03, -0.42, jaw);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.5), MOUTH);
  glow.position.set(0, 0.04, -0.4);
  jaw.add(glow);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), EYE);
    e.position.set(s * 0.25, 0.12, -0.22);
    e.scale.set(1, 0.6, 1.3);
    H.add(e);
    cone(0.07, 0.6, HRN, s * 0.2, 0.25, 0.3, -1.4, 0, s * -0.25, H);
    cone(0.045, 0.38, HRN, s * 0.32, 0.16, 0.25, -1.3, 0, s * -0.7, H);
    cone(0.03, 0.12, HRN, s * 0.14, -0.14, -0.88, Math.PI, 0, 0, H);
    for (let k = 0; k < 3; k++) cone(0.04, 0.22, SC2, s * 0.36, -0.05 - k * 0.06, 0.15 + k * 0.12, -1.5, 0, s * -1.2, H);
  }
  cone(0.035, 0.1, HRN, 0, 0.12, -1.0, -0.4, 0, 0, H);
  // legs, tucked
  const legs = [[-0.55, -1.4, 1], [0.55, -1.4, 1], [-0.5, 1.4, 0], [0.5, 1.4, 0]].map(([x, z, front]) => {
    const g = new THREE.Group();
    g.position.set(x, -0.35, z);
    body.add(g);
    sph(0.24, 1, 1.5, 1, SC, 0, -0.2, 0, g);
    sph(0.16, 1, 1.4, 1, SC, 0, -0.55, front ? -0.1 : 0.18, g);
    for (let c = -1; c <= 1; c++) cone(0.04, 0.18, HRN, c * 0.07, -0.8, front ? -0.2 : 0.08, front ? -2.2 : 2.2, 0, 0, g);
    g.rotation.x = front ? -0.5 : 0.6;
    return g;
  });
  // tail: nested segments so it bends as a wave
  const tail: THREE.Group[] = [];
  let par: THREE.Object3D = body;
  for (let i = 0; i < 11; i++) {
    const g = new THREE.Group();
    g.position.set(0, i ? 0 : -0.08, i ? 0.5 : 2.8);
    par.add(g);
    const r = 0.4 * (1 - i / 12.5);
    sph(r, 1, 0.85, 1.7, SC, 0, 0, 0.28, g);
    if (i % 2 === 0 && i < 9) cone(r * 0.35, r * 1.1, SC2, 0, r * 0.8, 0.3, -0.6, 0, 0, g);
    tail.push(g);
    par = g;
  }
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 4), SC2);
  tip.rotation.x = Math.PI / 2;
  tip.scale.set(1, 1, 0.25);
  tip.position.set(0, 0, 0.85);
  par.add(tip);
  // wings: arm bones, three fingers and a sagging membrane fan from the wrist
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Group();
    w.position.set(s * 0.55, 0.42, -0.9);
    body.add(w);
    const o = new V(0, 0, 0), elb = new V(s * 1.4, 0.35, 0.2), wr = new V(s * 2.7, 0.55, -0.5);
    const tips = [new V(s * 6.0, 0.2, 0.4), new V(s * 5.2, 0.05, 1.7), new V(s * 3.9, -0.05, 2.6)], back = new V(s * 0.4, -0.05, 2.2);
    bone(o, elb, 0.16, 0.12, SC, w);
    bone(elb, wr, 0.12, 0.09, SC, w);
    for (const tp of tips) bone(wr, tp, 0.07, 0.025, SC2, w);
    cone(0.06, 0.3, HRN, wr.x + s * 0.05, wr.y + 0.12, wr.z - 0.15, -0.6, 0, 0, w);
    const pos: number[] = [];
    const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const sag = (a: THREE.Vector3, b: THREE.Vector3) => new V().addVectors(a, b).multiplyScalar(0.5).add(new V(0, -0.18, 0.25));
    const [t0, t1, t2] = tips;
    tri(wr, t0, sag(t0, t1)); tri(wr, sag(t0, t1), t1);
    tri(wr, t1, sag(t1, t2)); tri(wr, sag(t1, t2), t2);
    tri(wr, t2, sag(t2, back)); tri(wr, sag(t2, back), back);
    tri(wr, back, elb); tri(elb, back, o);
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gg.computeVertexNormals();
    const mm = new THREE.Mesh(gg, MEM);
    mm.castShadow = true;
    w.add(mm);
    return { w, s };
  });

  return {
    root,
    seat: new V(0, 0.74 * 1.25 + 0.2, -0.75),
    flap(t, k) {
      const a = Math.sin(t * (3 + k * 2.5)) * (0.35 + k * 0.4);
      for (const { w, s } of wings) w.rotation.z = -s * (a + 0.05);
      tail.forEach((g, i) => {
        g.rotation.y = Math.sin(t * 2.2 - i * 0.55) * 0.09 * (1 + i * 0.08);
        g.rotation.x = Math.sin(t * 1.6 - i * 0.4) * 0.04 + 0.012 * i;
      });
      H.rotation.y = Math.sin(t * 0.9) * 0.08;
      H.rotation.x = Math.sin(t * 1.3) * 0.05;
      jaw.rotation.x = 0.08 + Math.sin(t * 1.7) * 0.05;
      legs.forEach((l, i) => (l.rotation.z = Math.sin(t * 1.4 + i) * 0.06));
    },
  };
}
