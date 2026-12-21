/**
 * Shooting, shared by the city (open world) and the arena modes.
 *
 * - `Gunplay`: my gun: draw (1–5, again = holster), fire (left mouse / RT), reload (R), scope (right mouse /
 *   LT for the rifle), bloom, recoil, ammo, first-person viewmodel or the gun in the avatar's hands,
 *   HUD (ammo, health, hit marker, damage flash), my health and death.
 * - Bullets are projectiles (`ballistics.ts`): they fly at the gun's speed and drop with gravity. Hits are
 *   decided by the shooter when its own bullet reaches what it sees (interpolated players, bots) and sent
 *   in one batched event `gun.hit` every 0.15 s: [[targetId, damage, weapon, head, dirX, dirZ]]. The victim
 *   applies damage and knockback to itself; bots are applied by the host (arena). Deaths are announced by
 *   the victim: `gun.ko`.
 * - Feel: recoil climbs and partly comes back, the viewmodel sits on springs (kick, sway, pump/bolt
 *   action, reload), casings fly out, impacts spark or splinter and leave holes, explosions shake the
 *   camera and throw everyone (your own rocket under your feet = rocket jump).
 * - Others see my gun and muzzle flashes from the pose's `gear` field ("smg:1" while firing): no extra
 *   messages per shot. Rockets are the exception (`gun.rk`, one per launch) so everyone sees the arc.
 */
import * as THREE from 'three';
import type { Avatar } from './Avatar';
import type { WeaponId } from './economy';
import type { WorldContext } from './types';
import { WEAPONS, WEAPON_IDS, buildGun, dmgAt, type WDef } from './weapons';
import { GRAV, Phys, type PhysEnv } from './ballistics';
import { t, type Key } from '@/i18n';

export interface GunTarget {
  id: string;
  /** feet position */
  pos: THREE.Vector3;
}
export interface GunWorld {
  /** root for effects (tracers, rockets) */
  fxRoot: THREE.Object3D;
  /** distance along the ray to the first wall/ground (or max) */
  wallDist(o: THREE.Vector3, dir: THREE.Vector3, max: number): number;
  /** exact ray against the level (distance, surface normal, material); falls back to wallDist */
  ray?(o: THREE.Vector3, dir: THREE.Vector3, max: number): { t: number; n: THREE.Vector3; mat?: 'hard' | 'wood' | 'glass' } | null;
  /** floor and walls for casings, chips and bodies */
  env: PhysEnv;
  /** simulated characters (bots): where they stand and their avatar root (for knocked-out bodies) */
  posOf?(id: string): THREE.Vector3 | null;
  rootOf?(id: string): THREE.Object3D | null;
  /** characters I may hit right now (not me) */
  targets(): GunTarget[];
  /** cars, breakable props: nearest hit along the ray before `max`, applied with hit() */
  props?(o: THREE.Vector3, dir: THREE.Vector3, max: number): { d: number; hit: (dmg: number) => void; mat?: 'hard' | 'wood' | 'glass' } | null;
  /** explosion side effects (cars, props) */
  blast?(p: THREE.Vector3, r: number): void;
  /** guns may be out (on foot, not in a menu) */
  allowed(): boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

/** Ray vs a standing cartoon character (body capsule + big head). Returns distance and head flag. */
export function rayChar(o: THREE.Vector3, d: THREE.Vector3, feet: THREE.Vector3, max: number): { t: number; head: boolean } | null {
  // head sphere
  const hc = tmp.set(feet.x, feet.y + 1.72, feet.z);
  const hs = raySphere(o, d, hc, 0.34);
  // body: vertical capsule approximated by 3 spheres + cylinder test in XZ
  let best: number | null = null;
  const ox = o.x - feet.x, oz = o.z - feet.z;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-6) {
    const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - 0.36 * 0.36;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t0 = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o.y + d.y * t0 - feet.y;
      if (t0 > 0 && y >= 0.05 && y <= 1.45) best = t0;
    }
  }
  if (hs !== null && (best === null || hs < best)) return hs < max ? { t: hs, head: true } : null;
  return best !== null && best < max ? { t: best, head: false } : null;
}
function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number): number | null {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t0 = -b - Math.sqrt(disc);
  return t0 > 0 ? t0 : null;
}

// ---------------------------------------------------------------- effects (shared pool)
const flashM = new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const tracerM = new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const puffM = new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const boomM = new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const rocketM = new THREE.MeshStandardMaterial({ color: 0x3a4a2a, roughness: 0.6, emissive: 0xff5a20, emissiveIntensity: 0.4 });
const flashG = new THREE.OctahedronGeometry(0.12);
const tracerG = new THREE.BoxGeometry(0.018, 0.018, 1).translate(0, 0, -0.5);
const streakG = new THREE.BoxGeometry(0.03, 0.03, 1).translate(0, 0, 0.5);
const streakM = new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const puffG = new THREE.SphereGeometry(0.09, 6, 4);
const boomG = new THREE.IcosahedronGeometry(1, 2);
const rocketG = new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8).rotateX(Math.PI / 2);

interface Fx { m: THREE.Mesh; life: number; max: number; grow: number; rise?: number; op?: number }
const smokeM = new THREE.MeshStandardMaterial({ color: 0x6a6078, roughness: 1, flatShading: true, transparent: true, opacity: 0.55, depthWrite: false });
const coreM = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const smokeG = new THREE.IcosahedronGeometry(1, 1);
interface Rocket { m: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; owner: string; t: number }

export class GunFx {
  private fx: Fx[] = [];
  readonly rockets: Rocket[] = [];
  /** one light reused by every explosion (adding lights on the fly would recompile every shader) */
  private light = new THREE.PointLight(0xffa050, 0, 26, 1.6);
  private lightT = 0;
  constructor(private root: THREE.Object3D) { root.add(this.light); }
  private add(g: THREE.BufferGeometry, m: THREE.Material, life: number, grow = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(g, (m as THREE.MeshBasicMaterial).clone());
    mesh.frustumCulled = false;
    this.root.add(mesh);
    this.fx.push({ m: mesh, life, max: life, grow });
    return mesh;
  }
  flash(p: THREE.Vector3, big = false): void {
    const m = this.add(flashG, flashM, 0.05);
    m.position.copy(p);
    m.scale.setScalar(big ? 2 : 1);
    m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  }
  tracer(a: THREE.Vector3, b: THREE.Vector3): void {
    const len = a.distanceTo(b);
    if (len < 1) return;
    const m = this.add(tracerG, tracerM, 0.07);
    m.position.copy(a);
    m.lookAt(b);
    m.scale.set(1, 1, len);
  }
  puff(p: THREE.Vector3): void {
    const m = this.add(puffG, puffM, 0.18, 2.5);
    m.position.copy(p);
  }
  /** Explosion: white-hot core, orange fireball, a flash of light and a rising smoke cloud. */
  boom(p: THREE.Vector3, r: number): void {
    const core = this.add(boomG, coreM, 0.16, r * 3);
    core.position.copy(p);
    core.scale.setScalar(0.4);
    const ball = this.add(boomG, boomM, 0.32, r * 1.4);
    ball.position.copy(p);
    ball.scale.setScalar(0.35);
    this.light.position.copy(p).setY(p.y + 0.6);
    this.light.distance = r * 6;
    this.lightT = 0.3;
    for (let i = 0; i < 12; i++) {
      const s = this.add(smokeG, smokeM, 1.3 + Math.random() * 1.1, 0.35 + Math.random() * 0.35);
      const a = Math.random() * Math.PI * 2, d = Math.random() * r * 0.45;
      s.position.set(p.x + Math.cos(a) * d, p.y + Math.random() * 0.6, p.z + Math.sin(a) * d);
      s.scale.setScalar(0.25 + Math.random() * 0.35);
      s.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      const f = this.fx[this.fx.length - 1];
      f.rise = 0.8 + Math.random() * 1.2;
      f.op = 0.5;
    }
  }
  rocket(p: THREE.Vector3, v: THREE.Vector3, owner: string): void {
    const m = new THREE.Mesh(rocketG, rocketM);
    m.position.copy(p);
    this.root.add(m);
    this.rockets.push({ m, p: p.clone(), v: v.clone(), owner, t: 0 });
  }
  step(dt: number): void {
    this.lightT = Math.max(0, this.lightT - dt);
    this.light.intensity = 60 * (this.lightT / 0.3) ** 2;
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      ((f.m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = k * (f.op ?? 0.9);
      if (f.grow) f.m.scale.addScalar(f.grow * dt * (f.rise ? k : 1));
      if (f.rise) f.m.position.y += f.rise * dt;
      if (f.life <= 0) { this.root.remove(f.m); (f.m.material as THREE.Material).dispose(); this.fx.splice(i, 1); }
    }
  }
  clear(): void {
    for (const f of this.fx) { this.root.remove(f.m); (f.m.material as THREE.Material).dispose(); }
    for (const r of this.rockets) this.root.remove(r.m);
    this.fx.length = 0;
    this.rockets.length = 0;
  }
}

// ---------------------------------------------------------------- HUD
/**
 * Bounds what one shooter can do to one target: a token bucket per (shooter, target) that refills at the
 * weapon's best damage per second (every pellet a headshot, plus splash) and holds a third of a second of
 * fire, one shot at least (hits are batched every 0.15 s and may arrive bunched). Hits beyond it are cut.
 * Used by victims (Gunplay) and by every arena referee, so a modified client can't one-shot people.
 */
export class HitGuard {
  private b = new Map<string, [number, number]>();
  static shot(w: WDef): number { return (w.dmg * w.pellets * w.head + (w.proj?.splash ?? 0)) * 1.1; }
  /** Returns the damage allowed (0..dmg). `now` in seconds. */
  take(from: string, to: string, wid: string, dmg: number, now = performance.now() / 1000): number {
    const w = WEAPONS[wid as WeaponId];
    if (!w || !(dmg > 0)) return 0;
    const shot = HitGuard.shot(w), cap = Math.max(1, w.rate * 0.35) * shot, rate = shot * w.rate;
    const k = from + '>' + to;
    const e = this.b.get(k) ?? [cap, now];
    const have = Math.min(cap, e[0] + (now - e[1]) * rate);
    const got = Math.min(dmg, have);
    this.b.set(k, [have - got, now]);
    return got;
  }
  clear(): void { this.b.clear(); }
}

interface GunHud { root: HTMLElement; ammo: HTMLElement; name: HTMLElement; hp: HTMLElement; hpBar: HTMLElement; mark: HTMLElement; hurt: HTMLElement; scope: HTMLElement; cross: HTMLElement; dir: HTMLElement }
function hudEl(): GunHud {
  const root = document.createElement('div');
  root.className = 'gun-hud';
  root.innerHTML = '<div class="gh-cross"><i></i><i></i><i></i><i></i></div><div class="gh-ammo"><b></b><small></small></div><div class="gh-hp"><i></i><b></b></div><div class="gh-mark">✕</div><div class="gh-hurt"></div><div class="gh-dir"><i></i></div><div class="gh-scope"></div>';
  document.getElementById('hud')!.append(root);
  const q = (s: string) => root.querySelector(s) as HTMLElement;
  return { root, ammo: q('.gh-ammo b'), name: q('.gh-ammo small'), hp: q('.gh-hp b'), hpBar: q('.gh-hp i'), mark: q('.gh-mark'), hurt: q('.gh-hurt'), scope: q('.gh-scope'), cross: q('.gh-cross'), dir: q('.gh-dir') };
}

export interface GunplayOpts {
  /** weapons available (owned guns in the city, pickups in the zone mode) */
  owned(): WeaponId[];
  /** hp regen after 5 s without damage (city) */
  regen?: boolean;
  /** called once when my hp reaches 0 */
  onDeath(by: string, w: WeaponId): void;
  /** keep a gun drawn always (arena): no holster */
  alwaysDrawn?: boolean;
  /** damage multiplier taken (arena may scale) */
  maxHp?: number;
  /** knocked-out characters fall over as bodies (arena: the live avatar is moved away on death) */
  bodies?: boolean;
}

/** A bullet in flight. `o` is where the shooter's eye was (the simulation), the streak starts at the muzzle. */
interface Shot { p: THREE.Vector3; v: THREE.Vector3; off: THREE.Vector3; w: WDef; dist: number; mine: boolean; m: THREE.Mesh | null; age: number }
/** A hit packet entry: target, damage, weapon, headshot, push direction x/z. */
export type HitRec = [string, number, WeaponId, number, number, number];

export class Gunplay {
  cur: WeaponId | null = null;
  readonly ammo = {} as Record<WeaponId, number>;
  hp: number;
  readonly maxHp: number;
  dead = false;
  private cool = 0;
  private reloadT = 0;
  private bloomV = 0;
  private trigPrev = false;
  private sinceHurt = 99;
  /** bounds incoming damage per shooter (anti-cheat) */
  readonly guard = new HitGuard();
  private scoped = false;
  private fovBack: number | null = null;
  private firingT = 0;
  private sendT = 0;
  private pending = new Map<string, [number, WeaponId, number, number, number]>();
  private view: THREE.Group | null = null;
  private viewGun: THREE.Object3D | null = null;
  private viewMuzzle: THREE.Object3D | null = null;
  private viewId: WeaponId | null = null;
  private hand: THREE.Group | null = null;
  private handId: WeaponId | null = null;
  readonly fx: GunFx;
  readonly phys: Phys;
  private shots: Shot[] = [];
  private hud = hudEl();
  private offs: (() => void)[] = [];
  private markT = 0;
  private hurtT = 0;
  private dirT = 0;
  private dirAt = new THREE.Vector3();
  private remote = new Map<string, { g: THREE.Group; muzzle: THREE.Object3D; id: WeaponId; t: number }>();
  // recoil and viewmodel springs
  private recoilLeft = 0;
  private recT = 0;
  private shotN = 0;
  private lastShot = 0;
  private kick = 0;
  private kickV = 0;
  private swayX = 0;
  private swayY = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private cycleT = 0;
  private cycleMax = 1;
  private cycleShell = false;
  private shake = 0;
  private landY = 0;
  private wasAir = false;
  /** where each victim was last pushed from by me (bodies fall that way) */
  private lastPush = new Map<string, THREE.Vector3>();
  private myPush = new THREE.Vector3();

  constructor(private ctx: WorldContext, private w: GunWorld, private o: GunplayOpts) {
    this.maxHp = o.maxHp ?? 100;
    this.hp = this.maxHp;
    this.fx = new GunFx(w.fxRoot);
    this.phys = new Phys(w.fxRoot, w.env);
    let shellT = 0;
    this.phys.onSound = (n, at) => {
      if (at.distanceTo(ctx.player.pos) > 18) return;
      if (n === 'shell') { if ((shellT = (shellT + 1) % 3) === 0) ctx.sfx('shell'); } else ctx.sfx('thud');
    };
    for (const id of WEAPON_IDS) this.ammo[id] = WEAPONS[id].mag;
    const kd = (e: KeyboardEvent) => {
      if (ctx.input.blocked || e.repeat) return;
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
      if (n >= 0) this.select(WEAPON_IDS[n]);
      if (e.code === 'KeyR') this.reload();
    };
    addEventListener('keydown', kd);
    const wheel = (e: WheelEvent) => { if (this.cur && ctx.input.locked && !ctx.input.blocked) this.cycle(e.deltaY > 0 ? 1 : -1); };
    addEventListener('wheel', wheel, { passive: true });
    this.offs.push(() => removeEventListener('keydown', kd), () => removeEventListener('wheel', wheel));
    this.offs.push(ctx.input.on('action', (a) => { if (a === 'up' && !ctx.input.dirActions && this.w.allowed()) this.cycle(1); }) as unknown as () => void);
    this.offs.push(ctx.net.onEvent('gun.hit', (d, from) => this.onHits(d, from)));
    this.offs.push(ctx.net.onEvent('gun.rk', (d, from) => {
      if (from === ctx.net.myId) return;
      const r = d as { o: number[]; v: number[] };
      if (Array.isArray(r?.o) && Array.isArray(r?.v)) this.fx.rocket(new THREE.Vector3(r.o[0], r.o[1], r.o[2]), new THREE.Vector3(r.v[0], r.v[1], r.v[2]), from);
    }));
    this.offs.push(ctx.net.onEvent('gun.ko', (d) => this.onKo(d as { v: string; by: string; w: WeaponId })));
    this.lastYaw = ctx.player.yaw;
    this.lastPitch = ctx.player.pitch;
    this.drawHud();
  }

  /** Other modules listen to this for bots (host). */
  static hitsOf(d: unknown): HitRec[] {
    const h = (d as { h?: unknown })?.h;
    return Array.isArray(h)
      ? (h.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'number').map((x) => [x[0], x[1], x[2], x[3] ?? 0, typeof x[4] === 'number' ? x[4] : 0, typeof x[5] === 'number' ? x[5] : 0]) as HitRec[])
      : [];
  }
  /** Knockback (m/s) a hit of `dmg` with gun `w` carries. */
  static knockOf(w: WeaponId, dmg: number): number {
    const d = WEAPONS[w];
    return d ? Math.min(9, d.knock * (dmg / Math.max(1, d.dmg))) : 0;
  }
  private onHits(d: unknown, from: string): void {
    for (const [id, dmg, wid, , dx, dz] of Gunplay.hitsOf(d)) {
      if (id !== this.ctx.net.myId || from === this.ctx.net.myId) continue;
      if (!this.accept(from)) continue;
      const ok = this.guard.take(from, id, wid, dmg);
      if (ok <= 0) continue;
      const src = this.posOf(from);
      this.hurt(ok, from, wid, src ?? undefined);
      // knockback along the bullet (or away from the shooter)
      const k = Gunplay.knockOf(wid, ok);
      if (k > 0.05 && !this.dead) {
        let px = dx, pz = dz;
        if (!px && !pz && src) { const l = Math.hypot(this.ctx.player.pos.x - src.x, this.ctx.player.pos.z - src.z) || 1; px = (this.ctx.player.pos.x - src.x) / l; pz = (this.ctx.player.pos.z - src.z) / l; }
        this.ctx.player.push(px * k, k > 2.5 ? 1.2 : 0, pz * k);
      }
    }
  }
  /** Position of any character by id (me, remote players, simulated bots). */
  private posOf(id: string): THREE.Vector3 | null {
    if (id === this.ctx.net.myId) return this.ctx.player.pos;
    const world = this.ctx.player.world?.id ?? '';
    for (const r of this.ctx.net.others(world)) if (r.id === id) return r.root.position;
    return this.w.posOf?.(id) ?? null;
  }
  private onKo(e: { v: string; by: string; w: WeaponId }): void {
    if (!e?.v) return;
    if (e.by === this.ctx.net.myId && e.v !== this.ctx.net.myId) { this.markT = 0.45; this.hud.mark.classList.add('kill'); }
    if (!this.o.bodies) return;
    const me = e.v === this.ctx.net.myId;
    let root: THREE.Object3D | null = null;
    if (me) root = this.ctx.player.mount ? null : this.ctx.player.avatar.root;
    else {
      const world = this.ctx.player.world?.id ?? '';
      root = this.ctx.net.others(world).find((r) => r.id === e.v)?.root ?? this.w.rootOf?.(e.v) ?? null;
    }
    if (!root) return;
    // push: my last hit on them, else away from the killer
    let push = me ? this.myPush.clone() : this.lastPush.get(e.v)?.clone() ?? null;
    if (!push || push.lengthSq() < 0.01) {
      const k = this.posOf(e.by);
      push = k ? new THREE.Vector3().subVectors(root.position, k).setY(0).normalize().multiplyScalar(2.5) : new THREE.Vector3();
    }
    if (e.w === 'launcher') push.multiplyScalar(2).setY(3);
    this.lastPush.delete(e.v);
    const pushed = push;
    this.phys.corpse(root, push, (g) => {
      this.w.fxRoot.add(g);
      const b = this.phys.addBody(g, 0.06, 0.05, 0.5);
      b.ttl = 6;
      this.phys.push(b, pushed.clone().multiplyScalar(0.6).setY(2.2), 2);
    });
  }
  /** City consent: only players with a gun out can be hurt. Arena overrides. */
  accept: (from: string) => boolean = () => !!this.cur;

  get drawn(): boolean { return !!this.cur; }
  def(): WDef | null { return this.cur ? WEAPONS[this.cur] : null; }

  select(id: WeaponId | null): void {
    if (id && !this.o.owned().includes(id)) { this.ctx.hud.toast(t('gp.notOwned', { name: t(('wp.' + id) as Key) })); return; }
    if (id === this.cur && !this.o.alwaysDrawn) id = null;
    if (id === this.cur) return;
    this.cur = id;
    this.reloadT = 0;
    this.cycleT = 0;
    this.cool = 0.25;
    this.scoped = false;
    this.kick = -0.35; // the new gun comes up from below
    if (id) this.ctx.sfx('reload');
    this.drawHud();
  }
  cycle(dir: number): void {
    const own = WEAPON_IDS.filter((w) => this.o.owned().includes(w));
    if (!own.length) return;
    const i = this.cur ? own.indexOf(this.cur) : -1;
    this.select(own[(i + dir + own.length) % own.length]);
  }
  reload(): void {
    const d = this.def();
    if (!d || this.reloadT > 0 || this.ammo[d.id] >= d.mag) return;
    this.reloadT = d.reload;
    this.scoped = false;
    this.ctx.sfx('reload');
    // the empty magazine drops out (not for shells and rockets)
    if (d.casing === 1) {
      const p = this.ejectPoint(new THREE.Vector3(), -0.05);
      this.phys.chip(p, new THREE.Vector3(0, -1, 0), 1, 0x2a2832, 0.6, 0.09, 5);
    }
    this.drawHud();
  }
  refill(): void { for (const id of WEAPON_IDS) this.ammo[id] = WEAPONS[id].mag; this.drawHud(); }
  heal(full = true, amount = 0): void { this.hp = full ? this.maxHp : Math.min(this.maxHp, this.hp + amount); this.dead = false; this.drawHud(); }

  /** Take damage. `from` = where it came from (direction marker on the HUD). */
  hurt(dmg: number, by: string, w: WeaponId, from?: THREE.Vector3): void {
    if (this.dead || dmg <= 0) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.sinceHurt = 0;
    this.hurtT = 0.5;
    this.shake = Math.max(this.shake, Math.min(0.6, dmg / 60));
    if (from && by !== this.ctx.net.myId) {
      this.dirAt.copy(from); this.dirT = 1.2;
      this.myPush.subVectors(this.ctx.player.pos, from).setY(0).normalize().multiplyScalar(Math.max(2, Gunplay.knockOf(w, dmg) * 2));
    }
    this.ctx.sfx('hurt');
    if (this.hp <= 0) {
      this.dead = true;
      this.ctx.net.event('gun.ko', { v: this.ctx.net.myId, by, w });
      this.o.onDeath(by, w);
    }
    this.drawHud();
  }
  /** Explosion at p (radius r): shakes the camera and throws me; my own rocket lifts me more (rocket jump). */
  explode(p: THREE.Vector3, r: number, mine: boolean): void {
    const me = this.ctx.player.eye(tmp);
    const d = me.distanceTo(p);
    this.shake = Math.max(this.shake, Math.max(0, 1.2 - d / (r * 4)));
    this.phys.burst(p, r);
    this.phys.blast(p, r);
    if (this.dead || d > r * 1.3) return;
    const k = 1 - d / (r * 1.3);
    const dir = tmp2.subVectors(this.ctx.player.pos, p).setY(0);
    const l = dir.length() || 1;
    const horiz = (mine ? 7 : 9) * k, up = (mine ? 10.5 : 5.5) * k + (p.y < this.ctx.player.pos.y + 0.6 ? 1.5 : 0);
    this.ctx.player.push((dir.x / l) * horiz, up, (dir.z / l) * horiz);
    this.myPush.set((dir.x / l) * 6, 0, (dir.z / l) * 6);
  }

  private drawHud(): void {
    const d = this.def();
    const h = this.hud;
    h.root.classList.toggle('on', !!d || this.hp < this.maxHp);
    h.ammo.parentElement!.hidden = !d;
    if (d) {
      h.ammo.textContent = this.reloadT > 0 ? '…' : `${this.ammo[d.id]} / ${d.mag}`;
      h.name.textContent = t(('wp.' + d.id) as Key);
    }
    h.hp.textContent = String(Math.ceil(this.hp));
    h.hpBar.style.width = `${(this.hp / this.maxHp) * 100}%`;
    h.hpBar.style.background = this.hp > 50 ? '' : this.hp > 25 ? '#ffd24a' : '#ff5a5a';
  }

  /** Current cone half-angle (rad) for the next shot. */
  private spreadNow(d: WDef): number {
    const p = this.ctx.player;
    const moving = Math.abs(p.avatar.state.speed) > 0.6, air = !p.onGround;
    return (d.spread + this.bloomV) * (moving ? 1.6 : 1) * (air ? 2 : 1) * (this.scoped ? 0.15 : d.zoom ? 3 : 1);
  }

  /** Per frame. */
  update(dt: number): void {
    const { ctx } = this;
    const input = ctx.input, p = ctx.player, cam = ctx.engine.camera;
    if (!this.w.allowed() && this.cur && !this.o.alwaysDrawn) { this.cur = null; this.drawHud(); }
    input.mouseUse = !this.cur;
    this.sinceHurt += dt;
    if (this.o.regen && this.sinceHurt > 5 && this.hp < this.maxHp && !this.dead) { this.hp = Math.min(this.maxHp, this.hp + dt * 12); this.drawHud(); }
    this.cool -= dt;
    this.bloomV = Math.max(0, this.bloomV - dt * 0.12);
    this.firingT -= dt;
    const d = this.def();
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0 && d) { this.ammo[d.id] = d.mag; this.kickV -= 3; this.drawHud(); }
    }
    // pump / bolt: the shell flies out halfway through the action
    if (this.cycleT > 0) {
      this.cycleT -= dt;
      if (this.cycleShell && this.cycleT < this.cycleMax * 0.5) { this.cycleShell = false; if (d) this.ejectCasing(d); ctx.sfx('reload'); }
    }
    const trig = !input.blocked && !this.dead && (input.held('Mouse0') || input.held('Pad7'));
    const aimKey = input.held('Mouse2') || input.held('Pad6');
    this.scoped = !!d?.zoom && aimKey && this.reloadT <= 0 && this.cycleT <= 0 && !this.dead;
    if (d && trig && (d.auto || !this.trigPrev) && this.cool <= 0 && this.reloadT <= 0 && this.cycleT <= 0 && !this.dead) {
      if (this.ammo[d.id] > 0) this.fire(d);
      else { ctx.sfx('empty'); this.cool = 0.3; this.reload(); }
    }
    this.trigPrev = trig;
    // recoil recovery: part of the climb comes back once you stop shooting for a moment
    this.recT -= dt;
    if (this.recT <= 0 && this.recoilLeft > 0 && d) {
      const r = Math.min(this.recoilLeft, d.recover * dt * (1 + this.recoilLeft * 10));
      p.pitch -= r;
      this.recoilLeft -= r;
    }
    if (performance.now() - this.lastShot > 380) this.shotN = 0;
    // FOV: scope
    if (this.scoped && d?.zoom) {
      if (this.fovBack === null) this.fovBack = p.fovTarget;
      p.fovTarget = d.zoom;
      cam.fov += (d.zoom - cam.fov) * Math.min(1, dt * 10);
      cam.updateProjectionMatrix();
    } else if (this.fovBack !== null) { p.fovTarget = this.fovBack; this.fovBack = null; }
    this.hud.scope.classList.toggle('on', this.scoped);
    // camera shake (explosions, heavy hits): applied on top of the player's camera this frame
    if (this.shake > 0.002) {
      const s = this.shake * this.shake;
      cam.rotateX((Math.random() - 0.5) * s * 0.05);
      cam.rotateY((Math.random() - 0.5) * s * 0.05);
      cam.rotateZ((Math.random() - 0.5) * s * 0.03);
      this.shake *= Math.exp(-dt * 6);
    }
    // pose for others + my avatar
    p.gear = d && !this.dead ? `${d.id}:${this.firingT > 0 ? 1 : 0}` : '';
    p.avatar.state.aim = d && !p.mount ? p.pitch : null;
    this.placeGuns(dt);
    this.stepShots(dt);
    this.stepRockets(dt);
    this.fx.step(dt);
    this.phys.step(dt);
    this.remoteGuns(dt);
    // flush hits
    this.sendT -= dt;
    if (this.pending.size && this.sendT <= 0) {
      this.sendT = 0.15;
      const r2 = (v: number) => Math.round(v * 100) / 100;
      ctx.net.event('gun.hit', { h: [...this.pending].map(([id, [dm, w, hd, dx, dz]]) => { const l = Math.hypot(dx, dz) || 1; return [id, Math.round(dm), w, hd, r2(dx / l), r2(dz / l)]; }) });
      this.pending.clear();
    }
    // HUD: markers, crosshair, damage direction
    this.markT -= dt;
    this.hud.mark.classList.toggle('on', this.markT > 0);
    if (this.markT <= 0) this.hud.mark.classList.remove('kill', 'head');
    this.hurtT -= dt;
    this.hud.hurt.style.opacity = String(Math.max(0, this.hurtT) * 1.6 + (this.hp < 30 && !this.dead ? 0.25 : 0));
    const showCross = !!d && !this.scoped && !this.dead;
    this.hud.cross.classList.toggle('on', showCross);
    if (showCross) {
      const px = (Math.tan(this.spreadNow(d)) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) * (innerHeight / 2);
      this.hud.cross.style.setProperty('--gap', `${Math.max(5, Math.min(90, px)) + this.kick * 30}px`);
    }
    this.dirT -= dt;
    this.hud.dir.style.opacity = String(Math.max(0, Math.min(1, this.dirT)));
    if (this.dirT > 0) {
      const a = Math.atan2(this.dirAt.x - p.pos.x, this.dirAt.z - p.pos.z);
      this.hud.dir.style.transform = `rotate(${(-(a - p.yaw) + Math.PI) * (180 / Math.PI)}deg)`;
    }
  }

  private aimRay(o: THREE.Vector3, dir: THREE.Vector3): void {
    const cam = this.ctx.engine.camera;
    cam.getWorldDirection(dir);
    o.copy(cam.position);
    // third person: start the ray at the player's shoulder plane so walls behind me don't count
    const eye = this.ctx.player.eye(tmp2);
    const back = o.clone().sub(eye).dot(dir);
    if (back < 0) o.addScaledVector(dir, -back);
  }

  private fire(d: WDef): void {
    const { ctx } = this;
    const p = ctx.player;
    this.ammo[d.id]--;
    this.cool = 1 / d.rate;
    this.firingT = 0.25;
    this.lastShot = performance.now();
    ctx.sfx(d.snd);
    const o = new THREE.Vector3(), dir = new THREE.Vector3();
    this.aimRay(o, dir);
    const spread = this.spreadNow(d);
    this.bloomV = Math.min(0.08, this.bloomV + d.bloom);
    const muzzle = this.muzzleWorld(new THREE.Vector3());
    this.fx.flash(muzzle, d.id === 'shotgun' || d.id === 'launcher');
    // recoil: climb + a drift that follows a pattern on full auto; part of it comes back later
    const n = this.shotN++;
    const climb = d.climb * (0.85 + Math.random() * 0.3) * (this.scoped ? 0.7 : 1) * (n === 0 && d.auto ? 0.5 : 1);
    const side = d.auto ? d.drift * (Math.sin(n * 0.85) * 0.9 + (Math.random() - 0.5) * 0.7) : d.drift * (Math.random() - 0.5) * 2;
    p.pitch = Math.min(1.35, p.pitch + climb);
    p.yaw += side;
    this.recoilLeft = Math.min(0.35, this.recoilLeft + climb * 0.75);
    this.recT = d.auto ? 0.09 : 0.14;
    this.kickV += d.kick * 26;
    this.shake = Math.max(this.shake, d.kick * 2.2);
    if (d.cycle) { this.cycleT = this.cycleMax = d.cycle; this.cycleShell = true; }
    else if (d.casing) this.ejectCasing(d);
    if (d.proj) {
      const v = dir.clone().multiplyScalar(d.proj.speed);
      const start = muzzle.clone();
      this.fx.rocket(start, v, ctx.net.myId);
      ctx.net.event('gun.rk', { o: [start.x, start.y, start.z].map((x) => Math.round(x * 100) / 100), v: [v.x, v.y, v.z].map((x) => Math.round(x * 100) / 100) });
      if (this.ammo[d.id] === 0) this.reload();
      this.drawHud();
      return;
    }
    for (let k = 0; k < d.pellets; k++) {
      const pd = dir.clone();
      if (spread > 0) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
        const right = tmp.crossVectors(pd, UP).normalize();
        const up2 = tmp2.crossVectors(right, pd).normalize();
        pd.addScaledVector(right, Math.cos(a) * r).addScaledVector(up2, Math.sin(a) * r).normalize();
      }
      this.launch(o, pd, d, true, muzzle, k < 3);
    }
    if (this.ammo[d.id] === 0) this.reload();
    this.drawHud();
  }

  /** Start a bullet: simulated from `o` along `dir`, drawn from `muzzle` (the offset fades in flight). */
  private launch(o: THREE.Vector3, dir: THREE.Vector3, d: WDef, mine: boolean, muzzle: THREE.Vector3, visible: boolean): void {
    let m: THREE.Mesh | null = null;
    if (visible) {
      m = new THREE.Mesh(streakG, streakM);
      m.frustumCulled = false;
      m.visible = false;
      this.w.fxRoot.add(m);
    }
    this.shots.push({ p: o.clone(), v: dir.clone().multiplyScalar(d.speed), off: muzzle.clone().sub(o), w: d, dist: 0, mine, m, age: 0 });
    if (this.shots.length > 160) this.killShot(0);
  }
  private killShot(i: number): void {
    const s = this.shots[i];
    if (s.m) this.w.fxRoot.remove(s.m);
    this.shots.splice(i, 1);
  }
  /** Ray against the level: exact if the world offers it, else the stepping wallDist (normal faces the shooter). */
  private rayWorld(o: THREE.Vector3, dir: THREE.Vector3, max: number): { t: number; n: THREE.Vector3; mat: 'hard' | 'wood' | 'glass' } | null {
    if (this.w.ray) { const r = this.w.ray(o, dir, max); return r ? { t: r.t, n: r.n, mat: r.mat ?? 'hard' } : null; }
    const t = this.w.wallDist(o, dir, max);
    if (t >= max) return null;
    const y = o.y + dir.y * t;
    return { t, n: y < 0.05 ? new THREE.Vector3(0, 1, 0) : dir.clone().negate().setY(0).normalize(), mat: 'hard' };
  }

  private stepShots(dt: number): void {
    const dir = new THREE.Vector3();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.age += dt;
      s.v.y -= GRAV * s.w.drop * dt;
      const speed = s.v.length();
      const len = speed * dt;
      dir.copy(s.v).divideScalar(speed);
      let best = len, kind = 0; // 0 nothing, 1 world, 2 character, 3 prop, 4 loose body
      const wall = this.rayWorld(s.p, dir, len);
      if (wall) { best = wall.t; kind = 1; }
      let who: GunTarget | null = null, head = false;
      let prop: { d: number; hit: (dmg: number) => void; mat?: 'hard' | 'wood' | 'glass' } | null = null;
      if (s.mine) {
        for (const tg of this.w.targets()) {
          const h = rayChar(s.p, dir, tg.pos, best);
          if (h) { best = h.t; who = tg; head = h.head; kind = 2; }
        }
        prop = this.w.props?.(s.p, dir, best) ?? null;
        if (prop && prop.d < best) { best = prop.d; kind = 3; who = null; }
      } else if (!this.dead) {
        // other people's bullets stop at me (the damage itself comes from the shooter)
        const h = rayChar(s.p, dir, this.ctx.player.pos, best);
        if (h) { best = h.t; kind = 2; }
      }
      const body = this.phys.rayBody(s.p, dir, best);
      if (body) { best = body.t; kind = 4; }
      s.p.addScaledVector(dir, best);
      s.dist += best;
      // draw: a streak trailing behind the bullet, converging from the muzzle
      if (s.m) {
        const k = Math.max(0, 1 - s.age / 0.07);
        const head3 = tmp.copy(s.p).addScaledVector(s.off, k);
        const tl = Math.min(s.dist, speed * 0.014);
        s.m.position.copy(head3);
        s.m.lookAt(tmp2.copy(head3).addScaledVector(dir, -1));
        s.m.scale.set(1, 1, tl);
        // someone else's bullet whizzing past my face would fill the screen: hide it up close
        s.m.visible = s.age > 0.008 && (s.mine || head3.distanceToSquared(this.ctx.engine.camera.position) > 4);
      }
      if (kind === 0) { if (s.dist > s.w.range * 1.4 || s.age > 3) this.killShot(i); continue; }
      const dmgBase = dmgAt(s.w, s.dist);
      if (kind === 1 && wall) {
        this.phys.impact(s.p, wall.n, wall.mat, s.w.id === 'rifle');
      } else if (kind === 2) {
        if (s.mine || this.ctx.player.thirdPerson) this.phys.impact(s.p, dir.clone().negate(), 'flesh', s.w.id === 'rifle' || head);
        if (who && s.mine) {
          const dmg = dmgBase * (head ? s.w.head : 1);
          const cur = this.pending.get(who.id);
          this.pending.set(who.id, [(cur?.[0] ?? 0) + dmg, s.w.id, head ? 1 : cur?.[2] ?? 0, (cur?.[3] ?? 0) + dir.x, (cur?.[4] ?? 0) + dir.z]);
          const lp = this.lastPush.get(who.id) ?? new THREE.Vector3();
          this.lastPush.set(who.id, lp.multiplyScalar(0.5).add(tmp2.set(dir.x, 0, dir.z).multiplyScalar(2 + s.w.knock)));
          this.markT = head ? 0.2 : 0.12;
          if (head) this.hud.mark.classList.add('head');
          this.ctx.sfx('hitmark');
        }
      } else if (kind === 3 && prop) {
        prop.hit(dmgBase);
        this.phys.impact(s.p, dir.clone().negate(), prop.mat ?? 'hard');
      } else if (kind === 4 && body) {
        this.phys.push(body.b, tmp2.copy(dir).multiplyScalar(1.2 + s.w.knock * 1.5).setY(1 + s.w.knock * 0.4), 1.2);
        this.phys.spark(s.p, dir.clone().negate(), 3);
      }
      this.killShot(i);
    }
  }

  /** World point of the ejection port (a little behind the muzzle), `along` shifts it along the barrel. */
  private ejectPoint(out: THREE.Vector3, along = 0): THREE.Vector3 {
    const gun = this.ctx.player.thirdPerson ? this.hand : this.viewGun;
    if (!gun || !this.cur) return this.ctx.player.eye(out);
    gun.updateWorldMatrix(true, false);
    const z = { pistol: -0.06, smg: -0.12, shotgun: -0.15, rifle: -0.12, launcher: 0 }[this.cur];
    return out.set(0.03, 0.08, z + along).applyMatrix4(gun.matrixWorld);
  }
  private ejectCasing(d: WDef): void {
    if (!d.casing) return;
    const cam = this.ctx.engine.camera;
    const p = this.ejectPoint(new THREE.Vector3());
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion);
    const v = right.multiplyScalar(3 + Math.random()).addScaledVector(up, 1.6 + Math.random() * 0.8).addScaledVector(back, 0.3 + Math.random() * 0.4);
    this.phys.shell(p, v, d.casing === 2);
  }

  private stepRockets(dt: number): void {
    const rs = this.fx.rockets;
    const def = WEAPONS.launcher, P = def.proj!;
    for (let i = rs.length - 1; i >= 0; i--) {
      const r = rs[i];
      r.t += dt;
      r.v.y -= P.grav * dt;
      const step = r.v.length() * dt;
      const dir = r.v.clone().normalize();
      let boom = r.t > 6;
      const wall = Math.min(this.rayWorld(r.p, dir, step + 0.1)?.t ?? 99, this.w.props?.(r.p, dir, step + 0.1)?.d ?? 99, this.phys.rayBody(r.p, dir, step + 0.1)?.t ?? 99);
      if (wall <= step) { r.p.addScaledVector(dir, wall); boom = true; }
      else {
        r.p.addScaledVector(r.v, dt);
        const chars = r.owner === this.ctx.net.myId ? this.w.targets() : [];
        for (const tg of chars) if (tmp.set(tg.pos.x, tg.pos.y + 1, tg.pos.z).distanceTo(r.p) < 0.9) { boom = true; break; }
        if (r.owner !== this.ctx.net.myId && this.ctx.player.eye(tmp).distanceTo(r.p) < 1.2) boom = true;
      }
      r.m.position.copy(r.p);
      r.m.lookAt(tmp.copy(r.p).add(r.v));
      if (Math.random() < 0.6) this.fx.puff(r.p);
      if (!boom) continue;
      this.w.fxRoot.remove(r.m);
      rs.splice(i, 1);
      this.fx.boom(r.p, P.radius);
      this.ctx.sfx('boom');
      const mine = r.owner === this.ctx.net.myId;
      this.explode(r.p, P.radius, mine);
      if (!mine) continue;
      // splash: only the shooter decides damage
      let hit = false;
      for (const tg of this.w.targets()) {
        const dd = tmp.set(tg.pos.x, tg.pos.y + 0.9, tg.pos.z).distanceTo(r.p);
        if (dd < P.radius) {
          const dmg = P.splash * (1 - (dd / P.radius) * 0.7);
          const cur = this.pending.get(tg.id);
          const dx = tg.pos.x - r.p.x, dz = tg.pos.z - r.p.z;
          this.pending.set(tg.id, [(cur?.[0] ?? 0) + dmg, 'launcher', 0, dx, dz]);
          this.lastPush.set(tg.id, new THREE.Vector3(dx, 0, dz).normalize().multiplyScalar(5));
          hit = true;
        }
      }
      const me = this.ctx.player.eye(tmp).distanceTo(r.p);
      if (me < P.radius * 0.8) this.hurt(P.splash * 0.4 * (1 - me / P.radius), this.ctx.net.myId, 'launcher');
      this.w.blast?.(r.p, P.radius);
      if (hit) { this.markT = 0.15; this.ctx.sfx('hitmark'); }
    }
  }

  private muzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    const m = this.ctx.player.thirdPerson ? this.hand?.userData.muzzle as THREE.Object3D | undefined : this.viewMuzzle;
    if (m) { m.updateWorldMatrix(true, false); return m.getWorldPosition(out); }
    return this.ctx.player.eye(out);
  }

  /** First-person viewmodel in front of the camera (springs: kick, sway, landing, pump/bolt, reload), or the gun in my avatar's hands. */
  private placeGuns(dt: number): void {
    const { ctx } = this;
    const cam = ctx.engine.camera, scene = ctx.engine.scene, p = ctx.player;
    const id = this.dead ? null : this.cur;
    if (this.viewId !== id) {
      if (this.view) scene.remove(this.view);
      this.view = null; this.viewMuzzle = null; this.viewGun = null;
      if (id) { const g = buildGun(id); g.root.scale.setScalar(0.7); g.root.position.z = 0.12; this.view = new THREE.Group(); this.view.add(g.root); this.viewMuzzle = g.muzzle; this.viewGun = g.root; scene.add(this.view); }
      this.viewId = id;
    }
    if (this.handId !== id) {
      if (this.hand) p.avatar.root.remove(this.hand);
      this.hand = null;
      if (id) { const g = buildGun(id); this.hand = g.root; this.hand.userData.muzzle = g.muzzle; p.avatar.root.add(this.hand); }
      this.handId = id;
    }
    // springs
    const acc = -260 * this.kick - 22 * this.kickV;
    this.kickV += acc * dt;
    this.kick += this.kickV * dt;
    let dyaw = p.yaw - this.lastYaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    const dpitch = p.pitch - this.lastPitch;
    this.lastYaw = p.yaw; this.lastPitch = p.pitch;
    this.swayX = THREE.MathUtils.clamp(this.swayX + dyaw * 0.35, -0.08, 0.08) * Math.exp(-dt * 9);
    this.swayY = THREE.MathUtils.clamp(this.swayY - dpitch * 0.35, -0.06, 0.06) * Math.exp(-dt * 9);
    const air = !p.onGround;
    if (this.wasAir && !air) this.landY = 0.06;
    this.wasAir = air;
    this.landY *= Math.exp(-dt * 8);
    if (this.view) {
      this.view.visible = !p.thirdPerson && !this.scoped;
      const d = this.def();
      const rk = this.reloadT > 0 && d ? 1 - this.reloadT / d.reload : 0; // 0..1 through the reload
      const reloadDip = this.reloadT > 0 ? Math.sin(Math.min(1, rk * 1.15) * Math.PI) * 0.22 : 0;
      const reloadRoll = this.reloadT > 0 ? Math.sin(rk * Math.PI) * 0.6 : 0;
      const cyc = this.cycleT > 0 ? Math.sin((1 - this.cycleT / this.cycleMax) * Math.PI) : 0;
      const t = performance.now() * 0.001;
      const sp = Math.min(1, p.avatar.state.speed);
      const bobX = Math.sin(t * 8.5) * 0.012 * sp, bobY = Math.abs(Math.cos(t * 8.5)) * 0.01 * sp;
      this.view.position.copy(cam.position);
      this.view.quaternion.copy(cam.quaternion);
      this.view.translateX(0.2 + this.swayX * 0.5 + bobX);
      this.view.translateY(-0.19 - reloadDip + bobY - this.landY + this.swayY * 0.5 - Math.max(0, -this.kick) * 0.4);
      this.view.translateZ(-0.5 + Math.max(0, this.kick) * 0.09 + (d?.id === 'shotgun' ? cyc * 0.05 : 0));
      this.view.rotateX(Math.max(0, this.kick) * 0.35 - reloadDip * 1.5 + this.swayY * 2);
      this.view.rotateY(this.swayX * 1.5);
      this.view.rotateZ(reloadRoll + (d?.id === 'rifle' ? cyc * 0.35 : 0) - this.swayX);
    }
    if (this.hand) { placeHeld(this.hand, p.pitch); this.hand.position.z += Math.max(0, this.kick) * 0.05; this.hand.rotation.x += Math.max(0, this.kick) * 0.2; }
  }

  /** Guns in other players' hands + their muzzle flashes, bullets and casings. */
  private remoteGuns(dt: number): void {
    const { ctx } = this;
    const seen = new Set<string>();
    const world = ctx.player.world?.id ?? '';
    for (const r of ctx.net.others(world)) {
      const [wid, firing] = r.gear.split(':') as [WeaponId, string];
      if (!r.gear || !WEAPONS[wid] || r.mount) continue;
      seen.add(r.id);
      let g = this.remote.get(r.id);
      if (g && g.id !== wid) { r.root.remove(g.g); g = undefined; }
      if (!g) {
        const b = buildGun(wid);
        r.root.add(b.root);
        g = { g: b.root, muzzle: b.muzzle, id: wid, t: 0 };
        this.remote.set(r.id, g);
      }
      if (g.g.parent !== r.root) r.root.add(g.g);
      placeHeld(g.g, r.pitch);
      g.t -= dt;
      if (firing === '1' && g.t <= 0) {
        const d = WEAPONS[wid];
        g.t = 1 / d.rate;
        g.muzzle.updateWorldMatrix(true, false);
        const m = g.muzzle.getWorldPosition(new THREE.Vector3());
        this.fx.flash(m, wid === 'shotgun');
        if (!d.proj) {
          const yaw = r.root.rotation.y, pc = Math.cos(r.pitch);
          const dir = new THREE.Vector3(-Math.sin(yaw) * pc, Math.sin(r.pitch), -Math.cos(yaw) * pc);
          const eye = new THREE.Vector3(r.root.position.x, r.root.position.y + 1.6, r.root.position.z);
          for (let k = 0; k < Math.min(3, d.pellets); k++) {
            const pd = dir.clone();
            if (d.pellets > 1) pd.add(new THREE.Vector3((Math.random() - 0.5) * d.spread * 2, (Math.random() - 0.5) * d.spread * 2, (Math.random() - 0.5) * d.spread * 2)).normalize();
            this.launch(eye, pd, d, false, m, true);
          }
          if (d.casing && r.root.position.distanceTo(ctx.player.pos) < 25) {
            const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
            this.phys.shell(m.clone().addScaledVector(dir, -0.3), right.multiplyScalar(2.2).setY(2), d.casing === 2);
          }
        }
        if (r.root.position.distanceTo(ctx.player.pos) < 70) ctx.sfx(d.snd);
      }
    }
    for (const [id, g] of this.remote) if (!seen.has(id)) { g.g.parent?.remove(g.g); this.remote.delete(id); }
  }

  /** Bots and other simulated shooters: flash, a bullet towards `to`, a casing and the sound. */
  shotFx(from: THREE.Vector3, to: THREE.Vector3, w: WeaponId): void {
    const d = WEAPONS[w];
    this.fx.flash(from, w === 'shotgun');
    if (!d.proj) {
      const dir = tmp.subVectors(to, from).normalize().clone();
      for (let k = 0; k < Math.min(3, d.pellets); k++) {
        const pd = dir.clone();
        if (d.pellets > 1) pd.add(new THREE.Vector3((Math.random() - 0.5) * d.spread * 2, (Math.random() - 0.5) * d.spread * 2, (Math.random() - 0.5) * d.spread * 2)).normalize();
        this.launch(from, pd, d, false, from, true);
      }
      if (d.casing && from.distanceTo(this.ctx.player.pos) < 25) this.phys.shell(from.clone().addScaledVector(dir, -0.3), new THREE.Vector3(-dir.z * 2.2, 2, dir.x * 2.2), d.casing === 2);
    }
    if (from.distanceTo(this.ctx.player.pos) < 70) this.ctx.sfx(d.snd);
  }

  dispose(): void {
    this.offs.forEach((f) => f());
    if (this.view) this.ctx.engine.scene.remove(this.view);
    if (this.hand) this.ctx.player.avatar.root.remove(this.hand);
    for (const g of this.remote.values()) g.g.parent?.remove(g.g);
    while (this.shots.length) this.killShot(0);
    this.fx.clear();
    this.phys.dispose();
    this.hud.root.remove();
    this.ctx.input.mouseUse = true;
    if (this.fovBack !== null) this.ctx.player.fovTarget = this.fovBack;
    this.ctx.player.gear = '';
    this.ctx.player.avatar.state.aim = null;
  }
}

/** Gun held at chest height, aimed with the look pitch (avatar root space). */
export function placeHeld(g: THREE.Object3D, pitch: number): void {
  const pc = THREE.MathUtils.clamp(pitch, -1.1, 1.1);
  g.position.set(0.14, 1.3 + Math.sin(pc) * 0.3, -0.38 * Math.cos(pc) - 0.05);
  g.rotation.set(pc, 0, 0);
}

/** Same avatar aim helper for bots (arena). */
export function aimAvatar(a: Avatar, pitch: number | null): void { a.state.aim = pitch; }
