/**
 * «Двадцать одно» rules — pure state functions shared by every client (only the table master
 * runs them). One deck of cards 1–11, one hidden + open cards per seat, players take turns to
 * draw or stand, closest to the target without going over wins; everyone else loses `bet` lives.
 * Trick cards bend a round: peek, take back, push a card on someone, move the target, raise the
 * bet, shield, draw the perfect card, swap or burn an opponent's last card.
 */

export type TrickId = 'peek' | 'undo' | 'push' | 't17' | 't24' | 't27' | 'up' | 'shield' | 'exact' | 'swap' | 'burn';
export const TRICKS: TrickId[] = ['peek', 'undo', 'push', 't17', 't24', 't27', 'up', 'shield', 'exact', 'swap', 'burn'];
/** Relative frequency in the trick pool. */
const WEIGHT: Record<TrickId, number> = { peek: 3, undo: 3, push: 3, t17: 2, t24: 2, t27: 1, up: 3, shield: 2, exact: 2, swap: 2, burn: 2 };
/** Tricks that act on an opponent. */
export const TARGETED: TrickId[] = ['push', 'swap', 'burn'];

export interface Seat {
  id: string;
  name: string;
  bot: boolean;
  lives: number;
  hidden: number;
  open: number[];
  tricks: TrickId[];
  stood: boolean;
  out: boolean;
  shield: boolean;
  peek: boolean;
}
export interface LogLine { k: string; v?: Record<string, string | number> }
export interface T21 {
  rev: number;
  /** Random id per match (rewards are given once per match). */
  match: string;
  phase: 'lobby' | 'play' | 'reveal' | 'over';
  seats: Seat[];
  deck: number[];
  target: number;
  bet: number;
  turn: number;
  stands: number;
  round: number;
  /** Master clock (ms) when the current phase / turn times out. */
  until: number;
  log: LogLine[];
  /** Seat indices that won the last round / the match. */
  winners: number[];
  losers: number[];
  /** Players only: the Dealer sits out, the last player with lives wins. */
  noDealer?: boolean;
  /** Copies of each card 1–11 in the deck (more at a full table, see `deckSets`). */
  sets?: number;
  /** Most hearts anybody started with (for drawing the empty ones). */
  maxLives?: number;
}

export const MAX_HUMANS = 4;
export const LIVES = 4;
export const HAND_MAX = 4;

const shuffle = <T>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const randomTrick = (): TrickId => {
  const tot = TRICKS.reduce((s, k) => s + WEIGHT[k], 0);
  let r = Math.random() * tot;
  for (const k of TRICKS) if ((r -= WEIGHT[k]) < 0) return k;
  return 'peek';
};
/**
 * One card of each value is enough for two or three hands, but every seat is dealt two cards a
 * round: five seats would leave one card to draw. A bigger table plays with two or three sets.
 */
export const deckSets = (seats: number) => Math.max(1, Math.ceil((seats * 4.4) / 11));
/** Cards of value `v` still unseen by a player who sees `seen` (multiset aware). */
export function unseen(st: T21, seen: number[]): number[] {
  const left: number[] = [];
  const n = st.sets ?? 1;
  for (let v = 1; v <= 11; v++) {
    const k = n - seen.filter((c) => c === v).length;
    for (let j = 0; j < k; j++) left.push(v);
  }
  return left;
}
export const total = (s: Seat) => s.hidden + s.open.reduce((a, b) => a + b, 0);
export const openSum = (s: Seat) => s.open.reduce((a, b) => a + b, 0);
export const alive = (st: T21) => st.seats.map((s, i) => (s.out ? -1 : i)).filter((i) => i >= 0);
const log = (st: T21, k: string, v?: LogLine['v']) => { st.log.push({ k, v }); if (st.log.length > 6) st.log.shift(); };

export function lobby(dealerName: string): T21 {
  return {
    rev: 0, match: Math.random().toString(36).slice(2, 9), phase: 'lobby', deck: [], target: 21, bet: 1, turn: 0, stands: 0, round: 0, until: 0, log: [], winners: [], losers: [],
    seats: [{ id: 'dealer', name: dealerName, bot: true, lives: LIVES, hidden: 0, open: [], tricks: [], stood: false, out: false, shield: false, peek: false }],
  };
}
export function addSeat(st: T21, id: string, name: string): boolean {
  if (st.seats.some((s) => s.id === id) || st.seats.filter((s) => !s.bot).length >= MAX_HUMANS) return false;
  st.seats.push({ id, name, bot: false, lives: LIVES, hidden: 0, open: [], tricks: [], stood: false, out: false, shield: false, peek: false });
  return true;
}

export function startRound(st: T21): void {
  st.round++;
  if (st.round === 1) {
    if (st.noDealer) { st.seats[0].out = true; st.seats[0].lives = 0; }
    // balance by table size: players get a spare heart at a crowded table (they lose most rounds),
    // and the Dealer one more per extra player (+1 from three): four players used to beat him 9 times
    // in 10; with this he wins about half the matches against equally good bots at any table size
    const humans = st.seats.filter((s) => !s.bot).length;
    const mine = LIVES + (humans >= 3 ? 1 : 0);
    for (const s of st.seats) if (!s.bot) s.lives = mine;
    if (!st.noDealer) st.seats[0].lives = LIVES + (humans - 1) + (humans >= 3 ? 1 : 0);
    st.maxLives = Math.max(mine, st.noDealer ? 0 : st.seats[0].lives);
  }
  st.phase = 'play';
  st.sets = deckSets(alive(st).length);
  st.deck = shuffle(Array.from({ length: 11 * st.sets }, (_, i) => (i % 11) + 1));
  st.target = 21;
  st.bet = 1;
  st.stands = 0;
  st.winners = [];
  st.losers = [];
  const live = alive(st);
  for (const i of live) {
    const s = st.seats[i];
    s.hidden = st.deck.pop()!;
    s.open = [st.deck.pop()!];
    s.stood = false;
    s.shield = false;
    s.peek = false;
    const give = st.round === 1 ? 2 : 1;
    for (let k = 0; k < give && s.tricks.length < HAND_MAX; k++) s.tricks.push(randomTrick());
  }
  // whoever sits after last round's starter begins
  st.turn = live[(st.round - 1) % live.length];
  log(st, 'r.round', { n: st.round });
}

const nextOpponent = (st: T21, me: number): number => {
  const live = alive(st);
  const k = live.indexOf(me);
  return live[(k + 1) % live.length];
};

export type Act = { a: 'draw' } | { a: 'stand' } | { a: 'trick'; i: number; to?: number };

/** Applies an action from seat `who`. Returns false if illegal. Ends the turn on draw/stand. */
export function act(st: T21, who: number, x: Act): boolean {
  if (st.phase !== 'play' || who !== st.turn) return false;
  const me = st.seats[who];
  if (x.a === 'draw') {
    const c = st.deck.pop();
    if (c !== undefined) { me.open.push(c); st.stands = 0; me.stood = false; log(st, 'r.draw', { p: me.name, c }); }
    else { st.stands++; me.stood = true; log(st, 'r.empty', { p: me.name }); }
    advance(st);
    return true;
  }
  if (x.a === 'stand') {
    st.stands++;
    me.stood = true;
    log(st, 'r.stand', { p: me.name });
    advance(st);
    return true;
  }
  const id = me.tricks[x.i];
  if (!id) return false;
  let to = x.to ?? nextOpponent(st, who);
  if (to === who || st.seats[to]?.out) to = nextOpponent(st, who);
  const them = st.seats[to];
  switch (id) {
    case 'peek': me.peek = true; break;
    case 'undo': { const c = me.open.length > 1 ? me.open.pop() : undefined; if (c === undefined) return false; st.deck.unshift(c); shuffle(st.deck); break; }
    case 'push': { const c = st.deck.pop(); if (c === undefined) return false; them.open.push(c); st.stands = 0; them.stood = false; break; }
    case 't17': st.target = 17; break;
    case 't24': st.target = 24; break;
    case 't27': st.target = 27; break;
    case 'up': st.bet++; break;
    case 'shield': me.shield = true; break;
    case 'exact': {
      const need = st.target - total(me);
      let best = -1;
      st.deck.forEach((c, i) => { if (c <= need && (best < 0 || c > st.deck[best])) best = i; });
      if (best < 0) return false;
      const [c] = st.deck.splice(best, 1);
      me.open.push(c);
      st.stands = 0;
      break;
    }
    case 'swap': {
      if (!them.open.length || !me.open.length) return false;
      const a = me.open.pop()!, b = them.open.pop()!;
      me.open.push(b); them.open.push(a);
      st.stands = 0;
      break;
    }
    case 'burn': { if (them.open.length < 2) return false; them.open.pop(); st.stands = 0; break; }
  }
  me.tricks.splice(x.i, 1);
  log(st, 'r.trick', { p: me.name, t: id, to: TARGETED.includes(id) ? them.name : '', s: who, d: TARGETED.includes(id) ? to : -1 });
  return true;
}

function advance(st: T21): void {
  const live = alive(st);
  if (st.stands >= live.length || (!st.deck.length && st.stands >= live.length - 1)) { reveal(st); return; }
  st.turn = nextOpponent(st, st.turn);
}

/** Distance from the target; busts are always worse than any non-bust. */
export const dist = (st: T21, s: Seat) => { const v = total(s); return v <= st.target ? st.target - v : 100 + v - st.target; };

function reveal(st: T21): void {
  st.phase = 'reveal';
  const live = alive(st);
  const best = Math.min(...live.map((i) => dist(st, st.seats[i])));
  st.winners = live.filter((i) => dist(st, st.seats[i]) === best);
  st.losers = st.winners.length === live.length ? [] : live.filter((i) => !st.winners.includes(i));
  for (const i of st.losers) {
    const s = st.seats[i];
    s.lives = Math.max(0, s.lives - Math.max(0, st.bet - (s.shield ? 1 : 0)));
    if (s.lives === 0) s.out = true;
  }
  log(st, st.losers.length ? 'r.result' : 'r.tie', { p: st.winners.map((i) => st.seats[i].name).join(', '), b: st.bet });
}

/** Players who can sit a match without the Dealer. */
export const humanCount = (st: T21) => st.seats.filter((s) => !s.bot).length;

/**
 * After a reveal: is the match decided? Dealer out → players alive win; all players out → dealer wins.
 * Without the Dealer: the last player with lives wins.
 */
export function matchOver(st: T21): boolean {
  const dealer = st.seats[0];
  const humans = st.seats.filter((s) => !s.bot && !s.out);
  if (st.noDealer) {
    if (humans.length > 1) return false;
    st.phase = 'over';
    st.winners = st.seats.map((s, i) => (!s.bot && !s.out ? i : -1)).filter((i) => i >= 0);
    return true;
  }
  if (dealer.out || !humans.length) {
    st.phase = 'over';
    st.winners = dealer.out ? st.seats.map((s, i) => (!s.bot && !s.out ? i : -1)).filter((i) => i >= 0) : [0];
    return true;
  }
  return false;
}

/**
 * The dealer's move. It only uses what a player at the table could know: its own hidden card,
 * every open card, the target and the cards still unseen.
 */
export function botMove(st: T21, who: number): Act {
  const me = st.seats[who];
  const T = st.target, mine = total(me);
  const left = unseen(st, [me.hidden, ...st.seats.flatMap((s) => (s.out ? [] : s.open))]);
  const bustP = left.length ? left.filter((c) => mine + c > T).length / left.length : 1;
  const opp = alive(st).filter((i) => i !== who).map((i) => st.seats[i]);
  const oppBest = Math.max(...opp.map((s) => openSum(s) + 6)); // guess the hidden card as ~6
  const has = (k: TrickId) => me.tricks.indexOf(k);
  // fix a bust
  if (mine > T) {
    for (const k of ['undo', 't27', 't24'] as TrickId[]) {
      const i = has(k);
      if (i >= 0 && (k === 'undo' || mine <= (k === 't24' ? 24 : 27))) return { a: 'trick', i };
    }
    return { a: 'stand' };
  }
  if (mine === 17 && T === 21 && has('t17') >= 0) return { a: 'trick', i: has('t17') };
  if (T - mine >= 2 && has('exact') >= 0) return { a: 'trick', i: has('exact') };
  if (T - mine <= 1 && has('up') >= 0) return { a: 'trick', i: has('up') };
  const threat = opp.find((s) => openSum(s) >= T - 5 && s.open.length > 1);
  if (threat && has('burn') >= 0) return { a: 'trick', i: has('burn'), to: st.seats.indexOf(threat) };
  if (threat && openSum(threat) >= T - 3 && has('push') >= 0) return { a: 'trick', i: has('push'), to: st.seats.indexOf(threat) };
  if (bustP > 0.5 && T - mine > 3 && has('shield') >= 0 && !me.shield) return { a: 'trick', i: has('shield') };
  if (!me.peek && has('peek') >= 0 && st.round > 1) return { a: 'trick', i: has('peek') };
  // draw while it is likely safe, or when behind
  if (bustP < 0.4 || (mine < oppBest && bustP < 0.6) || T - mine >= 8) return { a: 'draw' };
  return { a: 'stand' };
}
