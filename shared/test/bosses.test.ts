import { beforeAll, describe, expect, it } from 'vitest';
import { DT, PHYSICS } from '../src/config';
import { HopperMatch } from '../src/hopper/HopperMatch';
import { BOSS_NAMES, stageHole } from '../src/hopper/generate';
import { SKELETON } from '../src/hopper/defs';
import { ScoreStateSchema } from '../src/protocol';
import type { Hole, Obstacle, Vec3 } from '../src/schema';
import {
  JOIN_TIME,
  bossClock,
  bridgeAt,
  joined,
  lockAt,
  locksLeft,
  machinePose,
  shutterAt,
  type BrokenLock,
} from '../src/sim/boss';
import { ShotPredictor } from '../src/sim/predict';
import { Simulation, initPhysics } from '../src/sim/Simulation';

const BOSS = SKELETON.findIndex((s) => s.kind === 'boss');
const player = (id: string) => ({ id, name: id.toUpperCase() });
const arena = (world: string, seed = 7, depth?: number, crew = 1): Hole => {
  const m = new HopperMatch({ seed, players: [player('a')], upgrades: {}, keepsakes: [] });
  const spec = m.makeSpec(BOSS, null, null, 0);
  spec.world = world;
  if (depth) spec.depth = depth;
  if (crew > 1) spec.crew = crew;
  return stageHole(seed, BOSS, spec);
};
const WORLDS = Object.keys(BOSS_NAMES);
const log = (...ticks: number[]): BrokenLock[] => ticks.map((tick, lock) => ({ lock, tick }));
/** Roll a ball straight through a lock from `off` metres in front of it. */
const smash = (sim: Simulation, hole: Hole, lock: number, id = 'a'): void => {
  const at = lockAt(hole.boss!, lock, sim.broken, sim.tick * DT);
  sim.addBall(id, [at[0] - 0.3, at[1] + PHYSICS.ballRadius + 0.01, at[2]]);
  sim.shoot(id, 1, 0, 0.3);
  for (let i = 0; i < 30 && !sim.broken.some((b) => b.lock === lock); i++) sim.step();
};

describe('boss fights', () => {
  beforeAll(initPhysics);

  it('gives every planet its own arena: a boss, three locks on the green, and a par to match', () => {
    const figures = new Set<string>();
    for (const world of WORLDS)
      for (const depth of [3, 8, 16]) {
        const h = arena(world, 7, depth);
        const boss = h.boss!;
        expect(boss, world).toBeTruthy();
        figures.add(boss.figure);
        expect(boss.locks).toHaveLength(3);
        expect(boss.moves).toHaveLength(3);
        expect(h.par).toBeLessThanOrEqual(8);
        for (let i = 0; i < 3; i++) {
          const p = lockAt(boss, i, [], 1.5);
          expect(Math.hypot(p[0] - h.cup[0], p[2] - h.cup[2]), `${world} lock ${i}`).toBeGreaterThan(0.6);
        }
      }
    expect(figures.size).toBe(WORLDS.length);
  });

  it('asks less of a crew: the locks are shared work', () => {
    for (const world of WORLDS) {
      const pars = [1, 2, 3].map((crew) => arena(world, 7, 6, crew).par);
      expect(pars[0], world).toBeGreaterThan(pars[1]);
      expect(pars[1], world).toBeGreaterThan(pars[2]);
    }
  });

  it('keeps the cup shut until the last lock breaks', () => {
    const h = arena('lagoon');
    const drop = (broken: BrokenLock[]): string => {
      const sim = new Simulation(h, { broken });
      sim.addBall('a', [h.cup[0], h.cup[1] + PHYSICS.ballRadius + 0.02, h.cup[2] + 0.6]);
      sim.shoot('a', 0, -1, 0.12);
      for (let i = 0; i < 400; i++) sim.step();
      const phase = sim.getBall('a')!.phase;
      sim.dispose();
      return phase;
    };
    expect(drop([])).toBe('rest');
    expect(drop(log(0, 1))).toBe('rest');
    expect(drop(log(0, 1, 2))).toBe('holed');
  });

  it('breaks a lock when a ball rolls through it, once, and says how many are left', () => {
    const h = arena('candy');
    const sim = new Simulation(h);
    smash(sim, h, 0);
    expect(sim.broken.map((b) => b.lock)).toEqual([0]);
    const first = sim.events.filter((e) => e.type === 'lock');
    expect(first).toMatchObject([{ lock: 0, left: 2 }]);
    // The same spot again does nothing.
    sim.events.length = 0;
    smash(sim, h, 0, 'b');
    expect(sim.events.some((e) => e.type === 'lock')).toBe(false);
    expect(locksLeft(h, sim.broken)).toBe(2);
    expect(sim.cupOpen).toBe(false);
    sim.dispose();
  });

  it('never makes a machine jump when the fight changes pace', () => {
    const pace = [1, 1.5, -1, 2.2];
    const broken = log(120, 300, 480);
    let last = 0;
    for (let t = 0; t < 12; t += DT) {
      const c = bossClock(pace, broken, t);
      expect(Math.abs(c - last)).toBeLessThan(2.3 * DT);
      last = c;
    }
    // Machines of a real arena too, spinning blades and all.
    const h = arena('clockwork');
    const movers = h.obstacles.filter((o) => o.type === 'spinner' || o.type === 'mover');
    expect(movers.length).toBeGreaterThan(0);
    for (const o of movers) {
      let q = machinePose(h, o, broken, 0);
      for (let t = DT; t < 10; t += DT) {
        const n = machinePose(h, o, broken, t);
        expect(Math.hypot(...n.p.map((v, i) => v - q.p[i]))).toBeLessThan(0.3);
        q = n;
      }
    }
  });

  it('brings the late machinery in one lock at a time, and only once it has landed', () => {
    const b = log(100, 200);
    expect(joined(undefined, [], 0)).toBe(1);
    expect(joined(1, [], 5)).toBe(0);
    expect(joined(1, b, 100 * DT)).toBe(0);
    expect(joined(1, b, 100 * DT + JOIN_TIME / 2)).toBeCloseTo(0.5, 5);
    expect(joined(2, b, 200 * DT + JOIN_TIME + 0.01)).toBe(1);
    expect(joined(3, b, 60)).toBe(0);
    for (const world of WORLDS) {
      const h = arena(world);
      const late = [...h.obstacles, ...h.zones].filter((o) => o.wave);
      expect(late.length, world).toBeGreaterThan(0);
      for (const o of late) expect(o.wave).toBeLessThanOrEqual(3);
    }
  });

  it('warns before a gate slams, and before a bridge fades', () => {
    const gate = arena('sakura').obstacles.find((o) => o.type === 'shutter') as Extract<
      Obstacle,
      { type: 'shutter' }
    >;
    const bridge = arena('temple').obstacles.find((o) => o.type === 'bridge') as Extract<
      Obstacle,
      { type: 'bridge' }
    >;
    let warned = false,
      was = shutterAt(gate, 0).down;
    for (let t = 0; t < gate.period * 2.5; t += DT) {
      const s = shutterAt(gate, t);
      if (s.down >= 1 && was < 1 && t > gate.period) expect(warned).toBe(true);
      warned = s.warn > 0.9 || (warned && s.down < 1);
      was = s.down;
    }
    const fades = Array.from({ length: 400 }, (_, i) => bridgeAt(bridge, (i / 400) * bridge.period));
    expect(Math.max(...fades.map((f) => f.there))).toBe(1);
    expect(Math.min(...fades.map((f) => f.there))).toBe(0);
    expect(fades.some((f) => f.warn > 0.9)).toBe(true);
  });

  it('swats a ball out from under a gate instead of trapping it', () => {
    const h = arena('sakura');
    const gate = h.obstacles.find((o) => o.type === 'shutter') as Extract<Obstacle, { type: 'shutter' }>;
    const sim = new Simulation(h);
    // Wait until it is open, then stand in it.
    while (shutterAt(gate, sim.tick * DT).down > 0) sim.step();
    sim.addBall('a', [gate.pos[0], gate.pos[1] + PHYSICS.ballRadius + 0.01, gate.pos[2]]);
    let swat = false;
    for (let i = 0; i < gate.period / DT + 120; i++) {
      sim.step();
      swat ||= sim.events.some((e) => e.type === 'swat');
    }
    expect(swat).toBe(true);
    const p = sim.getBall('a')!.pos;
    expect(Math.hypot(p[0] - gate.pos[0], p[2] - gate.pos[2])).toBeGreaterThan(0.25);
    sim.dispose();
  });

  it('shows the aim line the fight as it stands, and never breaks a real lock with it', () => {
    const h = arena('candy');
    const p = new ShotPredictor(h);
    const at = lockAt(h.boss!, 0, [], 0);
    const from: Vec3 = [at[0] - 1.2, at[1] + PHYSICS.ballRadius, at[2]];
    p.setBroken([]);
    const a = p.path(from, 0, 1, 0, 0.4, 12, 3);
    const b = p.path(from, 0, 1, 0, 0.4, 12, 3);
    expect(a.length).toBeGreaterThan(4);
    expect(b).toEqual(a);
    p.dispose();
  });

  it('pays for a broken lock, tells everyone, and sends the locks with the score', () => {
    const m = new HopperMatch({ seed: 7, players: [player('a'), player('b')], upgrades: {}, keepsakes: [] });
    const go = (m as unknown as { goNext(): void }).goNext.bind(m);
    while (m.hs.stage < BOSS) go();
    const h = m.sim.hole;
    expect(h.boss).toBeTruthy();
    const dust = m.hs.dust;
    const at = lockAt(h.boss!, 1, [], m.sim.tick * DT);
    m.sim.placeBall('a', [at[0] - 0.4, at[1] + PHYSICS.ballRadius + 0.01, at[2]]);
    m.sim.shoot('a', 1, 0, 0.3);
    for (let i = 0; i < 40; i++) m.step();
    const score = m.score();
    expect(score.broken).toHaveLength(1);
    expect(score.broken![0].lock).toBe(1);
    expect(m.hs.dust).toBeGreaterThan(dust);
    expect(m.events.some((e) => e.type === 'note' && e.text.includes('2 to go'))).toBe(true);
    expect(ScoreStateSchema.parse(JSON.parse(JSON.stringify(score))).broken).toEqual(score.broken);
  });
});
