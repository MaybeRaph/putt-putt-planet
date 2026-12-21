import { DurableObject } from 'cloudflare:workers';
import {
  ROOMS_PATH,
  ROOMS_PING,
  ROOMS_PONG,
  ROOM_CODE,
  type IceServer,
  type RoomsNo,
} from '../../shared/src/rooms';
import { Desk, type Line, type Who } from './desk';

export interface Env {
  ROOMS: DurableObjectNamespace<RoomDesk>;
  RELAY: DurableObjectNamespace<RelayBudget>;
  TRIES: RateLimit;
  /** Relay logins handed out a month at most (see README). */
  RELAY_LOGINS_PER_MONTH: string;
  /** Secrets. Without them there is no relay and only direct links work. */
  TURN_KEY_ID?: string;
  TURN_KEY_TOKEN?: string;
  /** Tests only: a stand-in for Cloudflare's TURN service. */
  TURN_API?: string;
}

/** A code stays the host's this long after their line drops, so a Wi-Fi hiccup can't lose it. */
const KEEP_CODE_MS = 15 * 60_000;
/** A relay login lasts one long evening, then it is worth nothing. */
const RELAY_LOGIN_S = 6 * 3600;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === '/') return new Response('ok\n');
    const code = pathname.startsWith(ROOMS_PATH) ? pathname.slice(ROOMS_PATH.length) : '';
    if (!ROOM_CODE.test(code)) return new Response('Not found\n', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only\n', { status: 426 });
    // 887 million codes at a few dozen tries a minute: nobody finds a room by guessing.
    const { success } = await env.TRIES.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'local' });
    if (!success) return turnAway('slow');
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
} satisfies ExportedHandler<Env>;

/** A browser can't read why a socket was refused, so open it, say why, and close it. */
function turnAway(why: RoomsNo): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.send(JSON.stringify({ t: 'no', why }));
  server.close(1000);
  return new Response(null, { status: 101, webSocket: client });
}

/** One room code. Sleeps between messages, so a room that is just open costs nothing. */
export class RoomDesk extends DurableObject<Env> {
  private readonly desk = new Desk({
    lines: () => this.ctx.getWebSockets().map(lineOf),
    owner: async () => (await this.ctx.storage.get<string>('owner')) ?? null,
    setOwner: async (key) => {
      if (key) {
        await this.ctx.storage.put('owner', key);
        await this.ctx.storage.deleteAlarm();
      } else {
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.deleteAll();
      }
    },
    ice: () => this.ice(),
  });

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Woken from sleep: remember who everyone is before anything else (a closing socket forgets).
    for (const ws of ctx.getWebSockets()) lineOf(ws);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(ROOMS_PING, ROOMS_PONG));
  }

  override fetch(): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    await this.desk.message(lineOf(ws), typeof data === 'string' ? data : '');
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    if (this.desk.closed(lineOf(ws)) && (await this.ctx.storage.get('owner')))
      await this.ctx.storage.setAlarm(Date.now() + KEEP_CODE_MS);
    try {
      ws.close(1000);
    } catch {
      /* closed already */
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  /** The host has been gone for a while: let the code go, unless they are back. */
  override async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().some((ws) => lineOf(ws).who?.as === 'host')) return;
    await this.ctx.storage.deleteAll();
  }

  /** A relay login for one friend and the host, or nothing: then the game tries without. */
  private async ice(): Promise<IceServer[]> {
    const { TURN_KEY_ID: id, TURN_KEY_TOKEN: token, TURN_API: api } = this.env;
    if (!id || !token) return [];
    try {
      const budget = this.env.RELAY.get(this.env.RELAY.idFromName('month'));
      if (!(await budget.take(Number(this.env.RELAY_LOGINS_PER_MONTH) || 0))) return [];
      const res = await fetch(
        `${api ?? 'https://rtc.live.cloudflare.com'}/v1/turn/keys/${id}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ttl: RELAY_LOGIN_S }),
          signal: AbortSignal.timeout(3000),
        },
      );
      if (!res.ok) {
        console.error(`relay login failed: ${res.status}`);
        return [];
      }
      return ((await res.json()) as { iceServers: IceServer[] }).iceServers ?? [];
    } catch (e) {
      console.error('relay login failed', e);
      return [];
    }
  }
}

/** Counts the relay logins of the month, so the relay stays inside its free allowance. */
export class RelayBudget extends DurableObject<Env> {
  async take(most: number): Promise<boolean> {
    const month = new Date().toISOString().slice(0, 7);
    const now = await this.ctx.storage.get<{ month: string; used: number }>('use');
    const used = now?.month === month ? now.used : 0;
    if (used >= most) return false;
    await this.ctx.storage.put('use', { month, used: used + 1 });
    return true;
  }
}

/** A socket as the desk sees it; what we know about it is saved with the socket. */
const known = new WeakMap<WebSocket, Line>();
function lineOf(ws: WebSocket): Line {
  let line = known.get(ws);
  if (!line) {
    let who = ws.deserializeAttachment() as Who | null;
    line = {
      get who() {
        return who;
      },
      set who(w: Who | null) {
        who = w;
        try {
          ws.serializeAttachment(w);
        } catch {
          /* closed: nothing left to save it on */
        }
      },
      send: (d) => ws.send(d),
      close: () => ws.close(1000),
    };
    known.set(ws, line);
  }
  return line;
}
