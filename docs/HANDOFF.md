# Handoff — JEZUSROOMSON v3 remaster

This file is the starting point for every new work thread. Read `CLAUDE.md` (file map and rules) and
`docs/PORTING.md` (where every classic module lives and what is ported). Classic game:
`Shathardcore/komnata`, one `index.html` (~14.2k lines). It is live at https://shathardcore.github.io/komnata/ and must stay untouched.
Remaster: https://shathardcore.github.io/jezusroomson/ (`main` → GitHub Pages via `.github/workflows/deploy.yml`).

## Architecture in one screen
- Vite + TS (strict) + three + postprocessing. `Engine` owns the renderer and the post chain: N8AO → bloom → SMAA → `GradeEffect` (the classic look: CA, ACES, grading, vignette, grain; presets per world in `engine/grade.ts`).
- `Game` loads worlds lazily (`worlds/index.ts`) and runs one `Minigame` at a time (`startMinigame/stopMinigame`).
- Content talks to the core only through `WorldContext` (`game/types.ts`): `shared` = host-authoritative state, `net.event/onEvent` = one-off events (they fire locally too), `flag()`, `items`, `sfx`, `hud`.
- Mini-game kinds:
  - In-world, aimed at a 3D object (blackjack, shells, …).
  - Full-screen 2D canvas. Example: `minigames/megalodon`, which sets `engine.hidden = true` so the 3D scene is not rendered.
  - Full-screen 3D with its own scene. Example: `minigames/korridor`, which calls `engine.setView(scene, camera)` so it gets the same post FX. Restore with `setView(null)` and `grade.set(prevKey)`.
- Pattern for record-chasing games:
  - Pure `sim.ts` (no DOM, seeded RNG).
  - `index.ts` shell: cards, HUD, pause and end screens, record kept in `Save` as `rec.<id>`.
  - Versus: shared key `<id>.race` `{seed, at}`. Everyone who starts within 20 s gets the same seed. A 1 Hz `<id>.st` event feeds a scoreboard.
- Card-table pattern (21, tea): the master is the smallest player id. It runs the pure rules and commits state to one shared key; the others send events.
- `World.ambient(dt,t)` keeps a world animating behind the menu.
- Debug handle in the browser: `window.jr = {engine, game, net}`. `game.ctx` is the `WorldContext`.
- Tester panel: `?dev` (remembered until `?dev=0`), F2 or the DEV button. `src/ui/dev.ts`: any world, teleport to / use any interactable, give items, reset.

## Conventions
- Russian is the source language: every new string goes into `i18n/ru.ts` (EN/UK may lag).
- Everything is procedural (no model files). Use the helpers in `engine/build.ts`: `box`, `cyl`, `mat`, `glow`, `canvasTex`, `rng`, `softPoints`, `disposeTree`.
- Save keys live under `jr3.`. Unlocks go through `ctx.flag('ach.x', true)`.
- Commit straight to `main` (the user's choice) with the session attribution trailer. Never commit secrets.
- `npm run build` must pass, because it runs `tsc`. Check that the Pages run is green after a push: `gh api repos/Shathardcore/jezusroomson/actions/runs?per_page=3`.

## How to check visually (the user expects you to look before reporting)
- Run `npm run build && npx vite preview --port 4173`, then use puppeteer-core with `/usr/bin/google-chrome --use-angle=swiftshader`.
- Open `http://localhost:4173/?net=off`.
- In `page.evaluate`, do the following:
  1. Clear `#ui`.
  2. Set `jr.game.running = true`.
  3. `await jr.game.goTo('<world>')`.
  4. Set `jr.game.player.pos/yaw/pitch`.
  5. Wait about 1.5 s, then take the screenshot.
- Engine dt is clamped to 0.05, so headless game time runs slowly.
- Shoot several angles. The user catches clipping, z-fighting, hard light edges and props that block paths.
- To balance a sim, bundle a node bot with `npx esbuild bot.ts --bundle --platform=node --alias:@=./src` and run many seeded runs. Do this for megalodon and korridor.
- Close any Chrome tabs you open in the user's browser.

## User decisions (keep them)
- **Look:** an improved version of the classic's own vibe, never a "cheap parody" (no stock models, no toon restyle). The bar is "not worse than the original" in both look and play. Compare against the classic before showing anything. Show screenshots of finished work.
- **Window light:** keep the classic shaft. The user rejected a ray-marched volume as "cheap". It is now a rounded cone with soft ends, faded near objects and occluded by the speaker.
- **Menu:** keep the new laconic menu with the classic animated logo. The tagline reads «Пошел ты нахуй.». Records and achievements should fit into the same style. Controls must be rebindable.
- **Easter egg:** cracked glass over the classic menu on first visit only. Replay with `?intro`.
- **Audio:** keep the original melody and rhythm songs. Replace the SFX with CC0 recordings and credit them in the repo.
- **Accounts:**
  - Login is optional: Steam (Supabase edge fn `steam-auth`), Google, and email+password with "Confirm email" ON.
  - Guests keep local-only progress.
  - Do NOT import classic progress.
  - Supabase ref is `keatnvvybupiauqysouj`. The user was asked to add redirect `https://shathardcore.github.io/jezusroomson/**`; this is unconfirmed.
- **Character:** the user picked the big-head cartoon look (style `soft`; reference was a stylised CG cartoon, keep it our own). ONE appearance slider (male↔female body). No "self-identity" slider (rejected).
- **Honey** is always a negative effect in-game.
- **Cars:** others join only by walking up and pressing "sit as passenger", never automatically. Pets ride along with their owner.
- **Economy:**
  - One currency, earned in play and wagered in every MP mode.
  - The balance must live server-side in Supabase (RPC or edge functions with plausibility checks), not in the browser.
- **Mini-games:** own originals only (no copied names, art or UI). Each one needs record-chasing balance (beatable, not too easy) and an MP mode.
- **Process:** the user is not in a hurry and wants quality. They allow improvising and dropping junk code. Batch small fixes into one message instead of many replies. Keep the progress checklist complete, listing the whole remaining plan.

## Status (2026-12-20)
Done:
- Every world is ported.
- Room polish: window view with the dragon, crayon world behind the door, window light.
- Intro easter egg and menu tagline.
- Menu: «Рекорды и достижения» (two tabs; megalodon/korridor get a ▶ Play button once unlocked) and rebindable controls (`engine/Keys.ts`, saved as `jr3.keys`). Registry for both screens: `game/progress.ts`. Dimmed menu panels are now centered cards (they used to stretch full height).
- Mini-games: 21 and «Чаепитие» (attic), «Желудок мегалодона» (island THE END), «Которидор» (pool glass + hammer).
- The cat-gates leftover was removed.

Needs a real playtest: megalodon and korridor balance (both were tuned with bots), and MP for 21, tea and the versus modes.

## Backlog by block (one thread per block)
1. **Mini-games**
   - **Шахта** (classic `mine` 11495–11847): steady cart (no wobble), mobs that don't kill instantly, power-ups that change the weapon type, keep the pretty locations, record + MP mode.
   - **Змеиный край** (`snk-js` 12902–13351) and **Большая змейка** (`bsn-js` 13352–13526): port both, with records and MP. In the classic their unlocks came from the PC snake.
2. **Classic story leftovers:**
   - Rhythm game with cassettes and the original songs.
   - NG+ cycles.
   - Padded cell and true ending.
   - Backrooms and god mode.
   - See PORTING.md for line ranges.
3. **Menu:** done. Leftovers: help texts with hard-coded keys (`ci.drive`, `t21.help`, `tea.help`, mini-game hints) still name the default keys; only the «E — …» use prompt follows the binding (`bindName()`). New mini-games (mine, snakes, rhythm) must add their record and achievements to `game/progress.ts`.
4. ~~**Audio**~~ done 2026-12-20: classic generative music ported (`engine/Music.ts`, moods room/city/night/nether/flight/island/fight, `music` slider in settings); SFX are CC0 recordings (Kenney + Wyzowl, `public/sfx`, credits in `public/sfx/CREDITS.md`) played by `engine/Samples.ts`, preloaded per world, procedural fallback while loading. Still procedural: meow, horn, roar (no good CC0 recording yet). Later blocks: car engine loop + tyre sounds (city), rug = carpet footsteps (`Audio.surface`), new mini-games set `music: 'fight'` or `null`.
5. **Accounts:** Steam, Google and email login through Supabase Auth. Check `steam-auth` against the new origin.
6. **Character:** DONE (2026-12-20). Left: a clothes shop in the city (economy block) that sells new pieces/colours.
   - `game/body.ts`: one skinned mesh, 19 bones, vertical lofts with smooth joint weights; garments are material groups + inflated bands / flared shells built into the same geometry (cached per style, body 5%-step, hair, top/bottom/shoe kinds). Styles `facet`/`sculpt` are the rejected alternatives, kept only as code paths.
   - `game/hair.ts` (8 hairstyles), `game/wear.ts` (hats + accessories, rigid on head/neck bones), `game/outfits.ts` (`Fit` = separate top/bottom/shoes/hat/accessory with colours; old outfits are presets whose unlock frees their pieces).
   - `ui/Wardrobe.ts`: «Персонаж» screen (menu, pause, room closet via `ctx.openWardrobe()`), own small preview renderer.
   - Saves: `look` = "soft:25:crop", `outfit` = fit string "f1|…" (or an old preset id). Net: `PeerInfo.look` + `look` msg; `outfit` msg carries the fit string.
   - Smith check in the Nether is now `avatar.fit.top === 'apron'`.
7. **City:**
   - Distinct vehicles with collisions and theft.
   - Passenger seats by button; pets in the car.
   - Thrilling web-swing: the glide felt great, the attach/impact felt bad.
   - Races by car, plane and web.
   - Church laser puzzle.
   - Breakable props and cars (not buildings).
8. **Economy:**
   - Server-side currency.
   - Shops for weapons, cars plus tuning, pets and clothes.
   - MP weapon modes: arena, shrinking zone, 2×2/3×3 capture.
   - Wagers in all MP modes.
