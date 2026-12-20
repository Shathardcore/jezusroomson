/**
 * «Которидор» stage: a torch-lit stone corridor that scrolls towards the camera, instanced dog
 * packs, the cat squad, shots / beams / lightning, rolling boulders, chests and the stage boss.
 * Reads a Sim each frame; owns every GPU resource and frees them in dispose().
 */
import * as THREE from 'three';
import { canvasTex, rng } from '@/engine/build';
import { FAR, HW, LINE, LW, SCR, type Dog, type Sim } from './sim';

const DOGCAP = 250, BOLTCAP = 320, COINCAP = 120, BONECAP = 90, PCAP = 700;
const THEMES = [
  { bg: 0x07040c, he: 0x9a7aff, fl: 0xffa040, li: 0xff9040 },
  { bg: 0x03121a, he: 0x5ad0ff, fl: 0x6affd8, li: 0x40ffc8 },
  { bg: 0x170405, he: 0xff6a5a, fl: 0xff4a20, li: 0xff4a2a },
];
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
function mkCat(col: number, s: number): THREE.Group {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 });
  const eye = new THREE.MeshBasicMaterial({ color: 0x7affd0 });
  const b = (w: number, h: number, d: number, x: number, y: number, z: number, mm: THREE.Material = m) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mm); o.position.set(x, y, z); g.add(o); return o;
  };
  b(0.5, 0.36, 0.7, 0, 0.36, 0); b(0.42, 0.38, 0.36, 0, 0.68, -0.36);
  for (const k of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 4), m); e.position.set(k * 0.13, 0.94, -0.36); g.add(e);
    b(0.07, 0.07, 0.02, k * 0.1, 0.72, -0.55, eye);
  }
  b(0.08, 0.08, 0.5, 0, 0.55, 0.4).rotation.x = -0.8;
  for (const [x, z] of [[-0.16, -0.2], [0.16, -0.2], [-0.16, 0.2], [0.16, 0.2]]) b(0.1, 0.22, 0.1, x, 0.11, z);
  g.scale.setScalar(s);
  const w = new THREE.Group(); w.add(g);
  return w;
}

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
  private P: { x: number; y: number; z: number; vx: number; vy: number; vz: number; l: number; c: number }[] = [];
  private cat: THREE.Group; private kits: THREE.Group[] = [];
  private beams: THREE.Mesh[] = []; private beamM: THREE.MeshBasicMaterial; private beamCore: THREE.MeshBasicMaterial;
  private zapL: THREE.LineSegments; private zapPos = new Float32Array(64 * 6 * 3);
  private haz = new Map<number, { st: THREE.Mesh; m: THREE.Mesh }>();
  private chestM: THREE.Mesh[] = [];
  private boss: THREE.Group | null = null; private bossEye: THREE.MeshBasicMaterial | null = null;
  private purr: THREE.Mesh;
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
    this.cat = mkCat(0xff9a3a, 1); S.add(this.cat);
    for (const c of [0xf0f0f0, 0x6a6a78, 0x2a2a30]) { const k = mkCat(c, 0.6); k.visible = false; S.add(k); this.kits.push(k); }
    this.purr = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), new THREE.MeshBasicMaterial({ color: 0x9ad0ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.purr.position.y = 0.45; S.add(this.purr);
    this.beamM = new THREE.MeshBasicMaterial({ color: 0xff2a3a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.beamCore = new THREE.MeshBasicMaterial({ color: 0xffd0d0, toneMapped: false });
    const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0, -0.5);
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

  burst(x: number, y: number, z: number, n: number, c: number): void {
    for (let i = 0; i < n && this.P.length < PCAP; i++) this.P.push({ x, y, z, vx: (Math.random() - 0.5) * 6, vy: 1 + Math.random() * 4, vz: (Math.random() - 0.5) * 6, l: 0.3 + Math.random() * 0.4, c });
  }

  render(s: Sim, dt: number, playing: boolean): void {
    this.time += dt;
    const tt = this.time;
    if (s.stage !== this.stage) { this.stage = s.stage; this.theme(s.endless ? 1 + Math.floor(s.eT / 60) % 3 : s.stage); }
    for (const b of s.bursts) this.burst(b.x, b.y, b.z, b.n, b.c);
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
    const c = this.cat;
    c.position.set(s.x, Math.abs(Math.sin(tt * 12)) * 0.05, 0);
    c.rotation.y = Math.sin(tt * 10) * 0.05 + (s.dashT > 0 ? s.dashV * 0.02 : 0);
    c.scale.set(s.dashT > 0 ? 1.35 : 1, 1, s.dashT > 0 ? 0.8 : 1);
    c.visible = !(s.inv > 0 && s.dashT <= 0 && Math.floor(tt * 20) % 2);
    const nk = s.stats().kittens;
    this.kits.forEach((k, i) => { k.visible = i < nk; if (i < nk) k.position.set(s.kittenX(i), Math.abs(Math.sin(tt * 12 + i)) * 0.04, 0.4); });
    this.purr.visible = s.purrOn;
    if (s.purrOn) { this.purr.position.x = s.x; this.purr.scale.setScalar(1 + Math.sin(tt * 4) * 0.04); }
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
    for (const b of s.B) {
      if (b.k === 'yarn' && ny < 120) { O.position.set(b.x, 0.35 + b.r * 0.5, b.z); O.rotation.set(b.z * 3, 0, b.x * 3); O.scale.setScalar(b.r); O.updateMatrix(); this.yarnIM.setMatrixAt(ny++, O.matrix); }
      else if (b.k === 'claw' && nb < BOLTCAP) { O.position.set(b.x, 0.7, b.z); O.rotation.set(0, Math.atan2(b.vx, b.vz), 0); O.scale.set(1, 1, 2.4); O.updateMatrix(); this.boltIM.setMatrixAt(nb++, O.matrix); }
    }
    for (let i = nb; i < this.boltIM.count; i++) this.boltIM.setMatrixAt(i, ZM);
    for (let i = ny; i < this.yarnIM.count; i++) this.yarnIM.setMatrixAt(i, ZM);
    this.boltIM.instanceMatrix.needsUpdate = true; this.yarnIM.instanceMatrix.needsUpdate = true;
    this.beams.forEach((m, i) => {
      const b = s.beams[i];
      m.visible = !!b && !s.stageClear;
      if (!b) return;
      const len = Math.max(0.1, -0.3 - b.z);
      m.position.set(b.x, 0.55, -0.3);
      m.scale.set(b.w * (0.8 + 0.2 * Math.sin(tt * 60 + i)), b.w * 0.7, len);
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
      p.vy -= 12 * dt; p.x += p.vx * dt; p.y = Math.max(0.04, p.y + p.vy * dt); p.z += p.vz * dt + v;
      O.position.set(p.x, p.y, p.z); O.rotation.set(0, 0, 0); O.scale.setScalar(Math.min(1, p.l * 3)); O.updateMatrix();
      this.pIM.setMatrixAt(i, O.matrix); this.pIM.setColorAt(i, C.setHex(p.c));
    }
    this.pIM.instanceMatrix.needsUpdate = true;
    if (this.pIM.instanceColor) this.pIM.instanceColor.needsUpdate = true;
    this.hazards(s, tt);
    this.chests(s);
    this.bossDraw(s, tt);
    const sh = s.shake;
    this.camera.position.set(s.x * 0.35 + (Math.random() - 0.5) * sh * 0.4, 3.4 + (Math.random() - 0.5) * sh * 0.4, 5.2);
    this.camera.lookAt(s.x * 0.25, 0.8, -12);
    const fov0 = this.camera.aspect < 1 ? 70 : 54, fov = fov0 + (s.dropping ? 4 + kick * 2 : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 8); this.camera.updateProjectionMatrix(); }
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
  private chests(s: Sim): void {
    while (this.chestM.length < s.chests.length) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0x8a5a2a, emissive: 0x5a3400, emissiveIntensity: 0.8 }));
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.44), new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.8, roughness: 0.3 }));
      lid.position.y = 0.22; m.add(lid);
      this.scene.add(m); this.chestM.push(m);
    }
    while (this.chestM.length > s.chests.length) this.free(this.chestM.pop()!);
    s.chests.forEach((c, i) => this.chestM[i].position.set(c.x, 0.25, c.z));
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
