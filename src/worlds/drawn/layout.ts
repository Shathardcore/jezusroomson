/**
 * The drawn world: a child's crayon drawing you can walk in. Meadow (spawn, side games) →
 * river with a ghost bridge → colouring field (left) and eraser ring (right) → hill with the
 * drawn door home. Cut-out cards, sprites and scribbled paper, all unlit.
 */
import * as THREE from 'three';
import { Collision } from '@/engine/Collision';
import { crayonKit, type C } from './art';

export const RIVER = { z0: 12, z1: 16, lane: 1.6 };
export const PLATE_A = { x: 4.5, z: 19 }, PLATE_B = { x: -4.5, z: 9 };
export const FIELD = { x: -14, z: -4, cols: 4, rows: 3, tile: 3 };
export const RING = { x: 14, z: -4, r: 8 };
export const DOOR = { x: 0, z: -26 };
export const BOOTHS = { monopoly: { x: -15, z: 22 }, crocodile: { x: -15, z: 28 }, alias: { x: -9, z: 32 } };
export const BED = { x: 9, z: 31 };
export const EASEL = { x: -14, z: 3.2 };
export const PENCIL = { x: 14, z: 5.6 };

export function buildDrawn() {
  const K = crayonKit(21);
  const { R, scrib, wob, circ, paper, tex, B, S, cut } = K;
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = { x0: -36, z0: -36, x1: 36, z1: 37 };
  const bills: THREE.Object3D[] = []; // cards that turn to the camera

  // ---- sky dome: paper, blue strokes, sun, clouds ----
  const skyT = tex(2048, 1024, (x, w, h) => {
    paper(x, w, h); scrib(x, '#7cc4f2', 0, 0, w, h * 0.86, 3200, 8, 0);
    const sx = w * 0.18, sy = h * 0.2;
    x.fillStyle = '#ffd93b'; x.beginPath(); x.arc(sx, sy, 60, 0, 7); x.fill();
    scrib(x, '#ffb800', sx - 50, sy - 50, 100, 100, 70, 6);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; wob(x, [[sx + Math.cos(a) * 78, sy + Math.sin(a) * 78], [sx + Math.cos(a) * 124, sy + Math.sin(a) * 124]], '#ffb800', 8); }
    x.fillStyle = '#3a2a1a'; x.beginPath(); x.arc(sx - 20, sy - 10, 6, 0, 7); x.arc(sx + 20, sy - 10, 6, 0, 7); x.fill();
    x.strokeStyle = '#3a2a1a'; x.lineWidth = 5; x.beginPath(); x.arc(sx, sy + 8, 24, 0.2, Math.PI - 0.2); x.stroke();
    for (let b = 0; b < 16; b++) { const bx = R(0, w), by = R(h * 0.08, h * 0.42); wob(x, [[bx - 16, by - 7], [bx, by + 5], [bx + 16, by - 7]], '#333', 4); }
    x.fillStyle = '#9fe07a'; x.fillRect(0, h * 0.88, w, h * 0.12); scrib(x, '#5bb544', 0, h * 0.87, w, h * 0.13, 900, 6, -1.3);
  });
  skyT.wrapS = THREE.RepeatWrapping;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2 + 0.15), B(skyT, { side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.position.y = -3;
  sky.renderOrder = -1;
  root.add(sky);
  const cloudT = tex(256, 128, (x, w, h) => {
    for (let k = 0; k < 5; k++) { x.fillStyle = '#fff'; x.beginPath(); x.arc(40 + k * 44, h / 2 + (k % 2 ? -14 : 10), 36, 0, 7); x.fill(); }
    for (let k = 0; k < 5; k++) { x.strokeStyle = '#9bb7d6'; x.lineWidth = 5; x.beginPath(); x.arc(40 + k * 44, h / 2 + (k % 2 ? -14 : 10), 36, Math.PI * 1.05, Math.PI * 1.95); x.stroke(); }
  });
  const clouds: THREE.Sprite[] = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(S(cloudT));
    const a = (i / 9) * Math.PI * 2 + R(-0.2, 0.2), r = R(34, 50);
    s.position.set(Math.cos(a) * r, R(14, 22), Math.sin(a) * r);
    s.scale.set(R(10, 16), R(5, 7), 1);
    s.userData.a = a; s.userData.r = r;
    root.add(s);
    clouds.push(s);
  }

  // ---- ground: grass scribbles on paper ----
  const grassT = tex(512, 512, (x, w, h) => { paper(x, w, h, '#8edb66'); scrib(x, '#5bb544', 0, 0, w, h, 1600, 5, -1.4); scrib(x, '#a8ec7c', 0, 0, w, h, 500, 3, -1.2); }, [22, 22]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), B(grassT));
  ground.rotation.x = -Math.PI / 2;
  root.add(ground);
  // a dirt path from the bed to the door
  const pathT = tex(128, 512, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#e8cf9a'; x.fillRect(16, 0, w - 32, h); scrib(x, '#c9a76a', 16, 0, w - 32, h, 180, 4, -1.5); wob(x, [[16, 0], [16, h]], '#a8844a', 4); wob(x, [[w - 16, 0], [w - 16, h]], '#a8844a', 4); }, [1, 6]);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 58), B(pathT, { transparent: true }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.01, 3);
  root.add(path);

  // ---- river with the ghost bridge ----
  const riverT = tex(512, 128, (x, w, h) => {
    x.fillStyle = '#7cc8ff'; x.fillRect(0, 0, w, h); scrib(x, '#3f8ae0', 0, 0, w, h, 400, 5, 0);
    for (let i = 0; i < 10; i++) { const y = R(10, h - 10), x0 = R(0, w - 80); wob(x, [[x0, y], [x0 + 20, y - 6], [x0 + 40, y], [x0 + 60, y - 6], [x0 + 80, y]], '#ffffff', 3); }
  }, [14, 1]);
  const river = new THREE.Mesh(new THREE.PlaneGeometry(110, RIVER.z1 - RIVER.z0), B(riverT));
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, 0.02, (RIVER.z0 + RIVER.z1) / 2);
  root.add(river);
  col.add(-60, RIVER.z0, -RIVER.lane, RIVER.z1);
  col.add(RIVER.lane, RIVER.z0, 60, RIVER.z1);
  const lane = col.add(-RIVER.lane, RIVER.z0, RIVER.lane, RIVER.z1, Infinity, 'lane');
  const plankT = tex(256, 512, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { const y = i * 56 + 6; x.fillStyle = '#b8783a'; x.fillRect(10, y, w - 20, 46); scrib(x, '#8a5226', 10, y, w - 20, 46, 30, 4, 0); wob(x, [[10, y], [w - 10, y], [w - 10, y + 46], [10, y + 46], [10, y]], '#4a2a10', 4); }
  });
  const bridgeM = cut(plankT);
  bridgeM.transparent = true;
  const bridge = new THREE.Mesh(new THREE.PlaneGeometry(RIVER.lane * 2 + 0.4, RIVER.z1 - RIVER.z0 + 1.2), bridgeM);
  bridge.rotation.x = -Math.PI / 2;
  bridge.position.set(0, 0.06, (RIVER.z0 + RIVER.z1) / 2);
  root.add(bridge);
  // rails: dashed crayon outline while the bridge is only "imagined"
  const ghostT = tex(256, 512, (x, w, h) => { x.clearRect(0, 0, w, h); x.setLineDash([22, 18]); wob(x, [[12, 8], [w - 12, 8], [w - 12, h - 8], [12, h - 8], [12, 8]], '#ffffff', 7); });
  const ghost = new THREE.Mesh(bridge.geometry, B(ghostT, { transparent: true, depthWrite: false }));
  ghost.rotation.x = -Math.PI / 2;
  ghost.position.set(0, 0.05, bridge.position.z);
  root.add(ghost);

  // pressure plates: a big crayon button on each bank
  const plateT = (on: boolean) => tex(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = on ? '#ffd23b' : '#ff7a3b'; x.beginPath(); x.arc(w / 2, h / 2, 110, 0, 7); x.fill();
    scrib(x, on ? '#ffb000' : '#e04a1a', 30, 30, w - 60, h - 60, 120, 6);
    wob(x, circ(w / 2, h / 2, 110), '#3a2a1a', 7);
    x.fillStyle = '#3a2a1a'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(on ? '✓' : '↓', w / 2, h / 2 + 4);
  });
  const plateOff = cut(plateT(false)), plateOn = cut(plateT(true));
  const plates = [PLATE_A, PLATE_B].map((p) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), plateOff);
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, 0.04, p.z);
    root.add(m);
    return m;
  });

  // ---- colouring field ----
  const fw = FIELD.cols * FIELD.tile, fd = FIELD.rows * FIELD.tile;
  const frameT = tex(512, 400, (x, w, h) => { x.clearRect(0, 0, w, h); wob(x, [[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8], [8, 8]], '#3a2a1a', 10); });
  const fieldFrame = new THREE.Mesh(new THREE.PlaneGeometry(fw + 0.6, fd + 0.6), B(frameT, { transparent: true, depthWrite: false }));
  fieldFrame.rotation.x = -Math.PI / 2;
  fieldFrame.position.set(FIELD.x, 0.03, FIELD.z);
  root.add(fieldFrame);
  const tiles: { m: THREE.Mesh; cv: HTMLCanvasElement; t: THREE.CanvasTexture; x: number; z: number }[] = [];
  for (let r = 0; r < FIELD.rows; r++) for (let c = 0; c < FIELD.cols; c++) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.tile - 0.12, FIELD.tile - 0.12), B(t, { transparent: true }));
    m.rotation.x = -Math.PI / 2;
    const x = FIELD.x - fw / 2 + FIELD.tile * (c + 0.5), z = FIELD.z - fd / 2 + FIELD.tile * (r + 0.5);
    m.position.set(x, 0.04, z);
    root.add(m);
    tiles.push({ m, cv, t, x, z });
  }
  /** Redraw one tile: empty outline with the needed crayon dots, or a filled scribble. */
  const drawTile = (i: number, need: string[], fill: string | null) => {
    const T = tiles[i], x = T.cv.getContext('2d')!;
    x.clearRect(0, 0, 128, 128);
    if (fill) {
      x.fillStyle = '#fbf7ec'; x.fillRect(4, 4, 120, 120);
      scrib(x, fill, 6, 6, 116, 116, 140, 7);
    } else {
      x.fillStyle = 'rgba(251,247,236,.85)'; x.fillRect(4, 4, 120, 120);
      need.forEach((c, k) => {
        const cx = need.length > 1 ? 64 + (k ? 20 : -20) : 64;
        x.fillStyle = c; x.beginPath(); x.arc(cx, 64, 18, 0, 7); x.fill();
        wob(x, circ(cx, 64, 18, 16), '#3a2a1a', 3);
      });
      if (need.length > 1) { x.fillStyle = '#3a2a1a'; x.font = 'bold 26px sans-serif'; x.textAlign = 'center'; x.fillText('+', 64, 73); }
    }
    wob(x, [[4, 4], [124, 4], [124, 124], [4, 124], [4, 4]], '#3a2a1a', 4);
    T.t.needsUpdate = true;
  };
  const easelT = tex(256, 320, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    wob(x, [[40, h - 4], [w / 2, 10], [w - 40, h - 4]], '#8a5226', 10);
    x.fillStyle = '#fbf7ec'; x.fillRect(30, 40, w - 60, 170); wob(x, [[30, 40], [w - 30, 40], [w - 30, 210], [30, 210], [30, 40]], '#3a2a1a', 6);
    ['#ff4a4a', '#3f7dff', '#ffd23b', '#3fc85a'].forEach((c, i) => { x.fillStyle = c; x.fillRect(52 + i * 40, 90, 26, 90); wob(x, [[52 + i * 40, 90], [65 + i * 40, 66], [78 + i * 40, 90]], c, 8); });
  });
  const easel = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.0), cut(easelT));
  easel.position.set(EASEL.x, 1.0, EASEL.z);
  root.add(easel);
  bills.push(easel);
  col.addC(EASEL.x, EASEL.z, 0.8, 0.5);

  // ---- eraser ring ----
  const ringT = tex(1024, 1024, (x, w, h) => { x.clearRect(0, 0, w, h); x.setLineDash([40, 26]); wob(x, circ(w / 2, h / 2, w / 2 - 12, 60), '#ff5fa2', 12); });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(RING.r * 2 + 0.4, RING.r * 2 + 0.4), B(ringT, { transparent: true, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(RING.x, 0.03, RING.z);
  root.add(ring);
  const eraser = new THREE.Group();
  const erT = tex(256, 128, (x, w, h) => {
    paper(x, w, h, '#ffb3c8'); scrib(x, '#ff8aa8', 0, 0, w, h, 160, 6);
    x.fillStyle = '#4a8cff'; x.fillRect(w * 0.62, 0, w * 0.38, h); scrib(x, '#2a5ad0', w * 0.62, 0, w * 0.38, h, 60, 5);
    // angry face
    x.fillStyle = '#2a1a1a'; x.beginPath(); x.arc(70, 54, 9, 0, 7); x.arc(122, 54, 9, 0, 7); x.fill();
    wob(x, [[56, 34], [84, 44]], '#2a1a1a', 6); wob(x, [[136, 34], [108, 44]], '#2a1a1a', 6);
    wob(x, [[72, 96], [84, 88], [96, 96], [108, 88], [120, 96]], '#2a1a1a', 5);
  });
  const erM = B(erT);
  const erSide = B(tex(64, 64, (x, w, h) => { paper(x, w, h, '#ffb3c8'); scrib(x, '#ff8aa8', 0, 0, w, h, 40, 5); }));
  const erBox = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 1.3), [erSide, erSide, erSide, erSide, erM, erM]);
  erBox.position.y = 0.65;
  eraser.add(erBox);
  eraser.position.set(RING.x, 0, RING.z);
  root.add(eraser);
  const pencilT = tex(128, 512, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#ffd23b'; x.fillRect(34, 120, 60, 360); scrib(x, '#e0a800', 34, 120, 60, 360, 60, 5, -1.5);
    x.fillStyle = '#f2c79a'; x.beginPath(); x.moveTo(34, 120); x.lineTo(64, 20); x.lineTo(94, 120); x.fill();
    x.fillStyle = '#3a2a1a'; x.beginPath(); x.moveTo(54, 54); x.lineTo(64, 20); x.lineTo(74, 54); x.fill();
    x.fillStyle = '#ff9ab8'; x.fillRect(34, 470, 60, 36);
    wob(x, [[34, 120], [64, 20], [94, 120], [94, 506], [34, 506], [34, 120]], '#3a2a1a', 5);
  });
  const pencil = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 2.8), cut(pencilT));
  pencil.position.set(PENCIL.x, 1.4, PENCIL.z);
  root.add(pencil);
  bills.push(pencil);
  col.addC(PENCIL.x, PENCIL.z, 0.5, 0.5);

  // ---- the door home on a hill ----
  const hillT = tex(1024, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#6cc04a'; x.beginPath(); x.moveTo(0, h); x.quadraticCurveTo(w / 2, -h * 0.7, w, h); x.fill();
    scrib(x, '#4ea83a', 60, 60, w - 120, h - 60, 600, 6, -1.3);
    x.strokeStyle = '#2d6a22'; x.lineWidth = 7; x.beginPath(); x.moveTo(0, h); x.quadraticCurveTo(w / 2, -h * 0.7, w, h); x.stroke();
  });
  const hill = new THREE.Mesh(new THREE.PlaneGeometry(26, 6.5), cut(hillT));
  hill.position.set(DOOR.x, 3.2, DOOR.z - 3);
  root.add(hill);
  const doorG = new THREE.Group();
  doorG.position.set(DOOR.x, 0, DOOR.z);
  root.add(doorG);
  const doorCv = document.createElement('canvas');
  doorCv.width = 256; doorCv.height = 384;
  const doorTex = new THREE.CanvasTexture(doorCv);
  doorTex.colorSpace = THREE.SRGBColorSpace;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.3), B(doorTex, { transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
  door.position.y = 1.65;
  doorG.add(door);
  col.addC(DOOR.x - 1.1, DOOR.z, 0.2, 0.3);
  col.addC(DOOR.x + 1.1, DOOR.z, 0.2, 0.3);
  /** Draw the door: three crayon slots on the lintel fill as pieces come; open = light behind. */
  const drawDoor = (got: number, open: boolean) => {
    const x = doorCv.getContext('2d')!, w = 256, h = 384;
    x.clearRect(0, 0, w, h);
    if (open) {
      const g = x.createRadialGradient(w / 2, h * 0.6, 10, w / 2, h * 0.6, 200);
      g.addColorStop(0, '#fffbe0'); g.addColorStop(1, '#ffd96a');
      x.fillStyle = g; x.fillRect(30, 70, w - 60, h - 74);
      scrib(x, '#ffe9a0', 30, 70, w - 60, h - 74, 80, 5);
    } else {
      x.fillStyle = '#a8683a'; x.fillRect(30, 70, w - 60, h - 74); scrib(x, '#7a4a22', 30, 70, w - 60, h - 74, 90, 6);
      x.fillStyle = '#ffd93b'; x.beginPath(); x.arc(w - 60, h * 0.6, 10, 0, 7); x.fill();
    }
    wob(x, [[30, h - 4], [30, 70], [w - 30, 70], [w - 30, h - 4]], '#3a2a1a', 8);
    ['#ff4a4a', '#3f7dff', '#ffd23b'].forEach((c, i) => {
      const cx = 64 + i * 64;
      if (got & (1 << i)) { x.fillStyle = c; x.beginPath(); x.arc(cx, 34, 22, 0, 7); x.fill(); scrib(x, c, cx - 20, 14, 40, 40, 16, 5); }
      x.setLineDash(got & (1 << i) ? [] : [8, 7]);
      wob(x, circ(cx, 34, 22, 18), '#3a2a1a', 5);
      x.setLineDash([]);
    });
    doorTex.needsUpdate = true;
  };
  drawDoor(0, false);

  // ---- dressing: houses, trees, flowers, a stick-figure family, signs ----
  const houseT = (wall: string, wallD: string) => tex(512, 384, (x, w, h) => {
    paper(x, w, h, '#f6e9d0'); scrib(x, wall, 0, 0, w, h, 900, 8);
    const win = (x0: number, y0: number) => {
      x.fillStyle = '#9fdcff'; x.fillRect(x0, y0, 110, 100); scrib(x, '#6cc0f5', x0, y0, 110, 100, 40, 4);
      wob(x, [[x0, y0], [x0 + 110, y0], [x0 + 110, y0 + 100], [x0, y0 + 100], [x0, y0]], '#3a2a1a', 6);
      wob(x, [[x0 + 55, y0], [x0 + 55, y0 + 100]], '#3a2a1a', 5); wob(x, [[x0, y0 + 50], [x0 + 110, y0 + 50]], '#3a2a1a', 5);
    };
    win(50, 70); win(w - 160, 70);
    x.fillStyle = '#a8683a'; x.fillRect(w / 2 - 50, h - 190, 100, 190); scrib(x, wallD, w / 2 - 50, h - 190, 100, 190, 40, 5);
    wob(x, [[w / 2 - 50, h], [w / 2 - 50, h - 190], [w / 2 + 50, h - 190], [w / 2 + 50, h]], '#3a2a1a', 6);
    wob(x, [[4, 4], [w - 4, 4], [w - 4, h - 4], [4, h - 4], [4, 4]], '#3a2a1a', 8);
  });
  const roofM = B(tex(256, 256, (x, w, h) => { paper(x, w, h, '#b0502c'); scrib(x, '#7a2e16', 0, 0, w, h, 500, 6, 0.2); }));
  const houseMats = [houseT('#ff7a6b', '#7a4a22'), houseT('#7ab8ff', '#4a5a8a'), houseT('#ffd23b', '#a8683a')].map((t) => B(t));
  const house = (x: number, z: number, ry: number, k: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = ry;
    const hb = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 3.2), [roofM, roofM, roofM, roofM, houseMats[k], houseMats[k]]);
    hb.position.y = 1.5; g.add(hb);
    const rf = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 2.9, 2, 4, 1), roofM);
    rf.rotation.y = Math.PI / 4; rf.scale.set(1.15, 1, 0.95); rf.position.y = 4; g.add(rf);
    root.add(g);
    const c = Math.abs(Math.cos(ry)) > 0.7;
    col.addC(x, z, c ? 4 : 3.2, c ? 3.2 : 4);
  };
  house(22, 26, -0.3, 0); house(-24, 8, 0.25, 1); house(25, -20, 0.4, 2); house(-26, -22, -0.2, 0);
  const tT = tex(256, 256, (x, w, h) => {
    x.fillStyle = '#5fc64a'; x.beginPath(); x.arc(w / 2, h / 2, 120, 0, 7); x.fill();
    scrib(x, '#3f9a32', 20, 20, w - 40, h - 40, 180, 6);
    for (let k = 0; k < 7; k++) { x.fillStyle = '#ff4040'; x.beginPath(); x.arc(R(60, 200), R(60, 200), 11, 0, 7); x.fill(); }
    wob(x, circ(w / 2, h / 2, 120), '#2d6a22', 6);
  });
  const trT = tex(64, 256, (x, w, h) => { paper(x, w, h, '#8a5a2e'); scrib(x, '#5a3518', 0, 0, w, h, 80, 5, -1.5); });
  const trunkM = B(trT, { side: THREE.DoubleSide }), crownM = S(tT);
  const tree = (x: number, z: number, s: number) => {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.5 * s, 2 * s), trunkM);
    t.position.set(x, s, z);
    const c = new THREE.Sprite(crownM);
    c.scale.set(2.6 * s, 2.6 * s, 1);
    c.position.set(x, 2.4 * s, z);
    root.add(t, c);
    bills.push(t);
    col.addC(x, z, 0.4 * s, 0.4 * s);
  };
  const keep = (x: number, z: number) =>
    Math.abs(x) < 3 || (z > RIVER.z0 - 2 && z < RIVER.z1 + 2) ||
    (Math.abs(x - FIELD.x) < 9 && Math.abs(z - FIELD.z) < 8) || Math.hypot(x - RING.x, z - RING.z) < RING.r + 2 ||
    Math.hypot(x - DOOR.x, z - DOOR.z) < 6 || Object.values(BOOTHS).some((b) => Math.hypot(x - b.x, z - b.z) < 4) ||
    Math.hypot(x - BED.x, z - BED.z) < 4 || Math.hypot(x - PLATE_A.x, z - PLATE_A.z) < 3 || Math.hypot(x - PLATE_B.x, z - PLATE_B.z) < 3;
  for (let i = 0, n = 0; i < 200 && n < 34; i++) {
    const x = R(-33, 33), z = R(-33, 35);
    if (keep(x, z) || Math.hypot(x, z) < 6) continue;
    tree(x, z, R(1, 1.6)); n++;
  }
  const flT = ['#ff5fa2', '#ffd93b', '#b57cff', '#ff7a3b'].map((c) => tex(64, 96, (x, w, h) => {
    x.strokeStyle = '#3f9a32'; x.lineWidth = 4; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 36); x.stroke();
    x.fillStyle = c;
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; x.beginPath(); x.arc(w / 2 + Math.cos(a) * 12, 28 + Math.sin(a) * 12, 10, 0, 7); x.fill(); }
    x.fillStyle = '#ffe066'; x.beginPath(); x.arc(w / 2, 28, 8, 0, 7); x.fill();
  }));
  const flM = flT.map(S);
  for (let i = 0, n = 0; i < 400 && n < 140; i++) {
    const x = R(-34, 34), z = R(-34, 36);
    if (keep(x, z)) continue;
    const s = new THREE.Sprite(flM[n % 4]);
    s.scale.set(0.36, 0.54, 1);
    s.position.set(x, 0.27, z);
    root.add(s); n++;
  }
  // the stick family waves from the meadow (they are who drew all this)
  const stT = tex(256, 256, (x) => {
    const man = (cx: number, s: number, c: string) => {
      x.strokeStyle = '#222'; x.lineWidth = 5;
      x.beginPath(); x.arc(cx, 60 * s + 40, 22 * s, 0, 7); x.stroke();
      x.beginPath();
      x.moveTo(cx, 82 * s + 40); x.lineTo(cx, 150 * s + 40);
      x.moveTo(cx - 30 * s, 110 * s + 40); x.lineTo(cx + 30 * s, 80 * s + 40);
      x.moveTo(cx, 150 * s + 40); x.lineTo(cx - 20 * s, 200 * s + 40);
      x.moveTo(cx, 150 * s + 40); x.lineTo(cx + 20 * s, 200 * s + 40);
      x.stroke();
      x.fillStyle = c; x.beginPath(); x.moveTo(cx - 18 * s, 90 * s + 40); x.lineTo(cx + 18 * s, 90 * s + 40); x.lineTo(cx + 26 * s, 150 * s + 40); x.lineTo(cx - 26 * s, 150 * s + 40); x.closePath(); x.fill();
    };
    man(70, 0.9, '#ff5fa2'); man(150, 1, '#4a8cff'); man(215, 0.6, '#3fc85a');
  });
  const fam = new THREE.Sprite(S(stT));
  fam.scale.set(2.4, 2.4, 1);
  fam.position.set(-5, 1.2, 33);
  root.add(fam);

  // the bed you woke up on (giving up = wake in the room)
  const bedT = tex(256, 160, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#8a5a2e'; x.fillRect(10, 30, 24, 120); x.fillRect(w - 34, 60, 24, 90);
    x.fillStyle = '#4a8cff'; x.fillRect(30, 80, w - 60, 46); scrib(x, '#2a5ad0', 30, 80, w - 60, 46, 60, 5);
    x.fillStyle = '#fff'; x.fillRect(36, 62, 60, 26); wob(x, [[36, 62], [96, 62], [96, 88], [36, 88], [36, 62]], '#3a2a1a', 4);
    wob(x, [[22, 150], [22, 30]], '#3a2a1a', 5); wob(x, [[w - 22, 150], [w - 22, 60]], '#3a2a1a', 5); wob(x, [[30, 126], [w - 30, 126]], '#3a2a1a', 5);
    x.fillStyle = '#3a2a1a'; x.font = 'bold 30px sans-serif'; x.fillText('Z z', 120, 50);
  });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), cut(bedT));
  bed.position.set(BED.x, 0.8, BED.z);
  root.add(bed);
  bills.push(bed);
  col.addC(BED.x, BED.z, 2, 0.8, 0.7);

  // side-game booths: a little drawn table under a sign
  const boothT = (title: string, c: string) => tex(256, 320, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#fbf7ec'; x.fillRect(16, 10, w - 32, 110); scrib(x, c, 16, 10, w - 32, 110, 26, 5);
    wob(x, [[16, 10], [w - 16, 10], [w - 16, 120], [16, 120], [16, 10]], '#3a2a1a', 6);
    x.fillStyle = '#2a1a10'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let fs = 40; x.font = `bold ${fs}px sans-serif`;
    while (x.measureText(title).width > w - 50 && fs > 18) x.font = `bold ${--fs}px sans-serif`;
    x.fillText(title, w / 2, 66);
    wob(x, [[w / 2, 120], [w / 2, 200]], '#8a5226', 8);
    x.fillStyle = '#c98a4a'; x.fillRect(20, 200, w - 40, 30); scrib(x, '#a8683a', 20, 200, w - 40, 30, 30, 5, 0);
    wob(x, [[40, 230], [40, h - 6]], '#8a5226', 8); wob(x, [[w - 40, 230], [w - 40, h - 6]], '#8a5226', 8);
  });
  const booth = (at: { x: number; z: number }, title: string, c: string) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.75), cut(boothT(title, c)));
    m.position.set(at.x, 1.38, at.z);
    root.add(m);
    bills.push(m);
    col.addC(at.x, at.z, 1.6, 0.6, 0.85);
    return m;
  };

  return {
    root, col, lane, bridge, bridgeM, ghost, plates, plateOn, plateOff, tiles, drawTile, eraser, erBox, door, drawDoor, booth, bills, clouds, riverT,
  };
}
export type Drawn = ReturnType<typeof buildDrawn>;
export type { C };
