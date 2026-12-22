/**
 * «Чаепитие» in 3D: the round's cups stand in a row on the table, the next one (the one that will
 * be drunk) glows. A kettle pours a new pot at the start of each round; a drunk cup flies to the
 * drinker (via the server, when served), is tipped back, then bitter tea bursts into dark steam
 * with a red flash and "−N ♥", fine tea gives a warm sparkle. Pantry items have their own small
 * scenes (lemon/sugar drop in, spoon stirs, saucer pours the cup away, mint leaves, honey/jam jars
 * slide to the victim). Purely cosmetic; every client plays it from the shared state.
 */
import * as THREE from 'three';
import type { WorldContext } from '@/game/types';
import { t } from '@/i18n';
import { mat } from '@/engine/build';
import type { ItemId, Tea } from './rules';

type Edge = (seat: number) => THREE.Vector3;

const porcelain = () => mat(0xf3eadb, { roughness: 0.3 });
const G = {
  body: new THREE.CylinderGeometry(0.052, 0.036, 0.075, 18, 1, true),
  bottom: new THREE.CircleGeometry(0.036, 18),
  tea: new THREE.CircleGeometry(0.049, 18),
  handle: new THREE.TorusGeometry(0.022, 0.007, 6, 12, Math.PI * 1.3),
  saucer: new THREE.CylinderGeometry(0.075, 0.06, 0.01, 20),
  ring: new THREE.RingGeometry(0.082, 0.1, 28),
  cube: new THREE.BoxGeometry(0.018, 0.018, 0.018),
  slice: new THREE.CylinderGeometry(0.03, 0.03, 0.006, 14),
  jar: new THREE.CylinderGeometry(0.04, 0.04, 0.08, 14),
  lid: new THREE.CylinderGeometry(0.043, 0.043, 0.02, 14),
  stream: new THREE.CylinderGeometry(0.006, 0.006, 1, 6),
};

function makeCup(): THREE.Group {
  const g = new THREE.Group();
  const p = porcelain();
  const body = new THREE.Mesh(G.body, p);
  body.position.y = 0.0475;
  body.material = mat(0xf3eadb, { roughness: 0.3, side: THREE.DoubleSide });
  const bottom = new THREE.Mesh(G.bottom, p);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.011;
  const tea = new THREE.Mesh(G.tea, mat(0x6b3415, { roughness: 0.15, metalness: 0.1 }));
  tea.rotation.x = -Math.PI / 2;
  tea.position.y = 0.07;
  tea.name = 'tea';
  const handle = new THREE.Mesh(G.handle, p);
  handle.position.set(0.055, 0.05, 0);
  handle.rotation.z = -Math.PI * 0.65;
  const saucer = new THREE.Mesh(G.saucer, p);
  saucer.position.y = 0.005;
  saucer.name = 'saucer';
  for (const m of [body, bottom, tea, handle, saucer]) { m.castShadow = true; g.add(m); }
  const o = new THREE.Group();
  o.add(g);
  g.scale.setScalar(1.35);
  o.userData.cup = g;
  return o;
}

function makeKettle(): THREE.Group {
  const g = new THREE.Group();
  const p = mat(0xe8dcc6, { roughness: 0.3 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12), p);
  b.scale.y = 0.8;
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 0.13, 8), p);
  spout.position.set(0.12, 0.03, 0);
  spout.rotation.z = -0.9;
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), mat(0xc9a24a, { metalness: 0.6, roughness: 0.3 }));
  lid.position.y = 0.09;
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14, Math.PI), p);
  h.position.set(-0.1, 0.02, 0);
  h.rotation.z = Math.PI / 2;
  g.add(b, spout, lid, h);
  return g;
}

let dotTex: THREE.CanvasTexture | null = null;
function dot(): THREE.CanvasTexture {
  if (!dotTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    dotTex = new THREE.CanvasTexture(c);
  }
  return dotTex;
}

function label(text: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d')!;
  x.font = "800 76px 'Bricolage Grotesque', system-ui, sans-serif";
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 12; x.strokeStyle = 'rgba(10,4,20,.85)';
  x.strokeText(text, 256, 66);
  x.fillStyle = color;
  x.fillText(text, 256, 66);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false }));
  s.scale.set(0.5, 0.125, 1);
  s.renderOrder = 10;
  return s;
}

/** A timed scene: `fn(t)` runs every frame until it returns false, then `end()` cleans up. */
interface Job { t: number; delay: number; fn: (t: number, dt: number) => boolean; end?: () => void }
interface Puff { s: THREE.Sprite; v: THREE.Vector3; t: number; life: number; grow: number; op: number }

const ease = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

export class TeaFx {
  private g = new THREE.Group();
  private row: THREE.Group[] = [];
  private jobs: Job[] = [];
  private puffs: Puff[] = [];
  private ring: THREE.Mesh;
  private kettle = makeKettle();
  private light = new THREE.PointLight(0xffffff, 0, 2.6, 1.6);
  private stream: THREE.Mesh;
  private seen = { last: 0, ev: 0, skip: 0, round: 0, match: '' };
  private busyUntil = 0;
  private overFor = '';
  private time = 0;

  constructor(private ctx: WorldContext, parent: THREE.Object3D, private y: number, private edge: Edge, private rowZ = -0.6) {
    parent.add(this.g);
    this.ring = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: 0xffd37a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.stream = new THREE.Mesh(G.stream, mat(0x7a3d15, { roughness: 0.1, emissive: 0x2a1004, emissiveIntensity: 1 }));
    this.kettle.visible = this.stream.visible = this.ring.visible = false;
    this.g.add(this.ring, this.kettle, this.stream, this.light);
    this.g.visible = false;
  }

  private slot(i: number, n: number): THREE.Vector3 {
    const gap = Math.min(0.19, 1.2 / Math.max(1, n - 1));
    // the front cup (index 0) is on the right, nearest the hand that takes it
    return new THREE.Vector3(((n - 1) / 2 - i) * gap, this.y, this.rowZ);
  }

  /** Call on every state change. */
  sync(st: Tea | null): void {
    this.st = st;
    if (!st || st.phase === 'lobby') { this.clear(); this.g.visible = false; return; }
    this.g.visible = true;
    const fresh = this.seen.match !== st.match;
    if (fresh) {
      this.clear();
      this.seen = { last: st.last?.n ?? 0, ev: st.ev?.n ?? 0, skip: st.skip?.n ?? 0, round: 0, match: st.match };
    }
    const now = this.time;
    if (st.ev && st.ev.n !== this.seen.ev) { this.seen.ev = st.ev.n; this.item(st.ev.id, st.ev.by, st.ev.to, st.ev.bitter, st); }
    if (st.last && st.last.n !== this.seen.last) { this.seen.last = st.last.n; this.drink(st.last.by, st.last.who, st.last.bitter, st.last.dmg); }
    if (st.skip && st.skip.n !== this.seen.skip) { this.seen.skip = st.skip.n; this.pop(st.skip.who, t('tea.stuck'), '#f0a', Math.max(0, this.busyUntil - now)); }
    if (st.round !== this.seen.round) {
      this.seen.round = st.round;
      this.pour(st.cups.length, Math.max(0, this.busyUntil - now));
    } else {
      while (this.row.length > st.cups.length) this.drop(this.row.shift()!);
    }
    // after the match the table is cleared once the last scene has played
    if (st.phase === 'over' && this.overFor !== st.match) {
      this.overFor = st.match;
      this.job(() => { for (const c of this.row) this.drop(c); this.row = []; return false; }, Math.max(0, this.busyUntil - now) + 2.5);
    }
  }

  private clear(): void {
    for (const j of this.jobs) j.end?.();
    this.jobs = [];
    for (const c of this.row) this.g.remove(c);
    this.row = [];
    for (const p of this.puffs) { this.g.remove(p.s); p.s.material.dispose(); }
    this.puffs = [];
    this.kettle.visible = this.stream.visible = this.ring.visible = false;
    this.light.intensity = 0;
  }

  private drop(c: THREE.Group): void { this.g.remove(c); }

  private job(fn: Job['fn'], delay = 0, end?: () => void): void { this.jobs.push({ t: 0, delay, fn, end }); }

  // ---------- scenes ----------

  private pour(n: number, delay: number): void {
    for (const c of this.row) this.drop(c);
    this.row = Array.from({ length: n }, (_, i) => {
      const c = makeCup();
      c.position.copy(this.slot(i, n));
      c.scale.setScalar(0.001);
      c.getObjectByName('tea')!.visible = false;
      this.g.add(c);
      return c;
    });
    const cups = this.row.slice();
    let poured = -1;
    const per = 0.22, T = 0.5 + n * per + 0.4;
    this.busyUntil = Math.max(this.busyUntil, this.time + delay + T);
    // cups pop onto the table one by one, then the kettle walks the row pouring each
    this.job((tt) => {
      cups.forEach((c, i) => c.scale.setScalar(Math.max(0.001, ease((tt - i * 0.05) / 0.25) * (1 + Math.sin(clamp01((tt - i * 0.05) / 0.25) * Math.PI) * 0.15))));
      const k = (tt - 0.45) / per;
      const i = Math.floor(k);
      this.kettle.visible = this.stream.visible = tt > 0.3 && i < n + 1;
      const at = i < n ? cups[Math.max(0, i)].position : cups[n - 1].position;
      const kp = this.kettle.position;
      const target = new THREE.Vector3(at.x - 0.13, this.y + 0.34, at.z);
      if (tt < 0.45) kp.lerpVectors(new THREE.Vector3(target.x - 0.4, this.y + 0.6, at.z), target, ease((tt - 0.3) / 0.15));
      else kp.lerp(target, 0.3);
      this.kettle.rotation.z = -0.55 - Math.sin(tt * 18) * 0.03;
      this.stream.visible = this.kettle.visible && i >= 0 && i < n;
      if (this.stream.visible) {
        const top = kp.y - 0.03, bot = this.y + 0.06;
        this.stream.position.set(at.x, (top + bot) / 2, at.z);
        this.stream.scale.set(1, top - bot, 1);
        const tea = cups[i].getObjectByName('tea')!;
        tea.visible = true;
        tea.position.y = 0.025 + 0.045 * clamp01(k - i);
        if (Math.random() < 0.3) this.puff(at.clone().setY(this.y + 0.09), 0xfff4e0, 0.03, 0.9, 0.25);
      }
      if (i >= 0 && i < n && i !== poured) { poured = i; this.ctx.sfx('pop'); }
      if (tt >= T) { this.kettle.visible = this.stream.visible = false; return false; }
      return true;
    }, delay, () => { this.kettle.visible = this.stream.visible = false; cups.forEach((c) => { c.scale.setScalar(1); const tea = c.getObjectByName('tea')!; tea.visible = true; tea.position.y = 0.07; }); });
  }

  /** Where a seat's cup is held up: in front of your own face for you, above their edge for others. */
  private mouth(seat: number, st: Tea | null): THREE.Vector3 {
    if (st && st.seats[seat]?.id === this.ctx.net.myId) {
      const cam = this.ctx.engine.camera;
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      return this.g.worldToLocal(cam.position.clone().addScaledVector(fwd, 0.95).add(new THREE.Vector3(0, -0.1, 0)));
    }
    return this.edge(seat).multiplyScalar(0.85).setY(this.y + 0.28);
  }

  private st: Tea | null = null;

  private drink(by: number, who: number, bitter: boolean, dmg: number): void {
    const cup = this.row.shift();
    if (!cup) return;
    const start = cup.position.clone();
    const pts = [start];
    const lift = (v: THREE.Vector3) => v.clone().setY(this.y + 0.28);
    // a served cup passes by the server's hand first (not for your own: it would fill the screen)
    if (by !== who && by >= 0 && this.st?.seats[by]?.id !== this.ctx.net.myId) pts.push(lift(this.edge(by).multiplyScalar(0.8)));
    const end = this.mouth(who, this.st);
    pts.push(end);
    const seg = 0.38, travel = (pts.length - 1) * seg, sip = 0.55, show = 1.1;
    const delay = Math.max(0, this.busyUntil - this.time);
    this.busyUntil = this.time + delay + travel + sip + 0.3;
    this.ctx.sfx('whoosh');
    let hit = false;
    this.job((tt) => {
      if (tt < travel) {
        const k = tt / seg, i = Math.min(pts.length - 2, Math.floor(k)), f = ease(k - i);
        cup.position.lerpVectors(pts[i], pts[i + 1], f);
        cup.position.y += Math.sin(f * Math.PI) * 0.12;
        cup.rotation.z = Math.sin(f * Math.PI) * 0.25;
      } else if (tt < travel + sip) {
        const k = (tt - travel) / sip;
        cup.position.copy(end);
        // tip it back towards the drinker, as if sipping
        const out = end.clone().setY(0).normalize();
        cup.rotation.set(-out.z * Math.sin(k * Math.PI) * 0.9, 0, out.x * Math.sin(k * Math.PI) * 0.9);
      } else {
        const k = (tt - travel - sip) / show;
        if (!hit) {
          hit = true;
          const at = end.clone().setY(end.y + 0.08);
          if (bitter) {
            for (let i = 0; i < 18; i++) this.puff(at, i % 3 ? 0x3d5a2a : 0x2a1a3a, 0.08, 1.2, 0.7);
            this.flash(at, 0xff2a55, 5);
            this.label(at, '−' + dmg + ' ♥', '#ff5a7a');
            (cup.getObjectByName('tea') as THREE.Mesh).material = mat(0x24331a, { roughness: 0.2 });
          } else {
            for (let i = 0; i < 12; i++) this.puff(at, 0xffd88a, 0.04, 1.1, 0.6, true);
            this.flash(at, 0xffcc66, 2.5);
            this.label(at, '✓', '#5be3a8');
          }
        }
        cup.position.y = end.y - k * 0.1;
        cup.scale.setScalar(Math.max(0.001, 1 - ease(k)));
        if (k >= 1) { this.g.remove(cup); return false; }
      }
      return true;
    }, delay, () => this.g.remove(cup));
  }

  private item(id: ItemId, by: number, to: number, bitter: boolean | undefined, st: Tea): void {
    const delay = Math.max(0, this.busyUntil - this.time);
    this.busyUntil = this.time + delay + 1.1;
    const front = this.row[0];
    const fp = () => (front ? front.position.clone() : this.slot(0, 1));
    const from = this.edge(by).multiplyScalar(0.85).setY(this.y + 0.02);
    switch (id) {
      case 'lemon':
      case 'sugar': {
        const parts: THREE.Mesh[] = id === 'lemon'
          ? [new THREE.Mesh(G.slice, mat(0xffe14a, { roughness: 0.4, emissive: 0x554400, emissiveIntensity: 0.6 }))]
          : [0, 1, 2].map(() => new THREE.Mesh(G.cube, mat(0xffffff, { roughness: 0.8 })));
        parts.forEach((m) => { m.visible = false; this.g.add(m); });
        this.job((tt) => {
          const p = fp();
          parts.forEach((m, i) => {
            const k = clamp01((tt - i * 0.12) / 0.45);
            m.visible = k > 0 && k < 1;
            m.position.set(p.x + (i - 1) * 0.012, this.y + 0.07 + (1 - k * k) * 0.45, p.z);
            m.rotation.set(tt * 6 + i, tt * 4, 0);
          });
          if (tt > 0.45 && tt - 0.016 <= 0.45) {
            this.splash(p);
            if (id === 'lemon') this.flash(p.setY(this.y + 0.15), 0xffe14a, 2.2);
          }
          return tt < 0.5 + parts.length * 0.12;
        }, delay, () => parts.forEach((m) => this.g.remove(m)));
        break;
      }
      case 'spoon': {
        const spoon = new THREE.Group();
        const sm = mat(0xd0d4dc, { metalness: 0.9, roughness: 0.2 });
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.16, 6), sm);
        stick.position.y = 0.08;
        const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), sm);
        bowl.scale.set(1, 0.5, 1.4);
        spoon.add(stick, bowl);
        this.g.add(spoon);
        this.job((tt) => {
          const p = fp();
          const dip = clamp01(tt / 0.25) - clamp01((tt - 1.0) / 0.25);
          const a = tt * 14;
          spoon.position.set(p.x + Math.cos(a) * 0.022, this.y + 0.04 + (1 - dip) * 0.25, p.z + Math.sin(a) * 0.022);
          spoon.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
          if (front) front.rotation.y = Math.sin(tt * 20) * 0.08 * dip;
          if (Math.random() < 0.25 && dip > 0.5) this.puff(p.setY(this.y + 0.08), 0xfff4e0, 0.02, 0.6, 0.3);
          return tt < 1.25;
        }, delay, () => { this.g.remove(spoon); stick.geometry.dispose(); bowl.geometry.dispose(); if (front) front.rotation.y = 0; });
        this.ctx.sfx('click');
        break;
      }
      case 'saucer': {
        // the front cup is poured onto the saucer, and everyone sees what it was
        const cup = this.row.shift();
        if (!cup) break;
        const a = cup.position.clone();
        const b = a.clone().add(new THREE.Vector3(0, 0.25, -0.35));
        this.job((tt) => {
          const k = ease(tt / 0.6);
          cup.position.lerpVectors(a, b, k);
          cup.rotation.x = -k * 2.2;
          if (tt > 0.55 && tt - 0.016 <= 0.55) {
            const at = b.clone();
            if (bitter) { for (let i = 0; i < 12; i++) this.puff(at, 0x3d5a2a, 0.07, 1, 0.6); this.label(at, t('tea.wasBitter'), '#ff5a7a'); }
            else { for (let i = 0; i < 10; i++) this.puff(at, 0xffd88a, 0.04, 1, 0.5, true); this.label(at, t('tea.wasFine'), '#5be3a8'); }
          }
          cup.scale.setScalar(Math.max(0.001, 1 - clamp01((tt - 0.8) / 0.4)));
          return tt < 1.2;
        }, delay, () => this.g.remove(cup));
        break;
      }
      case 'mint': {
        const at = from.clone().setY(this.y + 0.1);
        this.job((tt) => {
          if (Math.random() < 0.5 && tt < 0.8) this.puff(at, 0x5bd67a, 0.05, 1.2, 0.45, true);
          if (tt > 0.3 && tt - 0.016 <= 0.3) { this.label(at, '+1 ♥', '#5be3a8'); this.flash(at, 0x5bd67a, 2.5); }
          return tt < 1;
        }, delay);
        break;
      }
      case 'honey':
      case 'jam': {
        if (to < 0 || to >= st.seats.length) break;
        const jar = new THREE.Group();
        const body = new THREE.Mesh(G.jar, new THREE.MeshStandardMaterial({ color: id === 'honey' ? 0xf0a01e : 0xb0163a, roughness: 0.15, transparent: true, opacity: 0.85 }));
        body.position.y = 0.04;
        const lid = new THREE.Mesh(G.lid, mat(id === 'honey' ? 0xc9a24a : 0xf3eadb, { roughness: 0.5 }));
        lid.position.y = 0.09;
        jar.add(body, lid);
        this.g.add(jar);
        const dst = this.edge(to).multiplyScalar(0.8).setY(this.y + 0.005);
        const col = id === 'honey' ? 0xffb02e : 0xff2a55;
        this.job((tt) => {
          const k = ease(tt / 0.7);
          jar.position.lerpVectors(from, dst, k);
          jar.position.y += Math.sin(clamp01(tt / 0.7) * Math.PI) * 0.22;
          jar.rotation.y = tt * 5;
          if (tt > 0.7 && tt - 0.016 <= 0.7) {
            this.flash(dst.clone().setY(this.y + 0.15), col, 3);
            this.label(dst.clone().setY(this.y + 0.16), t(('ti.' + id) as 'ti.jam'), id === 'honey' ? '#ffc04a' : '#ff5a7a');
            this.ctx.sfx('bad');
          }
          const out = clamp01((tt - 1.5) / 0.4);
          jar.scale.setScalar(Math.max(0.001, (1 + (tt > 0.7 ? Math.sin(clamp01((tt - 0.7) / 0.3) * Math.PI) * 0.2 : 0)) * (1 - out)));
          return tt < 1.9;
        }, delay, () => { this.g.remove(jar); (body.material as THREE.Material).dispose(); });
        this.ctx.sfx('whoosh');
        break;
      }
    }
  }

  // ---------- small helpers ----------

  private pop(seat: number, text: string, color: string, delay: number): void {
    const at = this.edge(seat).multiplyScalar(0.85).setY(this.y + 0.3);
    this.job(() => { this.label(at, text, color); return false; }, delay);
  }

  private splash(p: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) this.puff(p.clone().setY(this.y + 0.08), 0x9a5a2a, 0.015, 0.5, 0.35);
    this.ctx.sfx('pop');
  }

  private flash(at: THREE.Vector3, color: number, k: number): void {
    this.light.position.copy(at);
    this.light.color.setHex(color);
    this.light.intensity = k;
  }

  private label(at: THREE.Vector3, text: string, color: string): void {
    const s = label(text, color);
    s.position.copy(at);
    this.g.add(s);
    this.job((tt) => {
      s.position.y = at.y + ease(tt / 1.4) * 0.2;
      const sc = 0.9 + Math.sin(clamp01(tt / 0.25) * Math.PI) * 0.35;
      s.scale.set(0.5 * sc, 0.125 * sc, 1);
      s.material.opacity = 1 - clamp01((tt - 1.0) / 0.5);
      return tt < 1.5;
    }, 0, () => { this.g.remove(s); s.material.map?.dispose(); s.material.dispose(); });
  }

  private puff(at: THREE.Vector3, color: number, size: number, life: number, spread: number, sparkle = false): void {
    if (this.puffs.length > 80) return;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), color, transparent: true, depthWrite: false, blending: sparkle ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.position.copy(at);
    s.scale.setScalar(size);
    this.g.add(s);
    const v = new THREE.Vector3((Math.random() - 0.5) * spread, 0.15 + Math.random() * spread * 0.8, (Math.random() - 0.5) * spread);
    this.puffs.push({ s, v, t: 0, life: life * (0.6 + Math.random() * 0.6), grow: sparkle ? 0.4 : 2.5, op: sparkle ? 1 : 0.75 });
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = this.jobs.length - 1; i >= 0; i--) {
      const j = this.jobs[i];
      if (j.delay > 0) { j.delay -= dt; continue; }
      const keep = j.fn(j.t, dt);
      j.t += dt;
      if (!keep) { j.end?.(); this.jobs.splice(i, 1); }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.t += dt;
      const k = p.t / p.life;
      p.s.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(1 - dt * 1.5);
      p.s.scale.multiplyScalar(1 + dt * p.grow);
      p.s.material.opacity = p.op * (1 - k);
      if (k >= 1) { this.g.remove(p.s); p.s.material.dispose(); this.puffs.splice(i, 1); }
    }
    this.light.intensity = Math.max(0, this.light.intensity - dt * 6);
    // the next cup to be drunk glows softly and lines slide into place after a cup leaves
    const n = this.row.length;
    this.row.forEach((c, i) => { if (c.scale.x >= 0.999) c.position.lerp(this.slot(i, n), Math.min(1, dt * 6)); });
    const f = this.row[0];
    this.ring.visible = !!f && f.scale.x > 0.9;
    if (f) {
      this.ring.position.set(f.position.x, this.y + 0.012, f.position.z);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(this.time * 4) * 0.3;
    }
  }

  dispose(): void {
    this.clear();
    this.g.removeFromParent();
    (this.ring.material as THREE.Material).dispose();
  }
}
