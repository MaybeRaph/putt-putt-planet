import { DT, isHopperWorld } from '../config';
import { Match, type ScoreState } from '../match/Match';
import type { CollectibleKind, Vec3, WrongId } from '../schema';
import type { PinFall } from '../sim/pins';
import { hashString, rng } from '../rng';
import {
  CALLED_FROM,
  CARDS,
  MAX_CARD_LEVEL,
  TWICE,
  cardName,
  poolFor,
  type CardId,
  type CardPlay,
  type HeldCard,
} from './cards';
import { ROLES, type RoleId } from './roles';
import { STORM, clampStorm, dailyRunSeed, dailyStorm } from './storm';
import { ROLLS_EACH, WRONG_DUST, wrongAt } from './wronggolf';
import {
  CARDS_ON_SALE,
  CARD_PRICE,
  JITTER_DEGREES,
  MAX_PICKED_CARDS,
  MAX_DEPTH,
  NEXT_HOLE_POWERUPS,
  OMEN_IDS,
  POWERUPS,
  PRESTIGE,
  SKELETON,
  TRINKETS,
  TRINKET_IDS,
  UPGRADES,
  UPGRADE_IDS,
  COMBOS,
  activeCombos,
  isCurse,
  isTrinket,
  loopOf,
  maxLevelOf,
  sellPrice,
  skeletonAt,
  sparksFor,
  stageDepth,
  type ChoiceOption,
  type ComboId,
  type PowerupId,
  type HopperState,
  type OmenId,
  type RewardId,
  type StageSpec,
  type TrinketId,
  type UpgradeId,
} from './defs';
import { stageHole } from './generate';
import { CASES, caseOfItem } from '../cases';

export interface HopperSetup {
  seed: number;
  /** `role`: the crew role each player picked (without one they get no card of their own). */
  players: { id: string; name: string; role?: RoleId | null }[];
  /** Clubhouse upgrades of the player who started the run. */
  upgrades: Record<string, number>;
  /**
   * Keepsakes: v1.12 only the host's (the first entry) is used. Every player bringing one made
   * big co-op teams start with a pile of trinkets, which was far too easy.
   */
  keepsakes: (string | null | undefined)[];
  /** Chaos mode: balls collide with each other. */
  chaos?: boolean;
  /** How hard the run is (storm.ts). */
  storm?: number;
  /**
   * A Daily Run: the day it belongs to. Seed and storm are the day's, nobody brings upgrades or a
   * keepsake, and the run is one lap long.
   */
  daily?: string;
}

/** Trinkets that change the hole itself (baked into the generated geometry/physics). */
const SHAPING: TrinketId[] = ['magnet', 'glove', 'socks', 'compass', 'laser', 'lucky', 'jitter', 'lantern'];
const VOTE_SECONDS = 25;
/**
 * Co-op votes with more than two connected players: once a strict majority of them is on one
 * option, the countdown drops to this (it is never raised or restarted by it). The rules:
 * - Only connected players count, both for the majority and for the final tally.
 * - The shortened deadline sticks: if a vote then changes and the majority breaks up, the clock
 *   keeps running from where it was and the choice is decided by the votes at that moment (ties go
 *   to the option that was voted for first, as always). Votes can still change until then.
 * - A disconnect re-checks: the remaining players may now all have voted (decided at once) or
 *   form a majority (countdown drops). Fewer than three connected players never shortens it,
 *   but an already shortened deadline stays.
 * - A reroll deals fresh options: votes, majority and countdown start over (VOTE_SECONDS).
 */
export const MAJORITY_SECONDS = 5;
/** Gimme Clover reach by level (metres from the cup a resting ball drops in for free). */
export const GIMME_RANGE = [0, 0.9, 1.3, 1.7];
/**
 * Draft weight by current level: new trinket, level-up to Lv2, level-up to Lv3. v1.9: level-ups
 * were 0.4 / 0.12 and turned up too often (in most drafts once a few trinkets are owned); a draft
 * now also offers at most one level-up while new trinkets are left.
 */
const LEVEL_UP_WEIGHT = [1, 0.08, 0.03, 0];
/** Draft weight of a rare trinket relative to a common one. */
const RARE_WEIGHT = 0.25;
/** Draft weight of a cursed trinket (at most one per draft). */
const CURSE_WEIGHT = 0.35;
const REST_REWARDS: RewardId[] = ['heal', 'dust', 'trinket', 'vitality', 'gamble'];
/** How often a fork offers a trinket route, against stardust at 1 (0.9 before v1.19). */
export const TRINKET_ROUTE_WEIGHT = 0.45;
/** Cards that make no sense on a Wrong Golf hole can't be played there. */
export function cardFits(card: CardId, wrong: WrongId | undefined): boolean {
  if (wrong === 'bowling') return card !== 'called' && card !== 'swap';
  return wrong !== 'pair' || (card !== 'split' && card !== 'swap');
}

/** How often a fork offers a Club Card route. */
export const CARD_ROUTE_WEIGHT = 0.8;
/**
 * Small teams (1–2 players) play by harder heart rules (v1.9; a fully upgraded solo player won
 * 9 runs out of 9): under par heals at most 1 heart (a hole-in-one still 2), from the second
 * planet on a hole over par costs one more heart (still at most 3), and a boss heals nothing.
 */
export const SMALL_TEAM = 2;
/** Boss holes give up to par + this many strokes (normal holes: par + 4) before a pick-up. */
export const BOSS_STROKE_ALLOWANCE = 3;
/** Stardust for every lock broken. */
export const LOCK_DUST = 3;
/**
 * Share of all Clubhouse upgrade ranks from which a small team's boss holes count one stroke
 * harder (a par on a boss costs a heart).
 */
export const STRONG_CLUBHOUSE = 0.5;

/** World order for a run: meadow first, space last, two different others in between. */
export function runWorlds(seed: number): string[] {
  const mid = ['candy', 'frozen', 'clockwork', 'sakura', 'lagoon', 'temple'].filter(isHopperWorld);
  const r = rng(hashString(`worlds:${seed}`));
  const take = (): string => mid.splice(Math.floor(r() * mid.length), 1)[0];
  return ['meadow', take(), take(), 'space'];
}

/**
 * Team-size balance. Hearts are shared, but each player's result moves them, so a bigger team
 * swings the pool harder. The pools are tuned with a model of whole runs
 * (`scripts/balance-hopper.ts`) so an average team of any size finishes roughly a third of its
 * runs. V2.0: smaller ones, because every player now brings cards and a role.
 */
const TEAM_HEARTS = [3, 5, 7, 10, 13, 16];
const PICNIC_HEAL = [1, 2, 2, 3, 3, 4];
const SECOND_WIND = [2, 3, 3, 4, 4, 5];
const byTeam = (table: number[], n: number) => table[Math.max(0, Math.min(table.length, n) - 1)];
export const teamHearts = (players: number) => byTeam(TEAM_HEARTS, players);
export const picnicHeal = (players: number) => byTeam(PICNIC_HEAL, players);
export const secondWindHearts = (players: number) => byTeam(SECOND_WIND, players);

/**
 * A Match whose holes are generated as the run goes, with hearts, forks, trinkets, omens and
 * rest stops on top of the normal stroke rules. Runs on the host (server, direct host, or
 * locally for solo); clients mirror its state from `score().hopper`.
 */
export class HopperMatch extends Match {
  readonly seed: number;
  readonly worlds: string[];
  readonly upgrades: Record<string, number>;
  readonly hs: HopperState;
  private queue: ('trinket' | 'route' | 'prestige' | 'card')[] = [];
  private optionSpecs: StageSpec[] = [];
  private nextSpec: StageSpec | null = null;
  private choiceTimer = 0;
  private voteOrder: string[] = [];
  /** Card picks: the card each player gives up if their hand is full. */
  private drops: Record<string, CardId | undefined> = {};
  /** Where each ball was, and its strokes, before its last putt (for a Second Chance). */
  private before: Record<
    string,
    { pos: Vec3; mate: Vec3 | null; pins: PinFall[]; strokes: number; penalties: number }
  > = {};
  private rerollsUsed = 0;
  private shieldUsed = 0;
  private restClaimed = false;
  private pendingEnd: 'won' | 'lost' | null = null;
  private lostToBoss = false;
  /** Hot Streak: holes in a row the whole team finished at par or better. */
  private streak = 0;

  constructor(from: HopperSetup) {
    const setup: HopperSetup = from.daily
      ? { ...from, seed: dailyRunSeed(from.daily), storm: dailyStorm(from.daily), upgrades: {}, keepsakes: [] }
      : from;
    const storm = clampStorm(setup.storm);
    super({ mode: 'hopper', holes: [], players: setup.players, holeEndDelay: 3.5, chaos: !!setup.chaos });
    this.seed = setup.seed;
    this.worlds = runWorlds(setup.seed);
    this.upgrades = setup.upgrades;
    const max = STORM.hearts(storm, teamHearts(setup.players.length)) + this.rank('vigor');
    this.hs = {
      seed: setup.seed,
      stage: 0,
      stages: [],
      hearts: max,
      maxHearts: max,
      dust: 0,
      trinkets: [],
      levels: {},
      rerolls: this.rank('dice'),
      secondWind: this.rank('secondwind') > 0,
      strokeLimit: 0,
      choice: null,
      lastDelta: null,
      result: 'running',
      prestige: 0,
      storm,
      ...(setup.daily ? { daily: setup.daily } : {}),
      coins: 0,
      coinsEarned: 0,
      coinsSpent: 0,
      shopLog: [],
      boosts: [],
      roles: {},
      hands: {},
      sparks: {},
      again: {},
      beacon: [],
      undo: [],
      stock: [],
    };
    for (const p of setup.players) this.dealIn(p);
    // v1.12: only the host's keepsake joins the run.
    const keepsake = setup.keepsakes[0];
    if (isTrinket(keepsake) && !isCurse(keepsake)) this.addTrinket(keepsake, false);
    const first = this.makeSpec(0, null, 'dust', 0);
    this.hs.stages.push(first);
    this.cfg.holes.push(stageHole(this.seed, 0, first));
  }

  /** Share (0–1) of every Clubhouse upgrade rank the run started with. */
  clubhousePower(): number {
    const total = UPGRADE_IDS.reduce((a, id) => a + UPGRADES[id].costs.length, 0);
    return UPGRADE_IDS.reduce((a, id) => a + this.rank(id), 0) / total;
  }

  private rank(id: UpgradeId): number {
    return Math.min(UPGRADES[id].costs.length, Math.max(0, Math.floor(this.upgrades[id] ?? 0)));
  }

  // ------------------------------------------------------------------------------------------
  // V2.0 crew roles and Club Cards
  // ------------------------------------------------------------------------------------------

  /** A player's starting hand: their role's own card and one to play with, different for everyone. */
  private dealIn(p: { id: string; role?: RoleId | null }): void {
    if (p.role) this.hs.roles[p.id] = p.role;
    const own = p.role ? ROLES[p.role].card : null;
    const r = rng(hashString(`hand:${this.seed}`));
    const deck = poolFor(this.players.length);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const at = Object.keys(this.hs.hands).length;
    const dealt = deck[at % deck.length] === own ? deck[(at + 1) % deck.length] : deck[at % deck.length];
    this.hs.hands[p.id] = [...(own ? [own] : []), dealt].map((card) => ({ card, level: 1 }));
  }

  /** Someone on the crew has this role: team perks count once, however many do. */
  private crewHas(role: RoleId): boolean {
    return Object.values(this.hs.roles).includes(role);
  }

  override hand(playerId: string): HeldCard[] {
    return this.hs.hands[playerId] ?? [];
  }

  protected override mayPlay(playerId: string, held: HeldCard): boolean {
    if (!cardFits(held.card, this.hole.wrong)) return false;
    if (held.card === 'called') {
      const b = this.sim.getBall(playerId);
      const cup = this.hole.cup;
      if (!b || Math.hypot(b.pos[0] - cup[0], b.pos[2] - cup[2]) < CALLED_FROM) return false;
    }
    return (this.hs.sparks[playerId] ?? 0) > 0 || this.hs.again[playerId] === held.card;
  }

  protected override onCardPlayed(playerId: string, held: HeldCard): void {
    if (this.hs.again[playerId] === held.card) delete this.hs.again[playerId];
    else {
      this.hs.sparks[playerId]--;
      if (TWICE.includes(held.card) && held.level > 1) this.hs.again[playerId] = held.card;
    }
    this.changed();
  }

  protected override beaconOn(e: string): boolean {
    return this.hs.beacon.includes(e);
  }

  override shoot(playerId: string, dirX: number, dirZ: number, power: number, play?: CardPlay): boolean {
    const b = this.sim.getBall(playerId);
    const before = b && {
      pos: [...b.pos] as Vec3,
      mate: this.sim.mateOf(playerId),
      pins: [...(this.sim.pinsDown[playerId] ?? [])],
      strokes: this.strokes[playerId],
      penalties: this.penalties[playerId],
    };
    if (!super.shoot(playerId, dirX, dirZ, power, play)) return false;
    if (before) this.before[playerId] = before;
    if (this.beaconOn(playerId)) this.hs.beacon = this.hs.beacon.filter((x) => x !== playerId);
    return true;
  }

  /** Can a Second Chance take back this player's last putt? Also one that ended in a pick-up. */
  private canTakeBack(e: string): boolean {
    if (this.phase !== 'playing' || !this.before[e]) return false;
    if (this.done[e]) return !!this.results[e][this.holeIndex]?.pickedUp;
    return this.sim.getBall(e)?.phase === 'rest';
  }

  protected override playNow(playerId: string, card: CardId, target: string): boolean {
    if (this.spec.kind === 'rest') return false;
    if (card === 'beacon') {
      const crew = this.players.filter((p) => p.connected && !this.done[p.id]).map((p) => p.id);
      if (!crew.length || crew.every((e) => this.beaconOn(e))) return false;
      this.hs.beacon = crew;
      this.events.push({ type: 'card', ball: playerId, entrant: playerId, card });
      this.note('🧭 Next putt curves to the cup!', 'good');
      return true;
    }
    if (card === 'swap') return this.swap(playerId, target);
    if (card !== 'second' || !this.canTakeBack(target)) return false;
    const { pos, mate, pins, strokes, penalties } = this.before[target];
    delete this.before[target];
    this.done[target] = false;
    this.card[target][this.holeIndex] = null;
    delete this.results[target][this.holeIndex];
    this.rescue.delete(target);
    this.strokes[target] = strokes;
    this.penalties[target] = penalties;
    this.sim.placePair(target, pos, mate);
    if (this.hole.pins) this.sim.pinsDown[target] = pins;
    this.events.push({ type: 'card', ball: target, entrant: target, card, by: playerId });
    const name = this.players.find((p) => p.id === target)?.name ?? '';
    this.note(this.players.length > 1 ? `💗 Second Chance for ${name}!` : '💗 Second Chance!', 'good');
    return true;
  }

  /** Two resting balls trade places. */
  private swap(playerId: string, target: string): boolean {
    if (target === playerId || !this.players.find((p) => p.id === target)?.connected) return false;
    const [a, b] = [playerId, target].map((id) => (this.done[id] ? undefined : this.sim.getBall(id)));
    if (a?.phase !== 'rest' || b?.phase !== 'rest') return false;
    const [from, to]: Vec3[] = [[...a.pos], [...b.pos]];
    this.sim.placeBall(playerId, to);
    this.sim.placeBall(target, from);
    // What they putted before belongs to the other place now, and so does being stuck.
    for (const id of [playerId, target]) {
      delete this.before[id];
      this.rescue.delete(id);
    }
    this.events.push({ type: 'card', ball: target, entrant: target, card: 'swap', by: playerId });
    const name = (id: string) => this.players.find((p) => p.id === id)?.name ?? '';
    this.note(`🔄 ${name(playerId)} and ${name(target)} swapped places!`, 'good');
    return true;
  }

  /** Wrong Golf bowling: a roll is over. Another one, or the pins that still stand are counted. */
  protected override afterBallStopped(e: string): void {
    if (!this.hole.pins) return super.afterBallStopped(e);
    if (this.done[e] || this.phase !== 'playing') return;
    const left = this.sim.pinsLeft(e);
    const rolls = this.strokes[e];
    if (left && rolls < ROLLS_EACH) {
      this.sim.placeBall(e, this.sim.teePosition(Math.max(0, this.entrants.indexOf(e))));
      return;
    }
    this.strokes[e] = Math.min(this.strokeLimit(), rolls + left);
    this.sim.pickUp(e);
    this.finishEntrant(e, false);
    const name = this.players.length > 1 ? `${this.players.find((p) => p.id === e)?.name ?? ''}: ` : '';
    if (!left) this.note(`🎳 ${name}${rolls === 1 ? 'STRIKE!' : 'Spare!'}`, rolls === 1 ? 'epic' : 'good');
    else this.note(`🎳 ${name}${left} pin${left === 1 ? '' : 's'} left standing: +${left}`, 'info');
  }

  protected override finishEntrant(e: string, pickedUp: boolean, extra = 0, gimme = false): void {
    const called = !this.done[e] && !pickedUp && !gimme && this.cardPlayed[e] === 'called';
    super.finishEntrant(e, pickedUp, extra, gimme);
    if (!called || this.spec.kind === 'rest') return;
    const full = this.hs.hearts >= this.hs.maxHearts;
    this.heal(1);
    this.note(full ? '🎯 Called it!' : '🎯 Called it! +1 ❤️', 'epic');
    this.changed();
  }

  /**
   * Put a card in a player's hand: a stronger version of one they hold, a new one, or one in place
   * of `drop` when their hand is full. Returns what they got, or null if it changes nothing.
   */
  private takeCard(playerId: string, card: CardId, drop?: CardId): string | null {
    const hand = this.hs.hands[playerId];
    if (!hand) return null;
    const held = hand.find((c) => c.card === card);
    if (held) {
      if (held.level >= MAX_CARD_LEVEL) return null;
      held.level++;
      return cardName(card, held.level);
    }
    const role = this.hs.roles[playerId];
    const picked = hand.filter((c) => !role || c.card !== ROLES[role].card);
    if (picked.length < MAX_PICKED_CARDS) hand.push({ card, level: 1 });
    else {
      const out = picked.find((c) => c.card === drop) ?? picked.sort((a, b) => a.level - b.level)[0];
      hand[hand.indexOf(out)] = { card, level: 1 };
    }
    return cardName(card);
  }

  /** The same three cards for everyone, and the choice to keep your hand as it is. */
  private cardOptions(): ChoiceOption[] {
    const r = rng(hashString(`cards:${this.seed}:${this.hs.stage}:${this.rerollsUsed}`));
    const pool = poolFor(this.players.length);
    const out: ChoiceOption[] = [];
    while (out.length < 3) out.push({ card: pool.splice(Math.floor(r() * pool.length), 1)[0] });
    return [...out, { action: 'keep' }];
  }

  /** Everyone takes the card they picked. Someone who didn't choose gets one if they have room. */
  private dealPicks(options: ChoiceOption[], votes: Record<string, number>): void {
    const got: string[] = [];
    for (const p of this.players) {
      const role = this.hs.roles[p.id];
      const full =
        this.hand(p.id).filter((c) => !role || c.card !== ROLES[role].card).length >= MAX_PICKED_CARDS;
      const card = options[votes[p.id] ?? (full ? options.length - 1 : 0)]?.card;
      const name = card && this.takeCard(p.id, card, this.drops[p.id]);
      if (name) got.push(this.players.length > 1 ? `${p.name}: ${name}` : `${name}!`);
    }
    if (got.length) this.note(`🃏 ${got.join(' · ')}`.slice(0, 120), 'info');
  }

  override addPlayer(p: { id: string; name: string; role?: RoleId | null }): void {
    const known = this.players.some((x) => x.id === p.id);
    super.addPlayer({ id: p.id, name: p.name });
    if (known) return;
    this.dealIn(p);
    this.hs.sparks[p.id] = sparksFor(this.spec.kind);
  }

  private has(t: TrinketId): boolean {
    return this.hs.trinkets.includes(t);
  }

  /** Run level of a trinket: 0 = not owned, else 1..3 (curses: 1). */
  lv(t: TrinketId): number {
    return this.has(t) ? Math.min(maxLevelOf(t), this.hs.levels[t] ?? 1) : 0;
  }

  combo(c: ComboId): boolean {
    return COMBOS[c].needs.every((t) => this.has(t));
  }

  /** Prestige loop of the current stage (0 = first time round). */
  get loop(): number {
    return loopOf(this.hs.stage);
  }

  /** Planet order for a prestige loop (the first loop keeps the run's own order). */
  worldsFor(loop: number): string[] {
    return loop === 0 ? this.worlds : runWorlds(this.seed + loop * 7919);
  }

  /** Stardust gained (the Glass Cannon doubles it). */
  private addDust(n: number): void {
    // Prestige loops pay more for everything.
    const lap = Math.round(n * (1 + PRESTIGE.dustPerLoop * this.loop) * STORM.dust(this.hs.storm));
    this.hs.dust += lap * (this.has('glass') ? 2 : 1) * (this.spec?.wrong ? 2 : 1);
  }

  /** Shaping list for a stage spec: one copy per level of each hole-shaping trinket. */
  private shaping(): TrinketId[] {
    return this.hs.trinkets.filter((t) => SHAPING.includes(t)).flatMap((t) => Array(this.lv(t)).fill(t));
  }

  private note(text: string, tone: 'good' | 'bad' | 'info' | 'epic' = 'info'): void {
    this.events.push({ type: 'note', text, tone });
  }

  private changed(): void {
    this.events.push({ type: 'hopper' });
  }

  get spec(): StageSpec {
    return this.hs.stages[this.hs.stage];
  }

  makeSpec(index: number, omen: OmenId | null, reward: RewardId | null, variant: number): StageSpec {
    const sk = skeletonAt(index);
    const loop = loopOf(index);
    const spec: StageSpec = {
      kind: sk.kind,
      sector: sk.sector,
      world: this.worldsFor(loop)[sk.sector],
      // Prestige loops start harder and reach the hardest holes sooner.
      depth: Math.min(MAX_DEPTH, stageDepth(index) + PRESTIGE.depthPerLoop * loop),
      variant,
      omen,
      reward,
      shaping: this.shaping(),
    };
    if (loop > 0) spec.loop = loop;
    const storm = this.hs.storm;
    if (storm) spec.storm = storm;
    if (sk.kind === 'rest') {
      const r = rng(hashString(`rest:${this.seed}:${index}`));
      const pool = [...REST_REWARDS];
      spec.crates = [0, 1, 2].map(() => pool.splice(Math.floor(r() * pool.length), 1)[0]);
      spec.omen = null;
      spec.reward = null;
    }
    // Prestige and dark clouds: no golf hole comes without an omen.
    if ((loop > 0 || STORM.omens(storm)) && sk.kind === 'hole' && !spec.omen) {
      const r = rng(hashString(`heat-omen:${this.seed}:${index}:${variant}`));
      spec.omen = OMEN_IDS[Math.floor(r() * OMEN_IDS.length)];
    }
    if (sk.kind === 'boss') {
      const r = rng(hashString(`boss:${this.seed}:${index}`));
      const omens = OMEN_IDS.filter((o) => o !== 'fog' && o !== 'fuse');
      spec.omen = omens[Math.floor(r() * omens.length)];
      spec.reward = 'trinket';
      // The locks are shared work: par follows the size of the crew.
      if (this.players.length > 1) spec.crew = Math.min(6, this.players.length);
    }
    if (STORM.calmStart(storm) && loop === 0 && sk.sector === 0) spec.omen = null;
    return spec;
  }

  // ------------------------------------------------------------------------------------------
  // Rules
  // ------------------------------------------------------------------------------------------

  override strokeLimit(): number {
    const par = this.hole.par;
    if (this.spec.kind === 'rest') return par + 8;
    const base =
      this.spec.omen === 'fuse'
        ? [2, 3, 4, 4][this.lv('compass')]
        : this.spec.kind === 'boss'
          ? BOSS_STROKE_ALLOWANCE
          : 4;
    const cut =
      this.spec.omen === 'fuse'
        ? 0
        : this.spec.kind === 'boss'
          ? PRESTIGE.bossLimitCut(this.loop)
          : PRESTIGE.limitCut(this.loop) + STORM.limitCut(this.hs.storm);
    const overtime = [0, 3, 5, 7][this.lv('overtime')];
    const moth = [0, 0, 2, 4][this.lv('moth')];
    const extra = this.spec.boosts?.includes('strokes') ? 3 : 0;
    return par + base - cut + overtime + moth + extra;
  }

  override startHole(index: number): void {
    this.restClaimed = false;
    this.shieldUsed = 0;
    this.before = {};
    super.startHole(index);
    // Sparks don't carry over, so there is nothing to save them for.
    this.hs.sparks = Object.fromEntries(this.players.map((p) => [p.id, sparksFor(this.spec.kind)]));
    this.hs.again = {};
    this.hs.beacon = [];
    this.hs.stock = this.spec.kind === 'rest' ? this.dealStock() : [];
    this.hs.strokeLimit = this.strokeLimit();
    this.hs.lastDelta = null;
    const spec = this.spec;
    if (spec.kind === 'rest') {
      const n = this.recover(1 + this.lv('hourglass'));
      this.note(`🌿 Rest stop — the team catches its breath (+${n} ❤️)`, 'good');
      if (this.hs.coins > 0)
        this.note(`🛒 Putt into the shop stall: ${this.hs.coins} coins to spend`, 'info');
    } else if (spec.kind === 'boss') this.note(`☠️ Boss hole: ${this.hole.name}`, 'epic');
    this.changed();
  }

  /** The Club Cards this rest stop's shop sells. */
  private dealStock(): CardId[] {
    const r = rng(hashString(`stock:${this.seed}:${this.hs.stage}`));
    const pool = poolFor(this.players.length);
    return Array.from({ length: CARDS_ON_SALE }, () => pool.splice(Math.floor(r() * pool.length), 1)[0]);
  }

  protected override hazardPenalty(e: string): number {
    return this.has('moth') ? 0 : super.hazardPenalty(e);
  }

  protected override restCountsAsHoled(e: string): boolean {
    if (!this.has('clover') || this.spec.kind === 'rest' || !this.sim.cupOpen) return false;
    const b = this.sim.getBall(e);
    if (!b) return false;
    const cup = this.hole.cup;
    const reach = GIMME_RANGE[this.lv('clover')];
    const d = Math.hypot(b.pos[0] - cup[0], b.pos[2] - cup[2]);
    if (d >= reach || Math.abs(b.pos[1] - cup[1]) > 0.45) return false;
    this.note('🍀 Gimme! It drops in for free', 'good');
    return true;
  }

  /** The clover's tap-in is free: the ball just drops in. */
  protected override gimmeStrokes(): number {
    return 0;
  }

  protected override holedStrokes(e: string, strokes: number): number {
    if (this.hole.pins) return strokes;
    const most = this.lv('bank') + (this.hs.roles[e] === 'trickster' ? 1 : 0);
    if (most && (this.bankContacts[e] ?? 0) > 0 && strokes > 1) {
      const refund = Math.min(strokes - 1, most);
      this.note(`🎱 Bank shot! −${refund} stroke${refund > 1 ? 's' : ''}`, 'good');
      return strokes - refund;
    }
    return strokes;
  }

  protected override onCollected(item: string, kind: CollectibleKind): void {
    if (kind === 'coin') {
      const jackpot = this.combo('jackpot') ? 1 : 0;
      this.addDust(1 + this.lv('pouch') + jackpot);
      const coins =
        1 + this.lv('piggy') + (this.has('greed') ? 2 : 0) + jackpot + PRESTIGE.coinPerLoop * this.loop;
      this.hs.coins += coins;
      this.hs.coinsEarned += coins;
    } else if (kind === 'gem') this.addDust(5);
    else if (kind === 'case') {
      const id = caseOfItem(item);
      // Everyone in the run gets one (applyHopperRun banks it for each player at the end).
      if (id) this.note(`💼 ${CASES[id].name} found! Everyone gets one`, 'epic');
    } else if (kind === 'crate' && this.spec.kind === 'rest' && !this.restClaimed) {
      const m = /:rest\d:(\w+)$/.exec(item);
      const reward = m?.[1] as RewardId | undefined;
      if (!reward) return;
      this.restClaimed = true;
      this.grant(reward);
      // The wish is made: everyone's done here.
      for (const e of this.entrants)
        if (!this.done[e]) {
          this.sim.pickUp(e);
          this.finishEntrant(e, false);
        }
    }
    this.changed();
  }

  private heal(n: number): void {
    this.hs.hearts = Math.min(this.hs.maxHearts, this.hs.hearts + n);
  }

  /** A heal that prestige loops cut down (rest stops, picnics, snacks, bosses, streaks). Returns the hearts it gives. */
  private recover(n: number): number {
    const got = Math.max(0, n - PRESTIGE.healCut(this.loop) - STORM.healCut(this.hs.storm));
    this.heal(got);
    return got;
  }

  /** Gain a trinket, or level it up if the team already has it. */
  private addTrinket(t: TrinketId, announce = true): void {
    const before = activeCombos(this.hs.trinkets);
    if (this.has(t)) {
      const lv = this.lv(t);
      if (lv >= maxLevelOf(t)) return;
      this.hs.levels[t] = lv + 1;
      if (announce) this.note(`⬆️ ${TRINKETS[t].icon} ${TRINKETS[t].name} Lv${lv + 1}!`, 'epic');
    } else {
      this.hs.trinkets.push(t);
      this.hs.levels[t] = 1;
      if (announce) this.note(`${TRINKETS[t].icon} ${TRINKETS[t].name}!`, 'epic');
    }
    if (t === 'ironheart') {
      this.hs.maxHearts += 2;
      this.heal(2);
    }
    if (t === 'glass' && this.lv(t) === 1) this.setMax(this.hs.maxHearts - 2);
    for (const c of activeCombos(this.hs.trinkets))
      if (!before.includes(c)) {
        if (c === 'fortress') {
          this.hs.maxHearts += 2;
          this.heal(2);
        }
        if (announce) this.note(`${COMBOS[c].icon} Combo: ${COMBOS[c].name}!`, 'epic');
      }
  }

  /** Change max hearts (never below 1), keeping hearts within it. */
  private setMax(n: number): void {
    this.hs.maxHearts = Math.max(1, n);
    this.hs.hearts = Math.min(this.hs.hearts, this.hs.maxHearts);
  }

  /** Sell (lose) a trinket: undo what it added to max hearts, and any combo it broke. */
  private removeTrinket(t: TrinketId): void {
    if (!this.has(t)) return;
    const lv = this.lv(t);
    const before = activeCombos(this.hs.trinkets);
    this.hs.trinkets = this.hs.trinkets.filter((x) => x !== t);
    delete this.hs.levels[t];
    let max = this.hs.maxHearts;
    if (t === 'ironheart') max -= 2 * lv;
    if (t === 'glass') max += 2;
    const after = activeCombos(this.hs.trinkets);
    if (before.includes('fortress') && !after.includes('fortress')) max -= 2;
    this.setMax(max);
  }

  // ------------------------------------------------------------------------------------------
  // v1.12 rest-stop shop (team coins picked up this run)
  // ------------------------------------------------------------------------------------------

  /** Is the shop open (the team is at a rest stop and the run is on)? */
  get shopOpen(): boolean {
    return this.spec?.kind === 'rest' && this.hs.result === 'running' && this.phase !== 'courseEnd';
  }

  /**
   * Buy a powerup, buy yourself a Club Card (`card:lob`, with the card to give up if your hand is
   * full) or sell a trinket. Returns an error message, or null when it worked.
   */
  shop(playerId: string, action: 'buy' | 'sell', item: string, drop?: CardId): string | null {
    if (!this.players.some((p) => p.id === playerId)) return 'Not in this run';
    if (!this.shopOpen) return 'The shop is only open at rest stops';
    const who = this.players.find((p) => p.id === playerId)?.name ?? '';
    const by = this.players.length > 1 && who ? ` (${who})` : '';
    if (action === 'buy' && item.startsWith('card:')) {
      const card = this.hs.stock.find((c) => item === `card:${c}`);
      if (!card) return 'That card is not for sale';
      if (this.hs.coins < CARD_PRICE) return 'Not enough coins';
      const got = this.takeCard(playerId, card, drop);
      if (!got) return `Your ${CARDS[card].name} is already as strong as it gets`;
      this.hs.coins -= CARD_PRICE;
      this.hs.coinsSpent += CARD_PRICE;
      this.hs.shopLog.push({ item, coins: CARD_PRICE });
      this.note(`🛒 ${CARDS[card].icon} ${got} bought${by}`, 'good');
    } else if (action === 'buy') {
      const def = POWERUPS[item as PowerupId];
      if (!def) return 'Unknown item';
      if (NEXT_HOLE_POWERUPS.includes(def.id) && this.hs.boosts.includes(def.id)) return 'Already bought';
      if (this.hs.coins < def.price) return 'Not enough coins';
      this.hs.coins -= def.price;
      this.hs.coinsSpent += def.price;
      this.hs.shopLog.push({ item: def.id, coins: def.price });
      if (def.id === 'snack') this.recover(2);
      else if (def.id === 'dice') this.hs.rerolls++;
      else this.hs.boosts.push(def.id);
      this.note(`🛒 ${def.icon} ${def.name} bought${by}`, 'good');
    } else {
      if (!isTrinket(item) || !this.has(item)) return 'You don’t have that trinket';
      const price = sellPrice(item, this.lv(item));
      this.removeTrinket(item);
      this.hs.coins += price;
      this.hs.shopLog.push({ item, coins: price, sold: true });
      this.note(`🛒 ${TRINKETS[item].icon} ${TRINKETS[item].name} sold for ${price} coins${by}`, 'info');
    }
    this.changed();
    return null;
  }

  /** The Jittery Glove wobbles every putt a little (unless Steady Hands holds it still). */
  protected override aimShot(playerId: string, e: string, dirX: number, dirZ: number): [number, number] {
    if (!this.has('jitter') || this.combo('steady')) return [dirX, dirZ];
    const r = rng(
      hashString(`jitter:${this.seed}:${this.hs.stage}:${playerId}:${this.shotsThisHole[e] ?? 0}`),
    );
    const a = (r() * 2 - 1) * ((JITTER_DEGREES * Math.PI) / 180);
    const c = Math.cos(a),
      sn = Math.sin(a);
    return [dirX * c - dirZ * sn, dirX * sn + dirZ * c];
  }

  private grant(reward: RewardId): void {
    switch (reward) {
      case 'heal': {
        const n = this.recover(picnicHeal(this.players.length));
        this.note(`❤️ +${n} heart${n === 1 ? '' : 's'}`, 'good');
        break;
      }
      case 'dust':
        this.addDust(12);
        this.note('✨ +12 stardust', 'good');
        break;
      case 'vitality':
        this.hs.maxHearts += 1;
        this.heal(1);
        this.note('💖 +1 max heart', 'good');
        break;
      case 'trinket':
      case 'card':
        this.queue.unshift(reward);
        break;
      case 'gamble': {
        const r = rng(hashString(`gamble:${this.seed}:${this.hs.stage}`));
        const rares = TRINKET_IDS.filter((t) => TRINKETS[t].rare && !isCurse(t) && !this.has(t));
        if (rares.length && r() < 0.4) this.addTrinket(rares[Math.floor(r() * rares.length)]);
        else {
          this.addDust(25);
          this.note('🎲 Mystery box: +25 stardust', 'good');
        }
        break;
      }
    }
  }

  protected override onLock(by: string, left: number): void {
    const boss = this.hole.boss!;
    this.addDust(LOCK_DUST);
    const move = boss.moves[boss.locks.length - left - 1];
    const who = this.players.length > 1 ? `${this.players.find((p) => p.id === by)?.name ?? 'Someone'}: ` : '';
    // One line: a second one straight after would cover the first.
    this.note(
      `🔓 ${who}${left ? `${left} to go.` : 'The cup is open!'}${move ? ` ${move}` : ''}`,
      left ? 'good' : 'epic',
    );
    this.changed();
  }

  protected override onHoleComplete(): void {
    const spec = this.spec;
    const idx = this.hs.stage;
    if (spec.kind === 'rest') {
      if (!this.restClaimed) {
        this.addDust(8);
        this.note('⛳ Sunk it instead: +8 stardust tip', 'info');
      }
    } else {
      const by: Record<string, number> = {};
      let net = 0;
      const small = this.players.length <= SMALL_TEAM;
      const boss = spec.kind === 'boss';
      // A small, fully kitted team needs to beat a boss's par to stay level.
      // Prestige: from the second lap every team does, and more from the fourth.
      const bossPar = boss
        ? Math.max(small && this.clubhousePower() >= STRONG_CLUBHOUSE ? 1 : 0, PRESTIGE.bossPar(this.loop)) +
          STORM.bossPar(this.hs.storm)
        : 0;
      let cleared = false;
      let counted = false;
      let allGood = true;
      let underPar = 0;
      let bankHoled = false;
      for (const e of this.entrants) {
        const res = this.results[e][this.holeIndex];
        const connected = this.players.find((p) => p.id === e)?.connected ?? true;
        if (!res || !connected) {
          by[e] = 0;
          continue;
        }
        counted = true;
        if (!res.pickedUp) cleared = true;
        if (res.pickedUp || res.strokes > res.par) allGood = false;
        if (!res.pickedUp && res.strokes < res.par) underPar++;
        if (!res.pickedUp && res.bankContacts > 0) bankHoled = true;
        let d = res.pickedUp
          ? -Math.max(1, [3, 2, 2, 1][this.lv('overtime')] - (this.crewHas('medic') ? 1 : 0)) -
            PRESTIGE.pickUpHearts(this.loop)
          : res.holeInOne
            ? 2
            : Math.max(-3, Math.min(small || this.loop > 0 ? 1 : 2, res.par - bossPar - res.strokes));
        if (small && !res.pickedUp && d < 0 && spec.sector >= 1) d = Math.max(-3, d - 1);
        // Greedy Gremlin: an over-par hole costs one more heart.
        if (this.has('greed') && !res.pickedUp && res.strokes > res.par) d = Math.max(-4, d - 1);
        // Prestige and hurricanes: every hole over par costs more.
        const more = PRESTIGE.overParHearts(this.loop) + STORM.overPar(this.hs.storm);
        if (more && !res.pickedUp && res.strokes > res.par)
          d = Math.max(-PRESTIGE.maxHoleLoss, d - more);
        if (d > 0) d += this.lv('feeder');
        by[e] = d;
        net += d;
      }
      const block = Math.min(-net, this.lv('shield') + (this.combo('fortress') ? 1 : 0) - this.shieldUsed);
      if (net < 0 && block > 0) {
        this.shieldUsed += block;
        net += block;
        this.note(`🛡️ Bogey Shield blocked ${block > 1 ? `${block} hearts` : 'a heart'}`, 'good');
      }
      if (net < 0 && spec.boosts?.includes('bubble')) {
        this.note(`🫧 The bubble popped: no hearts lost`, 'good');
        net = 0;
      }
      this.hs.hearts = Math.min(this.hs.maxHearts, this.hs.hearts + net);
      this.hs.lastDelta = { by, net };
      if (counted && underPar && this.combo('birdbath')) {
        this.addDust(4 * underPar);
        this.note(`🛁 Bird Bath: +${4 * underPar} stardust`, 'good');
      }
      if (counted && bankHoled && this.combo('trickshot')) {
        const n = this.recover(1);
        if (n) this.note(`🎱 Trick Shot: +${n} ❤️`, 'good');
      }
      // Hot Streak: two holes in a row with the whole team at par or better.
      this.streak = counted && allGood ? this.streak + 1 : 0;
      const hot = this.lv('streak');
      if (hot && this.streak >= 2) {
        this.streak = 0;
        const n = this.recover(hot >= 3 ? 2 : 1);
        if (hot >= 2) this.addDust(5);
        this.note(`🔥 Hot Streak! +${n} ❤️${hot >= 2 ? ', +5 stardust' : ''}`, 'good');
      }
      if (spec.wrong && cleared) this.addDust(WRONG_DUST);
      if (spec.reward) this.grant(spec.reward);
      if (boss && counted && !cleared) {
        // Nobody holed the boss: the run ends here, whatever hearts are left.
        this.lostToBoss = true;
        this.pendingEnd = 'lost';
      } else if (boss) {
        const dust = 15 + PRESTIGE.bossDustPerLoop * this.loop + 10 * this.lv('crown');
        this.addDust(dust);
        const heal = this.recover((small ? 0 : 1) + this.lv('crown'));
        this.note(`☠️ Boss cleared! +${dust} stardust${heal ? `, +${heal} ❤️` : ''}`, 'epic');
      }
      if (!this.pendingEnd && this.hs.hearts <= 0) {
        if (this.hs.secondWind) {
          this.hs.secondWind = false;
          const back = secondWindHearts(this.players.length);
          this.hs.hearts = back;
          this.note(`🔥 Second Wind! Back up with ${back} hearts`, 'epic');
        } else {
          this.hs.hearts = 0;
          this.pendingEnd = 'lost';
        }
      }
    }
    // The last boss of a loop: go round again (prestige) or cash out.
    const lastOfLoop = (idx + 1) % SKELETON.length === 0;
    if (!this.pendingEnd && lastOfLoop && this.hs.daily) this.pendingEnd = 'won';
    else if (!this.pendingEnd && lastOfLoop) this.queue.push('prestige');
    else if (!this.pendingEnd && skeletonAt(idx + 1).kind === 'hole') this.queue.push('route');
    if (this.pendingEnd) this.queue = [];
    this.changed();
  }

  // ------------------------------------------------------------------------------------------
  // Flow: hole end -> choices -> next stage
  // ------------------------------------------------------------------------------------------

  private refreshUndo(): void {
    if (this.crewHas('medic')) this.hs.undo = this.entrants.filter((e) => this.canTakeBack(e));
  }

  override step(): void {
    super.step();
    this.refreshUndo();
    if (this.hs.choice && this.hs.choice.secondsLeft >= 0) {
      this.choiceTimer -= DT;
      const s = Math.max(0, Math.ceil(this.choiceTimer));
      if (s !== this.hs.choice.secondsLeft) this.hs.choice.secondsLeft = s;
      if (this.choiceTimer <= 0) this.resolve();
    }
  }

  override advance(): void {
    if (this.phase !== 'holeEnd' || this.hs.choice) return;
    if (this.pendingEnd) {
      this.hs.result = this.pendingEnd;
      this.phase = 'courseEnd';
      this.note(
        this.pendingEnd === 'won'
          ? this.hs.prestige > 0
            ? `🏆 Cashed out after ${this.hs.prestige + 1} laps of the planets!`
            : this.hs.daily
              ? '🏆 Daily Run finished!'
              : '🏆 You conquered every planet!'
          : this.lostToBoss
            ? '☠️ The boss beat you: nobody holed out'
            : '💔 Out of hearts…',
        this.pendingEnd === 'won' ? 'epic' : 'bad',
      );
      this.events.push({ type: 'courseComplete' });
      this.changed();
      return;
    }
    while (this.queue.length) {
      const next = this.queue.shift()!;
      if (this.openChoice(next)) return;
    }
    this.goNext();
  }

  private goNext(): void {
    const i = this.hs.stage + 1;
    const spec = this.nextSpec ?? this.makeSpec(i, null, null, 0);
    this.nextSpec = null;
    // Shop powerups ride on the next golf hole (Big Cup is part of the hole itself).
    if (spec.kind !== 'rest' && this.hs.boosts.length) {
      spec.boosts = [...this.hs.boosts];
      if (spec.boosts.includes('fairweather') && spec.omen) {
        spec.omen = null;
        this.note('🌤️ Fair Weather: the omen blew over', 'good');
      }
      this.hs.boosts = [];
    }
    this.hs.stages.push(spec);
    this.cfg.holes.push(stageHole(this.seed, i, spec));
    this.hs.stage = i;
    this.startHole(i);
  }

  private openChoice(kind: 'trinket' | 'route' | 'prestige' | 'card'): boolean {
    const options: ChoiceOption[] =
      kind === 'route'
        ? this.routeOptions()
        : kind === 'prestige'
          ? [{ action: 'prestige' }, { action: 'cashout' }]
          : kind === 'card'
            ? this.cardOptions()
            : this.trinketOptions();
    if (!options.length) {
      if (kind === 'trinket') {
        this.hs.dust += 15;
        this.note('🎁 Every trinket is maxed: +15 stardust instead', 'good');
      }
      return false;
    }
    const solo = this.players.length === 1;
    this.hs.choice = {
      kind,
      title:
        kind === 'route'
          ? 'Choose your route'
          : kind === 'prestige'
            ? `Every planet conquered${this.hs.prestige ? ` ×${this.hs.prestige + 1}` : ''}!`
            : kind === 'card'
              ? 'Pick a Club Card'
              : 'Choose a trinket',
      options,
      votes: {},
      secondsLeft: solo ? -1 : VOTE_SECONDS,
    };
    this.choiceTimer = VOTE_SECONDS;
    this.voteOrder = [];
    this.drops = {};
    this.changed();
    return true;
  }

  private routeOptions(): ChoiceOption[] {
    const i = this.hs.stage + 1;
    const r = rng(hashString(`fork:${this.seed}:${i}:${this.rerollsUsed}`));
    const t = stageDepth(i) / 15;
    const n = 2 + (this.rank('cartographer') > 0 ? 1 : 0) + (this.crewHas('scout') ? 1 : 0);
    const out: ChoiceOption[] = [];
    this.optionSpecs = [];
    const used = new Set<RewardId>();
    for (let k = 0; k < n; k++) {
      // Weighted rewards: hurting teams see more picnics; trinkets are the risky prize. (v1.19:
      // half as common as before, and rarer still straight after the team took one.)
      const hurt = 1 - this.hs.hearts / this.hs.maxHearts;
      const justHadOne = this.spec?.reward === 'trinket';
      const weights: [RewardId, number][] = [
        ['heal', 0.6 + hurt * 2],
        ['dust', 1],
        ['trinket', TRINKET_ROUTE_WEIGHT * (justHadOne ? 0.4 : 1)],
        ['vitality', 0.25],
        ['gamble', 0.2],
        ['card', CARD_ROUTE_WEIGHT],
      ];
      const avail = weights.filter(([id]) => !used.has(id));
      const total = avail.reduce((a, [, w]) => a + w, 0);
      let x = r() * total;
      let reward: RewardId = avail[0][0];
      for (const [id, w] of avail) {
        if ((x -= w) <= 0) {
          reward = id;
          break;
        }
      }
      used.add(reward);
      const risky = reward === 'trinket' || reward === 'vitality' || reward === 'gamble';
      const omenChance = (risky ? 0.55 : 0.15) + 0.4 * t;
      const omen = r() < omenChance ? OMEN_IDS[Math.floor(r() * OMEN_IDS.length)] : null;
      const spec = this.makeSpec(i, omen, reward, this.rerollsUsed * 10 + k);
      // Wrong Golf is always the last door, so there is an ordinary way on as well.
      const wrong = k === n - 1 ? wrongAt(this.seed, i) : null;
      if (wrong) {
        spec.wrong = wrong;
        spec.omen = null;
      }
      this.optionSpecs.push(spec);
      const hole = stageHole(this.seed, i, spec);
      out.push({ reward, omen: spec.omen, par: hole.par, name: hole.name, spec: structuredClone(spec) });
    }
    return out;
  }

  private trinketOptions(): ChoiceOption[] {
    const r = rng(
      hashString(
        `draft:${this.seed}:${this.hs.stage}:${this.rerollsUsed}:${this.hs.trinkets.map((t) => this.lv(t)).join('')}`,
      ),
    );
    // New trinkets, plus level-ups of ones the team owns (below max level).
    const pool = TRINKET_IDS.filter((t) => this.lv(t) < maxLevelOf(t));
    // Prestige loops make rare trinkets turn up more.
    const rareWeight = RARE_WEIGHT * (1 + PRESTIGE.rarePerLoop * this.loop);
    let curses = 0;
    const n = Math.min(pool.length, 3 + (this.rank('wide') > 0 ? 1 : 0));
    const out: ChoiceOption[] = [];
    let levelUps = 0;
    while (out.length < n && pool.length) {
      // Rares turn up a quarter as often; each level is rarer than the last (Lv2 uncommon, Lv3 rare).
      // At most one level-up per draft while new trinkets are left to offer.
      const onlyNew = levelUps > 0 && pool.some((t) => this.lv(t) === 0 && !isCurse(t));
      const weights = pool.map(
        (t) =>
          (onlyNew && this.lv(t) > 0 ? 0 : 1) *
          (isCurse(t) ? (curses ? 0 : CURSE_WEIGHT) : TRINKETS[t].rare ? rareWeight : 1) *
          LEVEL_UP_WEIGHT[this.lv(t)],
      );
      let x = r() * weights.reduce((a, b) => a + b, 0);
      let k = -1;
      for (let j = 0; j < pool.length; j++) {
        if (weights[j] <= 0) continue;
        k = j;
        if ((x -= weights[j]) <= 0) break;
      }
      if (k < 0) break;
      const t = pool.splice(k, 1)[0];
      if (this.lv(t) > 0) levelUps++;
      if (isCurse(t)) curses++;
      out.push({ trinket: t, level: this.lv(t) + 1 });
    }
    return out;
  }

  /**
   * A player picks option `i` (solo: applies immediately; co-op: majority vote). Club Cards are
   * everyone's own pick instead; `drop` is the card to give up if their hand is full.
   */
  vote(playerId: string, i: number, drop?: CardId): boolean {
    const c = this.hs.choice;
    if (!c || !Number.isInteger(i) || i < 0 || i >= c.options.length) return false;
    if (!this.players.some((p) => p.id === playerId)) return false;
    c.votes[playerId] = i;
    this.drops[playerId] = drop;
    this.voteOrder = [...this.voteOrder.filter((x) => x !== playerId), playerId];
    this.recount();
    return true;
  }

  /** The option a strict majority of the connected players voted for, if any (3+ connected). */
  majorityOption(): number | null {
    const c = this.hs.choice;
    const voters = this.players.filter((p) => p.connected);
    if (!c || c.kind === 'card' || voters.length <= 2) return null;
    const tally = new Map<number, number>();
    for (const p of voters) {
      const v = c.votes[p.id];
      if (v !== undefined) tally.set(v, (tally.get(v) ?? 0) + 1);
    }
    for (const [opt, n] of tally) if (n * 2 > voters.length) return opt;
    return null;
  }

  /** After a vote or a (dis)connect: decide if everyone has voted, else apply the majority rule. */
  private recount(): void {
    const c = this.hs.choice;
    if (!c) return;
    const voters = this.players.filter((p) => p.connected);
    if (voters.length && voters.every((p) => c.votes[p.id] !== undefined)) {
      this.resolve();
      return;
    }
    const maj = this.majorityOption();
    if (maj === null) delete c.majority;
    else {
      c.majority = maj;
      // Never raise or restart it: only ever cut it down.
      if (c.secondsLeft >= 0 && this.choiceTimer > MAJORITY_SECONDS) {
        this.choiceTimer = MAJORITY_SECONDS;
        c.secondsLeft = MAJORITY_SECONDS;
      }
    }
    this.changed();
  }

  override setConnected(playerId: string, connected: boolean): void {
    super.setConnected(playerId, connected);
    this.recount();
  }

  /** Seconds left on the open choice's countdown (host side, exact). */
  get choiceSecondsLeft(): number {
    return this.hs.choice && this.hs.choice.secondsLeft >= 0 ? Math.max(0, this.choiceTimer) : -1;
  }

  /** Spend a Lucky Dice reroll on the open choice. */
  reroll(playerId: string): boolean {
    const c = this.hs.choice;
    if (!c || this.hs.rerolls <= 0 || !this.players.some((p) => p.id === playerId)) return false;
    if (c.kind === 'prestige') return false;
    this.hs.rerolls--;
    this.rerollsUsed++;
    c.options =
      c.kind === 'route'
        ? this.routeOptions()
        : c.kind === 'card'
          ? this.cardOptions()
          : this.trinketOptions();
    if (!c.options.length) {
      this.hs.choice = null;
      this.advance();
      return true;
    }
    c.votes = {};
    delete c.majority;
    this.voteOrder = [];
    this.choiceTimer = VOTE_SECONDS;
    if (c.secondsLeft >= 0) c.secondsLeft = VOTE_SECONDS;
    this.note('🎲 Rerolled!', 'info');
    this.changed();
    return true;
  }

  private resolve(): void {
    const c = this.hs.choice;
    if (!c) return;
    if (c.kind === 'card') {
      this.hs.choice = null;
      this.dealPicks(c.options, c.votes);
      this.changed();
      this.advance();
      return;
    }
    // Connected players' votes decide (all votes if nobody connected has voted).
    const live = new Set(this.players.filter((p) => p.connected).map((p) => p.id));
    const counted = Object.entries(c.votes).some(([id]) => live.has(id))
      ? Object.entries(c.votes).filter(([id]) => live.has(id))
      : Object.entries(c.votes);
    const tally = new Map<number, number>();
    for (const [, v] of counted) tally.set(v, (tally.get(v) ?? 0) + 1);
    let pick = 0;
    if (tally.size) {
      const best = Math.max(...tally.values());
      const tied = [...tally.entries()].filter(([, n]) => n === best).map(([i]) => i);
      // Tie: the option that got its first vote earliest.
      pick =
        this.voteOrder
          .filter((p) => counted.some(([id]) => id === p))
          .map((p) => c.votes[p])
          .find((v) => tied.includes(v)) ?? tied[0];
    }
    const opt = c.options[pick];
    this.hs.choice = null;
    if (c.kind === 'trinket' && opt.trinket) this.addTrinket(opt.trinket);
    if (c.kind === 'prestige') {
      if (opt.action === 'prestige') {
        this.goRoundAgain();
        this.queue.push('route');
      } else this.pendingEnd = 'won';
    }
    if (c.kind === 'route') this.nextSpec = this.optionSpecs[pick] ?? null;
    // Trinkets picked after a fork was decided still shape that next hole.
    if (this.nextSpec) this.nextSpec.shaping = this.shaping();
    this.changed();
    this.advance();
  }

  /**
   * Prestige: the planets take a max heart and a few trinkets (picked at random, whole, never
   * curses) and pay a bonus of stardust and shop coins; the new lap pays more for everything.
   */
  private goRoundAgain(): void {
    this.hs.prestige++;
    const n = this.hs.prestige;
    this.setMax(this.hs.maxHearts - PRESTIGE.heartTax);
    const r = rng(hashString(`sacrifice:${this.seed}:${n}`));
    const pool = this.hs.trinkets.filter((t) => !isCurse(t));
    const lost: TrinketId[] = [];
    for (let k = 0; k < PRESTIGE.sacrifice(n) && pool.length; k++)
      lost.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    for (const t of lost) this.removeTrinket(t);
    const dust = PRESTIGE.bonusDust * n;
    const coins = PRESTIGE.bonusCoins * n;
    this.hs.dust += dust;
    this.hs.coins += coins;
    this.note(`🌟 Prestige ${n}! The planets turn brutal, and richer (−${PRESTIGE.heartTax} max ❤️)`, 'epic');
    this.note(`✨ Prestige bonus: +${dust} stardust, +${coins} coins, and every lap pays more`, 'good');
    if (lost.length)
      this.note(
        `🔥 The planets took ${lost.map((t) => `${TRINKETS[t].icon} ${TRINKETS[t].name}`).join(', ')}`,
        'bad',
      );
  }

  override score(): ScoreState {
    this.refreshUndo();
    return { ...super.score(), hopper: structuredClone(this.hs) };
  }
}
