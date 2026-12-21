/**
 * Party games of the drawn world (side games, not part of the story). Each is a factory
 * `(ctx, worldId) => Minigame`: start it with `ctx.startMinigame(make(ctx, world.id))` from an interactable.
 * Everybody in the same world who opens the same game sits at the same table (host-run, `ctx.shared`).
 * Offline they work too: the board game with bots, the word games on one screen («одним экраном»).
 */
import type { Minigame, WorldContext } from '@/game/types';
import type { Key } from '@/i18n';

export interface PartyGame { id: 'mono' | 'croc' | 'alias'; name: Key; icon: string; make(ctx: WorldContext, world: string): Promise<Minigame> }

export const PARTY: PartyGame[] = [
  { id: 'mono', name: 'pg.mono', icon: '🎲', make: async (ctx, w) => (await import('./mono')).boardGame(ctx, w) },
  { id: 'croc', name: 'pg.croc', icon: '🎨', make: async (ctx, w) => (await import('./croc')).drawingGame(ctx, w) },
  { id: 'alias', name: 'pg.alias', icon: '💬', make: async (ctx, w) => (await import('./alias')).wordGame(ctx, w) },
];
