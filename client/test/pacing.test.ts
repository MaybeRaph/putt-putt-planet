import { describe, expect, it } from 'vitest';
import { FramePacer } from '../src/rendering/pacing';

describe('half-rate VSync', () => {
  it('passes every frame through on full VSync', () => {
    const p = new FramePacer();
    expect(p.tick(1 / 120)).toBeCloseTo(1 / 120);
    expect(p.tick(1 / 120)).toBeCloseTo(1 / 120);
  });

  it('draws an even 60 (72 at 144 Hz) on half rate, whatever the browser ticks at', () => {
    for (const tick of [1 / 120, 1 / 240, 1 / 144]) {
      const p = new FramePacer();
      p.capped = true;
      const drawn: number[] = [];
      let t = 0;
      for (let i = 0; i < Math.round(2 / tick); i++) {
        t += tick;
        if (p.tick(tick) > 0) drawn.push(t);
      }
      const gaps = drawn.slice(1).map((x, i) => x - drawn[i]);
      // Evenly spaced (every gap the same number of ticks), at 60 to 72 fps.
      const after = gaps.slice(20);
      expect(Math.max(...after) - Math.min(...after)).toBeLessThan(1e-6);
      expect(after[0]).toBeGreaterThan(1 / 73);
      expect(after[0]).toBeLessThan(1 / 59);
    }
  });

  it('advances the game by all the time a skipped frame covered', () => {
    const p = new FramePacer();
    p.capped = true;
    expect(p.tick(1 / 120)).toBe(0);
    expect(p.tick(1 / 120)).toBeCloseTo(1 / 60);
  });
});
