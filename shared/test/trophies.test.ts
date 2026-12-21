import { beforeAll, describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_BY_ID,
  BOSS_NAMES,
  BOSS_WORLDS,
  COSMETICS,
  HopperMatch,
  ProfileSchema,
  applyHopperRun,
  bossesBeaten,
  defaultProfile,
  initPhysics,
  mergeProfiles,
} from '../src/index';

beforeAll(async () => {
  await initPhysics();
});

/** A run standing right after its first boss, which was holed or given up on. */
function afterBoss(holed: boolean) {
  const m = new HopperMatch({ seed: 7, players: [{ id: 'a', name: 'Ann' }], upgrades: {}, keepsakes: [] });
  const at = m.hs.stages.length;
  m.hs.stages.push({ ...m.hs.stages[0], kind: 'boss', world: 'meadow' });
  m.results.a[at] = {
    strokes: 4,
    par: 4,
    penalties: 0,
    holeInOne: false,
    pickedUp: !holed,
    bankContacts: 0,
    timeSec: 20,
  } as (typeof m.results.a)[number];
  return m;
}

describe('boss trophies', () => {
  it('has a boss, an achievement and a hat for every planet', () => {
    expect([...BOSS_WORLDS].sort()).toEqual(Object.keys(BOSS_NAMES).sort());
    for (const w of BOSS_WORLDS) {
      expect(ACHIEVEMENT_BY_ID.has(`boss_${w}`)).toBe(true);
      const hats = COSMETICS.filter((c) => c.unlock.type === 'achievement' && c.unlock.id === `boss_${w}`);
      expect(hats.map((h) => h.slot)).toEqual(['hat']);
    }
  });

  it('gives the hat the first time a boss goes down, and counts the rest', () => {
    const m = afterBoss(true);
    expect(bossesBeaten(m)).toEqual(['meadow']);
    const start = defaultProfile('p1', 'Ann');
    const one = applyHopperRun(start, m, 'a', 60);
    expect(start.hopper.bosses).toBeUndefined();
    expect(one.profile.hopper.bosses).toEqual({ meadow: 1 });
    expect(one.grant.achievements).toContain('boss_meadow');
    expect(one.grant.unlocked).toContain('hat.windmill');
    expect(one.profile.owned).toContain('hat.windmill');
    const two = applyHopperRun(one.profile, m, 'a', 60);
    expect(two.profile.hopper.bosses).toEqual({ meadow: 2 });
    expect(two.grant.unlocked).not.toContain('hat.windmill');
    expect(two.profile.coins).toBe(two.profile.coinsEarned - two.profile.coinsSpent);
    expect(ProfileSchema.parse(two.profile).hopper.bosses).toEqual({ meadow: 2 });
  });

  it('gives nothing for a boss nobody holed', () => {
    const m = afterBoss(false);
    expect(bossesBeaten(m)).toEqual([]);
    expect(applyHopperRun(defaultProfile('p1', 'Ann'), m, 'a', 60).grant.unlocked).not.toContain(
      'hat.windmill',
    );
  });

  it('keeps the higher count when two copies of a profile meet', () => {
    const a = defaultProfile('p1', 'Ann'),
      b = defaultProfile('p1', 'Ann');
    a.hopper.bosses = { meadow: 3, space: 1 };
    b.hopper.bosses = { meadow: 1, candy: 2 };
    expect(mergeProfiles(a, b).hopper.bosses).toEqual({ meadow: 3, space: 1, candy: 2 });
  });
});
