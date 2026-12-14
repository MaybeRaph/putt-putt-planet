import { beforeAll, describe, expect, it } from 'vitest';
import { getCourse } from '../src/courses';
import { HopperMatch } from '../src/hopper/HopperMatch';
import { stageHole } from '../src/hopper/generate';
import { Simulation, initPhysics } from '../src/sim/Simulation';
import { ShotPredictor } from '../src/sim/predict';
import type { Hole, Vec3 } from '../src/schema';

beforeAll(async () => {
  await initPhysics();
});

/** Holes with no moving machinery, where the preview should match the putt exactly. */
function stillHoles(): Hole[] {
  const holes: Hole[] = [];
  for (const id of ['meadow', 'candy', 'frozen', 'clockwork', 'space'])
    holes.push(...(getCourse(id)?.holes ?? []));
  for (let seed = 1; seed <= 6; seed++) {
    const m = new HopperMatch({ seed, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
    for (let i = 0; i < 14; i++) {
      const spec = m.makeSpec(i, null, null, 0);
      if (spec.kind !== 'rest') holes.push(stageHole(seed, i, spec));
    }
  }
  return holes.filter((h) =>
    h.obstacles.every((o) => o.type === 'bumper' || o.type === 'landmark' || o.type === 'loop'),
  );
}

describe('aim preview', () => {
  it('follows the path the ball really takes', () => {
    const holes = stillHoles();
    expect(holes.length).toBeGreaterThan(15);
    let shots = 0;
    let worst = 0;
    for (const hole of holes) {
      const real = new Simulation(hole);
      real.addBall('a');
      for (let i = 0; i < 30; i++) real.step(); // the green has been sitting a while
      const ghost = new ShotPredictor(hole);
      const aim = hole.path[1] ?? hole.cup;
      const towards = Math.atan2(aim[2] - hole.tee[2], aim[0] - hole.tee[0]);
      for (const [turn, power] of [
        [0, 0.35],
        [0.5, 0.55],
        [-0.8, 0.8],
      ]) {
        const from = [...real.getBall('a')!.pos] as Vec3;
        const dx = Math.cos(towards + turn),
          dz = Math.sin(towards + turn);
        const path = ghost.path(from, real.tick, dx, dz, power, 5.5, 0);
        real.shoot('a', dx, dz, power);
        let travelled = 0;
        let prev = from;
        for (let i = 1; i < path.length; i++) {
          real.step();
          const p = real.getBall('a')!.pos;
          travelled += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
          if (travelled > 5.4) break; // the preview's length
          prev = [...p] as Vec3;
          worst = Math.max(worst, Math.hypot(p[0] - path[i][0], p[2] - path[i][2]));
        }
        shots++;
        real.placeBall('a', from);
        real.events.length = 0;
      }
      real.dispose();
      ghost.dispose();
    }
    console.log(`aim preview: ${shots} putts, furthest from the real ball ${worst.toFixed(3)} m`);
    expect(worst).toBeLessThan(0.05);
  }, 120_000);
});
