/**
 * NG+ cycles (classic round 8 / 13 / 17). Every time the dog wakes up the depth grows.
 * Depth 1–2: after the epilogue you can start the story again as "КРУГ II" (sepia film)
 * and "КРУГ III" (mirror world: picture and left/right controls flipped). Each cycle is a
 * bit harder (other ring track, faster shells, less time in the city, a ruined room).
 * Depth 3: the dog leads to the padded cell and the true ending, which resets everything.
 */
import { Save } from '@/engine/Save';
import type { Engine } from '@/engine/Engine';
import type { Input } from '@/engine/Input';
import { t } from '@/i18n';
import { ITEMS, type ItemId } from './items';
import type { WorldContext } from './types';

/** Quest flags cleared when the story restarts (outfits, cassettes and achievements stay). */
export const QUEST_FLAGS = ['room.cat0', 'room.cat1', 'room.window', 'city.catsDone'];
const ROMAN = ['I', 'II', 'III', 'IV'];
/** Worlds where the film/mirror look is shown at full strength (the classic softened it elsewhere). */
const FULL = new Set(['room', 'table']);
const STORY = new Set(['room', 'flight', 'city', 'nether', 'table', 'attic', 'pool']);

export const Cycle = {
  /** How many times the dog has woken (0..3). */
  depth: (): number => Save.get('ng', 0),
  /** A cycle is being replayed (set when the story restarts after the epilogue). */
  active: (): boolean => Save.get('ngOn', false),
  /** 0 = normal, 1 = sepia cycle (II), 2 = mirror cycle (III). */
  level(): number {
    return Cycle.active() ? Math.min(2, Cycle.depth()) : 0;
  },
  /** The dog woke up: returns the new depth. */
  wake(): number {
    const d = Math.min(3, Cycle.depth() + 1);
    Save.set('ng', d);
    Save.set('ngOn', false);
    Save.set('ngMax', Math.max(d, Save.get('ngMax', 0)));
    return d;
  },
  /** Restart the story (epilogue cat or "Play again"): the next cycle starts if the dog woke before. */
  begin(ctx: WorldContext): void {
    resetQuest(ctx);
    Save.set('ngOn', Cycle.depth() >= 1);
    const l = Cycle.level();
    if (l) ctx.hud.toast(t('ng.start', { n: ROMAN[l] }), true, 4500);
  },
  /** After the true ending everything starts from scratch. */
  reset(ctx: WorldContext): void {
    resetQuest(ctx);
    Save.set('ng', 0);
    Save.set('ngOn', false);
  },
};

export function resetQuest(ctx: WorldContext): void {
  (Object.keys(ITEMS) as ItemId[]).forEach((id) => ctx.items.take(id));
  QUEST_FLAGS.forEach((f) => ctx.flag(f, false));
}

let badge: HTMLDivElement | null = null;
/** Called by the core on every world change: post FX, mirrored controls and the "КРУГ" badge. */
export function applyCycle(engine: Engine, input: Input, world: string): void {
  const l = STORY.has(world) ? Cycle.level() : 0;
  engine.grade.cycle(l === 1 ? (FULL.has(world) ? 1 : 0.45) : 0, l === 2);
  input.mirror = l === 2;
  if (!badge) {
    badge = document.createElement('div');
    badge.className = 'ng-badge';
    badge.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:26;font:700 12px system-ui,sans-serif;letter-spacing:.42em;padding-left:.42em;color:rgba(255,226,236,.72);text-shadow:0 0 10px rgba(255,60,110,.55);pointer-events:none';
    document.body.append(badge);
  }
  badge.hidden = !l;
  badge.textContent = l ? t('ng.badge', { n: ROMAN[l] }) : '';
}
