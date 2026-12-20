# Lagoon Case and Temple Case: skins to build

Both cases are ready: name, emblem, price, odds and the 3D shell with its own fittings
(`client/src/ui/caseTrim.ts`). What is missing is the art of their skins. Every skin below already has
a name, an id, a rarity and two colours in `shared/src/cosmetics.ts` (`caseSkins`, `caseStickers`);
its look there is a placeholder made of old patterns. Players see none of it yet.

## Lagoon Case 🏝️ (epic, key 300 stardust)

| Rarity | Type | Name | Id | Idea |
|---|---|---|---|---|
| Common | Ball | Coconut | `ball.coconut` | Hairy brown husk, three dark eyes, a cracked white rim |
| Common | Ball | Starfish | `ball.starfish` | One big orange starfish hugging a sandy ball, rows of dots |
| Common | Trail | Sea Foam | `trail.seafoam` | White bubbles and a thin line of wash |
| Rare | Ball | Coral Reef | `ball.reef` | Branching pink and orange coral on turquoise, tiny fish |
| Rare | Putter | Canoe Paddle | `putter.paddle` | Carved wooden paddle, rope-wrapped shaft, painted blade |
| Epic | Ball | Jellyfish | `ball.jellyfish` | Glowing cyan bell with violet tentacles drifting round the ball |
| Legendary | Ball | Black Pearl | `ball.pearl` | Deep grey pearl with a green and pink sheen |
| Mythic | Ball | Leviathan | `ball.leviathan` | Dark teal scales, glowing seams, one slow golden eye |
| Common | Sticker | ALOHA | `sticker.aloha` | Paper |
| Rare | Sticker | Sea Turtle | `sticker.turtle` | Holo |
| Epic | Sticker | Octopus | `sticker.octopus` | Gold foil |

## Temple Case 🏯 (legendary, key 450 stardust)

| Rarity | Type | Name | Id | Idea |
|---|---|---|---|---|
| Common | Ball | Jade | `ball.jade` | Polished green stone with pale veins |
| Common | Ball | Mosaic | `ball.mosaic` | Small cream and teal tiles with sandy grout |
| Common | Trail | Incense | `trail.incense` | Thin curling smoke, a few embers |
| Rare | Ball | Mandala | `ball.mandala` | Violet and gold rings of petals from each pole |
| Rare | Putter | Gong Mallet | `putter.gong` | Red lacquered shaft, padded head, gold bands, a tassel |
| Epic | Ball | Sunstone | `ball.sunstone` | Carved sun calendar, lit orange from inside |
| Legendary | Ball | Temple Bronze | `ball.bronze` | Old cast bronze, raised pattern, green in the hollows |
| Mythic | Ball | Sky Dragon | `ball.skydragon` | Blue and gold dragon wound round the ball, moving clouds |
| Common | Sticker | CALM | `sticker.calm` | Paper |
| Rare | Sticker | Wise Owl | `sticker.owl` | Holo |
| Epic | Sticker | Dragon | `sticker.dragon` | Gold foil |

## Where each kind is drawn

- **Balls:** add a name to `SkinPattern` in `shared/src/cosmetics.ts`, draw it in a new file beside
  `client/src/rendering/sakura/skins.ts` (`drawSakuraPattern` is the example), and call that from
  `drawCasePattern` in `client/src/rendering/BallView.ts`. The picture wraps round the ball: left and
  right edges have to meet.
- **Putters:** a model of their own, like `client/src/rendering/ToolPutters.ts` or `IcePick.ts`, hooked
  up in `client/src/rendering/Putter.ts`.
- **Trails:** made from the skin's colours in `BallView.ts`.
- **Stickers:** made from the skin's `glyph` and `finish` (`client/src/rendering/stickers.ts`). They
  already work as they are.
- Keep the ids and names. Looks only: no skin may change how the ball plays.

## Switching a case on

1. Take its id off `UNFINISHED_CASES` in `shared/src/config.ts`.
2. Raise `CONTENT_VERSION` in the same file: Planet Hopper then hides this case in its world instead of
   a Meadow Case, so everyone in a room needs the same version.
3. Run `npx vitest run shared/test/v111.test.ts`.
