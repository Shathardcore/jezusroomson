/** Shell game: watch the ball, cups shuffle, pick the right cup (aim + E, or 1/2/3 / ← ↑ →). */
import * as THREE from 'three';
import { Cycle } from '@/game/cycle';
import { mat, sphere } from '@/engine/build';
import { t } from '@/i18n';
import type { Minigame, WorldContext } from '@/game/types';

export function shellProps(parent: THREE.Object3D, at: THREE.Vector3) {
  const cupM = mat(0xb8402a, { roughness: 0.4 });
  const cups = [-0.35, 0, 0.35].map((x, i) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.2, 20), cupM);
    m.position.set(at.x + x, at.y + 0.1, at.z);
    m.castShadow = true;
    m.userData.cup = i;
    parent.add(m);
    return m;
  });
  const ball = sphere(0.045, mat(0xffe08a, { emissive: 0xffb040, emissiveIntensity: 0.6 }, false), { parent, x: at.x, y: at.y + 0.045, z: at.z }, 12);
  return { cups, ball, at, slots: [-0.35, 0, 0.35] };
}

export function shells(ctx: WorldContext, S: ReturnType<typeof shellProps>, need: number, onWin: (losses: number) => void): Minigame {
  let ballCup = 1, st: 'show' | 'shuffle' | 'pick' | 'reveal' = 'show', timer = 0, wins = 0, losses = 0, swaps = 0;
  // cup i sits at slot order[i]
  let order = [0, 1, 2];
  let anim: { a: number; b: number; t: number } | null = null;
  const place = (i: number, x: number, lift = 0, z = 0) => S.cups[i].position.set(S.at.x + x, S.at.y + 0.1 + lift, S.at.z + z);
  const layout = () => S.cups.forEach((_, i) => place(i, S.slots[order[i]]));
  const begin = () => {
    order = [0, 1, 2];
    ballCup = (Math.random() * 3) | 0;
    layout();
    S.ball.visible = true;
    S.ball.position.set(S.at.x + S.slots[order[ballCup]], S.at.y + 0.045, S.at.z);
    place(ballCup, S.slots[order[ballCup]], 0.25);
    st = 'show';
    timer = 1.4;
    swaps = 6 + wins * 3 + Cycle.level() * 4;
    ctx.hud.status(t('sh.watch'));
  };
  const pick = (cup: number) => {
    if (st !== 'pick') return;
    st = 'reveal';
    timer = 1.6;
    place(cup, S.slots[order[cup]], 0.25);
    S.ball.visible = true;
    S.ball.position.set(S.at.x + S.slots[order[ballCup]], S.at.y + 0.045, S.at.z);
    if (cup !== ballCup) place(ballCup, S.slots[order[ballCup]], 0.25);
    if (cup === ballCup) { wins++; ctx.sfx('fix'); } else { losses++; ctx.sfx('bad'); }
    ctx.hud.status(t('sh.score', { w: wins, l: losses, need }));
    if (wins >= need) setTimeout(() => onWin(losses), 1200);
  };
  const cupAtSlot = (slot: number) => order.indexOf(slot);
  return {
    id: 'shells',
    fov: 55,
    start: begin,
    action(a) {
      if (a === 'left') { pick(cupAtSlot(0)); return true; }
      if (a === 'up') { pick(cupAtSlot(1)); return true; }
      if (a === 'right') { pick(cupAtSlot(2)); return true; }
      if (a === 'use' && st !== 'pick' && st !== 'reveal' && timer <= 0) { begin(); return true; }
      return false;
    },
    aimHit(obj) {
      const i = obj.userData.cup as number | undefined;
      if (i !== undefined) pick(i);
      else if (st === 'reveal' && timer <= 0) begin();
    },
    update(dt) {
      timer -= dt;
      if (st === 'show' && timer <= 0) {
        layout();
        S.ball.visible = false;
        st = 'shuffle';
      } else if (st === 'shuffle') {
        if (!anim) {
          if (swaps-- <= 0) { st = 'pick'; ctx.hud.status(t('sh.pick')); return; }
          const a = (Math.random() * 3) | 0;
          const b = (a + 1 + ((Math.random() * 2) | 0)) % 3;
          anim = { a, b, t: 0 };
        }
        const speed = (2.2 + wins * 0.8) * (1 + Cycle.level() * 0.3);
        anim.t = Math.min(1, anim.t + dt * speed);
        const k = anim.t * anim.t * (3 - 2 * anim.t);
        const ia = cupAtSlot(anim.a), ib = cupAtSlot(anim.b);
        const xa = S.slots[anim.a], xb = S.slots[anim.b];
        place(ia, xa + (xb - xa) * k, 0, Math.sin(k * Math.PI) * 0.12);
        place(ib, xb + (xa - xb) * k, 0, -Math.sin(k * Math.PI) * 0.12);
        if (anim.t >= 1) {
          order[ia] = anim.b;
          order[ib] = anim.a;
          anim = null;
          ctx.sfx('click');
        }
      } else if (st === 'reveal' && timer <= 0) {
        ctx.hud.status(t('sh.again'));
      }
    },
    stop() {
      order = [0, 1, 2];
      layout();
      S.ball.visible = false;
    },
  };
}
