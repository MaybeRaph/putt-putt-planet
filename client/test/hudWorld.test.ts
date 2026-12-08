import { describe, expect, it } from 'vitest';
import { COURSES, computeBounds, obstacleSolids, type Hole, type Solid } from '@ppp/shared';
import { Footprint } from '../src/rendering/footprint';
import { signSpot } from '../src/rendering/TeeSign';
import { windStrength } from '../src/rendering/WindViz';

function footprint(hole: Hole): Footprint {
  const all: Solid[] = [...hole.solids];
  for (const o of hole.obstacles) all.push(...obstacleSolids(o));
  const b = computeBounds(all);
  return new Footprint(all, hole.zones, b.min, b.max);
}

describe('in-world HUD', () => {
  it('finds a clear spot for the tee sign on every course hole', () => {
    const missing: string[] = [];
    for (const course of COURSES)
      for (const hole of course.holes) {
        const foot = footprint(hole);
        const spot = signSpot(
          hole.tee,
          hole.path[1] ?? hole.cup,
          (x, z, m) => foot.near(x, z, m),
          hole.decor,
        );
        if (!spot) missing.push(hole.id);
        else expect(foot.near(spot.x, spot.z, 0.15), hole.id).toBe(false);
      }
    expect(missing).toEqual([]);
  });

  it('tries the left of the tee first and reports which side it took', () => {
    const open = () => false;
    expect(signSpot([0, 0, 0], [5, 0, 0], open)?.side).toBe(-1);
    expect(signSpot([0, 0, 0], [5, 0, 0], open, [], { first: 1 })?.side).toBe(1);
    expect(signSpot([0, 0, 0], [5, 0, 0], () => true)).toBeNull();
  });

  it('scales wind visuals from calm to a full gale', () => {
    expect(windStrength([0, 0])).toBe(0);
    expect(windStrength([0.85, 0])).toBe(1);
    expect(windStrength([2, 2])).toBe(1);
    expect(windStrength([0, -0.425])).toBeCloseTo(0.5);
  });
});
