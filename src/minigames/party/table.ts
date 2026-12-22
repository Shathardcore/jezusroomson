/**
 * Generic table master for the drawn-world party games (board game, drawing, word explaining).
 * Same model as the attic tables, but the master is chosen among the SEATED players who are still in
 * the world (only they have the game open): the smallest such id runs the rules, everybody else sends
 * `<key>.join / .leave / .act` events. The state lives in `ctx.shared(<key>)`.
 * Offline it is the same code path: you are the master of your own table.
 *
 * Timers: the master stamps `st.now` on every commit, clients keep the offset so countdowns agree
 * between machines with different clocks (`table.now()`).
 */
import type { EvStart } from '@/game/events';
import type { WorldContext } from '@/game/types';

export interface PSeat {
  id: string;
  name: string;
  /** Run by the master (board game bots) or a local team on one screen (hot-seat). */
  bot: boolean;
  out?: boolean;
}
export interface PState {
  rev: number;
  match: string;
  phase: 'lobby' | 'play' | 'over';
  seats: PSeat[];
  /** Id of the player who opened the lobby: only they change options and press start. */
  host: string;
  /** One screen, several people (offline party mode): every action comes from this device. */
  local?: boolean;
  now: number;
}

export interface PRules<S extends PState, A> {
  key: string;
  maxSeats: number;
  /** Fresh lobby opened by `id`. */
  lobby(id: string, name: string): S;
  /** Can the host start now? */
  canStart(st: S): boolean;
  start(st: S, now: number): void;
  /** A player action (seat index; in local mode the action is the device's). False = ignored. */
  act(st: S, seat: number, a: A, now: number): boolean;
  /** Host-only lobby action (options, bots, local teams). */
  setup?(st: S, a: A): boolean;
  /** A seat left (closed the game or the world) during play. */
  leave(st: S, seat: number, now: number): void;
  /** Master clock: bots, timeouts. Return true to commit. */
  tick?(st: S, now: number, dt: number): boolean;
}

export class PartyTable<S extends PState, A> {
  state: S | null = null;
  private fns = new Set<(s: S | null) => void>();
  private offs: (() => void)[] = [];
  private skew = 0;
  private wantJoin = '';
  private joinT = 0;
  private tickT = 0;
  private tickDt = 0;
  private born = 0;
  private applied = false;
  /** Gathered in the common lobby: no lobby of its own. */
  get gathered(): boolean { return !!this.ev; }

  /**
   * `ev` = the match was gathered in the common lobby (game/events.ts): its host opens the table, applies the chosen
   * settings (`setup` actions, in order) and starts as soon as everyone from the lobby sits.
   */
  constructor(private ctx: WorldContext, private world: string, private rules: PRules<S, A>, private ev?: EvStart, private setups: A[] = []) {
    this.born = performance.now();
    const k = rules.key;
    this.take(ctx.shared.get<S | null>(k, null));
    this.offs.push(
      ctx.shared.watch(k, (v) => {
        const prev = this.state;
        this.take(v as S | null);
        // a seatmate started another match: everyone from the last one is brought back to the new lobby
        const nx = this.state;
        if (!this.ev && prev?.phase === 'over' && nx?.phase === 'lobby' && prev.seats.some((q) => q.id === this.myId && !q.out) && this.mySeat() < 0 && !this.wantJoin) this.join();
        this.fns.forEach((f) => f(this.state));
      }),
      ctx.net.onEvent(k + '.join', (d, from) => this.master() && this.onJoin(from, String((d as { name?: string })?.name ?? '?').slice(0, 24))),
      ctx.net.onEvent(k + '.leave', (_d, from) => this.master() && this.onLeave(from)),
      ctx.net.onEvent(k + '.act', (d, from) => this.master() && this.onAct(from, d as A)),
      ctx.net.onEvent(k + '.setup', (d, from) => this.master() && this.onSetup(from, d as A)),
    );
  }
  private take(v: S | null): void {
    this.state = v;
    if (v?.now) this.skew = v.now - Date.now();
  }
  get myId(): string { return this.ctx.net.myId; }
  /** Master's clock, for countdowns. */
  now(): number { return Date.now() + this.skew; }
  /** Seconds left until a master timestamp. */
  left(until: number): number { return Math.max(0, Math.ceil((until - this.now()) / 1000)); }
  onChange(fn: (s: S | null) => void): () => void { this.fns.add(fn); return () => this.fns.delete(fn); }
  mySeat(): number { return this.state ? this.state.seats.findIndex((s) => s.id === this.myId) : -1; }
  isHost(): boolean { return this.state?.host === this.myId; }

  /** Sit at the table: asks the master; opens a lobby if none shows up within a second (or the last match is over). */
  join(): void {
    this.wantJoin = this.ctx.net.nameOf(this.myId);
    this.joinT = performance.now();
    if (this.ev) {
      this.joinT -= 9000;
      // the same match again (one player, or rematch without the common lobby): apply the settings once more
      if (this.state?.phase === 'over') this.applied = false;
      if (this.ev.host === this.myId && this.state?.phase === 'over') this.ctx.net.event(this.rules.key + '.join', { name: this.wantJoin });
      return;
    }
    if (this.state?.phase === 'lobby' || this.state?.phase === 'play') this.ctx.net.event(this.rules.key + '.join', { name: this.wantJoin });
  }
  /** Stand up. The master handles its own leave right away (its table is about to close). */
  leave(): void {
    this.wantJoin = '';
    if (this.master()) this.onLeave(this.myId);
    else this.ctx.net.event(this.rules.key + '.leave');
  }
  send(a: A): void { this.ctx.net.event(this.rules.key + '.act', a); }
  /** Host lobby actions (options, bots, local teams, start). */
  setup(a: A): void { this.ctx.net.event(this.rules.key + '.setup', a); }

  private presentSeats(st: S): string[] {
    const here = new Set(this.ctx.net.playersIn(this.world));
    here.add(this.myId);
    return st.seats.filter((s) => !s.bot && !s.out && here.has(s.id)).map((s) => s.id);
  }
  /** I run the rules when I am the smallest seated id still here (or the only one around). */
  master(): boolean {
    const st = this.state;
    if (!st) return false;
    const ids = this.presentSeats(st).sort();
    if (ids.length) return ids[0] === this.myId;
    // nobody seated is here (match over, everyone left): the host's machine, else the smallest id in the world
    const all = this.ctx.net.playersIn(this.world).slice().sort();
    return (all[0] ?? this.myId) === this.myId;
  }
  private commit(st: S): void {
    st.rev++;
    st.now = Date.now();
    this.take(JSON.parse(JSON.stringify(st)) as S);
    this.ctx.shared.set(this.rules.key, this.state);
    this.fns.forEach((f) => f(this.state));
  }
  private clone(): S | null { return this.state ? (JSON.parse(JSON.stringify(this.state)) as S) : null; }

  private onJoin(id: string, name: string): void {
    let st = this.clone();
    if (!st || st.phase === 'over') {
      st = this.rules.lobby(id, name);
      this.commit(st);
      return;
    }
    if (st.phase !== 'lobby' || st.local || st.seats.some((s) => s.id === id)) return;
    if (st.seats.length >= this.rules.maxSeats) {
      // a bot gives its chair to a person
      const b = st.seats.findIndex((s) => s.bot);
      if (b < 0) return;
      st.seats.splice(b, 1);
    }
    st.seats.push({ id, name, bot: false });
    this.commit(st);
  }
  private onLeave(id: string): void {
    const st = this.clone();
    if (!st) return;
    const i = st.seats.findIndex((s) => s.id === id);
    if (i < 0) return;
    if (st.phase === 'lobby') {
      st.seats.splice(i, 1);
      const humans = st.seats.filter((s) => !s.bot);
      if (!humans.length || st.local) { this.ctx.shared.set(this.rules.key, null); this.take(null); this.fns.forEach((f) => f(null)); return; }
      if (st.host === id) st.host = humans[0].id;
    } else if (st.phase === 'play') {
      if (st.local) { st.phase = 'over'; }
      else {
        this.rules.leave(st, i, Date.now());
        st.seats[i].out = true;
        if (st.host === id) st.host = st.seats.find((s) => !s.bot && !s.out)?.id ?? st.host;
      }
    } else return;
    this.commit(st);
  }
  private onAct(id: string, a: A): void {
    const st = this.clone();
    if (!st || st.phase !== 'play') return;
    const i = st.seats.findIndex((s) => s.id === id);
    if (st.local ? id !== st.host : i < 0 || st.seats[i].bot || st.seats[i].out) return;
    if (!this.rules.act(st, st.local ? -1 : i, a, Date.now())) return;
    this.commit(st);
  }
  private onSetup(id: string, a: A): void {
    const st = this.clone();
    if (!st || st.phase !== 'lobby' || st.host !== id) return;
    if ((a as { a?: string })?.a === 'start') {
      if (!this.rules.canStart(st)) return;
      st.phase = 'play';
      this.rules.start(st, Date.now());
    } else if (!this.rules.setup?.(st, a)) return;
    this.commit(st);
  }

  private gather(): void {
    const ev = this.ev!, st = this.state, host = ev.host === this.myId, now = performance.now();
    const mine = st?.phase === 'lobby' && st.host === ev.host;
    if (this.wantJoin && this.mySeat() < 0 && now - this.joinT > 1200) {
      if (host && (!st || (st.phase === 'over' && !this.presentSeats(st).length))) { this.joinT = now; this.commit(this.rules.lobby(this.myId, this.wantJoin)); return; }
      if (host || mine) { this.joinT = now; this.ctx.net.event(this.rules.key + '.join', { name: this.wantJoin }); }
    }
    if (!host || !mine || this.applied) return;
    const need = ev.players.filter((id) => this.ctx.net.roster.some((p) => p.id === id));
    if (!need.every((id) => st!.seats.some((s) => s.id === id)) && now - this.born < 9000) return;
    this.applied = true;
    for (const a of this.setups) this.setup(a);
    this.setup({ a: 'start' } as A);
  }
  update(dt: number): void {
    const st0 = this.state;
    if (this.ev) this.gather();
    else if (this.wantJoin && this.mySeat() < 0) {
      // wall clock, not frame time (dt is clamped when frames are slow)
      const waited = (performance.now() - this.joinT) / 1000;
      const empty = !st0 || (st0.phase === 'over' && !this.presentSeats(st0).length);
      if (empty && waited > (st0 ? 0 : 1)) {
        // nobody's table here (waited a second for the shared state to arrive): open a lobby
        this.joinT = performance.now();
        this.commit(this.rules.lobby(this.myId, this.wantJoin));
      } else if (!empty && st0!.phase !== 'play' && waited > 1.5) {
        // a join lost in a race (two lobbies opened at once) or a finished match: ask the master again
        this.joinT = performance.now();
        this.ctx.net.event(this.rules.key + '.join', { name: this.wantJoin });
      }
    }
    if (this.mySeat() >= 0) this.wantJoin = '';
    if (!st0 || !this.master()) return;
    if (!st0.local && st0.phase !== 'over') {
      const here = new Set(this.ctx.net.playersIn(this.world));
      here.add(this.myId);
      const gone = st0.seats.find((s) => !s.bot && !s.out && !here.has(s.id));
      if (gone) { this.onLeave(gone.id); return; }
    }
    if (st0.phase !== 'play' || !this.rules.tick) return;
    // rules work with timestamps, 6 Hz is plenty (and saves a state copy per frame)
    this.tickDt += dt;
    if ((this.tickT += dt) < 0.16) return;
    this.tickT = 0;
    const st = this.clone()!;
    const d = this.tickDt;
    this.tickDt = 0;
    if (this.rules.tick(st, Date.now(), d)) this.commit(st);
  }
  dispose(): void { this.offs.forEach((f) => f()); this.fns.clear(); }
}

/** Short random id (match ids, stroke ids). */
export const rid = () => Math.random().toString(36).slice(2, 9);
export const shuffle = <T>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
