import { hashString, rng } from '../rng';
import { decor } from '../courses/builder';
import type { HoleInput } from '../schema';
import { Dresser } from './dressing';
import type { StageSpec } from './defs';

/**
 * What makes a Planet Hopper hole a piece of Sky Temple: moon gates to putt through, strings of
 * prayer flags overhead, bronze fire bowls and old columns along the green. The boss climbs to the
 * Cloud Throne through a row of gates. Scenery only.
 */
export function dressTemple(input: HoleInput, seed: number, index: number, spec: StageSpec): void {
  const r = rng(hashString(`hop-temple:${seed}:${index}:${spec.variant}`));
  const D = new Dresser(input);
  const boss = spec.kind === 'boss',
    rest = spec.kind === 'rest';
  const side = r() < 0.5 ? -1 : 1;

  const gates = D.gateways(
    'temple:gate',
    boss ? 3 : !rest && r() < 0.6 ? 1 : 0,
    1.62,
    boss ? 3.4 : 3.8,
    boss ? 3.3 : 1.2,
    [1, 1.15, 1.3, 1.5, 1.7],
  );
  if (rest) for (const z of [1.2, 6.9]) D.add.push(decor('temple:flags', 0, 0.35, z, 5.1, Math.PI / 2));
  else D.strings('temple:flags', boss ? 2 : r() < 0.65 ? 1 : 0, gates);
  D.beside('temple:brazier', boss ? 6 : 4, 2.8, 3.4, [1.8, 2.1, 2.5, 3, 3.6], 0.45, 1, side);
  D.beside('temple:column', boss ? 5 : 3, 4.6, 4.1, [2.1, 2.5, 3, 3.6, 4.2], 0.6, 1, -side);

  D.finish(['tree', 'pine', 'bush', 'rock', 'flower']);
  if (!input.mood) {
    const k = r();
    input.mood = boss ? undefined : rest ? 'dusk' : k < 0.4 ? undefined : k < 0.72 ? 'day' : 'dawn';
  }
}
