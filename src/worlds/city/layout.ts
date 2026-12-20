/** City visuals: streamed instanced buildings with glowing windows, road ground, street lights, home portal. */
import * as THREE from 'three';
import { box, canvasTex, cyl, glow, mat, rng } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { CELL, bld, cityHit } from './gen';

const R = 4; // cells streamed around the player in each direction

function windowTextures() {
  const W = 256, H = 256, cols = 8, rows = 8;
  // both textures use the same seed so lit windows line up with the frames
  const draw = (lit: boolean) => (c: CanvasRenderingContext2D) => {
    const r = rng(21);
    c.fillStyle = lit ? '#000' : '#5d6470';
    c.fillRect(0, 0, W, H);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const on = r() < 0.32;
      const tint = ['#ffd98a', '#ffe9c0', '#a8d8ff', '#ffb070'][(r() * 4) | 0];
      const px = x * (W / cols) + 7, py = y * (H / rows) + 6, pw = W / cols - 14, ph = H / rows - 12;
      c.fillStyle = lit ? (on ? tint : '#000') : '#2c3340';
      c.fillRect(px, py, pw, ph);
    }
  };
  const base = canvasTex(W, H, draw(false));
  const lit = canvasTex(W, H, draw(true));
  for (const t of [base, lit]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { base, lit };
}

/** Building material with world-space UVs so windows keep their size on any box. */
function buildingMaterial(): THREE.MeshStandardMaterial {
  const { base, lit } = windowTextures();
  const m = new THREE.MeshStandardMaterial({ map: base, emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 1.6, roughness: 0.75, metalness: 0.1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvec4 wp4 = modelMatrix * instanceMatrix * vec4(transformed,1.); vWP = wp4.xyz; vWN = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <map_fragment>', `
        vec2 wuv = (abs(vWN.x) > .5 ? vWP.zy : vWP.xy) / vec2(24., 24.);
        float roof = step(.5, vWN.y);
        vec4 texel = texture2D(map, wuv);
        diffuseColor *= mix(texel, vec4(.12,.12,.15,1.), roof);`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance *= texture2D(emissiveMap, wuv).rgb * (1. - roof) * step(1.5, vWP.y);`);
  };
  return m;
}

function groundTexture(): THREE.CanvasTexture {
  const t = canvasTex(1024, 1024, (c, w) => {
    const k = w / CELL; // px per meter
    c.fillStyle = '#2a2d33';
    c.fillRect(0, 0, w, w);
    const r = rng(3);
    for (let i = 0; i < 40000; i++) { c.fillStyle = `rgba(255,255,255,${r() * 0.04})`; c.fillRect(r() * w, r() * w, 2, 2); }
    // sidewalk ring (block interior from 5.5 m to 24.5 m is pavement)
    c.fillStyle = '#6b6f78';
    c.fillRect(5 * k, 5 * k, 20 * k, 20 * k);
    c.fillStyle = '#7b8088';
    c.fillRect(5.4 * k, 5.4 * k, 19.2 * k, 19.2 * k);
    c.strokeStyle = 'rgba(0,0,0,.18)';
    for (let i = 6; i < 25; i += 1.5) { c.beginPath(); c.moveTo(5.4 * k, i * k); c.lineTo(24.6 * k, i * k); c.stroke(); c.beginPath(); c.moveTo(i * k, 5.4 * k); c.lineTo(i * k, 24.6 * k); c.stroke(); }
    // lane markings on the borders (road centre lines at 0 and 30)
    c.fillStyle = '#e8d070';
    for (let d = 0; d < w; d += 2.5 * k) { c.fillRect(d, -0.08 * k, 1.2 * k, 0.16 * k); c.fillRect(d, w - 0.08 * k, 1.2 * k, 0.16 * k); c.fillRect(-0.08 * k, d, 0.16 * k, 1.2 * k); c.fillRect(w - 0.08 * k, d, 0.16 * k, 1.2 * k); }
    // crosswalks near corners
    c.fillStyle = 'rgba(235,235,235,.85)';
    for (let i = 0; i < 6; i++) {
      const o = (1.2 + i * 0.6) * k;
      c.fillRect(o, 2.2 * k, 0.3 * k, 2.4 * k); c.fillRect(2.2 * k, o, 2.4 * k, 0.3 * k);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

export function buildCity() {
  const root = new THREE.Group();
  const N = (2 * R + 1) ** 2;
  const buildings = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), buildingMaterial(), N);
  buildings.castShadow = buildings.receiveShadow = true;
  buildings.frustumCulled = false;
  root.add(buildings);
  // rooftop details
  const roofBits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0x3a3f4a, { roughness: 0.8 }, false), N);
  roofBits.frustumCulled = false;
  root.add(roofBits);
  const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.25, 8, 6), glow(0xff3040, 4), N);
  beacons.frustumCulled = false;
  root.add(beacons);
  // parks (empty cells): a tree cluster
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 5, 7), mat(0x2a5a3a, { roughness: 0.9 }, false), N * 6);
  trees.frustumCulled = false;
  trees.castShadow = true;
  root.add(trees);

  const groundTex = groundTexture();
  groundTex.repeat.set(16, 16);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(CELL * 16, CELL * 16), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.55, metalness: 0.15 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // street lights at every cell corner
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 8), mat(0x22262c, { metalness: 0.7, roughness: 0.4 }, false), N);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 10, 8), glow(0xffd9a0, 5), N);
  const pools = new THREE.InstancedMesh(new THREE.CircleGeometry(4.5, 24), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending }), N);
  for (const m of [poles, bulbs, pools]) { m.frustumCulled = false; root.add(m); }

  // home portal (back to the room)
  const portal = new THREE.Group();
  portal.position.set(0, 0, -4.5);
  root.add(portal);
  const frameM = mat(0x222a30, { metalness: 0.6, roughness: 0.4 });
  box(0.4, 3, 0.4, frameM, { parent: portal, x: -1.2, y: 1.5 });
  box(0.4, 3, 0.4, frameM, { parent: portal, x: 1.2, y: 1.5 });
  box(2.8, 0.4, 0.4, frameM, { parent: portal, y: 3.1 });
  const portalPlane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.8), new THREE.MeshBasicMaterial({ color: 0x66ffee, transparent: true, opacity: 0.5, side: THREE.DoubleSide, toneMapped: false }));
  portalPlane.position.y = 1.5;
  portal.add(portalPlane);
  const portalLight = new THREE.PointLight(0x66ffee, 6, 10, 2);
  portalLight.position.y = 1.6;
  portal.add(portalLight);
  cyl(1.8, 1.8, 0.06, mat(0x334048, { roughness: 0.3, metalness: 0.5 }), { parent: portal, y: 0.03 }, 32);

  // lights
  const hemi = new THREE.HemisphereLight(0x8090c0, 0x302830, 0.9);
  root.add(hemi);
  const moon = new THREE.DirectionalLight(0xa0b4ff, 1.2);
  moon.position.set(40, 80, 30);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 220 });
  moon.shadow.bias = -0.0004;
  root.add(moon, moon.target);

  const col = new Collision();
  col.test = (x, z, r) => cityHit(x, z, r);

  const o = new THREE.Object3D();
  const color = new THREE.Color();
  let lcx = 1e9, lcz = 1e9;
  /** Re-place instances around (x,z) when the player crosses a cell. */
  const stream = (x: number, z: number, force = false) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    // keep shadow camera on the player
    moon.position.set(x + 40, 80, z + 30);
    moon.target.position.set(x, 0, z);
    if (!force && cx === lcx && cz === lcz) return;
    lcx = cx; lcz = cz;
    ground.position.set(cx * CELL, 0, cz * CELL);
    let i = 0, ti = 0;
    for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
      const b = bld(cx + dx, cz + dz);
      const hide = () => { o.position.set(0, -500, 0); o.scale.setScalar(0.001); o.updateMatrix(); };
      if (b) {
        o.position.set(b.x0 + b.w / 2, b.h / 2, b.z0 + b.d / 2);
        o.scale.set(b.w, b.h, b.d);
        o.rotation.set(0, 0, 0);
        o.updateMatrix();
        buildings.setMatrixAt(i, o.matrix);
        color.setHSL([0.6, 0.58, 0.05, 0.75, 0.1][b.c], 0.12, 0.42 + b.c * 0.06);
        buildings.setColorAt(i, color);
        o.position.set(b.x0 + b.w * 0.3, b.h + 1, b.z0 + b.d * 0.6);
        o.scale.set(b.w * 0.3, 2, b.d * 0.25);
        o.updateMatrix();
        roofBits.setMatrixAt(i, o.matrix);
        if (b.h > 35) { o.position.set(b.x0 + b.w / 2, b.h + 0.3, b.z0 + b.d / 2); o.scale.setScalar(1); } else hide();
        o.updateMatrix();
        beacons.setMatrixAt(i, o.matrix);
      } else {
        hide();
        buildings.setMatrixAt(i, o.matrix);
        roofBits.setMatrixAt(i, o.matrix);
        beacons.setMatrixAt(i, o.matrix);
        const px = (cx + dx) * CELL, pz = (cz + dz) * CELL;
        const rr = rng((cx + dx) * 991 + (cz + dz) * 7);
        for (let k = 0; k < 6; k++) {
          o.position.set(px + 8 + rr() * 14, 2.5, pz + 8 + rr() * 14);
          o.scale.setScalar(0.7 + rr() * 0.6);
          o.updateMatrix();
          trees.setMatrixAt(ti++, o.matrix);
        }
      }
      // street light on the cell corner
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(1);
      o.position.set((cx + dx) * CELL + 5.6, 3, (cz + dz) * CELL + 5.6);
      o.updateMatrix();
      poles.setMatrixAt(i, o.matrix);
      o.position.y = 6.1;
      o.updateMatrix();
      bulbs.setMatrixAt(i, o.matrix);
      o.position.y = 0.02;
      o.rotation.x = -Math.PI / 2;
      o.updateMatrix();
      pools.setMatrixAt(i, o.matrix);
      o.rotation.x = 0;
      i++;
    }
    o.position.set(0, -500, 0); o.scale.setScalar(0.001); o.updateMatrix();
    while (ti < trees.count) trees.setMatrixAt(ti++, o.matrix);
    for (const m of [buildings, roofBits, beacons, trees, poles, bulbs, pools]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    buildings.computeBoundingSphere();
  };
  stream(0, 0, true);

  return { root, col, stream, portal, portalPlane, hemi, moon };
}
