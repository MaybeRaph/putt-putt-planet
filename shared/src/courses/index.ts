import { isFinishedWorld } from '../config';
import { CourseSchema, type Course, type CourseInput } from '../schema';
import { meadow } from './meadow';
import { candy } from './candy';
import { frozen } from './frozen';
import { clockwork } from './clockwork';
import { space } from './space';
import { sakura } from './sakura';
import { lagoon } from './lagoon';
import { temple } from './temple';

const RAW: CourseInput[] = [meadow, candy, frozen, clockwork, space, sakura, lagoon, temple];

/** Every course, unfinished ones too, validated once at module load. */
export const ALL_COURSES: Course[] = RAW.map((c) => CourseSchema.parse(c));

/** The courses players can see and play. */
export const COURSES: Course[] = ALL_COURSES.filter((c) => isFinishedWorld(c.world));

export function getCourse(id: string): Course | undefined {
  return ALL_COURSES.find((c) => c.id === id);
}

export { RAW as RAW_COURSES };
