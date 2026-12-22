/**
 * City races: two street circuits (any car), a ring course for the plane over the roofs and the classic
 * web course (pick up the Web-slinger's bone on a roof). Records per track (`rec.race`), medals,
 * multiplayer: whoever starts invites everyone in the city; players at the start with the right
 * vehicle when the countdown ends race too, checkpoints are broadcast for live places, and the ones
 * behind get faster nitro / thrust (catch-up), so friends of different skill stay close.
 */
import { gameData } from '@/game/games';
import * as THREE from 'three';
import { box, cyl, label, mat } from '@/engine/build';
import { Save } from '@/engine/Save';
import type { Interactable, WorldContext } from '@/game/types';
import { t, type Key } from '@/i18n';
import { bld, CELL, clearRoof, groundH, kitTop, reserveRoute, solidsAround } from './gen';
import type { PlaneCtl } from './plane';
import type { Fleet } from './traffic';
import type { Vehicle } from './vehicles';
import type { WebSwing } from './web';
import type { Piece } from './kit';
import { Levels, type AnyLevel, type TrackData, type RingData } from '../workshop/levels';

export type RaceKind = 'car' | 'plane' | 'web';
export interface Track {
  id: string; kind: RaceKind; name: Key; pts: THREE.Vector3[]; start: THREE.Vector3; startH: number; medals: [number, number, number];
  /** a workshop level: its own title, ring rotations, kit pieces; `done` gets the result */
  custom?: { title: string; rot?: THREE.Euler[]; level: AnyLevel; done?: (win: boolean, time: number) => void };
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** Street circuits (start = last point; same loops as before, the start lines moved out of the plaza). */
const KV = [V(60, 0, 30), V(-30, 0, 30), V(-30, 0, -30), V(0, 0, -30), V(0, 0, -60), V(60, 0, -60), V(60, 0, -15)];
const BIG = [V(-60, 0, 30), V(0, 0, 30), V(0, 0, 0), V(-60, 0, 0), V(-60, 0, -120), V(90, 0, -120), V(90, 0, 0), V(150, 0, 0), V(150, 0, 90), V(-60, 0, 90), V(-60, 0, 60)];
reserveRoute(KV); reserveRoute([...BIG, BIG[0]]); reserveRoute([KV[KV.length - 1], KV[0]]);
{ const b = boneRoof(); clearRoof(Math.floor(b.x / CELL), Math.floor(b.z / CELL)); }

/** Roof the bone lies on (classic rule: mid-height building near (3, 30)). */
function boneRoof(): THREE.Vector3 {
  let best = null as null | { x: number; z: number; h: number }, bs = 1e9;
  for (let cx = -2; cx <= 2; cx++) for (let cz = -1; cz <= 2; cz++) {
    if (cx === 0 && cz === 0) continue;
    const b = bld(cx, cz);
    if (!b || b.h < 15 || b.h > 34) continue;
    const d = Math.hypot(b.x0 + b.w / 2 - 3, b.z0 + b.d / 2 - 30);
    if (d < bs) { bs = d; best = { x: b.x0 + b.w / 2, z: b.z0 + b.d / 2, h: b.y + b.h }; }
  }
  return best ? V(best.x, best.h, best.z) : V(45, 20, 45);
}

/** Rings must not sit inside buildings: lift a ring above anything solid within 8 m. */
function clearRing(p: THREE.Vector3, r: number): THREE.Vector3 {
  for (const [x0, z0, x1, z1, top] of solidsAround(p.x, p.z, 1)) {
    const dx = Math.max(x0 - p.x, 0, p.x - x1), dz = Math.max(z0 - p.z, 0, p.z - z1);
    if (Math.hypot(dx, dz) < r + 1.5 && top > p.y - r - 1.5) p.y = top + r + 3;
  }
  return p;
}

export function makeTracks(pad: THREE.Vector3, padYaw: number): Track[] {
  const bone = boneRoof();
  /** street level under a point (car checkpoints) / the same height above the local ground (rings) */
  const onGround = (p: THREE.Vector3) => { p.y = groundH(p.x, p.z); return p; };
  const lift = (p: THREE.Vector3) => { p.y += groundH(p.x, p.z); return p; };
  const air = [V(0, 24, -30), V(0, 14, -90), V(60, 32, -90), V(90, 44, -30), V(60, 14, 30), V(17, 30, 16), V(-30, 16, 30), V(-60, 34, -30), V(-30, 14, -60), V(pad.x, pad.y + 14, pad.z)];
  return [
    { id: 'kv', kind: 'car', name: 'rc.kv', start: onGround(KV[KV.length - 1].clone()), startH: Math.PI, medals: [24, 29, 36], pts: KV.map((p) => onGround(p.clone())) },
    { id: 'big', kind: 'car', name: 'rc.big', start: onGround(BIG[BIG.length - 1].clone()), startH: 0, medals: [50, 58, 70], pts: BIG.map((p) => onGround(p.clone())) },
    { id: 'air', kind: 'plane', name: 'rc.air', start: pad.clone(), startH: padYaw, medals: [42, 50, 62], pts: air.map((p, i) => clearRing(i === air.length - 1 ? p : lift(p), 5.5)) },
    { id: 'web', kind: 'web', name: 'rc.web', start: bone, startH: 0, medals: [80, 95, 110], pts: [V(0, 14, 45), V(0, 18, 75), V(0, 15, 105), V(15, 17, 120), V(38, 16, 120), V(60, 15, 112), V(60, 18, 85), V(60, 14, 60), V(42, 16, 60), V(30, 15, 40)].map((p) => clearRing(lift(p), 3)) },
  ];
}

interface Rival { name: string; cp: number; fin: number }
interface Run { tr: Track; i: number; t: number; count: number; rivals: Map<string, Rival>; mp: boolean }

export class Races {
  readonly tracks: Track[];
  readonly interactables: Interactable[] = [];
  private run: Run | null = null;
  private invite: { id: string; at: number; from: string } | null = null;
  private marks = new THREE.Group();
  private rings: THREE.Mesh[] = [];
  private gate: THREE.Group;
  private bone: THREE.Group;
  private beacon: THREE.Mesh;
  private offs: (() => void)[] = [];
  private ringM = new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.9, toneMapped: false });
  private ringNext = new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.35, toneMapped: false });
  private now = 0;

  constructor(private ctx: WorldContext, private root: THREE.Object3D, private d: { web: WebSwing; plane: PlaneCtl; car: () => Vehicle | null; fleet: Fleet; busy: () => boolean; layout: (pieces: Piece[] | null) => void }) {
    const P = d.plane;
    this.tracks = makeTracks(P.field.pad, Math.atan2(-P.field.doorN.x, -P.field.doorN.z));
    root.add(this.marks);
    // start lines for the street races
    for (const tr of this.tracks) {
      if (tr.kind !== 'car') continue;
      const g = new THREE.Group();
      g.position.copy(tr.start);
      g.rotation.y = tr.startH;
      this.marks.add(g);
      const chk = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.2), new THREE.MeshBasicMaterial({ map: checker(), toneMapped: false }));
      chk.rotation.x = -Math.PI / 2;
      chk.position.y = 0.04;
      g.add(chk);
      for (const s of [-1, 1]) {
        cyl(0.12, 0.12, 5, mat(0xe8e8ee, { metalness: 0.6, roughness: 0.3 }), { parent: g, x: s * 5.3, y: 2.5 }, 8);
      }
      const sign = label(t(tr.name), 10.4, 1.3, { bg: '#16121f', fg: '#ffd24a' });
      sign.position.set(0, 5.2, 0);
      g.add(sign);
      const back = sign.clone();
      back.rotation.y = Math.PI;
      g.add(back);
    }
    // checkpoint gate (moved to the next checkpoint of a street race)
    this.gate = new THREE.Group();
    const gm = new THREE.MeshBasicMaterial({ color: 0xffd24a, toneMapped: false });
    for (const s of [-1, 1]) box(0.3, 4.5, 0.3, gm, { parent: this.gate, x: s * 5.2, y: 2.25, shadow: false });
    box(10.7, 0.4, 0.3, gm, { parent: this.gate, y: 4.5, shadow: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 80, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    beam.position.y = 40;
    this.gate.add(beam);
    this.gate.visible = false;
    root.add(this.gate);
    // the bone on the roof (needs web gloves)
    const web = this.tracks.find((q) => q.kind === 'web')!;
    this.bone = new THREE.Group();
    const boneM = mat(0xf4efe2, { roughness: 0.5, emissive: 0x7aff5a, emissiveIntensity: 0.25 });
    cyl(0.09, 0.09, 0.7, boneM, { parent: this.bone, rz: Math.PI / 2 }, 8);
    for (const [x, y] of [[-0.38, 0.08], [-0.38, -0.08], [0.38, 0.08], [0.38, -0.08]]) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), boneM);
      s.position.set(x, y, 0);
      this.bone.add(s);
    }
    this.bone.position.copy(web.start).add(V(0, 0.7, 0));
    root.add(this.bone);
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 70, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x7aff5a, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.beacon.position.copy(web.start).add(V(0, 35, 0));
    root.add(this.beacon);

    for (const tr of this.tracks) {
      this.interactables.push({
        id: 'race.' + tr.id, noAim: true, radius: tr.kind === 'web' ? 2.2 : 6.5,
        at: tr.kind === 'web' ? this.bone.position : tr.start.clone().setY(1),
        label: () => `${t(tr.kind === 'web' ? 'rc.bone' : 'rc.start', { name: t(tr.name) })}${this.best(tr.id) ? ' · ' + t('rc.rec', { t: fmt(this.best(tr.id)) }) : ''}`,
        enabled: () => !this.run && !d.busy() && this.ready(tr),
        use: () => this.start(tr),
      });
    }
    this.offs.push(ctx.net.onEvent('race.go', (dd, from) => {
      if (from === ctx.net.myId || this.run || d.busy()) return;
      const e = dd as { id: string; in: number; lvl?: AnyLevel };
      if (e.lvl && !this.tracks.some((q) => q.id === e.id)) { this.dropCustom(); if (e.lvl.kind === 'track') d.layout((e.lvl.data as TrackData).pieces); this.tracks.push(this.trackOf(e.lvl)); }
      const tr = this.tracks.find((q) => q.id === e.id);
      if (!tr) return;
      this.invite = { id: e.id, at: this.now + e.in, from };
      ctx.hud.toast(t('rc.invite', { name: ctx.net.nameOf(from), race: this.title(tr), s: Math.round(e.in) }), true, 4500);
    }));
    // invited guests start with the host after the shared intro (game/events.ts)
    this.offs.push(ctx.events.onAway(() => this.abort()));
    this.offs.push(ctx.events.on('race', (e) => {
      const tr = this.tracks.find((q) => q.id === gameData(e).o.tr);
      if (tr && !this.run) this.begin(tr, e.host === ctx.net.myId, Math.max(3, e.in), e.players.length > 1);
    }));
    // a friend's workshop level: the level itself comes with the start
    this.offs.push(ctx.events.on('race.lvl', (e) => {
      const lv = (e.data as { lvl?: AnyLevel } | undefined)?.lvl;
      if (!lv || this.run) return;
      this.begin(this.prepCustom(lv), false, e.in, true);
    }));
    this.offs.push(ctx.net.onEvent('race.cp', (dd, from) => {
      if (!this.run || from === ctx.net.myId) return;
      const e = dd as { id: string; cp: number; fin?: number };
      if (e.id !== this.run.tr.id) return;
      const r = this.run.rivals.get(from) ?? { name: ctx.net.nameOf(from), cp: 0, fin: 0 };
      r.cp = e.cp;
      if (e.fin) { r.fin = e.fin; ctx.hud.toast(t('rc.theyFin', { name: r.name, t: fmt(e.fin) })); }
      this.run.rivals.set(from, r);
    }));
    this.offs.push(ctx.input.on('action', (a) => { if (a === 'quit' && this.run) this.end(false, t('rc.quit')); }));
  }

  /** A race is on (counting down or running): no taxi jobs then. */
  get running(): boolean { return !!this.run || !!this.invite; }

  /** Race a workshop level now (the city already put me at its start). */
  startCustom(lv: AnyLevel, done: (win: boolean, time: number) => void): void {
    const tr = this.prepCustom(lv);
    tr.custom!.done = done;
    const net = this.ctx.net;
    if (!net.online || net.roster.length < 2) { this.begin(tr, true); return; }
    // friends online: invite them to this level (they get its layout with the invite and race together)
    void this.ctx.events.gather({ kind: 'race.lvl', title: lv.name, world: 'city', spot: { x: tr.start.x, z: tr.start.z, y: tr.start.y, yaw: tr.startH }, data: { lvl: lv } }).then((e) => {
      if (this.run) return;
      if (!e) { this.begin(tr, true); return; }
      this.begin(tr, true, e.in, e.players.length > 1);
    });
  }
  /** Put a workshop level in the city (layout + track) and return its track. */
  prepCustom(lv: AnyLevel): Track {
    const had = this.tracks.find((q) => q.id === 'lvl:' + lv.id);
    if (had) return had;
    this.dropCustom();
    if (lv.kind === 'track') this.d.layout((lv.data as TrackData).pieces);
    const tr = this.trackOf(lv);
    this.tracks.push(tr);
    return tr;
  }
  /** Track for a workshop level: medals from the course length. */
  private trackOf(lv: AnyLevel): Track {
    const id = 'lvl:' + lv.id;
    if (lv.kind === 'track') {
      const D = lv.data as TrackData;
      const start = V(D.start.x, groundH(D.start.x, D.start.z), D.start.z);
      // a checkpoint on a bridge deck hangs its gate up there
      const pts = D.cps.map((c) => V(c.x, Math.max(groundH(c.x, c.z), kitTop(c.x, c.z, 99, 999)), c.z));
      let len = 0;
      [start, ...pts].forEach((p, i, a) => { if (i) len += p.distanceTo(a[i - 1]); });
      const g = len / 23 + 2;
      return { id, kind: 'car', name: 'rc.custom', pts, start, startH: D.start.r, medals: [g, g * 1.2, g * 1.5], custom: { title: lv.name, level: lv } };
    }
    const D = lv.data as RingData;
    const pad = this.d.plane.field.pad;
    const pts = D.rings.map((q) => clearRing(V(q.x, q.y, q.z), 5.5));
    let len = 0;
    [pad, ...pts].forEach((p, i, a) => { if (i) len += p.distanceTo(a[i - 1]); });
    const g = len / 30 + 3;
    return {
      id, kind: 'plane', name: 'rc.custom', pts, start: pad.clone(), startH: 0, medals: [g, g * 1.2, g * 1.5],
      custom: { title: lv.name, level: lv, rot: D.rings.map((q) => new THREE.Euler(q.pitch, q.yaw, 0, 'YXZ')) },
    };
  }
  private dropCustom(): void {
    const i = this.tracks.findIndex((q) => q.custom);
    if (i < 0) return;
    this.tracks.splice(i, 1);
    this.d.layout(null);
  }
  /** Track title for the HUD (workshop levels carry their own name). */
  private title(tr: Track): string { return tr.custom ? tr.custom.title : t(tr.name); }

  best(id: string): number {
    return Save.get<Record<string, number>>('rec.race', {})[id] ?? 0;
  }
  /** At the start with the right vehicle. */
  private ready(tr: Track): boolean {
    const p = this.ctx.player.pos;
    if (tr.kind === 'car') { const v = this.d.car(); return !!v && !v.wrecked && Math.hypot(v.x - tr.start.x, v.z - tr.start.z) < 6.5 && Math.abs(v.speed) < 4; }
    if (tr.kind === 'plane') return this.d.plane.active && this.d.plane.onPad;
    return this.ctx.flag('city.web') && !this.d.web.active && Math.hypot(p.x - tr.start.x, p.z - tr.start.z) < 2.2 && Math.abs(p.y - tr.start.y) < 1.2;
  }
  /** The vehicle prompt must not exit the car while a race can be started here. */
  wantsUse(): boolean {
    return !this.run && !this.d.busy() && this.tracks.some((tr) => tr.kind !== 'web' && this.ready(tr));
  }
  /** Catch-up for whoever is behind in a multiplayer race. */
  boost(): boolean {
    const r = this.run;
    if (!r || !r.mp || r.count > 0) return false;
    for (const q of r.rivals.values()) if (q.cp > r.i) return true;
    return false;
  }

  /** Start pressed at the line: with other players online, invite them first (they get teleported here). */
  private start(tr: Track): void {
    const net = this.ctx.net;
    if (tr.custom) this.begin(tr, true, net.roster.length > 1 ? 6 : 3);
    else this.ctx.events.play('race', { tr: tr.id }, () => this.begin(tr, true, 3));
  }
  /** Taken away to another start (or another game): drop the current race quietly. */
  abort(): void { if (this.run) this.end(false, t('rc.quit')); }

  private begin(tr: Track, host: boolean, count?: number, mp?: boolean): void {
    const others = mp ?? this.ctx.net.playersIn('city').length > 1;
    const c = count ?? 3;
    this.run = { tr, i: 0, t: 0, count: c, rivals: new Map(), mp: others };
    this.invite = null;
    // workshop levels still announce themselves (guests need the level); built-in tracks go through ctx.events

    this.ctx.sfx('blip');
    if (tr.kind === 'web') { this.bone.visible = this.beacon.visible = false; this.ctx.hud.toast(t('rc.webGo'), true, 4000); }
    this.buildRings();
  }
  private buildRings(): void {
    for (const r of this.rings) this.root.remove(r);
    this.rings = [];
    const run = this.run!;
    if (run.tr.kind === 'car') { this.placeGate(); return; }
    const rad = run.tr.kind === 'plane' ? 5.5 : 3;
    const pts = run.tr.pts;
    pts.forEach((p, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(rad, run.tr.kind === 'plane' ? 0.32 : 0.2, 8, 40), this.ringNext);
      m.position.copy(p);
      const prev = pts[i - 1] ?? run.tr.start, next = pts[i + 1] ?? p.clone().multiplyScalar(2).sub(prev);
      const rot = run.tr.custom?.rot?.[i];
      if (rot) m.rotation.copy(rot); else m.lookAt(next.clone().sub(prev).add(p));
      this.root.add(m);
      this.rings.push(m);
    });
    this.paint();
  }
  private paint(): void {
    const run = this.run!;
    this.rings.forEach((m, k) => {
      m.visible = k >= run.i;
      m.material = k === run.i ? this.ringM : this.ringNext;
    });
  }
  private placeGate(): void {
    const run = this.run!;
    const p = run.tr.pts[run.i];
    const prev = run.tr.pts[run.i - 1] ?? run.tr.start;
    this.gate.position.set(p.x, p.y, p.z);
    this.gate.rotation.y = Math.atan2(p.x - prev.x, p.z - prev.z);
    this.gate.visible = true;
  }

  /** Compass target while racing. */
  target(): { x: number; z: number; label: string } | null {
    const r = this.run;
    if (!r || r.count > 0) return null;
    const p = r.tr.pts[r.i];
    return p ? { x: p.x, z: p.z, label: t('rc.cp', { n: r.i + 1, total: r.tr.pts.length }) } : null;
  }

  private pass(): void {
    const r = this.run!;
    r.i++;
    this.ctx.sfx(r.i >= r.tr.pts.length ? 'win' : 'coin');
    if (r.mp) this.ctx.net.event('race.cp', { id: r.tr.id, cp: r.i, fin: r.i >= r.tr.pts.length ? Math.round(r.t * 10) / 10 : undefined });
    if (r.i >= r.tr.pts.length) { this.finish(); return; }
    if (r.tr.kind === 'car') this.placeGate(); else this.paint();
  }
  private finish(): void {
    const r = this.run!;
    const tm = r.t, id = r.tr.id;
    if (r.tr.custom) {
      const medal = r.tr.medals.findIndex((m) => tm <= m);
      const lv = r.tr.custom.level;
      const old = Levels.best(lv.id);
      const best = Levels.setBest(lv.id, tm);
      const place = 1 + [...r.rivals.values()].filter((q) => q.fin && q.fin < tm).length;
      this.end(true, t('rc.fin', { t: fmt(tm) }) + (medal >= 0 ? ' ' + ['🥇', '🥈', '🥉'][medal] : '') + (best && old ? ' · ' + t('g.newBest') : '') + (r.mp ? ' · ' + t('rc.place', { n: place }) : ''));
      return;
    }
    const recs = Save.get<Record<string, number>>('rec.race', {});
    const old = recs[id] ?? 0;
    const medal = r.tr.medals.findIndex((m) => tm <= m);
    let msg = t('rc.fin', { t: fmt(tm) }) + (medal >= 0 ? ' ' + ['🥇', '🥈', '🥉'][medal] : '');
    if (!old || tm < old) { Save.set('rec.race', { ...recs, [id]: Math.round(tm * 10) / 10 }); if (old) msg += ' · ' + t('g.newBest'); }
    const place = 1 + [...r.rivals.values()].filter((q) => q.fin && q.fin < tm).length;
    if (r.mp) msg += ' · ' + t('rc.place', { n: place });
    if (medal === 0) { this.ctx.flag('ach.race.' + id, true); this.ctx.flag('ach.race', true); }
    void this.ctx.wallet.earn(`race.${id}.${['gold', 'silver', 'bronze'][medal] ?? 'fin'}`);
    this.ctx.wallet.track('race');
    if (r.tr.kind === 'web') this.ctx.wallet.track('web');
    if (r.tr.kind === 'web' && !this.ctx.items.has('lighter')) { this.ctx.items.give('lighter'); msg += ' · ' + t('rc.lighter'); }
    this.end(true, msg);
  }
  private end(win: boolean, msg: string): void {
    this.ctx.events.done();
    const r = this.run;
    if (!r) return;
    this.ctx.hud.toast(msg, win, 6000);
    if (!win) this.ctx.sfx('bad');
    this.ctx.hud.status('');
    this.run = null;
    r.tr.custom?.done?.(win, r.t);
    this.gate.visible = false;
    for (const m of this.rings) this.root.remove(m);
    this.rings = [];
    this.d.plane.hold = false;
    this.ctx.player.frozen = false;
    this.bone.visible = true;
  }

  update(dt: number, time: number): void {
    this.now += dt;
    const hasWeb = this.ctx.flag('city.web');
    this.bone.rotation.y += dt * 1.5;
    this.bone.position.y = this.tracks[3].start.y + 0.7 + Math.sin(time * 2) * 0.12;
    if (!this.run) this.bone.visible = this.beacon.visible = hasWeb;
    // late joiners: be at the start when the inviter's countdown ends
    if (this.invite && !this.run) {
      const left = this.invite.at - this.now;
      const tr = this.tracks.find((q) => q.id === this.invite!.id)!;
      if (this.ready(tr)) { this.begin(tr, false, left); return; }
      if (left < -0.5) { this.invite = null; this.dropCustom(); }
    }
    const r = this.run;
    if (!r) return;
    const hud = this.ctx.hud;
    if (r.count > 0) {
      const before = Math.ceil(r.count);
      r.count -= dt;
      const v = this.d.car();
      if (r.tr.kind === 'car' && v) { v.vx = v.vz = 0; }
      if (r.tr.kind === 'plane') this.d.plane.hold = true;
      if (r.tr.kind === 'web') this.ctx.player.frozen = true;
      if (Math.ceil(r.count) !== before && r.count > 0) this.ctx.sfx('blip');
      hud.status(t('rc.count', { n: Math.max(1, Math.ceil(r.count)) }));
      if (r.count <= 0) {
        this.ctx.sfx('gate');
        hud.toast(t('rc.go'), true, 1200);
        this.d.plane.hold = false;
        this.ctx.player.frozen = false;
      }
      return;
    }
    r.t += dt;
    // fail states
    if (r.tr.kind === 'car') { const v = this.d.car(); if (!v || v.wrecked) { this.end(false, t('rc.lost')); return; } }
    if (r.tr.kind === 'plane' && !this.d.plane.active) { this.end(false, t('rc.lost')); return; }
    if (r.tr.kind === 'web' && r.t > r.tr.medals[2] * 1.25) { this.end(false, t('rc.late')); return; }
    // checkpoint test
    const p = this.ctx.player.pos;
    const cp = r.tr.pts[r.i];
    if (r.tr.kind === 'car') {
      const v = this.d.car()!;
      if (Math.hypot(v.x - cp.x, v.z - cp.z) < 8) this.pass();
    } else if (r.tr.kind === 'plane') {
      if (this.d.plane.pos.distanceTo(cp) < 6.5) this.pass();
    } else if (Math.hypot(p.x - cp.x, p.y + 1 - cp.y, p.z - cp.z) < 3.8) this.pass();
    if (!this.run) return;
    const m = this.rings[r.i];
    if (m) m.scale.setScalar(1 + 0.08 * Math.sin(time * 6));
    let place = '';
    if (r.mp) place = ' · ' + t('rc.place', { n: 1 + [...r.rivals.values()].filter((q) => q.cp > r.i || (q.fin && q.fin > 0)).length });
    const b = r.tr.custom ? Levels.best(r.tr.custom.level.id) : this.best(r.tr.id);
    hud.status(`🏁 ${this.title(r.tr)} · ${r.i}/${r.tr.pts.length} · ${fmt(r.t)}${b ? ' · ' + t('rc.rec', { t: fmt(b) }) : ''}${place}`);
  }

  dispose(): void {
    this.offs.forEach((f) => f());
    if (this.run) { this.ctx.hud.status(''); this.ctx.player.frozen = false; }
    void CELL;
  }
}

function checker(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#eee'; x.fillRect(i * 8, j * 8, 8, 8); }
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}
