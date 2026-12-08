import { PHYSICS, TICK_RATE } from '../config';
import { GREEN_SPOTS, greenHole } from '../courses/practice';
import type { MatchEvent } from '../match/Match';
import { Simulation, type BallState } from '../sim/Simulation';

/** How long a sunk ball stays in the cup before it is back on the tee. */
const RESPAWN_TICKS = Math.round(1.8 * TICK_RATE);

/**
 * The lobby's practice green: one ball per player, balls knock into each other, no strokes or
 * score. Sinking a putt of your own readies you up.
 */
export class PracticeGreen {
  private readonly sim = new Simulation(greenHole(), { ballsCollide: true, activeCollectibles: [] });
  private readonly seats = new Map<string, number>();
  /** Balls still rolling from their owner's putt: only these count as readying up. */
  private readonly struck = new Set<string>();
  private readonly respawns = new Map<string, number>();

  get tick(): number {
    return this.sim.tick;
  }

  /** Match the balls to the players present. */
  sync(ids: string[]): void {
    for (const id of [...this.seats.keys()]) {
      if (ids.includes(id)) continue;
      this.sim.removeBall(id);
      this.seats.delete(id);
      this.struck.delete(id);
      this.respawns.delete(id);
    }
    for (const id of ids) {
      if (this.seats.has(id)) continue;
      const taken = new Set(this.seats.values());
      const seat = GREEN_SPOTS.findIndex((_, i) => !taken.has(i));
      if (seat < 0) return;
      this.seats.set(id, seat);
      this.sim.addBall(id, [...GREEN_SPOTS[seat]]);
    }
  }

  shoot(id: string, dirX: number, dirZ: number, power: number): boolean {
    if (!this.sim.shoot(id, dirX, dirZ, power)) return false;
    this.struck.add(id);
    return true;
  }

  /** Advance one tick. `sunk` lists players who just holed a putt of their own. */
  step(): { events: MatchEvent[]; sunk: string[] } {
    this.sim.step();
    const events: MatchEvent[] = [];
    const sunk: string[] = [];
    for (const e of this.sim.events.splice(0)) {
      events.push({ ...e, entrant: e.ball });
      if (e.type === 'rest') this.struck.delete(e.ball);
      if (e.type === 'holed') {
        if (this.struck.delete(e.ball)) sunk.push(e.ball);
        this.respawns.set(e.ball, this.sim.tick + RESPAWN_TICKS);
      }
      if (e.type === 'stuck') this.home(e.ball);
    }
    for (const [id, at] of this.respawns) {
      if (this.sim.tick < at) continue;
      this.respawns.delete(id);
      this.home(id);
    }
    return { events, sunk };
  }

  private home(id: string): void {
    const seat = this.seats.get(id);
    if (seat === undefined) return;
    const [x, y, z] = GREEN_SPOTS[seat];
    this.struck.delete(id);
    this.sim.placeBall(id, [x, Math.max(y, PHYSICS.ballRadius + 0.01), z]);
  }

  balls(): BallState[] {
    return [...this.seats.keys()].map((id) => this.sim.getBall(id)!);
  }

  /** Dev/test helper. */
  place(id: string, pos: [number, number, number]): void {
    this.sim.placeBall(id, pos);
  }

  dispose(): void {
    this.sim.dispose();
  }
}
