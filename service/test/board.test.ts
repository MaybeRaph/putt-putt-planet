import { describe, expect, it } from 'vitest';
import { BoardSchema, cleanNick, plausible, type BoardPost } from '../../shared/src/board';
import type { DailyRun } from '../../shared/src/hopper/defs';
import { KEEP, open, post, show, type Kept } from '../src/board';

const DAY = '2026-12-21';
const run = (o: Partial<DailyRun> = {}): DailyRun => ({
  date: DAY,
  score: 700,
  holes: 5,
  under: 0,
  bosses: 1,
  hearts: 0,
  won: false,
  crew: 1,
  marks: 'uppBoxx',
  ...o,
});
const key = (n: number) => n.toString(16).padStart(32, '0');
const add = (list: Kept[], n: number, r: Partial<DailyRun> = {}, name = `Player ${n}`) => {
  const p: BoardPost = { key: key(n), name, run: run(r) };
  return post(list, p, DAY, 'solo', n);
};

describe('the Daily Run board', () => {
  it('ranks by score, the earlier of two equals first, and hides the keys', () => {
    let list: Kept[] = [];
    list = add(list, 1) as Kept[];
    list = add(list, 2, { score: 800, under: 4 }) as Kept[];
    list = add(list, 3) as Kept[];
    const b = BoardSchema.parse(show(list, key(3)));
    expect(b.top.map((r) => r.name)).toEqual(['Player 2', 'Player 1', 'Player 3']);
    expect(b.place).toBe(3);
    expect(b.top[2].you).toBe(true);
    expect(JSON.stringify(b)).not.toContain(key(3));
    expect(show(list, null).place).toBeNull();
  });

  it('keeps the first run a player posts', () => {
    const list = add([], 1) as Kept[];
    expect(add(list, 1, { score: 800, under: 4 })).toBe(list);
  });

  it('turns away nonsense', () => {
    expect(plausible(run(), DAY, 'solo')).toBe(true);
    for (const bad of [
      { score: 9999 },
      { date: '2026-12-20' },
      { crew: 3 },
      { bosses: 2, score: 900 },
      { holes: 12, score: 1400 },
      { won: true },
      { marks: '<b>' },
      { hearts: 3 },
    ])
      expect(add([], 1, bad), JSON.stringify(bad)).toBe('bad');
    expect(add([], 1, {}, '  ')).toBe('name');
  });

  it('cleans nicknames', () => {
    expect(cleanNick('  Birdie   Bob ')).toBe('Birdie Bob');
    expect(cleanNick('<img src=x>')).toBe('img srcx');
    expect(cleanNick('a\u202Eb\u200Bc')).toBe('abc');
    expect(cleanNick('?!')).toBe('');
    expect(cleanNick('x'.repeat(50))).toHaveLength(16);
  });

  it('has a limit, and takes runs only around its own day', () => {
    let list: Kept[] = [];
    for (let i = 0; i < KEEP + 5; i++) list = add(list, i + 1) as Kept[];
    expect(list).toHaveLength(KEEP);
    const noon = Date.parse(`${DAY}T12:00:00Z`);
    expect(open(DAY, noon)).toBe(true);
    expect(open(DAY, noon + 48 * 3600e3)).toBe(false);
    expect(open(DAY, noon - 48 * 3600e3)).toBe(false);
    expect(open('2026-99-99', noon)).toBe(false);
  });
});
