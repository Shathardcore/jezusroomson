/**
 * Clothing. A `Fit` is what a character wears: separate top / bottom / shoes / hat / accessory, each with
 * its own colour, plus skin and hair colour. `OUTFITS` are ready-made presets; an achievement that unlocks
 * a preset also unlocks its distinctive pieces for free mixing in the wardrobe.
 */
export const TOPS = ['tee', 'long', 'hoodie', 'tank', 'jacket', 'apron', 'robe'] as const;
export const BOTTOMS = ['jeans', 'joggers', 'shorts', 'skirt'] as const;
export const SHOES = ['sneakers', 'boots', 'bare'] as const;
export const HATS = ['none', 'cap', 'beanie', 'crown', 'halo', 'horns', 'catEars', 'dogEars', 'tophat', 'cowboy', 'wizard', 'party'] as const;
export const ACCS = ['none', 'glasses', 'shades', 'headphones', 'scarf', 'chain', 'bowtie', 'monocle', 'mask'] as const;
export type TopKind = (typeof TOPS)[number];
export type BottomKind = (typeof BOTTOMS)[number];
export type ShoeKind = (typeof SHOES)[number];
export type HatKind = (typeof HATS)[number];
export type AccKind = (typeof ACCS)[number];

export interface Fit {
  top: TopKind; topC: number;
  bottom: BottomKind; bottomC: number;
  shoe: ShoeKind; shoeC: number;
  hat: HatKind; hatC: number;
  acc: AccKind; accC: number;
  skin: number; hairC: number;
  /** Secondary colour: jacket shirt, apron leather, hoodie pocket. 0 = automatic. */
  trimC: number;
  glow: boolean;
}

/** Preset outfit (kept for NPCs, unlock rewards and old saves). Kinds default to tee + jeans + sneakers. */
export interface Outfit {
  id: string;
  name: string;
  shirt: number;
  pants: number;
  skin: number;
  hair: number;
  shoes: number;
  hat?: Exclude<HatKind, 'none'>;
  hatColor?: number;
  glow?: boolean;
  unlock?: string;
  top?: TopKind;
  bottom?: BottomKind;
  shoe?: ShoeKind;
  acc?: AccKind;
  accColor?: number;
  trim?: number;
}

export const OUTFITS: Outfit[] = [
  { id: 'default', name: 'Обычный', shirt: 0x5b8fd9, pants: 0x3a4a63, skin: 0xe8b98f, hair: 0x3a2a1e, shoes: 0x1e1b28 },
  { id: 'hoodie', name: 'Худи', shirt: 0x2b2540, pants: 0x1e1b28, skin: 0xe8b98f, hair: 0x3a2a1e, shoes: 0xeeeeee, hat: 'beanie', hatColor: 0x5be3a8, top: 'hoodie', bottom: 'joggers' },
  { id: 'sport', name: 'Спорт', shirt: 0xff5a5a, pants: 0xeeeeee, skin: 0xd9a37a, hair: 0x111111, shoes: 0xff5a5a, hat: 'cap', hatColor: 0xff5a5a, top: 'tank', bottom: 'shorts' },
  { id: 'night', name: 'Ночной', shirt: 0x14111f, pants: 0x14111f, skin: 0xc9a07a, hair: 0x6a3cff, shoes: 0x6a3cff, glow: true, top: 'jacket', trim: 0x6a3cff, acc: 'shades', accColor: 0x14111f },
  { id: 'king', name: 'Король', shirt: 0x8a1a2a, pants: 0x2a1a3a, skin: 0xe8b98f, hair: 0xd9b45a, shoes: 0x2a1a0a, hat: 'crown', hatColor: 0xffd24a, unlock: 'ach.snake20', top: 'robe', shoe: 'boots', acc: 'chain', accColor: 0xffd24a },
  { id: 'angel', name: 'Ангел', shirt: 0xf4f0ff, pants: 0xe8e2ff, skin: 0xf0c8a0, hair: 0xf2d38a, shoes: 0xffffff, hat: 'halo', hatColor: 0xffe58a, unlock: 'ach.simon10', top: 'robe', shoe: 'bare' },
  { id: 'smith', name: 'Кузнец', shirt: 0x6a4a3a, pants: 0x3a2a22, skin: 0xd9a37a, hair: 0x2a1a10, shoes: 0x1a1210, hat: 'beanie', hatColor: 0x8a2a1a, unlock: 'city.cleared', top: 'apron', trim: 0x4a2e1e, shoe: 'boots' },
  { id: 'imp', name: 'Бесёнок', shirt: 0x3a0a0a, pants: 0x1a0505, skin: 0xd96a5a, hair: 0x111111, shoes: 0x111111, hat: 'horns', hatColor: 0x2a0a0a, unlock: 'ach.rack25', top: 'long', bottom: 'joggers' },
  { id: 'castaway', name: 'Робинзон', shirt: 0xf2e6c8, pants: 0x3a6a8a, skin: 0xc98a5a, hair: 0x6a4a2a, shoes: 0xc98a5a, hat: 'cap', hatColor: 0xff9a1f, unlock: 'story.end', top: 'tank', bottom: 'shorts', shoe: 'bare' },
  { id: 'pup', name: 'Пёсель', shirt: 0xb77a45, pants: 0x8a5a35, skin: 0xe2bd86, hair: 0x54382b, shoes: 0x54382b, hat: 'dogEars', hatColor: 0x54382b, unlock: 'story.dog', top: 'hoodie' },
  { id: 'catlover', name: 'Кошатник', shirt: 0xff9a3a, pants: 0x2a2a30, skin: 0xe8b98f, hair: 0xf0f0f0, shoes: 0xff9a3a, hat: 'catEars', hatColor: 0xff9a3a, unlock: 'ach.catrun', bottom: 'skirt', acc: 'headphones', accColor: 0x2a2a30 },
];
export const outfitById = (id: string): Outfit => OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];

export function fitFromOutfit(o: Outfit): Fit {
  return {
    top: o.top ?? 'tee', topC: o.shirt, bottom: o.bottom ?? 'jeans', bottomC: o.pants, shoe: o.shoe ?? 'sneakers', shoeC: o.shoes,
    hat: o.hat ?? 'none', hatC: o.hatColor ?? 0xffffff, acc: o.acc ?? 'none', accC: o.accColor ?? 0x222222,
    skin: o.skin, hairC: o.hair, trimC: o.trim ?? 0, glow: !!o.glow,
  };
}

/** Pieces that need no unlock. Everything else is unlocked by a preset that uses it. */
const FREE: Record<string, true> = {
  'top.tee': true, 'top.long': true, 'top.hoodie': true, 'top.tank': true, 'top.jacket': true,
  'bottom.jeans': true, 'bottom.joggers': true, 'bottom.shorts': true, 'bottom.skirt': true,
  'shoe.sneakers': true, 'shoe.boots': true, 'shoe.bare': true,
  'hat.none': true, 'hat.cap': true, 'hat.beanie': true,
  'acc.none': true, 'acc.glasses': true, 'acc.shades': true, 'acc.headphones': true, 'acc.scarf': true,
};
/** Is a piece (`slot.kind`, e.g. "hat.crown") available, given a flag lookup and shop ownership (`cl.hat.crown`)? */
export function pieceUnlocked(slot: 'top' | 'bottom' | 'shoe' | 'hat' | 'acc', kind: string, flag: (f: string) => boolean, owns: (item: string) => boolean = () => false): boolean {
  if (FREE[`${slot}.${kind}`] || owns(`cl.${slot}.${kind}`)) return true;
  return OUTFITS.some((o) => (!o.unlock || flag(o.unlock)) && fitFromOutfit(o)[slot] === kind);
}
/** Which preset unlocks a piece (for the lock hint). */
export const pieceSource = (slot: 'top' | 'bottom' | 'shoe' | 'hat' | 'acc', kind: string): Outfit | undefined =>
  OUTFITS.find((o) => o.unlock && fitFromOutfit(o)[slot] === kind);

const hex = (n: number): string => n.toString(16).padStart(6, '0');
/** Wire / save form: "f1|tee.5b8fd9|jeans.3a4a63|sneakers.1e1b28|cap.ff5a5a|none.222222|e8b98f|3a2a1e|0|0". */
export function fitToStr(f: Fit): string {
  return ['f1', `${f.top}.${hex(f.topC)}`, `${f.bottom}.${hex(f.bottomC)}`, `${f.shoe}.${hex(f.shoeC)}`, `${f.hat}.${hex(f.hatC)}`, `${f.acc}.${hex(f.accC)}`,
    hex(f.skin), hex(f.hairC), hex(f.trimC), f.glow ? 1 : 0].join('|');
}
/** Parse a fit string, or a preset id (old saves / old clients). Unknown parts fall back to the default. */
export function fitFromStr(s: string | undefined | null): Fit {
  const d = fitFromOutfit(OUTFITS[0]);
  if (!s || !s.startsWith('f1|')) return fitFromOutfit(outfitById(s ?? 'default'));
  const p = s.split('|');
  const col = (v: string | undefined, def: number): number => { const n = parseInt(v ?? '', 16); return Number.isFinite(n) && n >= 0 && n <= 0xffffff ? n : def; };
  const pick = <T extends string>(list: readonly T[], v: string | undefined, def: T): T => ((list as readonly string[]).includes(v ?? '') ? (v as T) : def);
  const kv = (i: number): [string | undefined, string | undefined] => { const [k, c] = (p[i] ?? '').split('.'); return [k, c]; };
  const [tk, tc] = kv(1), [bk, bc] = kv(2), [sk, sc] = kv(3), [hk, hc] = kv(4), [ak, ac] = kv(5);
  return {
    top: pick(TOPS, tk, d.top), topC: col(tc, d.topC), bottom: pick(BOTTOMS, bk, d.bottom), bottomC: col(bc, d.bottomC),
    shoe: pick(SHOES, sk, d.shoe), shoeC: col(sc, d.shoeC), hat: pick(HATS, hk, d.hat), hatC: col(hc, d.hatC), acc: pick(ACCS, ak, d.acc), accC: col(ac, d.accC),
    skin: col(p[6], d.skin), hairC: col(p[7], d.hairC), trimC: col(p[8], 0), glow: p[9] === '1',
  };
}
