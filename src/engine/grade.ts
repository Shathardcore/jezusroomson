/**
 * The classic JEZUSROOMSON look as one post effect: chromatic aberration at the edges,
 * ACES-like curve, saturation / contrast / tint / lifted shadows, vignette and film grain.
 * Per-world presets (ported from the classic `gfx` module) blend smoothly on world change.
 */
import * as THREE from 'three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';

const frag = /* glsl */ `
uniform float uT, uVig, uGr, uSat, uCon, uExp, uCA, uSepia, uMirror;
uniform vec3 uTint, uLift;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4)) - .055, step(.0031308, c)); }
vec3 toLin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); }
float h1(float x){ return fract(sin(x*91.345)*47453.5453); }
// NG+ mirror cycle: hue shift like the classic CSS hue-rotate(-28deg)
vec3 hueRot(vec3 c, float a){
  const mat3 toY = mat3(.299, .596, .211, .587, -.274, -.523, .114, -.322, .312);
  const mat3 toR = mat3(1., 1., 1., .956, -.272, -1.106, .621, -.647, 1.703);
  vec3 y = toY*c; float h = atan(y.z, y.y) + a, ch = length(y.yz);
  return toR*vec3(y.x, ch*cos(h), ch*sin(h));
}
void mainImage(const in vec4 inputColor, const in vec2 uv0, out vec4 outputColor){
  vec2 uv = uMirror > .5 ? vec2(1. - uv0.x, uv0.y) : uv0;
  vec2 d = uv - .5; float r = dot(d, d);
  vec3 c;
  c.r = texture2D(inputBuffer, uv + d*uCA*r*4.).r;
  c.g = uMirror > .5 ? texture2D(inputBuffer, uv).g : inputColor.g;
  c.b = texture2D(inputBuffer, uv - d*uCA*r*4.).b;
  c = aces(c*uExp*uTint);
  c = toSRGB(c) + uLift;
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, uSat);
  c = (c - .5)*uCon + .5;
  if (uMirror > .5) { c = hueRot(c, -.49); c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.25); c = (c - .5)*1.05 + .5; }
  if (uSepia > .001) {
    // NG+ film cycle: sepia print, faded, flickering, with scratches running down the frame
    vec3 sp = vec3(dot(c, vec3(.393, .769, .189)), dot(c, vec3(.349, .686, .168)), dot(c, vec3(.272, .534, .131)));
    c = mix(c, sp, .82*uSepia);
    c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1. - .3*uSepia);
    c = (c - .5)*(1. + .08*uSepia) + .5;
    float f = floor(uT*12.);
    c *= 1. - uSepia*(.03 + .05*h1(f + 7.));
    float x1 = h1(f), x2 = h1(f + 3.1);
    c += uSepia*.45*step(.55, h1(f + 1.7))*(1. - smoothstep(.0006, .0022, abs(uv0.x - x1)));
    c -= uSepia*.3*step(.8, h1(f + 5.3))*(1. - smoothstep(0., .0022, abs(uv0.x - x2)));
  }
  c *= 1. - uVig*(1. + .35*uSepia)*smoothstep(.08, .55, r*1.7);
  float n = fract(sin(dot(uv*resolution + fract(uT)*97., vec2(12.9898, 78.233)))*43758.5453);
  c += (n - .5)*(uGr + .07*uSepia);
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
  backrooms: P(1.02, 0.85, 1.08, [1.06, 1.0, 0.82], [0.02, 0.014, 0], 0.55, 0.85, 0.7, 0.008),
  drawn: P(1.12, 1.12, 1.02, [1.0, 1.0, 0.98], [0.02, 0.02, 0.02], 0.35, 0.95, 0.35, 0.003),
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
        ['uCA', new THREE.Uniform(0.006)], ['uSepia', new THREE.Uniform(0)], ['uMirror', new THREE.Uniform(0)], ['uTint', new THREE.Uniform(new THREE.Vector3(1, 1, 1))], ['uLift', new THREE.Uniform(new THREE.Vector3())],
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
  private sepia = 0;
  private sepiaT = 0;
  /** NG+ cycle look: sepia film strength (0..1) and mirrored picture. */
  cycle(sepia: number, mirror: boolean) {
    this.sepiaT = this.sepia = sepia;
    this.uniforms.get('uMirror')!.value = mirror ? 1 : 0;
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
    this.sepia += (this.sepiaT - this.sepia) * k;
    u.get('uSepia')!.value = this.sepia;
    return [c[5], c[6]];
  }
}
