/**
 * Multiplayer session: roster, host election, pose sync with interpolation,
 * host-authoritative shared state, broadcast events and chat.
 *
 * Offline play uses the same class with no transport, so content code never
 * needs to check whether it is online.
 */
import * as THREE from 'three';
import { NET_HZ } from '@/config';
import { Emitter } from '@/engine/events';
import { Avatar, isEmote, type Emote } from '@/game/Avatar';
import type { NetApi, SharedState } from '@/game/types';
import { r2, type Incoming, type Msg, type PeerInfo, type Pose, type Transport } from './protocol';

interface Remote {
  info: PeerInfo;
  avatar: Avatar;
  world: string;
  buf: { t: number; p: Pose }[];
  mount: string;
  pitch: number;
  gear: string;
}

type Events = {
  peers: PeerInfo[];
  joined: PeerInfo;
  left: PeerInfo;
  chat: { from: string; name: string; text: string };
  status: 'offline' | 'connecting' | 'online' | 'failed';
};

const INTERP_DELAY = 120; // ms

export class NetSession extends Emitter<Events> implements NetApi, SharedState {
  readonly myId = Math.random().toString(36).slice(2, 10);
  private transport: Transport | null = null;
  private peers: PeerInfo[] = [];
  private remotes = new Map<string, Remote>();
  private state = new Map<string, unknown>();
  private stateFns = new Map<string, Set<(v: unknown) => void>>();
  private evFns = new Map<string, Set<(d: unknown, from: string) => void>>();
  private sendT = 0;
  private pendingInfo = new Map<string, Msg>();
  private lastPose = '';
  room = '';
  me: PeerInfo;
  myWorld = '';

  constructor(private scene: THREE.Scene, name: string, outfit: string, look?: string) {
    super();
    this.me = { id: this.myId, name, outfit, look, joinedAt: Date.now() };
  }

  get online(): boolean {
    return !!this.transport;
  }
  get isHost(): boolean {
    if (!this.transport || this.peers.length === 0) return true;
    const host = [...this.peers].sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))[0];
    return host.id === this.myId;
  }
  get roster(): PeerInfo[] {
    return this.peers.length ? this.peers : [this.me];
  }
  private eldest(except: string): string | undefined {
    return this.roster.filter((p) => p.id !== except).sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))[0]?.id;
  }
  hostId(): string {
    return [...this.roster].sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))[0].id;
  }

  async connect(room: string, transport: Transport): Promise<void> {
    // seniority in the room counts from entering it, not from opening the page
    this.me.joinedAt = Date.now();
    this.emit('status', 'connecting');
    this.room = room;
    transport.onMessage((m) => this.onMsg(m));
    transport.onPeers((p) => this.onPeers(p));
    try {
      await transport.connect(room, this.me);
    } catch (e) {
      this.emit('status', 'failed');
      throw e;
    }
    this.transport = transport;
    this.send({ t: 'hello' });
    this.emit('status', 'online');
  }
  disconnect(): void {
    this.transport?.close();
    this.transport = null;
    for (const r of this.remotes.values()) this.removeRemote(r);
    this.remotes.clear();
    this.peers = [];
    this.state.clear(); // a finished session must not leak into the next one
    this.emit('status', 'offline');
    this.emit('peers', this.roster);
  }

  private send(m: Msg): void {
    this.transport?.send(m);
  }

  private onPeers(list: PeerInfo[]): void {
    const before = new Map(this.peers.map((p) => [p.id, p]));
    this.peers = list.some((p) => p.id === this.myId) ? list : [this.me, ...list];
    for (const p of this.peers) if (p.id !== this.myId && !before.has(p.id)) this.emit('joined', p);
    for (const [id, p] of before) if (!this.peers.some((q) => q.id === id)) {
      this.emit('left', p);
      const r = this.remotes.get(id);
      if (r) { this.removeRemote(r); this.remotes.delete(id); }
    }
    this.emit('peers', this.peers);
  }

  private remote(id: string): Remote | null {
    let r = this.remotes.get(id);
    if (r) return r;
    const info = this.peers.find((p) => p.id === id);
    if (!info) return null;
    const avatar = new Avatar(info.outfit, info.name, info.look);
    avatar.root.visible = false;
    this.scene.add(avatar.root);
    r = { info, avatar, world: '', buf: [], mount: '', pitch: 0, gear: '' };
    this.remotes.set(id, r);
    const pend = this.pendingInfo.get(id);
    if (pend) { this.pendingInfo.delete(id); this.onMsg({ from: id, msg: pend }); }
    return r;
  }
  private removeRemote(r: Remote): void {
    this.scene.remove(r.avatar.root);
    r.avatar.dispose();
  }

  private onMsg({ from, msg }: Incoming): void {
    if (from === this.myId) return;
    switch (msg.t) {
      case 'pose': {
        const r = this.remote(from);
        if (!r) return;
        r.world = msg.p[0];
        if ((msg.p[9] ?? '') !== r.mount) { r.mount = msg.p[9] ?? ''; r.avatar.sit(!!r.mount && !/^(web|glide|fall)/.test(r.mount)); r.avatar.state.pose = r.mount.startsWith('web') ? 'swing' : r.mount === 'glide' ? 'glide' : null; }
        r.gear = typeof msg.p[10] === 'string' ? msg.p[10].slice(0, 16) : '';
        r.buf.push({ t: performance.now(), p: msg.p });
        if (r.buf.length > 20) r.buf.shift();
        break;
      }
      case 'hello':
        this.lastPose = '';
        this.send({ t: 'info', o: this.me.outfit, l: this.me.look, p: this.me.pet, u: this.me.uid });
        // the eldest of those who were here answers (clocks differ, so the newcomer may look older)
        if (this.eldest(from) === this.myId) this.send({ t: 'snap', to: from, s: Object.fromEntries(this.state) });
        break;
      case 'snap':
        if (msg.to === this.myId) for (const k in msg.s) this.apply(k, msg.s[k]);
        break;
      case 'set':
        this.apply(msg.k, msg.v);
        break;
      case 'setReq':
        if (this.isHost) { this.apply(msg.k, msg.v); this.send({ t: 'set', k: msg.k, v: msg.v }); }
        break;
      case 'ev':
        this.evFns.get(msg.n)?.forEach((f) => f(msg.d, from));
        break;
      case 'chat': {
        const r = this.remote(from);
        const name = r?.info.name ?? '?';
        r?.avatar.say(msg.text, 5);
        this.emit('chat', { from, name, text: msg.text });
        break;
      }
      case 'emote':
        if (isEmote(msg.e)) this.remote(from)?.avatar.emote(msg.e);
        break;
      case 'outfit': {
        const r = this.remote(from);
        if (r) { r.info.outfit = msg.o; r.avatar.setOutfit(msg.o); }
        break;
      }
      case 'info': {
        const r = this.remote(from);
        if (!r) { this.pendingInfo.set(from, msg); break; }
        if (typeof msg.o === 'string' && msg.o !== r.info.outfit) { r.info.outfit = msg.o; r.avatar.setOutfit(msg.o); }
        if (typeof msg.l === 'string' && msg.l !== r.info.look) { r.info.look = msg.l.slice(0, 24); r.avatar.setLook(r.info.look); }
        if (typeof msg.p === 'string') r.info.pet = msg.p.slice(0, 40);
        if (typeof msg.u === 'string') r.info.uid = msg.u.slice(0, 40);
        break;
      }
      case 'pet': {
        const r = this.remote(from);
        if (r && typeof msg.p === 'string') r.info.pet = msg.p.slice(0, 40);
        break;
      }
      case 'uid': {
        const r = this.remote(from);
        if (r && typeof msg.u === 'string') r.info.uid = msg.u.slice(0, 40);
        break;
      }
      case 'look': {
        const r = this.remote(from);
        if (r && typeof msg.l === 'string') { r.info.look = msg.l.slice(0, 24); r.avatar.setLook(r.info.look); }
        break;
      }
    }
  }

  // ---- SharedState ----
  get<T>(key: string, def: T): T {
    return this.state.has(key) ? (this.state.get(key) as T) : def;
  }
  set(key: string, v: unknown): void {
    this.apply(key, v);
    if (!this.transport) return;
    this.send(this.isHost ? { t: 'set', k: key, v } : { t: 'setReq', k: key, v });
  }
  watch(key: string, fn: (v: unknown) => void): () => void {
    let s = this.stateFns.get(key);
    if (!s) this.stateFns.set(key, (s = new Set()));
    s.add(fn);
    return () => s!.delete(fn);
  }
  private apply(k: string, v: unknown): void {
    this.state.set(k, v);
    this.stateFns.get(k)?.forEach((f) => f(v));
  }

  // ---- NetApi ----
  event(name: string, data?: unknown): void {
    this.evFns.get(name)?.forEach((f) => f(data, this.myId));
    this.send({ t: 'ev', n: name, d: data });
  }
  onEvent(name: string, fn: (data: unknown, from: string) => void): () => void {
    let s = this.evFns.get(name);
    if (!s) this.evFns.set(name, (s = new Set()));
    s.add(fn);
    return () => s!.delete(fn);
  }
  nameOf(id: string): string {
    if (id === this.myId) return this.me.name;
    return this.remotes.get(id)?.info.name ?? this.peers.find((p) => p.id === id)?.name ?? '?';
  }
  playersIn(world: string): string[] {
    const ids = [...this.remotes.values()].filter((r) => r.world === world).map((r) => r.info.id);
    return this.myWorld === world ? [this.myId, ...ids] : ids;
  }

  others(world: string): { id: string; root: THREE.Object3D; mount: string; pitch: number; gear: string; avatar: Avatar }[] {
    return [...this.remotes.values()].filter((r) => r.world === world && r.buf.length).map((r) => ({ id: r.info.id, root: r.avatar.root, mount: r.mount, pitch: r.pitch, gear: r.gear, avatar: r.avatar }));
  }
  /** Core hook before the world placer (players riding on shoulders); true = placed. */
  prePlace: ((mount: string, root: THREE.Object3D) => boolean) | null = null;
  /** World hook that places remote avatars after interpolation (passenger seats, vehicle tilt). */
  placer: ((id: string, mount: string, root: THREE.Object3D, pitch: number) => void) | null = null;
  setPlacer(fn: ((id: string, mount: string, root: THREE.Object3D, pitch: number) => void) | null): void {
    this.placer = fn;
  }
  remoteRoots(world: string, mount?: string): THREE.Object3D[] {
    return [...this.remotes.values()].filter((r) => r.world === world && (mount === undefined || r.mount === mount)).map((r) => r.avatar.root);
  }
  chat(text: string): void {
    text = text.trim().slice(0, 140);
    if (!text) return;
    this.send({ t: 'chat', text });
    this.emit('chat', { from: this.myId, name: this.me.name, text });
  }
  emote(e: Emote): void {
    this.send({ t: 'emote', e });
  }
  setOutfit(o: string): void {
    this.me.outfit = o;
    this.send({ t: 'outfit', o });
  }
  setLook(l: string): void {
    this.me.look = l;
    this.send({ t: 'look', l });
  }
  setPet(p: string): void {
    this.me.pet = p;
    this.send({ t: 'pet', p });
  }
  setUid(u: string): void {
    this.me.uid = u;
    this.send({ t: 'uid', u });
  }
  petOf(id: string): string {
    if (id === this.myId) return this.me.pet ?? '';
    return this.remotes.get(id)?.info.pet ?? this.peers.find((p) => p.id === id)?.pet ?? '';
  }
  lookOf(id: string): { outfit: string; look?: string } {
    const i = id === this.myId ? this.me : this.remotes.get(id)?.info ?? this.peers.find((p) => p.id === id);
    return { outfit: i?.outfit || 'default', look: i?.look };
  }
  /** Account id of a player (self-declared), '' for guests. */
  uidOf(id: string): string {
    if (id === this.myId) return this.me.uid ?? '';
    return this.remotes.get(id)?.info.uid ?? this.peers.find((p) => p.id === id)?.uid ?? '';
  }
  /** Clear world-scoped shared state on world change is NOT done: state is per session. */

  /** Pose send rate: NET_HZ for small sessions, down to 6 Hz with 8 players. */
  private hz(): number {
    return Math.max(6, Math.min(NET_HZ, 48 / (this.remotes.size + 1)));
  }
  /** Call every frame with the local pose. */
  update(dt: number, pose: Pose, camPos?: THREE.Vector3): void {
    this.myWorld = pose[0];
    if (this.transport) {
      this.sendT -= dt;
      const key = pose.map((v) => (typeof v === 'number' ? r2(v) : v)).join(',');
      // Adaptive rate: free Supabase allows ~100 msg/s for the whole project, so the
      // more people online the rarer each one sends. Idle players only keep-alive every 3 s.
      if (this.sendT <= 0 && (key !== this.lastPose || this.sendT < -3)) {
        this.sendT = 1 / this.hz();
        this.lastPose = key;
        this.send({ t: 'pose', p: pose.map((v) => (typeof v === 'number' ? r2(v) : v)) as Pose });
      }
    }
    const now = performance.now() - Math.max(INTERP_DELAY, 2000 / this.hz());
    for (const r of this.remotes.values()) {
      const vis = r.world === this.myWorld && r.buf.length > 0;
      r.avatar.root.visible = vis;
      if (!vis) continue;
      // find the two snapshots around `now`
      let a = r.buf[0], b = r.buf[r.buf.length - 1];
      for (let i = 0; i < r.buf.length - 1; i++) if (r.buf[i].t <= now && r.buf[i + 1].t >= now) { a = r.buf[i]; b = r.buf[i + 1]; break; }
      const k = b.t === a.t ? 1 : THREE.MathUtils.clamp((now - a.t) / (b.t - a.t), 0, 1);
      const L = THREE.MathUtils.lerp;
      const root = r.avatar.root;
      root.position.set(L(a.p[1], b.p[1], k), L(a.p[2], b.p[2], k), L(a.p[3], b.p[3], k));
      let dy = b.p[4] - a.p[4];
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      root.rotation.y = a.p[4] + dy * k;
      r.pitch = L(a.p[5], b.p[5], k);
      const st = r.avatar.state;
      st.speed = L(a.p[6], b.p[6], k);
      st.air = !!b.p[7];
      st.flip = b.p[8];
      st.aim = r.gear && !r.mount ? r.pitch : null;
      if (!this.prePlace?.(r.mount, root)) this.placer?.(r.info.id, r.mount, root, r.pitch);
      r.avatar.update(dt);
      // don't render a head right inside the camera
      if (camPos && Math.hypot(root.position.x - camPos.x, root.position.z - camPos.z) < 0.3 && Math.abs(root.position.y + 1.6 - camPos.y) < 0.6) root.visible = false;
    }
  }
}
