import { BOARD_TOP, cleanNick, plausible, type Board, type BoardPost } from '../../shared/src/board';
import type { DailyBoard } from '../../shared/src/hopper/storm';

/** One run on the board, as it is kept. */
export interface Kept {
  key: string;
  name: string;
  score: number;
  holes: number;
  won: boolean;
  crew: number;
  marks: string;
  /** When it came in: of two equal scores, the earlier one is higher. */
  at: number;
}

/** Most runs one day's board keeps (a player beyond it is told their place is not known). */
export const KEEP = 1000;

const better = (a: Kept, b: Kept): number => b.score - a.score || a.at - b.at;

/** Put a run on the day's list. The first one a player posts is the one that stays. */
export function post(
  list: Kept[],
  p: BoardPost,
  date: string,
  board: DailyBoard,
  at: number,
): Kept[] | 'bad' | 'name' {
  if (!plausible(p.run, date, board)) return 'bad';
  const name = cleanNick(p.name);
  if (!name) return 'name';
  if (list.some((k) => k.key === p.key)) return list;
  const { score, holes, won, crew, marks } = p.run;
  return [...list, { key: p.key, name, score, holes, won, crew, marks, at }].sort(better).slice(0, KEEP);
}

/** The list as a player sees it: nobody's key, and their own row marked. */
export function show(list: Kept[], key: string | null): Board {
  const mine = key ? list.findIndex((k) => k.key === key) : -1;
  return {
    top: list
      .slice(0, BOARD_TOP)
      .map(({ key: _k, at: _a, ...row }, i) => (i === mine ? { ...row, you: true } : row)),
    runs: list.length,
    place: mine < 0 ? null : mine + 1,
  };
}

/** A day's board takes runs from the evening before to the morning after, wherever the player is. */
export function open(date: string, now: number): boolean {
  const t = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(t) && now > t - 3600e3 && now < t + 36 * 3600e3;
}
