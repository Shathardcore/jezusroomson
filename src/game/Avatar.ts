/**
 * Stylised procedural character used for the local player (third person) and remote players.
 * Pose is driven by `state` (speed, airborne, emote) and interpolated each frame.
 */
import * as THREE from 'three';
import { mat, sphere } from '@/engine/build';
import { outfitById, type Outfit } from './outfits';
export type { Outfit };

export const EMOTES = ['wave', 'dance', 'laugh', 'heart', 'angry', 'sit'] as const;
export type Emote = (typeof EMOTES)[number];
const EMOJI: Record<Emote, string> = { wave: '👋', dance: '💃', laugh: '😂', heart: '❤️', angry: '😠', sit: '🪑' };

export interface AvatarState {
  speed: number; // 0..1 walk, >1 run
  air: boolean;
  flip: number; // 0..2PI
  emote: Emote | null;
}

function capsule(r: number, len: number, m: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m);
  mesh.castShadow = true;
  return mesh;
}
/** A limb that pivots from its top end. */
function limb(r: number, len: number, m: THREE.Material, x: number, y: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, 0);
  const c = capsule(r, len, m);
  c.position.y = -(len / 2 + r * 0.6);
  g.add(c);
  return g;
}

export class Avatar {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private legL!: THREE.Group; private legR!: THREE.Group;
  private armL!: THREE.Group; private armR!: THREE.Group;
  private head = new THREE.Group();
  private hat = new THREE.Group();
  private mats: Record<'shirt' | 'pants' | 'skin' | 'hair' | 'shoes', THREE.MeshStandardMaterial>;
  private phase = 0;
  private emoteT = 0;
  private bubble: THREE.Sprite | null = null;
  private bubbleT = 0;
  private nameTag: THREE.Sprite | null = null;
  state: AvatarState = { speed: 0, air: false, flip: 0, emote: null };
  outfitId = 'default';

  constructor(outfit: string | Outfit = 'default', name?: string) {
    this.mats = {
      shirt: mat(0xffffff, { roughness: 0.75 }, false),
      pants: mat(0xffffff, { roughness: 0.85 }, false),
      skin: mat(0xffffff, { roughness: 0.55 }, false),
      hair: mat(0xffffff, { roughness: 0.9 }, false),
      shoes: mat(0xffffff, { roughness: 0.6 }, false),
    };
    const M = this.mats;
    this.root.add(this.body);
    // torso + hips
    const torso = capsule(0.19, 0.32, M.shirt);
    torso.position.y = 1.15;
    torso.scale.set(1.08, 1, 0.72);
    this.body.add(torso);
    const hips = capsule(0.17, 0.08, M.pants);
    hips.position.y = 0.9;
    hips.scale.set(1.1, 1, 0.75);
    this.body.add(hips);
    // limbs
    this.legL = limb(0.075, 0.6, M.pants, -0.1, 0.86);
    this.legR = limb(0.075, 0.6, M.pants, 0.1, 0.86);
    for (const l of [this.legL, this.legR]) {
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.1, 4, 8), M.shoes);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.82, -0.04);
      shoe.castShadow = true;
      l.add(shoe);
    }
    this.armL = limb(0.058, 0.46, M.shirt, -0.27, 1.4);
    this.armR = limb(0.058, 0.46, M.shirt, 0.27, 1.4);
    for (const a of [this.armL, this.armR]) sphere(0.062, M.skin, { y: -0.62, parent: a }, 10);
    this.body.add(this.legL, this.legR, this.armL, this.armR);
    // head
    this.head.position.y = 1.6;
    this.body.add(this.head);
    sphere(0.17, M.skin, { parent: this.head }, 24);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.178, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), M.hair);
    hair.rotation.x = 0.25;
    hair.castShadow = true;
    this.head.add(hair);
    const eyeM = mat(0x1a1626, { roughness: 0.2 });
    for (const s of [-1, 1]) {
      sphere(0.024, eyeM, { x: s * 0.06, y: 0.01, z: -0.155, parent: this.head, shadow: false }, 10);
      sphere(0.008, mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 }), { x: s * 0.06 + 0.008, y: 0.02, z: -0.175, parent: this.head, shadow: false }, 6);
    }
    this.head.add(this.hat);
    this.setOutfit(outfit);
    if (name) this.setName(name);
  }

  setOutfit(id: string | Outfit): void {
    const o: Outfit = typeof id === 'string' ? outfitById(id) : id;
    this.outfitId = o.id;
    this.mats.shirt.color.setHex(o.shirt);
    this.mats.pants.color.setHex(o.pants);
    this.mats.skin.color.setHex(o.skin);
    this.mats.hair.color.setHex(o.hair);
    this.mats.shoes.color.setHex(o.shoes);
    this.mats.shirt.emissive.setHex(o.glow ? o.hair : 0);
    this.mats.shirt.emissiveIntensity = o.glow ? 0.25 : 0;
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
    this.nameTag.position.y = 2.15;
    this.root.add(this.nameTag);
  }
  /** Show a floating speech bubble (chat or emote). */
  say(text: string, seconds = 4): void {
    if (this.bubble) this.root.remove(this.bubble);
    this.bubble = textSprite(text.slice(0, 60), '#17141f', 'rgba(255,255,255,.92)', 1);
    this.bubble.position.y = 2.45;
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
    const sp = Math.min(s.speed, 2);
    this.phase += dt * (4 + sp * 5) * (sp > 0.05 ? 1 : 0.3);
    const sw = Math.sin(this.phase) * Math.min(1, sp) * (sp > 1 ? 0.95 : 0.6);
    let lL = sw, lR = -sw, aL = -sw * 0.9, aR = sw * 0.9, bodyY = Math.abs(Math.cos(this.phase)) * 0.04 * Math.min(1, sp);
    let armZL = 0.08, armZR = -0.08, headTilt = 0, bodyRotY = 0;
    if (sp < 0.05) {
      const br = Math.sin(this.phase * 0.8) * 0.02;
      bodyY = br;
      aL = aR = br;
    }
    if (s.air) {
      lL = 0.5; lR = -0.2; aL = -2.4; aR = -2.4; armZL = 0.3; armZR = -0.3;
    }
    if (s.emote) {
      this.emoteT -= dt;
      const t = this.phase;
      switch (s.emote) {
        case 'wave': aR = -2.8 + Math.sin(t * 3) * 0.3; armZR = -0.4 + Math.sin(t * 6) * 0.35; break;
        case 'dance': bodyRotY = Math.sin(t * 1.5) * 0.6; aL = -2 + Math.sin(t * 3) * 0.8; aR = -2 - Math.sin(t * 3) * 0.8; lL = Math.max(0, Math.sin(t * 3)) * 0.6; lR = Math.max(0, -Math.sin(t * 3)) * 0.6; bodyY = Math.abs(Math.sin(t * 3)) * 0.08; break;
        case 'laugh': headTilt = -0.3 + Math.sin(t * 8) * 0.1; bodyY = Math.abs(Math.sin(t * 8)) * 0.03; aL = aR = -0.3; break;
        case 'heart': aL = aR = -1.6; armZL = -0.5; armZR = 0.5; break;
        case 'angry': aL = aR = -0.6; armZL = 0.6; armZR = -0.6; bodyY = Math.abs(Math.sin(t * 10)) * 0.03; break;
        case 'sit': lL = lR = -1.5; bodyY = -0.42; aL = aR = -0.3; break;
      }
      if (this.emoteT <= 0 || (s.emote === 'sit' && sp > 0.1 && this.emoteT < 1e8)) { s.emote = null; this.emoteT = 0; }
    }
    const k = Math.min(1, dt * 14);
    const L = THREE.MathUtils.lerp;
    this.legL.rotation.x = L(this.legL.rotation.x, lL, k);
    this.legR.rotation.x = L(this.legR.rotation.x, lR, k);
    this.armL.rotation.x = L(this.armL.rotation.x, aL, k);
    this.armR.rotation.x = L(this.armR.rotation.x, aR, k);
    this.armL.rotation.z = L(this.armL.rotation.z, armZL, k);
    this.armR.rotation.z = L(this.armR.rotation.z, armZR, k);
    this.head.rotation.x = L(this.head.rotation.x, headTilt, k);
    this.body.position.y = L(this.body.position.y, bodyY, k);
    this.body.rotation.y = L(this.body.rotation.y, bodyRotY, k);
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
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
    });
    Object.values(this.mats).forEach((m) => m.dispose());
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
