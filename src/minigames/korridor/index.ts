/**
 * «Которидор» shell: weapon pick, rune cards, the shop between tiers, HUD, pause / end screens and
 * the versus mode (same as the megalodon one: everyone who starts within 20 s gets the same seed —
 * same packs, same drops — and a 1 Hz status event feeds a live scoreboard).
 * The 3D stage is rendered through the engine's own post chain via engine.setView().
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';
import { HW, RUNES, STAGES, leakMax, needXp, Sim, type RKey, type SKey, type WKind } from './sim';
import { KScene } from './scene';
import { KMusic } from './music';
import { KSfx } from './sfx';
import { badgeUrl, iconUrl, img } from './art';

interface Racer { name: string; score: number; st: number; hp: number; over: string }
const RACE = 'korr.race';

export function korridor(ctx: WorldContext, onExit?: (won: boolean) => void): Minigame {
  const root = document.createElement('div');
  root.id = 'korr';
  const hud = el('div', 'kr-hud'), bossBar = el('div', 'kr-boss'), msg = el('div', 'kr-msg'), hurtEl = el('div', 'kr-hurt'), tip = el('div', 'kr-tip', t('kr.tip'));
  const xpBar = el('div', 'kr-xp'), card = el('div', 'meg-card'), board = el('div', 'meg-board'), dashBtn = el('button', 'kr-dash');
  const flash = el('div', 'kr-flash'), pops = el('div', 'kr-pops');
  dashBtn.append(img(iconUrl('dash', 96)));
  bossBar.append(el('b'), el('i'));
  xpBar.append(el('i'));
  root.append(hurtEl, flash, pops, hud, xpBar, bossBar, msg, tip, board, dashBtn, card);
  card.hidden = true; board.hidden = true; bossBar.hidden = true;
  const scn = new KScene();
  let music: KMusic | null = null;
  let snd: KSfx | null = null;
  let dropSeen = 0;
  let sim: Sim | null = null;
  let mode: 'pick' | 'play' | 'card' | 'pause' | 'end' = 'pick';
  let seed = (Math.random() * 1e9) | 0, raceStart = 0, sendT = 0, raf = 0, last = 0, won = false;
  const keys = new Set<string>();
  let ptr: number | null = null;
  const racers = new Map<string, Racer>();
  const offs: (() => void)[] = [];
  let prevGrade = 'room';
  let cardPick: ((i: number) => void) | null = null, cardN = 0, cardSkip: (() => void) | null = null;

  function el(tag: string, cls = '', text?: string): HTMLElement { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  const size = () => { scn.resize(innerWidth, innerHeight); };
  const sfx = (n: string) => snd?.play(n);

  // ---------- cards ----------
  const showCard = (title: string, sub: string, items: { ic: string; nm: string; ds: string; tag?: string; price?: number; off?: boolean }[], pick: (i: number) => void, skip?: () => void) => {
    card.replaceChildren(el('div', 'meg-t', title), el('div', 'meg-s', sub));
    const row = el('div', 'meg-ch');
    items.forEach((it, i) => {
      const b = el('button') as HTMLButtonElement;
      const ico = el('i'); ico.append(img(badgeUrl(it.ic, 112)));
      const em = el('em', '', String(i + 1) + (it.tag ? ' · ' + it.tag : ''));
      if (it.price !== undefined) { em.append(' · ', img(iconUrl('coin', 32), 'kr-ci'), ' ' + it.price); }
      b.append(ico, el('b', '', it.nm), el('small', '', it.ds), em);
      b.disabled = !!it.off;
      if (it.off) { b.classList.add('poor'); b.title = t('kr.poor'); }
      b.addEventListener('click', () => { if (!b.disabled) pick(i); });
      row.append(b);
    });
    card.append(row);
    if (skip) { const r = el('div', 'meg-btns'), s = el('button', 'alt', t('kr.next')); s.addEventListener('click', skip); r.append(s); card.append(r); }
    card.hidden = false;
    cardPick = (i) => { if (!items[i]?.off) pick(i); };
    cardN = items.length; cardSkip = skip ?? null;
  };
  const closeCard = () => { card.hidden = true; cardPick = null; cardSkip = null; mode = 'play'; last = performance.now(); music?.sync(sim!.t); };
  const runeItem = (k: RKey) => ({ ic: k as string, nm: t(('kr.r.' + k) as Key), ds: t(('kr.rd.' + k) as Key), tag: RUNES[k].evo ? t('kr.evo') : k === 'fish' ? '' : t('kr.lv', { n: sim!.R[k] + 1 }) });
  const firstPick = () => {
    mode = 'pick';
    const ws: WKind[] = ['claw', 'yarn', 'laser'];
    showCard(t('kr.pickW'), t('kr.pickWs'), ws.map((w) => ({ ic: w as string, nm: t(('kr.w.' + w) as Key), ds: t(('kr.wd.' + w) as Key) })), (i) => {
      sim = new Sim(seed, ws[i]);
      sim.onSfx = sfx;
      snd?.stop(); snd = new KSfx(); dropSeen = 0;
      sim.say('start', 2.2);
      scn.reset();
      won = false;
      music?.stop();
      music = new KMusic();
      closeCard();
      tip.style.opacity = '1';
      setTimeout(() => (tip.style.opacity = '0'), 5000);
    });
  };
  const runeCard = (): boolean => {
    const s = sim!;
    if (s.pend <= 0) return false;
    const offer = s.runeOffer();
    s.pend--;
    if (!offer.length) return false;
    mode = 'card';
    ctx.sfx('fix');
    showCard(t('kr.rune'), t('kr.runeS'), offer.map(runeItem), (i) => { s.takeRune(offer[i]); closeCard(); });
    return true;
  };
  const shopCard = () => {
    const s = sim!;
    mode = 'card';
    const list = s.shopOffer();
    showCard(t('kr.shop'), t('kr.coins', { n: s.coins }), list.map((k: SKey) => ({ ic: k as string, nm: t(('kr.s.' + k) as Key), ds: t(('kr.sd.' + k) as Key), price: s.price(k), off: s.coins < s.price(k) })),
      (i) => { if (s.buy(list[i])) { ctx.sfx('pickup'); shopCard(); } },
      () => { s.nextStage(); closeCard(); });
  };
  const pause = (on: boolean) => {
    if (on && mode === 'play') {
      mode = 'pause';
      card.replaceChildren(el('div', 'meg-t', t('kr.pause')), el('div', 'meg-s', sim ? t('kr.sum', { k: sim.kills, c: sim.maxCombo, s: sim.final(), st: sim.stage }) : ''));
      const row = el('div', 'meg-btns');
      const r = el('button', '', t('meg.resume')); r.addEventListener('click', () => pause(false));
      const q = el('button', 'alt', t('meg.quit')); q.addEventListener('click', () => ctx.stopMinigame());
      row.append(r, q); card.append(row); card.hidden = false;
    } else if (!on && mode === 'pause') { card.hidden = true; mode = 'play'; last = performance.now(); music?.sync(sim!.t); }
  };
  const finish = () => {
    const s = sim!;
    mode = 'end';
    const win = s.over === 'win', fin = s.final(), best = Save.get('rec.korr', 0);
    if (fin > best) Save.set('rec.korr', fin);
    void ctx.wallet.earn('rec.korr', fin); ctx.wallet.track('mini');
    if (win) { won = true; if (!ctx.flag('ach.catrun')) { ctx.flag('ach.catrun', true); ctx.hud.toast(t('kr.unlock'), true, 4500); } }
    sendStatus();
    card.replaceChildren(el('div', 'meg-t', t(win ? 'kr.win' : 'kr.dead')), el('div', 'meg-s', t(win ? 'kr.winS' : 'kr.deadS')),
      el('div', 'meg-s', t('kr.sum', { k: s.kills, c: s.maxCombo, s: fin, st: s.endless ? '∞' : s.stage })),
      el('div', 'meg-big', String(fin)), el('div', 'meg-s', fin > best ? t('meg.newBest') : t('meg.best', { n: Math.max(best, fin) })));
    const row = el('div', 'meg-btns');
    if (win) { const e = el('button', '', t('kr.endless')); e.addEventListener('click', () => { s.goEndless(); closeCard(); }); row.append(e); }
    const a = el('button', win ? 'alt' : '', t('meg.again')); a.addEventListener('click', () => { seed = (Math.random() * 1e9) | 0; racers.clear(); joinRace(); firstPick(); });
    const q = el('button', 'alt', t('meg.quit')); q.addEventListener('click', () => ctx.stopMinigame());
    row.append(a, q); card.append(row); card.hidden = false;
  };

  // ---------- versus ----------
  const joinRace = () => {
    if (!ctx.net.online) return;
    const r = ctx.shared.get<{ seed: number; at: number } | null>(RACE, null);
    if (r && Date.now() - r.at < 20000) { seed = r.seed; raceStart = r.at; }
    else { raceStart = Date.now(); ctx.shared.set(RACE, { seed, at: raceStart }); ctx.net.event('korr.open', { name: ctx.net.nameOf(ctx.net.myId) }); ctx.events.open(t('pr.r.korr')); }
  };
  const sendStatus = () => {
    if (!ctx.net.online || !sim) return;
    ctx.net.event('korr.st', { s: raceStart, score: sim.final(), st: sim.endless ? 4 : sim.stage, hp: sim.hp, over: sim.over });
  };
  offs.push(
    ctx.net.onEvent('korr.st', (d, from) => {
      const v = d as { s: number; score: number; st: number; hp: number; over: string };
      if (v.s === raceStart) racers.set(from, { name: ctx.net.nameOf(from), score: v.score, st: v.st, hp: v.hp, over: v.over });
    }),
    ctx.net.onEvent('korr.open', (d, from) => { if (from !== ctx.net.myId) ctx.hud.toast(t('kr.raceOpen', { p: String((d as { name?: string }).name ?? '') }), false, 5000); }),
  );
  const drawBoard = () => {
    if (!ctx.net.online || racers.size < 2) { board.hidden = true; return; }
    board.hidden = false;
    board.replaceChildren(el('div', 'meg-bt', t('kr.race')));
    [...racers.entries()].sort((a, b) => b[1].score - a[1].score).forEach(([id, r], i) => {
      const row = el('div', 'meg-br' + (id === ctx.net.myId ? ' me' : '') + (r.over === 'dead' ? ' dead' : ''));
      row.append(el('span', '', `${i + 1}. `), el('b', '', r.name), el('span', '', ` ${r.st > 3 ? '∞' : r.st}/3 · ${r.score}`));
      board.append(row);
    });
  };

  // ---------- HUD ----------
  let hudKey = '';
  const drawHud = () => {
    const s = sim;
    if (!s) { hud.replaceChildren(); return; }
    const runes = RKEYS_OWNED(s);
    const key = [s.hp, s.max, s.coins, s.dashCd > 0, s.leak, s.mult(), runes.map((k) => k + s.R[k]).join(), s.stage, s.boss ? 1 : 0, s.final(), s.sec, s.endless, s.purrOn].join('|');
    if (key !== hudKey) {
      hudKey = key;
      const hp = el('span', 'kr-hp');
      for (let j = 0; j < s.max; j++) hp.append(img(iconUrl(j < s.hp ? 'heart' : 'heartOff', 40)));
      const lk = el('span', 'kr-lk');
      lk.title = t('kr.leakT');
      for (let j = 0; j < leakMax(s.endless, s.eT, s.stage); j++) lk.append(el('i', j < s.leak ? 'on' : ''));
      const sec = el('span', 'kr-sec ' + s.sec, t(('kr.sec.' + s.sec) as Key));
      const coins = el('span', 'kr-co'); coins.append(img(iconUrl('coin', 40)), String(s.coins));
      const dash = el('span', 'kr-ds' + (s.dashCd > 0 ? ' off' : '')); dash.append(img(iconUrl('dash', 40)));
      const rn = el('span', 'kr-rn');
      for (const k of runes) { const r = el('span'); r.append(img(badgeUrl(k, 48))); if (s.R[k] > 1) r.append(el('b', '', String(s.R[k]))); rn.append(r); }
      hud.replaceChildren(hp, coins, dash, lk,
        ...(s.mult() > 1 ? [el('span', 'kr-cb', '×' + s.mult())] : []), rn, sec,
        el('span', 'kr-t', (s.endless ? '∞' : t('kr.tier', { n: s.stage, m: STAGES })) + ' · ' + s.final()));
    }
    (xpBar.firstChild as HTMLElement).style.width = `${(s.xp / needXp(s.lv)) * 100}%`;
    xpBar.hidden = s.endless;
    // drop: white flash on entry, the screen edge pulses with the kick
    if (s.dropN !== dropSeen) { dropSeen = s.dropN; flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); }
    root.style.setProperty('--kick', s.dropping ? String(Math.exp(-((s.bar * 4) % 1) * 6)) : '0');
    snd?.duck(s.dropping);
    for (const p of s.pops) {
      const [px, py] = scn.project(p.x, 0.8, p.z, innerWidth, innerHeight);
      const f = el('div', 'kr-pop'); f.append(img(iconUrl('coin', 40)), p.txt);
      f.style.left = px + 'px'; f.style.top = py + 'px';
      pops.append(f); setTimeout(() => f.remove(), 1100);
    }
    s.pops.length = 0;
    bossBar.hidden = !s.boss;
    if (s.boss) {
      bossBar.firstChild!.textContent = t(('kr.boss' + s.bossIdx) as Key);
      (bossBar.lastChild as HTMLElement).style.setProperty('--w', `${(s.boss.hp / s.boss.hp0) * 100}%`);
    }
    hurtEl.style.opacity = String(s.hurtT);
    dashBtn.style.opacity = s.dashCd > 0 ? '.35' : '1';
    if (s.msgT > 0) {
      msg.textContent = t(('kr.m.' + s.msg) as Key, { n: s.msgArg });
      msg.style.opacity = String(Math.min(1, s.msgT * 2));
      msg.classList.toggle('drop', s.msg === 'drop');
    } else msg.style.opacity = '0';
    root.classList.toggle('dropping', s.dropping);
  };
  // dev server only: lets a headless check reach the running sim
  if (import.meta.env.DEV) (window as unknown as { korr?: unknown }).korr = { get sim() { return sim; }, scn };
  const RKEYS_OWNED = (s: Sim) => (Object.keys(s.R) as RKey[]).filter((k) => s.R[k] && k !== 'fish' && RUNES[k]);

  // ---------- input ----------
  const DIG: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Numpad5: 4 };
  const ptrX = (cx: number) => (cx / innerWidth - 0.5) * 2 * HW * 1.15;
  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (down) keys.add(e.code); else keys.delete(e.code);
    e.stopPropagation();
    if (!down) return;
    if (cardPick && DIG[e.code] !== undefined && DIG[e.code] < cardN) { cardPick(DIG[e.code]); e.preventDefault(); return; }
    if (cardSkip && e.code === 'Enter') { cardSkip(); e.preventDefault(); return; }
    if (mode === 'play' && !e.repeat && (e.code === 'Space' || e.code.startsWith('Shift'))) {
      const dir = e.code === 'Space' ? 0 : (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      sim?.tryDash(dir, ptr);
    }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(true); else if (mode === 'pause') pause(false); }
    if (/^(Arrow|Space|Key[WASDQE]|Enter)/.test(e.code)) e.preventDefault();
  };
  const kd = (e: KeyboardEvent) => onKey(e, true), ku = (e: KeyboardEvent) => onKey(e, false);
  root.addEventListener('pointermove', (e) => { if (e.target === root || e.pointerType !== 'mouse' || mode === 'play') ptr = ptrX(e.clientX); });
  root.addEventListener('pointerdown', (e) => {
    if (mode !== 'play' || (e.target as HTMLElement).closest('button')) return;
    if (e.button === 2) { sim?.tryDash(0, ptr); return; }
    ptr = ptrX(e.clientX);
  });
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  dashBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); sim?.tryDash(0, ptr); });
  const onVis = () => { if (document.hidden) pause(true); };

  // ---------- frame ----------
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const s = sim;
    if (s && mode === 'play') {
      const mv = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      if (mv) ptr = null;
      s.step(dt, mv, ptr);
      music?.update(s.t, s.sec, s.stage, !!s.boss, s.secK);
      if (s.stageClear && !s.D.length && s.Cn.length === 0) {
        if (s.stage >= STAGES) { s.over = 'win'; finish(); }
        else shopCard();
      } else if (s.over) finish();
      else if (s.pend > 0 && !s.boss) runeCard();
      if ((sendT += dt) > 1) {
        sendT = 0; sendStatus();
        if (ctx.net.online) racers.set(ctx.net.myId, { name: ctx.net.nameOf(ctx.net.myId), score: s.final(), st: s.endless ? 4 : s.stage, hp: s.hp, over: s.over });
        drawBoard();
      }
    }
    if (s) scn.render(s, dt, mode === 'play');
    drawHud();
  };

  return {
    id: 'korridor',
    music: null,
    start() {
      ctx.input.unlock();
      ctx.input.blocked = true;
      ctx.engine.setView(scn.scene, scn.camera);
      prevGrade = ctx.engine.grade.key;
      ctx.engine.grade.set('korr', true);
      document.body.append(root);
      size();
      addEventListener('resize', size);
      addEventListener('keydown', kd, true);
      addEventListener('keyup', ku, true);
      document.addEventListener('visibilitychange', onVis);
      joinRace();
      firstPick();
      // idle stage behind the weapon pick
      sim = null;
      const idle = new Sim(1, 'claw');
      scn.render(idle, 0, false);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    action: () => true,
    stop() {
      cancelAnimationFrame(raf);
      music?.stop();
      snd?.stop();
      removeEventListener('resize', size);
      removeEventListener('keydown', kd, true);
      removeEventListener('keyup', ku, true);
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
