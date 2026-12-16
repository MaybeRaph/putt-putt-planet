/**
 * Trick shots: what a putt does on its way to the cup (banks, bumpers, jumps, warps...) builds a
 * combo, and the combo only pays if the ball drops. The match scores it for rewards and every
 * client scores the same events for the on-screen meter, so both use this file and it must depend
 * on nothing but the event stream.
 */
import type { SimEvent } from './sim/Simulation';

export type TrickKind = 'bank' | 'bumper' | 'air' | 'turbo' | 'warp' | 'rattle' | 'long' | 'ace' | 'clutch';

export interface Trick {
  kind: TrickKind;
  name: string;
  points: number;
}

/** A glancing touch along a rail is not a bank shot. */
const BANK_SPEED = 1.6;
/** Straight-line tee-to-cup distance that makes a holed putt a long bomb (metres). */
export const LONG_BOMB = 8;
/** One kind of trick stops scoring after this many, so a ball rattling in a corner can't farm. */
const MAX_REPEAT = 5;

const BANKS = ['Bank Shot', 'Double Bank', 'Triple Bank', 'Quad Bank', 'Pinball Wizard'];

export class Combo {
  private tricks: Trick[] = [];
  private counts: Partial<Record<TrickKind, number>> = {};
  private lipped = false;

  /** A new putt: forget the last one. */
  reset(): void {
    this.tricks = [];
    this.counts = {};
    this.lipped = false;
  }

  /** Feed one sim event of this ball; returns the trick it earned, if any. */
  add(ev: SimEvent): Trick | null {
    switch (ev.type) {
      case 'wall':
        return ev.speed < BANK_SPEED ? null : this.push('bank', 50);
      case 'bumper':
        return this.push('bumper', 70);
      case 'land':
        return this.push('air', 90);
      case 'boost':
        return this.push('turbo', 40);
      case 'teleport':
        return this.push('warp', 120);
      case 'lipout':
        // Only worth something if it still drops.
        this.lipped = true;
        return null;
      default:
        return null;
    }
  }

  private push(kind: TrickKind, points: number): Trick | null {
    const n = (this.counts[kind] ?? 0) + 1;
    if (n > MAX_REPEAT) return null;
    this.counts[kind] = n;
    const base =
      kind === 'bank'
        ? BANKS[n - 1]
        : { bumper: 'Bumper', air: 'Big Air', turbo: 'Turbo', warp: 'Warp' }[
            kind as 'bumper' | 'air' | 'turbo' | 'warp'
          ];
    const name = kind !== 'bank' && n > 1 ? `${base} ×${n}` : base;
    // Each repeat is worth a little more than the one before.
    const trick = { kind, name, points: points + (n - 1) * 15 };
    this.tricks.push(trick);
    return trick;
  }

  /** The finishing tricks, added when the ball drops. `dist` is where it was struck to the cup. */
  finish(dist: number, ace: boolean, lastStroke: boolean): Trick[] {
    const extra: Trick[] = [];
    if (this.lipped) extra.push({ kind: 'rattle', name: 'Rattled In', points: 100 });
    if (dist >= LONG_BOMB)
      extra.push({
        kind: 'long',
        name: `Long Bomb ${dist.toFixed(0)} m`,
        points: 80 + Math.round(dist) * 5,
      });
    if (ace) extra.push({ kind: 'ace', name: 'Hole in One', points: 200 });
    else if (lastStroke) extra.push({ kind: 'clutch', name: 'Clutch', points: 100 });
    this.tricks.push(...extra);
    return extra;
  }

  get list(): readonly Trick[] {
    return this.tricks;
  }

  /** Mixing different tricks multiplies the lot. */
  get multiplier(): number {
    const kinds = new Set(this.tricks.map((t) => t.kind)).size;
    return 1 + Math.max(0, kinds - 1) * 0.25;
  }

  get score(): number {
    return Math.round(this.tricks.reduce((a, t) => a + t.points, 0) * this.multiplier);
  }
}

/** Coins paid for a holed combo: nothing for a plain putt, capped so it stays a treat. */
export function trickCoins(score: number): number {
  return score <= 0 ? 0 : Math.min(30, Math.max(1, Math.round(score / 50)));
}

/** How big a deal a combo was, 0 (nice) to 3 (legendary): drives the fanfare. */
export function trickTier(score: number): 0 | 1 | 2 | 3 {
  return score >= 1000 ? 3 : score >= 550 ? 2 : score >= 250 ? 1 : 0;
}
