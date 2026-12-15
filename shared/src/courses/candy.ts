import type { CourseInput, Obstacle, Vec3 } from '../schema';
import { funnelHeightAt } from '../math';
import {
  block,
  coinLine,
  decor,
  fairway,
  funnel,
  item,
  makeHole,
  moved,
  pillar,
  ringWall,
  room,
  zone,
  WALL_T,
} from './builder';

const H = (n: number) => `candy-${n}`;
const bump = (id: string, x: number, z: number, r = 0.36, s = 1): Obstacle => ({
  type: 'bumper',
  id,
  pos: [x, 0, z],
  radius: r,
  height: 0.4,
  strength: s,
  phase: 0,
});

/** The sundae bowl: a basin on the upper green that drops the ball through to the green below. */
const BOWL = { x: 16.55, y: 2, r: 2.05, depth: 0.6, hole: 0.3 };
const bowlCoin = (turn: number): Vec3 => {
  const rr = 1.15;
  const a = Math.PI / 2 + turn * ((Math.PI * 2) / 3);
  const y = BOWL.y + funnelHeightAt([BOWL.r * 2, BOWL.depth, BOWL.hole * 2], rr) + 0.2;
  return [BOWL.x + Math.cos(a) * rr, y, Math.sin(a) * rr];
};

/** World 2 — sticky caramel, gumdrop bumpers, sugar-rush boost pads, a loop-the-loop. */
export const candy: CourseInput = {
  id: 'candy',
  name: 'Candy Canyon',
  world: 'candy',
  description: 'Sticky caramel, bouncy gumdrops and a sugar-rush loop. Mind your teeth.',
  theme: {
    skyTop: '#ff8fd0',
    skyBottom: '#ffe6f4',
    fog: '#ffd9ee',
    fogNear: 35,
    fogFar: 115,
    floorA: '#9ff0cf',
    floorB: '#86e3bd',
    wall: '#ff5fa2',
    wallTop: '#ff9ac6',
    block: '#ffd166',
    ground: '#ffc2e0',
    water: '#b388ff',
    sun: '#fff0f8',
    sunIntensity: 2.3,
    ambient: '#ffe9f6',
    decorKit: 'candy',
    music: { root: 62, scale: 'lydian', bpm: 104 },
  },
  holes: [
    makeHole({
      id: H(1),
      name: 'Gumdrop Alley',
      par: 2,
      fairway: { width: 2.4 },
      points: [
        [0, 0, 0],
        [12, 0, 0],
      ],
      obstacles: [bump('g1', 4, 0.55), bump('g2', 6.5, -0.6), bump('g3', 9, 0.45)],
      tip: 'Gumdrops are bumpers: they fire the ball back out faster than it came in.',
      collectibles: coinLine(H(1), [2, 0, -0.6], [10.5, 0, -0.1], 5),
    }),
    makeHole({
      id: H(2),
      name: 'Caramel Corner',
      par: 3,
      fairway: { width: 2.2 },
      points: [
        [0, 0, 0],
        [9, 0, 0],
        [9, 0, 8],
      ],
      zones: [zone('sticky', 9, 0, 2.6, 2.6, 0)],
      obstacles: [{ type: 'roller', id: 'jb', from: [8.3, 0, 4.4], to: [9.7, 0, 4.4], radius: 0.4, period: 3.2, look: 'jawbreaker', phase: 0 }],
      tip: 'Caramel is sticky, and a jawbreaker is loose on the way to the cup.',
      collectibles: [
        item(H(2), 'gem', 9.75, 0, -0.75),
        ...coinLine(H(2), [3, 0, 0], [6, 0, 0], 3),
        ...coinLine(H(2), [9, 0, 3], [9, 0, 6], 3),
      ],
    }),
    makeHole({
      id: H(3),
      name: 'Sugar Rush',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [7, 0, 0],
        [12.5, BOWL.y, 0],
        [14.77, BOWL.y, 0],
        [BOWL.x, BOWL.y - BOWL.depth, 0],
        [19, 0, 0],
        [23, 0, 0],
      ],
      solids: [
        ...fairway(
          [
            [0, 0, 0],
            [7, 0, 0],
            [12.5, BOWL.y, 0],
            [14.77, BOWL.y, 0],
          ],
          { width: 2.2, openEnd: true },
        ),
        funnel(BOWL.x, 0, BOWL.y, BOWL.r, BOWL.depth, BOWL.hole),
        ...ringWall(BOWL.x, 0, BOWL.y, BOWL.r, Math.PI, 2.2 + WALL_T),
        // The green underneath, shut at the back so nobody rolls in under the top one.
        ...fairway(
          [
            [14.87, 0.55, 0],
            [19, 0, 0],
          ],
          { width: 2.2, openEnd: true, endPad: 0 },
        ),
        ...fairway(
          [
            [19, 0, 0],
            [23, 0, 0],
          ],
          { width: 2.2, openStart: true },
        ),
        pillar(21.3, 0, 0.7, 0, 0.6, '#ffd166'),
      ],
      zones: [
        zone('boost', 5, 0, 1.4, 2.2, 0, { dir: 0, strength: 12.5 }),
        // A one-way flap: into the bowl, never back out.
        zone('oneWay', 14.47, 0, 0.4, 2.2, BOWL.y, { dir: 0 }),
      ],
      tip: 'Boost up the ramp into the sundae bowl: it swirls you down to the green below.',
      collectibles: [
        ...coinLine(H(3), [1.5, 0, 0], [3.5, 0, 0], 3),
        ...[0, 1, 2].map((k) => item(H(3), 'coin', ...bowlCoin(k))),
        moved(item(H(3), 'crate', 15.4, 1.3, 0.75), 22.4, 0, 0.75),
      ],
    }),
    // Loop-the-loop: the only way from the entry lane (z=-0.6) to the exit lane (z=+0.6).
    makeHole({
      id: H(4),
      name: 'Lollipop Loop',
      par: 3,
      fairway: false,
      points: [
        [0, 0, -0.6],
        [6, 0, -0.6],
        [6, 0, 0.6],
        [14, 0, 0.6],
      ],
      solids: [
        ...fairway(
          [
            [0, 0, -0.6],
            [6.2, 0, -0.6],
          ],
          { width: 1.1, openEnd: true },
        ),
        ...fairway(
          [
            [5.6, 0, 0.6],
            [14, 0, 0.6],
          ],
          { width: 1.1, openStart: true },
        ),
      ],
      obstacles: [
        {
          type: 'loop',
          id: 'loop',
          pos: [6, 0, -0.6],
          rotY: 0,
          radius: 1.1,
          width: 0.9,
          shift: 1.2,
          segments: 28,
          phase: 0,
        },
      ],
      tip: 'Hit it hard enough to make it over the top of the loop!',
      collectibles: [
        ...coinLine(H(4), [1.5, 0, -0.6], [4, 0, -0.6], 3),
        ...coinLine(H(4), [8, 0, 0.6], [11, 0, 0.6], 3),
        item(H(4), 'gem', 13.4, 0, 1.0),
      ],
    }),
    // Cloud path: no walls on the middle stretch — fall off and it's out of bounds.
    makeHole({
      id: H(5),
      name: 'Cotton Candy Clouds',
      par: 3,
      fairway: { width: 1.6, openLeft: [1], openRight: [1] },
      points: [
        [0, 0, 0],
        [5, 0, 0],
        [5, 0, 6],
        [12, 0, 6],
      ],
      tip: 'No rails on the cloud path. Gentle putts!',
      collectibles: [...coinLine(H(5), [5, 0, 1.5], [5, 0, 4.5], 4), item(H(5), 'gem', 4.4, 0, 5.4)],
      decor: [decor('gumdrop', 7, -1.1, 2.5, 1.5), decor('donut', 2.5, -1.1, 4, 1.2)],
    }),
    // Room of gobstoppers with a teleporter shortcut to the walled-off green.
    makeHole({
      id: H(6),
      name: 'Gobstopper Garden',
      par: 3,
      fairway: { width: 2, openEnd: true },
      points: [
        [0, 0, 0],
        [4, 0, 0],
      ],
      path: [
        [0, 0, 0],
        [4, 0, 0],
        [7.2, 0, -2.9],
        [11, 0, -3.3],
        [12.2, 0, -2.4],
      ],
      cup: [12.2, 0, -2.4],
      solids: [
        ...room(4, -4, 14, 4, 0, [{ side: 'xmin', from: -1, to: 1 }]),
        block(10, -1.2, 0.5, 5.6, 0, 0.5, 0, '#ff5fa2'),
        block(12, -0.15, 3.5, 0.5, 0, 0.5, 0, '#ff5fa2'),
      ],
      obstacles: [
        bump('b1', 6.5, -2, 0.4),
        bump('b2', 7.5, 1.5, 0.4),
        bump('b3', 9, -0.2, 0.35),
        bump('b4', 12.8, 2.8, 0.35),
        {
          type: 'teleporter',
          id: 'tp',
          a: [7.2, 0, -2.9],
          b: [11, 0, -3.3],
          exitDir: 0,
          radius: 0.42,
          phase: 0,
        },
      ],
      tip: 'The green is walled off. Find the way in…',
      collectibles: [
        item(H(6), 'golden', 13.5, 0, 3.5),
        ...coinLine(H(6), [11.5, 0, 1.5], [13, 0, 1.5], 2),
        item(H(6), 'coin', 6, 0, 0),
      ],
    }),
    makeHole({
      id: H(7),
      name: 'Licorice Ramps',
      par: 4,
      fairway: { width: 2.2 },
      points: [
        [0, 0, 0],
        [4, 0, 0],
        [7, 1, 0],
        [9, 1, 0],
        [12, 0, 0],
        [15, 0, 0],
        [15, 0, 7],
      ],
      zones: [zone('sticky', 15, 4.2, 2.2, 1.2, 0)],
      obstacles: [{ type: 'pendulum', id: 'pd', pos: [13.3, 0, 0], width: 2.2, period: 2.6, swing: 1.05, rotY: 0, phase: 0 }],
      tip: 'Up, over, down, past the candy hammer — and mind the caramel by the cup.',
      collectibles: [
        ...coinLine(H(7), [7.4, 1, 0], [8.6, 1, 0], 2),
        ...coinLine(H(7), [12.5, 0, 0], [14, 0, 0], 2),
        item(H(7), 'coin', 15.7, 0, 4.2),
      ],
    }),
    makeHole({
      id: H(8),
      name: 'Taffy Twister',
      par: 3,
      fairway: { width: 2.6 },
      points: [
        [0, 0, 0],
        [7, 0, 0],
        [7, 0, 6],
        [14, 0, 6],
      ],
      obstacles: [
        {
          type: 'spinner',
          id: 's1',
          pos: [4, 0, 0],
          length: 2.4,
          arms: 2,
          speed: 1.4,
          height: 0.3,
          thickness: 0.18,
          phase: 0,
        },
        {
          type: 'spinner',
          id: 's2',
          pos: [10.5, 0, 6],
          length: 2.4,
          arms: 2,
          speed: -1.6,
          height: 0.3,
          thickness: 0.18,
          phase: 1,
        },
      ],
      solids: [pillar(7, 3, 0.8, 0, 0.6, '#ffd166')],
      tip: 'Two taffy pullers spin in opposite directions.',
      collectibles: [...coinLine(H(8), [7, 0, 1.5], [7, 0, 4.5], 2), item(H(8), 'gem', 7.9, 0, 6.9)],
    }),
    makeHole({
      id: H(9),
      name: 'Sugar Summit',
      // The finale is played under the moon.
      mood: 'night',
      par: 4,
      fairway: { width: 2.4 },
      points: [
        [0, 0, 0],
        [6, 0, 0],
        [6, 0, 8],
        [7.6, 0, 8],
        [10.6, 1.2, 8],
        [18, 1.2, 8],
      ],
      zones: [zone('boost', 6, 4.5, 2.4, 1.2, 0, { dir: Math.PI / 2, strength: 9 })],
      obstacles: [
        {
          type: 'windmill',
          id: 'wm',
          pos: [14.2, 1.2, 8],
          rotY: 0,
          speed: 1.3,
          baseWidth: 2.8,
          tunnelWidth: 0.8,
          bladeLength: 1.9,
          phase: 0.5,
          color: '#ff5fa2',
        },
      ],
      tip: 'Final climb: boost, bank, ramp, then thread the candy mill.',
      collectibles: [
        ...coinLine(H(9), [2, 0, 0], [4.5, 0, 0], 3),
        ...coinLine(H(9), [11.2, 1.2, 8], [12.4, 1.2, 8], 2),
        item(H(9), 'coin', 16.6, 1.2, 8),
      ],
    }),
  ],
};
