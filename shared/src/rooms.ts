/**
 * One-code rooms: what the game and the small room service (`service/`) say to each other. The
 * service only introduces two games to each other: it passes one connection offer and one answer
 * and is then out of the way. No names, profiles or game data go through it.
 *
 * Keep this file free of imports: the service bundles it too.
 */

/** Same letters as `makeRoomCode`: no I, O, 0 or 1. */
export const ROOM_CODE = /^[A-HJ-NP-Z2-9]{6}$/;
export const ROOMS_PATH = '/v1/rooms/';
/** Longest message either way (a connection offer is 1 to 4 KB). */
export const ROOMS_MAX_MESSAGE = 16_384;
/** Sent as plain text by the game and answered by the service, so a dead line is noticed. */
export const ROOMS_PING = 'ping';
export const ROOMS_PONG = 'pong';

/** Where to look for a way through home routers, and the relay to use when there is none. */
export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Why the service turned someone away. */
export type RoomsNo =
  /** Nobody is hosting under this code. */
  | 'unknown'
  /** The host was here moments ago but their line is down. */
  | 'away'
  /** The two games are different versions (`v`: the host's). */
  | 'version'
  /** Someone else hosts under this code. */
  | 'taken'
  /** Too many tries from this connection. */
  | 'slow'
  /** Too many people joining this room at once. */
  | 'busy'
  /** The message made no sense. */
  | 'bad';

/** Game to service. The first message on a line is `host` or `join`. */
export type RoomsC2S =
  /** Host under this code. `key` is a secret that lets the same host come back after a drop. */
  | { t: 'host'; key: string; v: number }
  /** The host's offer for one friend. */
  | { t: 'offer'; id: number; sdp: string }
  /** The host stopped hosting: forget the code. */
  | { t: 'end' }
  | { t: 'join'; v: number }
  /** The friend's answer to the offer. */
  | { t: 'answer'; sdp: string };

/** Service to game. */
export type RoomsS2C =
  /** To the host: friends can use the code now. */
  | { t: 'open' }
  /** To the host: a friend wants in, make them an offer. */
  | { t: 'want'; id: number; ice: IceServer[] }
  | { t: 'answer'; id: number; sdp: string }
  /** To the host: that friend's line to the service closed. */
  | { t: 'gone'; id: number }
  /** To the friend: the host's offer. */
  | { t: 'offer'; sdp: string; ice: IceServer[] }
  /** Turned away; the line closes after this. */
  | { t: 'no'; why: RoomsNo; v?: number };
