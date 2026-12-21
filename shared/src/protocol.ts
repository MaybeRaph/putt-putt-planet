import { z } from 'zod';
import { RULES } from './config';
import { ProfileSchema } from './profile';
import { CARD_IDS } from './hopper/cards';
import { ROLE_IDS } from './hopper/roles';
import { HopperStateSchema, MAX_STAGES, StageSpecSchema } from './hopper/defs';

/**
 * Wire protocol: JSON messages with a `t` discriminator. Every incoming message is validated
 * with these schemas on both ends before it is touched.
 */

const num = z.number().finite();
const id = z.string().min(1).max(64);
const LoadoutSchema = z.record(z.string().max(16), z.string().max(48));
export const ModeSchema = z.enum(['solo', 'relay', 'parallel', 'versus', 'daily', 'hopper']);
export const OnlineModeSchema = z.enum(['relay', 'parallel', 'versus', 'hopper']);

// ---------------------------------------------------------------------------------------------
// Client -> Server
// ---------------------------------------------------------------------------------------------

export const C2S = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('hello'),
    profile: ProfileSchema,
    token: z.string().max(64).optional(),
    /** The sender's CONTENT_VERSION. */
    content: z.number().int().optional(),
  }),
  z.object({ t: z.literal('profile'), profile: ProfileSchema }),
  z.object({ t: z.literal('createRoom') }),
  z.object({ t: z.literal('joinRoom'), code: z.string().regex(/^[A-Za-z0-9]{6}$/) }),
  z.object({ t: z.literal('resume'), token: z.string().min(8).max(64) }),
  z.object({ t: z.literal('leaveRoom') }),
  z.object({ t: z.literal('ready'), ready: z.boolean() }),
  z.object({
    t: z.literal('configure'),
    courseId: id,
    mode: OnlineModeSchema,
    chaos: z.boolean(),
    /** Planet Hopper: the storm level, and whether it is today's Daily Run (missing: as it was). */
    storm: z.number().int().min(-1).max(8).optional(),
    dailyRun: z.boolean().optional(),
  }),
  /** Host only. `force` starts without waiting for everyone to ready up. */
  z.object({ t: z.literal('start'), force: z.boolean().optional() }),
  /** Host only: remove a player from the room. */
  z.object({ t: z.literal('kick'), id }),
  z.object({
    t: z.literal('shot'),
    seq: z.number().int().nonnegative(),
    dir: z.tuple([num, num]),
    power: num,
    /** V2.0: a Club Card played with the putt, and how far a Curve bends (-1 to 1). */
    card: z.enum(CARD_IDS).optional(),
    amount: num.min(-1).max(1).optional(),
  }),
  /** V2.0: a Club Card played without a putt (Brake, Gust, or one that works on a teammate). */
  z.object({
    t: z.literal('cardAct'),
    card: z.enum(CARD_IDS),
    dir: z.tuple([num, num]),
    target: id.optional(),
  }),
  z.object({ t: z.literal('reposition') }),
  z.object({ t: z.literal('next') }),
  z.object({ t: z.literal('emote'), emote: z.string().min(1).max(8) }),
  z.object({ t: z.literal('chat'), text: z.string().min(1).max(RULES.chatMaxLength) }),
  z.object({ t: z.literal('ping'), t0: num, rtt: num.optional() }),
  z.object({ t: z.literal('loadout'), loadout: LoadoutSchema }),
  z.object({ t: z.literal('dailyStart') }),
  z.object({
    t: z.literal('hopperVote'),
    option: z.number().int().min(0).max(8),
    /** Card picks: the card to give up when your hand is full. */
    drop: z.enum(CARD_IDS).optional(),
  }),
  z.object({ t: z.literal('hopperReroll') }),
  /** v1.12 rest-stop shop: buy a powerup or sell a trinket (team coins). */
  z.object({
    t: z.literal('hopperShop'),
    action: z.enum(['buy', 'sell']),
    item: z.string().min(1).max(20),
    drop: z.enum(CARD_IDS).optional(),
  }),
  z.object({ t: z.literal('dailyBoard') }),
  z.object({ t: z.literal('debugTeleport'), pos: z.tuple([num, num, num]) }),
]);
export type C2SMsg = z.infer<typeof C2S>;

// ---------------------------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------------------------

export const RoomPlayerSchema = z.object({
  id,
  name: z.string().max(20),
  ready: z.boolean(),
  connected: z.boolean(),
  ping: num,
  level: z.number().int(),
  /** v1.19: highest Planet Hopper prestige (the name banner). Older hosts leave it out. */
  prestige: z.number().int().min(0).max(999).optional(),
  /** V2.0: the crew role they picked for Planet Hopper (none yet: left out). */
  role: z.enum(ROLE_IDS).optional(),
  loadout: LoadoutSchema,
});
export type RoomPlayer = z.infer<typeof RoomPlayerSchema>;

export const RoomStateSchema = z.object({
  code: z.string(),
  hostId: id,
  phase: z.enum(['lobby', 'playing']),
  courseId: id,
  mode: ModeSchema,
  chaos: z.boolean(),
  /** Planet Hopper: the storm level, the hardest the host may pick, and is it the Daily Run? */
  storm: z.number().int().optional(),
  stormOpen: z.number().int().optional(),
  dailyRun: z.boolean().optional(),
  players: z.array(RoomPlayerSchema).max(RULES.maxPlayers),
});
export type RoomState = z.infer<typeof RoomStateSchema>;

const Kind = z.enum(['coin', 'gem', 'golden', 'crate', 'case']);
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
const e = <T extends string, S extends z.ZodRawShape = {}>(t: T, shape?: S) =>
  z.object({ type: z.literal(t) }).extend((shape ?? {}) as S);
const ent = { ball: z.string(), entrant: z.string() };

export const MatchEventSchema = z.discriminatedUnion('type', [
  e('shot', { ...ent, power: num }),
  e('wall', { ...ent, speed: num }),
  e('bumper', { ...ent, obstacle: z.string() }),
  e('land', { ...ent, speed: num }),
  e('boost', ent),
  e('teleport', { ...ent, obstacle: z.string() }),
  e('water', ent),
  e('oob', ent),
  e('lipout', ent),
  e('sunk', ent),
  e('holed', ent),
  e('rest', ent),
  e('stuck', ent),
  e('collect', { ...ent, item: z.string() }),
  e('lock', { ...ent, lock: z.number().int(), left: z.number().int() }),
  e('swat', { ...ent, obstacle: z.string() }),
  e('skip', ent),
  e('pin', { ...ent, left: z.number().int() }),
  e('half', ent),
  e('card', { ...ent, card: z.enum(CARD_IDS), by: z.string().optional() }),
  e('holeStart', { hole: z.number().int() }),
  e('turn', { player: z.string() }),
  e('penalty', { entrant: z.string(), reason: z.enum(['water', 'oob']) }),
  e('strokeLimit', { entrant: z.string() }),
  e('entrantDone', {
    entrant: z.string(),
    strokes: z.number().int(),
    par: z.number().int(),
    shots: z.number().int().optional(),
    trick: z.number().optional(),
  }),
  e('collected', { item: z.string(), kind: Kind, by: z.string() }),
  e('rescueOffered', { entrant: z.string() }),
  e('holeComplete', { hole: z.number().int() }),
  e('courseComplete'),
  e('note', { text: z.string().max(120), tone: z.enum(['good', 'bad', 'info', 'epic']) }),
  e('hopper'),
]);

const MatchStatsSchema = z.object({
  shots: z.number(),
  power: z.number(),
  wallHits: z.number(),
  hazards: z.number(),
  coins: z.number(),
  gems: z.number(),
  aces: z.number(),
  birdies: z.number(),
  pars: z.number(),
  longest: z.number(),
  rescues: z.number(),
  trick: z.number().optional(),
});

export const ScoreStateSchema = z.object({
  mode: ModeSchema,
  holeIndex: z.number().int(),
  phase: z.enum(['playing', 'holeEnd', 'courseEnd']),
  pars: z.array(z.number().int()),
  entrants: z.array(z.string()),
  card: z.record(z.string(), z.array(z.number().int().nullable())),
  strokesThisHole: z.record(z.string(), z.number().int()),
  done: z.record(z.string(), z.boolean()),
  turn: z.string().nullable(),
  rescue: z.array(z.string()),
  collected: z.array(z.object({ item: z.string(), kind: Kind, hole: z.number().int(), by: z.string() })),
  stats: z.record(z.string(), MatchStatsSchema).optional(),
  broken: z.array(z.object({ lock: z.number().int(), tick: z.number().int() })).max(5).optional(),
  pins: z
    .record(
      z.string(),
      z
        .array(z.object({ pin: z.number().int().min(0).max(9), tick: z.number().int(), dir: num, force: num }))
        .max(10),
    )
    .optional(),
  hopper: HopperStateSchema.optional(),
});

/** Compact ball: [id, x, y, z, vx, vy, vz, phase] with phase 0 rest, 1 moving, 2 sinking, 3 holed. */
export const SnapBallSchema = z.tuple([
  z.string(),
  num,
  num,
  num,
  num,
  num,
  num,
  z.number().int().min(0).max(3),
]);
export const PHASES = ['rest', 'moving', 'sinking', 'holed'] as const;

export const GrantSchema = z.object({
  xpItems: z.array(z.object({ label: z.string(), xp: num })),
  coinItems: z.array(z.object({ label: z.string(), coins: num })),
  xpTotal: num,
  coinsTotal: num,
  startLevel: z.number().int(),
  startXp: num,
  levelsGained: z.array(z.number().int()),
  stars: z.tuple([z.boolean(), z.boolean(), z.boolean()]),
  newStars: z.number().int(),
  unlocked: z.array(z.string()),
  achievements: z.array(z.string()),
  newCollectibles: z.array(z.string()),
  /** Planet Hopper stardust banked from this run. */
  dust: num.optional(),
  /** v1.11: cases found this run (one planet id per case). */
  cases: z.array(z.string().max(20)).max(64).optional(),
});

export const S2C = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('welcome'),
    playerId: id,
    profile: ProfileSchema,
    dev: z.boolean(),
    content: z.number().int().optional(),
  }),
  z.object({ t: z.literal('error'), code: z.string(), message: z.string() }),
  z.object({ t: z.literal('joined'), code: z.string(), token: z.string() }),
  z.object({ t: z.literal('left') }),
  /** The host removed you from the room. */
  z.object({ t: z.literal('kicked'), message: z.string().max(200) }),
  z.object({ t: z.literal('room'), room: RoomStateSchema }),
  z.object({
    t: z.literal('matchStart'),
    courseId: z.string(),
    daily: z.string().nullable(),
    mode: ModeSchema,
    chaos: z.boolean(),
    players: z.array(z.object({ id, name: z.string() })),
    holeIndex: z.number().int(),
    tick: z.number().int(),
    st: z.number().int(),
    /** Planet Hopper: enough to regenerate every hole played so far. */
    hopper: z.object({ seed: z.number().int(), stages: z.array(StageSpecSchema).max(MAX_STAGES) }).optional(),
  }),
  /** `tick` = hole-local sim tick (obstacle clock); `st` = monotonic server tick (clock sync). */
  z.object({
    t: z.literal('snap'),
    hole: z.number().int(),
    tick: z.number().int(),
    st: z.number().int(),
    balls: z.array(SnapBallSchema),
  }),
  z.object({
    t: z.literal('ev'),
    hole: z.number().int(),
    tick: z.number().int(),
    st: z.number().int(),
    events: z.array(MatchEventSchema),
  }),
  /** The lobby's practice green: every ball, plus what happened since the last one. */
  z.object({
    t: z.literal('green'),
    st: z.number().int(),
    tick: z.number().int(),
    balls: z.array(SnapBallSchema).max(RULES.maxPlayers),
    events: z.array(MatchEventSchema).max(200),
  }),
  z.object({ t: z.literal('score'), score: ScoreStateSchema }),
  z.object({ t: z.literal('matchEnd'), score: ScoreStateSchema }),
  z.object({ t: z.literal('rewards'), profile: ProfileSchema, grant: GrantSchema }),
  z.object({ t: z.literal('profile'), profile: ProfileSchema }),
  z.object({ t: z.literal('emote'), from: id, emote: z.string() }),
  z.object({ t: z.literal('chat'), from: id, name: z.string(), text: z.string() }),
  z.object({ t: z.literal('pong'), t0: num }),
  z.object({
    t: z.literal('dailyBoard'),
    date: z.string(),
    par: z.number().int(),
    entries: z.array(z.object({ name: z.string(), strokes: z.number().int(), id: z.string() })),
  }),
]);
export type S2CMsg = z.infer<typeof S2C>;

export function parseC2S(raw: unknown): C2SMsg | null {
  const r = C2S.safeParse(raw);
  return r.success ? r.data : null;
}

export function parseS2C(raw: unknown): S2CMsg | null {
  const r = S2C.safeParse(raw);
  return r.success ? r.data : null;
}

// ---------------------------------------------------------------------------------------------
// Chat filter (stub): masks a small word list; swap for a real service in production.
// ---------------------------------------------------------------------------------------------
const BLOCKED = ['damn', 'hell', 'crap', 'stupid', 'idiot', 'dumb', 'shit', 'fuck', 'bitch', 'ass'];
const BLOCK_RE = new RegExp(`\\b(${BLOCKED.join('|')})\\w*`, 'gi');

export function filterChat(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex -- intentionally strips control characters
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, RULES.chatMaxLength)
      .replace(BLOCK_RE, (m) => m[0] + '*'.repeat(m.length - 1))
  );
}

export function sanitizeName(name: string): string {
  const n = filterChat(name).replace(/[<>]/g, '').slice(0, 20).trim();
  return n || 'Golfer';
}
