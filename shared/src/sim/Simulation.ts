import RAPIER from '@dimforge/rapier3d-compat';
import { DT, PHYSICS, SURFACES, type SurfaceKind } from '../config';
import type { Collectible, Hole, Obstacle, Solid, Vec3, Zone } from '../schema';
import {
  BEACON,
  CARDS,
  CURVE,
  GHOST,
  GUST,
  HEAVY,
  LOB,
  SKIP,
  TWIN_MARK,
  isTwin,
  splitAngles,
  type CardId,
  type CardPlay,
} from '../hopper/cards';
import {
  clamp,
  dirVec,
  distXZ,
  domeGrid,
  domeGridIndex,
  funnelGrid,
  funnelGridIndex,
  inYawBox,
  progressAlong,
  quatFromEuler,
  rescuePoint,
  rotateVec,
  solidRibbon,
} from '../math';
import { kinematicParts, magnetOn, obstaclePose, obstacleSolids, pendulumDims, type Pose } from './obstacles';
import {
  LOCK_KEEPS,
  LOCK_REACH,
  bridgeAt,
  bridgeSolid,
  joined,
  lockAt,
  locksLeft,
  machineClock,
  shutterAt,
  shutterSolid,
  type BrokenLock,
} from './boss';
import { pipeLine, pipeRadius, type Teleporter } from './pipes';
import { PIN_HEIGHT, PIN_RADIUS, topple, type PinFall } from './pins';

let ready: Promise<void> | null = null;
/** Must be awaited once before constructing a Simulation (loads the Rapier WASM). */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export type BallPhase = 'rest' | 'moving' | 'sinking' | 'holed';

export interface BallState {
  id: string;
  pos: Vec3;
  vel: Vec3;
  phase: BallPhase;
  /** Last position where the ball came to rest (hazard resets go here). */
  lastRest: Vec3;
  surface: SurfaceKind;
  grounded: boolean;
}

export type SimEvent =
  | { type: 'shot'; ball: string; power: number }
  | { type: 'wall'; ball: string; speed: number }
  | { type: 'bumper'; ball: string; obstacle: string }
  | { type: 'land'; ball: string; speed: number }
  | { type: 'boost'; ball: string }
  | { type: 'teleport'; ball: string; obstacle: string }
  | { type: 'water'; ball: string }
  | { type: 'oob'; ball: string }
  | { type: 'lipout'; ball: string }
  | { type: 'sunk'; ball: string }
  | { type: 'holed'; ball: string }
  | { type: 'rest'; ball: string }
  | { type: 'stuck'; ball: string }
  | { type: 'collect'; ball: string; item: string }
  /** A boss's lock broke; `left` still hold the cup shut. */
  | { type: 'lock'; ball: string; lock: number; left: number }
  /** A gate, tentacle or fist came down on the ball and knocked it away. */
  | { type: 'swat'; ball: string; obstacle: string }
  /** Skipper: the ball skipped off the water (or off thin air) and flies on. */
  | { type: 'skip'; ball: string }
  /** Wrong Golf bowling: pins went over; `left` still stand. */
  | { type: 'pin'; ball: string; left: number }
  /** Wrong Golf Two Balls: one is in, the other is still to come. */
  | { type: 'half'; ball: string }
  /** A Club Card was played: with the putt, or while the ball was rolling. */
  | { type: 'card'; ball: string; card: CardId; by?: string };

/** A ball on its way down a pipe: the line it follows and how far along it is. */
interface PipeRide {
  line: Vec3[];
  length: number[];
  at: number;
  speed: number;
  out: Vec3;
}

/** How much a pipe's drop speeds the ball up, and the slowest and fastest it travels inside. */
const PIPE_PULL = 5;
const PIPE_SPEED = [3, 6.5] as const;

const GROUP_WORLD = 0x0001;
const GROUP_BALL = 0x0002;
const GROUP_RAY = 0x0004;
/** Moving machinery (not platforms): what a Ghost passes through. */
const GROUP_MACHINE = 0x0008;
const groups = (member: number, filter: number) => (member << 16) | filter;

interface ColliderInfo {
  role: 'floor' | 'wall' | 'block' | 'ball';
  surface: SurfaceKind;
  obstacle?: Obstacle;
  /** It moves: a Ghost goes through it, a Heavy ball barges past. */
  machine?: boolean;
}

interface BallInternal {
  state: BallState;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  preVel: Vec3;
  slowTime: number;
  moveTime: number;
  stuckAnchor: Vec3;
  stuckTimer: number;
  lipCooldown: number;
  teleCooldown: number;
  inBoost: boolean;
  /** Already launched by the spring pad it is on (cleared once it leaves the pad). */
  springFired: boolean;
  sinkT: number;
  sinkFrom: Vec3;
  /** Scripted ride through a loop-the-loop. */
  loop: { o: Extract<Obstacle, { type: 'loop' }>; phi: number; v: number } | null;
  loopCooldown: number;
  /** Scripted ride down a drop pipe. */
  ride: PipeRide | null;
  /** Whether other balls can hit this one (and it them). */
  solid: boolean;
  /** A Lob that has not landed yet. */
  lob: boolean;
  /** Curve: how fast the ball turns (radians per second), and how much it has left to turn. */
  bend: { rate: number; left: number } | null;
  /** Beacon: this putt curves towards the cup. */
  beacon: boolean;
  /** Brake: held still until it rests. */
  braked: boolean;
  /** Gust: which way it blows, and for how much longer. */
  gust: { dir: Vec3; left: number } | null;
  /** Seconds left of going through machines (a Ghost, or a Heavy ball barging through one). */
  pass: number;
  /** Skipper: skips left, and how long the last one shields it from the water it came out of. */
  skips: number;
  hop: number;
  /** Sticky: holds on to the first wall. */
  sticky: boolean;
  /** Heavy: what machines leave of its pace, and its share of bumpers, wind and magnets. */
  heavy: { keep: number; feels: number } | null;
  /** Split: the ball this one belongs to (side balls), or the side balls still out (their owner). */
  owner: BallInternal | null;
  twins: BallInternal[];
  /** Two Balls: the other one (the leading ball only; the other has this one as its owner). */
  mate: BallInternal | null;
  /** Split and Two Balls: this ball has stopped and is waiting for the others. */
  parked: 'rest' | 'stuck' | null;
  /** Two Balls: it came to a stop stuck. */
  wedged: boolean;
}

export interface SimOptions {
  /** "Chaos mode": balls collide with each other. */
  ballsCollide?: boolean;
  /** With ballsCollide: balls near the tee pass through each other, so nobody is hit at the start. */
  safeTee?: boolean;
  /** Collectibles that exist in this run (ids). Defaults to all of the hole's collectibles. */
  activeCollectibles?: string[];
  /** Leave out moving machinery, but not platforms you roll on (the aim preview). */
  skipMachinery?: boolean;
  /** Boss holes: the locks already broken, in order. */
  broken?: BrokenLock[];
}

/** Two Balls: how far apart they start. */
export const PAIR_GAP = 0.5;
const PICKUP_RADIUS = 0.5;
/**
 * v1.11 hidden cases: the ball has to roll (almost) over one, about 0.29 m either side of its
 * centre on the flat instead of 0.48 m, so a case takes an accurate putt, not a near miss.
 */
export const CASE_PICKUP_RADIUS = 0.32;

/** Radius of the safe tee (metres): covers every starting spot, and no cup is within 6 m. */
export const SAFE_TEE_RADIUS = 1.2;

/** Homing Putts reach (metres from the cup). */
export const HOMING_RANGE = 6;

export class Simulation {
  readonly hole: Hole;
  readonly world: RAPIER.World;
  tick = 0;
  readonly events: SimEvent[] = [];
  readonly activeItems: Map<string, Collectible>;
  readonly bounds: { min: Vec3; max: Vec3 };
  readonly killY: number;

  private readonly balls = new Map<string, BallInternal>();
  private readonly colliderInfo = new Map<number, ColliderInfo>();
  private readonly kinematic: { o: Obstacle; body: RAPIER.RigidBody; on: boolean }[] = [];
  /** Shutters and bridges: colliders that come and go. */
  private readonly timed: {
    o: Extract<Obstacle, { type: 'shutter' | 'bridge' }>;
    collider: RAPIER.Collider;
    on: boolean;
  }[] = [];
  private readonly bridges: boolean;
  /** Boss holes: the locks broken so far, in order, with the tick each broke at. */
  broken: BrokenLock[] = [];
  /** Wrong Golf bowling: the pins down on each player's own lane, in the order they fell. */
  readonly pinsDown: Record<string, PinFall[]> = {};
  private readonly pins: Vec3[];
  private readonly eventQueue: RAPIER.EventQueue;
  private readonly ballsCollide: boolean;
  private readonly safeTee: boolean;

  constructor(hole: Hole, opts: SimOptions = {}) {
    this.hole = hole;
    this.ballsCollide = !!opts.ballsCollide;
    this.safeTee = this.ballsCollide && !!opts.safeTee;
    this.world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 });
    this.world.timestep = DT;
    this.eventQueue = new RAPIER.EventQueue(true);
    const active = new Set(opts.activeCollectibles ?? hole.collectibles.map((c) => c.id));
    this.activeItems = new Map(hole.collectibles.filter((c) => active.has(c.id)).map((c) => [c.id, c]));

    this.pins = opts.skipMachinery ? [] : (hole.pins ?? []);
    this.broken = [...(opts.broken ?? [])];
    this.bridges = hole.obstacles.some((o) => o.type === 'bridge');
    const allSolids: Solid[] = [...hole.solids];
    for (const o of hole.obstacles) {
      const solids = obstacleSolids(o);
      for (const s of solids) this.addStatic(s, o);
      allSolids.push(...solids);
    }
    for (const s of hole.solids) this.addStatic(s);
    for (const o of hole.obstacles)
      if (!opts.skipMachinery || (o.type === 'mover' && o.role === 'floor')) this.addKinematic(o);

    // Moving platforms and teleporter pads extend the playable area.
    for (const o of hole.obstacles) {
      if (o.type === 'bridge' || (o.type === 'shutter' && !opts.skipMachinery)) {
        this.addTimed(o);
        if (o.type === 'bridge') allSolids.push(bridgeSolid(o));
      }
      if (o.type === 'mover')
        for (const c of [o.from, o.to])
          allSolids.push({
            shape: 'box',
            role: 'block',
            center: c,
            size: o.size,
            rot: [0, 0, 0],
            surface: 'grass',
          });
      if (o.type === 'roller')
        for (const c of [o.from, o.to])
          allSolids.push({
            shape: 'box',
            role: 'block',
            center: c,
            size: [o.radius * 2, o.radius * 2, o.radius * 2],
            rot: [0, 0, 0],
            surface: 'grass',
          });
      if (o.type === 'teleporter')
        for (const c of [o.a, o.b])
          allSolids.push({
            shape: 'box',
            role: 'block',
            center: c,
            size: [1, 0.2, 1],
            rot: [0, 0, 0],
            surface: 'grass',
          });
    }
    this.bounds = computeBounds(allSolids);
    // Out of bounds just below the lowest green: a ball that drops off an edge resets quickly.
    const floorTops = greenHeights(hole.solids);
    this.killY = (floorTops.length ? Math.min(...floorTops) : this.bounds.min[1]) - 0.6;
  }

  // ------------------------------------------------------------------------------------------
  // Construction
  // ------------------------------------------------------------------------------------------

  /** Inside a funnel's basin (within its rim, between the hole and a little over the rim). */
  private inFunnel(p: Vec3): boolean {
    for (const s of this.hole.solids) {
      if (s.shape !== 'funnel') continue;
      if (distXZ(p, s.center) < s.size[0] / 2 && p[1] < s.center[1] + 0.5 && p[1] > s.center[1] - s.size[1] - 0.3)
        return true;
    }
    return false;
  }

  private addStatic(s: Solid, obstacle?: Obstacle): void {
    const ribbon = s.shape === 'ribbon';
    const dome = s.shape === 'dome';
    const funnel = s.shape === 'funnel';
    const world = ribbon || dome || funnel;
    const desc = ribbon
      ? ribbonColliderDesc(s)
      : dome
        ? domeColliderDesc(s)
        : funnel
          ? funnelColliderDesc(s)
          : solidColliderDesc(s.shape as 'box', s.size);
    const q = world ? [0, 0, 0, 1] : quatFromEuler(s.rot[0], s.rot[1], s.rot[2]);
    desc
      .setTranslation(...((world ? [0, 0, 0] : s.center) as [number, number, number]))
      .setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] })
      .setFriction(0)
      .setRestitution(s.restitution ?? defaultRestitution(s.role, s.surface))
      .setCollisionGroups(groups(GROUP_WORLD, 0xffff));
    const c = this.world.createCollider(desc);
    this.colliderInfo.set(c.handle, { role: s.role, surface: s.surface, obstacle });
  }

  private addKinematic(o: Obstacle): void {
    const parts = kinematicParts(o);
    if (!parts) return;
    const pose = obstaclePose(o, 0);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pose.p[0], pose.p[1], pose.p[2])
        .setRotation({ x: pose.q[0], y: pose.q[1], z: pose.q[2], w: pose.q[3] }),
    );
    const role = o.type === 'mover' && o.role === 'floor' ? 'floor' : 'block';
    const group = role === 'floor' ? GROUP_WORLD : GROUP_MACHINE;
    for (const part of parts) {
      const desc = solidColliderDesc(part.shape, part.size)
        .setTranslation(part.offset[0], part.offset[1], part.offset[2])
        .setRotation({ x: part.rot[0], y: part.rot[1], z: part.rot[2], w: part.rot[3] })
        .setFriction(0)
        .setRestitution(role === 'floor' ? PHYSICS.floorRestitution : 0.6)
        .setCollisionGroups(groups(group, 0xffff));
      const c = this.world.createCollider(desc, body);
      this.colliderInfo.set(c.handle, { role, surface: 'metal', obstacle: o, machine: role !== 'floor' });
    }
    const on = joined(o.wave, this.broken, 0) >= 1;
    if (!on) body.setEnabled(false);
    this.kinematic.push({ o, body, on });
  }

  private addTimed(o: Extract<Obstacle, { type: 'shutter' | 'bridge' }>): void {
    const s = o.type === 'bridge' ? bridgeSolid(o) : shutterSolid(o);
    const q = quatFromEuler(...s.rot);
    const collider = this.world.createCollider(
      solidColliderDesc('box', s.size)
        .setTranslation(...s.center)
        .setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] })
        .setFriction(0)
        .setRestitution(s.role === 'floor' ? PHYSICS.floorRestitution : 0.6)
        .setCollisionGroups(groups(s.role === 'floor' ? GROUP_WORLD : GROUP_MACHINE, 0xffff)),
    );
    const floor = s.role === 'floor';
    this.colliderInfo.set(collider.handle, {
      role: floor ? 'floor' : 'block',
      surface: 'metal',
      obstacle: o,
      machine: !floor,
    });
    const on = this.timedOn(o, 0);
    collider.setEnabled(on);
    this.timed.push({ o, collider, on });
  }

  // ------------------------------------------------------------------------------------------
  // Boss fights
  // ------------------------------------------------------------------------------------------

  /** Whether the cup takes a ball (a boss keeps it shut until every lock is broken). */
  get cupOpen(): boolean {
    if (this.hole.pins) return false;
    return !this.hole.boss || locksLeft(this.hole, this.broken) === 0;
  }

  /** Take over another copy's fight (the aim preview follows the real one). */
  setBroken(log: BrokenLock[]): void {
    if (log.length === this.broken.length) return;
    this.broken = log.map((b) => ({ ...b }));
  }

  /** A machine's own clock at `t` seconds into the hole. */
  private clockOf(o: Obstacle, t: number): number {
    return machineClock(this.hole, o, this.broken, t);
  }

  private poseOf(o: Obstacle, t: number): Pose {
    return obstaclePose(o, this.clockOf(o, t));
  }

  private timedOn(o: Extract<Obstacle, { type: 'shutter' | 'bridge' }>, t: number): boolean {
    if (joined(o.wave, this.broken, t) < 1) return false;
    const at = this.clockOf(o, t);
    return o.type === 'bridge' ? bridgeAt(o, at).there >= 0.5 : shutterAt(o, at).down >= 1;
  }

  /** Bring shutters down (on whatever is under them) and bridges in and out. */
  private updateTimed(t: number): void {
    for (const k of this.kinematic) {
      if (k.on || joined(k.o.wave, this.broken, t) < 1) continue;
      k.on = true;
      k.body.setEnabled(true);
    }
    for (const x of this.timed) {
      const on = this.timedOn(x.o, t);
      if (on === x.on) continue;
      x.on = on;
      x.collider.setEnabled(on);
      if (on && x.o.type === 'shutter') this.comeDown(x.o);
    }
  }

  /** A shutter lands: balls under it are knocked out along the lane, to the side they were nearer. */
  private comeDown(o: Extract<Obstacle, { type: 'shutter' }>): void {
    const f = dirVec(o.rotY);
    for (const b of this.balls.values()) {
      const s = b.state;
      if (!b.body.isEnabled() || s.phase === 'sinking' || s.phase === 'holed' || b.pass > 0) continue;
      const p = b.body.translation();
      const dx = p.x - o.pos[0],
        dz = p.z - o.pos[2];
      const along = dx * f[0] + dz * f[2];
      const across = dz * f[0] - dx * f[2];
      const reach = o.size[0] / 2 + PHYSICS.ballRadius;
      if (Math.abs(along) >= reach || Math.abs(across) >= o.size[2] / 2 + PHYSICS.ballRadius) continue;
      if (p.y < o.pos[1] - 0.2 || p.y > o.pos[1] + o.size[1] + 0.1) continue;
      if (b.heavy) {
        this.goThrough(b, HEAVY.through);
        continue;
      }
      const side = along < 0 ? -1 : 1;
      const out = side * (reach + 0.02) - along;
      b.body.setTranslation({ x: p.x + f[0] * out, y: p.y, z: p.z + f[2] * out }, true);
      this.clearCards(b);
      b.parked = null;
      s.phase = 'moving';
      b.slowTime = 0;
      b.moveTime = Math.min(b.moveTime, PHYSICS.maxShotTime / 2);
      b.body.setGravityScale(this.hole.gravityScale, true);
      b.body.setLinvel({ x: f[0] * side * SHUTTER_KNOCK, y: 0, z: f[2] * side * SHUTTER_KNOCK }, true);
      this.emit(b, { type: 'swat', ball: s.id, obstacle: o.id });
    }
  }

  /** Does this ball smash a lock on its way? */
  private hitLocks(b: BallInternal): void {
    const boss = this.hole.boss;
    if (!boss || this.broken.length >= boss.locks.length) return;
    const p = b.state.pos;
    for (let i = 0; i < boss.locks.length; i++) {
      if (this.broken.some((x) => x.lock === i)) continue;
      const at = lockAt(boss, i, this.broken, (this.tick + 1) * DT);
      if (distXZ(p, at) > LOCK_REACH || Math.abs(p[1] - at[1] - PHYSICS.ballRadius) > 0.7) continue;
      this.broken.push({ lock: i, tick: this.tick + 1 });
      const v = b.body.linvel();
      b.body.setLinvel({ x: v.x * LOCK_KEEPS, y: v.y, z: v.z * LOCK_KEEPS }, true);
      this.emit(b, { type: 'lock', ball: b.state.id, lock: i, left: boss.locks.length - this.broken.length });
      return;
    }
  }

  /** Where putts are drawn to (Homing Putts, a Beacon): the cup, or the nearest lock while it is shut. */
  private goal(p: Vec3): Vec3 {
    const boss = this.hole.boss;
    if (!boss || this.cupOpen) return this.hole.cup;
    let best: Vec3 = this.hole.cup,
      near = Infinity;
    for (let i = 0; i < boss.locks.length; i++) {
      if (this.broken.some((x) => x.lock === i)) continue;
      const at = lockAt(boss, i, this.broken, this.tick * DT);
      const d = distXZ(p, at);
      if (d < near) {
        near = d;
        best = at;
      }
    }
    return best;
  }

  addBall(id: string, pos?: Vec3): BallState {
    const p = pos ?? this.teePosition(this.balls.size);
    const state = this.makeBall(id, p);
    if (this.hole.wrong === 'pair' && !isTwin(id)) this.addMate(id, this.besideTee(p));
    return state;
  }

  private makeBall(id: string, p: Vec3): BallState {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p[0], p[1], p[2])
        .lockRotations()
        .setCcdEnabled(true)
        .setCanSleep(false)
        .setGravityScale(0),
    );
    // On a safe tee a ball starts out passing through others (see updateSafeTee).
    const solid = this.ballsCollide && !this.safeTee;
    const filter = GROUP_WORLD | GROUP_MACHINE | (solid ? GROUP_BALL : 0);
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(PHYSICS.ballRadius)
        .setMass(PHYSICS.ballMass)
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setCollisionGroups(groups(GROUP_BALL, filter))
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body,
    );
    this.colliderInfo.set(collider.handle, { role: 'ball', surface: 'grass' });
    const state: BallState = {
      id,
      pos: [...p],
      vel: [0, 0, 0],
      phase: 'rest',
      lastRest: [...p],
      surface: 'grass',
      grounded: true,
    };
    this.balls.set(id, {
      state,
      body,
      collider,
      preVel: [0, 0, 0],
      slowTime: 0,
      moveTime: 0,
      stuckAnchor: [...p],
      stuckTimer: 0,
      lipCooldown: 0,
      teleCooldown: 0,
      inBoost: false,
      springFired: false,
      sinkT: 0,
      sinkFrom: [...p],
      loop: null,
      loopCooldown: 0,
      ride: null,
      solid,
      lob: false,
      bend: null,
      beacon: false,
      braked: false,
      gust: null,
      pass: 0,
      skips: 0,
      hop: 0,
      sticky: false,
      heavy: null,
      owner: null,
      twins: [],
      mate: null,
      parked: null,
      wedged: false,
    });
    return state;
  }

  removeBall(id: string): void {
    const b = this.balls.get(id);
    if (!b) return;
    this.dropTwins(b);
    this.dropMate(b);
    delete this.pinsDown[id];
    this.colliderInfo.delete(b.collider.handle);
    this.world.removeRigidBody(b.body);
    this.balls.delete(id);
  }

  /** Tee spot, with small lateral offsets when several balls share the tee in chaos mode. */
  teePosition(index: number): Vec3 {
    const t = this.hole.tee;
    const y = t[1] + PHYSICS.ballRadius + 0.01;
    if (!this.ballsCollide || index === 0) return [t[0], y, t[2]];
    // Chaos mode (balls collide): up to 6 balls in two rows of three that fit a 2-unit fairway.
    const a = this.hole.path[1] ?? this.hole.cup;
    const fwdAngle = Math.atan2(a[2] - t[2], a[0] - t[0]);
    const fwd = dirVec(fwdAngle);
    const side = dirVec(fwdAngle + Math.PI / 2);
    const lateral = [0, 0.38, -0.38][index % 3];
    const back = index >= 3 ? 0.42 : 0;
    return [t[0] + side[0] * lateral - fwd[0] * back, y, t[2] + side[2] * lateral - fwd[2] * back];
  }

  // ------------------------------------------------------------------------------------------
  // Queries / commands
  // ------------------------------------------------------------------------------------------

  getBall(id: string): BallState | undefined {
    return this.balls.get(id)?.state;
  }

  ballIds(): string[] {
    return [...this.balls.keys()];
  }

  get time(): number {
    return this.tick * DT;
  }

  anyMoving(): boolean {
    for (const b of this.balls.values())
      if (b.state.phase === 'moving' || b.state.phase === 'sinking') return true;
    return false;
  }

  /** Shot speed for a normalised power value (shared with the aim preview). */
  static shotSpeed(power: number): number {
    const p = clamp(power, 0, 1);
    return PHYSICS.maxShotSpeed * Math.pow(p, PHYSICS.powerCurve);
  }

  /**
   * Strike the ball, perhaps with a Club Card. Returns false if the shot is invalid (ball not at
   * rest, etc.). Cards that are played while the ball rolls go through `act`. `beacon`: a
   * teammate's Beacon is on this putt.
   */
  shoot(id: string, dirX: number, dirZ: number, power: number, play?: CardPlay, beacon = false): boolean {
    const b = this.balls.get(id);
    if (!b || b.state.phase !== 'rest' || (b.mate && b.mate.state.phase !== 'rest')) return false;
    if (!Number.isFinite(dirX) || !Number.isFinite(dirZ) || !Number.isFinite(power)) return false;
    const l = Math.hypot(dirX, dirZ);
    if (l < 1e-6) return false;
    const p = clamp(power, 0, 1);
    if (p < PHYSICS.minPower) return false;
    const speed = Simulation.shotSpeed(p) * this.hole.powerScale;
    // One putt moves both of Two Balls, and a card is played with both.
    for (const x of b.mate ? [b, b.mate] : [b]) {
      this.clearCards(x);
      x.beacon = beacon;
      this.launch(x, dirX / l, dirZ / l, speed);
      if (play) this.playOn(x, dirX, dirZ, l, p, speed, play);
    }
    this.events.push({ type: 'shot', ball: id, power: p });
    if (play && CARDS[play.card].when === 'putt')
      this.events.push({ type: 'card', ball: id, card: play.card });
    return true;
  }

  /** What a card does to a putt as it is struck. */
  private playOn(b: BallInternal, dirX: number, dirZ: number, l: number, p: number, speed: number, play: CardPlay): void {
    const plus = (play.level ?? 1) > 1;
    if (play.card === 'lob') {
      b.lob = true;
      const { forward, lift } = plus ? LOB.plus : LOB;
      const flat = speed * forward;
      const up = (lift + LOB.liftPower * p) * Math.sqrt(this.hole.gravityScale);
      b.body.setLinvel({ x: (dirX / l) * flat, y: up, z: (dirZ / l) * flat }, true);
    } else if (play.card === 'curve') {
      const amount = clamp(Number.isFinite(play.amount) ? play.amount! : 0, -1, 1);
      const { rate, most } = plus ? CURVE.plus : CURVE;
      b.bend = { rate: rate * amount, left: most * Math.abs(amount) };
    } else if (play.card === 'split' && !b.mate && !b.owner) this.split(b, dirX / l, dirZ / l, speed, play.level);
    else if (play.card === 'ghost') this.goThrough(b, plus ? GHOST.plus : GHOST.seconds);
    else if (play.card === 'skipper') b.skips = plus ? SKIP.plus : SKIP.times;
    else if (play.card === 'sticky') b.sticky = true;
    else if (play.card === 'heavy') b.heavy = plus ? HEAVY.plus : HEAVY;
  }

  /** For so many seconds machines don't touch this ball. */
  private goThrough(b: BallInternal, seconds: number): void {
    if (b.pass <= 0) this.setPassing(b, true);
    b.pass = Math.max(b.pass, seconds);
  }

  private setPassing(b: BallInternal, on: boolean): void {
    b.collider.setCollisionGroups(
      groups(GROUP_BALL, GROUP_WORLD | (on ? 0 : GROUP_MACHINE) | (b.solid ? GROUP_BALL : 0)),
    );
  }

  /** Time runs out for a ball that goes through machines, but never while it is inside one. */
  private tickPassing(b: BallInternal): void {
    b.pass -= DT;
    if (b.pass > 0) return;
    const p = b.body.translation();
    const inside =
      b.body.isEnabled() &&
      this.world.intersectionWithShape(
        p,
        { x: 0, y: 0, z: 0, w: 1 },
        new RAPIER.Ball(PHYSICS.ballRadius),
        undefined,
        groups(GROUP_RAY, GROUP_MACHINE),
      );
    if (inside) b.pass = DT / 2;
    else {
      b.pass = 0;
      this.setPassing(b, false);
    }
  }

  private launch(b: BallInternal, dirX: number, dirZ: number, speed: number): void {
    b.body.setLinvel({ x: dirX * speed, y: 0, z: dirZ * speed }, true);
    b.body.setGravityScale(this.hole.gravityScale, true);
    b.state.phase = 'moving';
    // (A bridge may be gone by the time a lost ball has to come back.)
    if (!this.bridges || this.groundProbe(b)?.info.obstacle?.type !== 'bridge')
      b.state.lastRest = [...b.state.pos];
    b.slowTime = 0;
    b.moveTime = 0;
    b.stuckTimer = 0;
    b.stuckAnchor = [...b.state.pos];
  }

  /**
   * Play a card on a ball that is rolling: the Brake, or a Gust along (dirX, dirZ). Returns false
   * if there is nothing to act on (at rest, in the cup, or inside a loop or a pipe).
   */
  act(id: string, card: CardId, dirX = 0, dirZ = 0, level = 1): boolean {
    const lead = this.balls.get(id);
    const free = (b: BallInternal) => b.state.phase === 'moving' && !b.loop && !b.ride && !b.parked;
    const on = lead ? (lead.mate ? [lead, lead.mate] : [lead]).filter(free) : [];
    if (!on.length) return false;
    if (card === 'brake') for (const b of on) b.braked = true;
    else if (card === 'gust') {
      const l = Math.hypot(dirX, dirZ);
      if (!Number.isFinite(l) || l < 1e-6) return false;
      for (const b of on)
        b.gust = { dir: [dirX / l, 0, dirZ / l], left: (level > 1 ? GUST.plus : GUST).seconds };
    } else return false;
    this.events.push({ type: 'card', ball: id, card });
    return true;
  }

  private clearCards(b: BallInternal): void {
    b.lob = false;
    b.bend = null;
    b.beacon = false;
    b.braked = false;
    b.gust = null;
    b.parked = null;
    b.wedged = false;
    b.sticky = false;
    b.heavy = null;
    b.skips = 0;
    // (It turns solid again as soon as it is clear of any machine.)
    if (b.pass > 0) b.pass = DT / 2;
  }

  // ------------------------------------------------------------------------------------------
  // Wrong Golf, Two Balls: one putt moves both and both have to drop. The match only knows the
  // leading ball: it is "moving" until both have stopped, and when either one drops the ball that
  // is left leads, so from there on it is ordinary golf.
  // ------------------------------------------------------------------------------------------

  /** The second ball's place on the tee: next to the first. */
  private besideTee(p: Vec3): Vec3 {
    const t = this.hole.tee;
    const a = this.hole.path[1] ?? this.hole.cup;
    const side = dirVec(Math.atan2(a[2] - t[2], a[0] - t[0]) + Math.PI / 2);
    return [p[0] + side[0] * PAIR_GAP, p[1], p[2] + side[2] * PAIR_GAP];
  }

  private addMate(id: string, at: Vec3): void {
    const mateId = `${id}${TWIN_MARK}1`;
    this.makeBall(mateId, at);
    const b = this.balls.get(id)!,
      m = this.balls.get(mateId)!;
    b.mate = m;
    m.owner = b;
    m.solid = false;
    m.collider.setCollisionGroups(groups(GROUP_BALL, GROUP_WORLD | GROUP_MACHINE));
  }

  private dropMate(b: BallInternal): void {
    const m = b.mate;
    if (!m) return;
    b.mate = null;
    m.owner = null;
    this.removeBall(m.state.id);
  }

  /** Where a player's second ball is, if it is still out. */
  mateOf(id: string): Vec3 | null {
    const m = this.balls.get(id)?.mate;
    return m ? [...m.state.pos] : null;
  }

  /** Put both balls back (a Second Chance), the second one too if it had dropped since. */
  placePair(id: string, pos: Vec3, mate: Vec3 | null): void {
    this.placeBall(id, pos);
    const b = this.balls.get(id);
    if (!b) return;
    if (!mate) this.dropMate(b);
    else if (b.mate) this.placeBall(b.mate.state.id, mate);
    else this.addMate(id, mate);
  }

  /** Free a player's stuck ball (or whichever of their two is). */
  rescue(id: string): void {
    const b = this.balls.get(id);
    if (!b) return;
    const both = b.mate ? [b, b.mate] : [b];
    const stuck = both.filter((x) => x.wedged);
    for (const x of stuck.length ? stuck : [b])
      this.placeBall(x.state.id, rescuePoint(this.hole.path, x.state.pos));
  }

  private leadOf(b: BallInternal): BallInternal | null {
    return b.mate ? b : b.owner?.mate === b ? b.owner : null;
  }

  /** Both balls have stopped: the putt is over. */
  private settlePair(lead: BallInternal): void {
    const both = lead.mate ? [lead, lead.mate] : [lead];
    if (both.some((x) => !x.parked)) return;
    const stuck = both.map((x) => x.parked === 'stuck');
    both.forEach((x, i) => {
      this.toRest(x);
      x.wedged = stuck[i];
    });
    this.events.push({ type: stuck.includes(true) ? 'stuck' : 'rest', ball: lead.state.id });
  }

  /** One of the two is dropping into the cup: the other one leads from now on. */
  private halfDone(lead: BallInternal, b: BallInternal): void {
    let other = lead.mate!;
    if (b === lead) {
      // They trade names, so the player's own ball is the one still in play.
      const a = lead.state.id,
        m = other.state.id;
      lead.state.id = m;
      other.state.id = a;
      this.balls.set(a, other);
      this.balls.set(m, lead);
      other.owner = null;
      lead.owner = other;
      lead.mate = null;
    } else {
      other = lead;
      lead.mate = null;
    }
    this.events.push({ type: 'half', ball: other.state.id });
    if (other.parked) this.settlePair(other);
  }

  // ------------------------------------------------------------------------------------------
  // Wrong Golf, bowling
  // ------------------------------------------------------------------------------------------

  /** Pins still standing on a player's lane. */
  pinsLeft(id: string): number {
    return this.pins.length - (this.pinsDown[id]?.length ?? 0);
  }

  private hitPins(b: BallInternal): void {
    const id = (b.owner ?? b).state.id;
    const down = (this.pinsDown[id] ??= []);
    if (down.length >= this.pins.length) return;
    const p = b.state.pos;
    const lv = b.body.linvel();
    let v: Vec3 = [lv.x, lv.y, lv.z];
    const had = down.length;
    for (let i = 0; i < this.pins.length; i++) {
      const at = this.pins[i];
      const dx = at[0] - p[0],
        dz = at[2] - p[2];
      const d = Math.hypot(dx, dz);
      if (d > PHYSICS.ballRadius + PIN_RADIUS || p[1] - at[1] > PIN_HEIGHT || down.some((x) => x.pin === i))
        continue;
      const speed = Math.hypot(v[0], v[2]);
      if (speed < 0.5) continue;
      // It goes over away from the ball, more so the way the ball was rolling.
      const nx = dx / (d || 1),
        nz = dz / (d || 1);
      const dir = Math.atan2(nz + (0.5 * v[2]) / speed, nx + (0.5 * v[0]) / speed);
      topple(this.pins, down, i, dir, 0.45 + speed / 9, this.tick + 1);
      if (b.heavy) continue;
      const push = 0.14 * speed;
      v = [v[0] * 0.95 - nx * push, v[1], v[2] * 0.95 - nz * push];
    }
    if (down.length === had) return;
    b.body.setLinvel({ x: v[0], y: v[1], z: v[2] }, true);
    this.events.push({ type: 'pin', ball: id, left: this.pins.length - down.length });
  }

  // ------------------------------------------------------------------------------------------
  // Split: side balls (two, or four with Split+) that belong to the first one. Everyone outside this class sees one ball
  // with one outcome: side balls raise no events of their own (but do pick things up), and the
  // owner takes the place of whichever ball did best.
  // ------------------------------------------------------------------------------------------

  private split(b: BallInternal, dirX: number, dirZ: number, speed: number, level?: number): void {
    splitAngles(level).forEach((a, i) => {
      const id = `${b.state.id}${TWIN_MARK}${i + 1}`;
      this.addBall(id, [...b.state.pos]);
      const t = this.balls.get(id)!;
      t.owner = b;
      t.beacon = b.beacon;
      t.solid = false;
      t.collider.setCollisionGroups(groups(GROUP_BALL, GROUP_WORLD | GROUP_MACHINE));
      const c = Math.cos(a),
        s = Math.sin(a);
      this.launch(t, dirX * c - dirZ * s, dirX * s + dirZ * c, speed);
      b.twins.push(t);
    });
  }

  private dropTwins(b: BallInternal): void {
    for (const t of b.twins.splice(0)) this.removeBall(t.state.id);
    if (b.owner && b.owner.mate !== b) {
      b.owner.twins = b.owner.twins.filter((t) => t !== b);
      b.owner = null;
    }
  }

  /** The owner carries on from exactly where one of its side balls is, and that one is gone. */
  private become(b: BallInternal, t: BallInternal): void {
    const on = t.body.isEnabled();
    const p = t.body.translation(),
      v = t.body.linvel();
    b.body.setEnabled(true);
    b.body.setTranslation(p, true);
    b.body.setLinvel(v, true);
    b.body.setGravityScale(t.body.gravityScale(), true);
    b.body.setEnabled(on);
    b.state.pos = [...t.state.pos];
    b.state.vel = [...t.state.vel];
    b.state.phase = t.state.phase;
    b.state.surface = t.state.surface;
    b.state.grounded = t.state.grounded;
    for (const k of ['slowTime', 'moveTime', 'stuckTimer', 'lipCooldown', 'teleCooldown', 'sinkT', 'loopCooldown'] as const)
      b[k] = t[k];
    b.preVel = [...t.preVel];
    b.stuckAnchor = [...t.stuckAnchor];
    b.sinkFrom = [...t.sinkFrom];
    b.inBoost = t.inBoost;
    b.springFired = t.springFired;
    b.loop = t.loop;
    b.ride = t.ride;
    b.parked = t.parked;
    this.removeBall(t.state.id);
  }

  /**
   * A ball of a split is lost (water, out of bounds). True if that settles it: a side ball is
   * simply gone, and an owner carries on as one of the others. False: it was the last one.
   */
  private lostOne(b: BallInternal): boolean {
    const lead = this.leadOf(b);
    if (lead) return false;
    const owner = b.owner;
    if (owner) {
      this.removeBall(b.state.id);
      this.settleSplit(owner);
      return true;
    }
    const next = b.twins.find((t) => !t.parked) ?? b.twins[0];
    if (!next) return false;
    this.become(b, next);
    this.settleSplit(b);
    return true;
  }

  /** A ball of a split has stopped: hold it there until the others have too. */
  private park(b: BallInternal, how: 'rest' | 'stuck'): void {
    b.parked = how;
    b.state.phase = 'moving';
    this.settleSplit(b.owner ?? b);
  }

  /** Everything has stopped: the owner takes the ball that got furthest along the hole. */
  private settleSplit(b: BallInternal): void {
    if (!b.parked || b.twins.some((t) => !t.parked)) return;
    const far = (x: BallInternal) => progressAlong(this.hole.path, x.state.pos).along;
    const best = b.twins.reduce((a, t) => (far(t) > far(a) + 0.01 ? t : a), b);
    if (best !== b) this.become(b, best);
    this.dropTwins(b);
    const how = b.parked;
    b.parked = null;
    this.toRest(b);
    this.events.push({ type: how, ball: b.state.id });
  }

  /** Report something that happened to a ball (a side ball only reports what it picked up). */
  private emit(b: BallInternal, e: SimEvent): void {
    if (!b.owner) this.events.push(e);
    else if (e.type === 'collect' || e.type === 'lock') this.events.push({ ...e, ball: b.owner.state.id });
  }

  /** Jump the obstacle clock (teleports machinery; used by tools/tests, not gameplay). */
  setTick(tick: number): void {
    this.tick = tick;
    for (const k of this.kinematic) {
      const pose = this.poseOf(k.o, tick * DT);
      k.body.setTranslation({ x: pose.p[0], y: pose.p[1], z: pose.p[2] }, true);
      k.body.setRotation({ x: pose.q[0], y: pose.q[1], z: pose.q[2], w: pose.q[3] }, true);
      k.on = joined(k.o.wave, this.broken, tick * DT) >= 1;
      k.body.setEnabled(k.on);
    }
    for (const x of this.timed) {
      x.on = this.timedOn(x.o, tick * DT);
      x.collider.setEnabled(x.on);
    }
  }

  /** Put a ball at a position, at rest (hazard reset, rescue, debug teleport). */
  placeBall(id: string, pos: Vec3): void {
    const b = this.balls.get(id);
    if (!b) return;
    this.dropTwins(b);
    this.clearCards(b);
    b.loop = null;
    b.ride = null;
    b.body.setEnabled(true);
    b.body.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setGravityScale(0, true);
    b.state.pos = [...pos];
    b.state.vel = [0, 0, 0];
    b.state.phase = 'rest';
    b.state.lastRest = [...pos];
    b.slowTime = 0;
    b.inBoost = false;
    b.springFired = false;
  }

  /** Remove a ball from play (picked up after hitting the stroke limit). */
  pickUp(id: string): void {
    const b = this.balls.get(id);
    if (!b) return;
    this.dropTwins(b);
    this.dropMate(b);
    b.state.phase = 'holed';
    b.loop = null;
    b.ride = null;
    b.body.setEnabled(false);
  }

  // ------------------------------------------------------------------------------------------
  // Stepping
  // ------------------------------------------------------------------------------------------

  step(): void {
    const tNext = (this.tick + 1) * DT;
    // 1. Drive kinematic machinery to its pose at the end of this step.
    if (this.timed.length || this.hole.boss) this.updateTimed(tNext);
    for (const k of this.kinematic) {
      const pose = this.poseOf(k.o, tNext);
      k.body.setNextKinematicTranslation({ x: pose.p[0], y: pose.p[1], z: pose.p[2] });
      k.body.setNextKinematicRotation({ x: pose.q[0], y: pose.q[1], z: pose.q[2], w: pose.q[3] });
    }

    // 2. Custom forces (rolling resistance, surfaces, zones, cup).
    for (const b of this.balls.values()) this.preStep(b);

    // 3. Physics.
    if (this.safeTee) this.updateSafeTee();
    const before = this.ballsNearSwats();
    this.world.step(this.eventQueue);
    for (const s of before) this.softenSwat(s);

    // 4. Collision events.
    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const i1 = this.colliderInfo.get(h1);
      const i2 = this.colliderInfo.get(h2);
      if (!i1 || !i2) return;
      const [ballInfoHandle, other] = i1.role === 'ball' ? [h1, i2] : [h2, i1];
      if (other.role === 'ball') return;
      const ball = this.findBallByCollider(ballInfoHandle);
      if (!ball || ball.state.phase !== 'moving') return;
      this.onContact(ball, other);
    });

    // 5. Post-step: hazards, cup, settle.
    for (const b of this.balls.values()) this.postStep(b);
    this.tick++;
  }

  /**
   * Balls become solid once clear of the tee, and harmless again if reset onto it. A ball is
   * never switched on while overlapping a solid one, which would fling both apart.
   */
  private updateSafeTee(): void {
    const tee = this.hole.tee;
    for (const b of this.balls.values()) {
      if (!b.body.isEnabled() || b.owner) continue;
      const p = b.body.translation();
      const onTee =
        Math.hypot(p.x - tee[0], p.z - tee[2]) < SAFE_TEE_RADIUS && Math.abs(p.y - tee[1]) < 1;
      const solid = !onTee && (b.solid || !this.touchingSolid(b));
      if (solid === b.solid) continue;
      b.solid = solid;
      this.setPassing(b, b.pass > 0);
    }
  }

  private touchingSolid(b: BallInternal): boolean {
    const p = b.body.translation();
    for (const o of this.balls.values()) {
      if (o === b || !o.solid || !o.body.isEnabled()) continue;
      const q = o.body.translation();
      if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < PHYSICS.ballRadius * 2 + 0.01) return true;
    }
    return false;
  }

  /** Balls within reach of a swinging hammer or rolling ball, as they are before the step. */
  private ballsNearSwats(): { b: BallInternal; p: RAPIER.Vector; v: RAPIER.Vector }[] {
    const out: { b: BallInternal; p: RAPIER.Vector; v: RAPIER.Vector }[] = [];
    for (const k of this.kinematic) {
      if (!k.on || (k.o.type !== 'pendulum' && k.o.type !== 'roller')) continue;
      const pose = this.poseOf(k.o, (this.tick + 1) * DT);
      const arm = k.o.type === 'pendulum' ? pendulumDims(k.o).length : 0;
      const off = rotateVec(pose.q, [0, -arm, 0]);
      const reach = (k.o.type === 'roller' ? k.o.radius : 0.55) + PHYSICS.ballRadius + 0.25;
      for (const b of this.balls.values()) {
        const p = b.body.translation();
        if (Math.hypot(p.x - pose.p[0] - off[0], p.y - pose.p[1] - off[1], p.z - pose.p[2] - off[2]) < reach)
          out.push({ b, p: { x: p.x, y: p.y, z: p.z }, v: b.body.linvel() });
      }
    }
    return out;
  }

  /** A swat knocks a ball along the green; it never pops it up and over the rails. */
  private softenSwat({ b, p: p0, v: v0 }: { b: BallInternal; p: RAPIER.Vector; v: RAPIER.Vector }): void {
    // Pinned against a rail, the physics would squeeze it out upwards: hold it down instead.
    const p = b.body.translation();
    const rise = Math.max(0, v0.y) * DT;
    if (p.y > p0.y + rise + SWAT_STEP) b.body.setTranslation({ x: p.x, y: p0.y + rise, z: p.z }, true);
    const v = b.body.linvel();
    const up = Math.max(SWAT_LIFT, v0.y);
    const fast = Math.max(SWAT_SPEED, Math.hypot(v0.x, v0.z));
    const speed = Math.hypot(v.x, v.z);
    if (v.y <= up && speed <= fast) return;
    const k = speed > fast ? fast / speed : 1;
    b.body.setLinvel({ x: v.x * k, y: Math.min(v.y, up), z: v.z * k }, true);
  }

  private findBallByCollider(handle: number): BallInternal | undefined {
    for (const b of this.balls.values()) if (b.collider.handle === handle) return b;
    return undefined;
  }

  private groundProbe(b: BallInternal): { info: ColliderInfo; ny: number } | null {
    const t = b.body.translation();
    const ray = new RAPIER.Ray({ x: t.x, y: t.y, z: t.z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRayAndGetNormal(
      ray,
      PHYSICS.ballRadius + 0.09,
      true,
      undefined,
      groups(GROUP_RAY, GROUP_WORLD | (b.pass > 0 ? 0 : GROUP_MACHINE)),
    );
    if (!hit) return null;
    const info = this.colliderInfo.get(hit.collider.handle);
    if (!info || info.role === 'ball') return null;
    return { info, ny: hit.normal.y };
  }

  private zonesAt(p: Vec3): Zone[] {
    const out: Zone[] = [];
    for (const z of this.hole.zones)
      if ((!z.wave || this.broken.length >= z.wave) && inYawBox(p, z.center, z.size, z.rotY)) out.push(z);
    return out;
  }

  private preStep(b: BallInternal): void {
    const s = b.state;
    if (s.phase === 'holed' || s.phase === 'sinking') return;
    if (b.pass > 0) this.tickPassing(b);
    if (b.loop) {
      this.rideLoop(b);
      return;
    }
    if (b.ride) {
      this.ridePipe(b);
      return;
    }
    const t = b.body.translation();
    const pos: Vec3 = [t.x, t.y, t.z];
    const lv = b.body.linvel();
    let v: Vec3 = [lv.x, lv.y, lv.z];

    // Moving platforms carry the ball (both resting and rolling).
    const ground = this.groundProbe(b);
    if (ground?.info.obstacle?.type === 'mover' && ground.info.role === 'floor') {
      const o = ground.info.obstacle;
      const a = this.poseOf(o, this.tick * DT).p;
      const c = this.poseOf(o, (this.tick + 1) * DT).p;
      b.body.setTranslation({ x: t.x + c[0] - a[0], y: t.y + c[1] - a[1], z: t.z + c[2] - a[2] }, true);
    }

    // The bridge it stood on has gone.
    if (this.bridges && s.phase === 'rest' && !ground) {
      s.phase = 'moving';
      b.slowTime = 0;
      b.moveTime = 0;
      b.body.setGravityScale(this.hole.gravityScale, true);
    }
    if (s.phase === 'rest' || b.parked) {
      b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.preVel = [0, 0, 0];
      return;
    }

    const zones = this.zonesAt(pos);
    let surface: SurfaceKind = ground?.info.surface ?? 'grass';
    let gravity = this.hole.gravityScale;
    let boosted = false;
    let sprung = false;
    for (const z of zones) {
      if (z.kind === 'sand' || z.kind === 'ice' || z.kind === 'sticky') surface = z.kind;
      else if (z.kind === 'lowGravity') gravity = z.strength;
      else if (z.kind === 'conveyor' && ground) {
        const d = dirVec(z.dir);
        v = [v[0] + d[0] * z.strength * DT, v[1], v[2] + d[2] * z.strength * DT];
      } else if (z.kind === 'boost' && ground) {
        boosted = true;
        const d = dirVec(z.dir);
        const along = v[0] * d[0] + v[2] * d[2];
        if (along < z.strength) {
          const add = Math.min(z.strength - along, 60 * DT);
          v = [v[0] + d[0] * add, v[1], v[2] + d[2] * add];
        }
        if (!b.inBoost) this.emit(b, { type: 'boost', ball: s.id });
      } else if (z.kind === 'spring') {
        sprung = true;
        // Launch pad: pops a rolling ball straight up (once per visit), keeping its pace. A ball
        // that hops onto the pad still gets launched as soon as it touches down on it.
        const padTop = z.center[1] - z.size[1] / 2 + 0.05;
        const low = pos[1] - padTop < PHYSICS.ballRadius + 0.14 && v[1] < 1.2;
        if (!b.springFired && (ground || low) && v[1] < z.strength) {
          v = [v[0], z.strength, v[2]];
          b.springFired = true;
          this.emit(b, { type: 'boost', ball: s.id });
        }
      } else if (z.kind === 'oneWay') {
        const d = dirVec(z.dir);
        const along = v[0] * d[0] + v[2] * d[2];
        if (along < 0) {
          v = [v[0] - 1.6 * along * d[0], v[1], v[2] - 1.6 * along * d[2]];
          this.emit(b, { type: 'wall', ball: s.id, speed: -along });
        }
      }
    }
    b.inBoost = boosted;
    if (!sprung) b.springFired = false;
    s.surface = surface;
    s.grounded = !!ground;
    b.body.setGravityScale(gravity, true);

    const sp = SURFACES[surface];
    const wind = this.hole.wind;
    // Only pushes balls that are really rolling, so a slow ball can still settle.
    const feels = b.heavy ? b.heavy.feels : 1;
    if ((wind[0] || wind[1]) && Math.hypot(v[0], v[2]) > 0.6)
      v = [v[0] + wind[0] * feels * DT, v[1], v[2] + wind[1] * feels * DT];
    // Homing Putts: bend a ball that is rolling towards the cup a little further towards it.
    // It turns the velocity without speeding it up, so it never adds energy.
    const homing = Math.max(this.hole.homing ?? 0, b.beacon ? BEACON.turn : 0);
    if (homing > 0 && ground) {
      const range = b.beacon ? BEACON.range : HOMING_RANGE;
      const cup = this.goal(pos);
      const dx = cup[0] - pos[0],
        dz = cup[2] - pos[2];
      const dist = Math.hypot(dx, dz);
      const speed = Math.hypot(v[0], v[2]);
      if (speed > 0.4 && dist > 0.12 && dist < range && Math.abs(cup[1] - pos[1]) < 1) {
        const cosA = (v[0] * dx + v[2] * dz) / (speed * dist);
        if (cosA > 0.2) {
          const want = Math.atan2(dz, dx) - Math.atan2(v[2], v[0]);
          const diff = Math.atan2(Math.sin(want), Math.cos(want));
          const rate = homing * (1 - dist / range);
          const turn = Math.max(-rate * DT, Math.min(rate * DT, diff));
          const c = Math.cos(turn),
            sn = Math.sin(turn);
          v = [v[0] * c - v[2] * sn, v[1], v[0] * sn + v[2] * c];
        }
      }
    }
    v = this.cardForces(b, v);
    if (b.braked && ground) b.body.setGravityScale(0, true); // holds on a slope too
    // Magnets bend a rolling ball; a slow one is left to settle.
    if (ground && !b.braked && Math.hypot(v[0], v[2]) > 0.35)
      for (const o of this.hole.obstacles) {
        if (o.type !== 'magnet' || (o.wave && this.broken.length < o.wave)) continue;
        if (!magnetOn(o, this.clockOf(o, this.tick * DT))) continue;
        const dx = o.pos[0] - pos[0],
          dz = o.pos[2] - pos[2];
        const d = Math.hypot(dx, dz);
        if (d >= o.radius || d < 1e-3 || Math.abs(pos[1] - o.pos[1]) > 0.8) continue;
        const k = (feels * o.strength * Math.sin((Math.PI * d) / o.radius) * DT) / d;
        v = [v[0] + dx * k, v[1], v[2] + dz * k];
      }
    if (ground) {
      // Rolling resistance acts along the velocity, scaled by how flat the ground is.
      const speed = Math.hypot(v[0], v[1], v[2]);
      if (speed > 1e-5) {
        const dec = Math.min(speed, sp.rolling * DT * ground.ny);
        const k = (speed - dec) / speed;
        v = [v[0] * k, v[1] * k, v[2] * k];
      }
      const dk = Math.max(0, 1 - sp.drag * DT);
      v = [v[0] * dk, v[1], v[2] * dk];
    } else {
      const dk = 1 - PHYSICS.airDrag * DT;
      v = [v[0] * dk, v[1], v[2] * dk];
    }
    const hs = Math.hypot(v[0], v[2]);
    if (hs > PHYSICS.highSpeed) {
      const k = Math.max(0, 1 - (PHYSICS.highSpeedDrag * (hs - PHYSICS.highSpeed) * DT) / hs);
      v = [v[0] * k, v[1], v[2] * k];
    }
    const total = Math.hypot(v[0], v[1], v[2]);
    if (total > PHYSICS.maxSpeed) v = v.map((c) => (c * PHYSICS.maxSpeed) / total) as Vec3;

    // Cup: pull, sink or lip out.
    const cup = this.hole.cup;
    const dCup = distXZ(pos, cup);
    const onCupLevel = Math.abs(pos[1] - (cup[1] + PHYSICS.ballRadius)) < 0.2;
    b.lipCooldown = Math.max(0, b.lipCooldown - DT);
    const cupR = PHYSICS.cupRadius * this.hole.cupScale;
    if (onCupLevel && dCup < PHYSICS.cupPullRadius * this.hole.cupScale && this.cupOpen) {
      const hsp = Math.hypot(v[0], v[2]);
      if (dCup < cupR) {
        if (hsp < PHYSICS.sinkSpeed) {
          s.phase = 'sinking';
          b.sinkT = 0;
          b.sinkFrom = pos;
          b.body.setEnabled(false);
          const lead = this.leadOf(b);
          if (lead) {
            this.halfDone(lead, b);
            return;
          }
          const owner = b.owner ?? b;
          if (b.owner) this.become(owner, b);
          this.dropTwins(owner);
          this.events.push({ type: 'sunk', ball: owner.state.id });
          return;
        } else if (b.lipCooldown <= 0) {
          // Lip out: deflect based on how off-centre the ball crossed the cup.
          const cx = cup[0] - pos[0],
            cz = cup[2] - pos[2];
          const crossZ = v[0] * cz - v[2] * cx;
          const ang = (crossZ > 0 ? -1 : 1) * (0.35 + 0.5 * (dCup / cupR));
          const c = Math.cos(ang),
            sn = Math.sin(ang);
          const nx = v[0] * c - v[2] * sn;
          const nz = v[0] * sn + v[2] * c;
          v = [nx * PHYSICS.lipOutSpeedKeep, v[1] + 1.2, nz * PHYSICS.lipOutSpeedKeep];
          b.lipCooldown = 0.4;
          this.emit(b, { type: 'lipout', ball: s.id });
        }
      } else if (hsp < 3 && !b.braked) {
        const k = (PHYSICS.cupPull * DT) / Math.max(dCup, 1e-3);
        v = [v[0] + (cup[0] - pos[0]) * k, v[1], v[2] + (cup[2] - pos[2]) * k];
      }
    }

    b.preVel = v;
    b.body.setLinvel({ x: v[0], y: v[1], z: v[2] }, true);
  }

  /** What the Club Cards do to a rolling ball's velocity this tick. */
  private cardForces(b: BallInternal, v: Vec3): Vec3 {
    const s = b.state;
    if (b.braked) return [0, s.grounded ? 0 : Math.min(0, v[1]), 0];
    if (b.gust) {
      const d = b.gust.dir;
      const along = v[0] * d[0] + v[2] * d[2];
      const keep = Math.max(0, 1 - GUST.grip * DT);
      const go = along + GUST.push * DT;
      v = [(v[0] - d[0] * along) * keep + d[0] * go, v[1], (v[2] - d[2] * along) * keep + d[2] * go];
      b.gust.left -= DT;
      if (b.gust.left <= 0) b.gust = null;
      b.bend = null;
    }
    if (b.bend) {
      const turn = b.bend.rate * DT;
      const c = Math.cos(turn),
        sn = Math.sin(turn);
      v = [v[0] * c - v[2] * sn, v[1], v[0] * sn + v[2] * c];
      b.bend.left -= Math.abs(turn);
      if (b.bend.left <= 0) b.bend = null;
    }
    return v;
  }

  private onContact(b: BallInternal, other: ColliderInfo): void {
    const v = b.preVel;
    const speed = Math.hypot(v[0], v[1], v[2]);
    if (b.lob && v[1] < -0.5 && b.body.linvel().y > v[1] * 0.5) {
      // A lob comes down soft, on the green or on top of a wall: it keeps its line but loses most
      // of its pace. (Hitting the side of something leaves its fall alone.)
      b.lob = false;
      const lv = b.body.linvel();
      b.body.setLinvel({ x: lv.x * LOB.soft, y: lv.y, z: lv.z * LOB.soft }, true);
      if (other.role !== 'floor') this.emit(b, { type: 'land', ball: b.state.id, speed: -v[1] });
    }
    if (b.sticky && other.role !== 'floor') {
      // Splat: it stays where it hit (and slides down if that was in the air).
      b.sticky = false;
      b.bend = null;
      b.gust = null;
      b.braked = true;
      this.emit(b, { type: 'wall', ball: b.state.id, speed: Math.max(1, speed) });
      return;
    }
    if (b.heavy && other.machine) {
      // Barges on through, a little slower.
      const k = b.heavy.keep;
      this.goThrough(b, HEAVY.through);
      b.body.setLinvel({ x: v[0] * k, y: v[1], z: v[2] * k }, true);
      this.emit(b, { type: 'wall', ball: b.state.id, speed: Math.max(1, speed) });
      return;
    }
    if (other.obstacle?.type === 'bumper') {
      b.bend = null;
      const o = other.obstacle;
      const t = b.body.translation();
      const nx = t.x - o.pos[0],
        nz = t.z - o.pos[2];
      const l = Math.hypot(nx, nz) || 1;
      const lv = b.body.linvel();
      const boost = PHYSICS.bumperBoost * o.strength * (b.heavy ? b.heavy.feels : 1);
      b.body.setLinvel({ x: lv.x + (nx / l) * boost, y: lv.y, z: lv.z + (nz / l) * boost }, true);
      this.emit(b, { type: 'bumper', ball: b.state.id, obstacle: o.id });
      return;
    }
    if (other.role === 'floor') {
      if (v[1] < -2.2) this.emit(b, { type: 'land', ball: b.state.id, speed: -v[1] });

      return;
    }
    b.bend = null; // a rail straightens a curving putt out
    if (speed > 0.8) this.emit(b, { type: 'wall', ball: b.state.id, speed });
  }

  private postStep(b: BallInternal): void {
    const s = b.state;
    if (s.phase === 'holed' || b.loop || b.ride) return;
    if (s.phase === 'sinking') {
      b.sinkT += DT;
      const k = Math.min(1, b.sinkT / 0.28);
      const cup = this.hole.cup;
      s.pos = [
        b.sinkFrom[0] + (cup[0] - b.sinkFrom[0]) * k,
        b.sinkFrom[1] - 0.32 * k * k,
        b.sinkFrom[2] + (cup[2] - b.sinkFrom[2]) * k,
      ];
      s.vel = [0, 0, 0];
      if (k >= 1) {
        s.phase = 'holed';
        if (b.owner) this.removeBall(s.id);
        else this.events.push({ type: 'holed', ball: s.id });
      }
      return;
    }

    const t = b.body.translation();
    const lv = b.body.linvel();
    s.pos = [t.x, t.y, t.z];
    s.vel = [lv.x, lv.y, lv.z];

    if (s.phase === 'rest' || b.parked) {
      // Pushed by machinery or another ball?
      if (Math.hypot(lv.x, lv.y, lv.z) > 0.6) {
        s.phase = 'moving';
        b.parked = null;
        b.body.setGravityScale(this.hole.gravityScale, true);
        b.slowTime = 0;
        b.moveTime = 0;
      }
    }
    // Hazards apply to resting balls too (a platform can carry one into the water).
    if (this.checkHazards(b)) return;
    if (s.phase !== 'moving' || b.parked) return;

    // Loop-the-loop entry.
    b.loopCooldown = Math.max(0, b.loopCooldown - DT);
    if (b.loopCooldown <= 0) {
      for (const o of this.hole.obstacles) {
        if (o.type !== 'loop') continue;
        const f = dirVec(o.rotY),
          sd = dirVec(o.rotY + Math.PI / 2);
        const d: Vec3 = [s.pos[0] - o.pos[0], s.pos[1] - o.pos[1], s.pos[2] - o.pos[2]];
        const along = d[0] * f[0] + d[2] * f[2];
        const side = d[0] * sd[0] + d[2] * sd[2];
        const vf = lv.x * f[0] + lv.z * f[2];
        if (
          along > -0.05 &&
          along < 0.35 &&
          Math.abs(side) < o.width / 2 &&
          Math.abs(d[1] - PHYSICS.ballRadius) < 0.2 &&
          vf > 2
        ) {
          b.loop = { o, phi: 0, v: Math.hypot(lv.x, lv.z) };
          b.body.setEnabled(false);
          return;
        }
      }
    }

    // Teleporters.
    b.teleCooldown = Math.max(0, b.teleCooldown - DT);
    if (b.teleCooldown <= 0) {
      for (const o of this.hole.obstacles) {
        if (o.type !== 'teleporter') continue;
        if (
          distXZ(s.pos, o.a) < o.radius &&
          Math.abs(s.pos[1] - o.a[1] - PHYSICS.ballRadius) < 0.4 &&
          (o.maxSpeed === undefined || Math.hypot(lv.x, lv.z) < o.maxSpeed)
        ) {
          const d = dirVec(o.exitDir);
          const speed = o.exitSpeed ?? Math.max(2.5, Math.hypot(lv.x, lv.z));
          const np: Vec3 = [o.b[0] + d[0] * 0.45, o.b[1] + PHYSICS.ballRadius + 0.02, o.b[2] + d[2] * 0.45];
          b.teleCooldown = PHYSICS.teleportCooldown;
          this.emit(b, { type: 'teleport', ball: s.id, obstacle: o.id });
          if (o.look === 'pipe') {
            this.enterPipe(b, o, np, [d[0] * speed, 0, d[2] * speed], Math.hypot(lv.x, lv.z));
            return;
          }
          b.body.setTranslation({ x: np[0], y: np[1], z: np[2] }, true);
          b.body.setLinvel({ x: d[0] * speed, y: 0, z: d[2] * speed }, true);
          s.pos = np;
          break;
        }
      }
    }

    // Collectibles (generous magnetic radius; hidden cases want the ball to roll right over them).
    for (const [id, c] of this.activeItems) {
      const dx = s.pos[0] - c.pos[0],
        dy = s.pos[1] - c.pos[1],
        dz = s.pos[2] - c.pos[2];
      const rad = c.kind === 'case' ? CASE_PICKUP_RADIUS : PICKUP_RADIUS;
      if (dx * dx + dy * dy + dz * dz < rad * rad) {
        this.activeItems.delete(id);
        this.emit(b, { type: 'collect', ball: s.id, item: id });
      }
    }

    if (this.hole.boss) this.hitLocks(b);
    if (this.pins.length) this.hitPins(b);

    // Settling.
    b.moveTime += DT;
    const speed = Math.hypot(lv.x, lv.y, lv.z);
    const ground = this.groundProbe(b);
    const settleSpeed = PHYSICS.settleSpeed * SURFACES[s.surface].settle;
    if (ground && speed < settleSpeed) {
      b.slowTime += DT;
      const flat = ground.ny > PHYSICS.settleFlatness;
      if (((flat || b.braked) && b.slowTime > PHYSICS.settleTime) || b.slowTime > 1.0) {
        this.stop(b, 'rest');
        return;
      }
    } else {
      b.slowTime = 0;
    }

    // Stuck: moving for a while without getting anywhere (e.g. rocking in a trough). A ball
    // spinning round a funnel is going somewhere (down the hole), however little it moves.
    b.stuckTimer += DT;
    if (b.stuckTimer > PHYSICS.stuckTime && this.inFunnel(s.pos)) {
      b.stuckTimer = 0;
      b.stuckAnchor = [...s.pos];
    }
    if (b.stuckTimer > PHYSICS.stuckTime) {
      const dx = s.pos[0] - b.stuckAnchor[0],
        dz = s.pos[2] - b.stuckAnchor[2];
      if (Math.hypot(dx, dz) < PHYSICS.stuckDistance) {
        this.stop(b, 'stuck');
        return;
      }
      b.stuckTimer = 0;
      b.stuckAnchor = [...s.pos];
    }
    if (b.moveTime > PHYSICS.maxShotTime) {
      this.stop(b, 'stuck');
    }
  }

  /**
   * Analytic ride around a loop: speed from energy conservation (plus a little friction), the
   * ball detaches if the track can no longer hold it (too slow at the top) or rolls back if it
   * runs out of speed on the way up. Deterministic and immune to collider seams.
   */
  private rideLoop(b: BallInternal): void {
    const L = b.loop!;
    const o = L.o;
    const rho = o.radius - PHYSICS.ballRadius;
    const g = Math.abs(PHYSICS.gravity) * this.hole.gravityScale;
    const f = dirVec(o.rotY),
      sd = dirVec(o.rotY + Math.PI / 2);
    const lateral = o.shift / (Math.PI * 2);
    const at = (phi: number): Vec3 => {
      const k1 = o.radius * Math.sin(phi),
        k2 = o.radius - rho * Math.cos(phi),
        k3 = lateral * phi;
      return [o.pos[0] + f[0] * k1 + sd[0] * k3, o.pos[1] + k2, o.pos[2] + f[2] * k1 + sd[2] * k3];
    };
    const tangent = (phi: number, v: number): Vec3 => [
      v * (f[0] * Math.cos(phi)) + sd[0] * lateral * (v / rho),
      v * Math.sin(phi),
      v * (f[2] * Math.cos(phi)) + sd[2] * lateral * (v / rho),
    ];
    const release = (vel: Vec3) => {
      const p = b.state.pos;
      b.body.setEnabled(true);
      b.body.setTranslation({ x: p[0], y: p[1], z: p[2] }, true);
      b.body.setLinvel({ x: vel[0], y: vel[1], z: vel[2] }, true);
      b.loop = null;
      b.loopCooldown = 0.5;
    };
    // energy: v^2 = v0^2 - 2 g rho (1 - cos phi), integrated incrementally with friction
    const phi0 = L.phi;
    L.phi += (L.v * DT) / rho;
    const dh = rho * (Math.cos(phi0) - Math.cos(L.phi));
    const v2 = L.v * L.v - 2 * g * dh;
    L.v = v2 > 0 ? Math.sqrt(v2) * (1 - 0.12 * DT) : 0;
    b.state.vel = tangent(L.phi, L.v);
    if (L.phi >= Math.PI * 2) {
      const end = at(Math.PI * 2);
      b.state.pos = [end[0], o.pos[1] + PHYSICS.ballRadius + 0.005, end[2]];
      release([f[0] * L.v, 0, f[2] * L.v]);
      return;
    }
    b.state.pos = at(L.phi);
    const normal = (L.v * L.v) / rho + g * Math.cos(L.phi);
    if (L.v <= 0.05 || normal < 0) release(b.state.vel); // fall off / roll back
  }

  /** Take a ball off the green and send it down a pipe, to come out at `exit` going `out`. */
  private enterPipe(b: BallInternal, o: Teleporter, exit: Vec3, out: Vec3, speed: number): void {
    // The ball rolls on the bottom of the tube, not down its middle.
    const sag = pipeRadius(o) - PHYSICS.ballRadius - 0.01;
    const inside = pipeLine(o).map((p): Vec3 => [p[0], p[1] - sag, p[2]]);
    const line: Vec3[] = [[...b.state.pos], ...inside, exit];
    const length = [0];
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1],
        q = line[i];
      length.push(length[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
    }
    b.ride = { line, length, at: 0, speed: clamp(speed, PIPE_SPEED[0], PIPE_SPEED[1]), out };
    b.body.setEnabled(false);
    b.state.grounded = false;
  }

  private ridePipe(b: BallInternal): void {
    const ride = b.ride!;
    const { line, length } = ride;
    const drop = line[0][1] - b.state.pos[1];
    const v = clamp(Math.sqrt(Math.max(0, ride.speed ** 2 + 2 * PIPE_PULL * drop)), PIPE_SPEED[0], PIPE_SPEED[1]);
    ride.at += v * DT;
    let i = 1;
    while (i < line.length - 1 && length[i] < ride.at) i++;
    const p = line[i - 1],
      q = line[i];
    const span = length[i] - length[i - 1] || 1;
    const k = clamp((ride.at - length[i - 1]) / span, 0, 1);
    b.state.pos = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    b.state.vel = [((q[0] - p[0]) / span) * v, ((q[1] - p[1]) / span) * v, ((q[2] - p[2]) / span) * v];
    if (ride.at < length[length.length - 1]) return;
    const [x, y, z] = line[line.length - 1];
    b.body.setEnabled(true);
    b.body.setTranslation({ x, y, z }, true);
    b.body.setLinvel({ x: ride.out[0], y: 0, z: ride.out[2] }, true);
    b.state.pos = [x, y, z];
    b.state.vel = [...ride.out];
    b.ride = null;
    b.teleCooldown = PHYSICS.teleportCooldown;
  }

  private stop(b: BallInternal, how: 'rest' | 'stuck'): void {
    this.toRest(b);
    const lead = this.leadOf(b);
    if (lead) {
      b.parked = how;
      b.state.phase = 'moving';
      this.settlePair(lead);
    } else if (b.owner || b.twins.length) this.park(b, how);
    else this.events.push({ type: how, ball: b.state.id });
  }

  private toRest(b: BallInternal): void {
    this.clearCards(b);
    b.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.body.setGravityScale(0, true);
    b.state.vel = [0, 0, 0];
    b.state.phase = 'rest';
    b.slowTime = 0;
    b.springFired = false;
  }

  /** Water and out-of-bounds: reset to the last rest spot. Returns true if a reset happened. */
  private checkHazards(b: BallInternal): boolean {
    const s = b.state;
    const p = s.pos;
    const oob =
      p[1] < this.killY ||
      p[0] < this.bounds.min[0] - 1 ||
      p[0] > this.bounds.max[0] + 1 ||
      p[2] < this.bounds.min[2] - 1 ||
      p[2] > this.bounds.max[2] + 1;
    // Water first: a ball that flies off the course into a pond splashes (even past the bounds).
    let water = false;
    for (const z of this.hole.zones) {
      if (z.kind === 'water' && inYawBox(p, z.center, z.size, z.rotY)) {
        water = true;
        break;
      }
    }
    b.hop = Math.max(0, b.hop - DT);
    if (!oob && !water) return false;
    if (this.skipOff(b)) return false;
    if (this.lostOne(b)) return true;
    const lead = this.leadOf(b);
    this.events.push({ type: water ? 'water' : 'oob', ball: (lead ?? b).state.id });
    this.placeBall(s.id, s.lastRest);
    if (lead) {
      b.parked = 'rest';
      s.phase = 'moving';
      this.settlePair(lead);
    }
    return true;
  }

  /** Skipper: instead of being lost the ball bounces back up and flies on. */
  private skipOff(b: BallInternal): boolean {
    const s = b.state;
    const p = s.pos;
    const { min, max } = this.bounds;
    if (p[0] < min[0] - 1 || p[0] > max[0] + 1 || p[2] < min[2] - 1 || p[2] > max[2] + 1) return false;
    if (b.hop > 0) return true;
    if (!b.skips || s.phase !== 'moving') return false;
    b.skips--;
    b.hop = 0.3;
    const rise = clamp(s.lastRest[1] - p[1] + SKIP.lift, SKIP.lift, SKIP.most);
    const lv = b.body.linvel();
    const flat = Math.hypot(lv.x, lv.z);
    const k = flat > 0.05 ? Math.max(SKIP.pace, flat) / flat : 0;
    const up = Math.sqrt(2 * Math.abs(PHYSICS.gravity) * this.hole.gravityScale * rise);
    b.body.setLinvel({ x: lv.x * k, y: up, z: lv.z * k }, true);
    this.emit(b, { type: 'skip', ball: s.id });
    return true;
  }

  /** Release WASM memory. */
  dispose(): void {
    this.eventQueue.free();
    this.world.free();
    this.balls.clear();
  }
}

/** The most a swinging or rolling obstacle can send a ball upwards, and along the ground. */
const SWAT_LIFT = 0.6;
const SWAT_SPEED = 3.2;
/** How hard a shutter knocks a ball out from under it. */
const SHUTTER_KNOCK = 3.4;
/** Most a ball may be lifted in one tick by being pressed, on top of what it was already doing. */
const SWAT_STEP = 0.03;

function solidColliderDesc(shape: 'box' | 'cylinder' | 'ball', size: Vec3): RAPIER.ColliderDesc {
  return shape === 'box'
    ? RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
    : shape === 'ball'
      ? RAPIER.ColliderDesc.ball(size[0] / 2)
      : RAPIER.ColliderDesc.cylinder(size[1] / 2, size[0] / 2);
}

/**
 * A dome is a triangle mesh of its bell-shaped surface (v1.9; was the convex hull of a spherical
 * cap), with internal edges smoothed so the ball rolls over it without catching on facets.
 */
function domeColliderDesc(s: Solid): RAPIER.ColliderDesc {
  const pts = domeGrid(s.center, s.size);
  const v = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => v.set(p, i * 3));
  return RAPIER.ColliderDesc.trimesh(v, new Uint32Array(domeGridIndex()), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
}

/** A funnel's basin as a triangle mesh (internal edges smoothed), open at the hole. */
function funnelColliderDesc(s: Solid): RAPIER.ColliderDesc {
  const pts = funnelGrid(s.center, s.size);
  const v = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => v.set(p, i * 3));
  return RAPIER.ColliderDesc.trimesh(v, new Uint32Array(funnelGridIndex()), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
}

/** Top surface of a ribbon as a triangle mesh (internal edges smoothed so seams can't kick). */
function ribbonColliderDesc(s: Solid): RAPIER.ColliderDesc {
  const { left, right } = solidRibbon(s);
  const n = left.length;
  const v = new Float32Array(n * 6);
  left.forEach((p, i) => v.set(p, i * 6));
  right.forEach((p, i) => v.set(p, i * 6 + 3));
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const l0 = i * 2,
      r0 = i * 2 + 1,
      l1 = i * 2 + 2,
      r1 = i * 2 + 3;
    // (Where a tight bend's inner edge is gathered to a point, one half is empty: leave it out.)
    for (const tri of [
      [r0, l0, l1],
      [r0, l1, r1],
    ]) {
      const [a, b, c] = tri.map((k) => [v[k * 3], v[k * 3 + 1], v[k * 3 + 2]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      if (Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) > 1e-6)
        idx.push(...tri);
    }
  }
  return RAPIER.ColliderDesc.trimesh(v, new Uint32Array(idx), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
}

function defaultRestitution(role: Solid['role'], surface: SurfaceKind): number {
  if (role === 'floor') return SURFACES[surface].restitution;
  return surface === 'rubber' ? 0.95 : PHYSICS.wallRestitution;
}

/**
 * The height of each green, for finding the lowest. A curved floor can climb along its length, so
 * it counts at its lowest point; the rest at their tops.
 */
export function greenHeights(solids: Solid[]): number[] {
  return solids
    .filter((s) => s.role === 'floor')
    .map((s) => (s.shape === 'ribbon' ? computeBounds([s]).min[1] + s.size[1] : computeBounds([s]).max[1]));
}

export function computeBounds(solids: Solid[]): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const s of solids) {
    if (s.shape === 'funnel') {
      const a = s.size[0] / 2;
      for (let i = 0; i < 3; i++) {
        const lo = i === 1 ? s.center[1] - s.size[1] - 0.1 : s.center[i] - a;
        const hi = i === 1 ? s.center[1] : s.center[i] + a;
        min[i] = Math.min(min[i], lo);
        max[i] = Math.max(max[i], hi);
      }
      continue;
    }
    if (s.shape === 'dome') {
      const a = s.size[0] / 2;
      for (let i = 0; i < 3; i++) {
        const lo = i === 1 ? s.center[1] - 0.05 : s.center[i] - a;
        const hi = i === 1 ? s.center[1] + s.size[1] : s.center[i] + a;
        min[i] = Math.min(min[i], lo);
        max[i] = Math.max(max[i], hi);
      }
      continue;
    }
    if (s.shape === 'ribbon') {
      const { left, right } = solidRibbon(s);
      for (const p of [...left, ...right])
        for (const dy of [0, -s.size[1]])
          for (let i = 0; i < 3; i++) {
            const v = p[i] + (i === 1 ? dy : 0);
            min[i] = Math.min(min[i], v);
            max[i] = Math.max(max[i], v);
          }
      continue;
    }
    const q = quatFromEuler(s.rot[0], s.rot[1], s.rot[2]);
    for (const sx of [-0.5, 0.5])
      for (const sy of [-0.5, 0.5])
        for (const sz of [-0.5, 0.5]) {
          const c = rotateVec(q, [s.size[0] * sx, s.size[1] * sy, s.size[2] * sz]);
          for (let i = 0; i < 3; i++) {
            min[i] = Math.min(min[i], s.center[i] + c[i]);
            max[i] = Math.max(max[i], s.center[i] + c[i]);
          }
        }
  }
  return { min, max };
}
