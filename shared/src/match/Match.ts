import { DT, PHYSICS, RULES } from '../config';
import type { CollectibleKind, Hole, Vec3 } from '../schema';
import { progressAlong } from '../math';
import { Combo } from '../tricks';
import { Simulation, type BallState, type SimEvent } from '../sim/Simulation';
import type { BrokenLock } from '../sim/boss';
import { CARDS, type CardId, type CardPlay, type HeldCard } from '../hopper/cards';
import type { HopperState } from '../hopper/defs';

export type GameMode = 'solo' | 'relay' | 'parallel' | 'versus' | 'daily' | 'hopper';

export const MODE_INFO: Record<GameMode, { label: string; desc: string; online: boolean }> = {
  solo: { label: 'Solo', desc: 'Just you and the course.', online: false },
  relay: { label: 'Co-op Relay', desc: 'One ball, take turns. Beat par as a team.', online: true },
  parallel: {
    label: 'Co-op Parallel',
    desc: 'Everyone plays at once. Team score is the total.',
    online: true,
  },
  versus: { label: 'Casual Versus', desc: 'Everyone plays at once. Lowest score wins.', online: true },
  daily: { label: 'Daily Challenge', desc: 'One seeded hole, one global leaderboard.', online: false },
  hopper: {
    label: 'Planet Hopper',
    desc: 'Roguelike run: endless new holes, shared hearts, trinkets and omens.',
    online: true,
  },
};

export interface MatchPlayer {
  id: string;
  name: string;
  connected: boolean;
}

export interface MatchConfig {
  mode: GameMode;
  holes: Hole[];
  players: { id: string; name: string }[];
  chaos?: boolean;
  /** Seconds between hole end and next hole (0 = wait for advance()). */
  holeEndDelay?: number;
}

/** Per entrant per hole. */
export interface HoleResult {
  strokes: number;
  par: number;
  holeInOne: boolean;
  penalties: number;
  pickedUp: boolean;
  /** Wall/bumper contacts on the stroke that sank the ball (for "Bank Shot"). */
  bankContacts: number;
  /** Trick-shot points of the putt that dropped (absent from older hosts). */
  trick?: number;
}

/** v1.12 per-entrant stats over the whole match, for the end-of-game awards. */
export interface MatchStats {
  shots: number;
  /** Sum of shot powers (0-1), for the average. */
  power: number;
  wallHits: number;
  hazards: number;
  coins: number;
  gems: number;
  aces: number;
  birdies: number;
  pars: number;
  /** Longest putt sunk, metres from where it was struck to the cup. */
  longest: number;
  rescues: number;
  /** Best single trick shot holed this match, in points (absent from older hosts). */
  trick?: number;
}

export const emptyStats = (): MatchStats => ({
  shots: 0,
  power: 0,
  wallHits: 0,
  hazards: 0,
  coins: 0,
  gems: 0,
  aces: 0,
  birdies: 0,
  pars: 0,
  longest: 0,
  rescues: 0,
  trick: 0,
});

export interface CollectedItem {
  item: string;
  kind: CollectibleKind;
  hole: number;
  by: string; // player id
}

export type MatchEvent =
  | (SimEvent & { entrant: string })
  | { type: 'holeStart'; hole: number }
  | { type: 'turn'; player: string }
  | { type: 'penalty'; entrant: string; reason: 'water' | 'oob' }
  | { type: 'strokeLimit'; entrant: string }
  /** `shots`: putts actually struck on the hole (a true hole-in-one is one shot, one stroke). */
  /** `trick`: trick-shot points of the putt that dropped (0 for none; absent from older hosts). */
  | { type: 'entrantDone'; entrant: string; strokes: number; par: number; shots?: number; trick?: number }
  | { type: 'collected'; item: string; kind: CollectibleKind; by: string }
  | { type: 'rescueOffered'; entrant: string }
  | { type: 'holeComplete'; hole: number }
  | { type: 'note'; text: string; tone: 'good' | 'bad' | 'info' | 'epic' }
  | { type: 'hopper' }
  | { type: 'courseComplete' };

export interface ScoreState {
  mode: GameMode;
  holeIndex: number;
  phase: MatchPhase;
  pars: number[];
  entrants: string[];
  /** entrant -> strokes per hole (null = not played yet). */
  card: Record<string, (number | null)[]>;
  strokesThisHole: Record<string, number>;
  done: Record<string, boolean>;
  turn: string | null;
  rescue: string[];
  collected: CollectedItem[];
  /** Planet Hopper run state (hopper mode only). */
  hopper?: HopperState;
  /** v2.0 boss holes: the locks broken so far, in order (see sim/boss.ts). */
  broken?: BrokenLock[];
  /** v1.12 per-entrant match stats (awards). Optional: older hosts don't send them. */
  stats?: Record<string, MatchStats>;
}

export type MatchPhase = 'playing' | 'holeEnd' | 'courseEnd';

export class Match {
  readonly cfg: MatchConfig;
  readonly players: MatchPlayer[];
  readonly entrants: string[];
  sim!: Simulation;
  holeIndex = -1;
  phase: MatchPhase = 'playing';
  turnIndex = 0;
  turn: string | null = null;
  readonly card: Record<string, (number | null)[]> = {};
  readonly results: Record<string, HoleResult[]> = {};
  strokes: Record<string, number> = {};
  done: Record<string, boolean> = {};
  rescue = new Set<string>();
  readonly collected: CollectedItem[] = [];
  readonly events: MatchEvent[] = [];
  /** player id -> number of shots taken (for stats in relay). */
  readonly shotsBy: Record<string, number> = {};
  protected holeEndTimer = 0;
  protected lastShooter: Record<string, string> = {};
  protected bankContacts: Record<string, number> = {};
  protected penalties: Record<string, number> = {};
  /** Putts struck this hole per entrant (penalties and gimmes not included). */
  protected shotsThisHole: Record<string, number> = {};
  private shotFrom: Record<string, Vec3> = {};
  /** The trick combo of each entrant's current putt. */
  private combos: Record<string, Combo> = {};
  readonly stats: Record<string, MatchStats> = {};

  constructor(cfg: MatchConfig) {
    this.cfg = cfg;
    this.players = cfg.players.map((p) => ({ ...p, connected: true }));
    this.entrants = cfg.mode === 'relay' ? ['team'] : cfg.players.map((p) => p.id);
    for (const e of this.entrants) {
      this.card[e] = cfg.holes.map(() => null);
      this.results[e] = [];
      this.stats[e] = emptyStats();
    }
    for (const p of this.players) this.shotsBy[p.id] = 0;
  }

  get hole(): Hole {
    return this.cfg.holes[this.holeIndex];
  }

  entrantOf(playerId: string): string | null {
    if (!this.players.some((p) => p.id === playerId)) return null;
    return this.cfg.mode === 'relay' ? 'team' : playerId;
  }

  strokeLimit(): number {
    return this.hole.par + RULES.strokeLimitOverPar;
  }

  startHole(index: number): void {
    this.sim?.dispose();
    this.holeIndex = index;
    this.phase = 'playing';
    const collectedIds = new Set(this.collected.map((c) => c.item));
    const hole = this.cfg.holes[index];
    this.sim = new Simulation(hole, {
      ballsCollide: !!this.cfg.chaos && this.entrants.length > 1,
      safeTee: true,
      activeCollectibles: hole.collectibles.filter((c) => !collectedIds.has(c.id)).map((c) => c.id),
    });
    this.strokes = {};
    this.done = {};
    this.rescue.clear();
    this.bankContacts = {};
    this.combos = {};
    this.penalties = {};
    this.shotsThisHole = {};
    for (const e of this.entrants) {
      this.shotsThisHole[e] = 0;
      this.sim.addBall(e);
      this.strokes[e] = 0;
      this.done[e] = false;
      this.penalties[e] = 0;
      this.bankContacts[e] = 0;
    }
    this.events.push({ type: 'holeStart', hole: index });
    if (this.cfg.mode === 'relay') {
      this.turnIndex = index % this.players.length;
      this.turnIndex = this.nextConnectedIndex(this.turnIndex - 1);
      this.turn = this.players[this.turnIndex]?.id ?? null;
      if (this.turn) this.events.push({ type: 'turn', player: this.turn });
    } else {
      this.turn = null;
    }
  }

  /**
   * Someone joins a match that is already under way (with the room's invite code). They tee off on
   * the hole in play, or on the next one if this hole is already over; the holes before count as
   * not played for them. In relay they join the team's rotation.
   */
  addPlayer(p: { id: string; name: string }): void {
    if (this.players.some((x) => x.id === p.id)) return;
    this.players.push({ ...p, connected: true });
    this.shotsBy[p.id] = 0;
    if (this.cfg.mode === 'relay') {
      if (this.turn === null) this.advanceTurn();
      return;
    }
    const e = p.id;
    this.entrants.push(e);
    this.card[e] = this.cfg.holes.map(() => null);
    this.results[e] = [];
    this.stats[e] = emptyStats();
    this.shotsThisHole[e] = 0;
    this.strokes[e] = 0;
    this.penalties[e] = 0;
    this.bankContacts[e] = 0;
    if (this.phase === 'playing' && this.sim) {
      this.sim.addBall(e);
      this.done[e] = false;
    } else {
      // Between holes: they start with everyone else on the next one.
      this.done[e] = true;
    }
  }

  private nextConnectedIndex(from: number): number {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (((from + k) % n) + n) % n;
      if (this.players[i].connected) return i;
    }
    return (((from + 1) % n) + n) % n;
  }

  canShoot(playerId: string): boolean {
    if (this.phase !== 'playing') return false;
    const e = this.entrantOf(playerId);
    if (!e || this.done[e]) return false;
    if (this.cfg.mode === 'relay' && this.turn !== playerId) return false;
    return this.sim.getBall(e)?.phase === 'rest';
  }

  /** The Club Cards this player may play right now (none outside Planet Hopper). */
  hand(_playerId: string): HeldCard[] {
    return [];
  }

  /** The card each entrant has played on their current putt, if any (one card a putt). */
  protected readonly cardPlayed: Record<string, CardId | null> = {};

  /** The card in a player's hand, if it is this kind and may be played right now. */
  private playable(playerId: string, card: CardId, when: 'putt' | 'roll' | 'now'): HeldCard | null {
    const held = this.hand(playerId).find((c) => c.card === card);
    return held && CARDS[card].when === when && this.mayPlay(playerId, held) ? held : null;
  }

  /** Hooks for Planet Hopper: sparks, the crew cards, and a Beacon on the next putt. */
  protected mayPlay(_playerId: string, _held: HeldCard): boolean {
    return true;
  }
  protected onCardPlayed(_playerId: string, _held: HeldCard): void {}
  protected playNow(_playerId: string, _card: CardId, _target: string): boolean {
    return false;
  }
  protected beaconOn(_e: string): boolean {
    return false;
  }

  shoot(playerId: string, dirX: number, dirZ: number, power: number, play?: CardPlay): boolean {
    if (!this.canShoot(playerId)) return false;
    // A card they can't play is left out: the putt itself still counts.
    const held = play ? this.playable(playerId, play.card, 'putt') : null;
    const shot = held ? { card: held.card, amount: play!.amount, level: held.level } : undefined;
    const e = this.entrantOf(playerId)!;
    [dirX, dirZ] = this.aimShot(playerId, e, dirX, dirZ);
    const from = this.sim.getBall(e)?.pos;
    if (!this.sim.shoot(e, dirX, dirZ, power, shot, this.beaconOn(e))) return false;
    this.cardPlayed[e] = held?.card ?? null;
    if (from) this.shotFrom[e] = [from[0], from[1], from[2]];
    this.shotsThisHole[e] = (this.shotsThisHole[e] ?? 0) + 1;
    const st = this.stats[e];
    if (st) {
      st.shots++;
      st.power += power;
    }
    this.strokes[e]++;
    this.shotsBy[playerId] = (this.shotsBy[playerId] ?? 0) + 1;
    this.lastShooter[e] = playerId;
    this.bankContacts[e] = 0;
    this.combos[e]?.reset();
    this.rescue.delete(e);
    if (held) this.onCardPlayed(playerId, held);
    return true;
  }

  /**
   * Play a card without putting: on your ball while it rolls (one card a putt), or one that works
   * by itself, perhaps on a teammate (`target`).
   */
  act(playerId: string, card: CardId, dirX: number, dirZ: number, target = playerId): boolean {
    const e = this.entrantOf(playerId);
    if (!e || this.phase !== 'playing') return false;
    if (CARDS[card].when === 'now') {
      const now = this.playable(playerId, card, 'now');
      if (!now || !this.playNow(playerId, card, target)) return false;
      this.onCardPlayed(playerId, now);
      return true;
    }
    if (this.done[e] || this.cardPlayed[e] || this.lastShooter[e] !== playerId) return false;
    const held = this.playable(playerId, card, 'roll');
    if (!held || !this.sim.act(e, card, dirX, dirZ, held.level)) return false;
    this.cardPlayed[e] = card;
    this.onCardPlayed(playerId, held);
    return true;
  }

  /** Free reposition onto the authored path when the ball got stuck. */
  reposition(playerId: string): boolean {
    const e = this.entrantOf(playerId);
    if (!e || !this.rescue.has(e)) return false;
    const ball = this.sim.getBall(e);
    if (!ball || ball.phase !== 'rest') return false;
    this.sim.placeBall(e, rescuePoint(this.hole.path, ball.pos));
    this.rescue.delete(e);
    if (this.stats[e]) this.stats[e].rescues++;
    return true;
  }

  setConnected(playerId: string, connected: boolean): void {
    const p = this.players.find((x) => x.id === playerId);
    if (!p) return;
    p.connected = connected;
    if (
      this.cfg.mode === 'relay' &&
      !connected &&
      this.turn === playerId &&
      this.sim.getBall('team')?.phase === 'rest'
    ) {
      this.advanceTurn();
    }
    if (this.cfg.mode === 'relay' && connected && this.turn === null) this.advanceTurn();
  }

  private advanceTurn(): void {
    if (this.cfg.mode !== 'relay') return;
    if (!this.players.some((p) => p.connected)) {
      this.turn = null;
      return;
    }
    this.turnIndex = this.nextConnectedIndex(this.turnIndex);
    this.turn = this.players[this.turnIndex].id;
    this.events.push({ type: 'turn', player: this.turn });
  }

  step(): void {
    if (this.phase === 'courseEnd') return;
    if (this.phase === 'holeEnd') {
      this.sim.step();
      this.drainSim();
      if (this.cfg.holeEndDelay !== 0) {
        this.holeEndTimer -= DT;
        if (this.holeEndTimer <= 0) this.advance();
      }
      return;
    }
    this.sim.step();
    this.drainSim();
    this.checkHoleEnd();
  }

  private drainSim(): void {
    for (const ev of this.sim.events.splice(0)) {
      const e = ev.ball;
      this.events.push({ ...ev, entrant: e });
      (this.combos[e] ??= new Combo()).add(ev);
      switch (ev.type) {
        case 'wall':
        case 'bumper':
          this.bankContacts[e] = (this.bankContacts[e] ?? 0) + 1;
          if (this.stats[e]) this.stats[e].wallHits++;
          break;
        case 'water':
        case 'oob':
          {
            if (this.stats[e]) this.stats[e].hazards++;
            const pen = this.hazardPenalty(e);
            this.strokes[e] += pen;
            this.penalties[e] += pen;
            if (pen) this.events.push({ type: 'penalty', entrant: e, reason: ev.type });
          }
          this.afterBallStopped(e);
          break;
        case 'rest':
          if (this.restCountsAsHoled(e)) this.finishEntrant(e, false, this.gimmeStrokes(), true);
          else this.afterBallStopped(e);
          break;
        case 'stuck':
          this.rescue.add(e);
          this.events.push({ type: 'rescueOffered', entrant: e });
          this.afterBallStopped(e);
          break;
        case 'holed':
          this.finishEntrant(e, false);
          break;
        case 'collect': {
          const c = this.hole.collectibles.find((x) => x.id === ev.item);
          if (c) {
            const by = this.lastShooter[e] ?? (this.cfg.mode === 'relay' ? this.players[0].id : e);
            this.collected.push({ item: c.id, kind: c.kind, hole: this.holeIndex, by });
            if (this.stats[e] && c.kind === 'coin') this.stats[e].coins++;
            if (this.stats[e] && (c.kind === 'gem' || c.kind === 'golden')) this.stats[e].gems++;
            this.events.push({ type: 'collected', item: c.id, kind: c.kind, by });
            this.onCollected(c.id, c.kind, by);
          }
          break;
        }
        case 'lock':
          this.onLock(this.lastShooter[e] ?? e, ev.left);
          break;
        default:
          break;
      }
    }
  }

  /** A player broke one of a boss's locks. */
  protected onLock(_by: string, _left: number): void {}

  protected afterBallStopped(e: string): void {
    if (this.done[e] || this.phase !== 'playing') return;
    if (this.strokes[e] >= this.strokeLimit()) {
      this.sim.pickUp(e);
      this.events.push({ type: 'strokeLimit', entrant: e });
      this.finishEntrant(e, true);
      return;
    }
    if (this.cfg.mode === 'relay') this.advanceTurn();
  }

  /** Hooks for rule variants (Planet Hopper trinkets/omens). */
  /** The direction a putt actually goes (Planet Hopper's Jittery Glove wobbles it). */
  protected aimShot(_playerId: string, _e: string, dirX: number, dirZ: number): [number, number] {
    return [dirX, dirZ];
  }
  protected hazardPenalty(_e: string): number {
    return RULES.hazardPenalty;
  }
  /** A ball came to rest: return true to count it as holed ("gimme"). */
  protected restCountsAsHoled(_e: string): boolean {
    return false;
  }
  /** Strokes added when a resting ball is given as holed (a tap-in). */
  protected gimmeStrokes(): number {
    return 1;
  }
  /** Final stroke count for an entrant that holed out. */
  protected holedStrokes(_e: string, strokes: number): number {
    return strokes;
  }
  protected onCollected(_item: string, _kind: CollectibleKind, _by: string): void {}
  /** Called once when every entrant is done, before the holeComplete event. */
  protected onHoleComplete(): void {}

  protected finishEntrant(e: string, pickedUp: boolean, extraStrokes = 0, gimme = false): void {
    if (this.done[e]) return;
    this.done[e] = true;
    if (gimme) {
      this.strokes[e] += extraStrokes;
      this.sim.pickUp(e);
      this.events.push({ type: 'sunk', ball: e, entrant: e });
      this.events.push({ type: 'holed', ball: e, entrant: e });
    }
    const strokes = pickedUp ? this.strokeLimit() : Math.max(1, this.holedStrokes(e, this.strokes[e]));
    this.strokes[e] = strokes;
    this.card[e][this.holeIndex] = strokes;
    const shots = this.shotsThisHole[e] ?? 0;
    // A real ace: one putt struck and it dropped (not a bank-shot refund down to 1, not a gimme).
    const ace = !pickedUp && !gimme && strokes === 1 && shots === 1;
    let trick = 0;
    const from = this.shotFrom[e];
    if (!pickedUp && !gimme && from) {
      const combo = (this.combos[e] ??= new Combo());
      const cup = this.hole.cup;
      combo.finish(
        Math.hypot(from[0] - cup[0], from[2] - cup[2]),
        ace,
        this.strokes[e] >= this.strokeLimit(),
      );
      trick = combo.score;
    }
    this.results[e][this.holeIndex] = {
      strokes,
      par: this.hole.par,
      holeInOne: ace,
      penalties: this.penalties[e],
      pickedUp,
      bankContacts: pickedUp ? 0 : this.bankContacts[e],
      trick,
    };
    const st = this.stats[e];
    if (st && !pickedUp) {
      if (ace) st.aces++;
      if (strokes < this.hole.par) st.birdies++;
      else if (strokes === this.hole.par) st.pars++;
      st.trick = Math.max(st.trick ?? 0, trick);
      if (from && !gimme) {
        const cup = this.hole.cup;
        st.longest = Math.max(
          st.longest,
          Math.round(Math.hypot(from[0] - cup[0], from[2] - cup[2]) * 10) / 10,
        );
      }
    }
    this.events.push({ type: 'entrantDone', entrant: e, strokes, par: this.hole.par, shots, trick });
  }

  protected checkHoleEnd(): void {
    const activeEntrants = this.entrants.filter((e) => this.isEntrantActive(e));
    if (activeEntrants.length === 0) return; // everyone disconnected: wait
    if (!activeEntrants.every((e) => this.done[e])) return;
    // Entrants that are disconnected and unfinished get the stroke limit.
    for (const e of this.entrants)
      if (!this.done[e]) {
        this.sim.pickUp(e);
        this.finishEntrant(e, true);
      }
    this.phase = 'holeEnd';
    this.holeEndTimer = this.cfg.holeEndDelay ?? RULES.holeEndDelay;
    this.onHoleComplete();
    this.events.push({ type: 'holeComplete', hole: this.holeIndex });
  }

  private isEntrantActive(e: string): boolean {
    if (e === 'team') return this.players.some((p) => p.connected);
    return this.players.find((p) => p.id === e)?.connected ?? false;
  }

  /** Move to the next hole, or finish the course. */
  advance(): void {
    if (this.phase !== 'holeEnd') return;
    if (this.holeIndex + 1 < this.cfg.holes.length) {
      this.startHole(this.holeIndex + 1);
    } else {
      this.phase = 'courseEnd';
      this.events.push({ type: 'courseComplete' });
    }
  }

  balls(): BallState[] {
    return this.sim.ballIds().map((id) => this.sim.getBall(id)!);
  }

  score(): ScoreState {
    return {
      mode: this.cfg.mode,
      holeIndex: this.holeIndex,
      phase: this.phase,
      pars: this.cfg.holes.map((h) => h.par),
      entrants: this.entrants,
      card: structuredClone(this.card),
      strokesThisHole: { ...this.strokes },
      done: { ...this.done },
      turn: this.turn,
      rescue: [...this.rescue],
      collected: [...this.collected],
      stats: structuredClone(this.stats),
      ...(this.hole?.boss ? { broken: this.sim.broken.map((b) => ({ ...b })) } : {}),
    };
  }

  dispose(): void {
    this.sim?.dispose();
  }
}

/** Closest point on the authored path, slightly ahead, resting on it. */
export function rescuePoint(path: Vec3[], from: Vec3): Vec3 {
  const { along } = progressAlong(path, from);
  let acc = 0;
  const target = Math.max(0, along);
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1];
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (acc + l >= target || i === path.length - 2) {
      const t = l > 0 ? Math.min(1, (target - acc) / l) : 0;
      return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t + PHYSICS.ballRadius + 0.02,
        a[2] + (b[2] - a[2]) * t,
      ];
    }
    acc += l;
  }
  const last = path[path.length - 1];
  return [last[0], last[1] + PHYSICS.ballRadius + 0.02, last[2]];
}
