import { MAX_BANNER } from '@ppp/shared';
import { h } from './dom';

/**
 * Prestige banners (v1.19): the highest Planet Hopper prestige a player has reached, shown as a
 * frame around their name plate and a numbered crest, from Bronze (1) to Celestial (10).
 * Styles live in prestige.css (`.pb-1` … `.pb-10`).
 */
export const BANNER_NAMES = [
  '',
  'Bronze',
  'Silver',
  'Gold',
  'Jade',
  'Sapphire',
  'Amethyst',
  'Ruby',
  'Prismatic',
  'Cosmic',
  'Celestial',
] as const;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** The banner tier for a prestige (0 = none; past the top, the top banner). */
export function bannerTier(prestige: number | undefined): number {
  return Math.max(0, Math.min(MAX_BANNER, Math.floor(prestige ?? 0)));
}

/** Classes that frame a name plate in its banner (empty when there is none). */
export function bannerClass(prestige: number | undefined): string {
  const t = bannerTier(prestige);
  return t ? `pb pb-${t}` : '';
}

/** What the banner says on hover. */
export function bannerTitle(prestige: number | undefined): string {
  const t = bannerTier(prestige);
  const n = Math.floor(prestige ?? 0);
  return t ? `${BANNER_NAMES[t]} banner · reached Planet Hopper prestige ${n}` : '';
}

/** The numbered crest that sits on a banner's corner (null when there is none). */
export function bannerCrest(prestige: number | undefined): HTMLElement | null {
  const t = bannerTier(prestige);
  if (!t) return null;
  const n = Math.floor(prestige ?? 0);
  return h(
    'span',
    { class: `pb-crest pb-${t}`, title: bannerTitle(prestige), 'aria-label': `Prestige ${n}` },
    h('span', { class: 'pb-num' }, n > MAX_BANNER ? String(n) : ROMAN[t]),
  );
}
