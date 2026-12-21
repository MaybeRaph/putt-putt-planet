import type {
  BallPhase,
  BrokenLock,
  PinFall,
  CardId,
  CardPlay,
  Course,
  GameMode,
  HeldCard,
  HopperState,
  Loadout,
  MatchEvent,
  ScoreState,
  Vec3,
} from '@ppp/shared';
import type { EventBus } from './EventBus';

/** Ball state ready for rendering (already interpolated). */
export interface RenderBall {
  id: string;
  pos: Vec3;
  vel: Vec3;
  phase: BallPhase;
}

export interface SessionPlayer {
  id: string;
  name: string;
  loadout: Loadout;
  connected: boolean;
  ping?: number;
  isHost?: boolean;
  level?: number;
}

export interface CourseEndInfo {
  score: ScoreState;
}

export interface SessionEvents {
  match: MatchEvent;
  courseEnd: CourseEndInfo;
  chat: { from: string; name: string; text: string };
  emote: { from: string; emote: string };
  players: SessionPlayer[];
  disconnected: { reason: string };
}

/**
 * The Playing scene talks only to a Session. LocalSession runs the shared Match in the
 * browser (solo/offline); RemoteSession mirrors the authoritative server.
 */
export interface Session {
  readonly kind: 'local' | 'remote';
  /** The lobby's practice green: no scores, intro, pause or hole end. */
  readonly practice?: boolean;
  readonly mode: GameMode;
  readonly course: Course;
  readonly localPlayerId: string;
  readonly bus: EventBus<SessionEvents>;
  readonly holeIndex: number;
  update(dt: number): void;
  renderBalls(): RenderBall[];
  /** Obstacle clock (seconds since hole start) for kinematic machinery. */
  obstacleTime(): number;
  /** Boss holes: the locks broken so far on this hole. */
  broken(): BrokenLock[];
  /** Bowling holes: the pins down on a player's lane, in the order they fell. */
  pins(entrant: string): PinFall[];
  activeItems(): Set<string>;
  score(): ScoreState;
  players(): SessionPlayer[];
  myEntrant(): string;
  canShoot(): boolean;
  /** Take the putt, perhaps with a Club Card. */
  shoot(dirX: number, dirZ: number, power: number, play?: CardPlay): void;
  /** The Club Cards I may play now (empty where there are none). */
  hand(): HeldCard[];
  /** The Planet Hopper run, live (null in every other mode). */
  run(): HopperState | null;
  /** Play a card without putting: on my rolling ball, or on a teammate (`target`). */
  act(card: CardId, dirX: number, dirZ: number, target?: string): void;
  /** The Card Green: step to another hole. */
  readonly lab?: { count: number; go(by: number): void };
  reposition(): void;
  /** Skip the hole-end wait (solo / host). */
  advance(): void;
  debugTeleport(pos: Vec3): void;
  sendEmote(id: string): void;
  sendChat(text: string): void;
  /** Planet Hopper: vote for a fork/trinket option, or spend a reroll. */
  /** (`drop`: the Club Card to give up for the new one, if my hand is full.) */
  hopperVote(option: number, drop?: CardId): void;
  hopperReroll(): void;
  /** v1.12 rest-stop shop. Local sessions answer with an error message (or null); online the host does. */
  hopperShop(action: 'buy' | 'sell', item: string, drop?: CardId): string | null;
  /** Network stats for the debug overlay. */
  netStats(): Record<string, string | number>;
  timeScale: number;
  dispose(): void;
}
