import { beforeAll, describe, expect, it } from 'vitest';
import {
  BEACON,
  CARD_PRICE,
  HopperMatch,
  POOL_CARDS,
  ROLES,
  Simulation,
  fillRoles,
  initPhysics,
  parseS2C,
  type CardId,
  type RoleId,
} from '../src';

beforeAll(() => initPhysics());

const run = (roles: (RoleId | null)[], seed = 7) =>
  new HopperMatch({
    seed,
    players: roles.map((role, i) => ({ id: 'abcdef'[i], name: `P${i}`, role })),
    upgrades: {},
    keepsakes: [],
  });

/** Holds exactly these cards. */
const give = (m: HopperMatch, id: string, ...cards: CardId[]) =>
  (m.hs.hands[id] = cards.map((card) => ({ card, level: 1 })));

/** Step until this ball has stopped (or the hole is over for it). */
function settle(m: HopperMatch, id: string) {
  for (let i = 0; i < 1500 && !m.done[id]; i++) {
    m.step();
    if (m.sim.getBall(id)?.phase === 'rest') return;
  }
}
const finish = (m: HopperMatch, strokes: (id: string) => number) => {
  for (const e of m.entrants) {
    m.strokes[e] = strokes(e);
    (m as unknown as { finishEntrant(e: string, p: boolean): void }).finishEntrant(e, false);
  }
  m.step();
};

describe('Crew roles and hands', () => {
  it('deals each player their own card and one to play with, all different', () => {
    const m = run(['sniper', 'medic', 'trickster', 'scout']);
    const dealt = m.players.map((p) => {
      const own = ROLES[m.hs.roles[p.id]].card;
      const hand = m.hand(p.id).map((c) => c.card);
      expect(hand).toHaveLength(2);
      expect(hand[0]).toBe(own);
      expect(POOL_CARDS).toContain(hand[1]);
      expect(hand[1]).not.toBe(own);
      return hand[1];
    });
    expect(new Set(dealt).size).toBeGreaterThanOrEqual(3);
    expect(run(['sniper', 'medic', 'trickster', 'scout']).hs.hands).toEqual(m.hs.hands);
    // Without a role there is just the one card, and roles nobody picked are shared out.
    expect(run([null]).hand('a')).toHaveLength(1);
    expect(fillRoles([{ role: 'medic' as RoleId }, {}, {}, {}]).map((p) => p.role)).toEqual([
      'medic',
      'sniper',
      'trickster',
      'scout',
    ]);
  });

  it('spends one spark a hole on a card, and leaves out a card you have no spark for', () => {
    const m = run(['sniper']);
    give(m, 'a', 'curve', 'brake');
    m.startHole(0);
    expect(m.hs.sparks.a).toBe(1);
    m.shoot('a', 1, 0, 0.12, { card: 'curve', amount: 1 });
    expect(m.hs.sparks.a).toBe(0);
    settle(m, 'a');
    // The putt still counts, without the card.
    expect(m.shoot('a', 1, 0, 0.12, { card: 'curve', amount: 1 })).toBe(true);
    m.step();
    expect(m.events.filter((e) => e.type === 'card')).toHaveLength(1);
    expect(m.act('a', 'brake', 1, 0)).toBe(false);
    // Not in hand: no card, however many sparks there are.
    settle(m, 'a');
    m.hs.sparks.a = 5;
    m.shoot('a', 1, 0, 0.12, { card: 'lob' });
    expect(m.hs.sparks.a).toBe(5);
    m.startHole(0);
    expect(m.hs.sparks.a).toBe(1);
    m.dispose();
  });

  it('Brake+ stops two putts for one spark', () => {
    const m = run([null]);
    m.hs.hands.a = [{ card: 'brake', level: 2 }];
    m.startHole(0);
    for (const ok of [true, true, false]) {
      m.shoot('a', 1, 0, 0.3);
      for (let i = 0; i < 6; i++) m.step();
      expect(m.act('a', 'brake', 1, 0)).toBe(ok);
      settle(m, 'a');
    }
    expect(m.hs.sparks.a).toBe(0);
    m.dispose();
  });

  it('Called Shot heals a heart when the putt drops, and only from 4 m', () => {
    const m = run(['sniper']);
    m.startHole(0);
    m.hs.hearts = 1;
    const cup = m.hole.cup;
    const at = (d: number) => m.sim.placeBall('a', [cup[0] - d, cup[1] + 0.17, cup[2]]);
    at(2);
    m.shoot('a', 0, 1, 0.1, { card: 'called' });
    expect(m.hs.sparks.a).toBe(1); // too close: not played
    settle(m, 'a');
    at(4.5);
    m.shoot('a', 1, 0, 0.1, { card: 'called' });
    expect(m.hs.sparks.a).toBe(0);
    m.sim.placeBall('a', [cup[0], cup[1] + 0.17, cup[2]]);
    (m as unknown as { finishEntrant(e: string, p: boolean): void }).finishEntrant('a', false);
    expect(m.hs.hearts).toBe(2);
    m.dispose();
  });

  it('Second Chance takes back a teammate’s putt, even one that got them picked up', () => {
    const m = run(['medic', 'scout']);
    m.startHole(0);
    expect(m.act('a', 'second', 0, 0, 'b')).toBe(false); // nothing to take back yet
    const from = [...m.sim.getBall('b')!.pos];
    m.strokes.b = m.strokeLimit() - 1;
    m.shoot('b', 1, 0, 0.15);
    settle(m, 'b');
    expect(m.done.b).toBe(true);
    expect(m.score().hopper!.undo).toEqual(['b']);
    expect(m.act('a', 'second', 0, 0, 'b')).toBe(true);
    expect(m.done.b).toBe(false);
    expect(m.strokes.b).toBe(m.strokeLimit() - 1);
    expect(m.sim.getBall('b')!.pos).toEqual(from);
    expect(m.canShoot('b')).toBe(true);
    expect(m.act('a', 'second', 0, 0, 'b')).toBe(false); // spark spent
    expect(m.hs.sparks).toEqual({ a: 0, b: 1 });
    // Only the medic holds it.
    expect(m.act('b', 'second', 0, 0, 'b')).toBe(false);
    m.dispose();
  });

  it('Beacon curves everyone’s next putt towards the cup, once', () => {
    const m = run(['scout', 'medic']);
    m.startHole(0);
    expect(m.act('a', 'beacon', 0, 0)).toBe(true);
    expect(m.hs.beacon).toEqual(['a', 'b']);
    m.shoot('b', 1, 0, 0.2);
    expect(m.hs.beacon).toEqual(['a']);
    m.dispose();
    // The putt really does end up nearer the cup, from anywhere around it.
    const h = m.hole;
    const cup = h.cup;
    let nearer = 0,
      tried = 0;
    for (const off of [-0.3, -0.2, 0.2, 0.3]) {
      const ends = [false, true].map((beacon) => {
        const s = new Simulation(h);
        const back = h.path[h.path.length - 2];
        const l = Math.hypot(back[0] - cup[0], back[2] - cup[2]);
        const d = Math.min(3.5, l);
        const p: [number, number, number] = [
          cup[0] + ((back[0] - cup[0]) / l) * d,
          cup[1] + 0.17,
          cup[2] + ((back[2] - cup[2]) / l) * d,
        ];
        s.addBall('x', p);
        s.step();
        const a = Math.atan2(cup[2] - p[2], cup[0] - p[0]) + off;
        s.shoot('x', Math.cos(a), Math.sin(a), 0.32, undefined, beacon);
        let best = Infinity;
        for (let i = 0; i < 400 && s.getBall('x')!.phase === 'moving'; i++) {
          s.step();
          const q = s.getBall('x')!.pos;
          best = Math.min(best, Math.hypot(q[0] - cup[0], q[2] - cup[2]));
        }
        s.dispose();
        return best;
      });
      tried++;
      if (ends[1] < ends[0]) nearer++;
    }
    expect(BEACON.range).toBeGreaterThan(4);
    expect(nearer).toBe(tried);
  });

  it('Medic, Trickster and Scout perks', () => {
    const lost = (role: RoleId | null) => {
      const m = run([role, null, null]);
      m.startHole(0);
      for (const e of m.entrants)
        (m as unknown as { finishEntrant(e: string, p: boolean): void }).finishEntrant(e, e === 'b');
      m.step();
      return m.hs.lastDelta!.by.b;
    };
    expect(lost(null)).toBe(-3);
    expect(lost('medic')).toBe(-2);

    const m = run(['trickster', 'medic']);
    m.startHole(0);
    (m as unknown as { bankContacts: Record<string, number> }).bankContacts = { a: 1, b: 1 };
    finish(m, () => 4);
    expect([m.strokes.a, m.strokes.b]).toEqual([3, 4]);

    const doors = (role: RoleId) => {
      const s = run([role]);
      s.startHole(0);
      finish(s, () => 2);
      s.advance();
      return s.hs.choice!.options.length;
    };
    expect(doors('sniper')).toBe(2);
    expect(doors('scout')).toBe(3);
  });

  it('a card pick is everyone’s own: new, stronger, swapped or kept', () => {
    const m = run(['sniper', 'medic', 'scout']);
    m.startHole(0);
    m.hs.stages[0].reward = 'card';
    finish(m, () => m.hole.par);
    m.advance();
    const c = m.hs.choice!;
    expect(c.kind).toBe('card');
    const [x, y, z] = c.options.map((o) => o.card!);
    expect(new Set([x, y, z]).size).toBe(3);
    expect(c.options[3].action).toBe('keep');
    const others = POOL_CARDS.filter((k) => k !== x);
    give(m, 'a', 'called', x);
    give(m, 'b', 'second', others[0], others[1]);
    give(m, 'c', 'beacon', x);
    m.vote('a', 0);
    m.vote('b', 0, others[1]);
    expect(m.hs.choice).not.toBeNull(); // no majority rule here
    m.vote('c', 3);
    expect(m.hs.choice?.kind).toBe('route');
    expect(m.hand('a')).toEqual([
      { card: 'called', level: 1 },
      { card: x, level: 2 },
    ]);
    expect(m.hand('b').map((k) => k.card)).toEqual(['second', others[0], x]);
    expect(m.hand('c')).toHaveLength(2);
    const msg = parseS2C(JSON.parse(JSON.stringify({ t: 'score', score: m.score() })));
    expect(msg && msg.t === 'score' && msg.score.hopper?.hands).toEqual(m.hs.hands);
    m.dispose();
  });

  it('the rest-stop shop sells cards to one player for team coins', () => {
    const m = run(['sniper', 'medic']);
    for (let i = 1; i <= 4; i++) m.hs.stages.push(m.makeSpec(i, null, null, 0));
    m.hs.stage = 4;
    while (m.cfg.holes.length < 5) m.cfg.holes.push(m.cfg.holes[0]);
    m.startHole(4);
    expect(m.hs.stock).toHaveLength(2);
    const card = m.hs.stock[0];
    give(m, 'a', 'called');
    m.hs.coins = CARD_PRICE + 1;
    expect(m.shop('a', 'buy', 'card:called')).toMatch(/not for sale/);
    expect(m.shop('a', 'buy', `card:${card}`)).toBeNull();
    expect(m.hs.coins).toBe(1);
    expect(m.hand('a').map((c) => c.card)).toEqual(['called', card]);
    expect(m.shop('a', 'buy', `card:${card}`)).toMatch(/coins/);
    m.hs.coins = 50;
    expect(m.shop('a', 'buy', `card:${card}`)).toBeNull();
    expect(m.shop('a', 'buy', `card:${card}`)).toMatch(/strong/);
    m.dispose();
  });

  it('someone who joins mid-run gets a role, a hand and a spark', () => {
    const m = run(['sniper']);
    m.startHole(0);
    m.addPlayer({ id: 'z', name: 'Zed', role: 'medic' });
    expect(m.hs.roles.z).toBe('medic');
    expect(m.hand('z')).toHaveLength(2);
    expect(m.hs.sparks.z).toBe(1);
    m.dispose();
  });
});
