import type { Collectible, Obstacle, Solid, Vec3, Zone } from '../schema';
import { pick } from '../rng';
import { strip } from '../courses/builder';
import { lane, type Shape, type Station } from '../courses/shapes';

/** What every Planet Hopper layout is built from: its inputs, what it hands back, and shared parts. */

export interface Ctx {
  id: string;
  r: () => number;
  /** 0 at the start of a run, 1 at its deepest. */
  t: number;
  boss: boolean;
  /** Which way round the hole is built: +1 or -1. */
  s: 1 | -1;
  world: string;
  /** Level of Woolly Socks the team wears: no sand, then no ice either. */
  socks?: number;
}

export interface Built {
  par: number;
  tee: Vec3;
  cup: Vec3;
  path: Vec3[];
  solids: Solid[];
  zones?: Zone[];
  obstacles?: Obstacle[];
  collectibles: Collectible[];
  tip: string;
  /** Ground taken by big scenery, as [x, z, radius]: no pond goes there. */
  keep?: [number, number, number][];
}

/** Each planet's own materials: the stone things are built of, and the volcano's rock. */
export const STONE: Record<string, string> = {
  meadow: '#bcb4a2',
  candy: '#ffaccb',
  frozen: '#c4e5f6',
  clockwork: '#a88450',
  space: '#9298c0',
  sakura: '#cfc7bd',
  lagoon: '#e6d3a8',
  temple: '#ddd2ba',
};

/** The dark rock the volcano's mound is made of (the client lays its cracks and lava over it). */
export const BASALT: Record<string, string> = {
  meadow: '#5b463c',
  candy: '#63382a',
  frozen: '#a9cfe6',
  clockwork: '#51463c',
  space: '#4a416e',
  sakura: '#57494f',
  lagoon: '#5c534a',
  temple: '#6f6658',
};

/** What rolls about on each planet (steel where nothing is named). */
export const ROLLS: Record<string, 'jawbreaker' | 'snowball' | 'boulder' | 'steel'> = {
  meadow: 'boulder',
  candy: 'jawbreaker',
  frozen: 'snowball',
  sakura: 'boulder',
  lagoon: 'boulder',
  temple: 'boulder',
};

export const PROPS: Record<string, string[]> = {
  meadow: ['tree', 'bush', 'flower', 'rock', 'mushroom'],
  candy: ['lollipop', 'gumdrop', 'candycane', 'donut'],
  frozen: ['snowpine', 'snowman', 'crystal', 'iceblock'],
  clockwork: ['gear', 'pipe', 'chimney', 'crate'],
  space: ['spacerock', 'alienplant', 'antenna', 'crystal'],
  sakura: ['bush', 'flower', 'rock', 'bush'],
  lagoon: ['bush', 'rock'],
  temple: ['bush', 'rock'],
};

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A ring of floor between two circles (inner at height `yi`, outer at `yo`). `mouth` cuts the
 * outer edge off flat where a lane of width `w` runs in from the -x side and ends at `x`, so the
 * two never lie on top of each other.
 */
export function annulus(
  x: number,
  z: number,
  ri: number,
  yi: number,
  ro: number,
  yo: number,
  color?: string,
  mouth?: { x: number; w: number },
): Solid {
  const n = 40;
  const at = (r: number, y: number, k: number): Vec3 => [
    x + r * Math.cos((k / n) * Math.PI * 2),
    y,
    z + r * Math.sin((k / n) * Math.PI * 2),
  ];
  const inner = Array.from({ length: n + 1 }, (_, k) => at(ri, yi, k));
  const outer = Array.from({ length: n + 1 }, (_, k) => at(ro, yo, k));
  if (mouth)
    for (const p of outer) if (p[0] < mouth.x && Math.abs(p[2] - z) <= mouth.w / 2 + 0.02) p[0] = mouth.x;
  return { ...strip(inner, outer, 'grass', false), color };
}

/**
 * The run-up from the tee to a set piece: straight in, round an S from one side, or down off a
 * high tee. It ends at `end`, heading +x.
 */
export function approach(c: Ctx, end: Vec3, w: number, length = 6): { shape: Shape; tee: Vec3 } {
  const [ex, ey, ez] = end;
  const x0 = ex - length;
  const style = pick(c.r, ['straight', 'bend', 'drop'] as const);
  const bank = lerp(0.45, 0.15, c.t);
  let st: Station[];
  if (style === 'bend') {
    // A long, even S: a turn tighter than the lane is wide would fold the green over itself.
    const d = c.s * 1.7;
    const z0 = ez + d;
    const x1 = x0 + 0.6,
      run = ex - 0.6 - x1;
    st = [
      { x: x0 - 0.7, z: z0, y: ey },
      { x: x1, z: z0, y: ey },
      { x: x1 + run * 0.25, z: ez + d * 0.854, y: ey, bank: c.s * bank },
      { x: x1 + run * 0.5, z: ez + d * 0.5, y: ey },
      { x: x1 + run * 0.75, z: ez + d * 0.146, y: ey, bank: -c.s * bank },
      { x: ex - 0.6, z: ez, y: ey },
      { x: ex, z: ez, y: ey },
    ];
  } else {
    const up = style === 'drop' ? 0.8 : 0;
    st = [
      { x: x0 - 0.7, z: ez, y: ey + up },
      { x: x0 + 1.4, z: ez, y: ey + up },
      { x: ex - 1.4, z: ez, y: ey },
      { x: ex, z: ez, y: ey },
    ];
  }
  const shape = lane(st.map((p) => ({ w, ...p })));
  return { shape, tee: [x0, st[0].y ?? 0, st[0].z] };
}
