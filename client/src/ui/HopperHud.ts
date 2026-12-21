import {
  CARDS,
  CARD_PRICE,
  COMBOS,
  MAX_CARD_LEVEL,
  MAX_PICKED_CARDS,
  OMENS,
  STORMS,
  WRONGS,
  POWERUPS,
  POWERUP_IDS,
  PRESTIGE,
  REWARDS,
  ROLES,
  SKELETON,
  TRINKETS,
  activeCombos,
  cardName,
  isCurse,
  maxLevelOf,
  sellPrice,
  type CardId,
  type ChoiceOption,
  type HeldCard,
  type HopperState,
  type ScoreState,
  type TrinketId,
} from '@ppp/shared';
import { cardArt } from './CardHand';
import { h, clear, pulse } from './dom';
import { icon } from './icons';
import { holeShot } from '../rendering/holeShot';
import type { SessionPlayer } from '../core/Session';

export const WORLD_LABEL: Record<string, string> = {
  meadow: '🌼 Meadow',
  candy: '🍭 Candy',
  frozen: '❄️ Frozen',
  clockwork: '⚙️ Clockwork',
  space: '🪐 Space',
  sakura: '🌸 Sakura',
  lagoon: '🏝️ Lagoon',
  temple: '🏯 Sky Temple',
};

/** Vote countdown line: the plain auto-pick timer, or the majority hint once the host cut it. */
export function choiceTimerText(seconds: number, majority: boolean): string {
  return majority ? `Majority reached, deciding in ${seconds}s` : `Auto-picks in ${seconds}s`;
}

/** Hearts as icons (compact count when there are many). */
export function heartsEl(hearts: number, max: number): HTMLElement {
  const el = h('span', { class: 'hop-hearts', title: `${hearts} / ${max} hearts` });
  if (max <= 12)
    for (let i = 0; i < max; i++) el.append(h('i', { class: i < hearts ? 'on' : '' }, icon('heart', 20)));
  else el.append(h('i', { class: 'on' }, icon('heart', 20)), h('b', {}, `${hearts}/${max}`));
  return el;
}

export function trinketChip(id: keyof typeof TRINKETS, big = false, level = 1): HTMLElement {
  const t = TRINKETS[id];
  const lv = Math.max(1, Math.min(maxLevelOf(id), level));
  return h(
    'span',
    {
      class: `trinket ${big ? 'big' : ''} ${t.rare ? 'rare' : ''} ${t.curse ? 'cursed' : ''} ${lv > 1 ? `lv${lv}` : ''}`,
      title: `${t.curse ? 'Cursed: ' : ''}${t.name}${lv > 1 ? ` Lv${lv}` : ''} — ${t.levels[lv - 1]}`,
    },
    t.icon,
    lv > 1 ? h('b', { class: 'tlv' }, String(lv)) : null,
  );
}

/** Combo chips for the run bar and results. */
export function comboChip(id: keyof typeof COMBOS): HTMLElement {
  const c = COMBOS[id];
  return h(
    'span',
    {
      class: 'combo-chip',
      title: `${c.name} (${TRINKETS[c.needs[0]].icon} + ${TRINKETS[c.needs[1]].icon}) — ${c.desc}`,
    },
    c.icon,
  );
}

/** What picking up a card would do to this player's hand. */
export function cardOffer(
  card: CardId,
  hs: HopperState,
  me: string,
): { kind: 'new' | 'plus' | 'maxed' | 'swap'; held: HeldCard[] } {
  const hand = hs.hands[me] ?? [];
  const own = hs.roles[me] ? ROLES[hs.roles[me]].card : null;
  const picked = hand.filter((c) => c.card !== own);
  const same = hand.find((c) => c.card === card);
  const kind = same
    ? same.level >= MAX_CARD_LEVEL
      ? 'maxed'
      : 'plus'
    : picked.length >= MAX_PICKED_CARDS
      ? 'swap'
      : 'new';
  return { kind, held: picked };
}

/** Card content for one fork route or trinket option. */
export function optionCard(o: ChoiceOption, hs?: HopperState, me = ''): (HTMLElement | null)[] {
  if (o.card && hs) {
    const def = CARDS[o.card];
    const { kind } = cardOffer(o.card, hs, me);
    const plus = kind === 'plus' || kind === 'maxed';
    return [
      h(
        'div',
        { class: 'tc-ribbon' },
        plus ? (kind === 'maxed' ? 'You have this' : 'Stronger') : 'Club Card',
      ),
      cardArt(o.card, 'co-art'),
      h('div', { class: 'oc-name' }, cardName(o.card, plus ? 2 : 1)),
      h('div', { class: 'oc-desc' }, plus ? (def.plus ?? def.desc) : def.desc),
    ];
  }
  if (o.action === 'keep')
    return [
      h('div', { class: 'tc-ribbon' }, 'No thanks'),
      h('div', { class: 'co-hand' }, ...(hs?.hands[me] ?? []).map((c) => cardArt(c.card, 'co-mini'))),
      h('div', { class: 'oc-name' }, 'Keep my hand'),
      h('div', { class: 'oc-desc' }, 'Leave these cards and play on.'),
    ];
  if (o.action) {
    const next = (hs?.prestige ?? 0) + 1;
    return o.action === 'prestige'
      ? [
          h('div', { class: 'oc-icon' }, '🌟'),
          h('div', { class: 'oc-name' }, `Prestige ${next}`),
          h(
            'div',
            { class: 'oc-desc' },
            `Another ${SKELETON.length} stages, far harder than the last lap. Bonus +${PRESTIGE.bonusDust * next} stardust and +${PRESTIGE.bonusCoins * next} coins now, and everything pays ${Math.round(PRESTIGE.dustPerLoop * next * 100)}% more stardust. More cases and rare trinkets.`,
          ),
          h(
            'div',
            { class: 'oc-omen bad' },
            `🔥 The planets take ${PRESTIGE.sacrifice(next)} random trinkets and 1 max heart`,
          ),
          h('div', { class: 'oc-omen bad' }, '☠️ Lose and the run ends (your stardust is still banked)'),
        ]
      : [
          h('div', { class: 'oc-icon' }, '🏁'),
          h('div', { class: 'oc-name' }, 'Cash out'),
          h('div', { class: 'oc-desc' }, 'End the run here as a win and bank everything.'),
          h('div', { class: 'oc-omen clear' }, '✅ Safe'),
        ];
  }
  if (o.trinket) {
    const t = TRINKETS[o.trinket];
    const lv = o.level ?? 1;
    return [
      h(
        'div',
        { class: 'tc-ribbon' },
        t.curse ? 'Cursed' : lv > 1 ? `Level up · Lv${lv}` : t.rare ? 'Rare' : 'Trinket',
      ),
      h('div', { class: 'tc-medal' }, h('span', { class: 'oc-icon' }, t.icon)),
      h(
        'div',
        { class: 'oc-name' },
        t.name,
        // (Kept for the cursed card's look and for screen readers; the ribbon says it too.)
        t.curse ? h('small', { class: 'curse-tag sr' }, ' CURSED') : null,
      ),
      h('div', { class: 'oc-desc' }, t.levels[lv - 1]),
      t.curse
        ? null
        : h(
            'div',
            { class: 'oc-pips', title: `Level ${lv} of 3` },
            ...[1, 2, 3].map((k) => h('i', { class: k <= lv ? 'on' : '' })),
          ),
      ...comboHints(o.trinket, hs),
    ];
  }
  const rw = o.reward ? REWARDS[o.reward] : null;
  const om = o.omen ? OMENS[o.omen] : null;
  const wrong = o.spec?.wrong ? WRONGS[o.spec.wrong] : null;
  const world = o.spec?.world ?? 'meadow';
  const sky = WORLD_SKY[world] ?? WORLD_SKY.meadow;
  return [
    // A postcard of the hole behind this door: its world's sky, its planet, and a map of it.
    h(
      'div',
      {
        class: `rc-scene${wrong ? ` wrong w-${wrong.id}` : ''}`,
        style: `--sky1:${sky[0]};--sky2:${sky[1]};--orb1:${sky[2]};--orb2:${sky[3]}`,
      },
      h('span', { class: 'rc-planet' }),
      o.spec && hs ? holeShot(hs.seed, hs.stage + 1, o.spec) : null,
      h('span', { class: 'rc-world' }, WORLD_LABEL[world] ?? world),
      o.par ? h('span', { class: 'rc-par' }, `Par ${o.par}`) : null,
      om ? h('span', { class: 'rc-stamp', title: `${om.name}: ${om.desc}` }, om.icon) : null,
      wrong ? h('span', { class: 'rc-wrong' }, 'Wrong Golf') : null,
    ),
    h(
      'div',
      { class: 'rc-body' },
      o.name ? h('div', { class: 'rc-name' }, o.name) : null,
      h(
        'div',
        { class: 'rc-prize' },
        h('span', { class: 'rc-prize-icon' }, rw?.icon ?? '⛳'),
        h('span', {}, h('b', {}, rw?.name ?? 'Plain route'), h('small', {}, rw?.desc ?? '')),
      ),
      wrong
        ? h(
            'div',
            { class: 'oc-omen wrong' },
            h('b', {}, `${wrong.icon} ${wrong.name}`),
            h('span', {}, wrong.desc),
            h('em', {}, '✨ Double stardust'),
          )
        : h(
            'div',
            { class: `oc-omen ${om ? 'bad' : 'clear'}` },
            om ? `${om.icon} ${om.name}: ${om.desc}` : '☀️ Clear skies',
          ),
    ),
  ];
}

/** Each world's postcard sky (top, bottom) and planet colours (light, dark). */
const WORLD_SKY: Record<string, [string, string, string, string]> = {
  meadow: ['#4aa8ff', '#d9f1ff', '#8fe07a', '#3d9a3a'],
  candy: ['#ff8fd0', '#ffe6f4', '#ffd0ea', '#ff5fa2'],
  frozen: ['#6fb2ff', '#e3f1fb', '#ffffff', '#7fb6e6'],
  clockwork: ['#d98c5f', '#fbe0c3', '#f2c27a', '#b5651d'],
  space: ['#05051a', '#3a2a7e', '#b39bff', '#4b2bb0'],
  sakura: ['#6f8fe0', '#ffe3ea', '#ffc2d6', '#e57aa0'],
  lagoon: ['#2f8fe8', '#dff6ff', '#7fe3d8', '#1f9a8a'],
  temple: ['#4f8fe0', '#ffeed8', '#ffe3a3', '#c9963c'],
};

/** "Combo with 🧲!" hints on a trinket card that would complete a pair the team half has. */
/** The trinket card's look: cursed, rare, a level-up, or plain. (Club Cards wear their colour.) */
function trinketLook(o: ChoiceOption): string {
  if (o.card) return `tc co c-${o.card}`;
  if (o.action === 'keep') return 'tc co keep';
  if (!o.trinket) return '';
  const t = TRINKETS[o.trinket];
  return t.curse ? 'tc tc-curse' : (o.level ?? 1) > 1 ? 'tc tc-up' : t.rare ? 'tc tc-rare' : 'tc';
}

function comboHints(t: TrinketId, hs?: HopperState): HTMLElement[] {
  if (!hs) return [];
  return Object.values(COMBOS)
    .filter((c) => c.needs.includes(t) && !hs.trinkets.includes(t))
    .filter((c) => c.needs.every((x) => x === t || hs.trinkets.includes(x)))
    .map((c) => h('div', { class: 'oc-combo' }, `${c.icon} Combo: ${c.name}!`));
}

/**
 * Planet Hopper overlay: the run bar (hearts, stardust, stage, omen, trinkets), the fork /
 * trinket choice cards with co-op votes, and the wind gauge.
 */
export class HopperHud {
  readonly root: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly choice: HTMLElement;
  private readonly wind: HTMLElement;
  private readonly shopBtn: HTMLButtonElement;
  private readonly shopPanel: HTMLElement;
  private shopKey = '';
  /** A card picked with a full hand, waiting for which one it replaces. */
  private swap: { from: 'choice' | 'shop'; card: CardId; option: number } | null = null;
  private lastPlayers: SessionPlayer[] = [];
  private me = '';
  private lastHs: HopperState | null = null;
  private choiceKey = '';
  private barKey = '';
  private deadline = 0;
  private timerEl: HTMLElement | null = null;
  /** A strict majority is on one option (the host has cut the countdown). */
  private majority = false;
  private readonly timer: number;

  constructor(
    parent: HTMLElement,
    private readonly cb: {
      vote(i: number, drop?: CardId): void;
      reroll(): void;
      shop(action: 'buy' | 'sell', item: string, drop?: CardId): void;
    },
  ) {
    this.bar = h('div', { class: 'hop-bar panel' });
    this.shopPanel = h('div', { class: 'hop-shop panel hidden' });
    this.shopBtn = h(
      'button',
      { class: 'btn hop-shop-btn hidden', onclick: () => this.toggleShop() },
      '🛒 Shop',
    );
    this.choice = h('div', { class: 'hop-choice hidden' });
    this.wind = h(
      'div',
      { class: 'hop-wind hidden', title: 'Wind' },
      h('div', { class: 'arrow' }, '➤'),
      h('small', {}, 'wind'),
    );
    this.root = h(
      'div',
      { class: 'hop-layer' },
      this.bar,
      this.wind,
      this.shopBtn,
      this.shopPanel,
      this.choice,
    );
    parent.append(this.root);
    this.timer = window.setInterval(() => this.renderTimer(), 250);
  }

  /** Countdown text, from the host's (authoritative) seconds left. */
  private renderTimer(): void {
    if (!this.timerEl || !this.deadline) return;
    const s = Math.max(0, Math.ceil((this.deadline - performance.now()) / 1000));
    this.timerEl.textContent = choiceTimerText(s, this.majority);
    this.timerEl.classList.toggle('hop-majority', this.majority);
  }

  update(score: ScoreState, players: SessionPlayer[], myId: string): void {
    const hs = score.hopper;
    if (!hs) return;
    this.lastHs = hs;
    this.lastPlayers = players;
    this.me = myId;
    this.renderBar(hs);
    this.renderChoice(hs, players, myId);
    this.renderShop(hs);
  }

  /** Take a card: straight away, or after choosing which one of a full hand it replaces. */
  private takeCard(from: 'choice' | 'shop', card: CardId, option: number, drop?: CardId): void {
    const hs = this.lastHs!;
    if (!drop && cardOffer(card, hs, this.me).kind === 'swap') this.swap = { from, card, option };
    else {
      this.swap = null;
      if (from === 'choice') this.cb.vote(option, drop);
      else this.cb.shop('buy', `card:${card}`, drop);
    }
    this.renderChoice(hs, this.lastPlayers, this.me);
    this.renderShop(hs);
    // On a small screen the question comes up below the edge.
    (from === 'choice' ? this.choice : this.shopPanel)
      .querySelector('.co-swap')
      ?.scrollIntoView({ block: 'nearest' });
  }

  /** "Your hand is full": the cards one of which has to go. */
  private swapRow(from: 'choice' | 'shop', hs: HopperState): HTMLElement | null {
    const s = this.swap;
    if (!s || s.from !== from) return null;
    return h(
      'div',
      { class: 'co-swap' },
      h('b', {}, `Your hand is full. Swap ${CARDS[s.card].name} for:`),
      ...cardOffer(s.card, hs, this.me).held.map((c) =>
        h(
          'button',
          { class: 'btn small', onclick: () => this.takeCard(from, s.card, s.option, c.card) },
          cardArt(c.card, 'co-mini'),
          cardName(c.card, c.level),
        ),
      ),
    );
  }

  /** Rest-stop shop: open/close the panel. */
  toggleShop(open = this.shopPanel.classList.contains('hidden')): void {
    this.shopPanel.classList.toggle('hidden', !open);
    if (open) {
      this.shopKey = '';
      if (this.lastHs) this.renderShop(this.lastHs);
      pulse(this.shopPanel, 'pop');
    }
  }

  get shopVisible(): boolean {
    return !this.shopPanel.classList.contains('hidden');
  }

  private renderShop(hs: HopperState): void {
    const spec = hs.stages[hs.stage];
    const open = spec?.kind === 'rest' && hs.result === 'running';
    this.shopBtn.classList.toggle('hidden', !open);
    this.shopBtn.textContent = `🛒 Shop · 🪙 ${hs.coins}`;
    if (!open) {
      if (this.swap?.from === 'shop') this.swap = null;
      this.shopPanel.classList.add('hidden');
      return;
    }
    if (this.shopPanel.classList.contains('hidden')) return;
    const key = JSON.stringify([
      hs.coins,
      hs.boosts,
      hs.trinkets,
      hs.levels,
      hs.rerolls,
      hs.hearts,
      hs.stock,
      hs.hands[this.me],
      this.swap,
    ]);
    if (key === this.shopKey) return;
    this.shopKey = key;
    clear(this.shopPanel);
    const buy = POWERUP_IDS.map((id) => {
      const p = POWERUPS[id];
      const waiting = hs.boosts.includes(id);
      return h(
        'button',
        {
          class: `shop-item ${waiting ? 'owned' : ''}`,
          disabled: waiting || hs.coins < p.price,
          title: p.desc,
          onclick: () => this.cb.shop('buy', id),
        },
        h('span', { class: 'si-icon' }, p.icon),
        h('span', { class: 'si-name' }, p.name),
        h('span', { class: 'si-desc' }, p.desc),
        h('span', { class: 'si-price' }, waiting ? '✓ Ready' : `🪙 ${p.price}`),
      );
    });
    const cards = hs.stock.map((card) => {
      const { kind } = cardOffer(card, hs, this.me);
      const def = CARDS[card];
      return h(
        'button',
        {
          class: `shop-item card-item ${kind === 'maxed' ? 'owned' : ''} ${this.swap?.from === 'shop' && this.swap.card === card ? 'picked' : ''}`,
          disabled: kind === 'maxed' || hs.coins < CARD_PRICE,
          title: def.desc,
          onclick: () => this.takeCard('shop', card, 0),
        },
        cardArt(card, 'si-icon'),
        h('span', { class: 'si-name' }, cardName(card, kind === 'plus' || kind === 'maxed' ? 2 : 1)),
        h('span', { class: 'si-desc' }, kind === 'plus' ? `Makes yours stronger. ${def.plus}` : def.desc),
        h('span', { class: 'si-price' }, kind === 'maxed' ? '✓ Yours' : `🪙 ${CARD_PRICE}`),
      );
    });
    const sell = hs.trinkets.map((t) => {
      const lv = hs.levels?.[t] ?? 1;
      return h(
        'button',
        {
          class: `shop-item sell ${isCurse(t) ? 'cursed' : ''}`,
          title: `Sell ${TRINKETS[t].name}${isCurse(t) ? ' (gets rid of the curse)' : ''}`,
          onclick: () => this.cb.shop('sell', t),
        },
        trinketChip(t, true, lv),
        h('span', { class: 'si-name' }, TRINKETS[t].name, lv > 1 ? ` Lv${lv}` : ''),
        h('span', { class: 'si-price' }, `+🪙 ${sellPrice(t, lv)}`),
      );
    });
    this.shopPanel.append(
      h(
        'div',
        { class: 'shop-head' },
        h('b', {}, '🛒 Rest-stop shop'),
        h('span', { class: 'shop-coins hop-chip' }, icon('coin', 16), String(hs.coins)),
        h('button', { class: 'btn small', onclick: () => this.toggleShop(false) }, '✕'),
      ),
      h(
        'div',
        { class: 'shop-sub' },
        'Coins you picked up this run. Powerups work once; the team shares the wallet.',
      ),
      h('div', { class: 'shop-grid' }, ...buy),
    );
    if (cards.length)
      this.shopPanel.append(
        h('div', { class: 'shop-sub' }, 'Club Cards, just for you:'),
        h('div', { class: 'shop-grid' }, ...cards),
        ...[this.swapRow('shop', hs)].filter((x) => x !== null),
      );
    if (sell.length)
      this.shopPanel.append(
        h('div', { class: 'shop-sub' }, 'Sell a trinket (curses too):'),
        h('div', { class: 'shop-grid sell' }, ...sell),
      );
  }

  private renderBar(hs: HopperState): void {
    const spec = hs.stages[hs.stage];
    const key = JSON.stringify([
      hs.hearts,
      hs.maxHearts,
      hs.dust,
      hs.trinkets,
      hs.levels,
      hs.stage,
      hs.rerolls,
      hs.secondWind,
      hs.coins,
      hs.prestige,
      hs.boosts,
    ]);
    if (key === this.barKey) return;
    const heartsChanged = this.barKey !== '' && JSON.parse(this.barKey)[0] !== hs.hearts;
    this.barKey = key;
    clear(this.bar);
    const pos = (hs.stage % SKELETON.length) + 1;
    const kind = spec?.kind === 'boss' ? '☠️ Boss' : spec?.kind === 'rest' ? '🌿 Rest stop' : `Stage ${pos}`;
    const combos = activeCombos(hs.trinkets);
    const omen = spec?.omen ? OMENS[spec.omen] : spec?.wrong ? WRONGS[spec.wrong] : null;
    const parts: (HTMLElement | null)[] = [
      h(
        'div',
        { class: 'hop-row' },
        heartsEl(hs.hearts, hs.maxHearts),
        h(
          'span',
          { class: 'hop-chip hop-dust', title: 'Stardust (banked at the end of the run)' },
          icon('dust', 16),
          String(hs.dust),
        ),
        h(
          'span',
          { class: 'hop-chip hop-coins', title: 'Shop coins (spend them at rest stops)' },
          icon('coin', 16),
          String(hs.coins),
        ),
        hs.rerolls > 0
          ? h(
              'span',
              { class: 'hop-chip hop-small', title: 'Rerolls left' },
              icon('refresh', 15),
              String(hs.rerolls),
            )
          : null,
        hs.secondWind ? h('span', { class: 'hop-chip hop-small', title: 'Second Wind ready' }, '🔥') : null,
        hs.prestige > 0
          ? h(
              'span',
              { class: 'hop-prestige', title: `Prestige ${hs.prestige}: harder holes, richer loot` },
              `🌟${hs.prestige}`,
            )
          : null,
      ),
      h(
        'div',
        { class: 'hop-row hop-meta' },
        h(
          'span',
          {},
          `${WORLD_LABEL[spec?.world ?? 'meadow'] ?? ''} · Sector ${(spec?.sector ?? 0) + 1}/4 · ${kind} of ${SKELETON.length}`,
        ),
        hs.daily ? h('span', { class: 'hop-storm' }, '📅 Daily Run') : null,
        hs.storm
          ? h(
              'span',
              { class: 'hop-storm', title: STORMS[hs.storm].rule },
              `${STORMS[hs.storm].icon} ${STORMS[hs.storm].name}`,
            )
          : null,
      ),
      spec?.boosts?.length
        ? h(
            'div',
            { class: 'hop-boosts' },
            ...spec.boosts.map((b) =>
              h('span', { title: POWERUPS[b].desc }, `${POWERUPS[b].icon} ${POWERUPS[b].name}`),
            ),
          )
        : null,
      omen
        ? h('div', { class: 'hop-omen', title: omen.desc }, `${omen.icon} ${omen.name} — ${omen.desc}`)
        : null,
      hs.trinkets.length
        ? h(
            'div',
            { class: 'hop-trinkets' },
            ...hs.trinkets.map((t) => trinketChip(t, false, hs.levels?.[t] ?? 1)),
            ...combos.map((c) => comboChip(c)),
          )
        : null,
    ];
    this.bar.append(...parts.filter((x): x is HTMLElement => x !== null));
    if (heartsChanged) pulse(this.bar, 'pop');
  }

  private renderChoice(hs: HopperState, players: SessionPlayer[], myId: string): void {
    const c = hs.choice;
    if (!c) {
      this.choice.classList.add('hidden');
      if (this.swap?.from === 'choice') this.swap = null;
      this.choiceKey = '';
      this.timerEl = null;
      return;
    }
    const key = JSON.stringify([c.kind, c.options, c.votes, hs.rerolls, c.majority, this.swap]);
    if (c.secondsLeft >= 0) this.deadline = performance.now() + c.secondsLeft * 1000;
    this.majority = c.majority !== undefined && c.secondsLeft >= 0;
    if (key === this.choiceKey) return;
    const fresh = this.choiceKey === '';
    this.choiceKey = key;
    clear(this.choice);
    const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '?';
    const mine = c.votes[myId];
    const multi = players.length > 1;
    const cards = c.options.map((o, i) => {
      const voters = Object.entries(c.votes)
        .filter(([, v]) => v === i)
        .map(([id]) => id);
      return h(
        'button',
        {
          class: `hop-card k-${c.kind} ${(this.swap ? this.swap.option : mine) === i ? 'picked' : ''} ${o.omen ? 'omened' : ''} ${o.spec?.wrong ? 'wronged' : ''} ${trinketLook(o)}`,
          onclick: () => {
            if (o.card) return this.takeCard('choice', o.card, i);
            this.swap = null;
            this.cb.vote(i);
          },
        },
        ...optionCard(o, hs, myId),
        multi && voters.length
          ? h(
              'div',
              { class: 'oc-votes' },
              ...voters.map((v) => h('span', {}, v === myId ? 'You' : nameOf(v))),
            )
          : null,
      );
    });
    this.timerEl = c.secondsLeft >= 0 ? h('span', { class: 'muted' }) : null;
    this.choice.append(
      h(
        'div',
        { class: 'hop-choice-title' },
        c.kind === 'route' ? '🔀 ' : c.kind === 'prestige' ? '🏆 ' : c.kind === 'card' ? '🃏 ' : '🎁 ',
        c.title,
      ),
      h(
        'div',
        { class: 'hop-choice-sub' },
        c.kind === 'prestige'
          ? multi
            ? 'Vote: go round again for prestige, or cash out with the win.'
            : 'Go round again for prestige, or cash out with the win?'
          : c.kind === 'route'
            ? multi
              ? 'Vote for the next hole: its reward is paid when you clear it.'
              : 'Pick the next hole: its reward is paid when you clear it.'
            : c.kind === 'card'
              ? multi
                ? 'Everyone picks one for themselves. You may play one card on every hole.'
                : 'It goes in your hand. You may play one card on every hole.'
              : multi
                ? 'Vote for a trinket for the team — it lasts the whole run.'
                : 'Pick a trinket — it lasts the whole run.',
      ),
      h('div', { class: `hop-cards n${c.options.length}` }, ...cards),
      ...[this.swapRow('choice', hs)].filter((x) => x !== null),
      h(
        'div',
        { class: 'hop-choice-foot' },
        this.timerEl,
        hs.rerolls > 0 && c.kind !== 'prestige'
          ? h('button', { class: 'btn small', onclick: () => this.cb.reroll() }, `🎲 Reroll (${hs.rerolls})`)
          : null,
      ),
    );
    this.choice.classList.remove('hidden');
    this.renderTimer();
    if (fresh) pulse(this.choice, 'pop');
  }

  /** Wind gauge: angle in screen space (radians, 0 = right), or null to hide. */
  setWind(angle: number | null, strength = 0): void {
    this.wind.classList.toggle('hidden', angle === null);
    if (angle === null) return;
    const arrow = this.wind.firstElementChild as HTMLElement;
    arrow.style.transform = `rotate(${angle}rad) scale(${0.8 + strength * 0.5})`;
  }

  get choosing(): boolean {
    return this.choiceKey !== '';
  }

  dispose(): void {
    clearInterval(this.timer);
    this.root.remove();
  }
}
