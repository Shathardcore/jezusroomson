/**
 * Playing together: one lobby for every game (mini-games, tables, races, arena, workshop levels).
 *
 * The one who starts it hosts a lobby: picks options, invites people from the room (any world). Whoever accepts is
 * teleported to the game's place and lands in the same lobby panel (ui/lobby.ts). Everyone presses «Готов»;
 * once all who came are ready it starts by itself: title card, countdown, and every participant's game is
 * launched in the same moment. «Ещё раз» after a match brings the same people into a new lobby.
 *
 * Launch: games from `game/games.ts` with a `run` are started from there; games owned by a world register
 * `events.on(kind, fn)`. Both get the same `EvStart`, on every machine, the host's included.
 *
 * Net events: `ev.inv {lb,to[]}`, `ev.st {id,s}` (my status), `ev.lb` (the whole lobby, from its host only),
 * `ev.go EvStart` (in = seconds from receipt to the start), `ev.x {id}` (closed).
 */
import { Audio } from '@/engine/Audio';
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import type { NetSession } from '@/net/NetSession';
import type { Hud } from '@/ui/Hud';
import { hubPanel, lobbyPanel } from '@/ui/lobby';
import { gameDef, type GameData, type OptVal } from './games';
import { Session } from './session';
import type { Player } from './Player';
import type { World, WorldContext } from './types';

export interface EvSpec {
  /** game id (game/games.ts) or an activity of a world, e.g. 'race.lvl' */
  kind: string;
  /** shown on invites and the intro card (already translated) */
  title: string;
  /** payload every participant gets: `GameData` for registry games */
  data?: unknown;
  world: string;
  /** where guests appear (spread around it) */
  spot: World['spawn'];
  /** intro length before the start, s (default 5; the last 3 are the countdown) */
  intro?: number;
}
export interface EvStart { id: string; kind: string; host: string; players: string[]; in: number; title: string; data?: unknown }

/** inv = invited, way = travelling, here = in the lobby, rdy = ready, no = declined / left */
export type St = 'inv' | 'way' | 'here' | 'rdy' | 'no';
export interface LobbyState { id: string; host: string; spec: EvSpec; m: Record<string, St>; /** everyone's own choice (`GameDef.own`: team…) */ p: Record<string, OptVal>; v: number }

export interface EventsApi {
  /**
   * A game's place in the world was used: its lobby opens (settings, invites, «play alone»), also for one player
   * offline. `solo(e)`: what «play alone» does here (default: the game itself); `cancel`: closed without a start.
   */
  play(kind: string, o?: Record<string, OptVal>, solo?: (e: EvStart) => void, cancel?: () => void): void;
  /** Lobby for an activity that is not in games.ts; resolves for the host when it starts (null = cancelled). */
  gather(spec: EvSpec): Promise<EvStart | null>;
  /** «Ещё раз»: a new lobby with the people of the last match (joins theirs if somebody was faster). */
  again(): void;
  /** Invite everyone to come here (no game): accepters are brought to `spot` in `world`. */
  call(title: string, world: string, spot: World['spawn']): number;
  on(kind: string, fn: (e: EvStart) => void): () => void;
  /** I was brought to `kind`'s place (index = spread slot): put me in a car, on the pad… */
  arrive(kind: string, fn: (index: number, data?: unknown) => void): () => void;
  /** I am taken away to another game: end what this place was running for me (a race). */
  onAway(fn: () => void): () => void;
  /** the match I am in right now (intro or running), cleared by `done()` */
  readonly current: EvStart | null;
  done(): void;
}

const INV_T = 25000, WAY_T = 60000;

export class Events implements EventsApi {
  current: EvStart | null = null;
  /** the lobby I host or sit in */
  lobby: LobbyState | null = null;
  /** redraws the open lobby panel */
  onLobby: () => void = () => {};
  /** Set by the core: something ended in a session with people (open the games hub again in online mode). */
  onIdle: () => void = () => {};
  /** Set by the core: is the player free (hub open, not in a game)? Then invites are accepted at once online. */
  isIdle: () => boolean = () => false;
  /** Set by the core: the world is up and I can be taken somewhere. */
  isReady: () => boolean = () => true;
  /** Set by the core: turn a single-player session into a room (for «Позвать друзей»). */
  openRoom: () => Promise<boolean> = () => Promise.resolve(false);
  /** Set by the core: invite link of the room (null offline). */
  link: () => string | null = () => null;
  /** the lobby was opened from the list of games (not at the game's place): another one can be picked */
  fromHub = false;
  /** whoever enters the room while my lobby is open is invited at once (I gave them the link here) */
  private callAll = false;
  /** when I entered the room: a guest who came by a link goes straight to the game they were called to */
  private enteredAt = -1e9;
  private cancel: (() => void) | null = null;
  private starts = new Map<string, Set<(e: EvStart) => void>>();
  private arrivals = new Map<string, Set<(i: number, data?: unknown) => void>>();
  /** a start that came while the activity was not registered yet (world still loading) */
  private pendingGo: { e: EvStart; at: number } | null = null;
  private introEl: HTMLElement | null = null;
  private since = new Map<string, number>();
  private readyAt = 0;
  private sentAt = 0;
  private resolve: ((e: EvStart | null) => void) | null = null;
  private solo: ((e: EvStart) => void) | null = null;
  private last: { spec: EvSpec; players: string[] } | null = null;
  private offer: { lb: LobbyState; from: string; close: () => void } | null = null;
  private closePanel: (() => void) | null = null;
  private moving = 0;

  constructor(
    private ctx: WorldContext,
    private net: NetSession,
    private hud: Hud,
    private player: Player,
    private worldId: () => string | null,
    private goTo: (w: string, sp?: World['spawn']) => Promise<void>,
    private stopGame: () => void,
  ) {
    net.onEvent('ev.inv', (d, from) => this.onInvite(d as { lb: LobbyState; to: string[]; come?: 1 }, from));
    net.onEvent('ev.st', (d, from) => this.onStatus(d as { id: string; s: St; p?: OptVal }, from));
    net.onEvent('ev.lb', (d, from) => this.onState(d as LobbyState, from));
    net.onEvent('ev.go', (d, from) => this.onGo(d as EvStart, from));
    net.onEvent('ev.x', (d, from) => {
      const id = (d as { id: string }).id;
      if (this.offer?.lb.id === id) { this.offer.close(); this.offer = null; }
      if (this.lobby?.id === id && this.lobby.host === from && from !== net.myId) this.drop(t('ev.cancelled', { name: net.nameOf(from) }));
    });
    net.on('status', (s) => { if (s === 'online') this.enteredAt = Date.now(); });
    net.on('joined', (p) => {
      if (this.callAll && this.lobby && this.isHost) setTimeout(() => { if (this.callAll && this.lobby) this.invite([p.id]); }, 1500);
    });
    net.on('left', (p) => {
      if (this.lobby && this.lobby.host === p.id && p.id !== net.myId) this.drop(t('ev.cancelled', { name: p.name }));
    });
    setInterval(() => this.tick(), 400);
  }

  on(kind: string, fn: (e: EvStart) => void): () => void {
    let s = this.starts.get(kind);
    if (!s) this.starts.set(kind, (s = new Set()));
    s.add(fn);
    // the start may have come while this world was loading
    const p = this.pendingGo;
    if (p && p.e.kind === kind) {
      const left = p.e.in - (performance.now() - p.at) / 1000;
      this.pendingGo = null;
      if (left > -1) fn({ ...p.e, in: Math.max(0, left) });
    }
    return () => s!.delete(fn);
  }
  arrive(kind: string, fn: (index: number, data?: unknown) => void): () => void {
    let s = this.arrivals.get(kind);
    if (!s) this.arrivals.set(kind, (s = new Set()));
    s.add(fn);
    return () => s!.delete(fn);
  }
  private away = new Set<() => void>();
  onAway(fn: () => void): () => void { this.away.add(fn); return () => this.away.delete(fn); }
  /** Drop whatever I am playing: a new lobby takes over. */
  private stopAll(): void { this.stopGame(); this.current = null; for (const f of this.away) f(); }
  done(): void {
    if (!this.current) return;
    this.current = null;
    this.onIdle();
    this.offerBack();
  }
  /** Where I was before somebody's game took me away (story co-op: offered as a way back afterwards). */
  private home: { world: string; spot: World['spawn'] } | null = null;
  private remember(): void {
    const w = this.worldId(), p = this.player;
    if (!this.home && w) this.home = { world: w, spot: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw } };
  }
  private offerBack(): void {
    const h = this.home;
    if (!h || Session.mode === 'online') { this.home = null; return; }
    setTimeout(() => {
      if (this.current || this.lobby) return;
      this.home = null;
      const p = this.player.pos;
      if (h.world === this.worldId() && Math.hypot(p.x - h.spot.x, p.z - h.spot.z) < 6) return;
      this.hud.offer(t('ev.back'), () => void this.goTo(h.world, h.spot), () => {}, 15000);
    }, 1500);
  }

  get others(): { id: string; name: string }[] {
    return this.net.online ? this.net.roster.filter((p) => p.id !== this.net.myId) : [];
  }
  get isHost(): boolean { return this.lobby?.host === this.net.myId; }

  // ---------------------------------------------------------------- opening a lobby
  /** Spec of a registry game with these options, starting where I stand if the game has no place of its own. */
  specOf(kind: string, o: Record<string, OptVal> = {}): EvSpec {
    const g = gameDef(kind)!, p = this.player.pos;
    const was = Save.get<Record<string, OptVal>>('lb.' + kind, {});
    const opts = Object.fromEntries((g.opts ?? []).map((q) => {
      const v = was[q.id], ok = v !== undefined && !q.off?.(v) && (q.range ? +v >= q.range.min && +v <= q.range.max : q.vals.some(([x]) => x === v));
      return [q.id, o[q.id] ?? (ok ? v : q.def)];
    }));
    return {
      kind, title: t(g.name), data: { o: opts, seed: (Math.random() * 1e9) | 0 } satisfies GameData,
      world: g.world ?? this.worldId() ?? 'room',
      spot: g.spot ?? (g.world ? { x: NaN, z: NaN, yaw: 0 } : { x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.y.toFixed(2), yaw: +this.player.yaw.toFixed(2) }),
    };
  }
  play(kind: string, o?: Record<string, OptVal>, solo?: (e: EvStart) => void, cancel?: () => void): void {
    this.fromHub = false;
    this.open(this.specOf(kind, o), [], solo ?? null, null, false);
    this.cancel = cancel ?? null;
  }
  /** Remember the settings of a game for the next time (never a wager). */
  private keep(spec: EvSpec): void {
    const o = (spec.data as GameData | undefined)?.o;
    if (!gameDef(spec.kind) || !o) return;
    const { stake: _, ...rest } = o;
    Save.set('lb.' + spec.kind, rest);
  }
  /** «Позвать друзей» in a lobby opened offline: make a room right here, everyone who enters is invited. */
  async callFriends(): Promise<void> {
    this.callAll = true;
    if (!this.net.online) await this.openRoom();
    this.push();
  }
  /** Host a game for these people (`null` = everyone in the room). */
  host(kind: string, o?: Record<string, OptVal>, invite: string[] | null = null): void {
    this.fromHub = true;
    this.open(this.specOf(kind, o), invite ?? this.others.map((p) => p.id), null);
  }
  gather(spec: EvSpec): Promise<EvStart | null> {
    this.fromHub = false;
    return new Promise((res) => this.open(spec, [], null, res, false));
  }
  private alone(spec: EvSpec): EvStart {
    return { id: this.newId(), kind: spec.kind, host: this.net.myId, players: [this.net.myId], in: 0, title: spec.title, data: spec.data };
  }
  private newId(): string { return this.net.myId + '.' + Date.now().toString(36); }

  private open(spec: EvSpec, invite: string[], solo: ((e: EvStart) => void) | null, resolve: typeof this.resolve = null, go = true): void {
    this.leave();
    this.stopAll();
    this.solo = solo;
    this.resolve = resolve;
    this.readyAt = 0;
    this.cancel = null;
    this.callAll = this.net.online;
    this.since.clear();
    this.lobby = { id: this.newId(), host: this.net.myId, spec, m: { [this.net.myId]: 'here' }, p: {}, v: 0 };
    this.show();
    if (invite.length) this.invite(invite);
    // the host goes to the game's place too (a hub start can happen from anywhere)
    if (go && gameDef(spec.kind)) void this.travel(spec, 0, true);
  }
  /** Host: change options or the game itself; everyone is moved if the place changed, and has to confirm again. */
  change(kind: string, o: Record<string, OptVal>): void {
    const lb = this.lobby;
    if (!lb || !this.isHost) return;
    const old = lb.spec, seed = (old.data as GameData | undefined)?.seed;
    lb.spec = this.specOf(kind, o);
    if (seed) (lb.spec.data as GameData).seed = seed;
    for (const id in lb.m) if (lb.m[id] === 'rdy') lb.m[id] = 'here';
    this.push();
    if (this.placeKey(old) !== this.placeKey(lb.spec)) void this.travel(lb.spec, 0, true);
  }
  invite(ids: string[]): void {
    const lb = this.lobby;
    if (!lb || !this.isHost) return;
    const to = ids.filter((i) => i !== this.net.myId && !['rdy', 'way', 'here'].includes(lb.m[i]));
    if (!to.length) return;
    for (const i of to) { lb.m[i] = 'inv'; this.since.set(i, Date.now()); }
    this.net.event('ev.inv', { lb, to });
    Audio.sfx('ui');
    this.push();
  }
  /** «Готов» / «Не готов». */
  ready(on: boolean): void {
    const lb = this.lobby;
    if (!lb) return;
    lb.m[this.net.myId] = on ? 'rdy' : 'here';
    Audio.sfx(on ? 'join' : 'ui');
    if (this.isHost) this.push(); else { this.net.event('ev.st', { id: lb.id, s: lb.m[this.net.myId] }); this.onLobby(); }
  }
  /** My own choice (team…). */
  choose(v: OptVal): void {
    const lb = this.lobby;
    if (!lb) return;
    lb.p[this.net.myId] = v;
    if (this.isHost) this.push(); else { this.net.event('ev.st', { id: lb.id, s: lb.m[this.net.myId], p: v }); this.onLobby(); }
  }
  /** «Отмена» / «Выйти» pressed. */
  quit(): void { this.leave(); this.onIdle(); this.offerBack(); }
  /** Host: play now with whoever is here. */
  startNow(): void {
    const lb = this.lobby;
    if (!lb || !this.isHost || this.lack() > 0) return;
    const players = Object.keys(lb.m).filter((i) => i === this.net.myId || lb.m[i] === 'rdy' || lb.m[i] === 'here');
    if (players.length < 2) { this.playAlone(); return; }
    this.keep(lb.spec);
    this.cancel = null;
    const e: EvStart = { id: lb.id, kind: lb.spec.kind, host: lb.host, players, in: lb.spec.intro ?? 5, title: lb.spec.title, data: gameDef(lb.spec.kind) ? { ...(lb.spec.data as GameData), p: lb.p } : lb.spec.data };
    this.net.event('ev.go', e); // fires locally too; repeated once, in case somebody's packet got lost
    setTimeout(() => this.net.event('ev.go', { ...e, in: e.in - 0.6 }), 600);
  }
  /** Host with nobody to wait for: the usual single game. */
  playAlone(): void {
    const lb = this.lobby, solo = this.solo, res = this.resolve;
    if (!lb) return;
    this.resolve = null;
    this.net.event('ev.x', { id: lb.id });
    this.keep(lb.spec);
    this.cancel = null;
    this.lobby = null;
    this.hide();
    const e = this.alone(lb.spec);
    if (gameDef(e.kind)) e.data = { ...(e.data as GameData), p: lb.p };
    this.last = { spec: lb.spec, players: [this.net.myId] };
    if (res) res(e); else if (solo) solo(e); else this.launch(e);
  }
  /** How many more people the game needs to start at all. */
  lack(): number {
    const lb = this.lobby;
    if (!lb) return 0;
    const n = Object.keys(lb.m).filter((i) => lb.m[i] === 'rdy' || lb.m[i] === 'here').length;
    return Math.max(0, (gameDef(lb.spec.kind)?.min ?? 1) - n);
  }
  max(): number { return gameDef(this.lobby?.spec.kind ?? '')?.max ?? 8; }
  /** Leave the lobby I'm in (the host closes it). */
  leave(): void {
    const lb = this.lobby;
    if (!lb) return;
    this.lobby = null;
    if (lb.host === this.net.myId) this.net.event('ev.x', { id: lb.id });
    else this.net.event('ev.st', { id: lb.id, s: 'no' });
    this.hide();
    const r = this.resolve;
    this.resolve = null;
    r?.(null);
    const c = this.cancel;
    this.cancel = null;
    c?.();
  }
  private drop(why: string): void {
    this.lobby = null;
    this.hide();
    this.hud.toast(why);
    this.onIdle();
  }

  again(): void {
    this.stopAll();
    const l = this.last;
    if (!l) return;
    if (this.offer && this.offer.lb.spec.kind === l.spec.kind) { const o = this.offer; o.close(); this.offer = null; void this.accept(o.lb, o.from); return; }
    if (this.lobby) return;
    const spec = { ...l.spec };
    if (gameDef(spec.kind)) spec.data = { ...(spec.data as GameData), seed: (Math.random() * 1e9) | 0 };
    const back = l.players.filter((i) => i !== this.net.myId && this.net.roster.some((p) => p.id === i));
    if (!this.others.length) { this.launch(this.alone(spec)); return; }
    this.open(spec, back, null);
  }
  /** Can «Ещё раз» bring people back (the last match had company that is still online)? */
  get hasCompany(): boolean { return !!this.last && this.last.players.length > 1; }

  call(title: string, world: string, spot: World['spawn']): number {
    const net = this.net, to = this.others.filter((p) => !net.playersIn(world).includes(p.id)).map((p) => p.id);
    if (to.length) net.event('ev.inv', { lb: { id: this.newId(), host: net.myId, spec: { kind: 'come', title, world, spot }, m: {}, p: {}, v: 0 } satisfies LobbyState, to, come: 1 });
    return to.length;
  }

  // ---------------------------------------------------------------- host bookkeeping
  private push(): void {
    const lb = this.lobby;
    if (!lb || !this.isHost) return;
    lb.v++;
    this.sentAt = Date.now();
    this.net.event('ev.lb', lb);
    this.onLobby();
  }
  private tick(): void {
    const lb = this.lobby;
    if (!lb || !this.isHost) return;
    const now = Date.now(), here = new Set(this.net.roster.map((p) => p.id));
    let ch = false;
    for (const id in lb.m) {
      if (id === lb.host) continue;
      const s = lb.m[id], age = now - (this.since.get(id) ?? now);
      if (!here.has(id)) { delete lb.m[id]; ch = true; } else if ((s === 'inv' && age > INV_T) || (s === 'way' && age > WAY_T)) { lb.m[id] = 'no'; ch = true; }
    }
    if (ch || now - this.sentAt > 3000) this.push();
    // everybody who came is ready → go (a second of grace, so a last «не готов» still counts)
    const st = Object.entries(lb.m).filter(([, s]) => s !== 'no').map(([, s]) => s);
    const all = st.length > 1 && st.every((s) => s === 'rdy') && !this.lack() && !this.moving;
    if (!all) this.readyAt = 0;
    else if (!this.readyAt) this.readyAt = now;
    else if (now - this.readyAt > 700) { this.readyAt = 0; this.startNow(); }
  }
  private onStatus(d: { id: string; s: St; p?: OptVal }, from: string): void {
    const lb = this.lobby;
    if (!lb || lb.id !== d.id || !this.isHost || from === lb.host) return;
    const taken = Object.keys(lb.m).filter((i) => i !== from && ['way', 'here', 'rdy'].includes(lb.m[i])).length;
    if (d.s === 'way' && taken >= this.max()) lb.m[from] = 'no'; else lb.m[from] = d.s;
    if (d.p !== undefined) lb.p[from] = d.p;
    this.since.set(from, Date.now());
    if (d.s === 'here' && d.p === undefined) Audio.sfx('join');
    this.push();
  }

  // ---------------------------------------------------------------- guest
  private onInvite(d: { lb: LobbyState; to: string[]; come?: 1 }, from: string, tries = 0): void {
    const me = this.net.myId;
    if (from === me || !d.to.includes(me)) return;
    // still loading in: answer when the world is up
    if (!this.isReady()) { if (tries < 40) setTimeout(() => this.onInvite(d, from, tries + 1), 400); return; }
    if (d.come) {
      Audio.sfx('chat');
      const s = d.lb.spec;
      this.hud.offer(t('ev.invited', { name: this.net.nameOf(from), what: s.title }), () => void this.travel(s, this.slot()), () => {}, 20000);
      return;
    }
    // both pressed «Ещё раз» at once: the smaller id hosts, the other joins
    const mine = this.lobby;
    const twin = !!mine && this.isHost && mine.spec.kind === d.lb.spec.kind && !Object.entries(mine.m).some(([i, s]) => i !== me && ['way', 'here', 'rdy'].includes(s));
    if (twin && from > me && d.lb.m[me] !== undefined && mine!.m[from] === 'inv') return;
    if (twin || (!this.lobby && !this.current && this.isIdle() && (Session.mode === 'online' || Date.now() - this.enteredAt < 15000))) { void this.accept(d.lb, from); return; }
    if (this.lobby && !twin && this.lobby.id !== d.lb.id && Object.keys(this.lobby.m).length > 1) { this.net.event('ev.st', { id: d.lb.id, s: 'no' }); return; }
    this.offer?.close();
    Audio.sfx('chat');
    const o = {
      lb: d.lb, from,
      close: this.hud.offer(t('ev.invited', { name: this.net.nameOf(from), what: d.lb.spec.title }),
        () => { if (this.offer === o) this.offer = null; void this.accept(d.lb, from); },
        () => { if (this.offer === o) this.offer = null; this.net.event('ev.st', { id: d.lb.id, s: 'no' }); }, INV_T - 2000),
    };
    this.offer = o;
  }
  private slot(): number { return Math.abs(hash(this.net.myId)) % 6; }

  private async accept(lb: LobbyState, from: string): Promise<void> {
    if (this.lobby) this.leave();
    this.stopAll();
    this.remember();
    this.lobby = { ...lb, host: from, m: { ...lb.m, [this.net.myId]: 'way' } };
    this.net.event('ev.st', { id: lb.id, s: 'way' });
    await this.arriveAt(lb.id);
  }
  /** Go to the lobby's place, then report «here» (again after the host switched to another game). */
  private async arriveAt(id: string): Promise<void> {
    if (!this.lobby) return;
    await this.travel(this.lobby.spec, this.slot());
    const lb = this.lobby;
    if (lb?.id !== id) return;
    lb.m[this.net.myId] = 'here';
    this.net.event('ev.st', { id, s: 'here' });
    this.show();
  }
  private placeKey(s: EvSpec): string { const d = s.data as GameData | undefined; return [s.kind, s.world, s.spot.x, s.spot.z, d?.o?.tr ?? ''].join(); }

  /** The host's word on the lobby. */
  private onState(d: LobbyState, from: string): void {
    const lb = this.lobby, me = this.net.myId;
    if (!lb || from === me || lb.id !== d.id || lb.host !== from || d.v < lb.v) return;
    const mine = lb.m[me], moved = this.placeKey(lb.spec) !== this.placeKey(d.spec), other = JSON.stringify(lb.spec) !== JSON.stringify(d.spec);
    this.lobby = { ...d, m: { ...d.m, [me]: other && mine === 'rdy' ? 'here' : mine } };
    // my own status travels separately: repeat it if the host has an older one
    if (d.m[me] !== this.lobby.m[me]) {
      if (d.m[me] === 'no') { this.drop(t(Object.values(d.m).filter((s) => s !== 'no' && s !== 'inv').length >= this.max() ? 'ev.full' : 'ev.missed')); return; }
      this.net.event('ev.st', { id: d.id, s: this.lobby.m[me] });
    }
    if (moved && mine !== 'way') { this.lobby.m[me] = 'way'; this.net.event('ev.st', { id: d.id, s: 'way' }); void this.arriveAt(d.id); }
    this.onLobby();
  }

  /** Teleport to a game's place; the world's `arrive` hook does the rest. NaN spot = the world decides. */
  private async travel(s: EvSpec, i: number, host = false): Promise<void> {
    this.moving++;
    try {
      const def = !Number.isFinite(s.spot.x), a = (i / 6) * Math.PI * 2, r = host ? 0 : 1.1;
      const sp = def ? undefined : { ...s.spot, x: s.spot.x + Math.cos(a) * r, z: s.spot.z + Math.sin(a) * r };
      // riding something here: rebuild the place, that is the clean way out of any vehicle
      const near = this.worldId() === s.world && (host || !this.player.mount);
      if (!near) {
        await this.goTo(s.world, sp);
        // another switch was under way: try again when it is over
        for (let k = 0; k < 15 && this.worldId() !== s.world; k++) { await new Promise((ok) => setTimeout(ok, 400)); await this.goTo(s.world, sp); }
      }
      else if (sp && !(host && !gameDef(s.kind)?.world)) {
        const p = this.player, col = p.world?.collision;
        const free = !col || !col.blocked(sp.x, sp.z, sp.y ?? 0);
        p.pos.set(free ? sp.x : s.spot.x, sp.y ?? 0, free ? sp.z : s.spot.z);
        p.yaw = sp.yaw;
        Audio.sfx('portal');
      }
      for (const fn of this.arrivals.get(s.kind) ?? []) fn(host ? 0 : i + 1, s.data);
    } finally { this.moving--; }
  }

  // ---------------------------------------------------------------- start (everyone in it)
  private onGo(e: EvStart, from: string): void {
    const me = this.net.myId, lb = this.lobby;
    if (this.offer?.lb.id === e.id) { this.offer.close(); this.offer = null; }
    if (!e.players.includes(me)) { if (lb?.id === e.id) { this.drop(t('ev.missed')); } return; }
    if (!lb || lb.id !== e.id || lb.host !== from) return;
    this.last = { spec: lb.spec, players: e.players };
    this.lobby = null;
    this.current = e;
    this.hide();
    this.intro(e);
    const r = this.resolve;
    this.resolve = null;
    if (r) r(e); else this.launch(e);
  }
  private launch(e: EvStart): void {
    this.current = e;
    if (e.players.length < 2) this.last = { spec: { kind: e.kind, title: e.title, data: e.data, world: this.worldId() ?? 'room', spot: { x: NaN, z: NaN, yaw: 0 } }, players: e.players };
    const run = gameDef(e.kind)?.run;
    if (run) { void run(this.ctx, e); return; }
    const fns = this.starts.get(e.kind);
    if (fns?.size) for (const fn of [...fns]) fn(e);
    else this.pendingGo = { e, at: performance.now() };
  }

  // ---------------------------------------------------------------- panel
  private show(): void {
    if (this.closePanel) { this.onLobby(); return; }
    let mine = true;
    this.ctx.openPanel((close) => {
      this.closePanel = close;
      return lobbyPanel(this, this.net);
    }, () => {
      // closed with Esc or by another screen: that means leaving
      if (!mine) return;
      mine = false;
      const was = this.closePanel;
      this.closePanel = null;
      this.onLobby = () => {};
      if (was && this.lobby) { this.leave(); this.onIdle(); }
    });
  }
  /** The room's home screen: «Мини-игры» = every game, «Свободный» = places to walk around together. */
  hub(): void {
    if (this.lobby) { this.show(); return; }
    this.ctx.openPanel((close) => { this.hubOpen = true; return hubPanel(this, this.net, close); }, () => { this.hubOpen = false; });
  }
  hubOpen = false;
  /** Hub: walk somewhere together: I go there, the others get an offer. */
  stroll(world: string): void {
    const title = t(`lb.w.${world}` as Key);
    void this.goTo(world).then(() => {
      const w = this.worldId(), p = this.player;
      if (w === world) this.call(title, world, { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw });
    });
  }
  private hide(): void {
    const c = this.closePanel;
    this.closePanel = null;
    this.onLobby = () => {};
    c?.();
  }
  whereOf(id: string): string {
    for (const w of ['room', 'city', 'arena', 'nether', 'attic', 'pool', 'island', 'table', 'flight', 'backrooms', 'epilogue', 'pad', 'drawn', 'workshop'])
      if (this.net.playersIn(w).includes(id)) return t(`ev.w.${w}` as Key);
    return '';
  }

  /** Letterbox title card for the shared intro; the activity shows its own 3-2-1 in the last 3 s. */
  private intro(e: EvStart): void {
    const card = Math.max(0, e.in - 3);
    if (card <= 0) return;
    this.introEl?.remove();
    const names = e.players.map((i) => this.net.nameOf(i)).join(' · ');
    const box = el('div', 'ev-intro', el('i', 'ev-bar top'), el('i', 'ev-bar bot'), el('div', 'ev-card', el('small', '', t('ev.introTop')), el('h1', '', e.title), el('p', '', names)));
    document.body.append(box);
    this.introEl = box;
    Audio.sfx('portal');
    const p = this.player, wasFrozen = p.frozen;
    p.frozen = true;
    setTimeout(() => box.classList.add('out'), card * 1000 - 400);
    setTimeout(() => { box.remove(); if (this.introEl === box) this.introEl = null; if (!wasFrozen) p.frozen = false; }, card * 1000);
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
