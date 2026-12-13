/**
 * The line a drop pipe follows. The physics rides the ball along it and the client builds the
 * see-through tube round the same points, so the ball is always inside what you see.
 */
import { dirVec } from '../math';
import { type Obstacle, type Vec3 } from '../schema';

export type Teleporter = Extract<Obstacle, { type: 'teleporter' }>;

export const pipeRadius = (o: Teleporter): number => Math.max(0.24, Math.min(0.3, o.radius * 0.72));

/** Centre of the tube from the mouth to the spout, as close-set points. */
export function pipeLine(o: Teleporter): Vec3[] {
  const R = pipeRadius(o);
  const [ax, ay, az] = o.a,
    [bx, by, bz] = o.b;
  const out = dirVec(o.exitDir);
  const mouthY = ay + o.radius * 0.82;
  const spout: Vec3 = [bx, by + R + 0.04, bz];
  // In at the mouth, out of the back of the block, over and down to the spout.
  const crest: Vec3 = [ax + 1.15, ay + 0.5, az];
  const fall: Vec3 = [spout[0] - out[0] * 0.6, Math.min(crest[1], by + 0.9), spout[2] - out[2] * 0.6];
  return spline([
    [ax + 0.1, mouthY, az],
    [ax + 0.6, mouthY, az],
    crest,
    [(crest[0] + fall[0]) / 2, (crest[1] + fall[1]) / 2 + 0.12, (crest[2] + fall[2]) / 2],
    fall,
    [spout[0] - out[0] * 0.2, by + R + 0.14, spout[2] - out[2] * 0.2],
    spout,
  ]);
}

/** Centripetal Catmull-Rom through the points (it never loops or cusps between them). */
function spline(p: Vec3[], steps = 12): Vec3[] {
  const n = p.length;
  const beyond = (a: Vec3, b: Vec3): Vec3 => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]];
  const at = (i: number): Vec3 => (i < 0 ? beyond(p[0], p[1]) : i >= n ? beyond(p[n - 1], p[n - 2]) : p[i]);
  const mix = (a: Vec3, b: Vec3, ta: number, tb: number, t: number): Vec3 => {
    const u = (tb - t) / (tb - ta),
      v = (t - ta) / (tb - ta);
    return [a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v];
  };
  const gap = (a: Vec3, b: Vec3) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
  const line: Vec3[] = [p[0]];
  for (let i = 0; i + 1 < n; i++) {
    const q = [at(i - 1), p[i], p[i + 1], at(i + 2)];
    const t1 = gap(q[0], q[1]),
      t2 = t1 + gap(q[1], q[2]),
      t3 = t2 + gap(q[2], q[3]);
    for (let k = 1; k <= steps; k++) {
      const t = t1 + ((t2 - t1) * k) / steps;
      const a1 = mix(q[0], q[1], 0, t1, t),
        a2 = mix(q[1], q[2], t1, t2, t),
        a3 = mix(q[2], q[3], t2, t3, t);
      line.push(mix(mix(a1, a2, 0, t2, t), mix(a2, a3, t1, t3, t), t1, t2, t));
    }
  }
  return line;
}
