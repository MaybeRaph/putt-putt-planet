import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {
  CONTENT_VERSION,
  Lobby,
  defaultProfile,
  initPhysics,
  parseS2C,
  type Conn,
  type S2CMsg,
} from '@ppp/shared';
import { DailyBoard, ProfileStore } from '../src/store';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ppp-test-'));
let lobby: Lobby;

function fakeConn() {
  const inbox: S2CMsg[] = [];
  const conn: Conn = {
    id: null,
    profile: null,
    room: null,
    bucket: 60,
    lastRefill: Date.now(),
    sendRaw: (d) => {
      const m = parseS2C(JSON.parse(d));
      if (!m) throw new Error(`server sent invalid message: ${d.slice(0, 200)}`);
      inbox.push(m);
    },
    close: () => {},
  };
  const send = (msg: object) => lobby.onMessage(conn, JSON.stringify(msg));
  const last = <T extends S2CMsg['t']>(t: T) =>
    [...inbox].reverse().find((m) => m.t === t) as Extract<S2CMsg, { t: T }> | undefined;
  return { conn, inbox, send, last };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 4000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await wait(20);
  }
}

beforeAll(async () => {
  await initPhysics();
  lobby = new Lobby({ profiles: new ProfileStore(dir), board: new DailyBoard(dir) }, true);
});
afterAll(() => lobby.shutdown());

describe('Lobby + Room', () => {
  it('runs a 2-player synced game with reconnect', async () => {
    const a = fakeConn(),
      b = fakeConn();
    a.send({ t: 'hello', profile: defaultProfile('g_alice', 'Alice'), content: CONTENT_VERSION });
    b.send({ t: 'hello', profile: defaultProfile('g_bob', 'Bob'), content: CONTENT_VERSION });
    expect(a.last('welcome')?.playerId).toBe('g_alice');

    a.send({ t: 'createRoom' });
    const code = a.last('joined')!.code;
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    b.send({ t: 'joinRoom', code: code.toLowerCase() });
    expect(b.last('room')?.room.players.length).toBe(2);

    // Non-host cannot configure; host can.
    b.send({ t: 'configure', courseId: 'meadow', mode: 'relay', chaos: false });
    expect(b.last('error')?.code).toBe('not_allowed');
    a.send({ t: 'configure', courseId: 'meadow', mode: 'parallel', chaos: false });
    expect(a.last('room')?.room.mode).toBe('parallel');

    // Start requires everyone ready.
    a.send({ t: 'start' });
    expect(a.last('error')?.code).toBe('not_ready');
    b.send({ t: 'ready', ready: true });
    a.send({ t: 'start' });
    expect(a.last('matchStart')?.players.length).toBe(2);

    // Both shoot; server streams snapshots and events.
    a.send({ t: 'shot', seq: 1, dir: [1, 0], power: 99 }); // power is clamped server-side
    b.send({ t: 'shot', seq: 1, dir: [1, 0.02], power: 0.3 });
    await until(() =>
      a.inbox.some((m) => m.t === 'ev' && m.events.some((e) => e.type === 'shot' && e.entrant === 'g_bob')),
    );
    await until(() => !!a.last('snap')?.balls.some((x) => x[0] === 'g_alice' && x[7] === 1));
    const shotEv = a.inbox
      .flatMap((m) => (m.t === 'ev' ? m.events : []))
      .find((e) => e.type === 'shot' && e.entrant === 'g_alice');
    expect(shotEv && 'power' in shotEv ? shotEv.power : 0).toBe(1);
    // Both clients receive identical snapshots.
    const sa = a.last('snap')!,
      sb = b.last('snap')!;
    expect(sa.tick === sb.tick ? sa.balls : null).toEqual(sa.tick === sb.tick ? sb.balls : null);

    // Bob drops and comes back with his token.
    const token = b.last('joined')!.token;
    lobby.onClose(b.conn);
    await until(() => a.last('room')!.room.players.some((p) => p.id === 'g_bob' && !p.connected));
    const b2 = fakeConn();
    b2.send({ t: 'hello', profile: defaultProfile('g_bob', 'Bob'), token, content: CONTENT_VERSION });
    expect(b2.last('matchStart')).toBeTruthy();
    expect(b2.last('score')).toBeTruthy();
    await until(() => a.last('room')!.room.players.every((p) => p.connected));

    // Host leaves -> host migrates.
    a.send({ t: 'leaveRoom' });
    expect(b2.last('room')?.room.hostId).toBe('g_bob');
  });

  it('rejects malformed and unauthenticated messages', () => {
    const c = fakeConn();
    expect(lobby.onMessage(c.conn, 'not json')).toBe(false);
    c.send({ t: 'createRoom' });
    expect(c.last('error')?.code).toBe('no_hello');
    c.send({ t: 'hello', profile: { id: 'x' } });
    expect(c.last('error')?.code).toBe('bad_message');
    c.send({ t: 'hello', profile: defaultProfile('g_carol', 'Carol'), content: CONTENT_VERSION });
    c.send({ t: 'joinRoom', code: 'ZZZZZZ' });
    expect(c.last('error')?.code).toBe('no_room');
    c.send({ t: 'shot', seq: 1, dir: [1, 0], power: 'lots' });
    expect(c.last('error')?.code).toBe('bad_message');
  });

  it('serves the daily challenge as a private server-side room', async () => {
    const d = fakeConn();
    d.send({ t: 'hello', profile: defaultProfile('g_dan', 'Dan'), content: CONTENT_VERSION });
    d.send({ t: 'dailyStart' });
    const start = d.last('matchStart')!;
    expect(start.mode).toBe('daily');
    expect(start.daily).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    d.send({ t: 'dailyBoard' });
    expect(d.last('dailyBoard')?.par).toBeGreaterThanOrEqual(2);
  });

  it('lets a removed player back in with a new invite, but not with the room code', () => {
    const direct = new Lobby({ profiles: new ProfileStore(dir), board: new DailyBoard(dir) }, false, {
      rejoinAfterKick: true,
    });
    const join = (id: string, viaCode: boolean) => {
      const c = fakeConn();
      c.conn.viaCode = viaCode;
      const send = (msg: object) => direct.onMessage(c.conn, JSON.stringify(msg));
      send({ t: 'hello', profile: defaultProfile(id, id), content: CONTENT_VERSION });
      return { ...c, send };
    };
    const host = join('g_khost', false);
    host.send({ t: 'createRoom' });
    const { code } = host.last('joined')!;
    const first = join('g_kicked', true);
    first.send({ t: 'joinRoom', code });
    expect(host.last('room')?.room.players.length).toBe(2);
    host.send({ t: 'kick', id: 'g_kicked' });
    expect(first.last('kicked')).toBeTruthy();

    const again = join('g_kicked', true);
    again.send({ t: 'joinRoom', code });
    expect(again.last('error')?.message).toMatch(/removed you/);
    expect(host.last('room')?.room.players.length).toBe(1);
    const invited = join('g_kicked', false);
    invited.send({ t: 'joinRoom', code });
    expect(host.last('room')?.room.players.length).toBe(2);
    direct.shutdown();
  });

  it('holds up to 6 players and turns the 7th away', () => {
    const conns = Array.from({ length: 7 }, () => fakeConn());
    conns.forEach((c, i) =>
      c.send({ t: 'hello', profile: defaultProfile(`g_six${i}`, `P${i}`), content: CONTENT_VERSION }),
    );
    conns[0].send({ t: 'createRoom' });
    const code = conns[0].last('joined')!.code;
    for (let i = 1; i < 7; i++) conns[i].send({ t: 'joinRoom', code });
    expect(conns[0].last('room')!.room.players.length).toBe(6);
    expect(conns[6].last('error')).toMatchObject({ code: 'join_failed', message: 'Room is full' });
  });
});

describe('Joining a game that has started', () => {
  const ids = (s: { entrants: string[] }) => s.entrants;
  for (const mode of ['hopper', 'parallel'] as const)
    it(`lets a new player into a ${mode} game with the invite code`, async () => {
      const a = fakeConn(),
        b = fakeConn(),
        c = fakeConn();
      a.send({ t: 'hello', profile: defaultProfile(`j_${mode}_a`, 'Ann'), content: CONTENT_VERSION });
      b.send({ t: 'hello', profile: defaultProfile(`j_${mode}_b`, 'Ben'), content: CONTENT_VERSION });
      c.send({ t: 'hello', profile: defaultProfile(`j_${mode}_c`, 'Cat'), content: CONTENT_VERSION });
      a.send({ t: 'createRoom' });
      const code = a.last('joined')!.code;
      b.send({ t: 'joinRoom', code });
      a.send({ t: 'configure', courseId: 'meadow', mode, chaos: false });
      b.send({ t: 'ready', ready: true });
      a.send({ t: 'start' });
      expect(a.last('matchStart')?.players.length).toBe(2);

      c.send({ t: 'joinRoom', code });
      expect(c.last('error')).toBeUndefined();
      expect(c.last('joined')?.code).toBe(code);
      const start = c.last('matchStart')!;
      expect(start.players.map((p) => p.name)).toEqual(['Ann', 'Ben', 'Cat']);
      expect(ids(a.last('score')!.score)).toContain(`j_${mode}_c`);
      expect(a.inbox.some((m) => m.t === 'chat' && /Cat joined/.test(JSON.stringify(m)))).toBe(true);

      // The newcomer plays the hole in play: their ball is on the tee and takes shots.
      c.send({ t: 'shot', seq: 1, dir: [1, 0], power: 0.3 });
      await until(() =>
        a.inbox.some(
          (m) => m.t === 'ev' && m.events.some((e) => e.type === 'shot' && e.entrant === `j_${mode}_c`),
        ),
      );
      a.send({ t: 'leave' });
      b.send({ t: 'leave' });
      c.send({ t: 'leave' });
    });
});

describe('Club Cards and roles online', () => {
  it('plays cards for the player who holds them, and lets someone who left come back', async () => {
    const a = fakeConn(),
      b = fakeConn();
    const alice = defaultProfile('g_cardA', 'Alice');
    alice.hopper.role = 'medic';
    a.send({ t: 'hello', profile: alice, content: CONTENT_VERSION });
    b.send({ t: 'hello', profile: defaultProfile('g_cardB', 'Bob'), content: CONTENT_VERSION });
    a.send({ t: 'createRoom' });
    const code = a.last('joined')!.code;
    b.send({ t: 'joinRoom', code });
    const role = (id: string) => a.last('room')!.room.players.find((p) => p.id === id)?.role;
    expect(role('g_cardA')).toBe('medic');
    expect(role('g_cardB')).toBeUndefined();
    const bob = defaultProfile('g_cardB', 'Bob');
    bob.hopper.role = 'scout';
    b.send({ t: 'profile', profile: bob });
    expect(role('g_cardB')).toBe('scout');

    a.send({ t: 'configure', courseId: 'meadow', mode: 'hopper', chaos: false });
    a.send({ t: 'start', force: true });
    const hs = () => a.last('score')!.score.hopper!;
    expect(hs().roles).toEqual({ g_cardA: 'medic', g_cardB: 'scout' });
    expect(hs().sparks).toEqual({ g_cardA: 1, g_cardB: 1 });

    // Alice doesn't hold a Beacon; Bob does.
    a.send({ t: 'cardAct', card: 'beacon', dir: [0, 0] });
    expect(hs().beacon).toEqual([]);
    b.send({ t: 'cardAct', card: 'beacon', dir: [0, 0] });
    expect(hs().beacon).toEqual(['g_cardA', 'g_cardB']);
    expect(hs().sparks.g_cardB).toBe(0);

    // Bob putts; Alice takes it back for him.
    b.send({ t: 'shot', seq: 1, dir: [1, 0], power: 0.12 });
    await until(() => hs().undo.includes('g_cardB') && a.last('score')!.score.strokesThisHole.g_cardB === 1);
    a.send({ t: 'cardAct', card: 'second', dir: [0, 0], target: 'g_cardB' });
    expect(a.last('score')!.score.strokesThisHole.g_cardB).toBe(0);
    const played = b.inbox.flatMap((m) => (m.t === 'ev' ? m.events : [])).filter((e) => e.type === 'card');
    expect(played.at(-1)).toMatchObject({ card: 'second', entrant: 'g_cardB', by: 'g_cardA' });

    // Leaving and coming back with the code: still in the run, and counted again.
    b.send({ t: 'leaveRoom' });
    b.send({ t: 'joinRoom', code });
    const match = lobby.rooms.get(code)!.match!;
    expect(match.players.find((p) => p.id === 'g_cardB')!.connected).toBe(true);
    b.send({ t: 'leaveRoom' });
    a.send({ t: 'leaveRoom' });
  });
});
