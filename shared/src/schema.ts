import { z } from 'zod';

/**
 * Course schema. Courses are authored as TypeScript data (see ./courses) using builder helpers,
 * but anything that parses with `CourseSchema` (e.g. a hand-written .json file) is loadable.
 * Angles are radians. Y is up. Sizes are full extents (not half extents).
 */

const num = z.number().finite();
export const Vec3Schema = z.tuple([num, num, num]);
export const Vec2Schema = z.tuple([num, num]);
export type Vec3 = z.infer<typeof Vec3Schema>;
export type Vec2 = z.infer<typeof Vec2Schema>;

export const SurfaceSchema = z.enum(['grass', 'sand', 'ice', 'sticky', 'rubber', 'metal', 'candy', 'slick', 'frost', 'rime']);

export const SolidSchema = z.object({
  /**
   * ribbon: a smooth strip along `path` (slides, spirals, curves); size = [unused, thickness, width].
   * dome: a low mound; center = middle of its base on the floor, size = [diameter, height, diameter].
   * funnel: a basin with a hole in its middle; center = middle of the rim at rim height,
   * size = [rim diameter, depth, hole diameter].
   */
  shape: z.enum(['box', 'cylinder', 'ribbon', 'dome', 'funnel']),
  /** floor: walkable, checker-rendered. wall: rail. block: solid obstacle. */
  role: z.enum(['floor', 'wall', 'block']),
  center: Vec3Schema,
  /** box: [sx, sy, sz]; cylinder: [diameter, height, diameter]. */
  size: Vec3Schema,
  /** Euler XYZ rotation. */
  rot: Vec3Schema.default([0, 0, 0]),
  surface: SurfaceSchema.default('grass'),
  restitution: num.optional(),
  color: z.string().optional(),
  /** false: no earth skirt drawn under this floor (tracks that pass over other tracks). */
  skirt: z.boolean().optional(),
  /** Ribbon centreline (top surface). */
  path: z.array(Vec3Schema).optional(),
  /** Ribbon edge lines (top surface), when the strip isn't a plain centreline widened. */
  left: z.array(Vec3Schema).optional(),
  right: z.array(Vec3Schema).optional(),
});
export type Solid = z.infer<typeof SolidSchema>;

export const ZoneSchema = z.object({
  kind: z.enum(['sand', 'ice', 'sticky', 'boost', 'conveyor', 'water', 'lowGravity', 'oneWay', 'spring']),
  center: Vec3Schema,
  size: Vec3Schema,
  rotY: num.default(0),
  /** Direction (radians around Y, 0 = +X) for boost / conveyor / oneWay. */
  dir: num.default(0),
  /** boost: target speed; conveyor: acceleration; lowGravity: gravity multiplier; spring: launch speed up. */
  strength: num.default(1),
  /** Boss holes: only there once this many locks are broken. */
  wave: z.number().int().min(1).max(5).optional(),
});
export type Zone = z.infer<typeof ZoneSchema>;

const ObstacleBase = {
  id: z.string(),
  phase: num.default(0),
  /** Boss holes: it joins in once this many locks are broken. */
  wave: z.number().int().min(1).max(5).optional(),
  /** Boss holes: how fast its clock runs after each lock (instead of the boss's own `pace`). */
  pace: z.array(num).min(1).max(6).optional(),
};

export const ObstacleSchema = z.discriminatedUnion('type', [
  z.object({
    ...ObstacleBase,
    type: z.literal('windmill'),
    /** Centre of the base, at floor level. */
    pos: Vec3Schema,
    /** Direction the fairway runs through the tunnel. */
    rotY: num.default(0),
    speed: num.default(1.2),
    bladeLength: num.default(1.9),
    tunnelWidth: num.default(0.75),
    baseWidth: num.default(2.4),
    color: z.string().optional(),
  }),
  z.object({
    ...ObstacleBase,
    type: z.literal('spinner'),
    pos: Vec3Schema,
    length: num.default(2),
    arms: z.number().int().min(1).max(4).default(2),
    speed: num.default(1),
    height: num.default(0.35),
    thickness: num.default(0.18),
    /**
     * Sweep back and forth this far (radians) either side of `facing` instead of turning full
     * circle; `speed` is then the fastest it moves. A full circle in a ring can carry a ball for ever.
     */
    swing: num.optional(),
    facing: num.optional(),
  }),
  z.object({
    ...ObstacleBase,
    type: z.literal('mover'),
    size: Vec3Schema,
    from: Vec3Schema,
    to: Vec3Schema,
    /** Seconds for a full back-and-forth cycle. */
    period: num.default(4),
    rotY: num.default(0),
    role: z.enum(['floor', 'block']).default('block'),
  }),
  z.object({
    ...ObstacleBase,
    type: z.literal('bumper'),
    pos: Vec3Schema,
    radius: num.default(0.35),
    height: num.default(0.4),
    strength: num.default(1),
  }),
  z.object({
    ...ObstacleBase,
    type: z.literal('teleporter'),
    a: Vec3Schema,
    b: Vec3Schema,
    exitDir: num.default(0),
    radius: num.default(0.4),
    /** Only a ball rolling slower than this (m/s) warps; faster ones roll over the pad. */
    maxSpeed: num.positive().optional(),
    /** The ball leaves at exactly this speed (a pipe's drop sets the pace, not the putt). */
    exitSpeed: num.positive().optional(),
    /** How it is drawn: a wormhole pad (default), a pipe from a to b, a cave mouth, or nothing
     * at all (a black hole is the boss's to draw). */
    look: z.enum(['portal', 'pipe', 'cave', 'hole']).optional(),
    /** Marks the mouth worth aiming for (a gold rim). */
    prize: z.boolean().optional(),
  }),
  z.object({
    ...ObstacleBase,
    type: z.literal('loop'),
    /** Floor point where the loop starts. */
    pos: Vec3Schema,
    rotY: num.default(0),
    radius: num.default(1.1),
    width: num.default(0.9),
    /** Sideways offset accumulated over the loop so the exit clears the entry. */
    shift: num.default(1.0),
    segments: z.number().int().default(28),
  }),
  /** v1.16: a hammer swinging across the fairway from a frame that straddles it. */
  z.object({
    ...ObstacleBase,
    type: z.literal('pendulum'),
    /** Floor point under the pivot, in the middle of the fairway. */
    pos: Vec3Schema,
    /** Direction the fairway runs through the frame. */
    rotY: num.default(0),
    /** Width of the fairway the frame stands either side of. */
    width: num.default(2.4),
    /** Seconds for a full swing there and back. */
    period: num.positive().default(2.8),
    /** Largest swing from upright, radians. */
    swing: num.min(0.3).max(1.4).default(1),
    color: z.string().optional(),
  }),
  /** v1.16: a big ball rolling from side to side (jawbreaker, snowball, boulder, steel ball). */
  z.object({
    ...ObstacleBase,
    type: z.literal('roller'),
    /** Floor points at the two ends of its run. */
    from: Vec3Schema,
    to: Vec3Schema,
    radius: num.min(0.2).max(1).default(0.4),
    /** Seconds there and back. */
    period: num.positive().default(3.6),
    look: z.enum(['jawbreaker', 'snowball', 'boulder', 'steel']).default('jawbreaker'),
  }),
  /** v1.16: a big set-piece model (volcano rim, castle, lighthouse). Scenery only: whatever a
   * ball can hit there is made of ordinary solids. */
  z.object({
    ...ObstacleBase,
    type: z.literal('landmark'),
    kind: z.enum(['volcano', 'castle', 'lighthouse', 'piers', 'falls', 'stall']),
    pos: Vec3Schema,
    rotY: num.default(0),
    /** Footprint and height, read by each kind in its own way. */
    size: Vec3Schema,
  }),
  /** v1.16: a floor magnet that bends rolling balls towards its middle. Nothing to bump into. */
  z.object({
    ...ObstacleBase,
    type: z.literal('magnet'),
    pos: Vec3Schema,
    /** Reach of the pull. */
    radius: num.positive().default(2),
    /** Pull half way out (units/s^2); it fades to nothing at the middle and the edge. */
    strength: num.positive().default(4),
    /** 0: always on. Otherwise it switches on and off, this many seconds per cycle. */
    period: num.min(0).default(0),
    /** 'none': nothing is drawn (a boss stands there and does the pulling). */
    look: z.enum(['none']).optional(),
  }),
  /** v2.0: something that shuts a lane off for part of every cycle: a gate, a tentacle, a fist. */
  z.object({
    ...ObstacleBase,
    type: z.literal('shutter'),
    /** Floor point in its middle. */
    pos: Vec3Schema,
    /** Direction the lane runs through it. */
    rotY: num.default(0),
    /** Along the lane, height, across the lane. */
    size: Vec3Schema,
    period: num.positive().default(5),
    /** The share of a cycle it is shut for, from the start of the cycle on. */
    shut: num.min(0.05).max(0.95).default(0.5),
    look: z.enum(['shoji', 'tentacle', 'fist', 'cog', 'tail']).default('shoji'),
  }),
  /** v2.0: a stretch of floor that is only there for part of every cycle. */
  z.object({
    ...ObstacleBase,
    type: z.literal('bridge'),
    /** Middle of its top surface. */
    pos: Vec3Schema,
    /** Direction it runs in. */
    rotY: num.default(0),
    /** Length, thickness, width. */
    size: Vec3Schema,
    period: num.positive().default(7),
    /** The share of a cycle it is there for, from the start of the cycle on. */
    there: num.min(0.1).max(1).default(0.6),
  }),
]);
export type Obstacle = z.infer<typeof ObstacleSchema>;
export type ObstacleType = Obstacle['type'];

export const CollectibleSchema = z.object({
  id: z.string(),
  kind: z.enum(['coin', 'gem', 'golden', 'crate', 'case']),
  pos: Vec3Schema,
});
export type Collectible = z.infer<typeof CollectibleSchema>;
export type CollectibleKind = Collectible['kind'];

/** v2.0: a boss, and the locks that keep its cup shut. */
export const BOSS_FIGURES = ['mill', 'candy', 'king', 'clock', 'void', 'fox', 'kraken', 'dragon'] as const;
export const BossSchema = z.object({
  figure: z.enum(BOSS_FIGURES),
  /** Where it stands (floor height), which way it looks, and how big it is. */
  pos: Vec3Schema,
  rotY: num.default(Math.PI),
  scale: num.default(1),
  /** How fast its machinery runs after 0, 1, 2… locks are broken. */
  pace: z.array(num).min(1).max(6).default([1, 1.25, 1.5, 1.75]),
  locks: z
    .array(
      z.object({
        /** Floor point it stands on, or the middle of the ring it travels round. */
        pos: Vec3Schema,
        orbit: z.object({ radius: num.positive(), speed: num, phase: num.default(0) }).optional(),
      }),
    )
    .min(1)
    .max(5),
  /** What it learns with each broken lock, as told to the players. */
  moves: z.array(z.string().max(60)).max(5).default([]),
});
export type Boss = z.infer<typeof BossSchema>;
export type BossFigure = Boss['figure'];

/** v2.0 Wrong Golf: holes where one rule of golf is wrong on purpose (see hopper/wronggolf.ts). */
export const WRONG_IDS = ['bowling', 'upside', 'pair', 'cup'] as const;
export const WrongSchema = z.enum(WRONG_IDS);
export type WrongId = z.infer<typeof WrongSchema>;

/** A covered stretch of fairway: a tube drawn over the centreline (visual only). */
export const TunnelSchema = z.object({
  points: z.array(Vec3Schema).min(2),
  width: num,
});
export type Tunnel = z.infer<typeof TunnelSchema>;

export const DecorSchema = z.object({
  kind: z.string(),
  pos: Vec3Schema,
  scale: num.default(1),
  rotY: num.default(0),
  color: z.string().optional(),
});
export type Decor = z.infer<typeof DecorSchema>;

/** Time of day and weather a hole is played in (v2.0); 'golden' is each world's usual light. */
export const MoodSchema = z.enum(['golden', 'dawn', 'day', 'dusk', 'night', 'storm']);
export type Mood = z.infer<typeof MoodSchema>;

export const ThemeSchema = z.object({
  skyTop: z.string(),
  skyBottom: z.string(),
  fog: z.string(),
  fogNear: num,
  fogFar: num,
  floorA: z.string(),
  floorB: z.string(),
  wall: z.string(),
  wallTop: z.string(),
  block: z.string(),
  ground: z.string(),
  water: z.string(),
  sun: z.string(),
  sunIntensity: num,
  ambient: z.string(),
  decorKit: z.enum(['meadow', 'candy', 'frozen', 'clockwork', 'space', 'sakura', 'lagoon', 'temple']),
  mood: MoodSchema.optional(),
  music: z.object({
    root: num,
    scale: z.enum(['major', 'minor', 'dorian', 'lydian', 'pentatonic']),
    bpm: num,
  }),
});
export type Theme = z.infer<typeof ThemeSchema>;

export const HoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  par: z.number().int().min(1).max(8),
  tee: Vec3Schema,
  cup: Vec3Schema,
  solids: z.array(SolidSchema),
  zones: z.array(ZoneSchema).default([]),
  obstacles: z.array(ObstacleSchema).default([]),
  collectibles: z.array(CollectibleSchema).default([]),
  decor: z.array(DecorSchema).default([]),
  tunnels: z.array(TunnelSchema).default([]),
  /** Authored centreline tee -> cup (camera hints, rescue, solver). */
  path: z.array(Vec3Schema).min(2),
  tip: z.string().optional(),
  gravityScale: num.default(1),
  /** Per-hole look override (procedural runs travel through several worlds). */
  theme: ThemeSchema.optional(),
  /** Time of day / weather (overrides the theme's). Looks only. */
  mood: MoodSchema.optional(),
  /** Cup radius multiplier (run trinkets / omens). */
  cupScale: num.min(0.5).max(2).default(1),
  /** Shot speed multiplier. */
  powerScale: num.min(0.5).max(1.6).default(1),
  /** Constant wind acceleration on moving balls, [x, z] units/s^2. */
  wind: Vec2Schema.default([0, 0]),
  /**
   * v1.12 Homing Putts (Planet Hopper combo): a ball rolling towards the cup within a few metres
   * has its path bent towards it by up to this many radians per second (speed is kept).
   */
  homing: num.min(0).max(3).default(0),
  /** v2.0: the boss that keeps this hole. */
  boss: BossSchema.optional(),
  /** v2.0 Wrong Golf, and the pins of a bowling hole. */
  wrong: WrongSchema.optional(),
  pins: z.array(Vec3Schema).max(10).optional(),
});
export type Hole = z.infer<typeof HoleSchema>;
export type HoleInput = z.input<typeof HoleSchema>;


export const CourseSchema = z.object({
  id: z.string(),
  name: z.string(),
  world: z.string(),
  description: z.string(),
  theme: ThemeSchema,
  holes: z.array(HoleSchema).min(1),
});
export type Course = z.infer<typeof CourseSchema>;
export type CourseInput = z.input<typeof CourseSchema>;

export function parseCourse(data: unknown): Course {
  return CourseSchema.parse(data);
}
