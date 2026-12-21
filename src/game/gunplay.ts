/**
 * Shooting, shared by the city (open world) and the arena modes.
 *
 * - `Gunplay`: my gun: draw (1–5, again = holster), fire (left mouse / RT), reload (R), scope (right mouse /
 *   LT for the rifle), bloom, recoil, ammo, first-person viewmodel or the gun in the avatar's hands,
 *   HUD (ammo, health, hit marker, damage flash), my health and death.
 * - Hits are decided by the shooter against what it sees (interpolated players, bots) and sent in one
 *   batched event `gun.hit` every 0.15 s: [[targetId, damage, weapon, head]]. The victim applies damage to
 *   itself; bots are applied by the host (arena). Deaths are announced by the victim: `gun.ko`.
 * - Others see my gun and muzzle flashes from the pose's `gear` field ("smg:1" while firing): no extra
 *   messages per shot. Rockets are the exception (`gun.rk`, one per launch) so everyone sees the arc.
 */
import * as THREE from 'three';
import type { Avatar } from './Avatar';
import type { WeaponId } from './economy';
import type { WorldContext } from './types';
import { WEAPONS, WEAPON_IDS, buildGun, dmgAt, type WDef } from './weapons';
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
  /** characters I may hit right now (not me) */
  targets(): GunTarget[];
  /** cars, breakable props: nearest hit along the ray before `max`, applied with hit() */
  props?(o: THREE.Vector3, dir: THREE.Vector3, max: number): { d: number; hit: (dmg: number) => void } | null;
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
const puffG = new THREE.SphereGeometry(0.09, 6, 4);
const boomG = new THREE.SphereGeometry(1, 16, 10);
const rocketG = new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8).rotateX(Math.PI / 2);

interface Fx { m: THREE.Mesh; life: number; max: number; grow: number }
interface Rocket { m: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; owner: string; t: number }

export class GunFx {
  private fx: Fx[] = [];
  readonly rockets: Rocket[] = [];
  constructor(private root: THREE.Object3D) {}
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
  boom(p: THREE.Vector3, r: number): void {
    const m = this.add(boomG, boomM, 0.45, r * 2.2);
    m.position.copy(p);
    m.scale.setScalar(0.3);
  }
  rocket(p: THREE.Vector3, v: THREE.Vector3, owner: string): void {
    const m = new THREE.Mesh(rocketG, rocketM);
    m.position.copy(p);
    this.root.add(m);
    this.rockets.push({ m, p: p.clone(), v: v.clone(), owner, t: 0 });
  }
  step(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      (f.m.material as THREE.MeshBasicMaterial).opacity = k * 0.9;
      if (f.grow) f.m.scale.addScalar(f.grow * dt);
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

function hudEl(): { root: HTMLElement; ammo: HTMLElement; name: HTMLElement; hp: HTMLElement; hpBar: HTMLElement; mark: HTMLElement; hurt: HTMLElement; scope: HTMLElement } {
  const root = document.createElement('div');
  root.className = 'gun-hud';
  root.innerHTML = '<div class="gh-ammo"><b></b><small></small></div><div class="gh-hp"><i></i><b></b></div><div class="gh-mark">✕</div><div class="gh-hurt"></div><div class="gh-scope"></div>';
  document.getElementById('hud')!.append(root);
  const q = (s: string) => root.querySelector(s) as HTMLElement;
  return { root, ammo: q('.gh-ammo b'), name: q('.gh-ammo small'), hp: q('.gh-hp b'), hpBar: q('.gh-hp i'), mark: q('.gh-mark'), hurt: q('.gh-hurt'), scope: q('.gh-scope') };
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
}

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
  private kickV = 0;
  private firingT = 0;
  private sendT = 0;
  private pending = new Map<string, [number, WeaponId, number]>();
  private view: THREE.Group | null = null;
  private viewMuzzle: THREE.Object3D | null = null;
  private viewId: WeaponId | null = null;
  private hand: THREE.Group | null = null;
  private handId: WeaponId | null = null;
  readonly fx: GunFx;
  private hud = hudEl();
  private offs: (() => void)[] = [];
  private markT = 0;
  private hurtT = 0;
  private remote = new Map<string, { g: THREE.Group; muzzle: THREE.Object3D; id: WeaponId; t: number }>();

  constructor(private ctx: WorldContext, private w: GunWorld, private o: GunplayOpts) {
    this.maxHp = o.maxHp ?? 100;
    this.hp = this.maxHp;
    this.fx = new GunFx(w.fxRoot);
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
    this.drawHud();
  }

  /** Other modules listen to this for bots (host). */
  static hitsOf(d: unknown): [string, number, WeaponId, number][] {
    const h = (d as { h?: unknown })?.h;
    return Array.isArray(h) ? (h.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'number') as [string, number, WeaponId, number][]) : [];
  }
  private onHits(d: unknown, from: string): void {
    for (const [id, dmg, wid] of Gunplay.hitsOf(d)) {
      if (id !== this.ctx.net.myId || from === this.ctx.net.myId) continue;
      if (!this.accept(from)) continue;
      const ok = this.guard.take(from, id, wid, dmg);
      if (ok > 0) this.hurt(ok, from, wid);
    }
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
    this.cool = 0.25;
    this.scoped = false;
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
    this.drawHud();
  }
  refill(): void { for (const id of WEAPON_IDS) this.ammo[id] = WEAPONS[id].mag; this.drawHud(); }
  heal(full = true, amount = 0): void { this.hp = full ? this.maxHp : Math.min(this.maxHp, this.hp + amount); this.dead = false; this.drawHud(); }

  hurt(dmg: number, by: string, w: WeaponId): void {
    if (this.dead || dmg <= 0) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.sinceHurt = 0;
    this.hurtT = 0.5;
    this.ctx.sfx('hurt');
    if (this.hp <= 0) {
      this.dead = true;
      this.ctx.net.event('gun.ko', { v: this.ctx.net.myId, by, w });
      this.o.onDeath(by, w);
    }
    this.drawHud();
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

  /** Per frame. Returns true while the scope is up (world may change FOV). */
  update(dt: number): void {
    const { ctx } = this;
    const input = ctx.input, p = ctx.player, cam = ctx.engine.camera;
    if (!this.w.allowed() && this.cur && !this.o.alwaysDrawn) { this.cur = null; this.drawHud(); }
    input.mouseUse = !this.cur;
    this.sinceHurt += dt;
    if (this.o.regen && this.sinceHurt > 5 && this.hp < this.maxHp && !this.dead) { this.hp = Math.min(this.maxHp, this.hp + dt * 12); this.drawHud(); }
    this.cool -= dt;
    this.bloomV = Math.max(0, this.bloomV - dt * 0.12);
    this.kickV *= Math.exp(-dt * 14);
    this.firingT -= dt;
    const d = this.def();
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0 && d) { this.ammo[d.id] = d.mag; this.drawHud(); }
    }
    const trig = !input.blocked && !this.dead && (input.held('Mouse0') || input.held('Pad7'));
    const aimKey = input.held('Mouse2') || input.held('Pad6');
    this.scoped = !!d?.zoom && aimKey && this.reloadT <= 0 && !this.dead;
    if (d && trig && (d.auto || !this.trigPrev) && this.cool <= 0 && this.reloadT <= 0 && !this.dead) {
      if (this.ammo[d.id] > 0) this.fire(d);
      else { ctx.sfx('empty'); this.cool = 0.3; this.reload(); }
    }
    this.trigPrev = trig;
    // FOV: scope
    if (this.scoped && d?.zoom) {
      if (this.fovBack === null) this.fovBack = p.fovTarget;
      p.fovTarget = d.zoom;
      cam.fov += (d.zoom - cam.fov) * Math.min(1, dt * 10);
      cam.updateProjectionMatrix();
    } else if (this.fovBack !== null) { p.fovTarget = this.fovBack; this.fovBack = null; }
    this.hud.scope.classList.toggle('on', this.scoped);
    // pose for others + my avatar
    p.gear = d && !this.dead ? `${d.id}:${this.firingT > 0 ? 1 : 0}` : '';
    p.avatar.state.aim = d && !p.mount ? p.pitch : null;
    this.placeGuns(dt);
    this.stepRockets(dt);
    this.fx.step(dt);
    this.remoteGuns(dt);
    // flush hits
    this.sendT -= dt;
    if (this.pending.size && this.sendT <= 0) {
      this.sendT = 0.15;
      ctx.net.event('gun.hit', { h: [...this.pending].map(([id, [dm, w, hd]]) => [id, Math.round(dm), w, hd]) });
      this.pending.clear();
    }
    this.markT -= dt;
    this.hud.mark.classList.toggle('on', this.markT > 0);
    this.hurtT -= dt;
    this.hud.hurt.style.opacity = String(Math.max(0, this.hurtT) * 1.6 + (this.hp < 30 && !this.dead ? 0.25 : 0));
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
    ctx.sfx(d.snd);
    const o = new THREE.Vector3(), dir = new THREE.Vector3();
    this.aimRay(o, dir);
    const moving = Math.abs(p.avatar.state.speed) > 0.6, air = !p.onGround;
    const spread = (d.spread + this.bloomV) * (moving ? 1.6 : 1) * (air ? 2 : 1) * (this.scoped ? 0.15 : d.zoom ? 3 : 1);
    this.bloomV = Math.min(0.08, this.bloomV + d.bloom);
    const muzzle = this.muzzleWorld(new THREE.Vector3());
    this.fx.flash(muzzle, d.id === 'shotgun' || d.id === 'launcher');
    // recoil
    this.kickV += d.kick;
    p.pitch = Math.min(1.35, p.pitch + d.kick * (0.6 + Math.random() * 0.4));
    p.yaw += (Math.random() - 0.5) * d.kick * 0.5;
    if (d.proj) {
      const v = dir.clone().multiplyScalar(d.proj.speed);
      const start = muzzle.clone();
      this.fx.rocket(start, v, ctx.net.myId);
      ctx.net.event('gun.rk', { o: [start.x, start.y, start.z].map((x) => Math.round(x * 100) / 100), v: [v.x, v.y, v.z].map((x) => Math.round(x * 100) / 100) });
      if (this.ammo[d.id] === 0) this.reload();
      this.drawHud();
      return;
    }
    const wall = this.w.wallDist(o, dir, d.range);
    const targets = this.w.targets();
    let hitAny = false;
    for (let k = 0; k < d.pellets; k++) {
      const pd = dir.clone();
      if (spread > 0) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
        const right = tmp.crossVectors(pd, UP).normalize();
        const up2 = tmp2.crossVectors(right, pd).normalize();
        pd.addScaledVector(right, Math.cos(a) * r).addScaledVector(up2, Math.sin(a) * r).normalize();
      }
      let best = Math.min(wall, d.range), who: GunTarget | null = null, head = false;
      for (const tg of targets) {
        const h = rayChar(o, pd, tg.pos, best);
        if (h) { best = h.t; who = tg; head = h.head; }
      }
      const prop = !who ? this.w.props?.(o, pd, best) : null;
      const end = o.clone().addScaledVector(pd, prop ? prop.d : best);
      if (k < 3) this.fx.tracer(muzzle, end);
      if (who) {
        const dmg = dmgAt(d, best) * (head ? d.head : 1);
        const cur = this.pending.get(who.id);
        this.pending.set(who.id, [(cur?.[0] ?? 0) + dmg, d.id, head ? 1 : cur?.[2] ?? 0]);
        hitAny = true;
        this.fx.puff(end);
      } else if (prop) { prop.hit(dmgAt(d, prop.d)); this.fx.puff(end); }
      else if (best < d.range) this.fx.puff(end);
    }
    if (hitAny) { this.markT = 0.12; ctx.sfx('hitmark'); }
    if (this.ammo[d.id] === 0) this.reload();
    this.drawHud();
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
      const wall = Math.min(this.w.wallDist(r.p, dir, step + 0.1), this.w.props?.(r.p, dir, step + 0.1)?.d ?? 99);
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
      if (r.owner !== this.ctx.net.myId) continue;
      // splash: only the shooter decides damage
      let hit = false;
      for (const tg of this.w.targets()) {
        const dd = tmp.set(tg.pos.x, tg.pos.y + 0.9, tg.pos.z).distanceTo(r.p);
        if (dd < P.radius) {
          const dmg = P.splash * (1 - (dd / P.radius) * 0.7);
          const cur = this.pending.get(tg.id);
          this.pending.set(tg.id, [(cur?.[0] ?? 0) + dmg, 'launcher', 0]);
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

  /** First-person viewmodel in front of the camera, or the gun in my avatar's hands. */
  private placeGuns(dt: number): void {
    const { ctx } = this;
    const cam = ctx.engine.camera, scene = ctx.engine.scene, p = ctx.player;
    const id = this.dead ? null : this.cur;
    if (this.viewId !== id) {
      if (this.view) scene.remove(this.view);
      this.view = null; this.viewMuzzle = null;
      if (id) { const g = buildGun(id); g.root.scale.setScalar(0.7); g.root.position.z = 0.12; this.view = new THREE.Group(); this.view.add(g.root); this.viewMuzzle = g.muzzle; scene.add(this.view); }
      this.viewId = id;
    }
    if (this.handId !== id) {
      if (this.hand) p.avatar.root.remove(this.hand);
      this.hand = null;
      if (id) { const g = buildGun(id); this.hand = g.root; this.hand.userData.muzzle = g.muzzle; p.avatar.root.add(this.hand); }
      this.handId = id;
    }
    if (this.view) {
      this.view.visible = !p.thirdPerson && !this.scoped;
      const reloadDip = this.reloadT > 0 ? Math.sin(Math.min(1, this.reloadT / (this.def()?.reload ?? 1)) * Math.PI) * 0.25 : 0;
      const bob = Math.sin(performance.now() * 0.009) * 0.008 * Math.min(1, p.avatar.state.speed);
      this.view.position.copy(cam.position);
      this.view.quaternion.copy(cam.quaternion);
      this.view.translateX(0.2);
      this.view.translateY(-0.19 - reloadDip + bob);
      this.view.translateZ(-0.5 + this.kickV * 1.6);
      this.view.rotateX(this.kickV * 2 - reloadDip * 1.5);
    }
    if (this.hand) placeHeld(this.hand, p.pitch);
    void dt;
  }

  /** Guns in other players' hands + their muzzle flashes and tracers. */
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
          const len = this.w.wallDist(m, dir, Math.min(60, d.range));
          this.fx.tracer(m, m.clone().addScaledVector(dir, len));
        }
        if (r.root.position.distanceTo(ctx.player.pos) < 70) ctx.sfx(d.snd);
      }
    }
    for (const [id, g] of this.remote) if (!seen.has(id)) { g.g.parent?.remove(g.g); this.remote.delete(id); }
  }

  /** Bots and other simulated shooters: flash + tracer + sound at a point. */
  shotFx(from: THREE.Vector3, to: THREE.Vector3, w: WeaponId): void {
    this.fx.flash(from, w === 'shotgun');
    if (!WEAPONS[w].proj) this.fx.tracer(from, to);
    if (from.distanceTo(this.ctx.player.pos) < 70) this.ctx.sfx(WEAPONS[w].snd);
  }

  dispose(): void {
    this.offs.forEach((f) => f());
    if (this.view) this.ctx.engine.scene.remove(this.view);
    if (this.hand) this.ctx.player.avatar.root.remove(this.hand);
    for (const g of this.remote.values()) g.g.parent?.remove(g.g);
    this.fx.clear();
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
