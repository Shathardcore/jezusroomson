/** Main menu, multiplayer lobby, settings and pause screens (plain DOM, no framework). */
import { CLASSIC_URL } from '@/config';
import { Audio } from '@/engine/Audio';
import type { Engine, Quality } from '@/engine/Engine';
import type { Input } from '@/engine/Input';
import { BINDS, RESERVED, bindName, captureNextKey, keyName, resetBinds, setBind, type Bind } from '@/engine/Keys';
import { Save } from '@/engine/Save';
import { OUTFITS } from '@/game/outfits';
import { Session } from '@/game/session';
import { ACHIEVEMENTS, GROUPS, RECORDS, achieved, fmtRecord, fromScore, type AchDef, type RecordDef } from '@/game/progress';
import { Boards, type BoardRow } from '@/net/Boards';
import { Account } from '@/net/Account';
import { accountPanel } from './account';
import { makeLogo } from './logo';
import { wardrobePanel } from './Wardrobe';
import { DEFAULT_LOOK, lookToStr } from '@/game/Avatar';
import type { WorldContext } from '@/game/types';
import { LANGS, getLang, setLang, t, type Key } from '@/i18n';

export interface MenuHandlers {
  play(): void;
  host(nick: string, mode: 'free' | 'coop' | 'online'): void;
  /** Pause menu → «Игры» (null when offline). */
  games: (() => void) | null;
  join(code: string, nick: string): void;
  resume(): void;
  leave(): void;
  copyLink(): string | null;
  /** Start a mini-game straight from the Records screen. */
  quick(id: string): void;
  /** Character screen saved: look + fit wire strings. */
  dress(look: string, fit: string): void;
  pet: WorldContext['pet'];
}

type El = HTMLElement;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (El | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  e.append(...kids);
  return e;
}
export const btn = (key: Key, onclick: () => void, cls = '') =>
  h('button', { class: 'btn ' + cls, onclick: () => { Audio.unlock(); Audio.sfx('ui'); onclick(); } }, t(key));

/** Story progress that «Новая игра» clears (unlocks like the web-slinger, NG+ and achievements stay). */
const STORY_FLAGS = ['room.cat0', 'room.cat1', 'room.window', 'room.portalLit', 'city.catsDone', 'city.cleared', 'ne.chaseDone'];
const hasStory = () => Save.get<unknown[]>('inv', []).length > 0 || STORY_FLAGS.some((k) => Save.get<Record<string, boolean>>('flags', {})[k]);

export class Menu {
  private root = document.getElementById('ui')!;
  open = false;

  /** Which screen is up, so sign-in changes can refresh it. */
  private cur: '' | 'main' | 'acc' = '';

  constructor(private engine: Engine, private input: Input, private on: MenuHandlers) {
    Account.on(() => {
      if (!this.open) return;
      if (this.cur === 'main') this.main();
      else if (this.cur === 'acc') this.account(this.accBack);
    });
  }

  private show(el: El, dim = false): void {
    // dimmed screens wrap the panel so it stays a centered card (adding .screen to the panel itself stretched it full-height)
    if (dim) el = h('div', { class: 'screen dim' }, el);
    else el.classList.add('screen');
    const replaced = this.onPanelClose;
    this.onPanelClose = null;
    replaced?.();
    this.root.replaceChildren(el);
    this.open = true;
    this.cur = '';
  }
  close(): void {
    this.root.replaceChildren();
    this.open = false;
    const f = this.onPanelClose;
    this.onPanelClose = null;
    f?.();
  }
  private onPanelClose: (() => void) | null = null;
  /** In-game modal panel (shops, lobbies). Closing it (button or Esc) resumes the game. */
  panel(el: El, onClose?: () => void): void {
    this.show(el, true);
    this.onPanelClose = onClose ?? null;
  }

  main(): void {
    const invite = new URLSearchParams(location.search).get('room');
    const col = h('div', { class: 'col' },
      btn('menu.play', () => (hasStory() ? this.on.play() : this.guestGate(() => this.on.play())), 'primary'),
      ...(hasStory() ? [this.newGameBtn()] : []),
      btn('menu.friends', () => this.friends()),
      btn('menu.character', () => this.wardrobe(() => this.main())),
      btn('menu.progress', () => this.progress(() => this.main())),
      btn('menu.settings', () => this.settings(() => this.main())),
      btn('menu.controls', () => this.controls(() => this.main())),
      this.accountBtn(() => this.main()),
      h('a', { class: 'btn ghost', href: CLASSIC_URL, target: '_blank', rel: 'noopener' }, t('menu.classic')),
    );
    const logo = h('h1', { class: 'logo-wrap' }, makeLogo());
    this.show(h('div', {}, logo, h('p', { class: 'tag' }, t('title.tag')), col));
    this.cur = 'main';
    if (invite) this.join(invite);
  }

  /** «Новая игра»: second press confirms; resets the story (items, quest flags), keeps outfits/records/achievements. */
  private newGameBtn(): El {
    let armed = false;
    const b = h('button', { class: 'btn ghost small' }, t('menu.newGame'));
    b.onclick = () => {
      Audio.unlock(); Audio.sfx('ui');
      if (!armed) { armed = true; b.textContent = t('menu.newGameSure'); return; }
      this.guestGate(() => this.resetStory());
    };
    return b;
  }

  /** A guest starting a new story is told that progress stays in this browser only, with a way to sign in first. */
  private guestGate(go: () => void): void {
    if (Account.user) { go(); return; }
    const card = h('div', { class: 'panel guest-card' },
      h('h2', {}, t('guest.title')),
      h('p', {}, t('guest.body')),
      h('p', { class: 'hint' }, t('guest.hint')),
      h('div', { class: 'col' },
        btn('guest.signin', () => this.account(() => this.main()), 'primary'),
        btn('guest.play', go),
      ),
    );
    this.show(card, true);
  }

  private resetStory(): void {
    {
      const f = { ...Save.get<Record<string, boolean>>('flags', {}) };
      for (const k of STORY_FLAGS) delete f[k];
      Save.set('flags', f);
      Save.set('inv', []);
      Save.set('world', 'room');
      location.reload();
    }
  }

  /** «Аккаунт» / «👤 name» button; the label follows sign-in state. */
  private accountBtn(back: () => void): El {
    const b = btn('menu.account', () => this.account(back), 'acc-btn');
    if (Account.user) b.textContent = '👤 ' + Account.user.name;
    return b;
  }

  private accBack = () => this.main();
  account(back: () => void = () => this.main()): void {
    this.accBack = back;
    this.show(accountPanel(() => this.account(back), back), true);
    this.cur = 'acc';
  }

  private nickField(): { row: El; field: HTMLInputElement; save(): string } {
    const field = h('input', { class: 'field', value: Save.get('nick', '') || 'Player' + Math.floor(Math.random() * 900 + 100), maxLength: 16 });
    const save = () => { const n = field.value.trim().slice(0, 16) || 'Player'; Save.set('nick', n); return n; };
    return { row: h('div', { class: 'row' }, h('label', {}, t('mp.nick')), field), field, save };
  }
  private codeRow(code: string, save: () => string, cls: string): { row: El; field: HTMLInputElement } {
    const field = h('input', { class: 'field code', value: code.toUpperCase(), maxLength: 6, placeholder: 'ABCD' });
    const go = () => { const c = field.value.trim().toUpperCase(); if (c) this.on.join(c, save()); };
    field.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    return { row: h('div', { class: 'row' }, field, btn('mp.join', go, cls)), field };
  }

  /** «Играть с друзьями»: what to play together (a press makes the room), or a friend's code. */
  friends(): void {
    const nick = this.nickField(), code = this.codeRow('', nick.save, 'small');
    const modes = h('div', { class: 'fr-modes' });
    for (const [mode, icon] of [['free', '🏙'], ['coop', '🗝'], ['online', '🎮']] as const) {
      modes.append(h('button', { class: 'lb-game fr-mode', onclick: () => { Audio.unlock(); Audio.sfx('ui'); this.on.host(nick.save(), mode); } },
        h('span', { class: 'pico' }, icon), h('b', {}, t(`fr.${mode}`)), h('small', {}, t(`fr.d.${mode}`))));
    }
    this.show(h('div', { class: 'panel fr' },
      h('h2', {}, t('menu.friends')), nick.row, modes,
      h('p', { class: 'hint' }, t('mp.orJoin')), code.row,
      btn('menu.back', () => this.main(), 'ghost small'),
    ), true);
  }

  /** Came by an invite link: the room itself knows its mode. */
  private join(code: string): void {
    const nick = this.nickField(), row = this.codeRow(code, nick.save, 'primary small');
    this.show(h('div', { class: 'panel' }, h('h2', {}, t('menu.friends')), h('p', { class: 'hint' }, t('mp.about.join')), nick.row, row.row, btn('menu.back', () => this.main(), 'ghost small')), true);
    nick.field.focus();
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

  /** Character screen (appearance slider, hair, separate clothes, sets). */
  wardrobe(back: () => void): void {
    this.show(wardrobePanel({
      look: Save.get('look', lookToStr(DEFAULT_LOOK)),
      fit: Save.get('outfit', 'default'),
      pet: this.on.pet,
      apply: (l, f) => this.on.dress(l, f),
      back,
    }), true);
  }

  /** Records + achievements on one laconic panel with two tabs; a record opens its leaderboard. */
  progress(back: () => void, tab: 'rec' | 'ach' = 'rec'): void {
    void Boards.sync();
    const got = ACHIEVEMENTS.filter(achieved).length;
    const tabs = h('div', { class: 'seg tabs' });
    for (const [id, label] of [['rec', t('pr.records')], ['ach', `${t('pr.ach')} ${got}/${ACHIEVEMENTS.length}`]] as const) {
      const b = h('button', { textContent: label, onclick: () => { Audio.sfx('ui'); this.progress(back, id); } });
      b.setAttribute('aria-pressed', String(id === tab));
      tabs.append(b);
    }
    const body = tab === 'rec' ? this.recordList(back) : this.badgeCase(got);
    this.show(h('div', { class: 'panel wide prog' }, h('h2', {}, t('menu.progress')), tabs, body, btn('menu.back', back, 'ghost small')), true);
  }

  private quickBtn(r: RecordDef): El {
    return h('button', { class: 'btn small pgo', onclick: (e: Event) => { e.stopPropagation(); Audio.unlock(); Audio.sfx('ui'); this.on.quick(r.id); } }, '▶ ' + t('pr.play'));
  }

  /** Records grouped by place (story order); every activity is listed, unplayed ones dimmed. */
  private recordList(back: () => void): El {
    const list = h('div', { class: 'plist' }, h('p', { class: 'hint' }, t('pr.hint')));
    for (const g of GROUPS) {
      const recs = RECORDS.filter((r) => r.group === g);
      if (!recs.length) continue;
      list.append(h('div', { class: 'pgrp' }, t(('pr.g.' + g) as Key)));
      for (const r of recs) {
        const v = r.value(), extra = r.extra?.();
        const hidden = r.secret && !(v > 0) && !r.quick?.unlocked();
        const val = h('div', { class: 'pval' }, h('b', {}, v ? fmtRecord(r, v) : '—'), h('small', {}, v ? (r.unit ? t(r.unit) : '') : t('pr.unplayed')));
        if (extra) val.append(h('small', { class: 'pext' }, '⏱ ' + extra));
        const row = h('button', { class: 'prow rec' + (v ? '' : ' none') }, h('span', { class: 'pico' }, hidden ? '🔒' : r.icon), h('div', { class: 'pname' }, hidden ? '???' : t(r.name), hidden ? h('small', {}, t('pr.hidden')) : ''), val);
        if (r.quick?.unlocked()) row.append(this.quickBtn(r));
        if (hidden) row.disabled = true;
        else {
          row.append(h('span', { class: 'pmore' }));
          row.onclick = () => { Audio.unlock(); Audio.sfx('ui'); this.board(r, back); };
        }
        list.append(row);
      }
    }
    return list;
  }

  /** One record's online leaderboard: top 20 + my place. */
  board(r: RecordDef, back: () => void): void {
    const mine = r.value();
    const head = h('div', { class: 'lbhead' },
      h('span', { class: 'pico' }, r.icon),
      h('div', { class: 'pname' }, h('b', {}, t(r.name)), h('small', {}, t(('pr.g.' + r.group) as Key))),
      h('div', { class: 'pval' }, h('small', {}, t('pr.lb.mine')), h('b', {}, mine ? fmtRecord(r, mine) : '—')));
    if (r.quick?.unlocked()) head.append(this.quickBtn(r));
    const list = h('div', { class: 'plist lb' }, h('p', { class: 'hint' }, t('pr.lb.loading')));
    const foot = h('div', { class: 'lbfoot' });
    if (!Account.user) foot.append(h('p', { class: 'hint' }, t('pr.lb.guest')), btn('pr.lb.signin', () => this.account(() => this.board(r, back)), 'small'));
    const backBtn = h('button', { class: 'btn ghost small', onclick: () => { Audio.sfx('ui'); this.progress(back, 'rec'); } }, '‹ ' + t('pr.lb.back'));
    this.show(h('div', { class: 'panel wide prog' }, h('h2', {}, t('pr.records')), head, list, foot, backBtn), true);
    const row = (x: BoardRow) => h('div', { class: 'lbrow' + (x.me ? ' me' : '') + (x.r <= 3 ? ' p' + x.r : '') },
      h('span', { class: 'lbr' }, String(x.r)), h('span', { class: 'lbn' }, x.n + (x.me ? ` · ${t('pr.lb.you')}` : '')), h('b', {}, fmtRecord(r, fromScore(r, x.s))));
    void (async () => {
      try {
        await Boards.sync();
        const d = await Boards.get(r.id);
        if (!list.isConnected) return;
        list.replaceChildren();
        if (!d.top.length) list.append(h('p', { class: 'hint' }, t('pr.lb.empty')));
        for (const x of d.top) list.append(row(x));
        if (d.me && !d.top.some((x) => x.me)) list.append(h('div', { class: 'lbgap' }, '···'), row({ r: d.me.r, n: Account.user?.name ?? '', s: d.me.s, me: true }));
        if (Account.user) foot.replaceChildren(h('p', { class: 'hint' }, d.me ? t('pr.lb.place', { r: d.me.r, n: d.total }) : t('pr.lb.notYet')));
      } catch (e) {
        console.warn('[boards]', e);
        if (list.isConnected) list.replaceChildren(h('p', { class: 'hint' }, t('pr.lb.off')));
      }
    })();
  }

  /** Achievements as a showcase of badges: earned ones first; tap a badge to read it. */
  private badgeCase(got: number): El {
    const bar = h('div', { class: 'pbar' }, h('i', {}));
    (bar.firstChild as HTMLElement).style.width = `${(got / ACHIEVEMENTS.length) * 100}%`;
    const info = h('div', { class: 'binfo' }, h('p', { class: 'hint' }, t('pr.a.pick')));
    const grid = h('div', { class: 'badges' });
    const sorted = [...ACHIEVEMENTS.filter(achieved), ...ACHIEVEMENTS.filter((a) => !achieved(a))];
    const pick = (a: AchDef, el: El) => {
      grid.querySelectorAll('.badge').forEach((x) => x.classList.toggle('sel', x === el));
      const ok = achieved(a), open = ok || !a.secret;
      const outfit = OUTFITS.find((o) => o.unlock === a.flag);
      info.replaceChildren(
        h('span', { class: 'pico' + (ok ? ' gold' : '') }, open ? a.icon : '🔒'),
        h('div', { class: 'pname' }, h('b', {}, open ? t(a.name) : '???'), h('small', {}, open ? t(a.desc) : t('pr.secret')), outfit && open ? h('small', { class: 'prew' }, '👕 ' + t('pr.reward', { name: outfit.name })) : ''),
        h('span', { class: 'pchk' }, ok ? '✓' : ''));
    };
    for (const a of sorted) {
      const ok = achieved(a), open = ok || !a.secret;
      const el = h('button', { class: 'badge' + (ok ? ' ok' : '') + (open ? '' : ' secret') },
        h('span', { class: 'medal' }, h('span', { class: 'pico' }, open ? a.icon : '🔒')),
        h('span', { class: 'bname' }, open ? t(a.name) : '???'));
      el.onclick = () => { Audio.sfx('ui'); pick(a, el); };
      el.onmouseenter = () => pick(a, el);
      grid.append(el);
    }
    return h('div', { class: 'bcase' }, bar, grid, info);
  }

  controls(back: () => void): void {
    captureNextKey(null);
    const note = h('p', { class: 'hint' }, t('ctl.hint'));
    const grid = h('div', { class: 'binds' });
    const draw = () => {
      grid.replaceChildren();
      for (const b of BINDS) {
        const key = h('button', { class: 'kbd', textContent: bindName(b.id) });
        key.onclick = () => {
          Audio.sfx('ui');
          grid.querySelectorAll('.kbd').forEach((k) => k.classList.remove('wait'));
          key.classList.add('wait');
          key.textContent = t('ctl.wait');
          captureNextKey((code) => {
            if (code === 'Escape') { draw(); return; }
            if (RESERVED(code)) { note.textContent = t('ctl.reserved') + ': ' + keyName(code); Audio.sfx('bad'); draw(); return; }
            const swapped: Bind | null = setBind(b.id, code);
            note.textContent = swapped ? t('ctl.swapped', { a: t(`ctl.b.${swapped}` as Key), k: bindName(swapped) }) : t('ctl.hint');
            Audio.sfx('click');
            draw();
          });
        };
        grid.append(h('label', {}, t(`ctl.b.${b.id}` as Key)), key);
      }
    };
    draw();
    const leave = () => { captureNextKey(null); back(); };
    this.show(h('div', { class: 'panel' }, h('h2', {}, t('menu.controls')), note, grid, h('p', { class: 'hint' }, t('ctl.fixed')),
      h('div', { class: 'row' }, btn('menu.back', leave, 'ghost small'), btn('ctl.reset', () => { resetBinds(); note.textContent = t('ctl.hint'); draw(); }, 'ghost small'))), true);
  }

  pause(): void {
    const items: El[] = [btn('menu.resume', () => this.on.resume(), 'primary')];
    if (this.on.games) items.push(btn(Session.mode === 'free' ? 'lb.where' : 'fr.online', this.on.games));
    const link = this.on.copyLink();
    if (link) items.push(btn('mp.copy', () => { void navigator.clipboard?.writeText(link); this.toastInPlace(t('mp.copied')); }));
    items.push(btn('menu.character', () => this.wardrobe(() => this.pause())), btn('menu.progress', () => this.progress(() => this.pause())), btn('menu.settings', () => this.settings(() => this.pause())), btn('menu.controls', () => this.controls(() => this.pause())), btn('menu.leave', () => this.on.leave(), 'ghost'));
    this.show(h('div', { class: 'col' }, ...items), true);
  }
  private toastInPlace(text: string): void {
    const d = h('div', { class: 'toast' }, text);
    d.style.cssText = 'position:fixed;left:50%;bottom:40px;transform:translateX(-50%)';
    this.root.append(d);
    setTimeout(() => d.remove(), 1800);
  }
}
