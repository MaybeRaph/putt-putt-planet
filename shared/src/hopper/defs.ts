import { z } from 'zod';
import { CARD_IDS, MAX_CARD_LEVEL } from './cards';
import { WrongSchema } from '../schema';
import { ROLE_IDS } from './roles';

/**
 * Planet Hopper: a roguelike run through procedurally generated holes.
 *
 * - Hearts are the run's life (shared by the team). Over par costs hearts, under par earns them.
 * - Between holes the team picks a route at a fork: each route shows its reward and its omen.
 * - Trinkets are run-long perks; keepsakes let you start a run with one you have found before.
 * - Each sector ends in a boss hole, then a Wishing Green rest stop where you putt into the
 *   reward crate you want.
 * - Stardust is banked at the end of every run (won or lost) and spent in the Clubhouse.
 */

export const TRINKET_IDS = [
  'magnet',
  'glove',
  'moth',
  'feeder',
  'bank',
  'clover',
  'pouch',
  'ironheart',
  'shield',
  'socks',
  'overtime',
  'compass',
  // v1.12
  'piggy',
  'crown',
  'streak',
  'hourglass',
  'laser',
  'lucky',
  // v1.12 cursed trinkets: a big upside with a catch (one level only)
  'jitter',
  'glass',
  'greed',
  'lantern',
] as const;
export type TrinketId = (typeof TRINKET_IDS)[number];

export interface TrinketDef {
  id: TrinketId;
  icon: string;
  name: string;
  /** Level 1 description (what you get when you first pick it). */
  desc: string;
  /** What each level does, Lv1..Lv3 (picking a trinket you own levels it up during the run). */
  levels: [string, string, string];
  rare?: boolean;
  /** Cursed: a strong upside with a downside. One level only; sell it at a rest stop to lose it. */
  curse?: boolean;
}

/** Trinkets level up (within a run) by picking them again: Lv1 -> Lv3. */
export const MAX_TRINKET_LEVEL = 3;

const T = (
  id: TrinketId,
  icon: string,
  name: string,
  levels: [string, string, string],
  rare = false,
): TrinketDef => ({ id, icon, name, desc: levels[0], levels, ...(rare ? { rare } : {}) });

type CurseId = 'jitter' | 'glass' | 'greed' | 'lantern';
const BASE_TRINKETS: Record<Exclude<TrinketId, CurseId>, TrinketDef> = {
  magnet: T('magnet', '🧲', 'Magnet Cup', [
    'Cups are 35% wider and pull harder.',
    'Cups are 50% wider.',
    'Cups are 65% wider.',
  ]),
  glove: T('glove', '🥊', 'Power Glove', [
    'Shots hit 18% harder.',
    'Shots hit 26% harder.',
    'Shots hit 34% harder.',
  ]),
  moth: T('moth', '🦋', 'Mulligan Moth', [
    'Water and out-of-bounds cost no penalty stroke.',
    'No hazard penalties, and +2 stroke limit.',
    'No hazard penalties, and +4 stroke limit.',
  ]),
  feeder: T('feeder', '🐦', 'Birdie Feeder', [
    'Any under-par hole heals 1 extra heart.',
    'Any under-par hole heals 2 extra hearts.',
    'Any under-par hole heals 3 extra hearts.',
  ]),
  bank: T(
    'bank',
    '🎱',
    'Bank Shot Badge',
    [
      'Sink a putt off a wall: one stroke refunded.',
      'Sink a putt off a wall: two strokes refunded.',
      'Sink a putt off a wall: three strokes refunded.',
    ],
    true,
  ),
  clover: T(
    'clover',
    '🍀',
    'Gimme Clover',
    [
      'A ball that stops within 0.9 m of the cup drops in for free.',
      'Gimme range grows to 1.3 m.',
      'Gimme range grows to 1.7 m.',
    ],
    true,
  ),
  pouch: T('pouch', '✨', 'Stardust Pouch', [
    'Coins are worth double stardust.',
    'Coins are worth triple stardust.',
    'Coins are worth 4× stardust.',
  ]),
  ironheart: T('ironheart', '💗', 'Iron Heart', [
    '+2 max hearts and heal 2.',
    'Another +2 max hearts and heal 2.',
    'Another +2 max hearts and heal 2.',
  ]),
  shield: T(
    'shield',
    '🛡️',
    'Bogey Shield',
    [
      'The first heart the team would lose each hole is blocked.',
      'Blocks up to 2 lost hearts each hole.',
      'Blocks up to 3 lost hearts each hole.',
    ],
    true,
  ),
  socks: T('socks', '🧦', 'Grippy Socks', [
    'Sand traps and sticky patches dry up.',
    'No sand, and ice patches and conveyor belts switch off.',
    'No sand, ice or belts, and water edges get rails.',
  ]),
  overtime: T('overtime', '⏱️', 'Overtime', [
    '+3 stroke limit, and picking up costs 1 heart less.',
    '+5 stroke limit, and picking up costs 1 heart less.',
    '+7 stroke limit, and picking up costs 2 hearts less.',
  ]),
  compass: T('compass', '🧭', 'Storm Compass', [
    'Omens are gentler: half wind, smaller fog, milder curses.',
    'Omens are much gentler.',
    'Omens have no effect at all.',
  ]),
  // v1.12
  piggy: T('piggy', '🐷', 'Piggy Bank', [
    'Every coin is worth +1 shop coin.',
    'Every coin is worth +2 shop coins.',
    'Every coin is worth +3 shop coins.',
  ]),
  crown: T(
    'crown',
    '👑',
    'Boss Crown',
    [
      'Clearing a boss heals 1 heart and gives +10 stardust.',
      'Clearing a boss heals 2 hearts and gives +20 stardust.',
      'Clearing a boss heals 3 hearts and gives +30 stardust.',
    ],
    true,
  ),
  streak: T('streak', '🔥', 'Hot Streak', [
    'Two holes in a row at par or better heal 1 heart.',
    'The streak also pays +5 stardust.',
    'The streak heals 2 hearts and pays +5 stardust.',
  ]),
  hourglass: T('hourglass', '⌛', 'Hourglass', [
    'Rest stops heal 1 more heart.',
    'Rest stops heal 2 more hearts.',
    'Rest stops heal 3 more hearts.',
  ]),
  laser: T('laser', '🔦', 'Laser Sight', [
    'Your aim preview reaches further and shows an extra bounce.',
    'Even further, with two extra bounces.',
    'The longest preview, with three extra bounces.',
  ]),
  lucky: T(
    'lucky',
    '🎰',
    'Lucky Charm',
    ['Cases turn up 50% more often.', 'Cases turn up twice as often.', 'Cases turn up 2.5× as often.'],
    true,
  ),
};

const CURSE = (id: TrinketId, icon: string, name: string, desc: string): TrinketDef => ({
  id,
  icon,
  name,
  desc,
  levels: [desc, desc, desc],
  curse: true,
});

/** v1.12 cursed trinkets: a strong upside with a catch. */
export const CURSES: Record<CurseId, TrinketDef> = {
  jitter: CURSE('jitter', '🫨', 'Jittery Glove', '+30% power, but every putt has a slight wobble.'),
  glass: CURSE('glass', '🥂', 'Glass Cannon', 'Double stardust from everything, but −2 max hearts.'),
  greed: CURSE(
    'greed',
    '👺',
    'Greedy Gremlin',
    '+2 shop coins per coin, but a hole over par costs 1 more heart.',
  ),
  lantern: CURSE('lantern', '🏮', 'Haunted Lantern', 'Cups are 40% wider, but every hole is foggy.'),
};
export const TRINKETS: Record<TrinketId, TrinketDef> = { ...BASE_TRINKETS, ...CURSES };

/** Wobble of the Jittery Glove's putts: up to this many degrees either way. */
export const JITTER_DEGREES = 4;

export const isCurse = (t: TrinketId): boolean => !!TRINKETS[t].curse;
/** Highest level a trinket reaches (curses have one). */
export const maxLevelOf = (t: TrinketId): number => (isCurse(t) ? 1 : MAX_TRINKET_LEVEL);

/**
 * v1.12 combos: owning both trinkets of a pair unlocks an extra effect on top of theirs.
 */
export const COMBO_IDS = ['homing', 'steady', 'fortress', 'trickshot', 'jackpot', 'birdbath'] as const;
export type ComboId = (typeof COMBO_IDS)[number];
export interface ComboDef {
  id: ComboId;
  icon: string;
  name: string;
  needs: [TrinketId, TrinketId];
  desc: string;
}
export const COMBOS: Record<ComboId, ComboDef> = {
  homing: {
    id: 'homing',
    icon: '🌀',
    name: 'Homing Putts',
    needs: ['magnet', 'compass'],
    desc: 'Rolling balls curve gently towards the cup.',
  },
  steady: {
    id: 'steady',
    icon: '🎯',
    name: 'Steady Hands',
    needs: ['glove', 'laser'],
    desc: 'Wind no longer pushes your ball, and curses cannot wobble your putts.',
  },
  fortress: {
    id: 'fortress',
    icon: '🏰',
    name: 'Fortress',
    needs: ['shield', 'ironheart'],
    desc: '+2 max hearts, and the shield blocks one more heart each hole.',
  },
  trickshot: {
    id: 'trickshot',
    icon: '🎱',
    name: 'Trick Shot',
    needs: ['bank', 'clover'],
    desc: 'Sinking a putt off a wall heals 1 heart.',
  },
  jackpot: {
    id: 'jackpot',
    icon: '💰',
    name: 'Jackpot',
    needs: ['pouch', 'piggy'],
    desc: 'Coins are worth +1 stardust and +1 shop coin more.',
  },
  birdbath: {
    id: 'birdbath',
    icon: '🛁',
    name: 'Bird Bath',
    needs: ['feeder', 'streak'],
    desc: 'Every under-par hole also pays +4 stardust.',
  },
};

/** Combos a set of trinkets has unlocked. */
export function activeCombos(trinkets: readonly string[]): ComboId[] {
  return COMBO_IDS.filter((c) => COMBOS[c].needs.every((t) => trinkets.includes(t)));
}

/** v1.12 rest-stop shop: one-time powerups bought with the coins picked up this run. */
export const POWERUP_IDS = ['snack', 'bigcup', 'fairweather', 'strokes', 'bubble', 'dice'] as const;
export type PowerupId = (typeof POWERUP_IDS)[number];
export interface PowerupDef {
  id: PowerupId;
  icon: string;
  name: string;
  desc: string;
  price: number;
}
export const POWERUPS: Record<PowerupId, PowerupDef> = {
  snack: { id: 'snack', icon: '🍩', name: 'Heart Snack', desc: 'Heal 2 hearts right now.', price: 12 },
  bigcup: { id: 'bigcup', icon: '🕳️', name: 'Big Cup', desc: 'The next hole’s cup is 50% wider.', price: 10 },
  fairweather: {
    id: 'fairweather',
    icon: '🌤️',
    name: 'Fair Weather',
    desc: 'The next hole has no omen, whatever route you pick.',
    price: 8,
  },
  strokes: {
    id: 'strokes',
    icon: '⏱️',
    name: 'Extra Time',
    desc: '+3 stroke limit on the next hole.',
    price: 6,
  },
  bubble: {
    id: 'bubble',
    icon: '🫧',
    name: 'Bubble',
    desc: 'The next hole can’t cost any hearts.',
    price: 14,
  },
  dice: {
    id: 'dice',
    icon: '🎲',
    name: 'Lucky Die',
    desc: '+1 reroll for forks and trinket picks.',
    price: 9,
  },
};
/** Powerups that wait for the next golf hole (the rest apply when bought). */
export const NEXT_HOLE_POWERUPS: readonly PowerupId[] = ['bigcup', 'fairweather', 'strokes', 'bubble'];

/** V2.0: what a Club Card costs at the rest-stop shop, and how many are on sale. */
export const CARD_PRICE = 9;
export const CARDS_ON_SALE = 2;
/** The Club Cards a player can hold besides their role's own. */
export const MAX_PICKED_CARDS = 2;
/** Cards a player may play on a hole. */
export const sparksFor = (kind: StageKind): number => (kind === 'boss' ? 2 : 1);

/** Shop coins a trinket sells for, by its level (rares are worth more; a curse is just a riddance). */
export function sellPrice(t: TrinketId, level: number): number {
  if (isCurse(t)) return 2;
  return (TRINKETS[t].rare ? 10 : 6) * Math.max(1, level);
}

/**
 * v1.12 prestige: after the last boss the team may go round again, harder and richer. From v1.17
 * each lap is a real step up: full-depth holes from the first stage, faster and extra hazards
 * (see heat.ts), smaller cups, an omen on every golf hole and stricter scoring.
 *
 * v1.19: every lap is clearly harder than the one before, with no ceiling by lap 2 (players were
 * clearing four laps on stacked trinkets). Each lap also takes a max heart, heals shrink, and from
 * the second lap a boss must be beaten under par to stay level.
 */
export const PRESTIGE = {
  /** Extra difficulty steps per prestige loop (capped at the hardest generated holes). */
  depthPerLoop: 10,
  /** Cup shrinks by this much per loop, down to MIN_CUP. */
  cupPerLoop: 0.12,
  minCup: 0.5,
  /** All machinery runs this much faster per loop, up to maxSpeedUp. */
  speedPerLoop: 0.25,
  maxSpeedUp: 1,
  /** Extra moving hazards on a golf hole on the first loop (one more each loop, up to the max). */
  hazards: 2,
  maxHazards: 6,
  /** Strokes taken off the pick-up limit: one per loop, up to three (bosses at most two). */
  limitCut: (loop: number): number => Math.min(3, loop),
  bossLimitCut: (loop: number): number => Math.min(2, loop),
  /** A hole over par costs this many hearts more (one, two from the third loop); under par heals at most 1. */
  overParHearts: (loop: number): number => (loop <= 0 ? 0 : loop >= 3 ? 2 : 1),
  /** Most hearts one player's hole can cost on a prestige loop. */
  maxHoleLoss: 5,
  /** Picking up costs this many hearts more (from the second loop). */
  pickUpHearts: (loop: number): number => (loop >= 2 ? 1 : 0),
  /** Heals (rest stops, picnics, snacks, bosses, streaks) give this many hearts less. */
  healCut: (loop: number): number => (loop >= 4 ? 2 : loop >= 2 ? 1 : 0),
  /** Strokes a boss's par counts harder for every team (a par on a boss costs a heart). */
  bossPar: (loop: number): number => (loop >= 4 ? 2 : loop >= 2 ? 1 : 0),
  /** Max hearts lost each time the team goes round again. */
  heartTax: 1,
  /** Case chance multiplier per loop (1 + this × loop), capped at MAX_CASE_CHANCE. */
  casePerLoop: 0.5,
  maxCaseChance: 0.3,
  /** Rare trinket draft weight multiplier per loop. */
  rarePerLoop: 1,
  /** Extra shop coins per coin per loop. */
  coinPerLoop: 1,
  /** Extra stardust for a boss per loop. */
  bossDustPerLoop: 10,
  /** All stardust earned on a loop is worth this much more per loop (+25% on lap 1, +50% on lap 2...). */
  dustPerLoop: 0.25,
  /** Going round again pays this much stardust, and this many shop coins, times the new prestige. */
  bonusDust: 30,
  bonusCoins: 5,
  /** Trinkets the planets take when the team goes round again (whole trinkets, never curses). */
  sacrifice: (prestige: number): number => 1 + Math.ceil(prestige / 2),
} as const;

/** Prestige banners go up to this prestige (higher prestiges keep the top banner). */
export const MAX_BANNER = 10;

/** Level of a trinket in a list where each copy is one level (stage shaping lists). */
export function countLevel(list: readonly string[], t: TrinketId): number {
  return Math.min(MAX_TRINKET_LEVEL, list.filter((x) => x === t).length);
}

export const OMEN_IDS = ['gale', 'slick', 'heavy', 'tiny', 'fog', 'moon', 'fuse'] as const;
export type OmenId = (typeof OMEN_IDS)[number];

export const OMENS: Record<OmenId, { id: OmenId; icon: string; name: string; desc: string }> = {
  gale: { id: 'gale', icon: '🌬️', name: 'Gale', desc: 'A steady wind pushes rolling balls.' },
  slick: { id: 'slick', icon: '🧊', name: 'Slick Greens', desc: 'The whole green is frozen over.' },
  heavy: { id: 'heavy', icon: '🪨', name: 'Heavy Ball', desc: 'Shots hit 20% softer.' },
  tiny: { id: 'tiny', icon: '🕳️', name: 'Tiny Cup', desc: 'The cup shrinks by a quarter.' },
  fog: { id: 'fog', icon: '🌫️', name: 'Fog Bank', desc: 'You can barely see the cup.' },
  moon: { id: 'moon', icon: '🌙', name: 'Moon Gravity', desc: 'Low gravity: bumps and ramps launch you.' },
  fuse: { id: 'fuse', icon: '⏳', name: 'Short Fuse', desc: 'Stroke limit is par + 2.' },
};

export const REWARD_IDS = ['heal', 'dust', 'trinket', 'vitality', 'gamble', 'card'] as const;
export type RewardId = (typeof REWARD_IDS)[number];

export const REWARDS: Record<RewardId, { id: RewardId; icon: string; name: string; desc: string }> = {
  heal: { id: 'heal', icon: '❤️', name: 'Picnic', desc: 'Heal 2 hearts (1 solo, more for bigger teams).' },
  dust: { id: 'dust', icon: '✨', name: 'Stardust Cache', desc: '+12 stardust.' },
  trinket: { id: 'trinket', icon: '🎁', name: 'Trinket', desc: 'Choose 1 of 3 trinkets.' },
  vitality: { id: 'vitality', icon: '💖', name: 'Vitality', desc: '+1 max heart and heal 1.' },
  gamble: { id: 'gamble', icon: '🎲', name: 'Mystery Box', desc: 'Maybe a rare trinket… or 25 stardust.' },
  card: { id: 'card', icon: '🃏', name: 'Club Card', desc: 'Everyone picks 1 of 3 cards.' },
};

/** Permanent Clubhouse upgrades bought with stardust. */
export const UPGRADES = {
  vigor: { icon: '❤️', name: 'Hearty Breakfast', desc: '+1 starting heart per rank.', costs: [20, 45, 80] },
  secondwind: {
    icon: '🔥',
    name: 'Second Wind',
    desc: 'Once per run, get back up with 3 hearts (2 solo, more for bigger teams).',
    costs: [90],
  },
  dice: {
    icon: '🎲',
    name: 'Lucky Dice',
    desc: '+1 reroll per run for forks and trinket picks.',
    costs: [30, 70],
  },
  wide: { icon: '🃏', name: 'Wider Draft', desc: 'Trinket picks offer 4 choices.', costs: [60] },
  pockets: { icon: '💰', name: 'Deep Pockets', desc: '+25% stardust per rank.', costs: [40, 90] },
  cartographer: { icon: '🗺️', name: 'Cartographer', desc: 'Forks offer a third route.', costs: [110] },
} as const;
export type UpgradeId = keyof typeof UPGRADES;
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export const SECTORS = 4;
export const HOLES_PER_SECTOR = 3; // + 1 boss
export type StageKind = 'hole' | 'boss' | 'rest';

/** The run's fixed skeleton: 3 holes + boss per sector, a rest stop between sectors. */
export const SKELETON: { kind: StageKind; sector: number }[] = (() => {
  const out: { kind: StageKind; sector: number }[] = [];
  for (let s = 0; s < SECTORS; s++) {
    for (let i = 0; i < HOLES_PER_SECTOR; i++) out.push({ kind: 'hole', sector: s });
    out.push({ kind: 'boss', sector: s });
    if (s < SECTORS - 1) out.push({ kind: 'rest', sector: s });
  }
  return out;
})();
/** Golf stages (difficulty steps) in a full run. */
export const MAX_DEPTH = SKELETON.filter((s) => s.kind !== 'rest').length - 1;
/** Stage index -> prestige loop (0 = the first time round). */
export const loopOf = (index: number): number => Math.floor(index / SKELETON.length);
/** The skeleton slot of a stage index, prestige loops included. */
export const skeletonAt = (index: number) =>
  SKELETON[((index % SKELETON.length) + SKELETON.length) % SKELETON.length];

/** Depth (difficulty step) of a stage: golf stages before it. */
export function stageDepth(index: number): number {
  const pos = index % SKELETON.length;
  return SKELETON.slice(0, pos).filter((s) => s.kind !== 'rest').length;
}

const Trinket = z.enum(TRINKET_IDS);
const Omen = z.enum(OMEN_IDS);
const Reward = z.enum(REWARD_IDS);
const Powerup = z.enum(POWERUP_IDS);
const Card = z.enum(CARD_IDS);

/** Most stages a run can hold (about 20 prestige loops; nobody gets that far). */
export const MAX_STAGES = 400;

/** Everything needed to regenerate a stage's hole deterministically on every machine. */
export const StageSpecSchema = z.object({
  kind: z.enum(['hole', 'boss', 'rest']),
  sector: z.number().int().min(0).max(9),
  world: z.string().max(20),
  depth: z.number().int().min(0).max(99),
  variant: z.number().int().min(0).max(999),
  omen: Omen.nullable(),
  reward: Reward.nullable(),
  /** Trinkets that shape the hole itself (cup size, power, sand); one copy per level. */
  shaping: z.array(Trinket).max(48),
  /** Rest stops: the reward in each crate. */
  crates: z.array(Reward).max(3).optional(),
  /** v1.12: prestige loop this stage belongs to (0 = first time round). */
  loop: z.number().int().min(0).max(99).optional(),
  /** v2.0 boss holes: how many players share out the locks (par follows). */
  crew: z.number().int().min(1).max(6).optional(),
  /** v1.12: shop powerups spent on this hole (Big Cup changes the hole itself). */
  boosts: z.array(Powerup).max(8).optional(),
  /** v2.0: a Wrong Golf hole. */
  wrong: WrongSchema.optional(),
  /** v2.0: the run's storm level, where it changes the hole (faster machines, smaller cups). */
  storm: z.number().int().min(-1).max(8).optional(),
});
export type StageSpec = z.infer<typeof StageSpecSchema>;

export const ChoiceOptionSchema = z.object({
  reward: Reward.nullable().optional(),
  omen: Omen.nullable().optional(),
  trinket: Trinket.optional(),
  /** Trinket picks: the level it reaches if chosen (2+ means a level-up of one you own). */
  level: z.number().int().min(1).max(3).optional(),
  /** Route previews: par and name of the hole behind this door. */
  par: z.number().int().optional(),
  name: z.string().max(40).optional(),
  /** v1.12 end of a loop: go round again (prestige) or cash out. */
  action: z.enum(['prestige', 'cashout', 'keep']).optional(),
  /** V2.0 card picks: everyone takes one for themselves (or keeps their hand, see action). */
  card: Card.optional(),
  /** v1.19 route previews: the stage behind this door, so players can draw its map. */
  spec: StageSpecSchema.optional(),
});
export type ChoiceOption = z.infer<typeof ChoiceOptionSchema>;

export const HopperStateSchema = z.object({
  seed: z.number().int(),
  stage: z.number().int(),
  stages: z.array(StageSpecSchema).max(MAX_STAGES),
  hearts: z.number().int(),
  maxHearts: z.number().int(),
  dust: z.number().int(),
  trinkets: z.array(Trinket).max(48),
  /** Trinket levels this run (1..3); missing = 1. */
  levels: z.record(z.string(), z.number().int().min(1).max(3)).default({}),
  rerolls: z.number().int(),
  secondWind: z.boolean(),
  strokeLimit: z.number().int(),
  choice: z
    .object({
      kind: z.enum(['route', 'trinket', 'prestige', 'card']),
      title: z.string().max(60),
      options: z.array(ChoiceOptionSchema).max(4),
      votes: z.record(z.string(), z.number().int()),
      secondsLeft: z.number(),
      /**
       * The option a strict majority of connected players is on right now (3+ players), which
       * cut the countdown to MAJORITY_SECONDS. Optional: older peers neither send nor need it.
       */
      majority: z.number().int().optional(),
    })
    .nullable(),
  /** Hearts gained/lost on the last finished hole: entrant -> delta, plus the team net. */
  lastDelta: z.object({ by: z.record(z.string(), z.number().int()), net: z.number().int() }).nullable(),
  result: z.enum(['running', 'won', 'lost']),
  /** v1.12: prestige loops completed (0 on the first time round). */
  prestige: z.number().int().min(0).max(99).default(0),
  /** V2.0: how hard the run is (see storm.ts), and the day, if it is a Daily Run. */
  storm: z.number().int().min(-1).max(8).default(0),
  daily: z.string().max(10).optional(),
  /** v1.12 shop coins: picked up this run, spent at rest-stop shops, and what was bought. */
  coins: z.number().int().default(0),
  coinsEarned: z.number().int().default(0),
  coinsSpent: z.number().int().default(0),
  shopLog: z
    .array(z.object({ item: z.string().max(20), coins: z.number().int(), sold: z.boolean().optional() }))
    .max(200)
    .default([]),
  /** Powerups bought and waiting for the next golf hole. */
  boosts: z.array(Powerup).max(16).default([]),
  /** V2.0, by player: crew role, Club Cards in hand, and cards they may still play on this hole. */
  roles: z.record(z.string(), z.enum(ROLE_IDS)).default({}),
  hands: z
    .record(
      z.string(),
      z.array(z.object({ card: Card, level: z.number().int().min(1).max(MAX_CARD_LEVEL) })).max(4),
    )
    .default({}),
  sparks: z.record(z.string(), z.number().int()).default({}),
  /** A card a player may play once more on this hole without a spark (Brake+). */
  again: z.record(z.string(), Card).default({}),
  /** Whose next putt a Beacon is on. */
  beacon: z.array(z.string()).default([]),
  /** Whose last putt a Second Chance could take back. */
  undo: z.array(z.string()).default([]),
  /** Cards on sale at this rest stop. */
  stock: z.array(Card).max(5).default([]),
});
export type HopperState = z.infer<typeof HopperStateSchema>;

/** V2.0: one Daily Run, as a profile remembers it (see storm.ts). */
export const DailyRunSchema = z.object({
  date: z.string().max(10),
  score: z.number().int().nonnegative(),
  /** Golf holes cleared (rest stops don't count). */
  holes: z.number().int().nonnegative(),
  /** Strokes under par over the whole run (a crew: on average). */
  under: z.number().int(),
  bosses: z.number().int().nonnegative(),
  hearts: z.number().int().nonnegative(),
  won: z.boolean(),
  crew: z.number().int().min(1).max(6),
  /** One letter per golf hole: a(ce) u(nder) p(ar) o(ver) x (picked up), B(oss beaten), X (boss lost). */
  marks: z.string().max(40),
});
export type DailyRun = z.infer<typeof DailyRunSchema>;

export const HopperProfileSchema = z.object({
  dustEarned: z.number().int().nonnegative(),
  dustSpent: z.number().int().nonnegative(),
  upgrades: z.record(z.string(), z.number().int().nonnegative()),
  keepsake: z.string().max(20).nullable(),
  discovered: z.array(z.string().max(20)).max(64),
  runs: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  bestStage: z.number().int().nonnegative(),
  /** v1.19: highest prestige a run has reached (what the name banner shows). */
  bestPrestige: z.number().int().nonnegative().optional(),
  /** V2.0: the crew role picked last. */
  role: z.string().max(20).optional(),
  /** V2.0: hardest storm level won (missing: none, or a run from before there were any). */
  stormWon: z.number().int().min(-1).max(8).optional(),
  /** V2.0: the storm level picked last. */
  storm: z.number().int().min(-1).max(8).optional(),
  /** V2.0: the first try of each day's Daily Run, newest first. */
  daily: z
    .object({ solo: z.array(DailyRunSchema).max(60), crew: z.array(DailyRunSchema).max(60) })
    .optional(),
  /** V2.0: how often each planet's boss has been beaten. */
  bosses: z.record(z.string().max(20), z.number().int().nonnegative()).optional(),
});
export type HopperProfile = z.infer<typeof HopperProfileSchema>;

export const defaultHopperProfile = (): HopperProfile => ({
  dustEarned: 0,
  dustSpent: 0,
  upgrades: {},
  keepsake: null,
  discovered: [],
  runs: 0,
  wins: 0,
  bestStage: 0,
});

/**
 * Highest prestige reached. Saves from before v1.19 only know the furthest stage, which tells
 * the lap the run got to (a run that went round three times reached stage 57 or more).
 */
export function prestigeReached(h: HopperProfile | undefined): number {
  if (!h) return 0;
  return Math.max(h.bestPrestige ?? 0, Math.floor(h.bestStage / SKELETON.length));
}

export function dustBalance(h: HopperProfile): number {
  return h.dustEarned - h.dustSpent;
}

export function upgradeRank(h: HopperProfile | undefined, id: UpgradeId): number {
  return Math.min(UPGRADES[id].costs.length, h?.upgrades[id] ?? 0);
}

export function isTrinket(id: string | null | undefined): id is TrinketId {
  return !!id && (TRINKET_IDS as readonly string[]).includes(id);
}
