/**
 * Local player: movement, jumping (double jump = flip), first/third-person camera.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import type { Engine } from '@/engine/Engine';
import type { Input } from '@/engine/Input';
import { Save } from '@/engine/Save';
import { Avatar } from './Avatar';
import type { World } from './types';

const WALK = 2.6;
const RUN = 4.8;
const GRAV = 13;
const EYE = 1.6;

export class Player {
  readonly pos = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  vy = 0;
  onGround = true;
  jumps = 0;
  flip = 0;
  private vel = new THREE.Vector2();
  /** outside push (hits, explosions): decays with friction, not with the stick */
  private ext = new THREE.Vector2();
  private stepT = 0;
  private bob = 0;
  thirdPerson = Save.get('tp', false);
  /** Freeze movement (mini-games, cutscenes). */
  frozen = false;
  fovTarget = Save.get('fov', 72);
  readonly avatar: Avatar;
  world: World | null = null;
  /** Vehicle/mount id sent to other players ('' = on foot). */
  mount = '';
  /** Gun in hand for other players ("<weapon>:<firing>"), '' = none. */
  gear = '';

  constructor(private engine: Engine, private input: Input) {
    this.avatar = new Avatar(Save.get('outfit', 'default'), undefined, Save.get('look', ''));
    this.avatar.showName(false);
    engine.scene.add(this.avatar.root);
    this.avatar.root.visible = this.thirdPerson;
  }

  setWorld(w: World): void {
    this.world = w;
    this.mount = '';
    this.gear = '';
    this.avatar.state.aim = null;
    this.pos.set(w.spawn.x, w.spawn.y ?? 0, w.spawn.z);
    // small random offset so players joining together don't spawn inside each other
    const ox = w.spawn.x + (Math.random() - 0.5) * 0.9, oz = w.spawn.z + (Math.random() - 0.5) * 0.9;
    if (!w.customControl && !w.collision.blocked(ox, oz, this.pos.y)) this.pos.set(ox, this.pos.y, oz);
    this.yaw = w.spawn.yaw;
    this.pitch = 0;
    this.vy = 0;
    this.onGround = true;
    this.vel.set(0, 0);
    this.ext.set(0, 0);
  }

  /** Knockback: horizontal push plus an upward kick (lifts you off the ground when big enough). */
  push(x: number, y: number, z: number): void {
    if (this.mount) return;
    this.ext.x += x;
    this.ext.y += z;
    if (y > 0.5) { this.vy = Math.max(this.vy, y); this.onGround = false; this.jumps = Math.max(this.jumps, 1); }
  }
  /** 0…1 blend of the "look at me" camera that plays an emote in first person. */
  private ecam = 0;
  private ecamOn = false;
  private ecamLook = 0;
  /** Swing the camera round to the front so a first-person player sees their own emote. */
  emoteCam(): void {
    if (this.thirdPerson || this.mount || this.frozen) return;
    this.ecamOn = true;
    this.ecamLook = 0;
  }
  toggleView(): void {
    this.thirdPerson = !this.thirdPerson;
    Save.set('tp', this.thirdPerson);
  }
  jump(): void {
    if (this.frozen || this.mount) return;
    if (this.onGround) {
      this.vy = 4.6;
      this.onGround = false;
      this.jumps = 1;
      Audio.sfx('jump');
    } else if (this.jumps < 2) {
      this.vy = 4.4;
      this.jumps = 2;
      this.flip = 0.0001;
      Audio.sfx('flip');
    }
  }

  update(dt: number): void {
    const w = this.world;
    if (!w) return;
    const [lx, ly] = this.input.consumeLook();
    if (this.ecamOn) { // the emote camera lets go on a deliberate look or step, or when the emote ends
      this.ecamLook += Math.abs(lx) + Math.abs(ly);
      const mv = this.input.move;
      if (this.ecamLook > 60 || Math.hypot(mv.x, mv.y) > 0.1 || this.avatar.emoteLeft <= 0.35 || this.mount || this.frozen || this.thirdPerson) this.ecamOn = false;
    }
    this.ecam = THREE.MathUtils.clamp(this.ecam + (this.ecamOn ? dt * 2.2 : -dt * 3), 0, 1);
    if (!this.frozen) {
      this.yaw -= lx * 0.0024;
      this.pitch = THREE.MathUtils.clamp(this.pitch - ly * 0.0024, -1.35, 1.35);
    }
    // movement
    const mv = this.frozen ? { x: 0, y: 0 } : this.input.move;
    const speed = this.input.run ? RUN : WALK;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const tx = (mv.x * c - mv.y * s) * speed;
    const tz = (-mv.x * s - mv.y * c) * speed;
    const acc = this.onGround ? 14 : 4;
    this.vel.x += (tx - this.vel.x) * Math.min(1, dt * acc);
    this.vel.y += (tz - this.vel.y) * Math.min(1, dt * acc);
    const col = w.collision;
    const ex = this.ext.x * dt, ez = this.ext.y * dt;
    const [nx, nz] = col.slide(this.pos.x, this.pos.z, this.pos.x + this.vel.x * dt + ex, this.pos.z + this.vel.y * dt + ez, this.pos.y);
    this.vel.x = (nx - this.pos.x - ex) / Math.max(dt, 1e-4);
    this.vel.y = (nz - this.pos.z - ez) / Math.max(dt, 1e-4);
    if (this.ext.lengthSq() > 1e-4) {
      if (nx === this.pos.x && Math.abs(ex) > 1e-5) this.ext.x *= -0.3;
      if (nz === this.pos.z && Math.abs(ez) > 1e-5) this.ext.y *= -0.3;
      this.ext.multiplyScalar(Math.exp(-dt * (this.onGround ? 7 : 1.2)));
    } else this.ext.set(0, 0);
    this.pos.x = nx;
    this.pos.z = nz;
    // vertical
    const g = col.ground(this.pos.x, this.pos.z, this.pos.y);
    if (this.onGround) {
      if (g > this.pos.y) this.pos.y = g;
      else if (g < this.pos.y - 0.01) { this.onGround = false; this.vy = 0; this.jumps = 1; }
    }
    if (!this.onGround) {
      this.vy -= GRAV * dt;
      this.pos.y += this.vy * dt;
      if (w.ceiling !== undefined && this.pos.y > w.ceiling) { this.pos.y = w.ceiling; this.vy = Math.min(this.vy, 0); }
      if (this.pos.y <= g && this.vy <= 0) {
        this.pos.y = g;
        this.vy = 0;
        this.onGround = true;
        this.jumps = 0;
        this.flip = 0;
        Audio.sfx('land');
      }
    }
    if (this.flip > 0) {
      this.flip += dt * ((Math.PI * 2) / 0.62);
      if (this.flip >= Math.PI * 2) this.flip = 0;
    }
    const hs = Math.hypot(this.vel.x, this.vel.y);
    if (hs > 0.5 && this.onGround) {
      this.stepT -= dt * (hs / WALK);
      if (this.stepT <= 0) { this.stepT = 0.42; Audio.sfx('step'); }
      this.bob += dt * hs * 3.2;
    } else this.stepT = 0.1;

    // avatar
    const a = this.avatar;
    a.root.visible = this.thirdPerson || this.ecam > 0.15;
    a.root.position.copy(this.pos);
    a.root.rotation.y = this.yaw;
    a.state.speed = hs / WALK;
    a.state.air = !this.onGround;
    a.state.flip = this.flip;
    a.update(dt);
    this.updateCamera(dt, hs);
  }

  private updateCamera(dt: number, hs: number): void {
    const cam = this.engine.camera;
    const eye = new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z);
    const fov = this.fovTarget + (this.input.run && hs > 3 ? 6 : 0);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 6);
    cam.updateProjectionMatrix();
    if (this.thirdPerson) {
      const back = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
      // shorten the boom so the camera stays inside the world bounds
      let dist = 2.6;
      const col = this.world!.collision;
      for (let d = 0.4; d <= 2.6; d += 0.2) {
        const p = eye.clone().addScaledVector(back, d);
        if (col.blocked(p.x, p.z, 10) || (this.world!.ceiling !== undefined && p.y > this.world!.ceiling + 1.7)) { dist = Math.max(0.4, d - 0.25); break; }
      }
      cam.position.copy(eye).addScaledVector(back, dist).add(new THREE.Vector3(0, 0.25, 0));
      cam.rotation.set(this.pitch, this.yaw, 0);
    } else {
      const b = Math.sin(this.bob) * 0.035 * Math.min(1, hs / WALK);
      cam.position.set(eye.x, eye.y + b, eye.z);
      cam.rotation.set(this.pitch - this.flip, this.yaw, Math.sin(this.bob * 0.5) * 0.004);
      if (this.ecam > 0) this.blendEmoteCam(eye);
    }
  }

  private static q = new THREE.Quaternion();
  private static m = new THREE.Matrix4();
  /** Camera in front of the player, a little to the side, looking back at the face. */
  private blendEmoteCam(eye: THREE.Vector3): void {
    const cam = this.engine.camera;
    const k = this.ecam * this.ecam * (3 - 2 * this.ecam);
    const a = this.yaw + 0.45; // in front of the character, a little to its side
    let dist = 2.5;
    const col = this.world!.collision;
    for (let d = 0.6; d <= 2.5; d += 0.2) {
      if (col.blocked(this.pos.x - Math.sin(a) * d, this.pos.z - Math.cos(a) * d, 10)) { dist = Math.max(0.8, d - 0.3); break; }
    }
    const to = new THREE.Vector3(this.pos.x - Math.sin(a) * dist, this.pos.y + 1.45, this.pos.z - Math.cos(a) * dist);
    const at = new THREE.Vector3(this.pos.x, this.pos.y + 1.15, this.pos.z);
    const q = Player.q.setFromRotationMatrix(Player.m.lookAt(to, at, cam.up));
    cam.position.lerpVectors(eye, to, k);
    cam.quaternion.slerp(q, k);
  }

  /** Look direction (unit) for aiming and interaction. */
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    const pc = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * pc, Math.sin(this.pitch), -Math.cos(this.yaw) * pc);
  }
  eye(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + EYE, this.pos.z);
  }
}
