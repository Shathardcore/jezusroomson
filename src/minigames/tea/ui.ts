/**
 * HTML overlay for «Чаепитие»: opponents across the top, the row of cups with bitter/fine counts
 * in the middle-left, your hearts, pantry items and actions at the bottom. Reuses the 21 styles
 * (#t21 layout, .seat21, .pill, .tk, .b21) plus a few tea-specific classes.
 * Names are user text → textContent only.
 */
import { t, type Key } from '@/i18n';
import { TARGETED_ITEMS, type ItemId, type Tea } from './rules';
import { banner, rulesCard } from '../twentyone/help';
import { iconEl } from '@/ui/icons';

export interface TeaHandlers { self(): void; serve(to: number): void; item(i: number, to?: number): void; leave(): void; /** «Another match» with the same people (null when alone). */ again: (() => void) | null }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
export const ITEM_COLOR: Record<ItemId, string> = { lemon: '#ffe14a', sugar: '#f4f0ff', saucer: '#9ad8ff', spoon: '#c8d0e0', mint: '#5be3a8', honey: '#ffb02e', jam: '#ff4a6e' };
export const ITEM_ICON: Record<ItemId, string> = { lemon: '🍋', sugar: '🧂', saucer: '🍽', spoon: '🥄', mint: '🌿', honey: '🍯', jam: '🫙' };
const hearts = (n: number, max: number) => '♥'.repeat(n) + '♡'.repeat(Math.max(0, max - n));

export class TeaUi {
  private root = el('div', '');
  private top = el('div', 't21-top');
  private mid = el('div', 't21-mid');
  private me = el('div', 't21-me');
  private pop = el('div', 'tea-pop');
  private slamEl = el('div', 'slam21 teaslam');
  private lastEv = 0;
  /** -1 none, -2 = picking whom to serve, i ≥ 0 = targeted item index. */
  pending = -1;
  sel = 0;
  private lastN = 0;
  private lastHearts = -1;
  private lastPhase = '';
  private show: ReturnType<typeof banner>;
  rules: { toggle(): void };

  constructor(private h: TeaHandlers) {
    this.root.id = 't21';
    this.root.classList.add('tea');
    this.root.append(this.top, this.mid, this.me, this.pop, this.slamEl);
    document.body.append(this.root);
    this.show = banner(this.root);
    this.rules = rulesCard(this.root, 'tea', 'tea.rules', ['tea.r1', 'tea.r2', 'tea.r3', 'tea.r4', 'tea.r5']);
  }
  dispose(): void { this.root.remove(); clearTimeout(this.fxT); }
  private fxT = 0;
  /** Let the table show through the hand panel while a scene plays. */
  private fx(ms: number): void {
    this.root.classList.add('fx');
    clearTimeout(this.fxT);
    this.fxT = window.setTimeout(() => this.root.classList.remove('fx'), ms);
  }
  /** Item card: what was played, by whom, on whom, and what it does. */
  private slam(st: Tea, id: ItemId, by: number, to: number, mine: number): void {
    const nm = (i: number) => (i === mine ? t('tea.you') : st.seats[i]?.name ?? '');
    const card = el('div', 'tcard');
    card.append(iconEl(ITEM_ICON[id]), el('span', '', t(('ti.' + id) as Key)));
    const cap = el('b', '', nm(by));
    if (to >= 0) cap.append(el('i', '', ' → '), document.createTextNode(nm(to)));
    this.slamEl.replaceChildren(card, cap, el('small', '', t(('tid.' + id) as Key)));
    this.slamEl.style.setProperty('--c', ITEM_COLOR[id]);
    this.slamEl.className = 'slam21 teaslam';
    void this.slamEl.offsetWidth;
    this.slamEl.className = 'slam21 teaslam show';
    this.fx(2300);
  }
  cancel(): boolean { if (this.pending === -1) return false; this.pending = -1; return true; }
  /** Opponent highlighted while picking (A/D move it, W/E confirm; a click works too). */
  aim = -1;
  get picking(): boolean { return this.pending !== -1; }
  private foesOf(st: Tea, mine: number): number[] { return st.seats.map((s, k) => (k !== mine && !s.out ? k : -1)).filter((k) => k >= 0); }
  aimMove(dir: number, st: Tea, mine: number): void {
    const f = this.foesOf(st, mine);
    if (!f.length) return;
    const k = f.indexOf(this.aim);
    this.aim = f[(k < 0 ? 0 : k + dir + f.length) % f.length];
    this.render(st, mine);
  }
  aimFire(st: Tea, mine: number): void {
    if (this.pending === -1) return;
    const f = this.foesOf(st, mine);
    const to = f.includes(this.aim) ? this.aim : f[0];
    const k = this.pending;
    this.pending = -1;
    if (to === undefined) return;
    if (k === -2) this.h.serve(to); else this.h.item(k, to);
  }

  serve(st: Tea, mine: number): void {
    const foes = st.seats.map((s, i) => (i !== mine && !s.out ? i : -1)).filter((i) => i >= 0);
    if (foes.length === 1) this.h.serve(foes[0]);
    else { this.pending = -2; this.aim = this.foesOf(st, mine)[0] ?? -1; this.render(st, mine); }
  }
  useItem(i: number, st: Tea, mine: number): void {
    const id = st.seats[mine]?.items[i];
    if (!id) return;
    const foes = st.seats.filter((s, k) => k !== mine && !s.out).length;
    if (TARGETED_ITEMS.includes(id) && foes > 1) { this.pending = i; this.aim = this.foesOf(st, mine)[0] ?? -1; this.render(st, mine); return; }
    this.h.item(i);
  }

  render(st: Tea | null, mine: number): void {
    this.top.replaceChildren();
    this.mid.replaceChildren();
    this.me.replaceChildren();
    if (!st) return;
    const myTurn = st.phase === 'play' && st.turn === mine;
    // ---- opponents ----
    st.seats.forEach((s, i) => {
      if (i === mine) return;
      const p = el('div', 'seat21');
      if (st.phase === 'play' && st.turn === i) p.classList.add('turn');
      if (s.out) p.classList.add('out');
      if (st.phase === 'over' && st.winners.includes(i)) p.classList.add('won');
      if (this.pending !== -1 && !s.out) {
        p.classList.add('pick');
        if (i === this.aim) p.classList.add('aim');
        p.addEventListener('click', () => {
          const k = this.pending;
          this.pending = -1;
          if (k === -2) this.h.serve(i); else this.h.item(k, i);
        });
      }
      const head = el('div', 'hd');
      head.append(el('span', 'nm', s.name), el('span', 'lv', hearts(s.hearts, st.maxHearts)));
      const it = el('div', 'sum', s.items.map((x) => ITEM_ICON[x]).join(' ') || '·');
      if (s.stuck) it.append(el('em', '', ' · ' + t('tea.stuck')));
      if (s.honey) it.append(el('em', '', ' · 🍯'));
      p.append(head, it);
      this.top.append(p);
    });
    // ---- cups ----
    if (st.phase !== 'lobby') {
      const row = el('div', 'cups');
      st.cups.forEach((_, k) => {
        const c = el('div', 'cup' + (k === 0 ? ' front' : ''));
        if (k === 0 && st.peek && st.peek.by === mine) c.classList.add(st.peek.bitter ? 'bitter' : 'fine');
        if (k === 0 && st.sugar) c.classList.add('sugar');
        row.append(c);
      });
      this.mid.append(row);
      const pills = el('div', 'pills');
      const b = el('div', 'pill hot');
      b.append(el('small', '', t('tea.bitter')), el('b', '', String(st.bitterLeft)));
      const f = el('div', 'pill');
      f.append(el('small', '', t('tea.fine')), el('b', '', String(st.fineLeft)));
      pills.append(b, f);
      this.mid.append(pills);
      const n = st.bitterLeft + st.fineLeft;
      if (n && !(st.peek && st.peek.by === mine)) {
        const p = Math.round((st.bitterLeft / n) * 100);
        this.mid.append(el('div', 'odds' + (p >= 60 ? ' bad' : p <= 30 ? ' ok' : ''), t('tea.odds', { p })));
      }
      if (st.peek && st.peek.by === mine) this.mid.append(el('div', 'tag', '🍋 ' + t(st.peek.bitter ? 'tea.seeBitter' : 'tea.seeFine')));
      if (st.sugar) this.mid.append(el('div', 'tag', '🧂 ' + t('tea.sugared')));
    }
    let line = '';
    if (st.phase === 'lobby') line = t('t21.wait', { s: Math.max(0, Math.ceil((st.until - Date.now()) / 1000)) });
    else if (st.phase === 'play') line = myTurn ? t('t21.yourTurn') : t('t21.turnOf', { p: st.seats[st.turn]?.name ?? '' });
    else line = mine >= 0 && st.winners.includes(mine) ? t('t21.win') : st.winners.includes(0) ? t('t21.lose') : t('t21.over');
    if (this.pending === -2) line = t('tea.pickServe');
    else if (this.pending >= 0) line = t('t21.pick');
    this.mid.append(el('div', 'turn21' + (myTurn ? ' mine' : ''), line));
    const lg = el('div', 'log21');
    for (const l of st.log.slice(-3)) {
      const v = { ...(l.v ?? {}) };
      if (typeof v.t === 'string') v.t = t(('ti.' + v.t) as Key);
      lg.append(el('div', '', t(l.k as Key, v)));
    }
    this.mid.append(lg);
    // ---- pour animation text ----
    if (st.last && st.last.n !== this.lastN) {
      if (this.lastN) {
        const nm = (i: number) => (i === mine ? t('tea.you') : st.seats[i]?.name ?? '');
        const L = st.last;
        const who = L.by >= 0 && L.by !== L.who ? t('tea.popServe', { a: nm(L.by), b: nm(L.who) }) : nm(L.who);
        this.pop.replaceChildren(el('small', '', who), document.createTextNode(L.bitter ? t('tea.popBitter', { d: L.dmg }) : t('tea.popFine')));
        this.pop.className = 'tea-pop';
        void this.pop.offsetWidth;
        // timed to the 3D cup: it reaches the drinker and is sipped first (a served cup travels twice)
        this.pop.style.animationDelay = (L.by >= 0 && L.by !== L.who ? 1.3 : 0.9) + 's';
        this.pop.className = 'tea-pop show ' + (L.bitter ? 'bad' : 'ok');
        this.fx(2600);
      }
      this.lastN = st.last.n;
    }
    if (st.ev && st.ev.n !== this.lastEv) {
      if (this.lastEv) this.slam(st, st.ev.id, st.ev.by, st.ev.to, mine);
      this.lastEv = st.ev.n;
    }
    if (st.phase === 'over' && this.lastPhase === 'play') {
      if (mine >= 0 && st.winners.includes(mine)) this.show(t('t21.resWin'), t('t21.over'), 'ok');
      else this.show(t('t21.over'), st.winners.map((i) => st.seats[i]?.name ?? '').join(', '), 'bad');
    }
    this.lastPhase = st.phase;
    // ---- me ----
    const meSeat = mine >= 0 ? st.seats[mine] : null;
    if (!meSeat) { this.me.append(el('div', 'spect', t('t21.spectate'))); return; }
    const info = el('div', 'merow');
    info.append(el('div', 'lv big-h' + (this.lastHearts > meSeat.hearts ? ' hurt' : ''), hearts(meSeat.hearts, st.maxHearts)));
    this.lastHearts = meSeat.hearts;
    if (meSeat.stuck) info.append(el('div', 'tag', '🫙 ' + t('tea.stuck')));
    if (meSeat.honey) info.append(el('div', 'tag', '🍯 ' + t('tea.honeyOn')));
    this.me.append(info);
    const items = el('div', 'tricks');
    meSeat.items.forEach((id, i) => {
      const b = el('button', 'tk' + (i === this.sel ? ' sel' : '') + (i === this.pending ? ' armed' : ''));
      b.disabled = !myTurn;
      b.append(el('span', 'ic', ITEM_ICON[id]), el('span', 'nm', t(('ti.' + id) as Key)), el('span', 'ds', t(('tid.' + id) as Key)), el('kbd', '', String(i + 1)));
      b.addEventListener('click', () => { this.sel = i; this.useItem(i, st, mine); });
      items.append(b);
    });
    this.me.append(items);
    const btns = el('div', 'btns');
    const mk = (label: string, key: string, fn: () => void, primary = false, always = false) => {
      const b = el('button', 'b21' + (primary ? ' pri' : ''));
      b.disabled = !myTurn && !always;
      b.append(document.createTextNode(label + ' '), el('kbd', '', key));
      b.addEventListener('click', fn);
      btns.append(b);
    };
    mk(t('tea.drink'), 'E', () => this.h.self(), true);
    mk(t('tea.serve'), t('key.space'), () => this.serve(st, mine));
    mk(t('t21.leave'), 'Q', () => this.h.leave(), false, true);
    if (st.phase === 'over' && this.h.again) { const b = el('button', 'b21 pri', t('pg.again')); b.addEventListener('click', this.h.again); btns.prepend(b); }
    this.me.append(btns);
  }
}
