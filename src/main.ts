/** Entry point: boots the engine, menus and (optionally) a multiplayer session. */
import '@fontsource/bricolage-grotesque/400.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/800.css';
import './ui/style.css';
import { installIcons } from '@/ui/icons';
import { Audio } from '@/engine/Audio';
import { Engine, webglAvailable } from '@/engine/Engine';
import { Input } from '@/engine/Input';
import { Save } from '@/engine/Save';
import { onLang, t } from '@/i18n';
import { Game } from '@/game/Game';
import { MODE_KEY, Session, type Mode } from '@/game/session';
import { Avatar, DEFAULT_LOOK, lookToStr } from '@/game/Avatar';
import { Account } from '@/net/Account';
import { Boards } from '@/net/Boards';
import { NetSession } from '@/net/NetSession';
import type { Transport } from '@/net/protocol';
import { Hud } from '@/ui/Hud';
import { Menu } from '@/ui/Menu';
import { classicIntro } from '@/ui/intro';

installIcons();
Save.importLegacy();
const canvas = document.getElementById('c') as HTMLCanvasElement;

if (!webglAvailable()) {
  document.getElementById('ui')!.innerHTML = `<div class="screen"><p class="err"></p></div>`;
  document.querySelector('.err')!.textContent = t('nogl');
} else boot();

function boot() {
  const engine = new Engine(canvas);
  const input = new Input(canvas);
  const hud = new Hud();
  const net = new NetSession(engine.scene, Save.get('nick', 'Player'), Save.get('outfit', 'default'), Save.get('look', lookToStr(DEFAULT_LOOK)));
  const game = new Game(engine, input, hud, net);

  const params = new URLSearchParams(location.search);
  const transportFor = async (): Promise<Transport> => {
    if (params.get('net') === 'local') return new (await import('@/net/LocalTransport')).LocalTransport();
    return new (await import('@/net/SupabaseTransport')).SupabaseTransport();
  };
  const refreshRoster = () => hud.roster(net.online ? net.room : '', net.roster, net.myId, net.hostId());
  net.on('peers', refreshRoster);
  net.on('joined', (p) => { hud.toast(t('mp.joined', { name: p.name })); Audio.sfx('join'); });
  net.on('left', (p) => hud.toast(t('mp.left', { name: p.name })));
  net.on('chat', (c) => { hud.chatLine(c.name, c.text); if (c.from !== net.myId) Audio.sfx('chat'); });
  net.on('chat', (c) => c.from === net.myId && game.player.avatar.say(c.text, 5));

  const start = async () => {
    menu.close();
    hud.show(true);
    game.running = true;
    engine.paused = false;
    input.blocked = false;
    if (!game.world) await game.goTo('room');
    if (!game.freeMouse) input.lock();
  };
  const pause = () => {
    if (menu.open || !game.running) return;
    input.unlock();
    input.blocked = true;
    if (!net.online) engine.paused = true;
    menu.pause();
  };
  // Prank: ?p=CODE silently joins room CODE when «Играть» is pressed (no lobby, no URL change).
  const prank = new URLSearchParams(location.search).get('p')?.trim().toUpperCase() || '';
  if (prank) { const u = new URL(location.href); u.searchParams.delete('p'); history.replaceState(null, '', u); }
  /** Join (or make) a room under this name; the page address becomes its invite link. */
  const enterRoom = async (code: string, nick: string) => {
    net.me.name = nick;
    net.me.outfit = Save.get('outfit', 'default');
    net.me.look = Save.get('look', lookToStr(DEFAULT_LOOK));
    net.me.uid = Account.user?.id ?? '';
    await net.connect(code, await transportFor());
    engine.keepAlive = true; // others keep seeing me (and my enemies keep moving) while this tab is in the background
  };
  const showRoom = (code: string) => {
    const url = new URL(location.href);
    url.searchParams.set('room', code);
    history.replaceState(null, '', url);
    refreshRoster();
  };
  const goOnline = async (code: string, nick: string, silent = false, mode: Mode | null = null) => {
    if (!silent) menu.connecting();
    try {
      await enterRoom(code, nick);
      if (silent) { refreshRoster(); await start(); return; }
      if (mode) net.set(MODE_KEY, mode);
      else {
        // the room tells what it is for (its host answers within a moment)
        for (let i = 0; i < 30 && !net.get<string>(MODE_KEY, ''); i++) await new Promise((r) => setTimeout(r, 100));
        mode = net.get<Mode>(MODE_KEY, 'coop');
      }
      showRoom(code);
    } catch {
      if (!silent) { hud.toast(t('mp.offline')); menu.main(); return; }
    }
    if (mode === 'online' || mode === 'free') {
      // no story: a clean room of its own, the save stays untouched
      Session.set(mode);
      await game.goTo('room');
      await start();
      if (!game.events.lobby) hub();
      return;
    }
    if (mode) Session.set(mode);
    await start();
  };
  const hub = () => game.events.hub();
  const link = () => (net.online ? `${location.origin}${location.pathname}?room=${net.room}` : null);
  game.events.link = link;
  game.events.isReady = () => game.running && !!game.world;
  // «Позвать друзей» in the middle of a single-player story: it goes on as a co-op room
  game.events.openRoom = async () => {
    const code = roomCode();
    try {
      await enterRoom(code, Save.get('nick', '') || Account.user?.name || 'Player' + Math.floor(Math.random() * 900 + 100));
    } catch { hud.toast(t('mp.offline')); return false; }
    net.set(MODE_KEY, 'coop');
    Session.set('coop');
    engine.paused = false;
    showRoom(code);
    return true;
  };
  // online mode: between games everybody is back at the list of games
  game.events.isIdle = () => game.events.hubOpen || (!game.playing && !menu.open);
  game.events.onIdle = () => {
    if (Session.mode !== 'online') return;
    setTimeout(() => { if (game.running && net.online && !game.events.current && !game.events.lobby && !menu.open && !game.playing) hub(); }, game.world?.id === 'city' || game.world?.id === 'arena' ? 5000 : 500);
  };

  const menu = new Menu(engine, input, {
    play: () => void (prank && !net.online ? goOnline(prank, Save.get('nick', '') || 'Player' + Math.floor(Math.random() * 900 + 100), true) : start()),
    host: (nick, mode) => void goOnline(roomCode(), nick, false, mode),
    get games() { return net.online ? () => { void start(); hub(); } : null; },
    join: (code, nick) => void goOnline(code, nick),
    resume: () => void start(),
    leave: () => {
      game.running = false;
      game.stopMinigame();
      game.events.leave();
      net.disconnect();
      engine.keepAlive = false;
      const was = Session.mode;
      Session.set('solo');
      if (was === 'online' || was === 'free') void game.goTo('room');
      hud.show(false);
      const url = new URL(location.href);
      url.searchParams.delete('room');
      history.replaceState(null, '', url);
      menu.main();
    },
    quick: (id) => void (async () => {
      await start();
      // the snakes are for one player
      if (id === 'snakeland') { const { snakeLand } = await import('@/minigames/snakeland'); game.ctx.startMinigame(snakeLand(game.ctx)); return; }
      game.events.play({ megalodon: 'meg', korridor: 'korr' }[id] ?? id);
    })(),
    pet: game.ctx.pet,
    dress: (look, fit) => {
      Save.set('look', look);
      Save.set('outfit', fit);
      game.player.avatar.setLook(look);
      game.player.avatar.setOutfit(fit);
      net.setLook(look);
      net.setOutfit(fit);
    },
    copyLink: () => link(),
  });

  game.onWardrobe = () => {
    if (menu.open || !game.running) return;
    input.unlock();
    input.blocked = true;
    if (!net.online) engine.paused = true;
    menu.wardrobe(() => void start());
  };
  game.onPanel = (build, onClose) => {
    if (!game.running) return;
    input.unlock();
    input.blocked = true;
    if (!net.online) engine.paused = true;
    menu.panel(build(() => void start()), onClose);
  };
  input.on('action', (a) => a === 'menu' && (menu.open && game.running ? void start() : pause()));
  input.on('lock', (locked) => {
    // the lock was granted after a panel had already opened: give the mouse back
    if (locked && menu.open) { input.unlock(); return; }
    // losing pointer lock on desktop (Esc) opens the pause menu unless an overlay took it
    if (!locked && !input.touch && game.running && !input.blocked && !game.overlay && !game.freeMouse && performance.now() - game.endedAt > 800) pause();
  });
  Account.on((u) => { if (net.online) net.setUid(u?.id ?? ''); });
  onLang(() => menu.open && !game.running && menu.main());
  addEventListener('pointerdown', () => Audio.unlock(), { once: true });

  // background scene for the main menu: show the room slowly orbiting
  void game.goTo('room').then(() => {
    engine.onUpdate((_dt, time) => {
      if (game.running) return;
      engine.camera.position.set(0.3 + Math.sin(time * 0.1) * 2.2, 1.9, 1.4 + Math.cos(time * 0.1) * 0.8);
      engine.camera.rotation.set(-0.12, -0.9 + Math.sin(time * 0.1) * 0.35, 0);
    });
    document.querySelector('.loader')?.remove();
  });
  menu.main();
  classicIntro();
  // optional account: restores a stored session or finishes a Steam / Google / email-link redirect
  void Account.init().then(() => {
    if ((Account.recovery || Account.redirectError || Account.justConfirmed) && !game.running) menu.account();
    Boards.init();
  });
  (window as unknown as { jr: unknown }).jr = { engine, game, net, Avatar, menu };
  // tester panel: ?dev in the URL (remembered until ?dev=0)
  const dev = params.get('dev');
  if (dev !== null) Save.set('dev', dev !== '0');
  if (Save.get('dev', false)) void import('@/ui/dev').then((m) => m.initDev(game, input, start));
}

function roomCode(): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => A[(Math.random() * A.length) | 0]).join('');
}
