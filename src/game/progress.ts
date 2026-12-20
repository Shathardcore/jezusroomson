/**
 * Registry for the menu's "Records" and "Achievements" screens.
 * Adding a mini-game record or an achievement = one line here + its text keys in `i18n/ru.ts`.
 * Records are read from `Save` (`best.<id>` via bestScore, or `rec.<id>`); achievements are flags (`ctx.flag`).
 */
import { Save } from '@/engine/Save';
import type { Key } from '@/i18n';

export interface RecordDef {
  id: string;
  name: Key;
  icon: string;
  /** Returns 0 when never played. */
  value(): number;
  /** Second line, e.g. best survival time. */
  extra?(): string | null;
  unit?: Key;
  /** Custom text for the value (times etc). */
  fmt?(v: number): string;
  /** Mini-games that can be started straight from the menu once this returns true. */
  quick?: { world: string; unlocked(): boolean };
}

export interface AchDef {
  flag: string;
  icon: string;
  name: Key;
  desc: Key;
  /** Description stays "???" until unlocked. */
  secret?: boolean;
}

const best = (id: string) => () => Save.get<Record<string, number>>('best', {})[id] ?? 0;
const rec = (key: string) => () => Save.get(key, 0);
const flag = (f: string) => !!Save.get<Record<string, boolean>>('flags', {})[f];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const RECORDS: RecordDef[] = [
  { id: 'snake', name: 'pr.r.snake', icon: '🐍', value: best('snake'), unit: 'pr.u.pts' },
  { id: 'rhythm', name: 'pr.r.simon', icon: '🎵', value: () => Object.values(Save.get<Record<string, { sc: number }>>('rec.rh', {})).reduce((a, r) => a + r.sc, 0), unit: 'pr.u.pts' },
  { id: 'rack', name: 'pr.r.rack', icon: '🖥', value: best('rack'), unit: 'pr.u.pts' },
  { id: 'korridor', name: 'pr.r.korr', icon: '🐈', value: rec('rec.korr'), unit: 'pr.u.pts', quick: { world: 'pool', unlocked: () => Save.get('rec.korr', 0) > 0 || flag('ach.catrun') } },
  {
    id: 'megalodon', name: 'pr.r.meg', icon: '🦈', value: rec('rec.meg'), unit: 'pr.u.pts',
    extra: () => (Save.get('rec.megT', 0) > 0 ? mmss(Save.get('rec.megT', 0)) : null),
    quick: { world: 'island', unlocked: () => flag('story.end') },
  },
  { id: 'mine', name: 'pr.r.mine', icon: '⛏', value: rec('rec.mine'), unit: 'pr.u.pts', quick: { world: 'nether', unlocked: () => Save.get('rec.mine', 0) > 0 } },
  { id: 'bsnake', name: 'pr.r.bsnake', icon: '🐙', value: rec('rec.bsnake'), unit: 'pr.u.pts' },
  { id: 'snakeland', name: 'pr.r.snakeland', icon: '🌋', value: rec('rec.snakeland'), unit: 'pr.u.pts', quick: { world: 'room', unlocked: () => Save.get('rec.snakeland', 0) > 0 } },
  { id: 'dogs', name: 'pr.r.dogs', icon: '🐕', value: rec('rec.dogs'), unit: 'pr.u.pts' },
  { id: 't21', name: 'pr.r.t21', icon: '🃏', value: rec('rec.t21.wins'), unit: 'pr.u.wins' },
  { id: 'tea', name: 'pr.r.tea', icon: '🫖', value: rec('rec.tea.wins'), unit: 'pr.u.wins' },
  { id: 'arena', name: 'pr.r.arena', icon: '🎯', value: rec('rec.arWins'), unit: 'pr.u.wins', extra: () => (Save.get('rec.arKills', 0) > 0 ? `${Save.get('rec.arKills', 0)} 💥` : null) },
  ...([['kv', 'rc.kv', 24, 29, 36], ['big', 'rc.big', 50, 58, 70], ['air', 'rc.air', 42, 50, 62], ['web', 'rc.web', 80, 95, 110]] as const).map(([id, name, g, sv, b]): RecordDef => ({
    id: 'race.' + id, name, icon: id === 'air' ? '🛩' : id === 'web' ? '🕸' : '🏁',
    value: () => Save.get<Record<string, number>>('rec.race', {})[id] ?? 0,
    fmt: (v) => `${v <= g ? '🥇' : v <= sv ? '🥈' : v <= b ? '🥉' : ''} ${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, '0')}`,
  })),
];

export const ACHIEVEMENTS: AchDef[] = [
  { flag: 'room.window', icon: '🪟', name: 'pr.a.window', desc: 'pr.a.window.d' },
  { flag: 'ach.snake20', icon: '🐍', name: 'pr.a.snake20', desc: 'pr.a.snake20.d' },
  { flag: 'ach.simon10', icon: '🎵', name: 'pr.a.simon10', desc: 'pr.a.simon10.d' },
  { flag: 'ach.rack25', icon: '🖥', name: 'pr.a.rack25', desc: 'pr.a.rack25.d' },
  { flag: 'room.portalLit', icon: '🔥', name: 'pr.a.portal', desc: 'pr.a.portal.d', secret: true },
  { flag: 'city.cleared', icon: '🏙', name: 'pr.a.city', desc: 'pr.a.city.d' },
  { flag: 'city.church', icon: '✝', name: 'pr.a.church', desc: 'pr.a.church.d' },
  { flag: 'ach.dogs25', icon: '🐕', name: 'pr.a.dogs25', desc: 'pr.a.dogs25.d' },
  { flag: 'ach.race', icon: '🏁', name: 'pr.a.race', desc: 'pr.a.race.d' },
  { flag: 'ach.ghast', icon: '👻', name: 'ne.ghastAch', desc: 'pr.a.ghast.d', secret: true },
  { flag: 'story.dog', icon: '🐕', name: 'pr.a.dog', desc: 'pr.a.dog.d', secret: true },
  { flag: 'ach.catrun', icon: '🐈', name: 'pr.a.catrun', desc: 'pr.a.catrun.d' },
  { flag: 'ach.t21', icon: '🃏', name: 'pr.a.t21', desc: 'ach.t21' },
  { flag: 'ach.tea', icon: '🫖', name: 'pr.a.tea', desc: 'ach.tea' },
  { flag: 'story.end', icon: '🏝', name: 'pr.a.end', desc: 'pr.a.end.d', secret: true },
  { flag: 'ach.meg', icon: '🦈', name: 'pr.a.meg', desc: 'ach.meg' },
  { flag: 'ach.ar.ffa', icon: '⏱', name: 'pr.a.arFfa', desc: 'pr.a.arFfa.d' },
  { flag: 'ach.ar.zone', icon: '☠', name: 'pr.a.arZone', desc: 'pr.a.arZone.d' },
  { flag: 'ach.ar.cap', icon: '🚩', name: 'pr.a.arCap', desc: 'pr.a.arCap.d' },
  { flag: 'ach.mine', icon: '⛏', name: 'pr.a.mine', desc: 'pr.a.mine.d' },
  { flag: 'ach.bsnTrap', icon: '🔲', name: 'pr.a.bsnTrap', desc: 'pr.a.bsnTrap.d' },
  { flag: 'ach.bsnBoss', icon: '🐙', name: 'pr.a.bsnBoss', desc: 'pr.a.bsnBoss.d' },
  { flag: 'ach.slBoss', icon: '👑', name: 'ach.slBoss', desc: 'pr.a.slBoss.d' },
  { flag: 'ach.slWave', icon: '⤴', name: 'ach.slWave', desc: 'pr.a.slWave.d' },
  { flag: 'ach.slLv', icon: '🧬', name: 'ach.slLv', desc: 'pr.a.slLv.d' },
  { flag: 'ach.slAll', icon: '🌋', name: 'ach.slAll', desc: 'pr.a.slAll.d' },
  { flag: 'ach.tape1', icon: '📼', name: 'pr.a.tape1', desc: 'pr.a.tape1.d' },
  { flag: 'ach.tapes', icon: '🎧', name: 'pr.a.tapes', desc: 'pr.a.tapes.d' },
  { flag: 'ach.truend', icon: '🌅', name: 'pr.a.truend', desc: 'pr.a.truend.d', secret: true },
];

export const achieved = (a: AchDef) => flag(a.flag);
