/**
 * Player ↔ player interactions: walk up to someone, E opens a short menu (1–6), the other side gets an
 * offer card (Y / N). Accepted → both play a paired animation facing each other, or the asker climbs on the
 * other one's shoulders (mount `sh:<carrierId>`, dismount with Space). «Толкнуть» needs no answer.
 *
 * Net events: `pi.ask {to, k}`, `pi.no {to}`, `pi.go {a, b, k}` (a = asker, b = the one who accepted),
 * `pi.push {to, dx, dz}`. Everyone plays the animations of `pi.go` on the two avatars it names.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import type { Input } from '@/engine/Input';
import { t } from '@/i18n';
import type { NetSession } from '@/net/NetSession';
import type { Hud } from '@/ui/Hud';
import type { Avatar, PairKind } from './Avatar';
import type { Player } from './Player';
import type { Interactable } from './types';

type Kind = 'five' | 'hug' | 'shake' | 'ride' | 'dance' | 'push';
const MENU: Kind[] = ['five', 'hug', 'shake', 'ride', 'dance', 'push'];
/** distance between the two bodies during the animation, and how long both stand still */
const GAP: Record<Exclude<Kind, 'ride' | 'push'>, [number, number]> = { five: [0.8, 1.3], hug: [0.45, 2.6], shake: [0.75, 2.0], dance: [1.3, 7.5] };
/** rider's feet height above the carrier's (sit pose puts the seat 0.48 above), and how far behind the head */
const RIDE_Y = 0.72, RIDE_BACK = 0.18;

interface Go { a: string; b: string; k: Kind }

export class Social {
  private menuFor = '';
  private menuT = 0;
  private asked = new Map<string, number>(); // id → time I asked (ignore late answers)
  /** carrier id while I sit on someone's shoulders */
  riding = '';
  private hold = 0;
  private holdYaw = 0;
  private focusIt: Interactable;
  private focusId = '';

  constructor(private net: NetSession, private player: Player, private hud: Hud, private input: Input, private worldId: () => string | null) {
    this.focusIt = {
      id: 'player', radius: 99, noAim: true, at: new THREE.Vector3(),
      label: () => t('pi.with', { name: net.nameOf(this.focusId) }),
      use: () => this.openMenu(this.focusId),
    };
    net.onEvent('pi.ask', (d, from) => this.onAsk(d as { to: string; k: Kind }, from));
    net.onEvent('pi.no', (d, from) => {
      if ((d as { to: string }).to !== net.myId || !this.asked.has(from)) return;
      this.asked.delete(from);
      hud.toast(t('pi.no', { name: net.nameOf(from) }));
    });
    net.onEvent('pi.go', (d) => this.onGo(d as Go));
    net.onEvent('pi.push', (d, from) => this.onPush(d as { to: string; dx: number; dz: number }, from));
    addEventListener('keydown', (e) => this.key(e), true);
  }

  private avatarOf(id: string): Avatar | null {
    if (id === this.net.myId) return this.player.avatar;
    const w = this.worldId();
    return (w && this.net.others(w).find((o) => o.id === id)?.avatar) || null;
  }
  private rootOf(id: string): THREE.Object3D | null {
    if (id === this.net.myId) return this.player.avatar.root;
    const w = this.worldId();
    return (w && this.net.others(w).find((o) => o.id === id)?.root) || null;
  }

  /** The player in front of me that E would interact with (Game shows it like any interactable). */
  focus(): Interactable | null {
    const w = this.worldId();
    const p = this.player;
    if (!w || !this.net.online || p.mount || p.frozen || this.riding) return null;
    const fwd = p.forward();
    let best = '', bd = 1.9;
    for (const o of this.net.others(w)) {
      if (o.mount) continue;
      const dx = o.root.position.x - p.pos.x, dz = o.root.position.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > bd || Math.abs(o.root.position.y - p.pos.y) > 1) continue;
      if (d > 0.3 && (dx * fwd.x + dz * fwd.z) / d < 0.5) continue;
      bd = d; best = o.id;
    }
    if (!best) return null;
    this.focusId = best;
    this.focusIt.at.copy(this.rootOf(best)!.position).setY(p.pos.y + 1.2);
    return this.focusIt;
  }

  private openMenu(id: string): void {
    this.menuFor = id;
    this.menuT = 6;
    this.hud.status(t('pi.menu'));
    Audio.sfx('ui');
  }
  private closeMenu(): void {
    if (!this.menuFor) return;
    this.menuFor = '';
    this.hud.status('');
  }
  private key(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement) return;
    if (this.input.blocked && !this.menuFor) {
      // offers can be answered from full-screen mini-games too
      if ((e.code === 'KeyY' || e.code === 'KeyN') && this.hud.answer(e.code === 'KeyY')) e.preventDefault();
      return;
    }
    if (e.code === 'KeyY' && this.hud.answer(true)) { e.preventDefault(); return; }
    if (e.code === 'KeyN' && this.hud.answer(false)) { e.preventDefault(); return; }
    if (!this.menuFor) return;
    if (e.code === 'KeyQ' || e.code === 'Escape') { this.closeMenu(); return; }
    const m = /^(Digit|Numpad)([1-6])$/.exec(e.code);
    if (!m) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const k = MENU[Number(m[2]) - 1], to = this.menuFor;
    this.closeMenu();
    this.choose(k, to);
  }

  private choose(k: Kind, to: string): void {
    const p = this.player;
    if (k === 'push') {
      const r = this.rootOf(to);
      if (!r) return;
      const dx = r.position.x - p.pos.x, dz = r.position.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
      p.avatar.pair('push');
      this.net.event('pi.push', { to, dx: +(dx / d).toFixed(3), dz: +(dz / d).toFixed(3) });
      Audio.sfx('whoosh');
      return;
    }
    this.asked.set(to, performance.now());
    this.net.event('pi.ask', { to, k });
    this.hud.toast(t('pi.wait', { name: this.net.nameOf(to) }));
  }

  private onAsk(d: { to: string; k: Kind }, from: string): void {
    if (d.to !== this.net.myId || !MENU.includes(d.k)) return;
    Audio.sfx('chat');
    const what = t(`pi.k.${d.k}` as never);
    this.hud.offer(t('pi.ask', { name: this.net.nameOf(from), what }),
      () => {
        if (this.player.mount || this.riding) { this.hud.toast(t('pi.busy')); this.net.event('pi.no', { to: from }); return; }
        this.net.event('pi.go', { a: from, b: this.net.myId, k: d.k } satisfies Go);
      },
      () => this.net.event('pi.no', { to: from }), 10000);
  }

  private onGo(g: Go): void {
    const me = this.net.myId;
    if (g.a === me) {
      if (!this.asked.has(g.b)) return;
      this.asked.delete(g.b);
    }
    if (g.k === 'ride') {
      if (g.a === me) this.mountOn(g.b);
      return;
    }
    const gap = GAP[g.k as keyof typeof GAP];
    if (!gap) return;
    // everyone animates both avatars; the two players also step into place facing each other
    for (const id of [g.a, g.b]) {
      const av = this.avatarOf(id);
      if (!av) continue;
      if (g.k === 'dance') av.act('dance'); else av.pair(g.k as PairKind);
    }
    if (g.a !== me && g.b !== me) return;
    const other = this.rootOf(g.a === me ? g.b : g.a);
    if (!other) return;
    const p = this.player, o = other.position;
    let dx = p.pos.x - o.x, dz = p.pos.z - o.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    // both move half way: meet in the middle at the right distance
    const mx = (p.pos.x + o.x) / 2, mz = (p.pos.z + o.z) / 2;
    const col = p.world?.collision;
    const tx = mx + dx * gap[0] / 2, tz = mz + dz * gap[0] / 2;
    if (col && !col.blocked(tx, tz, p.pos.y)) { p.pos.x = tx; p.pos.z = tz; }
    p.yaw = Math.atan2(dx, dz); // face the partner (forward is −sin/−cos of yaw)
    this.hold = gap[1];
    this.holdYaw = p.yaw;
    p.frozen = true;
    if (g.k === 'five') setTimeout(() => Audio.sfx('thud'), 550);
  }

  private onPush(d: { to: string; dx: number; dz: number }, from: string): void {
    this.avatarOf(from)?.pair('push');
    if (d.to !== this.net.myId) return;
    this.dismount();
    this.player.shove(d.dx * 6.5, d.dz * 6.5, 2.2);
    Audio.sfx('thud');
  }

  private mountOn(id: string): void {
    this.riding = id;
    this.player.mount = 'sh:' + id;
    this.player.avatar.sit(true);
    this.hud.toast(t('pi.ride'));
  }
  dismount(): void {
    if (!this.riding) return;
    const r = this.rootOf(this.riding);
    this.riding = '';
    const p = this.player;
    p.mount = '';
    p.avatar.sit(false);
    p.avatar.state.pose = null;
    if (r) {
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
      p.pos.set(r.position.x + s * 0.8, r.position.y, r.position.z + c * 0.8);
    }
    p.shove(0, 0, 3);
  }

  /** Jump while riding = get off. Returns true if consumed. */
  action(a: string): boolean {
    if (a === 'jump' && this.riding) { this.dismount(); return true; }
    if (a === 'quit' && this.menuFor) { this.closeMenu(); return true; }
    return false;
  }

  /** Remote riders sit on their carrier's shoulders (NetSession calls this before the world placer). */
  place(mount: string, root: THREE.Object3D): boolean {
    if (!mount.startsWith('sh:')) return false;
    const c = this.rootOf(mount.slice(3));
    if (!c) return false;
    this.seat(c, root.position);
    root.rotation.y = c.rotation.y;
    return true;
  }

  private seat(c: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    const y = c.rotation.y;
    return out.set(c.position.x + Math.sin(y) * RIDE_BACK, c.position.y + RIDE_Y, c.position.z + Math.cos(y) * RIDE_BACK);
  }

  /** Before and after Player.update: keep a rider on the shoulders, release frozen players, carry poses. */
  update(dt: number): void {
    const p = this.player;
    if (this.menuFor && ((this.menuT -= dt) <= 0 || p.mount)) this.closeMenu();
    if (this.hold > 0) {
      this.hold -= dt;
      p.yaw = this.holdYaw;
      if (this.hold <= 0) p.frozen = false;
    }
    if (this.riding) {
      const c = this.rootOf(this.riding);
      const w = this.worldId();
      const gone = !c || !w || !this.net.others(w).some((o) => o.id === this.riding && !o.mount);
      if (gone) this.dismount();
      else {
        this.seat(c, p.pos);
        p.vy = 0;
        p.avatar.root.position.copy(p.pos);
        p.avatar.state.air = false;
        p.avatar.state.speed = 0;
        p.avatar.state.pose = 'ride';
      }
    }
    // carriers: hands up when somebody sits on them
    const w = this.worldId();
    if (!w) return;
    const riders = new Set<string>();
    for (const o of this.net.others(w)) if (o.mount.startsWith('sh:')) riders.add(o.mount.slice(3));
    const mine = p.avatar.state;
    if (riders.has(this.net.myId)) { if (!mine.pose) mine.pose = 'carry'; } else if (mine.pose === 'carry') mine.pose = null;
    for (const o of this.net.others(w)) {
      const st = o.avatar.state;
      if (riders.has(o.id)) { if (!st.pose) st.pose = 'carry'; } else if (st.pose === 'carry') st.pose = null;
      if (o.mount.startsWith('sh:')) st.pose = 'ride';
    }
  }
}
