/**
 * Cheap good-looking water: physical material + procedural tiling normal map that
 * scrolls in two directions. Call `tick(t)` each frame.
 */
import * as THREE from 'three';

let normals: THREE.CanvasTexture | null = null;
function waveNormals(): THREE.CanvasTexture {
  if (normals) return normals;
  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d')!;
  const img = c.createImageData(N, N);
  // height = sum of tiling sines; normal from its gradient
  const W = [[1, 2, 0.8], [3, -1, 0.5], [-2, 3, 0.35], [5, 4, 0.2], [-6, 1, 0.15]];
  const h = (x: number, y: number) => W.reduce((s, [a, b, k]) => s + k * Math.sin(((a * x + b * y) / N) * Math.PI * 2 + a * 1.7), 0);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1);
      const v = new THREE.Vector3(-dx * 2, -dy * 2, 1).normalize();
      const i = (y * N + x) * 4;
      img.data[i] = (v.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (v.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (v.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  normals = new THREE.CanvasTexture(cv);
  normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
  return normals;
}

export function makeWater(w: number, d: number, o: { color: number; opacity?: number; repeat?: number; emissive?: number } ): { mesh: THREE.Mesh; tick(t: number): void } {
  const n1 = waveNormals().clone();
  const r = o.repeat ?? Math.max(1, w / 3);
  n1.repeat.set(r, (r * d) / w);
  n1.needsUpdate = true;
  const m = new THREE.MeshPhysicalMaterial({
    color: o.color, roughness: 0.08, metalness: 0.1, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1,
    normalMap: n1, normalScale: new THREE.Vector2(0.6, 0.6), clearcoat: 1, clearcoatRoughness: 0.15,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: 0.4, envMapIntensity: 1.4,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return {
    mesh,
    tick(t) {
      n1.offset.set(t * 0.02, t * 0.035);
      m.normalScale.setScalar(0.5 + Math.sin(t * 0.7) * 0.1);
    },
  };
}
