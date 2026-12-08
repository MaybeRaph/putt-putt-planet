import { describe, expect, it } from 'vitest';
import { DROP_SECONDS, dropHeight, viewShift } from '../src/core/practice';

describe('lobby practice green, client side', () => {
  it('drops a joining ball and leaves it exactly on the green', () => {
    expect(dropHeight(0)).toBeGreaterThan(2);
    expect(dropHeight(0.3)).toBeGreaterThan(0);
    expect(dropHeight(DROP_SECONDS)).toBe(0);
    expect(dropHeight(60)).toBe(0);
    for (let t = 0; t < DROP_SECONDS; t += 0.02) expect(dropHeight(t)).toBeGreaterThanOrEqual(0);
  });

  it('centres the course in whatever the lobby panel leaves free', () => {
    expect(viewShift(1440, 810, null)).toEqual([0, 0]);
    // Panel down the right side: shift sideways by half its width.
    expect(viewShift(1440, 810, { left: 1060, top: 0, width: 380, height: 810 })).toEqual([190, 0]);
    // Panel along the bottom (portrait): shift up by half its height.
    expect(viewShift(390, 844, { left: 0, top: 440, width: 390, height: 404 })).toEqual([0, 202]);
  });
});
