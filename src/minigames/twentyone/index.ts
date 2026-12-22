/**
 * «Двадцать одно» at the attic table: the minigame shell around the shared table.
 * E / click «Взять» draws, Space «Хватит» stands, 1–4 or A/D + W play trick cards, Q stands up.
 */
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import { gameData } from '@/game/games';
import type { EvStart } from '@/game/events';
import type { Minigame, WorldContext } from '@/game/types';
import type { T21Table } from './table';
import { T21Ui } from './ui';

export { T21Table } from './table';

/** Chairs around the near side of the attic table (seat 0, the dealer, sits across it). */
export const CHAIRS: [number, number][] = [[0, 1.55], [-1.35, 1.2], [1.35, 1.2], [-1.6, 0.25]];
/**
 * Leaving the table: the chair stands inside the table's collider, so walk the player outwards
 * (away from the table centre, then fanning sideways) to the first free spot. Used to leave you stuck.
 */
export function standUp(ctx: WorldContext): void {
  const p = ctx.player, col = p.world?.collision;
  if (!col) return;
  const a0 = Math.atan2(p.pos.x, p.pos.z);
  for (let r = Math.hypot(p.pos.x, p.pos.z); r < 4; r += 0.1) {
    for (const da of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8]) {
      const x = Math.sin(a0 + da) * r, z = Math.cos(a0 + da) * r;
      if (!col.blocked(x, z, 0)) { p.pos.set(x, 0, z); p.yaw = Math.atan2(x, z) + Math.PI; p.pitch = 0; return; }
    }
  }
}

/** Where seat `i` sits (x, z). */
export const seatXZ = (i: number, dealerAt: [number, number] = [0, -1.25]): [number, number] => (i === 0 ? dealerAt : CHAIRS[(i - 1) % CHAIRS.length]);

/**
 * People from the common lobby sit down one by one: once all of them have a chair (or after 7 s) the host calls
 * `begin`. Returns the per-frame check.
 */
export function seatAll(ctx: WorldContext, ev: EvStart | undefined, state: () => { phase: string; seats: { id: string }[] } | null, begin: () => void): () => void {
  if (!ev || ev.players.length < 2 || ev.host !== ctx.net.myId) return () => {};
  const at = performance.now();
  let done = false;
  return () => {
    const st = state();
    if (done || st?.phase !== 'lobby') return;
    const need = ev.players.filter((id) => ctx.net.roster.some((p) => p.id === id));
    if (!need.every((id) => st.seats.some((s) => s.id === id)) && performance.now() - at < 7000) return;
    done = true;
    begin();
  };
}

export function twentyOne(ctx: WorldContext, table: T21Table, onWin: () => void, dealerAt: [number, number] = [0, -1.25], ev?: EvStart): Minigame {
  const deal = seatAll(ctx, ev, () => table.state, () => table.begin(!gameData(ev!).o.dealer && ev!.players.length > 1));
  let ui: T21Ui | null = null;
  let off: (() => void) | null = null;
  let tick = 0;
  let rewarded = '';
  let lastPhase = '';
  let lastLog = 0;
  let seated = -1;
  const sit = () => {
    const me = table.mySeat();
    if (me < 1 || me === seated) return;
    seated = me;
    const [x, z] = CHAIRS[(me - 1) % CHAIRS.length];
    const p = ctx.player;
    p.pos.set(x, 0, z);
    // face the dealer's head; pitch so it sits between the opponents bar and my hand
    p.yaw = Math.atan2(-(dealerAt[0] - x), -(dealerAt[1] - z));
    p.pitch = Math.atan2(1.25 - 1.6, Math.hypot(dealerAt[0] - x, dealerAt[1] - z)) - 0.1;
  };
  const render = () => { sit(); ui?.render(table.state, table.mySeat()); };
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const n = Number(e.key);
    if (n >= 1 && n <= 4) { const st = table.state; if (st) ui?.pickTrick(n - 1, st, table.mySeat()); e.preventDefault(); }
    if (e.code === 'Escape' && ui?.cancelPick()) { render(); e.preventDefault(); e.stopPropagation(); }
  };
  const react = () => {
    const st = table.state, me = table.mySeat();
    if (!st) return;
    if (st.log.length !== lastLog || st.phase !== lastPhase) {
      const l = st.log[st.log.length - 1];
      if (l?.k === 'r.draw') ctx.sfx('card');
      if (l?.k === 'r.trick') ctx.sfx('pop');
      if (st.phase === 'reveal' && lastPhase !== 'reveal') ctx.sfx(!st.losers.length ? 'flip' : me >= 0 && st.winners.includes(me) ? 'fix' : me >= 0 && st.losers.includes(me) ? 'hurt' : 'flip');
      if (st.phase === 'play' && st.turn === me && lastPhase === 'play') ctx.sfx('pickup');
      lastLog = st.log.length;
      lastPhase = st.phase;
    }
    if (st.phase === 'over' && me >= 0 && st.winners.includes(me) && rewarded !== st.match) {
      rewarded = st.match;
      Save.set('rec.t21.wins', Save.get('rec.t21.wins', 0) + 1);
      void ctx.wallet.earn('win.t21'); ctx.wallet.track('cards');
      ctx.sfx('win');
      // beating friends is its own glory: the Dealer's achievement and the attic prizes need the Dealer
      if (!st.noDealer) { ctx.flag('ach.t21', true); onWin(); }
    }
  };
  return {
    id: 't21',
    fov: 52,
    wantsDirs: true,
    freeMouse: true,
    start() {
      ui = new T21Ui({
        draw: () => table.send({ a: 'draw' }),
        stand: () => table.send({ a: 'stand' }),
        trick: (i, to) => table.send({ a: 'trick', i, to }),
        leave: () => ctx.stopMinigame(),
        again: ev && ev.players.length > 1 ? () => ctx.events.again() : null,
      });
      off = table.onChange(() => { react(); render(); });
      addEventListener('keydown', onKey, true);
      const st = table.state;
      if (st && (st.phase === 'play' || st.phase === 'reveal') && table.mySeat() < 0) ctx.hud.toast(t('t21.spectate'));
      else table.join(ctx.net.nameOf(ctx.net.myId));
      ctx.hud.status(t('t21.help'));
      render();
    },
    action(a) {
      const st = table.state, me = table.mySeat();
      if (!st || me < 0) return a !== 'quit';
      const n = st.seats[me].tricks.length;
      // picking a victim for a trick: A/D choose, W/E confirm, Q/Esc cancel
      if (ui?.picking) {
        if (a === 'left' || a === 'right') { ui.aimMove(a === 'left' ? -1 : 1, st, me); return true; }
        if (a === 'up' || a === 'use' || a === 'jump') { ui.aimFire(st, me); render(); return true; }
        if (a === 'quit' || a === 'down') { ui.cancelPick(); render(); return true; }
      }
      if (a === 'use' && st.phase === 'over' && ev && ev.players.length > 1) { ctx.events.again(); return true; }
      if (a === 'use') { table.send({ a: 'draw' }); return true; }
      if (a === 'jump') { table.send({ a: 'stand' }); return true; }
      if (a === 'left' || a === 'right') { if (ui && n) { ui.sel = (ui.sel + (a === 'left' ? n - 1 : 1)) % n; render(); } return true; }
      if (a === 'up') { if (ui && n) ui.pickTrick(Math.min(ui.sel, n - 1), st, me); return true; }
      if (a === 'down') return true;
      return false;
    },
    update(dt) {
      deal();
      // refresh the lobby countdown once a second
      if ((tick += dt) > 0.5) { tick = 0; if (table.state?.phase === 'lobby') render(); }
    },
    stop() {
      const st = table.state;
      if (st && table.mySeat() >= 0 && st.phase !== 'over') table.leave();
      if (seated > 0) standUp(ctx);
      removeEventListener('keydown', onKey, true);
      off?.();
      ui?.dispose();
      ui = null;
    },
  };
}
