/**
 * «Желудок мегалодона» shell: full-screen canvas, keyboard / touch stick, upgrade cards. With company it is one shared
 * fight (`net.ts`): no pause, a card makes its reader untouchable for a few seconds, a fallen player is picked up by a mate.
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import { COOP_COL } from '@/game/coop';
import type { EvStart } from '@/game/events';
import { gameLoop } from '@/engine/ticker';
import type { Minigame, WorldContext } from '@/game/types';
import { badge, fusionBadge } from './art';
import { ENEMIES, MAX_LV, P_SLOTS, PASSIVES, RUN_SECONDS, WEAPONS, WKEYS, need, sprite, stomach, type EKey, type WKey } from './defs';
import { Party } from './net';
import { Sim, type Choice } from './sim';

/** seconds to choose a card in a shared fight */
const CARD_T = 12;

export function megalodon(ctx: WorldContext, e?: EvStart): Minigame {
  const party = e && e.players.length > 1 ? new Party(ctx, e) : null;
  const root = document.createElement('div');
  root.id = 'meg';
  const cv = document.createElement('canvas');
  const card = document.createElement('div');
  card.className = 'meg-card';
  const board = document.createElement('div');
  board.className = 'meg-board';
  root.append(cv, card, board);
  const X = cv.getContext('2d')!;
  let W = 0, H = 0, DPR = 1, SC = 1;
  let sim: Sim | null = null;
  let mode: 'pick' | 'play' | 'card' | 'pause' | 'end' = 'pick';
  let cardT = 0, waitT = 0;
  const keys = new Set<string>();
  let stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  let boardT = 0, last = 0;
  let stopLoop = () => {};
  let pat: CanvasPattern | null = null;

  const size = () => {
    W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
    cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    SC = Math.max(0.62, Math.min(1.25, Math.min(W, H) / 620));
  };
  const sfx = (n: string) => {
    const map: Record<string, Parameters<typeof ctx.sfx>[0]> = { shot: 'click', hit: 'click', kill: 'pop', gem: 'pickup', hurt: 'hurt', slam: 'jump', beat: 'click', boss: 'bad', win: 'win', die: 'bad', dash: 'jump', zap: 'click', bubble: 'pop', pop: 'pop', lvl: 'fix' };
    const s = map[n];
    if (!s || n === 'hit' || n === 'gem' || n === 'beat') return; // the swarm would spam these
    ctx.sfx(s);
  };
  const el = (tag: string, cls = '', text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---------- cards ----------
  const showCard = (title: string, sub: string, items: { ic: string; nm: string; ds: string; tag?: string }[], pick: (i: number) => void) => {
    card.replaceChildren();
    card.append(el('div', 'meg-t', title), el('div', 'meg-s', sub));
    const row = el('div', 'meg-ch');
    items.forEach((it, i) => {
      const b = el('button');
      const ico = el('i');
      const [a, f] = it.ic.split('+');
      const bc = f ? fusionBadge(a, f, 112) : badge(a, 112);
      const im = document.createElement('img');
      im.src = bc.toDataURL();
      im.style.cssText = `height:56px;width:${f ? 112 : 56}px;display:block`;
      ico.append(im);
      b.append(ico, el('b', '', it.nm), el('small', '', it.ds), el('em', '', String(i + 1) + (it.tag ? ' · ' + it.tag : '')));
      b.addEventListener('click', () => pick(i));
      row.append(b);
    });
    card.append(row);
    if (party) { cardT = CARD_T; const bar = el('div', 'meg-time'); bar.style.animationDuration = CARD_T + 's'; card.append(bar); }
    card.hidden = false;
    cardPick = pick;
    cardN = items.length;
    ctx.sfx('fix');
  };
  let cardPick: ((i: number) => void) | null = null, cardN = 0;
  const closeCard = () => { card.hidden = true; cardPick = null; mode = sim?.over ? 'end' : 'play'; last = performance.now(); };
  const wItem = (k: WKey, lv: number) => ({ ic: WEAPONS[k].ic, nm: t(('mw.' + k) as Key), ds: t(('mwd.' + k + (lv + 1)) as Key), tag: lv ? t('meg.lv', { n: lv + 1 }) : t('meg.new') });
  /** Start side by side, not on top of each other. */
  const spread = (s: Sim) => { const a = (party!.coop.meI / e!.players.length) * Math.PI * 2; s.p.x = Math.cos(a) * 45; s.p.y = Math.sin(a) * 45; };
  const firstPick = () => {
    mode = 'pick';
    const offer = WKEYS.slice();
    showCard(t('meg.pickW'), t('meg.pickWs'), offer.map((k) => wItem(k, 0)), (i) => {
      sim = new Sim((Math.random() * 1e9) | 0, offer[i]);
      if (party) { sim.party = party; party.sim = sim; party.picked = true; spread(sim); }
      sim.onSfx = sfx;
      sim.say('start', 3);
      closeCard();
    });
  };
  const nextCard = (): boolean => {
    const s = sim!;
    if (s.fusePend > 0 && s.fuseCarriers().length) {
      s.fusePend--;
      const carriers = s.fuseCarriers();
      showCard(t('meg.fuse'), t('meg.fuse1'), carriers.map((k) => ({ ic: WEAPONS[k].ic, nm: t(('mw.' + k) as Key), ds: t('meg.fuseC') })), (i) => {
        const c = carriers[i], pays = s.fusePayloads(c);
        showCard(t('meg.fuse'), t('meg.fuse2', { w: t(('mw.' + c) as Key) }), pays.map((p) => ({ ic: WEAPONS[c].ic + '+' + WEAPONS[p].ic, nm: t(('mw.' + p) as Key), ds: t(('mf.' + p) as Key) })), (j) => {
          s.F.push({ c, p: pays[j] });
          s.say('fused', 2.5);
          closeCard();
        });
      });
      return true;
    }
    if (s.fusePend > 0) { s.fusePend--; s.p.hp = s.maxHp(); s.say('fuseNone', 2.5); }
    if (s.pend > 0) {
      s.pend--;
      if (s.wantsWeapon()) {
        const offer = s.weaponOffer();
        showCard(t('meg.newW'), t('meg.newWs'), offer.map((k) => wItem(k, 0)), (i) => { s.W[offer[i]].lv = 1; closeCard(); });
        return true;
      }
      const ch = s.choices();
      if (!ch.length) return false;
      showCard(t('meg.level', { n: s.lv }), t('meg.levelS', { n: s.pOwned().length, m: P_SLOTS }), ch.map((c: Choice) => {
        if (c.kind === 'w') return wItem(c.k, s.W[c.k].lv);
        if (c.kind === 'p') return { ic: PASSIVES[c.k], nm: t(('mp.' + c.k) as Key), ds: t(('mpd.' + c.k) as Key), tag: t('meg.lv', { n: s.P[c.k] + 1 }) };
        return { ic: '🍊', nm: t('meg.heal'), ds: '+40 ♥' };
      }), (i) => { s.apply(ch[i]); closeCard(); });
      return true;
    }
    return false;
  };
  const pause = (on: boolean) => {
    if (on && mode === 'play') {
      mode = 'pause';
      card.replaceChildren(el('div', 'meg-t', t(party ? 'meg.menu' : 'meg.pause')), el('div', 'meg-s', party ? t('meg.noPause') : sim ? `${fmt(sim.t)} · ${t('meg.lv', { n: sim.lv })} · ${t('meg.kills', { n: sim.kills })}` : ''));
      const row = el('div', 'meg-btns');
      const r = el('button', '', t('meg.resume')); r.addEventListener('click', () => pause(false));
      const q = el('button', 'alt', t('meg.quit')); q.addEventListener('click', () => ctx.stopMinigame());
      row.append(r, q);
      card.append(row);
      card.hidden = false;
    } else if (!on && mode === 'pause') { card.hidden = true; mode = 'play'; last = performance.now(); }
  };
  const finish = () => {
    const s = sim!;
    mode = 'end';
    const fin = s.final(), best = Save.get('rec.meg', 0), bestT = Save.get('rec.megT', 0);
    if (fin > best) Save.set('rec.meg', fin);
    void ctx.wallet.earn('rec.meg', fin); ctx.wallet.track('mini');
    if (s.t > bestT) Save.set('rec.megT', Math.floor(s.t));
    if (s.over === 'win') ctx.flag('ach.meg', true);
    party?.coop.send();
    card.replaceChildren(el('div', 'meg-t', t(party ? (s.over === 'win' ? 'meg.winAll' : 'meg.deadAll') : s.over === 'win' ? 'meg.win' : 'meg.dead')), el('div', 'meg-s', `${fmt(s.t)} · ${t('meg.kills', { n: s.kills })} · ${t('meg.lv', { n: s.lv })}`),
      el('div', 'meg-big', String(fin)), el('div', 'meg-s', fin > best ? t('meg.newBest') : t('meg.best', { n: Math.max(best, fin) })));
    if (party) card.append(table);
    results();
    const row = el('div', 'meg-btns');
    const a = el('button', '', t('meg.again')); a.addEventListener('click', () => { if (party) ctx.events.again(); else firstPick(); });
    const q = el('button', 'alt', t('meg.quit')); q.addEventListener('click', () => ctx.stopMinigame());
    row.append(a, q);
    card.append(row);
    card.hidden = false;
  };

  // ---------- team ----------
  const table = el('div', 'co-res');
  const team = () => [
    { me: true, i: party!.coop.meI, name: ctx.net.nameOf(ctx.net.myId), k: sim?.kills ?? 0, q: sim?.final() ?? 0, h: sim ? sim.p.hp / sim.maxHp() : 1, down: !!sim?.down, gone: false },
    ...party!.coop.mates.map((m) => ({ me: false, i: m.i, name: m.name, k: m.p?.k ?? 0, q: m.p?.q ?? 0, h: m.p?.h ?? 0, down: m.p?.s === 1, gone: m.gone })),
  ];
  const results = () => {
    if (!party) return;
    table.replaceChildren(...team().sort((a, b) => b.q - a.q).map((r, i) => {
      const row = el('div', 'co-r' + (r.me ? ' me' : ''));
      const nm = el('b', '', r.name); nm.style.color = COOP_COL[r.i % COOP_COL.length];
      row.append(el('i', '', String(i + 1)), nm, el('span', '', t('meg.kills', { n: r.k })), el('em', '', String(r.q)));
      return row;
    }));
  };
  const drawBoard = () => {
    board.hidden = !party;
    if (!party) return;
    board.replaceChildren(...team().map((r) => {
      const row = el('div', 'co-m' + (r.gone ? ' gone' : r.down ? ' down' : ''));
      const nm = el('b', '', r.name); nm.style.color = COOP_COL[r.i % COOP_COL.length];
      const bar = el('i'); bar.style.setProperty('--h', String(Math.max(0, r.h)));
      row.append(nm, el('span', '', r.gone ? t('co.left') : r.down ? t('co.down') : String(r.k)), bar);
      return row;
    }));
  };

  // ---------- input ----------
  const DIG: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Numpad5: 4 };
  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (down) keys.add(e.code); else keys.delete(e.code);
    if (!down) return;
    if (cardPick && DIG[e.code] !== undefined && DIG[e.code] < cardN) { cardPick(DIG[e.code]); e.preventDefault(); e.stopPropagation(); return; }
    if ((e.code === 'Space' || e.code.startsWith('Shift')) && mode === 'play') { sim?.tryDash(); e.preventDefault(); }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(true); else if (mode === 'pause') pause(false); e.preventDefault(); e.stopPropagation(); }
    if (/^(Arrow|Space|Key[WASDQE])/.test(e.code)) { e.preventDefault(); e.stopPropagation(); }
  };
  const kd = (e: KeyboardEvent) => onKey(e, true), ku = (e: KeyboardEvent) => onKey(e, false);
  cv.addEventListener('pointerdown', (e) => { if (mode === 'play') { stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; cv.setPointerCapture(e.pointerId); } });
  cv.addEventListener('pointermove', (e) => {
    if (!stick || e.pointerId !== stick.id) return;
    const dx = e.clientX - stick.x, dy = e.clientY - stick.y, l = Math.hypot(dx, dy);
    if (l > 60) { stick.x += (dx / l) * (l - 60); stick.y += (dy / l) * (l - 60); }
    stick.dx = dx; stick.dy = dy;
  });
  const sEnd = (e: PointerEvent) => { if (stick && e.pointerId === stick.id) stick = null; };
  cv.addEventListener('pointerup', sEnd);
  cv.addEventListener('pointercancel', sEnd);
  const onVis = () => { if (document.hidden && !party) pause(true); };

  // ---------- frame ----------
  const frame = (now: number) => {
    const dt = Math.max(0, Math.min(party ? 0.1 : 0.05, (now - last) / 1000));
    last = now;
    if (party) {
      party.choosing = mode === 'card';
      party.view = Math.hypot(W, H) / SC;
      if (cardPick && (cardT -= dt) <= 0) cardPick((Math.random() * cardN) | 0);
      // the lead starts the fight when everyone holds a weapon
      if (!party.on && party.picked && party.lead && (!party.waiting.length || (waitT += dt) > CARD_T + 6)) party.on = true;
    }
    if (sim && (party ? party.on && mode !== 'end' : mode === 'play')) {
      let mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      let my = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
      if (stick) { const sl = Math.hypot(stick.dx, stick.dy); if (sl > 8) { mx = stick.dx / Math.max(sl, 40); my = stick.dy / Math.max(sl, 40); } }
      if (mode !== 'play') { mx = my = 0; stick = null; }
      if (mode === 'card') sim.p.inv = Math.max(sim.p.inv, 0.3);
      if (party) party.moving = Math.hypot(mx, my) > 0.1 && !sim.down;
      sim.step(dt, mx, my, party ? party.widest() : Math.hypot(W, H) / SC);
      if (sim.over) finish();
      else if (mode === 'play' && !sim.down && nextCard()) mode = 'card';
    }
    party?.step(dt);
    if (party && (boardT -= dt) <= 0) { boardT = 0.25; drawBoard(); if (mode === 'end') results(); }
    if (!document.hidden) draw();
  };
  /** The little hero with a bob; st 1 = knocked out (ring = help progress), 2 = choosing a card (bubble). */
  const figure = (x: number, y: number, walk: number, face: number, col: string, st: number, rev: number) => {
    const bob = st === 1 ? 0 : Math.sin(walk) * 2;
    X.fillStyle = '#2a2040'; X.beginPath(); X.ellipse(x, y + 14, 12, 4, 0, 0, 7); X.fill();
    X.save(); X.translate(x, y);
    if (st === 1) { X.translate(-4, 8); X.rotate(-Math.PI / 2); }
    X.fillStyle = col; X.fillRect(-8, -6 + bob, 16, 16);
    X.fillStyle = '#f2c9a0'; X.beginPath(); X.arc(0, -12 + bob, 9, 0, 7); X.fill();
    X.fillStyle = '#111'; X.fillRect(face * 3 - 1, -14 + bob, 2, 3);
    X.restore();
    X.globalAlpha = 1;
    if (st === 2) { X.strokeStyle = 'rgba(200,240,255,.8)'; X.fillStyle = 'rgba(160,220,255,.14)'; X.lineWidth = 2; X.beginPath(); X.arc(x, y - 2, 27, 0, 7); X.fill(); X.stroke(); }
    if (st === 1) {
      X.lineWidth = 4; X.strokeStyle = 'rgba(255,255,255,.25)'; X.beginPath(); X.arc(x, y, 60, 0, 7); X.stroke();
      X.strokeStyle = '#7dff9a'; X.beginPath(); X.arc(x, y, 60, -Math.PI / 2, -Math.PI / 2 + rev * Math.PI * 2); X.stroke();
    }
  };
  /** Arrows on the screen edge towards mates out of view. */
  const arrows = (px: number, py: number) => party!.mates.forEach((m) => {
    const dx = (m.x - px) * SC, dy = (m.y - py) * SC, k = Math.max(Math.abs(dx) / (W / 2 - 34), Math.abs(dy) / (H / 2 - 50));
    if (k <= 1) return;
    X.save(); X.translate(W / 2 + dx / k, H / 2 + dy / k);
    X.fillStyle = m.p.s === 1 ? '#ff5a5a' : COOP_COL[m.m.i % COOP_COL.length];
    X.font = '700 12px Bricolage Grotesque, system-ui'; X.textAlign = 'center'; X.fillText(m.m.name, 0, dy > 0 ? -18 : 26);
    X.rotate(Math.atan2(dy, dx)); X.beginPath(); X.moveTo(14, 0); X.lineTo(-8, 9); X.lineTo(-8, -9); X.fill();
    X.restore();
  });
  const draw = () => {
    X.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!pat) pat = X.createPattern(stomach(), 'repeat');
    const s = sim;
    const px = s?.p.x ?? 0, py = s?.p.y ?? 0;
    const sh = s?.shake ? (Math.random() - 0.5) * s.shake * 16 : 0;
    const camx = px - W / 2 / SC, camy = py - H / 2 / SC;
    X.save();
    X.translate(sh, sh); X.scale(SC, SC); X.translate(-camx, -camy);
    X.fillStyle = pat!; X.fillRect(camx - 20, camy - 20, W / SC + 40, H / SC + 40);
    if (s) {
      // trail
      for (const q of s.trail) { X.fillStyle = `rgba(160,255,120,${0.25 * (1 - q.t / q.l)})`; X.beginPath(); X.arc(q.x, q.y, 16 + s.P.trail * 2, 0, 7); X.fill(); }
      // aura
      if (s.W.aura.lv) { const R = s.W.aura.R, g = X.createRadialGradient(px, py, R * 0.2, px, py, R); g.addColorStop(0, 'rgba(255,90,160,0)'); g.addColorStop(1, `rgba(255,90,160,${0.16 + s.pulse * 0.12})`); X.fillStyle = g; X.beginPath(); X.arc(px, py, R, 0, 7); X.fill(); }
      // mates' auras and cats
      party?.mates.forEach((m) => {
        if (m.p.s === 1) return;
        const lv = (k: WKey) => +(m.p.w[WKEYS.indexOf(k)] ?? 0), a = m.p.a / 100;
        if (lv('aura')) { X.fillStyle = 'rgba(255,90,160,.1)'; X.beginPath(); X.arc(m.x, m.y, WEAPONS.aura.stats[lv('aura') - 1].area * a, 0, 7); X.fill(); }
        if (lv('cats')) { const c = WEAPONS.cats.stats[lv('cats') - 1], img = sprite('🐈', 24); for (let i = 0; i < c.n; i++) { const q = m.cats + (i * Math.PI * 2) / c.n; X.drawImage(img, m.x + Math.cos(q) * c.area * a - img.width / 2, m.y + Math.sin(q) * c.area * a - img.height / 2); } }
      });
      // gems
      for (const g of s.gems) { X.fillStyle = g.v >= 5 ? '#ffd24a' : g.v >= 3 ? '#6ad8ff' : '#7dff9a'; X.beginPath(); X.moveTo(g.x, g.y - 6); X.lineTo(g.x + 5, g.y); X.lineTo(g.x, g.y + 6); X.lineTo(g.x - 5, g.y); X.fill(); }
      // enemies
      for (const e of s.E) {
        const d = ENEMIES[e.type as EKey], sz = Math.round(e.r * 2.35), img = sprite(d.ic, sz);
        // dark contact shadow so small enemies never melt into the red stomach wall
        X.fillStyle = 'rgba(10,0,4,.38)'; X.beginPath(); X.ellipse(e.x, e.y + e.r * 0.55, e.r * 0.95, e.r * 0.42, 0, 0, 7); X.fill();
        X.globalAlpha = e.fl > 0 ? 0.55 : 1;
        X.drawImage(img, e.x - img.width / 2, e.y - img.height / 2);
        X.globalAlpha = 1;
        if (e.boss) { X.fillStyle = 'rgba(0,0,0,.5)'; X.fillRect(e.x - 40, e.y - e.r - 14, 80, 6); X.fillStyle = '#ff5a7a'; X.fillRect(e.x - 40, e.y - e.r - 14, 80 * Math.max(0, e.hp / e.max), 6); }
      }
      // shots (mates' ones are fainter)
      const shots: { k: WKey; x: number; y: number; r: number; age: number }[] = party ? [...party.shots, ...s.B] : s.B, ghosts = party?.shots.length ?? 0;
      shots.forEach((b, i) => {
        X.globalAlpha = i < ghosts ? 0.6 : 1;
        if (b.k === 'orange') { const img = sprite('🍊', Math.round(b.r * 2.4)); X.drawImage(img, b.x - img.width / 2, b.y - img.height / 2); }
        else if (b.k === 'tape') { X.save(); X.translate(b.x, b.y); X.rotate(b.age * 14); const img = sprite('📼', Math.round(b.r * 2.2)); X.drawImage(img, -img.width / 2, -img.height / 2); X.restore(); }
        else if (b.k === 'bubbles') { X.strokeStyle = 'rgba(200,240,255,.9)'; X.fillStyle = 'rgba(160,220,255,.18)'; X.lineWidth = 2; X.beginPath(); X.arc(b.x, b.y, b.r, 0, 7); X.fill(); X.stroke(); X.fillStyle = 'rgba(255,255,255,.8)'; X.beginPath(); X.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.22, 0, 7); X.fill(); }
      });
      X.globalAlpha = 1;
      for (const b of s.EB) { X.fillStyle = '#c9f'; X.beginPath(); X.arc(b.x, b.y, b.r, 0, 7); X.fill(); }
      // cats
      if (s.W.cats.lv) { const img = sprite('🐈', 26); for (const q of s.W.cats.pos) X.drawImage(img, q.x - img.width / 2, q.y - img.height / 2); }
      // fx
      for (const f of s.fx) {
        const k = 1 - f.t / f.l;
        if (f.kind === 'ring') { X.strokeStyle = f.c ?? `rgba(255,220,160,${k})`; X.globalAlpha = k; X.lineWidth = 4; X.beginPath(); X.arc(f.x, f.y, (f.R ?? 50) * (0.4 + 0.6 * (1 - k)), 0, 7); X.stroke(); X.globalAlpha = 1; }
        else if (f.kind === 'pop') { X.strokeStyle = `rgba(200,240,255,${k})`; X.lineWidth = 3; X.beginPath(); X.arc(f.x, f.y, (f.R ?? 40) * (1 - k * 0.6), 0, 7); X.stroke(); }
        else if (f.kind === 'zap') { X.strokeStyle = `rgba(255,240,140,${k})`; X.lineWidth = 3; X.beginPath(); X.moveTo(f.x, f.y); const mx2 = (f.x + f.x2!) / 2 + (Math.random() - 0.5) * 16, my2 = (f.y + f.y2!) / 2 + (Math.random() - 0.5) * 16; X.lineTo(mx2, my2); X.lineTo(f.x2!, f.y2!); X.stroke(); }
        else if (f.c && f.c.length > 1 && !f.c.startsWith('#')) { const img = sprite(f.c, 16); X.drawImage(img, f.x - img.width / 2, f.y - img.height / 2); }
        else { X.fillStyle = f.c ?? '#fff'; X.globalAlpha = k; X.fillRect(f.x + (1 - k) * 30 * Math.cos(f.t * 40 + f.x), f.y + (1 - k) * 30 * Math.sin(f.t * 40 + f.y), 3, 3); X.globalAlpha = 1; }
      }
      party?.mates.forEach((m) => {
        const col = COOP_COL[m.m.i % COOP_COL.length];
        figure(m.x, m.y, m.walk, m.p.f, col, m.p.s, m.p.b / 100);
        X.font = '700 12px Bricolage Grotesque, system-ui'; X.textAlign = 'center'; X.fillStyle = col; X.fillText(m.m.name, m.x, m.y - 34);
        X.fillStyle = 'rgba(0,0,0,.5)'; X.fillRect(m.x - 18, m.y - 30, 36, 4); X.fillStyle = '#ff5a7a'; X.fillRect(m.x - 18, m.y - 30, 36 * m.p.h, 4);
      });
      X.globalAlpha = s.p.inv > 0 && Math.floor(s.p.inv * 20) % 2 && mode !== 'card' ? 0.4 : 1;
      figure(px, py, s.p.walk, s.p.face, party ? COOP_COL[party.coop.meI % COOP_COL.length] : '#5be3a8', s.down ? 1 : mode === 'card' ? 2 : 0, s.rev);
      // damage numbers
      X.font = '700 13px Bricolage Grotesque, system-ui'; X.textAlign = 'center';
      for (const n of s.nums) { X.fillStyle = `rgba(255,255,255,${1 - n.t / 0.6})`; X.fillText(String(n.v), n.x, n.y); }
    }
    X.restore();
    // vignette pulse
    const g = X.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(40,0,10,${0.55 + (s?.pulse ?? 0) * 0.15})`);
    X.fillStyle = g; X.fillRect(0, 0, W, H);
    if (!s) return;
    if (party) {
      arrows(px, py);
      if (!party.on) { X.textAlign = 'center'; X.fillStyle = '#fff'; X.font = '700 20px Bricolage Grotesque, system-ui'; X.fillText(t('co.wait', { p: party.waiting.map((m) => m.name).join(', ') || '…' }), W / 2, H * 0.3); }
    }
    // HUD: time, hp, xp, level, weapons
    X.textAlign = 'center'; X.fillStyle = '#fff'; X.font = '800 28px Bricolage Grotesque, system-ui';
    X.fillText(fmt(Math.max(0, RUN_SECONDS - s.t)), W / 2, 40);
    X.fillStyle = 'rgba(0,0,0,.45)'; X.fillRect(0, 0, W, 6);
    X.fillStyle = '#7dff9a'; X.fillRect(0, 0, (W * s.xp) / need(s.lv), 6);
    X.fillStyle = 'rgba(0,0,0,.45)'; X.fillRect(20, H - 30, 200, 12);
    X.fillStyle = '#ff5a7a'; X.fillRect(20, H - 30, (200 * s.p.hp) / s.maxHp(), 12);
    X.textAlign = 'left'; X.fillStyle = '#fff'; X.font = '700 15px Bricolage Grotesque, system-ui';
    X.fillText(`${t('meg.lv', { n: s.lv })} · ${t('meg.kills', { n: s.kills })} · ${s.final()}`, 20, H - 40);
    let ix = 20;
    // owned weapons, fusions and passives as drawn badges with their level
    const tag = (txt: string, x0: number, y0: number) => { X.font = '800 12px Bricolage Grotesque, system-ui'; X.fillStyle = 'rgba(0,0,0,.6)'; X.fillText(txt, x0 + 1, y0 + 1); X.fillStyle = '#ffd24a'; X.fillText(txt, x0, y0); };
    for (const k of s.owned()) { X.drawImage(badge(WEAPONS[k].ic, 56), ix, 12, 28, 28); tag(s.W[k].lv >= MAX_LV ? '★' : String(s.W[k].lv), ix + 24, 40); ix += 40; }
    for (const f of s.F) { X.drawImage(fusionBadge(WEAPONS[f.c].ic, WEAPONS[f.p].ic, 56), ix, 12, 56, 28); ix += 64; }
    ix = 20;
    for (const k of s.pOwned()) { X.drawImage(badge(PASSIVES[k], 44), ix, 46, 22, 22); tag(String(s.P[k]), ix + 19, 68); ix += 34; }
    if (s.msgT > 0) {
      X.textAlign = 'center'; X.globalAlpha = Math.min(1, s.msgT); X.font = '800 26px Bricolage Grotesque, system-ui';
      const [k, arg] = s.msg.split(':');
      X.fillText(t(('meg.m.' + k) as Key, { b: arg ? t(('me.' + arg) as Key) : '' }), W / 2, H * 0.22);
      X.globalAlpha = 1;
    }
  };

  return {
    id: 'megalodon',
    music: 'fight',
    start() {
      ctx.input.unlock();
      ctx.input.blocked = true;
      ctx.engine.hidden = true;
      document.body.append(root);
      size();
      addEventListener('resize', size);
      addEventListener('keydown', kd, true);
      addEventListener('keyup', ku, true);
      document.addEventListener('visibilitychange', onVis);
      firstPick();
      last = performance.now();
      stopLoop = gameLoop(frame, !!party);
    },
    action: () => true,
    debug: () => ({ sim, party }),
    stop() {
      stopLoop();
      party?.coop.close();
      removeEventListener('resize', size);
      removeEventListener('keydown', kd, true);
      removeEventListener('keyup', ku, true);
      document.removeEventListener('visibilitychange', onVis);
      ctx.input.blocked = false;
      ctx.engine.hidden = false;
      root.remove();
    },
  };
}
