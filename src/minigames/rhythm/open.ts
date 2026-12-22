/** Which songs are open and the player's best runs (used by the game itself and by its lobby, game/games.ts). */
import { Save } from '@/engine/Save';
import { TAPE_IDS } from '@/game/tapeIds';
import { SONGS } from './songs';

const tapesN = () => { const g = Save.get<Record<string, 1>>('tapes', {}); return TAPE_IDS.filter((k) => g[k]).length; };
export const TAPE_SONGS = 9;
export const UNL = [0, 0, 0, 0, 0, 0, 0, 0, 0, 160000, 210000, 750000, 270000, 330000, 80000, 400000, 480000, 560000, 110000, 650000, 980000, 1120000, 860000, 1300000, 1800000];
export const ORD = [...Array(SONGS.length).keys()].map((i) => i).sort((a, b) => (a < TAPE_SONGS || b < TAPE_SONGS ? a - b : UNL[a] - UNL[b]));
const TAPE_BONUS = 25000;
export type Rec = Record<string, { sc: number; r: string; m: number }>;
export const recs = (): Rec => Save.get('rec.rh', {});
export const best = (i: number) => recs()[i]?.sc ?? 0;
export const points = () => SONGS.reduce((a, _, i) => a + best(i), 0) + tapesN() * TAPE_BONUS;
export const unlocked = (i: number) => (i < TAPE_SONGS ? i < 1 + tapesN() : points() >= UNL[i]);
export const stars = (d: number) => (d > 5 ? '★★★★★💀' : '★'.repeat(d) + '☆'.repeat(Math.max(0, 5 - d)));
