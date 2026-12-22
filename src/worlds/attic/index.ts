/**
 * Attic: the Dealer (Барыга) holds court in a velvet throne at a padded card table under the roof
 * beams. 21 (3 wins → netherite scrap) and «Чаепитие» at the same table. Hatch → room.
 * Everyone seated at a game is shown sitting on the chairs; played trick cards slam onto the felt.
 */
import * as THREE from 'three';
import { giveTape } from '@/game/tapes';
import { Save } from '@/engine/Save';
import { box, canvasTex, cyl, glow, mat, noiseTex, softPoints, sphere, woodPlanks } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { t } from '@/i18n';
import { Avatar } from '@/game/Avatar';
import { candles, jarShelf, ringRug } from '@/game/props/den';
import { chair, chips, cobweb, crate, garland, gramophone, hangingLamp, neonSign, painting, sheetChair, throne, trunk } from '@/game/props/furniture';
import type { EvStart } from '@/game/events';
import type { World, WorldFactory } from '@/game/types';
import { blackjackSurface } from '@/minigames/blackjack';
import { CHAIRS, seatXZ, T21Table, twentyOne } from '@/minigames/twentyone';
import { drawFelt } from '@/minigames/twentyone/felt';
import { TrickFx } from '@/minigames/twentyone/fx';
import type { TrickId } from '@/minigames/twentyone/rules';
import { TeaTable, teaParty } from '@/minigames/tea';
import { TeaFx } from '@/minigames/tea/fx';

const TOP = 0.8; // table top
const DEALER: [number, number] = [0, -1.5];
const CHAIR_OUT = 1.04; // chairs sit a little behind the seat spot

const factory: WorldFactory = (ctx) => {
  const root = new THREE.Group();
  const P = { parent: root };
  const floorT = woodPlanks('#6a4d3d', 9, 4);
  floorT.repeat.set(2, 1.5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), mat(0xffffff, { map: floorT, roughness: 0.7 }, false));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  // pitched roof: knee walls 1.2 m at z = ±2.7, ridge at 3.8 m along x
  const roofT = woodPlanks('#4a3428', 14, 6);
  roofT.repeat.set(1, 3);
  const roofM = mat(0xffffff, { map: roofT, roughness: 0.85, side: THREE.DoubleSide }, false);
  const EAVE = 2.7, KNEE = 1.2, RIDGE = 3.8;
  const slope = Math.hypot(EAVE, RIDGE - KNEE), ang = Math.atan2(EAVE, RIDGE - KNEE);
  const roofY = (z: number) => KNEE + ((EAVE - Math.abs(z)) / EAVE) * (RIDGE - KNEE);
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(8, slope + 0.1), roofM);
    r.position.set(0, (KNEE + RIDGE) / 2, (s * EAVE) / 2);
    r.rotation.x = -s * ang;
    r.receiveShadow = true;
    root.add(r);
  }
  const gableM = mat(0xffffff, { map: noiseTex('#3a2c3f', 0.1, 4), roughness: 0.95, side: THREE.DoubleSide }, false);
  for (const s of [-1, 1]) box(8, KNEE, 0.1, gableM, { ...P, y: KNEE / 2, z: s * (EAVE + 0.05) });
  const gable = new THREE.Shape();
  gable.moveTo(-EAVE, 0); gable.lineTo(EAVE, 0); gable.lineTo(EAVE, KNEE); gable.lineTo(0, RIDGE); gable.lineTo(-EAVE, KNEE);
  for (const s of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.ShapeGeometry(gable), gableM);
    g.position.x = s * 4;
    g.rotation.y = Math.PI / 2;
    root.add(g);
  }
  // round window with moonlight, a frame and a cross
  const win = new THREE.Mesh(new THREE.CircleGeometry(0.45, 32), new THREE.MeshBasicMaterial({ color: 0x9fb4ff, toneMapped: false }));
  win.position.set(3.98, 2.2, 0);
  win.rotation.y = -Math.PI / 2;
  root.add(win);
  const beam = mat(0x5a3a22, { roughness: 0.7 });
  const winFrame = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.045, 10, 40), beam);
  winFrame.position.set(3.96, 2.2, 0);
  winFrame.rotation.y = -Math.PI / 2;
  root.add(winFrame);
  box(0.03, 0.9, 0.04, beam, { ...P, x: 3.95, y: 2.2, shadow: false });
  box(0.03, 0.04, 0.9, beam, { ...P, x: 3.95, y: 2.2, shadow: false });
  const moon = new THREE.SpotLight(0x9fb4ff, 25, 12, 0.5, 0.6, 1.5);
  moon.position.set(3.9, 2.2, 0);
  moon.target.position.set(-1, 0, 0.5);
  moon.castShadow = true;
  root.add(moon, moon.target);
  // dust drifting in the moonbeam
  const dustN = 140, dustP = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) { const k = Math.random(); dustP.set([3.8 - k * 3.6, 2.2 - k * 1.6 + (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * (0.6 + k * 1.2)], i * 3); }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustP, 3));
  const dot = canvasTex(32, 32, (c) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); });
  const dust = softPoints(dustGeo, { map: dot, color: 0xb8c8ff, size: 0.012, opacity: 0.55, maxPx: 4 });
  root.add(dust);

  // ---- beams: ridge, collar ties, rafters along both slopes, knee-wall plate ----
  box(8, 0.25, 0.25, beam, { ...P, y: RIDGE - 0.2 });
  for (const x of [-2.6, 0, 2.6]) box(0.2, 0.2, 2.3, beam, { ...P, x, y: 2.6 });
  const rafter = mat(0x4e321e, { roughness: 0.75 });
  for (const s of [-1, 1]) {
    const mid = new THREE.Vector3(0, (KNEE + RIDGE) / 2 - Math.sin(ang) * 0.08, (s * EAVE) / 2 - s * Math.cos(ang) * 0.08);
    for (let x = -3.9; x <= 3.95; x += 1.3) box(0.12, slope, 0.14, rafter, { ...P, x, y: mid.y, z: mid.z, rx: -s * ang });
    box(8, 0.14, 0.14, rafter, { ...P, y: KNEE + 0.07, z: s * (EAVE - 0.07) });
  }

  // ---- lights: a green enamel lamp over the table, a bare bulb by the hatch, fairy garlands ----
  const lamp = hangingLamp(0x1f4a34, 0.5, 26);
  lamp.g.position.set(0, 2.5, 0.15);
  root.add(lamp.g);
  const warm = new THREE.PointLight(0xffd39a, 3.5, 8, 1.6);
  warm.position.set(2.6, 2.1, 1.0);
  root.add(warm);
  cyl(0.008, 0.008, 0.3, mat(0x111111), { ...P, x: 2.6, y: 2.35, z: 1.0, shadow: false }, 6);
  sphere(0.06, glow(0xffd39a, 3), { ...P, x: 2.6, y: 2.18, z: 1.0, shadow: false }, 12);
  root.add(new THREE.HemisphereLight(0x9a88b4, 0x3a2418, 0.55));
  const bulbs = [
    ...garland(root, new THREE.Vector3(-3.9, RIDGE - 0.35, 0.16), new THREE.Vector3(3.9, RIDGE - 0.35, 0.16), 22, 0.18),
    ...garland(root, new THREE.Vector3(-2.6, 2.48, -1.1), new THREE.Vector3(2.6, 2.48, -1.1), 14, 0.28),
    ...garland(root, new THREE.Vector3(-2.6, 2.48, 1.1), new THREE.Vector3(2.6, 2.48, 1.1), 14, 0.28),
  ];
  // neon behind the dealer, on the slope either side of the throne
  const neons = [neonSign('21', '#ff3a7a', 0.9, 0.5, '800 150px Georgia, serif'), neonSign('♠ ♥', '#5be3ff', 0.9, 0.42, '700 120px Georgia, serif')];
  neons.forEach((n, i) => {
    n.g.position.set(i ? 1.55 : -1.55, 1.58, -1.95);
    n.g.rotation.x = -0.15;
    n.light.intensity = 2.5;
    root.add(n.g);
  });

  // ---- cosy clutter ----
  const rug = ringRug(['#2a4a6a', '#c8a04a', '#1a3048', '#e0c890'], 2.5, 1.9);
  rug.position.y = 0.012;
  root.add(rug);
  const shelf = jarShelf(2);
  shelf.position.set(-3.82, 0, 0.6);
  shelf.rotation.y = Math.PI / 2;
  root.add(shelf);
  const c1 = crate(0.8, 0.6, 0.8, 'ТУЗ', 0); c1.position.set(-3, 0, -1.9); root.add(c1);
  const c2 = crate(0.7, 0.5, 0.7, '', 1); c2.position.set(-2.9, 0.6, -1.8); c2.rotation.y = 0.3; root.add(c2);
  const c3 = crate(0.9, 0.7, 0.9, '21', 2); c3.position.set(3, 0, -1.8); root.add(c3);
  cyl(0.35, 0.35, 0.9, mat(0x6a4a30), { ...P, x: 3.1, y: 0.45, z: 1.8 }, 20); // barrel
  for (const y of [0.15, 0.75]) { const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.015, 6, 32), mat(0x2a2a2a, { metalness: 0.6 })); hoop.rotation.x = Math.PI / 2; hoop.position.set(3.1, y, 1.8); root.add(hoop); }
  const tr = trunk(0x3a2a4a, 0); tr.position.set(-2.95, 0, 1.85); tr.rotation.y = 0.15; root.add(tr);
  // books on the trunk
  for (let i = 0; i < 4; i++) box(0.24 - i * 0.02, 0.05, 0.17, mat([0x8a2a2a, 0x2a4a6a, 0x6a5a2a, 0x3a6a4a][i], { roughness: 0.8 }), { ...P, x: -2.95 + Math.sin(i) * 0.03, y: 0.7 + i * 0.05, z: 1.85, ry: i * 0.4 }, 0.005);
  const sc = sheetChair(); sc.position.set(-1.9, 0, -2.05); sc.rotation.y = 0.5; root.add(sc);
  const gramo = gramophone(); gramo.position.set(1.9, 0.5, -2.05); gramo.rotation.y = -0.4; root.add(gramo);
  const gTable = crate(0.55, 0.5, 0.5, '', 1); gTable.position.set(1.9, 0, -2.05); gTable.rotation.y = -0.4; root.add(gTable);
  const pic1 = painting(0.55, 0.7, 0xc8a050, (c, w, h) => {
    // the Dealer's cat in a top hat — the attic's own portrait
    c.fillStyle = '#2a1a3a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e09a4a'; c.beginPath(); c.ellipse(w / 2, h * 0.62, w * 0.3, h * 0.22, 0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(w * 0.24, h * 0.5); c.lineTo(w * 0.3, h * 0.33); c.lineTo(w * 0.42, h * 0.45); c.fill();
    c.beginPath(); c.moveTo(w * 0.76, h * 0.5); c.lineTo(w * 0.7, h * 0.33); c.lineTo(w * 0.58, h * 0.45); c.fill();
    c.fillStyle = '#111'; c.fillRect(w * 0.32, h * 0.12, w * 0.36, h * 0.24); c.fillRect(w * 0.24, h * 0.34, w * 0.52, h * 0.04);
    c.fillStyle = '#b0202e'; c.fillRect(w * 0.32, h * 0.3, w * 0.36, h * 0.04);
    c.fillStyle = '#5be3a8'; c.beginPath(); c.arc(w * 0.4, h * 0.6, 7, 0, 7); c.arc(w * 0.6, h * 0.6, 7, 0, 7); c.fill();
    c.fillStyle = '#111'; c.fillRect(w * 0.395, h * 0.57, 3, 16); c.fillRect(w * 0.595, h * 0.57, 3, 16);
  });
  pic1.position.set(-1.1, 0.42, 2.58); pic1.rotation.set(-0.12, Math.PI, 0); root.add(pic1);
  const pic2 = painting(0.7, 0.5, 0x8a6a3a, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1a2a5a'); g.addColorStop(1, '#5a2a5a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f6eccc'; c.beginPath(); c.arc(w * 0.75, h * 0.3, 16, 0, 7); c.fill();
    c.fillStyle = '#0d0a1a'; c.beginPath(); c.moveTo(0, h); c.lineTo(w * 0.3, h * 0.55); c.lineTo(w * 0.5, h * 0.75); c.lineTo(w * 0.7, h * 0.5); c.lineTo(w, h * 0.8); c.lineTo(w, h); c.fill();
  });
  pic2.position.set(1.4, 0.36, 2.6); pic2.rotation.set(-0.15, Math.PI + 0.1, 0); root.add(pic2);
  // cobwebs in the corners where the gables meet the slopes and the ridge
  for (const [x, z] of [[-3.97, -2.35], [-3.97, 2.35], [3.97, -2.35], [3.97, 2.35]] as const) {
    const w = cobweb(0.75);
    w.position.set(x, roofY(z) + 0.05, z);
    w.rotation.y = Math.atan2(Math.sign(z), -Math.sign(x)); // diagonal across the corner, opening into the room
    root.add(w);
  }
  for (const x of [-3.97, 3.97]) { const w = cobweb(0.6); w.position.set(x, RIDGE - 0.15, 0.1); w.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; root.add(w); }
  const flicker = candles(root, [[-3, 1.1, -1.8], [3.3, 0.7, -2.05], [-2.75, 0.9, 1.75]]);

  // ---- the card table: padded rim, wooden apron, pedestal on claw feet ----
  const felt = mat(0x1d5a3a, { roughness: 0.95 });
  const wood = mat(0x4a2418, { roughness: 0.4, metalness: 0.1 });
  const leather = mat(0x5a1424, { roughness: 0.45, metalness: 0.05 });
  const gold = mat(0xd9b05a, { metalness: 0.85, roughness: 0.3 });
  cyl(1.2, 1.2, 0.05, felt, { ...P, y: TOP - 0.025 }, 64);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.085, 14, 72), leather);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = TOP + 0.01;
  rim.castShadow = rim.receiveShadow = true;
  root.add(rim);
  const inlay = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.012, 6, 72), gold);
  inlay.rotation.x = Math.PI / 2;
  inlay.position.y = TOP + 0.002;
  root.add(inlay);
  cyl(1.22, 1.18, 0.05, wood, { ...P, y: TOP - 0.05 }, 64); // apron
  cyl(0.16, 0.24, TOP - 0.2, wood, { ...P, y: (TOP - 0.2) / 2 + 0.06 }, 20);
  cyl(0.24, 0.16, 0.08, gold, { ...P, y: TOP - 0.18 }, 20);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    box(0.62, 0.08, 0.12, wood, { ...P, x: Math.cos(a) * 0.3, y: 0.06, z: Math.sin(a) * 0.3, ry: -a }, 0.03);
    sphere(0.06, gold, { ...P, x: Math.cos(a) * 0.6, y: 0.06, z: Math.sin(a) * 0.6 }, 10);
  }
  const surf = blackjackSurface();
  surf.mesh.position.set(0, TOP + 0.003, 0.05);
  root.add(surf.mesh);
  // the Dealer's kit: chip stacks, the deck, a candle-free ashtray of a lamp light
  for (const [x, z, n, s] of [[-0.55, -0.82, 9, 1], [-0.42, -0.9, 6, 2], [0.5, -0.86, 12, 3], [0.62, -0.75, 7, 4]] as const) { const c = chips([0xb0202e, 0x1a1a22, 0xf2ead6, 0x2a6a4a, 0xd9b05a], n, s); c.position.set(x, TOP, z); root.add(c); }
  const deckM = new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTex(64, 90, (c) => { c.fillStyle = '#5a1222'; c.fillRect(0, 0, 64, 90); c.strokeStyle = '#d9b05a'; c.lineWidth = 3; c.strokeRect(6, 6, 52, 78); }) });
  box(0.13, 0.05, 0.18, [mat(0xf2ead6), mat(0xf2ead6), deckM, mat(0xf2ead6), mat(0xf2ead6), mat(0xf2ead6)], { ...P, x: 0.25, y: TOP + 0.025, z: -0.95, ry: 0.2 });
  // player chairs on the near side
  const chairWood = mat(0x3a1c12, { roughness: 0.5, metalness: 0.05 });
  const chairPad = mat(0x6a2a5a, { roughness: 0.9 });
  for (const [x, z] of CHAIRS) {
    const ch = chair(chairWood, chairPad, 0.48);
    ch.position.set(x * CHAIR_OUT, 0, z * CHAIR_OUT);
    ch.rotation.y = Math.atan2(-x, -z); // face the table centre
    root.add(ch);
    const st = chips([0xb0202e, 0xf2ead6, 0x2a6a4a], 5, (x * 10) | 0);
    const k = 0.98 / Math.hypot(x, z);
    st.position.set(x * k + (x ? 0 : 0.22), TOP, z * k);
    root.add(st);
  }

  // ---- the Dealer on his throne, hands on the felt ----
  const th = throne(mat(0x4a1a5a, { roughness: 0.85 }), wood, gold);
  th.position.set(DEALER[0], 0.1, DEALER[1] - 0.12);
  root.add(th);
  // a low dais under the throne, gold-edged
  box(1.1, 0.1, 0.95, mat(0x2a1020, { roughness: 0.6 }), { ...P, x: DEALER[0], y: 0.05, z: DEALER[1] - 0.2 }, 0.02);
  box(1.12, 0.02, 0.97, gold, { ...P, x: DEALER[0], y: 0.1, z: DEALER[1] - 0.2, shadow: false });
  const dealer = new Avatar({ id: 'dealer', name: '', shirt: 0x1a1a22, pants: 0x1a1a22, skin: 0xe0b090, hair: 0x6a1a2a, shoes: 0x111111, hat: 'tophat', hatColor: 0x16121c, top: 'jacket', trim: 0xd9b05a, acc: 'bowtie', accColor: 0xb0202e });
  dealer.root.position.set(DEALER[0], 0.11, DEALER[1]);
  dealer.root.scale.setScalar(1.15);
  dealer.root.rotation.y = Math.PI;
  dealer.sit(true);
  dealer.state.pose = 'deal';
  root.add(dealer.root);
  // hatch down
  box(1, 0.04, 0.8, mat(0x5a4636, { roughness: 0.6 }), { ...P, x: 0.8, y: 0.02, z: 1.95 }, 0.01);
  box(0.08, 0.02, 0.5, mat(0x2a2a2a, { metalness: 0.7 }), { ...P, x: 1.2, y: 0.045, z: 1.95, shadow: false });

  // «Двадцать одно»: shared table state, mirrored on the felt for everyone in the attic
  const table = new T21Table(ctx, 'attic', t('t21.dealer'));
  const feltC = surf.canvas.getContext('2d')!;
  const fx = new TrickFx(ctx, root, TOP + 0.02);
  fx.onImpact = () => { lamp.g.userData.kick = 1; };
  const edge = (i: number) => { const [x, z] = seatXZ(i, [0, -1.25]); const v = new THREE.Vector3(x, TOP, z); const r = Math.hypot(x, z) || 1; return v.multiplyScalar(0.95 / r).setY(TOP); };
  let lastRev = -1;
  const offFelt = table.onChange((st) => {
    drawFelt(feltC, st);
    surf.tex.needsUpdate = true;
    if (!st) return;
    const last = st.log[st.log.length - 1];
    if (lastRev >= 0 && st.rev !== lastRev && last?.k === 'r.trick' && last.v && typeof last.v.s === 'number') {
      const by = last.v.s, to = typeof last.v.d === 'number' && last.v.d >= 0 ? last.v.d : -1;
      fx.play(last.v.t as TrickId, edge(by), to >= 0 ? edge(to) : null);
      if (by === 0) dealer.slam(true);
    }
    // the Dealer knocks the table when he takes a round
    if (lastRev >= 0 && st.rev !== lastRev && st.phase === 'reveal' && st.winners.includes(0)) dealer.slam(false);
    lastRev = st.rev;
  });
  drawFelt(feltC, table.state);
  lastRev = table.state?.rev ?? 0;
  surf.tex.needsUpdate = true;

  // «Чаепитие»: a tea set on the crate by the dealer
  const porcelain = mat(0xf0e6d4, { roughness: 0.35 });
  const pot = sphere(0.13, porcelain, { ...P, x: 2.8, y: 0.81, z: -1.65 }, 16);
  pot.scale.y = 0.85;
  cyl(0.02, 0.035, 0.16, porcelain, { ...P, x: 2.93, y: 0.85, z: -1.65, rz: -0.9 }, 8);
  sphere(0.05, porcelain, { ...P, x: 2.8, y: 0.92, z: -1.65 }, 10);
  for (const [x, z] of [[3.05, -1.45], [2.65, -1.4], [3.12, -1.75]]) cyl(0.04, 0.03, 0.06, porcelain, { ...P, x, y: 0.73, z }, 10);
  const tea = new TeaTable(ctx, 'attic', t('t21.dealer'));
  const teaFx = new TeaFx(ctx, root, TOP + 0.005, edge);
  let lastTeaEv = tea.state?.ev?.n ?? 0, lastTeaLast = tea.state?.last?.n ?? 0;
  const offTea = tea.onChange((st) => {
    const ev = st?.ev, last = st?.last;
    teaFx.sync(st);
    // the Dealer slams a jar down / reacts to a bitter cup like he does in 21
    if (ev && ev.by === 0 && ev.n !== lastTeaEv) dealer.slam(true);
    if (last && last.who === 0 && last.bitter && last.n !== lastTeaLast) dealer.slam(false);
    lastTeaEv = ev?.n ?? 0; lastTeaLast = last?.n ?? 0;
  });
  teaFx.sync(tea.state);

  // other players seated at either game are drawn sitting on their chair
  const seatedIds = new Set<string>();
  const seatOf = (id: string): number => {
    const a = table.state?.phase !== 'over' ? table.state?.seats.findIndex((s) => s.id === id && !s.out) ?? -1 : -1;
    if (a > 0) return a;
    const b = tea.state && tea.state.phase !== 'over' ? tea.state.seats.findIndex((s) => s.id === id && !s.out) : -1;
    return b > 0 ? b : -1;
  };
  ctx.net.setPlacer((id, _mount, r) => {
    const i = seatOf(id);
    const av = ctx.net.others('attic').find((o) => o.id === id)?.avatar;
    if (i > 0) {
      const [x, z] = CHAIRS[(i - 1) % CHAIRS.length];
      r.position.set(x * CHAIR_OUT, 0, z * CHAIR_OUT);
      r.rotation.y = Math.atan2(x, z);
      if (av && !seatedIds.has(id)) { av.sit(true); av.state.pose = 'deal'; seatedIds.add(id); }
    } else if (seatedIds.has(id)) {
      seatedIds.delete(id);
      if (av) { av.sit(false); av.state.pose = null; }
    }
  });

  const col = new Collision();
  col.bounds = { x0: -3.8, z0: -2.0, x1: 3.8, z1: 2.0 };
  col.addC(0, 0, 2.5, 2.5);
  col.addC(0, -1.75, 1.0, 0.9);
  col.addC(-3, -1.9, 0.9, 0.9);
  col.addC(3, -1.8, 1, 1);
  col.addC(3.1, 1.8, 0.8, 0.8);
  col.addC(-2.95, 1.85, 1.0, 0.7);
  col.addC(-1.9, -2.05, 0.9, 0.9);
  col.addC(1.9, -2.05, 0.7, 0.7);

  // both tables start from the common lobby (game/events.ts); alone you just sit down
  const scrap = () => { if (!ctx.items.has('hammer') && ctx.items.give('scrap')) ctx.hud.toast(t('at.scrap'), true, 5000); };
  const play21 = (e?: EvStart) => ctx.startMinigame(twentyOne(ctx, table, () => { if (Save.get('rec.t21.wins', 0) >= 3) giveTape(ctx, 'attic'); scrap(); }, undefined, e));
  const playTea = (e?: EvStart) => ctx.startMinigame(teaParty(ctx, tea, scrap, undefined, e));
  const busy = (st: { phase: string; seats: { id: string; bot: boolean; out?: boolean }[] } | null) => !!st && st.phase !== 'over' && st.seats.some((s) => !s.bot && !s.out && s.id !== ctx.net.myId);
  const offPlay = [ctx.events.on('t21', play21), ctx.events.on('tea', playTea)];

  let kick = 0;
  const world: World = {
    id: 'attic',
    root,
    collision: col,
    spawn: { x: 0.8, z: 1.75, yaw: 0 },
    env: { background: 0x1a1426, fog: { color: 0x1a1426, density: 0.02 }, envIntensity: 0.3 },
    interactables: [
      {
        id: 'bj', label: () => t('it.t21') + (ctx.items.has('scrap') || ctx.items.has('hammer') ? ' ✓' : ''), at: new THREE.Vector3(0, 0.95, 0), radius: 2.5,
        use: () => (busy(table.state) ? play21() : ctx.events.play('t21')),
      },
      {
        id: 'tea', label: () => t('it.tea') + (ctx.flag('ach.tea') ? ' ✓' : ''), at: new THREE.Vector3(2.85, 0.85, -1.6), radius: 1.6,
        use: () => (busy(tea.state) ? playTea() : ctx.events.play('tea')),
      },
      { id: 'hatch', label: 'it.down', at: new THREE.Vector3(0.8, 0.05, 1.95), radius: 1.2, use: () => ctx.goTo('room', { x: 0.8, z: 1.2, yaw: Math.PI }) },
    ],
    ceiling: 1.6,
    update(dt, time) {
      table.update(dt);
      tea.update(dt);
      dealer.update(dt);
      fx.update(dt);
      teaFx.update(dt);
      flicker(time);
      // the lamp swings when a card is slapped down
      if (lamp.g.userData.kick) { kick = 1; lamp.g.userData.kick = 0; }
      kick = Math.max(0, kick - dt * 0.6);
      lamp.g.rotation.z = Math.sin(time * 5.2) * 0.06 * kick + Math.sin(time * 0.7) * 0.008;
      lamp.g.rotation.x = Math.cos(time * 4.1) * 0.04 * kick;
      bulbs.forEach((b, i) => { (b.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.6 + Math.sin(time * 1.6 + i * 1.3) * 1.4; });
      neons[0].light.intensity = 2.5 + (Math.random() < 0.006 ? -2.2 : Math.sin(time * 8) * 0.2);
      neons[0].mat.opacity = neons[0].light.intensity < 1 ? 0.35 : 1;
      const p = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < dustN; i++) p.setY(i, p.getY(i) + Math.sin(time * 0.6 + i) * dt * 0.03);
      p.needsUpdate = true;
    },
    ambient(dt, time) {
      dealer.update(dt);
      flicker(time);
    },
    dispose() {
      ctx.net.setPlacer(null);
      dealer.dispose();
      offFelt();
      offTea();
      teaFx.dispose();
      offPlay.forEach((f) => f());
      fx.dispose();
      table.dispose();
      tea.dispose();
      dustGeo.dispose();
    },
  };
  return world;
};
export default factory;
