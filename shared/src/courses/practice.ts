import { CourseSchema, type Course, type Hole, type Vec3 } from '../schema';
import { makeHole, room } from './builder';
import { COURSES, getCourse } from './index';

/** Half the width of the lobby green's floor. */
const HALF_W = 2.3;
const CUP: Vec3 = [7.6, 0, 0];

const holeInput = {
  ...makeHole({
    id: 'lobby-green',
    name: 'Practice Green',
    par: 2,
    fairway: false,
    points: [[0, 0, 0], CUP],
    solids: room(-1.4, -HALF_W, 9.4, HALF_W, 0),
    // Bumpers off the straight line: sinking one to ready up stays easy, knocking about stays fun.
    obstacles: [
      { type: 'bumper', id: 'g1', pos: [4.2, 0, -1.25], radius: 0.34, height: 0.4, strength: 1, phase: 0 },
      { type: 'bumper', id: 'g2', pos: [4.2, 0, 1.25], radius: 0.34, height: 0.4, strength: 1, phase: 0 },
      { type: 'bumper', id: 'g3', pos: [8.6, 0, -1.6], radius: 0.28, height: 0.4, strength: 1, phase: 0 },
    ],
  }),
  // A generous cup.
  cupScale: 1.25,
};

/** The practice green dressed in a world's colours (the one the host has picked). */
export function greenCourse(courseId: string): Course {
  const look = getCourse(courseId) ?? COURSES[0];
  return CourseSchema.parse({
    id: 'lobby',
    name: 'Practice Green',
    world: look.world,
    description: 'Warm up while your friends arrive.',
    theme: look.theme,
    holes: [holeInput],
  });
}

export const greenHole = (): Hole => greenCourse(COURSES[0].id).holes[0];

/** Where each of the six seats tees up, side by side. */
export const GREEN_SPOTS: readonly Vec3[] = [0, -0.62, 0.62, -1.24, 1.24, -1.86].map(
  (z) => [0, 0.17, z] as Vec3,
);
