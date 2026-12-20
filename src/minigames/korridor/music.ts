/**
 * Procedural dungeon techno for «Которидор». It follows the sim clock (not wall time), so the
 * drop you hear is exactly when the dogs sprint; pausing the sim simply stops scheduling.
 * calm: kick + offbeat hats + arpeggio · build: snare roll + riser · drop: rolling saw bass,
 * claps, 16th hats, chord stab · break: pad only.
 */
import { Audio } from '@/engine/Audio';
import { BAR, type Sec } from './sim';

const STEP = BAR / 16;
const ROOTS = [55, 49, 58.27, 51.91];
const ARP = [0, 3, 7, 10, 12, 10, 7, 3];
const BASS = [0, 0, 3, 5];
const f = (root: number, semi: number) => root * Math.pow(2, semi / 12);

export class KMusic {
  private c: AudioContext | null = Audio.ctx;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private base = 0;
  private step = 0;
  private lastSec: Sec | '' = '';

  constructor() {
    const c = this.c;
    if (!c) return;
    this.bus = c.createGain();
    this.bus.gain.value = 1.4;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.bus.connect(comp);
    comp.connect(Audio.musicBus);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  /** Re-anchor after start / resume so step n plays at base + n·STEP. */
  sync(simT: number): void {
    if (!this.c) return;
    this.base = this.c.currentTime + 0.05 - simT;
    this.step = Math.ceil(simT / STEP);
  }
  update(simT: number, sec: Sec, stage: number, boss: boolean): void {
    if (!this.c || !this.bus) return;
    while (this.step * STEP < simT + 0.15) {
      const at = this.base + this.step * STEP;
      if (at >= this.c.currentTime - 0.01) this.play(this.step, at, sec, stage, boss);
      this.step++;
    }
  }
  stop(): void {
    if (!this.c || !this.bus) return;
    const g = this.bus.gain, t = this.c.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.3);
    const bus = this.bus;
    setTimeout(() => bus.disconnect(), 500);
    this.bus = null;
  }

  private play(n: number, t: number, sec: Sec, stage: number, boss: boolean): void {
    const i = n % 16, bar = Math.floor(n / 16), root = ROOTS[(stage - 1 + (boss ? 1 : 0)) % ROOTS.length];
    if (sec !== this.lastSec && i === 0) {
      if (sec === 'build') this.riser(t, BAR * 2);
      if (sec === 'drop') { this.crash(t); this.stab(t, root); }
      this.lastSec = sec;
    }
    switch (sec) {
      case 'calm':
        if (i % 4 === 0) this.kick(t, 0.8);
        if (i % 4 === 2) this.hat(t, 0.05);
        if (i % 2 === 0) this.tone('triangle', f(root * 4, ARP[(i / 2 + bar) % 8]), t, STEP * 1.6, 0.035);
        if (i === 0 || i === 8) this.tone('sine', f(root, BASS[bar % 4]), t, STEP * 7, 0.22);
        break;
      case 'build': {
        if (i % 4 === 0) this.kick(t, 0.7);
        if (i % 2 === 0) this.hat(t, 0.05);
        const every = bar % 2 === 0 ? 4 : i >= 8 ? 1 : 2;
        if (i % every === 0) this.snare(t, 0.05 + (bar % 2) * 0.04 + i * 0.003);
        this.tone('triangle', f(root * 4, ARP[i % 8]), t, STEP, 0.03);
        break;
      }
      case 'drop':
        if (i % 4 === 0) this.kick(t, 1);
        if (i === 4 || i === 12) this.clap(t);
        this.hat(t, i % 4 === 2 ? 0.08 : 0.035);
        if (i % 4 !== 0) this.bass(t, f(root, BASS[bar % 4] + (i % 4 === 3 ? 12 : 0)));
        if (i % 8 === 6) this.tone('square', f(root * 8, ARP[(bar * 3 + i) % 8]), t, STEP, 0.02);
        break;
      case 'break':
        if (i === 0) for (const s of [0, 3, 7]) this.tone('sine', f(root * 4, s + BASS[bar % 4]), t, BAR, 0.04);
        if (i % 8 === 4) this.hat(t, 0.025);
        break;
    }
  }
  private env(t: number, dur: number, v: number): GainNode {
    const g = this.c!.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    g.connect(this.bus!);
    return g;
  }
  private tone(type: OscillatorType, fr: number, t: number, dur: number, v: number): void {
    const o = this.c!.createOscillator();
    o.type = type; o.frequency.value = fr;
    o.connect(this.env(t, dur, v));
    o.start(t); o.stop(t + dur + 0.05);
  }
  private kick(t: number, v: number): void {
    const o = this.c!.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    o.connect(this.env(t, 0.32, 0.9 * v));
    o.start(t); o.stop(t + 0.4);
  }
  private nz(t: number, dur: number, type: BiquadFilterType, fr: number, q: number, v: number): BiquadFilterNode {
    const s = this.c!.createBufferSource();
    s.buffer = this.noise; s.loop = true;
    const b = this.c!.createBiquadFilter();
    b.type = type; b.frequency.value = fr; b.Q.value = q;
    s.connect(b); b.connect(this.env(t, dur, v));
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return b;
  }
  private hat(t: number, v: number): void { this.nz(t, 0.04, 'highpass', 8000, 0.7, v); }
  private snare(t: number, v: number): void { this.nz(t, 0.12, 'bandpass', 1800, 0.8, v * 2); this.tone('triangle', 190, t, 0.08, v); }
  private clap(t: number): void { for (let k = 0; k < 3; k++) this.nz(t + k * 0.012, 0.14, 'bandpass', 1300, 1.2, 0.22); }
  private crash(t: number): void { this.nz(t, 1.6, 'highpass', 5000, 0.5, 0.12); }
  private bass(t: number, fr: number): void {
    const o = this.c!.createOscillator(), b = this.c!.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = fr;
    b.type = 'lowpass'; b.Q.value = 6;
    b.frequency.setValueAtTime(1400, t); b.frequency.exponentialRampToValueAtTime(220, t + STEP * 0.9);
    o.connect(b); b.connect(this.env(t, STEP * 0.95, 0.2));
    o.start(t); o.stop(t + STEP + 0.05);
  }
  private stab(t: number, root: number): void {
    for (const s of [12, 15, 19]) {
      const o = this.c!.createOscillator(), b = this.c!.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = f(root * 2, s);
      b.type = 'lowpass'; b.frequency.setValueAtTime(3000, t); b.frequency.exponentialRampToValueAtTime(300, t + 0.6);
      o.connect(b); b.connect(this.env(t, 0.7, 0.07));
      o.start(t); o.stop(t + 0.8);
    }
  }
  private riser(t: number, dur: number): void {
    const b = this.nz(t, dur, 'bandpass', 400, 2, 0.001);
    b.frequency.setValueAtTime(400, t);
    b.frequency.exponentialRampToValueAtTime(7000, t + dur);
    // nz() starts quiet: swell it up instead of decaying
    const g = this.c!.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + dur);
    b.disconnect();
    b.connect(g); g.connect(this.bus!);
  }
}
