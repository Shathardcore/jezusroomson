/** Flight world scenery: night sky dome, snowy terrain, mountain ring, forest, home house and rings. */
import * as THREE from 'three';
import { box, mat, rng } from '@/engine/build';
import { Collision } from '@/engine/Collision';

// value noise, ported from the classic `flightworld` module
const hs = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
function vn(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const a = hs(ix, iz), b = hs(ix + 1, iz), c = hs(ix, iz + 1), d = hs(ix + 1, iz + 1);
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
const fbm = (x: number, z: number) => vn(x, z) * 0.5 + vn(x * 2.1, z * 2.1) * 0.25 + vn(x * 4.3, z * 4.3) * 0.125;
/** Terrain height: flat valley near home, rising mountains further away. */
export function terrainH(x: number, z: number): number {
  const r = Math.hypot(x + 5, z + 15);
  let k = Math.min(1, Math.max(0, (r - 78) / 90));
  k = k * k * (3 - 2 * k);
  return -6 + 0.6 * Math.sin(x * 0.05) * Math.cos(z * 0.045) * (1 - k) + k * (10 + fbm(x * 0.018, z * 0.018) * 55);
}

export const RING_PTS: [number, number, number][] = [[4, 7, -38], [16, 11, -62], [34, 17, -84], [52, 26, -60], [50, 30, -22], [30, 24, 10], [2, 17, 28], [-28, 22, 2], [-50, 30, -38]];

function skyDome(): THREE.Mesh {
  const g = new THREE.SphereGeometry(900, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { moonDir: { value: new THREE.Vector3(0.35, 0.45, -0.82).normalize() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 moonDir;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){
        float y = vD.y;
        vec3 c = mix(vec3(.16,.33,.42), vec3(.04,.10,.24), smoothstep(-.05,.35,y));
        c = mix(c, vec3(.01,.02,.06), smoothstep(.35,.9,y));
        vec3 q = floor(vD*420.);
        float s = h(q); c += vec3(step(.997, s) * smoothstep(.0,.3,y) * (.6 + .4*h(q+1.)));
        float md = dot(vD, moonDir);
        c += vec3(1.,.97,.85) * smoothstep(.9985,.9992,md) + vec3(.25,.3,.5) * pow(max(md,0.), 60.) * .6;
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  return new THREE.Mesh(g, m);
}

function mountain(r: number, h: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, 9, 5);
  const P = g.attributes.position;
  const rr = rng(seed);
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i);
    if (y > h / 2 - 0.01) continue;
    const k = 0.75 + rr() * 0.5;
    P.setX(i, P.getX(i) * k);
    P.setZ(i, P.getZ(i) * k);
    P.setY(i, y + (rr() - 0.5) * h * 0.08);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  const col = new Float32Array(ng.attributes.position.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < ng.attributes.position.count; i++) {
    const t = (ng.attributes.position.getY(i) + h / 2) / h;
    c.setHex(t > 0.62 ? 0xeef3fb : t > 0.3 ? 0x5a6a86 : 0x3e4a64);
    c.toArray(col, i * 3);
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}

export function buildFlight() {
  const root = new THREE.Group();
  root.add(skyDome());
  // terrain
  const N = 200, SZ = 1300;
  let g: THREE.BufferGeometry = new THREE.PlaneGeometry(SZ, SZ, N, N);
  g.rotateX(-Math.PI / 2);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) P.setY(i, terrainH(P.getX(i), P.getZ(i)));
  g = g.toNonIndexed();
  g.computeVertexNormals();
  const NP = g.attributes.position, NM = g.attributes.normal;
  const col = new Float32Array(NP.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f < NP.count / 3; f++) {
    const i0 = f * 3;
    const cy = (NP.getY(i0) + NP.getY(i0 + 1) + NP.getY(i0 + 2)) / 3;
    const slope = 1 - NM.getY(i0);
    const r = hs(Math.round(NP.getX(i0) * 3), Math.round(NP.getZ(i0) * 3));
    if (slope > 0.28 && cy > -2) c.setHex(r > 0.5 ? 0x56647f : 0x46536e);
    else if (cy > 22 + r * 8) c.setHex(0xf2f6fc);
    else c.setHex(r > 0.6 ? 0xc4d0e2 : r > 0.3 ? 0xb8c6da : 0xacbcd2);
    for (let v = 0; v < 3; v++) c.toArray(col, (i0 + v) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const terrain = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
  terrain.receiveShadow = true;
  root.add(terrain);
  // frozen lake in the valley
  const lake = new THREE.Mesh(new THREE.CircleGeometry(26, 48), mat(0x9cc4e4, { roughness: 0.08, metalness: 0.3 }, false));
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(-30, -5.6, -40);
  root.add(lake);
  // mountain ring
  const rr = rng(9001);
  const mtnM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
  for (let m = 0; m < 74; m++) {
    const outer = m >= 34;
    const a = (outer ? (m - 34) / 40 : m / 34) * Math.PI * 2 + rr() * 0.12;
    const R = outer ? 330 + rr() * 120 : 200 + rr() * 55;
    const mh = (outer ? 90 : 55) + rr() * (outer ? 90 : 70);
    const x = Math.cos(a) * R - 5, z = Math.sin(a) * R - 15;
    const mesh = new THREE.Mesh(mountain(mh * 0.6, mh, m + 1), mtnM);
    mesh.position.set(x, terrainH(x, z) - 8 + mh / 2, z);
    mesh.rotation.y = rr() * 6;
    root.add(mesh);
  }
  // forest (instanced)
  const T = 1100;
  const trunkless = new THREE.InstancedMesh(new THREE.ConeGeometry(1.3, 4.5, 7), mat(0x1b3a38, { roughness: 0.9 }, false), T);
  const snowcap = new THREE.InstancedMesh(new THREE.ConeGeometry(1.0, 2.0, 7), mat(0xe9f0fa, { roughness: 0.8 }, false), T);
  const o = new THREE.Object3D();
  let n = 0;
  while (n < T) {
    const x = (rr() - 0.5) * 520, z = (rr() - 0.5) * 520;
    if (Math.hypot(x + 5, z + 15) < 30 || fbm(x * 0.03 + 7, z * 0.03) < 0.42) continue;
    const h = terrainH(x, z), s = 0.8 + rr() * 1.5;
    o.position.set(x, h + 2.25 * s - 0.3, z);
    o.scale.setScalar(s);
    o.rotation.y = rr() * 6;
    o.updateMatrix();
    trunkless.setMatrixAt(n, o.matrix);
    o.position.y += 1.6 * s;
    o.updateMatrix();
    snowcap.setMatrixAt(n, o.matrix);
    n++;
  }
  trunkless.castShadow = true;
  root.add(trunkless, snowcap);
  // home house with the broken lit window
  const house = new THREE.Group();
  house.position.set(0, -6, 0);
  root.add(house);
  box(8.4, 9.6, 6.4, mat(0x5a4a6a, { roughness: 0.9 }), { parent: house, y: 4.8 });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.4, 3, 4), mat(0x3a2a3a, { roughness: 0.8 }));
  roof.position.y = 11.1;
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.8;
  roof.castShadow = true;
  house.add(roof);
  box(1.7, 1.3, 0.1, mat(0xffc266, { emissive: 0xffb04a, emissiveIntensity: 2.5 }, false), { parent: house, x: 1.4, y: 8.3, z: -3.2, shadow: false });
  for (const [x, y] of [[-2, 4], [2.5, 4.4], [-2.4, 8.2]]) box(1.1, 1.1, 0.1, mat(0x2a2440, { emissive: 0x6aa3ff, emissiveIntensity: 0.25 }, false), { parent: house, x, y, z: -3.2, shadow: false });
  // rings
  const rings = RING_PTS.map((p, i) => {
    const grp = new THREE.Group();
    grp.position.set(...p);
    const nx = RING_PTS[i + 1];
    if (nx) grp.lookAt(...nx);
    else { const pv = RING_PTS[i - 1]; grp.lookAt(p[0] * 2 - pv[0], p[1] * 2 - pv[1], p[2] * 2 - pv[2]); }
    const m = new THREE.MeshStandardMaterial({ color: 0x66e0ff, emissive: 0x66e0ff, emissiveIntensity: 1.6, roughness: 0.3 });
    const tor = new THREE.Mesh(new THREE.TorusGeometry(6, 0.55, 14, 56), m);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(6, 1.6, 12, 48), new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
    grp.add(tor, halo);
    root.add(grp);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(grp.quaternion);
    return { grp, m, halo, pos: grp.position.clone(), n: normal };
  });
  // moonlight
  const moon = new THREE.DirectionalLight(0xb8c8ff, 1.6);
  moon.position.set(120, 160, -240);
  root.add(moon);
  root.add(new THREE.HemisphereLight(0x6a86c8, 0x2a3040, 0.9));

  const collision = new Collision();
  return { root, rings, col: collision };
}
