/**
 * «Объяснялки» — explain words without saying them (pure rules, run by the table master).
 * Online: the explainer types clues (a clue that contains the word or its root is blocked), the guessers type
 * answers and the game checks them. Teams (4+ players) or everyone for themselves (explainer and guesser both
 * score). Harder words are worth more, a skip costs a point, three in a row give a bonus point.
 * When the time runs out the word on the table becomes the «last word»: anyone but the explainer may grab it.
 * One screen (party mode): teams on one device, the explainer talks out loud and taps ✓ / skip.
 */
import type { Lang } from '@/i18n';
import { rid, shuffle, type PRules, type PSeat, type PState } from '../table';
import { judge, leaks } from '../shell';
import { pool, word } from '../words';

export interface ASeat extends PSeat { team: number; pts: number }
export interface ATeam { name: string; score: number; next: number }
export interface ALine { who: number; text: string; k: 'g' | 'close' | 'ok' | 'sys' | 'in' | 'clue' | 'block'; to?: number; n: number }
export interface Alias extends PState {
  seats: ASeat[];
  lang: Lang;
  secs: number;
  goal: number;
  diff: 0 | 1 | 2 | 3;
  skipPen: boolean;
  mode: 'teams' | 'solo';
  teams: ATeam[];
  turnTeam: number;
  explainer: number;
  stage: 'ready' | 'play' | 'last' | 'sum';
  word: number;
  deck: number[];
  streak: number;
  turnWords: { w: number; ok: number }[];
  chat: ALine[];
  chatN: number;
  until: number;
  turnN: number;
  /** Turns started this cycle: the game only ends when every team had the same number of turns. */
  cycle: number;
  winners: number[];
}
export type AAct =
  | { a: 'go' } | { a: 'clue'; text: string } | { a: 'guess'; text: string } | { a: 'skip' } | { a: 'ok' } | { a: 'last'; team: number }
  | { a: 'start' } | { a: 'kick'; i: number } | { a: 'secs'; v: number } | { a: 'goal'; v: number } | { a: 'diff'; v: number }
  | { a: 'pen'; v: boolean } | { a: 'mode'; v: 'teams' | 'solo' } | { a: 'swap'; i: number } | { a: 'lang'; v: Lang }
  | { a: 'local'; names: string[] } | { a: 'teams'; names: string[] };

const READY_MS = 12000;
const LAST_MS = 12000;
const SUM_MS = 6000;
export const LOCAL_LAST_MS = 60000;

const say = (st: Alias, l: Omit<ALine, 'n'>) => { st.chat.push({ ...l, n: ++st.chatN }); if (st.chat.length > 40) st.chat.shift(); };
export const wordOf = (st: Alias) => (st.word >= 0 ? word(st.word, st.lang) : null);
export const canTeams = (st: Alias) => st.seats.filter((s) => !s.bot).length >= 4;
/** Who may guess the current word. */
export function mayGuess(st: Alias, i: number): boolean {
  const s = st.seats[i];
  if (!s || s.out || i === st.explainer) return false;
  if (st.stage === 'last') return true;
  return st.mode === 'solo' || s.team === st.turnTeam;
}

export function lobby(id: string, name: string, lang: Lang): Alias {
  return {
    rev: 0, now: 0, match: rid(), phase: 'lobby', host: id, seats: [{ id, name, bot: false, team: 0, pts: 0 }],
    lang, secs: 60, goal: 25, diff: 0, skipPen: true, mode: 'solo', teams: [], turnTeam: 0, explainer: -1, stage: 'ready',
    word: -1, deck: [], streak: 0, turnWords: [], chat: [], chatN: 0, until: 0, turnN: 0, cycle: 0, winners: [],
  };
}

function nextWord(st: Alias): void {
  if (!st.deck.length) st.deck = shuffle(pool(false, st.diff));
  st.word = st.deck.pop()!;
}
function members(st: Alias, team: number): number[] {
  return st.seats.map((s, i) => (!s.out && s.team === team ? i : -1)).filter((i) => i >= 0);
}
function beginTurn(st: Alias, now: number): void {
  // skip teams that have nobody left
  for (let k = 0; k < st.teams.length && !st.local && !members(st, st.turnTeam).length; k++) st.turnTeam = (st.turnTeam + 1) % st.teams.length;
  const tm = st.teams[st.turnTeam];
  const ms = members(st, st.turnTeam);
  if (st.local) st.explainer = -1;
  else if (st.mode === 'teams') st.explainer = ms[tm.next++ % ms.length];
  else st.explainer = st.turnTeam;
  st.stage = 'ready';
  st.until = now + READY_MS;
  st.turnWords = [];
  st.streak = 0;
  st.word = -1;
  st.turnN++;
}
function score(st: Alias, team: number, n: number): void { st.teams[team].score = Math.max(-99, st.teams[team].score + n); }

/** A word was guessed (by seat `by`, or by `team` in party mode / last word). */
function got(st: Alias, team: number, by: number, now: number): void {
  const w = wordOf(st)!;
  const last = st.stage === 'last';
  let pts = w.d;
  if (!last) {
    st.streak++;
    if (st.streak % 3 === 0) { pts++; say(st, { who: -1, text: String(st.streak), k: 'sys' }); }
  }
  score(st, team, pts);
  // everyone for themselves: the explainer scores with the guesser (not for a grabbed last word)
  if (st.mode === 'solo' && !st.local && !last) score(st, st.turnTeam, pts);
  if (by >= 0) st.seats[by].pts += pts;
  if (st.explainer >= 0 && !last) st.seats[st.explainer].pts += pts;
  st.turnWords.push({ w: st.word, ok: 1 + team });
  if (by >= 0) say(st, { who: by, text: w.w, k: 'ok' });
  if (last) endTurn(st, now);
  else nextWord(st);
}
function endTurn(st: Alias, now: number): void {
  if (st.stage === 'last' && st.word >= 0 && !st.turnWords.some((x) => x.w === st.word)) st.turnWords.push({ w: st.word, ok: 0 });
  st.stage = 'sum';
  st.until = now + SUM_MS;
  st.cycle++;
}
function afterSum(st: Alias, now: number): void {
  const n = st.teams.length;
  const roundDone = st.cycle % n === 0;
  const top = Math.max(...st.teams.map((t) => t.score));
  if (roundDone && top >= st.goal) {
    st.phase = 'over';
    st.winners = st.teams.map((t, k) => (t.score === top ? k : -1)).filter((k) => k >= 0);
    return;
  }
  st.turnTeam = (st.turnTeam + 1) % n;
  beginTurn(st, now);
}

export function act(st: Alias, i: number, a: AAct, now: number): boolean {
  const exp = st.local || i === st.explainer;
  switch (a.a) {
    case 'go':
      if (st.stage !== 'ready' || !exp) return false;
      st.stage = 'play';
      st.until = now + st.secs * 1000;
      nextWord(st);
      return true;
    case 'skip': {
      if (st.stage !== 'play' || !exp) return false;
      st.turnWords.push({ w: st.word, ok: -1 });
      st.streak = 0;
      if (st.skipPen) score(st, st.turnTeam, -1);
      nextWord(st);
      return true;
    }
    case 'ok':
      if (!st.local || st.stage !== 'play') return false;
      got(st, st.turnTeam, -1, now);
      return true;
    case 'last':
      if (!st.local || st.stage !== 'last') return false;
      if (a.team >= 0 && a.team < st.teams.length) got(st, a.team, -1, now);
      else endTurn(st, now);
      return true;
    case 'clue': {
      if (st.local || i !== st.explainer || st.stage !== 'play') return false;
      const text = String(a.text ?? '').trim().slice(0, 80);
      const w = wordOf(st);
      if (!text || !w) return false;
      if (leaks(text, w.w)) { say(st, { who: i, text, k: 'block', to: i }); return true; }
      say(st, { who: i, text, k: 'clue' });
      return true;
    }
    case 'guess': {
      if (st.local || i < 0) return false;
      const text = String(a.text ?? '').trim().slice(0, 80);
      if (!text) return false;
      const w = wordOf(st);
      if ((st.stage !== 'play' && st.stage !== 'last') || !w || !mayGuess(st, i)) { say(st, { who: i, text, k: 'in' }); return true; }
      const j = judge(text, w.w);
      if (j === 'ok') { got(st, st.seats[i].team, i, now); return true; }
      say(st, { who: i, text, k: j === 'close' ? 'close' : 'g', to: j === 'close' ? i : undefined });
      return true;
    }
    default: return false;
  }
}

function buildTeams(st: Alias): void {
  if (st.local) {
    st.teams = st.seats.map((s) => ({ name: s.name, score: 0, next: 0 }));
    st.seats.forEach((s, k) => (s.team = k));
  } else if (st.mode === 'teams') {
    st.teams = [0, 1].map((k) => ({ name: '', score: 0, next: 0 }));
  } else {
    st.teams = st.seats.map((s) => ({ name: s.name, score: 0, next: 0 }));
    st.seats.forEach((s, k) => (s.team = k));
  }
}

export function makeRules(lang: () => Lang): PRules<Alias, AAct> {
  return {
    key: 'pg.alias',
    maxSeats: 10,
    lobby: (id, name) => lobby(id, name, lang()),
    canStart: (st) => st.seats.length >= 2 && (st.mode !== 'teams' || st.local || ([0, 1].every((k) => st.seats.filter((s) => s.team === k).length >= 2))),
    setup(st, a) {
      switch (a.a) {
        case 'secs': if (![45, 60, 90].includes(a.v)) return false; st.secs = a.v; return true;
        case 'goal': if (![15, 25, 40].includes(a.v)) return false; st.goal = a.v; return true;
        case 'diff': if (![0, 1, 2, 3].includes(a.v)) return false; st.diff = a.v as Alias['diff']; return true;
        case 'pen': st.skipPen = !!a.v; return true;
        case 'lang': if (!['ru', 'en', 'uk'].includes(a.v)) return false; st.lang = a.v; return true;
        case 'mode':
          if (a.v === 'teams' && !canTeams(st)) return false;
          st.mode = a.v;
          st.seats.forEach((s, k) => (s.team = a.v === 'teams' ? k % 2 : 0));
          return true;
        case 'swap': if (st.mode !== 'teams' || !st.seats[a.i]) return false; st.seats[a.i].team ^= 1; return true;
        case 'kick': if (!st.seats[a.i]?.bot) return false; st.seats.splice(a.i, 1); if (!st.seats.some((s) => s.bot)) st.local = false; return true;
        case 'local': case 'teams': {
          const names = a.names.map((n) => String(n).trim().slice(0, 20)).filter(Boolean).slice(0, 4);
          if (names.length < 2 || st.seats.filter((s) => !s.bot).length > 1) return false;
          st.local = true;
          st.mode = 'teams';
          st.seats = names.map((n, k) => ({ id: k ? 'team:' + k : st.host, name: n, bot: k > 0, team: k, pts: 0 }));
          return true;
        }
        default: return false;
      }
    },
    start(st, now) {
      // too few people for teams any more (someone left the lobby): everyone for themselves
      if (!st.local && st.mode === 'teams' && !canTeams(st)) st.mode = 'solo';
      st.seats.forEach((s) => { s.pts = 0; s.out = false; });
      buildTeams(st);
      st.deck = shuffle(pool(false, st.diff));
      st.chat = []; st.cycle = 0; st.turnN = 0; st.winners = [];
      st.turnTeam = 0;
      beginTurn(st, now);
    },
    act,
    leave(st, i, now) {
      st.seats[i].out = true;
      const left = st.seats.filter((s) => !s.out);
      if (left.length < 2 || (st.mode === 'teams' && [0, 1].some((k) => !members(st, k).length))) {
        st.phase = 'over';
        const top = Math.max(...st.teams.map((t, k) => (members(st, k).length ? t.score : -999)));
        st.winners = st.teams.map((t, k) => (members(st, k).length && t.score === top ? k : -1)).filter((k) => k >= 0);
        return;
      }
      if (i === st.explainer) endTurn(st, now);
    },
    tick(st, now) {
      if (now < st.until) return false;
      if (st.stage === 'ready') {
        // online: the explainer took too long, go anyway; one screen waits for the button
        if (st.local) { st.until = now + 3600_000; return false; }
        act(st, st.explainer, { a: 'go' }, now);
        return true;
      }
      if (st.stage === 'play') {
        st.stage = 'last';
        st.streak = 0;
        st.until = now + (st.local ? LOCAL_LAST_MS : LAST_MS);
        return true;
      }
      if (st.stage === 'last') { endTurn(st, now); return true; }
      afterSum(st, now);
      return true;
    },
  };
}
