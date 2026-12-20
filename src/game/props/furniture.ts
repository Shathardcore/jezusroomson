/**
 * Furniture and clutter for the small card rooms (attic, the den under the lava). Each builder
 * returns a group with its origin on the floor; the "front" (where you sit / look at) faces +Z.
 */
import * as THREE from 'three';
import { box, canvasTex, cyl, glow, mat, sphere } from '@/engine/build';

const P = (g: THREE.Object3D) => ({ parent: g });

/** Wooden chair; `pad` = seat cushion material (velvet), `back` = backrest height (0 = stool). */
export function chair(wood: THREE.Material, pad: THREE.Material, back = 0.5, seatY = 0.46): THREE.Group {
  const g = new THREE.Group();
  const s = 0.44;
  box(s, 0.05, s, wood, { ...P(g), y: seatY - 0.04 }, 0.015);
  box(s - 0.04, 0.05, s - 0.04, pad, { ...P(g), y: seatY + 0.005 }, 0.02);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const h = z < 0 && back ? seatY + back : seatY - 0.06;
    cyl(0.02, 0.018, h, wood, { ...P(g), x: x * (s / 2 - 0.03), y: h / 2, z: z * (s / 2 - 0.03) }, 8);
  }
  if (back) {
    box(s, 0.1, 0.03, wood, { ...P(g), y: seatY + back - 0.06, z: -s / 2 + 0.03 }, 0.01);
    for (const x of [-0.08, 0, 0.08]) box(0.025, back - 0.16, 0.02, wood, { ...P(g), x, y: seatY + back / 2 - 0.04, z: -s / 2 + 0.03 });
  }
  // stretchers
  box(s - 0.06, 0.02, 0.02, wood, { ...P(g), y: 0.14, z: s / 2 - 0.03 });
  box(s - 0.06, 0.02, 0.02, wood, { ...P(g), y: 0.14, z: -s / 2 + 0.03 });
  return g;
}

/** Tall wing-back armchair in velvet (the dealer's throne). Seat top at ~0.5. */
export function throne(velvet: THREE.Material, wood: THREE.Material, gold: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  box(0.78, 0.36, 0.7, velvet, { ...P(g), y: 0.3 }, 0.06); // base
  box(0.62, 0.12, 0.58, velvet, { ...P(g), y: 0.5, z: 0.04 }, 0.05); // cushion
  box(0.8, 1.05, 0.16, velvet, { ...P(g), y: 0.95, z: -0.3 }, 0.07); // back
  // rounded crown of the back
  const crown = cyl(0.4, 0.4, 0.16, velvet, { ...P(g), y: 1.45, z: -0.3, rx: Math.PI / 2 }, 28);
  crown.scale.set(1, 1, 0.55);
  for (const x of [-1, 1]) {
    box(0.13, 0.28, 0.62, velvet, { ...P(g), x: x * 0.36, y: 0.6, z: 0 }, 0.05); // arms
    box(0.08, 0.6, 0.42, velvet, { ...P(g), x: x * 0.39, y: 1.05, z: -0.13 }, 0.04); // wings
    sphere(0.05, gold, { ...P(g), x: x * 0.36, y: 0.75, z: 0.3 }, 10);
    for (const z of [-0.28, 0.28]) cyl(0.03, 0.02, 0.12, wood, { ...P(g), x: x * 0.33, y: 0.06, z }, 8);
  }
  // buttoned back: little gold studs in a diamond grid
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3 - (r % 2); c++) sphere(0.018, gold, { ...P(g), x: (c - (2 - (r % 2)) / 2) * 0.2, y: 0.8 + r * 0.2, z: -0.215, shadow: false }, 6);
  return g;
}

/** Stack of poker chips. */
export function chips(colors: number[], n: number, seed = 1): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const c = colors[(i * 7 + seed) % colors.length];
    cyl(0.032, 0.032, 0.011, mat(c, { roughness: 0.45 }), { ...P(g), x: Math.sin(i * 2.1 + seed) * 0.003, y: 0.006 + i * 0.012, z: Math.cos(i * 1.7) * 0.003, shadow: i === n - 1 }, 18);
    if (i === n - 1) cyl(0.022, 0.022, 0.002, mat(0xf2ead6, { roughness: 0.6 }), { ...P(g), y: 0.012 + i * 0.012, shadow: false }, 18);
  }
  return g;
}

/** Hanging enamel lamp with a warm pool of light under it. Returns the group and its spot. */
export function hangingLamp(shadeColor: number, cord: number, power = 22): { g: THREE.Group; spot: THREE.SpotLight; bulb: THREE.Mesh } {
  const g = new THREE.Group();
  cyl(0.006, 0.006, cord, mat(0x111111), { ...P(g), y: -cord / 2, shadow: false }, 6);
  const out = mat(shadeColor, { roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.34, 0.24, 32, 1, true), out);
  shade.position.y = -cord - 0.12;
  g.add(shade);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.335, 0.235, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9c0, side: THREE.BackSide, toneMapped: false }));
  inner.position.y = -cord - 0.12;
  g.add(inner);
  cyl(0.07, 0.07, 0.05, mat(0x2a2a2a, { metalness: 0.7, roughness: 0.3 }), { ...P(g), y: -cord + 0.01, shadow: false }, 16);
  const bulb = sphere(0.06, glow(0xfff0c8, 5), { ...P(g), y: -cord - 0.16, shadow: false }, 12);
  const spot = new THREE.SpotLight(0xffdcae, power, 5, 0.75, 0.55, 1.4);
  spot.position.y = -cord - 0.12;
  spot.target.position.set(0, -cord - 3, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0015;
  g.add(spot, spot.target);
  return { g, spot, bulb };
}

/** Old travel trunk with brass corners and straps. */
export function trunk(body: number, seed = 0): THREE.Group {
  const g = new THREE.Group();
  const m = mat(body, { roughness: 0.7 });
  const brass = mat(0xc8a050, { metalness: 0.85, roughness: 0.35 });
  const strap = mat(0x3a2414, { roughness: 0.8 });
  box(0.9, 0.42, 0.52, m, { ...P(g), y: 0.21 }, 0.02);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.9, 20, 1, false, 0, Math.PI), m);
  lid.rotation.z = Math.PI / 2;
  lid.scale.set(1, 1, 0.5);
  lid.position.y = 0.42;
  lid.castShadow = lid.receiveShadow = true;
  g.add(lid);
  for (const x of [-0.25, 0.25]) {
    box(0.06, 0.43, 0.53, strap, { ...P(g), x, y: 0.215 });
    const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.06, 20, 1, false, 0, Math.PI), strap);
    s2.rotation.z = Math.PI / 2; s2.scale.set(1, 1, 0.5); s2.position.set(x, 0.42, 0);
    g.add(s2);
  }
  for (const x of [-0.44, 0.44]) for (const z of [-0.25, 0.25]) box(0.05, 0.08, 0.05, brass, { ...P(g), x, y: 0.04, z, shadow: false });
  box(0.07, 0.09, 0.02, brass, { ...P(g), y: 0.38, z: 0.265, shadow: false });
  g.rotation.y = seed * 0.3;
  return g;
}

/** Corner cobweb: a translucent canvas plane, put it diagonally into a corner. */
let webTex: THREE.CanvasTexture | null = null;
export function cobweb(size = 0.8): THREE.Mesh {
  webTex ??= canvasTex(256, 256, (c, w) => {
    c.strokeStyle = 'rgba(235,230,255,.55)';
    c.lineWidth = 1.2;
    const rays = 9;
    for (let i = 0; i < rays; i++) { const a = (i / (rays - 1)) * Math.PI / 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * w, Math.sin(a) * w); c.stroke(); }
    for (let r = 20; r < w; r += 22 + r * 0.08) {
      c.beginPath();
      for (let i = 0; i < rays; i++) {
        const a = (i / (rays - 1)) * Math.PI / 2, rr = r * (0.92 + ((i * 37) % 10) / 60);
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i) { const pa = ((i - 0.5) / (rays - 1)) * Math.PI / 2; c.quadraticCurveTo(Math.cos(pa) * rr * 0.86, Math.sin(pa) * rr * 0.86, x, y); } else c.moveTo(x, y);
      }
      c.stroke();
    }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: webTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55 }));
  m.geometry.translate(size / 2, -size / 2, 0);
  m.renderOrder = 2;
  return m;
}

/** Sagging garland of coloured bulbs from a to b. Returns the bulbs so a world can twinkle them. */
export function garland(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, n: number, sag = 0.25, colors = [0xffd24a, 0xff6a8a, 0x5be3a8, 0x6aa3ff]): THREE.Mesh[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) { const k = i / 24; pts.push(a.clone().lerp(b, k).setY(THREE.MathUtils.lerp(a.y, b.y, k) - Math.sin(k * Math.PI) * sag)); }
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.006, 4), mat(0x1a1a1a));
  parent.add(wire);
  const out: THREE.Mesh[] = [];
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const p = a.clone().lerp(b, k);
    p.y = THREE.MathUtils.lerp(a.y, b.y, k) - Math.sin(k * Math.PI) * sag - 0.035;
    const bulb = sphere(0.032, glow(colors[i % colors.length], 4), { parent, x: p.x, y: p.y, z: p.z, shadow: false }, 8);
    bulb.scale.y = 1.35;
    out.push(bulb);
  }
  return out;
}

/** Gramophone with a flared brass horn. */
export function gramophone(): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(0x5a2a1a, { roughness: 0.4, metalness: 0.1 });
  const brass = mat(0xd9a84a, { metalness: 0.9, roughness: 0.28, side: THREE.DoubleSide });
  box(0.36, 0.16, 0.36, wood, { ...P(g), y: 0.08 }, 0.02);
  cyl(0.15, 0.15, 0.012, mat(0x111111, { roughness: 0.3 }), { ...P(g), y: 0.166 }, 28);
  cyl(0.04, 0.04, 0.014, mat(0xc83a3a), { ...P(g), y: 0.17, shadow: false }, 12);
  cyl(0.012, 0.012, 0.3, brass, { ...P(g), x: 0.13, y: 0.3, z: -0.1 }, 8);
  const pts = [];
  for (let i = 0; i <= 12; i++) { const k = i / 12; pts.push(new THREE.Vector2(0.015 + Math.pow(k, 3.2) * 0.28, k * 0.42)); }
  const horn = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), brass);
  horn.position.set(0.13, 0.42, -0.1);
  horn.rotation.set(-0.9, 0, -0.5);
  horn.castShadow = true;
  g.add(horn);
  return g;
}

/** Leaning picture frame with a canvas painting (faces +Z, tilt it back yourself). */
export function painting(w: number, h: number, frame: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): THREE.Group {
  const g = new THREE.Group();
  const tex = canvasTex(256, Math.round((256 * h) / w), draw);
  plane(g, w, h, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
  const fm = mat(frame, { metalness: 0.6, roughness: 0.35 });
  const b = 0.05;
  box(w + b * 2, b, 0.04, fm, { ...P(g), y: h / 2 + b / 2 });
  box(w + b * 2, b, 0.04, fm, { ...P(g), y: -h / 2 - b / 2 });
  box(b, h, 0.04, fm, { ...P(g), x: w / 2 + b / 2 });
  box(b, h, 0.04, fm, { ...P(g), x: -w / 2 - b / 2 });
  return g;
}
function plane(g: THREE.Object3D, w: number, h: number, m: THREE.Material): void {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  p.position.z = 0.005;
  p.receiveShadow = true;
  g.add(p);
}

/** Dust sheet thrown over a forgotten armchair. */
export function sheetChair(): THREE.Group {
  const g = new THREE.Group();
  const cloth = mat(0x7c808a, { roughness: 1 });
  box(0.8, 0.5, 0.75, cloth, { ...P(g), y: 0.25 }, 0.12);
  box(0.8, 0.7, 0.2, cloth, { ...P(g), y: 0.75, z: -0.28 }, 0.1);
  for (const x of [-1, 1]) box(0.18, 0.25, 0.7, cloth, { ...P(g), x: x * 0.33, y: 0.6 }, 0.08);
  // draped hem
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    box(0.18, 0.06, 0.03, cloth, { ...P(g), x: Math.cos(a) * 0.42, y: 0.03, z: Math.sin(a) * 0.4, ry: -a + Math.PI / 2, shadow: false }, 0.01);
  }
  return g;
}

/** Velvet sofa, 3 cushions. */
export function sofa(velvet: THREE.Material, wood: THREE.Material, len = 1.9): THREE.Group {
  const g = new THREE.Group();
  box(len, 0.3, 0.8, velvet, { ...P(g), y: 0.27 }, 0.06);
  box(len, 0.62, 0.2, velvet, { ...P(g), y: 0.62, z: -0.32 }, 0.08);
  for (const x of [-1, 1]) box(0.18, 0.5, 0.8, velvet, { ...P(g), x: x * (len / 2 - 0.05), y: 0.42 }, 0.08);
  const n = 3, cw = (len - 0.3) / n;
  for (let i = 0; i < n; i++) box(cw - 0.02, 0.12, 0.6, velvet, { ...P(g), x: -len / 2 + 0.15 + cw * (i + 0.5), y: 0.47, z: 0.06 }, 0.05);
  for (const x of [-1, 1]) for (const z of [-1, 1]) cyl(0.03, 0.02, 0.12, wood, { ...P(g), x: x * (len / 2 - 0.1), y: 0.06, z: z * 0.33 }, 8);
  return g;
}

/** Hookah on the floor: glass base, brass stem, clay bowl with a glowing coal, a hose. */
export function hookah(): { g: THREE.Group; coal: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const glass = mat(0x5a2a8a, { roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.7 }, false);
  const brass = mat(0xd9a84a, { metalness: 0.9, roughness: 0.3 });
  const base = sphere(0.14, glass, { ...P(g), y: 0.14 }, 20);
  base.scale.y = 1.1;
  cyl(0.02, 0.025, 0.42, brass, { ...P(g), y: 0.46 }, 10);
  cyl(0.09, 0.012, 0.02, brass, { ...P(g), y: 0.5, shadow: false }, 16);
  cyl(0.05, 0.03, 0.07, mat(0x8a3a2a, { roughness: 0.8 }), { ...P(g), y: 0.7 }, 12);
  const coal = mat(0xff5a1a, { emissive: 0xff3a0a, emissiveIntensity: 2 }, false);
  cyl(0.035, 0.035, 0.015, coal, { ...P(g), y: 0.74, shadow: false }, 10);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02, 0.4, 0), new THREE.Vector3(0.2, 0.35, 0.05), new THREE.Vector3(0.35, 0.05, 0.15), new THREE.Vector3(0.55, 0.02, 0.2), new THREE.Vector3(0.7, 0.06, 0.12),
  ]), 24, 0.012, 6), mat(0x2a1a3a, { roughness: 0.6 }));
  hose.castShadow = true;
  g.add(hose);
  return { g, coal };
}

/** Wooden crate stamped with a word. */
export function crate(w: number, h: number, d: number, stamp = '', seed = 0): THREE.Group {
  const g = new THREE.Group();
  const wood = mat([0x7a5a3a, 0x6a4a2e, 0x8a6a44][seed % 3], { roughness: 0.85 });
  const dark = mat(0x4a321e, { roughness: 0.85 });
  box(w, h, d, wood, { ...P(g), y: h / 2 }, 0.01);
  for (const y of [0.03, h - 0.03]) for (const z of [-1, 1]) box(w + 0.01, 0.05, 0.02, dark, { ...P(g), y, z: z * (d / 2 + 0.002), shadow: false });
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(0.05, h, 0.02, dark, { ...P(g), x: x * (w / 2 - 0.025), y: h / 2, z: z * (d / 2 + 0.004), shadow: false });
  if (stamp) {
    const t = canvasTex(256, 128, (c) => {
      c.fillStyle = 'rgba(0,0,0,0)'; c.clearRect(0, 0, 256, 128);
      c.strokeStyle = c.fillStyle = 'rgba(30,14,8,.75)'; c.lineWidth = 6;
      c.strokeRect(14, 14, 228, 100);
      c.font = '800 54px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(stamp, 128, 66);
    });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, w * 0.35), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9 }));
    s.position.set(0, h / 2, d / 2 + 0.006);
    g.add(s);
  }
  return g;
}

/** Neon sign: glowing text on a dark backing plate, plus a coloured light. */
export function neonSign(text: string, color: string, w: number, h: number, font = '800 110px "Bricolage Grotesque", system-ui'): { g: THREE.Group; light: THREE.PointLight; mat: THREE.MeshBasicMaterial } {
  const g = new THREE.Group();
  const tex = canvasTex(512, Math.round((512 * h) / w), (c, W, H) => {
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = color;
    c.shadowBlur = 34;
    c.strokeStyle = color;
    c.lineWidth = 10;
    c.strokeText(text, W / 2, H / 2 + 6);
    c.shadowBlur = 12;
    c.fillStyle = '#fff6fa';
    c.fillText(text, W / 2, H / 2 + 6);
  });
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  p.position.z = 0.02;
  g.add(p);
  const light = new THREE.PointLight(new THREE.Color(color), 3, 4, 2);
  light.position.z = 0.4;
  g.add(light);
  return { g, light, mat: m };
}
