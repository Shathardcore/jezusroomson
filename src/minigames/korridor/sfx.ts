/**
 * «Которидор» sound mixer. The run fires dozens of hits a second (4 beams + kittens + chain
 * lightning), so every game sound goes through here: its own gain, a minimum gap per sound, a
 * cap on voices per 120 ms (low-priority sounds drop first), and a soft duck while the music drops.
 * Recorded samples play through a local bus; a few sounds are small synths that fit better
 * than any sample (armor tink, lightning crackle, crate knock).
 */
import { Audio, type SfxName } from '@/engine/Audio';
import { Samples } from '@/engine/Samples';

type Synth = 'tink' | 'crackle' | 'knock' | 'crunch';
interface Mix { s: SfxName | Synth; g: number; gap: number; pri: 0 | 1 | 2 }
const MIX: Record<string, Mix> = {
  pew: { s: 'shot', g: 0.55, gap: 0.07, pri: 0 },
  yarn: { s: 'thud', g: 0.35, gap: 0.12, pri: 0 },
  hit: { s: 'hit', g: 0.3, gap: 0.09, pri: 0 },
  clang: { s: 'tink', g: 0.035, gap: 0.14, pri: 0 },
  break: { s: 'crack', g: 0.45, gap: 0.12, pri: 1 },
  die: { s: 'kill', g: 0.55, gap: 0.06, pri: 0 },
  zap: { s: 'crackle', g: 0.05, gap: 0.2, pri: 0 },
  bounce: { s: 'pop', g: 0.2, gap: 0.12, pri: 0 },
  spit: { s: 'pop', g: 0.22, gap: 0.3, pri: 0 },
  knock: { s: 'knock', g: 0.2, gap: 0.1, pri: 0 },
  coin: { s: 'coin', g: 0.45, gap: 0.05, pri: 1 },
  roll: { s: 'thud', g: 0.6, gap: 0.3, pri: 1 },
  boom: { s: 'boom', g: 0.55, gap: 0.15, pri: 1 },
  slam: { s: 'boom', g: 0.7, gap: 0.2, pri: 2 },
  howl: { s: 'roar', g: 1, gap: 1.2, pri: 2 },
  boss: { s: 'roar', g: 1, gap: 1, pri: 2 },
  dash: { s: 'whoosh', g: 0.8, gap: 0.1, pri: 2 },
  hurt: { s: 'hurt', g: 1, gap: 0.1, pri: 2 },
  chest: { s: 'crunch', g: 1, gap: 0.1, pri: 2 },
};
const SAMPLED = [...new Set(Object.values(MIX).map((m) => m.s))].filter((s) => !['tink', 'crackle', 'knock', 'crunch'].includes(s)) as SfxName[];

export class KSfx {
  private c = Audio.ctx;
  private bus: GainNode | null = null;
  private last: Record<string, number> = {};
  private recent: number[] = [];
  private noise: AudioBuffer | null = null;

  constructor() {
    const c = this.c;
    if (!c) return;
    this.bus = c.createGain();
    this.bus.gain.value = 0.85;
    this.bus.connect(Audio.sfxBus);
    Samples.load(c, [...SAMPLED, 'pickup'], Audio.surface);
    this.noise = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  play(n: string): void {
    const c = this.c, m = MIX[n];
    if (!c || !this.bus || !m) return;
    const now = c.currentTime;
    if (now - (this.last[n] ?? -9) < m.gap) return;
    this.recent = this.recent.filter((t) => now - t < 0.12);
    if (this.recent.length >= (m.pri === 0 ? 4 : m.pri === 1 ? 7 : 12)) return;
    this.last[n] = now; this.recent.push(now);
    if (m.s === 'tink') return this.tink(now, m.g);
    if (m.s === 'crackle') return this.crackle(now, m.g);
    if (m.s === 'knock') return this.knock(now, m.g);
    if (m.s === 'crunch') { this.crunch(now); return; }
    const g = c.createGain();
    g.gain.value = m.g;
    g.connect(this.bus);
    if (!Samples.play(c, g, m.s, Audio.surface)) {
      g.disconnect();
      // roar (and anything still loading) has no local route: play it through the shared mixer
      if (m.s === 'roar' || m.pri === 2) Audio.sfx(m.s);
    } else setTimeout(() => g.disconnect(), 3000);
  }
  /** Lower the effects a bit while the music drops, so the drop is heard. */
  duck(on: boolean): void {
    if (!this.c || !this.bus) return;
    this.bus.gain.setTargetAtTime(on ? 0.62 : 0.85, this.c.currentTime, 0.15);
  }
  stop(): void {
    this.bus?.disconnect();
    this.bus = null;
  }

  private env(t: number, dur: number, v: number): GainNode {
    const g = this.c!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.bus!);
    setTimeout(() => g.disconnect(), (dur + 0.3) * 1000);
    return g;
  }
  private osc(type: OscillatorType, f0: number, f1: number, t: number, dur: number, v: number): void {
    const o = this.c!.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(this.env(t, dur, v)); o.start(t); o.stop(t + dur + 0.02);
  }
  private nz(t: number, dur: number, type: BiquadFilterType, fr: number, q: number, v: number): void {
    const s = this.c!.createBufferSource(), b = this.c!.createBiquadFilter();
    s.buffer = this.noise; b.type = type; b.frequency.value = fr; b.Q.value = q;
    s.connect(b); b.connect(this.env(t, dur, v));
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
  }
  /** small metallic tink: shots glancing off a dog's shield */
  private tink(t: number, v: number): void {
    const f = 2300 + Math.random() * 500;
    this.osc('sine', f, f * 0.98, t, 0.09, v);
    this.osc('sine', f * 1.51, f * 1.49, t, 0.06, v * 0.5);
  }
  /** short electric crackle for chain lightning */
  private crackle(t: number, v: number): void {
    this.nz(t, 0.07, 'bandpass', 3200, 1.5, v * 2.2);
    this.osc('square', 900 + Math.random() * 300, 300, t, 0.05, v * 0.35);
  }
  /** hollow wooden knock: hitting the coin crate */
  private knock(t: number, v: number): void {
    this.osc('triangle', 260 + Math.random() * 40, 140, t, 0.08, v);
    this.nz(t, 0.05, 'bandpass', 900, 1.2, v * 0.8);
  }
  /** the crate bursts: crunch of planks, low thump, then a shower of coins */
  private crunch(t: number): void {
    this.nz(t, 0.18, 'lowpass', 1400, 0.8, 0.5);
    this.nz(t + 0.02, 0.12, 'bandpass', 2400, 1, 0.25);
    this.osc('sine', 120, 45, t, 0.25, 0.5);
    const c = this.c!;
    const g = c.createGain(); g.gain.value = 0.5; g.connect(this.bus!);
    if (!Samples.play(c, g, 'pickup', Audio.surface)) g.disconnect(); else setTimeout(() => g.disconnect(), 3000);
    for (let i = 0; i < 6; i++) {
      const f = [2093, 2637, 3136, 2349, 2794, 3520][i];
      this.osc('sine', f, f, t + 0.06 + i * 0.045, 0.16, 0.05);
    }
  }
}
