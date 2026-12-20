/**
 * Unified input: keyboard + mouse (pointer lock), touch (joystick + look), gamepad.
 * Gameplay code reads `move`, `run`, `consumeLook()` and listens for `action` events.
 */
import { Emitter } from './events';
import { installKeys } from './Keys';
import { Save } from './Save';

export type Action = 'use' | 'jump' | 'quit' | 'view' | 'emote' | 'chat' | 'menu' | 'up' | 'down' | 'left' | 'right';
type Events = { action: Action; lock: boolean };

const KEYMAP: Record<string, Action> = {
  KeyE: 'use',
  Space: 'jump',
  KeyQ: 'quit',
  KeyV: 'view',
  KeyG: 'emote',
  Enter: 'chat',
  Escape: 'menu',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
const DIR_KEYS: Record<string, Action> = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };

export class Input extends Emitter<Events> {
  readonly touch = matchMedia('(pointer:coarse)').matches;
  private keys = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private joy = { x: 0, y: 0 };
  private padPrev: boolean[] = [];
  /** When true (chat open, menus), gameplay input is ignored. */
  blocked = false;
  /** When true, WASD also fires up/down/left/right actions (mini-games). */
  dirActions = false;
  sens = Save.get('sens', 1);
  /** Flip pitch controls when flying (dragon, planes): W climbs instead of diving. */
  invertFlight = Save.get('invertFlight', false);

  constructor(private canvas: HTMLCanvasElement) {
    super();
    installKeys(); // must be the first key listener: it translates rebound keys to the default codes below
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'Escape' || (!this.blocked && e.code === 'Enter')) {
        this.emit('action', KEYMAP[e.code]);
        return;
      }
      if (this.blocked) return;
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (!e.repeat) {
        const a = KEYMAP[e.code] ?? (this.dirActions ? DIR_KEYS[e.code] : undefined);
        if (a) this.emit('action', a);
      }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => this.emit('lock', this.locked));
    addEventListener('mousemove', (e) => {
      if (this.locked) this.addLook(e.movementX, e.movementY);
    });
    // right button is held like a key ('Mouse2'): web line in the city
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => { if (e.button === 2 && this.locked && !this.blocked) this.keys.add('Mouse2'); });
    addEventListener('mouseup', (e) => { if (e.button === 2) this.keys.delete('Mouse2'); });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || this.blocked || this.noLock) return;
      if (this.locked) { this.keys.add('Mouse0'); if (this.mouseUse) this.emit('action', 'use'); }
      else this.lock();
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.keys.delete('Mouse0'); });
    if (this.touch) this.setupTouch();
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }
  lock(): void {
    if (this.touch) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true }) as unknown as Promise<void> | undefined;
      p?.catch?.(() => this.canvas.requestPointerLock());
    } catch {
      /* ignore */
    }
  }
  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  /** NG+ mirror cycle: the picture is flipped, so left/right input is flipped too. */
  mirror = false;
  /** Left click also means "use" (E). Off while a gun is drawn: the click shoots instead. */
  mouseUse = true;
  /** Keeper (top-down) view: clicks don't grab the mouse. */
  noLock = false;
  /** Autopilot / keeper movement, overrides the keys when set. */
  auto: { x: number; y: number } | null = null;
  /** While set (emote wheel), look input goes here instead of turning the camera. */
  lookSink: ((dx: number, dy: number) => void) | null = null;
  addLook(dx: number, dy: number): void {
    if (this.lookSink) { this.lookSink(dx, dy); return; }
    this.lookX += (this.mirror ? -dx : dx) * this.sens;
    this.lookY += dy * this.sens;
  }
  consumeLook(): [number, number] {
    const r: [number, number] = [this.lookX, this.lookY];
    this.lookX = this.lookY = 0;
    return r;
  }
  /** Movement on the XZ plane in local space: x = strafe right, y = forward. */
  get move(): { x: number; y: number } {
    if (this.blocked) return { x: 0, y: 0 };
    if (this.auto) return this.auto;
    const k = this.keys;
    let x = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    let y = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    x += this.joy.x;
    y += this.joy.y;
    const gp = this.gamepad();
    if (gp) {
      x += dz(gp.axes[0]);
      y -= dz(gp.axes[1]);
    }
    if (this.mirror) x = -x;
    const l = Math.hypot(x, y);
    return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  /** Raw key state by KeyboardEvent.code (vehicles etc). */
  held(code: string): boolean {
    return !this.blocked && this.keys.has(code);
  }
  get run(): boolean {
    return !this.blocked && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Math.hypot(this.joy.x, this.joy.y) > 0.92);
  }

  private gamepad(): Gamepad | null {
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) if (p) return p;
    return null;
  }
  /** Poll gamepad buttons + right stick; call once per frame. */
  pollGamepad(dt: number): void {
    const gp = this.gamepad();
    if (!gp) return;
    this.addLook(dz(gp.axes[2]) * 900 * dt, dz(gp.axes[3]) * 900 * dt);
    // triggers/bumpers held like keys ('Pad7' = right trigger or RB: web line)
    if (gp.buttons[7]?.pressed || gp.buttons[5]?.pressed) this.keys.add('Pad7'); else this.keys.delete('Pad7');
    if (gp.buttons[6]?.pressed) this.keys.add('Pad6'); else this.keys.delete('Pad6');
    const map: [number, Action][] = [[0, 'jump'], [2, 'use'], [1, 'quit'], [3, 'view'], [9, 'menu'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'], [4, 'emote']];
    for (const [i, a] of map) {
      const p = !!gp.buttons[i]?.pressed;
      if (p && !this.padPrev[i] && !this.blocked) this.emit('action', a);
      this.padPrev[i] = p;
    }
  }

  private setupTouch(): void {
    document.body.classList.add('touch');
    const joyEl = document.getElementById('joy')!;
    const knob = document.getElementById('knob')!;
    let joyId: number | null = null;
    let lookId: number | null = null;
    let lx = 0;
    let ly = 0;
    const setJoy = (e: PointerEvent) => {
      const r = joyEl.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const l = Math.hypot(dx, dy);
      if (l > 1) {
        dx /= l;
        dy /= l;
      }
      this.joy = { x: dx, y: -dy };
      knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
    };
    joyEl.addEventListener('pointerdown', (e) => {
      joyId = e.pointerId;
      joyEl.setPointerCapture(e.pointerId);
      setJoy(e);
    });
    joyEl.addEventListener('pointermove', (e) => e.pointerId === joyId && setJoy(e));
    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== joyId) return;
      joyId = null;
      this.joy = { x: 0, y: 0 };
      knob.style.transform = '';
    };
    joyEl.addEventListener('pointerup', endJoy);
    joyEl.addEventListener('pointercancel', endJoy);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || lookId !== null) return;
      lookId = e.pointerId;
      lx = e.clientX;
      ly = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      this.addLook((e.clientX - lx) * 1.6, (e.clientY - ly) * 1.6);
      lx = e.clientX;
      ly = e.clientY;
    });
    const endLook = (e: PointerEvent) => e.pointerId === lookId && (lookId = null);
    this.canvas.addEventListener('pointerup', endLook);
    this.canvas.addEventListener('pointercancel', endLook);
    document.querySelectorAll<HTMLElement>('[data-act]').forEach((b) =>
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.emit('action', b.dataset.act as Action);
      }),
    );
  }
}

function dz(v: number | undefined): number {
  return v && Math.abs(v) > 0.15 ? v : 0;
}
