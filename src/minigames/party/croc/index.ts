/**
 * «Каляки» mini-game shell: scores on the left, the paper in the middle (word line on top, crayons below
 * for the artists), guesses chat on the right.
 * Ink sync: the artist's points are buffered and sent ~8 times a second as `pg.croc.ink`
 * ({r: round, id, c, w, p: [x,y,…], s?: start}); undo / clear are events too. Clients ignore ink from
 * anyone who is not an artist of the current round, and their own echo.
 * `drawingGame(ctx, world)` is the factory the drawn world places on an easel.
 */
import { Save } from '@/engine/Save';
import { getLang, t } from '@/i18n';
import { gameData } from '@/game/games';
import type { EvStart } from '@/game/events';
import type { Minigame, WorldContext } from '@/game/types';
import { PartyTable } from '../table';
import { slider, holdInput, btn, chatBox, chips, defaultTeam, el, PCOL, Shell, teamsEditor } from '../shell';
import { word } from '../words';
import { guessers, isDrawer, makeRules, wordOf, type CAct, type Croc } from './rules';

const W = 800, H = 600;
const INKS = ['#2b1d3a', '#e8384f', '#ff9f2e', '#ffd23c', '#3bb85c', '#3a7bd5', '#9b46d0', '#ff7ac8', '#8a5a3a', '#fffaf0'];
const SIZES = [4, 9, 18, 34];
const FLUSH = 0.12;

interface Stroke { by: string; c: number; w: number; p: number[] }
interface Ink { r: number; m: string; id?: string; c?: number; w?: number; p?: number[]; s?: 1; undo?: string; clear?: 1 }

export function drawingGame(ctx: WorldContext, world: string, e?: EvStart): Minigame {
  const mp = !!e && e.players.length > 1, O = e ? gameData(e).o : {};
  const table = new PartyTable<Croc, CAct>(ctx, world, makeRules(getLang), e, (e ? [...(mp ? [] : [{ a: 'local', names: [defaultTeam(0), defaultTeam(1)] }]), { a: 'laps', v: +O.laps }, { a: 'secs', v: +O.secs }, { a: 'lang', v: O.lang }] : []) as CAct[]);
  let shell: Shell | null = null;
  const offs: (() => void)[] = [];
  let mode: 'lobby' | 'game' = 'lobby';
  let wrapEl: HTMLElement | null = null;

  // ---- paper ----
  const cv = el('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const strokes = new Map<string, Stroke>();
  const order: string[] = [];
  let inkRound = '';
  let color = 0, size = 1, sn = 0;
  let cur: { id: string; sent: number } | null = null;
  let flushT = 0;

  const clearPaper = () => { g.fillStyle = '#fffaf0'; g.fillRect(0, 0, W, H); };
  const seg = (s: Stroke, from: number) => {
    g.strokeStyle = INKS[s.c] ?? INKS[0];
    g.fillStyle = g.strokeStyle;
    g.lineWidth = s.w;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const p = s.p;
    if (p.length === 2 || (from === 0 && p.length >= 2 && from + 2 >= p.length)) { g.beginPath(); g.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); g.fill(); }
    g.beginPath();
    const k0 = Math.max(0, from - 2);
    g.moveTo(p[k0], p[k0 + 1]);
    for (let k = k0 + 2; k < p.length; k += 2) g.lineTo(p[k], p[k + 1]);
    g.stroke();
  };
  const redraw = () => { clearPaper(); for (const id of order) { const s = strokes.get(id); if (s) seg(s, 0); } };
  const wipe = () => { strokes.clear(); order.length = 0; clearPaper(); };
  const roundKey = (s: Croc | null) => (s ? s.match + ':' + s.round : '');

  const canDraw = () => {
    const s = table.state;
    return !!s && s.phase === 'play' && s.stage === 'draw' && isDrawer(s, table.mySeat());
  };
  const sendInk = (m: Omit<Ink, 'r' | 'm'>) => {
    const s = table.state;
    if (s) ctx.net.event('pg.croc.ink', { ...m, r: s.round, m: s.match });
  };
  const flush = () => {
    if (!cur) return;
    const s = strokes.get(cur.id);
    if (!s || s.p.length <= cur.sent) return;
    sendInk({ id: cur.id, c: s.c, w: s.w, p: s.p.slice(cur.sent), s: cur.sent === 0 ? 1 : undefined });
    cur.sent = s.p.length;
  };
  const toPaper = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
  };
  cv.addEventListener('pointerdown', (e) => {
    if (!canDraw()) return;
    cv.setPointerCapture(e.pointerId);
    const id = table.myId + ':' + ++sn;
    const [x, y] = toPaper(e);
    const s: Stroke = { by: table.myId, c: color, w: SIZES[size], p: [x, y] };
    strokes.set(id, s);
    order.push(id);
    cur = { id, sent: 0 };
    seg(s, 0);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!cur) return;
    const s = strokes.get(cur.id);
    if (!s) return;
    const [x, y] = toPaper(e);
    const n = s.p.length;
    if (Math.hypot(x - s.p[n - 2], y - s.p[n - 1]) < 3) return;
    s.p.push(x, y);
    seg(s, n);
    if (s.p.length - cur.sent > 120) flush();
  });
  const up = () => { flush(); cur = null; };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);

  offs.push(ctx.net.onEvent('pg.croc.ink', (d, from) => {
    const m = d as Ink, s = table.state;
    if (!s || from === table.myId || m.m !== s.match || m.r !== s.round) return;
    const i = s.seats.findIndex((x) => x.id === from);
    if (!s.local && !s.drawers.includes(i)) return;
    if (m.clear) { wipe(); return; }
    if (m.undo) { if (strokes.delete(m.undo)) { order.splice(order.indexOf(m.undo), 1); redraw(); } return; }
    if (!m.id || !Array.isArray(m.p)) return;
    let st = strokes.get(m.id);
    const pts = m.p.slice(0, 400).map((v) => Math.max(-50, Math.min(W + 50, Number(v) | 0)));
    if (!st) {
      st = { by: from, c: Math.max(0, Math.min(INKS.length - 1, m.c ?? 0)), w: Math.max(2, Math.min(40, m.w ?? 6)), p: [] };
      strokes.set(m.id, st);
      order.push(m.id);
    }
    const from0 = st.p.length;
    st.p.push(...pts);
    seg(st, from0);
  }));

  // ---- layout ----
  const scores = el('div', 'pg-scores');
  const info = el('div', 'pg-card');
  const wordLine = el('div', 'cr-word');
  const paperBox = el('div', 'cr-paper');
  const pickBox = el('div', 'cr-pick');
  const tools = el('div', 'cr-tools');
  const chat = el('div', 'pg-chat');
  const timer = el('div', 'pg-timer');
  const { box: sayBox, input } = chatBox(t('cr.guessPh'), (txt) => table.send({ a: 'guess', text: txt }));
  let peek = false, unveil = false;
  let lastStage = '', lastChat = 0, lastPhase = '', rewarded = '', lastGuessed = 0;

  paperBox.append(cv, pickBox);
  const buildTools = () => {
    tools.replaceChildren();
    INKS.forEach((c, k) => {
      const b = el('button', 'cr-col' + (k === color ? ' on' : ''));
      b.style.setProperty('--c', c);
      b.title = k === INKS.length - 1 ? t('cr.eraser') : '';
      if (k === INKS.length - 1) b.textContent = '⌫';
      b.addEventListener('click', () => { color = k; buildTools(); });
      tools.append(b);
    });
    SIZES.forEach((sz, k) => {
      const b = el('button', 'cr-sz' + (k === size ? ' on' : ''));
      const dot = el('i');
      dot.style.width = dot.style.height = Math.min(22, 4 + sz * 0.55) + 'px';
      b.append(dot);
      b.addEventListener('click', () => { size = k; buildTools(); });
      tools.append(b);
    });
    tools.append(
      btn(t('cr.undo'), () => {
        const id = [...order].reverse().find((k) => strokes.get(k)?.by === table.myId);
        if (!id) return;
        strokes.delete(id); order.splice(order.indexOf(id), 1); redraw();
        sendInk({ undo: id });
      }, 'b21'),
      btn(t('cr.clear'), () => { wipe(); sendInk({ clear: 1 }); }, 'b21'),
    );
  };
  buildTools();

  function buildGame(): void {
    if (!shell) return;
    const wrap = el('div', 'cr');
    wrapEl = wrap;
    const left = el('div', 'pg-card');
    left.style.display = 'grid';
    left.style.alignContent = 'start';
    left.style.gap = '10px';
    left.append(scores, info);
    const mid = el('div', 'cr-mid');
    mid.append(wordLine, paperBox, tools);
    const right = el('div', 'cr-right');
    const cc = el('div', 'pg-card');
    cc.append(chat);
    right.append(cc, sayBox);
    wrap.append(left, mid, right);
    shell.body.replaceChildren(wrap);
    mode = 'game';
  }

  function renderScores(s: Croc): void {
    scores.replaceChildren();
    const ord = s.seats.map((_, i) => i).sort((a, b) => s.seats[b].score - s.seats[a].score);
    for (const i of ord) {
      const p = s.seats[i];
      const r = el('div', 'pg-sc' + (s.drawers.includes(i) ? ' turn' : '') + (s.guessed.some((x) => x.i === i) ? ' done' : '') + (p.out ? ' out' : ''));
      r.style.setProperty('--pc', PCOL[i % PCOL.length]);
      r.append(el('span', 'nm', p.name + (i === table.mySeat() && !s.local ? ' · ' + t('pg.you') : '')));
      if (s.drawers.includes(i)) r.append(el('small', '', '✏ '));
      else if (s.stage === 'reveal' && s.gain[i]) r.append(el('small', '', '+' + s.gain[i]));
      r.append(el('b', '', String(p.score)));
      scores.append(r);
    }
    info.replaceChildren(el('small', 'pg-wait', t('cr.round', { r: s.round, n: s.total })));
  }

  function tickTimer(s: Croc): void {
    const left = table.left(s.until);
    timer.textContent = String(left);
    timer.className = 'pg-timer' + (s.stage === 'draw' && left <= 10 ? ' low' : '');
  }
  function renderWord(s: Croc): void {
    wordLine.replaceChildren();
    const me = table.mySeat();
    const w = wordOf(s);
    tickTimer(s);
    if (s.stage === 'pick') {
      const who = s.drawers.map((d) => s.seats[d].name).join(' + ');
      wordLine.append(el('span', 'hint', isDrawer(s, me) && !s.local ? t('cr.pickYou') : t('cr.picking', { p: who })));
      if (!s.local) wordLine.append(timer);
      return;
    }
    const know = s.stage === 'reveal' || (!s.local && (isDrawer(s, me) || s.guessed.some((x) => x.i === me)));
    if (know || (s.local && peek)) wordLine.append(el('span', 'w secret', w));
    else if (s.local) wordLine.append(el('span', 'hint', t('cr.localHidden')));
    else wordLine.append(el('span', 'w', [...w].map((c, k) => (c === ' ' || c === '-' ? c : s.hints.includes(k) ? c : '_')).join(' ')));
    if (!s.local && !know) wordLine.append(el('span', 'hint', t('cr.letters', { n: w.replace(/[\s-]/g, '').length })));
    if (s.stage === 'draw') wordLine.append(timer);
    if (s.local && s.stage === 'draw') {
      const b = btn(t(peek ? 'cr.hide' : 'cr.peek'), () => { peek = !peek; renderWord(s); }, 'b21');
      wordLine.append(b, btn(t('cr.gotIt'), () => table.send({ a: 'ok' }), 'b21 pri', 'E'), btn(t('cr.giveUp'), () => table.send({ a: 'giveup' }), 'b21'));
    }
  }

  function renderPick(s: Croc): void {
    pickBox.replaceChildren();
    const me = table.mySeat();
    pickBox.hidden = !(s.stage === 'pick' || s.stage === 'reveal');
    if (s.stage === 'reveal') {
      pickBox.append(el('small', 'pg-wait', t('cr.wasWord')), el('b', 'cr-big', wordOf(s)));
      pickBox.hidden = false;
      pickBox.style.background = 'rgba(12,8,24,.45)';
      return;
    }
    pickBox.style.background = '';
    if (s.local && !unveil) {
      pickBox.append(el('b', '', t('cr.passTo', { p: s.seats[s.drawers[0]]?.name ?? '' })), btn(t('cr.iAmArtist'), () => { unveil = true; renderPick(s); }, 'b21 pri'));
      return;
    }
    if (!isDrawer(s, me)) { pickBox.append(el('b', '', t('cr.picking', { p: s.drawers.map((d) => s.seats[d].name).join(' + ') }))); return; }
    const opts = el('div', 'opts');
    s.choices.forEach((w, k) => opts.append(btn(word(w, s.lang).w, () => table.send({ a: 'pick', w: k }))));
    pickBox.append(el('b', '', s.drawers.length > 1 ? t('cr.pickTogether') : t('cr.pickWord')), opts);
  }

  function renderChat(s: Croc): void {
    const me = table.mySeat();
    const know = isDrawer(s, me) || s.guessed.some((x) => x.i === me) || s.stage !== 'draw';
    chat.replaceChildren();
    for (const l of s.chat.slice(-30)) {
      if (l.to !== undefined && l.to >= 0 && l.to !== me) continue;
      if (l.k === 'in' && !know) continue;
      const d = el('div', l.k);
      const nm = l.who >= 0 ? s.seats[l.who]?.name ?? '?' : '';
      if (l.who >= 0) { const b = el('b', '', nm + ': '); b.style.setProperty('--pc', PCOL[l.who % PCOL.length]); d.style.setProperty('--pc', PCOL[l.who % PCOL.length]); d.append(b); }
      if (l.k === 'ok') d.append(t('cr.guessed'));
      else if (l.k === 'close') d.append(l.text + ' — ' + t('cr.close'));
      else if (l.k === 'sys') d.append(l.to === -2 ? t('cr.left', { p: l.text }) : t('cr.wordWas', { w: l.text }));
      else d.append(l.text);
      chat.append(d);
    }
    chat.scrollTop = chat.scrollHeight;
  }

  function react(s: Croc): void {
    const rk = roundKey(s);
    if (rk !== inkRound) { inkRound = rk; wipe(); cur = null; unveil = false; peek = false; }
    if (s.stage !== lastStage) {
      if (s.stage === 'draw' && isDrawer(s, table.mySeat())) ctx.sfx('ui');
      if (s.stage === 'reveal') ctx.sfx(s.guessed.length ? 'win' : 'bad');
      lastStage = s.stage;
    }
    const me = table.mySeat();
    if (s.guessed.length > lastGuessed && s.stage === 'draw') {
      const g0 = s.guessed[s.guessed.length - 1];
      ctx.sfx(g0.i === me ? 'coin' : 'pop');
      if (!s.local && g0.i === me && g0.at < 8000) ctx.flag('ach.croc.fast', true);
    }
    lastGuessed = s.guessed.length;
    if (s.chatN !== lastChat) { const l = s.chat[s.chat.length - 1]; if (l?.k === 'close' && l.to === me) ctx.sfx('blip'); lastChat = s.chatN; }
    if (!s.local && s.stage === 'reveal' && s.drawers.includes(me) && guessers(s).length >= 2 && s.guessed.length >= guessers(s).length) ctx.flag('ach.croc.art', true);
    if (s.phase === 'over' && lastPhase === 'play') {
      const won = s.winners.includes(me);
      shell?.show(s.local ? t('cr.teamWon', { p: s.winners.map((k) => s.seats[k].name).join(', ') }) : won ? t('t21.resWin') : t('t21.over'), s.winners.map((k) => s.seats[k].name + ' · ' + s.seats[k].score).join(', '), won || s.local ? 'ok' : 'bad');
      if (!s.local && me >= 0 && rewarded !== s.match) {
        rewarded = s.match;
        Save.set('rec.croc', Math.max(Save.get('rec.croc', 0), s.seats[me].score));
        if (won) { Save.set('rec.croc.wins', Save.get('rec.croc.wins', 0) + 1); ctx.sfx('win'); }
      }
    }
    lastPhase = s.phase;
    input.disabled = s.local || s.phase !== 'play';
    sayBox.hidden = !!s.local;
    wrapEl?.classList.toggle('local', !!s.local);
    tools.style.visibility = canDraw() ? 'visible' : 'hidden';
    cv.classList.toggle('can', canDraw());
  }

  function render(): void {
    const s = table.state;
    if (!shell) return;
    shell.ended(s?.phase === 'over', () => (mp ? ctx.events.again() : table.join()), () => ctx.stopMinigame());
    if (!s || s.phase === 'lobby') {
      mode = 'lobby';
      shell.status(t('pg.croc.sub'));
      const alone = !!s && s.seats.filter((x) => !x.bot).length === 1;
      shell.lobby(table.gathered ? null : s, table, {
        canStart: (x) => x.seats.length >= 2,
        note: (x) => (x.seats.length < 2 ? t('cr.needTwo') : ''),
        local: alone && !s?.local ? () => table.setup({ a: 'local', names: [defaultTeam(0), defaultTeam(1)] }) : undefined,
        options: (x, host) => {
          const o = el('div', 'pg-seats');
          if (x.local) o.append(teamsEditor(x.seats.map((p) => p.name), host ? (names) => table.setup({ a: 'teams', names }) : null));
          o.append(
            slider(t('cr.laps'), 1, 10, 1, x.laps, (v) => t('cr.lapsN', { n: v }), host ? (v) => table.setup({ a: 'laps', v }) : null),
            slider(t('cr.secs'), 15, 120, 5, x.secs, (v) => t('pg.sec', { n: v }), host ? (v) => table.setup({ a: 'secs', v }) : null),
            chips(t('pg.words'), ['ru', 'en', 'uk'] as const, x.lang, (v) => v.toUpperCase(), host ? (v) => table.setup({ a: 'lang', v }) : null),
          );
          return o;
        },
      });
      if (s) lastPhase = s.phase;
      return;
    }
    if (mode !== 'game') buildGame();
    shell.status(s.local ? t('pg.localOn') : '');
    react(s);
    renderScores(s);
    renderWord(s);
    renderPick(s);
    renderChat(s);
  }

  let tick = 0;
  let hold: ReturnType<typeof holdInput> | null = null;
  const game: Minigame = {
    id: 'croc',
    wantsDirs: true,
    start() {
      hold = holdInput(ctx, (a) => (a === 'quit' ? ctx.stopMinigame() : game.action(a)));
      shell = new Shell('croc', 'pg.croc', ['pg.croc.r1', 'pg.croc.r2', 'pg.croc.r3', 'pg.croc.r4'], () => ctx.stopMinigame(), 'pg-croc');
      clearPaper();
      offs.push(table.onChange(() => render()));
      const s = table.state;
      if (s && s.phase === 'play' && table.mySeat() < 0) ctx.hud.toast(t('t21.spectate'));
      else table.join();
      render();
    },
    action(a) {
      if (a === 'use' && shell?.isEnded) { if (mp) ctx.events.again(); else table.join(); return true; }
      const s = table.state;
      if (a === 'use' && s?.local && s.stage === 'draw') { table.send({ a: 'ok' }); return true; }
      return a !== 'quit' && a !== 'menu';
    },
    update(dt) {
      hold?.tick();
      table.update(dt);
      if ((flushT += dt) > FLUSH) { flushT = 0; flush(); }
      if ((tick += dt) > 0.5) {
        tick = 0;
        const s = table.state;
        if (s && s.phase === 'play' && shell && mode === 'game') tickTimer(s);
      }
    },
    stop() {
      hold?.release();
      hold = null;
      const s = table.state;
      if (s && table.mySeat() >= 0 && s.phase !== 'over') table.leave();
      offs.forEach((f) => f());
      table.dispose();
      shell?.dispose();
      shell = null;
    },
  };
  return game;
}
