import { hashString, rng } from '../rng';
import { SKELETON, loopOf, stageDepth, type StageSpec } from './defs';

/**
 * Deals a run its layouts, like cards. Every set piece, every family of drawn route and every kind
 * of legged hole is one card; a whole run is dealt at once, so nothing comes up twice along any way
 * through it until the deck runs out (and then only far from where it was last seen).
 */
export interface Card {
  kind: 'piece' | 'route' | 'legs';
  id: string;
  minDepth: number;
}

/** Doors a fork can have (the third takes the Cartographer upgrade). */
const DOORS = 3;

const dealt = new Map<string, Card[][]>();

/**
 * The whole run's cards: `[stage][door]`. The two doors every fork has are dealt first, from the
 * start of the run on, while there are plenty of cards that may come up early.
 */
function deal(deck: Card[], seed: number, loop: number): Card[][] {
  const key = `${seed}:${loop}:${deck.length}`;
  const old = dealt.get(key);
  if (old) return old;
  const r = rng(hashString(`hop-deal:${seed}:${loop}`));
  const out: Card[][] = SKELETON.map(() => []);
  const last = new Map<string, number[]>();
  /** How far (in stages) from the nearest place this card is already at; a card not out is furthest. */
  const gap = (c: Card, i: number) => Math.min(99, ...(last.get(c.id) ?? []).map((j) => Math.abs(i - j)));
  const slots: [number, number][] = [];
  for (const doors of [[0, 1], [2]])
    for (let i = 0; i < SKELETON.length; i++)
      if (SKELETON[i].kind !== 'rest') for (const door of doors) slots.push([i, door]);
  for (const [i, door] of slots) {
    const { kind } = SKELETON[i];
    const depth = loop > 0 ? 99 : stageDepth(i);
    let pool = deck.filter((c) => c.minDepth <= depth && gap(c, i) > 1);
    // A boss is mostly a set piece, the big holes of a run.
    if (kind === 'boss' && r() < 0.6) {
      const big = pool.filter((c) => c.kind === 'piece');
      if (big.some((c) => gap(c, i) === 99)) pool = big;
    }
    const most = Math.max(...pool.map((c) => gap(c, i)));
    pool = pool.filter((c) => gap(c, i) === most);
    // Neighbours are of different kinds where they can be.
    const before = out[i - 1]?.[door]?.kind;
    const other = pool.filter((c) => c.kind !== before);
    if (other.length && r() < 0.75) pool = other;
    const card = pool[Math.floor(r() * pool.length)];
    out[i][door] = card;
    last.set(card.id, [...(last.get(card.id) ?? []), i]);
  }
  if (dealt.size > 40) dealt.clear();
  dealt.set(key, out);
  return out;
}

/** The card of one stage. `variant` is the fork's door plus ten for every reroll of it. */
export function cardFor(deck: Card[], seed: number, index: number, spec: StageSpec): Card {
  const loop = loopOf(index);
  const run = deal(deck, seed, loop);
  const i = ((index % SKELETON.length) + SKELETON.length) % SKELETON.length;
  const door = spec.variant % 10,
    rerolls = Math.floor(spec.variant / 10);
  const here = run[i];
  const usual = here[door % DOORS];
  const ok = (c: Card | undefined): c is Card => !!c && c.minDepth <= Math.max(spec.depth, loop > 0 ? 99 : 0);
  if (!rerolls && door < DOORS && ok(usual)) return usual;
  // A reroll (or a stage asked for out of its place) takes cards that are nowhere near.
  const near = new Set<string>();
  for (const j of [i - 1, i, i + 1]) for (const c of run[j] ?? []) near.add(c.id);
  const r = rng(hashString(`hop-redeal:${seed}:${index}`));
  const pool = deck.filter((c) => ok(c) && !near.has(c.id)).map((c) => ({ c, k: r() }));
  // The run's own first doors last: those are the likeliest to be played.
  const main = new Set(run.map((d) => d[0]?.id));
  pool.sort((a, b) => Number(main.has(a.c.id)) - Number(main.has(b.c.id)) || a.k - b.k);
  return pool[(door + DOORS * Math.max(0, rerolls - 1)) % pool.length].c;
}
