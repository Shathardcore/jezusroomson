/**
 * Golden cassettes: one per location, kept across play-throughs and NG+ cycles.
 * Each one opens a song at the room speaker (rhythm game).
 * A world places one with `tapeSpot(...)` and calls the returned `update` every frame.
 */
import * as THREE from 'three';
import { canvasTex, cyl, mat } from '@/engine/build';
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import type { WorldContext } from './types';

export const TAPE_IDS = ['room', 'nether', 'city', 'flight', 'pool', 'island', 'table', 'attic'] as const;
export type TapeId = (typeof TAPE_IDS)[number];

const got = (): Partial<Record<TapeId, 1>> => Save.get('tapes', {});
export const hasTape = (k: TapeId) => !!got()[k];
export const tapesN = () => TAPE_IDS.filter((k) => got()[k]).length;

let share: (k: TapeId) => void = () => {};
/** Game hooks this to credit cassettes to co-op partners. */
export const setTapeShare = (f: (k: TapeId) => void) => { share = f; };

export function giveTape(ctx: WorldContext, k: TapeId, fromFriend = false): boolean {
  if (hasTape(k) || !(TAPE_IDS as readonly string[]).includes(k)) return false;
  Save.set('tapes', { ...got(), [k]: 1 });
  if (!fromFriend) share(k);
  const n = tapesN();
  ctx.sfx('pickup');
  ctx.sfx('win');
  if (!fromFriend) ctx.hud.toast(t('tape.got', { n, m: TAPE_IDS.length }), true, 4200);
  if (n >= 1) ctx.flag('ach.tape1', true);
  if (n >= TAPE_IDS.length) ctx.flag('ach.tapes', true);
  return true;
}

let glowT: THREE.Texture | null = null;
const glowTexture = () => (glowT ??= canvasTex(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,230,160,1)'); g.addColorStop(0.3, 'rgba(255,200,110,.35)'); g.addColorStop(1, 'rgba(255,170,80,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
}));

export function makeTape(beam = false): THREE.Group {
  const g = new THREE.Group();
  const gold = mat(0xffc23a, { metalness: 0.65, roughness: 0.28, emissive: 0x6a4200, emissiveIntensity: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.06), gold);
  g.add(body);
  const lab = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.065), mat(0xfff3d6, { emissive: 0x332a10, roughness: 0.8 }));
  lab.position.y = 0.05;
  g.add(lab);
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.066), mat(0x2a2030, { roughness: 0.3 }));
  win.position.y = -0.03;
  g.add(win);
  for (const s of [-1, 1]) cyl(0.035, 0.035, 0.07, mat(0x1a1420), { parent: g, x: s * 0.075, y: -0.03, rx: Math.PI / 2, shadow: false }, 12);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffc860, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
  halo.scale.setScalar(0.9);
  g.add(halo);
  if (beam) {
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 60, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    bm.position.y = 30;
    g.add(bm);
  }
  return g;
}

/**
 * Place a cassette that is picked up by walking (or flying) into it.
 * `pickR` is the pickup radius in world units (scaled tapes need a bigger one).
 */
export function tapeSpot(ctx: WorldContext, k: TapeId, parent: THREE.Object3D, at: THREE.Vector3, opts: { scale?: number; beam?: boolean; pickR?: number; from?: () => THREE.Vector3 } = {}) {
  const g = makeTape(opts.beam);
  const sc = opts.scale ?? 1;
  g.scale.setScalar(sc);
  g.position.copy(at);
  g.visible = !hasTape(k);
  parent.add(g);
  const R = opts.pickR ?? 0.75 * sc;
  const tmp = new THREE.Vector3();
  return {
    group: g,
    update(time: number) {
      if (!g.visible) return;
      if (hasTape(k)) { g.visible = false; return; } // a co-op partner picked it up
      g.rotation.y = time * 1.6;
      g.position.y = at.y + Math.sin(time * 2.2) * 0.06 * sc;
      const p = opts.from ? opts.from() : tmp.set(ctx.player.pos.x, ctx.player.pos.y + 0.9, ctx.player.pos.z);
      if (p.distanceTo(g.position) < R + 0.5) {
        g.visible = false;
        giveTape(ctx, k);
      }
    },
  };
}
