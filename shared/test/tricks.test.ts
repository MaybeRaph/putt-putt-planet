import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyRun,
  buildRunSummary,
  Combo,
  COURSES,
  defaultProfile,
  initPhysics,
  Match,
  MatchEventSchema,
  trickCoins,
  trickTier,
} from '../src';

const wall = (speed: number) => ({ type: 'wall' as const, ball: 'p', speed });

beforeAll(async () => {
  await initPhysics();
});

describe('trick shot scoring', () => {
  it('counts hard bounces only, and names the chain', () => {
    const c = new Combo();
    expect(c.add(wall(1))).toBeNull();
    expect(c.add(wall(4))?.name).toBe('Bank Shot');
    expect(c.add(wall(4))?.name).toBe('Double Bank');
    expect(c.score).toBe(115);
  });

  it('multiplies a mix of tricks and caps repeats', () => {
    const c = new Combo();
    for (let i = 0; i < 20; i++) c.add(wall(4));
    expect(c.list).toHaveLength(5);
    const before = c.score;
    c.add({ type: 'teleport', ball: 'p', obstacle: 'o' });
    expect(c.multiplier).toBe(1.25);
    expect(c.score).toBe(Math.round((before + 120) * 1.25));
  });

  it('pays the finish: rattled in, long bomb and ace', () => {
    const c = new Combo();
    c.add({ type: 'lipout', ball: 'p' });
    expect(c.score).toBe(0);
    expect(c.finish(10, true, false).map((t) => t.kind)).toEqual(['rattle', 'long', 'ace']);
    c.reset();
    expect(c.finish(2, false, false)).toEqual([]);
    expect(c.score).toBe(0);
  });

  it('keeps the coins modest', () => {
    expect(trickCoins(0)).toBe(0);
    expect(trickCoins(50)).toBe(1);
    expect(trickCoins(100000)).toBe(30);
    expect(trickTier(100)).toBe(0);
    expect(trickTier(2000)).toBe(3);
  });
});

describe('trick shots in a match', () => {
  const play = (angle: number, power: number) => {
    const course = COURSES[0];
    const m = new Match({ mode: 'solo', holes: course.holes, players: [{ id: 'p', name: 'P' }] });
    m.startHole(2);
    m.shoot('p', Math.cos(angle), Math.sin(angle), power);
    for (let i = 0; i < 1500 && !m.done.p; i++) {
      m.step();
      if (i > 5 && m.sim.getBall('p')!.phase === 'rest') break;
    }
    return { m, course };
  };

  it('scores a holed bank shot and pays it with the run', () => {
    const { m, course } = play(0.2618, 0.95);
    const points = m.results.p[2].trick!;
    expect(points).toBeGreaterThan(500);
    expect(m.stats.p.trick).toBe(points);
    const done = m.events.find((e) => e.type === 'entrantDone');
    expect(MatchEventSchema.parse(done)).toMatchObject({ trick: points });
    const { grant } = applyRun(defaultProfile('g_1', 'P'), buildRunSummary(m, 'p', course.id, 10), course);
    expect(grant.coinItems).toContainEqual({ label: '1 trick shot', coins: trickCoins(points) });
  });

  it('pays nothing for a shot that stays out', () => {
    const { m } = play(Math.PI, 0.2);
    expect(m.results.p[2]).toBeUndefined();
    expect(m.stats.p.trick).toBe(0);
  });
});
