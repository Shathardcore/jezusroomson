/** The classic «Глубинный тир» synth set (ported 1:1) plus voices for the new weapons. */
import { Audio } from '@/engine/Audio';

let NB: AudioBuffer | null = null;
const last: Record<string, number> = {};
function ac(): AudioContext | null { return Audio.ctx && Audio.sfxBus ? Audio.ctx : null; }
function nbuf(a: AudioContext) {
  if (!NB) { NB = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  return NB;
}
function nz(d: number, type: BiquadFilterType, f: number, q: number, v: number, del = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + del, s = a.createBufferSource(); s.buffer = nbuf(a);
  const b = a.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
  const g = a.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d);
  s.connect(b).connect(g).connect(Audio.sfxBus); s.start(t, Math.random() * 0.5); s.stop(t + d + 0.05);
}
function osc(type: OscillatorType, f0: number, f1: number, d: number, v: number, del = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + del, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + d);
  o.connect(g).connect(Audio.sfxBus); o.start(t); o.stop(t + d + 0.05);
}
const S: Record<string, () => void> = {
  shot: () => { nz(0.05, 'bandpass', 2800, 1.1, 0.3); osc('sine', 170, 42, 0.13, 0.4); osc('square', 360, 90, 0.05, 0.06); nz(0.3, 'lowpass', 1100, 0.6, 0.08, 0.02); nz(0.25, 'lowpass', 700, 0.6, 0.045, 0.11); nz(0.2, 'lowpass', 500, 0.6, 0.025, 0.22); },
  rapid: () => { nz(0.04, 'bandpass', 3400, 1.2, 0.18); osc('sine', 220, 70, 0.07, 0.22); nz(0.15, 'lowpass', 900, 0.6, 0.04, 0.03); },
  shotgun: () => { nz(0.09, 'bandpass', 1800, 0.7, 0.45); osc('sine', 120, 35, 0.22, 0.5); nz(0.45, 'lowpass', 800, 0.6, 0.16, 0.02); nz(0.35, 'lowpass', 500, 0.6, 0.06, 0.18); osc('square', 700, 500, 0.03, 0.06, 0.32); osc('square', 420, 360, 0.03, 0.06, 0.4); },
  rail: () => { osc('sawtooth', 2400, 160, 0.32, 0.12); osc('sine', 90, 40, 0.3, 0.4); nz(0.3, 'highpass', 3000, 0.6, 0.12); osc('sine', 600, 2400, 0.4, 0.05, 0.12); },
  gl: () => { osc('sine', 140, 60, 0.16, 0.45); nz(0.08, 'lowpass', 900, 0.8, 0.25); osc('square', 300, 200, 0.03, 0.05, 0.1); },
  tesla: () => { for (let i = 0; i < 4; i++) osc('sawtooth', 800 + Math.random() * 1600, 200 + Math.random() * 400, 0.05, 0.05, i * 0.025); nz(0.12, 'highpass', 4000, 0.5, 0.12); },
  hit: () => { osc('triangle', 1100, 1700, 0.045, 0.09); nz(0.03, 'highpass', 4000, 0.7, 0.08); },
  kill: () => { osc('square', 620, 1240, 0.07, 0.05); osc('sine', 260, 70, 0.16, 0.25); nz(0.12, 'bandpass', 1500, 0.8, 0.12); },
  ric: () => { osc('sine', 3200, 1700, 0.16, 0.05); nz(0.05, 'bandpass', 5000, 2, 0.12); },
  bat: () => osc('sawtooth', 2600, 1700, 0.06, 0.018),
  batd: () => osc('sawtooth', 2900, 800, 0.12, 0.045),
  hiss: () => nz(0.45, 'highpass', 3200, 0.5, 0.07),
  boom: () => { nz(0.9, 'lowpass', 420, 0.8, 0.6); osc('sine', 95, 28, 0.7, 0.55); nz(0.5, 'bandpass', 1800, 0.6, 0.12, 0.05); nz(0.6, 'lowpass', 300, 0.6, 0.15, 0.25); },
  hurt: () => { osc('sawtooth', 170, 55, 0.32, 0.22); nz(0.22, 'lowpass', 700, 1, 0.3); },
  gem: () => { osc('sine', 880, 1760, 0.12, 0.1); osc('sine', 1320, 2640, 0.1, 0.06, 0.05); },
  pick: () => { [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, 0.14, 0.09, i * 0.06)); },
  up: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => osc('triangle', f, f * 1.01, 0.16, 0.1, i * 0.05)); osc('sine', 1568, 2093, 0.3, 0.05, 0.25); },
  magout: () => { osc('square', 420, 300, 0.03, 0.07); nz(0.04, 'bandpass', 2500, 2, 0.08); },
  magin: () => { osc('square', 260, 200, 0.04, 0.09); nz(0.05, 'bandpass', 1800, 2, 0.1); },
  cock: () => { osc('square', 600, 500, 0.025, 0.08); osc('square', 380, 320, 0.03, 0.08, 0.07); },
  empty: () => osc('square', 190, 170, 0.04, 0.07),
  wout: () => { osc('triangle', 600, 300, 0.18, 0.07); osc('square', 200, 150, 0.05, 0.05, 0.1); },
  splat: () => { nz(0.25, 'lowpass', 900, 1, 0.3); osc('sine', 210, 60, 0.2, 0.2); },
  roar: () => { osc('sawtooth', 95, 48, 1.3, 0.22); osc('square', 62, 38, 1.3, 0.12); nz(1.3, 'lowpass', 320, 0.7, 0.35); },
  charge: () => { osc('sine', 180, 1300, 1.05, 0.07); osc('triangle', 90, 650, 1.05, 0.05); },
  beam: () => { nz(0.6, 'bandpass', 700, 0.7, 0.35); osc('sawtooth', 110, 90, 0.6, 0.15); },
  clack: () => { osc('square', 110, 70, 0.025, 0.035); osc('square', 120, 80, 0.025, 0.03, 0.11); },
  drip: () => osc('sine', 1900, 850, 0.09, 0.035),
  sec: () => { osc('sine', 55, 72, 1.8, 0.16); osc('sine', 110, 145, 1.8, 0.05); },
  crack: () => { nz(0.4, 'lowpass', 900, 0.8, 0.3); osc('sine', 140, 50, 0.35, 0.25); },
  fire: () => { nz(0.5, 'lowpass', 600, 0.5, 0.12); osc('sine', 120, 240, 0.4, 0.06); },
  win: () => { [392, 523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, 0.5, 0.1, i * 0.12)); },
};
export function mineSfx(n: string) {
  const a = ac(); if (!a || !S[n]) return;
  if (a.currentTime - (last[n] ?? -1) < 0.03) return;
  last[n] = a.currentTime;
  S[n]();
}
/** Rails rumble loop: gain/filter follow cart speed. */
export class Rumble {
  private s: AudioBufferSourceNode | null = null; private g: GainNode | null = null; private b: BiquadFilterNode | null = null;
  on() {
    const a = ac(); if (!a || this.s) return;
    this.s = a.createBufferSource(); this.s.buffer = nbuf(a); this.s.loop = true;
    this.b = a.createBiquadFilter(); this.b.type = 'lowpass'; this.b.frequency.value = 160;
    this.g = a.createGain(); this.g.gain.value = 0;
    this.s.connect(this.b).connect(this.g).connect(Audio.sfxBus); this.s.start();
  }
  set(sp: number) { if (this.g && this.b) { this.g.gain.value = 0.018 + 0.03 * Math.min(1, sp / 11); this.b.frequency.value = 120 + sp * 14; } }
  off() { try { this.s?.stop(); } catch { /* */ } this.s = null; }
}
