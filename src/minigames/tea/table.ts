/**
 * Table master for «Чаепитие» (same model as «Двадцать одно»): the smallest player id in the world
 * runs the rules, everyone sends `tea.*` events, state lives in `ctx.shared('tea')`.
 * The cup order is in the shared state, but the UI never shows it (counts only).
 */
import type { WorldContext } from '@/game/types';
import { act, addSeat, aliveIdx, botMove, lobby, matchOver, startRound, type TAct, type Tea } from './rules';

const KEY = 'tea';
const TURN_MS = 30000;

export class TeaTable {
  state: Tea | null = null;
  private fns = new Set<(s: Tea | null) => void>();
  private offs: (() => void)[] = [];
  private botT = 0;
  private turnRev = -1;

  constructor(private ctx: WorldContext, private world: string, private dealerName: string) {
    this.state = ctx.shared.get<Tea | null>(KEY, null);
    this.offs.push(
      ctx.shared.watch(KEY, (v) => { this.state = v as Tea | null; this.fns.forEach((f) => f(this.state)); }),
      ctx.net.onEvent('tea.join', (d, from) => this.master() && this.onJoin(from, String((d as { name?: string })?.name ?? '?'))),
      ctx.net.onEvent('tea.leave', (_d, from) => this.master() && this.onLeave(from)),
      ctx.net.onEvent('tea.begin', () => { const st = this.master() ? this.clone() : null; if (st?.phase === 'lobby') { st.until = Date.now() + 600; this.commit(st); } }),
      ctx.net.onEvent('tea.act', (d, from) => this.master() && this.onAct(from, d as TAct)),
    );
  }
  onChange(fn: (s: Tea | null) => void): () => void { this.fns.add(fn); return () => this.fns.delete(fn); }
  mySeat(): number { return this.state ? this.state.seats.findIndex((s) => s.id === this.ctx.net.myId) : -1; }
  join(name: string): void { this.ctx.net.event('tea.join', { name }); }
  leave(): void { this.ctx.net.event('tea.leave'); }
  /** Everybody from the common lobby sits: pour now. */
  begin(): void { this.ctx.net.event('tea.begin'); }
  send(a: TAct): void { this.ctx.net.event('tea.act', a); }

  private master(): boolean {
    const ids = this.ctx.net.playersIn(this.world).slice().sort();
    return (ids[0] ?? this.ctx.net.myId) === this.ctx.net.myId;
  }
  private commit(st: Tea): void { st.rev++; this.ctx.shared.set(KEY, JSON.parse(JSON.stringify(st))); }
  private clone(): Tea | null { return this.state ? (JSON.parse(JSON.stringify(this.state)) as Tea) : null; }

  private onJoin(id: string, name: string): void {
    let st = this.clone();
    if (!st || st.phase === 'over') st = lobby(this.dealerName);
    if (st.phase !== 'lobby' || !addSeat(st, id, name)) return;
    st.until = Date.now() + (this.ctx.net.online && this.ctx.net.playersIn(this.world).length > 1 ? 10000 : 900);
    this.commit(st);
  }
  private onLeave(id: string): void {
    const st = this.clone();
    if (!st) return;
    const i = st.seats.findIndex((s) => s.id === id);
    if (i < 0) return;
    if (st.phase === 'lobby') { st.seats.splice(i, 1); if (st.seats.length === 1) { this.ctx.shared.set(KEY, null); return; } }
    else {
      st.seats[i].out = true;
      st.seats[i].hearts = 0;
      if (st.phase === 'play' && !matchOver(st) && st.turn === i) {
        const al = aliveIdx(st);
        st.turn = al.find((k) => k > i) ?? al[0];
        st.until = Date.now() + TURN_MS;
      }
    }
    this.commit(st);
  }
  private onAct(id: string, a: TAct): void {
    const st = this.clone();
    if (!st) return;
    const i = st.seats.findIndex((s) => s.id === id);
    if (i < 0 || st.seats[i].bot) return;
    const turn = st.turn;
    if (!act(st, i, a)) return;
    this.after(st, turn);
    this.commit(st);
  }
  private after(st: Tea, turn: number): void {
    if (st.phase === 'over') st.until = Date.now() + 8000;
    else if (st.turn !== turn) st.until = Date.now() + TURN_MS;
  }

  update(dt: number): void {
    const st0 = this.state;
    if (!st0 || !this.master()) return;
    const now = Date.now();
    const here = new Set(this.ctx.net.playersIn(this.world));
    const gone = st0.seats.find((s) => !s.bot && !s.out && !here.has(s.id));
    if (gone) { this.onLeave(gone.id); return; }
    if (st0.phase === 'lobby') {
      if (now > st0.until && st0.seats.length > 1) { const st = this.clone()!; startRound(st); st.until = now + TURN_MS; this.commit(st); }
      return;
    }
    if (st0.phase !== 'play') return;
    const seat = st0.seats[st0.turn];
    const tr = st0.turn * 1000 + st0.cups.length * 10 + st0.seats[st0.turn].items.length;
    if (this.turnRev !== tr) { this.turnRev = tr; this.botT = 0; }
    if (seat.bot) {
      // a beat longer than 21: the dealer "thinks" over a cup
      this.botT += dt;
      if (this.botT < 1.3) return;
      this.botT = 0;
      const st = this.clone()!;
      const turn = st.turn;
      if (!act(st, turn, botMove(st, turn))) act(st, turn, { a: 'serve', to: aliveIdx(st).find((k) => k !== turn)! });
      this.after(st, turn);
      this.commit(st);
      return;
    }
    if (this.ctx.net.online && now > st0.until) {
      // asleep at the table: drink whatever is next
      const st = this.clone()!;
      const turn = st.turn;
      act(st, turn, { a: 'self' });
      this.after(st, turn);
      this.commit(st);
    }
  }
  dispose(): void { this.offs.forEach((f) => f()); }
}
