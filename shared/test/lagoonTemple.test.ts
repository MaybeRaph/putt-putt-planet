import { beforeAll, describe, expect, it } from 'vitest';
import { COURSES, HopperMatch, SKELETON, initPhysics, solveHole, stageHole } from '../src/index';
import { runWorlds } from '../src/hopper/HopperMatch';
import { onSolid } from '../src/hopper/setpieces';
import type { Hole } from '../src/index';

beforeAll(async () => {
  await initPhysics();
});

/** Every stage of a run, as if all of it were played in `world`. */
function holes(world: string, seed: number): { hole: Hole; kind: string }[] {
  const m = new HopperMatch({ seed, players: [{ id: 'a', name: 'A' }], upgrades: {}, keepsakes: [] });
  return SKELETON.map((_, i) => {
    const spec = { ...m.makeSpec(i, null, null, seed % 3), world };
    return { hole: stageHole(seed, i, spec), kind: spec.kind };
  });
}

describe('Lagoon Isles and Sky Temple in Planet Hopper', () => {
  it('turn up in runs, but not on the map yet', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) runWorlds(seed).forEach((w) => seen.add(w));
    for (const w of ['lagoon', 'temple']) {
      expect(seen).toContain(w);
      expect(COURSES.some((c) => c.world === w)).toBe(false);
    }
  });

  it('dress their holes with their own scenery, clear of the greens', () => {
    for (const world of ['lagoon', 'temple']) {
      const kinds = new Set<string>();
      for (let seed = 1; seed <= 8; seed++)
        for (const { hole, kind } of holes(world, seed)) {
          const own = hole.decor.filter((d) => d.kind.startsWith(`${world}:`));
          own.forEach((d) => kinds.add(d.kind));
          expect(own.length, `${world} ${seed} ${hole.name}`).toBeGreaterThan(0);
          for (const d of own) {
            // (Gateways and cords span the green: their feet are what must stand clear.)
            const half = /arch|gate/.test(d.kind) ? 1.6 * d.scale : /string|flags/.test(d.kind) ? d.scale : 0;
            const turn = /string|flags/.test(d.kind) ? -d.rotY : d.rotY;
            for (const s of half ? [-1, 1] : [0]) {
              const x = d.pos[0] - Math.sin(turn) * half * s,
                z = d.pos[2] + Math.cos(turn) * half * s;
              expect(
                hole.solids.some((b) => onSolid(b, x, z, 0)),
                `${world} ${seed} ${kind} ${hole.name}: ${d.kind}`,
              ).toBe(false);
            }
          }
        }
      const want =
        world === 'lagoon'
          ? ['torch', 'arch', 'string', 'tentacle', 'parasol']
          : ['gate', 'flags', 'brazier', 'column'];
      for (const k of want) expect(kinds).toContain(`${world}:${k}`);
    }
  });

  it('can be holed out', () => {
    for (const world of ['lagoon', 'temple'])
      for (const { hole, kind } of holes(world, 11).filter((_, i) => i % 4 === 1)) {
        if (kind === 'rest') continue;
        expect(solveHole(hole, { maxStrokes: hole.par + 5, angles: 36 }).holed, `${world} ${hole.name}`).toBe(
          true,
        );
      }
  }, 120_000);
});
