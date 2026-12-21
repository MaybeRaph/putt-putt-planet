/**
 * V2.0 Club Cards: a putt that breaks the rules. Everything about a card is in this file except
 * the physics itself, which Simulation applies (shoot, act and preStep).
 */
export const CARD_IDS = ['lob', 'curve', 'brake', 'gust', 'split'] as const;
export type CardId = (typeof CARD_IDS)[number];

export interface CardDef {
  id: CardId;
  icon: string;
  name: string;
  desc: string;
  /** `putt`: picked before the shot and part of it. `roll`: played while the ball is rolling. */
  when: 'putt' | 'roll';
}

export const CARDS: Record<CardId, CardDef> = {
  lob: { id: 'lob', icon: '🪽', name: 'Lob', desc: 'Fly over rails, water and machines.', when: 'putt' },
  curve: { id: 'curve', icon: '🪝', name: 'Curve', desc: 'Bend the putt left or right.', when: 'putt' },
  brake: { id: 'brake', icon: '✋', name: 'Brake', desc: 'Press again to stop dead.', when: 'roll' },
  gust: {
    id: 'gust',
    icon: '💨',
    name: 'Gust',
    desc: 'Press again to blow it where you look.',
    when: 'roll',
  },
  split: { id: 'split', icon: '🎳', name: 'Split', desc: 'Three balls. The best one counts.', when: 'putt' },
};

/** A card played with a putt. `amount` is the Curve's bend: -1 (hard left) to 1 (hard right). */
export interface CardPlay {
  card: CardId;
  amount?: number;
}

export const LOB = {
  /** Share of the putt's speed that goes forwards. */
  forward: 0.62,
  /** Upward speed (m/s): a little even for a soft lob, more with power. */
  lift: 4.2,
  liftPower: 3.4,
  /** Share of the forward speed left after the first landing, so a lob can be aimed at a spot. */
  soft: 0.45,
};

export const CURVE = {
  /** How fast a full bend turns the ball (radians per second), so a slowing ball hooks harder. */
  rate: 1.7,
  /** The most a putt can turn in all (radians). */
  most: 2.1,
};

export const GUST = {
  seconds: 0.4,
  /** Push along the wind (m/s²). */
  push: 17,
  /** How quickly it kills sideways speed (1/s), so the ball really goes where it is blown. */
  grip: 4,
};

/** How far each side ball of a Split sets off from the middle one (radians). */
export const SPLIT_ANGLE = 0.21;

/** The extra balls of a Split are called after their owner: `lucas~1`, `lucas~2`. */
export const TWIN_MARK = '~';
export const isTwin = (ballId: string): boolean => ballId.includes(TWIN_MARK);
export const ownerOf = (ballId: string): string => ballId.split(TWIN_MARK)[0];
