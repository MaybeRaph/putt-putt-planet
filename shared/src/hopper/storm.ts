import { hashString } from '../rng';
import type { HopperMatch } from './HopperMatch';
import { MAX_DEPTH, type DailyRun, type HopperProfile, type StageSpec } from './defs';

/**
 * V2.0 storm levels: how hard a run is, picked before it starts. Every level keeps the rules of
 * the ones under it and adds one; winning a level opens the next. Breeze is the easy one.
 */
export const BREEZE = -1;
export const MAX_STORM = 8;

export interface StormLevel {
  name: string;
  icon: string;
  /** The rule this level adds. */
  rule: string;
}

export const STORMS: Record<number, StormLevel> = {
  [-1]: { name: 'Breeze', icon: '🍃', rule: 'Half as many hearts again, and no omens on the first planet' },
  0: { name: 'Clear Skies', icon: '☀️', rule: 'Planet Hopper as it is' },
  1: { name: 'Tailwind', icon: '🌬️', rule: 'Every machine runs faster' },
  2: { name: 'Drizzle', icon: '🌦️', rule: 'Smaller cups' },
  3: { name: 'Dark Clouds', icon: '☁️', rule: 'An omen on every hole' },
  4: { name: 'Cold Front', icon: '🥶', rule: 'Every heal gives one heart less' },
  5: { name: 'Hailstorm', icon: '🧊', rule: 'Rolling and swinging hazards on every hole' },
  6: { name: 'Downpour', icon: '🌧️', rule: 'One stroke fewer before you have to pick up' },
  7: { name: 'Thunder', icon: '⛈️', rule: 'Bosses want one stroke less' },
  8: { name: 'Hurricane', icon: '🌀', rule: 'Every hole over par costs one more heart' },
};

/** The numbers behind the rules. A level has every rule up to its own. */
export const STORM = {
  hearts: (s: number, hearts: number): number => (s < 0 ? Math.ceil(hearts * 1.5) : hearts),
  calmStart: (s: number): boolean => s < 0,
  speed: (s: number): number => (s >= 1 ? 1.18 : 1),
  cup: (s: number): number => (s >= 2 ? 0.88 : 1),
  omens: (s: number): boolean => s >= 3,
  healCut: (s: number): number => (s >= 4 ? 1 : 0),
  hazards: (s: number): number => (s >= 5 ? 1 : 0),
  limitCut: (s: number): number => (s >= 6 ? 1 : 0),
  bossPar: (s: number): number => (s >= 7 ? 1 : 0),
  overPar: (s: number): number => (s >= 8 ? 1 : 0),
  /** Stardust pays more the harder it blows. */
  dust: (s: number): number => (s < 0 ? 0.75 : 1 + 0.2 * s),
};

export const clampStorm = (s: number | undefined, most = MAX_STORM): number =>
  Math.max(BREEZE, Math.min(most, MAX_STORM, Math.trunc(Number.isFinite(s) ? s! : 0)));

/** The hardest storm this player may start: one past the hardest they've won. */
export function stormOpen(h: Pick<HopperProfile, 'wins' | 'stormWon'> | undefined): number {
  const won = h?.stormWon ?? ((h?.wins ?? 0) > 0 ? 0 : -1);
  return Math.min(MAX_STORM, won + 1);
}

/** What a storm does to one stage's hole (part of the stage, so guests build the same one). */
export const stageStorm = (spec: StageSpec): number => spec.storm ?? 0;

// --------------------------------------------------------------------------------------------
// The Daily Run: one seed a day, the same planets, doors and drafts for everyone
// --------------------------------------------------------------------------------------------

export const dailyRunSeed = (date: string): number => hashString(`daily-run:${date}`) % 2 ** 31;

/** The day's weather, Sunday first: a gentle start to the week and a storm on Saturday. */
const FORECAST = [BREEZE, 0, 1, 0, 2, 1, 3];
export function dailyStorm(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return FORECAST[Number.isNaN(day) ? 1 : day];
}

/** Golf holes in one lap of the planets, bosses included. */
export const DAILY_HOLES = MAX_DEPTH + 1;
/** Days of daily runs a profile remembers. */
export const DAILY_KEPT = 30;

export const DAILY_POINTS = { hole: 100, under: 25, boss: 200, hearts: 300 };

/** The points a run has before its hearts. */
export const dailyBase = (r: Pick<DailyRun, 'holes' | 'bosses' | 'under'>): number =>
  r.holes * DAILY_POINTS.hole + r.bosses * DAILY_POINTS.boss + Math.max(0, r.under) * DAILY_POINTS.under;

/** How a daily run stands, for one player's own holes and the crew's hearts. */
export function dailyResult(match: HopperMatch, playerId: string): DailyRun {
  const { hs } = match;
  const e = match.entrantOf(playerId) ?? playerId;
  let holes = 0,
    bosses = 0,
    under = 0,
    marks = '';
  hs.stages.forEach((spec, i) => {
    if (spec.kind === 'rest') return;
    const over = i < hs.stage || match.phase === 'holeEnd' || match.phase === 'courseEnd';
    if (!over) return;
    const all = match.entrants.map((x) => match.results[x]?.[i]).filter((r) => !!r);
    if (!all.length) return;
    const cleared = all.some((r) => !r.pickedUp);
    if (cleared) holes++;
    const boss = spec.kind === 'boss';
    if (boss && cleared) bosses++;
    under += all.reduce((a, r) => a + r.par - r.strokes, 0) / all.length;
    const mine = match.results[e]?.[i];
    if (boss) marks += cleared ? 'B' : 'X';
    else if (!mine || mine.pickedUp) marks += 'x';
    else if (mine.holeInOne) marks += 'a';
    else marks += mine.strokes < mine.par ? 'u' : mine.strokes === mine.par ? 'p' : 'o';
  });
  under = Math.round(under);
  const won = hs.result === 'won';
  const hearts = won ? hs.hearts : 0;
  const score =
    dailyBase({ holes, bosses, under }) +
    Math.round((hearts / Math.max(1, hs.maxHearts)) * DAILY_POINTS.hearts);
  return {
    date: hs.daily ?? '',
    score,
    holes,
    under,
    bosses,
    hearts,
    won,
    crew: match.players.length,
    marks,
  };
}

/** Which of a profile's two lists a run belongs in. */
export type DailyBoard = 'solo' | 'crew';
export const boardOf = (run: Pick<DailyRun, 'crew'>): DailyBoard => (run.crew > 1 ? 'crew' : 'solo');

export function dailyOn(h: HopperProfile | undefined, date: string, board: DailyBoard): DailyRun | null {
  return h?.daily?.[board].find((d) => d.date === date) ?? null;
}

/**
 * Write a daily run down. The first try of the day is the one that counts, so a second is ignored
 * unless `same` says this is that first try, further on.
 */
export function noteDaily(h: HopperProfile, run: DailyRun, same = false): HopperProfile {
  const board = boardOf(run);
  const lists = h.daily ?? { solo: [], crew: [] };
  const had = lists[board].some((d) => d.date === run.date);
  if (!run.date || (had && !same)) return h;
  const list = [...lists[board].filter((d) => d.date !== run.date), run]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, DAILY_KEPT);
  return { ...h, daily: { ...lists, [board]: list } };
}

/** Two copies of a profile: every day once, the run that got further. */
export function mergeDaily(a: HopperProfile['daily'], b: HopperProfile['daily']): HopperProfile['daily'] {
  if (!a || !b) return a ?? b;
  const join = (x: DailyRun[], y: DailyRun[]) => {
    const by = new Map(x.map((d) => [d.date, d]));
    for (const d of y) if ((by.get(d.date)?.marks.length ?? -1) < d.marks.length) by.set(d.date, d);
    return [...by.values()].sort((p, q) => (p.date < q.date ? 1 : -1)).slice(0, DAILY_KEPT);
  };
  return { solo: join(a.solo, b.solo), crew: join(a.crew, b.crew) };
}

/** Days in a row with a daily run, counting back from today (or yesterday, if today's is still to play). */
export function dailyStreak(h: HopperProfile | undefined, today: string): number {
  const days = new Set([...(h?.daily?.solo ?? []), ...(h?.daily?.crew ?? [])].map((d) => d.date));
  const at = new Date(`${today}T00:00:00Z`);
  const key = () => at.toISOString().slice(0, 10);
  if (!days.has(key())) at.setUTCDate(at.getUTCDate() - 1);
  let n = 0;
  while (days.has(key())) {
    n++;
    at.setUTCDate(at.getUTCDate() - 1);
  }
  return n;
}

const SQUARES: Record<string, string> = {
  a: '⭐',
  u: '🟩',
  p: '🟦',
  o: '🟨',
  x: '🟥',
  B: '👑',
  X: '💀',
};
/** The run as rows of coloured squares, one row per planet. */
export function dailySquares(marks: string): string[] {
  const rows: string[] = [''];
  for (const m of marks) {
    rows[rows.length - 1] += SQUARES[m] ?? '⬜';
    if (m === 'B') rows.push('');
  }
  return rows.filter(Boolean);
}

/** What the Copy button puts on the clipboard: the squares give nothing away about the holes. */
export function dailyShare(run: DailyRun): string {
  const storm = STORMS[dailyStorm(run.date)];
  return [
    `⛳ Putt-Putt Planet Daily Run ${run.date}`,
    `${storm.icon} ${storm.name}${run.crew > 1 ? ` · crew of ${run.crew}` : ''}`,
    `${run.won ? '🏆' : '💔'} ${run.score.toLocaleString('en-US')} points · ${run.holes}/${DAILY_HOLES} holes`,
    ...dailySquares(run.marks),
  ].join('\n');
}
