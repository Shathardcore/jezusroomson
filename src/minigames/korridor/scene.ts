/**
 * «Которидор» stage: a torch-lit stone corridor that scrolls towards the camera, instanced dog
 * packs, the cat squad, shots / beams / lightning, rolling boulders, chests and the stage boss.
 * Reads a Sim each frame; owns every GPU resource and frees them in dispose().
 */
import * as THREE from 'three';
import { canvasTex, rng } from '@/engine/build';
import { COOP_COL } from '@/game/coop';
import { FAR, HW, LINE, LW, SCR, type Dog, type Sim } from './sim';

const DOGCAP = 250, BOLTCAP = 320, COINCAP = 120, BONECAP = 90, PCAP = 700;
const THEMES = [
  { bg: 0x07040c, he: 0x9a7aff, fl: 0xffa040, li: 0xff9040 },
  { bg: 0x03121a, he: 0x5ad0ff, fl: 0x6affd8, li: 0x40ffc8 },
  { bg: 0x170405, he: 0xff6a5a, fl: 0xff4a20, li: 0xff4a2a },
];
const v0 = (playing: boolean, dt: number, s: Sim) => (playing ? dt * SCR * (s.dropping ? 1.5 : 1) : 0);
const O = new THREE.Object3D(), C = new THREE.Color(), ZM = new THREE.Matrix4().makeScale(0, 0, 0);

function stones(base: string, rx: number, ry: number, seed: number): THREE.CanvasTexture {
  const r = rng(seed);
  const t = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++) for (let k = 0; k < 4; k++) {
      const o = (row % 2) * w / 8;
      x.fillStyle = `hsl(270,12%,${12 + r() * 12}%)`;
      x.fillRect(o + k * w / 4 + 2, row * h / 8 + 2, w / 4 - 4, h / 8 - 4);
    }
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.2})`; x.fillRect(r() * w, r() * h, 2, 2); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}
function inst(geo: THREE.BufferGeometry, m: THREE.Material, n: number, root: THREE.Object3D, color = false): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, m, n);
  im.frustumCulled = false;
  for (let i = 0; i < n; i++) im.setMatrixAt(i, ZM);
  if (color) for (let i = 0; i < n; i++) im.setColorAt(i, C.setHex(0xffffff));
  root.add(im);
  return im;
}
/**
 * A cat of the squad. It faces the camera (the dogs come from behind it) and fights with its tail:
 * the tail swings out and up beside its shoulder and holds the weapon, so every shot visibly starts there.
 * side = which shoulder (+1 right, -1 left), so kittens on the left keep their tails outside.
 */
interface CatRig { root: THREE.Group; tail: THREE.Group; tip: THREE.Object3D; claw: THREE.Object3D; yarn: THREE.Object3D; laser: THREE.Object3D; glow: THREE.Mesh; glowM: THREE.MeshBasicMaterial; fur: THREE.MeshStandardMaterial }
function mkCat(col: number, s: number, belly: number, side = 1): CatRig {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 });
  const wm = new THREE.MeshStandardMaterial({ color: belly, roughness: 0.75 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x14101c }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const iris = new THREE.MeshBasicMaterial({ color: 0x7affb0 }), pink = new THREE.MeshStandardMaterial({ color: 0xff8aa8, roughness: 0.5 });
  const b = (w: number, h: number, d: number, x: number, y: number, z: number, mm: THREE.Material = m, p: THREE.Object3D = g) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mm); o.position.set(x, y, z); p.add(o); return o;
  };
  b(0.5, 0.36, 0.6, 0, 0.36, -0.02); b(0.36, 0.2, 0.04, 0, 0.36, 0.29, wm); // body + chest fluff
  b(0.5, 0.42, 0.4, 0, 0.74, 0.16); // head (front = +z)
  for (const k of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 4), m); e.position.set(k * 0.15, 1.02, 0.14); e.rotation.y = Math.PI / 4; g.add(e);
    const ei = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), pink); ei.position.set(k * 0.15, 1.0, 0.18); ei.rotation.y = Math.PI / 4; g.add(ei);
    b(0.12, 0.13, 0.02, k * 0.12, 0.78, 0.365, white); b(0.08, 0.1, 0.02, k * 0.12, 0.775, 0.372, iris); b(0.035, 0.08, 0.02, k * 0.12, 0.775, 0.378, dark);
    b(0.02, 0.02, 0.01, k * 0.1, 0.81, 0.385, white); // eye sparkle
    b(0.14, 0.012, 0.012, k * 0.2, 0.66, 0.37, white).rotation.z = k * 0.15; // whiskers
  }
  b(0.24, 0.12, 0.05, 0, 0.66, 0.37, wm); b(0.07, 0.045, 0.02, 0, 0.705, 0.4, pink); // muzzle, nose
  for (const [x, z] of [[-0.15, 0.18], [0.15, 0.18], [-0.15, -0.2], [0.15, -0.2]]) { b(0.12, 0.22, 0.12, x, 0.11, z); b(0.13, 0.05, 0.14, x, 0.02, z + 0.01, wm); }
  // tail: segments from the rump up over the back, ending in the weapon socket
  const tail = new THREE.Group(); tail.position.set(0, 0.42, -0.3); g.add(tail);
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(side * 0.24, 0.08, -0.1), new THREE.Vector3(side * 0.44, 0.36, -0.02), new THREE.Vector3(side * 0.5, 0.72, 0.12)];
  for (let i = 0; i < 3; i++) {
    const a = pts[i], c = pts[i + 1], len = a.distanceTo(c);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.12 - i * 0.015, 0.12 - i * 0.015, len + 0.06), i === 2 ? wm : m);
    seg.position.copy(a).add(c).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), c.clone().sub(a).normalize()); tail.add(seg);
  }
  const tip = new THREE.Group(); tip.position.copy(pts[3]); tail.add(tip);
  // weapons held by the tail
  const claw = new THREE.Group();
  const clawM = new THREE.MeshStandardMaterial({ color: 0xd8fff0, emissive: 0x4affc0, emissiveIntensity: 1.2, roughness: 0.3 });
  for (const k of [-1, 0, 1]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.2, 4), clawM); c.position.set(k * 0.06, 0.05, -0.04); c.rotation.set(-0.9, 0, k * 0.35); claw.add(c); }
  const yarn = new THREE.Group();
  const yb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshStandardMaterial({ color: 0xff6ab0, roughness: 0.9, emissive: 0xff2a80, emissiveIntensity: 0.4, flatShading: true }));
  yb.position.set(0, 0.04, -0.06); yarn.add(yb);
  const laser = new THREE.Group();
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x40404c, metalness: 0.7, roughness: 0.3 }));
  pen.rotation.x = Math.PI / 2; pen.position.z = -0.06; laser.add(pen);
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4a5a, toneMapped: false })); lens.position.z = -0.18; laser.add(lens);
  tip.add(claw, yarn, laser);
  const glowM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), glowM); glow.position.z = -0.1; tip.add(glow);
  g.scale.setScalar(s);
  const w = new THREE.Group(); w.add(g);
  return { root: w, tail, tip, claw, yarn, laser, glow, glowM, fur: m };
}
const WCOL = { claw: 0x7affd0, yarn: 0xff6ab0, laser: 0xff3a4a } as const;

export class KScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(56, 1, 0.1, 100);
  private hemi: THREE.HemisphereLight;
  private dropL: THREE.PointLight;
  private flameM = new THREE.MeshBasicMaterial({ color: 0xffa040 });
  private floorT: THREE.CanvasTexture; private wallT: THREE.CanvasTexture; private wallT2: THREE.CanvasTexture;
  private torches: { f: THREE.Mesh; l: THREE.PointLight | null }[] = [];
  private scro: THREE.Object3D[] = [];
  private dogIM: THREE.InstancedMesh[] = [];
  private shIM: THREE.InstancedMesh; private boltIM: THREE.InstancedMesh; private yarnIM: THREE.InstancedMesh;
  private boneIM: THREE.InstancedMesh; private coinIM: THREE.InstancedMesh; private pIM: THREE.InstancedMesh;
  private P: { x: number; y: number; z: number; vx: number; vy: number; vz: number; l: number; c: number; k: number; sx: number; sy: number; sz: number; r: number }[] = [];
  private cat: CatRig; private kits: CatRig[] = []; private weapon = '';
  private rings: THREE.Mesh[] = []; private ringT: number[] = [];
  private flashL: THREE.PointLight;
  private tipV = new THREE.Vector3(); private tgtV = new THREE.Vector3();
  private beams: THREE.Mesh[] = []; private beamM: THREE.MeshBasicMaterial; private beamCore: THREE.MeshBasicMaterial;
  private zapL: THREE.LineSegments; private zapPos = new Float32Array(64 * 6 * 3);
  private haz = new Map<number, { st: THREE.Mesh; m: THREE.Mesh }>();
  private chestM: THREE.Group[] = []; private plankT: THREE.CanvasTexture;
  private boss: THREE.Group | null = null; private bossEye: THREE.MeshBasicMaterial | null = null;
  private purr: THREE.Mesh;
  /** cats of the other players: the cat, up to 3 kittens, a shield bubble */
  private squad = new Map<string, { rigs: CatRig[]; weapon: string; bubble: THREE.Mesh; beams: THREE.Mesh[] }>();
  private stage = 0;
  private time = 0;

  constructor() {
    const S = this.scene;
    S.background = new THREE.Color(0x07040c);
    S.fog = new THREE.Fog(0x07040c, 20, 56);
    this.hemi = new THREE.HemisphereLight(0x9a7aff, 0x3a2028, 2.4);
    S.add(this.hemi);
    const dl = new THREE.DirectionalLight(0xffd0a0, 1.6); dl.position.set(2, 8, 4); S.add(dl);
    this.dropL = new THREE.PointLight(0xff2a3a, 0, 30, 1.2); this.dropL.position.set(0, 4, -10); S.add(this.dropL);
    this.floorT = stones('#1a1222', 2, 12, 3);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 60), new THREE.MeshStandardMaterial({ map: this.floorT, roughness: 0.8 }));
    fl.rotation.x = -Math.PI / 2; fl.position.z = -22; S.add(fl);
    this.wallT = stones('#140c1c', 12, 2, 7);
    this.wallT2 = this.wallT.clone(); this.wallT2.needsUpdate = true;
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(60, 5), new THREE.MeshStandardMaterial({ map: s < 0 ? this.wallT : this.wallT2, roughness: 0.9 }));
      w.position.set(s * HW, 2.5, -22); w.rotation.y = -s * Math.PI / 2; S.add(w);
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 60), new THREE.MeshBasicMaterial({ color: 0xff7a3a }));
      g.position.set(s * (HW - 0.05), 0.05, -22); S.add(g);
    }
    // lane marks: three faint grooves so boulder lanes read at a glance
    for (const lx of [-HW + LW, HW - LW]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 60), new THREE.MeshBasicMaterial({ color: 0x3a2a4a }));
      g.rotation.x = -Math.PI / 2; g.position.set(lx, 0.01, -22); S.add(g);
    }
    const stickM = new THREE.MeshStandardMaterial({ color: 0x3a2a1a }), pilM = new THREE.MeshStandardMaterial({ color: 0x2a1d30, roughness: 0.85 }), capM = new THREE.MeshStandardMaterial({ color: 0x4a3550, roughness: 0.7 });
    const stickG = new THREE.BoxGeometry(0.12, 0.5, 0.12), flameG = new THREE.SphereGeometry(0.12, 8, 6), pilG = new THREE.BoxGeometry(0.34, 5, 0.62), capG = new THREE.BoxGeometry(0.5, 0.3, 0.8);
    for (let i = 0; i < 6; i++) for (const [si, s] of [-1, 1].entries()) {
      const t = new THREE.Group();
      t.add(new THREE.Mesh(stickG, stickM));
      const f = new THREE.Mesh(flameG, this.flameM); f.position.y = 0.32; f.scale.y = 1.6; t.add(f);
      t.position.set(s * (HW - 0.12), 2.2, -i * 8); S.add(t);
      let l: THREE.PointLight | null = null;
      if ((i + si) % 2 === 0) { l = new THREE.PointLight(0xff9040, 4, 10, 1.4); l.position.set(-s * 0.4, 0.2, 0); t.add(l); }
      this.torches.push({ f, l }); this.scro.push(t);
      const p = new THREE.Group();
      const pb = new THREE.Mesh(pilG, pilM); pb.position.y = 2.5; p.add(pb);
      const pc = new THREE.Mesh(capG, capM); pc.position.y = 4.6; p.add(pc);
      const pf = pc.clone(); pf.position.y = 0.15; p.add(pf);
      p.position.set(s * (HW - 0.12), 0, -i * 8 - 4); S.add(p); this.scro.push(p);
    }
    // dog parts: body, head, muzzle, ears, legs, glowing collar
    const parts: [THREE.BufferGeometry, number | null, number, number, number, number][] = [
      [new THREE.BoxGeometry(0.5, 0.7, 0.32), null, 0, 0.75, 0, 0], [new THREE.BoxGeometry(0.38, 0.34, 0.34), 0x8a6a52, 0, 1.3, 0, 0],
      [new THREE.BoxGeometry(0.2, 0.16, 0.2), 0x6a4a3a, 0, 1.25, 0.24, 0], [new THREE.BoxGeometry(0.1, 0.26, 0.08), 0x4a3222, -0.2, 1.32, 0, 0],
      [new THREE.BoxGeometry(0.1, 0.26, 0.08), 0x4a3222, 0.2, 1.32, 0, 0], [new THREE.BoxGeometry(0.16, 0.42, 0.16), 0x3a2a2a, -0.13, 0.2, 0, 1],
      [new THREE.BoxGeometry(0.16, 0.42, 0.16), 0x3a2a2a, 0.13, 0.2, 0, -1], [new THREE.BoxGeometry(0.24, 0.05, 0.02), 0xff3a2a, 0, 1.38, 0.18, 0],
    ];
    for (const [geo, col, x, y, z, leg] of parts) {
      const collar = col === 0xff3a2a;
      const im = inst(geo, new THREE.MeshStandardMaterial({ color: col ?? 0xffffff, roughness: 0.8, emissive: collar ? 0xff2010 : 0, emissiveIntensity: collar ? 2 : 0 }), DOGCAP, S, col === null);
      im.userData = { off: new THREE.Vector3(x, y, z), leg };
      this.dogIM.push(im);
    }
    this.shIM = inst(new THREE.BoxGeometry(0.78, 0.8, 0.08), new THREE.MeshStandardMaterial({ color: 0x8a94a8, metalness: 0.7, roughness: 0.35, emissive: 0x1a2030 }), DOGCAP, S);
    this.boltIM = inst(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0x9affe0, toneMapped: false }), BOLTCAP, S);
    this.yarnIM = inst(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xff6ab0, roughness: 0.9, emissive: 0xff2a80, emissiveIntensity: 0.6, flatShading: true }), 120, S);
    this.boneIM = inst(new THREE.BoxGeometry(0.46, 0.11, 0.11), new THREE.MeshBasicMaterial({ color: 0xffe2c0 }), BONECAP, S);
    this.coinIM = inst(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 12), new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.8, roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.6 }), COINCAP, S);
    this.pIM = inst(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), PCAP, S, true);
    this.cat = mkCat(0xff9a3a, 1, 0xffe2c0); S.add(this.cat.root);
    for (const [i, [c, w]] of [[0xf0f0f0, 0xffffff], [0x6a6a78, 0xd0d0dc], [0x2a2a30, 0xe8e8f0]].entries()) { const k = mkCat(c, 0.6, w, i % 2 ? 1 : -1); k.root.visible = false; S.add(k.root); this.kits.push(k); }
    // loot: shockwave rings, a light that pops when a crate bursts
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 32), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      r.rotation.x = -Math.PI / 2; r.visible = false; S.add(r); this.rings.push(r); this.ringT.push(0);
    }
    this.flashL = new THREE.PointLight(0xffc040, 0, 9, 1.3); S.add(this.flashL);
    this.plankT = canvasTex(128, 128, (x, w, h) => {
      const r = rng(11);
      for (let i = 0; i < 4; i++) { x.fillStyle = `hsl(28,${45 + r() * 15}%,${26 + r() * 10}%)`; x.fillRect(0, i * h / 4, w, h / 4 - 3); x.fillStyle = 'rgba(20,8,0,.6)'; x.fillRect(0, i * h / 4 + h / 4 - 3, w, 3); }
      for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(60,30,10,${0.2 + r() * 0.3})`; x.beginPath(); const y = r() * h; x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + r() * 4 - 2, w * 0.6, y + r() * 4 - 2, w, y); x.stroke(); }
    });
    this.purr = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), new THREE.MeshBasicMaterial({ color: 0x9ad0ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.purr.position.y = 0.45; S.add(this.purr);
    this.beamM = new THREE.MeshBasicMaterial({ color: 0xff2a3a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.beamCore = new THREE.MeshBasicMaterial({ color: 0xffd0d0, toneMapped: false });
    const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0, 0.5); // +z towards lookAt target
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(bg, this.beamM);
      const core = new THREE.Mesh(bg, this.beamCore); core.scale.set(0.3, 0.3, 1); m.add(core);
      m.visible = false; S.add(m); this.beams.push(m);
    }
    const zg = new THREE.BufferGeometry();
    zg.setAttribute('position', new THREE.BufferAttribute(this.zapPos, 3));
    this.zapL = new THREE.LineSegments(zg, new THREE.LineBasicMaterial({ color: 0xc8e8ff, toneMapped: false }));
    this.zapL.frustumCulled = false; S.add(this.zapL);
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 70 : 54;
    this.camera.updateProjectionMatrix();
  }

  private theme(stage: number): void {
    const T = THEMES[(stage - 1) % 3];
    (this.scene.background as THREE.Color).setHex(T.bg);
    (this.scene.fog as THREE.Fog).color.setHex(T.bg);
    this.hemi.color.setHex(T.he);
    this.flameM.color.setHex(T.fl);
    for (const t of this.torches) t.l?.color.setHex(T.li);
  }

  burst(x: number, y: number, z: number, n: number, c: number, k?: 'wood' | 'gold' | 'ring'): void {
    if (k === 'ring') {
      const i = this.ringT.indexOf(Math.min(...this.ringT));
      this.ringT[i] = 0.45; this.rings[i].position.set(x, y, z); this.rings[i].visible = true;
      (this.rings[i].material as THREE.MeshBasicMaterial).color.setHex(c);
      return;
    }
    const R = Math.random;
    for (let i = 0; i < n && this.P.length < PCAP; i++) {
      if (k === 'wood') {
        const sz = 0.6 + R() * 1.4;
        this.P.push({ x, y, z, vx: (R() - 0.5) * 7, vy: 2 + R() * 4, vz: (R() - 0.5) * 5 + 1.5, l: 0.6 + R() * 0.5, c: R() < 0.3 ? 0x6a4020 : c, k: 1, sx: 0.6 * sz, sy: 0.35 * sz, sz: 1.8 * sz, r: R() * 6 });
      } else if (k === 'gold') {
        const a = R() * Math.PI * 2, sp = 1 + R() * 3;
        this.P.push({ x, y, z, vx: Math.cos(a) * sp, vy: 4 + R() * 5, vz: Math.sin(a) * sp + 1, l: 0.8 + R() * 0.6, c: R() < 0.25 ? 0xfff2b0 : c, k: 2, sx: 1.2, sy: 0.3, sz: 1.2, r: R() * 6 });
      } else this.P.push({ x, y, z, vx: (R() - 0.5) * 6, vy: 1 + R() * 4, vz: (R() - 0.5) * 6, l: 0.3 + R() * 0.4, c, k: 0, sx: 1, sy: 1, sz: 1, r: 0 });
    }
  }
  /** Screen position (px) of a point on the corridor floor, for floating texts. */
  project(x: number, y: number, z: number, w: number, h: number): [number, number] {
    const v = this.tgtV.set(x, y, z).project(this.camera);
    return [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h];
  }
  private tipOf(r: CatRig): THREE.Vector3 { r.root.updateMatrixWorld(); return r.tip.getWorldPosition(this.tipV); }

  render(s: Sim, dt: number, playing: boolean): void {
    this.time += dt;
    const tt = this.time;
    if (s.stage !== this.stage) { this.stage = s.stage; this.theme(s.endless ? 1 + Math.floor(s.eT / 60) % 3 : s.stage); }
    for (const b of s.bursts) this.burst(b.x, b.y, b.z, b.n, b.c, b.k);
    for (const f of s.flashes) { this.flashL.position.set(f.x, 1, f.z); this.flashL.color.setHex(f.c); this.flashL.intensity = 16; }
    s.flashes.length = 0;
    this.flashL.intensity = Math.max(0, this.flashL.intensity - dt * 50);
    this.ringT.forEach((t, i) => {
      const r = this.rings[i];
      if (t <= 0) { r.visible = false; return; }
      this.ringT[i] = t - dt; const k = 1 - t / 0.45;
      r.scale.setScalar(0.3 + k * 2.4); r.position.z += v0(playing, dt, s); (r.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85;
    });
    s.bursts.length = 0;
    const v = playing ? dt * SCR * (s.dropping ? 1.5 : 1) : 0;
    this.floorT.offset.y += v / 5; this.wallT.offset.x += v / 5; this.wallT2.offset.x -= v / 5;
    for (const o of this.scro) { o.position.z += v; if (o.position.z > 6) o.position.z -= 48; }
    // beat-reactive light: torches breathe, drops flash red on every kick
    const beat = (s.bar * 4) % 1, kick = Math.exp(-beat * 6);
    this.torches.forEach((t, i) => { t.f.scale.y = 1.6 + Math.sin(tt * 11 + i) * 0.3; if (t.l) t.l.intensity = 4 + 0.5 * Math.sin(tt * 14 + i) + (s.dropping ? kick * 3 : 0); });
    this.dropL.intensity = s.dropping ? 2 + kick * 14 : s.sec === 'build' ? s.secK * 3 * (0.5 + 0.5 * Math.sin(tt * 20)) : 0;
    this.hemi.intensity = 2.4 + (s.dropping ? kick * 0.8 : 0);
    // cat squad
    if (s.weapon !== this.weapon) {
      this.weapon = s.weapon;
      for (const r of [this.cat, ...this.kits]) { r.claw.visible = s.weapon === 'claw'; r.yarn.visible = s.weapon === 'yarn'; r.laser.visible = s.weapon === 'laser'; r.glowM.color.setHex(WCOL[s.weapon]); }
    }
    const c = this.cat.root;
    c.position.set(s.x, Math.abs(Math.sin(tt * 12)) * 0.05, 0);
    c.rotation.y = Math.sin(tt * 10) * 0.05 - (s.dashT > 0 ? s.dashV * 0.02 : 0);
    c.scale.set(s.dashT > 0 ? 1.35 : 1, 1, s.dashT > 0 ? 0.8 : 1);
    c.visible = !(s.inv > 0 && s.dashT <= 0 && Math.floor(tt * 20) % 2);
    const nk = s.stats().kittens;
    this.kits.forEach((k, i) => { k.root.visible = i < nk && !s.down; if (i < nk) k.root.position.set(s.kittenX(i), Math.abs(Math.sin(tt * 12 + i)) * 0.04, 0.4); });
    // tails sway, recoil and glow on every shot
    [this.cat, ...this.kits].forEach((r, i) => {
      const f = s.fl[i] ?? 0;
      r.tail.rotation.z = Math.sin(tt * 3 + i) * 0.12;
      r.tail.rotation.x = f * 2.2;
      r.glowM.opacity = s.weapon === 'laser' ? 0.35 + f * 8 : f * 10;
      r.glow.scale.setScalar(s.weapon === 'laser' ? 0.8 + Math.sin(tt * 40) * 0.1 : 0.6 + f * 9);
      r.yarn.rotation.y += dt * 3;
    });
    if (s.down) { c.rotation.set(0, 0, Math.PI / 2); c.position.y = 0.25; c.scale.set(1, 1, 1); c.visible = true; } else c.rotation.z = 0;
    this.purr.visible = s.purrOn || s.guard;
    if (this.purr.visible) { this.purr.position.x = s.x; this.purr.scale.setScalar(1 + Math.sin(tt * 4) * 0.04); }
    if (s.party) this.mates(s, tt, dt);
    // dogs
    const n = s.D.length, pulse = Math.floor(tt * 9) % 2;
    for (const im of this.dogIM) {
      const off = im.userData.off as THREE.Vector3, leg = im.userData.leg as number, body = im === this.dogIM[0];
      for (let i = 0; i < Math.max(n, im.count); i++) {
        if (i >= n) { im.setMatrixAt(i, ZM); continue; }
        const d: Dog = s.D[i];
        const run = d.frz > 0 ? 0 : d.ph;
        O.position.set(d.x + off.x * d.s, (off.y + (leg ? 0 : Math.abs(Math.sin(run)) * 0.06)) * d.s, d.z + off.z * d.s);
        O.rotation.set(leg ? Math.sin(run) * 0.6 * leg : 0, 0, 0);
        O.scale.setScalar(d.s); O.updateMatrix(); im.setMatrixAt(i, O.matrix);
        if (body) im.setColorAt(i, C.setHex(d.flash > 0 ? 0xffffff : d.frz > 0 ? 0xbfefff : d.k === 'bomb' && pulse && d.z > -12 ? 0xff5a2a : d.slow > 0 ? 0x9ad0ff : d.col));
      }
      im.count = Math.max(n, 1); im.instanceMatrix.needsUpdate = true;
      if (body && im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < Math.max(n, this.shIM.count); i++) {
      const d = s.D[i];
      if (i < n && d.shp > 0) { O.position.set(d.x, 0.85 * d.s, d.z + 0.32 * d.s); O.rotation.set(0, 0, 0); O.scale.setScalar(d.s); O.updateMatrix(); this.shIM.setMatrixAt(i, O.matrix); }
      else this.shIM.setMatrixAt(i, ZM);
    }
    this.shIM.count = Math.max(n, 1); this.shIM.instanceMatrix.needsUpdate = true;
    // shots
    let nb = 0, ny = 0;
    for (const b of s.party ? [...s.B, ...s.party.bolts] : s.B) {
      const lift = Math.exp(-Math.abs(b.z - b.z0) * 1.3), tipY = b.z0 > 0 ? 0.68 : 1.14;
      if (b.k === 'yarn' && ny < 120) { const gy = 0.35 + b.r * 0.5; O.position.set(b.x, gy + (tipY - gy) * lift, b.z); O.rotation.set(b.z * 3, 0, b.x * 3); O.scale.setScalar(b.r); O.updateMatrix(); this.yarnIM.setMatrixAt(ny++, O.matrix); }
      else if (b.k === 'claw' && nb < BOLTCAP) { O.position.set(b.x, 0.75 + (tipY - 0.75) * lift, b.z); O.rotation.set(0, Math.atan2(b.vx, b.vz), 0); O.scale.set(1, 1, 2.4); O.updateMatrix(); this.boltIM.setMatrixAt(nb++, O.matrix); }
    }
    for (let i = nb; i < this.boltIM.count; i++) this.boltIM.setMatrixAt(i, ZM);
    for (let i = ny; i < this.yarnIM.count; i++) this.yarnIM.setMatrixAt(i, ZM);
    this.boltIM.instanceMatrix.needsUpdate = true; this.yarnIM.instanceMatrix.needsUpdate = true;
    this.beams.forEach((m, i) => {
      const b = s.beams[i];
      m.visible = !!b && !s.stageClear;
      if (!b) return;
      const o = this.tipOf(b.src ? this.kits[b.src - 1] : this.cat);
      o.z -= 0.18 * (b.src ? 0.6 : 1);
      if (!b.src) o.x += (b.x - s.x) * 0.3;
      m.position.copy(o);
      this.tgtV.set(b.x, 0.85, Math.min(b.z, o.z - 0.1));
      m.lookAt(this.tgtV);
      m.scale.set(b.w * (0.8 + 0.2 * Math.sin(tt * 60 + i)), b.w * 0.7, Math.max(0.1, o.distanceTo(this.tgtV)));
    });
    // lightning
    let zi = 0;
    for (const z of s.zaps) {
      let px = z.x1, pz = z.z1;
      for (let k = 1; k <= 4 && zi < 64 * 6; k++) {
        const f = k / 4, nx = z.x1 + (z.x2 - z.x1) * f + (k < 4 ? (Math.random() - 0.5) * 0.4 : 0), nz = z.z1 + (z.z2 - z.z1) * f + (k < 4 ? (Math.random() - 0.5) * 0.4 : 0);
        this.zapPos.set([px, 1, pz, nx, 1, nz], zi * 3); zi += 2; px = nx; pz = nz;
      }
    }
    this.zapL.geometry.setDrawRange(0, zi);
    this.zapL.geometry.attributes.position.needsUpdate = true;
    // bones, coins, particles
    for (let i = 0; i < BONECAP; i++) {
      const e = s.E[i];
      if (e) { O.position.set(e.x, 0.75, e.z); O.rotation.set(0, e.r, 0); O.scale.setScalar(1); O.updateMatrix(); this.boneIM.setMatrixAt(i, O.matrix); }
      else this.boneIM.setMatrixAt(i, ZM);
    }
    this.boneIM.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < COINCAP; i++) {
      const q = s.Cn[i];
      if (q) { O.position.set(q.x, q.y, q.z); O.rotation.set(Math.PI / 2, q.t * 6, 0); O.scale.setScalar(1); O.updateMatrix(); this.coinIM.setMatrixAt(i, O.matrix); }
      else this.coinIM.setMatrixAt(i, ZM);
    }
    this.coinIM.instanceMatrix.needsUpdate = true;
    this.P = this.P.filter((p) => (p.l -= dt) > 0);
    for (let i = 0; i < PCAP; i++) {
      const p = this.P[i];
      if (!p) { if (i < this.pIM.count) this.pIM.setMatrixAt(i, ZM); continue; }
      p.vy -= (p.k === 2 ? 9 : 12) * dt; p.x += p.vx * dt; p.z += p.vz * dt + v; p.r += dt * (p.k ? 9 : 0);
      p.y += p.vy * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const fs = Math.min(1, p.l * 3) * (p.k === 2 ? 0.8 + 0.4 * Math.sin(tt * 30 + p.r) : 1);
      O.position.set(p.x, p.y, p.z); O.rotation.set(p.r, p.r * 0.7, 0); O.scale.set(p.sx * fs, p.sy * fs, p.sz * fs); O.updateMatrix();
      this.pIM.setMatrixAt(i, O.matrix); this.pIM.setColorAt(i, C.setHex(p.c));
    }
    this.pIM.instanceMatrix.needsUpdate = true;
    if (this.pIM.instanceColor) this.pIM.instanceColor.needsUpdate = true;
    this.hazards(s, tt);
    this.chests(s, tt);
    this.bossDraw(s, tt);
    const sh = s.shake;
    this.camera.position.set(s.x * 0.35 + (Math.random() - 0.5) * sh * 0.4, 3.4 + (Math.random() - 0.5) * sh * 0.4, 5.2);
    this.camera.lookAt(s.x * 0.25, 0.8, -12);
    const fov0 = this.camera.aspect < 1 ? 70 : 54, fov = fov0 + (s.dropping ? 4 + kick * 2 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 8); this.camera.updateProjectionMatrix(); }
  }

  /** The other players' cats, with their own weapons, kittens and beams. */
  private mates(s: Sim, tt: number, dt: number): void {
    const P = s.party!;
    this.cat.fur.color.set(COOP_COL[P.coop.meI % COOP_COL.length]);
    P.mates.forEach((m, id) => {
      let q = this.squad.get(id);
      if (!q) {
        const col = new THREE.Color(COOP_COL[m.m.i % COOP_COL.length]).getHex();
        const rigs = [mkCat(col, 1, 0xfff2e0), ...[1, -1, 1].map((k) => mkCat(col, 0.6, 0xfff2e0, k))];
        const bubble = new THREE.Mesh(this.purr.geometry.clone(), (this.purr.material as THREE.Material).clone());
        for (const r of rigs) this.scene.add(r.root);
        this.scene.add(bubble);
        this.squad.set(id, (q = { rigs, weapon: '', bubble, beams: [] }));
      }
      if (q.weapon !== m.w) {
        q.weapon = m.w;
        for (const r of q.rigs) { r.claw.visible = m.w === 'claw'; r.yarn.visible = m.w === 'yarn'; r.laser.visible = m.w === 'laser'; r.glowM.color.setHex(WCOL[m.w]); }
      }
      const down = m.p.s === 1;
      q.rigs.forEach((r, i) => {
        r.root.visible = i === 0 || (i <= m.p.kt && !down);
        if (!r.root.visible) return;
        const bob = Math.abs(Math.sin(tt * 12 + i + m.m.i)) * 0.05, f = m.fl[i];
        r.root.position.set(i ? s.kittenX(i - 1, m.x) : m.x, down ? 0.25 : bob, i ? 0.4 : 0.02 * m.m.i);
        r.root.rotation.z = down ? Math.PI / 2 : 0;
        r.tail.rotation.z = Math.sin(tt * 3 + i) * 0.12; r.tail.rotation.x = f * 2.2;
        r.glowM.opacity = down ? 0 : m.w === 'laser' ? 0.35 + f * 8 : f * 10;
        r.glow.scale.setScalar(m.w === 'laser' ? 0.8 : 0.6 + f * 9);
        r.yarn.rotation.y += dt * 3;
      });
      q.bubble.visible = !down && (m.p.pu > 0 || m.p.s === 2);
      q.bubble.position.set(m.x, 0.45, 0);
      while (q.beams.length < m.beams.length) { const b = this.beams[0].clone(); this.scene.add(b); q.beams.push(b); }
      q.beams.forEach((b, i) => {
        const l = m.beams[i];
        b.visible = !!l;
        if (!l) return;
        const o = this.tipOf(q!.rigs[l.src]);
        o.z -= 0.18;
        b.position.copy(o);
        this.tgtV.set(l.x, 0.85, Math.min(l.z, o.z - 0.1));
        b.lookAt(this.tgtV);
        b.scale.set(l.w * 0.7, l.w * 0.5, Math.max(0.1, o.distanceTo(this.tgtV)));
      });
    });
    for (const [id, q] of this.squad) if (!P.mates.has(id)) { for (const r of q.rigs) this.free(r.root); this.free(q.bubble); for (const b of q.beams) b.removeFromParent(); this.squad.delete(id); }
  }
  private hazards(s: Sim, tt: number): void {
    const seen = new Set<number>();
    for (const h of s.H) {
      seen.add(h.id);
      let e = this.haz.get(h.id);
      if (!e) {
        const st = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: h.k === 'rock' ? 0xff3a2a : 0xffa020, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        st.rotation.x = -Math.PI / 2;
        const m = h.k === 'rock'
          ? new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, LW * 0.82, 14), new THREE.MeshStandardMaterial({ color: 0x5a4a62, roughness: 0.9, map: this.floorT }))
          : new THREE.Mesh(new THREE.BoxGeometry(LW * 0.9, 0.4, 0.5), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
        if (h.k === 'rock') m.rotation.z = Math.PI / 2;
        this.scene.add(st, m);
        e = { st, m };
        this.haz.set(h.id, e);
      }
      (e.st.material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(tt * (h.t > 0 ? 22 : 10)));
      e.m.visible = h.t <= 0;
      e.m.position.set(h.lx, h.k === 'rock' ? 0.68 : 0.2, h.z);
      if (h.k === 'rock') e.m.rotation.x = h.z / 0.68;
      const a0 = Math.max(h.z, FAR), len = Math.max(0.01, LINE + 0.6 - a0);
      e.st.scale.set(LW * 0.94, len, 1); e.st.position.set(h.lx, 0.04, a0 + len / 2);
    }
    for (const [id, e] of this.haz) if (!seen.has(id)) { this.free(e.st); this.free(e.m); this.haz.delete(id); }
  }
  /** Coin crate: plank box with iron bands and a gold lock; gold light leaks through the seams as it cracks. */
  private chests(s: Sim, tt: number): void {
    while (this.chestM.length < s.chests.length) {
      const g = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ map: this.plankT, roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0 });
      const iron = new THREE.MeshStandardMaterial({ color: 0x3a3440, metalness: 0.8, roughness: 0.4 });
      const gold = new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.9, roughness: 0.25, emissive: 0x8a5a00, emissiveIntensity: 0.6 });
      const seam = new THREE.MeshBasicMaterial({ color: 0xffc040, toneMapped: false, transparent: true, opacity: 0.2 });
      const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
      box(0.62, 0.4, 0.48, 0, 0.2, 0, wood);
      box(0.66, 0.14, 0.52, 0, 0.47, 0, wood); // lid
      box(0.64, 0.03, 0.5, 0, 0.405, 0, seam); // glowing gap under the lid
      for (const x of [-0.22, 0.22]) box(0.06, 0.56, 0.54, x, 0.27, 0, iron);
      box(0.12, 0.14, 0.04, 0, 0.36, 0.26, gold);
      for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), gold); c.position.set(-0.18 + i * 0.09, 0.56 + (i % 2) * 0.02, -0.05 + (i % 3) * 0.04); c.rotation.set(0.3 * (i - 2), 0, 0.2); g.add(c); }
      g.userData = { wood, seam };
      this.scene.add(g); this.chestM.push(g);
    }
    while (this.chestM.length > s.chests.length) this.free(this.chestM.pop()!);
    s.chests.forEach((c, i) => {
      const g = this.chestM[i], dmg = 1 - Math.max(0, c.hp) / c.hp0;
      const wb = c.wob * Math.sin(tt * 60);
      g.position.set(c.x + wb * 0.04, 0, c.z);
      g.rotation.set(wb * 0.08, Math.sign(c.x) * -0.35, wb * 0.1);
      g.scale.set(1 + c.wob * 0.08, 1 - c.wob * 0.06 + Math.sin(tt * 3) * 0.02, 1 + c.wob * 0.08);
      (g.userData.wood as THREE.MeshStandardMaterial).emissiveIntensity = c.flash > 0 ? 0.9 : 0;
      (g.userData.seam as THREE.MeshBasicMaterial).opacity = 0.25 + dmg * 0.75 + (dmg > 0.5 ? Math.sin(tt * 18) * 0.15 : 0);
    });
  }
  private bossDraw(s: Sim, tt: number): void {
    const B = s.boss;
    if (!B) { if (this.boss) { this.free(this.boss); this.boss = null; } return; }
    if (!this.boss) {
      const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: [0x5a3424, 0x3a4a5a, 0x4a1a1a][s.bossIdx], roughness: 0.7 }), e = new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false });
      const b = (w: number, h: number, d: number, x: number, y: number, z: number, mm: THREE.Material = m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mm); o.position.set(x, y, z); g.add(o); return o; };
      b(1.1, 1.2, 0.8, 0, 1.2, 0); b(0.9, 0.8, 0.8, 0, 2.2, 0); b(0.5, 0.35, 0.5, 0, 2.05, 0.55, new THREE.MeshStandardMaterial({ color: 0x3a2418 })); b(0.6, 0.06, 0.04, 0, 2.35, 0.41, e);
      for (const k of [-1, 1]) { b(0.2, 0.6, 0.15, k * 0.45, 2.6, 0).rotation.z = k * 0.3; b(0.3, 0.9, 0.3, k * 0.3, 0.45, 0); b(0.25, 0.8, 0.25, k * 0.75, 1.2, 0.1); }
      if (s.bossIdx >= 1) for (const x of [-0.25, 0, 0.25]) { const cr = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 4), new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.8 })); cr.position.set(x, 2.75, 0); g.add(cr); }
      g.scale.setScalar(1.3 + s.bossIdx * 0.15);
      this.scene.add(g); this.boss = g; this.bossEye = e;
    }
    this.boss.position.set(B.x + (B.mode === 'wind' ? (Math.random() - 0.5) * 0.15 : 0), B.mode === 'wind' ? -0.15 : Math.abs(Math.sin(B.t * 6)) * 0.08, B.z);
    this.boss.rotation.y = Math.sin(B.t * 3) * 0.1;
    this.bossEye!.color.setHex(B.mode === 'wind' || B.mode === 'charge' ? (Math.floor(tt * 16) % 2 ? 0xffffff : 0xff2a1a) : 0xff2a1a);
  }
  private free(o: THREE.Object3D): void {
    o.removeFromParent();
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    });
  }
  reset(): void {
    for (const e of this.haz.values()) { this.free(e.st); this.free(e.m); }
    this.haz.clear();
    while (this.chestM.length) this.free(this.chestM.pop()!);
    if (this.boss) { this.free(this.boss); this.boss = null; }
    this.P.length = 0; this.stage = 0;
  }
  dispose(): void {
    this.reset();
    this.scene.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.isMesh || (x as THREE.LineSegments).isLineSegments) {
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mm of mats) { (mm as THREE.MeshStandardMaterial).map?.dispose(); mm.dispose(); }
      }
    });
    this.wallT2.dispose();
  }
}
