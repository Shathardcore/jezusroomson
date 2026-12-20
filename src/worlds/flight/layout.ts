/** Flight world scenery: night sky dome, snowy terrain, mountain ring, forest, home house and rings. */
import * as THREE from 'three';
import { box, canvasTex, mat, rng } from '@/engine/build';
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
        // classic palette: #10343a below, teal #2b6f78 at the horizon, #0b1d3d, #03050f at the zenith
        vec3 c = mix(vec3(.063,.204,.227), vec3(.169,.435,.471), smoothstep(-.25,.0,y));
        c = mix(c, vec3(.043,.114,.239), smoothstep(.0,.32,y));
        c = mix(c, vec3(.012,.02,.06), smoothstep(.32,.85,y));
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

/** `vista`: scenery only (no home house, rings or snow) — used to bake the room's window view. */
export function buildFlight(opts: { vista?: boolean } = {}) {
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
  if (!opts.vista) root.add(house);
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
    if (!opts.vista) root.add(grp);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(grp.quaternion);
    return { grp, m, halo, pos: grp.position.clone(), n: normal };
  });
  // second, smaller pink moon (classic)
  const moon2 = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffd9c9, fog: false, toneMapped: false }));
  moon2.position.set(-120, 300, -760);
  root.add(moon2);

  // aurora: three additive ribbons that wave (classic `aur`), scaled to this valley
  const auroraM = (c: number) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uC: { value: new THREE.Color(c) }, uO: { value: 0.32 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec2 vU; uniform vec3 uC; uniform float uO; void main(){ float v = smoothstep(0.,.35,vU.y) * (1.-smoothstep(.55,1.,vU.y)); float e = smoothstep(0.,.08,vU.x)*(1.-smoothstep(.92,1.,vU.x)); gl_FragColor = vec4(uC * (0.6 + 0.6*vU.y), uO * v * e); }',
  });
  const aurora = [[0x44ffaa, -150, 72], [0x33c8ff, -170, 86], [0xaa66ff, -190, 66]].map(([c, z, y], i) => {
    const g = new THREE.PlaneGeometry(420, 48, 80, 1);
    const m = new THREE.Mesh(g, auroraM(c));
    m.position.set(-10 + i * 30, y, z);
    m.renderOrder = -10;
    root.add(m);
    return { g, base: (g.attributes.position.array as Float32Array).slice() };
  });

  // big soft snowflakes around the camera + fine snow further out
  const flakeT = canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(6, 6, 52, 52);
  });
  const mkSnow = (n: number, size: number, op: number, span: number) => {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = (rr() - 0.5) * span; a[i * 3 + 1] = (rr() - 0.5) * span * 0.6; a[i * 3 + 2] = (rr() - 0.5) * span; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ map: flakeT, size, transparent: true, opacity: op, depthWrite: false, color: 0xf4f8ff }));
    p.frustumCulled = false;
    root.add(p);
    return { p, a, box: span, n };
  };
  const snow = opts.vista ? [] : [mkSnow(220, 1.5, 0.7, 60), mkSnow(900, 0.35, 0.8, 160)];

  // village: ring of houses with lit windows around a lighthouse (classic), plus a hilltop manor
  const wallM = mat(0x6e5a46, { roughness: 0.9 }), roofM = mat(0x3e3a46, { roughness: 0.8 });
  const litM = mat(0xffc860, { emissive: 0xffb04a, emissiveIntensity: 2.2 }, false);
  const houseAt = (x: number, z: number, ry: number, s = 1) => {
    const g = new THREE.Group();
    g.position.set(x, terrainH(x, z) - 0.2, z);
    g.rotation.y = ry;
    g.scale.setScalar(s);
    root.add(g);
    box(5, 3.2, 4, wallM, { parent: g, y: 1.6 });
    const r = new THREE.Mesh(new THREE.ConeGeometry(3.9, 2.4, 4), roofM);
    r.position.y = 4.4; r.rotation.y = Math.PI / 4; r.scale.z = 0.85; r.castShadow = true;
    g.add(r);
    box(1.2, 0.5, 0.06, mat(0xf2f6fc), { parent: g, y: 5.1, x: 0.8, shadow: false }); // snow on roof ridge
    for (const [wx, wz, wr] of [[0, 2.03, 0], [-1.6, -2.03, Math.PI], [2.53, 0, Math.PI / 2]]) {
      const w = box(0.9, 0.9, 0.06, litM, { parent: g, x: wx, y: 1.7, z: wz, shadow: false });
      w.rotation.y = wr;
    }
    box(0.4, 1.2, 0.4, mat(0x4a3a30), { parent: g, x: 1.4, y: 4.4, z: -0.6 }); // chimney
  };
  for (let v = 0; v < 9; v++) { const a = (v / 9) * Math.PI * 2; houseAt(-70 + Math.cos(a) * 16, 60 + Math.sin(a) * 16, -a + Math.PI / 2); }
  for (let v = 0; v < 6; v++) houseAt(8 + v * 9 + rr() * 3, -24 - rr() * 14, rr() * 0.6 - 0.3, 0.9);
  const ly = terrainH(-70, 60);
  box(3, 26, 3, mat(0xe8e0d0, { roughness: 0.7 }), { x: -70, y: ly + 13, z: 60 });
  box(4, 3, 4, mat(0xb02a2a, { roughness: 0.6 }), { x: -70, y: ly + 27.5, z: 60 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff3b0, toneMapped: false }));
  beacon.position.set(-70, ly + 30, 60);
  root.add(beacon);
  const beam = new THREE.PointLight(0xffe0a0, 60, 60, 1.6);
  beam.position.copy(beacon.position);
  root.add(beam);
  // hilltop manor with rows of lit windows (classic castle)
  const mx = -22, mz = -90, my = terrainH(mx, mz);
  const hill = new THREE.Mesh(new THREE.ConeGeometry(24, 18, 8), new THREE.MeshStandardMaterial({ color: 0x8a9ab4, roughness: 0.9, flatShading: true }));
  hill.position.set(mx, my + 8, mz);
  root.add(hill);
  box(14, 5, 8, mat(0x7a6a58), { x: mx, y: my + 19.5, z: mz });
  box(9, 4, 6, mat(0x86745f), { x: mx, y: my + 24, z: mz });
  const mr = new THREE.Mesh(new THREE.ConeGeometry(7, 4, 4), roofM);
  mr.position.set(mx, my + 28, mz); mr.rotation.y = Math.PI / 4;
  root.add(mr);
  for (let i = 0; i < 6; i++) box(0.9, 1.4, 0.06, litM, { x: mx - 5 + i * 2, y: my + 19.5, z: mz + 4.03, shadow: false });
  for (let i = 0; i < 3; i++) box(0.9, 1.3, 0.06, litM, { x: mx - 3 + i * 3, y: my + 24, z: mz + 3.03, shadow: false });

  // moonlight
  const moon = new THREE.DirectionalLight(0xb8c8ff, 1.6);
  moon.position.set(120, 160, -240);
  root.add(moon);
  root.add(new THREE.HemisphereLight(0x9ab0e0, 0x4a5070, 1.25));

  const collision = new Collision();
  const tick = (t: number, cam: THREE.Vector3, dt: number) => {
    aurora.forEach((a, j) => {
      const arr = a.g.attributes.position.array as Float32Array;
      for (let q = 0; q < arr.length; q += 3) {
        const x = a.base[q];
        arr[q + 1] = a.base[q + 1] + Math.sin(x * 0.03 + t * 0.5 + j) * 5;
        arr[q + 2] = a.base[q + 2] + Math.sin(x * 0.018 + t * 0.35 + j) * 16;
      }
      a.g.attributes.position.needsUpdate = true;
    });
    for (const S of snow) {
      const h = S.box / 2;
      for (let i = 0; i < S.n; i++) {
        const k = i * 3;
        S.a[k + 1] -= dt * (1.2 + (i % 5) * 0.25);
        S.a[k] += Math.sin(t * 0.7 + i) * dt * 0.4;
        // wrap around the camera so the snow is always there
        for (const [o, hh] of [[0, h], [1, h * 0.6], [2, h]] as const) {
          let d = S.a[k + o] - cam.getComponent(o);
          if (d > hh) d -= hh * 2; else if (d < -hh) d += hh * 2; else continue;
          S.a[k + o] = cam.getComponent(o) + d;
        }
      }
      S.p.geometry.attributes.position.needsUpdate = true;
    }
  };
  return { root, rings, col: collision, tick };
}
