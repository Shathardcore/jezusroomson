/**
 * Driving extras for my car: tyre marks on the road while drifting, tyre smoke, visible nitro flames
 * from the exhausts, a small HUD gauge (car health + nitro), and repair stations: gantries with a
 * wrench over the road, driving through one fixes the car (like a gas station, free).
 */
import * as THREE from 'three';
import { box, canvasTex, mat } from '@/engine/build';
import { t } from '@/i18n';
import type { WorldContext } from '@/game/types';
import type { CityFx } from './fx';
import { CELL, closedH, groundH } from './gen';
import type { Vehicle } from './vehicles';

const MARKS = 700;

/** Repair stations: on a horizontal road segment of a hashed cell (deterministic, same for everyone). */
export function repairAt(cx: number, cz: number): boolean {
  if (Math.abs(cx) <= 1 && Math.abs(cz) <= 1) return false; // keep the plaza and the race start clear
  let h = ((cx * 92837111) ^ (cz * 689287499)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return h % 100 < 9 && !closedH(cx, cz);
}
/** Station centre on the road (x along the road, z = road line). */
const stationPos = (cx: number, cz: number) => [cx * CELL + 12, cz * CELL] as const;

function wrenchTex(): THREE.CanvasTexture {
  return canvasTex(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#12161c';
    c.beginPath(); c.arc(w / 2, h / 2, 120, 0, Math.PI * 2); c.fill();
    c.lineWidth = 10; c.strokeStyle = '#5be3a8'; c.stroke();
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(-Math.PI / 4);
    c.fillStyle = '#eaf6ff';
    c.fillRect(-14, -60, 28, 120);
    // open jaw at the top, ring at the bottom
    c.beginPath(); c.arc(0, -70, 34, 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'destination-out';
    c.fillRect(-12, -112, 24, 44);
    c.globalCompositeOperation = 'source-over';
    c.beginPath(); c.arc(0, 72, 28, 0, Math.PI * 2); c.fill();
    c.globalCompositeOperation = 'destination-out';
    c.beginPath(); c.arc(0, 72, 13, 0, Math.PI * 2); c.fill();
    c.restore();
  });
}

export class CarFx {
  private marks: THREE.InstancedMesh;
  private mi = 0;
  private last: (THREE.Vector3 | null)[] = [null, null];
  private flames = new THREE.Group();
  private flameM: THREE.MeshBasicMaterial;
  private coreM: THREE.MeshBasicMaterial;
  private flameFor: Vehicle | null = null;
  private smokeT = 0;
  private gauge: HTMLElement;
  private hpBar: HTMLElement;
  private nBar: HTMLElement;
  private stations = new Map<string, THREE.Group>();
  private pool: THREE.Group[] = [];
  private wrenchM: THREE.MeshBasicMaterial;
  private stripM: THREE.MeshBasicMaterial;
  private lastCell = '';
  private fixCool = 0;
  private O = new THREE.Object3D();

  constructor(private ctx: WorldContext, private root: THREE.Object3D, private fx: CityFx) {
    const m = new THREE.MeshBasicMaterial({ color: 0x101012, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m, MARKS);
    this.marks.frustumCulled = false;
    this.marks.count = MARKS;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MARKS; i++) this.marks.setMatrixAt(i, zero);
    this.marks.renderOrder = 1;
    root.add(this.marks);
    // nitro: an outer blue cone and a hot white core per exhaust
    this.flameM = new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.coreM = new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const cone = new THREE.ConeGeometry(0.2, 1.7, 12, 1, true).translate(0, 0.85, 0).rotateX(Math.PI / 2);
    const core = new THREE.ConeGeometry(0.09, 0.9, 8, 1, true).translate(0, 0.45, 0).rotateX(Math.PI / 2);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.x = s * 0.45;
      g.add(new THREE.Mesh(cone, this.flameM), new THREE.Mesh(core, this.coreM), glow.clone());
      this.flames.add(g);
    }
    this.flames.visible = false;
    this.flames.userData.fx = true;
    // HUD gauge
    this.gauge = document.createElement('div');
    this.gauge.className = 'cargauge';
    this.gauge.innerHTML = '<div><b></b></div><div class="n"><b></b></div>';
    this.hpBar = this.gauge.querySelector('b')!;
    this.nBar = this.gauge.querySelector('.n b')!;
    document.getElementById('hud')?.append(this.gauge); // #ui is the menu's and is cleared when it closes
    this.wrenchM = new THREE.MeshBasicMaterial({ map: wrenchTex(), transparent: true, toneMapped: false, side: THREE.DoubleSide });
    this.stripM = new THREE.MeshBasicMaterial({ color: 0x5be3a8, transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false });
  }

  /** Station gantry: two pillars on the kerbs, a beam with a lit strip and a wrench sign on both sides. */
  private station(): THREE.Group {
    const g = new THREE.Group();
    const steel = mat(0xd8dce4, { metalness: 0.6, roughness: 0.35 });
    const dark = mat(0x22262e, { metalness: 0.5, roughness: 0.5 });
    for (const s of [-1, 1]) {
      box(0.32, 5.2, 0.32, steel, { parent: g, z: s * 5.45, y: 2.6 }, 0.05);
      box(0.7, 0.2, 0.7, dark, { parent: g, z: s * 5.45, y: 0.1 });
      box(0.06, 4.6, 0.36, this.stripM, { parent: g, z: s * 5.25, y: 2.5, shadow: false });
    }
    box(0.5, 0.6, 11.2, steel, { parent: g, y: 5.3 }, 0.08);
    box(0.52, 0.1, 10.4, this.stripM, { parent: g, y: 4.95, shadow: false });
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.CircleGeometry(1.05, 32), this.wrenchM);
      sign.position.set(s * 0.27, 6.4, 0);
      sign.rotation.y = s * Math.PI / 2;
      g.add(sign);
    }
    box(0.3, 1.2, 0.3, steel, { parent: g, y: 5.8 });
    // floor marks: a green band across the road
    const band = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5be3a8, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false }));
    band.position.y = 0.03;
    g.add(band);
    this.root.add(g);
    return g;
  }

  private streamStations(px: number, pz: number): void {
    const cx0 = Math.floor(px / CELL), cz0 = Math.floor(pz / CELL);
    const key = cx0 + ',' + cz0;
    if (key === this.lastCell) return;
    this.lastCell = key;
    const want = new Set<string>();
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (repairAt(cx0 + i, cz0 + j)) want.add(`${cx0 + i},${cz0 + j}`);
    for (const [k, g] of this.stations) if (!want.has(k)) { g.visible = false; this.pool.push(g); this.stations.delete(k); }
    for (const k of want) {
      if (this.stations.has(k)) continue;
      const g = this.pool.pop() ?? this.station();
      const [cx, cz] = k.split(',').map(Number);
      const [x, z] = stationPos(cx, cz);
      g.position.set(x, groundH(x, z), z);
      g.visible = true;
      this.stations.set(k, g);
    }
  }

  /** Nearest station within `max` m (for the compass during a mission). */
  nearestStation(x: number, z: number, max = 400): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null, bd = max;
    const cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL), R = Math.ceil(max / CELL);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      if (!repairAt(cx0 + i, cz0 + j)) continue;
      const [sx, sz] = stationPos(cx0 + i, cz0 + j);
      const d = Math.hypot(sx - x, sz - z);
      if (d < bd) { bd = d; best = new THREE.Vector3(sx, groundH(sx, sz), sz); }
    }
    return best;
  }

  private mark(i: number, p: THREE.Vector3): void {
    const l = this.last[i];
    this.last[i] = p.clone();
    if (!l) return;
    const d = l.distanceTo(p);
    if (d < 0.05 || d > 3) return;
    const O = this.O;
    O.position.set((l.x + p.x) / 2, (l.y + p.y) / 2 + 0.025, (l.z + p.z) / 2);
    O.rotation.set(-Math.atan2(p.y - l.y, Math.hypot(p.x - l.x, p.z - l.z)), Math.atan2(p.x - l.x, p.z - l.z), 0, 'YXZ');
    O.scale.set(0.24, 1, d + 0.04);
    O.updateMatrix();
    this.marks.setMatrixAt(this.mi, O.matrix);
    this.mi = (this.mi + 1) % MARKS;
    this.marks.instanceMatrix.needsUpdate = true;
  }

  /** Nitro flames for another player's car (shares the materials; toggle `visible`). */
  makeFlames(kind: string, len: number): THREE.Group {
    const g = this.flames.clone();
    g.userData.fx = true;
    g.position.set(0, kind === 'bus' ? 0.5 : 0.36, len / 2 + 0.05);
    g.visible = false;
    return g;
  }
  /** Per frame for a remote car's flames: flicker. */
  flicker(g: THREE.Group): void {
    if (!g.visible) return;
    for (const f of g.children) f.scale.set(1, 1, 0.8 + Math.random() * 0.8);
  }

  /**
   * Per frame. `car` = what I drive (or null). Returns true when the car was just repaired.
   */
  update(dt: number, time: number, car: Vehicle | null, nitroOn: boolean, nitroK: number, px: number, pz: number): boolean {
    this.streamStations(px, pz);
    this.stripM.opacity = 0.45 + Math.sin(time * 4) * 0.2;
    this.gauge.classList.toggle('on', !!car);
    if (!car) { this.flames.visible = false; this.last[0] = this.last[1] = null; return false; }
    // tyre marks + smoke from the rear wheels while sliding
    const sliding = (car.slip > 3.2 || car.drift > 0.3) && Math.abs(car.speed) > 3 && !car.wrecked;
    const s = Math.sin(car.heading), c = Math.cos(car.heading);
    const rz = car.def.len / 2 - 0.85, hw = car.def.wid / 2 - 0.25;
    this.smokeT -= dt;
    for (const [i, sx] of [[0, -1], [1, 1]] as const) {
      if (!sliding) { this.last[i] = null; continue; }
      const p = new THREE.Vector3(car.x + sx * hw * c + rz * s, 0, car.z - sx * hw * s + rz * c);
      p.y = groundH(p.x, p.z);
      this.mark(i, p);
      if (this.smokeT <= 0) this.fx.puff(p.x, p.y + 0.25, p.z, 0.05, 0.7 + Math.min(1, car.slip * 0.08));
    }
    if (this.smokeT <= 0) this.smokeT = 0.07;
    // nitro flames on the exhausts
    if (this.flameFor !== car) { car.mesh.root.add(this.flames); this.flameFor = car; }
    this.flames.position.set(0, car.kind === 'bus' ? 0.5 : 0.36, car.def.len / 2 + 0.05);
    this.flames.visible = nitroOn;
    if (nitroOn) {
      for (const g of this.flames.children) g.scale.set(1, 1, 0.8 + Math.random() * 0.8);
      if (Math.random() < 0.5) this.fx.spark(car.x + Math.sin(car.heading) * car.def.len * 0.55, car.y + 0.4, car.z + Math.cos(car.heading) * car.def.len * 0.55, 1, 2);
      this.flameM.opacity = 0.6 + Math.random() * 0.35;
    }
    this.hpBar.style.width = `${Math.max(0, car.hp / car.def.hp) * 100}%`;
    this.hpBar.style.background = car.hp > car.def.hp * 0.5 ? '' : car.hp > car.def.hp * 0.25 ? '#ffd24a' : '#ff5a5a';
    this.nBar.style.width = `${Math.max(0, Math.min(1, nitroK)) * 100}%`;
    // repair gantries
    this.fixCool -= dt;
    if (this.fixCool > 0) return false;
    for (const g of this.stations.values()) {
      if (Math.abs(car.x - g.position.x) < 1.6 && Math.abs(car.z - g.position.z) < 4.8) {
        this.fixCool = 2;
        if (!car.repair()) return false;
        this.ctx.sfx('repair');
        this.ctx.hud.toast(t('ci.fixed'), false, 2200);
        for (let k = 0; k < 3; k++) this.fx.spark(car.x, 1.2 + k * 0.4, car.z, 10, 4);
        return true;
      }
    }
    return false;
  }

  dispose(): void {
    this.gauge.remove();
    this.flames.parent?.remove(this.flames);
  }
}
