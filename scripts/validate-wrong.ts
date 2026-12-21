/**
 * Wrong Golf (V2.0): how the pins behave, and whether the other holes can be finished.
 * Usage: npx tsx scripts/validate-wrong.ts [seeds=3] [bowling|pair|solve]
 */
import {
  HopperMatch,
  SKELETON,
  Simulation,
  WRONGS,
  initPhysics,
  solveHole,
  stageHole,
  wrongAt,
  type Hole,
  type WrongId,
} from '../shared/src/index';

await initPhysics();
const seeds = Number(process.argv[2] ?? 3);
const only = process.argv[3];

/** Every stage as if it were this kind of Wrong Golf. */
function* holes(wrong: WrongId, every = 1): Generator<{ hole: Hole; depth: number }> {
  for (let seed = 1; seed <= seeds; seed++) {
    const m = new HopperMatch({
      seed: seed * 101,
      players: [{ id: 'p', name: 'P' }],
      upgrades: {},
      keepsakes: [],
    });
    for (let i = 1; i < SKELETON.length; i += every) {
      if (SKELETON[i].kind !== 'hole') continue;
      const spec = { ...m.makeSpec(i, null, null, 1), wrong };
      yield { hole: stageHole(m.seed, i, spec), depth: spec.depth };
    }
  }
}

function roll(sim: Simulation, a: number, p: number): number {
  sim.shoot('p', Math.cos(a), Math.sin(a), p);
  for (let i = 0; i < 1500 && sim.getBall('p')!.phase === 'moving'; i++) sim.step();
  return sim.pinsLeft('p');
}

if (!only || only === 'bowling') {
  const { hole } = holes('bowling').next().value!;
  const bare = { ...hole, obstacles: [] };
  for (const p of [0.35, 0.6, 1]) {
    const row: number[] = [];
    for (let k = -12; k <= 12; k++) {
      const sim = new Simulation(bare);
      sim.addBall('p');
      row.push(10 - roll(sim, k * 0.0085, p));
      sim.dispose();
    }
    console.log(`power ${p}: pins down across the lane ${row.join(' ')}`);
  }
  // A player who aims a little off the middle and misses by up to a degree and a half.
  let total = 0,
    strikes = 0,
    spares = 0,
    n = 0;
  for (const { hole: h } of holes('bowling', 3)) {
    for (let t = 0; t < 6; t++) {
      const sim = new Simulation(h);
      sim.addBall('p');
      sim.setTick(t * 37);
      const wob = (k: number) => (((t * 7 + k * 5 + n) % 11) / 5 - 1) * 0.026;
      const left = roll(sim, 0.02 + wob(1), 0.7);
      let score = 1;
      if (!left) strikes++;
      else {
        sim.placeBall('p', sim.teePosition(0));
        const down = new Set(sim.pinsDown.p.map((d) => d.pin));
        const up = h.pins!.filter((_, i) => !down.has(i));
        const z = up.reduce((a, q) => a + Math.atan2(q[2], q[0]), 0) / up.length;
        const rest = roll(sim, z + wob(2), 0.7);
        score = 2 + rest;
        if (!rest) spares++;
      }
      total += score;
      n++;
      sim.dispose();
    }
  }
  console.log(
    `bowling: ${n} frames, strikes ${strikes}, spares ${spares}, average ${(total / n).toFixed(2)} (par 4)`,
  );
}

if (!only || only === 'solve') {
  let bad = 0,
    n = 0;
  for (const { hole } of holes('upside', 2)) {
    const r = solveHole(hole, { maxStrokes: hole.par + 4 });
    n++;
    if (!r.holed) {
      bad++;
      console.log(`  ❌ ${hole.name} par ${hole.par}`);
    }
  }
  console.log(`upside down: ${n} holes, ${bad} unsolved`);
}

const seen: Record<string, number> = {};
for (let seed = 1; seed <= 200; seed++)
  for (let i = 0; i < SKELETON.length; i++) {
    const w = wrongAt(seed, i);
    if (w) seen[w] = (seen[w] ?? 0) + 1;
  }
console.log(
  'over 200 runs:',
  Object.entries(seen)
    .map(([k, v]) => `${WRONGS[k as WrongId].name} ${v}`)
    .join(', '),
);
