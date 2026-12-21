/**
 * «Колонка» — the classic rhythm game at the room speaker, with the original songs.
 * Song list: the first 9 songs open one per golden cassette, the rest by total points.
 * Lanes D F J K (or tap the lanes). Modes: normal / fast / turbo (more points).
 * Versus: whoever starts a song online opens a 20 s window; everyone who starts the same
 * song + mode in it shares a live scoreboard (1 Hz status, no per-note traffic).
 */
import { Audio } from '@/engine/Audio';
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';
import { tapesN, TAPE_IDS } from '@/game/tapes';
import { SONGS, type Song } from './songs';
import { hitScore, makeChart, rankOf, type Built, type Hit } from './chart';
import './style.css';
import { setRich } from '@/ui/rich';
import { lobbyRows, type EvStart, type Lobby } from '@/game/events';

export const LANE_COLORS = ['#ff5a5a', '#5b8fd9', '#f2d14a', '#5bd98f'];
const LANE_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
const VOL = 1.35;
const MODES = [{ k: 'rh.m0', sp: 1, mul: 1 }, { k: 'rh.m1', sp: 1.3, mul: 1.3 }, { k: 'rh.m2', sp: 1.6, mul: 1.7 }] as const;
const TAPE_SONGS = 9;
const UNL = [0, 0, 0, 0, 0, 0, 0, 0, 0, 160000, 210000, 750000, 270000, 330000, 80000, 400000, 480000, 560000, 110000, 650000, 980000, 1120000, 860000, 1300000, 1800000];
const ORD = [...Array(SONGS.length).keys()].map((i) => i).sort((a, b) => (a < TAPE_SONGS || b < TAPE_SONGS ? a - b : UNL[a] - UNL[b]));
const TAPE_BONUS = 25000;
// FT = seconds a note takes to fall to the hit line: short fall + tall board = wide gaps between notes (no mush)
const CW = 360, CH = 540, HY = 468, LW = CW / 4, FT = 0.9;
const RACE = 'rh.race';

type Rec = Record<string, { sc: number; r: string; m: number }>;
const recs = (): Rec => Save.get('rec.rh', {});
const best = (i: number) => recs()[i]?.sc ?? 0;
const points = () => SONGS.reduce((a, _, i) => a + best(i), 0) + tapesN() * TAPE_BONUS;
const unlocked = (i: number) => (i < TAPE_SONGS ? i < 1 + tapesN() : points() >= UNL[i]);
const stars = (d: number) => (d > 5 ? '★★★★★💀' : '★'.repeat(d) + '☆'.repeat(Math.max(0, 5 - d)));
const mf = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export interface RhythmHooks {
  /** A lane was pressed (flash the floor pad). */
  lane?(l: number): void;
  /** Kick envelope 0..1 every frame while playing (speaker pulse). */
  beat?(lv: number): void;
  /** A note flies out of the speaker (hit or big kick). */
  fly?(l: number, small: boolean): void;
  /** A song was finished. */
  done?(rank: string, score: number): void;
}

/** Duel payload: song index + mode. */
interface Duel { i: number; m: number }

export function rhythm(ctx: WorldContext, hooks: RhythmHooks = {}, duelStart?: EvStart): Minigame {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const root = el('div', 'rh');
  const bg = el('div', 'rh-bg');
  const sel = el('div', 'rh-sel');
  const panel = el('div', 'rh-panel');
  const cv = el('canvas');
  cv.width = CW * 2; cv.height = CH * 2;
  const board = el('div', 'rh-board');
  panel.append(cv);
  root.append(bg, sel, panel, board);
  const X = cv.getContext('2d')!;

  let mode: 'select' | 'play' | 'res' = 'select';
  let cur = Math.max(0, Math.min(SONGS.length - 1, Save.get('rh.sel', 0)));
  if (!unlocked(cur)) cur = 0;
  let md = Math.min(MODES.length - 1, Save.get('rh.mode', 0));
  let autoRe = Save.get('rh.autoRe', false);
  // ---- play state ----
  let song: Song = SONGS[0], B: Built | null = null, chart: Hit[] = [], sp = 0.1, len = 0;
  let t0 = 0, next = 0, step = 0, timer = 0;
  let sc = 0, cb = 0, mx = 0, hit = 0, per = 0, miss = 0, hp = 100;
  const fl = [0, 0, 0, 0];
  let pops: { l: number; t: number; g: boolean; txt: string }[] = [];
  let kicks: number[] = [];
  let res: { ok: boolean; acc: number; rank: string; rec: boolean } | null = null;
  let restart = false;
  // ---- audio ----
  let A = Audio.ctx;
  let bus: GainNode | null = null, noise: AudioBuffer | null = null;
  const ensureBus = () => {
    if (!A) return null;
    if (!bus) {
      bus = A.createGain();
      bus.gain.value = VOL * Save.get('vol', 0.8);
      // louder than before (user: too quiet), a soft compressor keeps the peaks from clipping
      const comp = A.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      bus.connect(comp).connect(A.destination);
      noise = A.createBuffer(1, A.sampleRate, A.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return bus;
  };
  const o = (tm: number, type: OscillatorType, f: number, f2: number, dur: number, g: number, lp = 0) => {
    if (!A || !bus) return;
    const O = A.createOscillator(), G = A.createGain();
    O.type = type;
    O.frequency.setValueAtTime(f, tm);
    if (f2) O.frequency.exponentialRampToValueAtTime(f2, tm + dur);
    G.gain.setValueAtTime(0.0001, tm);
    G.gain.exponentialRampToValueAtTime(g, tm + Math.min(0.02, dur * 0.3));
    G.gain.exponentialRampToValueAtTime(0.0001, tm + dur);
    if (lp) { const F = A.createBiquadFilter(); F.type = 'lowpass'; F.frequency.value = lp; O.connect(F).connect(G); } else O.connect(G);
    G.connect(bus);
    O.start(tm);
    O.stop(tm + dur + 0.05);
  };
  const nn = (tm: number, dur: number, type: BiquadFilterType, f: number, g: number) => {
    if (!A || !bus || !noise) return;
    const s = A.createBufferSource();
    s.buffer = noise;
    const F = A.createBiquadFilter();
    F.type = type; F.frequency.value = f;
    const G = A.createGain();
    G.gain.setValueAtTime(g, tm);
    G.gain.exponentialRampToValueAtTime(0.0001, tm + dur);
    s.connect(F).connect(G).connect(bus);
    s.start(tm, Math.random() * 0.5, dur + 0.05);
  };
  const chordAt = (s: number) => {
    let c = null;
    for (const x of B!.chs) { if (x.st <= s) c = x; else break; }
    return c;
  };
  // the band: drums, chords, bass and the notes too dense to play, on the audio clock
  const sched = () => {
    if (!A || !B || mode !== 'play') return;
    const S = song, end = t0 + B.len * sp;
    while (next < A.currentTime + 0.15 && next < end) {
      const s = step % S.k.length, tm = next, intro = step < B.intro, outro = step >= B.len - 16;
      const c = intro ? B.chs[0] : chordAt(step), chg = !!c && c.st === step;
      if (S.k[s] === '1' && !outro) { o(tm, 'sine', 150, 42, 0.32, intro ? 0.35 : 0.6); kicks.push(tm); }
      else if (intro && s % 4 === 0 && step >= 16) { o(tm, 'sine', 120, 40, 0.2, 0.25); kicks.push(tm); }
      if (!intro && S.s[s] === '1' && !outro) { nn(tm, 0.16, 'bandpass', 1800, 0.24); o(tm, 'triangle', 220, 160, 0.08, 0.07); }
      if (S.h[s] === '1' && !outro) nn(tm, 0.035, 'highpass', 7000, intro ? 0.03 : 0.06);
      if (c && (chg || s === 0)) {
        const L = sp * 8;
        for (const v of c.c) { o(tm, 'triangle', mf(S.root + 12 + v + c.tr), 0, L * 1.6, 0.035, 900); o(tm, 'sine', mf(S.root + 24 + v + c.tr) * 1.003, 0, L * 1.4, 0.012); }
      }
      if (c && !intro && (chg || s % 8 === 0)) o(tm, S.bs, mf(S.root + c.c[0] + c.tr - 12 + (c.c[0] < -4 ? 12 : 0)), 0, sp * 5, 0.15, 320);
      if (outro && step === B.len - 16) {
        const cf = chordAt(step - 1);
        if (cf) for (const v of cf.c) o(tm, 'triangle', mf(S.root + 12 + v + cf.tr), 0, sp * 14, 0.05, 1200);
        o(tm, 'sine', 150, 42, 0.5, 0.6);
      }
      for (const n of B.notes) if (n.st === step && n.auto) o(tm, S.ld, mf(n.m), 0, Math.max(0.12, n.len * sp * 0.9), 0.035, 2400);
      next += sp;
      step++;
    }
  };
  const silence = () => {
    if (!A || !bus) return;
    bus.gain.cancelScheduledValues(A.currentTime);
    bus.gain.setValueAtTime(0, A.currentTime);
  };

  // ---- versus ----
  let raceStart = 0, sendT = 0;
  /** in a duel (invited, same start for everyone): no auto-restart, combo attacks fog the rivals' boards */
  let duel = false, fog = 0, lobby: Lobby | null = null;
  const FOG_EVERY = 25, FOG_T = 3;
  const racers = new Map<string, { name: string; sc: number; acc: number; hp: number; done: number }>();
  const joinRace = () => {
    racers.clear();
    raceStart = 0;
    if (!ctx.net.online) return;
    const r = ctx.shared.get<{ i: number; m: number; at: number } | null>(RACE, null);
    if (r && r.i === cur && r.m === md && Date.now() - r.at < 20000) raceStart = r.at;
    else {
      raceStart = Date.now();
      ctx.shared.set(RACE, { i: cur, m: md, at: raceStart });
      ctx.net.event('rh.open', { i: cur, m: md });
    }
  };
  const status = (done = 0) => {
    if (!ctx.net.online || !raceStart) return;
    const tot = chart.length || 1;
    ctx.net.event('rh.st', { s: raceStart, sc, acc: Math.round((hit / tot) * 100), hp: Math.max(0, Math.round(hp)), done });
  };
  const offs = [
    ctx.net.onEvent('rh.st', (d, from) => {
      const v = d as { s: number; sc: number; acc: number; hp: number; done: number };
      if (v.s !== raceStart || !raceStart) return;
      racers.set(from, { name: ctx.net.nameOf(from), sc: v.sc, acc: v.acc, hp: v.hp, done: v.done });
      drawBoard();
    }),
    ctx.net.onEvent('rh.atk', (d, from) => {
      if (from === ctx.net.myId || !duel || (d as { s: number }).s !== raceStart || mode !== 'play') return;
      fog = FOG_T;
      ctx.hud.toast(t('rh.fogged', { p: ctx.net.nameOf(from) }));
    }),
    ctx.net.onEvent('rh.open', (d, from) => {
      if (from === ctx.net.myId) return;
      const v = d as { i: number; m: number };
      ctx.hud.toast(t('rh.raceOpen', { p: ctx.net.nameOf(from), s: SONGS[v.i]?.n ?? '' }), false, 5000);
      if (mode === 'select') renderSel();
    }),
  ];
  const drawBoard = () => {
    if (racers.size < 2 || mode === 'select') { board.hidden = true; return; }
    board.hidden = false;
    board.replaceChildren(el('b', '', t('rh.race')));
    [...racers.entries()].sort((a, b) => b[1].sc - a[1].sc).forEach(([id, r], i) => {
      const row = el('div', id === ctx.net.myId ? 'me' : r.hp <= 0 ? 'dead' : '');
      row.append(el('span', '', `${i + 1}. ${r.name}`), el('em', '', `${r.sc} · ${r.acc}%${r.done ? ' ✓' : ''}`));
      board.append(row);
    });
  };

  // ---- song select ----
  const pick = (i: number) => { cur = i; Save.set('rh.sel', i); ctx.sfx('ui'); renderSel(); };
  const move = (d: number) => pick(ORD[(ORD.indexOf(cur) + d + ORD.length) % ORD.length]);
  const setMode = (m: number) => { md = (m + MODES.length) % MODES.length; Save.set('rh.mode', md); ctx.sfx('ui'); renderSel(); };
  const lockTxt = (i: number) => (i < TAPE_SONGS ? t('rh.needTape') : t('rh.needPts', { n: UNL[i] }));
  const renderSel = () => {
    const S = SONGS[cur], lk = !unlocked(cur), r = recs()[cur];
    sel.style.setProperty('--sc', lk ? '#777' : S.col[1]);
    sel.style.setProperty('--sc0', lk ? '#222' : S.col[0]);
    const hd = el('div', 'rh-hd');
    const close = el('button', 'rh-x', t('rh.exit'));
    close.addEventListener('click', () => ctx.stopMinigame());
    hd.append(el('b', '', '🔊 ' + t('rh.title')), el('span', '', t('rh.tapes', { n: tapesN(), m: TAPE_IDS.length, p: points() })), close);
    const ls = el('div', 'rh-ls');
    ORD.forEach((k, pi) => {
      const T = SONGS[k], L = !unlocked(k), rr = recs()[k];
      const b = el('button', 'rh-it' + (k === cur ? ' on' : '') + (L ? ' lk' : ''));
      const tx = el('span', 'rh-t');
      tx.append(el('b', '', L ? '🔒 ???' : T.n), el('small', '', L ? lockTxt(k) : `${T.by} · ${stars(T.d)}`));
      b.append(el('span', 'rh-n', String(pi + 1)), tx, el('span', 'rh-r', !L && rr ? rr.r : ''));
      b.addEventListener('click', () => (k === cur ? begin() : pick(k)));
      ls.append(b);
    });
    const dt = el('div', 'rh-dt');
    const h3 = el('h3', '', lk ? '🔒 ???' : S.n);
    dt.append(h3, el('div', 'rh-by', lk ? lockTxt(cur) : `${S.by} · ${stars(S.d)}`));
    const mds = el('div', 'rh-md');
    MODES.forEach((m, k) => {
      const b = el('button', k === md ? 'on' : '', t(m.k) + (m.mul > 1 ? ' ×' + m.mul : ''));
      b.addEventListener('click', () => setMode(k));
      mds.append(b);
    });
    const ar = el('button', autoRe ? 'on' : '', t(autoRe ? 'rh.autoOn' : 'rh.autoOff'));
    ar.addEventListener('click', () => { autoRe = !autoRe; Save.set('rh.autoRe', autoRe); ctx.sfx('ui'); renderSel(); });
    const mds2 = el('div', 'rh-md');
    mds2.append(ar);
    dt.append(mds, mds2);
    if (!lk) dt.append(el('div', 'rh-pb', r ? t('rh.best', { n: r.sc, r: r.r, m: t(MODES[r.m]?.k ?? 'rh.m0') }) : t('rh.noBest')));
    const race = ctx.net.online ? ctx.shared.get<{ i: number; m: number; at: number } | null>(RACE, null) : null;
    if (race && Date.now() - race.at < 20000) dt.append(el('div', 'rh-vs', t('rh.raceHint', { s: SONGS[race.i].n, m: t(MODES[race.m].k) })));
    else if (ctx.net.online) dt.append(el('div', 'rh-vs dim', t('rh.raceInfo')));
    const go = el('button', 'rh-go', '▶ ' + t('rh.play'));
    go.disabled = lk;
    go.addEventListener('click', () => begin());
    dt.append(go);
    if (!lk && ctx.net.online && ctx.net.roster.length > 1) dt.append(duelBox());
    sel.replaceChildren(hd, el('div', 'rh-bd'), setRich(el('div', 'rh-ft'), ctx.input.touch ? t('rh.helpT') : t('rh.help')));
    sel.children[1].append(ls, dt);
    ls.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  /** «Дуэль»: invite players right from the song screen; the start comes to everyone at once. */
  const duelBox = (): HTMLElement => {
    const box = el('div', 'rh-duel');
    if (!lobby) {
      const b = el('button', 'rh-dbtn', t('rh.duel'));
      b.addEventListener('click', () => {
        const spec = { kind: 'rh', title: `${SONGS[cur].n} · ${t(MODES[md].k)}`, world: 'room', spot: { x: 0.2, z: -1.35, yaw: 0 }, data: { i: cur, m: md } satisfies Duel, intro: 7 };
        lobby = ctx.events.lobby(spec, () => { if (mode === 'select') renderSel(); });
        lobby.invite(lobby.others().map((p) => p.id));
        renderSel();
      });
      box.append(b, el('small', '', t('rh.duelHint')));
      return box;
    }
    const L = lobby;
    const list = el('div', 'ev-list');
    list.append(...lobbyRows(L));
    const go = el('button', 'rh-dbtn on', t('rh.duelGo'));
    go.addEventListener('click', () => { lobby = null; const e = L.start(); if (e.players.length > 1) beginDuel(e); else begin(); });
    const x = el('button', 'rh-dbtn', t('ev.cancel'));
    x.addEventListener('click', () => { L.cancel(); lobby = null; renderSel(); });
    box.append(list, go, x);
    return box;
  };
  const beginDuel = (e: EvStart) => {
    const d = e.data as Duel;
    if (!d || !SONGS[d.i]) return;
    cur = d.i; md = d.m;
    duel = true;
    raceStart = parseInt(e.id.split('.')[1] ?? '0', 36) || Date.now();
    racers.clear();
    for (const id of e.players) racers.set(id, { name: ctx.net.nameOf(id), sc: 0, acc: 0, hp: 100, done: 0 });
    begin(e.in);
  };
  const showSel = () => {
    if (duel) { duel = false; ctx.events.done(); }
    mode = 'select';
    hooks.beat?.(-1);
    clearInterval(timer);
    silence();
    sel.hidden = false;
    panel.hidden = true;
    board.hidden = true;
    renderSel();
  };

  // ---- play ----
  const begin = (delay = 0.6) => {
    if (!duel && !unlocked(cur)) { ctx.sfx('bad'); ctx.hud.toast('🔒 ' + lockTxt(cur)); return; }
    Audio.unlock();
    A = Audio.ctx;
    if (!ensureBus() || !A) return;
    const M = MODES[md];
    song = { ...SONGS[cur], bpm: SONGS[cur].bpm * M.sp };
    const r = makeChart(SONGS[cur], M.sp);
    chart = r.chart; B = r.built; sp = r.sp; len = B.len * sp;
    bus!.gain.cancelScheduledValues(A.currentTime);
    bus!.gain.setTargetAtTime(VOL * Save.get('vol', 0.8), A.currentTime, 0.02);
    t0 = A.currentTime + Math.max(0.6, delay); next = t0; step = 0; kicks = [];
    sc = 0; cb = 0; mx = 0; hit = 0; per = 0; miss = 0; hp = 100; pops = []; res = null;
    mode = 'play';
    sel.hidden = true;
    panel.hidden = false;
    clearInterval(timer);
    timer = window.setInterval(sched, 25);
    if (!restart && !duel) joinRace();
    restart = false;
    if (ctx.net.online) racers.set(ctx.net.myId, { name: ctx.net.nameOf(ctx.net.myId), sc: 0, acc: 0, hp: 100, done: 0 });
    drawBoard();
  };
  const press = (l: number) => {
    if (mode !== 'play' || !A) return;
    const tm = A.currentTime - t0;
    fl[l] = 1;
    hooks.lane?.(l);
    let b: Hit | null = null, bd = 0.15;
    for (const q of chart) if (q.l === l && !q.s) { const d = Math.abs(q.t - tm); if (d < bd) { bd = d; b = q; } }
    if (b) {
      b.s = 1;
      cb++; mx = Math.max(mx, cb); hit++;
      const pf = bd < 0.06;
      if (pf) per++;
      sc += hitScore(pf, cb, MODES[md].mul);
      hp = Math.min(100, hp + 2);
      if (duel && cb % FOG_EVERY === 0) { ctx.net.event('rh.atk', { s: raceStart }); pops.push({ l, t: 0, g: true, txt: t('rh.fogSent') }); }
      pops.push({ l, t: 0, g: pf, txt: t(pf ? 'rh.perfect' : 'rh.good') });
      const now = A.currentTime;
      o(now, song.ld, mf(b.m), 0, b.dur || 0.32, song.ld === 'sine' ? 0.16 : 0.1, 3200);
      o(now, 'sine', mf(b.m + 12), 0, 0.18, 0.03);
      hooks.fly?.(l, false);
    } else {
      cb = 0;
      if (autoRe && !duel) restart = true; else hp -= 3;
      o(A.currentTime, 'sawtooth', 140, 90, 0.1, 0.04);
    }
  };
  const finish = (ok: boolean) => {
    const tot = chart.length, acc = tot ? Math.round((hit / tot) * 100) : 0, rank = rankOf(ok, acc);
    mode = 'res';
    clearInterval(timer);
    if (!ok) silence();
    const prev = best(cur);
    if (ok && sc > prev) Save.update('rec.rh', {} as Rec, (r) => ({ ...r, [cur]: { sc, r: rank, m: md } }));
    if (ok) { void ctx.wallet.earn('rec.rhythm', sc); ctx.wallet.track('mini'); }
    // the angel outfit (was the melody game's) now comes from an A or S rank
    if (ok && (rank === 'S' || rank === 'A')) ctx.flag('ach.simon10', true);
    if (ok) ctx.flag('ach.song', true);
    res = { ok, acc, rank, rec: ok && sc > prev };
    if (duel) { duel = false; ctx.events.done(); }
    status(1);
    hooks.done?.(rank, sc);
    ctx.sfx(ok ? 'win' : 'over');
  };

  // ---- drawing (classic layout) ----
  const draw = (dt: number) => {
    const c = X;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, CW, CH);
    const tm = A ? A.currentTime - t0 : 0;
    const g2 = c.createLinearGradient(0, 0, 0, CH);
    g2.addColorStop(0, song.col[0]); g2.addColorStop(1, 'rgba(8,6,16,.96)');
    c.fillStyle = g2; c.fillRect(0, 0, CW, CH);
    let lv = 0;
    if (A) {
      const now = A.currentTime;
      while (kicks.length > 1 && kicks[1] <= now) kicks.shift();
      lv = kicks.length && kicks[0] <= now ? Math.exp(-(now - kicks[0]) * 7) : 0;
    }
    if (mode === 'play') { hooks.beat?.(lv); if (lv > 0.95 && Math.random() < 0.5) hooks.fly?.((Math.random() * 4) | 0, true); }
    for (let i = 0; i < 4; i++) { fl[i] = Math.max(0, fl[i] - dt * 5); c.fillStyle = `rgba(255,255,255,${0.035 + fl[i] * 0.18})`; c.fillRect(i * LW + 3, 0, LW - 6, CH); }
    // bars and beats, so the rhythm is visible
    const beat = sp * 4, first = Math.ceil((tm - 0.2) / beat);
    for (let bi = first; bi < first + 8; bi++) {
      const y = HY - ((bi * beat - tm) / FT) * HY;
      if (y < -5 || y > CH) continue;
      const bar = bi % 4 === 0;
      c.fillStyle = bar ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.08)';
      c.fillRect(0, y, CW, bar ? 2 : 1);
    }
    c.strokeStyle = `rgba(255,255,255,${0.35 + lv * 0.5})`; c.lineWidth = 3 + lv * 3;
    c.beginPath(); c.moveTo(0, HY); c.lineTo(CW, HY); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const q of chart) {
      if (q.s === 1) continue;
      const y = HY - ((q.t - tm) / FT) * HY;
      if (y < -30 || y > CH + 20) continue;
      const x = q.l * LW + LW / 2;
      c.globalAlpha = q.s === -1 ? 0.25 : 1;
      c.shadowColor = LANE_COLORS[q.l]; c.shadowBlur = q.s ? 0 : 16; c.fillStyle = LANE_COLORS[q.l];
      c.beginPath(); c.ellipse(x - 5, y + 6, 11, 8, -0.4, 0, 7); c.fill();
      c.fillRect(x + 4, y - 26, 4, 32);
      c.beginPath(); c.moveTo(x + 8, y - 26); c.quadraticCurveTo(x + 22, y - 18, x + 18, y - 6); c.quadraticCurveTo(x + 16, y - 16, x + 8, y - 16); c.fill();
      c.globalAlpha = 1; c.shadowBlur = 0;
    }
    if (fog > 0) { // rival's combo attack: the top of the board is covered, notes show up late
      fog = Math.max(0, fog - dt);
      const k = Math.min(1, fog * 2, (FOG_T - fog) * 4);
      const fg = c.createLinearGradient(0, 0, 0, HY * 0.72);
      fg.addColorStop(0, song.col[0]); fg.addColorStop(0.75, song.col[0]); fg.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = 0.97 * k; c.fillStyle = fg; c.fillRect(0, 0, CW, HY * 0.72); c.globalAlpha = 1;
    }
    for (let j = 0; j < 4; j++) {
      c.strokeStyle = LANE_COLORS[j]; c.lineWidth = fl[j] > 0.1 ? 6 : 3;
      c.beginPath(); c.arc(j * LW + LW / 2, HY, 22 + lv * 3, 0, 6.3); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.55)'; c.font = '700 13px system-ui';
      c.fillText(ctx.input.touch ? '' : 'DFJK'[j], j * LW + LW / 2, HY + 40);
    }
    pops = pops.filter((p) => (p.t += dt) < 0.45);
    for (const p of pops) {
      const k = p.t / 0.45;
      c.globalAlpha = 1 - k; c.strokeStyle = p.g ? '#fff' : LANE_COLORS[p.l]; c.lineWidth = 4;
      c.beginPath(); c.arc(p.l * LW + LW / 2, HY, 22 + k * 60, 0, 6.3); c.stroke();
      c.fillStyle = p.g ? '#fff' : LANE_COLORS[p.l]; c.font = '700 13px system-ui';
      c.fillText(p.txt, p.l * LW + LW / 2, HY - 40 - k * 30);
      c.globalAlpha = 1;
    }
    c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = '700 22px system-ui,sans-serif'; c.fillText(String(sc), 12, 26);
    c.font = '11px system-ui'; c.fillStyle = 'rgba(255,255,255,.7)';
    c.fillText('♪ ' + song.n + (md ? ' · ' + t(MODES[md].k) : ''), 12, 46);
    c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(CW - 110, 14, 98, 8);
    c.fillStyle = hp < 25 ? '#ff5a5a' : '#5be3a8'; c.fillRect(CW - 110, 14, (98 * Math.max(0, hp)) / 100, 8);
    const prog = Math.max(0, Math.min(1, tm / (len || 1)));
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(CW - 110, 28, 98, 4);
    c.fillStyle = '#fff'; c.fillRect(CW - 110, 28, 98 * prog, 4);
    c.textAlign = 'center';
    if (cb >= 5) { c.font = '800 34px system-ui,sans-serif'; c.fillStyle = song.col[1]; c.globalAlpha = 0.85; c.fillText(cb + '×', CW / 2, CH / 2 - 40); c.globalAlpha = 1; }
    if (mode === 'play' && tm < 0) { c.font = '700 30px system-ui'; c.fillStyle = '#fff'; c.fillText(tm < -0.7 ? String(Math.ceil(-tm - 0.6)) : t('rh.ready'), CW / 2, CH / 2); }
    if (mode === 'res' && res) {
      c.fillStyle = 'rgba(8,6,16,.78)'; c.fillRect(0, 0, CW, CH);
      c.fillStyle = res.ok ? song.col[1] : '#ff5a5a'; c.font = '800 72px system-ui'; c.fillText(res.rank, CW / 2, CH / 2 - 70);
      c.font = '700 24px system-ui'; c.fillStyle = '#fff'; c.fillText(t(res.ok ? 'rh.passed' : 'rh.failed'), CW / 2, CH / 2 - 10);
      c.font = '600 18px system-ui'; c.fillText(t('rh.pts', { n: sc }) + (res.rec ? ' · ' + t('rh.record') : ''), CW / 2, CH / 2 + 22);
      c.font = '14px system-ui'; c.fillStyle = '#cfc6ee';
      c.fillText(t('rh.stats', { a: res.acc, p: per, c: mx }), CW / 2, CH / 2 + 50);
      c.fillStyle = '#b9acd8'; c.fillText(t('rh.resHelp'), CW / 2, CH / 2 + 84);
    }
  };

  let raf = 0, last = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (mode === 'select') return;
    if (mode === 'play' && A) {
      sched();
      const tm = A.currentTime - t0;
      for (const q of chart) if (!q.s && tm > q.t + 0.15) { q.s = -1; cb = 0; miss++; if (autoRe && !duel) restart = true; else hp -= 6; }
      if (restart) {
        silence();
        o(A.currentTime, 'sawtooth', 160, 70, 0.25, 0.06);
        ctx.hud.toast('↺ ' + t('rh.again'), false, 1200);
        begin();
        return;
      }
      if (hp <= 0) finish(false);
      else if (tm > len + 0.3) finish(true);
      if ((sendT += dt) > 1) {
        sendT = 0;
        status();
        if (ctx.net.online && raceStart) { racers.set(ctx.net.myId, { name: ctx.net.nameOf(ctx.net.myId), sc, acc: Math.round((hit / (chart.length || 1)) * 100), hp, done: 0 }); drawBoard(); }
      }
    }
    draw(dt);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    const c = e.code;
    const lane = LANE_KEYS.indexOf(c);
    let h = true;
    if (mode === 'play') {
      if (lane >= 0) { if (!e.repeat) press(lane); }
      else if (c === 'Escape' || c === 'KeyQ') showSel();
      else h = false;
    } else if (mode === 'res') {
      if (c === 'KeyE' || c === 'Enter' || c === 'Space') showSel();
      else if (c === 'KeyR') begin();
      else if (c === 'Escape' || c === 'KeyQ') ctx.stopMinigame();
      else h = lane >= 0;
    } else {
      if (c === 'ArrowUp' || c === 'KeyW') move(-1);
      else if (c === 'ArrowDown' || c === 'KeyS') move(1);
      else if (c === 'ArrowLeft' || c === 'KeyA') setMode(md - 1);
      else if (c === 'ArrowRight' || c === 'KeyD') setMode(md + 1);
      else if (c === 'KeyE' || c === 'Enter' || c === 'Space') begin();
      else if (c === 'Escape' || c === 'KeyQ') ctx.stopMinigame();
      else h = false;
    }
    if (h) { e.preventDefault(); e.stopPropagation(); }
  };
  const block = (e: Event) => e.stopPropagation();
  cv.addEventListener('pointerdown', (e) => {
    if (mode === 'res') { showSel(); return; }
    const r = cv.getBoundingClientRect();
    press(Math.max(0, Math.min(3, Math.floor(((e.clientX - r.left) / r.width) * 4))));
  });

  return {
    id: 'rhythm',
    music: null,
    start() {
      ctx.input.unlock();
      ctx.input.blocked = true;
      ctx.hud.prompt(null);
      document.body.append(root);
      for (const ev of ['pointerdown', 'mousedown', 'click', 'wheel']) root.addEventListener(ev, block);
      addEventListener('keydown', onKey, true);
      showSel();
      if (duelStart) beginDuel(duelStart);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    action: () => true,
    stop() {
      lobby?.cancel();
      if (duel) ctx.events.done();
      cancelAnimationFrame(raf);
      clearInterval(timer);
      silence();
      bus?.disconnect();
      removeEventListener('keydown', onKey, true);
      offs.forEach((f) => f());
      hooks.beat?.(-1);
      ctx.input.blocked = false;
      ctx.input.lock();
      root.remove();
    },
  };
}
