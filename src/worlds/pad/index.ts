/**
 * Padded cell + true ending (classic round 8). The third time the dog wakes you end up here:
 * quilted walls, a flickering caged lamp, a heartbeat. Dance → the floor tiles drop away →
 * a long fall through the void past the story's things (orange, ring, cassette, card, cat…) →
 * white → you wake up in the room at dawn, cats asleep beside you, the window never broken.
 * Whoever dances first drops everybody in the cell (like the epilogue).
 */
import * as THREE from 'three';
import { box, canvasTex, mat, rng } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import { Cycle } from '@/game/cycle';
import { animateCat, makeCat } from '@/game/props/cat';
import type { World, WorldFactory } from '@/game/types';
import { buildRoom } from '../room/layout';

const quiltTex = () => canvasTex(256, 256, (x) => {
  const r = rng(8);
  x.fillStyle = '#e6e0d3'; x.fillRect(0, 0, 256, 256);
  for (let i = -1; i < 5; i++) for (let j = -1; j < 5; j++) {
    const cx = i * 64 + (j % 2 ? 32 : 0), cy = j * 64;
    const g = x.createRadialGradient(cx + 32, cy + 32, 4, cx + 32, cy + 32, 40);
    g.addColorStop(0, 'rgba(255,255,250,.55)'); g.addColorStop(1, 'rgba(120,110,95,.35)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(cx + 32, cy - 2); x.lineTo(cx + 66, cy + 32); x.lineTo(cx + 32, cy + 66); x.lineTo(cx - 2, cy + 32); x.closePath(); x.fill();
  }
  x.strokeStyle = 'rgba(90,80,70,.35)'; x.lineWidth = 2;
  for (let k = -4; k < 9; k++) {
    x.beginPath(); x.moveTo(k * 64, 0); x.lineTo(k * 64 + 256, 256); x.stroke();
    x.beginPath(); x.moveTo(k * 64, 256); x.lineTo(k * 64 + 256, 0); x.stroke();
  }
  x.fillStyle = '#8a8070';
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { x.beginPath(); x.arc(i * 64, j * 64, 3.5, 0, 7); x.fill(); }
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(120,100,70,${r() * 0.06})`; x.fillRect(r() * 256, r() * 256, 2 + r() * 10, 1 + r() * 3); }
});

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const cell = new THREE.Group();
  root.add(cell);
  const qt = quiltTex();
  qt.wrapS = qt.wrapT = THREE.RepeatWrapping;
  const mats: { m: THREE.MeshStandardMaterial; c: THREE.Color }[] = [];
  const qm = (rx: number, ry: number, c: number) => {
    const tx = qt.clone();
    tx.needsUpdate = true;
    tx.repeat.set(rx, ry);
    const m = new THREE.MeshStandardMaterial({ map: tx, color: c, roughness: 1 });
    mats.push({ m, c: new THREE.Color(c) });
    return m;
  };
  for (const [x, z, ry] of [[0, -3, 0], [0, 3, Math.PI], [-3, 0, Math.PI / 2], [3, 0, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.2), qm(4, 2.2, 0xb3ab9c));
    m.position.set(x, 1.6, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    cell.add(m);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), qm(4, 4, 0x7c766c));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 3.2;
  cell.add(ceil);
  const tileM = qm(0.7, 0.7, 0x8a847a);
  const tiles: { m: THREE.Mesh; v: number; d: number }[] = [];
  for (let ix = 0; ix < 6; ix++) for (let iz = 0; iz < 6; iz++) {
    const x = -2.5 + ix, z = -2.5 + iz;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.16, 0.99), tileM);
    m.position.set(x, -0.08, z);
    m.receiveShadow = true;
    cell.add(m);
    tiles.push({ m, v: 0, d: Math.hypot(x, z) * 0.16 + Math.random() * 0.18 });
  }
  // door with a barred window and a food slot
  const steel = mat(0x8a8a90, { metalness: 0.8, roughness: 0.35 });
  box(1.05, 2.15, 0.08, mat(0x9e978a, { roughness: 0.7 }), { parent: cell, x: 0, y: 1.075, z: -2.97 });
  box(0.34, 0.22, 0.01, new THREE.MeshBasicMaterial({ color: 0x10141c }), { parent: cell, x: 0, y: 1.62, z: -2.925, shadow: false });
  for (let i = 0; i < 4; i++) box(0.015, 0.22, 0.015, steel, { parent: cell, x: -0.12 + i * 0.08, y: 1.62, z: -2.915 });
  box(0.4, 0.06, 0.03, steel, { parent: cell, x: 0, y: 0.9, z: -2.92 });
  // caged lamp
  const bulbM = new THREE.MeshBasicMaterial({ color: 0xfff4d8 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), bulbM);
  bulb.position.set(0, 3.02, 0);
  cell.add(bulb);
  for (let i = 0; i < 6; i++) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.008, 4, 16, Math.PI), steel);
    w.position.set(0, 3.02, 0);
    w.rotation.y = (i * Math.PI) / 6;
    cell.add(w);
  }
  const lamp = new THREE.PointLight(0xffeccc, 13, 10, 1.6);
  lamp.position.set(0, 2.75, 0);
  lamp.castShadow = true;
  cell.add(lamp);
  cell.add(new THREE.AmbientLight(0xa8a0b8, 0.35));

  // ---- the void and the story's leftovers ----
  const voidG = new THREE.Group();
  voidG.visible = false;
  root.add(voidG);
  const frags: { o: THREE.Object3D; s: THREE.Vector3 }[] = [];
  const bm = (c: number) => new THREE.MeshBasicMaterial({ color: c });
  const cardT = canvasTex(64, 90, (x) => {
    x.fillStyle = '#fffdf5'; x.fillRect(0, 0, 64, 90);
    x.strokeStyle = '#c0303a'; x.lineWidth = 3; x.strokeRect(4, 4, 56, 82);
    x.fillStyle = '#c0303a'; x.font = 'bold 40px serif'; x.textAlign = 'center'; x.fillText('A', 32, 58);
  });
  const mk: (() => THREE.Object3D)[] = [
    () => new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), bm(0xff8a1a)),
    () => new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.12, 8, 32), bm(0x66e0ff)),
    () => new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.5, 16), bm(0xb04040)),
    () => new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.78), new THREE.MeshBasicMaterial({ map: cardT, side: THREE.DoubleSide })),
    () => {
      const g = new THREE.Group(), w = bm(0xf2efe2);
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8), w);
      s.rotation.z = Math.PI / 2;
      g.add(s);
      for (const [x, y] of [[-0.42, 0.08], [-0.42, -0.08], [0.42, 0.08], [0.42, -0.08]]) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), w); k.position.set(x, y, 0); g.add(k); }
      return g;
    },
    () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.4, 0.09), bm(0xe0b030))); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.1), bm(0x2a2030))); return g; },
    () => {
      const g = new THREE.Group(), c = bm(0xc9854a);
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.25), c));
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.22), c);
      h.position.set(-0.32, 0.16, 0);
      g.add(h);
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 4), c); e.position.set(-0.32, 0.31, s * 0.07); g.add(e); }
      return g;
    },
    () => {
      const g = new THREE.Group(), c = bm(0xf2c94a);
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 6, 16), c));
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), c); s.position.x = 0.38; g.add(s);
      const tt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.06), c); tt.position.set(0.55, -0.08, 0); g.add(tt);
      return g;
    },
    () => new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), bm(0xf0e8ee)),
    () => new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 6, 20), bm(0x9a6aff)),
  ];
  for (let i = 0; i < 46; i++) {
    const o = mk[i % mk.length]();
    const a = i * 2.39, r = 2.2 + Math.random() * 3.2;
    o.position.set(Math.cos(a) * r, -8 - i * 3.6, Math.sin(a) * r);
    o.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    voidG.add(o);
    frags.push({ o, s: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2.2) });
  }
  {
    const n = 1400, pos = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.283, r = 5 + Math.random() * 9; pos[k * 3] = Math.cos(a) * r; pos[k * 3 + 1] = -Math.random() * 200; pos[k * 3 + 2] = Math.sin(a) * r; }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    voidG.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xcfc4ff, size: 0.09, transparent: true, opacity: 0.8 })));
  }

  // ---- the room at dawn ----
  const R = buildRoom();
  const dawn = R.root;
  dawn.visible = false;
  root.add(dawn);
  R.portal.visible = false;
  R.portalLight.intensity = 0;
  R.lampLight.intensity = 0;
  R.rgbLight.intensity = 0;
  R.fill.intensity *= 0.5;
  const dawnL = new THREE.PointLight(0xffa860, 0, 9, 1.4);
  dawnL.position.set(1.4, 2.2, -2.3);
  dawn.add(dawnL);
  const wakeP = new THREE.Vector3(1.3, 0.32, 0.7);
  const cats = [makeCat(0x8a8d96, 0x6a6d76, 0xe8d060), makeCat(0xe0883a, 0xf2b777, 0x4aa03a)];
  cats.forEach((c, i) => { c.position.set(wakeP.x + (i ? 0.75 : -0.7), 0, wakeP.z + (i ? 0.35 : 0.5)); c.rotation.y = i ? 2.4 : -0.8; dawn.add(c); });

  // ---- final card ----
  const card = document.createElement('div');
  card.style.cssText = 'position:fixed;inset:0;z-index:95;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:0 24px 9vh;background:linear-gradient(180deg,rgba(10,8,20,0) 35%,rgba(10,8,20,.86) 78%);color:#fff4ea;text-align:center;opacity:0;pointer-events:none;transition:opacity 1.2s';
  const h1 = document.createElement('h1');
  h1.textContent = t('true.title');
  h1.style.cssText = 'margin:0 0 4px;font-size:clamp(30px,5vw,54px);letter-spacing:.08em;font-weight:800;color:#ffd9a8;text-shadow:0 0 28px rgba(255,170,90,.55)';
  const h2 = document.createElement('h2');
  h2.textContent = t('true.sub');
  h2.style.cssText = 'margin:0 0 18px;font-size:15px;letter-spacing:.45em;font-weight:600;color:#ffb8c8';
  card.append(h1, h2);
  const lines = (['true.l1', 'true.l2', 'true.l3'] as const).map((k) => {
    const p = document.createElement('p');
    p.textContent = t(k);
    p.style.cssText = 'margin:4px 0;font-size:17px;opacity:0;transition:opacity 1.4s';
    card.append(p);
    return p;
  });
  const btn = document.createElement('button');
  btn.textContent = t('true.menu');
  btn.style.cssText = 'margin-top:22px;padding:12px 30px;border-radius:14px;border:1px solid rgba(255,220,180,.5);background:rgba(40,26,30,.8);color:#ffe9d0;font:700 16px inherit;cursor:pointer;opacity:0;transition:opacity 1s';
  btn.addEventListener('click', () => {
    Cycle.reset(ctx);
    Save.set('world', 'room');
    location.reload();
  });
  card.append(btn);
  document.body.append(card);
  const white = document.createElement('div');
  white.style.cssText = 'position:fixed;inset:0;z-index:94;background:#fff;opacity:0;pointer-events:none;transition:opacity 1s';
  document.body.append(white);

  // ---- sequence ----
  const cam = ctx.engine.camera;
  const sc = ctx.engine.scene;
  let phase: 'cell' | 'dance' | 'collapse' | 'void' | 'wake' = 'cell';
  let T = 0, beatT = 0.5;
  const startDance = () => {
    if (phase !== 'cell') return;
    phase = 'dance';
    T = 0;
    ctx.player.frozen = true;
    ctx.player.avatar.emote('dance');
    ctx.player.avatar.root.visible = true;
    ctx.hud.prompt(null);
  };
  const collapse = () => {
    if (phase === 'collapse' || phase === 'void' || phase === 'wake') return;
    phase = 'collapse';
    T = 0;
    ctx.player.frozen = true;
    ctx.player.avatar.root.visible = false;
    ctx.sfx('boom');
  };
  const off = ctx.net.onEvent('pad.fall', collapse);
  const toVoid = () => {
    phase = 'void';
    T = 0;
    cell.visible = false;
    voidG.visible = true;
    sc.background = new THREE.Color(0x05030a);
    sc.fog = new THREE.Fog(0x05030a, 4, 46);
    ctx.sfx('whoosh');
  };
  const toWake = () => {
    phase = 'wake';
    T = 0;
    voidG.visible = false;
    dawn.visible = true;
    sc.background = new THREE.Color(0x1d1830);
    sc.fog = null;
    ctx.engine.grade.set('room');
    dawnL.intensity = 6;
    ctx.flag('ach.truend', true);
    ctx.sfx('meow');
    setTimeout(() => (white.style.opacity = '0'), 350);
  };
  const showCard = () => {
    card.style.opacity = '1';
    card.style.pointerEvents = 'auto';
    ctx.input.unlock();
    lines.forEach((p, i) => setTimeout(() => (p.style.opacity = '1'), 600 + i * 1500));
    setTimeout(() => (btn.style.opacity = '1'), 600 + lines.length * 1500);
  };

  const col = new Collision();
  col.bounds = { x0: -2.65, z0: -2.65, x1: 2.65, z1: 2.65 };

  const world: World = {
    id: 'pad',
    root,
    collision: col,
    spawn: { x: 0, z: 0.8, yaw: 0 },
    env: { background: 0x0d0a12, envIntensity: 0.15, grade: 'epilogue' },
    interactables: [{ id: 'dance', label: 'it.padDance', at: new THREE.Vector3(0, 1, 0), radius: 9, noAim: true, enabled: () => phase === 'cell', use: startDance }],
    ceiling: 1.5,
    get customControl() { return phase !== 'cell'; },
    onEmote(e) { if (e === 'dance') startDance(); },
    update(dt, time) {
      T += dt;
      if (phase === 'cell' || phase === 'dance') {
        // flickering lamp + heartbeat
        const fk = (Math.random() < 0.025 ? 0.55 : 1) * (1 + Math.sin(time * 31) * 0.015);
        mats.forEach(({ m, c }) => m.color.copy(c).multiplyScalar(fk));
        lamp.intensity = 13 * fk;
        bulbM.color.setScalar(fk);
        if ((beatT -= dt) <= 0) { beatT = 1.35; ctx.sfx('thud'); setTimeout(() => ctx.sfx('kick'), 200); }
      }
      if (phase === 'dance') {
        const p = ctx.player.pos, a = T * 0.55;
        cam.position.set(p.x + Math.sin(a) * 2.3, 1.95, p.z + Math.cos(a) * 2.3);
        cam.lookAt(p.x, 1.05, p.z);
        ctx.player.avatar.update(dt);
        if (T > 3.2) ctx.net.event('pad.fall');
      } else if (phase === 'collapse') {
        for (const tl of tiles) if (T > tl.d) { tl.v += 14 * dt; tl.m.position.y -= tl.v * dt; tl.m.rotation.x += dt * 1.3; tl.m.rotation.z += dt * 0.7; }
        const f = Math.max(0, T - 0.7), p = ctx.player.pos;
        cam.position.set(p.x, 1.6 - f * f * 5, p.z);
        cam.rotation.set(-Math.min(1.1, f * 0.9), 0, Math.sin(T * 3) * 0.04 * (1 - Math.min(1, f)), 'YXZ');
        if (T > 1.6) toVoid();
      } else if (phase === 'void') {
        const y = -Math.max(0, T - 0.2) * (6 + Math.min(10, T * 2.2)), a = T * 0.45;
        cam.position.set(Math.sin(a) * 0.4, 1.6 + y, Math.cos(a) * 0.4);
        cam.lookAt(Math.sin(a * 1.7) * 3, 1.6 + y - 10, Math.cos(a * 1.7) * 3);
        for (const f of frags) { f.o.rotation.x += f.s.x * dt; f.o.rotation.y += f.s.y * dt; f.o.rotation.z += f.s.z * dt; }
        if (T > 7.4) white.style.opacity = '1';
        if (T > 8.6) toWake();
      } else if (phase === 'wake') {
        // eyes open on the floor, then you sit up
        const k = Math.min(1, Math.max(0, (T - 0.8) / 4.2)), e = k * k * (3 - 2 * k);
        cam.position.set(wakeP.x, wakeP.y + e * 0.75, wakeP.z + e * 0.05);
        cam.rotation.set(1.35 * (1 - e) - 0.08 * e, 0, 0, 'YXZ');
        cats.forEach((c, i) => animateCat(c, time * 0.3, i * 2));
        dawnL.intensity = 6 + Math.sin(time * 0.7) * 0.8;
        if (T > 5.4 && card.style.opacity !== '1') showCard();
      }
    },
    dispose() {
      off();
      card.remove();
      white.remove();
      ctx.player.frozen = false;
    },
  };
  setTimeout(() => ctx.hud.toast(t('pad.hint'), false, 5000), 900);
  return world;
};
export default factory;
