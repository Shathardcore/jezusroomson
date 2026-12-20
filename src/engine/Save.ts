/**
 * Persistent storage. All keys live under the `jr3.` prefix as JSON.
 * `importLegacy()` copies progress from the classic game (same origin only).
 */
const P = 'jr3.';

export const Save = {
  get<T>(key: string, def: T): T {
    try {
      const v = localStorage.getItem(P + key);
      return v === null ? def : (JSON.parse(v) as T);
    } catch {
      return def;
    }
  },
  set(key: string, val: unknown): void {
    try {
      localStorage.setItem(P + key, JSON.stringify(val));
    } catch {
      /* quota / private mode */
    }
  },
  update<T>(key: string, def: T, fn: (v: T) => T): T {
    const v = fn(Save.get(key, def));
    Save.set(key, v);
    return v;
  },
  /** One-time import of legacy keys (room_nick, room_fp_best, vol...). */
  importLegacy(): void {
    if (Save.get('legacyImported', false)) return;
    try {
      const nick = localStorage.getItem('room_nick');
      if (nick && !Save.get('nick', '')) Save.set('nick', nick);
      const best = JSON.parse(localStorage.getItem('room_fp_best') || 'null');
      if (best && typeof best === 'object') Save.update('best', {} as Record<string, number>, (b) => ({ ...best, ...b }));
      const lang = localStorage.getItem('room_lang');
      if (lang) Save.set('lang', lang);
    } catch {
      /* ignore */
    }
    Save.set('legacyImported', true);
  },
};

export function bestScore(game: string, score: number): { best: number; isNew: boolean } {
  let isNew = false;
  const all = Save.update('best', {} as Record<string, number>, (b) => {
    if (score > (b[game] ?? 0)) {
      isNew = true;
      return { ...b, [game]: score };
    }
    return b;
  });
  return { best: all[game] ?? 0, isNew };
}
