/**
 * First-person fists: in first person you see your own jab (wind-up, snap out, pull back), the camera
 * leans into it, and a hit stops the fist for a beat and jolts the view (Player.impact).
 */
import * as THREE from 'three';
import { box, mat } from '@/engine/build';

const SKIN = mat(0xf2c6a0, { roughness: 0.7 });
const SLEEVE = mat(0x3a2f4a, { roughness: 0.85 });
const CUFF = mat(0x2a2236, { roughness: 0.9 });
const CREASE = mat(0xc8957a, { roughness: 0.8 });

function arm(): THREE.Group {
  const g = new THREE.Group();
  box(0.12, 0.12, 0.42, SLEEVE, { parent: g, z: 0.28 }, 0.04);
  box(0.135, 0.13, 0.05, CUFF, { parent: g, z: 0.08 }, 0.015);
  box(0.075, 0.07, 0.08, SKIN, { parent: g, z: 0.04 }, 0.02); // wrist
  box(0.11, 0.085, 0.1, SKIN, { parent: g, z: -0.03 }, 0.022); // back of the hand
  // four curled fingers folded over the front, with creases between them
  for (let i = 0; i < 4; i++) {
    const x = -0.039 + i * 0.026;
    box(0.024, 0.03, 0.03, SKIN, { parent: g, x, y: 0.022, z: -0.085 }, 0.009); // knuckle row
    box(0.024, 0.045, 0.026, SKIN, { parent: g, x, y: -0.014, z: -0.092 }, 0.009); // folded finger
  }
  box(0.1, 0.004, 0.004, CREASE, { parent: g, y: 0.004, z: -0.106 });
  // thumb across the curled fingers
  box(0.065, 0.026, 0.03, SKIN, { parent: g, x: 0.0, y: -0.04, z: -0.096, rz: 0.15 }, 0.011);
  g.traverse((o) => { o.castShadow = false; });
  return g;
}

export class Fists {
  readonly root = new THREE.Group();
  private l = arm();
  private r = arm();
  private t = 0;
  private right = true;
  private hold = 0;
  constructor() {
    this.root.add(this.l, this.r);
    this.root.visible = false;
  }
  /** Start a jab with the right or left fist. */
  jab(right: boolean): void { this.t = 0.36; this.right = right; }
  /** The fist met something: it stays out for a beat. */
  hit(): void { this.hold = 0.07; }
  /** Place in front of the camera; hidden when not punching or in third person. */
  update(dt: number, cam: THREE.Camera, show: boolean): void {
    if (this.hold > 0) this.hold -= dt; else if (this.t > 0) this.t -= dt;
    this.root.visible = show && this.t > 0;
    if (!this.root.visible) return;
    const u = 0.36 - this.t;
    // 0..0.07 wind up, 0.07..0.17 snap out, then pull back
    const out = u < 0.07 ? -0.25 * (u / 0.07) : u < 0.17 ? -0.25 + 1.25 * ((u - 0.07) / 0.1) : 1 - (u - 0.17) / 0.19;
    const k = Math.max(-0.25, Math.min(1, out));
    this.root.position.copy(cam.position);
    this.root.quaternion.copy((cam as THREE.PerspectiveCamera).quaternion);
    const [a, b] = this.right ? [this.r, this.l] : [this.l, this.r];
    const s = this.right ? 1 : -1;
    a.position.set(s * (0.2 - 0.14 * Math.max(0, k)), -0.22 + 0.1 * Math.max(0, k), -0.42 - 0.3 * k);
    a.rotation.set(0.15 - 0.1 * k, s * 0.12 * (1 - Math.max(0, k)), s * 0.25 * Math.max(0, k));
    // the other hand stays up as a guard
    b.position.set(-s * 0.24, -0.26, -0.38);
    b.rotation.set(0.35, -s * 0.2, -s * 0.15);
  }
}
