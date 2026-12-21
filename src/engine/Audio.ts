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

/** Noise burst into a given node (for voices). */
function nzTo(dst: AudioNode, dur: number, type: BiquadFilterType, f: number, q: number, g0: number, at: number) {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(g0, Math.max(at, ctx.currentTime));
  g.gain.exponentialRampToValueAtTime(0.0001, Math.max(at, ctx.currentTime) + dur);
  s.connect(fl).connect(g).connect(dst);
  s.start(Math.max(at, ctx.currentTime), Math.random());
  s.stop(Math.max(at, ctx.currentTime) + dur + 0.02);
}
let hornNode: { g: GainNode; o: OscillatorNode[] } | null = null;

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
  shell: () => { osc('sine', 4200 + Math.random() * 900, 3900, 0.05, 0.025); osc('sine', 6100, 5900, 0.03, 0.012, 0.03); },
  crate: () => { nz(0.22, 'lowpass', 1400, 0.8, 0.4, 260); osc('triangle', 160, 70, 0.14, 0.1); },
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
    if (hornNode) { try { hornNode.o.forEach((o) => o.stop()); } catch { /* stopped */ } hornNode = null; }
  },
  /**
   * Car horn while held: two buzzy disc-horn tones (≈ 410 + 515 Hz) through a soft clipper and the
   * horn's resonance. `on` false fades it out. `far` 0..1 makes it quieter (someone else's car).
   */
  horn(on: boolean, far = 0): void {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (!hornNode) {
      if (!on) return;
      const g = ctx.createGain();
      g.gain.value = 0;
      const sh = ctx.createWaveShaper();
      const cur = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = (i / 255) * 2 - 1; cur[i] = Math.tanh(x * 3.2); }
      sh.curve = cur;
      const bp = ctx.createBiquadFilter();
      bp.type = 'peaking'; bp.frequency.value = 1900; bp.Q.value = 1.2; bp.gain.value = 9;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 4200; lp.Q.value = 0.7;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 280;
      const pre = ctx.createGain();
      pre.gain.value = 0.55;
      pre.connect(sh).connect(hp).connect(bp).connect(lp).connect(g).connect(sfxBus);
      const o: OscillatorNode[] = [];
      for (const [f, a] of [[412, 0.6], [517, 0.5], [824, 0.12]] as const) {
        const os = ctx.createOscillator();
        os.type = 'square';
        os.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = a;
        os.connect(og).connect(pre);
        os.start();
        o.push(os);
      }
      hornNode = { g, o };
    }
    const lvl = on ? 0.085 * (1 - far * 0.85) : 0;
    hornNode.g.gain.cancelScheduledValues(t);
    hornNode.g.gain.setTargetAtTime(lvl, t, on ? 0.012 : 0.04);
    // a real horn sags a little in pitch when it starts
    if (on) for (const [i, os] of hornNode.o.entries()) { const f = [412, 517, 824][i]; os.frequency.setValueAtTime(f * 0.97, t); os.frequency.setTargetAtTime(f, t, 0.05); }
  },
  /**
   * Soft gibberish speech (Sims-like mumble): `n` syllables of formant-filtered voice at `pitch` Hz.
   * Returns its length in seconds. Quiet on purpose: it sits under the music like a voice in a game.
   */
  babble(n: number, pitch = 190, gain = 0.05, seed = Math.random() * 1e6): number {
    if (!ctx) return 0;
    let r = seed % 2147483647 || 1;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const V: [number, number][] = [[750, 1150], [420, 2100], [300, 2500], [520, 880], [360, 760], [640, 1600]];
    let t = ctx.currentTime + 0.02;
    const out = ctx.createGain();
    out.gain.value = gain;
    out.connect(sfxBus);
    const t0 = t;
    for (let i = 0; i < n; i++) {
      const dur = 0.085 + rnd() * 0.11;
      const [f1, f2] = V[(rnd() * V.length) | 0];
      // intonation: a lilt that falls towards the end of the phrase, questions rise
      const f0 = pitch * (1 + (rnd() - 0.5) * 0.22) * (i === n - 1 ? (rnd() < 0.4 ? 1.18 : 0.86) : 1);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f0 * (0.92 + rnd() * 0.14), t + dur);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(1, t + 0.018);
      env.gain.setValueAtTime(1, t + dur * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const a = ctx.createBiquadFilter(), b = ctx.createBiquadFilter();
      a.type = b.type = 'bandpass';
      a.frequency.value = f1; a.Q.value = 6;
      b.frequency.value = f2; b.Q.value = 9;
      const bg = ctx.createGain();
      bg.gain.value = 0.55;
      o.connect(env);
      env.connect(a).connect(out);
      env.connect(b).connect(bg).connect(out);
      o.start(t);
      o.stop(t + dur + 0.02);
      // consonant: a short breathy click before some syllables
      if (rnd() < 0.55) nzTo(out, 0.035, 'bandpass', 2600 + rnd() * 2600, 1.4, 0.5, t - 0.01);
      t += dur + (rnd() < 0.18 ? 0.12 + rnd() * 0.1 : 0.012);
    }
    setTimeout(() => out.disconnect(), (t - t0 + 0.5) * 1000);
    return t - t0;
  },
  get musicBus() {
    return musicBus;
  },
  /** Bus for mini-game synths that build their own sounds (same volume as SFX). */
  get sfxBus() {
    return sfxBus;
  },
};
