/**
 * «Режим смотрителя» (classic `god` easter egg): the green crystal on the far edge of the Nether
 * turns the game into a top-down "keeper" view. Click the world → a ring of actions (walk here,
 * or any interactable near the click: the hero walks there and does it). Right-drag or , . rotate,
 * wheel zooms, WASD still walks (relative to the camera). Things between the camera and the hero
 * are hidden. K toggles the mode once the crystal is found; the red crystal in its place turns it off.
 */
import * as THREE from 'three';
import { Save } from '@/engine/Save';
import type { Engine } from '@/engine/Engine';
import type { Input } from '@/engine/Input';
import { t } from '@/i18n';
import type { Hud } from '@/ui/Hud';
import type { Player } from './Player';
import type { Interactable, World } from './types';
import { setRich } from '@/ui/rich';

const CFG: Record<string, [number, number]> = { room: [8.2, 0.98], nether: [11, 0.9], city: [15, 0.92], island: [12, 0.85], pool: [10, 0.95], epilogue: [8.2, 0.98] };
const label = (it: Interactable) => (typeof it.label === 'function' ? it.label() : t(it.label));

export class Keeper {
  has = Save.get('god', false);
  on = this.has && Save.get('godOn', true);
  private az = Math.PI * 0.25;
  private zoom = 1;
  private drag: { x: number; az: number } | null = null;
  private apT = 0;
  private ap: { x: number; z: number; r: number; it: Interactable | null; best: number; stuck: number } | null = null;
  private pop = document.createElement('div');
  private hint = document.createElement('div');
  private hidden: THREE.Object3D[] = [];
  private ray = new THREE.Raycaster();
  private live = false;
  private world: World | null = null;
  private camAt = new THREE.Vector3();

  constructor(private engine: Engine, private input: Input, private player: Player, private hud: Hud) {
    this.pop.className = 'kp-pop';
    this.pop.hidden = true;
    this.hint.className = 'kp-hint';
    this.hint.hidden = true;
    document.body.append(this.pop, this.hint);
    const style = document.createElement('style');
    style.textContent = `.kp-hint{position:fixed;left:16px;bottom:14px;z-index:30;display:flex;gap:12px;align-items:center;background:var(--hud);border:1px solid var(--hud-line);box-shadow:var(--hud-shadow);backdrop-filter:blur(12px);color:var(--text);border-radius:12px;padding:6px 14px 6px 8px;font:600 13px 'Bricolage Grotesque',system-ui;pointer-events:none}
.kp-pop{position:fixed;inset:0;z-index:60;pointer-events:none}
.kp-pop button{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;border:2px solid rgba(255,255,255,.85);background:linear-gradient(#3a8ee8,#1f5fb4);color:#fff;font:600 13px 'Bricolage Grotesque',system-ui;border-radius:999px;padding:7px 14px;white-space:nowrap;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.4);animation:kpIn .16s cubic-bezier(.3,1.6,.5,1)}
.kp-pop button.k{background:linear-gradient(#3cc86a,#1f8a44)}
.kp-pop button:hover{filter:brightness(1.15)}
@keyframes kpIn{from{transform:translate(-50%,-50%) scale(.6);opacity:0}}`;
    document.head.append(style);
    const cv = engine.renderer.domElement;
    cv.addEventListener('mousedown', (e) => {
      if (!this.live) return;
      if (e.button === 2) { this.drag = { x: e.clientX, az: this.az }; return; }
      if (e.button === 0) this.click(e.clientX, e.clientY);
    });
    addEventListener('mousemove', (e) => { if (this.drag) this.az = this.drag.az - (e.clientX - this.drag.x) * 0.008; });
    addEventListener('mouseup', () => (this.drag = null));
    cv.addEventListener('contextmenu', (e) => this.live && e.preventDefault());
    cv.addEventListener('wheel', (e) => { if (this.live) this.zoom = THREE.MathUtils.clamp(this.zoom * (e.deltaY > 0 ? 1.1 : 0.9), 0.5, 1.8); }, { passive: true });
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || input.blocked) return;
      if (e.code === 'KeyK' && this.has && !e.repeat) this.toggle(!this.on);
      if (!this.live) return;
      if (e.code === 'Comma') this.az -= 0.35;
      if (e.code === 'Period') this.az += 0.35;
      if (e.code === 'Escape') this.closePop();
      if (/^(KeyW|KeyA|KeyS|KeyD)$/.test(e.code)) this.ap = null;
    });
  }

  grant(): void {
    this.has = true;
    Save.set('god', true);
    this.toggle(true);
    this.hud.toast(t('kp.got'), true, 6000);
  }
  toggle(on: boolean): void {
    this.on = on;
    Save.set('godOn', on);
    if (!on) this.leave();
    else this.hud.toast(t('kp.on'), false, 1400);
  }

  /** True while the keeper view drives this world (call before Player.update). */
  active(world: World, busy: boolean): boolean {
    const ok = this.on && !!CFG[world.id] && !world.customControl && !busy;
    if (ok && !this.live) {
      this.live = true;
      this.input.noLock = true;
      this.input.unlock();
      this.az = this.player.yaw;
      this.camAt.copy(this.player.pos);
    } else if (!ok && this.live) this.leave();
    if (this.world !== world) { this.restore(); this.closePop(); this.ap = null; this.world = world; }
    this.hint.hidden = !ok;
    if (ok) setRich(this.hint, t('kp.hint'));
    if (!ok) return false;
    // WASD relative to the camera, autopilot otherwise; the hero faces where he walks
    this.input.auto = null;
    const mv = this.input.move;
    let dx = 0, dz = 0;
    if (mv.x || mv.y) {
      const s = Math.sin(this.az), c = Math.cos(this.az);
      // camera sits at +az looking back at the hero, so "forward" is away from the camera
      const fx = -s, fz = -c, rx = c, rz = -s;
      dx = fx * mv.y + rx * mv.x;
      dz = fz * mv.y + rz * mv.x;
    } else if (this.ap) {
      const p = this.player.pos, d = Math.hypot(this.ap.x - p.x, this.ap.z - p.z);
      if (d < this.ap.r) {
        const it = this.ap.it;
        this.ap = null;
        if (it && (!it.enabled || it.enabled())) it.use();
      } else {
        if (d < this.ap.best - 0.05) { this.ap.best = d; this.ap.stuck = 0; } else this.ap.stuck += Math.min(0.05, (performance.now() - this.apT) / 1000);
        this.apT = performance.now();
        if (this.ap.stuck > 1) {
          // blocked by furniture: still use the thing if it is within its own reach
          const it = this.ap.it;
          this.ap = null;
          if (it && d < it.radius + 0.4 && (!it.enabled || it.enabled())) it.use();
        }
        else { dx = (this.ap.x - p.x) / d; dz = (this.ap.z - p.z) / d; }
      }
    }
    const l = Math.hypot(dx, dz);
    if (l > 0.01) {
      this.player.yaw = Math.atan2(-dx, -dz);
      this.input.auto = { x: 0, y: Math.min(1, l) };
    }
    return true;
  }

  /** After Player.update: place the camera and hide what blocks the view. */
  update(dt: number): void {
    if (!this.live || !this.world) return;
    const [dist, pitch] = CFG[this.world.id];
    const p = this.player.pos, cam = this.engine.camera;
    this.player.avatar.root.visible = true;
    this.camAt.lerp(p, Math.min(1, dt * 6));
    const D = dist * this.zoom;
    cam.position.set(this.camAt.x + Math.sin(this.az) * Math.cos(pitch) * D, this.camAt.y + 1 + Math.sin(pitch) * D, this.camAt.z + Math.cos(this.az) * Math.cos(pitch) * D);
    cam.lookAt(this.camAt.x, this.camAt.y + 0.9, this.camAt.z);
    cam.fov += (50 - cam.fov) * Math.min(1, dt * 4);
    cam.updateProjectionMatrix();
    // hide big things between the camera and the hero (walls, ceiling)
    this.restore();
    const head = new THREE.Vector3(p.x, p.y + 1, p.z), dir = head.clone().sub(cam.position), len = dir.length();
    this.ray.set(cam.position, dir.normalize());
    this.ray.camera = cam;
    this.ray.far = len - 0.4;
    for (const h of this.ray.intersectObject(this.world.root, true)) {
      const o = h.object;
      if (o === this.player.avatar.root || !(o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh || !o.visible) continue;
      let av = false;
      o.traverseAncestors((a) => (av ||= a === this.player.avatar.root));
      if (av) continue;
      o.visible = false;
      this.hidden.push(o);
      if (this.hidden.length > 12) break;
    }
  }

  private restore(): void {
    for (const o of this.hidden) o.visible = true;
    this.hidden = [];
  }
  private leave(): void {
    this.live = false;
    this.input.noLock = false;
    this.input.auto = null;
    this.ap = null;
    this.restore();
    this.closePop();
    this.hint.hidden = true;
    this.player.fovTarget = Save.get('fov', 72);
  }
  private closePop(): void {
    this.pop.hidden = true;
    this.pop.replaceChildren();
  }

  private click(x: number, y: number): void {
    if (!this.world) return;
    this.closePop();
    const cv = this.engine.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - cv.left) / cv.width) * 2 - 1, -((y - cv.top) / cv.height) * 2 + 1);
    this.ray.far = 200;
    this.ray.setFromCamera(ndc, this.engine.camera);
    const hit = this.ray.intersectObject(this.world.root, true).find((h) => h.object.visible);
    if (!hit) return;
    const pt = hit.point;
    // pick interactables close to the click ray (not only the first surface hit), nearest first
    const r = this.ray.ray, tmp = new THREE.Vector3();
    const near = this.world.interactables
      .map((it) => ({ it, d: r.closestPointToPoint(it.at, tmp).distanceTo(it.at) }))
      .filter(({ it, d }) => (!it.enabled || it.enabled()) && d < 0.9)
      .sort((a, b) => a.d - b.d)
      .slice(0, 5)
      .map((x) => x.it);
    const opts: { n: string; k?: boolean; f: () => void }[] = near.map((it) => ({ n: label(it), k: true, f: () => (this.ap = { x: it.at.x, z: it.at.z, r: Math.min(it.radius * 0.7, 1.4), it, best: 1e9, stuck: 0 }, this.apT = performance.now()) }));
    opts.push({ n: t('kp.walk'), f: () => (this.ap = { x: pt.x, z: pt.z, r: 0.3, it: null, best: 1e9, stuck: 0 }) });
    const R = opts.length > 1 ? 78 : 0;
    opts.forEach((o, i) => {
      const a = -Math.PI / 2 + (i / opts.length) * Math.PI * 2;
      const b = document.createElement('button');
      if (o.k) b.className = 'k';
      b.textContent = o.n;
      b.style.left = x + Math.cos(a) * R + 'px';
      b.style.top = y + Math.sin(a) * R + 'px';
      b.addEventListener('mousedown', (e) => e.stopPropagation());
      b.addEventListener('click', () => { o.f(); this.closePop(); });
      this.pop.append(b);
    });
    this.pop.hidden = false;
  }
}

let inst: Keeper | null = null;
/** The core creates the keeper once; content (the Nether crystal) reaches it through `keeper()`. */
export const setKeeper = (k: Keeper) => (inst = k);
export const keeper = () => inst;
