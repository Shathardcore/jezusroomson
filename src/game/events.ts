/**
 * Multiplayer events with invites (races, versus mini-games, rhythm duels, co-op jobs).
 *
 * Host: an activity calls `gather(spec)` when the player starts it. With nobody else online it resolves at
 * once (solo). Otherwise an invite panel opens: invite one player or everyone online (any world), see who is
 * on the way / ready, then «Старт». Guests get an offer card; accepting teleports them to the event's start
 * (another world → goTo), the world's `arrive` hook prepares them (car, plane…), and they report ready.
 * Start → everyone in the event plays the same intro (letterbox title card + names + 3-2-1) and the activity
 * begins in the same moment for all: the host from `gather()`, guests through `on(kind)`.
 *
 * Net events: `ev.inv {id,k,title,world,spot,to[]}`, `ev.acc {id}`, `ev.rdy {id}`, `ev.no {id}`,
 * `ev.go {id,k,title,players[],in}` (in = seconds from receipt to the start), `ev.x {id}` (cancelled).
 */
import { Audio } from '@/engine/Audio';
import { t } from '@/i18n';
import type { NetSession } from '@/net/NetSession';
import type { Hud } from '@/ui/Hud';
import type { Player } from './Player';
import type { World } from './types';

export interface EvSpec {
  /** activity id, e.g. 'race.kv', 'rh' */
  kind: string;
  /** shown on invites and the intro card (already translated) */
  title: string;
  /** small payload every participant gets (song + mode…) */
  data?: unknown;
  world: string;
  /** where guests appear (spread around it) */
  spot: World['spawn'];
  /** intro length before the start, s (default 6; the last 3 are the countdown) */
  intro?: number;
  /** the activity has its own lobby screen: guests are done once `arrive` has opened it (no ev.go) */
  inside?: boolean;
}
export interface EvStart { id: string; kind: string; host: string; players: string[]; in: number; title: string; data?: unknown }

interface Inv { id: string; k: string; title: string; world: string; spot: World['spawn']; to: string[]; use?: 1; in?: 1; come?: 1; data?: unknown }
export type St = 'inv' | 'way' | 'rdy' | 'no';
/** Non-modal invite list (an activity draws it itself, e.g. inside its own screen). */
export interface Lobby {
  id: string;
  status(id: string): St | null;
  others(): { id: string; name: string }[];
  where(id: string): string;
  invite(ids: string[]): void;
  /** sends the start to everyone ready and returns it */
  start(): EvStart;
  cancel(): void;
  /** stop listening without telling anyone */
  close(): void;
  /** drop a stale status (came and left again), so the player can be invited anew */
  forget(id: string): void;
}

export interface EventsApi {
  gather(spec: EvSpec): Promise<EvStart | null>;
  /** The same as gather without the modal panel: the caller shows the rows (see `lobbyRows`). */
  lobby(spec: EvSpec, onChange?: () => void): Lobby;
  /**
   * Open invite to everyone online for a versus mini-game I just started here (no lobby, no waiting):
   * whoever accepts is brought to where I stand, facing the same way, and presses «use» on the same machine.
   */
  open(title: string): void;
  /** Plain «come here» invite to everyone online (no shared start): accepters are brought to `spot` in `world`. */
  call(title: string, world: string, spot: World['spawn']): number;
  on(kind: string, fn: (e: EvStart) => void): () => void;
  arrive(kind: string, fn: (index: number, data?: unknown) => void): () => void;
  /** the event I am in right now (intro or running), cleared by `done()` */
  readonly current: EvStart | null;
  done(): void;
}

export class Events implements EventsApi {
  current: EvStart | null = null;
  private starts = new Map<string, Set<(e: EvStart) => void>>();
  private arrivals = new Map<string, Set<(i: number, data?: unknown) => void>>();
  /** guest: event I accepted and am heading to / waiting in */
  private joined: (Inv & { host: string }) | null = null;
  /** a start that came while the activity was not registered yet (world still loading) */
  private pendingGo: { e: EvStart; at: number } | null = null;
  private introEl: HTMLElement | null = null;

  constructor(
    private net: NetSession,
    private hud: Hud,
    private player: Player,
    private worldId: () => string | null,
    private goTo: (w: string, sp?: World['spawn']) => Promise<void>,
    private panel: (build: (close: () => void) => HTMLElement, onClose?: () => void) => void,
    private useHere: () => void,
  ) {
    net.onEvent('ev.inv', (d, from) => this.onInvite(d as Inv, from));
    net.onEvent('ev.go', (d, from) => this.onGo(d as EvStart & { in: number }, from));
    net.onEvent('ev.x', (d, from) => {
      const j = this.joined;
      if (j && j.id === (d as { id: string }).id && j.host === from) { this.joined = null; hud.toast(t('ev.cancelled', { name: net.nameOf(from) })); }
    });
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
  done(): void {
    this.current = null;
  }

  // ---------------------------------------------------------------- host
  lobby(spec: EvSpec, onChange: () => void = () => {}): Lobby {
    const net = this.net;
    const id = net.myId + '.' + Date.now().toString(36);
    const intro = spec.intro ?? 6;
    const st = new Map<string, St>();
    let closed = false;
    const offs: (() => void)[] = [];
    const mine = (s2: St, sfx?: 'join') => (d: unknown, from: string) => {
      if ((d as { id: string }).id !== id || closed) return;
      st.set(from, s2);
      if (sfx) Audio.sfx(sfx);
      onChange();
    };
    offs.push(net.onEvent('ev.acc', mine('way')), net.onEvent('ev.rdy', mine('rdy', 'join')), net.onEvent('ev.no', mine('no')));
    const end = () => { closed = true; offs.forEach((f) => f()); };
    return {
      id,
      status: (pid) => st.get(pid) ?? null,
      others: () => (net.online ? net.roster.filter((p) => p.id !== net.myId) : []),
      where: (pid) => this.whereOf(pid),
      invite: (ids) => {
        const to = ids.filter((i) => st.get(i) !== 'rdy' && st.get(i) !== 'way');
        if (!to.length || closed) return;
        for (const i of to) st.set(i, 'inv');
        net.event('ev.inv', { id, k: spec.kind, title: spec.title, world: spec.world, spot: spec.spot, to, data: spec.data, ...(spec.inside ? { in: 1 as const } : {}) } satisfies Inv);
        Audio.sfx('ui');
        onChange();
      },
      start: () => {
        end();
        const players = [net.myId, ...[...st].filter(([, s2]) => s2 === 'rdy').map(([i]) => i)];
        const e: EvStart = { id, kind: spec.kind, host: net.myId, players, in: players.length > 1 ? intro : 3, title: spec.title, data: spec.data };
        if (players.length > 1) net.event('ev.go', e); // fires locally too → intro for me as well
        return e;
      },
      cancel: () => { if (closed) return; end(); net.event('ev.x', { id }); },
      close: () => { if (!closed) end(); },
      forget: (pid) => { st.delete(pid); },
    };
  }

  gather(spec: EvSpec): Promise<EvStart | null> {
    const net = this.net;
    if (!net.online || !net.roster.some((p) => p.id !== net.myId)) {
      return Promise.resolve({ id: net.myId + '.' + Date.now().toString(36), kind: spec.kind, host: net.myId, players: [net.myId], in: 3, title: spec.title, data: spec.data });
    }
    return new Promise((resolve) => {
      let finished = false;
      let list: HTMLElement | null = null;
      let sig = '';
      const draw = () => {
        if (!list) return;
        // rebuild only on change: a redraw under the cursor would swallow the click
        const now = lb.others().map((p) => p.id + ':' + p.name + ':' + (lb.status(p.id) ?? '') + ':' + lb.where(p.id)).join('|');
        if (now === sig) return;
        sig = now;
        list.replaceChildren(...lobbyRows(lb));
      };
      const lb = this.lobby(spec, draw);
      const finish = (go: boolean) => {
        if (finished) return;
        finished = true;
        if (!go) { lb.cancel(); resolve(null); return; }
        resolve(lb.start());
      };
      this.panel((close) => {
        list = el('div', 'ev-list');
        const all = el('button', 'btn', t('ev.inviteAll'));
        all.onclick = () => lb.invite(lb.others().map((p) => p.id));
        const go = el('button', 'btn primary', t('ev.start'));
        go.onclick = () => { finish(true); close(); };
        const no = el('button', 'btn ghost small', t('ev.cancel'));
        no.onclick = () => { finish(false); close(); };
        const card = el('div', 'panel ev-panel', el('h2', '', spec.title), el('p', 'hint', t('ev.hint')), list, el('div', 'col', all, go, no));
        draw();
        const tick = setInterval(() => { if (finished || !card.isConnected) clearInterval(tick); else draw(); }, 1000);
        return card;
      }, () => finish(false));
    });
  }

  open(title: string): void {
    const net = this.net, w = this.worldId();
    if (!w || !net.online) return;
    const to = net.roster.filter((p) => p.id !== net.myId).map((p) => p.id);
    if (!to.length) return;
    const p = this.player;
    // stand a step behind me so the machine is in front of the guest too
    const spot = { x: +(p.pos.x + Math.sin(p.yaw) * 0.6).toFixed(2), z: +(p.pos.z + Math.cos(p.yaw) * 0.6).toFixed(2), y: +p.pos.y.toFixed(2), yaw: +p.yaw.toFixed(3) };
    net.event('ev.inv', { id: net.myId + '.' + Date.now().toString(36), k: 'open', title, world: w, spot, to, use: 1 } satisfies Inv);
  }

  call(title: string, world: string, spot: World['spawn']): number {
    const net = this.net;
    if (!net.online) return 0;
    const to = net.roster.filter((p) => p.id !== net.myId && !net.playersIn(world).includes(p.id)).map((p) => p.id);
    if (to.length) net.event('ev.inv', { id: net.myId + '.' + Date.now().toString(36), k: 'call', title, world, spot, to, come: 1 } satisfies Inv);
    return to.length;
  }

  private whereOf(id: string): string {
    for (const w of ['room', 'city', 'arena', 'nether', 'attic', 'pool', 'island', 'table', 'flight', 'backrooms', 'epilogue', 'pad', 'drawn', 'workshop'])
      if (this.net.playersIn(w).includes(id)) return t(`ev.w.${w}` as never);
    return '';
  }

  // ---------------------------------------------------------------- guest
  private onInvite(d: Inv, from: string): void {
    if (from === this.net.myId || !d.to.includes(this.net.myId)) return;
    Audio.sfx('chat');
    this.hud.offer(t('ev.invited', { name: this.net.nameOf(from), what: d.title }), () => void this.accept(d, from),
      () => this.net.event('ev.no', { id: d.id }), 20000);
  }
  private async accept(d: Inv, from: string): Promise<void> {
    if (this.current) { this.net.event('ev.no', { id: d.id }); return; }
    this.joined = { ...d, host: from };
    this.net.event('ev.acc', { id: d.id });
    // spread guests around the start so nobody spawns inside another
    const i = Math.abs(hash(this.net.myId)) % 6;
    const a = (i / 6) * Math.PI * 2;
    const sp = { ...d.spot, x: d.spot.x + Math.cos(a) * 1.4, z: d.spot.z + Math.sin(a) * 1.4 };
    if (this.worldId() !== d.world) await this.goTo(d.world, d.use ? d.spot : sp);
    else {
      const p = this.player;
      p.pos.set(sp.x, sp.y ?? 0, sp.z);
      p.yaw = sp.yaw;
      Audio.sfx('portal');
    }
    if (this.joined?.id !== d.id) return;
    if (d.use) { // open versus: just start the same machine; the mini-game's own race window does the rest
      this.joined = null;
      const p = this.player;
      p.pos.set(d.spot.x, d.spot.y ?? 0, d.spot.z);
      p.yaw = d.spot.yaw;
      p.pitch = 0;
      setTimeout(() => this.useHere(), 700);
      return;
    }
    if (d.come) { this.joined = null; return; } // just come over, nothing starts
    for (const fn of this.arrivals.get(d.k) ?? []) fn(i, d.data);
    this.net.event('ev.rdy', { id: d.id });
    if (d.in) { this.joined = null; return; }
    this.hud.toast(t('ev.waiting', { name: this.net.nameOf(from) }));
  }

  // ---------------------------------------------------------------- start (everyone in it)
  private onGo(e: EvStart, from: string): void {
    const me = this.net.myId;
    if (!e.players.includes(me)) return;
    if (from !== me && this.joined?.id !== e.id) return;
    this.joined = null;
    this.current = e;
    this.intro(e);
    if (from === me) return; // the host's activity got it from gather()
    const fns = this.starts.get(e.kind);
    if (fns?.size) for (const fn of fns) fn(e);
    else this.pendingGo = { e, at: performance.now() };
  }

  /** Letterbox title card for the shared intro; the activity shows its own 3-2-1 in the last 3 s. */
  private intro(e: EvStart): void {
    const card = Math.max(0, e.in - 3);
    if (card <= 0) return;
    this.introEl?.remove();
    const names = e.players.map((i) => this.net.nameOf(i)).join(' · ');
    const box = el('div', 'ev-intro', el('i', 'ev-bar top'), el('i', 'ev-bar bot'), el('div', 'ev-card', el('small', '', t('ev.introTop')), el('h1', '', e.title), el('p', '', names)));
    (document.getElementById('hud') ?? document.body).append(box);
    this.introEl = box;
    Audio.sfx('portal');
    const p = this.player, wasFrozen = p.frozen;
    p.frozen = true;
    setTimeout(() => box.classList.add('out'), card * 1000 - 400);
    setTimeout(() => { box.remove(); if (this.introEl === box) this.introEl = null; if (!wasFrozen) p.frozen = false; }, card * 1000);
  }
}

/** Player rows with status and a «Позвать» button, for any screen that hosts a lobby. */
export function lobbyRows(lb: Lobby): HTMLElement[] {
  const rows = lb.others().map((p) => {
    const s = lb.status(p.id);
    const row = el('div', 'ev-row');
    row.append(el('b', '', p.name), el('small', '', lb.where(p.id)), el('span', 'ev-st ' + (s ?? ''), s ? t(`ev.st.${s}` as never) : ''));
    if (!s || s === 'no') { const b = el('button', 'btn small', t('ev.invite')); b.onclick = () => lb.invite([p.id]); row.append(b); }
    return row;
  });
  return rows.length ? rows : [el('p', 'hint', t('ev.nobody'))];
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
