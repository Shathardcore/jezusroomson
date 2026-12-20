/** Key-hint text in the common HUD style (used by the HUD, mini-game cards and help lines). */

/** Words that are keys even when longer than a letter (the left side of «X — action»). */
const KEY_WORDS = /^(пробел|space|shift|l-shift|r-shift|ctrl|alt|esc|enter|tab|пкм|лкм|колесо|мышь|клик|mouse|lmb|rmb|wheel|click|f\d+|[↑↓←→⌫]+)$/i;
const isKey = (k: string) => k.length <= 3 || /^[A-Z0-9]{1,6}$/.test(k) || k.includes('/') || /^\d[–-]\d$/.test(k) || KEY_WORDS.test(k);
/**
 * HUD text → nodes in the common style: «a · b» become separate segments and «E — action» becomes a key cap
 * followed by its action, so every hint in the game reads the same way.
 */
export function rich(text: string): Node[] {
  const out: Node[] = [];
  const parts = text.split(/\s·\s|,\s(?=[^\s,—·]{1,10} — )/);
  parts.forEach((p, i) => {
    const seg = document.createElement('span');
    seg.className = 'hs';
    const m = /^([^\s,—·]{1,10}) — ([\s\S]+)$/.exec(p.trim());
    if (m && isKey(m[1])) {
      const k = document.createElement('kbd');
      k.className = 'k';
      k.textContent = m[1];
      seg.append(k, m[2]);
    } else seg.textContent = p;
    out.push(seg);
    if (i < parts.length - 1) { const d = document.createElement('i'); d.className = 'sep'; out.push(d); }
  });
  return out;
}

/** Fills an element with key-hint text. */
export function setRich(el: HTMLElement, text: string): HTMLElement {
  el.replaceChildren(...rich(text));
  el.classList.add('rich');
  return el;
}
