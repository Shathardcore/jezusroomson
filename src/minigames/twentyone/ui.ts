/**
 * HTML overlay for «Двадцать одно»: opponents across the top, the target / bet / log in the middle,
 * your hand, trick cards and buttons at the bottom. Everything is clickable and has a hotkey.
 * Player names are user text, so they only ever go through textContent.
 */
import { t, type Key } from '@/i18n';
import { TARGETED, total, openSum, unseen, type T21, type TrickId } from './rules';
import { banner, rulesCard } from './help';
import { drawTrickCard, trickIconEl, TRICK_COLOR } from './art';

export interface UiHandlers {
  draw(): void;
  stand(): void;
  trick(i: number, to?: number): void;
  leave(): void;
  /** Lobby only: play without the Dealer (true) or with him. */
  /** «Another match» with the same people (null when alone). */
  again: (() => void) | null;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Hearts: full ones, then empty ones up to the table's maximum; long rows collapse to «♥ ×n». */
function hearts(n: number, max: number): string {
  if (max > 6) return n > 0 ? `♥ ×${n}` : '♡';
  return '♥'.repeat(n) + '♡'.repeat(Math.max(0, max - n));
}

function card(v: number | null, small = false, fresh = false): HTMLElement {
  const c = el('div', 'c21' + (v === null ? ' back' : '') + (small ? ' sm' : '') + (fresh ? ' fresh' : ''));
  if (v !== null) {
    c.classList.add(v % 2 ? 'ink' : 'red');
    c.append(el('i', 'tl', String(v)), el('b', '', String(v)), el('i', 'br', String(v)));
  }
  return c;
}

export class T21Ui {
  private root = el('div', '');
  private top = el('div', 't21-top');
  private mid = el('div', 't21-mid');
  private me = el('div', 't21-me');
  private pending = -1;
  sel = 0;
  private lastOpen = new Map<number, number>();
  private show: ReturnType<typeof banner>;
  private lastPhase = '';
  private lastLives = -1;
  private lastRev = -1;
  private slamEl = el('div', 'slam21');
  private fxT = 0;
  rules: { toggle(): void };

  constructor(private h: UiHandlers) {
    this.root.id = 't21';
    this.root.append(this.top, this.mid, this.me);
    document.body.append(this.root);
    this.show = banner(this.root);
    this.root.append(this.slamEl);
    this.rules = rulesCard(this.root, 't21', 't21.rules', ['t21.r1', 't21.r2', 't21.r3', 't21.r4', 't21.r5']);
  }
  dispose(): void { clearTimeout(this.fxT); this.root.remove(); }

  /** A trick was just played: its card slams onto the HUD in sync with the 3D card hitting the felt. */
  private slam(id: TrickId, by: string, to: string): void {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 358;
    drawTrickCard(cv.getContext('2d')!, id, 256, 358);
    const cap = el('b', '', by);
    if (to) cap.append(el('i', '', ' → '), document.createTextNode(to));
    this.slamEl.replaceChildren(cv, cap, el('small', '', t(('tkd.' + id) as Key)));
    this.slamEl.style.setProperty('--c', TRICK_COLOR[id]);
    this.slamEl.className = 'slam21';
    void this.slamEl.offsetWidth;
    this.slamEl.className = 'slam21 show';
    // let the table show through the hand panel while the card flies
    this.root.classList.add('fx');
    clearTimeout(this.fxT);
    this.fxT = window.setTimeout(() => this.root.classList.remove('fx'), 2300);
  }
  cancelPick(): boolean { if (this.pending < 0) return false; this.pending = -1; return true; }
  /** Opponent highlighted while picking a target (A/D move it, W/E confirm; a click works too). */
  aim = -1;
  get picking(): boolean { return this.pending >= 0; }
  private foes(st: T21, mine: number): number[] { return st.seats.map((s, k) => (k !== mine && !s.out ? k : -1)).filter((k) => k >= 0); }
  aimMove(dir: number, st: T21, mine: number): void {
    const f = this.foes(st, mine);
    if (!f.length) return;
    const k = f.indexOf(this.aim);
    this.aim = f[(k < 0 ? 0 : k + dir + f.length) % f.length];
    this.render(st, mine);
  }
  aimFire(st: T21, mine: number): void {
    if (this.pending < 0) return;
    const f = this.foes(st, mine);
    const to = f.includes(this.aim) ? this.aim : f[0];
    const k = this.pending;
    this.pending = -1;
    if (to !== undefined) this.h.trick(k, to);
  }
  pickTrick(i: number, st: T21, mine: number): void {
    const id = st.seats[mine]?.tricks[i];
    if (!id) return;
    const opp = st.seats.filter((s, k) => k !== mine && !s.out).length;
    if (TARGETED.includes(id) && opp > 1) { this.pending = i; this.aim = this.foes(st, mine)[0] ?? -1; this.render(st, mine); return; }
    this.h.trick(i);
  }

  render(st: T21 | null, mine: number): void {
    this.top.replaceChildren();
    this.mid.replaceChildren();
    this.me.replaceChildren();
    if (!st) return;
    // a new commit whose last log line is a trick = that trick was just played
    const last = st.log[st.log.length - 1];
    if (this.lastRev >= 0 && st.rev !== this.lastRev && last?.k === 'r.trick' && last.v) {
      const who = (i: unknown, name: unknown) => (i === mine ? t('tea.you') : String(name ?? ''));
      this.slam(last.v.t as TrickId, who(last.v.s, last.v.p), last.v.to ? who(last.v.d, last.v.to) : '');
    }
    this.lastRev = st.rev;
    const reveal = st.phase === 'reveal' || st.phase === 'over';
    const meSeat = mine >= 0 ? st.seats[mine] : null;
    const myTurn = st.phase === 'play' && st.turn === mine;
    // ---- opponents ----
    st.seats.forEach((s, i) => {
      if (i === mine) return;
      const p = el('div', 'seat21');
      if (st.phase === 'play' && st.turn === i) p.classList.add('turn');
      if (s.out) p.classList.add('out');
      if (reveal && st.winners.includes(i)) p.classList.add('won');
      if (reveal && st.losers.includes(i)) p.classList.add('lost');
      if (this.pending >= 0 && !s.out) {
        p.classList.add('pick');
        if (i === this.aim) p.classList.add('aim');
        p.addEventListener('click', () => { const k = this.pending; this.pending = -1; this.h.trick(k, i); });
      }
      const head = el('div', 'hd');
      head.append(el('span', 'nm', s.name), el('span', 'lv', hearts(s.lives, s.bot ? Math.max(s.lives, 4) : Math.max(s.lives, st.maxLives && st.maxLives <= 6 ? st.maxLives : 4))));
      const cards = el('div', 'cards');
      if (st.phase !== 'lobby') {
        const hc = card(reveal || meSeat?.peek ? s.hidden : null, true);
        if (reveal) hc.classList.add('flip');
        cards.append(hc);
        s.open.forEach((v, k) => cards.append(card(v, true, k === s.open.length - 1 && this.lastOpen.get(i) !== s.open.length)));
      }
      this.lastOpen.set(i, s.open.length);
      const sum = el('div', 'sum', st.phase === 'lobby' ? '' : reveal || meSeat?.peek ? String(total(s)) : `? + ${openSum(s)}`);
      if (s.stood && st.phase === 'play') sum.append(el('em', '', ' · ' + t('t21.stood')));
      p.append(head, cards, sum);
      this.top.append(p);
    });
    // ---- middle: target, bet, turn, log ----
    const pills = el('div', 'pills');
    const tgt = el('div', 'pill' + (st.target !== 21 ? ' hot' : ''));
    tgt.append(el('small', '', t('t21.target')), el('b', '', String(st.target)));
    const bet = el('div', 'pill' + (st.bet > 1 ? ' hot' : ''));
    bet.append(el('small', '', t('t21.bet')), el('b', '', '♥ ' + st.bet));
    pills.append(tgt, bet);
    this.mid.append(pills);
    if (st.phase !== 'lobby') {
      // every card 1–11 exists once per set: grey out the ones you can see, the rest may still come
      const seen: number[] = [];
      st.seats.forEach((s, i) => { if (s.out) return; seen.push(...s.open); if (i === mine || reveal || meSeat?.peek) seen.push(s.hidden); });
      const left = unseen(st, seen);
      const deck = el('div', 'deck21');
      deck.append(el('small', '', t('t21.deck')));
      const row = el('div', 'dk');
      for (let v = 1; v <= 11; v++) {
        const k = left.filter((c) => c === v).length;
        const sp = el('span', k ? '' : 'gone', String(v));
        if ((st.sets ?? 1) > 1 && k) sp.append(el('sup', '', '×' + k));
        row.append(sp);
      }
      deck.append(row);
      this.mid.append(deck);
      if (meSeat && myTurn && !meSeat.stood) {
        const room = st.target - total(meSeat);
        const safe = left.length ? Math.round((left.filter((v) => v <= room).length / left.length) * 100) : 0;
        deck.append(el('div', 'odds' + (safe >= 60 ? ' ok' : safe <= 30 ? ' bad' : ''), t('t21.safe', { p: safe })));
      }
    }
    // round result banner + heart shake
    if (st.phase === 'reveal' && this.lastPhase !== 'reveal') {
      const ws = st.winners.map((i) => (i === mine ? t('tea.you') : st.seats[i]?.name ?? '')).join(', ');
      // everyone still in shares the best total: nobody loses anything
      if (!st.winners.length || !st.losers.length) this.show(t('t21.resTie'), t('r.tie'), 'tie');
      else if (mine >= 0 && st.winners.includes(mine)) this.show(t('t21.resWin'), t('t21.resLoseOthers', { b: st.bet }), 'ok');
      else this.show(t('t21.resOther', { p: ws }), mine >= 0 && st.losers.includes(mine) ? t('t21.resMinus', { b: meSeat?.shield ? Math.max(0, st.bet - 1) : st.bet }) : '', 'bad');
    }
    this.lastPhase = st.phase;
    let line = '';
    if (st.phase === 'lobby') line = t('t21.wait', { s: Math.max(0, Math.ceil((st.until - Date.now()) / 1000)) });
    else if (st.phase === 'play') line = myTurn ? t('t21.yourTurn') : t('t21.turnOf', { p: st.seats[st.turn]?.name ?? '' });
    else if (st.phase === 'over') {
      const ws = st.winners.map((i) => st.seats[i]?.name ?? '').join(', ');
      if (st.noDealer) line = mine >= 0 && st.winners.includes(mine) ? t('t21.winPvp') : ws ? t('t21.wonBy', { p: ws }) : t('t21.over');
      else line = mine >= 0 && st.winners.includes(mine) ? t('t21.win') : st.winners.includes(0) ? t('t21.lose') : t('t21.over');
    }
    if (this.pending >= 0) line = t('t21.pick');
    this.mid.append(el('div', 'turn21' + (myTurn ? ' mine' : ''), line));
    const lg = el('div', 'log21');
    for (const l of st.log.slice(-3)) {
      const v = { ...(l.v ?? {}) };
      if (typeof v.t === 'string') v.t = t(('tk.' + v.t) as Key);
      if (v.to) v.to = '→ ' + v.to;
      lg.append(el('div', '', t(l.k as Key, v)));
    }
    this.mid.append(lg);
    // ---- me ----
    if (!meSeat) { this.me.append(el('div', 'spect', t('t21.spectate'))); return; }
    const row = el('div', 'hand');
    if (st.phase !== 'lobby') {
      row.append(card(meSeat.hidden, false));
      meSeat.open.forEach((v, k) => row.append(card(v, false, k === meSeat.open.length - 1 && this.lastOpen.get(mine) !== meSeat.open.length)));
      this.lastOpen.set(mine, meSeat.open.length);
    }
    const info = el('div', 'meinfo');
    const tt = total(meSeat);
    info.append(
      el('div', 'big' + (st.phase !== 'lobby' && tt > st.target ? ' bust' : tt === st.target ? ' hit' : ''), st.phase === 'lobby' ? '—' : String(tt)),
      el('div', 'lv' + (this.lastLives > meSeat.lives ? ' hurt' : ''), hearts(meSeat.lives, Math.max(meSeat.lives, Math.min(6, st.maxLives ?? 4)))),
    );
    this.lastLives = meSeat.lives;
    if (meSeat.shield) { const tag = el('div', 'tag'); tag.append(trickIconEl('shield', 16), document.createTextNode(' ' + t('tk.shield'))); info.append(tag); }
    const top = el('div', 'merow');
    top.append(row, info);
    this.me.append(top);
    const tricks = el('div', 'tricks');
    meSeat.tricks.forEach((id, i) => {
      const b = el('button', 'tk' + (i === this.sel ? ' sel' : '') + (i === this.pending ? ' armed' : ''));
      b.disabled = !myTurn;
      const ic = el('span', 'ic');
      ic.append(trickIconEl(id, 28));
      b.append(ic, el('span', 'nm', t(('tk.' + id) as Key)), el('span', 'ds', t(('tkd.' + id) as Key)), el('kbd', '', String(i + 1)));
      b.addEventListener('click', () => { this.sel = i; this.pickTrick(i, st, mine); });
      tricks.append(b);
    });
    this.me.append(tricks);
    const btns = el('div', 'btns');
    const mk = (label: string, key: string, fn: () => void, primary = false) => {
      const b = el('button', 'b21' + (primary ? ' pri' : ''));
      b.disabled = !myTurn && label !== t('t21.leave');
      b.append(document.createTextNode(label + ' '), el('kbd', '', key));
      b.addEventListener('click', fn);
      btns.append(b);
    };
    mk(t('t21.draw'), 'E', () => this.h.draw(), true);
    mk(t('t21.stand'), t('key.space'), () => this.h.stand());
    mk(t('t21.leave'), 'Q', () => this.h.leave());
    if (st.phase === 'over' && this.h.again) { const b = el('button', 'b21 pri', t('pg.again')); b.addEventListener('click', this.h.again); btns.prepend(b); }
    this.me.append(btns);
  }
}
