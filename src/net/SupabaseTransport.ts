/** Supabase Realtime transport: presence for the roster, broadcast for messages. */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from '@/config';
import type { Incoming, Msg, PeerInfo, Transport } from './protocol';

let client: SupabaseClient | null = null;

export class SupabaseTransport implements Transport {
  private ch: RealtimeChannel | null = null;
  private me!: PeerInfo;
  private msgFn: (m: Incoming) => void = () => {};
  private peersFn: (p: PeerInfo[]) => void = () => {};

  async connect(room: string, me: PeerInfo): Promise<void> {
    this.me = me;
    const { createClient } = await import('@supabase/supabase-js');
    client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false },
      realtime: { params: { eventsPerSecond: 40 } },
    });
    const ch = client.channel('jr3:' + room, {
      config: { broadcast: { self: false, ack: false }, presence: { key: me.id } },
    });
    this.ch = ch;
    ch.on('broadcast', { event: 'm' }, ({ payload }) => {
      const p = payload as { from: string; msg: Msg };
      if (p?.from && p.msg) this.msgFn(p);
    });
    ch.on('presence', { event: 'sync' }, () => {
      const st = ch.presenceState<PeerInfo>();
      const list: PeerInfo[] = [];
      for (const k in st) if (st[k][0]) list.push(st[k][0]);
      this.peersFn(list);
    });
    await new Promise<void>((res, rej) => {
      const to = setTimeout(() => rej(new Error('timeout')), 8000);
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(to);
          await ch.track(me);
          res();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(to);
          rej(new Error(status));
        }
      });
    });
  }
  send(msg: Msg): void {
    void this.ch?.send({ type: 'broadcast', event: 'm', payload: { from: this.me.id, msg } });
  }
  onMessage(fn: (m: Incoming) => void): void {
    this.msgFn = fn;
  }
  onPeers(fn: (p: PeerInfo[]) => void): void {
    this.peersFn = fn;
  }
  close(): void {
    if (this.ch) void client?.removeChannel(this.ch);
    this.ch = null;
  }
}
