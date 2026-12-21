import type { Boss, Hole, Obstacle, Solid, Vec3 } from '../schema';
import { DT } from '../config';
import { yawFor } from '../math';
import { obstaclePose, type Pose } from './obstacles';

/**
 * Boss fights (v2.0). A boss keeps the cup shut with locks. Every broken lock changes the fight:
 * its machinery runs at another speed, and more of it joins in. All of that follows from the hole
 * and the list of broken locks with the tick each one broke, so every machine agrees on where
 * everything is, and nothing jumps when the fight moves on.
 */
export interface BrokenLock {
  lock: number;
  tick: number;
}

/** How near a ball's middle has to come to a lock to break it (metres). */
export const LOCK_REACH = 0.52;
/** Pace a ball keeps when it smashes through one. */
export const LOCK_KEEPS = 0.8;
/** How long something new takes to arrive (seconds). Until then it can't be hit. */
export const JOIN_TIME = 1.3;
/** A shutter's or bridge's last call before it moves (seconds): it shakes, or flickers. */
export const WARNING = 0.75;
/** How long a shutter takes to come down, and to lift again (seconds). */
export const SLAM_TIME = 0.16;
export const LIFT_TIME = 0.45;
/** How long a bridge takes to fade (seconds). */
export const FADE_TIME = 0.35;

type Of<T extends Obstacle['type']> = Extract<Obstacle, { type: T }>;

/**
 * The clock a boss's machinery runs on, `t` seconds into the hole: real time, stretched by the
 * pace of each part of the fight so far. A pace below zero runs a machine backwards.
 */
export function bossClock(pace: number[], log: BrokenLock[], t: number): number {
  let out = 0,
    from = 0;
  for (let i = 0; i <= log.length; i++) {
    const to = i < log.length ? Math.min(t, log[i].tick * DT) : t;
    if (to > from) {
      out += (to - from) * pace[Math.min(i, pace.length - 1)];
      from = to;
    }
  }
  return out;
}

/** The clock one machine runs on (the hole's own clock, unless a boss sets the pace). */
export function machineClock(hole: Pick<Hole, 'boss'>, o: Obstacle, log: BrokenLock[], t: number): number {
  return hole.boss ? bossClock(o.pace ?? hole.boss.pace, log, t) : t;
}

/** How far something has joined in at `t`: 0 not at all, 1 for good. */
export function joined(wave: number | undefined, log: BrokenLock[], t: number): number {
  if (!wave) return 1;
  const at = log[wave - 1];
  if (!at) return 0;
  return Math.min(1, Math.max(0, (t - at.tick * DT) / JOIN_TIME));
}

/** Where a machine is, `t` seconds into the hole, whatever the boss has done to it. */
export function machinePose(hole: Pick<Hole, 'boss'>, o: Obstacle, log: BrokenLock[], t: number): Pose {
  return obstaclePose(o, machineClock(hole, o, log, t));
}

const cycle = (o: { period: number; phase: number }, t: number): number => {
  const u = t / o.period + o.phase / (Math.PI * 2);
  return u - Math.floor(u);
};

/**
 * A shutter at time `t` of its own clock. `down`: 0 open to 1 shut (solid only when fully down).
 * `warn`: 0 to 1 over the last moment before it comes down.
 */
export function shutterAt(o: Of<'shutter'>, t: number): { down: number; warn: number } {
  const u = cycle(o, t) * o.period;
  const open = o.shut * o.period;
  if (u < open) return { down: 1, warn: 0 };
  const left = o.period - u;
  if (left < SLAM_TIME) return { down: 1 - left / SLAM_TIME, warn: 1 };
  return {
    down: Math.max(0, 1 - (u - open) / LIFT_TIME) * 0.999,
    warn: Math.max(0, 1 - (left - SLAM_TIME) / WARNING),
  };
}

/** A bridge at time `t` of its own clock. `there`: 0 gone to 1 solid; it carries balls above 0.5. */
export function bridgeAt(o: Of<'bridge'>, t: number): { there: number; warn: number } {
  if (o.there >= 1) return { there: 1, warn: 0 };
  const u = cycle(o, t) * o.period;
  const end = o.there * o.period;
  if (u < end)
    return { there: Math.min(1, 0.5 + (u / FADE_TIME) * 0.5), warn: Math.max(0, 1 - (end - u) / WARNING) };
  const left = o.period - u;
  return { there: Math.max(0, 0.5 - ((u - end) / FADE_TIME) * 0.5, 0.5 - (left / FADE_TIME) * 0.5), warn: 0 };
}

/** The slab a ball rolls on while a bridge is there. */
export function bridgeSolid(o: Of<'bridge'>): Solid {
  return {
    shape: 'box',
    role: 'floor',
    center: [o.pos[0], o.pos[1] - o.size[1] / 2, o.pos[2]],
    size: o.size,
    rot: [0, yawFor(o.rotY), 0],
    surface: 'metal',
  };
}

/** What stands across the lane while a shutter is down. */
export function shutterSolid(o: Of<'shutter'>): Solid {
  return {
    shape: 'box',
    role: 'block',
    center: [o.pos[0], o.pos[1] + o.size[1] / 2, o.pos[2]],
    size: o.size,
    rot: [0, yawFor(o.rotY), 0],
    surface: 'metal',
  };
}

/** Where a lock is, `t` seconds into the hole (some of them travel). */
export function lockAt(boss: Boss, lock: number, log: BrokenLock[], t: number): Vec3 {
  const { pos, orbit } = boss.locks[lock];
  if (!orbit) return pos;
  const a = orbit.phase + orbit.speed * bossClock(boss.pace, log, t);
  return [pos[0] + Math.cos(a) * orbit.radius, pos[1], pos[2] + Math.sin(a) * orbit.radius];
}

/** The locks still holding the cup shut. */
export const locksLeft = (hole: Pick<Hole, 'boss'>, log: BrokenLock[]): number =>
  Math.max(0, (hole.boss?.locks.length ?? 0) - log.length);
