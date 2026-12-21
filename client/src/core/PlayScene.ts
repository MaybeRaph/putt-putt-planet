import * as THREE from 'three';
import {
  CALLED_FROM,
  CARDS,
  CASES,
  DEFAULT_LOADOUT,
  DT,
  PHYSICS,
  REST_SHOP,
  ShotPredictor,
  atRestShop,
  type HopperState,
  RULES,
  OMENS,
  ROLLS_EACH,
  TWIN_MARK,
  WRONGS,
  cardFits,
  caseOfItem,
  REST_CRATES,
  REWARDS,
  skeletonAt,
  type MatchEvent,
  type RewardId,
  type ScoreState,
  type Vec3,
  Combo,
  isTwin,
  ownerOf,
  ROLES,
  sparksFor,
  splitAngles,
  trickTier,
  type CardId,
  type CardPlay,
} from '@ppp/shared';
import type { Game } from './Game';
import type { Session } from './Session';
import { CourseView } from '../rendering/CourseView';
import { markLate } from '../rendering/scenePass';
import { TIERS } from '../rendering/Renderer';
import { goldenTheme } from '../rendering/lighting';
import { BallView, type CardLook } from '../rendering/BallView';
import { RollingCup, WaitingBall } from '../rendering/wrong/cup';
import { setOver } from '../rendering/flip';
import { CameraRig } from '../rendering/CameraRig';
import { AimView } from '../rendering/AimView';
import { BallTag } from '../rendering/BallTag';
import type { SignInfo } from '../rendering/TeeSign';
import { HoleIntro, introBlockers, introPlan } from '../rendering/HoleIntro';
import { Particles } from '../rendering/Particles';
import { Controls, type HostAction } from '../input/Controls';
import { Hud, touchify } from '../ui/Hud';
import { ShotRecorder, ReplayPlayer, type ReplayFrame } from '../rendering/Replay';
import { CardHand } from '../ui/CardHand';
import { TRICK_WORDS } from '../ui/trickMeter';
import { PHOTO_FILTERS, composePhoto, photoBar, savePhoto, type PhotoOptions } from '../ui/PhotoMode';
import { pingReadout } from '../ui/ping';
import type { GreenSession } from '../net/GreenSession';
import { dropHeight, DROP_SECONDS, viewShift } from './practice';
import { h, scoreName } from '../ui/dom';
import { audio } from '../audio/Audio';

const v3 = (a: Vec3) => new THREE.Vector3(a[0], a[1], a[2]);

/**
 * The Playing state. Renders whatever the Session says (local or remote), turns input into
 * shots, and turns match events into feedback (sound, particles, camera, HUD).
 */
export class PlayScene {
  private view: CourseView | null = null;
  private readonly balls = new Map<string, BallView>();
  private readonly rig: CameraRig;
  /** After a splash or out of bounds: where the camera holds before following the ball again. */
  private hazardHold: { pos: THREE.Vector3; until: number } | null = null;
  private readonly aim = new AimView();
  /** Your ball is parked at the rest-stop shop stall. */
  private atStall = false;
  /** Runs the putt ahead for the aim preview, on a private copy of the loaded hole. */
  private predictor: ShotPredictor | null = null;
  /** In-world HUD: shot / power tag, stroke dots and wind arrow beside my ball. */
  private readonly ballTag = new BallTag();
  /** Last scores seen (a local session clones them on every read). */
  private lastScore: ScoreState | null = null;
  private readonly particles = new Particles();
  private readonly controls: Controls;
  readonly hud: Hud;
  private loadedHole = -1;
  private slowmo = 0;
  private overviewOn = false;
  private readonly unsub: (() => void)[] = [];
  private debugEl: HTMLElement | null = null;
  private debugColliders = false;
  private teleportMode = false;
  private fpsAcc = { frames: 0, t: 0, fps: 0 };
  private emoteTimers = new Map<string, { emote: string; until: number }>();
  private lastCanShoot = false;
  private readonly fallbackFocus = new THREE.Vector3();
  private holeEndShown = false;
  private finished = false;
  /** Hole intro flyover in progress (camera only; the match runs on regardless). */
  private intro: HoleIntro | null = null;
  private introCardTimer = 0;
  /** Hole whose intro has been started (so it plays once per hole). */
  private introHole = -1;
  /** v1.12: the path of my current putt, for hole-in-one replays. */
  private readonly recorder = new ShotRecorder();
  private replay: ReplayPlayer | null = null;
  private replayEl: HTMLElement | null = null;
  private replayTimer = 0;
  private replayPending = false;
  private replayOf = '';
  /** Boss holes: everyone's last putt, so the winning one can be shown again. */
  private readonly bossShots = new Map<string, { rec: ShotRecorder; phase: string }>();
  /** Wrong Golf: the ball that waits for the cup, and the turned-over picture. */
  private waiting: WaitingBall | null = null;
  private turnTimer = 0;
  /** Bowling: pins down before the roll in play. */
  private pinsBefore = 0;
  private bossRoared = false;
  private bossBeaten = false;
  /** Each entrant's current putt, for trick shots. */
  private combos = new Map<string, { combo: Combo; from: THREE.Vector3 | null; sunk: boolean }>();
  private myLastPhase = 'rest';
  /** V2.0 Club Cards: my hand (where there is one), the card picked, and the Curve's bend. */
  private hand: CardHand | null = null;
  private card: CardId | null = null;
  private bend = 0.6;
  /** A card was played on the putt that is rolling. */
  private cardUsed = false;
  /** Second Chance: whose putt to take back (null: the likeliest), and A/D on its way to the next. */
  private target: string | null = null;
  private targetTurn = 0;
  /** v1.12 photo mode (null when off). */
  private photo: { el: HTMLElement; state: PhotoOptions & { hideBalls: boolean } } | null = null;

  constructor(
    private readonly game: Game,
    readonly session: Session,
  ) {
    const r = game.renderer;
    this.rig = new CameraRig(r.camera);
    this.rig.reducedMotion = game.settings.reducedMotion;
    this.particles.scale = game.settings.quality === 'low' ? 0.5 : 1;
    r.scene.add(this.aim.root, this.ballTag.root, this.particles.points);
    // See-through things seen over water are drawn after it (scenePass.ts).
    markLate(this.aim.root);
    markLate(this.particles.points);
    this.aim.palette = game.settings.palette;

    this.hud = new Hud(
      game.ui.hudLayer,
      session.course,
      {
        onOverview: () => this.onAction('overview'),
        onRescue: () => this.session.reposition(),
        onPause: () => this.onAction('pause'),
        onNext: () => this.session.advance(),
        onEmote: (e) => this.session.sendEmote(e),
        onChat: (t) => this.session.sendChat(t),
        onVote: (i, drop) => this.session.hopperVote(i, drop),
        onReroll: () => this.session.hopperReroll(),
        onShop: (a, item, drop) => {
          const err = this.session.hopperShop(a, item, drop);
          if (err) this.game.ui.toast(err, 'bad');
          else audio.ui('buy');
        },
        onSpectate: (dir) => this.cycleSpectate(dir),
      },
      session.kind === 'remote',
    );
    this.hud.palette = game.settings.palette;
    if (this.practice) this.hud.setPractice();

    this.controls = new Controls(r.gl.domElement, r.camera, this.rig, game.settings, {
      canAim: () =>
        this.session.canShoot() &&
        !this.game.paused &&
        !this.intro &&
        !this.replay &&
        !this.photo &&
        !(this.card && CARDS[this.card].when === 'now') &&
        !this.lobbyBusy(),
      ballPos: () => this.myBallView()?.pos ?? null,
      onShoot: (angle, power) => this.shoot(angle, power),
      onAction: (a) => this.onAction(a),
      onAimStart: () => this.hud.hideTip(),
      onAimCancel: () => audio.ui('back'),
      onPress: (how) => this.press(how),
      onCard: (i) => {
        const held = this.session.hand()[i];
        if (held) this.pickCard(held.card);
      },
      onCardStep: (dir) => {
        const ids = this.session.hand().map((c) => c.card);
        if (!ids.length) return;
        const at = this.card ? ids.indexOf(this.card) : dir > 0 ? -1 : ids.length;
        const id = ids[at + dir];
        if (id) this.pickCard(id);
        else if (this.card) this.pickCard(this.card); // past the end: no card
      },
      onBend: (by) => {
        if (this.card === 'second' || this.card === 'swap') {
          this.targetTurn += by;
          if (Math.abs(this.targetTurn) >= 0.3) this.nextTarget(Math.sign(this.targetTurn));
          return true;
        }
        if (this.card !== 'curve' || !this.session.canShoot()) return false;
        this.bend = THREE.MathUtils.clamp(this.bend + by, -1, 1);
        return true;
      },
    });
    if (session.lab || session.course.id === 'hopper') {
      const lab = session.lab;
      this.hand = new CardHand(
        this.hud.root,
        {
          pick: (id) => this.pickCard(id),
          bend: (v) => (this.bend = v),
          target: (id) => (this.target = id),
        },
        lab && { go: (by) => lab.go(by), again: () => session.reposition() },
      );
    }

    this.unsub.push(
      session.bus.on('match', (ev) => this.onMatchEvent(ev)),
      session.bus.on('courseEnd', ({ score }) => {
        if (this.finished) return;
        this.finished = true;
        this.game.finishCourse(this.session, score);
      }),
      session.bus.on('chat', (c) => this.hud.chat(c.name, c.text)),
      session.bus.on('emote', (e) => {
        this.emoteTimers.set(e.from, { emote: e.emote, until: performance.now() + 2500 });
        audio.emote();
      }),
      session.bus.on('players', () => {
        this.refreshScore();
        if (this.practice) this.followRoom();
      }),
      session.bus.on('disconnected', ({ reason }) => this.hud.message(reason, 'bad', 4000)),
    );
    this.renderer.gl.domElement.addEventListener('pointerdown', this.onDebugClick);
    window.addEventListener('keydown', this.onIntroKey, true);
    window.addEventListener('pointerdown', this.onIntroTap, true);
    this.loadHole();
  }

  private get practice(): boolean {
    return !!this.session.practice;
  }

  /** Lobby only: the locker or a dialog is open over the green. */
  private lobbyBusy(): boolean {
    return this.practice && (this.game.screens.inLobbySub || this.game.ui.overlayOpen);
  }

  /** When each ball appeared (practice green: they drop in), and what it was wearing. */
  private readonly born = new Map<string, number>();
  private readonly worn = new Map<string, string>();
  private greenLook = '';
  private wasReady = false;
  private offsetKey = '';

  private roomPlayer(id: string) {
    return this.game.room?.players.find((p) => p.id === id);
  }

  /** The room changed: new colours, new outfits, or I became ready. */
  private followRoom(): void {
    const look = (this.session as GreenSession).look;
    if (this.greenLook && look !== this.greenLook) this.reloadHole();
    this.greenLook = look;
    for (const p of this.session.players()) {
      const bv = this.balls.get(p.id);
      if (!bv || this.worn.get(p.id) === JSON.stringify(p.loadout)) continue;
      bv.dispose();
      this.balls.delete(p.id);
    }
    const ready = !!this.roomPlayer(this.session.localPlayerId)?.ready;
    if (ready && !this.wasReady) {
      this.hud.message("You're ready!", 'good', 1800);
      audio.ui('buy');
      const mine = this.myBallView();
      if (mine && !this.game.settings.reducedMotion) mine.celebrate();
    }
    this.wasReady = ready;
  }

  /** Centre the green in the part of the window the lobby panel leaves free. */
  private frameBesidePanel(): void {
    const dock = document.querySelector('.lobby.green .lobby-dock')?.getBoundingClientRect() ?? null;
    const w = innerWidth,
      h = innerHeight;
    const [x, y] = viewShift(w, h, dock);
    const key = `${w}:${h}:${x}:${y}`;
    if (key === this.offsetKey) return;
    this.offsetKey = key;
    if (x || y) this.renderer.camera.setViewOffset(w, h, x, y, w, h);
    else this.renderer.camera.clearViewOffset();
  }

  private get renderer() {
    return this.game.renderer;
  }

  private myBallView(): BallView | undefined {
    return this.balls.get(this.session.myEntrant());
  }

  // ------------------------------------------------------------------------------------------
  // Hole lifecycle
  // ------------------------------------------------------------------------------------------

  private loadHole(): void {
    const idx = this.session.holeIndex;
    if (idx < 0 || idx === this.loadedHole) return;
    this.combos.clear();
    this.hud.tricks.clear();
    this.endReplay();
    this.recorder.stop();
    this.loadedHole = idx;
    this.holeEndShown = false;
    this.view?.dispose();
    this.predictor?.dispose();
    this.predictor = null;
    for (const b of this.balls.values()) b.dispose();
    this.balls.clear();
    this.particles.clear();
    this.waiting?.dispose();
    this.waiting = null;
    this.turnOver(false, true);

    const course = this.session.course;
    const hole = course.holes[idx];
    // Rendered at golden hour (the course files keep their daytime colours).
    const theme = goldenTheme(hole.theme ?? course.theme, hole.mood);
    const tier = TIERS[this.renderer.quality];
    this.view = new CourseView(hole, theme, {
      decorDensity: tier.decor,
      grass: tier.grass,
      detail: tier.detail,
      ownedItems: this.game.profile.ownedCollectibles(),
      teeSign: true,
      // The wide lobby green: stand the sign further up it, clear of the screen's edge.
      signAhead: this.session.practice ? [4.4, 3.6, 5.2] : undefined,
      // Like the tee sign: a number, but a star on the daily hole and the practice green.
      flagNumber: this.session.practice || this.session.mode === 'daily' ? undefined : String(idx + 1),
    });
    this.view.syncItems(this.session.activeItems());
    this.bossShots.clear();
    this.bossRoared = this.bossBeaten = false;
    this.hud.setBoss(this.view.boss ? { name: hole.name, colour: this.view.boss.colour } : null);
    this.pinsBefore = 0;
    this.hud.setPins(null);
    if (hole.wrong === 'cup') {
      const me = this.session.players().find((p) => p.id === this.session.localPlayerId);
      this.waiting = new WaitingBall(v3(hole.cup), me?.loadout ?? DEFAULT_LOADOUT);
      this.renderer.scene.add(this.waiting.root);
    }
    this.renderer.scene.add(this.view.root);
    this.renderer.applyTheme(theme);
    this.renderer.fitShadow(this.view.bounds.min, this.view.bounds.max);
    this.renderer.bakeGround(this.view.root, this.view.bounds.min, this.view.bounds.max);
    this.rig.bounds = this.view.bounds;
    if (this.debugColliders) this.view.toggleColliderDebug(true);

    const tee = v3(hole.tee);
    this.rig.frame(tee, v3(hole.path[1] ?? hole.cup));
    this.controls.aimAngle = this.rig.yaw;
    this.overviewOn = false;
    this.rig.overview = false;
    this.hud.setHole(idx, this.session.score());
    this.hud.hideSummary();
    this.refreshScore();
    const layers = this.session.players().filter((p) => p.connected).length;
    audio.playTheme(theme, Math.max(1, layers));
    for (let i = 0; i < 3; i++) this.hud.removeLabel(`crate:${i}`);
    this.hud.removeLabel('shop');
    this.atStall = false;
    this.renderer.warmUp();
    this.introDt = 1 / 60;
    if (this.practice) {
      // Higher and further back, so the whole green and everyone on it is in view.
      this.rig.pitch = 0.6;
      this.rig.dist = 6.2;
      this.greenLook = (this.session as GreenSession).look;
      return;
    }
    if (!this.session.lab) this.startIntro();
    if (!this.intro) this.turnOver(hole.wrong === 'upside', true);
  }

  /** Upside Down: turn the whole picture over (`cut`: at once, without the spin). */
  private turnOver(on: boolean, cut = this.game.settings.reducedMotion): void {
    const el = this.renderer.gl.domElement;
    clearTimeout(this.turnTimer);
    el.style.transition = cut ? '' : 'transform 0.95s cubic-bezier(0.6, 0, 0.25, 1)';
    el.style.transform = on ? 'perspective(1600px) rotateX(180deg)' : '';
    if (cut) setOver(on);
    else this.turnTimer = window.setTimeout(() => setOver(on), 480);
  }

  /**
   * The flyover's clock: real frame time, but clamped and smoothed, so one slow frame (a hole
   * still settling in, a GC pause) holds the camera for a moment instead of jumping it ahead.
   */
  private introDt = 1 / 60;
  private introStep(dt: number): number {
    this.introDt += (Math.min(dt, 1 / 30) - this.introDt) * 0.25;
    return this.introDt;
  }

  // ------------------------------------------------------------------------------------------
  // Hole intro
  // ------------------------------------------------------------------------------------------

  /**
   * Flyover + name card at the start of a hole. Purely local presentation: every player gets it
   * when their client loads the hole, and skipping it changes nothing for anyone else.
   */
  private startIntro(force = false): void {
    this.endIntro();
    const idx = this.loadedHole;
    const course = this.session.course;
    const hole = course.holes[idx];
    const score = this.session.score();
    // Only for a fresh hole: someone rejoining mid-hole goes straight to their ball.
    // (Online, the hole-start event arrives before the new scores, so that event forces it.)
    const fresh =
      force ||
      (score.phase === 'playing' &&
        this.session.obstacleTime() < 3 &&
        Object.values(score.strokesThisHole).every((n) => !n));
    if (!hole) return;
    const plan = introPlan({
      courseId: course.id,
      holeIndex: idx,
      fresh,
      reducedMotion: this.game.settings.reducedMotion,
      disabled: new URLSearchParams(location.search).has('nointro'),
    });
    if (plan === 'none') return;
    this.introHole = idx;
    const boss = this.view?.boss;
    const wrong = hole.wrong ? WRONGS[hole.wrong] : null;
    const kicker = boss
      ? 'Boss fight'
      : wrong
        ? `${wrong.icon} Wrong Golf: ${wrong.name}`
        : course.id === 'hopper'
          ? 'Planet Hopper'
          : this.session.mode === 'daily'
            ? 'Daily Challenge'
            : `Hole ${idx + 1} of ${course.holes.length}`;
    // Reduced motion: no camera move, just the card for a moment (it never blocks play).
    const fly = plan === 'fly';
    this.hud.showIntro(
      kicker,
      hole.name,
      hole.par,
      fly,
      boss
        ? {
            cls: 'boss',
            colour: boss.colour,
            note: `Break ${hole.boss!.locks.length} locks to open the cup`,
          }
        : wrong
          ? { cls: 'wrong', colour: '#ff9f1c', note: wrong.desc }
          : undefined,
    );
    if (fly) this.intro = new HoleIntro(hole.path, introBlockers(hole), boss?.faceAt() ?? null);
    else this.introCardTimer = window.setTimeout(() => this.hud.hideIntro(), 2200);
  }

  private endIntro(): void {
    clearTimeout(this.introCardTimer);
    if (this.intro && this.session.course.holes[this.loadedHole]?.wrong === 'upside') {
      this.turnOver(true);
      audio.turnOver();
    }
    this.intro = null;
    this.hud.hideIntro();
  }

  private readonly onIntroKey = (e: KeyboardEvent): void => {
    if (this.replay && !this.game.paused && !this.game.ui.overlayOpen) {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || /^F\d+$/.test(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      this.endReplay();
      return;
    }
    if (!this.intro || this.game.paused || this.game.ui.overlayOpen) return;
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || /^F\d+$/.test(e.key)) return;
    if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
    // The key only skips: it must not also charge a shot, pause or open chat.
    e.stopPropagation();
    e.preventDefault();
    this.intro.skip();
  };

  private readonly onIntroTap = (): void => {
    if (this.replay && !this.game.paused && !this.game.ui.overlayOpen) {
      this.endReplay();
      return;
    }
    if (!this.intro || this.game.paused || this.game.ui.overlayOpen) return;
    this.intro.skip();
  };

  private ensureBallView(id: string): BallView {
    let b = this.balls.get(id);
    if (b) return b;
    const players = this.session.players();
    const owner =
      id === 'team'
        ? (players.find((p) => p.isHost) ?? players[0])
        : players.find((p) => p.id === ownerOf(id));
    // (A Split's side balls dress like the ball they came from.)
    const mine = ownerOf(id) === this.session.myEntrant();
    // On the practice green balls bump each other, so everyone's is solid.
    const ghost = !mine && this.session.mode !== 'relay' && !this.practice;
    const cup = this.session.course.holes[this.loadedHole]?.wrong === 'cup';
    b = new BallView(id, owner?.loadout ?? DEFAULT_LOADOUT, ghost, cup ? RollingCup : undefined);
    this.worn.set(id, JSON.stringify(owner?.loadout ?? DEFAULT_LOADOUT));
    if (!this.born.has(id)) this.born.set(id, performance.now());
    this.balls.set(id, b);
    this.renderer.scene.add(b.root, b.trailMesh);
    markLate(b.trailMesh);
    return b;
  }

  private refreshScore(): void {
    const score = this.session.score();
    this.lastScore = score;
    this.hud.updateScore(score, this.session.myEntrant(), this.session.players());
    // Laser Sight stretches the aim preview.
    const hs = score.hopper;
    this.aim.laser = hs?.trinkets.includes('laser') ? Math.min(3, hs.levels?.laser ?? 1) : 0;
    this.aim.sniper = hs?.roles[this.session.localPlayerId] === 'sniper';
  }

  // ------------------------------------------------------------------------------------------
  // Input
  // ------------------------------------------------------------------------------------------

  /** The card that goes with the next putt, if the one picked is that kind. */
  private playWithPutt(): CardPlay | undefined {
    if (!this.card || CARDS[this.card].when !== 'putt' || this.blocked(this.card)) return undefined;
    const level = this.session.hand().find((c) => c.card === this.card)?.level;
    return { card: this.card, level, ...(this.card === 'curve' ? { amount: this.bend } : {}) };
  }

  /** A card the rules won't let me play at the moment: no spark left, or nothing for it to do. */
  private blocked(id: CardId): boolean {
    const run = this.session.run();
    if (!run) return false;
    const me = this.session.localPlayerId;
    if (!run.sparks[me] && run.again[me] !== id) return true;
    const rest = run.stages[run.stage]?.kind === 'rest';
    if (!cardFits(id, this.session.course.holes[this.loadedHole]?.wrong)) return true;
    if (id === 'swap') return rest || this.myLastPhase !== 'rest' || !this.targets('swap').length;
    if (id === 'called') {
      if (this.view && this.locksOn().some(Boolean)) return true;
      const b = this.myBallView();
      const cup = this.session.course.holes[this.loadedHole]?.cup;
      return rest || !b || !cup || Math.hypot(b.pos.x - cup[0], b.pos.z - cup[2]) < CALLED_FROM;
    }
    if (id === 'beacon') return rest || run.beacon.length > 0;
    return id === 'second' && (rest || !run.undo.length);
  }

  /** Boss holes: for each lock, whether it is still on. */
  private locksOn(): boolean[] {
    const boss = this.session.course.holes[this.loadedHole]?.boss;
    if (!boss) return [];
    const log = this.session.broken();
    return boss.locks.map((_, i) => !log.some((b) => b.lock === i));
  }

  /** Who a card can be played on: putts to take back, or resting balls to trade places with. */
  private targets(card: CardId | null): string[] {
    if (card === 'second') return this.session.run()?.undo ?? [];
    if (card !== 'swap') return [];
    const me = this.session.localPlayerId;
    return this.session
      .renderBalls()
      .filter((b) => b.id !== me && b.phase === 'rest' && !isTwin(b.id))
      .map((b) => b.id)
      .sort();
  }

  /** The one it is set to: the one chosen, or who I'm watching, or me. */
  private pickedTarget(): string | null {
    const can = this.targets(this.card);
    const likely = [this.target, this.lastPhaseDone ? this.spectateId : null, this.session.localPlayerId];
    return likely.find((id) => id && can.includes(id)) ?? can[0] ?? null;
  }

  private nextTarget(by: number): void {
    this.targetTurn = 0;
    const can = this.targets(this.card);
    if (can.length < 2) return;
    const at = can.indexOf(this.pickedTarget()!);
    this.target = can[(at + by + can.length) % can.length];
    audio.ui('click');
  }

  /** I have finished this hole. */
  private get lastPhaseDone(): boolean {
    return this.myLastPhase === 'holed';
  }

  /** Pick a card, or put it back. A Brake or Gust picked while the ball rolls is played at once. */
  private pickCard(id: CardId): void {
    if (this.game.paused || this.intro || this.replay || this.photo) return;
    const run = this.session.run();
    const me = this.session.localPlayerId;
    const spent = !!run && !run.sparks[me] && run.again[me] !== id;
    // (A Called Shot from too close can be picked: the hint says why it won't count yet.)
    if (this.card !== id && (spent || (id !== 'called' && this.blocked(id)))) {
      this.hud.message(
        spent
          ? 'No spark left on this hole'
          : id === 'second'
            ? 'No putt to take back yet'
            : id === 'swap'
              ? 'Both balls have to be lying still'
              : 'Nothing to do with that here',
        'info',
        1300,
      );
      audio.ui('back');
      return;
    }
    if (CARDS[id].when === 'roll' && this.myLastPhase === 'moving' && !this.cardUsed) {
      this.card = id;
      this.playRolling();
      return;
    }
    this.card = this.card === id ? null : id;
    this.target = null;
    audio.ui(this.card ? 'click' : 'back');
  }

  /** The putt button when there is no putt to aim. A card that works by itself is played; on my
   *  rolling ball Brake bites as the finger lands, and Gust waits for a tap, so you can still drag
   *  to look where it should blow. */
  private press(how: 'down' | 'tap' | 'key'): void {
    if (!this.card || this.game.paused || this.replay || this.photo || this.intro) return;
    if (CARDS[this.card].when === 'now') {
      if (how === 'down' || this.blocked(this.card)) return;
      this.session.act(this.card, 0, 0, this.pickedTarget() ?? undefined);
      this.card = null;
      return;
    }
    if (this.myLastPhase !== 'moving' || this.cardUsed || this.blocked(this.card)) return;
    if (how !== 'key' && how !== (this.card === 'brake' ? 'down' : 'tap')) return;
    this.playRolling();
  }

  private playRolling(): void {
    if (this.card && CARDS[this.card].when === 'roll')
      this.session.act(this.card, Math.cos(this.rig.yaw), Math.sin(this.rig.yaw));
  }

  /** A card took effect on a ball: sound, dust and a kick to the camera. */
  private cardFx(id: CardId, bv: BallView | undefined, mine: boolean): void {
    audio.card(id);
    if (!bv) return;
    const low = bv.pos.clone().setY(bv.pos.y - PHYSICS.ballRadius);
    const puff = (colors: string[], count: number, speed: number, spread: number, up = 0) =>
      this.particles.burst(low, { count, colors, speed, spread, up, life: 0.6, size: 0.1, gravity: -2 });
    switch (id) {
      case 'lob':
        puff(['#ffffff', '#d9f2ff'], 18, 2, 0.25, 1);
        break;
      case 'curve':
        puff(['#c2a4ff', '#ffffff'], 12, 1.6, 0.3);
        break;
      case 'brake':
        bv.impact(1);
        puff(['#ffffff', '#ffd9a0', '#d7ccc8'], 26, 2.6, 0.15);
        if (mine) this.rig.shake(0.12);
        break;
      case 'gust': {
        // A sheet of air sweeping past the ball, the way it blows.
        const dir = new THREE.Vector3(Math.cos(this.rig.yaw), 0, Math.sin(this.rig.yaw));
        for (let i = 0; i < 5; i++)
          setTimeout(
            () =>
              this.particles.burst(bv.pos.clone().addScaledVector(dir, i * 0.55 - 0.9), {
                count: 9,
                colors: ['#ffffff', '#c9fff0', '#a8f0dd'],
                speed: 1.1,
                spread: 0.8,
                life: 0.55,
                size: 0.09,
                gravity: 0,
              }),
            i * 45,
          );
        break;
      }
      case 'split':
        puff(['#ffe07a', '#ffffff', '#ffb81c'], 24, 2.6, 0.5, 1);
        break;
      case 'called':
        puff(['#ffb070', '#ffffff'], 14, 1.4, 0.2);
        break;
      case 'second':
        puff(['#ff8fc4', '#ffffff', '#ffd0e6'], 26, 2.2, 0.6, 1);
        break;
      case 'beacon': {
        // The light goes up at the cup, where everyone will see it.
        const cup = v3(this.session.course.holes[this.loadedHole].cup);
        for (let i = 0; i < 4; i++)
          setTimeout(
            () =>
              this.particles.burst(cup.clone().setY(cup.y + 0.2 + i * 0.5), {
                count: 16,
                colors: ['#b9f27c', '#ffffff', '#63c24d'],
                speed: 1.6,
                spread: 0.5,
                up: 1.5,
                life: 0.9,
                size: 0.11,
                gravity: -0.6,
              }),
            i * 110,
          );
        break;
      }
      case 'ghost':
        puff(['#e6f6ff', '#bfe6ff', '#ffffff'], 22, 1.3, 0.8, 1.2);
        break;
      case 'skipper':
        puff(['#9fd8ff', '#ffffff'], 14, 1.8, 0.4, 1);
        break;
      case 'sticky':
        puff(['#ffb52e', '#ffd980', '#e08a00'], 18, 1.4, 0.4, 0.6);
        break;
      case 'heavy':
        bv.impact(1);
        puff(['#8d949e', '#d7ccc8', '#5f6570'], 24, 2.4, 0.15);
        if (mine) this.rig.shake(0.16);
        break;
      case 'swap':
        puff(['#7ee0ff', '#ffb3e6', '#ffffff'], 30, 2.4, 0.8, 1);
        break;
    }
  }

  /** Cards that change how the ball looks until it stops, seen rolling since they were played. */
  private readonly dressed = new Map<string, boolean>();
  private dress(entrant: string, look: CardLook): void {
    for (const [id, bv] of this.balls)
      if (ownerOf(id) === entrant) {
        bv.wear(look);
        this.dressed.set(id, false);
      }
  }

  /** Bowling: how many pins are down on this player's lane. */
  private pinsDown(entrant: string): number {
    return this.session.pins(entrant).length;
  }

  /** The path the putt being charged would take, or null before there is any power on it. */
  private predictPath(from: THREE.Vector3, power: number, turn = 0): Vec3[] | null {
    // Built as soon as there is something to aim, so the first charge does not stutter.
    this.predictor ??= new ShotPredictor(this.session.course.holes[this.loadedHole]);
    if (power < PHYSICS.minPower) return null;
    this.predictor.setBroken(this.session.broken());
    const a = this.controls.aimAngle + turn;
    const play = this.playWithPutt();
    const reach = this.aim.reach(power);
    // A bend needs room to show, and a lob is shown all the way to where it lands.
    if (play?.card === 'curve') reach.distance *= 1.7;
    if (play?.card === 'lob') reach.distance = 40;
    const tick = Math.round(this.session.obstacleTime() / DT);
    return this.predictor.path(
      [from.x, from.y, from.z],
      tick,
      Math.cos(a),
      Math.sin(a),
      power,
      reach.distance,
      reach.bounces,
      play,
      !!this.session.run()?.beacon.includes(this.session.localPlayerId),
    );
  }

  private shoot(angle: number, power: number): void {
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    this.cardUsed = !!this.playWithPutt();
    this.session.shoot(dx, dz, power, this.playWithPutt());
    // Instant local feedback (hides network latency for remote sessions).
    const me = this.myBallView();
    audio.putt(power, me?.loadout.putter);
    me?.swing();
    me?.impact(0.3 + power * 0.4);
    if (power > 0.8) this.rig.shake(0.08 * power);
    if (me)
      this.particles.burst(me.pos.clone().setY(me.pos.y - PHYSICS.ballRadius), {
        count: 10,
        colors: ['#d7ccc8', '#ffffff'],
        speed: 1.2,
        spread: 0.3,
        life: 0.5,
        size: 0.08,
      });
    this.controls.cancelAim();
  }

  private readonly backRay = new THREE.Raycaster();

  /** Space behind the ball for the backswing before the putter head would poke through a wall. */
  private roomBehind(ball: THREE.Vector3, angle: number, view: CourseView): number {
    this.backRay.set(ball, new THREE.Vector3(-Math.cos(angle), 0, -Math.sin(angle)));
    this.backRay.far = 1.2;
    const hit = this.backRay.intersectObjects(view.colliders, false)[0];
    return hit ? hit.distance - PHYSICS.ballRadius - 0.1 : Infinity;
  }

  /** The tee sign in the lobby: the room code and who is ready. */
  private lobbySign(): SignInfo | null {
    const room = this.game.room;
    if (!room) return null;
    const guests = room.players.filter((p) => p.id !== room.hostId);
    const byCode = this.game.net.kind === 'server' && !this.game.lanAddresses.length;
    return {
      badge: '⛳',
      name: byCode ? room.code : 'Practice Green',
      meta: byCode ? 'Room code' : this.game.lanAddresses.length ? 'Local network game' : 'Direct game',
      par: 0,
      strokes: 0,
      tiles: [
        ['PLAYERS', `${room.players.length}/${RULES.maxPlayers}`],
        ['READY', `${guests.filter((p) => p.ready).length}/${guests.length}`],
      ],
      tip:
        room.hostId === this.session.localPlayerId
          ? 'Knock about while friends join. Start when they are ready.'
          : 'Sink a putt to ready up!',
      warn: null,
    };
  }

  /** What the tee sign says about the loaded hole. */
  private signInfo(): SignInfo | null {
    const course = this.session.course;
    const idx = this.loadedHole;
    const hole = course.holes[idx];
    if (!hole) return null;
    if (this.practice) return this.lobbySign();
    const hs = this.lastScore?.hopper;
    const spec = hs?.stages[idx];
    const omen = spec?.omen ? OMENS[spec.omen] : null;
    const daily = this.session.mode === 'daily';
    return {
      badge: course.id === 'hopper' ? String(idx + 1) : daily ? '★' : String(idx + 1),
      name: hole.name,
      meta: hs
        ? `Planet Hopper · Sector ${(spec?.sector ?? 0) + 1} of 4`
        : daily
          ? 'Daily Challenge'
          : `${course.name} · Hole ${idx + 1} of ${course.holes.length}`,
      par: hole.par,
      strokes: this.lastScore?.strokesThisHole[this.session.myEntrant()] ?? 0,
      tip: hole.tip ? touchify(hole.tip) : null,
      warn: omen ? `${omen.name}: ${omen.desc}` : null,
    };
  }

  private onAction(a: HostAction): void {
    // Nothing to pause, score, rescue or photograph while waiting in the lobby.
    if (this.practice && !['overview', 'emote', 'chat', 'debug'].includes(a)) return;
    switch (a) {
      case 'hudStyle': {
        const s = this.game.settings;
        s.worldHud = !s.worldHud;
        this.game.applySettings();
        this.game.ui.toast(s.worldHud ? 'In-world HUD' : 'Classic HUD');
        break;
      }
      case 'overview':
        this.overviewOn = !this.overviewOn;
        this.rig.overview = this.overviewOn;
        break;
      case 'rescue':
        this.session.reposition();
        break;
      case 'pause':
        if (this.photo) this.exitPhoto();
        else if (this.replay) this.endReplay();
        else this.game.togglePause();
        break;
      case 'photo':
        if (this.photo) this.exitPhoto();
        else this.enterPhoto();
        break;
      case 'emote':
        this.hud.toggleWheel();
        break;
      case 'chat':
        this.hud.toggleChat();
        break;
      case 'scoreboard':
        this.hud.showFullBoard(true, this.session.score(), this.session.players());
        break;
      case 'scoreboardUp':
        this.hud.showFullBoard(false);
        break;
      case 'spectate':
        this.cycleSpectate(1);
        break;
      case 'debug':
        this.toggleDebug();
        break;
    }
  }

  /** Ball being watched once mine is in (null: the first one still playing). */
  private spectateId: string | null = null;
  /** Balls still playing the hole that I could watch, in a stable order. */
  private spectateCandidates(): string[] {
    const myId = this.session.myEntrant();
    return this.session
      .renderBalls()
      .filter((b) => b.id !== myId && b.phase !== 'holed' && !isTwin(b.id))
      .map((b) => b.id)
      .sort();
  }

  private cycleSpectate(dir: 1 | -1): void {
    const ids = this.spectateCandidates();
    if (ids.length < 2) return;
    const i = this.spectateId ? ids.indexOf(this.spectateId) : 0;
    this.spectateId = ids[(Math.max(0, i) + dir + ids.length) % ids.length];
  }

  // ------------------------------------------------------------------------------------------
  // Events -> feedback
  // ------------------------------------------------------------------------------------------

  private nameOf(entrantOrPlayer: string): string {
    if (entrantOrPlayer === 'team') return 'Team';
    return this.session.players().find((p) => p.id === entrantOrPlayer)?.name ?? 'Someone';
  }

  private roleIcon(playerId: string): string {
    const role = this.lastScore?.hopper?.roles[playerId];
    return role ? `${ROLES[role].icon} ` : '';
  }

  /** Bowling: pins down on each lane when the last ones fell. */
  private readonly lastPins = new Map<string, number>();

  /** Follow each ball's trick combo from the same events the match scores it from. */
  private trackTricks(ev: MatchEvent): void {
    if (this.practice || this.isRestStop() || !('entrant' in ev)) return;
    const mine = ev.entrant === this.session.myEntrant();
    if (ev.type === 'shot') {
      const from = this.balls.get(ev.entrant)?.pos.clone() ?? null;
      this.combos.set(ev.entrant, { combo: new Combo(), from, sunk: false });
      if (mine) this.hud.tricks.clear();
      return;
    }
    const shot = this.combos.get(ev.entrant);
    if (!shot) return;
    switch (ev.type) {
      case 'wall':
      case 'bumper':
      case 'land':
      case 'boost':
      case 'teleport':
      case 'lipout': {
        const trick = shot.combo.add(ev);
        if (trick && mine) this.hud.tricks.add(trick, shot.combo);
        break;
      }
      case 'sunk':
        shot.sunk = true;
        break;
      case 'water':
      case 'oob':
      case 'rest':
      case 'stuck':
        this.combos.delete(ev.entrant);
        if (mine) this.hud.tricks.drop();
        break;
      case 'entrantDone': {
        this.combos.delete(ev.entrant);
        // Picked up, given as a gimme or nothing fancy: no payday.
        if (!shot.sunk || ev.trick === 0) {
          if (mine) this.hud.tricks.drop();
          break;
        }
        const cup = this.session.course.holes[this.session.holeIndex].cup;
        const limit = this.session.score().hopper?.strokeLimit ?? ev.par + RULES.strokeLimitOverPar;
        const extra = shot.combo.finish(
          shot.from ? Math.hypot(shot.from.x - cup[0], shot.from.z - cup[2]) : 0,
          ev.strokes === 1 && ev.shots === 1,
          ev.strokes >= limit,
        );
        const score = ev.trick ?? shot.combo.score;
        if (score <= 0) break;
        if (mine) this.hud.tricks.cash(extra, shot.combo, score, ev.trick !== undefined);
        else if (trickTier(score) > 0)
          this.hud.feed(
            `${this.nameOf(ev.entrant)}: ${TRICK_WORDS[trickTier(score)]} trick shot, ${score} points`,
          );
        break;
      }
      default:
        break;
    }
  }

  private onMatchEvent(ev: MatchEvent): void {
    const mine = 'entrant' in ev && ev.entrant === this.session.myEntrant();
    const bv = 'entrant' in ev ? this.balls.get(ev.entrant) : undefined;
    const rm = this.game.settings.reducedMotion;
    this.trackTricks(ev);
    switch (ev.type) {
      case 'holeStart':
        if (!this.session.lab) this.card = null;
        if (this.session.lab) {
          // Same hole again: everything is already standing, so only tidy up.
          this.view?.restoreItems();
          this.myBallView()?.respawn();
          this.hud.hideTip();
        }
        this.loadHole();
        if (this.introHole !== this.loadedHole && !this.session.lab) this.startIntro(true);
        break;
      case 'shot':
        if (!mine) audio.putt(ev.power * 0.6, bv?.loadout.putter); // own shots already played instantly on input
        if (!mine) bv?.swing();
        break;
      case 'wall':
        audio.wall(ev.speed);
        bv?.impact(Math.min(1, ev.speed / 9));
        if (ev.speed > 7) this.rig.shake(0.04);
        if (bv)
          this.particles.burst(bv.pos, {
            count: Math.min(10, Math.round(ev.speed)),
            colors: ['#ffffff', '#fff3c4'],
            speed: 1.5,
            spread: 1,
            life: 0.35,
            size: 0.06,
            gravity: -2,
          });
        break;
      case 'card': {
        const by = ev.by ?? ev.entrant;
        if (by === this.session.localPlayerId) {
          if (CARDS[ev.card].when !== 'now') this.cardUsed = true;
          if (!this.session.lab) this.hand?.learned();
        } else this.hud.feed(`${this.nameOf(by)} played ${CARDS[ev.card].name}`);
        this.cardFx(ev.card, bv, mine);
        if (ev.card === 'ghost' || ev.card === 'heavy' || ev.card === 'sticky' || ev.card === 'skipper')
          this.dress(ev.entrant, ev.card);
        // (Both ends of a Swap light up, and nobody's ball rolls across the course to get there.)
        if (ev.card === 'swap' && ev.by) this.cardFx('swap', this.balls.get(ev.by), false);
        break;
      }
      case 'skip':
        audio.skip();
        bv?.impact(0.6);
        if (bv) {
          this.view?.splash(bv.pos);
          this.particles.burst(bv.pos, {
            count: 22,
            colors: ['#ffffff', '#bfe9ff', '#7cc8f0'],
            speed: 2.6,
            spread: 0.6,
            up: 1.6,
            life: 0.55,
            size: 0.08,
          });
        }
        if (mine) this.hud.message('Skipped it!', 'good', 1100);
        break;
      case 'pin': {
        const down = 10 - ev.left;
        const more = down - (this.lastPins.get(ev.entrant) ?? 0);
        this.lastPins.set(ev.entrant, down);
        audio.pins(Math.max(1, more));
        if (mine) {
          this.rig.shake(Math.min(0.24, 0.05 + more * 0.025));
          if (!rm && more > 2) this.slowmo = 0.45;
        }
        if (bv)
          this.particles.burst(bv.pos.clone().setY(bv.pos.y + 0.2), {
            count: 8 + more * 4,
            colors: ['#ffffff', '#ffe08a', '#ff6b5a'],
            speed: 3.2,
            spread: 0.9,
            up: 1.4,
            life: 0.6,
            size: 0.08,
          });
        break;
      }
      case 'half': {
        audio.cup();
        // The ball that is left carries the player's name now: keep each drawn ball where it is.
        const twin = this.balls.get(`${ev.entrant}${TWIN_MARK}1`);
        const now = this.session.renderBalls().find((b) => b.id === ev.entrant);
        if (bv && twin && now) {
          const at = v3(now.pos);
          if (twin.pos.distanceTo(at) < bv.pos.distanceTo(at)) {
            this.balls.set(twin.id, bv);
            this.balls.set(bv.id, twin);
          }
        }
        this.particles.burst(v3(this.session.course.holes[this.loadedHole].cup).setY(bv?.pos.y ?? 0), {
          count: 26,
          colors: ['#ffffff', '#ffe08a', '#7ee07a'],
          speed: 2.4,
          spread: 0.4,
          up: 1.6,
          life: 0.7,
          size: 0.09,
        });
        if (mine) this.hud.message('One in, one to go!', 'good', 1700);
        else this.hud.feed(`${this.nameOf(ev.entrant)}: one in, one to go`);
        break;
      }
      case 'rest': {
        // Bowling: the first roll is over. Watch the pins fall before going back to the tee.
        if (!this.session.course.holes[this.loadedHole]?.pins || !bv) break;
        const down = this.pinsDown(ev.entrant);
        if (mine) {
          this.hazardHold = { pos: bv.pos.clone(), until: performance.now() + 900 };
          if (down < 10 && this.pinsBefore === 0 && !this.session.score().done[ev.entrant])
            this.hud.message(
              down ? `${down} down, ${10 - down} to go` : 'Gutter ball!',
              down ? 'good' : 'bad',
              1600,
            );
          this.pinsBefore = down;
        }
        bv.respawn();
        break;
      }
      case 'land':
        audio.land(ev.speed);
        bv?.impact(Math.min(1, ev.speed / 6));
        if (bv)
          this.particles.burst(bv.pos.clone().setY(bv.pos.y - PHYSICS.ballRadius), {
            count: 8,
            colors: ['#d7ccc8'],
            speed: 1,
            spread: 0.2,
            life: 0.5,
            size: 0.08,
          });
        break;
      case 'bumper':
        audio.bumper();
        this.view?.pulseBumper(ev.obstacle);
        bv?.impact(1);
        this.rig.shake(0.1);
        if (bv)
          this.particles.burst(bv.pos, {
            count: 16,
            colors: ['#ff4f8b', '#fff176'],
            speed: 3,
            spread: 1,
            life: 0.4,
            size: 0.08,
          });
        break;
      case 'boost':
        audio.boost();
        if (bv) this.view?.pulseSpring(bv.pos);
        if (bv)
          this.particles.burst(bv.pos, {
            count: 14,
            colors: ['#ff9f1c', '#ffe066'],
            speed: 2,
            spread: 0.5,
            life: 0.5,
            size: 0.09,
          });
        break;
      case 'teleport':
        audio.teleport();
        if (bv)
          this.particles.burst(bv.pos, {
            count: 24,
            colors: ['#7c4dff', '#00e5ff', '#ffffff'],
            speed: 2.5,
            spread: 1,
            life: 0.6,
            size: 0.1,
            gravity: 0,
          });
        break;
      case 'water':
      case 'oob': {
        if (ev.type === 'water') audio.splash();
        else audio.poof();
        if (ev.type === 'water' && bv) this.view?.splash(bv.pos);
        if (bv)
          this.particles.burst(bv.pos, {
            count: 26,
            colors: ev.type === 'water' ? ['#4fc3f7', '#ffffff', '#81d4fa'] : ['#bdbdbd', '#ffffff'],
            speed: 3,
            spread: 0.4,
            up: 2,
            life: 0.7,
            size: 0.1,
          });
        if (mine) this.hud.message(ev.type === 'water' ? 'Splash! +1' : 'Out of bounds! +1', 'bad');
        // The camera lingers on the splash for a beat, then glides back to the ball's reset spot
        // (it used to whip straight across the course), and the ball pops back in.
        if (mine && bv) this.hazardHold = { pos: bv.pos.clone(), until: performance.now() + 650 };
        if (bv) bv.respawn();
        else
          this.hud.feed(
            `${this.nameOf(ev.entrant)} ${ev.type === 'water' ? 'went for a swim' : 'flew out of bounds'} (+1)`,
          );
        break;
      }
      case 'lipout':
        audio.lipOut();
        if (mine) this.hud.message('Lip out!', 'bad', 1000);
        break;
      case 'sunk':
        audio.cup();
        if (this.waiting && bv) this.waiting.jump(bv.pos.clone().setY(bv.pos.y + 0.12));
        if (this.view?.boss) this.bossSunk(ev.entrant);
        if (bv)
          this.particles.burst(v3(this.session.course.holes[this.session.holeIndex].cup).setY(bv.pos.y), {
            count: 12,
            colors: ['#ffffff', '#c8e6c9'],
            speed: 1.5,
            spread: 0.3,
            life: 0.5,
            size: 0.08,
          });
        break;
      case 'lock': {
        const boss = this.view?.boss;
        if (!boss) break;
        const total = this.locksOn().length;
        audio.lockBreak(total - ev.left - 1);
        audio.roar(this.session.course.holes[this.loadedHole].boss!.figure, 0.75);
        if (!ev.left) audio.cupOpens();
        this.rig.shake(0.2);
        const log = this.session.broken();
        const hit = log.find((b) => b.lock === ev.lock);
        const at = boss.lockPos(ev.lock, log, hit ? hit.tick * DT : this.session.obstacleTime());
        this.particles.burst(at.setY(at.y + 0.4), {
          count: 46,
          colors: [boss.colour, '#ffe08a', '#ffffff'],
          speed: 4.4,
          spread: 1,
          up: 1.5,
          life: 0.8,
          size: 0.1,
          gravity: -6,
        });
        if (!ev.left) {
          const cup = v3(this.session.course.holes[this.loadedHole].cup);
          window.setTimeout(
            () =>
              this.particles.burst(cup.setY(cup.y + 0.2), {
                count: 60,
                colors: [boss.colour, '#ffffff', '#ffe08a'],
                speed: 4,
                spread: 0.4,
                up: 3,
                life: 1.1,
                size: 0.1,
              }),
            250,
          );
        }
        break;
      }
      case 'swat':
        audio.bumper();
        bv?.impact(1);
        this.rig.shake(mine ? 0.18 : 0.06);
        if (mine) this.hud.message('Swatted!', 'bad', 1000);
        if (bv)
          this.particles.burst(bv.pos, {
            count: 18,
            colors: [this.view?.boss?.colour ?? '#ff4f8b', '#ffffff'],
            speed: 3.2,
            spread: 1,
            life: 0.45,
            size: 0.08,
          });
        break;
      case 'note':
        this.hud.note(ev.text, ev.tone);
        this.hud.feed(ev.text);
        if (ev.tone === 'epic') audio.fanfare(false);
        break;
      case 'hopper':
        break;
      case 'entrantDone': {
        if (this.isRestStop()) break;
        const ace = ev.strokes === 1;
        // (Bowling: the note says strike, spare or how many are left.)
        const pins = !!this.session.course.holes[this.loadedHole]?.pins;
        if (bv && !rm) bv.celebrate();
        const cup = v3(this.session.course.holes[this.session.holeIndex].cup);
        if (ace) this.holeInOneFx(cup, bv?.loadout.hio ?? 'hio.confetti');
        else if (ev.strokes <= ev.par)
          this.particles.burst(cup.clone().setY(cup.y + 0.3), {
            count: 40,
            colors: ['#ffeb3b', '#ff4081', '#40c4ff', '#69f0ae'],
            speed: 3.5,
            spread: 0.35,
            up: 2,
            life: 1.2,
            size: 0.1,
            gravity: -5,
          });
        // v1.12: a real ace (one putt struck, straight in) gets a replay once the cheering's done.
        if (mine && ace && !pins && ev.shots === 1 && this.recorder.usable && !this.session.lab) {
          this.recorder.stop();
          this.replaySoon(this.recorder.frames, ev.entrant, 'Hole in one!', 1300);
        }
        if (mine || this.session.mode === 'relay') {
          const name = scoreName(ev.strokes, ev.par);
          if (!pins) this.hud.message(name, ace ? 'epic' : ev.strokes <= ev.par ? 'good' : 'info', 2200);
          if (ace) audio.fanfare(true);
          else if (ev.strokes < ev.par) audio.fanfare(false);
          else if (ev.strokes - ev.par >= 3) audio.sad();
        } else {
          this.hud.feed(`${this.nameOf(ev.entrant)}: ${scoreName(ev.strokes, ev.par)}`);
        }
        break;
      }
      case 'strokeLimit':
        if (mine) this.hud.message('Stroke limit — ball picked up', 'bad', 2000);
        break;
      case 'rescueOffered':
        if (mine) this.hud.showTip('Stuck? Press R (or ⛑ Rescue) for a free reposition.');
        break;
      case 'collect':
        break;
      case 'collected': {
        const pos = this.view?.collect(ev.item);
        if (ev.kind === 'case') {
          // v1.11 hidden case: the run's note ("… found! Everyone gets one") tells every player.
          audio.pickup('golden');
          this.rig.shake(0.1);
          const def = CASES[caseOfItem(ev.item) ?? 'meadow'];
          if (pos)
            this.particles.burst(pos, {
              count: 46,
              colors: [def.color, def.color2, '#ffe08a', '#ffffff'],
              speed: 3.4,
              spread: 1.2,
              life: 0.9,
              size: 0.1,
              gravity: -2.5,
            });
          break;
        }
        audio.pickup(ev.kind);
        this.hud.collect(ev.kind);
        if (pos) {
          const colors =
            ev.kind === 'coin'
              ? ['#ffd23f', '#fff59d']
              : ev.kind === 'gem'
                ? ['#2ee6d6', '#b2fff8', '#ffffff']
                : ev.kind === 'golden'
                  ? ['#ffc400', '#ffffff', '#fff59d']
                  : ['#8e5cf7', '#ffd23f'];
          this.particles.burst(pos, {
            count: ev.kind === 'coin' ? 10 : 30,
            colors,
            speed: ev.kind === 'coin' ? 1.8 : 3,
            spread: 1,
            life: 0.6,
            size: 0.08,
            gravity: -3,
          });
        }
        if (ev.kind !== 'coin') {
          const label = { gem: 'Gem found! 💎', golden: 'GOLDEN BALL! 🏆', crate: 'Mystery crate! 🎁' }[
            ev.kind
          ];
          this.hud.message(label, 'epic', 1800);
          if (ev.kind === 'golden') this.rig.shake(0.12);
        }
        break;
      }
      case 'turn': {
        const myTurn = ev.player === this.session.localPlayerId;
        this.hud.turn(myTurn ? 'Your turn!' : `${this.nameOf(ev.player)}'s turn`, myTurn);
        if (myTurn) audio.turn();
        break;
      }
      case 'holeComplete':
        this.holeEndShown = true;
        this.hud.hideTurn();
        this.hud.holeSummary(
          this.session.score(),
          this.session.myEntrant(),
          this.session.players(),
          this.canAdvance(),
        );
        break;
      case 'courseComplete':
        break;
      default:
        break;
    }
    if (ev.type !== 'wall' && ev.type !== 'land') this.refreshScore();
  }

  /** A Planet Hopper rest stop (the run's skeleton is fixed and hole i is stage i). */
  private isRestStop(index = this.loadedHole): boolean {
    return this.session.course.id === 'hopper' && skeletonAt(index).kind === 'rest';
  }

  /** The rest-stop stall: its sign, and the shop opening when your ball is parked at it. */
  private updateShopStall(hs: HopperState): void {
    const rest = hs.stages[hs.stage]?.kind === 'rest' && this.isRestStop() && hs.result === 'running';
    const mat = new THREE.Vector3(REST_SHOP[0] + 0.85, 0.5, REST_SHOP[2]);
    this.hud.label(
      'shop',
      '🛒 Putt here to shop',
      rest && !hs.choice && !this.atStall ? mat : null,
      this.renderer.camera,
      'name-label crate-label',
    );
    const me = this.myBallView();
    const parked =
      !!rest &&
      !hs.choice &&
      !!me &&
      this.myLastPhase === 'rest' &&
      atRestShop([me.pos.x, me.pos.y, me.pos.z]);
    if (parked === this.atStall) return;
    this.atStall = parked;
    // Opens once on arriving (closing it keeps it closed) and shuts when you putt away.
    this.hud.hopper?.toggleShop(parked);
  }

  private updateHand(phase: string | undefined): void {
    const run = this.session.run();
    const cards = this.session.hand();
    const rolling = phase === 'moving' || phase === 'sinking';
    // A card that has been spent goes back in the hand, so the next putt starts without one.
    if (run && this.card && !rolling && this.cardUsed) this.card = null;
    if (!rolling) this.cardUsed &&= !this.session.canShoot();
    if (this.card && !cards.some((c) => c.card === this.card)) this.card = null;
    const nameFor = (id: string) => (id === this.session.localPlayerId ? 'You' : this.nameOf(id));
    // While everyone is choosing the next hole the hand is out of the way.
    this.hand!.root.classList.toggle('away', !!run?.choice);
    this.hand!.update({
      cards,
      picked: this.card,
      bend: Math.round(this.bend * 20) / 20,
      rolling,
      done: phase === 'holed',
      used: this.cardUsed,
      sparks: run ? (run.sparks[this.session.localPlayerId] ?? 0) : null,
      most: run ? sparksFor(run.stages[run.stage]?.kind ?? 'hole') : 1,
      blocked: run ? cards.map((c) => c.card).filter((c) => this.blocked(c)) : [],
      targets: this.targets(this.card).map((id) => ({ id, name: nameFor(id) })),
      target: this.pickedTarget(),
    });
  }

  /** Rest stop crate labels and the wind gauge (Planet Hopper). */
  private updateHopperWorld(): void {
    const hs = this.session.score().hopper;
    const hopper = this.hud.hopper;
    if (!hs || !hopper) return;
    const spec = hs.stages[hs.stage];
    const hole = this.session.course.holes[this.loadedHole];
    const items = this.session.activeItems();
    if (spec?.kind === 'rest' && spec.crates && hole)
      spec.crates.forEach((rw: RewardId, i) => {
        const alive = hole.collectibles.some(
          (c) => c.kind === 'crate' && items.has(c.id) && c.id.endsWith(`:rest${i}:${rw}`),
        );
        const p = REST_CRATES[i];
        this.hud.label(
          `crate:${i}`,
          `${REWARDS[rw].icon} ${REWARDS[rw].name}`,
          alive && !hs.choice ? new THREE.Vector3(p[0], 1.1, p[2]) : null,
          this.renderer.camera,
          'name-label crate-label',
        );
      });
    this.updateShopStall(hs);
    const w = hole?.wind ?? [0, 0];
    const m = Math.hypot(w[0], w[1]);
    if (m > 0.01) {
      // Project the wind direction onto the screen: compare it with the camera's facing.
      const cam = this.renderer.camera;
      const fwd = new THREE.Vector3();
      cam.getWorldDirection(fwd);
      const camYaw = Math.atan2(fwd.z, fwd.x);
      const windYaw = Math.atan2(w[1], w[0]);
      hopper.setWind(windYaw - camYaw - Math.PI / 2, m);
    } else hopper.setWind(null);
  }

  private canAdvance(): boolean {
    if (this.session.kind === 'local') return true;
    return !!this.session.players().find((p) => p.id === this.session.localPlayerId)?.isHost;
  }

  private holeInOneFx(at: THREE.Vector3, fx: string): void {
    this.rig.shake(0.2);
    const p = this.particles;
    const up = at.clone().setY(at.y + 0.3);
    switch (fx) {
      case 'hio.fireworks':
        for (let i = 0; i < 5; i++)
          setTimeout(() => {
            const c = ['#ff5252', '#ffeb3b', '#40c4ff', '#69f0ae', '#e040fb'][i];
            p.burst(
              up
                .clone()
                .add(
                  new THREE.Vector3(
                    (Math.random() - 0.5) * 3,
                    2.5 + Math.random() * 1.5,
                    (Math.random() - 0.5) * 3,
                  ),
                ),
              { count: 60, colors: [c, '#ffffff'], speed: 4, spread: 1, life: 1.2, size: 0.1, gravity: -2 },
            );
          }, i * 220);
        break;
      case 'hio.hearts':
        p.burst(up, {
          count: 70,
          colors: ['#ff4081', '#ff80ab', '#f50057'],
          speed: 3,
          spread: 0.4,
          up: 3,
          life: 1.6,
          size: 0.16,
          gravity: -1,
        });
        break;
      case 'hio.stars':
        p.burst(up, {
          count: 90,
          colors: ['#ffd740', '#ffffff', '#fff59d'],
          speed: 6,
          spread: 1,
          life: 1.0,
          size: 0.1,
          gravity: 0,
          drag: 3,
        });
        break;
      case 'hio.petals':
        // A burst of blossom, then a slow fall of petals from above.
        for (let i = 0; i < 4; i++)
          setTimeout(
            () =>
              p.burst(up.clone().setY(up.y + (i ? 1.6 + i * 0.4 : 0)), {
                count: i ? 45 : 90,
                colors: ['#ffc1d9', '#ff9cc4', '#ffffff', '#ff7fb2'],
                speed: i ? 1.8 : 4,
                spread: 1,
                up: i ? 0 : 2,
                life: 2.6,
                size: 0.12,
                gravity: -0.9,
                drag: 1.6,
              }),
            i * 260,
          );
        break;
      case 'hio.bubbles':
        p.burst(up, {
          count: 60,
          colors: ['#80d8ff', '#e1f5fe', '#b3e5fc'],
          speed: 1.5,
          spread: 0.5,
          up: 1,
          life: 2.5,
          size: 0.2,
          gravity: 1.2,
        });
        break;
      default:
        p.burst(up, {
          count: 140,
          colors: ['#ff5252', '#ffeb3b', '#40c4ff', '#69f0ae', '#e040fb', '#ffffff'],
          speed: 5,
          spread: 0.35,
          up: 3,
          life: 1.8,
          size: 0.11,
          gravity: -4,
        });
    }
  }

  // ------------------------------------------------------------------------------------------
  // Frame
  // ------------------------------------------------------------------------------------------

  update(dt: number): void {
    this.controls.enabled = !this.game.paused && !this.lobbyBusy();
    if (this.practice) this.frameBesidePanel();
    this.controls.update(dt);
    // Solo games freeze while paused; online games keep running for everyone else.
    // Solo games also hold still for photo mode and while an ace replay is coming up or playing
    // (otherwise the next hole would load underneath it).
    const frozen =
      (this.game.paused || !!this.photo || !!this.replay || this.replayPending) &&
      this.session.kind === 'local';
    if (!frozen) this.session.update(dt);
    if (this.session.holeIndex !== this.loadedHole) this.loadHole();
    const view = this.view;
    if (!view) return;

    const rm = this.game.settings.reducedMotion;
    const balls = this.session.renderBalls();
    const myId = this.session.myEntrant();
    const positions: THREE.Vector3[] = [];
    const seen = new Set<string>();
    for (const b of balls) {
      seen.add(b.id);
      const bv = this.ensureBallView(b.id);
      const pos = v3(b.pos);
      // (The cup of Bring the Cup doesn't sink into the green: the ball comes to it.)
      if (this.waiting && (b.phase === 'sinking' || b.phase === 'holed'))
        pos.y = this.session.course.holes[this.loadedHole].cup[1] + PHYSICS.ballRadius;
      const dressed = this.dressed.get(b.id);
      if (dressed !== undefined) {
        if (b.phase === 'moving') this.dressed.set(b.id, true);
        else if (dressed) {
          bv.wear(null);
          this.dressed.delete(b.id);
        }
      }
      if (this.practice && !rm) pos.y += dropHeight((performance.now() - this.born.get(b.id)!) / 1000);
      // (During a replay the ball is out there, not in the cup.)
      bv.visibleBall = !this.photo?.state.hideBalls && !(this.replay && this.replayOf === b.id);
      bv.update(pos, v3(b.vel), dt, b.phase === 'holed', rm);
      if (b.phase !== 'holed') positions.push(pos);
      if (b.id === myId) {
        // A new putt: my ball just left rest. Record its path for a possible ace replay.
        if (b.phase === 'moving' && this.myLastPhase === 'rest') this.recorder.start(performance.now(), pos);
        if (b.phase !== 'rest') this.recorder.sample(performance.now(), pos);
        this.myLastPhase = b.phase;
      }
      if (view.boss && !isTwin(b.id)) {
        let s = this.bossShots.get(b.id);
        if (!s) this.bossShots.set(b.id, (s = { rec: new ShotRecorder(), phase: 'rest' }));
        if (b.phase === 'moving' && s.phase === 'rest') s.rec.start(performance.now(), pos);
        if (b.phase !== 'rest') s.rec.sample(performance.now(), pos);
        s.phase = b.phase;
      }
      // labels for other players' balls
      if (b.id !== myId && b.id !== 'team' && !isTwin(b.id))
        this.hud.label(
          `n:${b.id}`,
          this.practice
            ? `${b.id === this.game.room?.hostId ? '👑 ' : ''}${this.nameOf(b.id)}${this.roomPlayer(b.id)?.ready ? ' ✓' : ''}`
            : this.game.settings.worldHud
              ? `${this.roleIcon(b.id)}${this.nameOf(b.id)} · ${this.lastScore?.strokesThisHole[b.id] ?? 0}`
              : `${this.roleIcon(b.id)}${this.nameOf(b.id)}`,
          b.phase === 'holed' ? null : pos.clone().setY(pos.y + 0.45),
          this.renderer.camera,
        );
    }
    for (const [id, bv] of this.balls)
      if (!seen.has(id)) {
        // A Split's side ball pops when it is lost, or when another one counts.
        if (isTwin(id))
          this.particles.burst(bv.pos, {
            count: 12,
            colors: ['#ffe07a', '#ffffff'],
            speed: 1.8,
            life: 0.4,
            size: 0.08,
          });
        bv.dispose();
        this.balls.delete(id);
        this.born.delete(id); // rejoining drops in again
        this.hud.removeLabel(`n:${id}`);
      }
    // Emote bubbles above the emoting player's ball
    const now = performance.now();
    for (const [pid, e] of this.emoteTimers) {
      const entrant = this.session.mode === 'relay' ? 'team' : pid;
      const bv = this.balls.get(entrant);
      if (now > e.until || !bv) {
        this.hud.label(`e:${pid}`, '', null, this.renderer.camera);
        if (now > e.until) this.emoteTimers.delete(pid);
        continue;
      }
      this.hud.label(
        `e:${pid}`,
        e.emote,
        bv.pos.clone().setY(bv.pos.y + 0.75),
        this.renderer.camera,
        'emote-bubble',
      );
    }

    this.renderer.pressGrass(frozen ? 0 : dt, balls);
    const t = this.session.obstacleTime();
    // The practice green is part of the new lobby, whichever HUD style is picked for play.
    const world = this.game.settings.worldHud || this.practice;
    view.setWorldHud(world);
    this.hud.setWorld(world, !!view.sign);
    const info = view.sign && this.signInfo();
    if (info) view.sign!.set(info);
    view.broken = this.session.broken();
    if (this.session.course.holes[this.loadedHole]?.pins) this.updatePins(view);
    this.waiting?.update(dt, rm);
    view.bossLook = this.intro?.onBoss ? this.rig.camera.position : null;
    view.update(t, dt, positions);
    if (view.boss) this.updateBoss(view);
    this.particles.update(dt);
    this.view?.syncItems(this.session.activeItems());

    // Camera follows my ball, or the first unfinished ball when I'm done (spectate).
    const me = balls.find((b) => b.id === myId);
    let focus: THREE.Vector3;
    if (this.hazardHold && performance.now() < this.hazardHold.until) focus = this.hazardHold.pos;
    else if (me && (me.phase !== 'holed' || this.practice)) focus = v3(me.pos);
    else {
      // Spectating: the chosen player (F / the arrows on the bar switch), else the first one.
      const ids = this.spectateCandidates();
      if (!this.spectateId || !ids.includes(this.spectateId)) this.spectateId = ids[0] ?? null;
      const other = balls.find((b) => b.id === this.spectateId) ?? balls.find((b) => b.phase !== 'holed');
      focus = other
        ? v3(other.pos)
        : this.fallbackFocus.copy(v3(this.session.course.holes[this.loadedHole].cup));
    }
    // Bowling: stop short of the pins and watch them go, rather than diving in among them.
    const pins = this.session.course.holes[this.loadedHole].pins;
    if (pins && !this.intro)
      focus = focus
        .clone()
        .setX(Math.min(focus.x, pins[0][0] - 1.6))
        .setY(PHYSICS.ballRadius);
    const watching =
      !this.practice && !(me && me.phase !== 'holed') && this.spectateId && this.session.mode !== 'relay';
    this.hud.setSpectate(
      watching && !this.intro ? this.nameOf(this.spectateId!) : null,
      this.spectateCandidates().length > 1,
    );
    this.rig.update(dt, focus);
    this.renderer.focus = focus;
    view.wind?.update(dt, focus, rm);
    if (this.intro) {
      // The rig has just placed the gameplay camera; the intro blends the flyover into it.
      // Paused: the flyover waits where it is.
      this.intro.update(
        this.game.paused ? 0 : this.introStep(dt),
        this.rig.camera,
        this.rig.camera.position.clone(),
        this.rig.lookPoint,
      );
      if (this.intro.done) this.endIntro();
    }
    if (this.replay) {
      this.replay.update(this.game.paused ? 0 : dt, this.rig.camera, rm);
      if (this.replay.done) this.endReplay();
    }
    // Anything between the camera and the ball fades so you can always see your shot (during
    // the flyover: whatever hides the spot being shown).
    if (!this.intro?.onBoss)
      view.updateOcclusion(
        this.rig.camera.position,
        this.intro && this.intro.blend < 0.5 ? this.intro.look : focus,
        dt,
      );

    // Slow-mo on a final putt approaching the cup (local only).
    const shut =
      (view.boss && this.locksOn().some(Boolean)) || !!this.session.course.holes[this.loadedHole].pins;
    if (this.session.kind === 'local' && !rm && me && me.phase === 'moving' && !shut) {
      const cup = this.session.course.holes[this.loadedHole].cup;
      const d = Math.hypot(me.pos[0] - cup[0], me.pos[2] - cup[2]);
      const sp = Math.hypot(me.vel[0], me.vel[2]);
      const toward = (cup[0] - me.pos[0]) * me.vel[0] + (cup[2] - me.pos[2]) * me.vel[2] > 0;
      if (d < 1.1 && d > 0.25 && sp < PHYSICS.sinkSpeed * 1.1 && sp > 0.6 && toward) this.slowmo = 0.5;
    }
    this.slowmo = Math.max(0, this.slowmo - dt);
    this.session.timeScale = this.slowmo > 0 ? 0.4 : 1;

    // Aim visuals
    const landing = this.practice && performance.now() - (this.born.get(myId) ?? 0) < DROP_SECONDS * 1000;
    const canShoot =
      this.session.canShoot() &&
      !this.game.paused &&
      !this.replay &&
      !this.photo &&
      !landing &&
      !this.lobbyBusy();
    const myView = this.myBallView();
    if (canShoot && myView) {
      const power = this.controls.aiming ? this.controls.power : 0;
      const path = this.predictPath(myView.pos, power);
      const play = path && this.playWithPutt();
      const sides = play && play.card === 'split' ? splitAngles(play.level) : [];
      // Two Balls: the same putt from where the other one lies.
      const mate = this.balls.get(`${myId}${TWIN_MARK}1`);
      const other = path && mate ? this.predictPath(mate.pos, power) : null;
      this.aim.show(
        myView.pos,
        this.controls.aimAngle,
        power,
        path,
        [...sides.map((a) => this.predictPath(myView.pos, power, a)!), ...(other ? [other] : [])],
        !path || !play || play.card !== 'lob' ? 'no' : this.predictor?.endsLost(path) ? 'lost' : 'yes',
      );
      myView.showPutter(
        true,
        this.controls.aimAngle,
        this.controls.aiming ? this.controls.power : 0,
        this.roomBehind(myView.pos, this.controls.aimAngle, view),
      );
    } else {
      if (myView && this.card === 'gust' && !this.cardUsed && me?.phase === 'moving' && !this.blocked('gust'))
        this.aim.showWind(myView.pos, this.rig.yaw);
      else this.aim.hide();
      myView?.showPutter(false);
    }
    if (this.hand) this.updateHand(me?.phase);
    this.hud.setMeter(!world && this.controls.aiming && canShoot, this.controls.power);
    if (canShoot && !this.lastCanShoot) this.lastScore = this.session.score();
    const hole = this.session.course.holes[this.loadedHole];
    // In the lobby it only appears for the power: idle, it would cover the neighbouring balls.
    const tagged = !this.practice || this.controls.aiming;
    if (world && canShoot && myView && !this.intro && hole && tagged) {
      this.ballTag.update(
        {
          ball: myView.pos,
          power: this.controls.aiming ? this.controls.power : null,
          strokes: this.lastScore?.strokesThisHole[myId] ?? 0,
          limit: hole.pins
            ? ROLLS_EACH
            : this.practice
              ? 0
              : this.lastScore?.hopper?.strokeLimit || hole.par + RULES.strokeLimitOverPar,
          par: hole.par,
          wind: hole.wind ?? [0, 0],
        },
        this.rig.camera,
      );
    } else this.ballTag.hide();
    if (canShoot && !this.lastCanShoot && this.session.mode !== 'relay') this.refreshScore();
    this.lastCanShoot = canShoot;

    this.updateHopperWorld();
    this.updateDebug(dt, balls);
  }

  /** Bowling: the lane of whoever I'm watching, and its pins at the top of the screen. */
  private updatePins(view: CourseView): void {
    const me = this.session.myEntrant();
    const who = this.lastPhaseDone && this.spectateId ? this.spectateId : me;
    view.pinFalls = this.session.pins(who);
    const down = Array.from({ length: 10 }, () => false);
    for (const f of view.pinFalls) down[f.pin] = true;
    const s = this.lastScore;
    const rolled = s?.done[who] ? ROLLS_EACH : (s?.strokesThisHole[who] ?? 0);
    const rolling = this.myLastPhase === 'moving' && who === me;
    this.hud.setPins(this.intro ? null : down, rolled + (rolling ? 0 : 1), ROLLS_EACH);
  }

  /** The boss's roar as the intro finds it, the thump of what it brings down, and its locks. */
  private updateBoss(view: CourseView): void {
    const boss = view.boss!;
    if (this.intro && !this.bossRoared && this.intro.elapsed > 0.75) {
      this.bossRoared = true;
      if (!this.intro.skipped) {
        boss.roar();
        audio.roar(this.session.course.holes[this.loadedHole].boss!.figure);
        this.rig.shake(0.2);
      }
    }
    if (!this.intro) {
      const ear = this.myBallView()?.pos ?? this.fallbackFocus;
      for (const s of view.slams) {
        const near = THREE.MathUtils.clamp(1.15 - s.at.distanceTo(ear) / 9, 0, 1);
        audio.slam(s.look, near);
        if (near > 0.6 && s.look !== 'shoji') this.rig.shake((near - 0.6) * 0.16);
      }
    }
    this.hud.updateBoss(this.locksOn(), this.bossBeaten);
  }

  // ------------------------------------------------------------------------------------------
  // Debug overlay (` key): FPS, physics/net stats, colliders, teleport, reload
  // ------------------------------------------------------------------------------------------

  private toggleDebug(): void {
    if (this.debugEl) {
      this.debugEl.remove();
      this.debugEl = null;
      this.teleportMode = false;
      return;
    }
    const stats = h('pre', { class: 'dbg-stats' });
    this.debugEl = h(
      'div',
      { class: 'debug panel' },
      h('div', { class: 'dbg-title' }, 'Debug'),
      stats,
      h(
        'label',
        {},
        h('input', {
          type: 'checkbox',
          checked: this.debugColliders,
          onchange: (e: Event) => {
            this.debugColliders = (e.target as HTMLInputElement).checked;
            this.view?.toggleColliderDebug(this.debugColliders);
          },
        }),
        ' Show colliders',
      ),
      h(
        'label',
        {},
        h('input', {
          type: 'checkbox',
          onchange: (e: Event) => (this.teleportMode = (e.target as HTMLInputElement).checked),
        }),
        ' Click to teleport ball',
      ),
      h('button', { class: 'btn small', onclick: () => this.reloadHole() }, 'Reload hole'),
    );
    this.game.ui.hudLayer.append(this.debugEl);
  }

  private reloadHole(): void {
    this.loadedHole = -1;
    this.loadHole();
  }

  private readonly onDebugClick = (e: PointerEvent): void => {
    if (!this.teleportMode || !this.view) return;
    const r = this.renderer.gl.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
      this.renderer.camera,
    );
    const hit = ray
      .intersectObject(this.view.root, true)
      .find(
        (x) =>
          x.face &&
          x.face.normal.clone().transformDirection(x.object.matrixWorld).y > 0.6 &&
          !(x.object instanceof THREE.InstancedMesh),
      );
    if (hit) {
      this.session.debugTeleport([hit.point.x, hit.point.y + PHYSICS.ballRadius + 0.02, hit.point.z]);
      e.stopPropagation();
    }
  };

  private updateDebug(dt: number, balls: ReturnType<Session['renderBalls']>): void {
    this.fpsAcc.frames++;
    this.fpsAcc.t += dt;
    if (this.fpsAcc.t >= 0.5) {
      this.fpsAcc.fps = Math.round(this.fpsAcc.frames / this.fpsAcc.t);
      this.fpsAcc.frames = 0;
      this.fpsAcc.t = 0;
      this.game.ui.setFps(this.game.settings.showFps ? this.fpsAcc.fps : null);
      const net = this.game.net;
      this.game.ui.setPing(
        pingReadout(this.game.settings.showPing, this.session.kind === 'remote', net.status, net.rtt),
      );
      // The Tab board shows everyone's ping: keep it live while it is open.
      if (this.hud.fullBoardOpen) this.hud.showFullBoard(true, this.session.score(), this.session.players());
    }
    if (!this.debugEl) return;
    const me = balls.find((b) => b.id === this.session.myEntrant());
    const info = this.renderer.gl.info;
    const lines = [
      `fps ${this.fpsAcc.fps}  draw calls ${info.render.calls}  tris ${info.render.triangles}`,
      `geometries ${info.memory.geometries}  textures ${info.memory.textures}`,
      me
        ? `ball ${me.pos.map((v) => v.toFixed(2)).join(', ')}  |v| ${Math.hypot(...me.vel).toFixed(2)}  ${me.phase}`
        : 'ball -',
      `obstacle t ${this.session.obstacleTime().toFixed(2)}s  timeScale ${this.session.timeScale}`,
      ...Object.entries(this.session.netStats()).map(([k, v]) => `${k}: ${v}`),
    ];
    (this.debugEl.querySelector('.dbg-stats') as HTMLElement).textContent = lines.join('\n');
  }

  /** Graphics quality changed: swap the scenery for the new tier now, not on the next hole. */
  refreshGraphics(): void {
    const tier = TIERS[this.renderer.quality];
    this.view?.rebuildScenery(tier.decor, tier.grass, tier.detail);
    if (this.view) this.renderer.bakeGround(this.view.root, this.view.bounds.min, this.view.bounds.max);
    this.particles.scale = this.renderer.quality === 'low' ? 0.5 : 1;
  }

  // ------------------------------------------------------------------------------------------
  // v1.12 hole-in-one replay
  // ------------------------------------------------------------------------------------------

  /** The last ball in on a boss hole: the boss goes down, and the winning putt is shown again. */
  private bossSunk(entrant: string): void {
    const boss = this.view?.boss;
    if (!boss || this.bossBeaten) return;
    const left = this.session.renderBalls().filter((b) => b.phase !== 'holed' && !isTwin(b.id));
    if (left.some((b) => b.id !== entrant && b.phase !== 'sinking')) return;
    this.bossBeaten = true;
    boss.defeat();
    const { figure, pos } = this.session.course.holes[this.loadedHole].boss!;
    audio.bossDown(figure);
    this.rig.shake(0.3);
    for (let i = 0; i < 5; i++)
      window.setTimeout(
        () => {
          if (this.view?.boss !== boss) return;
          this.rig.shake(0.14);
          this.particles.burst(
            v3(pos).add(new THREE.Vector3(Math.sin(i * 2.4) * 1.3, 1 + i * 0.45, Math.cos(i * 2.4) * 1.3)),
            {
              count: 34,
              colors: [boss.colour, '#ffffff', '#ffe08a'],
              speed: 3.6,
              spread: 1,
              up: 1,
              life: 0.9,
              size: 0.13,
            },
          );
        },
        350 + i * 190,
      );
    const shot = this.bossShots.get(entrant)?.rec;
    if (!shot?.usable || this.session.lab) return;
    shot.stop();
    // Only the end of a long putt.
    const end = shot.frames[shot.frames.length - 1].t;
    const from = Math.max(0, end - 4.2);
    const frames = shot.frames.filter((f) => f.t >= from).map((f) => ({ t: f.t - from, pos: f.pos }));
    this.replaySoon(frames, entrant, 'The winning putt', 2100);
  }

  private replaySoon(frames: ReplayFrame[], entrant: string, title: string, wait: number): void {
    const hole = this.loadedHole;
    clearTimeout(this.replayTimer);
    this.replayPending = true;
    this.replayTimer = window.setTimeout(() => {
      this.replayPending = false;
      if (this.loadedHole === hole) this.startReplay(frames, entrant, title);
    }, wait);
  }

  private startReplay(frames: ReplayFrame[], entrant: string, title: string): void {
    const who = this.balls.get(entrant);
    if (this.replay || this.photo || !who || frames.length < 8) return;
    const cup = v3(this.session.course.holes[this.loadedHole].cup);
    this.replayOf = entrant;
    this.replay = new ReplayPlayer(this.renderer.scene, frames, cup, who.loadout);
    this.hud.root.classList.add('in-replay');
    this.replayEl = h(
      'div',
      { class: 'replay-banner' },
      h('div', { class: 'rb-tag' }, '● REPLAY'),
      h('div', { class: 'rb-title' }, title),
      h('div', { class: 'rb-skip' }, 'Click or press any key to skip'),
    );
    this.game.ui.hudLayer.append(this.replayEl);
  }

  private endReplay(): void {
    clearTimeout(this.replayTimer);
    this.replayPending = false;
    if (!this.replay) return;
    this.replay.dispose();
    this.replay = null;
    this.replayEl?.remove();
    this.replayEl = null;
    this.hud.root.classList.remove('in-replay');
  }

  // ------------------------------------------------------------------------------------------
  // v1.12 photo mode
  // ------------------------------------------------------------------------------------------

  /** Hide the HUD, freeze a solo game and let the camera roam; Snap saves a picture. */
  enterPhoto(): void {
    if (this.photo) return;
    this.endIntro();
    this.endReplay();
    this.controls.cancelAim();
    const hole = this.session.course.holes[this.loadedHole];
    const state = {
      filter: 'none' as PhotoOptions['filter'],
      frame: true,
      hideBalls: false,
      caption: `${hole?.name ?? ''} · ${new Date().toLocaleDateString()}`,
    };
    const el = h(
      'div',
      { class: 'photo-layer' },
      photoBar({
        state,
        onChange: () => this.applyPhotoLook(),
        onSnap: () => void this.snapPhoto(),
        onExit: () => this.exitPhoto(),
      }),
    );
    this.photo = { el, state };
    this.hud.root.classList.add('photo-hidden');
    this.game.ui.hudLayer.append(el);
    this.applyPhotoLook();
  }

  private applyPhotoLook(): void {
    const css = PHOTO_FILTERS.find((f) => f.id === this.photo?.state.filter)?.css ?? 'none';
    this.renderer.gl.domElement.style.filter = this.photo && css !== 'none' ? css : '';
  }

  exitPhoto(): void {
    if (!this.photo) return;
    this.photo.el.remove();
    this.photo = null;
    this.hud.root.classList.remove('photo-hidden');
    this.applyPhotoLook();
  }

  private async snapPhoto(): Promise<void> {
    if (!this.photo) return;
    // Render a fresh frame and copy it out straight away, while the drawing buffer holds it.
    this.renderer.render(0);
    const pic = composePhoto(this.renderer.gl.domElement, this.photo.state);
    const flash = h('div', { class: 'photo-flash' });
    this.game.ui.hudLayer.append(flash);
    setTimeout(() => flash.remove(), 600);
    audio.ui('buy');
    try {
      const how = await savePhoto(pic);
      this.game.ui.toast(how === 'shared' ? 'Photo ready to share!' : '📸 Photo saved', 'good');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.game.ui.toast('Could not save the photo', 'bad');
    }
  }

  dispose(): void {
    this.turnOver(false, true);
    this.waiting?.dispose();
    this.endReplay();
    this.exitPhoto();
    this.unsub.forEach((u) => u());
    this.renderer.gl.domElement.removeEventListener('pointerdown', this.onDebugClick);
    window.removeEventListener('keydown', this.onIntroKey, true);
    window.removeEventListener('pointerdown', this.onIntroTap, true);
    clearTimeout(this.introCardTimer);
    this.controls.dispose();
    this.view?.dispose();
    this.predictor?.dispose();
    this.predictor = null;
    for (const b of this.balls.values()) b.dispose();
    this.balls.clear();
    this.aim.root.removeFromParent();
    this.ballTag.dispose();
    if (this.practice) this.renderer.camera.clearViewOffset();
    this.particles.points.removeFromParent();
    this.particles.points.geometry.dispose();
    (this.particles.points.material as THREE.Material).dispose();
    this.hand?.dispose();
    this.hud.dispose();
    // The FPS / ping readouts belong to the game screen.
    this.game.ui.setFps(null);
    this.game.ui.setPing(null);
    this.debugEl?.remove();
    this.session.dispose();
  }
}
