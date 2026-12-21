# Lagoon Case and Temple Case

Both cases are live since V2.0: name, emblem, price, odds, the 3D shell with its own fittings
(`client/src/ui/caseTrim.ts`) and all of their skins. This is what each skin is and where it comes from.

## Lagoon Case 🏝️ (epic, key 300 stardust)

| Rarity    | Type    | Name         | Id                | Look                                                            |
| --------- | ------- | ------------ | ----------------- | --------------------------------------------------------------- |
| Common    | Ball    | Coconut      | `ball.coconut`    | Hairy brown husk, three dark eyes, a cracked white rim          |
| Common    | Ball    | Starfish     | `ball.starfish`   | One big orange starfish hugging a sandy ball, rows of dots      |
| Common    | Trail   | Sea Foam     | `trail.seafoam`   | White bubbles and a thin line of wash                           |
| Rare      | Ball    | Coral Reef   | `ball.reef`       | Branching pink and orange coral on turquoise, tiny fish         |
| Rare      | Putter  | Canoe Paddle | `putter.paddle`   | Carved wooden paddle, rope-wrapped shaft, painted blade         |
| Epic      | Ball    | Jellyfish    | `ball.jellyfish`  | Glowing cyan bell with violet tentacles drifting round the ball |
| Legendary | Ball    | Black Pearl  | `ball.pearl`      | Deep grey pearl with a green and pink sheen                     |
| Mythic    | Ball    | Leviathan    | `ball.leviathan`  | Dark teal scales, glowing seams, one slow golden eye            |
| Common    | Sticker | ALOHA        | `sticker.aloha`   | Paper                                                           |
| Rare      | Sticker | Sea Turtle   | `sticker.turtle`  | Holo                                                            |
| Epic      | Sticker | Octopus      | `sticker.octopus` | Gold foil                                                       |

## Temple Case 🏯 (legendary, key 450 stardust)

| Rarity    | Type    | Name          | Id               | Look                                                     |
| --------- | ------- | ------------- | ---------------- | -------------------------------------------------------- |
| Common    | Ball    | Jade          | `ball.jade`      | Polished green stone with pale veins                     |
| Common    | Ball    | Mosaic        | `ball.mosaic`    | Small cream and teal tiles with sandy grout              |
| Common    | Trail   | Incense       | `trail.incense`  | Thin curling smoke, a few embers                         |
| Rare      | Ball    | Mandala       | `ball.mandala`   | Violet and gold rings of petals from each pole           |
| Rare      | Putter  | Gong Mallet   | `putter.gong`    | Red lacquered shaft, padded head, gold bands, a tassel   |
| Epic      | Ball    | Sunstone      | `ball.sunstone`  | Carved sun calendar, lit orange from inside              |
| Legendary | Ball    | Temple Bronze | `ball.bronze`    | Old cast bronze, raised pattern, green in the hollows    |
| Mythic    | Ball    | Sky Dragon    | `ball.skydragon` | Blue and gold dragon wound round the ball, moving clouds |
| Common    | Sticker | CALM          | `sticker.calm`   | Paper                                                    |
| Rare      | Sticker | Wise Owl      | `sticker.owl`    | Holo                                                     |
| Epic      | Sticker | Dragon        | `sticker.dragon` | Gold foil                                                |

## Where they come from

- **Balls** are baked by `scripts/art/case_skins.py` (runs in Blender, a few seconds each) into
  `client/src/assets/skins/`: paint, relief, polish and glow, worked out on the ball itself, so there are no
  seams. `client/src/rendering/caseSkins.ts` puts them on a ball and adds what moves: the Jellyfish's
  tentacles sway, the Leviathan's eye looks round and blinks, the Sky Dragon glides against its clouds.

  ```bash
  blender --background --python scripts/art/case_skins.py -- jade bronze
  blender --background --python scripts/art/dragon.py
  ```

- **Putters:** `client/src/rendering/CasePutters.ts`. **Trails:** `client/src/rendering/caseTrails.ts`.
- **Stickers** are made from the skin's `glyph` and `finish` (`client/src/rendering/stickers.ts`).
- **Pictures in the menus:** `<name>.thumb.webp` beside the rest. The bake makes them for most balls; the
  Leviathan, Sky Dragon, Canoe Paddle and Gong Mallet were photographed in the game.
- Looks only: no skin changes how the ball plays, and its body stays a ball of the same size.

## A new case

1. Its skins in `shared/src/cosmetics.ts`, a name in `SkinPattern` and a line in `LOOKS` (`caseSkins.ts`).
2. Until it is ready, its id goes on `UNFINISHED_CASES` in `shared/src/config.ts`: players see none of it.
3. Taking it off that list needs a new `CONTENT_VERSION`, because the cases hidden in Planet Hopper change.
4. Run `npx vitest run shared/test/v111.test.ts`.
