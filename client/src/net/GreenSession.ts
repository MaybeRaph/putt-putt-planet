import { greenCourse, type RoomState, type S2CMsg } from '@ppp/shared';
import { RemoteSession } from './RemoteSession';
import type { NetClient } from './NetClient';

type GreenMsg = Extract<S2CMsg, { t: 'green' }>;

/**
 * The lobby's practice green, mirrored from the host: the same interpolation as a match, fed by
 * `green` messages. No scores, turns or hole changes.
 */
export class GreenSession extends RemoteSession {
  override readonly practice = true;
  /** World whose colours the green is wearing (follows the host's course pick). */
  look: string;

  constructor(net: NetClient, playerId: string, room: RoomState, first: GreenMsg) {
    super(
      net,
      greenCourse(room.courseId),
      'parallel',
      playerId,
      {
        t: 'matchStart',
        courseId: 'lobby',
        daily: null,
        mode: 'parallel',
        chaos: true,
        players: room.players.map((p) => ({ id: p.id, name: p.name })),
        holeIndex: 0,
        tick: first.tick,
        st: first.st,
      },
      room,
    );
    this.look = room.courseId;
  }

  protected override onMsg(m: S2CMsg): void {
    if (m.t === 'green') {
      super.onMsg({ t: 'snap', hole: 0, tick: m.tick, st: m.st, balls: m.balls });
      if (m.events.length) super.onMsg({ t: 'ev', hole: 0, tick: m.tick, st: m.st, events: m.events });
      return;
    }
    if (m.t === 'room') {
      if (m.room.courseId !== this.look) {
        this.look = m.room.courseId;
        this.course.theme = greenCourse(this.look).theme;
      }
      super.onMsg(m);
    }
    if (m.t === 'emote' || m.t === 'chat') super.onMsg(m);
    // Match traffic (snap, score, matchStart...) belongs to the game that replaces this one.
  }

  /** Putt whenever your own ball is at rest. */
  override canShoot(): boolean {
    if (performance.now() < this.pendingShotUntil) return false;
    return this.snaps[this.snaps.length - 1]?.balls.get(this.localPlayerId)?.phase === 'rest';
  }
}
