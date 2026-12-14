import type { CourseInput, Decor, Obstacle, Vec3 } from '../schema';
import { block, coinLine, decor, dome, item, makeHole, pillar, zone } from './builder';
import { disc, greens, lane, route, type Station } from './shapes';

const H = (n: number) => `sakura-${n}`;

const BAMBOO = '#7fa844';
const STONE = '#8c8790';

/**
 * Things of the valley that stand right by a green. The kinds starting with "sakura:" are drawn by
 * the world's own scenery (client, sakura/dress.ts); none of them can be hit.
 */
const gate = (x: number, z: number, dir = 0, scale = 1.2): Decor =>
  decor('sakura:torii', x, 0, z, scale, dir);
/** A string of paper lanterns over the green, `half` metres to either side, running across it. */
const string = (x: number, y: number, z: number, half: number, dir = 0): Decor =>
  decor('sakura:string', x, y, z, half, dir);
const lamp = (x: number, z: number): Decor => decor('sakura:lantern', x, 0, z, 0.85);

// 1 ─ pace: one long soft curve towards the mountain
const first = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 4, z: 0, w: 2.4 },
  { x: 8, z: 0.8, w: 2.4, bank: -0.25 },
  { x: 11.5, z: 3, w: 2.6 },
  { x: 14, z: 5.4, w: 3.4 },
  { x: 15.6, z: 7, w: 2.8, y: 0.4 },
]);

// 2 ─ through the gates: each one hurries the ball along
const gates = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 5, z: 0, w: 2.4 },
  { x: 9, z: 0, w: 2.4, y: 0.9 },
  { x: 12.4, z: 0.3, w: 2.4, y: 0.9 },
  { x: 15.4, z: 2, w: 2.6, y: 0.9, bank: -0.25 },
  { x: 17.6, z: 4.6, w: 3.4, y: 0.9 },
  { x: 19, z: 6.4, w: 2.8, y: 1.3 },
]);

// 3 ─ the moon bridge: up and over the pond, or round its bank
const bridgeTee = lane([
  { x: -0.7, z: 0, w: 2.2 },
  { x: 3.4, z: 0, w: 2.2 },
]);
const bridgeStart = disc(3.8, 0, 1.6);
const moonBridge = lane([
  { x: 4.6, z: 0, w: 1.2 },
  { x: 7, z: 0, w: 1.2, y: 0.5 },
  { x: 9.2, z: 0, w: 1.2, y: 0.8 },
  { x: 11.4, z: 0, w: 1.2, y: 0.5 },
  { x: 13.8, z: 0, w: 1.2 },
]);
const pondBank = lane([
  { x: 3.9, z: -0.6, w: 1.7 },
  { x: 5.6, z: -3.2, w: 1.7, bank: 0.3 },
  { x: 9.2, z: -4.6, w: 1.7, bank: 0.35 },
  { x: 12.8, z: -3.4, w: 1.7, bank: 0.3 },
  { x: 14.6, z: -0.8, w: 1.7 },
]);
const bridgeEnd = disc(15.4, 0, 2.1);

// 4 ─ the raked garden: thread the path between the stones, or ride the rim round the sand
const gardenTee = lane([
  { x: -0.7, z: 0, w: 2.2 },
  { x: 5.4, z: 0, w: 2.2 },
]);
const garden = disc(9, 0.9, 4.5);
const gardenOut = lane([
  { x: 12.6, z: 1.95, w: 2 },
  { x: 16.4, z: 2.55, w: 2 },
]);
const gardenEnd = disc(17.8, 2.75, 2);
/** The clean path runs straight from the tee to the way out. */
const PATH = Math.atan2(1.95, 12.6);
const onPath = (s: number, off: number): [number, number] => [
  s * Math.cos(PATH) - off * Math.sin(PATH),
  s * Math.sin(PATH) + off * Math.cos(PATH),
];

// 5 ─ the spiral: one long banked lane that winds down into the middle
const SPIRAL = { x: 6.5, z: 5.6, r0: 5.6, r1: 2.5, turns: 1.25 };
const spiral = lane([
  { x: -0.7, z: 0, w: 2.2, y: 1.8 },
  { x: 3.6, z: 0, w: 2, y: 1.8 },
  ...Array.from({ length: 16 }, (_, i): Station => {
    const t = i / 15;
    const a = -Math.PI / 2 + t * SPIRAL.turns * Math.PI * 2;
    const r = SPIRAL.r0 + (SPIRAL.r1 - SPIRAL.r0) * t;
    return {
      x: SPIRAL.x + r * Math.cos(a),
      z: SPIRAL.z + r * Math.sin(a),
      w: 1.7,
      y: 1.75 * (1 - t),
      bank: i === 0 || i === 15 ? 0 : -0.35,
    };
  }),
  { x: SPIRAL.x - 0.4, z: SPIRAL.z + 1.1, w: 1.6 },
  { x: SPIRAL.x - 0.2, z: SPIRAL.z + 0.2, w: 1.6 },
]);
const spiralEnd = disc(SPIRAL.x, SPIRAL.z, 1.35);

// 6 ─ the bamboo grove: pick a way between the stems
const groveTee = lane([
  { x: -0.7, z: 0, w: 2.2 },
  { x: 5.6, z: 0, w: 2.2 },
]);
const grove = disc(9.4, 0, 4.3);
const groveOut = lane([
  { x: 13.2, z: 0, w: 1.9 },
  { x: 16.4, z: 0, w: 1.9 },
]);
const groveEnd = disc(17.8, 0, 2);
const STEMS: [number, number][] = [
  [7.2, -2.3],
  [7.2, -0.8],
  [7.2, 0.8],
  [7.2, 2.3],
  [9.4, -3],
  [9.4, -1.5],
  [9.4, 0],
  [9.4, 1.5],
  [9.4, 3],
  [11.6, -2.3],
  [11.6, -0.8],
  [11.6, 0.8],
  [11.6, 2.3],
];

// 7 ─ tea terraces: three runs down the hill, with a chute from each to the next
const terraces = lane([
  { x: -0.7, z: 0, w: 2.2, y: 1.6 },
  { x: 6, z: 0, w: 2.2, y: 1.6 },
  { x: 8.6, z: 0.7, w: 2.2, y: 1.45, bank: -0.4 },
  { x: 9.6, z: 2.4, w: 2.2, y: 1.2, bank: -0.45 },
  { x: 8.6, z: 4.1, w: 2.2, y: 0.95, bank: -0.4 },
  { x: 6, z: 4.8, w: 2.2, y: 0.8 },
  { x: 2.4, z: 4.8, w: 2.2, y: 0.8 },
  { x: 0, z: 5.5, w: 2.2, y: 0.65, bank: 0.4 },
  { x: -1, z: 7.2, w: 2.2, y: 0.4, bank: 0.45 },
  { x: 0, z: 8.9, w: 2.2, y: 0.15, bank: 0.4 },
  { x: 2.6, z: 9.6, w: 2.2 },
  { x: 7, z: 9.6, w: 2.4 },
]);
const chuteA = lane([
  { x: 4.6, z: 0.7, w: 1.1, y: 1.6 },
  { x: 4.6, z: 1.5, w: 1.1, y: 1.6 },
  { x: 4.6, z: 3.4, w: 1.1, y: 0.8 },
  { x: 4.6, z: 4.2, w: 1.1, y: 0.8 },
]);
const chuteB = lane([
  { x: 4.6, z: 5.4, w: 1.1, y: 0.8 },
  { x: 4.6, z: 6.3, w: 1.1, y: 0.8 },
  { x: 4.6, z: 8.2, w: 1.1 },
  { x: 4.6, z: 9, w: 1.1 },
]);
const terraceEnd = disc(8.4, 9.6, 1.9);

// 8 ─ sliding doors: straight through as they open, or down the garden path
const doorLane = lane([
  { x: -0.7, z: 0, w: 2.8 },
  { x: 14, z: 0, w: 2.8 },
]);
const gardenPath = lane([
  { x: 2.6, z: 0.9, w: 1.4 },
  { x: 4.6, z: 3, w: 1.4, bank: -0.25 },
  { x: 8.6, z: 3.9, w: 1.4, bank: -0.25 },
  { x: 12.4, z: 3, w: 1.4, bank: -0.25 },
  { x: 14.6, z: 0.9, w: 1.4 },
]);
const doorEnd = disc(15.4, 0, 2.3);
const door = (id: string, x: number, period: number, phase: number): Obstacle => ({
  type: 'mover',
  id,
  size: [0.2, 0.7, 1.4],
  from: [x, 0.35, -0.7],
  to: [x, 0.35, 0.7],
  period,
  rotY: 0,
  role: 'block',
  phase,
});

// 9 ─ the finale by lantern light: up through the gates, then the bell or the long way down
const climb = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 5, z: 0, w: 2.4 },
  { x: 10.4, z: 0, w: 2.4, y: 1.5 },
  { x: 12.4, z: 0, w: 2.4, y: 1.5 },
]);
const summit = disc(13.4, 0, 2.1, 1.5);
const bellRun = lane([
  { x: 14.6, z: 0, w: 1.4, y: 1.5 },
  { x: 16.4, z: 0, w: 1.4, y: 1.45 },
  { x: 20.4, z: 0, w: 1.4 },
  { x: 24, z: 0, w: 1.4 },
]);
const longRun = lane([
  { x: 13.6, z: 0.9, w: 1.8, y: 1.5 },
  { x: 14.4, z: 3.8, w: 1.8, y: 1.35, bank: 0.35 },
  { x: 17.2, z: 5.8, w: 1.8, y: 1, bank: 0.45 },
  { x: 21, z: 5.6, w: 1.8, y: 0.5, bank: 0.45 },
  { x: 24, z: 3.6, w: 1.8, y: 0.1, bank: 0.35 },
  { x: 25, z: 1, w: 1.8 },
]);
const finaleEnd = disc(25.4, 0, 2.4);

const at = (x: number, z: number): Vec3 => [x, 0, z];

/**
 * World 6 — Sakura Valley. The day goes by as you play: golden hour at the first tee, the light
 * sinking over the tea terraces, and the finale by lantern light.
 */
export const sakura: CourseInput = {
  id: 'sakura',
  name: 'Sakura Valley',
  world: 'sakura',
  description: 'Cherry blossom, red gates and a snowy mountain over a still lake.',
  theme: {
    skyTop: '#6f8fe0',
    skyBottom: '#ffe3ea',
    fog: '#f3d9df',
    fogNear: 70,
    fogFar: 260,
    floorA: '#6fb04f',
    floorB: '#5f9f45',
    wall: '#7a4a35',
    wallTop: '#3a3b44',
    block: '#c8372d',
    ground: '#7ba35a',
    water: '#3f8fa8',
    sun: '#fff0dc',
    sunIntensity: 2.4,
    ambient: '#f2e6ff',
    decorKit: 'sakura',
    music: {
      root: 62,
      scale: 'pentatonic',
      bpm: 84,
    },
  },
  holes: [
    makeHole({
      id: H(1),
      name: 'First Blossom',
      par: 2,
      fairway: false,
      points: [
        [0, 0, 0],
        [13.6, 0, 5],
      ],
      path: route(first),
      cup: [13.6, 0, 5],
      solids: greens([first]),
      tip: 'Roll it gently along the curve. The slope behind the cup sends a long putt back.',
      collectibles: coinLine(H(1), [3, 0, 0], [7, 0, 0.6], 4),
    }),
    makeHole({
      id: H(2),
      name: 'Through the Gates',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [17.4, 0.9, 4.4],
      ],
      path: route(gates),
      cup: [17.4, 0.9, 4.4],
      solids: greens([gates], { wallH: 0.46 }),
      zones: [
        zone('boost', 3.6, 0, 1.2, 1.1, 0, { dir: 0, strength: 8.5 }),
        zone('boost', 11, -0.35, 1.2, 1, 0.9, { dir: 0.42, strength: 5.5 }),
      ],
      tip: 'The gates hurry your ball along. A soft putt through both rolls up to the cup.',
      collectibles: [
        ...coinLine(H(2), [1.8, 0, 0], [5, 0, 0], 3),
        ...coinLine(H(2), [13.4, 0.9, 0.7], [16, 0.9, 3], 3),
      ],
      decor: [gate(3.6, 0), gate(7.2, 0), gate(11, 0.1, 0.1)],
    }),
    makeHole({
      id: H(3),
      name: 'Moon Bridge',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [16, 0, 0],
      ],
      path: route(bridgeTee, moonBridge, [16, 0, 0]),
      cup: [16, 0, 0],
      solids: greens([bridgeTee, bridgeStart, moonBridge, pondBank, bridgeEnd], {
        open: (x, z) => x > 5.4 && x < 13.2 && Math.abs(z) < 0.8,
      }),
      zones: [zone('water', 9.3, -0.6, 7.8, 7.4, 0)],
      tip: 'Firm enough to crest the bridge, soft enough to stop. Or take the bank round the pond.',
      collectibles: [
        ...coinLine(H(3), [6.4, 0.4, 0], [12, 0.4, 0], 5).map((c, i) =>
          i === 2 ? { ...c, pos: [c.pos[0], 1.1, c.pos[2]] as Vec3 } : c,
        ),
        item(H(3), 'gem', 9.2, 0.2, -4.7),
      ],
      decor: [lamp(3.2, 2.5), lamp(15.4, 3)],
    }),
    makeHole({
      id: H(4),
      name: 'The Raked Garden',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [18.4, 0, 2.9],
      ],
      path: route(gardenTee, at(9, 1.4), gardenOut, [18.4, 0, 2.9]),
      cup: [18.4, 0, 2.9],
      solids: [
        ...greens([gardenTee, garden, gardenOut, gardenEnd]),
        ...[onPath(7.6, 1.15), onPath(10.2, -1.1), onPath(10.6, 2.3), onPath(7.4, -2.3)].map(([x, z], i) =>
          pillar(x, z, i < 2 ? 0.8 : 0.6, 0, 0.4, STONE),
        ),
      ],
      zones: [
        zone('sand', ...onPath(9, 1.75), 5, 2.2, 0, { rotY: -PATH }),
        zone('sand', ...onPath(9, -1.6), 5, 2.2, 0, { rotY: -PATH }),
      ],
      tip: 'Thread the clean path between the stones, or let the round wall carry you past the sand.',
      collectibles: [
        ...[5.6, 7.4, 9.2, 11].map((s) => item(H(4), 'coin', onPath(s, 0)[0], 0, onPath(s, 0)[1])),
        item(H(4), 'coin', 9, 0, 4.9),
        item(H(4), 'coin', 9, 0, -3.1),
      ],
      decor: [
        ...[onPath(7.6, 1.15), onPath(10.2, -1.1)].map(([x, z]) => decor('sakura:stone', x, 0, z, 0.95)),
        ...[onPath(10.6, 2.3), onPath(7.4, -2.3)].map(([x, z]) => decor('sakura:stone', x, 0, z, 0.72)),
        lamp(14.6, 5),
      ],
    }),
    makeHole({
      id: H(5),
      name: 'The Long Spiral',
      par: 4,
      fairway: false,
      points: [
        [0, 1.8, 0],
        [SPIRAL.x, 0, SPIRAL.z],
      ],
      path: route(spiral, at(SPIRAL.x, SPIRAL.z)),
      cup: at(SPIRAL.x, SPIRAL.z),
      solids: greens([spiral, spiralEnd], { wallH: 0.46 }),
      tip: 'Hit it hard and hold on: the bank carries the ball round and down into the middle.',
      collectibles: [
        ...coinLine(H(5), [1.6, 1.8, 0], [4.4, 1.8, 0], 3),
        item(H(5), 'coin', SPIRAL.x + 5.1, 1.45, SPIRAL.z),
        item(H(5), 'coin', SPIRAL.x, 1.15, SPIRAL.z + 4.4),
        item(H(5), 'gem', SPIRAL.x - 3.8, 0.85, SPIRAL.z),
      ],
      decor: [gate(3.2, 0)],
    }),
    makeHole({
      id: H(6),
      name: 'Bamboo Grove',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [18.2, 0, 0.4],
      ],
      path: route(groveTee, at(8.3, 0.75), at(10.5, 0.75), groveOut, [18.2, 0, 0.4]),
      cup: [18.2, 0, 0.4],
      solids: [
        ...greens([groveTee, grove, groveOut, groveEnd]),
        ...STEMS.map(([x, z]) => pillar(x, z, 0.2, 0, 5.2, BAMBOO)),
      ],
      tip: 'Aim for a gap, not a stem. Something golden is hiding at the edge of the grove…',
      collectibles: [
        ...coinLine(H(6), [2.4, 0, 0], [5.6, 0, 0], 3),
        item(H(6), 'coin', 8.3, 0, 0.8),
        item(H(6), 'coin', 10.5, 0, -0.8),
        item(H(6), 'golden', 9.4, 0, 3.8),
      ],
      decor: STEMS.map(([x, z], i) => decor('sakura:bamboo', x, 0, z, 0.8 + (i % 3) * 0.12, i * 1.7)),
    }),
    makeHole({
      id: H(7),
      name: 'Tea Terraces',
      par: 4,
      mood: 'dusk',
      fairway: false,
      points: [
        [0, 1.6, 0],
        [8.8, 0, 9.6],
      ],
      path: route(terraces, [8.8, 0, 9.6]),
      cup: [8.8, 0, 9.6],
      solids: [
        ...greens([terraces, chuteA, chuteB, terraceEnd], { wallH: 0.46 }),
        // A putt into this wedge turns straight down the first chute.
        block(5.35, -0.45, 1.3, 0.2, 1.6, 0.45, -Math.PI / 4, '#c8372d'),
      ],
      tip: 'Follow the rows round both bends, or bank off the red wedge and drop down the chutes.',
      collectibles: [
        ...coinLine(H(7), [1.4, 1.6, 0], [3.6, 1.6, 0], 3),
        item(H(7), 'coin', 9.5, 1.45, 2.4),
        item(H(7), 'gem', 4.6, 1.2, 2.4),
        item(H(7), 'coin', 4.6, 0.4, 7.2),
        ...coinLine(H(7), [2.6, 0, 9.6], [6, 0, 9.6], 3),
      ],
      decor: [lamp(-2.2, 4), lamp(10.9, 8)],
    }),
    makeHole({
      id: H(8),
      name: 'Sliding Doors',
      par: 3,
      mood: 'dusk',
      fairway: false,
      points: [
        [0, 0, 0],
        [16, 0, 0],
      ],
      path: route(doorLane, [16, 0, 0]),
      cup: [16, 0, 0],
      solids: [...greens([doorLane, gardenPath, doorEnd]), dome(8.6, 3.9, 0.1, 0.9, 0.12)],
      obstacles: [door('d1', 5, 4.2, 0), door('d2', 8, 4.2, 0.33), door('d3', 11, 4.2, 0.66)],
      tip: 'Each door leaves one side open. Time a straight putt, or wander down the garden path.',
      collectibles: [
        ...coinLine(H(8), [3.4, 0, -0.5], [12.6, 0, -0.5], 4),
        ...coinLine(H(8), [5.6, 0.1, 3.4], [11.6, 0.1, 3.4], 3),
      ],
      decor: [
        gate(13.4, 0, 0, 1.3),
        string(6.5, 0, 1.2, 4.2),
        string(15.6, 0, 0, 3.2),
        lamp(1.4, 2.6),
        lamp(17, 3.2),
      ],
    }),
    makeHole({
      id: H(9),
      name: 'Festival of Lanterns',
      par: 4,
      mood: 'night',
      fairway: false,
      points: [
        [0, 0, 0],
        [26.2, 0, 0],
      ],
      path: route(climb, at(13.4, 0), bellRun, [26.2, 0, 0]).map((p): Vec3 =>
        p[0] === 13.4 && p[1] === 0 ? [13.4, 1.5, 0] : p,
      ),
      cup: [26.2, 0, 0],
      solids: greens([climb, summit, bellRun, longRun, finaleEnd], { wallH: 0.46 }),
      zones: [zone('boost', 4, 0, 1.4, 1.3, 0, { dir: 0, strength: 9 })],
      obstacles: [
        {
          type: 'pendulum',
          id: 'bell',
          pos: [22, 0, 0],
          width: 1.4,
          period: 2.8,
          swing: 1,
          rotY: 0,
          phase: 0,
        },
      ],
      tip: 'Through the gates and up the hill. Then past the swinging bell, or the long way by the lanterns.',
      collectibles: [
        ...coinLine(H(9), [1.8, 0, 0], [5.4, 0, 0], 3),
        ...coinLine(H(9), [16.6, 1.4, 0], [19, 0.6, 0], 2),
        item(H(9), 'crate', 13.6, 1.5, -1.5),
        item(H(9), 'gem', 19.2, 0.95, 5.9),
        ...coinLine(H(9), [22.4, 0.45, 4.8], [24.2, 0.2, 3.4], 2),
      ],
      decor: [
        gate(4, 0, 0, 1.25),
        gate(7, 0, 0, 1.3),
        gate(10, 0, 0, 1.4),
        string(1.6, 0.2, 0, 2.2),
        string(13.4, 1.5, 0, 3),
        string(18, 0.9, 0, 2),
        string(21.4, 0.9, 5.4, 2.4, 0.5),
        string(25.4, 0.2, 0, 3.4),
        lamp(28.2, 2),
        lamp(16, 2.4),
        lamp(24.6, -3.2),
      ],
    }),
  ],
};
