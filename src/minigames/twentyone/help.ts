/**
 * Shared bits for the attic card tables (21 and tea): a «how to play» card that opens by itself
 * the first time, a big round-result banner and a heart-loss shake.
 */
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** «?» button + rules card. `lines` are i18n keys; the card auto-opens once per game (Save `<id>.rulesSeen`). */
export function rulesCard(root: HTMLElement, id: string, title: Key, lines: Key[]) {
  const card = el('div', 'rules21');
  card.append(el('h3', '', t(title)));
  const ol = el('ol');
  for (const k of lines) ol.append(el('li', '', t(k)));
  const ok = el('button', 'b21 pri', t('t21.rulesOk'));
  card.append(ol, ok);
  const btn = el('button', 'rules21-btn', '?');
  btn.title = t('t21.rules');
  const open = (v: boolean) => { card.classList.toggle('open', v); if (!v) Save.set(id + '.rulesSeen', true); };
  btn.addEventListener('click', () => open(!card.classList.contains('open')));
  ok.addEventListener('click', () => open(false));
  root.append(btn, card);
  if (!Save.get(id + '.rulesSeen', false)) open(true);
  return { toggle: () => open(!card.classList.contains('open')) };
}

/** Big centred banner (round won / lost / tie), replays its animation on every call. */
export function banner(root: HTMLElement) {
  const b = el('div', 'res21');
  root.append(b);
  return (title: string, sub: string, kind: 'ok' | 'bad' | 'tie') => {
    b.replaceChildren(el('b', '', title), el('small', '', sub));
    b.className = 'res21';
    void b.offsetWidth;
    b.className = 'res21 show ' + kind;
  };
}
