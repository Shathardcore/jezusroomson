/**
 * Recorded sound effects (CC0, see public/sfx/CREDITS.md). Each SFX name maps to one or more
 * layers; a layer picks a random variant file and a random pitch. Files are fetched lazily:
 * Game preloads the set a world needs on entry, and a sound that is not decoded yet plays its
 * procedural fallback once while it loads.
 */
import type { SfxName } from './Audio';

/** Variant counts of the files in public/sfx (`<id>-<n>.mp3`). */
const N = {
  'step-wood': 5, 'step-carpet': 5, 'step-concrete': 5, 'step-grass': 5, 'step-snow': 5, cloth: 4, land: 5,
  whoosh: 2, 'whoosh-big': 1, 'door-open': 2, 'door-close': 4, 'rev-whoosh': 1, shimmer: 1, 'shimmer-short': 1,
  click: 5, ui: 4, pickup: 2, coin: 1, 'metal-light': 3, latch: 1, boom: 5, 'boom-low': 2, splash: 1, shot: 5,
  pop: 3, hit: 5, kill: 5, 'glass-light': 5, 'glass-heavy': 5, win: 1, fix: 1, over: 1, bad: 1, error: 4,
  thud: 5, zap: 2, chat: 1, join: 1, card: 8, shuffle: 1, chips: 4,
  spit: 3, drip: 1, bubble: 2, swish: 3, beep: 2,
} as const;
type Id = keyof typeof N;
export type Surface = 'wood' | 'carpet' | 'concrete' | 'grass' | 'snow';

interface Layer { s: Id | 'step'; g: number; r?: [number, number]; d?: number }
const L = (s: Layer['s'], g: number, r?: [number, number], d?: number): Layer => ({ s, g, r, d });

/** Names left out keep their procedural sound (meow, horn, roar, music-ish blips). */
export const BANK: Partial<Record<SfxName, Layer[]>> = {
  step: [L('step', 0.22, [0.9, 1.1])],
  jump: [L('cloth', 0.3, [0.95, 1.15])],
  land: [L('land', 0.45, [0.85, 1.05])],
  flip: [L('whoosh', 0.4, [0.95, 1.1])],
  door: [L('door-open', 0.55, [0.95, 1.05])],
  portal: [L('rev-whoosh', 0.45), L('shimmer', 0.35, undefined, 0.75), L('boom-low', 0.22, [1.3, 1.4], 0.8)],
  click: [L('click', 0.45, [0.95, 1.08])],
  ui: [L('ui', 0.35, [0.98, 1.04])],
  pickup: [L('pickup', 0.4, [0.98, 1.06]), L('shimmer-short', 0.18)],
  whoosh: [L('whoosh', 0.42, [0.9, 1.12])],
  repair: [L('metal-light', 0.35, [0.95, 1.1]), L('latch', 0.5, undefined, 0.18), L('fix', 0.3, undefined, 0.3)],
  boom: [L('boom', 0.6, [0.85, 1]), L('boom-low', 0.5, [0.9, 1])],
  water: [L('splash', 0.55, [0.85, 1.1])],
  shot: [L('shot', 0.07, [0.9, 1.15])],
  pop: [L('pop', 0.3, [0.92, 1.12])],
  hit: [L('hit', 0.18, [0.9, 1.15])],
  kill: [L('kill', 0.22, [0.9, 1.15])],
  hurt: [L('hit', 0.45, [0.8, 0.95])],
  crack: [L('glass-light', 0.4, [0.9, 1.15])],
  glass: [L('glass-heavy', 0.6, [0.95, 1.05]), L('glass-light', 0.35, [1.1, 1.3], 0.09), L('shimmer-short', 0.2, undefined, 0.05)],
  win: [L('win', 0.5), L('shimmer', 0.2, undefined, 0.2)],
  fix: [L('fix', 0.42)],
  over: [L('over', 0.5)],
  bad: [L('bad', 0.45, [0.98, 1.03])],
  thud: [L('thud', 0.45, [0.85, 1.05])],
  blip: [L('zap', 0.2, [0.95, 1.1])],
  chat: [L('chat', 0.35)],
  join: [L('join', 0.35)],
  card: [L('card', 0.5, [0.95, 1.08])],
  shuffle: [L('shuffle', 0.5)],
  chips: [L('chips', 0.45, [0.95, 1.05])],
  coin: [L('coin', 0.35, [0.95, 1.1])],
  gunP: [L('boom', 0.22, [1.9, 2.2]), L('kill', 0.16, [1.5, 1.7])],
  gunS: [L('boom', 0.13, [2.4, 2.8])],
  gunSG: [L('boom', 0.42, [1.15, 1.3]), L('boom-low', 0.25, [1.7, 1.9])],
  gunR: [L('boom', 0.36, [1.45, 1.6]), L('boom-low', 0.22, [2.1, 2.3]), L('metal-light', 0.08, [0.7, 0.8], 0.45)],
  gunL: [L('whoosh-big', 0.45, [1.2, 1.3]), L('boom-low', 0.14, [2.4, 2.6])],
  reload: [L('latch', 0.4, [1.05, 1.2]), L('metal-light', 0.22, [1.1, 1.3], 0.28)],
  hitmark: [L('hit', 0.16, [1.7, 2])],
  empty: [L('click', 0.35, [0.6, 0.7])],
  shell: [L('metal-light', 0.07, [2.3, 2.9])],
  crate: [L('thud', 0.5, [0.8, 1]), L('door-close', 0.25, [1.3, 1.5])],
  // Snake Land: soft auto-fire and apples, kept under the music (shots fire several times a second)
  spit: [L('spit', 0.13, [1.05, 1.35]), L('drip', 0.05, [1.2, 1.5])],
  eat: [L('bubble', 0.24, [0.95, 1.15]), L('shimmer-short', 0.05)],
  swish: [L('swish', 0.15, [0.95, 1.15])],
  lob: [L('spit', 0.15, [0.7, 0.85]), L('swish', 0.06, [0.8, 0.9])],
  spark: [L('beep', 0.09, [0.9, 1.1]), L('zap', 0.05, [1, 1.15])],
};

/** What each world plays, preloaded on entry (plus CORE everywhere). */
const CORE: SfxName[] = ['step', 'jump', 'land', 'flip', 'ui', 'click', 'pickup', 'whoosh', 'portal', 'bad', 'chat', 'join'];
const WORLD: Record<string, SfxName[]> = {
  room: ['door', 'boom', 'thud', 'glass', 'crack', 'hurt', 'fix', 'spit', 'eat', 'swish', 'lob', 'spark', 'pop', 'coin', 'over'],
  city: ['door', 'thud', 'fix', 'over', 'boom', 'coin', 'gunP', 'reload', 'hitmark', 'hurt', 'glass'],
  arena: ['boom', 'coin', 'gunP', 'gunS', 'gunSG', 'gunR', 'gunL', 'reload', 'hitmark', 'empty', 'hurt', 'win', 'over', 'thud', 'pickup', 'shell', 'crate', 'kill'],
  nether: ['thud', 'over', 'repair'],
  island: ['boom', 'water', 'shot', 'hit', 'kill', 'fix', 'hurt', 'over', 'coin'],
  pool: ['glass', 'water', 'shot', 'thud', 'crack', 'kill', 'boom', 'hurt', 'pop', 'fix', 'blip', 'over', 'coin'],
  attic: ['card', 'shuffle', 'chips', 'pop', 'win', 'fix', 'hurt', 'over', 'thud'],
  table: ['card', 'shuffle', 'chips', 'fix', 'win', 'thud'],
  epilogue: ['boom', 'water'],
};
/** Floor sound of each world (room has its rug; see Audio.surface). */
export const SURFACE: Record<string, Surface> = {
  room: 'wood', attic: 'wood', table: 'wood', city: 'concrete', nether: 'concrete', pool: 'concrete',
  island: 'grass', epilogue: 'grass', flight: 'grass',
};

const buf = new Map<string, AudioBuffer>();
const pending = new Set<string>();
const url = (f: string) => `${import.meta.env.BASE_URL}sfx/${f}.mp3`;

function loadId(c: AudioContext, id: Id): void {
  for (let i = 1; i <= N[id]; i++) {
    const f = `${id}-${i}`;
    if (buf.has(f) || pending.has(f)) continue;
    pending.add(f);
    fetch(url(f))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
      .then((a) => c.decodeAudioData(a))
      .then((b) => { buf.set(f, b); })
      .catch(() => { /* keep the procedural fallback */ })
      .finally(() => pending.delete(f));
  }
}
const idOf = (l: Layer, surface: Surface): Id => (l.s === 'step' ? `step-${surface}` : l.s);

export const Samples = {
  load(c: AudioContext, names: SfxName[], surface: Surface): void {
    for (const n of names) for (const l of BANK[n] ?? []) loadId(c, idOf(l, surface));
  },
  preloadWorld(c: AudioContext, world: string, surface: Surface): void {
    Samples.load(c, [...CORE, ...(WORLD[world] ?? [])], surface);
  },
  /** Play `n` from samples; false if it has no samples or they are not decoded yet. */
  play(c: AudioContext, out: AudioNode, n: SfxName, surface: Surface): boolean {
    const layers = BANK[n];
    if (!layers) return false;
    const picks: [AudioBuffer, Layer][] = [];
    for (const l of layers) {
      const id = idOf(l, surface);
      const k = N[id];
      // first variant decoded is enough to play; random among the decoded ones
      const ready: AudioBuffer[] = [];
      for (let i = 1; i <= k; i++) { const b = buf.get(`${id}-${i}`); if (b) ready.push(b); }
      if (!ready.length) { loadId(c, id); return false; }
      picks.push([ready[(Math.random() * ready.length) | 0], l]);
    }
    const t0 = c.currentTime;
    for (const [b, l] of picks) {
      const s = c.createBufferSource();
      s.buffer = b;
      if (l.r) s.playbackRate.value = l.r[0] + Math.random() * (l.r[1] - l.r[0]);
      const g = c.createGain();
      g.gain.value = l.g;
      s.connect(g).connect(out);
      s.start(t0 + (l.d ?? 0));
    }
    return true;
  },
};
