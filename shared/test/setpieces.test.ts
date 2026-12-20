import { beforeAll, describe, expect, it } from 'vitest';
import { DT } from '../src/config';
import { HopperMatch } from '../src/hopper/HopperMatch';
import { dealtCard, stageHole } from '../src/hopper/generate';
import { SKELETON, type StageSpec } from '../src/hopper/defs';
import { PIECES } from '../src/hopper/setpieces';
import { ROUTE_IDS, lastRouteFeatures } from '../src/hopper/routes';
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

  it('never repeats a layout in a run, at a fork, or on two holes running', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const m = new HopperMatch({ seed, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
      const golf = SKELETON.map((_, i) => i).filter((i) => SKELETON[i].kind !== 'rest');
      const at = (i: number, v: number) => dealtCard(seed, i, m.makeSpec(i, null, null, v)).id;
      // Whatever mix of the two usual doors a team takes, every hole of the run is a new layout.
      const doors = [0, 1].flatMap((v) => golf.map((i) => at(i, v)));
      expect(new Set(doors).size, `seed ${seed}`).toBe(doors.length);
      doors.forEach((d) => seen.add(d));
      for (const i of golf) {
        const here = [0, 1, 2].map((v) => at(i, v));
        expect(new Set(here).size).toBe(3);
        // Rerolls bring three new ones each time, and the third door is never next door's.
        const again = [10, 11, 12, 20, 21, 22].map((v) => at(i, v));
        expect(new Set([...here, ...again]).size).toBe(9);
        if (golf.includes(i + 1)) for (const v of [0, 1, 2]) expect(here).not.toContain(at(i + 1, v));
      }
    }
    for (const id of [...PIECES.map((p) => p.id), ...ROUTE_IDS]) expect(seen).toContain(id);
  });

  it('draws routes that never cross themselves, and no two alike', () => {
    for (const id of ROUTE_IDS) {
      const shapes = new Set<string>();
      for (let seed = 1; seed <= 12; seed++)
        for (const depth of [1, 8, 15]) {
          const m = new HopperMatch({ seed, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
          const h = stageHole(seed, 3, { ...m.makeSpec(3, null, null, 0), depth }, 0, id);
          expect(lastRouteFeatures.clear, `${id} ${seed} ${depth}`).toBe(true);
          shapes.add(h.path.map((p) => p.map((v) => v.toFixed(1)).join()).join(' '));
        }
      expect(shapes.size, id).toBeGreaterThanOrEqual(35);
    }
  });

  it('can be holed, whatever the layout', () => {
    const ids = [...PIECES.map((p) => p.id), ...ROUTE_IDS];
    ids.forEach((id, k) => {
      const m = new HopperMatch({
        seed: k + 1,
        players: [{ id: 'a', name: 'A' }],
        upgrades: {},
        keepsakes: [],
      });
      const h = stageHole(k + 1, 3, { ...m.makeSpec(3, null, null, 0), depth: (k * 4) % 16 }, 0, id);
      const r = solveHole(h, { maxStrokes: h.par + 2, angles: 36 });
      expect(r.holed, `${id} ${h.name}`).toBe(true);
    });
  }, 240_000);

  it('turns up the heat in prestige: faster machinery and more of it', () => {
    const m = new HopperMatch({ seed: 2, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
    const at = (loop: number, name: string) => {
      const spec: StageSpec = { ...m.makeSpec(3, null, null, 0), kind: 'hole', depth: 10, omen: null, loop };
      return stageHole(2, 3, spec, 0, name);
    };
    const beam = (loop: number) => at(loop, 'lighthouse').obstacles.find((o) => o.type === 'spinner')!;
    expect(beam(1).speed).toBeCloseTo(beam(0).speed * 1.25);
    const extras = (loop: number) =>
      ['castle', 'cascade', 'flyover'].map(
        (p) => at(loop, p).obstacles.filter((o) => o.id.startsWith('heat')).length,
      );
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
        if (entered >= 0)
          expect(Math.hypot(b.pos[0] - last[0], b.pos[1] - last[1], b.pos[2] - last[2])).toBeLessThan(0.2);
        if (entered >= 0 && Math.hypot(b.pos[0] - o.b[0], b.pos[2] - o.b[2]) < 0.5 && b.pos[1] < o.b[1] + 0.3)
          out = t;
        last = b.pos;
      }
      expect(entered, o.id).toBeGreaterThanOrEqual(0);
      // Long enough to watch.
      expect((out - entered) * DT, o.id).toBeGreaterThan(0.5);
    }
  });
});
