import * as THREE from 'three';
import { RULES, MODE_INFO, type CardId, type Course, type ScoreState } from '@ppp/shared';
import { h, clear, pulse, pinScore, scoreName, relScore, tweenNumber, esc } from './dom';
import type { SessionPlayer } from '../core/Session';
import { upward } from '../rendering/flip';
import { powerColor, type Palette } from '../rendering/AimView';
import { HopperHud } from './HopperHud';
import { pingClass, pingLabel } from './ping';
import { TrickMeter } from './trickMeter';

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/** Hole tips are written for mouse/keyboard; reword them on touch screens. */
export function touchify(text: string): string {
  if (!coarse) return text;
  return text
    .replace(/\s*\(or hold Space\)/g, '')
    .replace(/right-drag or Q\/E/g, 'a one-finger drag away from the ball')
    .replace(/Press R \(or ⛑ Rescue\)/g, 'Tap ⛑ Rescue');
}

export const EMOTES = ['👍', '😂', '😮', '😭', '🔥', '🎉', '👏', '😎'];

export interface HudCallbacks {
  onOverview(): void;
  onRescue(): void;
  onPause(): void;
  onNext(): void;
  onEmote(e: string): void;
  onChat(text: string): void;
  onVote(option: number, drop?: CardId): void;
  onReroll(): void;
  /** Rest-stop shop: buy a powerup or a Club Card / sell a trinket. */
  onShop(action: 'buy' | 'sell', item: string, drop?: CardId): void;
  /** Watch the next (1) or previous (-1) player still playing the hole. */
  onSpectate(dir: 1 | -1): void;
}

/** In-game HTML overlay: hole info, strokes, power meter, scoreboard, counters, messages. */
export class Hud {
  readonly root: HTMLElement;
  private readonly holeTitle: HTMLElement;
  private readonly holeMeta: HTMLElement;
  private readonly strokesEl: HTMLElement;
  private readonly pips: HTMLElement;
  private readonly board: HTMLElement;
  private readonly counters: Record<'coin' | 'gem' | 'golden' | 'crate', HTMLElement>;
  private readonly msg: HTMLElement;
  readonly tricks: TrickMeter;
  private readonly meter: HTMLElement;
  private readonly meterFill: HTMLElement;
  private readonly meterPct: HTMLElement;
  private readonly rescueBtn: HTMLButtonElement;
  private readonly tip: HTMLElement;
  private readonly turnBanner: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly chatLog: HTMLElement;
  private readonly chatInput: HTMLInputElement;
  private readonly labels = new Map<string, HTMLElement>();
  private readonly labelLayer: HTMLElement;
  private readonly wheel: HTMLElement;
  private readonly fullBoard: HTMLElement;
  private counts = { coin: 0, gem: 0, golden: 0, crate: 0 };
  palette: Palette = 'default';
  private msgTimer = 0;
  /** Planet Hopper run overlay (hopper mode only). */
  readonly hopper: HopperHud | null = null;

  constructor(
    parent: HTMLElement,
    private readonly course: Course,
    private readonly cb: HudCallbacks,
    private readonly online: boolean,
  ) {
    this.counters = {
      coin: h('b', {}, '0'),
      gem: h('b', {}, '0'),
      golden: h('b', {}, '0'),
      crate: h('b', {}, '0'),
    };
    this.holeTitle = h('div', { class: 'hole-title' });
    this.holeMeta = h('div', { class: 'hole-meta' });
    this.strokesEl = h('div', { class: 'strokes' }, '0');
    this.pips = h('div', { class: 'pips' });
    this.board = h('div', { class: 'board' });
    this.msg = h('div', { class: 'big-msg' });
    this.tricks = new TrickMeter();
    this.meterFill = h('div', { class: 'meter-fill' });
    this.meterPct = h('div', { class: 'meter-pct' });
    this.meter = h(
      'div',
      { class: 'meter hidden' },
      h(
        'div',
        { class: 'meter-track' },
        this.meterFill,
        ...[1, 2, 3, 4].map((i) => h('i', { style: `left:${i * 20}%` })),
      ),
      this.meterPct,
    );
    this.rescueBtn = h(
      'button',
      { class: 'btn hud-btn rescue hidden', title: 'Free reposition (R)', onclick: () => cb.onRescue() },
      '⛑ Rescue',
    );
    this.tip = h('div', { class: 'tip hidden' });
    this.turnBanner = h('div', { class: 'turn-banner hidden' });
    this.summary = h('div', { class: 'summary hidden' });
    this.chatLog = h('div', { class: 'chat-log' });
    this.chatInput = h('input', {
      class: 'chat-input hidden',
      maxlength: RULES.chatMaxLength,
      placeholder: 'Say something nice… (Enter)',
    });
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const t = this.chatInput.value.trim();
        if (t) cb.onChat(t);
        this.chatInput.value = '';
        this.toggleChat(false);
      } else if (e.key === 'Escape') this.toggleChat(false);
    });
    this.labelLayer = h('div', { class: 'labels' });
    this.wheel = h(
      'div',
      { class: 'emote-wheel hidden' },
      ...EMOTES.map((e, i) => {
        const a = (i / EMOTES.length) * Math.PI * 2 - Math.PI / 2;
        return h(
          'button',
          {
            class: 'emote',
            style: `transform: translate(${Math.cos(a) * 78}px, ${Math.sin(a) * 78}px)`,
            onclick: () => {
              cb.onEmote(e);
              this.toggleWheel(false);
            },
          },
          e,
        );
      }),
      h('div', { class: 'wheel-center' }, 'Emote'),
    );
    this.fullBoard = h('div', { class: 'full-board hidden' });
    this.spectateName = h('b', {}, '');
    this.spectatePrev = h(
      'button',
      { class: 'btn small', title: 'Previous player', onclick: () => cb.onSpectate(-1) },
      '◀',
    );
    this.spectateNext = h(
      'button',
      { class: 'btn small', title: 'Next player (F)', onclick: () => cb.onSpectate(1) },
      '▶',
    );
    this.spectateBar = h(
      'div',
      { class: 'spectate-bar hidden' },
      this.spectatePrev,
      h('span', {}, '👁 Watching ', this.spectateName),
      this.spectateNext,
    );

    this.root = h(
      'div',
      { class: 'hud' },
      this.labelLayer,
      h(
        'div',
        { class: 'hud-tl panel' },
        this.holeTitle,
        this.holeMeta,
        h('div', { class: 'stroke-row' }, h('span', { class: 'lbl' }, 'Strokes'), this.strokesEl),
        this.pips,
      ),
      h(
        'div',
        { class: 'hud-tr' },
        this.board,
        h(
          'div',
          { class: 'counters panel' },
          h('span', { class: 'ct coin', title: 'Coins this run' }, '🪙 ', this.counters.coin),
          h('span', { class: 'ct gem', title: 'Gems this run' }, '💎 ', this.counters.gem),
          h('span', { class: 'ct golden', title: 'Golden balls this run' }, '🏆 ', this.counters.golden),
          h('span', { class: 'ct crate', title: 'Crates this run' }, '🎁 ', this.counters.crate),
        ),
      ),
      this.turnBanner,
      this.spectateBar,
      this.msg,
      this.tricks.root,
      this.tip,
      this.meter,
      this.summary,
      this.fullBoard,
      this.wheel,
      h('div', { class: 'chat' }, this.chatLog, this.chatInput),
      h(
        'div',
        { class: 'hud-br' },
        this.rescueBtn,
        h(
          'button',
          { class: 'btn hud-btn b-overview', title: 'Overview camera (T)', onclick: () => cb.onOverview() },
          '🗺',
        ),
        h('button', { class: 'btn hud-btn', title: 'Emotes (G)', onclick: () => this.toggleWheel() }, '😀'),
        online
          ? h(
              'button',
              { class: 'btn hud-btn', title: 'Chat (Enter)', onclick: () => this.toggleChat() },
              '💬',
            )
          : null,
        h('button', { class: 'btn hud-btn b-pause', title: 'Pause (Esc)', onclick: () => cb.onPause() }, '⏸'),
      ),
    );
    parent.appendChild(this.root);
    if (course.id === 'hopper')
      this.hopper = new HopperHud(this.root, {
        vote: (i, drop) => cb.onVote(i, drop),
        reroll: () => cb.onReroll(),
        shop: (a, item, drop) => cb.onShop(a, item, drop),
      });
  }

  private readonly spectateBar: HTMLElement;
  private readonly spectateName: HTMLElement;
  private readonly spectatePrev: HTMLElement;
  private readonly spectateNext: HTMLElement;
  private spectateKey = '';
  private countersTimer = 0;

  /** The lobby's practice green: only names, chat, emotes and messages. */
  setPractice(): void {
    this.root.classList.add('practice');
  }

  /** In-world HUD styling; `signed`: the hole has a tee sign, so the top-left card can go. */
  setWorld(on: boolean, signed: boolean): void {
    this.root.classList.toggle('world', on);
    this.root.classList.toggle('signed', on && signed);
  }

  /** Who you're watching once you've finished the hole (null hides the bar). */
  setSpectate(name: string | null, canSwitch: boolean): void {
    const key = name === null ? '' : `${name}|${canSwitch}`;
    if (key === this.spectateKey) return;
    this.spectateKey = key;
    this.spectateBar.classList.toggle('hidden', name === null);
    this.spectateName.textContent = name ?? '';
    this.spectatePrev.classList.toggle('hidden', !canSwitch);
    this.spectateNext.classList.toggle('hidden', !canSwitch);
  }

  setHole(index: number, score: ScoreState): void {
    const hole = this.course.holes[index];
    this.holeTitle.textContent = `${hole?.name ?? 'Daily'}`;
    this.holeMeta.textContent =
      this.course.id === 'hopper'
        ? `Planet Hopper · Par ${hole.par}`
        : `${this.course.name} · Hole ${index + 1}/${this.course.holes.length} · Par ${hole.par}`;
    this.summary.classList.add('hidden');
    pulse(this.holeTitle.parentElement!, 'slide-in');
    this.updateScore(score, '');
    if (hole.tip) this.showTip(hole.tip);
    else this.tip.classList.add('hidden');
  }

  private introEl: HTMLElement | null = null;

  /** Hole intro card (name and par over the flyover); the rest of the HUD steps aside. */
  showIntro(
    kicker: string,
    name: string,
    par: number,
    skippable: boolean,
    look?: { cls: 'boss' | 'wrong'; colour: string; note: string },
  ): void {
    this.introEl?.remove();
    this.introEl = h(
      'div',
      { class: `hole-intro ${look?.cls ?? ''}`, style: look ? `--boss:${look.colour}` : '' },
      h('div', { class: 'hi-kicker' }, kicker),
      h('div', { class: 'hi-name' }, name),
      h('div', { class: 'hi-par' }, `Par ${par}`),
      look ? h('div', { class: 'hi-note' }, look.note) : null,
      skippable ? h('div', { class: 'hi-skip' }, coarse ? 'Tap to skip' : 'Press any key or click to skip') : null,
    );
    this.root.append(this.introEl);
    this.root.classList.toggle('in-intro', skippable);
    pulse(this.introEl, 'enter');
  }

  hideIntro(): void {
    this.root.classList.remove('in-intro');
    const el = this.introEl;
    if (!el) return;
    this.introEl = null;
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  }

  private bossEl: HTMLElement | null = null;
  private bossState = '';

  /** Boss holes: its name, and a lock for every one still on (null: no boss here). */
  setBoss(boss: { name: string; colour: string } | null): void {
    this.bossEl?.remove();
    this.bossEl = boss
      ? h(
          'div',
          { class: 'boss-bar', style: `--boss:${boss.colour}` },
          h('div', { class: 'bb-name' }, boss.name),
          h('div', { class: 'bb-locks' }),
          h('div', { class: 'bb-open' }, 'The cup is open!'),
        )
      : null;
    this.bossState = '';
    if (this.bossEl) this.root.append(this.bossEl);
  }

  /** @param locks one for each lock: still on? */
  updateBoss(locks: boolean[], beaten: boolean): void {
    if (!this.bossEl) return;
    const state = `${locks.map(Number).join('')}${beaten}`;
    if (state === this.bossState) return;
    const first = !this.bossState;
    this.bossState = state;
    const row = this.bossEl.querySelector('.bb-locks')!;
    clear(row as HTMLElement);
    for (const on of locks)
      row.append(h('i', { class: on ? 'on' : 'off', title: on ? 'Locked' : 'Broken' }));
    this.bossEl.classList.toggle('open', !locks.some(Boolean));
    this.bossEl.classList.toggle('beaten', beaten);
    this.bossEl.querySelector('.bb-open')!.textContent = beaten ? 'Beaten!' : 'The cup is open!';
    if (!first) pulse(this.bossEl, 'hit');
  }

  private pinsEl: HTMLElement | null = null;
  private pinsState = '';

  /**
   * Bowling holes: the ten pins as they stand, and which roll this is (null: no pins here).
   * @param down one for each pin, head pin first: is it down?
   */
  setPins(down: boolean[] | null, roll = 1, of = 2): void {
    const state = down ? `${down.map(Number).join('')}${roll}` : '';
    if (state === this.pinsState) return;
    const hit = !!down && this.pinsState !== '' && state.slice(0, 10) !== this.pinsState.slice(0, 10);
    this.pinsState = state;
    if (!down) {
      this.pinsEl?.remove();
      this.pinsEl = null;
      return;
    }
    if (!this.pinsEl) this.root.append((this.pinsEl = h('div', { class: 'pin-deck' })));
    clear(this.pinsEl);
    // As seen from the tee: the back row at the top, the head pin at the bottom.
    for (let row = 3; row >= 0; row--) {
      const first = (row * (row + 1)) / 2;
      this.pinsEl.append(
        h(
          'div',
          { class: 'pd-row' },
          ...Array.from({ length: row + 1 }, (_, i) => h('i', { class: down[first + i] ? 'off' : 'on' })),
        ),
      );
    }
    this.pinsEl.append(h('div', { class: 'pd-roll' }, roll > of ? 'Done' : `Roll ${roll} of ${of}`));
    if (hit) pulse(this.pinsEl, 'hit');
  }

  showTip(text: string): void {
    this.tip.textContent = `💡 ${touchify(text)}`;
    this.tip.classList.remove('hidden');
    pulse(this.tip, 'pop');
  }

  hideTip(): void {
    this.tip.classList.add('hidden');
  }

  updateScore(score: ScoreState, myEntrant: string, players: SessionPlayer[] = []): void {
    const hole = this.course.holes[score.holeIndex];
    if (!hole) return;
    const s = score.strokesThisHole[myEntrant] ?? 0;
    if (this.strokesEl.textContent !== String(s)) {
      this.strokesEl.textContent = String(s);
      pulse(this.strokesEl, 'pop');
    }
    const limit = score.hopper?.strokeLimit || hole.par + RULES.strokeLimitOverPar;
    clear(this.pips);
    for (let i = 0; i < limit; i++)
      this.pips.append(
        h('i', {
          class: `${i < s ? 'used' : ''} ${i === hole.par - 1 ? 'par' : ''}`,
          title: i === hole.par - 1 ? 'Par' : '',
        }),
      );

    // Mini scoreboard
    clear(this.board);
    if (score.entrants.length > 1 || score.mode === 'relay') {
      const nameOf = (e: string) => (e === 'team' ? 'Team' : (players.find((p) => p.id === e)?.name ?? '?'));
      const parSoFar = score.pars.slice(0, score.holeIndex).reduce((a, b) => a + b, 0);
      const rows = score.entrants.map((e) => {
        const total = (score.card[e] ?? [])
          .slice(0, score.holeIndex)
          .reduce<number>((a, b) => a + (b ?? 0), 0);
        const now = score.strokesThisHole[e] ?? 0;
        const turn =
          score.mode === 'relay' && score.turn ? players.find((p) => p.id === score.turn)?.name : null;
        const p = players.find((x) => x.id === e);
        return h(
          'div',
          { class: `row ${e === myEntrant ? 'me' : ''} ${p && !p.connected ? 'dc' : ''}` },
          h(
            'span',
            { class: 'nm' },
            nameOf(e),
            turn && e === 'team' ? h('small', {}, ` · ${turn}'s turn`) : null,
          ),
          h('span', { class: 'now' }, score.done[e] ? '✓' : String(now)),
          h('span', { class: 'tot' }, relScore(total, parSoFar)),
        );
      });
      if (score.mode === 'parallel') {
        const teamTotal = score.entrants.reduce(
          (a, e) =>
            a + (score.card[e] ?? []).slice(0, score.holeIndex).reduce<number>((x, y) => x + (y ?? 0), 0),
          0,
        );
        rows.push(
          h(
            'div',
            { class: 'row team' },
            h('span', { class: 'nm' }, 'Team'),
            h('span', { class: 'now' }, ''),
            h('span', { class: 'tot' }, relScore(teamTotal, parSoFar * score.entrants.length)),
          ),
        );
      }
      this.board.append(h('div', { class: 'panel' }, ...rows));
    }
    this.rescueBtn.classList.toggle('hidden', !score.rescue.includes(myEntrant));
    if (this.hopper && score.hopper) {
      this.holeMeta.textContent = `Planet Hopper · Par ${hole.par} · limit ${score.hopper.strokeLimit}`;
      this.hopper.update(score, players, myEntrant);
      if (score.hopper.choice) this.summary.classList.add('hidden');
    }
  }

  /** Full-card scoreboard (Tab). */
  showFullBoard(show: boolean, score?: ScoreState, players: SessionPlayer[] = []): void {
    this.fullBoard.classList.toggle('hidden', !show);
    if (!show || !score) return;
    clear(this.fullBoard);
    this.fullBoard.append(scorecard(this.course, score, players, this.online));
  }

  /** The Tab scoreboard is open (it is redrawn while open so pings stay live). */
  get fullBoardOpen(): boolean {
    return !this.fullBoard.classList.contains('hidden');
  }

  setMeter(visible: boolean, power: number): void {
    this.meter.classList.toggle('hidden', !visible);
    if (!visible) return;
    this.meterFill.style.width = `${power * 100}%`;
    this.meterFill.style.background = `#${powerColor(power, this.palette).getHexString()}`;
    this.meterPct.textContent = `${Math.round(power * 100)}%`;
  }

  message(text: string, kind: 'good' | 'bad' | 'info' | 'epic' = 'info', ms = 1600): void {
    this.msg.className = `big-msg ${kind}`;
    this.msg.textContent = text;
    this.msg.style.setProperty('--chars', `${text.length}`);
    pulse(this.msg, 'show');
    clearTimeout(this.msgTimer);
    this.msgTimer = window.setTimeout(() => this.msg.classList.remove('show'), ms);
  }

  private noteAt = 0;
  private readonly noteTimers = new Set<number>();

  /** Something the run has to say. Two at once take turns, so neither covers the other. */
  note(text: string, kind: 'good' | 'bad' | 'info' | 'epic'): void {
    const now = performance.now();
    const wait = Math.max(0, this.noteAt - now);
    this.noteAt = now + wait + 1250;
    if (!wait) return this.message(text, kind, 2600);
    const id = window.setTimeout(() => {
      this.noteTimers.delete(id);
      this.message(text, kind, 2200);
    }, wait);
    this.noteTimers.add(id);
  }

  turn(text: string, mine: boolean): void {
    this.turnBanner.textContent = text;
    this.turnBanner.className = `turn-banner ${mine ? 'mine' : ''}`;
    pulse(this.turnBanner, 'show');
  }

  hideTurn(): void {
    this.turnBanner.classList.add('hidden');
  }

  collect(kind: 'coin' | 'gem' | 'golden' | 'crate'): void {
    const el = this.counters[kind];
    const from = this.counts[kind];
    this.counts[kind]++;
    void tweenNumber(el, from, this.counts[kind], 300);
    pulse(el.parentElement!, 'pop');
    // In-world HUD: the pouch only shows for a moment after you pick something up.
    const pouch = el.parentElement!.parentElement!;
    pouch.classList.add('show');
    clearTimeout(this.countersTimer);
    this.countersTimer = window.setTimeout(() => pouch.classList.remove('show'), 3000);
  }

  setCounts(c: Partial<Record<'coin' | 'gem' | 'golden' | 'crate', number>>): void {
    for (const k of Object.keys(this.counters) as (keyof typeof this.counters)[]) {
      this.counts[k] = c[k] ?? 0;
      this.counters[k].textContent = String(this.counts[k]);
    }
  }

  holeSummary(score: ScoreState, myEntrant: string, players: SessionPlayer[], canAdvance: boolean): void {
    const hole = this.course.holes[score.holeIndex];
    const mine = score.card[myEntrant]?.[score.holeIndex];
    clear(this.summary);
    const last = !score.hopper && score.holeIndex + 1 >= this.course.holes.length;
    const hs = score.hopper;
    const rest = hs?.stages[hs.stage]?.kind === 'rest';
    const heartLine = (d: number) => (d > 0 ? `+${d} ❤` : d < 0 ? `${d} ❤` : '±0 ❤');
    this.summary.append(
      ...(
        [
          h(
            'div',
            { class: 'summary-title' },
            rest
              ? '🌿 Rested'
              : mine == null
                ? 'Hole complete'
                : hole.pins
                  ? pinScore(10 - (score.pins?.[myEntrant]?.length ?? 0), mine)
                  : scoreName(mine, hole.par),
          ),
          hs?.lastDelta && !rest
            ? h(
                'div',
                { class: `summary-hearts ${hs.lastDelta.net < 0 ? 'bad' : hs.lastDelta.net > 0 ? 'good' : ''}` },
                `Team ${heartLine(hs.lastDelta.net)} · ${hs.hearts}/${hs.maxHearts} hearts left`,
              )
            : null,
          h(
            'div',
            { class: 'summary-sub' },
            `${hole.name} · Par ${hole.par}${mine != null ? ` · ${mine} stroke${mine === 1 ? '' : 's'}` : ''}`,
          ),
          score.entrants.length > 1
            ? h(
                'div',
                { class: 'summary-rows' },
                ...score.entrants.map((e) => {
                  const n = e === 'team' ? 'Team' : (players.find((p) => p.id === e)?.name ?? '?');
                  const v = score.card[e]?.[score.holeIndex];
                  return h(
                    'div',
                    { class: 'row' },
                    h('span', {}, n),
                    h(
                      'b',
                      {},
                      v == null ? '-' : `${v} (${relScore(v, hole.par)})`,
                      hs?.lastDelta && !rest ? ` · ${heartLine(hs.lastDelta.by[e] ?? 0)}` : '',
                    ),
                  );
                }),
              )
            : null,
          canAdvance
            ? h(
                'button',
                { class: 'btn primary', onclick: () => this.cb.onNext() },
                hs ? 'Continue ▶' : last ? 'Finish course ▶' : 'Next hole ▶',
              )
            : h('div', { class: 'summary-wait' }, hs ? 'Continuing…' : last ? 'Finishing…' : 'Next hole starting…'),
        ] as (HTMLElement | null)[]
      ).filter((x): x is HTMLElement => x !== null),
    );
    this.summary.classList.remove('hidden');
    pulse(this.summary, 'pop');
  }

  hideSummary(): void {
    this.summary.classList.add('hidden');
  }

  toggleChat(force?: boolean): void {
    if (!this.online) return;
    const show = force ?? this.chatInput.classList.contains('hidden');
    this.chatInput.classList.toggle('hidden', !show);
    if (show) this.chatInput.focus();
    else this.chatInput.blur();
  }

  toggleWheel(force?: boolean): void {
    const show = force ?? this.wheel.classList.contains('hidden');
    this.wheel.classList.toggle('hidden', !show);
  }

  chat(name: string, text: string): void {
    const line = h('div', { class: 'chat-line', html: `<b>${esc(name)}:</b> ${esc(text)}` });
    this.chatLog.append(line);
    while (this.chatLog.children.length > 6) this.chatLog.firstChild!.remove();
    setTimeout(() => line.classList.add('fade'), 8000);
  }

  feed(text: string): void {
    const line = h('div', { class: 'chat-line sys' }, text);
    this.chatLog.append(line);
    while (this.chatLog.children.length > 6) this.chatLog.firstChild!.remove();
    setTimeout(() => line.classList.add('fade'), 5000);
  }

  /** Floating label (name / emote bubble) above a 3D point. */
  label(
    id: string,
    text: string,
    world: THREE.Vector3 | null,
    camera: THREE.Camera,
    cls = 'name-label',
  ): void {
    let el = this.labels.get(id);
    if (!world) {
      el?.classList.add('hidden');
      return;
    }
    if (!el) {
      el = h('div', { class: cls });
      this.labels.set(id, el);
      this.labelLayer.append(el);
    }
    if (el.textContent !== text) el.textContent = text;
    const p = world.clone().project(camera);
    const visible = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1;
    el.classList.toggle('hidden', !visible);
    el.style.transform = `translate(-50%, -100%) translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y * upward()) / 2) * innerHeight}px)`;
  }

  removeLabel(id: string): void {
    this.labels.get(id)?.remove();
    this.labels.delete(id);
  }

  dispose(): void {
    this.noteTimers.forEach((t) => clearTimeout(t));
    this.hopper?.dispose();
    this.root.remove();
  }
}

/** Full scorecard table, shared by the HUD (Tab) and the results screen. */
export function scorecard(course: Course, score: ScoreState, players: SessionPlayer[], online = false): HTMLElement {
  const nameOf = (e: string) => (e === 'team' ? 'Team' : (players.find((p) => p.id === e)?.name ?? '?'));
  /** Online only: each player's ping (a relay team's players are listed under the table). */
  const pingCell = (e: string) => {
    const p = players.find((x) => x.id === e);
    const label = p ? pingLabel(p, online) : null;
    return h('td', { class: `ping ${p ? pingClass(p) : ''}` }, label ?? '—');
  };
  const head = h(
    'tr',
    {},
    h('th', {}, 'Hole'),
    ...course.holes.map((_, i) => h('th', { class: i === score.holeIndex ? 'cur' : '' }, String(i + 1))),
    h('th', {}, 'Total'),
    online ? h('th', { class: 'ping' }, 'Ping') : null,
  );
  const pars = h(
    'tr',
    { class: 'par' },
    h('td', {}, 'Par'),
    ...score.pars.map((p) => h('td', {}, String(p))),
    h('td', {}, String(score.pars.reduce((a, b) => a + b, 0))),
    online ? h('td', {}) : null,
  );
  const rows = score.entrants.map((e) => {
    const card = score.card[e] ?? [];
    const total = card.reduce<number>((a, b) => a + (b ?? 0), 0);
    const parPlayed = card.reduce<number>((a, b, i) => a + (b == null ? 0 : score.pars[i]), 0);
    return h(
      'tr',
      {},
      h('td', { class: 'nm' }, nameOf(e)),
      ...card.map((v, i) => {
        const cls =
          v == null
            ? ''
            : v === 1
              ? 'ace'
              : v < score.pars[i]
                ? 'under'
                : v > score.pars[i]
                  ? 'over'
                  : 'even';
        const far = v != null && Math.abs(v - score.pars[i]) >= 2 ? ' far' : '';
        return h('td', { class: cls + far }, v == null ? '·' : h('span', {}, String(v)));
      }),
        h('td', { class: 'tot' }, `${total} (${relScore(total, parPlayed)})`),
      online ? pingCell(e) : null,
    );
  });
  return h(
    'div',
    { class: 'scorecard panel' },
    h('div', { class: 'sc-title' }, `${course.name} — ${MODE_INFO[score.mode].label}`),
    h('table', {}, head, pars, ...rows),
    online && score.entrants.includes('team')
      ? h(
          'div',
          { class: 'sc-pings' },
          ...players.map((p) =>
            h('span', { class: `ping ${pingClass(p)}` }, `${p.name} ${pingLabel(p, true) ?? '—'}`),
          ),
        )
      : null,
  );
}
