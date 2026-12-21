import { beforeEach, describe, expect, it } from 'vitest';
import type { IceServer, RoomsS2C } from '../../shared/src/rooms';
import { Desk, MAX_JOINING, parse, type Line, type Who } from '../src/desk';

const KEY = 'a'.repeat(32);
const OTHER = 'b'.repeat(32);
const RELAY: IceServer[] = [{ urls: 'turn:relay.test', username: 'u', credential: 'c' }];

class FakeLine implements Line {
  who: Who | null = null;
  got: RoomsS2C[] = [];
  open = true;
  send(d: string): void {
    this.got.push(JSON.parse(d) as RoomsS2C);
  }
  close(): void {
    this.open = false;
  }
  get last(): RoomsS2C {
    return this.got[this.got.length - 1];
  }
}

let all: FakeLine[];
let owner: string | null;
let desk: Desk;
const say = async (l: FakeLine, m: unknown) => desk.message(l, typeof m === 'string' ? m : JSON.stringify(m));
const line = () => {
  const l = new FakeLine();
  all.push(l);
  return l;
};
const drop = (l: FakeLine) => {
  l.open = false;
  return desk.closed(l);
};
const hosting = async () => {
  const h = line();
  await say(h, { t: 'host', key: KEY, v: 7 });
  return h;
};

beforeEach(() => {
  all = [];
  owner = null;
  desk = new Desk({
    lines: () => all.filter((l) => l.open),
    owner: async () => owner,
    setOwner: async (k) => void (owner = k),
    ice: async () => RELAY,
  });
});

describe('room desk', () => {
  it('introduces a friend to the host, and only passes one offer and one answer', async () => {
    const h = await hosting();
    expect(h.last).toEqual({ t: 'open' });
    const f = line();
    await say(f, { t: 'join', v: 7 });
    const want = h.last as Extract<RoomsS2C, { t: 'want' }>;
    expect(want).toMatchObject({ t: 'want', ice: RELAY });
    await say(h, { t: 'offer', id: want.id, sdp: 'v=0 offer' });
    expect(f.last).toEqual({ t: 'offer', sdp: 'v=0 offer', ice: RELAY });
    await say(h, { t: 'offer', id: want.id, sdp: 'v=0 again' });
    expect(f.got).toHaveLength(1);
    await say(f, { t: 'answer', sdp: 'v=0 answer' });
    expect(h.last).toEqual({ t: 'answer', id: want.id, sdp: 'v=0 answer' });
    await say(f, { t: 'answer', sdp: 'v=0 answer' });
    expect(f.last).toEqual({ t: 'no', why: 'bad' });
    expect(f.open).toBe(false);
  });

  it('keeps several friends apart', async () => {
    const h = await hosting();
    const [a, b] = [line(), line()];
    await Promise.all([say(a, { t: 'join', v: 7 }), say(b, { t: 'join', v: 7 })]);
    const [wa, wb] = h.got.slice(1) as Extract<RoomsS2C, { t: 'want' }>[];
    expect(wa.id).not.toBe(wb.id);
    await say(h, { t: 'offer', id: wb.id, sdp: 'v=0 for b' });
    expect(a.got).toHaveLength(0);
    expect(b.last).toMatchObject({ sdp: 'v=0 for b' });
    drop(a);
    expect(h.last).toEqual({ t: 'gone', id: wa.id });
  });

  it('says why someone cannot join', async () => {
    const lost = line();
    await say(lost, { t: 'join', v: 7 });
    expect(lost.last).toEqual({ t: 'no', why: 'unknown' });
    expect(lost.open).toBe(false);

    const h = await hosting();
    const old = line();
    await say(old, { t: 'join', v: 6 });
    expect(old.last).toEqual({ t: 'no', why: 'version', v: 7 });
    expect(h.got).toHaveLength(1); // never bothered

    expect(drop(h)).toBe(true);
    const early = line();
    await say(early, { t: 'join', v: 7 });
    expect(early.last).toEqual({ t: 'no', why: 'away' });
  });

  it('lets the host back in after a drop, and nobody else', async () => {
    const h = await hosting();
    const thief = line();
    await say(thief, { t: 'host', key: OTHER, v: 7 });
    expect(thief.last).toEqual({ t: 'no', why: 'taken' });
    // The old line may still look open: the new one takes over.
    const back = await hosting();
    expect(back.last).toEqual({ t: 'open' });
    expect(h.open).toBe(false);
    expect(drop(h)).toBe(false); // the host is not gone
    const f = line();
    await say(f, { t: 'join', v: 7 });
    expect(back.last).toMatchObject({ t: 'want' });
    expect(h.got).toHaveLength(1);
  });

  it('forgets the code when the host stops', async () => {
    const h = await hosting();
    const f = line();
    await say(f, { t: 'join', v: 7 });
    await say(h, { t: 'end' });
    expect(f.last).toEqual({ t: 'no', why: 'unknown' });
    expect([owner, h.open, f.open]).toEqual([null, false, false]);
  });

  it('only lets so many in at once', async () => {
    await hosting();
    const friends = Array.from({ length: MAX_JOINING + 3 }, line);
    await Promise.all(friends.map((f) => say(f, { t: 'join', v: 7 })));
    expect(friends.filter((f) => f.open)).toHaveLength(MAX_JOINING);
    expect(friends[MAX_JOINING].last).toEqual({ t: 'no', why: 'busy' });
  });

  it('turns away nonsense', async () => {
    for (const m of ['', '{', 'null', '[]', '{"t":"offer","id":1,"sdp":"v=0"}', 'x'.repeat(20_000)]) {
      const l = line();
      await say(l, m);
      expect(l.last).toEqual({ t: 'no', why: 'bad' });
      expect(l.open).toBe(false);
    }
    expect(parse('{"t":"host","key":"short","v":7}')).toBeNull();
    expect(parse('{"t":"join","v":-1}')).toBeNull();
    // A friend can't speak as the host.
    const h = await hosting();
    const f = line();
    await say(f, { t: 'join', v: 7 });
    await say(f, { t: 'end' });
    expect(f.open).toBe(false);
    expect([owner, h.open]).toEqual([KEY, true]);
  });
});
