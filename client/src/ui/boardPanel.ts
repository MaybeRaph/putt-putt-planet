import {
  DAILY_HOLES,
  NICK_MAX,
  STORMS,
  cleanNick,
  dailyStorm,
  type Board,
  type DailyBoard,
  type DailyRun,
} from '@ppp/shared';
import { boardTrouble, postRun, readBoard, savedNick } from '../net/worldBoard';
import { audio } from '../audio/Audio';
import { clear, h } from './dom';
import { icon } from './icons';

const MEDALS = ['🥇', '🥈', '🥉'];

/**
 * The Daily Run's world board for one day. A finished run is posted from here, under a nickname
 * typed for the board, and only when the player presses the button.
 */
export function boardPanel(
  date: string,
  runs: Record<DailyBoard, DailyRun | null>,
  close: () => void,
  start: DailyBoard = 'solo',
): HTMLElement {
  const list = h('div', { class: 'wb-list', role: 'list' });
  const foot = h('div', { class: 'wb-foot' });
  let board = start;
  let turn = 0;

  const tabs = (['solo', 'crew'] as const).map((b) =>
    h(
      'button',
      { class: 'chip2', onclick: () => void open(b) },
      icon(b === 'solo' ? 'flag' : 'people', 16),
      b === 'solo' ? 'Solo' : 'Crews',
    ),
  );
  const say = (...what: (Node | string)[]) => {
    clear(list);
    list.append(h('div', { class: 'wb-empty' }, ...what));
  };

  const show = (b: Board) => {
    clear(list);
    if (!b.top.length) say('Nobody is on today’s board yet. Be the first!');
    list.append(
      ...b.top.map((r, i) =>
        h(
          'div',
          { class: `wb-row ${r.you ? 'you' : ''}`, role: 'listitem' },
          h('span', { class: 'wb-place' }, MEDALS[i] ?? String(i + 1)),
          h('b', {}, r.name),
          r.crew > 1 ? h('small', {}, `crew of ${r.crew}`) : null,
          h('small', {}, `${r.won ? '🏆' : `${r.holes}/${DAILY_HOLES}`}`),
          h('span', { class: 'wb-score' }, r.score.toLocaleString('en-US')),
        ),
      ),
    );
    foots(b);
  };

  const foots = (b: Board) => {
    clear(foot);
    const run = runs[board];
    if (b.place !== null) {
      foot.append(h('p', {}, `You are ${b.place}${suffix(b.place)} of ${b.runs}.`));
      return;
    }
    if (!run?.marks) {
      foot.append(h('p', {}, 'Play today’s run to get on the board.'));
      return;
    }
    const name = h('input', {
      class: 'wb-name',
      type: 'text',
      maxlength: NICK_MAX,
      value: savedNick(),
      placeholder: 'Nickname',
      'aria-label': 'Nickname for the board',
      autocomplete: 'off',
      spellcheck: 'false',
      // Typing a name mustn't also steer the menu.
      onkeydown: (e: Event) => {
        e.stopPropagation();
        if ((e as KeyboardEvent).key === 'Enter') void post();
      },
    }) as HTMLInputElement;
    const trouble = h('p', { class: 'wb-trouble' });
    const send = h(
      'button',
      { class: 'btn primary', onclick: () => void post() },
      icon('trophy', 18),
      `Post ${run.score.toLocaleString('en-US')}`,
    ) as HTMLButtonElement;
    const post = async () => {
      const nick = cleanNick(name.value);
      if (!nick) {
        trouble.textContent = 'Pick a nickname with at least two letters';
        return;
      }
      send.disabled = true;
      try {
        const b = await postRun(run, board, nick);
        audio.fanfare(false);
        show(b);
      } catch (e) {
        trouble.textContent = boardTrouble(e);
        send.disabled = false;
      }
    };
    foot.append(
      h('div', { class: 'wb-post' }, name, send),
      h('small', {}, 'Everyone can see the nickname and score, so don’t use your real name.'),
      trouble,
    );
  };

  const open = async (b: DailyBoard) => {
    board = b;
    tabs.forEach((t, i) => t.classList.toggle('on', (i === 0) === (b === 'solo')));
    clear(foot);
    say(h('span', { class: 'spinner small' }), 'Loading…');
    const mine = ++turn;
    try {
      const got = await readBoard(date, b);
      if (mine === turn) show(got);
    } catch (e) {
      if (mine === turn) say(boardTrouble(e));
    }
  };
  void open(start);

  const storm = STORMS[dailyStorm(date)];
  return h(
    'div',
    { class: 'modal wb' },
    h('h2', {}, 'World board'),
    h('div', { class: 'wb-tabs' }, ...tabs, h('span', {}, `${date} · ${storm.icon} ${storm.name}`)),
    list,
    foot,
    h('button', { class: 'btn', onclick: close }, 'Close'),
  );
}

const suffix = (n: number): string =>
  n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
