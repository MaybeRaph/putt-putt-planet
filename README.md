# ⛳ Putt-Putt Planet

A cozy, stylised 3D mini golf game for 1–6 players: five worlds (45 holes), online and serverless direct co-op, collectibles, cosmetics and a daily challenge. Built with Three.js, Rapier physics and a small authoritative Node server. The courses, props, skies and almost every sound are procedural; the scenery trees, plants and rocks come from a CC0 model pack, and the one recording is the putter strike (credits below).

## Quick start

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173. `npm run dev` starts the Vite client (`:5173`) and the game server (`:8787`, proxied at `/ws`) together. Solo play works even if the server is down.

**Testing multiplayer locally:** open two tabs with different local profiles, e.g. `http://localhost:5173/?profile=a` and `http://localhost:5173/?profile=b`. Create a room in one, then join with the code (or the copied invite link `?join=CODE`) in the other.

## Playing with friends (up to 6 players)

| Way | Needs | How |
|---|---|---|
| **Room code** | the room service, which is online (see `service/README.md`) | *Play with Friends → Host a game* shows one 6-letter code. Up to 5 friends type it under *Join*, also in the middle of a game. The service only introduces the games to each other; the game then runs directly between the players. |
| **Direct (no server)** | nothing but the game | *Play with Friends → Host direct game*, then **Create invite code** for each friend. Send it (Messages, Discord…); they choose *Enter invite code*, paste it and send back the **reply code**, which you paste under that invite. Codes are short (under 200 letters and digits) and survive chat formatting. The game runs on the host's device. The host can remove a player with **✕ Remove** on their card in the lobby, or from *Pause → Players* during a game. |
| **Local network** | desktop app on the host | *Host on local network* shows an address + room code; friends use *Join by address*. Friends without the app can also open `http://<address>:8787` in a browser on the same Wi-Fi. |
| **Online server** | a deployed server (see Deployment) | *Create room* / *Join a room* with the 6-letter code or invite link. |

Direct play uses WebRTC. Public STUN servers only help the two devices find each other through home routers; no game data passes through any server. Codes can be exchanged at any pace: both games keep retrying the link (the guest for 15 minutes, the host for 3 minutes after pasting the reply), which is what lets the two home routers open up to each other. A small number of strict networks (some corporate or mobile carrier NATs) block direct links; then use the same Wi-Fi or the online server. The host's game *is* the server, so the host must keep the game open (backgrounding the iPhone app pauses it).

## How to play

|                            | Mouse / touch                                                | Keyboard                                                  | Gamepad                             |
| -------------------------- | ------------------------------------------------------------ | --------------------------------------------------------- | ----------------------------------- |
| Aim & shoot                | Drag **back** from the ball (slingshot), release             | ←/→ aim (Shift = fine), hold **Space** to charge, release | Left stick aim, hold **A**, release |
| Camera                     | Drag elsewhere / right-drag to orbit, wheel or pinch to zoom | Q/E orbit, W/S zoom                                       | Right stick, LB/RB zoom             |
| Overview                   | 🗺 button                                                     | T                                                         | Y                                   |
| Rescue a stuck ball (free) | ⛑ button                                                     | R                                                         | X                                   |
| Emotes / chat              | 😀 / 💬                                                      | G / Enter                                                 | —                                   |
| Scorecard / pause / debug  | ⏸                                                            | Tab / Esc / \`                                            | Start                               |

All keys are remappable in **Settings**, which also has volume sliders, graphics quality (Low, Medium, High, Ultra), reduced motion, colour-blind aim palettes, **Show FPS** and **Show ping** (online games only, off by default: a small readout of your connection's ping, or *reconnecting…*). Online, the Tab scorecard shows every player's ping, live. In the desktop app, **⏻ Quit to desktop** sits in the main menu's bottom-right corner. **Film grain** (0–100, off by default) lays a fine, moving film grain over the picture. **Anti-aliasing**: *Auto* follows the preset (Low 2x MSAA, Medium and High FXAA, Ultra SMAA), or pick Off, FXAA, MSAA 2x/4x/8x, or SMAA + MSAA 4x. Changing the quality preset swaps the scenery straight away, mid-hole included. **Moving sun** (on by default, off under reduced motion) lets the golden-hour sun drift slowly across the sky, so shadows and light shafts sweep over the course.

**Look and feel** (v1.10): the menus and HUD have their own toybox identity: chunky Lilita One display type over Baloo 2 body text, thick grape-ink outlines with a solid "lip" shadow under everything you can press, a candy palette taken from the worlds (sunny yellow, bubblegum pink, sky, grass, grape) and springy, overshooting motion (all of it calmed by reduced motion). The **main menu** is a little island with *your* ball, hat and putter on it (it hops, looks towards the pointer, spins when dragged and plays your victory animation when poked), and (v1.13) every screen is a place you click on it: the flag (Play Solo), the picnic (Play with Friends), the rocket (Planet Hopper), the mailbox (Daily Challenge), the capsule machine (Cases), the shed (Locker) and the trophy shelf (Collection); the name plate under the island opens your Profile and the gear in the corner opens Settings. **Play Solo** is a world map: five low-poly islands joined by stepping-stone bridges, each hole a numbered stone on a winding path, your ball hopping to the selected world, with locks, unlock requirements and the three stars on each island, and a card underneath with the world's details and **▶ Play** (click a selected island, press Enter or use the arrow keys). Phones get a tall map that scrolls, with the card pinned to the bottom.

**In the world** (v1.13): the HUD lives on the course. A wooden sign by the tee carries the hole's name, par and strokes, a small tag by your ball the shot number (the power while you charge), wind shows as a windsock, drifting streaks and leaning grass, and the Tab scorecard is a paper clipboard. **H**, or *In-world HUD* in Settings, swaps back to the classic panels. While a lobby waits, everyone putts on a shared **practice green**: sink one to ready up. Games end on a **podium** with every player's own ball and hat.

**Graphics presets** (v1.8): **Low** keeps the classic low-poly procedural props with no shadows or post effects, for phones and weak GPUs. **Medium** and up use the painted scenery: stylised trees, pines, bushes, ferns, flowers and cliff rocks, tinted per world (lime meadow canopies, cotton-candy trees, snow-tipped pines, autumn copper, glowing alien teal), with wind sway, soft puffy canopy shading and the new painted skies. **High** adds softer shadows, glow, denser grass and drifting atmosphere (pollen, sparkles, snowfall, embers, stardust). **Ultra** renders at full Retina resolution with sharper shadows, more grass and a tilt-shift miniature blur. Every planet has its own grass. Measured on an Apple M2 at 1920×1080: High about 5–8 ms a frame, Ultra about 6–10 ms.

**Water** (v1.8.5): ponds, brooks and lagoons are drawn as natural bodies of water: overlapping hazard zones merge into one pond with soft, wandering shores (the shore only ever reaches out past the hazard, so what you see never stops short of where a ball splashes), deep blue in the middle and lighter in the shallows, with lapping shore foam, a pebbly rim and earth banks down to the ground. Meadow ponds have reeds and lily pads, frozen ponds ice floes, candy ponds sugar rings, and boulders sit on every shore. A ball that flies off the course into a pond now splashes instead of going out of bounds, and the camera lingers on the splash before gliding back as the ball pops back in.

**Lighting** (v1.8.2): every world is lit at golden hour: a low warm sun with long shadows, cool blue-violet shade, warm haze towards the horizon, backlit grass and leaves that glow when the sun is behind them, a pink band and rosy clouds on the far side of the sky, and a cinematic colour grade (warm highlights, cool shadows). Medium and up add volumetric light shafts through the trees (about 1 ms on Medium and 2 ms on High on an Apple M2). Space keeps its starlight. Frame times with it all, same machine: Low ~2 ms, Medium ~9 ms, High ~19 ms, Ultra ~40 ms.

- **Trick shots:** hard bounces off walls, bumpers, jumps, boost pads and warps build a combo while your ball rolls, and mixing them multiplies it. It only counts if the ball drops (long bombs, holes-in-one and rattled-in putts add more), and pays up to 30 bonus coins with the run's rewards. The best one of the game earns the *Showboat* award.
- **Par & strokes:** water and out-of-bounds cost +1 and reset you to your last spot; the stroke limit is par + 6.
- **Stars per course:** finish it · team score at or under par · find every gem and the golden ball.
- **Collectibles:** coins respawn every run; gems, golden balls and crates are remembered per profile. Pickups are shared: anything a teammate grabs counts for everyone.
- **Modes:** Solo, **Planet Hopper** (roguelike, see below), **Co-op Relay** (one ball, take turns), **Co-op Parallel** (everyone plays at once, ghost balls, team total), **Casual Versus**, plus **Chaos mode** (balls collide once they are clear of the tee) and the **Daily Challenge** (seeded hole, server leaderboard).
- **Progression:** XP and levels, coins, a shop and locker (balls, trails, putters, hats, victory animations, hole-in-one effects, and v1.12 **stickers** for your ball from cases), 36 achievements, worlds unlocked by level _or_ stars.
- **Save files:** Settings → General → **Export save** writes your progress to a file, and **Merge saves** adds a file from another computer to the save you have. Unlocks and best scores are kept from both; coins and stardust use the larger totals, not the sum.
- **v1.12 extras:** **stat awards** on every results screen (Ace, Long Bomb, Birdie Machine, Bank Robber, Coin Magnet, Mr. Steady, Big Hitter, Soft Touch, Splash Zone, Treasure Hunter, Scenic Route: up to six, to whoever earned them); **hole-in-one replays** of your own aces (only a true ace, one putt struck, not a bank-shot refund down to 1), letterboxed with a chase camera, skippable with any key or tap; **📸 Photo mode** (P, or from the pause menu): the HUD hides, a solo game freezes, the camera orbits freely, with seven filters, an optional instant-photo frame and caption, and **Snap** saves a PNG (or opens the share sheet on phones); **HUD size** (70–140%) in Settings → Accessibility.

## Planet Hopper (roguelike mode, solo or co-op)

Main menu → **🪐 Planet Hopper** opens **the Clubhouse**, the hub between runs. For co-op, host a game and pick *Planet Hopper* in the lobby (up to 6 players).

- **A run** crosses 4 planets (Meadow first, Space last, two of Candy/Frozen/Clockwork in between): 3 procedurally generated holes, then a **boss hole**, then a **Wishing Green** rest stop. That makes 19 stages. Holes are built to flow: most corners sweep round in curves, courses step up and down between tiers, and the difficulty comes as much from skilled shots as from obstacles. Holes get longer, narrower, busier and wilder the deeper you go, and par tightens as the run goes on, so the last planets are the hardest, with spinners, sliding gates, windmills, water beside open edges, ice, conveyors and each planet's signature hazards (kept well spaced, never stacked on top of each other).
- **Course design** (v1.8.5, inspired by classic party mini golf): every hole has a feature you can see from the tee, and water is the signature hazard. **Island greens** put the cup on an island in a pond, reached over a bridge (or two); **lakesides** open one edge of the fairway onto a wide lake; **brooks** wander off into the landscape; **scenic ponds** sit beside the course. Greens are wider, holes a little shorter, more corners sweep round in curves, many holes start on a **raised tee** that rolls down onto the course, plain finishes open into a wide **arrival green** round the cup, and **sloping greens** tilt to one side so putts break. Ramps, humps, dips and terraces are smooth eased curves, so a rolling ball no longer hops at the top or thuds at the bottom.
- **Set pieces:** **corkscrews** that wind round a tower down to a lower tier (twice round, late in the run), twisting **slides** and steep fast **chutes**, **loop-the-loops**, covered **tunnels**, **ledge drops**, **leaps** onto a higher ledge (off a kicker ramp, or a **spring pad**: too soft and you splash, too hard and you smack the ledge), kicker-ramp **jumps** over water, ramps, humps, dips and terraces, a **brook** you cross on narrow bridges, a **pond** in a wide green (go round, or brave the plank), **split lanes**, a boulder **plaza**, low **bumps** in the green (roll round them, or take the short line over the top), and a hidden **wormhole**. Some holes have a **forked fairway** whose lanes swoop apart round a lagoon and back together (one steady, one quick but risky: a narrow bridge, a jump, speed pads or ice along the water, machinery).
- **No two runs alike** (v1.22): 14 big set-piece holes (volcano, castle, pinball table, hedge maze, half pipe...), twelve families of curving holes drawn from scratch each time, and the holes with personalities below are dealt like cards, so a run does not repeat a layout.
- The other holes each have a **personality** (Classic, Fork, Switchback, Long Drive, Summit, Waterworks, Gauntlet, Funhouse, Skyway, Rolling Hills, and Thrill Ride rollercoasters on the last planets), so neighbouring holes play differently. Each **boss** has its planet's set piece and heaviest machinery, with a stingier par.
- **Hearts** are the team's shared life. Each player's result moves them: birdie +1, ace +2, bogey −1 … picked up −3. A teammate's birdie covers your bogey. At 0 hearts the run ends. The pool scales with team size so runs are about as hard solo as in a group: 3 hearts solo, 6 for two, 12 for three, 16 / 22 / 27 for four to six (Picnics and Second Wind scale too). It is tuned so an average team finishes roughly a third of its runs.
- **Forks:** after each hole you choose (or vote on, in co-op) the next hole. Every route shows its **reward** (Picnic heal, Stardust, Trinket, Vitality, Mystery Box), its par, and its **omen**: Gale wind, Slick Greens, Heavy Ball, Tiny Cup, Fog Bank, Moon Gravity or Short Fuse. Votes auto-resolve after 25 s; ties go to the earliest vote. With three or more players, as soon as a strict majority of the connected players is on one option the countdown drops to 5 s (*Majority reached, deciding in 5s*); it is never put back up, and the others can still change their minds until it runs out.
- **Trinkets** last the whole run, for example Magnet Cup, Power Glove, Mulligan Moth, Gimme Clover, Bank Shot Badge, Bogey Shield and Birdie Feeder (18 regular ones and 4 cursed since v1.12). Bosses and trinket routes let you pick 1 of 3. Rare trinkets (Gimme Clover, Bank Shot Badge, Bogey Shield) turn up a quarter as often as the others. Drafts also offer **level-ups** of trinkets you already have, each level rarer than the last (Lv1 → Lv3, e.g. Magnet Cup 35% → 50% → 65% wider cups; Storm Compass Lv3 cancels omens). Levels only last for the run.
- **More trinkets** (v1.12, 22 in all): Piggy Bank (more shop coins), Boss Crown (bosses heal and pay more), Hot Streak (two par-or-better holes in a row heal), Hourglass (rest stops heal more), Laser Sight (a longer aim preview with extra bounces) and Lucky Charm (cases turn up more often).
- **Cursed trinkets** (v1.12) turn up now and then in drafts with a purple *CURSED* tag: a big upside with a catch, one level only. **Jittery Glove** +30% power but every putt wobbles a little; **Glass Cannon** double stardust but −2 max hearts; **Greedy Gremlin** +2 shop coins per coin but over-par holes cost an extra heart; **Haunted Lantern** 40% wider cups but fog on every hole. Sell one at a rest stop to be rid of it.
- **Combos** (v1.12): owning both trinkets of a pair unlocks a bonus, shown as a glowing chip on the run bar (and hinted on draft cards): **Homing Putts** (Magnet Cup + Storm Compass: rolling balls curve towards the cup), **Steady Hands** (Power Glove + Laser Sight: no wind, no curse wobble), **Fortress** (Bogey Shield + Iron Heart: +2 max hearts, one more block), **Trick Shot** (Bank Shot Badge + Gimme Clover: a bank shot heals), **Jackpot** (Stardust Pouch + Piggy Bank: coins worth more of both), **Bird Bath** (Birdie Feeder + Hot Streak: +4 stardust per birdie).
- **Shop coins and the rest-stop shop** (v1.12): coins picked up in a run are also the team's **shop coins** (🪙 on the run bar). At every Wishing Green, **🛒 Shop** sells one-time powerups: Heart Snack (heal 2), Big Cup (next cup 50% wider), Fair Weather (no omen on the next hole), Extra Time (+3 stroke limit), Bubble (the next hole can't cost hearts) and Lucky Die (+1 reroll). You can also **sell trinkets** for coins (more for rares and higher levels; curses sell for scraps). The end-of-run summary shows the coins picked up, spent and left, and what was bought.
- **Prestige** (v1.12): beat the last boss and the team chooses (votes, in co-op) to **cash out** with the win or **go round again**: another 19 stages, a little harder each lap (tougher holes sooner, slightly smaller cups, more omens) but richer (more cases, more shop coins, more rare trinkets, bigger boss rewards), with hearts and trinkets carried over and +2 hearts. Keep going lap after lap until the run is lost; every lap completed counts as a win and pays its bonus.
- **Wishing Green** (rest stop): no hearts at stake and +1 heart on arrival. Putt into the labelled crate holding the reward you want; sinking the cup instead takes a small stardust tip.
- **The Clubhouse:** stardust from every run, won or lost, is banked there and spent on permanent upgrades (extra hearts, Second Wind, rerolls, wider trinket drafts, more stardust, a third route at forks). Trinkets you have found become **keepsakes**: equip one to start runs with it. In co-op only the **host's** keepsake and upgrades apply (v1.12: everyone's keepsakes stacking up made big teams far too strong).

`npx tsx scripts/validate-hopper.ts [seeds]` generates whole runs and proves every stage is completable with the solver.
`scripts/validate-bosses.ts [world]` does the same for the boss arenas, `scripts/validate-wrong.ts` for the Wrong Golf holes.

## Scripts

| Command                                                 | What it does                                                                                              |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                           | client + server with hot reload                                                                           |
| `npm test`                                              | Vitest: physics, rules, progression, protocol, course data, lobby/room integration, latency interpolation |
| `npm run validate:courses [-- courseId [hole]]`         | headless solver proves every hole is completable and reports strokes vs par                               |
| `npm run typecheck` / `npm run lint` / `npm run format` | strict TS, ESLint, Prettier                                                                               |
| `npm run build` then `npm start`                        | production bundle; one Node process serves the client and the WebSocket on `PORT` (default 8787)          |

**Dev URL flags:** `?course=candy&hole=4` jumps straight into a hole · `?hopStage=12&seed=31&omen=fog` previews one generated Planet Hopper stage · `?lag=150&jitter=30&loss=0.05` simulates a bad network · `?profile=x` uses a separate local profile · `?server=ws://host:port/ws` points at another server. Press **\`** in game for the debug overlay (FPS, draw calls, physics/net stats, collider wireframes, click-to-teleport, reload hole).

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full picture and [docs/PROGRESS.md](docs/PROGRESS.md) for decisions, tuning notes and known issues.

```
shared/   types, config (all balance numbers), course schema + data, Rapier Simulation, Match rules,
          protocol (zod), progression, achievements, cosmetics, daily generator, solver
server/   ws server: Lobby (routing, rate limits, reconnect tokens) + Room (60 Hz authoritative Match)
client/   Game state machine, Session (Local | Remote), rendering, input, UI, audio, profile store
```

The key idea: **the same `Match` + `Simulation` code runs in the browser for solo play and on the server for online play.** The `Playing` scene only talks to a `Session` interface, so rendering, HUD and input are identical in both cases. Online clients send intents (aim + power); the server simulates, validates and streams 20 Hz snapshots, which the client interpolates ~110 ms in the past. Moving machinery is a pure function of time, so it never needs to be streamed.

## Adding a course

1. Create `shared/src/courses/<world>.ts` exporting a `CourseInput` (copy `meadow.ts`). A hole is usually one `fairway(points)` — a centreline that becomes floors, ramps and mitred walls — plus extra `solids`, `zones`, `obstacles` and `collectibles`:

   ```ts
   makeHole({
     id: 'myworld-1',
     name: 'Hello Hole',
     par: 3,
     points: [
       [0, 0, 0],
       [8, 0, 0],
       [8, 0, 6],
     ], // tee ... cup (y = floor height)
     zones: [zone('sand', 8, 3, 2, 1.5, 0)],
     obstacles: [
       {
         type: 'spinner',
         id: 's',
         pos: [4, 0, 0],
         length: 2.2,
         arms: 2,
         speed: 1,
         height: 0.3,
         thickness: 0.18,
         phase: 0,
       },
     ],
     collectibles: [
       ...coinLine('myworld-1', [2, 0, 0], [6, 0, 0], 3),
       item('myworld-1', 'gem', 8.8, 0, -0.8),
     ],
     tip: 'Shown on the HUD when the hole starts.',
   });
   ```

   Rules of thumb: after a turn keep at least half the fairway width flat before a ramp; use `room()` for open areas with entrances; `openStart` / `openEnd` / `noFloor` / `openLeft` / `openRight` make gaps for jumps, water and rail-less edges.

2. Register it in `shared/src/courses/index.ts` and add a gate in `WORLD_GATES` (`shared/src/config.ts`).
3. Run `npm run validate:courses -- <id>` and `npm test`. Any JSON file that parses with `CourseSchema` works too.

## Adding an obstacle

1. Add a variant to `ObstacleSchema` (`shared/src/schema.ts`).
2. In `shared/src/sim/obstacles.ts`, return its static `obstacleSolids`, its moving `kinematicParts`, and its `obstaclePose(o, t)` (pose as a pure function of time).
3. Any special behaviour (like bumpers' kick or teleporters) goes in `Simulation.preStep`/`postStep`; emit a `SimEvent` for feedback.
4. Give it a look in `client/src/rendering/CourseView.ts` (`addObstacle`) and add a sound/particles case in `PlayScene.onMatchEvent`.
5. Add the event type to `MatchEventSchema` in `protocol.ts` if you added one, and write a test in `shared/test/sim.test.ts`.

## Downloadable apps (Mac, Windows, iPhone)

**Download builds** from the [Releases page](https://github.com/MaybeRaph/putt-putt-planet/releases): the newest release is at the top.

### Previous builds

| Version | What changed | Download |
| ------- | ------------ | -------- |
| v1.18.1 | Cases open with a much bigger show and their own music, and always stop right on the edge of a rarer skin. Full power no longer needs the mouse to leave the window. The Fog Bank curse hides trees and rocks again instead of showing their outlines. Smoother frame rates | [v1.18.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.18.1) |
| v1.20.1 | **Classical soundtrack:** every world now plays a real orchestra or piano recording, looping seamlessly: Vivaldi's *Spring* (Sunny Meadow), his Concerto for 2 Mandolins (Candy Canyon) and *Winter* (Frozen Lagoon), Beethoven's *Eroica* Scherzo (Clockwork Factory), Debussy's *Clair de lune* (Space Station) and Satie's *Gymnopédie No. 1* (Sakura Valley). All public domain recordings. Plays with v1.20.0 | [v1.20.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.20.1) |
| v2.0.0-beta.2 | **Test version: a new look, boss fights and cards.** Trees, plants, machines, landmarks and cliffs are new Blender models with real wood, ice, brick and metal, and the older ball skins are remade. Planet Hopper gets a boss with three locks on every planet, Club Cards, crew roles, storm levels, Wrong Golf holes and a Daily Run. The Lagoon and Temple Cases are open, and both planets have classical music. A pre-release: v1.22.0 stays the normal download | [v2.0.0-beta.2](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v2.0.0-beta.2) |
| v2.0.0-beta.1 | **Test version: join with one code.** The host presses *Host a game* and reads out one 6-letter code; up to 5 friends type it and are in, also in the middle of a game. No more reply codes (they stay as a backup). Networks that block direct links can't join yet | [v2.0.0-beta.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v2.0.0-beta.1) |
| v1.22.0 | **Planet Hopper stops repeating itself.** Eight new big holes (pinball table, hedge maze, half pipe, peg board, punchbowl, switchbacks, corner cushions, three roads) and twelve families of curving holes drawn afresh every time. A run no longer gives you the same layout twice. Darker Lagoon nights with a huge moon. Everyone in a room needs v1.22.0 | [v1.22.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.22.0) |
| v1.21.0 | **Two new worlds in Planet Hopper: Lagoon Isles and Sky Temple.** Putt on a sandy islet in a turquoise lagoon, with palms, a village on stilts and a kraken round the boss hole, or on a cliff top over a sea of clouds, with moon gates, floating rocks and a great temple. They turn up in Planet Hopper runs only; their map courses and cases come later. Everyone in a room needs v1.21.0 | [v1.21.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.21.0) |
| v1.20.5 | **Golden Putter remodel:** the Golden Putter is now a gold-plated milled blade with a plumber's neck, an engraved back pad and real polished-gold reflections. Plays with v1.20.0 to v1.20.4 | [v1.20.5](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.20.5) |
| v1.20.4 | **Ice Pick remodel:** the Ice Pick is now a frozen ice-climbing tool with a serrated pick, icicles and an S-curved icy shaft. Also fixes the game turning blue after clicking fast (opening cases). Plays with v1.20.0 to v1.20.3 | [v1.20.4](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.20.4) |
| v1.20.3 | **Tesla Coil and Hedge Trimmer:** both putters get their own 3D models. The Tesla Coil throws electric arcs that react to your swing. Plays with v1.20.0 to v1.20.2 | [v1.20.3](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.20.3) |
| v1.20.2 | **Star Saber builder:** build your own saber in the Locker. Pick a hilt (Ranger, Duelist, Relic, Heavy or the Original), a single, twin or cross-guard blade, a silver, gold, black or copper finish and the blade color. New hilts have brushed metal, rubber and leather textures, and every blade keeps the original glow. Your build is shown to other players. Plays with v1.20.0 and v1.20.1, which show the stock saber | [v1.20.2](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.20.2) |
| v1.20.0 | **New putter models:** Driftwood, Hockey Stick, Candy Cane, Retro Rocket, Lawn Flamingo, Croquet Mallet, Lollipop, Ice Pick, Big Wrench, Bamboo Cane and Star Saber (pick from 6 blade colours) get their own 3D models. **Invite from the pause menu:** the room code is now in the pause menu, so friends can join a game that has already started | [v1.20.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.20.0) |
| v1.19.3 | **Join a game that has started:** type the invite code and drop straight into a co-op Planet Hopper run (or any multiplayer game) that is already going. You start on the hole in play. Only the host needs v1.19.3 | [v1.19.3](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.19.3) |
| v1.19.2 | **New putters** — three Blender models with connected shafts, metal finishes and updated locker previews. Existing unlocks carry over. | [v1.19.2](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.19.2) |
| v1.19.1 | **Trick shots:** banks, bumpers, jumps, boosts and warps build a combo shown in a slim pill while your ball rolls; it pays up to 30 bonus coins if the putt drops, and the best one of the game wins the new *Showboat* award. The end-of-game rewards screen is compact (XP and coins side by side, no long scroll). Plays with v1.19.0 | [v1.19.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.19.1) |
| v1.19.0 | Cases open in 3D: a detailed case drops in, strains, snaps its latches and throws its lid open before the roll, and the cases menu shows the same model. Planet Hopper route cards show each hole as a miniature diorama, and trinket picks are collectible cards. Every prestige lap is harder than the last, prestiging trades a few trinkets for bigger rewards, and prestige banners (Bronze to Celestial) show on your name. Fewer trinket routes. Meadow has a new song and its guitar is back in tune. Needs everyone on 1.19 to play together | [v1.19.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.19.0) |
| v1.18.0 | **Sakura Valley**, a new world: nine holes among cherry blossom, torii gates and paper lanterns, Planet Hopper stages and the Sakura Case. A new look everywhere: golden-hour light with sunbeams, moonlit nights, a new sky with real clouds, new grass and ponds, and a **Cinematic** graphics setting. Everyone needs v1.18 to play together | [v1.18.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.18.0) |
| v1.17.1 | Move your progress between computers: Settings → General has **Export save** and **Merge saves**, which keeps the skins, unlocks and best scores of both saves. Fixes Settings being squashed on phones. Works with v1.17.0 players | [v1.17.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.17.1) |
| v1.17.0 | Planet Hopper prestige is far harder: tough holes from the first stage, faster and extra moving hazards, smaller cups, an omen on every golf hole and stricter scoring. The doors of a fork and neighbouring holes get different landmark holes. The aim preview now follows the ball's real path (banks, slopes, sand and wind). Rest stops have a shop stall you park at to shop, and things you can sell are shown in red. Everyone needs v1.17 to play together | [v1.17.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.17.0) |
| v1.16.0 | A big course update. Planet Hopper gets six landmark holes (volcano, stepping falls, lighthouse, pipe drop, castle and footbridge) with more than one way to play, and flowing, banked generated holes. Sunny Meadow is rebuilt. New obstacles (swinging hammers, rolling balls, floor magnets), 14 other holes reworked, a new windmill, new main menu models, and fixes for flickering and overlapping pieces. Everyone needs v1.16 to play together | [v1.16.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.16.0) |
| v1.15.1 | Fixes a brief dark flicker every few seconds, in the menu background and on the course, when the far tree shadows were redrawn. Works with v1.15, v1.14, v1.13 and v1.12 players | [v1.15.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.15.1) |
| v1.15.0 | Prettier courses: short real grass on every green with tracks behind the rolling ball, a proper cup with a white rim, new sand bunkers, caramel traps and ice, a new flag showing the hole number, chunky glossy coins and gems, and a golf ball with real, evenly spread dimples. Far-off trees now cast shadows too. Smoother play: no more hitches when the first shot is hit, and a VSync setting (Full or Half rate) for even frame pacing. Works with v1.14, v1.13 and v1.12 players | [v1.15.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.15.0) |
| v1.14.0 | Every screen redesigned in the toybox style: a shared top bar with tabs, your coins, stardust and level, button prompts and full keyboard and gamepad control, a Locker with a big display stand, Settings with tabs and help, and a new Pause, Map, Friends, Cases, Collection, Profile, Results, lobby, Daily Challenge and Clubhouse. The main menu island and the results podium are now lush floating islands with thick grass, flowers and vines. On the course: soft shade where things meet the ground, cloud shadows drifting across the hole (with the moving sun on) and gusts of wind rolling through the grass. Works with v1.13 and v1.12 players | [v1.14.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.14.0) |
| v1.13.0 | Graphics: every planet has its own grass and ground (pink in the canyon, frosted in the lagoon, brass in the factory, glowing violet in space), new rails and corner posts, mown turf that shows the slopes, clearer water and flags, and polished balls and putters. Much faster: leaner screen effects, no ambient occlusion, and a lighter menu backdrop. The main menu is now the island itself: click a place on it to go there. An in-world HUD (tee sign, tag by your ball, wind you can see, paper scorecard; **H** swaps back). A practice green while the lobby waits, where sinking a putt readies you up. A results podium with everyone's ball and hat. Chaos mode: nobody can be hit near the tee. A tied versus game now names every winner, and a missed hole no longer counts as zero strokes. Works with v1.12 players (the practice green needs both on v1.13; the safe tee needs the host on it) | [v1.13.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.13.0) |
| v1.12.1 | Connection fixes: a guest in Planet Hopper no longer freezes when the scorecard for a new hole arrives late; balls and moving parts no longer jump backwards after the connection stalls; an error in one frame no longer stops the game; the host stops re-dialling friends who have left. Works with v1.12.0 players | [v1.12.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.12.1) |
| v1.12.0 | Planet Hopper: 6 new trinkets, cursed trinkets, trinket combos, a rest-stop shop with one-time powerups and trinket selling (paid with the coins you pick up in the run), and **prestige**: after the last boss, go round again for another 19 harder, richer stages, as many laps as you can survive. Only the host's keepsake joins co-op runs. Cases turn up on 1 in 13 holes (was 1 in 20). Ball stickers (paper, holo and gold) in every case. Stat awards at the end of every game, hole-in-one replays, photo mode, and a HUD size setting | [v1.12.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.12.0) |
| v1.11.0 | Cases: Planet Hopper holes now and then hide a case (about one in 20 holes, so roughly one a run) somewhere off the beaten line, and whoever reaches it gets one for everyone in the run. One case per planet, Meadow (Common) to Space (Mythic); open them with keys bought with stardust (100 to 600) in the new Cases screen, with a rolling reel that lands on your drop. Each case holds 8 skins found nowhere else, from Common to Mythic (0.4–0.7%), the Mythic ones with an animated holographic shell, aura, orbiting sparks, a ground shockwave and a stardust wake. Stardust now shows next to your coins everywhere. Right click while aiming cancels the shot; the title sits right above the main-menu buttons | [v1.11.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.11.0) |
| v1.10.0 | UI visual overhaul: a chunky, playful look for every menu and the HUD (new display font, outlined sticker-style buttons and panels, candy colours, bouncy motion); your own ball, hat and putter in 3D on the main menu (tap it, drag to spin it); Play Solo is now a world map of islands with each hole as a stepping stone, locks and stars | [v1.10.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.10.0) |
| v1.9.0 | Funnels that spin the ball round and drop it to the green below; wormholes that warp to the green are now tiny and need a slow ball, easy ones only skip ahead; switch who you watch once you're in (F); Chaos mode in Planet Hopper; fewer trinket level-ups; harder runs for solo and duo, and a boss nobody holes ends the run; trees fade when they block your view; scenery no longer overlaps or pokes through the course; faster corkscrews; smooth bumps; no more hitch in the hole intro | [v1.9.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.9.0) |
| v1.8.8 | Direct games survive a dropped connection: when the route between two players dies after connecting (a router or VPN dropping it), both sides now re-establish it, and a guest whose host has gone quiet is told so instead of sitting in a lobby where Ready, new players and the match start never arrive (after a minute with nothing, back to the menu with advice). The desktop app keeps a log at `%APPDATA%\Putt-Putt Planet\logs\game.log` | [v1.8.8](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.8.8) |
| v1.8.7 | Smooth hole-intro camera: the flyover glides along a smoothed line instead of swinging at every corner and corkscrew (same pace and length) | [v1.8.7](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.8.7) |
| v1.8.5 | Course design and water overhaul: natural ponds instead of floating water rectangles (merged rounded shores, shallows, foam, pebbly rims, earth banks, reeds, lily pads, floes), island-green finales, lakeside fairways, wandering brooks and scenic ponds on almost every Planet Hopper hole, wider greens, raised tees, arrival greens, sloping greens that make putts break, smooth eased ramps (far fewer hops), and a smoother splash reset | [v1.8.5](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.8.5) |
| v1.8.2 | Golden-hour lighting: low warm sun and long shadows, cool shade, warm atmospheric haze, volumetric light shafts through the trees (Medium and up), backlit glowing grass and leaves, sunset skies (rosy clouds, pink horizon band), a cinematic colour grade, and a slowly moving sun (**Moving sun** setting) | [v1.8.2](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.8.2) |
| v1.8.1 | Graphics fixes: changing quality applies at once (mid-hole and behind the menus); clean tree and leaf edges (no more bright speckled rims); an **Anti-aliasing** setting (FXAA, MSAA 2x/4x/8x, SMAA); film grain no longer makes models flicker, and is about a third as strong at 100; fixed edges flickering on Low | [v1.8.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.8.1) |
| v1.8.0 | Graphics overhaul in a classic cartoon battle-royale style: stylised painted trees, pines, bushes, ferns, flowers and cliff rocks (CC0 models) tinted per world with wind sway; painted skies with lit cumulus, cirrus, sun halos, a candy rainbow, frozen auroras, a golden-hour Clockwork sky and space nebulae; reflective stylised water; smooth painted terrain with hazy blue distance; a film grain slider (off by default); retuned presets (Low keeps the classic look; High is faster than before) | shipped in [v1.8.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.8.1) |
| v1.7.2 | Fix for guests on Windows 11 who could not ready up: their first messages to a direct-game host could arrive before the host was listening, so the host never learned who they were and ignored everything after (Ready included). The host now listens from the start and the guest re-introduces itself if needed; Ready retries until the host confirms. New **Force start** button for the host. Long-time players are no longer disconnected on joining (profile size limit 4 KB to 256 KB) | [v1.7.2](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.7.2) |
| v1.7.1 | Fix for a ledge you could putt straight through: on Planet Hopper drops (and spring-pad and kicker leaps) the earth face under the upper green was only drawn, so a ball putted back at it rolled in underneath and dropped out of bounds; it is solid now. Bumps in the green now collide exactly where they are drawn. Slick Greens grip another 20% (a putt slides about 30% less far than on ice). A **Quit to desktop** button in the main menu's bottom-right corner (desktop app). Every player's ping on the Tab scorecard online, plus a **Show ping** setting. The hole intro is now one slow pass: 2 s on the cup with the name and par, then a glide back over the whole course to the tee (6–14 s, any key or tap skips); no intro on Planet Hopper rest stops. Co-op votes with three or more players are decided 5 s after a majority agrees | [v1.7.1](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.7.1) |
| v1.7.0 | Shorter invite codes (about a quarter of the length, letters and digits only); fix for a player who couldn't ready up (the Ready button is now always on screen, and retried invites no longer fight each other); the loop-the-loop track no longer goes invisible; Slick Greens now freeze slopes too, in every sector, and slide about 20% less; a camera flyover with the hole's name and par at the start of every hole (any key or tap skips it); more varied scenery (rolling hills, ridges, ice shelves, mesas, dunes, craters, distant mountain layers); a host-only button to remove a player, in the lobby and mid-game; the game version on the main menu | [v1.7.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.7.0) |
| v1.6.0 | Polish and fixes: seamless curve and fork floors, tunnels kept clear of the course, grass right up to the rails, Slick Greens / Gimme Clover / spring pad fixes, harder late planets (≈ 1 in 3 runs won), double corkscrews, steep chutes, bumps, new hole types, see-through camera, putter styles and a real putter sound, faster loading | [v1.6.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.6.0) |
| v1.5.0 | Corkscrews, slides, loop-the-loops, tunnels, ledge drops, leaps and spring pads; curved forks and flowing corners; less obstacle clutter; hearts scaled to team size | [v1.5.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.5.0) |
| v1.4.0 | Hole personalities, forked fairways round lagoons, brooks and ponds, more elevation, tougher bosses, rarer trinket levels, Ultra graphics, lower memory use | [v1.4.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.4.0) |
| v1.3.0 | Curves, ramps, jumps, split lanes, trinket levels, Windows fullscreen, fixes | [v1.3.0](https://github.com/MaybeRaph/putt-putt-planet/releases/tag/v1.3.0) |

**Building them yourself:**

```bash
npm run desktop:mac
```

```bash
npm run desktop:win
```

Outputs land in `desktop/release/`: `Putt-Putt-Planet-<version>-mac.dmg` (universal: Apple Silicon + Intel), a `.zip` of the `.app`, `Putt-Putt-Planet-<version>-Setup.exe` (Windows installer with Start-menu/desktop shortcuts) and a portable Windows `.zip`. The Windows build can be made on a Mac, including Apple Silicon without Rosetta: exe re-signing is off (no Wine) and the config opts into electron-builder's unified NSIS toolset (`toolsets.nsis: 1.2.1`), which has a native arm64 compiler.

**Signing:** the Mac app is ad-hoc signed and the Windows installer is unsigned, so on first launch macOS says it's from an unidentified developer (right-click the app → **Open**) and Windows SmartScreen shows **More info → Run anyway**. For friction-free public downloads you need an Apple Developer ID ($99/yr) with notarization and a Windows code-signing certificate; electron-builder picks them up via `CSC_LINK`/`CSC_KEY_PASSWORD` and `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/`APPLE_TEAM_ID`.

**iPhone** (Capacitor, project in `mobile/ios`):

```bash
npm run build:app && npm run sync -w mobile && npm run open -w mobile
```

In Xcode: select the **App** target → *Signing & Capabilities* → choose your Team (a free Apple ID works for your own phone), plug in your iPhone, pick it as the destination and press **Run**. Requires iOS 16.4+. To share with friends' iPhones you need the paid Apple Developer Program and TestFlight (Product → Archive → Distribute App). `npm run build:sim -w mobile` compiles a Simulator build without signing.

Packaged apps have no online server built in unless you set `VITE_SERVER_URL=wss://your-server/ws` when running `npm run build:app`; direct and local-network play work regardless.

## Credits

- Scenery trees, plants and rocks: [Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html) by Quaternius, CC0 (public domain). `npx tsx scripts/build-nature.ts <unzipped pack>` rebuilds `client/src/assets/nature.glb` from the free Standard pack (picks the models, bakes the canopy shading, shrinks textures to WebP, compresses the meshes).
- Music: public domain recordings from Wikimedia Commons, listed in `client/src/audio/classical.ts`. Lagoon: [Hebrides overture](https://commons.wikimedia.org/wiki/File:Mendelssohn_-_Hebrides_Overture_Fingal%27s_Cave.ogg); Temple: [Morning Mood](https://commons.wikimedia.org/wiki/File:Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_I._Morning_Mood_(Musopen_Symphony).flac), both by the Musopen Symphony.
- Fonts: [Baloo 2](https://fonts.google.com/specimen/Baloo+2) and [Lilita One](https://fonts.google.com/specimen/Lilita+One), SIL Open Font License 1.1, bundled from `@fontsource`.
- Putter strike: "putt.wav" by [170129 on freesound.org](https://freesound.org/people/170129/sounds/408260/), CC0 (public domain).

## Deployment

The production build is one self-contained server bundle (`server/dist/server.js`, no `node_modules` needed) plus the static client (`client/dist`).

**Docker**

```bash
docker build -t putt-putt-planet .
```

```bash
docker run -p 8080:8080 -v ppp-data:/data putt-putt-planet
```

**Bare Node:** `npm ci && npm run build`, then run `PORT=8080 DATA_DIR=/var/lib/ppp node server/dist/server.js` behind any reverse proxy that forwards WebSocket upgrades on `/ws` (nginx: `proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";`).

**Split hosting:** serve `client/dist` from any static host/CDN, run the server elsewhere, and build the client with `VITE_SERVER_URL=wss://game.example.com/ws`.

| Env var      | Default       |                                                                  |
| ------------ | ------------- | ---------------------------------------------------------------- |
| `PORT`       | 8787          | HTTP + WebSocket port                                            |
| `DATA_DIR`   | `server/data` | JSON store (profiles, daily leaderboard) — mount a volume        |
| `STATIC_DIR` | `client/dist` | static client to serve (if present)                              |
| `DEV`        | unset         | `1` enables debug-only messages (teleport) — never in production |

Rooms are in memory, so run a single instance (or add sticky sessions) and expect rooms to close on redeploy. Profiles survive restarts.
