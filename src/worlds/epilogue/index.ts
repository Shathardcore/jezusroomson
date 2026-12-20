/**
 * Epilogue: the same room, long abandoned — cobwebs, a "NO DANCING" poster and the city
 * right behind the window. Dancing (emote wheel) breaks the floor → everyone here falls to the island.
 */
import * as THREE from 'three';
import { Cycle } from '@/game/cycle';
import { animateCat, makeCat } from '@/game/props/cat';
import { box, canvasTex, mat, rng } from '@/engine/build';
import { t } from '@/i18n';
import type { World, WorldFactory } from '@/game/types';
import { buildRoom } from '../room/layout';

const factory: WorldFactory = (ctx) => {
  const R = buildRoom();
  const root = R.root;
  R.portal.visible = false;
  R.portalLight.intensity = 0;
  R.lampLight.intensity = 1.2;
  R.fill.intensity *= 0.4;
  R.ceilLamp.visible = false;
  R.rgbLight.intensity = 0;
  R.strips.forEach((s) => ((s.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.05));
  const sc = R.screen.canvas.getContext('2d')!;
  sc.fillStyle = '#050507';
  sc.fillRect(0, 0, R.screen.canvas.width, R.screen.canvas.height);
  R.screen.tex.needsUpdate = true;
  R.screenGlow.intensity = 0;

  // ---- cobwebs ----
  const webT = canvasTex(256, 256, (c) => {
    c.strokeStyle = 'rgba(235,235,245,.8)';
    c.lineWidth = 1.6;
    const R0 = 250;
    for (let i = -5; i <= 5; i++) { const a = (i * 14 * Math.PI) / 180; c.beginPath(); c.moveTo(128, 0); c.lineTo(128 + Math.sin(a) * R0, Math.cos(a) * R0); c.stroke(); }
    for (let k = 1; k <= 6; k++) {
      const rr = k * 38;
      for (let i = -5; i < 5; i++) {
        const a1 = (i * 14 * Math.PI) / 180, a2 = ((i + 1) * 14 * Math.PI) / 180, am = (a1 + a2) / 2;
        c.beginPath(); c.moveTo(128 + Math.sin(a1) * rr, Math.cos(a1) * rr);
        c.quadraticCurveTo(128 + Math.sin(am) * rr * 0.86, Math.cos(am) * rr * 0.86, 128 + Math.sin(a2) * rr, Math.cos(a2) * rr); c.stroke();
      }
    }
  });
  const webM = new THREE.MeshBasicMaterial({ map: webT, color: 0xa0a0a8, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const webs: [number, number, number, number, number][] = [
    [-3.33, 2.65, -2.33, Math.PI / 4, 1.9], [3.33, 2.65, -2.33, -Math.PI / 4, 1.9], [-3.33, 2.65, 2.33, (3 * Math.PI) / 4, 1.9], [3.33, 2.65, 2.33, (-3 * Math.PI) / 4, 1.9],
    [-2.2, 2.75, 2.96, Math.PI, 1.7], [3.96, 2.75, 0.2, -Math.PI / 2, 1.7], [-3.96, 2.75, -1, Math.PI / 2, 1.7], [2.9, 2.75, -2.96, 0, 1.5], [-0.2, 2.75, -2.96, 0, 1.2],
  ];
  for (const [x, y, z, ry, s] of webs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), webM);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    root.add(m);
  }
  // dust on everything: grey fog + dim light
  root.add(new THREE.AmbientLight(0x8a8aa0, 0.15));

  // ---- poster ----
  const posterT = canvasTex(256, 320, (q) => {
    q.fillStyle = '#efe6cf'; q.fillRect(0, 0, 256, 320);
    q.strokeStyle = '#1b1729'; q.lineWidth = 7; q.lineCap = 'round'; q.lineJoin = 'round';
    const dancer = (cx: number, by: number, pose: number) => {
      q.beginPath(); q.arc(cx, by - 70, 11, 0, 7); q.stroke();
      q.beginPath(); q.moveTo(cx, by - 57); q.lineTo(cx, by - 26);
      const arms = [[-26, -74, 26, -70], [-24, -40, 24, -76], [-26, -74, 26, -44]][pose];
      const legs = [[-18, 0, 22, -8], [-24, -10, 14, 0], [-12, 0, 26, -14]][pose];
      q.moveTo(cx + arms[0], by + arms[1]); q.lineTo(cx, by - 52); q.lineTo(cx + arms[2], by + arms[3]);
      q.moveTo(cx, by - 26); q.lineTo(cx + legs[0], by + legs[1]); q.moveTo(cx, by - 26); q.lineTo(cx + legs[2], by + legs[3]);
      q.stroke();
    };
    dancer(80, 200, 0); dancer(128, 196, 1); dancer(176, 200, 2);
    q.strokeStyle = '#d62a2a'; q.lineWidth = 18;
    q.beginPath(); q.arc(128, 140, 100, 0, 7); q.stroke();
    q.beginPath(); q.moveTo(57, 69); q.lineTo(199, 211); q.stroke();
    q.fillStyle = '#b01e1e'; q.font = 'bold 28px sans-serif'; q.textAlign = 'center'; q.fillText(t('ep.poster'), 128, 295);
  });
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.25), mat(0xffffff, { map: posterT, roughness: 0.9 }, false));
  poster.position.set(2.3, 1.55, 2.93);
  poster.rotation.y = Math.PI;
  root.add(poster);
  box(1.1, 1.35, 0.03, mat(0x2a2433), { parent: root, x: 2.3, y: 1.55, z: 2.965 });

  // ---- the city, right behind the window ----
  const r = rng(31);
  const winT = canvasTex(64, 128, (c) => {
    c.fillStyle = '#1b1a28'; c.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 124; y += 10) for (let x = 4; x < 60; x += 10) { c.fillStyle = r() < 0.35 ? '#ffd27a' : '#0e0e18'; c.fillRect(x, y, 6, 6); }
  });
  winT.wrapS = winT.wrapT = THREE.RepeatWrapping;
  for (let i = 0; i < 9; i++) {
    const w = 0.8 + r() * 0.9, h = 2 + r() * 5;
    const tx = winT.clone();
    tx.repeat.set(w, h / 2);
    tx.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshStandardMaterial({ map: tx, emissiveMap: tx, emissive: 0xffffff, emissiveIntensity: 0.9, color: 0x6a6080 }));
    m.position.set(-1.2 + i * 0.75 + r() * 0.3, h / 2 - 0.5, -4.6 - r() * 1.8);
    root.add(m);
  }
  const redGlow = new THREE.PointLight(0xff5a6a, 4, 6);
  redGlow.position.set(1.4, 1.5, -4);
  root.add(redGlow);

  // ---- collapse (shared: whoever dances first drops everybody in this room) ----
  let fall = -1;
  const fallers: { o: THREE.Object3D; v: number; d: number; spin: number }[] = [];
  const planks = new THREE.Group();
  root.add(planks);
  const plankM = mat(0x7a5a48, { roughness: 0.6 });
  const cam = ctx.engine.camera;
  const collapse = () => {
    if (fall >= 0) return;
    fall = 0;
    ctx.sfx('boom');
    ctx.hud.toast(t('ep.crack'), false, 1500);
    ctx.player.frozen = true;
    for (const o of [...root.children]) if (o !== planks) fallers.push({ o, v: 0, d: 0.5 + Math.random(), spin: (Math.random() - 0.5) * 2 });
    for (let ix = 0; ix < 8; ix++)
      for (let iz = 0; iz < 6; iz++) {
        const p = box(0.98, 0.2, 0.98, plankM, { parent: planks, x: -3.5 + ix, y: -0.1, z: -2.5 + iz });
        fallers.push({ o: p, v: 0, d: Math.hypot(-3.5 + ix, -2.5 + iz) * 0.12 + Math.random() * 0.2, spin: (Math.random() - 0.5) * 3 });
      }
    // the original floor plane is the first child; hide it so planks take over
    root.children[0].visible = false;
  };
  const off = ctx.net.onEvent('epi.fall', collapse);

  // NG+: the grey cat sleeps on the dusty bed; petting it starts the story again as the next cycle
  const cat = makeCat(0x8a8d96, 0x6a6d76, 0xe8d060);
  cat.position.set(2.45, 0.58, 2.45);
  cat.rotation.y = -Math.PI / 2 - 0.4;
  root.add(cat);
  const petCat = () => {
    ctx.sfx('meow');
    Cycle.begin(ctx);
    ctx.goTo('room', { x: 0.4, z: 1.6, yaw: 0 });
  };

  let hintT = 0;
  const world: World = {
    id: 'epilogue',
    root,
    collision: R.col,
    spawn: { x: -0.5, z: 0.3, yaw: 0 },
    env: { background: 0x14101c, fog: { color: 0x2a2430, density: 0.06 }, envIntensity: 0.15 },
    interactables: [
      { id: 'ngCat', label: 'it.ngCat', at: new THREE.Vector3(2.45, 0.75, 2.45), radius: 1.9, enabled: () => fall < 0 && Cycle.depth() < 3, use: petCat },
    ],
    ceiling: 1.75,
    get customControl() { return fall >= 0; },
    onEmote(e) {
      if (e === 'dance' && fall < 0) ctx.net.event('epi.fall');
    },
    update(dt, time) {
      if (fall < 0) {
        animateCat(cat, time * 0.4, 3);
        hintT += dt;
        if (hintT > 30 && hintT - dt <= 30) ctx.hud.toast(t('ep.hint'), true, 5000);
        if (hintT > 12 && hintT - dt <= 12) ctx.hud.toast(t('ep.ngHint'), false, 5000);
        return;
      }
      fall += dt;
      for (const f of fallers) {
        if (fall < f.d) continue;
        f.v += 13 * dt;
        f.o.position.y -= f.v * dt;
        f.o.rotation.x += f.spin * dt;
      }
      const k = Math.max(0, fall - 0.6);
      cam.position.y -= k * k * 5 * dt * 3;
      cam.rotation.x = Math.max(cam.rotation.x - dt * 0.3, -1.2);
      if (fall > 2.2 && fall < 99) {
        fall = 99;
        ctx.player.frozen = false;
        ctx.goTo('island');
      }
    },
    dispose() {
      off();
    },
  };
  setTimeout(() => ctx.hud.toast(t('ep.intro'), false, 5000), 900);
  return world;
};
export default factory;
