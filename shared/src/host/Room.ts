import { DT, RULES, SNAPSHOT_RATE, TICK_RATE } from '../config';
import { Match, type GameMode, type MatchEvent } from '../match/Match';
import { applyRun, buildRunSummary, worldUnlocked } from '../progression';
import { dailyCourse } from '../daily';
import { filterChat, type C2SMsg, type RoomState, type S2CMsg } from '../protocol';
import { getCourse } from '../courses/index';
import { sanitizeLoadout, type Loadout } from '../cosmetics';
import type { Profile } from '../profile';
import type { Course } from '../schema';
import type { BallState } from '../sim/Simulation';
import { randomToken } from './util';
import { HopperMatch } from '../hopper/HopperMatch';
import { prestigeReached } from '../hopper/defs';
import { hopperCourse } from '../hopper/generate';
import { fillRoles, isRole, missingRole, type RoleId } from '../hopper/roles';
import { applyHopperRun } from '../hopper/rewards';
import { clampStorm, stormOpen } from '../hopper/storm';
import { dateKey } from '../rng';
import type { Conn, Lobby } from './Lobby';
import { PracticeGreen } from './PracticeGreen';

/** Events after which clients need a fresh scorecard. */
const SCORE_EVENTS = new Set<MatchEvent['type']>([
  'shot',
  'penalty',
  'entrantDone',
  'holeStart',
  'turn',
  'holeComplete',
  'lock',
  'rescueOffered',
  'rest',
  'stuck',
  'collected',
  'card',
  'strokeLimit',
  'courseComplete',
  'note',
  'hopper',
]);
const PHASE_CODE = { rest: 0, moving: 1, sinking: 2, holed: 3 } as const;

export interface Member {
  id: string;
  name: string;
  conn: Conn | null;
  ready: boolean;
  token: string;
  ping: number;
  level: number;
  prestige: number;
  /** Their crew role for Planet Hopper, once picked. */
  role: RoleId | null;
  loadout: Loadout;
  lastShotAt: number;
  chatTimes: number[];
  disconnectedAt: number | null;
}

/**
 * One room = up to 4 players + (while playing) an authoritative Match stepped at 60 Hz.
 * Clients send intents (shots); the room validates, simulates and streams snapshots at 20 Hz.
 */
export class Room {
  readonly members = new Map<string, Member>();
  hostId = '';
  phase: 'lobby' | 'playing' = 'lobby';
  courseId = 'meadow';
  mode: GameMode = 'parallel';
  chaos = false;
  /** Planet Hopper: how hard, and is it today's Daily Run? */
  storm = 0;
  dailyRun = false;
  match: Match | null = null;
  course: Course | null = null;
  private loop: { stop(): void } | null = null;
  private lastTime = 0;
  private acc = 0;
  private startedAt = 0;
  private snapEvery = Math.round(TICK_RATE / SNAPSHOT_RATE);
  private roomBroadcastAt = 0;
  /** Monotonic tick across holes (clients sync their clock to it). */
  private st = 0;
  /** Players the host removed: they can't come back with the room code. */
  private readonly kicked = new Set<string>();
  /** While the room waits in the lobby: a practice green everyone can putt on. */
  private green: PracticeGreen | null = null;
  private greenLoop: { stop(): void } | null = null;
  private greenEvents: MatchEvent[] = [];

  constructor(
    readonly code: string,
    private readonly lobby: Lobby,
    readonly daily: string | null = null,
  ) {
    if (daily) this.mode = 'daily';
  }

  // ------------------------------------------------------------------------------------------
  // Membership
  // ------------------------------------------------------------------------------------------

  get connectedCount(): number {
    let n = 0;
    for (const m of this.members.values()) if (m.disconnectedAt === null) n++;
    return n;
  }

  join(conn: Conn): Member | string {
    if (this.members.has(conn.id!))
      return this.resume(this.members.get(conn.id!)!.token, conn) ?? 'Could not rejoin';
    // A new invite from the host is their OK to come back; the room code is not.
    if (this.kicked.has(conn.id!) && (conn.viaCode || !this.lobby.opts.rejoinAfterKick))
      return 'The host removed you from this game';
    // A run that is under way takes new players too, unless it is just finishing.
    if (this.phase !== 'lobby' && (!this.match || this.match.phase === 'courseEnd'))
      return 'That game is just finishing. Try again in a moment';
    if (this.members.size >= RULES.maxPlayers) return 'Room is full';
    const p = conn.profile!;
    const m: Member = {
      id: p.id,
      name: p.name,
      conn,
      ready: false,
      token: randomToken(),
      ping: 0,
      level: p.level,
      prestige: prestigeReached(p.hopper),
      role: roleOf(p),
      loadout: sanitizeLoadout(p.loadout, new Set(p.owned)),
      lastShotAt: 0,
      chatTimes: [],
      disconnectedAt: null,
    };
    this.members.set(m.id, m);
    if (!this.hostId) this.hostId = m.id;
    conn.room = this;
    this.lobby.tokens.set(m.token, { code: this.code, playerId: m.id });
    this.send(m, { t: 'joined', code: this.code, token: m.token });
    if (this.phase === 'playing' && this.match) {
      const p = { id: m.id, name: m.name };
      if (this.match instanceof HopperMatch)
        this.match.addPlayer({ ...p, role: m.role ?? missingRole(Object.values(this.match.hs.roles)) });
      else this.match.addPlayer(p);
      // Someone who left and came back is already in the match, as gone.
      this.match.setConnected(m.id, true);
      m.ready = true;
      this.broadcastRoom();
      this.sendMatchStart(m);
      this.broadcast({ t: 'score', score: this.match.score() });
      this.sendSnapshot(m);
      this.broadcastSys(`${m.name} joined the game`);
      return m;
    }
    this.broadcastRoom();
    this.syncGreen();
    return m;
  }

  /** Reattach a reconnecting client within the reconnect window. */
  resume(token: string, conn: Conn): Member | null {
    const m = [...this.members.values()].find((x) => x.token === token);
    if (!m || m.id !== conn.id) return null;
    if (m.conn && m.conn !== conn) m.conn.room = null;
    m.conn = conn;
    m.disconnectedAt = null;
    conn.room = this;
    this.match?.setConnected(m.id, true);
    this.send(m, { t: 'joined', code: this.code, token: m.token });
    this.broadcastRoom();
    if (this.phase === 'playing' && this.match) {
      this.sendMatchStart(m);
      this.send(m, { t: 'score', score: this.match.score() });
      this.sendSnapshot(m);
    }
    this.syncGreen();
    this.broadcastSys(`${m.name} reconnected`);
    return m;
  }

  /** Socket dropped: keep the seat for RULES.reconnectWindowSec. */
  disconnect(id: string): void {
    const m = this.members.get(id);
    if (!m) return;
    m.conn = null;
    m.disconnectedAt = Date.now();
    this.match?.setConnected(id, false);
    if (this.hostId === id) this.migrateHost();
    this.broadcastRoom();
    this.syncGreen();
    this.broadcastSys(`${m.name} disconnected`);
  }

  /**
   * Host removes a player (lobby or mid-game). Only the host may do this, and never to themself;
   * the check is made here, on the host side, so a hand-crafted message from a guest does nothing.
   * Returns an error message, or null when the player was removed.
   */
  kick(byId: string, targetId: string): string | null {
    if (byId !== this.hostId) return 'Only the host can remove players';
    if (targetId === this.hostId) return "The host can't be removed";
    const target = this.members.get(targetId);
    if (!target) return 'That player already left';
    const by = this.members.get(byId);
    const conn = target.conn;
    this.send(target, { t: 'kicked', message: `${by?.name ?? 'The host'} removed you from the game` });
    this.kicked.add(targetId);
    this.leave(targetId, `${target.name} was removed by the host`);
    if (conn) this.lobby.opts.onKick?.(conn);
    return null;
  }

  leave(id: string, note?: string): void {
    const m = this.members.get(id);
    if (!m) return;
    if (m.conn) m.conn.room = null;
    this.members.delete(id);
    this.lobby.tokens.delete(m.token);
    this.match?.setConnected(id, false);
    if (this.hostId === id) this.migrateHost();
    if (this.members.size === 0) {
      this.close();
      return;
    }
    this.broadcastRoom();
    this.syncGreen();
    this.broadcastSys(note ?? `${m.name} left`);
  }

  private migrateHost(): void {
    const next =
      [...this.members.values()].find((m) => m.disconnectedAt === null) ?? [...this.members.values()][0];
    this.hostId = next?.id ?? '';
    if (next) this.broadcastSys(`${next.name} is now the host`);
  }

  /** Periodic housekeeping: expire seats, close empty rooms. */
  housekeeping(now: number): void {
    for (const m of [...this.members.values()])
      if (m.disconnectedAt !== null && now - m.disconnectedAt > RULES.reconnectWindowSec * 1000)
        this.leave(m.id);
    if (this.members.size && now - this.roomBroadcastAt > 3000) this.broadcastRoom();
  }

  close(): void {
    this.stopGreen();
    this.loop?.stop();
    this.loop = null;
    this.match?.dispose();
    this.match = null;
    for (const m of this.members.values()) {
      this.lobby.tokens.delete(m.token);
      if (m.conn) m.conn.room = null;
    }
    this.lobby.rooms.delete(this.code);
  }

  // ------------------------------------------------------------------------------------------
  // Messages
  // ------------------------------------------------------------------------------------------

  handle(conn: Conn, msg: C2SMsg): void {
    const m = this.members.get(conn.id!);
    if (!m) return;
    const isHost = m.id === this.hostId;
    switch (msg.t) {
      case 'ready':
        m.ready = msg.ready;
        this.broadcastRoom();
        break;
      case 'kick': {
        const err = this.kick(m.id, msg.id);
        if (err) this.error(m, 'not_allowed', err);
        break;
      }
      case 'configure': {
        if (!isHost || this.phase !== 'lobby')
          return this.error(m, 'not_allowed', 'Only the host can change settings');
        const c = getCourse(msg.courseId);
        if (!c) return this.error(m, 'bad_course', 'Unknown course');
        if (conn.profile && !worldUnlocked(conn.profile, c.world))
          return this.error(m, 'locked', 'Host has not unlocked that world yet');
        this.courseId = c.id;
        this.mode = msg.mode;
        this.chaos = msg.chaos;
        if (msg.storm !== undefined) this.storm = clampStorm(msg.storm, this.stormOpen());
        if (msg.dailyRun !== undefined) this.dailyRun = msg.dailyRun;
        this.broadcastRoom();
        break;
      }
      case 'start': {
        if (!isHost || this.phase !== 'lobby') return this.error(m, 'not_allowed', 'Only the host can start');
        const notReady = [...this.members.values()].filter(
          (x) => x.id !== this.hostId && x.disconnectedAt === null && !x.ready,
        );
        const names = notReady.map((x) => x.name).join(', ');
        // The host may skip the wait (force start): useful when a guest can't or won't ready up.
        if (notReady.length && !msg.force)
          return this.error(m, 'not_ready', `Waiting for ${names} to ready up`);
        if (notReady.length) this.broadcastSys(`${m.name} started without waiting for ${names}`);
        this.startMatch();
        break;
      }
      case 'shot': {
        const game = this.match ?? this.green;
        if (!game) return;
        const now = Date.now();
        if (now - m.lastShotAt < RULES.shotCooldown * 1000) return;
        // Server clamps and normalises: clients cannot exceed max power or send NaNs.
        const power = Math.min(1, Math.max(0, msg.power));
        const play = msg.card && { card: msg.card, amount: msg.amount };
        if (game.shoot(m.id, msg.dir[0], msg.dir[1], power, play)) m.lastShotAt = now;
        break;
      }
      case 'cardAct':
        if (this.match) {
          this.match.act(m.id, msg.card, msg.dir[0], msg.dir[1], msg.target);
          this.flushEvents();
        }
        break;
      case 'reposition':
        this.match?.reposition(m.id);
        break;
      case 'hopperVote':
        if (this.match instanceof HopperMatch) {
          this.match.vote(m.id, msg.option, msg.drop);
          this.flushEvents();
        }
        break;
      case 'hopperShop':
        if (this.match instanceof HopperMatch) {
          const err = this.match.shop(m.id, msg.action, msg.item, msg.drop);
          if (err) this.error(m, 'shop', err);
          this.flushEvents();
        }
        break;
      case 'hopperReroll':
        if (this.match instanceof HopperMatch) {
          this.match.reroll(m.id);
          this.flushEvents();
        }
        break;
      case 'next':
        if (isHost || this.daily) this.match?.advance();
        break;
      case 'emote':
        this.broadcast({ t: 'emote', from: m.id, emote: msg.emote });
        break;
      case 'chat': {
        const now = Date.now();
        m.chatTimes = m.chatTimes.filter((t) => now - t < 5000);
        if (m.chatTimes.length >= RULES.chatRatePerSec * 5) return this.error(m, 'rate', 'Slow down!');
        m.chatTimes.push(now);
        const text = filterChat(msg.text);
        if (text) this.broadcast({ t: 'chat', from: m.id, name: m.name, text });
        break;
      }
      case 'loadout':
        m.loadout = sanitizeLoadout(msg.loadout, new Set(conn.profile?.owned ?? []));
        this.broadcastRoom();
        break;
      case 'debugTeleport':
        if (this.lobby.dev && this.green) this.green.place(m.id, msg.pos);
        if (this.lobby.dev && this.match) {
          const e = this.match.entrantOf(m.id);
          if (e) this.match.sim.placeBall(e, msg.pos);
        }
        break;
      default:
        break;
    }
  }

  updateProfile(p: Profile): void {
    const m = this.members.get(p.id);
    if (!m) return;
    m.name = p.name;
    m.level = p.level;
    m.prestige = prestigeReached(p.hopper);
    m.role = roleOf(p);
    this.broadcastRoom();
  }

  // ------------------------------------------------------------------------------------------
  // Match
  // ------------------------------------------------------------------------------------------

  /** Run the practice green exactly while there is a lobby with someone in it. */
  private syncGreen(): void {
    const here = [...this.members.values()].filter((m) => m.disconnectedAt === null);
    if (this.phase !== 'lobby' || this.daily || !here.length) return this.stopGreen();
    try {
      if (!this.green) {
        this.green = new PracticeGreen();
        this.lastTime = performance.now();
        this.acc = 0;
        this.greenLoop = this.lobby.interval(() => this.greenTick(), 1000 / TICK_RATE);
      }
      this.green.sync(here.map((m) => m.id));
    } catch (e) {
      // The lobby works without a green: never let it take the room down.
      console.warn(`[room ${this.code}] practice green unavailable`, e);
      this.stopGreen();
    }
  }

  private stopGreen(): void {
    this.greenLoop?.stop();
    this.greenLoop = null;
    this.green?.dispose();
    this.green = null;
    this.greenEvents = [];
  }

  private greenTick(): void {
    const green = this.green;
    if (!green) return;
    const now = performance.now();
    this.acc += Math.min(0.25, (now - this.lastTime) / 1000);
    this.lastTime = now;
    for (let steps = 0; this.acc >= DT && steps < 8; steps++) {
      this.acc -= DT;
      const { events, sunk } = green.step();
      this.greenEvents.push(...events);
      this.st++;
      for (const id of sunk) this.readyBySinking(id);
      if (this.st % this.snapEvery === 0)
        this.broadcast({
          t: 'green',
          st: this.st,
          tick: green.tick,
          balls: green.balls().map(snapBall),
          events: this.greenEvents.splice(0).slice(-200),
        });
    }
  }

  private readyBySinking(id: string): void {
    const m = this.members.get(id);
    // The host has nothing to ready up for: they start the game.
    if (!m || m.ready || id === this.hostId) return;
    m.ready = true;
    this.broadcastRoom();
    this.broadcastSys(`${m.name} sank it and is ready`);
  }

  startMatch(): void {
    const players = [...this.members.values()]
      .filter((m) => m.disconnectedAt === null)
      .map((m) => ({ id: m.id, name: m.name, role: m.role }));
    if (this.mode === 'hopper' && !this.daily) {
      const host = this.members.get(this.hostId)?.conn?.profile;
      const match = new HopperMatch({
        seed: Math.floor(Math.random() * 2 ** 31),
        players: fillRoles(players),
        upgrades: host?.hopper.upgrades ?? {},
        // v1.12: only the host's keepsake joins the run (one per player made co-op too easy).
        keepsakes: [host?.hopper.keepsake],
        chaos: this.chaos,
        storm: clampStorm(this.storm, this.stormOpen()),
        ...(this.dailyRun ? { daily: dateKey() } : {}),
      });
      this.match = match;
      this.course = hopperCourse(match.seed, match.cfg.holes);
    } else {
      const course = this.daily ? dailyCourse(this.daily) : getCourse(this.courseId);
      if (!course) return;
      this.course = course;
      this.match = new Match({
        mode: this.mode,
        holes: course.holes,
        players,
        chaos: this.chaos && this.mode !== 'relay',
      });
    }
    this.stopGreen();
    for (const m of this.members.values())
      if (!players.some((p) => p.id === m.id)) this.match.setConnected(m.id, false);
    this.match.startHole(0);
    this.phase = 'playing';
    this.startedAt = Date.now();
    for (const m of this.members.values()) this.sendMatchStart(m);
    this.flushEvents();
    this.broadcast({ t: 'score', score: this.match.score() });
    this.broadcastRoom();
    this.lastTime = performance.now();
    this.acc = 0;
    this.loop = this.lobby.interval(() => this.tick(), 1000 / TICK_RATE);
  }

  private sendMatchStart(m: Member): void {
    if (!this.match || !this.course) return;
    this.send(m, {
      t: 'matchStart',
      courseId: this.course.id,
      daily: this.daily,
      mode: this.mode,
      chaos: !!this.match.cfg.chaos,
      players: this.match.players.map((p) => ({ id: p.id, name: p.name })),
      holeIndex: this.match.holeIndex,
      tick: this.match.sim.tick,
      st: this.st,
      hopper:
        this.match instanceof HopperMatch
          ? { seed: this.match.seed, stages: this.match.hs.stages }
          : undefined,
    });
  }

  private tick(): void {
    const match = this.match;
    if (!match) return;
    const now = performance.now();
    this.acc += Math.min(0.25, (now - this.lastTime) / 1000);
    this.lastTime = now;
    let steps = 0;
    while (this.acc >= DT && steps < 8) {
      this.acc -= DT;
      steps++;
      match.step();
      this.st++;
      this.flushEvents();
      if (this.st % this.snapEvery === 0) this.broadcastSnapshot();
      if (match.phase === 'courseEnd') {
        this.endMatch();
        return;
      }
    }
  }

  private flushEvents(): void {
    const match = this.match!;
    const events = match.events.splice(0);
    if (!events.length) return;
    this.broadcast({ t: 'ev', hole: match.holeIndex, tick: match.sim.tick, st: this.st, events });
    if (events.some((e) => SCORE_EVENTS.has(e.type))) this.broadcast({ t: 'score', score: match.score() });
  }

  private snapshotMsg(): S2CMsg {
    const match = this.match!;
    return {
      t: 'snap',
      hole: match.holeIndex,
      tick: match.sim.tick,
      st: this.st,
      balls: match.balls().map(snapBall),
    };
  }

  private broadcastSnapshot(): void {
    this.broadcast(this.snapshotMsg());
  }

  private sendSnapshot(m: Member): void {
    this.send(m, this.snapshotMsg());
  }

  /** Course complete: apply rewards server-side (authoritative) and return to the lobby. */
  private endMatch(): void {
    const match = this.match!;
    const course = this.course!;
    this.loop?.stop();
    this.loop = null;
    const score = match.score();
    this.broadcast({ t: 'matchEnd', score });
    const playtime = (Date.now() - this.startedAt) / 1000;
    for (const m of this.members.values()) {
      if (!match.players.some((p) => p.id === m.id)) continue;
      const stored = this.lobby.profiles.get(m.id) ?? m.conn?.profile;
      if (!stored) continue;
      const run = buildRunSummary(match, m.id, course.id, playtime, this.daily ?? undefined);
      const { profile, grant } =
        match instanceof HopperMatch
          ? applyHopperRun(stored, match, m.id, playtime)
          : applyRun(stored, run, this.daily ? null : course);
      this.lobby.profiles.put(profile);
      if (m.conn) {
        m.conn.profile = profile;
        this.send(m, { t: 'rewards', profile, grant });
      }
      if (this.daily && run.completed) {
        this.lobby.board.submit(this.daily, { id: m.id, name: m.name, strokes: run.individualStrokes });
        if (m.conn) this.lobby.sendBoard(m.conn);
      }
      m.level = profile.level;
      m.prestige = prestigeReached(profile.hopper);
      m.ready = false;
    }
    match.dispose();
    this.match = null;
    this.phase = 'lobby';
    if (this.daily) {
      this.close();
      return;
    }
    this.broadcastRoom();
    this.syncGreen();
  }

  // ------------------------------------------------------------------------------------------
  // Output
  // ------------------------------------------------------------------------------------------

  /** The host's wins decide how hard a run the room may start. */
  private stormOpen(): number {
    return stormOpen(this.members.get(this.hostId)?.conn?.profile?.hopper);
  }

  state(): RoomState {
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      courseId: this.courseId,
      mode: this.mode,
      chaos: this.chaos,
      storm: this.storm,
      stormOpen: this.stormOpen(),
      dailyRun: this.dailyRun,
      players: [...this.members.values()].map((m) => ({
        id: m.id,
        name: m.name,
        ready: m.ready,
        connected: m.disconnectedAt === null,
        ping: Math.round(m.ping),
        level: m.level,
        prestige: m.prestige,
        ...(m.role ? { role: m.role } : {}),
        loadout: m.loadout,
      })),
    };
  }

  setPing(id: string, rtt: number): void {
    const m = this.members.get(id);
    if (m) m.ping = Math.max(0, Math.min(5000, rtt));
  }

  broadcastRoom(): void {
    this.roomBroadcastAt = Date.now();
    this.broadcast({ t: 'room', room: this.state() });
  }

  private broadcastSys(text: string): void {
    this.broadcast({ t: 'chat', from: 'system', name: '⛳', text });
  }

  broadcast(msg: S2CMsg): void {
    const data = JSON.stringify(msg);
    // One player's broken link must never stop the others from getting the update.
    for (const m of this.members.values()) this.sendRaw(m, data);
  }

  send(m: Member, msg: S2CMsg): void {
    this.sendRaw(m, JSON.stringify(msg));
  }

  private sendRaw(m: Member, data: string): void {
    try {
      m.conn?.sendRaw(data);
    } catch (e) {
      console.warn(`[room ${this.code}] send to ${m.name} failed`, e);
    }
  }

  private error(m: Member, code: string, message: string): void {
    this.send(m, { t: 'error', code, message });
  }
}

const roleOf = (p: Profile): RoleId | null => (isRole(p.hopper.role) ? p.hopper.role : null);

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Compact wire form of a ball (see SnapBallSchema). */
function snapBall(b: BallState): [string, number, number, number, number, number, number, number] {
  return [
    b.id,
    r3(b.pos[0]),
    r3(b.pos[1]),
    r3(b.pos[2]),
    r3(b.vel[0]),
    r3(b.vel[1]),
    r3(b.vel[2]),
    PHASE_CODE[b.phase],
  ];
}
