/** In-game overlay: prompt, status line, toasts, roster, chat, emote wheel, fade. */
import { t } from '@/i18n';
import type { PeerInfo } from '@/net/protocol';
import { EMOTES, type Emote } from '@/game/Avatar';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const EMOJI: Record<Emote, string> = { wave: '👋', dance: '💃', laugh: '😂', heart: '❤️', angry: '😠', sit: '🪑' };

export class Hud {
  private root = $('hud');
  private promptEl = $('prompt');
  private statusEl = $('status');
  private toastsEl = $('toasts');
  private cross = document.querySelector('.cross') as HTMLElement;
  private chatEl = $('chat');
  private chatLog = $('chatLog');
  readonly chatIn = $<HTMLInputElement>('chatIn');
  private wheel = $('wheel');
  private fadeEl = $('fade');

  show(v: boolean): void {
    this.root.hidden = !v;
  }
  prompt(text: string | null): void {
    this.promptEl.hidden = !text;
    if (text && this.promptEl.textContent !== text) this.promptEl.textContent = text;
    this.cross.classList.toggle('on', !!text);
  }
  status(text: string): void {
    this.statusEl.textContent = text;
  }
  toast(text: string, gold = false, ms = 3200): void {
    const d = document.createElement('div');
    d.className = 'toast' + (gold ? ' gold' : '');
    d.textContent = text;
    this.toastsEl.append(d);
    setTimeout(() => d.classList.add('out'), ms);
    setTimeout(() => d.remove(), ms + 450);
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
    el.lastElementChild!.textContent = text;
  }
  inventory(icons: string[]): void {
    const el = $('inv');
    el.textContent = icons.join(' ');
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
  openWheel(onPick: (e: Emote) => void, onClose: () => void): void {
    const w = this.wheel;
    w.hidden = false;
    w.replaceChildren(
      ...EMOTES.map((e, i) => {
        const b = document.createElement('button');
        const a = (i / EMOTES.length) * Math.PI * 2 - Math.PI / 2;
        b.style.left = 150 + Math.cos(a) * 105 + 'px';
        b.style.top = 150 + Math.sin(a) * 105 + 'px';
        b.innerHTML = `${EMOJI[e]}<small></small>`;
        b.querySelector('small')!.textContent = t(`emote.${e}` as never);
        b.onclick = () => { close(); onPick(e); };
        return b;
      }),
    );
    const close = () => {
      w.hidden = true;
      removeEventListener('keydown', kd, true);
      onClose();
    };
    const kd = (e: KeyboardEvent) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= EMOTES.length) { e.stopPropagation(); close(); onPick(EMOTES[n - 1]); }
      else if (e.code === 'KeyG' || e.code === 'Escape') { e.stopPropagation(); close(); }
    };
    addEventListener('keydown', kd, true);
  }
}
