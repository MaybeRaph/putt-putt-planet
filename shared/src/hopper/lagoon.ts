import { decor } from '../courses/builder';
import { hashString, rng } from '../rng';
import type { HoleInput } from '../schema';
import { Dresser } from './dressing';
import type { StageSpec } from './defs';

/**
 * What makes a Planet Hopper hole a piece of Lagoon Isles: flowered driftwood gateways, bamboo
 * torches along the green and strings of lanterns over it. On the boss the kraken's arms curl out
 * of the sand all round, and the Wishing Green is a beach party. Scenery only.
 */
export function dressLagoon(input: HoleInput, seed: number, index: number, spec: StageSpec): void {
  const r = rng(hashString(`hop-lagoon:${seed}:${index}:${spec.variant}`));
  const D = new Dresser(input);
  const boss = spec.kind === 'boss',
    rest = spec.kind === 'rest';
  const side = r() < 0.5 ? -1 : 1;

  if (boss) D.beside('lagoon:tentacle', 4, 3.2, 3.4, [2.2, 2.6, 3.1, 3.7, 4.4], 1.0, 1, side);
  const gates = D.gateways(
    'lagoon:arch',
    !boss && !rest && r() < 0.6 ? 1 : 0,
    1.5,
    3.8,
    1.2,
    [1, 1.15, 1.3, 1.5, 1.7],
  );
  if (rest) {
    for (const z of [1.2, 6.9]) D.add.push(decor('lagoon:string', 0, 0.35, z, 5.1, Math.PI / 2));
    for (const [x, z] of [
      [-6.4, 0.2],
      [6.6, 2.6],
    ])
      if (D.clear(x, z, 1)) D.add.push(decor('lagoon:parasol', x, 0, z, 1, x < 0 ? 0.6 : 2.4));
  } else if (!boss && (input.mood === 'night' || r() < 0.35)) D.strings('lagoon:string', 1, gates);
  D.beside('lagoon:torch', boss ? 6 : 5, 2.6, 3.1, [1.7, 2, 2.4, 2.9, 3.5], 0.35, 1, -side);

  // The islet grows its own palms: no plain trees, rocks or bushes among them.
  D.finish(['tree', 'bush', 'rock', 'flower', 'pine']);
  // A bright day shows the water best; evenings for the boss and the party, and now and then.
  if (!input.mood) input.mood = boss || rest ? 'dusk' : r() < 0.68 ? 'day' : r() < 0.6 ? undefined : 'dusk';
}
