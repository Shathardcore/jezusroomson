/**
 * Token economy: one currency («жетоны», ◈), earned in play and spent in the city shops or wagered in
 * multiplayer. This file is the ONE source of truth for amounts and prices: the guest wallet applies it
 * locally and `npm run econ:sql` turns it into the seed of the server tables (supabase/economy.sql),
 * where signed-in players' balances live. Change a number here → run the script → paste the seed.
 *
 * Earning rules (checked on the server for signed-in players):
 * - `amount` per claim, `bonus` extra when the score beats the player's own best (server keeps bests),
 * - `cap` claims per source per UTC day, `gap` seconds at least between two claims of one source,
 * - `max` the highest plausible score (claims above are rejected), and a daily cap per family.
 */
import type { VKind } from '@/worlds/city/vehicles';

export type Fam = 'rec' | 'win' | 'race' | 'city' | 'daily' | 'mp' | 'bot';
export interface Source { src: string; fam: Fam; amount: number; bonus?: number; cap: number; gap: number; max?: number }

/** Daily cap per family (tokens). */
export const FAM_CAP: Record<Fam, number> = { rec: 500, win: 160, race: 420, city: 250, daily: 240, mp: 600, bot: 120 };

const rec = (id: string, max: number, gap = 45): Source => ({ src: 'rec.' + id, fam: 'rec', amount: 10, bonus: 45, cap: 12, gap, max });
const race = (id: string, minS: number): Source[] => ['gold', 'silver', 'bronze', 'fin'].map((m, i) => ({
  src: `race.${id}.${m}`, fam: 'race' as const, amount: [45, 28, 16, 6][i], cap: 4, gap: minS,
}));

export const SOURCES: Source[] = [
  rec('korr', 2_000_000), rec('meg', 5_000_000, 60), rec('mine', 2_000_000), rec('bsnake', 500_000), rec('snakeland', 5_000_000, 60),
  rec('snake', 2_000, 20), rec('rack', 2_000, 20), rec('rhythm', 2_000_000, 30),
  { src: 'win.t21', fam: 'win', amount: 8, cap: 15, gap: 15 },
  { src: 'win.tea', fam: 'win', amount: 8, cap: 15, gap: 15 },
  ...race('kv', 18), ...race('big', 40), ...race('air', 32), ...race('web', 60),
  { src: 'city.cleared', fam: 'city', amount: 150, cap: 1, gap: 60 },
  { src: 'city.church', fam: 'city', amount: 100, cap: 1, gap: 60 },
  { src: 'city.taxi', fam: 'city', amount: 12, cap: 12, gap: 40 },
  rec('dogs', 400, 30),
  { src: 'daily.0', fam: 'daily', amount: 60, cap: 1, gap: 0 },
  { src: 'daily.1', fam: 'daily', amount: 80, cap: 1, gap: 0 },
  { src: 'daily.2', fam: 'daily', amount: 100, cap: 1, gap: 0 },
  // arena modes with other people (stakes are separate: see the jr_stake/jr_settle functions)
  { src: 'mp.win', fam: 'mp', amount: 40, cap: 10, gap: 60 },
  { src: 'mp.top', fam: 'mp', amount: 20, cap: 10, gap: 60 },
  { src: 'mp.play', fam: 'mp', amount: 8, cap: 15, gap: 60 },
  // the same modes alone with bots
  { src: 'bot.win', fam: 'bot', amount: 20, cap: 5, gap: 60 },
  { src: 'bot.play', fam: 'bot', amount: 5, cap: 8, gap: 60 },
];
export const SOURCE = Object.fromEntries(SOURCES.map((s) => [s.src, s])) as Record<string, Source>;

/** Something the shops sell. `needs` must be owned first; `use` = consumable (spent, never owned). */
export interface Price { id: string; price: number; needs?: string; use?: boolean }

export const CAR_PRICE: Record<VKind, number> = { hatch: 600, sedan: 900, taxi: 1000, pickup: 1300, van: 1400, bus: 2200, sport: 2600 };
export const TUNE_PARTS = ['eng', 'hand', 'nitro'] as const;
export type TunePart = (typeof TUNE_PARTS)[number];
/** Tuning level price = car price × factor (level 1..3). */
const TUNE_K = [0.2, 0.35, 0.55];
export const RIMS = ['steel', 'chrome', 'black', 'gold', 'neon'] as const;
export type Rim = (typeof RIMS)[number];
const RIM_PRICE: Record<Rim, number> = { steel: 0, chrome: 150, black: 200, gold: 450, neon: 600 };
export const PAINT_PRICE = 40;

export const WEAPON_PRICE = { pistol: 0, smg: 450, shotgun: 550, rifle: 850, launcher: 1300 } as const;
export type WeaponId = keyof typeof WEAPON_PRICE;
export const PET_PRICE = { cat: 500, dog: 500, bunny: 400, fox: 800, duck: 650 } as const;
export type PetId = keyof typeof PET_PRICE;
/** Clothes sold in the shop: new shop-only pieces + the achievement pieces (an expensive shortcut). */
export const CLOTH_PRICE: Record<string, number> = {
  'hat.tophat': 300, 'hat.cowboy': 350, 'hat.wizard': 500, 'hat.party': 150,
  'acc.bowtie': 150, 'acc.monocle': 250, 'acc.mask': 300,
  'hat.crown': 1600, 'hat.halo': 1400, 'hat.horns': 900, 'hat.catEars': 700, 'hat.dogEars': 700,
  'top.robe': 800, 'top.apron': 600, 'acc.chain': 700, 'glow': 1200,
};

export const PRICES: Price[] = [
  ...Object.entries(WEAPON_PRICE).filter(([, p]) => p > 0).map(([w, price]) => ({ id: 'w.' + w, price })),
  ...Object.entries(CAR_PRICE).flatMap(([k, price]) => [
    { id: 'car.' + k, price },
    ...TUNE_PARTS.flatMap((p) => TUNE_K.map((f, i) => ({ id: `tune.${k}.${p}.${i + 1}`, price: Math.round((price * f) / 10) * 10, needs: i ? `tune.${k}.${p}.${i}` : 'car.' + k }))),
  ]),
  ...RIMS.filter((r) => RIM_PRICE[r] > 0).map((r) => ({ id: 'rim.' + r, price: RIM_PRICE[r] })),
  { id: 'paint', price: PAINT_PRICE, use: true },
  ...Object.entries(PET_PRICE).map(([p, price]) => ({ id: 'pet.' + p, price })),
  ...Object.entries(CLOTH_PRICE).map(([c, price]) => ({ id: 'cl.' + c, price })),
];
export const PRICE = Object.fromEntries(PRICES.map((p) => [p.id, p])) as Record<string, Price>;
/** Owned by everyone from the start. */
export const FREE_ITEMS = ['w.pistol', 'rim.steel'];

/** Wager sizes offered before a multiplayer match (0 = friendly). */
export const STAKES = [0, 25, 50, 100, 250];
export const MAX_STAKE = 1000;

/**
 * Multiplayer modes the server referees (supabase/wagers.sql, table jr_modes). Results are reported by
 * every staked player and decided by majority on the server, which also pays the `mp.*` rewards
 * (clients can't claim them). `min` = the shortest plausible match in seconds (reports before it are
 * rejected), `max` = the longest (after it + 2 min the server settles with the reports it has),
 * `n` = most players.
 */
export interface MpMode { min: number; max: number; n: number }
export const MP_MODES: Record<string, MpMode> = {
  'ar.ffa': { min: 45, max: 260, n: 8 },
  'ar.zone': { min: 18, max: 180, n: 8 },
  'ar.cap': { min: 52, max: 320, n: 6 },
};

/** Daily tasks: three per UTC day, picked from this pool by the date. `n` = how many times. */
export interface DailyDef { id: string; icon: string; n: number }
export const DAILY_POOL: DailyDef[] = [
  { id: 'race', icon: '🏁', n: 2 },
  { id: 'mini', icon: '🎮', n: 3 },
  { id: 'arena', icon: '🔫', n: 1 },
  { id: 'cards', icon: '🃏', n: 3 },
  { id: 'web', icon: '🕸', n: 1 },
  { id: 'props', icon: '💥', n: 15 },
  { id: 'drive', icon: '🚗', n: 2000 },
  { id: 'record', icon: '🏆', n: 1 },
];
export const utcDay = (d = new Date()): string => d.toISOString().slice(0, 10);
export function dailyFor(day = utcDay()): DailyDef[] {
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = [...DAILY_POOL];
  const out: DailyDef[] = [];
  for (let i = 0; i < 3; i++) { h = (h * 1103515245 + 12345) >>> 0; out.push(pool.splice(h % pool.length, 1)[0]); }
  return out;
}

export const fmtTok = (n: number): string => `◈ ${Math.floor(n).toLocaleString('ru-RU')}`;
