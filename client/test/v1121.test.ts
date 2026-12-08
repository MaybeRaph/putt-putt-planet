import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSES, DT, HopperMatch, hopperCourse, syncHopperHoles, type S2CMsg } from '@ppp/shared';
import { EventBus } from '../src/core/EventBus';
import { RemoteSession } from '../src/net/RemoteSession';
import type { NetClient } from '../src/net/NetClient';
import { LocalHost } from '../src/net/LocalHost';

type Start = Extract<S2CMsg, { t: 'matchStart' }>;

const fakeNet = () => {
  const bus = new EventBus<{ msg: S2CMsg; status: 'online' }>();
  const net = {
    bus,
    send: () => {},
    rtt: 80,
    status: 'online',
    stats: { snapsIn: 0, snapsDropped: 0 },
    simulated: 'test',
  } as unknown as NetClient;
  return { bus, net };
};

const players = [
  { id: 'me', name: 'Me' },
  { id: 'them', name: 'Them' },
];

const snap = (st: number, hole: number, x: number): S2CMsg => ({
  t: 'snap',
  hole,
  tick: st,
  st,
  balls: [['them', x, 0.17, 0, 5, 0, 0, 1]],
});

/** A guest in a Planet Hopper run that has seen only the first stage. */
function hopperGuest() {
  const match = new HopperMatch({ seed: 11, players, upgrades: {}, keepsakes: [] });
  const first = match.score();
  const stages = [first.hopper!.stages[0], match.makeSpec(1, null, null, 0)];
  const second = { ...first, holeIndex: 1, hopper: { ...first.hopper!, stage: 1, stages } };
  const course = hopperCourse(match.seed);
  syncHopperHoles(course, match.seed, [stages[0]]);
  const { bus, net } = fakeNet();
  const start: Start = {
    t: 'matchStart',
    courseId: 'hopper',
    daily: null,
    mode: 'hopper',
    chaos: false,
    players,
    holeIndex: 0,
    tick: 0,
    st: 0,
    hopper: { seed: match.seed, stages: [stages[0]] },
  };
  const session = new RemoteSession(net, course, 'hopper', 'me', start, null);
  return { bus, session, course, start, stages, second };
}

describe('v1.12.1 guests survive a late scorecard', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  it('waits for the scorecard that carries the new stage before starting it', () => {
    const { bus, session, second } = hopperGuest();
    const started: number[] = [];
    session.bus.on('match', (e) => e.type === 'holeStart' && started.push(e.hole));
    bus.emit('msg', snap(3, 0, 0));
    // The host sends the events first and the scorecard right after; only the first has arrived.
    bus.emit('msg', { t: 'ev', hole: 1, tick: 0, st: 6, events: [{ type: 'holeStart', hole: 1 }] });
    for (let i = 0; i < 30; i++) {
      vi.advanceTimersByTime(16);
      expect(() => session.update(0.016)).not.toThrow();
    }
    expect(session.holeIndex).toBe(0);
    expect(started).toEqual([]);

    bus.emit('msg', { t: 'score', score: second });
    vi.advanceTimersByTime(16);
    session.update(0.016);
    expect(session.holeIndex).toBe(1);
    expect(started).toEqual([1]);
    expect(session.activeItems()).toBeInstanceOf(Set);
    session.dispose();
  });

  it('builds the missing stages when a reconnect lands on a later hole', () => {
    const { bus, session, course, start, stages } = hopperGuest();
    expect(() =>
      bus.emit('msg', { ...start, holeIndex: 1, st: 600, hopper: { seed: start.hopper!.seed, stages } }),
    ).not.toThrow();
    expect(session.holeIndex).toBe(1);
    expect(course.holes).toHaveLength(2);
    session.dispose();
  });
});

describe('v1.12.1 balls stay smooth through a stalled link', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  // A lost packet on the game's ordered channel holds everything behind it, then it all lands at once.
  for (const stall of [250, 600, 1300]) {
    it(`never rolls a ball or the machinery backwards after ${stall} ms stalls`, () => {
      const { bus, net } = fakeNet();
      const start: Start = {
        t: 'matchStart',
        courseId: COURSES[0].id,
        daily: null,
        mode: 'parallel',
        chaos: false,
        players,
        holeIndex: 0,
        tick: 0,
        st: 0,
      };
      const session = new RemoteSession(net, COURSES[0], 'parallel', 'me', start, null);
      const speed = 5;
      const deliveries: { at: number; msg: S2CMsg }[] = [];
      for (let st = 0; st <= 900; st += 3) {
        const sent = st * DT * 1000;
        // Every 3 s the link stalls: whatever was sent meanwhile arrives together when it clears.
        const into = sent % 3000;
        const held = sent > 2000 && into < stall ? stall - into : 0;
        deliveries.push({ at: sent + 60 + held, msg: snap(st, 0, st * DT * speed) });
      }

      const t0 = performance.now();
      let prevX = -Infinity;
      let prevT = -Infinity;
      let worstBack = 0;
      let worstClockBack = 0;
      let settled = 0;
      for (let ms = 0; ms < 14_000; ms += 16) {
        vi.advanceTimersByTime(16);
        // One message at a time with a frame in between, as the browser may do during a burst.
        let n = 0;
        while (deliveries.length && deliveries[0].at <= performance.now() - t0 && n++ < 2)
          bus.emit('msg', deliveries.shift()!.msg);
        session.update(0.016);
        const b = session.renderBalls().find((x) => x.id === 'them');
        if (!b || ms < 1000) continue;
        worstBack = Math.max(worstBack, prevX - b.pos[0]);
        worstClockBack = Math.max(worstClockBack, prevT - session.obstacleTime());
        prevX = b.pos[0];
        prevT = session.obstacleTime();
        // Between stalls the view is back near its normal delay behind the host.
        if (ms % 3000 > 2500) {
          const renderSt = (session as unknown as { renderSt: number }).renderSt;
          settled = Math.max(settled, (performance.now() - t0) / (DT * 1000) - renderSt);
        }
      }
      expect(worstBack).toBeLessThan(0.02);
      expect(worstClockBack).toBeLessThan(0.005);
      expect(settled).toBeLessThan(30); // under half a second behind
      session.dispose();
    });
  }
});

describe('v1.12.1 the host lets go of a friend who left', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('closes the peer connection with its channel instead of re-dialling it forever', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const made: { closed: boolean; channel: { onclose?: () => void } }[] = [];
    class FakePc extends EventTarget {
      iceGatheringState = 'complete';
      localDescription = { sdp: 'v=0\r\n' };
      closed = false;
      channel: { readyState: string; onclose?: () => void } = { readyState: 'open' };
      constructor() {
        super();
        made.push(this);
      }
      createDataChannel() {
        return this.channel;
      }
      createOffer() {
        return Promise.resolve({});
      }
      setLocalDescription() {
        return Promise.resolve();
      }
      close() {
        this.closed = true;
      }
    }
    vi.stubGlobal('RTCPeerConnection', FakePc);
    const host = new LocalHost();
    await host.createInvite();
    expect(made[0].closed).toBe(false);
    made[0].channel.onclose?.();
    expect(made[0].closed).toBe(true);
    expect(host.invites()[0].state).toBe('closed');
    host.shutdown();
  });
});
