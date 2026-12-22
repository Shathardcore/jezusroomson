/**
 * Nether: voxel islands over a lava sea, glowstone, a ghast that throws fireballs,
 * the anvil (smith outfit + scrap → hammer) and the portal home.
 * Falling into lava leads to the gambler's table (until you have the attic ring).
 */
import * as THREE from 'three';
import { tapeSpot } from '@/game/tapes';
import { box, canvasTex, glow, mat, rng } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { t } from '@/i18n';
import { mine } from '@/minigames/mine';
import { ghastChase } from './chase';
import type { World, WorldFactory } from '@/game/types';

/** Height in blocks (0..3) or -1 for lava. Ported from the classic `nh()`. */
export function nh(ix: number, iz: number): number {
  if (ix < -20 || ix > 19 || iz < -20 || iz > 19) return -1;
  const dx = ix, dz = iz + 1;
  if (dx * dx + dz * dz <= 25) return 0;
  const v = Math.sin(ix * 0.37) + Math.cos(iz * 0.33) + 0.8 * Math.sin((ix + iz) * 0.21) + 0.5 * Math.sin(ix * 0.9 + iz * 0.7);
  if (v < -1.35) return -1;
  return Math.max(0, Math.min(3, Math.floor((v + 1.35) * 0.95)));
}

/**
 * The secret mine entrance (classic `mine` module): a two-cell notch in a ridge 9–17 blocks from the
 * spawn, reachable on foot. Cell HX is a step one block down, HX+1 a dark pit two blocks down.
 */
const HOLE = (() => {
  const seen = new Set<string>(['0,-1']), q: [number, number][] = [[0, -1]], ok: [number, number, number][] = [];
  while (q.length) {
    const [cx, cz] = q.shift()!, h = nh(cx, cz);
    ok.push([cx, cz, h]);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cx + ox, z = cz + oz, k = x + ',' + z, hh = nh(x, z);
      if (seen.has(k) || hh < 0 || hh - h > 1) continue;
      seen.add(k); q.push([x, z]);
    }
  }
  let best: [number, number, number] | null = null, bs = 1e9;
  for (const [x, z, h] of ok) {
    if (h < 2 || nh(x + 1, z) !== h) continue;
    const d = Math.hypot(x, z + 1);
    if (d < 9 || d > 17) continue;
    if (![[x - 1, z], [x + 2, z], [x, z - 1], [x + 1, z - 1], [x, z + 1], [x + 1, z + 1]].every(([a, b]) => nh(a, b) >= h)) continue;
    const sc = Math.abs(d - 12) + (x * 0.001 + z * 0.0001);
    if (sc < bs) { bs = sc; best = [x, z, h]; }
  }
  if (!best) for (const c of ok) if (!best && c[2] >= 2 && nh(c[0] + 1, c[1]) === c[2] && Math.hypot(c[0], c[1] + 1) > 8) best = c;
  return best ? { x: best[0], z: best[1], h: best[2] } : null;
})();
/** Terrain height with the notch cut out. */
function holeH(ix: number, iz: number): number {
  const h = nh(ix, iz);
  if (HOLE && iz === HOLE.z && ix === HOLE.x) return h - 1;
  if (HOLE && iz === HOLE.z && ix === HOLE.x + 1) return h - 2;
  return h;
}
const gh = (x: number, z: number) => holeH(Math.round(x), Math.round(z));

const inHole = (x: number, z: number) => !!HOLE && z === HOLE.z && Math.abs(x - HOLE.x - 0.5) < 2;
/** Highest reachable block 5+ cells from the portal island (where the classic hid its cassette). */
function nPeak() {
  const sk: [number, number][] = [[0, -1]], seen = new Set(['0,-1']);
  let best: { x: number; z: number; h: number; d: number } | null = null;
  for (let q = 0; q < sk.length; q++) {
    const [cx, cz] = sk[q], h = nh(cx, cz), d = Math.hypot(cx, cz + 1);
    if (d > 5 && !inHole(cx, cz) && (!best || h > best.h || (h === best.h && Math.abs(d - 11) < Math.abs(best.d - 11)))) best = { x: cx, z: cz, h, d };
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + ox, nz = cz + oz, k = nx + ',' + nz, nhh = nh(nx, nz);
      if (seen.has(k) || nhh < 0 || nhh - h > 1 || Math.abs(nx) > 19 || Math.abs(nz) > 19) continue;
      seen.add(k);
      sk.push([nx, nz]);
    }
  }
  return best ?? { x: 6, z: 4, h: 0, d: 0 };
}
/** Farthest reachable cell from the portal: the keeper crystal sits there (classic `god`). */
function farCell() {
  const sk: [number, number][] = [[0, -1]], seen = new Set(['0,-1']);
  let best = { x: 0, z: -1, h: 0, d: 0 };
  for (let q = 0; q < sk.length; q++) {
    const [cx, cz] = sk[q], h = nh(cx, cz), d = Math.hypot(cx, cz + 1);
    if (d > best.d && d < 19 && !inHole(cx, cz)) best = { x: cx, z: cz, h, d };
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + ox, nz = cz + oz, k = nx + ',' + nz, hh = nh(nx, nz);
      if (seen.has(k) || hh < 0 || hh - h > 1 || Math.abs(nx) > 18 || Math.abs(nz) > 18) continue;
      seen.add(k);
      sk.push([nx, nz]);
    }
  }
  return best;
}
/** Classic netherrack: 32×32 pixel noise with dark pits and warm specks, nearest-filtered. */
function netherrackTex() {
  const t = canvasTex(32, 32, (x, w, h) => {
    const r = rng(21);
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
      let v = 0.5 + r() * 0.5;
      if (r() < 0.18) v = 0.28;
      x.fillStyle = `rgb(${(v * 255) | 0},${(v * 215) | 0},${(v * 205) | 0})`;
      x.fillRect(i, j, 1, 1);
    }
    x.fillStyle = 'rgba(255,120,80,.35)';
    for (let k = 0; k < 6; k++) x.fillRect((r() * w) | 0, (r() * h) | 0, 2, 1);
  });
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  return t;
}
const ANVIL = { x: -3.1, z: 0.45 };

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const P = { parent: root };
  const r = rng(77);
  const pk = nPeak();
  const tape = tapeSpot(ctx, 'nether', root, new THREE.Vector3(pk.x, pk.h + 0.75, pk.z), { scale: 2.2, beam: true });
  // keeper crystal: green turns the top-down keeper view on, red (in its place) turns it off
  const fc = farCell();
  const gemAt = new THREE.Vector3(fc.x, fc.h + 1.25, fc.z);
  const mkGem = (c: number) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.3, roughness: 0.15, transparent: true, opacity: 0.92, flatShading: true }));
    m.scale.y = 1.75;
    g.add(m);
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, 40, 12, 1, true), new THREE.MeshBasicMaterial({ color: c, fog: false, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    bm.position.y = 19;
    g.add(bm, new THREE.PointLight(c, 6, 9));
    g.position.copy(gemAt);
    root.add(g);
    return g;
  };
  const gemG = mkGem(0x34e85a);
  // The keeper («симс») mode is parked: the crystal just goes into the inventory for now.
  // The mode itself stays reachable from the dev panel.
  const gemTick = (time: number) => {
    const have = ctx.items.has('crystal');
    gemG.visible = !have;
    if (have) return;
    gemG.rotation.y = time * 1.2;
    gemG.position.y = gemAt.y + Math.sin(time * 2) * 0.1;
    const p = ctx.player.pos;
    if (Math.hypot(p.x - gemAt.x, p.z - gemAt.z) < 0.9 && Math.abs(p.y + 1 - gemAt.y) < 1.5) ctx.items.give('crystal');
  };
  // ---- voxel terrain ----
  const cells: [number, number, number, boolean][] = [];
  for (let ix = -20; ix < 20; ix++) for (let iz = -20; iz < 20; iz++) {
    const h = holeH(ix, iz);
    for (let k = 0; k <= h; k++) cells.push([ix, k - 0.5, iz, k === h]);
  }
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { roughness: 0.85, map: netherrackTex() }, false), cells.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  cells.forEach(([x, y, z, top], i) => {
    o.position.set(x, y, z);
    o.updateMatrix();
    blocks.setMatrixAt(i, o.matrix);
    c.setHSL(r() * 0.015, 0.78, (top ? 0.36 : 0.27) + r() * 0.05);
    blocks.setColorAt(i, c);
  });
  blocks.castShadow = blocks.receiveShadow = true;
  root.add(blocks);
  // ---- lava (animated shader) ----
  const lavaU = { uT: { value: 0 } };
  const lava = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShaderMaterial({
      uniforms: lavaU, fog: false, toneMapped: false,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec2 vP; uniform float uT;
        float n(vec2 p){ return sin(p.x*.7+uT*.6)*sin(p.y*.6-uT*.4) + .5*sin(p.x*1.9-uT)*sin(p.y*2.3+uT*.7); }
        void main(){ float v = n(vP) * .5 + .5; vec3 col = mix(vec3(1.2,.25,.02), vec3(2.6,1.3,.25), smoothstep(.55,.95,v));
          col = mix(col, vec3(.35,.05,0.), smoothstep(.35,.05,v)); float d = length(vP)/120.; gl_FragColor = vec4(col * (1. - d*.6), 1.); }`,
    }),
  );
  lava.rotation.x = -Math.PI / 2;
  lava.position.y = -0.55;
  root.add(lava);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(0x2a0808, { roughness: 1 }, false));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 18;
  root.add(ceiling);
  // glowstone clusters
  for (const [gx, gy, gz] of [[-8, 13, 6], [9, 12, -4], [4, 14, 14], [-12, 13, -10], [14, 13, 10]]) {
    for (let j = 0; j < 6; j++) {
      const s = 0.9 + r() * 0.8;
      box(s, s, s, glow(0xffd27a, 2.2), { ...P, x: gx + (r() - 0.5) * 2.5, y: gy + (r() - 0.5) * 2, z: gz + (r() - 0.5) * 2.5, shadow: false });
    }
    const l = new THREE.PointLight(0xffa860, 40, 30, 1.6);
    l.position.set(gx, gy - 1.5, gz);
    root.add(l);
  }
  // lantern posts on the high ground (classic)
  const postM = mat(0x2a1410, { roughness: 0.8 });
  const POSTS = [[3, -6], [-6, -3], [7, 5], [-9, 8], [11, -9], [-2, 12]].filter(([x, z]) => gh(x, z) >= 0);
  for (const [lx, lz] of POSTS) {
    const ly = gh(lx, lz) + 0.5;
    box(0.14, 2.2, 0.14, postM, { ...P, x: lx, y: ly + 1.1, z: lz });
    box(0.32, 0.36, 0.32, glow(0xffe8a0, 3), { ...P, x: lx, y: ly + 2.35, z: lz, shadow: false });
  }
  const fill = new THREE.HemisphereLight(0xff5533, 0x220406, 0.7);
  root.add(fill);
  const lavaGlow = new THREE.DirectionalLight(0xff6a20, 1.2);
  lavaGlow.position.set(0, -5, 0);
  root.add(lavaGlow);
  const key = new THREE.DirectionalLight(0xffb070, 1.0);
  key.position.set(8, 16, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 50 });
  root.add(key);
  // embers
  const EM = 500;
  const emG = new THREE.BufferGeometry();
  const emA = new Float32Array(EM * 3);
  for (let i = 0; i < EM; i++) { emA[i * 3] = (r() - 0.5) * 40; emA[i * 3 + 1] = r() * 12; emA[i * 3 + 2] = (r() - 0.5) * 40; }
  emG.setAttribute('position', new THREE.BufferAttribute(emA, 3));
  root.add(new THREE.Points(emG, new THREE.PointsMaterial({ color: 0xff9a3c, size: 0.12, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })));

  const emberTick = (dt: number) => {
    for (let i = 0; i < EM; i++) {
      emA[i * 3 + 1] += dt * (0.6 + (i % 5) * 0.2);
      if (emA[i * 3 + 1] > 12) emA[i * 3 + 1] = -1;
    }
    emG.attributes.position.needsUpdate = true;
  };

  // ---- portal home ----
  const obs = mat(0x1a0b2e, { roughness: 0.3, metalness: 0.2 });
  box(0.8, 4.2, 0.8, obs, { ...P, x: -1.5, y: 2.1, z: -3.2 });
  box(0.8, 4.2, 0.8, obs, { ...P, x: 1.5, y: 2.1, z: -3.2 });
  box(3.8, 0.8, 0.8, obs, { ...P, y: 3.8, z: -3.2 });
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.4), new THREE.MeshBasicMaterial({ color: 0xb060ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, toneMapped: false }));
  portal.position.set(0, 1.7, -3.2);
  root.add(portal);
  const pl = new THREE.PointLight(0xb060ff, 12, 10, 2);
  pl.position.set(0, 2, -2.5);
  root.add(pl);
  // ---- anvil ----
  const iron = mat(0x55545b, { metalness: 0.8, roughness: 0.35 });
  box(0.88, 0.22, 0.72, mat(0x34343b, { metalness: 0.7, roughness: 0.5 }), { ...P, x: ANVIL.x, y: 0.11, z: ANVIL.z });
  box(0.54, 0.42, 0.48, iron, { ...P, x: ANVIL.x, y: 0.42, z: ANVIL.z });
  box(1.25, 0.22, 0.78, mat(0x777780, { metalness: 0.85, roughness: 0.3 }), { ...P, x: ANVIL.x, y: 0.74, z: ANVIL.z }, 0.03);
  const anvilGlow = new THREE.PointLight(0xffa05a, 4, 5, 2);
  anvilGlow.position.set(ANVIL.x, 1.1, ANVIL.z);
  root.add(anvilGlow);

  // ---- mine entrance: dark pit + two flickering torches ----
  const torches: { l: THREE.PointLight; f: THREE.Mesh; s: number }[] = [];
  if (HOLE) {
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x020101 }));
    pit.rotation.x = -Math.PI / 2;
    pit.position.set(HOLE.x + 1, HOLE.h - 1.99, HOLE.z);
    root.add(pit);
    const stM = mat(0x5a3a1c, { roughness: 0.9 }), fM = glow(0xffb040, 2.4);
    for (const [x, z] of [[HOLE.x - 1, HOLE.z], [HOLE.x + 2, HOLE.z]]) {
      const y = nh(x, z);
      const ox = x < HOLE.x ? 0.3 : -0.3;
      box(0.1, 1.1, 0.1, stM, { ...P, x: x + ox, y: y + 0.55, z: z + 0.3 });
      const f = box(0.2, 0.24, 0.2, fM, { ...P, x: x + ox, y: y + 1.2, z: z + 0.3, shadow: false });
      const l = new THREE.PointLight(0xff9a3a, 9, 8, 2);
      l.position.set(x + ox, y + 1.45, z + 0.3);
      root.add(l);
      torches.push({ l, f, s: r() * 9 });
    }
  }
  let mineBusy = false, mineWant = false;
  /** Climb out next to the pit, then open the mine (from the pit itself or from an invite). */
  const enterMine = () => {
    if (!HOLE) return;
    mineBusy = true;
    mineWant = false;
    ctx.player.pos.set(HOLE.x - 1.2, nh(HOLE.x - 1, HOLE.z), HOLE.z);
    ctx.player.vy = 0;
    ctx.startMinigame(mine(ctx, (won) => { mineBusy = false; ctx.hud.toast(t(won || ctx.flag('ach.mine') ? 'ne.mineBack' : 'ne.mineLeft'), false, 2200); }));
  };
  // invited to the mine: straight into its lobby (after the ghast chase if one is on)
  const offMine = ctx.events.arrive('mine', () => { if (!mineBusy) mineWant = true; });

  // ---- ghast ----
  const ghast = new THREE.Group();
  const gm = mat(0xf0e8ec, { roughness: 0.7 });
  box(3.6, 3.6, 3.6, gm, { parent: ghast }, 0.3);
  for (const s of [-1, 1]) box(0.5, 0.3, 0.1, mat(0x222222), { parent: ghast, x: s * 0.8, y: 0.5, z: 1.82, shadow: false });
  box(0.9, 0.5, 0.1, mat(0x222222), { parent: ghast, y: -0.6, z: 1.82, shadow: false });
  const tents: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) tents.push(box(0.35, 2.4, 0.35, gm, { parent: ghast, x: ((i % 3) - 1) * 1.1, y: -2.8, z: (((i / 3) | 0) - 1) * 1.1 }, 0.1));
  root.add(ghast);
  const chase = ghastChase(ctx, root, ghast, (x, z) => Math.max(gh(x, z), -1) + 0.5);
  const fbs: { m: THREE.Mesh; dir: THREE.Vector3; close: number; back: boolean }[] = [];
  let fbT = 5;
  const fbM = glow(0xff8a1a, 4);

  const col = new Collision();
  col.bounds = { x0: -21, z0: -21, x1: 20, z1: 20 };
  col.groundFn = (x, z) => Math.max(gh(x, z), -1);
  col.add(-1.9, -3.6, -1.1, -2.8);
  col.add(1.1, -3.6, 1.9, -2.8);
  col.addC(ANVIL.x, ANVIL.z, 1.25, 0.78, 0.85);
  for (const [lx, lz] of POSTS) col.addC(lx, lz, 0.3, 0.3);
  // «no swimming» sign on the shore nearest to the portal: the lava leads to the gambler's table
  {
    let best: [number, number] | null = null, bd = 1e9;
    for (let ix = -12; ix <= 12; ix++) for (let iz = -12; iz <= 12; iz++) {
      const h = holeH(ix, iz);
      if (h !== 0 || inHole(ix, iz)) continue;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => nh(ix + a, iz + b) < 0)) continue;
      const d = Math.hypot(ix, iz + 1);
      if (d > 3.5 && d < bd) { bd = d; best = [ix, iz]; }
    }
    if (best) {
      const [sx, sz] = best;
      const sign = new THREE.Group();
      sign.position.set(sx, 0, sz);
      sign.rotation.y = Math.atan2(-sx, -1 - sz); // face the portal island
      const wood = mat(0x3a2418, { roughness: 0.95 });
      box(0.1, 1.5, 0.1, wood, { parent: sign, y: 0.75 });
      const board = canvasTex(256, 160, (x, w, h) => {
        x.fillStyle = '#d9c39a'; x.fillRect(0, 0, w, h);
        x.fillStyle = 'rgba(60,20,10,.25)';
        for (let i = 0; i < 40; i++) x.fillRect(0, (i * 37) % h, w, 1 + (i % 3)); // grain
        x.strokeStyle = '#2a120a'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8);
        // crossed-out swimmer pictogram
        x.save(); x.translate(64, 72);
        x.strokeStyle = '#1a0a06'; x.lineWidth = 7; x.lineCap = 'round';
        x.beginPath(); x.arc(-14, -16, 9, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.moveTo(-26, 4); x.lineTo(6, -6); x.lineTo(24, 6); x.stroke();
        x.beginPath(); for (let k = -40; k <= 40; k += 4) x.lineTo(k, 22 + Math.sin(k * 0.25) * 4); x.stroke();
        x.strokeStyle = '#c4161c'; x.lineWidth = 9;
        x.beginPath(); x.arc(0, 0, 42, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.moveTo(-30, -30); x.lineTo(30, 30); x.stroke();
        x.restore();
        x.fillStyle = '#1a0a06'; x.textAlign = 'center'; x.textBaseline = 'middle';
        const [a, b] = t('ne.noSwim').split('\n');
        x.font = 'bold 30px sans-serif';
        const fit = (s: string, y: number) => { const k = Math.min(1, 112 / x.measureText(s).width); x.save(); x.translate(186, y); x.scale(k, 1); x.fillText(s, 0, 0); x.restore(); };
        fit(a, b ? 60 : 80); if (b) fit(b, 100);
      });
      const bm = new THREE.MeshStandardMaterial({ map: board, roughness: 0.9 });
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.62, 0.05), [wood, wood, wood, wood, bm, wood]);
      plate.position.set(0, 1.25, 0.07);
      plate.rotation.z = 0.06;
      plate.castShadow = true;
      sign.add(plate);
      root.add(sign);
      col.addC(sx, sz, 0.16, 0.16);
    }
  }

  const v = new THREE.Vector3();
  const nearestFireball = () => {
    const p = ctx.player.eye(v);
    let best: (typeof fbs)[number] | null = null, bd = 3.8;
    for (const f of fbs) { const d = f.m.position.distanceTo(p); if (d < bd && !f.back) { bd = d; best = f; } }
    return best;
  };
  const ghastHits = { n: 0 };
  let chaseT = 0;

  const world: World = {
    id: 'nether',
    root,
    collision: col,
    spawn: { x: 0, z: -1.6, yaw: Math.PI },
    env: { background: 0x1c0408, fog: { color: 0x1c0408, density: 0.05 }, envIntensity: 0.2 },
    dev: { 'Шахта ▶': () => ctx.startMinigame(mine(ctx)), 'Погоня гастов ▶': () => chase.start() },
    get customControl() { return chase.active; },
    dispose() { chase.dispose(); offMine(); },
    interactables: [
      {
        id: 'anvil', label: 'it.anvil', at: new THREE.Vector3(ANVIL.x, 0.9, ANVIL.z), radius: 2.6,
        use: () => {
          if (ctx.items.has('hammer')) return ctx.hud.toast(t('ne.hasHammer'));
          if (ctx.player.avatar.fit.top !== 'apron') { ctx.sfx('bad'); return ctx.hud.toast(t('ne.needSmith')); }
          if (!ctx.items.has('scrap')) { ctx.sfx('bad'); return ctx.hud.toast(t('ne.needScrap')); }
          ctx.items.take('scrap');
          ctx.items.give('hammer');
          ctx.sfx('repair');
        },
      },
      {
        id: 'fireball', label: 'it.deflect', at: new THREE.Vector3(), radius: 99, noAim: true,
        enabled: () => !!nearestFireball(),
        use: () => {
          const f = nearestFireball();
          if (!f) return;
          f.back = true;
          f.dir.subVectors(ghast.position, f.m.position).normalize();
          ctx.sfx('whoosh');
          // first deflect (until the chase is won) angers the ghasts: dragon chase, as in the classic
          if (!ctx.flag('ne.chaseDone')) {
            fbs.forEach((b) => { root.remove(b.m); b.m.geometry.dispose(); });
            fbs.length = 0;
            ctx.sfx('boom');
            ctx.hud.toast(t('ne.chaseStart'), false, 1500);
            chaseT = 1.2;
          }
        },
      },
    ],
    update(dt, time) {
      lavaU.uT.value = time;
      if (chaseT > 0 && (chaseT -= dt) <= 0) chase.start();
      if (chase.active) {
        chase.update(dt, time);
        ghast.visible = false;
        emberTick(dt);
        return;
      }
      ghast.visible = true;
      if (mineWant) enterMine();
      tape.update(time);
      gemTick(time);
      const p = ctx.player.pos;
      // ghast circles and stares
      const ga = time * 0.12;
      ghast.position.set(Math.cos(ga) * 12, 8 + Math.sin(time * 0.7) * 1.2, Math.sin(ga) * 12);
      ghast.lookAt(p.x, p.y + 1.6, p.z);
      tents.forEach((m, i) => (m.rotation.x = Math.sin(time * 2 + i) * 0.25));
      fbT -= dt;
      if (fbT <= 0) {
        fbT = 6 + Math.random() * 4;
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), fbM);
        m.position.copy(ghast.position);
        root.add(m);
        fbs.push({ m, dir: v.set(p.x, p.y + 1.15, p.z).sub(ghast.position).normalize().clone(), close: 0, back: false });
        ctx.sfx('whoosh');
      }
      for (let i = fbs.length - 1; i >= 0; i--) {
        const f = fbs[i];
        f.m.position.addScaledVector(f.dir, (f.back ? 16 : 9) * dt);
        f.m.scale.setScalar(1 + 0.15 * Math.sin(time * 14));
        const dp = f.m.position.distanceTo(ctx.player.eye(v));
        let gone = f.m.position.y < -0.5 || f.m.position.length() > 60;
        if (f.back && f.m.position.distanceTo(ghast.position) < 2.5) {
          gone = true;
          ghastHits.n++;
          ctx.sfx('thud');
          ctx.hud.toast(t('ne.ghastHit', { n: ghastHits.n }));
          if (ghastHits.n >= 3 && !ctx.flag('ach.ghast')) { ctx.flag('ach.ghast', true); ctx.hud.toast('🏆 ' + t('ne.ghastAch'), true); }
        } else if (!f.back && dp < 1.1) {
          gone = true;
          ctx.sfx('thud');
          const pl = ctx.player;
          pl.vy = 5;
          pl.onGround = false;
        }
        if (gone) { root.remove(f.m); f.m.geometry.dispose(); fbs.splice(i, 1); }
      }
      emberTick(dt);
      (portal.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(time * 3) * 0.15;
      for (const o of torches) { const k = 0.8 + 0.2 * Math.sin(time * 11 + o.s) + 0.12 * Math.sin(time * 23 + o.s * 2); o.l.intensity = 9 * k; o.f.scale.y = 0.85 + 0.3 * k; }
      // the mine: drop into the pit
      if (HOLE && !mineBusy && Math.round(p.z) === HOLE.z && Math.round(p.x) === HOLE.x + 1 && p.y < HOLE.h - 1.4) {
        mineBusy = true;
        ctx.sfx('whoosh');
        ctx.hud.fade(true);
        setTimeout(() => {
          ctx.hud.fade(false);
          enterMine();
        }, 700);
      }
      // portal home / lava
      if (Math.abs(p.x) < 1 && Math.abs(p.z + 3.2) < 0.5) ctx.goTo('room', { x: 3.2, z: 1.4, yaw: Math.PI / 2 });
      else if (p.y < -0.6) {
        ctx.sfx('over');
        if (!ctx.items.has('ring')) ctx.goTo('table');
        else { p.set(0, 0, -1.6); ctx.player.vy = 0; }
      }
    },
  };
  return world;
};
export default factory;
