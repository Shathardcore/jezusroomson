/**
 * «Змеиный край» shell: opens from the PC snake at 20 points with the lamp off. Choose a snake and a
 * weapon, buy meta upgrades with scales, clear three nests and the boss in each of five lands.
 * Versus: everyone who starts within 20 s shares the seed (same lands); destroying a nest sends
 * shades to the rivals, a boss kill sends a bigger pack; a 1 Hz status feeds the scoreboard.
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';
import { BI, CH, META0, UPS, WIDS, WP, upCost, type Char, type CId, type Meta, type WId } from './defs';
import { LandDraw } from './draw';
import { SnakeLand, type Card } from './sim';

interface Racer { name: string; score: number; land: number; hp: number; over: string; at: number }
const RACE = 'sl.race';
const SND: Record<string, Parameters<WorldContext['sfx']>[0]> = {
  spit: 'blip', fan: 'water', fang: 'whoosh', egg: 'flip', bolt: 'click', kill: 'pop', hurt: 'hurt', die: 'over', boom: 'boom', nest: 'boom', boss: 'roar',
  bossDown: 'fix', coin: 'coin', apple: 'pickup', chest: 'door', shrine: 'portal', lvl: 'ui', pick: 'ui', jump: 'jump', land: 'land', splash: 'water', hood: 'ui', ring: 'whoosh', cursed: 'bad',
};
const tk = (k: string, a?: Record<string, string | number>) => t(k as Key, a);

export function snakeLand(ctx: WorldContext): Minigame {
  const el = <T extends HTMLElement = HTMLElement>(tag: string, cls = '', text?: string) => { const e = document.createElement(tag) as T; if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const root = el('div'); root.id = 'snl';
  const cv = el<HTMLCanvasElement>('canvas');
  const mm = el<HTMLCanvasElement>('canvas', 'sl-mm');
  const obj = el('div', 'sl-obj');
  const hud = el('div', 'sl-hud');
  const hLv = el('span'), hSc = el('span'), hpB = el('i'), xpB = el('i'), info = el('div', 'sl-row');
  const r1 = el('div', 'sl-row'); r1.append(hLv, hSc);
  const bh = el('div', 'sl-bar'); bh.append(hpB);
  const bx = el('div', 'sl-bar x'); bx.append(xpB);
  hud.append(r1, bh, bx, info);
  const wbox = el('div', 'sl-w');
  const bossEl = el('div', 'sl-boss'); const bossN = el('span'), bossS = el('s'), bossI = el('i'); bossI.append(bossS); bossEl.append(bossN, bossI); bossEl.hidden = true;
  const msgEl = el('div', 'sl-msg');
  const hint = el('div', 'sl-hint', t('sl.hint'));
  const tj = el('button', 'sl-tj', '⤴');
  const card = el('div', 'meg-card');
  const board = el('div', 'meg-board');
  root.append(cv, mm, obj, hud, wbox, bossEl, msgEl, hint, tj, board, card);
  const X = cv.getContext('2d')!;
  const draw = new LandDraw(mm);
  let W = 0, H = 0, DPR = 1, S = 36;
  let sim: SnakeLand | null = null;
  let mode: 'sel' | 'play' | 'card' | 'pause' | 'end' = 'sel';
  let meta: Meta = { ...META0, ...Save.get<Meta>('sl.meta', META0) };
  meta.up = { ...meta.up }; meta.wo = { ...meta.wo };
  let seed = (Math.random() * 1e9) | 0;
  const keys = new Set<string>();
  const mouse = { x: 0, y: 0, on: false };
  let touch = matchMedia('(pointer:coarse)').matches;
  let stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  const racers = new Map<string, Racer>();
  let raceStart = 0, sendT = 0, raf = 0, last = 0, hudSig = '', hintT = 0;
  const lastSnd: Record<string, number> = {};
  const offs: (() => void)[] = [];
  const saveMeta = () => Save.set('sl.meta', meta);
  const owns = (w: WId) => w === 'spit' || !!meta.wo[w];
  const unlocked = (c: Char) => !c.req || meta.bestLv >= c.req;

  const size = () => {
    DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    S = Math.max(26, Math.min(48, Math.min(W, H) / 16)) * DPR;
  };
  const sound = (n: string) => {
    const s = SND[n], now = performance.now();
    if (!s || now - (lastSnd[n] ?? 0) < (n === 'spit' || n === 'kill' || n === 'coin' ? 90 : 40)) return;
    lastSnd[n] = now; ctx.sfx(s);
  };
  const btns = (...b: [string, () => void, boolean?][]) => { const r = el('div', 'meg-btns'); for (const [txt, f, alt] of b) { const x = el('button', alt ? 'alt' : '', txt); x.addEventListener('click', f); r.append(x); } return r; };
  const stat = (...s: string[]) => { const r = el('div', 'sl-stat'); for (const q of s) r.append(el('span', '', q)); return r; };
  const show = () => { card.hidden = false; document.exitPointerLock?.(); };
  const hide = () => { card.hidden = true; last = performance.now(); };

  // ---------- select ----------
  const preview = (c: Char) => {
    const cc = el<HTMLCanvasElement>('canvas'); cc.width = 240; cc.height = 120;
    const x = cc.getContext('2d')!;
    for (let i = 8; i >= 0; i--) { x.fillStyle = i % 3 === 1 ? c.col[1] : c.col[0]; x.beginPath(); x.arc(40 + (8 - i) * 18, 60 + Math.sin(i * 0.9) * 16, 18 - i * 0.9, 0, 6.3); x.fill(); }
    x.fillStyle = c.col[0]; x.beginPath(); x.ellipse(200, 60, 26, 21, 0, 0, 6.3); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(210, 50, 7, 0, 6.3); x.arc(210, 70, 7, 0, 6.3); x.fill();
    x.fillStyle = '#111'; x.beginPath(); x.arc(213, 50, 4, 0, 6.3); x.arc(213, 70, 4, 0, 6.3); x.fill();
    return cc;
  };
  const select = () => {
    mode = 'sel'; sim = null; bossEl.hidden = true; root.classList.add('sel');
    if (!unlocked(CH.find((c) => c.id === meta.ch) ?? CH[0])) meta.ch = 'uzh';
    if (!owns(meta.wp)) meta.wp = 'spit';
    card.replaceChildren();
    card.append(el('div', 'meg-t', t('sl.title')), stat(`◆ ${meta.sc}`, `🏆 ${Save.get('rec.snakeland', 0)}`, `🗺 ${meta.bestLv}/5`));
    const gc = el('div', 'sl-g');
    for (const c of CH) {
      const u = unlocked(c), b = el('button', (c.id === meta.ch ? 'on' : '') + (u ? '' : ' lk'));
      b.append(preview(c), el('b', '', u ? tk('sl.ch.' + c.id) : '🔒 ' + tk('sl.req', { n: c.req ?? 0 })), el('small', '', `❤ ${c.hp} · 💨 ${c.sp}`));
      b.title = u ? tk('sl.chd.' + c.id) : '';
      b.addEventListener('click', () => { if (!u) return ctx.sfx('gateBad'); meta.ch = c.id; saveMeta(); ctx.sfx('click'); select(); });
      gc.append(b);
    }
    const gw = el('div', 'sl-g w');
    for (const id of WIDS) {
      const own = owns(id), b = el('button', (id === meta.wp ? 'on' : '') + (own ? '' : ' lk'));
      b.append(el('i', '', WP[id].i), el('b', '', tk('sl.w.' + id)));
      if (!own) b.append(el('small', '', `🔒 ${WP[id].cost} ◆`));
      b.title = tk('sl.wd.' + id);
      b.addEventListener('click', () => {
        if (!own) { if (meta.sc < WP[id].cost) { ctx.sfx('gateBad'); b.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 200 }); return; } meta.sc -= WP[id].cost; meta.wo[id] = true; ctx.sfx('coin'); } else ctx.sfx('click');
        meta.wp = id; saveMeta(); select();
      });
      gw.append(b);
    }
    const ch = CH.find((c) => c.id === meta.ch)!;
    const desc = el('div', 'sl-desc', `${tk('sl.chd.' + ch.id)}  ·  ${WP[meta.wp].i} ${tk('sl.wd.' + meta.wp)}`);
    const up = el('div', 'sl-up');
    for (const [k, ic] of UPS) {
      const lv = meta.up[k] ?? 0, c = upCost(lv), b = el<HTMLButtonElement>('button');
      const pp = el('span', 'sl-pp'); for (let q = 0; q < 8; q++) pp.append(el('i', q < lv ? 'f' : ''));
      b.append(el('span', 'ic', ic), pp, el('em', '', lv >= 8 ? t('sl.max') : `${c} ◆`));
      b.title = `${tk('sl.up.' + k)}: ${tk('sl.upd.' + k)}`;
      b.disabled = meta.sc < c || lv >= 8;
      b.addEventListener('click', () => { if (meta.sc < c) return; meta.sc -= c; meta.up[k] = lv + 1; saveMeta(); ctx.sfx('coin'); select(); });
      up.append(b);
    }
    card.append(gc, gw, desc, up);
    if (ctx.net.online) card.append(el('div', 'meg-s', t(raceOn() ? 'sl.vsOn' : 'sl.vsHint')));
    card.append(btns([t('sl.go'), () => run()], [t('meg.quit'), () => ctx.stopMinigame(), true]));
    show();
  };
  const raceOn = () => { const r = ctx.shared.get<{ seed: number; at: number } | null>(RACE, null); return !!r && Date.now() - r.at < 20000; };

  // ---------- run ----------
  const run = () => {
    joinRace();
    sim = new SnakeLand(seed, meta.ch as CId, meta.wp, meta, ctx.net.online);
    root.classList.remove('sel');
    mode = 'play'; hide(); hudSig = '';
    hint.classList.remove('off'); hintT = 12;
    sendStatus(true);
  };
  const joinRace = () => {
    if (!ctx.net.online) return;
    const r = ctx.shared.get<{ seed: number; at: number } | null>(RACE, null);
    if (r && Date.now() - r.at < 20000) { seed = r.seed; raceStart = r.at; }
    else { seed = (Math.random() * 1e9) | 0; raceStart = Date.now(); ctx.shared.set(RACE, { seed, at: raceStart }); ctx.net.event('sl.open', { name: ctx.net.nameOf(ctx.net.myId) }); }
    racers.clear();
  };
  const sendStatus = (force = false) => {
    if (!ctx.net.online || !sim) return;
    ctx.net.event('sl.st', { s: raceStart, score: sim.final(), land: sim.lv + 1, hp: Math.round(sim.p.hp), over: sim.over, f: force ? 1 : 0 });
    racers.set(ctx.net.myId, { name: ctx.net.nameOf(ctx.net.myId), score: sim.final(), land: sim.lv + 1, hp: Math.round(sim.p.hp), over: sim.over, at: Date.now() });
  };
  offs.push(
    ctx.net.onEvent('sl.st', (d, from) => {
      const v = d as { s: number; score: number; land: number; hp: number; over: string };
      if (v.s !== raceStart || from === ctx.net.myId) return;
      racers.set(from, { name: ctx.net.nameOf(from), score: v.score, land: v.land, hp: v.hp, over: v.over, at: Date.now() });
    }),
    ctx.net.onEvent('sl.open', (d, from) => { if (from !== ctx.net.myId && mode === 'sel') ctx.hud.toast(t('sl.raceOpen', { p: String((d as { name?: string }).name ?? '') }), false, 5000); }),
    ctx.net.onEvent('sl.curse', (d, from) => {
      const v = d as { s: number; n: number };
      if (from === ctx.net.myId || v.s !== raceStart || !sim || sim.over) return;
      sim.curse(v.n); sim.msgArg = { p: ctx.net.nameOf(from) };
    }),
  );
  const drawBoard = () => {
    if (!ctx.net.online || racers.size < 2) { board.hidden = true; return; }
    board.hidden = false; board.replaceChildren(el('div', 'meg-bt', t('sl.race')));
    const now = Date.now();
    [...racers.entries()].filter(([, r]) => now - r.at < 8000 || r.over).sort((a, b) => b[1].score - a[1].score).forEach(([id, r], i) => {
      const row = el('div', 'meg-br' + (id === ctx.net.myId ? ' me' : '') + (r.over === 'dead' ? ' dead' : ''));
      row.append(el('b', '', `${i + 1}. ${r.name}`), document.createTextNode(` ${r.score} · ${t('sl.landN', { n: r.land })}`));
      board.append(row);
    });
  };

  // ---------- cards / end ----------
  const showCard = (c: Card) => {
    mode = 'card';
    card.replaceChildren(el('div', 'meg-t', tk(c.title, c.arg)), el('div', 'meg-s', tk(c.sub)));
    const row = el('div', 'meg-ch');
    c.opts.forEach((o, i) => {
      const a = o.arg ? { ...o.arg, w: o.arg.w ? tk('sl.w.' + o.arg.w) : '', b: o.arg.b ? tk('sl.br.' + o.arg.b) : '' } : undefined;
      const b = el('button');
      b.append(el('i', '', o.ic), el('b', '', tk(o.key, a)), el('small', '', tk(o.dk)), el('em', '', String(i + 1)));
      b.addEventListener('click', () => pick(i));
      row.append(b);
    });
    card.append(row);
    show();
  };
  const pick = (i: number) => { if (mode !== 'card' || !sim || !sim.cards[0]) return; const o = sim.cards[0].opts[i]; if (!o) return; sim.pick(o); mode = 'play'; hide(); };
  const bank = () => {
    if (!sim) return;
    meta.sc += Math.round(sim.coins); sim.coins = 0;
    meta.bestLv = Math.max(meta.bestLv, sim.done); meta.maxPl = Math.max(meta.maxPl, sim.p.lv);
    if (sim.wave) meta.wave = true;
    saveMeta();
    const best = Save.get('rec.snakeland', 0);
    if (sim.final() > best) Save.set('rec.snakeland', sim.final());
    void ctx.wallet.earn('rec.snakeland', sim.final()); ctx.wallet.track('mini');
    const ach = (f: string, ok: boolean, ic: string) => { if (ok && !ctx.flag(f)) { ctx.flag(f, true); ctx.hud.toast(ic + ' ' + tk(f), true, 4000); } };
    ach('ach.slBoss', meta.bestLv >= 1, '👑'); ach('ach.slAll', meta.bestLv >= 5, '🌋'); ach('ach.slWave', !!meta.wave, '⤴'); ach('ach.slLv', meta.maxPl >= 15, '🧬');
  };
  const landDone = () => {
    if (!sim) return;
    const s = sim;
    if (s.lv + 1 >= BI.length && !s.endless) { win(); return; }
    mode = 'card'; bank();
    card.replaceChildren(el('div', 'meg-t', t('sl.cleared')), stat(`${t('sl.score')}: ${s.final()}`, `◆ ${meta.sc}`, `🐍 ${s.p.lv}`), el('div', 'meg-s', t('sl.next', { b: tk('sl.bi.' + ((s.lv + 1) % BI.length)) })));
    card.append(btns([t('sl.fwd'), () => { s.nextLand(); mode = 'play'; hide(); }]));
    show(); sendStatus(true);
  };
  const win = () => {
    const s = sim!;
    bank(); mode = 'end'; ctx.sfx('win');
    card.replaceChildren(el('div', 'meg-t', t('sl.win')), stat(`${t('sl.score')}: ${s.final()}`, `${t('sl.kills')}: ${s.kills}`, `🏆 ${Save.get('rec.snakeland', 0)}`), el('div', 'meg-s', t('sl.winS')));
    card.append(btns([t('sl.night'), () => { s.endless = true; s.nextLand(); mode = 'play'; hide(); }], [t('sl.menu'), select, true], [t('meg.quit'), () => ctx.stopMinigame(), true]));
    show(); sendStatus(true);
  };
  const dead = () => {
    const s = sim!;
    bank(); mode = 'end'; sendStatus(true);
    setTimeout(() => {
      if (sim !== s) return;
      card.replaceChildren(el('div', 'meg-t', t('sl.dead')), stat(`${t('sl.score')}: ${s.final()}`, t('sl.landN', { n: s.lv + 1 }), `${t('sl.kills')}: ${s.kills}`, `🏆 ${Save.get('rec.snakeland', 0)}`), el('div', 'meg-s', t('sl.deadS')));
      card.append(btns([t('sl.again'), () => run()], [t('sl.menu'), select, true], [t('meg.quit'), () => ctx.stopMinigame(), true]));
      show();
    }, 900);
  };
  const pause = (on: boolean) => {
    if (on && mode === 'play' && sim) {
      mode = 'pause';
      card.replaceChildren(el('div', 'meg-t', t('sl.pause')), stat(`${t('sl.score')}: ${sim.final()}`, t('sl.landN', { n: sim.lv + 1 }), `◆ ${Math.round(sim.coins)}`));
      card.append(btns([t('meg.resume'), () => pause(false)], [t('sl.menu'), () => { bank(); select(); }, true], [t('meg.quit'), () => ctx.stopMinigame(), true]));
      show();
    } else if (!on && mode === 'pause') { mode = 'play'; hide(); }
  };

  // ---------- input ----------
  const DIG: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2 };
  const kd = (e: KeyboardEvent) => {
    keys.add(e.code);
    if (mode === 'card' && DIG[e.code] !== undefined && sim?.cards[0]) pick(DIG[e.code]);
    else if (mode === 'play') { if (e.code === 'Space' && !e.repeat) sim?.jump(); if (e.code === 'KeyE') sim?.use(); }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(true); else if (mode === 'pause') pause(false); }
    if (e.code === 'KeyR' && mode === 'end' && sim?.over) run();
    if (/^(Arrow|Space|Key[WASDEQRP]|Digit|Escape)/.test(e.code)) { e.preventDefault(); e.stopPropagation(); }
  };
  const ku = (e: KeyboardEvent) => { keys.delete(e.code); if (/^(Arrow|Space|Key[WASDE])/.test(e.code)) e.stopPropagation(); };
  cv.addEventListener('mousemove', (e) => { if (touch) return; mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; });
  cv.addEventListener('mousedown', (e) => { if (e.button === 2) sim?.jump(); });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touch = true; mouse.on = false; root.classList.add('touch');
    if (mode === 'play' && e.clientX < W * 0.55) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; cv.setPointerCapture(e.pointerId); }
  });
  cv.addEventListener('pointermove', (e) => { if (!stick || e.pointerId !== stick.id) return; stick.dx = (e.clientX - stick.x) / 50; stick.dy = (e.clientY - stick.y) / 50; });
  const sEnd = (e: PointerEvent) => { if (stick && e.pointerId === stick.id) stick = null; };
  cv.addEventListener('pointerup', sEnd); cv.addEventListener('pointercancel', sEnd);
  tj.addEventListener('pointerdown', (e) => { e.preventDefault(); sim?.jump(); });
  const onVis = () => { if (document.hidden) pause(true); };

  // ---------- HUD ----------
  const updHud = (s: SnakeLand) => {
    const p = s.p;
    hpB.style.width = (100 * p.hp) / p.mhp + '%'; xpB.style.width = (100 * p.xp) / p.next + '%';
    hLv.textContent = `🐍 ${tk('sl.ch.' + p.c.id)} · ${t('sl.lvl', { n: p.lv })}`; hSc.textContent = `${t('sl.score')} ${s.final()}`;
    info.textContent = `❤ ${Math.ceil(p.hp)}/${p.mhp} · ◆ ${Math.round(s.coins)}` + (p.hood > 0 ? ` · 🛡 ${Math.ceil(p.hood)}` : '');
    const left = s.nests.filter((n) => !n.dead).length;
    obj.textContent = `${tk('sl.bi.' + (s.lv % BI.length))}${s.lv >= BI.length ? ' · ' + t('sl.nightS') : ''} · ${s.portal ? t('sl.o.portal') : s.boss ? t('sl.o.boss') : t('sl.o.nests', { n: left })}`;
    bossEl.hidden = !s.boss;
    if (s.boss) { bossN.textContent = tk('sl.boss.' + (s.lv % BI.length)); bossS.style.width = (100 * Math.max(0, s.boss.hp)) / s.boss.mhp + '%'; }
    const sig = p.w.id + p.w.l;
    if (sig !== hudSig) {
      hudSig = sig; wbox.replaceChildren();
      const a = el('div', 'on'); a.append(WP[p.w.id].i, el('em', '', String(p.w.l)), el('s'));
      const j = el('div', 'jp'); j.append(el('b', '', '␣'), '⤴', el('s'));
      wbox.append(a, j);
    }
    const [wd, jd] = wbox.children;
    (wd.lastChild as HTMLElement).style.height = (WP[p.w.id].passive ? 0 : (Math.max(0, p.w.cd) / WP[p.w.id].cd) * 100) + '%';
    (jd.lastChild as HTMLElement).style.height = (Math.max(0, p.jcd) / p.jcdM) * 100 + '%';
    if (s.msgT > 0) {
      const a: Record<string, string | number> = { ...s.msgArg };
      if (typeof a.b === 'number') a.b = tk((s.msg === 'sl.m.boss' || s.msg === 'sl.m.bossDown' ? 'sl.boss.' : 'sl.bi.') + a.b);
      msgEl.textContent = tk(s.msg, a); msgEl.classList.add('on');
    } else msgEl.classList.remove('on');
  };

  // ---------- frame ----------
  const label = (k: 'nest' | 'boss' | 'portal') => t(('sl.tg.' + k) as Key);
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const s = sim;
    if (s && (mode === 'play' || (mode === 'end' && s.over))) {
      let ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      let iy = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
      if (stick) { const l = Math.hypot(stick.dx, stick.dy); ix = l > 1 ? stick.dx / l : stick.dx; iy = l > 1 ? stick.dy / l : stick.dy; }
      let aim: { a: number; d: number } | null = null;
      if (mouse.on && !touch) { const wx = (mouse.x * DPR - cv.width / 2) / S + draw.cam.x, wy = (mouse.y * DPR - cv.height / 2) / S + draw.cam.y; aim = { a: Math.atan2(wy - s.p.y, wx - s.p.x), d: Math.hypot(wx - s.p.x, wy - s.p.y) }; }
      const wasOver = s.over;
      const r = mode === 'play' ? s.step(dt, ix, iy, aim) : (s.step(dt, 0, 0, null), '');
      for (const e of s.ev) {
        sound(e);
        if (e === 'nest' && ctx.net.online) ctx.net.event('sl.curse', { s: raceStart, n: 2 });
        if (e === 'bossDown' && ctx.net.online) ctx.net.event('sl.curse', { s: raceStart, n: 4 });
      }
      s.ev.length = 0;
      if (!wasOver && s.over === 'dead') dead();
      else if (r === 'portal') landDone();
      else if (mode === 'play' && s.cards.length) showCard(s.cards[0]);
      if ((sendT += dt) > 1) { sendT = 0; sendStatus(); drawBoard(); }
      if (hintT > 0 && (hintT -= dt) <= 0) hint.classList.add('off');
    }
    if (s) { draw.render(s, { X, w: cv.width, h: cv.height, DPR, S, mouse, label, useKey: touch ? '👆' : 'E' }); updHud(s); }
    else { X.setTransform(1, 0, 0, 1, 0, 0); X.fillStyle = '#0d0b14'; X.fillRect(0, 0, cv.width, cv.height); }
  };
  // touch: tap a chest/shrine when standing next to it
  cv.addEventListener('click', () => { if (touch && mode === 'play') sim?.use(); });

  return {
    id: 'snakeland',
    music: 'fight',
    start() {
      ctx.input.unlock();
      ctx.input.blocked = true;
      ctx.engine.hidden = true;
      if (touch) root.classList.add('touch');
      document.body.append(root);
      size();
      addEventListener('resize', size);
      addEventListener('keydown', kd, true);
      addEventListener('keyup', ku, true);
      document.addEventListener('visibilitychange', onVis);
      select();
      const jr = (window as unknown as { jr?: Record<string, unknown> }).jr;
      if (jr) jr.sl = { sim: () => sim, run };
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    action: () => true,
    stop() {
      if (sim && !sim.over && (mode === 'play' || mode === 'pause' || mode === 'card')) bank();
      cancelAnimationFrame(raf);
      removeEventListener('resize', size);
      removeEventListener('keydown', kd, true);
      removeEventListener('keyup', ku, true);
      document.removeEventListener('visibilitychange', onVis);
      offs.forEach((f) => f());
      ctx.input.blocked = false;
      ctx.engine.hidden = false;
      root.remove();
    },
  };
}
