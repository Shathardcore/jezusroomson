/**
 * The classic room's signature details: fairy-light garlands, neon JEZUSROOMSON sign,
 * curtains, posters, wall clock, potted plant, floating dust and light shafts.
 * Ported from the classic `v2` module; `update()` animates bulbs, neon flicker, dust, clock.
 */
import * as THREE from 'three';
import { softPoints, box, canvasTex, mat } from '@/engine/build';

const glowTex = () => canvasTex(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,220,150,1)'); g.addColorStop(0.3, 'rgba(255,190,100,.35)'); g.addColorStop(1, 'rgba(255,170,80,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
});

function shaftMat(col: number, op: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(col) }, uOp: { value: op } },
    vertexShader: 'varying vec2 vUv;varying vec3 vN;varying vec3 vV;void main(){vUv=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
    // soft on every side: fades out where the beam enters the wall/shade, where it meets the floor
    // and towards the edges of each face, so no hard cut lines show where it crosses geometry
    fragmentShader: 'uniform vec3 uC;uniform float uOp;varying vec2 vUv;varying vec3 vN;varying vec3 vV;void main(){float e=pow(abs(dot(vN,vV)),2.);float f=fract(vUv.x*4.);float side=smoothstep(0.,.3,f)*smoothstep(1.,.7,f);float len=smoothstep(0.,.45,vUv.y)*smoothstep(1.,.72,vUv.y);float a=uOp*len*side*e;gl_FragColor=vec4(uC*a,1.);}',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/**
 * Moonlight through the window as a ray-marched volume inside a box (no cone geometry, so no
 * corners or cut lines). Each sample is lit if, traced back along the moon direction, it lands
 * inside the window opening (soft edges + mullion cross) and no occluder box (speaker console,
 * subwoofer) stands in between. Same direction as the moon DirectionalLight, so the beam meets
 * the shadow-mapped light patch on the floor.
 */
function windowBeam(): THREE.Mesh {
  const lo = new THREE.Vector3(-0.9, -0.05, -2.97), hi = new THREE.Vector3(2.4, 2.97, 1.8);
  const geo = new THREE.BoxGeometry(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z);
  geo.translate((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2);
  const occ = [
    [1.8, 0, -2.9, 2.6, 1.0, -2.1], // subwoofer
    [-1.4, 0, -2.95, 1.8, 0.5, -2.25], // console
    [-0.9, 0.5, -2.75, 1.3, 0.78, -2.45], // console top
  ];
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uLo: { value: lo }, uHi: { value: hi },
      uD: { value: new THREE.Vector3(-2.1, -5.5, 8.5).normalize() },
      uC: { value: new THREE.Color(0x9ec8ff) }, uOp: { value: 0.09 },
      uOa: { value: occ.map((o) => new THREE.Vector3(o[0], o[1], o[2])) },
      uOb: { value: occ.map((o) => new THREE.Vector3(o[3], o[4], o[5])) },
    },
    vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform vec3 uLo,uHi,uD,uC;uniform float uOp;uniform vec3 uOa[3],uOb[3];varying vec3 vW;
vec2 slab(vec3 o,vec3 d,vec3 a,vec3 b){vec3 i=1./d;vec3 t0=(a-o)*i,t1=(b-o)*i;vec3 mn=min(t0,t1),mx=max(t0,t1);return vec2(max(max(mn.x,mn.y),mn.z),min(min(mx.x,mx.y),mx.z));}
float lit(vec3 p){
  float s=(p.z+2.97)/uD.z; if(s<0.) return 0.;
  vec3 q=p-uD*s; float e=.03+.035*s;
  float m=smoothstep(.6-e,.6+e,q.x)*smoothstep(2.2+e,2.2-e,q.x)*smoothstep(1.7-e,1.7+e,q.y)*smoothstep(2.93+e,2.93-e,q.y);
  float bar=e*.6+.02; m*=1.-.75*(1.-smoothstep(.0,bar,abs(q.x-1.4)))*step(1.7,q.y); m*=1.-.75*(1.-smoothstep(.0,bar,abs(q.y-2.3)));
  for(int i=0;i<3;i++){vec2 t=slab(p,-uD,uOa[i],uOb[i]);if(t.x<t.y&&t.y>0.&&t.x<s)return 0.;}
  return m*exp(-s*.18);
}
void main(){
  vec3 ro=cameraPosition,rd=normalize(vW-ro);
  vec2 t=slab(ro,rd,uLo,uHi); float a=max(t.x,0.),b=t.y; if(b<=a) discard;
  float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  const int N=28; float dt=(b-a)/float(N); float acc=0.;
  for(int i=0;i<N;i++){vec3 p=ro+rd*(a+dt*(float(i)+n)); acc+=lit(p)*smoothstep(0.,.25,p.y);}
  acc*=dt; gl_FragColor=vec4(uC*acc*uOp*4.,1.);
}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

export function buildDecor(root: THREE.Object3D) {
  const deco = new THREE.Group();
  root.add(deco);

  // ---- garlands along three walls ----
  const bulbG = new THREE.SphereGeometry(0.035, 8, 6);
  const bulbCols = [0xffc46b, 0xff8fd0, 0x7fe0ff, 0xb9ff8a];
  const bulbs: { m: THREE.Mesh; c: THREE.Color; ph: number }[] = [];
  const glowT = glowTex();
  const garland = (x0: number, z0: number, x1: number, z1: number, n: number, sag: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      const y = 3.48 - Math.sin(t * Math.PI) * sag - Math.abs(Math.sin(t * Math.PI * 3)) * 0.08;
      pts.push(new THREE.Vector3(x, y + 0.03, z));
      const c = bulbCols[i % 4];
      const m = new THREE.Mesh(bulbG, new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
      m.position.set(x, y, z);
      deco.add(m);
      // small halo sprite per bulb (cheap fake light on the wallpaper)
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: c, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.scale.setScalar(0.32);
      m.add(s);
      bulbs.push({ m, c: new THREE.Color(c), ph: i * 0.7 });
    }
    const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x1a1428 }));
    deco.add(wire);
  };
  garland(-3.9, -2.9, 3.9, -2.9, 34, 0.04);
  garland(-3.9, -2.9, -3.9, 2.9, 26, 0.2);
  garland(-3.9, 2.9, 3.6, 2.9, 32, 0.22);
  // a few real lights so the garland actually tints the walls
  for (const [x, z, c] of [[-3.5, -2.5, 0xff8fd0], [0, -2.6, 0x7fe0ff], [-3.5, 1.8, 0xffc46b], [2, 2.6, 0xb9ff8a]] as const) {
    const l = new THREE.PointLight(c, 0.5, 3, 1.8);
    l.position.set(x, 3.25, z);
    deco.add(l);
  }

  // ---- neon sign ----
  const neonT = canvasTex(1024, 160, (x) => {
    x.font = "bold 112px 'Bricolage Grotesque', system-ui, sans-serif";
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.shadowColor = '#ff5ad1'; x.shadowBlur = 24; x.fillStyle = '#ffd6f4'; x.fillText('JEZUSROOMSON', 512, 84);
    x.shadowBlur = 8; x.fillText('JEZUSROOMSON', 512, 84);
  });
  const neonM = new THREE.MeshBasicMaterial({ map: neonT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.3), neonM);
  neon.position.set(-3.95, 2.6, 0.1);
  neon.rotation.y = Math.PI / 2;
  deco.add(neon);
  const neonL = new THREE.PointLight(0xff5ad1, 1.6, 3.2, 1.6);
  neonL.position.set(-3.6, 2.6, 0.1);
  deco.add(neonL);

  // ---- curtains on a brass rod ----
  const curtM = mat(0x7a2a7e, { roughness: 0.95 });
  for (const a of [0.32, 2.48]) for (let k = 0; k < 5; k++) box(0.11, 2.4, 0.07, curtM, { parent: deco, x: a - 0.2 + k * 0.1, y: 2.05, z: -2.86 + (k % 2) * 0.05 });
  const brass = mat(0xb89a5a, { metalness: 0.7, roughness: 0.35 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.7, 8), brass);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(1.4, 3.3, -2.84);
  deco.add(rod);

  // ---- posters ----
  const poster = (draw: (x: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const tex = canvasTex(512, Math.round((512 * h) / w), draw);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat(0xffffff, { map: tex, roughness: 0.7 }, false));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    deco.add(m);
    const fr = box(w + 0.06, h + 0.06, 0.02, mat(0x1b1729), { parent: deco, x, y, z, ry });
    fr.translateZ(-0.012);
  };
  poster((x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1b1050'); g.addColorStop(0.6, '#d9467a'); g.addColorStop(1, '#ffb36b');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#ffe7a8'; x.beginPath(); x.arc(w / 2, h * 0.62, 112, 0, 7); x.fill();
    x.fillStyle = '#1b1050'; for (let i = 0; i < 6; i++) x.fillRect(0, h * 0.62 + i * 18, w, 6 + i * 2);
    x.fillStyle = '#2a1440'; x.beginPath(); x.moveTo(0, h); x.lineTo(w * 0.3, h * 0.72); x.lineTo(w * 0.55, h * 0.82); x.lineTo(w * 0.8, h * 0.68); x.lineTo(w, h * 0.78); x.lineTo(w, h); x.fill();
    x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.fillText('NIGHT DRIVE', w / 2, 80);
  }, 0.62, 0.84, 3.97, 2.0, -0.3, -Math.PI / 2);
  poster((x, w, h) => {
    x.fillStyle = '#10202a'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#5be3a8'; x.lineWidth = 6;
    for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(w / 2, h / 2, 24 + i * 28, 0, 7); x.stroke(); }
    x.fillStyle = '#5be3a8'; x.font = 'bold 52px monospace'; x.textAlign = 'center'; x.fillText('NETHER.EXE', w / 2, h - 48);
  }, 0.62, 0.8, -3.2, 2.3, 2.965, Math.PI);

  // ---- wall clock (real time) ----
  const clkCv = document.createElement('canvas');
  clkCv.width = clkCv.height = 256;
  const clkT = new THREE.CanvasTexture(clkCv);
  clkT.colorSpace = THREE.SRGBColorSpace;
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.26, 32), new THREE.MeshBasicMaterial({ map: clkT }));
  clock.position.set(2.45, 2.65, 2.965);
  clock.rotation.y = Math.PI;
  deco.add(clock);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.025, 8, 32), mat(0x2a2236, { metalness: 0.4, roughness: 0.4 }));
  rim.position.set(2.45, 2.65, 2.96);
  deco.add(rim);
  let clkLast = -1;
  const drawClock = () => {
    const d = new Date(), s = d.getSeconds();
    if (s === clkLast) return;
    clkLast = s;
    const c = clkCv.getContext('2d')!;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.fillStyle = '#efe6cf'; c.fillRect(0, 0, 128, 128);
    c.translate(64, 64);
    c.strokeStyle = '#1b1729';
    for (let i = 0; i < 12; i++) { c.lineWidth = i % 3 ? 2 : 4; c.beginPath(); c.moveTo(0, -56); c.lineTo(0, i % 3 ? -50 : -46); c.stroke(); c.rotate(Math.PI / 6); }
    const hand = (a: number, l: number, w: number, col: string) => { c.save(); c.rotate(a); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 8); c.lineTo(0, -l); c.stroke(); c.restore(); };
    const h = d.getHours() % 12, m = d.getMinutes();
    hand(((h + m / 60) * Math.PI) / 6, 30, 5, '#1b1729');
    hand(((m + s / 60) * Math.PI) / 30, 44, 3, '#1b1729');
    hand((s * Math.PI) / 30, 48, 1.5, '#d62a2a');
    c.fillStyle = '#d62a2a'; c.beginPath(); c.arc(0, 0, 3.5, 0, 7); c.fill();
    clkT.needsUpdate = true;
  };
  drawClock();

  // ---- potted plant (lathe pot + curved vertex-coloured leaves) ----
  const PLX = 3.58, PLZ = 2.6;
  const pts = [[0, 0], [0.13, 0], [0.15, 0.02], [0.17, 0.26], [0.2, 0.3], [0.2, 0.34], [0.18, 0.34], [0.16, 0.3]].map(([a, b]) => new THREE.Vector2(a, b));
  const pot = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), mat(0xc9694d, { roughness: 0.75, side: THREE.DoubleSide }));
  pot.position.set(PLX, 0.01, PLZ);
  pot.receiveShadow = true;
  deco.add(pot);
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.17, 24), mat(0x2e1e14, { roughness: 1 }));
  soil.rotation.x = -Math.PI / 2;
  soil.position.set(PLX, 0.33, PLZ);
  deco.add(soil);
  const leafGeo = (L: number, W: number, bend: number, curl: number) => {
    const seg = 12, P: number[] = [], col: number[] = [], idx: number[] = [];
    const c0 = new THREE.Color(0x24643a), c1 = new THREE.Color(0x5cbf6e), cm = new THREE.Color(0x9ad890);
    let x = 0, y = 0, a = 0;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      if (i) { a = bend * t * t; x += (Math.sin(a) * L) / seg; y += (Math.cos(a) * L) / seg; }
      const w = W * Math.pow(Math.sin(Math.PI * Math.min(0.98, t * 0.95 + 0.03)), 0.7), nx = Math.cos(a), ny = -Math.sin(a), f = w * curl;
      P.push(x - nx * f, y - ny * f, -w, x, y, 0, x - nx * f, y - ny * f, w);
      const cc = c0.clone().lerp(c1, t);
      col.push(cc.r, cc.g, cc.b, cm.r, cm.g, cm.b, cc.r, cc.g, cc.b);
    }
    for (let i = 0; i < seg; i++) { const o = i * 3; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const lm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, envMapIntensity: 0.07 });
  for (let lf = 0; lf < 16; lf++) {
    const inner = lf < 5, an = lf * 2.399;
    const L = inner ? 0.42 + (lf % 3) * 0.06 : 0.55 + (lf % 4) * 0.09, bend = inner ? 0.5 : 1.1 + (lf % 3) * 0.25;
    const m = new THREE.Mesh(leafGeo(L, inner ? 0.045 : 0.055, bend, 0.6), lm);
    m.castShadow = true;
    m.position.set(PLX + Math.cos(an) * 0.03, 0.32, PLZ + Math.sin(an) * 0.03);
    m.rotation.set(0, -an, 0);
    m.rotateZ(-(inner ? 0.12 : 0.3 + (lf % 3) * 0.08));
    deco.add(m);
  }

  // ---- floating dust ----
  const dN = 150, dA = new Float32Array(dN * 3), dPh: number[] = [];
  for (let i = 0; i < dN; i++) { dA.set([-3.8 + Math.random() * 7.6, 0.2 + Math.random() * 3.2, -2.8 + Math.random() * 5.6], i * 3); dPh.push(Math.random() * 6.28); }
  const dG = new THREE.BufferGeometry();
  dG.setAttribute('position', new THREE.BufferAttribute(dA, 3));
  // soft points: size clamped and faded right at the camera, so a mote drifting through your eyes
  // no longer blows up into a full-screen additive flash
  const dust = softPoints(dG, { map: glowT, color: 0xfff0d0, size: 0.045, opacity: 0.5 });
  deco.add(dust);

  // ---- light shafts: desk lamp cone and window beam ----
  const lampShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 1.05, 1.55, 24, 1, true), shaftMat(0xffc878, 0.22));
  lampShaft.position.set(-3.5, 0.78, -0.8);
  deco.add(lampShaft);
  deco.add(windowBeam());
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  lampGlow.scale.set(1.6, 1.6, 1);
  lampGlow.position.set(-3.5, 1.62, -0.8);
  deco.add(lampGlow);

  return {
    group: deco,
    /** Collider for the plant pot. */
    plant: { x: PLX, z: PLZ },
    setLamp(on: boolean) { lampShaft.visible = lampGlow.visible = on; },
    update(dt: number, t: number) {
      for (const b of bulbs) {
        const k = 0.55 + 0.45 * Math.sin(t * 2.2 + b.ph);
        (b.m.material as THREE.MeshBasicMaterial).color.copy(b.c).multiplyScalar(0.6 + k * 0.9);
      }
      neonM.opacity = Math.random() < 0.03 ? 0.7 + Math.random() * 0.3 : 1;
      (lampShaft.material as THREE.ShaderMaterial).uniforms.uOp.value = 0.11 + 0.012 * Math.sin(t * 7);
      const p = dG.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < dN; i++) {
        p.setY(i, p.getY(i) + Math.sin(t * 0.4 + dPh[i]) * dt * 0.03);
        p.setX(i, p.getX(i) + Math.cos(t * 0.3 + dPh[i]) * dt * 0.02);
      }
      p.needsUpdate = true;
      drawClock();
    },
  };
}
