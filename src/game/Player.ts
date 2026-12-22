/**
 * Local player: movement, jumping (double jump = flip), first/third-person camera.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import type { Engine } from '@/engine/Engine';
import type { Input } from '@/engine/Input';
import { Save } from '@/engine/Save';
import { Fists } from './fist';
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
  /** Other bodies in this world (remote players) that I can't walk through; set by Game. */
  bodies: (() => Iterable<THREE.Vector3>) | null = null;
  /** Climbing onto a ledge: from → to over 0.45 s. */
  private mantle: { t: number; len: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  /** Knocked back (punch, push): little control for a moment. */
  private stagger = 0;
  private punchCd = 0;
  /** first-person fists + punch camera (lean in, jolt on a hit) */
  readonly fists = new Fists();
  private punchLean = 0;
  private jolt = 0;
  private punchRight = true;

  constructor(private engine: Engine, private input: Input) {
    this.avatar = new Avatar(Save.get('outfit', 'default'), undefined, Save.get('look', ''));
    this.avatar.showName(false);
    engine.scene.add(this.avatar.root);
    engine.scene.add(this.fists.root);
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
    if (this.frozen || this.mount || this.mantle) return;
    if (this.onGround && this.tryMantle(1.75, true)) return;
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

  /** Throw a punch (empty hands). Returns false while on cooldown or busy. */
  punch(): boolean {
    if (this.frozen || this.mount || this.mantle || this.punchCd > 0 || this.gear) return false;
    this.punchCd = 0.4;
    this.punchRight = !this.punchRight;
    this.avatar.punch(this.punchRight);
    this.fists.jab(this.punchRight);
    this.punchLean = 1;
    // a small step into the punch
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    if (this.onGround) this.push(-s * 2.4, 0, -c * 2.4);
    Audio.sfx('whoosh');
    return true;
  }
  /** The punch landed: the fist stops for a beat and the view jolts (strength 0..1). */
  impact(k = 0.6): void {
    this.fists.hit();
    this.jolt = Math.max(this.jolt, k);
  }
  /** Knock the player back (velocity in m/s); a moment of lost control. */
  shove(vx: number, vz: number, up = 2.2): void {
    if (this.mount || this.frozen) return;
    this.mantle = null;
    this.push(vx, up, vz);
    this.stagger = 0.45;
    this.avatar.hurt();
  }

  /** Move direction this frame (unit, world XZ) or the facing when standing. */
  private moveDir(): [number, number] {
    const h = Math.hypot(this.vel.x, this.vel.y);
    const mv = this.input.move;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const ix = mv.x * c - mv.y * s, iz = -mv.x * s - mv.y * c, il = Math.hypot(ix, iz);
    if (il > 0.2) return [ix / il, iz / il];
    if (h > 0.3) return [this.vel.x / h, this.vel.y / h];
    return [-s, -c];
  }
  /**
   * Climb onto the surface in front if its top is between knee height and `reach` above the feet and
   * there is room to stand on it. Works from the ground (jump key) and in the air (running into an edge).
   */
  private tryMantle(reach: number, fromJump: boolean): boolean {
    const w = this.world;
    if (!w || w.customControl) return false;
    const col = w.collision;
    const [dx, dz] = this.moveDir();
    const p = this.pos;
    // something solid right in front at foot/waist height?
    const nx = p.x + dx * 0.32, nz = p.z + dz * 0.32;
    if (!col.blocked(nx, nz, p.y)) return false;
    for (const d of [0.55, 0.8]) {
      const fx = p.x + dx * d, fz = p.z + dz * d;
      const top = col.ground(fx, fz, p.y + reach - col.stepHeight);
      if (top < p.y + (fromJump ? 0.45 : 0.25) || top > p.y + reach) continue;
      if (col.blocked(fx, fz, top + 0.02)) continue;
      if (w.ceiling !== undefined && top > w.ceiling) continue;
      const len = 0.28 + (top - p.y) * 0.16;
      this.mantle = { t: 0, len, from: p.clone(), to: new THREE.Vector3(fx, top, fz) };
      this.vy = 0;
      this.vel.set(0, 0);
      this.flip = 0;
      Audio.sfx('jump');
      return true;
    }
    return false;
  }
  private stepMantle(dt: number): void {
    const m = this.mantle!;
    m.t += dt;
    const k = Math.min(1, m.t / m.len);
    // rise first, then move over the edge
    const ky = 1 - (1 - Math.min(1, k / 0.6)) ** 2;
    const kx = Math.max(0, (k - 0.35) / 0.65);
    const kxs = kx * kx * (3 - 2 * kx);
    this.pos.set(m.from.x + (m.to.x - m.from.x) * kxs, m.from.y + (m.to.y - m.from.y) * ky + Math.sin(k * Math.PI) * 0.08, m.from.z + (m.to.z - m.from.z) * kxs);
    this.avatar.state.climb = k;
    if (k >= 1) {
      this.mantle = null;
      this.avatar.state.climb = 0;
      this.onGround = true;
      this.jumps = 0;
      this.vy = 0;
      Audio.sfx('step');
    }
  }
  /** Push myself out of other players (soft, both sides do it). */
  private separate(): void {
    if (!this.bodies || this.mount || this.frozen) return; // frozen = hug, cutscene: stay where placed
    const col = this.world!.collision;
    for (const o of this.bodies()) {
      const dx = this.pos.x - o.x, dz = this.pos.z - o.z, dy = this.pos.y - o.y;
      if (Math.abs(dy) > 1.4) continue;
      const d = Math.hypot(dx, dz);
      const R = 0.72; // two big cartoon heads touch at ~0.7 m
      if (d >= R) continue;
      const ux = d > 1e-3 ? dx / d : Math.sin(this.yaw), uz = d > 1e-3 ? dz / d : Math.cos(this.yaw);
      const push = (R - d) * 0.6;
      const [x, z] = col.slide(this.pos.x, this.pos.z, this.pos.x + ux * push, this.pos.z + uz * push, this.pos.y);
      this.pos.x = x; this.pos.z = z;
    }
  }

  update(dt: number): void {
    const w = this.world;
    if (!w) return;
    this.punchCd -= dt;
    this.stagger = Math.max(0, this.stagger - dt);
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
    if (this.mantle) {
      this.stepMantle(dt);
      this.finishFrame(dt, 0);
      return;
    }
    // movement
    const mv = this.frozen ? { x: 0, y: 0 } : this.input.move;
    const speed = this.input.run ? RUN : WALK;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const tx = (mv.x * c - mv.y * s) * speed;
    const tz = (-mv.x * s - mv.y * c) * speed;
    const acc = (this.onGround ? 14 : 4) * (this.stagger > 0 ? 0.15 : 1);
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
    const wantX = this.vel.x, wantZ = this.vel.y;
    this.pos.x = nx;
    this.pos.z = nz;
    this.separate();
    // pressing into something: lean on it, or climb it when airborne next to a ledge
    const pushing = !this.frozen && Math.hypot(tx, tz) > 0.5 && Math.hypot(wantX, wantZ) < Math.hypot(tx, tz) * 0.35;
    if (pushing && !this.onGround && this.vy < 2.5 && this.tryMantle(1.2, false)) { this.finishFrame(dt, 0); return; }
    this.lean = THREE.MathUtils.clamp(this.lean + (pushing && this.onGround ? dt * 5 : -dt * 6), 0, 1);
    // vertical
    const g = col.ground(this.pos.x, this.pos.z, this.pos.y);
    if (this.onGround) {
      // walking down a slope or a step: stick to the ground instead of a string of tiny falls
      const snap = Math.max(0.12, Math.hypot(this.vel.x, this.vel.y) * dt * 1.6);
      if (g > this.pos.y || g >= this.pos.y - snap) this.pos.y = g;
      else { this.onGround = false; this.vy = 0; this.jumps = 1; }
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
      this.flipT += dt;
      // eased spin: slow take-off, fast middle, opens up before the landing
      const k = Math.min(1, this.flipT / 0.7);
      this.flip = Math.max(0.0001, (k < 1 ? k * k * (3 - 2 * k) : 1) * Math.PI * 2);
      if (k >= 1) this.flip = 0;
    } else this.flipT = 0;
    const hs = Math.hypot(this.vel.x, this.vel.y);
    this.finishFrame(dt, hs);
  }
  lean = 0;
  private flipT = 0;

  private finishFrame(dt: number, hs: number): void {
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
    a.state.air = !this.onGround && !this.mantle;
    a.state.flip = this.flip;
    a.state.lean = this.lean;
    a.update(dt);
    this.updateCamera(dt, hs);
    this.fists.update(dt, this.engine.camera, !this.thirdPerson && !this.mount && this.ecam < 0.1);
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
      // punch: lean in with the jab, a sharp jolt when it lands
      this.punchLean = Math.max(0, this.punchLean - dt * 3.2);
      this.jolt = Math.max(0, this.jolt - dt * 5);
      const lean = Math.sin(this.punchLean * Math.PI) * 0.06, j = this.jolt * this.jolt;
      cam.position.set(eye.x - Math.sin(this.yaw) * lean, eye.y + b - lean * 0.3, eye.z - Math.cos(this.yaw) * lean);
      cam.rotation.set(this.pitch - this.flip - lean * 0.25 + j * 0.05 * Math.sin(performance.now() * 0.09), this.yaw + j * 0.03 * Math.sin(performance.now() * 0.13), Math.sin(this.bob * 0.5) * 0.004 + (this.punchRight ? -1 : 1) * lean * 0.4);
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
