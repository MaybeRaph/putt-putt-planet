import type { CourseInput, Obstacle } from '../schema';
import { coinLine, fairway, item, makeHole, riser, zone, FLOOR_T } from './builder';

const H = (n: number) => `clockwork-${n}`;
const piston = (id: string, x: number, period: number, phase: number, y = 0, z = 0): Obstacle => ({
  type: 'mover',
  id,
  size: [0.6, 0.5, 1.2],
  from: [x, y + 0.25, z - 0.6],
  to: [x, y + 0.25, z + 0.6],
  period,
  rotY: 0,
  role: 'block',
  phase,
});
const M = 'metal' as const;

/** World 4 — moving machinery: pistons, gears, conveyors, boost pads, pneumatic tubes. */
export const clockwork: CourseInput = {
  id: 'clockwork',
  name: 'Clockwork Factory',
  world: 'clockwork',
  description: 'Pistons, gears and conveyor belts. Timing is everything on the factory floor.',
  theme: {
    skyTop: '#d98c5f',
    skyBottom: '#fbe0c3',
    fog: '#e7c7a6',
    fogNear: 30,
    fogFar: 100,
    floorA: '#9aa7b3',
    floorB: '#8896a3',
    wall: '#b5651d',
    wallTop: '#d08a4a',
    block: '#c99a2e',
    ground: '#6b5a4c',
    water: '#2d3b45',
    sun: '#ffe2c4',
    sunIntensity: 2.2,
    ambient: '#ffe8d2',
    decorKit: 'clockwork',
    music: { root: 55, scale: 'minor', bpm: 112 },
  },
  holes: [
    makeHole({
      id: H(1),
      name: 'Conveyor Belt',
      par: 2,
      fairway: { width: 2.2, surface: M },
      points: [
        [0, 0, 0],
        [13, 0, 0],
      ],
      zones: [zone('conveyor', 6.5, 0, 7, 2.2, 0, { dir: 0, strength: 3 })],
      tip: 'Conveyor belts push the ball along. Metal floors roll fast.',
      collectibles: coinLine(H(1), [3.5, 0, 0], [9.5, 0, 0], 5),
    }),
    makeHole({
      id: H(2),
      name: 'Piston Alley',
      par: 3,
      fairway: { width: 2.4, surface: M },
      points: [
        [0, 0, 0],
        [16, 0, 0],
      ],
      obstacles: [piston('p1', 5, 2.6, 0), piston('p2', 8, 3.1, 1.5), piston('p3', 11, 2.2, 3)],
      tip: 'Three pistons slide across. Wait for your gap.',
      collectibles: [...coinLine(H(2), [6.5, 0, 0], [9.5, 0, 0], 2), item(H(2), 'gem', 15.3, 0, 0.85)],
    }),
    makeHole({
      id: H(3),
      name: 'Gear Grinder',
      par: 3,
      fairway: { width: 2.6, surface: M },
      points: [
        [0, 0, 0],
        [8, 0, 0],
        [8, 0, 8],
      ],
      obstacles: [
        {
          type: 'spinner',
          id: 'g1',
          pos: [4, 0, 0],
          length: 2.4,
          arms: 3,
          speed: 1.2,
          height: 0.3,
          thickness: 0.18,
          phase: 0,
        },
        {
          type: 'spinner',
          id: 'g2',
          pos: [8, 0, 4.2],
          length: 2.4,
          arms: 4,
          speed: -0.9,
          height: 0.3,
          thickness: 0.18,
          phase: 0.4,
        },
        { type: 'magnet', id: 'mg', pos: [7.4, 0, 1], radius: 2.2, strength: 4, period: 0, phase: 0 },
      ],
      tip: 'An electromagnet drags your ball round the corner. Sneak between the gear teeth.',
      collectibles: [
        ...coinLine(H(3), [1.5, 0, 0], [2.5, 0, 0], 2),
        item(H(3), 'coin', 8.8, 0, -0.8),
        ...coinLine(H(3), [8, 0, 6], [8, 0, 7], 2),
      ],
    }),
    // Three separate platforms linked by pneumatic tubes (teleporters).
    makeHole({
      id: H(4),
      name: 'Pneumatic Tubes',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [6, 0, 0],
      ],
      tee: [0, 0, 0],
      cup: [7, 0, 16],
      path: [
        [0, 0, 0],
        [5.6, 0, 0],
        [0.6, 0, 8],
        [6.4, 0, 8],
        [0.8, 0, 16],
        [7, 0, 16],
      ],
      solids: [
        ...fairway(
          [
            [0, 0, 0],
            [6, 0, 0],
          ],
          { width: 2, surface: M },
        ),
        ...fairway(
          [
            [0, 0, 8],
            [7, 0, 8],
          ],
          { width: 2.4, surface: M },
        ),
        ...fairway(
          [
            [0, 0, 16],
            [8, 0, 16],
          ],
          { width: 2.2, surface: M },
        ),
      ],
      obstacles: [
        { type: 'teleporter', id: 't1', a: [5.6, 0, 0], b: [0.2, 0, 8], exitDir: 0, radius: 0.42, phase: 0 },
        {
          type: 'teleporter',
          id: 't2',
          a: [6.4, 0, 8.6],
          b: [0.2, 0, 16],
          exitDir: 0,
          radius: 0.42,
          phase: 0,
        },
        {
          type: 'spinner',
          id: 'sp',
          pos: [3.5, 0, 8],
          length: 2.2,
          arms: 2,
          speed: 1.1,
          height: 0.3,
          thickness: 0.16,
          phase: 0,
        },
      ],
      tip: 'Roll into a tube to be shot to the next platform.',
      collectibles: [
        item(H(4), 'gem', 6.5, 0, 7.3),
        ...coinLine(H(4), [2, 0, 0], [4, 0, 0], 2),
        ...coinLine(H(4), [3, 0, 16], [5, 0, 16], 2),
      ],
    }),
    makeHole({
      id: H(5),
      name: 'Assembly Line',
      par: 4,
      fairway: { width: 2.2, surface: M },
      points: [
        [0, 0, 0],
        [10, 0, 0],
        [10, 0, 6],
        [0, 0, 6],
      ],
      zones: [
        zone('conveyor', 4.2, 6, 6, 2.2, 0, { dir: 0, strength: 2.5 }),
        zone('boost', 10, 4.2, 2.2, 1.2, 0, { dir: Math.PI / 2, strength: 8 }),
      ],
      tip: 'The last belt runs backwards. Hit it with conviction.',
      collectibles: [
        ...coinLine(H(5), [3, 0, 0], [7, 0, 0], 3),
        item(H(5), 'golden', 10.8, 0, 6.8),
        ...coinLine(H(5), [5, 0, 6], [2, 0, 6], 2),
      ],
    }),
    makeHole({
      id: H(6),
      name: 'Spring Loaded',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [5, 0, 0],
        [6.1, 0.8, 0],
        [14, 0.8, 0],
      ],
      solids: [
        ...fairway(
          [
            [0, 0, 0],
            [5, 0, 0],
          ],
          { width: 2.2, surface: M, openEnd: true },
        ),
        ...fairway(
          [
            [6.1, 0.8, 0],
            [14, 0.8, 0],
          ],
          { width: 2.2, surface: M, openStart: true },
        ),
        // The face of the ledge, so a ball that drops short bounces off it.
        riser([6.097, 0, 0], [6.4, 0, 0], 2.2, 0.8 - FLOOR_T, -FLOOR_T),
      ],
      zones: [
        zone('spring', 4.45, 0, 1, 2, 0, { strength: 5.4 }),
        zone('water', 5.55, 0, 1.4, 5.2, 0),
      ],
      obstacles: [piston('p1', 11, 2.4, 0, 0.8)],
      tip: 'The spring pad throws you over the oil: not too soft, not too hard. Then dodge the piston.',
      collectibles: [
        item(H(6), 'crate', 13.4, 0.8, -0.8),
        ...coinLine(H(6), [9, 0.8, 0], [10, 0.8, 0], 2),
        ...coinLine(H(6), [5.3, 0.9, 0], [5.9, 0.95, 0], 2),
      ],
    }),
    makeHole({
      id: H(7),
      name: 'The Big Fan',
      par: 3,
      fairway: { width: 2.4, surface: M },
      points: [
        [0, 0, 0],
        [17, 0, 0],
      ],
      obstacles: [
        {
          type: 'windmill',
          id: 'fan',
          pos: [7, 0, 0],
          rotY: 0,
          speed: 2.0,
          baseWidth: 2.8,
          tunnelWidth: 0.8,
          bladeLength: 1.9,
          phase: 0,
          color: '#8d6e63',
        },
        { type: 'pendulum', id: 'pd', pos: [12.2, 0, 0], width: 2.4, period: 2.2, swing: 1.1, rotY: 0, phase: 0 },
      ],
      tip: 'This fan spins fast. Then slip past the steam hammer.',
      collectibles: [
        ...coinLine(H(7), [2, 0, 0], [4, 0, 0], 2),
        item(H(7), 'gem', 9.5, 0, 0.9),
        ...coinLine(H(7), [14, 0, 0], [15.5, 0, 0], 2),
      ],
    }),
    // Freight elevator: a platform carries the ball sideways over an oil pit.
    makeHole({
      id: H(8),
      name: 'Freight Elevator',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [7, 0, 0],
        [8, 0, 4],
        [16, 0, 4],
      ],
      solids: [
        ...fairway(
          [
            [0, 0, 0],
            [7, 0, 0],
          ],
          { width: 2, surface: M, openEnd: true },
        ),
        ...fairway(
          [
            [9, 0, 4],
            [16, 0, 4],
          ],
          { width: 2, surface: M, openStart: true },
        ),
      ],
      obstacles: [
        {
          type: 'mover',
          id: 'lift',
          size: [2, 0.3, 2],
          from: [8, -0.15, 0],
          to: [8, -0.15, 4],
          period: 6,
          rotY: 0,
          role: 'floor',
          phase: 0,
        },
      ],
      zones: [zone('water', 8, 2, 2, 6.2, 0)],
      tip: 'Stop on the lift, ride it over, then putt off. Oil = +1.',
      collectibles: [
        ...coinLine(H(8), [2, 0, 0], [5, 0, 0], 3),
        ...coinLine(H(8), [11, 0, 4], [13, 0, 4], 2),
      ],
    }),
    makeHole({
      id: H(9),
      name: 'Factory Finale',
      // The finale is played under the moon.
      mood: 'night',
      par: 4,
      fairway: { width: 2.4, surface: M },
      points: [
        [0, 0, 0],
        [7, 0, 0],
        [7, 0, 6],
        [9, 0, 6],
        [12, 1, 6],
        [19, 1, 6],
      ],
      zones: [
        zone('conveyor', 3.5, 0, 5, 2.4, 0, { dir: 0, strength: 2 }),
        zone('boost', 7, 3.2, 2.4, 1.2, 0, { dir: Math.PI / 2, strength: 8 }),
      ],
      obstacles: [
        {
          type: 'spinner',
          id: 'g',
          pos: [7, 0, 0],
          length: 2.2,
          arms: 3,
          speed: 1,
          height: 0.3,
          thickness: 0.16,
          phase: 0,
        },
        piston('p1', 15, 2.2, 0, 1, 6),
      ],
      tip: 'Everything at once: belt, gear, spring, ramp, piston.',
      collectibles: [
        ...coinLine(H(9), [12.5, 1, 6], [14, 1, 6], 2),
        item(H(9), 'coin', 17, 1, 6),
        item(H(9), 'coin', 7.9, 0, -0.9),
      ],
    }),
  ],
};
