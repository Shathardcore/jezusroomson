/**
 * Foggy daytime city (turns dark during the dog ambush). On foot, by car (any car: steal it), as a
 * passenger in a friend's car, on a web line, or in the little plane from the airfield.
 * Modules: vehicles/traffic (cars, collisions, damage), destruct (breakable props), laser (church puzzle
 * + Web-slinger), web (swinging), plane, races, shops (placeholders for the economy block), missions.
 */
import type { GameData } from '@/game/games';
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import { Avatar } from '@/game/Avatar';
import { OUTFITS } from '@/game/outfits';
import { tapeSpot } from '@/game/tapes';
import type { Interactable, World, WorldFactory } from '@/game/types';
import { t } from '@/i18n';
import { Destruct } from './destruct';
import { CityFx } from './fx';
import { Pedestrians } from './people';
import { carHit, cityGround, cityHit, cityHitY, CELL, groundH, inLake } from './gen';
import { KitLayer } from './kit';
import { PLAY, Levels, type AnyLevel } from '../workshop/levels';
import { ChurchPuzzle } from './laser';
import { buildCity } from './layout';
import { CityMissions, boothCells } from './missions';
import { CarFx, repairAt } from './carfx';
import { PlaneCtl } from './plane';
import { Races } from './races';
import { Shops } from './shops';
import { Fleet, type Car, type Center, type Proxy } from './traffic';
import { NetCars } from './netcars';
import { LeafVeil } from './foliage';
import { Minimap, type MapDot } from './minimap';
import { buildVehicle, charVehicle, crumple, VDEFS, Vehicle, type VKind, type VMesh } from './vehicles';
import { WebSwing } from './web';
import { garage, openStore, tuneLevel, TUNE_FX } from './store';
import { Gunplay, type GunTarget } from '@/game/gunplay';
import { WEAPON_IDS } from '@/game/weapons';
import type { Rim, WeaponId } from '@/game/economy';
import { RIMS } from '@/game/economy';

const DAY = { fog: 0xa6b4c6, bg: 0xa6b4c6, hemi: 0xe4ecf6, ground: 0x5e5c58 };
const DARK = { fog: 0x52123a, bg: 0x52123a, hemi: 0xc0508e, ground: 0x2a0a18 };
const UP = new THREE.Vector3(0, 1, 0);
/** Avatar scale in car seats (the big cartoon head has to fit under the roof). */
const SEATED = 0.88;

interface Thrown { a: Avatar; vx: number; vz: number; vy: number; st: 'fly' | 'lie' | 'up' | 'run'; t: number; spin: number; hd: number }
interface RemoteCar { mesh: VMesh; kind: VKind; color: number; rim: Rim; lx: number; lz: number; vx: number; vz: number; seat: THREE.Vector3; hp: number; flames: THREE.Group }

const factory: WorldFactory = (ctx) => {
  const C = buildCity();
  const { player, input, engine, hud, net } = ctx;
  const fx = new CityFx();
  C.root.add(fx.root);
  // props kit: zone pieces (dirt yards, skate plazas, lakes, street banners) + editor tracks; cars ride on them
  const kit = new KitLayer(fx, (n) => ctx.sfx(n));
  C.root.add(kit.root);
  let bbHint = 0;
  kit.onBillboard = (smashed, sp) => {
    if (smashed) { hud.toast(t('ci.bbSmash'), true, 2500); shakeK = Math.max(shakeK, 0.7); ctx.sfx('glass'); if (drive) fleet.damage(drive, 6, true); return; }
    shakeK = Math.max(shakeK, Math.min(0.6, sp / 25));
    if (drive && sp > 6) fleet.damage(drive, sp * 0.8, true);
    if (performance.now() - bbHint > 8000) { bbHint = performance.now(); hud.toast(t('ci.bbSlow'), false, 3000); }
  };
  Vehicle.ground = (x, z, y) => cityGround(x, z, y, 0, 0.7);
  let shakeK = 0;
  let wading = false;
  // is a point in my view (cars and people never pop in or out there)
  const seenM = new THREE.Matrix4(), seenF = new THREE.Frustum(), seenS = new THREE.Sphere(new THREE.Vector3(), 3.5);
  const seen = (x: number, z: number): boolean => {
    const cam = engine.camera;
    seenM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    seenF.setFromProjectionMatrix(seenM);
    seenS.center.set(x, groundH(x, z) + 1.2, z);
    return seenF.intersectsSphere(seenS);
  };
  const fleet = new Fleet(C.root, fx, {
    sfx: (n) => ctx.sfx(n),
    bumpRemote: (id, ix, iz) => net.event('city.bump', { to: id, ix: Math.round(ix * 10) / 10, iz: Math.round(iz * 10) / 10 }),
    blast: (x, z) => {
      const d = Math.hypot(player.pos.x - x, player.pos.z - z);
      if (d < 7 && !drive) knock((player.pos.x - x) / (d || 1) * (7 - d) * 1.4, 6, (player.pos.z - z) / (d || 1) * (7 - d) * 1.4);
      if (d < 25) shakeK = Math.max(shakeK, (25 - d) / 25);
    },
    shake: (k) => { shakeK = Math.max(shakeK, k); },
    seen,
    netHit: (c, ix, iz, a, f) => netCars.hit(c, ix, iz, a, f),
    netDamage: (c, a, f) => netCars.damage(c, a, f),
    honk: (x, z) => {
      if (horning) return;
      const far = Math.min(1, Math.hypot(x - player.pos.x, z - player.pos.z) / 60);
      if (far >= 1) return;
      Audio.horn(true, far);
      setTimeout(() => { if (!horning) Audio.horn(false); }, 260 + Math.random() * 300);
    },
  });
  // people on the sidewalks (local decoration, every client has its own)
  const people = new Pedestrians(seen, () => {});
  C.root.add(people.root);
  const pedCars: { x: number; z: number; vx: number; vz: number; speed: number }[] = [];
  const netCars = new NetCars(ctx, fleet, { thrown: (c) => throwDriver(c) });
  const destruct = new Destruct(ctx, C.root, fx, C);
  // the old red car waits at the arrival plaza
  const red = fleet.add('sedan', 0xb03030, 3, 1.1, -Math.PI / 2, 'parked');
  red.keep = true;
  (globalThis as { jrCity?: unknown }).jrCity = { fleet, C, carHit, cityGround, get people() { return people; } }; // debug handle (tester screenshots)
  // one shared headlight pair follows whatever I drive (light count stays constant: no shader recompiles)
  const headL = new THREE.SpotLight(0xfff2d0, 0, 45, 0.5, 0.5, 1.6);
  headL.position.set(0, 0.8, -2.1);
  headL.target.position.set(0, 0, -14);

  let drive: Car | null = null; // the car I'm driving
  let lookYaw = 0, lookPitch = 0, lookIdle = 9; // free camera while driving
  let fpBefore: boolean | null = null;
  /**
   * Passenger in someone's car (`id` = driver) or in a parked car (`id` = '@' + its network id).
   * `last`/`lost`: where the seat was, and for how long it has been missing (the driver got out).
   */
  let ride: { id: string; seat: number; kind: VKind | 'plane'; last: THREE.Vector3; yaw: number; lost: number } | null = null;
  let nitro = 3;
  const camPos = new THREE.Vector3(0, 6, 10);
  let camYaw = 0; // passenger orbit
  const remoteCars = new Map<string, RemoteCar>();
  const remoteRopes = new Map<string, THREE.Mesh>();
  const thrown: Thrown[] = [];
  const knockV = new THREE.Vector3();

  const tapeAt = new THREE.Vector3();
  const tape = tapeSpot(ctx, 'city', C.root, new THREE.Vector3(-60, 1.1 + groundH(-60, -120), -120), { scale: 3, beam: true, from: () => (drive ? tapeAt.set(drive.v.x, 1, drive.v.z) : tapeAt.set(player.pos.x, player.pos.y + 0.9, player.pos.z)) });
  // a glitching sidewalk tile: step on it and you fall into the backrooms (classic secret)
  const glitch = (() => {
    let gx = 9, gz = 8;
    for (let k = 0; k < 400; k++) { const x = -14 + ((k * 7.31) % 28), z = -2 + ((k * 3.77) % 16); if (Math.hypot(x, z - 0.5) >= 6 && !cityHit(x, z, 0.8)) { gx = x; gz = z; break; } }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ color: 0xc9b45a, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(gx, 0.03, gz);
    C.root.add(m);
    return m;
  })();

  let night = false;
  const setMood = (dark: boolean) => {
    night = dark;
    const m = dark ? DARK : DAY;
    const sc = engine.scene;
    (sc.fog as THREE.FogExp2 | null)?.color.setHex(m.fog);
    if (sc.fog) (sc.fog as THREE.FogExp2).density = dark ? 0.024 : 0.012;
    sc.background = new THREE.Color(m.bg);
    C.hemi.color.setHex(m.hemi);
    C.hemi.groundColor.setHex(m.ground);
    C.setNight(dark);
    headL.intensity = dark ? 60 : 0;
    engine.grade.set(dark ? 'cityNight' : 'city', false);
  };
  const missions = new CityMissions(ctx, C.root, setMood, {
    car: () => drive?.v ?? null,
    hurtCar: (a) => { if (drive) fleet.damage(drive, a, null); },
    eject: () => leaveWheel(),
    knock: (vx, vy, vz) => knock(vx, vy, vz),
    shake: (k) => { shakeK = Math.max(shakeK, k); },
    busy: (): boolean => races.running,
    seatOf: (id, seat, out) => seatOf(id, seat, out),
    ridingWith: () => (ride && !ride.id.startsWith('@') ? ride.id : null),
  });
  const carFx = new CarFx(ctx, C.root, fx);

  // ---- web, church, plane, races, shops ----
  const giveWeb = () => {
    ctx.flag('city.web', true);
    ctx.sfx('pickup');
    hud.toast(t('wb.gloves'), true, 6000);
  };
  const web = new WebSwing(ctx, C.root, () => ctx.flag('city.web') && !drive && !ride && !plane.active);
  const church = new ChurchPuzzle(ctx, C.root, giveWeb);
  const plane = new PlaneCtl(ctx, C.root, fx);
  plane.bindWeb(web);
  const races = new Races(ctx, C.root, { web, plane, car: () => drive?.v ?? null, fleet, busy: (): boolean => missions.active, layout: (pc) => (pc ? kit.addLayout('lvl', pc) : kit.removeLayout('lvl')) });
  const offs: (() => void)[] = [];
  // invited racers arrive ready to go: a car beside the line, the plane on the pad, or at the bone
  const readyAt = (tr: (typeof races.tracks)[number], i: number) => {
    races.abort();
    if (plane.active && tr.kind !== 'plane') plane.exit();
    if (tr.kind === 'car') {
      if (drive) leaveWheel();
      const s = Math.sin(tr.startH), c = Math.cos(tr.startH);
      const side = ((i % 3) - 1) * 3.2, back = 6 + Math.floor(i / 3) * 6.5;
      const car = fleet.add('sedan', [0x2a6ab0, 0xb03a3a, 0x3aa060, 0xc0a030, 0x8a3ab0, 0x30a0a0][i % 6], tr.start.x + c * side + s * back, tr.start.z - s * side + c * back, tr.startH, 'parked');
      car.keep = true;
      takeWheel(car);
    } else if (tr.kind === 'plane') {
      const F = plane.field;
      player.pos.set(F.pad.x, F.b.h, F.pad.z);
      plane.board();
    } else {
      if (drive) leaveWheel();
      const a = i * 1.05;
      player.pos.set(tr.start.x + (i ? Math.cos(a) * 0.9 : 0), tr.start.y, tr.start.z + (i ? Math.sin(a) * 0.9 : 0));
      player.vy = 0;
    }
  };
  offs.push(ctx.events.arrive('race', (i, data) => {
    const tr = races.tracks.find((q) => q.id === (data as GameData).o.tr);
    if (tr) readyAt(tr, i);
  }));
  // a friend's workshop level: build it here first, then line up like on a city track
  offs.push(ctx.events.arrive('race.lvl', (i, data) => {
    const lv = (data as { lvl?: AnyLevel } | undefined)?.lvl;
    if (lv) readyAt(races.prepCustom(lv), i);
  }));
  const shops = new Shops(ctx, C.root, (id) => openStore(ctx, id, {
    deliver: (k) => deliver(k),
    equip: (w) => guns.select(w),
    repaint: (k) => { if (myCar && myCar.v.kind === k && myCar !== drive) deliver(k); },
  }));
  // ---- my own cars: delivered to the dealer lot, tuned
  let myCar: Car | null = null;
  const dealer = shops.spots.find((s) => s.id === 'cars')!;
  const deliver = (k: VKind) => {
    if (!ctx.wallet.owns('car.' + k)) return;
    if (myCar && myCar !== drive) { netCars.drop(myCar); myCar = null; }
    if (myCar === drive && drive) { hud.toast(t('st.inCar')); return; }
    const look = garage().cars[k] ?? { c: 0x2a9a9a, rim: 'steel' as Rim };
    const tx = dealer.n.z, tz = -dealer.n.x; // along the shop front
    const h = Math.atan2(-tx, -tz);
    for (const off of [4.5, -4.5, 9, -9, 0, 13]) {
      const x = dealer.door.x + dealer.n.x * 4.6 + tx * off, z = dealer.door.z + dealer.n.z * 4.6 + tz * off;
      if (cityHit(x, z, 1.4) || fleet.nearest(x, z, 3.2)) continue;
      const c = fleet.add(k, look.c, x, z, h, 'parked', look.rim);
      c.keep = true;
      c.v.own = true;
      myCar = c;
      netCars.park(c);
      ctx.sfx('door');
      hud.toast(t('st.delivered', { car: t(('st.car.' + k) as never) }), true);
      return;
    }
    hud.toast(t('st.lotFull'));
  };
  const applyTune = (c: Car) => {
    const own = (i: string) => ctx.wallet.owns(i);
    if (!c.v.own) { c.v.power = 1; c.v.gripK = 1; nitroMax = 3; return; }
    const k = c.v.kind;
    c.v.power = TUNE_FX.eng(tuneLevel(own, k, 'eng'));
    c.v.gripK = TUNE_FX.hand(tuneLevel(own, k, 'hand'));
    nitroMax = TUNE_FX.nitro(tuneLevel(own, k, 'nitro'));
  };
  let nitroMax = 3;
  let driveDist = 0;

  // ---- tactile streets: props and stopped cars are solid; low ones can be jumped / climbed onto
  const PROP: Record<string, [number, number]> = { t: [0.24, Infinity], l: [0.15, Infinity], u: [0.5, 0.85], n: [0.45, 0.5], h: [0.2, 0.75], b: [0.3, 1.0], f: [0.5, 0.55] };
  const ROOF: Record<VKind, number> = { sedan: 1.45, hatch: 1.5, taxi: 1.55, sport: 1.05, van: 2.1, pickup: 1.85, bus: 3.0 };
  C.col.dyn = (x, z, r, fn) => {
    for (const b of C.breakables) {
      if (Math.abs(b.x - x) > 3 || Math.abs(b.z - z) > 3 || C.broken.has(b.key)) continue;
      const [pr, top] = PROP[b.type];
      const rr = pr * (b.type === 'f' ? b.s : 1) + r;
      if ((b.x - x) ** 2 + (b.z - z) ** 2 < rr * rr) fn(b.y + (b.type === 'f' ? top * Math.min(1.4, b.s) : top));
    }
    for (const c of fleet.cars) {
      const v = c.v;
      const dx = x - v.x, dz = z - v.z;
      if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || c === drive || Math.abs(v.speed) > 1.5) continue;
      const sn = Math.sin(v.heading), cs = Math.cos(v.heading);
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      if (Math.abs(lx) < v.def.wid / 2 + r && Math.abs(lz) < v.def.len / 2 + r) fn(v.y + (v.wrecked ? 1.1 : ROOF[v.kind]));
    }
  };
  const punchDir = new THREE.Vector3();
  const onPunch = (at: THREE.Vector3, dir: THREE.Vector3) => {
    const o = punchDir.copy(at).addScaledVector(dir, -0.6);
    const hit = propsRay(o, dir, 1.4);
    if (hit) {
      hit.hit(18);
      fx.debris(at.x, at.y, at.z, 5, 0x8a8478, 3);
      fx.spark(at.x, at.y, at.z, 6, 3);
      // a car rocks away from the fist
      for (const c of fleet.cars) if (c !== drive && Math.hypot(c.v.x - at.x, c.v.z - at.z) < c.v.def.len / 2 + 1) { c.v.vx += dir.x * 2.2 / c.v.mass; c.v.vz += dir.z * 2.2 / c.v.mass; c.v.stun = Math.max(c.v.stun, 0.4); }
      return true;
    }
    // a wall: dust and a dull knock
    if (cityHitY(at.x + dir.x * 0.4, at.z + dir.z * 0.4, 0.05, at.y - 0.5, 0, 1)) { fx.puff(at.x, at.y, at.z, 0.1, 0.35); fx.debris(at.x, at.y, at.z, 3, 0x9a9488, 2); return true; }
    return false;
  };

  /** Nearest breakable thing along a ray: props, dogs, cars (guns and fists). */
  const propsRay = (o: THREE.Vector3, dir: THREE.Vector3, max: number): { d: number; hit: (dmg: number) => void } | null => {
    let best: { d: number; hit: (dmg: number) => void } | null = destruct.ray(o, dir, max);
    const dog = missions.ray(o, dir, best ? best.d : max);
    if (dog) best = dog;
    for (const c of fleet.cars) {
      if (c === drive) continue;
      const dx = c.v.x - o.x, dz = c.v.z - o.z;
      if (dx * dx + dz * dz > (max + 6) ** 2) continue;
      // ray vs the car's box in its local frame
      const s = Math.sin(c.v.heading), co = Math.cos(c.v.heading);
      const lx = -dx * co + dz * s, lz = -dx * s - dz * co, ldx = dir.x * co - dir.z * s, ldz = dir.x * s + dir.z * co;
      const hw = c.v.def.wid / 2, hl = c.v.def.len / 2;
      let t0 = 0, t1 = best ? best.d : max;
      for (const [p0, dd, lim] of [[lx, ldx, hw], [lz, ldz, hl]] as const) {
        if (Math.abs(dd) < 1e-6) { if (Math.abs(p0) > lim) { t1 = -1; break; } continue; }
        let a = (-lim - p0) / dd, b = (lim - p0) / dd;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      }
      const hy = o.y + dir.y * t0;
      if (t1 > t0 && t0 > 0 && hy < 1.9 && hy > 0) best = { d: t0, hit: (dmg) => { fleet.damage(c, dmg * 0.35, null); if (c.driver && c.role === 'ai' && Math.random() < 0.5) { c.cruise *= 1.6; } } };
    }
    return best;
  };

  // ---- guns (open world: only players who have a gun out can hurt each other)
  const gunTargets: GunTarget[] = [];
  const guns = new Gunplay(ctx, {
    fxRoot: C.root,
    env: C.col,
    wallDist: (o, dir, max) => {
      for (let s = 0.3; s < max; s += 0.3) {
        const x = o.x + dir.x * s, y = o.y + dir.y * s, z = o.z + dir.z * s;
        if (y <= 0.02 || C.col.blocked(x, z, y)) return s;
      }
      return max;
    },
    targets: () => {
      gunTargets.length = 0;
      if (!guns.drawn) return gunTargets;
      for (const r of net.others('city')) if (r.gear && !r.mount) gunTargets.push({ id: r.id, pos: r.root.position });
      return gunTargets;
    },
    props: (o, dir, max) => propsRay(o, dir, max),
    blast: (p) => {
      for (const c of fleet.cars) { const d = Math.hypot(c.v.x - p.x, c.v.z - p.z); if (d < 5) { fleet.damage(c, (5 - d) * 14, null); c.v.vx += (c.v.x - p.x) * 2; c.v.vz += (c.v.z - p.z) * 2; c.v.stun = 0.8; } }
      for (let i = 0; i < 6; i++) { const r = destruct.ray(p.clone().add(new THREE.Vector3(Math.cos(i) * 4, 0, Math.sin(i) * 4)), new THREE.Vector3(-Math.cos(i), 0, -Math.sin(i)), 4); r?.hit(99); }
      shakeK = Math.max(shakeK, 0.6);
    },
    // shooting from the car window is fine; not as a passenger, on a web line or in the plane
    allowed: () => !ride && !web.active && !plane.active && !(drive && drive.v.wrecked),
  }, {
    owned: () => WEAPON_IDS.filter((w) => ctx.wallet.owns('w.' + w)),
    regen: true,
    onDeath: () => {
      hud.toast(t('gp.down', { n: 3 }), false, 3000);
      player.avatar.state.emote = null;
      player.frozen = true;
      setTimeout(() => { if (disposed) return; player.frozen = false; player.pos.set(0, 0, -1.5); player.yaw = Math.PI; guns.heal(); guns.refill(); guns.select(null); }, 3000);
    },
  });
  let disposed = false;
  let pvpHinted = false;
  const offKo = net.onEvent('gun.ko', (d) => {
    const e = d as { v: string; by: string; w: WeaponId };
    if (!e?.v) return;
    hud.toast(e.v === e.by ? t('gp.koSelf', { a: net.nameOf(e.v) }) : t('gp.ko', { a: net.nameOf(e.by), b: net.nameOf(e.v) }));
  });
  plane.blockExit = () => races.wantsUse();

  // ---- getting in and out ----
  /** What others see of my car: kind, paint, rims, health %, nitro on. */
  const mountOf = (c: Car, nitroOn: boolean) => `v:${c.v.kind}:${c.v.color.toString(16)}:${c.v.rim}:${Math.max(0, Math.round((c.v.hp / c.v.def.hp) * 100))}:${nitroOn ? 1 : 0}`;
  const takeWheel = (c: Car) => {
    if (c.driver && c.role !== 'mine') throwDriver(c);
    if (drive && drive !== c) { drive.role = 'parked'; drive.v.mesh.root.remove(headL, headL.target); netCars.park(drive); }
    netCars.take(c);
    ride = null;
    drive = c;
    c.role = 'mine';
    c.driver = false;
    c.keep = true;
    fleet.mine = c;
    c.v.mesh.root.add(headL, headL.target);
    applyTune(c);
    nitro = nitroMax;
    player.mount = mountOf(c, false);
    player.avatar.sit(true);
    player.avatar.root.scale.setScalar(SEATED);
    lookYaw = lookPitch = 0;
    // the chase camera is third person: a gun is held in the hand, not as a first-person viewmodel
    if (fpBefore === null) { fpBefore = player.thirdPerson; player.thirdPerson = true; }
    ctx.sfx('door');
    hud.toast(t('ci.drive'), false, 5000);
    web.stop();
  };
  const exitSpot = (x: number, z: number, h: number, wid: number) => {
    const s = Math.sin(h), c = Math.cos(h);
    for (const side of [-1, 1]) for (const along of [0, 1.5, -1.5]) {
      const ex = x + c * (wid / 2 + 0.9) * side + s * along, ez = z - s * (wid / 2 + 0.9) * side + c * along;
      if (!cityHit(ex, ez, 0.4) && !C.col.blocked(ex, ez, 0)) return [ex, ez];
    }
    return [x + s * 4, z + c * 4];
  };
  const leaveWheel = () => {
    if (!drive) return;
    const v = drive.v;
    const [ex, ez] = exitSpot(v.x, v.z, v.heading, v.def.wid);
    player.pos.set(ex, cityGround(ex, ez, v.y + 0.5), ez);
    player.yaw = v.heading;
    drive.role = 'parked';
    drive.keep = true;
    drive.v.mesh.root.remove(headL, headL.target);
    fleet.mine = null;
    netCars.park(drive);
    drive = null;
    player.mount = '';
    player.avatar.sit(false);
    player.avatar.root.scale.setScalar(1);
    player.avatar.root.quaternion.identity();
    if (fpBefore !== null) { player.thirdPerson = fpBefore; fpBefore = null; }
    ctx.sfx('door');
    Audio.horn(false);
    Audio.hum('engine', 0, 40);
    Audio.hiss('skid', 0, 1800);
  };
  const throwDriver = (c: Car) => {
    if (thrown.length >= 3) { const o = thrown.shift()!; C.root.remove(o.a.root); o.a.dispose(); }
    const pre = OUTFITS[(Math.random() * OUTFITS.length) | 0];
    const a = new Avatar(pre ?? 'default');
    const s = Math.sin(c.v.heading), co = Math.cos(c.v.heading);
    a.root.position.set(c.v.x - co * 1.1, 0.9, c.v.z + s * 1.1);
    a.root.rotation.y = c.v.heading;
    C.root.add(a.root);
    thrown.push({ a, vx: -co * 5.5, vz: s * 5.5, vy: 4.2, st: 'fly', t: 0, spin: Math.random() < 0.5 ? -9 : 9, hd: 0 });
    ctx.sfx('hurt');
  };
  const stepThrown = (dt: number) => {
    for (let i = thrown.length - 1; i >= 0; i--) {
      const p = thrown[i], g = p.a.root;
      p.t += dt;
      if (p.st === 'fly') {
        p.vy -= 13 * dt;
        g.position.x += p.vx * dt; g.position.z += p.vz * dt; g.position.y += p.vy * dt;
        g.rotation.z += p.spin * dt;
        if (g.position.y <= 0.15 && p.vy < 0) { p.st = 'lie'; p.t = 0; g.position.y = 0.15; g.rotation.z = (Math.PI / 2) * Math.sign(p.spin); ctx.sfx('land'); }
      } else if (p.st === 'lie') { if (p.t > 0.9) { p.st = 'up'; p.t = 0; } }
      else if (p.st === 'up') {
        g.rotation.z *= Math.max(0, 1 - dt * 6);
        g.position.y = Math.max(0, g.position.y - dt);
        if (p.t > 0.5) { p.st = 'run'; p.t = 0; g.rotation.z = 0; p.hd = Math.atan2(g.position.x - player.pos.x, g.position.z - player.pos.z); p.a.say(['😡', '🚨', '😱', '🤬'][(Math.random() * 4) | 0], 2); }
      } else {
        const nx = g.position.x + Math.sin(p.hd) * 5.2 * dt, nz = g.position.z + Math.cos(p.hd) * 5.2 * dt;
        if (cityHit(nx, nz, 0.4)) p.hd += 1.2; else { g.position.x = nx; g.position.z = nz; }
        g.rotation.y = p.hd + Math.PI;
        p.a.state.speed = 2;
        if (p.t > 7) { C.root.remove(g); p.a.dispose(); thrown.splice(i, 1); continue; }
      }
      p.a.update(dt);
    }
  };

  // ---- on foot: cars are solid, and fast ones knock you over ----
  const knock = (vx: number, vy: number, vz: number) => {
    knockV.set(vx, 0, vz);
    player.vy = vy;
    player.onGround = false;
    ctx.sfx('hurt');
    shakeK = Math.max(shakeK, 0.5);
  };
  const footVsCars = (dt: number, proxies: Proxy[]) => {
    const p = player.pos;
    if (knockV.lengthSq() > 0.01) {
      const nx = p.x + knockV.x * dt, nz = p.z + knockV.z * dt;
      if (!C.col.blocked(nx, nz, p.y)) { p.x = nx; p.z = nz; } else knockV.set(0, 0, 0);
      knockV.multiplyScalar(Math.exp(-dt * (player.onGround ? 6 : 0.8)));
    }
    const solid = (x: number, z: number, h: number, len: number, wid: number, vx: number, vz: number, top: number) => {
      if (p.y > top - 0.45) return; // standing on its roof (or jumping over it)
      const s = Math.sin(h), c = Math.cos(h);
      const dx = p.x - x, dz = p.z - z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const ox = wid / 2 + 0.3 - Math.abs(lx), oz = len / 2 + 0.3 - Math.abs(lz);
      if (ox <= 0 || oz <= 0) return;
      const sp = Math.hypot(vx, vz);
      if (sp > 4.5 && knockV.lengthSq() < 4) knock(vx * 0.7 + (dx / (Math.hypot(dx, dz) || 1)) * 3, 5 + sp * 0.12, vz * 0.7 + (dz / (Math.hypot(dx, dz) || 1)) * 3);
      if (ox < oz) { const k = Math.sign(lx) * ox; p.x += c * k; p.z -= s * k; }
      else { const k = Math.sign(lz) * oz; p.x += s * k; p.z += c * k; }
    };
    for (const c of fleet.cars) if (Math.abs(c.v.x - p.x) < 6 && Math.abs(c.v.z - p.z) < 6) solid(c.v.x, c.v.z, c.v.heading, c.v.def.len, c.v.def.wid, c.v.vx, c.v.vz, c.v.y + (c.v.wrecked ? 1.1 : ROOF[c.v.kind]));
    for (const q of proxies) if (Math.abs(q.x - p.x) < 6 && Math.abs(q.z - p.z) < 6) solid(q.x, q.z, q.h, VDEFS[q.kind].len, VDEFS[q.kind].wid, q.vx, q.vz, groundH(q.x, q.z) + ROOF[q.kind]);
  };

  // ---- other players' cars, passengers, web lines ----
  const parseV = (m: string): { kind: VKind; color: number; rim: Rim; hp: number; nitro: boolean } | null => {
    if (!m.startsWith('v:')) return null;
    const [, k, c, r, hp, n] = m.split(':');
    return k in VDEFS ? { kind: k as VKind, color: parseInt(c, 16) || 0x3a6ad0, rim: (RIMS as readonly string[]).includes(r) ? (r as Rim) : 'steel', hp: hp === undefined ? 100 : +hp || 0, nitro: n === '1' } : null;
  };
  /** Car origin of a remote driver from their (seat) avatar root. */
  const carOf = (root: THREE.Object3D, kind: VKind, out: THREE.Vector3) => {
    const st = VDEFS[kind].seats[0], h = root.rotation.y, s = Math.sin(h), c = Math.cos(h);
    return out.set(root.position.x - (st.x * c + st.z * s), root.position.y - st.y, root.position.z - (-st.x * s + st.z * c)); // y = the car's base (relief)
  };
  const tmpV = new THREE.Vector3();
  const proxies: Proxy[] = [];
  const syncRemotes = (dt: number) => {
    proxies.length = 0;
    const seen = new Set<string>();
    for (const r of net.others('city')) {
      const pv = parseV(r.mount);
      if (pv) {
        seen.add(r.id);
        let rc = remoteCars.get(r.id);
        // new car, new paint, or repaired (dents and char cannot be undone on the mesh): rebuild
        if (rc && (rc.kind !== pv.kind || rc.color !== pv.color || rc.rim !== pv.rim || (pv.hp >= 100 && rc.hp < 100))) { r.root.remove(rc.mesh.root); remoteCars.delete(r.id); rc = undefined; }
        if (!rc) {
          const mesh = buildVehicle(pv.kind, pv.color, pv.rim);
          const st = VDEFS[pv.kind].seats[0];
          mesh.root.position.set(-st.x, -st.y, -st.z);
          r.root.add(mesh.root);
          const flames = carFx.makeFlames(pv.kind, VDEFS[pv.kind].len);
          mesh.root.add(flames);
          rc = { mesh, kind: pv.kind, color: pv.color, rim: pv.rim, lx: r.root.position.x, lz: r.root.position.z, vx: 0, vz: 0, seat: new THREE.Vector3(st.x, st.y, st.z), hp: 100, flames };
          remoteCars.set(r.id, rc);
        }
        // their damage: dents on hard hits, a burnt shell at zero
        if (pv.hp < rc.hp) {
          if (rc.hp - pv.hp >= 6) crumple(rc.mesh, Math.random() < 0.6, (rc.hp - pv.hp) * 2);
          if (pv.hp <= 0) charVehicle(rc.mesh);
          rc.hp = pv.hp;
        }
        rc.flames.visible = pv.nitro && pv.hp > 0;
        carFx.flicker(rc.flames);
        if (pv.hp < 50 && Math.random() < dt * (pv.hp < 25 ? 9 : 4)) fx.puff(r.root.position.x, r.root.position.y + 0.3, r.root.position.z, pv.hp <= 0 ? 0.85 : 0.3, pv.hp <= 0 ? 1.3 : 0.9);
        const o = carOf(r.root, rc.kind, tmpV);
        const k = Math.min(1, dt * 8);
        rc.vx += ((o.x - rc.lx) / Math.max(dt, 1e-3) - rc.vx) * k;
        rc.vz += ((o.z - rc.lz) / Math.max(dt, 1e-3) - rc.vz) * k;
        rc.lx = o.x; rc.lz = o.z;
        const sp = Math.hypot(rc.vx, rc.vz);
        for (const w of rc.mesh.wheels) w.rotation.x -= (sp * dt) / rc.mesh.wr;
        proxies.push({ id: r.id, x: o.x, z: o.z, h: r.root.rotation.y, kind: rc.kind, vx: rc.vx, vz: rc.vz });
      }
      // web line of a swinging friend
      if (r.mount.startsWith('web:')) {
        const [ax, ay, az] = r.mount.slice(4).split(',').map(Number);
        let rope = remoteRopes.get(r.id);
        if (!rope) {
          rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 5, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xf4f8ff }));
          rope.frustumCulled = false;
          C.root.add(rope);
          remoteRopes.set(r.id, rope);
        }
        const hand = r.avatar.handWorld(true, tmpV);
        const tip = new THREE.Vector3(ax, ay, az);
        rope.position.copy(hand);
        rope.scale.set(1, Math.max(0.01, hand.distanceTo(tip)), 1);
        rope.quaternion.setFromUnitVectors(UP, tip.sub(hand).normalize());
        rope.visible = true;
      } else { const rope = remoteRopes.get(r.id); if (rope) rope.visible = false; }
    }
    for (const [id, rc] of remoteCars) if (!seen.has(id)) { rc.mesh.root.parent?.remove(rc.mesh.root); remoteCars.delete(id); }
  };
  /** Runs after interpolation: passengers sit on their driver's seat, gliders lean forward. */
  const seatOf = (driverId: string, seat: number, out: THREE.Vector3): { pos: THREE.Vector3; yaw: number } | null => {
    if (driverId.startsWith('@')) {
      const c = fleet.byNid(+driverId.slice(1));
      return c ? { pos: c.v.seatWorld(seat, out), yaw: c.v.heading } : null;
    }
    if (driverId === net.myId) {
      if (plane.active) return { pos: plane.seatWorld(seat, out), yaw: plane.yaw };
      if (!drive) return null;
      return { pos: drive.v.seatWorld(seat, out), yaw: drive.v.heading };
    }
    const pl = plane.remoteSeat(driverId, seat, out);
    if (pl) return pl;
    const r = net.others('city').find((q) => q.id === driverId);
    const rc = remoteCars.get(driverId);
    if (!r || !rc) return null;
    const o = carOf(r.root, rc.kind, out);
    const st = VDEFS[rc.kind].seats[Math.min(seat, VDEFS[rc.kind].seats.length - 1)], h = r.root.rotation.y, s = Math.sin(h), c = Math.cos(h);
    return { pos: out.set(o.x + st.x * c + st.z * s, o.y + st.y, o.z - st.x * s + st.z * c), yaw: h };
  };
  const placeV = new THREE.Vector3();
  net.setPlacer((_id, mount, root, pitch) => {
    // big cartoon heads fit under the car roofs only a bit smaller
    const sc = (mount.startsWith('v:') && !mount.startsWith('v:plane')) || (mount.startsWith('p:') && !plane.remoteSeat(mount.split(':')[1], 1, placeV)) ? SEATED : 1;
    if (root.scale.x !== sc) root.scale.setScalar(sc);
    if (mount.startsWith('p:')) {
      const [, d, s] = mount.split(':');
      const at = seatOf(d, +s || 1, new THREE.Vector3());
      if (at) { root.position.copy(at.pos); root.rotation.y = at.yaw; }
    } else if (mount === 'glide') root.rotation.set(-1.15, root.rotation.y, 0, 'YXZ');
    else if (mount.startsWith('v:plane')) {
      const roll = +(mount.split(':')[3] ?? 0);
      root.rotation.set(pitch, root.rotation.y, roll, 'YXZ');
    } else if (root.rotation.x !== 0 || root.rotation.z !== 0) root.rotation.set(0, root.rotation.y, 0, 'XYZ');
  });
  const offBump = net.onEvent('city.bump', (d) => {
    const e = d as { to: string; ix: number; iz: number };
    if (e.to !== net.myId || !drive) return;
    drive.v.vx += e.ix; drive.v.vz += e.iz;
    drive.v.stun = Math.max(drive.v.stun, 0.4);
    ctx.sfx('thud');
    shakeK = Math.max(shakeK, 0.5);
  });

  /** Seats taken in someone's car (by any player in this world). */
  const takenSeats = (driverId: string) => {
    const s = new Set<number>();
    for (const r of net.others('city')) if (r.mount.startsWith(`p:${driverId}:`)) s.add(+r.mount.split(':')[2]);
    return s;
  };
  const sitIn = (driverId: string, kind: VKind | 'plane') => {
    const taken = takenSeats(driverId);
    taken.add(missions.catSeatOf(driverId));
    const seats = kind === 'plane' ? [{ pet: false }, { pet: false }] : VDEFS[kind].seats;
    const free = seats.map((q, i) => (i > 0 && !q.pet && !taken.has(i) ? i : -1)).filter((i) => i > 0);
    if (!free.length) { hud.toast(t('ci.full')); ctx.sfx('bad'); return; }
    ride = { id: driverId, seat: free[0], kind, last: player.pos.clone(), yaw: player.yaw, lost: 0 };
    player.mount = `p:${driverId}:${free[0]}`;
    player.avatar.sit(true);
    player.avatar.root.scale.setScalar(kind === 'plane' ? 1 : SEATED);
    camYaw = 0;
    ctx.sfx('door');
    hud.toast(t('ci.ride', { name: net.nameOf(driverId) }), false, 3500);
    web.stop();
  };
  const leaveRide = () => {
    if (!ride) return;
    const at = seatOf(ride.id, ride.seat, new THREE.Vector3());
    const p = at?.pos ?? player.pos;
    const [ex, ez] = exitSpot(p.x, p.z, at?.yaw ?? 0, 2.2);
    player.pos.set(ex, groundH(ex, ez), ez);
    ride = null;
    player.mount = '';
    player.avatar.sit(false);
    player.avatar.root.scale.setScalar(1);
    ctx.sfx('door');
  };

  /**
   * The car I sit in can change hands: the driver gets out (it becomes a parked shared car and I stay
   * in my seat), or someone takes the wheel of the parked car I sit in. Find the car again by kind
   * near my seat; only after 2 s with no car around do I get out.
   */
  const keepRide = (dt: number) => {
    const r = ride!;
    const at = seatOf(r.id, r.seat, tmpV);
    if (at) { r.last.copy(at.pos); r.yaw = at.yaw; r.lost = 0; return; }
    r.lost += dt;
    if (r.kind !== 'plane') {
      const near = (x: number, z: number) => Math.hypot(x - r.last.x, z - r.last.z) < VDEFS[r.kind as VKind].len / 2 + 2.5;
      const c = fleet.cars.find((q) => q !== drive && q.nid && q.v.kind === r.kind && near(q.v.x, q.v.z));
      if (c) { r.id = '@' + c.nid; r.lost = 0; player.mount = `p:${r.id}:${r.seat}`; return; }
      const q = proxies.find((p) => p.kind === r.kind && near(p.x, p.z));
      if (q) { r.id = q.id; r.lost = 0; player.mount = `p:${r.id}:${r.seat}`; return; }
    }
    if (r.lost > 2) { leaveRide(); hud.toast(t('ci.rideEnd')); }
  };
  /** The parked car I sit in (nobody drives it), if any. */
  const rideCar = (): Car | null => (ride?.id.startsWith('@') ? fleet.byNid(+ride.id.slice(1)) : null);

  // the one "vehicle" prompt: drive / steal / ride with a friend / get out
  const vehAt = new THREE.Vector3();
  let vehTarget: { kind: 'car'; c: Car } | { kind: 'remote'; id: string; vk: VKind | 'plane' } | null = null;
  const findVehicle = () => {
    vehTarget = null;
    // the exit prompt must follow me: it used to stay where I got in, so 99 m later E did nothing
    if (drive || ride) { vehAt.copy(player.pos); return; }
    if (web.active || plane.active || player.pos.y - groundH(player.pos.x, player.pos.z) > 2.5) return;
    const p = player.pos;
    let bd = 1.6;
    const c = fleet.nearest(p.x, p.z, 1.6, (q) => q.role !== 'wreck' && !q.v.wrecked);
    if (c) { bd = fleet.edgeDist(c.v, p.x, p.z); vehTarget = { kind: 'car', c }; vehAt.set(c.v.x, 1, c.v.z); }
    for (const q of proxies) {
      const d = Math.max(0, Math.hypot(q.x - p.x, q.z - p.z) - VDEFS[q.kind].len / 2);
      if (d < bd) { bd = d; vehTarget = { kind: 'remote', id: q.id, vk: q.kind }; vehAt.set(q.x, 1, q.z); }
    }
    for (const r of net.others('city')) {
      if (!r.mount.startsWith('v:plane')) continue;
      const d = r.root.position.distanceTo(p) - 1.5;
      if (d < bd) { bd = d; vehTarget = { kind: 'remote', id: r.id, vk: 'plane' }; vehAt.copy(r.root.position); }
    }
  };
  const vehicleIt: Interactable = {
    id: 'car', noAim: true, radius: 99, at: vehAt,
    enabled: () => !!(drive || ride || vehTarget) && !races.wantsUse(),
    label: () => {
      if (ride && rideCar()) return t('ci.toWheel');
      if (drive || ride) return t('ci.exit');
      if (vehTarget?.kind === 'remote') return t('ci.passenger', { name: net.nameOf(vehTarget.id) });
      if (vehTarget?.kind === 'car') return vehTarget.c.driver ? t('ci.steal') : t('ci.car');
      return '';
    },
    use: () => {
      if (drive) return leaveWheel();
      const rc = rideCar();
      if (rc && !rc.v.wrecked) return takeWheel(rc);
      if (ride) return leaveRide();
      if (vehTarget?.kind === 'car') takeWheel(vehTarget.c);
      else if (vehTarget?.kind === 'remote') sitIn(vehTarget.id, vehTarget.vk);
    },
  };

  // horn: sounds while H is held (others hear it too, quieter with distance)
  let horning = false;
  const offKeys = (() => {
    const kd = (e: KeyboardEvent) => {
      if (ride && rideCar() && e.code === 'Space' && !e.repeat && !input.blocked) { leaveRide(); return; }
      if (!drive || input.blocked || e.code !== 'KeyH' || e.repeat) return;
      horning = true;
      Audio.horn(true);
      net.event('city.horn', { on: 1 });
    };
    const ku = (e: KeyboardEvent) => {
      if (e.code !== 'KeyH' || !horning) return;
      horning = false;
      Audio.horn(false);
      net.event('city.horn', { on: 0 });
    };
    addEventListener('keydown', kd);
    addEventListener('keyup', ku);
    return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); };
  })();
  const offHorn = net.onEvent('city.horn', (d, from) => {
    if (from === net.myId || horning) return;
    const r = net.others('city').find((q) => q.id === from);
    const far = r ? Math.min(1, r.root.position.distanceTo(player.pos) / 120) : 0.5;
    const on = !!(d as { on?: number })?.on;
    if (far < 1) Audio.horn(on, far);
    if (on) setTimeout(() => { if (!horning) Audio.horn(false); }, 2500);
  });

  // ---- camera helpers ----
  // the camera never sits inside a wall: march from the car to the wanted spot and stop before the first solid.
  // `camT` (share of the way out) snaps in at once and eases back out, so it never bounces against a wall.
  let camT = 1;
  const camOut = new THREE.Vector3();
  let camY = 0;
  const chase = (dt: number, x: number, z: number, h: number, sp: number, dist: number, yOff: number, orbit = 0, y0 = 0, tilt = 0) => {
    const L = dist + Math.abs(sp) * 0.08;
    // the car's height is followed softly (hills, crests and bumps must not jerk the view)
    if (Math.abs(y0 - camY) > 6) camY = y0; else camY += (y0 - camY) * Math.min(1, dt * 6);
    y0 = camY;
    const back = new THREE.Vector3(0, 3.2 + yOff + Math.sin(tilt) * L, L * Math.cos(tilt)).applyAxisAngle(UP, h + orbit);
    back.add(new THREE.Vector3(x, y0, z));
    // never behind a hill: keep the camera above the street behind the car
    back.y = Math.max(back.y, groundH(back.x, back.z) + 1.6);
    camPos.lerp(back, Math.min(1, dt * (orbit || tilt ? 12 : 5)));
    const py = y0 + 1.7 + yOff * 0.3;
    let hit = 1;
    const N = 16;
    for (let i = 1; i <= N; i++) {
      const f = i / N;
      const qx = x + (camPos.x - x) * f, qy = py + (camPos.y - py) * f, qz = z + (camPos.z - z) * f;
      if (cityHitY(qx, qz, 0.4, qy - 0.5, 0, 1)) { hit = Math.max(0.12, (i - 1.5) / N); break; }
    }
    camT = hit < camT ? hit : camT + (hit - camT) * Math.min(1, dt * 2.2);
    camOut.set(x + (camPos.x - x) * camT, py + (camPos.y - py) * camT, z + (camPos.z - z) * camT);
    engine.camera.position.copy(camOut);
    if (shakeK > 0) engine.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shakeK * 0.4, (Math.random() - 0.5) * shakeK * 0.4, 0));
    engine.camera.lookAt(x, y0 + 1.2 + yOff * 0.3, z);
    engine.camera.fov += (player.fovTarget + Math.abs(sp) * 0.5 + (drive && drive.v.nitro > 0 ? 8 : 0) - engine.camera.fov) * Math.min(1, dt * 3);
    engine.camera.updateProjectionMatrix();
  };
  const GEARS = [0, 7, 13, 19, 26, 34, 60];
  const engineSound = (v: { speed: number; slip: number; wrecked: boolean }, throttle: number) => {
    const sp = Math.abs(v.speed);
    let g = 0;
    while (g < GEARS.length - 2 && sp > GEARS[g + 1]) g++;
    const r = (sp - GEARS[g]) / (GEARS[g + 1] - GEARS[g]);
    Audio.hum('engine', v.wrecked ? 0 : 0.05 + Math.abs(throttle) * 0.035, 34 + r * 62 + g * 7);
    Audio.hiss('skid', Math.min(0.12, Math.max(0, v.slip - 3.5) * 0.02), 1700, 3);
  };

  const centers: Center[] = [];
  const minimap = new Minimap((open) => { input.blocked = open; if (open) document.exitPointerLock?.(); });
  const leafVeil = new LeafVeil();
  const dots: MapDot[] = [];
  const camDir = new THREE.Vector3();
  const tint = (id: string) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 80% 62%)`; };
  // everything a player can go to, for the minimap (static, built once; repair gantries come per cell)
  const pois: MapDot[] = [];
  const buildPois = () => {
    const P = (x: number, z: number, icon: string, color: string, label: string, minor = false) => pois.push({ x, z, icon, color, label, kind: 'poi', minor });
    for (const sp of shops.spots) P(sp.door.x, sp.door.z, sp.icon, sp.color, t(sp.name));
    for (const it of world.interactables) {
      if (it.id === 'arena.go') P(it.at.x, it.at.z, '🎯', '#ff7a5a', t('ar.cityGo'));
      else if (it.id === 'workshop') P(it.at.x, it.at.z, '⚒', '#7ad0ff', 'workshop');
    }
    for (const tr of races.tracks) P(tr.start.x, tr.start.z, tr.kind === 'plane' ? '🛩' : tr.kind === 'web' ? '🕸' : '🏁', '#f1ecf8', t(tr.name));
    P(17.7, 16, '✝', '#ffd24a', 'church');
    for (const [cx, cz] of boothCells()) { const x = cx * CELL + 18, z = cz * CELL + 5.45; if (!cityHit(x, z, 0.6)) P(x, z, '🚕', '#ff5a5a', 'booth', true); }
  };
  const drawMap = (dt: number, px: number, pz: number, target: { x: number; z: number; label: string } | null) => {
    dots.length = 0;
    if (!pois.length) buildPois();
    for (const p of pois) dots.push(p);
    const pcx = Math.round(px / CELL), pcz = Math.round(pz / CELL);
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (repairAt(pcx + i, pcz + j)) dots.push({ x: (pcx + i) * CELL + 12, z: (pcz + j) * CELL, icon: '🔩', color: '#5be3a8', label: 'repair', kind: 'poi', minor: true });
    dots.push({ x: 0, z: -4.5, label: t('mm.home'), color: '#5be3a8', kind: 'home' });
    for (const r of net.others('city')) dots.push({ x: r.root.position.x, z: r.root.position.z, label: net.nameOf(r.id), color: tint(r.id), kind: 'player' });
    if (target) dots.push({ x: target.x, z: target.z, label: target.label, color: '#ffd24a', kind: 'target' });
    engine.camera.getWorldDirection(camDir);
    minimap.update(dt, px, pz, Math.atan2(-camDir.x, -camDir.z), dots);
  };
  const update = (dt: number, time: number) => {
    syncRemotes(dt);
    if (ride) keepRide(dt);
    shakeK = Math.max(0, shakeK - dt * 2.5);
    let px = player.pos.x, pz = player.pos.z;
    const webKey = input.held('KeyF') || (!guns.drawn && (input.held('Mouse2') || input.held('Pad7')));
    guns.update(dt);
    if (guns.drawn && !pvpHinted) { pvpHinted = true; if (net.online) hud.toast(t('gp.pvpHint'), false, 5000); }
    const webOn = web.update(dt, webKey, !!(drive || ride || plane.active || input.blocked));
    if (drive) {
      const v = drive.v;
      const mv = input.move;
      const nitroOn = input.run && nitro > 0 && !v.wrecked && Math.abs(v.speed) > 1;
      if (nitroOn) { v.nitro = 0.1; nitro -= dt; } else nitro = Math.min(nitroMax, nitro + dt * (races.boost() ? 0.6 : 0.25) * (nitroMax / 3));
      driveDist += Math.abs(v.speed) * dt;
      if (driveDist > 100) { ctx.wallet.track('drive', Math.floor(driveDist)); driveDist %= 1; }
      const impact = v.drive(dt, mv.y, -mv.x, input.held('Space'), (x, z, y) => carHit(x, z, 0.05, y));
      if (v.landed > 0) {
        // touch-down after a jump: thump, shake, and a hard landing dents the car
        if (v.landed > 5) { ctx.sfx('land'); shakeK = Math.max(shakeK, Math.min(0.8, v.landed / 20)); fx.puff(v.x, 0.3 + v.y, v.z, 0.2, 1.2); }
        if (v.landed > 15) fleet.damage(drive, (v.landed - 15) * 2, null);
        v.landed = 0;
      }
      if (impact > 4) {
        fleet.damage(drive, (impact - 5) * 4, v.speed > 0);
        destruct.wallHit(v, impact);
        ctx.sfx('thud');
        shakeK = Math.max(shakeK, Math.min(1, impact / 18));
        if (impact > 6) fx.spark(v.x - Math.sin(v.heading) * v.def.len * 0.5, 0.6, v.z - Math.cos(v.heading) * v.def.len * 0.5, 12);
      }
      destruct.scan(v, true);
      // lakes: the car wades in, slows hard and throws water
      const vg = groundH(v.x, v.z);
      if (v.y < vg - 0.15 && inLake(v.x, v.z)) {
        const k = Math.min(1, dt * (1.2 - (v.y - vg)));
        v.vx *= 1 - k; v.vz *= 1 - k;
        const sp = Math.hypot(v.vx, v.vz);
        if (sp > 1.5) for (let i = 0; i < Math.min(4, sp / 3); i++) fx.spray(v.x + (Math.random() - 0.5) * v.def.wid * 1.4, vg + 0.1, v.z + (Math.random() - 0.5) * v.def.len);
        if (!wading) { wading = true; ctx.sfx('water'); }
      } else wading = false;
      engineSound(v, mv.y);
      px = v.x; pz = v.z;
      player.pos.copy(v.seatWorld(0, tmpV));
      player.yaw = v.heading;
      player.avatar.root.position.copy(player.pos);
      player.avatar.root.rotation.set(0, v.heading, 0);
      player.avatar.root.visible = true;
      player.avatar.update(dt);
      // free look: the mouse orbits the camera; it eases back behind the car (not while a gun is out)
      const [lx, ly] = input.consumeLook();
      if (lx || ly) lookIdle = 0; else lookIdle += dt;
      lookYaw -= lx * 0.0032;
      lookPitch = THREE.MathUtils.clamp(lookPitch + ly * 0.0024, -0.35, 0.9);
      if (lookIdle > 1.4 && !guns.drawn) { lookYaw *= Math.exp(-dt * 2.5); lookPitch *= Math.exp(-dt * 2.5); }
      lookYaw = Math.atan2(Math.sin(lookYaw), Math.cos(lookYaw));
      chase(dt, v.x, v.z, v.heading, v.speed, v.def.cam, v.kind === 'bus' ? 1.5 : 0, lookYaw, v.y, lookPitch);
      carFx.update(dt, time, v, nitroOn, nitro / nitroMax, v.x, v.z);
      player.mount = mountOf(drive, nitroOn);
      if (v.wrecked && drive.burn < 0) { hud.toast(t('ci.wrecked')); leaveWheel(); }
    } else if (ride) {
      const at = seatOf(ride.id, ride.seat, tmpV) ?? { pos: tmpV.copy(ride.last), yaw: ride.yaw };
      player.pos.copy(at.pos);
      player.yaw = at.yaw;
      player.avatar.root.position.copy(at.pos);
      player.avatar.root.rotation.set(0, at.yaw, 0);
      player.avatar.root.visible = true;
      player.avatar.update(dt);
      const [lx] = input.consumeLook();
      camYaw -= lx * 0.003;
      px = at.pos.x; pz = at.pos.z;
      player.avatar.root.position.y = at.pos.y;
      const car = ride.kind !== 'plane';
      // follow the car's base height (hills): seat height above it comes from the car's seat table
      const sy = car ? VDEFS[ride.kind as VKind].seats[Math.min(ride.seat, VDEFS[ride.kind as VKind].seats.length - 1)].y : 0.6;
      chase(dt, at.pos.x, at.pos.z, at.yaw, 0, car ? VDEFS[ride.kind as VKind].cam : 11, 0, camYaw, at.pos.y - sy);
    } else if (plane.active) {
      px = plane.pos.x; pz = plane.pos.z;
    } else {
      if (!webOn) footVsCars(dt, proxies);
      if (Math.hypot(px, pz + 4.5) < 1.1 && player.pos.y < 1) ctx.goTo('room', { x: -1.6, z: 1.0, yaw: 0 });
    }
    if (!drive) { Audio.hum('engine', 0, 40); Audio.hiss('skid', 0, 1800); carFx.update(dt, time, null, false, 0, px, pz); }
    plane.update(dt, time);
    C.stream(px, pz);
    kit.stream(px, pz);
    kit.update(dt, drive?.v ?? null, time);
    if (pend) { const l = pend; pend = null; playLevel(l); }
    C.tick(time);
    fx.step(dt);
    destruct.update(dt, time, px, pz);
    tape.update(time);
    church.update(dt, time);
    shops.update(dt, time);
    stepThrown(dt);
    (glitch.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.25 * Math.sin(time * 13) * Math.sin(time * 3.1);
    if (!drive && !ride && !webOn && player.pos.y < 0.5 && Math.hypot(player.pos.x - glitch.position.x, player.pos.z - glitch.position.z) < 0.5) { glitch.position.y = -99; ctx.sfx('whoosh'); ctx.goTo('backrooms'); }
    // traffic brakes for everyone on foot and lives around every player in the city
    const obstacles = drive || ride ? [] : [{ x: player.pos.x, z: player.pos.z }];
    centers.length = 0;
    centers.push({ x: px, z: pz });
    for (const r of net.others('city')) {
      centers.push({ x: r.root.position.x, z: r.root.position.z });
      if (!r.mount && r.root.position.y - groundH(r.root.position.x, r.root.position.z) < 2.5) obstacles.push({ x: r.root.position.x, z: r.root.position.z });
    }
    for (const q of people.crossing()) obstacles.push(q);
    netCars.update(dt);
    fleet.update(dt, px, pz, obstacles, proxies, centers);
    pedCars.length = 0;
    for (const c of fleet.cars) if (!c.v.wrecked || Math.abs(c.v.speed) > 1) pedCars.push({ x: c.v.x, z: c.v.z, vx: c.v.vx, vz: c.v.vz, speed: c.v.speed });
    for (const q of proxies) pedCars.push({ x: q.x, z: q.z, vx: q.vx, vz: q.vz, speed: Math.hypot(q.vx, q.vz) });
    people.update(dt, px, pz, pedCars);
    for (const c of fleet.cars) if (c !== drive && c.v.stun > 0) destruct.scan(c.v, false);
    (C.portalPlane.material as THREE.MeshBasicMaterial).opacity = 0.4 + Math.sin(time * 3) * 0.12;
    findVehicle();
    const mTarget = missions.update(dt, time);
    races.update(dt, time);
    const wp = minimap.waypoint;
    const target = races.target() ?? mTarget ?? (wp ? { x: wp.x, z: wp.z, label: t('mm.wp') } : null);
    if (target) {
      const yaw = drive ? drive.v.heading : player.yaw;
      const ang = Math.atan2(-(target.x - px), -(target.z - pz)) - yaw;
      hud.compass(-Math.atan2(Math.sin(ang), Math.cos(ang)), `${target.label} · ${Math.round(Math.hypot(target.x - px, target.z - pz))} m`);
    } else hud.compass(null);
    drawMap(dt, px, pz, target);
    // the foliage veil is for walking into a bush; a car's chase camera just looks through crowns
    const inCar = !!(drive || ride || plane.active);
    C.setLeafSide(!inCar);
    leafVeil.update(dt, engine.camera.position, inCar ? [] : C.breakables);
    // wading into a lake on foot
    const pg = groundH(player.pos.x, player.pos.z);
    if (!drive && !ride && player.pos.y < pg - 0.25 && inLake(player.pos.x, player.pos.z)) {
      if (!wading) { wading = true; ctx.sfx('water'); for (let i = 0; i < 10; i++) fx.spray(player.pos.x, pg + 0.1, player.pos.z); }
    } else if (!drive) wading = false;
  };

  setMood(false);

  // ---- a level from the workshop: race it right away, then go back to the editor ----
  let pend: AnyLevel | null = PLAY.level;
  PLAY.level = null;
  const playLevel = (lv: AnyLevel) => {
    void Levels.played(lv);
    const done = (win: boolean) => {
      if (!PLAY.back) return;
      setTimeout(() => {
        if (disposed) return;
        if (drive) leaveWheel();
        if (plane.active) plane.exit();
        PLAY.ret = lv;
        ctx.goTo('workshop');
      }, win ? 4000 : 1500);
    };
    if (lv.kind === 'track') {
      const D = lv.data as import('../workshop/levels').TrackData;
      if (drive) leaveWheel();
      const c = fleet.add('sport', 0x2a9a9a, D.start.x, D.start.z, D.start.r, 'parked');
      c.keep = true;
      takeWheel(c);
      camPos.set(D.start.x + Math.sin(D.start.r) * 9, 5, D.start.z + Math.cos(D.start.r) * 9);
      races.startCustom(lv, done);
    } else if (lv.kind === 'rings') {
      if (drive) leaveWheel();
      const F = plane.field;
      player.pos.set(F.pad.x + 3, F.b.h, F.pad.z + 3);
      plane.park();
      plane.board();
      races.startCustom(lv, done);
    }
  };

  const world: World = {
    id: 'city',
    root: C.root,
    collision: C.col,
    onPunch,
    spawn: { x: 0, z: -1.5, yaw: Math.PI },
    env: { background: DAY.bg, fog: { color: DAY.fog, density: 0.012 }, envIntensity: 0.6, grade: 'city' },
    interactables: [vehicleIt, ...missions.interactables, ...church.interactables, ...plane.interactables, ...races.interactables, ...shops.interactables],
    get customControl() {
      return !!drive || !!ride || web.active || plane.active;
    },
    get music() {
      return night ? 'night' as const : 'city' as const;
    },
    update,
    petSeat: (ownerId, out) => {
      if (ownerId === net.myId) {
        if (!drive) return null;
        const i = drive.v.petSeat;
        return i < 0 ? null : { pos: drive.v.seatWorld(i, out), yaw: drive.v.heading };
      }
      const r = net.others('city').find((q) => q.id === ownerId);
      const rc = remoteCars.get(ownerId);
      if (!r || !rc) return null;
      const i = VDEFS[rc.kind].seats.findIndex((q) => q.pet);
      if (i < 0) return null;
      const o = carOf(r.root, rc.kind, out);
      const st = VDEFS[rc.kind].seats[i], h = r.root.rotation.y, s = Math.sin(h), c = Math.cos(h);
      return { pos: out.set(o.x + st.x * c + st.z * s, o.y + st.y, o.z - st.x * s + st.z * c), yaw: h };
    },
    dev: {
      '+1000 ◈ (гость)': () => { if (!ctx.wallet.signedIn) { const w = JSON.parse(localStorage.getItem('jr3.wallet') ?? '{}'); w.bal = (w.bal ?? 0) + 1000; localStorage.setItem('jr3.wallet', JSON.stringify(w)); void ctx.wallet.refresh(); } },
      'К магазинам': () => { const s = shops.spots[0]; player.pos.set(s.door.x + s.n.x * 3, groundH(s.door.x + s.n.x * 3, s.door.z + s.n.z * 3), s.door.z + s.n.z * 3); },
      'Паутина 🧤': () => giveWeb(),
      'Решить храм': () => { player.pos.set(16, 0, 15); church.devSolve(); },
      'К Паутинщику': () => { player.pos.set(15.8, 0, 13.6); player.yaw = -Math.PI / 2 - 0.25; },
      'Спорткар рядом': () => { const s = Math.sin(player.yaw), c = Math.cos(player.yaw); fleet.add('sport', 0x2a9a9a, player.pos.x - s * 4, player.pos.z - c * 4, player.yaw, 'parked').keep = true; },
      'Автобус рядом': () => { const s = Math.sin(player.yaw), c = Math.cos(player.yaw); fleet.add('bus', 0x2878bc, player.pos.x - s * 7, player.pos.z - c * 7, player.yaw, 'parked').keep = true; },
      'На аэродром': () => { const F = plane.field; player.pos.set(F.pad.x + 4, F.b.h, F.pad.z + 4); },
      'К старту «Квартал»': () => { if (drive) leaveWheel(); const c = fleet.add('sport', 0x2a9a9a, 1.2, -20, 0, 'parked'); c.keep = true; takeWheel(c); },
      'К косточке': () => { const tr = races.tracks.find((q) => q.kind === 'web')!; player.pos.set(tr.start.x + 1.5, tr.start.y, tr.start.z); },
      'Засада собаколюдов': () => { if (!drive) { const c = fleet.add('sedan', 0x8a2a2a, player.pos.x, player.pos.z, player.yaw, 'parked'); c.keep = true; takeWheel(c); } missions.devAmbush(); },
      'Ночь / день': () => setMood(!night),
    },
    ambient() {
      Audio.hum('engine', 0, 40);
      Audio.hiss('skid', 0, 1800);
      Audio.hiss('wind', 0, 500);
    },
    dispose() {
      offs.forEach((f) => f());
      if (disposed === false && guns.dead) player.frozen = false;
      disposed = true;
      guns.dispose();
      offKo();
      net.setPlacer(null);
      offKeys(); offHorn(); offBump();
      web.stop();
      missions.dispose();
      carFx.dispose();
      Audio.horn(false);
      church.dispose();
      plane.dispose();
      races.dispose();
      shops.dispose();
      destruct.dispose();
      netCars.dispose();
      minimap.dispose();
      leafVeil.dispose();
      fleet.dispose();
      people.dispose();
      kit.dispose();
      Vehicle.ground = null;
      for (const rc of remoteCars.values()) rc.mesh.root.parent?.remove(rc.mesh.root);
      for (const r of net.others('city')) r.root.rotation.set(0, r.root.rotation.y, 0, 'XYZ');
      for (const p of thrown) p.a.dispose();
      hud.compass(null);
      player.avatar.sit(false);
      player.avatar.state.pose = null;
      player.avatar.root.quaternion.identity();
      player.avatar.root.scale.setScalar(1);
      if (fpBefore !== null) player.thirdPerson = fpBefore;
    },
  };
  // handle for headless tests and the browser console (jr.game.world.dbg)
  Object.assign(world, { dbg: { fleet, races, web, plane, church, destruct, C, guns, missions, carFx, takeWheel, get drive() { return drive; } } });
  // handle for headless multiplayer checks (not used by the game)
  Object.defineProperty(world, 'dbg', { value: { fleet, netCars, missions, takeWheel, leaveWheel, sitIn, get ride() { return ride; }, get drive() { return drive; } } });
  return world;
};
export default factory;
