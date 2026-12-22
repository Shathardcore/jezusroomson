/**
 * «Чаепитие» minigame shell: E drinks the next cup, Space serves it to someone, 1–6 or A/D + W use
 * pantry items, Q leaves the table. Seats the player at a chair facing the dealer, like 21.
 */
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import type { EvStart } from '@/game/events';
import type { Minigame, WorldContext } from '@/game/types';
import type { TeaTable } from './table';
import { TeaUi } from './ui';
import { CHAIRS, seatAll, standUp } from '../twentyone';

export { TeaTable } from './table';

export function teaParty(ctx: WorldContext, table: TeaTable, onWin: () => void, dealerAt: [number, number] = [0, -1.25], ev?: EvStart): Minigame {
  const deal = seatAll(ctx, ev, () => table.state, () => table.begin());
  let ui: TeaUi | null = null;
  let off: (() => void) | null = null;
  let tick = 0;
  let rewarded = '';
  let lastN = 0;
  let seated = -1;
  const sit = () => {
    const me = table.mySeat();
    if (me < 1 || me === seated) return;
    seated = me;
    const [x, z] = CHAIRS[(me - 1) % CHAIRS.length];
    const p = ctx.player;
    p.pos.set(x, 0, z);
    p.yaw = Math.atan2(-(dealerAt[0] - x), -(dealerAt[1] - z));
    p.pitch = Math.atan2(1.25 - 1.6, Math.hypot(dealerAt[0] - x, dealerAt[1] - z)) - 0.1;
  };
  const render = () => { sit(); ui?.render(table.state, table.mySeat()); };
  const react = () => {
    const st = table.state, me = table.mySeat();
    if (!st) return;
    if (st.last && st.last.n !== lastN) {
      // in time with the 3D cup being sipped (a served cup travels to the server first)
      const L = st.last, k = L.by >= 0 && L.by !== L.who ? 1.3 : 0.9;
      if (lastN) window.setTimeout(() => ctx.sfx(L.bitter ? (L.who === me ? 'hurt' : 'bad') : 'pop'), k * 1000);
      lastN = st.last.n;
    }
    if (st.phase === 'over' && me >= 0 && st.winners.includes(me) && rewarded !== st.match) {
      rewarded = st.match;
      Save.set('rec.tea.wins', Save.get('rec.tea.wins', 0) + 1);
      void ctx.wallet.earn('win.tea'); ctx.wallet.track('cards');
      ctx.flag('ach.tea', true);
      ctx.sfx('win');
      onWin();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const n = Number(e.key), st = table.state;
    if (n >= 1 && n <= 6 && st) { ui?.useItem(n - 1, st, table.mySeat()); e.preventDefault(); }
    if (e.code === 'Escape' && ui?.cancel()) { render(); e.preventDefault(); e.stopPropagation(); }
  };
  return {
    id: 'tea',
    fov: 52,
    wantsDirs: true,
    freeMouse: true,
    start() {
      ui = new TeaUi({
        self: () => table.send({ a: 'self' }),
        serve: (to) => table.send({ a: 'serve', to }),
        item: (i, to) => table.send({ a: 'item', i, to }),
        leave: () => ctx.stopMinigame(),
        again: ev && ev.players.length > 1 ? () => ctx.events.again() : null,
      });
      lastN = table.state?.last?.n ?? 0;
      off = table.onChange(() => { react(); render(); });
      addEventListener('keydown', onKey, true);
      const st = table.state;
      if (st && st.phase === 'play' && table.mySeat() < 0) ctx.hud.toast(t('t21.spectate'));
      else table.join(ctx.net.nameOf(ctx.net.myId));
      ctx.hud.status(t('tea.help'));
      render();
    },
    action(a) {
      const st = table.state, me = table.mySeat();
      if (!st || me < 0) return a !== 'quit';
      const n = st.seats[me].items.length;
      // picking whom to serve / hit: A/D choose, W/E/Space confirm, Q cancels
      if (ui?.picking) {
        if (a === 'left' || a === 'right') { ui.aimMove(a === 'left' ? -1 : 1, st, me); return true; }
        if (a === 'up' || a === 'use' || a === 'jump') { ui.aimFire(st, me); render(); return true; }
        if (a === 'quit' || a === 'down') { ui.cancel(); render(); return true; }
      }
      if (a === 'use' && st.phase === 'over' && ev && ev.players.length > 1) { ctx.events.again(); return true; }
      if (a === 'use') { table.send({ a: 'self' }); return true; }
      if (a === 'jump') { ui?.serve(st, me); return true; }
      if (a === 'left' || a === 'right') { if (ui && n) { ui.sel = (ui.sel + (a === 'left' ? n - 1 : 1)) % n; render(); } return true; }
      if (a === 'up') { if (ui && n) ui.useItem(Math.min(ui.sel, n - 1), st, me); return true; }
      if (a === 'down') return true;
      return false;
    },
    update(dt) {
      deal();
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
