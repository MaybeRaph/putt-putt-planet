import type { Solid, Vec3 } from '../schema';
import { trimStubs, unloop, unloopRuns, type Run } from '../math';
import { strip, wall, WALL_H, WALL_T } from './builder';

/**
 * Free-form greens (see docs/COURSE_DESIGN.md): lanes along smooth curves, whose width and bank
 * can change on the way, and round greens. `greens` turns any mix of them into floors with rails
 * round the outside of the whole, so lanes can fork, merge and open into greens freely.
 */

/** A point the lane's centreline passes through. */
export interface Station {
  x: number;
  z: number;
  y?: number;
  /** Lane width here. */
  w?: number;
  /** How far the outside edge is raised here: + lifts the left edge (walking along the lane), - the right. */
  bank?: number;
}

export interface Shape {
  /** The two edges, point for point. */
  left: Vec3[];
  right: Vec3[];
  /** Centreline (camera hints and the hole path). */
  centre: Vec3[];
  /** No rail across the first end (something else leads into it). */
  openStart?: boolean;
}

const STEP = 0.4;

/**
 * Smooth value between p1 and p2 (Catmull-Rom), held between the two so a flat stretch stays
 * flat and a ramp never dips below its foot.
 */
function cr(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const v =
    0.5 *
    (2 * p1 +
      (p2 - p0) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
      (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  return Math.max(Math.min(p1, p2), Math.min(Math.max(p1, p2), v));
}

/** Positions curve freely (no clamping), or a bend would be cut into straight pieces. */
function crFree(p0: number, p1: number, p2: number, p3: number, t: number): number {
  return (
    0.5 *
    (2 * p1 +
      (p2 - p0) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
      (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
  );
}

export function lane(stations: Station[]): Shape {
  const s = stations.map((p) => ({ y: 0, w: 2.2, bank: 0, ...p }));
  const pts: Required<Station>[] = [];
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[Math.max(0, i - 1)],
      b = s[i],
      c = s[i + 1],
      d = s[Math.min(s.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(c.x - b.x, c.z - b.z) / STEP));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push({
        x: crFree(a.x, b.x, c.x, d.x, t),
        z: crFree(a.z, b.z, c.z, d.z, t),
        y: cr(a.y, b.y, c.y, d.y, t),
        w: cr(a.w, b.w, c.w, d.w, t),
        bank: cr(a.bank, b.bank, c.bank, d.bank, t),
      });
    }
  }
  pts.push(s[s.length - 1]);

  const left: Vec3[] = [],
    right: Vec3[] = [],
    centre: Vec3[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const tx = (b.x - a.x) / l,
      tz = (b.z - a.z) / l;
    const h = p.w / 2;
    left.push([p.x - tz * h, p.y + Math.max(0, p.bank), p.z + tx * h]);
    right.push([p.x + tz * h, p.y + Math.max(0, -p.bank), p.z - tx * h]);
    centre.push([p.x, p.y + Math.abs(p.bank) / 2, p.z]);
  });
  return { left: unloop(left), right: unloop(right), centre };
}

/** How far from the middle of a round green of radius `r` a lane `w` wide meets its edge. */
export const chord = (r: number, w: number): number => Math.sqrt(Math.max(0, r * r - (w * w) / 4));

/**
 * A round green of radius `r`. `from` cuts it off flat at that x (see `chord`), so that a lane
 * running in from that side can end there without the two floors lying on top of each other.
 */
export function disc(x: number, z: number, r: number, y = 0, from?: number): Shape {
  const n = 24;
  const left: Vec3[] = [],
    right: Vec3[] = [],
    centre: Vec3[] = [];
  const start = from === undefined ? Math.PI : Math.acos(Math.max(-1, Math.min(1, (from - x) / r)));
  for (let i = 0; i <= n; i++) {
    const a = start * (1 - i / n);
    const px = x + r * Math.cos(a),
      half = Math.max(0.01, r * Math.sin(a));
    left.push([px, y, z + half]);
    right.push([px, y, z - half]);
    centre.push([px, y, z]);
  }
  return { left, right, centre };
}

/** Is (x, z) on this shape at about height y? */
function covers(s: Shape, x: number, z: number, y: number): boolean {
  for (let i = 0; i < s.left.length - 1; i++) {
    const q = [s.left[i], s.left[i + 1], s.right[i + 1], s.right[i]];
    let inside = false;
    for (let a = 0, b = 3; a < 4; b = a++) {
      const pa = q[a],
        pb = q[b];
      if (pa[2] > z !== pb[2] > z && x < ((pb[0] - pa[0]) * (z - pa[2])) / (pb[2] - pa[2]) + pa[0])
        inside = !inside;
    }
    if (inside && Math.abs((q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4 - y) < 0.3) return true;
  }
  return false;
}

export interface GreensOpts {
  wallH?: number;
  /** No rail where this returns true (an open side over water, say). */
  open?: (x: number, z: number) => boolean;
}

/** Floors for every shape, and rails along whatever edge of each is not on another shape. */
export function greens(shapes: Shape[], opts: GreensOpts = {}): Solid[] {
  const h = opts.wallH ?? WALL_H;
  const floors = shapes.map((s) => strip(s.left, s.right));
  const rails: Run[] = [];
  shapes.forEach((s, si) => {
    const own: Run[] = [];
    const others = shapes.filter((_, i) => i !== si);
    const outline: Vec3[] = [...s.left, ...[...s.right].reverse(), s.left[0]];
    // Which way is out: the outline runs left edge forward then right edge back, so it turns one
    // way all round; its signed area says which.
    let area = 0;
    for (let i = 0; i < outline.length - 1; i++)
      area += outline[i][0] * outline[i + 1][2] - outline[i + 1][0] * outline[i][2];
    const sign = area > 0 ? 1 : -1;
    let run: [Vec3, Vec3] | null = null;
    const flush = () => {
      if (run) own.push({ a: run[0], b: run[1] });
      run = null;
    };
    for (let i = 0; i < outline.length - 1; i++) {
      const a = outline[i],
        b = outline[i + 1];
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (len < 1e-3) continue;
      // (The outline's last side is the one across the first end.)
      if (s.openStart && i === outline.length - 2) continue;
      const nx = (sign * (b[2] - a[2])) / len,
        nz = (-sign * (b[0] - a[0])) / len;
      const parts = Math.max(1, Math.ceil(len / 0.3));
      for (let k = 0; k < parts; k++) {
        const lerp = (t: number): Vec3 => [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
        ];
        const p = lerp(k / parts),
          q = lerp((k + 1) / parts),
          m = lerp((k + 0.5) / parts);
        const hidden =
          others.some((o) => covers(o, m[0] + nx * 0.06, m[2] + nz * 0.06, m[1])) ||
          opts.open?.(m[0], m[2]);
        if (hidden) {
          flush();
          continue;
        }
        const off = WALL_T / 2;
        const pa: Vec3 = [p[0] + nx * off, p[1], p[2] + nz * off],
          qa: Vec3 = [q[0] + nx * off, q[1], q[2] + nz * off];
        // Carry the piece on while it stays in line, so a straight side is one rail.
        if (run && inLine(run[0], run[1], qa)) run = [run[0], qa];
        else {
          flush();
          run = [pa, qa];
        }
      }
    }
    flush();
    rails.push(...unloopRuns(own));
  });
  // Pieces meet end to end round a curve: stretch each a touch so no gap shows on the outside.
  const walls = trimStubs(rails).map((r) => wall(r.a, r.b, h));
  return [...floors, ...walls.map((r) => ({ ...r, size: [r.size[0] + 0.07, r.size[1], r.size[2]] as Vec3 }))];
}

function inLine(a: Vec3, b: Vec3, c: Vec3): boolean {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cx = u[1] * v[2] - u[2] * v[1],
    cy = u[2] * v[0] - u[0] * v[2],
    cz = u[0] * v[1] - u[1] * v[0];
  const l = Math.hypot(v[0], v[1], v[2]);
  return l < 3 && Math.hypot(cx, cy, cz) / (l || 1) < 0.015;
}

/** The centrelines of shapes one after another, thinned to hole-path points. */
export function route(...parts: (Shape | Vec3)[]): Vec3[] {
  const out: Vec3[] = [];
  for (const p of parts) {
    if (Array.isArray(p)) {
      out.push(p);
      continue;
    }
    p.centre.forEach((c, i) => {
      if (i % 4 === 0 || i === p.centre.length - 1) out.push(c);
    });
  }
  return out;
}
