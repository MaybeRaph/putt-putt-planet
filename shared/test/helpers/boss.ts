import type { Simulation } from '../../src/sim/Simulation';

/** Tests that only want a boss hole finished: every lock off, so the cup takes a ball. */
export function openCup(sim: Simulation): void {
  const locks = sim.hole.boss?.locks ?? [];
  sim.setBroken(locks.map((_, lock) => ({ lock, tick: sim.tick })));
}
