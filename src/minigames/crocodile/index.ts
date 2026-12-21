/** Booth entry for the drawn world (it loads minigames/crocodile/index.ts by file). The game lives in ../party/croc. */
import type { Minigame, WorldContext } from '@/game/types';
import { drawingGame } from '../party/croc';

export default (ctx: WorldContext): Minigame => drawingGame(ctx, 'drawn');
