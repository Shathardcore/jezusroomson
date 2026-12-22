/**
 * Shared overlay for the party games: full-screen glass panel over the dimmed world, a header with the
 * game's neon title, «?» rules card and leave button, and the common lobby (seats, bots, options, start).
 * Names are user text → textContent only.
 */
import { t, type Key } from '@/i18n';
import { banner, rulesCard } from '../twentyone/help';
import type { PartyTable, PState } from './table';
import './party.css';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
export const btn = (label: string, on: () => void, cls = 'b21', key?: string) => {
  const b = el('button', cls);
  b.append(document.createTextNode(label));
  if (key) b.append(' ', el('kbd', '', key));
  b.addEventListener('click', (e) => { e.stopPropagation(); on(); });
  return b;
};
/** Seat colours (tokens, chat names, scores). */
export const PCOL = ['#ff6b8b', '#5bc0ff', '#ffd24a', '#6be38f', '#c08bff', '#ff9f4a', '#4ae0d2', '#f3eadf'];

export interface LobbyOpts<S extends PState> {
  /** Shown under the seats: option chips etc (host can click, others see). */
  options?(st: S, host: boolean): HTMLElement | null;
  /** Host may add bots (board game). */
  bot?: () => void;
  /** Offer one-screen party mode (offline, or nobody else at the table). */
  local?: () => void;
  /** Short line under the title: why start is disabled etc. */
  note?(st: S): string;
  canStart(st: S): boolean;
}

export class Shell {
  readonly root = el('div', 'pg');
  readonly body = el('div', 'pg-body');
  private sub = el('span', 'pg-sub');
  readonly show: ReturnType<typeof banner>;

  constructor(id: string, title: Key, rules: Key[], private onLeave: () => void, theme = '') {
    if (theme) this.root.classList.add(theme);
    const head = el('div', 'pg-head');
    const ttl = el('b', 'pg-title', t(title));
    const x = btn(t('t21.leave'), () => this.onLeave(), 'pg-x', 'Q');
    head.append(ttl, this.sub, x);
    this.root.append(el('div', 'pg-bg'), head, this.body);
    document.body.append(this.root);
    rulesCard(this.root, 'pg.' + id, ('pg.' + id + '.rules') as Key, rules);
    this.show = banner(this.root);
    // clicks must not reach the 3D canvas (it would grab the mouse)
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
  }
  status(s: string): void { this.sub.textContent = s; }
  private endBar: HTMLElement | null = null;
  /** Match over: a bar with «another match» (back to a fresh lobby) and «leave»; hidden otherwise. */
  ended(on: boolean, again: () => void, leave: () => void): void {
    if (!on) { this.endBar?.remove(); this.endBar = null; return; }
    if (this.endBar) return;
    const b = el('div', 'pg-end');
    b.append(btn(t('pg.again'), again, 'b21 pri', 'E'), btn(t('t21.leave'), leave, 'b21', 'Q'));
    this.endBar = b;
    setTimeout(() => { if (this.endBar === b) this.root.append(b); }, 1800); // let the result banner play first
  }
  /** «E» on the result screen. */
  get isEnded(): boolean { return !!this.endBar; }
  dispose(): void { this.root.remove(); }

  /** Common lobby screen. */
  lobby<S extends PState, A>(st: S | null, table: PartyTable<S, A>, o: LobbyOpts<S>): void {
    const card = el('div', 'pg-lobby');
    if (!st) { card.append(el('div', 'pg-wait', t('pg.connecting'))); this.body.replaceChildren(card); return; }
    const host = table.isHost();
    card.append(el('h3', '', t('pg.lobby')));
    const list = el('div', 'pg-seats');
    st.seats.forEach((s, i) => {
      const r = el('div', 'pg-seat');
      r.style.setProperty('--pc', PCOL[i % PCOL.length]);
      r.append(el('i', 'dot'), el('span', 'nm', s.name));
      if (s.id === st.host) r.append(el('em', '', t('pg.host')));
      if (s.id === table.myId) r.append(el('em', 'me', t('pg.you')));
      if (s.bot && !st.local) r.append(el('em', '', t('pg.bot')));
      if (host && s.bot) r.append(btn('✕', () => table.setup({ a: 'kick', i } as A), 'pg-kick'));
      list.append(r);
    });
    if (!st.local) card.append(list);
    const opt = o.options?.(st, host);
    if (opt) card.append(opt);
    const row = el('div', 'pg-row');
    if (host) {
      const go = btn(t('pg.start'), () => table.setup({ a: 'start' } as A), 'b21 pri');
      go.disabled = !o.canStart(st);
      row.append(go);
      if (o.bot) row.append(btn(t('pg.addBot'), o.bot));
      if (o.local) row.append(btn(t('pg.local'), o.local));
    } else row.append(el('div', 'pg-wait', t('pg.waitHost', { p: st.seats.find((s) => s.id === st.host)?.name ?? '' })));
    card.append(row);
    const n = o.note?.(st);
    if (n) card.append(el('div', 'pg-note', n));
    card.append(el('div', 'pg-note dim', t('pg.invite')));
    this.body.replaceChildren(card);
  }
}

/** Chips: one option from a list (host clicks, the rest see the choice). */
export function chips<T extends string | number>(label: string, vals: T[], cur: T, name: (v: T) => string, on: ((v: T) => void) | null): HTMLElement {
  const r = el('div', 'pg-opt');
  r.append(el('span', 'lb', label));
  for (const v of vals) {
    const b = el('button', 'pg-chip' + (v === cur ? ' on' : ''), name(v));
    b.disabled = !on;
    if (on) b.addEventListener('click', (e) => { e.stopPropagation(); on(v); });
    r.append(b);
  }
  return r;
}

/** Normalised word for comparing guesses: lower case, ё→е, letters and digits only. */
export const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/ї/g, 'і').replace(/[^\p{L}\p{N}]+/gu, '');

/** Levenshtein distance, capped (only small distances matter). */
export function dist(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}
/** Guess vs answer: 'ok' exact, 'close' one typo or the same stem, else 'no'. */
export function judge(guess: string, word: string): 'ok' | 'close' | 'no' {
  const g = norm(guess), w = norm(word);
  if (!g) return 'no';
  if (g === w) return 'ok';
  if (w.length >= 5 && dist(g, w, 1) <= 1) return 'close';
  const stem = w.slice(0, Math.max(4, w.length - 2));
  if (w.length >= 5 && g.startsWith(stem)) return 'close';
  return 'no';
}
/** Does a clue give the word away (contains it or its stem)? */
export function leaks(clue: string, word: string): boolean {
  const w = norm(word);
  const stem = w.slice(0, Math.max(3, Math.min(w.length, w.length > 6 ? w.length - 3 : w.length - 1)));
  return clue.split(/[\s,.!?;:()"«»-]+/).some((tok) => {
    const n = norm(tok);
    return n.length >= 3 && (n.includes(stem) || (w.length >= 4 && dist(n, w, 1) <= 1));
  }) || norm(clue).includes(w);
}

/** Text input with Enter-to-send; keys typed here never reach the game. */
export function chatBox(ph: string, send: (s: string) => void): { box: HTMLElement; input: HTMLInputElement } {
  const box = el('form', 'pg-say');
  const input = el('input');
  input.placeholder = ph;
  input.maxLength = 80;
  input.autocomplete = 'off';
  input.spellcheck = false;
  const go = el('button', 'b21 pri', '↵');
  go.type = 'submit';
  box.append(input, go);
  box.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (v) send(v);
    input.value = '';
    input.focus();
  });
  input.addEventListener('keydown', (e) => { if (e.code === 'Escape') input.blur(); e.stopPropagation(); });
  return { box, input };
}

/** Team names editor for one-screen party mode (2–4 teams). `on` gets the new list (host only). */
export function teamsEditor(names: string[], on: ((n: string[]) => void) | null, scores?: number[]): HTMLElement {
  const box = el('div', 'pg-teams');
  names.forEach((n, k) => {
    const c = el('div', 'pg-team');
    c.style.setProperty('--pc', PCOL[k % PCOL.length]);
    const inp = el('input');
    inp.value = n;
    inp.maxLength = 20;
    inp.disabled = !on;
    inp.addEventListener('change', () => { const v = names.slice(); v[k] = inp.value.trim() || n; on?.(v); });
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    c.append(inp);
    if (scores) c.append(el('small', '', String(scores[k] ?? 0)));
    if (on && names.length > 2) c.append(btn('✕', () => on(names.filter((_, j) => j !== k)), 'pg-kick'));
    box.append(c);
  });
  if (on && names.length < 4) box.append(btn('+', () => on([...names, defaultTeam(names.length)]), 'b21'));
  return box;
}
export const defaultTeam = (k: number) => t(('pg.team' + (k % 4)) as Key);

/**
 * Party games are mouse-and-keyboard UIs over a still world: the mouse stays free and the walking keys are
 * off (input.blocked, so losing the pointer lock doesn't open the pause menu). Keys come here instead:
 * E / Space / Q (rebound keys already arrive as these codes). Call `tick` every frame: after the pause
 * menu the game re-grabs the mouse, this lets it go again.
 */
export function holdInput(ctx: import('@/game/types').WorldContext, on: (a: 'use' | 'jump' | 'quit') => void) {
  const onKey = (e: KeyboardEvent) => {
    const tg = e.target;
    if (tg instanceof HTMLInputElement || tg instanceof HTMLTextAreaElement || tg instanceof HTMLSelectElement || e.repeat) return;
    const a = e.code === 'KeyE' ? 'use' : e.code === 'Space' ? 'jump' : e.code === 'KeyQ' ? 'quit' : null;
    if (!a) return;
    e.preventDefault();
    on(a);
  };
  const grab = () => { ctx.input.blocked = true; ctx.input.unlock(); };
  grab();
  addEventListener('keydown', onKey);
  return {
    tick() { if (!ctx.input.blocked) grab(); },
    release() { removeEventListener('keydown', onKey); ctx.input.blocked = false; ctx.input.lock(); },
  };
}

/** Slider option (host drags, the rest see the value). Sends on release. */
export function slider(label: string, min: number, max: number, step: number, cur: number, fmt: (v: number) => string, on: ((v: number) => void) | null): HTMLElement {
  const r = el('div', 'pg-opt');
  const inp = el('input');
  inp.type = 'range'; inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(cur);
  inp.className = 'pg-range';
  inp.disabled = !on;
  const out = el('b', 'pg-rv', fmt(cur));
  inp.addEventListener('input', () => (out.textContent = fmt(Number(inp.value))));
  inp.addEventListener('change', () => on?.(Number(inp.value)));
  inp.addEventListener('keydown', (e) => e.stopPropagation());
  r.append(el('span', 'lb', label), inp, out);
  return r;
}
