/**
 * Every game that can be played with people, in one table. The «Игры» hub and the shared lobby (game/events.ts,
 * ui/lobby.ts) are drawn from it, so adding a game = one entry here plus its `run` (or `ctx.events.on(id)` in the
 * world that hosts it).
 *
 * `run(ctx, e)` is called for EVERY participant at the same moment, `e.in` seconds before the start.
 */
import { STAKES, fmtTok } from '@/game/economy';
import { t, type Key } from '@/i18n';
import { SONGS } from '@/minigames/rhythm/songs';
import { recs, unlocked } from '@/minigames/rhythm/open';
import type { EvStart } from './events';
import { Session } from './session';
import { Wallet } from './wallet';
import type { World, WorldContext } from './types';

export type OptVal = string | number;
export interface GameOpt { id: string; label: Key; vals: [OptVal, () => string][]; def: OptVal; /** a slider instead of buttons (vals unused) */ range?: { min: number; max: number; step: number; fmt(v: number): string }; /** hide while false (depends on the other options) */ when?: (o: Record<string, OptVal>) => boolean; /** this value can't be picked now */ off?: (v: OptVal) => boolean }
export interface GameDef {
  id: string;
  name: Key;
  desc: Key;
  icon: string;
  kind: 'coop' | 'vs' | 'party';
  /** World the players are brought to; null = stay where the host stands (full-screen games). */
  world: string | null;
  spot?: World['spawn'];
  max: number;
  /** Fewer than this can't start (word games…). */
  min?: number;
  opts?: GameOpt[];
  /** What the «play alone» button says when playing alone is something special (bots, one screen). */
  one?: Key;
  /** A choice every player makes for themselves (team…). */
  own?: GameOpt;
  /** Extra line under the settings. */
  note?(o: Record<string, OptVal>): string;
  run?(ctx: WorldContext, e: EvStart): void | Promise<void>;
}
/** What every registry game gets in `EvStart.data`. */
export interface GameData { o: Record<string, OptVal>; seed: number; /** players' own choices (`GameDef.own`) */ p?: Record<string, OptVal> }
export const gameData = (e: EvStart): GameData => (e.data as GameData | undefined) ?? { o: {}, seed: 1 };

const lang: GameOpt = { id: 'lang', label: 'pg.words', vals: [['ru', () => 'RU'], ['en', () => 'EN'], ['uk', () => 'UK']], def: 'ru' };
const range = (id: string, label: Key, min: number, max: number, step: number, def: number, fmt: (v: number) => string): GameOpt => ({ id, label, vals: [], def, range: { min, max, step, fmt } });
const num = (id: string, label: Key, vals: number[], def: number, txt: (v: number) => string): GameOpt => ({ id, label, vals: vals.map((v) => [v, () => txt(v)]), def });
const DRAWN = { x: -11, z: 27, yaw: Math.PI / 2 };

const TRACKS = ['kv', 'big', 'air', 'web'];

export const GAMES: GameDef[] = [
  {
    id: 'meg', name: 'pr.r.meg', desc: 'lb.d.meg', icon: '🦈', kind: 'coop', world: null, max: 6,
    run: async (ctx, e) => { const m = await import('@/minigames/megalodon'); ctx.startMinigame(m.megalodon(ctx, e)); },
  },
  {
    id: 'korr', name: 'pr.r.korr', desc: 'lb.d.korr', icon: '🐈', kind: 'coop', world: null, max: 4,
    run: async (ctx, e) => { const m = await import('@/minigames/korridor'); ctx.startMinigame(m.korridor(ctx, undefined, e)); },
  },
  {
    id: 'mine', name: 'pr.r.mine', desc: 'lb.d.mine', icon: '⛏', kind: 'coop', world: null, max: 4,
    run: async (ctx, e) => { const m = await import('@/minigames/mine'); ctx.startMinigame(m.mine(ctx, undefined, e)); },
  },
  {
    id: 'arena', name: 'ar.title', desc: 'lb.d.arena', icon: '🎯', kind: 'vs', world: 'arena', spot: { x: -23, z: 2.5, yaw: -Math.PI / 2 }, max: 8,
    opts: [
      { id: 'mode', label: 'lb.o.mode', vals: [['ffa', () => t('ar.m.ffa')], ['zone', () => t('ar.m.zone')], ['cap', () => t('ar.m.cap')]], def: 'ffa' },
      { ...num('size', 'ar.size', [2, 3], 2, (v) => `${v} × ${v}`), when: (o) => o.mode === 'cap' },
      { id: 'bots', label: 'ar.bots', vals: [[1, () => t('ar.botsOn')], [0, () => t('ar.botsOff')]], def: 1, when: (o) => o.mode !== 'cap' },
      { ...num('stake', 'ar.stake', [...STAKES], 0, (v) => (v ? fmtTok(v) : t('ar.noBet'))), off: (v) => +v > 0 && (!Wallet.canStake || Wallet.bal < +v) },
    ],
    own: { id: 'team', label: 'ar.team', vals: [['a', () => t('ar.teamA')], ['', () => t('ar.teamAny')], ['b', () => t('ar.teamB')]], def: '', when: (o) => o.mode === 'cap' },
    note: (o) => t(('ar.d.' + o.mode) as Key) + ' ' + (!Wallet.signedIn ? t('ar.guestNote') : o.stake ? t('ar.stakeNote', { n: fmtTok(+o.stake) }) : ''),
  },
  {
    id: 'race', name: 'lb.g.race', desc: 'lb.d.race', icon: '🏁', kind: 'vs', world: 'city', max: 6,
    opts: [{ id: 'tr', label: 'lb.o.track', vals: TRACKS.map((k) => [k, () => t(`rc.${k}` as Key)]), def: 'kv' }],
  },
  { id: 'rh', name: 'rh.title', desc: 'lb.d.rh', icon: '🎵', kind: 'vs', world: 'room', spot: { x: 0.2, z: -1.35, yaw: 0 }, max: 8, opts: [
    { id: 'i', label: 'lb.o.song', vals: SONGS.map((q, i) => [i, () => q.n]), def: 0, off: (v) => !Session.open && !unlocked(+v) },
    { id: 'm', label: 'lb.o.speed', vals: [0, 1, 2].map((m) => [m, () => t(`rh.m${m}` as Key)]), def: 0 },
  ], note: (o) => { const r = recs()[+o.i]; return r ? t('rh.best', { n: r.sc, r: r.r, m: t(`rh.m${r.m}` as Key) }) : t('rh.noBest'); } },
  { id: 't21', name: 'pr.r.t21', desc: 'lb.d.t21', icon: '🃏', kind: 'vs', world: 'attic', spot: { x: 0, z: 2.4, yaw: 0 }, max: 4, opts: [{ id: 'dealer', label: 'lb.o.dealer', vals: [[1, () => t('lb.yes')], [0, () => t('lb.no')]], def: 1 }] },
  { id: 'tea', name: 'pr.r.tea', desc: 'lb.d.tea', icon: '🫖', kind: 'vs', world: 'attic', spot: { x: 2, z: 0.6, yaw: -0.6 }, max: 4 },
  {
    id: 'mono', one: 'lb.bots', name: 'pg.mono', desc: 'lb.d.mono', icon: '🎲', kind: 'party', world: 'drawn', spot: DRAWN, max: 6,
    opts: [
      num('mode', 'mo.mode', [0, 1], 0, (v) => t(v ? 'mo.m.quick' : 'mo.m.normal')),
      num('teams', 'mo.teams', [0, 1], 0, (v) => t(v ? 'mo.tm.on' : 'mo.tm.off')),
      num('rounds', 'mo.rounds', [15, 25, 40, 0], 25, (v) => (v ? t('mo.roundsN', { n: v }) : t('mo.noLimit'))),
      num('bots', 'ar.bots', [0, 1, 2, 3], 0, String),
    ],
    run: async (ctx, e) => { const m = await import('@/minigames/party/mono'); ctx.startMinigame(m.boardGame(ctx, 'drawn', e)); },
  },
  {
    id: 'croc', one: 'lb.oneScreen', name: 'pg.croc', desc: 'lb.d.croc', icon: '🎨', kind: 'party', world: 'drawn', spot: DRAWN, max: 8, min: 2,
    opts: [range('laps', 'cr.laps', 1, 10, 1, 2, (v) => t('cr.lapsN', { n: v })), range('secs', 'cr.secs', 15, 120, 5, 80, (v) => t('pg.sec', { n: v })), lang],
    run: async (ctx, e) => { const m = await import('@/minigames/party/croc'); ctx.startMinigame(m.drawingGame(ctx, 'drawn', e)); },
  },
  {
    id: 'alias', one: 'lb.oneScreen', name: 'pg.alias', desc: 'lb.d.alias', icon: '💬', kind: 'party', world: 'drawn', spot: DRAWN, max: 8, min: 2,
    opts: [
      { id: 'mode', label: 'al.mode', vals: [['solo', () => t('al.m.solo')], ['teams', () => t('al.m.teams')]], def: 'solo' },
      num('goal', 'al.goalL', [15, 25, 40], 25, String), num('secs', 'cr.secs', [45, 60, 90], 60, (v) => t('pg.sec', { n: v })),
      num('diff', 'al.diff', [0, 1, 2, 3], 0, (v) => t(`al.dd${v}` as Key)), num('pen', 'al.pen', [1, 0], 1, (v) => t(v ? 'al.penOn' : 'al.penOff')), lang,
    ],
    run: async (ctx, e) => { const m = await import('@/minigames/party/alias'); ctx.startMinigame(m.wordGame(ctx, 'drawn', e)); },
  },
];
export const gameDef = (id: string): GameDef | undefined => GAMES.find((g) => g.id === id);
