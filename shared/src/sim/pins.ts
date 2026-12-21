import type { Vec3 } from '../schema';

/**
 * Wrong Golf bowling: pins fall like dominoes. Who knocks whom is worked out the moment the ball
 * touches one, with the ticks the others follow at, so every player sees the same pins go down.
 */
export interface PinFall {
  pin: number;
  /** When it starts to go over. */
  tick: number;
  /** Which way it falls (radians, x towards z), and how hard it was hit (0–1). */
  dir: number;
  force: number;
}

/** Between two neighbours. The ball fits through the gap between them only by touching both. */
export const PIN_GAP = 0.5;
export const PIN_RADIUS = 0.11;
export const PIN_HEIGHT = 0.62;

/** The ten spots, head pin first, for a ball that comes along +x. */
export function rack(x: number, z: number, y = 0): Vec3[] {
  const out: Vec3[] = [];
  for (let row = 0; row < 4; row++)
    for (let i = 0; i <= row; i++) out.push([x + row * PIN_GAP * 0.866, y, z + (i - row / 2) * PIN_GAP]);
  return out;
}

/** How far a falling pin reaches, and how close to its line a neighbour has to stand. */
const REACH = 0.74;
const SWEEP = 0.17;
/** What is left of the force from one pin to the next; under `LEAST` it only wobbles. */
const CARRY = 0.78;
const LEAST = 0.2;
/** Ticks from one pin to the next. */
const DELAY = 7;

/** Pin `i` is hit: it goes down, and takes others with it. Adds them all to `down`, in order. */
export function topple(
  pins: Vec3[],
  down: PinFall[],
  i: number,
  dir: number,
  force: number,
  tick: number,
): void {
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const next: PinFall[] = [{ pin: i, dir: round(dir), force: round(Math.min(1, force)), tick }];
  while (next.length) {
    const f = next.shift()!;
    if (down.some((d) => d.pin === f.pin)) continue;
    down.push(f);
    const p = pins[f.pin];
    const dx = Math.cos(f.dir),
      dz = Math.sin(f.dir);
    pins.forEach((q, k) => {
      if (down.some((d) => d.pin === k)) return;
      const rx = q[0] - p[0],
        rz = q[2] - p[2];
      const along = rx * dx + rz * dz;
      const off = rz * dx - rx * dz;
      if (along < 0.05 || along > REACH || Math.abs(off) > SWEEP) return;
      const left = f.force * CARRY * (1 - 0.35 * (Math.abs(off) / SWEEP));
      if (left < LEAST) return;
      // It is pushed partly the way the first one falls and partly straight away from it.
      const away = Math.atan2(rz, rx);
      const turn = 0.6 * Math.atan2(Math.sin(away - f.dir), Math.cos(away - f.dir));
      next.push({ pin: k, dir: round(f.dir + turn), force: round(left), tick: f.tick + DELAY });
    });
  }
}
