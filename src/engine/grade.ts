/**
 * The classic JEZUSROOMSON look as one post effect: chromatic aberration at the edges,
 * ACES-like curve, saturation / contrast / tint / lifted shadows, vignette and film grain.
 * Per-world presets (ported from the classic `gfx` module) blend smoothly on world change.
 */
import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

const frag = /* glsl */ `
uniform float uT, uVig, uGr, uSat, uCon, uExp, uCA;
uniform vec3 uTint, uLift;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4)) - .055, step(.0031308, c)); }
vec3 toLin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  vec2 d = uv - .5; float r = dot(d, d);
  vec3 c;
  c.r = texture2D(inputBuffer, uv + d*uCA*r*4.).r;
  c.g = inputColor.g;
  c.b = texture2D(inputBuffer, uv - d*uCA*r*4.).b;
  c = aces(c*uExp*uTint);
  c = toSRGB(c) + uLift;
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, uSat);
  c = (c - .5)*uCon + .5;
  c *= 1. - uVig*smoothstep(.08, .55, r*1.7);
  float n = fract(sin(dot(uv*resolution + fract(uT)*97., vec2(12.9898, 78.233)))*43758.5453);
  c += (n - .5)*uGr;
  outputColor = vec4(toLin(clamp(c, 0., 1.)), inputColor.a);
}`;

/** [exposure, saturation, contrast, tint, lift, bloom strength, bloom threshold, vignette, CA] */
export type Grade = [number, number, number, [number, number, number], [number, number, number], number, number, number, number];
const P = (e: number, s: number, c: number, t: [number, number, number], l: [number, number, number], bs: number, bt: number, v: number, ca = 0.006): Grade => [e * 0.9, s, c, t, l, bs * 0.62 * 1.6, Math.min(0.96, bt + 0.12), v, ca];
/** Presets from the classic game (same numbers, same 0.9 / 0.62 / +0.12 adjustments). */
export const GRADES: Record<string, Grade> = {
  room: P(0.97, 1.14, 1.1, [1.05, 0.98, 0.95], [0.004, 0, 0.014], 0.75, 0.8, 0.55),
  epilogue: P(0.85, 0.9, 1.12, [1.02, 0.96, 1.0], [0.01, 0.004, 0.02], 0.6, 0.8, 0.7),
  nether: P(0.78, 0.92, 1.18, [1.02, 0.9, 0.95], [0.014, 0, 0.016], 1, 0.78, 0.68),
  city: P(0.95 * 0.9, 1.08 * 1.1, 1.08 * 1.05, [1.02, 0.96, 1.04], [0.012, 0.004, 0.03], 0.85, 0.72, 0.5),
  cityNight: P(0.98, 1.05, 1.12, [1.02, 0.92, 1.06], [0.01, 0, 0.02], 1.05, 0.6, 0.6),
  flight: P(1, 1.18, 1.05, [0.95, 1, 1.07], [0, 0.01, 0.025], 0.9, 0.72, 0.45),
  pool: P(1, 1.1, 1.06, [0.95, 1.02, 1.05], [0, 0.01, 0.02], 0.7, 0.75, 0.5),
  island: P(0.8, 1.3, 1.1, [1.03, 1, 0.96], [0, 0, 0.012], 0.25, 0.97, 0.4),
  table: P(1, 1.06, 1.12, [1.08, 0.96, 0.88], [0.012, 0.004, 0], 0.75, 0.75, 0.72),
  attic: P(0.82, 1.05, 1.14, [1.06, 0.97, 0.9], [0.008, 0.004, 0.016], 0.6, 0.86, 0.72),
  mine: P(0.95, 1.1, 1.12, [1.04, 0.95, 0.92], [0.012, 0.004, 0.01], 1.15, 0.62, 0.62, 0.007),
  korr: P(1, 1.15, 1.08, [1.0, 0.97, 1.05], [0.01, 0, 0.02], 1.1, 0.6, 0.55),
};

export class GradeEffect extends Effect {
  private cur: Grade = structuredClone(GRADES.room);
  private target: Grade = GRADES.room;
  constructor() {
    super('GradeEffect', frag, {
      blendFunction: BlendFunction.SET,
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, THREE.Uniform>([
        ['uT', new THREE.Uniform(0)], ['uVig', new THREE.Uniform(0.5)], ['uGr', new THREE.Uniform(0.035)],
        ['uSat', new THREE.Uniform(1.1)], ['uCon', new THREE.Uniform(1.06)], ['uExp', new THREE.Uniform(1)],
        ['uCA', new THREE.Uniform(0.006)], ['uTint', new THREE.Uniform(new THREE.Vector3(1, 1, 1))], ['uLift', new THREE.Uniform(new THREE.Vector3())],
      ]),
    });
  }
  /** Preset currently blended towards (so an overlay can restore it). */
  key = 'room';
  set(key: string, instant = false) {
    this.key = key;
    this.target = GRADES[key] ?? GRADES.room;
    if (instant) this.cur = structuredClone(this.target);
  }
  /** Blend towards the target preset; returns bloom [strength, threshold] for the engine. */
  tick(dt: number, time: number, grain: number): [number, number] {
    const k = Math.min(1, dt * 2.5), c = this.cur, T = this.target;
    for (let i = 0; i < 9; i++) {
      if (i === 3 || i === 4) for (let j = 0; j < 3; j++) (c[i] as number[])[j] += ((T[i] as number[])[j] - (c[i] as number[])[j]) * k;
      else (c[i] as number) += ((T[i] as number) - (c[i] as number)) * k;
    }
    const u = this.uniforms;
    u.get('uT')!.value = time;
    u.get('uExp')!.value = c[0];
    u.get('uSat')!.value = c[1];
    u.get('uCon')!.value = c[2];
    (u.get('uTint')!.value as THREE.Vector3).set(...c[3]);
    (u.get('uLift')!.value as THREE.Vector3).set(...c[4]);
    u.get('uVig')!.value = c[7];
    u.get('uCA')!.value = c[8];
    u.get('uGr')!.value = grain;
    return [c[5], c[6]];
  }
}
