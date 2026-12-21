import { CARDS, type CardId } from '@ppp/shared';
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
};

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export interface HandState {
  cards: CardId[];
  picked: CardId | null;
  /** The Curve's bend, -1 to 1. */
  bend: number;
  /** My ball is rolling. */
  rolling: boolean;
  /** A card has been played on this putt. */
  used: boolean;
}

/** The Club Cards in your hand, along the bottom of the screen. */
export class CardHand {
  readonly root: HTMLElement;
  private readonly row = h('div', { class: 'ch-row' });
  private readonly say = h('div', { class: 'ch-say' });
  /** The big "now!" while a Brake or Gust is ready to go. */
  private readonly now = h('div', { class: 'ch-now hidden' });
  private readonly lab: HTMLElement | null = null;
  private readonly slider: HTMLInputElement;
  private readonly bendRow: HTMLElement;
  private key = '';

  constructor(
    parent: HTMLElement,
    private readonly cb: { pick(id: CardId): void; bend(v: number): void },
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
    this.root = h('div', { class: 'card-hand' }, this.say, this.bendRow, this.row);
    parent.append(this.root, this.now);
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

  update(s: HandState): void {
    const key = JSON.stringify(s);
    if (key === this.key) return;
    this.key = key;
    clear(this.row);
    s.cards.forEach((id, i) => {
      const def = CARDS[id];
      const on = s.picked === id;
      // While the ball rolls only the cards made for that can still be played.
      const off = s.rolling && (s.used || def.when === 'putt');
      this.row.append(
        h(
          'button',
          {
            class: `putt-card c-${id}${on ? ' on' : ''}${off ? ' off' : ''}`,
            style: `--tilt:${(i - (s.cards.length - 1) / 2) * 3}deg;--drop:${Math.abs(i - (s.cards.length - 1) / 2) ** 2 * 2.5}px`,
            title: def.desc,
            'aria-pressed': on ? 'true' : 'false',
            onclick: (e) => {
              // Space must stay the putt button, not press this card again.
              (e.currentTarget as HTMLElement).blur();
              this.cb.pick(id);
            },
          },
          coarse ? null : h('i', { class: 'pc-key' }, i + 1),
          h('span', {
            class: 'pc-art',
            html: `<svg viewBox="0 0 80 52" aria-hidden="true">${ART[id]}</svg>`,
          }),
          h('b', { class: 'pc-name' }, def.name),
        ),
      );
    });
    this.bendRow.classList.toggle('hidden', s.picked !== 'curve' || s.rolling);
    this.slider.value = String(s.bend);
    const ready = s.rolling && !s.used && !!s.picked && CARDS[s.picked].when === 'roll';
    const text = this.hint(s);
    this.say.textContent = text;
    this.say.classList.toggle('hidden', ready || !text);
    this.now.textContent = text;
    this.now.classList.toggle('hidden', !ready);
  }

  private hint(s: HandState): string {
    if (!s.picked) return s.rolling ? '' : coarse ? 'Tap a card, then putt' : 'Pick a card, then putt';
    const press = coarse ? 'Tap' : 'Click or press Space';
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
    }
  }

  dispose(): void {
    this.lab?.remove();
    this.now.remove();
    this.root.remove();
  }
}
