import { decor } from '../courses/builder';
import type { Decor, HoleInput, Solid, Vec3 } from '../schema';
import { onSolid } from './setpieces';

/** A spot on a hole's line, and which way the line runs there. */
export interface At {
  x: number;
  y: number;
  z: number;
  /** Heading, radians from +x towards +z. */
  dir: number;
}

/** Points every `step` metres along a line, from `from` metres in to `until` metres before its end. */
export function along(path: Vec3[], from: number, step: number, until: number): At[] {
  const out: At[] = [];
  const total = path.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - path[i][0], p[2] - path[i][2]), 0);
  let done = 0,
    next = from;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i], path[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (; len > 0 && next <= done + len; next += step) {
      if (next > total - until) return out;
      const t = (next - done) / len;
      out.push({
        x: a[0] + (b[0] - a[0]) * t,
        y: a[1] + (b[1] - a[1]) * t,
        z: a[2] + (b[2] - a[2]) * t,
        dir: Math.atan2(b[2] - a[2], b[0] - a[0]),
      });
    }
    done += len;
  }
  return out;
}

/** The two feet of something that spans the line at `p`, `half` metres to either side. */
export const feet = (p: At, half: number): [number, number][] =>
  [-1, 1].map((s) => [p.x - Math.sin(p.dir) * half * s, p.z + Math.cos(p.dir) * half * s]);

/**
 * Sets a world's own scenery out along a Planet Hopper hole. Looks only: nothing it adds touches
 * the ball, and whatever stands on the ground stands clear of the course and its machinery.
 */
export class Dresser {
  readonly add: Decor[] = [];
  readonly path: Vec3[];
  private readonly solids: Solid[];

  constructor(private readonly input: HoleInput) {
    this.solids = (input.solids ?? []) as Solid[];
    this.path = ((input.path?.length ?? 0) > 1 ? input.path! : [input.tee ?? [0, 0, 0], input.cup]) as Vec3[];
  }

  /** Off the course, and out of the machinery. */
  clear(x: number, z: number, pad: number): boolean {
    return (
      !this.solids.some((s) => onSolid(s, x, z, pad)) &&
      !(this.input.obstacles ?? []).some(
        (o) => 'pos' in o && o.pos && Math.hypot(o.pos[0] - x, o.pos[2] - z) < 1.1 + pad,
      )
    );
  }

  dry(x: number, z: number): boolean {
    return !(this.input.zones ?? []).some(
      (w) =>
        w.kind === 'water' &&
        Math.hypot(w.center[0] - x, w.center[2] - z) < Math.hypot(w.size[0], w.size[2]) / 2,
    );
  }

  private apart(x: number, z: number, r: number): boolean {
    return this.add.every((d) => Math.hypot(d.pos[0] - x, d.pos[2] - z) > r);
  }

  /** Up to `want` gateways over the line, each as small as fits (`half`: its half width at size 1). */
  gateways(kind: string, want: number, half: number, from: number, step: number, sizes: number[]): At[] {
    const out: At[] = [];
    for (const p of along(this.path, from, step, 2.6)) {
      if (out.length >= want) break;
      if (Math.abs(p.y) > 1.2) continue;
      const scale = sizes.find((k) => feet(p, half * k).every(([x, z]) => this.clear(x, z, 0.3)));
      if (!scale) continue;
      out.push(p);
      this.add.push(decor(kind, p.x, 0, p.z, scale, p.dir));
    }
    return out;
  }

  /** Up to `want` things strung across the line between two poles, the far ones first. */
  strings(kind: string, want: number, avoid: At[]): void {
    for (const p of along(this.path, 6, 2.2, 0.6).reverse()) {
      if (want <= 0) break;
      if (avoid.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < 2)) continue;
      const half = [1.9, 2.3, 2.8, 3.4, 4.2].find((k) => feet(p, k).every(([x, z]) => this.clear(x, z, 0.2)));
      if (!half) continue;
      this.add.push(decor(kind, p.x, p.y + 0.15, p.z, half, -p.dir));
      want--;
    }
  }

  /**
   * Up to `want` things beside the line, left and right in turn. `offs` are the distances from the
   * line to try, `pad` the room each needs. They face the line.
   */
  beside(
    kind: string,
    want: number,
    from: number,
    step: number,
    offs: number[],
    pad: number,
    scale: number,
    side: number,
  ): void {
    let n = 0;
    for (const p of along(this.path, from, step, 0)) {
      if (n >= want) break;
      side = -side;
      const off = offs.find((k) => {
        const [x, z] = feet(p, k * side)[1];
        return this.clear(x, z, pad) && this.dry(x, z);
      });
      if (off === undefined) continue;
      const [x, z] = feet(p, off * side)[1];
      if (!this.apart(x, z, pad + 1.1)) continue;
      this.add.push(decor(kind, x, 0, z, scale, Math.atan2(p.z - z, p.x - x)));
      n++;
    }
  }

  /** The hole's decor with ours added and the plain trees left out. */
  finish(drop: string[]): void {
    this.input.decor = [...(this.input.decor ?? []).filter((d) => !drop.includes(d.kind)), ...this.add];
  }
}
