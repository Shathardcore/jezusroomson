/** Booth entry for the drawn world (it loads minigames/monopoly/index.ts by file). The game lives in ../party/mono. */
import type { Minigame, WorldContext } from '@/game/types';
import { boardGame } from '../party/mono';

export default (ctx: WorldContext): Minigame => boardGame(ctx, 'drawn');
