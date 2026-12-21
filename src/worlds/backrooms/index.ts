/**
 * Backrooms (classic `backrooms-js`): you slipped through the textures into endless yellow rooms.
 * Lamp hum, flickering and dying lights, a big eye that creeps closer while you are not looking
 * (look at it too long or let it reach you → "ОНО ТЕБЯ УВИДЕЛО" and you are thrown back home),
 * a shadow at the end of a corridor that vanishes when you look, false "exits" that say there is
 * no exit, crazy arrows and children's drawings that get denser near the real door, footprints to
 * the door after 75 s. The real door (with a child's drawing) leads back to the room.
 * A new maze every visit (26×26 cells of 5 m, random walls, made fully connected).
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import { canvasTex, mat, softPoints } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import type { World, WorldFactory } from '@/game/types';

const N = 26, CS = 5, WH = 3.1, WT = 0.24;
/** Seeded random for the maze: everyone inside at the same time walks the same one (seed in shared `br.seed`). */
let R: () => number = Math.random;
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rnd = (a: number, b: number) => a + R() * (b - a);
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Eye texture (top pole = front): fibrous green-hazel iris, limbal ring, veiny wet sclera. */
function eyeTex(): THREE.CanvasTexture {
  return canvasTex(1024, 512, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f6efe4'); g.addColorStop(0.5, '#efe0d0'); g.addColorStop(1, '#d9a898');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const IR = h * 0.12; // iris edge (v)
    const ig = x.createLinearGradient(0, 0, 0, IR);
    ig.addColorStop(0, '#2a2010'); ig.addColorStop(0.22, '#b88a38'); ig.addColorStop(0.45, '#6a7a34'); ig.addColorStop(0.85, '#3e5a2a'); ig.addColorStop(1, '#14180c');
    x.fillStyle = ig; x.fillRect(0, 0, w, IR);
    for (let i = 0; i < 700; i++) { const u = Math.random() * w; x.strokeStyle = `rgba(${Math.random() < 0.5 ? '230,200,120' : '20,30,10'},${0.15 + Math.random() * 0.3})`; x.lineWidth = 1 + Math.random() * 2; x.beginPath(); x.moveTo(u, h * 0.03); x.lineTo(u + (Math.random() - 0.5) * 8, IR * (0.6 + Math.random() * 0.4)); x.stroke(); }
    x.fillStyle = 'rgba(10,12,6,.85)'; x.fillRect(0, IR - 6, w, 8);
    const sh = x.createLinearGradient(0, IR, 0, IR + 26); sh.addColorStop(0, 'rgba(60,30,20,.35)'); sh.addColorStop(1, 'rgba(60,30,20,0)'); x.fillStyle = sh; x.fillRect(0, IR, w, 26);
    // veins creeping from the back towards the iris
    for (let k = 0; k < 70; k++) {
      let u = Math.random() * w, v = h * (0.75 + Math.random() * 0.25), lw = 2.2 + Math.random() * 2;
      x.strokeStyle = `rgba(${150 + Math.random() * 60},${10 + Math.random() * 25},${15 + Math.random() * 20},${0.5 + Math.random() * 0.4})`;
      x.lineCap = 'round';
      while (v > IR + 10 && lw > 0.4) {
        const nu = u + (Math.random() - 0.5) * 30, nv = v - 8 - Math.random() * 18;
        x.lineWidth = lw; x.beginPath(); x.moveTo(u, v); x.lineTo(nu, nv); x.stroke();
        if (Math.random() < 0.12) { x.lineWidth = lw * 0.6; x.beginPath(); x.moveTo(nu, nv); x.lineTo(nu + (Math.random() - 0.5) * 50, nv - 20); x.stroke(); }
        u = nu; v = nv; lw *= 0.95;
      }
    }
  });
}
function lidTex(): THREE.CanvasTexture {
  return canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = '#e8c0a8'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { x.strokeStyle = `rgba(110,50,40,${0.08 + Math.random() * 0.12})`; x.lineWidth = 2 + Math.random() * 3; const y = h * (0.55 + Math.random() * 0.4); x.beginPath(); x.moveTo(0, y); for (let u = 0; u <= w; u += 32) x.lineTo(u, y + Math.sin(u * 0.05 + i) * 4); x.stroke(); }
    const e = x.createLinearGradient(0, h * 0.85, 0, h); e.addColorStop(0, 'rgba(120,40,40,0)'); e.addColorStop(1, 'rgba(120,30,30,.8)'); x.fillStyle = e; x.fillRect(0, h * 0.85, w, h * 0.15);
  });
}
/** Full-screen veins that grow in from the screen edges (shown with the fear level). */
function veinsOverlay(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const W = 1280, H = 720;
  c.width = W; c.height = H;
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const x = c.getContext('2d')!;
  const vg = x.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, W * 0.62);
  vg.addColorStop(0, 'rgba(60,0,0,0)'); vg.addColorStop(1, 'rgba(70,0,0,.8)');
  x.fillStyle = vg; x.fillRect(0, 0, W, H);
  x.lineCap = 'round';
  const grow = (px: number, py: number, a: number, lw: number, len: number) => {
    while (lw > 0.5 && len > 0) {
      const nx = px + Math.cos(a) * 14, ny = py + Math.sin(a) * 14;
      x.lineWidth = lw; x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
      a += (Math.random() - 0.5) * 0.7; px = nx; py = ny; lw *= 0.93; len -= 14;
      if (Math.random() < 0.13) grow(px, py, a + (Math.random() < 0.5 ? 0.7 : -0.7), lw * 0.7, len * 0.6);
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    x.strokeStyle = pass ? 'rgba(200,20,30,.75)' : 'rgba(40,0,4,.85)';
    for (let i = 0; i < 46; i++) {
      const side = i % 4, k = Math.random();
      const [px, py] = side === 0 ? [k * W, 0] : side === 1 ? [W, k * H] : side === 2 ? [k * W, H] : [0, k * H];
      const a = Math.atan2(H / 2 - py, W / 2 - px) + (Math.random() - 0.5) * 0.8;
      grow(px, py, a, (pass ? 3 : 6) + Math.random() * 4, 90 + Math.random() * 190);
    }
  }
  // keep the middle of the screen clear: veins only creep in from the edges
  x.globalCompositeOperation = 'destination-out';
  const cg = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, H * 0.62);
  cg.addColorStop(0, 'rgba(0,0,0,1)'); cg.addColorStop(0.55, 'rgba(0,0,0,.85)'); cg.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = cg; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  return c;
}

interface Maze { v: Uint8Array; h: Uint8Array }
const eW = (M: Maze, x: number, z: number) => M.v[z * (N + 1) + x];
const sW = (M: Maze, x: number, z: number) => M.h[z * N + x];
const wallOf = (M: Maze, x: number, z: number, ax: number, az: number) => (ax === -1 ? eW(M, x, z) : ax === 1 ? eW(M, x + 1, z) : az === -1 ? sW(M, x, z) : sW(M, x, z + 1));
function setWall(M: Maze, x: number, z: number, ax: number, az: number, val: number) {
  if (ax === -1) M.v[z * (N + 1) + x] = val;
  else if (ax === 1) M.v[z * (N + 1) + x + 1] = val;
  else if (az === -1) M.h[z * N + x] = val;
  else M.h[(z + 1) * N + x] = val;
}
function bfs(M: Maze, sx: number, sz: number) {
  const d = new Int16Array(N * N).fill(-1), q: [number, number][] = [[sx, sz]];
  d[sz * N + sx] = 0;
  for (let i = 0; i < q.length; i++) {
    const [cx, cz] = q[i];
    for (const [ax, az] of DIRS) {
      const nx = cx + ax, nz = cz + az;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N || wallOf(M, cx, cz, ax, az) || d[nz * N + nx] >= 0) continue;
      d[nz * N + nx] = d[cz * N + cx] + 1;
      q.push([nx, nz]);
    }
  }
  return d;
}
function gen() {
  const v = new Uint8Array((N + 1) * N), h = new Uint8Array(N * (N + 1));
  for (let z = 0; z < N; z++) for (let x = 0; x <= N; x++) v[z * (N + 1) + x] = x === 0 || x === N ? 1 : R() < 0.32 ? 1 : 0;
  for (let z = 0; z <= N; z++) for (let x = 0; x < N; x++) h[z * N + x] = z === 0 || z === N ? 1 : R() < 0.32 ? 1 : 0;
  const M: Maze = { v, h };
  const sx = N >> 1, sz = N >> 1;
  // connectivity: open a wall from every unreachable cell towards a reachable neighbour
  for (let it = 0; it < 400; it++) {
    const d = bfs(M, sx, sz);
    let fixed = false;
    for (let i = 0; i < N * N && !fixed; i++) {
      if (d[i] >= 0) continue;
      const x = i % N, z = (i / N) | 0;
      for (const [ax, az] of DIRS) {
        const nx = x + ax, nz = z + az;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N || d[nz * N + nx] < 0) continue;
        setWall(M, x, z, ax, az, 0);
        fixed = true;
        break;
      }
      if (!fixed) { setWall(M, x, z, x < N - 1 ? 1 : -1, 0, 0); fixed = true; }
    }
    if (!fixed) break;
  }
  const d = bfs(M, sx, sz);
  let bi = 0;
  for (let i = 0; i < N * N; i++) if (d[i] > d[bi]) bi = i;
  const dx = bi % N, dz = (bi / N) | 0;
  let side = DIRS.find(([ax, az]) => wallOf(M, dx, dz, ax, az));
  if (!side) { side = [0, -1]; setWall(M, dx, dz, 0, -1, 1); }
  const door = { x: dx, z: dz, ax: side[0], az: side[1] };
  const fakes: { x: number; z: number; ax: number; az: number }[] = [];
  for (let f = 0; f < 7 && fakes.length < 5; f++) {
    const fx = Math.floor(rnd(1, N - 1)), fz = Math.floor(rnd(1, N - 1));
    if (Math.abs(fx - sx) + Math.abs(fz - sz) < 3 || (fx === dx && fz === dz)) continue;
    const s = DIRS.find(([ax, az]) => wallOf(M, fx, fz, ax, az));
    if (s) fakes.push({ x: fx, z: fz, ax: s[0], az: s[1] });
  }
  // the path from start to the door (for arrows and footprints)
  const path: [number, number][] = [];
  let cx = dx, cz = dz;
  while (d[cz * N + cx] > 0) {
    path.push([cx, cz]);
    const nb = DIRS.find(([ax, az]) => { const nx = cx + ax, nz = cz + az; return nx >= 0 && nz >= 0 && nx < N && nz < N && !wallOf(M, cx, cz, ax, az) && d[nz * N + nx] === d[cz * N + cx] - 1; });
    if (!nb) break;
    cx += nb[0]; cz += nb[1];
  }
  path.push([sx, sz]);
  path.reverse();
  return { M, start: { x: sx, z: sz }, door, fakes, path, d };
}

// ---------- textures ----------
const wallTex = () => canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#c9b45a'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < w; i += 32) { x.fillStyle = 'rgba(120,100,30,.12)'; x.fillRect(i, 0, 3, h); x.fillStyle = 'rgba(255,240,170,.10)'; x.fillRect(i + 14, 0, 2, h); }
  x.strokeStyle = 'rgba(110,90,25,.22)'; x.lineWidth = 2;
  for (let y = 8; y < h; y += 32) for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i + 4, y + 12); x.lineTo(i + 16, y); x.lineTo(i + 28, y + 12); x.stroke(); }
  for (let k = 0; k < 2500; k++) { x.fillStyle = `rgba(90,70,20,${rnd(0.02, 0.07)})`; x.fillRect(rnd(0, w), rnd(0, h), 1, 1); }
  const g = x.createLinearGradient(0, h * 0.82, 0, h); g.addColorStop(0, 'rgba(90,70,20,0)'); g.addColorStop(1, 'rgba(90,70,20,.35)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
});
const carpetTex = () => canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#8f7a3e'; x.fillRect(0, 0, w, h);
  for (let k = 0; k < 9000; k++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '60,48,18' : '170,150,80'},${rnd(0.05, 0.18)})`; x.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
});
/** One irregular stain (damp carpet / water-marked ceiling). Placed one by one at random spots,
 *  so nothing repeats with the floor tile. */
const stainTex = (ring: boolean) => canvasTex(256, 256, (x, w, h) => {
  for (let k = 0; k < 7; k++) {
    const cx = w / 2 + rnd(-50, 50), cy = h / 2 + rnd(-50, 50), r = rnd(30, 80);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    if (ring) { g.addColorStop(0, 'rgba(120,95,40,.05)'); g.addColorStop(0.82, 'rgba(120,95,40,.16)'); g.addColorStop(0.9, 'rgba(95,70,25,.45)'); g.addColorStop(1, 'rgba(95,70,25,0)'); }
    else { g.addColorStop(0, 'rgba(40,30,10,.2)'); g.addColorStop(0.6, 'rgba(40,30,10,.1)'); g.addColorStop(1, 'rgba(40,30,10,0)'); }
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  }
});
function stains(root: THREE.Object3D, n: number, y: number, ring: boolean) {
  const m = new THREE.MeshStandardMaterial({ map: stainTex(ring), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(y > 1 ? Math.PI / 2 : -Math.PI / 2);
  const im = new THREE.InstancedMesh(geo, m, n), o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    o.position.set(rnd(0, N * CS), y, rnd(0, N * CS)); o.rotation.set(0, rnd(0, 6.3), 0);
    const sc = rnd(0.8, 3.2); o.scale.set(sc * rnd(0.6, 1.4), 1, sc); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
  }
  im.renderOrder = 1; root.add(im);
}
/** Dust hanging in the lamp light around the player (a box that wraps as you walk). */
function dust(root: THREE.Object3D) {
  const n = 420, B = 7, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rnd(-B, B), rnd(0.2, WH - 0.2), rnd(-B, B)], i * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const tex = canvasTex(32, 32, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,245,200,1)'); g.addColorStop(1, 'rgba(255,245,200,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const pts = softPoints(geo, { map: tex, color: 0xfff0b0, size: 0.03, opacity: 0.5, maxPx: 4, near: 0.6 });
  pts.frustumCulled = false; root.add(pts);
  return (p: THREE.Vector3, t: number) => {
    for (let i = 0; i < n; i++) {
      let x = pos[i * 3] + Math.sin(t * 0.21 + i) * 0.002, z = pos[i * 3 + 2] + Math.cos(t * 0.17 + i * 1.3) * 0.002;
      const dx = x - (p.x - B), dz = z - (p.z - B);
      x = p.x - B + (((dx % (2 * B)) + 2 * B) % (2 * B)); z = p.z - B + (((dz % (2 * B)) + 2 * B) % (2 * B));
      pos[i * 3] = x; pos[i * 3 + 2] = z; pos[i * 3 + 1] += Math.sin(t * 0.3 + i * 0.7) * 0.0015;
    }
    geo.attributes.position.needsUpdate = true;
  };
}
const ceilTex = () => canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#d8cfa2'; x.fillRect(0, 0, w, h);
  x.strokeStyle = 'rgba(90,80,40,.45)'; x.lineWidth = 3;
  for (let i = 0; i <= w; i += 64) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); }
  for (let k = 0; k < 4000; k++) { x.fillStyle = `rgba(80,70,30,${rnd(0.03, 0.1)})`; x.fillRect(rnd(0, w), rnd(0, h), 1, 1); }
});
function kidTex(seed: number) {
  return canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#fbf7ec'; x.fillRect(0, 0, w, h);
    const sc = (col: string, x0: number, y0: number, ww: number, hh: number, n: number, lw: number) => {
      x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'round';
      for (let i = 0; i < n; i++) { const a = rnd(-0.5, 0.5), cx = x0 + rnd(0, ww), cy = y0 + rnd(0, hh), l = rnd(3, 9); x.beginPath(); x.moveTo(cx - Math.cos(a) * l, cy - Math.sin(a) * l); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke(); }
    };
    sc('#7cc4f2', 0, 0, w, h * 0.55, 90, 3);
    x.fillStyle = '#ffd93b'; x.beginPath(); x.arc(w * 0.75, h * 0.22, h * 0.1, 0, 7); x.fill();
    sc('#7ccf5a', 0, h * 0.72, w, h * 0.28, 80, 3);
    x.fillStyle = '#ff7a6b'; x.fillRect(w * 0.22, h * 0.45, w * 0.32, h * 0.3);
    x.fillStyle = '#b5523c'; x.beginPath(); x.moveTo(w * 0.18, h * 0.46); x.lineTo(w * 0.38, h * 0.28); x.lineTo(w * 0.58, h * 0.46); x.fill();
    x.fillStyle = '#6d4a2a'; x.fillRect(w * 0.34, h * 0.6, w * 0.08, h * 0.15);
    if (seed % 2) {
      x.strokeStyle = '#333'; x.lineWidth = 2;
      x.beginPath(); x.arc(w * 0.7, h * 0.6, h * 0.06, 0, 7); x.stroke();
      x.beginPath(); x.moveTo(w * 0.7, h * 0.66); x.lineTo(w * 0.7, h * 0.8); x.moveTo(w * 0.62, h * 0.7); x.lineTo(w * 0.78, h * 0.7); x.moveTo(w * 0.7, h * 0.8); x.lineTo(w * 0.64, h * 0.9); x.moveTo(w * 0.7, h * 0.8); x.lineTo(w * 0.76, h * 0.9); x.stroke();
    }
  });
}
const signTex = (text: string) => canvasTex(256, 96, (x, w, h) => {
  x.clearRect(0, 0, w, h);
  x.fillStyle = 'rgba(120,20,10,.85)'; x.font = 'bold 44px "Comic Sans MS", cursive'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.save(); x.translate(w / 2, h / 2); x.rotate(rnd(-0.08, 0.08)); x.fillText(text, 0, 0); x.restore();
});

const factory: WorldFactory = (ctx) => {
  // join the maze of whoever is already inside; the first one in rolls a new one
  const net = ctx.net;
  const inside = net.online && net.playersIn('backrooms').some((id) => id !== net.myId);
  let seed = ctx.shared.get<number>('br.seed', 0);
  if (!inside || !seed) { seed = ((Math.random() * 2 ** 31) | 0) || 1; ctx.shared.set('br.seed', seed); }
  R = seeded(seed);
  const G = gen();
  const { M } = G;
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = { x0: 0.3, z0: 0.3, x1: N * CS - 0.3, z1: N * CS - 0.3 };

  // floor + ceiling
  const fT = carpetTex(); fT.wrapS = fT.wrapT = THREE.RepeatWrapping; fT.repeat.set(N * 2, N * 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(N * CS, N * CS), mat(0xffffff, { map: fT, roughness: 1 }, false));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((N * CS) / 2, 0, (N * CS) / 2);
  floor.receiveShadow = true;
  root.add(floor);
  const cT = ceilTex(); cT.wrapS = cT.wrapT = THREE.RepeatWrapping; cT.repeat.set(N * 2, N * 2);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(N * CS, N * CS), mat(0xffffff, { map: cT, roughness: 1 }, false));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set((N * CS) / 2, WH, (N * CS) / 2);
  root.add(ceil);
  stains(root, 90, 0.006, false);
  stains(root, 55, WH - 0.006, true);
  const dustTick = dust(root);

  // walls (instanced), with collision
  const segs: { x: number; z: number; rot: boolean }[] = [];
  for (let z = 0; z < N; z++) for (let x = 0; x <= N; x++) if (eW(M, x, z)) segs.push({ x: x * CS, z: z * CS + CS / 2, rot: true });
  for (let z = 0; z <= N; z++) for (let x = 0; x < N; x++) if (sW(M, x, z)) segs.push({ x: x * CS + CS / 2, z: z * CS, rot: false });
  const wT = wallTex(); wT.wrapS = wT.wrapT = THREE.RepeatWrapping; wT.repeat.set(2.5, 1.2);
  const wallGeo = new THREE.BoxGeometry(CS + WT, WH, WT);
  const walls = new THREE.InstancedMesh(wallGeo, mat(0xffffff, { map: wT, roughness: 0.95 }, false), segs.length);
  const o = new THREE.Object3D();
  segs.forEach((s, i) => {
    o.position.set(s.x, WH / 2, s.z);
    o.rotation.set(0, s.rot ? Math.PI / 2 : 0, 0);
    o.updateMatrix();
    walls.setMatrixAt(i, o.matrix);
    const hw = (CS + WT) / 2, ht = WT / 2 + 0.06;
    if (s.rot) col.add(s.x - ht, s.z - hw, s.x + ht, s.z + hw);
    else col.add(s.x - hw, s.z - ht, s.x + hw, s.z + ht);
  });
  walls.receiveShadow = true;
  root.add(walls);

  // lamps: two panels per cell, some flicker, areas go dark
  const lamps: { x: number; z: number; fl: boolean; ph: number; b: number }[] = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) for (const k of [0.3, 0.7]) lamps.push({ x: x * CS + CS * k, z: z * CS + CS / 2, fl: Math.random() < 0.08, ph: Math.random() * 9, b: 1 });
  const lampMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.04, 0.55), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), lamps.length);
  lamps.forEach((L, i) => { o.position.set(L.x, WH - 0.02, L.z); o.rotation.set(0, 0, 0); o.updateMatrix(); lampMesh.setMatrixAt(i, o.matrix); lampMesh.setColorAt(i, new THREE.Color(1, 1, 0.92)); });
  root.add(lampMesh);
  root.add(new THREE.HemisphereLight(0xfff3c0, 0x6a5a20, 0.75));
  const pl = new THREE.PointLight(0xfff0b8, 14, 16, 1.4);
  root.add(pl);

  // the real door with a child's drawing on it
  const cellC = (cx: number, cz: number) => new THREE.Vector3(cx * CS + CS / 2, 0, cz * CS + CS / 2);
  const onWall = (cx: number, cz: number, ax: number, az: number, inset = 0.14) => {
    const c = cellC(cx, cz);
    return { p: new THREE.Vector3(c.x + ax * (CS / 2 - inset), 0, c.z + az * (CS / 2 - inset)), ry: Math.atan2(-ax, -az) };
  };
  const D = onWall(G.door.x, G.door.z, G.door.ax, G.door.az);
  const doorG = new THREE.Group();
  doorG.position.copy(D.p);
  doorG.rotation.y = D.ry;
  root.add(doorG);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.08), mat(0x6a5328, { roughness: 0.8 }));
  frame.position.y = 1.15;
  doorG.add(frame);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.1, 0.1), mat(0x9a7a3e, { roughness: 0.7 }));
  leaf.position.set(0, 1.05, 0.02);
  doorG.add(leaf);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: kidTex(1) }));
  pic.position.set(0, 1.35, 0.075);
  doorG.add(pic);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat(0xd8c070, { metalness: 0.8, roughness: 0.3 }));
  knob.position.set(0.4, 1.0, 0.1);
  doorG.add(knob);

  // false exits: same door, no drawing; using one writes "ВЫХОДА НЕТ" and calls the eye
  const fakeDoors = G.fakes.map((f) => {
    const P = onWall(f.x, f.z, f.ax, f.az);
    const g = new THREE.Group();
    g.position.copy(P.p);
    g.rotation.y = P.ry;
    const lf = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.1, 0.1), mat(0x8a6e38, { roughness: 0.75 }));
    lf.position.y = 1.05;
    g.add(lf);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), new THREE.MeshBasicMaterial({ map: signTex(t('br.exit')), transparent: true }));
    sign.position.set(0, 2.45, 0.06);
    g.add(sign);
    root.add(g);
    return { g, sign, at: P.p, used: false };
  });

  // drawings on walls (denser near the door) and arrows along the path
  const kidMats = [0, 1, 2, 3].map((i) => new THREE.MeshBasicMaterial({ map: kidTex(i) }));
  const arrowMat = new THREE.MeshBasicMaterial({ map: signTex('→'), transparent: true, depthWrite: false });
  R = seeded(seed ^ 0x5bd1e995); // placement must not depend on how many textures were drawn before
  for (let i = 0; i < 70; i++) {
    const cx = (R() * N) | 0, cz = (R() * N) | 0;
    const near = Math.hypot(cx - G.door.x, cz - G.door.z);
    if (R() > 1.4 - near / 14) continue;
    const s = DIRS.find(([ax, az]) => wallOf(M, cx, cz, ax, az));
    if (!s) continue;
    const P = onWall(cx, cz, s[0], s[1], WT / 2 + 0.13);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), kidMats[i % 4]);
    m.position.set(P.p.x + Math.cos(P.ry) * rnd(-1.2, 1.2), rnd(0.6, 1.3), P.p.z - Math.sin(P.ry) * rnd(-1.2, 1.2));
    m.rotation.y = P.ry;
    root.add(m);
  }
  for (let i = 1; i < G.path.length - 1; i++) {
    if (i % 2 && R() < 0.6) continue;
    const [cx, cz] = G.path[i], [nx, nz] = G.path[i + 1];
    const dir = [nx - cx, nz - cz];
    // pick a wall of this cell that is beside the walking direction
    const s = DIRS.find(([ax, az]) => (ax !== 0) !== (dir[0] !== 0) && wallOf(M, cx, cz, ax, az));
    if (!s) continue;
    const P = onWall(cx, cz, s[0], s[1], WT / 2 + 0.13);
    const a = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.34), arrowMat);
    a.position.set(P.p.x, rnd(0.9, 1.6), P.p.z);
    a.rotation.y = P.ry;
    // arrow texture points +x of the plane; flip it when the path goes the other way
    const right = new THREE.Vector3(Math.cos(P.ry), 0, -Math.sin(P.ry));
    if (right.x * dir[0] + right.z * dir[1] < 0) a.rotation.y += Math.PI;
    a.rotation.z = rnd(-0.12, 0.12);
    root.add(a);
  }
  // footprints to the door (appear after 75 s)
  const prints = new THREE.Group();
  prints.visible = false;
  const printM = new THREE.MeshBasicMaterial({ color: 0x3a2a10, transparent: true, opacity: 0.55, depthWrite: false });
  const printG = new THREE.CircleGeometry(0.09, 8);
  for (let i = 0; i < G.path.length - 1; i++) {
    const a = cellC(...G.path[i]), b = cellC(...G.path[i + 1]);
    for (let k = 0; k < 6; k++) {
      const p = a.clone().lerp(b, k / 6), side = k % 2 ? 0.14 : -0.14, ang = Math.atan2(b.x - a.x, b.z - a.z);
      const m = new THREE.Mesh(printG, printM);
      m.rotation.x = -Math.PI / 2;
      m.scale.set(0.7, 1.4, 1);
      m.position.set(p.x + Math.cos(ang) * side, 0.012, p.z - Math.sin(ang) * side);
      prints.add(m);
    }
  }
  root.add(prints);

  // the eye: wet sclera with veins, fibrous iris, glossy cornea, fleshy lids (no halo behind it)
  const eye = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 48, 32), new THREE.MeshPhysicalMaterial({ map: eyeTex(), roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0x2a0806, emissiveIntensity: 0.25 }));
  ball.rotation.x = Math.PI / 2; // texture's top pole (iris) faces +Z, the direction lookAt points
  eye.add(ball);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.906, 32, 12, 0, Math.PI * 2, 0, 0.16), new THREE.MeshBasicMaterial({ color: 0x020101, fog: false }));
  pupil.rotation.x = Math.PI / 2;
  eye.add(pupil);
  const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.93, 32, 12, 0, Math.PI * 2, 0, 0.62), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false }));
  cornea.rotation.x = Math.PI / 2;
  eye.add(cornea);
  const lidM = new THREE.MeshStandardMaterial({ map: lidTex(), color: 0xb07a62, roughness: 0.75, side: THREE.DoubleSide });
  const lids = [0, 1].map((i) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.97, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), lidM);
    const pv = new THREE.Group();
    pv.add(l);
    if (i) l.rotation.x = Math.PI;
    eye.add(pv);
    return pv;
  });
  eye.visible = false;
  root.add(eye);
  const eyeGlow = new THREE.PointLight(0xff3a2a, 0, 8);
  root.add(eyeGlow);
  // the shadow figure
  const shadowM = new THREE.MeshBasicMaterial({ color: 0x0a0804, transparent: true, opacity: 0.88 });
  const shadow = new THREE.Group();
  const sb = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 4, 10), shadowM);
  sb.position.y = 0.85;
  const sh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), shadowM);
  sh.position.y = 1.75;
  shadow.add(sb, sh);
  shadow.visible = false;
  root.add(shadow);

  // ---------- overlay: fear vignette + caption ----------
  const fear = document.createElement('div');
  fear.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;z-index:20;transition:opacity .3s';
  fear.append(veinsOverlay());
  const cap = document.createElement('div');
  cap.style.cssText = 'position:fixed;left:50%;top:44%;transform:translate(-50%,-50%);font:700 15px "Bricolage Grotesque",system-ui;letter-spacing:.3em;color:rgba(40,30,5,.85);text-transform:uppercase;opacity:0;transition:opacity 1.2s;pointer-events:none;z-index:21';
  cap.textContent = t('br.level');
  document.body.append(fear, cap);
  setTimeout(() => (cap.style.opacity = '1'), 600);
  setTimeout(() => (cap.style.opacity = '0'), 3800);

  // ---------- audio: lamp hum ----------
  const A = Audio.ctx;
  let hum: { g: GainNode; o: OscillatorNode[] } | null = null;
  if (A) {
    const g = A.createGain();
    g.gain.value = 0.0001;
    g.gain.exponentialRampToValueAtTime(0.03 * Save.get('vol', 0.8), A.currentTime + 2);
    g.connect(A.destination);
    const os = [60, 120, 180.5].map((f, i) => { const os = A.createOscillator(); os.type = i ? 'sawtooth' : 'sine'; os.frequency.value = f; const og = A.createGain(); og.gain.value = i ? 0.08 : 0.5; os.connect(og).connect(g); os.start(); return os; });
    hum = { g, o: os };
  }
  const eyeSnd = () => {
    if (!A) return;
    const n = A.currentTime, g = A.createGain();
    g.gain.setValueAtTime(0.0001, n);
    g.gain.exponentialRampToValueAtTime(0.09, n + 1.2);
    g.gain.exponentialRampToValueAtTime(0.0001, n + 3.4);
    g.connect(A.destination);
    [55, 58.3, 82.4].forEach((f, i) => { const os = A.createOscillator(); os.type = i === 2 ? 'triangle' : 'sine'; os.frequency.setValueAtTime(f, n); os.frequency.linearRampToValueAtTime(f * (i === 1 ? 0.97 : 1.02), n + 3.4); os.connect(g); os.start(n); os.stop(n + 3.5); });
  };
  const scream = () => {
    if (!A) return;
    const n = A.currentTime;
    [220, 233, 311, 466].forEach((f) => { const os = A.createOscillator(), g = A.createGain(); os.type = 'sawtooth'; os.frequency.setValueAtTime(f, n); os.frequency.exponentialRampToValueAtTime(f * 0.45, n + 1.3); g.gain.setValueAtTime(0.08, n); g.gain.exponentialRampToValueAtTime(0.0001, n + 1.4); os.connect(g).connect(A.destination); os.start(n); os.stop(n + 1.45); });
  };
  const beat = () => { ctx.sfx('thud'); setTimeout(() => ctx.sfx('kick'), 180); };
  /** Something far away: a knock, a dragged scrape or a low groan, panned to one side. */
  const distant = () => {
    if (!A) return;
    const n = A.currentTime, pan = A.createStereoPanner(), g = A.createGain();
    pan.pan.value = rnd(-1, 1);
    g.connect(pan).connect(A.destination);
    const v = 0.05 * Save.get('vol', 0.8), k = Math.random();
    if (k < 0.4) for (let i = 0; i < 3; i++) { const o = A.createOscillator(), og = A.createGain(); o.frequency.setValueAtTime(90, n + i * 0.32); o.frequency.exponentialRampToValueAtTime(40, n + i * 0.32 + 0.12); og.gain.setValueAtTime(v * 1.6, n + i * 0.32); og.gain.exponentialRampToValueAtTime(0.0001, n + i * 0.32 + 0.18); o.connect(og).connect(g); o.start(n + i * 0.32); o.stop(n + i * 0.32 + 0.2); }
    else if (k < 0.75) { const len = A.sampleRate * 1.6, b = A.createBuffer(1, len, A.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.5 + 0.5 * Math.sin(i / 900)); const src = A.createBufferSource(), f = A.createBiquadFilter(); src.buffer = b; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 3; g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(v, n + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, n + 1.6); src.connect(f).connect(g); src.start(n); }
    else { const o = A.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, n); o.frequency.linearRampToValueAtTime(52, n + 2.4); const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(v * 0.9, n + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, n + 2.5); o.connect(f).connect(g); o.start(n); o.stop(n + 2.6); }
  };
  let distT = rnd(6, 12);

  // ---------- logic ----------
  const hitWall = (x: number, z: number) => col.blocked(x, z, 1);
  const los = (ax: number, az: number, bx: number, bz: number) => {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.4);
    for (let i = 1; i < n; i++) if (hitWall(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
    return true;
  };
  const cam = ctx.engine.camera, fw = new THREE.Vector3(), tv = new THREE.Vector3();
  const ES = { t: 0, next: 7, watch: 0, blink: 3, life: 0, seen: false };
  let T = 0, dark = 0, shadowT = rnd(20, 35), dying = -1, leaving = -1, stepT = 0;
  const placeEye = () => {
    const p = ctx.player.pos;
    for (let k = 0; k < 40; k++) {
      const a = ctx.player.yaw + rnd(-0.5, 0.5) + (Math.random() < 0.3 ? Math.PI : 0), r = rnd(12, 30);
      let x = p.x - Math.sin(a) * r, z = p.z - Math.cos(a) * r;
      const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
      if (cx < 0 || cz < 0 || cx >= N || cz >= N) continue;
      x = cx * CS + CS / 2; z = cz * CS + CS / 2;
      if (los(p.x, p.z, x, z)) { eye.position.set(x, 1.7, z); eye.visible = true; return true; }
    }
    return false;
  };
  const die = () => {
    if (dying >= 0) return;
    dying = 0;
    cam.getWorldDirection(fw);
    eye.visible = true;
    eye.position.copy(cam.position).addScaledVector(fw, 1.5);
    eye.lookAt(cam.position);
    lids[0].rotation.x = -1.1; lids[1].rotation.x = 1.2;
    pupil.scale.set(0.5, 1, 0.5);
    fear.style.transition = 'opacity .05s';
    fear.style.opacity = '1';
    scream();
    beat();
    ctx.player.frozen = true;
    Save.set('br.eye', true);
  };
  const black = document.createElement('div');
  black.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;transition:opacity .5s;z-index:99;pointer-events:none;display:flex;align-items:center;justify-content:center;color:#a01010;font:700 34px serif;letter-spacing:.2em';
  black.textContent = t('br.seen');
  document.body.append(black);
  // co-op branch: if friends wander the maze with me, the drawn door pulls everyone into the drawing
  let coop = false;
  const goHome = (door: boolean) => {
    if (door && coop) { ctx.flag('br.door', true); ctx.goTo('drawn'); return; }
    if (door) { ctx.flag('br.door', true); ctx.hud.toast(t('br.out'), true, 4500); }
    ctx.goTo('room', { x: 3.2, z: 1.4, yaw: Math.PI / 2 });
  };
  const offCoop = net.onEvent('br.coop', () => { if (leaving < 0) { coop = true; ctx.sfx('door'); leaving = 0; } });

  const sp = cellC(G.start.x, G.start.z);
  const world: World = {
    id: 'backrooms',
    root,
    collision: col,
    spawn: { x: sp.x, z: sp.z, yaw: Math.random() * 6.28, y: 4.5 },
    env: { background: 0x1a1608, fog: { color: 0x7d6c30, density: 0.068 }, envIntensity: 0.2, grade: 'backrooms' },
    music: null,
    dev: { 'Глаз перед тобой': () => { const p = ctx.player.pos; let best = 0, bd = 0; for (let a = 0; a < 8; a++) { const yy = (a / 8) * Math.PI * 2; let d = 0; while (d < 12 && !hitWall(p.x - Math.sin(yy) * d, p.z - Math.cos(yy) * d)) d += 0.5; if (d > bd) { bd = d; best = yy; } } ctx.player.yaw = best; ctx.player.pitch = 0; fw.set(-Math.sin(best), 0, -Math.cos(best)); eye.position.copy(cam.position).addScaledVector(fw, Math.min(bd - 1, 7)); eye.position.y = 1.7; eye.visible = true; ES.life = 12; ES.watch = 0; } },
    ceiling: 1.2,
    interactables: [
      { id: 'brDoor', label: 'br.door', at: D.p.clone().setY(1.1), radius: 1.9, use: () => {
        if (net.online && net.playersIn('backrooms').length > 1) { ctx.hud.toast(t('br.coop'), true, 3000); net.event('br.coop'); return; }
        ctx.sfx('door'); leaving = 0;
      } },
      ...fakeDoors.map((f, i) => ({
        id: 'brFake' + i, label: 'br.door' as const, at: f.at.clone().setY(1.1), radius: 1.9, enabled: () => !f.used,
        use: () => { f.used = true; f.sign.material = new THREE.MeshBasicMaterial({ map: signTex(t('br.noExit')), transparent: true }); ctx.sfx('bad'); ES.next = Math.min(ES.next, ES.t + 1); },
      })),
    ],
    update(dt, time) {
      T += dt;
      const p = ctx.player.pos;
      pl.position.set(p.x, 2.6, p.z);
      // lamps: flicker + dark patches around you after a scare
      dark = Math.max(0, dark - dt * 0.6);
      let dirty = false;
      for (let i = 0; i < lamps.length; i++) {
        const L = lamps[i];
        if (Math.abs(L.x - p.x) > 30 || Math.abs(L.z - p.z) > 30) continue;
        let tg = L.fl ? (Math.sin(time * 23 + L.ph) + Math.sin(time * 7.1 + L.ph * 2) > 1.2 ? 0.2 : 1) : 1;
        if (dark > 0 && Math.hypot(L.x - p.x, L.z - p.z) < dark) tg = 0.05;
        if (Math.abs(tg - L.b) > 0.02) { L.b = tg; lampMesh.setColorAt(i, new THREE.Color(L.b, L.b, L.b * 0.92)); dirty = true; }
      }
      if (dirty) lampMesh.instanceColor!.needsUpdate = true;
      pl.intensity += ((dark > 2 ? 2.5 : 11) - pl.intensity) * Math.min(1, dt * 4);
      if (hum && A) hum.o[1].frequency.value = 120 + Math.sin(time * 0.7) * 0.6;
      // soft footsteps on the carpet
      const mv = ctx.input.move;
      if ((mv.x || mv.y) && ctx.player.onGround && (stepT -= dt) <= 0) { stepT = ctx.input.run ? 0.3 : 0.45; ctx.sfx('step'); }
      dustTick(p, time);
      prints.visible = T > 75;
      if ((distT -= dt) <= 0) { distT = rnd(9, 22); distant(); }
      if (leaving >= 0) {
        leaving += dt;
        fear.replaceChildren(); fear.style.background = '#fff';
        fear.style.opacity = String(Math.min(1, leaving));
        if (leaving > 1.1 && leaving < 50) { leaving = 99; goHome(true); }
        return;
      }
      if (dying >= 0) {
        dying += dt;
        if (dying > 0.9) black.style.opacity = '1';
        if (dying > 2.3 && dying < 50) { dying = 99; goHome(false); }
        return;
      }
      // the eye: appears in sight, creeps closer while unwatched, punishes staring
      ES.t += dt;
      cam.getWorldDirection(fw);
      if (!eye.visible) {
        eyeGlow.intensity = 0;
        if (ES.t > ES.next) { ES.t = 0; if (placeEye()) { ES.life = rnd(9, 16); ES.watch = 0; eyeSnd(); } else ES.next = 3; }
      } else {
        eye.lookAt(cam.position);
        ES.life -= dt;
        const ed = eye.position.distanceTo(cam.position);
        tv.copy(eye.position).sub(cam.position).normalize();
        const vis = los(p.x, p.z, eye.position.x, eye.position.z), watching = vis && fw.dot(tv) > 0.9;
        ES.watch = watching ? ES.watch + dt : Math.max(0, ES.watch - dt * 0.5);
        if (watching && !ES.seen) { ES.seen = true; beat(); }
        ES.blink -= dt;
        const bl = ES.blink < 0 && ES.blink > -0.18 ? 1 : 0;
        if (ES.blink < -0.18) ES.blink = rnd(2.5, 6);
        const op = (1 - bl) * (0.62 + 0.35 * Math.min(1, ES.watch / 2.2));
        lids[0].rotation.x = -op; lids[1].rotation.x = op * 1.1;
        const ps = watching ? 0.55 : 1;
        pupil.scale.x += (ps - pupil.scale.x) * Math.min(1, dt * 3);
        pupil.scale.z = pupil.scale.x; // local Y is the cap's axis: scale across it only
        eyeGlow.position.copy(eye.position).addScaledVector(tv, -1.6);
        eyeGlow.intensity = 2 + 5 * Math.min(1, ES.watch / 2.2);
        if (!watching && vis && ed > 1) { eye.position.addScaledVector(tv, -dt * Math.min(1.3, 0.5 + T / 220)); eye.position.y = 1.7; }
        if (ed < 2.6 || (ES.watch > 2.2 && ed < 5.2)) die();
        else if (ES.watch > 2.2) {
          // stared too long: it blinks away, the lights die around you
          ES.watch = 0;
          dark = 14;
          eye.position.addScaledVector(tv, Math.min(ed - 3, 8));
          beat(); setTimeout(beat, 600);
          fear.style.opacity = '0.9';
          setTimeout(() => (fear.style.opacity = '0'), 300);
        }
        if (dying < 0) fear.style.opacity = String(Math.min(0.95, (ES.watch / 2.2) * 0.95));
        if (ES.life <= 0 || (!vis && ed > 34)) { eye.visible = false; ES.t = 0; ES.next = rnd(6, 14); fear.style.opacity = '0'; }
      }
      // the shadow at the end of the corridor
      if ((shadowT -= dt) <= 0 && !shadow.visible) {
        shadowT = rnd(25, 45);
        for (let k = 0; k < 20; k++) {
          const a = ctx.player.yaw + rnd(-0.4, 0.4), r = rnd(14, 24), x = p.x - Math.sin(a) * r, z = p.z - Math.cos(a) * r;
          if (los(p.x, p.z, x, z) && !hitWall(x, z)) { shadow.position.set(x, 0, z); shadow.visible = true; ctx.sfx('thud'); break; }
        }
      }
      if (shadow.visible) {
        shadow.lookAt(cam.position.x, 0, cam.position.z);
        tv.set(shadow.position.x, 1.2, shadow.position.z).sub(cam.position).normalize();
        if (fw.dot(tv) > 0.97 || shadow.position.distanceTo(cam.position) < 6) { shadow.visible = false; dark = Math.max(dark, 4); }
      }
    },
    dispose() {
      offCoop();
      if (hum && A) { hum.g.gain.setTargetAtTime(0, A.currentTime, 0.1); hum.o.forEach((x) => x.stop(A.currentTime + 0.5)); }
      fear.remove(); cap.remove();
      setTimeout(() => { black.style.transition = 'opacity 1.2s'; black.style.opacity = '0'; setTimeout(() => black.remove(), 1300); }, 300);
      ctx.player.frozen = false;
    },
  };
  return world;
};
export default factory;
