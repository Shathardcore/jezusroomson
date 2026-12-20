# Porting the classic game

Source: `Shathardcore/komnata` → `index.html` (commit `5d77335`, 1.3 MB). Line ranges below refer to that file;
read only the range you are porting (`sed -n 'A,Bp'`). Legacy code is ES5 with globals (`S` scene, `px/pz/py` player,
`world` current world, `sfx()`, `say()`), so port behaviour, not code.

Status: ✅ ported · 🟡 partly · ⬜ not yet · 🗑 dropped (junk / replaced)

| Legacy module (`<script id>`) | Lines | What it is | Status → new location |
|---|---|---|---|
| core (no id) | 5832–7001 | Room, physics, sfx, cellar/attic, table (blackjack + shells), city + traffic + mechanic, flight, nether, pool, epilogue/island, megalodon ending | ✅ room, flight, city (`worlds/city`), nether, table (shells), attic (blackjack), pool (`worlds/pool`), epilogue (`worlds/epilogue`), island + megalodon ending (`worlds/island`). Mechanic/car damage ⬜ |
| i18n | 236–5749 | RU→EN/UK DOM text replacement dictionary | 🟡 replaced by key-based `src/i18n` (only keys we use) |
| menu-drive, ui-final-js, menu-js, play-js, esc-js | 7030–7152, 12346–12408, 12808–12901, 13527–13568 | Menus, level select, challenges | 🟡 `ui/Menu.ts` (level select/challenges ⬜) |
| ach | 7172–7210 | Achievements popup | ⬜ (flags exist: `ctx.flag`) |
| fx-lib, gfx | 7211–8499 | three r128 post-processing copy, bloom, water, light rays | 🗑 replaced by `postprocessing` + `engine/Engine.ts` |
| v2 | 8226–8370 | Settings, goals, saves, cassettes, radio, photo mode, clock | 🟡 settings ✅, rest ⬜ |
| rhythm | 8500–8769 | Speaker rhythm game with songs, golden cassettes | ✅ |
| closet | 8770–8883 | Outfit menu + achievement outfits | 🟡 `game/outfits.ts`, closet cycles outfits |
| god | 8884–9030 | Nether green crystal → "keeper mode" (top-down camera) | ✅ |
| webhero | 9031–9350 | City: gothic church, mirrors + laser, web-slinger, rooftops, bone mission | ⬜ |
| vs-bonus | 9351–9620 | "Megalodon stomach" vampire-survivors bonus | ✅ `minigames/megalodon` (sim.ts rules, defs.ts tables; fusions scale with both weapons; +garland, +bubbles, +megaphone; versus = same seed + live board). Started from THE END "resist" button |
| fixes, ghastfix, relock, winfix-js | 9621–9659, 12156–12165, 14193–14202 | Bug patches for other modules | 🗑 (fix in the ported code instead) |
| parkour | 9660–9690 | Shift run, slide, running jump, landing roll | 🟡 run ✅, slide/roll ⬜ |
| flightworld | 9691–9727 | Flight terrain: mountains, forest | ✅ `worlds/flight` (ring flight on a dragon; ghast escape variant ⬜) |
| round6 | 9728–9807 | Compass, cats in car, mechanic smoke | ⬜ |
| catrun | 9808–10002 | "Cat gates" runner: cat squad, gates, upgrades, dog swarms | ❌ dropped (leftover; in the classic the pool glass already launched Kotoridor) |
| round7 | 10003–10117 | Bookshelf secret, glass pool pavilion over rift, hammer, cat-gates entrance | 🟡 bookshelf ✅, pool pavilion ✅, hammer ✅, cat-gates ⬜ |
| round8 | 10118–10383 | NG+ cycles, padded cell + true ending, jetpack, car theft, traffic variety, roads | 🟡 NG+, cell, ending done; jetpack, car theft, traffic → city block |
| round9 | 10384–10505 | Dog-people crowds (hit 100), horn, tyre marks, pool scoreboard | ⬜ |
| r10 | 10506–10883 | Cartoon character, costumes, poses, nitro, motorbike, gliding | 🟡 character + emotes ✅ (`game/Avatar.ts`) |
| r11 | 10884–11125 | Live traffic, crosshair, NG+ (cats, mini-games, mountain town) | ⬜ |
| round12 | 11126–11404 | Breakable city, dark night, dogs eat, portal, girls, sleeping dog, megalodon | ⬜ |
| round13 | 11405–11494 | Story items (lighter/key/ring), portal, NG+ room, ghast, mechanic | ⬜ |
| mine | 11495–11847 | Nether secret mine: first-person minecart shooting gallery | ✅ `minigames/mine` (pit next to the Nether spawn). Steady spline cart, crates cycle weapon types (revolver/shotgun/minigun/rail/grenades/tesla, same type = level up), 5 sections + crystal-eye boss, versus by shared seed with bat curses; record `rec.mine` |
| korr | 11848–12059 | "Kotoridor" corridor shooter roguelite | ✅ `minigames/korridor` (pool glass + hammer). 3 weapons, 15 runes + 4 evolutions, own techno track: drops make dogs sprint; shop with fewer coins; versus by shared seed; record `rec.korr` |
| r14 | 12060–12129 | Beyond-portal drawn kids world behind a barrier | ✅ `worlds/room/kidworld.ts` (shown until the portal is lit with the lighter) |
| r15, r16 | 12130–12202 | Ring-flight timer, compass home | ⬜ |
| rec, srun, r17 | 12203–12304 | Records, speedrun timer, leaderboard after activities, NG+ variants | ⬜ |
| music | 12409–12465 | Generative background music + settings | ✅ `engine/Music.ts` |
| lb, auth | 12466–12664 | Online leaderboard + Steam/Google login via Supabase | ⬜ (plan: optional login: Steam, Google, own nick+password; no classic progress import) |
| fake, hello-js, logo-js | 12665–12807 | Fake "simple room" intro in an iframe (~37 KB of embedded HTML) + hello screen | 🗑 dropped; the real room is the intro |
| snk-js | 12902–13351 | «Змеиный край» open-world snake roguelite | ✅ `minigames/snakeland` (PC snake at 20 with the lamp OFF → glitch → here). 6 snakes, 6 weapons with branches, 5 lands + night, meta upgrades (`jr3.sl.meta`); versus: shared seed, a destroyed nest sends shades to rivals; record `rec.snakeland` |
| bsn-js | 13352–13526 | «Большая змейка» on the PC monitor | ✅ `minigames/bigsnake` (PC snake at 20 with the lamp ON → gate opens on the right wall). Ring enemies with your body, octopus boss, hearts; versus by shared seed; record `rec.bsnake` |
| models-js | 13569–13688 | Dragon and car models | ✅ dragon rebuilt faceted in `game/props/dragon.ts` (flight model `dragonRide.ts`) |
| traffic-spawn-js, feel-js, hud2-js | 13689–13832 | Traffic spawn tweaks, game feel, HUD v2 | ⬜ |
| backrooms-js | 13833–14111 | Backrooms level | ✅ |
| ghs-js | 14112–14162 | Ghast related | ⬜ |
| lv2-js | 14163–14192 | Level select: new locations lock state | ⬜ |

## Story chain (classic → v3)
1. Room: find 2 cats → **stone** → break window → **flight** through 9 rings → **key**.
2. Cellar → **city**: 5 cats in 100 s → dog ambush → `city.cleared` (smith outfit) + **lighter**.
3. Door portal (lighter) → **nether** → fall into lava → **table** den: shell game, 2 wins → **ring**.
4. Ring opens the attic hatch → **attic**: blackjack vs the Dealer, 3 wins → **scrap**.
5. Nether anvil in smith outfit + scrap → **hammer**.
6. Hammer breaks the room floor crack → **pool** pavilion. Jump into the pool → the dog wakes (`story.dog`, Pup outfit).
7. **Epilogue** room in cobwebs: dance (emote) → floor collapses for everybody there → **island**.
8. Castaway gives the **orange** → throw it into the sea → megalodon swallows the island → THE END (`story.end`, Castaway outfit). "Play again" clears quest items/flags, keeps outfits.
Items live in `src/game/items.ts`; per-player progress in flags (`ctx.flag`).

## Remaster-only additions
- Attic: «Двадцать одно» (`minigames/twentyone`, replaces blackjack) and «Чаепитие» (`minigames/tea`), shared-table model (smallest player id in the world runs the rules).
- Room window: flight valley baked to a cube map once (`worlds/room/vista.ts`) + live dragon.
- First-visit easter egg: classic menu behind glass that cracks and shatters (`ui/intro.ts`, `?intro` replays it).
