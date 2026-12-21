/**
 * Laser lab at the back of the workshop: plays a laser level on a floor grid like the church puzzle.
 * Carry the movable mirrors and prisms (E), turn them (R); the beam must light every target of its
 * colour and pass through every crystal. New pieces: colour filters (beam turns blue / red, targets
 * want their colour) and portal pairs (beam enters one, leaves the twin going the same way).
 * The board is shared state, friends solve together.
 */
import * as THREE from 'three';
import { box, cyl, mat } from '@/engine/build';
import type { Interactable, WorldContext } from '@/game/types';
import { t } from '@/i18n';
import { LAB } from './layout';
import { Levels, movable, scramble, traceLaser, type LCell, type Level } from './levels';

const BEAMY = 0.92;
const BEAM_C = [0xff2a3a, 0x3a8aff];
const PORTAL_C = [0xff4ad0, 0x5affc0];
interface Shared { id: string; lv: Level<'laser'>; cells: LCell[] }

export class LaserLab {
  private lv: Level<'laser'> | null = null;
  private cells: LCell[] = [];
  private held: LCell | null = null;
  private heldMesh: THREE.Object3D | null = null;
  private board = new THREE.Group();
  private meshes = new Map<LCell, THREE.Group>();
  private beams: THREE.Mesh[] = [];
  private beamM = BEAM_C.map((c) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
  private glowM = BEAM_C.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  private glows: THREE.Mesh[] = [];
  private lit = new Set<string>();
  private t0 = 0;
  private now = 0;
  private solved = false;
  private shown = false;
  private focus = new THREE.Vector3();
  private offs: (() => void)[] = [];
  readonly interactables: Interactable[];

  constructor(private ctx: WorldContext, root: THREE.Object3D) {
    root.add(this.board);
    const g = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 40; i++) {
      const b = new THREE.Mesh(g, this.beamM[0]), gl = new THREE.Mesh(g, this.glowM[0]);
      b.visible = gl.visible = false;
      root.add(b, gl);
      this.beams.push(b); this.glows.push(gl);
    }
    this.interactables = [
      {
        id: 'lab.piece', noAim: true, radius: 1.7, at: this.focus,
        label: () => (this.held ? t('lab.drop') : t('lab.pick')),
        enabled: () => !!this.lv && (!!this.held || !!this.near()),
        use: () => (this.held ? this.drop() : this.pick(this.near()!)),
      },
      {
        id: 'lab.reset', radius: 1.8, at: new THREE.Vector3(LAB.x + 6.4, 1, LAB.z + 3.4),
        label: () => t('lab.reset'),
        enabled: () => !!this.lv,
        use: () => { if (this.lv) this.load(this.lv); },
      },
    ];
    const kd = (e: KeyboardEvent) => {
      if (e.code !== 'KeyR' || e.repeat || ctx.input.blocked || !this.lv) return;
      const c = this.held ?? this.near();
      if (!c) return;
      c.d = 1 - c.d;
      ctx.sfx('click');
      if (!this.held) { this.rebuild(); this.share(); }
      else this.styleHeld();
    };
    addEventListener('keydown', kd);
    this.offs.push(() => removeEventListener('keydown', kd));
    this.offs.push(ctx.shared.watch('lab', (v) => this.apply(v as Shared | null)));
    const cur = ctx.shared.get<Shared | null>('lab', null);
    if (cur) this.apply(cur);
  }

  get level(): Level<'laser'> | null { return this.lv; }

  /** Start a puzzle (movable pieces scrambled to the rim) and share it. */
  load(lv: Level<'laser'>): void {
    this.lv = lv;
    this.cells = scramble(lv.data);
    this.held = null;
    if (this.heldMesh) { this.heldMesh.parent?.remove(this.heldMesh); this.heldMesh = null; }
    this.t0 = this.now;
    this.solved = false;
    this.rebuild();
    this.share();
    this.ctx.hud.toast(t('lab.loaded', { name: lv.name }), false, 5000);
  }
  private share(): void {
    if (!this.lv) return;
    this.ctx.shared.set('lab', { id: this.lv.id, lv: this.lv, cells: this.cells } satisfies Shared);
  }
  private apply(v: Shared | null): void {
    if (!v) return;
    if (this.lv?.id !== v.id) { this.lv = v.lv; this.t0 = this.now; this.solved = false; this.held = null; }
    this.cells = v.cells.map((c) => ({ ...c }));
    this.rebuild();
  }

  private pos(i: number, j: number, out = new THREE.Vector3()): THREE.Vector3 {
    const L = this.lv!.data;
    return out.set(LAB.x + (i - (L.w - 1) / 2) * LAB.cell, 0, LAB.z + (j - (L.h - 1) / 2) * LAB.cell);
  }
  private near(): LCell | null {
    if (!this.lv) return null;
    const p = this.ctx.player.pos;
    let best: LCell | null = null, bd = 1.5;
    const v = new THREE.Vector3();
    for (const c of this.cells) {
      if (!movable(c.t)) continue;
      const d = this.pos(c.i, c.j, v).setY(p.y).distanceTo(p);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  private pick(c: LCell): void {
    this.cells = this.cells.filter((q) => q !== c);
    this.held = c;
    this.heldMesh = this.pieceMesh(c);
    this.board.parent!.add(this.heldMesh);
    this.ctx.sfx('pickup');
    this.rebuild();
    this.share();
  }
  private styleHeld(): void {
    if (!this.held || !this.heldMesh) return;
    this.heldMesh.parent?.remove(this.heldMesh);
    this.heldMesh = this.pieceMesh(this.held);
    this.board.parent!.add(this.heldMesh);
  }
  private drop(): void {
    const c = this.held!, L = this.lv!.data, p = this.ctx.player;
    const f = p.forward(new THREE.Vector3());
    const x = p.pos.x + f.x * 1.1, z = p.pos.z + f.z * 1.1;
    const i = Math.round((x - LAB.x) / LAB.cell + (L.w - 1) / 2), j = Math.round((z - LAB.z) / LAB.cell + (L.h - 1) / 2);
    if (i < 0 || j < 0 || i >= L.w || j >= L.h || this.cells.some((q) => q.i === i && q.j === j)) { this.ctx.hud.toast(t('lab.noSpot')); this.ctx.sfx('bad'); return; }
    this.cells.push({ ...c, i, j });
    this.held = null;
    this.heldMesh?.parent?.remove(this.heldMesh);
    this.heldMesh = null;
    this.ctx.sfx('click');
    this.rebuild();
    this.share();
  }

  private pieceMesh(c: LCell): THREE.Group {
    const g = new THREE.Group();
    const gold = mat(0xc9a24a, { metalness: 0.85, roughness: 0.3 });
    const ped = mat(0x2a2630, { roughness: 0.7 });
    const mirror = mat(0xe8eeff, { metalness: 1, roughness: 0.04 });
    const ring = (col: number) => { const r = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, toneMapped: false })); r.position.y = 0.13; g.add(r); };
    const lit = this.lit.has(c.i + ',' + c.j);
    switch (c.t) {
      case 'emit': {
        const h = new THREE.Group();
        h.rotation.y = -c.d * Math.PI / 2;
        g.add(h);
        box(0.6, 0.5, 0.5, gold, { parent: h, y: BEAMY });
        cyl(0.16, 0.26, 0.7, ped, { parent: h, y: 0.35 }, 8);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3040, toneMapped: false }));
        lens.position.set(0.32, BEAMY, 0);
        h.add(lens);
        break;
      }
      case 'mirror': case 'bolt': case 'split': {
        cyl(0.18, 0.28, 0.7, ped, { parent: g, y: 0.35 }, 8);
        const m = c.t === 'split'
          ? box(1.0, 0.5, 0.12, new THREE.MeshPhysicalMaterial({ color: 0x9ae8ff, roughness: 0.02, transmission: 0.6, transparent: true, opacity: 0.55, emissive: 0x2a8aff, emissiveIntensity: 0.4 }), { parent: g, y: BEAMY })
          : box(1.0, 0.55, 0.06, mirror, { parent: g, y: BEAMY });
        m.rotation.y = c.d === 0 ? Math.PI / 4 : -Math.PI / 4;
        box(1.04, 0.06, 0.1, gold, { parent: m, y: -0.3, shadow: false });
        if (c.t === 'bolt') for (const s of [-1, 1]) cyl(0.06, 0.06, 0.12, gold, { parent: g, x: s * 0.2, y: 0.06, z: 0.2 }, 6);
        else ring(c.t === 'split' ? 0x9ae8ff : 0x66e0ff);
        break;
      }
      case 'block': box(0.9, 1.5, 0.9, mat(0x3a3040, { roughness: 0.9 }), { parent: g, y: 0.75 }); break;
      case 'gem': {
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshStandardMaterial({ color: 0x8a6aff, flatShading: true, emissive: lit ? 0xff60ff : 0x4a2aff, emissiveIntensity: lit ? 2.6 : 0.3, transparent: true, opacity: 0.88 }));
        m.position.y = BEAMY;
        m.name = 'spin';
        g.add(m);
        break;
      }
      case 'target': {
        const col = BEAM_C[c.c];
        cyl(0.22, 0.3, 0.6, ped, { parent: g, y: 0.3 }, 10);
        cyl(0.05, 0.08, 0.2, gold, { parent: g, y: 0.7 }, 8);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.08, 0.3, 14), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: lit ? 3 : 0.25, roughness: 0.3 }));
        cup.position.y = BEAMY;
        g.add(cup);
        break;
      }
      case 'filter': {
        const col = BEAM_C[c.c];
        const fr = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 6, 4), gold);
        fr.rotation.z = Math.PI / 4;
        fr.position.y = BEAMY;
        g.add(fr);
        for (const ry of [0, Math.PI / 2]) {
          const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
          pane.position.y = BEAMY;
          pane.rotation.y = ry;
          g.add(pane);
        }
        cyl(0.05, 0.12, BEAMY - 0.3, ped, { parent: g, y: (BEAMY - 0.3) / 2 }, 6);
        break;
      }
      case 'portal': {
        const col = PORTAL_C[c.c % 2];
        const tor = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 28), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
        tor.position.y = BEAMY;
        tor.rotation.x = Math.PI / 2;
        g.add(tor);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(0.4, 28), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = BEAMY;
        disc.name = 'spin';
        g.add(disc);
        box(0.9, 0.06, 0.9, mat(0x1a1424, { roughness: 0.4, metalness: 0.5 }), { parent: g, y: 0.15 });
        break;
      }
    }
    return g;
  }

  private rebuild(): void {
    this.board.clear();
    this.meshes.clear();
    if (!this.lv) return;
    const L = this.lv.data;
    const tr = traceLaser(L, this.cells);
    this.lit = tr.lit;
    const plate = mat(0x16121c, { roughness: 0.4, metalness: 0.5 });
    const rune = new THREE.MeshBasicMaterial({ color: 0x6a3aff, transparent: true, opacity: 0.35, toneMapped: false });
    const v = new THREE.Vector3();
    for (let i = 0; i < L.w; i++) for (let j = 0; j < L.h; j++) {
      this.pos(i, j, v);
      box(1.15, 0.06, 1.15, plate, { parent: this.board, x: v.x, y: 0.07, z: v.z });
      const r = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.46, 20).rotateX(-Math.PI / 2), rune);
      r.position.set(v.x, 0.105, v.z);
      this.board.add(r);
    }
    for (const c of this.cells) {
      const g = this.pieceMesh(c);
      this.pos(c.i, c.j, g.position);
      this.board.add(g);
      this.meshes.set(c, g);
    }
    // beams
    this.beams.forEach((b, k) => { b.visible = this.glows[k].visible = false; });
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    tr.segs.slice(0, this.beams.length).forEach((s, k) => {
      this.pos(s.i0, s.j0, a);
      this.pos(s.i1, s.j1, b);
      if (s.out) { const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z); b.x -= dx * LAB.cell * 0.5; b.z -= dz * LAB.cell * 0.5; }
      const len = a.distanceTo(b);
      if (len < 0.01) return;
      const m = this.beams[k], gl = this.glows[k];
      m.material = this.beamM[s.c]; gl.material = this.glowM[s.c];
      m.position.copy(a).add(b).multiplyScalar(0.5).setY(BEAMY);
      gl.position.copy(m.position);
      const horiz = Math.abs(a.x - b.x) > Math.abs(a.z - b.z);
      m.scale.set(horiz ? len : 0.05, 0.05, horiz ? 0.05 : len);
      gl.scale.set(horiz ? len : 0.2, 0.2, horiz ? 0.2 : len);
      m.visible = gl.visible = true;
    });
    if (tr.solved && !this.solved) {
      this.solved = true;
      const tm = this.now - this.t0;
      const best = Levels.setBest(this.lv.id, tm);
      this.ctx.sfx('win');
      this.ctx.hud.toast(`🏆 ${t('lab.solved', { t: tm.toFixed(1) })}${best ? ' · ' + t('g.newBest') : ''}`, true, 6000);
    }
  }

  update(dt: number, time: number): void {
    this.now += dt;
    const p = this.ctx.player;
    if (this.held && this.heldMesh) {
      const f = p.forward(new THREE.Vector3());
      this.heldMesh.position.set(p.pos.x + f.x * 0.9, p.pos.y + 0.25 + Math.sin(time * 4) * 0.03, p.pos.z + f.z * 0.9);
      this.heldMesh.rotation.y = 0;
    }
    const n = this.held ? null : this.near();
    if (n && this.lv) this.pos(n.i, n.j, this.focus).setY(1); else this.focus.set(p.pos.x, 1, p.pos.z);
    for (const g of this.meshes.values()) { const s = g.getObjectByName('spin'); if (s) s.rotation.y += dt * 1.5; }
    const show = !!this.lv && !this.solved && Math.hypot(p.pos.x - LAB.x, p.pos.z - LAB.z) < 7;
    if (show) this.ctx.hud.status(t('lab.status', { name: this.lv!.name, t: (this.now - this.t0).toFixed(0) }));
    else if (this.shown) this.ctx.hud.status('');
    this.shown = show;
  }
  dispose(): void { this.offs.forEach((f) => f()); this.ctx.hud.status(''); }
}
