/**
 * «Которидор» simulation (no DOM, no three). A cat at the bottom of a stone corridor auto-fires
 * at dog packs running down it. The run is cut into music sections (calm → build → DROP → break):
 * on a drop the dogs sprint and pour in, so the soundtrack *is* the difficulty curve.
 * In a shared run (`party`) the lead's sim owns the pack, the boss, hazards and the clock; the other machines run the
 * same code as a prediction between its snapshots (`net.ts`). Runes, coins and lives are everyone's own.
 */
import type { Party } from './net';

export const HW = 2.6, LINE = 1.2, FAR = -46, SPAWN_Z = -34, LW = (HW * 2) / 3, SCR = 4.2;
/** tail tip offset from the cat's centre (the scene puts the weapon there). */
export const TAILX = 0.5;
export const BPM = 140, BAR = (60 / BPM) * 4;
export const STAGES = 3;

export type WKind = 'claw' | 'yarn' | 'laser';
export type DKind = 'n' | 'fast' | 'big' | 'shield' | 'spit' | 'bomb' | 'alpha';
export type Sec = 'calm' | 'build' | 'drop' | 'break';
export type RKey =
  | 'rate' | 'dmg' | 'multi' | 'pierce' | 'bounce' | 'kitten' | 'crit' | 'frost' | 'blast' | 'chain'
  | 'dash' | 'leech' | 'beat' | 'purr' | 'fish'
  | 'storm' | 'chaos' | 'cryo' | 'fireworks';
export type SKey = 'maxhp' | 'collar' | 'magnet' | 'extra' | 'heal';

/** max level per rune; evolutions are 1-level runes offered when their condition holds. */
export const RUNES: Record<RKey, { max: number; evo?: boolean; only?: WKind; not?: WKind }> = {
  rate: { max: 5 }, dmg: { max: 5 }, multi: { max: 3 }, pierce: { max: 3 },
  bounce: { max: 3, not: 'laser' }, kitten: { max: 3 }, crit: { max: 4 },
  frost: { max: 3 }, blast: { max: 3 }, chain: { max: 3 }, dash: { max: 2 },
  leech: { max: 3 }, beat: { max: 3 }, purr: { max: 2 }, fish: { max: 99 },
  storm: { max: 1, evo: true, only: 'claw' }, chaos: { max: 1, evo: true, only: 'yarn' },
  cryo: { max: 1, evo: true, only: 'laser' }, fireworks: { max: 1, evo: true },
};
export const RKEYS = Object.keys(RUNES) as RKey[];
export const SHOP: Record<SKey, { c: number; max: number }> = {
  maxhp: { c: 9, max: 3 }, collar: { c: 12, max: 1 }, magnet: { c: 6, max: 1 },
  extra: { c: 11, max: 9 }, heal: { c: 4, max: 99 },
};

export interface Dog { id: number; /** who hit it last ('' = me) */ by: string; /** correction towards the lead's position */ cx: number; cz: number; k: DKind; x: number; z: number; hp: number; hp0: number; sp: number; s: number; ph: number; slow: number; frz: number; chill: number; fcd: number; flash: number; shp: number; stopZ: number; st: number; n: number; go: boolean; col: number }
export interface Bolt { k: 'claw' | 'yarn'; x: number; z: number; z0: number; vx: number; vz: number; dmg: number; p: number; b: number; bn: boolean; hit: Set<Dog>; l: number; r: number; split: boolean }
export interface Boss { x: number; z: number; hp: number; hp0: number; t: number; mode: 'walk' | 'wind' | 'charge' | 'back'; mt: number; atk: number; last: string; tx: number; hitP: boolean; slow: number }
export interface Haz { k: 'rock' | 'wave'; lane: number; lx: number; t: number; z: number; v: number; hit: boolean; id: number }
/** k: 'wood' = plank splinters, 'gold' = coin sparkle fountain, 'ring' = flat shockwave. */
export interface Burst { x: number; y: number; z: number; n: number; c: number; k?: 'wood' | 'gold' | 'ring' }
export interface Chest { id: number; x: number; z: number; hp: number; hp0: number; flash: number; wob: number }
export interface Zap { x1: number; z1: number; x2: number; z2: number; t: number }

export const KCOL: Record<DKind, number> = { alpha: 0x5a1a14, n: 0xa07850, fast: 0xb09070, big: 0x7a4a32, shield: 0x6a6a80, spit: 0x6a8a4a, bomb: 0xc04a30 };
const STAGE_SECS: [Sec, number][] = [['calm', 6], ['build', 2], ['drop', 6], ['break', 2], ['build', 2], ['drop', 6]];
const BOSS_SECS: [Sec, number][] = [['build', 2], ['drop', 8], ['break', 2]];
const ENDLESS_SECS: [Sec, number][] = [['calm', 4], ['build', 2], ['drop', 8], ['break', 2]];
export const STAGE_LEN = STAGE_SECS.reduce((a, s) => a + s[1], 0) * BAR;
const SPAWN_MUL: Record<Sec, number> = { calm: 1, build: 0.75, drop: 1.7, break: 0.3 };
const SPEED_MUL: Record<Sec, number> = { calm: 1, build: 1.08, drop: 1.6, break: 0.85 };
/** balance knobs (tuned with the node bot): endless HP growth per 10 s, tier 3 HP / spawn boost. */
export let EK = 1.12, S3HP = 1.6, S3SP = 1.35;
export const setKnobs = (ek: number, hp: number, sp: number) => { EK = ek; S3HP = hp; S3SP = sp; };
export const needXp = (lv: number) => 9 + lv * 6;
export const leakMax = (endless: boolean, eT: number, stage = 1, cats = 1) => (cats - 1) * 2 + (endless ? Math.max(3, 5 - Math.floor(eT / 60)) : stage >= 3 ? 5 : 6);
export const laneX = (l: number) => -HW + LW * (l + 0.5);
export const laneOf = (x: number) => Math.max(0, Math.min(2, Math.floor((x + HW) / LW)));
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function secAt(tab: [Sec, number][], t: number, loopFrom = 0): { sec: Sec; k: number; bar: number } {
  let bar = t / BAR;
  const total = tab.reduce((a, s) => a + s[1], 0);
  if (bar >= total) {
    const loopLen = tab.slice(loopFrom).reduce((a, s) => a + s[1], 0);
    const pre = total - loopLen;
    bar = pre + ((bar - pre) % loopLen);
  }
  let acc = 0;
  for (const [sec, n] of tab) {
    if (bar < acc + n) return { sec, k: (bar - acc) / n, bar: t / BAR };
    acc += n;
  }
  return { sec: 'calm', k: 0, bar: t / BAR };
}

export class Sim {
  t = 0; stage = 1; sT = 0; x = 0; hp = 5; max = 5; coins = 0; score = 0; kills = 0; combo = 0; maxCombo = 0;
  xp = 0; lv = 0; pend = 0; leak = 0; inv = 0; hurtT = 0; shake = 0; msg = ''; msgArg = ''; msgT = 0;
  endless = false; eT = 0; bossT = 0; over: '' | 'win' | 'dead' = ''; stageClear = false;
  dashT = 0; dashV = 0; dashCd = 0; lastMv = 1; purrT = 0; purrOn = false; collarN = 0; hits = 0;
  R = Object.fromEntries(RKEYS.map((k) => [k, 0])) as Record<RKey, number>;
  S = { maxhp: 0, collar: 0, magnet: 0, extra: 0, heal: 0 } as Record<SKey, number>;
  D: Dog[] = []; B: Bolt[] = []; E: { x: number; z: number; vx: number; vz: number; r: number }[] = [];
  Cn: { x: number; z: number; y: number; vy: number; t: number }[] = []; H: Haz[] = []; chests: Chest[] = [];
  /** floating texts (+coins) and loot flashes for the renderer; it drains them. */
  pops: { x: number; z: number; txt: string }[] = []; flashes: { x: number; z: number; c: number }[] = [];
  /** muzzle glow per shooter: 0 = cat, 1..3 = kittens (seconds left). */
  fl = [0, 0, 0, 0];
  boss: Boss | null = null; bossIdx = 0;
  beams: { x: number; z: number; w: number; src: number }[] = [];
  bursts: Burst[] = []; zaps: Zap[] = [];
  sec: Sec = 'calm'; secK = 0; bar = 0; dropN = 0;
  onSfx: (n: string) => void = () => {};
  /** Shared run; null = alone. */
  party: Party | null = null;
  /** Knocked out: a mate standing next to me brings me back (`rev` 0…1). */
  down = false; rev = 0;
  /** Reading a card in a shared run: nothing hurts. */
  guard = false;
  private nid = 0; private seed: number; private fireT = 0; private famT = 0; private laserT = 0; private spawnT = 0; private hzT = 9; private chestT = 6; private alT = 4; private hazId = 0;

  constructor(seed: number, public weapon: WKind) {
    this.seed = seed >>> 0 || 1;
  }
  rnd(a = 0, b = 1): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return a + (this.seed / 4294967296) * (b - a); }
  say(m: string, t = 2, arg = ''): void { this.msg = m; this.msgArg = arg; this.msgT = t; }
  mult(): number { return 1 + Math.min(3, Math.floor(this.combo / 20) * 0.5); }
  final(): number { return this.score + (this.endless ? Math.floor(this.eT) * 20 : 0); }
  get cats(): number { return this.party?.n ?? 1; }
  /** My sim owns the dogs (alone or leading a shared run). */
  get owner(): boolean { return !this.party || this.party.lead; }
  /** x of the cat a dog at `x` goes for / of a random one the boss picks. */
  private prey(x: number): number { return this.party ? this.party.prey(x) : this.x; }
  private aim(): number { return this.party ? this.party.aim(this.rnd()) : this.x; }
  leakCap(): number { return leakMax(this.endless, this.eT, this.stage, this.cats); }
  get dropping(): boolean { return this.sec === 'drop'; }

  // ---------- stats ----------
  stats() {
    const R = this.R, beat = this.dropping ? 1 + 0.35 * R.beat : 1;
    const base = this.weapon === 'claw' ? { rate: 6.2, dmg: 1.05 } : this.weapon === 'yarn' ? { rate: 1.6, dmg: 3.1 } : { rate: 10, dmg: 0.56 };
    return {
      rate: base.rate * (1 + 0.22 * R.rate) * beat,
      dmg: base.dmg * (1 + 0.3 * R.dmg) * beat,
      multi: 1 + R.multi + (R.storm ? 2 : 0),
      pierce: R.pierce + (R.storm ? 1 : 0) + (this.weapon === 'yarn' ? 1 : 0),
      bounce: R.bounce + (this.weapon === 'yarn' ? 1 : 0),
      crit: 0.12 * R.crit,
      kittens: Math.min(3, R.kitten),
    };
  }
  dogHP(): number {
    // endless: no more level-ups, dogs double their HP about every 60 s, so the run is a damage check of the tier 1-3 build
    const eK = this.endless ? Math.pow(EK, this.eT / 10) : 1;
    return (1 + 0.12 * (this.cats - 1)) * eK * (1 + this.stage * 0.6 + Math.max(0, this.sT) * 0.02) * (1 + (this.stage - 1) * 0.45) * (this.stage >= 3 ? S3HP : 1);
  }

  // ---------- runes ----------
  runeOffer(): RKey[] {
    const R = this.R, w = this.weapon;
    const evo: RKey[] = [];
    if (!R.storm && w === 'claw' && R.multi >= 2 && R.rate >= 2) evo.push('storm');
    if (!R.chaos && w === 'yarn' && R.bounce >= 2) evo.push('chaos');
    if (!R.cryo && w === 'laser' && R.frost >= 2) evo.push('cryo');
    if (!R.fireworks && R.blast >= 2 && R.chain >= 2) evo.push('fireworks');
    const pool = RKEYS.filter((k) => {
      const d = RUNES[k];
      if (d.evo || R[k] >= d.max) return false;
      if (d.only && d.only !== w) return false;
      if (d.not === w) return false;
      if (k === 'fish') return this.hp < this.max;
      return true;
    });
    const out: RKey[] = evo.slice(0, 1);
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(this.rnd() * pool.length), 1)[0]);
    return out;
  }
  takeRune(k: RKey): void {
    if (k === 'fish') this.hp = Math.min(this.max, this.hp + 2);
    else this.R[k]++;
    if (k === 'purr') { this.purrOn = true; this.purrT = 0; }
  }
  shopOffer(): SKey[] {
    const list = (['maxhp', 'collar', 'magnet', 'extra'] as SKey[]).filter((k) => this.S[k] < SHOP[k].max);
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const out = list.slice(0, 3);
    if (this.hp < this.max) out.unshift('heal');
    return out;
  }
  price(k: SKey): number { return SHOP[k].c + (k === 'extra' ? this.S.extra * 4 : k === 'maxhp' ? this.S.maxhp * 4 : 0); }
  buy(k: SKey): boolean {
    const c = this.price(k);
    if (this.coins < c) return false;
    this.coins -= c;
    this.S[k]++;
    if (k === 'maxhp') { this.max++; this.hp++; }
    if (k === 'heal') this.hp = this.max;
    if (k === 'extra') this.pend++;
    return true;
  }
  nextStage(): void {
    this.stage++; this.sT = 0; this.hzT = 7; this.leak = 0; this.stageClear = false; this.bossT = 0;
    this.say('stage', 2.4, String(this.stage));
  }
  goEndless(): void {
    this.over = ''; this.down = false; this.endless = true; this.eT = 0; this.stage = 4; this.hp = this.max; this.sT = 0; this.hzT = 6; this.alT = 4; this.stageClear = false;
    this.say('endless', 2.4);
  }

  // ---------- combat ----------
  private fire(x: number, z: number, fam: boolean, who = 0): void {
    const st = this.stats();
    this.fl[who] = 0.07;
    if (this.weapon === 'laser') return;
    const n = fam ? 1 : st.multi, yarn = this.weapon === 'yarn';
    const spread = yarn ? 0.22 : 0.15;
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * spread, v = yarn ? 11 : 18;
      this.B.push({ k: this.weapon, x, z, z0: z, vx: Math.sin(a) * v, vz: -Math.cos(a) * v, dmg: st.dmg * (fam ? 0.5 : 1), p: st.pierce, b: st.bounce, bn: false, hit: new Set(), l: 3, r: yarn ? 0.3 : 0.09, split: false });
    }
    this.onSfx(yarn ? 'yarn' : 'pew');
  }
  private laser(dt: number): void {
    const st = this.stats();
    this.beams.length = 0;
    const xs: { x: number; w: number; k: number; src: number }[] = [];
    for (let i = 0; i < st.multi; i++) xs.push({ x: this.x + (i - (st.multi - 1) / 2) * 0.5, w: 0.24, k: 1, src: 0 });
    for (let f = 0; f < st.kittens; f++) xs.push({ x: this.kittenX(f), w: 0.16, k: 0.45, src: f + 1 });
    this.laserT -= dt;
    const tick = this.laserT <= 0;
    if (tick) this.laserT += 1 / st.rate;
    for (const b of xs) {
      const bx = cl(b.x, -HW + 0.2, HW - 0.2);
      const hit = this.D.filter((d) => d.z < 0.2 && Math.abs(d.x - bx) < b.w / 2 + 0.28 * d.s).sort((a, c) => c.z - a.z);
      let left = 1 + st.pierce, endZ = FAR;
      for (const d of hit) {
        if (left <= 0) { endZ = d.z; break; }
        if (tick) {
          if (this.R.cryo && d.fcd <= 0) { d.chill += 1 / st.rate; if (d.chill > 0.9 && d.frz <= 0) { d.frz = 1.2; d.chill = 0; d.fcd = 2.6; this.bursts.push({ x: d.x, y: 0.8, z: d.z, n: 6, c: 0xbfefff }); } }
          this.dmgDog(d, st.dmg * b.k * (this.rnd() < st.crit ? 2.5 : 1), false);
        }
        if (d.shp > 0) { endZ = d.z + 0.3; left = 0; break; }
        left--;
        if (left <= 0) { endZ = d.z; break; }
      }
      if (left > 0 && this.boss && Math.abs(this.boss.x - bx) < 1.3) { endZ = this.boss.z + 0.9; if (tick) this.hitBoss(st.dmg * b.k); }
      this.beams.push({ x: bx, z: endZ, w: b.w, src: b.src });
      if (tick) this.fl[b.src] = 0.05;
    }
    if (tick) this.onSfx('beam');
  }
  kittenX(f: number, x = this.x): number { return cl(x + (f % 2 ? 1 : -1) * (0.7 + Math.floor(f / 2) * 0.45), -HW + 0.3, HW - 0.3); }
  private hitBoss(dm: number): void {
    const B = this.boss!;
    if (!this.owner) { this.party!.bossHit(dm); B.hp = Math.max(1, B.hp - dm); B.slow = 0.4; this.onSfx('hit'); return; }
    B.hp -= dm; B.slow = 0.4; this.onSfx('hit');
    if (B.hp <= 0) this.bossDown();
  }
  dmgDog(d: Dog, dm: number, pen: boolean): void {
    d.by = '';
    if (d.shp > 0 && !pen) {
      this.party?.hit(d, dm, 0);
      d.shp -= dm; d.flash = 0.06; this.onSfx('clang');
      if (d.shp <= 0) { d.shp = 0; this.onSfx('break'); this.bursts.push({ x: d.x, y: 0.8, z: d.z + 0.3, n: 12, c: 0xaab4c8 }); }
      return;
    }
    if (d.frz > 0) dm *= 1.5;
    else if (d.slow > 0) dm *= 1 + 0.15 * this.R.frost;
    this.party?.hit(d, 0, dm);
    d.hp -= dm; d.flash = 0.08;
    if (this.R.frost) d.slow = 0.8;
    if (this.R.chain && ++this.hits % (8 - this.R.chain) === 0) this.chain(d);
    if (d.hp <= 0) this.killDog(d);
  }
  private chain(from: Dog): void {
    const n = this.R.chain + 1, dm = this.stats().dmg * 1.5 * (this.weapon === 'laser' ? 3 : 1);
    let src = from;
    const done = new Set<Dog>([from]);
    for (let i = 0; i < n; i++) {
      let best: Dog | null = null, bd = 3.2;
      for (const d of this.D) { if (done.has(d)) continue; const q = Math.hypot(d.x - src.x, d.z - src.z); if (q < bd) { bd = q; best = d; } }
      if (!best) break;
      done.add(best);
      this.zaps.push({ x1: src.x, z1: src.z, x2: best.x, z2: best.z, t: 0.18 });
      const tgt: Dog = best;
      src = best;
      this.dmgDog(tgt, dm, true);
      if (this.R.fireworks && tgt.hp <= 0) this.boom(tgt.x, tgt.z, 1.2, dm, false);
    }
    this.onSfx('zap');
  }
  /** Damage a mate has dealt (already multiplied on their side). */
  hitBy(d: Dog, by: string, shield: number, dm: number, push: number, flag: number): void {
    d.by = by; d.flash = 0.08; d.z -= push;
    if (shield && d.shp > 0) d.shp = Math.max(0, d.shp - shield);
    if (flag & 1) d.slow = 0.8;
    if (flag & 2) d.frz = Math.max(d.frz, 1);
    d.hp -= dm;
    if (d.hp <= 0) this.killDog(d);
  }
  private shove(d: Dog, dz: number): void { d.z -= dz; d.slow = 1; this.party?.push(d, dz); }
  private killDog(d: Dog): void {
    const i = this.D.indexOf(d);
    if (i < 0) return;
    this.D.splice(i, 1);
    if (!this.owner) { this.party!.gone(d); this.bursts.push({ x: d.x, y: 1, z: d.z, n: 8, c: d.col }); return; } // the lead confirms it
    this.party?.killed(d, d.by);
    this.fallen(d, !d.by);
  }
  /** A dog is dead: `mine` = my hit finished it. In a shared run everyone gets XP and their own coins. */
  fallen(d: Dog, mine: boolean): void {
    const share = this.cats > 1 ? 1.15 / this.crowd : 1;
    if (mine) {
      this.kills++; this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += Math.round(10 * this.stage * this.mult() * (d.k === 'alpha' ? 8 : d.k === 'big' ? 3 : 1));
    }
    const special = d.k !== 'n' && d.k !== 'fast';
    if (this.rnd() < share * (d.k === 'alpha' ? 1 : d.k === 'big' ? 0.5 : special ? 0.22 : 0.06)) this.Cn.push({ x: d.x, z: d.z, vy: 3, y: 0.4, t: 0 });
    this.onSfx('die');
    this.bursts.push({ x: d.x, y: 1, z: d.z, n: 8, c: d.col });
    if (!this.endless) this.xp += share * (d.k === 'alpha' ? 6 : d.k === 'big' ? 3 : 1);
    while (this.xp >= needXp(this.lv)) { this.xp -= needXp(this.lv); this.lv++; this.pend++; }
    if (mine && this.R.leech && !this.down && this.kills % [0, 40, 28, 18][this.R.leech] === 0 && this.hp < this.max) { this.hp++; this.say('heal', 0.8); }
    if (d.k === 'bomb') this.boom(d.x, d.z, 1.9, mine ? this.stats().dmg * 4 + this.dogHP() : 0, true);
    if (mine && this.R.blast) {
      this.bursts.push({ x: d.x, y: 0.6, z: d.z, n: 10, c: 0xff7a2a });
      const r = 1 + this.R.blast * 0.35, dm = this.stats().dmg * (0.8 + this.R.blast * 0.4) * (this.weapon === 'laser' ? 3 : 1);
      for (const o of this.D.slice()) if (Math.hypot(o.x - d.x, o.z - d.z) < r) this.dmgDog(o, dm, true);
    }
  }
  private get crowd(): number { return 1 + 0.6 * (this.cats - 1); }
  private boom(x: number, z: number, r: number, dm: number, hurtsCat: boolean): void {
    this.onSfx('boom');
    this.shake = Math.max(this.shake, 0.25);
    this.bursts.push({ x, y: 0.6, z, n: 22, c: 0xff8a2a }, { x, y: 0.6, z, n: 8, c: 0xffe08a });
    if (dm > 0) for (const o of this.D.slice()) if (Math.hypot(o.x - x, o.z - z) < r) this.dmgDog(o, dm, true);
    if (hurtsCat && Math.hypot(this.x - x, z) < r * 0.75) this.hurt('bomb');
  }
  lastHurt = '';
  hurt(why = '', n = 1): void {
    if (this.inv > 0 || this.over || this.down || this.guard) return;
    this.lastHurt = why;
    if (this.purrOn) { this.purrOn = false; this.purrT = 0; this.inv = 0.6; this.say('purr', 1); this.onSfx('clang'); return; }
    if (this.S.collar && ++this.collarN % 3 === 0) { this.say('collar', 1); this.inv = 0.5; return; }
    this.hp -= n; this.inv = 1.2; this.combo = 0;
    for (const o of this.D) if (o.z > LINE - 4) this.shove(o, 2.5);
    this.E = this.E.filter((b) => b.z < -3);
    this.hurtT = 1; this.shake = 0.5; this.onSfx('hurt');
    if (this.hp <= 0) {
      this.hp = 0;
      if (this.party) { this.down = true; this.rev = 0; this.dashT = 0; this.say('down', 2.5); } else this.over = 'dead';
    }
  }
  revive(): void {
    if (!this.down) return;
    this.down = false; this.rev = 0; this.inv = 2;
    this.hp = Math.max(1, Math.ceil(this.max * 0.4));
    this.bursts.push({ x: this.x, y: 0.05, z: 0, n: 1, c: 0x7dff9a, k: 'ring' });
    this.onSfx('chest');
  }
  /** Too many dogs got through: it costs every cat a life. */
  leaked(): void { this.leak = 0; this.say('leak', 1); this.inv = 0; this.hurt('leak'); }
  private leakDog(n: number): void {
    this.leak += n;
    if (this.leak >= this.leakCap()) { this.party?.leaked(); this.leaked(); }
  }
  tryDash(dir = 0, ptr: number | null = null): void {
    if (this.over || this.down || this.dashCd > 0) return;
    if (!dir) dir = ptr !== null && Math.abs(ptr - this.x) > 0.2 ? Math.sign(ptr - this.x) : this.lastMv;
    if ((dir > 0 && this.x > HW - 0.7) || (dir < 0 && this.x < -HW + 0.7)) dir = -dir;
    this.dashT = 0.16; this.dashV = dir * 16; this.inv = Math.max(this.inv, 0.35);
    this.dashCd = 1.2 * (1 - 0.25 * this.R.dash);
    this.onSfx('dash');
    this.bursts.push({ x: this.x, y: 0.4, z: 0, n: 10, c: 0x9affe0 });
    if (this.R.dash >= 2) {
      this.bursts.push({ x: this.x, y: 0.6, z: -0.5, n: 24, c: 0x9ad0ff });
      this.E = this.E.filter((b) => Math.hypot(b.x - this.x, b.z) > 3.2);
      for (const d of this.D.slice()) if (d.z > -5 && Math.abs(d.x - this.x) < 2.6) { this.shove(d, 3); this.dmgDog(d, this.stats().dmg * 3, true); }
    }
  }
  spawnDog(kind: DKind, x?: number, z?: number): void {
    if (this.D.length >= 250) return;
    this.nid = (this.nid % 8000) + 1;
    const d = this.mkDog(this.nid, kind, x ?? this.rnd(-HW + 0.5, HW - 0.5), z ?? SPAWN_Z + this.rnd(-3, 0));
    if (kind === 'spit') { d.stopZ = this.rnd(-17, -11); d.st = 0.6; d.go = false; }
    if (kind === 'alpha') { d.stopZ = this.rnd(-20, -14); d.st = 1.2; d.go = false; }
    this.D.push(d);
  }
  mkDog(id: number, kind: DKind, x: number, z: number): Dog {
    const al = kind === 'alpha', big = kind === 'big', fast = kind === 'fast' || kind === 'bomb';
    const hp = this.dogHP() * (al ? 22 : big ? 4.5 : fast ? 0.6 : kind === 'shield' ? 1.2 : 1);
    const sp = (al ? 1.6 : fast ? 5.2 : big ? 2 : kind === 'spit' ? 2.6 : 3.3) + Math.min(4, this.stage) * 0.3 + (this.endless ? Math.min(2.5, this.eT / 120) : 0);
    return {
      id, by: '', cx: 0, cz: 0, k: kind, x, z, hp, hp0: hp, sp, s: al ? 2.1 : big ? 1.5 : fast ? 0.85 : 1,
      ph: this.rnd(0, 6), slow: 0, frz: 0, chill: 0, fcd: 0, flash: 0, shp: kind === 'shield' ? hp * 2.5 : 0, stopZ: 0, st: 0, n: 0, go: true, col: KCOL[kind],
    };
  }
  private pickKind(): DKind {
    const r = this.rnd(), s = Math.min(3, this.stage);
    const tab: [DKind, number][] = [['big', 0.04 + s * 0.025], ['shield', 0.04 + s * 0.035], ['spit', 0.02 + s * 0.035], ['bomb', s >= 2 ? 0.04 * s : 0], ['fast', 0.2 + (this.dropping ? 0.15 : 0)]];
    let a = 0;
    for (const [k, p] of tab) { a += p; if (r < a) return k; }
    return 'n';
  }
  private pack(n: number): void {
    const s3 = Math.min(3, this.stage);
    for (let w = 0; w < n; w++) this.spawnDog(w % 5 === 2 && s3 >= 2 ? 'shield' : w % 4 === 1 ? 'fast' : 'n', -HW + 0.6 + (w % 5) * (2 * HW - 1.2) / 4, SPAWN_Z - Math.floor(w / 5) * 1.5 - Math.abs((w % 5) - 2) * 0.6);
  }
  hazIn(k: 'rock' | 'wave', lane: number, z: number, id: number): Haz {
    const h: Haz = { k, lane, lx: laneX(lane), t: k === 'rock' ? 1.3 : 0.8, z, v: k === 'rock' ? 16 : 22, hit: false, id };
    this.H.push(h);
    return h;
  }
  private addHaz(k: 'rock' | 'wave', lane: number, z0: number): void {
    this.party?.haz(this.hazIn(k, lane, z0, ++this.hazId));
    if (k === 'rock') this.onSfx('roll');
  }
  /** A bone that flies at the cats. */
  private bone(x: number, z: number, vx: number, vz: number, r: number): void { this.E.push({ x, z, vx, vz, r }); this.party?.bone(x, z, vx, vz); }
  /** The previous lead has left: ids go on after its own, standing dogs keep their places. */
  takeOver(): void { for (const d of this.D) if (!d.go) { d.stopZ = d.z; d.st = 1.2; } this.nid = (this.D.reduce((m, d) => Math.max(m, d.id), this.nid) + 200) % 8000; this.hazId += 1000; this.chestT = Math.max(this.chestT, 6); }
  private spit(x: number, z: number, tx: number, v: number): void {
    const t = Math.max(0.3, (0 - z) / v);
    this.bone(x, z, (tx - x) / t, v, this.rnd(0, 6));
  }
  private spawnBoss(): void {
    const hp = (1 + 0.8 * (this.cats - 1)) * 170 * Math.min(4, this.stage) * (this.endless ? 1.6 * Math.pow(1.06, this.eT / 10) : 1);
    this.bossIn(hp);
  }
  bossIn(hp: number): void {
    this.boss = { x: 0, z: -32, hp, hp0: hp, t: 0, mode: 'walk', mt: 0, atk: 2, last: '', tx: 0, hitP: false, slow: 0 };
    this.bossIdx = (this.stage - 1) % 3; this.bossT = 0;
    this.onSfx('boss');
    this.say('boss' + this.bossIdx, 2.2);
  }
  bossDown(): void {
    const B = this.boss ?? { x: 0, z: -14 };
    this.onSfx('boom');
    this.bursts.push({ x: B.x, y: 2, z: B.z, n: 60, c: 0xffa040 });
    for (let c = 0; c < 12; c++) this.Cn.push({ x: B.x + this.rnd(-1, 1), z: Math.max(-12, B.z) + this.rnd(-1, 1), vy: this.rnd(3, 7), y: 1, t: 0 });
    this.boss = null;
    this.score += 1000 * this.stage;
    for (const d of this.D) this.bursts.push({ x: d.x, y: 1, z: d.z, n: 4, c: d.col });
    this.D = []; this.E = []; this.H = [];
    this.sT = -1e9;
    if (this.endless) { this.sT = 0; return; }
    this.stageClear = true;
    this.revive();
  }
  private bossStep(dt: number): void {
    const B = this.boss!, own = this.owner, s3 = Math.min(3, this.stage), sl = this.R.frost && B.slow > 0 ? 0.6 : 1;
    B.t += dt; B.slow = Math.max(0, B.slow - dt);
    if (B.mode === 'walk') {
      B.z += (-21 - B.z) * Math.min(1, dt * 0.8);
      B.x = Math.sin(B.t * 0.7) * (HW - 1.4);
      B.atk -= dt * sl * (this.dropping ? 1.5 : 1);
      if (B.atk <= 0 && own) {
        const ax = this.aim();
        let opts = ['volley', 'slam', 'summon'];
        if (this.stage >= 2 || this.endless || this.dropping) opts.push('charge', 'charge');
        opts = opts.filter((o) => o !== B.last);
        const a = opts[Math.floor(this.rnd() * opts.length)];
        B.last = a; B.atk = 3.4 - 0.5 * s3;
        if (a === 'volley') {
          const n = 3 + 2 * s3, v = 7.5 + s3, base = Math.atan2(ax - B.x, 0 - B.z);
          for (let j = 0; j < n; j++) { const an = base + (j - (n - 1) / 2) * 0.12; this.bone(B.x, B.z + 1.4, Math.sin(an) * v, Math.cos(an) * v, j); }
          this.onSfx('spit'); this.onSfx('howl');
        } else if (a === 'slam') {
          const pl = laneOf(ax), ls = [pl];
          if (s3 >= 2) ls.push((pl + 1 + Math.floor(this.rnd() * 2)) % 3);
          for (const l of ls) this.addHaz('wave', l, B.z + 1.5);
          this.onSfx('slam'); this.shake = 0.35;
        } else if (a === 'summon') {
          for (let j = 0; j < 5 + s3; j++) this.spawnDog(j % 2 ? 'fast' : 'n', -HW + 0.6 + (j * (2 * HW - 1.2)) / (4 + s3), B.z + 1.8);
          this.onSfx('howl');
        } else { B.mode = 'wind'; B.mt = 0.8; B.tx = ax; B.hitP = false; }
      }
    } else if (B.mode === 'wind') {
      B.mt -= dt; B.x += (B.tx - B.x) * Math.min(1, dt * 4);
      if (B.mt <= 0) { B.mode = 'charge'; B.hitP = false; }
    } else if (B.mode === 'charge') {
      B.z += 21 * dt;
      if (!B.hitP && B.z > -1.8 && Math.abs(B.x - this.x) < 1.25) { B.hitP = true; this.hurt('charge'); }
      if (B.z >= LINE - 1.4) { B.mode = 'back'; this.shake = 0.4; this.onSfx('slam'); }
    } else { B.z -= 7 * dt; if (B.z <= -21) B.mode = 'walk'; }
    if (own && this.rnd() < dt * this.crowd * (0.3 + 0.22 * s3) * SPAWN_MUL[this.sec]) this.spawnDog(this.rnd() < 0.5 ? 'fast' : 'n');
  }

  // ---------- step ----------
  step(dt: number, mv: number, ptr: number | null): void {
    if (this.over) return;
    const own = this.owner;
    this.t += dt; this.sT += dt;
    if (this.down) {
      mv = 0; ptr = null;
      if (this.party!.near(this.x, 0.9)) { if ((this.rev += dt / 2.5) >= 1) this.revive(); } else this.rev = Math.max(0, this.rev - dt / 3);
    }
    this.inv = Math.max(0, this.inv - dt); this.hurtT = Math.max(0, this.hurtT - dt * 1.6); this.shake = Math.max(0, this.shake - dt * 2);
    this.msgT -= dt; this.dashCd = Math.max(0, this.dashCd - dt);
    for (let i = 0; i < 4; i++) this.fl[i] = Math.max(0, this.fl[i] - dt);
    for (const c of this.chests) { c.flash = Math.max(0, c.flash - dt); c.wob = Math.max(0, c.wob - dt * 4); }
    for (const z of this.zaps) z.t -= dt;
    this.zaps = this.zaps.filter((z) => z.t > 0);
    if (this.R.purr && !this.purrOn && (this.purrT += dt) > [0, 30, 18][this.R.purr]) { this.purrOn = true; this.onSfx('chest'); }
    // music section drives the pace
    const prev = this.sec;
    const s = this.endless && !this.boss ? secAt(ENDLESS_SECS, this.eT) : this.boss ? secAt(BOSS_SECS, this.bossT, 1) : secAt(STAGE_SECS, Math.max(0, this.sT));
    this.sec = s.sec; this.secK = s.k; this.bar = s.bar;
    if (this.boss) this.bossT += dt;
    if (this.sec === 'drop' && prev !== 'drop') {
      this.dropN++;
      this.say('drop', 1.2); this.onSfx('howl'); this.shake = Math.max(this.shake, 0.3);
      if (!this.stageClear && own) this.pack(Math.round((4 + Math.min(3, this.stage) * 2) * (1 + 0.35 * (this.cats - 1))));
    }
    if (this.sec === 'build' && prev !== 'build') this.say('build', 1.4);
    // movement
    if (mv) { ptr = null; this.lastMv = mv; }
    if (this.dashT > 0) { this.dashT -= dt; this.x = cl(this.x + this.dashV * dt, -HW + 0.4, HW - 0.4); }
    else if (ptr !== null) { const tx = cl(ptr, -HW + 0.4, HW - 0.4); if (Math.abs(tx - this.x) > 0.05) this.lastMv = Math.sign(tx - this.x); this.x += (tx - this.x) * Math.min(1, dt * 14); }
    else this.x = cl(this.x + mv * 9 * dt, -HW + 0.4, HW - 0.4);
    if (this.stageClear) { this.moveLoot(dt); return; }
    // shooting
    const st = this.stats();
    if (this.down) this.beams.length = 0;
    else if (this.weapon === 'laser') this.laser(dt);
    else {
      this.fireT -= dt;
      if (this.fireT <= 0) { this.fireT += 1 / st.rate; if (this.fireT < 0) this.fireT = 0; this.fire(this.x + TAILX, -0.3, false); /* shots leave from the tail tip */ }
      this.famT -= dt;
      if (st.kittens && this.famT <= 0) { this.famT = 1.6 / st.rate; for (let f = 0; f < st.kittens; f++) this.fire(this.kittenX(f) + (f % 2 ? 1 : -1) * TAILX * 0.6, 0.1, true, f + 1); }
    }
    // the boss can fall to this frame's shots: stop here, or the spawner would add dogs to a cleared tier
    if (this.stageClear) { this.D = []; this.moveLoot(dt); return; }
    // spawning
    if (this.boss) this.bossStep(dt);
    else if (own) {
      if (!this.endless && this.sT > STAGE_LEN) this.spawnBoss();
      else {
        const s3 = Math.min(3, this.stage);
        const rate = (0.6 + this.stage * 0.35 + Math.max(0, this.sT) * 0.016 + (this.endless ? this.eT * 0.03 : 0)) * SPAWN_MUL[this.sec] * (this.stage === 3 ? S3SP : 1) * this.crowd;
        this.spawnT -= dt;
        if (this.spawnT <= 0) {
          this.spawnT = 1 / rate;
          const n = 1 + (this.rnd() < (this.stage - 1) * 0.3 ? 1 : 0) + (this.rnd() < 0.12 * this.stage ? 1 : 0);
          for (let q = 0; q < n; q++) this.spawnDog(this.pickKind());
        }
        this.hzT -= dt * (this.dropping ? 1.6 : 1);
        if (this.hzT <= 0 && this.sT > 5) {
          this.hzT = this.endless ? Math.max(0.9, 3.6 - this.eT / 45) * this.rnd(0.8, 1.15) : Math.max(3.6, this.rnd(7, 11) - s3 * 1.5);
          const ln = Math.floor(this.rnd() * 3);
          this.addHaz('rock', ln, FAR + 6);
          if ((s3 >= 3 || this.endless) && this.rnd() < (this.endless ? Math.min(0.85, 0.4 + this.eT / 200) : 0.5)) this.addHaz('rock', (ln + 1 + Math.floor(this.rnd() * 2)) % 3, FAR + 6);
        }
        this.chestT -= dt;
        if (this.chestT <= 0 && !this.chests.length) { this.chestT = this.rnd(14, 22); const hp = 14 * this.stage; this.chests.push({ id: ++this.hazId, x: (this.rnd() < 0.5 ? -1 : 1) * (HW - 0.35), z: FAR + 2, hp, hp0: hp, flash: 0, wob: 0 }); }
      }
    }
    if (this.endless) {
      this.eT += dt;
      if (own && this.eT > 20 && (this.alT -= dt) <= 0) {
        const na = this.D.filter((d) => d.k === 'alpha').length, cap = Math.min(10, 1 + Math.floor(this.eT / 40));
        this.alT = Math.max(2, 20 - this.eT / 12);
        if (na < cap) { this.spawnDog('alpha'); if (!this.boss) this.say('alpha', 1); }
      }
    }
    this.moveDogs(dt);
    this.moveShots(dt);
    this.moveLoot(dt);
  }
  private moveDogs(dt: number): void {
    const own = this.owner, spMul = SPEED_MUL[this.sec];
    for (let i = this.D.length - 1; i >= 0; i--) {
      const d = this.D[i];
      if (!d) continue;
      d.slow = Math.max(0, d.slow - dt); d.flash = Math.max(0, d.flash - dt); d.frz = Math.max(0, d.frz - dt); d.fcd = Math.max(0, d.fcd - dt); d.chill = Math.max(0, d.chill - dt * 0.3);
      if (d.cx || d.cz) { const q = Math.min(1, dt * 7), ox = d.cx * q, oz = d.cz * q; d.x += ox; d.z += oz; d.cx -= ox; d.cz -= oz; }
      if (d.frz > 0) continue;
      d.ph += dt * 9 * (this.dropping ? 1.5 : 1);
      const sp = d.sp * (d.slow > 0 ? Math.max(0.4, 1 - 0.2 * Math.max(1, this.R.frost)) : 1) * (d.go ? spMul : 1);
      if (!d.go) {
        if (!own) { /* stands or walks up to its place: the snapshots move it */ }
        else if (d.z < d.stopZ) d.z += sp * dt;
        else {
          d.ph -= dt * 7; d.st -= dt;
          if (d.st <= 0) {
            d.n++;
            if (d.k === 'alpha') {
              d.st = Math.max(1, 2.2 - this.eT / 300);
              const vn = 5 + Math.min(4, Math.floor(this.eT / 90)) * 2, vb = Math.atan2(this.aim() - d.x, 0 - d.z);
              for (let j = 0; j < vn; j++) { const va = vb + (j - (vn - 1) / 2) * 0.14; this.bone(d.x, d.z + 1.2, Math.sin(va) * 8.5, Math.cos(va) * 8.5, j); }
              if (d.n >= 3) { d.go = true; d.sp = 9; this.onSfx('howl'); }
            } else {
              d.st = 2.3 - 0.25 * Math.min(3, this.stage);
              this.spit(d.x, d.z + 0.4, this.aim(), 7.5 + this.stage * 0.6);
              if (d.n >= 3) d.go = true;
            }
            this.onSfx('spit');
          }
        }
      } else d.z += sp * dt;
      d.x += Math.sin(d.ph * 0.2 + i) * dt * 0.3;
      const px = this.prey(d.x);
      if (d.z > -9) d.x += (px - d.x) * dt * (d.k === 'bomb' ? 1.4 : d.k === 'fast' ? 1 : d.k === 'big' ? 0.3 : 0.55) * (this.dropping ? 1.3 : 1);
      d.x = cl(d.x, -HW + 0.4, HW - 0.4);
      if (d.k === 'bomb' && own && d.z > -2 && Math.abs(d.x - px) < 1.2) { this.D.splice(i, 1); this.party?.killed(d, '-'); this.boom(d.x, d.z, 1.6, 0, true); continue; }
      if (d.z > LINE) {
        this.D.splice(i, 1);
        if (!own) this.party!.gone(d);
        const reach = 0.9 * d.s + 0.2;
        if (!this.party) this.combo = 0;
        if (!this.down && Math.abs(d.x - this.x) < reach) { this.combo = 0; this.hurt('bite'); }
        else if (own && !(this.party && Math.abs(d.x - px) < reach + 0.3)) this.leakDog(d.k === 'alpha' ? 4 : d.s > 1.2 ? 2 : 1);
      }
    }
    for (let i = this.E.length - 1; i >= 0; i--) {
      const e = this.E[i];
      if (!e) continue;
      e.x += e.vx * dt; e.z += e.vz * dt; e.r += dt * 12;
      if (Math.abs(e.x) > HW - 0.1) e.vx = -e.vx;
      if (Math.abs(e.z) < 0.4 && Math.abs(e.x - this.x) < 0.38) { this.E.splice(i, 1); this.hurt('bone'); continue; }
      if (e.z > LINE + 1) this.E.splice(i, 1);
    }
    for (let i = this.H.length - 1; i >= 0; i--) {
      const h = this.H[i];
      h.t -= dt;
      if (h.t <= 0) {
        h.z += h.v * dt;
        if (h.k === 'rock' && own) for (const o of this.D.slice()) if (Math.abs(o.z - h.z) < 0.8 && Math.abs(o.x - h.lx) < LW / 2) this.dmgDog(o, 999, true);
        if (!h.hit && Math.abs(h.z) < 0.6 && Math.abs(this.x - h.lx) < LW / 2 + 0.12) { h.hit = true; this.hurt(h.k, h.k === 'rock' && this.endless ? 2 : 1); }
      }
      if (h.z > LINE + 2) this.H.splice(i, 1);
    }
  }
  private moveShots(dt: number): void {
    const st = this.stats();
    for (let i = this.B.length - 1; i >= 0; i--) {
      const b = this.B[i];
      b.l -= dt;
      if (this.R.storm && b.k === 'claw') {
        let best: Dog | null = null, bd = 6;
        for (const d of this.D) { if (b.hit.has(d) || d.z > b.z) continue; const q = Math.hypot(d.x - b.x, d.z - b.z); if (q < bd) { bd = q; best = d; } }
        if (best) b.vx += cl((best.x - b.x) * 30, -40, 40) * dt;
      }
      b.x += b.vx * dt; b.z += b.vz * dt;
      if (Math.abs(b.x) > HW - 0.1) {
        if (b.b > 0) {
          b.b--; b.bn = true; b.vx = -b.vx; b.x = cl(b.x, -HW + 0.1, HW - 0.1);
          if (this.R.chaos && !b.split && b.k === 'yarn') {
            b.split = true;
            this.B.push({ ...b, vx: b.vx * 0.6, vz: b.vz * 1.1, hit: new Set(b.hit), r: b.r * 0.8, dmg: b.dmg * 0.8 });
          }
          this.onSfx('bounce');
        } else { this.B.splice(i, 1); continue; }
      }
      if (b.l <= 0 || b.z < FAR - 4) { this.B.splice(i, 1); continue; }
      let gone = false;
      for (let k = this.D.length - 1; k >= 0; k--) {
        const d = this.D[k];
        if (!d || b.hit.has(d)) continue;
        if (Math.abs(d.x - b.x) < 0.45 * d.s + b.r * 0.6 && Math.abs(d.z - b.z) < 0.35 * d.s + b.r * 0.5) {
          const cr = this.rnd() < st.crit;
          this.onSfx('hit');
          b.hit.add(d);
          const shd = d.shp > 0 && !b.bn;
          this.dmgDog(d, b.dmg * (cr ? 2.5 : 1), b.bn);
          if (shd) { gone = true; break; }
          if (b.p > 0) b.p--; else { gone = true; break; }
        }
      }
      if (!gone && this.boss && Math.abs(this.boss.x - b.x) < 1.3 && Math.abs(this.boss.z - b.z) < 1.1) { gone = true; this.hitBoss(b.dmg); }
      if (!gone) for (let k = this.chests.length - 1; k >= 0; k--) {
        const c = this.chests[k];
        if (Math.abs(c.x - b.x) < 0.45 && Math.abs(c.z - b.z) < 0.45) {
          c.hp -= b.dmg; this.party?.chestHit(c, b.dmg); gone = true; c.flash = 0.07; c.wob = 1; this.onSfx('knock');
          this.bursts.push({ x: c.x, y: 0.45, z: c.z + 0.2, n: 3, c: 0xc08a4a, k: 'wood' });
          if (c.hp <= 0) this.openChest(k);
        }
      }
      if (gone) this.B.splice(i, 1);
    }
    if (this.weapon === 'laser') for (let k = this.chests.length - 1; k >= 0; k--) {
      const c = this.chests[k];
      if (this.beams.some((bm) => Math.abs(bm.x - c.x) < 0.5 && bm.z < c.z)) {
        c.hp -= st.dmg * st.rate * dt; this.party?.chestHit(c, st.dmg * st.rate * dt); c.flash = 0.05; c.wob = Math.max(c.wob, 0.5);
        if (this.rnd() < dt * 6) { this.onSfx('knock'); this.bursts.push({ x: c.x, y: 0.45, z: c.z + 0.2, n: 2, c: 0xc08a4a, k: 'wood' }); }
        if (c.hp <= 0) this.openChest(k);
      }
    }
  }
  openChest(k: number): void {
    const c = this.chests[k];
    if (!this.owner) { c.hp = 0.1; return; } // the lead opens it for everyone
    this.party?.opened(c);
    this.chests.splice(k, 1);
    this.loot(c);
  }
  loot(c: { x: number; z: number }): void {
    this.onSfx('chest');
    // the payoff: splinters, a gold fountain, a light pop, a shockwave and a little camera kick
    this.bursts.push({ x: c.x, y: 0.4, z: c.z, n: 26, c: 0x9a6430, k: 'wood' }, { x: c.x, y: 0.5, z: c.z, n: 40, c: 0xffd24a, k: 'gold' }, { x: c.x, y: 0.05, z: c.z, n: 1, c: 0xffd24a, k: 'ring' });
    this.flashes.push({ x: c.x, z: c.z, c: 0xffc040 });
    this.shake = Math.max(this.shake, 0.22);
    const n = 4;
    for (let i = 0; i < n; i++) this.Cn.push({ x: c.x + this.rnd(-0.5, 0.5), z: c.z + this.rnd(-0.5, 0.5), vy: this.rnd(4, 7), y: 0.6, t: 0 });
    this.pops.push({ x: c.x, z: c.z, txt: '+' + n });
    this.score += 100;
    if (!this.endless) this.xp += 4;
  }
  private moveLoot(dt: number): void {
    for (let i = this.chests.length - 1; i >= 0; i--) { const c = this.chests[i]; c.z += SCR * dt; if (c.z > LINE + 2) this.chests.splice(i, 1); }
    const mag = this.S.magnet > 0 || this.stageClear;
    for (let i = this.Cn.length - 1; i >= 0; i--) {
      const c = this.Cn[i];
      c.t += dt; c.vy = Math.max(-12, c.vy - 12 * dt); c.y = Math.max(0.1, c.y + c.vy * dt);
      if (mag || c.z > -1.5) { const k = Math.min(1, dt * (mag ? 4 + c.t : 8)); c.x += (this.x - c.x) * k; c.z += (0 - c.z) * k; }
      else c.z += SCR * dt;
      if (Math.hypot(c.x - this.x, c.z) < 0.6) { this.coins++; this.onSfx('coin'); this.Cn.splice(i, 1); continue; }
      if (c.z > LINE + 3) this.Cn.splice(i, 1);
    }
  }
}
