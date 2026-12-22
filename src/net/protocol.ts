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
  /** Pet following this player: "kind|colour|nickname" (game/pet.ts petToStr), '' = none. */
  pet?: string;
  /** Supabase account id when signed in (self-declared; the server re-checks stakes). */
  uid?: string;
  joinedAt: number;
}

/** Pose: [world, x, y, z, yaw, pitch, speed, air(0/1), flip, mount, gear] — compact tuple. mount: '' | 'car' | 'dragon' …;
 *  gear: '' or the gun in hand "<weapon>:<firing 0/1>" (game/gunplay.ts). */
export type Pose = [string, number, number, number, number, number, number, number, number, string, string?];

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
  | { t: 'look'; l: string }
  | { t: 'pet'; p: string }
  | { t: 'uid'; u: string }
  /** Sent to a newcomer (on its hello): my current outfit / look / pet / account (presence holds only the join-time values). */
  | { t: 'info'; o: string; l?: string; p?: string; u?: string };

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
