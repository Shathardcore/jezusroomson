/**
 * The drawn world (co-op branch, third ending). Reached from the backrooms when 2+ players
 * walk through the drawn door together. Three co-op trials each colour one crayon slot of
 * the door home; all players at the open door = the «Together» ending.
 *
 * One "world master" (lowest id among players here) simulates the trials and writes shared
 * state; everyone renders from it. Keys: dw.got (bitmask of solved trials), dw.br (plates
 * pressed), dw.col (colouring round), dw.er (eraser round). Event dw.end starts the ending.
 *
 * Side games (not part of the story) are found by file: minigames/{monopoly,crocodile,alias}/index.ts,
 * each default-exporting `(ctx: WorldContext) => Minigame`.
 */
import * as THREE from 'three';
import { t } from '@/i18n';
import type { Interactable, Minigame, World, WorldContext, WorldFactory } from '@/game/types';
import { CRAYONS, mixCss } from './art';
import { BED, BOOTHS, buildDrawn, DOOR, EASEL, FIELD, PENCIL, PLATE_A, PLATE_B, RING, RIVER } from './layout';

type SideMod = { default: (ctx: WorldContext) => Minigame };
const SIDE = import.meta.glob<SideMod>('../../minigames/{monopoly,crocodile,alias}/index.ts');

interface ColRound { on: 1; left: number; need: number[][]; fill: number; slots: string[] }
interface ErRound { on: 1; x: number; z: number; left: number; out: string[]; slots: string[] }
const COL_TIME = 50, ER_TIME = 40, ER_WAIT = 3;

const factory: WorldFactory = (ctx) => {
  const D = buildDrawn();
  const { net, shared, hud, player } = ctx;
  const me = net.myId;
  let soloOk = false; // tester toggle (?dev): trials work with one player
  const offs: (() => void)[] = [];

  // ---- who is here ----
  const tmp = { x: 0, z: 0 };
  const people = () => {
    const a = [{ id: me, x: player.pos.x, z: player.pos.z }];
    for (const o of net.others('drawn')) a.push({ id: o.id, x: o.root.position.x, z: o.root.position.z });
    return a;
  };
  const isMaster = () => [...net.playersIn('drawn'), me].sort()[0] === me;
  const crewOk = () => soloOk || people().length >= 2;
  void tmp;

  // ---- solved trials: shared bitmask, remembered per player too (re-entry) ----
  let own = 0;
  for (let i = 0; i < 3; i++) if (ctx.flag('dw.t' + i)) own |= 1 << i;
  if (own & ~shared.get<number>('dw.got', 0)) shared.set('dw.got', shared.get<number>('dw.got', 0) | own);
  const got = () => shared.get<number>('dw.got', 0) | own;
  const solve = (bit: number) => { if (!(got() & bit)) shared.set('dw.got', got() | bit); };
  const applyGot = () => {
    const g = got();
    for (let i = 0; i < 3; i++) if (g & (1 << i) && !ctx.flag('dw.t' + i)) { ctx.flag('dw.t' + i, true); own |= 1 << i; }
    D.drawDoor(g, g === 7);
    applyBridge();
    if (g & 2 && !shared.get<ColRound | null>('dw.col', null)) drawField(null);
  };
  let lastGot = got();
  offs.push(shared.watch('dw.got', () => {
    const g = got(), fresh = g & ~lastGot;
    lastGot = g;
    if (fresh) {
      ctx.sfx('win');
      const n = [1, 2, 4].filter((b) => g & b).length;
      hud.toast(t(g === 7 ? 'dw.doorOpen' : 'dw.piece', { n }), true, 4500);
    }
    applyGot();
  }));

  // ---- trial 1: the ghost bridge (stand on a plate so the other can cross) ----
  let br = shared.get<number>('dw.br', 0);
  const solid = () => !!(got() & 1) || br > 0;
  function applyBridge() {
    const s = solid();
    D.lane.off = s;
    D.bridge.visible = s;
    D.bridgeM.opacity = got() & 1 ? 1 : 0.9;
    D.ghost.visible = !s;
    D.plates[0].material = got() & 1 || br & 1 ? D.plateOn : D.plateOff;
    D.plates[1].material = got() & 1 || br & 2 ? D.plateOn : D.plateOff;
  }
  offs.push(shared.watch('dw.br', (v) => {
    const was = solid();
    br = (v as number) || 0;
    if (solid() !== was) ctx.sfx(solid() ? 'pop' : 'swish');
    applyBridge();
  }));
  const bridgeTick = (ps: ReturnType<typeof people>) => {
    if (got() & 1) return;
    let b = 0;
    for (const q of ps) {
      if (Math.hypot(q.x - PLATE_A.x, q.z - PLATE_A.z) < 1.2) b |= 1;
      if (Math.hypot(q.x - PLATE_B.x, q.z - PLATE_B.z) < 1.2) b |= 2;
    }
    if (b !== br) shared.set('dw.br', b);
    if (crewOk() && ps.every((q) => q.z < RIVER.z0 - 0.6)) solve(1);
  };

  // ---- trial 2: colouring (each player holds one crayon, mixed tiles need two) ----
  const nTiles = FIELD.cols * FIELD.rows;
  function drawField(r: ColRound | null) {
    for (let i = 0; i < nTiles; i++) {
      if (!r) {
        const done = !!(got() & 2);
        D.drawTile(i, [], done ? [CRAYONS[i % 4].css, mixCss(i % 4, (i + 1) % 4)][(i * 7) % 3 ? 0 : 1] : null);
        continue;
      }
      const need = r.need[i], fill = r.fill & (1 << i);
      const css = need.length > 1 ? mixCss(need[0], need[1]) : CRAYONS[need[0]].css;
      D.drawTile(i, need.map((c) => CRAYONS[c].css), fill ? css : null);
    }
  }
  const mySlot = (slots: string[]) => slots.indexOf(me);
  let col = shared.get<ColRound | null>('dw.col', null);
  let lastFill = col?.fill ?? 0;
  drawField(col);
  offs.push(shared.watch('dw.col', (v) => {
    const prev = col;
    col = (v as ColRound | null) ?? null;
    if (col && !prev) { ctx.sfx('gate'); hud.toast(t('dw.col.go'), true, 3500); }
    if (col && col.fill !== lastFill) ctx.sfx('pop');
    lastFill = col?.fill ?? 0;
    drawField(col);
  }));
  offs.push(net.onEvent('dw.colFail', () => { ctx.sfx('over'); hud.toast(t('dw.col.fail'), false, 3500); }));
  const startColour = () => {
    if (got() & 2) return void hud.toast(t('dw.col.done'));
    if (col) return;
    if (!crewOk()) { ctx.sfx('bad'); return void hud.toast(t('dw.needFriend')); }
    const slots = people().map((q) => q.id).sort();
    const n = Math.min(4, slots.length);
    const need: number[][] = [];
    for (let i = 0; i < nTiles; i++) {
      const a = i % n;
      // every third tile needs two crayons at once (if there is more than one colour)
      need.push(n > 1 && i % 3 === 2 ? [a, (a + 1 + (i % (n - 1 || 1))) % n].sort() : [a]);
    }
    for (let i = need.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [need[i], need[j]] = [need[j], need[i]]; }
    shared.set('dw.col', { on: 1, left: COL_TIME, need, fill: 0, slots } satisfies ColRound);
  };
  let colAcc = 0, colClock = 0;
  const colourTick = (dt: number, ps: ReturnType<typeof people>) => {
    if (!col) return;
    colClock += dt; colAcc += dt;
    if (colAcc < 0.2) return;
    colAcc = 0;
    let fill = col.fill;
    const half = FIELD.tile / 2;
    D.tiles.forEach((T, i) => {
      if (fill & (1 << i)) return;
      const on = new Set<number>();
      for (const q of ps) {
        const s = col!.slots.indexOf(q.id);
        if (s >= 0 && Math.abs(q.x - T.x) < half && Math.abs(q.z - T.z) < half) on.add(s % 4);
      }
      if (col!.need[i].every((c) => on.has(c))) fill |= 1 << i;
    });
    const left = Math.max(0, col.left - Math.floor(colClock));
    if (colClock >= 1) colClock -= Math.floor(colClock);
    if (fill === (1 << nTiles) - 1) { shared.set('dw.col', null); solve(2); return; }
    if (left <= 0) { shared.set('dw.col', null); net.event('dw.colFail'); return; }
    if (fill !== col.fill || left !== col.left) shared.set('dw.col', { ...col, fill, left });
  };

  // ---- trial 3: the eraser (survive together, stand by an erased friend to redraw them) ----
  let er = shared.get<ErRound | null>('dw.er', null);
  const erPos = new THREE.Vector3(RING.x, 0, RING.z - RING.r + 2);
  let iFroze = false;
  offs.push(shared.watch('dw.er', (v) => {
    const prev = er;
    er = (v as ErRound | null) ?? null;
    if (er && !prev) {
      ctx.sfx('gate');
      hud.toast(t('dw.er.go'), true, 4000);
      // everyone in the trial starts inside the ring
      if (er.slots.includes(me) && Math.hypot(player.pos.x - RING.x, player.pos.z - RING.z) > RING.r - 0.5) player.pos.set(PENCIL.x, 0, RING.z + RING.r - 1.5);
    }
    if (er && prev && er.out.length > prev.out.length && er.out.includes(me) && !prev.out.includes(me)) { ctx.sfx('hurt'); hud.toast(t('dw.er.you'), false, 3000); }
  }));
  offs.push(net.onEvent('dw.erFail', () => { ctx.sfx('over'); hud.toast(t('dw.er.fail'), false, 3500); }));
  const startEraser = () => {
    if (got() & 4) return void hud.toast(t('dw.er.done'));
    if (er) return;
    if (!crewOk()) { ctx.sfx('bad'); return void hud.toast(t('dw.needFriend')); }
    const slots = people().filter((q) => Math.hypot(q.x - RING.x, q.z - RING.z) < RING.r + 8).map((q) => q.id);
    shared.set('dw.er', { on: 1, x: RING.x, z: RING.z - RING.r + 2, left: ER_TIME + ER_WAIT, out: [], slots } satisfies ErRound);
  };
  const M = { x: 0, z: 0, clock: 0, total: 0, send: 0, revive: new Map<string, number>() };
  let erLive = false;
  const eraserTick = (dt: number, ps: ReturnType<typeof people>) => {
    if (!er) { erLive = false; return; }
    if (!erLive) { erLive = true; M.x = er.x; M.z = er.z; M.clock = 0; M.total = er.left; M.revive.clear(); }
    M.clock += dt;
    const left = Math.max(0, M.total - Math.floor(M.clock));
    const inn = ps.filter((q) => er!.slots.includes(q.id));
    const alive = inn.filter((q) => !er!.out.includes(q.id));
    const out = [...er.out];
    if (left <= ER_TIME) {
      let tgt: (typeof alive)[number] | null = null, bd = 1e9;
      for (const q of alive) { const d = Math.hypot(q.x - M.x, q.z - M.z); if (d < bd) { bd = d; tgt = q; } }
      if (tgt) {
        const sp = 3.1 + (ER_TIME - left) * 0.045;
        const k = Math.min(bd, sp * dt) / (bd || 1);
        M.x += (tgt.x - M.x) * k; M.z += (tgt.z - M.z) * k;
        if (bd < 1.35) out.push(tgt.id);
      }
      for (const id of er.out) {
        const q = inn.find((x) => x.id === id);
        const near = q && alive.some((a) => Math.hypot(a.x - q.x, a.z - q.z) < 1.6);
        const v = near ? (M.revive.get(id) ?? 0) + dt : 0;
        M.revive.set(id, v);
        if (v > 1.2) { out.splice(out.indexOf(id), 1); M.revive.delete(id); }
      }
    }
    if (left <= 0) { shared.set('dw.er', null); solve(4); return; }
    if (inn.length && out.length >= inn.length) { shared.set('dw.er', null); net.event('dw.erFail'); return; }
    if (!inn.length) { shared.set('dw.er', null); return; }
    if ((M.send += dt) > 0.16 || out.length !== er.out.length) {
      M.send = 0;
      shared.set('dw.er', { ...er, x: +M.x.toFixed(2), z: +M.z.toFixed(2), left, out });
    }
  };

  // ---- the door home & the «Together» ending ----
  let ending = -1;
  const cam = ctx.engine.camera;
  const camFrom = new THREE.Vector3(), camLook = new THREE.Vector3(DOOR.x, 1.6, DOOR.z);
  const card = document.createElement('div');
  card.className = 'dw-end';
  const finish = () => { card.remove(); ctx.goTo('room', { x: 0.4, z: 1.6, yaw: 0 }); };
  const startEnding = () => {
    if (ending >= 0) return;
    ending = 0;
    camFrom.copy(cam.position);
    player.frozen = true;
    hud.prompt(null);
    ctx.sfx('portal');
    const first = !ctx.flag('story.coop');
    ctx.flag('story.coop', true);
    ctx.flag('ach.coopend', true);
    const h = document.createElement('h2'); h.textContent = t('dw.end.title');
    const p = document.createElement('p'); p.textContent = t('dw.end.text');
    const s = document.createElement('p'); s.className = 'dw-sub'; s.textContent = first ? t('dw.end.unlock') : '';
    const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = t('dw.end.home');
    b.addEventListener('click', finish);
    card.append(h, p, s, b);
  };
  offs.push(net.onEvent('dw.end', startEnding));
  const useDoor = () => {
    if (got() !== 7) { ctx.sfx('bad'); return void hud.toast(t('dw.doorShut', { n: [1, 2, 4].filter((b) => got() & b).length })); }
    const ps = people();
    const far = ps.filter((q) => Math.hypot(q.x - DOOR.x, q.z - DOOR.z) > 4.5).length;
    if (far) { ctx.sfx('bad'); return void hud.toast(t('dw.gather', { n: far })); }
    net.event('dw.end');
  };

  // ---- side games ----
  const side = (k: keyof typeof BOOTHS): Interactable => {
    const path = `../../minigames/${k}/index.ts`;
    return {
      id: 'dw.' + k, label: () => t(('dw.side.' + k) as never), at: new THREE.Vector3(BOOTHS[k].x, 1.2, BOOTHS[k].z), radius: 2.4,
      use: () => {
        const load = SIDE[path];
        if (!load) return void hud.toast(t('dw.soon'));
        void load().then((m) => {
          ctx.startMinigame(m.default(ctx));
          // invite everyone online: whoever accepts appears at this booth and sits at the same table
          const B = BOOTHS[k], busy = net.others('drawn').some((o) => Math.hypot(o.root.position.x - B.x, o.root.position.z - B.z) < 3.5);
          if (net.online && net.roster.length > 1 && !busy) ctx.events.open(t(('dw.side.' + k) as never));
        });
      },
    };
  };
  for (const k of Object.keys(BOOTHS) as (keyof typeof BOOTHS)[]) D.booth(BOOTHS[k], t(('dw.side.' + k) as never), ['#ff9a2a', '#3f7dff', '#3fc85a'][Object.keys(BOOTHS).indexOf(k)]);

  applyGot();
  const fw = new THREE.Vector3();
  const world: World = {
    id: 'drawn',
    root: D.root,
    collision: D.col,
    spawn: { x: BED.x - 2.5, z: BED.z - 1.5, yaw: 0.35 },
    env: { background: 0xcfe9ff, fog: { color: 0xeaf4ff, density: 0.007 }, envIntensity: 0.3, grade: 'drawn' },
    music: 'room',
    interactables: [
      { id: 'dw.bed', label: 'dw.wake', at: new THREE.Vector3(BED.x, 0.8, BED.z), radius: 2.2, enabled: () => ending < 0, use: () => ctx.goTo('room', { x: 0.4, z: 1.6, yaw: 0 }) },
      { id: 'dw.easel', label: () => (got() & 2 ? t('dw.col.done') : t('dw.col.start')), at: new THREE.Vector3(EASEL.x, 1.2, EASEL.z), radius: 2.2, enabled: () => !col, use: startColour },
      { id: 'dw.pencil', label: () => (got() & 4 ? t('dw.er.done') : t('dw.er.start')), at: new THREE.Vector3(PENCIL.x, 1.4, PENCIL.z), radius: 2.2, enabled: () => !er, use: startEraser },
      { id: 'dw.door', label: () => (got() === 7 ? t('dw.door.go') : t('dw.door')), at: new THREE.Vector3(DOOR.x, 1.6, DOOR.z), radius: 3, enabled: () => ending < 0, use: useDoor },
      side('monopoly'), side('crocodile'), side('alias'),
    ],
    get customControl() { return ending >= 0; },
    dev: {
      'Можно одному': () => { soloOk = !soloOk; hud.toast(soloOk ? 'solo ON' : 'solo OFF'); },
      'Мост ✓': () => solve(1),
      'Раскраска ✓': () => solve(2),
      'Ластик ✓': () => solve(4),
      'Финал': () => net.event('dw.end'),
    },
    update(dt, time) {
      const p = player.pos;
      // fell off the ghost bridge → splash back to the nearest bank
      if (!solid() && Math.abs(p.x) < RIVER.lane + 0.2 && p.z > RIVER.z0 - 0.2 && p.z < RIVER.z1 + 0.2) {
        ctx.sfx('water');
        p.z = p.z > (RIVER.z0 + RIVER.z1) / 2 ? RIVER.z1 + 1.2 : RIVER.z0 - 1.2;
        hud.toast(t('dw.splash'), false, 2200);
      }
      // the eraser
      if (er) {
        D.eraser.position.x += (er.x - D.eraser.position.x) * Math.min(1, dt * 8);
        D.eraser.position.z += (er.z - D.eraser.position.z) * Math.min(1, dt * 8);
        D.eraser.rotation.y = Math.atan2(p.x - D.eraser.position.x, p.z - D.eraser.position.z) - Math.PI / 2;
        D.erBox.position.y = 0.65 + Math.abs(Math.sin(time * 9)) * 0.25;
        const outMe = er.out.includes(me);
        if (outMe !== iFroze) { iFroze = outMe; player.frozen = outMe; }
        // the ring is the edge of the page: stay inside while the round runs
        if (er.slots.includes(me)) {
          const dx = p.x - RING.x, dz = p.z - RING.z, d = Math.hypot(dx, dz);
          if (d > RING.r - 0.3) { p.x = RING.x + (dx / d) * (RING.r - 0.3); p.z = RING.z + (dz / d) * (RING.r - 0.3); }
        }
        const left = er.left > ER_TIME ? er.left - ER_TIME : er.left;
        hud.status(outMe ? t('dw.er.outSt') : er.left > ER_TIME ? t('dw.er.ready', { s: left }) : t('dw.er.st', { s: left, n: er.out.length }));
      } else {
        if (iFroze) { iFroze = false; player.frozen = false; }
        D.eraser.position.lerp(erPos, Math.min(1, dt * 2));
        D.erBox.position.y = 0.65 + Math.sin(time * 1.5) * 0.05;
        if (col) {
          const s = mySlot(col.slots);
          hud.status(s >= 0 ? t('dw.col.st', { c: t(CRAYONS[s % 4].key as never), s: col.left }) : t('dw.col.watch', { s: col.left }));
        } else hud.status('');
      }
      // master runs the trials for everyone
      if (isMaster() && ending < 0) {
        const ps = people();
        bridgeTick(ps);
        colourTick(dt, ps);
        eraserTick(dt, ps);
      }
      // cards face the camera (yaw only), clouds drift, the river flows
      for (const b of D.bills) b.rotation.y = Math.atan2(cam.position.x - b.position.x, cam.position.z - b.position.z);
      for (const c of D.clouds) { c.userData.a += dt * 0.004; c.position.x = Math.cos(c.userData.a) * c.userData.r; c.position.z = Math.sin(c.userData.a) * c.userData.r; }
      D.riverT.offset.x = (time * 0.04) % 1;
      // the ending: the camera floats up through the open door while the page goes white
      if (ending >= 0) {
        ending += dt;
        const u = Math.min(1, ending / 5), e = u * u * (3 - 2 * u);
        fw.set(DOOR.x, 1.6, DOOR.z + 1.2);
        cam.position.lerpVectors(camFrom, fw, e);
        cam.lookAt(camLook.set(DOOR.x, 1.65, DOOR.z));
        if (ending > 3.6 && !card.isConnected) { document.body.append(card); ctx.input.unlock(); }
        if (card.isConnected) card.style.opacity = String(Math.min(1, (ending - 3.6) / 1.2));
      }
    },
    dispose() {
      offs.forEach((f) => f());
      card.remove();
      if (iFroze || ending >= 0) player.frozen = false;
      hud.status('');
    },
  };
  return world;
};
export default factory;
