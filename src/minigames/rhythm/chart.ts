/**
 * Pure chart builder (no DOM/audio), ported from the classic rhythm module:
 * the song's real melody repeated 2–4 times with chord-arpeggio bridges in between,
 * lanes assigned by pitch rank, notes closer than the difficulty gap are played by the band.
 */
import type { Song } from './songs';

export const INTRO = 32;
export interface Note { st: number; m: number; len: number; base: number; auto?: boolean }
export interface ChordEv { st: number; c: number[]; tr: number }
export interface Built { notes: Note[]; chs: ChordEv[]; len: number; lo: number; hi: number; intro: number }
export interface Hit { t: number; l: number; m: number; s: 0 | 1 | -1; dur: number; j?: 1 }

const PAT = [
  { q: [0, 1, 2, 1], r: [2] },
  { q: [2, 0, 1, 2, 3, 1], r: [4, 2, 2, 4, 2, 2] },
  { q: [0, 2, 1, 3, 2, 1, 0, 2], r: [2, 2, 2, 2, 2, 2, 1, 3] },
];

const cache = new WeakMap<Song, Built>();
export function build(S: Song): Built {
  const c = cache.get(S);
  if (c) return c;
  const notes: Note[] = [], chs: ChordEv[] = [];
  const intro = S.bar === 12 ? 36 : INTRO;
  let pos = intro, lo = 200, hi = 0, ML = 0;
  for (const n of S.mel) { ML += n[1]; if (n[0]) { lo = Math.min(lo, n[0]); hi = Math.max(hi, n[0]); } }
  const sp = 60 / S.bpm / 4;
  const nA = Math.max(2, Math.min(4, Math.round(75 / (ML * sp * 1.35))));
  const chLoop = (len: number, tr: number) => {
    let q = pos;
    while (q < pos + len) for (const ch of S.ch) { if (q < pos + len) chs.push({ st: q, c: ch[1], tr }); q += ch[0]; }
  };
  const addMel = (mel: number[][], tr: number) => {
    let p = pos, L = 0;
    for (const n of mel) L += n[1];
    chLoop(L, tr);
    for (const n of mel) { if (n[0]) notes.push({ st: p, m: n[0] + tr, len: n[1], base: n[0] }); p += n[1]; }
    pos += L;
  };
  const addB = (len: number, tr: number, oct: number, pi: number) => {
    const st0 = pos;
    chLoop(len, tr);
    const cs = chs.filter((x) => x.st >= st0 && x.st < st0 + len), P = PAT[pi % PAT.length], mid = Math.round((lo + hi) / 2);
    let q = st0, k = 0;
    while (q < st0 + len) {
      let ch: ChordEv | null = null;
      for (const x of cs) if (x.st <= q) ch = x;
      if (!ch) { q++; continue; }
      const tn = ch.c.slice().sort((a, b) => a - b), ix = P.q[k % P.q.length];
      let d = P.r[k % P.r.length];
      let m = S.root + 12 + tn[ix % tn.length] + (ix >= tn.length ? 12 : 0);
      while (m < mid - 7) m += 12;
      while (m > mid + 9) m -= 12;
      m += oct;
      if (q + d > st0 + len) d = st0 + len - q;
      // a breath every 4th phrase
      if (!(k % P.q.length === P.q.length - 1 && Math.floor(k / P.q.length) % 4 === 3)) notes.push({ st: q, m: m + tr, len: d, base: m });
      q += d;
      k++;
    }
    pos = st0 + len;
  };
  const bl = S.bar === 12 ? 48 : Math.max(32, Math.min(64, Math.round(ML / 32) * 16)), trs = S.tr ?? [0];
  for (let a = 0; a < nA; a++) {
    addMel(S.mel, trs[a % trs.length] || 0);
    if (a < nA - 1) {
      if (a === 0 && S.bsec) addMel(S.bsec, 0);
      else addB(bl, trs[a % trs.length] || 0, a % 2 ? 12 : 0, a + (S.d || 1));
    }
  }
  const b = { notes, chs, len: pos + 16, lo, hi, intro };
  cache.set(S, b);
  return b;
}

/** Gap between playable notes by difficulty (seconds); faster modes thin the chart a little. */
const GAP = [0.24, 0.22, 0.21, 0.14, 0.11, 0.075];
export function makeChart(S: Song, speed: number): { chart: Hit[]; built: Built; sp: number } {
  const B = build(S), bpm = S.bpm * speed, sp = 60 / bpm / 4;
  const gap = GAP[S.d - 1] * (speed > 1 ? Math.pow(1 / speed, 0.65) : 1);
  const P: number[] = [];
  for (const n of B.notes) if (!P.includes(n.base)) P.push(n.base);
  P.sort((a, b) => a - b);
  const ch: Hit[] = [];
  let last = -9, lastL = -1;
  B.notes.forEach((n, i) => {
    const t = n.st * sp;
    let lane = Math.min(3, Math.floor((P.indexOf(n.base) / P.length) * 4));
    const prev = B.notes[i - 1];
    // never ask for the same lane twice when the pitch moves
    if (prev && lane === lastL && n.base !== prev.base) lane = n.base > prev.base ? Math.min(3, lane + 1) : Math.max(0, lane - 1);
    if (t - last < gap) { n.auto = true; return; }
    n.auto = false;
    last = t;
    lastL = lane;
    ch.push({ t, l: lane, m: n.m, s: 0, dur: Math.max(0.14, Math.min(1.1, n.len * sp * 0.95)) });
  });
  // hard songs: chord "jumps" (two lanes at once) on chord changes
  if (S.d >= 4) {
    for (const c of B.chs) {
      if (c.st < B.intro) continue;
      const tt = c.st * sp;
      const hit = ch.find((q) => Math.abs(q.t - tt) < 0.03);
      if (hit && !hit.j) { ch.push({ t: tt, l: (hit.l + 2) % 4, m: S.root + 24 + c.c[0] + c.tr, s: 0, dur: 0.3, j: 1 }); hit.j = 1; }
    }
    ch.sort((a, b) => a.t - b.t);
  }
  return { chart: ch, built: B, sp };
}

/** Score for one hit (classic formula). */
export const hitScore = (perfect: boolean, combo: number, k: number) => Math.round((perfect ? 300 : 150) * (1 + Math.min(3, Math.floor(combo / 10) * 0.5)) * k);
export const rankOf = (ok: boolean, acc: number) => (!ok ? '—' : acc >= 95 ? 'S' : acc >= 85 ? 'A' : acc >= 70 ? 'B' : 'C');
