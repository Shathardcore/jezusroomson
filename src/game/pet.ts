/**
 * Pets from the city pet shop: procedural cartoon animals that follow their owner in every world,
 * hop in the car's pet seat when the owner drives (World.petSeat) and wait (hidden) while the owner flies.
 * Everyone simulates everyone's pet locally from the owner's interpolated avatar, so pets cost no traffic:
 * only the pet string travels (PeerInfo.pet + 'pet' message): "kind|colour index|nickname", see petToStr.
 */
import * as THREE from 'three';
import { mat } from '@/engine/build';
import { textSprite } from './Avatar';
import type { PetId } from './economy';
import type { World } from './types';

export const PETS: PetId[] = ['cat', 'dog', 'bunny', 'fox', 'duck'];
export const PET_ICON: Record<PetId, string> = { cat: '🐈', dog: '🐕', bunny: '🐇', fox: '🦊', duck: '🦆' };
/** Stats for the shop card (cosmetic flavour): speed, cuteness, noise. */
export const PET_STATS: Record<PetId, [number, number, number]> = { cat: [0.7, 0.9, 0.4], dog: [0.85, 0.85, 0.8], bunny: [0.95, 1, 0.1], fox: [0.9, 0.8, 0.5], duck: [0.5, 0.95, 0.9] };

/** Fur colours. 0 = the animal's own colour; the rest are shared by all kinds. Only the index is saved and sent, so append, never reorder. */
export const PET_COLORS = [0, 0xf6f1ea, 0x8d8a96, 0x45404f, 0x7a4a2c, 0xe9c48a, 0xf08a3c, 0xe5484d, 0xff7fb6, 0x9a6bff, 0x4f8dff, 0x4fd0c0, 0x7ed957, 0xffd84a] as const;
const NATURAL: Record<PetId, number> = { cat: 0xf0a050, dog: 0xb07840, bunny: 0xf4f0f0, fox: 0xe2662a, duck: 0xffd84a };
export const petColor = (kind: PetId, c: number): number => (c > 0 && PET_COLORS[c]) || NATURAL[kind];
export const PET_NAME_MAX = 14;

/** What the owner chose for one pet: colour index in PET_COLORS and nickname ('' = none). */
export interface PetStyle { c: number; n: string }
/** Trailing space is kept so it can run on every keystroke; petToStr trims. */
export const cleanPetName = (s: string): string => [...s.replace(/[|\p{C}]/gu, '').replace(/\s+/g, ' ').trimStart()].slice(0, PET_NAME_MAX).join('');
export const petToStr = (kind: string, s: PetStyle): string => (kind ? `${kind}|${s.c}|${cleanPetName(s.n).trim()}` : '');
/** Parse a pet string from the net (untrusted); null = no pet. */
export function petFromStr(str: string): { kind: PetId; c: number; n: string } | null {
  const [kind, c, n] = str.split('|');
  if (!PETS.includes(kind as PetId)) return null;
  const i = Number(c);
  return { kind: kind as PetId, c: Number.isInteger(i) && i > 0 && i < PET_COLORS.length ? i : 0, n: cleanPetName(n ?? '').trim() };
}

export interface PetMesh {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Object3D;
  legs: THREE.Object3D[];
  tail: THREE.Object3D | null;
  ears: THREE.Object3D[];
  kind: PetId;
  /** body height of the hips (for the hop) */
  h: number;
}

const M = (c: number, r = 0.75) => mat(c, { roughness: r });
const eyeM = mat(0x15121c, { roughness: 0.2, metalness: 0.1 });
const shineM = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });
const sph = (r: number, m: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh => {
  const e = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m);
  e.position.set(x, y, z);
  e.scale.set(sx, sy, sz);
  e.castShadow = true;
  p.add(e);
  return e;
};
const cone = (r: number, hgt: number, m: THREE.Material, p: THREE.Object3D, x: number, y: number, z: number, rx = 0, rz = 0): THREE.Mesh => {
  const e = new THREE.Mesh(new THREE.ConeGeometry(r, hgt, 8), m);
  e.position.set(x, y, z);
  e.rotation.set(rx, 0, rz);
  e.castShadow = true;
  p.add(e);
  return e;
};
/** A leg pivoting at the top. */
const leg = (r: number, len: number, m: THREE.Material, p: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  p.add(g);
  const e = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), m);
  e.position.y = -len / 2;
  e.castShadow = true;
  g.add(e);
  return g;
};
const eyes = (head: THREE.Object3D, r: number, y: number, z: number, sep: number) => {
  for (const s of [-1, 1]) {
    sph(r, eyeM, head, s * sep, y, z);
    sph(r * 0.35, shineM, head, s * sep + r * 0.3, y + r * 0.35, z + r * 0.75);
  }
};

export function buildPet(kind: PetId, c = 0): PetMesh {
  const base = petColor(kind, c);
  /** Darker shade of a custom fur colour for stripes and ears. */
  const shade = (own: number, k: number) => (c > 0 ? new THREE.Color(base).multiplyScalar(k).getHex() : own);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legs: THREE.Object3D[] = [], ears: THREE.Object3D[] = [];
  let tail: THREE.Object3D | null = null;
  const head = new THREE.Group();
  let h = 0.3;
  switch (kind) {
    case 'cat':
    case 'fox': {
      const fur = M(base), light = M(0xfff4e8), dark = M(kind === 'cat' ? shade(0xc06a28, 0.5) : 0x2a1a16);
      h = 0.26;
      sph(0.15, fur, body, 0, h, 0.02, 1, 0.9, 1.5);
      sph(0.1, light, body, 0, h - 0.05, -0.1, 1, 0.8, 1);
      if (kind === 'cat') for (const z of [-0.08, 0.04, 0.15]) sph(0.152, dark, body, 0, h + 0.02, z, 0.6, 0.2, 0.18);
      head.position.set(0, h + 0.13, -0.2);
      body.add(head);
      sph(0.15, fur, head, 0, 0, 0, 1.05, 0.95, 0.95);
      if (kind === 'fox') { cone(0.07, 0.16, light, head, 0, -0.04, -0.15, -Math.PI / 2); sph(0.025, eyeM, head, 0, -0.04, -0.24); }
      else sph(0.06, light, head, 0, -0.05, -0.12, 1.2, 0.8, 0.8);
      eyes(head, 0.032, 0.03, -0.13, 0.065);
      for (const s of [-1, 1]) ears.push(cone(0.055, kind === 'fox' ? 0.14 : 0.1, fur, head, s * 0.085, 0.14, 0, 0, -s * 0.25));
      for (const [x, z] of [[-0.07, -0.13], [0.07, -0.13], [-0.07, 0.15], [0.07, 0.15]]) legs.push(leg(0.035, 0.12, fur, body, x, h - 0.05, z));
      for (const l of legs) sph(0.04, light, l.children[0], 0, -0.08, -0.01);
      const tg = new THREE.Group();
      tg.position.set(0, h + 0.03, 0.22);
      body.add(tg);
      const tl = new THREE.Mesh(new THREE.CapsuleGeometry(kind === 'fox' ? 0.06 : 0.03, 0.22, 4, 8), fur);
      tl.position.set(0, 0.1, 0.05); tl.rotation.x = 0.5; tl.castShadow = true;
      tg.add(tl);
      if (kind === 'fox') sph(0.06, light, tg, 0, 0.21, 0.11);
      tail = tg;
      break;
    }
    case 'dog': {
      const fur = M(base), light = M(0xf2e2c8), dark = M(shade(0x5a3a22, 0.35));
      h = 0.3;
      sph(0.17, fur, body, 0, h, 0.02, 1, 0.9, 1.45);
      sph(0.11, light, body, 0, h - 0.06, -0.1, 1, 0.8, 1);
      head.position.set(0, h + 0.17, -0.22);
      body.add(head);
      sph(0.16, fur, head, 0, 0, 0);
      sph(0.085, light, head, 0, -0.05, -0.13, 1, 0.8, 1.1);
      sph(0.035, eyeM, head, 0, -0.01, -0.23);
      eyes(head, 0.033, 0.04, -0.13, 0.07);
      for (const s of [-1, 1]) { const e = sph(0.07, dark, head, s * 0.15, -0.01, 0.02, 0.5, 1.3, 0.8); e.rotation.z = s * 0.3; ears.push(e); }
      for (const [x, z] of [[-0.08, -0.14], [0.08, -0.14], [-0.08, 0.15], [0.08, 0.15]]) legs.push(leg(0.04, 0.14, fur, body, x, h - 0.06, z));
      const tg = new THREE.Group();
      tg.position.set(0, h + 0.06, 0.23);
      body.add(tg);
      const tl = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.14, 4, 8), fur);
      tl.position.set(0, 0.07, 0.03); tl.rotation.x = 0.6; tl.castShadow = true;
      tg.add(tl);
      tail = tg;
      break;
    }
    case 'bunny': {
      const fur = M(base), pink = M(0xffb0c8);
      h = 0.2;
      sph(0.15, fur, body, 0, h, 0.04, 1, 0.95, 1.15);
      head.position.set(0, h + 0.14, -0.13);
      body.add(head);
      sph(0.12, fur, head, 0, 0, 0);
      sph(0.022, pink, head, 0, -0.02, -0.12);
      eyes(head, 0.03, 0.03, -0.09, 0.06);
      for (const s of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(s * 0.05, 0.08, 0.02);
        head.add(g);
        sph(0.04, fur, g, 0, 0.13, 0, 0.8, 3.4, 0.5);
        sph(0.025, pink, g, 0, 0.13, -0.017, 0.6, 3, 0.3);
        g.rotation.z = -s * 0.18;
        ears.push(g);
      }
      for (const [x, z, l] of [[-0.06, -0.06, 0.06], [0.06, -0.06, 0.06], [-0.08, 0.1, 0.05], [0.08, 0.1, 0.05]] as const) legs.push(leg(0.04, l, fur, body, x, h - 0.08, z));
      tail = sph(0.055, fur, body, 0, h + 0.03, 0.2);
      break;
    }
    case 'duck': {
      const y = M(base, 0.6), o = M(0xff9a2a, 0.5);
      h = 0.2;
      sph(0.15, y, body, 0, h, 0.02, 1, 0.85, 1.3);
      head.position.set(0, h + 0.17, -0.12);
      body.add(head);
      sph(0.11, y, head, 0, 0, 0);
      const bill = sph(0.06, o, head, 0, -0.03, -0.11, 1.2, 0.45, 1.3);
      bill.rotation.x = 0.1;
      eyes(head, 0.025, 0.03, -0.08, 0.055);
      for (const s of [-1, 1]) { const w = sph(0.08, y, body, s * 0.13, h + 0.02, 0.04, 0.35, 0.7, 1.2); ears.push(w); }
      for (const x of [-0.06, 0.06]) { const l = leg(0.02, 0.08, o, body, x, h - 0.1, 0.02); sph(0.04, o, l.children[0], 0, -0.06, -0.03, 1, 0.3, 1.4); legs.push(l); }
      tail = cone(0.05, 0.1, y, body, 0, h + 0.06, 0.2, 1.2);
      break;
    }
  }
  root.traverse((q) => { if ((q as THREE.Mesh).isMesh) (q as THREE.Mesh).castShadow = true; });
  return { root, body, head, legs, tail, ears, kind, h };
}

/** Animate a pet mesh: `sp` = speed m/s, `t` = time, `hop` 0..1 happy hop. */
export function animatePet(p: PetMesh, sp: number, t: number, ph: number, hop: number, sit: number): void {
  const walk = Math.min(1, sp / 2.5);
  const sw = Math.sin(ph);
  if (p.kind === 'bunny') {
    // bunnies hop instead of walking
    const k = Math.max(0, Math.sin(ph * 0.5)) * walk;
    p.body.position.y = k * 0.12 + hop * 0.2;
    p.legs.forEach((l, i) => (l.rotation.x = (i < 2 ? -0.6 : 0.8) * k));
  } else if (p.kind === 'duck') {
    p.body.rotation.z = sw * 0.18 * walk;
    p.body.position.y = hop * 0.18;
    p.legs.forEach((l, i) => (l.rotation.x = (i ? -sw : sw) * 0.7 * walk));
    p.ears.forEach((w, i) => (w.rotation.z = (i ? -1 : 1) * (hop * 0.9 + Math.abs(Math.sin(t * 2)) * 0.05)));
  } else {
    p.body.position.y = Math.abs(Math.cos(ph)) * 0.025 * walk + hop * 0.2 - sit * 0.06;
    const [a, b, c, d] = p.legs;
    a.rotation.x = sw * 0.8 * walk; d.rotation.x = sw * 0.8 * walk;
    b.rotation.x = -sw * 0.8 * walk; c.rotation.x = -sw * 0.8 * walk - sit * 1.2;
    d.rotation.x -= sit * 1.2;
    p.body.rotation.x = -sit * 0.35;
  }
  if (p.tail) {
    p.tail.rotation.y = Math.sin(t * (p.kind === 'dog' ? 14 : 3)) * (p.kind === 'dog' ? 0.6 : 0.35) * (1 - walk * 0.4);
    if (p.kind === 'cat' || p.kind === 'fox') p.tail.rotation.x = -0.2 + Math.sin(t * 1.3) * 0.15;
  }
  p.head.rotation.y = Math.sin(t * 0.7) * 0.35 * (1 - walk);
  p.head.rotation.x = -sit * 0.2;
}

interface Live { mesh: PetMesh; c: number; name: string; tag: THREE.Sprite | null; pos: THREE.Vector3; yaw: number; ph: number; hop: number; sit: number; idle: number; hidden: boolean; world: string }

/** Owner snapshot each frame (`pet` = petToStr string). */
export interface PetOwner { id: string; pet: string; root: THREE.Object3D; mount: string; world: string }

/** All pets in the current world (mine + other players'). */
export class Pets {
  private live = new Map<string, Live>();
  private time = 0;
  constructor(private scene: THREE.Scene) {}

  /** A happy hop (emote reaction). */
  cheer(id: string): void { const l = this.live.get(id); if (l) l.hop = 1; }

  update(dt: number, owners: PetOwner[], world: World | null): void {
    this.time += dt;
    const seen = new Set<string>();
    for (const o of owners) {
      const want = petFromStr(o.pet);
      if (!want || !world || o.world !== world.id) continue;
      seen.add(o.id);
      let l = this.live.get(o.id);
      if (l && l.mesh.kind !== want.kind) { this.drop(o.id); l = undefined; }
      if (l && l.c !== want.c) {
        // new coat: swap the mesh, keep the pet where it is
        this.dropMesh(l);
        l.mesh = buildPet(want.kind, want.c);
        l.c = want.c;
        l.name = '';
        this.scene.add(l.mesh.root);
      }
      if (!l) {
        const mesh = buildPet(want.kind, want.c);
        this.scene.add(mesh.root);
        l = { mesh, c: want.c, name: '', tag: null, pos: o.root.position.clone().add(new THREE.Vector3(0.8, 0, 0.8)), yaw: o.root.rotation.y, ph: 0, hop: 0, sit: 0, idle: 0, hidden: false, world: world.id };
        this.live.set(o.id, l);
      }
      if (l.world !== world.id) { l.world = world.id; l.pos.copy(o.root.position); }
      if (l.name !== want.n) this.setTag(l, want.n);
      this.step(l, o, world, dt);
      if (l.tag) l.tag.visible = !o.mount; // in the car the tag would stick through the roof
    }
    for (const id of [...this.live.keys()]) if (!seen.has(id)) this.drop(id);
  }

  private step(l: Live, o: PetOwner, world: World, dt: number): void {
    const r = l.mesh.root;
    l.hop = Math.max(0, l.hop - dt * 2.2);
    const hopY = Math.sin(l.hop * Math.PI);
    if (o.mount) {
      const seat = world.petSeat?.(o.id, new THREE.Vector3());
      if (seat) {
        r.visible = true;
        l.pos.copy(seat.pos);
        r.position.copy(seat.pos).add(new THREE.Vector3(0, -0.12, 0));
        r.rotation.set(0, seat.yaw, 0);
        l.sit += (1 - l.sit) * Math.min(1, dt * 6);
        animatePet(l.mesh, 0, this.time, l.ph, hopY, l.sit);
        l.hidden = true; // land next to the owner after the ride
        return;
      }
      r.visible = false;
      l.hidden = true;
      return;
    }
    const op = o.root.position;
    if (l.hidden || l.pos.distanceTo(op) > 14) {
      l.hidden = false;
      const s = Math.sin(o.root.rotation.y), c = Math.cos(o.root.rotation.y);
      l.pos.set(op.x + c * 0.9 + s * 0.6, op.y, op.z - s * 0.9 + c * 0.6);
      if (world.collision.blocked(l.pos.x, l.pos.z, op.y)) l.pos.copy(op);
    }
    r.visible = true;
    // target: a little behind and to the side of the owner
    const s = Math.sin(o.root.rotation.y), c = Math.cos(o.root.rotation.y);
    const tx = op.x + c * 0.75 + s * 0.85, tz = op.z - s * 0.75 + c * 0.85;
    const dx = tx - l.pos.x, dz = tz - l.pos.z, d = Math.hypot(dx, dz);
    let sp = 0;
    if (d > 0.35) {
      sp = Math.min(d > 3 ? 7.5 : 4.2, d * 3);
      const nx = l.pos.x + (dx / d) * sp * dt, nz = l.pos.z + (dz / d) * sp * dt;
      const [sx, sz] = world.collision.slide(l.pos.x, l.pos.z, nx, nz, l.pos.y);
      sp = Math.hypot(sx - l.pos.x, sz - l.pos.z) / Math.max(dt, 1e-4);
      l.pos.x = sx; l.pos.z = sz;
      const want = Math.atan2(-dx, -dz);
      let dy = want - l.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      l.yaw += dy * Math.min(1, dt * 10);
      l.idle = 0;
    } else {
      l.idle += dt;
      let dy = o.root.rotation.y - l.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      l.yaw += dy * Math.min(1, dt * 2);
    }
    const g = world.collision.ground(l.pos.x, l.pos.z, Math.max(l.pos.y, op.y) + 0.5);
    l.pos.y += (Math.max(g, Math.min(op.y, g + 0.1)) - l.pos.y) * Math.min(1, dt * 12);
    if (op.y > l.pos.y + 1.5 && d < 2) l.pos.y = op.y; // owner jumped up a ledge: follow
    l.ph += dt * (sp > 0.1 ? 4 + sp * 3.2 : 0);
    l.sit += ((l.idle > 2.5 ? 1 : 0) - l.sit) * Math.min(1, dt * 4);
    r.position.copy(l.pos);
    r.rotation.set(0, l.yaw, 0);
    animatePet(l.mesh, sp, this.time, l.ph, hopY, l.sit);
  }

  private setTag(l: Live, name: string): void {
    if (l.tag) { l.mesh.root.remove(l.tag); l.tag.material.map?.dispose(); l.tag.material.dispose(); }
    l.name = name;
    l.tag = name ? textSprite(name, '#ffe9b8', 'rgba(15,12,25,.6)', 0.6) : null;
    if (l.tag) { l.tag.position.y = l.mesh.kind === 'bunny' ? 0.8 : l.mesh.h + 0.5; l.mesh.root.add(l.tag); }
  }

  private dropMesh(l: Live): void {
    this.setTag(l, '');
    this.scene.remove(l.mesh.root);
    l.mesh.root.traverse((q) => (q as THREE.Mesh).geometry?.dispose());
  }

  private drop(id: string): void {
    const l = this.live.get(id);
    if (!l) return;
    this.dropMesh(l);
    this.live.delete(id);
  }
  clear(): void { for (const id of [...this.live.keys()]) this.drop(id); }
}
