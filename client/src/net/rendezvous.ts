import {
  CONTENT_VERSION,
  ROOMS_PATH,
  ROOMS_PING,
  ROOMS_PONG,
  type IceServer,
  type RoomsC2S,
  type RoomsNo,
  type RoomsS2C,
} from '@ppp/shared';
import type { LocalHost } from './LocalHost';
import { answerOffer, CODE_KNOCK_MS, ICE_SERVERS } from './p2p';

/**
 * One-code rooms: the host opens a line to a small online service (`service/`), friends type the
 * room code, and the service passes the connection offer and answer that players otherwise have to
 * send each other by hand. The game itself then runs directly between the players, as always.
 */

/** The live service, for the packaged apps (see service/README.md). Empty: only long codes. */
const LIVE_SERVICE = 'wss://ppp-rooms.ppp-service.workers.dev';

/** Where the room service is, or '' when this build has none. */
export function roomsUrl(): string {
  const set =
    new URLSearchParams(location.search).get('rooms') ??
    (import.meta.env.VITE_ROOMS_URL as string | undefined);
  if (set) return set.replace(/\/$/, '');
  // A web build comes with its own game server, which has room codes already.
  return location.protocol === 'http:' || location.protocol === 'https:' ? '' : LIVE_SERVICE;
}

/** What the service offers for getting through routers, or our own list when it offers nothing. */
const iceFrom = (ice: IceServer[]): RTCIceServer[] => (ice.length ? ice : ICE_SERVERS);

const PING_MS = 30_000;

/** Whether friends can use the host's code right now. */
export type CodeState = 'connecting' | 'open' | 'offline' | 'taken';

/** Host side: keeps the room code alive and answers every friend who types it. */
export class HostDesk {
  state: CodeState = 'connecting';
  onState: () => void = () => {};
  /** Lets this host, and nobody else, have the code back after a dropped line. */
  private readonly key = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  /** The service's number for a friend -> the host's number for their link. */
  private readonly links = new Map<number, number>();
  private ws: WebSocket | null = null;
  private timer = 0;
  private pinger = 0;
  private tries = 0;
  private done = false;

  constructor(
    private readonly host: LocalHost,
    readonly code: string,
    private readonly url: string,
  ) {
    this.connect();
  }

  private set(s: CodeState): void {
    if (s === this.state) return;
    this.state = s;
    console.info(`[code] ${s}`);
    this.onState();
  }

  private connect(): void {
    const ws = new WebSocket(this.url + ROOMS_PATH + this.code);
    this.ws = ws;
    let heard = true;
    const say = (m: RoomsC2S) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));
    ws.onopen = () => {
      say({ t: 'host', key: this.key, v: CONTENT_VERSION });
      this.pinger = window.setInterval(() => {
        // Nothing back since the last ping: the line is dead, dial again.
        if (!heard) return this.redial(ws);
        heard = false;
        ws.send(ROOMS_PING);
      }, PING_MS);
    };
    ws.onmessage = (e) => {
      heard = true;
      if (this.ws !== ws || e.data === ROOMS_PONG) return;
      const m = JSON.parse(String(e.data)) as RoomsS2C;
      if (m.t === 'open') {
        this.tries = 0;
        this.set('open');
      } else if (m.t === 'want') void this.welcome(m.id, m.ice, say);
      else if (m.t === 'answer') {
        const link = this.links.get(m.id);
        this.links.delete(m.id);
        if (link !== undefined)
          this.host.acceptAnswer(link, m.sdp).catch((err: Error) => console.warn(`[code] ${err.message}`));
      } else if (m.t === 'gone') {
        const link = this.links.get(m.id);
        this.links.delete(m.id);
        if (link !== undefined) this.host.cancelInvite(link);
      } else if (m.t === 'no' && m.why === 'taken') {
        this.done = true;
        this.set('taken');
      }
    };
    ws.onclose = () => this.redial(ws);
  }

  private async welcome(id: number, ice: IceServer[], say: (m: RoomsC2S) => unknown): Promise<void> {
    try {
      const link = await this.host.openCodeLink(iceFrom(ice), (n) => this.links.set(id, n));
      if (link && this.links.get(id) === link.id) say({ t: 'offer', id, sdp: link.sdp });
    } catch (e) {
      console.warn('[code] could not make an offer', e);
    }
  }

  private redial(ws: WebSocket): void {
    if (this.ws !== ws) return;
    clearInterval(this.pinger);
    this.ws = null;
    ws.close();
    if (this.done) return;
    this.set('offline');
    // Friends already playing don't notice: their links don't go through the service.
    this.timer = window.setTimeout(() => this.connect(), Math.min(30_000, 1000 * 2 ** this.tries++));
  }

  /** Stop hosting: the code stops working at once. */
  close(): void {
    this.done = true;
    clearTimeout(this.timer);
    clearInterval(this.pinger);
    const ws = this.ws;
    this.ws = null;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'end' } satisfies RoomsC2S));
    ws?.close();
  }
}

/** Why joining didn't work: the service's reasons, plus our own. */
export type JoinTrouble = RoomsNo | 'offline' | 'silent';

const TROUBLE: Record<JoinTrouble, string> = {
  unknown: 'No game has that code. Check it with your friend.',
  away: "The host's game isn't online right now. Ask them to check their internet, then try again.",
  version: "Your game and the host's are different versions.",
  slow: 'Too many tries. Wait a minute, then try again.',
  busy: 'A lot of people are joining this game. Try again in a moment.',
  offline: "Can't look up codes right now. Check your internet, or ask the host for a long invite code.",
  silent: "The host's game isn't answering. Ask them to keep it open, then try again.",
  taken: 'Something went wrong. Try again.',
  bad: 'Something went wrong. Try again.',
};

export class JoinError extends Error {
  constructor(
    readonly why: JoinTrouble,
    /** The host's version, when that is the trouble. */
    readonly v?: number,
  ) {
    super(TROUBLE[why]);
  }
}

/** Time for the service to pick up, and for the host to make an offer. */
const PICK_UP_MS = 8000;
const OFFER_MS = 16_000;

/**
 * Friend side: type a code, get a link to the host. `channel` resolves once the link is open and
 * rejects with a message to show; after `cancel` it does neither.
 */
export function askToJoin(
  url: string,
  code: string,
  step: (text: string) => void,
): { channel: Promise<RTCDataChannel>; cancel: () => void } {
  let cancelled = false;
  let stop = () => {};
  const ws = new WebSocket(url + ROOMS_PATH + code);
  const channel = new Promise<RTCDataChannel>((resolve, reject) => {
    let answering = false;
    const fail = (e: Error) => {
      clearTimeout(timer);
      ws.close();
      if (!cancelled) reject(e);
    };
    let timer = window.setTimeout(() => fail(new JoinError('offline')), PICK_UP_MS);
    const say = (m: RoomsC2S) => ws.send(JSON.stringify(m));
    step('Finding the game…');
    ws.onopen = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => fail(new JoinError('silent')), OFFER_MS);
      say({ t: 'join', v: CONTENT_VERSION });
    };
    // Once we have the offer the service has done its part; before that, a closed line is trouble.
    ws.onclose = () => !answering && fail(new JoinError('offline'));
    ws.onmessage = async (e) => {
      const m = JSON.parse(String(e.data)) as RoomsS2C;
      if (m.t === 'no') return fail(new JoinError(m.why, m.v));
      if (m.t !== 'offer' || answering) return;
      answering = true;
      clearTimeout(timer);
      step('Connecting to the host…');
      try {
        const link = await answerOffer(m.sdp, iceFrom(m.ice), CODE_KNOCK_MS);
        if (cancelled) return link.cancel();
        stop = link.cancel;
        if (ws.readyState !== WebSocket.OPEN) throw new JoinError('offline');
        say({ t: 'answer', sdp: link.sdp });
        const dc = await link.channel;
        ws.close();
        resolve(dc);
      } catch (err) {
        stop();
        fail(err as Error);
      }
    };
  });
  return {
    channel,
    cancel: () => {
      cancelled = true;
      stop();
      ws.close();
    },
  };
}
