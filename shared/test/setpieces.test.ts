import { beforeAll, describe, expect, it } from 'vitest';
import { DT } from '../src/config';
import { HopperMatch } from '../src/hopper/HopperMatch';
import { stageHole } from '../src/hopper/generate';
import { setPieceFor } from '../src/hopper/setpieces';
import type { StageSpec } from '../src/hopper/defs';
import { Simulation, initPhysics } from '../src/sim/Simulation';
import { solveHole } from '../src/solver';
import type { Vec3 } from '../src/schema';

const piece = (name: string, seed: number) => {
  const m = new HopperMatch({ seed, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
  return stageHole(seed, 3, m.makeSpec(3, null, null, 0), undefined, name);
};

describe('set-piece holes', () => {
  beforeAll(initPhysics);

  it('never lets the lighthouse beam keep a ball going for ever', () => {
    const h = piece('lighthouse', 2);
    const beam = h.obstacles.find((o) => o.type === 'spinner')!;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const sim = new Simulation(h);
      sim.addBall('a', [beam.pos[0] + Math.cos(a) * 2.65, 0.17, beam.pos[2] + Math.sin(a) * 2.65]);
      let still = 0,
        best = 0;
      for (let t = 0; t < 40 / DT && best < 3; t++) {
        sim.step();
        const phase = sim.getBall('a')!.phase;
        still = phase === 'moving' ? 0 : still + DT;
        best = Math.max(best, still);
      }
      expect(best, `ball dropped at ${k * 45} degrees`).toBeGreaterThanOrEqual(3);
    }
  });

  it('can still be putted round the lighthouse', () => {
    for (const seed of [1, 2, 3]) {
      const h = piece('lighthouse', seed);
      expect(solveHole(h, { maxStrokes: h.par + 5 }).holed, `seed ${seed}`).toBe(true);
    }
  }, 120_000);

  it('never offers one set piece twice at a fork, or on two holes running', () => {
    const at = (seed: number, index: number, variant: number) =>
      setPieceFor(seed, index, { kind: 'hole', sector: 0, world: 'meadow', depth: Math.min(15, index), variant, omen: null, reward: null, shaping: [] });
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++)
      for (let i = 0; i < 12; i++) {
        const here = [0, 1, 2].map((v) => at(seed, i, v)).filter((p) => p !== null);
        expect(new Set(here).size).toBe(here.length);
        for (const p of here) {
          seen.add(p);
          for (const v of [0, 1, 2]) expect(at(seed, i + 1, v)).not.toBe(p);
        }
      }
    expect(seen.size).toBe(6);
  });

  it('turns up the heat in prestige: faster machinery and more of it', () => {
    const m = new HopperMatch({ seed: 2, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
    const at = (loop: number, name: string) => {
      const spec: StageSpec = { ...m.makeSpec(3, null, null, 0), kind: 'hole', depth: 10, omen: null, loop };
      return stageHole(2, 3, spec, 0, name);
    };
    const beam = (loop: number) => at(loop, 'lighthouse').obstacles.find((o) => o.type === 'spinner')!;
    expect(beam(1).speed).toBeCloseTo(beam(0).speed * 1.25);
    const extras = (loop: number) =>
      ['castle', 'cascade', 'flyover'].map((p) => at(loop, p).obstacles.filter((o) => o.id.startsWith('heat')).length);
    expect(extras(0)).toEqual([0, 0, 0]);
    expect(extras(1).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(3);
  });

  it('carries a ball down each pipe, without jumping, to its spout', () => {
    const h = piece('pipes', 2);
    for (const o of h.obstacles) {
      if (o.type !== 'teleporter') continue;
      const sim = new Simulation(h);
      sim.addBall('a', [o.a[0] - 0.9, o.a[1] + 0.17, o.a[2]]);
      sim.step();
      sim.shoot('a', 1, 0, 0.22);
      let last: Vec3 = sim.getBall('a')!.pos,
        entered = -1,
        out = -1;
      for (let t = 0; t < 6 / DT && out < 0; t++) {
        sim.step();
        const b = sim.getBall('a')!;
        if (entered < 0 && sim.events.some((e) => e.type === 'teleport')) entered = t;
        sim.events.length = 0;
        if (entered >= 0) expect(Math.hypot(b.pos[0] - last[0], b.pos[1] - last[1], b.pos[2] - last[2])).toBeLessThan(0.2);
        if (entered >= 0 && Math.hypot(b.pos[0] - o.b[0], b.pos[2] - o.b[2]) < 0.5 && b.pos[1] < o.b[1] + 0.3) out = t;
        last = b.pos;
      }
      expect(entered, o.id).toBeGreaterThanOrEqual(0);
      // Long enough to watch.
      expect((out - entered) * DT, o.id).toBeGreaterThan(0.5);
    }
  });
});
