import { describe, expect, it } from 'vitest';
import { defaultProfile, dustBalance, ProfileSchema, type Profile } from '@ppp/shared';
import {
  compareSaves,
  exportSave,
  mergeSaves,
  parseSave,
  sameProgress,
  saveFileName,
} from '../src/progression/saveFile';

const mac = (): Profile => {
  const p = defaultProfile('g_mac', 'MacName');
  return {
    ...p,
    level: 6,
    xp: 300,
    coins: 400,
    coinsEarned: 500,
    coinsSpent: 100,
    stars: { meadow: [true, false, false] },
    best: { meadow: 30, candy: 40 },
    owned: [...p.owned, 'ball.beach'],
    loadout: { ...p.loadout, ball: 'ball.beach' },
    collected: ['a:gem', 'b:gem'],
    achievements: ['first'],
    hopper: { ...p.hopper, dustEarned: 90, dustSpent: 20, upgrades: { heart: 2 }, bestStage: 9 },
    cases: { found: { meadow: 2 }, opened: {}, keys: {} },
  };
};
const windows = (): Profile => {
  const p = defaultProfile('g_win', 'WinName');
  return {
    ...p,
    level: 9,
    xp: 10,
    coins: 250,
    coinsEarned: 900,
    coinsSpent: 650,
    stars: { meadow: [true, true, false], frozen: [true, false, false] },
    best: { meadow: 27, candy: 44 },
    owned: [...p.owned, 'ball.gold'],
    loadout: { ...p.loadout, ball: 'ball.gold' },
    collected: ['b:gem', 'c:gem'],
    achievements: ['second'],
    hopper: { ...p.hopper, dustEarned: 60, dustSpent: 50, upgrades: { heart: 1, reroll: 1 }, bestStage: 20 },
    cases: { found: { meadow: 1, candy: 3 }, opened: {}, keys: {} },
  };
};

describe('save files', () => {
  it('round-trips a save through the exported file', () => {
    expect(parseSave(exportSave(mac(), '1.17.0'))).toEqual(mac());
  });

  it('keeps the progress of both saves and this computer’s identity', () => {
    const m = mergeSaves(mac(), windows());
    expect(m).toMatchObject({ id: 'g_mac', name: 'MacName', level: 9, xp: 10 });
    expect(m.loadout.ball).toBe('ball.beach');
    expect(m.owned).toEqual(expect.arrayContaining(['ball.beach', 'ball.gold']));
    expect(m.stars).toEqual({ meadow: [true, true, false], frozen: [true, false, false] });
    expect(m.best).toEqual({ meadow: 27, candy: 40 });
    expect([...m.collected].sort()).toEqual(['a:gem', 'b:gem', 'c:gem']);
    expect([...m.achievements].sort()).toEqual(['first', 'second']);
    expect(m.hopper.upgrades).toEqual({ heart: 2, reroll: 1 });
    expect(m.cases.found).toEqual({ meadow: 2, candy: 3 });
    expect(m.coins).toBe(900 - 650); // the larger totals, not the sum
    expect(dustBalance(m.hopper)).toBe(90 - 50);
    expect(ProfileSchema.safeParse(m).success).toBe(true);
  });

  it('never counts anything twice, however often the saves go back and forth', () => {
    const m = mergeSaves(mac(), windows());
    expect(sameProgress(mergeSaves(m, windows()), m)).toBe(true);
    const back = mergeSaves(windows(), m);
    expect(back).toMatchObject({ id: 'g_win', name: 'WinName', coins: m.coins, level: m.level });
    expect(sameProgress(mergeSaves(m, back), m)).toBe(true);
    expect(sameProgress(m, mac())).toBe(false);
  });

  it('compares the two saves and the result', () => {
    const rows = compareSaves(mac(), windows(), mergeSaves(mac(), windows()));
    const by = Object.fromEntries(rows.map((r) => [r.label, [r.mine, r.other, r.merged]]));
    expect(by.Level).toEqual([6, 9, 9]);
    expect(by.Stars).toEqual([1, 3, 3]);
    expect(by.Coins).toEqual([400, 250, 250]);
    expect(by['Gems and golden balls']).toEqual([2, 2, 3]);
  });

  it('refuses files that are not a readable save', () => {
    const file = () => JSON.parse(exportSave(mac(), '1.17.0'));
    const bad = (o: unknown) => () => parseSave(JSON.stringify(o));
    expect(() => parseSave('not json')).toThrow(/isn't a Putt-Putt Planet save/);
    for (const o of [null, [], 3, { some: 'json' }]) expect(bad(o)).toThrow(/isn't a Putt-Putt Planet save/);
    expect(bad({ ...file(), format: 2 })).toThrow(/newer version/);
    expect(bad({ ...file(), profile: { name: 'x' } })).toThrow(/damaged/);
    expect(bad({ ...file(), profile: { ...mac(), coinsSpent: 9999 } })).toThrow(/damaged/);
  });

  it('reads saves from before cases existed', () => {
    const { cases: _cases, ...old } = mac();
    const p = parseSave(JSON.stringify({ app: 'putt-putt-planet', kind: 'save', format: 1, profile: old }));
    expect(p.cases).toEqual({ found: {}, opened: {}, keys: {} });
  });

  it('names the file after the player, safely', () => {
    const d = new Date(2026, 11, 14);
    expect(saveFileName('Lucas', d)).toBe('putt-putt-planet-save-Lucas-2026-12-14.json');
    expect(saveFileName('../é/ :b', d)).toBe('putt-putt-planet-save-é-b-2026-12-14.json');
    expect(saveFileName('🐸', d)).toBe('putt-putt-planet-save-2026-12-14.json');
  });
});
