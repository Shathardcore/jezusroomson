// Temporary visual-direction demo (not part of the game).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Engine } from '@/engine/Engine';
import { Avatar } from '@/game/Avatar';
import { makeCat } from '@/game/props/cat';
import { buildRoom } from '@/worlds/room/layout';

const v = new URLSearchParams(location.search).get('v') ?? 'b';
const engine = new Engine(document.getElementById('c') as HTMLCanvasElement);
const sc = engine.scene;
const R = buildRoom();
sc.add(R.root);
sc.background = new THREE.Color(0x1d1830);
sc.environmentIntensity = 0.25;
const cam = engine.camera;
cam.position.set(0.9, 1.45, 2.2);
cam.lookAt(0.2, 0.9, -0.4);
const cat = makeCat(0xff9a3a, 0xffffff, 0x7aff5a);
cat.position.set(-0.6, 0, -0.2);
cat.rotation.y = 0.6;
sc.add(cat);

if (v === 'a') {
  new GLTFLoader().load('demo/robot.glb', (g) => {
    const m = g.scene;
    m.scale.setScalar(0.32);
    m.position.set(0.3, 0, -0.5);
    m.rotation.y = 0.3;
    m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    sc.add(m);
    const mixer = new THREE.AnimationMixer(m);
    const clip = g.animations.find((a) => a.name === 'Wave') ?? g.animations[0];
    mixer.clipAction(clip).play();
    mixer.update(0.6);
    engine.onUpdate(() => {});
    (window as unknown as { ready: boolean }).ready = true;
  });
} else {
  const av = new Avatar('hoodie', '');
  av.root.position.set(0.3, 0, -0.5);
  av.root.rotation.y = Math.PI + 0.3;
  av.emote('wave');
  sc.add(av.root);
  engine.onUpdate((dt) => av.update(dt));
  if (v === 'c') {
    // toon: flat bands + ink outlines (inverted hull)
    const grad = new THREE.DataTexture(new Uint8Array([60, 150, 255]), 3, 1, THREE.RedFormat);
    grad.needsUpdate = true;
    const ink = new THREE.MeshBasicMaterial({ color: 0x120c1c, side: THREE.BackSide });
    ink.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.022;'); };
    const meshes: THREE.Mesh[] = [];
    sc.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) meshes.push(m); });
    for (const m of meshes) {
      const src = m.material as THREE.MeshStandardMaterial;
      if (!src || Array.isArray(src) || !(src as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      m.material = new THREE.MeshToonMaterial({ color: src.color, map: src.map, gradientMap: grad, emissive: src.emissive, emissiveIntensity: src.emissiveIntensity, transparent: src.transparent, opacity: src.opacity });
      if (m.geometry.attributes.normal && !src.transparent) { const o = new THREE.Mesh(m.geometry, ink); m.add(o); }
    }
  }
  (window as unknown as { ready: boolean }).ready = true;
}
