/** Main menu, multiplayer lobby, settings and pause screens (plain DOM, no framework). */
import { CLASSIC_URL } from '@/config';
import { Audio } from '@/engine/Audio';
import type { Engine, Quality } from '@/engine/Engine';
import type { Input } from '@/engine/Input';
import { Save } from '@/engine/Save';
import { makeLogo } from './logo';
import { LANGS, getLang, setLang, t, type Key } from '@/i18n';

export interface MenuHandlers {
  play(): void;
  host(nick: string): void;
  join(code: string, nick: string): void;
  resume(): void;
  leave(): void;
  copyLink(): string | null;
}

type El = HTMLElement;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (El | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  e.append(...kids);
  return e;
}
const btn = (key: Key, onclick: () => void, cls = '') =>
  h('button', { class: 'btn ' + cls, onclick: () => { Audio.unlock(); Audio.sfx('ui'); onclick(); } }, t(key));

export class Menu {
  private root = document.getElementById('ui')!;
  open = false;

  constructor(private engine: Engine, private input: Input, private on: MenuHandlers) {}

  private show(el: El, dim = false): void {
    el.classList.add('screen');
    if (dim) el.classList.add('dim');
    this.root.replaceChildren(el);
    this.open = true;
  }
  close(): void {
    this.root.replaceChildren();
    this.open = false;
  }

  main(): void {
    const invite = new URLSearchParams(location.search).get('room');
    const col = h('div', { class: 'col' },
      btn('menu.play', () => this.on.play(), 'primary'),
      btn('menu.multiplayer', () => this.lobby(invite ?? '')),
      btn('menu.settings', () => this.settings(() => this.main())),
      btn('menu.controls', () => this.controls(() => this.main())),
      h('a', { class: 'btn ghost', href: CLASSIC_URL, target: '_blank', rel: 'noopener' }, t('menu.classic')),
    );
    const logo = h('h1', { class: 'logo-wrap' }, makeLogo());
    this.show(h('div', {}, logo, h('p', { class: 'tag' }, t('title.tag')), col));
    if (invite) this.lobby(invite);
  }

  lobby(code = ''): void {
    const nick = h('input', { class: 'field', value: Save.get('nick', '') || 'Player' + Math.floor(Math.random() * 900 + 100), maxLength: 16 });
    const codeIn = h('input', { class: 'field code', value: code.toUpperCase(), maxLength: 6, placeholder: 'ABCD' });
    const save = () => { const n = nick.value.trim().slice(0, 16) || 'Player'; Save.set('nick', n); return n; };
    const panel = h('div', { class: 'panel' },
      h('h2', {}, t('mp.title')),
      h('div', { class: 'row' }, h('label', {}, t('mp.nick')), nick),
      btn('mp.create', () => this.on.host(save()), 'primary'),
      h('div', { class: 'row' }, codeIn, btn('mp.join', () => codeIn.value.trim() && this.on.join(codeIn.value.trim().toUpperCase(), save()), 'small')),
      h('p', { class: 'hint' }, t('mp.codeHint')),
      btn('menu.back', () => this.main(), 'ghost small'),
    );
    this.show(panel, true);
    (code ? nick : codeIn).focus();
  }

  connecting(): void {
    this.show(h('div', { class: 'panel' }, h('h2', {}, t('mp.connecting')), h('i', { class: 'spin' })), true);
  }

  settings(back: () => void): void {
    const seg = <T extends string>(opts: [T, string][], cur: T, set: (v: T) => void) => {
      const s = h('div', { class: 'seg' });
      for (const [v, label] of opts) {
        const b = h('button', { textContent: label, onclick: () => { set(v); s.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); } });
        b.setAttribute('aria-pressed', String(v === cur));
        s.append(b);
      }
      return s;
    };
    const range = (min: number, max: number, step: number, val: number, set: (v: number) => void) => {
      const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(val) });
      r.oninput = () => set(+r.value);
      return r;
    };
    const panel = h('div', { class: 'panel' },
      h('h2', {}, t('menu.settings')),
      h('div', { class: 'row' }, h('label', {}, t('set.quality')),
        seg<Quality>([['low', t('set.q.low')], ['medium', t('set.q.medium')], ['high', t('set.q.high')]], this.engine.quality, (q) => this.engine.applyQuality(q))),
      h('div', { class: 'row' }, h('label', {}, t('set.volume')), range(0, 1, 0.05, Save.get('vol', 0.8), (v) => { Save.set('vol', v); Audio.applyVolume(); })),
      h('div', { class: 'row' }, h('label', {}, t('set.music')), range(0, 1, 0.05, Save.get('music', 0.5), (v) => { Save.set('music', v); Audio.applyVolume(); })),
      h('div', { class: 'row' }, h('label', {}, t('set.sens')), range(0.3, 2.5, 0.05, this.input.sens, (v) => { this.input.sens = v; Save.set('sens', v); })),
      h('div', { class: 'row' }, h('label', {}, t('set.fov')), range(55, 100, 1, Save.get('fov', 72), (v) => Save.set('fov', v))),
      h('div', { class: 'row' }, h('label', {}, t('set.invertFlight')),
        seg<'0' | '1'>([['0', '—'], ['1', '✓']], this.input.invertFlight ? '1' : '0', (v) => { this.input.invertFlight = v === '1'; Save.set('invertFlight', this.input.invertFlight); })),
      h('div', { class: 'row' }, h('label', {}, t('set.lang')),
        seg(LANGS.map((l) => [l.id, l.name] as [typeof l.id, string]), getLang(), (l) => { setLang(l); this.settings(back); })),
      btn('menu.back', back, 'ghost small'),
    );
    this.show(panel, true);
  }

  controls(back: () => void): void {
    const keys: Key[] = ['ctl.move', 'ctl.jump', 'ctl.use', 'ctl.quit', 'ctl.view', 'ctl.emote', 'ctl.chat', 'ctl.menu'];
    this.show(h('div', { class: 'panel' }, h('h2', {}, t('menu.controls')), h('div', { class: 'ctl' }, ...keys.map((k) => h('div', {}, t(k)))), btn('menu.back', back, 'ghost small')), true);
  }

  pause(): void {
    const items: El[] = [btn('menu.resume', () => this.on.resume(), 'primary')];
    const link = this.on.copyLink();
    if (link) items.push(btn('mp.copy', () => { void navigator.clipboard?.writeText(link); this.toastInPlace(t('mp.copied')); }));
    items.push(btn('menu.settings', () => this.settings(() => this.pause())), btn('menu.controls', () => this.controls(() => this.pause())), btn('menu.leave', () => this.on.leave(), 'ghost'));
    this.show(h('div', { class: 'col' }, ...items), true);
  }
  private toastInPlace(text: string): void {
    const d = h('div', { class: 'toast' }, text);
    d.style.cssText = 'position:fixed;left:50%;bottom:40px;transform:translateX(-50%)';
    this.root.append(d);
    setTimeout(() => d.remove(), 1800);
  }
}
