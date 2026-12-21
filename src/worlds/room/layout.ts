/**
 * Static geometry + lights of the starting room (8 × 6 m, 3.6 m tall).
 * Coordinates follow the classic game: x ∈ [-4,4], z ∈ [-3,3]; window in the back wall (z=-3),
 * door in the right wall (x=4). Returns handles that index.ts animates.
 */
import * as THREE from 'three';
import { box, canvasTex, cyl, glow, label, mat, plane, rng, sphere } from '@/engine/build';
import { Collision } from '@/engine/Collision';
import { buildDecor } from './decor';

function parquetTex(): THREE.CanvasTexture {
  return canvasTex(2048, 1536, (x, w, h) => {
    const r = rng(7), rows = 30, rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const off = r() * w, len = w / 6.5;
      for (let k = -1; k < 8; k++) {
        let x0 = off + k * len - w;
        x0 = ((x0 % w) + w) % w;
        const b = 118 + r() * 30, g = 84 + r() * 22, bl = 62 + r() * 16;
        for (let rep = 0; rep < 2; rep++) {
          const xx = x0 - rep * w;
          x.fillStyle = `rgb(${b | 0},${g | 0},${bl | 0})`;
          x.fillRect(xx, i * rh, len, rh);
          for (let q = 0; q < 7; q++) {
            x.strokeStyle = `rgba(60,35,22,${0.08 + r() * 0.1})`;
            x.lineWidth = 2;
            x.beginPath();
            const yy = i * rh + r() * rh;
            x.moveTo(xx, yy);
            x.bezierCurveTo(xx + len * 0.3, yy + (r() - 0.5) * 8, xx + len * 0.6, yy + (r() - 0.5) * 8, xx + len, yy + (r() - 0.5) * 6);
            x.stroke();
          }
          x.fillStyle = 'rgba(30,18,12,.55)';
          x.fillRect(xx, i * rh, 3, rh);
        }
      }
      x.fillStyle = 'rgba(30,18,12,.5)';
      x.fillRect(0, i * rh, w, 3);
    }
  });
}
function wallpaperTex(): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#4a3a74'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 64) {
      x.fillStyle = 'rgba(255,255,255,.035)'; x.fillRect(i, 0, 28, h);
      x.fillStyle = 'rgba(0,0,0,.05)'; x.fillRect(i + 28, 0, 4, h);
    }
    for (let y = 0; y < h; y += 64) for (let xx = 0; xx < w; xx += 64) {
      x.fillStyle = 'rgba(210,190,255,.06)';
      x.beginPath(); x.moveTo(xx + 14, y + 16); x.lineTo(xx + 22, y + 32); x.lineTo(xx + 14, y + 48); x.lineTo(xx + 6, y + 32); x.closePath(); x.fill();
    }
    const r = rng(3);
    for (let n = 0; n < 3600; n++) { x.fillStyle = `rgba(0,0,0,${r() * 0.05})`; x.fillRect(r() * w, r() * h, 2, 2); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildRoom() {
  const root = new THREE.Group();
  const P = { parent: root };
  const col = new Collision();
  col.bounds = { x0: -3.9, z0: -2.9, x1: 4.6, z1: 2.9 };
  col.add(3.9, -3, 4.6, 0.8);
  col.add(3.9, 2.0, 4.6, 3);

  // ---------- shell ----------
  // classic textures: honey parquet, striped wallpaper with diamonds, dusty dark ceiling
  const floorTex = parquetTex();
  const floorM = mat(0xffffff, { map: floorTex, roughness: 0.55, metalness: 0, envMapIntensity: 0.12 }, false);
  plane(8, 6, floorM, { ...P, rx: -Math.PI / 2 }).castShadow = false;
  const wallTex = wallpaperTex();
  const wallM = mat(0xffffff, { map: wallTex, roughness: 0.9 }, false);
  const wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 1.6, uv.getY(i) * h * 1.6);
    const m = new THREE.Mesh(g, wallM);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    root.add(m);
  };
  // back wall with window hole (x 0.55..2.25, y 1.65..2.95)
  wall(4.55, 3.6, -1.725, 1.8, -3, 0);
  wall(1.75, 3.6, 3.125, 1.8, -3, 0);
  wall(1.7, 1.65, 1.4, 0.825, -3, 0);
  wall(1.7, 0.65, 1.4, 3.275, -3, 0);
  wall(6, 3.6, -4, 1.8, 0, Math.PI / 2);
  // right wall with door hole (z 0.8..2.0, h 2.2)
  wall(3.8, 3.6, 4, 1.8, -1.1, -Math.PI / 2);
  wall(1, 3.6, 4, 1.8, 2.5, -Math.PI / 2);
  wall(1.2, 1.4, 4, 2.9, 1.4, -Math.PI / 2);
  wall(8, 3.6, 0, 1.8, 3, Math.PI);
  const ceilT = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#2c2742'; c.fillRect(0, 0, w, h);
    const r = rng(11);
    for (let n = 0; n < 4000; n++) { const v = r() > 0.5 ? 255 : 0; c.fillStyle = `rgba(${v},${v},${v},${r() * 0.04})`; c.fillRect(r() * w, r() * h, 2, 2); }
  });
  ceilT.wrapS = ceilT.wrapT = THREE.RepeatWrapping;
  ceilT.repeat.set(3, 2);
  const ceilM = mat(0xffffff, { map: ceilT, roughness: 1 }, false);
  plane(8, 6, ceilM, { ...P, y: 3.6, rx: Math.PI / 2 }).castShadow = false;
  // skirting + crown moulding
  const trim = mat(0x241f3a, { roughness: 0.6 });
  box(8, 0.12, 0.04, trim, { ...P, y: 0.06, z: -2.98 });
  box(0.04, 0.12, 6, trim, { ...P, x: -3.98, y: 0.06 });
  box(8, 0.12, 0.04, trim, { ...P, y: 0.06, z: 2.98 });
  box(8, 0.08, 0.06, trim, { ...P, y: 3.56, z: -2.97 });
  box(8, 0.08, 0.06, trim, { ...P, y: 3.56, z: 2.97 });
  box(0.06, 0.08, 6, trim, { ...P, x: -3.97, y: 3.56 });

  // ---------- window + night outside ----------
  const frame = mat(0xd9cfa8, { roughness: 0.5 });
  const frTop = box(1.9, 0.1, 0.12, frame, { ...P, x: 1.4, y: 2.98, z: -2.97 });
  const frSill = box(1.9, 0.08, 0.22, frame, { ...P, x: 1.4, y: 1.65, z: -2.92 });
  const frL = box(0.1, 1.4, 0.12, frame, { ...P, x: 0.55, y: 2.3, z: -2.97 });
  const frR = box(0.1, 1.4, 0.12, frame, { ...P, x: 2.25, y: 2.3, z: -2.97 });
  const frM1 = box(0.04, 1.3, 0.05, frame, { ...P, x: 1.4, y: 2.3, z: -2.95 });
  const frM2 = box(1.7, 0.04, 0.05, frame, { ...P, x: 1.4, y: 2.3, z: -2.95 });
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.3),
    new THREE.MeshPhysicalMaterial({ color: 0xaaccff, roughness: 0.05, metalness: 0, transmission: 0, transparent: true, opacity: 0.12, depthWrite: false }),
  );
  glass.position.set(1.4, 2.3, -2.96);
  root.add(glass);
  const outside = new THREE.Group();
  root.add(outside);
  const r = rng(5);
  const skyTex = canvasTex(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#03050f');
    g.addColorStop(0.45, '#0b1d3d');
    g.addColorStop(0.75, '#2b5f78');
    g.addColorStop(1, '#10343a');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      c.globalAlpha = 0.25 + r() * 0.75;
      c.fillStyle = '#fff';
      const s = r() < 0.05 ? 2.2 : 1 + r();
      c.fillRect(r() * w, r() * h * 0.65, s, s);
    }
    c.globalAlpha = 1;
    // distant city skyline
    c.fillStyle = '#060912';
    let x = 0;
    while (x < w) {
      const bw = 20 + r() * 50, bh = 30 + r() * 110;
      c.fillRect(x, h - bh, bw, bh);
      c.fillStyle = 'rgba(255,214,120,.7)';
      for (let k = 0; k < bh / 9; k++) if (r() < 0.25) c.fillRect(x + 4 + r() * (bw - 8), h - bh + 6 + k * 9, 3, 4);
      c.fillStyle = '#060912';
      x += bw + 2;
    }
  });
  const skyM = new THREE.MeshBasicMaterial({ map: skyTex, fog: false, toneMapped: false });
  const skyPlane = plane(14, 7, skyM, { parent: outside, x: 1.4, y: 2.6, z: -7, shadow: false });
  skyPlane.castShadow = false;
  skyPlane.name = 'skyPlane';
  // far out over the valley (same apparent size as before, but no parallax "ball by the glass")
  const moon = sphere(0.35, new THREE.MeshBasicMaterial({ color: 0xf7efc9, toneMapped: false, fog: false }), { parent: outside, x: 20.2, y: 22.7, z: -56.7, shadow: false });
  moon.scale.setScalar(15.7);
  const moonLight = new THREE.DirectionalLight(0x9fb4ff, 1.4);
  moonLight.position.set(2.6, 5.5, -8);
  moonLight.target.position.set(0.5, 0, 0.5);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.02;
  Object.assign(moonLight.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 });
  root.add(moonLight, moonLight.target);

  root.add(new THREE.HemisphereLight(0xd8c8ff, 0x6a4a3a, 1.15));

  // shelf with books + plant above the speaker
  const wood = mat(0x6a4d3d, { roughness: 0.6 });
  box(1.5, 0.05, 0.3, wood, { ...P, x: -1.3, y: 2.4, z: -2.85 }, 0.01);
  [[0.14, 0.4, 0xe8825a, -1.75], [0.12, 0.46, 0x5b8fd9, -1.6], [0.16, 0.34, 0xe9c35a, -1.43], [0.1, 0.42, 0x5bd98f, -1.3]].forEach(([w, h, c, x]) =>
    box(w, h, 0.2, mat(c, { roughness: 0.7 }), { ...P, x, y: 2.43 + h / 2, z: -2.85 }, 0.01));
  cyl(0.1, 0.08, 0.14, mat(0xc9694d), { ...P, x: -0.75, y: 2.5, z: -2.85 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const leaf = sphere(0.09, mat(0x4fae7c, { roughness: 0.7 }), { ...P, x: -0.75 + Math.cos(a) * 0.08, y: 2.66 + (i % 2) * 0.06, z: -2.85 + Math.sin(a) * 0.08 }, 10);
    leaf.scale.set(1, 1.6, 0.6);
    leaf.rotation.z = Math.cos(a) * 0.5;
  }

  // ---------- desk + PC (snake) ----------
  const deskM = mat(0x8d6a52, { roughness: 0.5 });
  box(1.1, 0.06, 2.6, deskM, { ...P, x: -3.3, y: 0.85, z: 0.1 }, 0.02);
  for (const [x, z] of [[-3.75, -1.05], [-2.85, -1.05], [-3.75, 1.25], [-2.85, 1.25]]) box(0.06, 0.82, 0.06, deskM, { ...P, x, y: 0.41, z });
  col.add(-3.85, -1.2, -2.75, 1.4, 0.88);
  const darkPlastic = mat(0x14111f, { roughness: 0.35, metalness: 0.2 });
  box(0.06, 0.72, 1.24, darkPlastic, { ...P, x: -3.72, y: 1.35, z: 0.1 }, 0.02);
  // stand behind the panel: neck rises from a foot under the screen, not in front of it
  box(0.24, 0.03, 0.34, darkPlastic, { ...P, x: -3.74, y: 0.895, z: 0.1 }, 0.012);
  box(0.05, 0.36, 0.09, darkPlastic, { ...P, x: -3.79, y: 1.09, z: 0.1 }, 0.01);
  box(0.03, 0.2, 0.3, darkPlastic, { ...P, x: -3.765, y: 1.32, z: 0.1 }, 0.01);
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 320;
  screenCanvas.height = 192;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.66), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
  screen.rotation.y = Math.PI / 2;
  screen.position.set(-3.685, 1.35, 0.1);
  root.add(screen);
  const screenGlow = new THREE.PointLight(0x5be3a8, 0.6, 3, 2);
  screenGlow.position.set(-3.3, 1.35, 0.1);
  root.add(screenGlow);
  box(0.18, 0.03, 0.55, mat(0x2b2540, { roughness: 0.4 }), { ...P, x: -3.05, y: 0.895, z: 0.1 }, 0.01); // keyboard
  box(0.1, 0.03, 0.07, mat(0x2b2540), { ...P, x: -3.05, y: 0.895, z: 0.55 }, 0.012); // mouse
  // mug
  cyl(0.045, 0.04, 0.1, mat(0xe8e2ff, { roughness: 0.3 }), { ...P, x: -3.0, y: 0.93, z: -0.7 });
  // chair
  const chairM = mat(0x2a2440, { roughness: 0.6 });
  box(0.5, 0.08, 0.5, chairM, { ...P, x: -2.55, y: 0.5, z: 0.1 }, 0.04);
  box(0.08, 0.6, 0.5, chairM, { ...P, x: -2.28, y: 0.85, z: 0.1 }, 0.04);
  cyl(0.03, 0.03, 0.45, mat(0x888899, { metalness: 0.8, roughness: 0.3 }), { ...P, x: -2.55, y: 0.24, z: 0.1 });
  col.add(-2.8, -0.15, -2.32, 0.35, 0.54); // seat (can be jumped onto)
  col.add(-2.32, -0.15, -2.24, 0.35, 1.15); // backrest

  // PC tower with RGB strips
  box(0.9, 1.1, 0.55, mat(0x1b1729, { roughness: 0.4, metalness: 0.3 }), { ...P, x: -3.35, y: 0.55, z: -2.2 }, 0.03);
  col.add(-3.8, -2.5, -2.9, -1.9);
  const strips = [0x5be3a8, 0x6aa3ff, 0xd98cff].map((c, i) => box(0.02, 0.9, 0.05, glow(c, 2.5), { ...P, x: -2.89, y: 0.55, z: -2.0 - i * 0.2, shadow: false }));
  const rgbLight = new THREE.PointLight(0x6aa3ff, 0.8, 3, 2);
  rgbLight.position.set(-2.6, 0.6, -2.2);
  root.add(rgbLight);

  // desk lamp
  const brass = mat(0xd9a441, { roughness: 0.3, metalness: 0.8 });
  cyl(0.14, 0.16, 0.04, brass, { ...P, x: -3.5, y: 0.9, z: -0.8 });
  cyl(0.02, 0.02, 0.7, brass, { ...P, x: -3.5, y: 1.25, z: -0.8 });
  const shadeM = mat(0xf6b94f, { emissive: 0xf6b94f, emissiveIntensity: 1.2, side: THREE.DoubleSide }, false);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.28, 0.3, 28, 1, true), shadeM);
  shade.position.set(-3.5, 1.68, -0.8);
  root.add(shade);
  const lampLight = new THREE.PointLight(0xffc266, 9, 12, 1.6);
  lampLight.position.set(-3.3, 1.55, -0.8);
  // no shadow: a point-light shadow re-renders every caster six times per frame (the main GPU cost here)
  root.add(lampLight);

  // ---------- speaker console + 4 lane lights on its front (rhythm game) ----------
  box(3.2, 0.5, 0.7, mat(0x4a3a2c, { roughness: 0.6 }), { ...P, x: 0.2, y: 0.25, z: -2.6 }, 0.03);
  col.add(-1.4, -2.95, 1.8, -2.25, 0.5);
  box(2.2, 0.28, 0.3, darkPlastic, { ...P, x: 0.2, y: 0.64, z: -2.6 }, 0.03);
  const eq: THREE.Mesh[] = [];
  const eqM = glow(0x5be3a8, 2);
  const eqGeo = new THREE.BoxGeometry(0.1, 0.2, 0.02);
  eqGeo.translate(0, 0.1, 0);
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(eqGeo, eqM);
    b.position.set(-0.6 + i * 0.15, 0.52, -2.44);
    b.scale.y = 0.3;
    root.add(b);
    eq.push(b);
  }
  // subwoofer
  const sub = box(0.8, 1, 0.8, mat(0x14111f, { roughness: 0.5 }), { ...P, x: 2.2, y: 0.5, z: -2.5 }, 0.04);
  col.add(1.8, -2.9, 2.6, -2.1);
  const cone = cyl(0.28, 0.28, 0.05, mat(0x2a2440, { roughness: 0.8 }), { ...P, x: 2.2, y: 0.5, z: -2.08, rx: Math.PI / 2 }, 32);
  cyl(0.12, 0.12, 0.06, mat(0x14111f, { roughness: 0.3 }), { ...P, x: 2.2, y: 0.5, z: -2.07, rx: Math.PI / 2 }, 24);
  box(0.55, 0.04, 0.02, glow(0x5be3a8, 2), { ...P, x: 2.2, y: 0.9, z: -2.09, shadow: false });
  const padColors = [0xff5a5a, 0x5b8fd9, 0xf2d14a, 0x5bd98f];
  const pads = padColors.map((c, i) => {
    const m = mat(c, { emissive: c, emissiveIntensity: 0.15, roughness: 0.3 }, false);
    return box(0.5, 0.06, 0.02, m, { ...P, x: -0.85 + i * 0.7, y: 0.36, z: -2.245, shadow: false }, 0.01);
  });

  // ---------- server rack ----------
  box(1.1, 2.3, 0.9, mat(0x1b1729, { roughness: 0.35, metalness: 0.4 }), { ...P, x: 3.2, y: 1.15, z: -2.4 }, 0.03);
  col.add(2.65, -2.85, 3.75, -1.95);
  const units = [1.95, 1.55, 1.15, 0.75].map((y, i) => {
    const front = box(0.9, 0.32, 0.03, mat(0x2e2745, { roughness: 0.4, metalness: 0.5, emissive: 0xff2222, emissiveIntensity: 0 }, false), { ...P, x: 3.2, y, z: -1.93 }, 0.01);
    front.userData.unit = i;
    const base = i === 1 ? 0xf6b94f : 0x5be3a8;
    const led = sphere(0.03, new THREE.MeshBasicMaterial({ color: base, toneMapped: false }), { ...P, x: 2.9, y, z: -1.9, shadow: false }, 10);
    sphere(0.03, new THREE.MeshBasicMaterial({ color: base, toneMapped: false }), { ...P, x: 3.0, y, z: -1.9, shadow: false }, 10);
    for (let k = 0; k < 6; k++) box(0.05, 0.2, 0.01, mat(0x14111f), { ...P, x: 3.15 + k * 0.08, y, z: -1.91, shadow: false });
      return { front, led, base };
  });
  box(0.03, 0.8, 0.03, glow(0x6aa3ff, 3), { ...P, x: 3.58, y: 1.55, z: -1.9, shadow: false });
  for (const [t, y] of [['MSK', 1.95], ['EU', 1.15]] as const) {
    const l = label(t, 0.3, 0.11);
    l.position.set(3.4, y, -1.9);
    root.add(l);
  }

  // ---------- rug ----------
  // classic rug: purple rings with gold dotted bands
  const rugTex = canvasTex(1024, 1024, (c, w) => {
    const cx = w / 2, k0 = w / 512;
    const cols = ['#4a3a6b', '#6b58a0', '#8a6cc8', '#a8854a', '#3a2c55', '#7a5aa8'];
    for (let k = 12; k > 0; k--) {
      c.fillStyle = cols[k % cols.length];
      c.beginPath(); c.arc(cx, cx, k * 21 * k0, 0, 7); c.fill();
      if (k % 2) for (let a = 0; a < 24; a++) {
        const an = (a / 24) * Math.PI * 2;
        c.fillStyle = cols[(k + 2) % cols.length];
        c.beginPath(); c.arc(cx + Math.cos(an) * (k * 21 - 10) * k0, cx + Math.sin(an) * (k * 21 - 10) * k0, 4 * k0, 0, 7); c.fill();
      }
    }
    const rr = rng(5);
    for (let n = 0; n < 24000; n++) { c.fillStyle = `rgba(0,0,0,${rr() * 0.08})`; c.fillRect(rr() * w, rr() * w, 1, 2); }
  });
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.4, 64), mat(0xffffff, { map: rugTex, roughness: 1, transparent: true }, false));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.3, 0.006, 0.6);
  rug.receiveShadow = true;
  root.add(rug);

  // ---------- door + portal frame ----------
  const obsM = mat(0x1a0b2e, { roughness: 0.3, metalness: 0.2 });
  box(0.25, 2.4, 0.3, obsM, { ...P, x: 3.92, y: 1.2, z: 0.65 });
  box(0.25, 2.4, 0.3, obsM, { ...P, x: 3.92, y: 1.2, z: 2.15 });
  box(0.25, 0.3, 1.8, obsM, { ...P, x: 3.92, y: 2.35, z: 1.4 });
  const portalTex = canvasTex(64, 128, (c) => {
    const rr = rng(4);
    for (let y = 0; y < 128; y += 2) for (let x = 0; x < 64; x += 2) {
      const v = rr();
      c.fillStyle = `rgba(${(110 + v * 110) | 0},${(30 + v * 60) | 0},${(190 + v * 65) | 0},${0.55 + v * 0.4})`;
      c.fillRect(x, y, 2, 2);
    }
  });
  portalTex.wrapS = portalTex.wrapT = THREE.RepeatWrapping;
  portalTex.magFilter = THREE.NearestFilter;
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.2), new THREE.MeshBasicMaterial({ map: portalTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  portal.position.set(4.02, 1.1, 1.4);
  portal.rotation.y = -Math.PI / 2;
  portal.visible = false;
  root.add(portal);
  const portalLight = new THREE.PointLight(0xb060ff, 0, 5, 2);
  portalLight.position.set(3.4, 1.2, 1.4);
  root.add(portalLight);
  const doorPivot = new THREE.Group();
  doorPivot.position.set(3.88, 0, 2);
  root.add(doorPivot);
  box(0.06, 2.2, 1.2, mat(0x8d6a52, { roughness: 0.55 }), { parent: doorPivot, y: 1.1, z: -0.6 }, 0.01);
  for (const [y, h] of [[1.6, 0.7], [0.55, 0.7]]) box(0.02, h, 0.9, mat(0x7a5a44, { roughness: 0.6 }), { parent: doorPivot, x: -0.04, y, z: -0.6, shadow: false }, 0.01);
  sphere(0.045, mat(0xd9c27a, { metalness: 0.9, roughness: 0.25 }), { parent: doorPivot, x: -0.08, y: 1.05, z: -1.05 }, 12);
  const doorCol = col.add(3.6, 0.8, 4.2, 2.0, Infinity, 'door');

  // ---------- bookcase (bible) ----------
  const bcG = new THREE.Group();
  root.add(bcG);
  const BCX = -1.6, BCZ = 2.72;
  const bcM = mat(0x5a4636, { roughness: 0.6 });
  box(1.8, 2.3, 0.04, mat(0x4a3a2e), { parent: bcG, x: BCX, y: 1.15, z: BCZ + 0.2 });
  box(0.06, 2.3, 0.46, bcM, { parent: bcG, x: BCX - 0.9, y: 1.15, z: BCZ });
  box(0.06, 2.3, 0.46, bcM, { parent: bcG, x: BCX + 0.9, y: 1.15, z: BCZ });
  [0.04, 0.6, 1.16, 1.72, 2.28].forEach((y) => box(1.8, 0.05, 0.46, bcM, { parent: bcG, x: BCX, y, z: BCZ }));
  const bookColors = [0x6b6380, 0x8a3a3a, 0x3a5a8a, 0x5a7a4a, 0x8a6a3a, 0x4a3a6a];
  const br = rng(13);
  let bible: THREE.Vector3 | null = null;
  [0.065, 0.625, 1.185, 1.745].forEach((y, sh) => {
    let x = BCX - 0.84;
    let i = 0;
    while (x < BCX + 0.8) {
      const w = 0.06 + br() * 0.06, h = 0.34 + br() * 0.14;
      if (sh === 2 && i === 6) {
        bible = new THREE.Vector3(x + 0.04, y + 0.22, BCZ - 0.05);
        box(0.075, 0.44, 0.32, mat(0x3a120e, { roughness: 0.55 }), { parent: bcG, x: x + 0.04, y: y + 0.22, z: BCZ - 0.02, rz: 0.04 }, 0.01);
        box(0.08, 0.02, 0.33, mat(0xd8b04a, { metalness: 0.9, roughness: 0.25 }), { parent: bcG, x: x + 0.04, y: y + 0.32, z: BCZ - 0.02 });
        x += 0.1;
        i++;
        continue;
      }
      if (x + w > BCX + 0.86) break;
      const tilt = br() < 0.08 ? 0.15 : 0;
      box(w, h, 0.3, mat(bookColors[(i * 7 + sh * 3) % bookColors.length], { roughness: 0.7 }), { parent: bcG, x: x + w / 2, y: y + h / 2, z: BCZ - 0.02, rz: tilt });
      x += w + 0.006;
      i++;
    }
  });
  const bcCol = col.add(BCX - 0.95, BCZ - 0.25, BCX + 0.95, BCZ + 0.25);
  // the secret passage behind the bookcase: a crayon-drawn doorway on the wall (revealed when the shelf slides)
  const PASS = { x: BCX + 0.3, z: 2.93, w: 1.0, h: 2.0 };
  const passTex = canvasTex(256, 512, (c, w, h) => {
    const arch = () => { c.beginPath(); c.moveTo(12, h); c.lineTo(12, 128); c.arc(w / 2, 128, w / 2 - 12, Math.PI, 0); c.lineTo(w - 12, h); c.closePath(); };
    c.save(); arch(); c.clip();
    c.fillStyle = '#f4efe2'; c.fillRect(0, 0, w, h);
    const r = rng(77);
    c.lineCap = 'round';
    // paper grain
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(120,100,80,${r() * 0.06})`; c.fillRect(r() * w, r() * h, 2, 2); }
    // a scribbled night sky through the doorway, drawn in wax crayon strokes
    const fill = (col: string, y0: number, y1: number, n: number) => {
      c.strokeStyle = col; c.lineWidth = 7;
      for (let i = 0; i < n; i++) { const y = y0 + r() * (y1 - y0); c.globalAlpha = 0.55 + r() * 0.35; c.beginPath(); c.moveTo(18 + r() * 10, y); c.lineTo(w - 18 - r() * 10, y + (r() - 0.5) * 18); c.stroke(); }
      c.globalAlpha = 1;
    };
    fill('#3a4ab8', 30, 330, 90); fill('#6a3ab8', 200, 400, 50); fill('#4ab86a', 380, h - 20, 60);
    // sun, little house and a path, like a kid's drawing
    c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(70, 90, 30, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffd23a'; c.lineWidth = 5;
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; c.beginPath(); c.moveTo(70 + Math.cos(a) * 38, 90 + Math.sin(a) * 38); c.lineTo(70 + Math.cos(a) * 54, 90 + Math.sin(a) * 54); c.stroke(); }
    c.strokeStyle = '#e8503a'; c.lineWidth = 6; c.strokeRect(150, 300, 70, 60);
    c.beginPath(); c.moveTo(142, 302); c.lineTo(185, 258); c.lineTo(228, 302); c.stroke();
    c.strokeStyle = '#c89a5a'; c.lineWidth = 12; c.beginPath(); c.moveTo(128, h - 10); c.quadraticCurveTo(110, 440, 180, 370); c.stroke();
    c.restore();
    // thick black outline of the doorway (arched top)
    c.strokeStyle = '#1a1420'; c.lineWidth = 14;
    c.beginPath(); c.moveTo(12, h - 4); c.lineTo(12, 128); c.arc(w / 2, 128, w / 2 - 12, Math.PI, 0); c.lineTo(w - 12, h - 4); c.stroke();
  });
  const passMat = new THREE.MeshStandardMaterial({ map: passTex, emissive: 0xffffff, emissiveMap: passTex, emissiveIntensity: 0.55, roughness: 0.9, alphaTest: 0.5 });
  const pass = new THREE.Mesh(new THREE.PlaneGeometry(PASS.w, PASS.h), passMat);
  pass.position.set(PASS.x, PASS.h / 2, PASS.z);
  pass.rotation.y = Math.PI;
  root.add(pass);
  const passLight = new THREE.PointLight(0xffe6a0, 0, 3.2, 2);
  passLight.position.set(PASS.x, 1.2, 2.5);
  root.add(passLight);

  // ---------- closet ----------
  const cwd = mat(0x6a4630, { roughness: 0.55 });
  box(1.7, 0.06, 0.6, cwd, { ...P, x: 0.2, y: 2.4, z: 2.62 });
  box(1.7, 0.08, 0.6, cwd, { ...P, x: 0.2, y: 0.04, z: 2.62 });
  box(1.7, 2.4, 0.05, mat(0x4a3020), { ...P, x: 0.2, y: 1.2, z: 2.9 });
  box(0.06, 2.4, 0.6, cwd, { ...P, x: -0.62, y: 1.2, z: 2.62 });
  box(0.06, 2.4, 0.6, cwd, { ...P, x: 1.02, y: 1.2, z: 2.62 });
  cyl(0.02, 0.02, 1.5, mat(0xb8b8c4, { metalness: 0.9, roughness: 0.2 }), { ...P, x: 0.2, y: 2.1, z: 2.62, rz: Math.PI / 2 });
  const hangers = new THREE.Group();
  root.add(hangers);
  col.add(-0.65, 2.32, 1.05, 2.95);
  // two hinged doors (they swing open when someone walks up to the closet)
  const doorW = mat(0x7a5238, { roughness: 0.5 });
  const closetDoors = [-1, 1].map((sd) => {
    const piv = new THREE.Group();
    piv.position.set(0.2 + sd * 0.82, 0, 2.31);
    root.add(piv);
    box(0.8, 2.3, 0.04, doorW, { parent: piv, x: -sd * 0.4, y: 1.22 }, 0.01);
    for (const [y, hh] of [[1.75, 0.8], [0.62, 0.8]]) box(0.6, hh, 0.02, mat(0x6a452e, { roughness: 0.6 }), { parent: piv, x: -sd * 0.4, y, z: -0.03, shadow: false }, 0.01);
    cyl(0.015, 0.015, 0.22, mat(0xd9c27a, { metalness: 0.9, roughness: 0.25 }), { parent: piv, x: -sd * 0.72, y: 1.2, z: -0.06 });
    return { piv, sd };
  });

  // ---------- bed (new) ----------
  // Along the south wall between the closet and the plant: headboard against the closet side,
  // clear of the door's swing (door opens to z = 2) and of the walk to the door.
  const BX = 2.08, BZ = 2.52;
  const bedM = mat(0x3a3354, { roughness: 0.7 });
  box(1.95, 0.3, 0.95, mat(0x5a4636, { roughness: 0.6 }), { ...P, x: BX, y: 0.15, z: BZ }, 0.04);
  const mattress = box(1.87, 0.22, 0.87, mat(0xe8e2ff, { roughness: 0.9 }), { ...P, x: BX, y: 0.41, z: BZ }, 0.08);
  const blanket = box(1.25, 0.08, 0.9, bedM, { ...P, x: BX + 0.33, y: 0.54, z: BZ }, 0.04);
  box(0.4, 0.14, 0.7, mat(0xf4f0ff, { roughness: 0.95 }), { ...P, x: BX - 0.68, y: 0.6, z: BZ }, 0.07);
  box(0.08, 0.8, 0.95, mat(0x5a4636, { roughness: 0.6 }), { ...P, x: BX - 0.95, y: 0.55, z: BZ }, 0.03);
  col.add(BX - 0.99, BZ - 0.48, BX + 0.98, BZ + 0.45, 0.55, 'bed');

  // ---------- hatches ----------
  const hatchM = mat(0x5a4636, { roughness: 0.6 });
  box(0.9, 0.04, 0.8, hatchM, { ...P, x: -1.6, y: 0.02, z: 1.6 }, 0.01);
  cyl(0.04, 0.04, 0.02, mat(0x888899, { metalness: 0.9, roughness: 0.3 }), { ...P, x: -1.6, y: 0.05, z: 1.3, rx: Math.PI / 2 }, 12);
  box(1, 0.04, 0.8, hatchM, { ...P, x: 0.8, y: 3.58, z: 0.2 }, 0.01);

  // ceiling light (decor) — gives the room a soft fill
  const ceilLamp = sphere(0.18, mat(0xfff1d6, { emissive: 0xffe2b0, emissiveIntensity: 0.6 }, false), { ...P, x: 0.3, y: 3.45, z: 0.6, shadow: false }, 20);
  const fill = new THREE.PointLight(0xffd8c0, 4, 10, 1.6);
  ceilLamp.visible = false;
  fill.position.set(0.3, 3.1, 0.6);
  root.add(fill);

  // shards for the window break
  const shardM = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, roughness: 0.05, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const shards: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3; life: number; keep?: boolean }[] = [];
  /** Broken frame (classic): crossbars gone, side posts cracked and sagging, top bar knocked askew. */
  const brokenFrame = () => {
    frM1.visible = frM2.visible = false;
    frL.rotation.z = 0.2; frL.scale.y = 0.8; frL.position.y = 2.1;
    frR.rotation.z = -0.25; frR.scale.y = 0.65; frR.position.y = 1.95;
    frTop.rotation.z = 0.08; frTop.scale.x = 0.75; frTop.position.x = 1.25;
    frSill.rotation.z = -0.04; frSill.scale.x = 0.85;
  };
  const shatter = () => {
    // the crossbars fly into the room, splinters everywhere, then the frame stays broken
    for (const src of [frM1, frM2]) {
      const m = src.clone();
      root.add(m);
      shards.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.4, 1 + Math.random() * 2), r: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, 0), life: 6, keep: true });
    }
    for (let i = 0; i < 18; i++) {
      const w = 0.03 + Math.random() * 0.05;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12 + Math.random() * 0.3, w), frame);
      m.position.set(0.5 + Math.random() * 1.8, 1.65 + Math.random() * 1.3, -2.95);
      m.castShadow = true;
      root.add(m);
      shards.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, 0.8 + Math.random() * 2.4), r: new THREE.Vector3(Math.random() * 10, Math.random() * 10, 0), life: 6 });
    }
    brokenFrame();
    for (let i = 0; i < 46; i++) {
      const s = 0.05 + Math.random() * 0.12;
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(s), shardM);
      m.position.set(0.6 + Math.random() * 1.6, 1.7 + Math.random() * 1.25, -2.95);
      root.add(m);
      shards.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, 0.6 + Math.random() * 2.2), r: new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0), life: 3 });
    }
  };
  const updateShards = (dt: number) => {
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.life -= dt;
      s.v.y -= 9.8 * dt;
      s.m.position.addScaledVector(s.v, dt);
      if (s.m.position.y < 0.03) { s.m.position.y = 0.03; s.v.set(0, 0, 0); s.r.set(0, 0, 0); }
      s.m.rotation.x += s.r.x * dt;
      s.m.rotation.y += s.r.y * dt;
      if (s.life < 0) { root.remove(s.m); if (!s.keep) s.m.geometry.dispose(); shards.splice(i, 1); }
    }
  };

  const decor = buildDecor(root);
  col.addC(decor.plant.x, decor.plant.z, 0.48, 0.48);

  return {
    decor, glass, shatter, brokenFrame, updateShards,
    root, col, screen: { canvas: screenCanvas, tex: screenTex, mesh: screen }, screenGlow, strips, rgbLight, shadeM, lampLight, eq, sub, cone,
    bedBox: { x0: BX - 0.99, z0: BZ - 0.48, x1: BX + 0.98, z1: BZ + 0.45 }, pads, units, portal, portalTex, portalLight, doorPivot, doorCol, bible: bible as THREE.Vector3 | null, hangers, closetDoors, bookcase: { g: bcG, col: bcCol, x0: BCX }, pass: { mesh: pass, light: passLight, ...PASS }, mattress, blanket, ceilLamp, fill, moon,
  };
}
export type RoomParts = ReturnType<typeof buildRoom>;
