/**
 * Behind the door, before the portal is lit: a world drawn in crayons on paper (classic r14),
 * sealed off by a faint honeycomb barrier that glows as you come closer. Clipped to the space
 * beyond the door (x > PX) and in front of the back wall, so it never shows through the window.
 */
import * as THREE from 'three';
import { canvasTex, disposeTree, rng } from '@/engine/build';

const PX = 4.0, PZ = 1.4;

export function kidWorld(renderer: THREE.WebGLRenderer, root: THREE.Object3D) {
  const R0 = rng(14);
  const R = (a: number, b: number) => a + R0() * (b - a);
  const G = new THREE.Group();
  G.name = 'kidWorld';
  root.add(G);

  // ---- crayon drawing helpers ----
  type C = CanvasRenderingContext2D;
  const scrib = (x: C, col: string, x0: number, y0: number, w: number, h: number, n: number, lw = 3, ang: number | null = null) => {
    x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'round'; x.globalAlpha = 0.85;
    for (let i = 0; i < n; i++) {
      const a = ang === null ? R(-0.6, 0.6) : ang + R(-0.15, 0.15), cx = x0 + R(0, w), cy = y0 + R(0, h), l = R(10, 40);
      x.beginPath(); x.moveTo(cx - Math.cos(a) * l, cy - Math.sin(a) * l);
      x.quadraticCurveTo(cx + R(-4, 4), cy + R(-4, 4), cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke();
    }
    x.globalAlpha = 1;
  };
  const wob = (x: C, pts: number[][], col: string, lw = 5) => {
    x.strokeStyle = col; x.lineWidth = lw; x.lineJoin = 'round'; x.beginPath();
    pts.forEach((p, i) => { const px = p[0] + R(-2, 2), py = p[1] + R(-2, 2); if (i) x.lineTo(px, py); else x.moveTo(px, py); });
    x.stroke();
  };
  const paper = (x: C, w: number, h: number, col = '#fbf7ec') => {
    x.fillStyle = col; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(120,100,60,${R(0.02, 0.06)})`; x.fillRect(R(0, w), R(0, h), 1, 1); }
  };
  const tex = (w: number, h: number, f: (x: C, w: number, h: number) => void, rep?: [number, number]) => {
    const t = canvasTex(w, h, f);
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); }
    return t;
  };
  const CLIP = [new THREE.Plane(new THREE.Vector3(0, 0, 1), 2.97), new THREE.Plane(new THREE.Vector3(1, 0, 0), -PX)];
  const B = (map: THREE.Texture, o: THREE.MeshBasicMaterialParameters = {}) =>
    new THREE.MeshBasicMaterial({ map, fog: false, toneMapped: false, clippingPlanes: CLIP, color: 0x9e9e9e, ...o });
  const S = (map: THREE.Texture) => new THREE.SpriteMaterial({ map, fog: false, toneMapped: false, clippingPlanes: CLIP, color: 0x9e9e9e });

  // ---- sky: paper, blue strokes, smiling sun, clouds, tick-birds, grass strip ----
  const skyT = tex(2048, 512, (x, w, h) => {
    paper(x, w, h); scrib(x, '#7cc4f2', 0, 0, w, h * 0.75, 1400, 7, 0);
    const sx = w * 0.62, sy = h * 0.2;
    x.fillStyle = '#ffd93b'; x.beginPath(); x.arc(sx, sy, 46, 0, 7); x.fill();
    scrib(x, '#ffb800', sx - 40, sy - 40, 80, 80, 60, 5);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; wob(x, [[sx + Math.cos(a) * 62, sy + Math.sin(a) * 62], [sx + Math.cos(a) * 100, sy + Math.sin(a) * 100]], '#ffb800', 7); }
    x.fillStyle = '#3a2a1a'; x.beginPath(); x.arc(sx - 15, sy - 8, 5, 0, 7); x.arc(sx + 15, sy - 8, 5, 0, 7); x.fill();
    x.strokeStyle = '#3a2a1a'; x.lineWidth = 4; x.beginPath(); x.arc(sx, sy + 6, 18, 0.2, Math.PI - 0.2); x.stroke();
    for (const c of [[w * 0.3, h * 0.22], [w * 0.85, h * 0.3], [w * 0.45, h * 0.36], [w * 0.1, h * 0.3]]) {
      x.fillStyle = '#fff';
      for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(c[0] + k * 34 - 60, c[1] + (k % 2 ? -14 : 6), 34, 0, 7); x.fill(); }
      for (let k = 0; k < 5; k++) { x.strokeStyle = '#9bb7d6'; x.lineWidth = 4; x.beginPath(); x.arc(c[0] + k * 34 - 60, c[1] + (k % 2 ? -14 : 6), 34, Math.PI * 1.05, Math.PI * 1.95); x.stroke(); }
    }
    for (let b = 0; b < 6; b++) { const bx = R(w * 0.2, w * 0.8), by = R(h * 0.1, h * 0.45); wob(x, [[bx - 14, by - 6], [bx, by + 4], [bx + 14, by - 6]], '#333', 4); }
    x.fillStyle = '#7ccf5a'; x.fillRect(0, h * 0.8, w, h * 0.2); scrib(x, '#4ea83a', 0, h * 0.78, w, h * 0.22, 900, 5, -1.3);
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(16, 48, 16, Math.PI / 2, Math.PI, 0, Math.PI / 2 + 0.08), B(skyT, { side: THREE.BackSide }));
  sky.position.set(PX, -0.6, PZ);
  G.add(sky);

  const grassT = tex(512, 512, (x, w, h) => { paper(x, w, h, '#8edb66'); scrib(x, '#5bb544', 0, 0, w, h, 1600, 5, -1.4); scrib(x, '#a8ec7c', 0, 0, w, h, 500, 3, -1.2); }, [6, 6]);
  const gr = new THREE.Mesh(new THREE.CircleGeometry(16, 40, -Math.PI / 2, Math.PI), B(grassT));
  gr.rotation.x = -Math.PI / 2;
  gr.position.set(PX + 0.02, 0.002, PZ);
  G.add(gr);

  // ---- little house with a spiral of smoke ----
  const houseT = tex(512, 384, (x, w, h) => {
    paper(x, w, h, '#f6e9d0'); scrib(x, '#ff7a6b', 0, 0, w, h, 900, 8);
    const win = (x0: number, y0: number) => {
      x.fillStyle = '#9fdcff'; x.fillRect(x0, y0, 110, 100); scrib(x, '#6cc0f5', x0, y0, 110, 100, 40, 4);
      wob(x, [[x0, y0], [x0 + 110, y0], [x0 + 110, y0 + 100], [x0, y0 + 100], [x0, y0]], '#3a2a1a', 6);
      wob(x, [[x0 + 55, y0], [x0 + 55, y0 + 100]], '#3a2a1a', 5); wob(x, [[x0, y0 + 50], [x0 + 110, y0 + 50]], '#3a2a1a', 5);
    };
    win(50, 70); win(w - 160, 70);
    x.fillStyle = '#a8683a'; x.fillRect(w / 2 - 50, h - 190, 100, 190); scrib(x, '#7a4a22', w / 2 - 50, h - 190, 100, 190, 40, 5);
    wob(x, [[w / 2 - 50, h], [w / 2 - 50, h - 190], [w / 2 + 50, h - 190], [w / 2 + 50, h]], '#3a2a1a', 6);
    x.fillStyle = '#ffd93b'; x.beginPath(); x.arc(w / 2 + 30, h - 95, 8, 0, 7); x.fill();
    wob(x, [[4, 4], [w - 4, 4], [w - 4, h - 4], [4, h - 4], [4, 4]], '#3a2a1a', 8);
  });
  const roofT = tex(256, 256, (x, w, h) => { paper(x, w, h, '#b0502c'); scrib(x, '#7a2e16', 0, 0, w, h, 500, 6, 0.2); });
  const house = new THREE.Group();
  house.position.set(PX + 7.5, 0, PZ + 0.6);
  house.rotation.y = -Math.PI / 2 + 0.15;
  G.add(house);
  const rM = B(roofT), hM = B(houseT);
  const hb = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 2.6), [rM, rM, rM, rM, hM, hM]);
  hb.position.y = 1.2; house.add(hb);
  const rf = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 2.3, 1.6, 4, 1), rM);
  rf.rotation.y = Math.PI / 4; rf.scale.set(1.15, 1, 0.95); rf.position.y = 3.2; house.add(rf);
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1, 0.4), rM);
  ch.position.set(0.8, 3.6, 0); house.add(ch);
  const smT = tex(128, 256, (x, w, h) => {
    x.strokeStyle = '#777'; x.lineWidth = 5; x.beginPath();
    for (let t = 0; t < 1; t += 0.01) { const y = h - t * h, xx = w / 2 + Math.sin(t * 14) * 30 * t; if (t) x.lineTo(xx, y); else x.moveTo(xx, y); }
    x.stroke();
  });
  const sm = new THREE.Sprite(S(smT));
  sm.scale.set(0.7, 1.4, 1);
  sm.position.set(0.8, 4.8, 0);
  house.add(sm);

  // ---- picket fence on an arc ----
  const fT = tex(64, 256, (x, w, h) => {
    x.fillStyle = '#fff7e0'; x.beginPath(); x.moveTo(6, h - 4); x.lineTo(6, 40); x.lineTo(w / 2, 6); x.lineTo(w - 6, 40); x.lineTo(w - 6, h - 4); x.closePath(); x.fill();
    scrib(x, '#e8c98a', 6, 30, w - 12, h - 30, 40, 3, -1.5); wob(x, [[6, h - 4], [6, 40], [w / 2, 6], [w - 6, 40], [w - 6, h - 4]], '#3a2a1a', 4);
  });
  const fm = B(fT, { transparent: true, side: THREE.DoubleSide, alphaTest: 0.5 });
  const picket = new THREE.PlaneGeometry(0.32, 1.1);
  for (let i = -16; i <= 16; i++) {
    const a = (i / 16) * 1.2, r = 5.2;
    const p = new THREE.Mesh(picket, fm);
    p.position.set(PX + Math.cos(a) * r, 0.55, PZ + Math.sin(a) * r);
    p.rotation.y = -a - Math.PI / 2;
    G.add(p);
  }
  for (const y of [0.35, 0.8]) {
    const bar = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.04, 4, 48, 2.4), new THREE.MeshBasicMaterial({ color: 0x958869, fog: false, toneMapped: false, clippingPlanes: CLIP }));
    bar.rotation.x = Math.PI / 2; bar.rotation.z = -1.2; bar.position.set(PX, y, PZ);
    G.add(bar);
  }

  // ---- round trees, flowers, stick-figure family ----
  const tT = tex(256, 256, (x, w, h) => {
    x.fillStyle = '#5fc64a'; x.beginPath(); x.arc(w / 2, h / 2, 120, 0, 7); x.fill();
    scrib(x, '#3f9a32', 20, 20, w - 40, h - 40, 180, 6);
    for (let k = 0; k < 7; k++) { x.fillStyle = '#ff4040'; x.beginPath(); x.arc(R(60, 200), R(60, 200), 11, 0, 7); x.fill(); }
    wob(x, Array.from({ length: 30 }, (_, i) => { const a = (i / 29) * Math.PI * 2; return [w / 2 + Math.cos(a) * 120, h / 2 + Math.sin(a) * 120]; }), '#2d6a22', 6);
  });
  const trT = tex(64, 256, (x, w, h) => { paper(x, w, h, '#8a5a2e'); scrib(x, '#5a3518', 0, 0, w, h, 80, 5, -1.5); });
  const bills: THREE.Object3D[] = [];
  const tree = (x: number, z: number, s: number) => {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.5 * s, 2 * s), B(trT, { side: THREE.DoubleSide }));
    t.position.set(x, s, z);
    const c = new THREE.Sprite(S(tT));
    c.scale.set(2.6 * s, 2.6 * s, 1);
    c.position.set(x, 2.4 * s, z);
    G.add(t, c);
    bills.push(t);
  };
  tree(PX + 5, PZ + 3.5, 1.1); tree(PX + 9.5, PZ + 3, 1.3); tree(PX + 6.5, PZ - 3.3, 1.2);
  const flT = ['#ff5fa2', '#ffd93b', '#b57cff', '#ff7a3b'].map((col) => tex(64, 96, (x, w, h) => {
    x.strokeStyle = '#3f9a32'; x.lineWidth = 4; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 36); x.stroke();
    x.fillStyle = col;
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; x.beginPath(); x.arc(w / 2 + Math.cos(a) * 12, 28 + Math.sin(a) * 12, 10, 0, 7); x.fill(); }
    x.fillStyle = '#ffe066'; x.beginPath(); x.arc(w / 2, 28, 8, 0, 7); x.fill();
  }));
  const flM = flT.map(S);
  for (let i = 0; i < 26; i++) {
    const a = R(-1.3, 1.3), r = R(1.2, 9);
    const s = new THREE.Sprite(flM[i % 4]);
    s.scale.set(0.32, 0.48, 1);
    s.position.set(PX + Math.cos(a) * r, 0.24, PZ + Math.sin(a) * r);
    G.add(s);
  }
  const stT = tex(256, 256, (x) => {
    const man = (cx: number, s: number, col: string) => {
      x.strokeStyle = '#222'; x.lineWidth = 5;
      x.beginPath(); x.arc(cx, 60 * s + 40, 22 * s, 0, 7); x.stroke();
      x.beginPath();
      x.moveTo(cx, 82 * s + 40); x.lineTo(cx, 150 * s + 40);
      x.moveTo(cx - 30 * s, 110 * s + 40); x.lineTo(cx + 30 * s, 100 * s + 40);
      x.moveTo(cx, 150 * s + 40); x.lineTo(cx - 20 * s, 200 * s + 40);
      x.moveTo(cx, 150 * s + 40); x.lineTo(cx + 20 * s, 200 * s + 40);
      x.stroke();
      x.fillStyle = col; x.beginPath(); x.moveTo(cx - 18 * s, 90 * s + 40); x.lineTo(cx + 18 * s, 90 * s + 40); x.lineTo(cx + 26 * s, 150 * s + 40); x.lineTo(cx - 26 * s, 150 * s + 40); x.closePath(); x.fill();
    };
    man(70, 0.9, '#ff5fa2'); man(150, 1, '#4a8cff');
    x.strokeStyle = '#ff9c3b'; x.lineWidth = 5;
    x.beginPath(); x.ellipse(215, 225, 22, 12, 0, 0, 7); x.stroke();
    x.beginPath(); x.arc(238, 208, 10, 0, 7); x.stroke();
  });
  const st = new THREE.Sprite(S(stT));
  st.scale.set(2, 2, 1);
  st.position.set(PX + 6, 1, PZ + 1.2);
  G.add(st);

  // paper walls hiding the gap along the back wall line
  const topT = tex(1024, 512, (x, w, h) => { paper(x, w, h); scrib(x, '#7cc4f2', 0, 0, w, h, 900, 7, 0); });
  const wall = (m: THREE.Material, w: number, h: number, x: number, y: number, z: number) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z);
    G.add(p);
  };
  wall(B(skyT), 18, 10, PX + 9, 4.4, -2.9);
  wall(B(topT), 40, 26, PX + 16, 22.3, -2.91);
  wall(B(topT), 22, 36, PX + 18, 16, -2.92);
  wall(B(grassT), 18, 0.8, PX + 9, -0.2, -2.89);

  // ---- the barrier in the doorway ----
  const barU = { t: { value: 0 }, k: { value: 0 } };
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.7), new THREE.ShaderMaterial({
    uniforms: barU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float t,k;varying vec2 vU;void main(){vec2 p=vU*vec2(17.,27.);
      vec2 g=abs(fract(p+vec2(0.,.5*step(1.,mod(floor(p.y),2.))))-.5);float hex=smoothstep(.44,.5,max(g.x,g.y));
      float wave=.5+.5*sin(vU.y*18.-t*2.+sin(vU.x*9.+t)*1.5);float edge=smoothstep(.35,.5,max(abs(vU.x-.5),abs(vU.y-.5)));
      float a=(.012+.025*wave*hex+.05*edge)*(1.+k*1.5);gl_FragColor=vec4(vec3(.75,.95,1.)*a,1.);}`,
  }));
  bar.position.set(PX + 0.28, 1.3, PZ);
  bar.rotation.y = -Math.PI / 2;
  G.add(bar);
  G.traverse((o) => { o.renderOrder = 2; });
  renderer.localClippingEnabled = true;

  const wp = new THREE.Vector3();
  return {
    group: G,
    update(t: number, player: THREE.Vector3, cam: THREE.Vector3) {
      if (!G.visible) return;
      barU.t.value = t;
      const dd = Math.hypot(player.x - PX, player.z - PZ);
      barU.k.value += ((dd < 1.6 ? 1 - dd / 1.6 : 0) - barU.k.value) * 0.1;
      sm.position.y = 4.8 + Math.sin(t) * 0.08;
      for (const b of bills) { b.getWorldPosition(wp); b.rotation.y = Math.atan2(cam.x - wp.x, cam.z - wp.z); }
    },
    dispose() { disposeTree(G); },
  };
}
