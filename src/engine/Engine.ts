/**
 * Renderer + post-processing + main loop.
 * Quality presets trade shadows / bloom / AA / resolution for speed.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { GradeEffect } from './grade';
import { onHiddenTick } from './ticker';
import { Save } from './Save';

export type Quality = 'low' | 'medium' | 'high';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 900);
  private composer!: EffectComposer;
  private bloom!: BloomEffect;
  private ao!: N8AOPostPass;
  readonly grade = new GradeEffect();
  private updaters = new Set<(dt: number, t: number) => void>();
  private last = performance.now();
  private elapsed = 0;
  quality: Quality;
  paused = false;
  /** Skip drawing the 3D scene (a full-screen 2D mini-game covers it). Updates keep running. */
  hidden = false;
  /** Smoothed FPS for the debug overlay / auto quality. */
  fps = 60;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.quality = Save.get<Quality>('quality', matchMedia('(pointer:coarse)').matches ? 'low' : 'high');
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera.rotation.order = 'YXZ';
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();
    this.buildComposer();
    this.applyQuality(this.quality);
    addEventListener('resize', () => this.resize());
    this.resize();
    requestAnimationFrame(this.frame);
  }

  private buildComposer() {
    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // ambient occlusion: soft contact shadows in corners and under objects
    this.ao = new N8AOPostPass(this.scene, this.camera, innerWidth, innerHeight);
    Object.assign(this.ao.configuration, { aoRadius: 0.8, distanceFalloff: 0.6, intensity: 2.2, gammaCorrection: false });
    this.composer.addPass(this.ao);
    this.bloom = new BloomEffect({ intensity: 1.1, luminanceThreshold: 0.75, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.7 });
    const smaa = new SMAAEffect({ preset: SMAAPreset.HIGH });
    this.composer.addPass(new EffectPass(this.camera, this.bloom));
    this.composer.addPass(new EffectPass(this.camera, smaa));
    // the classic look: aberration, ACES curve, grading, vignette, grain (per-world presets)
    this.composer.addPass(new EffectPass(this.camera, this.grade));
  }

  applyQuality(q: Quality): void {
    this.quality = q;
    Save.set('quality', q);
    const dpr = Math.min(devicePixelRatio, q === 'high' ? 1.5 : q === 'medium' ? 1.25 : 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.renderer.shadowMap.needsUpdate = true;
    this.bloom.intensity = q === 'low' ? 0 : 1.1;
    this.ao.enabled = q !== 'low';
    this.ao.setQualityMode(q === 'high' ? 'Medium' : 'Performance');
    // half-res AO: full-res was ~40% of the frame (measured)
    this.ao.configuration.halfRes = true;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) m.needsUpdate = true;
    });
    this.resize();
  }

  /**
   * Render another scene/camera through the same post chain (bloom, grade) — for full-screen
   * 3D mini-games with their own stage. Pass null to go back to the world. AO is skipped there.
   */
  setView(scene: THREE.Scene | null, camera?: THREE.Camera): void {
    this.composer.setMainScene(scene ?? this.scene);
    this.composer.setMainCamera(camera ?? this.camera);
    this.ao.enabled = !scene && this.quality !== 'low';
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  onUpdate(fn: (dt: number, t: number) => void): () => void {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  /** Online: keep updating (without drawing) while the tab is in the background, so nobody waits for me. */
  set keepAlive(on: boolean) {
    this.offHidden?.();
    this.offHidden = on ? onHiddenTick(() => this.step(performance.now(), false)) : null;
  }
  private offHidden: (() => void) | null = null;

  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    this.step(now, true);
  };
  private step(now: number, draw: boolean): void {
    // cap at 60–72 fps: on 120/144 Hz screens rendering every vsync doubled the GPU load for no visible gain
    if (now - this.last < 1000 / 75) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    if (!this.paused) {
      this.elapsed += dt;
      this.updaters.forEach((f) => f(dt, this.elapsed));
    }
    if (this.hidden || !draw) return;
    const [bs, bt] = this.grade.tick(dt, now / 1000, this.quality === 'low' ? 0.02 : 0.035);
    this.bloom.intensity = this.quality === 'low' ? 0 : bs;
    this.bloom.luminanceMaterial.threshold = bt;
    this.composer.render(dt);
  }
}

export function webglAvailable(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}
