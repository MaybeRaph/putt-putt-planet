import { beforeAll, describe, expect, it } from 'vitest';
import {
  COURSES,
  HopperMatch,
  PHYSICS,
  SKELETON,
  Simulation,
  getCourse,
  initPhysics,
  obstaclePose,
  pendulumDims,
  rotateVec,
  solveHole,
  stageHole,
  type Hole,
  type Obstacle,
  type Vec3,
} from '../src/index';

beforeAll(async () => {
  await initPhysics();
});

/** Where the striking part of a hammer or rolling ball is as the hole starts. */
function headAtStart(o: Extract<Obstacle, { type: 'pendulum' | 'roller' }>): Vec3 {
  const pose = obstaclePose(o, 0);
  const arm = o.type === 'pendulum' ? pendulumDims(o).length : 0;
  const off = rotateVec(pose.q, [0, -arm, 0]);
  return [pose.p[0] + off[0], pose.p[1] + off[1], pose.p[2] + off[2]];
}

describe('v1.16 obstacles', () => {
  it('leaves a ball lying in the path of a hammer or roller on the course', () => {
    for (const c of COURSES)
      for (const h of c.holes)
        for (const o of h.obstacles) {
          if (o.type !== 'pendulum' && o.type !== 'roller') continue;
          const mid: Vec3 =
            o.type === 'roller'
              ? [(o.from[0] + o.to[0]) / 2, o.from[1], (o.from[2] + o.to[2]) / 2]
              : o.pos;
          // Across the path of the thing: a pendulum swings across its fairway, a roller along its run.
          const across =
            o.type === 'roller'
              ? Math.atan2(o.to[2] - o.from[2], o.to[0] - o.from[0])
              : o.rotY + Math.PI / 2;
          const head = headAtStart(o);
          for (let d = -0.7; d <= 0.71; d += 0.35) {
            const spot: Vec3 = [mid[0] + Math.cos(across) * d, mid[1], mid[2] + Math.sin(across) * d];
            // A ball can't start inside the machine.
            if (Math.hypot(spot[0] - head[0], spot[1] + PHYSICS.ballRadius - head[1], spot[2] - head[2]) < 0.6)
              continue;
            const sim = new Simulation(h);
            sim.addBall('b', [spot[0], spot[1] + PHYSICS.ballRadius + 0.01, spot[2]]);
            let lost = false;
            let top = 0;
            for (let t = 0; t < 900; t++) {
              sim.step();
              for (const e of sim.events.splice(0)) if (e.type === 'water' || e.type === 'oob') lost = true;
              top = Math.max(top, sim.getBall('b')!.pos[1] - spot[1]);
            }
            sim.dispose();
            expect(lost, `${h.id} ${o.id} at ${d.toFixed(2)} lost`).toBe(false);
            expect(top, `${h.id} ${o.id} at ${d.toFixed(2)} thrown`).toBeLessThan(0.7);
          }
        }
  });

  it('a magnet bends a rolling ball and lets a still one be', () => {
    const base = getCourse('meadow')!.holes[0];
    const hole: Hole = {
      ...base,
      collectibles: [],
      obstacles: [{ type: 'magnet', id: 'm', pos: [4, 0, 0.6], radius: 2, strength: 4, period: 0, phase: 0 }],
    };
    const run = (power: number, from: Vec3) => {
      const sim = new Simulation(hole);
      sim.addBall('b', from);
      if (power > 0) sim.shoot('b', 1, 0, power);
      let z = 0;
      for (let t = 0; t < 600; t++) {
        sim.step();
        z = Math.max(z, sim.getBall('b')!.pos[2]);
      }
      const pos = sim.getBall('b')!.pos.slice();
      sim.dispose();
      return { z, pos };
    };
    expect(run(0.45, [1, PHYSICS.ballRadius + 0.01, 0]).z).toBeGreaterThan(0.1);
    const still = run(0, [3, PHYSICS.ballRadius + 0.01, 0]).pos;
    expect(still[0]).toBeCloseTo(3, 2);
    expect(still[2]).toBeCloseTo(0, 2);
  });

  it('keeps every hammer clear of the green at the bottom of its swing', () => {
    for (const width of [1.6, 2.4, 3.4]) {
      const { pivot, head, length } = pendulumDims({
        type: 'pendulum',
        id: 'p',
        pos: [0, 0, 0],
        rotY: 0,
        width,
        period: 2.8,
        swing: 1,
        phase: 0,
      });
      expect(pivot - length - head[1] / 2).toBeGreaterThan(0.02);
    }
  });

  // The holes rebuilt around a single trick: if the trick can't be done the hole can't be finished.
  it.each([
    ['candy', 3, 'sundae bowl'],
    ['clockwork', 6, 'spring pad'],
    ['space', 5, 'corkscrew'],
    ['frozen', 2, 'ice chute'],
  ])('solver completes %s hole %i (%s)', (courseId, n) => {
    const h = getCourse(courseId)!.holes[n - 1];
    const r = solveHole(h, { angles: 24 });
    expect(r.holed).toBe(true);
    expect(r.strokes).toBeLessThanOrEqual(h.par + 1);
  });

  it('turns up on Planet Hopper stages', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const m = new HopperMatch({
        seed,
        players: [{ id: 'a', name: 'A' }],
        upgrades: {},
        keepsakes: [],
      });
      for (let i = 0; i < SKELETON.length; i++)
        for (const o of stageHole(seed, i, m.makeSpec(i, null, null, 1)).obstacles) seen.add(o.type);
    }
    for (const type of ['pendulum', 'roller', 'magnet']) expect(seen, type).toContain(type);
  });
});
