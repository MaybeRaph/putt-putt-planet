import type { CourseInput } from '../schema';
import { coinLine, makeHole } from './builder';
import { greens, lane, route } from './shapes';

const H = (n: number) => `lagoon-${n}`;

const first = lane([
  { x: -0.7, z: 0, w: 2.4 },
  { x: 4, z: 0, w: 2.4 },
  { x: 8, z: 0.8, w: 2.4, bank: -0.25 },
  { x: 11.5, z: 3, w: 2.6 },
  { x: 14, z: 5.4, w: 3.4 },
  { x: 15.6, z: 7, w: 2.8, y: 0.4 },
]);

/** Lagoon Isles. */
export const lagoon: CourseInput = {
  id: 'lagoon',
  name: 'Lagoon Isles',
  world: 'lagoon',
  description: 'Docks, sandbars and see-through water under green peaks.',
  theme: {
    skyTop: '#2f8fe8',
    skyBottom: '#dff6ff',
    fog: '#cdeaf4',
    fogNear: 110,
    fogFar: 560,
    floorA: '#5cc464',
    floorB: '#4cb257',
    wall: '#d9b98a',
    wallTop: '#f0dcb4',
    block: '#e79a52',
    ground: '#f0dcae',
    water: '#19c4cb',
    sun: '#fff6e0',
    sunIntensity: 2.6,
    ambient: '#d8f2ff',
    decorKit: 'lagoon',
    music: {
      root: 65,
      scale: 'major',
      bpm: 100,
    },
  },
  holes: [
    makeHole({
      id: H(1),
      name: 'Shallow End',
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
