import type { CourseInput } from '../schema';
import { block, coinLine, decor, dome, item, makeHole, moved, zone } from './builder';
import { disc, greens, lane, route } from './shapes';

const H = (n: number) => `meadow-${n}`;

// 1 ─ pace: a straight lane opening into a bulb green with a backboard
const first = lane([
  { x: -0.7, z: 0 },
  { x: 5.5, z: 0 },
  { x: 8.5, z: 0, w: 3.6 },
  { x: 10.6, z: 0, w: 3.6 },
  { x: 12.4, z: 0, w: 2.6, y: 0.45 },
]);

// 2 ─ ride the bank: one sweeping curve
const bend = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 3, z: 0, w: 2.4 },
  { x: 6, z: 0, w: 2.4 },
  { x: 8, z: 0.55, w: 2.4, bank: -0.6 },
  { x: 9.45, z: 2, w: 2.4, bank: -0.6 },
  { x: 10, z: 4, w: 2.4 },
  { x: 10, z: 7, w: 2.6 },
  { x: 10, z: 9.4, w: 2.8 },
  { x: 10, z: 10.8, w: 2.4, y: 0.4 },
]);

// 3 ─ a fork: over the crest, or the long way round it
const hillStart = disc(3, 0, 1.5);
const hillOver = lane([
  { x: -0.7, z: 0, w: 1.9 },
  { x: 4.5, z: 0, w: 1.3 },
  { x: 7.8, z: 0, w: 1.3, y: 0.7 },
  { x: 11.2, z: 0, w: 1.3 },
  { x: 13, z: 0, w: 1.6 },
]);
const hillRound = lane([
  { x: 2.8, z: 0.4, w: 1.7 },
  { x: 5.2, z: 2.6, w: 1.7, bank: -0.25 },
  { x: 8, z: 3.4, w: 1.7, bank: -0.3 },
  { x: 11, z: 2.7, w: 1.7, bank: -0.25 },
  { x: 13.6, z: 0.6, w: 1.7 },
]);
const hillEnd = disc(14.2, 0, 2);

// 4 ─ S-bend with sand on the inside of each curve
const sBend = lane([
  { x: -0.7, z: 0, w: 2.6 },
  { x: 3, z: 0, w: 2.6 },
  { x: 6, z: 1, w: 2.6 },
  { x: 8, z: 3.5, w: 2.6 },
  { x: 9.8, z: 6, w: 2.6 },
  { x: 12.4, z: 7, w: 2.6 },
  { x: 15, z: 7, w: 3 },
  { x: 16.6, z: 7, w: 2.6, y: 0.4 },
]);

// 5 ─ the windmill: through the tunnel, or round by the side lane
const millStart = disc(3.6, 0, 1.6);
const millLane = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 6, z: 0, w: 2.4 },
  { x: 14, z: 0, w: 2.4 },
]);
const millSide = lane([
  { x: 3.4, z: -0.5, w: 1.6 },
  { x: 5.6, z: -3, w: 1.6, bank: 0.25 },
  { x: 9, z: -3.9, w: 1.6, bank: 0.3 },
  { x: 12.4, z: -3, w: 1.6, bank: 0.25 },
  { x: 15, z: -0.8, w: 1.6 },
]);
const millEnd = disc(15.2, 0, 2.2);

// 6 ─ lily pond: a narrow open bridge, or the long bank round the water
const pondLong = lane([
  { x: 4.2, z: 0.6, w: 1.7 },
  { x: 6.2, z: 3, w: 1.7, bank: -0.3 },
  { x: 9.2, z: 4, w: 1.7, bank: -0.35 },
  { x: 12.2, z: 3, w: 1.7, bank: -0.3 },
  { x: 14.2, z: 0.6, w: 1.7 },
]);
const pondBridge = lane([
  { x: 4, z: 0, w: 0.9 },
  { x: 14.4, z: 0, w: 0.9 },
]);
const pondTee = lane([
  { x: -0.7, z: 0, w: 2.2 },
  { x: 3.4, z: 0, w: 2.2 },
]);
const pondStart = disc(3.8, 0, 1.5);
const pondEnd = disc(15.4, 0, 2.1);

// 7 ─ bumper garden: a round green to ricochet about in
const gardenLane = lane([
  { x: -0.7, z: 0, w: 2 },
  { x: 5.6, z: 0, w: 2 },
]);
const garden = disc(9.2, 0, 4.3);

// 8 ─ spin cycle: a banked U-turn, with a chute across the middle
const uTurn = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 4, z: 0, w: 2.4 },
  { x: 7, z: 0, w: 2.4 },
  { x: 9.5, z: 1, w: 2.4, bank: -0.55 },
  { x: 10.5, z: 3.5, w: 2.4, bank: -0.55 },
  { x: 9.5, z: 6, w: 2.4, bank: -0.55 },
  { x: 7, z: 7, w: 2.4 },
  { x: 3, z: 7, w: 2.4 },
  { x: -0.2, z: 7, w: 2.8 },
]);
const chute = lane([
  { x: 4.4, z: 0.6, w: 1 },
  { x: 4.4, z: 6.4, w: 1 },
]);

// 9 ─ finale: climb, sweep down a long banked curve, slip past the mallet
const finale = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 4, z: 0, w: 2.4 },
  { x: 8, z: 0, w: 2.4, y: 1.1 },
  { x: 11, z: 0, w: 2.4, y: 1.1 },
  { x: 13.8, z: 1.2, w: 2.4, y: 0.95, bank: -0.55 },
  { x: 15, z: 4, w: 2.4, y: 0.7, bank: -0.45 },
  { x: 15, z: 8.5, w: 2.4 },
  { x: 15, z: 12.5, w: 2.4 },
  { x: 15, z: 14.6, w: 3.8 },
  { x: 15, z: 15.6, w: 3.6 },
  { x: 15, z: 17, w: 2.6, y: 0.45 },
]);

/** World 1 — tutorial-friendly. One idea per hole (see docs/COURSE_DESIGN.md). */
export const meadow: CourseInput = {
  id: 'meadow',
  name: 'Sunny Meadow',
  world: 'meadow',
  description: 'Gentle greens and a friendly windmill. The perfect place to learn.',
  theme: {
    skyTop: '#4aa8ff',
    skyBottom: '#e3f4ff',
    fog: '#cfe8f7',
    fogNear: 35,
    fogFar: 110,
    floorA: '#5fbf4f',
    floorB: '#4fae42',
    wall: '#a8683a',
    wallTop: '#c98c55',
    block: '#e0a458',
    ground: '#6fb85c',
    water: '#3fa7e0',
    sun: '#fff4dc',
    sunIntensity: 2.4,
    ambient: '#dff1ff',
    decorKit: 'meadow',
    music: { root: 60, scale: 'major', bpm: 96 },
  },
  holes: [
    makeHole({
      id: H(1),
      name: 'First Putt',
      par: 2,
      fairway: false,
      points: [
        [0, 0, 0],
        [9.8, 0, 0],
      ],
      path: route(first),
      cup: [9.8, 0, 0],
      solids: greens([first]),
      tip: 'Drag back from the ball and release to putt (or hold Space). Too long? The back slope sends it home.',
      collectibles: coinLine(H(1), [3, 0, 0], [7, 0, 0], 4),
    }),
    makeHole({
      id: H(2),
      name: 'Dogleg',
      par: 2,
      fairway: false,
      points: [
        [0, 0, 0],
        [10, 0, 8.8],
      ],
      path: route(bend),
      cup: [10, 0, 8.8],
      solids: greens([bend], { wallH: 0.46 }),
      tip: 'Hit it firmly and let the bank carry the ball round the corner.',
      collectibles: [
        ...coinLine(H(2), [3, 0, 0], [6, 0, 0], 3),
        item(H(2), 'coin', 9.5, 0.3, 1.5),
        ...coinLine(H(2), [10, 0, 5], [10, 0, 6.5], 2),
      ],
    }),
    makeHole({
      id: H(3),
      name: 'Little Hill',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [14.6, 0, 0],
      ],
      path: route(hillOver, [14.6, 0, 0]),
      cup: [14.6, 0, 0],
      solids: [...greens([hillStart, hillOver, hillRound, hillEnd], { wallH: 0.46 }), dome(8.4, 3.55, 0, 0.9, 0.14)],
      tip: 'Straight over the hill is quickest. The road round it is wider.',
      collectibles: [
        ...coinLine(H(3), [6, 0.3, 0], [9.6, 0.3, 0], 3),
        ...coinLine(H(3), [6.6, 0, 3.1], [9.8, 0, 3.1], 3),
        moved(item(H(3), 'gem', 10.5, 0.7, -0.75), 7.8, 0.7, 0),
      ],
    }),
    makeHole({
      id: H(4),
      name: 'Sand Trap',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [15, 0, 7],
      ],
      path: route(sBend),
      cup: [15, 0, 7],
      solids: greens([sBend]),
      zones: [
        zone('sand', 5.7, 1.85, 1.6, 1, 0, { rotY: -0.7 }),
        zone('sand', 10.3, 5.3, 1.5, 1.1, 0, { rotY: -0.8 }),
      ],
      tip: 'The outside of each bend is clean. Cut the corner if you dare the sand.',
      collectibles: [
        ...coinLine(H(4), [1.8, 0, 0], [3.8, 0, 0], 3),
        item(H(4), 'coin', 8, 0, 3.5),
        item(H(4), 'coin', 11.6, 0, 6.8),
      ],
      decor: [decor('rock', 3, -1.1, -2.6, 1.4), decor('rock', 12, -1.1, 9.9, 1.1)],
    }),
    makeHole({
      id: H(5),
      name: 'The Windmill',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [15.6, 0, 0],
      ],
      path: route(millLane, [15.6, 0, 0]),
      cup: [15.6, 0, 0],
      solids: greens([millStart, millLane, millSide, millEnd]),
      obstacles: [
        {
          type: 'windmill',
          id: 'wm',
          pos: [9, 0, 0],
          rotY: 0,
          speed: 1.1,
          baseWidth: 2.8,
          tunnelWidth: 0.8,
          phase: 0,
          bladeLength: 1.9,
        },
      ],
      tip: 'Time it through the tunnel, or take the side lane round the mill.',
      collectibles: [
        ...coinLine(H(5), [1.5, 0, 0], [5.5, 0, 0], 3),
        moved(item(H(5), 'gem', 10.2, 0, -0.95), 9, 0.2, -3.9),
        ...coinLine(H(5), [11.6, 0, 0], [13.2, 0, 0], 2),
      ],
    }),
    makeHole({
      id: H(6),
      name: 'Lily Pond',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [16.2, 0, 0],
      ],
      path: route(pondTee, pondBridge, [16.2, 0, 0]),
      cup: [16.2, 0, 0],
      solids: greens([pondTee, pondStart, pondBridge, pondLong, pondEnd], {
        open: (x, z) => x > 5 && x < 13.6 && Math.abs(z) < 0.7,
      }),
      zones: [zone('water', 9.3, 1.2, 8.4, 6, 0)],
      tip: 'The bridge is short and has no rails. The bank round the pond is safe.',
      collectibles: [
        ...coinLine(H(6), [6.5, 0, 0], [11.5, 0, 0], 5),
        moved(item(H(6), 'gem', 18.4, 0, 0.9), 9.2, 0.2, 4.1),
      ],
    }),
    makeHole({
      id: H(7),
      name: 'Bumper Garden',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [11.4, 0, 1.7],
      ],
      path: [
        [0, 0, 0],
        [5.6, 0, 0],
        [9, 0, 0],
        [11.4, 0, 1.7],
      ],
      cup: [11.4, 0, 1.7],
      solids: [...greens([gardenLane, garden]), block(9.2, -0.9, 0.5, 1.9, 0, 0.5, 0.5, '#e0a458')],
      obstacles: [
        { type: 'bumper', id: 'b1', pos: [8.1, 0, 2], radius: 0.4, height: 0.4, strength: 1, phase: 0 },
        { type: 'bumper', id: 'b2', pos: [10.9, 0, -0.1], radius: 0.4, height: 0.4, strength: 1, phase: 0 },
        { type: 'bumper', id: 'b3', pos: [11.2, 0, -2], radius: 0.4, height: 0.4, strength: 1, phase: 0 },
        { type: 'bumper', id: 'b4', pos: [7.2, 0, -2.3], radius: 0.4, height: 0.4, strength: 1, phase: 0 },
      ],
      tip: 'The round wall bends your ball about. The golden ball is tucked away somewhere here…',
      collectibles: [
        moved(item(H(7), 'golden', 12.3, 0, -3.3), 11.4, 0, -3.1),
        ...coinLine(H(7), [3, 0, 0], [7, 0, 0], 3),
        item(H(7), 'coin', 7.4, 0, -3.5),
        item(H(7), 'coin', 12.6, 0, 1),
      ],
      decor: [decor('flower', 3.6, -1, -1.6), decor('flower', 4.2, -1, 1.7)],
    }),
    makeHole({
      id: H(8),
      name: 'Spin Cycle',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [0.6, 0, 7],
      ],
      path: route(uTurn, [0.6, 0, 7]),
      cup: [0.6, 0, 7],
      solids: [
        ...greens([uTurn, chute], { wallH: 0.46 }),
        // The kicker: a putt into it turns straight down the chute.
        block(5.05, -0.6, 1.3, 0.2, 0, 0.45, -Math.PI / 4, '#e0a458'),
      ],
      obstacles: [
        {
          type: 'spinner',
          id: 'sp',
          pos: [10.5, 0.28, 3.5],
          length: 2,
          arms: 2,
          speed: 1.3,
          height: 0.3,
          thickness: 0.18,
          phase: 0,
        },
      ],
      tip: 'Ride the bend past the spinner, or bank off the wooden wedge and straight down the chute.',
      collectibles: [
        ...coinLine(H(8), [1.6, 0, 0], [3.4, 0, 0], 3),
        moved(item(H(8), 'gem', 9.0, 0, -0.9), 4.4, 0, 3.5),
        ...coinLine(H(8), [6, 0, 7], [3, 0, 7], 3),
      ],
    }),
    makeHole({
      id: H(9),
      name: 'Meadow Finale',
      // The finale is played under the moon.
      mood: 'night',
      par: 4,
      fairway: false,
      points: [
        [0, 0, 0],
        [15, 0, 14.8],
      ],
      path: route(finale),
      cup: [15, 0, 14.8],
      solids: greens([finale], { wallH: 0.46 }),
      obstacles: [
        { type: 'pendulum', id: 'pd', pos: [15, 0, 11], width: 2.4, period: 2.8, swing: 1, rotY: Math.PI / 2, phase: 0 },
      ],
      tip: 'Climb the hill with some pace and let the long curve run you down. Mind the mallet.',
      collectibles: [
        ...coinLine(H(9), [2, 0, 0], [4, 0, 0], 3),
        moved(item(H(9), 'crate', 16.8, 1, -0.8), 14.4, 1.35, 0.6),
        ...coinLine(H(9), [15, 0.3, 5.5], [15, 0, 8.5], 3),
        ...coinLine(H(9), [15, 0, 12.2], [15, 0, 13.2], 2),
      ],
    }),
  ],
};
