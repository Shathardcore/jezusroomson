/**
 * «Чаепитие» — the attic's second table game (pure rules, run by the table master).
 * The dealer fills a row of cups from a kettle: some are bitter, the rest are fine. Everybody sees
 * how many of each, nobody sees the order. On your turn you either drink the next cup yourself
 * (a fine cup keeps your turn) or serve it to an opponent (their problem now, your turn ends).
 * A bitter cup costs a heart. Pantry items bend the odds. Last one with hearts wins the match.
 */

export type ItemId = 'lemon' | 'sugar' | 'saucer' | 'spoon' | 'mint' | 'honey' | 'jam';
export const ITEMS: ItemId[] = ['lemon', 'sugar', 'saucer', 'spoon', 'mint', 'honey', 'jam'];
const WEIGHT: Record<ItemId, number> = { lemon: 3, sugar: 2, saucer: 3, spoon: 2, mint: 2, honey: 2, jam: 2 };
/** Honey is bad news here: whoever gets it pays +1 ♥ on their next cup, even a fine one. */
export const TARGETED_ITEMS: ItemId[] = ['jam', 'honey'];

export interface TSeat {
  id: string;
  name: string;
  bot: boolean;
  hearts: number;
  items: ItemId[];
  out: boolean;
  /** Skips their next turn (jam). */
  stuck: boolean;
  /** Honey planted on them: next cup they drink costs +1 ♥. */
  honey?: boolean;
}
export interface TLog { k: string; v?: Record<string, string | number> }
export interface Tea {
  rev: number;
  match: string;
  phase: 'lobby' | 'play' | 'over';
  seats: TSeat[];
  /** true = bitter. Hidden from clients by convention: the UI only shows counts. */
  cups: boolean[];
  bitterLeft: number;
  fineLeft: number;
  turn: number;
  /** Peeked by `peekBy` (seat index) for the current front cup. */
  peek: { by: number; bitter: boolean } | null;
  sugar: boolean;
  round: number;
  until: number;
  log: TLog[];
  winners: number[];
  maxHearts: number;
  /** Last effect for the client animation: who drank and what. */
  last: { who: number; by: number; bitter: boolean; dmg: number; n: number } | null;
  /** Last pantry item played, for the animation: `to` = victim (-1 none), `bitter` = what a saucer threw away. */
  ev?: { n: number; id: ItemId; by: number; to: number; bitter?: boolean } | null;
  /** A skipped turn (jam), for the animation. */
  skip?: { n: number; who: number } | null;
}

export const MAX_HUMANS = 4;
export const ITEM_MAX = 6;

const log = (st: Tea, k: string, v?: TLog['v']) => { st.log.push({ k, v }); if (st.log.length > 6) st.log.shift(); };
const rndItem = (): ItemId => {
  const tot = ITEMS.reduce((s, k) => s + WEIGHT[k], 0);
  let r = Math.random() * tot;
  for (const k of ITEMS) if ((r -= WEIGHT[k]) < 0) return k;
  return 'lemon';
};
export const aliveIdx = (st: Tea) => st.seats.map((s, i) => (s.out ? -1 : i)).filter((i) => i >= 0);

export function lobby(dealerName: string): Tea {
  return {
    rev: 0, match: Math.random().toString(36).slice(2, 9), phase: 'lobby', cups: [], bitterLeft: 0, fineLeft: 0, turn: 0, peek: null, sugar: false,
    round: 0, until: 0, log: [], winners: [], maxHearts: 3, last: null,
    seats: [{ id: 'dealer', name: dealerName, bot: true, hearts: 3, items: [], out: false, stuck: false }],
  };
}
export function addSeat(st: Tea, id: string, name: string): boolean {
  if (st.seats.some((s) => s.id === id) || st.seats.filter((s) => !s.bot).length >= MAX_HUMANS) return false;
  st.seats.push({ id, name, bot: false, hearts: 3, items: [], out: false, stuck: false });
  return true;
}

/** New pot of tea. Rounds grow: more cups, more hearts at stake, more items. */
export function startRound(st: Tea): void {
  st.round++;
  if (st.round === 1) {
    // more players → a bit more health so a match does not end in two pours
    st.maxHearts = st.seats.length > 3 ? 4 : 3;
    for (const s of st.seats) s.hearts = st.maxHearts;
  }
  const n = Math.min(8, 3 + st.round + ((Math.random() * 2) | 0));
  const bitter = Math.max(1, Math.min(n - 1, Math.round(n * (0.35 + Math.random() * 0.25))));
  const cups = Array.from({ length: n }, (_, i) => i < bitter);
  for (let i = cups.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [cups[i], cups[j]] = [cups[j], cups[i]]; }
  st.cups = cups;
  st.bitterLeft = bitter;
  st.fineLeft = n - bitter;
  st.peek = null;
  st.sugar = false;
  const give = st.round === 1 ? 2 : 2 + Math.min(1, st.round - 2);
  for (const s of st.seats) if (!s.out) for (let k = 0; k < give && s.items.length < ITEM_MAX; k++) s.items.push(rndItem());
  st.phase = 'play';
  if (st.round === 1) st.turn = aliveIdx(st).find((i) => !st.seats[i].bot) ?? 0;
  else if (st.seats[st.turn]?.out) nextTurn(st, false);
  log(st, 'tr.pot', { b: bitter, f: n - bitter });
}

function nextTurn(st: Tea, fromCurrent = true): void {
  const al = aliveIdx(st);
  if (al.length < 2) return;
  let i = st.turn;
  for (let g = 0; g < st.seats.length * 2; g++) {
    i = (i + 1) % st.seats.length;
    const s = st.seats[i];
    if (s.out) continue;
    if (s.stuck && fromCurrent) { s.stuck = false; log(st, 'tr.stuck', { p: s.name }); st.skip = { n: (st.skip?.n ?? 0) + 1, who: i }; continue; }
    break;
  }
  st.turn = i;
  st.peek = null;
}

export function matchOver(st: Tea): boolean {
  const al = aliveIdx(st);
  const humans = al.filter((i) => !st.seats[i].bot);
  if (al.length > 1 && humans.length > 0) return false;
  st.phase = 'over';
  st.winners = al;
  return true;
}

export type TAct = { a: 'self' } | { a: 'serve'; to: number } | { a: 'item'; i: number; to?: number };

/** Applies an action from seat `who`. Returns false if it was not allowed. */
export function act(st: Tea, who: number, x: TAct): boolean {
  if (st.phase !== 'play' || st.turn !== who) return false;
  const me = st.seats[who];
  if (x.a === 'item') {
    const id = me.items[x.i];
    if (!id) return false;
    const mark = (to: number, bitter?: boolean) => { st.ev = { n: (st.ev?.n ?? 0) + 1, id, by: who, to, bitter }; };
    if (id === 'jam' || id === 'honey') {
      const to = x.to ?? aliveIdx(st).find((k) => k !== who);
      if (to === undefined || to === who || st.seats[to]?.out) return false;
      if (id === 'jam') { if (st.seats[to].stuck) return false; st.seats[to].stuck = true; }
      else { if (st.seats[to].honey) return false; st.seats[to].honey = true; }
      log(st, 'tr.itemTo', { p: me.name, t: id, to: st.seats[to].name });
      mark(to);
    } else if (id === 'lemon') {
      st.peek = { by: who, bitter: st.cups[0] };
      log(st, 'tr.item', { p: me.name, t: id });
      mark(-1);
    } else if (id === 'sugar') {
      if (st.sugar) return false;
      st.sugar = true;
      log(st, 'tr.item', { p: me.name, t: id });
      mark(-1);
    } else if (id === 'saucer') {
      const c = st.cups.shift()!;
      if (c) st.bitterLeft--; else st.fineLeft--;
      st.peek = null;
      log(st, c ? 'tr.saucerB' : 'tr.saucerF', { p: me.name });
      mark(-1, c);
      if (!st.cups.length) { me.items.splice(x.i, 1); startRound(st); return true; }
    } else if (id === 'spoon') {
      st.cups[0] = !st.cups[0];
      if (st.cups[0]) { st.bitterLeft++; st.fineLeft--; } else { st.bitterLeft--; st.fineLeft++; }
      if (st.peek) st.peek.bitter = st.cups[0];
      log(st, 'tr.item', { p: me.name, t: id });
      mark(-1);
    } else if (id === 'mint') {
      if (me.hearts >= st.maxHearts) return false;
      me.hearts++;
      log(st, 'tr.item', { p: me.name, t: id });
      mark(-1);
    }
    me.items.splice(x.i, 1);
    return true;
  }
  const to = x.a === 'self' ? who : x.to;
  if (to === undefined || st.seats[to]?.out || (x.a === 'serve' && to === who)) return false;
  const bitter = st.cups.shift()!;
  if (bitter) st.bitterLeft--; else st.fineLeft--;
  const target = st.seats[to];
  const dmg = (bitter ? (st.sugar ? 2 : 1) : 0) + (target.honey ? 1 : 0);
  target.honey = false;
  st.sugar = false;
  st.peek = null;
  target.hearts = Math.max(0, target.hearts - dmg);
  st.last = { who: to, by: who, bitter: bitter || dmg > 0, dmg, n: (st.last?.n ?? 0) + 1 };
  log(st, bitter ? 'tr.bitter' : dmg ? 'tr.honey' : 'tr.fine', { p: target.name, d: dmg });
  if (target.hearts <= 0) { target.out = true; target.items = []; log(st, 'tr.out', { p: target.name }); }
  if (matchOver(st)) return true;
  const keep = x.a === 'self' && !bitter && !me.out;
  if (!st.cups.length) { if (!keep) nextTurn(st); startRound(st); return true; }
  if (!keep) nextTurn(st);
  return true;
}

/** Dealer AI: uses what it knows (counts, its own peek), plays items when they help. */
export function botMove(st: Tea, who: number): TAct {
  const me = st.seats[who];
  const left = st.cups.length;
  const known = st.peek && st.peek.by === who ? st.peek.bitter : null;
  const pBitter = known === null ? st.bitterLeft / Math.max(1, left) : known ? 1 : 0;
  const foes = aliveIdx(st).filter((i) => i !== who);
  // weakest opponent gets served
  const victim = foes.sort((a, b) => st.seats[a].hearts - st.seats[b].hearts)[0];
  const has = (id: ItemId) => me.items.indexOf(id);
  if (has('mint') >= 0 && me.hearts < st.maxHearts) return { a: 'item', i: has('mint') };
  if (has('honey') >= 0 && foes.length) { const t = foes.find((f) => !st.seats[f].honey); if (t !== undefined) return { a: 'item', i: has('honey'), to: t }; }
  if (known === null && has('lemon') >= 0 && pBitter > 0.2 && pBitter < 0.8) return { a: 'item', i: has('lemon') };
  if (known === true && has('spoon') >= 0 && Math.random() < 0.5) return { a: 'item', i: has('spoon') };
  if (known === true && has('sugar') >= 0 && !st.sugar) return { a: 'item', i: has('sugar') };
  if (known === null && pBitter > 0.6 && has('saucer') >= 0) return { a: 'item', i: has('saucer') };
  if (has('jam') >= 0 && foes.length && Math.random() < 0.4) { const t = foes.find((f) => !st.seats[f].stuck); if (t !== undefined) return { a: 'item', i: has('jam'), to: t }; }
  if (me.honey && known !== true) return { a: 'serve', to: victim }; // never drink with honey on you
  if (known === false) return { a: 'self' };
  if (known === true) return { a: 'serve', to: victim };
  // gamble: drink if more likely fine, with a little noise so it is not perfectly readable
  return pBitter + (Math.random() - 0.5) * 0.15 < 0.45 ? { a: 'self' } : { a: 'serve', to: victim };
}
