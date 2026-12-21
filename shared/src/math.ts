import { PHYSICS } from './config';
import type { Vec3 } from './schema';

/** Quaternion as [x, y, z, w]. */
export type Quat = [number, number, number, number];

export const QUAT_ID: Quat = [0, 0, 0, 1];

/**
 * Left and right edges of a level-across strip of `width` along `path` (mitred at the joints, so
 * the strip keeps its width round bends). Each cross-section is horizontal, so a turning, sloping
 * path makes a smooth helicoid with no seams.
 */
export function ribbonEdges(
  path: Vec3[],
  width: number,
  dir0?: number,
  dir1?: number,
): { left: Vec3[]; right: Vec3[] } {
  const n = path.length;
  const left: Vec3[] = [],
    right: Vec3[] = [];
  const dir = (a: Vec3, b: Vec3) => {
    const dx = b[0] - a[0],
      dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  for (let i = 0; i < n; i++) {
    const d0 = dir(path[Math.max(0, i - 1)], path[Math.max(1, i)]);
    const d1 = dir(path[Math.min(n - 2, i)], path[Math.min(n - 1, i + 1)]);
    let tx = d0[0] + d1[0],
      tz = d0[1] + d1[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    let k = width / 2 / Math.max(0.5, tx * d1[0] + tz * d1[1]);
    // An end that meets a straight floor is cut square to that floor, so the two butt together
    // with no wedge-shaped gap or overlap.
    const end = i === 0 ? dir0 : i === n - 1 ? dir1 : undefined;
    if (end !== undefined) {
      tx = Math.cos(end);
      tz = Math.sin(end);
      k = width / 2;
    }
    const p = path[i];
    left.push([p[0] - tz * k, p[1], p[2] + tx * k]);
    right.push([p[0] + tz * k, p[1], p[2] - tx * k]);
  }
  return { left: unloop(left), right: unloop(right) };
}

/** Where two segments cross seen from above, as fractions along each, or null. */
export function crossingXZ(a: Vec3, b: Vec3, c: Vec3, d: Vec3): { t: number; u: number; x: Vec3 } | null {
  const rx = b[0] - a[0],
    rz = b[2] - a[2],
    sx = d[0] - c[0],
    sz = d[2] - c[2];
  const k = rx * sz - rz * sx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[2] - a[2]) * sx) / k,
    u = ((c[0] - a[0]) * rz - (c[2] - a[2]) * rx) / k;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  const y = (a[1] + (b[1] - a[1]) * t + c[1] + (d[1] - c[1]) * u) / 2;
  return { t, u, x: [a[0] + rx * t, y, a[2] + rz * t] };
}

/**
 * Cuts the little loops out of an edge line. Where a lane bends tighter than half its width the
 * inner edge runs past itself and back, which lays floor over floor and crosses the rails. The
 * points inside each loop are gathered at the crossing (the count stays the same, so the two
 * edges of a floor still pair up).
 */
export function unloop(edge: Vec3[]): Vec3[] {
  const out = edge.map((p) => [...p] as Vec3);
  for (let i = 0; i < out.length - 3; i++)
    for (let j = Math.min(out.length - 2, i + 40); j >= i + 2; j--) {
      const c = crossingXZ(out[i], out[i + 1], out[j], out[j + 1]);
      // (A corkscrew passes over itself a turn later: that is a different height, not a loop.)
      if (!c || Math.abs(out[i][1] - out[j + 1][1]) > 0.5) continue;
      for (let k = i + 1; k <= j; k++) out[k] = [...c.x];
      i = j;
      break;
    }
  return out;
}

/** Edges of a ribbon solid: explicit edge lines when it has them, else its centreline widened. */
export function solidRibbon(s: {
  path?: Vec3[];
  left?: Vec3[];
  right?: Vec3[];
  size: Vec3;
}): { left: Vec3[]; right: Vec3[] } {
  if (s.left && s.right) return { left: s.left, right: s.right };
  return ribbonEdges(s.path ?? [], s.size[2]);
}

/**
 * Height of a dome's surface above its base at distance `rho` from its middle. v1.9: a cosine
 * bell (was a spherical cap): it meets the green tangentially and is rounded on top, so there is
 * no crease at the rim for the eye or for a rolling ball. Max slope = height * PI / diameter.
 */
export function domeHeightAt(size: Vec3, rho: number): number {
  const a = size[0] / 2,
    h = Math.max(0.01, size[1]);
  if (rho >= a) return 0;
  return h * 0.5 * (1 + Math.cos((Math.PI * rho) / a));
}

/**
 * A dome's surface as a polar grid: index 0 is the apex, then `rings` rings of `around` points
 * from just off the top out to the rim (the rim sits a hair under the green so the floor carries
 * the ball there). World space. Physics and rendering both use it, so what is drawn is what the
 * ball rolls on.
 */
export function domeGrid(center: Vec3, size: Vec3, around = 40, rings = 12): Vec3[] {
  const a = size[0] / 2;
  const out: Vec3[] = [[center[0], center[1] + domeHeightAt(size, 0), center[2]]];
  for (let i = 1; i <= rings; i++) {
    const rho = (a * i) / rings;
    const y = center[1] + (i === rings ? -0.003 : domeHeightAt(size, rho));
    for (let j = 0; j < around; j++) {
      const t = (Math.PI * 2 * j) / around;
      out.push([center[0] + rho * Math.cos(t), y, center[2] + rho * Math.sin(t)]);
    }
  }
  return out;
}

/** Triangle indices for `domeGrid` (counter-clockwise seen from above). */
export function domeGridIndex(around = 40, rings = 12): number[] {
  const idx: number[] = [];
  const at = (i: number, j: number) => 1 + (i - 1) * around + (j % around);
  for (let j = 0; j < around; j++) idx.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < rings; i++)
    for (let j = 0; j < around; j++) {
      const a = at(i, j),
        b = at(i, j + 1),
        c = at(i + 1, j),
        d = at(i + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  return idx;
}

/**
 * Funnel (v1.9): a round basin that a ball spins and bounces round before dropping through the
 * hole in its middle. `center` = middle of the rim at rim height, `size` = [rim diameter, depth,
 * hole diameter]. A collar (FUNNEL_COLLAR wide, tipping gently in) runs inside the rim, where the
 * straight green that feeds it overlaps it; inside that the surface falls away, half a cone and
 * half a gravity well (steepest at the hole). Nowhere is it flat enough for a ball to stop.
 */
export const FUNNEL_COLLAR = 0.48;
/** The collar tips gently inwards (too steep for a ball to stop on, gentle enough to look flat). */
export const FUNNEL_COLLAR_SLOPE = 0.1;

export function funnelHeightAt(size: Vec3, rho: number): number {
  const R = size[0] / 2,
    D = size[1],
    rh = size[2] / 2;
  const Rw = R - FUNNEL_COLLAR;
  if (rho >= Rw) return -FUNNEL_COLLAR_SLOPE * Math.max(0, R - rho);
  const q = Math.max(rh, rho);
  const u = (Rw - q) / (Rw - rh);
  const well = (rh / q - rh / Rw) / (1 - rh / Rw);
  return -FUNNEL_COLLAR_SLOPE * FUNNEL_COLLAR - D * (0.5 * u + 0.5 * well);
}

/** A funnel's surface as rings (hole edge outwards) of `around` points each, world space. */
export function funnelGrid(center: Vec3, size: Vec3, around = 48, rings = 18): Vec3[] {
  const R = size[0] / 2,
    rh = size[2] / 2;
  const out: Vec3[] = [];
  for (let i = 0; i <= rings; i++) {
    // Rings bunch up towards the hole, where the surface curves fastest.
    const u = i / rings;
    const rr = i === rings ? R : rh + (R - rh) * Math.pow(u, 1.6);
    const y = center[1] + funnelHeightAt(size, rr);
    for (let j = 0; j < around; j++) {
      const t = (Math.PI * 2 * j) / around;
      out.push([center[0] + rr * Math.cos(t), y, center[2] + rr * Math.sin(t)]);
    }
  }
  return out;
}

/** Triangle indices for `funnelGrid` (facing up). */
export function funnelGridIndex(around = 48, rings = 18): number[] {
  const idx: number[] = [];
  const at = (i: number, j: number) => i * around + (j % around);
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < around; j++) {
      const a = at(i, j),
        b = at(i, j + 1),
        c = at(i + 1, j),
        d = at(i + 1, j + 1);
      idx.push(a, b, c, b, d, c);
    }
  return idx;
}

/** Unit vector in the XZ plane for an angle (0 = +X, PI/2 = +Z). */
export function dirVec(angle: number): Vec3 {
  return [Math.cos(angle), 0, Math.sin(angle)];
}

/** Euler Y rotation that maps local +X onto dirVec(angle). */
export function yawFor(angle: number): number {
  return -angle;
}

export function quatAxisAngle(ax: number, ay: number, az: number, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return [ax * s, ay * s, az * s, Math.cos(angle / 2)];
}

export function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/** Euler XYZ (same convention as THREE.Euler default) to quaternion. */
export function quatFromEuler(x: number, y: number, z: number): Quat {
  const c1 = Math.cos(x / 2),
    c2 = Math.cos(y / 2),
    c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2),
    s2 = Math.sin(y / 2),
    s3 = Math.sin(z / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

/** Quaternion from an orthonormal basis given as columns (x axis, y axis, z axis). */
export function quatFromBasis(xa: Vec3, ya: Vec3, za: Vec3): Quat {
  const m11 = xa[0],
    m12 = ya[0],
    m13 = za[0];
  const m21 = xa[1],
    m22 = ya[1],
    m23 = za[1];
  const m31 = xa[2],
    m32 = ya[2],
    m33 = za[2];
  const tr = m11 + m22 + m33;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s];
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    return [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s];
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    return [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s];
  }
  const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
  return [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s];
}

/** Euler XYZ from quaternion (inverse of quatFromEuler). */
export function eulerFromQuat(q: Quat): Vec3 {
  const [x, y, z, w] = q;
  const m11 = 1 - 2 * (y * y + z * z),
    m12 = 2 * (x * y - z * w),
    m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z),
    m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w),
    m33 = 1 - 2 * (x * x + y * y);
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  if (Math.abs(m13) < 0.9999999) {
    return [Math.atan2(-m23, m33), ey, Math.atan2(-m12, m11)];
  }
  return [Math.atan2(m32, m22), ey, 0];
}

export function rotateVec(q: Quat, v: Vec3): Vec3 {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const ix = qw * vx + qy * vz - qz * vy;
  const iy = qw * vy + qz * vx - qx * vz;
  const iz = qw * vz + qx * vy - qy * vx;
  const iw = -qx * vx - qy * vy - qz * vz;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const distXZ = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Is point p inside a box zone (center, size, rotation about Y only)? */
export function inYawBox(p: Vec3, center: Vec3, size: Vec3, rotY: number): boolean {
  const dx = p[0] - center[0];
  const dz = p[2] - center[2];
  // inverse-rotate by rotY (Euler Y convention)
  const c = Math.cos(rotY),
    s = Math.sin(rotY);
  const lx = c * dx - s * dz;
  const lz = s * dx + c * dz;
  return (
    Math.abs(lx) <= size[0] / 2 && Math.abs(lz) <= size[2] / 2 && Math.abs(p[1] - center[1]) <= size[1] / 2
  );
}

/**
 * Project p onto polyline path, returning distance along it (XZ, used for progress metrics).
 * `maxAlong` ignores path stretches that start beyond it (a ball beside a later leg, behind a
 * wall, hasn't really got that far).
 */
export function progressAlong(
  path: Vec3[],
  p: Vec3,
  maxAlong = Infinity,
): { along: number; dist: number; total: number } {
  let best = Infinity;
  let bestAlong = 0;
  let acc = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1];
    const abx = b[0] - a[0],
      abz = b[2] - a[2];
    const segLen = Math.hypot(abx, abz) || 1e-6;
    if (acc > maxAlong) {
      acc += segLen;
      continue;
    }
    let t = ((p[0] - a[0]) * abx + (p[2] - a[2]) * abz) / (segLen * segLen);
    t = clamp(t, 0, 1);
    const qx = a[0] + abx * t,
      qz = a[2] + abz * t,
      qy = a[1] + (b[1] - a[1]) * t;
    const d = Math.hypot(p[0] - qx, p[2] - qz) + Math.abs(p[1] - qy) * 0.5;
    if (d < best) {
      best = d;
      bestAlong = acc + segLen * t;
    }
    acc += segLen;
  }
  return { along: bestAlong, dist: best, total: acc };
}

/** A straight piece of rail, from one end to the other. */
export interface Run {
  a: Vec3;
  b: Vec3;
}

/** The point `d` metres further along a run's line from `from` (negative: back). */
function along(r: Run, from: number, d: number): Vec3 {
  const l = Math.hypot(r.b[0] - r.a[0], r.b[2] - r.a[2]) || 1;
  const t = from + d / l;
  return [r.a[0] + (r.b[0] - r.a[0]) * t, r.a[1] + (r.b[1] - r.a[1]) * t, r.a[2] + (r.b[2] - r.a[2]) * t];
}

/**
 * Tidies the rails along one edge, in order: where two run on past each other and make an X, both
 * are cut back to the crossing and whatever looped between them is dropped. (Neighbours at an
 * ordinary mitre overlap by half a rail and are left alone.)
 */
export function unloopRuns<T extends Run>(runs: T[]): T[] {
  const out = runs.map((r) => ({ ...r }));
  for (let i = 0; i < out.length - 1; i++)
    for (let j = Math.min(out.length - 1, i + 30); j > i; j--) {
      const p = out[i],
        q = out[j];
      const c = crossingXZ(p.a, p.b, q.a, q.b);
      if (!c || Math.abs(p.a[1] - q.b[1]) > 0.5) continue;
      const past = (1 - c.t) * Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]);
      const before = c.u * Math.hypot(q.b[0] - q.a[0], q.b[2] - q.a[2]);
      if (past < 0.16 || before < 0.16) continue;
      p.b = along(p, c.t, 0.08);
      q.a = along(q, c.u, -0.08);
      out.splice(i + 1, j - i - 1);
      break;
    }
  return out;
}

/** Cuts off rail ends that poke a little way through another rail (where one lane leaves another). */
export function trimStubs<T extends Run>(runs: T[]): T[] {
  const out = runs.map((r) => ({ ...r }));
  for (let i = 0; i < out.length; i++)
    for (let j = 0; j < out.length; j++) {
      if (i === j) continue;
      const p = out[i],
        q = out[j];
      const c = crossingXZ(p.a, p.b, q.a, q.b);
      if (!c || Math.abs(c.x[1] - (p.a[1] + (p.b[1] - p.a[1]) * c.t)) > 0.2) continue;
      const lp = Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]),
        lq = Math.hypot(q.b[0] - q.a[0], q.b[2] - q.a[2]);
      const sin = Math.abs((p.b[0] - p.a[0]) * (q.b[2] - q.a[2]) - (p.b[2] - p.a[2]) * (q.b[0] - q.a[0])) / (lp * lq || 1);
      if (sin < 0.35) continue;
      const head = c.t * lp,
        tail = (1 - c.t) * lp;
      if (tail > 0.16 && tail <= 0.45 && tail < head) p.b = along(p, c.t, 0.08);
      else if (head > 0.16 && head <= 0.45 && head < tail) p.a = along(p, c.t, -0.08);
    }
  return out;
}

/** Closest point on the authored path, slightly ahead, resting on it. */
export function rescuePoint(path: Vec3[], from: Vec3): Vec3 {
  const { along } = progressAlong(path, from);
  let acc = 0;
  const target = Math.max(0, along);
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1];
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (acc + l >= target || i === path.length - 2) {
      const t = l > 0 ? Math.min(1, (target - acc) / l) : 0;
      return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t + PHYSICS.ballRadius + 0.02,
        a[2] + (b[2] - a[2]) * t,
      ];
    }
    acc += l;
  }
  const last = path[path.length - 1];
  return [last[0], last[1] + PHYSICS.ballRadius + 0.02, last[2]];
}
