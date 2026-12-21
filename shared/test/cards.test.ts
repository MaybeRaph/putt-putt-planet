import { beforeAll, describe, expect, it } from 'vitest';
import {
  CardLab,
  Match,
  PHYSICS,
  ShotPredictor,
  Simulation,
  cardCourse,
  initPhysics,
  isTwin,
  solveHole,
  type CardPlay,
  type Hole,
  type SimEvent,
  type Vec3,
} from '../src';

beforeAll(() => initPhysics());

const course = () => cardCourse();
const tee = (h: Hole): Vec3 => [h.tee[0], h.tee[1] + PHYSICS.ballRadius + 0.01, h.tee[2]];

/** Putt from the tee and play it out; `during` runs before every tick. */
function putt(
  h: Hole,
  deg: number,
  power: number,
  play?: CardPlay,
  during?: (s: Simulation, tick: number) => void,
) {
  const s = new Simulation(h);
  s.addBall('b', tee(h));
  s.step();
  const a = (deg * Math.PI) / 180;
  expect(s.shoot('b', Math.cos(a), Math.sin(a), power, play)).toBe(true);
  const events: SimEvent[] = [];
  const track: Vec3[] = [];
  for (let t = 0; t < 1500; t++) {
    during?.(s, t);
    s.step();
    events.push(...s.events.splice(0));
    track.push([...s.getBall('b')!.pos]);
    if (events.some((e) => ['rest', 'stuck', 'holed', 'water', 'oob'].includes(e.type))) break;
  }
  const end = track[track.length - 1];
  const ids = s.ballIds();
  s.dispose();
  return {
    events,
    track,
    end,
    ids,
    ends: events.filter((e) => ['rest', 'stuck', 'holed', 'water', 'oob'].includes(e.type)),
  };
}

describe('Club Cards', () => {
  it('every Card Green hole can be finished without a card', () => {
    for (const h of course().holes) expect(solveHole(h).strokes, h.name).toBeLessThanOrEqual(h.par + 1);
  });

  it('Lob clears a wall that stops a putt, and lands soft', () => {
    const h = course().holes[0];
    const plain = putt(h, 0, 0.75);
    const lob = putt(h, 0, 0.75, { card: 'lob' });
    expect(Math.max(...plain.track.map((p) => p[0]))).toBeLessThan(5.6);
    expect(lob.end[0]).toBeGreaterThan(5.8);
    expect(Math.max(...lob.track.map((p) => p[1]))).toBeGreaterThan(1.2);
  });

  it('Curve bends to the side it is set to, evenly, and a rail ends it', () => {
    const h = course().holes[1];
    const side = (amount: number) => putt(h, 0, 0.3, { card: 'curve', amount }).track[40][2];
    expect(side(1)).toBeGreaterThan(0.3);
    expect(side(-1)).toBeCloseTo(-side(1), 3);
    expect(Math.abs(side(0))).toBeLessThan(0.01);
    expect(side(0.5)).toBeLessThan(side(1));
  });

  it('Brake stops the ball dead, also on a slope and on ice', () => {
    const h = course().holes[2];
    for (const at of [38, 50, 75]) {
      let from: Vec3 | null = null;
      const r = putt(h, 0, 0.5, undefined, (s, t) => {
        if (t !== at) return;
        from = [...s.getBall('b')!.pos];
        expect(s.act('b', 'brake')).toBe(true);
      });
      expect(r.ends.map((e) => e.type)).toEqual(['rest']);
      expect(Math.hypot(r.end[0] - from![0], r.end[2] - from![2])).toBeLessThan(0.25);
    }
  });

  it('Gust turns the ball the way it blows', () => {
    const h = course().holes[3];
    const r = putt(h, 0, 0.55, undefined, (s) => {
      if (s.getBall('b')!.pos[0] > 5.1) s.act('b', 'gust', 0, 1);
    });
    expect(r.end[2]).toBeGreaterThan(2);
    expect(putt(h, 0, 0.55).end[2]).toBeLessThan(1.3);
  });

  it('Split plays three balls and ends as one, on the best of them', () => {
    const h = course().holes[4];
    let most = 0;
    const r = putt(h, 0, 0.6, { card: 'split' }, (s) => (most = Math.max(most, s.ballIds().length)));
    expect(most).toBe(3);
    expect(r.ids).toEqual(['b']);
    expect(r.ends).toHaveLength(1);
    expect(r.events.every((e) => !isTwin(e.ball))).toBe(true);
    // No worse than any of the three alone.
    const alone = [-0.21, 0, 0.21].map((a) => putt(h, (a * 180) / Math.PI, 0.6));
    if (r.ends[0].type === 'rest')
      expect(r.end[0]).toBeGreaterThan(Math.max(...alone.map((x) => x.end[0])) - 0.3);
    else expect(r.ends[0].type).toBe('holed');
  });

  it('Split loses a stroke only when all three balls are lost', () => {
    const h = course().holes[2];
    const all = putt(h, 0, 1, { card: 'split' });
    expect(all.ends).toHaveLength(1);
    expect(['water', 'oob']).toContain(all.ends[0].type);
    expect(all.ids).toEqual(['b']);
    // Across many putts there is always exactly one ending and one ball left.
    for (let a = -30; a <= 30; a += 6)
      for (const p of [0.3, 0.45, 0.6]) {
        const r = putt(h, a, p, { card: 'split' });
        expect(r.ends, `${a} ${p}`).toHaveLength(1);
        expect(r.ids).toEqual(['b']);
      }
  });

  it('the same card shot always ends in the same place', () => {
    const c = course();
    for (const play of [{ card: 'lob' }, { card: 'curve', amount: -0.7 }, { card: 'split' }] as CardPlay[])
      expect(putt(c.holes[5], 8, 0.7, play).end).toEqual(putt(c.holes[5], 8, 0.7, play).end);
  });

  it('the aim line shows where a Lob lands and how a Curve bends', () => {
    const h = course().holes[3];
    const p = new ShotPredictor(h);
    const lob = p.path(tee(h), 0, 1, 0, 0.6, 40, 0, { card: 'lob' });
    const real = putt(h, 0, 0.6, { card: 'lob' });
    const last = lob[lob.length - 1];
    const land = real.track.find((q, i) => i > 5 && q[1] < 0.2)!;
    expect(Math.hypot(last[0] - land[0], last[2] - land[2])).toBeLessThan(0.3);
    p.dispose();
    const open = course().holes[1];
    const q = new ShotPredictor(open);
    const bent = q.path(tee(open), 0, 1, 0, 0.3, 5, 0, { card: 'curve', amount: 1 });
    expect(bent[bent.length - 1][2]).toBeGreaterThan(0.3);
    q.dispose();
  });

  it('a match without cards ignores them, and the Card Green allows one a putt', () => {
    const c = course();
    const plain = new Match({ mode: 'solo', holes: [c.holes[0]], players: [{ id: 'p', name: 'P' }] });
    plain.startHole(0);
    plain.step();
    expect(plain.shoot('p', 1, 0, 0.6, { card: 'lob' })).toBe(true);
    for (let i = 0; i < 10; i++) plain.step();
    expect(plain.balls()[0].pos[1]).toBeLessThan(0.2);
    expect(plain.act('p', 'brake', 1, 0)).toBe(false);
    plain.dispose();

    const lab = new CardLab({ id: 'p', name: 'P' }, c);
    lab.startHole(0);
    lab.step();
    expect(lab.shoot('p', 1, 0, 0.6, { card: 'lob' })).toBe(true);
    lab.step();
    expect(lab.act('p', 'brake', 1, 0)).toBe(false);
    lab.reposition();
    lab.step();
    expect(lab.shoot('p', 1, 0, 0.6)).toBe(true);
    lab.step();
    expect(lab.act('p', 'brake', 1, 0)).toBe(true);
    expect(lab.act('p', 'gust', 0, 1)).toBe(false);
    lab.go(-1);
    expect(lab.holeIndex).toBe(c.holes.length - 1);
    lab.dispose();
  });
});
