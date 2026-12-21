/**
 * World registry. Each world is a separate chunk, loaded on first visit.
 * To add a world: create `worlds/<id>/index.ts` exporting a default `WorldFactory`
 * and register it here. Ids listed in PLANNED are not ported yet (see docs/PORTING.md).
 */
import type { WorldFactory } from '@/game/types';

export const WORLDS: Record<string, () => Promise<{ default: WorldFactory }>> = {
  room: () => import('./room'),
  flight: () => import('./flight'),
  city: () => import('./city'),
  nether: () => import('./nether'),
  table: () => import('./table'),
  attic: () => import('./attic'),
  pool: () => import('./pool'),
  epilogue: () => import('./epilogue'),
  island: () => import('./island'),
  pad: () => import('./pad'),
  backrooms: () => import('./backrooms'),
  arena: () => import('./arena'),
  workshop: () => import('./workshop'),
  drawn: () => import('./drawn'),
};

/** Worlds that exist in the classic game but are not ported yet. */
export const PLANNED = [] as const;
