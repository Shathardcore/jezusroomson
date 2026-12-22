/**
 * The two multiplayer screens every game shares (logic: game/events.ts, list of games: game/games.ts):
 *  - `hubPanel`   «Игры»: the room code, who is here, every game as a tile, places to walk around together;
 *  - `lobbyPanel` one game before the start: its settings, invites, who is ready.
 */
import { Audio } from '@/engine/Audio';
import type { Events, St } from '@/game/events';
import { GAMES, gameDef, type GameDef, type GameOpt, type OptVal } from '@/game/games';
import { t, type Key } from '@/i18n';
import type { NetSession } from '@/net/NetSession';

type El = HTMLElement;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
};
const button = (text: string, cls: string, on: () => void): HTMLButtonElement => {
  const b = el('button', cls, text);
  b.onclick = () => { Audio.unlock(); Audio.sfx('ui'); on(); };
  return b;
};
const KINDS = ['coop', 'vs', 'party'] as const;
const PLACES = ['city', 'room', 'arena', 'workshop', 'drawn'];

function tiles(pick: (g: GameDef) => void, cur = ''): El {
  const box = el('div', 'lb-kinds');
  for (const k of KINDS) {
    if (!GAMES.some((q) => q.kind === k)) continue;
    const row = el('div', 'lb-grid');
    for (const g of GAMES.filter((q) => q.kind === k)) {
      const b = el('button', 'lb-game', el('span', 'pico', g.icon), el('b', '', nameOf(g)), el('small', '', t(g.desc)));
      b.setAttribute('aria-pressed', String(g.id === cur));
      b.onclick = () => { Audio.unlock(); Audio.sfx('ui'); pick(g); };
      row.append(b);
    }
    box.append(el('div', 'pgrp', t(`lb.k.${k}` as Key)), row);
  }
  return box;
}
const nameOf = (g: GameDef): string => t(g.name);

export function hubPanel(ev: Events, net: NetSession, link: string, close: () => void): El {
  const p = el('div', 'panel lb');
  let sig = '';
  const draw = () => {
    const s = net.roster.map((q) => q.id + q.name + ev.whereOf(q.id)).join();
    if (s === sig) return;
    sig = s;
    const copy = button(t('mp.copy'), 'btn small', () => { void navigator.clipboard?.writeText(link); copy.textContent = t('mp.copied'); });
    const who = el('div', 'lb-who');
    for (const q of net.roster) who.append(el('span', 'lb-man', el('b', '', q.name), el('small', '', q.id === net.myId ? t('pr.lb.you') : ev.whereOf(q.id))));
    const places = el('div', 'lb-places', el('span', '', t('lb.stroll')));
    for (const w of PLACES) places.append(button(t(`lb.w.${w}` as Key), 'chip', () => { close(); ev.stroll(w); }));
    const head = el('div', 'lb-head', el('h2', '', t('menu.games')), el('div', 'lb-code', el('small', '', t('mp.code')), el('b', '', net.room)), copy);
    const foot = el('div', 'row');
    if (ev.hasCompany) foot.append(button(t('lb.again'), 'btn primary small', () => ev.again()));
    foot.append(button(t('lb.walk'), 'btn ghost small', close));
    const top = p.scrollTop;
    p.replaceChildren(head, who, ...(net.roster.length < 2 ? [el('p', 'hint', t('lb.alone'))] : []), tiles((g) => ev.host(g.id)), places, foot);
    p.scrollTop = top;
  };
  draw();
  const iv = window.setInterval(() => { if (p.isConnected) draw(); else clearInterval(iv); }, 700);
  return p;
}

const CLS: Record<St, string> = { inv: 'inv', way: 'way', here: 'here', rdy: 'rdy', no: 'no' };

export function lobbyPanel(ev: Events, net: NetSession): El {
  const p = el('div', 'panel lb');
  let sig = '', choosing = false;
  const optRow = (label: string, q: GameOpt, cur: OptVal, set: ((v: OptVal) => void) | null): El => {
    if (q.range) {
      const r = q.range;
      const inp = el('input', 'lb-range') as HTMLInputElement;
      inp.type = 'range'; inp.min = String(r.min); inp.max = String(r.max); inp.step = String(r.step); inp.value = String(cur);
      inp.disabled = !set;
      const out = el('b', 'lb-rv', r.fmt(Number(cur)));
      // the label follows the thumb; the setting is sent once, on release (not on every pixel)
      inp.oninput = () => { out.textContent = r.fmt(Number(inp.value)); };
      inp.onchange = () => set?.(Number(inp.value));
      inp.onkeydown = (e) => e.stopPropagation();
      return el('div', 'lb-opt', el('label', '', label), inp, out);
    }
    if (q.vals.length > 6) {
      const s = el('select', 'field');
      for (const [v, name] of q.vals) { const o = el('option', '', name()); o.value = String(v); o.selected = v === cur; s.append(o); }
      s.disabled = !set;
      s.onchange = () => set?.(q.vals[s.selectedIndex][0]);
      return el('div', 'lb-opt', el('label', '', label), s);
    }
    const seg = el('div', 'seg');
    for (const [v, name] of q.vals) {
      const b = el('button', '', name());
      b.setAttribute('aria-pressed', String(v === cur));
      b.disabled = !set || !!q.off?.(v);
      b.onclick = () => { Audio.sfx('ui'); set?.(v); };
      seg.append(b);
    }
    return el('div', 'lb-opt', el('label', '', label), seg);
  };
  const draw = () => {
    const lb = ev.lobby;
    if (!lb) return;
    const others = ev.others, s = JSON.stringify([lb.spec, lb.m, lb.p, choosing, others.map((q) => [q.id, q.name, ev.whereOf(q.id)])]);
    if (s === sig) return;
    sig = s;
    const g = gameDef(lb.spec.kind), host = ev.isHost, me = net.myId;
    const o = (lb.spec.data as { o?: Record<string, OptVal> } | undefined)?.o ?? {};
    const out: El[] = [];
    const head = el('div', 'lb-head', el('span', 'pico', g?.icon ?? '🏁'), el('h2', '', lb.spec.title));
    if (host && g) head.append(button(t(choosing ? 'menu.back' : 'lb.other'), 'btn ghost small', () => { choosing = !choosing; draw(); }));
    out.push(head);
    if (choosing && host) {
      out.push(tiles((q) => { choosing = false; ev.change(q.id, {}); draw(); }, lb.spec.kind));
      p.replaceChildren(...out);
      return;
    }
    if (g) out.push(el('p', 'hint', t(g.desc)));
    // settings: the host changes them, everyone sees them
    const opts = (g?.opts ?? []).filter((q) => !q.when || q.when(o));
    const mine = g?.own && (!g.own.when || g.own.when(o)) ? g.own : null;
    if (opts.length || mine) {
      const box = el('div', 'lb-opts');
      for (const q of opts) box.append(optRow(t(q.label), q, o[q.id] ?? q.def, host ? (v) => ev.change(lb.spec.kind, { ...o, [q.id]: v }) : null));
      if (mine) box.append(optRow(t(mine.label), mine, lb.p[me] ?? mine.def, (v) => ev.choose(v)));
      out.push(box);
      const note = g?.note?.(o);
      if (note) out.push(el('p', 'hint', note));
    }
    // people
    if (others.length) {
      const list = el('div', 'ev-list');
      const row = (id: string, st: St | null) => {
        const r = el('div', 'ev-row', el('b', '', net.nameOf(id)));
        const pick = mine && st && st !== 'no' ? mine.vals.find(([v]) => v === (lb.p[id] ?? mine.def))?.[1]() ?? '' : '';
        r.append(el('small', '', pick || (id === lb.host ? t('mp.host') : st === 'here' || st === 'rdy' ? '' : ev.whereOf(id))));
        r.append(el('span', 'ev-st ' + (st ? CLS[st] : ''), st ? t(`ev.st.${st}` as Key) : ''));
        if (host && id !== me && (!st || st === 'no')) r.append(button(t('ev.invite'), 'btn small', () => ev.invite([id])));
        return r;
      };
      const inside = Object.keys(lb.m).sort((a, b) => +(b === lb.host) - +(a === lb.host));
      for (const id of inside) list.append(row(id, lb.m[id]));
      const free = others.filter((q) => !(q.id in lb.m));
      for (const q of free) list.append(row(q.id, null));
      out.push(list);
      const ask = others.filter((q) => !lb.m[q.id] || lb.m[q.id] === 'no');
      if (host && ask.length > 1) out.push(button(t('ev.inviteAll'), 'btn small', () => ev.invite(ask.map((q) => q.id))));
    } else if (net.online) out.push(el('p', 'hint', t('lb.alone')));

    const row = el('div', 'row lb-act');
    const st = lb.m[me], wait = Object.keys(lb.m).filter((i) => i !== me && ['inv', 'way', 'here'].includes(lb.m[i]));
    const joined = Object.keys(lb.m).filter((i) => i !== me && ['way', 'here', 'rdy'].includes(lb.m[i])).length;
    if (!host || joined || Object.values(lb.m).includes('inv')) {
      const b = button(t(st === 'rdy' ? 'lb.notReady' : 'lb.ready'), 'btn ' + (st === 'rdy' ? 'on' : 'primary'), () => ev.ready(st !== 'rdy'));
      b.disabled = st === 'way';
      row.append(b);
      if (host && joined) { const n = button(t('lb.now'), 'btn small', () => ev.startNow()); n.disabled = ev.lack() > 0; row.append(n); }
    }
    if (host && !joined) row.append(button(t(others.length ? 'lb.solo' : 'lb.play'), others.length ? 'btn small' : 'btn primary', () => ev.playAlone()));
    row.append(button(t(host ? 'ev.cancel' : 'lb.leave'), 'btn ghost small', () => ev.quit()));
    out.push(row);
    const lack = ev.lack();
    if (host && lack && joined) out.push(el('p', 'hint', t('lb.lack', { n: lack })));
    else if (st === 'rdy' && wait.length) out.push(el('p', 'hint', t('lb.wait', { who: wait.map((i) => net.nameOf(i)).join(', ') })));
    else if (joined || !host) out.push(el('p', 'hint', t('lb.auto')));
    const top = p.scrollTop;
    p.replaceChildren(...out);
    p.scrollTop = top;
  };
  ev.onLobby = draw;
  draw();
  const iv = window.setInterval(() => { if (p.isConnected) draw(); else clearInterval(iv); }, 1000);
  return p;
}
