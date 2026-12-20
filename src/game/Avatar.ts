/**
 * Procedural rigged character used for the local player (third person), remote players and NPCs.
 * Skinned mesh from `body.ts`; pose is driven by `state` (speed, airborne, emote) and blended per bone.
 * Look = style (mesh variant) + body (0 masculine … 1 feminine build), synced over the network.
 */
import * as THREE from 'three';
import { mat, sphere } from '@/engine/build';
import { outfitById, type Outfit } from './outfits';
import { HAIRSTYLES, defaultHair, type HairStyle } from './hair';
import { B, SLOT, SLOTS, bodyGeometry, makeSkeleton, styleFlat, styleNeon, type BodyStyle, BODY_STYLES } from './body';
export type { Outfit, BodyStyle };

export const EMOTES = ['wave', 'dance', 'laugh', 'heart', 'angry', 'sit'] as const;
export type Emote = (typeof EMOTES)[number];
const EMOJI: Record<Emote, string> = { wave: '👋', dance: '💃', laugh: '😂', heart: '❤️', angry: '😠', sit: '🪑' };

export interface AvatarState {
  speed: number; // 0..1 walk, >1 run
  air: boolean;
  flip: number; // 0..2PI
  emote: Emote | null;
}
export interface Look { style: BodyStyle; body: number; hair?: HairStyle }
export const DEFAULT_LOOK: Look = { style: 'soft', body: 0.25 };
/** Compact wire form: "soft:25:crop". */
export const lookToStr = (l: Look): string => `${l.style}:${Math.round(l.body * 100)}${l.hair ? ':' + l.hair : ''}`;
export function lookFromStr(s: string | undefined | null): Look {
  const [st, b, h] = String(s ?? '').split(':');
  const style = (BODY_STYLES as string[]).includes(st) ? (st as BodyStyle) : DEFAULT_LOOK.style;
  const n = Number(b);
  const hair = (HAIRSTYLES as readonly string[]).includes(h) ? (h as HairStyle) : undefined;
  return { style, body: s && Number.isFinite(n) ? Math.min(1, Math.max(0, n / 100)) : DEFAULT_LOOK.body, hair };
}

const NB = 19;
const L = THREE.MathUtils.lerp;

export class Avatar {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private mesh: THREE.SkinnedMesh | null = null;
  private bones: THREE.Bone[] = [];
  private tgt = Array.from({ length: NB }, () => new THREE.Vector3());
  private cur = Array.from({ length: NB }, () => new THREE.Vector3());
  private hipY = 0;
  private hat = new THREE.Group();
  private mats: THREE.MeshStandardMaterial[];
  private phase = 0;
  private time = 0;
  private emoteT = 0;
  private bubble: THREE.Sprite | null = null;
  private bubbleT = 0;
  private nameTag: THREE.Sprite | null = null;
  state: AvatarState = { speed: 0, air: false, flip: 0, emote: null };
  outfitId = 'default';
  look: Look = { ...DEFAULT_LOOK };
  private outfit: Outfit = outfitById('default');

  constructor(outfit: string | Outfit = 'default', name?: string, look?: Look | string) {
    this.mats = Array.from({ length: SLOTS }, (_, i) =>
      mat(0xffffff, { roughness: [0.55, 0.8, 0.85, 0.6, 0.85, 0.4, 0.15, 0.2, 0.2, 0.6][i], side: i === SLOT.hair ? THREE.DoubleSide : THREE.FrontSide }, false));
    this.mats[SLOT.eye].color.setHex(0x17131f);
    this.mats[SLOT.eye].emissive.setHex(0x2a2238);
    this.mats[SLOT.white].color.setHex(0xf4f1ee);
    this.mats[SLOT.iris].color.setHex(0x6b4a2e);
    this.mats[SLOT.lip].color.setHex(0x7a3a3a);
    this.root.add(this.body);
    if (look) this.look = typeof look === 'string' ? lookFromStr(look) : { ...look };
    this.rebuild();
    this.setOutfit(outfit);
    if (name) this.setName(name);
  }

  /** Change mesh variant / build. Cheap: geometry is cached per (style, 5%-step). */
  setLook(look: Look | string): void {
    const l = typeof look === 'string' ? lookFromStr(look) : look;
    if (l.style === this.look.style && Math.abs(l.body - this.look.body) < 0.01 && l.hair === this.look.hair && this.mesh) return;
    this.look = { ...l };
    this.rebuild();
    this.setOutfit(this.outfit);
  }

  private rebuild(): void {
    if (this.mesh) { this.body.remove(this.mesh); this.mesh.skeleton.dispose(); }
    const { style, body } = this.look;
    const bg = bodyGeometry(style, body, this.look.hair ?? defaultHair(body));
    const { bones, skeleton } = makeSkeleton(bg.t, style);
    const flat = styleFlat(style);
    this.mats.forEach((m, i) => { m.flatShading = flat && i !== SLOT.eye; m.needsUpdate = true; });
    const mesh = new THREE.SkinnedMesh(bg.geo, this.mats);
    mesh.castShadow = true;
    mesh.frustumCulled = true;
    mesh.add(bones[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton);
    this.body.add(mesh);
    this.mesh = mesh;
    this.bones = bones;
    this.hipY = bones[0].position.y;
    this.body.scale.setScalar(L(1, 0.955, bg.t));
    // hat follows the head bone; old hat models were sized for a 0.17 m head
    const hr = 0.108 * (style === 'soft' ? 1.62 : style === 'facet' ? 1.12 : 1);
    this.hat.position.set(0, hr * (style === 'soft' ? 0.92 : 1.04), 0.004);
    this.hat.scale.set(hr * 1.1 / 0.17, hr * 1.14 / 0.17, hr * 1.12 / 0.17);
    bones[B.head].add(this.hat);
    for (const v of this.cur) v.set(0, 0, 0);
  }

  setOutfit(id: string | Outfit): void {
    const o: Outfit = typeof id === 'string' ? outfitById(id) : id;
    this.outfit = o;
    this.outfitId = o.id;
    const M = this.mats;
    M[SLOT.top].color.setHex(o.shirt);
    M[SLOT.bottom].color.setHex(o.pants);
    M[SLOT.skin].color.setHex(o.skin);
    M[SLOT.hair].color.setHex(o.hair);
    M[SLOT.shoes].color.setHex(o.shoes);
    M[SLOT.top].emissive.setHex(o.glow ? o.hair : 0);
    M[SLOT.top].emissiveIntensity = o.glow ? 0.25 : 0;
    const neon = o.glow ? o.hair : (o.hatColor ?? 0xb46bff);
    M[SLOT.accent].color.setHex(neon);
    M[SLOT.accent].emissive.setHex(neon);
    M[SLOT.accent].emissiveIntensity = styleNeon(this.look.style) ? 1.6 : 0;
    this.hat.clear();
    const hc = mat(o.hatColor ?? 0xffffff, { roughness: 0.5, metalness: o.hat === 'crown' ? 0.9 : 0.1 });
    switch (o.hat) {
      case 'cap': {
        const c = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hc);
        c.position.y = 0.03;
        const v = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 20, 1, false, -Math.PI / 2, Math.PI), hc);
        v.position.set(0, 0.04, -0.12);
        this.hat.add(c, v);
        break;
      }
      case 'beanie': {
        const c = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hc);
        c.scale.y = 1.15;
        this.hat.add(c);
        sphere(0.05, hc, { y: 0.22, parent: this.hat }, 10);
        break;
      }
      case 'crown': {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.12, 8, 1, true), hc);
        c.position.y = 0.2;
        this.hat.add(c);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 4), hc);
          sp.position.set(Math.sin(a) * 0.14, 0.3, Math.cos(a) * 0.14);
          this.hat.add(sp);
        }
        break;
      }
      case 'halo': {
        const h = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 32), mat(o.hatColor ?? 0xffe58a, { emissive: o.hatColor ?? 0xffe58a, emissiveIntensity: 2 }, false));
        h.rotation.x = Math.PI / 2;
        h.position.y = 0.3;
        this.hat.add(h);
        break;
      }
      case 'catEars':
      case 'dogEars':
        for (const s of [-1, 1]) {
          const cat = o.hat === 'catEars';
          const e = new THREE.Mesh(cat ? new THREE.ConeGeometry(0.06, 0.14, 4) : new THREE.CapsuleGeometry(0.045, 0.12, 4, 8), hc);
          e.position.set(s * (cat ? 0.1 : 0.17), cat ? 0.17 : 0.02, 0);
          e.rotation.z = cat ? -s * 0.25 : -s * 0.3;
          this.hat.add(e);
        }
        break;
      case 'horns':
        for (const s of [-1, 1]) {
          const h = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 10), hc);
          h.position.set(s * 0.09, 0.17, -0.02);
          h.rotation.z = -s * 0.35;
          this.hat.add(h);
        }
        break;
    }
  }


  setName(name: string): void {
    if (this.nameTag) this.root.remove(this.nameTag);
    this.nameTag = textSprite(name, '#eee8f7', 'rgba(15,12,25,.6)', 0.9);
    this.nameTag.position.y = 2.1;
    this.root.add(this.nameTag);
  }
  /** Show a floating speech bubble (chat or emote). */
  say(text: string, seconds = 4): void {
    if (this.bubble) this.root.remove(this.bubble);
    this.bubble = textSprite(text.slice(0, 60), '#17141f', 'rgba(255,255,255,.92)', 1);
    this.bubble.position.y = 2.4;
    this.root.add(this.bubble);
    this.bubbleT = seconds;
  }
  emote(e: Emote): void {
    this.state.emote = e;
    this.emoteT = e === 'sit' ? 1e9 : 2.6;
    this.say(EMOJI[e], 2.6);
  }
  /** Hold the sitting pose without a speech bubble (mounts, chairs). */
  sit(on: boolean): void {
    this.state.emote = on ? 'sit' : null;
    this.emoteT = on ? 1e9 : 0;
  }
  showName(v: boolean): void {
    if (this.nameTag) this.nameTag.visible = v;
  }

  update(dt: number): void {
    const s = this.state;
    const sp = Math.min(s.speed, 2.2);
    const walk = Math.min(1, sp), run = THREE.MathUtils.clamp(sp - 1, 0, 1);
    this.time += dt;
    this.phase += dt * (sp > 0.05 ? 5.2 + sp * 3.4 : 0);
    const ph = this.phase, T = this.time;
    const tg = this.tgt;
    for (const v of tg) v.set(0, 0, 0);
    const fem = this.look.body;
    const abd = 0.09 + fem * 0.07;
    let hipDy = 0;
    // ---- locomotion
    const sw = Math.sin(ph);
    const legA = L(0.5, 0.85, run) * walk;
    const knee = (p: number): number => -walk * (L(0.08, 0.25, run) + L(0.95, 1.7, run) * Math.max(0, Math.cos(p)) ** 1.6);
    tg[B.thighL].x = sw * legA; tg[B.shinL].x = knee(ph);
    tg[B.thighR].x = -sw * legA; tg[B.shinR].x = knee(ph + Math.PI);
    tg[B.footL].x = Math.max(0, -sw) * 0.35 * walk; tg[B.footR].x = Math.max(0, sw) * 0.35 * walk;
    hipDy = -(1 - Math.cos(2 * ph)) * 0.5 * L(0.022, 0.06, run) * walk;
    tg[B.hips].y = sw * L(0.1, 0.16, run) * walk;
    tg[B.hips].z = Math.cos(ph) * 0.035 * walk * (1 + fem);
    tg[B.spine].x = -L(0.02, 0.2, run) * walk;
    tg[B.chest].y = -sw * L(0.16, 0.26, run) * walk;
    tg[B.head].y = sw * 0.06 * walk;
    tg[B.head].x = L(0, 0.12, run) * walk;
    const armA = L(0.42, 0.95, run) * walk;
    tg[B.armL].x = -sw * armA; tg[B.armR].x = sw * armA;
    tg[B.foreL].x = 0.18 + walk * 0.15 + run * 1.2 + Math.max(0, -sw) * 0.3 * walk;
    tg[B.foreR].x = 0.18 + walk * 0.15 + run * 1.2 + Math.max(0, sw) * 0.3 * walk;
    tg[B.armL].z = -abd; tg[B.armR].z = abd;
    if (sp < 0.05) { // idle: breathe and sway
      const br = Math.sin(T * 1.9);
      tg[B.chest].x = br * 0.025;
      tg[B.armL].z = -abd - br * 0.02; tg[B.armR].z = abd + br * 0.02;
      tg[B.armL].x = tg[B.armR].x = 0.04;
      tg[B.hips].z = Math.sin(T * 0.6) * 0.02;
      tg[B.head].y = Math.sin(T * 0.37) * 0.12;
      tg[B.head].x = Math.sin(T * 0.53) * 0.04;
      hipDy = br * 0.004;
    }
    if (s.air) {
      tg[B.thighL].x = 0.95; tg[B.shinL].x = -1.25; tg[B.thighR].x = 0.25; tg[B.shinR].x = -0.7;
      tg[B.footL].x = tg[B.footR].x = 0.3;
      tg[B.armL].x = -0.4; tg[B.armR].x = -0.4; tg[B.armL].z = -0.85; tg[B.armR].z = 0.85;
      tg[B.foreL].x = tg[B.foreR].x = 0.5;
      tg[B.spine].x = -0.12;
    }
    // ---- emotes
    if (s.emote) {
      this.emoteT -= dt;
      const t = T;
      switch (s.emote) {
        case 'wave':
          tg[B.armR].set(-0.2, 0, 2.55); tg[B.foreR].set(0.15, 0, 0.35 + Math.sin(t * 9) * 0.45);
          tg[B.head].z = 0.08; tg[B.hips].z = -0.04;
          break;
        case 'dance': {
          const d = Math.sin(t * 6.5), e = Math.cos(t * 6.5);
          hipDy = -Math.abs(d) * 0.07;
          tg[B.hips].set(0, Math.sin(t * 3.25) * 0.5, d * 0.08);
          tg[B.chest].set(0, -Math.sin(t * 3.25) * 0.3, -d * 0.12);
          tg[B.armL].set(e * 0.3, 0, -2.2 - d * 0.5); tg[B.armR].set(-e * 0.3, 0, 2.2 - d * 0.5);
          tg[B.foreL].x = tg[B.foreR].x = 0.9 + e * 0.3;
          tg[B.thighL].x = Math.max(0, d) * 0.7; tg[B.shinL].x = -Math.max(0, d) * 1.1;
          tg[B.thighR].x = Math.max(0, -d) * 0.7; tg[B.shinR].x = -Math.max(0, -d) * 1.1;
          tg[B.head].z = d * 0.15;
          break;
        }
        case 'laugh': {
          const q = Math.sin(t * 16);
          tg[B.spine].x = 0.12 + q * 0.04; tg[B.head].x = 0.35 + q * 0.08;
          tg[B.armL].set(0.55, 0, 0.15); tg[B.armR].set(0.55, 0, -0.15);
          tg[B.foreL].set(1.5, 0, 0.3); tg[B.foreR].set(1.5, 0, -0.3);
          hipDy = Math.abs(q) * -0.012;
          break;
        }
        case 'heart':
          tg[B.armL].set(1.25, 0, 0.32); tg[B.armR].set(1.25, 0, -0.32);
          tg[B.foreL].set(1.1, 0, 0); tg[B.foreR].set(1.1, 0, 0);
          tg[B.head].set(-0.05, 0, Math.sin(t * 2) * 0.12);
          break;
        case 'angry': {
          const q = Math.abs(Math.sin(t * 9));
          tg[B.armL].set(-0.15, 0, -0.75); tg[B.armR].set(-0.15, 0, 0.75);
          tg[B.foreL].set(1.9, 0, 0); tg[B.foreR].set(1.9, 0, 0);
          tg[B.spine].x = -0.12; tg[B.head].x = -0.15;
          tg[B.thighR].x = q * 0.35; tg[B.shinR].x = -q * 0.3;
          hipDy = -q * 0.015;
          break;
        }
        case 'sit':
          for (const i of [B.hips, B.spine, B.chest, B.head]) tg[i].set(0, 0, 0);
          tg[B.thighL].set(1.55, 0, -0.06); tg[B.thighR].set(1.55, 0, 0.06);
          tg[B.shinL].x = tg[B.shinR].x = -1.5;
          tg[B.footL].x = tg[B.footR].x = 0;
          tg[B.armL].set(0.55, 0, -0.12); tg[B.armR].set(0.55, 0, 0.12);
          tg[B.foreL].x = tg[B.foreR].x = 0.55;
          tg[B.spine].x = 0.04;
          tg[B.head].y = Math.sin(T * 0.4) * 0.2;
          hipDy = -0.43;
          break;
      }
      if (this.emoteT <= 0 || (s.emote === 'sit' && sp > 0.1 && this.emoteT < 1e8)) { s.emote = null; this.emoteT = 0; }
    }
    // ---- blend + apply
    const k = Math.min(1, dt * 14);
    for (let i = 0; i < NB; i++) {
      const c = this.cur[i];
      c.lerp(tg[i], k);
      this.bones[i]?.rotation.set(c.x, c.y, c.z);
    }
    if (this.bones[0]) this.bones[0].position.y = L(this.bones[0].position.y, this.hipY + hipDy, k);
    // flip around hip height
    this.body.rotation.x = -s.flip;
    if (this.bubble && (this.bubbleT -= dt) <= 0) {
      this.root.remove(this.bubble);
      this.bubble.material.map?.dispose();
      this.bubble.material.dispose();
      this.bubble = null;
    }
  }

  dispose(): void {
    this.hat.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.mesh?.skeleton.dispose();
    this.mats.forEach((m) => m.dispose());
  }
}

export function textSprite(text: string, fg: string, bg: string, scale = 1): THREE.Sprite {
  const pad = 18;
  const font = '600 44px "Bricolage Grotesque", system-ui, sans-serif';
  const c = document.createElement('canvas');
  const x = c.getContext('2d')!;
  x.font = font;
  const w = Math.ceil(x.measureText(text).width) + pad * 2;
  c.width = w;
  c.height = 72;
  x.font = font;
  x.fillStyle = bg;
  x.beginPath();
  x.roundRect(0, 0, w, 72, 30);
  x.fill();
  x.fillStyle = fg;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, w / 2, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, toneMapped: false }));
  s.scale.set((w / 72) * 0.22 * scale, 0.22 * scale, 1);
  s.renderOrder = 10;
  return s;
}
