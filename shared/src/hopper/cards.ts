/**
 * V2.0 Club Cards: a putt that breaks the rules. Everything about a card is in this file except
 * the physics itself, which Simulation applies (shoot, act and preStep).
 */
export const CARD_IDS = [
  'lob',
  'curve',
  'brake',
  'gust',
  'split',
  'called',
  'second',
  'beacon',
  'ghost',
  'skipper',
  'sticky',
  'heavy',
  'swap',
] as const;
export type CardId = (typeof CARD_IDS)[number];
/** The cards anyone can pick up on a run. The others belong to a crew role (roles.ts). */
export const POOL_CARDS: readonly CardId[] = [
  'lob',
  'curve',
  'brake',
  'gust',
  'split',
  'ghost',
  'skipper',
  'sticky',
  'heavy',
  'swap',
];
/** The ones worth having in a crew of this size: Swap takes two. */
export const poolFor = (crew: number): CardId[] => POOL_CARDS.filter((c) => c !== 'swap' || crew > 1);
/** Cards whose stronger version may be played twice on a hole for one spark. */
export const TWICE: readonly CardId[] = ['brake', 'sticky', 'swap'];

/** Picking up a card you already hold makes it stronger, once ("Lob+"). */
export const MAX_CARD_LEVEL = 2;
export interface HeldCard {
  card: CardId;
  level: number;
}
export const cardName = (c: CardId, level = 1): string => CARDS[c].name + (level > 1 ? '+' : '');

export interface CardDef {
  id: CardId;
  icon: string;
  name: string;
  desc: string;
  /** What the stronger version does (cards that can be picked up). */
  plus?: string;
  /**
   * `putt`: picked before the shot and part of it. `roll`: played while the ball is rolling.
   * `now`: played by itself, without a putt, also after you have holed out.
   */
  when: 'putt' | 'roll' | 'now';
}

export const CARDS: Record<CardId, CardDef> = {
  lob: {
    id: 'lob',
    icon: '🪽',
    name: 'Lob',
    desc: 'Fly over rails, water and machines.',
    plus: 'Flies higher and further.',
    when: 'putt',
  },
  curve: {
    id: 'curve',
    icon: '🪝',
    name: 'Curve',
    desc: 'Bend the putt left or right.',
    plus: 'Bends much harder.',
    when: 'putt',
  },
  brake: {
    id: 'brake',
    icon: '✋',
    name: 'Brake',
    desc: 'Stop your rolling ball dead.',
    plus: 'One spark is good for two brakes.',
    when: 'roll',
  },
  gust: {
    id: 'gust',
    icon: '💨',
    name: 'Gust',
    desc: 'Blow your rolling ball where you look.',
    plus: 'Blows for longer.',
    when: 'roll',
  },
  split: {
    id: 'split',
    icon: '🎳',
    name: 'Split',
    desc: 'Three balls. The best one counts.',
    plus: 'Five balls.',
    when: 'putt',
  },
  called: {
    id: 'called',
    icon: '🎯',
    name: 'Called Shot',
    desc: 'Hole this putt from 4 m or more: the team heals a heart.',
    when: 'putt',
  },
  second: {
    id: 'second',
    icon: '💗',
    name: 'Second Chance',
    desc: 'Take back anyone’s last putt, ball and stroke.',
    when: 'now',
  },
  beacon: {
    id: 'beacon',
    icon: '🧭',
    name: 'Beacon',
    desc: 'Everyone’s next putt curves towards the cup.',
    when: 'now',
  },
  ghost: {
    id: 'ghost',
    icon: '👻',
    name: 'Ghost',
    desc: 'Pass through moving machines for 2 seconds.',
    plus: 'Lasts 4 seconds.',
    when: 'putt',
  },
  skipper: {
    id: 'skipper',
    icon: '🪨',
    name: 'Skipper',
    desc: 'Skip off the water, or off thin air, once.',
    plus: 'Skips twice.',
    when: 'putt',
  },
  sticky: {
    id: 'sticky',
    icon: '🍯',
    name: 'Sticky',
    desc: 'Stick to the first wall you hit.',
    plus: 'One spark is good for two sticky putts.',
    when: 'putt',
  },
  heavy: {
    id: 'heavy',
    icon: '🏋️',
    name: 'Heavy',
    desc: 'Barge through machines. Bumpers, wind and magnets barely move you.',
    plus: 'Nothing slows you down.',
    when: 'putt',
  },
  swap: {
    id: 'swap',
    icon: '🔄',
    name: 'Swap',
    desc: 'Trade places with a teammate’s resting ball.',
    plus: 'One spark is good for two swaps.',
    when: 'now',
  },
};

/** A card played with a putt. `amount` is the Curve's bend: -1 (hard left) to 1 (hard right). */
export interface CardPlay {
  card: CardId;
  amount?: number;
  /** 2: the stronger version. The host fills this in from the player's hand. */
  level?: number;
}

export const LOB = {
  /** Share of the putt's speed that goes forwards. */
  forward: 0.62,
  /** Upward speed (m/s): a little even for a soft lob, more with power. */
  lift: 4.2,
  liftPower: 3.4,
  /** Share of the forward speed left after the first landing, so a lob can be aimed at a spot. */
  soft: 0.45,
  /** Lob+ */
  plus: { forward: 0.74, lift: 4.8 },
};

export const CURVE = {
  /** How fast a full bend turns the ball (radians per second), so a slowing ball hooks harder. */
  rate: 1.7,
  /** The most a putt can turn in all (radians). */
  most: 2.1,
  plus: { rate: 2.5, most: 3 },
};

export const GUST = {
  seconds: 0.4,
  plus: { seconds: 0.62 },
  /** Push along the wind (m/s²). */
  push: 17,
  /** How quickly it kills sideways speed (1/s), so the ball really goes where it is blown. */
  grip: 4,
};

/** Seconds a Ghost goes through machines for. */
export const GHOST = { seconds: 2, plus: 4 };
/** Skipper: how many skips, how high over the green it was putted from, and its least pace after. */
export const SKIP = { times: 1, plus: 2, lift: 0.75, most: 2.6, pace: 3 };
/** Heavy: what a machine leaves of its pace, and how much of a bumper, wind or magnet it feels. */
export const HEAVY = { keep: 0.65, feels: 0.15, through: 0.5, plus: { keep: 1, feels: 0 } };

/** How far each side ball of a Split sets off from the middle one (radians). */
export const SPLIT_ANGLE = 0.21;
export const splitAngles = (level = 1): number[] =>
  level > 1 ? [-SPLIT_ANGLE, SPLIT_ANGLE, -2 * SPLIT_ANGLE, 2 * SPLIT_ANGLE] : [-SPLIT_ANGLE, SPLIT_ANGLE];

/** A Called Shot counts from this far from the cup (metres). */
export const CALLED_FROM = 4;

/** Beacon: like the Homing Putts trinket combo, but stronger and from further away. */
export const BEACON = { turn: 2.2, range: 9 };

/** The extra balls of a Split are called after their owner: `lucas~1`, `lucas~2`. */
export const TWIN_MARK = '~';
export const isTwin = (ballId: string): boolean => ballId.includes(TWIN_MARK);
export const ownerOf = (ballId: string): string => ballId.split(TWIN_MARK)[0];
