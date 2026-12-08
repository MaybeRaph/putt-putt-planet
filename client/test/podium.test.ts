import { describe, expect, it } from 'vitest';
import type { ScoreState } from '@ppp/shared';
import { podiumLayout, stackTags, standings } from '../src/ui/standings';

const players = (...ids: string[]) =>
  ids.map((id) => ({ id, name: id, loadout: {}, connected: true }) as never);

function score(mode: ScoreState['mode'], card: Record<string, (number | null)[]>, extra = {}): ScoreState {
  return { mode, entrants: Object.keys(card), card, ...extra } as unknown as ScoreState;
}

describe('results podium', () => {
  it('ranks a versus game by strokes, with ties sharing a step', () => {
    const s = standings(
      score('versus', { a: [4, 4], b: [2, 3], c: [3, 2], d: [6, 6] }),
      players('a', 'b', 'c', 'd'),
      'a',
    );
    expect(s.kind).toBe('ranked');
    expect(s.list.map((x) => [x.id, x.place])).toEqual([
      ['b', 1],
      ['c', 1],
      ['a', 3],
      ['d', 4],
    ]);
    expect(s.list.find((x) => x.me)!.line).toBe('8 strokes');
    const { spots } = podiumLayout(s);
    // The two winners share the top step; fourth place stands on the grass beside it.
    expect(spots[0].y).toBe(spots[1].y);
    expect(spots[0].x).toBeLessThan(spots[1].x);
    expect(spots[0].y).toBeGreaterThan(spots[2].y);
    expect(spots[3].y).toBe(0);
  });

  it('does not crown a player who skipped holes', () => {
    const s = standings(score('versus', { a: [3, 3], b: [2, null] }), players('a', 'b'), 'a');
    expect(s.list.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('stands co-op players together, solo players alone, and a lost run on the grass', () => {
    const coop = standings(score('parallel', { a: [3], b: [4] }), players('a', 'b'), 'a');
    expect(coop.kind).toBe('team');
    expect(coop.list.every((x) => x.place === null)).toBe(true);
    const relay = standings(score('relay', { team: [5] }), players('a', 'b'), 'a');
    expect(relay.kind).toBe('team');
    expect(relay.list.map((x) => x.line)).toEqual(['', '']);
    expect(standings(score('solo', { a: [3] }), players('a'), 'a').kind).toBe('solo');
    const lost = standings(score('hopper', { a: [9] }, { hopper: { result: 'lost' } }), players('a'), 'a');
    expect(lost.kind).toBe('fallen');
    expect(podiumLayout(lost).steps).toEqual([]);
  });

  it('keeps six balls apart on every kind of stage', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    for (const card of [ids.map((_, i) => [i + 1]), ids.map(() => [3])]) {
      for (const mode of ['versus', 'parallel'] as const) {
        const s = standings(
          score(mode, Object.fromEntries(ids.map((id, i) => [id, card[i]]))),
          players(...ids),
          'a',
        );
        const { spots, halfWidth } = podiumLayout(s);
        for (let i = 0; i < spots.length; i++) {
          expect(Math.abs(spots[i].x)).toBeLessThanOrEqual(halfWidth);
          for (let j = i + 1; j < spots.length; j++)
            expect(Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y)).toBeGreaterThan(0.09);
        }
      }
    }
  });

  it('lifts name tags that would cover each other', () => {
    const tag = (x: number, y: number) => ({ x, y, w: 80, h: 30 });
    const boxes = [tag(100, 200), tag(130, 200), tag(120, 190), tag(400, 200)];
    const bottoms = stackTags(boxes);
    expect(bottoms[3]).toBe(200);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++)
        if (Math.abs(boxes[i].x - boxes[j].x) < 80)
          expect(Math.abs(bottoms[i] - bottoms[j])).toBeGreaterThanOrEqual(30);
  });
});
