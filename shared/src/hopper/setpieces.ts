import type { Collectible, Decor, HoleInput, Obstacle, Solid, Vec3, Zone } from '../schema';
import { hashString, pick, range, rng } from '../rng';
import {
  block,
  coinLine,
  decor,
  item,
  makeHole,
  pillar,
  ringWall,
  riser,
  slab,
  strip,
  wall,
  zone,
  FLOOR_T,
  WALL_T,
} from '../courses/builder';
import { chord, disc, greens, lane, route, type Shape, type Station } from '../courses/shapes';
import { MAX_DEPTH, type StageSpec } from './defs';

/**
 * Set-piece holes (see docs/COURSE_DESIGN.md): designed like the big holes on a real adventure
 * golf course, each built round one landmark, with more than one way to play and a change of
 * height. Planet Hopper deals them out between its generated holes; `t` (0 early .. 1 deep)
 * turns each one up: narrower lanes, steeper climbs, tighter mouths, faster machinery.
 */

export type SetPieceId = 'volcano' | 'pipes' | 'castle' | 'cascade' | 'flyover' | 'lighthouse';

interface Ctx {
  id: string;
  r: () => number;
  /** 0 at the start of a run, 1 at its deepest. */
  t: number;
  boss: boolean;
  /** Which way round the hole is built: +1 or -1. */
  s: 1 | -1;
  world: string;
}

interface Built {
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
const STONE: Record<string, string> = {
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

const NAMES: Record<SetPieceId, Record<string, string>> = {
  volcano: {
    meadow: 'Mole Mountain',
    candy: 'Cocoa Volcano',
    frozen: 'Frost Peak',
    clockwork: 'The Smokestack',
    space: 'Crater Summit',
    sakura: 'Little Fuji',
    lagoon: 'Coconut Crater',
    temple: 'The Sleeping Giant',
  },
  pipes: {
    meadow: 'Log Flumes',
    candy: 'Straw Drop',
    frozen: 'Ice Chutes',
    clockwork: 'Pipe Works',
    space: 'Warp Tubes',
    sakura: 'Bamboo Flumes',
    lagoon: 'Bamboo Slides',
    temple: 'Rain Channels',
  },
  castle: {
    meadow: 'The Keep',
    candy: 'Candy Castle',
    frozen: 'Ice Palace',
    clockwork: 'Foundry Gate',
    space: 'Star Fort',
    sakura: 'The Shogun’s Gate',
    lagoon: 'Castaway Fort',
    temple: 'The Lost Citadel',
  },
  cascade: {
    meadow: 'Stepping Falls',
    candy: 'Layer Cake',
    frozen: 'Frozen Steps',
    clockwork: 'Gear Terraces',
    space: 'Moon Terraces',
    sakura: 'Koi Falls',
    lagoon: 'Tide Terraces',
    temple: 'Cloud Terraces',
  },
  flyover: {
    meadow: 'The Footbridge',
    candy: 'Licorice Flyover',
    frozen: 'Snow Bridge',
    clockwork: 'The Overpass',
    space: 'Sky Bridge',
    sakura: 'The Drum Bridge',
    lagoon: 'The Jetty',
    temple: 'The Pilgrim Bridge',
  },
  lighthouse: {
    meadow: 'The Lighthouse',
    candy: 'Gumball Tower',
    frozen: 'Polar Light',
    clockwork: 'Clock Tower',
    space: 'The Beacon',
    sakura: 'The Great Lantern',
    lagoon: 'Reef Light',
    temple: 'The Eternal Flame',
  },
};

/** What rolls about on each planet (steel where nothing is named). */
const ROLLS: Record<string, 'jawbreaker' | 'snowball' | 'boulder' | 'steel'> = {
  meadow: 'boulder',
  candy: 'jawbreaker',
  frozen: 'snowball',
  sakura: 'boulder',
  lagoon: 'boulder',
  temple: 'boulder',
};

const PROPS: Record<string, string[]> = {
  meadow: ['tree', 'bush', 'flower', 'rock', 'mushroom'],
  candy: ['lollipop', 'gumdrop', 'candycane', 'donut'],
  frozen: ['snowpine', 'snowman', 'crystal', 'iceblock'],
  clockwork: ['gear', 'pipe', 'chimney', 'crate'],
  space: ['spacerock', 'alienplant', 'antenna', 'crystal'],
  sakura: ['bush', 'flower', 'rock', 'bush'],
  lagoon: ['bush', 'rock'],
  temple: ['bush', 'rock'],
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A ring of floor between two circles (inner at height `yi`, outer at `yo`). `mouth` cuts the
 * outer edge off flat where a lane of width `w` runs in from the -x side and ends at `x`, so the
 * two never lie on top of each other.
 */
function annulus(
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
function approach(c: Ctx, end: Vec3, w: number, length = 6): { shape: Shape; tee: Vec3 } {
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

/** The cup on top of a cone in a round arena; a cave mouth at the side spits you out on top. */
function volcano(c: Ctx): Built {
  const W = lerp(2.6, 2, c.t);
  const R = 3.7;
  const cx = 6 + chord(R, W);
  const a = approach(c, [6, 0, 0], W);
  const arena = disc(cx, 0, R);
  const Ri = lerp(1.25, 0.8, c.t);
  const Ro = 2.45;
  const h = lerp(0.48, 0.8, c.t);
  const rock = BASALT[c.world];
  const cup: Vec3 = [cx, h, 0];
  const caveAt: Vec3 = [cx + 0.2, 0, -c.s * (R - 0.65)];
  // Out on the rim of the crater, a little off the line to the cup: a tap-in, not a gift.
  const out: Vec3 = [cx, h, -c.s * (Ri - 0.1)];
  const top = disc(cx, 0, Ri, h);
  const solids: Solid[] = [
    // (The arena floor is a ring: nothing lies hidden under the cone to flicker through it.)
    ...greens([a.shape, arena], { wallH: 0.55 }).map((g) =>
      g.role === 'floor' && Math.abs(g.center[0] - cx) < 0.6 && Math.abs(g.center[2]) < 0.6
        ? annulus(cx, 0, Ro, 0, R, 0, undefined, { x: 6, w: W })
        : g,
    ),
    annulus(cx, 0, Ri, h, Ro, 0.005, rock),
    { ...strip(top.left, top.right, 'grass', false), color: rock },
  ];
  const obstacles: Obstacle[] = [
    {
      type: 'landmark',
      id: 'volcano',
      kind: 'volcano',
      pos: [cx, 0, 0],
      rotY: 0,
      size: [Ro * 2, h, Ri * 2],
      phase: 0,
    },
    {
      type: 'teleporter',
      id: 'cave',
      look: 'cave',
      a: caveAt,
      b: out,
      exitDir: c.s * (Math.PI / 2 - 0.5),
      exitSpeed: 1.15,
      radius: lerp(0.42, 0.3, c.t),
      phase: 0,
    },
  ];
  if (c.t > 0.3)
    obstacles.push({
      type: 'roller',
      id: 'boulder',
      from: [cx - Ro - 0.55, 0, -1.6],
      to: [cx - Ro - 0.55, 0, 1.6],
      radius: 0.34,
      period: lerp(4.4, 2.8, c.t),
      look: ROLLS[c.world] ?? 'steel',
      phase: c.r() * 6,
    });
  const zones: Zone[] = [];
  return {
    par: c.t > 0.65 ? 4 : 3,
    keep: [[cx + 1, 0, 5.6]],
    tee: a.tee,
    cup,
    // (A point half way up, so the climb reads as a slope and not as a leap.)
    path: route(a.shape, [cx - Ro, 0, 0], [cx - (Ro + Ri) / 2, h / 2, 0], [cx - Ri, h, 0], cup),
    solids,
    zones,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [cx - Ro + 0.3, h * 0.2, 0], [cx - Ri - 0.1, h * 0.95, 0], 3),
      item(c.id, 'gem', cx + R - 0.7, 0, 0),
    ],
    tip: 'Climb the volcano with just enough pace, or thread the cave at the side and pop out on top.',
  };
}

/** A high deck with three pipes down to the green. The gold one is the tightest, and the best. */
function pipes(c: Ctx): Built {
  const H = lerp(1.4, 1.9, c.t);
  const D = 7.4;
  const w = lerp(2.4, 2, c.t);
  const a = approach(c, [4.2, H, 0], w, 4.6);
  const deck = lane([
    { x: 4.2, z: 0, y: H, w },
    { x: 5.7, z: 0, y: H, w: 4.4 },
    { x: D, z: 0, y: H, w: 4.4 },
  ]);
  deck.openStart = true;
  const gx = D + 4.7;
  const low = disc(gx, 0, 3.4);
  const mouths = [-1.5, 0, 1.5];
  // Which mouth is the gold one changes from hole to hole, and the cup lies down its lane: the
  // three pipes run side by side and never have to cross.
  const gold = Math.floor(c.r() * 3);
  const farFirst = c.r() < 0.5;
  const cup: Vec3 = [gx + 0.9, 0, mouths[gold] * 0.8];
  let others = 0;
  const obstacles: Obstacle[] = mouths.map((z, i) => {
    const best = i === gold;
    const far = !best && (others++ === 0) === farFirst;
    const exit = best
      ? { b: [cup[0] - 1.95, 0, cup[2]] as Vec3, dir: 0, speed: 1.75 }
      : far
        ? { b: [gx + 2.3, 0, z * 1.07] as Vec3, dir: Math.PI - Math.sign(cup[2] - z) * 0.25, speed: 2.8 }
        : { b: [D + 1.9, 0, z] as Vec3, dir: 0, speed: 2.5 };
    return {
      type: 'teleporter' as const,
      id: `pipe${i}`,
      look: 'pipe' as const,
      prize: best,
      a: [D - 0.35, H, z] as Vec3,
      b: exit.b,
      exitDir: exit.dir,
      exitSpeed: exit.speed,
      radius: best ? lerp(0.4, 0.27, c.t) : 0.46,
      phase: 0,
    };
  });
  if (c.t > 0.35)
    obstacles.push({
      type: 'bumper',
      id: 'guard',
      pos: [cup[0] - 0.2, 0, cup[2] - c.s * 1.25],
      radius: 0.32,
      height: 0.4,
      strength: 1,
      phase: 0,
    });
  if (c.t > 0.55)
    obstacles.push({
      type: 'roller',
      id: 'gatekeeper',
      from: [D - 1.5, H, -1.7],
      to: [D - 1.5, H, 1.7],
      radius: 0.3,
      period: lerp(4.5, 3, c.t),
      look: ROLLS[c.world] ?? 'steel',
      phase: c.r() * 6,
    });
  const bestZ = mouths[gold];
  return {
    par: 3,
    tee: a.tee,
    cup,
    path: route(a.shape, [D - 0.6, H, bestZ], [D + 1.9, 0, bestZ], cup),
    solids: [
      // The deck's far end is the block the pipes run into, so it has no rail of its own.
      ...greens([a.shape, deck], { wallH: 0.5, open: (x) => x > D - 0.01 }),
      ...greens([low], { wallH: 0.45 }),
      block(D + 0.22, 0, 0.44, 4.8, -0.3, H + 1.15, 0, STONE[c.world]),
      // Short posts part the mouths.
      pillar(D - 0.25, -0.75, 0.34, H, 0.5, STONE[c.world]),
      pillar(D - 0.25, 0.75, 0.34, H, 0.5, STONE[c.world]),
    ],
    obstacles,
    collectibles: [
      ...coinLine(c.id, [1.5, H, 0], [3.5, H, 0], 3),
      item(c.id, 'gem', gx - 0.4, 0, -c.s * 2.6),
    ],
    tip: 'Three pipes, three places to land. The gold-rimmed one is the tightest and drops you by the cup.',
  };
}

/** A keep: straight through its sliding door, or up and over the wall by the side ramp. */
function castle(c: Ctx): Built {
  const w = lerp(2.2, 1.9, c.t);
  const X = 8.8;
  const stone = STONE[c.world];
  const s = c.s;
  // Forecourt and courtyard: every lane ends flush against one, so no floor lies on another.
  const front = lane([
    { x: -0.7, z: 0, w },
    { x: 2.5, z: 0, w },
  ]);
  const forecourt = lane([
    { x: 2.5, z: 0, w: 3.4 },
    { x: 5.3, z: 0, w: 3.4 },
  ]);
  const gateway = lane([
    { x: 5.3, z: 0, w: 2 },
    { x: 10.4, z: 0, w: 2 },
  ]);
  const yard = lane([
    { x: 10.4, z: 0, w: 5.4 },
    { x: 15.8, z: 0, w: 5.4 },
  ]);
  const ow = lerp(1.5, 1.15, c.t);
  // Wide turns on and off: a turn tighter than the ramp is wide would cross its own rails.
  const over = lane([
    { x: 3.8, z: -s * 1.7, w: ow },
    { x: 3.8, z: -s * 2.35, w: ow },
    { x: 4.17, z: -s * 3.25, w: ow },
    { x: 4.9, z: -s * 3.82, y: 0.04, w: ow },
    { x: 5.8, z: -s * 4, y: 0.15, w: ow },
    { x: 8, z: -s * 4, y: 1.05, w: ow },
    { x: 9.8, z: -s * 4, y: 1.05, w: ow },
    { x: 11.3, z: -s * 4, y: 0.5, w: ow },
    { x: 12.4, z: -s * 3.95, y: 0.08, w: ow },
    { x: 13.05, z: -s * 3.75, w: ow },
    { x: 13.45, z: -s * 3.2, w: ow },
    { x: 13.45, z: -s * 2.7, w: ow },
  ]);
  const cup: Vec3 = [14, 0, s * 0.7];
  const obstacles: Obstacle[] = [
    {
      type: 'landmark',
      id: 'keep',
      kind: 'castle',
      pos: [X, 0, 0],
      rotY: 0,
      size: [1.5, 2.5, 3.5],
      phase: 0,
    },
    {
      type: 'mover',
      id: 'door',
      size: [0.24, 0.75, 1.95],
      from: [X, 0.38, -s * 1.95],
      to: [X, 0.38, 0],
      period: lerp(4.6, 3.2, c.t),
      rotY: 0,
      role: 'block',
      phase: c.r() * 6,
    },
  ];
  if (c.t > 0.3)
    obstacles.push({
      type: 'spinner',
      id: 'guard',
      pos: [12.2, 0, 0],
      length: 2.2,
      arms: 2,
      speed: lerp(0.8, 1.7, c.t) * s,
      height: 0.3,
      thickness: 0.18,
      phase: c.r() * 6,
    });
  return {
    par: c.t > 0.5 ? 4 : 3,
    tee: [0, 0, 0],
    cup,
    path: route(front, gateway, [11, 0, 0], cup),
    solids: [
      ...greens([front, forecourt, gateway, yard, over], { wallH: 0.4 }),
      pillar(X, -1.75, 1.5, 0, 2.3, stone),
      pillar(X, 1.75, 1.5, 0, 2.3, stone),
      // The arch over the door (well clear of a ball).
      block(X, 0, 0.8, 2.1, 1.25, 0.55, 0, stone),
    ],
    obstacles,
    collectibles: [
      ...coinLine(c.id, [1.4, 0, 0], [3, 0, 0], 2),
      ...coinLine(c.id, [8.2, 1.05, -s * 4], [9.8, 1.05, -s * 4], 3),
      item(c.id, 'gem', 15.1, 0, -s * 1.2),
    ],
    tip: 'Time the sliding door, or take the ramp up and over the wall.',
  };
}

/** Three terraces: pick a gap in each ledge and drop to the tier below. */
function cascade(c: Ctx): Built {
  const s = c.s;
  const H = lerp(1.5, 1.9, c.t);
  const tiers = [
    { x0: -0.7, x1: 4.6, y: H },
    { x0: 4.6, x1: 9.4, y: H / 2 },
    { x0: 9.4, x1: 14.4, y: 0 },
  ];
  const Z = 2.5;
  const o = WALL_T / 2;
  const narrow = lerp(0.95, 0.65, c.t);
  const gaps = [
    [
      { z: 0, w: narrow },
      { z: s * 1.65, w: 1.3 },
    ],
    [
      { z: s * 1.4, w: narrow },
      { z: -s * 1.55, w: 1.3 },
    ],
  ];
  const solids: Solid[] = [];
  tiers.forEach((tier, i) => {
    solids.push(slab(tier.x0, -Z, tier.x1, Z, tier.y));
    solids.push(
      wall([tier.x0, tier.y, -Z - o], [tier.x1, tier.y, -Z - o], 0.55),
      wall([tier.x0, tier.y, Z + o], [tier.x1, tier.y, Z + o], 0.55),
    );
    if (i === 0) solids.push(wall([tier.x0 - o, tier.y, -Z], [tier.x0 - o, tier.y, Z]));
    if (i === tiers.length - 1) {
      solids.push(wall([tier.x1 + o, tier.y, -Z], [tier.x1 + o, tier.y, Z], 0.55));
      return;
    }
    const next = tiers[i + 1];
    solids.push(riser([tier.x1 - o, tier.y, -Z], [tier.x1 - o, tier.y, Z], WALL_T, tier.y - FLOOR_T, next.y));
    let z = -Z;
    for (const g of [...gaps[i]].sort((a, b) => a.z - b.z)) {
      const lo = g.z - g.w / 2;
      if (lo - z > 0.1) solids.push(wall([tier.x1, tier.y, z], [tier.x1, tier.y, lo]));
      z = g.z + g.w / 2;
    }
    if (Z - z > 0.1) solids.push(wall([tier.x1, tier.y, z], [tier.x1, tier.y, Z]));
  });
  const cup: Vec3 = [12.6, 0, -s * 0.9];
  const obstacles: Obstacle[] = [
    {
      type: 'landmark',
      id: 'falls',
      kind: 'falls',
      pos: [4.6, 0, -s * Z],
      rotY: 0,
      size: [H, 4.8, -s],
      phase: 0,
    },
    { type: 'bumper', id: 'b1', pos: [6.3, H / 2, s * 1.6], radius: 0.4, height: 0.4, strength: 1, phase: 0 },
    {
      type: 'bumper',
      id: 'b2',
      pos: [7.6, H / 2, -s * 0.6],
      radius: 0.35,
      height: 0.4,
      strength: 1,
      phase: 0,
    },
  ];
  if (c.t > 0.4)
    obstacles.push({
      type: 'roller',
      id: 'sweeper',
      from: [11, 0, -2],
      to: [11, 0, 2],
      radius: 0.36,
      period: lerp(4.4, 2.8, c.t),
      look: ROLLS[c.world] ?? 'steel',
      phase: c.r() * 6,
    });
  const zones: Zone[] = [];
  return {
    par: c.t > 0.65 ? 4 : 3,
    // The falls run down one side.
    keep: Array.from({ length: 14 }, (_, i): [number, number, number] => [i - 0.8, -s * (Z + 0.78), 0.8]),
    tee: [0, H, 0],
    cup,
    path: [[0, H, 0], [4.4, H, 0], [5, H / 2, 0], [9.2, H / 2, s * 1.4], [9.8, 0, s * 1.4], cup],
    solids,
    zones,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [1.5, H, 0], [3.8, H, 0], 3),
      ...coinLine(c.id, [10.2, 0, s * 1.2], [11.6, 0, s * 0.2], 2),
      item(c.id, 'gem', 8.6, H / 2, -s * 2),
    ],
    tip: 'The narrow gaps are the quick way down; the wide ones drop you among trouble.',
  };
}

/**
 * Cuts the floor ribbons where `over` is true into pieces with no earth curtain under them, so a
 * bridge can be seen (and rolled) under.
 */
function openSpan(solids: Solid[], over: (p: Vec3) => boolean): Solid[] {
  return solids.flatMap((s) => {
    if (s.shape !== 'ribbon' || !s.left || !s.right) return [s];
    const { left, right } = s;
    const open = left.map((l, i) =>
      over([(l[0] + right[i][0]) / 2, (l[1] + right[i][1]) / 2, (l[2] + right[i][2]) / 2]),
    );
    const out: Solid[] = [];
    let from = 0;
    for (let i = 1; i <= left.length; i++)
      if (i === left.length || open[i] !== open[from]) {
        const to = Math.min(left.length, i + 1);
        if (to - from > 1)
          out.push({
            ...strip(left.slice(from, to), right.slice(from, to), s.surface, !open[from]),
            color: s.color,
          });
        from = i;
      }
    return out.length ? out : [s];
  });
}

/** Out, round and up: the green crosses over its own start on a bridge and winds down again. */
function flyover(c: Ctx): Built {
  const s = c.s;
  const w = lerp(2.3, 1.75, c.t);
  const bank = lerp(0.55, 0.22, c.t);
  const p = (x: number, z: number, y = 0, b = 0): Station => ({ x, z: s * z, y, w, bank: s * b });
  const track = lane([
    p(-0.7, 0),
    p(3, 0),
    p(6.5, 0),
    p(9.4, 0.8, 0.05, -bank),
    p(10.6, 3.6, 0.3, -bank),
    p(9, 6.2, 0.65, -bank),
    p(6, 6.8, 0.95),
    p(3.8, 5.4, 1.2, -bank),
    p(3.1, 3, 1.35),
    p(3.1, 0, 1.35),
    p(3.1, -2.6, 1.2),
    p(3.9, -4.6, 0.8, -bank),
    p(6.2, -5.7, 0.35, -bank),
    p(8.6, -5.8),
    p(12 - chord(2.1, w), -5.8),
  ]);
  const green = disc(12, -s * 5.8, 2.1, 0, 12 - chord(2.1, w));
  const cup: Vec3 = [12.4, 0, -s * 5.8];
  const obstacles: Obstacle[] = [
    {
      type: 'landmark',
      id: 'piers',
      kind: 'piers',
      pos: [3.1, 1.35, 0],
      rotY: 0,
      size: [w, 1.35, 3.2],
      phase: 0,
    },
  ];
  if (c.t > 0.25)
    obstacles.push({
      type: 'pendulum',
      id: 'mallet',
      pos: [8.9, 0, -s * 5.8],
      rotY: 0,
      width: w,
      period: lerp(3.4, 2.4, c.t),
      swing: 1,
      phase: c.r() * 6,
    });
  return {
    par: 4,
    tee: [0, 0, 0],
    cup,
    path: route(track, cup),
    solids: openSpan(
      greens([track, green], { wallH: 0.44 }),
      (p) => p[1] > 0.9 && p[0] < 4.4 && Math.abs(p[2]) < w / 2 + 1,
    ),
    obstacles,
    collectibles: [
      ...coinLine(c.id, [4.4, 0, 0], [6, 0, 0], 2),
      ...coinLine(c.id, [3.1, 1.35, s * 1.6], [3.1, 1.35, -s * 1.6], 4),
      item(c.id, 'gem', 12.4, 0, -s * 7.3),
    ],
    tip: 'Round the bend, up over your own tee and down to the green. Give it pace.',
  };
}

/** A tower in a ring green with a beam sweeping round it: go either way. */
function lighthouse(c: Ctx): Built {
  const s = c.s;
  const W = lerp(2.4, 1.9, c.t);
  const R = 3.8;
  const r = 1.5;
  const cx = 6 + chord(R, W);
  const a = approach(c, [6, 0, 0], W);
  const cup: Vec3 = [cx + (R + r) / 2, 0, 0];
  const stone = STONE[c.world];
  const obstacles: Obstacle[] = [
    {
      type: 'landmark',
      id: 'tower',
      kind: 'lighthouse',
      pos: [cx, 0, 0],
      rotY: 0,
      size: [r * 2, 4.6, r * 2],
      phase: 0,
    },
    {
      type: 'spinner',
      id: 'beam',
      pos: [cx, 0, 0],
      length: R * 2 - 0.5,
      arms: 1,
      speed: lerp(0.8, 1.35, c.t) * s,
      height: 0.3,
      thickness: 0.18,
      phase: c.r() * 6,
      // One arm, swinging round the back from lane to lane: whichever side it is away from is
      // open, and it turns back before it reaches the cup, so it can't carry a ball for ever.
      swing: Math.PI - 0.45,
      facing: Math.PI,
    },
  ];
  // One side is slow (sand), the other quick (a speed pad) but, later on, guarded.
  const mid = (R + r) / 2;
  const zones: Zone[] = [
    { kind: 'sand', center: [cx - 0.2, 0.45, s * mid], size: [1.6, 1, 1.3], rotY: 0, dir: 0, strength: 1 },
    {
      kind: 'boost',
      center: [cx - 1.4, 0.45, -s * (mid - 0.25)],
      size: [1.1, 1, 1],
      rotY: s * 0.55,
      dir: -s * 0.55,
      strength: 7.5,
    },
  ];
  if (c.t > 0.5)
    zones.push({
      kind: 'sand',
      center: [cx + mid - 0.2, 0.45, -s * 1.15],
      size: [1.2, 1, 0.9],
      rotY: 0,
      dir: 0,
      strength: 1,
    });
  const inRing = (x: number, z: number) => Math.hypot(x - cx, z) < R - 0.05;
  return {
    par: c.t > 0.6 ? 4 : 3,
    tee: a.tee,
    cup,
    path: route(a.shape, [cx - mid, 0, 0], [cx, 0, -s * mid], cup),
    solids: [
      ...greens([a.shape], { open: inRing }),
      annulus(cx, 0, r - 0.1, 0, R, 0, undefined, { x: 6, w: W }),
      ...ringWall(cx, 0, 0, R, Math.PI, W + WALL_T),
      pillar(cx, 0, r * 2 - 0.1, 0, 1, stone),
    ],
    zones,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [cx - 1, 0, s * 2.7], [cx + 1, 0, s * 2.7], 3),
      item(c.id, 'gem', cx + 0.2, 0, -s * (R - 0.45)),
    ],
    tip: 'The beam swings from one side of the tower to the other: go the way it has just left.',
  };
}

/** Is (x, z) within `pad` of a solid's footprint? */
export function onSolid(sd: Solid, x: number, z: number, pad: number): boolean {
  if (sd.shape === 'ribbon' && sd.left && sd.right) {
    const { left, right } = sd;
    for (let i = 0; i + 1 < left.length; i++) {
      const quad = [left[i], left[i + 1], right[i + 1], right[i]];
      let inside = false;
      for (let k = 0, j = 3; k < 4; j = k++) {
        const a = quad[k],
          b = quad[j];
        if (a[2] > z !== b[2] > z && x < ((b[0] - a[0]) * (z - a[2])) / (b[2] - a[2]) + a[0])
          inside = !inside;
        const vx = b[0] - a[0],
          vz = b[2] - a[2];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[2]) * vz) / (vx * vx + vz * vz || 1)));
        if (Math.hypot(x - a[0] - vx * t, z - a[2] - vz * t) < pad) return true;
      }
      if (inside) return true;
    }
    return false;
  }
  const dx = x - sd.center[0],
    dz = z - sd.center[2];
  if (sd.shape !== 'box') return Math.hypot(dx, dz) < sd.size[0] / 2 + pad;
  const a = sd.rot?.[1] ?? 0;
  const u = dx * Math.cos(a) - dz * Math.sin(a),
    v = dx * Math.sin(a) + dz * Math.cos(a);
  return Math.abs(u) < sd.size[0] / 2 + pad && Math.abs(v) < sd.size[2] / 2 + pad;
}

/**
 * Moats and ponds hugging the hole, the way adventure golf is laid out: clear of the green, the
 * rails, the big scenery and the camera's usual spot behind the tee.
 */
function ponds(b: Built, r: () => number): Zone[] {
  const low = Math.min(
    ...b.solids
      .filter((s) => s.role === 'floor')
      .map((s) =>
        s.shape === 'ribbon' && s.left ? Math.min(...s.left.map((p) => p[1])) : s.center[1] + s.size[1] / 2,
      ),
  );
  const xs = b.path.map((p) => p[0]),
    zs = b.path.map((p) => p[2]);
  const [x0, x1, z0, z1] = [
    Math.min(...xs) - 4,
    Math.max(...xs) + 6,
    Math.min(...zs) - 6,
    Math.max(...zs) + 6,
  ];
  const clear = (x: number, z: number) =>
    !b.solids.some((s) => onSolid(s, x, z, 0.5)) &&
    !(b.keep ?? []).some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr) &&
    Math.hypot(x - b.tee[0], z - b.tee[2]) > 3.4;
  const out: Zone[] = [];
  let area = 0;
  for (let tries = 0; tries < 260 && area < 55; tries++) {
    // Later tries make do with smaller pools.
    const k = tries < 130 ? 1 : 0.65;
    const w = range(r, 2.6, 5.4) * k,
      d = range(r, 1.8, 3.6) * k;
    const cx = range(r, x0, x1),
      cz = range(r, z0, z1),
      rot = r() * Math.PI;
    const cos = Math.cos(rot),
      sin = Math.sin(rot);
    let fits = true;
    for (let u = -w / 2; fits && u <= w / 2 + 0.01; u += w / 8)
      for (let v = -d / 2; fits && v <= d / 2 + 0.01; v += d / 6)
        fits = clear(cx + u * cos + v * sin, cz - u * sin + v * cos);
    // Close enough to the hole to be part of it.
    if (!fits || !b.solids.some((s) => onSolid(s, cx, cz, Math.max(w, d) / 2 + 1.6))) continue;
    out.push(zone('water', cx, cz, w, d, low, { rotY: rot }));
    area += w * d;
  }
  return out;
}

const PIECES: { id: SetPieceId; minDepth: number; build: (c: Ctx) => Built }[] = [
  { id: 'volcano', minDepth: 0, build: volcano },
  { id: 'cascade', minDepth: 0, build: cascade },
  { id: 'lighthouse', minDepth: 1, build: lighthouse },
  { id: 'pipes', minDepth: 1, build: pipes },
  { id: 'castle', minDepth: 2, build: castle },
  { id: 'flyover', minDepth: 2, build: flyover },
];

export const isSetPiece = (id: string | undefined): id is SetPieceId => PIECES.some((p) => p.id === id);

/** How often a golf stage is a set piece rather than a generated hole. */
const CHANCE = { hole: 0.55, boss: 0.7 };

/** The set piece a stage gets, if any. Each run shuffles its own order, so neighbours differ. */
export function setPieceFor(seed: number, index: number, spec: StageSpec): SetPieceId | null {
  const r = rng(hashString(`hop-piece:${seed}:${index}:${spec.variant}`));
  if (r() >= (spec.kind === 'boss' ? CHANCE.boss : CHANCE.hole)) return null;
  const deal = rng(hashString(`hop-deal:${seed}`));
  const order = PIECES.map((p) => ({ p, k: deal() })).sort((a, b) => a.k - b.k);
  // Neighbouring holes and the doors of a fork get different pieces: each hole moves one place
  // along the shuffled list and each door two, so with an even number of pieces an odd gap between
  // holes is never made up. A piece not unlocked yet leaves a generated hole instead.
  const from = index + 2 * ((spec.variant % 10) + Math.floor(spec.variant / 10));
  const { p } = order[from % order.length];
  return p.minDepth <= spec.depth ? p.id : null;
}

/** Build one set-piece hole. */
export function setPieceHole(
  seed: number,
  index: number,
  spec: StageSpec,
  piece: SetPieceId,
  bossName?: string,
): HoleInput {
  const r = rng(hashString(`hop-set:${seed}:${index}:${spec.variant}`));
  const boss = spec.kind === 'boss';
  const t = Math.min(1, spec.depth / MAX_DEPTH + (boss ? 0.12 : 0));
  const world = spec.world in STONE ? spec.world : 'meadow';
  const id = `hop${seed}-${index}`;
  const def = PIECES.find((p) => p.id === piece)!;
  const b = def.build({ id, r, t, boss, s: r() < 0.5 ? 1 : -1, world });

  // Scenery round the edge of the hole (kept off the course by the renderer).
  const xs = b.path.map((p) => p[0]),
    zs = b.path.map((p) => p[2]);
  const x0 = Math.min(...xs) - 4,
    x1 = Math.max(...xs) + 4,
    z0 = Math.min(...zs) - 5,
    z1 = Math.max(...zs) + 5;
  const props: Decor[] = [];
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? z0 - range(r, 0, 1.5) : z1 + range(r, 0, 1.5);
    props.push(
      decor(pick(r, PROPS[world]), x0 + ((x1 - x0) * (i + r())) / 10, 0, side, range(r, 0.8, 1.3), r() * 6),
    );
  }

  const water = ponds(b, r);
  const wet = (x: number, z: number) =>
    water.some(
      (w) => Math.hypot(x - w.center[0], z - w.center[2]) < Math.max(w.size[0], w.size[2]) / 2 + 0.6,
    );

  return makeHole({
    id,
    name: boss && bossName ? bossName : NAMES[piece][world],
    par: b.par,
    fairway: false,
    points: [b.tee, b.cup],
    tee: b.tee,
    cup: b.cup,
    path: b.path,
    solids: b.solids,
    zones: [...(b.zones ?? []), ...water],
    obstacles: b.obstacles,
    collectibles: b.collectibles,
    decor: props.filter((d) => !wet(d.pos[0], d.pos[2])),
    tip: boss ? `Boss hole! Clear it to bank a trinket and stardust. ${b.tip}` : b.tip,
  });
}
