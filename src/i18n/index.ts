import { ru, type Key } from './ru';
import { en } from './en';
import { uk } from './uk';
import { Save } from '@/engine/Save';

export type Lang = 'ru' | 'en' | 'uk';
export const LANGS: { id: Lang; name: string }[] = [
  { id: 'ru', name: 'Русский' },
  { id: 'en', name: 'English' },
  { id: 'uk', name: 'Українська' },
];
const DICTS = { ru, en, uk } as const;

let lang: Lang = (['ru', 'en', 'uk'] as Lang[]).includes(Save.get('lang', 'ru') as Lang) ? Save.get<Lang>('lang', 'ru') : 'ru';
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return lang;
}
export function setLang(l: Lang): void {
  lang = l;
  Save.set('lang', l);
  document.documentElement.lang = l;
  listeners.forEach((f) => f());
}
export function onLang(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
/** Translate a key, substituting {vars}. */
export function t(key: Key, vars?: Record<string, string | number>): string {
  let s: string = (DICTS[lang] as Partial<Record<Key, string>>)[key] ?? ru[key] ?? key;
  if (vars) for (const k in vars) s = s.replaceAll(`{${k}}`, String(vars[k]));
  return s;
}
export type { Key };
