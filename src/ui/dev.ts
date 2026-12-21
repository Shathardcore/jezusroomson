import { Cycle } from '../game/cycle';
import { keeper } from '../game/keeper';
/**
 * Tester panel, only with `?dev` in the URL (remembered until `?dev=0`).
 * Every world opens from here, and every interactable of the current world
 * (mini-games, doors, quest objects) can be teleported to or used directly.
 * F2 or the DEV button toggles it. Not translated on purpose: it is a tool, not game UI.
 */
import { Save } from '@/engine/Save';
import type { Input } from '@/engine/Input';
import type { Game } from '@/game/Game';
import { ITEMS, Items, type ItemId } from '@/game/items';
import { t } from '@/i18n';
import { WORLDS } from '@/worlds';
import { PARTY } from '@/minigames/party';

const WORLD_NAMES: Record<string, string> = {
  room: 'Комната', flight: 'Полёт', city: 'Город', nether: 'Незер', table: 'Стол (напёрстки)',
  attic: 'Чердак (21, чай)', pool: 'Бассейн (Которидор)', epilogue: 'Эпилог', island: 'Остров (Мегалодон)',
  pad: 'Мягкая палата (концовка)', backrooms: 'Бэкрумы', arena: 'Арена (крыша)', drawn: 'Нарисованный мир (кооп)',
};

export function initDev(game: Game, input: Input, start: () => Promise<void>): void {
  const css = document.createElement('style');
  css.textContent = `
  .dev-btn{position:fixed;right:10px;top:10px;z-index:60;font:600 12px system-ui;padding:6px 10px;border-radius:8px;border:1px solid #ffd23c88;background:#1a1030cc;color:#ffd23c;cursor:pointer}
  .dev{position:fixed;right:10px;top:44px;z-index:60;width:min(340px,92vw);max-height:84vh;overflow:auto;padding:12px;border-radius:12px;background:#140c26f0;border:1px solid #ffffff22;color:#eee;font:13px system-ui}
  .dev h3{margin:10px 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#ffd23c}
  .dev .g{display:flex;flex-wrap:wrap;gap:6px}
  .dev button{font:inherit;padding:5px 8px;border-radius:7px;border:1px solid #ffffff2a;background:#2a1d4a;color:#fff;cursor:pointer}
  .dev button:hover{background:#3d2a6a}
  .dev .it{display:flex;align-items:center;gap:6px;margin:3px 0}
  .dev .it span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;
  document.head.append(css);

  const btn = document.createElement('button');
  btn.className = 'dev-btn';
  btn.textContent = 'DEV';
  const panel = document.createElement('div');
  panel.className = 'dev';
  panel.hidden = true;
  document.body.append(btn, panel);

  const mk = (text: string, on: () => void) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.onclick = (e) => { e.stopPropagation(); on(); };
    return b;
  };
  const head = (text: string) => Object.assign(document.createElement('h3'), { textContent: text });
  const group = (...kids: HTMLElement[]) => { const d = document.createElement('div'); d.className = 'g'; d.append(...kids); return d; };

  const close = () => {
    panel.hidden = true;
    if (!game.running) return;
    game.overlay = false;
    input.blocked = false;
    input.lock();
  };
  const ensureRunning = async () => { if (!game.running) await start(); };
  const go = async (id: string) => {
    await ensureRunning();
    await game.goTo(id);
    render();
  };

  const render = () => {
    panel.replaceChildren();
    panel.append(head('Локации'), group(...Object.keys(WORLDS).map((id) => mk(WORLD_NAMES[id] ?? id, () => void go(id)))));
    const w = game.world;
    if (w) {
      panel.append(head(`Здесь: ${WORLD_NAMES[w.id] ?? w.id}`));
      panel.append(group(mk('↺ К точке появления', () => { game.player.setWorld(w); close(); }), ...Object.entries(w.dev ?? {}).map(([k, f]) => mk(k, () => { close(); f(); }))));
      for (const it of w.interactables) {
        const row = document.createElement('div');
        row.className = 'it';
        const label = typeof it.label === 'function' ? it.label() : t(it.label);
        row.append(
          Object.assign(document.createElement('span'), { textContent: label, title: it.id }),
          mk('Телепорт', () => {
            const p = game.player.pos;
            // stand a bit in front of the object, towards the spawn, so we don't land inside it
            const dx = w.spawn.x - it.at.x, dz = w.spawn.z - it.at.z;
            const d = Math.hypot(dx, dz) || 1;
            const k = Math.min(d, Math.max(0.6, it.radius * 0.6)) / d;
            p.set(it.at.x + dx * k, Math.max(0, w.spawn.y ?? 0), it.at.z + dz * k);
            game.player.yaw = Math.atan2(-(it.at.x - p.x), -(it.at.z - p.z));
            close();
          }),
          mk('▶', () => { close(); it.use(); }),
        );
        panel.append(row);
      }
    }
    panel.append(head('Настолки нарисованного мира (в текущей локации)'), group(...PARTY.map((p) => mk(p.icon + ' ' + t(p.name), () => {
      close();
      void (async () => {
        await ensureRunning();
        if (!game.world) await game.goTo('room');
        const w = game.world;
        if (w) game.startMinigame(await p.make(game.ctx, w.id));
      })();
    }))));
    panel.append(head('Предметы'), group(
      ...(Object.keys(ITEMS) as ItemId[]).map((id) => mk(ITEMS[id].icon + (Items.has(id) ? '✓' : ''), () => { Items.has(id) ? Items.take(id) : Items.give(id); render(); })),
      mk('Все', () => { (Object.keys(ITEMS) as ItemId[]).forEach((id) => Items.give(id)); render(); }),
    ));
    const lvl = Cycle.level();
    panel.append(head('Круг НГ+ и хранитель'), group(
      ...['I', 'II · сепия', 'III · зеркало'].map((n, i) => mk(n + (lvl === i ? ' ✓' : ''), () => {
        Save.set('ng', i); Save.set('ngOn', i > 0);
        if (game.world) void go(game.world.id); else render();
      })),
      mk('Хранитель (K)' + (keeper()?.has ? ' ✓' : ''), () => { keeper()?.grant(); render(); }),
    ));
    panel.append(head('Сброс'), group(
      mk('Сбросить флаги и предметы', () => { Save.set('flags', {}); Save.set('inv', []); location.reload(); }),
      mk('Выключить DEV', () => { Save.set('dev', false); const u = new URL(location.href); u.searchParams.delete('dev'); location.href = u.toString(); }),
    ));
  };

  const toggle = () => {
    if (!panel.hidden) { close(); return; }
    render();
    panel.hidden = false;
    if (game.running) {
      game.overlay = true;
      input.blocked = true;
      input.unlock();
    }
  };
  btn.onclick = (e) => { e.stopPropagation(); toggle(); };
  addEventListener('keydown', (e) => { if (e.code === 'F2') { e.preventDefault(); toggle(); } });
}
