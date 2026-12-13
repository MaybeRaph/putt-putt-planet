import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CONTENT_VERSION,
  GREEN_SPOTS,
  Lobby,
  PracticeGreen,
  defaultProfile,
  greenCourse,
  initPhysics,
  memoryStorage,
  parseS2C,
  type Conn,
  type MatchEvent,
  type S2CMsg,
} from '../src/index';

beforeAll(async () => {
  await initPhysics();
});

const cup = () => greenCourse('meadow').holes[0].cup;

function run(green: PracticeGreen, seconds: number) {
  const events: MatchEvent[] = [];
  const sunk: string[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    const r = green.step();
    events.push(...r.events);
    sunk.push(...r.sunk);
  }
  return { events, sunk };
}

const ball = (g: PracticeGreen, id: string) => g.balls().find((b) => b.id === id)!;

describe('lobby practice green', () => {
  it('is easy to sink from the first tee spot, which is how you ready up', () => {
    const good: number[] = [];
    for (let power = 0.2; power <= 0.9; power += 0.02) {
      const g = new PracticeGreen();
      g.sync(['a']);
      expect(g.shoot('a', 1, 0, power)).toBe(true);
      if (run(g, 12).sunk.includes('a')) good.push(Math.round(power * 100));
      g.dispose();
    }
    // A fair band of strengths drops it, not one lucky value.
    expect(good.length, `sinking powers: ${good}`).toBeGreaterThanOrEqual(4);
  });

  it('does not ready a resting player whose ball gets knocked in', () => {
    const g = new PracticeGreen();
    g.sync(['a', 'b']);
    const [x, , z] = cup();
    g.place('a', [x - 1.5, 0.17, z]);
    g.place('b', [x - 0.45, 0.17, z]);
    g.shoot('a', 1, 0, 0.3);
    const { events, sunk } = run(g, 6);
    expect(events.some((e) => e.type === 'holed' && e.entrant === 'b')).toBe(true);
    expect(sunk).not.toContain('b');
    g.dispose();
  });

  it('puts a sunk ball back on its own tee spot', () => {
    const g = new PracticeGreen();
    g.sync(['a', 'b']);
    const [x, , z] = cup();
    g.place('b', [x - 0.4, 0.17, z]);
    g.shoot('b', 1, 0, 0.2);
    expect(run(g, 8).sunk).toContain('b');
    expect(ball(g, 'b').phase).toBe('rest');
    expect(ball(g, 'b').pos[0]).toBeCloseTo(GREEN_SPOTS[1][0], 1);
    expect(ball(g, 'b').pos[2]).toBeCloseTo(GREEN_SPOTS[1][2], 1);
    g.dispose();
  });

  it('keeps one ball per player present and reuses a freed spot', () => {
    const g = new PracticeGreen();
    g.sync(['a', 'b', 'c']);
    expect(g.balls().map((b) => b.id)).toEqual(['a', 'b', 'c']);
    g.sync(['a', 'c']);
    g.sync(['a', 'c', 'd']);
    expect(g.balls().map((b) => b.id)).toEqual(['a', 'c', 'd']);
    expect(ball(g, 'd').pos[2]).toBeCloseTo(GREEN_SPOTS[1][2], 2);
    g.dispose();
  });
});

describe('lobby practice green in a room', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function fake(lobby: Lobby, name: string) {
    const inbox: S2CMsg[] = [];
    const conn: Conn = {
      id: null,
      profile: null,
      room: null,
      bucket: 60,
      lastRefill: Date.now(),
      sendRaw: (d) => {
        const m = parseS2C(JSON.parse(d));
        if (!m) throw new Error(`host sent an invalid message: ${d.slice(0, 200)}`);
        inbox.push(m);
      },
      close: () => {},
    };
    const send = (msg: object) => lobby.onMessage(conn, JSON.stringify(msg));
    const last = <T extends S2CMsg['t']>(t: T) =>
      [...inbox].reverse().find((m) => m.t === t) as Extract<S2CMsg, { t: T }> | undefined;
    send({ t: 'hello', profile: defaultProfile(`g_${name}`, name), content: CONTENT_VERSION });
    return { inbox, send, last };
  }

  it('streams the green while waiting, takes putts, and stops when the game starts', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] });
    const lobby = new Lobby(memoryStorage(), false, { daily: false });
    const host = fake(lobby, 'hana');
    host.send({ t: 'createRoom' });
    const guest = fake(lobby, 'gus');
    guest.send({ t: 'joinRoom', code: host.last('joined')!.code });
    vi.advanceTimersByTime(500);
    expect(
      guest
        .last('green')!
        .balls.map((b) => b[0])
        .sort(),
    ).toEqual(['g_gus', 'g_hana']);

    guest.send({ t: 'shot', seq: 1, dir: [1, 0], power: 0.4 });
    vi.advanceTimersByTime(300);
    const mine = guest.last('green')!.balls.find((b) => b[0] === 'g_gus')!;
    expect(mine[1]).toBeGreaterThan(0.3);

    host.send({ t: 'start', force: true });
    const seen = host.inbox.length;
    vi.advanceTimersByTime(500);
    expect(host.inbox.slice(seen).some((m) => m.t === 'green')).toBe(false);
    expect(host.inbox.slice(seen).some((m) => m.t === 'snap')).toBe(true);
    lobby.shutdown();
  });
});
