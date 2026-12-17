import { describe, expect, it } from 'vitest';
import {
  defaultProfile,
  filterChat,
  parseC2S,
  parseS2C,
  sanitizeLoadout,
  sanitizeName,
  DEFAULT_LOADOUT,
  CONTENT_VERSION,
  Lobby,
  memoryStorage,
  type Conn,
  type S2CMsg,
} from '../src/index';

describe('protocol validation', () => {
  it('accepts well-formed client messages', () => {
    expect(parseC2S({ t: 'hello', profile: defaultProfile('g_x', 'X') })?.t).toBe('hello');
    expect(parseC2S({ t: 'joinRoom', code: 'ABC123' })?.t).toBe('joinRoom');
    expect(parseC2S({ t: 'shot', seq: 1, dir: [1, 0], power: 0.5 })?.t).toBe('shot');
    expect(parseC2S({ t: 'configure', courseId: 'meadow', mode: 'relay', chaos: false })?.t).toBe(
      'configure',
    );
  });

  it('rejects malformed, oversized or hostile client messages', () => {
    expect(parseC2S({ t: 'shot', seq: 1, dir: [1, 0], power: 'max' })).toBeNull();
    expect(parseC2S({ t: 'shot', seq: 1, dir: [Infinity, 0], power: 1 })).toBeNull();
    expect(parseC2S({ t: 'joinRoom', code: '../../etc' })).toBeNull();
    expect(parseC2S({ t: 'chat', text: 'x'.repeat(500) })).toBeNull();
    expect(parseC2S({ t: 'configure', courseId: 'meadow', mode: 'solo', chaos: false })).toBeNull(); // solo is not an online mode
    expect(parseC2S({ t: 'nope' })).toBeNull();
    expect(parseC2S(null)).toBeNull();
    expect(parseC2S({ t: 'hello', profile: { ...defaultProfile('g_x', 'X'), level: -5 } })).toBeNull();
  });

  it('validates server messages too', () => {
    expect(parseS2C({ t: 'snap', hole: 0, tick: 3, st: 9, balls: [['a', 0, 0, 0, 0, 0, 0, 1]] })?.t).toBe(
      'snap',
    );
    expect(parseS2C({ t: 'snap', hole: 0, tick: 3, st: 9, balls: [['a', 0, 0, 0, 0, 0, 0, 9]] })).toBeNull();
    expect(
      parseS2C({
        t: 'ev',
        hole: 0,
        tick: 1,
        st: 1,
        events: [{ type: 'wall', ball: 'a', entrant: 'a', speed: 3 }],
      })?.t,
    ).toBe('ev');
    expect(parseS2C({ t: 'ev', hole: 0, tick: 1, st: 1, events: [{ type: 'explode' }] })).toBeNull();
  });

  it('filters chat and names', () => {
    expect(filterChat('you are an idiot')).toBe('you are an i****');
    expect(filterChat('hi\u0000there')).toBe('hithere');
    expect(sanitizeName('<script>')).toBe('script');
    expect(sanitizeName('   ')).toBe('Golfer');
  });

  it('sanitizes loadouts (unknown / wrong-slot / unowned items fall back)', () => {
    expect(sanitizeLoadout({ ball: 'hat.crown', hat: 'nope' })).toEqual(DEFAULT_LOADOUT);
    expect(sanitizeLoadout({ ball: 'ball.gold' }, new Set()).ball).toBe(DEFAULT_LOADOUT.ball);
    expect(sanitizeLoadout({ ball: 'ball.gold' }, new Set(['ball.gold'])).ball).toBe('ball.gold');
  });
});

describe('game versions', () => {
  /** A player connected straight to a lobby, sending whatever version it is told to. */
  const player = (lobby: Lobby, name: string, content?: number) => {
    const inbox: S2CMsg[] = [];
    const conn: Conn = {
      id: null,
      profile: null,
      room: null,
      bucket: 60,
      lastRefill: Date.now(),
      sendRaw: (d) => void inbox.push(parseS2C(JSON.parse(d))!),
      close: () => {},
    };
    const send = (msg: object) => lobby.onMessage(conn, JSON.stringify(msg));
    send({ t: 'hello', profile: defaultProfile(`g_${name}`, name), content });
    const got = <T extends S2CMsg['t']>(t: T) =>
      inbox.find((m) => m.t === t) as Extract<S2CMsg, { t: T }> | undefined;
    return { send, got };
  };

  it('turns away a player whose holes would not match, older or newer', () => {
    const lobby = new Lobby(memoryStorage(), false, { daily: false });
    const host = player(lobby, 'hana', CONTENT_VERSION);
    expect(host.got('welcome')!.content).toBe(CONTENT_VERSION);
    host.send({ t: 'createRoom' });
    const code = host.got('joined')!.code;

    const same = player(lobby, 'sam', CONTENT_VERSION);
    same.send({ t: 'joinRoom', code });
    expect(same.got('joined')).toBeTruthy();

    // A game from before the check sends no number at all.
    for (const [name, content] of [['old', undefined], ['new', CONTENT_VERSION + 1]] as const) {
      const other = player(lobby, name, content);
      other.send({ t: 'joinRoom', code });
      expect(other.got('joined'), name).toBeUndefined();
      expect(other.got('error')!.code, name).toBe('version');
    }
    lobby.shutdown();
  });
});

describe('Star Saber color', () => {
  const putter = 'putter.saber';
  const owned = new Set([putter]);
  it('shares a chosen color without requiring another unlock', () => {
    const loadout = { ...DEFAULT_LOADOUT, putter, saberColor: 'Purple' };
    expect(parseC2S({ t: 'loadout', loadout })).toEqual({ t: 'loadout', loadout });
    expect(sanitizeLoadout(loadout, owned)).toEqual(loadout);
    expect(sanitizeLoadout(loadout, new Set())).toEqual(DEFAULT_LOADOUT);
  });

  it('rejects unknown colors and leaves old profiles compatible', () => {
    expect(sanitizeLoadout({ putter, saberColor: 'invalid' }, owned).saberColor).toBe('Red');
    expect(sanitizeLoadout({ putter }, owned)).toEqual({ ...DEFAULT_LOADOUT, putter });
  });

  it('shares builder parts and replaces unknown ones', () => {
    const loadout = { ...DEFAULT_LOADOUT, putter, saberHilt: 'Relic', saberBlade: 'Twin', saberFinish: 'Gold' };
    expect(parseC2S({ t: 'loadout', loadout })).toEqual({ t: 'loadout', loadout });
    expect(sanitizeLoadout(loadout, owned)).toEqual(loadout);
    const odd = sanitizeLoadout({ putter, saberHilt: 'x', saberBlade: 'y', saberFinish: 'z' }, owned);
    expect([odd.saberHilt, odd.saberBlade, odd.saberFinish]).toEqual(['Ranger', 'Single', 'Silver']);
    expect(sanitizeLoadout({ ...loadout, putter: 'putter.classic' }, owned).saberHilt).toBeUndefined();
  });
});
