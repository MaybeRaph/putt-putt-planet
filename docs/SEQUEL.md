# Putt-Putt Planet 2: the look and the plan

**Every hole is a postcard.** A toy-sized ball on a beautifully made miniature course, standing in
a huge, painterly world. Two styles on purpose, agreed with Lucas (2026-12-14):

- **Near (0 to 8 m): a real miniature.** Looks handmade and photographed up close: felt and moss
  with fibres, oiled wood with grain and bevelled edges, stone with chips, brass that reflects,
  soft background blur, tiny contact shadows. Nothing near the ball may look like a plain box.
- **Far (8 m to the horizon): painterly and epic.** Like Ghost of Tsushima and Sky: big simple
  shapes, clear silhouettes, layers of haze, one bold colour idea per place, moving air (petals,
  mist, cloud shadows, birds). Scale comes from tiny things in front of enormous ones.

What held version 1 back, and must not come back: a wall of trees round every hole, one yellow
haze over everything, grass made of big flat shards, water like painted cardboard, plain boxes.

## Composition (rules for every hole)

1. From the tee the player sees the green, the route and **one hero view** beyond it: a mountain,
   a peak in the sea, a pagoda, a sea of clouds. Keep a clear window to it along `VistaOpts.view`
   (a cone of about 35 degrees either side with nothing tall within 40 m).
2. Three depths: something small close by at the edges of the frame, the course, the far view.
3. Sky in the top 30 to 40% of the frame. The default camera already allows it (`CameraRig`).
4. Warm against cool: warm light, cool shade; one accent colour per world.
5. Readable first: the ball, the cup, the flag, hazards and the rails always stand out. The course
   is the brightest, cleanest thing in the picture.
6. Something always moves: water, petals, mist, birds, lanterns, trees.

## Places and what makes them beautiful

| World | Real places | Keys |
|---|---|---|
| **Sakura Valley** | Chureito Pagoda over Mt Fuji, Fushimi Inari's gates, Kawaguchi lake, Arashiyama | Blossom framing a snow cone across a still lake; vermilion gates and a five-storey pagoda; stone lanterns lit at dusk; petals in the air and drifted on the ground; koi in clear ponds |
| **Lagoon Isles** | Bora Bora (Otemanu), Phi Phi, El Nido, Maldives | Water in bands: white sand, mint, turquoise, deep blue; light rippling on the bottom; huge green peaks and limestone stacks; leaning palms; docks, rope, driftwood, outrigger boats |
| **Sky Temple** | Zhangjiajie, Huangshan's sea of clouds, Meteora, Angkor | Stone pillars standing in cloud; waterfalls that blow away to mist; pale stone, gold inlay and teal roofs; wind-bent pines; floating stones; prayer flags |

All three have a vista (`rendering/vistas/`). Lagoon Isles and Sky Temple are played in Planet Hopper
only so far (`HOPPER_WORLDS` in `config.ts`): their map islands, courses and case skins are still to
come (docs/CASES.md), so their holes hide a Meadow Case. `vistas/stage.ts` holds what a new world needs to set its
scenery out; `shared/src/hopper/{lagoon,temple}.ts` dress the Hopper holes. Preview one with
`?hopStage=2&seed=3&world=lagoon&mood=day`.

## Moods

`Hole.mood` (or `theme.mood`): `golden` (each world's own light), `dawn`, `day`, `dusk`, `night`,
`storm`. Looks only. `lookFor(theme)` in `lighting.ts` gives the light to draw with. Use three or
four of them across a world's nine holes, so a round feels like a day passing.

## Engine

- `rendering/scenePass.ts`: the solid scene, then a copy of its colour and depth, then
  **overlays** (`markOverlay`: water, cloud sea, mist) that can read that copy, then **late** things
  (`markLate`: splashes). `beforeScene` hooks draw small pictures of their own first.
- `rendering/vistas/`: each world's surroundings (`VISTAS[kit]`), see `VistaOpts` and `Vista`.
- `TIERS` in `Renderer.ts`: every knob per quality preset. **Cinematic** is new.
- Low must keep working on weak GPUs: no scene copy, no models, cheap shaders. Every feature reads
  its tier knob and has a plain fallback. Reduced motion and the moving-sun setting still apply.

### Budget

Cinematic has to hold **60 fps at 2560x1440 on an RTX 2060** (16 ms in all), Ultra about 12 ms, High
about 8 ms. The base picture at 2560x1440 measured 9 to 12 ms on Ultra before any of this.

| Part | Cinematic | Ultra |
|---|---|---|
| Ambient occlusion, depth of field, glow, grade | 2.5 ms | 1.5 ms |
| Sky and volumetric clouds | 1.5 ms | 0.8 ms |
| Grass and ground | no more than before | no more than before |
| Water, when it fills a third of the screen | 1.5 ms | 1.0 ms |
| One world's vista | 2 ms, under 250 draw calls | 1.5 ms |

### Looking at it

`npx vite client --port 5181 --strictPort`, then

    node scripts/shoot.mjs --base http://localhost:5181 --quality cinematic --out shots/a.png --wait 7 --perf 2 --url "/?course=sakura&hole=1&nointro"

Headless Chrome on the real GPU; prints console errors and frame times. `--eval` runs code first
(`game.scene.rig.yaw`, `.pitch`, `.dist` move the camera). `?hopStage=2&seed=3` shows a Planet Hopper
hole, `?backdrop=meadow:3` the menu. Other people's work runs on the same GPU, so compare timings
taken one right after the other, not with old ones.
