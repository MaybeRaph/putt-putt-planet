import { beforeAll, describe, expect, it } from 'vitest';
import {
  HopperMatch,
  MAX_BANNER,
  PRESTIGE,
  SKELETON,
  TRINKET_ROUTE_WEIGHT,
  applyHopperRun,
  defaultProfile,
  initPhysics,
  prestigeReached,
  stageHole,
  type HopperMatch as HM,
} from '../src/index';
import { openCup } from './helpers/boss';

beforeAll(async () => {
  await initPhysics();
});

const solo = [{ id: 'a', name: 'A' }];

/** Finish the current hole for everyone at par (teleport next to the cup + tiny putt). */
function parHole(m: HM): void {
  const p = m as unknown as { strokes: Record<string, number> };
  for (const e of m.entrants) {
    for (let k = 0; k < m.hole.par - 1; k++) p.strokes[e]++;
    const c = m.hole.cup;
    openCup(m.sim);
    m.sim.placeBall(e, [c[0] - 0.5, c[1] + 0.2, c[2]]);
    m.shoot(e, 1, 0, 0.1);
  }
  for (let t = 0; t < 900 && m.phase === 'playing'; t++) m.step();
}

describe('v1.19 Planet Hopper: every prestige lap is harder than the last', () => {
  it('no knob stops getting harder by the second lap', () => {
    const at = (loop: number) => ({
      speed: Math.min(PRESTIGE.maxSpeedUp, PRESTIGE.speedPerLoop * loop),
      hazards: Math.min(PRESTIGE.maxHazards, PRESTIGE.hazards + loop - 1),
      cup: Math.max(PRESTIGE.minCup, 1 - PRESTIGE.cupPerLoop * loop),
      cut: PRESTIGE.limitCut(loop),
      over: PRESTIGE.overParHearts(loop),
      heal: PRESTIGE.healCut(loop),
      boss: PRESTIGE.bossPar(loop),
    });
    // Each lap from 1 to 4 is harder than the one before on several counts at once.
    for (let loop = 2; loop <= 4; loop++) {
      const a = at(loop - 1),
        b = at(loop);
      const harder =
        Number(b.speed > a.speed) +
        Number(b.hazards > a.hazards) +
        Number(b.cup < a.cup) +
        Number(b.cut > a.cut) +
        Number(b.over > a.over) +
        Number(b.heal > a.heal) +
        Number(b.boss > a.boss);
      expect(harder, `lap ${loop}`).toBeGreaterThanOrEqual(3);
    }
    // Lap 1 is no softer than it was in v1.18.
    expect(at(1).speed).toBeCloseTo(0.25);
    expect(at(1).hazards).toBe(2);
    expect(at(1).cup).toBeCloseTo(0.88);
    expect(at(1).cut).toBe(1);
  });

  it('later laps generate faster, busier holes with smaller cups', () => {
    const m = new HopperMatch({ seed: 9, players: solo, upgrades: {}, keepsakes: [] });
    const hole = (loop: number) => {
      const index = SKELETON.length * loop + 1;
      const spec = m.makeSpec(index, 'gale', 'dust', 0);
      return stageHole(9, index, spec);
    };
    const extras = (h: ReturnType<typeof hole>) =>
      (h.obstacles ?? []).filter((o) => o.id.startsWith('heat')).length;
    const h1 = hole(1),
      h4 = hole(4);
    expect(h4.cupScale).toBeLessThan(h1.cupScale);
    expect(extras(h4)).toBeGreaterThanOrEqual(extras(h1));
  });

  it('going round again costs a max heart', () => {
    const m = new HopperMatch({ seed: 22, players: solo, upgrades: { vigor: 3 }, keepsakes: [] });
    m.startHole(0);
    for (let guard = 0; guard < 80 && m.phase !== 'courseEnd'; guard++) {
      if (m.hs.choice?.kind === 'prestige') break;
      parHole(m);
      m.advance();
      for (let k = 0; k < 6 && m.hs.choice && (m.hs.choice.kind as string) !== 'prestige'; k++)
        m.vote('a', 0);
    }
    expect(m.hs.choice?.kind).toBe('prestige');
    // Give the team a hand of trinkets (none that change max hearts) and a curse.
    const add = (t: string) =>
      (m as unknown as { addTrinket(t: string, a?: boolean): void }).addTrinket(t, false);
    for (const t of ['glove', 'magnet', 'pouch', 'laser', 'jitter'])
      if (!m.hs.trinkets.includes(t as never)) add(t);
    const owned = [...m.hs.trinkets];
    const before = m.hs.maxHearts;
    const dust = m.hs.dust,
      coins = m.hs.coins;
    m.vote('a', 0);
    expect(m.hs.prestige).toBe(1);
    expect(m.hs.maxHearts).toBe(before - PRESTIGE.heartTax);
    // The planets took two whole trinkets, never the curse, and paid the bonus.
    expect(m.hs.trinkets.length).toBe(owned.length - PRESTIGE.sacrifice(1));
    expect(m.hs.trinkets).toContain('jitter');
    expect(m.hs.dust).toBe(dust + PRESTIGE.bonusDust);
    expect(m.hs.coins).toBe(coins + PRESTIGE.bonusCoins);
    // The run saves the prestige it reached, for the name banner.
    const p = applyHopperRun(defaultProfile('a', 'A'), m, 'a', 60).profile;
    expect(p.hopper.bestPrestige).toBe(1);
    expect(prestigeReached(p.hopper)).toBe(1);
  });

  it('older saves get a banner from the furthest stage they reached', () => {
    const h = defaultProfile('a', 'A').hopper;
    expect(prestigeReached(h)).toBe(0);
    expect(prestigeReached({ ...h, bestStage: SKELETON.length - 1 })).toBe(0);
    expect(prestigeReached({ ...h, bestStage: SKELETON.length * 4 })).toBe(4);
    expect(prestigeReached({ ...h, bestStage: 3, bestPrestige: 6 })).toBe(6);
    expect(PRESTIGE.sacrifice(1)).toBe(2);
    expect(PRESTIGE.sacrifice(3)).toBe(3);
    expect(MAX_BANNER).toBe(10);
  });

  it('forks offer trinkets about half as often as before', () => {
    expect(TRINKET_ROUTE_WEIGHT).toBeLessThanOrEqual(0.9 / 2);
    // Count trinket routes over many forks of fresh runs.
    let trinket = 0,
      total = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const m = new HopperMatch({ seed, players: solo, upgrades: {}, keepsakes: [] });
      m.startHole(0);
      parHole(m);
      m.advance();
      if (m.hs.choice?.kind !== 'route') continue;
      for (const o of m.hs.choice.options) {
        total++;
        if (o.reward === 'trinket') trinket++;
      }
    }
    expect(total).toBeGreaterThan(80);
    expect(trinket / total).toBeLessThan(0.3);
  });
});
