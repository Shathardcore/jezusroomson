/**
 * Arena bots. The arena host simulates them (move, pick targets, shoot) and sends a snapshot
 * `ar.b` at 5 Hz; everyone else only draws them, smoothing towards the latest snapshot and replaying
 * their shots as flashes and tracers. If the host leaves, the next host continues from the last snapshot.
 *
 * Bots are deliberately beatable: a reaction delay when a target appears, accuracy that drops with
 * range and when the target moves, slower than a running player, and they never use the launcher.
 */
import * as THREE from 'three';
import type { Collision } from '@/engine/Collision';
import { Avatar } from '@/game/Avatar';
import type { WeaponId } from '@/game/economy';
import { placeHeld } from '@/game/gunplay';
import { OUTFITS } from '@/game/outfits';
import { WEAPONS, buildGun, dmgAt } from '@/game/weapons';

export interface BotDef { id: string; name: string; outfit: string; w: WeaponId; team?: 'a' | 'b'; skill: number }
export const BOT_NAMES = ['Гоша', 'Валера', 'Кекс', 'Бублик', 'Шуруп', 'Пельмень', 'Тапок', 'Жужа', 'Пончик', 'Сухарик'];
const BOT_GUNS: WeaponId[] = ['smg', 'shotgun', 'rifle', 'pistol', 'smg', 'shotgun'];
export function makeBotDefs(n: number, seed: number, teams?: ('a' | 'b')[], gun?: WeaponId): BotDef[] {
  const out: BotDef[] = [];
  for (let i = 0; i < n; i++) {
    const k = (seed + i * 7) % 997;
    out.push({
      id: 'b:' + (i + 1), name: BOT_NAMES[(k + i) % BOT_NAMES.length], outfit: OUTFITS[k % OUTFITS.length].id,
      w: gun ?? BOT_GUNS[(k + i) % BOT_GUNS.length], team: teams?.[i], skill: 0.55 + ((k * 13) % 30) / 100,
    });
  }
  return out;
}

/** Ideal distance to fight from with each gun. */
const RANGE: Record<WeaponId, number> = { pistol: 12, smg: 8, shotgun: 4, rifle: 22, launcher: 14 };
const SPEED = 3.5;
const TEAM_C = { a: 0x4aa8ff, b: 0xff5a6a };

export interface Fighter { id: string; pos: THREE.Vector3; team?: 'a' | 'b'; moving: boolean }
export interface BotHost {
  C: Collision;
  /** distance to the first wall along the ray */
  wallDist(o: THREE.Vector3, d: THREE.Vector3, max: number): number;
  /** live human fighters (feet positions) */
  humans(): Fighter[];
  /** where to go (capture point, zone centre, a pickup…); `prio` = go there even with a foe in sight (unless close) */
  goal(b: Bot): { p: THREE.Vector3; prio: boolean } | null;
  /** damage a human (batched by the caller) */
  hitHuman(id: string, dmg: number, by: string, w: WeaponId): void;
  /** a bot reached 0 hp */
  died(b: Bot, by: string, w: WeaponId): void;
  /** no shooting yet (zone mode: the first seconds are for looting) */
  holdFire(): boolean;
}

export class Bot {
  readonly pos = new THREE.Vector3();
  private tgtPos = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  hp = 100;
  alive = true;
  w: WeaponId;
  readonly av: Avatar;
  private gun: THREE.Group | null = null;
  private gunId: WeaponId | null = null;
  private muzzle: THREE.Object3D | null = null;
  readonly ring: THREE.Mesh;
  // host sim
  tgt: string | null = null;
  private react = 0.5;
  private cool = 0;
  private reload = 0;
  private mag = 0;
  private strafe = 1;
  private strafeT = 0;
  private think = 0;
  private stuck = 0;
  private detour = 0;
  private lastMove = new THREE.Vector3();
  respawnT = 0;
  shots = 0;
  /** knockback (host) and the flinch lean (every client) */
  private kv = new THREE.Vector3();
  private flinch = 0;
  readonly aim = new THREE.Vector3();
  // view
  private replay = 0;
  private replayT = 0;
  constructor(readonly def: BotDef, private fxShot: (from: THREE.Vector3, to: THREE.Vector3, w: WeaponId) => void) {
    this.w = def.w;
    this.mag = WEAPONS[this.w].mag;
    this.av = new Avatar(def.outfit, def.name);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: def.team ? TEAM_C[def.team] : 0xffd24a, transparent: true, opacity: 0.75, toneMapped: false, depthWrite: false }));
    this.ring.position.y = 0.03;
    this.ring.userData.noCorpse = true;
    this.av.root.add(this.ring);
  }
  get id(): string { return this.def.id; }
  get team(): 'a' | 'b' | undefined { return this.def.team; }

  place(p: THREE.Vector3, yaw: number): void { this.pos.copy(p); this.tgtPos.copy(p); this.yaw = yaw; this.lastMove.copy(p); }
  give(w: WeaponId): void { this.w = w; this.mag = WEAPONS[w].mag; this.reload = 0; }
  /** Pushed by a hit or a blast (host): slides with the level's collision. */
  knock(dx: number, dz: number, k: number): void {
    const l = Math.hypot(dx, dz) || 1;
    this.kv.x += (dx / l) * k; this.kv.z += (dz / l) * k;
  }
  damage(dmg: number, by: string, w: WeaponId, host: BotHost): void {
    if (!this.alive) return;
    this.hp -= dmg;
    this.flinch = Math.min(0.35, this.flinch + dmg / 120);
    this.react = Math.min(this.react, 0.15);
    if (by && !this.tgt) this.tgt = by;
    if (this.hp <= 0) { this.hp = 0; this.alive = false; host.died(this, by, w); }
  }
  revive(p: THREE.Vector3, yaw: number): void { this.alive = true; this.hp = 100; this.place(p, yaw); this.mag = WEAPONS[this.w].mag; this.tgt = null; this.react = 0.6; }

  // ------------------------------------------------------------ host simulation
  sim(dt: number, host: BotHost, foes: Fighter[]): void {
    if (!this.alive) return;
    const d = WEAPONS[this.w];
    const eye = new THREE.Vector3(this.pos.x, this.pos.y + 1.5, this.pos.z);
    this.think -= dt;
    let target: Fighter | null = null, tDist = 1e9, visible = false;
    if (this.think <= 0) {
      this.think = 0.25 + Math.random() * 0.15;
      // nearest visible foe, else nearest foe
      let best: Fighter | null = null, bestD = 1e9, bestVis = false;
      for (const f of foes) {
        const dist = f.pos.distanceTo(this.pos);
        const vis = this.sees(eye, f.pos, dist, host);
        const score = dist * (vis ? 1 : 2.2) * (f.id === this.tgt ? 0.8 : 1);
        if (score < bestD) { bestD = score; best = f; bestVis = vis; }
      }
      const prev = this.tgt;
      this.tgt = best?.id ?? null;
      if (this.tgt !== prev || !bestVis) this.react = Math.max(this.react, (0.38 + Math.random() * 0.3) * (1.4 - this.def.skill));
    }
    target = foes.find((f) => f.id === this.tgt) ?? null;
    if (target) { tDist = target.pos.distanceTo(this.pos); visible = this.sees(eye, target.pos, tDist, host); }

    // ---- movement
    let goal: THREE.Vector3 | null = null;
    const want = RANGE[this.w];
    const g = host.goal(this);
    const mv = new THREE.Vector3();
    if (g && (!target || !visible || g.p.distanceTo(this.pos) > 14 || (g.prio && tDist > 9))) goal = g.p;
    if (target && visible && !goal) {
      const to = new THREE.Vector3().subVectors(target.pos, this.pos).setY(0).normalize();
      if (tDist > want + 2) mv.add(to);
      else if (tDist < want - 2) mv.addScaledVector(to, -0.8);
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeT = 0.7 + Math.random() * 1.1; }
      mv.add(new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(this.strafe * 0.8));
    } else if (goal) {
      if (goal.distanceTo(this.pos) > 1.5) mv.subVectors(goal, this.pos).setY(0).normalize();
      else { this.strafeT -= dt; if (this.strafeT <= 0) { this.strafe = -this.strafe; this.strafeT = 1 + Math.random(); } mv.set(this.strafe, 0, 0.3 * this.strafe); }
    } else if (target) mv.subVectors(target.pos, this.pos).setY(0).normalize();
    if (mv.lengthSq() > 1e-4) {
      mv.normalize();
      // feelers: turn away from obstacles, keep a detour side for a while when stuck
      const tryDir = new THREE.Vector3();
      const angles = this.detour ? [this.detour * 0.9, this.detour * 1.5, 0, -this.detour * 0.9] : [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5];
      for (const a of angles) {
        tryDir.copy(mv).applyAxisAngle(UP, a);
        if (!host.C.blocked(this.pos.x + tryDir.x * 0.9, this.pos.z + tryDir.z * 0.9, this.pos.y)) { mv.copy(tryDir); break; }
      }
      const sp = SPEED * (visible && target ? 0.75 : 1) * dt;
      const [nx, nz] = host.C.slide(this.pos.x, this.pos.z, this.pos.x + mv.x * sp, this.pos.z + mv.z * sp, this.pos.y);
      this.pos.x = nx; this.pos.z = nz;
      const gy = host.C.ground(nx, nz, this.pos.y);
      this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 12);
    }
    if (this.kv.lengthSq() > 0.01) {
      const [kx, kz] = host.C.slide(this.pos.x, this.pos.z, this.pos.x + this.kv.x * dt, this.pos.z + this.kv.z * dt, this.pos.y);
      this.pos.x = kx; this.pos.z = kz;
      this.pos.y = Math.max(this.pos.y, host.C.ground(kx, kz, this.pos.y));
      this.kv.multiplyScalar(Math.exp(-dt * 6));
    }
    this.stuck += dt;
    if (this.stuck > 0.8) {
      if (this.pos.distanceTo(this.lastMove) < 0.4 && mv.lengthSq() > 0) this.detour = this.detour ? -this.detour : (Math.random() < 0.5 ? -1 : 1);
      else if (this.detour && Math.random() < 0.5) this.detour = 0;
      this.lastMove.copy(this.pos);
      this.stuck = 0;
    }
    // ---- facing
    let wantYaw = this.yaw, wantPitch = 0;
    if (target && visible) {
      const dx = target.pos.x - this.pos.x, dz = target.pos.z - this.pos.z;
      wantYaw = Math.atan2(-dx, -dz);
      wantPitch = Math.atan2(target.pos.y + 1.2 - eye.y, Math.hypot(dx, dz));
    } else if (mv.lengthSq() > 0) wantYaw = Math.atan2(-mv.x, -mv.z);
    let dy = wantYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 7);
    this.pitch += (wantPitch - this.pitch) * Math.min(1, dt * 7);
    this.av.state.speed = mv.lengthSq() > 0 ? 1.3 : 0;

    // ---- shooting
    this.cool -= dt;
    if (this.reload > 0) { this.reload -= dt; if (this.reload <= 0) this.mag = d.mag; }
    if (target && visible && !host.holdFire() && tDist < Math.min(d.range * 0.8, want * 2.2 + 4)) {
      this.react -= dt;
      const aimed = Math.abs(dy) < 0.35;
      if (this.react <= 0 && aimed && this.cool <= 0 && this.reload <= 0) {
        this.cool = (1 / d.rate) * (1.3 + Math.random() * 0.35) * (d.auto ? 1 : 1.25);
        this.mag--;
        if (this.mag <= 0) this.reload = d.reload * 1.25;
        this.shots++;
        let dmg = 0;
        const base = this.def.skill * THREE.MathUtils.clamp(1.15 - tDist / (want * 2.6 + 6), 0.18, 0.92) * (target.moving ? 0.72 : 1);
        for (let k = 0; k < d.pellets; k++) if (Math.random() < base * (d.pellets > 1 ? 0.85 : 1)) dmg += dmgAt(d, tDist) * (Math.random() < 0.08 ? d.head : 1);
        this.aim.set(target.pos.x + (Math.random() - 0.5) * (dmg ? 0.3 : 1.6), target.pos.y + 1.1 + (Math.random() - 0.3) * 0.8, target.pos.z + (Math.random() - 0.5) * (dmg ? 0.3 : 1.6));
        this.shotView();
        if (dmg > 0) host.hitHuman(target.id, dmg, this.id, this.w);
      }
    } else if (this.mag < d.mag && this.reload <= 0 && !visible) this.reload = d.reload * 1.25;
  }
  private sees(eye: THREE.Vector3, feet: THREE.Vector3, dist: number, host: BotHost): boolean {
    if (dist > (this.w === 'rifle' ? 60 : 34)) return false;
    const to = new THREE.Vector3(feet.x - eye.x, feet.y + 1.2 - eye.y, feet.z - eye.z);
    const len = to.length();
    to.divideScalar(len);
    return host.wallDist(eye, to, len) >= len - 0.4;
  }

  // ------------------------------------------------------------ snapshot
  snap(): (number | string)[] {
    const r = (v: number) => Math.round(v * 100) / 100;
    const s = this.shots;
    this.shots = 0;
    return [this.id, r(this.pos.x), r(this.pos.y), r(this.pos.z), r(this.yaw), r(this.pitch), Math.round(this.hp), this.alive ? 1 : 0, this.w, s, r(this.aim.x), r(this.aim.y), r(this.aim.z)];
  }
  applySnap(a: (number | string)[]): void {
    const [, x, y, z, yaw, pitch, hp, alive, w, shots, ax, ay, az] = a as [string, number, number, number, number, number, number, number, WeaponId, number, number, number, number];
    const wasAlive = this.alive;
    if (hp < this.hp && alive) this.flinch = Math.min(0.35, this.flinch + (this.hp - hp) / 120);
    this.tgtPos.set(x, y, z);
    if (!wasAlive && alive) this.pos.set(x, y, z);
    this.yaw = yaw; this.pitch = pitch; this.hp = hp; this.alive = !!alive;
    if (WEAPONS[w]) this.w = w;
    this.aim.set(ax, ay, az);
    if (shots > 0) { this.replay += shots; this.replayT = 0; }
  }

  // ------------------------------------------------------------ view (all clients)
  view(dt: number, host: boolean): void {
    if (!host) {
      const before = this.pos.clone();
      this.pos.lerp(this.tgtPos, Math.min(1, dt * 9));
      this.av.state.speed = before.distanceTo(this.pos) / Math.max(dt, 1e-3) > 0.6 ? 1.3 : 0;
      // replay shots spread over the snapshot interval
      this.replayT -= dt;
      if (this.replay > 0 && this.replayT <= 0) { this.replay--; this.replayT = 0.2 / Math.max(1, this.replay + 1); this.shotView(); }
    }
    const root = this.av.root;
    root.visible = this.alive;
    root.position.copy(this.pos);
    root.rotation.set(0, this.yaw, 0);
    // flinch: a quick lean back when hit
    this.flinch = Math.max(0, this.flinch - dt * 1.6);
    if (this.flinch > 0) root.rotateX(this.flinch * 0.6);
    this.av.state.aim = this.alive ? this.pitch : null;
    this.av.update(dt);
    if (this.gunId !== this.w) {
      if (this.gun) root.remove(this.gun);
      const g = buildGun(this.w);
      this.gun = g.root; this.muzzle = g.muzzle; this.gunId = this.w;
      root.add(this.gun);
    }
    if (this.gun) placeHeld(this.gun, this.pitch);
  }
  private shotView(): void {
    if (!this.muzzle || !this.alive) return;
    this.muzzle.updateWorldMatrix(true, false);
    const m = this.muzzle.getWorldPosition(new THREE.Vector3());
    this.fxShot(m, this.aim, this.w);
  }
  dispose(): void { this.av.root.parent?.remove(this.av.root); this.av.dispose(); }
}
const UP = new THREE.Vector3(0, 1, 0);
