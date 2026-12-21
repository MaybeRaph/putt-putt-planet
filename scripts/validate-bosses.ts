/**
 * Proves the boss arenas can be beaten: builds each planet's arena for several runs and depths and
 * plays it with the greedy solver, locks first.
 * Usage: npx tsx scripts/validate-bosses.ts [world] [runs=3]   (STORM=8 for that storm level)
 */
import {
  BOSS_NAMES,
  SKELETON,
  initPhysics,
  loopOf,
  solveHole,
  stageDepth,
  stageHole,
} from '../shared/src/index';
import type { StageSpec } from '../shared/src/index';

await initPhysics();
const worlds = process.argv[2] && process.argv[2] !== 'all' ? [process.argv[2]] : Object.keys(BOSS_NAMES);
const runs = Number(process.argv[3] ?? 3);
const storm = Number(process.env.STORM ?? 0);
const bosses = SKELETON.flatMap((s, i) => (s.kind === 'boss' ? [i] : []));
let failed = 0;
for (const world of worlds)
  for (let k = 0; k < runs; k++) {
    const index = bosses[k % bosses.length];
    const spec: StageSpec = {
      kind: 'boss',
      sector: SKELETON[index].sector,
      world,
      depth: stageDepth(index),
      variant: 0,
      omen: null,
      reward: null,
      shaping: [],
      loop: loopOf(index),
      ...(storm ? { storm } : {}),
    };
    const hole = stageHole(100 + k * 37, index, spec);
    const t0 = performance.now();
    const r = solveHole(hole, {
      maxStrokes: hole.par + 4,
      angles: 40,
      powers: [0.2, 0.32, 0.45, 0.6, 0.8, 1],
    });
    if (!r.holed) failed++;
    console.log(
      `${r.holed ? (r.strokes <= hole.par ? '✅' : '🟡') : '❌'} ${world.padEnd(9)} stage ${index} par ${hole.par} solver ${r.holed ? r.strokes : 'DNF'} (${Math.round((performance.now() - t0) / 1000)} s)`,
      r.holed ? '' : r.shots.map((s) => s.pos.map((n) => n.toFixed(1)).join('/')).join(' '),
    );
  }
if (failed) process.exit(1);
