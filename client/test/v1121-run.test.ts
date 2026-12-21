import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CONTENT_VERSION,
  HopperMatch,
  Lobby,
  SKELETON,
  defaultProfile,
  hopperCourse,
  initPhysics,
  memoryStorage,
  parseS2C,
  syncHopperHoles,
  type Conn,
  type S2CMsg,
} from '@ppp/shared';
import { EventBus } from '../src/core/EventBus';
import { RemoteSession } from '../src/net/RemoteSession';
import type { NetClient } from '../src/net/NetClient';
import { openCup } from '../../shared/test/helpers/boss';

/**
 * A real host (Lobby/Room/Match) and a real guest session playing Planet Hopper into its second
 * lap, over a link that lags, jitters and stalls, with frames drawn in the middle of bursts.
 */
describe('v1.12.1 a long Planet Hopper run on a bad link', () => {
  beforeAll(() => initPhysics());
  afterEach(() => vi.useRealTimers());

  for (const seed of [1, 2, 3]) {
    it(`keeps the guest in step (link ${seed})`, () => {
      vi.useFakeTimers({ toFake: ['performance', 'Date'] });
      let x = seed * 7919;
      const rand = () => (x = (x * 16807) % 2147483647) / 2147483647;
      let tick: (() => void) | null = null;
      const lobby = new Lobby(memoryStorage(), false, {
        daily: false,
        interval: (fn) => ((tick = fn), { stop: () => (tick = null) }),
      });

      const queue: { at: number; data: string }[] = [];
      let lastAt = 0;
      let stallUntil = 0;
      const rejected: string[] = [];
      const bus = new EventBus<{ msg: S2CMsg; status: 'online' }>();
      const conn = (send: (d: string) => void): Conn => ({
        id: null,
        profile: null,
        room: null,
        bucket: 60,
        lastRefill: Date.now(),
        sendRaw: send,
        close: () => {},
      });
      const host = conn(() => {});
      const guest = conn((data) => {
        const now = performance.now();
        if (rand() < 0.004) stallUntil = now + 150 + rand() * 1200;
        // The scorecard is the big message, so it is the one most often stuck behind a resend.
        const resend = data.startsWith('{"t":"score"') && rand() < 0.25 ? 200 + rand() * 500 : 0;
        lastAt = Math.max(lastAt, stallUntil, now + 60 + rand() * 50 + resend);
        queue.push({ at: lastAt, data });
      });
      const say = (c: Conn, msg: object) => lobby.onMessage(c, JSON.stringify(msg));
      say(host, { t: 'hello', profile: defaultProfile('g_host', 'Host'), content: CONTENT_VERSION });
      say(guest, { t: 'hello', profile: defaultProfile('g_guest', 'Guest'), content: CONTENT_VERSION });
      say(host, { t: 'createRoom' });
      const room = [...lobby.rooms.values()][0];
      say(guest, { t: 'joinRoom', code: room.code });
      say(host, { t: 'configure', courseId: 'meadow', mode: 'hopper', chaos: false });
      say(guest, { t: 'ready', ready: true });
      say(host, { t: 'start' });
      const match = room.match as HopperMatch;
      expect(match).toBeInstanceOf(HopperMatch);

      let session: RemoteSession | null = null;
      const net = { bus, send: () => {}, rtt: 120, status: 'online' } as unknown as NetClient;
      const deliver = (data: string) => {
        const m = parseS2C(JSON.parse(data));
        if (!m) return void rejected.push(data.slice(0, 200));
        if (m.t === 'matchStart' && !session) {
          const course = hopperCourse(m.hopper!.seed);
          syncHopperHoles(course, m.hopper!.seed, m.hopper!.stages);
          session = new RemoteSession(net, course, m.mode, 'g_guest', m, null);
        }
        bus.emit('msg', m);
      };
      const frame = () => {
        if (!session) return;
        session.update(1 / 60);
        session.renderBalls();
        session.obstacleTime();
        session.canShoot();
      };

      const goal = SKELETON.length + 3;
      for (let i = 0; i < 60 * 900 && match.hs.stage < goal && room.match; i++) {
        vi.advanceTimersByTime(1000 / 60);
        (tick as (() => void) | null)?.();
        while (queue.length && queue[0].at <= performance.now()) {
          deliver(queue.shift()!.data);
          if (rand() < 0.4) frame();
        }
        frame();
        if (i % 45 || !room.match) continue;
        // Keep the team alive and moving: putt from beside the cup, and take the first choice.
        match.hs.hearts = match.hs.maxHearts;
        for (const c of [host, guest]) {
          if (match.hs.choice) say(c, { t: 'hopperVote', option: 0 });
          const ball = match.sim.getBall(c.id!);
          if (!ball || ball.phase !== 'rest' || !match.canShoot(c.id!)) continue;
          const cup = match.hole.cup;
          openCup(match.sim);
          match.sim.placeBall(c.id!, [cup[0] - 0.5, cup[1] + 0.2, cup[2]]);
          // (Firm enough to beat the black hole's pull on the last boss.)
          say(c, { t: 'shot', seq: i, dir: [1, 0], power: 0.22 });
        }
      }
      // Let the link drain.
      for (let i = 0; i < 300; i++) {
        vi.advanceTimersByTime(1000 / 60);
        while (queue.length && queue[0].at <= performance.now()) deliver(queue.shift()!.data);
        frame();
      }

      expect(rejected).toEqual([]);
      expect(match.hs.stage).toBeGreaterThanOrEqual(SKELETON.length); // into the second lap
      expect(session!.holeIndex).toBe(match.hs.stage);
      session!.dispose();
      lobby.shutdown();
    });
  }
});
