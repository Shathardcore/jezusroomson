/**
 * «Двадцать одно» trick impact in 3D: the played trick card jumps up from the player's edge of the
 * table, hangs face-out for a beat so everyone can read it, then is slapped down onto the felt:
 * shock ring, flying chips, a coloured flash, a screen shake and a thud. Targeted tricks also shoot
 * a streak to the victim's seat. Purely cosmetic; every client plays it from the shared log.
 */
import * as THREE from 'three';
import type { WorldContext } from '@/game/types';
import { drawCardBack, drawTrickCard, TRICK_COLOR } from './art';
import type { TrickId } from './rules';

const CW = 0.3, CH = 0.42;
const RISE = 0.42, HANG = 0.55, DROP = 0.13, LIE = 2.4, FADE = 0.5;

interface Fly {
  id: TrickId;
  card: THREE.Mesh;
  mats: THREE.Material[];
  from: THREE.Vector3;
  apex: THREE.Vector3;
  land: THREE.Vector3;
  to: THREE.Vector3 | null;
  t: number;
  hit: boolean;
  yawFlat: number;
}
interface Burst { m: THREE.Mesh | THREE.Points; t: number; life: number; kind: 'ring' | 'chips' | 'streak'; v?: Float32Array }

const faceCache = new Map<TrickId, THREE.CanvasTexture>();
function faceTex(id: TrickId): THREE.CanvasTexture {
  let tx = faceCache.get(id);
  if (!tx) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 358;
    drawTrickCard(cv.getContext('2d')!, id, 256, 358);
    tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 8;
    faceCache.set(id, tx);
  }
  return tx;
}
let backTex: THREE.CanvasTexture | null = null;
function back(): THREE.CanvasTexture {
  if (!backTex) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 358;
    drawCardBack(cv.getContext('2d')!, 256, 358);
    backTex = new THREE.CanvasTexture(cv);
    backTex.colorSpace = THREE.SRGBColorSpace;
  }
  return backTex;
}

const ease = (k: number) => 1 - (1 - k) ** 3;
const easeIn = (k: number) => k * k * k;

export class TrickFx {
  private flies: Fly[] = [];
  private bursts: Burst[] = [];
  private flash = new THREE.PointLight(0xffffff, 0, 3.5, 1.6);
  private shakeT = 0;
  private shakeK = 0;
  private group = new THREE.Group();
  private lane = 1;
  /** Called at the moment a card hits the felt (world reactions: dealer flinch, chips…). */
  onImpact: ((id: TrickId) => void) | null = null;

  constructor(private ctx: WorldContext, parent: THREE.Object3D, private tableY: number) {
    parent.add(this.group);
    this.group.add(this.flash);
  }

  /**
   * Play a trick. `from` = the player's edge of the table, `to` = the victim's edge (targeted
   * tricks) or null. The card lands between the player and the middle, turned to face `from`.
   */
  play(id: TrickId, from: THREE.Vector3, to: THREE.Vector3 | null): void {
    const front = new THREE.MeshStandardMaterial({ map: faceTex(id), roughness: 0.45, emissive: 0xffffff, emissiveMap: faceTex(id), emissiveIntensity: 0.0, transparent: true });
    const backM = new THREE.MeshStandardMaterial({ map: back(), roughness: 0.5, transparent: true });
    const edge = new THREE.MeshStandardMaterial({ color: 0xd9b05a, metalness: 0.6, roughness: 0.3, transparent: true });
    // box faces: +x, -x, +y, -y, +z (front), -z (back)
    const card = new THREE.Mesh(new THREE.BoxGeometry(CW, CH, 0.006), [edge, edge, edge, edge, front, backM]);
    this.group.add(card);
    const Y = this.tableY;
    const cam = this.ctx.engine.camera.position;
    // the dealt cards lie in rows along the near and far edges and the target sits in the middle,
    // so tricks land in the free lanes left/right of the target (alternating, so two never stack)
    // (the felt rows run along the table's x axis, whatever chair this client sits on)
    const land = new THREE.Vector3((this.lane = -this.lane) * 0.62, 0, 0.04);
    land.y = Y + 0.004;
    const apex = land.clone().lerp(from.clone().setY(Y), 0.25);
    apex.y = Y + 0.62;
    card.position.copy(from).setY(Y + 0.05);
    this.flies.push({ id, card, mats: [front, backM, edge], from: from.clone().setY(Y + 0.05), apex, land, to: to?.clone().setY(Y + 0.02) ?? null, t: 0, hit: false, yawFlat: Math.atan2(cam.x - land.x, cam.z - land.z) });
    this.ctx.sfx('whoosh');
  }

  update(dt: number): void {
    const cam = this.ctx.engine.camera;
    const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (let i = this.flies.length - 1; i >= 0; i--) {
      const f = this.flies[i];
      f.t += dt;
      const t = f.t;
      const front = f.mats[0] as THREE.MeshStandardMaterial;
      // face-to-camera orientation (for the hang) and lying-flat orientation (after the slap)
      const look = new THREE.Matrix4().lookAt(cam.position, f.card.position, new THREE.Vector3(0, 1, 0));
      qa.setFromRotationMatrix(look);
      qb.setFromEuler(e.set(-Math.PI / 2, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.yawFlat));
      if (t < RISE) {
        const k = ease(t / RISE);
        f.card.position.lerpVectors(f.from, f.apex, k);
        f.card.position.y += Math.sin(k * Math.PI) * 0.12;
        // tumble up: spin around the long axis, then settle facing the camera
        q.setFromEuler(e.set(0, (1 - k) * Math.PI * 3, (1 - k) * 0.6));
        f.card.quaternion.copy(qa).multiply(q);
        f.card.scale.setScalar(0.5 + k * 0.6);
        front.emissiveIntensity = k * 0.55;
      } else if (t < RISE + HANG) {
        const k = (t - RISE) / HANG;
        f.card.position.copy(f.apex);
        f.card.position.y += Math.sin(k * Math.PI) * 0.04 + k * 0.08; // a little wind-up lift
        f.card.quaternion.copy(qa).multiply(q.setFromEuler(e.set(-k * 0.35, 0, Math.sin(k * 9) * 0.03)));
        f.card.scale.setScalar(1.1 + Math.sin(k * Math.PI) * 0.06);
        front.emissiveIntensity = 0.55 + Math.sin(k * Math.PI) * 0.15;
      } else if (t < RISE + HANG + DROP) {
        const k = easeIn((t - RISE - HANG) / DROP);
        const top = f.apex.clone().setY(f.apex.y + 0.08);
        f.card.position.lerpVectors(top, f.land, k);
        f.card.quaternion.slerpQuaternions(qa, qb, Math.min(1, k * 1.3));
        f.card.scale.setScalar(1.1 - k * 0.1);
      } else {
        if (!f.hit) { f.hit = true; this.impact(f); }
        const k = t - RISE - HANG - DROP;
        f.card.position.copy(f.land);
        f.card.position.y += Math.max(0, Math.sin(Math.min(1, k * 6) * Math.PI)) * 0.03 * Math.exp(-k * 6); // tiny bounce
        f.card.quaternion.copy(qb);
        f.card.scale.setScalar(1);
        front.emissiveIntensity = 0.15 + 0.5 * Math.exp(-k * 1.5);
        if (k > LIE) {
          const o = 1 - (k - LIE) / FADE;
          for (const m of f.mats) m.opacity = Math.max(0, o);
          if (o <= 0) { this.group.remove(f.card); f.card.geometry.dispose(); f.mats.forEach((m) => m.dispose()); this.flies.splice(i, 1); }
        }
      }
    }
    // bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.t += dt;
      const m = b.m.material as THREE.Material & { opacity: number };
      if (b.t < 0) { m.opacity = 0; continue; }
      const k = b.t / b.life;
      if (b.kind === 'ring') { b.m.scale.setScalar(0.15 + ease(Math.min(1, k)) * 1.35); m.opacity = (1 - k) * 0.9; }
      else if (b.kind === 'streak') { m.opacity = (1 - k) * 0.95; b.m.scale.x = 1 + k * 0.5; }
      else if (b.kind === 'chips' && b.v) {
        const pos = (b.m as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let j = 0; j < pos.count; j++) {
          b.v[j * 3 + 1] -= 9.8 * dt;
          let x = pos.getX(j) + b.v[j * 3] * dt, y = pos.getY(j) + b.v[j * 3 + 1] * dt, z = pos.getZ(j) + b.v[j * 3 + 2] * dt;
          if (y < this.tableY + 0.01) { y = this.tableY + 0.01; b.v[j * 3 + 1] *= -0.3; b.v[j * 3] *= 0.6; b.v[j * 3 + 2] *= 0.6; }
          pos.setXYZ(j, x, y, z);
        }
        pos.needsUpdate = true;
        m.opacity = Math.min(1, (1 - k) * 2);
      }
      if (k >= 1) { this.group.remove(b.m); b.m.geometry.dispose(); m.dispose(); this.bursts.splice(i, 1); }
    }
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 60);
    // screen shake on the canvas (and the card table overlay), decaying
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const a = this.shakeK * (this.shakeT / 0.4) ** 2;
      const tr = this.shakeT > 0 ? `translate(${((Math.random() - 0.5) * a).toFixed(1)}px, ${((Math.random() - 0.5) * a).toFixed(1)}px)` : '';
      this.ctx.engine.renderer.domElement.style.transform = tr;
      const o = document.getElementById('t21');
      if (o) o.style.transform = tr;
    }
  }

  private impact(f: Fly): void {
    const col = new THREE.Color(TRICK_COLOR[f.id]);
    this.ctx.sfx('thud');
    this.ctx.sfx('card');
    this.ctx.sfx('chips');
    this.shakeT = 0.4;
    this.shakeK = 22;
    this.flash.color.copy(col);
    this.flash.position.copy(f.land).setY(this.tableY + 0.35);
    this.flash.intensity = 16;
    // shock ring on the felt
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(f.land).setY(this.tableY + 0.008);
    this.group.add(ring);
    this.bursts.push({ m: ring, t: 0, life: 0.6, kind: 'ring' });
    const ring2 = ring.clone();
    ring2.material = (ring.material as THREE.MeshBasicMaterial).clone();
    this.group.add(ring2);
    this.bursts.push({ m: ring2, t: -0.1, life: 0.75, kind: 'ring' });
    // sparks / felt dust
    const n = 26;
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3), v = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) {
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.4;
      p.set([f.land.x, this.tableY + 0.02, f.land.z], j * 3);
      v.set([Math.cos(a) * sp, 1.2 + Math.random() * 1.8, Math.sin(a) * sp], j * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: col, size: 0.035, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    this.group.add(pts);
    this.bursts.push({ m: pts, t: 0, life: 0.9, kind: 'chips', v });
    // targeted: streak to the victim
    if (f.to) {
      const d = f.to.clone().sub(f.land);
      const len = d.length();
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.07), new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      streak.geometry.translate(len / 2, 0, 0);
      streak.rotation.set(-Math.PI / 2, 0, Math.atan2(-d.z, d.x));
      streak.position.copy(f.land).setY(this.tableY + 0.012);
      this.group.add(streak);
      this.bursts.push({ m: streak, t: 0, life: 0.7, kind: 'streak' });
      const hitRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      hitRing.rotation.x = -Math.PI / 2;
      hitRing.position.copy(f.to).setY(this.tableY + 0.01);
      hitRing.scale.setScalar(0.1);
      this.group.add(hitRing);
      this.bursts.push({ m: hitRing, t: -0.15, life: 0.6, kind: 'ring' });
    }
    this.onImpact?.(f.id);
  }

  dispose(): void {
    this.ctx.engine.renderer.domElement.style.transform = '';
    for (const f of this.flies) { f.card.geometry.dispose(); f.mats.forEach((m) => m.dispose()); }
    for (const b of this.bursts) { b.m.geometry.dispose(); (b.m.material as THREE.Material).dispose(); }
    this.group.removeFromParent();
  }
}
