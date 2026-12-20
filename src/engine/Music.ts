/**
 * The classic game's own background music, ported note for note from the `music` module:
 * one generative WebAudio track per mood (chords + bass + arpeggio + drums + pad, with a
 * small echo for air). Game sets `Music.resolve` to pick the mood; null = silence (a
 * mini-game with its own soundtrack, the rhythm game, cutscenes).
 */
import { Audio } from './Audio';

export type MusicMood = 'room' | 'city' | 'night' | 'nether' | 'flight' | 'island' | 'fight';
type Inst = 'ep' | 'pl' | 'bell' | 'mar' | 'sq';
type Pat = (number | null)[];
interface Track {
  bpm: number; sw: number; ch: [number, number[]][];
  bass: Pat; arp: Pat; arpO: number; arpI: Inst;
  kick: number[]; snare: number[]; hat: number[];
  pad: number; dv: number; crackle?: boolean; drone?: boolean;
}
const _ = null;
const T: Record<MusicMood, Track> = {
  room: { bpm: 72, sw: 0.12, ch: [[53, [0, 4, 7, 11]], [52, [0, 3, 7, 10]], [50, [0, 3, 7, 10]], [48, [0, 4, 7, 11]]], bass: [0, _, _, _, _, _, 7, _, 0, _, _, _, _, _, _, _], arp: [0, _, 2, _, 1, _, 3, _, 2, _, 1, _, _, _, 2, _], arpO: 24, arpI: 'ep', kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1], pad: 0.5, dv: 0.5, crackle: true },
  city: { bpm: 92, sw: 0.08, ch: [[57, [0, 3, 7]], [53, [0, 4, 7]], [48, [0, 4, 7]], [55, [0, 4, 7]]], bass: [0, _, 0, _, _, 0, _, 7, 0, _, 0, _, _, 0, 12, _], arp: [0, 1, 2, 1, 0, 1, 2, 3, 0, 1, 2, 1, 3, 2, 1, 0], arpO: 24, arpI: 'pl', kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1], hat: [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0], pad: 0.35, dv: 0.8 },
  night: { bpm: 84, sw: 0.05, ch: [[50, [0, 3, 7]], [46, [0, 4, 7]], [53, [0, 4, 7]], [49, [0, 4, 7, 10]]], bass: [0, _, _, 0, _, _, 0, _, 0, _, _, 0, _, 7, _, _], arp: [0, _, 1, _, 2, _, 1, _, 0, _, 1, _, 3, _, 2, _], arpO: 24, arpI: 'pl', kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], pad: 0.5, dv: 0.75 },
  nether: { bpm: 60, sw: 0, ch: [[38, [0, 3, 7]], [38, [0, 1, 7]], [36, [0, 3, 7]], [37, [0, 4, 6]]], bass: [0, _, _, _, _, _, _, _, 0, _, _, _, 1, _, _, _], arp: [_, _, _, _, 3, _, _, _, _, _, 2, _, _, _, _, _], arpO: 36, arpI: 'bell', kick: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], snare: Array(16).fill(0), hat: Array(16).fill(0), pad: 0.7, dv: 0.6, drone: true },
  flight: { bpm: 104, sw: 0, ch: [[50, [0, 4, 7]], [57, [0, 4, 7]], [59, [0, 3, 7]], [55, [0, 4, 7]]], bass: [0, _, 0, _, 0, _, 0, _, 0, _, 0, _, 0, _, 7, _], arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 2, 3, 2], arpO: 24, arpI: 'pl', kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], pad: 0.5, dv: 0.8 },
  island: { bpm: 80, sw: 0.1, ch: [[48, [0, 4, 7]], [57, [0, 3, 7]], [53, [0, 4, 7]], [55, [0, 4, 7]]], bass: [0, _, _, 7, _, _, 0, _, 0, _, _, 7, _, 5, _, _], arp: [0, _, 1, 2, _, 1, 0, _, 2, _, 1, 3, _, 2, 1, _], arpO: 24, arpI: 'mar', kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], snare: Array(16).fill(0), hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], pad: 0.3, dv: 0.6 },
  fight: { bpm: 128, sw: 0, ch: [[52, [0, 3, 7]], [52, [0, 3, 7]], [48, [0, 4, 7]], [50, [0, 4, 7]]], bass: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 7, 12, 0], arp: [0, 2, 1, 2, 0, 2, 1, 3, 0, 2, 1, 2, 3, 2, 1, 2], arpO: 24, arpI: 'sq', kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], pad: 0.25, dv: 0.7 },
};
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

let a: AudioContext | null = null;
let bus: GainNode;
let NB: AudioBuffer;
let cur: MusicMood | null = null;
let step = 0, bar = 0, nt = 0;

function init(): boolean {
  if (a) return true;
  const c = Audio.ctx;
  if (!c || !Audio.musicBus) return false;
  a = c;
  bus = c.createGain();
  bus.gain.value = 0;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 7000;
  const dl = c.createDelay(1), fb = c.createGain(), wet = c.createGain();
  dl.delayTime.value = 0.36; fb.gain.value = 0.28; wet.gain.value = 0.18;
  bus.connect(lp).connect(Audio.musicBus);
  bus.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet).connect(Audio.musicBus);
  NB = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = NB.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
function env(g: GainNode, t: number, at: number, d: number, v: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + at);
  g.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
}
function voice(type: OscillatorType, f: number, t: number, d: number, v: number, att = 0.01, cut = 2000, det = 0) {
  const o = a!.createOscillator(), g = a!.createGain(), fl = a!.createBiquadFilter();
  o.type = type; o.frequency.value = f; if (det) o.detune.value = det;
  fl.type = 'lowpass'; fl.frequency.value = cut;
  o.connect(fl).connect(g).connect(bus);
  env(g, t, att, d, v);
  o.start(t); o.stop(t + att + d + 0.05);
}
function inst(k: Inst, f: number, t: number, v: number) {
  switch (k) {
    case 'ep': voice('sine', f, t, 1.2, v * 0.9, 0.01, 3000); voice('triangle', f * 2, t, 0.5, v * 0.18, 0.005, 2500); break;
    case 'pl': voice('triangle', f, t, 0.35, v * 0.7, 0.005, 2400); voice('sawtooth', f, t, 0.18, v * 0.12, 0.005, 1500); break;
    case 'bell': voice('sine', f, t, 2.6, v * 0.5, 0.01, 4000); voice('sine', f * 2.76, t, 1.2, v * 0.15, 0.01, 4000); break;
    case 'mar': voice('sine', f, t, 0.45, v * 0.9, 0.004, 3000); voice('sine', f * 4, t, 0.08, v * 0.15, 0.002, 5000); break;
    case 'sq': voice('square', f, t, 0.12, v * 0.25, 0.004, 1800); break;
  }
}
function noise(t: number, d: number, v: number, type: BiquadFilterType, f: number) {
  const s = a!.createBufferSource(), fl = a!.createBiquadFilter(), g = a!.createGain();
  s.buffer = NB; fl.type = type; fl.frequency.value = f;
  s.connect(fl).connect(g).connect(bus);
  env(g, t, 0.002, d, v);
  s.start(t, Math.random() * 0.5); s.stop(t + d + 0.05);
}
function drum(k: 'kick' | 'snare' | 'hat', t: number, tr: Track) {
  if (k === 'kick') {
    const o = a!.createOscillator(), g = a!.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
    o.connect(g).connect(bus);
    env(g, t, 0.003, 0.28, 0.5 * tr.dv);
    o.start(t); o.stop(t + 0.35);
  } else if (k === 'snare') {
    noise(t, 0.16, 0.16 * tr.dv, 'bandpass', 1800);
    voice('triangle', 190, t, 0.08, 0.12 * tr.dv, 0.002, 2000);
  } else noise(t, 0.04, 0.05 * tr.dv, 'highpass', 7000);
}
function sched() {
  const tr = cur && T[cur];
  if (!a || !tr) return;
  const sp = 60 / tr.bpm / 4;
  if (nt < a.currentTime) nt = a.currentTime + 0.05; // tab was asleep: don't burst-play the backlog
  while (nt < a.currentTime + 0.25) {
    const s = step % 16, c = tr.ch[Math.floor(step / 16) % tr.ch.length], t = nt + (s % 2 ? tr.sw * sp : 0);
    if (s === 0) {
      bar++;
      c[1].forEach((iv, j) => voice('sawtooth', midi(c[0] + iv + 12), nt, sp * 15, 0.025 * tr.pad, sp * 4, 900, j * 7 - 10));
      if (tr.drone) voice('sawtooth', midi(c[0] - 12), nt, sp * 16, 0.05, sp * 6, 300);
    }
    const b = tr.bass[s];
    if (b !== null) voice('triangle', midi(c[0] - 12 + b), t, sp * 2.4, 0.16, 0.01, 700);
    const ap = tr.arp[s];
    if (ap !== null && !(bar % 4 === 0 && s > 11)) {
      const iv = c[1][ap % c[1].length] + (ap >= c[1].length ? 12 : 0);
      inst(tr.arpI, midi(c[0] + tr.arpO - 12 + iv), t, 0.11);
    }
    if (tr.kick[s]) drum('kick', t, tr);
    if (tr.snare[s]) drum('snare', t, tr);
    if (tr.hat[s]) drum('hat', t, tr);
    if (tr.crackle && Math.random() < 0.25) noise(t + Math.random() * sp, 0.01, 0.012, 'highpass', 3000);
    step++;
    nt += sp;
  }
}

// musicBus already carries the user's music volume (×0.35); 1.6 gives the classic's ×0.55.
const LEVEL = 1.6;
function tick() {
  if (!Audio.ctx || Audio.ctx.state !== 'running' || !init()) return;
  const r = Music.resolve();
  const m = r?.mood ?? null;
  let tv = 0;
  if (m !== cur) {
    // fade the old track out first, then switch
    if (bus.gain.value < 0.002 || !cur) { cur = m; step = 0; bar = 0; nt = a!.currentTime + 0.1; }
  } else if (m) tv = LEVEL * (r!.dim ? 0.6 : 1);
  bus.gain.setTargetAtTime(tv, a!.currentTime, m !== cur ? 0.25 : 0.6);
  if (cur) sched();
}
setInterval(tick, 60);

export const Music = {
  /** Set by Game: current mood, and `dim` while a menu is open. */
  resolve: (): { mood: MusicMood | null; dim?: boolean } | null => null,
  get current() { return cur; },
};
