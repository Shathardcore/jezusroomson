/** Quest items (per player, persisted). Icons are emoji to stay asset-free. */
import { Save } from '@/engine/Save';

export const ITEMS = {
  stone: { icon: '🪨', name: 'Камень' },
  key: { icon: '🗝️', name: 'Ключ от подвала' },
  scrap: { icon: '🔩', name: 'Металлолом' },
  hammer: { icon: '🔨', name: 'Молот' },
  ring: { icon: '💍', name: 'Кольцо от чердака' },
  lighter: { icon: '🔥', name: 'Зажигалка' },
  orange: { icon: '🍊', name: 'Апельсин' },
  crystal: { icon: '💎', name: 'Зелёный кристалл' },
} as const;
export type ItemId = keyof typeof ITEMS;

const listeners = new Set<() => void>();
export const Items = {
  list(): ItemId[] {
    return Save.get<ItemId[]>('inv', []);
  },
  has(id: ItemId): boolean {
    return Items.list().includes(id);
  },
  give(id: ItemId): boolean {
    if (Items.has(id)) return false;
    Save.set('inv', [...Items.list(), id]);
    listeners.forEach((f) => f());
    return true;
  },
  take(id: ItemId): void {
    Save.set('inv', Items.list().filter((x) => x !== id));
    listeners.forEach((f) => f());
  },
  onChange(f: () => void): () => void {
    listeners.add(f);
    return () => listeners.delete(f);
  },
};
