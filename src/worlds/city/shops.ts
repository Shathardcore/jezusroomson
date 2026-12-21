/**
 * Shop fronts spread round the city, ready for the economy block: weapons, car dealer + tuning garage,
 * pet shop, clothes. Each has a neon sign and a door; E opens the shop panel (worlds/city/store.ts).
 * `shopSpots()`: door position, outward normal, the building (the car dealer's lot is in front of its door).
 */
import * as THREE from 'three';
import { box, mat } from '@/engine/build';
import type { Interactable, WorldContext } from '@/game/types';
import { t, type Key } from '@/i18n';
import { CELL, bld, groundH, reserveCells, type Bld } from './gen';
import { airfield } from './plane';

export type ShopId = 'weapons' | 'cars' | 'pets' | 'clothes';
export interface ShopSpot { id: ShopId; name: Key; icon: string; color: string; door: THREE.Vector3; n: THREE.Vector3; b: Bld }

const DEFS: { id: ShopId; name: Key; icon: string; color: string }[] = [
  { id: 'clothes', name: 'sh.clothes', icon: '👕', color: '#ff5ad0' },
  { id: 'pets', name: 'sh.pets', icon: '🐾', color: '#5affc0' },
  { id: 'weapons', name: 'sh.weapons', icon: '🔫', color: '#ff5a3a' },
  { id: 'cars', name: 'sh.cars', icon: '🚗', color: '#ffd24a' },
];

/**
 * Shops are spread round the city instead of crowding the plaza: each one takes the house nearest its own
 * spot (a ring 70–110 m out), never the airfield house or one already taken. Deterministic.
 */
const SPOTS: Record<ShopId | 'workshop', [number, number]> = {
  clothes: [-62, -48], pets: [78, 42], weapons: [72, -72], cars: [-72, 58], workshop: [102, -12],
};
let picked: Map<string, Bld> | null = null;
function pickBlds(): Map<string, Bld> {
  if (picked) return picked;
  const air = airfield().b;
  const used: Bld[] = [air];
  picked = new Map();
  for (const id of ['weapons', 'cars', 'pets', 'clothes', 'workshop'] as const) {
    const [tx, tz] = SPOTS[id];
    let best: Bld | null = null, bd = Infinity;
    for (let cx = Math.floor(tx / CELL) - 2; cx <= Math.floor(tx / CELL) + 2; cx++) for (let cz = Math.floor(tz / CELL) - 2; cz <= Math.floor(tz / CELL) + 2; cz++) {
      const b = bld(cx, cz);
      if (!b || b.h < 12 || used.some((u) => u.x0 === b.x0 && u.z0 === b.z0)) continue;
      const d = Math.hypot(b.x0 + b.w / 2 - tx, b.z0 + b.d / 2 - tz);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) { used.push(best); picked.set(id, best); }
  }
  return picked;
}
/** Cells of the special houses (their streets stay roads, see gen.ts merged lots). */
reserveCells(() => [...pickBlds().values(), airfield().b].map((b) => [Math.floor(b.x0 / CELL), Math.floor(b.z0 / CELL)]));
/** Door on the face of `b` nearest a road. */
function doorOf(b: Bld): { door: THREE.Vector3; n: THREE.Vector3 } {
  const cx = Math.floor(b.x0 / CELL) * CELL, cz = Math.floor(b.z0 / CELL) * CELL;
  const faces: [number, number, number, number, number][] = [
    [b.x0 - cx, b.x0, b.z0 + b.d / 2, -1, 0], [cx + CELL - (b.x0 + b.w), b.x0 + b.w, b.z0 + b.d / 2, 1, 0],
    [b.z0 - cz, b.x0 + b.w / 2, b.z0, 0, -1], [cz + CELL - (b.z0 + b.d), b.x0 + b.w / 2, b.z0 + b.d, 0, 1],
  ];
  faces.sort((p, q) => p[0] - q[0]);
  const f = faces[0];
  return { door: new THREE.Vector3(f[1], groundH(f[1] + f[3] * 0.8, f[2] + f[4] * 0.8), f[2]), n: new THREE.Vector3(f[3], 0, f[4]) };
}
/** Deterministic: one house per shop round the city (see SPOTS), door on the face nearest a road. */
export function shopSpots(): ShopSpot[] {
  const P = pickBlds();
  return DEFS.map((d) => { const b = P.get(d.id)!; return { ...d, b, ...doorOf(b) }; });
}
/** The workshop (level editors): its own house east of the plaza. */
export function workshopSpot(): { door: THREE.Vector3; n: THREE.Vector3; b: Bld } {
  const b = pickBlds().get('workshop')!;
  return { b, ...doorOf(b) };
}

function neon(text: string, color: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 112;
  const x = c.getContext('2d')!;
  x.fillStyle = '#100c18';
  x.fillRect(0, 0, 512, 112);
  x.strokeStyle = color; x.lineWidth = 4; x.strokeRect(8, 8, 496, 96);
  x.font = '800 58px "Bricolage Grotesque", system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = color; x.shadowBlur = 18;
  x.fillStyle = color;
  x.fillText(text, 256, 60);
  x.shadowBlur = 0; x.fillStyle = '#fff8'; x.fillText(text, 256, 60);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.22), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }));
}

export class Shops {
  readonly spots = shopSpots();
  readonly interactables: Interactable[] = [];
  constructor(ctx: WorldContext, root: THREE.Object3D, open: (id: ShopId) => void) {
    this.workshop(ctx, root);
    for (const s of this.spots) {
      const g = new THREE.Group();
      g.position.copy(s.door);
      g.rotation.y = Math.atan2(s.n.x, s.n.z);
      root.add(g);
      const sign = neon(t(s.name), s.color);
      sign.position.set(0, 4.25, 0.12);
      g.add(sign);
      const light = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color), toneMapped: false }));
      light.position.set(0, 3.55, 0.13);
      g.add(light);
      box(1.7, 2.5, 0.14, mat(0x2a2430, { roughness: 0.5, metalness: 0.4 }), { parent: g, y: 1.25, z: 0.07 });
      box(1.2, 0.3, 0.05, new THREE.MeshBasicMaterial({ color: 0xffd24a, toneMapped: false }), { parent: g, y: 1.9, z: 0.16, shadow: false });
      box(3.2, 0.12, 1.4, mat(0x3a3440, { roughness: 0.6 }), { parent: g, y: 3.0, z: 0.7 });
      this.interactables.push({
        id: 'shop.' + s.id, radius: 2.4, at: s.door.clone().addScaledVector(s.n, 0.2).setY(s.door.y + 1.3),
        label: () => `${s.icon} ${t('sh.enter', { name: t(s.name) })}`,
        use: () => { ctx.sfx('door'); open(s.id); },
      });
      if (s.id === 'weapons') {
        // roof access to the arena: a second door beside the gun shop
        const ax = 3.6;
        const sign2 = neon(t('ar.title'), '#5be3a8');
        sign2.scale.setScalar(0.5);
        sign2.position.set(ax, 2.95, 0.16);
        g.add(sign2);
        box(1.2, 2.3, 0.12, mat(0x1e2a26, { roughness: 0.5, metalness: 0.4 }), { parent: g, x: ax, y: 1.15, z: 0.06 });
        box(0.9, 0.08, 0.04, new THREE.MeshBasicMaterial({ color: 0x5be3a8, toneMapped: false }), { parent: g, x: ax, y: 2.45, z: 0.14, shadow: false });
        const tg = new THREE.Vector3(s.n.z, 0, -s.n.x);
        const at = s.door.clone().addScaledVector(tg, ax).addScaledVector(s.n, 0.2).setY(s.door.y + 1.3);
        this.interactables.push({ id: 'arena.go', radius: 2, at, label: () => `🎯 ${t('ar.cityGo')}`, use: () => { ctx.sfx('door'); ctx.goTo('arena'); } });
      }
    }
  }
  update(dt: number, time: number): void { void dt; void time; }
  /** Big garage door with a neon sign: the workshop with the level editors. */
  private workshop(ctx: WorldContext, root: THREE.Object3D): void {
    const w = workshopSpot();
    const g = new THREE.Group();
    g.position.copy(w.door);
    g.rotation.y = Math.atan2(w.n.x, w.n.z);
    root.add(g);
    const sign = neon(t('ws.title'), '#b46bff');
    sign.scale.setScalar(1.2);
    sign.position.set(0, 4.9, 0.14);
    g.add(sign);
    box(4.2, 3.4, 0.14, mat(0x2a2236, { roughness: 0.6, metalness: 0.5 }), { parent: g, y: 1.7, z: 0.07 });
    for (let k = 0; k < 7; k++) box(4.0, 0.05, 0.03, mat(0x423650, { roughness: 0.5, metalness: 0.5 }), { parent: g, y: 0.3 + k * 0.45, z: 0.16, shadow: false });
    for (const s of [-1, 1]) box(0.08, 3.6, 0.06, new THREE.MeshBasicMaterial({ color: 0xb46bff, toneMapped: false }), { parent: g, x: s * 2.2, y: 1.8, z: 0.16, shadow: false });
    box(4.6, 0.08, 0.06, new THREE.MeshBasicMaterial({ color: 0xb46bff, toneMapped: false }), { parent: g, y: 3.55, z: 0.16, shadow: false });
    this.interactables.push({
      id: 'workshop', radius: 3, at: w.door.clone().addScaledVector(w.n, 0.2).setY(w.door.y + 1.4),
      label: () => t('ws.enter'),
      use: () => { ctx.sfx('door'); ctx.goTo('workshop'); },
    });
  }
  dispose(): void { /* nothing */ }
}
