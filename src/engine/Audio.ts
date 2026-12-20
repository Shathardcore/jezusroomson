/**
 * Sound effects: recorded CC0 samples (`Samples.ts`, files in public/sfx) with the classic
 * procedural WebAudio sounds below as fallback while a file loads, and for the few sounds
 * that have no recording (meow, horn, roar). Add a name to SFX first, then to Samples.BANK.
 */
import { Save } from './Save';
import { Samples, SURFACE, type Surface } from './Samples';

type Osc = OscillatorType;
let ctx: AudioContext | null = null;
let master: GainNode;
let sfxBus: GainNode;
let musicBus: GainNode;
let noise: AudioBuffer;

function nz(dur: number, type: BiquadFilterType, f: number, q: number, g0: number, f2?: number, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(g0, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g).connect(sfxBus);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
}
function osc(type: Osc, f1: number, f2: number, dur: number, g0: number, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(g0, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(sfxBus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

const SFX = {
  step: () => { nz(0.09, 'lowpass', 900, 0.7, 0.22); osc('triangle', 92, 58, 0.07, 0.035); },
  jump: () => { osc('sine', 260, 520, 0.16, 0.18); nz(0.1, 'highpass', 1200, 0.5, 0.05); },
  land: () => nz(0.16, 'lowpass', 300, 0.7, 0.35),
  flip: () => { nz(0.5, 'bandpass', 400, 1.2, 0.3, 2200); osc('sine', 500, 1100, 0.4, 0.12); osc('sine', 750, 1500, 0.35, 0.08, 0.08); },
  door: () => { osc('sawtooth', 90, 60, 0.7, 0.08); osc('sawtooth', 95, 70, 0.7, 0.05); nz(0.5, 'bandpass', 500, 3, 0.1, 300); },
  portal: () => { osc('sine', 120, 480, 1.1, 0.2); osc('sine', 180, 720, 1.1, 0.15); nz(1, 'bandpass', 300, 1, 0.2, 1800); },
  click: () => osc('square', 1200, 600, 0.05, 0.08),
  ui: () => osc('triangle', 920, 1280, 0.055, 0.045),
  pickup: () => { osc('sine', 520, 880, 0.2, 0.13); osc('sine', 780, 1320, 0.24, 0.07, 0.06); },
  whoosh: () => { nz(0.35, 'bandpass', 850, 0.7, 0.13, 3200); osc('sine', 180, 520, 0.32, 0.055); },
  repair: () => { osc('triangle', 280, 520, 0.16, 0.08); osc('square', 760, 1200, 0.045, 0.035, 0.12); osc('triangle', 520, 900, 0.24, 0.11, 0.2); },
  boom: () => { nz(0.9, 'lowpass', 400, 0.8, 0.5, 60); osc('sine', 80, 30, 0.8, 0.3); },
  water: () => { nz(0.7, 'bandpass', 900, 0.8, 0.25, 250); nz(0.3, 'highpass', 2500, 0.5, 0.06); },
  roar: () => { osc('sawtooth', 70, 45, 1.4, 0.16); osc('sawtooth', 74, 40, 1.4, 0.12, 0.05); nz(1.4, 'lowpass', 300, 1, 0.2, 120); },
  // arcade (cat gates)
  shot: () => { osc('square', 1500 + Math.random() * 300, 700, 0.025, 0.008); nz(0.025, 'highpass', 5000, 0.7, 0.012); },
  pop: () => osc('sine', 700 + Math.random() * 300, 1400, 0.06, 0.04),
  hit: () => nz(0.04, 'bandpass', 2400, 1.4, 0.035),
  kill: () => { osc('square', 380 + Math.random() * 120, 110, 0.07, 0.035); nz(0.06, 'lowpass', 1600, 0.9, 0.05); },
  gate: () => { osc('triangle', 392, 784, 0.18, 0.11); osc('triangle', 523, 1046, 0.2, 0.09, 0.07); osc('triangle', 659, 1318, 0.24, 0.08, 0.14); },
  gateBad: () => { osc('sawtooth', 330, 110, 0.4, 0.1); nz(0.3, 'lowpass', 500, 0.8, 0.12); },
  hurt: () => { osc('sawtooth', 220, 90, 0.16, 0.07); nz(0.12, 'lowpass', 700, 1, 0.09); },
  crack: () => nz(0.05, 'bandpass', 1200 + Math.random() * 800, 2, 0.05),
  win: () => { osc('triangle', 523, 1046, 0.4, 0.14); osc('triangle', 659, 1318, 0.4, 0.1, 0.12); osc('triangle', 784, 1568, 0.6, 0.1, 0.24); },
  kick: () => osc('sine', 130, 42, 0.13, 0.16),
  hat: () => nz(0.03, 'highpass', 8000, 0.6, 0.025),
  snare: () => nz(0.1, 'bandpass', 1800, 0.7, 0.06),
  thud: () => { nz(0.18, 'lowpass', 220, 0.7, 0.32, 65); osc('sine', 100, 48, 0.16, 0.12); },
  blip: () => osc('square', 600, 900, 0.08, 0.1),
  over: () => osc('sawtooth', 300, 60, 0.5, 0.15),
  fix: () => osc('triangle', 500, 1000, 0.18, 0.18),
  bad: () => osc('sawtooth', 160, 90, 0.3, 0.15),
  meow: () => { osc('triangle', 500, 900, 0.18, 0.12); osc('triangle', 900, 450, 0.28, 0.1, 0.16); },
  glass: () => {
    nz(0.16, 'lowpass', 2200, 0.7, 0.32, 500);
    [2637, 3136, 3951, 2349, 4186, 2794].forEach((f, i) => osc('sine', f, f * 0.985, 0.22 + (i % 3) * 0.08, 0.03, i * 0.05));
  },
  horn: () => { osc('sawtooth', 220, 205, 0.42, 0.1); osc('sawtooth', 277, 260, 0.42, 0.075, 0.04); },
  chat: () => { osc('sine', 880, 1320, 0.08, 0.06); osc('sine', 1320, 1760, 0.1, 0.04, 0.07); },
  join: () => { osc('triangle', 440, 660, 0.15, 0.08); osc('triangle', 660, 990, 0.2, 0.07, 0.12); },
  card: () => nz(0.08, 'bandpass', 2600, 0.8, 0.12, 1200),
  shuffle: () => { for (let i = 0; i < 6; i++) nz(0.05, 'bandpass', 2400, 0.8, 0.08, 1400, i * 0.06); },
  chips: () => { osc('sine', 3200, 3000, 0.05, 0.04); osc('sine', 2700, 2600, 0.06, 0.035, 0.05); },
  web: () => { nz(0.13, 'bandpass', 2600, 3, 0.26, 7000); osc('triangle', 1500, 380, 0.09, 0.06); },
  webHit: () => { osc('sine', 150, 80, 0.1, 0.1); nz(0.06, 'lowpass', 900, 0.8, 0.08); },
  noGrip: () => osc('square', 220, 140, 0.08, 0.04),
  // guns (recorded layers in Samples.ts; these are the fallbacks while loading)
  gunP: () => { nz(0.12, 'lowpass', 2600, 0.7, 0.32, 300); osc('square', 220, 60, 0.08, 0.06); },
  gunS: () => { nz(0.07, 'lowpass', 3200, 0.7, 0.22, 500); osc('square', 260, 80, 0.05, 0.04); },
  gunSG: () => { nz(0.3, 'lowpass', 1500, 0.6, 0.5, 120); osc('sine', 110, 35, 0.25, 0.2); },
  gunR: () => { nz(0.35, 'lowpass', 2200, 0.6, 0.45, 150); osc('sawtooth', 180, 40, 0.2, 0.08); },
  gunL: () => { nz(0.5, 'bandpass', 700, 0.6, 0.3, 2600); osc('sine', 90, 50, 0.3, 0.15); },
  reload: () => { osc('square', 900, 700, 0.03, 0.05); osc('square', 600, 500, 0.04, 0.05, 0.22); },
  hitmark: () => osc('square', 1900, 1700, 0.03, 0.05),
  empty: () => osc('square', 1300, 1200, 0.015, 0.04),
  spit: () => { osc('sine', 900, 420, 0.06, 0.05); nz(0.04, 'bandpass', 2400, 1, 0.04); },
  eat: () => { osc('sine', 420, 980, 0.09, 0.08); osc('sine', 700, 1400, 0.08, 0.04, 0.05); },
  swish: () => nz(0.16, 'bandpass', 1200, 0.8, 0.06, 3200),
  lob: () => { osc('sine', 300, 160, 0.12, 0.07); nz(0.12, 'bandpass', 800, 0.8, 0.04, 2000); },
  spark: () => osc('square', 1400, 700, 0.06, 0.035),
  coin: () => { osc('sine', 2093, 2093, 0.18, 0.06); osc('sine', 2637, 2637, 0.3, 0.05, 0.07); },
} satisfies Record<string, () => void>;
export type SfxName = keyof typeof SFX;

/** Continuous sounds (engine hum, wind, tyre squeal): created on first use, faded with `set`. */
interface Loop { g: GainNode; f: BiquadFilterNode; o: OscillatorNode[]; s?: AudioBufferSourceNode }
const loops = new Map<string, Loop>();
function loopOf(name: string, kind: 'hum' | 'noise'): Loop | null {
  if (!ctx) return null;
  let l = loops.get(name);
  if (l) return l;
  const g = ctx.createGain();
  g.gain.value = 0;
  const f = ctx.createBiquadFilter();
  f.connect(g).connect(sfxBus);
  l = { g, f, o: [] };
  if (kind === 'hum') {
    f.type = 'lowpass';
    f.Q.value = 2.5;
    for (const [type, mul, gain] of [['sawtooth', 1, 0.5], ['square', 0.5, 0.35], ['sawtooth', 2.01, 0.15]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 40 * mul;
      const og = ctx.createGain();
      og.gain.value = gain;
      o.connect(og).connect(f);
      o.start();
      (o as OscillatorNode & { mul: number }).mul = mul;
      l.o.push(o);
    }
  } else {
    f.type = 'bandpass';
    f.Q.value = 0.9;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.connect(f);
    s.start(0, Math.random());
    l.s = s;
  }
  loops.set(name, l);
  return l;
}

const lastPlayed: Partial<Record<string, number>> = {};
let surface: Surface = 'wood';
let world = 'room';
export const Audio = {
  /** Must be called from a user gesture. */
  unlock(): void {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return;
    }
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    master = ctx.createGain();
    master.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    Audio.applyVolume();
    Samples.preloadWorld(ctx, world, surface);
  },
  applyVolume(): void {
    if (!ctx) return;
    master.gain.value = Save.get('vol', 0.8);
    musicBus.gain.value = Save.get('music', 0.5) * 0.35;
  },
  sfx(n: SfxName): void {
    if (!ctx) return;
    // same sound at most every 35 ms, so arcade bursts don't clip
    const now = ctx.currentTime;
    if (now - (lastPlayed[n] ?? -1) < 0.035) return;
    lastPlayed[n] = now;
    if (!Samples.play(ctx, sfxBus, n, surface)) SFX[n]();
  },
  /** Called on world entry: sets the floor sound and fetches the world's samples. */
  enterWorld(id: string): void {
    world = id;
    surface = SURFACE[id] ?? 'wood';
    if (ctx) Samples.preloadWorld(ctx, world, surface);
  },
  /** Floor under the player, for footsteps (e.g. the room's rug is carpet). */
  set surface(s: Surface) {
    if (s === surface) return;
    surface = s;
    if (ctx) Samples.load(ctx, ['step'], s);
  },
  get surface() {
    return surface;
  },
  /** Plain tone, e.g. for melody pads. */
  tone(freq: number, dur = 0.4, type: Osc = 'triangle', gain = 0.25): void {
    if (ctx) osc(type, freq, freq, dur, gain);
  },
  get ctx() {
    return ctx;
  },
  /** Engine-like hum: gain 0 fades it out. `freq` = base pitch in Hz (≈ 35 idle … 160 redline). */
  hum(name: string, gain: number, freq: number): void {
    const l = gain > 0.001 || loops.has(name) ? loopOf(name, 'hum') : null;
    if (!l || !ctx) return;
    const t = ctx.currentTime;
    l.g.gain.setTargetAtTime(gain, t, 0.08);
    for (const o of l.o) o.frequency.setTargetAtTime(freq * (o as OscillatorNode & { mul: number }).mul, t, 0.06);
    l.f.frequency.setTargetAtTime(freq * 5 + 200, t, 0.08);
  },
  /** Filtered noise loop (wind, tyre squeal). `freq` = band centre. */
  hiss(name: string, gain: number, freq: number, q = 0.9): void {
    const l = gain > 0.001 || loops.has(name) ? loopOf(name, 'noise') : null;
    if (!l || !ctx) return;
    const t = ctx.currentTime;
    l.g.gain.setTargetAtTime(gain, t, 0.1);
    l.f.frequency.setTargetAtTime(freq, t, 0.12);
    l.f.Q.value = q;
  },
  /** Stop every continuous sound (world change). */
  stopLoops(): void {
    for (const l of loops.values()) {
      try { l.o.forEach((o) => o.stop()); l.s?.stop(); } catch { /* already stopped */ }
      l.g.disconnect();
    }
    loops.clear();
  },
  get musicBus() {
    return musicBus;
  },
  /** Bus for mini-game synths that build their own sounds (same volume as SFX). */
  get sfxBus() {
    return sfxBus;
  },
};
