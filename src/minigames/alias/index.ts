/** Booth entry for the drawn world (it loads minigames/alias/index.ts by file). The game lives in ../party/alias. */
import type { Minigame, WorldContext } from '@/game/types';
import { wordGame } from '../party/alias';

export default (ctx: WorldContext): Minigame => wordGame(ctx, 'drawn');
