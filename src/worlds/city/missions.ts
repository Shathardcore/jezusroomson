/**
 * City story missions (per player):
 * 1) pick up 5 cat-people against the clock and bring them to the home portal;
 * 2) after a short drive dog-people ambush the city at night — knock 8 of them out with the car;
 * reward: smith outfit + lighter (lights the home portal).
 */
import * as THREE from 'three';
import { Cycle } from '@/game/cycle';
import { t } from '@/i18n';
import { Avatar, type Outfit } from '@/game/Avatar';
import type { WorldContext } from '@/game/types';
import { CELL, cityHit } from './gen';

type Stage = 'idle' | 'cats' | 'deliver' | 'calm' | 'dogs' | 'cleared';
interface Npc { a: Avatar; beam: THREE.Mesh; dead: number; hd: number }

const CAT_COLORS = [0xc9854a, 0x8a8d96, 0xe8e0d0, 0x3a3a44, 0xd88a3a];
const DOG_COLORS = [0x4a3a34, 0x55505a, 0x6a2a2a, 0x2a2a30];
const npcOutfit = (fur: number, kind: 'cat' | 'dog', i: number): Outfit => ({
  id: kind + i, name: kind, shirt: kind === 'cat' ? [0x5be3a8, 0xffd24a, 0x6aa3ff][i % 3] : 0x2a2028, pants: 0x2a2540, skin: fur, hair: fur, shoes: 0x1a1626,
  hat: kind === 'cat' ? 'catEars' : 'dogEars', hatColor: fur,
});

export class CityMissions {
  stage: Stage;
  private npcs: Npc[] = [];
  private timeLeft = 0;
  private got = 0;
  private calmDist = 0;
  private last = new THREE.Vector2();
  private puffs: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = [];

  constructor(private ctx: WorldContext, private root: THREE.Object3D, private setMood: (dark: boolean) => void) {
    this.stage = ctx.flag('city.cleared') ? 'cleared' : ctx.flag('city.catsDone') ? 'calm' : 'idle';
  }

  /** Called when the player first gets into the car. */
  begin(): void {
    if (this.stage === 'idle') this.startCats();
  }

  private spawn(kind: 'cat' | 'dog', n: number, cx: number, cz: number, dmin: number, dmax: number): void {
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0, tries = 0;
      do {
        const a = Math.random() * Math.PI * 2, d = dmin + Math.random() * (dmax - dmin);
        x = cx + Math.cos(a) * d;
        z = cz + Math.sin(a) * d;
        // stand on the sidewalk next to a road
        if (Math.random() < 0.5) x = Math.round(x / CELL) * CELL + (Math.random() < 0.5 ? -6 : 6);
        else z = Math.round(z / CELL) * CELL + (Math.random() < 0.5 ? -6 : 6);
      } while (cityHit(x, z, 1) && ++tries < 20);
      const a = new Avatar(npcOutfit((kind === 'cat' ? CAT_COLORS : DOG_COLORS)[i % 5 % (kind === 'cat' ? 5 : 4)], kind, i));
      a.root.position.set(x, 0, z);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.6, 0.6, 60, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: kind === 'cat' ? 0x5be3a8 : 0xff4040, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
      );
      beam.position.y = 30;
      a.root.add(beam);
      this.root.add(a.root);
      this.npcs.push({ a, beam, dead: -1, hd: Math.random() * 6 });
    }
  }
  private clear(): void {
    for (const n of this.npcs) { this.root.remove(n.a.root); n.a.dispose(); }
    this.npcs = [];
  }

  private startCats(): void {
    this.clear();
    this.stage = 'cats';
    this.got = 0;
    this.timeLeft = Math.round(100 * (1 - 0.13 * Cycle.level()));
    const p = this.ctx.player.pos;
    this.spawn('cat', 5, p.x, p.z, 45, 120);
    this.ctx.hud.toast(t('ci.cats'), true, 4000);
    this.ctx.sfx('fix');
  }
  private startDogs(px: number, pz: number): void {
    this.clear();
    this.stage = 'dogs';
    this.got = 0;
    this.spawn('dog', 8, px, pz, 40, 100);
    this.setMood(true);
    this.ctx.hud.toast(t('ci.dogs'), true, 4000);
    this.ctx.sfx('over');
  }

  private poof(at: THREE.Vector3, color: number): void {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.18 + Math.random() * 0.2, 8, 6), m);
      s.position.copy(at).add(new THREE.Vector3(0, 1, 0));
      this.root.add(s);
      this.puffs.push({ m: s, v: new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5 + 2, (Math.random() - 0.5) * 6), t: 1 });
    }
  }

  /** Returns compass target or null. */
  update(dt: number, time: number, car: { x: number; z: number; speed: number }, inCar: boolean): { x: number; z: number; label: string } | null {
    const p = inCar ? new THREE.Vector3(car.x, 0, car.z) : this.ctx.player.pos.clone();
    const hud = this.ctx.hud;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const f = this.puffs[i];
      f.t -= dt;
      f.v.y -= 9 * dt;
      f.m.position.addScaledVector(f.v, dt);
      f.m.scale.setScalar(Math.max(0.01, f.t));
      if (f.t <= 0) { this.root.remove(f.m); f.m.geometry.dispose(); this.puffs.splice(i, 1); }
    }
    let target: THREE.Vector3 | null = null;
    let best = Infinity;
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      const a = n.a;
      if (n.dead >= 0) {
        n.dead += dt;
        a.root.scale.setScalar(Math.max(0.01, 1 - n.dead * 3));
        if (n.dead > 0.4) { this.root.remove(a.root); a.dispose(); this.npcs.splice(i, 1); }
        continue;
      }
      const dx = a.root.position.x - p.x, dz = a.root.position.z - p.z, d = Math.hypot(dx, dz);
      if (d < best) { best = d; target = a.root.position; }
      if (this.stage === 'cats') {
        // wave at the player; hop in when close
        a.state.speed = 0;
        if (d < 25 && !a.state.emote) a.emote('wave');
        a.root.rotation.y = Math.atan2(dx, dz);
        if (d < (inCar ? 4.5 : 2) && Math.abs(car.speed) < 8) {
          n.dead = 0;
          this.got++;
          this.ctx.sfx('meow');
          hud.toast(t('ci.catGot', { n: this.got }));
        }
      } else if (this.stage === 'dogs') {
        // chase the player
        const sp = d < 30 ? 6.5 : 3;
        n.hd = Math.atan2(-dx, -dz);
        const nx = a.root.position.x + Math.sin(n.hd) * sp * dt, nz = a.root.position.z + Math.cos(n.hd) * sp * dt;
        if (!cityHit(nx, nz, 0.4)) a.root.position.set(nx, 0, nz);
        a.root.rotation.y = n.hd + Math.PI;
        a.state.speed = sp / 2.6;
        if (inCar && Math.abs(car.speed) > 6 && d < 2.8) {
          n.dead = 0;
          this.got++;
          this.poof(a.root.position, 0x6a5a50);
          this.ctx.sfx('thud');
          hud.toast(t('ci.dogGot', { n: this.got }));
        } else if (!inCar && d < 1.2) {
          // bump the player away
          const pl = this.ctx.player;
          pl.vy = 4;
          pl.onGround = false;
          this.ctx.sfx('bad');
          a.root.position.x += (dx / d) * 2;
          a.root.position.z += (dz / d) * 2;
        }
      }
      a.update(dt);
      n.beam.visible = d > 12;
    }

    switch (this.stage) {
      case 'cats':
        this.timeLeft -= dt;
        hud.status(t('ci.catStatus', { n: this.got, s: Math.ceil(this.timeLeft) }));
        if (this.got >= 5) {
          this.stage = 'deliver';
          this.clear();
          hud.toast(t('ci.deliver'), true);
        } else if (this.timeLeft <= 0) {
          hud.toast(t('ci.fail'));
          this.ctx.sfx('bad');
          this.startCats();
        }
        break;
      case 'deliver':
        hud.status(t('ci.deliver'));
        if (Math.hypot(p.x, p.z + 4.5) < 9) {
          this.ctx.flag('city.catsDone', true);
          this.stage = 'calm';
          this.calmDist = 0;
          this.last.set(p.x, p.z);
          hud.toast(t('ci.home'), true);
          this.ctx.sfx('pickup');
          hud.status('');
        }
        return { x: 0, z: -4.5, label: t('ci.portal') };
      case 'calm':
        this.calmDist += Math.hypot(p.x - this.last.x, p.z - this.last.y);
        this.last.set(p.x, p.z);
        if (this.calmDist > 60) this.startDogs(p.x, p.z);
        break;
      case 'dogs':
        hud.status(t('ci.dogStatus', { n: this.got }));
        if (this.got >= 8) {
          this.clear();
          this.stage = 'cleared';
          this.setMood(false);
          this.ctx.flag('city.cleared', true);
          void this.ctx.wallet.earn('city.cleared');
          hud.status('');
          hud.toast(t('ci.cleared'), true, 5000);
          this.ctx.items.give('lighter');
          this.ctx.sfx('flip');
        }
        break;
      case 'cleared':
        return { x: 0, z: -4.5, label: t('ci.portal') };
    }
    void time;
    return target ? { x: target.x, z: target.z, label: this.stage === 'dogs' ? t('ci.dogLabel') : t('ci.catLabel') } : null;
  }

  dispose(): void {
    this.clear();
    for (const f of this.puffs) this.root.remove(f.m);
    this.ctx.hud.status('');
  }
}
