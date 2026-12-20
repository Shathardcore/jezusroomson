/**
 * Web-slinging (classic `webhero`, reworked). Hold F (or right mouse / touch button / RB) to shoot a
 * line at the building you look at, release to let go and glide ("flying squirrel", kept as in the
 * classic). What changed against the classic's annoying impact:
 *  - the anchor is where you aim (assist picks the nearest good spot in a cone), shown by a reticle;
 *  - the line catches softly: no velocity kill, the falling speed turns into swing speed;
 *  - the rope never drags you along the street (it shortens to keep you above ground);
 *  - walls deflect you along them instead of bouncing, low roofs are vaulted (mantle);
 *  - third-person chase camera with speed FOV, roll and wind instead of a shaking first-person view.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import type { WorldContext } from '@/game/types';
import type { Avatar } from '@/game/Avatar';
import { B } from '@/game/body';
import { cityGround, cityHitY, solidsAround } from './gen';
import { inChurch } from './church';

type Mode = 'none' | 'swing' | 'air' | 'mantle';
const G = 22;
const WING_TRIS = 6;
const UP = new THREE.Vector3(0, 1, 0);

export class WebSwing {
  mode: Mode = 'none';
  private pull = 0;
  /** body centre (feet + 1) and velocity */
  readonly P = new THREE.Vector3();
  readonly V = new THREE.Vector3();
  readonly A = new THREE.Vector3();
  private L = 0;
  private Lt = 0;
  private t = 0;
  private attached = false;
  private mant: { t: number; a: THREE.Vector3; b: THREE.Vector3 } | null = null;
  private rope: THREE.Mesh;
  private ret: THREE.Mesh;
  private aim: THREE.Vector3 | null = null;
  private aimT = 0;
  private badT = 0;
  private camPos = new THREE.Vector3();
  private camRoll = 0;
  private kick = 0;
  private shakeT = 0;
  private held = false;
  private glide = false;
  private wing: THREE.Mesh;
  private wingK = 0;
  private bank = 0;
  /** total airborne time of the current trip (for races / feel) */
  airTime = 0;
  /** extra hook: the race module wants to know ring passes */
  onMove: ((prev: THREE.Vector3, cur: THREE.Vector3) => void) | null = null;

  constructor(private ctx: WorldContext, root: THREE.Object3D, private has: () => boolean) {
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 5, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xf4f8ff }));
    this.rope.visible = false;
    this.rope.frustumCulled = false;
    root.add(this.rope);
    // flying-squirrel suit: membranes arm↔leg on each side and between the legs, rebuilt from the bones
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(WING_TRIS * 9), 3));
    this.wing = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x23262f, roughness: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.92, emissive: 0x7aff5a, emissiveIntensity: 0.04 }));
    this.wing.frustumCulled = false;
    this.wing.visible = false;
    root.add(this.wing);
    // anchor marker: a small pulsing white dot (with a faint halo), red flash when nothing to grab
    this.ret = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.2, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
    halo.renderOrder = 999;
    this.ret.add(halo);
    this.ret.renderOrder = 999;
    this.ret.visible = false;
    root.add(this.ret);
  }

  get active(): boolean { return this.mode !== 'none'; }
  /** Mount string for other players: 'web:x,y,z' while swinging (they draw the line), 'glide' while gliding. */
  get mount(): string {
    if (this.mode === 'swing' && this.attached) return `web:${Math.round(this.A.x)},${Math.round(this.A.y)},${Math.round(this.A.z)}`;
    if (this.mode === 'air' && this.glide) return 'glide';
    if (this.mode !== 'none') return 'fall';
    return '';
  }

  private eye(): THREE.Vector3 {
    const p = this.ctx.player;
    return this.active ? this.P.clone().add(new THREE.Vector3(0, 0.6, 0)) : p.eye();
  }
  private dir(): THREE.Vector3 {
    return this.ctx.player.forward();
  }

  /** Best anchor for the current aim, or null. */
  findAnchor(): THREE.Vector3 | null {
    const e = this.eye();
    const d = this.dir();
    // spider rule: lines go up. Raise a flat aim so looking ahead still gives a high, swingable point.
    const up = d.clone();
    if (up.y < 0.55) { up.y += (0.55 - up.y) * 0.75; up.normalize(); }
    const solids = solidsAround(e.x, e.z, 2);
    let best: THREE.Vector3 | null = null, bs = Infinity;
    const ray = new THREE.Ray(e, up);
    const bx = new THREE.Box3();
    const hit = new THREE.Vector3();
    const minY = e.y + 3;
    for (const [x0, z0, x1, z1, top] of solids) {
      if (top < minY + 0.5) continue;
      bx.min.set(x0, 0, z0); bx.max.set(x1, top, z1);
      if (bx.containsPoint(e)) continue;
      if (ray.intersectBox(bx, hit)) {
        const dist = hit.distanceTo(e);
        if (dist > 5 && dist < 70 && hit.y >= minY) {
          const sc = Math.max(0, dist - 40) * 0.02; // direct hits win
          if (sc < bs) { bs = sc; best = hit.clone(); }
          continue;
        }
      }
      // assist: nearest point of this box to a target point along the raised aim
      const T = e.clone().addScaledVector(up, 26);
      const cx = THREE.MathUtils.clamp(T.x, x0, x1), cz = THREE.MathUtils.clamp(T.z, z0, z1);
      let px = cx, pz = cz;
      if (cx > x0 && cx < x1 && cz > z0 && cz < z1) {
        // inside the footprint: move to the face closest to the eye
        const dl = [e.x < x0 ? 0 : 1e9, e.x > x1 ? 0 : 1e9, e.z < z0 ? 0 : 1e9, e.z > z1 ? 0 : 1e9];
        const k = dl.indexOf(Math.min(...dl));
        if (k === 0) px = x0; else if (k === 1) px = x1; else if (k === 2) pz = z0; else if (k === 3) pz = z1;
      }
      const py = THREE.MathUtils.clamp(T.y, minY, top);
      const v = new THREE.Vector3(px, py, pz).sub(e);
      const dist = v.length();
      if (dist < 6 || dist > 58) continue;
      const ang = Math.acos(THREE.MathUtils.clamp(v.dot(up) / dist, -1, 1));
      if (ang > 0.62) continue;
      const sc = 1 + ang * 3 + Math.abs(dist - 24) * 0.02;
      if (sc < bs) { bs = sc; best = new THREE.Vector3(px, py, pz); }
    }
    return best;
  }

  private shoot(): void {
    const pl = this.ctx.player;
    if (inChurch(pl.pos.x, pl.pos.z) && pl.pos.y < 13) { this.noGrip(); return; }
    const a = this.findAnchor();
    if (!a) { this.noGrip(); return; }
    this.A.copy(a);
    if (this.mode === 'none') {
      // take off from the ground: a hop forward
      this.P.set(pl.pos.x, pl.pos.y + 1, pl.pos.z);
      const f = new THREE.Vector3(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
      this.V.copy(f).multiplyScalar(this.ctx.input.run ? 7 : 4.5);
      this.V.y = 6.5;
      this.camPos.copy(this.ctx.engine.camera.position);
      this.airTime = 0;
    }
    if (this.mode === 'mantle') return;
    this.mode = 'swing';
    this.attached = false;
    this.t = 0;
    Audio.sfx('web');
    this.ctx.player.mount = this.mount;
  }

  private noGrip(): void {
    this.badT = 0.35;
    Audio.sfx('noGrip');
  }

  private release(boost: boolean): void {
    if (this.mode !== 'swing') return;
    if (this.attached && boost && this.V.y > 0) {
      this.V.multiplyScalar(1.06);
      this.V.y += 2.6;
      this.kick = 0.5;
      Audio.sfx('whoosh');
    }
    this.mode = 'air';
    this.attached = false;
    this.rope.visible = false;
  }

  private end(groundY: number): void {
    const pl = this.ctx.player;
    pl.pos.set(this.P.x, groundY, this.P.z);
    pl.vy = 0;
    pl.onGround = true;
    pl.jumps = 0;
    this.mode = 'none';
    this.mant = null;
    this.rope.visible = false;
    this.glide = false;
    this.wing.visible = false;
    this.wingK = 0;
    pl.mount = '';
    const a = pl.avatar;
    a.state.pose = null;
    a.root.quaternion.identity();
    a.root.rotation.set(0, pl.yaw, 0);
    if (this.V.y < -11) { pl.flip = 0.0001; Audio.sfx('flip'); } else Audio.sfx('land');
    this.ctx.engine.camera.fov = pl.fovTarget;
    this.ctx.engine.camera.updateProjectionMatrix();
    Audio.hiss('wind', 0, 500);
  }

  /** Call every frame from the city. `webKey` = web button held. Returns true while it drives the player. */
  update(dt: number, webKey: boolean, blockedNow: boolean): boolean {
    const pl = this.ctx.player;
    const can = this.has() && !blockedNow;
    // button edges
    if (can && webKey && !this.held) this.shoot();
    if (this.held && !webKey) this.release(true);
    this.held = webKey && can;
    // reticle
    this.badT = Math.max(0, this.badT - dt);
    if ((this.aimT -= dt) <= 0) { this.aimT = 0.07; this.aim = can && this.mode !== 'swing' ? this.findAnchor() : null; }
    const show = !!this.aim || this.badT > 0;
    this.ret.visible = show && this.mode !== 'swing' && this.has();
    if (this.ret.visible) {
      const at = this.aim ?? this.eye().addScaledVector(this.dir(), 8);
      this.ret.position.copy(at);
      this.ret.lookAt(this.ctx.engine.camera.position);
      const pulse = 1 + Math.sin(performance.now() * 0.009) * 0.18;
      this.ret.scale.setScalar((0.7 + at.distanceTo(this.ctx.engine.camera.position) * 0.03) * pulse);
      const bad = this.badT > 0 && !this.aim;
      (this.ret.material as THREE.MeshBasicMaterial).color.setHex(bad ? 0xff4a4a : 0xffffff);
      const hm = (this.ret.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      hm.color.setHex(bad ? 0xff4a4a : 0xffffff);
      hm.opacity = 0.42 - (pulse - 1) * 0.9;
    }
    if (this.mode === 'none') return false;

    // mouse look (Player.update is skipped while we drive)
    const [lx, ly] = this.ctx.input.consumeLook();
    pl.yaw -= lx * 0.0024;
    pl.pitch = THREE.MathUtils.clamp(pl.pitch - ly * 0.0024, -1.35, 1.35);
    const prev = this.P.clone();
    this.airTime += dt;
    if (this.mode === 'mantle') this.mantleStep(dt);
    else if (this.mode === 'swing') this.swingStep(dt);
    else this.airStep(dt);
    if ((this.mode as Mode) === 'none') return false;
    this.onMove?.(prev, this.P);
    pl.pos.set(this.P.x, this.P.y - 1, this.P.z);
    pl.mount = this.mount;
    this.pose(dt);
    this.camera(dt);
    return true;
  }

  private input(): { f: number; s: number; reel: boolean } {
    const mv = this.ctx.input.move;
    return { f: mv.y, s: mv.x, reel: this.ctx.input.held('Space') };
  }

  private swingStep(dt: number): void {
    const pl = this.ctx.player;
    const { f, s, reel } = this.input();
    const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), rx = Math.cos(pl.yaw), rz = -Math.sin(pl.yaw);
    const n = Math.min(8, Math.ceil(dt / 0.008)), h = dt / n;
    const T = new THREE.Vector3(), N = new THREE.Vector3();
    for (let it = 0; it < n; it++) {
      this.t += h;
      if (!this.attached && this.t >= 0.075) {
        this.attached = true;
        this.L = this.P.distanceTo(this.A);
        this.Lt = Math.max(4, this.L * 0.88);
        // the yank: a pull towards the anchor that adds speed instead of stopping you
        this.pull = 0.2;
        Audio.sfx('webHit');
        this.kick = Math.max(this.kick, 0.25);
      }
      this.V.y -= G * h;
      if (this.pull > 0) {
        // spread over 0.2 s so the catch feels like a stretchy rope, not a wall
        this.pull -= h;
        N.copy(this.A).sub(this.P).normalize();
        this.V.addScaledVector(N, 22 * h);
        if (this.V.y < 0) this.V.y *= 1 - 1.8 * h;
      }
      if (this.attached) {
        const below = this.P.y < this.A.y - 1;
        this.V.x += (fx * f * (below ? 9 : 3) + rx * s * 7) * h;
        this.V.z += (fz * f * (below ? 9 : 3) + rz * s * 7) * h;
        if (f < 0) this.V.multiplyScalar(1 - 1.1 * h);
        // drift off a wall we hang next to, so the arc goes over the street instead of scraping the facade
        const wy = this.P.y - 1;
        if (cityHitY(this.P.x + 1.6, this.P.z, 0.2, wy)) this.V.x -= 7 * h;
        if (cityHitY(this.P.x - 1.6, this.P.z, 0.2, wy)) this.V.x += 7 * h;
        if (cityHitY(this.P.x, this.P.z + 1.6, 0.2, wy)) this.V.z -= 7 * h;
        if (cityHitY(this.P.x, this.P.z - 1.6, 0.2, wy)) this.V.z += 7 * h;
        // rope length: gentle reel to a nicer arc, faster when holding Space; never let the arc touch the street
        const floor = cityGround(this.P.x, this.P.z, this.P.y);
        const minL = 3;
        const maxL = Math.max(minL, this.A.y - Math.max(floor, 0) - 1.7);
        if (reel) this.L = Math.max(minL, this.L - 9 * h);
        else if (this.L > this.Lt) this.L = Math.max(this.Lt, this.L - 2.2 * h);
        if (this.L > maxL) this.L = Math.max(maxL, this.L - 32 * h);
      } else {
        this.V.x += rx * s * 5 * h;
        this.V.z += rz * s * 5 * h;
      }
      this.V.multiplyScalar(1 - 0.02 * h);
      T.copy(this.P).addScaledVector(this.V, h);
      if (this.attached) {
        const d = T.distanceTo(this.A);
        if (d > this.L) {
          N.copy(T).sub(this.A).divideScalar(d);
          T.copy(this.A).addScaledVector(N, this.L);
          const vr = this.V.dot(N);
          if (vr > 0) {
            // soft catch: the outward speed bleeds off over ~0.1 s (the rope stretches) instead of in one frame,
            // and most of its energy comes back along the swing
            const cut = vr * Math.min(1, 14 * h);
            const sp = this.V.length();
            this.V.addScaledVector(N, -cut);
            const tl = this.V.length();
            const keep = Math.sqrt(tl * tl + 0.55 * (2 * vr * cut - cut * cut));
            if (tl > 0.01) this.V.multiplyScalar(Math.min(keep, sp) / tl);
          }
        }
      }
      if (!this.collide(T, h)) return;
      this.P.copy(T);
    }
    // vault onto the roof we are pulling up to
    if (this.attached && (reel || this.L < 3.4) && this.P.y > this.A.y - 1.4) {
      const g = cityGround(this.A.x + Math.sign(this.A.x - this.P.x) * 0.8, this.A.z + Math.sign(this.A.z - this.P.z) * 0.8, this.A.y + 0.6);
      if (g > this.A.y - 1.3) { this.startMantle(new THREE.Vector3(this.A.x + Math.sign(this.A.x - this.P.x) * 0.9, g, this.A.z + Math.sign(this.A.z - this.P.z) * 0.9)); return; }
    }
    if (this.attached && this.P.y > this.A.y - 0.4) this.release(true);
  }

  /** Walls and floors for the next body position `T`. Returns false when the swing ended (landed). */
  private collide(T: THREE.Vector3, h: number): boolean {
    const feet = T.y - 1;
    const g = cityGround(T.x, T.z, this.P.y - 1);
    if (feet < g) {
      if (g > 0.05) { this.P.copy(T); this.P.y = g + 1; this.end(g); return false; }
      T.y = g + 1;
      if (this.V.y < 0) this.V.y = 0;
      this.V.x *= 1 - 3 * h; this.V.z *= 1 - 3 * h;
      if (this.mode === 'air' || (this.t > 0.6 && Math.hypot(this.V.x, this.V.z) < 1.6)) { this.P.copy(T); this.end(g); return false; }
    }
    if (cityHitY(T.x, T.z, 0.35, feet)) {
      const into = Math.hypot(this.V.x, this.V.z);
      // a roof edge just above the feet: vault it
      const top = cityGround(T.x, T.z, feet + 2.6);
      if (top > feet && top - feet < 2.6) { this.startMantle(new THREE.Vector3(T.x + this.V.x * 0.05, top, T.z + this.V.z * 0.05)); return false; }
      // slide along the wall: keep the tangent speed, lose only the part going into it
      if (!cityHitY(T.x, this.P.z, 0.35, feet)) { T.z = this.P.z; this.V.z = 0; }
      else if (!cityHitY(this.P.x, T.z, 0.35, feet)) { T.x = this.P.x; this.V.x = 0; }
      else { T.x = this.P.x; T.z = this.P.z; this.V.x *= -0.1; this.V.z *= -0.1; }
      const lost = into - Math.hypot(this.V.x, this.V.z);
      if (lost > 6) { Audio.sfx('land'); this.shakeT = Math.min(0.25, lost * 0.02); }
    }
    return true;
  }

  private startMantle(to: THREE.Vector3): void {
    this.mode = 'mantle';
    this.attached = false;
    this.rope.visible = false;
    this.mant = { t: 0, a: this.P.clone(), b: to.clone().add(new THREE.Vector3(0, 1, 0)) };
    Audio.sfx('webHit');
  }
  private mantleStep(dt: number): void {
    const m = this.mant!;
    m.t += dt / 0.42;
    const k = Math.min(1, m.t), e = k * k * (3 - 2 * k), lift = Math.min(1, k * 1.8);
    this.P.set(m.a.x + (m.b.x - m.a.x) * e, m.a.y + (m.b.y + 0.25 - m.a.y) * (1 - (1 - lift) * (1 - lift)) - (k > 0.8 ? (k - 0.8) * 1.25 : 0), m.a.z + (m.b.z - m.a.z) * e);
    this.V.set(0, 0, 0);
    if (k >= 1) { this.P.copy(m.b); this.end(m.b.y - 1); }
  }

  /** Free flight after letting go: the classic glide, ported 1:1 (it felt great). */
  private airStep(dt: number): void {
    const pl = this.ctx.player;
    const { f, s } = this.input();
    const back = f < 0;
    const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), rx = Math.cos(pl.yaw), rz = -Math.sin(pl.yaw);
    const fwd = Math.max(0, f);
    if (Math.hypot(this.V.x, this.V.z) < 24) { this.V.x += fx * fwd * 5 * dt; this.V.z += fz * fwd * 5 * dt; }
    this.V.x += rx * s * 4 * dt; this.V.z += rz * s * 4 * dt;
    const g = cityGround(this.P.x, this.P.z, this.P.y - 1);
    this.glide = !back && this.P.y - 1 > g + 0.8;
    if (this.glide) {
      const pc = THREE.MathUtils.clamp(pl.pitch, -1.2, 0.7);
      let hs = Math.hypot(this.V.x, this.V.z), hd = Math.atan2(this.V.x, this.V.z);
      const ht = Math.atan2(fx, fz), df = Math.atan2(Math.sin(ht - hd), Math.cos(ht - hd));
      if (hs < 1) hd = ht; else hd += THREE.MathUtils.clamp(df * 3 * dt, -2.4 * dt, 2.4 * dt);
      const tH = THREE.MathUtils.clamp(12 - pc * 17, 7, 32);
      hs += (tH - hs) * Math.min(1, dt * (tH > hs ? 0.9 : 0.45));
      let sink = 2.3 - pc * 9;
      if (pc > 0) sink = hs > 13 ? -1.6 * pc : Math.max(0.9, sink);
      this.V.y += (-sink - this.V.y) * Math.min(1, dt * 2.4);
      this.V.x = Math.sin(hd) * hs; this.V.z = Math.cos(hd) * hs;
    } else {
      this.V.x *= 1 - dt * 0.12; this.V.z *= 1 - dt * 0.12;
      this.V.y -= 16 * dt;
    }
    const T = this.P.clone().addScaledVector(this.V, dt);
    if (!this.collide(T, dt)) return;
    this.P.copy(T);
  }

  private pose(dt: number): void {
    const pl = this.ctx.player;
    const a = pl.avatar;
    a.root.visible = true;
    a.root.position.set(this.P.x, this.P.y - 1, this.P.z);
    a.state.air = true;
    a.state.speed = 0;
    const hs = Math.hypot(this.V.x, this.V.z);
    const face = hs > 1.5 ? Math.atan2(-this.V.x, -this.V.z) : pl.yaw;
    const q = new THREE.Quaternion().setFromAxisAngle(UP, face);
    if (this.mode === 'swing' && this.attached) {
      a.state.pose = 'swing';
      // lean the body along the line
      const dirUp = this.A.clone().sub(this.P).normalize();
      const tilt = new THREE.Quaternion().setFromUnitVectors(UP, dirUp);
      q.premultiply(tilt);
    } else if (this.mode === 'air' && this.glide) {
      a.state.pose = 'glide';
      // belly down, nose a bit lower when diving, banking into turns, a small flutter
      const dive = THREE.MathUtils.clamp(-this.V.y * 0.03, -0.15, 0.25);
      const yawRate = this.lastFace === null ? 0 : Math.atan2(Math.sin(face - this.lastFace), Math.cos(face - this.lastFace)) / Math.max(dt, 1e-3);
      this.bank += (THREE.MathUtils.clamp(-yawRate * 0.35, -0.6, 0.6) - this.bank) * Math.min(1, dt * 4);
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.42 - dive, 0, this.bank + Math.sin(this.airTime * 7) * 0.03, 'XZY')));
    } else a.state.pose = null;
    this.lastFace = face;
    a.root.quaternion.slerp(q, Math.min(1, dt * 10));
    a.update(dt);
    this.wingK += ((a.state.pose === 'glide' ? 1 : 0) - this.wingK) * Math.min(1, dt * 8);
    this.drawWing(a);
    // the line from the raised hand to the anchor (it flies out first)
    if (this.mode === 'swing') {
      const hand = a.handWorld(true, new THREE.Vector3());
      const tip = this.attached ? this.A : hand.clone().lerp(this.A, Math.min(1, this.t / 0.075));
      const len = hand.distanceTo(tip);
      this.rope.position.copy(hand);
      this.rope.scale.set(1, Math.max(0.01, len), 1);
      this.rope.quaternion.setFromUnitVectors(UP, tip.clone().sub(hand).normalize());
      this.rope.visible = true;
    } else this.rope.visible = false;
  }

  private lastFace: number | null = null;
  private wv = Array.from({ length: 9 }, () => new THREE.Vector3());
  /** Rebuild the suit membranes from the bones; they fold away (shrink to the body) when not gliding. */
  private drawWing(a: Avatar): void {
    this.wing.visible = this.wingK > 0.02;
    if (!this.wing.visible) return;
    a.root.updateMatrixWorld(true);
    const [shL, hdL, shR, hdR, hip, thL, ftL, thR, ftR] = this.wv;
    a.boneWorld(B.shL, shL); a.boneWorld(B.handL, hdL); a.boneWorld(B.shR, shR); a.boneWorld(B.handR, hdR);
    a.boneWorld(B.hips, hip); a.boneWorld(B.thighL, thL); a.boneWorld(B.footL, ftL); a.boneWorld(B.thighR, thR); a.boneWorld(B.footR, ftR);
    const k = this.wingK;
    // folded: hands and feet pulled in towards the body
    hdL.lerp(shL, 1 - k); hdR.lerp(shR, 1 - k); ftL.lerp(thL, 1 - k); ftR.lerp(thR, 1 - k);
    const pos = this.wing.geometry.getAttribute('position') as THREE.BufferAttribute;
    let i = 0;
    const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => { for (const v of [p, q, r]) pos.setXYZ(i++, v.x, v.y, v.z); };
    tri(shL, hdL, ftL); tri(shL, ftL, thL);
    tri(shR, hdR, ftR); tri(shR, ftR, thR);
    tri(thL, ftL, ftR); tri(thL, ftR, thR);
    pos.needsUpdate = true;
    this.wing.geometry.computeVertexNormals();
  }

  private camera(dt: number): void {
    const pl = this.ctx.player;
    const cam = this.ctx.engine.camera;
    const spd = this.V.length();
    const back = new THREE.Vector3(Math.sin(pl.yaw) * Math.cos(pl.pitch), -Math.sin(pl.pitch), Math.cos(pl.yaw) * Math.cos(pl.pitch));
    const look = this.P.clone().add(new THREE.Vector3(0, 0.5, 0));
    let dist = 4.6 + Math.min(2, spd * 0.06);
    for (let d = 0.6; d <= dist; d += 0.4) {
      const p = look.clone().addScaledVector(back, d);
      if (cityHitY(p.x, p.z, 0.2, p.y - 0.3) || p.y < cityGround(p.x, p.z, p.y) + 0.3) { dist = Math.max(0.6, d - 0.4); break; }
    }
    const want = look.clone().addScaledVector(back, dist).add(new THREE.Vector3(0, 0.35, 0));
    this.camPos.lerp(want, Math.min(1, dt * 12));
    // the lag must never leave the camera inside a wall
    if (cityHitY(this.camPos.x, this.camPos.z, 0.2, this.camPos.y - 0.3)) this.camPos.copy(want);
    // keep the near plane off a wall we fly along
    const cy = this.camPos.y - 0.3;
    for (const [ox, oz] of [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) {
      if (cityHitY(this.camPos.x + ox, this.camPos.z + oz, 0.05, cy)) { this.camPos.x -= ox * 0.6; this.camPos.z -= oz * 0.6; }
    }
    cam.position.copy(this.camPos);
    cam.lookAt(look);
    const rv = this.V.x * Math.cos(pl.yaw) - this.V.z * Math.sin(pl.yaw);
    this.camRoll += (THREE.MathUtils.clamp(-rv * 0.012, -0.22, 0.22) - this.camRoll) * Math.min(1, dt * 4);
    cam.rotateZ(this.camRoll);
    this.shakeT = Math.max(0, this.shakeT - dt * 2);
    if (this.shakeT > 0) cam.position.add(new THREE.Vector3((Math.random() - 0.5) * this.shakeT, (Math.random() - 0.5) * this.shakeT, 0));
    this.kick = Math.max(0, this.kick - dt * 1.6);
    const fov = pl.fovTarget + Math.min(16, spd * 0.4) + this.kick * 8;
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 4);
    cam.updateProjectionMatrix();
    Audio.hiss('wind', Math.min(0.16, spd * 0.0055), 380 + spd * 60);
  }

  /** Teleport/reset (world change, race restart). */
  stop(): void {
    if (this.mode !== 'none') this.end(cityGround(this.P.x, this.P.z, this.P.y));
    this.ret.visible = false;
  }
  /** Start flying from a point with a velocity (race respawn). */
  launch(at: THREE.Vector3, v: THREE.Vector3): void {
    this.P.copy(at);
    this.V.copy(v);
    this.mode = 'air';
    this.camPos.copy(at).add(new THREE.Vector3(0, 2, 5));
    this.ctx.player.mount = 'glide';
  }
}
