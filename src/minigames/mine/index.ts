/**
 * «Глубинный тир» shell: start / pause / end cards, HUD, input (pointer-lock aim, lean, reload),
 * sounds, score pops and the versus mode. Versus: everyone who starts within 20 s rides the same
 * tunnel (same seed); every 8-kill streak sends bats into the rivals' tunnels; a 1 Hz status event
 * feeds the scoreboard. The 3D stage goes through the engine's post chain via engine.setView().
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';
import { BOSS_U, MineSim, SEC, WEAP, type Input, type WKind } from './sim';
import { MineScene } from './scene';
import { Rumble, mineSfx } from './sfx';
import { setRich } from '@/ui/rich';

interface Racer { name: string; score: number; u: number; hp: number; over: string }
const RACE = 'mine.race';
const SHOT_SND: Record<WKind, string> = { rev: 'shot', shot: 'shotgun', mini: 'rapid', rail: 'rail', gl: 'gl', tesla: 'tesla' };

export function mine(ctx: WorldContext, onExit?: (won: boolean) => void): Minigame {
  const root = el('div'); root.id = 'mine';
  const hud = el('div', 'mn-hud'), hpEl = el('span', 'mn-hp'), scEl = el('span', 'mn-sc'), cbEl = el('span', 'mn-cb');
  const mid = el('div', 'mn-mid'), secEl = el('div', 'mn-sec'), bar = el('div', 'mn-bar'), barI = el('i');
  bar.append(barI); mid.append(secEl, bar);
  const hl = el('div', 'mn-l');
  hl.append(hpEl, scEl, cbEl);
  hud.append(hl, mid, el('div', 'mn-r'));
  const wpn = el('div', 'mn-w'), wIc = el('b'), wLv = el('em'), pips = el('div', 'mn-pips'), rel = el('div', 'mn-rel'), relI = el('i');
  rel.append(relI); wpn.append(wIc, wLv, pips, rel);
  const boss = el('div', 'mn-boss'), bossI = el('i'), ban = el('div', 'mn-ban'), key = el('div', 'mn-key'), pops = el('div', 'mn-pops'), hurtEl = el('div', 'mn-hurt'), xh = el('div', 'mn-x'), vig = el('div', 'mn-vig');
  for (let i = 0; i < 4; i++) xh.append(el('s'));
  const bossBar = el('div');
  bossBar.append(bossI);
  boss.append(el('b', '', t('mn.boss')), bossBar);
  const card = el('div', 'meg-card'), board = el('div', 'meg-board'), touch = el('div', 'mn-touch');
  const tl = el('button', '', '◀'), tr = el('button', '', '▶'), tRel = el('button', '', '⟳');
  touch.append(tl, tRel, tr);
  root.append(vig, hurtEl, hud, wpn, boss, ban, key, pops, xh, board, touch, card);
  boss.hidden = true; board.hidden = true;

  const scn = new MineScene();
  const rum = new Rumble();
  let sim: MineSim | null = null, seed = (Math.random() * 1e9) | 0, versus = false;
  let mode: 'ready' | 'play' | 'pause' | 'end' = 'ready';
  let raf = 0, last = 0, sendT = 0, raceStart = 0, won = false, prevGrade = 'room', keyT = 0, beamsShown = 0, dripT = 1;
  const keys = new Set<string>();
  const inp: Input = { fire: false, lean: 0, ax: 0, ay: 0, reload: false };
  let touchLean = 0, touchAim: { id: number; x: number; y: number } | null = null;
  const racers = new Map<string, Racer>();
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
    mode = 'ready';
    renderOnce();
  };
  const go = () => {
    card.hidden = true;
    mode = 'play';
    last = performance.now();
    rum.on();
    lock();
  };
  const startCard = () => {
    mode = 'ready';
    card.replaceChildren(el('div', 'meg-t', t('mn.title')), el('div', 'meg-s', t('mn.sub')), setRich(el('div', 'meg-s mn-keys'), t('mn.keys')));
    if (ctx.net.online) card.append(el('div', 'meg-s', t(versus ? 'mn.vsOn' : 'mn.vsHint')));
    const best = Save.get('rec.mine', 0);
    if (best) card.append(el('div', 'meg-s', t('meg.best', { n: best })));
    const row = el('div', 'meg-btns');
    const b = el('button', '', t('mn.go')); b.addEventListener('click', go);
    const q = el('button', 'alt', t('meg.quit')); q.addEventListener('click', () => ctx.stopMinigame());
    row.append(b, q); card.append(row); card.hidden = false;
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
    const win = s.over === 'win', fin = s.final(), best = Save.get('rec.mine', 0);
    if (fin > best) Save.set('rec.mine', fin);
    void ctx.wallet.earn('rec.mine', fin); ctx.wallet.track('mini');
    if (win) { won = true; if (!ctx.flag('ach.mine')) { ctx.flag('ach.mine', true); ctx.hud.toast('🏆 ' + t('mn.ach'), true, 4500); } }
    sendStatus();
    const acc = s.shots ? Math.round((s.hits / s.shots) * 100) : 0;
    const gr = el('div', 'mn-gr');
    const rows: [Key, string | number][] = [['mn.st.score', fin], ['mn.st.kills', s.kills], ['mn.st.acc', acc + '%'], ['mn.st.combo', s.bestC], ['mn.st.dist', Math.round(Math.min(1, s.u / BOSS_U) * 100) + '%']];
    for (const [k, v] of rows) gr.append(el('span', '', t(k)), el('b', '', String(v)));
    card.replaceChildren(el('div', 'meg-t', t(win ? 'mn.win' : 'mn.dead')), el('div', 'mn-rk', s.rank()), gr, el('div', 'meg-s', fin > best ? t('meg.newBest') : t('meg.best', { n: Math.max(best, fin) })));
    const row = el('div', 'meg-btns');
    const a = el('button', '', t(win ? 'mn.again' : 'meg.again')); a.addEventListener('click', () => { seed = (Math.random() * 1e9) | 0; racers.clear(); joinRace(); newRun(); go(); });
    const q = el('button', 'alt', t('mn.up')); q.addEventListener('click', () => ctx.stopMinigame());
    row.append(a, q); card.append(row); card.hidden = false;
  };

  // ---------------------------------------------------------------- versus
  const joinRace = () => {
    versus = false;
    if (!ctx.net.online) return;
    const r = ctx.shared.get<{ seed: number; at: number } | null>(RACE, null);
    if (r && Date.now() - r.at < 20000) { seed = r.seed; raceStart = r.at; versus = true; }
    else { raceStart = Date.now(); ctx.shared.set(RACE, { seed, at: raceStart }); ctx.net.event('mine.open', { name: ctx.net.nameOf(ctx.net.myId) }); ctx.events.open(t('pr.r.mine')); versus = ctx.net.playersIn('nether').length > 1; }
  };
  const sendStatus = () => {
    if (!ctx.net.online || !sim) return;
    ctx.net.event('mine.st', { s: raceStart, score: sim.final(), u: sim.u, hp: sim.hp, over: sim.over });
  };
  offs.push(
    ctx.net.onEvent('mine.st', (d, from) => {
      const v = d as { s: number; score: number; u: number; hp: number; over: string };
      if (v.s !== raceStart) return;
      racers.set(from, { name: ctx.net.nameOf(from), score: v.score, u: v.u, hp: v.hp, over: v.over });
      if (from !== ctx.net.myId) versus = true;
    }),
    ctx.net.onEvent('mine.curse', (d, from) => {
      const v = d as { s: number; n: number };
      if (from === ctx.net.myId || v.s !== raceStart || !sim || mode !== 'play') return;
      sim.curse(v.n);
      banner(t('mn.cursed', { p: ctx.net.nameOf(from) }));
    }),
    ctx.net.onEvent('mine.open', (d, from) => { if (from !== ctx.net.myId) ctx.hud.toast(t('mn.raceOpen', { p: String((d as { name?: string }).name ?? '') }), false, 5000); }),
  );
  const drawBoard = () => {
    if (!ctx.net.online || racers.size < 2) { board.hidden = true; return; }
    board.hidden = false;
    board.replaceChildren(el('div', 'meg-bt', t('mn.race')));
    [...racers.entries()].sort((a, b) => b[1].score - a[1].score).forEach(([id, r], i) => {
      const row = el('div', 'meg-br' + (id === ctx.net.myId ? ' me' : '') + (r.over === 'dead' ? ' dead' : ''));
      row.append(el('span', '', `${i + 1}. `), el('b', '', r.name), el('span', '', ` ${Math.round(Math.min(1, r.u / BOSS_U) * 100)}% · ${r.score}`));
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
        case 'curse': if (versus && ctx.net.online) { ctx.net.event('mine.curse', { s: raceStart, n: ev.n }); banner(t('mn.curse')); } break;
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
    if ((e.code === 'Enter' || e.code === 'Space') && mode === 'ready' && !card.hidden) go();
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
        if (ctx.net.online) racers.set(ctx.net.myId, { name: ctx.net.nameOf(ctx.net.myId), score: s.final(), u: s.u, hp: s.hp, over: s.over });
        drawBoard();
      }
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
      joinRace();
      newRun();
      startCard();
      const jr = (globalThis as { jr?: Record<string, unknown> }).jr;
      if (jr) jr.mine = { get sim() { return sim; }, go, scn };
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
      ctx.input.blocked = false;
      ctx.engine.setView(null);
      ctx.engine.grade.set(prevGrade, true);
      scn.dispose();
      root.remove();
      onExit?.(won);
    },
  };
}
