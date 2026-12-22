/**
 * «Которидор» shell: weapon pick, rune cards, the shop between tiers, HUD, pause / end screens. With company it is one
 * shared run (`net.ts`): no pause, runes are read behind a shield, the shop waits for everybody.
 * The 3D stage is rendered through the engine's own post chain via engine.setView().
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import { COOP_COL } from '@/game/coop';
import type { EvStart } from '@/game/events';
import { gameLoop } from '@/engine/ticker';
import type { Minigame, WorldContext } from '@/game/types';
import { HW, RUNES, STAGES, needXp, Sim, type RKey, type SKey, type WKind } from './sim';
import { Party } from './net';
import { KScene } from './scene';
import { KMusic } from './music';
import { KSfx } from './sfx';
import { badgeUrl, iconUrl, img } from './art';

/** seconds to choose a rune / to stand in the shop in a shared run */
const CARD_T = 10, SHOP_T = 40;

export function korridor(ctx: WorldContext, onExit?: (won: boolean) => void, e?: EvStart): Minigame {
  const party = e && e.players.length > 1 ? new Party(ctx, e) : null;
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
  let last = 0, won = false, boardT = 0, waitT = 0, cardT = 0, prevT = 0;
  let stopLoop = () => {};
  /** in the shop between tiers (shared run): 1 = buying, 2 = done, waiting for the others */
  let shop: 0 | 1 | 2 = 0;
  const keys = new Set<string>();
  let ptr: number | null = null;
  let prevGrade = 'room';
  let cardPick: ((i: number) => void) | null = null, cardN = 0, cardSkip: (() => void) | null = null;

  function el(tag: string, cls = '', text?: string): HTMLElement { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  const size = () => { scn.resize(innerWidth, innerHeight); };
  const sfx = (n: string) => snd?.play(n);

  // ---------- cards ----------
  const timer = (sec: number) => { cardT = sec; const bar = el('div', 'meg-time'); bar.style.animationDuration = sec + 's'; card.append(bar); };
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
  const closeCard = () => { card.hidden = true; shop = 0; cardPick = null; cardSkip = null; mode = 'play'; last = performance.now(); music?.sync(sim!.t); };
  const runeItem = (k: RKey) => ({ ic: k as string, nm: t(('kr.r.' + k) as Key), ds: t(('kr.rd.' + k) as Key), tag: RUNES[k].evo ? t('kr.evo') : k === 'fish' ? '' : t('kr.lv', { n: sim!.R[k] + 1 }) });
  const firstPick = () => {
    mode = 'pick';
    const ws: WKind[] = ['claw', 'yarn', 'laser'];
    showCard(t('kr.pickW'), t('kr.pickWs'), ws.map((w) => ({ ic: w as string, nm: t(('kr.w.' + w) as Key), ds: t(('kr.wd.' + w) as Key) })), (i) => {
      sim = new Sim((Math.random() * 1e9) | 0, ws[i]);
      if (party) { sim.party = party; party.sim = sim; party.picked = true; const n = e!.players.length; sim.x = ((party.coop.meI + 0.5) / n - 0.5) * 2 * (HW - 0.5); }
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
    if (party) timer(CARD_T);
    return true;
  };
  const shopCard = () => {
    const s = sim!;
    const left = shop === 1 ? cardT : SHOP_T;
    mode = 'card'; shop = 1;
    const list = s.shopOffer();
    showCard(t('kr.shop'), t('kr.coins', { n: s.coins }), list.map((k: SKey) => ({ ic: k as string, nm: t(('kr.s.' + k) as Key), ds: t(('kr.sd.' + k) as Key), price: s.price(k), off: s.coins < s.price(k) })),
      (i) => { if (s.buy(list[i])) { ctx.sfx('pickup'); shopCard(); } },
      () => { if (party) shopWait(); else { s.nextStage(); closeCard(); } });
    if (party) timer(left);
  };
  /** I am done shopping: the next tier starts when everyone is. */
  const shopWait = () => {
    shop = 2;
    party!.shopDone = sim!.stage;
    cardPick = null; cardSkip = null;
    card.replaceChildren(el('div', 'meg-t', t('kr.shopOk')), waitL);
  };
  const waitL = el('div', 'meg-s');
  if (party) party.onStage = () => { if (mode === 'card' || mode === 'end') closeCard(); };
  /** Each frame of a shared run: who are we waiting for? */
  const gather = (dt: number) => {
    const p = party!;
    if (cardPick && mode !== 'end' && (cardT -= dt) <= 0) { if (shop === 1) shopWait(); else cardPick((Math.random() * cardN) | 0); }
    if (!p.on && p.picked && p.lead && (!p.waiting.length || (waitT += dt) > CARD_T + 8)) p.on = true;
    const s = sim;
    if (!s) return;
    s.guard = mode === 'card';
    if (shop === 2) {
      const w = p.shopping(s.stage);
      waitL.textContent = t('co.wait', { p: w.map((m) => m.name).join(', ') || '…' });
      if (p.lead && !w.length) { s.nextStage(); closeCard(); }
    }
    if (mode === 'end' && s.over === 'win') {
      const [n, all] = p.endless;
      if (endB) endB.textContent = t('kr.endless') + (n ? ` · ${n}/${p.n}` : '');
      if (p.lead && all) { p.wantEndless = false; s.goEndless(); closeCard(); }
    }
  };
  let endB: HTMLElement | null = null;
  const pause = (on: boolean) => {
    if (on && mode === 'play') {
      mode = 'pause';
      card.replaceChildren(el('div', 'meg-t', t(party ? 'meg.menu' : 'kr.pause')), el('div', 'meg-s', party ? t('meg.noPause') : sim ? t('kr.sum', { k: sim.kills, c: sim.maxCombo, s: sim.final(), st: sim.stage }) : ''));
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
    party?.coop.send();
    card.replaceChildren(el('div', 'meg-t', t(win ? 'kr.win' : 'kr.dead')), el('div', 'meg-s', t(win ? 'kr.winS' : 'kr.deadS')),
      el('div', 'meg-s', t('kr.sum', { k: s.kills, c: s.maxCombo, s: fin, st: s.endless ? '∞' : s.stage })),
      el('div', 'meg-big', String(fin)), el('div', 'meg-s', fin > best ? t('meg.newBest') : t('meg.best', { n: Math.max(best, fin) })));
    const row = el('div', 'meg-btns');
    if (party) { card.append(table); results(); }
    if (win) { endB = el('button', '', t('kr.endless')); endB.addEventListener('click', () => { if (party) party.wantEndless = true; else { s.goEndless(); closeCard(); } }); row.append(endB); }
    const a = el('button', win ? 'alt' : '', t('meg.again')); a.addEventListener('click', () => { if (party) ctx.events.again(); else firstPick(); });
    const q = el('button', 'alt', t('meg.quit')); q.addEventListener('click', () => ctx.stopMinigame());
    row.append(a, q); card.append(row); card.hidden = false;
  };

  // ---------- team ----------
  const table = el('div', 'co-res'), names = el('div', 'co-names');
  root.insertBefore(names, card);
  const team = () => [
    { me: true, i: party!.coop.meI, name: ctx.net.nameOf(ctx.net.myId), k: sim?.kills ?? 0, q: sim?.final() ?? 0, h: sim ? sim.hp / sim.max : 1, down: !!sim?.down, gone: false },
    ...party!.coop.mates.map((m) => ({ me: false, i: m.i, name: m.name, k: m.p?.k ?? 0, q: m.p?.q ?? 0, h: m.p ? m.p.h / m.p.m : 0, down: m.p?.s === 1, gone: m.gone })),
  ];
  const results = () => table.replaceChildren(...team().sort((a, b) => b.q - a.q).map((r, i) => {
    const row = el('div', 'co-r' + (r.me ? ' me' : '')), nm = el('b', '', r.name);
    nm.style.color = COOP_COL[r.i % COOP_COL.length];
    row.append(el('i', '', String(i + 1)), nm, el('span', '', t('kr.dogs', { n: r.k })), el('em', '', String(r.q)));
    return row;
  }));
  const drawBoard = () => {
    board.hidden = false;
    board.replaceChildren(...team().map((r) => {
      const row = el('div', 'co-m' + (r.gone ? ' gone' : r.down ? ' down' : '')), nm = el('b', '', r.name), bar = el('i');
      nm.style.color = COOP_COL[r.i % COOP_COL.length];
      bar.style.setProperty('--h', String(Math.max(0, r.h)));
      row.append(nm, el('span', '', r.gone ? t('co.left') : r.down ? t('co.down') : String(r.k)), bar);
      return row;
    }));
  };
  /** Name tags over the cats, with the ring of help over a fallen one. */
  const tags = new Map<string, HTMLElement>();
  const drawNames = () => {
    const s = sim;
    if (!s) return;
    const seen = new Set<string>();
    const put = (id: string, name: string, i: number, x: number, down: boolean, rev: number) => {
      seen.add(id);
      let g = tags.get(id);
      if (!g) { g = el('div', 'co-tag'); g.append(el('b', '', name), el('i')); g.style.color = COOP_COL[i % COOP_COL.length]; names.append(g); tags.set(id, g); }
      const [px, py] = scn.project(x, down ? 0.9 : 1.5, 0, innerWidth, innerHeight);
      g.style.transform = `translate(${px.toFixed(0)}px, ${py.toFixed(0)}px) translate(-50%, -100%)`;
      g.classList.toggle('down', down);
      g.style.setProperty('--h', String(rev));
    };
    party!.mates.forEach((m) => put(m.m.id, m.m.name, m.m.i, m.x, m.p.s === 1, m.p.b / 100));
    if (s.down) put('me', t('co.down'), party!.coop.meI, s.x, true, s.rev);
    tags.forEach((g, id) => { if (!seen.has(id)) { g.remove(); tags.delete(id); } });
    names.hidden = mode === 'end';
  };

  // ---------- HUD ----------
  let hudKey = '';
  const drawHud = () => {
    const s = sim;
    if (!s) { hud.replaceChildren(); return; }
    const runes = RKEYS_OWNED(s);
    const key = [s.hp, s.max, s.coins, s.dashCd > 0, s.leak, s.mult(), runes.map((k) => k + s.R[k]).join(), s.stage, s.boss ? 1 : 0, s.final(), s.sec, s.endless, s.purrOn, s.leakCap()].join('|');
    if (key !== hudKey) {
      hudKey = key;
      const hp = el('span', 'kr-hp');
      for (let j = 0; j < s.max; j++) hp.append(img(iconUrl(j < s.hp ? 'heart' : 'heartOff', 40)));
      const lk = el('span', 'kr-lk');
      lk.title = t('kr.leakT');
      for (let j = 0; j < s.leakCap(); j++) lk.append(el('i', j < s.leak ? 'on' : ''));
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
  const onVis = () => { if (document.hidden && !party) pause(true); };

  // ---------- frame ----------
  const frame = (now: number) => {
    const dt = Math.max(0, Math.min(party ? 0.1 : 0.05, (now - last) / 1000));
    last = now;
    if (party) gather(dt);
    const s = sim;
    if (s && (party ? party.on && mode !== 'end' : mode === 'play')) {
      const mv = mode !== 'play' ? 0 : (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      if (mv) ptr = null;
      if (mode !== 'play') ptr = null;
      s.step(dt, mv, ptr);
      if (Math.abs(s.t - prevT - dt) > 0.3) music?.sync(s.t); // the lead's clock moved mine
      prevT = s.t;
      music?.update(s.t, s.sec, s.stage, !!s.boss, s.secK);
      if (shop) { if (s.over) finish(); }
      else if (s.stageClear && !s.D.length && s.Cn.length === 0) {
        if (s.stage >= STAGES) { s.over = 'win'; finish(); }
        else shopCard();
      } else if (s.over) finish();
      else if (s.pend > 0 && !s.boss && mode === 'play' && !s.down) runeCard();
    }
    if (party) {
      party.step(dt);
      drawNames();
      if ((boardT -= dt) <= 0) { boardT = 0.25; drawBoard(); if (mode === 'end') results(); }
    }
    if (s) scn.render(s, dt, mode === 'play' || (!!party && mode !== 'end' && party.on));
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
      firstPick();
      // idle stage behind the weapon pick
      sim = null;
      const idle = new Sim(1, 'claw');
      scn.render(idle, 0, false);
      last = performance.now();
      stopLoop = gameLoop(frame, !!party);
    },
    action: () => true,
    debug: () => ({ sim, party }),
    stop() {
      stopLoop();
      party?.coop.close();
      music?.stop();
      snd?.stop();
      removeEventListener('resize', size);
      removeEventListener('keydown', kd, true);
      removeEventListener('keyup', ku, true);
      document.removeEventListener('visibilitychange', onVis);
      ctx.input.blocked = false;
      ctx.engine.setView(null);
      ctx.engine.grade.set(prevGrade, true);
      scn.dispose();
      root.remove();
      onExit?.(won);
    },
  };
}
