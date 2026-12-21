/**
 * Rebindable keyboard controls.
 *
 * All gameplay code (worlds, mini-games, Input) keeps reading the DEFAULT key codes (`KeyE`, `Space`, …).
 * This layer sits in front of everything as the first capture listener on `window`: when the player
 * pressed a rebound key, the real event is swallowed and a copy carrying the default code is dispatched
 * instead. So new content gets rebinding for free as long as it uses the default codes from `BINDS`.
 * Saved under `jr3.keys` as `{ bind: code }` (only changed entries).
 */
import { Save } from './Save';

export type Bind = 'fwd' | 'back' | 'left' | 'right' | 'run' | 'jump' | 'use' | 'quit' | 'view' | 'emote' | 'chat' | 'horn' | 'keeper' | 'web' | 'rotate' | 'yes' | 'no' | 'map';

/** Order here = order in the Controls screen. */
export const BINDS: { id: Bind; def: string }[] = [
  { id: 'fwd', def: 'KeyW' },
  { id: 'back', def: 'KeyS' },
  { id: 'left', def: 'KeyA' },
  { id: 'right', def: 'KeyD' },
  { id: 'run', def: 'ShiftLeft' },
  { id: 'jump', def: 'Space' },
  { id: 'use', def: 'KeyE' },
  { id: 'quit', def: 'KeyQ' },
  { id: 'view', def: 'KeyV' },
  { id: 'emote', def: 'KeyG' },
  { id: 'chat', def: 'Enter' },
  { id: 'horn', def: 'KeyH' },
  { id: 'keeper', def: 'KeyK' },
  { id: 'web', def: 'KeyF' },
  { id: 'rotate', def: 'KeyR' },
  { id: 'yes', def: 'KeyY' },
  { id: 'no', def: 'KeyN' },
  { id: 'map', def: 'KeyM' },
];

/** Keys that keep their fixed meaning (pause, card picks 1–9, mini-game pause). */
export const RESERVED = (code: string) => code === 'Escape' || code === 'KeyP' || code === 'Tab' || /^(Digit|Numpad)\d$/.test(code) || /^F\d+$/.test(code) || code.startsWith('Meta') || code.startsWith('OS');

let user: Partial<Record<Bind, string>> = Save.get('keys', {});
/** physical code → default code it should act as (null = swallow) */
let remap = new Map<string, string | null>();

function rebuild(): void {
  remap = new Map();
  const taken = new Set<string>();
  for (const b of BINDS) {
    const code = codeOf(b.id);
    taken.add(code);
    if (code !== b.def) remap.set(code, b.def);
  }
  // a default key whose action moved elsewhere (and nobody took it) does nothing
  for (const b of BINDS) if (!taken.has(b.def)) remap.set(b.def, null);
}

export function codeOf(id: Bind): string {
  return user[id] ?? BINDS.find((b) => b.id === id)!.def;
}

/** Assign `code` to `id`; if another action used it, that action gets `id`'s old key (swap). Returns the swapped action. */
export function setBind(id: Bind, code: string): Bind | null {
  const old = codeOf(id);
  const other = BINDS.find((b) => b.id !== id && codeOf(b.id) === code)?.id ?? null;
  const next = { ...user, [id]: code };
  if (other) next[other] = old;
  for (const b of BINDS) if (next[b.id] === b.def) delete next[b.id];
  user = next;
  Save.set('keys', user);
  rebuild();
  return other;
}
export function resetBinds(): void {
  user = {};
  Save.set('keys', user);
  rebuild();
}

let layout: Map<string, string> | null = null;
/** Human label for a key code, using the real keyboard layout when the browser exposes it. */
export function keyName(code: string): string {
  const fixed: Record<string, string> = {
    Space: 'Space', Enter: 'Enter', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt', AltRight: 'R-Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backspace: '⌫', CapsLock: 'Caps',
  };
  if (fixed[code]) return fixed[code];
  const l = layout?.get(code);
  if (l && l.trim()) return l.toUpperCase();
  return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}
export const bindName = (id: Bind) => keyName(codeOf(id));

/** While set, the Controls screen is listening for a new key and gets the raw event. */
let capture: ((code: string) => void) | null = null;
export function captureNextKey(cb: ((code: string) => void) | null): void {
  capture = cb;
}

const synthetic = new WeakSet<Event>();
const isText = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable);

/** Install once, before any other key listener. */
export function installKeys(): void {
  rebuild();
  void (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.()
    .then((m) => (layout = m))
    .catch(() => {});
  const handle = (e: KeyboardEvent) => {
    if (synthetic.has(e)) return;
    if (capture && e.type === 'keydown') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const cb = capture;
      capture = null;
      cb(e.code);
      return;
    }
    if (isText(e.target) || !remap.has(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const to = remap.get(e.code);
    if (!to) return;
    const copy = new KeyboardEvent(e.type, {
      code: to, key: e.key, repeat: e.repeat, bubbles: true, cancelable: true,
      shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey,
    });
    synthetic.add(copy);
    (e.target ?? window).dispatchEvent(copy);
  };
  addEventListener('keydown', handle, true);
  addEventListener('keyup', handle, true);
}
