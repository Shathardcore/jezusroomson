/**
 * Church puzzle (classic `webhero`): a laser on the left of the nave, three portable mirrors on a 6×4
 * grid of floor plates, three stone blocks. Carry mirrors (E), turn them (R) and send the beam into the
 * inverted cross. Then the Web-slinger, stuck under the vault, comes down and gives you web gloves.
 * Mirror layout is shared state in multiplayer, so friends solve it together.
 */
import * as THREE from 'three';
import { box, cyl, mat } from '@/engine/build';
import { Avatar } from '@/game/Avatar';
import type { Fit } from '@/game/outfits';
import type { Interactable, WorldContext } from '@/game/types';
import { t } from '@/i18n';
import { EXTRA_SOLIDS } from './gen';
import { inChurch } from './church';

const gx = (i: number) => 13.6 + i * 1.3;
const gz = (j: number) => 14.05 + j * 1.3;
const NI = 6, NJ = 4;
const BLK: [number, number][] = [[2, 0], [1, 2], [4, 1]];
const SOL: [number, number, number][] = [[1, 0, 0], [1, 1, 0], [3, 1, 0]];
const START: [number, number, number][] = [[0, 3, 1], [5, 3, 1], [5, 0, 1]];
const BEAMY = 0.92;
const HP = new THREE.Vector3(18.15, 0, 13.5);
const HANGY = 1.0, TOPY = 13;

const HERO_FIT: Fit = {
  top: 'hoodie', topC: 0x2b2d38, bottom: 'joggers', bottomC: 0x16161e, shoe: 'sneakers', shoeC: 0x7aff5a,
  hat: 'none', hatC: 0, acc: 'shades', accC: 0x7aff5a, skin: 0x16161c, hairC: 0x16161c, trimC: 0x7aff5a, glow: true,
};

interface Mirror { i: number; j: number; s: number; held: boolean; g: THREE.Group; rot: THREE.Group; ring: THREE.Mesh; ry: number }

export class ChurchPuzzle {
  private mirrors: Mirror[] = [];
  private held: Mirror | null = null;
  private beams: [THREE.Mesh, THREE.Mesh][] = [];
  private spark: THREE.Mesh;
  private hint: THREE.Mesh;
  private crossM: THREE.MeshStandardMaterial;
  private crossL: THREE.PointLight;
  private hero: Avatar;
  private strand: THREE.Mesh;
  private heroState: 'hidden' | 'descend' | 'hang' | 'leave' = 'hidden';
  private heroT = 0;
  private talkI = 0;
  solved: boolean;
  readonly interactables: Interactable[];
  private offs: (() => void)[] = [];
  private focusAt = new THREE.Vector3();

  constructor(private ctx: WorldContext, root: THREE.Object3D, private giveWeb: () => void) {
    this.solved = ctx.flag('city.church');
    const plateM = mat(0x16121c, { roughness: 0.4, metalness: 0.5 });
    const runeM = new THREE.MeshBasicMaterial({ color: 0x6a3aff, transparent: true, opacity: 0.35, toneMapped: false });
    const runeG = new THREE.RingGeometry(0.4, 0.46, 20).rotateX(-Math.PI / 2);
    for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) {
      box(1.15, 0.04, 1.15, plateM, { parent: root, x: gx(i), y: 0.1, z: gz(j) });
      const r = new THREE.Mesh(runeG, runeM);
      r.position.set(gx(i), 0.125, gz(j));
      root.add(r);
    }
    const stone = mat(0x6a6474, { roughness: 0.9 });
    for (const [i, j] of BLK) {
      box(1, 1.15, 1, stone, { parent: root, x: gx(i), y: 0.6, z: gz(j) }, 0.04);
      EXTRA_SOLIDS.push([gx(i) - 0.5, gz(j) - 0.5, gx(i) + 0.5, gz(j) + 0.5, 1.2]);
    }
    const goldM = mat(0xc9a24a, { metalness: 0.85, roughness: 0.3 });
    const pedM = mat(0x2a2630, { roughness: 0.7 });
    const mirM = mat(0xe8eeff, { metalness: 1, roughness: 0.04 });
    const ringG = new THREE.RingGeometry(0.42, 0.5, 20).rotateX(-Math.PI / 2);
    const state = this.state();
    START.forEach((_, k) => {
      const g = new THREE.Group();
      cyl(0.24, 0.32, 0.4, pedM, { parent: g, y: 0.3 }, 10);
      const rot = new THREE.Group();
      rot.position.y = 0.1;
      g.add(rot);
      box(1.1, 1, 0.1, goldM, { parent: rot, y: 0.92 });
      box(0.98, 0.88, 0.12, mirM, { parent: rot, y: 0.92 });
      const ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0x9ae0ff, transparent: true, opacity: 0, toneMapped: false }));
      ring.position.y = 0.14;
      g.add(ring);
      const [i, j, s] = state[k];
      const m: Mirror = { i, j, s, held: false, g, rot, ring, ry: s ? Math.PI / 4 : -Math.PI / 4 };
      g.position.set(gx(i), 0, gz(j));
      root.add(g);
      this.mirrors.push(m);
    });
    // laser emitter
    const emi = new THREE.Group();
    emi.position.set(12.5, 0, gz(0));
    root.add(emi);
    box(0.7, 0.55, 0.55, goldM, { parent: emi, y: 0.92 });
    cyl(0.16, 0.26, 0.7, pedM, { parent: emi, y: 0.35 }, 8);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3040, toneMapped: false }));
    lens.position.set(0.38, 0.92, 0);
    emi.add(lens);
    // inverted cross receiver
    this.crossM = new THREE.MeshStandardMaterial({ color: 0x2a1418, metalness: 0.7, roughness: 0.35, emissive: 0xff1030, emissiveIntensity: this.solved ? 2.4 : 0.15 });
    const cross = new THREE.Group();
    cross.position.set(gx(3), 0, 19.15);
    root.add(cross);
    box(0.6, 0.3, 0.6, pedM, { parent: cross, y: 0.15 });
    box(0.18, 2.6, 0.18, this.crossM, { parent: cross, y: 1.6 });
    box(1.2, 0.18, 0.18, this.crossM, { parent: cross, y: 0.92 });
    this.crossL = new THREE.PointLight(0xff2030, this.solved ? 6 : 1.2, 9, 1.8);
    this.crossL.position.set(17.5, 2.2, 19.3);
    root.add(this.crossL);
    // beam segments
    const beamM = new THREE.MeshBasicMaterial({ color: 0xff2a3a, toneMapped: false });
    const glowM = new THREE.MeshBasicMaterial({ color: 0xff1030, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const bG = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 14; i++) {
      const b = new THREE.Mesh(bG, beamM), gl = new THREE.Mesh(bG, glowM);
      b.visible = gl.visible = false;
      root.add(b, gl);
      this.beams.push([b, gl]);
    }
    this.spark = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd0d8, toneMapped: false }));
    root.add(this.spark);
    this.hint = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.56, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7aff5a, transparent: true, opacity: 0.7, toneMapped: false }));
    this.hint.visible = false;
    root.add(this.hint);
    this.drawBeam();
    // the Web-slinger, hanging upside down on a strand from the vault
    this.hero = new Avatar(HERO_FIT, t('wb.heroName'));
    this.hero.root.rotation.x = Math.PI;
    this.hero.showName(false);
    this.strand = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 4).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xe8f0ff }));
    root.add(this.hero.root, this.strand);
    if (this.solved) { this.heroState = 'hang'; this.placeHero(HANGY); } else this.heroShow(false);

    this.interactables = [
      {
        id: 'mirror', noAim: true, radius: 1.7, at: this.focusAt,
        label: () => (this.held ? t('wb.drop') : t('wb.pick')),
        enabled: () => !!this.held || !!this.nearMirror(),
        use: () => (this.held ? this.drop() : this.pick(this.nearMirror()!)),
      },
      {
        id: 'hero', radius: 3.2, at: new THREE.Vector3(HP.x, 1.6, HP.z),
        label: 'wb.talk',
        enabled: () => this.heroState === 'hang' && this.ctx.player.pos.y < 3,
        use: () => this.talk(),
      },
    ];
    const kd = (e: KeyboardEvent) => {
      if (e.code !== 'KeyR' || e.repeat || ctx.input.blocked) return;
      const m = this.held ?? this.nearMirror();
      if (m) this.rotate(m);
    };
    addEventListener('keydown', kd);
    this.offs.push(() => removeEventListener('keydown', kd));
    this.offs.push(ctx.shared.watch('city.mir', () => this.applyShared()));
    this.offs.push(ctx.net.onEvent('city.church', () => this.solve()));
  }

  private state(): [number, number, number][] {
    const s = this.ctx.shared.get<[number, number, number][] | null>('city.mir', null);
    if (s && s.length === 3) return s;
    return (this.solved ? SOL : START).map((q) => [...q] as [number, number, number]);
  }
  private applyShared(): void {
    const s = this.state();
    this.mirrors.forEach((m, k) => {
      if (m === this.held) return;
      [m.i, m.j, m.s] = s[k];
    });
    this.drawBeam();
  }
  private push(): void {
    this.ctx.shared.set('city.mir', this.mirrors.map((m) => [m.held ? -9 : m.i, m.held ? -9 : m.j, m.s]));
  }

  private trace(): { pts: [number, number][]; hit: boolean } {
    const pts: [number, number][] = [[12.85, gz(0)]];
    let c = -1, r = 0, dx = 1, dz = 0, hit = false;
    for (let n = 0; n < 40; n++) {
      c += dx; r += dz;
      if (c < 0 || c >= NI || r < 0 || r >= NJ) {
        c -= dx; r -= dz;
        let ex: number, ez: number;
        if (dz === 1 && c === 3) { ex = gx(3); ez = 19.05; hit = true; }
        else if (dx === 1) { ex = 22.3; ez = gz(r); }
        else if (dx === -1) { ex = 12.85; ez = gz(r); }
        else if (dz === 1) { ex = gx(c); ez = 20.9; }
        else { ex = gx(c); ez = 11.1; }
        pts.push([ex, ez]);
        break;
      }
      if (BLK.some(([i, j]) => i === c && j === r)) { pts.push([gx(c) - dx * 0.52, gz(r) - dz * 0.52]); break; }
      const m = this.mirrors.find((q) => !q.held && q.i === c && q.j === r);
      if (m) {
        pts.push([gx(c), gz(r)]);
        const tt = dx;
        if (m.s === 0) { dx = dz; dz = tt; } else { dx = -dz; dz = -tt; }
      }
    }
    return { pts, hit };
  }
  private drawBeam(): boolean {
    const { pts, hit } = this.trace();
    this.beams.forEach(([b, gl], i) => {
      if (i < pts.length - 1) {
        const a = pts[i], c = pts[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx);
        b.position.set((a[0] + c[0]) / 2, BEAMY, (a[1] + c[1]) / 2);
        b.scale.set(Math.max(0.01, L), 0.05, 0.05);
        b.rotation.y = ry;
        gl.position.copy(b.position);
        gl.scale.set(Math.max(0.01, L), 0.2, 0.2);
        gl.rotation.y = ry;
        b.visible = gl.visible = true;
      } else b.visible = gl.visible = false;
    });
    const e = pts[pts.length - 1];
    this.spark.position.set(e[0], BEAMY, e[1]);
    if (hit && !this.solved) this.ctx.net.event('city.church');
    return hit;
  }

  private fwdPt(d: number): [number, number] {
    const p = this.ctx.player;
    return [p.pos.x - Math.sin(p.yaw) * d, p.pos.z - Math.cos(p.yaw) * d];
  }
  private nearMirror(): Mirror | null {
    const p = this.ctx.player.pos;
    if (this.held || !inChurch(p.x, p.z) || p.y > 2) return null;
    let best: Mirror | null = null, bd = 1.6;
    for (const m of this.mirrors) {
      if (m.i < 0) continue;
      const d = Math.hypot(p.x - gx(m.i), p.z - gz(m.j));
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
  private dropCell(): [number, number] | null {
    const f = this.fwdPt(1.4);
    const i = Math.round((f[0] - 13.6) / 1.3), j = Math.round((f[1] - 14.05) / 1.3);
    if (i < 0 || i >= NI || j < 0 || j >= NJ) return null;
    if (Math.hypot(gx(i) - f[0], gz(j) - f[1]) > 1.1) return null;
    if (BLK.some(([a, b]) => a === i && b === j) || this.mirrors.some((m) => !m.held && m.i === i && m.j === j)) return null;
    return [i, j];
  }
  private pick(m: Mirror): void {
    this.held = m;
    m.held = true;
    this.ctx.sfx('pickup');
    this.push();
    this.drawBeam();
  }
  private drop(): void {
    const c = this.dropCell();
    if (!c || !this.held) { this.ctx.sfx('bad'); this.ctx.hud.toast(t('wb.noDrop'), false, 1200); return; }
    this.held.i = c[0]; this.held.j = c[1]; this.held.held = false;
    this.held = null;
    this.ctx.sfx('card');
    this.push();
    this.drawBeam();
  }
  private rotate(m: Mirror): void {
    m.s = 1 - m.s;
    this.ctx.sfx('card');
    if (!m.held) this.push();
    this.drawBeam();
  }

  /** Dev panel: put the mirrors in the solved spots. */
  devSolve(): void {
    this.held = null;
    this.mirrors.forEach((m, k) => { [m.i, m.j, m.s] = SOL[k]; m.held = false; });
    this.push();
    this.drawBeam();
  }
  private solve(): void {
    if (this.solved) return;
    this.solved = true;
    this.ctx.flag('city.church', true);
    void this.ctx.wallet.earn('city.church');
    this.ctx.sfx('win');
    this.ctx.hud.toast(t('wb.solved'), true, 4500);
    this.crossM.emissiveIntensity = 2.4;
    this.crossL.intensity = 6;
    this.heroState = 'descend';
    this.heroT = 0;
    this.heroShow(true);
  }
  private talk(): void {
    this.ctx.sfx('blip');
    const lines = ['wb.t1', 'wb.t2', 'wb.t3'] as const;
    if (!this.ctx.flag('city.web')) {
      if (this.talkI < lines.length) { this.ctx.hud.toast('🕸 ' + t(lines[this.talkI]), false, 5200); this.talkI++; if (this.talkI < lines.length) return; }
      this.giveWeb();
      this.heroState = 'leave';
      this.heroT = 0;
      this.talkI = 0;
    } else this.ctx.hud.toast('🕸 ' + t('wb.again'), false, 3500);
  }
  private heroShow(v: boolean): void {
    this.hero.root.visible = this.strand.visible = v;
  }
  private placeHero(y: number): void {
    // feet up at y + 1.85, head down near y
    this.hero.root.position.set(HP.x, y + 1.85, HP.z);
    this.strand.position.set(HP.x, y + 1.85, HP.z);
    this.strand.scale.y = Math.max(0.01, 14.8 - (y + 1.85));
  }

  update(dt: number, time: number): void {
    // carried mirror floats in front of the player
    const p = this.ctx.player;
    if (this.held && (!inChurch(p.pos.x, p.pos.z) || p.pos.y > 2)) { this.held.held = false; this.held = null; this.applyShared(); this.push(); }
    for (const m of this.mirrors) {
      const tg = m.s ? Math.PI / 4 : -Math.PI / 4;
      m.ry += (tg - m.ry) * Math.min(1, dt * 10);
      m.rot.rotation.y = m.ry;
      const k = Math.min(1, dt * 12);
      if (m.held) {
        const f = this.fwdPt(1.3);
        m.g.position.x += (f[0] - m.g.position.x) * k;
        m.g.position.z += (f[1] - m.g.position.z) * k;
        m.g.position.y += (p.pos.y + 0.45 + Math.sin(time * 3) * 0.05 - m.g.position.y) * k;
        m.g.rotation.y = p.yaw;
        m.g.visible = true;
      } else if (m.i < 0) m.g.visible = false; // carried by someone else
      else {
        m.g.visible = true;
        m.g.position.x += (gx(m.i) - m.g.position.x) * k;
        m.g.position.z += (gz(m.j) - m.g.position.z) * k;
        m.g.position.y += (0 - m.g.position.y) * k;
        m.g.rotation.y *= 1 - k;
      }
      (m.ring.material as THREE.MeshBasicMaterial).opacity = this.nearMirror() === m ? 0.6 : 0;
    }
    const near = this.nearMirror();
    if (this.held) {
      const c = this.dropCell();
      this.hint.visible = !!c;
      if (c) this.hint.position.set(gx(c[0]), 0.14, gz(c[1]));
      this.focusAt.copy(this.held.g.position);
    } else {
      this.hint.visible = false;
      if (near) this.focusAt.set(gx(near.i), 0.9, gz(near.j));
    }
    // hero
    this.heroT += dt;
    if (this.heroState === 'descend') {
      const u = Math.min(1, this.heroT / 3.2), e = 1 - Math.pow(1 - u, 3);
      this.placeHero(TOPY + (HANGY - TOPY) * e);
      this.hero.root.rotation.y = Math.PI / 2 + Math.sin(time * 2) * 0.3 * (1 - u);
      if (u >= 1) this.heroState = 'hang';
    } else if (this.heroState === 'hang') {
      this.placeHero(HANGY + Math.sin(time * 1.2) * 0.12);
      this.hero.root.rotation.z = Math.sin(time * 0.9) * 0.12;
      this.hero.root.rotation.y = Math.atan2(p.pos.x - HP.x, p.pos.z - HP.z) * 0.6 + Math.sin(time * 0.4) * 0.2;
    } else if (this.heroState === 'leave') {
      const y = this.hero.root.position.y - 1.85 + dt * (3 + this.heroT * 5);
      this.placeHero(y);
      this.hero.root.rotation.y += dt * 5;
      if (y > 12) { this.heroState = 'hidden'; this.heroShow(false); }
    }
    if (this.heroState !== 'hidden') this.hero.update(dt);
  }

  dispose(): void {
    this.offs.forEach((f) => f());
    this.hero.dispose();
    EXTRA_SOLIDS.length = 0;
  }
}
