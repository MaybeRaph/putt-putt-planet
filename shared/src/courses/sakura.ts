import type { CourseInput } from '../schema';
import { coinLine, makeHole } from './builder';
import { greens, lane, route } from './shapes';

const H = (n: number) => `sakura-${n}`;

const first = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 4, z: 0, w: 2.4 },
  { x: 8, z: 0.8, w: 2.4, bank: -0.25 },
  { x: 11.5, z: 3, w: 2.6 },
  { x: 14, z: 5.4, w: 3.4 },
  { x: 15.6, z: 7, w: 2.8, y: 0.4 },
]);

/** Sakura Valley. */
export const sakura: CourseInput = {
  id: 'sakura',
  name: 'Sakura Valley',
  world: 'sakura',
  description: 'Cherry blossom, red gates and a snowy mountain over a still lake.',
  theme: {
    skyTop: '#6f8fe0',
    skyBottom: '#ffe3ea',
    fog: '#f3d9df',
    fogNear: 45,
    fogFar: 170,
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
      collectibles: coinLine(H(1), [3, 0, 0], [7, 0, 0.6], 4),
    }),
  ],
};
