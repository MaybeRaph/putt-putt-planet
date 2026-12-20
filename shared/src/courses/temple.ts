import type { CourseInput } from '../schema';
import { coinLine, makeHole } from './builder';
import { greens, lane, route } from './shapes';

const H = (n: number) => `temple-${n}`;

const first = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 4, z: 0, w: 2.4 },
  { x: 8, z: 0.8, w: 2.4, bank: -0.25 },
  { x: 11.5, z: 3, w: 2.6 },
  { x: 14, z: 5.4, w: 3.4 },
  { x: 15.6, z: 7, w: 2.8, y: 0.4 },
]);

/** Sky Temple. */
export const temple: CourseInput = {
  id: 'temple',
  name: 'Sky Temple',
  world: 'temple',
  description: 'Ancient stone islands above a sea of clouds.',
  theme: {
    skyTop: '#4f8fe0',
    skyBottom: '#ffeed8',
    fog: '#ece3da',
    fogNear: 110,
    fogFar: 560,
    floorA: '#79b368',
    floorB: '#69a25b',
    wall: '#d8ccb4',
    wallTop: '#efe6d2',
    block: '#cdbf9f',
    ground: '#86a86c',
    water: '#58b7d8',
    sun: '#fff2d8',
    sunIntensity: 2.5,
    ambient: '#e6eeff',
    decorKit: 'temple',
    music: {
      root: 57,
      scale: 'dorian',
      bpm: 76,
    },
  },
  holes: [
    makeHole({
      id: H(1),
      name: 'Step into the Sky',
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
