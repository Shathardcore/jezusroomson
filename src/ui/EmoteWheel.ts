/**
 * Radial emote wheel.
 *
 * Desktop keeps the pointer lock: mouse movement steers a virtual cursor (fed through
 * `Input.lookSink`), so the camera doesn't spin, the OS cursor never jumps around and
 * nothing has to re-grab the mouse afterwards (Chrome refuses a re-lock for ~1 s).
 * Hold G + flick + release, or tap G, aim and click. 1…0 play an emote right away.
 * Touch / an unlocked mouse use the real pointer position over the wheel.
 */
import { EMOTES, type Emote } from '@/game/Avatar';
import { ICONS, iconSvg } from '@/game/emoteIcons';
import { Audio } from '@/engine/Audio';
import { t } from '@/i18n';

const N = EMOTES.length;
const R0 = 62, R1 = 168, RI = 116; // inner / outer radius, icon ring
const HOLD = 0.22; // s: releasing G later than this picks; a quicker tap keeps the wheel open
const DEAD = 26; // virtual cursor dead zone (px of mouse travel)

const polar = (r: number, a: number): string => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;
function wedge(i: number): string {
  const s = ((i - 0.5) / N) * Math.PI * 2 + 0.012, e = ((i + 0.5) / N) * Math.PI * 2 - 0.012;
  return `M${polar(R0, s)}L${polar(R1, s)}A${R1} ${R1} 0 0 1 ${polar(R1, e)}L${polar(R0, e)}A${R0} ${R0} 0 0 0 ${polar(R0, s)}Z`;
}
const keyLabel = (i: number): string => String((i + 1) % 10);

export class EmoteWheel {
  private sel = -1;
  private vx = 0;
  private vy = 0;
  private openedAt = 0;
  private items: SVGGElement[] = [];
  private needle!: SVGLineElement;
  private name!: HTMLElement;
  private done: ((e: Emote | null) => void) | null = null;

  constructor(private el: HTMLElement) {}

  get isOpen(): boolean {
    return !!this.done;
  }

  open(done: (e: Emote | null) => void): void {
    if (this.done) return;
    this.done = done;
    this.sel = -1;
    this.vx = this.vy = 0;
    this.openedAt = performance.now();
    this.build();
    this.el.hidden = false;
    this.el.classList.remove('on');
    void this.el.offsetWidth;
    this.el.classList.add('on');
    Audio.sfx('ui');
    addEventListener('keydown', this.kd, true);
    addEventListener('keyup', this.ku, true);
    addEventListener('mousedown', this.md, true);
    addEventListener('contextmenu', this.cm, true);
    this.el.addEventListener('pointermove', this.pm);
    this.el.addEventListener('pointerup', this.pu);
  }

  /** Mouse / stick deltas while the pointer is locked. */
  aim(dx: number, dy: number): void {
    this.vx += dx;
    this.vy += dy;
    const l = Math.hypot(this.vx, this.vy);
    if (l > 90) { this.vx *= 90 / l; this.vy *= 90 / l; }
    this.pickByVector(this.vx, this.vy, DEAD);
  }
  /** Confirm the highlighted emote (or close if none). Gamepad A / E. */
  confirm(): void {
    this.finish(this.sel >= 0 ? EMOTES[this.sel] : null);
  }
  close(): void {
    this.finish(null);
  }

  private finish(e: Emote | null): void {
    const d = this.done;
    if (!d) return;
    this.done = null;
    removeEventListener('keydown', this.kd, true);
    removeEventListener('keyup', this.ku, true);
    removeEventListener('mousedown', this.md, true);
    removeEventListener('contextmenu', this.cm, true);
    this.el.removeEventListener('pointermove', this.pm);
    this.el.removeEventListener('pointerup', this.pu);
    this.el.classList.remove('on');
    this.el.hidden = true;
    d(e);
  }

  private kd = (e: KeyboardEvent): void => {
    const digit = /^(Digit|Numpad)(\d)$/.exec(e.code);
    if (digit) {
      const n = +digit[2], i = n === 0 ? 9 : n - 1;
      if (i < N) { e.stopPropagation(); e.preventDefault(); this.finish(EMOTES[i]); }
      return;
    }
    if (e.code === 'KeyG') { e.stopPropagation(); if (!e.repeat) this.confirm(); return; }
    if (e.code === 'Escape' || e.code === 'KeyQ') { e.stopPropagation(); this.close(); }
  };
  private ku = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyG') return;
    e.stopPropagation();
    if ((performance.now() - this.openedAt) / 1000 > HOLD) this.confirm();
  };
  private md = (e: MouseEvent): void => {
    if (!document.pointerLockElement) return; // unlocked: pointerup on the wheel handles it
    e.stopPropagation();
    e.preventDefault();
    if (e.button === 0) this.confirm();
    else this.close();
  };
  private cm = (e: Event): void => { e.preventDefault(); e.stopPropagation(); this.close(); };
  private pm = (e: PointerEvent): void => {
    if (document.pointerLockElement) return;
    const r = this.el.getBoundingClientRect();
    this.pickByVector(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), R0 * (r.width / 380));
  };
  private pu = (e: PointerEvent): void => {
    if (document.pointerLockElement) return;
    this.pm(e);
    this.confirm();
  };

  private pickByVector(x: number, y: number, dead: number): void {
    const l = Math.hypot(x, y);
    const a = Math.atan2(x, -y); // 0 = up, clockwise
    const i = l < dead ? -1 : ((Math.round((a / (Math.PI * 2)) * N) % N) + N) % N;
    this.needle.setAttribute('x2', (Math.sin(a) * Math.min(1, l / dead) * (R0 - 10)).toFixed(1));
    this.needle.setAttribute('y2', (-Math.cos(a) * Math.min(1, l / dead) * (R0 - 10)).toFixed(1));
    if (i === this.sel) return;
    this.sel = i;
    this.items.forEach((g, k) => g.classList.toggle('sel', k === i));
    this.name.textContent = i >= 0 ? t(`emote.${EMOTES[i]}` as never) : '';
    this.name.style.color = i >= 0 ? ICONS[EMOTES[i]].c : '';
    if (i >= 0) Audio.sfx('click');
  }

  private build(): void {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-190 -190 380 380');
    svg.innerHTML = `<circle r="${R1 + 8}" class="ring"/><circle r="${R0 - 6}" class="hub"/>`;
    this.items = EMOTES.map((e, i) => {
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'it');
      g.style.setProperty('--c', ICONS[e].c);
      const a = (i / N) * Math.PI * 2;
      const [ix, iy] = [Math.sin(a) * RI, -Math.cos(a) * RI];
      const [kx, ky] = [Math.sin(a) * (R1 - 13), -Math.cos(a) * (R1 - 13)];
      g.innerHTML = `<path d="${wedge(i)}" class="w"/>`
        + `<g class="ic" transform="translate(${ix.toFixed(1)} ${iy.toFixed(1)})"><g transform="translate(-17 -17)">${iconSvg(e, 34)}</g></g>`
        + `<text x="${kx.toFixed(1)}" y="${(ky + 4).toFixed(1)}" class="k">${keyLabel(i)}</text>`;
      svg.append(g);
      return g;
    });
    this.needle = document.createElementNS(ns, 'line');
    this.needle.setAttribute('class', 'needle');
    this.needle.setAttribute('x1', '0'); this.needle.setAttribute('y1', '0');
    this.needle.setAttribute('x2', '0'); this.needle.setAttribute('y2', '0');
    svg.append(this.needle);
    const mid = document.createElement('div');
    mid.className = 'mid';
    this.name = document.createElement('b');
    const hint = document.createElement('small');
    hint.textContent = t('wheel.hint');
    mid.append(this.name, hint);
    this.el.replaceChildren(svg, mid);
  }
}
