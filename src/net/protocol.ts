/**
 * Wire protocol. Keep messages small: they go through Supabase Realtime broadcast
 * (free tier ≈ 100 msg/s per project), so poses are sent at NET_HZ and rounded.
 */
export interface PeerInfo {
  id: string;
  name: string;
  outfit: string;
  /** Body look "style:body%" (see Avatar.lookToStr). Optional for older clients. */
  look?: string;
  joinedAt: number;
}

/** Pose: [world, x, y, z, yaw, pitch, speed, air(0/1), flip, mount] — compact tuple. mount: '' | 'car' | 'dragon' … */
export type Pose = [string, number, number, number, number, number, number, number, number, string];

export type Msg =
  | { t: 'pose'; p: Pose }
  | { t: 'hello' }
  | { t: 'snap'; to: string; s: Record<string, unknown> }
  | { t: 'set'; k: string; v: unknown }
  | { t: 'setReq'; k: string; v: unknown }
  | { t: 'ev'; n: string; d?: unknown }
  | { t: 'chat'; text: string }
  | { t: 'emote'; e: string }
  | { t: 'outfit'; o: string }
  | { t: 'look'; l: string };

/** Envelope added by the transport. */
export interface Incoming {
  from: string;
  msg: Msg;
}

export interface Transport {
  connect(room: string, me: PeerInfo): Promise<void>;
  send(msg: Msg): void;
  onMessage(fn: (m: Incoming) => void): void;
  onPeers(fn: (peers: PeerInfo[]) => void): void;
  close(): void;
}

export const r2 = (v: number) => Math.round(v * 100) / 100;
