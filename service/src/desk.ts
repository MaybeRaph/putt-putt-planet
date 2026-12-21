import { ROOMS_MAX_MESSAGE, type IceServer, type RoomsC2S, type RoomsS2C } from '../../shared/src/rooms';

/** What a line has told us about itself. It is saved with the socket, so it survives hibernation. */
export type Who =
  | { as: 'host'; v: number }
  | { as: 'friend'; id: number; ice: IceServer[]; offered?: boolean; answered?: boolean };

/** One open socket. */
export interface Line {
  who: Who | null;
  send(data: string): void;
  close(): void;
}

/** What a desk needs from wherever it runs. */
export interface DeskHome {
  /** Every open socket of this room. */
  lines(): Line[];
  /** The key of the host who owns this code, while they host and for a while after. */
  owner(): Promise<string | null>;
  setOwner(key: string | null): Promise<void>;
  /** Connection helpers for one friend and the host (with a relay login when there is one). */
  ice(): Promise<IceServer[]>;
}

/** Friends that can be on their way in at once; a room holds 6 players. */
export const MAX_JOINING = 12;

/**
 * The front desk of one room: passes the host's offer to a friend and the friend's answer back.
 * Everything it knows is in the sockets and the owner key, so it can be put to sleep at any time.
 */
export class Desk {
  constructor(private readonly home: DeskHome) {}

  async message(line: Line, data: string): Promise<void> {
    const m = parse(data);
    if (!m) return this.refuse(line, { t: 'no', why: 'bad' });
    const who = line.who;
    if (!who) {
      if (m.t === 'host') return this.host(line, m.key, m.v);
      if (m.t === 'join') return this.join(line, m.v);
    } else if (who.as === 'host') {
      if (m.t === 'offer') return this.offer(m.id, m.sdp);
      if (m.t === 'end') return this.end(line);
    } else if (m.t === 'answer' && who.offered && !who.answered) {
      line.who = { ...who, answered: true };
      const host = this.hostLine();
      if (host) say(host, { t: 'answer', id: who.id, sdp: m.sdp });
      else this.refuse(line, { t: 'no', why: 'away' });
      return;
    }
    this.refuse(line, { t: 'no', why: 'bad' });
  }

  /** A line closed by itself. Returns true if it was the host's (the code is then kept for them). */
  closed(line: Line): boolean {
    const who = line.who;
    line.who = null;
    if (who?.as === 'friend') {
      const host = this.hostLine();
      if (host) say(host, { t: 'gone', id: who.id });
    }
    return who?.as === 'host' && !this.hostLine();
  }

  private hostLine(): Line | undefined {
    return this.home.lines().find((l) => l.who?.as === 'host');
  }

  private friends(): (Line & { who: Extract<Who, { as: 'friend' }> })[] {
    return this.home.lines().filter((l) => l.who?.as === 'friend') as never;
  }

  private async host(line: Line, key: string, v: number): Promise<void> {
    const owner = await this.home.owner();
    if (owner && owner !== key) return this.refuse(line, { t: 'no', why: 'taken' });
    if (!owner) await this.home.setOwner(key);
    // The same host again: their old line is dead, even if it hasn't noticed.
    for (const old of this.home.lines())
      if (old !== line && old.who?.as === 'host') {
        old.who = null;
        old.close();
      }
    line.who = { as: 'host', v };
    say(line, { t: 'open' });
  }

  private async join(line: Line, v: number): Promise<void> {
    const host = this.hostLine();
    if (!host) {
      const why = (await this.home.owner()) ? 'away' : 'unknown';
      return this.refuse(line, { t: 'no', why });
    }
    const theirs = (host.who as Extract<Who, { as: 'host' }>).v;
    if (theirs !== v) return this.refuse(line, { t: 'no', why: 'version', v: theirs });
    if (this.friends().length >= MAX_JOINING) return this.refuse(line, { t: 'no', why: 'busy' });
    let id = 0;
    const used = new Set(this.friends().map((f) => f.who.id));
    while (!id || used.has(id)) id = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
    // Take the seat before waiting for the relay login, so the limit above holds.
    line.who = { as: 'friend', id, ice: [] };
    const ice = await this.home.ice();
    if (!line.who) return; // left meanwhile
    line.who = { as: 'friend', id, ice };
    const now = this.hostLine();
    if (now) say(now, { t: 'want', id, ice });
    else this.refuse(line, { t: 'no', why: 'away' });
  }

  private offer(id: number, sdp: string): void {
    const friend = this.friends().find((f) => f.who.id === id);
    if (!friend || friend.who.offered) return; // gone meanwhile
    const { ice } = friend.who;
    // The login has been handed over: no need to keep it.
    friend.who = { as: 'friend', id, ice: [], offered: true };
    say(friend, { t: 'offer', sdp, ice });
  }

  private async end(line: Line): Promise<void> {
    await this.home.setOwner(null);
    for (const f of this.friends()) if (!f.who.answered) this.refuse(f, { t: 'no', why: 'unknown' });
    line.who = null;
    line.close();
  }

  private refuse(line: Line, m: RoomsS2C): void {
    say(line, m);
    if (line.who?.as !== 'host') {
      const who = line.who;
      line.who = null;
      const host = who && this.hostLine();
      if (host) say(host, { t: 'gone', id: (who as Extract<Who, { as: 'friend' }>).id });
    } else line.who = null;
    line.close();
  }
}

function say(line: Line, m: RoomsS2C): void {
  try {
    line.send(JSON.stringify(m));
  } catch {
    /* closing already */
  }
}

/** A message from a game, or null when it isn't one. */
export function parse(data: string): RoomsC2S | null {
  if (data.length > ROOMS_MAX_MESSAGE) return null;
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(data) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  const int = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
  const sdp = (x: unknown): x is string => typeof x === 'string' && x.startsWith('v=0');
  switch (m.t) {
    case 'host':
      return typeof m.key === 'string' && /^[0-9a-f]{32}$/.test(m.key) && int(m.v)
        ? { t: 'host', key: m.key, v: m.v }
        : null;
    case 'join':
      return int(m.v) ? { t: 'join', v: m.v } : null;
    case 'offer':
      return int(m.id) && sdp(m.sdp) ? { t: 'offer', id: m.id, sdp: m.sdp } : null;
    case 'answer':
      return sdp(m.sdp) ? { t: 'answer', sdp: m.sdp } : null;
    case 'end':
      return { t: 'end' };
    default:
      return null;
  }
}
