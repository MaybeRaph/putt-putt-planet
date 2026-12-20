# Course design: how a hole should play

Written 2026-12-13 for the hole overhaul. Sunny Meadow is rebuilt to these rules first; the other
four worlds follow once it has been played and judged.

## What the old holes did wrong

Measured over all 45 course holes before the overhaul:

- 23 were one straight strip.
- Every turn was a square corner, so a firm putt bounced straight back off the end wall.
- 32 were completely flat.
- Almost none offered a second way to play.
- Obstacles sat one at a time on the line: wait, then putt straight.

## What other courses do

| Source | What it says | What we take |
|---|---|---|
| [Don Carson on Walkabout Mini Golf](https://www.uploadvr.com/principles-of-course-design-in-walkabout-mini-golf/) | Orient the player with a view; light and colour should single out what matters; reward exploring | The whole hole reads from the tee |
| [Walkabout interview](https://developers.meta.com/horizon/blog/walkabout-mini-golf-don-carson-interview-20000-leagues/) | Alternate tight and open spaces; plan a midpoint and a finale; keep some holes easy | The rhythm below |
| [Golftacular developers](https://news.xbox.com/en-us/2026/08/31/hole-in-zero/) | Each obstacle asks one question; uphill shots that roll back on a miss frustrate, more so while others wait | One idea per hole; a miss never sends you back to the tee |
| [Minigolf sport](https://www.wikipedia.com/wiki/Minigolf) | Lanes are standard shapes that are mastered by line and pace | Every hole has a line worth learning |

## Rules

1. **A good line from the tee.** The best putt uses the ground (a bank, a curve, a slope) and the
   ball keeps moving after it.
2. **Two ways to play.** A safe one for par and a bold one for a better score, both in view.
3. **No dead corners.** Turns are curves, usually banked, so speed carries round them.
4. **Overshoot comes back.** Ground rises behind the cup where the shape allows it.
5. **Misses are cheap.** A stroke at most. No climb that rolls you back to the start.
6. **One idea per hole.** Named by the hole and visible before the first putt.
7. **Rhythm.** Holes 1–3 teach, 4 opens up, 5 is the midpoint set piece, 6–7 press, 8 is a
   breather with a trick, 9 is the finale.

## Sunny Meadow

| Hole | Idea | Safe way | Bold way |
|---|---|---|---|
| 1 First Putt | Pace | Roll up to the round green | Overshoot and let the backboard return it |
| 2 Dogleg | Ride the bank | Two putts round the curve | One firm putt held up on the bank |
| 3 Little Hill | A fork | The wide way round the hill | Straight over the crest |
| 4 Sand Trap | An S-bend | Follow the outside of each bend | Cut across the sand |
| 5 The Windmill | Midpoint | The lane round the mill | Through the tunnel between blades |
| 6 Lily Pond | Island | The long bank round the pond | The narrow bridge |
| 7 Bumper Garden | Open room | Pick a way between the bumpers | Ricochet off the curved wall |
| 8 Spin Cycle | A U-turn | Round the bend past the spinner | The chute across the middle |
| 9 Meadow Finale | Big descent | Climb, sweep down, time the mallet | Carry enough pace to do it in two |

## Sakura Valley

The day goes by as you play: golden hour on holes 1 to 6, dusk on 7 and 8, lantern light on 9.

| Hole | Idea | Safe way | Bold way |
|---|---|---|---|
| 1 First Blossom | Pace | Roll up the curve | Overshoot and let the back slope return it |
| 2 Through the Gates | Gates that push | Two soft putts | One putt through both gates |
| 3 Moon Bridge | Crest a bridge | The bank round the pond | Over the top, with no rails |
| 4 The Raked Garden | Thread a line | Ride the round wall past the sand | The clean path between the stones |
| 5 The Long Spiral | Midpoint: one long bank | A few putts round | Full power, all the way to the middle |
| 6 Bamboo Grove | Pick a gap | Short putts from gap to gap | One line through all three rows |
| 7 Tea Terraces | Switchbacks | Round both bends | Off the red wedge and down the chutes |
| 8 Sliding Doors | Timing | The garden path | Straight through all three doors |
| 9 Festival of Lanterns | Climb and choose | The long banked way down | Past the swinging bell |

Decor whose kind starts with `sakura:` (torii, lantern, string, stone, bamboo) is drawn by the world's
own scenery (`client/src/rendering/sakura/dress.ts`) and can never be hit.

## Building blocks

`shared/src/courses/shapes.ts` draws lanes along smooth curves (width and bank can change along the
way) and round greens, and puts rails only round the outside of whatever they add up to.

Sand and other patches are drawn flat, so keep the floor under them flat (no bank there).

## Planet Hopper

Three kinds of golf stage, each about a third of a run, dealt from the run seed so everyone sees the
same holes. `shared/src/hopper/deal.ts` deals a whole run at once from a deck with one card for every
set piece, every family of drawn route and every personality of legged hole, so a run does not repeat a
layout. A new layout only has to be added to its list to be dealt.

**Set pieces** (`shared/src/hopper/setpieces.ts` and `morepieces.ts`): one landmark
each, more than one way to play, and a change of height. Every one is recoloured and renamed per
planet, built mirrored at random, and turned up with depth.

| Set piece | Meadow name | From | The choice | What gets harder |
|---|---|---|---|---|
| Volcano | Mole Mountain | start | Climb the cone, or thread the cave at its side | Taller cone, smaller crater and cave, a boulder |
| Cascade | Stepping Falls | start | Narrow gap or wide gap off each terrace | Narrower gaps, a rolling ball on the bottom tier |
| Lighthouse | The Lighthouse | stage 2 | Sand one side of the tower, a speed pad the other; one arm swings round the back from side to side | Faster beam, a bumper |
| Pipe drop | Log Flumes | stage 2 | Three pipes; the gold one drops you by the cup | Tighter gold mouth, a bumper and a rolling ball |
| Castle | The Keep | stage 3 | Time the sliding door, or ramp over the wall | Faster door, narrower ramp, a spinner |
| Flyover | The Footbridge | stage 3 | A long banked loop that crosses over its own tee | Narrower, flatter banks, a swinging mallet |
| Peg board | The Peg Board | start | Which slot to drop for; the cup is behind one of them | Steeper board, bumpers among the pegs |
| Punchbowl | The Punchbowl | start | Straight down, or round the rim and in | Deeper bowl, more stones, a hammer at the mouth |
| Cushions | Ricochet | start | One firm putt off the corners, or the gap in the wall | A third leg, a smaller gap, a shuttle across it |
| Switchbacks | Goat Track | stage 2 | Round the hairpins, or through a gap in the rail a level down | A fourth level, narrower gaps, a rolling ball |
| Half pipe | The Half Pipe | stage 2 | Up the left wall or the right, round the blocks | Wider blocks, a third one, a bumper by the cup |
| Maze | The Hedge Maze | stage 2 | Grown afresh every time; there is always a second way | Bigger, with more turns |
| Three roads | Three Paths | stage 3 | Long and safe, short and guarded, or a bridge with no rails | Narrower roads, more guards |
| Pinball | Pinball Meadow | stage 3 | How hard to fire it round the top | A shuttle between the flippers |

Moats and ponds hug each one (`ponds` in the same file), and no two floors are laid on top of each
other: lanes end flush against round greens (`disc(..., from)` with `chord`).

To preview one: `?hopStage=2&seed=3&piece=volcano&depth=8` (`piece=none` shows a legged hole,
`piece=snail` a drawn route).

**Drawn routes** (`shared/src/hopper/routes.ts`): a family is a list of stretches (how long, how far it
turns, a round room, a bridge) with random lengths and angles. `drawnRoute` traces it, throws it away if
it crosses itself, then lays the ground (flat, downhill, uphill, a hill, waves, a coaster), banks the
bends, furnishes the straights and rooms for the depth and planet, and works out the par. To add a
family, add it to `FAMILIES`; `shared/test/setpieces.test.ts` checks it never crosses itself and can be
holed.

**Prestige** (`shared/src/hopper/heat.ts`, `PRESTIGE` in `defs.ts`): each lap after the first
starts near full depth, runs all machinery faster, sets rolling balls and hammers across the
straights, shrinks the cup, puts an omen on every golf hole, takes a stroke off the pick-up limit
and charges a heart more for every hole over par.

**Legged holes** (the rest, `generate.ts`): banked curves (steeper early, flatter deep), wavy stretches, more
forks, rounded corners, and a round green with a backboard at the end where there is room.

**Landmarks** (`client/src/rendering/landmarks.ts`) are scenery only. Anything a ball can hit is an
ordinary solid in the hole, so the simulation and the picture cannot disagree.
