/** In-game overlay: prompt, status line, toasts, roster, chat, emote wheel, fade. */
import { t } from '@/i18n';
import { bindName } from '@/engine/Keys';
import type { PeerInfo } from '@/net/protocol';
import { EmoteWheel } from './EmoteWheel';
import { iconEl, iconUrl } from './icons';
import { rich } from './rich';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Hud {
  private root = $('hud');
  private promptEl = $('prompt');
  private statusEl = $('status');
  private toastsEl = $('toasts');
  private cross = document.querySelector('.cross') as HTMLElement;
  private chatEl = $('chat');
  private chatLog = $('chatLog');
  readonly chatIn = $<HTMLInputElement>('chatIn');
  readonly wheel = new EmoteWheel($('wheel'));
  private fadeEl = $('fade');

  show(v: boolean): void {
    this.root.hidden = !v;
  }
  private promptText = '';
  prompt(text: string | null): void {
    this.promptEl.hidden = !text;
    if (text && this.promptText !== text) { this.promptText = text; this.promptEl.replaceChildren(...rich(dropIcons(text))); }
    this.cross.classList.toggle('on', !!text);
  }
  private statusText = '';
  status(text: string): void {
    if (text === this.statusText) return;
    this.statusText = text;
    this.statusEl.hidden = !text;
    this.statusEl.replaceChildren(...rich(text));
  }
  toast(text: string, gold = false, ms = 3200): void {
    const d = document.createElement('div');
    d.className = 'toast' + (gold ? ' gold' : '');
    const { lead, rest } = splitLead(text);
    if (lead) d.append(iconEl(lead, 'ti'));
    else d.classList.add('bare');
    const body = document.createElement('div');
    body.className = 'tx';
    body.append(...rich(rest));
    d.append(body);
    ms = Math.max(ms, 1800 + rest.length * 38);
    this.toastsEl.append(d);
    while (this.toastsEl.children.length > 4) this.toastsEl.firstElementChild!.remove();
    setTimeout(() => d.classList.add('out'), ms);
    setTimeout(() => d.remove(), ms + 450);
  }
  private offers: { el: HTMLElement; yes: () => void; no: () => void }[] = [];
  /**
   * A question from another player (interaction, event invite): card under the toasts with a countdown.
   * Y accepts / N declines the newest one (rebindable, see Keys), clicking the buttons works with a free mouse.
   * Returns a function that withdraws the card.
   */
  offer(text: string, yes: () => void, no: () => void = () => {}, ms = 12000): () => void {
    const d = document.createElement('div');
    d.className = 'toast offer';
    const body = document.createElement('div');
    body.className = 'tx';
    const { lead, rest } = splitLead(text);
    if (lead) d.append(iconEl(lead, 'ti')); else d.classList.add('bare');
    const keys = document.createElement('div');
    keys.className = 'of-keys';
    const by = document.createElement('button'), bn = document.createElement('button');
    by.append(...rich(t('of.yes', { key: bindName('yes') }))); bn.append(...rich(t('of.no', { key: bindName('no') })));
    keys.append(by, bn);
    const bar = document.createElement('i');
    bar.className = 'of-bar';
    bar.style.animationDuration = ms + 'ms';
    body.append(...rich(rest), keys);
    d.append(body, bar);
    this.toastsEl.append(d);
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      this.offers = this.offers.filter((o) => o.el !== d);
      d.classList.add('out');
      setTimeout(() => d.remove(), 450);
    };
    const entry = { el: d, yes: () => { close(); yes(); }, no: () => { close(); no(); } };
    by.onclick = entry.yes; bn.onclick = entry.no;
    this.offers.push(entry);
    setTimeout(entry.no, ms);
    return close;
  }
  /** Y / N pressed: answer the newest offer. Returns true if there was one. */
  answer(yes: boolean): boolean {
    const o = this.offers[this.offers.length - 1];
    if (!o) return false;
    if (yes) o.yes(); else o.no();
    return true;
  }
  fade(on: boolean): void {
    this.fadeEl.classList.toggle('on', on);
  }
  /** Arrow pointing to a target, angle relative to view (0 = straight ahead), or null to hide. */
  compass(angle: number | null, text = ''): void {
    const el = $('compass');
    el.hidden = angle === null;
    if (angle === null) return;
    (el.firstElementChild as HTMLElement).style.transform = `rotate(${angle}rad)`;
    const lab = el.lastElementChild as HTMLElement;
    lab.textContent = text;
    lab.hidden = !text;
  }
  inventory(icons: string[]): void {
    const el = $('inv');
    el.replaceChildren(...icons.map((i) => { const c = document.createElement('i'); c.append(iconEl(i)); return c; }));
    el.hidden = !icons.length;
  }
  private coinEl: HTMLElement | null = null;
  private coinT = 0;
  /** Token balance pill (top right). `pinned` keeps it visible (city, shops); otherwise it shows for a few seconds on change. */
  coins(text: string, pinned: boolean, gain = 0): void {
    if (!this.coinEl) {
      this.coinEl = document.createElement('div');
      this.coinEl.className = 'coins';
      this.root.append(this.coinEl);
    }
    const el = this.coinEl;
    el.textContent = text;
    el.classList.toggle('on', pinned || gain !== 0);
    if (gain) {
      const g = document.createElement('i');
      g.textContent = (gain > 0 ? '+' : '') + gain;
      g.className = gain > 0 ? 'up' : 'down';
      el.append(g);
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      clearTimeout(this.coinT);
      if (!pinned) this.coinT = window.setTimeout(() => el.classList.remove('on'), 3500);
    }
  }
  dpad(on: boolean): void {
    $('dpad').hidden = !on;
  }

  roster(room: string, peers: PeerInfo[], myId: string, hostId: string): void {
    $('net').hidden = !room;
    $('netRoom').textContent = room ? t('mp.connected', { code: room }) : '';
    const ul = $('netList');
    ul.replaceChildren(
      ...peers.map((p) => {
        const li = document.createElement('li');
        li.textContent = p.name;
        if (p.id === myId) li.className = 'me';
        if (p.id === hostId) {
          const s = document.createElement('small');
          s.textContent = t('mp.host');
          li.append(s);
        }
        return li;
      }),
    );
    this.chatEl.hidden = !room;
  }
  chatLine(name: string, text: string): void {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = name;
    li.append(b, document.createTextNode(text));
    this.chatLog.append(li);
    while (this.chatLog.children.length > 6) this.chatLog.firstElementChild!.remove();
    setTimeout(() => li.classList.add('fade'), 9000);
    setTimeout(() => li.remove(), 10200);
  }
  openChat(onSend: (text: string) => void, onClose: () => void): void {
    const inp = this.chatIn;
    inp.hidden = false;
    inp.placeholder = t('mp.say');
    inp.value = '';
    inp.focus();
    const done = (send: boolean) => {
      inp.removeEventListener('keydown', kd);
      inp.removeEventListener('blur', bl);
      if (send) onSend(inp.value);
      inp.hidden = true;
      inp.blur();
      onClose();
    };
    const kd = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter') done(true);
      else if (e.key === 'Escape') done(false);
    };
    const bl = () => done(false);
    inp.addEventListener('keydown', kd);
    inp.addEventListener('blur', bl);
  }

}

/** Prompts stay plain words: decorative icons in front of an action are dropped. */
const dropIcons = (text: string) => text.replace(/(^| — )(\S{1,3})\s+/gu, (m, pre: string, e: string) => (iconUrl(e) ? pre : m));
/** Splits a leading icon symbol off a message: it goes into the icon slot, the text stays clean. */
function splitLead(text: string): { lead: string | null; rest: string } {
  const m = /^(\S{1,3})\s+/u.exec(text);
  if (m && iconUrl(m[1])) return { lead: m[1].replace('\uFE0F', ''), rest: text.slice(m[0].length) };
  return { lead: null, rest: text };
}
