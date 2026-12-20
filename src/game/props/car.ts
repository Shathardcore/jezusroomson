/** Procedural car (faces -Z) + arcade driving physics. Used by the player and traffic. */
import * as THREE from 'three';
import { box, mat } from '@/engine/build';

export interface CarMesh { root: THREE.Group; wheels: THREE.Mesh[]; front: THREE.Group[]; brake: THREE.MeshStandardMaterial }

export function makeCar(color: number, opts: { lights?: boolean } = {}): CarMesh {
  const root = new THREE.Group();
  const paint = mat(color, { roughness: 0.25, metalness: 0.55, physical: true, clearcoat: 1, clearcoatRoughness: 0.1 } as never, false);
  const P = { parent: root };
  box(1.8, 0.55, 4.1, paint, { ...P, y: 0.62 }, 0.18);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x223040, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.45 });
  box(1.5, 0.5, 2.0, glass, { ...P, y: 1.13, z: 0.25, shadow: false }, 0.06);
  box(1.56, 0.07, 1.8, paint, { ...P, y: 1.4, z: 0.25 }, 0.03);
  for (const s of [-1, 1]) for (const z of [-0.72, 1.22]) box(0.07, 0.5, 0.07, paint, { ...P, x: s * 0.74, y: 1.13, z });
  box(1.5, 0.35, 0.6, mat(0x2a2a30, { roughness: 0.9 }), { ...P, y: 0.95, z: 0.85 }, 0.08); // back seat
  box(1.84, 0.18, 0.2, mat(0x15181f, { roughness: 0.6 }), { ...P, y: 0.45, z: -2.05 }, 0.05);
  box(1.84, 0.18, 0.2, mat(0x15181f, { roughness: 0.6 }), { ...P, y: 0.45, z: 2.05 }, 0.05);
  const head = mat(0xfff2c0, { emissive: 0xffe8b0, emissiveIntensity: 3 }, false);
  const brake = mat(0xff2020, { emissive: 0xff1010, emissiveIntensity: 1 }, false);
  for (const s of [-1, 1]) {
    box(0.4, 0.14, 0.06, head, { ...P, x: s * 0.6, y: 0.72, z: -2.06, shadow: false }, 0.03);
    box(0.4, 0.12, 0.06, brake, { ...P, x: s * 0.6, y: 0.74, z: 2.06, shadow: false }, 0.03);
  }
  const wheelGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.28, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const tire = mat(0x15171b, { roughness: 0.95 });
  const rim = mat(0xb8bcc8, { metalness: 0.9, roughness: 0.3 });
  const wheels: THREE.Mesh[] = [];
  const front: THREE.Group[] = [];
  for (const [x, z] of [[-0.9, -1.3], [0.9, -1.3], [-0.9, 1.35], [0.9, 1.35]]) {
    const g = new THREE.Group();
    g.position.set(x, 0.37, z);
    root.add(g);
    const w = new THREE.Mesh(wheelGeo, tire);
    w.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10).rotateZ(Math.PI / 2), rim);
    w.add(hub);
    g.add(w);
    wheels.push(w);
    if (z < 0) front.push(g);
  }
  if (opts.lights) {
    const spot = new THREE.SpotLight(0xfff2d0, 60, 45, 0.5, 0.5, 1.6);
    spot.position.set(0, 0.8, -2.1);
    spot.target.position.set(0, 0, -14);
    root.add(spot, spot.target);
  }
  return { root, wheels, front, brake };
}

/** Arcade car physics on the XZ plane. Heading 0 = facing -Z. */
export class Vehicle {
  x = 0; z = 0; heading = 0;
  speed = 0; // forward m/s
  lat = 0; // sideways slip m/s
  steer = 0;
  nitro = 0;
  maxSpeed = 26;

  constructor(readonly mesh: CarMesh) {}

  /** throttle -1..1, steer -1..1 (positive = left), handbrake. Returns true on collision. */
  step(dt: number, throttle: number, steer: number, handbrake: boolean, blocked: (x: number, z: number) => boolean): boolean {
    this.steer += (steer * 0.6 - this.steer) * Math.min(1, dt * 6);
    const top = this.maxSpeed + (this.nitro > 0 ? 12 : 0);
    if (throttle > 0) this.speed += (this.speed < 0 ? 16 : 11 * (1 - Math.max(0, this.speed) / top)) * throttle * dt;
    else if (throttle < 0) this.speed += (this.speed > 0 ? -22 : -7) * -throttle * dt;
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 3 * dt);
    if (handbrake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 9 * dt);
    this.speed = THREE.MathUtils.clamp(this.speed, -8, top);
    this.nitro = Math.max(0, this.nitro - dt);
    const yawRate = (this.speed / 2.6) * Math.tan(this.steer) * (handbrake ? 1.5 : 1);
    this.heading += yawRate * dt;
    // drift: sideways velocity builds with yaw rate, decays with grip
    this.lat += -yawRate * this.speed * 0.08 * dt * (handbrake ? 3 : 1);
    this.lat *= Math.exp(-dt * (handbrake ? 1.2 : 6));
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const nx = this.x - s * this.speed * dt + c * this.lat * dt;
    const nz = this.z - c * this.speed * dt - s * this.lat * dt;
    // probe the car's front/back corners
    const hit = (px: number, pz: number) => {
      for (const [fx, fz] of [[-0.8, -2], [0.8, -2], [-0.8, 2], [0.8, 2]]) if (blocked(px + fx * c + fz * s, pz - fx * s + fz * c)) return true;
      return false;
    };
    let collided = false;
    if (!hit(nx, nz)) { this.x = nx; this.z = nz; }
    else {
      collided = Math.abs(this.speed) > 4;
      this.speed *= -0.3;
      this.lat = 0;
    }
    const m = this.mesh;
    m.root.position.set(this.x, 0, this.z);
    m.root.rotation.y = this.heading;
    m.root.rotation.z = THREE.MathUtils.clamp(-this.lat * 0.02 - yawRate * this.speed * 0.004, -0.08, 0.08);
    for (const w of m.wheels) w.rotation.x -= (this.speed * dt) / 0.37;
    for (const f of m.front) f.rotation.y = this.steer;
    m.brake.emissiveIntensity = throttle < 0 || handbrake ? 4 : 1;
    return collided;
  }
}
