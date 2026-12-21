/**
 * Co-op story credit: when I make a story step (flag, quest item, cassette),
 * everyone in the same world gets it too. Achievements (`ach.*`) stay personal:
 * they reward skill, not presence.
 */
import type { NetApi } from './types';

export type CreditKind = 'f' | 'i' | 't';
interface Msg { k: CreditKind; id: string; w: string }

/** Flags that are personal even though they are not achievements. */
const PERSONAL = /^(ach\.|ui\.|tut\.|god)/;

export class Credit {
  private quiet = false;
  /** Appliers, set by Game (flag / item / tape). Return true if it was new to me. */
  apply: Record<CreditKind, (id: string) => boolean> = { f: () => false, i: () => false, t: () => false };
  /** Called after a credit from someone else was applied. */
  onGot: (k: CreditKind, id: string, from: string) => void = () => {};

  constructor(private net: NetApi, private world: () => string | null) {
    net.onEvent('st.cr', (d, from) => {
      if (from === net.myId) return;
      const m = d as Msg;
      if (!m || m.w !== this.world()) return;
      this.quiet = true;
      let fresh = false;
      try { fresh = this.apply[m.k]?.(m.id) ?? false; } finally { this.quiet = false; }
      if (fresh) this.onGot(m.k, m.id, from);
    });
  }

  /** A story step just happened to me: share it with the players around. */
  share(k: CreditKind, id: string): void {
    if (this.quiet || !this.net.online) return;
    if (k === 'f' && PERSONAL.test(id)) return;
    const w = this.world();
    if (!w || this.net.playersIn(w).length < 2) return;
    this.net.event('st.cr', { k, id, w } satisfies Msg);
  }
}
