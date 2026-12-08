import { beforeAll, describe, expect, it } from 'vitest';
import { COURSES, Match, SAFE_TEE_RADIUS, Simulation, initPhysics } from '../src';
import type { Hole } from '../src';

beforeAll(async () => {
  await initPhysics();
});

const hole = () => COURSES[0].holes[0];
const y = (h: Hole) => h.tee[1] + 0.17;
/** Unit direction from the tee toward the first bend of the fairway. */
function forward(h: Hole): [number, number] {
  const a = h.path[1] ?? h.cup;
  const l = Math.hypot(a[0] - h.tee[0], a[2] - h.tee[2]);
  return [(a[0] - h.tee[0]) / l, (a[2] - h.tee[2]) / l];
}
const at = (h: Hole, along: number): [number, number, number] => {
  const [fx, fz] = forward(h);
  return [h.tee[0] + fx * along, y(h), h.tee[2] + fz * along];
};
function run(sim: Simulation, steps: number) {
  for (let i = 0; i < steps; i++) sim.step();
}
const moved = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function pair(safeTee: boolean): Simulation {
  const sim = new Simulation(hole(), { ballsCollide: true, safeTee });
  sim.addBall('a');
  sim.addBall('b');
  return sim;
}

describe('safe tee in chaos mode', () => {
  it('lets a ball pass through another on the tee', () => {
    for (const safeTee of [false, true]) {
      const sim = pair(safeTee);
      const h = hole();
      // b sits just ahead of a, both on the tee.
      sim.placeBall('b', at(h, 0.5));
      const before = [...sim.getBall('b')!.pos];
      sim.shoot('a', ...forward(h), 0.35);
      run(sim, 90);
      if (safeTee) expect(moved(sim.getBall('b')!.pos, before)).toBeLessThan(0.01);
      else expect(moved(sim.getBall('b')!.pos, before)).toBeGreaterThan(0.2);
      sim.dispose();
    }
  });

  it('collides normally once both balls are clear of the tee', () => {
    const sim = pair(true);
    const h = hole();
    sim.placeBall('a', at(h, SAFE_TEE_RADIUS + 0.2));
    sim.placeBall('b', at(h, SAFE_TEE_RADIUS + 0.9));
    const before = [...sim.getBall('b')!.pos];
    sim.shoot('a', ...forward(h), 0.35);
    run(sim, 90);
    expect(moved(sim.getBall('b')!.pos, before)).toBeGreaterThan(0.2);
    sim.dispose();
  });

  it('is harmless again for a ball put back on the tee', () => {
    const sim = pair(true);
    const h = hole();
    sim.placeBall('a', at(h, SAFE_TEE_RADIUS + 1));
    run(sim, 5);
    sim.placeBall('a', at(h, 0));
    sim.placeBall('b', at(h, 0.5));
    const before = [...sim.getBall('b')!.pos];
    sim.shoot('a', ...forward(h), 0.35);
    run(sim, 90);
    expect(moved(sim.getBall('b')!.pos, before)).toBeLessThan(0.01);
    sim.dispose();
  });

  it('does not fling apart two balls that left the tee on top of each other', () => {
    const sim = pair(true);
    const h = hole();
    const spot = at(h, SAFE_TEE_RADIUS + 0.4);
    sim.placeBall('a', spot);
    sim.placeBall('b', spot);
    run(sim, 60);
    expect(moved(sim.getBall('a')!.pos, spot)).toBeLessThan(0.01);
    expect(moved(sim.getBall('b')!.pos, spot)).toBeLessThan(0.01);
    sim.dispose();
  });

  it('is on in a chaos match', () => {
    const players = [
      { id: 'a', name: 'a' },
      { id: 'b', name: 'b' },
    ];
    const match = new Match({ mode: 'versus', holes: [hole()], players, chaos: true });
    match.startHole(0);
    const start = [...match.sim.getBall('b')!.pos];
    const from = match.sim.getBall('a')!.pos;
    expect(match.shoot('a', start[0] - from[0], start[2] - from[2], 0.4)).toBe(true);
    for (let i = 0; i < 90; i++) match.step();
    expect(moved(match.sim.getBall('b')!.pos, start)).toBeLessThan(0.01);
  });
});
