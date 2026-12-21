/**
 * Online leaderboards: one board per record in the menu (`game/progress.ts` uses the same ids).
 * Pure data (no imports) so `npm run boards:sql` can turn it into the server seed (supabase/boards_seed.sql).
 * - `hi`: higher is better (points), `lo`: lower is better (times in seconds), `count`: a counter that only grows
 *   (wins, rides); the server lets it grow by at most `step` per minute since the last post.
 * - `max` / `min`: the plausible range; posts outside it are rejected by `jr_post`.
 */
export type BoardKind = 'hi' | 'lo' | 'count';
export interface BoardDef { id: string; kind: BoardKind; max: number; min?: number; step?: number }

export const BOARDS: BoardDef[] = [
  { id: 'snake', kind: 'hi', max: 2_000 },
  { id: 'bsnake', kind: 'hi', max: 500_000 },
  { id: 'snakeland', kind: 'hi', max: 5_000_000 },
  { id: 'rack', kind: 'hi', max: 2_000 },
  { id: 'rhythm', kind: 'hi', max: 50_000_000 },
  { id: 'mono', kind: 'count', max: 100_000, step: 2 },
  { id: 'croc', kind: 'hi', max: 20_000 },
  { id: 'alias', kind: 'hi', max: 60 },
  { id: 'flight', kind: 'lo', max: 3_600, min: 15 },
  { id: 'race.kv', kind: 'lo', max: 3_600, min: 14 },
  { id: 'race.big', kind: 'lo', max: 3_600, min: 30 },
  { id: 'race.air', kind: 'lo', max: 3_600, min: 25 },
  { id: 'race.web', kind: 'lo', max: 3_600, min: 45 },
  { id: 'dogs', kind: 'hi', max: 400 },
  { id: 'taxi', kind: 'count', max: 100_000, step: 2 },
  { id: 'arena', kind: 'count', max: 100_000, step: 1 },
  { id: 'arena.kills', kind: 'hi', max: 200 },
  { id: 't21', kind: 'count', max: 100_000, step: 6 },
  { id: 'tea', kind: 'count', max: 100_000, step: 4 },
  { id: 'korridor', kind: 'hi', max: 2_000_000 },
  { id: 'mine', kind: 'hi', max: 2_000_000 },
  { id: 'megalodon', kind: 'hi', max: 5_000_000 },
];
export const BOARD = Object.fromEntries(BOARDS.map((b) => [b.id, b])) as Record<string, BoardDef>;
