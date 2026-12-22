/**
 * «Каляки» — drawing and guessing (pure rules, run by the table master).
 * Online: each round one or two players (two when 4+ at the table) draw the same word together on one
 * canvas, everybody else types guesses. Faster guess = more points, the artists earn for every guesser.
 * One screen (party mode): teams take turns, one member draws, the team shouts, the device taps «Угадали».
 * Strokes do not live here: they fly as `pg.croc.ink` events between clients (see index.ts).
 */
import type { Lang } from '@/i18n';
import { rid, shuffle, type PRules, type PSeat, type PState } from '../table';
import { judge } from '../shell';
import { pool, word, WORD_COUNT } from '../words';

export interface CSeat extends PSeat { score: number }
export interface CLine { who: number; text: string; k: 'g' | 'close' | 'ok' | 'sys' | 'in'; to?: number; n: number }
export interface Croc extends PState {
  seats: CSeat[];
  lang: Lang;
  laps: number;
  secs: number;
  round: number;
  total: number;
  stage: 'pick' | 'draw' | 'reveal';
  drawers: number[];
  choices: number[];
  word: number;
  /** Letter positions shown to guessers as hints. */
  hints: number[];
  guessed: { i: number; at: number }[];
  started: number;
  until: number;
  chat: CLine[];
  chatN: number;
  used: number[];
  winners: number[];
  /** Points of the last round per seat (for the reveal card). */
  gain: number[];
}
export type CAct =
  | { a: 'pick'; w: number } | { a: 'guess'; text: string } | { a: 'ok' } | { a: 'giveup' }
  | { a: 'start' } | { a: 'kick'; i: number } | { a: 'laps'; v: number } | { a: 'secs'; v: number } | { a: 'lang'; v: Lang }
  | { a: 'local'; names: string[] } | { a: 'teams'; names: string[] };

const PICK_MS = 15000;
const REVEAL_MS = 5000;

export const perRound = (st: Croc) => (st.local ? 1 : st.seats.length >= 4 ? 2 : 1);
export const wordOf = (st: Croc) => (st.word >= 0 ? word(st.word, st.lang).w : '');
export const isDrawer = (st: Croc, i: number) => st.local || st.drawers.includes(i);
export const guessers = (st: Croc) => st.seats.map((s, i) => (!s.out && !st.drawers.includes(i) ? i : -1)).filter((i) => i >= 0);

const say = (st: Croc, l: Omit<CLine, 'n'>) => { st.chat.push({ ...l, n: ++st.chatN }); if (st.chat.length > 40) st.chat.shift(); };

export function lobby(id: string, name: string, lang: Lang): Croc {
  return {
    rev: 0, now: 0, match: rid(), phase: 'lobby', host: id, seats: [{ id, name, bot: false, score: 0 }],
    lang, laps: 2, secs: 80, round: 0, total: 0, stage: 'pick', drawers: [], choices: [], word: -1, hints: [], guessed: [],
    started: 0, until: 0, chat: [], chatN: 0, used: [], winners: [], gain: [],
  };
}

function newRound(st: Croc, now: number): void {
  if (st.round >= st.total) { finish(st); return; }
  const n = st.seats.length, d = perRound(st);
  st.drawers = [];
  // skip players who left
  for (let k = 0; st.drawers.length < d && k < n * 2; k++) {
    const i = (st.round * d + k) % n;
    if (!st.seats[i].out && !st.drawers.includes(i)) st.drawers.push(i);
  }
  st.round++;
  const fresh = shuffle(pool(true, 0).filter((w) => word(w, st.lang).d <= 2 && !st.used.includes(w)));
  const src = fresh.length >= 3 ? fresh : shuffle(pool(true, 0));
  st.choices = src.slice(0, 3);
  st.word = -1;
  st.hints = [];
  st.guessed = [];
  st.gain = st.seats.map(() => 0);
  st.stage = 'pick';
  st.until = now + (st.local ? 3600_000 : PICK_MS);
}
function finish(st: Croc): void {
  st.phase = 'over';
  const top = Math.max(...st.seats.filter((s) => !s.out).map((s) => s.score));
  st.winners = st.seats.map((s, i) => (!s.out && s.score === top ? i : -1)).filter((i) => i >= 0);
}
function reveal(st: Croc, now: number): void {
  st.stage = 'reveal';
  st.until = now + REVEAL_MS;
  const g = guessers(st).length;
  // everybody got it: artists get a bonus
  if (!st.local && g > 0 && st.guessed.length >= g) for (const d of st.drawers) { st.seats[d].score += 25; st.gain[d] += 25; }
  say(st, { who: -1, text: wordOf(st), k: 'sys' });
}
function pick(st: Croc, k: number, now: number): void {
  st.word = st.choices[k] ?? st.choices[0];
  st.used.push(st.word);
  if (st.used.length > WORD_COUNT / 2) st.used.shift();
  st.stage = 'draw';
  st.started = now;
  st.until = now + st.secs * 1000;
}
const points = (st: Croc, now: number) => 50 + Math.round((100 * Math.max(0, st.until - now)) / (st.secs * 1000));

export function act(st: Croc, i: number, a: CAct, now: number): boolean {
  if (a.a === 'pick') {
    if (st.stage !== 'pick' || (i >= 0 && !st.drawers.includes(i))) return false;
    pick(st, Math.max(0, Math.min(2, a.w | 0)), now);
    return true;
  }
  if (st.local) {
    // one screen: the device says whether the team got it
    if (st.stage !== 'draw') return false;
    const team = st.drawers[0];
    if (a.a === 'ok') {
      const p = points(st, now);
      st.seats[team].score += p;
      st.gain[team] = p;
      st.guessed.push({ i: team, at: now - st.started });
      reveal(st, now);
      return true;
    }
    if (a.a === 'giveup') { reveal(st, now); return true; }
    return false;
  }
  if (a.a !== 'guess' || i < 0) return false;
  const text = String(a.text ?? '').trim().slice(0, 80);
  if (!text) return false;
  const me = st.seats[i];
  if (!me || me.out) return false;
  const done = st.guessed.some((g) => g.i === i);
  // artists and players who already know the word talk among themselves
  if (st.stage !== 'draw' || st.drawers.includes(i) || done) {
    say(st, { who: i, text, k: st.stage === 'draw' ? 'in' : 'g' });
    return true;
  }
  const j = judge(text, wordOf(st));
  if (j === 'ok') {
    const p = points(st, now) + (st.guessed.length ? 0 : 30);
    me.score += p;
    st.gain[i] += p;
    for (const d of st.drawers) { st.seats[d].score += 25; st.gain[d] += 25; }
    st.guessed.push({ i, at: now - st.started });
    say(st, { who: i, text: '', k: 'ok' });
    if (st.guessed.length >= guessers(st).length) reveal(st, now);
    else st.until = Math.min(st.until, Math.max(now + 20000, st.until - 10000)); // first guesses speed the round up
    return true;
  }
  if (j === 'close') { say(st, { who: i, text, k: 'close', to: i }); return true; }
  say(st, { who: i, text, k: 'g' });
  return true;
}

export function makeRules(lang: () => Lang): PRules<Croc, CAct> {
  return {
    key: 'pg.croc',
    maxSeats: 10,
    lobby: (id, name) => lobby(id, name, lang()),
    canStart: (st) => st.seats.length >= 2,
    setup(st, a) {
      if (a.a === 'laps' && Number.isInteger(a.v) && a.v >= 1 && a.v <= 10) { st.laps = a.v; return true; }
      if (a.a === 'secs' && Number.isInteger(a.v) && a.v >= 15 && a.v <= 120) { st.secs = a.v; return true; }
      if (a.a === 'lang' && ['ru', 'en', 'uk'].includes(a.v)) { st.lang = a.v; return true; }
      if (a.a === 'kick') { if (!st.seats[a.i]?.bot) return false; st.seats.splice(a.i, 1); if (!st.seats.some((s) => s.bot)) st.local = false; return true; }
      if (a.a === 'local' || a.a === 'teams') {
        // party mode on one screen: the seats become teams
        const names = a.names.map((n) => String(n).trim().slice(0, 20)).filter(Boolean).slice(0, 4);
        if (names.length < 2 || st.seats.filter((s) => !s.bot).length > 1) return false;
        st.local = true;
        st.seats = names.map((n, k) => ({ id: k ? 'team:' + k : st.host, name: n, bot: k > 0, score: 0 }));
        return true;
      }
      return false;
    },
    start(st, now) {
      st.seats.forEach((s) => { s.score = 0; s.out = false; });
      st.round = 0;
      st.chat = [];
      st.winners = [];
      st.total = Math.ceil((st.seats.length * st.laps * (st.local ? 2 : 1)) / perRound(st));
      newRound(st, now);
    },
    act,
    leave(st, i, now) {
      st.seats[i].out = true;
      say(st, { who: -1, text: st.seats[i].name, k: 'sys', to: -2 });
      const left = st.seats.filter((s) => !s.out).length;
      if (left < 2) { finish(st); return; }
      if (st.drawers.includes(i)) {
        st.drawers = st.drawers.filter((d) => d !== i);
        if (!st.drawers.length) { if (st.stage === 'draw') reveal(st, now); else st.until = now; }
      } else if (st.stage === 'draw' && st.guessed.length >= guessers(st).filter((g) => g !== i).length) reveal(st, now);
    },
    tick(st, now) {
      if (now < st.until) {
        // hints: a letter at half time, another at three quarters
        if (st.stage === 'draw' && !st.local) {
          const w = wordOf(st), f = (now - st.started) / (st.secs * 1000);
          const want = w.length >= 5 ? (f > 0.75 ? 2 : f > 0.5 ? 1 : 0) : f > 0.66 ? 1 : 0;
          if (st.hints.length < want) {
            const free = [...w].map((c, k) => (c !== ' ' && c !== '-' && !st.hints.includes(k) ? k : -1)).filter((k) => k >= 0);
            if (free.length > 1) { st.hints.push(free[Math.floor(Math.random() * free.length)]); return true; }
          }
        }
        return false;
      }
      if (st.stage === 'pick') { if (st.drawers.length) pick(st, 0, now); else newRound(st, now); return true; }
      if (st.stage === 'draw') { reveal(st, now); return true; }
      newRound(st, now);
      return true;
    },
  };
}
