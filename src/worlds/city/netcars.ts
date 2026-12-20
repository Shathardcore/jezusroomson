/**
 * Shared city traffic. One client in the city — the traffic master — simulates every AI, parked and
 * wrecked car around all the players and broadcasts a snapshot 4 times a second (`city.tr`). Everybody
 * else runs the fleet as a mirror. Rules:
 * - the master is whoever has been sending; a newcomer waits for a snapshot before simulating, two
 *   masters resolve to the smaller id, a silent master is replaced by the smallest id left;
 * - a car somebody drives is not in the snapshot: it is that player's mount (index.ts draws it);
 * - taking a synced car (`city.take`) removes it everywhere (the NPC driver is thrown out for all);
 * - leaving a car (`city.park`) hands it to the master, the leaver keeps showing it until adopted;
 * - my bumps / bullets on synced cars go to the master (`city.hit`, `city.dmg`).
 * Offline the same code is just the master with nobody to send to.
 */
import type { WorldContext } from '@/game/types';
import { RIMS, type Rim } from '@/game/economy';
import type { Car, Fleet, Role } from './traffic';
import { VDEFS, VKINDS, type VKind } from './vehicles';

const SEND = 0.25;
const ROLES: Role[] = ['ai', 'parked', 'wreck'];
/** One car: nid, kind, color, x*10, z*10, heading*1000, vx*10, vz*10, hp, flags, rim, tag, owner */
type Row = [number, number, number, number, number, number, number, number, number, number, number, string, string];
interface Park { k: VKind; c: number; r: Rim; x: number; z: number; h: number; hp: number; tag: string; o: string }

export class NetCars {
  private master = false;
  private masterId = '';
  private heard = -1;
  private wait = 0;
  private sendT = 0;
  private seq = 0;
  private offs: (() => void)[] = [];
  /** nids I just took: a snapshot sent before the master heard about it must not bring them back */
  private gone = new Map<number, number>();

  constructor(private ctx: WorldContext, private fleet: Fleet, hooks: { thrown(c: Car): void }) {
    const net = ctx.net;
    fleet.mirror = net.online && net.playersIn('city').length > 1;
    this.master = !fleet.mirror;
    this.offs.push(
      net.onEvent('city.tr', (d, from) => this.onSnap(d as { c: Row[] }, from)),
      net.onEvent('city.take', (d, from) => {
        if (from === net.myId) return;
        const e = d as { n: number; d?: number };
        const c = fleet.byNid(e?.n);
        if (!c || c === fleet.mine) return;
        if (e.d) hooks.thrown(c);
        fleet.remove(c);
      }),
      net.onEvent('city.park', (d, from) => { if (this.master && from !== net.myId) this.adopt(d as Park); }),
      net.onEvent('city.rm', (d) => { const c = fleet.byNid((d as { n: number })?.n); if (c && c !== fleet.mine) fleet.remove(c); }),
      net.onEvent('city.hit', (d) => {
        if (!this.master) return;
        const e = d as { n: number; ix: number; iz: number; a: number; f: number };
        const c = fleet.byNid(e?.n);
        if (!c || c === fleet.mine) return;
        c.v.vx += e.ix; c.v.vz += e.iz;
        const k = Math.hypot(e.ix, e.iz);
        if (k > 2.2) c.v.stun = Math.max(c.v.stun, c.role === 'ai' ? 3 : 0.6);
        else if (c.role === 'ai') { c.stopT = 1.5; c.cur = 0; c.v.speed = 0; }
        fleet.damage(c, e.a, !!e.f);
      }),
      net.onEvent('city.dmg', (d) => {
        if (!this.master) return;
        const e = d as { n: number; a: number; f: number };
        const c = fleet.byNid(e?.n);
        if (c && c !== fleet.mine) fleet.damage(c, e.a, e.f < 0 ? null : !!e.f);
      }),
    );
  }

  get isMaster(): boolean { return this.master; }

  /** My car shoved / shot a synced car (mirror only, called by the fleet hooks). */
  hit(c: Car, ix: number, iz: number, a: number, front: boolean): void {
    this.ctx.net.event('city.hit', { n: c.nid, ix: Math.round(ix * 10) / 10, iz: Math.round(iz * 10) / 10, a: Math.round(a), f: front ? 1 : 0 });
  }
  damage(c: Car, a: number, front: boolean | null): void {
    this.ctx.net.event('city.dmg', { n: c.nid, a: Math.round(a * 10) / 10, f: front === null ? -1 : front ? 1 : 0 });
  }
  /** I got behind the wheel of `c`: it leaves the shared traffic. */
  take(c: Car): void {
    if (c.nid) this.ctx.net.event('city.take', { n: c.nid, d: c.driver ? 1 : 0 });
    if (this.fleet.mirror && c.nid) { this.gone.set(c.nid, performance.now() / 1000 + 2); c.nid = 0; }
  }
  /** I left `c` (or a bought car was delivered): it joins the shared traffic as a parked car. */
  park(c: Car): void {
    c.keep = true;
    if (!this.fleet.mirror) { this.fleet.assignNid(c); return; }
    c.nid = 0;
    c.pend = `${this.ctx.net.myId}:${++this.seq}`;
    c.pendT = 0;
    this.sendPark(c);
  }
  /** A car of mine is gone for good (re-delivered bought car). */
  drop(c: Car): void {
    if (c.nid) this.ctx.net.event('city.rm', { n: c.nid });
    this.fleet.remove(c);
  }

  private sendPark(c: Car): void {
    const v = c.v;
    const p: Park = { k: v.kind, c: v.color, r: v.rim, x: r2(v.x), z: r2(v.z), h: r3(v.heading), hp: Math.round(Math.max(0, v.hp)), tag: c.pend ?? '', o: v.own ? this.ctx.net.myId : '' };
    this.ctx.net.event('city.park', p);
  }
  private adopt(p: Park): void {
    if (!p || !(p.k in VDEFS)) return;
    if (p.tag && this.fleet.cars.some((c) => c.v.tag === p.tag)) return;
    const c = this.fleet.add(p.k, p.c, p.x, p.z, p.h, 'parked', (RIMS as readonly string[]).includes(p.r) ? p.r : 'steel');
    c.keep = true;
    c.driver = false;
    c.v.tag = p.tag;
    c.owner = p.o;
    c.v.syncHp(p.hp);
    if (c.v.wrecked) c.role = 'wreck';
    this.fleet.assignNid(c);
  }

  private becomeMaster(): void {
    this.master = true;
    this.fleet.mirror = false;
    this.fleet.resumeNids();
    for (const c of this.fleet.cars) {
      if (c === this.fleet.mine) continue;
      c.net = undefined;
      if (c.role === 'ai') {
        c.laneH = Math.round(c.v.heading / (Math.PI / 2)) * (Math.PI / 2);
        c.cur = Math.abs(c.v.speed);
        c.cruise = Math.max(7, Math.min(VDEFS[c.v.kind].max * 0.42, c.cur || 9));
      }
      // a car I left that the old master never adopted is mine to share now
      if (c.pend) { c.pend = undefined; this.fleet.assignNid(c); }
    }
  }
  private becomeMirror(from: string): void {
    this.master = false;
    this.fleet.mirror = true;
    this.masterId = from;
    // my traffic gives way to theirs; my own bought car goes over to them
    for (const c of [...this.fleet.cars]) {
      if (c === this.fleet.mine) continue;
      if (c.v.own && c.keep) this.park(c);
      else this.fleet.remove(c);
    }
  }

  private onSnap(d: { c: Row[] }, from: string): void {
    const net = this.ctx.net;
    if (from === net.myId || !d?.c) return;
    if (this.master) {
      if (from > net.myId) return; // they will yield to me
      this.becomeMirror(from);
    }
    this.masterId = from;
    this.heard = performance.now() / 1000;
    const now = this.heard;
    const seen = new Set<Car>();
    for (const r of d.c) {
      const [nid, ki, color, x10, z10, h1k, vx10, vz10, hp, fl, ri, tag, owner] = r;
      const kind = VKINDS[ki];
      if (!kind || (this.gone.get(nid) ?? 0) > now) continue;
      let c = this.fleet.byNid(nid);
      if (c && c === this.fleet.mine) continue;
      if (!c && tag) {
        c = this.fleet.cars.find((q) => q.pend === tag) ?? null;
        if (c) { c.nid = nid; c.pend = undefined; }
        // I got back in before the master adopted it: take it right away
        if (c && c === this.fleet.mine) { this.take(c); continue; }
      }
      const x = x10 / 10, z = z10 / 10, h = h1k / 1000;
      if (!c) {
        c = this.fleet.add(kind, color, x, z, h, ROLES[fl & 3] ?? 'parked', RIMS[ri] ?? 'steel');
        c.nid = nid;
        if (fl & 32) c.burn = -1;
      }
      c.role = ROLES[fl & 3] ?? 'parked';
      c.driver = !!(fl & 4);
      c.keep = !!(fl & 8);
      c.owner = owner;
      c.v.own = !!owner && owner === net.myId;
      c.v.tag = tag;
      c.net = { x, z, h, vx: vx10 / 10, vz: vz10 / 10, at: now, brake: !!(fl & 16) };
      c.v.syncHp(hp);
      seen.add(c);
    }
    for (const c of [...this.fleet.cars]) if (c !== this.fleet.mine && !seen.has(c) && !c.pend) this.fleet.remove(c);
  }

  update(dt: number): void {
    const net = this.ctx.net;
    const here = net.playersIn('city');
    if (this.master) {
      if (!net.online || here.length < 2 || (this.sendT -= dt) > 0) return;
      this.sendT = SEND;
      const rows: Row[] = [];
      for (const c of this.fleet.cars) {
        if (c === this.fleet.mine || c.role === 'mine') continue;
        this.fleet.assignNid(c);
        const v = c.v;
        const fl = ROLES.indexOf(c.role) | (c.driver ? 4 : 0) | (c.keep ? 8 : 0) | (c.role === 'ai' && c.cur < c.cruise * 0.5 ? 16 : 0) | (c.burn < 0 ? 32 : 0);
        rows.push([c.nid, VKINDS.indexOf(v.kind), v.color, Math.round(v.x * 10), Math.round(v.z * 10), Math.round(v.heading * 1000), Math.round(v.vx * 10), Math.round(v.vz * 10), Math.round(Math.max(0, v.hp)), fl, Math.max(0, RIMS.indexOf(v.rim)), v.tag, c.owner ?? (v.own ? net.myId : '')]);
      }
      net.event('city.tr', { c: rows });
      return;
    }
    // mirror: resend a park the master missed, give up on it after a while
    for (const c of [...this.fleet.cars]) {
      if (!c.pend) continue;
      c.pendT = (c.pendT ?? 0) + dt;
      if (c.pendT > 2 && c.pendT - dt <= 2) this.sendPark(c);
    }
    // nobody sends: when it is my turn (smallest id left, or anyone after a long silence) I take over
    const now = performance.now() / 1000;
    if (this.heard < 0) {
      this.wait += dt;
      if (this.wait > 1.5) this.becomeMaster();
      return;
    }
    const silent = now - this.heard;
    if (silent > 1.5) {
      const left = here.filter((id) => id !== this.masterId).sort();
      if (left[0] === net.myId || silent > 3.5) this.becomeMaster();
    }
  }

  dispose(): void { this.offs.forEach((f) => f()); }
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
