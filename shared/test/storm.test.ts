import { beforeAll, describe, expect, it } from 'vitest';
import {
  BREEZE,
  DAILY_HOLES,
  DailyRunSchema,
  HopperMatch,
  HopperStateSchema,
  MAX_STORM,
  SKELETON,
  STORM,
  STORMS,
  applyHopperRun,
  clampStorm,
  dailyOn,
  dailyResult,
  dailyRunSeed,
  dailyShare,
  dailySquares,
  dailyStorm,
  dailyStreak,
  initPhysics,
  mergeProfiles,
  defaultProfile,
  noteDaily,
  runWorlds,
  stageHole,
  stormOpen,
  teamHearts,
  type DailyRun,
  type HopperSetup,
} from '../src/index';

beforeAll(async () => {
  await initPhysics();
});

const run = (setup: Partial<HopperSetup> = {}) =>
  new HopperMatch({ seed: 7, players: [{ id: 'a', name: 'Ann' }], upgrades: {}, keepsakes: [], ...setup });

/** Play a run to its end without hitting a ball: every hole takes `par + over` strokes. */
function finish(m: HopperMatch, over = 0): HopperMatch {
  const inside = m as unknown as { finishEntrant(e: string, up: boolean): void };
  m.startHole(0);
  for (let i = 0; i < 400 && m.hs.result === 'running'; i++) {
    const c = m.hs.choice;
    if (c) {
      const safe = c.options.findIndex((o) => o.action !== 'prestige');
      for (const p of m.players) if (m.hs.choice === c) m.vote(p.id, safe);
      continue;
    }
    if (m.phase === 'playing') {
      m.hs.hearts = m.hs.maxHearts;
      for (const p of m.players) {
        m.strokes[p.id] = Math.max(1, m.hole.par + over);
        inside.finishEntrant(p.id, false);
      }
      m.step();
    } else m.advance();
  }
  return m;
}

describe('storm levels', () => {
  it('each level has a name and a rule, and every number moves one way', () => {
    for (let s = BREEZE; s <= MAX_STORM; s++) expect(STORMS[s].rule).toBeTruthy();
    for (let s = 0; s < MAX_STORM; s++) {
      expect(STORM.speed(s + 1)).toBeGreaterThanOrEqual(STORM.speed(s));
      expect(STORM.cup(s + 1)).toBeLessThanOrEqual(STORM.cup(s));
      expect(STORM.dust(s + 1)).toBeGreaterThan(STORM.dust(s));
    }
  });

  it('clear skies change nothing', () => {
    const a = run(),
      b = run({ storm: 0 });
    expect(b.cfg.holes[0]).toEqual(a.cfg.holes[0]);
    expect(b.hs.stages[0].storm).toBeUndefined();
    expect(b.hs.maxHearts).toBe(teamHearts(1));
  });

  it('a breeze brings hearts and no omens on the first planet', () => {
    const m = run({ storm: BREEZE });
    expect(m.hs.maxHearts).toBe(Math.ceil(teamHearts(1) * 1.5));
    for (let i = 0; i < 4; i++) expect(m.makeSpec(i, 'gale', null, 0).omen).toBeNull();
    expect(m.makeSpec(6, 'gale', null, 0).omen).toBe('gale');
  });

  it('makes machines faster, cups smaller and puts hazards in the way', () => {
    const calm = run(),
      wild = run({ storm: 8 });
    let faster = 0,
      more = 0;
    for (let i = 0; i < 9; i++) {
      const spec = calm.makeSpec(i, null, null, 0);
      if (spec.kind !== 'hole') continue;
      const a = stageHole(7, i, spec, 0),
        b = stageHole(7, i, { ...spec, storm: 8 }, 0);
      expect(b.cupScale ?? 1).toBeLessThan(a.cupScale ?? 1);
      if (b.obstacles.length > a.obstacles.length) more++;
      a.obstacles.forEach((o, k) => {
        const p = b.obstacles[k];
        if ('period' in o && 'period' in p && p.period < o.period) faster++;
        if ('speed' in o && 'speed' in p && Math.abs(p.speed) > Math.abs(o.speed)) faster++;
      });
    }
    expect(more).toBeGreaterThan(3);
    expect(faster).toBeGreaterThan(0);
    expect(wild.makeSpec(1, null, null, 0).omen).not.toBeNull();
    expect(wild.makeSpec(1, null, null, 0).storm).toBe(8);
  });

  it('takes a stroke off the limit and hearts off bad holes', () => {
    const calm = run(),
      wild = run({ storm: 8 });
    for (const m of [calm, wild]) m.startHole(0);
    calm.spec.omen = wild.spec.omen = null;
    expect(wild.strokeLimit() - wild.hole.par).toBe(calm.strokeLimit() - calm.hole.par - 1);
    const lose = (m: HopperMatch) => {
      m.strokes.a = m.hole.par + 1;
      (m as unknown as { finishEntrant(e: string, up: boolean): void }).finishEntrant('a', false);
      m.step();
      return m.hs.lastDelta!.net;
    };
    expect(lose(wild)).toBe(lose(calm) - 1);
  });

  it('opens one level at a time, by winning', () => {
    expect(stormOpen(undefined)).toBe(0);
    expect(stormOpen({ wins: 3 })).toBe(1);
    expect(stormOpen({ wins: 3, stormWon: 4 })).toBe(5);
    expect(stormOpen({ wins: 3, stormWon: 8 })).toBe(MAX_STORM);
    expect(clampStorm(7, 2)).toBe(2);
    expect(clampStorm(undefined)).toBe(0);
    expect(clampStorm(Number.NaN)).toBe(0);

    let p = defaultProfile('a', 'Ann');
    p = applyHopperRun(p, finish(run({ storm: 2 })), 'a', 60).profile;
    expect(p.hopper.stormWon).toBe(2);
    p = applyHopperRun(p, finish(run({ storm: 1 })), 'a', 60).profile;
    expect(p.hopper.stormWon).toBe(2);
    expect(mergeProfiles(p, defaultProfile('a', 'Ann')).hopper.stormWon).toBe(2);
  });
});

describe('the Daily Run', () => {
  const day = '2026-12-19'; // a Saturday

  it('is the same for everyone, whatever they own', () => {
    const rich = run({
      seed: 1,
      storm: 0,
      daily: day,
      upgrades: { vigor: 3, dice: 2 },
      keepsakes: ['magnet'],
    });
    const poor = run({ seed: 2, daily: day });
    expect(rich.seed).toBe(dailyRunSeed(day));
    expect(rich.hs).toEqual(poor.hs);
    expect(rich.cfg.holes[0]).toEqual(poor.cfg.holes[0]);
    expect(rich.hs.storm).toBe(3);
    expect(HopperStateSchema.parse(rich.hs).daily).toBe(day);
  });

  it('changes from day to day', () => {
    const seeds = new Set(Array.from({ length: 28 }, (_, i) => dailyRunSeed(`2026-12-${i + 1}`)));
    expect(seeds.size).toBe(28);
    expect(new Set([...seeds].map((s) => runWorlds(s).join())).size).toBeGreaterThan(8);
    expect(dailyStorm('2026-12-20')).toBe(BREEZE);
    expect(dailyStorm('not a day')).toBe(0);
  });

  it('ends after one lap, and scores holes, strokes, bosses and hearts', () => {
    const m = finish(run({ daily: day }), -1);
    expect(m.hs.result).toBe('won');
    expect(m.hs.stage).toBe(SKELETON.length - 1);
    const r = DailyRunSchema.parse(dailyResult(m, 'a'));
    expect(r).toMatchObject({ date: day, holes: DAILY_HOLES, bosses: 4, won: true, crew: 1 });
    expect(r.marks).toHaveLength(DAILY_HOLES);
    expect(r.marks.match(/B/g)).toHaveLength(4);
    expect(r.score).toBeGreaterThan(DAILY_HOLES * 100 + 800);
    expect(dailySquares(r.marks)).toHaveLength(4);
    expect(dailyShare(r)).toContain('🏆');
    // A run a stroke worse on every hole scores less.
    expect(dailyResult(finish(run({ daily: day }), 0), 'a').score).toBeLessThan(r.score);
  });

  it('counts the first try only', () => {
    let p = defaultProfile('a', 'Ann');
    p = applyHopperRun(p, finish(run({ daily: day }), 0), 'a', 60).profile;
    const first = dailyOn(p.hopper, day, 'solo')!;
    p = applyHopperRun(p, finish(run({ daily: day }), -1), 'a', 60).profile;
    expect(dailyOn(p.hopper, day, 'solo')).toEqual(first);
    expect(dailyOn(p.hopper, day, 'crew')).toBeNull();
    // The run in play may write itself down again as it goes on.
    const on: DailyRun = { ...first, score: 9999 };
    expect(dailyOn(noteDaily(p.hopper, on, true), day, 'solo')!.score).toBe(9999);
    // Daily weather opens no storm level.
    expect(p.hopper.stormWon).toBeUndefined();
  });

  it('keeps a streak', () => {
    let h = defaultProfile('a', 'Ann').hopper;
    const one = (date: string): DailyRun => ({
      date,
      score: 1,
      holes: 1,
      under: 0,
      bosses: 0,
      hearts: 0,
      won: false,
      crew: 1,
      marks: 'p',
    });
    for (const d of ['2026-12-15', '2026-12-17', '2026-12-18']) h = noteDaily(h, one(d));
    expect(dailyStreak(h, '2026-12-18')).toBe(2);
    expect(dailyStreak(h, '2026-12-19')).toBe(2);
    expect(dailyStreak(h, '2026-12-20')).toBe(0);
  });
});
