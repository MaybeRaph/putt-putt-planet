import { beforeAll, describe, expect, it } from 'vitest';
import { block, makeHole, slab, wallBox } from '../src/courses/builder';
import {
  HoleSchema,
  HopperMatch,
  MatchEventSchema,
  SKELETON,
  ScoreStateSchema,
  Simulation,
  WRONG_IDS,
  cardFits,
  initPhysics,
  poolFor,
  stageHole,
  wrongAt,
  type CardId,
  type CardPlay,
  type Hole,
  type Obstacle,
  type StageSpec,
  type WrongId,
} from '../src/index';

beforeAll(async () => {
  await initPhysics();
});

/** A long straight green with whatever stands on it. */
function green(extra: Partial<Parameters<typeof makeHole>[0]> = {}): Hole {
  return HoleSchema.parse(
    makeHole({
      id: 't',
      name: 'T',
      par: 3,
      fairway: false,
      points: [
        [0, 0, 0],
        [14, 0, 0],
      ],
      solids: [slab(-1, -2, 16, 2, 0), ...wallBox(-1, -2, 16, 2, 0)],
      ...extra,
    }),
  );
}
const gate = (x: number): Obstacle => ({
  type: 'mover',
  id: 'g',
  size: [0.4, 1, 4],
  from: [x, 0.5, 0],
  to: [x, 0.5, 0.01],
  period: 4,
  rotY: 0,
  role: 'block',
  phase: 0,
});
function putt(hole: Hole, power: number, play?: CardPlay, angle = 0): Simulation {
  const sim = new Simulation(hole);
  sim.addBall('a');
  sim.shoot('a', Math.cos(angle), Math.sin(angle), power, play);
  for (let i = 0; i < 1800 && sim.getBall('a')!.phase === 'moving'; i++) sim.step();
  return sim;
}
const x = (s: Simulation) => s.getBall('a')!.pos[0];
const run = (players: number, seed = 5) =>
  new HopperMatch({
    seed,
    players: ['a', 'b', 'c'].slice(0, players).map((id) => ({ id, name: id.toUpperCase() })),
    upgrades: {},
    keepsakes: [],
  });
/** A run whose hole in play is this kind of Wrong Golf. */
function wrongRun(wrong: WrongId, players = 1): HopperMatch {
  const m = run(players);
  const spec: StageSpec = { ...m.makeSpec(1, null, 'dust', 0), wrong };
  m.hs.stages.push(spec);
  m.cfg.holes.push(stageHole(m.seed, 1, spec));
  m.hs.stage = 1;
  m.startHole(1);
  return m;
}
const give = (m: HopperMatch, id: string, ...cards: CardId[]) => {
  m.hs.hands[id] = cards.map((card) => ({ card, level: 1 }));
  m.hs.sparks[id] = 9;
};
const settle = (m: HopperMatch) => {
  for (let i = 0; i < 1800 && m.sim.anyMoving(); i++) m.step();
};

describe('the second five cards', () => {
  it('Ghost goes through a machine that stops an ordinary putt, but not through walls', () => {
    const h = green({ obstacles: [gate(4)] });
    expect(x(putt(h, 0.5))).toBeLessThan(3.8);
    expect(x(putt(h, 0.5, { card: 'ghost' }))).toBeGreaterThan(5);
    const walled = green({ solids: [...green().solids, block(4, 0, 0.4, 4, 0)] });
    expect(x(putt(walled, 0.5, { card: 'ghost' }))).toBeLessThan(3.8);
  });
  it('a Ghost never turns solid inside a machine', () => {
    const wide: Obstacle = { ...(gate(4) as Extract<Obstacle, { type: 'mover' }>), size: [2.4, 1, 4] };
    const h = green({ obstacles: [wide] });
    for (const p of [0.2, 0.24, 0.28, 0.32]) {
      const s = putt(h, p, { card: 'ghost' });
      const at = [...s.getBall('a')!.pos];
      for (let i = 0; i < 300; i++) s.step();
      expect(Math.hypot(s.getBall('a')!.pos[0] - at[0], s.getBall('a')!.pos[2] - at[2])).toBeLessThan(0.05);
    }
  });
  it('Heavy barges through and loses some pace', () => {
    const h = green({ obstacles: [gate(4)] });
    const free = x(putt(green(), 0.5));
    const heavy = x(putt(h, 0.5, { card: 'heavy' }));
    expect(heavy).toBeGreaterThan(4.4);
    expect(heavy).toBeLessThan(free);
  });
  it('Skipper crosses a gap once', () => {
    const h = green({
      solids: [slab(-1, -2, 5, 2, 0), slab(7.2, -2, 16, 2, 0)],
      zones: [{ kind: 'water', center: [6.1, -0.6, 0], size: [2.2, 0.8, 6], rotY: 0, dir: 0, strength: 0 }],
    });
    const wet = putt(h, 0.5);
    expect(wet.events.some((e) => e.type === 'water')).toBe(true);
    const dry = putt(h, 0.5, { card: 'skipper' });
    expect(dry.events.some((e) => e.type === 'skip')).toBe(true);
    expect(dry.events.some((e) => e.type === 'water')).toBe(false);
    expect(x(dry)).toBeGreaterThan(7);
  });
  it('Sticky stops at the first wall', () => {
    const h = green({ solids: [...green().solids, block(6, 0, 0.4, 4, 0)] });
    expect(x(putt(h, 0.7))).toBeLessThan(5.3);
    const s = putt(h, 0.7, { card: 'sticky' });
    expect(x(s)).toBeGreaterThan(5.5);
    expect(x(s)).toBeLessThan(5.7);
  });
  it('Swap trades places with a resting teammate, and needs one', () => {
    expect(poolFor(1)).not.toContain('swap');
    expect(poolFor(2)).toContain('swap');
    const m = run(2);
    m.startHole(0);
    give(m, 'a', 'swap');
    m.shoot('b', 1, 0, 0.12);
    expect(m.act('a', 'swap', 0, 0, 'b')).toBe(false);
    settle(m);
    const [a, b] = ['a', 'b'].map((id) => [...m.sim.getBall(id)!.pos]);
    expect(m.act('a', 'swap', 0, 0, 'a')).toBe(false);
    expect(m.act('a', 'swap', 0, 0, 'b')).toBe(true);
    expect(m.sim.getBall('a')!.pos).toEqual(b);
    expect(m.sim.getBall('b')!.pos).toEqual(a);
    expect(m.score().strokesThisHole).toEqual({ a: 0, b: 1 });
  });
});

describe('Wrong Golf', () => {
  it('has one fork on every planet, all four kinds in a lap, and always an ordinary door too', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const at = SKELETON.flatMap((s, i) =>
        wrongAt(seed, i) ? [{ sector: s.sector, id: wrongAt(seed, i) }] : [],
      );
      expect(at.map((a) => a.sector)).toEqual([0, 1, 2, 3]);
      expect(new Set(at.map((a) => a.id)).size).toBe(WRONG_IDS.length);
    }
    const m = run(1, 3);
    const i = SKELETON.findIndex((_, k) => wrongAt(3, k));
    while (m.hs.stage < i - 1) (m as unknown as { goNext(): void }).goNext();
    const options = (m as unknown as { routeOptions(): { spec: StageSpec }[] }).routeOptions();
    expect(options[0].spec.wrong).toBeUndefined();
    expect(options.at(-1)!.spec.wrong).toBe(wrongAt(3, i));
    expect(options.at(-1)!.spec.omen).toBeNull();
  });

  it('bowling: two rolls, then the pins left count; a strike is one stroke', () => {
    const m = wrongRun('bowling');
    expect(m.hole.pins).toHaveLength(10);
    m.hole.obstacles.length = 0;
    m.shoot('a', -1, 0, 0.1); // a gentle one the wrong way
    settle(m);
    expect(m.sim.pinsLeft('a')).toBe(10);
    expect(m.sim.getBall('a')!.pos[0]).toBeCloseTo(m.hole.tee[0]);
    m.shoot('a', -1, 0, 0.1);
    settle(m);
    expect(m.score().done.a).toBe(true);
    expect(m.score().strokesThisHole.a).toBe(m.strokeLimit());

    const s = wrongRun('bowling');
    s.sim.pinsDown.a = Array.from({ length: 10 }, (_, pin) => ({ pin, tick: 0, dir: 0, force: 1 }));
    s.shoot('a', 1, 0, 0.2);
    settle(s);
    expect(s.score().strokesThisHole.a).toBe(1);
  });

  it('bowling: a ball off the middle takes more pins than one dead centre', () => {
    const { hole } = wrongRun('bowling');
    const lane = { ...hole, obstacles: [] };
    const down = (z: number) => {
      const s = new Simulation(lane);
      s.addBall('a', [0, 0.17, z]);
      s.shoot('a', 1, 0, 0.8);
      for (let i = 0; i < 1200 && s.getBall('a')!.phase === 'moving'; i++) s.step();
      return s.pinsDown.a?.length ?? 0;
    };
    expect(down(0)).toBeLessThan(9);
    expect(down(0.08)).toBe(10);
    expect(down(-0.08)).toBe(10);
  });

  it('two balls: one putt moves both, and the hole ends when both are in', () => {
    const m = wrongRun('pair');
    const sim = m.sim;
    expect(sim.ballIds()).toEqual(['a', 'a~1']);
    m.shoot('a', 1, 0, 0.15);
    settle(m);
    expect(sim.getBall('a~1')!.pos).not.toEqual(sim.getBall('a')!.lastRest);
    const cup = m.hole.cup;
    // My own ball goes in first: the other one takes its place.
    sim.placeBall('a', [cup[0] - 0.05, cup[1] + 0.17, cup[2]]);
    const other = [...sim.getBall('a~1')!.pos];
    m.shoot('a', other[0] - cup[0] || 1, other[2] - cup[2], 0.06);
    let half = false;
    for (let i = 0; i < 900; i++) {
      m.step();
      half ||= m.events.splice(0).some((e) => e.type === 'half');
      if (!sim.anyMoving()) break;
    }
    expect(half).toBe(true);
    expect(sim.ballIds()).toEqual(['a']);
    expect(m.score().done.a).toBe(false);
    expect(m.canShoot('a')).toBe(true);
    sim.placeBall('a', [cup[0] - 0.05, cup[1] + 0.17, cup[2]]);
    m.shoot('a', 1, 0, 0.06);
    settle(m);
    expect(m.score().done.a).toBe(true);
  });

  it('two balls: water costs a stroke and brings back only the ball that went in', () => {
    const h = green({
      solids: [slab(-1, -2, 16, 0.3, 0), slab(-1, 0.3, 2, 2, 0)],
      zones: [{ kind: 'water', center: [9, -0.7, 1.2], size: [14, 0.8, 1.7], rotY: 0, dir: 0, strength: 0 }],
    });
    const s = new Simulation({ ...h, wrong: 'pair' });
    s.addBall('a');
    const mate = [...s.getBall('a~1')!.pos];
    s.shoot('a', 1, 0, 0.35);
    for (let i = 0; i < 1200 && s.anyMoving(); i++) s.step();
    const types = s.events.map((e) => e.type);
    expect(types.filter((t) => t === 'water')).toHaveLength(1);
    expect(types.filter((t) => t === 'rest')).toHaveLength(1);
    s.getBall('a~1')!.pos.forEach((v, i) => expect(v).toBeCloseTo(mate[i], 4));
    expect(x(s)).toBeGreaterThan(3);
  });

  it('two balls: Second Chance puts both back, even one that dropped', () => {
    const s = new Simulation({ ...green(), wrong: 'pair' });
    s.addBall('a');
    const from = [...s.getBall('a')!.pos] as [number, number, number];
    const mate = s.mateOf('a')!;
    s.placeBall('a', [13.95, 0.17, 0]);
    s.shoot('a', 1, 0, 0.06);
    for (let i = 0; i < 600; i++) s.step();
    expect(s.mateOf('a')).toBeNull();
    s.placePair('a', from, mate);
    expect(s.mateOf('a')).toEqual(mate);
    expect(s.getBall('a')!.pos).toEqual(from);
  });

  it('cards that make no sense on a hole are kept in the hand', () => {
    expect(cardFits('split', 'pair')).toBe(false);
    expect(cardFits('split', 'bowling')).toBe(true);
    const m = wrongRun('bowling');
    give(m, 'a', 'called');
    m.shoot('a', 1, 0, 0.3, { card: 'called' });
    expect(m.hs.sparks.a).toBe(9);
  });

  it('pays double stardust', () => {
    const [a, b] = [wrongRun('cup'), wrongRun('cup')];
    delete b.spec.wrong;
    for (const m of [a, b]) (m as unknown as { addDust(n: number): void }).addDust(5);
    expect(a.hs.dust).toBe(2 * b.hs.dust);
  });

  it('what guests are sent fits the message format', () => {
    const m = wrongRun('bowling', 2);
    m.hole.obstacles.length = 0;
    m.shoot('a', 1, 0.008, 0.9);
    const seen: unknown[] = [];
    for (let i = 0; i < 900 && !m.score().done.a; i++) {
      m.step();
      seen.push(...m.events.splice(0));
      if (!m.sim.anyMoving()) m.shoot('a', 1, 0.05, 0.9);
    }
    expect(seen.some((e) => (e as { type: string }).type === 'pin')).toBe(true);
    for (const e of seen) MatchEventSchema.parse(e);
    const s = m.score();
    for (const id of ['a', 'b']) s.card[id][0] = 3; // (the first hole was never played here)
    expect(ScoreStateSchema.parse(structuredClone(s)).pins).toEqual(s.pins);
  });
});
