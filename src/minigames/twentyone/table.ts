/**
 * The table master for «Двадцать одно»: whoever has the smallest id among the players in the
 * world runs the rules (so it keeps working when the session host is elsewhere). Everybody sends
 * `t21.*` events; the master validates them, plays the dealer and writes the state to
 * `ctx.shared('t21')`, which every client renders. Offline it is the same path with one player.
 */
import type { WorldContext } from '@/game/types';
import { act, addSeat, alive, botMove, humanCount, lobby, matchOver, startRound, type Act, type T21 } from './rules';

const KEY = 't21';
const TURN_MS = 30000;

export class T21Table {
  state: T21 | null = null;
  private fns = new Set<(s: T21 | null) => void>();
  private offs: (() => void)[] = [];
  private botT = 0;
  private turnRev = -1;

  constructor(private ctx: WorldContext, private world: string, private dealerName: string) {
    this.state = ctx.shared.get<T21 | null>(KEY, null);
    this.offs.push(
      ctx.shared.watch(KEY, (v) => { this.state = v as T21 | null; this.fns.forEach((f) => f(this.state)); }),
      ctx.net.onEvent('t21.join', (d, from) => this.master() && this.onJoin(from, String((d as { name?: string })?.name ?? '?'))),
      ctx.net.onEvent('t21.leave', (_d, from) => this.master() && this.onLeave(from)),
      ctx.net.onEvent('t21.act', (d, from) => this.master() && this.onAct(from, d as Act)),
      ctx.net.onEvent('t21.mode', (d, from) => this.master() && this.onMode(from, !!(d as { off?: boolean })?.off)),
    );
  }
  onChange(fn: (s: T21 | null) => void): () => void { this.fns.add(fn); return () => this.fns.delete(fn); }
  mySeat(): number { return this.state ? this.state.seats.findIndex((s) => s.id === this.ctx.net.myId) : -1; }

  join(name: string): void { this.ctx.net.event('t21.join', { name }); }
  leave(): void { this.ctx.net.event('t21.leave'); }
  send(a: Act): void { this.ctx.net.event('t21.act', a); }
  /** In the lobby: play with (false) or without (true) the Dealer. */
  setNoDealer(off: boolean): void { this.ctx.net.event('t21.mode', { off }); }

  private master(): boolean {
    const ids = this.ctx.net.playersIn(this.world).slice().sort();
    return (ids[0] ?? this.ctx.net.myId) === this.ctx.net.myId;
  }
  private commit(st: T21): void {
    st.rev++;
    this.ctx.shared.set(KEY, JSON.parse(JSON.stringify(st)));
  }
  private clone(): T21 | null { return this.state ? (JSON.parse(JSON.stringify(this.state)) as T21) : null; }

  private onJoin(id: string, name: string): void {
    let st = this.clone();
    if (!st || st.phase === 'over') st = lobby(this.dealerName);
    if (st.phase !== 'lobby') return; // seated players only between matches
    if (!addSeat(st, id, name)) return;
    st.until = Date.now() + (this.ctx.net.online && this.ctx.net.playersIn(this.world).length > 1 ? 10000 : 900);
    this.commit(st);
  }
  private onMode(id: string, off: boolean): void {
    const st = this.clone();
    if (!st || st.phase !== 'lobby' || !st.seats.some((s) => s.id === id)) return;
    st.noDealer = off;
    // give everyone a moment to see the switch
    st.until = Math.max(st.until, Date.now() + 3000);
    this.commit(st);
  }
  private onLeave(id: string): void {
    const st = this.clone();
    if (!st) return;
    const i = st.seats.findIndex((s) => s.id === id);
    if (i < 0) return;
    if (st.phase === 'lobby') { st.seats.splice(i, 1); if (st.seats.length === 1) { this.ctx.shared.set(KEY, null); return; } }
    else {
      if (st.phase === 'play' && st.turn === i) act(st, i, { a: 'stand' });
      st.seats[i].out = true;
      st.seats[i].lives = 0;
      if (st.phase !== 'over' && (st.noDealer || !st.seats.some((s) => !s.bot && !s.out))) matchOver(st);
    }
    this.commit(st);
  }
  private onAct(id: string, a: Act): void {
    const st = this.clone();
    if (!st) return;
    const i = st.seats.findIndex((s) => s.id === id);
    if (i < 0 || st.seats[i].bot) return;
    const turn = st.turn;
    if (!act(st, i, a)) return;
    this.afterAct(st);
    if (st.phase === 'play' && st.turn !== turn) st.until = Date.now() + TURN_MS;
    this.commit(st);
  }
  private afterAct(st: T21): void {
    if (st.phase === 'reveal') st.until = Date.now() + 4200;
  }

  /** Call every frame from the world. Only the master changes anything. */
  update(dt: number): void {
    const st0 = this.state;
    if (!st0 || !this.master()) return;
    const now = Date.now();
    // players who left the world forfeit
    const here = new Set(this.ctx.net.playersIn(this.world));
    const gone = st0.seats.find((s) => !s.bot && !s.out && !here.has(s.id));
    if (gone) { this.onLeave(gone.id); return; }
    if (st0.phase === 'lobby') {
      if (now > st0.until && st0.seats.length > 1) {
        const st = this.clone()!;
        // a lone player cannot sit a match without the Dealer
        if (st.noDealer && humanCount(st) < 2) st.noDealer = false;
        startRound(st); st.until = now + TURN_MS; this.commit(st); }
      return;
    }
    if (st0.phase === 'reveal') {
      if (now > st0.until) {
        const st = this.clone()!;
        if (matchOver(st)) st.until = now + 8000;
        else { startRound(st); st.until = now + TURN_MS; }
        this.commit(st);
      }
      return;
    }
    if (st0.phase !== 'play') return;
    const seat = st0.seats[st0.turn];
    if (this.turnRev !== st0.turn * 1000 + st0.round) { this.turnRev = st0.turn * 1000 + st0.round; this.botT = 0; }
    if (seat.bot) {
      this.botT += dt;
      if (this.botT < 0.95) return;
      this.botT = 0;
      const st = this.clone()!;
      const mv = botMove(st, st.turn);
      if (!act(st, st.turn, mv)) act(st, st.turn, { a: 'stand' });
      this.afterAct(st);
      if (st.phase === 'play' && st.turn !== st0.turn) st.until = now + TURN_MS;
      this.commit(st);
      return;
    }
    // a human who sleeps through the turn stands (only matters with other people waiting)
    if (alive(st0).length > 2 || this.ctx.net.online) {
      if (now > st0.until) {
        const st = this.clone()!;
        act(st, st.turn, { a: 'stand' });
        this.afterAct(st);
        st.until = now + TURN_MS;
        this.commit(st);
      }
    }
  }
  dispose(): void { this.offs.forEach((f) => f()); }
}
