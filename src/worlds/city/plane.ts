/**
 * The little stunt plane on the roof airfield (a helipad with a catapult on a building next to the
 * plaza; the lift at the door takes you up). Flight controls are the dragon's (W dives, S climbs,
 * A/D bank, mouse steers, Shift = boost, Space = air brake). Land on any flat street or roof gently;
 * hit a wall and it explodes: you bail out into a glide. Two seats: a friend can take the back one.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import { box, cyl, mat } from '@/engine/build';
import type { Interactable, WorldContext } from '@/game/types';
import { t } from '@/i18n';
import type { CityFx } from './fx';
import { bld, groundH, cityGround, cityHitY, clearRoof, type Bld } from './gen';
import type { WebSwing } from './web';

export const PLANE_SEATS = [new THREE.Vector3(0, 0.55, 0.15), new THREE.Vector3(0, 0.6, 1.15)];
const COLOR = 0xc8352e;

export interface PlaneMesh { root: THREE.Group; prop: THREE.Group }
export function buildPlane(color = COLOR): PlaneMesh {
  const root = new THREE.Group();
  const paint = mat(color, { roughness: 0.35, metalness: 0.3 });
  const cream = mat(0xf0e6cc, { roughness: 0.5 });
  const dark = mat(0x1c1c22, { roughness: 0.6, metalness: 0.4 });
  const P = { parent: root };
  box(1.0, 0.95, 4.6, paint, { ...P, y: 0.55, z: 0.3 }, 0.32);
  box(0.6, 0.6, 1.6, paint, { ...P, y: 0.7, z: 3.1 }, 0.22);
  cyl(0.5, 0.45, 0.4, dark, { ...P, y: 0.55, z: -2.0, rx: Math.PI / 2 }, 14);
  box(7.6, 0.12, 1.25, cream, { ...P, y: 0.55, z: -0.4 }, 0.05);
  for (const s of [-1, 1]) box(0.9, 0.13, 1.27, paint, { ...P, x: s * 3.4, y: 0.55, z: -0.4 }, 0.05);
  box(2.6, 0.1, 0.8, cream, { ...P, y: 0.9, z: 3.6 }, 0.04);
  box(0.1, 1.0, 0.85, paint, { ...P, y: 1.35, z: 3.65 }, 0.04);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x223040, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.4 });
  box(0.84, 0.4, 0.9, glass, { ...P, y: 1.2, z: -0.4, shadow: false }, 0.12);
  for (const z of [0.15, 1.15]) box(0.7, 0.12, 0.6, dark, { ...P, y: 0.75, z });
  // landing gear
  for (const s of [-1, 1]) {
    box(0.06, 0.5, 0.06, dark, { ...P, x: s * 0.6, y: 0.0, z: -0.9 });
    cyl(0.2, 0.2, 0.14, dark, { ...P, x: s * 0.6, y: -0.25, z: -0.9, rz: Math.PI / 2 }, 12);
  }
  cyl(0.1, 0.1, 0.08, dark, { ...P, y: 0.08, z: 3.5, rz: Math.PI / 2 }, 10);
  const prop = new THREE.Group();
  prop.position.set(0, 0.55, -2.25);
  root.add(prop);
  for (const r of [0, Math.PI / 2]) box(0.12, 1.9, 0.05, dark, { parent: prop, rz: r });
  cyl(0.14, 0.2, 0.3, cream, { parent: prop, rx: Math.PI / 2 }, 10);
  // plane origin = wheels on the ground: lift the body
  root.children.forEach((c) => { c.position.y += 0.46; });
  return { root, prop };
}

/** Where the airfield should be (south-west of the plaza, out of the busy centre). */
const AIR_AT: [number, number] = [-45, -80];
let airB: Bld | null = null;
/** Roof the airfield sits on: a mid-height wide building near AIR_AT (deterministic). */
export function airfield(): { b: Bld; pad: THREE.Vector3; door: THREE.Vector3; doorN: THREE.Vector3 } {
  let best: Bld | null = airB, bs = Infinity;
  if (!best) for (let cx = -5; cx <= 1; cx++) for (let cz = -6; cz <= 0; cz++) {
    const b = bld(cx, cz);
    if (!b || b.h < 14 || b.h > 30 || b.w < 13 || b.d < 13) continue;
    const d = Math.hypot(b.x0 + b.w / 2 - AIR_AT[0], b.z0 + b.d / 2 - AIR_AT[1]);
    if (d < bs) { bs = d; best = b; }
  }
  airB = best;
  const b0 = best ?? { x0: 36, z0: 36, w: 14, d: 14, h: 20, c: 0, y: 0 };
  // b.h here = the roof's height above 0 (the house stands on its block's terrace)
  const b: Bld = { ...b0, h: b0.y + b0.h };
  const pad = new THREE.Vector3(b.x0 + b.w / 2, b.h, b.z0 + b.d / 2);
  // the lift door on the face closest to a road
  const cx = b.x0 + b.w / 2, cz = b.z0 + b.d / 2;
  const ox = Math.floor(b.x0 / 30) * 30, oz = Math.floor(b.z0 / 30) * 30;
  const faces: [number, number, number, number, number][] = [[b.x0, cz, -1, 0, b.x0 - ox], [b.x0 + b.w, cz, 1, 0, ox + 30 - b.x0 - b.w], [cx, b.z0, 0, -1, b.z0 - oz], [cx, b.z0 + b.d, 0, 1, oz + 30 - b.z0 - b.d]];
  faces.sort((a, c) => a[4] - c[4]);
  const f = faces[0];
  const dx = f[0] + f[2] * 0.6, dz = f[1] + f[3] * 0.6;
  return { b, pad, door: new THREE.Vector3(dx, groundH(dx + f[2] * 0.6, dz + f[3] * 0.6), dz), doorN: new THREE.Vector3(f[2], 0, f[3]) };
}

{ const a = airfield().b; clearRoof(Math.floor(a.x0 / 30), Math.floor(a.z0 / 30)); }

export class PlaneCtl {
  readonly mesh: PlaneMesh;
  readonly pos = new THREE.Vector3();
  yaw = 0; pitch = 0; roll = 0; spd = 0;
  onGround = true;
  active = false;
  private pilotless = false;
  private respawnT = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  readonly field = airfield();
  readonly interactables: Interactable[];
  private remote = new Map<string, PlaneMesh>();
  /** races hook */
  onMove: ((prev: THREE.Vector3, cur: THREE.Vector3) => void) | null = null;
  /** races: hold on the pad during the countdown */
  hold = false;
  /** W launched the catapult: ignore it as 'dive' until it is released, or new pilots nose straight into the street */
  private latch = false;
  /** races: the start prompt takes E on the pad */
  blockExit: () => boolean = () => false;
  private web: WebSwing | null = null;
  private offs: (() => void)[] = [];

  constructor(private ctx: WorldContext, private root: THREE.Object3D, private fx: CityFx) {
    this.mesh = buildPlane();
    root.add(this.mesh.root);
    this.park();
    // helipad: painted H, edge lights, catapult rail
    const F = this.field;
    const padM = mat(0x2a2c33, { roughness: 0.8 });
    box(10, 0.06, 10, padM, { parent: root, x: F.pad.x, y: F.b.h + 0.03, z: F.pad.z, shadow: false });
    const hM = new THREE.MeshBasicMaterial({ color: 0xf0e6cc, toneMapped: false });
    for (const [w, d, x] of [[0.5, 4, -1.2], [0.5, 4, 1.2], [2.4, 0.5, 0]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), hM);
      m.rotation.x = -Math.PI / 2;
      m.position.set(F.pad.x + x, F.b.h + 0.07, F.pad.z);
      root.add(m);
    }
    const lM = new THREE.MeshBasicMaterial({ color: 0x7affd0, toneMapped: false });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), lM);
      m.position.set(F.pad.x + Math.cos(a) * 4.8, F.b.h + 0.1, F.pad.z + Math.sin(a) * 4.8);
      root.add(m);
    }
    // the lift door
    const door = new THREE.Group();
    door.position.copy(F.door);
    door.rotation.y = Math.atan2(F.doorN.x, F.doorN.z);
    root.add(door);
    box(1.6, 2.4, 0.12, mat(0x8a929c, { metalness: 0.8, roughness: 0.3 }), { parent: door, y: 1.2, z: -0.5 });
    box(1.9, 0.3, 0.14, new THREE.MeshBasicMaterial({ color: 0x7affd0, toneMapped: false }), { parent: door, y: 2.6, z: -0.48 });
    this.interactables = [
      { id: 'lift', radius: 2.2, noAim: true, at: F.door.clone().setY(F.door.y + 1.2), label: 'ap.up', enabled: () => !this.active && ctx.player.pos.y < F.door.y + 1, use: () => this.lift(true) },
      { id: 'liftDown', radius: 2.5, noAim: true, at: new THREE.Vector3(F.pad.x + 4, F.b.h + 1, F.pad.z + 4), label: 'ap.down', enabled: () => !this.active && Math.abs(ctx.player.pos.y - F.b.h) < 1 && Math.hypot(ctx.player.pos.x - F.pad.x - 4, ctx.player.pos.z - F.pad.z - 4) < 2.5, use: () => this.lift(false) },
      { id: 'plane', radius: 3.4, noAim: true, at: this.pos, label: () => (this.active ? t('ap.exit') : t('ap.board')), enabled: () => this.active ? this.onGround && this.spd < 3 && !this.blockExit() : this.respawnT <= 0 && !this.pilotless && Math.abs(ctx.player.pos.y - this.pos.y) < 2.5, use: () => (this.active ? this.exit() : this.board()) },
    ];
    const unQuit = ctx.input.on('action', (a) => { if (a === 'use' && this.active && !(this.onGround && this.spd < 3)) this.bail(); });
    this.offs.push(unQuit);
  }
  bindWeb(w: WebSwing): void { this.web = w; }

  private lift(up: boolean): void {
    const F = this.field;
    this.ctx.sfx('door');
    this.ctx.hud.fade(true);
    setTimeout(() => {
      const p = this.ctx.player;
      if (up) p.pos.set(F.pad.x + 4, F.b.h, F.pad.z + 4); else p.pos.copy(F.door).addScaledVector(F.doorN, 1.2);
      p.vy = 0; p.onGround = true;
      this.ctx.hud.fade(false);
    }, 450);
  }
  park(): void {
    const F = this.field;
    this.pos.set(F.pad.x, F.b.h, F.pad.z);
    this.yaw = this.clearYaw(); // nose to the most open air for the catapult
    this.pitch = this.roll = this.spd = 0;
    this.onGround = true;
    this.pilotless = false;
    this.mesh.root.visible = true;
    this.place(0);
  }
  /** Heading from the pad with the longest free climb-out (towers around the field differ per layout). */
  private clearYaw(): number {
    const F = this.field;
    let best = Math.atan2(-F.doorN.x, -F.doorN.z), bd = -1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, fx = -Math.sin(a), fz = -Math.cos(a);
      let d = 6;
      // the catapult climbs ~0.3 m per metre
      for (; d < 160; d += 3) if (cityHitY(F.pad.x + fx * d, F.pad.z + fz * d, 3, F.b.h + 1 + d * 0.3)) break;
      if (d > bd + 0.5) { bd = d; best = a; }
    }
    return best;
  }
  get onPad(): boolean {
    return this.onGround && Math.hypot(this.pos.x - this.field.pad.x, this.pos.z - this.field.pad.z) < 5 && Math.abs(this.pos.y - this.field.b.h) < 0.5;
  }

  board(): void {
    this.active = true;
    const p = this.ctx.player;
    p.mount = this.mount;
    p.avatar.sit(true);
    this.camPos.copy(this.ctx.engine.camera.position);
    this.ctx.sfx('door');
    this.ctx.hud.toast(t('ap.hint'), false, 6500);
  }
  get mount(): string { return `v:plane:${COLOR.toString(16)}:${this.roll.toFixed(1)}`; }
  private leaveSeat(): void {
    this.active = false;
    const p = this.ctx.player;
    p.mount = '';
    p.avatar.sit(false);
    p.avatar.root.quaternion.identity();
    p.pitch = 0;
    Audio.hum('prop', 0, 60);
    this.ctx.engine.camera.fov = p.fovTarget;
    this.ctx.engine.camera.updateProjectionMatrix();
  }
  exit(): void {
    const p = this.ctx.player;
    this.leaveSeat();
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let x = this.pos.x + c * 2.2, z = this.pos.z - s * 2.2;
    if (cityHitY(x, z, 0.3, this.pos.y)) { x = this.pos.x - c * 2.2; z = this.pos.z + s * 2.2; }
    p.pos.set(x, cityGround(x, z, this.pos.y + 0.5), z);
    p.yaw = this.yaw;
    this.ctx.sfx('door');
  }
  /** Jump out in flight: glide down; the plane flies on and crashes. */
  bail(): void {
    const v = this.fwd().multiplyScalar(this.spd * 0.5);
    v.y += 5;
    this.leaveSeat();
    this.pilotless = true;
    this.web?.launch(this.seatWorld(0, new THREE.Vector3()).add(new THREE.Vector3(0, 1.5, 0)), v);
    this.ctx.sfx('whoosh');
  }
  private crash(): void {
    this.fx.boom(this.pos.x, this.pos.z);
    this.fx.debris(this.pos.x, this.pos.y + 1, this.pos.z, 12, COLOR, 9);
    this.ctx.sfx('boom');
    this.mesh.root.visible = false;
    this.respawnT = 4;
    if (this.active) {
      const v = this.fwd().multiplyScalar(this.spd * -0.15);
      v.y += 8;
      this.leaveSeat();
      this.web?.launch(this.pos.clone().add(new THREE.Vector3(0, 2.5, 0)), v);
      this.ctx.hud.toast(t('ap.crash'));
    }
    this.pilotless = false;
    this.spd = 0;
  }

  fwd(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }
  private quat = new THREE.Quaternion();
  private eul = new THREE.Euler(0, 0, 0, 'YXZ');
  seatWorld(i: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(PLANE_SEATS[i] ?? PLANE_SEATS[1]).applyQuaternion(this.quat).add(this.pos);
  }
  private place(dt: number): void {
    this.quat.setFromEuler(this.eul.set(this.pitch, this.yaw, this.roll));
    this.mesh.root.position.copy(this.pos);
    this.mesh.root.quaternion.copy(this.quat);
    this.mesh.prop.rotation.z += dt * (this.spd > 1 || this.active ? 40 : 0);
  }

  /** Fly / taxi. Returns nothing; drives player + camera while active. */
  update(dt: number, time: number): void {
    void time;
    if (this.respawnT > 0) {
      this.respawnT -= dt;
      if (this.respawnT <= 0) this.park();
      return;
    }
    const inp = this.ctx.input;
    const prev = this.pos.clone();
    if (this.active || this.pilotless) {
      const mv = this.active ? inp.move : { x: 0, y: 0 };
      const [mx, my] = this.active ? inp.consumeLook() : [0, 0];
      const boost = this.active && inp.run, brake = this.active && inp.held('Space');
      if (this.hold) { this.spd = 0; }
      else if (this.onGround) {
        // taxi; the pad catapult throws you into the air
        if (this.onPad && this.spd < 2 && mv.y > 0.5) {
          this.spd = 29; this.pitch = 0.34; this.onGround = false; this.latch = true;
          this.ctx.sfx('whoosh');
          this.fx.puff(this.pos.x, this.pos.y + 0.3, this.pos.z, 0.1, 1.3);
        } else {
          this.spd += (mv.y > 0 ? 9 : mv.y < 0 || brake ? -14 : -3) * dt;
          this.spd = THREE.MathUtils.clamp(this.spd, 0, 34);
          this.yaw += (-mv.x - mx * 0.01) * dt * Math.min(1, this.spd / 6) * 0.9;
          this.roll += (0 - this.roll) * Math.min(1, dt * 6);
          this.pitch += (0 - this.pitch) * Math.min(1, dt * 6);
          if (this.spd > 18 && mv.y > 0.5) { this.onGround = false; this.pitch = 0.12; this.latch = true; }
        }
      } else {
        const st = THREE.MathUtils.clamp(-mv.x - mx * 0.01, -1.5, 1.5);
        if (this.latch && mv.y < 0.2) this.latch = false;
        const my2 = this.latch ? 0 : mv.y;
        const inv = inp.invertFlight ? -1 : 1;
        this.pitch = THREE.MathUtils.clamp(this.pitch - inv * (my2 * 1.15 * dt + my * 0.0025), -1.25, 1.15);
        this.roll += (st * 0.95 - this.roll) * Math.min(1, dt * 3.5);
        this.yaw += (this.roll * 1.3 + st * 0.3) * dt;
        const target = this.pilotless ? 22 : boost ? 46 : brake ? 18 : 31;
        this.spd += (target - this.spd) * Math.min(1, dt * 0.7) - Math.sin(this.pitch) * 9 * dt;
        if (this.spd < 15) this.pitch -= dt * (15 - this.spd) * 0.12; // stall: the nose drops
        if (this.pilotless) this.pitch -= dt * 0.25;
      }
      const f = this.fwd();
      this.pos.addScaledVector(f, this.spd * dt);
      const g = cityGround(this.pos.x, this.pos.z, prev.y + 0.3);
      if (this.onGround) {
        // rolled off a roof edge?
        if (this.pos.y > g + 0.3) { this.onGround = false; if (this.pitch > -0.1) this.pitch = -0.1; }
        else this.pos.y = g;
      }
      const hitWall = cityHitY(this.pos.x, this.pos.z, 0.9, this.pos.y + 0.2) || cityHitY(this.pos.x - Math.cos(this.yaw) * 3.4, this.pos.z + Math.sin(this.yaw) * 3.4, 0.2, this.pos.y + 0.5) || cityHitY(this.pos.x + Math.cos(this.yaw) * 3.4, this.pos.z - Math.sin(this.yaw) * 3.4, 0.2, this.pos.y + 0.5);
      if (hitWall && (this.spd > 8 || !this.onGround)) { this.crash(); return; }
      if (hitWall) { this.pos.copy(prev); this.spd = 0; }
      if (!this.onGround && this.pos.y < g) {
        const vy = f.y * this.spd;
        if (vy > -6.5 && Math.abs(this.roll) < 0.5 && this.spd < 36 && !this.pilotless) {
          this.pos.y = g; this.onGround = true; this.pitch = 0; this.ctx.sfx('land');
        } else { this.crash(); return; }
      }
      if (this.pos.y > 160) { this.pos.y = 160; if (this.pitch > 0) this.pitch -= dt * 1.2; }
      this.place(dt);
      this.onMove?.(prev, this.pos);
    } else {
      // parked far away? quietly return it to the pad
      if (!this.onPad && this.ctx.player.pos.distanceTo(this.pos) > 220) this.park();
      this.place(dt);
    }
    if (this.active) this.drivePlayer(dt);
    this.syncRemotes();
  }

  private drivePlayer(dt: number): void {
    const p = this.ctx.player;
    const seat = this.seatWorld(0, new THREE.Vector3());
    p.pos.copy(seat);
    p.yaw = this.yaw;
    p.pitch = this.pitch;
    p.mount = this.mount;
    p.avatar.root.position.copy(seat);
    p.avatar.root.quaternion.copy(this.quat);
    p.avatar.root.visible = true;
    p.avatar.update(dt);
    const cam = this.ctx.engine.camera;
    const back = new THREE.Vector3(0, 3.2, 11).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch * 0.5, this.yaw, 0, 'YXZ')));
    this.camPos.lerp(back.add(this.pos), Math.min(1, dt * 4));
    this.camPos.y = Math.max(this.camPos.y, cityGround(this.camPos.x, this.camPos.z, this.camPos.y) + 1.2);
    this.camLook.lerp(this.fwd().multiplyScalar(6).add(this.pos), Math.min(1, dt * 6));
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.rotateZ(-this.roll * 0.25);
    cam.fov += (p.fovTarget + Math.max(0, this.spd - 25) * 0.6 - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
    Audio.hum('prop', 0.06, 50 + this.spd * 2.6);
  }

  /** Other players' planes ride on their avatars (they sit in the front seat). */
  private syncRemotes(): void {
    const seen = new Set<string>();
    for (const r of this.ctx.net.others('city')) {
      if (!r.mount.startsWith('v:plane')) continue;
      seen.add(r.id);
      let m = this.remote.get(r.id);
      if (!m) {
        m = buildPlane(parseInt(r.mount.split(':')[2], 16) || COLOR);
        m.root.position.copy(PLANE_SEATS[0]).negate();
        r.root.add(m.root);
        this.remote.set(r.id, m);
      }
      m.prop.rotation.z += 0.7;
    }
    for (const [id, m] of this.remote) if (!seen.has(id)) { m.root.parent?.remove(m.root); this.remote.delete(id); }
  }
  /** Seat on another player's plane (passenger). */
  remoteSeat(id: string, seat: number, out: THREE.Vector3): { pos: THREE.Vector3; yaw: number } | null {
    const m = this.remote.get(id);
    if (!m || !m.root.parent) return null;
    const r = m.root.parent;
    r.updateMatrixWorld();
    const local = (PLANE_SEATS[seat] ?? PLANE_SEATS[1]).clone().sub(PLANE_SEATS[0]);
    return { pos: out.copy(local).applyMatrix4(r.matrixWorld), yaw: r.rotation.y };
  }

  dispose(): void {
    this.offs.forEach((f) => f());
    for (const m of this.remote.values()) m.root.parent?.remove(m.root);
    Audio.hum('prop', 0, 60);
    void this.root;
  }
}

