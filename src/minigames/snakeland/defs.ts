/** «Змеиный край» data: biomes, snakes, weapons, upgrade branches, enemies, meta upgrades. */
export interface Biome { base: string; alt: string; tall: string; liq: string; sol: string; tree: string; trunk: string; cactus?: boolean; ice?: boolean; lava?: boolean; en: EKind[]; boss: { c: string; c2: string; at: BossAtk[] } }
export type EKind = 'mouse' | 'beetle' | 'hedge' | 'frog' | 'hawk' | 'scorp' | 'slug' | 'crab' | 'fbug' | 'shade';
export type BossAtk = 'charge' | 'summon' | 'slam' | 'ring';
export const BI: Biome[] = [
  { base: '#5fae4e', alt: '#79c25a', tall: '#3f8c3a', liq: '#3d8fd6', sol: '#7a7f8a', tree: '#2f7a3a', trunk: '#6b4a2a', en: ['mouse', 'beetle', 'hedge', 'frog', 'hawk'], boss: { c: '#b98a52', c2: '#5a3e22', at: ['charge', 'summon', 'slam'] } },
  { base: '#e2c27a', alt: '#d4a95e', tall: '#b9a04f', liq: '#3fa6c9', sol: '#a7744a', tree: '#3f9a4a', trunk: '#2f7a3a', cactus: true, en: ['mouse', 'scorp', 'beetle', 'hawk', 'hedge'], boss: { c: '#c9773a', c2: '#6a3a1a', at: ['charge', 'ring', 'slam'] } },
  { base: '#4f6e45', alt: '#5b7d3f', tall: '#3a5a33', liq: '#355a50', sol: '#58534a', tree: '#2d4a2c', trunk: '#3e3022', en: ['frog', 'slug', 'mouse', 'beetle', 'hawk'], boss: { c: '#c8d0d8', c2: '#3a4650', at: ['ring', 'summon', 'slam', 'charge'] } },
  { base: '#dfeaf2', alt: '#c4d9e8', tall: '#a9c2d4', liq: '#5a8fc0', sol: '#7f8ea0', tree: '#3e6b5a', trunk: '#5a4a3a', ice: true, en: ['crab', 'hawk', 'beetle', 'hedge', 'mouse'], boss: { c: '#8a6f62', c2: '#e8e0d0', at: ['slam', 'ring', 'charge'] } },
  { base: '#4a3a36', alt: '#5c4640', tall: '#6b4a3a', liq: '#ff6a2a', sol: '#2c2424', tree: '#3a2a26', trunk: '#2a1e1a', lava: true, en: ['fbug', 'scorp', 'hawk', 'crab', 'beetle'], boss: { c: '#ff5a2a', c2: '#ffd04a', at: ['ring', 'slam', 'charge', 'summon'] } },
];
export type CId = 'uzh' | 'vip' | 'boa' | 'cob' | 'neo' | 'gold';
export interface Char { id: CId; col: [string, string]; hp: number; sp: number; w: WId; len: number; crit?: number; bodyK?: number; hood?: boolean; dmgK?: number; coinK?: number; quake?: number; req?: number }
export const CH: Char[] = [
  { id: 'uzh', col: ['#3fae5a', '#f2d64b'], hp: 100, sp: 5.2, w: 'spit', len: 7 },
  { id: 'vip', col: ['#d0563a', '#2b1d1a'], hp: 75, sp: 6.4, w: 'spit', crit: 0.15, len: 6 },
  { id: 'boa', col: ['#8a6a3a', '#e0bb70'], hp: 150, sp: 4.5, w: 'fang', bodyK: 2, len: 10 },
  { id: 'cob', col: ['#2c3a5a', '#e8c24a'], hp: 95, sp: 5, w: 'fan', hood: true, len: 7 },
  { id: 'neo', col: ['#6ee7c0', '#ff6fd8'], hp: 90, sp: 5.6, w: 'bolt', dmgK: 1.15, len: 7, req: 3 },
  { id: 'gold', col: ['#f5c542', '#fff3b0'], hp: 110, sp: 5.4, w: 'egg', coinK: 2, quake: 1, len: 8, req: 5 },
];
export type WId = 'spit' | 'fan' | 'fang' | 'egg' | 'bolt' | 'thorn';
export const WP: Record<WId, { i: string; cd: number; dmg: number; passive?: boolean; cost: number }> = {
  spit: { i: '💧', cd: 0.3, dmg: 10, cost: 0 },
  fan: { i: '🌿', cd: 0.7, dmg: 8, cost: 80 },
  fang: { i: '🦷', cd: 1, dmg: 18, cost: 120 },
  egg: { i: '🥚', cd: 1.45, dmg: 24, cost: 160 },
  bolt: { i: '⚡', cd: 0.7, dmg: 19, cost: 220 },
  thorn: { i: '🌵', cd: 0, dmg: 11, passive: true, cost: 280 },
};
export const WIDS = Object.keys(WP) as WId[];
export type BKey = 'dmg' | 'rate' | 'size' | 'cnt' | 'prc' | 'bnc' | 'spd' | 'spc';
export const BR: Record<BKey, { i: string; max: number }> = {
  dmg: { i: '💥', max: 8 }, rate: { i: '⏱', max: 8 }, size: { i: '⭕', max: 5 }, cnt: { i: '➕', max: 5 },
  prc: { i: '➶', max: 4 }, bnc: { i: '↩', max: 4 }, spd: { i: '🚀', max: 4 }, spc: { i: '✨', max: 5 },
};
export const BRW: Record<WId, BKey[]> = {
  spit: ['dmg', 'rate', 'size', 'cnt', 'prc', 'bnc', 'spd', 'spc'], fan: ['dmg', 'rate', 'size', 'cnt', 'prc', 'bnc', 'spc'], fang: ['dmg', 'rate', 'size', 'cnt', 'spd', 'spc'],
  egg: ['dmg', 'rate', 'size', 'cnt', 'bnc', 'spc'], bolt: ['dmg', 'rate', 'cnt', 'bnc', 'spc'], thorn: ['dmg', 'rate', 'size', 'cnt', 'spc'],
};
export const EN: Record<EKind, { hp: number; sp: number; r: number; xp: number; dmg: number; col: string; fly?: boolean }> = {
  mouse: { hp: 6, sp: 3.2, r: 0.28, xp: 1, dmg: 0, col: '#b8aca0' },
  beetle: { hp: 20, sp: 2.5, r: 0.34, xp: 2, dmg: 10, col: '#3a3550' },
  hedge: { hp: 30, sp: 1.6, r: 0.4, xp: 3, dmg: 14, col: '#7a5a3a' },
  frog: { hp: 18, sp: 2, r: 0.34, xp: 2, dmg: 10, col: '#5ac04a' },
  hawk: { hp: 16, sp: 4.2, r: 0.4, xp: 3, dmg: 14, col: '#8a6a4a', fly: true },
  scorp: { hp: 26, sp: 2.1, r: 0.38, xp: 3, dmg: 10, col: '#c08a3a' },
  slug: { hp: 34, sp: 1.2, r: 0.42, xp: 3, dmg: 10, col: '#9ac05a' },
  crab: { hp: 42, sp: 2, r: 0.44, xp: 4, dmg: 12, col: '#7ab0d8' },
  fbug: { hp: 14, sp: 3.6, r: 0.32, xp: 2, dmg: 18, col: '#ff7a2a' },
  shade: { hp: 70, sp: 4.6, r: 0.4, xp: 0, dmg: 26, col: '#2a1a3a' },
};
export type PerkId = 'fangs' | 'flex' | 'hide' | 'spring' | 'longer' | 'sense' | 'crit' | 'venom' | 'molt' | 'quake';
export const PERKS: Record<PerkId, string> = { fangs: '💪', flex: '💨', hide: '❤️', spring: '⤴', longer: '🐍', sense: '🧲', crit: '🎯', venom: '⏱', molt: '🌿', quake: '💥' };
export type UpKey = 'hp' | 'dmg' | 'sp' | 'mag';
export const UPS: [UpKey, string][] = [['hp', '❤️'], ['dmg', '💪'], ['sp', '💨'], ['mag', '🧲']];
export const upCost = (lv: number) => 30 * (lv + 1) + lv * lv * 10;
export interface Meta { up: Partial<Record<UpKey, number>>; sc: number; best: number; bestLv: number; maxPl: number; ch: CId; wp: WId; wo: Partial<Record<WId, boolean>>; wave?: boolean }
export const META0: Meta = { up: {}, sc: 0, best: 0, bestLv: 0, maxPl: 0, ch: 'uzh', wp: 'spit', wo: {} };
