/**
 * «Карандашград» mini-game shell: crayon board on the left, players / square info / actions on the right.
 * E or Space = the main action (roll, buy, end turn). Click a square to see it and manage your lot.
 * `boardGame(ctx, world)` is the factory the drawn world places on a table.
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import { gameData } from '@/game/games';
import type { EvStart } from '@/game/events';
import type { Minigame, WorldContext } from '@/game/types';
import { PartyTable } from '../table';
import { holdInput, btn, chips, el, PCOL, Shell } from '../shell';
import { CENTRE, DECK, draw, S, tileAt, tileXY, type Fx, type View } from './board';
import {
  alive, auctionStep, BAIL, base, bidder, fullGroup, GROUPS, groupsOf, LV_MUL, makeRules, MAX_LV, N, owns, ownable, PUDDLE, rent, TILES, tileName,
  tradable, TRAM_RENT, unmortCost, worth, type MAct, type Mono, MORT_TURNS, rentMul,
} from './rules';

const lk = (k: string, v?: Record<string, string | number>) => {
  const vv = { ...(v ?? {}) };
  if (typeof vv.t === 'string') vv.t = t(vv.t as Key);
  return t(k as Key, vv);
};

export function boardGame(ctx: WorldContext, world: string, e?: EvStart): Minigame {
  const mp = !!e && e.players.length > 1, O = e ? gameData(e).o : {};
  // started from the common game menu (also alone): its settings, and enough bots to play (4 seats for 2×2)
  const bots = e ? Math.min(6 - e.players.length, Math.max(+O.bots || 0, (+O.teams ? 4 : 2) - e.players.length)) : 0;
  const table = new PartyTable<Mono, MAct>(ctx, world, makeRules(ctx.net.online), e, (e ? [{ a: 'rounds', v: +(O.rounds ?? 25) }, { a: 'mode', v: +O.mode || 0 }, { a: 'teams', v: +O.teams || 0 }, ...Array.from({ length: bots }, () => ({ a: 'bot' }))] : []) as MAct[]);
  let shell: Shell | null = null;
  let off: (() => void) | null = null;
  let mode: 'lobby' | 'game' = 'lobby';
  // game view
  const cv = el('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const cardPop = el('div', 'mn-card');
  const plist = el('div', 'mn-pl');
  const info = el('div', 'pg-card mn-tile');
  const actBox = el('div', 'pg-card mn-act');
  const logBox = el('div', 'mn-log');
  const cdEl = el('small', 'pg-wait');
  const view: View = { fx: [], clock: 0, pos: [], sel: -1, roll: 1, me: -1 };
  let prev: Mono | null = null;
  let timers: number[] = [];
  const later = (sec: number, f: () => void) => { timers.push(window.setTimeout(f, sec * 1000)); };
  const fx = (f: Omit<Fx, 'at'> & { at?: number }) => view.fx.push({ ...f, at: view.clock + (f.at ?? 0) });
  let stepT = 0, cdT = 0;
  let lastRoll = -1, lastCard = -1, lastPhase = '', rewarded = '';
  let trade: { to: number; give: Set<number>; take: Set<number>; pay: number; get: number } | null = null;
  let maxGroups = 0;

  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect();
    const k = tileAt(((e.clientX - r.left) / r.width) * S, ((e.clientY - r.top) / r.height) * S);
    view.sel = k === view.sel ? -1 : k;
    renderSide();
    paint();
  });

  const st = () => table.state;
  const me = () => table.mySeat();
  const send = (a: MAct) => table.send(a);

  const paint = () => { const s = st(); if (s && s.phase !== 'lobby') draw(g, s, view); };

  function primary(): void {
    const s = st(), i = me();
    if (!s || s.phase !== 'play') return;
    if (s.stage === 'auction') { if (bidder(s) === i && s.auc && s.seats[i].cash >= s.auc.price) send({ a: 'bid' }); return; }
    if (s.turn !== i) return;
    if (s.stage === 'bus') send({ a: 'bus', k: 2 });
    else if (s.stage === 'roll') send({ a: 'roll' });
    else if (s.stage === 'buy') send(s.seats[i].cash >= (TILES[s.seats[i].pos].price ?? 0) ? { a: 'buy' } : { a: 'pass' });
    else if (s.stage === 'end') send({ a: 'end' });
  }

  function renderPlayers(s: Mono): void {
    plist.replaceChildren();
    s.seats.forEach((p, i) => {
      const r = el('div', 'mn-p' + (s.phase === 'play' && s.turn === i ? ' turn' : '') + (p.out ? ' out' : ''));
      r.style.setProperty('--pc', PCOL[i % PCOL.length]);
      r.append(el('i', 'dot'), el('span', 'nm', p.name + (i === me() ? ' · ' + t('pg.you') : '')), el('b', '', '◈ ' + p.cash));
      const n = owns(s, i).length;
      const extra = [t('mo.lots', { n }), t('mo.worth', { m: worth(s, i) })];
      if (s.teams && p.team >= 0) extra.unshift(t(p.team ? 'mo.teamB' : 'mo.teamA'));
      if (p.jail) extra.push(t('mo.inPuddle'));
      if (p.boots) extra.push(t('mo.boots', { n: p.boots }));
      r.append(el('small', '', extra.join(' · ')));
      plist.append(r);
    });
  }

  function tileCard(s: Mono, k: number): void {
    info.replaceChildren();
    const d = TILES[k], tl = s.tiles[k], i = me();
    if (d.k === 'lot') { const b = el('div', 'band'); b.style.background = GROUPS[d.g!].c; info.append(b); }
    info.append(el('b', '', t(tileName(k))));
    if (!ownable(k)) { info.append(el('span', '', t(('mo.d.' + d.k) as Key, { m: d.tax ?? 0, p: s.pot }))); return; }
    info.append(el('span', '', tl.own < 0 ? t('mo.free', { m: d.price! }) : t('mo.ownedBy', { p: s.seats[tl.own].name }) + (tl.mort ? ' · ' + t('mo.mortLeft', { n: tl.mort }) : '')));
    const tb = el('table');
    const row = (a: string, b: string | number, on: boolean) => { const r = el('tr'); r.append(el('td', on ? 'on' : '', a), el('td', on ? 'on' : '', String(b))); tb.append(r); };
    if (d.k === 'tram') {
      row(t('mo.r.tram1'), TRAM_RENT[1], tl.own >= 0 && rent(s, k) === TRAM_RENT[1]);
      row(t('mo.r.tram2'), TRAM_RENT[2], tl.own >= 0 && rent(s, k) === TRAM_RENT[2]);
    } else {
      const full = tl.own >= 0 && fullGroup(s, d.g!, tl.own);
      row(t('mo.r.base'), base(k), tl.own >= 0 && !full && !tl.lv);
      row(t('mo.r.full'), base(k) * 2, full && !tl.lv);
      for (let l = 1; l <= MAX_LV; l++) row(l === MAX_LV ? t('mo.r.tower') : t('mo.r.lv', { n: l }), base(k) * LV_MUL[l], tl.lv === l);
      row(t('mo.r.floor'), GROUPS[d.g!].b, false);
    }
    info.append(tb);
    // my lot: manage it on my turn
    if (tl.own !== i || s.phase !== 'play' || s.turn !== i || !['roll', 'end', 'debt'].includes(s.stage)) return;
    const bt = el('div', 'btns');
    if (d.k === 'lot' && fullGroup(s, d.g!, i) && tl.lv < MAX_LV && !tl.mort && s.stage !== 'debt') {
      const b = btn(t(tl.lv === MAX_LV - 1 ? 'mo.buildTower' : 'mo.build', { m: GROUPS[d.g!].b }), () => send({ a: 'build', t: k }), 'b21 pri');
      if (s.built.includes(d.g!)) { b.disabled = true; b.title = t('mo.builtToday'); }
      bt.append(b);
    }
    if (tl.lv) bt.append(btn(t('mo.sell', { m: GROUPS[d.g!].b }), () => send({ a: 'sell', t: k })));
    if (!tl.mort && tradable(s, k)) bt.append(btn(t('mo.mort', { m: d.price! / 2, n: MORT_TURNS }), () => send({ a: 'mort', t: k })));
    if (tl.mort && s.stage !== 'debt') bt.append(btn(t('mo.unmort', { m: unmortCost(k) }), () => send({ a: 'unmort', t: k })));
    info.append(bt);
  }

  function offerCard(s: Mono): boolean {
    const o = s.offer, i = me();
    if (!o || (o.to !== i && o.from !== i)) return false;
    info.replaceChildren();
    info.classList.add('mn-offer');
    const names = (ks: number[]) => ks.map((k) => t(tileName(k))).join(', ') || '—';
    info.append(el('b', '', o.to === i ? t('mo.offerFrom', { p: s.seats[o.from].name }) : t('mo.offerTo', { p: s.seats[o.to].name })));
    info.append(el('span', '', t('mo.offerGive', { l: names(o.give) }) + (o.cash > 0 ? ` + ◈ ${o.cash}` : '')));
    info.append(el('span', '', t('mo.offerTake', { l: names(o.take) }) + (o.cash < 0 ? ` + ◈ ${-o.cash}` : '')));
    const bt = el('div', 'btns');
    if (o.to === i) bt.append(btn(t('mo.accept'), () => send({ a: 'accept' }), 'b21 pri'), btn(t('mo.decline'), () => send({ a: 'decline' })));
    else bt.append(el('span', 'pg-wait', t('mo.waitAnswer')), btn(t('mo.cancel'), () => send({ a: 'decline' })));
    info.append(bt);
    return true;
  }

  function tradeCard(s: Mono): void {
    const i = me();
    if (!trade) return;
    const tr = trade;
    info.replaceChildren();
    const box = el('div', 'mn-trade');
    box.append(el('b', '', t('mo.trade')));
    const sel = el('select');
    alive(s).filter((k) => k !== i).forEach((k) => { const o = el('option', '', s.seats[k].name); o.value = String(k); if (k === tr.to) o.selected = true; sel.append(o); });
    sel.addEventListener('change', () => { tr.to = Number(sel.value); tr.take.clear(); renderSide(); });
    box.append(sel);
    const cols = el('div', 'cols');
    const col = (title: string, who: number, set: Set<number>) => {
      const c = el('div', 'col');
      c.append(el('small', '', title));
      for (const k of owns(s, who).filter((k) => tradable(s, k))) {
        const lb = el('label');
        lb.style.setProperty('--gc', TILES[k].k === 'lot' ? GROUPS[TILES[k].g!].c : '#888');
        const cb = el('input');
        cb.type = 'checkbox';
        cb.checked = set.has(k);
        cb.addEventListener('change', () => (cb.checked ? set.add(k) : set.delete(k)));
        lb.append(cb, document.createTextNode(t(tileName(k)) + (s.tiles[k].mort ? ' *' : '')));
        c.append(lb);
      }
      return c;
    };
    cols.append(col(t('mo.iGive'), i, tr.give), col(t('mo.iWant'), tr.to, tr.take));
    box.append(cols);
    const money = (label: string, v: number, set: (n: number) => void) => {
      const r = el('label');
      const n = el('input');
      n.type = 'number'; n.min = '0'; n.step = '10'; n.value = String(v);
      n.addEventListener('input', () => set(Math.max(0, Math.round(Number(n.value) || 0))));
      n.addEventListener('keydown', (e) => e.stopPropagation());
      r.append(document.createTextNode(label + ' ◈'), n);
      return r;
    };
    box.append(money(t('mo.iPay'), tr.pay, (n) => (tr.pay = n)), money(t('mo.iGet'), tr.get, (n) => (tr.get = n)));
    const bt = el('div', 'btns');
    bt.append(btn(t('mo.propose'), () => {
      send({ a: 'offer', to: tr.to, give: [...tr.give], take: [...tr.take], cash: tr.pay - tr.get });
      trade = null;
      renderSide();
    }, 'b21 pri'), btn(t('mo.cancel'), () => { trade = null; renderSide(); }));
    box.append(bt);
    info.append(box);
  }

  function actions(s: Mono): void {
    actBox.replaceChildren();
    const i = me(), p = s.seats[i];
    const mine = s.phase === 'play' && s.turn === i;
    let line = '';
    if (s.phase === 'over') line = s.winners.includes(i) ? t('t21.win') : t('mo.winner', { p: s.winners.map((k) => s.seats[k].name).join(', ') });
    else if (s.stage === 'auction' && s.auc) {
      const au = s.auc, b = bidder(s);
      line = t('mo.auc', { t: t(tileName(au.t)) }) + ' · ' + (au.lead >= 0 ? t('mo.aucLead', { p: s.seats[au.lead].name, m: au.price - auctionStep(au.t) }) : t('mo.aucNone'));
      actBox.append(el('div', 'line' + (b === i ? ' mine' : ''), line));
      actBox.append(el('small', 'pg-wait', b === i ? t('mo.aucYou', { m: au.price }) : t('mo.aucWait', { p: s.seats[b]?.name ?? '' })));
      if (ctx.net.online && !s.seats[b]?.bot) { cdEl.textContent = t('mo.timer', { s: table.left(au.until) }); actBox.append(cdEl); }
      if (b === i && p) {
        const bb = el('div', 'btns');
        const bid = btn(t('mo.bid', { m: au.price }), () => send({ a: 'bid' }), 'b21 pri', 'E');
        bid.disabled = p.cash < au.price;
        bb.append(bid, btn(t('mo.fold'), () => send({ a: 'fold' })));
        actBox.append(bb);
      }
      return;
    }
    else if (!p) line = t('t21.spectate');
    else if (!mine) line = t('t21.turnOf', { p: s.seats[s.turn]?.name ?? '' });
    else if (s.stage === 'roll') line = p.jail ? t('mo.stuck', { n: 4 - p.jail }) : s.again ? t('mo.again') : t('mo.yourRoll');
    else if (s.stage === 'buy') line = t('mo.canBuy', { t: t(tileName(p.pos)), m: TILES[p.pos].price! });
    else if (s.stage === 'debt') line = t('mo.debt', { m: -p.cash });
    else if (s.stage === 'bus') line = t('mo.busLine');
    else line = t('mo.yourEnd');
    actBox.append(el('div', 'line' + (mine ? ' mine' : ''), line));
    if (ctx.net.online && s.phase === 'play' && !s.seats[s.turn]?.bot) { cdEl.textContent = t('mo.timer', { s: table.left(s.until) }); actBox.append(cdEl); }
    if (!mine || !p) return;
    const b = el('div', 'btns');
    if (s.stage === 'roll') {
      b.append(btn(t('mo.roll'), () => send({ a: 'roll' }), 'b21 pri', 'E'));
      if (p.jail && p.cash >= BAIL) b.append(btn(t('mo.bail', { m: BAIL }), () => send({ a: 'bail' })));
      if (p.jail && p.boots) b.append(btn(t('mo.useBoots'), () => send({ a: 'boots' })));
    } else if (s.stage === 'buy') {
      const pr = TILES[p.pos].price!;
      const bb = btn(t('mo.buy', { m: pr }), () => send({ a: 'buy' }), 'b21 pri', 'E');
      bb.disabled = p.cash < pr;
      b.append(bb, btn(t('mo.pass'), () => send({ a: 'pass' })));
    } else if (s.stage === 'end') b.append(btn(t('mo.end'), () => send({ a: 'end' }), 'b21 pri', 'E'));
    else if (s.stage === 'debt') b.append(btn(t('mo.bankrupt'), () => send({ a: 'bankrupt' })));
    else if (s.stage === 'bus') {
      const [d1, d2] = s.dice;
      b.append(btn(t('mo.go', { n: d1 }), () => send({ a: 'bus', k: 0 })), btn(t('mo.go', { n: d2 }), () => send({ a: 'bus', k: 1 })), btn(t('mo.go', { n: d1 + d2 }), () => send({ a: 'bus', k: 2 }), 'b21 pri', 'E'));
    }
    if ((s.stage === 'roll' || s.stage === 'end') && !s.offer && alive(s).length > 1) {
      b.append(btn(t('mo.trade'), () => { trade = { to: alive(s).find((k) => k !== i)!, give: new Set(), take: new Set(), pay: 0, get: 0 }; renderSide(); }));
    }
    actBox.append(b);
    if (s.stage === 'debt') actBox.append(el('small', 'pg-note', t('mo.debtHint')));
    else if (groupsOf(s, i).length && s.stage !== 'buy') actBox.append(el('small', 'pg-wait', t('mo.buildHint')));
  }

  function renderSide(): void {
    const s = st();
    if (!s || s.phase === 'lobby') return;
    renderPlayers(s);
    info.classList.remove('mn-offer');
    if (!offerCard(s)) {
      if (trade && s.phase === 'play' && s.turn === me()) tradeCard(s);
      else { trade = null; tileCard(s, view.sel >= 0 ? view.sel : me() >= 0 ? s.seats[me()].pos : 0); }
    }
    actions(s);
    logBox.replaceChildren(...s.log.slice().reverse().map((l) => el('div', '', lk(l.k, l.v))));
  }

  function buildGame(): void {
    if (!shell) return;
    const wrap = el('div', 'mn');
    const bd = el('div', 'mn-board');
    bd.append(cv, cardPop);
    const side = el('div', 'mn-side');
    side.append(plist, info, actBox, logBox);
    wrap.append(bd, side);
    shell.body.replaceChildren(wrap);
    mode = 'game';
  }

  let cardWait = 0;
  /**
   * Turns a state change into effects: coins flow from payer to payee (or to the bank / piggy bank),
   * a stamp lands on a bought lot, floors pop up, the Puddle splashes. They start once the token has walked.
   */
  function visualize(s: Mono): number {
    const p0 = prev;
    prev = JSON.parse(JSON.stringify(s)) as Mono;
    cardWait = 0;
    if (!p0 || p0.match !== s.match || p0.phase === 'lobby' || s.phase === 'lobby' || p0.seats.length !== s.seats.length) return 0;
    // how long the tokens still walk
    let steps = 0;
    s.seats.forEach((q, i) => { const cur = view.pos[i] ?? q.pos, f = (q.pos - cur + N) % N; if (f <= 20) steps = Math.max(steps, f); });
    const d0 = (s.rollN !== p0.rollN ? 0.6 : 0) + steps * 0.14 + 0.1;
    cardWait = d0;
    const at = (i: number) => tileXY(s.seats[i].pos);
    // money
    const delta = s.seats.map((q, i) => q.cash - p0.seats[i].cash);
    const gain = delta.map((d, i) => (d > 0 ? i : -1)).filter((i) => i >= 0);
    const loss = delta.map((d, i) => (d < 0 ? i : -1)).filter((i) => i >= 0);
    const paired = new Set<number>();
    let coins = false;
    if (loss.length === 1 && gain.length > 1) {
      // one pays everybody (a card): a coin stream to each
      const i = loss[0];
      for (const j of gain) { fx({ k: 'coin', at: d0, dur: 1.1, a: at(i), b: at(j), n: 3, s: '+' + delta[j], c: '#2e9e52' }); paired.add(j); }
      fx({ k: 'float', at: d0, dur: 1.4, a: at(i), s: '−' + -delta[i], c: '#c23d8e' });
      loss.length = 0;
      gain.length = 0;
      coins = true;
    }
    for (const i of loss) {
      const m = -delta[i];
      const j = gain.find((k) => !paired.has(k) && delta[k] === m) ?? (gain.length === 1 && loss.length > 1 ? gain[0] : -1);
      const to = j >= 0 ? at(j) : CENTRE;
      if (j >= 0 && gain.length === 1 && loss.length === 1) paired.add(j);
      if (j >= 0 && delta[j] === m) paired.add(j);
      fx({ k: 'coin', at: d0, dur: 1.1, a: at(i), b: to, n: Math.min(8, 3 + Math.floor(m / 60)), s: '−' + m, c: '#c23d8e' });
      coins = true;
    }
    for (const j of gain) {
      if (paired.has(j) || (loss.length > 1 && gain.length === 1)) { fx({ k: 'float', at: d0 + 0.9, dur: 1.4, a: at(j), s: '+' + delta[j], c: '#2e9e52' }); continue; }
      fx({ k: 'coin', at: d0, dur: 1.1, a: CENTRE, b: at(j), n: Math.min(8, 3 + Math.floor(delta[j] / 60)), s: '+' + delta[j], c: '#2e9e52' });
      coins = true;
    }
    if (coins) later(d0 + 0.4, () => ctx.sfx('coin'));
    // lots
    s.tiles.forEach((tl, k) => {
      const o = p0.tiles[k];
      const xy = tileXY(k);
      if (tl.own !== o.own) {
        if (tl.own >= 0 && o.own < 0) fx({ k: 'stamp', at: d0 + 0.2, dur: 1.3, a: xy, c: PCOL[tl.own % PCOL.length], s: (s.seats[tl.own].name[0] ?? '?').toUpperCase() });
        else if (tl.own >= 0) fx({ k: 'flash', at: 0.1, dur: 0.9, a: xy, c: PCOL[tl.own % PCOL.length] });
        else fx({ k: 'flash', at: 0.1, dur: 1.1, a: xy, c: '#6a5a7a' });
      }
      if (tl.lv > o.lv) { fx({ k: 'pop', at: 0, dur: 0.8, a: xy, s: tl.lv >= MAX_LV ? t('mo.r.tower') : '+1', c: '#ffb020' }); later(0, () => ctx.sfx('pop')); }
      else if (tl.lv < o.lv) fx({ k: 'flash', at: 0, dur: 0.7, a: xy, c: '#c23d8e' });
      if (!!tl.mort !== !!o.mort && tl.own === o.own) fx({ k: 'flash', at: 0, dur: 0.8, a: xy, c: tl.mort ? '#6a5a7a' : '#2e9e52' });
    });
    // into the Puddle
    s.seats.forEach((q, i) => {
      if (q.jail && !p0.seats[i].jail) { fx({ k: 'splash', at: d0, dur: 1.2, a: tileXY(PUDDLE) }); later(d0, () => ctx.sfx('water')); }
      if (q.out && !p0.seats[i].out) fx({ k: 'flash', at: 0, dur: 1.2, a: tileXY(q.pos), c: '#222' });
    });
    return d0;
  }

  function react(s: Mono): void {
    view.me = me();
    if (view.pos.length !== s.seats.length) view.pos = s.seats.map((p) => p.pos);
    if (s.rollN !== lastRoll) { if (lastRoll >= 0) { view.roll = 0; ctx.sfx('chips'); } lastRoll = s.rollN; }
    const wait = visualize(s);
    if (s.card && s.card.n !== lastCard) {
      if (lastCard >= 0 || s.card.n === 1) {
        const c = s.card;
        // the token walks onto «Каракули» first, then the card comes off the deck, turns over, and flies to the player
        later(Math.max(0, cardWait), () => {
          cardPop.replaceChildren(el('small', '', t('mo.t2') + ' · ' + (s.seats[c.who]?.name ?? '')), document.createTextNode(t(('mo.c' + c.id) as Key)));
          cardPop.classList.remove('show');
          void cardPop.offsetWidth;
          cardPop.classList.add('show');
          const n = c.n;
          later(2.8, () => { if (lastCard === n) cardPop.classList.remove('show'); });
          ctx.sfx('card');
          fx({ k: 'card', dur: 0.6, a: DECK, b: tileXY(s.seats[c.who]?.pos ?? 0), at: 2.8 });
        });
      }
      lastCard = s.card.n;
    }
    void wait;
    if (s.phase === 'play') {
      const i = me();
      if (i >= 0) maxGroups = Math.max(maxGroups, groupsOf(s, i).length);
    }
    if (s.phase === 'over' && lastPhase === 'play') {
      const i = me();
      const won = i >= 0 && s.winners.includes(i);
      shell?.show(won ? t('t21.resWin') : t('t21.over'), s.winners.map((k) => s.seats[k].name).join(', '), won ? 'ok' : 'bad');
      if (won && rewarded !== s.match && s.seats.length > 1) {
        rewarded = s.match;
        Save.set('rec.mono.wins', Save.get('rec.mono.wins', 0) + 1);
        ctx.flag('ach.mono', true);
        ctx.sfx('win');
      }
      if (maxGroups >= 3) ctx.flag('ach.mono3', true);
    }
    lastPhase = s.phase;
  }

  function render(): void {
    const s = st();
    if (!shell) return;
    shell.ended(s?.phase === 'over', () => (mp ? ctx.events.again() : table.join()), () => ctx.stopMinigame());
    if (!s || s.phase === 'lobby') {
      mode = 'lobby';
      maxGroups = 0;
      shell.status(t('pg.mono.sub'));
      shell.lobby(table.gathered ? null : s, table, {
        canStart: (x) => (x.teams ? x.seats.length === 4 : x.seats.length >= 2),
        bot: () => table.setup({ a: 'bot' }),
        note: (x) => (x.teams && x.seats.length !== 4 ? t('mo.needFour') : x.seats.length < 2 ? t('mo.needTwo') : ''),
        options: (x, host) => {
          const box = el('div');
          box.append(
            chips(t('mo.mode'), [0, 1], x.quick ? 1 : 0, (v) => t(v ? 'mo.m.quick' : 'mo.m.normal'), host ? (v) => table.setup({ a: 'mode', v }) : null),
            chips(t('mo.teams'), [0, 1], x.teams ? 1 : 0, (v) => t(v ? 'mo.tm.on' : 'mo.tm.off'), host ? (v) => table.setup({ a: 'teams', v }) : null),
            chips(t('mo.rounds'), [15, 25, 40, 0], x.rounds, (v) => (v ? t('mo.roundsN', { n: v }) : t('mo.noLimit')), host ? (v) => table.setup({ a: 'rounds', v }) : null),
          );
          return box;
        },
      });
      if (s) lastPhase = s.phase;
      return;
    }
    if (mode !== 'game') buildGame();
    const mul = rentMul(s);
    shell.status((s.rounds ? t('mo.round', { r: Math.min(s.round, s.rounds), n: s.rounds }) : t('mo.round0', { r: s.round })) + (mul > 1 ? ' · ' + t('mo.rentUp', { n: mul.toFixed(2).replace(/\.?0+$/, '') }) : ''));
    react(s);
    renderSide();
    paint();
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Escape' && trade) { trade = null; renderSide(); e.preventDefault(); e.stopPropagation(); }
  };

  let hold: ReturnType<typeof holdInput> | null = null;
  const game: Minigame = {
    id: 'mono',
    wantsDirs: true,
    music: null,
    start() {
      hold = holdInput(ctx, (a) => (a === 'quit' ? ctx.stopMinigame() : game.action(a)));
      shell = new Shell('mono', 'pg.mono', ['pg.mono.r1', 'pg.mono.r2', 'pg.mono.r3', 'pg.mono.r4', 'pg.mono.r5', 'pg.mono.r6'], () => ctx.stopMinigame(), 'pg-mono');
      off = table.onChange(() => render());
      addEventListener('keydown', onKey, true);
      const s = table.state;
      if (s && s.phase === 'play' && table.mySeat() < 0) ctx.hud.toast(t('t21.spectate'));
      else table.join();
      render();
    },
    action(a) {
      if (a === 'use' && shell?.isEnded) { if (mp) ctx.events.again(); else table.join(); return true; }
      if (a === 'use' || a === 'jump') { primary(); return true; }
      return a !== 'quit' && a !== 'menu';
    },
    update(dt) {
      hold?.tick();
      table.update(dt);
      const s = st();
      if (!s || s.phase === 'lobby') return;
      let dirty = false;
      if (view.roll < 1) { view.roll = Math.min(1, view.roll + dt / 0.6); dirty = true; }
      view.clock += dt;
      if (view.fx.length) { view.fx = view.fx.filter((f) => view.clock < f.at + f.dur); dirty = true; }
      if (s.stage === 'auction' || s.stage === 'bus') dirty = true;
      // tokens walk square by square (the Puddle is a jump)
      stepT += dt;
      // (several steps per frame when frames are slow)
      for (let guard = 0; stepT > 0.14 && guard < 30; guard++) {
        stepT -= 0.14;
        s.seats.forEach((p, i) => {
          const cur = view.pos[i] ?? p.pos;
          if (cur === p.pos || view.roll < 1) return;
          if (p.pos === PUDDLE && p.jail) { view.pos[i] = p.pos; dirty = true; return; }
          const fwd = (p.pos - cur + N) % N;
          view.pos[i] = (cur + (fwd > 20 ? N - 1 : 1)) % N;
          ctx.sfx('step');
          dirty = true;
        });
      }
      if ((cdT += dt) > 0.5) { cdT = 0; if (s.phase === 'play') cdEl.textContent = t('mo.timer', { s: table.left(s.stage === 'auction' && s.auc ? s.auc.until : s.until) }); }
      if (dirty) paint();
    },
    stop() {
      timers.forEach((h) => clearTimeout(h));
      timers = [];
      hold?.release();
      hold = null;
      const s = table.state;
      if (s && table.mySeat() >= 0 && s.phase !== 'over') table.leave();
      removeEventListener('keydown', onKey, true);
      off?.();
      table.dispose();
      shell?.dispose();
      shell = null;
    },
  };
  return game;
}
