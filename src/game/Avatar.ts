/**
 * Procedural rigged character used for the local player (third person), remote players and NPCs.
 * Skinned mesh from `body.ts`; pose is driven by `state` (speed, airborne, emote) and blended per bone.
 * Look = style (mesh variant) + body (0 masculine … 1 feminine build), synced over the network.
 */
import * as THREE from 'three';
import { mat } from '@/engine/build';
import { fitFromOutfit, fitFromStr, outfitById, type Fit, type Outfit } from './outfits';
import { buildAcc, buildHat, disposeGroup } from './wear';
import { HAIRSTYLES, defaultHair, type HairStyle } from './hair';
import { B, SLOT, SLOTS, bodyGeometry, headCenterY, headRadius, makeSkeleton, styleFlat, styleNeon, type BodyStyle, BODY_STYLES } from './body';
export type { Outfit, Fit, BodyStyle };

import { iconSprite } from './emoteIcons';

/** Order = wheel order (clockwise from the top) and the 1…0 number keys. */
export const EMOTES = ['wave', 'dance', 'laugh', 'heart', 'clap', 'cheer', 'shrug', 'bow', 'angry', 'sit'] as const;
export type Emote = (typeof EMOTES)[number];
/** How long each emote plays (s). Sitting lasts until you move. */
const EMOTE_LEN: Record<Emote, number> = { wave: 2.6, dance: 7.5, laugh: 2.8, heart: 3, clap: 3, cheer: 2.6, shrug: 2.2, bow: 2.4, angry: 2.8, sit: 1e9 };
export type PairKind = 'five' | 'hug' | 'shake' | 'push';
const PAIR_LEN: Record<PairKind, number> = { five: 1.3, hug: 2.6, shake: 2.0, push: 0.5 };
export const isEmote = (e: string): e is Emote => (EMOTES as readonly string[]).includes(e);

export interface AvatarState {
  speed: number; // 0..1 walk, >1 run
  air: boolean;
  flip: number; // 0..2PI
  emote: Emote | null;
  /**
   * Special body pose: hanging on a web line, gliding with arms spread; seated at a table with the
   * hands on it ('deal'), or shuffling cups / cards on it ('shuffle'). Table poses go with `sit`.
   */
  pose?: 'swing' | 'glide' | 'deal' | 'shuffle' | 'carry' | 'ride' | null;
  /** Holding a gun: look pitch (rad) to aim the arms; null = not aiming. */
  aim?: number | null;
  /** 0…1 leaning on a wall I walk into (hands on it). */
  lean?: number;
  /** 0…1 progress of climbing onto a ledge (0 = not climbing). */
  climb?: number;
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
  private accHead = new THREE.Group();
  private accNeck = new THREE.Group();
  private kinds = '';
  private wearKey = '';
  fit: Fit = fitFromOutfit(outfitById('default'));
  private mats: THREE.MeshStandardMaterial[];
  private phase = 0;
  private time = 0;
  private emoteT = 0;
  private slamT = 0;
  private slamRight = true;
  private punchT = 0;
  private punchR = true;
  private hurtT = 0;
  private pairK: PairKind | null = null;
  private pairT = 0;
  private pairLen = 0;
  private emoteAge = 0;
  private bubble: THREE.Sprite | null = null;
  private bubbleT = 0;
  private nameTag: THREE.Sprite | null = null;
  state: AvatarState = { speed: 0, air: false, flip: 0, emote: null };
  outfitId = 'default';
  look: Look = { ...DEFAULT_LOOK };

  constructor(outfit: string | Outfit | Fit = 'default', name?: string, look?: Look | string) {
    this.mats = Array.from({ length: SLOTS }, (_, i) =>
      mat(0xffffff, { roughness: [0.55, 0.8, 0.85, 0.6, 0.85, 0.4, 0.15, 0.2, 0.2, 0.6, 0.7, 0.75][i], side: i === SLOT.hair ? THREE.DoubleSide : THREE.FrontSide }, false));
    this.mats[SLOT.eye].color.setHex(0x17131f);
    this.mats[SLOT.eye].emissive.setHex(0x2a2238);
    this.mats[SLOT.white].color.setHex(0xf4f1ee);
    this.mats[SLOT.iris].color.setHex(0x6b4a2e);
    this.mats[SLOT.lip].color.setHex(0x7a3a3a);
    this.root.add(this.body);
    if (look) this.look = typeof look === 'string' ? lookFromStr(look) : { ...look };
    this.setOutfit(outfit);
    this.rebuild();
    if (name) this.setName(name);
  }

  /** Change build / hairstyle. Cheap: geometry is cached per (style, 5%-step, hair, garment kinds). */
  setLook(look: Look | string): void {
    const l = typeof look === 'string' ? lookFromStr(look) : look;
    if (l.style === this.look.style && Math.abs(l.body - this.look.body) < 0.01 && l.hair === this.look.hair && this.mesh) return;
    this.look = { ...l };
    this.rebuild();
  }

  private hairFor(): HairStyle {
    const h = this.look.hair ?? defaultHair(this.look.body);
    const hat = this.fit.hat;
    if ((hat === 'cap' || hat === 'beanie') && (h === 'spiky' || h === 'bun')) return 'crop';
    return h;
  }

  private rebuild(): void {
    if (this.mesh) { this.body.remove(this.mesh); this.mesh.skeleton.dispose(); }
    const { style, body } = this.look;
    const f = this.fit;
    const bg = bodyGeometry(style, body, this.hairFor(), { top: f.top, bottom: f.bottom, shoe: f.shoe });
    const { bones, skeleton } = makeSkeleton(bg.t, style);
    const flat = styleFlat(style);
    this.mats.forEach((m, i) => { m.flatShading = flat && i !== SLOT.eye; m.needsUpdate = true; });
    const mesh = new THREE.SkinnedMesh(bg.geo, this.mats);
    mesh.castShadow = true;
    mesh.add(bones[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton);
    this.body.add(mesh);
    this.mesh = mesh;
    this.bones = bones;
    this.hipY = bones[0].position.y;
    this.body.scale.setScalar(L(1, 0.955, bg.t));
    this.kinds = [f.top, f.bottom, f.shoe, this.hairFor()].join();
    for (const v of this.cur) v.set(0, 0, 0);
    this.rebuildWear();
  }

  private rebuildWear(): void {
    for (const g of [this.hat, this.accHead, this.accNeck]) { g.parent?.remove(g); disposeGroup(g); }
    const hr = headRadius(this.look.style);
    const f = this.fit;
    this.hat = buildHat(f.hat, f.hatC, hr);
    const acc = buildAcc(f.acc, f.accC, hr);
    this.accHead = acc.head;
    this.accNeck = acc.neck;
    const head = this.bones[B.head], neck = this.bones[B.neck];
    for (const g of [this.hat, this.accHead]) { g.position.set(0, headCenterY(this.look.style), 0.005); head.add(g); }
    neck.add(this.accNeck);
    this.wearKey = [f.hat, f.hatC, f.acc, f.accC].join();
  }

  /** Wear a preset id, a fit string ("f1|…"), a preset object or a Fit. */
  setOutfit(o: string | Outfit | Fit): void {
    let fit: Fit;
    if (typeof o === 'string') { fit = fitFromStr(o); this.outfitId = o.startsWith('f1|') ? 'custom' : outfitById(o).id; }
    else if ('shirt' in o) { fit = fitFromOutfit(o); this.outfitId = o.id; }
    else { fit = { ...o }; this.outfitId = 'custom'; }
    this.fit = fit;
    const M = this.mats;
    M[SLOT.top].color.setHex(fit.topC);
    M[SLOT.bottom].color.setHex(fit.bottomC);
    M[SLOT.skin].color.setHex(fit.skin);
    M[SLOT.hair].color.setHex(fit.hairC);
    M[SLOT.shoes].color.setHex(fit.shoeC);
    M[SLOT.top].emissive.setHex(fit.glow ? fit.hairC : 0);
    M[SLOT.top].emissiveIntensity = fit.glow ? 0.25 : 0;
    const trim = fit.trimC || (fit.top === 'jacket' ? 0xeae6f2 : fit.top === 'apron' ? 0x5a3a26 : new THREE.Color(fit.topC).multiplyScalar(0.78).getHex());
    M[SLOT.trim].color.setHex(trim);
    M[SLOT.sole].color.setHex(fit.shoe === 'boots' ? 0x2a2018 : 0xf2efe8);
    const neon = fit.glow ? fit.hairC : fit.top === 'robe' || fit.top === 'apron' ? 0xd9b45a : 0xb46bff;
    M[SLOT.accent].color.setHex(neon);
    M[SLOT.accent].emissive.setHex(fit.glow || styleNeon(this.look.style) ? neon : 0);
    M[SLOT.accent].emissiveIntensity = fit.glow || styleNeon(this.look.style) ? 1.4 : 0;
    if (!this.mesh) return;
    if ([fit.top, fit.bottom, fit.shoe, this.hairFor()].join() !== this.kinds) this.rebuild();
    else if ([fit.hat, fit.hatC, fit.acc, fit.accC].join() !== this.wearKey) this.rebuildWear();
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
    this.act(e, EMOTE_LEN[e]);
    if (this.bubble) { this.root.remove(this.bubble); this.bubble.material.map?.dispose(); this.bubble.material.dispose(); }
    this.bubble = iconSprite(e);
    this.bubble.position.y = 2.5;
    this.root.add(this.bubble);
    this.bubbleT = Math.min(3, EMOTE_LEN[e]);
  }
  /** Seconds the current emote still plays (0 = none). */
  get emoteLeft(): number {
    return this.state.emote ? this.emoteT : 0;
  }
  /** Play an emote's body animation without the speech bubble (NPCs). */
  act(e: Emote, seconds = EMOTE_LEN[e]): void {
    this.state.emote = e;
    this.emoteT = seconds;
    this.emoteAge = 0;
  }
  /** One-shot: raise a hand and slap it down on the table in front (card players, dealers). */
  slam(right = true): void {
    this.slamT = 0.75;
    this.slamRight = right;
  }
  /** One-shot jab with the right or left fist (0.36 s). */
  punch(right: boolean): void {
    this.punchT = 0.36;
    this.punchR = right;
  }
  /** Two-person animation with another avatar facing me (see game/social.ts). */
  pair(k: PairKind): void {
    this.pairK = k;
    this.pairLen = this.pairT = PAIR_LEN[k];
  }
  /** Flinch: got hit or shoved. */
  hurt(): void {
    this.hurtT = 0.4;
  }
  /** World position of a bone by its index in `B` (call after `update`). */
  boneWorld(i: number, out = new THREE.Vector3()): THREE.Vector3 {
    const b = this.bones[i];
    if (!b) return out.copy(this.root.position);
    return b.getWorldPosition(out);
  }
  /** World position of a hand (after `update`): the web line starts here. */
  handWorld(right: boolean, out = new THREE.Vector3()): THREE.Vector3 {
    const b = this.bones[right ? B.handR : B.handL];
    if (!b) return out.copy(this.root.position).setY(this.root.position.y + 1.5);
    this.root.updateMatrixWorld(true);
    return b.getWorldPosition(out);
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
    if (s.pose === 'swing') {
      tg[B.armR].set(-0.35, 0, 2.8); tg[B.foreR].set(0.05, 0, 0.1);
      tg[B.armL].set(0.5, 0, -1.05); tg[B.foreL].x = 0.9;
      tg[B.thighL].set(1.0, 0, 0); tg[B.shinL].x = -1.4; tg[B.thighR].set(0.25, 0, 0); tg[B.shinR].x = -0.55;
      tg[B.spine].x = -0.08; tg[B.head].x = -0.25;
    } else if (s.pose === 'glide') {
      tg[B.armL].set(-0.25, 0, -1.45); tg[B.armR].set(-0.25, 0, 1.45);
      tg[B.foreL].x = tg[B.foreR].x = 0.12;
      tg[B.thighL].set(-0.2, 0, -0.28); tg[B.thighR].set(-0.2, 0, 0.28);
      tg[B.shinL].x = tg[B.shinR].x = -0.2;
      tg[B.spine].x = -0.25; tg[B.head].x = -0.45;
    }
    if (s.aim !== undefined && s.aim !== null && !s.pose) {
      const p = THREE.MathUtils.clamp(s.aim, -1.1, 1.1);
      tg[B.armR].set(1.5 + p, -0.15, 0.12); tg[B.foreR].set(0.08, 0, 0);
      tg[B.armL].set(1.35 + p, 0.55, -0.45); tg[B.foreL].set(0.5, 0, 0);
      tg[B.chest].y = -0.12; tg[B.head].x = -p * 0.5;
    }
    // ---- emotes
    if (s.emote) {
      this.emoteT -= dt;
      this.emoteAge += dt;
      const t = T;
      switch (s.emote) {
        case 'wave':
          tg[B.armR].set(-0.2, 0, 2.55); tg[B.foreR].set(0.15, 0, 0.35 + Math.sin(t * 9) * 0.45);
          tg[B.head].z = 0.08; tg[B.hips].z = -0.04;
          break;
        case 'dance': {
          // three moves, 2.5 s each, on the same beat
          const move = Math.floor(this.emoteAge / 2.5) % 3;
          const d = Math.sin(t * 6.5), e = Math.cos(t * 6.5);
          if (move === 1) { // disco point: right arm up-diagonal / down-across, hips swing
            const up = d > 0;
            hipDy = -Math.abs(d) * 0.05;
            tg[B.hips].set(0, 0, d * 0.12);
            tg[B.chest].set(0, d * 0.25, -d * 0.1);
            tg[B.armR].set(up ? -0.3 : 0.9, 0, up ? 2.7 : -0.25); tg[B.foreR].set(0.05, 0, 0);
            tg[B.armL].set(0.2, 0, -0.35); tg[B.foreL].x = 1.6;
            tg[B.thighL].x = Math.max(0, -d) * 0.5; tg[B.shinL].x = -Math.max(0, -d) * 0.8;
            tg[B.thighR].x = Math.max(0, d) * 0.3; tg[B.shinR].x = -Math.max(0, d) * 0.5;
            tg[B.head].set(up ? -0.25 : 0.1, d * 0.2, 0);
            break;
          }
          if (move === 2) { // twist: bent knees, hips twist against the chest, arms swing
            hipDy = -0.09 - Math.abs(e) * 0.03;
            tg[B.hips].y = d * 0.55;
            tg[B.chest].y = -d * 0.75; tg[B.spine].x = 0.08;
            tg[B.thighL].x = tg[B.thighR].x = 0.55; tg[B.shinL].x = tg[B.shinR].x = -0.95;
            tg[B.footL].x = tg[B.footR].x = 0.35;
            tg[B.armL].set(0.7, 0, -0.55 - d * 0.3); tg[B.armR].set(0.7, 0, 0.55 - d * 0.3);
            tg[B.foreL].x = tg[B.foreR].x = 1.3;
            tg[B.head].set(-0.05, d * 0.3, 0);
            break;
          }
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
          tg[B.armL].set(0.3 + q * 0.05, 0, -0.12); tg[B.armR].set(0.3 + q * 0.05, 0, 0.12);
          tg[B.foreL].set(1.6, 0, 0.1); tg[B.foreR].set(1.6, 0, -0.1);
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
        case 'clap': {
          const open = (Math.sin(t * 11) + 1) / 2;
          tg[B.armL].set(1.05, 0, 0.42 - open * 0.42); tg[B.armR].set(1.05, 0, -0.42 + open * 0.42);
          tg[B.foreL].set(0.95, 0, 0.2); tg[B.foreR].set(0.95, 0, -0.2);
          tg[B.head].set(-0.08, 0, Math.sin(t * 5.5) * 0.08);
          hipDy = -open * 0.01;
          break;
        }
        case 'cheer': {
          const q = Math.abs(Math.sin(t * 7));
          hipDy = q * 0.14;
          tg[B.armL].set(-0.15, 0, -2.75 + q * 0.25); tg[B.armR].set(-0.15, 0, 2.75 - q * 0.25);
          tg[B.foreL].x = tg[B.foreR].x = 0.15 + (1 - q) * 0.35;
          tg[B.thighL].x = tg[B.thighR].x = (1 - q) * 0.4; tg[B.shinL].x = tg[B.shinR].x = -(1 - q) * 0.6;
          tg[B.spine].x = -0.15; tg[B.head].x = -0.3;
          break;
        }
        case 'shrug': {
          const k = Math.min(1, this.emoteAge * 4) * Math.min(1, this.emoteT * 3);
          tg[B.armL].set(0.45 * k, 0, -0.5 * k - abd); tg[B.armR].set(0.45 * k, 0, 0.5 * k + abd);
          tg[B.foreL].set(1.35 * k, 0, 0); tg[B.foreR].set(1.35 * k, 0, 0);
          tg[B.head].set(0.05, 0, 0.22 * k);
          tg[B.chest].x = -0.05 * k;
          break;
        }
        case 'bow': {
          // ease down, hold, come back up
          const a = this.emoteAge, len = a + this.emoteT;
          const k = Math.min(1, a / 0.55) * Math.min(1, (len - a) / 0.6);
          const b = k * k * (3 - 2 * k);
          tg[B.spine].x = -0.42 * b; tg[B.chest].x = -0.22 * b; tg[B.head].x = -0.15 * b;
          tg[B.armR].set(0.35 * b, 0, -0.3 * b); tg[B.foreR].x = 1.9 * b;
          tg[B.armL].set(-0.35 * b, 0, -0.2 - abd); tg[B.foreL].x = 0.2;
          tg[B.thighL].x = tg[B.thighR].x = -0.12 * b;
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
          hipDy = 0.48 / this.body.scale.y - this.hipY; // seat height the mounts were built for
          break;
      }
      if (this.emoteT <= 0 || (s.emote === 'sit' && sp > 0.1 && this.emoteT < 1e8)) { s.emote = null; this.emoteT = 0; }
    }
    // ---- table poses (over the sit pose): forearms on the table, cups / cards moving between the hands
    if (s.pose === 'deal' || s.pose === 'shuffle') {
      tg[B.spine].x = 0.1; tg[B.chest].x = 0.04;
      tg[B.armL].set(0.85, 0.2, -0.22); tg[B.armR].set(0.85, -0.2, 0.22);
      tg[B.foreL].set(0.62, 0, 0.25); tg[B.foreR].set(0.62, 0, -0.25);
      tg[B.head].x = -0.08 + Math.sin(T * 0.5) * 0.04;
      if (s.pose === 'shuffle') {
        const a = Math.sin(T * 11), b = Math.sin(T * 11 + 1.9);
        tg[B.chest].y = a * 0.12;
        tg[B.armL].set(1.1 + b * 0.12, 0.35 + a * 0.35, -0.2); tg[B.armR].set(1.1 - b * 0.12, -0.35 + a * 0.35, 0.2);
        tg[B.foreL].set(0.45 + a * 0.15, 0, 0.3); tg[B.foreR].set(0.45 - a * 0.15, 0, -0.3);
        tg[B.head].y = a * 0.15; tg[B.head].x = 0.3;
      }
    }
    if (this.slamT > 0) {
      this.slamT -= dt;
      const u = 0.75 - this.slamT; // 0 → 0.75 s: wind up, slap, hold
      const arm = this.slamRight ? B.armR : B.armL, fore = this.slamRight ? B.foreR : B.foreL, sg = this.slamRight ? 1 : -1;
      if (u < 0.3) { tg[arm].set(2.3, 0, sg * 0.25); tg[fore].set(0.9, 0, 0); tg[B.spine].x = -0.08; tg[B.head].x = -0.1; }
      else { tg[arm].set(0.95, -sg * 0.1, sg * 0.15); tg[fore].set(0.35, 0, 0); tg[B.spine].x = 0.3; tg[B.chest].x = 0.12; tg[B.head].x = 0.2; }
    }
    // ---- leaning on a wall: hands forward on it, chest a little in
    const ln = s.lean ?? 0;
    if (ln > 0.01 && !s.emote && !s.pose && (s.aim === undefined || s.aim === null)) {
      tg[B.armL].set(L(tg[B.armL].x, 1.35, ln), 0.1 * ln, L(tg[B.armL].z, 0.18, ln));
      tg[B.armR].set(L(tg[B.armR].x, 1.35, ln), -0.1 * ln, L(tg[B.armR].z, -0.18, ln));
      tg[B.foreL].x = L(tg[B.foreL].x, 0.55, ln); tg[B.foreR].x = L(tg[B.foreR].x, 0.55, ln);
      tg[B.spine].x = L(tg[B.spine].x, 0.18, ln); tg[B.head].x = L(tg[B.head].x, -0.1, ln);
      tg[B.thighL].x = L(tg[B.thighL].x, -0.25, ln); tg[B.thighR].x = L(tg[B.thighR].x, 0.2, ln);
      tg[B.shinR].x = L(tg[B.shinR].x, -0.3, ln);
    }
    // ---- climbing a ledge: hands up on the edge, then press down and swing a knee over
    const cl = s.climb ?? 0;
    if (cl > 0) {
      const up = cl < 0.45;
      tg[B.armL].set(up ? 2.7 : 0.6, 0, up ? 0.15 : -0.25); tg[B.armR].set(up ? 2.7 : 0.6, 0, up ? -0.15 : 0.25);
      tg[B.foreL].x = tg[B.foreR].x = up ? 0.3 : 1.4;
      tg[B.thighL].x = up ? 0.4 : 1.5; tg[B.shinL].x = up ? -0.6 : -1.9;
      tg[B.thighR].x = up ? 0.1 : 0.7; tg[B.shinR].x = up ? -0.2 : -1.2;
      tg[B.spine].x = 0.35; tg[B.head].x = -0.25;
      hipDy = 0;
    }
    // ---- punch: wind up, snap the fist out with a chest twist, pull back
    if (this.punchT > 0) {
      this.punchT -= dt;
      const u = 0.36 - this.punchT, sg = this.punchR ? 1 : -1;
      const arm = this.punchR ? B.armR : B.armL, fore = this.punchR ? B.foreR : B.foreL;
      const off = this.punchR ? B.armL : B.armR, offF = this.punchR ? B.foreL : B.foreR;
      tg[off].set(1.0, sg * 0.2, -sg * 0.25); tg[offF].x = 1.9; // guard up
      if (u < 0.07) { tg[arm].set(0.55, 0, sg * 0.35); tg[fore].x = 2.0; tg[B.chest].y = sg * 0.35; }
      else if (u < 0.2) { tg[arm].set(1.6, -sg * 0.12, sg * 0.05); tg[fore].x = 0.05; tg[B.chest].y = -sg * 0.45; tg[B.spine].x = 0.12; }
      else { tg[arm].set(1.1, 0, sg * 0.2); tg[fore].x = 1.5; tg[B.chest].y = -sg * 0.15; }
      tg[B.head].x = -0.05;
    }
    if (this.hurtT > 0) {
      this.hurtT -= dt;
      const q = this.hurtT / 0.4;
      tg[B.spine].x -= 0.3 * q; tg[B.head].x -= 0.4 * q; tg[B.chest].z += Math.sin(T * 30) * 0.08 * q;
      tg[B.armL].z -= 0.5 * q; tg[B.armR].z += 0.5 * q;
    }
    // ---- carrying someone on the shoulders: hands up holding their shins
    if (s.pose === 'carry') {
      tg[B.armL].set(2.55, 0.25, -0.35); tg[B.armR].set(2.55, -0.25, 0.35);
      tg[B.foreL].x = tg[B.foreR].x = 1.1;
      tg[B.head].x = 0.12; tg[B.spine].x = 0.06;
    }
    // ---- sitting on someone's shoulders (over the sit pose): legs astride their neck, hands on their head
    if (s.pose === 'ride') {
      tg[B.thighL].set(1.25, 0, -0.5); tg[B.thighR].set(1.25, 0, 0.5);
      tg[B.shinL].x = tg[B.shinR].x = -1.45;
      tg[B.armL].set(0.9, 0.3, 0.1); tg[B.armR].set(0.9, -0.3, -0.1);
      tg[B.foreL].x = tg[B.foreR].x = 1.0;
      tg[B.head].y = Math.sin(T * 0.5) * 0.25;
    }
    // ---- two-person animations
    if (this.pairK && this.pairT > 0) {
      this.pairT -= dt;
      const u = this.pairLen - this.pairT, e = Math.min(1, u * 5) * Math.min(1, this.pairT * 5);
      switch (this.pairK) {
        case 'five': { // raise, slap at 0.55 s, shake the hand out
          const up = u < 0.55;
          tg[B.armR].set(L(0, up ? 2.35 : 1.9, e), -0.15, L(abd, 0.25, e)); tg[B.foreR].x = up ? 0.25 : 0.05;
          tg[B.chest].y = up ? 0.15 * e : -0.2 * e; tg[B.head].x = -0.15 * e;
          break;
        }
        case 'hug': {
          const sq = Math.sin(u * 5) * 0.05;
          tg[B.armL].set(1.2 * e, 0.55 * e, 0.35 * e + sq); tg[B.armR].set(1.2 * e, -0.55 * e, -0.35 * e - sq);
          tg[B.foreL].set(1.3 * e, 0, 0.3 * e); tg[B.foreR].set(1.3 * e, 0, -0.3 * e);
          tg[B.spine].x = 0.1 * e; tg[B.head].set(0.1 * e, 0.35 * e, 0.1 * e);
          break;
        }
        case 'shake': {
          const pump = Math.sin(u * 14) * 0.18 * Math.min(1, Math.max(0, (u - 0.35) * 3)) * Math.min(1, this.pairT * 2);
          tg[B.armR].set(0.85 * e + pump, -0.1, 0.12); tg[B.foreR].x = 0.55 * e - pump;
          tg[B.head].x = 0.12 * e;
          break;
        }
        case 'push': { // both palms snap forward
          const k = u < 0.12 ? 0.3 : 1;
          tg[B.armL].set(1.5 * k, 0.15, -0.05); tg[B.armR].set(1.5 * k, -0.15, 0.05);
          tg[B.foreL].x = tg[B.foreR].x = u < 0.12 ? 1.6 : 0.1;
          tg[B.spine].x = 0.18; tg[B.chest].x = 0.1;
          break;
        }
      }
      if (this.pairT <= 0) this.pairK = null;
    }
    // ---- flip: tuck into a ball
    if (s.flip > 0) {
      const tk = Math.sin(Math.min(1, s.flip / (Math.PI * 2)) * Math.PI); // 0 → 1 → 0 over the spin
      const tkk = Math.min(1, tk * 1.6);
      tg[B.thighL].set(L(0.95, 2.4, tkk), 0, -0.12); tg[B.thighR].set(L(0.25, 2.4, tkk), 0, 0.12);
      tg[B.shinL].x = tg[B.shinR].x = L(-1.0, -2.3, tkk);
      tg[B.armL].set(L(-0.4, 1.5, tkk), 0, L(-0.85, 0.25, tkk)); tg[B.armR].set(L(-0.4, 1.5, tkk), 0, L(0.85, -0.25, tkk));
      tg[B.foreL].x = tg[B.foreR].x = L(0.5, 1.2, tkk);
      tg[B.spine].x = L(-0.12, 0.5, tkk); tg[B.chest].x = 0.25 * tkk; tg[B.head].x = 0.35 * tkk;
    }
    // ---- blend + apply
    const fast = this.slamT > 0 || this.punchT > 0 || s.flip > 0 || cl > 0;
    const k = Math.min(1, dt * (fast ? 26 : 14));
    for (let i = 0; i < NB; i++) {
      const c = this.cur[i];
      c.lerp(tg[i], k);
      this.bones[i]?.rotation.set(c.x, c.y, c.z);
    }
    if (this.bones[0]) this.bones[0].position.y = L(this.bones[0].position.y, this.hipY + hipDy, k);
    // flip around the body's centre (hips), not the feet: the old pivot at the soles looked like a cartwheel off a hinge
    const cy = (this.hipY + 0.12) * this.body.scale.y;
    this.body.rotation.x = -s.flip;
    this.body.position.set(0, cy - cy * Math.cos(s.flip), cy * Math.sin(s.flip));
    if (this.bubble && (this.bubbleT -= dt) <= 0) {
      this.root.remove(this.bubble);
      this.bubble.material.map?.dispose();
      this.bubble.material.dispose();
      this.bubble = null;
    }
  }

  dispose(): void {
    for (const g of [this.hat, this.accHead, this.accNeck]) disposeGroup(g);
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
