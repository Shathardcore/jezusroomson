/** The starting room: wires interactables, shared state and mini-games to the layout. */
import * as THREE from 'three';
import { canvasTex, rng } from '@/engine/build';
import { t } from '@/i18n';
import { OUTFITS } from '@/game/outfits';
import type { Interactable, World, WorldFactory } from '@/game/types';
import { drawTerminal, snake } from '@/minigames/snake';
import { rhythm, LANE_COLORS } from '@/minigames/rhythm';
import { tapeSpot } from '@/game/tapes';
import { Cycle } from '@/game/cycle';
import { buildRuin } from './ruin';
import { rackCoop } from '@/minigames/rack';
import { animateCat, makeCat } from '@/game/props/cat';
import { buildRoom } from './layout';
import { windowVista } from './vista';
import { kidWorld } from './kidworld';

/** Floor crack to the pool finale: in plain sight, away from the cellar hatch and off the rug. */
const CRACK = new THREE.Vector3(3.0, 0.02, -0.45);
/** Torn wallpaper in the corner by the bed: yellow Backrooms wallpaper shows through (entrance). */
const TEAR = new THREE.Vector3(3.9, 0.85, 2.62);
const RGB_SETS = [[0x5be3a8, 0x6aa3ff, 0xd98cff], [0xff5a5a, 0xff9a3c, 0xffd23c], [0x3cffd2, 0x3c8cff, 0x7a3cff], [0xffffff, 0xffffff, 0xffffff]];

const factory: WorldFactory = (ctx) => {
  const R = buildRoom();
  const vista = windowVista(ctx.engine.renderer, R.root);
  const kids = kidWorld(ctx.engine.renderer, R.root);
  // until the portal is lit, the open door shows the crayon world behind a barrier
  const barrier = R.col.add(3.98, 0.8, 4.4, 2.0, Infinity, 'barrier');
  const { shared, net } = ctx;
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  drawTerminal(R.screen.canvas.getContext('2d')!);
  R.screen.tex.needsUpdate = true;

  // ---- shared toggles ----
  const applyLamp = (on: boolean) => {
    R.lampLight.intensity = on ? 9 : 0;
    R.decor.setLamp(on);
    R.shadeM.emissiveIntensity = on ? 1.2 : 0.05;
  };
  const applyRgb = (i: number) => {
    const set = RGB_SETS[i % RGB_SETS.length];
    R.strips.forEach((s, k) => {
      const m = s.material as THREE.MeshStandardMaterial;
      m.color.setHex(set[k]);
      m.emissive.setHex(set[k]);
    });
    R.rgbLight.color.setHex(set[1]);
  };
  let doorOpen = false;
  const portalLit = () => shared.get('room.portal', false) || ctx.flag('room.portalLit');
  const applyDoor = (open: boolean) => {
    doorOpen = open;
    const lit = portalLit();
    R.doorCol.off = open;
    barrier.off = lit;
    R.portal.visible = open && lit;
    R.portalLight.intensity = open && lit ? 3 : 0;
    kids.group.visible = !lit;
  };
  const offs = [
    shared.watch('room.lamp', (v) => applyLamp(v as boolean)),
    shared.watch('room.rgb', (v) => applyRgb(v as number)),
    shared.watch('room.door', (v) => { applyDoor(v as boolean); ctx.sfx('door'); }),
    shared.watch('room.portal', (v) => { if (v) { applyDoor(doorOpen); ctx.sfx('portal'); } }),
    net.onEvent('room.bounce', () => ctx.sfx('jump')),
  ];
  applyLamp(shared.get('room.lamp', true));
  applyRgb(shared.get('room.rgb', 0));
  applyDoor(shared.get('room.door', false));
  let doorA = 0;

  // ---- secret bookcase: two or more players pull the books at the same time → it slides aside and
  // shows a crayon-drawn doorway into the drawn world. Pulls are one-off events; every client counts
  // the distinct pullers it heard within PULL_WIN seconds and the first to see 2 opens it for all.
  const PULL_WIN = 4;
  const pulls = new Map<string, number>();
  let clock = 0, shelfX = 0, shelfJig = 0, soloShelf = false, entering = false, closetA = 0;
  const shelfOpen = () => shared.get('room.shelf', false);
  if (shelfOpen()) shelfX = -1.25;
  const pullers = () => {
    const here = new Set([...net.playersIn('room'), net.myId]);
    return [...pulls].filter(([id, tm]) => clock - tm < PULL_WIN && here.has(id)).length;
  };
  offs.push(
    net.onEvent('room.pull', (_d, from) => {
      pulls.set(from, clock);
      shelfJig = 1;
      ctx.sfx('click');
      if (!shelfOpen() && (pullers() >= 2 || soloShelf)) shared.set('room.shelf', true);
    }),
    shared.watch('room.shelf', (v) => { if (v) { ctx.sfx('door'); ctx.hud.toast(t('rm.shelfOpen'), true, 4000); } }),
  );

  // ---- mini-games ----
  // ---- rhythm game at the speaker: pads flash per lane, the sub pumps, notes fly out ----
  let rhBeat = -1, brPush = 0;
  const notes = noteSprites(R.root);
  const rhHooks = {
    lane: (l: number) => { (R.pads[l].material as THREE.MeshStandardMaterial).emissiveIntensity = 2.4; },
    beat: (lv: number) => (rhBeat = lv),
    fly: (l: number, small: boolean) => notes.fly(l, small),
  };  // invited to a rhythm duel: the start comes here, open the game straight into the song
  const offRh = ctx.events.on('rh', (e) => ctx.startMinigame(rhythm(ctx, rhHooks, e)));

  const tape = tapeSpot(ctx, 'room', R.root, v3(1.55, 0.64, -2.45));
  // NG+ cycles: the room is falling apart
  const ruin = Cycle.level() ? buildRuin(Cycle.level()) : null;
  if (ruin) R.root.add(ruin);
  const rack = rackCoop(ctx, R.units, (n) => n >= 25 && unlock('ach.rack25'));
  const unlock = (flag: string) => {
    if (ctx.flag(flag)) return;
    ctx.flag(flag, true);
    const o = OUTFITS.find((x) => x.unlock === flag);
    ctx.sfx('pickup');
    ctx.hud.toast('🏆 ' + (o ? t('outfit.changed', { name: o.name }) : flag), true, 4500);
  };

  // ---- interactables ----
  // ---- quest: two hidden cats → stone → break the window → flight ----
  const cats = [
    // grey cat naps on the bed (was hidden under the desk behind the chair)
    { o: makeCat(0x8a8d96, 0x6a6d76, 0xe8d060), at: v3(2.55, 0.58, 2.45), ry: 2.5 },
    { o: makeCat(0xe0883a, 0xf2b777, 0x4aa03a), at: v3(3.2, 2.3, -2.4), ry: -Math.PI / 2 },
  ];
  cats.forEach((c, i) => {
    c.o.position.copy(c.at);
    c.o.rotation.y = c.ry;
    c.o.visible = !ctx.flag(`room.cat${i}`);
    R.root.add(c.o);
  });
  const catsFound = () => cats.filter((_, i) => ctx.flag(`room.cat${i}`)).length;
  const findCat = (i: number) => {
    ctx.flag(`room.cat${i}`, true);
    cats[i].o.visible = false;
    ctx.sfx('meow');
    if (catsFound() === 2) ctx.items.give('stone');
    else ctx.hud.toast(t('q.cat', { n: catsFound() }));
  };
  // the window is shared: once anyone breaks it, everyone in the room can fly out
  const windowBroken = () => ctx.flag('room.window') || shared.get('room.window', false);
  const breakWindow = () => {
    ctx.flag('room.window', true);
    ctx.items.take('stone');
    R.glass.visible = false;
    ctx.sfx('glass');
    R.shatter();
    shared.set('room.window', true);
  };
  if (windowBroken()) { R.glass.visible = false; R.brokenFrame(); }
  offs.push(shared.watch('room.window', (v) => {
    if (!v || !R.glass.visible) return;
    R.glass.visible = false; ctx.sfx('glass'); R.shatter();
  }));
  const meow = { t: 8 };
  const I: Interactable[] = [
    { id: 'snake', label: 'it.snake', at: v3(-3.65, 1.35, 0.1), radius: 1.7, use: () => ctx.startMinigame(snake(ctx, R.screen, (n) => n >= 20 && unlock('ach.snake20'), {
      lamp: () => shared.get('room.lamp', true),
      onGate: () => void import('@/minigames/bigsnake').then((m) => ctx.startMinigame(m.bigSnake(ctx, R.screen))),
      onDark: () => void import('@/minigames/snakeland').then((m) => ctx.startMinigame(m.snakeLand(ctx))),
    })) },
    { id: 'simon', label: 'it.simon', at: v3(0.2, 0.7, -2.6), radius: 1.9, use: () => ctx.startMinigame(rhythm(ctx, rhHooks)) },
    { id: 'rack', label: 'it.rack', at: v3(3.2, 1.4, -1.95), radius: 1.9, use: () => ctx.startMinigame(rack.minigame()) },
    { id: 'lamp', label: 'it.lamp', at: v3(-3.5, 1.4, -0.8), radius: 1.5, use: () => { ctx.sfx('click'); shared.set('room.lamp', !shared.get('room.lamp', true)); } },
    { id: 'rgb', label: 'it.rgb', at: v3(-2.89, 0.6, -2.2), radius: 1.5, use: () => { ctx.sfx('click'); shared.set('room.rgb', (shared.get('room.rgb', 0) + 1) % RGB_SETS.length); } },
    {
      id: 'door', label: () => (doorOpen && !portalLit() && ctx.items.has('lighter') ? t('it.lightPortal') : t('it.door')), at: v3(3.9, 1.1, 1.4), radius: 1.7,
      use: () => {
        if (doorOpen && !portalLit()) {
          if (!ctx.items.has('lighter')) { ctx.sfx('bad'); ctx.hud.toast(t('q.doorLocked')); return; }
          ctx.flag('room.portalLit', true);
          shared.set('room.portal', true);
          ctx.hud.toast(t('q.portalLit'));
          return;
        }
        shared.set('room.door', !shared.get('room.door', false));
      },
    },
    ...cats.map((c, i): Interactable => ({
      id: 'cat' + i, label: 'it.cat', at: c.at.clone().add(v3(0.2, 0.3, 0)), radius: i === 1 ? 2.2 : 1.6,
      enabled: () => !ctx.flag(`room.cat${i}`), use: () => findCat(i),
    })),
    {
      id: 'books', label: 'it.books', at: v3(-1.85, 0.95, 2.45), radius: 1.5,
      enabled: () => !shelfOpen(),
      use: () => {
        net.event('room.pull');
        // nobody else pulling right now: hint that it takes two
        setTimeout(() => { if (!shelfOpen() && pullers() < 2) ctx.hud.toast(t('rm.pullAlone'), false, 3500); }, 250);
      },
    },
    {
      id: 'closet', label: 'it.closet', at: v3(0.2, 1.3, 2.5), radius: 1.6,
      use: () => {
        ctx.sfx('whoosh');
        ctx.openWardrobe();
      },
    },
    {
      id: 'window', label: () => (windowBroken() ? t('it.flyOut') : t('it.window')), at: v3(1.4, 2.3, -2.95), radius: 1.5, noAim: true,
      use: () => {
        if (windowBroken()) ctx.goTo('flight');
        else if (ctx.items.has('stone')) breakWindow();
        else { ctx.sfx('thud'); ctx.hud.toast(t('q.windowHint')); }
      },
    },
    {
      id: 'cellar', label: () => t('it.cellar') + (ctx.items.has('key') ? '' : ' 🔒'), at: v3(-1.6, 0.05, 1.6), radius: 1.2,
      use: () => (ctx.items.has('key') ? ctx.goTo('city') : (ctx.sfx('bad'), ctx.hud.toast(t('q.needKey')))),
    },
    {
      id: 'attic', label: () => t('it.attic') + (ctx.items.has('ring') ? '' : ' 🔒'), at: v3(0.8, 3.5, 0.2), radius: 1.5,
      use: () => (ctx.items.has('ring') ? ctx.goTo('attic') : (ctx.sfx('bad'), ctx.hud.toast(t('q.needRing')))),
    },
    {
      id: 'tear', label: 'it.tear', at: TEAR.clone(), radius: 1.4, noAim: true,
      use: () => { ctx.sfx('whoosh'); ctx.hud.toast(t('q.tear'), false, 1600); ctx.goTo('backrooms'); },
    },
    {
      id: 'crack', label: 'it.crack', at: CRACK.clone(), radius: 1.5,
      use: () => {
        if (!ctx.items.has('hammer')) { ctx.sfx('thud'); ctx.hud.toast(t('q.needHammer')); return; }
        ctx.sfx('boom');
        ctx.goTo('pool');
      },
    },
  ];
  // floor crack in the open floor between the rug and the server rack, faintly glowing from below
  const crackLines = (glow: boolean) => canvasTex(512, 512, (c) => {
    const r = rng(7);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const br = (x: number, y: number, a: number, len: number, w: number) => {
      if (len < 10 || w < 0.8) return;
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      if (glow) { c.strokeStyle = '#fff'; c.lineWidth = Math.max(1, w * 0.35); }
      else { c.strokeStyle = 'rgba(12,6,4,.92)'; c.lineWidth = w; }
      c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
      br(x2, y2, a + (r() - 0.5) * 0.9, len * 0.74, w * 0.74);
      if (r() < 0.5) br(x2, y2, a + (r() < 0.5 ? 0.8 : -0.8), len * 0.5, w * 0.55);
    };
    if (!glow) { c.fillStyle = 'rgba(12,6,4,.85)'; c.beginPath(); c.ellipse(256, 256, 22, 15, 0.4, 0, Math.PI * 2); c.fill(); }
    for (let i = 0; i < 7; i++) br(256, 256, (i / 7) * Math.PI * 2 + r() * 0.4, 70, 11);
  });
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshStandardMaterial({
    map: crackLines(false), emissiveMap: crackLines(true), emissive: 0x9a5cff, emissiveIntensity: 1.6,
    transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  crack.rotation.x = -Math.PI / 2;
  crack.position.set(CRACK.x, 0.01, CRACK.z);
  R.root.add(crack);

  // torn wallpaper: a ragged hole in the purple paper, flickering yellow wallpaper behind it
  const tearTex = canvasTex(256, 320, (c, w, h) => {
    const r = rng(31);
    const pts: [number, number][] = [];
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, k = 0.62 + r() * 0.38; pts.push([w / 2 + Math.cos(a) * w * 0.44 * k, h / 2 + Math.sin(a) * h * 0.45 * k]); }
    const path = () => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
    // curled paper edge
    c.save(); c.translate(w / 2, h / 2); c.scale(1.12, 1.08); c.translate(-w / 2, -h / 2); path(); c.fillStyle = '#e9dcf2'; c.fill(); c.restore();
    path(); c.save(); c.clip();
    c.fillStyle = '#c9b45a'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(120,100,30,.45)'; c.lineWidth = 3;
    for (let y = -20; y < h + 20; y += 22) { c.beginPath(); for (let x = 0; x <= w; x += 16) c.lineTo(x, y + ((x / 16) % 2 ? 8 : 0)); c.stroke(); }
    const g = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.6); g.addColorStop(0, 'rgba(255,240,170,.25)'); g.addColorStop(1, 'rgba(40,30,5,.6)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.restore();
  });
  const tearM = new THREE.MeshStandardMaterial({ map: tearTex, transparent: true, roughness: 0.9, emissive: 0xfff0a0, emissiveMap: tearTex, emissiveIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -2 });
  const tear = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.78), tearM);
  tear.position.set(3.985, TEAR.y, TEAR.z);
  tear.rotation.y = -Math.PI / 2;
  R.root.add(tear);

  // ---- per-frame ----
  let bedVy = 0;
  const update = (dt: number, time: number) => {
    rack.update(dt);
    R.decor.update(dt, time);
    vista.update(time);
    kids.update(time, ctx.player.pos, ctx.engine.camera.position);
    cats.forEach((c, i) => c.o.visible && animateCat(c.o, time, i * 2));
    R.updateShards(dt);
    tearM.emissiveIntensity = Math.sin(time * 31) + Math.sin(time * 13.7) > 1.3 ? 0.05 : 0.25 + 0.05 * Math.sin(time * 3);
    if ((meow.t -= dt) <= 0) {
      meow.t = 9 + Math.random() * 8;
      if (catsFound() < 2) ctx.sfx('meow');
    }
    // EQ + subwoofer pulse
    const beat = rhBeat >= 0 ? rhBeat : Math.max(0, Math.sin(time * 7.5)) ** 4;
    R.pads.forEach((pd) => { const m = pd.material as THREE.MeshStandardMaterial; m.emissiveIntensity = Math.max(0.15, m.emissiveIntensity - dt * 6); });
    notes.update(dt);
    ruin?.userData.tick(dt, time);
    tape.update(time);
    R.eq.forEach((b, i) => (b.scale.y = 0.25 + Math.abs(Math.sin(time * (2 + i * 0.37) + i)) * 0.9 + beat * 0.3));
    R.cone.scale.set(1 + beat * 0.14, 1 + beat * 0.6, 1 + beat * 0.14);
    R.portalTex.offset.y = time * 0.25;
    R.portalTex.offset.x = Math.sin(time * 0.7) * 0.1;
    // door swing
    const target = R.doorCol.off ? Math.PI * 0.5 : 0;
    doorA += (target - doorA) * Math.min(1, dt * 5);
    R.doorPivot.rotation.y = doorA;
    // bouncy bed: landing on it launches you
    const p = ctx.player;
    // closet doors swing open while someone stands in front of them
    const nearCloset = (x: number, z: number) => Math.hypot(x - 0.2, z - 2.0) < 1.7;
    const closetWant = nearCloset(p.pos.x, p.pos.z) || net.others('room').some((o) => nearCloset(o.root.position.x, o.root.position.z));
    closetA += ((closetWant ? 1.75 : 0) - closetA) * Math.min(1, dt * 4);
    for (const d of R.closetDoors) d.piv.rotation.y = -d.sd * closetA;
    // secret bookcase
    clock += dt;
    shelfX += ((shelfOpen() ? -1.25 : 0) - shelfX) * Math.min(1, dt * 1.6);
    shelfJig = Math.max(0, shelfJig - dt * 3);
    const bc = R.bookcase;
    bc.g.position.set(shelfX, 0, -Math.sin(shelfJig * 12) * 0.03 * shelfJig);
    bc.col.x0 = bc.x0 - 0.95 + shelfX; bc.col.x1 = bc.x0 + 0.95 + shelfX;
    R.pass.light.intensity = shelfOpen() ? 1.6 * Math.min(1, -shelfX / 1.25) : 0;
    if (!entering && shelfX < -1.0 && Math.abs(p.pos.x - R.pass.x) < 0.5 && p.pos.z > 2.3) { entering = true; ctx.sfx('whoosh'); ctx.goTo('drawn'); }
    // classic secret: keep pushing into a room corner and you slip through the textures
    const mvIn = ctx.input.move;
    if ((mvIn.x || mvIn.y) && Math.abs(p.pos.x) > 3.3 && p.pos.x < 3.95 && Math.abs(p.pos.z) > 2.3) {
      if ((brPush += dt) > 2.5) { brPush = -99; ctx.sfx('whoosh'); ctx.goTo('backrooms'); }
    } else brPush = Math.max(0, brPush - dt * 2);
    const B = R.bedBox;
    const onBed = p.pos.x > B.x0 && p.pos.x < B.x1 && p.pos.z > B.z0 && p.pos.z < B.z1;
    if (onBed && !p.onGround && p.vy < -2 && p.pos.y < 0.65) {
      p.vy = Math.min(9, -p.vy * 0.9 + 1.2);
      bedVy = 0.12;
      net.event('room.bounce');
    }
    bedVy *= 0.85;
    R.mattress.scale.y = 1 - bedVy;
    R.blanket.position.y = 0.54 - bedVy * 0.2;
    // walking through the open door → portal
    if (R.doorCol.off && barrier.off && p.pos.x > 4.0) {
      p.pos.x = 3.6;
      ctx.goTo('nether');
    }
  };

  const world: World = {
    id: 'room',
    root: R.root,
    collision: R.col,
    spawn: { x: 0.4, z: 1.6, yaw: 0 },
    env: { background: 0x1d1830, envIntensity: 0.25 },
    interactables: I,
    dev: {
      'Большая змейка ▶': () => void import('@/minigames/bigsnake').then((m) => ctx.startMinigame(m.bigSnake(ctx, R.screen))),
      'Змеиный край ▶': () => void import('@/minigames/snakeland').then((m) => ctx.startMinigame(m.snakeLand(ctx))),
      'Полка в одиночку': () => { soloShelf = true; ctx.hud.toast('Полка: хватит одного игрока'); },
    },
    ceiling: 1.75,
    update,
    onCredit(f) {
      const m = /^room\.cat(\d)$/.exec(f);
      if (m && cats[+m[1]]) cats[+m[1]].o.visible = false;
      if (f === 'room.window') ctx.items.take('stone');
    },
    ambient(dt: number, time: number) {
      R.decor.update(dt, time);
      vista.update(time);
    },
    dispose() {
      offRh();
      vista.dispose();
      kids.dispose();
      offs.forEach((f) => f());
      rack.dispose();
    },
  };
  return world;
};
export default factory;

/** Glowing ♪ sprites that fly out of the speaker during the rhythm game (classic effect). */
function noteSprites(parent: THREE.Object3D) {
  const tex = ['♪', '♫', '♬', '♩'].map((ch) => canvasTex(64, 64, (x) => {
    x.font = 'bold 52px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 10; x.fillText(ch, 32, 34);
  }));
  const live: { s: THREE.Sprite; v: THREE.Vector3; t: number; l: number; sz: number; w: number }[] = [];
  return {
    fly(l: number, small: boolean) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[(Math.random() * 4) | 0], color: LANE_COLORS[l], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      if (small) s.position.set((Math.random() < 0.5 ? -0.9 : 1.2) + Math.random() * 0.3, 0.75, -2.4);
      else if (Math.random() < 0.5) s.position.set(-1 + l * 0.7, 0.2, -1.2);
      else s.position.set(2.2, 0.9, -2.0);
      const sz = small ? 0.16 : 0.28;
      s.scale.setScalar(sz);
      parent.add(s);
      live.push({ s, v: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.9 + Math.random() * 0.6, 0.4 + Math.random() * 0.5), t: 0, l: small ? 1.3 : 1.8, sz, w: Math.random() * 6 });
      if (live.length > 60) { const o = live.shift()!; parent.remove(o.s); o.s.material.dispose(); }
    },
    update(dt: number) {
      for (let i = live.length - 1; i >= 0; i--) {
        const f = live[i];
        f.t += dt;
        f.s.position.addScaledVector(f.v, dt);
        f.s.position.x += Math.sin(f.t * 4 + f.w) * dt * 0.3;
        f.s.material.opacity = Math.max(0, 1 - f.t / f.l);
        f.s.scale.setScalar(f.sz * (1 + f.t * 0.4));
        if (f.t >= f.l) { parent.remove(f.s); f.s.material.dispose(); live.splice(i, 1); }
      }
    },
  };
}
