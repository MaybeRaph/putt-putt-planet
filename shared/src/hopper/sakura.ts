import { hashString, rng } from '../rng';
import { decor } from '../courses/builder';
import type { Decor, HoleInput, Solid, Vec3 } from '../schema';
import { onSolid } from './setpieces';
import { along, type At } from './dressing';
import type { StageSpec } from './defs';

/** Half the gap between a gate's pillars, at scale 1 (see the model in the client). */
const GATE_HALF = 1.5;

/**
 * What makes a Planet Hopper hole a piece of Sakura Valley: red gates over the fairway, stone
 * lanterns along it and strings of paper lanterns across it. The boss is played through a row of
 * gates at dusk, and the Wishing Green is a little festival. Scenery only: nothing here touches
 * the ball, and everything that stands on the ground stands clear of the course.
 */
export function dressSakura(input: HoleInput, seed: number, index: number, spec: StageSpec): void {
  const r = rng(hashString(`hop-sakura:${seed}:${index}:${spec.variant}`));
  const solids = (input.solids ?? []) as Solid[];
  const zones = input.zones ?? [];
  const path = ((input.path?.length ?? 0) > 1 ? input.path! : [input.tee ?? [0, 0, 0], input.cup]) as Vec3[];
  // Off the course, and out of the machinery.
  const clear = (x: number, z: number, pad: number): boolean =>
    !solids.some((s) => onSolid(s, x, z, pad)) &&
    !(input.obstacles ?? []).some(
      (o) => 'pos' in o && o.pos && Math.hypot(o.pos[0] - x, o.pos[2] - z) < 1.1 + pad,
    );
  const dry = (x: number, z: number): boolean =>
    !zones.some(
      (w) =>
        w.kind === 'water' &&
        Math.hypot(w.center[0] - x, w.center[2] - z) < Math.hypot(w.size[0], w.size[2]) / 2,
    );
  /** The two feet of something that spans the fairway at `p`, `half` metres to either side. */
  const feet = (p: At, half: number): [number, number][] =>
    [-1, 1].map((s) => [p.x - Math.sin(p.dir) * half * s, p.z + Math.cos(p.dir) * half * s]);
  const add: Decor[] = [];

  const boss = spec.kind === 'boss',
    rest = spec.kind === 'rest';

  // Gates: a row of them on the boss, one now and then elsewhere (past the sign by the tee).
  const wantGates = boss ? 5 : !rest && r() < 0.6 ? 1 : 0;
  const gates: At[] = [];
  for (const p of along(path, boss ? 3.4 : 3.8, boss ? 1.75 : 1.2, 2.6)) {
    if (gates.length >= wantGates) break;
    if (Math.abs(p.y) > 1.2) continue;
    const scale = [1.15, 1.3, 1.5, 1.7].find((k) =>
      feet(p, GATE_HALF * k).every(([x, z]) => clear(x, z, 0.28)),
    );
    if (!scale) continue;
    gates.push(p);
    add.push(decor('sakura:torii', p.x, 0, p.z, scale, p.dir));
  }

  // Strings of paper lanterns.
  if (rest) {
    for (const z of [1.2, 6.9]) add.push(decor('sakura:string', 0, 0.35, z, 5.1, Math.PI / 2));
  } else if (boss || input.mood === 'night' || r() < 0.4) {
    let left = boss ? 2 : 1;
    for (const p of along(path, 6, 2.2, 0.6).reverse()) {
      if (!left) break;
      if (gates.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < 2)) continue;
      const half = [1.9, 2.3, 2.8, 3.4, 4.2].find((k) => feet(p, k).every(([x, z]) => clear(x, z, 0.2)));
      if (!half) continue;
      add.push(decor('sakura:string', p.x, p.y + 0.15, p.z, half, -p.dir));
      left--;
    }
  }

  // Stone lanterns, left and right in turn.
  let side = r() < 0.5 ? -1 : 1;
  for (const p of along(path, 4.4, 3.6, 0)) {
    if (add.filter((d) => d.kind === 'sakura:lantern').length >= 5) break;
    side = -side;
    const off = [1.8, 2.1, 2.5, 3, 3.6].find((k) => {
      const [x, z] = feet(p, k * side)[1];
      return clear(x, z, 0.45) && dry(x, z);
    });
    if (off === undefined) continue;
    const [x, z] = feet(p, off * side)[1];
    if (add.some((d) => Math.hypot(d.pos[0] - x, d.pos[2] - z) < 1.6)) continue;
    add.push(decor('sakura:lantern', x, 0, z, 0.85));
  }

  // The valley grows its own cherries round the hole: no plain trees among them.
  input.decor = [...(input.decor ?? []).filter((d) => d.kind !== 'tree'), ...add];
  if (!input.mood) input.mood = boss || rest ? 'dusk' : r() < 0.2 ? 'dusk' : undefined;
}
