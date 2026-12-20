/** Character outfits. Add new ones here; `unlock` is a flag name required to wear it. */
export interface Outfit {
  id: string;
  name: string;
  shirt: number;
  pants: number;
  skin: number;
  hair: number;
  shoes: number;
  hat?: 'cap' | 'crown' | 'halo' | 'horns' | 'beanie' | 'catEars' | 'dogEars';
  hatColor?: number;
  glow?: boolean;
  unlock?: string;
}

export const OUTFITS: Outfit[] = [
  { id: 'default', name: 'Обычный', shirt: 0x5b8fd9, pants: 0x3a4a63, skin: 0xe8b98f, hair: 0x3a2a1e, shoes: 0x1e1b28 },
  { id: 'hoodie', name: 'Худи', shirt: 0x2b2540, pants: 0x1e1b28, skin: 0xe8b98f, hair: 0x3a2a1e, shoes: 0xeeeeee, hat: 'beanie', hatColor: 0x5be3a8 },
  { id: 'sport', name: 'Спорт', shirt: 0xff5a5a, pants: 0xeeeeee, skin: 0xd9a37a, hair: 0x111111, shoes: 0xff5a5a, hat: 'cap', hatColor: 0xff5a5a },
  { id: 'night', name: 'Ночной', shirt: 0x14111f, pants: 0x14111f, skin: 0xc9a07a, hair: 0x6a3cff, shoes: 0x6a3cff, glow: true },
  { id: 'king', name: 'Король', shirt: 0x8a1a2a, pants: 0x2a1a3a, skin: 0xe8b98f, hair: 0xd9b45a, shoes: 0x2a1a0a, hat: 'crown', hatColor: 0xffd24a, unlock: 'ach.snake20' },
  { id: 'angel', name: 'Ангел', shirt: 0xf4f0ff, pants: 0xe8e2ff, skin: 0xf0c8a0, hair: 0xf2d38a, shoes: 0xffffff, hat: 'halo', hatColor: 0xffe58a, unlock: 'ach.simon10' },
  { id: 'smith', name: 'Кузнец', shirt: 0x6a4a3a, pants: 0x3a2a22, skin: 0xd9a37a, hair: 0x2a1a10, shoes: 0x1a1210, hat: 'beanie', hatColor: 0x8a2a1a, unlock: 'city.cleared' },
  { id: 'imp', name: 'Бесёнок', shirt: 0x3a0a0a, pants: 0x1a0505, skin: 0xd96a5a, hair: 0x111111, shoes: 0x111111, hat: 'horns', hatColor: 0x2a0a0a, unlock: 'ach.rack25' },
  { id: 'castaway', name: 'Робинзон', shirt: 0xf2e6c8, pants: 0x3a6a8a, skin: 0xc98a5a, hair: 0x6a4a2a, shoes: 0xc98a5a, hat: 'cap', hatColor: 0xff9a1f, unlock: 'story.end' },
  { id: 'pup', name: 'Пёсель', shirt: 0xb77a45, pants: 0x8a5a35, skin: 0xe2bd86, hair: 0x54382b, shoes: 0x54382b, hat: 'dogEars', hatColor: 0x54382b, unlock: 'story.dog' },
  { id: 'catlover', name: 'Кошатник', shirt: 0xff9a3a, pants: 0x2a2a30, skin: 0xe8b98f, hair: 0xf0f0f0, shoes: 0xff9a3a, hat: 'catEars', hatColor: 0xff9a3a, unlock: 'ach.catrun' },
];
export const outfitById = (id: string): Outfit => OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];
