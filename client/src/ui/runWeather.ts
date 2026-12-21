import {
  BREEZE,
  DAILY_HOLES,
  MAX_STORM,
  STORM,
  STORMS,
  dailyOn,
  dailyRunSeed,
  dailySquares,
  dailyStorm,
  dailyStreak,
  runWorlds,
  type DailyRun,
  type HopperProfile,
} from '@ppp/shared';
import { WORLD_LABEL } from './HopperHud';
import { h } from './dom';
import { icon } from './icons';

/** V2.0: how hard a run is and the run everyone shares for a day, for the Clubhouse and the lobby. */

const pays = (s: number): string => `${Math.round((STORM.dust(s) - 1) * 100)}%`.replace(/^(?=\d)/, '+');

/**
 * The storm levels on a barometer, with the chosen one's rules underneath.
 * @param open the hardest one that may be picked @param pick missing: only the host may choose
 */
export function stormPicker(level: number, open: number, pick?: (level: number) => void): HTMLElement {
  const now = STORMS[level];
  const older = Array.from({ length: Math.max(0, level - 1) }, (_, i) => STORMS[i + 1]);
  return h(
    'div',
    { class: 'storm-pick', style: `--at:${(level - BREEZE) / (MAX_STORM - BREEZE)}` },
    h(
      'div',
      { class: 'storm-dial', role: 'radiogroup', 'aria-label': 'Storm level' },
      ...Array.from({ length: MAX_STORM - BREEZE + 1 }, (_, i) => {
        const s = i + BREEZE;
        const shut = s > open;
        return h(
          'button',
          {
            class: `storm-stop ${s === level ? 'on' : ''} ${s < level ? 'past' : ''} ${shut ? 'shut' : ''}`,
            style: `--k:${i / (MAX_STORM - BREEZE)}`,
            role: 'radio',
            disabled: shut || !pick,
            'aria-checked': s === level ? 'true' : 'false',
            title: shut ? `${STORMS[s].name}: win ${STORMS[s - 1].name} to open it` : STORMS[s].name,
            onclick: () => pick?.(s),
          },
          h('span', {}, shut ? icon('lock', 15) : STORMS[s].icon),
          h('small', {}, s === BREEZE ? 'Easy' : String(s)),
        );
      }),
    ),
    h(
      'div',
      { class: 'storm-info' },
      h('b', {}, `${now.icon} ${now.name}`),
      h('span', { class: 'storm-rule' }, now.rule),
      level
        ? h(
            'span',
            { class: `storm-pays ${level > 0 ? '' : 'less'}` },
            icon('dust', 15),
            `${pays(level)} stardust`,
          )
        : null,
    ),
    older.length
      ? h(
          'div',
          { class: 'storm-also' },
          h('small', {}, 'And also'),
          ...older.map((s) => h('span', { title: s.name }, `${s.icon} ${s.rule}`)),
        )
      : null,
  );
}

/** A run's coloured squares, a row for each planet. */
export const squares = (run: Pick<DailyRun, 'marks'>): HTMLElement =>
  h('div', { class: 'dr-squares' }, ...dailySquares(run.marks).map((r) => h('span', {}, r)));

/** A finished Daily Run with its score, and a button that copies it without giving anything away. */
export function dailyReceipt(
  run: DailyRun,
  copy: (run: DailyRun) => void,
  first = true,
  /** Opens the world board (missing: this build has none). */
  board?: () => void,
): HTMLElement {
  return h(
    'div',
    { class: `dr-receipt ${run.won ? 'won' : ''}` },
    h(
      'div',
      { class: 'dr-score' },
      h('small', {}, first ? 'Your run today' : 'Practice run'),
      h('b', {}, run.score.toLocaleString('en-US')),
      h(
        'span',
        {},
        `${run.holes}/${DAILY_HOLES} holes · ${run.bosses} boss${run.bosses === 1 ? '' : 'es'}` +
          (run.under > 0 ? ` · ${run.under} under par` : ''),
      ),
    ),
    squares(run),
    h(
      'div',
      { class: 'dr-buttons' },
      h('button', { class: 'btn small dr-copy', onclick: () => copy(run) }, icon('link', 16), 'Copy result'),
      board && first
        ? h('button', { class: 'btn small', onclick: board }, icon('trophy', 16), 'World board')
        : null,
    ),
  );
}

/** The Clubhouse's Daily Run: today's planets and weather, how it went, and the last seven days. */
export function dailyRunCard(
  hp: HopperProfile,
  today: string,
  act: { play: () => void; copy: (run: DailyRun) => void; board?: () => void },
): HTMLElement {
  const run = dailyOn(hp, today, 'solo');
  const storm = STORMS[dailyStorm(today)];
  const streak = dailyStreak(hp, today);
  const day = new Date(`${today}T00:00:00Z`);
  const back = (n: number) => new Date(day.getTime() - n * 864e5).toISOString().slice(0, 10);
  const best = Math.max(1, ...(hp.daily?.solo ?? []).map((d) => d.score));
  return h(
    'section',
    { class: 'dr-card card2' },
    h(
      'div',
      { class: 'dr-day', 'aria-label': today },
      h('small', {}, day.toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' })),
      h('b', {}, String(day.getUTCDate())),
    ),
    h(
      'div',
      { class: 'dr-main' },
      h(
        'div',
        { class: 'dr-head' },
        h('h3', {}, 'Daily Run'),
        streak > 1 ? h('span', { class: 'dr-streak' }, `🔥 ${streak} days in a row`) : null,
      ),
      h(
        'p',
        {},
        'One run a day, the same planets, doors and cards for everyone. No upgrades, no keepsake. Your first try counts.',
      ),
      h(
        'div',
        { class: 'dr-way' },
        h('span', { class: 'dr-weather', title: storm.rule }, `${storm.icon} ${storm.name}`),
        ...runWorlds(dailyRunSeed(today)).map((w) => h('span', {}, WORLD_LABEL[w] ?? w)),
      ),
      h(
        'div',
        { class: 'dr-week', role: 'img', 'aria-label': 'Your last seven days' },
        ...[6, 5, 4, 3, 2, 1, 0].map((n) => {
          const d = dailyOn(hp, back(n), 'solo');
          return h(
            'i',
            {
              class: `${d ? (d.won ? 'won' : 'lost') : ''} ${n ? '' : 'today'}`,
              style: `--h:${d ? Math.max(0.12, d.score / best) : 0}`,
              title: `${back(n)}: ${d ? `${d.score} points` : 'not played'}`,
            },
            h(
              'small',
              {},
              new Date(day.getTime() - n * 864e5).toLocaleDateString(undefined, {
                timeZone: 'UTC',
                weekday: 'narrow',
              }),
            ),
          );
        }),
      ),
    ),
    h(
      'div',
      { class: 'dr-side' },
      run ? dailyReceipt(run, act.copy, true, act.board) : null,
      h(
        'button',
        { class: `btn big ${run ? '' : 'primary'}`, onclick: act.play },
        icon(run ? 'refresh' : 'play', 20),
        run ? 'Practise it again' : 'Play today’s run',
      ),
      !run && act.board
        ? h('button', { class: 'btn small', onclick: act.board }, icon('trophy', 16), 'World board')
        : null,
    ),
  );
}
