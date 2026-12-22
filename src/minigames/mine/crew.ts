/**
 * The mine's own lobby. Everyone standing in the mine screen is a crew member; one of them is the host and
 * starts the ride for all. No server state: members announce themselves, the host claims the role, and when
 * the host leaves the smallest id takes over.
 *
 * Net events: `mine.crew {st, h, hi?}` (h = I am the host, hi = I just came, answer me), `mine.bye`,
 * `mine.go {id, seed, players[], in}` (in = seconds from receipt to the start).
 */
import type { NetApi } from '@/game/types';

export type CrewSt = 'lobby' | 'run' | 'pause' | 'end';
export interface GoMsg { id: string; seed: number; players: string[]; in: number }

const BEAT = 5; // s between announcements
const LOST = 75000; // ms of silence (background tabs may be throttled to one timer a minute)
const LISTEN = 1300; // ms a newcomer waits for an existing host before electing one

export class Crew {
  readonly members = new Map<string, { st: CrewSt; seen: number }>();
  host = '';
  private st: CrewSt = 'lobby';
  private born = performance.now();
  private n = 0;
  private timer = 0;
  private offs: (() => void)[] = [];

  constructor(private net: NetApi, private onChange: () => void, onGo: (g: GoMsg) => void, private onBeat: () => void) {
    const me = net.myId;
    this.members.set(me, { st: 'lobby', seen: Infinity });
    this.offs.push(
      net.onEvent('mine.crew', (d, from) => {
        if (from === me) return;
        const v = d as { st: CrewSt; h: boolean; hi?: 1 };
        this.members.set(from, { st: v.st, seen: performance.now() });
        if (v.h && this.host !== from) {
          // two hosts can only appear when both came at once: the smaller id keeps the role
          if (this.host !== me || from < me) this.host = from;
          else this.say();
        }
        if (v.hi) this.say();
        this.onChange();
      }),
      net.onEvent('mine.bye', (_d, from) => { if (from !== me) this.drop(from); }),
      net.onEvent('mine.go', (d) => { const g = d as GoMsg; if (g.players.includes(me)) onGo(g); }),
    );
    this.say(true);
    this.timer = window.setInterval(() => this.tick(), 1000);
  }

  get isHost(): boolean { return this.host === this.net.myId; }
  /** Still looking for an existing crew. */
  get listening(): boolean { return !this.host; }
  has(id: string): boolean { return this.members.has(id); }

  set(st: CrewSt): void {
    if (this.st === st) return;
    this.st = st;
    this.members.get(this.net.myId)!.st = st;
    this.say();
    this.onChange();
  }
  go(g: GoMsg): void { this.net.event('mine.go', g); }
  leave(): void {
    clearInterval(this.timer);
    this.offs.forEach((f) => f());
    this.net.event('mine.bye');
  }

  private say(hi = false): void {
    this.net.event('mine.crew', { st: this.st, h: this.isHost, ...(hi ? { hi: 1 } : {}) });
  }
  private drop(id: string): void {
    if (!this.members.delete(id)) return;
    if (this.host === id) this.elect();
    this.onChange();
  }
  private elect(): void {
    this.host = [...this.members.keys()].sort()[0];
    if (this.isHost) this.say();
  }
  private tick(): void {
    const now = performance.now(), here = new Set(this.net.roster.map((p) => p.id));
    for (const [id, m] of [...this.members]) if (id !== this.net.myId && (!here.has(id) || now - m.seen > LOST)) this.drop(id);
    if (!this.host && now - this.born > LISTEN) this.elect();
    if (++this.n % BEAT === 0) { this.say(); this.onBeat(); }
    this.onChange();
  }
}
