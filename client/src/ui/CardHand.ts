import { CARDS, cardName, type CardId, type HeldCard } from '@ppp/shared';
import { clear, h } from './dom';

/** What each card does, as a little drawing (80 x 52, ink lines on the card's colour). */
const BALL = (x: number, y: number, r = 5.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`;
const HEAD = (x: number, y: number, deg: number) =>
  `<path d="M-6 -5 L2 0 L-6 5" transform="translate(${x} ${y}) rotate(${deg})"/>`;
const ART: Record<CardId, string> = {
  lob: `<path d="M6 45 H74" opacity=".45"/><rect x="36" y="24" width="8" height="21" rx="2" fill="#fff"/>
    <path d="M16 34 C24 4 54 4 63 32" stroke-dasharray="5 6"/>${HEAD(63, 34, 74)}${BALL(13, 39)}`,
  curve: `<rect x="28" y="16" width="18" height="18" rx="4" fill="#fff"/>
    <path d="M14 38 C20 4 60 -2 66 34"/>${HEAD(66, 36, 84)}${BALL(13, 42)}`,
  brake: `<path d="M5 45 H75" opacity=".45"/><path d="M7 26 H25 M12 34 H27 M7 42 H25" opacity=".7"/>
    ${BALL(39, 35, 9)}<path d="M58 14 V44" stroke-width="7"/>`,
  gust: `<path d="M8 18 H48 C60 18 60 5 50 6 C44 7 45 13 49 13"/><path d="M8 29 H64 C76 29 75 42 65 41 C59 40 60 34 64 34"/>
    <path d="M8 40 H40 C49 40 49 50 41 49"/>`,
  split: `<path d="M20 26 L56 9 M20 26 H56 M20 26 L56 43" stroke-dasharray="5 6"/>
    ${BALL(13, 26, 6.5)}${BALL(65, 7)}${BALL(67, 26)}${BALL(65, 45)}`,
  called: `<circle cx="56" cy="26" r="19" fill="#fff"/><circle cx="56" cy="26" r="10"/>
    <circle cx="56" cy="26" r="2.4" fill="currentColor"/>
    <path d="M18 26 H45" stroke-dasharray="5 6"/>${BALL(11, 26, 6)}`,
  second: `<path d="M60 36 C66 12 36 2 22 20"/>${HEAD(21, 22, 128)}
    <path d="M12 45 H68" opacity=".45"/>${BALL(20, 38)}<circle cx="60" cy="39" r="5.5" stroke-dasharray="3 4"/>`,
  beacon: `<path d="M57 44 V9 L73 15 L57 21" fill="#fff"/><path d="M46 45 H69"/>
    <path d="M45 11 L37 7 M43 21 H34 M46 31 L39 36" opacity=".8"/>
    <path d="M13 38 C22 24 34 48 47 42" stroke-dasharray="5 6"/>${BALL(11, 39)}`,
  ghost: `<path d="M40 6 V46" stroke-width="9"/><path d="M40 26 m-9 0 h18" stroke-width="9"/>
    <path d="M24 40 V24 a9 9 0 0 1 18 0 V40 l-4.5 -4 l-4.5 4 l-4.5 -4 Z" fill="#fff" fill-opacity=".85"/>
    <path d="M30 25 v1 M36.5 25 v1" stroke-width="4"/><path d="M52 30 H70" stroke-dasharray="4 6"/>${HEAD(71, 30, 0)}`,
  skipper: `<path d="M4 40 q6 -5 12 0 t12 0 t12 0 t12 0 t12 0 t12 0"/><path d="M10 47 h60" opacity=".45"/>
    <path d="M10 20 Q22 14 30 33 Q42 4 55 33" stroke-dasharray="5 6"/><path d="M55 33 Q60 18 68 14"/>${HEAD(69, 13, -34)}${BALL(10, 18)}`,
  sticky: `<path d="M58 6 V46" stroke-width="8"/><path d="M8 26 H30" stroke-dasharray="5 6"/>
    <path d="M53 16 C44 16 46 22 40 21 C30 20 30 33 40 32 C45 32 45 37 53 37" fill="#fff" fill-opacity=".6"/>${BALL(43, 26.5, 7.5)}`,
  heavy: `<path d="M6 45 H74" opacity=".45"/><circle cx="30" cy="31" r="13" fill="#fff"/><path d="M25 22 a4 4 0 0 1 8 0"/>
    <path d="M54 12 L60 20 M62 38 L70 44 M56 28 H72"/><path d="M49 8 L46 22 L54 27 L47 44"/>`,
  swap: `<path d="M20 20 C28 4 52 4 60 18"/>${HEAD(61, 20, 62)}<path d="M60 34 C52 50 28 50 20 36"/>${HEAD(19, 34, 242)}
    ${BALL(13, 28, 7)}${BALL(67, 26, 7)}`,
};

export const cardArt = (id: CardId, cls = ''): HTMLElement =>
  h('span', {
    class: `pc-art c-${id} ${cls}`,
    html: `<svg viewBox="0 0 80 52" aria-hidden="true">${ART[id]}</svg>`,
  });

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/** Set once you have played a card in a run: you know how it works now. */
const KNOWS = 'ppp.playedCard';

export interface HandState {
  cards: HeldCard[];
  picked: CardId | null;
  /** The Curve's bend, -1 to 1. */
  bend: number;
  /** My ball is rolling. */
  rolling: boolean;
  /** I have finished this hole. */
  done: boolean;
  /** A card has been played on this putt. */
  used: boolean;
  /** Cards I may still play on this hole (null: as many as I like). */
  sparks: number | null;
  /** How many the hole started with. */
  most: number;
  /** Cards in my hand I can't play right now, whatever they are for. */
  blocked: CardId[];
  /** Second Chance: whose last putt can be taken back, and which one it is set to. */
  targets: { id: string; name: string }[];
  target: string | null;
}

/** The Club Cards in your hand, along the bottom of the screen. */
export class CardHand {
  readonly root: HTMLElement;
  private readonly row = h('div', { class: 'ch-row' });
  private readonly sparks = h('div', { class: 'ch-sparks' });
  private readonly say = h('div', { class: 'ch-say' });
  /** The big "now!" while a Brake or Gust is ready to go. */
  private readonly now = h('div', { class: 'ch-now hidden' });
  private readonly targets = h('div', { class: 'ch-targets' });
  private readonly lab: HTMLElement | null = null;
  private readonly slider: HTMLInputElement;
  private readonly bendRow: HTMLElement;
  private key = '';
  private knows = false;

  constructor(
    parent: HTMLElement,
    private readonly cb: { pick(id: CardId): void; bend(v: number): void; target(id: string): void },
    lab?: { go(by: number): void; again(): void },
  ) {
    this.slider = h('input', {
      type: 'range',
      min: '-1',
      max: '1',
      step: '0.05',
      'aria-label': 'Bend',
      oninput: () => this.cb.bend(Number(this.slider.value)),
      // The arrow keys keep turning your aim, not the slider.
      onchange: () => this.slider.blur(),
    });
    this.bendRow = h('div', { class: 'ch-bend' }, h('b', {}, 'Left'), this.slider, h('b', {}, 'Right'));
    this.root = h(
      'div',
      { class: 'card-hand' },
      this.say,
      this.bendRow,
      this.targets,
      h('div', { class: 'ch-deck' }, this.sparks, this.row),
    );
    parent.append(this.root, this.now);
    try {
      this.knows = !!localStorage.getItem(KNOWS);
    } catch {
      /* no storage: the hint just comes back next time */
    }
    if (lab) {
      this.lab = h(
        'div',
        { class: 'ch-lab' },
        h('button', { class: 'btn small', onclick: () => lab.go(-1) }, '◀ Hole'),
        h(
          'button',
          { class: 'btn small', onclick: () => lab.again() },
          coarse ? 'Back to tee' : 'Back to tee (R)',
        ),
        h('button', { class: 'btn small', onclick: () => lab.go(1) }, 'Hole ▶'),
      );
      parent.append(this.lab);
    }
  }

  /** A card has been played in a run: no more explaining. */
  learned(): void {
    this.knows = true;
    try {
      localStorage.setItem(KNOWS, '1');
    } catch {
      /* fine */
    }
  }

  update(s: HandState): void {
    const key = JSON.stringify([s, this.knows]);
    if (key === this.key) return;
    this.key = key;
    this.root.classList.toggle('hidden', !s.cards.length);
    clear(this.row);
    // A big hand (the Card Green's) lies flatter, so the outer cards stay on the screen.
    const half = (s.cards.length - 1) / 2;
    const tilt = Math.min(3, 7 / Math.max(1, half));
    const drop = Math.min(2.5, 9 / Math.max(1, half) ** 2);
    s.cards.forEach(({ card: id, level }, i) => {
      const side = i - half;
      const def = CARDS[id];
      const on = s.picked === id;
      // While the ball rolls only the cards made for that can still be played.
      const off = isOff(id, s);
      this.row.append(
        h(
          'button',
          {
            class: `putt-card c-${id}${on ? ' on' : ''}${off ? ' off' : ''}${level > 1 ? ' plus' : ''}`,
            style: `--tilt:${side * tilt}deg;--drop:${side ** 2 * drop}px`,
            title: `${def.desc}${level > 1 && def.plus ? ` ${def.plus}` : ''}`,
            'aria-pressed': on ? 'true' : 'false',
            onclick: (e) => {
              // Space must stay the putt button, not press this card again.
              (e.currentTarget as HTMLElement).blur();
              this.cb.pick(id);
            },
          },
          coarse ? null : h('i', { class: 'pc-key' }, i + 1),
          cardArt(id),
          h('b', { class: 'pc-name' }, cardName(id, level)),
        ),
      );
    });
    clear(this.sparks);
    this.sparks.classList.toggle('hidden', s.sparks === null);
    if (s.sparks !== null) {
      const left = s.sparks;
      this.sparks.title = `${left} of ${s.most} card${s.most === 1 ? '' : 's'} left to play on this hole`;
      for (let i = 0; i < Math.max(s.most, left); i++)
        this.sparks.append(
          h('span', {
            class: i < left ? 'on' : '',
            html: '<svg viewBox="0 0 20 28" aria-hidden="true"><path d="M12 2 L3 16 H9 L7 26 L17 11 H11 Z"/></svg>',
          }),
        );
    }
    this.bendRow.classList.toggle('hidden', s.picked !== 'curve' || s.rolling);
    this.slider.value = String(s.bend);
    this.targets.classList.toggle(
      'hidden',
      (s.picked !== 'second' && s.picked !== 'swap') || s.targets.length < 2,
    );
    clear(this.targets);
    for (const t of s.targets)
      this.targets.append(
        h(
          'button',
          {
            class: t.id === s.target ? 'on' : '',
            onclick: (e) => {
              (e.currentTarget as HTMLElement).blur();
              this.cb.target(t.id);
            },
          },
          t.name,
        ),
      );
    const ready =
      !!s.picked &&
      !isOff(s.picked, s) &&
      (CARDS[s.picked].when === 'now' || (s.rolling && CARDS[s.picked].when === 'roll'));
    const text = this.hint(s);
    this.say.textContent = text;
    this.say.classList.toggle('hidden', ready || !text);
    this.now.textContent = text;
    this.now.classList.toggle('hidden', !ready || !text);
  }

  private hint(s: HandState): string {
    if (!s.picked) {
      if (s.rolling || s.done) return '';
      if (s.sparks === null) return coarse ? 'Tap a card, then putt' : 'Pick a card, then putt';
      // In a run the hint goes away for good once you have played one.
      return this.knows || !s.sparks ? '' : `One card a hole: ${coarse ? 'tap' : 'pick'} one, then putt`;
    }
    const press = coarse ? 'Tap' : 'Click or press Space';
    if (s.picked === 'second') {
      const who = s.targets.find((t) => t.id === s.target);
      return who
        ? `${press} to take back ${who.name === 'You' ? 'your' : `${who.name}’s`} last putt`
        : 'Second Chance: no putt to take back yet';
    }
    if (s.picked === 'swap') {
      const who = s.targets.find((t) => t.id === s.target);
      return who ? `${press} to trade places with ${who.name}` : 'Swap: no teammate’s ball to trade with';
    }
    if (s.picked === 'beacon') return `${press} to light the Beacon`;
    if (s.rolling) {
      if (s.used) return '';
      if (s.picked === 'brake') return `${press} to stop!`;
      if (s.picked === 'gust') return `${press} to blow!`;
      return '';
    }
    switch (s.picked) {
      case 'curve':
        return coarse ? 'Curve: set the bend' : 'Curve: set the bend with A and D';
      case 'lob':
        return 'Lob: the ring shows where it lands';
      case 'split':
        return 'Split: the ball that gets furthest counts';
      case 'brake':
        return `Brake: putt, then ${press.toLowerCase()} to stop`;
      case 'gust':
        return `Gust: putt, look where it should go, then ${press.toLowerCase()}`;
      case 'called':
        return s.blocked.includes('called')
          ? 'Called Shot: too close, it counts from 4 m'
          : 'Called Shot: hole this putt for a heart';
      case 'ghost':
        return 'Ghost: straight through anything that moves';
      case 'skipper':
        return 'Skipper: over the edge it skips, and flies on';
      case 'sticky':
        return 'Sticky: it stays at the first wall it hits';
      case 'heavy':
        return 'Heavy: machines can’t stop it';
    }
  }

  dispose(): void {
    this.lab?.remove();
    this.now.remove();
    this.root.remove();
  }
}

/** A card that would do nothing if you played it now. */
function isOff(id: CardId, s: HandState): boolean {
  if (s.blocked.includes(id)) return true;
  if (CARDS[id].when === 'now') return false;
  return s.done || (s.rolling && (s.used || CARDS[id].when === 'putt'));
}
