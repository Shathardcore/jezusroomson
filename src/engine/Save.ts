/**
 * Persistent storage. All keys live under the `jr3.` prefix as JSON.
 * `importLegacy()` copies progress from the classic game (same origin only).
 */
const P = 'jr3.';

/** Story keys and flags held in memory instead of localStorage (online mode, see game/session.ts). */
let box: { keys: Record<string, unknown>; flags: Record<string, boolean> } | null = null;
/** Flags that are the player's own whatever the mode: achievements, seen hints. */
const OWN_FLAG = /^(ach\.|ui\.|tut\.)/;

function read<T>(key: string, def: T): T {
  try {
    const v = localStorage.getItem(P + key);
    return v === null ? def : (JSON.parse(v) as T);
  } catch {
    return def;
  }
}
function write(key: string, val: unknown): void {
  try {
    localStorage.setItem(P + key, JSON.stringify(val));
  } catch {
    /* quota / private mode */
  }
}

export const Save = {
  /** Start (seed values) or stop (null) keeping story progress in memory only. */
  sandbox(keys: Record<string, unknown> | null, flags: Record<string, boolean> = {}): void {
    box = keys ? { keys: { ...keys }, flags: { ...flags } } : null;
  },
  get<T>(key: string, def: T): T {
    if (box && key in box.keys) return box.keys[key] as T;
    if (box && key === 'flags') {
      const own = Object.entries(read<Record<string, boolean>>('flags', {})).filter(([k]) => OWN_FLAG.test(k));
      return { ...Object.fromEntries(own), ...box.flags } as T;
    }
    return read(key, def);
  },
  set(key: string, val: unknown): void {
    if (box && key in box.keys) { box.keys[key] = val; return; }
    if (box && key === 'flags') {
      const f = val as Record<string, boolean>, real = { ...read<Record<string, boolean>>('flags', {}) };
      for (const k in f) if (OWN_FLAG.test(k)) real[k] = f[k]; else box.flags[k] = f[k];
      write('flags', real);
      return;
    }
    write(key, val);
  },
  update<T>(key: string, def: T, fn: (v: T) => T): T {
    const v = fn(Save.get(key, def));
    Save.set(key, v);
    return v;
  },
  /** One-time import of legacy settings only (nick, language): progress and records start fresh. */
  importLegacy(): void {
    if (Save.get('legacyImported', false)) return;
    try {
      const nick = localStorage.getItem('room_nick');
      if (nick && !Save.get('nick', '')) Save.set('nick', nick);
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
