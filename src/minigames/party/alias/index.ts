/**
 * «Объяснялки» mini-game shell: teams and scores on the left, the word card in the middle (only the
 * explainer sees it), clues + guesses on the right. Online the explainer types clues, guessers type answers.
 * One screen: E = guessed, Space = skip, the last word goes to whichever team shouts first.
 * `wordGame(ctx, world)` is the factory the drawn world places on a sofa or a stage.
 */
import { Save } from '@/engine/Save';
import { getLang, t, type Key } from '@/i18n';
import { gameData } from '@/game/games';
import type { EvStart } from '@/game/events';
import type { Minigame, WorldContext } from '@/game/types';
import { PartyTable } from '../table';
import { holdInput, btn, chatBox, chips, defaultTeam, el, PCOL, Shell, teamsEditor } from '../shell';
import { word } from '../words';
import { canTeams, makeRules, mayGuess, wordOf, type AAct, type Alias } from './rules';

export function wordGame(ctx: WorldContext, world: string, e?: EvStart): Minigame {
  const mp = !!e && e.players.length > 1, O = e ? gameData(e).o : {};
  const table = new PartyTable<Alias, AAct>(ctx, world, makeRules(getLang), e, (e ? [...(mp ? [] : [{ a: 'local', names: [defaultTeam(0), defaultTeam(1)] }]), { a: 'goal', v: +O.goal }, { a: 'secs', v: +O.secs }, { a: 'diff', v: +O.diff }, { a: 'pen', v: !!+O.pen }, { a: 'lang', v: O.lang }, ...(mp ? [{ a: 'mode', v: O.mode }] : [])] : []) as AAct[]);
  let shell: Shell | null = null;
  const offs: (() => void)[] = [];
  let mode: 'lobby' | 'game' = 'lobby';
  let wrapEl: HTMLElement | null = null;

  const teamsBox = el('div', 'pg-scores');
  const top = el('div', 'al-top');
  const who = el('div', 'al-who');
  const timer = el('div', 'pg-timer');
  const streak = el('div', 'al-streak');
  const card = el('div', 'al-word');
  const clues = el('div', 'al-clues');
  const btns = el('div', 'al-btns');
  const chat = el('div', 'pg-chat');
  const { box: sayBox, input } = chatBox(t('al.guessPh'), (txt) => {
    const s = table.state;
    if (!s) return;
    table.send(table.mySeat() === s.explainer && s.stage === 'play' ? { a: 'clue', text: txt } : { a: 'guess', text: txt });
  });
  let lastWord = -2, lastTurn = -1, lastPhase = '', lastTW = 0, rewarded = '', lastChat = 0;
  let unveil = false;

  const teamName = (s: Alias, k: number) => s.teams[k]?.name || defaultTeam(k);
  const amExplainer = (s: Alias) => s.local || table.mySeat() === s.explainer;

  function buildGame(): void {
    if (!shell) return;
    const wrap = el('div', 'al');
    wrapEl = wrap;
    const left = el('div', 'pg-card');
    left.style.display = 'grid';
    left.style.alignContent = 'start';
    left.style.gap = '8px';
    left.append(teamsBox);
    const mid = el('div', 'al-mid');
    top.replaceChildren(who, timer, streak);
    const cw = el('div', 'al-cardw');
    cw.append(card);
    mid.append(top, cw, btns, clues);
    const right = el('div', 'al-right');
    const cc = el('div', 'pg-card');
    cc.append(chat);
    right.append(cc, sayBox);
    wrap.append(left, mid, right);
    shell.body.replaceChildren(wrap);
    mode = 'game';
  }

  function renderTeams(s: Alias): void {
    teamsBox.replaceChildren();
    const max = Math.max(s.goal, ...s.teams.map((x) => x.score));
    s.teams.forEach((tm, k) => {
      const c = el('div', 'al-team' + (k === s.turnTeam ? ' turn' : ''));
      c.style.setProperty('--pc', PCOL[k % PCOL.length]);
      const hd = el('div', 'hd');
      hd.append(el('span', '', teamName(s, k)), el('b', '', String(tm.score)));
      const bar = el('div', 'al-bar');
      const fill = el('i');
      fill.style.width = Math.max(0, Math.min(100, (tm.score / max) * 100)) + '%';
      bar.append(fill);
      c.append(hd, bar);
      if (s.mode === 'teams' && !s.local) c.append(el('small', '', s.seats.filter((p) => p.team === k && !p.out).map((p) => p.name).join(', ')));
      teamsBox.append(c);
    });
    teamsBox.append(el('small', 'pg-wait', t('al.goal', { n: s.goal })));
  }

  function renderTop(s: Alias): void {
    who.replaceChildren();
    who.style.setProperty('--pc', PCOL[s.turnTeam % PCOL.length]);
    const tn = teamName(s, s.turnTeam);
    if (s.local) who.append(t('al.teamTurn') + ' ', el('b', '', tn));
    else {
      const ex = s.seats[s.explainer];
      who.append(t('al.explains') + ' ', el('b', '', ex ? ex.name : '?'));
      if (s.mode === 'teams') who.append(' · ' + tn);
    }
    const left = table.left(s.until);
    timer.textContent = s.stage === 'play' || s.stage === 'last' ? String(left) : '';
    timer.className = 'pg-timer' + ((s.stage === 'play' && left <= 10) || s.stage === 'last' ? ' low' : '');
    streak.textContent = s.stage === 'play' && s.streak >= 2 ? t('al.streak', { n: s.streak }) : '';
  }

  function renderCard(s: Alias): void {
    const w = wordOf(s);
    const mine = amExplainer(s);
    card.replaceChildren();
    card.className = 'al-word';
    if (s.stage === 'ready') {
      if (mine) {
        card.append(el('small', '', s.local ? t('al.passTo', { p: teamName(s, s.turnTeam) }) : t('al.yourTurn')), el('b', '', t('al.ready')));
      } else card.append(el('small', '', t('al.getReady')), el('b', '', '…'));
      return;
    }
    if (s.stage === 'sum') {
      card.append(el('small', '', t('al.turnSum')));
      const ok = s.turnWords.filter((x) => x.ok > 0).length, sk = s.turnWords.filter((x) => x.ok < 0).length;
      card.append(el('b', '', t('al.sumLine', { ok, sk })));
      const list = el('div', 'pg-wait');
      list.style.fontSize = '14px';
      list.textContent = s.turnWords.map((x) => (x.ok > 0 ? '✓ ' : x.ok < 0 ? '✕ ' : '· ') + word(x.w, s.lang).w).join('   ');
      card.append(list);
      return;
    }
    if (!w) return;
    const hide = s.local ? !unveil : !mine;
    if (s.stage === 'last') card.append(el('small', '', t('al.lastWord')));
    else card.append(el('small', '', t(('al.d' + w.d) as Key)));
    if (hide) { card.classList.add('hidden'); card.append(el('b', '', s.local ? t('al.tapToSee') : '?')); }
    else card.append(el('b', '', w.w));
    card.append(el('span', 'cost', '+' + w.d));
    if (s.local && !unveil) card.onclick = () => { unveil = true; renderCard(s); };
    else card.onclick = null;
  }

  function renderBtns(s: Alias): void {
    btns.replaceChildren();
    const mine = amExplainer(s);
    if (s.stage === 'ready' && mine) btns.append(btn(t('al.go'), () => table.send({ a: 'go' }), 'b21 pri', 'E'));
    if (s.stage === 'play' && mine) {
      if (s.local) btns.append(btn(t('al.got'), () => table.send({ a: 'ok' }), 'b21 pri', 'E'));
      btns.append(btn(s.skipPen ? t('al.skipPen') : t('al.skip'), () => table.send({ a: 'skip' }), 'b21', s.local ? t('key.space') : undefined));
    }
    if (s.stage === 'last' && s.local) {
      s.teams.forEach((_, k) => { const b = btn(teamName(s, k), () => table.send({ a: 'last', team: k }), 'b21'); b.style.borderColor = PCOL[k % PCOL.length]; btns.append(b); });
      btns.append(btn(t('al.nobody'), () => table.send({ a: 'last', team: -1 }), 'b21'));
    }
    if (!s.local && s.stage === 'last') btns.append(el('div', 'pg-note', mine ? t('al.lastMine') : t('al.lastAll')));
    if (!s.local && s.stage === 'play' && !mine) btns.append(el('div', 'pg-wait', mayGuess(s, table.mySeat()) ? t('al.guessNow') : t('al.watch')));
  }

  function renderChat(s: Alias): void {
    const me = table.mySeat();
    clues.replaceChildren();
    chat.replaceChildren();
    for (const l of s.chat.slice(-30)) {
      if (l.to !== undefined && l.to !== me) continue;
      const d = el('div', l.k === 'clue' ? 'in' : l.k === 'block' ? 'close' : l.k);
      if (l.who >= 0) { const b = el('b', '', (s.seats[l.who]?.name ?? '?') + ': '); d.style.setProperty('--pc', PCOL[l.who % PCOL.length]); d.append(b); }
      if (l.k === 'ok') d.append(t('al.gotWord', { w: l.text }));
      else if (l.k === 'close') d.append(l.text + ' — ' + t('cr.close'));
      else if (l.k === 'block') d.append(t('al.blocked', { w: l.text }));
      else if (l.k === 'sys') d.append(t('al.streakBonus', { n: l.text }));
      else d.append(l.text);
      chat.append(d);
    }
    // clues for the current word under the card
    const lastOk = [...s.chat].reverse().find((x) => x.k === 'ok')?.n ?? 0;
    for (const l of s.chat) if (l.k === 'clue' && l.n > lastOk && s.stage !== 'sum') clues.append(el('div', 'al-clue', l.text));
    chat.scrollTop = chat.scrollHeight;
    clues.scrollTop = clues.scrollHeight;
  }

  function react(s: Alias): void {
    const me = table.mySeat();
    if (s.turnN !== lastTurn) { lastTurn = s.turnN; lastTW = 0; unveil = false; }
    if (s.word !== lastWord) {
      if (lastWord >= -1 && s.word >= 0) { card.classList.add('flip'); setTimeout(() => card.classList.remove('flip'), 400); }
      lastWord = s.word;
      if (s.local) unveil = unveil && s.stage === 'play';
    }
    if (s.turnWords.length > lastTW) {
      const x = s.turnWords[s.turnWords.length - 1];
      ctx.sfx(x.ok > 0 ? 'coin' : x.ok < 0 ? 'bad' : 'blip');
      lastTW = s.turnWords.length;
    }
    if (s.chatN !== lastChat) { const l = s.chat[s.chat.length - 1]; if (l?.to === me && (l.k === 'close' || l.k === 'block')) ctx.sfx('blip'); lastChat = s.chatN; }
    // record: words my clues got across in one turn
    if (!s.local && s.stage === 'sum' && me === s.explainer) {
      const n = s.turnWords.filter((x) => x.ok === 1 + s.turnTeam).length;
      if (n > Save.get('rec.alias', 0)) Save.set('rec.alias', n);
      if (n >= 10) ctx.flag('ach.alias10', true);
    }
    if (s.phase === 'over' && lastPhase === 'play') {
      const myTeam = me >= 0 ? s.seats[me].team : -1;
      const won = !s.local && s.winners.includes(myTeam);
      const names = s.winners.map((k) => teamName(s, k)).join(', ');
      shell?.show(s.local ? t('cr.teamWon', { p: names }) : won ? t('t21.resWin') : t('t21.over'), names, won || s.local ? 'ok' : 'bad');
      if (won && rewarded !== s.match) { rewarded = s.match; Save.set('rec.alias.wins', Save.get('rec.alias.wins', 0) + 1); ctx.flag('ach.aliasWin', true); ctx.sfx('win'); }
    }
    lastPhase = s.phase;
    sayBox.hidden = !!s.local;
    wrapEl?.classList.toggle('local', !!s.local);
    const mine = amExplainer(s);
    input.placeholder = mine && s.stage === 'play' ? t('al.cluePh') : t('al.guessPh');
    input.disabled = s.phase !== 'play';
  }

  function render(): void {
    const s = table.state;
    if (!shell) return;
    shell.ended(s?.phase === 'over', () => (mp ? ctx.events.again() : table.join()), () => ctx.stopMinigame());
    if (!s || s.phase === 'lobby') {
      mode = 'lobby';
      shell.status(t('pg.alias.sub'));
      const alone = !!s && s.seats.filter((x) => !x.bot).length === 1;
      shell.lobby(table.gathered ? null : s, table, {
        canStart: (x) => makeRulesCan(x),
        note: (x) => (x.seats.length < 2 ? t('cr.needTwo') : x.mode === 'teams' && !x.local && !makeRulesCan(x) ? t('al.needPairs') : ''),
        local: alone && !s?.local ? () => table.setup({ a: 'local', names: [defaultTeam(0), defaultTeam(1)] }) : undefined,
        options: (x, host) => {
          const o = el('div', 'pg-seats');
          if (x.local) o.append(teamsEditor(x.seats.map((p) => p.name), host ? (names) => table.setup({ a: 'teams', names }) : null));
          else {
            o.append(chips(t('al.mode'), ['solo', 'teams'] as const, x.mode, (v) => t(('al.m.' + v) as Key), host ? (v) => { if (v === 'solo' || canTeams(x)) table.setup({ a: 'mode', v }); } : null));
            if (x.mode === 'teams') {
              const tb = el('div', 'pg-teams');
              [0, 1].forEach((k) => {
                const c = el('div', 'pg-team');
                c.style.setProperty('--pc', PCOL[k]);
                c.append(el('b', '', defaultTeam(k)));
                x.seats.forEach((p, i) => { if (p.team === k) c.append(host ? btn(p.name + ' ⇄', () => table.setup({ a: 'swap', i }), 'pg-chip') : el('small', '', p.name)); });
                tb.append(c);
              });
              o.append(tb);
            }
          }
          o.append(
            chips(t('al.goalL'), [15, 25, 40], x.goal, (v) => String(v), host ? (v) => table.setup({ a: 'goal', v }) : null),
            chips(t('cr.secs'), [45, 60, 90], x.secs, (v) => t('pg.sec', { n: v }), host ? (v) => table.setup({ a: 'secs', v }) : null),
            chips(t('al.diff'), [0, 1, 2, 3], x.diff, (v) => t(('al.dd' + v) as Key), host ? (v) => table.setup({ a: 'diff', v }) : null),
            chips(t('al.pen'), [1, 0], x.skipPen ? 1 : 0, (v) => t(v ? 'al.penOn' : 'al.penOff'), host ? (v) => table.setup({ a: 'pen', v: !!v }) : null),
            chips(t('pg.words'), ['ru', 'en', 'uk'] as const, x.lang, (v) => v.toUpperCase(), host ? (v) => table.setup({ a: 'lang', v }) : null),
          );
          return o;
        },
      });
      if (s) lastPhase = s.phase;
      return;
    }
    if (mode !== 'game') buildGame();
    shell.status(s.local ? t('pg.localOn') : s.mode === 'teams' ? t('al.m.teams') : t('al.m.solo'));
    react(s);
    renderTeams(s);
    renderTop(s);
    renderCard(s);
    renderBtns(s);
    renderChat(s);
  }
  const makeRulesCan = (x: Alias) => x.seats.length >= 2 && (x.mode !== 'teams' || !!x.local || [0, 1].every((k) => x.seats.filter((p) => p.team === k).length >= 2));

  let tick = 0;
  let hold: ReturnType<typeof holdInput> | null = null;
  const game: Minigame = {
    id: 'alias',
    wantsDirs: true,
    start() {
      hold = holdInput(ctx, (a) => (a === 'quit' ? ctx.stopMinigame() : game.action(a)));
      shell = new Shell('alias', 'pg.alias', ['pg.alias.r1', 'pg.alias.r2', 'pg.alias.r3', 'pg.alias.r4', 'pg.alias.r5'], () => ctx.stopMinigame(), 'pg-alias');
      offs.push(table.onChange(() => render()));
      const s = table.state;
      if (s && s.phase === 'play' && table.mySeat() < 0) ctx.hud.toast(t('t21.spectate'));
      else table.join();
      render();
    },
    action(a) {
      if (a === 'use' && shell?.isEnded) { if (mp) ctx.events.again(); else table.join(); return true; }
      const s = table.state;
      if (s && s.phase === 'play' && amExplainer(s)) {
        if (a === 'use' && s.stage === 'ready') { table.send({ a: 'go' }); return true; }
        if (a === 'use' && s.local && s.stage === 'play') { table.send({ a: 'ok' }); return true; }
        if (a === 'jump' && s.stage === 'play') { table.send({ a: 'skip' }); return true; }
      }
      return a !== 'quit' && a !== 'menu';
    },
    update(dt) {
      hold?.tick();
      table.update(dt);
      if ((tick += dt) > 0.5) {
        tick = 0;
        const s = table.state;
        if (s && s.phase === 'play' && shell && mode === 'game') renderTop(s);
      }
    },
    stop() {
      hold?.release();
      hold = null;
      const s = table.state;
      if (s && table.mySeat() >= 0 && s.phase !== 'over') table.leave();
      offs.forEach((f) => f());
      table.dispose();
      shell?.dispose();
      shell = null;
    },
  };
  return game;
}
