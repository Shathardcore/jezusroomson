/**
 * Church puzzle (classic `webhero`, extended into three stages): a laser on the left of the nave and a
 * 6×4 grid of floor plates. Carry pieces (E), turn them (R), send the beam where it must go:
 *  1) one mirror → the inverted cross;
 *  2) three mirrors, the beam must pass through a floating crystal on its way to the cross;
 *  3) a glass prism splits the beam: the cross AND the chalice before the altar must burn at once,
 *     through a crystal.
 * Each solved stage lights a candle on the cross; after the third the Web-slinger, stuck under the
 * vault, comes down and gives you web gloves. Pieces + stage are shared state, friends solve together.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import { box, canvasTex, cyl, mat } from '@/engine/build';
import { Avatar } from '@/game/Avatar';
import type { Fit } from '@/game/outfits';
import type { Interactable, WorldContext } from '@/game/types';
import { t } from '@/i18n';
import { EXTRA_SOLIDS } from './gen';
import { inChurch } from './church';

const gx = (i: number) => 13.6 + i * 1.3;
const gz = (j: number) => 14.05 + j * 1.3;
const NI = 6, NJ = 4;
const BEAMY = 0.92;
const HP = new THREE.Vector3(18.15, 0, 13.5);
const HANGY = 1.0, TOPY = 13;
const CHALX = 21.15;

type Kind = 'm' | 's';
/** exit = where the beam must leave the grid: [col/row, side] — 'cross' = down at column 3, 'chal' = right at row r */
interface Stage { em: number; blk: [number, number][]; gem: [number, number][]; chal: number | null; pieces: [Kind, number, number, number][]; sol: [number, number, number][] }
const STAGES: Stage[] = [
  { em: 1, blk: [[4, 1]], gem: [], chal: null, pieces: [['m', 0, 3, 1]], sol: [[3, 1, 0]] },
  { em: 3, blk: [[5, 3], [5, 1]], gem: [[2, 0]], chal: null, pieces: [['m', 1, 1, 0], ['m', 4, 0, 1], ['m', 2, 2, 0]], sol: [[0, 3, 1], [0, 0, 1], [3, 0, 0]] },
  { em: 3, blk: [[2, 3], [0, 0]], gem: [[4, 2]], chal: 2, pieces: [['s', 1, 1, 0], ['m', 5, 0, 1], ['m', 3, 0, 0]], sol: [[3, 2, 0], [0, 3, 1], [0, 2, 1]] },
];

const HERO_FIT: Fit = {
  top: 'hoodie', topC: 0x2b2d38, bottom: 'joggers', bottomC: 0x16161e, shoe: 'sneakers', shoeC: 0x7aff5a,
  hat: 'none', hatC: 0, acc: 'shades', accC: 0x7aff5a, skin: 0x16161c, hairC: 0x16161c, trimC: 0x7aff5a, glow: true,
};

interface Piece { k: Kind; i: number; j: number; s: number; held: boolean; g: THREE.Group; rot: THREE.Group; ring: THREE.Mesh; ry: number }
interface Shared { st: number; p: [number, number, number][] }

export class ChurchPuzzle {
  private pieces: Piece[] = [];
  private held: Piece | null = null;
  private beams: [THREE.Mesh, THREE.Mesh][] = [];
  private sparks: THREE.Mesh[] = [];
  private hint: THREE.Mesh;
  private crossM: THREE.MeshStandardMaterial;
  private crossL: THREE.PointLight;
  private chalM: THREE.MeshStandardMaterial;
  private chal: THREE.Group;
  private emi: THREE.Group;
  private blocks: THREE.Mesh[] = [];
  private gems: { m: THREE.Mesh; i: number; j: number }[] = [];
  private gemM: THREE.MeshStandardMaterial;
  private gemOn: THREE.MeshStandardMaterial;
  private candles: THREE.Mesh[] = [];
  private hero: Avatar;
  private strand: THREE.Mesh;
  private heroState: 'hidden' | 'descend' | 'hang' | 'leave' = 'hidden';
  private heroT = 0;
  private talkI = 0;
  private talkUntil = 0;
  private stage = 0;
  private advanceT = -1;
  private litGems = new Set<string>();
  solved: boolean;
  readonly interactables: Interactable[];
  private offs: (() => void)[] = [];
  private focusAt = new THREE.Vector3();
  private extra0 = EXTRA_SOLIDS.length;
  private mk: { plate: THREE.Material; mirM: THREE.Material; goldM: THREE.Material; pedM: THREE.Material; prismM: THREE.Material; ringG: THREE.BufferGeometry };

  constructor(private ctx: WorldContext, private root: THREE.Object3D, private giveWeb: () => void) {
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
    const goldM = mat(0xc9a24a, { metalness: 0.85, roughness: 0.3 });
    const pedM = mat(0x2a2630, { roughness: 0.7 });
    this.mk = {
      plate: plateM, goldM, pedM,
      mirM: mat(0xffffff, { map: mirrorTex(), metalness: 0.6, roughness: 0.12, emissive: 0x6a6a8a, emissiveMap: mirrorTex(), emissiveIntensity: 0.35 }),
      prismM: new THREE.MeshPhysicalMaterial({ color: 0x9ae8ff, roughness: 0.02, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.55, emissive: 0x2a8aff, emissiveIntensity: 0.35 }),
      ringG: new THREE.RingGeometry(0.42, 0.5, 20).rotateX(-Math.PI / 2),
    };
    // laser emitter (moves to the stage's row)
    this.emi = new THREE.Group();
    root.add(this.emi);
    box(0.7, 0.55, 0.55, goldM, { parent: this.emi, y: 0.92 });
    cyl(0.16, 0.26, 0.7, pedM, { parent: this.emi, y: 0.35 }, 8);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3040, toneMapped: false }));
    lens.position.set(0.38, 0.92, 0);
    this.emi.add(lens);
    // inverted cross receiver + three stage candles on its base
    this.crossM = new THREE.MeshStandardMaterial({ color: 0x2a1418, metalness: 0.7, roughness: 0.35, emissive: 0xff1030, emissiveIntensity: this.solved ? 2.4 : 0.15 });
    const cross = new THREE.Group();
    cross.position.set(gx(3), 0, 19.15);
    root.add(cross);
    box(1.6, 0.3, 0.6, pedM, { parent: cross, y: 0.15 });
    box(0.18, 2.6, 0.18, this.crossM, { parent: cross, y: 1.6 });
    box(1.2, 0.18, 0.18, this.crossM, { parent: cross, y: 0.92 });
    const waxM = mat(0xeee6d4, { roughness: 0.8 });
    for (let k = 0; k < 3; k++) {
      const x = (k - 1) * 0.6 + (k === 1 ? 0 : 0);
      cyl(0.05, 0.05, 0.24, waxM, { parent: cross, x: k === 1 ? 0.5 : x - (k === 2 ? 0 : 0.1), y: 0.42, z: 0.12 }, 8);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb040, toneMapped: false }));
      f.scale.y = 1.8;
      f.position.set(k === 1 ? 0.5 : x - (k === 2 ? 0 : 0.1), 0.6, 0.12);
      f.visible = false;
      cross.add(f);
      this.candles.push(f);
    }
    this.crossL = new THREE.PointLight(0xff2030, this.solved ? 6 : 1.2, 9, 1.8);
    this.crossL.position.set(17.5, 2.2, 19.3);
    root.add(this.crossL);
    // chalice before the altar (stage 3's second target)
    this.chalM = new THREE.MeshStandardMaterial({ color: 0x3a0a10, emissive: 0xff2030, emissiveIntensity: 0.1, roughness: 0.3 });
    this.chal = new THREE.Group();
    root.add(this.chal);
    cyl(0.2, 0.28, 0.5, pedM, { parent: this.chal, y: 0.25 }, 10);
    cyl(0.05, 0.08, 0.3, goldM, { parent: this.chal, y: 0.62 }, 8);
    cyl(0.24, 0.06, 0.28, goldM, { parent: this.chal, y: 0.9 }, 14);
    cyl(0.2, 0.2, 0.04, this.chalM, { parent: this.chal, y: 1.03 }, 14);
    // crystals the beam must pass through
    this.gemM = new THREE.MeshStandardMaterial({ color: 0x8a6aff, roughness: 0.1, metalness: 0.2, emissive: 0x4a2aff, emissiveIntensity: 0.25, flatShading: true, transparent: true, opacity: 0.85 });
    this.gemOn = this.gemM.clone();
    this.gemOn.emissive.setHex(0xff60ff);
    this.gemOn.emissiveIntensity = 2.6;
    // beam segments (the prism makes a tree: more segments)
    const beamM = new THREE.MeshBasicMaterial({ color: 0xff2a3a, toneMapped: false });
    const glowM = new THREE.MeshBasicMaterial({ color: 0xff1030, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const bG = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 28; i++) {
      const b = new THREE.Mesh(bG, beamM), gl = new THREE.Mesh(bG, glowM);
      b.visible = gl.visible = false;
      root.add(b, gl);
      this.beams.push([b, gl]);
    }
    const spG = new THREE.SphereGeometry(0.14, 10, 8), spM = new THREE.MeshBasicMaterial({ color: 0xffd0d8, toneMapped: false });
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(spG, spM); m.visible = false; root.add(m); this.sparks.push(m); }
    this.hint = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.56, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, toneMapped: false }));
    this.hint.visible = false;
    root.add(this.hint);
    this.stage = this.solved ? STAGES.length - 1 : 0;
    this.load(this.shared());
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
        label: () => (this.held ? t('wb.drop') : t(this.nearPiece()?.k === 's' ? 'wb.pickPrism' : 'wb.pick')),
        enabled: () => !!this.held || !!this.nearPiece(),
        use: () => (this.held ? this.drop() : this.pick(this.nearPiece()!)),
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
      const m = this.held ?? this.nearPiece();
      if (m) this.rotate(m);
    };
    addEventListener('keydown', kd);
    this.offs.push(() => removeEventListener('keydown', kd));
    this.offs.push(ctx.shared.watch('city.lz', () => this.applyShared()));
    this.offs.push(ctx.net.onEvent('city.church', () => this.solve()));
  }

  private shared(): Shared {
    const s = this.ctx.shared.get<Shared | null>('city.lz', null);
    const st = s && typeof s.st === 'number' ? Math.min(STAGES.length - 1, Math.max(0, s.st)) : this.stage;
    const def = STAGES[st];
    if (s && Array.isArray(s.p) && s.p.length === def.pieces.length) return { st, p: s.p };
    const p = (this.solved && st === STAGES.length - 1 ? def.sol : def.pieces.map(([, i, j, r]) => [i, j, r] as [number, number, number]));
    return { st, p: p.map((q) => [...q] as [number, number, number]) };
  }

  /** Build the stage's blocks, crystals and pieces. */
  private load(sh: Shared): void {
    this.stage = sh.st;
    const S = STAGES[this.stage];
    EXTRA_SOLIDS.length = this.extra0;
    for (const b of this.blocks) this.root.remove(b);
    this.blocks = [];
    const stone = blockM();
    for (const [i, j] of S.blk) {
      this.blocks.push(box(1, 1.15, 1, stone, { parent: this.root, x: gx(i), y: 0.6, z: gz(j) }, 0.04));
      EXTRA_SOLIDS.push([gx(i) - 0.5, gz(j) - 0.5, gx(i) + 0.5, gz(j) + 0.5, 1.2]);
    }
    for (const g of this.gems) this.root.remove(g.m);
    this.gems = S.gem.map(([i, j]) => {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), this.gemM);
      m.scale.y = 1.5;
      m.position.set(gx(i), BEAMY, gz(j));
      this.root.add(m);
      return { m, i, j };
    });
    this.chal.visible = S.chal !== null;
    if (S.chal !== null) this.chal.position.set(CHALX, 0, gz(S.chal));
    this.emi.position.set(12.5, 0, gz(S.em));
    for (const p of this.pieces) this.root.remove(p.g);
    this.pieces = [];
    this.held = null;
    S.pieces.forEach(([k], n) => {
      const g = new THREE.Group();
      cyl(0.24, 0.32, 0.4, this.mk.pedM, { parent: g, y: 0.3 }, 10);
      const rot = new THREE.Group();
      rot.position.y = 0.1;
      g.add(rot);
      if (k === 'm') {
        box(1.1, 1, 0.1, this.mk.goldM, { parent: rot, y: 0.92 });
        box(0.98, 0.88, 0.12, this.mk.mirM, { parent: rot, y: 0.92 });
      } else {
        // prism: a glass slab on a gold frame, half-silvered (light goes through and bounces)
        box(1.06, 0.92, 0.18, this.mk.prismM, { parent: rot, y: 0.92, shadow: false });
        box(1.1, 0.06, 0.2, this.mk.goldM, { parent: rot, y: 1.4 });
        box(1.1, 0.06, 0.2, this.mk.goldM, { parent: rot, y: 0.45 });
      }
      const ring = new THREE.Mesh(this.mk.ringG, new THREE.MeshBasicMaterial({ color: 0x9ae0ff, transparent: true, opacity: 0, toneMapped: false }));
      ring.position.y = 0.14;
      g.add(ring);
      const [i, j, s] = sh.p[n];
      const p: Piece = { k, i, j, s, held: false, g, rot, ring, ry: s ? Math.PI / 4 : -Math.PI / 4 };
      g.position.set(gx(Math.max(0, i)), 0, gz(Math.max(0, j)));
      this.root.add(g);
      this.pieces.push(p);
    });
    for (let k = 0; k < this.candles.length; k++) this.candles[k].visible = this.solved || k < this.stage;
    this.drawBeam();
  }

  private applyShared(): void {
    const sh = this.shared();
    if (sh.st !== this.stage) { this.load(sh); return; }
    this.pieces.forEach((m, k) => {
      if (m === this.held) return;
      [m.i, m.j, m.s] = sh.p[k];
    });
    this.drawBeam();
  }
  private push(): void {
    this.ctx.shared.set('city.lz', { st: this.stage, p: this.pieces.map((m) => [m.held ? -9 : m.i, m.held ? -9 : m.j, m.s]) });
  }

  /** Beam tree: segments, where it leaves the grid, which crystals it passes. */
  private trace(): { segs: [number, number, number, number][]; ends: [number, number][]; cross: boolean; chal: boolean; gems: Set<string> } {
    const S = STAGES[this.stage];
    const segs: [number, number, number, number][] = [];
    const ends: [number, number][] = [];
    const gems = new Set<string>();
    let cross = false, chal = false;
    const seen = new Set<string>();
    const stack: [number, number, number, number, number, number][] = [[-1, S.em, 1, 0, 12.85, gz(S.em)]];
    while (stack.length && segs.length < 26) {
      let [c, r, dx, dz, sx, sz] = stack.pop()!;
      for (let n = 0; n < 40; n++) {
        c += dx; r += dz;
        const key = `${c},${r},${dx},${dz}`;
        if (seen.has(key)) break;
        seen.add(key);
        if (c < 0 || c >= NI || r < 0 || r >= NJ) {
          c -= dx; r -= dz;
          let ex: number, ez: number;
          if (dz === 1 && c === 3) { ex = gx(3); ez = 19.05; cross = true; }
          else if (dx === 1 && S.chal === r) { ex = CHALX; ez = gz(r); chal = true; }
          else if (dx === 1) { ex = 22.3; ez = gz(r); }
          else if (dx === -1) { ex = 12.85; ez = gz(r); }
          else if (dz === 1) { ex = gx(c); ez = 20.9; }
          else { ex = gx(c); ez = 11.1; }
          segs.push([sx, sz, ex, ez]); ends.push([ex, ez]);
          break;
        }
        if (S.blk.some(([i, j]) => i === c && j === r)) { const ex = gx(c) - dx * 0.52, ez = gz(r) - dz * 0.52; segs.push([sx, sz, ex, ez]); ends.push([ex, ez]); break; }
        if (S.gem.some(([i, j]) => i === c && j === r)) gems.add(`${c},${r}`);
        const m = this.pieces.find((q) => !q.held && q.i === c && q.j === r);
        if (m) {
          segs.push([sx, sz, gx(c), gz(r)]);
          sx = gx(c); sz = gz(r);
          const ndx = m.s === 0 ? dz : -dz, ndz = m.s === 0 ? dx : -dx;
          if (m.k === 's') stack.push([c, r, ndx, ndz, sx, sz]);
          else { dx = ndx; dz = ndz; }
        }
      }
    }
    return { segs, ends, cross, chal, gems };
  }
  private drawBeam(): void {
    const S = STAGES[this.stage];
    const { segs, ends, cross, chal, gems } = this.trace();
    this.beams.forEach(([b, gl], i) => {
      const q = segs[i];
      if (!q) { b.visible = gl.visible = false; return; }
      const dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx);
      b.position.set((q[0] + q[2]) / 2, BEAMY, (q[1] + q[3]) / 2);
      b.scale.set(Math.max(0.01, L), 0.05, 0.05);
      b.rotation.y = ry;
      gl.position.copy(b.position);
      gl.scale.set(Math.max(0.01, L), 0.2, 0.2);
      gl.rotation.y = ry;
      b.visible = gl.visible = true;
    });
    this.sparks.forEach((m, i) => { const e = ends[i]; m.visible = !!e; if (e) m.position.set(e[0], BEAMY, e[1]); });
    for (const g of this.gems) g.m.material = gems.has(`${g.i},${g.j}`) ? this.gemOn : this.gemM;
    for (const k of gems) if (!this.litGems.has(k)) Audio.tone(1568, 0.25, 'sine', 0.05);
    this.litGems = gems;
    const lit = this.solved || cross;
    this.crossM.emissiveIntensity = lit ? 2.4 : 0.15;
    this.chalM.emissiveIntensity = chal ? 3 : 0.1;
    const done = cross && (S.chal === null || chal) && gems.size === S.gem.length;
    if (done && !this.solved && this.advanceT < 0) this.stageDone();
  }

  private stageDone(): void {
    this.ctx.sfx('fix');
    this.candles[this.stage].visible = true;
    if (this.stage >= STAGES.length - 1) { this.ctx.net.event('city.church'); return; }
    this.ctx.hud.toast(t('wb.stage', { n: this.stage + 1, total: STAGES.length }), true, 2600);
    this.advanceT = 2.2;
  }

  private fwdPt(d: number): [number, number] {
    const p = this.ctx.player;
    return [p.pos.x - Math.sin(p.yaw) * d, p.pos.z - Math.cos(p.yaw) * d];
  }
  private nearPiece(): Piece | null {
    const p = this.ctx.player.pos;
    if (this.held || !inChurch(p.x, p.z) || p.y > 2) return null;
    let best: Piece | null = null, bd = 1.6;
    for (const m of this.pieces) {
      if (m.i < 0) continue;
      const d = Math.hypot(p.x - gx(m.i), p.z - gz(m.j));
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }
  private dropCell(): [number, number] | null {
    const S = STAGES[this.stage];
    const f = this.fwdPt(1.4);
    const i = Math.round((f[0] - 13.6) / 1.3), j = Math.round((f[1] - 14.05) / 1.3);
    if (i < 0 || i >= NI || j < 0 || j >= NJ) return null;
    if (Math.hypot(gx(i) - f[0], gz(j) - f[1]) > 1.1) return null;
    if (S.blk.some(([a, b]) => a === i && b === j) || S.gem.some(([a, b]) => a === i && b === j) || this.pieces.some((m) => !m.held && m.i === i && m.j === j)) return null;
    return [i, j];
  }
  private pick(m: Piece): void {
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
  private rotate(m: Piece): void {
    m.s = 1 - m.s;
    this.ctx.sfx('card');
    if (!m.held) this.push();
    this.drawBeam();
  }

  /** Dev panel: solve the current stage. */
  devSolve(): void {
    if (this.advanceT >= 0) { this.advanceT = 0.001; return; }
    this.held = null;
    const S = STAGES[this.stage];
    this.pieces.forEach((m, k) => { [m.i, m.j, m.s] = S.sol[k]; m.held = false; });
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
    for (const c of this.candles) c.visible = true;
    this.heroState = 'descend';
    this.heroT = 0;
    this.heroShow(true);
  }
  /** Mumble (a soft made-up language) instead of a beep: about one syllable per 4 letters. */
  private say(text: string): void {
    const now = performance.now();
    if (now < this.talkUntil) return;
    const len = Audio.babble(Math.max(4, Math.min(22, Math.round(text.length / 4.5))), 128, 0.045);
    this.talkUntil = now + len * 1000;
    this.hero.act('wave', Math.max(1.2, len));
  }
  private talk(): void {
    const lines = ['wb.t1', 'wb.t2', 'wb.t3'] as const;
    if (!this.ctx.flag('city.web')) {
      if (this.talkI < lines.length) { const tx = t(lines[this.talkI]); this.say(tx); this.ctx.hud.toast('🕸 ' + tx, false, 5200); this.talkI++; if (this.talkI < lines.length) return; }
      this.giveWeb();
      this.heroState = 'leave';
      this.heroT = 0;
      this.talkI = 0;
    } else { this.say(t('wb.again')); this.ctx.hud.toast('🕸 ' + t('wb.again'), false, 3500); }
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
    // next stage after a short pause (whoever solved it sends the new layout)
    if (this.advanceT >= 0) {
      this.advanceT -= dt;
      if (this.advanceT < 0) {
        const st = Math.min(STAGES.length - 1, this.stage + 1);
        this.load({ st, p: STAGES[st].pieces.map(([, i, j, r]) => [i, j, r]) });
        this.push();
        this.ctx.sfx('whoosh');
        this.ctx.hud.toast(t(st === 1 ? 'wb.goal1' : 'wb.goal2'), true, 6000);
      }
    }
    for (const g of this.gems) { g.m.rotation.y = time * 1.4; g.m.position.y = BEAMY + Math.sin(time * 2 + g.i) * 0.05; }
    // carried piece floats in front of the player
    const p = this.ctx.player;
    if (this.held && (!inChurch(p.pos.x, p.pos.z) || p.pos.y > 2)) { this.held.held = false; this.held = null; this.applyShared(); this.push(); }
    for (const m of this.pieces) {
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
      (m.ring.material as THREE.MeshBasicMaterial).opacity = this.nearPiece() === m ? 0.6 : 0;
    }
    const near = this.nearPiece();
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
    this.solids();
  }

  /** Everything on the puzzle floor is solid: blocks, emitter, cross, chalice and the pieces lying on plates. */
  private solids(): void {
    const S = STAGES[this.stage];
    EXTRA_SOLIDS.length = this.extra0;
    const add = (x: number, z: number, hw: number, hd: number, top: number) => EXTRA_SOLIDS.push([x - hw, z - hd, x + hw, z + hd, top]);
    for (const [i, j] of S.blk) add(gx(i), gz(j), 0.5, 0.5, 1.2);
    add(12.5, gz(S.em), 0.36, 0.3, 1.2);
    add(gx(3), 19.15, 0.8, 0.3, 2.9);
    if (S.chal !== null) add(CHALX, gz(S.chal), 0.3, 0.3, 1.05);
    const p = this.ctx.player.pos;
    for (const m of this.pieces) {
      if (m.held || m.i < 0) continue;
      const x = gx(m.i), z = gz(m.j);
      // a piece dropped onto someone (by another player) stays passable until they step off it
      if (Math.abs(p.x - x) < 0.62 && Math.abs(p.z - z) < 0.62) continue;
      add(x, z, 0.36, 0.36, 1.4);
    }
  }

  dispose(): void {
    this.offs.forEach((f) => f());
    this.hero.dispose();
    EXTRA_SOLIDS.length = this.extra0;
  }
}

let mirT: THREE.Texture | null = null;
/** A mirror without a real reflection still has to read as glass: a cool gradient with a diagonal sheen. */
function mirrorTex(): THREE.Texture {
  return (mirT ??= canvasTex(128, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#d8e4ff'); g.addColorStop(0.45, '#8a96b8'); g.addColorStop(0.55, '#eef2ff'); g.addColorStop(1, '#6a7494');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.globalAlpha = 0.5; c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(w * 0.15, h); c.lineTo(w * 0.35, h); c.lineTo(w, h * 0.3); c.lineTo(w, h * 0.12); c.fill();
  }));
}
let blkM: THREE.Material | null = null;
/** Puzzle blocks: dressed stone like the church walls, not a flat grey box. */
function blockM(): THREE.Material {
  return (blkM ??= mat(0xffffff, { roughness: 0.92, map: canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#7a7486'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(20,16,28,.6)';
    c.fillRect(0, h / 2 - 2, w, 4); c.fillRect(w / 2 - 2, 0, 4, h / 2); c.fillRect(w / 4 - 2, h / 2, 4, h / 2); c.fillRect((3 * w) / 4 - 2, h / 2, 4, h / 2);
    c.strokeStyle = 'rgba(20,16,28,.8)'; c.lineWidth = 6; c.strokeRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.08})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  }) }));
}
