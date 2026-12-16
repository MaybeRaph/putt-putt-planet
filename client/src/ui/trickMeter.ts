import { trickCoins, trickTier, type Combo, type Trick } from '@ppp/shared';
import { audio } from '../audio/Audio';
import { h, clear } from './dom';
import { icon } from './icons';

export const TRICK_WORDS = ['Nice', 'Sweet', 'Wild', 'Legendary'];
/** Links shown as dots; the score keeps counting past this. */
const MAX_DOTS = 10;

/**
 * The on-screen combo for my current putt: one slim pill at the side of the screen with the
 * latest trick and the running score, and a dot for each link. It cashes in if the ball drops
 * and quietly fades if it doesn't.
 */
export class TrickMeter {
  readonly root: HTMLElement;
  private pill = h('div', { class: 'trick-pill' });
  private dots = h('div', { class: 'trick-dots' });
  private note = h('div', { class: 'trick-note' });
  private count = 0;
  private timer = 0;

  constructor() {
    this.root = h('div', { class: 'trick-meter', 'aria-live': 'polite' }, this.pill, this.dots, this.note);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.count = 0;
    clear(this.pill);
    clear(this.dots);
    this.note.textContent = '';
    this.root.className = 'trick-meter';
  }

  add(trick: Trick, combo: Combo): void {
    this.link(trick);
    audio.trick(this.count - 1);
    clear(this.pill);
    this.pill.append(h('span', { class: 'trick-name' }, trick.name), h('b', {}, String(combo.score)));
    if (combo.multiplier > 1) this.pill.append(h('small', {}, `×${combo.multiplier}`));
    this.root.classList.add('live');
  }

  /** The ball dropped. `paid` is false with a host that doesn't score tricks (no coins to show). */
  cash(extra: readonly Trick[], combo: Combo, score: number, paid: boolean): void {
    for (const t of extra) this.link(t);
    const tier = trickTier(score);
    clear(this.pill);
    this.pill.append(h('span', { class: 'trick-name' }, TRICK_WORDS[tier]), h('b', {}, String(score)));
    if (paid)
      this.pill.append(h('span', { class: 'trick-coins' }, icon('coin', 14), `+${trickCoins(score)}`));
    // Only the finishing touches are spelled out; the rest were seen as they happened.
    this.note.textContent = extra.map((t) => t.name).join(' · ');
    this.root.className = `trick-meter live cashed tier-${tier}`;
    audio.trickCash(tier);
    this.hideAfter(tier >= 2 ? 5000 : 3000);
  }

  /** The ball stopped short (or went for a swim): the combo is lost. */
  drop(): void {
    if (!this.count) return;
    this.root.classList.add('dropped');
    this.hideAfter(500);
  }

  private link(trick: Trick): void {
    this.count++;
    if (this.dots.children.length < MAX_DOTS) this.dots.append(h('i', { class: trick.kind }));
  }

  private hideAfter(ms: number): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.clear(), ms);
  }
}
