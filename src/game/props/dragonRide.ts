/**
 * Shared dragon flight model + chase camera (flight world rings, Nether ghast chase).
 *
 * Feel: speed trades with height (dives build speed, climbs bleed it), the nose slowly levels out
 * when you let go, banking turns the dragon, and the wing effort follows what you ask of it
 * (hard beats on a climb or boost, a still glide in a dive). Wind and wing-beat sounds follow.
 * Controls are the classic ones: W dives, S climbs, A/D turn, Space/E boost, Shift brakes.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import type { Dragon } from './dragon';

interface RideInput {
  move: { x: number; y: number };
  consumeLook(): [number, number];
  run: boolean;
  invertFlight: boolean;
}
interface RidePlayer {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  avatar: { root: THREE.Object3D; update(dt: number): void };
}

export interface RideOpts {
  floor(x: number, z: number): number;
  ceil: number;
  center: THREE.Vector3;
  radius: number;
  /** Cruise speed. */
  cruise?: number;
}

const e = new THREE.Euler(0, 0, 0, 'YXZ');
const q = new THREE.Quaternion();
const tmp = new THREE.Vector3();
const UP1 = new THREE.Vector3(0, 1.1, 0);

export class DragonRide {
  pos = new THREE.Vector3();
  prev = new THREE.Vector3();
  fwd = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  roll = 0;
  spd = 18;
  boostT = 0;
  private cool = 0;
  private pitchV = 0;
  private turn = 0;
  private shake = 0;
  camPos = new THREE.Vector3();
  camLook = new THREE.Vector3();
  private camOff = new THREE.Vector3(0, 4, 13);
  private lookOff = new THREE.Vector3(0, 1.1, -7);

  constructor(private o: RideOpts) {}

  reset(x: number, y: number, z: number, yaw: number, pitch = 0.1, spd = 18) {
    this.pos.set(x, y, z);
    this.prev.copy(this.pos);
    this.yaw = yaw; this.pitch = pitch; this.roll = 0; this.spd = spd;
    this.boostT = 0; this.cool = 0; this.pitchV = 0; this.turn = 0;
    this.fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    this.camOff.set(Math.sin(yaw) * 13, 4, Math.cos(yaw) * 13);
    this.lookOff.copy(this.fwd).multiplyScalar(7).add(UP1);
  }

  /** Space/E: a burst of hard wing beats. Returns false while it recharges. */
  boost(strength = 1): boolean {
    if (this.cool > 0) return false;
    this.boostT = 0.75 * strength;
    this.cool = 0.9;
    this.spd = Math.max(this.spd, 25);
    this.shake = 0.35;
    return true;
  }

  /** Read the controls and move. Pass `steer = false` to coast (cutscenes). */
  step(dt: number, input: RideInput, steer = true) {
    const o = this.o;
    let st = 0, pin = 0, lookY = 0;
    if (steer) {
      const mv = input.move;
      const [mx, my] = input.consumeLook();
      st = THREE.MathUtils.clamp(-mv.x - mx * 0.01, -1.5, 1.5);
      pin = mv.y;
      lookY = my;
    }
    const inv = input.invertFlight ? -1 : 1;
    // pitch: rate eases in/out so the nose never snaps; mouse is direct
    this.pitchV += (-inv * pin * 1.15 - this.pitchV) * Math.min(1, dt * 6);
    this.pitch += this.pitchV * dt - inv * lookY * 0.0025;
    if (Math.abs(pin) < 0.05 && lookY === 0) this.pitch -= this.pitch * Math.min(1, dt * 0.45);
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.15, 1.15);
    this.roll += (st * 0.9 - this.roll) * Math.min(1, dt * 3.2);
    this.turn += (st - this.turn) * Math.min(1, dt * 4);
    this.yaw += (this.roll * 1.2 + st * 0.35) * dt;
    this.boostT = Math.max(0, this.boostT - dt);
    this.cool = Math.max(0, this.cool - dt);
    this.shake = Math.max(0, this.shake - dt);
    const sp = Math.sin(this.pitch);
    const cruise = o.cruise ?? 18;
    const target = cruise - sp * 11 + (this.boostT > 0 ? 12 : 0) + (steer && input.run ? -7 : 0);
    this.spd += (target - this.spd) * Math.min(1, dt * (target > this.spd ? 1.6 : 1.1));
    this.spd = Math.max(8, this.spd);
    const cp = Math.cos(this.pitch);
    this.fwd.set(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp);
    this.prev.copy(this.pos);
    this.pos.addScaledVector(this.fwd, this.spd * dt);
    const p = this.pos;
    const ground = o.floor(p.x, p.z);
    if (p.y < ground) { p.y = ground; if (this.pitch < 0.08) this.pitch += dt * 1.8; }
    if (p.y > o.ceil) { p.y = o.ceil; if (this.pitch > 0) this.pitch -= dt * 1.2; }
    tmp.subVectors(p, o.center).setY(0);
    const r = tmp.length();
    if (r > o.radius) {
      p.x = o.center.x + (tmp.x * o.radius) / r;
      p.z = o.center.z + (tmp.z * o.radius) / r;
      // nudge the heading back inside instead of grinding along the wall
      const inYaw = Math.atan2(tmp.x, tmp.z);
      let d = inYaw - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 1.2);
    }
  }

  /** How hard the wings should work right now (0 = glide). */
  effort(): number {
    const sp = Math.sin(this.pitch);
    return THREE.MathUtils.clamp(0.32 + sp * 1.7 + (this.boostT > 0 ? 1 : 0) + Math.max(0, 15 - this.spd) * 0.06, 0, 1);
  }

  /** Place the dragon and its rider; plays wind + wing-beat sound. */
  pose(dragon: Dragon, player: RidePlayer, dt: number, t: number) {
    dragon.root.position.copy(this.pos);
    dragon.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    dragon.steer(this.turn * 0.8, Math.sin(this.pitch) * 1.6);
    dragon.flap(t, this.effort());
    q.setFromEuler(e.set(this.pitch, this.yaw, this.roll));
    const seat = tmp.copy(dragon.seat).applyQuaternion(q).add(this.pos);
    player.pos.copy(seat);
    player.yaw = this.yaw;
    player.pitch = this.pitch;
    player.avatar.root.position.copy(seat);
    player.avatar.root.quaternion.copy(q);
    player.avatar.update(dt);
    Audio.hiss('wind', 0.01 + Math.max(0, this.spd - 12) * 0.0022, 380 + this.spd * 22, 0.7);
    Audio.hiss('wingbeat', dragon.beat * 0.07, 210, 0.8);
  }

  /**
   * Chase camera. The offset from the dragon is smoothed (not the world position), so the camera
   * swings around with turns but never falls behind at speed. `fix` may push it out of obstacles.
   */
  camera(cam: THREE.PerspectiveCamera, dt: number, fix?: (p: THREE.Vector3) => void) {
    const pull = Math.max(0, this.spd - 18) * 0.1;
    const want = tmp.set(this.turn * -1.3, 4 + pull * 0.2, 13 + pull).applyQuaternion(q.setFromEuler(e.set(this.pitch * 0.85, this.yaw, 0)));
    this.camOff.lerp(want, Math.min(1, dt * 3.5));
    this.camPos.copy(this.pos).add(this.camOff);
    fix?.(this.camPos);
    this.lookOff.lerp(tmp.copy(this.fwd).multiplyScalar(7).add(UP1), Math.min(1, dt * 6));
    this.camLook.copy(this.pos).add(this.lookOff);
    cam.position.copy(this.camPos);
    if (this.shake > 0) cam.position.addScaledVector(tmp.set(Math.random() - 0.5, Math.random() - 0.5, 0), this.shake * 0.25);
    cam.lookAt(this.camLook);
    cam.rotateZ(-this.roll * 0.28);
    cam.fov += (68 + (this.spd - 18) * 0.9 + (this.boostT > 0 ? 6 : 0) - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
  }

  /** Start the chase camera from wherever the camera is now (no jump after a cutscene). */
  syncCamera(cam: THREE.Camera) {
    this.camOff.subVectors(cam.position, this.pos);
    this.lookOff.copy(this.fwd).multiplyScalar(7).add(UP1);
  }

  stopSound() {
    Audio.hiss('wind', 0, 400);
    Audio.hiss('wingbeat', 0, 210);
  }
}
