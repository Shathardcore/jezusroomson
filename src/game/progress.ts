/**
 * Registry for the menu's "Records" and "Achievements" screens.
 * - A record = one line in `RECORDS` (+ its board in `game/boards.ts` with the same id, + text keys in `i18n/ru.ts`).
 *   Records are shown grouped by place, in story order; clicking one opens its online leaderboard.
 *   Values are read from `Save` (`best` map via bestScore, or `rec.<id>` keys); times are seconds.
 * - An achievement = one line in `ACHIEVEMENTS`: a flag (`ctx.flag`) or a `test()` over saved progress.
 *   Keep only things that take skill or exploring: story steps everyone passes are not achievements.
 */
import { Save } from '@/engine/Save';
import type { Key } from '@/i18n';
import { BOARD, type BoardKind } from './boards';

export type Group = 'room' | 'kid' | 'flight' | 'city' | 'arena' | 'attic' | 'pool' | 'nether' | 'island';
/** Story order of the groups on the Records screen. */
export const GROUPS: Group[] = ['room', 'kid', 'flight', 'city', 'arena', 'attic', 'pool', 'nether', 'island'];

export interface RecordDef {
  /** Also the leaderboard id (`game/boards.ts`). */
  id: string;
  group: Group;
  name: Key;
  icon: string;
  /** Returns 0 when never played. */
  value(): number;
  /** Second line, e.g. best survival time. */
  extra?(): string | null;
  unit?: Key;
  /** Custom text for the value (times etc). */
  fmt?(v: number): string;
  /** Name hidden («???») until played once. */
  secret?: boolean;
  /** Mini-games that can be started straight from the menu once this returns true. */
  quick?: { world: string; unlocked(): boolean };
}

export interface AchDef {
  /** Flag name (also the id). */
  flag: string;
  icon: string;
  name: Key;
  desc: Key;
  /** Unlocked by saved progress instead of the flag itself. */
  test?(): boolean;
  /** Name and description stay "???" until unlocked. */
  secret?: boolean;
}

const best = (id: string) => () => Save.get<Record<string, number>>('best', {})[id] ?? 0;
const rec = (key: string) => () => Save.get(key, 0);
const flag = (f: string) => !!Save.get<Record<string, boolean>>('flags', {})[f];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Race-style time: m:ss.d */
export const lap = (v: number) => `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, '0')}`;
const RACES = [['kv', 'rc.kv', 24, 29, 36], ['big', 'rc.big', 50, 58, 70], ['air', 'rc.air', 42, 50, 62], ['web', 'rc.web', 80, 95, 110]] as const;

export const RECORDS: RecordDef[] = [
  { id: 'snake', group: 'room', name: 'pr.r.snake', icon: '🐍', value: best('snake'), unit: 'pr.u.pts' },
  { id: 'bsnake', group: 'room', name: 'pr.r.bsnake', icon: '🐙', value: rec('rec.bsnake'), unit: 'pr.u.pts', secret: true },
  { id: 'snakeland', group: 'room', name: 'pr.r.snakeland', icon: '🌋', value: rec('rec.snakeland'), unit: 'pr.u.pts', secret: true, quick: { world: 'room', unlocked: () => Save.get('rec.snakeland', 0) > 0 } },
  { id: 'rack', group: 'room', name: 'pr.r.rack', icon: '🖥', value: best('rack'), unit: 'pr.u.pts' },
  { id: 'rhythm', group: 'room', name: 'pr.r.simon', icon: '🎵', value: () => Object.values(Save.get<Record<string, { sc: number }>>('rec.rh', {})).reduce((a, r) => a + r.sc, 0), unit: 'pr.u.pts' },
  { id: 'mono', group: 'kid', name: 'pr.r.mono', icon: '🎲', value: rec('rec.mono.wins'), unit: 'pr.u.wins' },
  { id: 'croc', group: 'kid', name: 'pr.r.croc', icon: '🎨', value: rec('rec.croc'), unit: 'pr.u.pts' },
  { id: 'alias', group: 'kid', name: 'pr.r.alias', icon: '💬', value: rec('rec.alias'), unit: 'pr.u.words' },
  { id: 'flight', group: 'flight', name: 'pr.r.flight', icon: '⭕', value: () => Save.get('best.flight', 0), fmt: lap },
  ...RACES.map(([id, name, g, sv, b]): RecordDef => ({
    id: 'race.' + id, group: 'city', name, icon: id === 'air' ? '🛩' : id === 'web' ? '🕸' : '🏁',
    value: () => Save.get<Record<string, number>>('rec.race', {})[id] ?? 0,
    fmt: (v) => `${v <= g ? '🥇 ' : v <= sv ? '🥈 ' : v <= b ? '🥉 ' : ''}${lap(v)}`,
  })),
  { id: 'dogs', group: 'city', name: 'pr.r.dogs', icon: '🐕', value: rec('rec.dogs'), unit: 'pr.u.pts' },
  { id: 'taxi', group: 'city', name: 'pr.r.taxi', icon: '🚕', value: rec('rec.taxi'), unit: 'pr.u.rides' },
  { id: 'arena', group: 'arena', name: 'pr.r.arena', icon: '🎯', value: rec('rec.arWins'), unit: 'pr.u.wins' },
  { id: 'arena.kills', group: 'arena', name: 'pr.r.arKills', icon: '💀', value: rec('rec.arKills'), unit: 'pr.u.kills' },
  { id: 't21', group: 'attic', name: 'pr.r.t21', icon: '🃏', value: rec('rec.t21.wins'), unit: 'pr.u.wins' },
  { id: 'tea', group: 'attic', name: 'pr.r.tea', icon: '🫖', value: rec('rec.tea.wins'), unit: 'pr.u.wins' },
  { id: 'korridor', group: 'pool', name: 'pr.r.korr', icon: '🐈', value: rec('rec.korr'), unit: 'pr.u.pts', quick: { world: 'pool', unlocked: () => Save.get('rec.korr', 0) > 0 || flag('ach.catrun') } },
  { id: 'mine', group: 'nether', name: 'pr.r.mine', icon: '⛏', value: rec('rec.mine'), unit: 'pr.u.pts', quick: { world: 'nether', unlocked: () => Save.get('rec.mine', 0) > 0 } },
  {
    id: 'megalodon', group: 'island', name: 'pr.r.meg', icon: '🦈', value: rec('rec.meg'), unit: 'pr.u.pts', secret: true,
    extra: () => (Save.get('rec.megT', 0) > 0 ? mmss(Save.get('rec.megT', 0)) : null),
    quick: { world: 'island', unlocked: () => flag('story.end') },
  },
];

/** Board kind of a record (how its leaderboard sorts). */
export const kindOf = (r: RecordDef): BoardKind => BOARD[r.id]?.kind ?? 'hi';
/** Local value → the integer the server keeps (times in tenths of a second). */
export const toScore = (r: RecordDef, v: number): number => Math.round(kindOf(r) === 'lo' ? v * 10 : v);
export const fromScore = (r: RecordDef, s: number): number => (kindOf(r) === 'lo' ? s / 10 : s);
export const fmtRecord = (r: RecordDef, v: number): string => (r.fmt ? r.fmt(v) : v.toLocaleString('ru-RU'));

const allGold = () => RACES.every(([id]) => flag('ach.race.' + id));

export const ACHIEVEMENTS: AchDef[] = [
  // room
  { flag: 'ach.rack25', icon: '🖥', name: 'pr.a.rack25', desc: 'pr.a.rack25.d' },
  { flag: 'ach.simon10', icon: '🎵', name: 'pr.a.simon10', desc: 'pr.a.simon10.d' },
  { flag: 'ach.tapes', icon: '🎧', name: 'pr.a.tapes', desc: 'pr.a.tapes.d' },
  { flag: 'ach.bsnTrap', icon: '🔲', name: 'pr.a.bsnTrap', desc: 'pr.a.bsnTrap.d' },
  { flag: 'ach.bsnBoss', icon: '🐙', name: 'pr.a.bsnBoss', desc: 'pr.a.bsnBoss.d' },
  { flag: 'ach.slBoss', icon: '👑', name: 'ach.slBoss', desc: 'pr.a.slBoss.d' },
  { flag: 'ach.slWave', icon: '⤴', name: 'ach.slWave', desc: 'pr.a.slWave.d' },
  { flag: 'ach.slLv', icon: '🧬', name: 'ach.slLv', desc: 'pr.a.slLv.d' },
  { flag: 'ach.slAll', icon: '🌋', name: 'ach.slAll', desc: 'pr.a.slAll.d' },
  // drawn world party games
  { flag: 'ach.mono', icon: '🎲', name: 'pr.a.mono', desc: 'pr.a.mono.d' },
  { flag: 'ach.mono3', icon: '👑', name: 'pr.a.mono3', desc: 'pr.a.mono3.d' },
  { flag: 'ach.croc.fast', icon: '👁', name: 'pr.a.crocFast', desc: 'pr.a.crocFast.d' },
  { flag: 'ach.croc.art', icon: '🎨', name: 'pr.a.crocArt', desc: 'pr.a.crocArt.d' },
  { flag: 'ach.alias10', icon: '💬', name: 'pr.a.alias10', desc: 'pr.a.alias10.d' },
  { flag: 'ach.aliasWin', icon: '🏆', name: 'pr.a.aliasWin', desc: 'pr.a.aliasWin.d' },
  // flight + city
  { flag: 'ach.ghast', icon: '👻', name: 'ne.ghastAch', desc: 'pr.a.ghast.d', secret: true },
  { flag: 'city.church', icon: '✝', name: 'pr.a.church', desc: 'pr.a.church.d' },
  { flag: 'ach.raceAll', icon: '🏅', name: 'pr.a.raceAll', desc: 'pr.a.raceAll.d', test: allGold },
  { flag: 'ach.dogs25', icon: '🐕', name: 'pr.a.dogs25', desc: 'pr.a.dogs25.d' },
  { flag: 'ach.taxi25', icon: '🚕', name: 'pr.a.taxi25', desc: 'pr.a.taxi25.d', test: () => Save.get('rec.taxi', 0) >= 25 },
  // arena
  { flag: 'ach.ar.ffa', icon: '⏱', name: 'pr.a.arFfa', desc: 'pr.a.arFfa.d' },
  { flag: 'ach.ar.zone', icon: '☠', name: 'pr.a.arZone', desc: 'pr.a.arZone.d' },
  { flag: 'ach.ar.cap', icon: '🚩', name: 'pr.a.arCap', desc: 'pr.a.arCap.d' },
  // attic
  { flag: 'ach.t21x', icon: '🃏', name: 'pr.a.t21', desc: 'pr.a.t21.d', test: () => Save.get('rec.t21.wins', 0) >= 10 },
  { flag: 'ach.teax', icon: '🫖', name: 'pr.a.tea', desc: 'pr.a.tea.d', test: () => Save.get('rec.tea.wins', 0) >= 10 },
  // pool, nether, island
  { flag: 'ach.catrun', icon: '🐈', name: 'pr.a.catrun', desc: 'pr.a.catrun.d' },
  { flag: 'ach.mine', icon: '⛏', name: 'pr.a.mine', desc: 'pr.a.mine.d' },
  { flag: 'ach.meg', icon: '🦈', name: 'pr.a.meg', desc: 'ach.meg' },
  // story milestones that take the whole game
  { flag: 'story.end', icon: '🏝', name: 'pr.a.end', desc: 'pr.a.end.d', secret: true },
  { flag: 'ach.coopend', icon: '🖍️', name: 'pr.a.coopend', desc: 'pr.a.coopend.d', secret: true },
  { flag: 'ach.truend', icon: '🌅', name: 'pr.a.truend', desc: 'pr.a.truend.d', secret: true },
];

export const achieved = (a: AchDef) => (a.test ? a.test() : flag(a.flag));
