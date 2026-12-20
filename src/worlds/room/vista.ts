/**
 * The view out of the room window, as in the classic: the room is the lit window of the house in
 * the flight valley, so the flight scenery (mountains, forest, village, lighthouse, manor, aurora)
 * is baked once into a cube map from the window and shown on a sky sphere, with a live dragon
 * circling the valley in front of it. Baking keeps the room cheap: no extra geometry per frame.
 */
import * as THREE from 'three';
import { disposeTree } from '@/engine/build';
import { makeDragon } from '@/game/props/dragon';

const EYE = new THREE.Vector3(1.4, 2.3, -3.4);

export function windowVista(renderer: THREE.WebGLRenderer, root: THREE.Object3D) {
  const group = new THREE.Group();
  root.add(group);
  let rt: THREE.WebGLCubeRenderTarget | null = null;
  let dead = false;

  void import('../flight/layout').then(({ buildFlight }) => {
    if (dead) return;
    const F = buildFlight({ vista: true });
    const sc = new THREE.Scene();
    sc.fog = new THREE.FogExp2(0x34607a, 0.0028);
    sc.add(F.root);
    F.tick(4, EYE, 0);
    rt = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cam = new THREE.CubeCamera(0.5, 2000, rt);
    cam.position.copy(EYE);
    const sm = renderer.shadowMap.autoUpdate;
    cam.update(renderer, sc);
    renderer.shadowMap.autoUpdate = sm;
    disposeTree(F.root);
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(70, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uEnv: { value: rt.texture } },
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'uniform samplerCube uEnv; varying vec3 vD; void main(){ gl_FragColor = vec4(textureCube(uEnv, normalize(vD)).rgb * vec3(.55,.6,.68), 1.); }',
      }),
    );
    sky.position.copy(EYE);
    sky.renderOrder = -20;
    group.add(sky);
    const old = root.getObjectByName('skyPlane');
    if (old) old.visible = false;
  });

  // dragon gliding big lazy loops over the valley
  const D = makeDragon();
  D.root.scale.setScalar(1.2);
  D.root.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  group.add(D.root);
  const C = new THREE.Vector3(-4, 26, -95), RX = 45, RZ = 25;
  const update = (t: number) => {
    const a = t * 0.11;
    const x = C.x + Math.cos(a) * RX, z = C.z + Math.sin(a) * RZ, y = C.y + Math.sin(a * 2.3) * 5;
    D.root.position.set(x, y, z);
    // heading = derivative of the ellipse
    const dx = -Math.sin(a) * RX, dz = Math.cos(a) * RZ;
    D.root.rotation.set(Math.cos(a * 2.3) * 0.12, Math.atan2(-dx, -dz), -0.35, 'YXZ');
    // long glides broken by a few lazy beats on the climbs
    D.steer(0.55, Math.cos(a * 2.3) * 0.5);
    D.flap(t, Math.max(0, Math.cos(a * 2.3)) * 0.7);
  };
  return {
    update,
    dispose() { dead = true; rt?.dispose(); disposeTree(group); },
  };
}
