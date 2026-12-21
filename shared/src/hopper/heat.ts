import type { HoleInput, Obstacle, Solid, Vec3, Zone } from '../schema';
import { WALL_T } from '../courses/builder';
import { pick } from '../rng';
import { PRESTIGE } from './defs';
import { STORM } from './storm';

/**
 * Prestige "heat": what a finished golf hole gets on top of full depth from the first prestige
 * on, or in a storm. Its own machinery runs faster, and more moving hazards are set across its
 * straights.
 * Works on any hole, set piece or generated, because it reads the finished solids.
 */
export function turnUpHeat(
  hole: HoleInput,
  r: () => number,
  loop: number,
  world: string,
  storm = 0,
): void {
  const f = (1 + Math.min(PRESTIGE.maxSpeedUp, PRESTIGE.speedPerLoop * loop)) * STORM.speed(storm);
  const obstacles = (hole.obstacles ?? []).map((o) => quicken(o as Obstacle, f));
  // A boss brings all the machinery its arena has room for.
  if (hole.boss) {
    hole.obstacles = obstacles;
    return;
  }
  const count = Math.min(
    PRESTIGE.maxHazards,
    (loop > 0 ? PRESTIGE.hazards + loop - 1 : 0) + STORM.hazards(storm),
  );
  if (!count) {
    hole.obstacles = obstacles;
    return;
  }
  // Well clear of everything where the hole allows; where it does not, a little closer.
  const spots = hazardSpots(hole, obstacles, r, 1, []);
  if (spots.length < count) spots.push(...hazardSpots(hole, obstacles, r, 0.65, spots));
  spots.length = Math.min(count, spots.length);
  const look =
    world === 'candy'
      ? 'jawbreaker'
      : world === 'frozen'
        ? 'snowball'
        : world === 'meadow'
          ? 'boulder'
          : 'steel';
  spots.forEach((s, i) => {
    const [x, y, z] = s.p;
    const nx = -Math.sin(s.ang),
      nz = Math.cos(s.ang);
    // Rolling balls and swinging hammers turn about, so no two extras in a row are alike.
    if (i % 2 === 0 || s.width > 3.2) {
      const radius = Math.max(0.24, Math.min(0.34, s.width * 0.15));
      // Rail to rail, or across the middle of a wide green.
      const a = Math.min(2.4, s.left - WALL_T / 2 - radius - 0.04),
        b = Math.min(2.4, s.right - WALL_T / 2 - radius - 0.04);
      obstacles.push({
        type: 'roller',
        id: `heat${i}`,
        from: [x + nx * a, y, z + nz * a],
        to: [x - nx * b, y, z - nz * b],
        radius,
        period: (3.6 + r() * 0.8) / f,
        look,
        phase: r() * 6,
      });
    } else {
      const mid = (s.left - s.right) / 2;
      obstacles.push({
        type: 'pendulum',
        id: `heat${i}`,
        pos: [x + nx * mid, y, z + nz * mid],
        rotY: s.ang,
        width: s.width,
        period: (2.9 + r() * 0.5) / f,
        swing: 1,
        phase: r() * 6,
      });
    }
  });
  hole.obstacles = obstacles;
}

function quicken(o: Obstacle, f: number): Obstacle {
  switch (o.type) {
    case 'windmill':
    case 'spinner':
      return { ...o, speed: o.speed * f };
    case 'mover':
    case 'pendulum':
    case 'roller':
    case 'shutter':
    case 'bridge':
      return { ...o, period: o.period / f };
    case 'magnet':
      return { ...o, strength: o.strength * f, period: o.period / f };
    default:
      return o;
  }
}

interface Spot {
  p: Vec3;
  /** Heading of the lane here. */
  ang: number;
  /** Clear floor between the rails, and how far each rail's middle is to the two sides. */
  width: number;
  left: number;
  right: number;
}

/**
 * Flat, railed stretches of the hole's line with room for a hazard, in a random order. `room`
 * scales how clear of the tee, the cup and other things they must be; `taken` are spots used.
 */
function hazardSpots(
  hole: HoleInput,
  obstacles: Obstacle[],
  r: () => number,
  room: number,
  taken: Spot[],
): Spot[] {
  const solids = (hole.solids ?? []) as Solid[];
  const path = (hole.path ?? []) as Vec3[];
  const tee = hole.tee as Vec3,
    cup = hole.cup as Vec3;
  const far = (p: Vec3, q: Vec3, d: number) => Math.hypot(p[0] - q[0], p[2] - q[2]) > d;
  const busy: Vec3[] = obstacles.flatMap((o) =>
    o.type === 'teleporter'
      ? [o.a, o.b]
      : o.type === 'mover' || o.type === 'roller'
        ? [o.from, o.to]
        : [o.pos],
  );
  const zones = (hole.zones ?? []) as Zone[];
  const inZone = (p: Vec3) =>
    zones.some((z) => {
      const dx = p[0] - z.center[0],
        dz = p[2] - z.center[2];
      const c = Math.cos(z.rotY ?? 0),
        s = Math.sin(z.rotY ?? 0);
      return (
        Math.abs(dx * c - dz * s) < z.size[0] / 2 + 0.6 && Math.abs(dx * s + dz * c) < z.size[2] / 2 + 0.6
      );
    });

  const found: Spot[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i],
      b = path[i + 1];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.2 || Math.abs(b[1] - a[1]) > 0.05) continue;
    const dx = (b[0] - a[0]) / len,
      dz = (b[2] - a[2]) / len;
    for (let s = 0; s < len; s += 0.6) {
      const p: Vec3 = [a[0] + dx * s, a[1], a[2] + dz * s];
      if (
        !far(p, tee, 3.4 * room) ||
        !far(p, cup, 2.4 * room) ||
        inZone(p) ||
        busy.some((q) => !far(p, q, 1.9 * room))
      )
        continue;
      const left = toRail(solids, p, -dz, dx),
        right = toRail(solids, p, dz, -dx);
      const width = left + right - WALL_T;
      if (!(width >= 1.6 && width <= 6.6)) continue;
      // Level floor right across, and a little way before and after.
      let level = true;
      for (let k = -right + 0.3; level && k <= left - 0.3; k += 0.3)
        level = onFloor(solids, p[0] - dz * k, p[2] + dx * k, p[1]);
      for (const k of [-1, -0.5, 0.5, 1])
        level &&= onFloor(solids, p[0] + dx * k * room, p[2] + dz * k * room, p[1]);
      if (level) found.push({ p, ang: Math.atan2(dz, dx), width, left, right });
    }
  }
  const out: Spot[] = [];
  while (found.length) {
    const s = pick(r, found);
    found.splice(found.indexOf(s), 1);
    if ([...taken, ...out].every((o) => far(o.p, s.p, 4 * room))) out.push(s);
  }
  return out;
}

/** Distance from p along (nx, nz) to the first rail or block at the ball's height. */
function toRail(solids: Solid[], p: Vec3, nx: number, nz: number): number {
  let best = Infinity;
  for (const s of solids) {
    if (s.role === 'floor' || s.shape === 'ribbon') continue;
    const y = p[1] + 0.16;
    if (y < s.center[1] - s.size[1] / 2 - 0.05 || y > s.center[1] + s.size[1] / 2 + 0.05) continue;
    const ox = s.center[0] - p[0],
      oz = s.center[2] - p[2];
    if (s.shape !== 'box') {
      const t = ox * nx + oz * nz;
      if (t > 0 && Math.abs(ox * nz - oz * nx) < s.size[0] / 2 + 0.5)
        best = Math.min(best, t - s.size[0] / 2);
      continue;
    }
    // The rail's centreline runs along the box's own x axis.
    const yaw = s.rot?.[1] ?? 0;
    const ex = Math.cos(yaw) * s.size[0],
      ez = -Math.sin(yaw) * s.size[0];
    const ax = ox - ex / 2,
      az = oz - ez / 2;
    const det = nz * ex - nx * ez;
    if (Math.abs(det) < 1e-6) continue;
    const t = (az * ex - ax * ez) / det;
    const u = (nx * az - nz * ax) / det;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}

/** Is there level floor at (x, z) at height y? */
function onFloor(solids: Solid[], x: number, z: number, y: number): boolean {
  return solids.some((s) => {
    if (s.role !== 'floor') return false;
    if (s.shape === 'ribbon' && s.left && s.right) {
      const { left, right } = s;
      for (let i = 0; i + 1 < left.length; i++) {
        const q = [left[i], left[i + 1], right[i + 1], right[i]];
        let inside = false;
        for (let k = 0, j = 3; k < 4; j = k++)
          if (
            q[k][2] > z !== q[j][2] > z &&
            x < ((q[j][0] - q[k][0]) * (z - q[k][2])) / (q[j][2] - q[k][2]) + q[k][0]
          )
            inside = !inside;
        if (inside && q.every((c) => Math.abs(c[1] - y) < 0.08)) return true;
      }
      return false;
    }
    if (s.shape !== 'box' || Math.abs(s.rot?.[2] ?? 0) > 0.01) return false;
    if (Math.abs(s.center[1] + s.size[1] / 2 - y) > 0.08) return false;
    const yaw = s.rot?.[1] ?? 0;
    const dx = x - s.center[0],
      dz = z - s.center[2];
    return (
      Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) <= s.size[0] / 2 + 0.01 &&
      Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) <= s.size[2] / 2 + 0.01
    );
  });
}
