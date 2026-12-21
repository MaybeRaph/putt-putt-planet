import {
  ROOM_CODE,
  RULES,
  COURSES,
  dailyCourse,
  dailyOn,
  dailyShare,
  dailyStorm,
  clampStorm,
  stormOpen,
  STORMS,
  type DailyBoard,
  type DailyRun,
  type RoomState,
  dateKey,
  WORLD_GATES,
  MODE_INFO,
  COSMETIC_BY_ID,
  achievementName,
  ACHIEVEMENTS,
  BOSS_NAMES,
  BOSS_WORLDS,
  COSMETICS,
  SLOT_LABELS,
  SABER_COLORS,
  saberColor,
  saberHilt,
  saberBlade,
  saberFinish,
  SABER_HILTS,
  SABER_BLADES,
  SABER_FINISHES,
  type SaberColor,
  isOwned,
  type Cosmetic,
  type CosmeticSlot,
  starsTotal,
  worldUnlocked,
  xpToNext,
  type Course,
  type Grant,
  type Profile,
  type ScoreState,
  SKELETON,
  TRINKETS,
  TRINKET_IDS,
  UPGRADES,
  UPGRADE_IDS,
  OMENS,
  dustBalance,
  upgradeRank,
  CASES,
  RARITY_INFO,
  isCaseId,
  POWERUPS,
  activeCombos,
  type PowerupId,
  CARDS,
  ROLES,
  isRole,
  type CardId,
  type RoleId,
  prestigeReached,
} from '@ppp/shared';
import { bannerClass, bannerCrest, bannerTitle } from './prestigeBanner';
import { WORLD_LABEL, comboChip, heartsEl, trinketChip } from './HopperHud';
import { roleChip, rolePicker } from './rolePicker';
import { boardPanel } from './boardPanel';
import { hasBoard } from '../net/worldBoard';
import { dailyReceipt, dailyRunCard, stormPicker } from './runWeather';
import { awardsEl } from './awards';
import { deliverFile } from './deliverFile';
import {
  MAX_SAVE_BYTES,
  compareSaves,
  exportSave,
  mergeSaves,
  parseSave,
  sameProgress,
  saveFileName,
} from '../progression/saveFile';
import type { Game } from '../core/Game';
import type { SessionPlayer } from '../core/Session';
import { ACTION_LABELS, DEFAULT_KEYS, HUD_SCALE, keyLabel, type Action } from '../core/settings';
import { h, clear, tweenNumber, relScore } from './dom';
import { scorecard } from './Hud';
import { audio } from '../audio/Audio';
import { LockerPreview } from './LockerPreview';
import { MenuHero } from './MenuHero';
import { Podium } from './Podium';
import { standings } from './standings';
import type { PlaceId } from './menuPlaces';
import { WorldMap, type WorldInfo } from './WorldMap';
import type { LocalHost } from '../net/LocalHost';
import { roomsUrl } from '../net/rendezvous';
import { LINK_QUIET_MS } from '../net/NetClient';
import { casesScreen, casesToOpen, skinSwatch } from './cases';
import { APP_VERSION } from '../version';
import { keycap, promptBar, setActiveTab, stagger, topBar, walletItem, type TabSpec } from './shell';
import { icon } from './icons';
import { ISLAND_DETAIL } from '../rendering/FloatingIsland';

const WORLD_EMOJI: Record<string, string> = {
  meadow: '🌻',
  candy: '🍭',
  frozen: '❄️',
  clockwork: '⚙️',
  space: '🪐',
  sakura: '🌸',
  lagoon: '🏝️',
  temple: '🏯',
};

/** All menu screens. Each method renders one screen into the UI root. */
const FINISH_SWATCH = { Silver: '#c9d3df', Gold: '#e3b04b', Black: '#2f313b', Copper: '#c47a4b' };

export class Screens {
  constructor(private readonly game: Game) {}

  private get p() {
    return this.game.profile.profile;
  }

  /** The shared top bar: back, title, optional category tabs, wallet and player card. */
  private header(
    title: string,
    back?: () => void,
    tabs?: { tabs: TabSpec[]; tab: string; onTab: (id: string) => void },
  ): HTMLElement {
    return topBar({ title, back, ...tabs, right: this.profileChip() });
  }

  profileChip(): HTMLElement {
    const p = this.p;
    const need = xpToNext(p.level);
    return h(
      'div',
      { class: 'player-chip' },
      h(
        'div',
        { class: 'wallet' },
        walletItem('coin', p.coins, 'Coins: picked up on the courses, spent in the Locker'),
        walletItem(
          'dust',
          dustBalance(p.hopper),
          'Stardust: earned on Planet Hopper runs, spent in the Clubhouse and on case keys',
        ),
        walletItem('star', starsTotal(p), 'Stars earned on the courses'),
      ),
      h(
        'div',
        { class: 'pcard', title: `Level ${p.level} · ${p.xp}/${need} XP` },
        h(
          'div',
          { class: 'pcard-lvl', style: `--xp:${Math.round((p.xp / need) * 100)}` },
          h('span', {}, String(p.level)),
        ),
        h(
          'div',
          { class: 'pcard-body' },
          h('div', { class: 'pcard-name' }, p.name),
          h('div', { class: 'pcard-sub' }, `${p.xp} / ${need} XP`),
        ),
      ),
    );
  }

  /** v1.11 Cases: cases found on Planet Hopper holes, opened with stardust keys. */
  cases(back: () => void = () => this.mainMenu()): void {
    casesScreen(this.game, (t, b) => this.header(t, b), back);
  }

  // ------------------------------------------------------------------------------------------

  mainMenu(): void {
    const g = this.game;
    // The island is the menu: your ball in the middle, and a place for everywhere you can go.
    const p = this.p;
    const hero = new MenuHero(
      {
        cases: casesToOpen(g),
        dailyWaiting: !(p.daily.date === dateKey() && p.daily.best !== null),
        trophies: COURSES.filter((c) => p.stars[c.id]?.[0]).length,
      },
      ISLAND_DETAIL[g.settings.quality],
    );
    hero.reducedMotion = g.settings.reducedMotion;
    hero.setLoadout(g.profile.loadout());
    hero.onPoke = () => audio.emote();
    const places: Record<PlaceId, () => void> = {
      play: () => this.courseSelect(),
      friends: () => this.multiplayer(),
      rocket: () => this.clubhouse(),
      mailbox: () => this.daily(),
      capsules: () => this.cases(),
      shed: () => this.locker(),
      shelf: () => this.collection(),
    };
    hero.onOpen = (id) => places[id]();
    const el = h(
      'div',
      { class: 'screen main-menu', 'data-nav': 'own' },
      h(
        'div',
        { class: 'mm-top' },
        h(
          'div',
          { class: 'logo', 'aria-label': 'Putt-Putt Planet' },
          h('span', { class: 'l1' }, 'Putt-Putt'),
          h('span', { class: 'l2' }, 'Planet'),
        ),
        h(
          'div',
          { class: 'mm-corner' },
          this.profileChip(),
          h(
            'button',
            {
              class: 'btn mm-settings',
              title: 'Settings',
              'aria-label': 'Settings',
              onclick: () => this.settings(() => this.mainMenu()),
            },
            '⚙️',
          ),
        ),
      ),
      h(
        'div',
        { class: 'mm-hero' },
        h('div', { class: 'hero-glow' }),
        hero.canvas,
        ...hero.tags,
        h(
          'button',
          {
            class: `hero-plate ${bannerClass(prestigeReached(p.hopper))}`,
            title: bannerTitle(prestigeReached(p.hopper)) || 'Your profile',
            onclick: () => this.profileScreen(),
          },
          bannerCrest(prestigeReached(p.hopper)),
          h('b', {}, p.name),
          h('span', {}, `Level ${p.level}`),
          h('i', {}, '🏅 Profile'),
        ),
      ),
      h(
        'div',
        { class: 'menu-foot' },
        h('div', { class: 'version-tag', title: 'Game version' }, `v${APP_VERSION}`),
        h(
          'div',
          { class: 'footer-hint' },
          matchMedia('(pointer: coarse)').matches
            ? 'Drag back from the ball to putt · drag elsewhere to look around · pinch to zoom'
            : 'Drag back from the ball to putt · Space to charge · right-click cancels · right-drag to orbit · T overview',
        ),
        // Desktop app only: a browser tab can't close itself, and iOS apps don't quit themselves.
        window.pppNative?.quit
          ? h(
              'button',
              {
                class: 'btn small quit-desktop',
                title: 'Close the game',
                onclick: () => void window.pppNative?.quit?.(),
              },
              '⏻ Quit to desktop',
            )
          : null,
      ),
    );
    g.ui.showScreen(el);
    // After showScreen: it runs the previous screen's leave hooks (see locker()).
    g.ui.onLeave(() => hero.dispose());
  }

  /** Play Solo: an overworld map of the worlds and their holes. */
  courseSelect(onPick?: (c: Course) => void, title = 'Choose a world'): void {
    const g = this.game;
    const p = this.p;
    const worlds: WorldInfo[] = COURSES.map((c) => {
      const gate = WORLD_GATES[c.world];
      return {
        course: c,
        unlocked: worldUnlocked(p, c.world),
        stars: p.stars[c.id] ?? [false, false, false],
        emoji: WORLD_EMOJI[c.world] ?? '⛳',
        gate: `Lv ${gate.level} or ${gate.stars} ★`,
      };
    });
    // Start on the first world still to finish (else the last one you can play).
    let sel = worlds.findIndex((w) => w.unlocked && !w.stars[0]);
    if (sel < 0) sel = Math.max(0, worlds.map((w) => w.unlocked).lastIndexOf(true));
    const card = h('div', { class: 'map-card' });
    const play = (i: number) => {
      const w = worlds[i];
      if (!w.unlocked) {
        audio.ui('error');
        const gate = WORLD_GATES[w.course.world];
        return g.ui.toast(
          `Reach level ${gate.level} or earn ${gate.stars} ⭐ to unlock ${w.course.name}`,
          'bad',
        );
      }
      if (onPick) onPick(w.course);
      else g.startLocal(w.course);
    };
    const pick = (i: number) => {
      if (i < 0 || i >= worlds.length) return;
      sel = i;
      map.select(i);
      renderCard();
    };
    const renderCard = () => {
      const w = worlds[sel];
      const c = w.course;
      const par = c.holes.reduce((a, x) => a + x.par, 0);
      const gate = WORLD_GATES[c.world];
      clear(card);
      card.className = `map-card card2 ${w.unlocked ? '' : 'locked'}`;
      card.style.setProperty('--world', c.theme.floorA);
      card.append(
        h('div', { class: 'mc-badge' }, w.unlocked ? w.emoji : icon('lock', 36)),
        h(
          'div',
          { class: 'mc-info' },
          h('div', { class: 'mc-kicker' }, `World ${sel + 1} of ${worlds.length}`),
          h('h3', {}, c.name),
          h('div', { class: 'mc-desc' }, c.description),
          h(
            'div',
            { class: 'mc-meta' },
            h('span', {}, icon('flag', 15), `${c.holes.length} holes`),
            h('span', {}, icon('club', 15), `Par ${par}`),
            p.best[c.id] ? h('span', {}, icon('trophy', 15), `Best ${p.best[c.id]}`) : null,
          ),
          w.unlocked
            ? h(
                'div',
                { class: 'mc-stars' },
                ...['Complete', 'Par or better', 'All gems & golden ball'].map((label, j) =>
                  h('span', { class: w.stars[j] ? 'on' : '' }, icon('star', 22), label),
                ),
              )
            : h(
                'div',
                { class: 'mc-lock' },
                icon('lock', 16),
                `Reach level ${gate.level} or earn ${gate.stars} stars to unlock`,
              ),
        ),
        h(
          'div',
          { class: 'mc-go' },
          h(
            'div',
            { class: 'mc-arrows' },
            h(
              'button',
              {
                class: 'btn small',
                'aria-label': 'Previous world',
                disabled: sel === 0,
                onclick: () => pick(sel - 1),
              },
              icon('left', 20),
            ),
            h(
              'button',
              {
                class: 'btn small',
                'aria-label': 'Next world',
                disabled: sel === worlds.length - 1,
                onclick: () => pick(sel + 1),
              },
              icon('right', 20),
            ),
          ),
          h(
            'button',
            { class: 'btn primary big mc-play', disabled: !w.unlocked, onclick: () => play(sel) },
            w.unlocked ? [icon('play', 22), 'Play', keycap('select')] : [icon('lock', 20), 'Locked'],
          ),
        ),
      );
    };
    const ball = COSMETIC_BY_ID.get(g.profile.loadout().ball);
    const map = new WorldMap({
      worlds,
      selected: sel,
      ballColor: ball?.color ?? '#ffffff',
      onSelect: (i) => {
        if (i !== sel) audio.ui('hover');
        pick(i);
      },
      onActivate: play,
    });
    renderCard();
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') pick(sel + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') pick(sel - 1);
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) return play(sel);
      else return;
      e.preventDefault();
      map.reveal();
    };
    g.ui.showScreen(
      h(
        'div',
        { class: 'screen map-screen', 'data-nav': 'own' },
        this.header(title, () => this.mainMenu()),
        h('div', { class: 'map-wrap' }, map.el),
        card,
        promptBar([
          ['adjust', 'Choose world'],
          ['select', 'Play'],
          ['back', 'Back'],
        ]),
      ),
    );
    map.relayout();
    window.addEventListener('keydown', onKey);
    g.ui.onLeave(() => {
      map.dispose();
      window.removeEventListener('keydown', onKey);
    });
  }

  // ------------------------------------------------------------------------------------------
  // Multiplayer
  // ------------------------------------------------------------------------------------------

  /** @param joinNow a room code to join right away (invite links) */
  multiplayer(joinNow?: string): void {
    const g = this.game;
    if (g.room) return g.returnToLobby();
    if (roomsUrl()) return this.playByCode(joinNow);
    const code = h('input', {
      class: 'text code-input',
      maxlength: 6,
      placeholder: 'ABC123',
      autocapitalize: 'characters',
      spellcheck: false,
    });
    code.addEventListener('input', () => (code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
    const join = () =>
      code.value.length === 6
        ? void g.joinRoom(code.value)
        : g.ui.toast('Room codes have 6 characters', 'bad');
    code.addEventListener('keydown', (e) => e.key === 'Enter' && join());
    const lan = !!window.pppNative?.startLanServer;
    // One row per way in: icon, what it does, and its buttons.
    const option = (ic: string, title: string, text: string, ...actions: (HTMLElement | null)[]) =>
      h(
        'div',
        { class: 'mp2-opt' },
        h('div', { class: 'mp2-ico' }, icon(ic, 30)),
        h('div', { class: 'mp2-txt' }, h('b', {}, title), h('p', {}, text)),
        h('div', { class: 'mp2-act' }, ...actions),
      );
    g.ui.showScreen(
      h(
        'div',
        { class: 'screen mp2' },
        this.header('Play with Friends', () => this.mainMenu()),
        h(
          'div',
          { class: 'mp2-body' },
          h(
            'section',
            { class: 'mp2-col card2 direct' },
            h(
              'div',
              { class: 'mp2-head' },
              h('span', { class: 'mp2-tag' }, icon('link', 20), 'Direct'),
              h(
                'span',
                { class: 'mp2-sub' },
                'No server needed. Works across the internet and on the same Wi-Fi.',
              ),
            ),
            h(
              'div',
              { class: 'mp2-opts', 'data-stagger': '' },
              option(
                'home',
                'Host a direct game',
                'The game runs on your device. Send each friend an invite code (up to 5 friends), they send back a reply code.',
                h(
                  'button',
                  { class: 'btn primary big', 'data-autofocus': '', onclick: () => void g.hostDirect() },
                  'Host game',
                ),
              ),
              option(
                'mail',
                'Join with an invite code',
                'Paste the invite code your host sent you.',
                h('button', { class: 'btn big', onclick: () => this.joinDirect() }, 'Enter code'),
              ),
              option(
                'wifi',
                'Local network',
                lan
                  ? "Host on this computer's network, or join a host by its address."
                  : "Join a friend's desktop game by its network address.",
                lan ? h('button', { class: 'btn', onclick: () => void g.hostLan() }, 'Host') : null,
                h('button', { class: 'btn', onclick: () => this.joinAddress() }, 'Join by address'),
              ),
            ),
          ),
          h(
            'section',
            { class: 'mp2-col card2 online' },
            h(
              'div',
              { class: 'mp2-head' },
              h('span', { class: 'mp2-tag' }, icon('globe', 20), 'Online'),
              h('span', { class: 'mp2-sub' }, 'Uses the online game server.'),
            ),
            h(
              'div',
              { class: 'mp2-opts', 'data-stagger': '' },
              option(
                'plus',
                'Create a room',
                'Share the 6-letter code with up to 5 friends.',
                h('button', { class: 'btn big', onclick: () => void g.createRoom() }, 'Create room'),
              ),
              h(
                'div',
                { class: 'mp2-opt mp2-join' },
                h('div', { class: 'mp2-ico' }, icon('key', 30)),
                h(
                  'div',
                  { class: 'mp2-txt' },
                  h('b', {}, 'Join a room'),
                  h('p', {}, 'Enter the room code your friend gave you.'),
                ),
                h(
                  'div',
                  { class: 'mp2-code' },
                  code,
                  h('button', { class: 'btn primary big', onclick: join }, 'Join'),
                ),
              ),
            ),
          ),
        ),
        this.modeCards(),
        promptBar([
          ['move', 'Move'],
          ['select', 'Select'],
          ['back', 'Back'],
        ]),
      ),
    );
  }

  /** What you can play together, along the bottom of the Play with Friends screen. */
  private modeCards(): HTMLElement {
    const modeIcon = { relay: 'people', parallel: 'flag', versus: 'trophy', hopper: 'sparkle' };
    return h(
      'section',
      { class: 'mp2-modes' },
      h('h3', { class: 'mp2-modes-title' }, 'Game modes'),
      h(
        'div',
        { class: 'mp2-mode-row', 'data-stagger': '' },
        ...(['relay', 'parallel', 'versus', 'hopper'] as const).map((m) =>
          h(
            'div',
            { class: `mp2-mode m-${m}` },
            h('div', { class: 'mp2-mode-ico' }, icon(modeIcon[m], 26)),
            h('b', {}, MODE_INFO[m].label),
            h('p', {}, MODE_INFO[m].desc),
          ),
        ),
      ),
    );
  }

  /** Play with Friends when there is a room service: one code for the whole crew. */
  private playByCode(joinNow?: string): void {
    const g = this.game;
    const tidy = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const code = h('input', {
      class: 'text code-input',
      maxlength: 6,
      placeholder: 'ABC234',
      autocapitalize: 'characters',
      autocomplete: 'off',
      spellcheck: false,
      'aria-label': 'Room code',
      value: tidy(joinNow ?? g.lastCode).slice(0, 6),
    });
    const status = h('div', { class: 'mp2-status', role: 'status' });
    const go = h('button', { class: 'btn primary big' }, 'Join');
    /** Which try is on screen: an older one that ends late has nothing to say any more. */
    let current = 0;
    const idle = (trouble = '') => {
      current++;
      go.textContent = 'Join';
      code.disabled = false;
      clear(status);
      status.classList.toggle('bad', !!trouble);
      if (trouble) status.append(trouble);
    };
    const join = async () => {
      if (code.disabled) {
        // The button says Cancel now.
        g.cancelJoin();
        return idle();
      }
      if (code.value.length !== 6) return idle('Room codes have 6 letters and numbers.');
      if (!ROOM_CODE.test(code.value))
        return idle('Codes never have the letters I and O, or the numbers 1 and 0. Check it once more.');
      idle();
      const mine = current;
      code.disabled = true;
      go.textContent = 'Cancel';
      const text = h('span', {});
      status.append(h('div', { class: 'spinner small' }), text);
      try {
        await g.joinByCode(code.value, (s) => (text.textContent = s));
      } catch (e) {
        if (mine === current) idle((e as Error).message);
      }
    };
    code.addEventListener('input', () => (code.value = tidy(code.value)));
    code.addEventListener('keydown', (e) => e.key === 'Enter' && void join());
    go.onclick = () => void join();
    const lan = !!window.pppNative?.startLanServer;
    const band = (kind: string, ic: string, title: string, text: string, ...body: HTMLElement[]) =>
      h(
        'section',
        { class: `mp2-col card2 ${kind}` },
        h(
          'div',
          { class: 'mp2-head' },
          h('span', { class: 'mp2-tag' }, icon(ic, 20), title),
          h('span', { class: 'mp2-sub' }, text),
        ),
        h('div', { class: 'mp2-one' }, ...body),
      );
    g.ui.showScreen(
      h(
        'div',
        { class: 'screen mp2' },
        this.header('Play with Friends', () => this.mainMenu()),
        h(
          'div',
          { class: 'mp2-body' },
          band(
            'direct',
            'home',
            'Host',
            'Your game runs the room.',
            h('p', {}, 'You get one code. Up to 5 friends type it to join, even in the middle of a game.'),
            h(
              'button',
              { class: 'btn primary big', 'data-autofocus': '', onclick: () => void g.hostDirect() },
              'Host a game',
            ),
          ),
          band(
            'online',
            'key',
            'Join',
            'Type the code from your friend.',
            h('div', { class: 'mp2-code' }, code, go),
            status,
          ),
        ),
        h(
          'div',
          { class: 'mp2-other' },
          h('b', {}, 'Other ways:'),
          h('button', { class: 'btn small', onclick: () => this.joinDirect() }, 'Enter a long invite code'),
          lan
            ? h('button', { class: 'btn small', onclick: () => void g.hostLan() }, 'Host on this network')
            : null,
          h('button', { class: 'btn small', onclick: () => this.joinAddress() }, 'Join by address'),
        ),
        this.modeCards(),
        promptBar([
          ['move', 'Move'],
          ['select', 'Select'],
          ['back', 'Back'],
        ]),
      ),
    );
    g.ui.onLeave(() => g.cancelJoin());
    if (joinNow) void join();
  }

  private readonly copyRun = (run: DailyRun): void =>
    this.copyPlain(dailyShare(run), 'Copied! Paste it to your friends');

  /** Opens a day's world board, where this build can reach it. */
  private worldBoard(date: string, start: DailyBoard = 'solo'): (() => void) | undefined {
    if (!hasBoard()) return undefined;
    return () => {
      const hp = this.p.hopper;
      const runs = { solo: dailyOn(hp, date, 'solo'), crew: dailyOn(hp, date, 'crew') };
      this.game.ui.showOverlay(boardPanel(date, runs, () => this.game.ui.showOverlay(null), start));
    };
  }

  /** Put exactly this text on the clipboard. */
  private copyPlain(text: string, done: string): void {
    const native = window.pppNative?.copyText;
    void Promise.resolve(native ? native(text) : navigator.clipboard.writeText(text)).then(
      () => this.game.ui.toast(done, 'good'),
      () => this.game.ui.toast(text),
    );
  }

  /** The room code in big tiles. */
  private codeTiles(code: string): HTMLElement {
    return h(
      'div',
      { class: 'lb-tiles', 'aria-label': `Room code ${code}` },
      ...[...code].map((ch, i) => h('span', { style: `--i:${i}` }, ch)),
    );
  }

  private codePanelEl: HTMLElement | null = null;
  private codePanelHost: LocalHost | null = null;

  /**
   * Host of a direct game: the one code for everyone, whether it works right now, and the long
   * invite codes underneath for when it doesn't. (Kept across lobby refreshes.)
   */
  private codePanel(host: LocalHost): HTMLElement {
    const g = this.game;
    const desk = g.desk;
    if (!desk) return this.invitePanel(host);
    if (this.codePanelEl && this.codePanelHost === host) return this.codePanelEl;
    const say = h('div', { class: 'lb-status', role: 'status' });
    const joining = h('div', { class: 'lb-joining' });
    const copy = h(
      'button',
      { class: 'chip2 lb-copy', onclick: () => this.copyPlain(desk.code, 'Room code copied!') },
      'Copy code',
    );
    const more = h(
      'details',
      { class: 'lb-more' },
      h('summary', {}, 'Code not working? Use a long invite code'),
      this.invitePanel(host),
    );
    const render = () => {
      const open = desk.state === 'open';
      say.className = `lb-status ${desk.state}`;
      say.textContent = open
        ? 'Friends pick Play with Friends and type this code.'
        : desk.state === 'connecting'
          ? 'Getting the code ready…'
          : desk.state === 'offline'
            ? "New friends can't use the code right now. Trying again…"
            : "This code can't be used. Leave and host again.";
      const links = host.invites().filter((i) => i.byCode);
      const busy = links.filter((i) => i.state === 'waiting' || i.state === 'connecting').length;
      const failed = links.some((i) => i.state === 'failed');
      joining.textContent = busy
        ? busy > 1
          ? `${busy} friends are connecting…`
          : 'A friend is connecting…'
        : failed
          ? "A friend couldn't connect. A VPN on either side can be the cause."
          : '';
    };
    desk.onState = render;
    host.bus.on('invites', render);
    render();
    this.codePanelEl = h(
      'div',
      { class: 'lb-code card2' },
      h('div', { class: 'lb-label' }, 'Room code'),
      this.codeTiles(desk.code),
      say,
      joining,
      copy,
      more,
    );
    this.codePanelHost = host;
    return this.codePanelEl;
  }

  /** Copy + (on phones) share-sheet buttons for a code. */
  private codeBox(code: string, label: string): HTMLElement {
    const ta = h('textarea', { class: 'code-box', readonly: true, rows: 3, spellcheck: false }, code);
    ta.addEventListener('focus', () => ta.select());
    const copy = async () => {
      // Copy exactly the code text (no formatting): the desktop app uses the OS clipboard;
      // browsers copy the selected textarea, the same path as selecting it and pressing Cmd/Ctrl+C.
      const text = code.trim();
      try {
        if (window.pppNative?.copyText) await window.pppNative.copyText(text);
        else {
          ta.focus();
          ta.select();
          ta.setSelectionRange(0, ta.value.length);
          let ok = false;
          try {
            ok = document.execCommand('copy');
          } catch {
            ok = false;
          }
          if (!ok) {
            if (!navigator.clipboard) throw new Error('no clipboard');
            await navigator.clipboard.writeText(text);
          }
        }
        this.game.ui.toast('Copied!', 'good');
      } catch {
        ta.focus();
        ta.select();
        this.game.ui.toast('Press Ctrl/Cmd+C to copy');
      }
    };
    return h(
      'div',
      { class: 'code-wrap' },
      ta,
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn small primary', onclick: () => void copy() }, '📋 Copy'),
        typeof navigator.share === 'function'
          ? h(
              'button',
              {
                class: 'btn small',
                onclick: () =>
                  void navigator
                    .share({ title: 'Putt-Putt Planet', text: `${label}\n${code}` })
                    .catch(() => undefined),
              },
              '📤 Share',
            )
          : null,
      ),
    );
  }

  /** Guest flow for a direct game: paste invite -> send back reply -> wait for the host. */
  joinDirect(): void {
    const g = this.game;
    const input = h('textarea', { class: 'code-box', rows: 4, placeholder: 'PPP2…', spellcheck: false });
    const step2 = h('div', { class: 'join-step2' });
    const go = h('button', { class: 'btn primary big' }, 'Next ▶');
    go.onclick = async () => {
      go.setAttribute('disabled', '');
      go.textContent = 'Preparing…';
      try {
        const { reply, hostName, connected } = await g.joinDirect(input.value);
        clear(step2);
        step2.append(
          h('h3', {}, `Step 2 — send this reply code back to ${hostName}`),
          this.codeBox(reply, 'My Putt-Putt Planet reply code (paste it in your invite):'),
          h(
            'div',
            { class: 'waiting' },
            h('div', { class: 'spinner small' }),
            `Waiting for ${hostName} to paste your reply code… keep this screen open`,
          ),
        );
        go.textContent = 'Code ready';
        await connected;
      } catch (e) {
        go.removeAttribute('disabled');
        go.textContent = 'Next ▶';
        g.ui.toast((e as Error).message, 'bad', 5000);
      }
    };
    g.ui.showScreen(
      h(
        'div',
        { class: 'screen' },
        this.header('Join a direct game', () => this.multiplayer()),
        h(
          'div',
          { class: 'panel join-direct' },
          h('h3', {}, 'Step 1 — paste the invite code from your host'),
          input,
          go,
          step2,
        ),
        h(
          'p',
          { class: 'muted center small on-dark' },
          'Your devices connect directly to each other. If it fails on different networks, try the same Wi-Fi.',
        ),
      ),
    );
  }

  joinAddress(): void {
    const g = this.game;
    const addr = h('input', {
      class: 'text',
      placeholder: '192.168.1.20',
      spellcheck: false,
      value: localStorage.getItem('ppp.lastAddress') ?? '',
    });
    const code = h('input', {
      class: 'text code-input',
      maxlength: 6,
      placeholder: 'ABC123',
      autocapitalize: 'characters',
      spellcheck: false,
    });
    code.addEventListener('input', () => (code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
    const go = () => {
      if (!addr.value.trim() || code.value.length !== 6)
        return g.ui.toast('Enter the address and the 6-letter room code', 'bad');
      try {
        localStorage.setItem('ppp.lastAddress', addr.value.trim());
      } catch {
        /* ignore */
      }
      void g.joinAddress(addr.value, code.value);
    };
    g.ui.showScreen(
      h(
        'div',
        { class: 'screen' },
        this.header('Join by address', () => this.multiplayer()),
        h(
          'div',
          { class: 'panel join-direct' },
          h(
            'p',
            { class: 'muted' },
            "Your host's desktop game shows its address and room code in the lobby.",
          ),
          h('label', { class: 'setting' }, h('span', {}, 'Host address'), addr),
          h('label', { class: 'setting' }, h('span', {}, 'Room code'), code),
          h('button', { class: 'btn primary big', onclick: go }, 'Join ▶'),
        ),
      ),
    );
  }

  private invitePanelEl: HTMLElement | null = null;
  private invitePanelHost: LocalHost | null = null;

  /** Host-side invite manager for direct games (persistent across lobby refreshes). */
  private invitePanel(host: LocalHost): HTMLElement {
    if (this.invitePanelEl && this.invitePanelHost === host) return this.invitePanelEl;
    const g = this.game;
    const list = h('div', { class: 'invites' });
    const rows = new Map<number, HTMLElement>();
    const render = () => {
      for (const inv of host.invites()) {
        if (inv.byCode) continue; // typed the room code: see codePanel
        let row = rows.get(inv.id);
        if (!row) {
          row = h('div', { class: 'invite' });
          rows.set(inv.id, row);
          list.prepend(row);
        }
        if (row.dataset.state === inv.state && row.dataset.code === String(!!inv.code)) continue;
        row.dataset.state = inv.state;
        row.dataset.code = String(!!inv.code);
        clear(row);
        const title = h(
          'div',
          { class: 'invite-title' },
          `Invite #${inv.id}`,
          inv.name ? ` — ${inv.name}` : '',
        );
        if (inv.state === 'waiting') {
          const reply = h('textarea', {
            class: 'code-box',
            rows: 2,
            placeholder: "Paste your friend's reply code",
            spellcheck: false,
          });
          const ok = h('button', { class: 'btn small primary' }, 'Connect');
          ok.onclick = () =>
            host.acceptReply(inv.id, reply.value).catch((e: Error) => g.ui.toast(e.message, 'bad', 5000));
          row.append(
            title,
            h('div', { class: 'small muted' }, '1. Send this invite code to one friend:'),
            this.codeBox(
              inv.code,
              'Join my Putt-Putt Planet game! Open the game → Play with Friends → Enter invite code, and paste:',
            ),
            h('div', { class: 'small muted' }, '2. Paste the reply code they send back:'),
            h('div', { class: 'row' }, reply, ok),
          );
        } else if (inv.state === 'connecting')
          row.append(
            title,
            h(
              'div',
              { class: 'waiting' },
              h('div', { class: 'spinner small' }),
              'Connecting… (can take up to a minute)',
            ),
          );
        else if (inv.state === 'connected')
          row.append(title, h('div', { class: 'ok' }, `✓ Connected${inv.name ? `: ${inv.name}` : ''}`));
        else
          row.append(
            title,
            h(
              'div',
              { class: 'bad' },
              inv.state === 'failed'
                ? "Couldn't connect. Make sure your friend kept the join screen open, then create a new invite. Some networks (mobile hotspots, school/office Wi-Fi) block direct links."
                : 'Disconnected',
            ),
            h(
              'button',
              {
                class: 'btn small',
                onclick: () => {
                  host.cancelInvite(inv.id);
                  rows.get(inv.id)?.remove();
                  rows.delete(inv.id);
                },
              },
              'Remove',
            ),
          );
      }
    };
    host.bus.on('invites', render);
    const create = h('button', { class: 'btn primary' }, '➕ Create invite code');
    create.onclick = async () => {
      create.setAttribute('disabled', '');
      create.textContent = 'Creating…';
      try {
        await host.createInvite();
      } catch (e) {
        g.ui.toast((e as Error).message, 'bad');
      } finally {
        create.removeAttribute('disabled');
        create.textContent = '➕ Create invite code';
      }
    };
    this.invitePanelEl = h(
      'div',
      { class: 'panel invite-panel' },
      h('h3', {}, '🔗 Direct game — you are the host'),
      h(
        'p',
        { class: 'muted small' },
        'One invite code per friend. Keep this game open while you play: it is the server.',
      ),
      create,
      list,
    );
    this.invitePanelHost = host;
    return this.invitePanelEl;
  }

  /** True while a lobby sub-screen (the locker) is open: room updates must not replace it. */
  inLobbySub = false;

  /** What the lobby on screen was drawn from (everything except pings). */
  private lobbyKey = '';
  private lastReadyClick = 0;
  /** Ready state this guest asked for that the host hasn't confirmed yet (null: none pending). */
  private readyWant: boolean | null = null;
  private readyRetry = 0;

  /**
   * Guest: ask the host to (un)ready us, and keep asking until its room update says so. The
   * button flips at once; if the host never confirms (a lost message, a link that is up but not
   * delivering), say so instead of silently doing nothing.
   */
  private sendReady(ready: boolean): void {
    const g = this.game;
    this.readyWant = ready;
    clearTimeout(this.readyRetry);
    let tries = 0;
    const attempt = () => {
      if (!g.room || this.readyWant !== ready) return; // left the room, or changed their mind
      const cur = g.room.players.find((p) => p.id === g.profile.profile.id);
      if (cur?.ready === ready) {
        this.readyWant = null;
        return;
      }
      if (tries === 4) {
        this.readyWant = null;
        // When nothing at all is coming back from the host, the link warning says so already;
        // blaming the Ready would point at the wrong problem.
        if (g.net.silentMs < LINK_QUIET_MS)
          g.ui.toast(
            "The host isn't getting your Ready. Ask them to force start, or leave and join again",
            'bad',
            6000,
          );
        this.lobbyKey = ''; // redraw from the host's view of us
        if (g.state === 'lobby' && !this.inLobbySub) this.lobby();
        return;
      }
      tries++;
      console.info(`[lobby] ready -> ${ready} (try ${tries}, link ${g.net.status}, in room: ${!!cur})`);
      if (tries === 1 && g.net.status !== 'online')
        g.ui.toast('Not connected to the host — leave and join again', 'bad', 4000);
      g.net.send({ t: 'ready', ready });
      this.readyRetry = window.setTimeout(attempt, 1500);
    };
    attempt();
  }

  /** Host: start now, even though some players haven't readied up (they still play). */
  private confirmForceStart(): void {
    const g = this.game;
    const room = g.room;
    if (!room) return;
    const waiting = room.players
      .filter((p) => p.id !== room.hostId && p.connected && !p.ready)
      .map((p) => p.name);
    const close = () => g.ui.showOverlay(null);
    g.ui.showOverlay(
      h(
        'div',
        { class: 'modal notice' },
        h('h2', {}, 'Start without waiting?'),
        h(
          'p',
          { class: 'center muted' },
          waiting.length
            ? `${waiting.join(', ')} ${waiting.length === 1 ? "hasn't" : "haven't"} readied up yet. They'll still play.`
            : 'Everyone is ready.',
        ),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                close();
                g.net.send({ t: 'start', force: true });
              },
            },
            '⚡ Start now',
          ),
          h('button', { class: 'btn', onclick: close }, 'Cancel'),
        ),
      ),
    );
  }

  /** A message that stays until dismissed (e.g. "the host removed you"). */
  notice(title: string, text: string): void {
    const g = this.game;
    g.ui.showOverlay(
      h(
        'div',
        { class: 'modal notice' },
        h('h2', {}, title),
        h('p', { class: 'center' }, text),
        h('button', { class: 'btn primary', onclick: () => g.ui.showOverlay(null) }, 'OK'),
      ),
    );
  }

  /** Host only: ask before removing a player. `back` re-opens whatever was underneath. */
  private confirmKick(id: string, name: string, back?: () => void): void {
    const g = this.game;
    const close = () => (back ? back() : g.ui.showOverlay(null));
    g.ui.showOverlay(
      h(
        'div',
        { class: 'modal notice' },
        h('h2', {}, `Remove ${name}?`),
        h('p', { class: 'center muted' }, 'They will be disconnected from this game.'),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn danger',
              onclick: () => {
                g.net.send({ t: 'kick', id });
                close();
              },
            },
            '✕ Remove',
          ),
          h('button', { class: 'btn', onclick: close }, 'Cancel'),
        ),
      ),
    );
  }

  /** Pause menu (online host): the players, each with a Remove button. */
  private playersModal(): void {
    const g = this.game;
    const room = g.room;
    if (!room) return this.pause();
    const me = g.profile.profile.id;
    g.ui.showOverlay(
      h(
        'div',
        { class: 'modal' },
        h('h2', {}, 'Players'),
        ...room.players.map((p) =>
          h(
            'div',
            { class: 'kick-row' },
            h('span', {}, p.id === room.hostId ? '👑 ' : '', p.name, p.connected ? '' : ' (reconnecting…)'),
            p.id !== me
              ? h(
                  'button',
                  {
                    class: 'btn small danger',
                    onclick: () => this.confirmKick(p.id, p.name, () => this.playersModal()),
                  },
                  '✕ Remove',
                )
              : h('small', { class: 'muted' }, 'you'),
          ),
        ),
        h('button', { class: 'btn', onclick: () => this.pause() }, 'Back'),
      ),
    );
  }

  /**
   * Whether the pause menu offers Invite: in a friends' game with a free seat (late joiners can
   * jump in), but not the daily challenge, and not for a direct-game guest without a room code
   * (only its host invites).
   */
  private canInvite(): boolean {
    const g = this.game;
    const room = g.room;
    if (!room || !g.scene || room.mode === 'daily') return false;
    if (room.players.length >= RULES.maxPlayers) return false;
    return !!g.localHost || g.net.kind !== 'peer' || !!g.roomByCode;
  }

  /** Pause menu: the room code (or, hosting a direct game, invite codes) so a friend can join mid-game. */
  private inviteModal(): void {
    const g = this.game;
    const room = g.room;
    if (!room) return this.pause();
    const back = h('button', { class: 'btn', onclick: () => this.pause() }, 'Back');
    if (g.localHost)
      return g.ui.showOverlay(
        h(
          'div',
          { class: 'modal wide invite-modal' },
          h('h2', {}, 'Invite a friend'),
          this.codePanel(g.localHost),
          back,
        ),
      );
    const link = `${location.origin}${location.pathname}?join=${room.code}`;
    const copy = (text: string, done: string) =>
      void navigator.clipboard?.writeText(text).then(
        () => g.ui.toast(done, 'good'),
        () => g.ui.toast(text),
      );
    const lan = g.lanAddresses.length > 0;
    g.ui.showOverlay(
      h(
        'div',
        { class: 'modal invite-modal' },
        h('h2', {}, 'Invite a friend'),
        h(
          'p',
          { class: 'muted' },
          lan
            ? 'Your friend picks Play with Friends → Join by address, then types the address and this room code.'
            : 'Your friend picks Play with Friends and types this code. They jump straight into the game.',
        ),
        h(
          'div',
          { class: 'lb-code card2' },
          h('div', { class: 'lb-label' }, 'Room code'),
          h(
            'div',
            { class: 'lb-tiles', 'aria-label': `Room code ${room.code}` },
            ...[...room.code].map((ch, i) => h('span', { style: `--i:${i}` }, ch)),
          ),
          lan ? h('div', { class: 'lb-lan' }, 'Address: ', h('b', {}, g.lanAddresses.join('  or  '))) : null,
        ),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn primary',
              'data-autofocus': '',
              onclick: () => this.copyPlain(room.code, 'Room code copied!'),
            },
            'Copy code',
          ),
          lan || g.roomByCode
            ? null
            : h(
                'button',
                { class: 'btn', onclick: () => copy(link, 'Invite link copied!') },
                icon('link', 16),
                'Copy invite link',
              ),
        ),
        h('small', { class: 'muted' }, `${room.players.length}/${RULES.maxPlayers} players`),
        back,
      ),
    );
  }

  lobby(): void {
    const g = this.game;
    this.inLobbySub = false;
    const room = g.room;
    if (!room) return this.multiplayer();
    const me = g.profile.profile.id;
    const isHost = room.hostId === me;
    const meP = room.players.find((p) => p.id === me);
    if (this.readyWant !== null && meP?.ready === this.readyWant) this.readyWant = null;
    // Until the host confirms a Ready click, show what was asked for (it is retried meanwhile).
    const meReady = this.readyWant ?? !!meP?.ready;
    // With the practice green running behind it, the lobby is a panel down the side.
    const green = !!g.scene?.session.practice;
    // The host re-sends the room every few seconds (fresh pings). Rebuilding the whole screen each
    // time swallowed clicks that straddled a rebuild and closed open menus, so when nothing but
    // the pings changed, just update those in place.
    const key = JSON.stringify([
      { ...room, players: room.players.map((p) => ({ ...p, ping: 0 })) },
      me,
      g.net.kind,
      meReady,
      g.lanAddresses,
      !!g.localHost,
      !!g.desk,
      this.p.level,
      starsTotal(this.p),
      this.p.hopper.role,
      green,
    ]);
    const shown = g.ui.screenLayer.querySelector('.screen.lobby');
    if (shown && key === this.lobbyKey) {
      shown.querySelectorAll<HTMLElement>('.lp-ping').forEach((el, i) => {
        const p = room.players[i];
        if (p) el.textContent = p.connected ? `${p.ping} ms` : 'reconnecting…';
      });
      return;
    }
    this.lobbyKey = key;
    const course = COURSES.find((c) => c.id === room.courseId) ?? COURSES[0];
    const link = `${location.origin}${location.pathname}?join=${room.code}`;
    const players = h(
      'div',
      { class: 'lb-players' },
      ...room.players.map((p) => {
        const ball = COSMETIC_BY_ID.get(p.loadout.ball ?? '');
        const hat = COSMETIC_BY_ID.get(p.loadout.hat ?? '');
        const host = p.id === room.hostId;
        const ready = host || p.ready;
        return h(
          'div',
          {
            class: `lb-p ${p.connected ? '' : 'dc'} ${p.id === me ? 'me' : ''} ${ready ? 'ready' : ''} ${bannerClass(p.prestige)}`,
            title: bannerTitle(p.prestige) || null,
          },
          h(
            'div',
            { class: 'lb-ball' },
            ball ? skinSwatch(ball, 44) : h('i', { class: 'swatch big' }),
            host ? h('span', { class: 'lb-crown', title: 'Host' }, icon('crown', 14)) : null,
          ),
          h(
            'div',
            { class: 'lb-name' },
            h('span', { class: 'lb-title' }, h('b', {}, p.name), bannerCrest(p.prestige)),
            room.mode === 'hopper' && p.role
              ? roleChip(p.role)
              : h('small', {}, `Lv ${p.level}${hat && hat.id !== 'hat.none' ? ` · ${hat.name}` : ''}`),
          ),
          h(
            'span',
            { class: 'lb-ping' },
            icon('wifi', 13),
            h('span', { class: 'lp-ping' }, p.connected ? `${p.ping} ms` : 'reconnecting…'),
          ),
          h(
            'div',
            { class: `lb-ready ${ready ? 'on' : ''}` },
            host ? 'Host' : p.ready ? [icon('check', 14), 'Ready'] : 'Not ready',
          ),
          // Host only, and never on the host's own card.
          isHost && p.id !== me
            ? h(
                'button',
                {
                  class: 'lb-kick',
                  title: `Remove ${p.name} from the game`,
                  'aria-label': `Remove ${p.name}`,
                  onclick: () => this.confirmKick(p.id, p.name),
                },
                icon('close', 14),
              )
            : null,
        );
      }),
      ...Array.from({ length: RULES.maxPlayers - room.players.length }, () =>
        h(
          'div',
          { class: 'lb-p empty' },
          h('div', { class: 'lb-ball' }, icon('plus', 18)),
          h('span', {}, 'Waiting for a friend…'),
        ),
      ),
    );
    const hopper = room.mode === 'hopper';
    const MODE_ICON = { relay: 'refresh', parallel: 'people', versus: 'trophy', hopper: 'globe' } as const;
    const modeBtns = (['relay', 'parallel', 'versus', 'hopper'] as const).map((m) =>
      h(
        'button',
        {
          class: `lb-mode ${room.mode === m ? 'on' : ''}`,
          disabled: !isHost,
          title: MODE_INFO[m].desc,
          onclick: () => g.net.send({ t: 'configure', courseId: room.courseId, mode: m, chaos: room.chaos }),
        },
        h('span', { class: 'lb-mode-ic' }, icon(MODE_ICON[m], 20)),
        h('b', {}, MODE_INFO[m].label),
        h('small', {}, MODE_INFO[m].desc),
      ),
    );
    const courseSel = h(
      'select',
      {
        class: 'lb-select',
        disabled: !isHost,
        onchange: (e: Event) =>
          g.net.send({
            t: 'configure',
            courseId: (e.target as HTMLSelectElement).value,
            mode: room.mode as 'relay',
            chaos: room.chaos,
          }),
      },
      ...COURSES.map((c) =>
        h(
          'option',
          { value: c.id, selected: c.id === room.courseId, disabled: !worldUnlocked(this.p, c.world) },
          `${WORLD_EMOJI[c.world] ?? ''} ${c.name}${worldUnlocked(this.p, c.world) ? '' : ' 🔒'}`,
        ),
      ),
    );
    const chaos = h(
      'label',
      { class: `lb-switch ${!isHost || room.mode === 'relay' ? 'off' : ''}` },
      h(
        'span',
        { class: 'lb-switch-text' },
        icon('bounce', 18),
        h('span', {}, h('b', {}, 'Chaos mode'), h('small', {}, 'Balls bump into each other')),
      ),
      h('input', {
        type: 'checkbox',
        checked: room.chaos,
        disabled: !isHost || room.mode === 'relay',
        onchange: (e: Event) =>
          g.net.send({
            t: 'configure',
            courseId: room.courseId,
            mode: room.mode as 'relay',
            chaos: (e.target as HTMLInputElement).checked,
          }),
      }),
    );
    const dailySwitch = h(
      'label',
      { class: `lb-switch ${isHost ? '' : 'off'}` },
      h(
        'span',
        { class: 'lb-switch-text' },
        icon('clock', 18),
        h('span', {}, h('b', {}, 'Daily Run'), h('small', {}, 'Today’s planets, the same for every crew')),
      ),
      h('input', {
        type: 'checkbox',
        checked: !!room.dailyRun,
        disabled: !isHost,
        onchange: (e: Event) =>
          g.net.send({
            t: 'configure',
            courseId: room.courseId,
            mode: 'hopper',
            chaos: room.chaos,
            dailyRun: (e.target as HTMLInputElement).checked,
          }),
      }),
    );
    const allReady = room.players.every((p) => p.id === room.hostId || p.ready || !p.connected);
    const refresh = !!g.ui.screenLayer.querySelector('.screen.lobby');
    const copy = () =>
      void navigator.clipboard?.writeText(link).then(
        () => g.ui.toast('Invite link copied!', 'good'),
        () => g.ui.toast(link),
      );
    const readyLabel = (ready: boolean) =>
      ready ? [icon('close', 20), 'Not ready'] : [icon('check', 22), 'Ready!'];
    const par = course.holes.reduce((a, x) => a + x.par, 0);
    const dock = h(
      'div',
      {
        class: 'lobby-dock',
        // A focused button would also "click" on the next Space, which is the putt key.
        onclick: (e: Event) => (e.target as HTMLElement).closest('button')?.blur(),
      },
      this.header('Lobby', () => g.leaveOnline()),
      g.localHost
        ? this.codePanel(g.localHost)
        : h(
            'div',
            { class: 'lb-code card2' },
            h(
              'div',
              { class: 'lb-label' },
              g.lanAddresses.length
                ? 'Local network game'
                : g.net.kind === 'peer' && !g.roomByCode
                  ? 'Direct game'
                  : 'Room code',
            ),
            h(
              'div',
              { class: 'lb-tiles', 'aria-label': `Room code ${room.code}` },
              ...[...room.code].map((ch, i) => h('span', { style: `--i:${i}` }, ch)),
            ),
            g.lanAddresses.length
              ? h(
                  'div',
                  { class: 'lb-lan' },
                  'Friends choose "Join by address" and type ',
                  h('b', {}, g.lanAddresses.join('  or  ')),
                )
              : g.net.kind === 'peer'
                ? g.roomByCode
                  ? h('div', { class: 'lb-status' }, 'More friends can join with this code.')
                  : null
                : h(
                    'button',
                    { class: 'chip2 lb-copy', onclick: copy },
                    icon('link', 16),
                    'Copy invite link',
                  ),
          ),
      h(
        'div',
        { class: 'lb-sec' },
        h('h3', { class: 'lb-h' }, 'Players'),
        h('span', { class: 'lb-count' }, `${room.players.length}/${RULES.maxPlayers}`),
      ),
      players,
      hopper
        ? h(
            'div',
            { class: 'lb-config card2' },
            h('h3', { class: 'lb-h ink' }, 'Your role'),
            rolePicker(this.p.hopper.role, (r) => {
              this.pickRole(r);
              this.lobby();
            }),
          )
        : null,
      h(
        'div',
        { class: 'lb-config card2' },
        h(
          'div',
          { class: 'lb-config-head' },
          h('h3', { class: 'lb-h ink' }, 'Game settings'),
          isHost ? null : h('span', { class: 'lb-note' }, icon('lock', 13), 'Host decides'),
        ),
        hopper
          ? null
          : h('label', { class: 'lb-course' }, h('span', {}, icon('flag', 16), 'Course'), courseSel),
        h('div', { class: 'lb-modes' }, ...modeBtns),
        chaos,
        hopper ? dailySwitch : null,
        hopper ? this.lobbyWeather(room, isHost) : null,
        h(
          'div',
          { class: 'lb-info' },
          hopper && room.dailyRun
            ? 'Today’s run: the same planets, doors and cards for every crew · no upgrades or keepsakes · one lap · your first try counts'
            : hopper
              ? `${SKELETON.length} procedurally generated stages across 4 planets · shared hearts · the host's Clubhouse upgrades and keepsake apply · prestige to go round again`
              : [
                  h('span', {}, icon('flag', 14), `${course.holes.length} holes`),
                  h('span', {}, icon('target', 14), `Par ${par}`),
                ],
        ),
      ),
      // Pinned to the bottom of the window: on short windows (laptops with display scaling) the
      // Ready button used to sit below the fold, where a guest could miss it entirely.
      h(
        'div',
        { class: 'lb-actions' },
        green && !isHost && !meReady
          ? h('div', { class: 'lobby-hint' }, 'Sink a putt on the green to ready up, or:')
          : null,
        isHost
          ? [
              h(
                'button',
                {
                  class: 'btn primary big lb-go',
                  disabled: !allReady,
                  onclick: () => g.net.send({ t: 'start' }),
                },
                allReady
                  ? [icon('play', 22), 'Start game']
                  : [h('span', { class: 'spinner small' }), 'Waiting for players…'],
              ),
              allReady
                ? null
                : h(
                    'button',
                    {
                      class: 'btn big lb-force',
                      title: 'Start now without waiting for everyone to ready up',
                      onclick: () => this.confirmForceStart(),
                    },
                    icon('sparkle', 20),
                    'Force start',
                  ),
            ]
          : h(
              'button',
              {
                class: `btn big lb-go ready-btn ${meReady ? '' : 'primary'}`,
                onclick: (e: Event) => {
                  // Decide from the latest state (a pending click counts, so a second click
                  // undoes it), and ignore the second half of a double-click.
                  const now = performance.now();
                  if (now - this.lastReadyClick < 400) return;
                  this.lastReadyClick = now;
                  const cur = g.room?.players.find((p) => p.id === g.profile.profile.id);
                  const ready = !(this.readyWant ?? !!cur?.ready);
                  const btn = e.currentTarget as HTMLButtonElement;
                  btn.replaceChildren(...readyLabel(ready));
                  btn.classList.toggle('primary', !ready);
                  this.sendReady(ready);
                },
              },
              ...readyLabel(meReady),
            ),
        h(
          'button',
          {
            class: 'btn big lb-locker',
            onclick: () => {
              this.locker(() => g.returnToLobby());
              this.inLobbySub = true;
            },
          },
          icon('bag', 20),
          'Locker',
        ),
      ),
    );
    g.ui.showScreen(h('div', { class: `screen lobby lb2 ${green ? 'green' : ''}` }, dock), !refresh);
  }

  // ------------------------------------------------------------------------------------------
  // Daily challenge
  // ------------------------------------------------------------------------------------------

  private dailyBoardEl: HTMLElement | null = null;

  daily(): void {
    const g = this.game;
    const course = dailyCourse();
    const hole = course.holes[0];
    const today = dateKey();
    const best = this.p.daily.date === today ? this.p.daily.best : null;
    this.dailyBoardEl = h(
      'div',
      { class: 'dy-board' },
      h('div', { class: 'dy-empty' }, h('span', { class: 'spinner small' }), 'Loading leaderboard…'),
    );
    // A new hole every day at midnight UTC (dateKey is the UTC date).
    const untilReset = () => {
      const now = Date.now();
      const m = Math.max(1, Math.round((Math.ceil((now + 1) / 864e5) * 864e5 - now) / 6e4));
      return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
    };
    const left = h('b', {}, untilReset());
    const timer = window.setInterval(() => (left.textContent = untilReset()), 20_000);
    const day = new Date(`${today}T00:00:00Z`);
    const opts = { timeZone: 'UTC' } as const;
    g.ui.showScreen(
      h(
        'div',
        { class: 'screen dy2' },
        this.header('Daily Challenge', () => this.mainMenu()),
        h(
          'div',
          { class: 'dy-body' },
          h(
            'section',
            { class: 'dy-hero card2' },
            h(
              'div',
              { class: 'dy-cal', 'aria-label': today },
              h('div', { class: 'dy-cal-m' }, day.toLocaleDateString(undefined, { ...opts, month: 'short' })),
              h('div', { class: 'dy-cal-d' }, String(day.getUTCDate())),
              h(
                'div',
                { class: 'dy-cal-w' },
                day.toLocaleDateString(undefined, { ...opts, weekday: 'long' }),
              ),
            ),
            h(
              'div',
              { class: 'dy-info' },
              h('h2', { class: 'dy-title' }, 'Today’s hole'),
              h(
                'p',
                { class: 'dy-lead' },
                'One brand-new hole a day, the same for everyone. Your best score counts.',
              ),
              h(
                'div',
                { class: 'dy-chips' },
                h('span', {}, WORLD_LABEL[course.world] ?? course.world),
                h('span', {}, icon('target', 15), `Par ${hole.par}`),
                h('span', {}, icon('bounce', 15), `${hole.obstacles.length} obstacles`),
              ),
              h(
                'div',
                { class: `dy-best ${best === null ? '' : 'done'}` },
                best === null
                  ? [icon('flag', 18), 'Not played yet today']
                  : [
                      icon('medal', 18),
                      'Your best today: ',
                      h('b', {}, `${best} stroke${best === 1 ? '' : 's'}`),
                      h('span', { class: 'dy-rel' }, relScore(best, hole.par)),
                    ],
              ),
              h(
                'button',
                {
                  class: 'btn primary big dy-play',
                  'data-autofocus': '',
                  onclick: () => void g.startDaily(),
                },
                icon('play', 22),
                best === null ? 'Play today’s hole' : 'Try again',
                keycap('select'),
              ),
              h('div', { class: 'dy-reset' }, icon('clock', 16), 'New hole in ', left),
            ),
          ),
          h(
            'section',
            { class: 'dy-lb card2' },
            h(
              'div',
              { class: 'dy-lb-head' },
              h('span', { class: 'dy-lb-ic' }, icon('trophy', 22)),
              h('h3', {}, 'Today’s leaderboard'),
            ),
            this.dailyBoardEl,
          ),
        ),
        promptBar([
          ['move', 'Move'],
          ['select', 'Play'],
          ['back', 'Back'],
        ]),
      ),
    );
    g.ui.onLeave(() => window.clearInterval(timer));
    void g.connect().then(
      () => g.net.send({ t: 'dailyBoard' }),
      () =>
        this.dailyBoardEl &&
        (clear(this.dailyBoardEl),
        this.dailyBoardEl.append(
          h(
            'div',
            { class: 'dy-empty' },
            icon('wifi', 20),
            'Server offline — leaderboard unavailable. You can still play locally.',
          ),
        )),
    );
  }

  onDailyBoard(): void {
    const b = this.game.dailyBoard;
    if (!b || !this.dailyBoardEl || !this.dailyBoardEl.isConnected) return;
    clear(this.dailyBoardEl);
    if (!b.entries.length)
      this.dailyBoardEl.append(
        h('div', { class: 'dy-empty' }, icon('flag', 20), 'No scores yet today. Be the first!'),
      );
    b.entries.forEach((e, i) => {
      const rel = e.strokes < b.par ? 'under' : e.strokes > b.par ? 'over' : 'even';
      this.dailyBoardEl!.append(
        h(
          'div',
          {
            class: `dy-row ${e.id === this.p.id ? 'me' : ''} ${i < 3 ? `p${i + 1}` : ''}`,
            style: `--i:${i}`,
          },
          h('span', { class: 'dy-rank' }, String(i + 1)),
          h('span', { class: 'dy-nm' }, e.name),
          h('b', { class: 'dy-strokes' }, String(e.strokes)),
          h('span', { class: `dy-rel ${rel}` }, relScore(e.strokes, b.par)),
        ),
      );
    });
  }
  // ------------------------------------------------------------------------------------------
  // Locker & shop
  // ------------------------------------------------------------------------------------------

  /**
   * v1.14 prototype Locker: your ball large on the left, the items for one category on the right.
   * Pointing at an item (mouse, keys or pad) tries it on at once; pressing it equips or buys.
   */
  locker(back: () => void = () => this.mainMenu(), slot: CosmeticSlot = 'ball'): void {
    const g = this.game;
    const preview = new LockerPreview(true, g.settings.reducedMotion);
    preview.setLoadout(g.profile.loadout());
    preview.focus(slot);
    const slots = Object.keys(SLOT_LABELS) as CosmeticSlot[];
    let current = slot;
    let filter: 'all' | 'owned' | 'locked' = 'all';
    let selected: Cosmetic | null = null;
    let previewed = '';
    let confirmBuy: string | null = null;
    let confirmTimer = 0;
    let hoverTimer = 0;

    const source = (c: Cosmetic): string => {
      switch (c.unlock.type) {
        case 'level':
          return `Reach level ${c.unlock.level}`;
        case 'shop':
          return 'Buy with coins';
        case 'achievement':
          return `Achievement: ${achievementName(c.unlock.id)}`;
        case 'crate':
          return 'Found in mystery crates';
        case 'case':
          return `Found in the ${CASES[c.unlock.case].name}`;
        default:
          return 'Starter item';
      }
    };
    const sourceIcon = (c: Cosmetic): string =>
      c.unlock.type === 'shop'
        ? 'coin'
        : c.unlock.type === 'level'
          ? 'star'
          : c.unlock.type === 'achievement'
            ? 'trophy'
            : 'bag';
    const rarityOf = (c: Cosmetic) =>
      c.rarity
        ? RARITY_INFO[c.rarity]
        : c.unlock.type === 'achievement' && c.unlock.id.startsWith('boss_')
          ? { label: 'Boss trophy', color: '#e8912d' }
          : { label: 'Standard', color: '#8a93b8' };

    const rarityEl = h('span', { class: 'lk-rarity' });
    const nameEl = h('h2', { class: 'lk-name' });
    const sourceEl = h('div', { class: 'lk-source' });
    // Star Saber builder: blade colour, hilt, blade layout and metal finish.
    const worn = g.profile.loadout();
    const build = {
      saberColor: saberColor(worn.saberColor),
      saberHilt: saberHilt(worn.saberHilt),
      saberBlade: saberBlade(worn.saberBlade),
      saberFinish: saberFinish(worn.saberFinish),
    };
    type Part = keyof typeof build;
    const palette = h('div', { class: 'lk-saber' });
    const updatePalette = () => {
      for (const button of palette.querySelectorAll<HTMLElement>('button[data-part]'))
        button.setAttribute(
          'aria-pressed',
          String(build[button.dataset.part as Part] === button.dataset.value),
        );
    };
    const choose = (part: Part, value: string) => {
      (build as Record<Part, string>)[part] = value;
      if (g.profile.loadout().putter === 'putter.saber' && isOwned(this.p, 'putter.saber'))
        g.profile.equip(part, value);
      preview.setLoadout({ ...g.profile.loadout(), putter: 'putter.saber', ...build });
      updatePalette();
    };
    const row = (label: string, part: Part, values: readonly string[], swatch?: (v: string) => string) =>
      h(
        'div',
        { class: 'lk-saber-row', role: 'group', 'aria-label': label },
        h('span', { class: 'lk-saber-label' }, label),
        ...values.map((v) =>
          h(
            'button',
            {
              class: swatch ? 'dot' : 'chip',
              title: v,
              'aria-label': `${v} ${label.toLowerCase()}`,
              'data-part': part,
              'data-value': v,
              style: swatch ? '--blade:' + swatch(v) : '',
              onclick: () => choose(part, v),
            },
            swatch ? '' : v,
          ),
        ),
      );
    palette.append(
      row('Hilt', 'saberHilt', SABER_HILTS),
      row('Blade', 'saberBlade', SABER_BLADES),
      row('Finish', 'saberFinish', SABER_FINISHES, (v) => FINISH_SWATCH[v as keyof typeof FINISH_SWATCH]),
      row('Color', 'saberColor', Object.keys(SABER_COLORS), (v) => SABER_COLORS[v as SaberColor]),
    );
    updatePalette();
    const action = h('button', { class: 'btn primary big lk-action', 'data-nav-skip': '' });
    const replay = h(
      'button',
      { class: 'btn lk-replay', 'data-nav-skip': '', onclick: () => preview.replay() },
      icon('play', 16),
      'Replay',
    );
    const ownedEl = h('span', { class: 'lk-owned' });
    const filters = h('div', { class: 'lk-filters' });
    const grid = h('div', { class: 'lk-grid', 'data-stagger': '' });

    const refreshWallet = () =>
      document
        .querySelectorAll('.w-coin .w-num')
        .forEach((el) => (el.textContent = this.p.coins.toLocaleString()));

    const showInfo = (c: Cosmetic) => {
      selected = c;
      palette.hidden = c.id !== 'putter.saber';
      const p = this.p;
      const owned = isOwned(p, c.id);
      const equipped = g.profile.loadout()[c.slot] === c.id;
      const r = rarityOf(c);
      rarityEl.textContent = r.label;
      rarityEl.style.setProperty('--rc', r.color);
      nameEl.textContent = c.name;
      clear(sourceEl);
      sourceEl.append(
        icon(owned ? 'check' : sourceIcon(c), 18),
        h('span', {}, equipped ? 'Equipped' : owned ? 'In your locker' : source(c)),
      );
      clear(action);
      action.disabled = false;
      action.classList.remove('confirm');
      if (equipped) {
        action.disabled = true;
        action.append(icon('check', 20), 'Equipped');
      } else if (owned) action.append('Equip', keycap('select'));
      else if (c.unlock.type === 'shop') {
        const confirming = confirmBuy === c.id;
        action.classList.toggle('confirm', confirming);
        action.append(
          confirming ? 'Confirm' : 'Buy',
          icon('coin', 20),
          c.unlock.price.toLocaleString(),
          keycap('select'),
        );
        action.disabled = p.coins < c.unlock.price;
        if (action.disabled)
          sourceEl.lastElementChild!.textContent = `Need ${c.unlock.price - p.coins} more coins`;
      } else {
        action.disabled = true;
        action.append(icon('lock', 18), 'Locked');
      }
      replay.classList.toggle('hidden', !['victory', 'hio', 'trail'].includes(c.slot));
      if (previewed !== c.id) {
        previewed = c.id;
        preview.setLoadout({ ...g.profile.loadout(), [c.slot]: c.id, ...build });
        preview.play(c.slot, c.id);
      }
      grid.querySelectorAll('.lk-tile.sel').forEach((t) => t.classList.remove('sel'));
      grid.querySelector(`[data-id="${c.id}"]`)?.classList.add('sel');
    };

    const act = (c: Cosmetic) => {
      const p = this.p;
      if (isOwned(p, c.id)) {
        if (g.profile.loadout()[c.slot] !== c.id) {
          if (c.id === 'putter.saber')
            for (const [part, value] of Object.entries(build)) g.profile.equip(part as Part, value);
          g.profile.equip(c.slot, c.id);
          audio.ui('buy');
          render(false);
        }
        return showInfo(c);
      }
      if (c.unlock.type !== 'shop') return showInfo(c);
      if (p.coins < c.unlock.price)
        return g.ui.toast('Not enough coins yet: collect more on the courses!', 'bad');
      if (confirmBuy !== c.id) {
        // Two presses to spend coins, no pop-up.
        confirmBuy = c.id;
        clearTimeout(confirmTimer);
        confirmTimer = window.setTimeout(() => {
          confirmBuy = null;
          if (selected) showInfo(selected);
        }, 3000);
        return showInfo(c);
      }
      confirmBuy = null;
      const err = g.profile.buy(c.id);
      if (err) return g.ui.toast(err, 'bad');
      audio.ui('buy');
      g.profile.equip(c.slot, c.id);
      g.ui.toast(`Unlocked ${c.name}!`, 'good');
      refreshWallet();
      render(false);
      showInfo(c);
    };
    action.onclick = () => selected && act(selected);

    const counts = (sl: CosmeticSlot) => {
      const list = COSMETICS.filter((x) => x.slot === sl);
      return `${list.filter((c) => isOwned(this.p, c.id)).length}/${list.length}`;
    };

    const render = (animate = true) => {
      const p = this.p;
      const loadout = g.profile.loadout();
      const list = COSMETICS.filter((x) => x.slot === current);
      ownedEl.textContent = `${counts(current).replace('/', ' / ')} owned`;
      clear(filters);
      for (const [id, label] of [
        ['all', 'All'],
        ['owned', 'Owned'],
        ['locked', 'Not owned'],
      ] as const)
        filters.append(
          h(
            'button',
            {
              class: `lk-chip ${filter === id ? 'on' : ''}`,
              'data-nav-skip': '',
              onclick: () => {
                filter = id;
                render();
              },
            },
            label,
          ),
        );
      clear(grid);
      grid.classList.toggle('calm', !animate);
      for (const c of list.filter((x) => filter === 'all' || (filter === 'owned') === isOwned(p, x.id))) {
        const owned = isOwned(p, c.id);
        const equipped = loadout[c.slot] === c.id;
        const hover = () => {
          clearTimeout(hoverTimer);
          hoverTimer = window.setTimeout(() => showInfo(c), 60);
        };
        grid.append(
          h(
            'button',
            {
              class: `lk-tile ${owned ? 'owned' : 'locked'} ${equipped ? 'equipped' : ''} ${c.rarity ? `r-${c.rarity}` : ''}`,
              'data-id': c.id,
              style: `--rc:${rarityOf(c).color}`,
              onclick: () => {
                clearTimeout(hoverTimer);
                showInfo(c);
                act(c);
              },
              onpointerenter: hover,
              onfocus: () => {
                clearTimeout(hoverTimer);
                showInfo(c);
              },
            },
            h('div', { class: 'lk-art' }, skinSwatch(c, 56)),
            h('div', { class: 'lk-tname' }, c.name),
            equipped
              ? h('span', { class: 'lk-badge eq' }, icon('check', 14))
              : !owned
                ? h(
                    'span',
                    { class: 'lk-badge lock' },
                    c.unlock.type === 'shop' ? [icon('coin', 14), String(c.unlock.price)] : icon('lock', 13),
                  )
                : null,
          ),
        );
      }
      if (animate) stagger(grid.parentElement!);
      if (selected?.slot === current) grid.querySelector(`[data-id="${selected.id}"]`)?.classList.add('sel');
    };

    const pick = (sl: CosmeticSlot) => {
      current = sl;
      filter = 'all';
      previewed = '';
      preview.setLoadout(g.profile.loadout());
      preview.focus(sl);
      setActiveTab(screen, sl);
      render();
      const eq = COSMETIC_BY_ID.get(g.profile.loadout()[sl] ?? '');
      showInfo(eq ?? COSMETICS.find((x) => x.slot === sl)!);
    };

    const screen = h(
      'div',
      { class: 'screen locker2' },
      this.header('Locker', back, {
        tabs: slots.map((sl) => ({ id: sl, label: SLOT_LABELS[sl], count: counts(sl) })),
        tab: current,
        onTab: (id) => pick(id as CosmeticSlot),
      }),
      h(
        'div',
        { class: 'lk-body' },
        h(
          'section',
          { class: 'lk-hero' },
          h('div', { class: 'lk-stage' }, preview.canvas),
          h(
            'div',
            { class: 'lk-info' },
            rarityEl,
            nameEl,
            sourceEl,
            palette,
            h('div', { class: 'lk-actions' }, action, replay),
          ),
        ),
        h('section', { class: 'lk-list' }, h('div', { class: 'lk-toolbar' }, ownedEl, filters), grid),
      ),
      promptBar([
        ['move', 'Browse'],
        ['select', 'Equip'],
        ['back', 'Back'],
      ]),
    );
    g.ui.showScreen(screen);
    pick(current);
    // Register cleanup only after the screen is shown: showScreen() runs pending leave hooks,
    // so registering earlier disposed this preview immediately (blank preview bug).
    g.ui.onLeave(() => {
      clearTimeout(confirmTimer);
      clearTimeout(hoverTimer);
      preview.dispose();
    });
  }

  // ------------------------------------------------------------------------------------------
  // Collection
  // ------------------------------------------------------------------------------------------

  collection(): void {
    const p = this.p;
    const found = new Set(p.collected);
    let foundAll = 0,
      totalAll = 0;
    const worlds = COURSES.map((c, wi) => {
      const items = c.holes.flatMap((hole, i) =>
        hole.collectibles
          .filter((x) => x.kind === 'gem' || x.kind === 'golden')
          .map((x) => ({ x, hole: i + 1 })),
      );
      const n = items.filter((i) => found.has(i.x.id)).length;
      const done = items.length > 0 && n === items.length;
      foundAll += n;
      totalAll += items.length;
      return h(
        'section',
        { class: `cl-world card2 ${done ? 'done' : ''}`, style: `--world:${c.theme.floorA}` },
        h(
          'div',
          { class: 'cl-head' },
          h('span', { class: 'cl-emoji' }, WORLD_EMOJI[c.world] ?? ''),
          h('div', { class: 'cl-title' }, h('small', {}, `World ${wi + 1}`), h('b', {}, c.name)),
          h('div', { class: 'cl-count' }, done ? icon('check', 18) : null, `${n}/${items.length}`),
        ),
        h(
          'div',
          { class: 'cl-bar' },
          h('i', { style: `width:${items.length ? (n / items.length) * 100 : 0}%` }),
        ),
        h(
          'div',
          { class: 'cl-items' },
          ...items.map(({ x, hole }) => {
            const have = found.has(x.id);
            return h(
              'div',
              {
                class: `cl-item ${have ? 'have' : 'missing'} ${x.kind}`,
                title: have
                  ? `${x.kind === 'golden' ? 'Golden ball' : 'Gem'}, hole ${hole}`
                  : `Somewhere on hole ${hole}…`,
              },
              h('div', { class: 'cl-token' }, have ? icon(x.kind === 'golden' ? 'ball' : 'gem', 30) : '?'),
              h('small', {}, `Hole ${hole}`),
            );
          }),
        ),
      );
    });
    const owned = COSMETICS.filter((c) => isOwned(p, c.id)).length;
    const stat = (ic: string, label: string, v: string | number, tint: string) =>
      h(
        'div',
        { class: 'cl-stat', style: `--tint:${tint}` },
        h('div', { class: 'cl-stat-ico' }, icon(ic, 26)),
        h('div', {}, h('b', {}, String(v)), h('span', {}, label)),
      );
    this.game.ui.showScreen(
      h(
        'div',
        { class: 'screen cl2' },
        this.header('Collection', () => this.mainMenu()),
        h(
          'div',
          { class: 'cl-body' },
          h(
            'div',
            { class: 'cl-stats', 'data-stagger': '' },
            stat('gem', 'Gems', p.stats.gemsFound, 'var(--sky-2)'),
            stat('ball', 'Golden balls', p.stats.goldenFound, 'var(--sun-2)'),
            stat('coin', 'Coins picked up', p.stats.coinsFound, 'var(--grass-2)'),
            stat('gift', 'Crates opened', p.stats.cratesOpened, 'var(--pink-2)'),
            stat('bag', 'Cosmetics', `${owned}/${COSMETICS.length}`, 'var(--grape-2)'),
          ),
          h(
            'div',
            { class: 'cl-worlds', 'data-stagger': '' },
            ...worlds,
            // Fills the sixth slot of the 3 x 2 grid: everything at once.
            h(
              'section',
              { class: 'cl-total card2', style: `--xp:${totalAll ? (foundAll / totalAll) * 100 : 0}` },
              h(
                'div',
                { class: 'cl-total-ring' },
                h('b', {}, String(foundAll)),
                h('span', {}, `of ${totalAll}`),
              ),
              h(
                'div',
                {},
                h('b', { class: 'cl-total-title' }, 'Every world'),
                h(
                  'p',
                  {},
                  'Gems and golden balls hide on the courses. Find them all for the third star on each world.',
                ),
              ),
            ),
          ),
        ),
        promptBar([['back', 'Back']]),
      ),
    );
  }

  // ------------------------------------------------------------------------------------------
  // Profile & achievements
  // ------------------------------------------------------------------------------------------

  profileScreen(): void {
    const p = this.p;
    const st = p.stats;
    const mins = Math.round(st.playtimeSec / 60);
    const need = xpToNext(p.level);
    const pct = Math.min(100, (p.xp / need) * 100);
    const ball = COSMETIC_BY_ID.get(this.game.profile.loadout().ball);
    const tints = [
      'var(--sky-2)',
      'var(--pink-2)',
      'var(--grape-2)',
      'var(--grass-2)',
      'var(--sun-2)',
      'var(--coral)',
    ];
    const stats: [string, string, string | number][] = [
      ['flag', 'Holes played', st.holes],
      ['club', 'Strokes', st.strokes],
      ['target', 'Holes-in-one', st.holesInOne],
      ['sparkle', 'Under par holes', st.underPar],
      ['trophy', 'Courses finished', st.coursesCompleted],
      ['people', 'Co-op courses', st.coopCourses],
      ['drop', 'Splashes / OOB', st.waterHits],
      ['bounce', 'Bank shots', st.bankShots],
    ];
    const got = p.achievements.length;
    const achs = ACHIEVEMENTS.map((a) => {
      const have = p.achievements.includes(a.id);
      return h(
        'div',
        { class: `pf-ach ${have ? 'have' : ''}`, title: a.desc },
        h('div', { class: 'pf-ach-ico' }, a.icon),
        h('div', { class: 'pf-ach-txt' }, h('b', {}, a.name), h('small', {}, a.desc)),
        have ? h('span', { class: 'pf-ach-tick' }, icon('check', 14)) : null,
      );
    });
    this.game.ui.showScreen(
      h(
        'div',
        { class: 'screen pf2' },
        this.header('Profile', () => this.mainMenu()),
        h(
          'div',
          { class: 'pf-body' },
          h(
            'aside',
            { class: 'pf-hero card2' },
            h(
              'div',
              { class: 'pf-ring', style: `--xp:${pct}` },
              h('div', { class: 'pf-ball' }, ball ? skinSwatch(ball, 132) : null),
              h('span', { class: 'pf-lvl' }, String(p.level)),
            ),
            h('h2', { class: 'pf-name' }, p.name),
            h('div', { class: 'pf-xp' }, `Level ${p.level}`, h('span', {}, `${p.xp} / ${need} XP`)),
            h('div', { class: 'pf-xpbar' }, h('i', { style: `width:${pct}%` })),
            h(
              'div',
              { class: 'pf-chips' },
              h('span', {}, icon('star', 18), `${starsTotal(p)} stars`),
              h('span', {}, icon('medal', 18), `${got}/${ACHIEVEMENTS.length}`),
              h('span', {}, icon('clock', 18), `${mins} min`),
            ),
            h(
              'p',
              { class: 'pf-note' },
              `Guest ID ${p.id}. Progress is saved on this device and synced to the server when you play online.`,
            ),
          ),
          h(
            'div',
            { class: 'pf-main' },
            h('h3', { class: 'pf-sec' }, 'Stats'),
            h(
              'div',
              { class: 'pf-stats', 'data-stagger': '' },
              ...stats.map(([ic, label, v], i) =>
                h(
                  'div',
                  { class: 'pf-stat', style: `--tint:${tints[i % tints.length]}` },
                  h('div', { class: 'pf-stat-ico' }, icon(ic, 24)),
                  h('b', {}, String(v)),
                  h('span', {}, label),
                ),
              ),
            ),
            h(
              'div',
              { class: 'pf-sec-row' },
              h('h3', { class: 'pf-sec' }, 'Achievements'),
              h(
                'div',
                { class: 'pf-sec-bar' },
                h('i', { style: `width:${(got / ACHIEVEMENTS.length) * 100}%` }),
              ),
              h('span', { class: 'pf-sec-count' }, `${got} / ${ACHIEVEMENTS.length}`),
            ),
            h('div', { class: 'pf-achs', 'data-stagger': '' }, ...achs),
          ),
        ),
        promptBar([['back', 'Back']]),
      ),
    );
  }

  // ------------------------------------------------------------------------------------------

  /** v1.14 prototype pause: a menu down the left, the hole and the scores on the right. */
  pause(): void {
    const g = this.game;
    const online = g.scene?.session.kind === 'remote';
    const session = g.scene?.session;
    const course = session?.course;
    const score = session?.score();
    const holeI = score?.holeIndex ?? session?.holeIndex ?? 0;
    const hole = course?.holes[holeI];
    const item = (
      ic: string,
      label: string,
      onclick: () => void,
      cls = '',
      extra: Record<string, string> = {},
    ) => h('button', { class: `pz-item ${cls}`, onclick, ...extra }, icon(ic, 22), h('span', {}, label));
    const standingsEl =
      session && score
        ? h(
            'div',
            { class: 'pz-scores' },
            ...session.players().map((pl) => {
              const card = score.card[pl.id] ?? [];
              const strokes = card.reduce<number>((a, b) => a + (b ?? 0), 0);
              const par = card.reduce<number>((a, b, i) => a + (b === null ? 0 : (score.pars[i] ?? 0)), 0);
              return h(
                'div',
                { class: 'pz-score' },
                h('span', { class: 'pz-pname' }, pl.name),
                h('span', { class: 'pz-strokes' }, String(strokes)),
                h(
                  'span',
                  { class: `pz-rel ${strokes - par < 0 ? 'under' : strokes - par > 0 ? 'over' : ''}` },
                  relScore(strokes, par),
                ),
              );
            }),
          )
        : null;
    g.ui.showOverlay(
      h(
        'div',
        { class: 'pause2' },
        h(
          'div',
          { class: 'pz-left' },
          course
            ? h('div', { class: 'pz-kicker' }, `${course.name} · Hole ${holeI + 1} of ${course.holes.length}`)
            : null,
          h('h1', { class: 'pz-title' }, 'Paused'),
          online ? h('p', { class: 'pz-note' }, 'The game keeps running for your friends.') : null,
          h(
            'nav',
            { class: 'pz-menu', 'data-stagger': '' },
            item('play', 'Resume', () => g.togglePause(false), 'primary', {
              'data-back': '',
              'data-autofocus': '',
            }),
            g.scene
              ? item(
                  'card',
                  'Scorecard',
                  () =>
                    g.scene &&
                    g.ui.showOverlay(
                      h(
                        'div',
                        { class: 'modal wide' },
                        scorecard(g.scene.session.course, g.scene.session.score(), g.scene.session.players()),
                        h('button', { class: 'btn back', onclick: () => this.pause() }, 'Back'),
                      ),
                    ),
                )
              : null,
            g.scene
              ? item('camera', 'Photo mode', () => {
                  g.togglePause(false);
                  g.scene?.enterPhoto();
                })
              : null,
            item('gear', 'Settings', () => this.settings(() => this.pause(), true)),
            this.canInvite() ? item('link', 'Invite', () => this.inviteModal()) : null,
            online && g.room && g.room.hostId === g.profile.profile.id && g.room.players.length > 1
              ? item('people', 'Players', () => this.playersModal())
              : null,
            item(
              'door',
              online ? 'Leave game' : 'Quit to menu',
              () => (online ? this.game.leaveOnline() : g.goMenu()),
              'danger',
            ),
          ),
        ),
        hole && score
          ? h(
              'aside',
              { class: 'pz-right card2' },
              h('div', { class: 'pz-hole-no' }, `Hole ${holeI + 1}`),
              h('div', { class: 'pz-hole-name' }, hole.name),
              h(
                'div',
                { class: 'pz-facts' },
                h('div', {}, h('b', {}, String(hole.par)), h('span', {}, 'Par')),
                h(
                  'div',
                  {},
                  h('b', {}, String(score.strokesThisHole[score.entrants[0]] ?? 0)),
                  h('span', {}, 'Strokes'),
                ),
              ),
              standingsEl,
            )
          : null,
        promptBar([
          ['move', 'Move'],
          ['select', 'Select'],
          ['back', 'Resume'],
        ]),
      ),
    );
    stagger(g.ui.overlayLayer);
  }

  settings(back: () => void, asOverlay = false): void {
    const g = this.game;
    const s = g.settings;
    const keys = h('div', { class: 'keymap' });
    const renderKeys = () => {
      clear(keys);
      for (const a of Object.keys(ACTION_LABELS) as Action[]) {
        const btn = h('button', { class: 'btn small key' }, keyLabel(s.keys[a]));
        btn.onclick = () => {
          btn.textContent = 'Press a key…';
          const onKey = (e: KeyboardEvent) => {
            e.preventDefault();
            e.stopPropagation();
            window.removeEventListener('keydown', onKey, true);
            if (e.code !== 'Escape') {
              // swap if already bound
              for (const other of Object.keys(s.keys) as Action[])
                if (s.keys[other] === e.code) s.keys[other] = s.keys[a];
              s.keys[a] = e.code;
              g.applySettings();
            }
            renderKeys();
          };
          window.addEventListener('keydown', onKey, true);
        };
        keys.append(h('div', { class: 'keyrow' }, h('span', {}, ACTION_LABELS[a]), btn));
      }
      keys.append(
        h(
          'button',
          {
            class: 'btn small',
            onclick: () => {
              s.keys = { ...DEFAULT_KEYS };
              g.applySettings();
              renderKeys();
            },
          },
          'Reset keys',
        ),
      );
    };
    renderKeys();
    const name = h('input', { class: 'text', value: this.p.name, maxlength: 20 });
    name.addEventListener('change', () => g.profile.setName(name.value));

    // v1.14 prototype: one category at a time, one setting per full-width row, and a panel
    // that explains whichever row you point at.
    type Tab = 'general' | 'graphics' | 'access' | 'controls';
    const helpTitle = h('h2', { class: 'st-help-title' });
    const helpText = h('p', { class: 'st-help-text' });
    const helpIcon = h('div', { class: 'st-help-icon' });
    const tabIcon: Record<Tab, string> = {
      general: 'sound',
      graphics: 'monitor',
      access: 'eye',
      controls: 'keyboard',
    };
    let tab: Tab = 'general';
    const help = (title: string, text: string) => {
      helpTitle.textContent = title;
      helpText.textContent = text;
    };
    /** A picker: ◀ value ▶, also driven by left / right when focused. */
    const cycler = <T extends string>(opts: [T, string][], get: () => T, set: (v: T) => void) => {
      const val = h('span', { class: 'st-val' });
      const dots = h('span', { class: 'st-dots' });
      const paint = () => {
        const i = opts.findIndex(([v]) => v === get());
        val.textContent = opts[Math.max(0, i)][1];
        clear(dots);
        opts.forEach((_, j) => dots.append(h('i', { class: j === i ? 'on' : '' })));
      };
      const step = (d: number) => {
        const i = opts.findIndex(([v]) => v === get());
        set(opts[(i + d + opts.length) % opts.length][0]);
        audio.ui('click');
        paint();
      };
      const el = h(
        'div',
        {
          class: 'st-cycler',
          tabindex: 0,
          'data-nav': '',
          'data-adjust': '',
          onkeydown: (e: Event) => {
            const k = (e as KeyboardEvent).key;
            if (k === 'ArrowLeft' || k === 'ArrowRight') {
              e.preventDefault();
              step(k === 'ArrowLeft' ? -1 : 1);
            } else if (k === 'Enter') step(1);
          },
        },
        h(
          'button',
          { class: 'st-arrow silent', 'data-nav-skip': '', tabindex: -1, onclick: () => step(-1) },
          icon('left', 18),
        ),
        h('span', { class: 'st-mid' }, val, dots),
        h(
          'button',
          { class: 'st-arrow silent', 'data-nav-skip': '', tabindex: -1, onclick: () => step(1) },
          icon('right', 18),
        ),
      );
      paint();
      return Object.assign(el, { repaint: paint });
    };
    // Display mode: the desktop app's shell or the browser's Fullscreen API, both asynchronous.
    const native = window.pppNative;
    let display: 'windowed' | 'fullscreen' = document.fullscreenElement ? 'fullscreen' : 'windowed';
    const displayPicker = cycler<'windowed' | 'fullscreen'>(
      [
        ['windowed', 'Windowed'],
        ['fullscreen', native ? 'Borderless' : 'Fullscreen'],
      ],
      () => display,
      (mode) => {
        display = mode;
        void (async () => {
          try {
            if (native?.setDisplayMode) display = (await native.setDisplayMode(mode)) as typeof display;
            else if (mode === 'fullscreen') await document.documentElement.requestFullscreen();
            else if (document.fullscreenElement) await document.exitFullscreen();
          } catch {
            display = document.fullscreenElement ? 'fullscreen' : 'windowed';
            g.ui.toast('Fullscreen is not available here', 'bad');
          }
          displayPicker.repaint();
        })();
      },
    );
    if (native?.getDisplayMode)
      void native.getDisplayMode().then((m) => {
        display = m === 'fullscreen' ? 'fullscreen' : 'windowed';
        displayPicker.repaint();
      });
    const onOff = (key: 'reducedMotion' | 'invertY' | 'showFps' | 'showPing' | 'movingSun' | 'worldHud') =>
      cycler<'off' | 'on'>(
        [
          ['off', 'Off'],
          ['on', 'On'],
        ],
        () => (s[key] ? 'on' : 'off'),
        (v) => {
          s[key] = v === 'on';
          g.applySettings();
        },
      );
    const pick = <K extends 'quality' | 'palette' | 'aa' | 'vsync'>(key: K, opts: [Settings[K], string][]) =>
      cycler(
        opts as [string, string][],
        () => s[key] as string,
        (v) => {
          (s[key] as string) = v;
          g.applySettings();
        },
      );
    const range = (key: 'master' | 'music' | 'sfx' | 'camSensitivity', min = 0, max = 1) => {
      const out = h('span', { class: 'st-num' });
      const paint = () =>
        (out.textContent =
          key === 'camSensitivity' ? `${s[key].toFixed(2)}x` : `${Math.round(s[key] * 100)}`);
      const input = h('input', {
        type: 'range',
        min,
        max,
        step: 0.05,
        value: s[key],
        oninput: (e: Event) => {
          s[key] = Number((e.target as HTMLInputElement).value);
          paint();
          g.applySettings();
        },
      });
      paint();
      return h('span', { class: 'st-range' }, input, out);
    };
    // The existing grain / HUD size / display widgets, re-housed: keep their control only.
    const control = (row: HTMLElement) => row.querySelector('.setting-range, select') as HTMLElement;
    const row = (label: string, ctrl: HTMLElement, text: string) => {
      const r = h(
        'div',
        { class: 'st-row' },
        h('span', { class: 'st-label' }, label),
        h('div', { class: 'st-ctrl' }, ctrl),
      );
      const show = () => help(label, text);
      r.addEventListener('pointerenter', show);
      r.addEventListener('focusin', show);
      return r;
    };
    const group = (title: string) => h('h3', { class: 'st-group' }, title);
    const rows: Record<Tab, () => HTMLElement[]> = {
      general: () => [
        group('Player'),
        row(
          'Display name',
          name,
          'The name other players see on your ball tag, the scorecard and the podium.',
        ),
        group('Audio'),
        row('Master volume', range('master'), 'Overall loudness of the game.'),
        row('Music', range('music'), 'The soundtrack, in the menus and on the course.'),
        row('Sound effects', range('sfx'), 'Putts, bounces, cups, coins and menu clicks.'),
        group('Save data'),
        row(
          'Export save',
          h('button', { class: 'btn small', onclick: () => void this.exportSaveFile() }, 'Export'),
          'Saves your progress as a file. Copy it to another computer and merge it there.',
        ),
        row(
          'Merge saves',
          h(
            'button',
            {
              class: 'btn small primary',
              onclick: () =>
                this.pickSaveFile((merged) => {
                  if (!asOverlay) g.ui.showOverlay(null);
                  // Redraw after a merge: the top bar shows the level and the wallet.
                  if (asOverlay || merged) this.settings(back, asOverlay);
                }),
            },
            'Choose file',
          ),
          'Adds the progress from a file exported on another computer to this one. You see the result before anything changes.',
        ),
      ],
      graphics: () => [
        group('Display'),
        row('Display mode', displayPicker, 'Windowed or borderless fullscreen. Shortcut: F11 or Alt+Enter.'),
        row(
          'Quality',
          pick('quality', [
            ['low', 'Low'],
            ['medium', 'Medium'],
            ['high', 'High'],
            ['ultra', 'Ultra'],
            ['cinematic', 'Cinematic'],
          ]),
          'Low suits phones and older laptops. Medium adds painted scenery and shadows. High adds glow, denser grass and drifting particles. Ultra adds see-through water and a camera-like background blur. Cinematic turns everything up and wants a desktop graphics card.',
        ),
        row(
          'Anti-aliasing',
          pick('aa', [
            ['auto', 'Auto'],
            ['off', 'Off'],
            ['fxaa', 'FXAA'],
            ['msaa2', 'MSAA 2x'],
            ['msaa4', 'MSAA 4x'],
            ['msaa8', 'MSAA 8x'],
            ['smaa', 'SMAA'],
          ]),
          'Smooths jagged edges. Auto picks the best method for your quality preset; FXAA is the fastest, SMAA the sharpest.',
        ),
        row(
          'VSync',
          pick('vsync', [
            ['full', 'Full'],
            ['half', 'Half rate'],
          ]),
          "Full draws every refresh of your monitor. Half rate draws every other one (60 fps on a 120 Hz screen, 72 on 144 Hz): smoother if your graphics card can't keep up with a fast screen.",
        ),
        group('Look'),
        row(
          'Film grain',
          control(this.grainSetting()),
          'A fine, moving film grain over the picture. 0 turns it off.',
        ),
        row(
          'Moving sun',
          onOff('movingSun'),
          'The golden-hour sun drifts slowly across the sky, so shadows and light shafts sweep over the course.',
        ),
        group('Readouts'),
        row('Show FPS', onOff('showFps'), 'Frames per second, in the top corner.'),
        row('Show ping', onOff('showPing'), 'Your connection to the host, in online games only.'),
      ],
      access: () => [
        group('Comfort'),
        row(
          'Reduced motion',
          onOff('reducedMotion'),
          'Calms camera shake, screen effects and bouncy menu animations.',
        ),
        row(
          'Camera sensitivity',
          range('camSensitivity', 0.3, 2),
          'How fast the camera turns when you drag or use the stick.',
        ),
        row('Invert camera Y', onOff('invertY'), 'Flips up and down when you tilt the camera.'),
        group('Readability'),
        row(
          'In-world HUD',
          onOff('worldHud'),
          'Shows the hole, wind and scores on signs and tags in the world. Off brings back the classic flat HUD. Press H in a game to swap.',
        ),
        row(
          'HUD size',
          control(this.hudScaleSetting()),
          'Size of the in-game HUD: hole card, scores, buttons and the power meter.',
        ),
        row(
          'Aim colours',
          pick('palette', [
            ['default', 'Default'],
            ['colorblind', 'Colour-blind'],
            ['contrast', 'High contrast'],
          ]),
          'Colours of the aim arrow and the power. Colour-blind friendly and high-contrast palettes are available.',
        ),
      ],
      controls: () => [group('Keys'), keys],
    };
    const list = h('div', { class: 'st-list', 'data-stagger': '' });
    const tabs: TabSpec[] = [
      { id: 'general', label: 'General' },
      { id: 'graphics', label: 'Graphics' },
      { id: 'access', label: 'Accessibility' },
      { id: 'controls', label: 'Controls' },
    ];
    const intro: Record<Tab, [string, string]> = {
      general: ['General', 'Your name and the sound. Point at a setting to see what it does.'],
      graphics: ['Graphics', 'How the game looks and how hard it works your computer.'],
      access: ['Accessibility', 'Comfort and readability options.'],
      controls: ['Controls', 'Click a key, then press the new one. Esc cancels. Gamepads work everywhere.'],
    };
    const show = (t: Tab) => {
      tab = t;
      setActiveTab(el, t);
      clear(list);
      list.append(...rows[t]());
      clear(helpIcon);
      helpIcon.append(icon(tabIcon[t], 34));
      help(...intro[t]);
      // Sliders show their filled part in candy pink.
      list.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => {
        const fill = () =>
          r.style.setProperty('--fill', `${((+r.value - +r.min) / (+r.max - +r.min || 1)) * 100}%`);
        fill();
        r.addEventListener('input', fill);
      });
      stagger(el);
    };
    const el = h(
      'div',
      { class: `screen settings2 ${asOverlay ? 'in-overlay' : ''}` },
      this.header('Settings', back, { tabs, tab, onTab: (id) => show(id as Tab) }),
      h(
        'div',
        { class: 'st-body' },
        list,
        h('aside', { class: 'st-help card2' }, helpIcon, helpTitle, helpText),
      ),
      promptBar([
        ['move', 'Move'],
        ['adjust', 'Change'],
        ['back', 'Back'],
      ]),
    );
    show(tab);
    if (asOverlay) g.ui.showOverlay(el);
    else g.ui.showScreen(el);
  }

  /** Settings → Save data: hand out this computer's save as a file. */
  private async exportSaveFile(): Promise<void> {
    const ui = this.game.ui;
    try {
      const file = new File([exportSave(this.p, APP_VERSION)], saveFileName(this.p.name), {
        type: 'application/json',
      });
      const how = await deliverFile(file);
      ui.toast(how === 'shared' ? 'Save file ready to share' : 'Save file exported', 'good');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') ui.toast('Could not export the save', 'bad');
    }
  }

  /** Settings → Save data: choose another computer's save file. `done` returns to the settings. */
  private pickSaveFile(done: (merged: boolean) => void): void {
    const input = h('input', { type: 'file', accept: '.json,application/json' });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      void (async () => {
        try {
          if (file.size > MAX_SAVE_BYTES) throw new Error("That isn't a Putt-Putt Planet save file");
          this.confirmMerge(parseSave(await file.text()), done);
        } catch (e) {
          this.game.ui.toast((e as Error).message, 'bad', 5000);
        }
      })();
    });
    input.click();
  }

  /** Show both saves beside the merged result; nothing is written until the player says so. */
  private confirmMerge(other: Profile, done: (merged: boolean) => void): void {
    const g = this.game;
    const merged = mergeSaves(this.p, other);
    if (sameProgress(merged, this.p)) {
      g.ui.toast('This save already has everything from that file', 'info', 4000);
      return;
    }
    const num = (n: number) => n.toLocaleString('en-GB');
    g.ui.showOverlay(
      h(
        'div',
        { class: 'modal notice merge-saves' },
        h('h2', {}, 'Merge saves?'),
        h(
          'table',
          {},
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}), h('th', {}, 'This save'), h('th', {}, 'File'), h('th', {}, 'Merged')),
          ),
          h(
            'tbody',
            {},
            compareSaves(this.p, other, merged).map((r) =>
              h(
                'tr',
                {},
                h('th', {}, r.label),
                h('td', {}, num(r.mine)),
                h('td', {}, num(r.other)),
                h('td', { class: 'result' }, num(r.merged)),
              ),
            ),
          ),
        ),
        h(
          'p',
          { class: 'center muted' },
          "Unlocks from both saves are kept. Coins and stardust aren't added together: the merge uses the most earned and the most spent, so nothing counts twice.",
        ),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                try {
                  // Merge again from the live save: it may have changed while this was open.
                  g.profile.replace(mergeSaves(this.p, other));
                  g.ui.toast('Saves merged!', 'good');
                } catch (e) {
                  g.ui.toast((e as Error).message, 'bad', 5000);
                }
                done(true);
              },
            },
            'Merge',
          ),
          h('button', { class: 'btn', 'data-back': '', onclick: () => done(false) }, 'Cancel'),
        ),
      ),
    );
  }

  /** v1.12 HUD size: 70%–140% with its value. */
  private hudScaleSetting(): HTMLElement {
    const g = this.game;
    const pct = () => `${Math.round(g.settings.hudScale * 100)}%`;
    const out = h('span', { class: 'muted setting-value' }, pct());
    return h(
      'label',
      { class: 'setting', title: 'Size of the in-game HUD: hole card, scores, buttons and the power meter' },
      h('span', {}, 'HUD size'),
      h(
        'span',
        { class: 'setting-range' },
        h('input', {
          type: 'range',
          min: HUD_SCALE.min,
          max: HUD_SCALE.max,
          step: 0.05,
          value: g.settings.hudScale,
          oninput: (e: Event) => {
            g.settings.hudScale = Number((e.target as HTMLInputElement).value);
            out.textContent = pct();
            g.applySettings();
          },
        }),
        out,
      ),
    );
  }

  /** Film grain: a 0-100 slider with its value (0 shows "Off"). */
  private grainSetting(): HTMLElement {
    const g = this.game;
    const out = h(
      'span',
      { class: 'muted setting-value' },
      g.settings.grain ? String(g.settings.grain) : 'Off',
    );
    return h(
      'label',
      { class: 'setting' },
      h('span', {}, 'Film grain'),
      h(
        'span',
        { class: 'setting-range' },
        h('input', {
          type: 'range',
          min: 0,
          max: 100,
          step: 1,
          value: g.settings.grain,
          oninput: (e: Event) => {
            g.settings.grain = Number((e.target as HTMLInputElement).value);
            out.textContent = g.settings.grain ? String(g.settings.grain) : 'Off';
            g.applySettings();
          },
        }),
        out,
      ),
    );
  }

  /** Windowed / fullscreen (borderless) picker: desktop app via the shell, browsers via the Fullscreen API. */
  private displayModeSetting(): HTMLElement {
    const native = window.pppNative;
    const sel = h(
      'select',
      {},
      h('option', { value: 'windowed' }, 'Windowed'),
      h('option', { value: 'fullscreen' }, native ? 'Fullscreen (borderless)' : 'Fullscreen'),
    ) as HTMLSelectElement;
    const sync = (mode: string) => (sel.value = mode);
    if (native?.getDisplayMode) void native.getDisplayMode().then(sync);
    else sync(document.fullscreenElement ? 'fullscreen' : 'windowed');
    sel.onchange = async () => {
      const mode = sel.value === 'fullscreen' ? 'fullscreen' : 'windowed';
      try {
        if (native?.setDisplayMode) sync(await native.setDisplayMode(mode));
        else if (mode === 'fullscreen') await document.documentElement.requestFullscreen();
        else if (document.fullscreenElement) await document.exitFullscreen();
      } catch {
        sync(document.fullscreenElement ? 'fullscreen' : 'windowed');
        this.game.ui.toast('Fullscreen is not available here', 'bad');
      }
    };
    return h(
      'label',
      { class: 'setting', title: 'Shortcut: F11 or Alt+Enter' },
      h('span', {}, 'Display (F11)'),
      sel,
    );
  }

  // ------------------------------------------------------------------------------------------

  results(
    course: Course,
    score: ScoreState,
    players: SessionPlayer[],
    grant: Grant | null,
    online: boolean,
    isDaily = false,
  ): void {
    if (score.hopper) return this.hopperResults(score, players, grant, online);
    const g = this.game;
    const me = g.profile.profile.id;
    const entrant = score.mode === 'relay' ? 'team' : me;
    const card = score.card[entrant] ?? [];
    const total = card.reduce<number>((a, b) => a + (b ?? 0), 0);
    const par = score.pars.reduce((a, b) => a + b, 0);
    const starsEl = h(
      'div',
      { class: 'res-stars rs-stars' },
      ...[0, 1, 2].map((i) =>
        h(
          'span',
          { class: 'star', title: ['Complete', 'Par or better', 'All gems & golden ball'][i] },
          icon('star', 64),
        ),
      ),
    );
    const xpNum = h('b', {}, '0');
    const coinNum = h('b', {}, '0');
    const levelEl = h('div', { class: 'lvl big' }, String(grant?.startLevel ?? this.p.level));
    const bar = h('i', { style: `width:${grant ? (grant.startXp / xpToNext(grant.startLevel)) * 100 : 0}%` });
    const lines = h('div', { class: 'res-lines' });
    const unlocks = h('div', { class: 'res-unlocks' });
    const stand = standings(score, players, me);
    const winners = stand.kind === 'ranked' ? stand.list.filter((x) => x.place === 1) : [];
    const stage = this.podium(score, players);
    const rel = total < par ? 'under' : total > par ? 'over' : 'even';
    const btn = (cls: string, ic: string, label: string, onclick: () => void, key?: string) =>
      h(
        'button',
        { class: `btn big ${cls}`, onclick, ...(key ? { 'data-autofocus': '' } : {}) },
        icon(ic, 22),
        label,
        key ? keycap(key) : null,
      );
    const el = h(
      'div',
      { class: 'screen results rs2' },
      h(
        'header',
        { class: 'rs-head' },
        h('h1', { class: 'rs-title' }, score.phase === 'courseEnd' ? 'Course complete!' : 'Results'),
        h(
          'div',
          { class: 'rs-sub' },
          h('span', {}, icon('flag', 16), course.name),
          h('span', {}, MODE_INFO[score.mode].label),
        ),
      ),
      h(
        'div',
        { class: 'rs-body' },
        h(
          'section',
          { class: 'rs-left' },
          winners.length
            ? h(
                'div',
                { class: 'rs-winner' },
                icon('trophy', 26),
                `${winners.map((w) => w.name).join(' & ')} ${winners.length > 1 ? 'tie!' : 'wins!'}`,
              )
            : null,
          h('div', { class: 'rs-stage' }, stage.el),
          h(
            'div',
            { class: 'rs-total card2' },
            h(
              'div',
              { class: 'rs-strokes' },
              h('b', {}, String(total)),
              h('span', {}, `stroke${total === 1 ? '' : 's'}`),
            ),
            h('div', { class: `rs-rel ${rel}` }, relScore(total, par)),
            score.mode !== 'daily' ? starsEl : null,
          ),
        ),
        h(
          'section',
          { class: 'rs-right' },
          h(
            'div',
            { class: 'rs-rewards card2' },
            grant
              ? [
                  h(
                    'div',
                    { class: 'rs-level' },
                    levelEl,
                    h(
                      'div',
                      { class: 'rs-xp' },
                      h('div', { class: 'xpbar big' }, bar),
                      h(
                        'div',
                        { class: 'rs-nums' },
                        h('span', { class: 'rs-num xp' }, '+', xpNum, ' XP'),
                        h('span', { class: 'rs-num coin' }, icon('coin', 20), '+', coinNum),
                      ),
                    ),
                  ),
                  lines,
                  unlocks,
                ]
              : h(
                  'div',
                  { class: 'muted' },
                  online || isDaily ? 'Waiting for rewards from the server…' : 'No rewards',
                ),
          ),
          h('div', { class: 'rs-card card2' }, scorecard(course, score, players)),
          awardsEl(score, (e) => this.entrantName(e, players)),
        ),
      ),
      h(
        'div',
        { class: 'rs-actions' },
        online
          ? btn('primary', 'people', 'Back to lobby', () => g.returnToLobby(), 'select')
          : isDaily
            ? btn('primary', 'trophy', 'Leaderboard', () => this.daily(), 'select')
            : btn('primary', 'refresh', 'Play again', () => g.startLocal(course, 'solo'), 'select'),
        online
          ? btn('', 'door', 'Leave', () => g.leaveOnline())
          : btn('', 'map', 'Courses', () => g.goMenu('courses')),
        !online ? btn('', 'home', 'Menu', () => g.goMenu()) : null,
      ),
    );
    g.ui.showScreen(el);
    // After showScreen: it runs the previous screen's leave hooks.
    g.ui.onLeave(stage.dispose);
    if (grant) void this.animateGrant(grant, starsEl, xpNum, coinNum, levelEl, bar, lines, unlocks);
  }

  // ------------------------------------------------------------------------------------------
  // Planet Hopper: Clubhouse hub + run results
  // ------------------------------------------------------------------------------------------

  /** The hub between runs: bank stardust into permanent upgrades, pick a keepsake, start a run. */
  /** One place on the Clubhouse's trophy shelf: the boss's hat, or its shadow until it is beaten. */
  private trophy(world: string): HTMLElement {
    const g = this.game;
    const times = this.p.hopper.bosses?.[world] ?? 0;
    const hat = COSMETICS.find((c) => c.unlock.type === 'achievement' && c.unlock.id === `boss_${world}`)!;
    const worn = this.p.loadout.hat === hat.id;
    return h(
      'button',
      {
        class: `ch-trophy ${times ? '' : 'locked'} ${worn ? 'on' : ''}`,
        disabled: !times,
        title: times ? (worn ? 'You are wearing it' : 'Wear this hat') : 'Not beaten yet',
        onclick: () => {
          g.profile.equip('hat', worn ? 'hat.none' : hat.id);
          audio.ui('click');
          this.clubhouse();
        },
      },
      skinSwatch(hat, 74),
      h('b', {}, BOSS_NAMES[world]),
      h('small', {}, times ? (worn ? 'Wearing it' : `Beaten ${times}×`) : 'Not beaten yet'),
    );
  }

  clubhouse(): void {
    const g = this.game;
    const hp = this.p.hopper;
    const dust = dustBalance(hp);
    const upgrades = UPGRADE_IDS.map((id, i) => {
      const u = UPGRADES[id];
      const rank = upgradeRank(hp, id);
      const cost = u.costs[rank];
      const maxed = cost === undefined;
      return h(
        'div',
        { class: `ch-up card2 ${maxed ? 'maxed' : ''}`, style: `--hue:${(i * 57) % 360}` },
        h('div', { class: 'ch-up-ic' }, u.icon),
        h('div', { class: 'ch-up-name' }, u.name),
        h('div', { class: 'ch-up-desc' }, u.desc),
        h(
          'div',
          { class: 'ch-pips', title: `Rank ${rank} of ${u.costs.length}` },
          ...u.costs.map((_, k) => h('i', { class: k < rank ? 'on' : '' })),
        ),
        h(
          'button',
          {
            class: `btn small ch-buy ${maxed ? '' : 'primary'}`,
            disabled: maxed || dust < cost,
            onclick: () => {
              const err = g.profile.buyUpgrade(id);
              if (err) g.ui.toast(err, 'bad');
              else {
                audio.fanfare(false);
                g.ui.toast(`${u.icon} ${u.name} upgraded!`, 'good');
                this.clubhouse();
              }
            },
          },
          maxed ? [icon('check', 16), 'Maxed'] : [icon('dust', 16), String(cost)],
        ),
      );
    });
    const discovered = TRINKET_IDS.filter((t) => hp.discovered.includes(t));
    const kept =
      hp.keepsake && hp.keepsake in TRINKETS ? TRINKETS[hp.keepsake as keyof typeof TRINKETS] : null;
    // Shelf of every trinket: found ones can be equipped (click again to take it off);
    // undiscovered ones show as locked slots.
    const keepsakes = h(
      'div',
      { class: 'ch-shelf' },
      ...TRINKET_IDS.map((t) => {
        const found = discovered.includes(t);
        const on = hp.keepsake === t;
        return h(
          'button',
          {
            class: `ch-trinket ${on ? 'on' : ''} ${found ? '' : 'locked'}`,
            disabled: !found,
            title: found
              ? `${TRINKETS[t].name} — ${TRINKETS[t].desc}${on ? ' (click to unequip)' : ''}`
              : 'Not discovered yet: find it during a run',
            'aria-label': found ? TRINKETS[t].name : 'Not discovered yet',
            onclick: () => {
              g.profile.setKeepsake(on ? null : t);
              this.clubhouse();
            },
          },
          found ? TRINKETS[t].icon : icon('lock', 16),
        );
      }),
    );
    const best =
      hp.bestStage > SKELETON.length ? `${hp.bestStage} stages` : `${hp.bestStage}/${SKELETON.length}`;
    g.ui.showScreen(
      h(
        'div',
        { class: 'screen ch2' },
        this.header('The Clubhouse', () => this.mainMenu()),
        h(
          'section',
          { class: 'ch-hero card2' },
          h(
            'div',
            { class: 'ch-planet', 'aria-hidden': 'true' },
            h('i', { class: 'ch-ring' }),
            h('i', { class: 'ch-moon' }),
          ),
          h(
            'div',
            { class: 'ch-intro' },
            h('h2', { class: 'ch-title' }, 'Planet Hopper'),
            h(
              'p',
              {},
              'Hop across four planets of brand-new holes that get harder the deeper you go. The team shares its hearts: over par costs hearts, birdies win them back. Pick routes at every fork, collect trinkets, beat each sector’s boss hole and rest at the Wishing Green. Stardust you find is banked here, even when the run ends.',
            ),
            h(
              'div',
              { class: 'ch-stats' },
              h('span', { class: 'ch-dust' }, icon('dust', 22), h('b', {}, String(dust))),
              h('span', {}, h('small', {}, 'Runs'), h('b', {}, String(hp.runs))),
              h('span', {}, h('small', {}, 'Wins'), h('b', {}, String(hp.wins))),
              h('span', {}, h('small', {}, 'Best'), h('b', {}, best)),
            ),
          ),
          h(
            'div',
            { class: 'ch-go' },
            h(
              'button',
              { class: 'btn primary big', 'data-autofocus': '', onclick: () => g.startHopper() },
              icon('play', 22),
              'Start solo run',
            ),
            h(
              'button',
              {
                class: 'btn big',
                onclick: () => {
                  this.multiplayer();
                  g.ui.toast('Host or join a game, then choose Planet Hopper in the lobby', 'info', 4500);
                },
              },
              icon('people', 22),
              'Co-op run',
            ),
            h(
              'div',
              { class: `ch-kept ${kept ? 'on' : ''}` },
              kept ? [h('span', {}, kept.icon), `Keepsake: ${kept.name}`] : 'No keepsake equipped',
            ),
          ),
        ),
        dailyRunCard(hp, dateKey(), {
          play: () => g.startHopper(true),
          copy: this.copyRun,
          board: this.worldBoard(dateKey()),
        }),
        h(
          'div',
          { class: 'ch-sec' },
          h('h3', { class: 'sticker-h' }, 'Weather'),
          h('span', { class: 'ch-sec-note on-tint' }, 'How hard your runs are. Win one to open the next.'),
        ),
        h(
          'div',
          { class: 'ch-storm card2' },
          stormPicker(clampStorm(hp.storm, stormOpen(hp)), stormOpen(hp), (s) => {
            g.profile.setStorm(s);
            audio.ui('click');
            this.clubhouse();
          }),
        ),
        h(
          'div',
          { class: 'ch-sec' },
          h('h3', { class: 'sticker-h' }, 'Your role'),
          h(
            'span',
            { class: 'ch-sec-note on-tint' },
            'Something you’re always good at, and a Club Card only you hold.',
          ),
        ),
        h(
          'div',
          { class: 'ch-role card2' },
          rolePicker(hp.role, (r) => {
            this.pickRole(r);
            this.clubhouse();
          }),
        ),
        h(
          'div',
          { class: 'ch-sec' },
          h('h3', { class: 'sticker-h' }, 'Upgrades'),
          h('span', { class: 'ch-sec-note on-tint' }, 'Permanent · paid with stardust'),
        ),
        h('div', { class: 'ch-grid', 'data-stagger': '' }, ...upgrades),
        h(
          'div',
          { class: 'ch-sec' },
          h('h3', { class: 'sticker-h' }, 'Boss trophies'),
          h(
            'span',
            { class: 'ch-count' },
            `${BOSS_WORLDS.filter((w) => hp.bosses?.[w]).length}/${BOSS_WORLDS.length} beaten`,
          ),
          h('span', { class: 'ch-sec-note on-tint' }, 'Beat a boss to win its hat.'),
        ),
        h('div', { class: 'ch-trophies card2' }, ...BOSS_WORLDS.map((w) => this.trophy(w))),
        h(
          'div',
          { class: 'ch-sec' },
          h('h3', { class: 'sticker-h' }, 'Keepsake'),
          h('span', { class: 'ch-count' }, `${discovered.length}/${TRINKET_IDS.length} found`),
          h(
            'span',
            { class: 'ch-sec-note on-tint' },
            'Start your runs with one trinket you’ve found. In co-op only the host’s counts.',
          ),
        ),
        h(
          'div',
          { class: 'ch-keep card2' },
          keepsakes,
          kept
            ? h(
                'div',
                { class: 'ch-kept-info' },
                h('span', { class: 'ch-kept-ic' }, kept.icon),
                h('div', {}, h('b', {}, kept.name), h('small', {}, kept.desc)),
              )
            : null,
        ),
        h('div', { class: 'ch-sec' }, h('h3', { class: 'sticker-h' }, 'Omens you may meet')),
        h(
          'div',
          { class: 'ch-omens' },
          ...Object.values(OMENS).map((o) =>
            h(
              'div',
              { class: 'ch-omen card2' },
              h('span', { class: 'ch-omen-ic' }, o.icon),
              h('div', {}, h('b', {}, o.name), h('small', {}, o.desc)),
            ),
          ),
        ),
      ),
    );
  }

  /** The lobby's storm level: the host's to pick, unless the Daily Run brings its own. */
  private lobbyWeather(room: RoomState, isHost: boolean): HTMLElement {
    const level = room.dailyRun ? dailyStorm(dateKey()) : (room.storm ?? 0);
    const pick = (storm: number) => {
      this.game.net.send({
        t: 'configure',
        courseId: room.courseId,
        mode: 'hopper',
        chaos: room.chaos,
        storm,
      });
      audio.ui('click');
    };
    return stormPicker(level, room.stormOpen ?? 0, isHost && !room.dailyRun ? pick : undefined);
  }

  private pickRole(role: RoleId): void {
    this.game.profile.setRole(role);
    audio.ui('click');
  }

  private entrantName(e: string, players: SessionPlayer[]): string {
    return e === 'team' ? 'The team' : (players.find((p) => p.id === e)?.name ?? '?');
  }

  /** The podium for a finished game, and what to call when its screen is gone. */
  private podium(score: ScoreState, players: SessionPlayer[]): { el: HTMLElement; dispose(): void } {
    const stand = standings(score, players, this.game.profile.profile.id);
    const view = new Podium(
      stand,
      this.game.settings.reducedMotion,
      ISLAND_DETAIL[this.game.settings.quality],
    );
    return {
      el: h('div', { class: 'res-podium' }, view.canvas, ...view.tags),
      dispose: () => view.dispose(),
    };
  }

  private hopperResults(
    score: ScoreState,
    players: SessionPlayer[],
    grant: Grant | null,
    online: boolean,
  ): void {
    const g = this.game;
    const hs = score.hopper!;
    const won = hs.result === 'won';
    const cleared = hs.stage + (won ? 1 : 0);
    const spec = hs.stages[hs.stage];
    const laps = hs.prestige + (won ? 1 : 0);
    // (In a crew the host scores it and sends it with the rewards.)
    const crewRun = hs.daily && online ? dailyOn(this.p.hopper, hs.daily, 'crew') : null;
    const today = hs.daily ? (online ? crewRun && { run: crewRun, first: true } : g.dailyRun) : null;
    const next = STORMS[hs.storm + 1];
    const opened =
      laps && !hs.daily && hs.storm >= 0 && next && stormOpen(this.p.hopper) === hs.storm + 1
        ? `${next.icon} ${next.name} is open: ${next.rule.toLowerCase()}`
        : null;
    const pos = (hs.stage % SKELETON.length) + 1;
    const combos = activeCombos(hs.trinkets);
    const bought = hs.shopLog.filter((x) => !x.sold);
    const soldFor = hs.shopLog.filter((x) => x.sold).reduce((a, x) => a + x.coins, 0);
    const starsEl = h('div', { class: 'hidden' }, h('span'), h('span'), h('span'));
    const xpNum = h('b', {}, '0');
    const coinNum = h('b', {}, '0');
    const levelEl = h('div', { class: 'lvl big' }, String(grant?.startLevel ?? this.p.level));
    const bar = h('i', { style: `width:${grant ? (grant.startXp / xpToNext(grant.startLevel)) * 100 : 0}%` });
    const lines = h('div', { class: 'res-lines' });
    const unlocks = h('div', { class: 'res-unlocks' });
    const row = (label: string, ...value: (Node | string | null)[]) =>
      h('div', { class: 'hr-row' }, h('span', {}, label), h('div', {}, ...value));
    /** A row with too much in it to share a line. */
    const wideRow = (label: string, ...value: (Node | string | null)[]) => {
      const el = row(label, ...value);
      el.classList.add('wide');
      return el;
    };
    const strokes = score.entrants.map((e) => {
      const card = score.card[e] ?? [];
      const tot = card.reduce<number>((a, b) => a + (b ?? 0), 0);
      const par = card.reduce<number>((a, b, i) => a + (b == null ? 0 : (score.pars[i] ?? 0)), 0);
      const role = hs.roles?.[e];
      return row(
        `${role ? `${ROLES[role].icon} ` : ''}${players.find((p) => p.id === e)?.name ?? '?'}`,
        h('b', {}, `${tot} strokes (${relScore(tot, par)})`),
      );
    });
    const stage = this.podium(score, players);
    const btn = (cls: string, ic: string, label: string, onclick: () => void, key?: string) =>
      h(
        'button',
        { class: `btn big ${cls}`, onclick, ...(key ? { 'data-autofocus': '' } : {}) },
        icon(ic, 22),
        label,
        key ? keycap(key) : null,
      );
    g.ui.showScreen(
      h(
        'div',
        { class: `screen results rs2 hop2 ${won ? 'won' : 'lost'}` },
        h(
          'header',
          { class: 'rs-head' },
          h(
            'h1',
            { class: 'rs-title' },
            hs.daily
              ? won
                ? 'Daily Run complete!'
                : 'Daily Run over'
              : won
                ? laps > 1
                  ? `${laps} laps, cashed out!`
                  : 'Every planet conquered!'
                : 'Run over',
          ),
          h(
            'div',
            { class: 'rs-sub' },
            h('span', {}, icon('globe', 16), 'Planet Hopper'),
            hs.storm ? h('span', {}, `${STORMS[hs.storm].icon} ${STORMS[hs.storm].name}`) : null,
            won
              ? h('span', {}, `${cleared} stages cleared${laps > 1 ? ` · Prestige ${hs.prestige}` : ''}`)
              : h(
                  'span',
                  {},
                  `Stage ${pos} of ${SKELETON.length}${hs.prestige ? ` · prestige ${hs.prestige}` : ''} · ${WORLD_LABEL[spec?.world ?? 'meadow'] ?? ''} sector`,
                ),
          ),
        ),
        h(
          'div',
          { class: 'rs-body' },
          h(
            'section',
            { class: 'rs-left' },
            h('div', { class: 'rs-stage' }, stage.el),
            h(
              'div',
              { class: 'rs-total card2' },
              h(
                'div',
                { class: 'rs-strokes' },
                h('b', {}, String(cleared)),
                h('span', {}, `stage${cleared === 1 ? '' : 's'} cleared`),
              ),
              heartsEl(Math.max(0, hs.hearts), hs.maxHearts),
            ),
          ),
          h(
            'section',
            { class: 'rs-right' },
            today
              ? h(
                  'div',
                  { class: 'rs-daily card2' },
                  dailyReceipt(
                    today.run,
                    this.copyRun,
                    today.first,
                    this.worldBoard(today.run.date, online ? 'crew' : 'solo'),
                  ),
                )
              : null,
            opened ? h('div', { class: 'rs-opened card2' }, opened) : null,
            h(
              'div',
              { class: 'rs-rewards card2' },
              grant
                ? [
                    // Stardust and any case found share a line.
                    h(
                      'div',
                      { class: 'hr-top' },
                      grant.dust !== undefined
                        ? h(
                            'div',
                            { class: 'hr-dust' },
                            icon('dust', 22),
                            h('b', {}, `+${grant.dust}`),
                            'stardust banked in the Clubhouse',
                          )
                        : null,
                      grant.cases?.length
                        ? h(
                            'button',
                            { class: 'btn hr-cases', onclick: () => this.cases(() => this.mainMenu()) },
                            icon('case', 20),
                            `${grant.cases
                              .filter(isCaseId)
                              .map((id) => CASES[id].name)
                              .join(', ')} found! Open it in Cases`,
                            icon('right', 18),
                          )
                        : null,
                    ),
                    h(
                      'div',
                      { class: 'rs-level' },
                      levelEl,
                      h(
                        'div',
                        { class: 'rs-xp' },
                        h('div', { class: 'xpbar big' }, bar),
                        h(
                          'div',
                          { class: 'rs-nums' },
                          h('span', { class: 'rs-num xp' }, '+', xpNum, ' XP'),
                          h('span', { class: 'rs-num coin' }, icon('coin', 20), '+', coinNum),
                        ),
                      ),
                    ),
                    lines,
                    unlocks,
                  ]
                : h('div', { class: 'muted' }, online ? 'Waiting for rewards from the host…' : 'No rewards'),
            ),
            h(
              'div',
              { class: 'rs-card card2 hr-run' },
              h('h3', { class: 'hr-h' }, 'The run'),
              row('Hearts', heartsEl(Math.max(0, hs.hearts), hs.maxHearts)),
              hs.prestige || laps > 1
                ? row('Prestige', h('b', {}, `${hs.prestige} (${laps} laps won)`))
                : null,
              row('Stardust found', icon('dust', 16), h('b', {}, String(hs.dust))),
              wideRow(
                'Shop coins',
                icon('coin', 16),
                h(
                  'b',
                  {},
                  `${hs.coinsEarned} picked up${soldFor ? ` + ${soldFor} from sales` : ''} · ${hs.coinsSpent} spent · ${hs.coins} left`,
                ),
              ),
              bought.length
                ? wideRow(
                    'Shop',
                    ...bought.map((x) => {
                      const p = x.item.startsWith('card:')
                        ? CARDS[x.item.slice(5) as CardId]
                        : POWERUPS[x.item as PowerupId];
                      return h(
                        'span',
                        { class: 'receipt-item', title: p?.desc ?? '' },
                        `${p?.icon ?? '🛒'} ${p?.name ?? x.item} −${x.coins}`,
                      );
                    }),
                  )
                : null,
              wideRow(
                'Trinkets',
                ...(hs.trinkets.length
                  ? [
                      ...hs.trinkets.map((t) => trinketChip(t, true, hs.levels?.[t] ?? 1)),
                      ...combos.map((c) => comboChip(c)),
                    ]
                  : [h('span', { class: 'muted' }, 'none')]),
              ),
              ...strokes,
            ),
            awardsEl(score, (e) => this.entrantName(e, players)),
          ),
        ),
        h(
          'div',
          { class: 'rs-actions' },
          online
            ? btn('primary', 'people', 'Back to lobby', () => g.returnToLobby(), 'select')
            : hs.daily
              ? btn('primary', 'refresh', 'Practise it again', () => g.startHopper(true), 'select')
              : btn('primary', 'refresh', 'New run', () => g.startHopper(), 'select'),
          online
            ? btn('', 'door', 'Leave', () => g.leaveOnline())
            : btn('', 'globe', 'Clubhouse', () => {
                g.goMenu();
                this.clubhouse();
              }),
          !online ? btn('', 'home', 'Menu', () => g.goMenu()) : null,
        ),
      ),
    );
    g.ui.onLeave(stage.dispose);
    if (grant) void this.animateGrant(grant, starsEl, xpNum, coinNum, levelEl, bar, lines, unlocks);
  }

  /** Stars pop in, XP bar fills (with level-ups), then reward lines and unlocks. */
  async animateGrant(
    grant: Grant,
    starsEl: HTMLElement,
    xpNum: HTMLElement,
    coinNum: HTMLElement,
    levelEl: HTMLElement,
    bar: HTMLElement,
    lines: HTMLElement,
    unlocks: HTMLElement,
  ): Promise<void> {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, this.game.settings.reducedMotion ? 0 : ms));
    await wait(400);
    for (let i = 0; i < 3; i++) {
      if (grant.stars[i]) {
        starsEl.children[i].classList.add('on');
        audio.pickup('gem');
        await wait(350);
      }
    }
    // XP and coins sit side by side, so a long run's rewards still fit on one screen.
    lines.append(
      h(
        'div',
        { class: 'rs-col' },
        ...grant.xpItems.map((x) =>
          h('div', { class: 'line' }, h('span', {}, x.label), h('b', {}, `+${x.xp} XP`)),
        ),
      ),
      h(
        'div',
        { class: 'rs-col' },
        ...grant.coinItems.map((c) =>
          h(
            'div',
            { class: 'line coin' },
            h('span', {}, c.label),
            h('b', {}, `+${c.coins}`, icon('coin', 14)),
          ),
        ),
      ),
    );
    void tweenNumber(coinNum, 0, grant.coinsTotal, 900);
    // Fill XP bar through every level gained.
    let level = grant.startLevel;
    let xp = grant.startXp;
    let remaining = grant.xpTotal;
    void tweenNumber(xpNum, 0, grant.xpTotal, 1200, () => audio.xpTick());
    while (remaining > 0) {
      const need = xpToNext(level);
      const add = Math.min(remaining, need - xp);
      xp += add;
      remaining -= add;
      bar.style.transition = this.game.settings.reducedMotion ? 'none' : 'width 0.6s ease-out';
      bar.style.width = `${(xp / need) * 100}%`;
      await wait(650);
      if (xp >= need) {
        level++;
        xp = 0;
        levelEl.textContent = String(level);
        levelEl.classList.add('pop');
        audio.levelUp();
        this.game.ui.toast(`Level up! You are now level ${level}`, 'good');
        bar.style.transition = 'none';
        bar.style.width = '0%';
        await wait(150);
      }
    }
    for (const id of grant.achievements)
      unlocks.append(
        h('div', { class: 'unlock ach' }, icon('medal', 18), `Achievement: ${achievementName(id)}`),
      );
    for (const id of grant.unlocked) {
      const c = COSMETIC_BY_ID.get(id);
      if (c)
        unlocks.append(
          h(
            'div',
            { class: 'unlock' },
            h('i', { class: 'swatch', style: `background:${c.color}` }),
            `New ${c.slot}: ${c.name}`,
          ),
        );
    }
    if (grant.newCollectibles.length)
      unlocks.append(
        h(
          'div',
          { class: 'unlock' },
          icon('gem', 18),
          `${grant.newCollectibles.length} new collectible${grant.newCollectibles.length > 1 ? 's' : ''} added to your collection`,
        ),
      );
  }
}

type Settings = import('../core/settings').Settings;
