/**
 * Guns: one table of stats shared by open-world shooting in the city and the arena modes, plus the
 * procedural gun meshes (hand-held and shop preview). Each gun has its own job, none is "the best":
 * - pistol: free, accurate, quick to reload: the all-rounder that never feels useless;
 * - smg: melts at close range on the move, its spray blooms the longer you hold the trigger;
 * - shotgun: one shell wins a doorway fight, harmless past ~15 m, slow to reload;
 * - rifle: scope (right mouse) and a two-hit kill at any range, but a miss costs a second;
 * - launcher: arcing rocket with splash: flushes players from cover and holds capture points,
 *   hurts you too at close range and carries only three shots.
 * Damage is per pellet; players have 100 HP. Balance targets (time to kill at the ideal range,
 * all hits): pistol 1.0 s, smg 0.75 s, shotgun 0.8 s (one shell nearly), rifle 1.25 s, launcher 1.4 s.
 */
import * as THREE from 'three';
import { mat } from '@/engine/build';
import type { WeaponId } from './economy';

export interface WDef {
  id: WeaponId;
  icon: string;
  /** damage per pellet */
  dmg: number;
  pellets: number;
  /** shots per second */
  rate: number;
  /** base cone half-angle (rad) and bloom per shot (decays) */
  spread: number;
  bloom: number;
  /** damage falls to 0 between `fall` and `range` metres */
  fall: number;
  range: number;
  mag: number;
  reload: number;
  auto: boolean;
  /** headshot multiplier */
  head: number;
  /** projectile instead of hitscan */
  proj?: { speed: number; grav: number; splash: number; radius: number };
  /** scope FOV (right mouse) */
  zoom?: number;
  /** camera kick (rad): how hard the viewmodel jumps */
  kick: number;
  /** bullet speed (m/s); bullets fly and drop with gravity × `drop` */
  speed: number;
  drop: number;
  /** recoil per shot (rad): climb and sideways drift; `recover` = how fast the aim comes back (rad/s) */
  climb: number;
  drift: number;
  recover: number;
  /** knockback on the target per pellet (m/s) */
  knock: number;
  /** after each shot: pump (shotgun) or bolt (rifle) action, seconds */
  cycle?: number;
  /** casing kind: 0 none, 1 brass, 2 shell */
  casing: 0 | 1 | 2;
  /** sound name */
  snd: 'gunP' | 'gunS' | 'gunSG' | 'gunR' | 'gunL';
}

export const WEAPONS: Record<WeaponId, WDef> = {
  pistol: { id: 'pistol', icon: '🔫', dmg: 21, pellets: 1, rate: 4.5, spread: 0.01, bloom: 0.012, fall: 30, range: 70, mag: 12, reload: 1.0, auto: false, head: 1.6, kick: 0.025, snd: 'gunP',
    speed: 230, drop: 1, climb: 0.022, drift: 0.006, recover: 0.5, knock: 1.1, casing: 1 },
  smg: { id: 'smg', icon: '💨', dmg: 12, pellets: 1, rate: 12, spread: 0.022, bloom: 0.006, fall: 14, range: 40, mag: 32, reload: 1.5, auto: true, head: 1.3, kick: 0.012, snd: 'gunS',
    speed: 200, drop: 1, climb: 0.0095, drift: 0.007, recover: 0.42, knock: 0.6, casing: 1 },
  shotgun: { id: 'shotgun', icon: '💥', dmg: 11, pellets: 9, rate: 1.25, spread: 0.075, bloom: 0, fall: 6, range: 18, mag: 6, reload: 2.1, auto: false, head: 1.2, kick: 0.07, snd: 'gunSG',
    speed: 150, drop: 1.5, climb: 0.055, drift: 0.012, recover: 0.7, knock: 0.75, cycle: 0.45, casing: 2 },
  rifle: { id: 'rifle', icon: '🎯', dmg: 52, pellets: 1, rate: 0.85, spread: 0.0015, bloom: 0.05, fall: 150, range: 200, mag: 5, reload: 2.3, auto: false, head: 2, zoom: 24, kick: 0.06, snd: 'gunR',
    speed: 400, drop: 1, climb: 0.065, drift: 0.01, recover: 0.6, knock: 3, cycle: 0.7, casing: 1 },
  launcher: { id: 'launcher', icon: '🚀', dmg: 75, pellets: 1, rate: 0.7, spread: 0.004, bloom: 0, fall: 999, range: 999, mag: 3, reload: 2.6, auto: false, head: 1, kick: 0.09, snd: 'gunL',
    speed: 30, drop: 0.7, climb: 0.05, drift: 0.01, recover: 0.8, knock: 0, casing: 0, proj: { speed: 30, grav: 7, splash: 75, radius: 4.2 } },
};
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

/** Shop bars 0..1: damage per second at the ideal range, fire rate, range, accuracy, magazine. */
export function weaponBars(w: WDef): number[] {
  const dps = w.dmg * w.pellets * w.rate;
  return [Math.min(1, (w.proj ? w.proj.splash * w.rate : dps) / 140), Math.min(1, w.rate / 12), Math.min(1, w.fall / 120), 1 - Math.min(1, (w.spread + w.bloom * 3) / 0.12), Math.min(1, w.mag / 32)];
}

/** Damage of one pellet at distance d (before headshot). */
export function dmgAt(w: WDef, d: number): number {
  if (d <= w.fall) return w.dmg;
  if (d >= w.range) return 0;
  return w.dmg * (1 - ((d - w.fall) / (w.range - w.fall)) * 0.75);
}

const gunM = mat(0x3a3a48, { roughness: 0.4, metalness: 0.6 });
const gripM = mat(0x3a2a22, { roughness: 0.8 });
const accM = (c: number) => mat(c, { roughness: 0.35, metalness: 0.3, emissive: c, emissiveIntensity: 0.6 });
const bx = (w: number, h: number, d: number, m: THREE.Material, p: THREE.Object3D, x: number, y: number, z: number, rx = 0): THREE.Mesh => {
  const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  e.position.set(x, y, z);
  e.rotation.x = rx;
  e.castShadow = true;
  p.add(e);
  return e;
};
const cy = (r: number, l: number, m: THREE.Material, p: THREE.Object3D, x: number, y: number, z: number): THREE.Mesh => {
  const e = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 12), m);
  e.rotation.x = Math.PI / 2;
  e.position.set(x, y, z);
  e.castShadow = true;
  p.add(e);
  return e;
};

/** Gun model, barrel along -Z, grip at the origin. `muzzle` is where shots start. */
export function buildGun(id: WeaponId): { root: THREE.Group; muzzle: THREE.Object3D } {
  const g = new THREE.Group();
  g.userData.gun = id;
  const muzzle = new THREE.Object3D();
  g.add(muzzle);
  switch (id) {
    case 'pistol':
      bx(0.035, 0.05, 0.19, gunM, g, 0, 0.06, -0.05);
      bx(0.03, 0.1, 0.045, gripM, g, 0, 0, 0.02, 0.25);
      bx(0.036, 0.008, 0.12, accM(0x5be3a8), g, 0, 0.087, -0.06);
      muzzle.position.set(0, 0.065, -0.15);
      break;
    case 'smg':
      bx(0.045, 0.07, 0.3, gunM, g, 0, 0.06, -0.08);
      bx(0.03, 0.1, 0.04, gripM, g, 0, 0, 0.0, 0.2);
      bx(0.025, 0.14, 0.035, gunM, g, 0, -0.03, -0.1, -0.15);
      cy(0.014, 0.12, gunM, g, 0, 0.07, -0.29);
      bx(0.047, 0.01, 0.2, accM(0xffd24a), g, 0, 0.1, -0.08);
      muzzle.position.set(0, 0.07, -0.36);
      break;
    case 'shotgun':
      cy(0.024, 0.62, gunM, g, 0, 0.08, -0.25);
      cy(0.022, 0.4, gripM, g, 0, 0.045, -0.3);
      bx(0.045, 0.09, 0.32, gripM, g, 0, 0.03, 0.17, -0.15);
      bx(0.03, 0.09, 0.04, gripM, g, 0, -0.01, 0.0, 0.3);
      bx(0.05, 0.012, 0.1, accM(0xff5a3a), g, 0, 0.11, -0.05);
      muzzle.position.set(0, 0.08, -0.57);
      break;
    case 'rifle':
      cy(0.016, 0.8, gunM, g, 0, 0.07, -0.32);
      bx(0.045, 0.08, 0.5, gunM, g, 0, 0.05, -0.05);
      bx(0.04, 0.11, 0.3, gripM, g, 0, 0.03, 0.3, -0.1);
      bx(0.03, 0.09, 0.04, gripM, g, 0, -0.02, 0.05, 0.3);
      cy(0.028, 0.26, gunM, g, 0, 0.13, -0.06);
      cy(0.03, 0.01, accM(0x3aa0ff), g, 0, 0.13, -0.19);
      muzzle.position.set(0, 0.07, -0.72);
      break;
    case 'launcher':
      cy(0.07, 0.9, mat(0x3a4a2a, { roughness: 0.7, metalness: 0.3 }), g, 0, 0.1, -0.15);
      cy(0.08, 0.06, gunM, g, 0, 0.1, -0.6);
      cy(0.08, 0.06, gunM, g, 0, 0.1, 0.3);
      bx(0.03, 0.1, 0.04, gripM, g, 0, 0.0, 0.0, 0.25);
      bx(0.03, 0.08, 0.04, gripM, g, 0, 0.01, -0.25, 0.25);
      bx(0.04, 0.05, 0.1, accM(0xff4fa3), g, 0.08, 0.15, -0.05);
      muzzle.position.set(0, 0.1, -0.62);
      break;
  }
  return { root: g, muzzle };
}
