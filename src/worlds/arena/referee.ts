/**
 * Every player's own referee of an arena match. The arena host runs the match and publishes the score,
 * but for wagers the server asks EVERY staked player who won (supabase/wagers.sql, majority decides),
 * so each client re-counts the match from what it saw itself instead of trusting the host's score:
 *
 * - knockouts: a person's death counts only when that person announces it (`gun.ko` from the victim);
 *   a bot's only when the arena host announces it. A kill is credited only if the killer was in range.
 * - health model of every person: hits from `gun.hit` (each bounded by HitGuard to what the weapon can
 *   do), bot hits (`ar.bh`, bounded the same way), med kits, regen outside the zone mode, zone damage.
 *   Someone who takes far more than their health and never announces a death (a "god mode" client) is
 *   counted dead anyway, the kill going to whoever hit them last.
 * - capture point: the same tally the host does, from the positions this client sees.
 *
 * `verdict()` then compares with the host's result: when the host's winners agree with this tally
 * (within a small tolerance for lag), it reports the host's result, so honest players vote the same;
 * otherwise it reports its own count, and a lying host gets outvoted.
 */
import type * as THREE from 'three';
import { HitGuard } from '@/game/gunplay';
import { WEAPONS, type WDef } from '@/game/weapons';
import type { WeaponId } from '@/game/economy';

export type RMode = 'ffa' | 'zone' | 'cap';
export interface RefereeHost {
  mode: RMode;
  /** people in the match (net ids) */
  players: string[];
  /** bot ids */
  bots: string[];
  /** is this net id the arena host who runs the match (the only one allowed to announce bot deaths)? */
  isHost(id: string): boolean;
  team: Record<string, 'a' | 'b'>;
  zone: [number, number];
  foes(a: string, b: string): boolean;
  /** current position of a fighter, null if unknown/hidden */
  pos(id: string): THREE.Vector3 | null;
  bot(id: string): { w: WeaponId; alive: boolean } | undefined;
  zoneR(t: number): number;
  truce(): boolean;
}

const HP = 100, REGEN_AFTER = 5, REGEN = 12, MED = 50;
/** a person this far below 0 without announcing a death is counted dead */
const GOD_MARGIN = 45;
/** a second death announcement within this time is a duplicate */
const KO_GAP = 2.5;
const CAP_R = 4.5, CAP_GOAL = 100;

interface F { k: number; d: number; hp: number; hurtAt: number; by: string; koAt: number; out: boolean }

export class Referee {
  private f = new Map<string, F>();
  private guard = new HitGuard();
  /** seconds since the run started */
  t = 0;
  ts = { a: 0, b: 0 };
  private capT = 0;
  /** forced knockouts (god-mode suspects), for the log */
  forced = 0;

  constructor(private h: RefereeHost) {
    for (const id of [...h.players, ...h.bots]) this.f.set(id, { k: 0, d: 0, hp: HP, hurtAt: -99, by: '', koAt: -99, out: false });
  }
  private get(id: string): F | undefined { return this.f.get(id); }
  private person(id: string): boolean { return this.h.players.includes(id); }

  /** `gun.ko` as announced by `from`. */
  ko(v: string, by: string, w: WeaponId, from: string): void {
    const fv = this.get(v);
    if (!fv) return;
    if (this.person(v) ? from !== v : !this.h.isHost(from)) return; // only the victim (or the host for bots)
    this.death(v, by, w);
  }
  private death(v: string, by: string, w: WeaponId | ''): void {
    const fv = this.get(v)!;
    if (fv.out || this.t - fv.koAt < KO_GAP) return;
    fv.koAt = this.t;
    fv.d++;
    fv.hp = HP;
    if (this.h.mode === 'zone') fv.out = true;
    const fk = this.get(by);
    if (fk && by !== v && this.h.foes(by, v) && this.inRange(by, v, w)) fk.k++;
  }
  private inRange(a: string, b: string, w: WeaponId | ''): boolean {
    const pa = this.h.pos(a), pb = this.h.pos(b);
    if (!pa || !pb) return true; // unknown position (lag, hidden): give the benefit of the doubt
    const def: WDef | undefined = w ? WEAPONS[w] : undefined;
    return pa.distanceTo(pb) <= (def ? def.range : 200) + 12;
  }

  /** Hits sent by a person (`gun.hit`), already parsed. */
  hits(from: string, list: [string, number, WeaponId, number, ...number[]][]): void {
    if (!this.person(from) || this.h.truce()) return;
    for (const [id, dmg, w] of list) this.hurt(id, from, w, dmg);
  }
  /** Hits by bots (`ar.bh` from the host): [target, dmg, bot, weapon]. */
  botHits(from: string, list: [string, number, string, WeaponId][]): void {
    if (!this.h.isHost(from) || this.h.truce()) return;
    for (const [id, dmg, by, w] of list) {
      const b = this.h.bot(by);
      if (!b || !b.alive || b.w !== w) continue;
      this.hurt(id, by, w, dmg);
    }
  }
  private hurt(id: string, by: string, w: WeaponId, dmg: number): void {
    const fv = this.get(id);
    if (!fv || fv.out || !this.person(id) || !this.h.foes(by, id) || this.t - fv.koAt < KO_GAP) return;
    const ok = this.guard.take(by, id, w, dmg, this.t);
    if (ok <= 0) return;
    fv.hp -= ok;
    fv.hurtAt = this.t;
    fv.by = by;
  }
  /** A med kit was taken. */
  med(id: string): void { const fv = this.get(id); if (fv) fv.hp = Math.min(HP, fv.hp + MED); }

  /** Per frame while the match runs. */
  step(dt: number): void {
    this.t += dt;
    const zone = this.h.mode === 'zone';
    for (const [id, fv] of this.f) {
      if (!this.person(id) || fv.out) continue;
      if (!zone && this.t - fv.hurtAt > REGEN_AFTER) fv.hp = Math.min(HP, fv.hp + REGEN * dt);
      if (zone) {
        const p = this.h.pos(id);
        if (p && p.y > -1 && Math.hypot(p.x - this.h.zone[0], p.z - this.h.zone[1]) > this.h.zoneR(this.t) + 1.5) {
          fv.hp -= (this.t > 100 ? 12 : 6) * dt;
          fv.hurtAt = this.t;
          if (fv.hp < 0) fv.by = 'zone';
        }
      }
      if (fv.hp < -GOD_MARGIN) { this.forced++; this.death(id, fv.by, ''); }
    }
    if (this.h.mode === 'cap' && (this.capT -= dt) <= 0) {
      this.capT = 0.5;
      const on = new Set<string>();
      for (const id of [...this.h.players, ...this.h.bots]) {
        const p = this.h.pos(id), tm = this.h.team[id];
        if (!p || !tm) continue;
        // same rule as the host: people must stand on the floor, bots count at any height
        if (this.person(id) ? p.y < -1 || p.y >= 1 : !this.h.bot(id)?.alive) continue;
        if (Math.hypot(p.x, p.z) < CAP_R) on.add(tm);
      }
      if (on.size === 1) { const tm = [...on][0] as 'a' | 'b'; this.ts[tm] = Math.min(CAP_GOAL, this.ts[tm] + 1); }
    }
  }

  kills(id: string): number { return this.get(id)?.k ?? 0; }
  alive(): string[] { return [...this.f].filter(([, v]) => !v.out).map(([id]) => id); }

  /** My own idea of the winners (net ids, bots included) + the ranking. */
  own(): { win: string[]; rank: string[] } {
    const ids = [...this.h.players, ...this.h.bots];
    const rank = this.h.mode === 'zone'
      ? [...ids.filter((i) => !this.f.get(i)!.out), ...ids.filter((i) => this.f.get(i)!.out).sort((a, b) => this.f.get(b)!.koAt - this.f.get(a)!.koAt)]
      : [...ids].sort((a, b) => this.kills(b) - this.kills(a) || (this.f.get(a)!.d - this.f.get(b)!.d));
    let win: string[] = [];
    if (this.h.mode === 'cap') {
      if (this.ts.a !== this.ts.b) { const tw = this.ts.a > this.ts.b ? 'a' : 'b'; win = ids.filter((id) => this.h.team[id] === tw); }
    } else if (this.h.mode === 'zone') {
      const al = this.alive();
      if (al.length === 1) win = al;
    } else {
      const top = this.kills(rank[0]);
      if (top > 0) win = rank.filter((id) => this.kills(id) === top);
    }
    return { win, rank };
  }

  /** Does the host's result fit what I saw (with a little slack for lag)? */
  agrees(hostWin: string[]): boolean {
    const ids = [...this.h.players, ...this.h.bots];
    if (this.h.mode === 'ffa') {
      const top = Math.max(0, ...ids.map((id) => this.kills(id)));
      return hostWin.length ? top > 0 && hostWin.every((id) => this.kills(id) >= top - 1) : top <= 1;
    }
    if (this.h.mode === 'zone') {
      const al = this.alive();
      // the host's winner must still be standing in my eyes (or have fallen within the last moment)
      return hostWin.length === 1 ? al.includes(hostWin[0]) || this.t - (this.f.get(hostWin[0])?.koAt ?? -99) < 3 : al.length !== 1;
    }
    const tw = hostWin.length ? this.h.team[hostWin[0]] : '';
    if (!tw) return Math.abs(this.ts.a - this.ts.b) <= 6;
    const other = tw === 'a' ? 'b' : 'a';
    return hostWin.every((id) => this.h.team[id] === tw) && this.ts[tw] >= this.ts[other] - 6;
  }

  /** What to report: the host's result if it fits, else mine. Net ids; the caller maps them to accounts. */
  verdict(host: { win: string[]; rank: string[] } | undefined): { win: string[]; rank: string[]; mine: boolean } {
    if (host && this.agrees(host.win)) return { ...host, mine: false };
    return { ...this.own(), mine: true };
  }
}
