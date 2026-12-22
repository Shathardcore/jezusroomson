/**
 * «Глубинный тир» shell: start / pause / end cards, HUD, input (pointer-lock aim, lean, reload),
 * sounds, score pops and the versus mode. Versus: the ride starts from the
 * common lobby (game/events.ts) for everyone at once (same seed, shared 3-2-1); every 8-kill streak sends bats into the
 * rivals' tunnels; a 1 Hz status event feeds the scoreboard and the results table. The 3D stage goes through the engine's post chain via engine.setView().
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';
import { BOSS_U, MineSim, SEC, WEAP, type Input, type WKind } from './sim';
import { MineScene } from './scene';
import { Rumble, mineSfx } from './sfx';
import { setRich } from '@/ui/rich';
import type { EvStart } from '@/game/events';
import { gameData } from '@/game/games';

/** over: '' = still riding, 'win' | 'dead', 'left' = quit or dropped */
interface Racer { name: string; score: number; u: number; over: string; kills: number; acc: number; combo: number }
type Status = Omit<Racer, 'name'> & { s: string };
const SHOT_SND: Record<WKind, string> = { rev: 'shot', shot: 'shotgun', mini: 'rapid', rail: 'rail', gl: 'gl', tesla: 'tesla' };

export function mine(ctx: WorldContext, onExit?: (won: boolean) => void, e?: EvStart): Minigame {
  const mp = !!e && e.players.length > 1;
  const root = el('div'); root.id = 'mine';
  const hud = el('div', 'mn-hud'), hpEl = el('span', 'mn-hp'), scEl = el('span', 'mn-sc'), cbEl = el('span', 'mn-cb');
  const mid = el('div', 'mn-mid'), secEl = el('div', 'mn-sec'), bar = el('div', 'mn-bar'), barI = el('i');
  bar.append(barI); mid.append(secEl, bar);
  const hl = el('div', 'mn-l');
  hl.append(hpEl, scEl, cbEl);
  hud.append(hl, mid, el('div', 'mn-r'));
  const wpn = el('div', 'mn-w'), wIc = el('b'), wLv = el('em'), pips = el('div', 'mn-pips'), rel = el('div', 'mn-rel'), relI = el('i');
  rel.append(relI); wpn.append(wIc, wLv, pips, rel);
  const boss = el('div', 'mn-boss'), bossI = el('i'), ban = el('div', 'mn-ban'), key = el('div', 'mn-key'), pops = el('div', 'mn-pops'), hurtEl = el('div', 'mn-hurt'), xh = el('div', 'mn-x'), vig = el('div', 'mn-vig'), cd = el('div', 'mn-cd');
  for (let i = 0; i < 4; i++) xh.append(el('s'));
  const bossBar = el('div');
  bossBar.append(bossI);
  boss.append(el('b', '', t('mn.boss')), bossBar);
  const card = el('div', 'meg-card'), board = el('div', 'meg-board'), touch = el('div', 'mn-touch');
  const tl = el('button', '', '◀'), tr = el('button', '', '▶'), tRel = el('button', '', '⟳');
  touch.append(tl, tRel, tr);
  root.append(vig, hurtEl, hud, wpn, boss, ban, key, pops, xh, board, touch, card, cd);
  boss.hidden = true; board.hidden = true;

  const scn = new MineScene();
  const rum = new Rumble();
  let sim: MineSim | null = null, seed = (Math.random() * 1e9) | 0, versus = false;
  let mode: 'ready' | 'count' | 'play' | 'pause' | 'end' = 'ready';
  let raf = 0, last = 0, sendT = 0, raceId = '', won = false, prevGrade = 'room', keyT = 0, beamsShown = 0, dripT = 1;
  const keys = new Set<string>();
  const inp: Input = { fire: false, lean: 0, ax: 0, ay: 0, reload: false };
  let touchLean = 0, touchAim: { id: number; x: number; y: number } | null = null;
  /** everyone in the current ride, me included */
  const racers = new Map<string, Racer>();

  let countAt = 0, countN = 0, fin = { score: 0, best: 0, isNew: false };
  /** what Enter does on the open card */
  let primary: (() => void) | null = null, cardSig = '';
  const offs: (() => void)[] = [];

  function el(tag: string, cls = '', text?: string): HTMLElement { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  const size = () => scn.resize(innerWidth, innerHeight);
  const lock = () => { try { const p = (root as HTMLElement & { requestPointerLock(): Promise<void> | void }).requestPointerLock(); if (p && 'catch' in p) p.catch(() => undefined); } catch { /* */ } };
  const unlockPtr = () => { if (document.pointerLockElement) document.exitPointerLock(); };

  // ---------------------------------------------------------------- run lifecycle
  const newRun = () => {
    sim = new MineSim(seed, versus);
    scn.build(sim);
    inp.ax = inp.ay = 0;
    inp.fire = false;
    renderOnce();
  };
  const go = () => {
    card.hidden = true;
    cd.textContent = '';
    mode = 'play';

    last = performance.now();
    rum.on();
    lock();
  };
  const btn = (txt: string, fn: () => void, alt = false, off = false) => {
    const b = el('button', alt ? 'alt' : '', txt) as HTMLButtonElement;
    b.disabled = off;
    b.addEventListener('click', fn);
    return b;
  };
  const quitBtn = (k: Key = 'meg.quit') => btn(t(k), () => ctx.stopMinigame(), true);
  const newSeed = () => (Math.random() * 1e9) | 0;

  /** Start (or restart) a ride alone: no countdown. */
  const soloRun = () => {
    if (mode !== 'ready' && mode !== 'end') return;
    seed = newSeed(); versus = false; raceId = ctx.net.myId + '.' + Date.now().toString(36);
    racers.clear();
    newRun();
    go();
  };
  /** The ride gathered in the common lobby (game/events.ts): same start for everyone in it. */
  const mpRun = (g: EvStart) => {
    countAt = performance.now() + g.in * 1000;
    seed = gameData(g).seed; raceId = g.id; versus = true;
    racers.clear();
    for (const id of g.players) racers.set(id, { name: ctx.net.nameOf(id), score: 0, u: 0, over: '', kills: 0, acc: 0, combo: 0 });
    newRun();
    mode = 'count'; countN = 0;
    card.hidden = true; primary = null;
    drawBoard();
    lock();
  };
  const startRow = (again: boolean): HTMLElement => {
    const row = el('div', 'meg-btns');
    primary = mp ? () => ctx.events.again() : soloRun;
    row.append(btn(t(again ? 'mn.again' : 'mn.go'), primary));
    return row;
  };

  /** Rebuild a card only when its content changed: a redraw under the cursor would swallow the click. */
  const show = (kids: HTMLElement[]) => {
    const tmp = el('div'); tmp.append(...kids);
    const sig = tmp.innerHTML;
    if (!card.hidden && sig === cardSig) return;
    cardSig = sig;
    card.replaceChildren(...kids);
    card.hidden = false;
  };
  const refresh = () => { if (mode === 'ready') startCard(); else if (mode === 'end') endCard(); };
  const startCard = () => {
    mode = 'ready';
    const kids = [el('div', 'meg-t', t('mn.title')), el('div', 'meg-s', t('mn.sub')), setRich(el('div', 'meg-s mn-keys'), t('mn.keys'))];
    const best = Save.get('rec.mine', 0);
    if (best) kids.push(el('div', 'meg-s', t('meg.best', { n: best })));
    const row = startRow(false);
    row.append(quitBtn());
    show([...kids, row]);
  };
  const pause = (on: boolean) => {
    if (on && mode === 'play') {
      mode = 'pause'; inp.fire = false; unlockPtr(); rum.off();
      card.replaceChildren(el('div', 'meg-t', t('kr.pause')));
      const row = el('div', 'meg-btns');
      const r = el('button', '', t('meg.resume')); r.addEventListener('click', () => pause(false));
      const q = el('button', 'alt', t('meg.quit')); q.addEventListener('click', () => ctx.stopMinigame());
      row.append(r, q); card.append(row); card.hidden = false;
    } else if (!on && mode === 'pause') go();
  };
  const finish = () => {
    const s = sim!;
    mode = 'end'; inp.fire = false; unlockPtr(); rum.off();
    const win = s.over === 'win', score = s.final(), best = Save.get('rec.mine', 0);
    fin = { score, best: Math.max(best, score), isNew: score > best };
    if (score > best) Save.set('rec.mine', score);
    void ctx.wallet.earn('rec.mine', score); ctx.wallet.track('mini');
    if (win) { won = true; if (!ctx.flag('ach.mine')) { ctx.flag('ach.mine', true); ctx.hud.toast('🏆 ' + t('mn.ach'), true, 4500); } }
    sendStatus();
    board.hidden = true;

    endCard();
  };
  const endCard = () => {
    const s = sim!, win = s.over === 'win';
    const kids: HTMLElement[] = [];
    if (racers.size > 1) {
      const rank = standings(), done = rank.every(([, r]) => r.over);
      kids.push(el('div', 'meg-t', done ? (rank[0][0] === ctx.net.myId ? t('mn.youWin') : t('mn.pWin', { p: rank[0][1].name })) : t(win ? 'mn.win' : 'mn.dead')),
        el('div', 'meg-s', done ? t('mn.results') : t('mn.stillRide', { p: rank.filter(([, r]) => !r.over).map(([, r]) => r.name).join(', ') })), resultTable(rank, done));
    } else {
      const gr = el('div', 'mn-gr');
      const rows: [Key, string | number][] = [['mn.st.score', fin.score], ['mn.st.kills', s.kills], ['mn.st.acc', accOf(s) + '%'], ['mn.st.combo', s.bestC], ['mn.st.dist', Math.round(Math.min(1, s.u / BOSS_U) * 100) + '%']];
      for (const [k, v] of rows) gr.append(el('span', '', t(k)), el('b', '', String(v)));
      kids.push(el('div', 'meg-t', t(win ? 'mn.win' : 'mn.dead')), el('div', 'mn-rk', s.rank()), gr);
    }
    kids.push(el('div', 'meg-s', fin.isNew ? t('meg.newBest') : t('meg.best', { n: fin.best })));
    const row = startRow(true);
    row.append(quitBtn('mn.up'));
    show([...kids, row]);
  };
  const accOf = (s: MineSim) => (s.shots ? Math.round((s.hits / s.shots) * 100) : 0);
  /** Best score first; those who quit go last. */
  const standings = () => [...racers.entries()].sort((a, b) => +(a[1].over === 'left') - +(b[1].over === 'left') || b[1].score - a[1].score || a[0].localeCompare(b[0]));
  const pct = (r: { u: number }) => Math.round(Math.min(1, r.u / BOSS_U) * 100);
  const resultTable = (rank: [string, Racer][], done: boolean): HTMLElement => {
    const tb = el('table', 'mn-res'), hr = el('tr');
    for (const h of ['', t('mn.st.name'), t('mn.st.score'), t('mn.st.kills'), t('mn.st.acc'), t('mn.st.combo'), t('mn.st.end')]) hr.append(el('th', '', h));
    tb.append(hr);
    rank.forEach(([id, r], i) => {
      const tr = el('tr', (id === ctx.net.myId ? 'me ' : '') + (done && i === 0 ? 'top ' : '') + (r.over === 'left' ? 'left' : ''));
      const end = r.over === 'win' ? t('mn.e.win') : r.over === 'dead' ? t('mn.e.dead', { n: pct(r) }) : r.over === 'left' ? t('mn.e.left') : t('mn.s.run', { n: pct(r) });
      for (const v of [String(i + 1), r.name, r.score, r.kills, r.acc + '%', r.combo, end]) tr.append(el('td', '', String(v)));
      tb.append(tr);
    });
    return tb;
  };

  // ---------------------------------------------------------------- versus
  const sendStatus = () => {
    if (!mp || !sim) return;
    ctx.net.event('mine.st', { s: raceId, score: sim.final(), u: +sim.u.toFixed(3), over: sim.over, kills: sim.kills, acc: accOf(sim), combo: sim.bestC } satisfies Status);
  };
  /** Somebody quit or dropped out: their unfinished ride no longer holds up the results. */
  const gone = (id: string) => {
    const r = racers.get(id);
    if (r && !r.over && id !== ctx.net.myId) { r.over = 'left'; if (mode === 'play') drawBoard(); refresh(); }
  };
  offs.push(
    ctx.net.onEvent('mine.bye', (_d, from) => gone(from)),
    ctx.net.onEvent('mine.st', (d, from) => {
      const { s, ...v } = d as Status;
      if (s === raceId && racers.has(from)) racers.set(from, { ...v, name: ctx.net.nameOf(from) });
      if (from !== ctx.net.myId) refresh();
    }),
    ctx.net.onEvent('mine.curse', (d, from) => {
      const v = d as { s: string; n: number };
      if (from === ctx.net.myId || v.s !== raceId || !sim || mode !== 'play') return;
      sim.curse(v.n);
      banner(t('mn.cursed', { p: ctx.net.nameOf(from) }));
    }),
  );
  const drawBoard = () => {
    if (racers.size < 2) { board.hidden = true; return; }
    board.hidden = false;
    board.replaceChildren(el('div', 'meg-bt', t('mn.race')));
    standings().forEach(([id, r], i) => {
      const row = el('div', 'meg-br' + (id === ctx.net.myId ? ' me' : '') + (r.over === 'dead' || r.over === 'left' ? ' dead' : ''));
      row.append(el('span', '', `${i + 1}. `), el('b', '', r.name), el('span', '', ` ${pct(r)}% · ${r.score}`));
      board.append(row);
    });
  };

  // ---------------------------------------------------------------- hud / fx
  let banT = 0;
  const banner = (s: string) => { ban.textContent = s; ban.classList.remove('on'); void ban.offsetWidth; ban.classList.add('on'); clearTimeout(banT); banT = window.setTimeout(() => ban.classList.remove('on'), 2600); };
  const pop = (p: import('three').Vector3, txt: string, cls = '') => {
    const xy = scn.project(p, innerWidth, innerHeight);
    if (!xy) return;
    const b = el('b', cls, txt);
    b.style.left = xy[0] + 'px'; b.style.top = xy[1] + 'px';
    pops.append(b);
    setTimeout(() => b.remove(), 800);
  };
  let xhT = 0;
  const mark = (c: string) => { xh.className = 'mn-x ' + c; xhT = c === 'k' ? 0.22 : 0.1; };
  const handle = (s: MineSim) => {
    for (const ev of s.ev) {
      scn.fx(s, ev);
      switch (ev.k) {
        case 'shot': mineSfx(SHOT_SND[ev.w]); break;
        case 'hit': mineSfx('hit'); mark('h'); break;
        case 'bossHit': mineSfx('hit'); mark('h'); pop(ev.p, String(Math.round(ev.n * 10)), 'd'); break;
        case 'ric': mineSfx('ric'); mark('r'); break;
        case 'kill': {
          const k = ev.e.k;
          mineSfx(k === 'gem' ? 'gem' : k === 'bat' ? 'batd' : k === 'slime' ? 'splat' : k === 'sent' || k === 'fall' ? 'crack' : 'kill');
          if (k !== 'tnt' && k !== 'crate' && k !== 'heart') mineSfx('kill');
          if (ev.sc) { pop(ev.p, '+' + ev.sc + (ev.m > 1 ? ' ×' + ev.m : ''), 'k'); mark('k'); }
          break;
        }
        case 'boom': mineSfx('boom'); break;
        case 'hurt': mineSfx('hurt'); break;
        case 'pick':
          if (ev.w === 'heart') { mineSfx('pick'); pop(ev.p, '❤ +1', 'p'); }
          else { mineSfx(ev.lv > 1 ? 'up' : 'pick'); pop(ev.p, WEAP[ev.w].ic + ' ' + t(('mn.w.' + ev.w) as Key) + (ev.lv > 1 ? ' ' + 'Ⅰ Ⅱ Ⅲ'.split(' ')[ev.lv - 1] : ''), 'p'); }
          break;
        case 'wOut': mineSfx('wout'); break;
        case 'weakDown': mineSfx('boom'); mineSfx('roar'); pop(ev.p, '+500', 'k'); break;
        case 'sec': banner(t(('mn.sec.' + SEC[ev.i].key) as Key)); mineSfx('sec'); break;
        case 'curse': if (versus && [...racers].some(([id, r]) => id !== ctx.net.myId && !r.over)) { ctx.net.event('mine.curse', { s: raceId, n: ev.n }); banner(t('mn.curse')); } break;
        case 'snd':
          mineSfx(ev.n);
          if (ev.n === 'charge' && beamsShown < 2) { beamsShown++; key.classList.add('on'); keyT = 1.6; }
          break;
        default: break;
      }
    }
    s.ev.length = 0;
  };
  let hudKey = '';
  const drawHud = (s: MineSim, dt: number) => {
    const m = s.mult();
    const k = [s.hp, s.max, s.score, m, s.w, s.wl, s.ammo, s.rel > 0, s.secIdx].join('|');
    if (k !== hudKey) {
      hudKey = k;
      hpEl.replaceChildren(...Array.from({ length: s.max }, (_, i) => el('i', i < s.hp ? '' : 'off', '❤')));
      scEl.textContent = '⛏ ' + s.score;
      cbEl.textContent = m > 1 ? '×' + m : '';
      secEl.textContent = t(('mn.sec.' + SEC[Math.max(0, s.secIdx)].key) as Key);
      const W = WEAP[s.w];
      wIc.textContent = W.ic + ' ' + t(('mn.w.' + s.w) as Key);
      wLv.textContent = s.w === 'rev' ? '' : 'Ⅰ Ⅱ Ⅲ'.split(' ')[s.wl - 1];
      wpn.style.setProperty('--wc', '#' + W.col.toString(16).padStart(6, '0'));
      if (s.w === 'rev') pips.replaceChildren(...Array.from({ length: 8 }, (_, i) => el('i', i < s.ammo && s.rel <= 0 ? '' : 'e')));
      else { const mx = W.ammo[s.wl - 1], f = el('u'); f.style.width = `${(s.ammo / mx) * 100}%`; pips.replaceChildren(f, el('small', '', String(s.ammo))); }
    }
    barI.style.width = `${Math.min(1, s.u / BOSS_U) * 100}%`;
    rel.style.opacity = s.rel > 0 ? '1' : '0';
    relI.style.width = s.rel > 0 ? `${(1 - s.rel / 1.0) * 100}%` : '0';
    boss.hidden = !s.boss || s.boss.ph === 0 || s.boss.dying > 0;
    if (s.boss) { const [hp, mx] = s.bossHp(); bossI.style.width = `${(hp / mx) * 100}%`; }
    hurtEl.style.opacity = String(s.hurtT);
    if (xhT > 0) { xhT -= dt; if (xhT <= 0) xh.className = 'mn-x'; }
    if (keyT > 0) { keyT -= dt; if (keyT <= 0) key.classList.remove('on'); }
  };

  // ---------------------------------------------------------------- input
  const onMove = (e: MouseEvent) => {
    if (mode !== 'play') return;
    if (document.pointerLockElement === root) { inp.ax += e.movementX * 0.0022; inp.ay -= e.movementY * 0.0022; }
    else { inp.ax = (e.clientX / innerWidth - 0.5) * 1.7; inp.ay = -(e.clientY / innerHeight - 0.5) * 1.2; }
    inp.ax = Math.max(-0.85, Math.min(0.85, inp.ax)); inp.ay = Math.max(-0.5, Math.min(0.6, inp.ay));
  };
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (mode !== 'play') return;
    if (e.pointerType === 'touch') { touchAim = { id: e.pointerId, x: e.clientX, y: e.clientY }; inp.fire = true; return; }
    if (document.pointerLockElement !== root) lock();
    if (e.button === 2) { inp.reload = true; return; }
    if (e.button === 0) inp.fire = true;
  };
  const onUp = (e: PointerEvent) => { if (e.pointerType === 'touch') { if (touchAim?.id === e.pointerId) { touchAim = null; inp.fire = false; } return; } if (e.button === 0) inp.fire = false; };
  const onTouchMove = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || !touchAim || touchAim.id !== e.pointerId) return;
    inp.ax += (e.clientX - touchAim.x) * 0.004; inp.ay -= (e.clientY - touchAim.y) * 0.004;
    touchAim.x = e.clientX; touchAim.y = e.clientY;
  };
  const LEAN_L = ['KeyA', 'ArrowLeft'], LEAN_R = ['KeyD', 'ArrowRight'];
  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (down) keys.add(e.code); else keys.delete(e.code);
    e.stopPropagation();
    if (/^(Key[WASDR]|Arrow|Space)/.test(e.code)) e.preventDefault();
    if (!down) return;
    if (e.code === 'KeyR') inp.reload = true;
    if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(true); else if (mode === 'pause') pause(false); }
    if ((e.code === 'Enter' || e.code === 'Space') && (mode === 'ready' || (mode === 'end' && e.code === 'Enter')) && !card.hidden && primary) { e.preventDefault(); primary(); }
  };
  const kd = (e: KeyboardEvent) => onKey(e, true), ku = (e: KeyboardEvent) => onKey(e, false);
  const onLockChange = () => { if (!document.pointerLockElement && mode === 'play' && !matchMedia('(pointer:coarse)').matches) pause(true); };
  const onVis = () => { if (document.hidden) pause(true); };
  const blur = () => { keys.clear(); inp.fire = false; };
  root.addEventListener('pointerdown', onDown);
  addEventListener('pointerup', onUp);
  root.addEventListener('pointermove', onTouchMove);
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  const hold = (b: HTMLElement, v: number) => {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); touchLean = v; });
    b.addEventListener('pointerup', () => { if (touchLean === v) touchLean = 0; });
    b.addEventListener('pointerleave', () => { if (touchLean === v) touchLean = 0; });
  };
  hold(tl, -1); hold(tr, 1);
  tRel.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); inp.reload = true; });

  // ---------------------------------------------------------------- frame
  const renderOnce = () => { if (sim) { scn.render(sim, 0); } };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const rdt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const s = sim;
    if (!s) return;
    if (mode === 'play') {
      let dt = rdt;
      if (s.hs > 0) { s.hs -= rdt; dt = rdt * 0.04; } else if (s.slow > 0) { s.slow -= rdt; dt = rdt * 0.35; }
      inp.lean = (LEAN_L.some((k) => keys.has(k)) ? -1 : 0) + (LEAN_R.some((k) => keys.has(k)) ? 1 : 0) + touchLean;
      s.step(dt, inp);
      inp.reload = false;
      inp.ax = s.ax; inp.ay = s.ay;
      rum.set(s.sp);
      if (s.secIdx === 3) { dripT -= dt; if (dripT < 0) { dripT = 0.4 + Math.random(); mineSfx('drip'); } }
      handle(s);
      scn.render(s, dt);
      if ((s.over === 'win' && s.endT <= 0) || (s.over === 'dead' && s.slow <= 0)) { if (s.over === 'win') mineSfx('win'); finish(); }
      if ((sendT += rdt) > 1) {
        sendT = 0; sendStatus();
        drawBoard();
      }
    } else if (mode === 'count') {
      const left = (countAt - now) / 1000, n = Math.ceil(left);
      scn.render(s, 0);
      if (left <= 0) { mineSfx('sec'); go(); banner(t('mn.vsOn')); }
      else if (n !== countN && n <= 3) { countN = n; cd.textContent = String(n); cd.classList.remove('on'); void cd.offsetWidth; cd.classList.add('on'); mineSfx('pick'); }
    } else scn.render(s, mode === 'end' ? rdt : 0);
    drawHud(s, rdt);
  };

  return {
    id: 'mine',
    start() {
      ctx.input.unlock();
      ctx.input.blocked = true;
      ctx.engine.setView(scn.scene, scn.camera);
      prevGrade = ctx.engine.grade.key;
      ctx.engine.grade.set('mine', true);
      document.body.append(root);
      size();
      addEventListener('resize', size);
      addEventListener('keydown', kd, true);
      addEventListener('keyup', ku, true);
      addEventListener('mousemove', onMove);
      addEventListener('blur', blur);
      document.addEventListener('pointerlockchange', onLockChange);
      document.addEventListener('visibilitychange', onVis);
      newRun();
      if (mp) mpRun(e!); else startCard();
      const jr = (globalThis as { jr?: Record<string, unknown> }).jr;
      if (jr) jr.mine = { get sim() { return sim; }, get mode() { return mode; }, go, scn };
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    action: () => true,
    stop() {
      cancelAnimationFrame(raf);
      rum.off();
      unlockPtr();
      removeEventListener('resize', size);
      removeEventListener('keydown', kd, true);
      removeEventListener('keyup', ku, true);
      removeEventListener('mousemove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('blur', blur);
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('visibilitychange', onVis);
      offs.forEach((f) => f());
      if (mp) ctx.net.event('mine.bye');
      ctx.input.blocked = false;
      ctx.engine.setView(null);
      ctx.engine.grade.set(prevGrade, true);
      scn.dispose();
      root.remove();
      onExit?.(won);
    },
  };
}
