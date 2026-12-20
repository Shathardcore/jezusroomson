/**
 * Procedural dungeon techno for «Которидор». It follows the sim clock (not wall time), so the
 * drop you hear is exactly when the dogs sprint; pausing the sim simply stops scheduling.
 * calm: kick + offbeat hats + arpeggio · build: snare roll + riser · drop: rolling saw bass,
 * claps, 16th hats, chord stab · break: pad only.
 * The drop is staged like a club track: during the build a high-pass filter strips the bass away,
 * the last beat goes silent, then everything lands at once (sub drop, crash, wide saw chords, louder bus).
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
  private hp: BiquadFilterNode | null = null;
  private lp: BiquadFilterNode | null = null;
  private k = 0;
  private noise: AudioBuffer | null = null;
  private base = 0;
  private step = 0;
  private lastSec: Sec | '' = '';

  constructor() {
    const c = this.c;
    if (!c) return;
    this.bus = c.createGain();
    this.bus.gain.value = 1.9;
    this.hp = c.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 20;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.bus.connect(this.hp); this.hp.connect(this.lp); this.lp.connect(comp);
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
  update(simT: number, sec: Sec, stage: number, boss: boolean, secK = 0): void {
    if (!this.c || !this.bus) return;
    this.k = secK;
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
      const hp = this.hp!.frequency, lp = this.lp!.frequency, g = this.bus!.gain;
      hp.cancelScheduledValues(t); lp.cancelScheduledValues(t); g.cancelScheduledValues(t);
      if (sec === 'build') { this.riser(t, BAR * 2); hp.setValueAtTime(30, t); hp.exponentialRampToValueAtTime(700, t + BAR * 1.75); lp.setValueAtTime(20000, t); g.setValueAtTime(1.9, t); }
      else if (sec === 'drop') { hp.setValueAtTime(20, t); lp.setValueAtTime(20000, t); g.setValueAtTime(2.5, t); this.impact(t, root); }
      else if (sec === 'break') { hp.setValueAtTime(20, t); lp.setValueAtTime(20000, t); lp.exponentialRampToValueAtTime(800, t + BAR * 0.5); g.setValueAtTime(1.9, t); }
      else { hp.setValueAtTime(20, t); lp.setValueAtTime(20000, t); g.setValueAtTime(1.9, t); }
      this.lastSec = sec;
    }
    // the last beat before a drop is silence: the drop lands on a held breath
    if (sec === 'build' && this.k > 0.875) return;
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
        if (i === 0) this.wide(t, root, BASS[bar % 4]);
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
  /** drop hit: sub drop, crash, stab and a noise slam */
  private impact(t: number, root: number): void {
    const o = this.c!.createOscillator();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(32, t + 1.1);
    o.connect(this.env(t, 1.3, 0.9)); o.start(t); o.stop(t + 1.4);
    this.nz(t, 0.35, 'lowpass', 900, 0.7, 0.35);
    this.crash(t); this.stab(t, root);
  }
  /** wide detuned saw chord held for a bar: the "big" layer that only the drop has */
  private wide(t: number, root: number, semi: number): void {
    for (const s of [0, 7, 12, 15]) for (const d of [-9, 9]) {
      const o = this.c!.createOscillator(), b = this.c!.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = f(root * 2, s + semi); o.detune.value = d;
      b.type = 'lowpass'; b.frequency.value = 2400;
      const g = this.c!.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.018, t + 0.02); g.gain.setTargetAtTime(0.008, t + 0.05, 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + BAR);
      o.connect(b); b.connect(g); g.connect(this.bus!);
      o.start(t); o.stop(t + BAR + 0.05);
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
