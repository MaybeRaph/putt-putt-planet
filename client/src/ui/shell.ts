import { h } from './dom';
import { icon } from './icons';

/**
 * The frame every menu screen shares (v1.14 UI prototype): a full-width top bar (back, title,
 * category tabs, wallet and player card), a row of input prompts bottom right, and focus
 * navigation so every screen works from the keyboard or a gamepad as well as the mouse.
 */

// ------------------------------------------------------------------------------------ input

export type InputMode = 'mouse' | 'keys' | 'pad';

let mode: InputMode = 'mouse';
const modeListeners = new Set<() => void>();

function setMode(m: InputMode): void {
  if (m === mode) return;
  mode = m;
  document.body.dataset.input = m;
  modeListeners.forEach((f) => f());
}

export const inputMode = (): InputMode => mode;

/** The glyph for an action in the current input mode. */
const GLYPHS: Record<string, { keys: string; pad: string }> = {
  select: { keys: 'Enter', pad: 'A' },
  back: { keys: 'Esc', pad: 'B' },
  prev: { keys: 'Q', pad: 'LB' },
  next: { keys: 'E', pad: 'RB' },
  move: { keys: '↑↓←→', pad: '✚' },
  adjust: { keys: '←→', pad: '✚' },
  alt: { keys: 'R', pad: 'Y' },
};

export function keycap(action: string, extra = ''): HTMLElement {
  const g = GLYPHS[action] ?? { keys: action, pad: action };
  const el = h('kbd', { class: `keycap ${extra}`, 'data-action': action });
  const paint = () => {
    const pad = mode === 'pad';
    el.textContent = pad ? g.pad : g.keys;
    el.classList.toggle('pad', pad);
    el.classList.toggle(`pad-${g.pad.toLowerCase()}`, pad);
  };
  paint();
  modeListeners.add(paint);
  return el;
}

/** Bottom-right prompts, e.g. [['select', 'Equip'], ['back', 'Back']]. */
export function promptBar(prompts: [string, string][]): HTMLElement {
  return h(
    'div',
    { class: 'prompt-bar' },
    ...prompts.map(([a, label]) => h('span', { class: 'prompt' }, keycap(a), h('span', {}, label))),
  );
}

// ------------------------------------------------------------------------------------ top bar

export interface TabSpec {
  id: string;
  label: string;
  /** Small count after the label, e.g. owned items. */
  count?: string;
}

export interface TopBarOpts {
  title: string;
  back?: () => void;
  tabs?: TabSpec[];
  tab?: string;
  onTab?: (id: string) => void;
  /** Wallet and player card, built by the caller (it knows the profile). */
  right?: HTMLElement | null;
}

export function topBar(o: TopBarOpts): HTMLElement {
  const tabs = o.tabs?.length
    ? h(
        'nav',
        { class: 'tb-tabs', role: 'tablist' },
        keycap('prev', 'tb-key'),
        ...o.tabs.map((t) =>
          h(
            'button',
            {
              class: `tb-tab ${t.id === o.tab ? 'active' : ''}`,
              role: 'tab',
              'aria-selected': t.id === o.tab ? 'true' : 'false',
              'data-tab': t.id,
              'data-nav-skip': '',
              onclick: () => o.onTab?.(t.id),
            },
            h('span', { class: 'tb-tab-label' }, t.label),
            t.count ? h('span', { class: 'tb-count' }, t.count) : null,
          ),
        ),
        keycap('next', 'tb-key'),
      )
    : null;
  return h(
    'header',
    { class: 'topbar' },
    h(
      'div',
      { class: 'tb-left' },
      o.back
        ? h(
            'button',
            { class: 'tb-back back', onclick: o.back, 'aria-label': 'Back', 'data-nav-skip': '' },
            icon('back', 22),
            keycap('back', 'tb-key'),
          )
        : null,
      h('h1', { class: 'tb-title' }, o.title),
    ),
    tabs,
    h('div', { class: 'tb-right' }, o.right ?? null),
  );
}

/** A wallet entry: drawn icon and a tabular number. */
export function walletItem(kind: 'coin' | 'dust' | 'star', value: number, title: string): HTMLElement {
  return h(
    'span',
    { class: `wallet-item w-${kind}`, title },
    icon(kind, 20),
    h('span', { class: 'w-num' }, value.toLocaleString()),
  );
}

// ------------------------------------------------------------------------------------ motion

/** Number each direct child that asks for it, so CSS can stagger their entrance. */
export function stagger(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-stagger] > *').forEach((el, i) => {
    el.style.setProperty('--i', String(Math.min(i, 24)));
  });
}

// ------------------------------------------------------------------------------------ focus

const FOCUSABLE = 'button:not(:disabled), [data-nav], input:not([type=hidden]), select, a[href]';

/** Screens that drive their own arrows / pad (the island, the world map). */
const ownsInput = (layer: HTMLElement): boolean =>
  layer.matches('[data-nav="own"]') || !!layer.querySelector(':scope > [data-nav="own"]');

const visible = (el: HTMLElement): boolean => {
  if (el.closest('[data-nav-skip]') && !el.matches('[data-nav]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
};

/**
 * Arrow keys / d-pad move focus to the nearest control in that direction, Enter / A presses
 * it, Esc / B presses the screen's back button, Q E / LB RB switch tabs. Screens that handle
 * arrows themselves mark their root with data-nav="own".
 */
export class FocusNav {
  private padPrev: boolean[] = [];
  private padRepeat = 0;
  private padDir = '';

  constructor(private readonly layers: () => HTMLElement | null) {
    document.body.dataset.input = mode;
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('pointermove', () => setMode('mouse'), { passive: true });
    window.addEventListener('pointerdown', () => setMode('mouse'), { passive: true });
    document.addEventListener('focusin', (e) => {
      const t = e.target as HTMLElement;
      document.querySelectorAll('.nav-focus').forEach((x) => x !== t && x.classList.remove('nav-focus'));
      if (mode !== 'mouse') t.classList.add('nav-focus');
    });
    document.addEventListener('focusout', (e) => (e.target as HTMLElement).classList?.remove('nav-focus'));
    requestAnimationFrame(this.poll);
  }

  private typing(): boolean {
    const a = document.activeElement as HTMLElement | null;
    return !!a && (a.isContentEditable || (a.tagName === 'INPUT' && (a as HTMLInputElement).type === 'text'));
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.defaultPrevented) return;
    const layer = this.layers();
    if (!layer) return;
    const arrows: Record<string, string> = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
    };
    if (e.key === 'Escape') {
      if (this.back(layer)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }
    // In a text box only up / down move on (left / right and letters belong to the text).
    if (this.typing() && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (e.key in arrows || e.key === 'Tab' || e.key === 'Enter') setMode('keys');
    if (e.key in arrows) {
      if (ownsInput(layer)) return;
      const a = document.activeElement as HTMLElement;
      // Sliders and pickers keep left / right for themselves.
      if (
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        a?.matches?.('input[type=range], [data-adjust]')
      )
        return;
      if (a?.tagName === 'SELECT') return;
      if (this.move(layer, arrows[e.key])) e.preventDefault();
    } else if ((e.key === 'q' || e.key === 'e') && !e.repeat) {
      if (this.tab(layer, e.key === 'q' ? -1 : 1)) e.preventDefault();
    }
  };

  /** Presses the layer's back button; false if it has none. */
  back(layer: HTMLElement): boolean {
    const b = layer.querySelector<HTMLElement>('.back, [data-back]');
    if (!b) return false;
    b.click();
    return true;
  }

  tab(layer: HTMLElement, step: number): boolean {
    const tabs = [...layer.querySelectorAll<HTMLElement>('.tb-tab')];
    if (!tabs.length) return false;
    const i = tabs.findIndex((t) => t.classList.contains('active'));
    tabs[(i + step + tabs.length) % tabs.length].click();
    return true;
  }

  /** Focus the nearest control in a direction (or the preferred one if none has focus). */
  move(layer: HTMLElement, dir: string): boolean {
    const all = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
    if (!all.length) return false;
    const cur = document.activeElement as HTMLElement;
    if (!cur || !layer.contains(cur) || !all.includes(cur)) {
      const first =
        layer.querySelector<HTMLElement>('[data-autofocus]') ??
        all.find((x) => x.matches('.primary')) ??
        all[0];
      this.land(first);
      return true;
    }
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2,
      ay = a.top + a.height / 2;
    let best: HTMLElement | null = null,
      bestScore = Infinity;
    for (const el of all) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2,
        by = b.top + b.height / 2;
      const dx = bx - ax,
        dy = by - ay;
      const along = dir === 'up' ? -dy : dir === 'down' ? dy : dir === 'left' ? -dx : dx;
      if (along <= 4) continue;
      const across = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
      // Overlapping rows / columns win over diagonal neighbours.
      const overlap =
        dir === 'up' || dir === 'down'
          ? Math.min(a.right, b.right) - Math.max(a.left, b.left)
          : Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const score = along + across * (overlap > 0 ? 0.3 : 2.5);
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (!best) return false;
    this.land(best);
    return true;
  }

  /** Focus a control and mark it (the class also covers windows that are not focused). */
  private land(el: HTMLElement): void {
    document.querySelectorAll('.nav-focus').forEach((x) => x !== el && x.classList.remove('nav-focus'));
    el.focus({ preventScroll: true });
    el.classList.add('nav-focus');
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private readonly poll = (): void => {
    requestAnimationFrame(this.poll);
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected);
    if (!pad) return;
    const layer = this.layers();
    const b = pad.buttons.map((x) => x.pressed);
    const edge = (i: number) => b[i] && !this.padPrev[i];
    const any = b.some(Boolean) || pad.axes.some((v) => Math.abs(v) > 0.5);
    if (any) setMode('pad');
    if (layer && !ownsInput(layer)) {
      const ax = pad.axes[0] ?? 0,
        ay = pad.axes[1] ?? 0;
      const dir =
        b[12] || ay < -0.6
          ? 'up'
          : b[13] || ay > 0.6
            ? 'down'
            : b[14] || ax < -0.6
              ? 'left'
              : b[15] || ax > 0.6
                ? 'right'
                : '';
      const now = performance.now();
      if (dir && (dir !== this.padDir || now > this.padRepeat)) {
        const a = document.activeElement as HTMLElement;
        if ((dir === 'left' || dir === 'right') && a?.matches?.('[data-adjust]'))
          a.dispatchEvent(
            new KeyboardEvent('keydown', { key: dir === 'left' ? 'ArrowLeft' : 'ArrowRight', bubbles: true }),
          );
        else if ((dir === 'left' || dir === 'right') && a instanceof HTMLInputElement && a.type === 'range') {
          if (dir === 'left') a.stepDown();
          else a.stepUp();
          a.dispatchEvent(new Event('input', { bubbles: true }));
        } else this.move(layer, dir);
        this.padRepeat = now + (dir === this.padDir ? 110 : 380);
      }
      this.padDir = dir;
      if (edge(0)) (document.activeElement as HTMLElement)?.click();
      if (edge(1)) this.back(layer);
      if (edge(4)) this.tab(layer, -1);
      if (edge(5)) this.tab(layer, 1);
    }
    this.padPrev = b;
  };
}

/** Mark one tab of a top bar as active. */
export function setActiveTab(root: HTMLElement, id: string): void {
  root.querySelectorAll<HTMLElement>('.tb-tab').forEach((t) => {
    const on = t.dataset.tab === id;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}
