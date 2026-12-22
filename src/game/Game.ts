/**
 * Orchestrates the session: current world, player, mini-games, interaction,
 * multiplayer glue and HUD. Content modules only see `WorldContext`.
 */
import * as THREE from 'three';
import { Audio, type SfxName } from '@/engine/Audio';
import { disposeTree } from '@/engine/build';
import { Music, type MusicMood } from '@/engine/Music';
import type { Engine } from '@/engine/Engine';
import type { Action, Input } from '@/engine/Input';
import { bindName } from '@/engine/Keys';
import { Save } from '@/engine/Save';
import { t } from '@/i18n';
import { NetSession } from '@/net/NetSession';
import type { Pose } from '@/net/protocol';
import type { Hud } from '@/ui/Hud';
import { PLANNED, WORLDS } from '@/worlds';
import type { Emote } from './Avatar';
import { Player } from './Player';
import { ITEMS, Items, type ItemId } from './items';
import { Credit } from './credit';
import { giveTape, setTapeShare, type TapeId } from './tapes';
import type { Interactable, Minigame, World, WorldContext } from './types';
import { applyCycle } from './cycle';
import { Keeper, setKeeper } from './keeper';
import { fmtTok } from './economy';
import { Wallet } from './wallet';
import { Pets, cleanPetName, petToStr, type PetOwner, type PetStyle } from './pet';
import type { PetId } from './economy';
import { Social } from './social';
import { Events } from './events';
import { Session } from './session';

export class Game {
  readonly player: Player;
  private readonly keeper: Keeper;
  readonly ctx: WorldContext;
  readonly pets: Pets;
  readonly social: Social;
  readonly credit: Credit;
  readonly events: Events;
  private myPet = Save.get('pet', '');
  private petStyles = Save.get<Partial<Record<PetId, PetStyle>>>('petStyle', {});
  private petStr = '';
  private petSend = 0;
  world: World | null = null;
  private minigame: Minigame | null = null;
  private noLockBefore = false;
  /** A mouse-driven minigame runs: keep the cursor free. */
  get freeMouse(): boolean { return !!this.minigame?.freeMouse; }
  private focus: Interactable | null = null;
  private switching = false;
  overlay = false; // chat / wheel open
  running = false;
  /** Set by main: open the character screen (wardrobe interactables). */
  onWardrobe: () => void = () => {};
  /** Set by main: show a modal panel (shops). */
  onPanel: (build: (close: () => void) => HTMLElement, onClose?: () => void) => void = () => {};

  constructor(readonly engine: Engine, readonly input: Input, readonly hud: Hud, readonly net: NetSession) {
    this.player = new Player(engine, input);
    this.pets = new Pets(engine.scene);
    net.me.pet = this.petStr = petToStr(this.myPet, this.petStyle(this.myPet));
    this.keeper = setKeeper(new Keeper(engine, input, this.player, hud));
    Music.resolve = () => this.musicMood();
    const sfx = (n: SfxName) => Audio.sfx(n);
    this.ctx = {
      engine, input, hud, player: this.player, shared: net, net, sfx,
      goTo: (w, sp) => void this.goTo(w, sp),
      startMinigame: (g) => this.startMinigame(g),
      stopMinigame: () => this.stopMinigame(),
      openWardrobe: () => this.onWardrobe(),
      openPanel: (b, c) => this.onPanel(b, c),
      wallet: Wallet,
      events: null as unknown as Events,
      pet: {
        get: () => this.myPet,
        set: (k) => { this.myPet = k; Save.set('pet', k); this.syncPet(0); },
        style: (k) => this.petStyle(k),
        restyle: (k, s) => {
          const st = { ...this.petStyle(k), ...s };
          this.petStyles[k] = { c: st.c, n: cleanPetName(st.n) };
          Save.set('petStyle', this.petStyles);
          if (k === this.myPet) this.syncPet(400);
        },
        cheer: () => this.pets.cheer(net.myId),
      },
      items: {
        has: (id) => Items.has(id),
        give: (id) => {
          // no story there: no quest items either
          if (Session.open || !Items.give(id)) return false;
          this.credit.share('i', id);
          Audio.sfx('pickup');
          hud.toast(`${ITEMS[id].icon} ${ITEMS[id].name}`, true);
          return true;
        },
        take: (id) => Items.take(id),
      },
      flag: (name, v) => {
        const f = Save.get<Record<string, boolean>>('flags', {});
        if (v !== undefined && f[name] !== v) {
          Save.set('flags', { ...f, [name]: v });
          if (v) this.credit.share('f', name);
        }
        return v ?? !!f[name];
      },
    };
    const inv = () => hud.inventory(Items.list().map((i) => ITEMS[i].icon));
    Items.onChange(inv);
    inv();
    Wallet.onEarn = (got, _src, best) => {
      Audio.sfx('coin');
      this.hud.coins(fmtTok(Wallet.bal), this.coinsPinned(), got);
      if (best) hud.toast(t('ec.best', { n: got }), true);
    };
    Wallet.onDaily = (id, n) => hud.toast(t('ec.dailyDone', { name: t(`ec.d.${id}` as never, { n }) }), true, 4500);
    let lastBal = Wallet.bal;
    Wallet.on(() => {
      const d = Wallet.bal - lastBal;
      lastBal = Wallet.bal;
      this.hud.coins(fmtTok(Wallet.bal), this.coinsPinned(), d < 0 ? d : 0);
    });
    this.events = new Events(this.ctx, net, hud, this.player, () => this.world?.id ?? null, (w, sp) => this.goTo(w, sp), () => this.stopMinigame());
    this.ctx.events = this.events;
    this.credit = new Credit(net, () => this.world?.id ?? null);
    this.credit.apply = {
      f: (n) => { if (this.ctx.flag(n)) return false; this.ctx.flag(n, true); this.world?.onCredit?.(n); return true; },
      i: (n) => { if (!(n in ITEMS) || !Items.give(n as ItemId)) return false; this.world?.onCredit?.('item.' + n); return true; },
      t: (n) => giveTape(this.ctx, n as TapeId, true),
    };
    this.credit.onGot = (k, id, from) => {
      Audio.sfx('pickup');
      const what = k === 'i' ? `${ITEMS[id as ItemId].icon} ${ITEMS[id as ItemId].name}` : k === 't' ? t('cr.tape') : t('cr.step');
      hud.toast(t('cr.got', { what, name: net.nameOf(from) }), true, 4000);
    };
    setTapeShare((k) => this.credit.share('t', k));
    this.social = new Social(net, this.player, hud, input, () => this.world?.id ?? null);
    net.prePlace = (m, root) => this.social.place(m, root);
    input.on('action', (a) => this.onAction(a));
    // other players are solid: I can't walk through them (each side pushes itself out)
    const self = this;
    this.player.bodies = function* () {
      if (!self.world) return;
      for (const r of net.others(self.world.id)) if (!r.mount) yield r.root.position;
    };
    // punches: the puncher announces, every victim checks itself (like gun KOs)
    net.onEvent('pl.p', (d, from) => this.onPunch(d as PunchMsg, from));
    engine.onUpdate((dt, time) => this.update(dt, time));
  }

  async goTo(id: string, spawn?: World['spawn']): Promise<void> {
    if (this.switching) return;
    if (!WORLDS[id]) {
      if ((PLANNED as readonly string[]).includes(id)) this.hud.toast(t('it.classicOnly'));
      return;
    }
    this.switching = true;
    const first = !this.world;
    if (!first) { this.hud.fade(true); Audio.sfx('portal'); await wait(550); }
    this.stopMinigame();
    const mod = await WORLDS[id]();
    const next = await mod.default(this.ctx);
    if (spawn) next.spawn = spawn;
    if (this.world) {
      this.world.dispose?.();
      this.engine.scene.remove(this.world.root);
      disposeTree(this.world.root);
    }
    this.world = next;
    const sc = this.engine.scene;
    sc.add(next.root);
    sc.background = new THREE.Color(next.env.background);
    sc.fog = next.env.fog ? new THREE.FogExp2(next.env.fog.color, next.env.fog.density) : null;
    sc.environmentIntensity = next.env.envIntensity ?? 0.35;
    this.engine.grade.set(next.env.grade ?? id, first);
    applyCycle(this.engine, this.input, id);
    this.player.setWorld(next);
    Audio.stopLoops();
    Audio.enterWorld(id);
    Save.set('world', id);
    this.hud.coins(fmtTok(Wallet.bal), this.coinsPinned());
    this.hud.fade(false);
    this.switching = false;
  }

  /** Balance stays on screen where you can spend or win it. */
  coinsPinned(): boolean {
    return this.world?.id === 'city' || this.world?.id === 'arena';
  }

  private musicMood(): { mood: MusicMood | null; dim: boolean } | null {
    const w = this.world;
    if (!w) return null;
    const g = this.minigame;
    if (g && g.music !== undefined) return { mood: g.music, dim: false };
    const mood = w.music !== undefined ? w.music : w.id in TRACKS ? (w.id as MusicMood) : 'room';
    return { mood, dim: !this.running };
  }

  startMinigame(g: Minigame): void {
    this.endMinigame();
    this.minigame = g;
    this.player.frozen = !!g.wantsDirs;
    this.input.dirActions = !!g.wantsDirs;
    this.hud.dpad(!!g.wantsDirs && this.input.touch);
    if (g.fov) this.player.fovTarget = g.fov;
    if (g.freeMouse) { this.noLockBefore = this.input.noLock; this.input.noLock = true; this.input.unlock(); }
    g.start();
  }
  /** when the last mini-game ended (it may let go of a mouse it had grabbed: that is not a pause) */
  endedAt = -1e9;
  get playing(): boolean { return !!this.minigame; }
  stopMinigame(): void {
    if (!this.minigame) return;
    this.endMinigame();
    this.events.done();
    // back in the place it was started from (unless another game or world is next)
    const w = this.world;
    setTimeout(() => { if (this.world === w && !this.switching && !this.minigame && !this.events.lobby && !this.events.current) w?.onGameOver?.(); }, 300);
  }
  private endMinigame(): void {
    if (!this.minigame) return;
    const g = this.minigame;
    this.minigame = null;
    this.endedAt = performance.now();
    g.stop();
    // back to walking: grab the mouse again (Q / the leave button are user gestures, so this is allowed)
    if (g.freeMouse) { this.input.noLock = this.noLockBefore; if (this.running && !this.input.touch) this.input.lock(); }
    this.player.frozen = false;
    this.input.dirActions = false;
    this.hud.dpad(false);
    this.player.fovTarget = Save.get('fov', 72);
    this.hud.status('');
  }

  private onAction(a: Action): void {
    if (this.running && this.hud.wheel.isOpen) { // gamepad / touch buttons while the wheel is up
      if (a === 'emote' || a === 'use' || a === 'jump') this.hud.wheel.confirm();
      else if (a === 'quit' || a === 'menu') this.hud.wheel.close();
      return;
    }
    if (!this.running || this.overlay) return;
    Audio.unlock();
    if (this.minigame?.action(a)) return;
    if (this.social.action(a)) return;
    switch (a) {
      case 'use': this.use(); break;
      case 'jump': this.player.jump(); break;
      case 'quit': this.stopMinigame(); break;
      case 'view': this.player.toggleView(); break;
      case 'emote':
        // the wheel keeps the pointer lock and steers with mouse deltas (see ui/EmoteWheel.ts)
        this.overlay = true;
        this.input.lookSink = (dx, dy) => this.hud.wheel.aim(dx, dy);
        this.hud.wheel.open((e) => {
          this.overlay = false;
          this.input.lookSink = null;
          if (e) this.doEmote(e);
          // Esc while open drops the lock in the browser: hand over to the pause menu as usual
          if (!this.input.touch && !this.input.locked) this.input.emit('lock', false);
        });
        break;
      case 'chat':
        if (!this.net.online) return;
        this.overlay = true;
        this.input.blocked = true;
        this.hud.openChat((txt) => this.net.chat(txt), () => { this.overlay = false; this.input.blocked = false; });
        break;
    }
  }
  doEmote(e: Emote): void {
    this.player.avatar.emote(e);
    if (e === 'wave' || e === 'heart' || e === 'dance' || e === 'clap' || e === 'cheer') this.pets.cheer(this.net.myId);
    this.net.emote(e);
    this.world?.onEmote?.(e);
    this.player.emoteCam();
  }

  private use(): void {
    if (this.minigame?.aimHit) {
      const ray = new THREE.Raycaster(this.player.eye(), this.player.forward(), 0, 5);
      const hit = ray.intersectObject(this.world!.root, true)[0];
      if (hit) this.minigame.aimHit(hit.object);
      return;
    }
    if (this.minigame) return;
    this.focus?.use();
  }

  /** Pick the interactable closest to the crosshair, like the classic game's look cone. */
  private findFocus(): Interactable | null {
    const w = this.world;
    if (!w || this.minigame) return null;
    const p = this.player;
    const eye = p.eye();
    const fwd = p.forward();
    let best: Interactable | null = null;
    let bs = Infinity;
    const v = new THREE.Vector3();
    for (const it of w.interactables) {
      if (it.enabled && !it.enabled()) continue;
      if (Math.hypot(p.pos.x - it.at.x, p.pos.z - it.at.z) >= it.radius) continue;
      let score = 0.6;
      if (!it.noAim) {
        v.subVectors(it.at, eye);
        const l = v.length() || 1;
        const ang = Math.acos(THREE.MathUtils.clamp(v.dot(fwd) / l, -1, 1));
        if (ang > Math.atan(0.7 / Math.max(l, 0.5)) + 0.12) continue;
        score = ang;
      }
      if (score < bs) { bs = score; best = it; }
    }
    return best ?? this.social.focus();
  }

  private punchHeld = false;
  /** LMB / RT with empty hands, on foot: jab. */
  private pollPunch(busy: boolean): void {
    const i = this.input, p = this.player, w = this.world!;
    const held = !i.blocked && (i.held('Mouse0') || i.held('Pad7'));
    const edge = held && !this.punchHeld;
    this.punchHeld = held;
    if (!edge || this.minigame || this.overlay || w.customControl || p.mount || p.gear || p.frozen || (i.mouseUse && this.focus) || busy) return;
    if (!p.punch()) return;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    this.net.event('pl.p', { x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2), dx: +(-s).toFixed(3), dz: +(-c).toFixed(3), w: w.id } satisfies PunchMsg);
    const at = new THREE.Vector3(p.pos.x - s * 0.75, p.pos.y + 1.1, p.pos.z - c * 0.75);
    let hit = w.onPunch ? !!w.onPunch(at, new THREE.Vector3(-s, 0, -c)) : w.collision.blocked(at.x - s * 0.35, at.z - c * 0.35, p.pos.y);
    // another player in reach (they shove themselves on their side; here the fist just lands)
    for (const o of this.net.others(w.id)) {
      const ex = o.root.position.x - p.pos.x, ez = o.root.position.z - p.pos.z, d = Math.hypot(ex, ez);
      if (d < 1.15 && Math.abs(o.root.position.y - p.pos.y) < 1.2 && (d < 0.2 || (-ex * s - ez * c) / d > 0.55)) { hit = true; o.avatar.hurt?.(); }
    }
    if (hit) { p.impact(0.8); Audio.sfx('thud'); }
  }
  private onPunch(d: PunchMsg, from: string): void {
    if (!this.world || d.w !== this.world.id) return;
    if (from === this.net.myId) return;
    const r = this.net.others(d.w).find((o) => o.id === from);
    r?.avatar.punch(Math.random() < 0.5);
    const p = this.player;
    if (p.mount) return;
    // fist reaches ~1.1 m in a 70° cone in front of the puncher
    const ex = p.pos.x - d.x, ez = p.pos.z - d.z, dist = Math.hypot(ex, ez);
    if (dist > 1.15 || Math.abs(p.pos.y - d.y) > 1.2) return;
    if (dist > 0.2 && (ex * d.dx + ez * d.dz) / dist < 0.55) return;
    p.shove(d.dx * 5.5, d.dz * 5.5, 2.4);
    Audio.sfx('thud');
  }

  private petStyle(kind: string): PetStyle { return this.petStyles[kind as PetId] ?? { c: 0, n: '' }; }
  /** Show my pet's new state now; tell others after `ms` so typing a nickname is one message. */
  private syncPet(ms: number): void {
    this.petStr = petToStr(this.myPet, this.petStyle(this.myPet));
    clearTimeout(this.petSend);
    this.petSend = window.setTimeout(() => this.net.setPet(this.petStr), ms);
  }

  private update(dt: number, time: number): void {
    if (!this.world) return;
    if (!this.running) { this.world.ambient?.(dt, time); return; }
    this.input.pollGamepad(dt);
    const kp = this.keeper.active(this.world, !!this.minigame || this.overlay);
    this.pollPunch(kp);
    if (!this.world.customControl) this.player.update(dt);
    this.social.update(dt);
    if (kp) this.keeper.update(dt);
    this.world.update?.(dt, time);
    this.minigame?.update?.(dt);
    this.focus = this.findFocus();
    const f = this.focus;
    this.hud.prompt(f ? t('it.press', { key: bindName('use'), label: typeof f.label === 'function' ? f.label() : t(f.label) }) : null);
    const p = this.player;
    const pose: Pose = [this.world.id, p.pos.x, p.pos.y, p.pos.z, p.yaw, p.pitch, p.avatar.state.speed, p.onGround ? 0 : 1, p.flip, p.mount, p.gear];
    this.net.update(dt, pose, this.engine.camera.position);
    const owners: PetOwner[] = [{ id: this.net.myId, pet: this.petStr, root: p.avatar.root, mount: p.mount, world: this.world.id }];
    for (const r of this.net.others(this.world.id)) owners.push({ id: r.id, pet: this.net.petOf(r.id), root: r.root, mount: r.mount, world: this.world.id });
    this.pets.update(dt, owners, this.world);
  }
}

interface PunchMsg { x: number; y: number; z: number; dx: number; dz: number; w: string }

const TRACKS = { room: 1, city: 1, nether: 1, flight: 1, island: 1 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
