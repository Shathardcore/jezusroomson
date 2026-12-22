/**
 * What kind of session is running:
 *  - 'solo'   the story alone;
 *  - 'coop'   the story together: everyone plays on their own save and gets credit for shared steps;
 *  - 'free'   walking around the worlds with friends, no story to follow;
 *  - 'online' mini-games: the list of games is home. In both of these everything is open from the start and nothing touches the
 *    story save: quest items, quest flags, cassettes and NG+ live in memory until the session ends
 *    (records, achievements, outfits and tokens are still saved as usual).
 */
import { Save } from '@/engine/Save';
import { TAPE_IDS } from './tapeIds';

export type Mode = 'solo' | 'coop' | 'free' | 'online';
/** Shared key that tells everyone who joins what kind of room this is. */
export const MODE_KEY = 'room.mode';

export const Session = {
  mode: 'solo' as Mode,
  /** No story here: everything is open, the save stays untouched. */
  get open(): boolean { return Session.mode === 'online' || Session.mode === 'free'; },
  set(m: Mode): void {
    Session.mode = m;
    if (Session.open) Save.sandbox({ world: 'room', inv: m === 'free' ? ['hammer'] : [], tapes: Object.fromEntries(TAPE_IDS.map((k) => [k, 1])), ng: 0, ngOn: false, god: false, godOn: false }, { 'city.web': true, 'city.catsDone': true, ...(m === 'free' ? { 'room.window': true, 'room.portalLit': true, 'city.cleared': true, 'ne.chaseDone': true } : {}) });
    else Save.sandbox(null);
  },
};
