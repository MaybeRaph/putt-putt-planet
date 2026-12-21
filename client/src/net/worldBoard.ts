import {
  BoardSchema,
  boardPath,
  type Board,
  type BoardPost,
  type DailyBoard,
  type DailyRun,
} from '@ppp/shared';
import { roomsUrl } from './rendezvous';

/** The Daily Run's world board (see shared/src/board.ts). Nothing is sent until the player posts. */

const KEY = 'ppp.board.key';
const NICK = 'ppp.board.nick';

/** Made up here and used for nothing else, so the board can tell a second try from a first. */
function boardKey(): string {
  let key = localStorage.getItem(KEY) ?? '';
  if (!/^[0-9a-f]{32}$/.test(key)) {
    key = [...crypto.getRandomValues(new Uint8Array(16))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    localStorage.setItem(KEY, key);
  }
  return key;
}

export const savedNick = (): string => localStorage.getItem(NICK) ?? '';

export const hasBoard = (): boolean => !!roomsUrl();

async function ask(date: string, board: DailyBoard, init?: RequestInit): Promise<Board> {
  const base = roomsUrl().replace(/^ws/, 'http');
  const mine = init || localStorage.getItem(KEY) ? '' : null;
  const query = !init && mine !== null ? `?key=${boardKey()}` : '';
  const res = await fetch(`${base}${boardPath(date, board)}${query}`, {
    ...init,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok)
    throw new Error(String(((await res.json().catch(() => ({}))) as { why?: string }).why ?? res.status));
  return BoardSchema.parse(await res.json());
}

export const readBoard = (date: string, board: DailyBoard): Promise<Board> => ask(date, board);

export async function postRun(run: DailyRun, board: DailyBoard, name: string): Promise<Board> {
  const body: BoardPost = { key: boardKey(), name, run };
  const out = await ask(run.date, board, { method: 'POST', body: JSON.stringify(body) });
  localStorage.setItem(NICK, name);
  return out;
}

export function boardTrouble(e: unknown): string {
  const why = e instanceof Error ? e.message : '';
  if (why === 'slow') return 'That was quick: try again in a minute';
  if (why === 'closed') return 'That day’s board is closed';
  if (why === 'name') return 'Pick a nickname with at least two letters';
  if (why === 'bad') return 'The board didn’t take that run';
  if (why === '404' || why === '426') return 'The world board isn’t open yet';
  return 'Can’t reach the world board. Are you online?';
}
