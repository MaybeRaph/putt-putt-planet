import { z } from 'zod';
import { DAILY_HOLES, DAILY_POINTS, boardOf, dailyBase, type DailyBoard } from './hopper/storm';
import { DailyRunSchema, type DailyRun } from './hopper/defs';

/**
 * V2.0 the Daily Run's world board, spoken between the game and the small online service
 * (`service/`): GET the day's list, POST one finished run to it. All it ever holds is a nickname
 * the player typed for it and the run's score.
 */
export const BOARD_PATH = '/daily/';
/** /daily/2026-12-21/solo */
export const BOARD_URL = /^\/daily\/(\d{4}-\d{2}-\d{2})\/(solo|crew)$/;
export const BOARD_TOP = 50;
export const NICK_MAX = 16;

export const boardPath = (date: string, board: DailyBoard): string => `${BOARD_PATH}${date}/${board}`;

/** A nickname fit to show: no control or invisible characters, single spaces, 2 to 16 long. */
export function cleanNick(raw: string): string {
  const s = raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M} _.!?-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cut = [...s].slice(0, NICK_MAX).join('').trim();
  return [...cut].length >= 2 && /[\p{L}\p{N}]/u.test(cut) ? cut : '';
}

export const BoardRowSchema = z.object({
  name: z.string().max(NICK_MAX * 4),
  score: z.number().int().nonnegative(),
  holes: z.number().int(),
  won: z.boolean(),
  crew: z.number().int(),
  marks: z.string().max(40),
  /** The asker's own row. */
  you: z.boolean().optional(),
});
export type BoardRow = z.infer<typeof BoardRowSchema>;

export const BoardSchema = z.object({
  top: z.array(BoardRowSchema).max(BOARD_TOP),
  /** Runs posted that day, and the asker's place (null: not on it). */
  runs: z.number().int(),
  place: z.number().int().nullable(),
});
export type Board = z.infer<typeof BoardSchema>;

export const BoardPostSchema = z.object({
  /** Made up on this device for the board alone: it says "same player", not who. */
  key: z.string().regex(/^[0-9a-f]{32}$/),
  name: z.string().max(64),
  run: DailyRunSchema,
});
export type BoardPost = z.infer<typeof BoardPostSchema>;

/** Could this run have happened? Not proof against cheating, but nonsense never gets on. */
export function plausible(run: DailyRun, date: string, board: DailyBoard): boolean {
  const count = (re: RegExp) => (run.marks.match(re) ?? []).length;
  const beaten = count(/B/g);
  const base = dailyBase(run);
  return (
    run.date === date &&
    boardOf(run) === board &&
    /^[aupoxBX]{1,40}$/.test(run.marks) &&
    run.marks.length <= DAILY_HOLES &&
    run.holes <= run.marks.length &&
    run.bosses === beaten &&
    run.bosses <= 4 &&
    run.under <= DAILY_HOLES * 5 &&
    (run.won ? run.holes === DAILY_HOLES && beaten === 4 : run.hearts === 0) &&
    run.score >= base &&
    run.score <= base + (run.won ? DAILY_POINTS.hearts : 0)
  );
}
