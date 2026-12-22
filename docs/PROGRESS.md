# Progress log

## Status

| Milestone                                               | State                                       |
| ------------------------------------------------------- | ------------------------------------------- |
| M1 scaffold, game loop, one hole, physics, aim, camera  | ✅ done                                     |
| M2 loader, obstacles, hazards, world 1                  | ✅ done                                     |
| M3 server, lobby, synced shots                          | ✅ done                                     |
| M4 co-op modes, ghosts, emotes, reconnect               | ✅ done                                     |
| M5 collectibles, progression, shop, achievements, daily | ✅ done                                     |
| M6 remaining worlds, polish, audio, touch               | ✅ done (incl. stretch world Space Station) |
| M7 perf, bug bash, tests, README, deploy                | ✅ done                                     |

| v1.1 graphics overhaul, 6 players, direct connection, desktop/iPhone packaging | ✅ done (see below) |
| v1.2 Planet Hopper roguelike mode + Clubhouse hub | ✅ done (see below) |
| v1.3 level variety, trinket levels, Windows fullscreen, fixes | ✅ done (see below) |
| v1.4 hole personalities, forks, water, tougher bosses, Ultra graphics, memory | ✅ done (see below) |
| v1.5 flowing set pieces (corkscrews, slides, loops, tunnels, drops, leaps, spring pads), curved forks, team-size hearts | ✅ done (see below) |
| v1.6 polish and bug fixes: seamless floors, difficulty ramp, camera fade, putter styles, putter sound, performance | ✅ done (see below) |
| v1.7 shorter invite codes, ready-up / loop / Slick Greens fixes, hole intro flyover, varied terrain, host kick, version on the menu | ✅ done (see below) |
| v1.7.1 solid ledges and bumps, Slick Greens grip +20%, Quit to desktop, ping on the scorecard + Show ping, slow single-pass hole intro, no intro on rest stops, majority votes | ✅ done (see below) |
| v1.7.2 Windows 11 ready-up fix (lost first messages), host Force start, larger message limit | ✅ done (see below) |
| v1.8 graphics overhaul: stylised CC0 scenery models, painted skies, stylised water, film grain, retuned presets | ✅ done (see below) |
| v1.8.1 instant quality changes, clean leaf edges, anti-aliasing setting, grain flicker fix | ✅ done (see below) |
| v1.8.2 golden-hour lighting, volumetric light shafts, moving sun | ✅ done (see below) |
| v1.8.5 course design and water overhaul: natural ponds, island greens, lakesides, sloping greens, eased ramps, smoother resets | ✅ done (see below) |
| v1.8.7 smooth hole-intro camera | ✅ done (see below) |
| v1.8.8 direct links re-establish themselves, silent-host warning, desktop log file | ✅ done (see below) |
| v1.9.0 funnels, fair wormholes, spectator switching, Chaos in Planet Hopper, harder small-team runs, boss holes must be holed, scenery that fades and stays off the course, faster corkscrews, smooth bumps, hitch-free intro | ✅ done (see below) |
| v1.10.0 UI visual overhaul: toybox identity for every screen and the HUD, 3D ball, hat and putter on the main menu, world-map Play Solo | ✅ done (see below) |
| v1.11.0 cases: hidden Planet Hopper cases, stardust keys, opening reel, 40 case-only skins with rarities, stardust on the menu | ✅ done (see below) |
| v1.12.0 Planet Hopper prestige, rest-stop shop, curses, combos, 6 trinkets, host-only keepsake, 1/13 cases; ball stickers; stat awards; ace replays; photo mode; HUD size | ✅ released ([v1.12.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.12.0)) |
| v1.12.1 connection fixes: guest freeze on late Planet Hopper scorecard, ball jitter after stalls, frame loop survives errors, host drops dead links | ✅ released ([v1.12.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.12.1)) |
| v1.13.0 island menu, in-world HUD, lobby practice green, results podium, safe tee in Chaos mode, richer and faster graphics | ✅ released ([v1.13.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.13.0)) |
| v1.14.0 toybox UI frame for every screen, floating menu and podium islands, contact shade, cloud shadows, grass gusts | ✅ released ([v1.14.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.14.0)) |
| v1.15.0 grass on the greens with ball tracks, modelled cup, new bunkers, caramel and ice, hole-number flag, new coins and gems, dimpled ball, far tree shadows, shader warm-up, VSync setting | ✅ released ([v1.15.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.15.0)) |
| v1.15.1 fix: one-frame dark flicker whenever the far shadows were rebaked | ✅ released ([v1.15.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.15.1)) |
| v1.16.0 course update: set-piece holes, new obstacles, Sunny Meadow rebuilt, new models | ✅ released ([v1.16.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.16.0)) |
| v1.17.0 harder prestige, true aim preview, rest-stop shop stall, red sell items | ✅ released ([v1.17.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.17.0)) |
| v1.17.1 save files (export and merge between computers), Settings layout on phones | ✅ released ([v1.17.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.17.1)) |
| v1.18.0 Sakura Valley (course, Planet Hopper, case), golden hour and moonlit nights, new sky, clouds, grass, ponds, AO, depth of field, Cinematic tier | ✅ released ([v1.18.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.18.0)) |

**Next steps (not started):** real accounts/auth; persist rooms across server restarts; switch the client to the non-`compat` Rapier build (separate .wasm, ~1 MB smaller download); optional outline pass; hand-tuned pars from playtesting with humans (current pars are designer estimates, sanity-checked by the solver).

## M1 — done

- npm workspaces (`shared`, `server`, `client`), strict TS 6.0, ESLint, Prettier, Vitest config.
- Node was not installed on the dev machine; installed Node 26 via Homebrew.
- Shared `Simulation` (Rapier, fixed 60 Hz) + `Match` (rules) + course builder; client `LocalSession` interpolates.
- Client: toon renderer with sky gradient, fog, soft shadows, bloom + vignette; CourseView; BallView (rolling skin, hat, putter, trail, squash); CameraRig (orbit, pullback, overview, shake); AimView (power arrow with tick marks + reflecting preview); Controls (slingshot drag, keyboard ping-pong charge, gamepad); HUD; results with animated XP/stars.
- Verified in browser: menu → hole → putt → coin pickups → hole-in-one → results/level-up. No console errors.

## M2 — done

- Obstacle components: windmill, spinner (rotating gate), mover (blocking or carrying platform), bumper, teleporter, loop, plus zones: sand, ice, sticky, boost, conveyor, water, low gravity, one-way.
- Sunny Meadow (9 holes) designed as a tutorial curve; each hole has a tip.
- `npm run validate:courses`: greedy headless solver proves every hole is completable.
- Tests caught two bugs: platform carry flagged OOB (bounds ignored movers) and the loop's stepped rails kicking the ball. **Loop is now a scripted analytic ride** (energy-conserving, detaches if too slow at the top) — robust and deterministic.

## M3/M4 — done

- Server: `Lobby` (routing, tokens, rate limiting) + `Room` (members, host migration, reconnect window, 60 Hz Match, 20 Hz snapshots, events, server-side rewards). JSON store with atomic debounced writes.
- Protocol in `shared/src/protocol.ts`; both ends validate everything with zod. Snapshots carry a monotonic server tick (`st`) for clock sync plus the hole-local tick for the obstacle clock.
- Client `RemoteSession`: earliest-arrival clock filter, adaptive interpolation delay (110 ms + 2.5×jitter), 100 ms extrapolation cap, teleport snapping, events released at render time so sounds/particles line up with visuals.
- Dev network simulator: `?lag=150&jitter=30&loss=0.05`; `client/test/interp.test.ts` proves monotonic motion within 2 cm of truth under those conditions.
- Verified in two browser tabs: lobby, ready-up, parallel course to completion with rewards, relay turn passing, emotes, chat filter, reload-to-reconnect mid-hole.
- Bugs fixed: profile sync echo loop (no-op merges now silent); coin ledger not updated (regression test added).

## M5 — done

- Collectibles: coins respawn per run; gems/golden balls persist per profile (shown translucent once found, duplicates pay coins); crates give a deterministic unowned cosmetic. Magnetic lean, particle bursts, pitch-rising pickup chime, HUD counter tweens.
- Profile: level/XP/coins (ledger: `coinsEarned`/`coinsSpent` so merges are safe), stars, best scores, stats, 25 achievements, 53 cosmetics across 6 slots.
- Screens: Locker & Shop (try-on 3D preview, buy/equip), Collection (silhouettes for missing gems/golden balls), Profile (stats + achievements).
- Daily challenge: seeded procedural hole (`shared/src/daily.ts`), played as a private server room, best-per-player leaderboard; offline fallback plays locally.

## M6 — done

- Worlds: Candy Canyon (sticky caramel, gumdrop bumpers, boost, loop, rail-less cloud path, teleporter-only green), Frozen Lagoon (ice zones, twin bridges, ice rink, drifting floe platform), Clockwork Factory (conveyors, pistons, gear spinners, pneumatic-tube teleporters, freight elevator), Space Station (stretch; 0.55 g, ramp jumps over the void, wormhole, bigger loop, gravity well). **45 holes, all solver-verified.**
- Polish: starfield for space, bloom threshold raised (only emissive things glow; fixed washed-out Frozen), touch-aware hints, mobile layout check at 375×812.

## M7 — done

- Perf (candy-6, busiest hole): ~1.0 ms median / 4.9 ms p95 CPU per frame (update+render); 161 draw calls / 68k tris on High, 93 / 34k on Low. Decor is instanced.
- Leaks: geometry/texture counts unchanged after 18 hole switches.
- Tests: 40 (physics, rules, progression, protocol, course data + solver spot-checks, lobby/room integration, latency interpolation). `npm run validate:courses` sweeps all 45 holes.
- Bug bash fixes: Esc couldn't resume (controls disabled while paused); solo sim kept running while paused; three r187 shadow-map deprecation.
- Production: vendor chunk split (app 94 KB gz, three 150 KB, rapier 1.67 MB), inline boot splash for instant first paint, single-process server (static + ws), path-traversal guarded, standalone server bundle verified from an empty dir. Dockerfile written (Docker not installed on the dev machine, so the image build itself is untested).

## v2.0.0-beta.2 — new models, materials, balls and music

- **Models:** trees, bushes, flowers, rocks, crystals, sweets, machines, landmarks and cliffs are now made in
  Blender by `scripts/art/` (`props.py`, `plants.py`, `landmarks.py` on `kit.py`) and packed into
  `client/src/assets/props.glb` by `scripts/build-props.ts`. `rendering/props.ts` loads them; the ones built in
  code stand in where a model is missing. Leaves are cards wearing one picture sheet (`leaves.webp`).
- **Materials:** 17 surfaces baked by `scripts/art/surfaces.py` (wood, brick, ice, metal, fur, scales…).
  `dress()` in `rendering/surfaces.ts` puts one on any material: rails, blocks, machines, bosses.
- **Sakura:** four cherry trees, maples and azaleas with modelled blossom.
- **Balls:** the older skins are remade in Blender like the case balls (`scripts/art/ball_skins.py`).
- **Music:** Lagoon plays Mendelssohn's Hebrides overture and Temple Grieg's Morning Mood, both by the Musopen
  Symphony, public domain, from Wikimedia Commons.
- Frame time at 1080p High, old and new on the same holes: Meadow 10.6 and 9.2 ms, Sakura 11.6 and 10.1 ms,
  Candy 10.8 and 8.7 ms.

## v2.0.0-beta.2 — boss trophies, photos and putter sounds

- **Boss trophies:** each of the eight bosses has a hat with moving parts (`BossHats.ts`), won the first time it
  is beaten in a run, by a new achievement (`boss_<world>`; all eight: Giant Slayer). The Clubhouse has a shelf
  that counts them (`hopper.bosses` in the profile). Bosses beaten before this version aren't known.
- **Photos in the menus:** balls, putters and hats are photographed from the game's own models
  (`itemPhoto.ts`, one per frame, kept until the game closes). The case reel only uses photos that are ready.
- **Putter sounds:** every special putter adds its own sound to the strike (`Audio.putterVoice`).
- **Route doors show their hole:** the model islands (`diorama/`) are framed on the fairway, each has its own
  coast, and toy versions of the hole's machines, loops and pins stand on it (`toys.ts`). Upside Down's picture
  hangs upside down. Before, two straight holes on one planet got the same picture.
- Fixed: the Festive hat's bobble floated beside its tip. The weather dial ran off the lobby's side panel.

## v2.0.0-beta.2 — the Lagoon and Temple Cases open

- All 16 skins are made and both cases are live (`docs/CASES.md`): twelve balls baked in Blender with real
  relief that shows on their outline, two putters, two trails. The Leviathan has an eye that looks round and
  blinks, the Sky Dragon a dragon of 34,000 faces wound round it.
- `UNFINISHED_CASES` is empty. Lagoon and Temple holes in Planet Hopper hide their own cases now.
- Fixed for every glowing and mythic ball: the glow no longer ends in a straight line at the grass, and it
  shows in the Locker, the menu and on the podium too.

## v2.0.0-beta.2 — Daily Run and storm levels (V2.0 step F)

- **Storm levels** (`hopper/storm.ts`, `ui/runWeather.ts`): Breeze, Clear Skies and eight storms, picked in the
  Clubhouse or by the host in the lobby. Each keeps the rules below it and adds one: faster machines, smaller
  cups, an omen on every hole, weaker heals, hazards on every hole, an earlier pick-up, harder bosses, dearer
  bogeys. Each pays 20% more stardust than the last; winning one opens the next. `StageSpec.storm` carries the
  level, so guests build the same holes.
- **Daily Run:** one run a day, the same planets, doors, cards and weather for everyone, without upgrades or
  keepsakes, one lap long. The first try counts and is written down as it goes, so quitting doesn't give it
  back; after that it is practice. Score: holes, strokes under par, bosses, hearts left. The result copies as
  coloured squares that give nothing away. Crews play it from the lobby and have their own list.
- **World board** (`service/src/board.ts`, `shared/src/board.ts`, `ui/boardPanel.ts`): a finished Daily Run can be
  posted under a nickname typed for the board; one list a day for solo runs and one for crews. Built and
  tested on a local copy of the service, **not deployed yet**: until then the panel says it isn't open.
- **Balance** (`STORM=n npx tsx scripts/balance-hopper.ts`, an average player without upgrades): Breeze 70%,
  Clear Skies 37%, storm 2 about 25%, storm 4 about 10%, storm 6 about 6%, storm 8 none in 60 runs.

## v2.0.0-beta.2 — Wrong Golf and five more cards (V2.0 step E)

- **Wrong Golf** (`hopper/wronggolf.ts`, `rendering/wrong/`): one fork per planet has a marked last door to a
  hole that breaks golf, for double stardust. All four kinds turn up once in every lap.
  - _Bowling:_ two rolls at ten pins; every pin left standing is a stroke. Pins (`sim/pins.ts`) go down by
    rule from the ball's line and speed, so guests see the same strike. Just off the middle takes all ten.
  - _Upside Down:_ the finished picture is turned over (`rendering/flip.ts`) and gravity is halved. Labels,
    aiming and photos turn with it; with reduced motion it is a cut.
  - _Two Balls:_ one putt moves both, both have to drop. `Simulation` keeps the second as the player's mate.
  - _Bring the Cup:_ the looks of ball and cup trade places; the rules stay the same.
- **Five more Club Cards:** Ghost (through anything that moves), Skipper (skips off water and edges), Sticky
  (stays at the first wall), Heavy (machines can't stop it) and Swap (trade places with a teammate).
- Two notes at once now take turns on screen instead of covering each other.
- `npx tsx scripts/validate-wrong.ts [seeds] [bowling|solve]` measures the lanes and solves the rest.

## v2.0.0-beta.2 — boss fights (V2.0 step D)

- **Eight arenas, eight bosses** (`hopper/bosses.ts`, `rendering/bosses/`): each planet's boss hole is now a
  fight. Three locks hold the cup shut; a ball breaks one by rolling through it. Every broken lock changes
  the fight (machines speed up, turn round, or more of them join in), and the last one opens the cup.
- **New gear:** `shutter` (paper gates, tentacles, ice fists, brass gates, a dragon's tail: they warn, slam,
  and swat a ball out of the way) and `bridge` (fades in and out).
- **How it stays in step:** everything follows from the hole plus the list of broken locks and the tick each
  one broke (`sim/boss.ts`), so a change of pace never makes a machine jump and guests see the same thing.
  `ScoreState.broken` carries the list; new match events `lock` and `swat`.
- **Show:** the camera meets the boss before the flyover, a bar shows its locks, and the winning putt is
  played again. Par follows the crew's size, because the locks are shared work.
- `npx tsx scripts/validate-bosses.ts [world] [runs]` proves the arenas can be beaten. Content version 9.

## v2.0.0-beta.2 — cards and crew roles in runs (V2.0 step C)

- **Hands and sparks:** every player holds up to three Club Cards in Planet Hopper (their role's own card
  and two more) and may play one a hole, two on a boss. Forks can offer a Club Card, where everyone picks
  their own, and the rest-stop shop sells them. A second copy makes a card stronger ("Lob+").
- **Roles:** Sniper, Medic, Trickster, Scout, picked in the Clubhouse or the lobby. New cards: Called Shot,
  Second Chance, Beacon. Different from the plan: the Scout gets one more door at every fork, because
  everyone already sees the hole on the doors.
- **Balance:** bigger crews start with fewer hearts (`scripts/balance-hopper.ts`, a model, not real runs).
- **Fixed:** someone who left a run and came back with the code was still counted as gone, so votes and the
  end of a hole ignored them (in v2.0.0-beta.1). Long banners now shrink to fit the screen.
- Content version 8: everyone in a room needs the same version, so this doesn't mix with beta 1.

## v2.0.0-beta.1 — one-code rooms (pre-release)

The first test version of V2.0 (`docs/V2.md`, step B). A small Cloudflare service (`service/`, live, without
the relay yet) passes the connection offer and answer between the host and a friend who types the room
code. `HostDesk` keeps the host's code alive through dropped lines; `askToJoin` is the friend's side. A
removed player can't come back with the code, only with a new long invite. Holes and physics are as in
v1.22.0 (content version 7), so the two still play together through long invite codes.

Also in the code but in no menu: the first five Club Cards on the Card Green (step A).

To check with Raph: joining from another home, and from phone data (which may need the relay).

## v1.22.0 — hole variety, Lagoon moonlight, two case shells (released)

- **Why:** measured over 150 runs, 8.8 of a run's 16 golf holes came from six fixed set pieces, and 99% of
  runs repeated one. The other holes were all corridors of one width with square turns.
- **Drawn routes** (`hopper/routes.ts`): twelve families of holes made up along a smooth curve (serpent,
  horseshoe, hook, snail, omega, meander, lightning, rooms, ballroom, causeway, coaster, islets), with their
  own widths, hills, banks and furniture each time. A drawing that crosses itself is drawn again.
- **Eight more set pieces** (`hopper/morepieces.ts`), 14 in all; the maze is grown afresh every time.
- **The deal** (`hopper/deal.ts`): every layout is one card of 37 and a run is dealt at once. Neither of a
  fork's two usual doors repeats a layout in a run; a third door (Cartographer) may, far from the first.
- A pond can no longer reach into a funnel's basin. `CONTENT_VERSION` 7: not compatible with v1.21.0.

- **Lagoon nights:** darker and bluer, a big full moon low over the water, beams fanning out from it
  through the palms, and its road on the sea. New per-look knobs in `lighting.ts`: `beams` (how far the
  light shafts part into separate beams) and `moon` (height, size, road). Other worlds are unchanged.
- **Lagoon Case and Temple Case:** own fittings on the 3D case (`ui/caseTrim.ts`). Skins are named but not
  drawn (docs/CASES.md); `UNFINISHED_CASES` keeps both cases hidden until then.

## v1.21.0 — Lagoon Isles and Sky Temple in Planet Hopper (released)

- **Lagoon Isles:** an islet in a turquoise lagoon. Water coloured by its depth, green peaks, limestone
  stacks, a village on stilts, palms, canoes; torches, flowered arches and lantern strings on the holes;
  the kraken's arms round the boss.
- **Sky Temple:** a crag over a sea of clouds (ray-marched billows). Rock pillars, floating rocks, a
  three-roofed temple, waterfalls, bent pines; moon gates, prayer flags and fire bowls on the holes.
- Both turn up in Planet Hopper runs only. Own set-piece names, skies for day, dusk and night.
- Round tubes in the model kit were built inside out; trunks and cords now catch the light on the
  right side (Sakura Valley's too).
- `CONTENT_VERSION` is 6: players on older versions can't join.

## v1.12.0 — prestige, shop, curses and combos, stickers, awards, replays, photo mode (released)

Asked for by Lucas and Raph. Everything Planet Hopper that changes the rules is in `shared/` (the host decides; clients rebuild holes from the stage spec, so anything that changes a hole rides in the spec).

- **Host-only keepsake** (`Room.startMatch`, `HopperMatch`): only the host's keepsake joins a co-op run (`keepsakes[0]`); before, every player's did, so a team of six started with up to six trinkets. A cursed trinket is never brought along.
- **6 new trinkets** (`defs.ts`, 22 with the curses): Piggy Bank (+1/2/3 shop coins per coin), Boss Crown (rare: a cleared boss heals 1/2/3 and pays +10/20/30 stardust), Hot Streak (two holes in a row with the whole team at par or better heal 1, then +5 stardust, then heal 2), Hourglass (rest stops heal +1/2/3), Laser Sight (aim preview 45% longer per level with an extra bounce per level, `AimView.laser`), Lucky Charm (rare: case chance ×1.5/2/2.5, rides in the stage's shaping list).
- **Cursed trinkets** (`CURSES`, `isCurse`, `maxLevelOf` = 1): offered in drafts at weight 0.35, at most one per draft (and a curse doesn't count as "new" for the one-level-up-per-draft rule). Jittery Glove: power ×1.3 (in `stageHole`) and each putt turned by a seeded ±4° (`Match.aimShot` hook, seeded by run, stage, player and shot, so every machine agrees); Glass Cannon: all stardust ×2 (`addDust`), −2 max hearts; Greedy Gremlin: +2 shop coins per coin, an over-par hole costs one more heart (still at most −4); Haunted Lantern: cup ×1.4, fog (near 4.5, far 17) on every hole.
- **Combos** (`COMBOS`, `activeCombos`): Homing Putts (magnet + compass: `Hole.homing` = 1.1; the sim turns a ball rolling towards the cup within 6 m by up to 1.1 rad/s × closeness, keeping its speed, so no energy is added; test: a putt aimed 13° off from 3.5 m gets closer than without), Steady Hands (glove + laser: no wind, no jitter), Fortress (shield + iron heart: +2 max hearts on forming, −2 if it breaks, shield blocks one more), Trick Shot (bank + clover: a hole sunk after touching a wall heals 1), Jackpot (pouch + piggy: +1 stardust and +1 shop coin per coin), Bird Bath (feeder + streak: +4 stardust per under-par result). Announced when they form; chips on the run bar and results; draft cards hint "Combo: …!" when a pick would complete one.
- **Shop coins and the rest-stop shop**: `hs.coins` (spendable), `coinsEarned`, `coinsSpent`, `shopLog`, `boosts`. Every coin picked up gives 1 + Piggy + Greed 2 + Jackpot 1 + 1 per prestige loop. `HopperMatch.shop(player, 'buy' | 'sell', item)` only at rest stops (`hopperShop` message; errors come back as the usual `error`). Powerups: Heart Snack 12, Big Cup 10, Fair Weather 8, Extra Time 6, Bubble 14, Lucky Die 9. Snack and Die apply at once; the rest wait in `hs.boosts` and are moved into the next golf stage's `spec.boosts` in `goNext` (Big Cup is part of the hole; Fair Weather clears the chosen route's omen; Extra Time +3 stroke limit; Bubble zeroes a negative heart change). One of each waiting at a time. Selling: commons 6 coins per level, rares 10, curses 2; Iron Heart takes its max hearts with it, Glass Cannon gives its 2 back, a broken Fortress takes its 2. The run results show coins picked up, sold, spent and left, and a receipt of what was bought.
- **Prestige** (`PRESTIGE`, `loopOf`, `skeletonAt`): after the last boss of a lap the team gets a `prestige` choice (Prestige / Cash out; co-op votes as usual, no rerolls). Prestige: `hs.prestige++`, +2 hearts, and the run continues at stage 19 × lap with the same skeleton; each lap has its own planet order (`worldsFor`). Harder: stage depth +3 per lap (capped at the hardest generated holes), cup ×(1 − 0.05 × lap, min 0.82), omen chance +0.12 per lap. Richer: case chance ×(1 + 0.5 × lap) (capped at 0.3), rare trinkets ×(1 + lap) in drafts, +1 shop coin per coin per lap, boss stardust +10 per lap. `spec.loop` carries the lap so every client rebuilds the same holes. Cash out ends as `won`. `runLaps` = laps completed (prestige count, +1 if cashed out): each counts as a win and pays +400 XP and +50 stardust. Stage lists may now hold up to 400 stages (`MAX_STAGES`, ~20 laps).
- **Cases** on 1 in 13 golf stages (was 1 in 20), via `stageCaseChance(spec)` (base × prestige × Lucky Charm).
- **Stickers** (`cosmetics.ts` slot `sticker`, `glyph` + `finish`): 15, three per case (paper common, holo rare, gold foil epic): GG, Pond Frog, Lucky Clover; YUM!, Sprinkle Donut, Unicorn; BRR, Penguin, Snowman; FORE!, Robot, Crown; ACE, Alien, Rocket. Drawn on a canvas (`rendering/stickers.ts`: the art, a die-cut border grown from its silhouette in white / rainbow / gold, holo and foil sheens) and mapped onto a sphere patch just outside the ball, child of the rolling body; holo uses iridescence, gold is metallic. Locker tab, case reel and reveal thumbnails, and the menu ball wear it. `sticker.none` is the default; older saves get it from `DEFAULT_LOADOUT`.
- **Stat awards** (`client/src/ui/awards.ts`): `Match.stats` per entrant (shots, power, wall hits, hazards, coins, gems, aces, birdies, pars, longest putt sunk, rescues) travels in `ScoreState.stats` (optional). Eleven awards, up to six shown, ties shared, an award nobody earned (or that everyone ties for, in multiplayer) is left out; solo shows the ones you earned and never "Scenic Route" (most shots). On the course and Planet Hopper results.
- **Real aces and replays**: `entrantDone` carries `shots` (putts struck); `holeInOne` now needs one putt struck and no gimme, so a Bank Shot refund from 2 to 1 is not an ace (no ace heal either). `ShotRecorder` records your ball from the moment it leaves rest; after a true ace, 1.3 s later, `ReplayPlayer` replays it at 0.6× with your loadout and trail and a chase camera that swings to the cup, letterboxed with a REPLAY banner; any key or tap skips. A solo game holds still while a replay is coming up or playing.
- **Photo mode** (`client/src/ui/PhotoMode.ts`; key P, remappable, or the pause menu): HUD hidden, solo frozen, free orbit and zoom, seven CSS filters (live on the canvas), frame-and-caption and hide-balls toggles; Snap renders a frame and composes it on a 2D canvas the same task (filter, instant-photo border, "⛳ Putt-Putt Planet" and the hole name and date), then downloads a PNG, or shares it on touch devices that can share files. Esc or ✕ leaves.
- **HUD size** (Settings → Accessibility, 70–140%, `--hud-scale`): the individual `scale` property on each HUD block with its anchor as origin, so it composes with the blocks' own transforms and animations.
- **Fixed on the way**: the shop panel and photo bar are centred without transforms, so their pop-in animations can't knock them off-centre.
- Tests: `shared/test/v112.test.ts` (16: keepsake, catalog, each curse, combos, homing in the sim, shop coins, shop rules and boosts, selling, prestige lap and cash out, case odds, stickers, stats and real aces), `client/test/v112.test.ts` (awards, replay recording, photo file names, defaults); existing tests updated for the host-only keepsake and the larger trinket pool.
- Checked in the browser (1280×800 and 375×812): run bar with coins, prestige, curse and combo chips; draft with a curse and a combo hint; combo announcement; prestige choice; a real run to the first rest stop, buying Big Cup and selling the Jittery Glove; photo mode, a composed framed photo; a real ace on Sunny Meadow 1 and its replay; Planet Hopper and course results with awards; stickers in the Locker and on the menu ball; HUD at 140%. Console clean.
- Not verified: co-op shop and prestige votes with real players (built on the existing vote and message paths, covered by tests, not played online), a full natural prestige lap by hand (the tests play 19 stages), photo saving on iOS (share sheet), the replay on a remote (online) game, desktop/iOS builds.

## v1.11.0 — cases (done)

- **Data** (`shared/src/cases.ts`): one case per planet (`CaseId` = world id), each with a rarity that sets the key price and nudges up the odds of its best skins: Meadow Common 100 ✨, Candy Rare 175, Frozen Epic 275, Clockwork Legendary 400, Space Mythic 600 (first set at 40–240, raised 2.5× so a key is a real saving-up goal). Skin rarities and base weights: Common 72, Rare 20, Epic 6, Legendary 1.6, Mythic 0.4, with epic and up multiplied by 1.0/1.15/1.3/1.5/1.8 for the five cases (`caseOdds`). 40 skins (`unlock: { type: 'case' }`, `rarity`, optional `fx`), 8 per case: 3 common, 2 rare, 1 epic, 1 legendary, 1 mythic, balls, trails and putters only (hats are hand-built models). Pure helpers: `pickCaseSkin`, `buyCaseKey`, `openCase` (a duplicate refunds 15%/30%/60%/120%/300% of the key price by rarity), `caseStock`.
- **Profile**: `cases: { found, opened, keys }`, running totals per planet so copies merge by max (`mergeProfiles`); in hand = found - opened, keys = keys - opened. Optional with a default, so older hosts and saves parse. Keys spend stardust through the existing ledger (`hopper.dustSpent`), refunds add to `dustEarned`.
- **Planet Hopper only**: `hideCase` (in `stageHole`) rolls `CASE_SPAWN_CHANCE = 1/20` per golf stage from the run seed (never rest stops), so every player generates the same case in the same place; about 0.8 per 16-hole run. Where: a gem's spot when the hole has one (the generator already puts gems on islands, far fork lanes, ledges), else `offLineSpot`: a flat point on floor the route runs over, clear of rails, blocks, zones and moving parts, that a straight roll from the route reaches, 1.5–3.4 m off the line (then 0.9–2.6 m), preferring the most boxed-in spot (of 8 directions, how many meet a rail or the edge of the green within 0.75 m: corners and pockets you have to bank or creep into; `TUCKED_SPOTS`). Pickup kind `case` with id `<hole>:case:<planet>@x,z`; the regular courses have none. A case found by anyone is in the run's shared pickups, so `applyHopperRun` banks one for every player (`grant.cases`, results screen button to Cases). In-run note: "<Case> found! Everyone gets one".
- **Reachability** (`scripts/validate-case-spots.ts`): forces a case onto every golf stage of N runs and searches one shot from the tee or any point on the solver's line. Gem spots reached 18/19; the first off-line heuristic (furthest from the line anywhere) only 7/20, so it was limited to floor the route runs over, a 0.9–2.6 m band, and a straight roll from the route that stays on green without meeting a rail (it had put one outside a wall, the fairway slab runs under the rails). After: 46/47 reachable over 3 runs (gem spots 18/19, off-line 28/28), 1 of 48 stages without a spot. To make cases harder to get, off-line spots were then pushed further out and into corners (`TUCKED_SPOTS`) and cases got a tighter pickup radius than other items (`CASE_PICKUP_RADIUS = 0.32` m vs 0.5: the ball has to roll almost over one). `--compare` on 46 holes: the share of shots from the line that reach the case fell from 4.92% to 3.32% (harder on 42), every spot still reachable.
- **UI** (`client/src/ui/cases.ts`, `cases.css`): stardust in the profile chip (menu and headers); a Cases button under Planet Hopper (amber, "N cases to open!"); Cases screen with the five briefcases (planet colours, rarity tag, cases and keys in hand), key purchase, drop odds, contents with owned ticks. Opening: a CS-style reel of ~58 skins drawn at the case's odds (with a near-miss rarer skin next to the drop half the time) easing out over 6.2 s under a gold marker, a tick per skin passing; then a reveal with a live 3D preview, NEW or the stardust refund, Equip / Open another / Done; mythic gets spinning rays, a rainbow name and a shake. Skin thumbnails are drawn from the same canvas textures as the ball. Locker shows case skins with their case and rarity.
- **Rendering**: ten new ball patterns (gradient, rings, sprinkles, hex, crystal, gear, circuit, nebula, marble, petals); `fx: metal` (polished), `glow` (pattern-lit emissive + soft aura sprite), `mythic` (`MythicFx`: iridescent shell glowing along its own pattern, drifting texture, breathing aura, 14 sparks on two counter-rotating tilted rings, a ground shockwave every 2.2 s, and a world-space stardust wake while rolling). Legendary trails are wider, additive and shimmer between their colours; rarer case putters glow. In-world case: a little briefcase in its planet's colours with gold trim, a glowing ring and a faint light beam.
- Tests (`shared/test/v111.test.ts`): catalog shape and uniqueness, prices and odds monotonic, 200k draws match the odds, keys and opening rules, duplicate refunds, profile merge (incl. a pre-1.11 copy), Hopper-only placement at about 1 in 20 (40 runs), same case for every player, none on the regular courses, a case found by one player banked for both, `cases` in the rewards message.
- **Controls**: a right click while lining up a shot cancels it (with the "back" sound), like Esc: during a left-drag aim the right button arrives as a chorded `pointermove` (`buttons & 2`), and while charging with Space a right `pointerdown` cancels instead of starting an orbit. Right-drag still orbits when you're not aiming. The menu's controls hint says so. Tests (`client/test/v111.test.ts`) drive the real `Controls` with pointer events.
- **Main menu**: the title moved from the top-left corner into the button column, right above Play Solo (sized for the column; on phones it sits just above the buttons, under the character). The top bar keeps the profile chip, right-aligned.
- **Protocol**: `case` is a new collectible kind, so a 1.10 client can't read a 1.11 host's pickups once a case is found: everyone in a game should be on 1.11.
- **Release**: 1.11.0 in `package.json`, `desktop/package.json`, the lockfile and the iOS `MARKETING_VERSION`. Released for Windows (built on Windows); Raph adds the Mac build.

## v1.10.0 — UI visual overhaul (done)

Goal (Lucas and Raph): the old menus looked generic; make the UI fit the game's cosy, saturated, low-poly look, closer to a chunky party game, with your own ball on the main menu and a map for Play Solo. Presentation only: nothing in `shared/` changed.

- **Identity** (`client/src/styles.css`, rewritten; every existing class kept): Lilita One (new, OFL, `@fontsource/lilita-one`) for titles, buttons and numbers, Baloo 2 for body text; colour tokens on `:root` (grape ink `#2a1f5c`, cream paper, sun / pink / sky / grass / grape); 3 px ink outlines and a solid ink lip under buttons, panels, cards and modals; buttons tilt and lift on hover and press down on click; screens and cards pop in with an overshooting spring, menu buttons staggered. Sub-screens sit on a slowly drifting stripe pattern tinted over the 3D backdrop; results get a sunburst. Screen titles are tilted pink sticker ribbons; the Back button is an arrow chip (icon only on phones). HUD: the same outlined panels, display-font hole titles and stroke count, outlined power meter, big messages and hole-intro titles with an ink stroke and extruded shadow. Reduced motion (OS setting) stops all of it.
- **Main menu** (`screens.ts` `mainMenu`): logo top left, profile chip top right, four big coloured buttons (Play Solo, Planet Hopper, Play with Friends, Daily Challenge) plus tiles for Locker, Collection, Profile and Settings, and the character on the right. Phones stack logo, character and buttons in one scrolling column. The v1.7 version tag (bottom left) and v1.7.1 **⏻ Quit to desktop** (bottom right, desktop app only) moved into a footer row with the controls hint.
- **Character** (`client/src/ui/MenuHero.ts`, new): its own transparent WebGL canvas (like the Locker preview) over the course backdrop: a faceted turf-and-dirt pedestal with a cup and a waving flag, the equipped ball (`BallView`: skin, hat) and the equipped putter (`buildPutter`, half size) leaning beside it, warm key light plus a pink rim light, and a turning sunburst behind (CSS). It hops every few seconds (squash on landing), turns to look at the pointer, spins with momentum when dragged, and a tap plays the equipped victory animation with confetti. Disposed when the menu closes.
- **Play Solo map** (`client/src/ui/WorldMap.ts`, new): an SVG overworld. Pure layout (`mapLayout`, `islandOutline`, `smoothPath`) with two arrangements: _wide_ (islands left to right on a zigzag, 1660×600) and _tall_ (top to bottom, 420 wide, for widths under 760 px), switched by a ResizeObserver. Each island is a faceted polygon in the world's floor / wall colours with a cliff side and shadow, procedural props per world (trees, lollipops, snowy pines, gears, planets and craters), a badge with the world emoji, a name sign and three stars (or the unlock requirement). Holes are numbered stones spaced evenly along an S-shaped path; the last one has a flag; hovering or tapping one shows its name and par. Dotted stepping-stone bridges join the islands; the sea fades from daylight turquoise to a starry night towards Space Station. A ball in your skin colour hops between worlds. The card below shows the world, its holes, par, best score and stars, with ◀ ▶ and **▶ Play**; arrow keys move between worlds; clicking the selected island (or Enter) plays it. Locked worlds are grey with a padlock; playing one explains what unlocks it. It still starts the whole course from hole 1, as before.
- Version 1.10.0 (root and desktop `package.json`, iOS `MARKETING_VERSION`).
- Tests: `client/test/v110.test.ts` (map layout in both arrangements: one stone per hole, stones on their island and inside the map, evenly spaced with room to tap, badge, sign and stars clear of the path, islands in play order with each path leaving towards the next island).
- Checked in the browser at 1280×800 and 375×812: main menu (poke, drag), map (selection, hover tips, locked and finished worlds, Play), Locker, Settings (screen and pause overlay), Collection, Profile, Play with Friends, direct-game lobby, Daily (with the server), Clubhouse, in-game HUD, hole intro, pause, scorecard, results with rewards, Planet Hopper HUD and trinket pick. Console clean.
- Released as v1.10.0 with Mac and Windows installers (unsigned, as before); the universal Mac app was launched and boots cleanly (log checked).
- Not verified: the Windows build on Windows, the iOS build, real touch hardware (only the browser's phone emulation), the 3D character on a low-end GPU (it is a second, small WebGL context while the menu is open, like the Locker).

## v1.9.0 — funnels, fairer runs, scenery fixes (done)

- **Wormholes** (`generate.ts` §5): an easy pad (radius 0.36, beside the rail) now only skips ahead to a flat leg about halfway along the course (by distance, never in the last third). The pad that warps to the last leg is the **jackpot**: gold, radius 0.2, hugging the rail, and it only takes a ball rolling slower than 1.6 m/s (`teleporter.maxSpeed`, optional in the schema); faster balls roll over it. 40% of wormholes are jackpots.
- **Funnel** (new special, depth ≥ 2; funhouse, skyway and thrill holes lean on it): a round basin (`shape: 'funnel'`, radius W/2 + 0.95, 0.6 m deep, 0.3 m hole) with a ring of rail. Its surface (`funnelHeightAt`) is a collar tipping gently in, then half cone, half gravity well, so nowhere is flat enough to stop on; a trimesh collider with smoothed internal edges; metal grip so a ball keeps spinning. Flaps (`oneWay`) across the mouth keep a ball that crosses the hole too fast from rolling back out. The ball drops onto a green under the basin that slopes gently forward, so it rolls out into the open. A ball circling the basin is exempt from the stuck check. Test: 6 funnel holes × 6 putts (three lines, two strengths): 36/36 drop through and roll out, 1.46 laps of the basin on average. The solver holes funnel holes at or under par.
- **Spectating**: once your ball is in, a _Watching …_ bar shows who you follow; **F** (rebindable) or its arrows switch between the players still playing.
- **Chaos mode in Planet Hopper**: the lobby tick box now works for Planet Hopper too (balls collide); `HopperSetup.chaos`.
- **Trinket drafts**: level-up weights 0.4 / 0.12 → 0.08 / 0.03, and a draft offers at most one level-up while new trinkets are left (with five trinkets owned and a four-card draft, ~40% of drafts show one, at most one).
- **Difficulty** (Raph won 9 of 9 solo runs with every Clubhouse upgrade and a starting trinket): teams of 1–2 now heal at most 1 heart for an under-par hole (a hole-in-one still 2), lose one more heart for an over-par hole from the second planet on (still at most 3), and get no heart for clearing a boss. With at least half of all Clubhouse ranks, a small team's boss counts a par as a bogey. Boss stroke limit is par + 3 (was + 4). **A boss nobody holes ends the run** whatever hearts are left; in co-op one player holing it is enough. A rough run model (not playtesting) of a fully upgraded solo player: expert ~93% won (was ~100%), strong ~73%, average ~38%.
- **Scenery**: trees, bushes, rocks and props dissolve (screen-door dither in the vertex/fragment shader, per instance, from where the prop stands: `fade.ts`) when they are within ~2.4 m of the camera or between the camera and the ball. Scattered props keep their distance from each other (`FOOT_R` per kind), props the generator places are slid off any rail or green they would poke into (or dropped), a rock on a corkscrew's tower now sits on top of it, and shoreline boulders keep their whole width clear of the course.
- **Corkscrews** have a metal-grip track (same look): about 2.3× the speed on the same slope.
- **Bumps** are a cosine bell (`domeHeightAt`): tangent to the green at the rim and rounded on top, drawn with analytic normals and no self-shadow, and the collider is the same surface as a trimesh (was a spherical cap with a crease at its rim).
- **Intro hitch**: every shader and texture is compiled and uploaded when a hole loads (`Renderer.warmUp`), not the first time each piece comes into view mid-flyover, and the flyover's clock is clamped and smoothed so one slow frame holds the camera instead of jumping it.
- **Water over lower greens**: a hazard's water volume (a jump's gap, a stream) now stops 0.45 m above any green beneath it (new layouts exposed one that would have swallowed a ball resting on a lower green).
- Tests: `shared/test/v190.test.ts` (funnels drop and roll out; wormhole kinds; fast vs slow jackpot; bell bumps; one level-up per draft; boss rule; small-team hearts; Chaos). `validate-hopper 3`: 57 stages over three runs, every one solved, none more than par + 2.
- Not verified: spectator switching with real players (built and type-checked, not played with two clients), a human playtest of full runs at the new difficulty, the Windows build.

## v1.8.8 — direct links that drop (done)

- **Report** (Windows 11 guest, Mac host, over the internet): after joining a direct game, Ready did nothing, a friend who joined later never appeared and the guest didn't load when the host force-started. Everything the host sent stopped arriving while the link still looked open. Not reproducible on one machine: with the host in a browser on the same PC, the installed 1.8.7 app with the player's real profile and settings (Electron, fullscreen, Ultra) readied, saw new players and loaded the match. Firewall rules allow the game; the profile is 2.4 KB; both sides offer host + server-reflexive candidates. What differs is the route over the internet (the player's PC has NordVPN installed).
- **Cause it matches**: a WebRTC link whose route dies after connecting (router or VPN dropping the port mapping, a VPN reconnecting, a network switch) goes `disconnected`/`failed` but its data channel stays `open`: nothing arrives in either direction, no `close` event fires, and the client waited forever. `keepKnocking` stopped at the first `connected`, so nothing tried to bring it back.
- **Relink** (`relinkOnDrop`, `p2p.ts`): both sides now watch the connection after it is up; on `disconnected`/`failed` they re-offer the other side's candidates as fresh variants (rounds from 1000 up, never repeating one the browser has, so checks restart) for up to `RELINK_MS = 60 s`, and again on any later drop. Guest: from `answerInvite` once the channel opens (stopped by `cancel`). Host: from `acceptReply` once connected. The route in use is logged on every (re)connect, without addresses: `route srflx/ethernet -> prflx (udp, rtt 38 ms)`.
- **Silent host** (`NetClient.silentMs`, `Game.watchLink`): the host answers every 2 s ping and re-sends the room every 3 s, so 8 s with nothing (`LINK_QUIET_MS`) shows _The host isn't getting through, trying to reconnect_; when traffic resumes, _Back in touch with the host_. A direct link silent for 75 s (`LINK_DEAD_MS`, past the relink window) goes back to the menu with a notice: ask for a new invite, and turn a VPN off first. The Ready button no longer blames the Ready when the whole link is quiet.
- **Handlers can't fail silently**: a throwing message handler is caught and logged as `[net] handling 'room' failed: …`, and later messages are still handled.
- **Desktop log** (`desktop/src/main.ts`): the game's console (info and up), renderer crashes and hangs go to `%APPDATA%\Putt-Putt Planet\logs\game.log` (macOS: `~/Library/Application Support/Putt-Putt Planet/logs/game.log`), 1 MB then rotated to `game.old.log`, with the version and OS at each start. Ask for it when a connection misbehaves.
- Verified: host in a browser, guest muted on the host side (every send dropped): the guest warns at 8 s, recovers and shows its Ready once traffic resumes, and leaves with the notice after 75 s. Tests (`client/test/v188.test.ts`): relink knocks only after a drop, with variants the browser has not seen, stops when back, tries again on a second drop, gives up after `RELINK_MS`, ignores a closed link; `silentMs` follows any arriving data; a throwing handler is logged and the next message still handled.
- Not verified: the relink on a real route that died (it can't be made to die on one machine); the logs from the next game will say whether it recovered.
- **Release**: 1.8.8 in `package.json`, `desktop/package.json`, the lockfile and the iOS `MARKETING_VERSION`. Windows build made on Windows. The Mac build (`.dmg` + universal `.zip`) comes from the new **Mac build** GitHub Actions workflow (`.github/workflows/mac-build.yml`): run it by hand for a release tag and it builds on a GitHub Mac and attaches both files to that release, since a Mac build can only be made on a Mac.

## v1.8.7 — smooth hole-intro camera (done)

- The flyover (`HoleIntro.ts`) used to ride the course centreline itself, so it swung at every corner and corkscrew. It now rides a smoothed copy of the line (three moving-average passes 2.6 m wide, ends pinned), read with a cubic, with a finer arc-length table, and looks at a point on the same smoothed line. Same pace and length as v1.7.1 (hold 2 s, eased pass, settle). On generated Planet Hopper holes the camera's peak acceleration fell from ~3,400 to under 100 m/s². Test: the smoothness check in `client/test/v171.test.ts`.
- (v1.8.6 was a larger course-design overhaul that was not released.)

## v1.8.5 — course design and water overhaul (done)

- **Water bug (reported with a screenshot)**: each water zone was drawn on its own as a flat rectangle 0.12 m under its zone top, i.e. only ~6 cm above the flat terrain beside the course, with a loose dark "bed" box 0.6 m below it and nothing joining the two. Brook and jump water also reaches 1.5 m past each side of the fairway, so a floating slab stuck out over the grass and the terrain poked through its edge in a jagged line. **Fix** (`rendering/water.ts`, `CourseView.addWater`): zones are grouped by surface level and then into clusters of touching zones; each cluster is one body of water whose shape is the smooth union (smooth-min, blend 0.35 m) of the zones' rounded rectangles, plus a slow outward-only wobble (≤0.5 m) so shores wander. The shape is one signed-distance function shared by JS and GLSL: the surface and the rim are single quads that discard outside the shape, and the banks are walls traced along its outline with marching squares (rim inner face down into the water; bank from the rim to 0.6 m under the terrain, like the greens' skirts; in space a short tank side and a floor). The surface is opaque (no blending or sorting where zones overlap), deep in the middle, lighter in the shallows, with lapping shore foam, three's fog, and the old fresnel sky, sun glint and sparkles. Rim: pebble cell pattern, darker where wet. Shore life (instanced): boulders on the rim; meadow reeds and lily pads; frozen floes; candy sugar rings; nothing where the course covers the water. The wobble only ever pushes the shore past the hazard box, so the drawn water never stops short of where a ball splashes. Cost: ≤1 ms on High with a whole hole's 12 bodies in view (noise level).
- **Hazard order**: `checkHazards` tests water before out of bounds, so a ball that flies off the course into a scenic pond splashes (it used to read as out of bounds).
- **Course design** (`generate.ts`), after looking at what makes classic party mini golf (Golf With Your Friends 1 and 2) play well: a readable hero feature per hole, water as the main hazard, wide greens, a safe line and a risky one, and an obvious green round the cup. We copy none of their holes.
  - **Island greens** (`island` special, forced on the last leg: 80% on Waterworks holes, 35% bosses, 30–45% otherwise): the cup on an island `W·1.45 + 0.7` wide in a pond (channel, side moats, far end and random lobes), reached over one wide plank, two edge planks or one offset plank. The near edge of the island is open: roll back off it and you splash.
  - **Lakesides** (the old `pools`, from depth 1 instead of 4, and doubled from depth 4): one edge opens onto a 2.4–3.6 m lake with one or two rotated lobes.
  - **Brooks and jump gaps** carry on 2–3 m into the landscape either side, bent a little.
  - **Scenic ponds**: one or two (two or three on Waterworks) blobs of 2–3 rotated rectangles beside the course at the lowest green's level, kept 0.6 m clear of every floor, the tee camera spot and side scenery (side props that land in water are dropped).
  - **Safety check**: every "extra shoreline" zone (lobes, brook arms) is dropped if any of it would sit over a green lower than the water, since a water zone is a 2 m deep box that would swallow a ball resting there. Test: no ball resting on any floor of 4 runs is inside any water zone.
  - **Wider greens**: `W = max(1.75, 2.9 − 0.8t)` (bosses 2.5; was 2.6 / 2.3, min 1.6). Holes a little shorter (`2 + round(3.0t)` legs, max 7; was 3.4t, max 8). More corners round into curves (82% → 88%).
  - **Raised tees** (20% on the first planet's first hole, 35% after): the first leg is a downhill ramp off a tee box.
  - **Arrival greens**: a plain last leg ≥ 6.5 m opens out to `W + 1.4` for its last 3.6 m (75%), with shoulder rails.
  - **Sloping greens** (`camber` special, from depth 1): a straight run tilted 3.2–5.4° to one side, eased in and out over the first and last 22% so it meets the flat green without a step; one tilted ribbon strip (edges at their own heights), rails raised by the tilt. A putt along it drifts towards the low side (test); a slow ball can still stop on it (grass grip 1.15 m/s² > g·sin 4.4°).
  - **Eased ramps**: ramps, climbs, humps and dips were tilted boxes with hard kinks at both ends; they are now smooth ribbons with a smoothstep height profile (flat at both ends), flat ends at least `W/2 + 0.2` long (so a sharp corner's floor overhang never runs under them), and ramps need 8 m legs (was 6.5). Kicker ramps keep their lip. Measured over 6 runs, rolling a ball up (power 0.5/0.58) and down (0.3/0.38) every straight ramp ≥ 2.5 m: rolls with a hop (more than 3 ticks airborne) 36% → 10%, longest hop 27 → 13 ticks. The rest are hard putts over hump tops (real ballistics).
- **Smoother resets** (`PlayScene`, `BallView.respawn`): after a splash or out of bounds the camera holds on the splash for 0.65 s, then glides back (it used to whip across the course at once), while the ball pops back in with a small overshoot (instant under reduced motion).
- Unchanged on purpose: the slow single-pass hole intro (asked for in v1.7.1) and Planet Hopper's 3.5 s hole-end pause.
- **Difficulty**: `validate-hopper 3` (57 stages, 3 runs) solves every hole, none more than par + 2, before and after. Par margin over the greedy solver by quarter of the run was 0.83 / 1.33 / 1.25 / 1.83 (v1.8.2) and rose to 0.92 / 1.33 / 1.50 / 2.83 with the new layouts (wider greens and smooth ramps make the same features easier), so par now tightens by a further `0.6·t` after the solver-relative clamp: 0.83 / 1.08 / 1.25 / 2.33 (average par 4.42 → 4.04). The last quarter is 12 holes, three of them long downhill holes the solver aced, so it is noisy; one boss sits a stroke under the solver, as two did in v1.8.2.
- Not verified: the packaged apps, Windows GPUs, phones, and a human playtest of whole runs.

## v1.8.2 — golden-hour lighting (done)

- **`rendering/lighting.ts`**: per-world golden-hour looks (`GOLDEN`: sky stops, warm fog, sun colour/strength, cool fill, warm bounce, IBL strength, sun elevation 14–20° and azimuth, shaft strength). `goldenTheme(theme)` restyles a course theme for rendering only (`PlayScene.loadHole`, `MenuBackdrop.show`); course data keeps its daytime colours, so other clients and the course cards are unaffected. Thick fog (the Fog Bank omen) keeps its grey. Space keeps its starlight, with a slightly lower star.
- **Moving sun**: `sunAt(kit, t)` swings the sun ±16° in compass and ±4° in height over a 5-minute cycle (about 0.25°/s). `Renderer.aimSun()` re-aims the light, shadow camera, sky disc and the shared `liveSun` vector (the water's highlight uniform holds that same vector) every frame. Shadows were already redrawn every frame, so it costs nothing. Setting `movingSun` (default on; off under reduced motion), which puts the sun back in its resting place.
- **Light shafts** (`rendering/GodRays.ts`): a ray march through a thin ground-hugging haze (height falloff 5 m, up to 48 m), sampling the sun's shadow map (`sampler2DShadow`) at each step, at half resolution (Medium 0.35) with interleaved-gradient jitter and a two-pass blur. Henyey–Greenstein forward scattering (g 0.62) makes it strongest looking into the sun; air in shadow dims the image slightly, which deepens the beams. Needs the scene depth: the multisampled scene target now carries a `DepthTexture`. Compositing happens inside the grade pass (no extra full-screen pass; doing it separately cost ~1 ms on High). Steps: Medium 12, High 20, Ultra 24; off on Low (no shadows).
- **Backlit foliage**: `addTranslucency()` patches three's light loop so grass blades, canopies and plants glow with the sun's light when it is behind them (respects shadows).
- **Sky**: soft-edged sun disc, tight corona and wide glow; warm horizon on the sun's side, dimmer sky opposite; a Belt of Venus pink band; clouds lit gold on the sun's side, rosy opposite, lavender undersides; per-world sunset cloud colours.
- **Grade**: saturation 1.08, contrast 1.12, split tone (shade towards teal-blue, light towards amber), stronger vignette.
- **Cost**, Apple M2, 1440×810 at 2x, meadow hole 6, in-play camera, GPU-synced: Low 2.1 ms, Medium 9.4, High ~19, Ultra ~40 (a different camera from the v1.8 numbers, so not directly comparable). The shaft pass alone: Medium ~1.0 ms, High ~1.8 ms, Ultra ~4–5 ms.
- Checked by eye: meadow, candy, frozen, clockwork, space, the Fog Bank omen, Low. Not verified: Windows GPUs and phones.

## v1.8.1 — graphics fixes (done)

- **Quality applies at once**: `CourseView.rebuildScenery(density, grass)` swaps the landscape and decor in place (the course, balls and items are untouched); `PlayScene.refreshGraphics()` and `MenuBackdrop.refreshGraphics()` call it from `Game.applySettings` when the tier changes. Scenery density and grass now live in `TIERS` (one table for play and the menu). No leaks: 82 geometries / 33 textures before and after seven switches.
- **Leaf edges**: the bright speckled rim round every branch (reported with a screenshot) came from alpha-to-coverage under the HDR post chain; with it off the rim was gone. Leaves now use a sharpened 0.5 alpha test, and canopies take only the texture's alpha (their colour is the palette), so nothing under the cut-out bleeds in. `build-nature.ts` also pads every texture's colour out under its transparent area (WebP `exact`), so ferns and flowers lose their dark fringes. Edges are smoothed by the new edge filters.
- **Anti-aliasing setting** (`settings.aa`): Auto (Low 2x MSAA; Medium 2x + FXAA; High and Ultra 4x + SMAA), Off, FXAA, MSAA 2x/4x/8x (capped at the GPU's `MAX_SAMPLES`), SMAA + MSAA 4x. FXAA/SMAA run after tone mapping, before the grain.
- **Grain flicker, root cause**: the composer ping-pongs two buffers and only `renderTarget2` is multisampled. With an odd number of swapping passes the scene was drawn into the plain buffer every other frame, so edges flickered between smooth and jagged. Turning grain on made the count odd on Medium and up; Low (one OutputPass) had flickered like this all along. `Renderer.render` now swaps back to the multisampled buffer before each frame (checked: 4 samples on every frame with an odd pass count). The grain also takes a fresh pattern every frame (it held each one for 2–3 frames, which strobed), and its top strength is about a third of v1.8.0 (0.055 vs 0.17).

## v1.8 — graphics overhaul (done)

- **Art direction**: classic cartoon battle-royale (bright saturated colours, chunky layered pines, puffy lime canopies, warm painted cliffs, hazy blue distance, big soft clouds, glassy blue water).
- **Scenery models**: Quaternius' Stylized Nature MegaKit (CC0, free Standard pack). `scripts/build-nature.ts` merges the 26 models the game uses into `client/src/assets/nature.glb` (1.7 MB) plus `rocks-cliff.webp`. Canopy leaves get baked soft "puffy" normals (out of the canopy: a sphere for round trees and bushes, a cone for pines) and a vertex colour holding the height gradient (R) and depth in the canopy (G). Leaf textures become white alpha masks, so each world's palette sets the colour. Normal maps are dropped, textures shrunk to 256–512 px WebP, meshes quantised and meshopt-compressed (decoded by three's `MeshoptDecoder`).
- **`rendering/nature.ts`**: loads the models at boot, in parallel with physics (~50 ms). Foliage is Lambert (no specular: puffy normals made canopy edges glow white under the standard material). The canopy shader turns the baked data into the world palette (meadow lime, candy pink/white, frozen snow tips, clockwork autumn, space glowing teal), adds wind sway and per-tree tint variation, and lights both sides of each leaf card from outside the canopy. Leaf alpha is boosted with the mip level and sharpened (distant trees stay solid with crisp edges, using alpha-to-coverage under MSAA). Rocks use the warm cliff paint (meadow, clockwork) or are recoloured from their brightness (pastel pink, icy blue, space purple). Geometry stays quantised; each part's matrix carries the decode transform. (Baking it into the 16-bit positions clamped every model into a ±1 m box, the first bug.)
- **Decor** (`decor.ts`): on the model tiers, scenery kinds map to models (tree, pine, snow pine, dead tree, bush, fern, flower, mushroom, rock, pebble), with per-world scatter lists. Candy keeps lollipops and gumdrops, Clockwork keeps gears and pipes, Frozen keeps snowmen and crystals. Tall trees are kept 3.2 m back from the rails so they never wall in the camera. Scenery beyond 7 m doesn't render into the shadow map (it covers only the course).
- **Landscape**: smooth-shaded terrain on the model tiers, model cliff buttes and spires instead of the faceted grey icosahedra, extra blue haze on the far mountain layers, warmer meadow rock.
- **Skies** (`rendering/sky.ts`): three-stop gradient, sun disc and wide halo, warm horizon glow on the sun side, domain-warped cumulus lit by sampling density towards the sun (lavender undersides, bright tops, silver lining), cirrus. Extras per world: a pastel rainbow (candy), aurora curtains (frozen), long layered golden-hour clouds and a lower sun (clockwork), nebulae, a galaxy band and twinkling shader stars (space; the old points starfield is gone). The sun direction is per world and drives the shadows. `uDetail` trims noise octaves per tier (3–6).
- **Water**: two drifting ripple layers, Schlick fresnel reflection of the world's own sky and sun, a deep-to-shallow body, painted crest bands and small round sun sparkles.
- **Film grain**: a final pass after tone mapping (display space, about one screen pixel, new noise 24 times a second, strongest in the midtones). Setting `grain` 0–100, default 0 (the pass is disabled at 0). Measured mean neighbouring-pixel difference: 2.2 off, 10.3 at 60, 18.7 at 100. `applySettings` now rebuilds the post stack only when the quality tier changes, not on every slider tick.
- **Presets**, measured GPU-synced on an Apple M2, 1440×810 at 2x, meadow hole 6. v1.7.2 → v1.8: Medium 11.1 → 12.6 ms, High 26.8 → 21.3 ms, Ultra 79.8 → 53.3 ms. GTAO cost ~12 ms on High and was nearly invisible under the stylised shading, so High drops it; Ultra keeps it at half resolution. Low keeps the classic procedural props (2 ms).
- Dev: `?backdrop=meadow:3&orbit=1.2` pins the menu backdrop to a hole and camera angle.
- Not verified: Windows GPUs, phones (Low/Medium on iOS), and the look of every Planet Hopper stage.

## v1.7.2 — ready-up fix, force start (done)

- **Ready-up on Windows 11, actually fixed**: reproduced in two Chromium tabs on Windows 11. A direct-game host attached its data-channel `onmessage` inside `onopen`, but Chromium can deliver the guest's first messages (its `hello` and `joinRoom`, sent the moment the guest's side opens) before the host's `open` event runs. They were dropped, so the host never identified the guest and answered every later message (Ready included) with `no_hello` "Say hello first". `LocalHost.createInvite` now creates the connection and handler up front and queues replies until the channel reports `open`. Belt and braces on the guest: a `no_hello` error makes the client say hello again and repeat its last `joinRoom` (`Game.sayHelloAgain`, throttled to once per 1.5 s; rejoining an existing seat resumes it).
- **Ready button**: flips at once and resends every 1.5 s until the host's room update confirms it; after four tries it says the host isn't getting it (ask them to force start, or rejoin). A second click while one is pending undoes it.
- **Force start** (host): next to the greyed-out Start button while someone isn't ready; asks first, then sends `start` with `force: true` (optional field, so older servers just answer `not_ready`). Players who didn't ready up still play; a system chat line says the host started without them.
- **Message limit** `NET.maxMessageBytes` 4 KB to 256 KB: `hello` and `profile` carry the whole profile, which the schema allows far past 4 KB (2000 collectibles, 500 cosmetics), and an oversized message closes the link.
- Tests: force start (host only, only when asked, the unready player plays), a lost hello recovered by saying it again, a profile over 4 KB.
- **Release**: 1.7.2 in `package.json`, `desktop/package.json`, the lockfile and the iOS `MARKETING_VERSION`. Windows build only for this release (built on Windows); the Mac build was not made.

## v1.7.1 — solid ledges, ping, intro rework, majority votes (done)

- **Wall the ball went through** (root cause): at a Planet Hopper **drop** the upper green is a 0.4 m floor slab, but the ledge is 0.7–1.1 m high. Below the slab the face is drawn only by the slab's side and its earth skirt (`CourseView.addSkirt`, visual only; nothing at all in Space), so there was a 0.3–0.7 m open slot between the slab and the lower green. A ball putted back towards the ledge rolled into the grey face, under the upper green, and fell out of bounds (26 of 32 drops over 10 seeds at 40% power). **Leap** ledges (spring pad and kicker) had the same slot above their water gap. Fix: `riser()` (builder) adds a solid floor-coloured block under every drop and leap ledge, from the slab down to the lower level, face 3 mm proud of the skirt so they don't z-fight (`generate.ts`). Affected: every generated hole with a drop or a leap, in every world. Hand-made courses have no such ledges, and `validate:courses` is unchanged. Tests: putting back at every drop over 12 seeds never gets under the slab, and horizontal rays at every leap face hit it (both fail on v1.7.0).
- **Bumps** (`shape: 'dome'`) collided as the whole sphere their cap is cut from (radius up to ~1.9 m, centre up to 1.7 m under the green): hidden under a solid green, but bulging out past rails and floor edges. They are now the convex hull of the visible cap (`domeCapPoints`), matching the mesh. Test: a ball dropping past a green's end beside a bump falls straight down.
- Audited and consistent: obstacle parts and static solids (shared by physics and renderer), tunnels and decor (visual only, never in play), occlusion fading (fades rails/terraces between camera and ball but changes no physics).
- **Slick Greens**: `SLICK_GREEN_GRIP` 1.2 → 1.44 (another 20% of rolling resistance and drag on slick, frost and rime). The test putt rolls 26.5 m instead of 31.8 m (true ice: 38.2 m), so ~30% less far than ice; still slick < frost < rime < grass.
- **Quit to desktop**: _⏻ Quit to desktop_ in the main menu's bottom-right corner, desktop app only (a browser tab can't close itself and iOS apps don't quit themselves). The preload exposes `pppNative.quit()`, which invokes `app:quit` in the main process: a full `app.quit()` on every platform, macOS included; `before-quit` still stops a LAN server.
- **Ping**: the Tab scorecard has a _Ping_ column online (`42 ms`, coloured good/fair/poor, _reconnecting…_ for dropped players; relay teams list players under the table), redrawn every 0.5 s while open. Your own ping comes from your live RTT (every 2 s), others' from the room state (every ≤3 s). **Show ping** (Settings → Graphics, next to Show FPS; off by default, saved with the other settings) shows your ping beside the FPS counter, online only. No protocol change: `RoomPlayer.ping` already existed.
- **Hole intro** (`HoleIntro.ts`): 2 s on the cup with the name and par card, then one eased pass (smootherstep) back along the whole centreline to the tee, then a 1.2 s ease into the gameplay camera: 6 s for the shortest hole up to 14 s (`2 + clamp(2.2 + 0.16·length, 2.8, 10.8) + 1.2`); it waits while the game is paused. The camera rides over the course's own centreline a few metres behind the spot shown and looks ahead along it, so every leg, fork lane and set piece passes through the frame and it never swings out over the trees. Its height follows a smoothed profile that stays 1.6 m above every solid within 1.4 m (towers, overpasses, windmill roofs, loops). Shots stay locked until it ends or is skipped (any key or tap, 0.45 s glide). It is still local-only, and no turn timer can run out during it: matches have no shot clock, and the only countdown (Planet Hopper votes) runs between holes, before the next hole and its intro start. **Rest stops** have no intro, card or lock (`introPlan`, from the run's fixed skeleton so it doesn't depend on a late score online); boss and normal stages keep it.
- **Majority vote** (`HopperMatch`): with more than two connected players, a strict majority of the connected players on one option cuts the countdown to `MAJORITY_SECONDS = 5` (only ever down). Decisions: the cut deadline sticks if a changed vote breaks the majority up, and votes can change until it runs out; only connected players count, for the majority and the final tally; a disconnect re-checks (all remaining voted → decided at once; a new majority → cut); fewer than three connected never cuts; a reroll deals fresh options with fresh votes and a fresh 25 s. The current majority rides on `choice.majority` (optional, so older peers ignore it); the vote card shows _Majority reached, deciding in Ns_ from the host's countdown. Tests: 2 players, 3 with two matching votes, 4 split 2–2, a changed vote, disconnects, a reroll, and the wire format with and without the field.
- **Release**: 1.7.1 in `package.json`, `desktop/package.json`, the lockfile and the iOS project's `MARKETING_VERSION` (it had been left at 1.2.0).

## v1.7 — invite codes, fixes, hole intros, scenery, kick (done)

- **Shorter invite codes** (`client/src/net/compactCode.ts`): a data-channel SDP is nearly all boilerplate, so only the ICE ufrag/pwd, the DTLS fingerprint, the role and the candidate addresses (IPv4, up to two global IPv6, mDNS names, public addresses) are packed into bytes, checksummed (CRC-16) and written in Base58 behind a `PPP2` prefix: ~190 characters instead of ~700, letters and digits only. Anything that doesn't fit (more than 15 addresses, an unusual fingerprint) falls back to the old `PPP1.` format, which is still read. The code is found inside a pasted chat message. Tests round-trip a realistic Windows 11 candidate set.
- **Ready-up fix** (a guest on Windows 11 couldn't ready up; not reproducible here, so this is the set of faults found by reading the path end to end). The host handles `ready` correctly, and the short codes are not involved (the report is against v1.6.0, which doesn't have them; once the link is open the code plays no part). What was wrong on the guest's side: (1) the guest lobby is ~860 px tall and the Ready button was its last element, so on a short window (a 1080p laptop at 150% scaling gives ~640 px) it was entirely below the fold; it is now pinned to the bottom of the window. (2) The lobby was rebuilt from scratch on every room update (at least every 3 s), which dropped any click that straddled a rebuild and closed the host's course menu; it now only updates pings unless something changed. (3) The Ready button decided from the room state it was drawn with, so a double-click could send ready then un-ready; it now reads the live state and ignores a second click within 0.4 s. (4) `NetClient` let a replaced transport's late `close` event mark the new link offline, stop its pings and (direct games) throw the player back to the menu; stale transports are now ignored. (5) Pasting a second invite left the first attempt's peer connection knocking for 15 minutes, and whichever link opened last took over; a new attempt now cancels the previous one. (6) `Room.broadcast` stopped at the first connection whose `send` threw; each send is now guarded.
- **Loop-the-loop invisible**: `CourseView` merges low floors into one static mesh per material and flushed that batch _before_ adding obstacles, so the loop's own floor segments (role `floor`) were queued and never drawn. Raised segments outside Space escaped because raised floors are separate meshes, hence "sometimes". Obstacle floors are now always separate meshes (they also fade when they hide the ball).
- **Slick Greens on slopes**: with a Storm Compass at Lv2 the omen skipped every sloped floor (physics and look), which read as slopes not freezing, most often on Space, the last sector, where the compass has usually been levelled. The omen now covers every floor at every level: `slick` (no compass), `frost` (Lv1), `rime` (Lv2, a thin frost, rolling 0.62 × grip), nothing at Lv3. **Slide tuning**: `SLICK_GREEN_GRIP = 1.2` in `shared/src/config.ts` scales rolling resistance and drag of those three surfaces; a measured putt rolls ~17% less far than on ice. Ice patches and every other surface are unchanged.
- **Hole intro** (`client/src/rendering/HoleIntro.ts`): a 3–5 s flyover (length scales with the hole) along a Catmull-Rom curve through `hole.path`, tee to cup, then back along the hole, blending into the gameplay camera over the last stretch so the final frame is exactly the gameplay view. A card shows the hole's name and par. Any key or tap skips it (a 0.45 s glide, never a cut). It is presentation only: the match, turns and timers run as before, every client plays it when it loads the hole, and input is only held back locally while it runs. Reduced-motion shows the card without the camera move; `?nointro` turns it off.
- **Terrain** (`Landscape.ts`): beyond 16 m from the course each sector gets its own landforms on top of the old hills: meadow downs and a grass ridge, candy gumdrop mounds and sugar dunes, frozen stepped ice shelves and a knife ridge, clockwork mesas over a dune floor, space craters with raised rims, regolith dunes and a rim ridge. Strength, direction and palette shift per hole (seeded). Two unlit silhouette rings of far mountains (two draw calls) add depth; steep faces get strata bands. The near field is untouched, so nothing rises into the course or the camera's line.
- **Kick**: `kick{id}` (client → host) and `kicked{message}` (host → client). `Room.kick` checks on the host that the sender is the host and the target isn't; the player is removed from the room and from relay turns, told why, and (server rooms) can't rejoin with the code. Direct hosts close the link and can re-invite. UI: **✕ Remove** on other players' lobby cards and _Pause → Players_, host only, with a confirmation.
- **Version**: the root `package.json` is the single source; Vite injects it (`__APP_VERSION__`), the main menu shows it bottom-left, and a test fails if `desktop/package.json` or the lockfile disagree.

## v1.6 — polish and bug fixes (done)

- **Seamless smooth floors**: every curve (`arc`), slide and corkscrew is one ribbon whose ends are cut square to the straight floor they meet (`ribbonEdges(path, w, dir0, dir1)`, `fairway({ smooth })` stops neighbouring boxes from overlapping into them). Ribbons can carry explicit edge lines (`Solid.left/right`, `strip()`). Fork swoops are a shared strip that splits exactly at the island tip into two lane strips; every cut is square to the leg (lane half-width `W / 2 / cos(slope)`), so pieces meet edge to edge. Before, overlapping boxes z-fought and left wedge-shaped pinholes on S-curves, worst on fork lanes. Slides are now an S that leaves and rejoins the leg tangentially. Test: smooth floors never overlap another floor.
- **Tunnels** skip bends tighter than the tube (it folded over itself on the inside) and anything within reach of another part of the course, above, below or alongside; slides get a wider tube so their taller rails stay inside.
- **Grass**: scenery used to be kept out of every solid's axis-aligned box, which cleared big squares round diagonal legs, curves and corkscrews. `client/src/rendering/footprint.ts` rasterises the exact footprint into a 0.2 m grid with a distance field: grass grows to the rails, and placement is O(1) per blade.
- **Slick Greens** with a Storm Compass turned the green to `metal`, barely different from grass; it now becomes `frost` (new surface, rolling 0.36) at Lv1, frost on the flats only at Lv2.
- **Gimme Clover** added a stroke, so it never saved one; the gimme is now free, reach 0.9 / 1.3 / 1.7 m. **Spring pads** didn't launch a ball that arrived in the air (the "already used" flag was set on entering the zone, not on launching); fixed and tested. Pads now bounce for every launch (on the `boost` event) rather than whenever a ball is near.
- **Difficulty**: measured par against the solver per stage (2 × 3 seeds, old and new generator): the margin grew from ~1.1 strokes early to ~2 late, so late holes were relatively easy, and a few long downhill holes were giveaways (par 7, solved in 2). Par is now the raw estimate tightened by `0.8·t`, clamped to 0.5–1.8 strokes above a solver-stroke estimate fitted on ~180 generated holes (`1.07 + 0.025·flat m + 0.03·downhill m + 0.12·sharp corners − 0.05·curves + 0.167·hazard points`, rms 0.8). Measured margins over the solver by quarter of the run: 0.83 / 1.38 / 1.71 / 1.61 (v1.5: 1.09 / 1.76 / 2.03 / 1.81). Holes have up to 8 legs and set pieces are commoner and earlier. Heart pools 3 / 6 / 12 / 16 / 22 / 27. The run model (v1.5 skill model shifted by the measured margins) gives an average solo player ~35%, duo ~34%, trio 36–51% (mixed / average skill), four ~41%; it is a model, not playtesting. Rare trinkets ×0.25 draft weight (was ×0.5), Mystery Box rare chance 40% (was 60%).
- **Variety**: Rolling Hills (bumps, humps, dips) and Thrill Ride (late rollercoasters; replaces Classic from depth 10) personalities, deck of 11 with step 4; double corkscrews (depth ≥ 9), steep chutes (2–2.7 m drop), **bumps** (`shape: 'dome'`, a spherical cap 9–18 cm high on one side of the green).
- **Camera** passes through rails and obstacles instead of lurching in; whatever stands between it and the ball (rails, blocks, machinery, raised terraces) fades to ~28% (`CourseView.updateOcclusion`).
- **Putters**: 12 styles with distinct heads (blade, mallet, twin fang, hockey stick, candy-cane crook, rocket, star wand, flamingo, croquet mallet…), two more free; looks only. **Putter sound**: a CC0 recording (inlined), pitched and levelled by power, with the old synth as fallback.
- **Performance**: low floors and earth skirts merge into one mesh per material; every rail shares one wood material (plank repeat baked into UVs); ice/frost materials are cached per hole instead of one canvas texture per floor.
- Fix: ribbon floors set `DoubleSide` on the shared cached floor-side material.

## v1.5 — flow, set pieces and team-size balance (done)

- **Team-size hearts** (`teamHearts` / `picnicHeal` / `secondWindHearts` in `HopperMatch.ts`): 4 / 7 / 10 / 12 / 14 / 16 max hearts for 1–6 players, Picnic heals 1 / 2 / 2 / 3 / 3 / 4, Second Wind 2 / 3 / 3 / 4 / 4 / 5. Three players is the reference (unchanged). A Monte Carlo of whole runs with modelled player skill put an average solo player at ~98% runs won under the old rules vs ~75% for an average trio; the new tables bring solo to ~74%.
- **Set pieces** (new specials in `generate.ts`): **spiral** (one full turn round a tower down 1.6–2 m; the run-out passes under the lead-in; the tower is the inner rail), **slide** (S-bend chute down 1.2–2.1 m with taller rails), **drop** (one or two ledges; the lower green tucks under the ledge), **leap** (kicker or **spring pad** up onto a higher ledge over water), **loop** (funnel rail into the entry lane, divider and stop rail, boost at low depth). Tunnels (`Hole.tunnels`, visual only) cover some sweeping corners, slides and quiet straights ≥ 3 m; they fade while a ball is inside and never block the camera or aim line.
- **Ribbon floors** (`shape: 'ribbon'`, `ribbonEdges` in `math.ts`): corkscrews and slides are one smooth strip, a Rapier trimesh with `FIX_INTERNAL_EDGES`. Tilted box segments left 1–2 cm lips at every joint, enough to launch a fast ball out of the spiral.
- **Spring pad** zone (`kind: 'spring'`): pops a grounded ball up at `strength` m/s once per visit, keeping its pace. From 3 m back the window is roughly 50–60% power.
- **Curved forks**: the lanes swoop apart (cosine profile) round the lagoon and back together; inner rails start exactly where the lanes stop sharing a floor, with a rock at each island tip. No more cross-bars or 90° corners. Corners next to forks can be rounded too.
- **Flow**: ~82% of corners are curves (bigger radii: 2.4–4.2 m for 90°, 3.5–6 m for 45°), slopes on curves get proper floor overlap, personalities Funhouse (loops, spirals, slides, tunnels) and Skyway (drops, leaps, jumps, terraces) replace Pinball. Deck step is now 4 (coprime with 9 personalities).
- **Clutter**: the bumper-field plaza is now a wide green with a boulder and two well-spaced bumpers; fork bumper lanes have 2 bumpers; two features share a stretch only if it is ≥ 9 m, they sit ~44% of it apart, and never two blockers (bumpers, pillars, spinners, movers, gates, windmills). Bumpers left meadow/space flavour lists. Tested: every spinner/windmill keeps > 0.6 m clear of other blockers.
- Solver: progress cap now uses the distance the ball actually rolled (spirals and loops travel far but end up close to where they started).

## v1.4 — variety, water, bosses, graphics and memory (done)

- **Hole personalities** (`holeArchetype` in `generate.ts`): classic, fork, switchback, long drive, summit, waterworks, gauntlet, pinball. Each tweaks leg count/length, width, special weights, hazard weights, corner rounding and the name. Stages walk a per-run shuffled deck three steps at a time, so neighbouring stages and the options of one route vote never share a personality.
- **Forked fairways** (`buildFork`): a ring round a lagoon (lane centres 8–13 m apart, lanes 10–17 m long) made of two cross-bars, two lane fairways and island walls. One lane is steady (sand, pillar slalom, big hill, bumpers) and swings out further; the other is quick but risky (narrow open bridge, jump, speed pads or ice beside open water, machinery) and holds the gem. The path (camera, rescue, solver) follows the steady lane. Leg placement now checks footprints (capsules with half widths) instead of a 4 m cell grid.
- **Water**: brooks crossing the fairway with one, two or a centre bridge; ponds in a wide green with an optional plank; lagoons inside forks; open-edge lanes. Water zones are kept clear of grass/trees.
- **Elevation**: new valley (dip) and climb (two ramps with a terrace) specials, ramps weighted up, and the Summit personality.
- **Bosses**: each planet's set piece (meadow brook + windmill, candy plaza, frozen pond, clockwork fork, space jump), planet heavy-machinery list, +20% machinery speed, extra open-water edges, narrower fairway, par = round(estimate − 1).
- **Trinket levels are rarer**: draft weight by current level 1 / 0.4 / 0.12.
- **Graphics/memory**: canvas has no MSAA backbuffer (it was wasted under post-processing); only the scene render target is multisampled; bloom at half res. High: 1.5× pixel ratio, 2048 shadows, half-res GTAO (was 2×, 4096, full res: well under half the GPU memory on a Retina screen, by estimate). New **Ultra** tier: 2× pixel ratio, 4096 shadows with soft edges, full-res GTAO, tilt-shift, denser grass and decor. High/Ultra add per-planet atmosphere motes (`Ambience.ts`, one draw call). Desktop disables the spellchecker.
- Builder fix: a short segment beside a sharp turn could produce a zero-length (NaN) rail; such rails are now skipped.
- Solver: progress along the path is capped at how far the ball actually moved (+1.5 m), so a ball parked beside a later leg behind a wall no longer looks like it is nearly at the cup (it got stuck in a fork corner next to the following leg).

## v1.3 — level variety and fixes (done)

- Generator rewrite (`shared/src/hopper/generate.ts`): legs in 8 directions (±90° and ±45° turns), most corners rounded into arcs, and per-leg **specials**: ramps (±0.5/±0.9), humps, kicker **jumps** over a water gap (low gravity over long gaps / in space, sometimes a boost pad), **split lanes** (centre rail, a different feature in each lane), **pinball plazas**, and a **wormhole** shortcut on long holes. Per-planet hazard flavour (candy sticky, frozen ice, clockwork gates/movers). Zones/obstacles now take any heading (rotY) instead of assuming axis-aligned fairways. `fairway()` floor overlap at a joint is now `w/2·tan(θ/2)` so shallow arc joints don't poke out past the rails (90° corners unchanged).
- Trinket **levels** (in-run only): drafts offer level-ups of owned trinkets up to Lv3 (`levels` on the run state; shaping trinkets are encoded as one copy per level in the stage spec so clients regenerate identical holes). Matching co-op keepsakes stack.
- Fixes: locker opened from the lobby no longer closes on every room update (`screens.inLobbySub`); Copy button copies through the OS clipboard in the desktop app (or the selected textarea in browsers) instead of `navigator.clipboard`; ice is a mid-blue semi-gloss (was near-white, which bloomed on High) and High-preset bloom is turned well down (strength 0.28 → 0.12, threshold 0.92 → 1.2); Fog Bank fog is ~3× denser, uses real distances and turns the sky to fog; Clubhouse shows undiscovered trinkets as grey silhouettes (no more `?`/`∅` tiles; click an equipped keepsake to unequip).
- Desktop: F11 / Alt+Enter toggle fullscreen (borderless on Windows), plus _Settings → Display_; remembered between launches (`userData/display.json`).

## v1.2 — Planet Hopper (done)

- `shared/src/hopper/`: `defs.ts` (trinkets, omens, rewards, upgrades, run skeleton, zod schemas), `generate.ts` (seeded hole generator + Wishing Green), `HopperMatch.ts` (Match subclass: hearts, forks, votes, rerolls, rest crates, boss rewards), `rewards.ts` (XP + stardust banking, upgrades, keepsakes).
- Match gained protected rule hooks (hazard penalty, gimme on rest, holed-stroke adjust, collect, hole complete). Holes gained `theme`, `cupScale`, `powerScale`, `wind` (all defaulted, so existing courses are unchanged).
- Network: holes are not sent. Clients regenerate them from the run seed + per-stage spec carried in `score.hopper` / `matchStart.hopper` (test: host and guest hole JSON hashes match). New messages `hopperVote`, `hopperReroll`; new events `note`, `hopper`.
- Verified: solver completes 38/38 stages over two full seeded runs including bosses and every omen; solo run in the browser (fork, trinket draft, boss, rest stop crate, defeat, stardust banked); co-op run over a direct connection (shared hearts, vote chips, tie-break, identical geometry, rewards on both sides); phone layout.
- Rest-stop "holes" are excluded from hole XP, so a wish can't count as a hole-in-one.

## v1.1 — done

- Locker bug fixed: the preview renderer was disposed the instant it was created (cleanup hook registered before `showScreen`, which runs pending hooks). Preview now stages per slot (rolling ball/trail, hat/putter close-up, replayable victory/hole-in-one).
- Graphics: PBR-stylised materials + sky IBL, ACES, cloud/sun sky shader, terrain with cliffs and mountains, rock spires, 45k wind-swaying grass blades, richer pines, wood-plank rails, dimpled clear-coat ball, fresnel water, GTAO + bloom + grade. Measured ~1.8 ms/frame on High on an M-series Mac. OOB now triggers 0.6 below the lowest green (terrain sits just under the course).
- 6 players: room cap, two-row chaos tee layout (test: 6 colliding balls on every tee of all 45 holes stay put), lobby slots.
- Direct connection: P2P (WebRTC + copy/paste codes, host runs the room in-process) and join-by-address (LAN server from the desktop app). Verified in two browser tabs: handshake, lobby, a parallel hole with the host tab in the background (60 Hz held), chat, host leaving.
- Packaging: Electron (mac universal DMG/zip, Windows NSIS installer/zip), Capacitor iOS project (compiles for the Simulator SDK). Procedural app icon.

## Decisions (simplest option that keeps game feel)

- **Ball physics:** rotation-locked sphere, zero friction; rolling resistance/drag/settling are our own code (`config.PHYSICS`, `SURFACES`). Much easier to tune than Rapier friction on a sphere.
- **Cup:** detection-based (no hole in the collider). Lip-out = deflection + speed loss when crossing faster than `sinkSpeed`.
- **Surfaces as zones**, not collider patches, to avoid seam bumps.
- **JSON store instead of SQLite** (native addon friction on Node 26) — see ARCHITECTURE.md.
- **Courses are TS data validated by zod** at load (and in tests), written with builder helpers (`fairway()` builds floors, ramps, mitred walls).
- Daily challenge is played through the server (authoritative leaderboard) and falls back to local play offline.

## Tuning notes

- `maxShotSpeed 17`, `powerCurve 1.35` (fine control on short putts), grass `rolling 1.15 / drag 0.32` → 50% power ≈ 9 units.
- `sinkSpeed 4.4`: a firm putt still drops; full-power shots lip out.

## Known issues (v1.1)

- Desktop/iOS builds are unsigned/ad-hoc signed: first launch shows OS warnings (see README). iOS device installs need the user's Apple team selected in Xcode.
- No iOS Simulator runtime was installed on the build machine, so the iPhone app was compiled but not run in a simulator.
- Direct play can fail on symmetric NATs (no TURN relay, by design: no servers).
- v1.1.1 fix: direct play between different home networks failed whenever the host took more than ~15 s to paste the reply code (the guest's browser abandons ICE checks after 15 s of silence, and the host's router drops the guest's packets until the host starts sending). Candidates are now stripped from the codes' SDP and re-added with fresh foundations whenever checks give up (`keepKnocking` in `p2p.ts`), so both sides keep punching until connected. Code generation also stops ~1.2 s after the public address is found instead of waiting out the 4 s gathering timeout.

## Known issues

- Guest profiles are client-held and pushed on `hello`; a tampered localStorage profile can be merged into the server copy. Acceptable for guest-only play; with real auth the server should stop accepting client progress.
- Rooms live in memory: a server restart (including `tsx watch` reloads in dev) closes all rooms.
- In a hidden browser tab rendering pauses, so remote events queue until the tab is visible again (then flush).
- Not verified by a human playtest at full frame rate: development checks ran in an embedded browser pane that was hidden (throttled to ~2 fps), so animation smoothness was verified by tests/metrics rather than by eye.
- Rapier's `-compat` build inlines its WASM (1.67 MB gzipped); the boot splash covers the download.
- Pars are designer estimates; the greedy solver is superhuman (it aces many holes), so it only proves completability, not difficulty.

## v1.12.1 — connection fixes (released)

- Freeze: a guest's `game.log` showed `Cannot read properties of undefined (reading 'collectibles')`.
  The host sends a new stage's events before the scorecard that carries the stage; if a frame
  ran in between, `RemoteSession` read a hole it had not built. It now waits for the scorecard,
  and builds missing stages on reconnect.
- The frame loop asked for the next frame only after a successful one, so any error froze the
  game. It now asks first and logs the error once as `[frame]`.
- Jitter: after a stall the render clock was reset to the late snapshot and rewound. It now
  uses the best arrival of the last 2.5 s and only speeds up or slows down.
- The host re-dialled departed friends every minute until the app closed.
- No protocol or course change. Tests: `client/test/v1121.test.ts`, `v1121-run.test.ts`.

## v1.13.0 — diegetic UI, a safe tee, richer and faster graphics (released)

- Main menu: the island is the whole menu (`ui/menuPlaces.ts`, `MenuHero.ts`). The old buttons
  are gone on purpose: one way into each screen.
- On course: tee sign, ball tag, visible wind, clipboard scorecard (`TeeSign.ts`, `BallTag.ts`,
  `WindViz.ts`, `hudWorld.css`). Power stays on the aim arrow; a ring round the ball was tried
  and dropped as too intrusive. Route votes and the shop stay as panels: putting to choose would
  slow them down.
- Lobby practice green (`shared/src/host/PracticeGreen.ts`, new `green` message; older clients
  ignore it and keep the old lobby).
- Results podium (`ui/Podium.ts`, `ui/standings.ts`); the result buttons stay at the bottom.
- Chaos: balls within `SAFE_TEE_RADIUS` of the tee pass through each other (`Simulation`'s
  `safeTee`), and a ball is never made solid while overlapping another. Decided by the host.
- World: per-planet grass and ground (`GroundCover.ts`, tiled so off-screen tiles are culled),
  dressed rails and corner posts (`rails.ts`), mown turf with downhill bands (`turf.ts`), tinted
  water, a flag that stays readable from the tee, polished balls and putters.
- Speed: screen effects folded into `post.ts` (glow, one composite pass, one finish pass), GTAO
  removed, Ultra shadows 3072, one smoothing method per preset, menu backdrop blurred and drawn
  30 times a second. Resolution is never lowered automatically, on purpose. Ultra at 1080p on an
  M2: 14.6-16.4 ms a frame before the post-processing rework, 5.9-9.7 ms after it.
- Not yet tried: real phones, Windows graphics hardware, a direct (app-hosted) game.

## v1.14.0 — a toybox frame for every screen, floating islands, ground shade and clouds (released)

- Shared frame (`ui/shell.ts`, `ui/icons.ts`, `shell.css`): full-width top bar with tabs, wallet
  and XP ring, key and pad prompts, keyboard and gamepad focus, stagger and exit motion, screens
  over the blurred world. Cream cards, ink outlines, grape bar: the dark glass look was dropped.
- Redesigned: Locker (hero stand), Settings (tabs, pickers, help), Pause, Map, Friends, Cases,
  Collection, Profile, Results, lobby dock, Daily Challenge, Clubhouse, Planet Hopper results.
  The results island stays at the top however many awards there are.
- `rendering/FloatingIsland.ts`: shared floating-island kit (rim, rock cone, dense grass, flowers,
  vines, pebbles, `stageLights`, detail per quality) used by `MenuHero` and `Podium`.
- `rendering/worldLight.ts` (Medium and up): a top-down height map of each hole, blurred twice and
  baked when it loads, shades where things meet the ground; a drifting cloud texture dims only the
  sun. Patched into every lit material; grass does it per vertex. Grass gets travelling gusts and
  dry/lush clump tints (`GroundCover.ts`).
- Cost on Ultra + FXAA at 2880×1620 (M2, busy machine, noisy): 13.6 to 14.1 ms a frame on
  average, about +4%. A sun rim light was tried and dropped: it did not show.
- No protocol, course or physics change.

## v1.15.0 — grass on the greens, a modelled cup, new hazards, pickups and ball, far shadows, VSync (released)

- Every green has short grass with depth (`turf.ts`, Medium and up): each pixel follows the view
  ray down through two interleaved grids of thin, pointed, leaning blades (one cone test per
  blade), and colours the first blade it meets: darker deep down, lit on the sun's side, warm
  gold in sunlight and glowing at the tips when looking into the low sun. Tinted per planet. No
  extra geometry, so the cup, pads and decals stay on top. It fades to its average tone where
  blades would be under a few pixels wide.
- Ball tracks (`grassTrail.ts`): a map of the hole that each ball presses into every frame (with
  its direction and height). The blades there shorten and lean the way the ball went, with a
  sheen that turns lighter or darker against the camera; the grass springs back over about 8 s.
- Cost on Ultra + FXAA at 2880×1620 (busy M2): about +0.3 ms a frame from the tee, +1.3 ms with
  the camera low behind the ball.
- The cup (`CourseView.addCup`): the turf shader cuts a real hole (shared `turfCup` uniform) and
  a lathe-turned liner sits below it, with a white lip, a wall that darkens with depth and a
  ferrule the flagstick stands in. A sunk ball drops visibly into it.
- Hazards (`hazards.ts`): sand, sticky traps and ice are flat planes with a per-pixel height
  field driving the normal. Sand: a raked bowl with a ragged grass fringe and damp edge. Sticky:
  flowing caramel (candy) or pink goo with rare bubbles. Ice: parallax cracks, bubbles and murk
  under a glossy top, frost patches and skate scratches.
- Flag: banded fibreglass pole, a rippling cloth with a sleeve, piping and the hole number (a
  star on the daily hole, the practice green and the menu), readable from both sides, gold clips
  and topper.
- Pickups: lathe-turned gold coins with a rolled rim and the game's flag mark on each face; a
  brilliant-cut teal gem with a glowing core.
- Ball dimples (`scripts/build-dimples.ts`, `assets/ball-dimples.webp`): 332 evenly spread cups
  from a Blender test model, as a height map on the same light ball, with a fill light in the
  cups so their shaded sides stay soft.
- Far tree shadows (`Renderer.bakeFar`, `worldLight.ts`): a second, static shadow map of the
  whole hole, baked once (again when the sun moves 2°), sampled with one tap only outside the
  near shadow map. About +0.1-0.2 ms.
- Hitches: each hole's shaders are compiled in the background during the intro, then drawn once
  off screen (one pixel) so Metal finishes them; this replaced a full warm-up frame that froze
  the Mac app for up to 2 s and could flash black.
- VSync setting (Graphics): Full (every refresh, the default) or Half rate (60 fps at 120 Hz,
  72 at 144), for even frame pacing when the GPU can't keep up (`pacing.ts`).
- No protocol, course or physics change.

## v1.15.1 — the far-shadow flicker (released)

- Each far-shadow rebake (every 2° of sun movement) turned the far trees on as casters for one
  frame, and the near shadow map drew them too: that frame came out about 15% darker, a brief
  flicker in the menu backdrop and on the course. The near map now keeps last frame's picture on
  a bake frame (and a bake waits until the near map exists). Measured: bake frames match their
  neighbours.
- No protocol, course or physics change.

## v1.16.0 — the course update (released)

- **Planet Hopper:** a little over half of all stages are now one of six set-piece holes
  (`hopper/setpieces.ts`): volcano, cascade, lighthouse, pipe drop, castle and flyover, each
  recoloured and renamed per planet and harder with depth. Generated holes have banked curves,
  wavy stretches, more forks and round greens with backboards. Design notes: `COURSE_DESIGN.md`.
- **Courses:** Sunny Meadow rebuilt on curved lanes (`courses/shapes.ts`); 14 holes elsewhere
  reworked. The other four worlds still need the same layout overhaul.
- **Obstacles:** swinging hammer, rolling ball, floor magnet; a spinner can sweep back and forth
  (`swing`), which the lighthouse uses so a ball is never carried round for ever.
- **Pipes:** the ball rides the tube in the simulation (`sim/pipes.ts`), so everyone sees it.
- **Models:** new windmill and volcano, new main menu models.
- **Fixes:** flickering shared faces, rails and floors that looped over themselves on tight curves,
  scenery growing into big models.
- **Online:** rooms only take players on the same `CONTENT_VERSION` (2). Raise it whenever
  courses, obstacles, the generator or the physics change.
- Checked: 230 tests, every course hole and four seeds of Planet Hopper solved by the bot. Not
  tried on Windows hardware or phones.

## v1.20.5 — Golden Putter remodel (released)

- `client/src/rendering/GoldPutter.ts` builds the Golden Putter as a gold-plated milled blade: plumber's neck,
  sloped back facets, engraved cavity pad, mirror sole, step shaft and leather grip. The gold uses its own studio
  reflection cube map so it reads as polished plating on every course. Client-only: cosmetics, protocol and
  content version unchanged.

## v1.20.4 — Ice Pick remodel (released)

- `client/src/rendering/IcePick.ts` builds the Ice Pick as a frozen technical ice tool: serrated pick with rime and
  icicles, tapered S-curved shaft with an ice sleeve, trigger rest, spur and spike pommel, procedural textures.
- Fixed the whole game turning blue after fast clicks: `main.ts` blocks page selection outside text fields.
  Client-only: cosmetics, protocol and content version unchanged.

## v1.20.3 — Tesla Coil and Hedge Trimmer (released)

- `client/src/rendering/ToolPutters.ts` builds the Tesla Coil and Hedge Trimmer putters in Three.js; the coil's
  electric arcs follow the swing. Client-only: cosmetics, protocol and content version unchanged.

## v1.20.2 — Star Saber builder (released)

- The Star Saber is now built from parts, chosen in the Locker under the blade colors: hilt (Ranger,
  Duelist, Relic, Heavy, Original), blade (Single, Twin, Guard) and finish (Silver, Gold, Black,
  Copper). Code in `client/src/rendering/Saber.ts`; the Original hilt reuses the baked model.
- New hilts are turned in code with procedural brushed metal, rubber and pebbled leather textures
  (UVs scaled by real size). Blades copy the original look: pale core, colored rim, the same glow,
  plus a slight flicker. Slim hilts get a slightly thinner blade.
- The parts travel with the loadout as `saberHilt`, `saberBlade`, `saberFinish` and are sanitised
  like `saberColor`. Older versions drop them and show the stock saber, so 1.20.x can play together.

## v1.20.1 — classical soundtrack (released)

- Each finished world plays a public domain recording (Wikimedia Commons) in place of the made-up band:
  Meadow, Vivaldi Spring; Candy, Vivaldi Concerto for 2 Mandolins RV 532 (both The Modena Chamber
  Orchestra); Frozen, Vivaldi Winter (Modena); Clockwork, Beethoven Eroica Scherzo (Musopen Symphony);
  Space, Debussy Clair de lune (Laurens Goedhart); Sakura, Satie Gymnopedie No. 1 (Robin Alciatore).
  Files in `client/src/audio/music/`, player in `client/src/audio/classical.ts`.
- Seamless loops: silence trimmed off both ends, the last 4 s crossfaded into the opening when the
  track loads. Every track is levelled to the same gated loudness (about -6 dB under the first test).
  World changes crossfade in about a second; the other tracks' files load in the background.
- If a track fails to load, that world plays its band as before. The world's air keeps playing under
  the recording; the band's birdsong and chime flourishes are off while a recording plays.
- Music now also starts when a course is opened straight from a link (it waited for the menu before).
- Picked for later: Mendelssohn's Hebrides for Lagoon Isles, Grieg's Morning Mood for Sky Temple.

## v1.20.0 — putter models and pause-menu invites (released)

- Eleven putters get dedicated Blender models from scripts/putters.py: Driftwood, Hockey Stick, Candy Cane,
  Retro Rocket, Lawn Flamingo, Croquet Mallet, Lollipop, Ice Pick, Big Wrench, Bamboo Cane and Star Saber.
- Star Saber has six blade colours, picked in the locker and saved as `saberColor` in the loadout
  (sanitised: only with the saber equipped; unknown values fall back to Red; old profiles unchanged).
- Pause menu → Invite: the room code with Copy buttons (online/LAN), or the direct-game invite panel for
  the host. Hidden in the daily, when the room is full, and for direct-game guests.

## v1.19.3 — join a game that has started (released)

- `Room.join` no longer turns players away once a game is playing (the daily excepted): `Match.addPlayer`
  adds them to the running match. They play the hole in play, or the next one between holes; earlier
  holes count as not played. Only a match that is finishing (`courseEnd`) refuses.
- No protocol or content change: the client already handles `matchStart` mid-game (reconnects).
- Tests: `server/test/lobby.test.ts` joins a Hopper run and a stroke-play game after the start.

## v1.19.2 — putters

- All 19 putter skins use a blade, mallet or fang model exported by scripts/putters.py. Stepped necks connect the shafts to the heads. The locker uses studio reflections.
- Follow-through stays at the strike point. Physics, ownership and multiplayer content version are unchanged.

## v1.19.1 — trick shots, compact results (released)

- **Trick shots:** `shared/src/tricks.ts` (`Combo`) scores wall and bumper banks, jumps, boosts,
  warps and lip-ins on a putt; mixing kinds multiplies. Paid only if the ball drops (long putts,
  aces and last-stroke saves add more), up to 30 coins with the run's rewards; _Showboat_ award.
  Slim in-play meter in `client/src/ui/trickMeter.ts`. Wire fields are optional, so
  `CONTENT_VERSION` stays 5 and 1.19.0 players can share a room.
- **Results:** XP and coin lines in two columns with tighter rows (a 9-hole run's screen went
  from 1555 px to 924 px tall at 1440x900).

## v1.19.0 — 3D cases, route dioramas, prestige ramp (released)

- **Cases in 3D:** `ui/case3d.ts` (`CaseStage`, its own WebGL context for the intro only): a
  code-built hard-shell case in each case's colours (ribbed shell, chrome corner guards, brushed
  seam, latches, hinges, handle, rivets, feet, enamel badge) drops in, strains with light at the
  seam, snaps its latches and throws its lid open in a burst of light, then the v1.18.1 reel runs
  unchanged. Reduced motion keeps the old flow. The cases menu shows stills of the same model
  (`caseStill`, taken once per case).
- **Route cards:** each hole is a miniature resin-block diorama (`rendering/diorama/`, taken by
  `rendering/holeShot.ts` on the game's canvas over two frames): an island whose fairway follows
  the hole's line, a peak with a waterfall, flock, trees, surf, fish and treasure in the resin,
  each world in its own colours. `ui/holeMap.ts` draws a 2D map if a picture fails. Trinket
  picks are collectible cards (ribbon, medallion, rare shine, level-up, cursed).
- **Prestige:** every lap harder than the last (`PRESTIGE` in `hopper/defs.ts`: smaller cups,
  faster machinery, more hazards, stroke cuts, heavier heart costs, smaller heals, harder bosses,
  -1 max heart). Prestiging takes 1 + ceil(p/2) random non-curse trinkets but pays bonus
  stardust and coins, and stardust is +25% per lap. Fewer trinket routes at forks
  (`TRINKET_ROUTE_WEIGHT` 0.45). Banners 1–10 (`ui/prestigeBanner.ts`) on the menu name plate
  and lobby rows. `CONTENT_VERSION` 5: older versions can't share a room.
- **Music:** Meadow has a written song ("First Tee"); plucked strings were up to 39 cents sharp
  and are now in tune, and the flute no longer scoops.

## v1.18.1 — case show, full power, fog curse (released)

- **Cases:** a full show (`ui/caseFx.ts` particle layer, rewrite of `rollReel` and `reveal` in
  `ui/cases.ts`): the case rattles and bursts, the reel blurs and takes the colour under the
  marker, a heartbeat as it slows, a held breath, then a reveal sized by rarity (shout, rays,
  confetti, coin rain, fireworks). The reel always stops a few pixels over the edge of a rarer
  skin beside the drop and slides off onto the drop, back or forward at random; the odds are
  untouched. Its own music (`audio/caseMusic.ts`): builds with the reel, cuts for the held breath,
  drops on the win, longer for rarer skins; the world's music ducks meanwhile.
- **Full power:** the aim drag locks the mouse pointer, and without the lock the drag scale shrinks
  to the room left to the window's edge (`input/Controls.ts`).
- **Fog Bank curse:** contact shade ended at 60 m but the fog at ~11 m, and it is laid on after the
  fog, so models showed through as dark outlines; it now ends with the fog.
- **Speed:** grass thins and LODs a little sooner, Ultra light shafts at 14 steps, depth of field
  at 20 taps, pond mirror every third frame at 0.4 scale. 1080p Ultra about 52 to 58 fps on an M2.
- Checked: client tests, typecheck, lint; Mac app driven over DevTools.

## v1.18.0 — Sakura Valley and the new look (released)

The first part of Putt-Putt Planet 2 (plan and art guide in `docs/SEQUEL.md`).

- **Sakura Valley:** nine holes (`shared/src/courses/sakura.ts`, notes in `docs/COURSE_DESIGN.md`),
  its own Planet Hopper dressing (`shared/src/hopper/sakura.ts`: torii gates, lantern strings,
  stone lanterns, six set-pieces), the Sakura Case with painted ball patterns, a bamboo putter,
  the Straw Kasa hat and the Petal Storm hole-in-one effect.
- **Lagoon Isles and Sky Temple** are stubbed but hidden: `UNFINISHED_WORLDS` in
  `shared/src/config.ts` keeps them out of the map, cases, skins and Planet Hopper.
- **Look:** golden-hour light with light shafts, moonlit nights (each world's hole 9, and about
  one Planet Hopper golf hole in eight), sky dome with volumetric clouds, instanced grass blades,
  see-through ponds, GTAO, depth of field, lens flare, and a Cinematic quality tier.
- **Online:** `CONTENT_VERSION` is 4, so everyone needs v1.18.
- Checked: 242 tests, every course hole and Planet Hopper seeds solved by the bot, Sakura in a real
  Hopper run. Windows only; Mac build by Raph.

## v1.17.1 — save files, Settings on phones (released)

- **Settings → General → Save data:** Export save writes the profile to a JSON file; Merge saves
  reads one from another computer, shows both saves beside the result, and merges on confirm.
- Same rules as online sync (`mergeProfiles`), so unlocks and records are kept from both and
  totals are the larger of the two, never summed. The local id, name, outfit and keepsake stay.
- Fixed: on phones the Settings list was squashed to nothing beside the help card.
- Code: `client/src/progression/saveFile.ts`, tests in `client/test/saveFile.test.ts`.

## v1.17.0 — harder prestige, a true aim preview, the shop stall (released)

- **Prestige** is a real step up (see `COURSE_DESIGN.md`): `hopper/heat.ts` plus new numbers in
  `PRESTIGE`. No more 2 hearts back on starting a lap.
- **Set pieces are dealt** so that the doors of a fork and neighbouring holes get different ones.
- `CONTENT_VERSION` 3, so these builds do not share rooms with v1.16.0.
- **Aim preview** follows the putt's real path (`shared/src/sim/predict.ts`): banks, slopes, sand
  and wind included, same length as before. Moving machinery is left out on purpose, so timing
  stays a skill, and the dots stop at a pipe or cave mouth.
- **Rest-stop shop stall:** a stall on the Wishing Green; park the ball at it to open the shop.
- **Shop:** sell items are red and read "Sell".
- Checked: the tests, every course hole, and Planet Hopper seeds up to the second prestige lap
  solved by the bot. Not tried on Windows hardware or phones.
