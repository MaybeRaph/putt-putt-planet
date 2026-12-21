import {
  CardLab,
  CONTENT_VERSION,
  COURSES,
  cardCourse,
  HopperMatch,
  buildRunSummary,
  fillRoles,
  hopperCourse,
  isRole,
  OMEN_IDS,
  MoodSchema,
  WrongSchema,
  MAX_STAGES,
  stageHole,
  type OmenId,
  syncHopperHoles,
  dailyCourse,
  dailyOn,
  dailyResult,
  dateKey,
  clampStorm,
  stormOpen,
  type DailyRun,
  getCourse,
  initPhysics,
  type Course,
  type GameMode,
  type Grant,
  type RoomState,
  type S2CMsg,
  type ScoreState,
} from '@ppp/shared';
import { runHoleShots } from '../rendering/holeShot';
import { LINK_DEAD_MS, LINK_QUIET_MS, NetClient } from '../net/NetClient';
import { LocalHost } from '../net/LocalHost';
import { answerInvite } from '../net/p2p';
import { askToJoin, HostDesk, JoinError, roomsUrl } from '../net/rendezvous';
import { RemoteSession } from '../net/RemoteSession';
import { GreenSession } from '../net/GreenSession';
import type { SessionPlayer } from './Session';
import { Renderer, TIERS } from '../rendering/Renderer';
import { setWaterTier } from '../rendering/waterFx';
import { MenuBackdrop } from '../rendering/MenuBackdrop';
import { UIRoot } from '../ui/UIRoot';
import { ProfileStore } from '../progression/ProfileStore';
import { applyHudScale, loadSettings, saveSettings, type Settings } from './settings';
import { PlayScene } from './PlayScene';
import { LocalSession } from '../physics/LocalSession';
import type { Session } from './Session';
import { audio } from '../audio/Audio';
import { Screens } from '../ui/screens';
import { loadNature } from '../rendering/nature';

export type StateName = 'boot' | 'menu' | 'lobby' | 'loading' | 'playing' | 'results';

/**
 * Top-level state machine: Boot → Menu → (Lobby) → Loading → Playing → Results → Menu/Lobby.
 * Owns the long-lived systems (renderer, audio, settings, profile, network).
 */
export class Game {
  readonly renderer: Renderer;
  readonly ui: UIRoot;
  readonly settings: Settings;
  readonly profile = new ProfileStore();
  readonly screens: Screens;
  state: StateName = 'boot';
  scene: PlayScene | null = null;
  private backdrop: MenuBackdrop | null = null;
  paused = false;
  private last = performance.now();
  private frames = 0;
  private runStart = 0;
  readonly net: NetClient;
  room: RoomState | null = null;
  dailyBoard: Extract<S2CMsg, { t: 'dailyBoard' }> | null = null;
  serverDev = false;
  private lastResults: {
    course: Course;
    score: ScoreState;
    players: SessionPlayer[];
    online: boolean;
    daily: boolean;
  } | null = null;
  private profileSyncTimer = 0;

  constructor(container: HTMLElement) {
    this.settings = loadSettings();
    this.renderer = new Renderer(container);
    this.renderer.setAntiAlias(this.settings.aa);
    this.renderer.setQuality(this.settings.quality);
    setWaterTier(TIERS[this.renderer.quality].water, this.settings.reducedMotion);
    this.renderer.setGrain(this.settings.grain);
    this.renderer.setDynamicSun(this.settings.movingSun && !this.settings.reducedMotion);
    this.renderer.setReducedMotion(this.settings.reducedMotion);
    this.renderer.pacer.capped = this.settings.vsync === 'half';
    applyHudScale(this.settings.hudScale);
    this.ui = new UIRoot(container);
    this.screens = new Screens(this);
    this.net = new NetClient(() => this.profile.profile);
    this.net.bus.on('msg', (m) => this.onNet(m));
    this.net.bus.on('status', (st) => {
      if (st !== 'offline' || !this.room) return;
      if (this.net.kind === 'peer') {
        // A direct link can't be re-dialled: the host left or the network dropped.
        this.ui.toast(
          this.roomByCode
            ? 'Lost connection to the host. You can join again with the same code'
            : 'Lost connection to the host',
          'bad',
          5000,
        );
        this.endDirect();
        this.room = null;
        this.goMenu();
      } else if (this.state === 'lobby') this.ui.toast('Connection lost — reconnecting…', 'bad');
    });
    window.setInterval(() => this.watchLink(), 1000);
    // Keep the server copy of the profile in sync (debounced) while connected.
    this.profile.bus.on('changed', () => {
      if (this.net.status !== 'online') return;
      clearTimeout(this.profileSyncTimer);
      this.profileSyncTimer = window.setTimeout(() => {
        this.net.send({ t: 'profile', profile: this.profile.profile });
        if (this.room) this.net.send({ t: 'loadout', loadout: this.profile.loadout() });
      }, 400);
    });
    audio.setVolumes(this.settings.master, this.settings.music, this.settings.sfx);
    // Browsers need a gesture before audio can start.
    const unlock = () => {
      audio.unlock();
      audio.setVolumes(this.settings.master, this.settings.music, this.settings.sfx);
      if (this.state === 'menu') audio.playTheme(COURSES[0].theme, 1);
    };
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: false });
  }

  async start(): Promise<void> {
    this.ui.setLoading('Warming up the greens…');
    document.getElementById('boot')?.remove();
    console.info(`[boot] quality ${this.settings.quality}`);
    await Promise.all([initPhysics(), loadNature()]);
    console.info('[boot] physics ready');
    this.ui.setLoading(null);
    requestAnimationFrame(this.frame);
    // Dev shortcut: ?course=meadow&hole=5 jumps straight into a hole.
    const q = new URLSearchParams(location.search);
    const dev = q.get('course') ? getCourse(q.get('course')!) : undefined;
    // Dev shortcut: ?hopStage=12&seed=31&omen=fog previews one generated Planet Hopper stage.
    const hopStage = q.get('hopStage');
    // Dev shortcut: ?cards opens the Card Green (&hole=4 on its fourth hole).
    if (q.has('cards')) this.startCardLab(Number(q.get('hole') ?? 1) - 1);
    else if (dev) this.startLocal(dev, 'solo', Number(q.get('hole') ?? 1) - 1);
    else if (hopStage !== null) {
      const m = new HopperMatch({
        seed: Number(q.get('seed') ?? 1),
        players: [{ id: 'dev', name: 'Dev' }],
        upgrades: {},
        keepsakes: [],
      });
      // (Stages past the end of the run are prestige laps.)
      const i = Math.max(0, Math.min(MAX_STAGES - 1, Number(hopStage)));
      const omen = (OMEN_IDS as readonly string[]).includes(q.get('omen') ?? '')
        ? (q.get('omen') as OmenId)
        : null;
      const spec = m.makeSpec(i, omen, null, Number(q.get('variant') ?? 0));
      // &piece=volcano shows a set piece, &depth=9 sets how hard it is.
      if (q.get('depth')) spec.depth = Number(q.get('depth'));
      // &world=lagoon plays the stage on that planet, &mood=dusk at that time of day.
      if (q.get('world')) spec.world = q.get('world')!;
      // &wrong=upside makes it a Wrong Golf hole (bowling needs a real run for its rules).
      const wrong = WrongSchema.safeParse(q.get('wrong'));
      if (wrong.success) spec.wrong = wrong.data;
      const hole = stageHole(m.seed, i, spec, undefined, q.get('piece') ?? undefined);
      const mood = MoodSchema.safeParse(q.get('mood'));
      if (mood.success) hole.mood = mood.data;
      this.startLocal({ ...hopperCourse(m.seed, [hole]), id: 'hopper-preview' }, 'solo');
    } else this.goMenu();
    // Invite links: ?join=ABC123
    const join = q.get('join');
    if (join && roomsUrl()) this.screens.multiplayer(join);
    else if (join) void this.joinRoom(join);
    else if (this.net.token) void this.connect().catch(() => undefined); // resume a dropped room
  }

  private readonly frameErrors = new Set<string>();

  private readonly frame = (now: number): void => {
    // Ask for the next frame first: an error below must cost one frame, not freeze the game.
    requestAnimationFrame(this.frame);
    const gap = (now - this.last) / 1000;
    this.last = now;
    // On half-rate VSync every other refresh is skipped: nothing moves or draws.
    const paced = this.renderer.pacer.tick(gap);
    if (paced <= 0) return;
    const dt = Math.min(0.1, paced);
    try {
      // The lobby has a scene too once the host's practice green arrives.
      if (this.scene && (this.state === 'playing' || this.state === 'lobby')) this.scene.update(dt);
      else this.backdrop?.update(dt);
    } catch (e) {
      // Once per distinct error, with its stack, so the log says where without flooding.
      const key = String(e);
      if (!this.frameErrors.has(key)) {
        this.frameErrors.add(key);
        console.error(`[frame] ${(e as Error).stack ?? key}`);
      }
    }
    // Route-card pictures are drawn in a corner of the canvas, then this frame covers them.
    runHoleShots(this.renderer);
    this.renderer.render(dt);
    if (this.frames++ === 2)
      console.info(`[boot] rendering (${this.renderer.gl.info.render.calls} draw calls last pass)`);
  };

  // ------------------------------------------------------------------------------------------
  // Transitions
  // ------------------------------------------------------------------------------------------

  private showBackdrop(): void {
    this.renderer.setSoft(true);
    if (!this.backdrop) {
      this.backdrop = new MenuBackdrop(this.renderer);
      // Dev: ?backdrop=meadow:3 picks the hole behind the menus, &orbit=1.2 freezes the camera angle.
      const q = new URLSearchParams(location.search);
      const [cid, hn] = (q.get('backdrop') ?? '').split(':');
      const pinned = COURSES.find((x) => x.id === cid);
      const c = pinned ?? COURSES[Math.floor(Math.random() * COURSES.length)];
      if (q.has('orbit')) this.backdrop.freeze = Number(q.get('orbit'));
      this.backdrop.show(
        c,
        pinned ? Math.max(0, Number(hn || 1) - 1) : Math.floor(Math.random() * c.holes.length),
      );
    }
  }

  private hideBackdrop(): void {
    this.renderer.setSoft(false);
    this.backdrop?.dispose();
    this.backdrop = null;
  }

  private endScene(): void {
    this.scene?.dispose();
    this.scene = null;
    this.ui.clearHud();
    this.paused = false;
    this.ui.showOverlay(null);
  }

  goMenu(screen: 'main' | 'courses' = 'main'): void {
    this.endScene();
    this.state = 'menu';
    this.showBackdrop();
    if (audio.ctx) audio.playTheme(COURSES[0].theme, 1);
    if (screen === 'courses') this.screens.courseSelect();
    else this.screens.mainMenu();
  }

  /** Start a solo / offline game on a course (or a custom set of holes, e.g. the daily). */
  startLocal(course: Course, mode: GameMode = 'solo', startHole = 0): void {
    this.state = 'loading';
    this.ui.showScreen(null);
    this.ui.setLoading(`Loading ${course.name}…`);
    // Let the loading overlay paint before building the scene.
    setTimeout(() => {
      this.hideBackdrop();
      const p = this.profile.profile;
      const session = new LocalSession(
        course,
        mode,
        p.id,
        p.name,
        this.profile.loadout(),
        course.holes,
        startHole,
      );
      this.beginPlaying(session);
      this.ui.setLoading(null);
    }, 30);
  }

  /** The Card Green: practice with every Club Card (V2.0, not in the menus yet). */
  startCardLab(hole = 0): void {
    this.state = 'loading';
    this.ui.showScreen(null);
    this.ui.setLoading('Shuffling the Club Cards…');
    setTimeout(() => {
      this.hideBackdrop();
      const p = this.profile.profile;
      const course = cardCourse();
      const match = new CardLab({ id: p.id, name: p.name }, course);
      this.beginPlaying(
        new LocalSession(course, 'solo', p.id, p.name, this.profile.loadout(), course.holes, hole, match),
      );
      this.ui.setLoading(null);
    }, 30);
  }

  /** The Daily Run being played: how it stands, and is it the day's first try (the one that counts)? */
  dailyRun: { run: DailyRun; first: boolean } | null = null;

  /** Start a solo Planet Hopper run (the Clubhouse's "Start run"), or today's Daily Run. */
  startHopper(daily = false): void {
    this.state = 'loading';
    this.ui.showScreen(null);
    this.ui.setLoading('Charting a course across the planets…');
    setTimeout(() => {
      this.hideBackdrop();
      const p = this.profile.profile;
      const match = new HopperMatch({
        seed: Math.floor(Math.random() * 2 ** 31),
        players: fillRoles([{ id: p.id, name: p.name, role: isRole(p.hopper.role) ? p.hopper.role : null }]),
        upgrades: p.hopper.upgrades,
        keepsakes: [p.hopper.keepsake],
        storm: clampStorm(p.hopper.storm, stormOpen(p.hopper)),
        ...(daily ? { daily: dateKey() } : {}),
      });
      this.dailyRun = daily
        ? { run: dailyResult(match, p.id), first: !dailyOn(p.hopper, match.hs.daily!, 'solo') }
        : null;
      // (Written down from the start, so quitting doesn't give the day's one try back.)
      if (this.dailyRun?.first) this.profile.noteDaily(this.dailyRun.run, false);
      const course = hopperCourse(match.seed, match.cfg.holes);
      const session = new LocalSession(
        course,
        'hopper',
        p.id,
        p.name,
        this.profile.loadout(),
        course.holes,
        0,
        match,
      );
      if (daily)
        session.bus.on('match', (ev) => {
          if (ev.type === 'holeComplete') this.noteDailyRun(match);
        });
      this.beginPlaying(session);
      this.ui.setLoading(null);
    }, 30);
  }

  private noteDailyRun(match: HopperMatch): void {
    if (!this.dailyRun) return;
    this.dailyRun.run = dailyResult(match, this.profile.profile.id);
    if (this.dailyRun.first) this.profile.noteDaily(this.dailyRun.run, true);
  }

  beginPlaying(session: Session): void {
    this.pendingGrant = null;
    this.endScene();
    this.hideBackdrop();
    this.ui.showScreen(null);
    this.state = 'playing';
    this.runStart = performance.now();
    this.scene = new PlayScene(this, session);
  }

  /** Course finished. Local sessions apply rewards here; remote ones get them from the server. */
  finishCourse(session: Session, score: ScoreState): void {
    const playtime = (performance.now() - this.runStart) / 1000;
    let grant: Grant | null = null;
    if (session instanceof LocalSession && session.match instanceof HopperMatch) {
      this.noteDailyRun(session.match);
      grant = this.profile.applyHopperRun(session.match, playtime);
    } else if (session instanceof LocalSession) {
      const daily = session.mode === 'daily' ? session.course.id.replace('daily-', '') : undefined;
      const run = buildRunSummary(session.match, session.localPlayerId, session.course.id, playtime, daily);
      grant = this.profile.applyRun(run, daily ? null : session.course);
    }
    this.showResults(session, score, grant);
  }

  showResults(session: Session, score: ScoreState, grant: Grant | null): void {
    const players = session.players();
    const course = session.course;
    const online = session.kind === 'remote';
    this.endScene();
    this.state = 'results';
    this.showBackdrop();
    if (!grant && this.pendingGrant) {
      grant = this.pendingGrant;
      this.pendingGrant = null;
    }
    this.lastResults = {
      course,
      score,
      players,
      online: online && session.mode !== 'daily',
      daily: session.mode === 'daily',
    };
    this.screens.results(course, score, players, grant, this.lastResults.online, this.lastResults.daily);
  }

  togglePause(force?: boolean): void {
    if (this.state !== 'playing') return;
    this.paused = force ?? !this.paused;
    if (this.paused) this.screens.pause();
    else this.ui.showOverlay(null);
  }

  // ------------------------------------------------------------------------------------------
  // Online
  // ------------------------------------------------------------------------------------------

  /** Guest side: the invite we are currently answering (its link may still be connecting). */
  private directAttempt: { cancel: () => void } | null = null;
  /** Hosting a direct (serverless) game in this client, if any. */
  localHost: LocalHost | null = null;
  /** Hosting: keeps our room code working, when this build has the room service. */
  desk: HostDesk | null = null;
  /** The code we joined our direct game with (null: with a long invite code, or not at all). */
  roomByCode: string | null = null;
  /** The last code we joined with, to offer it again after a drop. */
  lastCode = '';
  /** Waiting for the host to let us into the room (see joinByCode). */
  private entering: { ok: () => void; no: (e: Error) => void } | null = null;
  /** LAN server addresses when hosting on the local network (desktop app). */
  lanAddresses: string[] = [];
  /** Room we last asked to join, so a lost join can be repeated (see sayHelloAgain). */
  private joinCode: string | null = null;
  private lastRehello = 0;

  /**
   * The host answered "Say hello first": it never got our hello (and so not our joinRoom either),
   * and it will ignore everything else we send, Ready included, until it does. Say it again.
   */
  private sayHelloAgain(): void {
    const now = performance.now();
    if (now - this.lastRehello < 1500) return; // every ping draws the same error until it lands
    this.lastRehello = now;
    const code = this.room?.code ?? this.joinCode;
    console.warn(
      `[net] the host doesn't know us yet: saying hello again${code ? `, then joining ${code}` : ''}`,
    );
    this.net.hello();
    if (code) this.net.send({ t: 'joinRoom', code });
  }

  /** The host builds different holes from ours: don't join them. */
  private refuseOtherVersion(theirs: number): void {
    this.joinCode = null;
    this.room = null;
    this.net.token = null;
    this.net.disconnect();
    this.endDirect();
    this.goMenu();
    this.screens.notice(
      'Different game versions',
      theirs < CONTENT_VERSION
        ? "The host's game is older than yours. Ask them to update to the latest version, then join again."
        : "Your game is older than the host's. Update to the latest version to play together.",
    );
  }

  /** True while the host has gone quiet (see watchLink). */
  private linkQuiet = false;

  /**
   * A link can stay "open" while nothing gets through (its route died: a router or VPN dropping
   * the port mapping). Before, a guest then sat in a lobby that never updated: Ready did nothing,
   * new players never appeared and the match never loaded. Now: after LINK_QUIET_MS of silence say
   * so (the link is re-establishing itself meanwhile, see relinkOnDrop); if it comes back, say
   * that; if a direct link stays dead for LINK_DEAD_MS, leave with an explanation instead of
   * hanging forever.
   */
  private watchLink(): void {
    if (!this.room || this.net.kind === 'loopback') {
      this.linkQuiet = false;
      return;
    }
    const silent = this.net.silentMs;
    if (!this.linkQuiet && silent > LINK_QUIET_MS) {
      this.linkQuiet = true;
      console.warn(
        `[net] nothing from the host for ${Math.round(silent / 1000)} s (link ${this.net.status})`,
      );
      this.ui.toast("The host isn't getting through — trying to reconnect…", 'bad', 6000);
    } else if (this.linkQuiet && silent < 2500) {
      this.linkQuiet = false;
      console.info('[net] the host is getting through again');
      this.ui.toast('Back in touch with the host', 'good');
    } else if (this.linkQuiet && this.net.kind === 'peer' && silent > LINK_DEAD_MS) {
      this.linkQuiet = false;
      console.warn(`[net] nothing from the host for ${Math.round(silent / 1000)} s: giving up on this link`);
      this.net.disconnect(); // goes back to the menu (status listener above)
      this.screens.notice(
        'Lost the link to the host',
        'Nothing has come through from the host for over a minute. ' +
          (this.lastCode ? 'Join again with the same code. ' : 'Ask them for a new invite. ') +
          'If you use a VPN (such as NordVPN), turn it off first: VPNs often block direct links between players.',
      );
    }
  }

  /** Point the client back at the dedicated server and drop any direct-play state. */
  private endDirect(): void {
    this.directAttempt?.cancel();
    this.directAttempt = null;
    this.entering = null;
    this.roomByCode = null;
    this.desk?.close();
    this.desk = null;
    this.localHost?.shutdown();
    this.localHost = null;
    this.lanAddresses = [];
    void window.pppNative?.stopLanServer?.();
    if (!this.net.isDefaultServer) this.net.useTarget({ kind: 'server', url: NetClient.defaultServerUrl() });
  }

  private useDefaultServer(): void {
    if (this.localHost || !this.net.isDefaultServer) this.endDirect();
  }

  /** Host a direct game: the room runs inside this client; friends join with invite codes. */
  async hostDirect(): Promise<void> {
    this.endDirect();
    const host = new LocalHost();
    host.hostName = this.profile.profile.name;
    this.localHost = host;
    this.net.useTarget({ kind: 'loopback', open: host.openLoopback });
    await this.net.connect();
    this.net.send({ t: 'createRoom' });
  }

  /** Guest side of a direct game: returns the reply code, then joins once the host accepts it. */
  async joinDirect(
    inviteCode: string,
  ): Promise<{ reply: string; hostName: string; connected: Promise<void> }> {
    // Only one attempt at a time: a second invite pasted while the first link is still trying
    // would otherwise leave two links racing, and whichever opened last stole the connection.
    this.endDirect();
    const attempt = await answerInvite(inviteCode);
    this.directAttempt?.cancel();
    this.directAttempt = attempt;
    const { reply, invite, channel } = attempt;
    const connected = channel.then(async (dc) => {
      if (this.directAttempt !== attempt) return;
      console.info('[direct] link to the host is open, joining the room');
      this.net.useTarget({ kind: 'peer', channel: dc });
      await this.net.connect(8000);
      this.joinCode = invite.room ?? null;
      if (invite.room) this.net.send({ t: 'joinRoom', code: invite.room });
    });
    return { reply, hostName: invite.host ?? 'your friend', connected };
  }

  /**
   * Join a friend's direct game with its room code. `step` says how far along we are. Resolves once
   * we are in the room; rejects with a message to show.
   */
  async joinByCode(code: string, step: (text: string) => void): Promise<void> {
    this.endDirect();
    const attempt = askToJoin(roomsUrl(), code, step);
    this.directAttempt = attempt;
    try {
      const dc = await attempt.channel;
      if (this.directAttempt !== attempt) return;
      step('Joining…');
      console.info('[direct] link to the host is open, joining the room');
      this.net.useTarget({ kind: 'peer', channel: dc });
      await this.net.connect(8000);
      this.joinCode = code;
      await new Promise<void>((ok, no) => {
        this.entering = { ok, no };
        setTimeout(() => no(new JoinError('silent')), 12_000);
        this.net.send({ t: 'joinRoom', code });
      });
      this.roomByCode = this.lastCode = code;
    } catch (e) {
      if (this.directAttempt !== attempt) return; // the player moved on
      if (e instanceof JoinError && e.v !== undefined) return this.refuseOtherVersion(e.v);
      this.joinCode = null;
      this.endDirect();
      throw e;
    } finally {
      this.entering = null;
    }
  }

  /** The player gave up on joining (or left the join screen). */
  cancelJoin(): void {
    if (this.directAttempt && !this.room) this.endDirect();
  }

  /** Join a game server at an address (LAN host or self-hosted server). */
  async joinAddress(address: string, code: string): Promise<void> {
    this.endDirect();
    this.net.useTarget({ kind: 'server', url: NetClient.addressUrl(address) });
    try {
      await this.connect();
      this.joinCode = code.trim().toUpperCase();
      this.net.send({ t: 'joinRoom', code: this.joinCode });
    } catch (e) {
      this.ui.toast(
        `${(e as Error).message}. Check the address and that you're on the same network.`,
        'bad',
        5000,
      );
      this.endDirect();
    }
  }

  /** Desktop app only: run the game server for the local network and host a room on it. */
  async hostLan(): Promise<void> {
    const native = window.pppNative;
    if (!native?.startLanServer) return this.ui.toast('LAN hosting is available in the desktop app', 'bad');
    this.endDirect();
    this.ui.setLoading('Starting local network server…');
    try {
      const { port, addresses } = await native.startLanServer();
      this.lanAddresses = addresses.map((a) => (port === 8787 ? a : `${a}:${port}`));
      this.net.useTarget({ kind: 'server', url: `ws://127.0.0.1:${port}/ws` });
      await this.net.connect();
      this.net.send({ t: 'createRoom' });
    } catch (e) {
      this.ui.toast((e as Error).message, 'bad');
      this.endDirect();
    } finally {
      this.ui.setLoading(null);
    }
  }

  async connect(): Promise<void> {
    this.ui.setLoading(
      this.net.kind === 'server' && this.net.isDefaultServer ? 'Connecting to the server…' : 'Connecting…',
    );
    try {
      await this.net.connect();
    } finally {
      this.ui.setLoading(null);
    }
  }

  async createRoom(): Promise<void> {
    this.useDefaultServer();
    try {
      await this.connect();
      this.net.send({ t: 'createRoom' });
    } catch (e) {
      this.ui.toast((e as Error).message, 'bad');
    }
  }

  async joinRoom(code: string): Promise<void> {
    this.useDefaultServer();
    try {
      await this.connect();
      this.joinCode = code.trim().toUpperCase();
      this.net.send({ t: 'joinRoom', code: this.joinCode });
    } catch (e) {
      this.ui.toast((e as Error).message, 'bad');
    }
  }

  private onNet(m: S2CMsg): void {
    switch (m.t) {
      case 'joined':
        if (this.localHost) {
          this.localHost.roomCode = m.code;
          const url = roomsUrl();
          if (url && this.desk?.code !== m.code) {
            this.desk?.close();
            this.desk = new HostDesk(this.localHost, m.code, url);
          }
        }
        break;
      case 'welcome':
        if ((m.content ?? 1) !== CONTENT_VERSION) {
          this.refuseOtherVersion(m.content ?? 1);
          break;
        }
        this.serverDev = m.dev;
        this.profile.mergeFrom(m.profile);
        break;
      case 'profile':
        this.profile.mergeFrom(m.profile);
        break;
      case 'room': {
        const wasNull = !this.room;
        this.room = m.room;
        this.entering?.ok();
        if (m.room.phase === 'lobby' && (this.state === 'lobby' || (wasNull && this.state === 'menu'))) {
          // Locker open from the lobby: keep it (the lobby redraws when the player goes back).
          if (this.state === 'lobby' && this.screens.inLobbySub) break;
          this.returnToLobby();
        }
        break;
      }
      case 'kicked': {
        // Removed by the host: back to the menu with a message that stays until dismissed.
        const direct = this.net.kind !== 'server' || !this.net.isDefaultServer;
        this.room = null;
        this.joinCode = null;
        this.screens.inLobbySub = false;
        if (this.net.kind === 'server') this.net.token = null;
        if (direct) {
          this.net.disconnect();
          this.endDirect();
        }
        this.goMenu();
        this.screens.notice('Removed from the game', m.message);
        break;
      }
      case 'left':
        this.room = null;
        this.joinCode = null;
        this.screens.inLobbySub = false;
        if (this.state === 'lobby') {
          this.endScene();
          this.showBackdrop();
          this.screens.multiplayer();
        }
        break;
      case 'green':
        this.onGreen(m);
        break;
      case 'matchStart': {
        let course = m.daily ? dailyCourse(m.daily) : getCourse(m.courseId);
        if (m.hopper) {
          course = hopperCourse(m.hopper.seed);
          syncHopperHoles(course, m.hopper.seed, m.hopper.stages);
        }
        if (!course) return;
        // Resume: the session realigns itself. (The lobby's practice green is replaced.)
        if (this.scene?.session instanceof RemoteSession && !this.scene.session.practice) return;
        const session = new RemoteSession(this.net, course, m.mode, this.profile.profile.id, m, this.room);
        this.beginPlaying(session);
        break;
      }
      case 'rewards':
        this.profile.mergeFrom(m.profile);
        if (this.state === 'results' && this.lastResults) {
          const r = this.lastResults;
          this.screens.results(r.course, r.score, r.players, m.grant, r.online, r.daily);
        } else this.pendingGrant = m.grant;
        break;
      case 'dailyBoard':
        this.dailyBoard = m;
        this.screens.onDailyBoard();
        break;
      case 'error':
        if (m.code === 'no_hello') {
          this.sayHelloAgain();
          break;
        }
        // Not let in (full, removed, just finishing): the join screen says so.
        if (this.entering && !this.room) {
          this.entering.no(new Error(m.message));
          break;
        }
        if (this.state === 'playing' && this.scene) this.scene.hud.message(m.message, 'bad', 2500);
        else this.ui.toast(m.message, 'bad');
        break;
      default:
        break;
    }
  }

  /** First word from the host's practice green: move the lobby onto it. */
  private onGreen(first: Extract<S2CMsg, { t: 'green' }>): void {
    if (this.state !== 'lobby' || !this.room || this.scene) return;
    this.hideBackdrop();
    this.scene = new PlayScene(this, new GreenSession(this.net, this.profile.profile.id, this.room, first));
    if (!this.screens.inLobbySub) this.screens.lobby();
  }

  private pendingGrant: Grant | null = null;

  /** Leave the online room and go back to the main menu. */
  leaveOnline(): void {
    this.net.send({ t: 'leaveRoom' });
    this.room = null;
    this.joinCode = null;
    if (this.net.kind === 'server') this.net.token = null;
    if (this.net.kind !== 'server' || !this.net.isDefaultServer) {
      this.net.disconnect();
      this.endDirect();
    }
    this.goMenu();
  }

  returnToLobby(): void {
    if (!this.room) {
      this.goMenu();
      return;
    }
    if (this.state !== 'lobby') {
      this.endScene();
      this.showBackdrop();
    }
    this.state = 'lobby';
    this.screens.lobby();
  }

  async startDaily(): Promise<void> {
    this.useDefaultServer();
    try {
      await this.connect();
      this.net.send({ t: 'dailyStart' });
    } catch {
      this.ui.toast('Server offline — playing the daily locally (no leaderboard)', 'info', 4000);
      this.startLocal(dailyCourse(), 'daily');
    }
  }

  applySettings(): void {
    saveSettings(this.settings);
    // Rebuilding the post stack is heavy: only when the tier actually changes (not on every
    // slider tick elsewhere in the settings). The scenery is swapped at once, mid-hole included.
    if (this.settings.quality !== this.renderer.quality) {
      this.renderer.setQuality(this.settings.quality);
      this.scene?.refreshGraphics();
      this.backdrop?.refreshGraphics();
    }
    this.renderer.setAntiAlias(this.settings.aa);
    setWaterTier(TIERS[this.renderer.quality].water, this.settings.reducedMotion);
    this.renderer.setGrain(this.settings.grain);
    this.renderer.setDynamicSun(this.settings.movingSun && !this.settings.reducedMotion);
    this.renderer.setReducedMotion(this.settings.reducedMotion);
    this.renderer.pacer.capped = this.settings.vsync === 'half';
    audio.setVolumes(this.settings.master, this.settings.music, this.settings.sfx);
    applyHudScale(this.settings.hudScale);
    if (this.scene) {
      this.scene.hud.palette = this.settings.palette;
    }
  }
}
