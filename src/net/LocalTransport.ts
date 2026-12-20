/** Same-browser transport via BroadcastChannel (for testing with two tabs, `?net=local`). */
import type { Incoming, Msg, PeerInfo, Transport } from './protocol';

export class LocalTransport implements Transport {
  private bc!: BroadcastChannel;
  private me!: PeerInfo;
  private peers = new Map<string, { info: PeerInfo; seen: number }>();
  private msgFn: (m: Incoming) => void = () => {};
  private peersFn: (p: PeerInfo[]) => void = () => {};
  private timer = 0;

  async connect(room: string, me: PeerInfo): Promise<void> {
    this.me = me;
    this.bc = new BroadcastChannel('jr3-' + room);
    this.bc.onmessage = (e) => {
      const d = e.data as { k: 'm'; from: string; msg: Msg } | { k: 'p'; info: PeerInfo } | { k: 'bye'; id: string };
      if (d.k === 'm') this.msgFn({ from: d.from, msg: d.msg });
      else if (d.k === 'p') {
        const isNew = !this.peers.has(d.info.id);
        this.peers.set(d.info.id, { info: d.info, seen: Date.now() });
        if (isNew) this.emitPeers();
      } else if (d.k === 'bye') {
        this.peers.delete(d.id);
        this.emitPeers();
      }
    };
    const beat = () => {
      this.bc.postMessage({ k: 'p', info: this.me });
      const now = Date.now();
      let changed = false;
      for (const [id, p] of this.peers) if (now - p.seen > 3000) { this.peers.delete(id); changed = true; }
      if (changed) this.emitPeers();
    };
    beat();
    this.timer = window.setInterval(beat, 1000);
    addEventListener('beforeunload', () => this.close());
    this.emitPeers();
  }
  private emitPeers() {
    this.peersFn([this.me, ...[...this.peers.values()].map((p) => p.info)]);
  }
  send(msg: Msg): void {
    this.bc?.postMessage({ k: 'm', from: this.me.id, msg });
  }
  onMessage(fn: (m: Incoming) => void): void {
    this.msgFn = fn;
  }
  onPeers(fn: (p: PeerInfo[]) => void): void {
    this.peersFn = fn;
  }
  close(): void {
    clearInterval(this.timer);
    try {
      this.bc?.postMessage({ k: 'bye', id: this.me.id });
      this.bc?.close();
    } catch {
      /* closed */
    }
  }
}
