/**
 * «Карандашград» — a property board game on a looped crayon board (pure rules, run by the table master).
 * 28 squares: start, 16 lots in 6 colour districts, 2 paper transports, 4 «Каракули» cards, 2 taxes,
 * the Puddle (stuck for up to 3 turns), the Piggy bank (collects taxes) and «Splash!» (go to the Puddle).
 * Roll two dice, buy what you land on, charge rent, build on a whole district, trade.
 * Rules follow the popular online version of the genre (user's pick, 2026-12-22): a lot you refuse goes to
 * auction, up to 4 floors + a tower, one floor per district per turn, floors sell back at full price,
 * a mortgaged lot is lost to the bank after 15 of its owner's turns. Modes: normal, quick (third die: +1/+2/+3,
 * «bus» = pick which dice to walk, «pencil man» = then jump to the next free lot), and 2×2 teams
 * (teammates don't charge each other, the team wins together).
 * The match ends with the last player (team) standing, or with the richest when the round limit runs out (0 = none).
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
export const MAX_LV = 5;
export const START_CASH = 1500;
export const PASS_START = 200;
export const BAIL = 50;
export const ownable = (i: number) => TILES[i].k === 'lot' || TILES[i].k === 'tram';
export const inGroup = (g: number) => TILES.map((t, i) => (t.g === g && t.k === 'lot' ? i : -1)).filter((i) => i >= 0);
export const tileName = (i: number) => ('mo.t' + i) as Key;
export const base = (i: number) => Math.max(2, Math.round((TILES[i].price ?? 0) / 10));
export const LV_MUL = [1, 5, 15, 35, 45, 60];
export const MORT_TURNS = 15;
export const DRY_ROUND = 30;
/** Third die of the quick mode: numbers add to the walk, 4 = bus, 5 = pencil man. */
export const D3 = [1, 2, 3, 4, 5, 5];
export const TRAM_RENT = [0, 30, 75];

export interface MSeat extends PSeat {
  cash: number;
  pos: number;
  /** 0 = free, 1..3 = turns spent in the Puddle. */
  jail: number;
  /** «Dry boots» cards (leave the Puddle free). */
  boots: number;
  doubles: number;
  /** 2×2: 0 or 1 (−1 = no teams). */
  team: number;
}
/** `mort` = owner's turns left before the bank takes the lot (0 = not mortgaged). */
export interface MTile { own: number; lv: number; mort: number }
export interface Auction { t: number; price: number; lead: number; bidders: number[]; cur: number; until: number }
export interface Offer { from: number; to: number; give: number[]; take: number[]; cash: number; n: number }
export interface MLog { k: string; v?: Record<string, string | number> }
export interface Mono extends PState {
  seats: MSeat[];
  tiles: MTile[];
  turn: number;
  stage: 'roll' | 'buy' | 'end' | 'debt' | 'auction' | 'bus';
  /** After buy/pass/debt: roll again (doubles). */
  again: boolean;
  dice: [number, number];
  /** Quick mode third die (0 = none rolled). */
  d3: number;
  quick: boolean;
  teams: boolean;
  /** Pencil man is waiting for the current square to resolve. */
  man: boolean;
  /** Districts that got a floor this turn. */
  built: number[];
  auc: Auction | null;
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
  | { a: 'bid' } | { a: 'fold' } | { a: 'bus'; k: 0 | 1 | 2 }
  | { a: 'start' } | { a: 'kick'; i: number } | { a: 'bot' } | { a: 'rounds'; v: number } | { a: 'mode'; v: number } | { a: 'teams'; v: number };

export const CARDS = 16;
const BOT_NAMES: Key[] = ['mo.bot0', 'mo.bot1', 'mo.bot2', 'mo.bot3', 'mo.bot4'];
const TURN_MS = 40000;
const OFFER_MS = 25000;
const BID_MS = 12000;

const log = (st: Mono, k: string, v?: MLog['v']) => { st.log.push({ k, v }); if (st.log.length > 10) st.log.shift(); };
export const alive = (st: Mono) => st.seats.map((s, i) => (s.out ? -1 : i)).filter((i) => i >= 0);
export const owns = (st: Mono, i: number) => st.tiles.map((t, k) => (t.own === i ? k : -1)).filter((k) => k >= 0);
export const fullGroup = (st: Mono, g: number, i: number) => inGroup(g).every((k) => st.tiles[k].own === i);
const groupLv = (st: Mono, g: number) => inGroup(g).map((k) => st.tiles[k].lv);
export const groupsOf = (st: Mono, i: number) => GROUPS.map((_, g) => g).filter((g) => fullGroup(st, g, i));
/** Lot can change hands (no floors anywhere in its district). */
export const tradable = (st: Mono, k: number) => TILES[k].k === 'tram' || groupLv(st, TILES[k].g!).every((v) => v === 0);
/** Same team in 2×2 (a player is on their own team). */
export const mates = (st: Mono, a: number, b: number) => a === b || (st.teams && st.seats[a]?.team === st.seats[b]?.team && st.seats[a].team >= 0);
export const auctionStep = (k: number) => Math.max(10, Math.round((TILES[k].price ?? 100) / 100) * 10);
/** Without a round limit rents climb after round 30 (+25% a round), so somebody goes broke in the end. */
export const rentMul = (st: Mono) => (st.rounds || st.round <= DRY_ROUND ? 1 : 1 + (st.round - DRY_ROUND) * 0.25);
export function rent(st: Mono, k: number): number {
  return Math.round(rawRent(st, k) * rentMul(st));
}
function rawRent(st: Mono, k: number): number {
  const t = st.tiles[k], d = TILES[k];
  if (t.own < 0 || t.mort) return 0;
  if (d.k === 'tram') return TRAM_RENT[st.tiles.filter((x, j) => TILES[j].k === 'tram' && x.own === t.own && !x.mort).length] ?? 0;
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
  st.tiles = TILES.map(() => ({ own: -1, lv: 0, mort: 0 }));
  st.deck = shuffle([...Array(CARDS).keys()]);
}
export function lobby(id: string, name: string): Mono {
  const st: Mono = {
    rev: 0, now: 0, match: rid(), phase: 'lobby', host: id, seats: [], tiles: [], turn: 0, stage: 'roll', again: false,
    dice: [1, 1], d3: 0, quick: false, teams: false, man: false, built: [], auc: null, rollN: 0, pot: 0, round: 1, rounds: 25, deck: [], card: null, offer: null, log: [], winners: [], until: 0, botAt: 0,
  };
  st.seats.push(seat(id, name, false));
  fresh(st);
  return st;
}
const seat = (id: string, name: string, bot: boolean): MSeat => ({ id, name, bot, cash: START_CASH, pos: 0, jail: 0, boots: 0, doubles: 0, team: -1 });

/** The square is resolved: pencil man jumps on, else roll again (doubles) or end the turn. */
function after(st: Mono): void {
  if (st.man) {
    st.man = false;
    const i = st.turn, p = st.seats[i];
    // next free lot ahead, else the next lot of somebody else (pay them)
    let to = -1;
    for (let k = 1; k < N && to < 0; k++) { const j = (p.pos + k) % N; if (ownable(j) && st.tiles[j].own < 0) to = j; }
    for (let k = 1; k < N && to < 0; k++) { const j = (p.pos + k) % N; if (ownable(j) && !mates(st, st.tiles[j].own, i) && !st.tiles[j].mort) to = j; }
    if (to >= 0) { log(st, 'mo.l.man', { p: p.name }); moveTo(st, i, to); return; }
  }
  st.stage = st.again ? 'roll' : 'end';
}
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
  st.man = false;
  log(st, 'mo.l.puddle', { p: p.name });
}
function move(st: Mono, i: number, n: number): void {
  const p = st.seats[i];
  const to = (p.pos + n + N) % N;
  // a match without a round limit dries up after round 30 so it still ends: no salary on «Старт»
  if (n > 0 && to < p.pos && (st.rounds || st.round <= DRY_ROUND)) { p.cash += PASS_START; log(st, 'mo.l.start', { p: p.name }); }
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
      if (!mates(st, t.own, i) && !t.mort && !st.seats[t.own].out) {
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
  st.man = false; // the card decides where the turn goes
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
    case 9: pay(st, i, 25 * st.tiles.reduce((s, t) => s + (t.own === i ? t.lv : 0), 0), 'pot'); break; // floors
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
  if (al.length <= 1 || (st.teams && new Set(al.map((k) => st.seats[k].team)).size <= 1)) { finish(st); return; }
  const cur = st.turn;
  const nx = al.find((k) => k > cur) ?? al[0];
  if (nx <= cur) {
    st.round++;
    if (st.rounds && st.round > st.rounds) { finish(st); return; }
  }
  st.turn = nx;
  st.seats[nx].doubles = 0;
  st.stage = 'roll';
  st.again = false;
  st.man = false;
  st.d3 = 0;
  st.built = [];
  st.auc = null;
  // mortgages run out on the owner's turns
  st.tiles.forEach((t, k) => {
    if (t.own !== nx || !t.mort) return;
    if (--t.mort <= 0) { t.own = -1; t.mort = 0; t.lv = 0; log(st, 'mo.l.lost', { p: st.seats[nx].name, t: 'mo.t' + k }); }
  });
  st.until = now + TURN_MS;
  st.botAt = now + 900;
}
function finish(st: Mono): void {
  const al = alive(st);
  if (st.teams) {
    // the team with more money and property wins; every member of it (even a bankrupt one) wins
    const tw = [0, 1].map((tm) => al.filter((k) => st.seats[k].team === tm).reduce((s, k) => s + worth(st, k), 0));
    const best = tw[0] === tw[1] ? -1 : tw[0] > tw[1] ? 0 : 1;
    st.winners = st.seats.map((s, k) => (best < 0 ? (al.includes(k) ? k : -1) : s.team === best ? k : -1)).filter((k) => k >= 0);
  } else {
    const top = Math.max(...al.map((k) => worth(st, k)));
    st.winners = al.filter((k) => worth(st, k) === top);
  }
  st.phase = 'over';
  st.offer = null;
  log(st, 'mo.l.over', { p: st.winners.map((k) => st.seats[k].name).join(', ') });
}
function bankrupt(st: Mono, i: number, now: number): void {
  const p = st.seats[i];
  p.out = true;
  p.cash = 0;
  st.tiles.forEach((t) => { if (t.own === i) { t.own = -1; t.lv = 0; t.mort = 0; } });
  log(st, 'mo.l.broke', { p: p.name });
  if (st.offer && (st.offer.from === i || st.offer.to === i)) st.offer = null;
  if (st.auc) { st.auc.bidders = st.auc.bidders.filter((k) => k !== i); if (st.auc.lead === i) st.auc.lead = -1; }
  const over = alive(st).length <= 1 || (st.teams && new Set(alive(st).map((k) => st.seats[k].team)).size <= 1);
  if (over) finish(st);
  else if (st.turn === i) nextTurn(st, now);
}

function roll(st: Mono, i: number): void {
  const p = st.seats[i];
  const a = 1 + Math.floor(Math.random() * 6), b = 1 + Math.floor(Math.random() * 6);
  st.dice = [a, b];
  st.d3 = st.quick && !p.jail ? D3[Math.floor(Math.random() * 6)] : 0;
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
  if (st.d3 === 4) { st.stage = 'bus'; log(st, 'mo.l.bus', { p: p.name }); return; }
  st.man = st.d3 === 5;
  move(st, i, a + b + (st.d3 <= 3 ? st.d3 : 0));
}
/** Auction of a refused lot: everybody else bids in turn (bid = take the current price, it rises by a step). */
function openAuction(st: Mono, k: number, now: number): void {
  const i = st.turn;
  const bidders = alive(st).filter((j) => j !== i);
  const order = [...bidders.filter((j) => j > i), ...bidders.filter((j) => j < i)];
  if (!order.length) { after(st); return; }
  st.auc = { t: k, price: TILES[k].price ?? 0, lead: -1, bidders: order, cur: 0, until: now + BID_MS };
  st.stage = 'auction';
  log(st, 'mo.l.auction', { t: 'mo.t' + k });
}
function auctionNext(st: Mono, now: number): void {
  const a = st.auc!;
  const left = a.bidders.filter((j) => j !== a.lead);
  if (!a.bidders.length || (a.lead >= 0 && !left.length)) {
    if (a.lead >= 0) {
      st.tiles[a.t].own = a.lead;
      st.seats[a.lead].cash -= a.price - auctionStep(a.t);
      log(st, 'mo.l.won', { p: st.seats[a.lead].name, t: 'mo.t' + a.t, m: a.price - auctionStep(a.t) });
    } else log(st, 'mo.l.unsold', { t: 'mo.t' + a.t });
    st.auc = null;
    after(st);
    return;
  }
  // next bidder who isn't leading
  for (let n = 0; n < a.bidders.length; n++) {
    a.cur = (a.cur + 1) % a.bidders.length;
    if (a.bidders[a.cur] !== a.lead) break;
  }
  a.until = now + BID_MS;
}
/** Seat whose bid it is. */
export const bidder = (st: Mono) => (st.auc ? st.auc.bidders[st.auc.cur] ?? -1 : -1);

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
    case 'pass': if (!myTurn || st.stage !== 'buy') return false; openAuction(st, me.pos, now); break;
    case 'bus': {
      if (!myTurn || st.stage !== 'bus' || ![0, 1, 2].includes(a.k)) return false;
      const [d1, d2] = st.dice;
      move(st, i, a.k === 0 ? d1 : a.k === 1 ? d2 : d1 + d2);
      break;
    }
    case 'bid': case 'fold': {
      const au = st.auc;
      if (st.stage !== 'auction' || !au || bidder(st) !== i) return false;
      if (a.a === 'bid') {
        if (me.cash < au.price) return false;
        au.lead = i;
        au.price += auctionStep(au.t);
      } else au.bidders = au.bidders.filter((k) => k !== i);
      if (au.cur >= au.bidders.length) au.cur = 0;
      if (a.a === 'fold') au.cur = (au.cur - 1 + au.bidders.length) % Math.max(1, au.bidders.length);
      auctionNext(st, now);
      st.until = now + TURN_MS;
      return true;
    }
    case 'end': if (!myTurn || st.stage !== 'end') return false; nextTurn(st, now); return true;
    case 'bail': if (!myTurn || st.stage !== 'roll' || !me.jail || me.cash < BAIL) return false; pay(st, i, BAIL, 'pot'); me.jail = 0; break;
    case 'boots': if (!myTurn || st.stage !== 'roll' || !me.jail || !me.boots) return false; me.boots--; me.jail = 0; break;
    case 'bankrupt': if (!myTurn || st.stage !== 'debt') return false; bankrupt(st, i, now); return true;
    case 'build': {
      const k = a.t, d = TILES[k], t = st.tiles[k];
      if (!free || st.stage === 'debt' || !d || d.k !== 'lot' || t.own !== i || t.lv >= MAX_LV || !fullGroup(st, d.g!, i)) return false;
      const lv = groupLv(st, d.g!);
      if (inGroup(d.g!).some((j) => st.tiles[j].mort) || t.lv > Math.min(...lv) || me.cash < GROUPS[d.g!].b || st.built.includes(d.g!)) return false;
      me.cash -= GROUPS[d.g!].b;
      t.lv++;
      st.built.push(d.g!);
      log(st, 'mo.l.build', { p: me.name, t: 'mo.t' + k });
      break;
    }
    case 'sell': {
      const k = a.t, d = TILES[k], t = st.tiles[k];
      if (!free || !d || t?.own !== i || !t.lv || t.lv < Math.max(...groupLv(st, d.g!))) return false;
      t.lv--;
      me.cash += GROUPS[d.g!].b; // floors sell back at full price
      st.built = st.built.filter((g) => g !== d.g);
      break;
    }
    case 'mort': {
      const k = a.t, t = st.tiles[k];
      if (!free || !ownable(k) || t.own !== i || t.mort || !tradable(st, k)) return false;
      t.mort = MORT_TURNS;
      me.cash += (TILES[k].price ?? 0) / 2;
      break;
    }
    case 'unmort': {
      const k = a.t, t = st.tiles[k];
      if (!free || st.stage === 'debt' || !ownable(k) || t.own !== i || !t.mort || me.cash < unmortCost(k)) return false;
      t.mort = 0;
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
/** What a bot would pay at most for a lot at auction. */
function bidCap(st: Mono, i: number, k: number): number {
  const pr = TILES[k].price ?? 0, me = st.seats[i];
  const want = pr * (groupGain(st, k, i) ? 1.7 : 1.05);
  return Math.min(want, me.cash - 120);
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
  if (st.stage === 'bus') {
    const [d1, d2] = st.dice;
    const score = (n: number) => {
      const k = (me.pos + n) % N, t = st.tiles[k];
      if (!ownable(k)) return TILES[k].k === 'splash' || TILES[k].k === 'tax' ? -150 : 0;
      if (t.own < 0) return me.cash >= (TILES[k].price ?? 0) ? 120 + (groupGain(st, k, i) ? 200 : 0) : 0;
      return mates(st, t.own, i) ? 10 : -rent(st, k);
    };
    const opts = [d1, d2, d1 + d2].map((n, k) => ({ k: k as 0 | 1 | 2, v: score(n) })).sort((x, y) => y.v - x.v);
    return { a: 'bus', k: opts[0].k };
  }
  if (st.stage === 'buy') {
    const pr = TILES[me.pos].price ?? 0;
    return me.cash >= pr && (me.cash - pr >= 140 || groupGain(st, me.pos, i)) ? { a: 'buy' } : { a: 'pass' };
  }
  if (st.stage === 'roll' && me.jail) {
    if (me.boots) return { a: 'boots' };
    if (me.cash > 450 && (!st.rounds || st.round < st.rounds * 0.6)) return { a: 'bail' };
  }
  // manage on the turn: buy back, then build evenly
  for (const k of owns(st, i)) if (st.tiles[k].mort && me.cash - unmortCost(k) > 500) return { a: 'unmort', t: k };
  for (const g of groupsOf(st, i)) {
    const ks = inGroup(g).sort((a, b) => st.tiles[a].lv - st.tiles[b].lv);
    const k = ks[0];
    if (st.tiles[k].lv < MAX_LV && me.cash - GROUPS[g].b >= 260 && !ks.some((j) => st.tiles[j].mort) && !st.built.includes(g)) return { a: 'build', t: k };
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
    canStart: (st) => (st.teams ? st.seats.length === 4 : st.seats.length >= 2),
    setup(st, a) {
      if (a.a === 'bot') {
        if (st.seats.length >= 6) return false;
        const used = new Set(st.seats.map((s) => s.name));
        const name = BOT_NAMES.map((k) => t(k)).find((n) => !used.has(n)) ?? t('pg.bot');
        st.seats.push(seat('bot:' + rid(), name, true));
        return true;
      }
      if (a.a === 'kick') { if (!st.seats[a.i]?.bot) return false; st.seats.splice(a.i, 1); return true; }
      if (a.a === 'rounds') { if (![15, 25, 40, 0].includes(a.v)) return false; st.rounds = a.v; return true; }
      if (a.a === 'mode') { st.quick = a.v === 1; return true; }
      if (a.a === 'teams') { st.teams = a.v === 1; return true; }
      return false;
    },
    start(st, now) {
      fresh(st);
      st.seats = shuffle(st.seats.map((s) => seat(s.id, s.name, s.bot)));
      // 2×2: teammates sit across the table (turns alternate between the teams)
      if (st.teams) st.seats.forEach((s, k) => (s.team = k % 2));
      st.turn = 0; st.round = 1; st.stage = 'roll'; st.pot = 0; st.log = []; st.winners = [];
      st.auc = null; st.built = []; st.man = false; st.d3 = 0;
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
      if (st.stage === 'auction' && st.auc) {
        const b = bidder(st), bs = st.seats[b];
        if (bs?.bot) {
          if (now < st.botAt) return false;
          st.botAt = now + 650;
          act(st, b, st.auc.price <= bidCap(st, b, st.auc.t) ? { a: 'bid' } : { a: 'fold' }, now);
          return true;
        }
        if (online && now > st.auc.until) { act(st, b, { a: 'fold' }, now); return true; }
        return false;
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
        const m: MAct = st.stage === 'roll' ? { a: 'roll' } : st.stage === 'buy' ? { a: 'pass' } : st.stage === 'bus' ? { a: 'bus', k: 2 } : st.stage === 'end' ? { a: 'end' } : botMove(st, st.turn) ?? { a: 'bankrupt' };
        act(st, st.turn, m, now);
        st.until = now + 8000;
        return true;
      }
      return false;
    },
  };
}
