import type { Obstacle, Solid, Vec3, WrongId } from '../schema';
import { WRONG_IDS } from '../schema';
import { hashString, rng } from '../rng';
import { block, coinLine, item, slab, wall } from '../courses/builder';
import { SKELETON, loopOf, skeletonAt } from './defs';
import { lerp, type Built, type Ctx } from './piecekit';
import { rack } from '../sim/pins';

/**
 * V2.0 Wrong Golf: on every planet one fork has a door to a hole where one rule of golf is wrong on
 * purpose. It is always a choice (the other door is an ordinary hole), it never has an omen, and it
 * pays double stardust.
 */
export interface WrongDef {
  id: WrongId;
  icon: string;
  name: string;
  desc: string;
}

export const WRONGS: Record<WrongId, WrongDef> = {
  bowling: {
    id: 'bowling',
    icon: '🎳',
    name: 'Bowling',
    desc: 'Ten pins, two rolls. Every pin still standing costs a stroke.',
  },
  upside: {
    id: 'upside',
    icon: '🙃',
    name: 'Upside Down',
    desc: 'The planet hangs overhead, and gravity has gone soft.',
  },
  pair: {
    id: 'pair',
    icon: '👯',
    name: 'Two Balls',
    desc: 'One putt moves both balls. Both have to drop.',
  },
  cup: {
    id: 'cup',
    icon: '⛳',
    name: 'Bring the Cup',
    desc: 'You putt the cup. The ball is waiting for it.',
  },
};

/** Rolls a player gets at the pins. */
export const ROLLS_EACH = 2;
/** Gravity on an Upside Down hole. */
export const UPSIDE_GRAVITY = 0.5;
/** Strokes a second ball adds to par. */
export const PAIR_PAR = 2;
/** Stardust for clearing a Wrong Golf hole (doubled like the rest of it). */
export const WRONG_DUST = 6;

export const BOWL_NAMES: Record<string, string> = {
  meadow: 'The Barn Bowl',
  candy: 'Gumball Lanes',
  frozen: 'The Ice Bowl',
  clockwork: 'Strike Works',
  space: 'Cosmic Bowl',
  sakura: 'Lantern Lanes',
  lagoon: 'Coconut Bowl',
  temple: 'Ten Pillars',
};

/** The Wrong Golf hole a fork leads to, if this is the planet's fork that has one. */
export function wrongAt(seed: number, index: number): WrongId | null {
  const { kind, sector } = skeletonAt(index);
  if (kind !== 'hole' || index <= 0) return null;
  const loop = loopOf(index);
  const start = loop * SKELETON.length;
  const forks = SKELETON.flatMap((s, i) =>
    s.kind === 'hole' && s.sector === sector && start + i > 0 ? [start + i] : [],
  );
  const at = rng(hashString(`wrong:${seed}:${loop}:${sector}`));
  if (forks[Math.floor(at() * forks.length)] !== index) return null;
  // All four kinds come by in every lap of the planets, in an order of its own.
  const r = rng(hashString(`wrong-order:${seed}:${loop}`));
  const order = [...WRONG_IDS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order[sector % order.length];
}

export const LANE_WOOD: Record<string, string> = {
  meadow: '#d9a663',
  candy: '#ffd9a0',
  frozen: '#cfe9f7',
  clockwork: '#c98f4e',
  space: '#6c63b8',
  sakura: '#d8a878',
  lagoon: '#e0b878',
  temple: '#e6d6b4',
};
/** Half the width of the lane, and the width and depth of the gutters beside it. */
export const LANE = { half: 0.95, gutter: 0.48, depth: 0.36 };

/** A bowling lane: gutters either side, ten pins at the far end and a pit behind them. */
export function bowlingAlley(c: Ctx): Built & { pins: Vec3[] } {
  const { half, gutter, depth } = LANE;
  const out = half + gutter;
  const x0 = -0.9,
    from = 1.5;
  const head = lerp(9.4, 12.4, c.t);
  const end = head + 1.3 + 0.5,
    back = end + 1.7;
  const wood = LANE_WOOD[c.world];
  const paint = (s: Solid, color: string): Solid => ({ ...s, color });
  const solids: Solid[] = [
    paint(slab(x0, -out, from, out, 0), wood),
    paint(slab(from, -half, end, half, 0), wood),
    paint(slab(from, -out, end, -half, -depth), '#4a4350'),
    paint(slab(from, half, end, out, -depth), '#4a4350'),
    slab(end, -out, back, out, -depth, 'sand'),
    ...[-1, 1].map((k) => wall([x0 - 0.2, 0, k * (out + 0.1)], [back + 0.2, 0, k * (out + 0.1)])),
    wall([x0 - 0.1, 0, -out], [x0 - 0.1, 0, out]),
    // A tall board behind the pit, so nothing leaves the alley at the far end.
    block(back + 0.12, 0, 0.24, out * 2 + 0.6, -depth, 1.5 + depth, 0, '#5b4a63'),
  ];
  const obstacles: Obstacle[] = [];
  const hammer = (id: string, x: number, period: number): Obstacle => ({
    type: 'pendulum',
    id,
    pos: [x, 0, 0],
    rotY: 0,
    width: out * 2 + 0.3,
    period,
    swing: 0.85,
    phase: c.r() * 6,
  });
  if (c.t > 0.15) obstacles.push(hammer('hammer1', head * 0.42, lerp(3.6, 2.6, c.t)));
  if (c.t > 0.6) obstacles.push(hammer('hammer2', head * 0.68, lerp(3.4, 2.8, c.t)));
  const cup: Vec3 = [head + 0.65, 0, 0];
  return {
    par: 4,
    tee: [0, 0, 0],
    cup,
    path: [[0, 0, 0], [head * 0.5, 0, 0], cup],
    solids,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [from + 1.2, 0, c.s * 0.6], [head - 1.6, 0, c.s * 0.6], 3),
      item(c.id, 'gem', back - 0.7, -depth, -c.s * (half + 0.1)),
    ],
    tip: 'Two rolls, then every pin still standing costs a stroke. Just off the middle takes the most.',
    pins: rack(head, 0),
  };
}
