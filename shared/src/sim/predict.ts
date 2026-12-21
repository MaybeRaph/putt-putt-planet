import type { Hole, Vec3 } from '../schema';
import { CARDS, type CardPlay } from '../hopper/cards';
import type { BrokenLock } from './boss';
import { Simulation } from './Simulation';

const BALL = 'aim';
/** A preview never runs further ahead than this many steps (15 s of rolling). */
const MAX_STEPS = 900;

/**
 * Where a putt would go: the real physics, run ahead on a private copy of the hole, so banks,
 * slopes, sand and wind are all in it. Moving machinery is left out, because timing it is the
 * player's job (platforms you roll on are kept), and the path stops at a pipe or cave mouth.
 */
export class ShotPredictor {
  private readonly sim: Simulation;
  /** The path depends on when you putt (a moving floor or a blinking magnet). */
  private readonly timed: boolean;
  /** The last few paths asked for (a Split shows up to five at once). */
  private readonly cached = new Map<string, Vec3[]>();
  private readonly lost = new WeakSet<Vec3[]>();

  /** Boss holes: follow the fight (which locks are broken, and with that what is on the green). */
  setBroken(log: BrokenLock[]): void {
    if (log.length === this.sim.broken.length) return;
    this.sim.setBroken(log);
    this.cached.clear();
  }

  /** Whether a path from `path` ends in the water or off the course. */
  endsLost(path: Vec3[]): boolean {
    return this.lost.has(path);
  }

  constructor(hole: Hole) {
    // (Each of Two Balls is previewed by itself.)
    const one = hole.wrong === 'pair' ? { ...hole, wrong: undefined } : hole;
    this.sim = new Simulation(one, { activeCollectibles: [], skipMachinery: true });
    this.sim.step(); // builds the query pipeline
    this.timed = hole.obstacles.some(
      (o) => o.type === 'magnet' || o.type === 'bridge' || (o.type === 'mover' && o.role === 'floor'),
    );
  }

  /**
   * Ball centres along the putt from `from`, ending where the ball would stop, sink or splash,
   * or after `maxDistance` metres or `maxBounces` + 1 bounces, whichever comes first. A Lob's path
   * ends where it lands: what it does after that is the gamble.
   */
  path(
    from: Vec3,
    tick: number,
    dirX: number,
    dirZ: number,
    power: number,
    maxDistance: number,
    maxBounces: number,
    play?: CardPlay,
    beacon = false,
  ): Vec3[] {
    const when = this.timed ? tick - (tick % 4) : 0;
    const key =
      [...from, dirX, dirZ, power].map((n) => n.toFixed(4)).join() +
      `,${when},${maxDistance},${maxBounces},${play?.card},${play?.amount},${play?.level},${beacon}`;
    let path = this.cached.get(key);
    if (!path) {
      path = this.run(from, when, dirX, dirZ, power, maxDistance, maxBounces, play, beacon);
      if (this.cached.size >= 6) this.cached.delete(this.cached.keys().next().value!);
      this.cached.set(key, path);
    }
    return path;
  }

  private run(
    from: Vec3,
    tick: number,
    dirX: number,
    dirZ: number,
    power: number,
    maxDistance: number,
    maxBounces: number,
    play?: CardPlay,
    beacon = false,
  ): Vec3[] {
    // A Split is previewed one ball at a time; cards played on the roll change nothing yet.
    const shot = play && CARDS[play.card].when === 'putt' && play.card !== 'split' ? play : undefined;
    const lob = shot?.card === 'lob';
    const sim = this.sim;
    sim.removeBall(BALL);
    sim.setTick(tick);
    sim.addBall(BALL, from);
    if (!sim.shoot(BALL, dirX, dirZ, power, shot, beacon)) return [];
    sim.events.length = 0;
    const broken = [...sim.broken];
    const out: Vec3[] = [[...from]];
    let length = 0;
    let bounces = 0;
    for (let i = 0; i < MAX_STEPS; i++) {
      sim.step();
      const b = sim.getBall(BALL)!;
      let gone = false;
      for (const e of sim.events.splice(0)) {
        if (e.type === 'wall' || e.type === 'bumper') bounces++;
        // Splashed or swallowed: the ball has already been moved somewhere else.
        else if (lob && e.type === 'land') bounces = Infinity;
        else if (e.type === 'water' || e.type === 'oob' || e.type === 'teleport') {
          gone = true;
          if (e.type !== 'teleport') this.lost.add(out);
        }
      }
      if (gone) break;
      const a = out[out.length - 1];
      const step = Math.hypot(b.pos[0] - a[0], b.pos[1] - a[1], b.pos[2] - a[2]);
      if (length + step >= maxDistance) {
        const k = (maxDistance - length) / step;
        out.push([a[0] + (b.pos[0] - a[0]) * k, a[1] + (b.pos[1] - a[1]) * k, a[2] + (b.pos[2] - a[2]) * k]);
        break;
      }
      length += step;
      out.push([...b.pos]);
      if (b.phase !== 'moving' || bounces > maxBounces + 1) break;
    }
    // (A lock broken in the preview is still there.)
    sim.broken = broken;
    return out;
  }

  dispose(): void {
    this.sim.dispose();
  }
}
