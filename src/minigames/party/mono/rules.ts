/**
 * «Карандашград» — a property board game on a looped crayon board (pure rules, run by the table master).
 * 28 squares: start, 16 lots in 6 colour districts, 2 paper transports, 4 «Каракули» cards, 2 taxes,
 * the Puddle (stuck for up to 3 turns), the Piggy bank (collects taxes) and «Splash!» (go to the Puddle).
 * Roll two dice, buy what you land on, charge rent, build up to 3 floors on a whole district, trade.
 * A match has a round limit: last player standing, or the richest when the rounds run out.
 */
import { t, type Key } from '@/i18n';
import { rid, shuffle, type PSeat, type PState, type PRules } from '../table';

export type Kind = 'start' | 'lot' | 'card' | 'tax' | 'tram' | 'puddle' | 'piggy' | 'splash';
export interface TileDef { k: Kind; g?: number; price?: number; tax?: number }
const L = (g: number, price: number): TileDef => ({ k: 'lot', g, price });
const C: TileDef = { k: 'card' };
export const TILES: TileDef[] = [
  { k: 'start' }, L(0, 60), C, L(0, 60), { k: 'tax', tax: 100 }, { k: 'tram', price: 200 }, L(1, 100),
  { k: 'puddle' }, L(1, 100), L(1, 120), C, L(2, 140), L(2, 140), L(2, 160),
  { k: 'piggy' }, L(3, 180), C, L(3, 180), L(3, 200), { k: 'tram', price: 200 }, L(4, 220),
  { k: 'splash' }, L(4, 220), L(4, 240), L(5, 300), C, { k: 'tax', tax: 150 }, L(5, 350),
];
export const N = TILES.length;
export const PUDDLE = 7;
/** District colours (crayon) and the price of one floor. */
export const GROUPS = [
  { c: '#a0704c', b: 50 }, { c: '#5cc4ff', b: 50 }, { c: '#ff6fc4', b: 100 },
  { c: '#ff9f2e', b: 100 }, { c: '#ff4848', b: 150 }, { c: '#4f6dff', b: 200 },
];
export const MAX_LV = 3;
export const START_CASH = 1500;
export const PASS_START = 200;
export const BAIL = 50;
export const ownable = (i: number) => TILES[i].k === 'lot' || TILES[i].k === 'tram';
export const inGroup = (g: number) => TILES.map((t, i) => (t.g === g && t.k === 'lot' ? i : -1)).filter((i) => i >= 0);
export const tileName = (i: number) => ('mo.t' + i) as Key;
export const base = (i: number) => Math.max(2, Math.round((TILES[i].price ?? 0) / 10));
export const LV_MUL = [1, 5, 14, 30];
export const TRAM_RENT = [0, 30, 75];

export interface MSeat extends PSeat {
  cash: number;
  pos: number;
  /** 0 = free, 1..3 = turns spent in the Puddle. */
  jail: number;
  /** «Dry boots» cards (leave the Puddle free). */
  boots: number;
  doubles: number;
}
export interface MTile { own: number; lv: number; mort: boolean }
export interface Offer { from: number; to: number; give: number[]; take: number[]; cash: number; n: number }
export interface MLog { k: string; v?: Record<string, string | number> }
export interface Mono extends PState {
  seats: MSeat[];
  tiles: MTile[];
  turn: number;
  stage: 'roll' | 'buy' | 'end' | 'debt';
  /** After buy/pass/debt: roll again (doubles). */
  again: boolean;
  dice: [number, number];
  rollN: number;
  pot: number;
  round: number;
  rounds: number;
  deck: number[];
  card: { id: number; n: number; who: number } | null;
  offer: Offer | null;
  log: MLog[];
  winners: number[];
  until: number;
  botAt: number;
}
export type MAct =
  | { a: 'roll' } | { a: 'buy' } | { a: 'pass' } | { a: 'end' } | { a: 'bail' } | { a: 'boots' } | { a: 'bankrupt' }
  | { a: 'build'; t: number } | { a: 'sell'; t: number } | { a: 'mort'; t: number } | { a: 'unmort'; t: number }
  | { a: 'offer'; to: number; give: number[]; take: number[]; cash: number } | { a: 'accept' } | { a: 'decline' }
  | { a: 'start' } | { a: 'kick'; i: number } | { a: 'bot' } | { a: 'rounds'; v: number };

export const CARDS = 16;
const BOT_NAMES: Key[] = ['mo.bot0', 'mo.bot1', 'mo.bot2', 'mo.bot3', 'mo.bot4'];
const TURN_MS = 40000;
const OFFER_MS = 25000;

const log = (st: Mono, k: string, v?: MLog['v']) => { st.log.push({ k, v }); if (st.log.length > 10) st.log.shift(); };
export const alive = (st: Mono) => st.seats.map((s, i) => (s.out ? -1 : i)).filter((i) => i >= 0);
export const owns = (st: Mono, i: number) => st.tiles.map((t, k) => (t.own === i ? k : -1)).filter((k) => k >= 0);
export const fullGroup = (st: Mono, g: number, i: number) => inGroup(g).every((k) => st.tiles[k].own === i);
const groupLv = (st: Mono, g: number) => inGroup(g).map((k) => st.tiles[k].lv);
export const groupsOf = (st: Mono, i: number) => GROUPS.map((_, g) => g).filter((g) => fullGroup(st, g, i));
/** Lot can change hands (no floors anywhere in its district). */
export const tradable = (st: Mono, k: number) => TILES[k].k === 'tram' || groupLv(st, TILES[k].g!).every((v) => v === 0);
export function rent(st: Mono, k: number): number {
  const t = st.tiles[k], d = TILES[k];
  if (t.own < 0 || t.mort) return 0;
  if (d.k === 'tram') return TRAM_RENT[st.tiles.filter((x, j) => TILES[j].k === 'tram' && x.own === t.own && !x.mort).length];
  if (t.lv) return base(k) * LV_MUL[t.lv];
  return base(k) * (fullGroup(st, d.g!, t.own) ? 2 : 1);
}
export const unmortCost = (k: number) => Math.ceil(((TILES[k].price ?? 0) / 2) * 1.1);
export function worth(st: Mono, i: number): number {
  let w = st.seats[i].cash;
  st.tiles.forEach((t, k) => {
    if (t.own !== i) return;
    const p = TILES[k].price ?? 0;
    w += t.mort ? p / 2 : p;
    if (t.lv) w += t.lv * GROUPS[TILES[k].g!].b;
  });
  return Math.round(w);
}

function fresh(st: Mono): void {
  st.tiles = TILES.map(() => ({ own: -1, lv: 0, mort: false }));
  st.deck = shuffle([...Array(CARDS).keys()]);
}
export function lobby(id: string, name: string): Mono {
  const st: Mono = {
    rev: 0, now: 0, match: rid(), phase: 'lobby', host: id, seats: [], tiles: [], turn: 0, stage: 'roll', again: false,
    dice: [1, 1], rollN: 0, pot: 0, round: 1, rounds: 25, deck: [], card: null, offer: null, log: [], winners: [], until: 0, botAt: 0,
  };
  st.seats.push(seat(id, name, false));
  fresh(st);
  return st;
}
const seat = (id: string, name: string, bot: boolean): MSeat => ({ id, name, bot, cash: START_CASH, pos: 0, jail: 0, boots: 0, doubles: 0 });

const after = (st: Mono) => { st.stage = st.again ? 'roll' : 'end'; };
function pay(st: Mono, i: number, amt: number, to: number | 'pot' | 'bank'): void {
  st.seats[i].cash -= amt;
  if (to === 'pot') st.pot += amt;
  else if (typeof to === 'number') st.seats[to].cash += amt;
}
/** Stage after an action that may have left the player in debt. */
function settle(st: Mono, i: number): void {
  if (st.seats[i].cash < 0 && i === st.turn) st.stage = 'debt';
}
function goPuddle(st: Mono, i: number): void {
  const p = st.seats[i];
  p.pos = PUDDLE;
  p.jail = 1;
  p.doubles = 0;
  st.again = false;
  log(st, 'mo.l.puddle', { p: p.name });
}
function move(st: Mono, i: number, n: number): void {
  const p = st.seats[i];
  const to = (p.pos + n + N) % N;
  if (n > 0 && to < p.pos) { p.cash += PASS_START; log(st, 'mo.l.start', { p: p.name }); }
  p.pos = to;
  land(st, i);
}
function moveTo(st: Mono, i: number, to: number): void {
  const p = st.seats[i];
  move(st, i, (to - p.pos + N) % N || N);
}
function land(st: Mono, i: number): void {
  const p = st.seats[i], d = TILES[p.pos], t = st.tiles[p.pos];
  switch (d.k) {
    case 'lot': case 'tram':
      if (t.own < 0) { st.stage = 'buy'; return; }
      if (t.own !== i && !t.mort && !st.seats[t.own].out) {
        const r = rent(st, p.pos);
        pay(st, i, r, t.own);
        log(st, 'mo.l.rent', { p: p.name, o: st.seats[t.own].name, m: r });
      }
      break;
    case 'card': drawCard(st, i); return;
    case 'tax': pay(st, i, d.tax!, 'pot'); log(st, 'mo.l.tax', { p: p.name, m: d.tax! }); break;
    case 'splash': goPuddle(st, i); break;
    case 'piggy':
      if (st.pot) { log(st, 'mo.l.piggy', { p: p.name, m: st.pot }); p.cash += st.pot; st.pot = 0; }
      break;
    default: break;
  }
  after(st);
  settle(st, i);
}

function drawCard(st: Mono, i: number): void {
  if (!st.deck.length) st.deck = shuffle([...Array(CARDS).keys()]);
  const id = st.deck.pop()!;
  const p = st.seats[i];
  st.card = { id, n: (st.card?.n ?? 0) + 1, who: i };
  log(st, 'mo.l.card', { p: p.name });
  after(st);
  const others = alive(st).filter((k) => k !== i);
  switch (id) {
    case 0: moveTo(st, i, 0); return;
    case 1: move(st, i, -3); return;
    case 2: p.cash += 100; break;
    case 3: pay(st, i, 50, 'pot'); break;
    case 4: for (const k of others) { const m = Math.min(30, Math.max(0, st.seats[k].cash)); pay(st, k, m, i); } break;
    case 5: for (const k of others) pay(st, i, 20, k); break;
    case 6: goPuddle(st, i); st.stage = 'end'; return;
    case 7: p.boots++; break;
    case 8: {
      const trams = TILES.map((t, k) => (t.k === 'tram' ? k : -1)).filter((k) => k >= 0);
      const to = trams.find((k) => k > p.pos) ?? trams[0];
      moveTo(st, i, to);
      return;
    }
    case 9: pay(st, i, 25 * st.tiles.reduce((s, t) => s + (t.own === i ? t.lv : 0), 0), 'pot'); break;
    case 10: p.cash += 50; break;
    case 11: moveTo(st, i, 17); return;
    case 12: pay(st, i, 80, 'pot'); break;
    case 13: p.cash += 150; break;
    case 14: move(st, i, 4); return;
    case 15: pay(st, i, Math.min(150, Math.round(Math.max(0, p.cash) * 0.1)), 'pot'); break;
  }
  settle(st, i);
}

function nextTurn(st: Mono, now: number): void {
  const al = alive(st);
  st.offer = null;
  if (al.length <= 1) { finish(st); return; }
  const cur = st.turn;
  const nx = al.find((k) => k > cur) ?? al[0];
  if (nx <= cur) {
    st.round++;
    if (st.round > st.rounds) { finish(st); return; }
  }
  st.turn = nx;
  st.seats[nx].doubles = 0;
  st.stage = 'roll';
  st.again = false;
  st.until = now + TURN_MS;
  st.botAt = now + 900;
}
function finish(st: Mono): void {
  const al = alive(st);
  const top = Math.max(...al.map((k) => worth(st, k)));
  st.winners = al.filter((k) => worth(st, k) === top);
  st.phase = 'over';
  st.offer = null;
  log(st, 'mo.l.over', { p: st.winners.map((k) => st.seats[k].name).join(', ') });
}
function bankrupt(st: Mono, i: number, now: number): void {
  const p = st.seats[i];
  p.out = true;
  p.cash = 0;
  st.tiles.forEach((t) => { if (t.own === i) { t.own = -1; t.lv = 0; t.mort = false; } });
  log(st, 'mo.l.broke', { p: p.name });
  if (st.offer && (st.offer.from === i || st.offer.to === i)) st.offer = null;
  if (st.turn === i) nextTurn(st, now);
  else if (alive(st).length <= 1) finish(st);
}

function roll(st: Mono, i: number): void {
  const p = st.seats[i];
  const a = 1 + Math.floor(Math.random() * 6), b = 1 + Math.floor(Math.random() * 6);
  st.dice = [a, b];
  st.rollN++;
  const dbl = a === b;
  if (p.jail) {
    if (dbl) { p.jail = 0; st.again = false; log(st, 'mo.l.out', { p: p.name }); move(st, i, a + b); return; }
    p.jail++;
    if (p.jail > 3) {
      p.jail = 0;
      pay(st, i, BAIL, 'pot');
      st.again = false;
      move(st, i, a + b);
      return;
    }
    st.stage = 'end';
    return;
  }
  if (dbl && ++p.doubles >= 3) { goPuddle(st, i); st.stage = 'end'; return; }
  st.again = dbl;
  move(st, i, a + b);
}

function validOffer(st: Mono, o: Omit<Offer, 'n'>): boolean {
  const al = alive(st);
  if (o.from === o.to || !al.includes(o.from) || !al.includes(o.to)) return false;
  if (!o.give.length && !o.take.length) return false;
  if (o.give.some((k) => st.tiles[k]?.own !== o.from || !tradable(st, k))) return false;
  if (o.take.some((k) => st.tiles[k]?.own !== o.to || !tradable(st, k))) return false;
  if (o.cash > 0 && st.seats[o.from].cash < o.cash) return false;
  if (o.cash < 0 && st.seats[o.to].cash < -o.cash) return false;
  return true;
}

export function act(st: Mono, i: number, a: MAct, now: number): boolean {
  const me = st.seats[i];
  if (!me || me.out) return false;
  const myTurn = st.turn === i;
  const free = myTurn && (st.stage === 'roll' || st.stage === 'end' || st.stage === 'debt');
  let ok = true;
  switch (a.a) {
    case 'roll': if (!myTurn || st.stage !== 'roll') return false; roll(st, i); break;
    case 'buy': {
      const k = me.pos, pr = TILES[k].price ?? 0;
      if (!myTurn || st.stage !== 'buy' || me.cash < pr) return false;
      st.tiles[k].own = i;
      me.cash -= pr;
      log(st, 'mo.l.buy', { p: me.name, t: 'mo.t' + k, m: pr });
      after(st);
      break;
    }
    case 'pass': if (!myTurn || st.stage !== 'buy') return false; after(st); break;
    case 'end': if (!myTurn || st.stage !== 'end') return false; nextTurn(st, now); return true;
    case 'bail': if (!myTurn || st.stage !== 'roll' || !me.jail || me.cash < BAIL) return false; pay(st, i, BAIL, 'pot'); me.jail = 0; break;
    case 'boots': if (!myTurn || st.stage !== 'roll' || !me.jail || !me.boots) return false; me.boots--; me.jail = 0; break;
    case 'bankrupt': if (!myTurn || st.stage !== 'debt') return false; bankrupt(st, i, now); return true;
    case 'build': {
      const k = a.t, d = TILES[k], t = st.tiles[k];
      if (!free || st.stage === 'debt' || !d || d.k !== 'lot' || t.own !== i || t.lv >= MAX_LV || !fullGroup(st, d.g!, i)) return false;
      const lv = groupLv(st, d.g!);
      if (inGroup(d.g!).some((j) => st.tiles[j].mort) || t.lv > Math.min(...lv) || me.cash < GROUPS[d.g!].b) return false;
      me.cash -= GROUPS[d.g!].b;
      t.lv++;
      log(st, 'mo.l.build', { p: me.name, t: 'mo.t' + k });
      break;
    }
    case 'sell': {
      const k = a.t, d = TILES[k], t = st.tiles[k];
      if (!free || !d || t?.own !== i || !t.lv || t.lv < Math.max(...groupLv(st, d.g!))) return false;
      t.lv--;
      me.cash += GROUPS[d.g!].b / 2;
      break;
    }
    case 'mort': {
      const k = a.t, t = st.tiles[k];
      if (!free || !ownable(k) || t.own !== i || t.mort || !tradable(st, k)) return false;
      t.mort = true;
      me.cash += (TILES[k].price ?? 0) / 2;
      break;
    }
    case 'unmort': {
      const k = a.t, t = st.tiles[k];
      if (!free || st.stage === 'debt' || !ownable(k) || t.own !== i || !t.mort || me.cash < unmortCost(k)) return false;
      t.mort = false;
      me.cash -= unmortCost(k);
      break;
    }
    case 'offer': {
      if (!free || st.stage === 'debt' || st.offer) return false;
      const o = { from: i, to: a.to | 0, give: [...new Set(a.give)].slice(0, 12), take: [...new Set(a.take)].slice(0, 12), cash: Math.round(a.cash) || 0 };
      if (!validOffer(st, o)) return false;
      st.offer = { ...o, n: now };
      log(st, 'mo.l.offer', { p: me.name, o: st.seats[o.to].name });
      break;
    }
    case 'accept': {
      const o = st.offer;
      if (!o || o.to !== i) return false;
      st.offer = null;
      if (!validOffer(st, o)) return true;
      for (const k of o.give) st.tiles[k].own = o.to;
      for (const k of o.take) st.tiles[k].own = o.from;
      st.seats[o.from].cash -= o.cash;
      st.seats[o.to].cash += o.cash;
      log(st, 'mo.l.deal', { p: st.seats[o.from].name, o: me.name });
      break;
    }
    case 'decline': {
      const o = st.offer;
      if (!o || (o.to !== i && o.from !== i)) return false;
      st.offer = null;
      log(st, 'mo.l.nodeal', { p: me.name });
      break;
    }
    default: ok = false;
  }
  if (!ok) return false;
  // paid off the debt by selling: back to the turn
  if (st.stage === 'debt' && st.seats[st.turn].cash >= 0) after(st);
  if (myTurn) st.until = now + TURN_MS;
  return true;
}

// ---------- bots ----------
const groupGain = (st: Mono, k: number, who: number) => {
  const g = TILES[k].g;
  return g !== undefined && inGroup(g).every((j) => j === k || st.tiles[j].own === who);
};
function offerValue(st: Mono, o: Offer, side: number): number {
  const v = (ks: number[]) => ks.reduce((s, k) => s + (TILES[k].price ?? 0) * (st.tiles[k].mort ? 0.5 : 1) * (groupGain(st, k, side) ? 1.8 : 1), 0);
  return v(o.give) - v(o.take) * 1.15 + o.cash;
}
function botMove(st: Mono, i: number): MAct | null {
  const me = st.seats[i];
  if (st.stage === 'debt') {
    const ks = owns(st, i);
    const sell = ks.filter((k) => st.tiles[k].lv).sort((a, b) => st.tiles[b].lv - st.tiles[a].lv)[0];
    if (sell !== undefined) return { a: 'sell', t: sell };
    const m = ks.filter((k) => !st.tiles[k].mort && tradable(st, k)).sort((a, b) => (TILES[a].price ?? 0) - (TILES[b].price ?? 0))[0];
    if (m !== undefined) return { a: 'mort', t: m };
    return { a: 'bankrupt' };
  }
  if (st.stage === 'buy') {
    const pr = TILES[me.pos].price ?? 0;
    return me.cash >= pr && (me.cash - pr >= 140 || groupGain(st, me.pos, i)) ? { a: 'buy' } : { a: 'pass' };
  }
  if (st.stage === 'roll' && me.jail) {
    if (me.boots) return { a: 'boots' };
    if (me.cash > 450 && st.round < st.rounds * 0.6) return { a: 'bail' };
  }
  // manage on the turn: buy back, then build evenly
  for (const k of owns(st, i)) if (st.tiles[k].mort && me.cash - unmortCost(k) > 500) return { a: 'unmort', t: k };
  for (const g of groupsOf(st, i)) {
    const ks = inGroup(g).sort((a, b) => st.tiles[a].lv - st.tiles[b].lv);
    const k = ks[0];
    if (st.tiles[k].lv < MAX_LV && me.cash - GROUPS[g].b >= 260 && !ks.some((j) => st.tiles[j].mort)) return { a: 'build', t: k };
  }
  if (st.stage === 'roll') return { a: 'roll' };
  if (st.stage === 'end') return { a: 'end' };
  return null;
}

export function makeRules(online: boolean): PRules<Mono, MAct> {
  return {
    key: 'pg.mono',
    maxSeats: 6,
    lobby,
    canStart: (st) => st.seats.length >= 2,
    setup(st, a) {
      if (a.a === 'bot') {
        if (st.seats.length >= 6) return false;
        const used = new Set(st.seats.map((s) => s.name));
        const name = BOT_NAMES.map((k) => t(k)).find((n) => !used.has(n)) ?? t('pg.bot');
        st.seats.push(seat('bot:' + rid(), name, true));
        return true;
      }
      if (a.a === 'kick') { if (!st.seats[a.i]?.bot) return false; st.seats.splice(a.i, 1); return true; }
      if (a.a === 'rounds') { if (![15, 25, 40].includes(a.v)) return false; st.rounds = a.v; return true; }
      return false;
    },
    start(st, now) {
      fresh(st);
      st.seats = shuffle(st.seats.map((s) => seat(s.id, s.name, s.bot)));
      st.turn = 0; st.round = 1; st.stage = 'roll'; st.pot = 0; st.log = []; st.winners = [];
      st.until = now + TURN_MS; st.botAt = now + 1200;
      log(st, 'mo.l.go');
    },
    act,
    leave(st, i, now) {
      bankrupt(st, i, now);
    },
    tick(st, now) {
      if (st.phase !== 'play') return false;
      const o = st.offer;
      if (o) {
        const to = st.seats[o.to];
        if (to.bot && now > st.botAt) { act(st, o.to, offerValue(st, o, o.to) > 20 ? { a: 'accept' } : { a: 'decline' }, now); st.botAt = now + 700; return true; }
        if (online && now - o.n > OFFER_MS) { st.offer = null; return true; }
      }
      const s = st.seats[st.turn];
      if (s.bot) {
        if (now < st.botAt) return false;
        st.botAt = now + (st.stage === 'roll' ? 1100 : 750);
        const m = botMove(st, st.turn);
        if (m) act(st, st.turn, m, now);
        return true;
      }
      if (online && now > st.until) {
        // asleep at the table: the game plays a safe move
        const m: MAct = st.stage === 'roll' ? { a: 'roll' } : st.stage === 'buy' ? { a: 'pass' } : st.stage === 'end' ? { a: 'end' } : botMove(st, st.turn) ?? { a: 'bankrupt' };
        act(st, st.turn, m, now);
        st.until = now + 8000;
        return true;
      }
      return false;
    },
  };
}
