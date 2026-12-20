/**
 * «Котоворота» (cat gates) — arcade runner inside the rift under the pool.
 * A cat squad runs forward and shoots automatically; steer with A/D (or stick) through
 * + / × gates, shoot side blocks for upgrades, survive dog packs and beat the Alpha Dog.
 * Solo mode per player (others in the same world just see their own run).
 * Units: x in metres across a 6 m lane (±LANE), z = metres ahead of the squad.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, glow, mat } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { t } from '@/i18n';
import type { Action } from '@/engine/Input';
import type { World, WorldFactory } from '@/game/types';

const LANE = 3, ZS = 46, V = 6.2, LEN = 90, MAXV = 84, MAXD = 340, MAXB = 320, MAXP = 500;
const CATC = [0xff9a3a, 0xf0f0f0, 0x6a6a78, 0xffbb66, 0x2a2a30, 0xd88a3a];
const DOGC = [0xb07a4a, 0x8a6a5a, 0x7a4a32];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type Op = '+' | '-' | 'x';
interface Gate { z: number; x0: number; x1: number; op: Op; val: number; base: number; hits: number; done: boolean; mesh: THREE.Mesh; tex: THREE.CanvasTexture; shown: string }
interface Reward { k: string; n: string; i: string; c: string }
interface Block { z: number; hp: number; max: number; rew: Reward; big: boolean; dead: boolean; mesh: THREE.Mesh; tex: THREE.CanvasTexture; shown: number }
interface Row { side: number; blocks: Block[] }
interface Dog { x: number; z: number; hp: number; kind: number; sp: number; ph: number; fl: number }
interface Bullet { x: number; z: number; dx: number; p: number }
interface Part { x: number; y: number; z: number; vx: number; vy: number; vz: number; l: number; l0: number; c: THREE.Color; s: number }

const REW_SMALL: Reward[] = [
  { k: 'rate', n: 'cr.rate', i: '⚡', c: '#5be3a8' },
  { k: 'dmg', n: 'cr.dmg', i: '💥', c: '#ff7a5a' },
  { k: 'cats3', n: 'cr.cats3', i: '🐱', c: '#ffd24a' },
];
const REW_BIG: Reward[] = [
  { k: 'multi', n: 'cr.multi', i: '🔱', c: '#7aa8ff' },
  { k: 'pierce', n: 'cr.pierce', i: '➶', c: '#c07aff' },
  { k: 'cats20', n: 'cr.cats20', i: '🐾', c: '#ffd24a' },
  { k: 'dmg2', n: 'cr.dmg2', i: '🔥', c: '#ff5a3a' },
];

function catGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.2, 12, 9);
  body.scale(1, 0.9, 1.15);
  body.translate(0, 0.2, 0);
  const head = new THREE.SphereGeometry(0.14, 10, 8);
  head.translate(0, 0.36, 0.17);
  const ears = [-1, 1].map((s) => { const e = new THREE.ConeGeometry(0.05, 0.11, 4); e.translate(s * 0.08, 0.5, 0.17); return e; });
  const tail = new THREE.CylinderGeometry(0.025, 0.03, 0.3, 5);
  tail.rotateX(-0.9);
  tail.translate(0, 0.34, -0.28);
  return mergeGeometries([body, head, ...ears, tail].map((g) => g.toNonIndexed())).scale(1.4, 1.4, 1.4);
}
function dogGeo(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.22, 12, 9);
  body.scale(1, 0.85, 1.3);
  body.translate(0, 0.22, 0);
  const head = new THREE.SphereGeometry(0.16, 10, 8);
  head.translate(0, 0.36, -0.24);
  const snout = new THREE.SphereGeometry(0.08, 8, 6);
  snout.scale(1, 0.8, 1.2);
  snout.translate(0, 0.31, -0.38);
  const ears = [-1, 1].map((s) => { const e = new THREE.SphereGeometry(0.06, 6, 5); e.scale(0.7, 1.4, 0.5); e.translate(s * 0.14, 0.42, -0.2); return e; });
  return mergeGeometries([body, head, snout, ...ears].map((g) => g.toNonIndexed())).scale(1.5, 1.5, 1.5);
}
function eyeGeo(): THREE.BufferGeometry {
  return mergeGeometries([-1, 1].map((s) => { const e = new THREE.SphereGeometry(0.03, 6, 5); e.translate(s * 0.06, 0.4, -0.38); return e; })).scale(1.5, 1.5, 1.5);
}

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const cam = ctx.engine.camera;

  // ---- environment: a road through the violet rift ----
  const roadT = canvasTex(256, 512, (c, w, h) => {
    c.fillStyle = '#1a1030'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#24163f';
    for (let y = 0; y < h; y += 64) c.fillRect(0, y, w, 32);
    c.fillStyle = '#ffd24a'; c.fillRect(124, 0, 8, h / 2);
    c.fillStyle = '#c07aff'; c.fillRect(0, 0, 10, h); c.fillRect(w - 10, 0, 10, h);
  });
  roadT.wrapS = roadT.wrapT = THREE.RepeatWrapping;
  roadT.repeat.set(1, 12);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(LANE * 2 + 3, 120), mat(0xffffff, { map: roadT, roughness: 0.5, metalness: 0.2 }, false));
  road.rotation.x = -Math.PI / 2;
  road.position.z = 50;
  road.receiveShadow = true;
  root.add(road);
  // the abyss on both sides + crystal pillars scrolling past
  const pillars: THREE.Mesh[] = [];
  const crystal = glow(0xa070ff, 2.2), crystal2 = glow(0x5be3ff, 2);
  for (let i = 0; i < 24; i++) {
    const s = i % 2 ? 1 : -1;
    const h = rnd(1.5, 5);
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), i % 3 ? crystal : crystal2);
    m.scale.set(0.5, h, 0.5);
    m.position.set(s * rnd(6.5, 12), h * 0.5 - 1, i * 5);
    root.add(m);
    pillars.push(m);
  }
  const sideL = new THREE.PointLight(0xa070ff, 30, 30, 1.4);
  sideL.position.set(-7, 3, 12);
  const sideR = new THREE.PointLight(0x5be3ff, 30, 30, 1.4);
  sideR.position.set(7, 3, 20);
  const key = new THREE.DirectionalLight(0xfff0ff, 1.6);
  key.position.set(3, 10, -6);
  key.target.position.set(0, 0, 8);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 14, bottom: -6 });
  root.add(sideL, sideR, key, key.target, new THREE.HemisphereLight(0x9a8acc, 0x1a1030, 0.7));

  // ---- instanced crowds ----
  const cats = new THREE.InstancedMesh(catGeo(), mat(0xffffff, { roughness: 0.7 }, false), MAXV);
  const dogs = new THREE.InstancedMesh(dogGeo(), mat(0xffffff, { roughness: 0.8 }, false), MAXD);
  const dogEyes = new THREE.InstancedMesh(eyeGeo(), glow(0xff2020, 3), MAXD);
  const bullets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 4), glow(0xffe08a, 4), MAXB);
  const parts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshBasicMaterial({ toneMapped: false }), MAXP);
  for (const m of [cats, dogs]) { m.castShadow = true; m.frustumCulled = false; }
  for (const m of [dogEyes, bullets, parts]) m.frustumCulled = false;
  const col = new THREE.Color();
  for (let i = 0; i < MAXV; i++) cats.setColorAt(i, col.setHex(CATC[i % CATC.length]));
  for (let i = 0; i < MAXP; i++) parts.setColorAt(i, col.setHex(0xffffff));
  for (let i = 0; i < MAXD; i++) dogs.setColorAt(i, col.setHex(DOGC[0]));
  root.add(cats, dogs, dogEyes, bullets, parts);
  const OFF = Array.from({ length: MAXV }, (_, i) => {
    const r0 = 0.033 * Math.sqrt(i + 0.5), a = i * 2.39996;
    return { x: r0 * Math.cos(a) * LANE * 1.5, z: r0 * Math.sin(a) * 3.6, ph: Math.random() * 6 };
  });

  // boss
  const boss = new THREE.Group();
  const bossBody = new THREE.Mesh(dogGeo(), mat(0x5a3020, { roughness: 0.7 }));
  bossBody.castShadow = true;
  boss.add(bossBody, new THREE.Mesh(eyeGeo(), glow(0xff2020, 5)));
  boss.scale.setScalar(4);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 6, 20), mat(0xc0303a));
  collar.position.set(0, 0.32, -0.16);
  collar.rotation.x = 1.2;
  boss.add(collar);
  boss.visible = false;
  root.add(boss);
  const boneM = mat(0xf4efe0, { roughness: 0.5 });
  const boneGeo = mergeGeometries([new THREE.CylinderGeometry(0.04, 0.04, 0.4, 6).rotateZ(Math.PI / 2), ...[-1, 1].flatMap((s) => [new THREE.SphereGeometry(0.06, 6, 5).translate(s * 0.2, 0.04, 0), new THREE.SphereGeometry(0.06, 6, 5).translate(s * 0.2, -0.04, 0)])].map((g) => g.toNonIndexed()));

  // floating texts (gate results, rewards)
  const texts: { s: THREE.Sprite; t: number; l: number }[] = [];
  const popText = (txt: string, color: string, x: number, z: number, size = 1, life = 1) => {
    const tex = canvasTex(256, 96, (c) => {
      c.font = 'bold 64px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 10; c.strokeStyle = 'rgba(0,0,0,.6)'; c.strokeText(txt, 128, 48);
      c.fillStyle = color; c.fillText(txt, 128, 48);
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false }));
    s.scale.set(2.4 * size, 0.9 * size, 1);
    s.position.set(x, 1.2, z);
    s.renderOrder = 10;
    root.add(s);
    texts.push({ s, t: 0, l: life });
  };

  // ---- game state ----
  let st: 'play' | 'won' | 'win' | 'lose' = 'play';
  let T = 0, px = 0, vx = 0, n = 1, maxN = 1, kills = 0, dist = 0;
  let up = { rate: 1, dmg: 1, multi: 1, pierce: 0 };
  let acc = 0, wave = 0, waveT = 6, lull = 0, lastX = false, rowT = 5, rowSide = 1, bossDone = false, beatT = 0, beat = 0, shotT = 0, shake = 0, endT = 0;
  let B: Bullet[] = [], D: Dog[] = [], G: Gate[] = [], R: Row[] = [], P: Part[] = [];
  let bones: { m: THREE.Mesh; x: number; z: number; tx: number }[] = [];
  let bs: { x: number; z: number; hp: number; max: number; t: number; bt: number; fl: number } | null = null;

  const squadR = () => (0.033 * Math.sqrt(Math.min(n, MAXV)) * 1.5 + 0.05) * LANE;
  const burst = (x: number, z: number, y: number, k: number, colors: string[], sp = 1.6, s = 1) => {
    for (let i = 0; i < k && P.length < MAXP; i++)
      P.push({ x, y, z, vx: rnd(-1, 1) * sp * 1.5, vz: rnd(-0.6, 1.2) * sp, vy: rnd(0.8, 3.5) * sp * 0.6, l: rnd(0.35, 0.8), l0: 0.8, c: new THREE.Color(colors[i % colors.length]), s });
  };
  const setN = (v: number) => {
    const old = n;
    n = Math.max(0, Math.min(999, Math.round(v)));
    maxN = Math.max(maxN, n);
    if (n > old) ctx.sfx('pop');
    if (n <= 0) end(false);
  };

  const drawGate = (g: Gate) => {
    const label = g.op === 'x' ? `×${g.val}` : `${g.val > 0 ? '+' : ''}${g.val}`;
    if (label === g.shown) return;
    g.shown = label;
    const cv = g.tex.image as HTMLCanvasElement, c = cv.getContext('2d')!;
    const good = g.op === 'x' ? '#ffd24a' : g.val >= 0 ? '#3a9aff' : '#ff3050';
    c.clearRect(0, 0, cv.width, cv.height);
    const gr = c.createLinearGradient(0, 0, 0, cv.height);
    gr.addColorStop(0, good + 'cc'); gr.addColorStop(1, good + '33');
    c.fillStyle = gr; c.fillRect(0, 0, cv.width, cv.height);
    c.strokeStyle = '#fff'; c.lineWidth = 8; c.strokeRect(4, 4, cv.width - 8, cv.height - 8);
    c.font = 'bold 110px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#fff'; c.fillText(label, cv.width / 2, cv.height / 2 + 6);
    g.tex.needsUpdate = true;
  };
  const mkGate = (x0: number, x1: number, op: Op): Gate => {
    let val: number;
    if (op === 'x') val = T > 60 && Math.random() < 0.25 ? 3 : 2;
    else if (op === '-') val = -Math.round(6 + T * 0.3 + n * 0.3 + rnd(0, 8));
    else val = Math.round(3 + T * 0.1 + rnd(0, 5));
    const tex = canvasTex(320, 180, () => {});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 1.7), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    mesh.position.set((x0 + x1) / 2, 0.85, ZS);
    mesh.rotation.y = Math.PI;
    root.add(mesh);
    const g: Gate = { z: ZS, x0, x1, op, val, base: val, hits: 0, done: false, mesh, tex, shown: '' };
    drawGate(g);
    return g;
  };
  const addGates = () => {
    const r = Math.random();
    let a = '+' as Op, b = '+' as Op;
    if (wave === 0) { a = '+'; b = '+'; }
    else if (r < 0.45) { a = '+'; b = '-'; }
    else if (r < 0.68 && !lastX) { a = 'x'; b = '-'; }
    else if (r < 0.86) { a = '+'; b = '+'; }
    else { a = '-'; b = '-'; }
    lastX = [a, b].includes('x');
    if (Math.random() < 0.5) [a, b] = [b, a];
    G.push(mkGate(-LANE, -0.06, a), mkGate(0.06, LANE, b));
  };
  const drawBlock = (bl: Block) => {
    const hp = Math.max(0, Math.ceil(bl.hp));
    if (hp === bl.shown) return;
    bl.shown = hp;
    const cv = bl.tex.image as HTMLCanvasElement, c = cv.getContext('2d')!;
    c.fillStyle = bl.big ? '#3a2060' : '#2a2238'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = bl.rew.c; c.lineWidth = 8; c.strokeRect(4, 4, 120, 120);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '48px system-ui,sans-serif'; c.fillText(bl.rew.i, 64, 44);
    c.fillStyle = '#fff'; c.font = 'bold 40px system-ui,sans-serif'; c.fillText(String(hp), 64, 98);
    bl.tex.needsUpdate = true;
  };
  const addRow = () => {
    const side = rowSide;
    rowSide = -side;
    const base = 6 + T * 0.3;
    const bigs = REW_BIG.filter((r) => !(r.k === 'multi' && up.multi >= 4) && !(r.k === 'pierce' && up.pierce >= 3));
    const bg = bigs[Math.floor(Math.random() * bigs.length)];
    const row: Row = { side, blocks: [] };
    for (let i = 0; i < 7; i++) {
      const last = i === 6, hp = Math.round(base * (1 + i * 0.5) * (last ? 1.6 : 1));
      const tex = canvasTex(128, 128, () => {});
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.3, last ? 1.3 : 0.9, 1.8), [0, 1, 2, 3, 4, 5].map((f) => (f === 2 || f === 3 ? mat(0x2a2238) : new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.5 }))));
      mesh.position.set(side * (LANE + 0.63), last ? 0.65 : 0.45, ZS + i * 2.3);
      mesh.castShadow = true;
      root.add(mesh);
      const bl: Block = { z: ZS + i * 2.3, hp, max: hp, rew: last ? bg : REW_SMALL[Math.floor(Math.random() * 3)], big: last, dead: false, mesh, tex, shown: -1 };
      drawBlock(bl);
      row.blocks.push(bl);
    }
    R.push(row);
  };
  const breakBlock = (rw: Row, bl: Block) => {
    const x = rw.side * (LANE + 0.63), u = bl.rew;
    bl.dead = true;
    bl.mesh.visible = false;
    burst(x, bl.z, 0.4, bl.big ? 28 : 12, [u.c, '#ffffff', '#5a3a1a'], bl.big ? 2.6 : 1.8, bl.big ? 1.6 : 1.1);
    ctx.sfx(bl.big ? 'win' : 'repair');
    shake = Math.max(shake, bl.big ? 0.3 : 0.1);
    if (u.k === 'rate') up.rate *= 1.08;
    else if (u.k === 'dmg') up.dmg += 0.34;
    else if (u.k === 'cats3') setN(n + 3);
    else if (u.k === 'multi') up.multi = Math.min(4, up.multi + 1);
    else if (u.k === 'pierce') up.pierce = Math.min(3, up.pierce + 1);
    else if (u.k === 'cats20') setN(n + 20);
    else if (u.k === 'dmg2') up.dmg += 1;
    popText(`${u.i} ${t(u.n as never)}`, u.c, x * 0.7, bl.z, bl.big ? 1.3 : 0.8, bl.big ? 1.6 : 0.9);
  };
  const spawnPack = (k: number) => {
    const cx = rnd(-0.8, 0.8) * LANE;
    for (let i = 0; i < k; i++) {
      let kind = 0, hp = 1;
      if (T > 32 && Math.random() < 0.28) { kind = 1; hp = 2; }
      if (T > 58 && Math.random() < 0.08) { kind = 2; hp = 10 + Math.round(T * 0.08); }
      D.push({ x: THREE.MathUtils.clamp(cx + rnd(-0.35, 0.35) * LANE, -0.97 * LANE, 0.97 * LANE), z: ZS + rnd(0, 5), hp, kind, sp: rnd(1.5, 2.6) + (kind === 2 ? -0.5 : 0), ph: Math.random() * 6, fl: 0 });
    }
  };

  const clearAll = () => {
    G.forEach((g) => { root.remove(g.mesh); g.tex.dispose(); g.mesh.geometry.dispose(); });
    R.forEach((r) => r.blocks.forEach((b) => { root.remove(b.mesh); b.tex.dispose(); b.mesh.geometry.dispose(); }));
    bones.forEach((b) => root.remove(b.m));
    texts.forEach((x) => { root.remove(x.s); x.s.material.map?.dispose(); x.s.material.dispose(); });
    texts.length = 0;
  };
  const reset = () => {
    clearAll();
    st = 'play'; T = 0; px = 0; vx = 0; n = 1; maxN = 1; kills = 0; dist = 0; endT = 0;
    up = { rate: 1, dmg: 1, multi: 1, pierce: 0 };
    acc = 0; wave = 0; waveT = 6; lull = 0; lastX = false; rowT = 5; rowSide = 1; bossDone = false; beatT = 0; beat = 0; shotT = 0; shake = 0;
    B = []; D = []; G = []; R = []; P = []; bones = []; bs = null;
    boss.visible = false;
    addGates();
    G.forEach((g) => (g.z = 26));
    G[1].val = G[1].base = 1;
    drawGate(G[1]);
    ctx.hud.toast(t('cr.start'), true, 2500);
  };
  const end = (win: boolean) => {
    if (st === 'win' || st === 'lose') return;
    st = win ? 'win' : 'lose';
    endT = 0;
    if (win) {
      ctx.sfx('win');
      if (!ctx.flag('ach.catrun')) { ctx.flag('ach.catrun', true); ctx.hud.toast(t('cr.unlock'), true, 4500); }
    } else ctx.sfx('over');
  };

  // ---- one simulation step ----
  const step = (dt: number) => {
    T += dt;
    shake = Math.max(0, shake - dt * 2.5);
    const v = bs ? V * 0.35 : V;
    dist += v * dt;
    // beat
    beatT += dt;
    const bp = bs ? 0.4 : 0.47;
    if (beatT >= bp) { beatT -= bp; beat++; ctx.sfx('kick'); if (bs && beat % 2) ctx.sfx('snare'); }
    if (beatT > bp / 2 && beatT - dt <= bp / 2) ctx.sfx('hat');
    // steering
    const R0 = squadR(), lim = LANE - R0 * 0.35, mv = -ctx.input.move.x; // camera looks +z, so screen-right is -x
    if (Math.abs(mv) > 0.1) vx += (mv * 9.3 - vx) * Math.min(1, dt * 14);
    else vx *= 1 - Math.min(1, dt * 10);
    px = THREE.MathUtils.clamp(px + vx * dt, -lim, lim);
    // shooting
    const vis = Math.min(n, MAXV), rate = (3 + 3.3 * Math.log2(n + 1)) * up.rate;
    shotT -= dt;
    let shots = 0;
    while (shotT <= 0 && n > 0) {
      shotT += 1 / rate;
      shots++;
      const o = OFF[Math.floor(Math.random() * vis)];
      for (let m = 0; m < up.multi; m++) {
        const off = (m - (up.multi - 1) / 2) * 0.135;
        if (B.length < MAXB) B.push({ x: px + o.x + off, z: o.z + 0.15, dx: off * 0.25, p: up.pierce });
      }
    }
    if (shots) ctx.sfx('shot');
    // bullets
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i], oz = b.z;
      b.z += 30 * dt;
      b.x += b.dx * dt;
      let gone = b.z > ZS + 2;
      for (const g of G) {
        if (gone) break;
        if (!g.done && oz < g.z && b.z >= g.z && b.x > g.x0 && b.x < g.x1) {
          gone = true;
          g.hits++;
          if (g.op === 'x') { if (g.hits % 12 === 0 && g.val < 5) { g.val++; ctx.sfx('gate'); } }
          else if (g.op === '-' || g.val - g.base < 24) { g.val += 1; if (g.op === '-' && g.val >= 0) { g.op = '+'; g.base = 0; } }
          drawGate(g);
          ctx.sfx('blip');
        }
      }
      for (const rw of R) {
        if (gone) break;
        const bx0 = rw.side > 0 ? LANE - 0.09 : -LANE - 1.35, bx1 = rw.side > 0 ? LANE + 1.35 : -LANE + 0.09;
        for (const bl of rw.blocks) {
          if (bl.dead) continue;
          if (b.x > bx0 && b.x < bx1 && b.z > bl.z - 0.9 && b.z < bl.z + 0.9) {
            gone = true;
            bl.hp -= up.dmg;
            ctx.sfx('crack');
            if (bl.hp <= 0) breakBlock(rw, bl); else drawBlock(bl);
            break;
          }
        }
      }
      for (let di = 0; di < D.length && !gone; di++) {
        const d = D[di], hw = d.kind === 2 ? 0.6 : 0.33;
        if (Math.abs(b.x - d.x) < hw && Math.abs(b.z - d.z) < 0.55) {
          d.hp -= up.dmg;
          d.fl = 0.07;
          d.z += d.kind === 2 ? 0.05 : 0.22;
          ctx.sfx('hit');
          if (d.hp <= 0) {
            D.splice(di, 1);
            di--;
            kills++;
            burst(d.x, d.z, 0.3, d.kind === 2 ? 16 : 6, d.kind === 2 ? ['#7a4a32', '#ffd24a', '#ffffff'] : ['#b07a4a', '#e8c9a0', '#fff4d0'], d.kind === 2 ? 2.2 : 1.4, d.kind === 2 ? 1.6 : 1);
            ctx.sfx('kill');
            if (d.kind === 2) { shake = Math.max(shake, 0.25); popText(t('cr.bang'), '#ffd24a', d.x, d.z, 1, 0.6); }
          }
          if (b.p > 0) b.p--; else gone = true;
        }
      }
      if (!gone && bs && Math.abs(b.x - bs.x) < 1.5 && b.z > bs.z - 1.8) {
        gone = true;
        bs.hp -= up.dmg;
        bs.fl = 0.05;
        if (Math.random() < 0.2) burst(b.x, bs.z - 1.2, 1.8, 2, ['#ffd24a', '#ffffff'], 1.2, 0.7);
        if (bs.hp <= 0) {
          burst(bs.x, bs.z, 2, 60, ['#7a4a32', '#ffd24a', '#ffffff', '#ff5a7a'], 3.5, 1.8);
          D.forEach((d2) => burst(d2.x, d2.z, 0.3, 3, ['#b07a4a', '#ffffff'], 1.2));
          D = [];
          bones.forEach((bb) => root.remove(bb.m));
          bones = [];
          bs = null;
          boss.visible = false;
          shake = 0.8;
          st = 'won';
          setTimeout(() => end(true), 1100);
          B.splice(i, 1);
          return;
        }
      }
      if (gone) B.splice(i, 1);
    }
    // waves: dogs run all the time, gates come in the lulls
    if (!bs && T < LEN) {
      if (lull > 0) { lull -= dt; if (lull <= 0) { wave++; waveT = rnd(9, 12); } }
      else {
        waveT -= dt;
        const sq = Math.sqrt(n), rate2 = T < 12 ? 0.9 : 1.2 + T * 0.08 + sq * 0.55;
        acc += rate2 * dt;
        const pk = T < 12 ? Math.round(rnd(2, 4)) : Math.round(rnd(4, 8) + T * 0.05 + sq * 1.35);
        if (acc >= pk) { acc -= pk; spawnPack(pk); }
        if (waveT <= 0) { lull = 2.6; addGates(); if (wave === 0) ctx.hud.toast(t('cr.shootGates'), false, 2600); }
      }
    }
    rowT -= dt;
    if (!bs && T < LEN - 6 && rowT <= 0) { rowT = rnd(15, 18); addRow(); }
    // gates pass
    for (let k = G.length - 1; k >= 0; k--) {
      const g = G[k];
      g.z -= v * dt;
      g.mesh.position.z = g.z;
      if (!g.done && g.z <= 0) {
        g.done = true;
        if (px > g.x0 && px < g.x1) {
          const old = n;
          setN(g.op === 'x' ? n * g.val : n + g.val);
          const good = n >= old;
          shake = Math.max(shake, good ? 0.15 : 0.35);
          popText(g.op === 'x' ? `×${g.val}` : `${g.val > 0 ? '+' : ''}${g.val}`, good ? (g.op === 'x' ? '#ffd24a' : '#7ac8ff') : '#ff5a6a', px, 1.5, 1.6, 1.1);
          ctx.sfx(good ? 'gate' : 'gateBad');
          burst(px, 0.5, 0.6, good ? 24 : 14, good ? ['#ffffff', '#7ac8ff', '#ffd24a'] : ['#ff3050', '#2a0a10'], 2.4, 1.2);
          if (st !== 'play') return;
        }
      }
      if (g.z < -4) { root.remove(g.mesh); g.tex.dispose(); g.mesh.geometry.dispose(); G.splice(k, 1); }
    }
    // upgrade rows scroll with the world
    for (let q = R.length - 1; q >= 0; q--) {
      const rw = R[q];
      rw.blocks.forEach((bl) => { bl.z -= v * dt; bl.mesh.position.z = bl.z; });
      if (rw.blocks[rw.blocks.length - 1].z < -4) { rw.blocks.forEach((b) => { root.remove(b.mesh); b.tex.dispose(); b.mesh.geometry.dispose(); }); R.splice(q, 1); }
    }
    // dogs
    for (let j = D.length - 1; j >= 0; j--) {
      const d = D[j];
      d.z -= (v + d.sp) * dt;
      d.fl = Math.max(0, d.fl - dt);
      d.ph += dt * (10 + d.sp * 2);
      if (d.z < 15) d.x += (px - d.x) * Math.min(1, dt * (d.z < 5 ? 2.2 : 1.1));
      if (d.z < 0.45 && Math.abs(d.x - px) < R0 + 0.3) {
        D.splice(j, 1);
        setN(n - (d.kind === 2 ? 6 : d.hp));
        shake = Math.max(shake, 0.22);
        ctx.sfx('hurt');
        burst(d.x, 0.2, 0.3, 5, ['#ff3050', '#ffffff'], 1.4);
        if (st !== 'play') return;
        continue;
      }
      if (d.z < -3) D.splice(j, 1);
    }
    if (D.length > MAXD) D.splice(0, D.length - MAXD);
    // boss
    if (!bs && T >= LEN && !bossDone && st === 'play') {
      bossDone = true;
      const hp = Math.round(260 + Math.min(maxN, 600) * 0.4);
      bs = { x: 0, z: 34, hp, max: hp, t: 0, bt: 2.5, fl: 0 };
      boss.visible = true;
      ctx.sfx('roar');
      ctx.hud.toast(t('cr.boss'), true, 2500);
      shake = 0.6;
    }
    if (bs) {
      bs.t += dt;
      bs.z += (14 - bs.z) * Math.min(1, dt * 0.7);
      bs.x = Math.sin(bs.t * 0.6) * 0.75 * LANE;
      bs.fl = Math.max(0, bs.fl - dt);
      bs.bt -= dt;
      const bpk = Math.round(4 + Math.sqrt(n) * 0.6);
      acc += (1.6 + Math.sqrt(n) * 0.25) * dt;
      if (acc >= bpk) { acc -= bpk; spawnPack(bpk); }
      if (bs.bt <= 0) {
        bs.bt = Math.max(0.8, 1.7 - bs.t * 0.012);
        for (let k = 0; k < (bs.t > 18 ? 2 : 1); k++) {
          const m = new THREE.Mesh(boneGeo, boneM);
          root.add(m);
          bones.push({ m, x: bs.x, z: bs.z - 1.5, tx: px + rnd(-0.35, 0.35) * LANE });
        }
      }
    }
    for (let o = bones.length - 1; o >= 0; o--) {
      const bn = bones[o];
      bn.z -= 9.5 * dt;
      bn.x += (bn.tx - bn.x) * Math.min(1, dt * 1.5);
      bn.m.position.set(bn.x, 0.6 + Math.abs(Math.sin(bn.z * 0.8)) * 0.8, bn.z);
      bn.m.rotation.y += dt * 8;
      if (bn.z < 0.35 && Math.abs(bn.x - px) < R0 + 0.2) {
        root.remove(bn.m);
        bones.splice(o, 1);
        setN(n - 3);
        ctx.sfx('hurt');
        shake = 0.3;
        if (st !== 'play') return;
        continue;
      }
      if (bn.z < -3) { root.remove(bn.m); bones.splice(o, 1); }
    }
  };

  // ---- render state into meshes ----
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Pv = new THREE.Vector3(), E = new THREE.Euler();
  const render = (dt: number, time: number) => {
    const vis = st === 'lose' ? 0 : Math.min(n, MAXV);
    for (let i = 0; i < vis; i++) {
      const o = OFF[i];
      const hop = Math.abs(Math.sin(time * 12 + o.ph)) * 0.12;
      Q.setFromEuler(E.set(0, Math.sin(time * 6 + o.ph) * 0.15, 0));
      M4.compose(Pv.set(px + o.x, hop, o.z), Q, S.setScalar(1));
      cats.setMatrixAt(i, M4);
    }
    cats.count = vis;
    cats.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < D.length; i++) {
      const d = D[i];
      const sc = d.kind === 2 ? 2 : d.kind === 1 ? 1.2 : 1;
      Q.setFromEuler(E.set(Math.sin(d.ph) * 0.12, Math.atan2(px - d.x, -d.z) * 0.3, 0));
      M4.compose(Pv.set(d.x, Math.abs(Math.sin(d.ph)) * 0.12, d.z), Q, S.setScalar(sc));
      dogs.setMatrixAt(i, M4);
      dogEyes.setMatrixAt(i, M4);
      dogs.setColorAt(i, d.fl > 0 ? col.setHex(0xffffff) : col.setHex(DOGC[d.kind]));
    }
    dogs.count = dogEyes.count = D.length;
    dogs.instanceMatrix.needsUpdate = dogEyes.instanceMatrix.needsUpdate = true;
    if (dogs.instanceColor) dogs.instanceColor.needsUpdate = true;
    for (let i = 0; i < B.length; i++) {
      M4.makeTranslation(B[i].x, 0.35, B[i].z);
      bullets.setMatrixAt(i, M4);
    }
    bullets.count = B.length;
    bullets.instanceMatrix.needsUpdate = true;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.l -= dt;
      if (p.l <= 0) { P.splice(i, 1); continue; }
      p.vy -= 9 * dt;
      p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt - (st === 'play' ? V * dt : 0);
    }
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      M4.compose(Pv.set(p.x, p.y, p.z), Q.identity(), S.setScalar(p.s * (p.l / p.l0) * 1.4));
      parts.setMatrixAt(i, M4);
      parts.setColorAt(i, p.c);
    }
    parts.count = P.length;
    parts.instanceMatrix.needsUpdate = true;
    if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
    if (bs) {
      boss.position.set(bs.x, 0, bs.z);
      boss.rotation.set(Math.sin(time * 5) * 0.05, Math.PI + Math.sin(bs.t * 0.6) * 0.3, 0);
      (bossBody.material as THREE.MeshStandardMaterial).emissive.setHex(bs.fl > 0 ? 0x553322 : 0x000000);
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const x = texts[i];
      x.t += dt;
      x.s.position.y += dt * 0.8;
      x.s.material.opacity = Math.min(1, 2 * (1 - x.t / x.l));
      if (x.t > x.l) { root.remove(x.s); x.s.material.map?.dispose(); x.s.material.dispose(); texts.splice(i, 1); }
    }
    // scenery scroll
    roadT.offset.y = (dist / 10) % 1;
    pillars.forEach((m) => { m.position.z -= (bs ? V * 0.35 : st === 'play' ? V : 0) * dt; if (m.position.z < -10) m.position.z += 120; m.rotation.y += dt * 0.3; });
    // camera
    const sh = shake * 0.3;
    cam.position.set(px * 0.6 + (Math.random() - 0.5) * sh, 3.4 + (Math.random() - 0.5) * sh, -4.4);
    cam.lookAt(px * 0.8, 0, 8);
    const hud = st === 'win' ? t('cr.won', { n: maxN, k: kills }) : st === 'lose' ? t('cr.lost', { n: maxN, k: kills }) : `🐱 ${n}   🐶 ${kills}   ⏱ ${Math.max(0, Math.ceil(LEN - T))}${bs ? `   👑 ${Math.ceil(bs.hp)}/${bs.max}` : ''}`;
    ctx.hud.status(hud);
  };

  const onAction = (a: Action) => {
    if (a === 'quit') ctx.goTo('pool', { x: 5.5, z: 1, yaw: -Math.PI / 2 });
    else if ((a === 'use' || a === 'jump') && (st === 'win' || st === 'lose') && endT > 0.8) reset();
  };
  const offAct = ctx.input.on('action', onAction);

  const collision = new Collision();
  const world: World = {
    id: 'catrun',
    root,
    collision,
    spawn: { x: 0, z: -200, yaw: 0 }, // the player body is parked away; the squad is the "player" here
    env: { background: 0x0b0618, fog: { color: 0x150a2a, density: 0.022 }, envIntensity: 0.4 },
    interactables: [],
    customControl: true,
    update(dt, time) {
      if (st === 'play' || st === 'won') step(Math.min(dt, 0.05));
      else endT += dt;
      render(dt, time);
    },
    dispose() {
      offAct();
      clearAll();
      ctx.hud.status('');
    },
  };
  reset();
  return world;
};
export default factory;
