/**
 * Contracts between the core and content modules (worlds, mini-games).
 * Content only talks to the core through `WorldContext` — keep it that way so a
 * world or mini-game can be edited without reading the rest of the code.
 */
import type * as THREE from 'three';
import type { Collision } from '@/engine/Collision';
import type { Engine } from '@/engine/Engine';
import type { Action, Input } from '@/engine/Input';
import type { SfxName } from '@/engine/Audio';
import type { Key } from '@/i18n';
import type { Hud } from '@/ui/Hud';
import type { Player } from './Player';
import type { Avatar } from './Avatar';
import type { ItemId } from './items';
import type { MusicMood } from '@/engine/Music';
import type { EventsApi } from './events';
import type { PetId } from './economy';
import type { PetStyle } from './pet';

export interface Interactable {
  id: string;
  /** i18n key or a function returning already-translated text. */
  label: Key | (() => string);
  /** Point the player should look at. */
  at: THREE.Vector3;
  /** Max horizontal distance from the player. */
  radius: number;
  /** Skip the look-direction test (big objects like windows). */
  noAim?: boolean;
  enabled?: () => boolean;
  use: () => void;
}

export interface WorldEnv {
  background: THREE.ColorRepresentation;
  fog?: { color: THREE.ColorRepresentation; density: number };
  envIntensity?: number;
  /** Colour-grade preset (see engine/grade.ts); defaults to the world id. */
  grade?: string;
}

export interface World {
  id: string;
  /** Tester-panel shortcuts (?dev): hidden mini-games and the like, label → action. */
  dev?: Record<string, () => void>;
  root: THREE.Object3D;
  collision: Collision;
  spawn: { x: number; z: number; yaw: number; y?: number };
  env: WorldEnv;
  interactables: Interactable[];
  /** World drives the camera/player itself (vehicles, flight): Player.update is skipped. */
  customControl?: boolean;
  /** Ceiling height for jumps (feet height limit), optional. */
  ceiling?: number;
  /** Background music mood (can be a getter); default: the world id if it has a track, else 'room'. */
  music?: MusicMood | null;
  update?(dt: number, t: number): void;
  /** Cosmetic animation that also runs behind the main menu (world shown but game not running). */
  ambient?(dt: number, t: number): void;
  /** Where a pet of this owner rides while the owner is mounted (car pet seat), or null to wait hidden. */
  petSeat?(ownerId: string, out: THREE.Vector3): { pos: THREE.Vector3; yaw: number } | null;
  /** The local player threw a punch: fist at `at`, horizontal direction `dir` (break props, knock NPCs). */
  /** My fist at `at` going along `dir`: return true if it hit something (the view jolts). */
  onPunch?(at: THREE.Vector3, dir: THREE.Vector3): boolean | void;
  /** The local player played an emote (wave, dance…). */
  onEmote?(e: string): void;
  /** A co-op partner's story step was credited to me (flag name, or `item.<id>`): refresh visuals. */
  onCredit?(what: string): void;
  /** A mini-game played from here has ended and the player is back. */
  onGameOver?(): void;
  dispose?(): void;
}

/** Synchronised key/value state for the current session (host-authoritative). */
export interface SharedState {
  get<T>(key: string, def: T): T;
  set(key: string, v: unknown): void;
  watch(key: string, fn: (v: unknown) => void): () => void;
}

export interface NetApi {
  readonly online: boolean;
  readonly isHost: boolean;
  readonly myId: string;
  /** Fire an event for everybody in the same session (including self). */
  event(name: string, data?: unknown): void;
  onEvent(name: string, fn: (data: unknown, from: string) => void): () => void;
  /** Everyone in the session (any world), me included. */
  readonly roster: { id: string; name: string }[];
  /** Display name of a player (self included). */
  nameOf(id: string): string;
  /** Ids of players currently in the given world (including self). */
  playersIn(world: string): string[];
  /** Avatar roots of other players currently in `world` (to attach mounts etc). */
  remoteRoots(world: string, mount?: string): THREE.Object3D[];
  /** Other players in `world` with their mount string and look pitch. */
  others(world: string): { id: string; root: THREE.Object3D; mount: string; pitch: number; gear: string; avatar: Avatar }[];
  /** Hook that places remote avatars every frame after interpolation (seats, tilt); null to clear. */
  setPlacer(fn: ((id: string, mount: string, root: THREE.Object3D, pitch: number) => void) | null): void;
  /** Broadcast my outfit change. */
  setOutfit(o: string): void;
  /** Broadcast my body look ("style:body%"). */
  setLook(l: string): void;
  /** Broadcast my pet string (petToStr, '' = none). */
  setPet(p: string): void;
  /** Outfit and body look of a player (for drawing them inside a mini-game). */
  lookOf(id: string): { outfit: string; look?: string };
  /** Account id a player declared ('' = guest): wagers pay winners by it. */
  uidOf(id: string): string;
}

export interface Minigame {
  /** inner state for tests and the dev console */
  debug?(): unknown;
  id: string;
  /** Camera FOV while playing (zoom in on a screen etc). */
  fov?: number;
  /**
   * Card-table style UI driven by the mouse: the cursor stays free while it runs (no pointer lock,
   * clicks on the canvas don't grab it, losing the lock doesn't open the pause menu).
   */
  freeMouse?: boolean;
  /** Enables WASD as direction actions while playing. */
  wantsDirs?: boolean;
  /** Background music while playing: 'fight' for action games, null if it has its own. Default: keep the world's. */
  music?: MusicMood | null;
  start(): void;
  /** Return true if the action was consumed. */
  action(a: Action): boolean;
  /** Called with the object hit by the crosshair on click/E (for aim games). */
  aimHit?(obj: THREE.Object3D): void;
  update?(dt: number): void;
  stop(): void;
}

export interface WorldContext {
  engine: Engine;
  input: Input;
  hud: Hud;
  player: Player;
  shared: SharedState;
  net: NetApi;
  sfx(n: SfxName): void;
  /** Switch world with a fade. */
  goTo(world: string, spawn?: World['spawn']): void;
  startMinigame(g: Minigame): void;
  stopMinigame(): void;
  /** Quest inventory (per player). `give` shows a toast and returns false if already owned. */
  items: { has(id: ItemId): boolean; give(id: ItemId): boolean; take(id: ItemId): void };
  /** Persistent per-player flags (achievements, unlocks). */
  flag(name: string, value?: boolean): boolean;
  /** Open the character screen (pauses offline). */
  openWardrobe(): void;
  /** My pet kind ('' = none): shown to everyone and following me in every world.
   *  `style`/`restyle`: colour and nickname, remembered per kind; others see the change right away. */
  pet: { get(): string; set(kind: string): void; cheer(): void; style(kind: PetId): PetStyle; restyle(kind: PetId, s: Partial<PetStyle>): void };
  /** Tokens (◈) and shop ownership. Server-side for signed-in players, local for guests. */
  wallet: WalletApi;
  /** Multiplayer events: invite players, teleport them to the start, start together after a shared intro. */
  events: EventsApi;
  /** Show a modal UI panel (shops, lobbies): frees the mouse, pauses offline. `build` gets a close callback. */
  openPanel(build: (close: () => void) => HTMLElement, onClose?: () => void): void;
}

/** How a refereed match ended for me (wallet.report). */
export interface MatchResult {
  settled: boolean;
  /** win = pot paid to the majority's winners; refund = no majority; void/expired = refunded */
  outcome: 'win' | 'refund' | 'void' | 'expired' | null;
  stake: number; paid: number; src: string | null; reward: number;
}

export interface WalletApi {
  readonly bal: number;
  /** Signed in and the server answered: wagers allowed. */
  readonly canStake: boolean;
  readonly signedIn: boolean;
  owns(id: string): boolean;
  /** Claim tokens (source ids in game/economy.ts). Toasts by itself. */
  earn(src: string, score?: number): Promise<{ got: number; best: boolean; why?: string }>;
  buy(id: string): Promise<{ ok: boolean; why?: string }>;
  /** Register a refereed match (mode id from MP_MODES, roster = account ids). */
  open(match: string, stake: number, mode: string, roster: string[]): Promise<{ ok: boolean; why?: string }>;
  /** Join a registered match and pay its stake (retries while the match is not registered yet). */
  stake(match: string): Promise<{ ok: boolean; why?: string }>;
  /** Report the result as I saw it (account ids); the server decides by majority and pays. */
  report(match: string, winners: string[], top: string[]): Promise<MatchResult | null>;
  /** Progress on a daily task kind. */
  track(id: string, k?: number): void;
  on(fn: () => void): () => void;
  refresh(): Promise<void>;
}

export type WorldFactory = (ctx: WorldContext) => World | Promise<World>;
