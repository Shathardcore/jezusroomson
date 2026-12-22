/**
 * Arena on the roof: multiplayer gun modes besides open-world shooting.
 *  - ffa  «Арена на время»: 4 minutes, respawns, most knockouts wins (first to 15 ends it early);
 *  - zone «Последний на районе»: pistol only, guns and med kits lie around, a shrinking zone hurts
 *    outside, no respawns, the last one standing wins;
 *  - cap  «Захват точки» 2×2 / 3×3: hold the centre circle alone to fill your team's bar to 100.
 * Bots fill empty places (optional in ffa/zone, always in cap). Every mode can be played for a stake:
 * each signed-in player puts it into the pot, the winners share it. The server decides who won by the
 * majority of the players' own reports (referee.ts, supabase/wagers.sql); the host can't pay itself.
 *
 * Network: the arena host is the player with the smallest id in this world (not the session host,
 * who may be elsewhere). It owns the match (`ar.m`), the score (`ar.s`), pickups (`ar.pk`) and simulates
 * bots (`ar.b` 5 Hz). Players shoot through Gunplay (`gun.hit`, `gun.ko`); bots hurt players with `ar.bh`.
 */
import * as THREE from 'three';
import { Save } from '@/engine/Save';
import { STAKES, fmtTok, type WeaponId } from '@/game/economy';
import { Gunplay, type GunTarget } from '@/game/gunplay';
import type { World, WorldFactory } from '@/game/types';
import { WEAPONS, WEAPON_IDS, buildGun } from '@/game/weapons';
import { t, type Key } from '@/i18n';
import { shopSpots } from '../city/shops';
import { Bot, makeBotDefs, type BotDef, type BotHost, type Fighter } from './bots';
import { Referee } from './referee';
import { BARREL_DMG, BARREL_HP, BARREL_R, BASES, CRATE_HP, EXIT, KIOSK, PICK_SPOTS, SPAWNS, buildArena } from './layout';
import { rayBoxes, type RayBox } from '@/game/ballistics';

type Mode = 'ffa' | 'zone' | 'cap';
type Phase = 'lobby' | 'count' | 'run' | 'end';
interface Match {
  id: string; mode: Mode; phase: Phase; size: number; stake: number; bots: BotDef[]; players: string[]; host?: string;
  team: Record<string, 'a' | 'b'>; zone: [number, number]; dur: number;
  res?: { win: string[]; rank: string[]; pot: number };
}
interface Score { left: number; k: Record<string, [number, number]>; ts: { a: number; b: number }; own: string; dead: string[]; pot: string[] }
/** pickup: x, y, z, kind (weapon or 'med'), taken by ('' = free) */
type Pick = [number, number, number, WeaponId | 'med', string];

const DUR: Record<Mode, number> = { ffa: 240, zone: 160, cap: 300 };
const TRUCE = 12, FFA_KILLS = 15, CAP_GOAL = 100, CAP_R = 4.5, COUNT = 4, END_T = 10;
const MODE_ICON: Record<Mode, string> = { ffa: '⏱', zone: '☠', cap: '🚩' };
const UP = new THREE.Vector3(0, 1, 0);
/** Zone radius over time (s): [time, radius] keyframes, linear between. */
const ZONE: [number, number][] = [[0, 40], [22, 40], [45, 21], [60, 21], [85, 10], [100, 10], [120, 3.5], [135, 3.5], [150, 0]];
export const zoneR = (t: number) => {
  for (let i = 1; i < ZONE.length; i++) if (t < ZONE[i][0]) { const [t0, r0] = ZONE[i - 1], [t1, r1] = ZONE[i]; return r0 + ((t - t0) / (t1 - t0)) * (r1 - r0); }
  return 0;
};

const factory: WorldFactory = (ctx) => {
  const { net, player, hud, wallet } = ctx;
  const L = buildArena();
  const { root, C } = L;
  const fxRoot = new THREE.Group();
  root.add(fxRoot);

  // ------------------------------------------------------------------ state
  const idle: Match = { id: '', mode: 'ffa', phase: 'lobby', size: 2, stake: 0, bots: [], players: [], team: {}, zone: [0, 0], dur: 0 };
  let M: Match = ctx.shared.get<Match>('ar.m', idle);
  let S: Score = ctx.shared.get<Score>('ar.s', { left: 0, k: {}, ts: { a: 0, b: 0 }, own: '', dead: [], pot: [] });
  let PK: Pick[] = ctx.shared.get<Pick[]>('ar.pk', []);
  let elapsed = 0; // seconds since run start (local clock, corrected by S.left)
  let phaseT = 0; // seconds in the current phase (host)
  const bots = new Map<string, Bot>();
  let myGuns: WeaponId[] = [...WEAPON_IDS];
  let spect = false; // watching (late joiner or out in zone mode)
  let deathCam: { at: THREE.Vector3; t: number; hid?: boolean } | null = null;
  let disposed = false;
  let lastPhase: Phase = M.phase;
  let lastMatch = M.id;
  let zoneAcc = 0;
  let stakedIn = false;
  /** this client's own count of the match (what it reports to the server) */
  let ref: Referee | null = null;
  const reported = new Set<string>();
  const offs: (() => void)[] = [];

  const meIn = () => M.players.includes(net.myId);
  const arenaHost = () => [...net.playersIn('arena')].sort()[0] ?? net.myId;
  /** capture mode: team each player asked for in the lobby ('' = any); kept by the arena host in `ar.tp` */
  let TP: Record<string, 'a' | 'b'> = ctx.shared.get<Record<string, 'a' | 'b'>>('ar.tp', {});
  let redrawLobby: (() => void) | null = null;
  const amHost = () => arenaHost() === net.myId;
  /** the player who runs the match: its starter, or whoever took over when it left */
  const isHost = (id: string) => id === arenaHost() || (!!M.host && id === M.host);
  const nameOf = (id: string) => bots.get(id)?.def.name ?? (id === 'zone' ? t('ar.zone') : net.nameOf(id));
  const teamOf = (id: string) => M.team[id];
  const foes = (a: string, b: string) => a !== b && (M.mode !== 'cap' || !teamOf(a) || teamOf(a) !== teamOf(b));
  const running = () => M.phase === 'run';
  /** zone mode: the first seconds nobody can shoot, everyone loots */
  const truce = () => M.mode === 'zone' && running() && elapsed < TRUCE;

  // ------------------------------------------------------------------ refereeing (wagers + mp rewards)
  const posOf = (id: string): THREE.Vector3 | null => {
    if (id === net.myId) return guns.dead || spect ? null : player.pos;
    const b = bots.get(id);
    if (b) return b.pos;
    return net.others('arena').find((r) => r.id === id)?.root.position ?? null;
  };
  const newReferee = (m: Match) => new Referee({
    mode: m.mode, players: m.players, bots: m.bots.map((b) => b.id), isHost, team: m.team, zone: m.zone,
    foes, pos: posOf, zoneR, truce,
    bot: (id) => { const b = bots.get(id); return b ? { w: b.w, alive: b.alive } : undefined; },
  });
  /** Register the match on the server (the first signed-in player does it) and pay my stake. */
  const join = async (m: Match) => {
    const roster = [...new Set(m.players.map((id) => net.uidOf(id)).filter(Boolean))];
    if (roster.length < 2) { if (m.stake > 0) hud.toast(t('ar.stakeAlone'), false, 4500); return; }
    if (m.players.find((id) => net.uidOf(id)) === net.myId) {
      const r = await wallet.open(m.id, m.stake, 'ar.' + m.mode, roster);
      if (!r.ok) { console.warn('[arena] open', r.why); if (m.stake > 0) hud.toast(t('ar.stakeOff'), false, 4500); return; }
    }
    const r = await wallet.stake(m.id);
    if (M.id !== m.id) return;
    if (r.ok) { stakedIn = true; if (m.stake > 0) net.event('ar.in', {}); }
    else if (m.stake > 0) hud.toast(t(r.why === 'funds' ? 'ar.stakeFail' : 'ar.stakeOff'), false, 4500);
  };

  // ------------------------------------------------------------------ guns
  const gunTargets: GunTarget[] = [];
  // exact rays against the level; breakables are hit through `props` instead (they take damage)
  const solid: RayBox[] = [...C.boxes.filter((b) => !b.id) as RayBox[], ...L.rayOnly];
  const rayLevel = (o: THREE.Vector3, dir: THREE.Vector3, max: number) => {
    const r = rayBoxes(solid, o, dir, max);
    return r ? { t: r.t, n: r.n, mat: r.b?.mat } : null;
  };
  const brBoxes = L.breakables.map((b) => b.box as RayBox);
  const rayBreak = (o: THREE.Vector3, dir: THREE.Vector3, max: number) => {
    const r = rayBoxes(brBoxes, o, dir, max, -99);
    return r?.b ? { t: r.t, i: L.breakables.findIndex((b) => b.box === r.b) } : null;
  };
  /** for line of sight (bots): breakables block it too while they stand */
  const wallDist = (o: THREE.Vector3, dir: THREE.Vector3, max: number) => Math.min(rayLevel(o, dir, max)?.t ?? max, rayBreak(o, dir, max)?.t ?? max);
  // damage to crates and barrels: batched to the arena host, who keeps their hp
  const brPending = new Map<number, number>();
  let brT = 0;
  const hitBreak = (i: number, dmg: number) => brPending.set(i, (brPending.get(i) ?? 0) + dmg);
  const guns = new Gunplay(ctx, {
    fxRoot,
    env: C,
    wallDist,
    ray: rayLevel,
    posOf: (id) => bots.get(id)?.pos ?? null,
    rootOf: (id) => bots.get(id)?.av.root ?? null,
    targets: () => {
      gunTargets.length = 0;
      if (!running() || !meIn() || guns.dead) return gunTargets;
      for (const r of net.others('arena')) if (r.root.position.y > -1 && M.players.includes(r.id) && foes(net.myId, r.id)) gunTargets.push({ id: r.id, pos: r.root.position });
      for (const b of bots.values()) if (b.alive && foes(net.myId, b.id)) gunTargets.push({ id: b.id, pos: b.pos });
      return gunTargets;
    },
    props: (o, dir, max) => {
      const r = rayBreak(o, dir, max);
      if (!r || r.i < 0) return null;
      const br = L.breakables[r.i];
      return { d: r.t, mat: br.kind === 'crate' ? 'wood' : 'hard', hit: (dmg) => { if (running()) hitBreak(r.i, dmg); } };
    },
    blast: (p, rad) => {
      if (!running()) return;
      L.breakables.forEach((b, i) => { if (!b.box.off) { const d = b.at.distanceTo(p); if (d < rad + 0.5) hitBreak(i, 120 * (1 - d / (rad + 0.5)) + 20); } });
    },
    allowed: () => !spect && !deathCam && M.phase !== 'end' && M.phase !== 'count' && !truce(),
  }, {
    owned: () => myGuns,
    bodies: true,
    get regen() { return M.mode !== 'zone' || !running(); },
    get alwaysDrawn() { return running() && meIn() && !truce(); },
    onDeath: (by) => {
      deathCam = { at: player.pos.clone(), t: 0 };
      player.frozen = true;
      hud.toast(t('ar.youDown', { a: nameOf(by) }), false, 2500);
    },
  });
  guns.accept = (from) => running() && meIn() && foes(net.myId, from);

  // ------------------------------------------------------------------ bots
  const shotFx = (a: THREE.Vector3, b: THREE.Vector3, w: WeaponId) => guns.shotFx(a, b, w);
  const pendingBH = new Map<string, [number, string, WeaponId]>();
  let bhT = 0;
  const humanFighters = (): Fighter[] => {
    const out: Fighter[] = [];
    if (meIn() && !guns.dead && !spect) out.push({ id: net.myId, pos: player.pos, team: teamOf(net.myId), moving: Math.abs(player.avatar.state.speed) > 0.5 });
    for (const r of net.others('arena')) if (M.players.includes(r.id) && r.root.position.y > -1) out.push({ id: r.id, pos: r.root.position, team: teamOf(r.id), moving: true });
    return out;
  };
  const botHost: BotHost = {
    C, wallDist,
    holdFire: () => truce(),
    humans: humanFighters,
    goal: (b) => {
      if (M.mode === 'zone') {
        const [zx, zz] = M.zone, r = zoneR(elapsed + 8);
        const dz = Math.hypot(b.pos.x - zx, b.pos.z - zz);
        if (dz > r - 2) return { p: new THREE.Vector3(zx, 0, zz), prio: true };
        if (b.w === 'pistol') {
          let best: THREE.Vector3 | null = null, bd = 18;
          for (const p of PK) if (!p[4] && p[3] !== 'med' && Math.hypot(p[0] - zx, p[2] - zz) < r) { const d = Math.hypot(p[0] - b.pos.x, p[2] - b.pos.z); if (d < bd) { bd = d; best = new THREE.Vector3(p[0], 0, p[2]); } }
          return best ? { p: best, prio: true } : null;
        }
        return null;
      }
      if (M.mode === 'cap') return { p: new THREE.Vector3((b.def.id.charCodeAt(2) % 3 - 1) * 1.6, 0, ((b.def.id.charCodeAt(2) >> 1) % 3 - 1) * 1.6), prio: S.own !== b.team };
      return null;
    },
    hitHuman: (id, dmg, by, w) => {
      const c = pendingBH.get(id);
      pendingBH.set(id, [(c?.[0] ?? 0) + dmg, by, w]);
    },
    died: (b, by, w) => {
      net.event('gun.ko', { v: b.id, by, w });
      if (M.mode !== 'zone') b.respawnT = 3.5;
    },
  };
  const syncBots = () => {
    const want = new Set(M.bots.map((d) => d.id));
    for (const [id, b] of bots) if (!want.has(id) || b.def.name !== M.bots.find((d) => d.id === id)?.name) { b.dispose(); bots.delete(id); }
    for (const d of M.bots) if (!bots.has(d.id)) {
      const b = new Bot(d, shotFx);
      root.add(b.av.root);
      bots.set(d.id, b);
    }
  };

  // ------------------------------------------------------------------ HUD
  const el = document.createElement('div');
  el.className = 'arena-hud';
  el.innerHTML = '<div class="ar-top"><small></small><b></b><span></span></div><ol class="ar-list"></ol><div class="ar-big"></div><div class="ar-res" hidden></div>';
  document.getElementById('hud')!.append(el);
  const q = (s: string) => el.querySelector(s) as HTMLElement;
  const topM = q('.ar-top small'), topT = q('.ar-top b'), topS = q('.ar-top span'), list = q('.ar-list'), big = q('.ar-big'), res = q('.ar-res');
  const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
  const ranking = (): string[] => {
    const ids = [...M.players, ...M.bots.map((b) => b.id)];
    if (M.mode === 'zone') {
      const alive = ids.filter((i) => !S.dead.includes(i));
      return [...alive, ...[...S.dead].reverse()];
    }
    return ids.sort((a, b) => (S.k[b]?.[0] ?? 0) - (S.k[a]?.[0] ?? 0) || (S.k[a]?.[1] ?? 0) - (S.k[b]?.[1] ?? 0));
  };
  let hudT = 0;
  const drawHud = () => {
    el.classList.toggle('on', M.phase !== 'lobby');
    if (M.phase === 'lobby') return;
    topM.textContent = `${MODE_ICON[M.mode]} ${t(('ar.m.' + M.mode) as Key)}${M.mode === 'cap' ? ` ${M.size}×${M.size}` : ''}${M.stake ? ` · ${t('ar.pot')} ${fmtTok(M.stake * S.pot.length)}` : ''}`;
    topT.textContent = M.phase === 'count' ? '…' : mmss(S.left);
    if (M.mode === 'cap') topS.innerHTML = `<i class="tmA">${Math.floor(S.ts.a)}</i> : <i class="tmB">${Math.floor(S.ts.b)}</i>`;
    else if (M.mode === 'zone') topS.textContent = truce() ? t('ar.truce', { n: Math.ceil(TRUCE - elapsed) }) : t('ar.alive', { n: M.players.length + M.bots.length - S.dead.length });
    else topS.textContent = t('ar.to', { n: FFA_KILLS });
    list.innerHTML = '';
    for (const id of ranking().slice(0, 8)) {
      const li = document.createElement('li');
      const [k, d] = S.k[id] ?? [0, 0];
      li.className = (id === net.myId ? 'me ' : '') + (S.dead.includes(id) && M.mode === 'zone' ? 'out ' : '') + (teamOf(id) ? (teamOf(id) === 'a' ? 'tmA' : 'tmB') : '');
      li.innerHTML = `<span></span><b>${k}</b><small>${d}</small>`;
      li.firstElementChild!.textContent = nameOf(id);
      list.append(li);
    }
  };

  // ------------------------------------------------------------------ zone + capture point visuals
  const zoneM = new THREE.MeshBasicMaterial({ color: 0xb46bff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const zoneMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 14, 64, 1, true), zoneM);
  zoneMesh.position.y = 5;
  zoneMesh.visible = false;
  root.add(zoneMesh);
  const capM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, toneMapped: false, depthWrite: false });
  const capRing = new THREE.Mesh(new THREE.RingGeometry(CAP_R - 0.25, CAP_R, 64).rotateX(-Math.PI / 2), capM);
  capRing.position.y = 0.04;
  root.add(capRing);
  const beamM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.6, 30, 16, 1, true), beamM);
  beam.position.y = 15;
  root.add(beam);
  const pickRoot = new THREE.Group();
  root.add(pickRoot);
  const pickViews: THREE.Group[] = [];
  const medM = new THREE.MeshStandardMaterial({ color: 0xf4f0f8, roughness: 0.4 });
  const crossM = new THREE.MeshBasicMaterial({ color: 0xff4a5a, toneMapped: false });
  const padM = new THREE.MeshBasicMaterial({ color: 0x5be3a8, transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false });
  const drawPicks = () => {
    for (const g of pickViews) pickRoot.remove(g);
    pickViews.length = 0;
    PK.forEach((p) => {
      const g = new THREE.Group();
      g.position.set(p[0], p[1], p[2]);
      const pad = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 24).rotateX(-Math.PI / 2), padM);
      pad.position.y = 0.03;
      g.add(pad);
      const item = new THREE.Group();
      item.position.y = 0.8;
      if (p[3] === 'med') {
        item.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.3), medM));
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.02), crossM); c1.position.z = 0.16; item.add(c1);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.02), crossM); c2.position.z = 0.16; item.add(c2);
      } else { const gm = buildGun(p[3]); gm.root.scale.setScalar(1.6); gm.root.position.z = 0.2; item.add(gm.root); }
      g.add(item);
      g.visible = !p[4];
      g.userData.item = item;
      pickRoot.add(g);
      pickViews.push(g);
    });
  };
  drawPicks();

  // ------------------------------------------------------------------ placement
  const spawnFor = (id: string, idx: number): { p: THREE.Vector3; yaw: number } => {
    if (M.mode === 'cap') {
      const tm = teamOf(id) ?? 'a', b = BASES[tm];
      const p = new THREE.Vector3(b.x + (tm === 'a' ? 1 : -1) * (1 + (idx % 2) * 1.2), 0, b.z + ((idx % 3) - 1) * 1.8);
      return { p, yaw: tm === 'a' ? -Math.PI / 2 : Math.PI / 2 };
    }
    const s = SPAWNS[(idx * 5) % SPAWNS.length];
    return { p: new THREE.Vector3(s[0], 0, s[1]), yaw: Math.atan2(s[0], s[1]) };
  };
  /** Respawn point: the spawn farthest from enemies (ffa) or my base (cap). */
  const respawnPoint = (id: string): { p: THREE.Vector3; yaw: number } => {
    if (M.mode === 'cap') return spawnFor(id, Math.floor(Math.random() * 6));
    const enemies = [...humanFighters().filter((f) => f.id !== id).map((f) => f.pos), ...[...bots.values()].filter((b) => b.alive && b.id !== id).map((b) => b.pos)];
    let best = 0, bd = -1;
    SPAWNS.forEach((s, i) => {
      const d = Math.min(99, ...enemies.map((e) => Math.hypot(e.x - s[0], e.z - s[1])));
      const v = d + Math.random() * 4;
      if (v > bd) { bd = v; best = i; }
    });
    const s = SPAWNS[best];
    return { p: new THREE.Vector3(s[0], 0, s[1]), yaw: Math.atan2(s[0], s[1]) };
  };
  const slot = (id: string) => { const i = M.players.indexOf(id); return i >= 0 ? i : M.players.length + Math.max(0, M.bots.findIndex((b) => b.id === id)); };
  const putMe = (p: THREE.Vector3, yaw: number) => { player.pos.copy(p); player.yaw = yaw; player.pitch = 0; player.vy = 0; };
  const lobbyPos = () => new THREE.Vector3(-23 + Math.random() * 2, 0, 1 + Math.random() * 3);
  const hideMe = () => { player.pos.set(0, -30, 0); player.avatar.root.position.copy(player.pos); };

  // ------------------------------------------------------------------ phase changes (every client)
  const onMatch = (m: Match) => {
    const prevPhase = lastPhase, newMatch = m.id !== lastMatch;
    M = m;
    syncBots();
    if (m.phase === lastPhase && !newMatch) { drawHud(); return; }
    lastPhase = m.phase; lastMatch = m.id;
    if (m.phase === 'count') {
      resetLoose();
      stakedIn = false;
      ref = newReferee(m);
      res.hidden = true;
      deathCam = null;
      guns.heal(); guns.refill();
      if (meIn()) {
        spect = false;
        const sp = spawnFor(net.myId, slot(net.myId));
        putMe(sp.p, sp.yaw);
        player.frozen = true;
        myGuns = M.mode === 'zone' ? ['pistol'] : WEAPON_IDS.filter((w) => w !== 'launcher');
        guns.select(null);
        if (wallet.canStake && net.uidOf(net.myId)) void join(M);
        else if (M.stake > 0) hud.toast(t('ar.noStake'), false, 4500);
      } else { spect = true; hideMe(); hud.toast(t('ar.watch'), false, 4000); }
      ctx.sfx('ui');
    } else if (m.phase === 'run') {
      elapsed = 0;
      if (meIn() && !spect) { player.frozen = false; if (M.mode !== 'zone') guns.select('smg'); else hud.toast(t('ar.loot'), true, 4000); }
      big.textContent = t('ar.go'); big.className = 'ar-big on'; setTimeout(() => { big.className = 'ar-big'; }, 900);
      ctx.sfx('horn');
    } else if (m.phase === 'end') {
      showResults();
    } else if (m.phase === 'lobby') {
      res.hidden = true;
      spect = false; deathCam = null;
      player.frozen = false;
      myGuns = [...WEAPON_IDS];
      guns.heal(); guns.refill(); guns.select(null);
      if (prevPhase !== 'lobby') putMe(lobbyPos(), -Math.PI / 2);
    }
    drawHud();
  };

  const showResults = () => {
    const r = M.res ?? { win: [], rank: ranking(), pot: 0 };
    const won = r.win.includes(net.myId);
    res.hidden = false;
    res.innerHTML = '';
    const h = document.createElement('h2');
    h.textContent = r.win.length ? (won ? t('ar.youWin') : t('ar.winner', { a: r.win.map(nameOf).join(', ') })) : t('ar.draw');
    res.append(h);
    const ol = document.createElement('ol');
    for (const id of r.rank.slice(0, 8)) {
      const li = document.createElement('li');
      const [k, d] = S.k[id] ?? [0, 0];
      li.className = (id === net.myId ? 'me ' : '') + (r.win.includes(id) ? 'win ' : '') + (teamOf(id) ? (teamOf(id) === 'a' ? 'tmA' : 'tmB') : '');
      li.textContent = `${nameOf(id)} — ${k} / ${d}`;
      ol.append(li);
    }
    res.append(ol);
    const note = document.createElement('p');
    res.append(note);
    player.frozen = true;
    if (!meIn()) return;
    // rewards: tokens by placement (people) or a small bot-match reward
    // signed in + registered: the server pays the pot and the mp.* reward after the players' majority agrees
    const humans = M.players.length;
    const pos = r.rank.filter((id) => !bots.has(id)).indexOf(net.myId);
    if (stakedIn && !reported.has(M.id)) {
      reported.add(M.id);
      const v = ref ? ref.verdict(M.res) : { win: r.win, rank: r.rank, mine: false };
      if (v.mine) console.info('[arena] my count differs from the host result; reporting mine', v, M.res);
      const people = v.rank.filter((id) => M.players.includes(id));
      const uids = (ids: string[]) => ids.filter((id) => M.players.includes(id)).map((id) => net.uidOf(id)).filter(Boolean);
      const match = M.id, stake = M.stake;
      if (stake > 0) note.textContent = t('ar.potWait');
      void wallet.report(match, uids(v.win), uids(people.slice(0, Math.ceil(people.length / 2)))).then((m) => {
        if (stake <= 0 || M.id !== match) return;
        note.textContent = !m ? t('ar.potLater')
          : m.outcome !== 'win' ? t('ar.potRefund')
          : m.paid > 0 ? t('ar.potWon', { n: fmtTok(m.paid) }) : t('ar.potLost', { n: fmtTok(stake) });
      });
    } else if (!stakedIn) {
      // guests (local wallet) as before; signed-in players outside a registered match get the bot rewards
      const src = humans >= 2 && !wallet.signedIn ? (won ? 'mp.win' : pos >= 0 && pos < Math.ceil(humans / 2) ? 'mp.top' : 'mp.play') : won ? 'bot.win' : 'bot.play';
      void wallet.earn(src);
    }
    wallet.track('arena');
    const myK = S.k[net.myId]?.[0] ?? 0;
    if (myK > Save.get('rec.arKills', 0)) Save.set('rec.arKills', myK);
    if (won) {
      Save.set('rec.arWins', Save.get('rec.arWins', 0) + 1);
      ctx.flag('ach.ar.' + M.mode, true);
      ctx.sfx('win');
    }
    if (M.stake > 0 && !stakedIn) note.textContent = t('ar.noStakeShort');
  };

  // ------------------------------------------------------------------ events
  offs.push(ctx.shared.watch('ar.m', (v) => onMatch((v as Match) ?? idle)));
  offs.push(ctx.shared.watch('ar.s', (v) => {
    if (!v) return;
    S = v as Score;
    if (running() && !amHost() && Math.abs(DUR[M.mode] - S.left - elapsed) > 1.5) elapsed = DUR[M.mode] - S.left;
    drawHud();
  }));
  offs.push(ctx.shared.watch('ar.pk', (v) => {
    const prev = PK;
    PK = (v as Pick[]) ?? [];
    PK.forEach((p, i) => {
      if (p[4] && p[3] === 'med' && prev[i]?.[4] !== p[4] && running()) ref?.med(p[4]);
      if (p[4] === net.myId && prev[i]?.[4] !== net.myId) {
        if (p[3] === 'med') { guns.heal(false, 50); ctx.sfx('eat'); }
        else { if (!myGuns.includes(p[3])) myGuns = [...myGuns, p[3]]; guns.ammo[p[3]] = WEAPONS[p[3]].mag; guns.select(p[3]); hud.toast(t('ar.got', { name: t(('wp.' + p[3]) as Key) }), false, 1800); }
      }
    });
    if (PK.length !== pickViews.length || PK.some((p, i) => prev[i]?.[3] !== p[3])) drawPicks();
    else PK.forEach((p, i) => { pickViews[i].visible = !p[4]; });
  }));
  // bots' damage to me
  offs.push(net.onEvent('ar.bh', (d, from) => {
    const h = (d as { h?: [string, number, string, WeaponId][] })?.h;
    if (!Array.isArray(h) || !isHost(from)) return;
    if (running()) ref?.botHits(from, h);
    for (const [id, dmg, by, w] of h) {
      if (id !== net.myId || !running() || !meIn() || !foes(net.myId, by) || typeof dmg !== 'number') continue;
      const ok = guns.guard.take(by, id, w, dmg);
      if (ok <= 0) continue;
      const src = bots.get(by)?.pos;
      guns.hurt(ok, by, w, src);
      const k = Gunplay.knockOf(w, ok);
      if (src && k > 0.05 && !guns.dead) { const l = Math.hypot(player.pos.x - src.x, player.pos.z - src.z) || 1; player.push(((player.pos.x - src.x) / l) * k, k > 2.5 ? 1.2 : 0, ((player.pos.z - src.z) / l) * k); }
    }
  }));
  // bot snapshots (non-hosts)
  offs.push(net.onEvent('ar.b', (d, from) => {
    if (from === net.myId) return;
    const b = (d as { b?: (number | string)[][] })?.b;
    if (Array.isArray(b)) for (const a of b) bots.get(String(a[0]))?.applySnap(a);
  }));
  // kill feed for everybody; the host also counts
  offs.push(net.onEvent('gun.ko', (d, from) => {
    const e = d as { v: string; by: string; w: WeaponId };
    if (!e?.v || M.phase !== 'run') return;
    ref?.ko(e.v, e.by, e.w, from);
    hud.toast(e.by === 'zone' ? t('ar.koZone', { a: nameOf(e.v) }) : e.v === e.by ? t('gp.koSelf', { a: nameOf(e.v) }) : t('gp.ko', { a: nameOf(e.by), b: nameOf(e.v) }));
    if (e.by === net.myId && e.v !== net.myId) ctx.sfx('kill');
    if (!amHost()) return;
    const k = { ...S.k };
    if (e.by !== e.v && e.by !== 'zone' && foes(e.by, e.v)) k[e.by] = [(k[e.by]?.[0] ?? 0) + 1, k[e.by]?.[1] ?? 0];
    k[e.v] = [k[e.v]?.[0] ?? 0, (k[e.v]?.[1] ?? 0) + 1];
    S = { ...S, k, dead: M.mode === 'zone' && !S.dead.includes(e.v) ? [...S.dead, e.v] : S.dead };
    ctx.shared.set('ar.s', S);
  }));
  // every client's referee counts every hit on people
  offs.push(net.onEvent('gun.hit', (d, from) => { if (running() && M.players.includes(from)) ref?.hits(from, Gunplay.hitsOf(d)); }));
  // players' hits on bots (host applies)
  offs.push(net.onEvent('gun.hit', (d, from) => {
    if (!amHost() || !running()) return;
    for (const [id, dmg, w, , dx, dz] of Gunplay.hitsOf(d)) {
      const b = bots.get(id);
      if (!b || !foes(from, id)) continue;
      const src = from === net.myId ? player.pos : net.others('arena').find((r) => r.id === from)?.root.position;
      const kx = dx || (src ? b.pos.x - src.x : 0), kz = dz || (src ? b.pos.z - src.z : 0);
      b.knock(kx, kz, Gunplay.knockOf(w, dmg));
      b.damage(Math.min(dmg, 250), from, w, botHost);
    }
  }));
  offs.push(net.onEvent('ar.in', (_d, from) => {
    if (!amHost() || S.pot.includes(from)) return;
    S = { ...S, pot: [...S.pot, from] };
    ctx.shared.set('ar.s', S);
  }));
  offs.push(net.onEvent('ar.take', (d, from) => {
    if (!amHost()) return;
    const i = (d as { i?: number })?.i;
    if (typeof i === 'number' && PK[i] && !PK[i][4]) takePick(i, from);
  }));
  offs.push(ctx.shared.watch('ar.tp', (v) => { TP = (v as Record<string, 'a' | 'b'>) ?? {}; redrawLobby?.(); }));
  offs.push(net.onEvent('ar.tm', (d, from) => {
    if (!amHost()) return;
    const tm = (d as { t?: string })?.t;
    const next = { ...TP };
    for (const id of Object.keys(next)) if (!net.playersIn('arena').includes(id)) delete next[id];
    if (tm === 'a' || tm === 'b') next[from] = tm; else delete next[from];
    ctx.shared.set('ar.tp', next);
  }));
  // my saved wish goes to the host on arrival (the host may have changed since)
  { const mine = Save.get<string>('arenaTeam', ''); if (mine) setTimeout(() => { if (!disposed) net.event('ar.tm', { t: mine }); }, 1200); }
  offs.push(net.onEvent('ar.go', (d, from) => { if (amHost() && M.phase === 'lobby') void startMatch(d as GoOpts, from); }));
  offs.push(net.onEvent('ar.up', () => { /* respawned: nothing to do, positions come with poses */ }));

  // ------------------------------------------------------------------ crates, barrels and loose props
  const brHp = L.breakables.map((b) => (b.kind === 'crate' ? CRATE_HP : BARREL_HP));
  let broken: number[] = ctx.shared.get<number[]>('ar.br', []);
  const barrelBack = new Map<number, number>(); // host: barrels come back in ffa / capture
  const applyBroken = (list: number[], fx: boolean) => {
    L.breakables.forEach((b, i) => {
      const off = list.includes(i);
      if (off === !!b.box.off) return;
      b.box.off = off;
      b.mesh.visible = !off;
      if (off && fx && b.kind === 'crate') {
        guns.phys.chip(b.at, UP, 18, 0x8a6a48, 4.5, 0.1, 3.5);
        guns.phys.chip(b.at, UP, 10, 0x6a5038, 3, 0.05, 2.5);
        if (b.at.distanceTo(player.pos) < 40) ctx.sfx('crate');
      }
    });
  };
  applyBroken(broken, false);
  /** host: damage a crate / barrel; breaking it is shared, a barrel also explodes for everyone */
  const breakHit = (i: number, dmg: number, by: string) => {
    const b = L.breakables[i];
    if (!b || typeof dmg !== 'number' || broken.includes(i)) return;
    brHp[i] -= Math.min(dmg, 250);
    if (brHp[i] > 0) return;
    broken = [...broken, i];
    ctx.shared.set('ar.br', broken);
    if (b.kind === 'barrel') { net.event('ar.bx', { i, by }); if (M.mode !== 'zone') barrelBack.set(i, 40); }
  };
  const resetBreakables = () => {
    L.breakables.forEach((b, i) => { brHp[i] = b.kind === 'crate' ? CRATE_HP : BARREL_HP; });
    broken = [];
    barrelBack.clear();
    ctx.shared.set('ar.br', broken);
  };
  offs.push(ctx.shared.watch('ar.br', (v) => { broken = (v as number[]) ?? []; applyBroken(broken, true); }));
  offs.push(net.onEvent('ar.ph', (d, from) => {
    if (!amHost() || !running()) return;
    const h = (d as { h?: [number, number][] })?.h;
    if (Array.isArray(h)) for (const x of h) if (Array.isArray(x)) breakHit(Number(x[0]), Number(x[1]), from);
  }));
  const tmpV = new THREE.Vector3();
  offs.push(net.onEvent('ar.bx', (d, from) => {
    if (!isHost(from)) return;
    const e = d as { i?: number; by?: string };
    const b = typeof e?.i === 'number' ? L.breakables[e.i] : undefined;
    if (!b) return;
    const by = String(e.by ?? 'zone');
    const p = b.at.clone().setY(0.6);
    b.mesh.visible = false;
    b.box.off = true;
    guns.fx.boom(p, BARREL_R);
    ctx.sfx('boom');
    guns.explode(p, BARREL_R, false);
    guns.phys.chip(p, UP, 10, 0xc22a2a, 7, 0.07, 3);
    if (running() && meIn() && !guns.dead) {
      const dd = player.eye(tmpV).distanceTo(p);
      if (dd < BARREL_R) guns.hurt(BARREL_DMG * (1 - (dd / BARREL_R) * 0.75), by, 'launcher', p);
    }
    if (!amHost() || !running()) return;
    for (const bt of bots.values()) {
      if (!bt.alive) continue;
      const dd = tmpV.set(bt.pos.x, bt.pos.y + 0.9, bt.pos.z).distanceTo(p);
      if (dd >= BARREL_R) continue;
      bt.knock(bt.pos.x - p.x, bt.pos.z - p.z, 9 * (1 - dd / BARREL_R));
      bt.damage(BARREL_DMG * (1 - (dd / BARREL_R) * 0.75), by, 'launcher', botHost);
    }
    // chain reaction: neighbours go off a moment later
    L.breakables.forEach((o, j) => {
      if (j === e.i || o.box.off) return;
      const dd = o.at.distanceTo(p);
      if (dd < BARREL_R + 0.6) setTimeout(() => { if (!disposed && running()) breakHit(j, o.kind === 'barrel' ? 250 : 90 * (1 - dd / (BARREL_R + 0.6)) + 40, by); }, 160 + dd * 70);
    });
  }));
  const looseBodies = L.loose.map((l) => guns.phys.addBody(l.obj, l.h, l.r, l.mass));
  const resetLoose = () => { for (const b of looseBodies) { b.obj.position.copy(b.home); b.obj.quaternion.copy(b.homeQ); b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.rest = true; } };
  const lastFeet = new Map<string, THREE.Vector3>();
  /** walking into a cone or a bucket kicks it */
  const bumpLoose = (id: string, feet: THREE.Vector3, dt: number) => {
    const last = lastFeet.get(id) ?? feet.clone();
    const vx = (feet.x - last.x) / Math.max(dt, 1e-3), vz = (feet.z - last.z) / Math.max(dt, 1e-3);
    lastFeet.set(id, last.copy(feet));
    if (vx * vx + vz * vz < 0.5 || vx * vx + vz * vz > 200) return;
    for (const b of looseBodies) {
      const o = b.obj.position;
      if (Math.abs(o.y - feet.y) > 1.2) continue;
      const dx = o.x - feet.x, dz = o.z - feet.z, rr = b.r + 0.32;
      if (dx * dx + dz * dz > rr * rr) continue;
      const l = Math.hypot(dx, dz) || 1;
      guns.phys.push(b, tmpV.set((dx / l) * 1.5 + vx * 0.9, 1.2, (dz / l) * 1.5 + vz * 0.9), 0.6);
    }
  };

  // ------------------------------------------------------------------ host: match flow
  interface GoOpts { mode: Mode; size: number; stake: number; bots: boolean }
  const pickTimers = new Map<number, number>();
  const takePick = (i: number, by: string) => {
    PK = PK.map((p, j) => (j === i ? [p[0], p[1], p[2], p[3], by] : p)) as Pick[];
    ctx.shared.set('ar.pk', PK);
    const b = bots.get(by);
    if (b) { if (PK[i][3] === 'med') b.hp = Math.min(100, b.hp + 50); else b.give(PK[i][3] as WeaponId); }
    if (M.mode !== 'zone') pickTimers.set(i, 25);
  };
  const startMatch = async (o: GoOpts, from: string) => {
    const mode: Mode = (['ffa', 'zone', 'cap'] as Mode[]).includes(o?.mode) ? o.mode : 'ffa';
    const humans = [...net.playersIn('arena')].sort().slice(0, mode === 'cap' ? 6 : 8);
    const size = mode === 'cap' ? (o.size === 3 ? 3 : 2) : 0;
    let nb = 0;
    if (mode === 'cap') nb = Math.max(0, size * 2 - humans.length);
    else if (o.bots) nb = Math.max(0, (mode === 'zone' ? 6 : 4) - humans.length);
    if (humans.length + nb < 2) { net.event('ar.msg', { k: 'ar.needMore', to: from }); return; }
    const team: Record<string, 'a' | 'b'> = {};
    const teamsForBots: ('a' | 'b')[] = [];
    if (mode === 'cap') {
      // wishes first (a full team sends the rest to the other side), then the others even the teams out
      const cnt = { a: 0, b: 0 };
      const free: string[] = [];
      for (const id of humans) {
        const w = TP[id];
        if (w && cnt[w] < size) { team[id] = w; cnt[w]++; } else free.push(id);
      }
      for (const id of free) { const tm = cnt.a <= cnt.b ? 'a' : 'b'; team[id] = tm; cnt[tm]++; }
      let a = cnt.a, b = cnt.b;
      for (let i = 0; i < nb; i++) { const tm = a <= b ? 'a' : 'b'; teamsForBots.push(tm); if (tm === 'a') a++; else b++; }
    }
    const seed = Math.floor(Math.random() * 1000);
    const defs = makeBotDefs(nb, seed, mode === 'cap' ? teamsForBots : undefined, mode === 'zone' ? 'pistol' : undefined);
    defs.forEach((d) => { if (d.team) team[d.id] = d.team; });
    const stake = STAKES.includes(o.stake) ? o.stake : 0;
    const id = `ar-${Date.now().toString(36)}-${seed}`;
    const zone: [number, number] = [Math.round((Math.random() - 0.5) * 16), Math.round((Math.random() - 0.5) * 10)];
    S = { left: DUR[mode], k: {}, ts: { a: 0, b: 0 }, own: '', dead: [], pot: [] };
    ctx.shared.set('ar.s', S);
    resetBreakables();
    // pickups
    const pk: Pick[] = [];
    if (mode === 'zone') {
      const kinds: (WeaponId | 'med')[] = ['smg', 'shotgun', 'rifle', 'smg', 'shotgun', 'launcher', 'rifle', 'smg', 'med', 'med', 'med', 'shotgun', 'med', 'smg'];
      PICK_SPOTS.slice(0, kinds.length).forEach((s, i) => pk.push([s[0], s[2], s[1], kinds[(i + seed) % kinds.length], '']));
    } else pk.push([-18, 0.3, 0, 'med', ''], [18, 0.3, 0, 'med', ''], [0, 1.5, -15, 'med', ''], [0, 1.5, 15, 'med', '']);
    PK = pk;
    ctx.shared.set('ar.pk', PK);
    pickTimers.clear();
    phaseT = 0;
    ctx.shared.set('ar.m', { id, mode, phase: 'count', size, stake, bots: defs, players: humans, host: net.myId, team, zone, dur: DUR[mode] } satisfies Match);
    // place bots
    M = ctx.shared.get<Match>('ar.m', M);
    syncBots();
    for (const b of bots.values()) { const sp = spawnFor(b.id, slot(b.id)); b.revive(sp.p, sp.yaw); }
  };
  const finish = () => {
    const rank = ranking();
    let win: string[] = [];
    if (M.mode === 'cap') {
      if (S.ts.a !== S.ts.b) { const tw = S.ts.a > S.ts.b ? 'a' : 'b'; win = Object.keys(M.team).filter((id) => M.team[id] === tw); }
    } else if (M.mode === 'zone') win = rank.slice(0, 1);
    else {
      const top = S.k[rank[0]]?.[0] ?? 0;
      if (top > 0) win = rank.filter((id) => (S.k[id]?.[0] ?? 0) === top);
    }
    let pot = 0;
    if (M.stake > 0) {
      const inPot = win.filter((id) => S.pot.includes(id) && !bots.has(id));
      pot = inPot.length ? Math.floor((M.stake * S.pot.length) / inPot.length) : 0; // shown only: the server pays
    }
    phaseT = 0;
    ctx.shared.set('ar.m', { ...M, phase: 'end', res: { win, rank, pot } } satisfies Match);
  };
  let sT = 0, bT = 0, capT = 0;
  const hostTick = (dt: number) => {
    phaseT += dt;
    if (M.phase === 'count' && phaseT > COUNT) { phaseT = 0; ctx.shared.set('ar.m', { ...M, phase: 'run' }); return; }
    if (M.phase === 'end' && phaseT > END_T) { phaseT = 0; ctx.shared.set('ar.m', { ...idle, id: M.id, phase: 'lobby' }); return; }
    bT -= dt;
    if (bots.size && bT <= 0 && M.phase !== 'lobby') { bT = 0.2; net.event('ar.b', { b: [...bots.values()].map((b) => b.snap()) }); }
    if (M.phase !== 'run') return;
    // bots
    const humans = humanFighters();
    for (const b of bots.values()) {
      if (!b.alive) {
        if (b.respawnT > 0 && (b.respawnT -= dt) <= 0) { const sp = respawnPoint(b.id); b.revive(sp.p, sp.yaw); }
        continue;
      }
      const fs: Fighter[] = [...humans.filter((h) => foes(b.id, h.id)), ...[...bots.values()].filter((o) => o.alive && foes(b.id, o.id)).map((o) => ({ id: o.id, pos: o.pos, team: o.team, moving: true }))];
      b.sim(dt, { ...botHost, hitHuman: (id, dmg, by, w) => { const o = bots.get(id); if (o) o.damage(dmg, by, w, botHost); else botHost.hitHuman(id, dmg, by, w); } }, fs);
      if (M.mode === 'zone') {
        const r = zoneR(elapsed);
        if (Math.hypot(b.pos.x - M.zone[0], b.pos.z - M.zone[1]) > r) b.damage((elapsed > 100 ? 12 : 6) * dt, 'zone', 'pistol', botHost);
      }
      // bots pick things up too
      PK.forEach((p, i) => { if (!p[4] && Math.hypot(p[0] - b.pos.x, p[2] - b.pos.z) < 1.1 && Math.abs(p[1] - b.pos.y) < 1 && (p[3] === 'med' ? b.hp < 70 : b.w === 'pistol')) takePick(i, b.id); });
    }
    bhT -= dt;
    if (pendingBH.size && bhT <= 0) { bhT = 0.2; net.event('ar.bh', { h: [...pendingBH].map(([id, [d, by, w]]) => [id, Math.round(d), by, w]) }); pendingBH.clear(); }
    for (const [i, tm] of barrelBack) {
      const n = tm - dt, at = L.breakables[i].at;
      if (n > 0) { barrelBack.set(i, n); continue; }
      if (humans.some((f) => Math.hypot(f.pos.x - at.x, f.pos.z - at.z) < 1.6) || [...bots.values()].some((b) => b.alive && Math.hypot(b.pos.x - at.x, b.pos.z - at.z) < 1.6)) continue;
      barrelBack.delete(i);
      brHp[i] = BARREL_HP;
      broken = broken.filter((x) => x !== i);
      ctx.shared.set('ar.br', broken);
    }
    for (const [i, tm] of pickTimers) { const n = tm - dt; if (n <= 0) { pickTimers.delete(i); PK = PK.map((p, j) => (j === i ? [p[0], p[1], p[2], p[3], ''] : p)) as Pick[]; ctx.shared.set('ar.pk', PK); } else pickTimers.set(i, n); }
    // capture point
    let changed = false;
    if (M.mode === 'cap' && (capT -= dt) <= 0) {
      capT = 0.5;
      const on = new Set<string>();
      for (const f of humans) if (Math.hypot(f.pos.x, f.pos.z) < CAP_R && f.pos.y < 1 && f.pos.y > -1 && f.team) on.add(f.team);
      for (const b of bots.values()) if (b.alive && Math.hypot(b.pos.x, b.pos.z) < CAP_R && b.team) on.add(b.team);
      const own = on.size === 1 ? [...on][0] : on.size ? 'x' : '';
      const ts = { ...S.ts };
      if (own === 'a' || own === 'b') ts[own] = Math.min(CAP_GOAL, ts[own] + 1);
      if (own !== S.own || ts.a !== S.ts.a || ts.b !== S.ts.b) { S = { ...S, ts, own }; changed = true; }
    }
    // clock
    const left = Math.max(0, Math.ceil(DUR[M.mode] - elapsed));
    if (left !== S.left) { S = { ...S, left }; changed = true; }
    sT -= dt;
    if (changed && sT <= 0) { sT = 0.45; ctx.shared.set('ar.s', S); }
    // end conditions
    const all = [...M.players, ...M.bots.map((b) => b.id)];
    const top = Math.max(0, ...Object.values(S.k).map((v) => v[0]));
    if (left <= 0
      || (M.mode === 'ffa' && top >= FFA_KILLS)
      || (M.mode === 'cap' && (S.ts.a >= CAP_GOAL || S.ts.b >= CAP_GOAL))
      || (M.mode === 'zone' && all.filter((id) => !S.dead.includes(id)).length <= 1)
      || M.players.every((id) => !net.playersIn('arena').includes(id))) {
      ctx.shared.set('ar.s', S);
      finish();
    }
  };
  offs.push(net.onEvent('ar.msg', (d) => {
    const m = d as { k?: string; to?: string };
    if (m?.k && (!m.to || m.to === net.myId)) hud.toast(t(m.k as Key), false, 4000);
  }));

  // ------------------------------------------------------------------ lobby terminal
  const lobbyPanel = () => {
    const last = Save.get<{ mode: Mode; size: number; stake: number; bots: boolean }>('arena', { mode: 'ffa', size: 2, stake: 0, bots: true });
    const o = { ...last };
    ctx.openPanel((close) => {
      const p = document.createElement('div');
      p.className = 'panel ar-lobby';
      const draw = () => {
        const n = net.playersIn('arena').length;
        p.innerHTML = '';
        const hd = document.createElement('div');
        hd.className = 'shop-hd';
        hd.innerHTML = `<h2 style="color:#5be3a8">🎯 ${t('ar.title')}</h2><div class="shop-bal">${fmtTok(wallet.bal)}</div>`;
        p.append(hd);
        const sub = document.createElement('p');
        sub.className = 'hint';
        sub.textContent = t('ar.here', { n });
        p.append(sub);
        const modes = document.createElement('div');
        modes.className = 'ar-modes';
        for (const m of ['ffa', 'zone', 'cap'] as Mode[]) {
          const b = document.createElement('button');
          b.className = 'shop-item ar-mode';
          b.setAttribute('aria-pressed', String(o.mode === m));
          b.innerHTML = `<span class="shop-ic">${MODE_ICON[m]}</span><span class="shop-it"></span><small></small>`;
          (b.children[1] as HTMLElement).textContent = t(('ar.m.' + m) as Key);
          (b.children[2] as HTMLElement).textContent = t(('ar.d.' + m) as Key);
          b.onclick = () => { o.mode = m; ctx.sfx('ui'); draw(); };
          modes.append(b);
        }
        p.append(modes);
        const row = (label: string, opts: [string, boolean, () => void, boolean?][]) => {
          const r = document.createElement('div');
          r.className = 'ar-row';
          const l = document.createElement('label');
          l.textContent = label;
          const seg = document.createElement('div');
          seg.className = 'seg';
          for (const [txt, on, fn, dis] of opts) {
            const b = document.createElement('button');
            b.textContent = txt;
            b.setAttribute('aria-pressed', String(on));
            b.disabled = !!dis;
            b.onclick = () => { fn(); ctx.sfx('ui'); draw(); };
            seg.append(b);
          }
          r.append(l, seg);
          p.append(r);
        };
        if (o.mode === 'cap') {
          row(t('ar.size'), [['2 × 2', o.size === 2, () => { o.size = 2; }], ['3 × 3', o.size === 3, () => { o.size = 3; }]]);
          // team choice: every player picks their own side, everyone sees the line-up
          const mine = TP[net.myId] ?? '';
          const pick = (tm: '' | 'a' | 'b') => () => { Save.set('arenaTeam', tm); TP = { ...TP }; if (tm) TP[net.myId] = tm; else delete TP[net.myId]; net.event('ar.tm', { t: tm }); };
          row(t('ar.team'), [[t('ar.teamA'), mine === 'a', pick('a')], [t('ar.teamAny'), !mine, pick('')], [t('ar.teamB'), mine === 'b', pick('b')]]);
          const here = net.playersIn('arena');
          const cols = document.createElement('div');
          cols.className = 'ar-teams';
          for (const tm of ['a', '', 'b'] as const) {
            const c = document.createElement('div');
            c.className = 'ar-tcol ' + (tm === 'a' ? 'tmA' : tm === 'b' ? 'tmB' : 'tmN');
            const h = document.createElement('b');
            h.textContent = tm === 'a' ? t('ar.teamA') : tm === 'b' ? t('ar.teamB') : t('ar.teamAny');
            c.append(h);
            for (const id of here.filter((x) => (TP[x] ?? '') === tm)) {
              const li = document.createElement('span');
              li.textContent = net.nameOf(id) + (id === net.myId ? ` (${t('ar.you')})` : '');
              c.append(li);
            }
            cols.append(c);
          }
          p.append(cols);
          const full = (['a', 'b'] as const).find((tm) => here.filter((x) => TP[x] === tm).length > o.size);
          if (full) { const w = document.createElement('p'); w.className = 'hint'; w.textContent = t('ar.teamFull', { n: o.size }); p.append(w); }
        }
        else row(t('ar.bots'), [[t('ar.botsOn'), o.bots, () => { o.bots = true; }], [t('ar.botsOff'), !o.bots, () => { o.bots = false; }]]);
        row(t('ar.stake'), STAKES.map((s) => [s ? fmtTok(s) : t('ar.noBet'), o.stake === s, () => { o.stake = s; }, s > 0 && (!wallet.canStake || wallet.bal < s)] as [string, boolean, () => void, boolean]));
        const note = document.createElement('p');
        note.className = 'hint';
        note.textContent = !wallet.signedIn ? t('ar.guestNote') : o.stake ? t('ar.stakeNote', { n: fmtTok(o.stake) }) : t('ar.freeNote');
        p.append(note);
        const act = document.createElement('div');
        act.className = 'row';
        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = t('ar.start');
        go.disabled = M.phase !== 'lobby';
        go.onclick = () => { Save.set('arena', o); ctx.sfx('ui'); net.event('ar.go', o); close(); };
        const back = document.createElement('button');
        back.className = 'btn ghost small';
        back.textContent = t('ar.close');
        back.onclick = () => { ctx.sfx('ui'); close(); };
        act.append(back);
        if (net.online && net.roster.length > net.playersIn('arena').length) {
          const call = document.createElement('button');
          call.className = 'btn ghost small';
          call.textContent = t('ar.call');
          call.onclick = () => {
            ctx.sfx('ui');
            const n = ctx.events.call(t('ar.title'), 'arena', { x: -23, z: 2.5, yaw: -Math.PI / 2 });
            ctx.hud.toast(t('ar.called', { n }));
          };
          act.append(call);
        }
        act.append(go);
        p.append(act);
      };
      draw();
      redrawLobby = () => { if (p.isConnected) draw(); else redrawLobby = null; };
      return p;
    });
  };

  // ------------------------------------------------------------------ the world
  const weaponsShop = shopSpots().find((s) => s.id === 'weapons');
  const world: World = {
    id: 'arena',
    root,
    collision: C,
    spawn: { x: -23, z: 2.5, yaw: -Math.PI / 2 },
    env: { background: 0x8a7aa8, fog: { color: 0x8a7aa8, density: 0.0075 }, envIntensity: 0.55, grade: 'city' },
    get music() { return running() ? 'fight' : 'city'; },
    get customControl() { return spect || !!deathCam; },
    interactables: [
      { id: 'ar.kiosk', label: 'ar.kiosk', at: KIOSK.clone().setY(1.1), radius: 2.2, enabled: () => M.phase === 'lobby', use: () => lobbyPanel() },
      {
        id: 'ar.exit', label: 'ar.exit', at: EXIT.clone().setY(1.2), radius: 2.2, enabled: () => !running() || !meIn(), use: () => {
          ctx.sfx('door');
          const s = weaponsShop;
          ctx.goTo('city', s ? { x: s.door.x + s.n.x * 3, z: s.door.z + s.n.z * 3, yaw: Math.atan2(s.n.x, s.n.z) } : undefined);
        },
      },
    ],
    dev: {
      'Матч: на время с ботами': () => net.event('ar.go', { mode: 'ffa', size: 2, stake: 0, bots: true }),
      'Матч: последний на районе': () => net.event('ar.go', { mode: 'zone', size: 2, stake: 0, bots: true }),
      'Матч: захват 2×2': () => net.event('ar.go', { mode: 'cap', size: 2, stake: 0, bots: true }),
      'Матч: захват 3×3': () => net.event('ar.go', { mode: 'cap', size: 3, stake: 0, bots: true }),
      'Закончить матч': () => { if (amHost() && running()) finish(); },
      'Судья: мой счёт vs хост': () => {
        if (!ref) return;
        const host = M.res ?? { win: [], rank: ranking() };
        const own = ref.own();
        console.info('[arena] referee', JSON.stringify({ own, host, agrees: ref.agrees(host.win), forced: ref.forced, ts: [ref.ts, S.ts], kills: Object.fromEntries([...M.players, ...M.bots.map((b) => b.id)].map((id) => [id, [ref!.kills(id), S.k[id]?.[0] ?? 0]])) }));
        hud.toast(`${t('ar.refCheck')}: ${ref.agrees(host.win) ? '✓' : '✗'}`, false, 3000);
      },
    },
    update(dt, time) {
      lastUpd = performance.now();
      const host = amHost();
      if (running()) { ref?.step(dt); const was = truce(); elapsed += dt; if (was && !truce() && meIn() && !guns.dead && !guns.cur) { guns.select(myGuns[myGuns.length - 1]); ctx.sfx('horn'); } }
      if (host) hostTick(dt);
      for (const b of bots.values()) { b.view(dt, host); if (b.alive) bumpLoose(b.id, b.pos, dt); }
      if (!spect && !deathCam) bumpLoose(net.myId, player.pos, dt);
      for (const r of net.others('arena')) bumpLoose(r.id, r.root.position, dt);
      guns.update(dt);
      brT -= dt;
      if (brPending.size && brT <= 0) { brT = 0.15; net.event('ar.ph', { h: [...brPending].map(([i, v]) => [i, Math.round(v)]) }); brPending.clear(); }
      L.fans.forEach((f, i) => { f.rotation.y = time * (6 + i); });
      // pickups spin; touch to take (ask the host)
      pickViews.forEach((g, i) => {
        const it = g.userData.item as THREE.Object3D;
        it.rotation.y = time * 1.6 + i;
        it.position.y = 0.8 + Math.sin(time * 2 + i) * 0.08;
        const p = PK[i];
        if (p && !p[4] && running() && meIn() && !guns.dead && Math.hypot(p[0] - player.pos.x, p[2] - player.pos.z) < 1.1 && Math.abs(p[1] - player.pos.y) < 1.2) {
          const lastT = (g.userData.ask as number) ?? 0;
          const want = p[3] === 'med' ? guns.hp < guns.maxHp : !myGuns.includes(p[3]) || guns.ammo[p[3]] < WEAPONS[p[3]].mag;
          if (want && time - lastT > 0.6) { g.userData.ask = time; net.event('ar.take', { i }); }
        }
      });
      // zone
      zoneMesh.visible = M.mode === 'zone' && (running() || M.phase === 'count');
      if (zoneMesh.visible) {
        const r = Math.max(0.05, zoneR(elapsed));
        zoneMesh.position.set(M.zone[0], 5, M.zone[1]);
        zoneMesh.scale.set(r, 1, r);
        zoneM.opacity = 0.16 + Math.sin(time * 3) * 0.05;
        if (running() && meIn() && !guns.dead && !spect) {
          const out = Math.hypot(player.pos.x - M.zone[0], player.pos.z - M.zone[1]) > r;
          el.classList.toggle('outzone', out);
          if (out) {
            zoneAcc += (elapsed > 100 ? 12 : 6) * dt;
            if (zoneAcc >= 3) { guns.hurt(Math.floor(zoneAcc), 'zone', 'pistol'); zoneAcc -= Math.floor(zoneAcc); }
          }
        } else el.classList.remove('outzone');
      } else el.classList.remove('outzone');
      // capture point
      const capOn = M.mode === 'cap' && M.phase !== 'lobby';
      capRing.visible = beam.visible = capOn;
      if (capOn) {
        const c = S.own === 'a' ? 0x4aa8ff : S.own === 'b' ? 0xff5a6a : S.own === 'x' ? 0xffd24a : 0xffffff;
        capM.color.setHex(c); beamM.color.setHex(c);
        beamM.opacity = 0.1 + (S.own ? 0.08 + Math.sin(time * 6) * 0.04 : 0);
      }
      // death camera / spectating
      const cam = ctx.engine.camera;
      if (deathCam) {
        deathCam.t += dt;
        if (!deathCam.hid) { deathCam.hid = true; hideMe(); }
        const a = deathCam.t * 0.4;
        cam.position.set(deathCam.at.x + Math.sin(a) * 6, 4 + deathCam.t * 1.5, deathCam.at.z + Math.cos(a) * 6);
        cam.lookAt(deathCam.at.x, 0.8, deathCam.at.z);
        if (M.mode !== 'zone' && running() && deathCam.t > 3) {
          deathCam = null;
          const sp = respawnPoint(net.myId);
          putMe(sp.p, sp.yaw);
          guns.heal(); guns.refill();
          player.frozen = false;
          net.event('ar.up', {});
        } else if (M.mode === 'zone' && deathCam.t > 3) { deathCam = null; spect = true; }
      } else if (spect) {
        const a = time * 0.08;
        cam.position.set(Math.sin(a) * 40, 26, Math.cos(a) * 30);
        cam.lookAt(M.mode === 'zone' ? M.zone[0] : 0, 0, M.mode === 'zone' ? M.zone[1] : 0);
      }
      // countdown
      if (M.phase === 'count' && host) {
        const n = Math.ceil(COUNT - phaseT);
        if (n !== (world as { _n?: number })._n) { (world as { _n?: number })._n = n; net.event('ar.n', { n }); }
      }
      hudT -= dt;
      if (hudT <= 0) { hudT = 0.5; drawHud(); }
    },
    dispose() {
      disposed = true;
      offs.forEach((f) => f());
      guns.dispose();
      for (const b of bots.values()) b.dispose();
      bots.clear();
      el.remove();
      player.frozen = false;
      // leaving mid-match: tell the others through the kill feed? no: the host notices by roster
      if (amHost() && net.playersIn('arena').filter((id) => id !== net.myId).length === 0 && M.phase !== 'lobby') ctx.shared.set('ar.m', { ...idle, phase: 'lobby' });
    },
  };
  // a hidden tab gets no frames: keep the match (clock, bots) going from a timer while I'm the arena host
  let lastUpd = performance.now();
  const bg = setInterval(() => {
    const gap = (performance.now() - lastUpd) / 1000;
    if (gap < 0.6 || !amHost()) return;
    lastUpd = performance.now();
    const dt = Math.min(gap, 1.2);
    if (running()) elapsed += dt;
    for (let k = 0; k < Math.ceil(dt / 0.1); k++) hostTick(dt / Math.ceil(dt / 0.1));
  }, 500);
  offs.push(() => clearInterval(bg));
  offs.push(net.onEvent('ar.n', (d) => {
    const n = (d as { n?: number })?.n ?? 0;
    if (M.phase !== 'count' || n <= 0) return;
    big.textContent = String(n);
    big.className = 'ar-big on';
    ctx.sfx('blip');
  }));
  // joining while a match is on: watch
  if (M.phase !== 'lobby' && !meIn()) { spect = M.phase === 'run' || M.phase === 'count'; if (spect) setTimeout(() => { if (!disposed) hideMe(); }, 50); }
  syncBots();
  onMatch(M);
  drawHud();
  void UP;
  Object.assign(world, { dbg: { get M() { return M; }, get S() { return S; }, get PK() { return PK; }, bots, guns } });
  return world;
};

export default factory;
