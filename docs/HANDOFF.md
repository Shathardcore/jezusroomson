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
  - Supabase ref is `keatnvvybupiauqysouj` (project «komnata-records», shared with the classic). Redirect URLs already contain `https://shathardcore.github.io/jezusroomson/**` (checked 2026-12-20).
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
- Dragon rework (2026-12-20): `game/props/dragon.ts` is one flat-shaded loft rebuilt per frame from an animated spine (neck leans into turns, head looks where you steer, tail swings and waves) + jointed wings (fast downstroke, fold on upstroke, glide in dives) + saddle on a purple cloth. API: `steer(turn, climb)`, `flap(t, k)`, `roar()`, `beat`, `seat` (sit pose = hips 0.48 above it). Flight + Nether ghast chase share `game/props/dragonRide.ts` (speed↔height, nose auto-levels, boost cooldown, offset-smoothed chase cam, wind/wing-beat hiss). Awaiting user playtest.
- Menu: «Рекорды и достижения» (two tabs; megalodon/korridor get a ▶ Play button once unlocked) and rebindable controls (`engine/Keys.ts`, saved as `jr3.keys`). Registry for both screens: `game/progress.ts`. Dimmed menu panels are now centered cards (they used to stretch full height).
- Mini-games: 21 and «Чаепитие» (attic), «Желудок мегалодона» (island THE END), «Которидор» (pool glass + hammer).
- The cat-gates leftover was removed.
- «Глубинный тир» (mine, pit beside the Nether spawn), «Большая змейка» and «Змеиный край» (both from the PC snake at 20 points: lamp on → gate → Big Snake; lamp off → glitch → Snake Land). All three: pure seeded sim (`sim.ts`) + shell (`index.ts`), versus by shared seed with "curses" sent to rivals (mine: bats every 8-combo; Big Snake: caught cube-hedgehog sends a foe; Snake Land: nest → 2 shades, boss → 4). Records/achievements in `game/progress.ts`; tester panel shows them as `World.dev` shortcuts.
- Balance bots live in `.bot/` (gitignored; build with `npx esbuild .bot/x.ts --bundle --platform=node --alias:@=./src`). Mine: skilled bot wins ~90%, average ~70%, weak ~0%; deaths mostly at the boss. Snake Land: a dumb dodging bot clears 2–3 lands of 5 with most weapons (egg best, thorns need a human — melee).
- Accounts: Steam / Google / email login (block 5).
- City block (7): vehicles, theft, passengers, destruction, web-swing, plane, church puzzle, races, shop hooks.

Needs a real playtest: megalodon, korridor, mine and Snake Land balance (tuned with bots), and MP for 21, tea and the versus modes.

## Backlog by block (one thread per block)
1. **Mini-games**
   - Mine and both snakes: done, waiting for the user's playtest feedback.
   - Snakes polish 2026-12-20 (user feedback): PC snake — camera glides onto the monitor (`screenCam` in `minigames/snake.ts`, also used by Big Snake; the player is turned to face the screen on exit), queued turns (W then A both land), edges wrap, monitor stand moved behind/under the panel. Big Snake — jump is drawn as a 3D arc: every piece inside an active arc (`arcs` in `bigsnake/index.ts`) is a lifted cube and is skipped on the canvas, so there is no flat duplicate and the head dives back into the screen on the landing cell. Snake Land — chests/shrines open by crawling onto them (sim `update`, no E), creatures redrawn (`snakeland/creatures.ts`: outlined, shaded, animated legs/wings, new boss lizard), shots/apples use soft samples under the music (`spit`, `eat`, `swish`, `lob`, `spark` in `engine/Samples.ts`, Wyzowl CC0 files).
   - **Kotoridor rework** (2026-12-20, after the user's feedback «can't lose»): endless used to keep giving level-ups until every rune was maxed. Now:
     - Endless = damage check: no XP / level-ups (XP bar hidden), dog HP ×1.12 per 10 s (`EK` in `sim.ts`, ≈ ×2 per minute), spawn +0.03/s per s, rocks deal 2 hearts, leak bar 5→3. Tier 3: dog HP ×1.6, spawns ×1.35, leak bar 5, more double rocks (`S3HP`, `S3SP`). Cryo can't freeze-lock (2.6 s refreeze cooldown `fcd`). Fixed: the boss dying to a frame's shots let the spawner add dogs to a cleared tier (run hung).
     - Bot: `.bot/kbot.ts` (gitignored; `node .bot/kbot.cjs N skill [god] [EK,S3HP,S3SP]`). `god` = only leaks/bites hurt, i.e. a pure DPS check; endless lasts ~1.5–8 min for a perfect dodger.
     - Cat faces the camera; the weapon is held by its tail (claws / yarn ball / laser pen), shots and beams start at the tail tip (`TAILX`), tip glows on each shot. Kittens mirror their tails outwards.
     - Coin crate: plank box with iron bands; knocks, wobble and glowing seams while hit; on break splinters + gold fountain + shockwave ring + light pop + camera kick + floating «+4».
     - Sound: `korridor/sfx.ts` mixer (per-sound gain + min gap + voice cap, ducks during drops); armor tink, lightning crackle, crate knock/crunch are small synths. Music drop: high-pass sweep through the build, the last beat is silent, then sub drop + crash + wide saw chords + louder bus; screen flash and kick-synced red edge.
     - Shop cards dim (greyed, red price) when you can't afford them; «Свиток руны» explains itself. All emoji in the game UI → drawn icons (`korridor/art.ts`). `progress.ts` menu icons go through `ui/icons.ts` too.
     - Needs the user's playtest: tier 3 and endless feel, volume balance, drop.
2. ~~**Classic story leftovers**~~ done 2026-12-20:
   - **Rhythm game** (`minigames/rhythm/`): room speaker, 25 original songs (`songs.ts`, verbatim), lanes D F J K, modes normal/×1.3/×1.7, auto-restart, versus via shared `rh.race`. Record `rec.rh`. Songs 0–8 open with 1+ cassette, the rest by points (sum of bests + cassettes×25000). Rank A/S → `ach.simon10`.
   - **Golden cassettes** (`game/tapes.ts`, Save `tapes`): room shelf, Nether peak, city (-60,-120), flight (sky, from dragon), pool rack, island beach, table (flawless shells), attic (3 wins at 21).
   - **NG+** (`game/cycle.ts`, Save `ng`/`ngOn`): each dog wake = depth+1. Grey cat on the epilogue bed (or island «again») starts the next cycle: quest flags reset, cycle II = sepia+film (`grade.cycle`) + ruined room (`worlds/room/ruin.ts`), cycle III = mirror world (flipped picture + mirrored controls). Mini-games get harder per level (shells, city timer, flight rings). Third wake → `pad`.
   - **Padded cell + true ending** (`worlds/pad`): dance → collapse → void → dawn in the room with cats, card, `ach.truend`; «В меню» resets the cycle.
   - **Backrooms** (`worlds/backrooms`): enter by walking into a room corner for 2.5 s or the city glitch tile. Random connected maze, one real door (kid drawing), fake exits, Eye (look >2.2 s or touch → back to the room).
   - **Keeper mode** (`game/keeper.ts`, key K, Save `god`/`godOn`): green crystal in the Nether grants it, red one toggles. Top-down dollhouse camera (walls/ceiling near camera hidden), click → bubble with nearby actions, the hero walks there and uses it.
   - Needs the user's playtest: rhythm difficulty, backrooms Eye timing, keeper camera feel.
3. **Menu:** done. Leftovers: help texts with hard-coded keys (`ci.drive`, `t21.help`, `tea.help`, mini-game hints) still name the default keys; only the «E — …» use prompt follows the binding (`bindName()`). New mini-games (mine, snakes, rhythm) must add their record and achievements to `game/progress.ts`.
4. ~~**Audio**~~ done 2026-12-20: classic generative music ported (`engine/Music.ts`, moods room/city/night/nether/flight/island/fight, `music` slider in settings); SFX are CC0 recordings (Kenney + Wyzowl, `public/sfx`, credits in `public/sfx/CREDITS.md`) played by `engine/Samples.ts`, preloaded per world, procedural fallback while loading. Still procedural: meow, horn, roar (no good CC0 recording yet). Later blocks: car engine loop + tyre sounds (city), rug = carpet footsteps (`Audio.surface`), new mini-games set `music: 'fight'` or `null`.
5. ~~**Accounts:**~~ done 2026-12-20. How it works:
   - `net/supabase.ts` is the one shared Supabase client (auth + realtime), loaded lazily. `net/Account.ts` wraps auth: `Account.user` (`Profile`: id, provider, name, avatar, email, steamId, meta), `on()`, `signIn('steam'|'google')`, email sign-up/in, resend, password reset, `setName()` (stored in `user_metadata.nick`), `token()`, `client()`.
   - Every flow comes back to `origin + pathname` with tokens in the #hash; `Account.init()` (called in `main.ts`) parses it and calls `setSession`. supabase-js is not downloaded for guests without a stored session.
   - UI: `ui/account.ts` (menu button «Аккаунт», becomes «👤 nick» when signed in). Texts `acc.*`.
   - Steam: source of the deployed function is versioned in `supabase/functions/steam-auth/index.ts`; its `ALLOWED` list contains the remaster address (deployed 2026-12-20; before that only `/komnata/` was allowed). It ends with a magic link, so it also needs the Redirect URL.
   - Supabase's built-in mailer sends only a few mails per hour. If sign-ups grow, set custom SMTP in Auth → Emails.
   - For the economy: key every table on `auth.uid()`, use `Account.client()` (it carries the player's JWT) for RPCs, keep balances server-side. Presence `PeerInfo` is still self-declared (no account id yet); add a server-verified id when wagers come.
6. **Character:** DONE (2026-12-20). Left: a clothes shop in the city (economy block) that sells new pieces/colours.
   - `game/body.ts`: one skinned mesh, 19 bones, vertical lofts with smooth joint weights; garments are material groups + inflated bands / flared shells built into the same geometry (cached per style, body 5%-step, hair, top/bottom/shoe kinds). Styles `facet`/`sculpt` are the rejected alternatives, kept only as code paths.
   - `game/hair.ts` (8 hairstyles), `game/wear.ts` (hats + accessories, rigid on head/neck bones), `game/outfits.ts` (`Fit` = separate top/bottom/shoes/hat/accessory with colours; old outfits are presets whose unlock frees their pieces).
   - `ui/Wardrobe.ts`: «Персонаж» screen (menu, pause, room closet via `ctx.openWardrobe()`), own small preview renderer.
   - Saves: `look` = "soft:25:crop", `outfit` = fit string "f1|…" (or an old preset id). Net: `PeerInfo.look` + `look` msg; `outfit` msg carries the fit string.
   - Smith check in the Nether is now `avatar.fit.top === 'apron'`.
7. ~~**City:**~~ done 2026-12-20 (all in `worlds/city/`, `index.ts` wires the modules):
   - `gen.ts`: buildings + church are real solids with tops (`cityHitY`, `cityGround`): roofs are walkable, walls block by height. Layout sets `col.test`/`col.groundFn` (Collision got an optional `y`).
   - `vehicles.ts`: 7 kinds (`VDEFS`: sedan, hatch, taxi, sport, van, pickup, bus) with mass, grip, hp, seats (driver + passengers + one `pet` seat for the pet shop) and `Vehicle.power` (multiplier, the tuning hook for the car dealer). `traffic.ts`: `Fleet` (AI lanes, kerb-parked cars, mass/spin collisions, damage → smoke → fire → explosion → wreck). Any car can be taken; an NPC driver is thrown out and runs away.
   - Passengers: walk up to a friend's car or plane and press E («Сесть пассажиром»), never automatic. Wire format is the pose `mount`: driver `v:<kind>:<hex>`, plane `v:plane:<hex>:<roll>`, passenger `p:<driverId>:<seat>`, web `web:x,y,z`, `glide`, `fall`. `NetSession.others()` + `setPlacer()` let the city place riders on the remote car.
   - `destruct.ts`: lamps, trees, bushes, benches, hydrants (geyser), bins, shop windows break (net event `city.brk`), regrow after 120 s when you are 75 m away. Buildings never break.
   - `web.ts`: hold F / right mouse / RT. Anchors are aim-assisted and always high; the catch is a 0.2 s pull plus a soft rope (outward speed bleeds off over ~0.1 s, energy goes back into the swing), rope shortens so arcs never scrape the street, wall slide, roof-edge vault, release boost, classic glide. Tested by per-frame acceleration: no spikes except take-off.
   - `laser.ts`: church mirror puzzle (classic port; E pick/drop, R rotate, layout shared `city.mir`); solving lowers the Web-slinger hero who gives the web (flag `city.web`, achievement `city.church`).
   - `plane.ts`: airfield = roof pad + lift door; catapult picks the most open heading; W that launched you is ignored as «dive» until released; E in the air bails out into the glide; crash → explosion → glide; respawn 4 s.
   - `races.ts`: «Квартал», «Большое кольцо» (cars), air rings, web «Косточка» (classic bone course, gives the lighter). Countdown 6 s when others are online, MP events `race.go`/`race.cp`, medals in `game/progress.ts` (car thresholds come from a bot: sedan 26/57 s, sport 23/52 s).
   - `shops.ts`: contract for the economy block. `shopSpots()` is deterministic (4 buildings nearest the plaza, door on the road face, entrances kept clear of props) → `{id, door, n, b}` for weapons/cars/pets/clothes; signs + door with «скоро» toast now. Replace the toast with the real shop UI.
   - Dev panel shortcuts: web, solve church, hero, sport car/bus nearby, airfield, race starts, night.
   - **Playtest fixes 2026-12-20** (user feedback batch):
     - `missions.ts` = «Кототакси»: red phone booths (`boothCells()`, sidewalk of a horizontal road, x = cell+18) ring when you are near; E → a cat-person waits 70–150 m away, drive up and stop → it sits in your first passenger seat → drive to a named place 140–260 m away (yellow ring) and stop. Reward `city.taxi`; first delivery sets `city.catsDone`.
     - Dog-people ambush: 25% per ride (story: forced on the 3rd ride without one, `Save city.noAmbush`), 30 s, crowds of 6–9 spawned on the road ahead (≤16 alive, refilled below 9), run them over (speed > 6, car box + 0.45 m), combo = kills within 2.2 s, score = Σ(1 + ⌊(combo−1)/3⌋) → record `rec.dogs` (menu) + `ach.dogs25`. Standing (< 3 m/s): dogs surround the car and hurt it (1.7 hp per dog per 0.45 s, × NG+ level). Car wrecked → you are ejected and beaten (4 hits or 4.5 s) → job failed. Wrecked passenger car = failed. Guns hit dogs too (`missions.ray`). First survived ambush = old story reward (`city.cleared`, lighter, smith outfit).
     - One event at a time: `Races.running` blocks booths, `missions.active` blocks race starts and race invites. Esc ("quit") cancels a job.
     - `carfx.ts`: tyre marks (instanced ring buffer, rear wheels while `slip`/`drift`), tyre smoke, nitro flames on the exhausts, HUD gauge (car HP + nitro), repair gantries (`repairAt(cx,cz)` 9% of horizontal road segments, x = cell+12, never near the plaza): drive through = `Vehicle.repair()` (HP + crumpled ends restored, not wrecks).
     - Driving: Space = drift (`Vehicle.drift` 0..1, low grip, keeps speed with throttle, recovers after release), mouse = free look (eases back after 1.4 s unless a gun is out), guns work from the car (aim = camera; own car excluded from hits; player forced to third person while driving). H = horn while held (`Audio.horn`, synth disc-horn; others hear it by distance).
     - Seats lowered + taller cabins + avatar scale 0.88 in cars (`SEATED`) so the big head fits; sport car is a convertible; light paints are satin (were blowing out under bloom).
     - Roads: centre dashes only between crossings, zebras on all four arms (texture in `layout.ts`); street trees/lamps/hydrants moved onto the 0.9 m sidewalk strip (5.45 / 5.4 m from the road line), trees skip spots next to a house wall. Park fountains are breakables of type `f` (debris + 14 s geyser).
     - Web: line starts at the real hand bone (`Avatar.handWorld`), glide = belly-down flying-squirrel pose with suit membranes built from bones (`web.ts drawWing`), banking in turns; the anchor marker is a small pulsing white dot.
     - Church puzzle (`laser.ts`) is now 3 stages (`STAGES`, solutions in `sol`, checked with a brute-force solver): 1 mirror → 3 mirrors through a crystal → prism splitter + 2 mirrors lighting the cross AND the chalice before the altar through a crystal. Shared key `city.lz` `{st, p}`. Candles on the cross show progress. Web-slinger speaks with `Audio.babble` (soft Sims-like mumble) instead of a beep.
     - New earn sources `city.taxi`, `rec.dogs` are in `economy.ts` + regenerated `supabase/economy_seed.sql`: the seed must be applied on the server or signed-in players get nothing for them (applied 2026-12-20 14:41 UTC: 38 rules, 100 prices).
     - Dev panel (city): «Засада собаколюдов» puts you in a car with a cat and starts the ambush at once.
   - Not done: EN/UK strings for the new keys (fall back to RU), engine sound is synth (`Audio.hum`), bus/van look is simple. Needs the user's playtest: web feel, plane controls, race medals in MP.
8. **Economy + shops + weapon modes:** DONE (2026-12-20).
   - Currency «жетоны» ◈. Rules and every price live in `src/game/economy.ts` (sources with amount/daily cap/min gap/plausible max score, family caps, prices, stakes, daily tasks). The client wallet is `src/game/wallet.ts` (`ctx.wallet`): guests keep a local wallet (Save `wallet`, no wagers), signed-in players go through Supabase RPCs.
   - Supabase (project keatnvvybupiauqysouj, created by Claude in the SQL editor with the user's OK): `supabase/economy.sql` = tables `jr_wallet, jr_owned, jr_ledger, jr_earn_log, jr_best, jr_rules, jr_prices, jr_matches, jr_stakes` (RLS: own rows read-only) + SECURITY DEFINER functions `jr_state, jr_earn(src,score), jr_buy(item)`; match functions in `wagers.sql` (below); only for `authenticated`. **To change a price, reward, mode timing or stake size:** edit `economy.ts`, run `npm run econ:sql`, paste `supabase/economy_seed.sql` into the SQL editor.
   - Earned from: mini-game records (more for a new personal best), 21/tea wins, city races by medal, city missions/church, daily tasks (3 per UTC day), arena placement (`mp.*` with people, `bot.*` vs bots).
   - City shops (`worlds/city/store.ts`, UI `ui/shop.ts` with a live 3D preview): clothes (new hats/accessories in `outfits.ts`/`wear.ts`), pets (`game/pet.ts`: follow the owner in every world, ride in the car's pet seat, colour + nickname set for free in the pet shop or «Персонаж» → «Питомец», saved per kind in `petStyle`, synced as `kind|colour|name` by `petToStr`), weapons, cars (dealer delivers to the lot; garage: engine/handling/nitro levels, paint, rims; Save `garage`).
   - Guns: `game/weapons.ts` (stats + meshes, each gun has a role) and `game/gunplay.ts` (shooter-side hits, batched `gun.hit`, victim announces `gun.ko`, rockets `gun.rk`). City: PvP only between players who both have a gun out.
   - Arena `worlds/arena/` (door «Арена на крыше» next to the gun shop; dev panel «Арена (крыша)» + match shortcuts): roof map in `layout.ts`, bots in `bots.ts` (host-simulated, `ar.b` 5 Hz snapshots, `ar.bh` damage to players), modes in `index.ts`: «Арена на время» (4 min, respawns, first to 15), «Последний на районе» (pistol + pickups, 12 s truce, shrinking zone, no respawns), «Захват точки» 2×2/3×3 (bots fill teams). Arena host = smallest player id in the arena (not the session host); shared keys `ar.m` (match), `ar.s` (score/clock/pot), `ar.pk` (pickups). A hidden host tab keeps the match going from a timer.
   - Wagers + mp rewards are **server-refereed** (2026-12-21, `supabase/wagers.sql`, applied on the server; run it again after any re-run of economy.sql):
    - `jr_open(match, stake, mode, roster uuid[])` by the first signed-in player of the match (any match with ≥ 2 signed-in people, stake 0 too); stake must be in `jr_stake_levels`, mode in `jr_modes` (both from `MP_MODES`/`STAKES` in economy.ts via `npm run econ:sql`).
    - `jr_stake(match)`: roster members only, within 45 s, before any report. `jr_report(match, winners, top)`: every staked player, not earlier than the mode's `min` seconds. Settles when one result has > half of the staked votes; all voted without majority = refund; at mode `max` + 2 min the majority of the votes that came decides, else refund. The server pays the pot AND `mp.win/top/play` (jr_earn refuses `mp.*`). `jr_result(match)` for the client. `jr_settle` is gone.
    - Client: `worlds/arena/referee.ts` = every player's own count (person deaths only from the victim's `gun.ko`, bot deaths only from the arena host, kill credit needs range, health model from `gun.hit`/`ar.bh` bounded by `HitGuard` in gunplay.ts, med kits, regen, zone damage, god-mode → forced death; own capture tally). It reports the host's result when it fits its own count (small lag slack), else its own, so a lying host is outvoted. Victims also cut incoming damage with `HitGuard` (city too). Dev panel (arena): «Судья: мой счёт vs хост».
    - Remaining trust gap: a majority colluding; a shooter's hits are still shooter-side (bounded per weapon, no line-of-sight check).
   - Weapon physics (2026-12-21, `game/ballistics.ts` + `gunplay.ts`): bullets are projectiles (`WDef.speed`, gravity × `drop`), the shooter decides hits when its bullet arrives; `gun.hit` entries now carry push direction `[id, dmg, w, head, dx, dz]`. Recoil climbs + drifts (pattern on auto) and ~75% comes back (`climb/drift/recover`); viewmodel springs (kick, sway, landing, shotgun pump / rifle bolt with casing on the action, reload roll + mag drop); dynamic crosshair = real spread; damage-direction arc; head/kill hit markers. Casings, sparks/chips, soft bullet holes, scorch marks (pooled InstancedMesh). Knockback: `Player.push()`; hits push by `WDef.knock`, explosions throw everyone, own rocket = rocket jump. Explosions: core + fireball + one reused light + smoke. `GunplayOpts.bodies` (arena): knocked-out characters topple as a SkeletonUtils clone and drop their gun. All of it is local per client (no extra messages).
   - Arena additions: exact ray vs boxes (`rayBoxes`, `vh`/`ry0`/`mat` on colliders), more cover (jersey barriers round the point, half walls, ducts before the decks, flank sheds, antenna platform), breakable crates (`ar.ph` damage batches to the arena host, broken list in shared `ar.br`, reset each match) and red barrels (`ar.bx` explosion for everyone, chain reactions, respawn after 40 s in ffa/cap), loose cones/buckets/boxes/tyres you kick and shoot (cosmetic). Bots get knockback + a flinch. EN/UK strings for arena/guns added.
   - Team choice (2026-12-22, capture mode): each player picks Синие / Любая / Красные in the kiosk panel (`ar.tm` event → arena host keeps `ar.tp`, Save `arenaTeam` re-sent on arrival); start puts wishes first (up to the team size), the rest even out, bots fill.
   - Not done / needs the user: real two-person playtest (bots tuned with headless sims only), a daily-tasks panel in the menu (data is in `Wallet.daily()`).

## New content plan (2026-12-21, thread «Спланировать и сделать новый контент»)
User asks (one message): event invites, rhythm MP, guest disclaimer, editors + workshop, minimap markers,
player interactions, better flip, tactile world (no clipping, climb onto things, punches), co-op rethink of quests.
Blocks in dependency order (⇒ = needs the block before it). The user playtests instead of long headless checks.
- **B0 Guest disclaimer** — DONE: `Menu.guestGate()` before a guest starts a new story (Play with no story / New game). Texts `guest.*`.
- **B1 Tactile body** — DONE 2026-12-21: `Collision.dyn` = streamed solids (city: props by type with real tops, stopped cars with roof heights,
  `PROP`/`ROOF` in city/index.ts). `Player`: `tryMantle` (jump key in front of a ledge ≤ 1.75 m, or run into an edge in the air ≤ 1.2 m above the feet),
  `lean` (hands on the wall you walk into), `separate()` (players are solid, `Player.bodies` set by Game), `punch()` + `shove()` (uses `push()` from the
  weapons thread + a stagger). Game `pollPunch`: LMB/RT with empty hands on foot (LMB still means "use" when something is in focus) → net event
  `pl.p`; each victim checks reach/cone itself and gets shoved; `World.onPunch(at, dir)` (city: `propsRay` → small props break, dogs/cars take 18).
  Flip: pivot at the hips (`Avatar` moves `body.position`), tuck pose, eased spin 0.7 s. Room/other worlds: add `top` to furniture boxes when the user finds spots.
- **B2 Player interactions** — DONE 2026-12-21: `game/social.ts`. Look at a player within 1.9 m → E («{name}: взаимодействие») → status menu 1–6
  (five, hug, shake, ride on shoulders, dance together, push). Asks go as `pi.ask`; the other side gets `Hud.offer()` (generic card with countdown,
  Y/N = new rebindable binds `yes`/`no`, buttons clickable) → `pi.go` → both avatars play `Avatar.pair(kind)` (or dance) and both players step to
  a fixed gap facing each other, frozen for the length. Ride: mount `sh:<carrierId>`, `NetSession.prePlace` seats remote riders, poses `ride`/`carry`,
  Space gets off, a push or the carrier mounting a car drops you. Push: `pi.push`, no answer needed. `Hud.offer` is meant for B3 invites too.
- **Modes + one lobby for everything** (2026-12-22, user request). Main menu: «Сюжет» / «Онлайн» / «Онлайн-кооп»; `game/session.ts` holds the mode, the room tells joiners through the shared key `room.mode`. «Онлайн» = games only: `Save.sandbox` keeps story keys/flags in memory, so the story save is never touched. `game/games.ts` = registry of every multiplayer game (options, own choice like the arena team, place, `run`); `game/events.ts` = lobby logic (invite → teleport → «Готов» → auto start → `events.again()` rematch), `ui/lobby.ts` = «Игры» hub + lobby panel. In-world entry points call `ctx.events.play(id, opts, solo)`; a world that owns its game registers `ctx.events.on(id, (e) => …)`, seats people with `events.arrive(id, …)`. Everything below about `events.lobby/open`, `mine/crew.ts`, the arena kiosk panel, the B key in 21 and 20 s race windows is history. Both big snakes are single-player only (user decision 2026-12-22: «Змейки не надо»).
- **Menu rework** (2026-12-22, user's correction, replaces the three main-menu buttons above): one item «Играть с друзьями» (`Menu.friends`) → «Свободный» (`free`: sandboxed save, all worlds open, hub shows places), «Кооп-сюжет» (`coop`), «Мини-игры» (`online`, the hub with all games). Every game's place in the world calls `ctx.events.play(kind)`, which ALWAYS opens the same lobby panel, also for one player offline: settings, «Друзья» block, «Играть» (= Enter). Offline «Позвать друзей» makes a co-op room on the spot (`Events.openRoom`); whoever enters while the lobby is open is invited and lands in it at once. Settings are remembered per game (`lb.<kind>`, never the wager). `GameDef.one` = label of «play alone» when it means bots / one screen. Workshop levels still start at once when nobody else is in the room. Snakes and shells are single-player, no lobby. `World.onGameOver` = a mini-game started here has ended.
- **Shared fights** (2026-12-22): `game/coop.ts` (`Coop`): one packet per player 5–10 Hz, the first living player leads the world (enemies, bosses), the lead moves on when they leave or fall silent for 4 s; down → a mate revives. Used by megalodon, Kotoridor (`net.ts` Party) and mine (`net.ts` Crew, one cart with seats). Checked with 2–3 pages over the local transport only, not over real Supabase.
- **B3 Events + invites** — DONE 2026-12-21: `game/events.ts` → `ctx.events`.
  - `gather(spec)` (host, awaits): solo → resolves at once; with others online → panel «Позвать / Позвать всех онлайн / Старт / Отмена»
    with live status per player (приглашён / в пути / готов / отказался, and which world they are in). Start → `ev.go {players, in}` →
    everyone in it gets the letterbox title card for `in − 3` s (player frozen), then the activity runs its own 3-2-1. Guests start through
    `events.on(kind, fn)` (a start that comes while their world is loading is kept and delivered with the remaining time).
  - Guests: `Hud.offer` card (Y/N), accept → goTo/teleport to `spot` (spread on a 1.4 m circle) → world's `events.arrive(kind, i)` prepares
    them (city races: a sedan beside the line / the plane on the pad) → `ev.rdy`.
  - `open(title)`: non-blocking invite for versus mini-games that already have a 20 s seed window (korridor, megalodon call it
    next to their `*.open` event): accepting brings you to where the host stood and presses «use» on the same machine.
  - City races use it (`Races.start`); the old `race.go` broadcast is no longer sent. `events.done()` when an activity ends.
  - Not wired yet: arena (has its own lobby), 21/tea (seats), snakes (behind the PC snake gate), co-op jobs (B7).
- **Mine MP** — DONE 2026-12-22 (`minigames/mine/crew.ts`): the 20 s seed window is gone. Everyone inside the mine screen is a crew member
  (`mine.crew {st, h}` heartbeats, `mine.bye`); one is the host (first in; if they leave, the smallest id takes over). The host sees who is here /
  invited / on the way / still riding, invites via `events.lobby({inside: true})` (guest is teleported and the nether's `arrive('mine')` opens the
  mine lobby), and the start button waits for people on the way (max 25 s) or still riding, with «Начать без них» as the way out.
  Start = `mine.go {id, seed, players, in}` → same tunnel, shared 3-2-1. `mine.st` (1 Hz) feeds the board and the results table, which stays
  live until everyone finished, died or left. Rematch: the host starts from the results screen and takes everyone along.
- **B4 Rhythm MP** — DONE 2026-12-21: «Дуэль: позвать игроков» on the song screen (online with others) → `ctx.events.lobby()` inline in the
  rhythm UI (`lobbyRows`), invites everyone → «Старт дуэли» → all players start the same song + mode on the same beat (`begin(delay)`, the
  board shows 3-2-1 before t0). Guests: room registers `events.on('rh')` → opens the game straight into the song. Duel rules: no auto-restart;
  every 25 notes in a row sends `rh.atk` → the rivals' upper board is fogged for 3 s (notes appear late). Shared scoreboard keyed by the event id.
  The loose 20 s versus window still works for solo starts.
- **B5 City terrain + props kit** — DONE (2026-12-21). `worlds/city/kit.ts`: pieces (`ramp kicker bridge overpass barrier tires banner boost cones quarter ledge rail arch rock gwall`), each = type + x/z + yaw. `pieceParts` → colliders (`gen.ts` `KPart`: oriented box, top can slope along local z, `y0` underside so traffic passes under decks, `sl` = slope a body may climb onto a deck with), `pieceMesh` → look. Colliders live in `gen.ts` (`kitAdd/kitRemove` by tag, zone pieces generated lazily per cell) and feed `cityHitY` / `cityGround` / `cityHit` / `carHit`, so walkers, cars, the plane and the web all see them with real tops (the tactile-body thread can mantle onto them through the same functions).
  - Open cells (`gen.ts` `zone()`): park (old look), lake (water, sand, arched footbridge, ring of trees), dirt (smooth hills `terrainH` → `cityGround`, barriers with gaps, ramp, kicker, rocks, tyres), skate plaza (quarter pipes, kicker, ledges, rails, graffiti walls). `bld()` now leaves ~9 % more cells open, only outside the plaza box (cx −3…3, cz −3…2) so shops, airfield, bone roof and the workshop never move. Fixed: dirt yards (−4,0) + (−3,0) joined by the **overpass** over road x = −90 (traffic drives under). Street banners hang over ~9 % of street segments; a car tears them (respawn 40 s).
  - Cars have height now (`Vehicle.y/vy/air/landed`, `Vehicle.ground` hook set by the city): they climb ramps and hills, fly off crests, pitch with the ground, land with a thump (hard landing dents). Street props are skipped while the car is above 1.6 m. Boost pads fire 1.4 s of nitro. AI traffic stays 2D (treats kit pieces as walls).
- **B6 Workshop + editors** — DONE (2026-12-21). City: purple garage door with neon «МАСТЕРСКАЯ» on the 5th house from the plaza (`shops.ts` `workshopSpot()`), E → world `workshop`. Hall (`worlds/workshop/layout.ts`): room wallpaper + fairy lights, three plinths with animated miniatures (race track, plane in rings, laser box), laser lab floor at the back. E at a plinth → `editor.ts` panel: list (premade 2 each, mine, shared online) + editor. Track editor = top-down city map (pan/zoom, start, checkpoints inserted after the selected one, 8 kit pieces, rotate R/Q, red = hits a house). Ring editor = rings with height / rotation / tilt sliders, «aim all». Laser editor = grid up to 8×5; the designer places the movable mirrors/prisms where they SOLVE the puzzle (save only when everything burns), play scatters them to the rim (`levels.ts` `scramble`). New laser pieces: colour filters (beam turns blue/red, targets need their colour), portal pairs, bolted mirrors.
  - Play: track/rings → `PLAY` hands the level to the city, which spawns a sports car at the start (or boards the plane), runs it through `Races.startCustom` (medals from course length, record `rec.lvl`, MP: the `race.go` event carries the level so friends at the start join) and returns to the workshop after the finish or Esc. Laser → loads in the lab (shared state `lab`, friends solve together, record = time).
  - Sharing: `supabase/levels.sql` (`jr_levels`, `jr_level_put` signed-in only, 30 per player, 12 KB, `jr_levels(kind)` newest 40, `jr_level_play`). Client `Levels.online/share` in `levels.ts`.
  - Needs the user: playtest (jump feel, overpass, editors), no records/leaderboards for custom levels (local best only).
- **B7 Co-op quests rethink** ⇒ B3: design doc first (current triggers → co-op versions that fit the concept, like Кототакси booths), user approves, then implement.
- **B8 Minimap markers** — DONE 2026-12-21: `MapDot` kind `poi` (emoji → line icon via ui/icons.ts, `minor` ones hidden when zoomed out with M).
  City `buildPois()`: shops, arena door, workshop, race starts (car/plane/web), church, Кототакси booths; repair gantries per nearby cell.
  Map cells are tinted by terrain zone (park / lake / dirt / skate). Also fixed: street banners showed mirrored text from behind and cut long slogans.
- **B7 Co-op quests**: proposal doc https://claude.ai/artifact/VSEGcad8Za23bXoeLpPqr4 (8 story steps: solo still works, together faster, shared reward
  for everyone near; trigger swaps: lava → cauldron lift, any pool jump → cannonball splash, room corner → wallpaper crack). Waiting for the user.

## Deferred until the main game is done (user, 2026-12-20)
- ~~Records / achievements rework~~ DONE 2026-12-20 (see «Records, leaderboards, achievements» below).
- Keeper («симс») mode: parked. The Nether crystal only goes into the inventory (item `crystal`); the mode stays reachable from the dev panel. Decide later what the crystal does.
- «Чаепитие» / «Двадцать одно» clarity pass DONE (rules card on first visit + «?» button, cards left in the deck, bust / bitter odds, round banner, heart shake, card flip; shared helpers in minigames/twentyone/help.ts). Awaiting playtest.

## Records, leaderboards, achievements
- `game/progress.ts`: `RECORDS` grouped by place (`GROUPS`, story order), every activity listed (unplayed = «—», `secret` ones «???» until played). Added: dragon-flight rings time, Кототакси rides (`rec.taxi`, counted in `city/missions.ts`), arena best kills. Clicking a record opens its leaderboard (`Menu.board`).
- Leaderboards: board specs in `game/boards.ts` (same ids as records; `hi` / `lo` = time, stored in tenths of a second / `count` = grows at most `step` per minute). Server: `supabase/boards.sql` (tables `jr_boards`, `jr_lb`; `jr_post` for signed-in players, `jr_board` top 20 + my place for anyone; names come from the account nick, never the e-mail) + seed `supabase/boards_seed.sql` (`npm run boards:sql`). Client `net/Boards.ts`: local `Save` stays the source; while signed in it posts changed records on sign-in, every minute and when the Records screen opens, so mini-games need no extra code. Trust: same as the economy (client-reported, range + rate checks only).
- Achievements: curated to 24 that take skill or exploring (dropped story steps: window, portal, first cassette, dog, city cleared, snake 20; 21/tea need 10 wins; any gold → gold in all four races; new: 25 taxi rides). `AchDef.test()` = unlocked by saved progress. Old flags still unlock their outfits. Shown as a badge showcase (earned first, tap/hover for the condition).
- New record = line in `RECORDS` + line in `BOARDS` + `npm run boards:sql` + paste the seed in the SQL editor.

- **City deferred fixes** — DONE 2026-12-21 (user list msg «Правки по городу на потом»). Awaiting the user's playtest.
  - Street banners are gone. New kit piece `billboard` (`kit.ts`, `BB`, `BB_SPEED` = 19 m/s): legs + catwalk + lit ad panel from 3.6 to 7 m. Cars pass under it; only a car in the air reaches it; slower than `BB_SPEED` = bounce + dent, faster = smashed (debris, toast, back after 60 s; `KitLayer.onBillboard`). Every dirt yard has one where its ramp aims, the overpass has one past each end. Also in the track editor (text editable like banners; banners stay for old levels).
  - Markers spread out: shops / workshop pick the house nearest their own spot (`shops.ts` `SPOTS`, ring 70–110 m), airfield near `AIR_AT` (-45,-80) in `plane.ts`, race starts moved off the plaza (`races.ts` `KV`/`BIG`, same loops), two fixed taxi booths moved out.
  - Car models (`vehicles.ts` `template()`): side profiles extruded with rounded edges and wheel arches, see-through glasshouse (pillars + panes), lights, grille, bumpers, plates, mirrors, seams; lathe tyres + 5-spoke rims. Merged per material and cached per kind (~12 draw calls a car). `VMesh` contract unchanged (ends crumple, glass hides on char).
  - Foliage: crowns/bushes are double-sided and `foliage.ts` `LeafVeil` tints the screen green with a ring of leaves while the camera is inside one.
  - Rooftop clutter (`gen.ts` `roofBits`): AC units, water towers on legs, antennas are solid (in `eachSolid`/`solidsAround`); airfield and bone roofs are kept clear (`clearRoof`).
  - Church: painted star vault instead of the black ceiling, opaque leaded glass (alphaTest, no see-through panes), world-scaled gable UVs, column brick repeat, shingled spires, dressed stone arches/ribs; puzzle blocks textured, mirrors read as glass.
  - Map: M (rebindable `map`) opens the full city map (`minimap.ts` `toggle`/`drawBig`: north up, wheel zoom, drag pan, click = waypoint that shows on the compass and minimap, legend). Input is blocked while it is open.
  - Car camera: `chase()` marches from the car to the wanted spot and stops before the first solid (`camT` snaps in, eases out), so it no longer shakes against walls.
  - Merged lots (`gen.ts` `closedH/closedV/onClosedRoad/armOpen`): ~6 % of road segments between two blocks (more between open zones) are paved over with a lawn bed, trees and benches (`layout.ts`). Never two missing arms at one crossing, never near the plaza, special houses (`reserveCells`) or race routes (`reserveRoute`). Traffic turns away from them, nothing spawns on them, booths/repair skip them, minimap draws them.
  - Lakes have a real bowl (`lakeH`, depth 1.15 m, bed mesh): wade in, cars slow down and throw water (`inLake`).
  - Debug handle for screenshots: `globalThis.jrCity = { fleet, C }`.
- **City playtest 2** — DONE 2026-12-21 (user msg «Удар рукой нелепый…»). Awaiting the user's playtest.
  - Ramps: zone kit colliders were at y 0 while their meshes sat on the hill terrain (`kit.ts` `baseOf`), so cars never left a ramp. Air gravity 17 (was 24) and a 1.2× kick on take-off. Dirt yards were re-laid for a run-up (user: «невозможно разогнаться»): `gen.ts` `rampAxis` picks a side with a live road, that side has no barriers, `dirtLocalH` flattens a 7 m lane through the middle, the ramp sits past the centre and the billboard 4.5 m past its lip (`BB_SPEED` 17). Checked: sedan entering at 14 m/s leaves the lip at 19 m/s and passes the panel at 3.8 m.
  - Punch (`game/fist.ts`, `Player.punch/impact`, `World.onPunch`): first-person fists jab, the body steps in, the view leans and jolts on a hit; city `onPunch` throws debris/dust and shoves nearby cars. Other players in reach flinch.
  - Car camera no longer flies into leaves (`setLeafSide(false)` while driving). Bus rear side windows fit the body.
  - Traffic (`traffic.ts` `driveAI`): someone in the lane → brake, honk after 0.7 s (`FleetHooks.honk`), after 3 s drive round through the other lane.
  - Church: short pews in the side aisles, facing the altar, solid (`church.ts` `PEWS`). Emitter, cross, chalice and every lying mirror/prism are solid (`laser.ts` `solids()`, rebuilt each frame into `EXTRA_SOLIDS`; a piece dropped onto someone stays passable until they step off).
  - Facades (`facades.ts` shader): whole bays across each face and whole storeys up each wall (bay width = face / round(face / 6)).
  - Jumping onto cars: the on-foot car push-out ignored height and shoved you off the roof after the climb; now skipped above `ROOF[kind]` − 0.45.
  - Arena: the exit door lies flat on the hut's side wall.
  - Room: chair is solid (seat 0.54, backrest), closet has two doors that swing open while anyone stands in front.
  - Secret bookcase (room): «Потянуть за книги» fires `room.pull`; 2+ distinct players within 4 s → `shared room.shelf` = the case slides 1.25 m aside and shows a crayon doorway; walking in → `drawn`. Dev panel (room): «Полка в одиночку».
- **City relief** — DONE 2026-12-21 (user picked «районы на разных уровнях»). Awaiting playtest.
  - `gen.ts`: `nodeH(i, j)` = height of every crossing (0 on the plaza / church box, the overpass yards share one low level, 0–17.5 m elsewhere); `streetH` blends the four crossings (flat over each 5 m crossing); `cellBase` = block terrace (mean of its corners); `groundH` = street + a 3 m bank to the terrace; `terrainH` = `groundH` + zone shape (`zoneH`: dirt hills, lake bowl). `Bld.y` = the house's terrace; every solid top is absolute now (`y + h`).
  - Everything with a height now adds the ground: layout instances (`put` lifts by `groundH`, houses + roof clutter by `b.y`, a stone plinth under each house, merged-lot paving laid in tilted strips), the ground is height-mapped per-cell tiles (grass-tinted banks), kit pieces/colliders/triggers (`liftedParts`), zone meshes at `cellBase`, AI/mirrored cars `Vehicle.hug`, missions NPCs/booths, shops doors, airfield (`b.h` there = absolute roof), races (car checkpoints on the street, rings lifted), debris/fx floors, skid marks, lake wading.
  - Round 2 (steeper, user «давай круче»): `nodeH` = slope-limited envelope (`min` over a 9×9 window of `wantNode + SLOPE*dist`, `SLOPE` 5.5 m per block), so heights reach 0–17.5 m but no street climbs more than 5.5 m per block; plaza 0, overpass yards 3. Ground = per-cell tiles kept within 8 cells (no full rebuild hitch); tile normals from `groundH` differences, so no seams.
  - Camera/feel: car chase camera smooths the car height (`camY`) and stays above the terrain behind; air landing counts only the speed into the slope (downhill landings don't shake/damage); `Player` snaps to the ground while walking down (no string of micro-falls) unless the drop is bigger than one step.
  - Zone surfaces (dirt, skate slab, lake lawn/sand/bed) are draped per cell over the street→terrace bank (`kit.ts drape`, freed on unload) with polygon offsets (water > sand > lawn/dirt/skate > ground tiles). The lake (`LAKE_R` 6.4) sits on the flat terrace so the water stays level. Passenger camera and remote-driver seats follow the car's height (`carOf` y = base).
  - Round 3 (playtest): car leaves the ground over crests (`Vehicle.vertical`: ground drops faster than gravity → air). Merged lots are now district shapes (`gen.ts district`: 5×5-cell districts, one shape each — pair, 2×2, strips of 3–4, L, T, plus, long-L; a crossing loses 0/1/2/4 arms, never 3; `crossingGone` = middle of a 2×2, paved with a round bed). Lot paving is a material group of the ground tile (`lotM`, follows the road's curve); banks are a grass group only on the 5.6–8.6 m slope where levels differ. Skate/dirt solids on a bank get a concrete foot (`kit.ts SKIRT`). Dirt yards: no kicker, rocks/tyres in corners, no sidewalk trees/lamps on the ramp's run-up and landing sides.
  - Traffic: turns are quarter-circle arcs planned ~26 m ahead (`traffic.ts plan/arc`, slows to ~7 m/s); spawn/despawn never inside the camera view within 125 m (`FleetHooks.seen`). Pedestrians: `people.ts` (local per client, ≤18, walk corner to corner round blocks and across zebras, cars brake for them, dodge or get flung, shout `ci.ped.hey`).
  - Boulevards (curved streets): `gen.ts blvdOf/blvdPath` — ~45% of districts trade their lot for a strip of 3 houseless cells (zone `blvd`, picked by hash so `bld()` can ask without recursion; validated against reserved cells/race routes in `district`) with an S-shaped street between the two cross roads. Look: `layout.ts makeBlvd` (asphalt ribbon with lines, raised walks + kerbs, avenue trees, lamps; lawn ground; sidewalk props within 5 m skipped via `nearBlvd`). Shared sampling `blvd.ts`. Traffic takes a mouth with 40% (`plan.mouth` → arc in → `route` follows the lane polyline → arc out left/right).
  - Anything new in the city must place itself at `groundH(x, z)` (or `b.y` on a house) — y = 0 is only right on the plaza.

## UI style (one look for every in-game message)
- Icons: `src/ui/icons.ts` (installed first thing in `main.ts`) swaps every known emoji for a monochrome LINE glyph (24×24, 1.6 stroke, round joins; `fill="#fff"` = solid detail) that takes the colour of the text around it: DOM via CSS mask + `currentColor`, canvas `fillText` tinted with the current `fillStyle`. Keep writing emoji in content; a new one needs a line in `SVG` there (same line style), otherwise it shows as a system emoji. `iconEl(e)` makes an icon element.
- HUD (`ui/Hud.ts` + `style.css` «chip» block): status (top centre), prompt (bottom), toasts (top right, max 4), inventory, compass, coins, roster, chat all share one glass chip (`--hud`, `--hud-line`, `--hud-shadow`). Toast: a leading emoji goes into the icon slot (`toast('🏆 Рекорд')`), gold = achievement/reward. Prompts drop decorative icons.
- Key hints: write them as `K — action · K2 — action2`; `ui/rich.ts` (`rich`, `setRich`) renders key caps + separators. Used by status, prompt, toasts, shop hints, mine/snake/rhythm/keeper help lines. Keys = ≤3 chars, ALLCAPS, `A/D`, `1–5`, or words like Пробел/Shift/Esc/ПКМ/мышь/колесо/клик.
- Write messages short: one line, no emoji in the middle or the end.

## Emote wheel and emotes
- `ui/EmoteWheel.ts`: the wheel never releases the pointer lock (old version did, and Chrome refuses a re-lock for ~1 s, so the mouse "broke"). While open, `Input.lookSink` routes mouse/stick deltas to a virtual cursor. Hold G + flick + release, or tap G then aim + click; 1…0 pick directly; right click / Esc / Q cancel. Touch and an unlocked mouse use the real pointer over the wheel.
- Emotes: `EMOTES` in `game/Avatar.ts` (order = wheel order = number keys), lengths in `EMOTE_LEN`, poses in `Avatar.update`. Dance cycles 3 moves. Icons: `game/emoteIcons.ts` (one SVG path set, used by the wheel and the bubble over the head).
- First person: `Player.emoteCam()` swings the camera to the front for the emote; it lets go on a step, a mouse look, or when the emote ends.

### Co-op branch (user decision 2026-12-21: main story unchanged, works in MP; third co-op ending)
- Story credit in MP: `game/credit.ts`. Any story flag (not `ach.*`), quest item or cassette I get is sent (`st.cr`) to players in the same world and applied there (`World.onCredit` refreshes visuals). Room window is shared (`room.window`), pool ending (`pool.end`) takes the whole group.
- Nether: «Купаться запрещено» sign on the shore nearest the portal (lava still leads to the table).
- Backrooms: maze from shared seed `br.seed`. With 2+ players inside, the real (drawn) door pulls everyone into `worlds/drawn` (`br.coop`).
- `worlds/drawn/` (layout.ts scene, art.ts crayon kit, index.ts logic): ghost bridge (two plates), colouring field (crayon per player, double tiles need two), eraser ring (survive 40 s, stand by an erased friend to redraw), door home with three crayon slots → all at the door → ending «Вместе» (`story.coop`, `ach.coopend`). World master = lowest id in the world simulates; shared keys `dw.got/br/col/er`. Dev: «Можно одному» + trial shortcuts.
- Side games: booths call `ctx.events.play('mono' | 'croc' | 'alias')` (common lobby, `game/games.ts`).

### Party games of the drawn world (2026-12-21, side games, not story)
- `src/minigames/party/`: «Карандашград» (`mono/`, property board game, 2–6 seats, bots), «Каляки» (`croc/`, drawing + guessing, 1–2 artists share one canvas), «Объяснялки» (`alias/`, explain words: typed clues are filtered for the word's root, typed guesses auto-checked; solo or 2 teams; harder words worth more, skip −1, streak bonus, «last word» steal).
- 2026-12-22 rules pass (user: «логика и режимы как на monopoly-one»; own names/art): refused lot → auction (others bid in turn, step ≈10% of price, 12 s per bid online), 4 floors + tower (`MAX_LV` 5), one floor per district per turn, floors sell back at 100%, a mortgage expires after 15 owner turns (`MORT_TURNS`, number on the lot). Modes in the common menu (`games.ts` mono opts): quick (third die `D3`: +1..3, bus = choose d1/d2/sum, pencil man = after resolving jump to the next free lot), 2×2 teams (exactly 4 seats, alternating, no rent between mates, team worth decides), rounds 15/25/40/∞ (∞: no «Старт» salary after round 30 and rent +25% per round, `rentMul`, so bot games always end — checked with 200 headless bot games via tsx). Every action is animated (`board.ts` `Fx`: coins payer→payee/bank, ownership stamp, floor pop, Puddle splash, card drawn from the deck in the middle, pulsing lot + gavel at auction, bus targets); `index.ts` `visualize()` derives them from state diffs, delayed until the token finished walking.
- One player from the common menu: PartyTable keeps a one-player `EvStart`; Карандашград adds bots up to 2 (4 for 2×2), Каляки/Объяснялки start in one-screen mode with the menu's settings. Rematch alone = `table.join()` re-applies the settings.
- Shared base: `table.ts` (`PartyTable`: master = smallest seated id still in the world, state in `ctx.shared('pg.<game>')`, `.join/.leave/.act/.setup` events, `st.now` for clock skew), `shell.ts` (overlay, lobby, chips, guess judge, `holdInput`: input.blocked while open so the free mouse doesn't trigger the pause menu; E/Space/Q handled there), `words.ts` (one row per concept in RU/EN/UK + difficulty + drawable), `crayon.ts` (crayon canvas helpers), `party.css`.
- Offline: board game with bots; the word games have «Одним экраном» (local teams, one device).
- Ink sync: `pg.croc.ink` events, ~8/s per artist, batched points; undo/clear are events. No history for late joiners (they spectate until the next match).
- Entry points: drawn world booths through the common lobby (`run` in `game/games.ts`, world id `drawn`); dev panel «Настолки нарисованного мира» starts them in the current world.
- Records: `mono` (wins), `croc` (best match points), `alias` (words per turn) + 6 achievements, group `kid`. Boards seed regenerated (`supabase/boards_seed.sql`): apply it on the server for the 3 new boards. No token rewards yet (would need new economy sources on the server).
- Two-player flow not verified headless (background tabs barely run); needs a real two-window test.
