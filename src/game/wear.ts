/**
 * Rigid wearables for the cartoon head and neck: hats and accessories. Built in head-centre space
 * (units scaled by the head radius `r`) and parented to bones by Avatar.
 */
import * as THREE from 'three';
import type { AccKind, HatKind } from './outfits';

const M = (color: number, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...o });
function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Mesh {
  const e = new THREE.Mesh(g, m);
  e.position.set(x, y, z);
  e.castShadow = true;
  parent.add(e);
  return e;
}
const shade = (c: number, k: number): number => new THREE.Color(c).multiplyScalar(k).getHex();

/** Hat in head-centre space. */
export function buildHat(kind: HatKind, color: number, r: number): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'cap': {
      const m = M(color, { roughness: 0.7 });
      const dome = mesh(new THREE.SphereGeometry(r * 1.16, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), m, g, 0, r * 0.2, 0);
      dome.scale.y = 0.92;
      const brim = mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, r * 0.05, 28, 1, false, Math.PI * 0.5, Math.PI), m, g, 0, r * 0.24, -r * 0.82);
      brim.scale.z = 1.15;
      brim.rotation.x = -0.12;
      mesh(new THREE.CylinderGeometry(r * 1.17, r * 1.17, r * 0.12, 28, 1, true), M(shade(color, 0.75)), g, 0, r * 0.24, 0);
      mesh(new THREE.SphereGeometry(r * 0.09, 10, 8), m, g, 0, r * 1.25, 0);
      break;
    }
    case 'beanie': {
      const m = M(color, { roughness: 0.95 });
      const dome = mesh(new THREE.SphereGeometry(r * 1.17, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), m, g, 0, r * 0.2, 0.01 * r);
      dome.scale.y = 1.12;
      const cuff = mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.19, r * 0.3, 28, 1, true), m, g, 0, r * 0.14, 0.01 * r);
      cuff.material = M(shade(color, 0.82), { roughness: 0.95, side: THREE.DoubleSide });
      mesh(new THREE.SphereGeometry(r * 0.24, 14, 10), M(0xf4f0ea, { roughness: 1 }), g, 0, r * 1.53, r * 0.05);
      break;
    }
    case 'crown': {
      const m = M(color, { metalness: 0.9, roughness: 0.25 });
      mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.72, r * 0.32, 24, 1, true), M(color, { metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }), g, 0, r * 1.05, 0);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        mesh(new THREE.ConeGeometry(r * 0.12, r * 0.3, 6), m, g, Math.sin(a) * r * 0.78, r * 1.35, Math.cos(a) * r * 0.78);
        mesh(new THREE.SphereGeometry(r * 0.05, 8, 6), m, g, Math.sin(a) * r * 0.78, r * 1.52, Math.cos(a) * r * 0.78);
        const gem = mesh(new THREE.OctahedronGeometry(r * 0.07), M([0xe0284a, 0x2a7aff, 0x2ad47a][i % 3], { metalness: 0.3, roughness: 0.1, emissive: [0x60101a, 0x0a2060, 0x0a4a20][i % 3] }), g,
          Math.sin(a) * r * 0.79, r * 1.05, Math.cos(a) * r * 0.79);
        gem.rotation.y = a;
      }
      break;
    }
    case 'halo': {
      const h = mesh(new THREE.TorusGeometry(r * 0.72, r * 0.08, 10, 40), M(color, { emissive: color, emissiveIntensity: 2.2 }), g, 0, r * 1.5, 0);
      h.rotation.x = Math.PI / 2 - 0.15;
      break;
    }
    case 'horns': {
      const m = M(color, { roughness: 0.4 });
      for (const s of [-1, 1]) {
        const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * r * 0.5, r * 0.75, -r * 0.1), new THREE.Vector3(s * r * 0.95, r * 1.05, -r * 0.1), new THREE.Vector3(s * r * 0.8, r * 1.45, -r * 0.3));
        mesh(taperTube(curve, r * 0.16, 14, 10), m, g);
      }
      break;
    }
    case 'catEars':
      for (const s of [-1, 1]) {
        const e = mesh(new THREE.ConeGeometry(r * 0.3, r * 0.5, 4), M(color, { roughness: 0.9, flatShading: true }), g, s * r * 0.62, r * 1.02, r * 0.05);
        e.rotation.set(0, Math.PI / 4, -s * 0.35);
        e.scale.z = 0.5;
        const inner = mesh(new THREE.ConeGeometry(r * 0.17, r * 0.32, 3), M(0xf2a0b0, { roughness: 0.9 }), g, s * r * 0.6, r * 0.98, -r * 0.02);
        inner.rotation.set(0, 0, -s * 0.35);
        inner.scale.z = 0.4;
      }
      break;
    case 'dogEars':
      for (const s of [-1, 1]) {
        const e = mesh(new THREE.CapsuleGeometry(r * 0.17, r * 0.55, 6, 12), M(color, { roughness: 0.9 }), g, s * r * 1.12, r * 0.35, r * 0.05);
        e.rotation.z = s * 0.45;
        e.scale.z = 0.45;
      }
      break;
    case 'tophat': {
      const m = M(color, { roughness: 0.45 });
      mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, r * 0.06, 32), m, g, 0, r * 0.62, 0);
      mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.86, r * 1.05, 32), m, g, 0, r * 1.15, 0);
      mesh(new THREE.CylinderGeometry(r * 0.865, r * 0.865, r * 0.18, 32, 1, true), M(0x8a1a2a, { roughness: 0.6, side: THREE.DoubleSide }), g, 0, r * 0.76, 0);
      break;
    }
    case 'cowboy': {
      const m = M(color, { roughness: 0.85 });
      const brim = mesh(new THREE.CylinderGeometry(r * 1.75, r * 1.75, r * 0.05, 36), m, g, 0, r * 0.62, 0);
      brim.scale.z = 0.85;
      const crown = mesh(new THREE.SphereGeometry(r * 0.88, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), m, g, 0, r * 0.62, 0);
      crown.scale.set(1, 1.05, 1.1);
      const dent = mesh(new THREE.BoxGeometry(r * 0.25, r * 0.2, r * 1.2), M(shade(color, 0.8), { roughness: 0.85 }), g, 0, r * 1.5, 0);
      dent.castShadow = false;
      mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, r * 0.14, 28, 1, true), M(0x3a2216, { roughness: 0.7, side: THREE.DoubleSide }), g, 0, r * 0.72, 0);
      for (const s of [-1, 1]) { const curl = mesh(new THREE.TorusGeometry(r * 0.2, r * 0.03, 6, 12, Math.PI), m, g, s * r * 1.55, r * 0.74, 0); curl.rotation.set(Math.PI / 2, 0, s > 0 ? 0 : Math.PI); }
      break;
    }
    case 'wizard': {
      const m = M(color, { roughness: 0.9 });
      mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.45, r * 0.05, 32), m, g, 0, r * 0.62, 0);
      const tip = mesh(new THREE.ConeGeometry(r * 0.9, r * 2.0, 28, 4), m, g, 0, r * 1.6, r * 0.12);
      tip.rotation.x = 0.22;
      const star = M(0xffe58a, { emissive: 0xffd24a, emissiveIntensity: 1.6 });
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + 0.4, y = 0.85 + (i % 3) * 0.35;
        const k = (1 - (y - 0.6) / 2) * 0.92;
        mesh(new THREE.OctahedronGeometry(r * 0.08), star, g, Math.sin(a) * r * k, r * y, Math.cos(a) * r * k + r * 0.05);
      }
      break;
    }
    case 'party': {
      const c = mesh(new THREE.ConeGeometry(r * 0.45, r * 1.1, 24), M(color, { roughness: 0.5 }), g, r * 0.25, r * 1.35, 0);
      c.rotation.z = -0.25;
      for (let i = 0; i < 3; i++) {
        const band = mesh(new THREE.TorusGeometry(r * (0.37 - i * 0.11), r * 0.035, 6, 20), M([0xffd24a, 0x5be3a8, 0xff4fa3][i], { roughness: 0.5 }), g, r * (0.3 + i * 0.07), r * (1.05 + i * 0.27), 0);
        band.rotation.set(Math.PI / 2, 0.25, 0);
      }
      mesh(new THREE.SphereGeometry(r * 0.13, 10, 8), M(0xffffff, { roughness: 1 }), g, r * 0.48, r * 1.9, 0);
      break;
    }
    case 'none':
      break;
  }
  return g;
}

/** Accessory pieces: `head` in head-centre space, `neck` in neck-bone space. */
export function buildAcc(kind: AccKind, color: number, r: number): { head: THREE.Group; neck: THREE.Group } {
  const head = new THREE.Group(), neck = new THREE.Group();
  const ex = r * 0.37, ey = -r * 0.02, ez = -r * 1.0;
  switch (kind) {
    case 'glasses': {
      const m = M(color, { metalness: 0.5, roughness: 0.35 });
      for (const s of [-1, 1]) {
        mesh(new THREE.TorusGeometry(r * 0.27, r * 0.03, 8, 28), m, head, s * ex, ey, ez - r * 0.04);
        const arm = mesh(new THREE.CylinderGeometry(r * 0.025, r * 0.025, r * 0.95, 6), m, head, s * r * 0.93, ey + r * 0.06, -r * 0.5);
        arm.rotation.x = Math.PI / 2;
      }
      const br = mesh(new THREE.CylinderGeometry(r * 0.025, r * 0.025, r * 0.2, 6), m, head, 0, ey + r * 0.07, ez - r * 0.06);
      br.rotation.z = Math.PI / 2;
      break;
    }
    case 'shades': {
      const lens = M(0x0d0b14, { metalness: 0.6, roughness: 0.08, emissive: 0x1a0f2a });
      const frame = M(color, { metalness: 0.4, roughness: 0.3 });
      for (const s of [-1, 1]) {
        const l = mesh(new THREE.SphereGeometry(r * 0.3, 18, 10), lens, head, s * ex, ey + r * 0.02, ez - r * 0.02);
        l.scale.set(1.12, 0.8, 0.22);
        const arm = mesh(new THREE.CylinderGeometry(r * 0.03, r * 0.03, r * 0.95, 6), frame, head, s * r * 0.93, ey + r * 0.08, -r * 0.5);
        arm.rotation.x = Math.PI / 2;
      }
      const br = mesh(new THREE.BoxGeometry(r * 0.32, r * 0.06, r * 0.06), frame, head, 0, ey + r * 0.12, ez - r * 0.08);
      br.castShadow = false;
      break;
    }
    case 'headphones': {
      const m = M(color, { roughness: 0.45 });
      const band = mesh(new THREE.TorusGeometry(r * 1.17, r * 0.07, 8, 32, Math.PI), m, head, 0, -r * 0.05, r * 0.05);
      band.scale.y = 1.12;
      for (const s of [-1, 1]) {
        const cup = mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.3, r * 0.2, 20), m, head, s * r * 1.08, -r * 0.12, r * 0.05);
        cup.rotation.z = Math.PI / 2;
        const pad = mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, r * 0.21, 16), M(0xff4fa3, { emissive: 0xff4fa3, emissiveIntensity: 0.9 }), head, s * r * 1.1, -r * 0.12, r * 0.05);
        pad.rotation.z = Math.PI / 2;
      }
      break;
    }
    case 'scarf': {
      const m = M(color, { roughness: 1 });
      const ring = mesh(new THREE.TorusGeometry(0.085, 0.034, 10, 24), m, neck, 0, 0.01, 0.005);
      ring.rotation.x = Math.PI / 2 - 0.25;
      const tail = mesh(new THREE.BoxGeometry(0.07, 0.2, 0.028), m, neck, 0.045, -0.1, -0.1);
      tail.rotation.set(0.25, 0, -0.08);
      break;
    }
    case 'chain': {
      const m = M(color, { metalness: 0.95, roughness: 0.2 });
      const c = mesh(new THREE.TorusGeometry(0.1, 0.008, 6, 40), m, neck, 0, -0.06, -0.035);
      c.rotation.x = Math.PI / 2 - 0.85;
      mesh(new THREE.OctahedronGeometry(0.022), m, neck, 0, -0.14, -0.105);
      break;
    }
    case 'bowtie': {
      const m = M(color, { roughness: 0.5 });
      for (const s of [-1, 1]) {
        const w = mesh(new THREE.ConeGeometry(0.03, 0.06, 4), m, neck, s * 0.032, -0.04, -0.085);
        w.rotation.set(0, Math.PI / 4, s * Math.PI / 2);
      }
      mesh(new THREE.SphereGeometry(0.014, 8, 6), m, neck, 0, -0.04, -0.09);
      break;
    }
    case 'monocle': {
      const m = M(color, { metalness: 0.9, roughness: 0.25 });
      mesh(new THREE.TorusGeometry(r * 0.27, r * 0.035, 8, 28), m, head, ex, ey, ez - r * 0.05);
      const gl = mesh(new THREE.CircleGeometry(r * 0.26, 24), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, roughness: 0.05 }), head, ex, ey, ez - r * 0.06);
      gl.rotation.y = Math.PI;
      const ch = new THREE.QuadraticBezierCurve3(new THREE.Vector3(ex + r * 0.2, ey - r * 0.2, ez), new THREE.Vector3(ex + r * 0.5, ey - r * 0.9, ez + r * 0.2), new THREE.Vector3(r * 0.5, -r * 1.3, -r * 0.4));
      mesh(new THREE.TubeGeometry(ch, 16, r * 0.012, 4), m, head);
      break;
    }
    case 'mask': {
      const m = M(color, { roughness: 0.55 });
      const band = mesh(new THREE.CylinderGeometry(r * 1.03, r * 1.03, r * 0.42, 32, 1, true, Math.PI * 0.55, Math.PI * 0.9), M(color, { roughness: 0.55, side: THREE.DoubleSide }), head, 0, ey + r * 0.03, 0);
      band.rotation.y = Math.PI;
      for (const s of [-1, 1]) {
        const hole = mesh(new THREE.SphereGeometry(r * 0.17, 12, 8), M(0x0a0810, { roughness: 1 }), head, s * ex, ey + r * 0.02, -r * 1.0);
        hole.scale.set(1.2, 0.8, 0.25);
      }
      void m;
      break;
    }
    case 'none':
      break;
  }
  return { head, neck };
}

/** Tapered tube along a curve (horn shapes). */
function taperTube(curve: THREE.Curve<THREE.Vector3>, r0: number, n: number, m: number): THREE.BufferGeometry {
  const fr = curve.computeFrenetFrames(n, false);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = curve.getPointAt(u), r = r0 * (1 - u * 0.95);
    for (let k = 0; k < m; k++) {
      const a = (k / m) * Math.PI * 2;
      const v = fr.normals[i].clone().multiplyScalar(Math.cos(a) * r).addScaledVector(fr.binormals[i], Math.sin(a) * r);
      pos.push(p.x + v.x, p.y + v.y, p.z + v.z);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
    const a = i * m + k, b = i * m + ((k + 1) % m);
    idx.push(a, b, a + m, b, b + m, a + m);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
  });
}
