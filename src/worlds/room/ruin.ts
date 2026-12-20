/**
 * NG+ room (classic round 13): cracked walls, a hole in the ceiling with plaster on the floor,
 * broken boards, torn wallpaper and slow dust. Purely decorative, nothing blocks the way.
 */
import * as THREE from 'three';
import { canvasTex, mat, rng } from '@/engine/build';

export function buildRuin(level: number): THREE.Group {
  const g = new THREE.Group();
  const r = rng(13 + level);
  const crackT = (seed: number) => canvasTex(256, 256, (x, w, h) => {
    const q = rng(seed);
    x.strokeStyle = 'rgba(10,6,14,.95)';
    x.lineCap = 'round';
    const br = (sx: number, sy: number, a: number, l: number, lw: number, d: number) => {
      if (d > 5 || l < 6) return;
      const ex = sx + Math.cos(a) * l, ey = sy + Math.sin(a) * l;
      x.lineWidth = lw;
      x.beginPath(); x.moveTo(sx, sy);
      x.quadraticCurveTo((sx + ex) / 2 + (q() - 0.5) * l * 0.3, (sy + ey) / 2 + (q() - 0.5) * l * 0.3, ex, ey);
      x.stroke();
      br(ex, ey, a + (q() - 0.5) * 0.9, l * 0.72, lw * 0.7, d + 1);
      if (q() < 0.6) br(ex, ey, a + (q() < 0.5 ? -1 : 1) * (0.5 + q() * 0.6), l * 0.55, lw * 0.6, d + 1);
    };
    for (let i = 0; i < 6; i++) br(w / 2, h / 2, (i / 6) * Math.PI * 2 + q() * 0.4, w * 0.16, 5, 0);
    const gr = x.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w * 0.14);
    gr.addColorStop(0, 'rgba(0,0,0,.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
  });
  const cm = [1, 2, 3].map((s) => new THREE.MeshBasicMaterial({ map: crackT(s), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const cracks: [number, number, number, number, number][] = [[-3.96, 1.9, -0.6, Math.PI / 2, 2.2], [3.96, 2.4, -1.0, -Math.PI / 2, 1.6], [-1.9, 2.6, 2.96, Math.PI, 1.8], [-2.2, 1.9, -2.96, 0, 1.4], [-3.96, 0.8, 1.8, Math.PI / 2, 1.2]];
  cracks.forEach(([x, y, z, ry, s], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), cm[i % 3]);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    g.add(m);
  });
  // hole in the ceiling and the plaster that fell out of it
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.9, 9), new THREE.MeshBasicMaterial({ color: 0x050308 }));
  hole.rotation.x = Math.PI / 2;
  hole.position.set(-1.2, 3.585, 0.6);
  g.add(hole);
  const plM = mat(0xb8a8c0, { roughness: 1, flatShading: true }), dkM = mat(0x2a2232, { roughness: 1, flatShading: true }), wd = mat(0x6a4a32, { roughness: 0.9 });
  for (let i = 0; i < 26; i++) {
    const s = 0.05 + r() * 0.16, a = r() * Math.PI * 2, d = r() * 1.3;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), i % 3 ? plM : dkM);
    m.position.set(-1.2 + Math.cos(a) * d, s * 0.4, 0.6 + Math.sin(a) * d);
    m.rotation.set(r() * 3, r() * 3, 0);
    m.scale.y = 0.55;
    m.castShadow = true;
    g.add(m);
  }
  // a few broken boards lying flat (low enough to walk over)
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 1.1 + r() * 0.6), wd);
    b.position.set(-1.7 + i * 0.32, 0.02 + i * 0.012, 0.5 + r() * 0.4);
    b.rotation.set(0, r() * 2, (r() - 0.5) * 0.15);
    b.castShadow = true;
    g.add(b);
  }
  // torn wallpaper strips hanging from the right wall
  const tp = mat(0x3a2a4a, { side: THREE.DoubleSide, roughness: 0.9 });
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 1.1 + r() * 0.6), tp);
    st.position.set(-3.94, 2.4 - r() * 0.4, 0.3 + i * 0.45);
    st.rotation.set(0, Math.PI / 2 - 0.3, (r() - 0.5) * 0.6);
    g.add(st);
  }
  // falling dust under the hole
  const n = 120, pa = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pa[i * 3] = -1.2 + (r() - 0.5) * 2.4; pa[i * 3 + 1] = r() * 3.3; pa[i * 3 + 2] = 0.6 + (r() - 0.5) * 2.4; }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pa, 3));
  const dust = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xd8c8e8, size: 0.025, transparent: true, opacity: 0.55, depthWrite: false }));
  g.add(dust);
  g.userData.tick = (dt: number, time: number) => {
    const p = pg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) { let y = p.getY(i) - dt * 0.12; if (y < 0) y = 3.3; p.setY(i, y); }
    p.needsUpdate = true;
    dust.position.x = Math.sin(time * 0.3) * 0.05;
  };
  return g;
}
