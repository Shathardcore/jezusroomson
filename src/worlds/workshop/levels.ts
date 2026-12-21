/**
 * Workshop levels: race tracks (start + checkpoints + kit pieces on the city streets), plane ring
 * courses (rings with height and rotation, start on the roof airfield) and laser puzzles (a grid of
 * cells, played in the workshop lab). Two premade levels per kind, the player's own ones in `Save`
 * (`levels`), shared ones through Supabase (supabase/levels.sql). `PLAY` hands a level to the city.
 */
import { Save } from '@/engine/Save';
import { Account } from '@/net/Account';
import type { Piece } from '../city/kit';

export type LevelKind = 'track' | 'rings' | 'laser';
export interface TrackData { start: { x: number; z: number; r: number }; cps: { x: number; z: number }[]; pieces: Piece[] }
export interface Ring { x: number; y: number; z: number; yaw: number; pitch: number }
export interface RingData { rings: Ring[] }
/** Laser cell kinds. emit: d = direction 0 E,1 S,2 W,3 N; mirror/split: d 0 '/', 1 '\'; target/filter: c 0 red, 1 blue; portal: c = pair. */
export type LT = 'emit' | 'mirror' | 'bolt' | 'split' | 'block' | 'gem' | 'target' | 'filter' | 'portal';
export interface LCell { t: LT; i: number; j: number; d: number; c: number }
export interface LaserData { w: number; h: number; cells: LCell[] }
export interface Level<K extends LevelKind = LevelKind> {
  id: string; kind: K; name: string; author?: string; premade?: boolean; online?: boolean; mine?: boolean; plays?: number;
  data: K extends 'track' ? TrackData : K extends 'rings' ? RingData : LaserData;
}
export type AnyLevel = Level<'track'> | Level<'rings'> | Level<'laser'>;

const H = Math.PI / 2;
const pc = (t: Piece['t'], x: number, z: number, r = 0, s?: string): Piece => ({ t, x, z, r, s });
const ring = (x: number, y: number, z: number): Ring => ({ x, y, z, yaw: 0, pitch: 0 });
/** Point every ring at the next one (premade courses and the editor's "aim all"). */
export function aimRings(r: Ring[], from: { x: number; y: number; z: number }): Ring[] {
  r.forEach((q, i) => {
    const a = r[i - 1] ?? from, b = r[i + 1] ?? { x: q.x * 2 - a.x, y: q.y * 2 - a.y, z: q.z * 2 - a.z };
    q.yaw = Math.atan2(b.x - a.x, b.z - a.z);
    q.pitch = -Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)) * 0.7;
  });
  return r;
}

export const PREMADE: AnyLevel[] = [
  {
    id: 'p.track.hills', kind: 'track', name: 'Холмы и эстакада', premade: true,
    data: {
      start: { x: -20, z: 0, r: H },
      cps: [{ x: -60, z: 0 }, { x: -68, z: 15 }, { x: -90, z: 15 }, { x: -122, z: 15 }, { x: -120, z: -14 }, { x: -90, z: -30 }, { x: -45, z: -30 }, { x: -30, z: -2 }],
      pieces: [
        pc('banner', -42, 0, H, 'ГОНКИ ПО ГОРОДУ'), pc('boost', -60, 8, 0), pc('cones', -62.5, 4.5, 0.4), pc('banner', -116, 15, H, 'JEZUSROOMSON'),
        pc('kicker', -120, 6, Math.PI), pc('barrier', -114, -24, 0.6), pc('ramp', -100, -30, -H), pc('tires', -96, -25), pc('tires', -96, -35),
        pc('banner', -75, -30, H, 'НЕ ВРЕЗАЙСЯ'), pc('kicker', -55, -30, -H), pc('boost', -30, -22, Math.PI), pc('cones', -26, -14, 0),
      ],
    },
  },
  {
    id: 'p.track.jumps', kind: 'track', name: 'Прыжки по кварталу', premade: true,
    data: {
      start: { x: 0, z: -22, r: 0 },
      cps: [{ x: 0, z: -60 }, { x: 60, z: -60 }, { x: 60, z: 30 }, { x: -30, z: 30 }, { x: -30, z: -30 }, { x: 0, z: -27 }],
      pieces: [
        pc('boost', 0, -40, 0), pc('banner', 0, -48, 0, 'КОТОТАКСИ'), pc('bridge', 30, -60, -H),
        pc('ramp', 60, -15, Math.PI), pc('barrier', 63.5, -4, 0), pc('barrier', 56.5, -4, 0), pc('kicker', 60, 13, Math.PI),
        pc('banner', 15, 30, H, 'МАСТЕРСКАЯ'), pc('cones', 0, 27, H), pc('kicker', -15, 30, H),
        pc('boost', -30, -10, Math.PI), pc('tires', -26, -26), pc('tires', -34, -26), pc('barrier', -24, -34, H), pc('kicker', -14, -30, -H),
      ],
    },
  },
  {
    id: 'p.rings.roofs', kind: 'rings', name: 'Высотный круг', premade: true,
    data: { rings: aimRings([ring(0, 32, -60), ring(40, 42, -100), ring(90, 28, -60), ring(100, 52, 20), ring(40, 22, 60), ring(-20, 36, 40), ring(-60, 24, -20), ring(-20, 46, -80)], { x: 0, y: 20, z: 0 }) },
  },
  {
    id: 'p.rings.slalom', kind: 'rings', name: 'Слалом у башен', premade: true,
    data: { rings: aimRings([ring(20, 16, -40), ring(0, 12, -70), ring(-30, 18, -50), ring(-50, 13, -10), ring(-30, 22, 30), ring(10, 13, 50), ring(50, 19, 30), ring(60, 11, -10), ring(30, 26, -30)], { x: 0, y: 20, z: 0 }) },
  },
  {
    id: 'p.laser.portal', kind: 'laser', name: 'Портал', premade: true,
    data: {
      w: 6, h: 4,
      cells: [
        { t: 'emit', i: 0, j: 0, d: 0, c: 0 }, { t: 'mirror', i: 2, j: 0, d: 1, c: 0 }, { t: 'block', i: 3, j: 0, d: 0, c: 0 },
        { t: 'portal', i: 2, j: 3, d: 0, c: 0 }, { t: 'portal', i: 5, j: 0, d: 0, c: 0 }, { t: 'gem', i: 5, j: 1, d: 0, c: 0 },
        { t: 'mirror', i: 5, j: 2, d: 0, c: 0 }, { t: 'target', i: 3, j: 2, d: 0, c: 0 },
      ],
    },
  },
  {
    id: 'p.laser.blue', kind: 'laser', name: 'Синий фильтр', premade: true,
    data: {
      w: 7, h: 5,
      cells: [
        { t: 'emit', i: 0, j: 2, d: 0, c: 0 }, { t: 'split', i: 3, j: 2, d: 0, c: 0 }, { t: 'target', i: 3, j: 0, d: 0, c: 0 },
        { t: 'filter', i: 4, j: 2, d: 0, c: 1 }, { t: 'gem', i: 5, j: 2, d: 0, c: 0 }, { t: 'mirror', i: 6, j: 2, d: 1, c: 0 },
        { t: 'target', i: 6, j: 4, d: 0, c: 1 }, { t: 'block', i: 1, j: 1, d: 0, c: 0 }, { t: 'block', i: 5, j: 0, d: 0, c: 0 },
        { t: 'block', i: 2, j: 4, d: 0, c: 0 },
      ],
    },
  },
];

// ---------------- laser rules (shared by the editor check and the lab) ----------------
const DI = [1, 0, -1, 0], DJ = [0, 1, 0, -1];
/** '/' swaps E↔N and S↔W, '\' swaps E↔S and W↔N. */
const reflect = (d: number, o: number) => (o === 0 ? [3, 2, 1, 0][d] : [1, 0, 3, 2][d]);
export interface Seg { i0: number; j0: number; i1: number; j1: number; c: number; /** ends at the grid edge (draw to the wall) */ out: boolean }
export interface Trace { segs: Seg[]; lit: Set<string>; solved: boolean }
export const movable = (t: LT) => t === 'mirror' || t === 'split';
/** Follow the beam(s) from every emitter; return segments, lit cells and whether all targets and gems burn. */
export function traceLaser(L: LaserData, cells: LCell[] = L.cells): Trace {
  const at = new Map<string, LCell>();
  for (const c of cells) at.set(c.i + ',' + c.j, c);
  const segs: Seg[] = [];
  const lit = new Set<string>();
  const seen = new Set<string>();
  const queue: [number, number, number, number][] = [];
  for (const c of cells) if (c.t === 'emit') queue.push([c.i, c.j, c.d, 0]);
  let guard = 0;
  while (queue.length && guard++ < 200) {
    let [i, j, d, col] = queue.shift()!;
    let si = i, sj = j;
    for (let step = 0; step < 80; step++) {
      const ni = i + DI[d], nj = j + DJ[d];
      const key = `${ni},${nj},${d},${col}`;
      if (ni < 0 || nj < 0 || ni >= L.w || nj >= L.h) { segs.push({ i0: si, j0: sj, i1: ni, j1: nj, c: col, out: true }); break; }
      if (seen.has(key)) { segs.push({ i0: si, j0: sj, i1: ni, j1: nj, c: col, out: false }); break; }
      seen.add(key);
      i = ni; j = nj;
      const c = at.get(i + ',' + j);
      if (!c) continue;
      const end = () => segs.push({ i0: si, j0: sj, i1: i, j1: j, c: col, out: false });
      if (c.t === 'block' || c.t === 'emit') { end(); break; }
      if (c.t === 'target') { if (c.c === col) lit.add(i + ',' + j); end(); break; }
      if (c.t === 'gem') { lit.add(i + ',' + j); continue; }
      if (c.t === 'filter') { end(); col = c.c; si = i; sj = j; continue; }
      if (c.t === 'mirror' || c.t === 'bolt') { end(); d = reflect(d, c.d); si = i; sj = j; continue; }
      if (c.t === 'split') { end(); queue.push([i, j, reflect(d, c.d), col]); si = i; sj = j; continue; }
      if (c.t === 'portal') {
        const p = cells.find((q) => q.t === 'portal' && q.c === c.c && q !== c);
        end();
        if (!p) break;
        i = p.i; j = p.j; si = i; sj = j;
        continue;
      }
    }
  }
  const need = cells.filter((c) => c.t === 'target' || c.t === 'gem');
  return { segs, lit, solved: need.length > 0 && need.some((c) => c.t === 'target') && need.every((c) => lit.has(c.i + ',' + c.j)) };
}
/** Start layout of a puzzle: the movable pieces leave their solution spots for free cells and turn. */
export function scramble(L: LaserData): LCell[] {
  const fixed = L.cells.filter((c) => !movable(c.t));
  const used = new Set(L.cells.map((c) => c.i + ',' + c.j));
  const free: [number, number][] = [];
  for (let j = 0; j < L.h; j++) for (let i = 0; i < L.w; i++) if (!used.has(i + ',' + j)) free.push([i, j]);
  let seed = L.cells.length * 977 + L.w * 31 + L.h;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out = [...fixed];
  for (const c of L.cells.filter((q) => movable(q.t))) {
    // prefer the rim of the grid: pieces wait at the edge, like on a workbench
    free.sort((a, b) => edge(a, L) - edge(b, L) + (rnd() - 0.5) * 2);
    const f = free.shift();
    out.push(f ? { ...c, i: f[0], j: f[1], d: 1 - c.d } : { ...c, d: 1 - c.d });
  }
  return out;
}
const edge = (p: [number, number], L: LaserData) => Math.min(p[0], p[1], L.w - 1 - p[0], L.h - 1 - p[1]);

// ---------------- storage ----------------
export const Levels = {
  mine(kind: LevelKind): AnyLevel[] {
    return Save.get<AnyLevel[]>('levels', []).filter((l) => l.kind === kind).map((l) => ({ ...l, mine: true }));
  },
  premade(kind: LevelKind): AnyLevel[] { return PREMADE.filter((l) => l.kind === kind); },
  save(l: AnyLevel): void {
    const all = Save.get<AnyLevel[]>('levels', []).filter((q) => q.id !== l.id);
    const { mine: _m, online: _o, premade: _p, plays: _pl, ...rest } = l;
    all.unshift(rest as AnyLevel);
    Save.set('levels', all.slice(0, 60));
  },
  remove(id: string): void { Save.set('levels', Save.get<AnyLevel[]>('levels', []).filter((q) => q.id !== id)); },
  newId: () => 'l.' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
  best(id: string): number { return Save.get<Record<string, number>>('rec.lvl', {})[id] ?? 0; },
  setBest(id: string, t: number): boolean {
    const r = Save.get<Record<string, number>>('rec.lvl', {});
    if (r[id] && r[id] <= t) return false;
    Save.set('rec.lvl', { ...r, [id]: Math.round(t * 10) / 10 });
    return true;
  },
  /** Shared levels of a kind (newest 40). Throws when offline or the table is missing. */
  async online(kind: LevelKind): Promise<AnyLevel[]> {
    const sb = await Account.client();
    const { data, error } = await sb.rpc('jr_levels', { p_kind: kind });
    if (error) throw error;
    return (data as { id: string; name: string; author: string; data: AnyLevel['data']; plays: number; mine: boolean }[])
      .map((r) => ({ id: 'o.' + r.id, kind, name: r.name, author: r.author, data: r.data, plays: r.plays, online: true, mine: r.mine } as AnyLevel));
  },
  async share(l: AnyLevel): Promise<string | null> {
    if (!Account.user) return 'auth';
    try {
      const sb = await Account.client();
      const { data, error } = await sb.rpc('jr_level_put', { p_kind: l.kind, p_name: l.name, p_data: l.data });
      if (error) return 'net';
      const r = data as { ok: boolean; why?: string };
      return r.ok ? null : r.why ?? 'net';
    } catch { return 'net'; }
  },
  async played(l: AnyLevel): Promise<void> {
    if (!l.online) return;
    try { const sb = await Account.client(); await sb.rpc('jr_level_play', { p_id: l.id.slice(2) }); } catch { /* not important */ }
  },
};

/** A level handed from the workshop to the city (race / rings), and where to come back. */
export const PLAY: { level: AnyLevel | null; back: boolean; ret: AnyLevel | null } = { level: null, back: false, ret: null };
