/**
 * Workshop editors (one panel, three kinds). List view: premade, my and shared levels (play / edit /
 * copy / share / delete). Edit view: a top-down map of the city for race tracks (start, checkpoints,
 * kit pieces) and plane rings (position, height, rotation, tilt), or the lab grid for laser puzzles
 * (the designer puts the movable pieces where they solve it: the level only saves when the beam
 * lights everything, and in play those pieces start scattered along the rim).
 */
import { Audio } from '@/engine/Audio';
import type { WorldContext } from '@/game/types';
import { t, type Key } from '@/i18n';
import { setRich } from '@/ui/rich';
import { CELL, bld, cityHit, zone } from '../city/gen';
import { FOOT, TRACK_KIT, pieceParts, zonePieces, type Piece, type PieceType } from '../city/kit';
import { airfield } from '../city/plane';
import { aimRings, Levels, movable, PREMADE, traceLaser, type AnyLevel, type LaserData, type LCell, type LevelKind, type LT, type Ring, type RingData, type TrackData } from './levels';

type El = HTMLElement;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (El | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  e.append(...kids);
  return e;
}
const btn = (text: string, on: () => void, cls = 'btn small') => h('button', { class: cls, textContent: text, onclick: () => { Audio.sfx('ui'); on(); } });
const fmt = (s: number) => (s ? `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}` : '—');
const deg = (r: number) => Math.round((r * 180) / Math.PI);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const TITLE: Record<LevelKind, Key> = { track: 'ws.k.track', rings: 'ws.k.rings', laser: 'ws.k.laser' };
function blank(kind: LevelKind): AnyLevel {
  const id = Levels.newId(), name = t('ws.newName');
  if (kind === 'track') return { id, kind, name, data: { start: { x: 0, z: -22, r: 0 }, cps: [{ x: 0, z: -60 }, { x: 60, z: -60 }], pieces: [] } };
  if (kind === 'rings') return { id, kind, name, data: { rings: aimRings([{ x: 0, y: 30, z: -50, yaw: 0, pitch: 0 }, { x: 40, y: 34, z: -90, yaw: 0, pitch: 0 }], { x: 0, y: 20, z: 0 }) } };
  return { id, kind, name, data: { w: 6, h: 4, cells: [{ t: 'emit', i: 0, j: 1, d: 0, c: 0 }, { t: 'target', i: 5, j: 1, d: 0, c: 0 }] } };
}

export interface EditorHooks { play: (lv: AnyLevel) => void }

export function openWorkshop(ctx: WorldContext, kind: LevelKind, hooks: EditorHooks, edit?: AnyLevel): void {
  ctx.openPanel((close) => {
    const root = h('div', { class: 'panel ed' });
    let offKeys: (() => void) | null = null;
    const list = () => {
      offKeys?.(); offKeys = null;
      root.replaceChildren();
      root.append(h('div', { class: 'ed-hd' }, h('h2', { textContent: t(TITLE[kind]) }), btn(t('ws.close'), close, 'btn small ghost')));
      const hint = h('div', { class: 'ed-hint' });
      setRich(hint, t(('ws.hint.' + kind) as Key));
      root.append(hint);
      const body = h('div', { class: 'ed-lists' });
      root.append(body);
      const section = (title: string, levels: AnyLevel[] | string) => {
        const s = h('div', { class: 'ed-sec' }, h('h3', { textContent: title }));
        if (typeof levels === 'string') s.append(h('div', { class: 'ed-empty', textContent: levels }));
        else if (!levels.length) s.append(h('div', { class: 'ed-empty', textContent: t('ws.none') }));
        else for (const lv of levels) {
          const b = Levels.best(lv.id);
          const meta = [lv.author ? t('ws.by', { name: lv.author }) : '', lv.plays ? t('ws.plays', { n: lv.plays }) : '', b ? t('ws.best', { t: kind === 'laser' ? b.toFixed(1) + ' с' : fmt(b) }) : ''].filter(Boolean).join(' · ');
          const row = h('div', { class: 'ed-row' }, h('div', { class: 'ed-name' }, h('b', { textContent: lv.name }), h('small', { textContent: meta })));
          const acts = h('div', { class: 'ed-acts' });
          acts.append(btn(t('ws.play'), () => { close(); hooks.play(lv); }, 'btn small primary'));
          if (lv.mine && !lv.online) {
            acts.append(btn(t('ws.edit'), () => editor(clone(lv))));
            acts.append(btn(t('ws.share'), () => { void Levels.share(lv).then((e) => ctx.hud.toast(e ? t(('ws.err.' + e) as Key) : t('ws.shared'), !e)); }));
            acts.append(btn(t('ws.del'), () => { Levels.remove(lv.id); list(); }, 'btn small ghost'));
          } else acts.append(btn(t('ws.copy'), () => editor({ ...clone(lv), id: Levels.newId(), name: lv.name + ' 2', premade: false, online: false, author: undefined })));
          row.append(acts);
          s.append(row);
        }
        body.append(s);
        return s;
      };
      section(t('ws.premade'), PREMADE.filter((l) => l.kind === kind));
      section(t('ws.mine'), Levels.mine(kind));
      const on = section(t('ws.online'), t('ws.loading'));
      Levels.online(kind).then((ls) => { on.remove(); section(t('ws.online'), ls); }).catch(() => { on.remove(); section(t('ws.online'), t('ws.offline')); });
      root.append(h('div', { class: 'ed-foot' }, btn(t('ws.new'), () => editor(blank(kind)), 'btn small primary')));
    };

    // ---------------- edit view ----------------
    const editor = (lv: AnyLevel) => {
      offKeys?.(); offKeys = null;
      root.replaceChildren();
      const name = h('input', { class: 'ed-input', value: lv.name, maxLength: 32, onkeydown: (e: KeyboardEvent) => e.stopPropagation() });
      name.oninput = () => { lv.name = name.value.trim() || t('ws.newName'); };
      root.append(h('div', { class: 'ed-hd' }, h('h2', { textContent: t(TITLE[kind]) }), name));
      const tools = h('div', { class: 'ed-tools' });
      const cv = h('canvas', { class: 'ed-cv' });
      const props = h('div', { class: 'ed-props' });
      const msg = h('div', { class: 'ed-msg' });
      root.append(h('div', { class: 'ed-grid' }, tools, cv, props), msg);
      const say = (k: string, bad = false) => { msg.textContent = k; msg.classList.toggle('bad', bad); };
      const valid = (): string | null => (kind === 'laser' ? laserCheck(lv.data as LaserData) : kind === 'track' ? trackCheck(lv.data as TrackData) : (lv.data as RingData).rings.length < 2 ? t('ws.err.rings') : null);
      const save = () => { const e = valid(); if (e) { say(e, true); ctx.sfx('bad'); return false; } Levels.save(lv); say(t('ws.saved')); return true; };
      root.append(h('div', { class: 'ed-foot' },
        btn(t('ws.save'), () => { save(); }, 'btn small'),
        btn(t('ws.play'), () => { if (save()) { close(); hooks.play({ ...lv, mine: true }); } }, 'btn small primary'),
        btn(t('ws.back'), () => list(), 'btn small ghost')));
      const ed = kind === 'laser' ? laserEditor(cv, tools, props, lv.data as LaserData, say) : mapEditor(cv, tools, props, kind, lv.data as TrackData & RingData, say);
      offKeys = ed;
      requestAnimationFrame(() => cv.dispatchEvent(new Event('resize')));
    };

    if (edit) editor(clone(edit)); else list();
    return root;
  }, () => { /* panel closed */ });
}

// ---------------- checks ----------------
function pieceBad(p: Piece): boolean {
  for (const q of pieceParts(p)) {
    if (q.y0 > 2) continue; // bridge decks may pass over things
    for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
      const lx = a * q.hw, lz = b * q.hd;
      if (buildingAt(q.x + lx * q.c + lz * q.s, q.z - lx * q.s + lz * q.c)) return true;
    }
  }
  return false;
}
/** Houses, the church and the permanent zone props (not this level's own pieces). */
const buildingAt = (x: number, z: number) => cityHit(x, z, 0.2);
function trackCheck(d: TrackData): string | null {
  if (d.cps.length < 2) return t('ws.err.cps');
  if (buildingAt(d.start.x, d.start.z)) return t('ws.err.start');
  if (d.cps.some((c) => buildingAt(c.x, c.z))) return t('ws.err.cpWall');
  if (d.pieces.some(pieceBad)) return t('ws.err.wall');
  if (d.pieces.length > 80) return t('ws.err.many');
  return null;
}
function laserCheck(d: LaserData): string | null {
  if (!d.cells.some((c) => c.t === 'emit')) return t('ws.err.emit');
  if (!d.cells.some((c) => c.t === 'target')) return t('ws.err.target');
  for (const k of [0, 1, 2, 3]) { const n = d.cells.filter((c) => c.t === 'portal' && c.c === k).length; if (n === 1 || n > 2) return t('ws.err.portal'); }
  if (!traceLaser(d).solved) return t('ws.err.unsolved');
  return null;
}

// ---------------- shared canvas helpers ----------------
function fit(cv: HTMLCanvasElement): CanvasRenderingContext2D {
  const r = cv.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(r.width * k) || cv.height !== Math.round(r.height * k)) { cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k); }
  const c = cv.getContext('2d')!;
  c.setTransform(k, 0, 0, k, 0, 0);
  return c;
}
function toolBtn(tools: El, id: string, label: string, color: string, cur: () => string, set: (id: string) => void): HTMLButtonElement {
  const b = h('button', { class: 'ed-tool', onclick: () => { Audio.sfx('ui'); set(id); } }, h('i', { style: `background:${color}` } as never), label);
  tools.append(b);
  const upd = () => b.setAttribute('aria-pressed', String(cur() === id));
  (b as unknown as { upd: () => void }).upd = upd;
  upd();
  return b;
}
function slider(label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, unit: string): El {
  const val = h('span', { textContent: `${Math.round(get())} ${unit}` });
  const inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(get()) });
  inp.oninput = () => { set(Number(inp.value)); val.textContent = `${Math.round(Number(inp.value))} ${unit}`; };
  return h('label', { class: 'ed-sl' }, h('div', {}, label, val), inp);
}

// ---------------- map editor (race tracks and plane rings) ----------------
type Sel = { k: 'start' } | { k: 'cp'; i: number } | { k: 'piece'; i: number } | { k: 'ring'; i: number } | null;
function mapEditor(cv: HTMLCanvasElement, tools: El, props: El, kind: 'track' | 'rings', d: TrackData & RingData, say: (s: string, bad?: boolean) => void): () => void {
  const air = airfield();
  let vx = kind === 'rings' ? air.pad.x : 0, vz = kind === 'rings' ? air.pad.z : -20, S = 2.2;
  let tool = 'select', sel: Sel = null, toolRot = 0;
  const T = d as TrackData, R = d as RingData;
  const btns: HTMLButtonElement[] = [];
  const setTool = (id: string) => { tool = id; btns.forEach((b) => (b as unknown as { upd: () => void }).upd()); draw(); };
  const add = (id: string, label: string, col: string) => btns.push(toolBtn(tools, id, label, col, () => tool, setTool));
  add('select', t('ws.t.select'), '#eee8f7');
  if (kind === 'track') {
    add('start', t('ws.t.start'), '#5be3a8');
    add('cp', t('ws.t.cp'), '#ffd24a');
    for (const p of TRACK_KIT) add(p, t(('ws.p.' + p) as Key), FOOT[p].col);
  } else add('ring', t('ws.t.ring'), '#ffd24a');
  const keys = h('div', { class: 'ed-keys' });
  setRich(keys, t(kind === 'track' ? 'ws.keys.track' : 'ws.keys.rings'));
  tools.append(keys);

  const W = () => cv.getBoundingClientRect().width, Hh = () => cv.getBoundingClientRect().height;
  const sx = (x: number) => (x - vx) * S + W() / 2, sy = (z: number) => (z - vz) * S + Hh() / 2;
  const wx = (px: number) => (px - W() / 2) / S + vx, wz = (py: number) => (py - Hh() / 2) / S + vz;

  const drawPiece = (c: CanvasRenderingContext2D, p: Piece, alpha: number, hi: boolean, bad: boolean) => {
    const f = FOOT[p.t];
    c.save();
    c.translate(sx(p.x), sy(p.z));
    c.transform(Math.cos(p.r), -Math.sin(p.r), Math.sin(p.r), Math.cos(p.r), 0, 0);
    c.globalAlpha = alpha;
    c.fillStyle = bad ? '#ff3a4a' : f.col;
    c.fillRect((-f.w / 2) * S, (-f.l / 2) * S, f.w * S, Math.max(1.5, f.l * S));
    if (['ramp', 'kicker', 'bridge', 'overpass', 'quarter', 'arch'].includes(p.t) && S > 1.2) {
      // arrow up the slope (local +z)
      c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, (-f.l / 2.6) * S); c.lineTo(0, (f.l / 2.6) * S); c.lineTo(-f.w * 0.2 * S, (f.l / 4) * S); c.moveTo(0, (f.l / 2.6) * S); c.lineTo(f.w * 0.2 * S, (f.l / 4) * S); c.stroke();
    }
    if (hi) { c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect((-f.w / 2) * S - 2, (-f.l / 2) * S - 2, f.w * S + 4, Math.max(1.5, f.l * S) + 4); }
    c.restore();
  };

  const draw = () => {
    const c = fit(cv), w = W(), hh = Hh();
    c.fillStyle = '#3c3f47'; c.fillRect(0, 0, w, hh);
    const x0 = Math.floor(wx(0) / CELL) - 1, x1 = Math.floor(wx(w) / CELL) + 1, z0 = Math.floor(wz(0) / CELL) - 1, z1 = Math.floor(wz(hh) / CELL) + 1;
    c.font = '600 10px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const ox = cx * CELL, oz = cz * CELL;
      c.fillStyle = '#6a6c74'; c.fillRect(sx(ox + 5), sy(oz + 5), 20 * S, 20 * S);
      const b = bld(cx, cz), zn = zone(cx, cz);
      if (cx === 0 && cz === 0) { c.fillStyle = '#4a3a5e'; c.fillRect(sx(ox + 6), sy(oz + 6), 19 * S, 19 * S); continue; }
      if (b) {
        const k = Math.min(1, b.h / 60);
        c.fillStyle = `rgb(${40 + k * 70},${32 + k * 50},${60 + k * 70})`;
        c.fillRect(sx(b.x0), sy(b.z0), b.w * S, b.d * S);
        if (kind === 'rings' && S > 1.6) { c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText(`${b.h} м`, sx(b.x0 + b.w / 2), sy(b.z0 + b.d / 2)); }
      } else if (zn) {
        c.fillStyle = { park: '#3f6a34', lake: '#3f6a34', dirt: '#6e4e2e', skate: '#8e8c88', blvd: '#5a6a5a' }[zn];
        c.fillRect(sx(ox + 5.6), sy(oz + 5.6), 18.8 * S, 18.8 * S);
        if (zn === 'lake') { c.fillStyle = '#3a72b0'; c.beginPath(); c.arc(sx(ox + 15), sy(oz + 15), 7.4 * S, 0, Math.PI * 2); c.fill(); }
      }
      for (const p of zonePieces(cx, cz)) drawPiece(c, p, 0.45, false, false);
    }
    // centre lines
    c.strokeStyle = 'rgba(232,208,112,.35)'; c.setLineDash([4, 6]); c.lineWidth = 1;
    for (let cx = x0; cx <= x1; cx++) { c.beginPath(); c.moveTo(sx(cx * CELL), 0); c.lineTo(sx(cx * CELL), hh); c.stroke(); }
    for (let cz = z0; cz <= z1; cz++) { c.beginPath(); c.moveTo(0, sy(cz * CELL)); c.lineTo(w, sy(cz * CELL)); c.stroke(); }
    c.setLineDash([]);
    if (kind === 'track') {
      T.pieces.forEach((p, i) => drawPiece(c, p, 0.95, sel?.k === 'piece' && sel.i === i, pieceBad(p)));
      // route
      c.strokeStyle = 'rgba(255,210,74,.8)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(sx(T.start.x), sy(T.start.z));
      for (const p of T.cps) c.lineTo(sx(p.x), sy(p.z));
      c.stroke();
      T.cps.forEach((p, i) => {
        const hi = sel?.k === 'cp' && sel.i === i, bad = buildingAt(p.x, p.z);
        c.fillStyle = bad ? '#ff3a4a' : i === T.cps.length - 1 ? '#eee8f7' : '#ffd24a';
        c.globalAlpha = 0.25; c.beginPath(); c.arc(sx(p.x), sy(p.z), 8 * S, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
        c.beginPath(); c.arc(sx(p.x), sy(p.z), hi ? 11 : 9, 0, Math.PI * 2); c.fill();
        if (hi) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); }
        c.fillStyle = '#16121f'; c.font = '800 11px system-ui, sans-serif';
        c.fillText(i === T.cps.length - 1 ? 'F' : String(i + 1), sx(p.x), sy(p.z) + 0.5);
      });
      // start: an arrow along the car's heading
      const s = T.start, fx = -Math.sin(s.r), fz = -Math.cos(s.r);
      c.save(); c.translate(sx(s.x), sy(s.z));
      c.fillStyle = sel?.k === 'start' ? '#fff' : '#5be3a8';
      c.beginPath(); c.moveTo(fx * 14, fz * 14); c.lineTo(-fz * 8 - fx * 8, fx * 8 - fz * 8); c.lineTo(fz * 8 - fx * 8, -fx * 8 - fz * 8); c.closePath(); c.fill();
      c.restore();
    } else {
      c.strokeStyle = 'rgba(102,224,255,.6)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(sx(air.pad.x), sy(air.pad.z));
      for (const r of R.rings) c.lineTo(sx(r.x), sy(r.z));
      c.stroke();
      c.fillStyle = '#5be3a8'; c.fillRect(sx(air.pad.x) - 7, sy(air.pad.z) - 7, 14, 14);
      c.fillStyle = '#16121f'; c.fillText('H', sx(air.pad.x), sy(air.pad.z) + 0.5);
      R.rings.forEach((r, i) => {
        const hi = sel?.k === 'ring' && sel.i === i;
        const px = sx(r.x), py = sy(r.z), rr = 5.5 * S;
        const ax = Math.cos(r.yaw), az = -Math.sin(r.yaw);
        const k = Math.min(1, r.y / 80);
        c.strokeStyle = hi ? '#fff' : `hsl(${50 - k * 50} 100% ${60 + k * 10}%)`;
        c.lineWidth = hi ? 5 : 4;
        c.beginPath(); c.moveTo(px - ax * rr, py - az * rr); c.lineTo(px + ax * rr, py + az * rr); c.stroke();
        c.lineWidth = 2; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.sin(r.yaw) * rr * 0.9, py + Math.cos(r.yaw) * rr * 0.9); c.stroke();
        c.fillStyle = '#fff'; c.font = '700 11px system-ui, sans-serif';
        c.fillText(`${i + 1} · ${Math.round(r.y)} м`, px, py - 12);
      });
    }
  };

  // ---- properties of the selection ----
  const showProps = () => {
    props.replaceChildren();
    if (!sel) { const p = h('div', { class: 'ed-empty' }); setRich(p, t(kind === 'track' ? 'ws.pick.track' : 'ws.pick.rings')); props.append(p); return; }
    const del = () => {
      if (!sel) return;
      if (sel.k === 'piece') T.pieces.splice(sel.i, 1);
      else if (sel.k === 'cp') { if (T.cps.length > 1) T.cps.splice(sel.i, 1); }
      else if (sel.k === 'ring') { if (R.rings.length > 1) R.rings.splice(sel.i, 1); }
      sel = null; showProps(); draw();
    };
    if (sel.k === 'piece') {
      const p = T.pieces[sel.i];
      props.append(h('h3', { textContent: t(('ws.p.' + p.t) as Key) }));
      const pd = h('div', { class: 'ed-empty' }); setRich(pd, t(('ws.pd.' + p.t) as Key)); props.append(pd);
      props.append(slider(t('ws.rot'), -180, 180, 15, () => deg(p.r), (v) => { p.r = (v * Math.PI) / 180; toolRot = p.r; draw(); }, '°'));
      if (p.t === 'banner' || p.t === 'billboard') {
        const inp = h('input', { class: 'ed-input', value: p.s ?? 'JEZUSROOMSON', maxLength: 18, onkeydown: (e: KeyboardEvent) => e.stopPropagation() });
        inp.oninput = () => { p.s = inp.value.toUpperCase().slice(0, 18); };
        props.append(h('label', { class: 'ed-sl' }, h('div', {}, t('ws.bannerText')), inp));
      }
      props.append(btn(t('ws.del'), del, 'btn small ghost'));
    } else if (sel.k === 'cp') {
      props.append(h('h3', { textContent: t('ws.cpN', { n: sel.i + 1 }) }));
      props.append(btn(t('ws.del'), del, 'btn small ghost'));
    } else if (sel.k === 'start') {
      props.append(h('h3', { textContent: t('ws.t.start') }));
      props.append(slider(t('ws.rot'), -180, 180, 15, () => deg(T.start.r), (v) => { T.start.r = (v * Math.PI) / 180; draw(); }, '°'));
    } else if (sel.k === 'ring') {
      const r = R.rings[sel.i];
      props.append(h('h3', { textContent: t('ws.ringN', { n: sel.i + 1 }) }));
      props.append(slider(t('ws.height'), 6, 140, 1, () => r.y, (v) => { r.y = v; draw(); }, 'м'));
      props.append(slider(t('ws.rot'), -180, 180, 5, () => deg(r.yaw), (v) => { r.yaw = (v * Math.PI) / 180; draw(); }, '°'));
      props.append(slider(t('ws.tilt'), -60, 60, 5, () => -deg(r.pitch), (v) => { r.pitch = (-v * Math.PI) / 180; draw(); }, '°'));
      props.append(btn(t('ws.aim'), () => { aimRings(R.rings, { x: air.pad.x, y: air.pad.y + 14, z: air.pad.z }); showProps(); draw(); }));
      props.append(btn(t('ws.del'), del, 'btn small ghost'));
    }
  };
  showProps();

  // ---- mouse ----
  const hit = (x: number, z: number): Sel => {
    if (kind === 'rings') { const i = R.rings.findIndex((r) => Math.hypot(r.x - x, r.z - z) < 6.5); return i >= 0 ? { k: 'ring', i } : null; }
    if (Math.hypot(T.start.x - x, T.start.z - z) < 4) return { k: 'start' };
    const ci = T.cps.findIndex((p) => Math.hypot(p.x - x, p.z - z) < 5);
    if (ci >= 0) return { k: 'cp', i: ci };
    for (let i = T.pieces.length - 1; i >= 0; i--) {
      const p = T.pieces[i], f = FOOT[p.t], dx = x - p.x, dz = z - p.z;
      const lx = dx * Math.cos(p.r) - dz * Math.sin(p.r), lz = dx * Math.sin(p.r) + dz * Math.cos(p.r);
      if (Math.abs(lx) < f.w / 2 + 1 && Math.abs(lz) < f.l / 2 + 1) return { k: 'piece', i };
    }
    return null;
  };
  const posOf = (s: Sel): { x: number; z: number } | null => !s ? null : s.k === 'start' ? T.start : s.k === 'cp' ? T.cps[s.i] : s.k === 'piece' ? T.pieces[s.i] : R.rings[s.i];
  let drag: { mode: 'pan' | 'move'; px: number; py: number; ox: number; oz: number } | null = null;
  const snap = (v: number) => Math.round(v * 2) / 2;
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId);
    const r = cv.getBoundingClientRect(), x = wx(e.clientX - r.left), z = wz(e.clientY - r.top);
    if (e.button !== 0) { drag = { mode: 'pan', px: e.clientX, py: e.clientY, ox: vx, oz: vz }; return; }
    if (tool === 'select') {
      sel = hit(x, z);
      const p = posOf(sel);
      drag = p ? { mode: 'move', px: e.clientX, py: e.clientY, ox: p.x, oz: p.z } : { mode: 'pan', px: e.clientX, py: e.clientY, ox: vx, oz: vz };
      showProps(); draw();
      return;
    }
    if (tool === 'start') { T.start.x = snap(x); T.start.z = snap(z); sel = { k: 'start' }; }
    else if (tool === 'cp') {
      const at = sel?.k === 'cp' ? sel.i + 1 : T.cps.length;
      T.cps.splice(at, 0, { x: snap(x), z: snap(z) });
      sel = { k: 'cp', i: at };
    } else if (tool === 'ring') {
      const at = sel?.k === 'ring' ? sel.i + 1 : R.rings.length;
      const prev = R.rings[at - 1];
      R.rings.splice(at, 0, { x: snap(x), y: prev?.y ?? 30, z: snap(z), yaw: 0, pitch: 0 });
      const rr = R.rings[at], from = R.rings[at - 1] ?? { x: air.pad.x, z: air.pad.z };
      rr.yaw = Math.atan2(rr.x - from.x, rr.z - from.z);
      sel = { k: 'ring', i: at };
    } else {
      if (T.pieces.length >= 80) { say(t('ws.err.many'), true); return; }
      T.pieces.push({ t: tool as PieceType, x: snap(x), z: snap(z), r: toolRot, s: tool === 'banner' || tool === 'billboard' ? 'JEZUSROOMSON' : undefined });
      sel = { k: 'piece', i: T.pieces.length - 1 };
      if (pieceBad(T.pieces[sel.i])) say(t('ws.err.wall'), true); else say('');
    }
    Audio.sfx('click');
    showProps(); draw();
  };
  cv.onpointermove = (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.px) / S, dz = (e.clientY - drag.py) / S;
    if (drag.mode === 'pan') { vx = drag.ox - dx; vz = drag.oz - dz; }
    else { const p = posOf(sel); if (p) { p.x = snap(drag.ox + dx); p.z = snap(drag.oz + dz); } }
    draw();
  };
  cv.onpointerup = () => { drag = null; };
  cv.onwheel = (e) => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const x = wx(mx), z = wz(my);
    S = Math.min(9, Math.max(0.6, S * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    vx = x - (mx - W() / 2) / S; vz = z - (my - Hh() / 2) / S;
    draw();
  };
  const kd = (e: KeyboardEvent) => {
    if ((e.target as El)?.tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return;
    const step = e.shiftKey ? Math.PI / 2 : Math.PI / 12;
    if (e.code === 'KeyR' || e.code === 'KeyQ' || e.code === 'KeyE') {
      const dir = e.code === 'KeyQ' ? 1 : -1;
      if (sel?.k === 'piece') { T.pieces[sel.i].r += dir * step; toolRot = T.pieces[sel.i].r; }
      else if (sel?.k === 'start') T.start.r += dir * step;
      else if (sel?.k === 'ring') R.rings[sel.i].yaw += dir * step;
      else toolRot += dir * step;
      showProps(); draw(); e.preventDefault();
    }
    if ((e.code === 'Delete' || e.code === 'Backspace') && sel) {
      if (sel.k === 'piece') T.pieces.splice(sel.i, 1);
      else if (sel.k === 'cp' && T.cps.length > 1) T.cps.splice(sel.i, 1);
      else if (sel.k === 'ring' && R.rings.length > 1) R.rings.splice(sel.i, 1);
      sel = null; showProps(); draw(); e.preventDefault();
    }
    if (e.code === 'Escape' && tool !== 'select') { setTool('select'); e.stopPropagation(); }
  };
  addEventListener('keydown', kd, true);
  const ro = new ResizeObserver(() => draw());
  ro.observe(cv);
  cv.addEventListener('resize', () => draw());
  draw();
  return () => { removeEventListener('keydown', kd, true); ro.disconnect(); };
}

// ---------------- laser grid editor ----------------
const LTOOLS: { id: LT | 'erase'; col: string }[] = [
  { id: 'emit', col: '#c9a24a' }, { id: 'mirror', col: '#66e0ff' }, { id: 'split', col: '#9ae8ff' }, { id: 'bolt', col: '#a8b0c8' },
  { id: 'block', col: '#5a4a64' }, { id: 'gem', col: '#8a6aff' }, { id: 'target', col: '#ff2a3a' }, { id: 'filter', col: '#3a8aff' },
  { id: 'portal', col: '#ff4ad0' }, { id: 'erase', col: '#2a2236' },
];
function laserEditor(cv: HTMLCanvasElement, tools: El, props: El, d: LaserData, say: (s: string, bad?: boolean) => void): () => void {
  let tool: LT | 'erase' = 'mirror';
  const btns: HTMLButtonElement[] = [];
  const setTool = (id: string) => { tool = id as LT; btns.forEach((b) => (b as unknown as { upd: () => void }).upd()); legend(); };
  for (const lt of LTOOLS) btns.push(toolBtn(tools, lt.id, t(('ws.l.' + lt.id) as Key), lt.col, () => tool, setTool));
  const keys = h('div', { class: 'ed-keys' });
  setRich(keys, t('ws.keys.laser'));
  tools.append(keys);
  const legend = () => {
    props.replaceChildren();
    props.append(h('h3', { textContent: t(('ws.l.' + tool) as Key) }));
    const p = h('div', { class: 'ed-empty' }); setRich(p, t(('ws.ld.' + tool) as Key)); props.append(p);
    props.append(slider(t('ws.gw'), 4, 8, 1, () => d.w, (v) => { d.w = v; d.cells = d.cells.filter((c) => c.i < d.w); draw(); }, ''));
    props.append(slider(t('ws.gh'), 3, 5, 1, () => d.h, (v) => { d.h = v; d.cells = d.cells.filter((c) => c.j < d.h); draw(); }, ''));
    const sol = h('div', { class: 'ed-empty' }); setRich(sol, t('ws.laserRule')); props.append(sol);
  };
  legend();
  const geo = () => {
    const r = cv.getBoundingClientRect();
    const k = Math.min((r.width - 20) / d.w, (r.height - 20) / d.h);
    return { k, ox: (r.width - k * d.w) / 2, oy: (r.height - k * d.h) / 2, w: r.width, h: r.height };
  };
  const BC = ['#ff2a3a', '#3a8aff'], PC = ['#ff4ad0', '#5affc0'];
  const draw = () => {
    const c = fit(cv), G = geo();
    c.fillStyle = '#120e1a'; c.fillRect(0, 0, G.w, G.h);
    const tr = traceLaser(d);
    for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) {
      c.fillStyle = '#1e1828'; c.fillRect(G.ox + i * G.k + 2, G.oy + j * G.k + 2, G.k - 4, G.k - 4);
      c.strokeStyle = 'rgba(106,58,255,.35)'; c.lineWidth = 1.5; c.beginPath(); c.arc(G.ox + (i + 0.5) * G.k, G.oy + (j + 0.5) * G.k, G.k * 0.36, 0, Math.PI * 2); c.stroke();
    }
    const cx = (i: number) => G.ox + (i + 0.5) * G.k, cy = (j: number) => G.oy + (j + 0.5) * G.k;
    // beams under the pieces
    for (const s of tr.segs) {
      let x1 = cx(s.i1), y1 = cy(s.j1);
      // a beam that leaves the grid stops at the wall
      if (s.out) { x1 -= Math.sign(s.i1 - s.i0) * G.k * 0.5; y1 -= Math.sign(s.j1 - s.j0) * G.k * 0.5; }
      c.strokeStyle = BC[s.c]; c.lineWidth = 4; c.shadowColor = BC[s.c]; c.shadowBlur = 10;
      c.beginPath(); c.moveTo(cx(s.i0), cy(s.j0)); c.lineTo(x1, y1); c.stroke();
    }
    c.shadowBlur = 0;
    for (const q of d.cells) {
      const x = cx(q.i), y = cy(q.j), r = G.k * 0.36, lit = tr.lit.has(q.i + ',' + q.j);
      c.save(); c.translate(x, y);
      switch (q.t) {
        case 'emit': c.rotate(q.d * Math.PI / 2); c.fillStyle = '#c9a24a'; c.fillRect(-r * 0.7, -r * 0.5, r * 1.3, r); c.fillStyle = '#ff3040'; c.beginPath(); c.arc(r * 0.7, 0, r * 0.25, 0, Math.PI * 2); c.fill(); break;
        case 'mirror': case 'bolt': case 'split':
          c.strokeStyle = q.t === 'split' ? '#9ae8ff' : q.t === 'bolt' ? '#a8b0c8' : '#e8eeff'; c.lineWidth = q.t === 'split' ? 7 : 5;
          c.beginPath(); if (q.d === 0) { c.moveTo(-r, r); c.lineTo(r, -r); } else { c.moveTo(-r, -r); c.lineTo(r, r); } c.stroke();
          if (movable(q.t)) { c.strokeStyle = 'rgba(102,224,255,.8)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r * 1.15, 0, Math.PI * 2); c.stroke(); }
          if (q.t === 'bolt') { c.fillStyle = '#c9a24a'; for (const s of [-1, 1]) { c.beginPath(); c.arc(s * r * 0.8, s * r * 0.2 + r * 0.6, 3, 0, Math.PI * 2); c.fill(); } }
          break;
        case 'block': c.fillStyle = '#4a3a54'; c.fillRect(-r, -r, r * 2, r * 2); c.strokeStyle = '#2a2034'; c.strokeRect(-r, -r, r * 2, r * 2); break;
        case 'gem': c.fillStyle = lit ? '#ff60ff' : '#8a6aff'; c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.7, 0); c.lineTo(0, r); c.lineTo(-r * 0.7, 0); c.closePath(); c.fill(); break;
        case 'target': c.fillStyle = BC[q.c]; c.globalAlpha = lit ? 1 : 0.45; c.beginPath(); c.arc(0, 0, r * 0.8, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; c.strokeStyle = '#c9a24a'; c.lineWidth = 3; c.stroke(); break;
        case 'filter': c.fillStyle = BC[q.c]; c.globalAlpha = 0.55; c.rotate(Math.PI / 4); c.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 1.2); c.globalAlpha = 1; c.strokeStyle = '#c9a24a'; c.lineWidth = 2; c.strokeRect(-r * 0.6, -r * 0.6, r * 1.2, r * 1.2); break;
        case 'portal': c.strokeStyle = PC[q.c % 2]; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, r * 0.8, 0, Math.PI * 2); c.stroke(); c.fillStyle = PC[q.c % 2]; c.globalAlpha = 0.3; c.fill(); c.globalAlpha = 1; break;
      }
      c.restore();
    }
    if (tr.solved) say(t('ws.laserOk')); else say(t('ws.laserNo'), true);
  };
  const cellAt = (e: PointerEvent | MouseEvent): [number, number] | null => {
    const r = cv.getBoundingClientRect(), G = geo();
    const i = Math.floor((e.clientX - r.left - G.ox) / G.k), j = Math.floor((e.clientY - r.top - G.oy) / G.k);
    return i < 0 || j < 0 || i >= d.w || j >= d.h ? null : [i, j];
  };
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.onpointerdown = (e) => {
    const at = cellAt(e);
    if (!at) return;
    const [i, j] = at;
    const cur = d.cells.find((c) => c.i === i && c.j === j);
    if (e.button === 2 || tool === 'erase') { d.cells = d.cells.filter((c) => c !== cur); Audio.sfx('click'); draw(); return; }
    if (cur && cur.t === tool) {
      // the same piece again: turn it / change its colour / switch the portal pair
      if (cur.t === 'emit') cur.d = (cur.d + 1) % 4;
      else if (cur.t === 'mirror' || cur.t === 'bolt' || cur.t === 'split') cur.d = 1 - cur.d;
      else if (cur.t === 'target' || cur.t === 'filter') cur.c = 1 - cur.c;
      else if (cur.t === 'portal') cur.c = (cur.c + 1) % 2;
    } else {
      d.cells = d.cells.filter((c) => c !== cur);
      const n: LCell = { t: tool as LT, i, j, d: 0, c: tool === 'filter' ? 1 : 0 };
      if (tool === 'portal') { const a = d.cells.filter((c) => c.t === 'portal' && c.c === 0).length; n.c = a >= 2 ? 1 : 0; }
      d.cells.push(n);
    }
    Audio.sfx('click');
    draw();
  };
  const ro = new ResizeObserver(() => draw());
  ro.observe(cv);
  cv.addEventListener('resize', () => draw());
  draw();
  return () => ro.disconnect();
}
export type { Ring };
