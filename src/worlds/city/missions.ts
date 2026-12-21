/**
 * «Кототакси»: city jobs started from phone booths (per player).
 * - Press E at a ringing booth → a cat-person calls a taxi. Drive to them (any car: steal one), stop
 *   next to it, they get in and sit as your passenger, then name a place. Drive there and stop.
 * - With a 25% chance per ride (sooner for the story: the 3rd ride without one forces it) dog-people
 *   ambush you on the way: the city goes dark, crowds of them pour in, you have 30 s to run over as
 *   many as you can. Kills in quick succession build a combo. Stand still and they tear at the car;
 *   once it is wrecked they beat you up and the job fails. Surviving gives the record (`rec.dogs`).
 * - A wrecked car fails the job (the passenger runs off).
 * - First survived ambush: the story reward (smith outfit + lighter, `city.cleared`).
 * Only one city event at a time: booths are off during a race, races are off during a job.
 * Multiplayer: the job is mine, but everybody sees it. I broadcast `city.job` (phase, the cat's look,
 * where it waits, its seat, the destination) on every change and every 3 s, plus the dog-people's
 * positions 4 times a second during the ambush. Others draw a copy of my cat (waiting and waving, then
 * riding in my car) and my dogs; whoever rides with me also gets the destination and the dark city.
 */
import * as THREE from 'three';
import { box, label, mat } from '@/engine/build';
import { Audio } from '@/engine/Audio';
import { Save } from '@/engine/Save';
import { Cycle } from '@/game/cycle';
import { t } from '@/i18n';
import { Avatar, type Outfit } from '@/game/Avatar';
import type { Interactable, WorldContext } from '@/game/types';
import { CELL, cityHit, closedH, groundH } from './gen';
import type { Vehicle } from './vehicles';

type Phase = 'idle' | 'pick' | 'ride' | 'ambush' | 'beaten';
interface Dog { a: Avatar; dead: number; hd: number; atk: number; off: number; spd: number }
interface Booth { x: number; z: number; g: THREE.Group; lamp: THREE.MeshStandardMaterial }
/** Another player's job as seen here. */
interface Ghost {
  ph: string; cat: Avatar | null; look: string; x: number; z: number; seat: number; dx: number; dz: number; n: number;
  dogs: { a: Avatar; x: number; z: number; tx: number; tz: number }[]; at: number;
}
interface JobMsg { ph: string; f: number; o: number; x: number; z: number; s: number; dx: number; dz: number; n: number }

const CAT_COLORS = [0xc9854a, 0x8a8d96, 0xe8e0d0, 0x3a3a44, 0xd88a3a];
const DOG_COLORS = [0x4a3a34, 0x55505a, 0x6a2a2a, 0x2a2a30];
const npcOutfit = (fur: number, kind: 'cat' | 'dog', i: number): Outfit => ({
  id: kind + i, name: kind, shirt: kind === 'cat' ? [0x5be3a8, 0xffd24a, 0x6aa3ff][i % 3] : [0x2a2028, 0x3a1a1a, 0x1e2630][i % 3], pants: 0x2a2540, skin: fur, hair: fur, shoes: 0x1a1626,
  hat: kind === 'cat' ? 'catEars' : 'dogEars', hatColor: fur,
});
const AMBUSH_S = 30;
const COMBO_GAP = 2.2;
const PLACES = ['ci.pl.0', 'ci.pl.1', 'ci.pl.2', 'ci.pl.3', 'ci.pl.4', 'ci.pl.5', 'ci.pl.6', 'ci.pl.7'] as const;

/** Booth spots: on the sidewalk of a horizontal road, between the street trees. */
export function boothCells(): [number, number][] {
  const out: [number, number][] = [[2, -2], [-3, 1]];
  for (let cx = -7; cx <= 7; cx++) for (let cz = -7; cz <= 7; cz++) {
    if (Math.abs(cx) <= 1 && Math.abs(cz) <= 1) continue;
    let h = ((cx * 48271) ^ (cz * 69621)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
    if (h % 100 < 7 && !closedH(cx, cz) && !out.some(([a, b]) => Math.abs(a - cx) + Math.abs(b - cz) < 3)) out.push([cx, cz]);
  }
  return out;
}

export interface MissionHooks {
  /** the car I drive, or null */
  car(): Vehicle | null;
  /** hurt my car through the fleet (smoke, fire, wreck rules) */
  hurtCar(amount: number): void;
  /** throw me out of my car */
  eject(): void;
  knock(vx: number, vy: number, vz: number): void;
  shake(k: number): void;
  /** a race is running (no jobs then) */
  busy(): boolean;
  /** world position + heading of seat `seat` in player `id`'s car (null if they are not driving) */
  seatOf(id: string, seat: number, out: THREE.Vector3): { pos: THREE.Vector3; yaw: number } | null;
  /** id of the driver whose car I sit in, or null */
  ridingWith(): string | null;
}

export class CityMissions {
  phase: Phase = 'idle';
  readonly interactables: Interactable[] = [];
  private booths: Booth[] = [];
  private cat: Avatar | null = null;
  private catBeam: THREE.Mesh;
  private catCar: Vehicle | null = null;
  private pick = new THREE.Vector3();
  private dest = new THREE.Vector3();
  private destName = '';
  private destMark: THREE.Group;
  private dogs: Dog[] = [];
  private puffs: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = [];
  private puffG = new THREE.SphereGeometry(1, 8, 6);
  private puffM = new THREE.MeshBasicMaterial({ color: 0x6a5a50, transparent: true, opacity: 0.8 });
  private ambushIn = -1; // m of driving left before the ambush (-1 = none this ride)
  private lastP = new THREE.Vector2();
  private tLeft = 0;
  private score = 0;
  private kills = 0;
  private combo = 0;
  private comboT = 0;
  private beatT = 0;
  private hits = 0;
  private hitT = 0;
  private ringT = 0;
  private wasDark = false;
  private comboEl: HTMLElement;
  private offs: (() => void)[] = [];
  private focus = new THREE.Vector3();
  private look = [0, 0];
  private catSeat = 1;
  private destIdx = 0;
  private sendT = 0;
  private dogT = 0;
  private sentPh = '';
  /** other players' jobs, drawn here */
  private ghosts = new Map<string, Ghost>();
  private ghostDest: THREE.Group;
  private ghostDark = false;

  constructor(private ctx: WorldContext, private root: THREE.Object3D, private setMood: (dark: boolean) => void, private h: MissionHooks) {
    const glassM = new THREE.MeshPhysicalMaterial({ color: 0xbfe4ff, roughness: 0.05, transparent: true, opacity: 0.28 });
    const frameM = mat(0xc8302a, { roughness: 0.45, metalness: 0.3 });
    const darkM = mat(0x1a1a20, { roughness: 0.6 });
    for (const [cx, cz] of boothCells()) {
      const x = cx * CELL + 18, z = cz * CELL + 5.45;
      if (cityHit(x, z, 0.6)) continue;
      const g = new THREE.Group();
      g.position.set(x, groundH(x, z), z);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.08, 2.3, 0.08, frameM, { parent: g, x: sx * 0.46, y: 1.15, z: sz * 0.42 });
      box(1.0, 0.16, 0.92, frameM, { parent: g, y: 2.36 }, 0.04);
      box(1.0, 0.06, 0.92, darkM, { parent: g, y: 0.03 });
      for (const s of [-1, 1]) box(0.02, 2.1, 0.84, glassM, { parent: g, x: s * 0.46, y: 1.15, shadow: false });
      box(0.92, 2.1, 0.02, glassM, { parent: g, y: 1.15, z: -0.42, shadow: false });
      box(0.92, 2.1, 0.04, frameM, { parent: g, y: 1.15, z: 0.42 });
      // phone on the back wall
      box(0.24, 0.36, 0.1, darkM, { parent: g, y: 1.35, z: 0.36 });
      box(0.06, 0.26, 0.08, mat(0x2a2a30), { parent: g, x: -0.16, y: 1.38, z: 0.3 });
      const lamp = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffd24a, emissiveIntensity: 0.6 });
      box(0.5, 0.1, 0.5, lamp, { parent: g, y: 2.5, shadow: false });
      const sign = label(t('ci.taxiSign'), 0.96, 0.22, { bg: '#16121f', fg: '#ffd24a' });
      sign.position.set(0, 2.18, -0.47);
      sign.rotation.y = Math.PI;
      g.add(sign);
      root.add(g);
      this.booths.push({ x, z, g, lamp });
    }
    this.catBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 60, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x5be3a8, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    this.catBeam.visible = false;
    root.add(this.catBeam);
    // destination: a ring on the street + a tall beam
    this.destMark = new THREE.Group();
    const dm = new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.7, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.2, 40).rotateX(-Math.PI / 2), dm);
    ring.position.y = 0.05;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 70, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    beam.position.y = 35;
    this.destMark.add(ring, beam);
    this.destMark.visible = false;
    root.add(this.destMark);
    this.ghostDest = this.destMark.clone();
    this.ghostDest.visible = false;
    root.add(this.ghostDest);
    this.comboEl = document.createElement('div');
    this.comboEl.className = 'dogcombo';
    document.getElementById('hud')?.append(this.comboEl);

    this.interactables.push({
      id: 'booth', radius: 1.8, at: this.focus,
      label: () => (this.phase === 'idle' ? t('ci.call') : t('ci.callBusy')),
      enabled: () => !!this.nearBooth() && !h.car(),
      use: () => this.answer(),
    });
    this.offs.push(ctx.input.on('action', (a) => { if (a === 'quit' && this.active) this.fail(t('ci.quit')); }));
    this.offs.push(
      ctx.net.onEvent('city.job', (d, from) => { if (from !== ctx.net.myId) this.onJob(from, d as JobMsg); }),
      ctx.net.onEvent('city.dogs', (d, from) => { if (from !== ctx.net.myId) this.onDogs(from, (d as { d: number[] })?.d ?? []); }),
    );
  }

  /** Tester shortcut: a cat in my car and the ambush right now. */
  devAmbush(): void {
    const car = this.h.car();
    if (!car || car.passSeats.length === 0) return;
    this.endAll();
    this.look = [0, 0];
    this.cat = new Avatar(npcOutfit(CAT_COLORS[0], 'cat', 0));
    this.cat.sit(true);
    this.cat.root.scale.setScalar(0.88);
    this.root.add(this.cat.root);
    this.catCar = car;
    this.catSeat = car.passSeats[car.passSeats.length - 1];
    this.sidewalk(car.x, car.z, 140, 260, this.dest);
    this.destName = t(PLACES[0]);
    this.startAmbush();
  }

  /** A job is running: no race may start. */
  get active(): boolean { return this.phase !== 'idle'; }

  private nearBooth(): Booth | null {
    const p = this.ctx.player.pos;
    for (const b of this.booths) if (Math.hypot(b.x - p.x, b.z - p.z) < 1.9 && p.y < groundH(b.x, b.z) + 1) { this.focus.set(b.x, groundH(b.x, b.z) + 1.4, b.z); return b; }
    return null;
  }

  /** A sidewalk spot `dmin..dmax` m from (cx, cz) that is not inside a building. */
  private sidewalk(cx: number, cz: number, dmin: number, dmax: number, out: THREE.Vector3): THREE.Vector3 {
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * Math.PI * 2, d = dmin + Math.random() * (dmax - dmin);
      let x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (Math.random() < 0.5) x = Math.round(x / CELL) * CELL + (Math.random() < 0.5 ? -5.6 : 5.6);
      else z = Math.round(z / CELL) * CELL + (Math.random() < 0.5 ? -5.6 : 5.6);
      // not in an intersection, not near the plaza/church
      const ix = Math.abs(x - Math.round(x / CELL) * CELL), iz = Math.abs(z - Math.round(z / CELL) * CELL);
      if ((ix < 7 && iz < 7) || cityHit(x, z, 1) || Math.hypot(x - 15, z) < 25) continue;
      return out.set(x, groundH(x, z), z);
    }
    return out.set(cx + dmin, 0, Math.round(cz / CELL) * CELL + 5.6);
  }

  private answer(): void {
    if (this.phase !== 'idle') { this.ctx.hud.toast(t('ci.callBusy')); return; }
    if (this.h.busy()) { this.ctx.hud.toast(t('ci.raceBusy')); this.ctx.sfx('bad'); return; }
    const p = this.ctx.player.pos;
    this.sidewalk(p.x, p.z, 70, 150, this.pick);
    this.look = [(Math.random() * 5) | 0, (Math.random() * 3) | 0];
    this.cat = new Avatar(npcOutfit(CAT_COLORS[this.look[0]], 'cat', this.look[1]));
    this.cat.root.position.copy(this.pick);
    this.root.add(this.cat.root);
    this.catBeam.visible = true;
    this.phase = 'pick';
    this.catCar = null;
    this.ctx.sfx('pickup');
    this.ctx.hud.toast(t('ci.called'), true, 5000);
  }

  private clearCat(): void {
    if (this.cat) { this.cat.root.parent?.remove(this.cat.root); this.cat.dispose(); this.cat = null; }
    this.catBeam.visible = false;
    this.catCar = null;
  }
  private clearDogs(): void {
    for (const d of this.dogs) { this.root.remove(d.a.root); d.a.dispose(); }
    this.dogs = [];
  }
  private endAll(): void {
    this.clearCat();
    this.clearDogs();
    this.destMark.visible = false;
    this.phase = 'idle';
    this.ambushIn = -1;
    this.comboEl.classList.remove('on');
    this.ctx.hud.status('');
    if (this.wasDark) { this.setMood(false); this.wasDark = false; }
  }
  private fail(msg: string): void {
    this.ctx.hud.toast(msg, true, 4000);
    this.ctx.sfx('bad');
    if (this.cat) { const c = this.cat.root.position; this.poof(c, 0xc9854a); }
    this.endAll();
  }

  private poof(at: THREE.Vector3, color: number): void {
    const m = this.puffM.clone();
    m.color.setHex(color);
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(this.puffG, m);
      s.scale.setScalar(0.18 + Math.random() * 0.2);
      s.position.copy(at).add(new THREE.Vector3(0, 1, 0));
      this.root.add(s);
      this.puffs.push({ m: s, v: new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5 + 2, (Math.random() - 0.5) * 6), t: 1 });
    }
  }

  // ---- the ambush ----
  private startAmbush(): void {
    this.phase = 'ambush';
    this.tLeft = AMBUSH_S;
    this.score = this.kills = this.combo = this.hits = 0;
    this.comboT = 0;
    this.wasDark = true;
    this.setMood(true);
    this.ctx.hud.toast(t('ci.ambush'), true, 4500);
    this.ctx.sfx('over');
    this.h.shake(0.6);
    Save.set('city.noAmbush', 0);
    for (let k = 0; k < 3; k++) this.horde(k === 0 ? 30 : 45 + k * 15);
  }
  /** A crowd of 6–9 dog-people around a road point `d` m ahead (or around me when on foot). */
  private horde(d: number): void {
    const car = this.h.car();
    const p = this.ctx.player.pos;
    const hd = car ? car.heading + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2;
    let cx = (car?.x ?? p.x) - Math.sin(hd) * d, cz = (car?.z ?? p.z) - Math.cos(hd) * d;
    // snap the crowd onto the nearest road so it blocks the street
    if (Math.abs(cx - Math.round(cx / CELL) * CELL) < Math.abs(cz - Math.round(cz / CELL) * CELL)) cx = Math.round(cx / CELL) * CELL;
    else cz = Math.round(cz / CELL) * CELL;
    const n = 6 + ((Math.random() * 4) | 0);
    const lv = Cycle.level();
    for (let i = 0; i < n && this.dogs.length < 16; i++) {
      const x = cx + (Math.random() - 0.5) * 8, z = cz + (Math.random() - 0.5) * 8;
      if (cityHit(x, z, 0.5)) continue;
      const a = new Avatar(npcOutfit(DOG_COLORS[i % 4], 'dog', i));
      a.root.position.set(x, groundH(x, z), z);
      this.root.add(a.root);
      this.dogs.push({ a, dead: -1, hd: 0, atk: 0, off: Math.random() * Math.PI * 2, spd: 6 + Math.random() * 1.6 + lv * 0.5 });
    }
  }
  private killDog(d: Dog, byCar: boolean): void {
    d.dead = 0;
    this.kills++;
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = COMBO_GAP;
    const mult = 1 + Math.floor((this.combo - 1) / 3);
    this.score += mult;
    this.poof(d.a.root.position, 0x6a5a50);
    this.ctx.sfx(byCar ? 'thud' : 'hit');
    if (byCar) this.h.shake(0.25);
    this.drawCombo(mult);
  }
  private drawCombo(mult: number): void {
    const el = this.comboEl;
    el.innerHTML = `<b>${this.score}</b><span>${t('ci.combo', { n: this.combo, m: mult })}</span>`;
    el.classList.add('on');
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }
  /** Gunfire: nearest dog-person along a ray (the city's gun props hook). */
  ray(o: THREE.Vector3, dir: THREE.Vector3, max: number): { d: number; hit: (dmg: number) => void } | null {
    if (this.phase !== 'ambush' && this.phase !== 'beaten') return null;
    let best = max, hit: Dog | null = null;
    for (const d of this.dogs) {
      if (d.dead >= 0) continue;
      const c = d.a.root.position;
      const ex = c.x - o.x, ey = c.y + 1 - o.y, ez = c.z - o.z;
      const tt = ex * dir.x + ey * dir.y + ez * dir.z;
      if (tt <= 0 || tt >= best) continue;
      const px = ex - dir.x * tt, py = ey - dir.y * tt, pz = ez - dir.z * tt;
      if (px * px + py * py * 0.3 + pz * pz < 0.5 * 0.5) { best = tt; hit = d; }
    }
    if (!hit) return null;
    const d = hit;
    return { d: best, hit: () => { if (d.dead < 0) this.killDog(d, false); } };
  }

  private finishAmbush(): void {
    const rec = Save.get('rec.dogs', 0);
    const best = this.score > rec;
    if (best) Save.set('rec.dogs', this.score);
    if (this.score > 0) void this.ctx.wallet.earn('rec.dogs', this.score);
    this.ctx.wallet.track('dogs', this.kills);
    for (const d of this.dogs) if (d.dead < 0) this.poof(d.a.root.position, 0x3a2a2a);
    this.clearDogs();
    this.setMood(false);
    this.wasDark = false;
    this.comboEl.classList.remove('on');
    this.ctx.hud.status('');
    this.ctx.sfx('win');
    this.ctx.hud.toast(t('ci.survived', { n: this.kills, s: this.score }) + (best && rec ? ' · ' + t('g.newBest') : ''), true, 5000);
    if (!this.ctx.flag('city.cleared')) {
      this.ctx.flag('city.cleared', true);
      void this.ctx.wallet.earn('city.cleared');
      this.ctx.items.give('lighter');
      this.ctx.hud.toast(t('ci.cleared'), true, 6000);
    }
    if (this.kills >= 25) this.ctx.flag('ach.dogs25', true);
    this.phase = this.cat ? 'ride' : 'idle';
    if (!this.cat) this.endAll();
  }

  private stepDogs(dt: number, car: Vehicle | null): void {
    const p = this.ctx.player.pos;
    const tx = car ? car.x : p.x, tz = car ? car.z : p.z;
    const sp = car ? Math.abs(car.speed) : 0;
    const stopped = !car || sp < 3;
    const s = car ? Math.sin(car.heading) : 0, c = car ? Math.cos(car.heading) : 1;
    let attackers = 0;
    for (let i = this.dogs.length - 1; i >= 0; i--) {
      const d = this.dogs[i], a = d.a;
      if (d.dead >= 0) {
        d.dead += dt;
        a.root.scale.setScalar(Math.max(0.01, 1 - d.dead * 3));
        a.root.position.y += dt * 4;
        if (d.dead > 0.35) { this.root.remove(a.root); a.dispose(); this.dogs.splice(i, 1); }
        continue;
      }
      const P = a.root.position;
      const dx = P.x - tx, dz = P.z - tz, dist = Math.hypot(dx, dz);
      if (dist > 95) { this.root.remove(a.root); a.dispose(); this.dogs.splice(i, 1); continue; }
      // run over: inside the car's box (+ a margin) at speed
      if (car && sp > 6) {
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) < car.def.wid / 2 + 0.45 && Math.abs(lz) < car.def.len / 2 + 0.45) { this.killDog(d, true); car.vx *= 0.97; car.vz *= 0.97; continue; }
      }
      // surround the target: each dog aims at its own spot around it
      const ring = car ? Math.max(car.def.wid, car.def.len) / 2 + 0.7 : 0.9;
      const gx = tx + Math.cos(d.off) * ring, gz = tz + Math.sin(d.off) * ring;
      const gdx = gx - P.x, gdz = gz - P.z, gd = Math.hypot(gdx, gdz);
      const close = dist < ring + 0.9;
      if (close && stopped) {
        // tear at the car / beat me
        a.state.speed = 0;
        a.root.rotation.y = Math.atan2(-dx, -dz) + Math.PI;
        if (d.atk <= 0) { a.act('angry', 1.2); d.atk = 0.55 + Math.random() * 0.3; }
        d.atk -= dt;
        attackers++;
      } else if (gd > 0.2) {
        const v = Math.min(d.spd, gd / dt);
        d.hd = Math.atan2(gdx, gdz);
        let nx = P.x + Math.sin(d.hd) * v * dt, nz = P.z + Math.cos(d.hd) * v * dt;
        if (cityHit(nx, nz, 0.4)) {
          if (!cityHit(nx, P.z, 0.4)) nz = P.z; else if (!cityHit(P.x, nz, 0.4)) nx = P.x; else { nx = P.x; nz = P.z; }
        }
        P.set(nx, groundH(nx, nz), nz);
        a.root.rotation.y = d.hd + Math.PI;
        a.state.speed = v / 2.6;
      }
      a.update(dt);
    }
    // damage while standing still
    if (attackers > 0) {
      this.hitT -= dt;
      if (this.hitT <= 0) {
        this.hitT = 0.45;
        this.ctx.sfx('hit');
        if (car && !car.wrecked) {
          this.h.hurtCar(attackers * 1.7 * (1 + Cycle.level() * 0.25));
          this.h.shake(0.18);
          if (Math.random() < 0.3) this.ctx.hud.toast(t('ci.moveIt'), false, 1400);
        } else if (!car) {
          this.hits++;
          const k = 3 + Math.random() * 2;
          const near = this.dogs.find((q) => q.dead < 0);
          const nx = near ? p.x - near.a.root.position.x : 1, nz = near ? p.z - near.a.root.position.z : 0, nl = Math.hypot(nx, nz) || 1;
          this.h.knock((nx / nl) * k, 3.5, (nz / nl) * k);
        }
      }
    }
    if (this.phase === 'ambush' && this.dogs.filter((q) => q.dead < 0).length < 9) this.horde(35 + Math.random() * 25);
  }

  /** Returns a compass target or null. */
  /** Seat my cat uses in my car (-1 = none), and the seat another player's cat uses in theirs. */
  catSeatOf(id: string): number {
    if (id === this.ctx.net.myId) return this.cat && this.catCar ? this.catSeat : -1;
    const g = this.ghosts.get(id);
    return g && g.ph !== 'pick' && g.cat ? g.seat : -1;
  }

  update(dt: number, time: number): { x: number; z: number; label: string } | null {
    const r = this.step(dt, time);
    this.broadcast(dt);
    const g = this.stepGhosts(dt);
    return r ?? g;
  }

  // ---- multiplayer: my job for the others, their jobs here ----
  private broadcast(dt: number): void {
    const net = this.ctx.net;
    if (!net.online) return;
    const ph = this.phase === 'idle' ? '' : this.phase;
    this.sendT -= dt;
    if (ph !== this.sentPh || (ph && this.sendT <= 0)) {
      this.sendT = 3;
      this.sentPh = ph;
      const m: JobMsg = { ph, f: this.look[0], o: this.look[1], x: r1(this.pick.x), z: r1(this.pick.z), s: this.catCar ? this.catSeat : -1, dx: r1(this.dest.x), dz: r1(this.dest.z), n: this.destIdx };
      net.event('city.job', m);
    }
    if (this.phase === 'ambush' || this.phase === 'beaten') {
      if ((this.dogT -= dt) > 0) return;
      this.dogT = 0.25;
      const d: number[] = [];
      for (const q of this.dogs) if (q.dead < 0) d.push(r1(q.a.root.position.x), r1(q.a.root.position.z));
      net.event('city.dogs', { d });
    }
  }
  private onJob(id: string, m: JobMsg): void {
    let g = this.ghosts.get(id);
    if (!m?.ph) { if (g) this.dropGhost(id, g, true); return; }
    const look = `${m.f}:${m.o}`;
    if (!g) {
      g = { ph: '', cat: null, look: '', x: 0, z: 0, seat: -1, dx: 0, dz: 0, n: 0, dogs: [], at: 0 };
      this.ghosts.set(id, g);
    }
    if (!g.cat || g.look !== look) {
      if (g.cat) { this.root.remove(g.cat.root); g.cat.dispose(); }
      g.cat = new Avatar(npcOutfit(CAT_COLORS[m.f] ?? CAT_COLORS[0], 'cat', m.o | 0));
      this.root.add(g.cat.root);
      g.look = look;
    }
    if (g.ph === 'pick' && m.ph !== 'pick') { g.cat.sit(true); g.cat.root.scale.setScalar(0.88); }
    if (m.ph === 'pick' && g.ph !== 'pick') { g.cat.sit(false); g.cat.root.scale.setScalar(1); }
    Object.assign(g, { ph: m.ph, x: m.x, z: m.z, seat: m.s, dx: m.dx, dz: m.dz, n: m.n, at: performance.now() });
    if (m.ph !== 'ambush' && m.ph !== 'beaten') this.clearGhostDogs(g);
  }
  private onDogs(id: string, d: number[]): void {
    const g = this.ghosts.get(id);
    if (!g) return;
    const n = Math.floor(d.length / 2);
    while (g.dogs.length > n) { const q = g.dogs.pop()!; this.poof(q.a.root.position, 0x6a5a50); this.root.remove(q.a.root); q.a.dispose(); }
    for (let i = 0; i < n; i++) {
      let q = g.dogs[i];
      if (!q) {
        const a = new Avatar(npcOutfit(DOG_COLORS[i % 4], 'dog', i));
        a.root.position.set(d[i * 2], groundH(d[i * 2], d[i * 2 + 1]), d[i * 2 + 1]);
        this.root.add(a.root);
        q = { a, x: d[i * 2], z: d[i * 2 + 1], tx: d[i * 2], tz: d[i * 2 + 1] };
        g.dogs.push(q);
      }
      q.tx = d[i * 2]; q.tz = d[i * 2 + 1];
    }
  }
  private clearGhostDogs(g: Ghost): void {
    for (const q of g.dogs) { this.root.remove(q.a.root); q.a.dispose(); }
    g.dogs = [];
  }
  private dropGhost(id: string, g: Ghost, poof: boolean): void {
    if (g.cat) { if (poof && g.ph !== 'ride') this.poof(g.cat.root.position, 0xc9854a); this.root.remove(g.cat.root); g.cat.dispose(); }
    this.clearGhostDogs(g);
    this.ghosts.delete(id);
  }
  /** Draw the others' cats and dogs; returns my compass target when I ride along in a job. */
  private stepGhosts(dt: number): { x: number; z: number; label: string } | null {
    const here = new Set(this.ctx.net.playersIn('city'));
    const riding = this.h.ridingWith();
    let target: { x: number; z: number; label: string } | null = null;
    let dark = false;
    const p = this.ctx.player.pos;
    const tmp = new THREE.Vector3();
    for (const [id, g] of this.ghosts) {
      if (!here.has(id) || performance.now() - g.at > 9000) { this.dropGhost(id, g, false); continue; }
      const cat = g.cat;
      if (cat) {
        if (g.ph === 'pick') {
          cat.root.position.set(g.x, groundH(g.x, g.z), g.z);
          const o = this.ctx.net.others('city').find((q) => q.id === id)?.root.position ?? p;
          cat.root.rotation.y = Math.atan2(o.x - g.x, o.z - g.z) + Math.PI;
          if (Math.hypot(o.x - g.x, o.z - g.z) < 30 && !cat.state.emote) cat.act('wave', 2);
          cat.root.visible = true;
        } else {
          const at = g.seat >= 0 ? this.h.seatOf(id, g.seat, tmp) : null;
          cat.root.visible = !!at;
          if (at) { cat.root.position.copy(at.pos); cat.root.rotation.set(0, at.yaw, 0); }
        }
        cat.update(dt);
      }
      const k = Math.min(1, dt * 6);
      for (const q of g.dogs) {
        const dx = q.tx - q.x, dz = q.tz - q.z;
        q.x += dx * k; q.z += dz * k;
        q.a.root.position.set(q.x, groundH(q.x, q.z), q.z);
        if (Math.hypot(dx, dz) > 0.05) q.a.root.rotation.y = Math.atan2(dx, dz);
        q.a.state.speed = Math.min(2, Math.hypot(dx, dz) * 4);
        q.a.update(dt);
      }
      if (riding === id && g.ph !== 'pick') {
        target = { x: g.dx, z: g.dz, label: t(PLACES[g.n] ?? PLACES[0]) };
        this.ghostDest.position.set(g.dx, groundH(g.dx, g.dz), g.dz);
        dark = g.ph === 'ambush' || g.ph === 'beaten';
      }
    }
    this.ghostDest.visible = !!target && this.phase === 'idle';
    // riding through a friend's ambush: the city goes dark for me too
    if (this.phase === 'idle' && dark !== this.ghostDark) { this.ghostDark = dark; this.setMood(dark); }
    return this.phase === 'idle' ? target : null;
  }

  private step(dt: number, time: number): { x: number; z: number; label: string } | null {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const f = this.puffs[i];
      f.t -= dt;
      f.v.y -= 9 * dt;
      f.m.position.addScaledVector(f.v, dt);
      f.m.scale.multiplyScalar(Math.max(0.01, 1 - dt * 1.4));
      if (f.t <= 0) { this.root.remove(f.m); this.puffs.splice(i, 1); }
    }
    // booths ring while nothing is going on and you are near
    const p = this.ctx.player.pos;
    const idle = this.phase === 'idle' && !this.h.busy();
    let nearest = 1e9;
    for (const b of this.booths) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      nearest = Math.min(nearest, d);
      b.lamp.emissiveIntensity = idle && d < 45 && Math.sin(time * 9) > 0 && (time % 3) < 1.1 ? 3 : 0.6;
    }
    this.ringT -= dt;
    if (idle && nearest < 22 && this.ringT <= 0) {
      this.ringT = 3;
      // old phone bell: a fast two-tone trill, quieter further away
      const g = 0.06 * (1 - nearest / 26);
      for (let k = 0; k < 12; k++) setTimeout(() => Audio.tone(k % 2 ? 1180 : 1420, 0.05, 'triangle', g), k * 55);
    }
    const car = this.h.car();
    const hud = this.ctx.hud;
    this.comboT -= dt;
    if (this.comboT <= 0 && this.combo > 0) { this.combo = 0; this.comboEl.classList.remove('pop'); }

    switch (this.phase) {
      case 'idle': return null;
      case 'pick': {
        const cat = this.cat!;
        const at = car ? new THREE.Vector3(car.x, 0, car.z) : p;
        const d = Math.hypot(at.x - this.pick.x, at.z - this.pick.z);
        cat.state.speed = 0;
        cat.root.rotation.y = Math.atan2(at.x - this.pick.x, at.z - this.pick.z) + Math.PI;
        if (d < 30 && !cat.state.emote) cat.act('wave', 2);
        this.catBeam.position.set(this.pick.x, 30, this.pick.z);
        this.catBeam.visible = d > 12;
        cat.update(dt);
        hud.status(car ? t('ci.goPick') : t('ci.needCar'));
        if (car && !car.wrecked && d < 6 && Math.abs(car.speed) < 3) {
          if (car.passSeats.length === 0) { hud.toast(t('ci.noSeat'), false, 2000); break; }
          this.catCar = car;
          // the cat takes the back seat: friends who get in take the front ones first
          this.catSeat = car.passSeats[car.passSeats.length - 1];
          cat.sit(true);
          cat.root.scale.setScalar(0.88);
          this.ctx.sfx('door');
          this.ctx.sfx('meow');
          setTimeout(() => Audio.babble(7, 290, 0.04), 400);
          this.sidewalk(this.pick.x, this.pick.z, 140, 260, this.dest);
          this.destIdx = (Math.random() * PLACES.length) | 0;
          this.destName = t(PLACES[this.destIdx]);
          this.destMark.position.copy(this.dest);
          this.destMark.visible = true;
          hud.toast(t('ci.toPlace', { place: this.destName }), true, 4500);
          this.phase = 'ride';
          // 25% per ride; the story forces it on the 3rd ride without one
          const none = Save.get('city.noAmbush', 0);
          const force = !this.ctx.flag('city.cleared') && none >= 2;
          this.ambushIn = force || Math.random() < 0.25 ? 50 + Math.random() * 60 : -1;
          if (this.ambushIn < 0) Save.set('city.noAmbush', none + 1);
          this.lastP.set(car.x, car.z);
        }
        return { x: this.pick.x, z: this.pick.z, label: t('ci.catLabel') };
      }
      case 'ride':
      case 'ambush':
      case 'beaten': {
        const cc = this.catCar;
        if (this.cat && cc) {
          this.cat.root.position.copy(cc.seatWorld(this.catSeat));
          this.cat.root.rotation.set(0, cc.heading, 0);
          this.cat.update(dt);
        }
        if (cc?.wrecked && !(this.phase === 'ambush' && car === cc)) {
          if (this.phase !== 'beaten') this.fail(t('ci.wreckFail'));
          else { this.clearCat(); }
          if ((this.phase as Phase) === 'idle') return null;
        }
        if (this.phase === 'ride') {
          if (car && car === cc) {
            if (this.ambushIn > 0) {
              this.ambushIn -= Math.hypot(car.x - this.lastP.x, car.z - this.lastP.y);
              if (this.ambushIn <= 0) this.startAmbush();
            }
            this.lastP.set(car.x, car.z);
            const d = Math.hypot(car.x - this.dest.x, car.z - this.dest.z);
            hud.status(t('ci.rideStatus', { place: this.destName, m: Math.round(d) }));
            if (d < 6 && Math.abs(car.speed) < 3) {
              this.ctx.sfx('door');
              this.ctx.sfx('coin');
              hud.toast(t('ci.delivered'), true, 3500);
              void this.ctx.wallet.earn('city.taxi');
              Save.set('rec.taxi', Save.get('rec.taxi', 0) + 1);
              this.ctx.wallet.track('taxi');
              if (!this.ctx.flag('city.catsDone')) this.ctx.flag('city.catsDone', true);
              this.endAll();
              return null;
            }
            return { x: this.dest.x, z: this.dest.z, label: this.destName };
          }
          hud.status(t('ci.backToCar'));
          return cc ? { x: cc.x, z: cc.z, label: t('ci.yourCar') } : null;
        }
        if (this.phase === 'ambush') {
          this.tLeft -= dt;
          hud.status(t('ci.dogStatus', { s: Math.max(0, Math.ceil(this.tLeft)), n: this.kills }));
          this.stepDogs(dt, car);
          // car destroyed under me → they pull me out
          if (!car && this.hits >= 4) { this.fail(t('ci.beatenFail')); break; }
          if (car?.wrecked) {
            if (car) this.h.eject();
            this.phase = 'beaten';
            this.beatT = 0;
            this.hits = 0;
            hud.toast(t('ci.beaten'), true, 3000);
            break;
          }
          if (this.tLeft <= 0) this.finishAmbush();
          let best: THREE.Vector3 | null = null, bd = 1e9;
          for (const d of this.dogs) { const q = d.a.root.position, dd = q.distanceTo(p); if (d.dead < 0 && dd < bd) { bd = dd; best = q; } }
          return best ? { x: best.x, z: best.z, label: t('ci.dogLabel') } : null;
        }
        // beaten: they hit me a few times, then the job is over
        this.beatT += dt;
        this.stepDogs(dt, null);
        if (this.hits >= 4 || this.beatT > 4.5) this.fail(t('ci.beatenFail'));
        return null;
      }
    }
    return null;
  }

  dispose(): void {
    if (this.ctx.net.online && this.phase !== 'idle') this.ctx.net.event('city.job', { ph: '' });
    this.offs.forEach((f) => f());
    this.endAll();
    for (const [id, g] of this.ghosts) this.dropGhost(id, g, false);
    for (const f of this.puffs) this.root.remove(f.m);
    this.comboEl.remove();
    this.ctx.hud.status('');
  }
}

const r1 = (v: number) => Math.round(v * 10) / 10;
