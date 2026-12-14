import { beforeAll, describe, expect, it } from 'vitest';
import { HopperMatch } from '../src/hopper/HopperMatch';
import { REST_CRATES, REST_SHOP, atRestShop, stageHole } from '../src/hopper/generate';
import { Simulation, initPhysics } from '../src/sim/Simulation';
import type { Hole, Vec3 } from '../src/schema';

beforeAll(async () => {
  await initPhysics();
});

function restStop(seed: number): Hole {
  const m = new HopperMatch({ seed, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
  return stageHole(seed, 4, m.makeSpec(4, null, null, 0));
}

/** One straight putt from the tee at (x, z): where it ends, what it picked up, what it hit. */
function putt(hole: Hole, x: number, z: number, power: number) {
  const sim = new Simulation(hole);
  sim.addBall('a');
  sim.step();
  sim.shoot('a', x - hole.tee[0], z - hole.tee[2], power);
  const got: string[] = [];
  let walls = 0;
  for (let i = 0; i < 900 && sim.getBall('a')!.phase === 'moving'; i++) {
    sim.step();
    for (const e of sim.events.splice(0)) {
      if (e.type === 'collect') got.push(e.item);
      if (e.type === 'wall') walls++;
    }
  }
  const pos = [...sim.getBall('a')!.pos] as Vec3;
  sim.dispose();
  return { pos, got, walls };
}

const POWERS = Array.from({ length: 30 }, (_, i) => 0.2 + i * 0.02);

describe('the rest-stop shop stall', () => {
  it('has a stall on the green that a putt from the tee can park in', () => {
    const hole = restStop(2);
    expect(hole.obstacles.some((o) => o.type === 'landmark' && o.kind === 'stall')).toBe(true);
    const parked = POWERS.filter((p) => atRestShop(putt(hole, REST_SHOP[0] + 0.4, REST_SHOP[2], p).pos));
    // A generous target: a good spread of strengths ends up there.
    expect(parked.length).toBeGreaterThanOrEqual(4);
  });

  it('leaves a straight, clear putt at every crate', () => {
    const hole = restStop(2);
    REST_CRATES.forEach((c, i) => {
      const clean = POWERS.some((p) => {
        const r = putt(hole, c[0], c[2], p);
        return r.walls === 0 && r.got.some((id) => id.includes(`:rest${i}:`));
      });
      expect(clean, `crate ${i}`).toBe(true);
    });
  });
});
