/**
 * «Глубинный тир» stage: the classic mine tunnel (adit → crystal grotto → lava rift → flooded drift →
 * cave-in → guardian's lair), the cart, the gun, every monster and the guardian. Reads a MineSim
 * each frame; the cart sits on the rails, only the gun follows the aim.
 */
import * as THREE from 'three';
import { rng } from '@/engine/build';
import { Avatar, textSprite } from '@/game/Avatar';
import { COOP_COL } from '@/game/coop';
import { BOSS_U, EYE, SEC, WEAP, secI, type Ent, type Ev, type MineSim, type WKind } from './sim';

const PI = Math.PI;
const V3 = THREE.Vector3;
const O = new THREE.Object3D(), C = new THREE.Color(), ZM = new THREE.Matrix4().makeScale(0, 0, 0);
const _e2 = new THREE.Euler();
const _a = new V3(), _b = new V3(), _c1 = new THREE.Color(), _c2 = new THREE.Color();
const PCAP = 900;

function sm(c: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o }); }

/** Emoji / glyph billboard texture for crate icons. */
function iconTex(txt: string, col: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = 'rgba(0,0,0,.55)';
  x.beginPath(); x.arc(64, 64, 58, 0, PI * 2); x.fill();
  x.strokeStyle = col; x.lineWidth = 7;
  x.beginPath(); x.arc(64, 64, 54, 0, PI * 2); x.stroke();
  x.font = '64px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#fff';
  x.fillText(txt, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Part { v: THREE.Vector3; p: THREE.Vector3; l: number; l0: number; g: number; s: number; c: THREE.Color; add: boolean }

export class MineScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(72, 1, 0.05, 220);
  private world = new THREE.Group();
  private fog = new THREE.FogExp2(0x0a0503, 0.05);
  private hemi = new THREE.HemisphereLight(0x6a4a3a, 0x0a0604, 1.2);
  private head = new THREE.SpotLight(0xffe2b0, 60, 34, 0.6, 0.5, 1.3);
  private cartL = new THREE.PointLight(0xff9a50, 3, 9, 1.6);
  private acc = new THREE.PointLight(0xff9a50, 22, 18, 1.4);
  private mz = new THREE.PointLight(0xffd08a, 0, 10, 1.6);
  private lav: THREE.PointLight[] = [];
  private lavaM = new THREE.MeshBasicMaterial({ color: 0xff5a10 });
  private waterM = new THREE.MeshStandardMaterial({ color: 0x0a3440, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.72 });
  private cart = new THREE.Group();
  private gun = new THREE.Group();
  private gunParts: Record<string, THREE.Object3D> = {};
  private crys!: THREE.Mesh;
  private flash!: THREE.Mesh; private flash2!: THREE.Mesh;
  private tracers: THREE.Mesh[] = [];
  private zaps: THREE.Line[] = [];
  private beam!: THREE.Mesh;
  private meshes = new Map<number, THREE.Object3D>();
  private geo = new Map<string, THREE.BufferGeometry>();
  private icons = new Map<string, THREE.Texture>();
  private parts: Part[] = [];
  private pN!: THREE.InstancedMesh; private pA!: THREE.InstancedMesh;
  private bossG: THREE.Group | null = null;
  private bossBits: { eye: THREE.Mesh; pu: THREE.Mesh; lid: THREE.Mesh; vein: THREE.Mesh; weak: THREE.Mesh[]; rocks: THREE.Mesh[]; eyeM: THREE.MeshStandardMaterial; weakM: THREE.MeshStandardMaterial[] } | null = null;
  private built = false;
  private trackKey = -1;

  constructor(private lookOf: (id: string) => { outfit: string; look?: string }) {
    const S = this.scene;
    S.background = new THREE.Color(0x050302);
    S.fog = this.fog;
    S.add(this.hemi, this.head, this.head.target, this.cartL, this.acc, this.mz, this.world);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xff6a20, 0, 14, 1.8); l.userData.t = 0; S.add(l); this.lav.push(l); }
    this.buildCart();
    this.buildGun();
    S.add(this.camera, this.cart);
    const trG = new THREE.CylinderGeometry(0.014, 0.014, 1, 4, 1, true);
    trG.translate(0, 0.5, 0); trG.rotateX(PI / 2);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(trG, new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.visible = false; m.frustumCulled = false; S.add(m); this.tracers.push(m);
    }
    for (let i = 0; i < 4; i++) {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, () => new V3())), new THREE.LineBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, toneMapped: false }));
      l.frustumCulled = false; l.visible = false; S.add(l); this.zaps.push(l);
    }
    const bg = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    bg.translate(0, 0.5, 0); bg.rotateX(PI / 2);
    this.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.beam.visible = false; this.beam.frustumCulled = false; S.add(this.beam);
    const pg = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    this.pN = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial(), PCAP);
    this.pA = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), PCAP);
    for (const im of [this.pN, this.pA]) { im.frustumCulled = false; for (let i = 0; i < PCAP; i++) { im.setMatrixAt(i, ZM); im.setColorAt(i, C.setHex(0xffffff)); } S.add(im); }
  }
  resize(w: number, h: number) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  // ---------------------------------------------------------------- tunnel
  /** (Re)build the tunnel for this sim's track. Cheap enough to do per run. */
  build(sim: MineSim) {
    if (this.built && this.trackKey === sim.len) { this.reset(); return; }
    this.disposeWorld();
    this.trackKey = sim.len;
    this.built = true;
    const tr = sim.track, LEN = sim.len, W = this.world, r = rng(Math.round(LEN * 1000));
    const rnd = (a: number, b: number) => a + r() * (b - a);
    const N = Math.floor(LEN / 1.1), per = 18, box = new THREE.BoxGeometry(1, 1, 1);
    const im = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), N * (per + 2));
    const oim = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), 700);
    const cim = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x6a3aff, emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, flatShading: true }), 900);
    const lim = new THREE.InstancedMesh(box, this.lavaM, N), wim = new THREE.InstancedMesh(box, this.waterM, N);
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.85 });
    const tim = new THREE.InstancedMesh(box, wood, N * 2);
    let k = 0, ok = 0, ck = 0, lk = 0, wk = 0, tk = 0;
    const up = new V3(0, 1, 0), p = new V3(), t = new V3(), side = new V3(), off = new V3();
    for (let s = 0; s < N; s++) {
      const u = s / N, si = secI(u), sec = SEC[si], big = u > 0.955;
      tr.pos(u * LEN, p); tr.tan(u * LEN, t); side.set(-t.z, 0, t.x).normalize();
      const rr = big ? 7 : sec.r * (1 + 0.12 * Math.sin(s * 0.3)), ry = Math.atan2(t.x, t.z), cut = big ? -0.35 : sec.lava ? -0.12 : -0.62;
      for (let j = 0; j < per; j++) {
        const ang = (j / per) * PI * 2 + (s % 2) * 0.17;
        if (Math.sin(ang) < cut) continue;
        off.copy(side).multiplyScalar(Math.cos(ang) * rr * 1.1).addScaledVector(up, Math.sin(ang) * rr * 0.9 + 0.9);
        O.position.copy(p).add(off);
        const sz = rnd(0.9, 1.6) * (big ? 2 : sec.r > 3.4 ? 1.3 : 1);
        O.scale.set(sz, sz, sz); O.rotation.set(r(), r(), r()); O.updateMatrix();
        im.setMatrixAt(k, O.matrix);
        C.setHSL(sec.rock[0] + r() * 0.03, sec.rock[1], sec.rock[2] + r() * 0.09);
        im.setColorAt(k++, C);
        const oc = si === 1 ? 0.09 : si === 4 ? 0.015 : 0.03;
        if (r() < oc && ok < 700) {
          O.position.copy(p).addScaledVector(off, 0.84); O.scale.setScalar(rnd(0.6, 1.3)); O.updateMatrix();
          oim.setMatrixAt(ok, O.matrix); C.setHSL(sec.ore[r() < 0.5 ? 0 : 1], 0.9, 0.55); oim.setColorAt(ok++, C);
        }
        if (si === 1 && r() < 0.16 && ck < 900) {
          const inw = off.clone().normalize().negate();
          O.position.copy(p).addScaledVector(off, 0.8);
          O.quaternion.setFromUnitVectors(up, inw.add(new V3(rnd(-0.4, 0.4), rnd(-0.4, 0.4), rnd(-0.4, 0.4))).normalize());
          const L = rnd(1.2, 3.4); O.scale.set(rnd(0.5, 0.9), L, rnd(0.5, 0.9)); O.updateMatrix();
          cim.setMatrixAt(ck, O.matrix); C.setHSL(r() < 0.6 ? 0.76 : 0.5, 0.8, 0.45 + r() * 0.15); cim.setColorAt(ck++, C);
          O.rotation.set(0, 0, 0);
        }
      }
      if (!sec.lava && !big) {
        O.position.copy(p).add(_a.set(0, -0.35, 0)); O.scale.set(rr * 1.6, 0.5, 1.3); O.rotation.set(0, ry, 0); O.updateMatrix();
        im.setMatrixAt(k, O.matrix); C.setHSL(sec.rock[0], 0.3, 0.06); im.setColorAt(k++, C);
      }
      if (sec.lava || big) {
        O.position.copy(p).add(_a.set(0, big ? -2.4 : -3.4, 0)); O.scale.set(rr * (big ? 3 : 2.6), 0.2, 1.4); O.rotation.set(0, ry, 0); O.updateMatrix();
        lim.setMatrixAt(lk++, O.matrix);
        if (sec.lava && s % 2 === 0) for (const q of [-1, 1]) {
          O.position.copy(p).addScaledVector(side, q * 0.62).add(_a.set(0, -1.8, 0)); O.scale.set(0.16, 3.3, 0.16); O.rotation.set(0, ry, q * 0.12); O.updateMatrix();
          tim.setMatrixAt(tk++, O.matrix);
        }
      }
      if (sec.water) { O.position.copy(p).add(_a.set(0, -0.16, 0)); O.scale.set(rr * 2, 0.02, 1.2); O.rotation.set(0, ry, 0); O.updateMatrix(); wim.setMatrixAt(wk++, O.matrix); }
      if (si === 4 && r() < 0.25) {
        O.position.copy(p).addScaledVector(side, (r() < 0.5 ? -1 : 1) * rnd(1.3, 2.1)).add(_a.set(0, 0.1, 0)); O.scale.setScalar(rnd(0.5, 1.1)); O.rotation.set(r(), r(), 0); O.updateMatrix();
        im.setMatrixAt(k, O.matrix); C.setHSL(0.07, 0.15, 0.12); im.setColorAt(k++, C);
      }
    }
    im.count = k; oim.count = ok; cim.count = ck; lim.count = lk; wim.count = wk; tim.count = tk;
    im.receiveShadow = true;
    W.add(im, oim, cim, lim, wim, tim);
    // rails (two smooth tubes) + sleepers
    const railM = new THREE.MeshStandardMaterial({ color: 0x9a9aa2, metalness: 0.9, roughness: 0.28 });
    for (const sd of [-1, 1]) {
      const rp: THREE.Vector3[] = [];
      for (let i = 0; i <= 600; i++) { const s = (i / 600) * LEN; rp.push(tr.at(s, sd * 0.45, -0.05)); }
      W.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), 1400, 0.04, 5, false), railM));
    }
    const nSl = Math.floor(LEN / 0.8);
    const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 0.08, 0.22), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.9 }), nSl);
    for (let i = 0; i < nSl; i++) { const s = (i / nSl) * LEN; tr.pos(s, p); tr.tan(s, t); O.position.copy(p).add(_a.set(0, -0.1, 0)); O.scale.set(1, 1, 1); O.rotation.set(0, Math.atan2(t.x, t.z), 0); O.updateMatrix(); sl.setMatrixAt(i, O.matrix); }
    W.add(sl);
    // timber frames with lamps
    const nF = Math.floor(LEN / 6);
    const lampM = new THREE.MeshBasicMaterial({ color: 0xffc070, toneMapped: false });
    const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 3.2, 0.22), wood, nF * 2), beam = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.25, 0.25), wood, nF), lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.26, 0.18), lampM, nF);
    let pk = 0, bk = 0, lk2 = 0;
    for (let i = 0; i < nF; i++) {
      const u3 = (i + 0.5) / nF;
      if (u3 > 0.95) break;
      const si3 = secI(u3);
      if (si3 === 1 || si3 === 2) continue;
      tr.pos(u3 * LEN, p); tr.tan(u3 * LEN, t); side.set(-t.z, 0, t.x).normalize();
      const ry3 = Math.atan2(t.x, t.z), broke = si3 === 4 && r() < 0.5;
      for (const sd of [-1, 1]) { O.position.copy(p).addScaledVector(side, sd * 1.65).add(_a.set(0, 1.2, 0)); O.rotation.set(0, ry3, broke ? sd * 0.15 : 0); O.scale.set(1, 1, 1); O.updateMatrix(); post.setMatrixAt(pk++, O.matrix); }
      O.position.copy(p).add(_a.set(0, broke ? 2.4 : 2.8, 0)); O.rotation.set(0, ry3, broke ? rnd(-0.35, 0.35) : 0); O.updateMatrix(); beam.setMatrixAt(bk++, O.matrix);
      if (!broke && si3 !== 3) { O.position.copy(p).add(_a.set(0, 2.5, 0)); O.rotation.set(0, ry3, 0); O.updateMatrix(); lamp.setMatrixAt(lk2++, O.matrix); }
    }
    post.count = pk; beam.count = bk; lamp.count = lk2;
    W.add(post, beam, lamp);
    this.reset();
  }
  private disposeWorld() {
    this.world.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    this.world.clear();
  }
  /** Drop per-run objects (monsters, boss, fx). */
  reset() {
    for (const m of this.meshes.values()) this.scene.remove(m);
    this.meshes.clear();
    if (this.bossG) { this.scene.remove(this.bossG); this.bossG = null; this.bossBits = null; }
    this.parts.length = 0;
    for (const tr of this.tracers) tr.visible = false;
    for (const z of this.zaps) z.visible = false;
    this.beam.visible = false;
  }

  // ---------------------------------------------------------------- cart + gun
  private buildCart() {
    const cm = sm(0x3a3d42, { metalness: 0.7, roughness: 0.6 });
    for (const b of [[1.3, 0.08, 1.2, 0, -1.05, -0.2], [1.3, 0.45, 0.08, 0, -0.85, -0.82], [0.08, 0.45, 1.2, -0.65, -0.85, -0.2], [0.08, 0.45, 1.2, 0.65, -0.85, -0.2]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b[0], b[1], b[2]), cm); m.position.set(b[3], b[4], b[5]); this.cart.add(m);
    }
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 0.12), sm(0x8a6a3a, { metalness: 0.8, roughness: 0.4 }));
    rim.position.set(0, -0.6, -0.82); this.cart.add(rim);
    // rivets on the front plate
    const rv = new THREE.SphereGeometry(0.018, 6, 4), rvm = sm(0x6a6a70, { metalness: 0.9, roughness: 0.3 });
    for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(rv, rvm); m.position.set(-0.55 + i * 0.183, -0.7, -0.775); this.cart.add(m); }
  }
  private buildGun() {
    const g = this.gun, gm = sm(0x3a3a44, { metalness: 0.35, roughness: 0.4 }), gw = sm(0x7a4422, { roughness: 0.7 }), gb = sm(0xc09a5a, { metalness: 0.5, roughness: 0.3 });
    const add = (name: string, m: THREE.Object3D) => { this.gunParts[name] = m; g.add(m); return m; };
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.55), gm); b1.position.set(0, 0, -0.25); add('body', b1);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), gm); b2.rotation.x = PI / 2; b2.position.set(0, 0.05, -0.56); add('barrel', b2);
    const b3 = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.012, 6, 10), gb); b3.position.set(0, 0.05, -0.74); add('muzzle', b3);
    const gr = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.1), gw); gr.position.set(0, -0.12, -0.04); gr.rotation.x = -0.3; add('grip', gr);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.08), gb); mag.position.set(0, -0.12, -0.26); add('mag', mag);
    // weapon-specific attachments, toggled per weapon kind
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.16), gw); pump.position.set(0, -0.02, -0.5); add('shot', pump);
    const b2b = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.42, 8), gm); b2b.rotation.x = PI / 2; b2b.position.set(0, -0.0, -0.56); pump.add(b2b); b2b.position.set(0, 0.02, -0.06);
    const drum = new THREE.Group(); drum.position.set(0, 0.05, -0.6);
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), gm); c.rotation.x = PI / 2; const a = (i / 6) * PI * 2; c.position.set(Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0); drum.add(c); }
    add('mini', drum);
    const coil = new THREE.Group(); coil.position.set(0, 0.05, -0.5);
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 5, 14), new THREE.MeshBasicMaterial({ color: 0x6ad8ff, toneMapped: false })); c.position.z = -i * 0.07; coil.add(c); }
    add('rail', coil);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 10), sm(0x4a3a5a, { metalness: 0.6, roughness: 0.4 })); tube.rotation.x = PI / 2; tube.position.set(0, 0.06, -0.5); add('gl', tube);
    const prong = new THREE.Group(); prong.position.set(0, 0.05, -0.72);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.12), new THREE.MeshBasicMaterial({ color: 0xbfe6ff, toneMapped: false })); c.position.set(s * 0.035, 0, 0); c.rotation.y = s * 0.2; prong.add(c); }
    add('tesla', prong);
    this.crys = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), new THREE.MeshBasicMaterial({ color: 0x7affd0, toneMapped: false }));
    this.crys.position.set(0, 0.09, -0.3); g.add(this.crys);
    this.flash = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.flash.position.set(0, 0.05, -0.82); g.add(this.flash);
    this.flash2 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.flash2.position.set(0, 0.05, -0.84); g.add(this.flash2);
    g.scale.setScalar(0.8);
    g.position.set(0.3, -0.28, -0.5);
    this.camera.add(g);
  }
  // ---------------------------------------------------------------- the crew in the cart
  private mates = new Map<string, { av: Avatar; gun: THREE.Group; flash: THREE.Mesh; crys: THREE.Mesh }>();
  /** Room for a crew: a longer and wider cart with a raised bench behind. */
  private widen() {
    this.cart.scale.set(1.45, 1, 1);
    const cm = sm(0x3a3d42, { metalness: 0.7, roughness: 0.6 }), wd = sm(0x5a3a22, { roughness: 0.9 });
    for (const [w, h, d, x, y, z, m] of [[1.3, 0.08, 1.9, 0, -1.05, 1.3, cm], [0.08, 0.45, 1.9, -0.65, -0.85, 1.3, cm], [0.08, 0.45, 1.9, 0.65, -0.85, 1.3, cm], [1.2, 0.3, 1, 0, -0.88, 1.7, wd]] as [number, number, number, number, number, number, THREE.Material][]) {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); this.cart.add(o);
    }
  }
  private riders(sim: MineSim, dt: number) {
    const C = sim.crew!;
    if (!this.wide) { this.wide = true; this.widen(); }
    C.riders.forEach((r, id) => {
      let q = this.mates.get(id);
      if (!q) {
        const L = this.lookOf(id), av = new Avatar(L.outfit, undefined, L.look), gun = new THREE.Group();
        const tag = textSprite(r.m.name, COOP_COL[r.m.i % COOP_COL.length], 'rgba(15,12,25,.6)', 0.45); tag.position.y = 2; av.root.add(tag);
        av.root.scale.setScalar(0.72);
        const gm = sm(0x3a3a44, { metalness: 0.35, roughness: 0.4 });
        const body = new THREE.Mesh(this.g('mgun', () => new THREE.BoxGeometry(0.08, 0.1, 0.7)), gm); body.position.z = -0.3;
        const crys = new THREE.Mesh(this.g('mcry', () => new THREE.OctahedronGeometry(0.05, 0)), new THREE.MeshBasicMaterial({ color: 0x7affd0, toneMapped: false })); crys.position.set(0, 0.08, -0.2);
        const flash = new THREE.Mesh(this.g('mfl', () => new THREE.SphereGeometry(0.1, 8, 6)), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); flash.position.z = -0.7;
        gun.add(body, crys, flash);
        this.scene.add(av.root, gun);
        this.mates.set(id, (q = { av, gun, flash, crys }));
      }
      const down = !!r.p.s, col = WEAP[(Object.keys(WEAP) as WKind[])[r.p.w] ?? 'rev'].col;
      q.av.root.position.copy(r.eye); q.av.root.position.y -= down ? 1.5 : 1.12;
      _e2.setFromQuaternion(sim.baseQ, 'YXZ');
      q.av.root.rotation.set(0, _e2.y - r.ax, r.lean * 0.25);
      q.av.update(dt);
      q.gun.visible = !down;
      q.gun.position.copy(r.eye).add(_a.set(0.22, -0.3, -0.25).applyQuaternion(r.q));
      q.gun.quaternion.copy(r.q);
      (q.flash.material as THREE.MeshBasicMaterial).opacity = r.fire;
      (q.crys.material as THREE.MeshBasicMaterial).color.setHex(col);
    });
    for (const [id, q] of this.mates) if (!C.riders.has(id)) { this.scene.remove(q.av.root, q.gun); q.av.dispose(); this.mates.delete(id); }
    for (const h of C.shots) {
      const from = h.r.eye.clone().add(_a.set(0.22, -0.3, -0.95).applyQuaternion(h.r.q)), col = h.w === 'rev' ? 0xffe6a0 : WEAP[h.w].col;
      h.r.fire = 1;
      if (h.w === 'tesla') this.zap([from, h.to]); else this.tracer(from, h.to, col, h.w === 'rail' ? 4 : 1);
      if (h.w === 'gl') this.burst(h.to, 12, 0xffa040, 5, true); else this.burst(h.to, 2, 0xffe0a0, 2, true);
    }
    C.shots.length = 0;
  }
  private wide = false;
  private setGun(k: WKind) {
    for (const n of ['shot', 'mini', 'rail', 'gl', 'tesla'] as const) this.gunParts[n].visible = n === k;
    this.gunParts.barrel.visible = k !== 'mini' && k !== 'gl';
    (this.crys.material as THREE.MeshBasicMaterial).color.setHex(WEAP[k].col);
  }

  // ---------------------------------------------------------------- monsters
  private g(n: string, f: () => THREE.BufferGeometry) { let x = this.geo.get(n); if (!x) { x = f(); this.geo.set(n, x); } return x; }
  private icon(k: string) {
    let t = this.icons.get(k);
    if (!t) { const col = k === 'heart' ? '#ff4a5a' : '#' + WEAP[k as WKind].col.toString(16).padStart(6, '0'); t = iconTex(k === 'heart' ? '❤' : WEAP[k as WKind].ic, col); this.icons.set(k, t); }
    return t;
  }
  private mk(e: Ent): THREE.Object3D {
    const g = new THREE.Group(), add = (m: THREE.Object3D) => { g.add(m); return m; };
    switch (e.k) {
      case 'bat': {
        add(new THREE.Mesh(this.g('bb', () => new THREE.SphereGeometry(0.22, 10, 8)), sm(0x2a1a22, { roughness: 0.8 })));
        const em = new THREE.MeshBasicMaterial({ color: 0xff4a3a, toneMapped: false });
        for (const s of [-1, 1]) {
          const ey = add(new THREE.Mesh(this.g('be', () => new THREE.SphereGeometry(0.045, 6, 5)), em)); ey.position.set(s * 0.08, 0.05, 0.19);
          const w = add(new THREE.Mesh(this.g('bw', () => new THREE.ConeGeometry(0.3, 0.62, 3)), sm(0x3a2030, { side: THREE.DoubleSide })));
          w.scale.z = 0.1; w.rotation.z = (s * PI) / 2; w.position.x = s * 0.4; g.userData['w' + s] = w;
        }
        g.userData.eyeM = em;
        break;
      }
      case 'slime': {
        const b = add(new THREE.Mesh(this.g('sb', () => new THREE.SphereGeometry(0.55, 14, 10)), sm(0xff5a10, { emissive: 0xff3a00, emissiveIntensity: 0.8, roughness: 0.35 })));
        b.scale.y = 0.75; b.position.y = 0.3; g.userData.body = b;
        // split slimes hang off the rail sides like drips
        if (e.side) { b.scale.set(0.85, 1.3, 0.85); b.position.y = -0.2; }
        for (const s of [-1, 1]) { const ey = add(new THREE.Mesh(this.g('se', () => new THREE.SphereGeometry(0.08, 8, 6)), new THREE.MeshBasicMaterial({ color: 0x200800 }))); ey.position.set(s * 0.18, 0.42, 0.45); }
        g.scale.setScalar(e.big ? 1.45 : e.hp0 === 1 ? 0.6 : 1);
        break;
      }
      case 'tnt': {
        const b = add(new THREE.Mesh(this.g('tb', () => new THREE.CylinderGeometry(0.35, 0.35, 0.8, 12)), sm(0xb0281a, { roughness: 0.6 }))); b.position.y = 0.4;
        for (const y of [0.2, 0.6]) { const rr = add(new THREE.Mesh(this.g('tr', () => new THREE.TorusGeometry(0.36, 0.04, 6, 16)), sm(0x222222, { metalness: 0.8 }))); rr.rotation.x = PI / 2; rr.position.y = y; }
        const fu = add(new THREE.Mesh(this.g('tf', () => new THREE.SphereGeometry(0.05, 6, 5)), new THREE.MeshBasicMaterial({ color: 0xffd060, toneMapped: false }))); fu.position.y = 0.86; g.userData.fuse = fu;
        break;
      }
      case 'gem': add(new THREE.Mesh(this.g('gm', () => new THREE.OctahedronGeometry(0.32, 0)), sm(0x6affd0, { emissive: 0x2affb0, emissiveIntensity: 1.4, roughness: 0.2 }))); break;
      case 'crate': case 'heart': {
        const m = add(new THREE.Mesh(this.g('pi', () => new THREE.IcosahedronGeometry(0.3, 0)), sm(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.2, flatShading: true })));
        const ring = add(new THREE.Mesh(this.g('pr', () => new THREE.TorusGeometry(0.52, 0.03, 6, 24)), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, toneMapped: false })));
        const sp = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: this.icon(e.k === 'heart' ? 'heart' : e.opts![0]), depthWrite: false })));
        sp.scale.setScalar(0.62); sp.position.y = 0.78;
        g.userData.core = m; g.userData.ring = ring; g.userData.icon = sp; g.userData.shown = '';
        break;
      }
      case 'sent': {
        const am = sm(0x4a4048, { roughness: 0.95, flatShading: true }), r = rng(e.id);
        for (let i = 0; i < 7; i++) {
          const b = add(new THREE.Mesh(this.g('stb', () => new THREE.BoxGeometry(1, 1, 1)), am)); b.scale.set(0.5 + r() * 0.4, 0.5 + r() * 0.4, 0.4 + r() * 0.3);
          const a = (i / 7) * PI * 2; b.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.42, -0.2 * r()); b.rotation.set(r(), r(), 0);
        }
        const eye = add(new THREE.Mesh(this.g('ste', () => new THREE.SphereGeometry(0.24, 14, 10)), sm(0xff6a3a, { emissive: 0xff4a1a, emissiveIntensity: 1.6 }))); eye.position.z = 0.25; g.userData.eye = eye;
        break;
      }
      case 'spider': {
        const bm = sm(0x1a1418, { roughness: 0.6 });
        const b = add(new THREE.Mesh(this.g('spb', () => new THREE.SphereGeometry(0.32, 12, 9)), bm)); b.scale.set(1, 0.8, 1.25);
        const h = add(new THREE.Mesh(this.g('sph', () => new THREE.SphereGeometry(0.18, 10, 8)), bm)); h.position.z = 0.38;
        const em = new THREE.MeshBasicMaterial({ color: 0x7aff4a, toneMapped: false });
        for (let i = 0; i < 4; i++) { const ey = add(new THREE.Mesh(this.g('spe', () => new THREE.SphereGeometry(0.03, 5, 4)), em)); ey.position.set((i % 2 ? 1 : -1) * (0.05 + (i > 1 ? 0.05 : 0)), 0.07 - (i > 1 ? 0.04 : 0), 0.53); }
        const legs: THREE.Mesh[] = [];
        for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 4; i++) {
          const lg = add(new THREE.Mesh(this.g('spl', () => { const gg = new THREE.BoxGeometry(0.04, 0.04, 0.7); gg.translate(0, 0, 0.35); return gg; }), bm)) as THREE.Mesh;
          lg.position.set(s * 0.2, 0, 0.2 - i * 0.15); lg.rotation.y = s * (PI / 2 - 0.4 + i * 0.25); lg.rotation.x = 0.5; legs.push(lg);
        }
        g.userData.legs = legs;
        const th = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]), new THREE.LineBasicMaterial({ color: 0xcfd8dc, transparent: true, opacity: 0.5 }));
        th.frustumCulled = false; this.scene.add(th); g.userData.thread = th;
        break;
      }
      case 'fall': case 'rock': {
        const m = add(new THREE.Mesh(this.g('rk', () => new THREE.DodecahedronGeometry(0.42, 0)), sm(e.k === 'fall' ? 0x5a4a40 : 0x6a5a50, { roughness: 1, flatShading: true })));
        if (e.k === 'fall') m.scale.setScalar(1.7);
        break;
      }
      case 'fire': {
        add(new THREE.Mesh(this.g('fi', () => new THREE.SphereGeometry(0.3, 10, 8)), sm(0xffa030, { emissive: 0xff5a00, emissiveIntensity: 2.2 })));
        add(new THREE.Mesh(this.g('fh', () => new THREE.SphereGeometry(0.55, 10, 8)), new THREE.MeshBasicMaterial({ color: 0xff6a10, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
        break;
      }
      default: break;
    }
    const mats: [THREE.MeshStandardMaterial, THREE.Color, number][] = [];
    g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m?.isMeshStandardMaterial) mats.push([m, m.emissive.clone(), m.emissiveIntensity]); });
    g.userData.mats = mats;
    this.scene.add(g);
    return g;
  }
  private killMesh(id: number) {
    const m = this.meshes.get(id);
    if (!m) return;
    if (m.userData.thread) this.scene.remove(m.userData.thread);
    this.scene.remove(m);
    m.traverse((o) => { const mm = (o as THREE.Mesh).material as THREE.Material; if (mm && (o as THREE.Mesh).isMesh && mm !== this.lavaM) mm.dispose(); });
    this.meshes.delete(id);
  }

  // ---------------------------------------------------------------- boss
  private mkBoss() {
    const g = new THREE.Group(), stM = sm(0x4a3a34, { roughness: 0.95, flatShading: true }), r = rng(5), rocks: THREE.Mesh[] = [];
    for (let i = 0; i < 44; i++) {
      const b = new THREE.Mesh(this.g('stb', () => new THREE.BoxGeometry(1, 1, 1)), stM);
      b.scale.set(0.8 + r() * 0.8, 0.8 + r() * 0.8, 0.8 + r() * 0.8);
      const a = r() * PI * 2, rr = 0.6 + r() * 1.7;
      b.position.set(Math.cos(a) * rr * 1.3, Math.sin(a) * rr, -1 + r() * 1.4); b.rotation.set(r(), r(), 0);
      b.userData.home = b.position.clone();
      g.add(b); rocks.push(b);
    }
    const vein = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.08, 6, 24), new THREE.MeshBasicMaterial({ color: 0xff6a20, toneMapped: false }));
    vein.position.z = 1.0; g.add(vein);
    const eyeM = sm(0xffe080, { emissive: 0xff8a20, emissiveIntensity: 1.4 });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.9, 22, 16), eyeM); eye.position.copy(EYE); g.add(eye);
    const pu = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), new THREE.MeshBasicMaterial({ color: 0x140400 })); pu.position.set(0, 0, 0.78); eye.add(pu);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(1.02, 18, 12, 0, PI * 2, 0, PI / 2), sm(0x3a2e2a, { roughness: 1, flatShading: true, side: THREE.DoubleSide }));
    lid.position.copy(EYE); lid.rotation.x = PI / 2; g.add(lid);
    const weak: THREE.Mesh[] = [], weakM: THREE.MeshStandardMaterial[] = [];
    for (const [x, y] of [[-2, 1.4], [2, 1.4], [-1.7, -1.5], [1.7, -1.5]]) {
      const m = sm(0x7affd0, { emissive: 0x2affb0, emissiveIntensity: 1.6 });
      const w = new THREE.Mesh(this.g('bw2', () => new THREE.OctahedronGeometry(0.48, 0)), m); w.position.set(x, y, 1.15); g.add(w); weak.push(w); weakM.push(m);
    }
    this.scene.add(g);
    this.bossG = g;
    this.bossBits = { eye, pu, lid, vein, weak, rocks, eyeM, weakM };
  }
  private bossSync(sim: MineSim, dt: number) {
    const B = sim.boss;
    if (!B || B.dead) { if (this.bossG && (!B || B.dead)) { this.scene.remove(this.bossG); this.bossG = null; this.bossBits = null; } return; }
    if (!this.bossG) this.mkBoss();
    const g = this.bossG!, bb = this.bossBits!;
    g.position.copy(B.p);
    if (B.az.lengthSq() > 0.5) g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(B.ax, new V3(0, 1, 0), B.az));
    if (B.dying > 0) g.position.add(_a.set((Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.16, 0));
    const lp = bb.eye.worldToLocal(sim.eye.clone()).normalize();
    bb.pu.position.set(lp.x * 0.55, lp.y * 0.55, 0.78);
    bb.vein.rotation.z += dt * (B.ph === 3 ? 2 : 0.6);
    (bb.vein.material as THREE.MeshBasicMaterial).color.setHSL(0.05, 1, 0.45 + 0.15 * Math.sin(B.t * (B.ph === 3 ? 9 : 4)));
    bb.eyeM.emissive.setHex(B.eye.fl > 0 ? 0xffffff : 0xff8a20);
    bb.eyeM.emissiveIntensity = B.eye.fl > 0 ? 2 : (B.open && B.ph >= 2 ? 1.6 : 0.5) + 0.4 * Math.sin(B.t * 4);
    bb.lid.scale.set(1, Math.max(0.001, B.ph >= 2 ? B.lid : 1), 1);
    bb.lid.visible = bb.lid.scale.y > 0.05;
    B.weak.forEach((w, i) => { bb.weak[i].visible = !w.dead; bb.weakM[i].emissive.setHex(w.fl > 0 ? 0xffffff : 0x2affb0); bb.weak[i].rotation.y += dt * 1.5; });
    if (B.ph === 3) bb.rocks.forEach((p, i) => { if (i % 4 === 0) { const a = B.t * 1.5 + i; p.position.x = Math.cos(a) * 3.2; p.position.y = Math.sin(a) * 2.6; } });
    if (B.dying > 0 && Math.random() < dt * 14) { const pp = sim.bossPt(EYE, new V3()).add(_a.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 2)); this.burst(pp, 14, 0xffa040, 6, true); this.lavLight(pp, 60); }
  }

  // ---------------------------------------------------------------- particles / fx
  private burst(p: THREE.Vector3, n: number, col: number, sp = 4, add = false, grav = 9) {
    if (this.parts.length > PCAP * 1.6) n = Math.min(n, 4);
    for (let i = 0; i < n; i++) {
      const l = 0.35 + Math.random() * 0.55;
      this.parts.push({ p: p.clone(), v: new V3(Math.random() * 2 - 1, Math.random() * 1.6 - 0.2, Math.random() * 2 - 1).multiplyScalar(sp), l, l0: l, g: grav, s: 0.6 + Math.random(), c: new THREE.Color(col), add });
    }
  }
  private lavLight(p: THREE.Vector3, i: number) { const l = this.lav[0]; this.lav.push(this.lav.shift()!); l.position.copy(p); l.intensity = i; l.userData.t = i; }
  private tracer(from: THREE.Vector3, to: THREE.Vector3, col: number, w = 1) {
    const t = this.tracers[0]; this.tracers.push(this.tracers.shift()!);
    t.position.copy(from); t.lookAt(to); t.scale.set(w, w, from.distanceTo(to)); t.visible = true;
    const m = t.material as THREE.MeshBasicMaterial; m.opacity = 0.9; m.color.setHex(col);
  }
  private zap(pts: THREE.Vector3[]) {
    const z = this.zaps[0]; this.zaps.push(this.zaps.shift()!);
    const pa = z.geometry.attributes.position as THREE.BufferAttribute;
    const seg = pa.count - 1;
    for (let i = 0; i <= seg; i++) {
      const f = (i / seg) * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(f)), u = f - k;
      _a.lerpVectors(pts[k], pts[k + 1], u);
      if (i > 0 && i < seg) _a.add(_b.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.35));
      pa.setXYZ(i, _a.x, _a.y, _a.z);
    }
    pa.needsUpdate = true;
    z.visible = true; (z.material as THREE.LineBasicMaterial).opacity = 1;
  }
  /** Turn sim events into visuals. Returns nothing; the shell handles sounds and pops. */
  fx(sim: MineSim, ev: Ev) {
    switch (ev.k) {
      case 'shot': {
        const from = this.flash.getWorldPosition(new V3()), col = WEAP[ev.w].col;
        (this.flash.material as THREE.MeshBasicMaterial).opacity = 1;
        (this.flash2.material as THREE.MeshBasicMaterial).opacity = 0.9;
        (this.flash2.material as THREE.MeshBasicMaterial).color.setHex(ev.w === 'rev' ? 0xffc060 : col);
        this.flash2.rotation.z = Math.random() * PI;
        this.mz.intensity = ev.w === 'mini' ? 20 : 34; this.mz.color.setHex(ev.w === 'rev' ? 0xffd08a : col);
        this.gun.position.z = ev.w === 'shot' || ev.w === 'rail' ? -0.36 : -0.42;
        if (ev.w !== 'tesla') for (const to of ev.to) this.tracer(from, to, ev.w === 'rev' ? 0xffe6a0 : col, ev.w === 'rail' ? 4 : ev.w === 'shot' ? 0.7 : ev.w === 'mini' ? 1.4 : 1);
        if (ev.w === 'tesla' && ev.to[0]) this.zap([from, ev.to[0]]);
        break;
      }
      case 'zap': this.zap(ev.pts); for (const p of ev.pts) this.burst(p, 4, 0xbfe6ff, 3, true); break;
      case 'hit': this.burst(ev.p, 4, 0xffe0a0, 2, true); break;
      case 'ric': this.burst(ev.p, 6, 0xfff0c0, 3, true, 4); break;
      case 'bossHit': this.burst(ev.p, 5, 0xffe0a0, 2.5, true); break;
      case 'weakDown': this.burst(ev.p, 36, 0x6affd0, 7, true); this.lavLight(ev.p, 60); break;
      case 'boom': this.burst(ev.p, ev.big ? 44 : 16, 0xffa040, ev.big ? 9 : 5, true); this.burst(ev.p, ev.big ? 20 : 6, 0x3a2a20, ev.big ? 6 : 3); this.lavLight(ev.p, ev.big ? 90 : 40); break;
      case 'pick': this.burst(ev.p, 24, ev.w === 'heart' ? 0xff4a5a : WEAP[ev.w].col, 5, true); break;
      case 'kill': {
        const e = ev.e, p = ev.p;
        const col: Partial<Record<string, number>> = { bat: 0x5a2a3a, gem: 0x6affd0, spider: 0x2a3a1a, sent: 0x5a5058, fall: 0x6a5a50, rock: 0x6a5a50, fire: 0xffa040, slime: 0xff6a10 };
        if (e.k === 'slime') this.burst(p, 22, 0xff6a10, 5, true);
        else if (e.k === 'gem') this.burst(p, 18, 0x6affd0, 4, true);
        else if (e.k === 'sent') { this.burst(p, 26, 0x5a5058, 6); this.burst(p, 10, 0xff6a3a, 4, true); }
        else if (e.k === 'spider') { this.burst(p, 18, 0x2a3a1a, 4); this.burst(p, 8, 0x7aff4a, 3, true); }
        else if (e.k === 'fire') this.burst(p, 16, 0xffa040, 5, true);
        else if (col[e.k] !== undefined) this.burst(p, e.k === 'fall' ? 30 : 12, col[e.k]!, e.k === 'fall' ? 6 : 4);
        this.killMesh(e.id);
        break;
      }
      case 'snd':
        if (ev.n === 'splat' && ev.p) this.burst(ev.p.clone().add(_a.set(0, 0.5, 0)), 20, 0xff6a10, 5, true);
        if (ev.n === 'fire' && ev.p) this.burst(ev.p, 16, 0xff8a20, 5, true);
        if (ev.n === 'crack' && ev.p && sim.secIdx === 4) this.burst(ev.p, 16, 0x7a6a5a, 4);
        break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- frame
  private blend(u: number, key: 'fog' | 'hemi' | 'acc', out: THREE.Color): THREE.Color {
    const i = secI(u), a = SEC[i], b = SEC[Math.min(i + 1, SEC.length - 1)], k = b === a ? 0 : Math.max(0, Math.min(1, (u - (b.u - 0.025)) / 0.025));
    return out.copy(_c1.setHex(a[key])).lerp(_c2.setHex(b[key]), k);
  }
  private blendN(u: number, key: 'fd'): number {
    const i = secI(u), a = SEC[i], b = SEC[Math.min(i + 1, SEC.length - 1)], k = b === a ? 0 : Math.max(0, Math.min(1, (u - (b.u - 0.025)) / 0.025));
    return a[key] + (b[key] - a[key]) * k;
  }
  render(sim: MineSim, dt: number) {
    const cam = this.camera, u = sim.u, tr = sim.track;
    cam.position.copy(sim.eye);
    cam.quaternion.copy(sim.q);
    if (sim.shake > 0) { cam.position.x += (Math.random() - 0.5) * sim.shake * 0.25; cam.position.y += (Math.random() - 0.5) * sim.shake * 0.25; }
    const fov = 72 + Math.max(0, sim.sp - 8) * 2;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
    // cart on the rails: track pose, not the aim
    this.cart.position.copy(tr.pos(sim.s, _a)).add(_b.set(0, 1.35, 0));
    this.cart.quaternion.copy(sim.baseQ);
    this.head.position.copy(cam.position);
    this.head.target.position.copy(cam.position).add(sim.dir.clone().multiplyScalar(10));
    this.cartL.position.copy(this.cart.position).add(_a.set(0, 0.6, 0));
    this.acc.position.copy(tr.pos(Math.min(sim.len, sim.s + 12), _a)).add(_b.set(0, 2.2, 0));
    this.blend(u, 'acc', this.acc.color);
    this.blend(u, 'fog', this.fog.color);
    (this.scene.background as THREE.Color).copy(this.fog.color).multiplyScalar(0.5);
    this.fog.density = this.blendN(u, 'fd');
    this.blend(u, 'hemi', this.hemi.color);
    this.lavaM.color.setHSL(0.03 + 0.012 * Math.sin(sim.t * 2), 1, 0.36 + 0.05 * Math.sin(sim.t * 3.3));
    this.mz.position.copy(this.flash.getWorldPosition(_a));
    this.mz.intensity = Math.max(0, this.mz.intensity - dt * 300);
    const fm = this.flash.material as THREE.MeshBasicMaterial, fm2 = this.flash2.material as THREE.MeshBasicMaterial;
    fm.opacity = Math.max(0, fm.opacity - dt * 14); fm2.opacity = Math.max(0, fm2.opacity - dt * 16);
    // gun: reload tilt, recoil return, per-weapon parts
    this.setGun(sim.w);
    const relA = sim.rel > 0 ? Math.sin(Math.max(0, Math.min(1, 1 - sim.rel / 1.0)) * PI) : 0;
    const bob = Math.sin(sim.t * sim.sp * 1.6) * 0.012;
    this.gun.position.z += (-0.5 - this.gun.position.z) * Math.min(1, dt * 14);
    this.gun.rotation.x = sim.kick * 5 - relA * 0.6;
    this.gun.rotation.z = relA * 0.5;
    this.gun.position.y = -0.28 - relA * 0.12 + bob * 0.5;
    this.gunParts.mag.position.y = -0.12 - (sim.relS === 0 && sim.rel > 0 ? relA * 0.25 : 0);
    this.gunParts.mini.rotation.z += dt * (sim.w === 'mini' ? 30 : 0);
    this.crys.rotation.y += dt * 3;
    for (const l of this.lav) if (l.userData.t > 0) { l.userData.t = Math.max(0, l.userData.t - dt * 120); l.intensity = l.userData.t; }
    for (const t of this.tracers) if (t.visible) { const m = t.material as THREE.MeshBasicMaterial; m.opacity -= dt * 12; if (m.opacity <= 0) t.visible = false; }
    for (const z of this.zaps) if (z.visible) { const m = z.material as THREE.LineBasicMaterial; m.opacity -= dt * 7; if (m.opacity <= 0) z.visible = false; }
    // ambience particles
    const si = sim.secIdx;
    if (Math.random() < dt * 30 && sim.sp > 7) {
      const t1 = tr.tan(sim.s, _a), t2 = tr.tan(sim.s + 4, _b), curv = t1.x * t2.z - t1.z * t2.x;
      if (Math.abs(curv) > 0.04) this.burst(tr.at(sim.s - 0.6, curv > 0 ? 0.5 : -0.5, 0), 2, 0xffc060, 2.5, true, 6);
    }
    if (si === 3 && Math.random() < dt * 6) this.burst(cam.position.clone().add(_a.set(Math.random() * 4 - 2, 1.5, Math.random() * 4 - 2)).addScaledVector(sim.dir, 4), 1, 0x8adcff, 0.2, true, 9);
    if (si === 2 && Math.random() < dt * 10) this.burst(tr.at(sim.s + 4 + Math.random() * 16, Math.random() * 8 - 4, -2.8), 1, 0xff8a30, 1, true, -2);
    // monsters
    const near = sim.s + 70;
    for (const e of sim.E) {
      if (e.dead) { if (this.meshes.has(e.id)) this.killMesh(e.id); continue; }
      if (e.k === 'gey') continue;
      if (!e.free && e.s > near) continue;
      let m = this.meshes.get(e.id);
      if (!m) { m = this.mk(e); this.meshes.set(e.id, m); }
      m.position.copy(e.p);
      this.anim(sim, e, m, dt);
    }
    for (const [id] of this.meshes) if (!sim.E.some((e) => e.id === id && !e.dead)) this.killMesh(id);
    this.bossSync(sim, dt);
    if (sim.crew) this.riders(sim, dt);
    // beam
    if (sim.beamLine(_a, _b)) {
      const bm = sim.boss!.beam!;
      this.beam.visible = true;
      this.beam.position.copy(_a); this.beam.lookAt(_b);
      const L = _a.distanceTo(_b) + 30, mat = this.beam.material as THREE.MeshBasicMaterial;
      if (bm.st === 0) { const w = 0.05 + 0.03 * Math.sin(bm.t * 40); this.beam.scale.set(w, w, L); mat.opacity = 0.25 + 0.25 * Math.sin(bm.t * 25); mat.color.setHex(0xff3a2a); }
      else { const w = 0.45 * (1 - bm.t / 0.5) + 0.1; this.beam.scale.set(w, w, L); mat.opacity = 0.85; mat.color.setHex(0xffb060); if (Math.random() < 0.6) this.burst(_b.clone().addScaledVector(sim.dir, 2), 2, 0xffa040, 3, true); }
    } else this.beam.visible = false;
    this.partStep(dt);
  }
  private anim(sim: MineSim, e: Ent, m: THREE.Object3D, dt: number) {
    const U = m.userData, t = sim.t;
    const mats = U.mats as [THREE.MeshStandardMaterial, THREE.Color, number][];
    if (e.fl > 0) for (const [mm] of mats) { mm.emissive.setRGB(1, 1, 1); mm.emissiveIntensity = 1.4; }
    else if (U.flashed) for (const [mm, c, i] of mats) { mm.emissive.copy(c); mm.emissiveIntensity = i; }
    U.flashed = e.fl > 0;
    switch (e.k) {
      case 'bat': {
        m.lookAt(sim.eye);
        const ph = e.ph ?? 0;
        U.w1.rotation.x = Math.sin(ph) * 0.8; U['w-1'].rotation.x = -Math.sin(ph) * 0.8;
        const wn = e.st === 1 && e.t > 0.9;
        m.scale.setScalar(wn ? 1 + 0.3 * Math.abs(Math.sin(e.t * 18)) : e.st === 2 ? 1.1 : 1);
        (U.eyeM as THREE.MeshBasicMaterial).color.setHex(wn || e.st === 2 ? 0xffffff : 0xff4a3a);
        break;
      }
      case 'slime': {
        const tt = sim.track.tan(e.s, _a);
        m.lookAt(_b.copy(e.p).sub(tt));
        U.body.scale.y = (e.side ? 1.3 : 0.75) * (1 + 0.14 * Math.sin(t * 6 + e.s));
        break;
      }
      case 'tnt': U.fuse.scale.setScalar(1 + 0.5 * Math.sin(t * 20)); break;
      case 'gem': m.rotation.y += dt * 2; break;
      case 'crate': case 'heart': {
        U.core.rotation.y += dt * 1.5; U.ring.rotation.x += dt * 2;
        m.position.y += Math.sin(t * 3 + e.s) * 0.06;
        const k = e.k === 'heart' ? 'heart' : e.opts![sim.crateIdx(e)];
        if (U.shown !== k) {
          U.shown = k;
          (U.icon.material as THREE.SpriteMaterial).map = this.icon(k);
          const col = k === 'heart' ? 0xff4a5a : WEAP[k as WKind].col;
          const cm = U.core.material as THREE.MeshStandardMaterial; cm.color.setHex(col); cm.emissive.setHex(col);
          for (const it of mats) if (it[0] === cm) it[1].setHex(col);
          (U.ring.material as THREE.MeshBasicMaterial).color.setHex(col);
          U.pulse = 1;
        }
        if (U.pulse > 0) { U.pulse -= dt * 4; U.icon.scale.setScalar(0.62 * (1 + Math.max(0, U.pulse) * 0.35)); }
        break;
      }
      case 'sent': {
        m.lookAt(sim.eye);
        if (e.fl <= 0) { const em = U.eye.material as THREE.MeshStandardMaterial; em.emissiveIntensity = 1.2 + ((e.ph ?? 1) < 0.6 ? 1.6 * Math.sin(t * 30) : 0.4 * Math.sin(t * 4)); }
        break;
      }
      case 'spider': {
        if (e.st === 3) m.lookAt(sim.eye);
        else m.lookAt(_b.copy(sim.eye).setY(e.p.y));
        U.legs.forEach((lg: THREE.Mesh, i: number) => (lg.rotation.x = 0.5 + Math.sin(t * (e.st === 3 ? 24 : 6) + i) * 0.25));
        const th = U.thread as THREE.Line;
        th.visible = e.st < 3;
        if (th.visible) { const pa = th.geometry.attributes.position as THREE.BufferAttribute; const top = sim.track.pos(e.s, _a).y + e.y0! + 0.5; pa.setXYZ(0, e.p.x, top, e.p.z); pa.setXYZ(1, e.p.x, e.p.y, e.p.z); pa.needsUpdate = true; }
        break;
      }
      case 'fall': {
        if (e.st === 1 && Math.random() < dt * 14) this.burst(e.p.clone().add(_a.set(Math.random() - 0.5, 0.3, Math.random() - 0.5)), 1, 0x8a7a6a, 0.3, false, 6);
        if (e.st === 2) m.rotation.x += dt * 3;
        break;
      }
      case 'rock': m.rotation.x += dt * 4; break;
      case 'fire': if (Math.random() < dt * 30) this.burst(e.p, 1, 0xff7a20, 0.6, true, -1); break;
      default: break;
    }
  }
  private partStep(dt: number) {
    let n = 0, a = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.l -= dt;
      if (p.l <= 0) { this.parts.splice(i, 1); continue; }
      p.v.y -= p.g * dt; p.p.addScaledVector(p.v, dt);
      const im = p.add ? this.pA : this.pN, k = p.add ? a++ : n++;
      if (k >= PCAP) continue;
      O.position.copy(p.p); O.rotation.set(0, 0, 0); O.scale.setScalar(p.s * (p.add ? Math.min(1, (p.l / p.l0) * 1.5) : 1)); O.updateMatrix();
      im.setMatrixAt(k, O.matrix); im.setColorAt(k, p.c);
    }
    for (let i = n; i < this.pN.count && i < PCAP; i++) this.pN.setMatrixAt(i, ZM);
    for (let i = a; i < PCAP; i++) this.pA.setMatrixAt(i, ZM);
    for (const im of [this.pN, this.pA]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }
  /** Screen position (CSS px) of a world point, or null when off-screen / behind. */
  project(p: THREE.Vector3, w: number, h: number): [number, number] | null {
    const v = _a.copy(p).project(this.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null;
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  }
  bossVisible(): boolean { return !!this.bossG; }
  dispose() {
    for (const q of this.mates.values()) { this.scene.remove(q.av.root); q.av.dispose(); }
    this.reset();
    this.disposeWorld();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mm = m.material as THREE.Material | THREE.Material[]; if (Array.isArray(mm)) mm.forEach((x) => x.dispose()); else mm?.dispose(); });
    for (const g of this.geo.values()) g.dispose();
    for (const t of this.icons.values()) t.dispose();
  }
}
export { BOSS_U };
