import type { Collectible, Obstacle, Solid, Vec3, Zone } from '../schema';
import { pick, range } from '../rng';
import { block, coinLine, item, pillar, ringWall, strip, wall, zone, WALL_T } from '../courses/builder';
import { chord, disc, greens, lane, route, type Shape, type Station } from '../courses/shapes';
import { ROLLS, STONE, annulus, approach, lerp, type Built, type Ctx } from './piecekit';

/** More set pieces (v1.22): games you would find at a fairground, and layouts made up each time. */

/** What the maze's hedges are grown (or built) from. */
const HEDGE: Record<string, string> = {
  meadow: '#4f8f3f',
  candy: '#f48fb8',
  frozen: '#a8d8ee',
  clockwork: '#8d6a3c',
  space: '#6f74a8',
  sakura: '#5f8f52',
  lagoon: '#5fa05a',
  temple: '#8fa07a',
};

/** The height of a lane's middle at `x` (for lanes that run along +x). */
function heightAt(s: Shape, x: number): number {
  const c = s.centre;
  for (let i = 0; i + 1 < c.length; i++)
    if (x <= c[i + 1][0]) {
      const u = (x - c[i][0]) / (c[i + 1][0] - c[i][0] || 1);
      return lerp(c[i][1], c[i + 1][1], Math.max(0, Math.min(1, u)));
    }
  return c[c.length - 1][1];
}

/** A sloping board of pegs over a row of slots. The cup is behind one of them. */
export function pegboard(c: Ctx): Built {
  const H = lerp(1.25, 1.6, c.t);
  const w = lerp(2.4, 2, c.t);
  const a = approach(c, [4.2, H, 0], w, 4.6);
  const B = 5.2;
  const board = lane([
    { x: 4.2, z: 0, y: H, w },
    { x: 5.4, z: 0, y: H, w: B },
    { x: 6.1, z: 0, y: H, w: B },
    { x: 12.1, z: 0, y: 0, w: B },
    { x: 15.6, z: 0, y: 0, w: B },
  ]);
  board.openStart = true;
  const stone = STONE[c.world];
  const solids: Solid[] = greens([a.shape, board], { wallH: 0.5 });
  const obstacles: Obstacle[] = [];
  const bumpers = new Set(c.t > 0.35 ? [1, 3] : []);
  for (let row = 0; row < 4; row++) {
    const x = 7.3 + row * 1.2;
    const n = row % 2 ? 4 : 3;
    const lit = bumpers.has(row) ? Math.floor(c.r() * n) : -1;
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * 1.3;
      const y = heightAt(board, x);
      if (k === lit)
        obstacles.push({
          type: 'bumper',
          id: `peg${row}`,
          pos: [x, y, z],
          radius: 0.26,
          height: 0.4,
          strength: 0.6,
          phase: 0,
        });
      else solids.push(pillar(x, z, 0.3, y - 0.1, 0.65, stone));
    }
  }
  // Five slots; the cup lies behind one of the middle three.
  for (const z of [-1.56, -0.52, 0.52, 1.56]) solids.push(block(13, z, 1.1, 0.14, 0, 0.35, 0, stone));
  const gold = pick(c.r, [-1, 0, 1]);
  const cup: Vec3 = [14.5, 0, gold * 1.04];
  const far = gold === 0 ? c.s : -gold;
  const zones: Zone[] = [];
  if (!c.socks) zones.push(zone('sand', 13.1, far * 2.06, 0.9, 0.7, 0));
  return {
    par: c.t > 0.5 ? 3 : 2,
    tee: a.tee,
    cup,
    path: route(a.shape, [6.1, H, 0], [9, heightAt(board, 9), gold * 0.5], [12.2, 0, gold * 1.04], cup),
    solids,
    zones,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [5.6, H, -1.2], [5.6, H, 1.2], 3),
      item(c.id, 'gem', 14.6, 0, far * 2.06),
    ],
    tip: 'Let it go gently over the edge, and hope the pegs are kind. The cup is behind one of the slots.',
  };
}

/** A great bowl with the cup at the bottom: everything rolls down to it, in its own time. */
export function punchbowl(c: Ctx): Built {
  const W = lerp(2.5, 2, c.t);
  const R = 4.2,
    Rb = 3.45,
    Ri = 1.15;
  const h = lerp(0.75, 1.05, c.t);
  const cx = 6 + chord(R, W);
  const a = approach(c, [6, h, 0], W);
  const low = disc(cx, 0, Ri, 0);
  const stone = STONE[c.world];
  const on = (rad: number) => ((rad - Ri) / (Rb - Ri)) * h;
  const solids: Solid[] = [
    ...greens([a.shape], { wallH: 0.45, open: (x, z) => Math.hypot(x - cx, z) < R - 0.05 }),
    { ...annulus(cx, 0, Rb, h, R, h, undefined, { x: 6, w: W }), skirt: true },
    annulus(cx, 0, Ri, 0, Rb, h),
    strip(low.left, low.right, 'grass', false),
    ...ringWall(cx, 0, h, R, Math.PI, W + WALL_T),
  ];
  // Stones on the slope: more of them, and a gap that is harder to find, as the run goes on.
  const n = c.t > 0.5 ? 5 : c.t > 0.2 ? 4 : 3;
  const turn = c.r() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const b = turn + (k / n) * Math.PI * 2;
    solids.push(pillar(cx + Math.cos(b) * 2.1, Math.sin(b) * 2.1, 0.5, on(2.1) - 0.15, 0.75, stone));
  }
  const obstacles: Obstacle[] = [];
  if (c.t > 0.4)
    obstacles.push({
      type: 'pendulum',
      id: 'gate',
      pos: [5, h, 0],
      rotY: 0,
      width: W,
      period: lerp(3.4, 2.5, c.t),
      swing: 1,
      phase: c.r() * 6,
    });
  const cup: Vec3 = [cx, 0, 0];
  const ring: Collectible[] = [0.5, 1, 1.5].map((k) =>
    item(c.id, 'coin', cx - Math.cos(k) * (R - 0.38), h, c.s * Math.sin(k) * (R - 0.38)),
  );
  return {
    par: c.t > 0.75 ? 3 : 2,
    tee: a.tee,
    cup,
    path: route(a.shape, [cx - Rb, h, 0], [cx - Ri, 0, 0], cup),
    solids,
    obstacles,
    collectibles: [...ring, item(c.id, 'gem', cx + R - 0.4, h, 0)],
    tip: 'Straight at the cup is too fast to drop. Send it round the rim and let the bowl do the rest.',
  };
}

/** Hairpins down a hillside, with gaps in the rails where a brave putt drops a level early. */
export function switchbacks(c: Ctx): Built {
  const w = lerp(2.2, 1.85, c.t);
  const R = w / 2 + 0.55;
  const runs = c.t > 0.45 ? 4 : 3;
  const L = range(c.r, 5.6, 6.8);
  const drop = 0.5;
  const s = c.s;
  const bank = lerp(0.45, 0.25, c.t);
  const st: Station[] = [{ x: -0.75, z: 0, y: (runs - 1) * drop, w }];
  for (let k = 0; k < runs; k++) {
    const d = k % 2 ? -1 : 1;
    const y = (runs - 1 - k) * drop,
      z = s * k * 2 * R;
    const from = d > 0 ? 0 : L,
      to = d > 0 ? L : 0;
    for (const u of k ? [0.15, 0.5, 0.85] : [0, 0.25, 0.5, 0.85])
      st.push({ x: from + (to - from) * u, z, y, w });
    if (k === runs - 1) {
      st.push({ x: to + d * 0.9, z, y, w });
      break;
    }
    st.push({ x: to, z, y, w });
    for (let q = 1; q < 8; q++) {
      const b = (q / 8) * Math.PI;
      st.push({
        x: to + d * Math.sin(b) * R,
        z: z + s * (1 - Math.cos(b)) * R,
        y: y - (drop * q) / 8,
        w,
        bank: -d * s * bank * Math.sin(b),
      });
    }
    st.push({ x: to, z: z + s * 2 * R, y: y - drop, w });
  }
  const main = lane(st);
  // The short cuts: little ramps through the rails, never two in line.
  const cuts: Shape[] = [];
  const cutAt: number[] = [];
  for (let k = 0; k + 1 < runs; k++) {
    const x = L * (k % 2 ? range(c.r, 0.28, 0.4) : range(c.r, 0.6, 0.72));
    cutAt.push(x);
    const z = s * k * 2 * R;
    const y = (runs - 1 - k) * drop;
    cuts.push(
      lane([
        { x, z: z + s * (w / 2), y, w: lerp(1.25, 0.95, c.t) },
        { x, z: z + s * (2 * R - w / 2), y: y - drop, w: lerp(1.25, 0.95, c.t) },
      ]),
    );
  }
  const last = runs - 1;
  const d = last % 2 ? -1 : 1;
  const zl = s * last * 2 * R;
  const cup: Vec3 = [d > 0 ? L - 0.4 : 0.4, 0, zl + range(c.r, -0.3, 0.3)];
  const obstacles: Obstacle[] = [];
  if (c.t > 0.25) {
    const k = 1;
    obstacles.push({
      type: 'roller',
      id: 'rock',
      from: [L * 0.55, (runs - 1 - k) * drop, s * (k * 2 * R - w / 2 + 0.42)],
      to: [L * 0.55, (runs - 1 - k) * drop, s * (k * 2 * R + w / 2 - 0.42)],
      radius: 0.3,
      period: lerp(4.2, 2.8, c.t),
      look: ROLLS[c.world] ?? 'steel',
      phase: c.r() * 6,
    });
  }
  return {
    par: runs === 4 ? 4 : 3,
    tee: [0, (runs - 1) * drop, 0],
    cup,
    path: [...route(main).filter((p) => !(Math.abs(p[2] - zl) < 0.2 && (p[0] - cup[0]) * d > -0.5)), cup],
    solids: greens([main, ...cuts], { wallH: 0.45 }),
    obstacles,
    collectibles: [
      ...coinLine(c.id, [L * 0.35, last * drop, 0], [L * 0.55, last * drop, 0], 3),
      item(c.id, 'gem', cutAt[0], (last - 0.5) * drop, s * R),
      item(c.id, 'coin', L + R * 0.95, (last - 0.5) * drop, s * R),
    ],
    tip: 'Follow the hairpins down, or bank one through a gap in the rail and drop a level early.',
  };
}

/** A pinball table: up the shooter lane, round the top, down through the bumpers. */
export function pinball(c: Ctx): Built {
  const s = c.s;
  const R = 3.2;
  const x1 = 7.2;
  const rise = 0.5;
  const y = (x: number) => Math.max(0, Math.min(1, (x - 2.6) / (x1 + R - 2.6))) * rise;
  const st: Station[] = [
    { x: -0.7, z: 0, w: R * 2 },
    { x: 2.6, z: 0, w: R * 2 },
  ];
  for (const x of [4, 5.5, x1]) st.push({ x, z: 0, y: y(x), w: R * 2 });
  for (let k = 1; k <= 10; k++) {
    const b = (k / 10) * (Math.PI / 2) * 0.985;
    st.push({ x: x1 + Math.sin(b) * R, z: 0, y: y(x1 + Math.sin(b) * R), w: Math.cos(b) * R * 2 });
  }
  const table = lane(st);
  const zs = s * 2.5; // the shooter lane
  const zw = s * 1.85; // its inner wall
  const mid = (zw - s * R) / 2;
  const stone = STONE[c.world];
  const solids: Solid[] = [
    ...greens([table], { wallH: 0.5 }),
    wall([-0.7, 0, zw], [2.6, 0, zw], 0.45),
    wall([2.6, 0, zw], [x1 - 0.4, y(x1 - 0.4), zw], 0.45),
    // The flippers, held still: they funnel whatever comes down towards the cup.
    wall([3.5, y(3.5), -s * R], [2.5, 0, mid - s * 1.05], 0.35),
    wall([3.5, y(3.5), zw], [2.5, 0, mid + s * 1.05], 0.35),
  ];
  const obstacles: Obstacle[] = [
    [x1 + 0.2, mid, 0.42],
    [x1 - 1.4, mid - s * 1.15, 0.36],
    [x1 - 1.4, mid + s * 1.15, 0.36],
  ].map(([x, z, radius], i) => ({
    type: 'bumper' as const,
    id: `pin${i}`,
    pos: [x, y(x), z] as Vec3,
    radius,
    height: 0.45,
    strength: 0.9,
    phase: i,
  }));
  if (c.t > 0.35)
    obstacles.push({
      type: 'mover',
      id: 'drain',
      size: [0.25, 0.45, 0.95],
      from: [2.15, 0.22, mid - 0.75],
      to: [2.15, 0.22, mid + 0.75],
      period: lerp(3.8, 2.5, c.t),
      rotY: 0,
      role: 'block',
      phase: c.r() * 6,
    });
  const cup: Vec3 = [0.7, 0, mid + range(c.r, -0.6, 0.6)];
  solids.push(pillar(4.7, mid, 0.42, y(4.7) - 0.05, 0.6, stone));
  return {
    par: 3,
    tee: [0, 0, zs],
    cup,
    path: [
      [0, 0, zs],
      [2.6, 0, zs],
      [x1 - 0.4, y(x1 - 0.4), zs],
      [x1 + 1.5, y(x1 + 1.5), s * 1.6],
      [x1 + 2, y(x1 + 2), 0],
      [x1 + 1.2, y(x1 + 1.2), mid - s * 1.4],
      [x1 - 2.4, y(x1 - 2.4), mid - s * 0.6],
      [2.5, 0, mid],
      cup,
    ],
    solids,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [3.4, y(3.4), zs], [5.4, y(5.4), zs], 3),
      item(c.id, 'gem', x1 - 1.4, y(x1 - 1.4), mid),
    ],
    tip: 'Fire it up the side, round the top and down through the bumpers.',
  };
}

/** A hedge maze, grown afresh every time. */
export function maze(c: Ctx): Built {
  const nx = c.t > 0.55 ? 5 : 4,
    nz = 4;
  const S = lerp(1.8, 1.62, c.t);
  const X = 3.4;
  const at = (i: number, j: number): Vec3 => [X + (i + 0.5) * S, 0, (j - (nz - 1) / 2) * S];
  const key = (i: number, j: number) => i * nz + j;
  const start = key(0, c.s > 0 ? 1 : 2);
  let best: { open: Set<string>; way: number[]; turns: number } | null = null;
  const edge = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const around = (k: number) => {
    const i = Math.floor(k / nz),
      j = k % nz;
    const out: number[] = [];
    if (i > 0) out.push(key(i - 1, j));
    if (i < nx - 1) out.push(key(i + 1, j));
    if (j > 0) out.push(key(i, j - 1));
    if (j < nz - 1) out.push(key(i, j + 1));
    return out;
  };
  const want = lerp(2.4, 5, c.t);
  for (let tries = 0; tries < 12; tries++) {
    const open = new Set<string>();
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length) {
      const k = stack[stack.length - 1];
      const next = around(k).filter((n) => !seen.has(n));
      if (!next.length) {
        stack.pop();
        continue;
      }
      const n = pick(c.r, next);
      open.add(edge(k, n));
      seen.add(n);
      stack.push(n);
    }
    // A few gaps more than a true maze has, so there is always another way round.
    for (let g = 0; g < 3; g++) {
      const k = Math.floor(c.r() * nx * nz);
      open.add(edge(k, pick(c.r, around(k))));
    }
    const from = new Map<number, number>([[start, -1]]);
    const queue = [start];
    while (queue.length) {
      const k = queue.shift()!;
      for (const n of around(k))
        if (open.has(edge(k, n)) && !from.has(n)) {
          from.set(n, k);
          queue.push(n);
        }
    }
    for (let j = 0; j < nz; j++) {
      const way: number[] = [];
      for (let k = key(nx - 1, j); k !== -1; k = from.get(k)!) way.unshift(k);
      let turns = 0;
      for (let i = 1; i + 1 < way.length; i++) if (way[i + 1] - way[i] !== way[i] - way[i - 1]) turns++;
      if (!best || Math.abs(turns - want) < Math.abs(best.turns - want)) best = { open, way, turns };
    }
  }
  const { open, way, turns } = best!;
  const [z0, z1] = [(-nz / 2) * S, (nz / 2) * S];
  const gateZ = at(0, start % nz)[2];
  const w = Math.min(2, S);
  const run = lane([
    { x: -0.75, z: gateZ, w },
    { x: X, z: gateZ, w },
  ]);
  const floor = lane([
    { x: X, z: 0, w: z1 - z0 },
    { x: X + nx * S, z: 0, w: z1 - z0 },
  ]);
  const solids: Solid[] = greens([run, floor], { wallH: 0.6 });
  const hedge = HEDGE[c.world];
  const T = 0.3;
  // Hedges, each straight stretch as one piece.
  for (let i = 0; i + 1 < nx; i++)
    for (let j = 0, from = -1; j <= nz; j++) {
      const shut = j < nz && !open.has(edge(key(i, j), key(i + 1, j)));
      if (shut && from < 0) from = j;
      if (!shut && from >= 0) {
        const a = z0 + from * S,
          b = z0 + j * S;
        solids.push(
          block(X + (i + 1) * S, (a + b) / 2, T, b - a + (from > 0 && j < nz ? T : 0), 0, 0.66, 0, hedge),
        );
        from = -1;
      }
    }
  for (let j = 0; j + 1 < nz; j++)
    for (let i = 0, from = -1; i <= nx; i++) {
      const shut = i < nx && !open.has(edge(key(i, j), key(i, j + 1)));
      if (shut && from < 0) from = i;
      if (!shut && from >= 0) {
        const a = X + from * S,
          b = X + i * S;
        solids.push(block((a + b) / 2, z0 + (j + 1) * S, b - a, T, 0, 0.62, 0, hedge));
        from = -1;
      }
    }
  const cells = way.map((k) => at(Math.floor(k / nz), k % nz));
  const cup = cells[cells.length - 1];
  // Dead ends are worth a look.
  const off: Collectible[] = [];
  const onWay = new Set(way);
  for (let k = 0; k < nx * nz; k++) {
    if (onWay.has(k) || around(k).filter((n) => open.has(edge(k, n))).length !== 1) continue;
    const p = at(Math.floor(k / nz), k % nz);
    off.push(item(c.id, off.length ? 'coin' : 'gem', p[0], 0, p[2]));
  }
  const mid = cells[Math.floor(cells.length / 2)];
  return {
    par: Math.max(3, Math.min(6, Math.round(1.6 + turns * 0.62))),
    tee: [0, 0, gateZ],
    cup,
    path: [[0, 0, gateZ], [X - 0.6, 0, gateZ], ...cells],
    solids,
    collectibles: [
      ...coinLine(c.id, [1.4, 0, gateZ], [2.8, 0, gateZ], 3),
      item(c.id, 'coin', mid[0], 0, mid[2]),
      ...off.slice(0, 4),
    ],
    tip: 'No two mazes are alike. Look from above before you putt, and play off the hedges.',
  };
}

/** A half pipe: blocks fill the flat, so ride up the walls to get round them. */
export function halfpipe(c: Ctx): Built {
  const f = 1.05; // half the flat
  const X0 = 4.2;
  const n = c.t > 0.45 ? 3 : 2;
  const gap = 2.9;
  const X1 = X0 + 1.9 + n * gap;
  const X2 = X1 + 1.6;
  const X3 = X2 + 2.6;
  const a = approach(c, [X0, 0, 0], f * 2, 4.6);
  const prof: [number, number][] = [
    [f, 0],
    [f + 0.75, 0.22],
    [f + 1.35, 0.62],
    [f + 1.7, 1.05],
  ];
  const xs: [number, number][] = [
    [X0, 1],
    [X1, 1],
    [X1 + (X2 - X1) * 0.35, 0.78],
    [X1 + (X2 - X1) * 0.7, 0.22],
    [X2, 0],
    [X3, 0],
  ];
  const top = prof[prof.length - 1];
  const solids: Solid[] = [
    ...greens([a.shape], { wallH: 0.45, open: (x) => x > X0 - 0.01 }),
    strip(
      xs.map(([x]) => [x, 0, f]),
      xs.map(([x]) => [x, 0, -f]),
    ),
  ];
  for (const sd of [1, -1]) {
    for (let k = 0; k + 1 < prof.length; k++) {
      const inner = xs.map(([x, u]): Vec3 => [x, prof[k][1] * u, sd * prof[k][0]]);
      const outer = xs.map(([x, u]): Vec3 => [x, prof[k + 1][1] * u, sd * prof[k + 1][0]]);
      solids.push(sd > 0 ? strip(outer, inner) : strip(inner, outer));
    }
    const z = sd * (top[0] + WALL_T / 2);
    for (let i = 0; i + 1 < xs.length; i++)
      solids.push(
        wall([xs[i][0], xs[i][1] * top[1], z], [xs[i + 1][0] + 0.05, xs[i + 1][1] * top[1], z], 0.5),
      );
    // The ends of the walls are closed off, so nothing rolls out beside the way in.
    solids.push(
      block(
        X0 - 0.12,
        sd * (f + WALL_T + (top[0] - f) / 2),
        0.24,
        top[0] - f + WALL_T * 2,
        -0.3,
        1.75,
        0,
        STONE[c.world],
      ),
    );
  }
  solids.push(wall([X3 + WALL_T / 2, 0, -top[0] - WALL_T], [X3 + WALL_T / 2, 0, top[0] + WALL_T], 0.5));
  const collectibles: Collectible[] = [];
  const path: Vec3[] = [];
  let sd = c.s;
  const bw = lerp(1.5, 2 * f, Math.min(1, c.t * 2));
  for (let k = 0; k < n; k++) {
    const x = X0 + 2.1 + k * gap;
    solids.push(block(x, 0, 0.5, bw, 0, 0.6, 0, STONE[c.world]));
    path.push([x, 0.2, sd * (f + 0.6)], [x + gap / 2, 0, 0]);
    collectibles.push(
      item(c.id, 'coin', x, 0.4, sd * (f + 1)),
      item(c.id, 'coin', x + 0.6, 0.3, sd * (f + 0.8)),
    );
    sd = sd > 0 ? -1 : 1;
  }
  const cup: Vec3 = [X3 - 1.1, 0, range(c.r, -1.4, 1.4)];
  const obstacles: Obstacle[] = [];
  if (c.t > 0.6)
    obstacles.push({
      type: 'bumper',
      id: 'guard',
      pos: [cup[0] - 1.2, 0, cup[2]],
      radius: 0.3,
      height: 0.4,
      strength: 1,
      phase: 0,
    });
  return {
    par: n === 3 ? 4 : 3,
    tee: a.tee,
    cup,
    path: [...route(a.shape), ...path, [X2, 0, 0], cup],
    solids,
    obstacles,
    collectibles: [...collectibles, item(c.id, 'gem', X1 - 0.6, 0.75, -c.s * (f + 1.4))],
    tip: 'The blocks fill the middle: ride up the wall, over the top and back down.',
  };
}

/** Corner cushions: one firm putt can bounce round every corner to the cup. */
export function cushions(c: Ctx): Built {
  const W = lerp(2.6, 2.2, c.t);
  const runs = c.t > 0.3 && c.r() < 0.4 + c.t * 0.5 ? 3 : 2;
  const L = runs === 3 ? range(c.r, 6, 7) : range(c.r, 7.5, 9.5);
  const s = c.s;
  const D = WALL_T;
  const pitch = W + D;
  const z = (k: number) => s * k * pitch;
  const zMid = z((runs - 1) / 2);
  const floor = lane([
    { x: -0.8, z: zMid, w: pitch * runs - D },
    { x: L, z: zMid, w: pitch * runs - D },
  ]);
  const solids: Solid[] = greens([floor], { wallH: 0.5 });
  const obstacles: Obstacle[] = [];
  const cut = W * 0.82;
  const stone = STONE[c.world];
  const path: Vec3[] = [[0, 0, 0]];
  const gates: number[] = [];
  for (let k = 0; k + 1 < runs; k++) {
    const d = k % 2 ? -1 : 1;
    const end = d > 0 ? L : -0.8;
    const zd = z(k + 0.5);
    // The dividing wall stops short of the turn. One small gap in it is the way for the bold.
    const stop = end - d * (W + 0.15);
    const other = d > 0 ? -0.8 : L;
    const g = other + (stop - other) * range(c.r, 0.42, 0.68);
    const half = lerp(0.5, 0.36, c.t);
    gates.push(g);
    solids.push(
      wall([other, 0, zd], [g - d * half, 0, zd], 0.5),
      wall([g + d * half, 0, zd], [stop, 0, zd], 0.5),
    );
    for (const x of [g - d * half, g + d * half, stop]) solids.push(pillar(x, zd, 0.3, 0, 0.62, stone));
    // The cushions: the two corners of the turn cut off at 45 degrees.
    for (const [zc, side] of [
      [z(k) - (s * W) / 2, 1],
      [z(k + 1) + (s * W) / 2, -1],
    ])
      solids.push(wall([end - d * cut, 0, zc], [end, 0, zc + side * s * cut], 0.5));
    const tx = end - d * (W / 2 - 0.1);
    path.push([tx, 0, z(k)], [tx, 0, z(k + 1)]);
  }
  const last = runs - 1;
  const d = last % 2 ? -1 : 1;
  const cup: Vec3 = [
    d > 0 ? L - range(c.r, 1, 2) : range(c.r, 0.2, 1.4),
    0,
    z(last) + range(c.r, -0.25, 0.25),
  ];
  path.push(cup);
  const zones: Zone[] = [];
  if (c.t > 0.4)
    obstacles.push({
      type: 'mover',
      id: 'shuttle',
      size: [0.9, 0.5, 0.24],
      from: [gates[0] - 0.75, 0.25, z(0.5) + s * 0.4],
      to: [gates[0] + 0.75, 0.25, z(0.5) + s * 0.4],
      period: lerp(4, 2.8, c.t),
      rotY: 0,
      role: 'block',
      phase: c.r() * 6,
    });
  if (!c.socks && c.r() < 0.7) zones.push(zone('sand', L * 0.45, z(0) - s * W * 0.32, 1.5, W * 0.3, 0));
  return {
    par: runs,
    tee: [0, 0, 0],
    cup,
    path,
    solids,
    zones,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [L - W / 2, 0, z(0.25)], [L - W / 2, 0, z(0.75)], 3),
      item(c.id, 'gem', gates[0], 0, z(0.5)),
    ],
    tip: 'Straight and firm: the corner cushions send it round to the cup. Or try the gap in the wall.',
  };
}

/** Three roads to one green: the long safe one, the guarded one, and the one without rails. */
export function threeRoads(c: Ctx): Built {
  const s = c.s;
  const w = lerp(2.4, 2, c.t);
  const a = approach(c, [3.8, 0, 0], w, 4.4);
  const P = 6.2;
  const X0 = 6.4,
    X1 = X0 + lerp(5.6, 6.8, c.t);
  const pad = lane([
    { x: 3.8, z: 0, w },
    { x: 5, z: 0, w: P },
    { x: X0, z: 0, w: P },
  ]);
  const end = lane([
    { x: X1, z: 0, w: P },
    { x: X1 + 2.4, z: 0, w: P },
    { x: X1 + 3.8, z: 0, w: 3.4 },
  ]);
  const mw = lerp(1.7, 1.45, c.t);
  const mid = lane([
    { x: X0, z: 0, w: mw },
    { x: X1, z: 0, w: mw },
  ]);
  const out = s * 2.25;
  const m = (X0 + X1) / 2;
  const swing = s * 1.5;
  const long = lane([
    { x: X0, z: out, w: 1.5 },
    { x: X0 + 0.5, z: out, w: 1.5 },
    { x: X0 + 1.5, z: out + swing * 0.5, w: 1.5 },
    { x: m, z: out + swing, w: 1.6 },
    { x: X1 - 1.5, z: out + swing * 0.5, w: 1.5 },
    { x: X1 - 0.5, z: out, w: 1.5 },
    { x: X1, z: out, w: 1.5 },
  ]);
  const bw = lerp(1.15, 0.85, c.t);
  const bridge = lane([
    { x: X0, z: -out, w: bw },
    { x: m - 0.6, z: -out, y: 0.3, w: bw },
    { x: m + 0.6, z: -out, y: 0.3, w: bw },
    { x: X1, z: -out, w: bw },
  ]);
  const solids = greens([a.shape, pad, mid, long, bridge, end], {
    wallH: 0.42,
    open: (x, z) => x > X0 + 0.05 && x < X1 - 0.05 && Math.abs(z + out) < bw / 2 + 0.1,
  });
  const obstacles: Obstacle[] = [];
  const guard = pick(c.r, ['windmill', 'pendulum', 'roller'] as const);
  if (guard === 'windmill')
    obstacles.push({
      type: 'windmill',
      id: 'guard',
      pos: [m, 0, 0],
      rotY: 0,
      speed: lerp(0.7, 1.2, c.t),
      bladeLength: 1.4,
      tunnelWidth: 0.8,
      baseWidth: mw + 0.35,
      phase: c.r() * 6,
    });
  else if (guard === 'pendulum')
    for (const x of c.t > 0.4 ? [m - 1.1, m + 1.1] : [m])
      obstacles.push({
        type: 'pendulum',
        id: `guard${x > m ? 1 : 0}`,
        pos: [x, 0, 0],
        rotY: 0,
        width: mw,
        period: lerp(3.3, 2.5, c.t),
        swing: 1,
        phase: c.r() * 6,
      });
  else
    for (const x of c.t > 0.4 ? [m - 1, m + 1] : [m])
      obstacles.push({
        type: 'roller',
        id: `guard${x > m ? 1 : 0}`,
        from: [x, 0, mw / 2 - 0.36],
        to: [x, 0, 0.36 - mw / 2],
        radius: 0.26,
        period: lerp(3.6, 2.5, c.t),
        look: ROLLS[c.world] ?? 'steel',
        phase: c.r() * 6,
      });
  // The cup sits at the end of one of the quicker roads.
  const cup: Vec3 = [X1 + 1.9, 0, pick(c.r, [-out * 0.75, 0, -out * 0.4])];
  const zones: Zone[] = [
    zone('water', m, -out, X1 - X0 - 0.9, 1.5, 0, {}),
    zone('boost', m, out + swing, 1, 0.9, 0, { strength: 6, dir: 0 }),
  ];
  return {
    par: 3,
    tee: a.tee,
    cup,
    path: route(a.shape, [X0 - 0.4, 0, 0], mid, [X1 + 0.5, 0, 0], cup),
    solids,
    zones,
    obstacles,
    collectibles: [
      ...coinLine(c.id, [m - 1.2, 0, out + swing * 0.9], [m + 1.2, 0, out + swing * 0.9], 4),
      item(c.id, 'gem', m, 0.3, -out),
    ],
    tip: 'Three roads: the long one is safe, the middle one is guarded, and the bridge has no rails.',
  };
}
