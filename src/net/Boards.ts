/**
 * Online leaderboards (Supabase RPCs from supabase/boards.sql). Local `Save` stays the source of every record:
 * while signed in, `sync()` posts each record that changed since it was last sent (on sign-in, every minute,
 * and when the Records screen opens), so mini-games need no code for it. Guests only read boards.
 */
import { Save } from '@/engine/Save';
import { RECORDS, toScore } from '@/game/progress';
import { Account } from './Account';

export interface BoardRow { r: number; n: string; s: number; me: boolean }
export interface BoardData { kind: 'hi' | 'lo' | 'count'; total: number; top: BoardRow[]; me: { r: number; s: number } | null }

/** What was posted last per board, per account: `{ [uid]: { [board]: score } }` (+ the name it was posted with). */
type Sent = Record<string, { name?: string } & Record<string, number | string>>;

let busy = false;
let timer = 0;
const cache = new Map<string, { at: number; data: BoardData }>();

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const sb = await Account.client();
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const Boards = {
  /** Top of a board (cached for 20 s). Throws when the server is unreachable. */
  async get(id: string, fresh = false): Promise<BoardData> {
    const c = cache.get(id);
    if (!fresh && c && performance.now() - c.at < 20_000) return c.data;
    const data = await rpc<BoardData>('jr_board', { p_board: id, p_n: 20 });
    cache.set(id, { at: performance.now(), data });
    return data;
  },

  /** Post every local record the server has not seen yet (signed-in players only). */
  async sync(): Promise<void> {
    const u = Account.user;
    if (!u || busy) return;
    busy = true;
    try {
      const all = Save.get<Sent>('lbSent', {});
      const mine = { ...(all[u.id] ?? {}) };
      const renamed = mine.name !== u.name;
      for (const r of RECORDS) {
        const v = r.value();
        if (!(v > 0)) continue;
        const s = toScore(r, v);
        if (mine[r.id] === s && !renamed) continue;
        try {
          const res = await rpc<{ ok: boolean; why?: string }>('jr_post', { p_board: r.id, p_score: s });
          // 'range' / 'rate' will never pass with this value: remember it so we don't retry every minute
          if (res.ok || res.why === 'range' || res.why === 'rate') mine[r.id] = s;
          cache.delete(r.id);
        } catch (e) {
          console.warn('[boards] post', r.id, e);
          return; // server down: try the rest next time
        }
      }
      mine.name = u.name;
      Save.set('lbSent', { ...all, [u.id]: mine });
    } finally {
      busy = false;
    }
  },

  /** Start background syncing (call once at boot). */
  init(): void {
    Account.on(() => void Boards.sync());
    if (Account.user) void Boards.sync();
    if (!timer) timer = window.setInterval(() => void Boards.sync(), 60_000);
  },
};
