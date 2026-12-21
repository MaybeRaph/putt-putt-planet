import type { Boss, Obstacle, Solid, Vec3, Zone } from '../schema';
import { pick, range } from '../rng';
import { block, coinLine, item, pillar, wall, zone } from '../courses/builder';
import { chord, disc, greens, lane, route, type Shape, type Station } from '../courses/shapes';
import { ROLLS, STONE, approach, lerp, type Built, type Ctx } from './piecekit';

/**
 * Boss arenas (v2.0): one for every planet. Three locks keep the cup shut and any player's ball
 * breaks one by hitting it; each broken lock changes the fight (see sim/boss.ts). Which side is
 * which, where the locks stand and how tight it all is changes from run to run.
 */
export interface Arena extends Built {
  boss: Boss;
}

const TAU = Math.PI * 2;

/** Strokes the three locks add to par: a crew can share them out. */
const lockPar = (crew: number): number => (crew <= 1 ? 3 : crew === 2 ? 2 : 1);

/**
 * A round green of radius `R` as one lane along +x: in through a mouth `w` wide, and out through
 * one `out` wide that runs on for `tail` metres (`out` 0: closed).
 */
function round(cx: number, R: number, w: number, out = 0, tail = 0, y = 0): Shape {
  const from = Math.asin(w / 2 / R),
    to = Math.PI - (out ? Math.asin(out / 2 / R) : 0.02);
  const st: Station[] = [];
  const n = 12;
  for (let k = 0; k <= n; k++) {
    const a = from + ((to - from) * k) / n;
    st.push({ x: cx - R * Math.cos(a), z: 0, y, w: 2 * R * Math.sin(a) });
  }
  if (out && tail) st.push({ x: cx + chord(R, out) + tail, z: 0, y, w: out });
  const s = lane(st);
  s.openStart = true;
  return s;
}

/** A point on a circle, `deg` degrees round from +x. */
const around = (cx: number, r: number, deg: number, y = 0): Vec3 => [
  cx + Math.cos((deg * Math.PI) / 180) * r,
  y,
  Math.sin((deg * Math.PI) / 180) * r,
];

const lock = (pos: Vec3) => ({ pos });

/** Meadow: the way to the cup is through the windmill, and the windmill is not in a good mood. */
function mill(c: Ctx): Arena {
  const w = lerp(2.5, 2.1, c.t),
    R = lerp(4.3, 3.9, c.t),
    W = 2.7;
  const a = approach(c, [6, 0, 0], w);
  const cx = 6 + chord(R, w);
  const yard = round(cx, R, w, W, 4.9);
  const mx = cx + chord(R, W) + 1.15;
  const stone = STONE[c.world];
  const solids: Solid[] = greens([a.shape, yard]);
  // Standing stones between the way in and the two locks at the sides.
  for (const k of c.t > 0.3 ? [1, -1] : [c.s])
    solids.push(pillar(cx - 2 + range(c.r, -0.25, 0.25), k * range(c.r, 1.35, 1.7), 0.75, 0, 0.8, stone));
  const rock = (id: string, x: number, wave: number): Obstacle => {
    const half = Math.sqrt(Math.max(1, R * R - (x - cx) ** 2)) - 0.55;
    return {
      type: 'roller',
      id,
      from: [x, 0, -half],
      to: [x, 0, half],
      radius: 0.38,
      period: lerp(5.4, 4.2, c.t),
      look: ROLLS[c.world] ?? 'boulder',
      phase: c.r() * 6,
      wave,
      pace: [1],
    };
  };
  const cup: Vec3 = [mx + 2.5, 0, range(c.r, -0.4, 0.4)];
  return {
    par: 3,
    tee: a.tee,
    cup,
    path: route(a.shape, [cx, 0, 0], [mx - 1.4, 0, 0], [mx + 1, 0, 0], cup),
    solids,
    obstacles: [
      {
        type: 'windmill',
        id: 'boss',
        pos: [mx, 0, 0],
        rotY: 0,
        speed: lerp(0.8, 1.05, c.t),
        bladeLength: 2.5,
        tunnelWidth: lerp(1.05, 0.85, c.t),
        baseWidth: W,
        phase: c.r() * 6,
      },
      rock('rock1', cx + 1.15, 1),
      rock('rock2', cx - 1.35, 2),
    ],
    collectibles: [
      ...coinLine(c.id, [mx - 0.4, 0, 0], [mx + 0.4, 0, 0], 2),
      item(c.id, 'gem', cx + R * 0.55, 0, -c.s * R * 0.62),
    ],
    keep: [[mx, 0, 3.4]],
    tip: 'Break the three locks in the yard, then time your putt through the gate.',
    boss: {
      figure: 'mill',
      pos: [mx, 0, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.7, -2, 2.5],
      locks: [
        lock([cx - 0.1, 0, R - 0.95]),
        lock([cx - 0.1, 0, -(R - 0.95)]),
        lock([cx + R * 0.52, 0, c.s * R * 0.55]),
      ],
      moves: ['The sails speed up!', 'Now they turn the other way!', 'The gate is open. Full speed!'],
    },
  };
}

/** Candy: a long hall of rolling jawbreakers, and the machine that keeps throwing in more. */
function candy(c: Ctx): Arena {
  const w = lerp(2.5, 2.1, c.t),
    W = lerp(4.6, 4.2, c.t);
  const a = approach(c, [5, 0, 0], w, 5);
  const hall = lane([
    { x: 5, z: 0, w },
    { x: 6.3, z: 0, w: W },
    { x: 12, z: 0, w: W },
    { x: 18.6, z: 0, w: W },
    { x: 20, z: 0, w: W * 0.72 },
  ]);
  hall.openStart = true;
  const s = c.s;
  const z = W / 2 - 0.75;
  const spots: Vec3[] = [
    [9.6, 0, s * z],
    [12.9, 0, -s * z],
    [16.2, 0, s * z],
  ];
  const solids: Solid[] = greens([a.shape, hall]);
  for (const [i, p] of spots.entries())
    solids.push(
      block(p[0] - 1.05, p[2] * 0.92, 0.36, 1.25, 0, 0.55, 0, ['#ff8fb8', '#8fd8ff', '#ffd76a'][i % 3]),
    );
  const ball = (id: string, x: number, wave?: number): Obstacle => ({
    type: 'roller',
    id,
    from: [x, 0, -(W / 2 - 0.45)],
    to: [x, 0, W / 2 - 0.45],
    radius: wave ? 0.34 : 0.4,
    period: lerp(4.4, 3.4, c.t) + c.r() * 0.5,
    look: 'jawbreaker',
    phase: c.r() * 6,
    ...(wave ? { wave } : {}),
  });
  const cup: Vec3 = [18.9, 0, range(c.r, -0.5, 0.5)];
  return {
    par: 2,
    tee: a.tee,
    cup,
    path: route(a.shape, [7, 0, 0], [12, 0, 0], cup),
    solids,
    obstacles: [
      ball('jaw1', 7.5),
      ball('jaw2', 11),
      ball('jaw3', 14.4),
      ball('more1', 13.5, 1),
      ball('more2', 9.8, 2),
      ball('more3', 17.4, 3),
    ],
    collectibles: [
      ...coinLine(c.id, [9.6, 0, -s * z], [10.6, 0, -s * z], 2),
      item(c.id, 'gem', 16.2, 0, -s * z),
    ],
    tip: 'Smash the three locks between the jawbreakers. Every one you break lets more of them in.',
    boss: {
      figure: 'candy',
      pos: [23, 0, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.15, 1.3, 1.45],
      locks: spots.map(lock),
      moves: ['More jawbreakers join in!', 'And another one!', 'One last guard at the cup!'],
    },
  };
}

/** Frozen: the king sits over his cup, and every lock you break makes him colder. */
function king(c: Ctx): Arena {
  const w = lerp(2.5, 2.1, c.t),
    R = lerp(4.8, 4.4, c.t);
  const a = approach(c, [6, 0, 0], w);
  const cx = 6 + chord(R, w);
  const hall = round(cx, R, w);
  const s = c.s;
  const stone = STONE[c.world];
  const solids: Solid[] = greens([a.shape, hall]);
  solids.push(pillar(cx - 1.7, s * 1.75, 0.8, 0, 1.2, stone), pillar(cx - 1.5, -s * 1.95, 0.6, 0, 1, stone));
  const ice = (x: number, z: number, sx: number, sz: number, wave?: number): Zone => ({
    ...zone('ice', x, z, sx, sz, 0),
    dir: 0,
    strength: 1,
    rotY: 0,
    ...(wave ? { wave } : {}),
  });
  const zones: Zone[] =
    (c.socks ?? 0) >= 2
      ? []
      : [
          ice(cx - 0.4, 0, 2.6, 2.2),
          ice(cx + 0.2, s * 2.55, 3.8, 2.4, 1),
          ice(cx + 0.2, -s * 2.55, 3.8, 2.4, 2),
          ice(cx + 2.7, 0, 2.6, 2.6, 3),
        ];
  const fist = (id: string, z: number, turn: number, wave?: number): Obstacle => ({
    type: 'shutter',
    id,
    pos: [cx + R - 2.95, 0, z],
    rotY: 0,
    size: [0.95, 1, 1.35],
    period: lerp(5.4, 4.4, c.t),
    shut: 0.42,
    look: 'fist',
    phase: turn * TAU,
    ...(wave ? { wave } : {}),
  });
  const cup: Vec3 = [cx + R - 1.25, 0, 0];
  return {
    par: 2,
    tee: a.tee,
    cup,
    path: route(a.shape, [cx, 0, 0], cup),
    solids,
    zones,
    obstacles: [fist('fist1', s * 0.75, 0), fist('fist2', -s * 0.75, 0.5, 1)],
    collectibles: [
      ...coinLine(c.id, [cx - 0.4, 0, -0.6], [cx - 0.4, 0, 0.6], 3),
      item(c.id, 'gem', cx + 2.4, 0, s * 3),
    ],
    tip: 'Three locks hold the cup shut. The ice spreads with every one, and mind his fists.',
    boss: {
      figure: 'king',
      pos: [cx + R + 2.3, 0, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.15, 1.35, 1.55],
      locks: [lock([cx - 0.3, 0, R - 1]), lock([cx - 0.3, 0, -(R - 1)]), lock([cx + 2.2, 0, -s * (R - 2)])],
      moves: [
        'The ice spreads, and both fists join in!',
        'Half the hall is frozen!',
        'Ice right up to the cup!',
      ],
    },
  };
}

/** Clockwork: a clock face with its hands still going round. */
function clock(c: Ctx): Arena {
  const w = lerp(2.5, 2.1, c.t),
    R = lerp(4.7, 4.4, c.t),
    W = 2;
  const a = approach(c, [6, 0, 0], w);
  const cx = 6 + chord(R, w);
  const face = round(cx, R, w, W, 2.7);
  const s = c.s;
  const stone = STONE[c.world];
  const solids: Solid[] = greens([a.shape, face]);
  // The hours, as studs round the rim.
  for (const deg of [30, 60, 120, 240, 300, 330])
    solids.push(pillar(...xz(around(cx, R - 0.42, deg)), 0.3, 0, 0.35, stone));
  const T = lerp(6.4, 5.2, c.t);
  const gate = (id: string, pos: Vec3, dir: number, size: Vec3, turn: number, wave?: number): Obstacle => ({
    type: 'shutter',
    id,
    pos,
    rotY: dir,
    size,
    period: T,
    shut: 0.5,
    look: 'cog',
    phase: turn * TAU,
    ...(wave ? { wave } : {}),
  });
  const ex = cx + chord(R, W);
  const cup: Vec3 = [ex + 1.75, 0, range(c.r, -0.3, 0.3)];
  const locks = [around(cx, R - 1, s * 78), around(cx, R - 1, -s * 78), around(cx, R - 1.1, s * 152)];
  const rad = (deg: number) => (deg * Math.PI) / 180;
  return {
    par: 3,
    tee: a.tee,
    cup,
    path: route(a.shape, [cx - 1.2, 0, 0], [cx + 1.2, 0, 0.7], [ex, 0, 0], cup),
    solids,
    obstacles: [
      {
        type: 'spinner',
        id: 'hour',
        pos: [cx, 0, 0],
        length: (R - 1.25) * 2,
        arms: 1,
        speed: s * lerp(0.75, 0.95, c.t),
        height: 0.36,
        thickness: 0.22,
        phase: c.r() * 6,
      },
      {
        type: 'spinner',
        id: 'minute',
        pos: [cx, 0, 0],
        length: (R - 2.1) * 2,
        arms: 1,
        speed: -s * lerp(0.95, 1.15, c.t),
        height: 0.3,
        thickness: 0.16,
        phase: c.r() * 6,
        wave: 2,
      },
      gate('strike', [ex + 0.35, 0, 0], 0, [0.3, 0.85, W], 0),
      gate('chime1', around(cx, R - 2.1, s * 78), rad(s * 78), [0.26, 0.75, 1.7], 0.5, 1),
      gate('chime2', around(cx, R - 2.1, -s * 78), rad(-s * 78), [0.26, 0.75, 1.7], 0, 1),
    ],
    collectibles: [
      ...coinLine(c.id, [cx - 1, 0, -s * 2], [cx + 1, 0, -s * 2], 3),
      item(c.id, 'gem', ...xyz(around(cx, R - 1, -s * 25))),
    ],
    tip: 'Mind the hands. On the half hour every gate changes over, so watch which ones are open.',
    boss: {
      figure: 'clock',
      pos: [ex + 5, 0, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.2, 1.4, 1.65],
      locks: locks.map(lock),
      moves: ['It strikes: gates by the locks!', 'A second hand, the other way!', 'Time is running faster!'],
    },
  };
}

/** Space: a black hole in the middle of the green, with the locks going round it. */
function hollow(c: Ctx): Arena {
  const w = lerp(2.5, 2.1, c.t),
    R = lerp(4.9, 4.5, c.t);
  const a = approach(c, [6, 0, 0], w);
  const cx = 6 + chord(R, w);
  const s = c.s;
  const solids: Solid[] = greens([a.shape, round(cx, R, w)]);
  const pull = (id: string, strength: number, wave?: number): Obstacle => ({
    type: 'magnet',
    id,
    pos: [cx, 0, 0],
    radius: R - 0.7,
    strength,
    period: 0,
    look: 'none',
    phase: 0,
    ...(wave ? { wave } : {}),
  });
  const cup: Vec3 = [cx + R - 0.95, 0, range(c.r, -0.6, 0.6)];
  return {
    par: 2,
    tee: a.tee,
    cup,
    path: route(a.shape, [cx - 2.2, 0, s * 1.6], [cx, 0, s * 2.9], [cx + 2.2, 0, s * 1.8], cup),
    solids,
    obstacles: [
      pull('pull', lerp(2, 2.7, c.t)),
      pull('pull1', 1.1, 1),
      pull('pull2', 1.1, 2),
      pull('pull3', 1, 3),
      {
        type: 'teleporter',
        id: 'horizon',
        a: [cx, 0, 0],
        b: [6.6, 0, 0],
        exitDir: Math.PI,
        radius: 0.5,
        exitSpeed: 1.6,
        look: 'hole',
        phase: 0,
      },
    ],
    collectibles: [
      ...coinLine(c.id, [cx - 1, 0, -s * 3.6], [cx + 1, 0, -s * 3.6], 3),
      item(c.id, 'gem', cx + 0.2, 0, s * 3.8),
    ],
    tip: 'The locks circle the black hole. Bend your putts round it, and do not get too close.',
    boss: {
      figure: 'void',
      pos: [cx, 0, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.25, 1.5, 1.75],
      locks: [0, 1, 2].map((k) => ({
        pos: [cx, 0, 0] as Vec3,
        orbit: { radius: 2.75, speed: s * lerp(0.28, 0.4, c.t), phase: (k / 3) * TAU + 0.6 },
      })),
      moves: ['It pulls harder!', 'And harder!', 'Hold on: full gravity!'],
    },
  };
}

/** Sakura: three rows of gates that open one after another. */
function fox(c: Ctx): Arena {
  const w = lerp(2.5, 2.1, c.t),
    L = lerp(2.05, 1.85, c.t);
  const W = L * 3 + 0.3;
  const a = approach(c, [5, 0, 0], w, 5);
  const court = lane([
    { x: 5, z: 0, w },
    { x: 6.4, z: 0, w: W },
    { x: 11, z: 0, w: W },
    { x: 15.2, z: 0, w: W },
    { x: 16.8, z: 0, w: W * 0.62 },
  ]);
  court.openStart = true;
  const s = c.s;
  const rows = [-1, 0, 1].map((k) => k * (L + 0.1));
  const solids: Solid[] = greens([a.shape, court]);
  for (const z of [-1, 1]) solids.push(wall([7.7, 0, z * (L / 2 + 0.05)], [12, 0, z * (L / 2 + 0.05)], 0.45));
  const T = lerp(7.2, 5.8, c.t);
  const order = s > 0 ? [0, 1, 2] : [2, 1, 0];
  const gate = (
    id: string,
    x: number,
    z: number,
    across: number,
    turn: number,
    shut: number,
    wave?: number,
  ): Obstacle => ({
    type: 'shutter',
    id,
    pos: [x, 0, z],
    rotY: 0,
    size: [0.16, 1.05, across],
    period: T,
    shut,
    look: 'shoji',
    phase: turn * TAU,
    ...(wave ? { wave } : {}),
  });
  const cup: Vec3 = [15.4, 0, pick(c.r, [-0.7, 0, 0.7])];
  return {
    par: 3,
    tee: a.tee,
    cup,
    path: route(a.shape, [6.6, 0, 0], [9, 0, 0], [12.4, 0, 0], cup),
    solids,
    obstacles: [
      ...rows.map((z, i) => gate(`front${i}`, 8.6, z, L - 0.08, order[i] / 3, 0.62)),
      ...rows.map((z, i) => gate(`back${i}`, 11.7, z, L - 0.08, (2 - order[i]) / 3, 0.62, 1)),
      gate('great', 14, cup[2], 2.3, 0, 0.55, 2),
    ],
    collectibles: [
      ...rows.map((z) => item(c.id, 'coin', 7.4, 0, z)),
      item(c.id, 'gem', 13, 0, s * (W / 2 - 0.6)),
    ],
    tip: 'One gate opens at a time. Follow the lit one, and come back through for the next lock.',
    boss: {
      figure: 'fox',
      pos: [20, 0, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.2, 1.35, 1.5],
      locks: rows.map((z, i) => lock([i === 1 ? 10.6 : 10, 0, z])),
      moves: ['A second row of gates!', 'The great gate guards the cup!', 'The gates move faster!'],
    },
  };
}

/** Lagoon: a teacup in the middle of the lagoon, and something in it that does not like golf. */
function kraken(c: Ctx): Arena {
  const w = lerp(2.5, 2.1, c.t),
    R = lerp(5, 4.7, c.t),
    rc = 1.35;
  const a = approach(c, [6, 0, 0], w);
  const cx = 6 + chord(R, w);
  const s = c.s;
  const solids: Solid[] = greens([a.shape, round(cx, R, w)]);
  solids.push(pillar(cx, 0, rc * 2, 0, 1.15, '#f3ead8'));
  const T = lerp(6, 4.9, c.t);
  const across = R - rc - 0.1;
  const arm = (id: string, deg: number, turn: number, wave?: number): Obstacle => ({
    type: 'shutter',
    id,
    pos: around(cx, rc + across / 2 + 0.05, deg),
    rotY: ((deg + 90) * Math.PI) / 180,
    size: [0.5, 0.62, across],
    period: T,
    shut: 0.36,
    look: 'tentacle',
    phase: turn * TAU,
    ...(wave ? { wave } : {}),
  });
  const cup: Vec3 = around(cx, R - 1.15, range(c.r, -7, 7));
  return {
    par: 2,
    tee: a.tee,
    cup,
    path: route(a.shape, ...[150, 120, 90, 60, 30].map((d) => around(cx, (R + rc) / 2 + 0.1, s * d)), cup),
    solids,
    obstacles: [
      arm('arm1', s * 122, 0),
      arm('arm2', -s * 122, 0.5),
      arm('arm3', s * 48, 0.25, 1),
      arm('arm4', -s * 48, 0.75, 2),
    ],
    collectibles: [
      ...coinLine(c.id, [cx - 0.6, 0, -s * (R - 0.6)], [cx + 0.6, 0, -s * (R - 0.6)], 3),
      item(c.id, 'gem', ...xyz(around(cx, rc + 0.75, -s * 25))),
    ],
    tip: 'The arms come down one after another. Go round the teacup while they are up.',
    boss: {
      figure: 'kraken',
      pos: [cx, 1.1, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.15, 1.3, 1.5],
      locks: [
        lock(around(cx, R - 1.05, s * 90)),
        lock(around(cx, R - 1.05, -s * 90)),
        lock(around(cx, rc + 0.95, s * 20)),
      ],
      moves: ['A third arm!', 'And a fourth!', 'It is furious now!'],
    },
  };
}

/** Temple: islands in the clouds, and bridges that come and go. */
function dragon(c: Ctx): Arena {
  const H = 1.4,
    w = lerp(2.4, 2.1, c.t),
    B = lerp(1.6, 1.35, c.t),
    R = 2.7,
    Ri = 1.45,
    Rt = 2.6,
    gap = lerp(2, 2.4, c.t);
  const up = lane([
    { x: -0.7, z: 0, w },
    { x: 1.8, z: 0, w },
    { x: 4.8, z: 0, y: H, w },
    { x: 6, z: 0, y: H, w },
  ]);
  const cx = 6 + chord(R, w);
  const plaza = round(cx, R, w, B, 0, H);
  const z0 = chord(R, B),
    zi = z0 + gap + chord(Ri, B);
  const tx = cx + chord(R, B) + gap + chord(Rt, B);
  const isles = [1, -1].map((k) => disc(cx, k * zi, Ri, H));
  const throne = disc(tx, 0, Rt, H);
  const half = B / 2 - 0.04;
  const open = (x: number, z: number): boolean =>
    (Math.abs(x - cx) < half && Math.abs(z) > z0 - 0.4 && Math.abs(z) < zi) ||
    (Math.abs(z) < half && x > cx && x < tx);
  const stone = STONE[c.world];
  const s = c.s;
  const solids: Solid[] = [
    ...greens([up, plaza, ...isles, throne], { open, wallH: 0.4 }),
    pillar(cx - 0.2, s * 0.9, 0.5, H, 0.9, stone),
  ];
  const T = lerp(8, 6.6, c.t);
  const bridge = (
    id: string,
    pos: Vec3,
    dir: number,
    length: number,
    turn: number,
    there: number,
  ): Obstacle => ({
    type: 'bridge',
    id,
    pos,
    rotY: dir,
    size: [length + 0.12, 0.14, B],
    period: T,
    there,
    phase: turn * TAU,
  });
  const cup: Vec3 = [tx + Rt - 1.05, H, 0];
  return {
    par: 4,
    tee: [0, 0, 0],
    cup,
    path: [
      [0, 0, 0],
      [1.8, 0, 0],
      [4.8, H, 0],
      [cx, H, 0],
      [cx + chord(R, B), H, 0],
      [tx - chord(Rt, B), H, 0],
      cup,
    ],
    solids,
    obstacles: [
      bridge('left', [cx, H, z0 + gap / 2], Math.PI / 2, gap, 0, 0.62),
      bridge('right', [cx, H, -(z0 + gap / 2)], Math.PI / 2, gap, 0.5, 0.62),
      bridge('throne', [cx + chord(R, B) + gap / 2, H, 0], 0, gap, 0.25, 0.7),
      {
        type: 'shutter',
        id: 'tail',
        pos: [tx + 0.35, H, 0],
        rotY: 0,
        size: [0.5, 0.6, 3.1],
        period: T * 0.72,
        shut: 0.4,
        look: 'tail',
        phase: 0,
        wave: 1,
      },
    ],
    collectibles: [
      item(c.id, 'gem', cx, H, -s * (zi + 0.7)),
      ...coinLine(c.id, [cx + 0.9, H, -0.7], [cx + 0.9, H, 0.7], 3),
    ],
    tip: 'The bridges fade in and out. Cross while they glow, and never stop on one.',
    boss: {
      figure: 'dragon',
      pos: [tx + Rt + 1.9, H, 0],
      rotY: Math.PI,
      scale: 1,
      pace: [1, 1.15, 1.3, 1.45],
      locks: [lock([cx, H, zi + 0.35]), lock([cx, H, -(zi + 0.35)]), lock([tx - 0.35, H, s * 1.55])],
      moves: [
        'The tail comes down across the throne!',
        'The bridges fade faster!',
        'The way to the cup is clear!',
      ],
    },
  };
}

const xz = (p: Vec3): [number, number] => [p[0], p[2]];
const xyz = (p: Vec3): [number, number, number] => [p[0], p[1], p[2]];

export const ARENAS: Record<string, (c: Ctx) => Arena> = {
  meadow: mill,
  candy,
  frozen: king,
  clockwork: clock,
  space: hollow,
  sakura: fox,
  lagoon: kraken,
  temple: dragon,
};

/** The boss hole of a planet, for a crew of `crew`. */
export function bossArena(c: Ctx, crew: number): Arena {
  const b = (ARENAS[c.world] ?? mill)(c);
  return { ...b, par: Math.min(8, b.par + lockPar(crew) + (c.t > 0.55 ? 1 : 0)) };
}
