import {
  CASES,
  CASE_IDS,
  COSMETIC_BY_ID,
  RARITIES,
  RARITY_INFO,
  caseOdds,
  caseSkins,
  caseStock,
  dustBalance,
  isOwned,
  pickCaseSkin,
  type CaseId,
  type CaseOpening,
  type Cosmetic,
  type CosmeticSlot,
} from '@ppp/shared';
import type { Game } from '../core/Game';
import { audio } from '../audio/Audio';
import { skinTexture } from '../rendering/BallView';
import { skinThumb } from '../rendering/caseSkins';
import { stickerCanvas } from '../rendering/stickers';
import { h, clear } from './dom';
import { LockerPreview } from './LockerPreview';
import { icon } from './icons';
import { promptBar, stagger } from './shell';
import { caseFx } from './caseFx';
import { photo, photoNow } from './itemPhoto';
import { CASE_TIMES, CaseStage, caseStill, caseStillNow } from './case3d';

/**
 * v1.11 Cases: the cases you have found on Planet Hopper holes, keys bought with stardust,
 * and the opening reel.
 */

const rarityOf = (c: Cosmetic) => c.rarity ?? 'common';

/**
 * A case for the menus: a picture of the same 3D case the opening uses (case3d.ts), taken once.
 * Until it is ready, the old drawn briefcase stands in.
 */
export function caseArt(id: CaseId, size: 'small' | 'big' = 'small'): HTMLElement {
  const pic = (url: string) =>
    h('div', { class: `case-pic ${size}` }, h('img', { src: url, alt: CASES[id].name, draggable: 'false' }));
  const now = caseStillNow(id);
  if (now) return pic(now);
  const drawn = drawnCase(id, size);
  caseStill(id)
    .then((url) => drawn.replaceWith(pic(url)))
    .catch(() => undefined);
  return drawn;
}

/** A case drawn as a little briefcase in its planet's colours. */
function drawnCase(id: CaseId, size: 'small' | 'big'): HTMLElement {
  const d = CASES[id];
  return h(
    'div',
    {
      class: `case-art ${size}`,
      style: `--c1:${d.color};--c2:${d.color2};--rc:${RARITY_INFO[d.rarity].color}`,
    },
    h('i', { class: 'case-handle' }),
    h('i', { class: 'case-band' }),
    h('span', { class: 'case-icon' }, d.icon),
  );
}

/** A skin thumbnail drawn with the same textures as the game (balls), or a sketch (trail, putter). */
/**
 * What an item looks like: a photo of the real model for balls, putters and hats, a drawing for the
 * rest. Until its photo is taken a drawing stands in. `wait` false: only use a photo that is there
 * already (the reel, where nothing may cost a frame).
 */
export function skinSwatch(c: Cosmetic, px = 64, wait = true): HTMLElement {
  const cv = document.createElement('canvas');
  const s = px * 2;
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d')!;
  const a = c.color,
    b = c.color2 ?? '#ffffff';
  const baked = skinThumb(c.id);
  if (baked) {
    // A picture of the real thing, with the same dark edge as every other swatch.
    const img = new Image();
    img.onload = () => {
      if (c.slot === 'ball') {
        ctx.fillStyle = '#2a1f5c';
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, s * 0.4375, 0, 7);
        ctx.fill();
        // The ball fills 1/1.04 of its picture; the Sky Dragon's leaves room for the dragon.
        const w = s * 0.8736 * (c.id === 'ball.skydragon' ? 1.15 : 1);
        ctx.drawImage(img, (s - w) / 2, (s - w) / 2, w, w);
      } else ctx.drawImage(img, 0, 0, s, s);
    };
    img.src = baked;
  } else if (c.id.endsWith('.none')) {
    ctx.strokeStyle = 'rgba(42, 31, 92, 0.4)';
    ctx.lineWidth = s * 0.07;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.3, 0, 7);
    ctx.moveTo(s * 0.29, s * 0.71);
    ctx.lineTo(s * 0.71, s * 0.29);
    ctx.stroke();
  } else if (c.slot === 'hio' || c.slot === 'victory') {
    drawParty(ctx, s, c);
  } else if (c.slot === 'hat') {
    // Drawn by its photo alone.
  } else if (c.slot === 'sticker') {
    const art = stickerCanvas(c.id);
    if (art) ctx.drawImage(art, s * 0.04, s * 0.04, s * 0.92, s * 0.92);
  } else if (c.slot === 'ball') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.42, 0, 7);
    ctx.clip();
    const tex = skinTexture(c.id);
    const img = tex?.image as CanvasImageSource | undefined;
    if (img) ctx.drawImage(img, -s * 0.1, 0, s * 1.2, s);
    else {
      ctx.fillStyle = a;
      ctx.fillRect(0, 0, s, s);
    }
    // Light from the top left, a soft shadow bottom right.
    const shade = ctx.createRadialGradient(s * 0.36, s * 0.32, s * 0.05, s / 2, s / 2, s * 0.46);
    shade.addColorStop(0, c.fx === 'metal' ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.45)');
    shade.addColorStop(0.45, 'rgba(255,255,255,0)');
    shade.addColorStop(1, 'rgba(20,10,60,0.4)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, s, s);
    ctx.restore();
    ctx.lineWidth = s * 0.035;
    ctx.strokeStyle = '#2a1f5c';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.42, 0, 7);
    ctx.stroke();
  } else if (c.slot === 'trail') {
    const g = ctx.createLinearGradient(s * 0.1, 0, s * 0.9, 0);
    if (c.pattern === 'rainbow') {
      g.addColorStop(0, '#e040fb00');
      ['#e040fb', '#40c4ff', '#4cd97b', '#ffd23f', '#ff5252'].forEach((k, i) =>
        g.addColorStop(0.25 + i * 0.18, k),
      );
    } else {
      g.addColorStop(0, `${b}00`);
      g.addColorStop(0.5, b);
      g.addColorStop(1, a);
    }
    ctx.lineCap = 'round';
    // A soft dark edge, so that white trails show on a white tile.
    const edge = ctx.createLinearGradient(s * 0.1, 0, s * 0.9, 0);
    edge.addColorStop(0, 'rgba(42, 31, 92, 0)');
    edge.addColorStop(1, 'rgba(42, 31, 92, 0.45)');
    ctx.strokeStyle = edge;
    ctx.lineWidth = s * 0.2;
    ctx.beginPath();
    ctx.moveTo(s * 0.1, s * 0.69);
    ctx.bezierCurveTo(s * 0.35, s * 0.24, s * 0.6, s * 0.84, s * 0.85, s * 0.4);
    ctx.stroke();
    ctx.strokeStyle = g;
    for (let i = 0; i < 3; i++) {
      ctx.lineWidth = s * (0.16 - i * 0.04);
      ctx.beginPath();
      ctx.moveTo(s * 0.1, s * (0.7 - i * 0.02));
      ctx.bezierCurveTo(s * 0.35, s * 0.25, s * 0.6, s * 0.85, s * 0.85, s * 0.4);
      ctx.stroke();
    }
    ctx.fillStyle = a;
    ctx.strokeStyle = '#2a1f5c';
    ctx.lineWidth = s * 0.03;
    ctx.beginPath();
    ctx.arc(s * 0.85, s * 0.4, s * 0.11, 0, 7);
    ctx.fill();
    ctx.stroke();
  } else {
    // Putter: shaft, grip and head.
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2a1f5c';
    ctx.lineWidth = s * 0.075;
    ctx.beginPath();
    ctx.moveTo(s * 0.7, s * 0.12);
    ctx.lineTo(s * 0.42, s * 0.74);
    ctx.stroke();
    ctx.strokeStyle = '#eceff1';
    ctx.lineWidth = s * 0.045;
    ctx.stroke();
    ctx.strokeStyle = b;
    ctx.lineWidth = s * 0.08;
    ctx.beginPath();
    ctx.moveTo(s * 0.72, s * 0.08);
    ctx.lineTo(s * 0.64, s * 0.26);
    ctx.stroke();
    ctx.fillStyle = a;
    ctx.strokeStyle = '#2a1f5c';
    ctx.lineWidth = s * 0.035;
    ctx.beginPath();
    ctx.roundRect(s * 0.18, s * 0.68, s * 0.42, s * 0.16, s * 0.05);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = b;
    ctx.fillRect(s * 0.24, s * 0.73, s * 0.3, s * 0.04);
  }
  if (!baked && (wait || photoNow(c.id)))
    photo(c, (pic) => {
      ctx.clearRect(0, 0, s, s);
      if (c.slot === 'ball') {
        ctx.fillStyle = '#2a1f5c';
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, s * 0.4375, 0, 7);
        ctx.fill();
        const w = s * 0.8736;
        ctx.drawImage(pic, (s - w) / 2, (s - w) / 2, w, w);
      } else ctx.drawImage(pic, 0, 0, s, s);
    });
  return h(
    'div',
    {
      class: `skin-swatch r-${rarityOf(c)} ${c.fx ? `fx-${c.fx}` : ''}`,
      style: `--rc:${RARITY_INFO[rarityOf(c)].color};--px:${px}px`,
    },
    cv,
  );
}

/** Hole-in-one effects and victory moves, as they look in the game. */
function drawParty(ctx: CanvasRenderingContext2D, s: number, c: Cosmetic): void {
  const spot = (i: number, n: number, r: number): [number, number] => {
    const a = (i / n) * Math.PI * 2 + 0.3;
    return [s / 2 + Math.cos(a) * r * s, s / 2 + Math.sin(a) * r * s];
  };
  const blob = (x: number, y: number, r: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, r * s, 0, 7);
    ctx.fill();
  };
  const glyph = (text: string, x: number, y: number, size: number, turn = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.font = `${size * s}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = c.color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  const PAPER = ['#ff5252', '#ffd23f', '#40c4ff', '#4cd97b', '#c65bff'];
  switch (c.id) {
    case 'hio.confetti':
      for (let i = 0; i < 22; i++) {
        const [x, y] = spot(i * 5, 22, 0.14 + ((i * 7) % 10) * 0.032);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(i * 1.9);
        ctx.fillStyle = PAPER[i % 5];
        ctx.fillRect(-s * 0.045, -s * 0.025, s * 0.09, s * 0.05);
        ctx.restore();
      }
      return;
    case 'hio.fireworks':
      ctx.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        ctx.strokeStyle = PAPER[i % 2 ? 1 : 0];
        ctx.lineWidth = s * 0.035;
        ctx.beginPath();
        ctx.moveTo(...spot(i, 14, 0.14));
        ctx.lineTo(...spot(i, 14, i % 2 ? 0.3 : 0.4));
        ctx.stroke();
        blob(...spot(i, 14, i % 2 ? 0.36 : 0.45), 0.022, '#ffd23f');
      }
      return;
    case 'hio.hearts':
      glyph('💖', s * 0.42, s * 0.56, 0.5, -0.15);
      glyph('💗', s * 0.74, s * 0.3, 0.28, 0.25);
      return;
    case 'hio.stars':
      glyph('⭐', s * 0.44, s * 0.55, 0.5, -0.12);
      glyph('✨', s * 0.76, s * 0.28, 0.3);
      return;
    case 'hio.petals':
      glyph('🌸', s * 0.42, s * 0.56, 0.48, -0.2);
      glyph('🌸', s * 0.74, s * 0.3, 0.26, 0.5);
      return;
    case 'hio.bubbles':
      for (const [x, y, r] of [
        [0.4, 0.58, 0.24],
        [0.72, 0.36, 0.14],
        [0.68, 0.74, 0.09],
      ]) {
        const g = ctx.createRadialGradient(x * s, y * s, r * s * 0.3, x * s, y * s, r * s);
        g.addColorStop(0, 'rgba(160, 230, 255, 0.15)');
        g.addColorStop(1, 'rgba(64, 180, 240, 0.8)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x * s, y * s, r * s, 0, 7);
        ctx.fill();
        blob((x - r * 0.35) * s, (y - r * 0.4) * s, r * 0.2, '#ffffff');
      }
      return;
  }
  // Victory moves: a ball, and the way it goes.
  const ball = (x: number, y: number, tilt = 0) => {
    ctx.save();
    ctx.translate(x * s, y * s);
    ctx.rotate(tilt);
    blob(0, 0, 0.2, '#2a1f5c');
    blob(0, 0, 0.17, '#fdfcf5');
    ctx.fillStyle = c.color;
    ctx.fillRect(-s * 0.166, -s * 0.045, s * 0.332, s * 0.09);
    ctx.restore();
  };
  ctx.lineCap = 'round';
  ctx.strokeStyle = c.color;
  ctx.lineWidth = s * 0.06;
  const arc = (x: number, y: number, r: number, from: number, to: number) => {
    ctx.beginPath();
    ctx.arc(x * s, y * s, r * s, from, to);
    ctx.stroke();
    // An arrow head at the end.
    const ex = x * s + Math.cos(to) * r * s,
      ey = y * s + Math.sin(to) * r * s;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(to + Math.PI / 2);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.moveTo(s * 0.11, 0);
    ctx.lineTo(-s * 0.03, -s * 0.085);
    ctx.lineTo(-s * 0.03, s * 0.085);
    ctx.fill();
    ctx.restore();
  };
  switch (c.id) {
    case 'victory.spin':
      arc(0.5, 0.5, 0.33, 0.4, 2.7);
      arc(0.5, 0.5, 0.33, 3.5, 5.85);
      return ball(0.5, 0.5, -0.5);
    case 'victory.flip':
      arc(0.5, 0.66, 0.36, Math.PI * 1.02, Math.PI * 1.85);
      return ball(0.5, 0.62, 0.8);
    case 'victory.rocket':
      for (const [x, y, r, k] of [
        [0.5, 0.86, 0.1, '#ffd23f'],
        [0.5, 0.74, 0.13, '#ff9c3f'],
        [0.5, 0.6, 0.15, '#ff5a3f'],
      ] as [number, number, number, string][])
        blob(x * s, y * s, r, k);
      return ball(0.5, 0.36);
    case 'victory.dance':
      for (const [x, f] of [
        [0.14, 1],
        [0.86, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x * s, s * 0.28);
        ctx.quadraticCurveTo((x + 0.13 * f) * s, s * 0.4, x * s, s * 0.5);
        ctx.quadraticCurveTo((x - 0.1 * f) * s, s * 0.6, x * s, s * 0.72);
        ctx.stroke();
      }
      return ball(0.5, 0.5, 0.35);
    default:
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.9);
      ctx.lineTo(s * 0.5, s * 0.74);
      ctx.moveTo(s * 0.3, s * 0.88);
      ctx.lineTo(s * 0.3, s * 0.78);
      ctx.moveTo(s * 0.7, s * 0.88);
      ctx.lineTo(s * 0.7, s * 0.78);
      ctx.stroke();
      return ball(0.5, 0.42);
  }
}

const SLOT_WORD: Partial<Record<CosmeticSlot, string>> = {
  ball: 'Ball',
  trail: 'Trail',
  putter: 'Putter',
  sticker: 'Sticker',
};
const pct = (x: number) => (x >= 0.1 ? `${(x * 100).toFixed(0)}%` : `${(x * 100).toFixed(1)}%`);

export function casesScreen(
  g: Game,
  header: (title: string, back: () => void) => HTMLElement,
  back: () => void,
  start?: CaseId,
): void {
  let sel: CaseId = start ?? CASE_IDS.find((id) => caseStock(g.profile.profile, id).cases > 0) ?? 'meadow';
  const list = h('div', { class: 'cs2-list' });
  const detail = h('div', { class: 'cs2-detail card2' });
  let first = true;

  const render = () => {
    const p = g.profile.profile;
    // The top bar's wallet (keys and refunds change the balance).
    document
      .querySelectorAll('.w-dust .w-num')
      .forEach((el) => (el.textContent = dustBalance(p.hopper).toLocaleString()));
    // Keep keyboard / pad focus on the list when it is rebuilt.
    const listFocused = list.contains(document.activeElement);
    clear(list);
    list.classList.toggle('calm', !first);
    CASE_IDS.forEach((id) => {
      const d = CASES[id];
      const st = caseStock(p, id);
      list.append(
        h(
          'button',
          {
            class: `cs2-case ${id === sel ? 'sel' : ''} ${st.cases ? 'has' : ''}`,
            style: `--rc:${RARITY_INFO[d.rarity].color}`,
            onclick: () => {
              sel = id;
              render();
            },
          },
          caseArt(id),
          h(
            'div',
            { class: 'cs2-case-text' },
            h('b', {}, d.name),
            h('span', { class: 'cs2-rarity' }, RARITY_INFO[d.rarity].label),
          ),
          h(
            'div',
            { class: 'cs2-stock' },
            h('span', { title: 'Cases' }, icon('case', 16), String(st.cases)),
            h('span', { title: 'Keys' }, icon('key', 16), String(st.keys)),
          ),
        ),
      );
    });

    const selEl = listFocused ? list.querySelector<HTMLElement>('.cs2-case.sel') : null;
    if (selEl) {
      selEl.focus({ preventScroll: true });
      if (document.body.dataset.input !== 'mouse') selEl.classList.add('nav-focus');
    }
    clear(detail);
    const d = CASES[sel];
    const st = caseStock(p, sel);
    const dust = dustBalance(p.hopper);
    const odds = caseOdds(sel);
    const skins = caseSkins(sel);
    const owned = skins.filter((s) => isOwned(p, s.id)).length;
    detail.style.setProperty('--rc', RARITY_INFO[d.rarity].color);
    detail.append(
      h(
        'div',
        { class: 'cs2-top' },
        h('div', { class: 'cs2-hero' }, caseArt(sel, 'big')),
        h(
          'div',
          { class: 'cs2-info' },
          h('span', { class: 'cs2-tag' }, `${RARITY_INFO[d.rarity].label} case`),
          h('h2', {}, d.name),
          h(
            'div',
            { class: 'cs2-have' },
            h('span', {}, icon('case', 18), `${st.cases} to open`),
            h('span', {}, icon('key', 18), `${st.keys} key${st.keys === 1 ? '' : 's'}`),
          ),
          h(
            'div',
            { class: 'cs2-actions' },
            h(
              'button',
              {
                class: 'btn primary big',
                disabled: !st.cases || !st.keys,
                onclick: () => {
                  const r = g.profile.openCase(sel);
                  if (typeof r === 'string') return g.ui.toast(r, 'bad');
                  rollReel(g, sel, r, () => {
                    render();
                  });
                },
              },
              icon('case', 22),
              'Open case',
            ),
            h(
              'button',
              {
                class: 'btn big',
                disabled: dust < d.keyPrice,
                title:
                  dust < d.keyPrice
                    ? 'Earn stardust on Planet Hopper runs'
                    : `Buy a key for ${d.keyPrice} stardust`,
                onclick: () => {
                  const err = g.profile.buyCaseKey(sel);
                  if (err) return g.ui.toast(err, 'bad');
                  audio.ui('buy');
                  g.ui.toast(`Bought a ${d.name} key`, 'good');
                  render();
                },
              },
              icon('key', 20),
              'Buy key',
              h('span', { class: 'cs2-price' }, icon('dust', 16), String(d.keyPrice)),
            ),
          ),
          h(
            'p',
            { class: 'cs2-hint' },
            !st.cases
              ? `Find ${d.name}s hidden on ${d.icon} Planet Hopper holes. Anyone in the run who reaches one gets one for everybody.`
              : !st.keys
                ? 'You need a key to open it. Keys cost stardust, earned on Planet Hopper runs.'
                : 'Open it to win one of the skins below.',
          ),
          h(
            'div',
            { class: 'cs2-odds' },
            ...RARITIES.filter((r) => odds[r] > 0).map((r) =>
              h(
                'span',
                { class: 'cs2-odd', style: `--rc:${RARITY_INFO[r].color}` },
                h('b', {}, RARITY_INFO[r].label),
                pct(odds[r]),
              ),
            ),
          ),
        ),
      ),
      h(
        'div',
        { class: 'cs2-contents-head' },
        h('b', {}, 'Contents'),
        h('span', {}, `${owned}/${skins.length} collected · only in this case`),
      ),
      h(
        'div',
        { class: `cs2-grid ${first ? '' : 'calm'}`, 'data-stagger': '' },
        ...[...skins].reverse().map((s) => {
          const have = isOwned(p, s.id);
          return h(
            'div',
            {
              class: `lk-tile cs2-skin ${have ? 'owned' : 'locked'}`,
              style: `--rc:${RARITY_INFO[rarityOf(s)].color}`,
            },
            h('div', { class: 'lk-art' }, skinSwatch(s, 50)),
            h('div', { class: 'lk-tname' }, s.name),
            h('div', { class: 'cs2-sub' }, `${RARITY_INFO[rarityOf(s)].label} ${SLOT_WORD[s.slot] ?? ''}`),
            have ? h('span', { class: 'lk-badge eq', title: 'Owned' }, icon('check', 14)) : null,
          );
        }),
      ),
    );
    stagger(detail);
    first = false;
  };
  render();
  g.ui.showScreen(
    h(
      'div',
      { class: 'screen cs2' },
      header('Cases', back),
      h(
        'p',
        { class: 'cs2-tip' },
        icon('sparkle', 18),
        'Cases hide on Planet Hopper holes. Open them with a key to win skins found nowhere else.',
      ),
      h('div', { class: 'cs2-body' }, list, detail),
      promptBar([
        ['move', 'Move'],
        ['select', 'Select'],
        ['back', 'Back'],
      ]),
    ),
  );
}

/** Reel card for one skin. */
function reelCard(s: Cosmetic): HTMLElement {
  return h(
    'div',
    { class: `reel-card r-${rarityOf(s)}`, style: `--rc:${RARITY_INFO[rarityOf(s)].color}` },
    skinSwatch(s, 50, false),
    h('div', { class: 'rc-name' }, s.name),
  );
}

const tierOf = (s: Cosmetic) => RARITIES.indexOf(rarityOf(s));
const RAINBOW = ['#ff2d95', '#ffc400', '#22e4ff', '#7dff6a', '#b06bff', '#ffffff'];

/** Centre of an element on screen (CSS px). */
function centreOf(el: Element): [number, number] {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

/** Shakes the whole overlay for `ms` (a class on the body; the strength is a CSS variable). */
function shake(g: Game, strength: number, ms: number): void {
  if (g.settings.reducedMotion) return;
  document.body.style.setProperty('--shake', `${strength}px`);
  document.body.classList.remove('case-shake');
  void document.body.offsetWidth;
  document.body.classList.add('case-shake');
  setTimeout(() => document.body.classList.remove('case-shake'), ms);
}

/**
 * The opening (v1.18.1, much louder than before):
 *  1. the case rattles harder and harder, glowing, then bursts open in a flash and a shower of sparks;
 *  2. a strip of the case's skins flies under the marker, blurred with speed, the screen's edges
 *     taking the colour of whatever is passing; as it slows a heartbeat starts, the view leans in,
 *     and it stops just over the edge of a rarer skin, then slides off it onto the drop;
 *  3. a held breath, then the hit: a flash in the drop's colour and the reveal (see `reveal`).
 * Reduced motion keeps the plain reel.
 */
function rollReel(g: Game, id: CaseId, r: CaseOpening, done: () => void): void {
  const d = CASES[id];
  const reduced = g.settings.reducedMotion;
  const fx = caseFx();
  const CARD = 132; // card width + gap, px (matches .reel-card in cases.css)
  const WIN = 64;
  const cards: Cosmetic[] = [];
  for (let i = 0; i < WIN + 8; i++)
    cards.push(i === WIN ? r.skin : pickCaseSkin(id, Math.random(), Math.random()));
  // Teasers: something rarer than the drop right beside it, and now and then a top skin flying past early.
  const better = caseSkins(id).filter((s) => tierOf(s) > tierOf(r.skin));
  // A rarer skin sits right beside the drop: the reel seems to stop on its edge, then slides off it
  // onto the drop, back (it sits after) or on (before). A near miss every time; the odds are
  // untouched, the drop is already decided.
  const side = Math.random() < 0.5 ? 1 : -1;
  if (better.length) cards[WIN + side] = better[Math.floor(Math.random() * better.length)];
  const top = caseSkins(id).filter((s) => tierOf(s) >= 3);
  for (let k = 0; k < 3 && top.length; k++)
    cards[12 + Math.floor(Math.random() * 40)] = top[Math.floor(Math.random() * top.length)];

  const strip = h('div', { class: 'reel-strip' }, ...cards.map(reelCard));
  const marker = h('i', { class: 'reel-marker' });
  const viewport = h('div', { class: 'reel-viewport' }, strip, marker);
  const skipBtn = h('button', { class: 'btn small' }, 'Skip ⏩');
  // The case itself in 3D: it drops in, strains, snaps its latches and throws its lid open.
  const stage = reduced
    ? null
    : new CaseStage(id, { click: () => audio.caseTick(1.6), open: () => startReel() });
  const art = stage?.canvas ?? drawnCase(id, 'big');
  const intro = h('div', { class: 'case-intro case-intro-3d' }, art);
  const box = h(
    'div',
    { class: 'modal case-open', style: `--c1:${d.color};--c2:${d.color2};--under:${d.color}` },
    h('h2', { class: 'center' }, `${d.icon} Opening ${d.name}`),
    reduced ? viewport : intro,
    h('div', { class: 'row center' }, skipBtn),
  );
  g.ui.showOverlay(box);
  audio.ui('click');

  let finished = false;
  let started = false;
  let target = 0;
  let t0 = 0;
  let lastIndex = -1;
  let lastX = 0;
  let lastBeat = 0;
  let building = false;
  const dur = reduced ? 1200 : 7000;
  // It ends 2 to 6 px inside the drop's edge on that side (the card is 120 px wide)...
  const jitter = side * (60 - 2 - Math.random() * 4);
  // ...after first stopping 4 to 10 px over the line on the rarer skin, a beat, and sliding off.
  const creep = reduced ? 0 : side * (10 + Math.random() * 6);
  const pos = (k: number) => {
    if (k < 0.9) return (target + creep) * (1 - Math.pow(1 - k / 0.9, 3.5));
    if (k < 0.93) return target + creep;
    const u = (k - 0.93) / 0.07;
    return target + creep * (1 - u * u * (3 - 2 * u));
  };
  const aim = () => (target = WIN * CARD + CARD / 2 - viewport.clientWidth / 2 + jitter);

  const step = (now: number) => {
    if (finished) return;
    if (!t0) {
      t0 = now;
      aim();
    }
    const k = Math.min(1, (now - t0) / dur);
    const x = pos(k);
    const v = Math.abs(x - lastX);
    lastX = x;
    strip.style.transform = `translateX(${-x}px)`;
    if (!reduced) {
      strip.style.filter = v > 6 ? `blur(${Math.min(7, v / 9).toFixed(1)}px)` : '';
      // The last stretch: heartbeat, the frame leans in.
      const tense = Math.max(0, (k - 0.62) / 0.38);
      if (tense > 0 && !building) {
        building = true;
        audio.caseMusicTense(((1 - k) * dur) / 1000);
      }
      box.style.setProperty('--tense', tense.toFixed(3));
      const beatGap = 620 - tense * 300;
      if (tense > 0 && now - lastBeat > beatGap && k < 0.94) {
        lastBeat = now;
        audio.caseThump();
        viewport.classList.remove('beat');
        void viewport.offsetWidth;
        viewport.classList.add('beat');
      }
    }
    const idx = Math.floor((x + viewport.clientWidth / 2) / CARD);
    if (idx !== lastIndex) {
      lastIndex = idx;
      const under = cards[idx];
      if (under) box.style.setProperty('--under', RARITY_INFO[rarityOf(under)].color);
      if (k < 1) {
        audio.caseTick(1 + (1 - k) * 0.3 + (under ? tierOf(under) * 0.06 : 0));
        if (!reduced) {
          marker.classList.remove('tick');
          void marker.offsetWidth;
          marker.classList.add('tick');
        }
      }
    }
    if (k < 1) requestAnimationFrame(step);
    else land();
  };

  const startReel = () => {
    if (started || finished) return;
    started = true;
    if (!reduced) {
      const [cx, cy] = centreOf(art);
      audio.caseBurst();
      audio.caseMusicSpin();
      fx.flash('#ffffff', 0.85, 5);
      fx.ring(cx, cy, d.color, undefined, 0.8, 26);
      fx.ring(cx, cy, '#ffffff', undefined, 0.55, 12);
      fx.burst(cx, cy, {
        count: 160,
        colors: [d.color, d.color2, '#ffffff', '#ffd23f'],
        kinds: ['spark', 'star', 'confetti'],
        speed: 1400,
      });
      shake(g, 10, 450);
      stage?.dispose();
      intro.replaceWith(viewport);
      viewport.classList.add('reel-in');
    }
    requestAnimationFrame(step);
  };

  const land = () => {
    if (finished) return;
    finished = true;
    if (!started) {
      started = true;
      stage?.dispose();
      intro.replaceWith(viewport);
    }
    if (!target) aim();
    strip.style.transform = `translateX(${-target}px)`;
    strip.style.filter = '';
    box.style.setProperty('--tense', '1');
    box.style.setProperty('--under', RARITY_INFO[rarityOf(r.skin)].color);
    const win = strip.children[WIN] as HTMLElement | undefined;
    win?.classList.add('winner');
    const tier = tierOf(r.skin);
    if (reduced) {
      setTimeout(() => reveal(g, id, r, done), 250);
      return;
    }
    // A held breath, then the hit.
    box.classList.add('held');
    audio.caseMusicHush();
    setTimeout(() => {
      const col = RARITY_INFO[rarityOf(r.skin)].color;
      const [wx, wy] = win ? centreOf(win) : [innerWidth / 2, innerHeight / 2];
      audio.caseLand(tier);
      audio.caseMusicWin(tier);
      fx.flash(col, 0.45 + tier * 0.1, 4);
      fx.ring(wx, wy, col, undefined, 0.7, 20);
      fx.burst(wx, wy, {
        count: 50 + tier * 40,
        colors: [col, '#ffffff', '#ffd23f'],
        kinds: ['spark', 'star'],
        speed: 900 + tier * 200,
      });
      shake(g, 4 + tier * 3, 350);
      setTimeout(() => reveal(g, id, r, done), 420);
    }, 520);
  };

  skipBtn.onclick = () => land();
  if (reduced) {
    started = true;
    requestAnimationFrame(step);
  } else {
    // 1. The case (3D, see case3d.ts): it drops in and strains, sparks fly off it, and when its
    // lid flies open the reel takes over.
    const T = CASE_TIMES;
    setTimeout(() => {
      if (!started && !finished) audio.caseCharge(T.lid - T.charge);
    }, T.charge * 1000);
    let sparks = 0;
    const sparkle = setInterval(() => {
      if (started || finished) return clearInterval(sparkle);
      sparks++;
      if (sparks * 110 < T.charge * 1000) return;
      const [cx, cy] = centreOf(art);
      fx.burst(cx, cy + 10, {
        count: 2 + Math.floor(sparks / 2),
        colors: [d.color, '#ffffff', '#ffd23f'],
        kinds: ['spark'],
        speed: 260 + sparks * 30,
        life: 0.6,
      });
    }, 110);
  }
}

function reveal(g: Game, id: CaseId, r: CaseOpening, done: () => void): void {
  const s = r.skin;
  const rar = rarityOf(s);
  const info = RARITY_INFO[rar];
  const tier = tierOf(s);
  const reduced = g.settings.reducedMotion;
  const fx = caseFx();
  const preview = new LockerPreview();
  const loadout = g.profile.loadout();
  preview.setLoadout({ ...loadout, [s.slot]: s.id });
  preview.focus(s.slot);
  preview.play(s.slot, s.id);
  const timers: number[] = [];
  const close = () => {
    timers.forEach((t) => clearTimeout(t));
    fx.stopRain();
    audio.caseMusicStop();
    document.body.classList.remove('case-jackpot');
    preview.dispose();
    g.ui.showOverlay(null);
    done();
  };
  const st = caseStock(g.profile.profile, id);
  const shout = ['NICE!', 'RARE!!', 'EPIC!!!', 'LEGENDARY!!!', 'MYTHIC!!!!'][tier] ?? 'NICE!';
  const box = h(
    'div',
    { class: `modal case-reveal r-${rar} t-${tier}`, style: `--rc:${info.color}` },
    tier >= 1 ? h('div', { class: 'mythic-rays' }) : null,
    h('div', { class: 'reveal-shout' }, shout),
    h('div', { class: 'reveal-rarity' }, info.label),
    h('div', { class: 'reveal-stage' }, preview.canvas),
    h('h2', { class: 'center reveal-name' }, s.name),
    h('div', { class: 'center muted' }, `${SLOT_WORD[s.slot] ?? ''} · ${CASES[id].name}`),
    r.duplicate
      ? h('div', { class: 'reveal-dup' }, `Already yours: +${r.refund} ✨ stardust`)
      : h('div', { class: 'reveal-new' }, '✨ NEW! ✨'),
    h(
      'div',
      { class: 'row center' },
      !r.duplicate && (s.slot === 'ball' || s.slot === 'trail' || s.slot === 'putter')
        ? h(
            'button',
            {
              class: 'btn primary',
              onclick: () => {
                g.profile.equip(s.slot, s.id);
                g.ui.toast(`Equipped ${s.name}`, 'good');
                close();
              },
            },
            'Equip',
          )
        : null,
      st.cases && st.keys
        ? h(
            'button',
            {
              class: 'btn',
              onclick: () => {
                timers.forEach((t) => clearTimeout(t));
                preview.dispose();
                const again = g.profile.openCase(id);
                if (typeof again === 'string') return close();
                rollReel(g, id, again, done);
              },
            },
            'Open another',
          )
        : null,
      h('button', { class: 'btn', onclick: close }, 'Done'),
    ),
  );
  g.ui.showOverlay(box);
  audio.caseJackpot(tier);
  if (reduced) return;

  // The show, bigger with every rarity step.
  const col = info.color;
  const palette = tier >= 4 ? RAINBOW : [col, '#ffffff', '#ffd23f', col];
  const [cx, cy] = centreOf(box);
  fx.flash(tier >= 3 ? '#ffffff' : col, 0.35 + tier * 0.12, 3);
  fx.ring(cx, cy, col, undefined, 0.9, 24);
  fx.burst(cx, cy, {
    count: 120 + tier * 90,
    colors: palette,
    kinds: ['confetti', 'star', 'spark'],
    speed: 1100 + tier * 250,
  });
  // Confetti cannons from the bottom corners.
  const cannons = (n: number) => {
    fx.burst(0, innerHeight, {
      count: n,
      colors: palette,
      kinds: ['confetti', 'star'],
      speed: 1700,
      angle: -Math.PI / 3,
      spread: 0.7,
      life: 3,
    });
    fx.burst(innerWidth, innerHeight, {
      count: n,
      colors: palette,
      kinds: ['confetti', 'star'],
      speed: 1700,
      angle: (-2 * Math.PI) / 3,
      spread: 0.7,
      life: 3,
    });
  };
  if (tier >= 1) cannons(60 + tier * 40);
  if (tier >= 2) {
    shake(g, 6 + tier * 3, 600);
    fx.rain(1.5 + tier * 1.2, tier >= 3 ? ['#ffd23f', '#ffc400', '#fff1a8', col] : palette, 40 + tier * 30);
  }
  if (tier >= 3) {
    document.body.classList.add('case-jackpot');
    timers.push(window.setTimeout(() => document.body.classList.remove('case-jackpot'), 4200));
    // Fireworks: a volley over the next couple of seconds.
    for (let i = 0; i < 4 + (tier - 3) * 4; i++)
      timers.push(
        window.setTimeout(
          () => {
            const x = innerWidth * (0.15 + Math.random() * 0.7),
              y = innerHeight * (0.15 + Math.random() * 0.35);
            fx.burst(x, y, {
              count: 90,
              colors: tier >= 4 ? RAINBOW : [col, '#ffd23f', '#ffffff'],
              kinds: ['spark', 'star'],
              speed: 700,
              life: 1.6,
              gravity: 300,
            });
            fx.ring(x, y, tier >= 4 ? RAINBOW[i % RAINBOW.length] : '#ffd23f', 160, 0.6, 8);
            audio.caseThump();
          },
          500 + i * 330,
        ),
      );
    timers.push(window.setTimeout(() => cannons(80), 900));
  }
  if (tier >= 4) {
    timers.push(
      window.setTimeout(() => {
        fx.flash('#ffc400', 0.5, 3);
        shake(g, 16, 700);
        cannons(120);
      }, 1600),
    );
  }
}

/** Owned case skins count, for the menu button. */
export function casesToOpen(g: Game): number {
  return CASE_IDS.reduce((n, id) => n + caseStock(g.profile.profile, id).cases, 0);
}

export const isCaseSkin = (id: string) => COSMETIC_BY_ID.get(id)?.unlock.type === 'case';
