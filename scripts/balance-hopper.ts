/**
 * How often does an average team finish a Planet Hopper run? The hearts, forks, trinkets, bosses,
 * cards and roles are the real rules (`HopperMatch`); only the putting is a model: each player's
 * score on a hole is drawn around par, a little worse the deeper the run goes.
 *
 * START is set per team size so that the game before Club Cards, with its hearts (3,6,12,16,22,27),
 * gives about a third: -0.05 for 1 and 2 players, 0.35 for 3, 0.4 for 4 and 5, 0.42 for 6. How often
 * a card saves a stroke (SAVES) is an estimate, so check it against real runs.
 * Give each team size its own process: a run takes about a third of a second.
 * STORM=-1..8 plays that storm level. The model can't see faster machines, smaller cups, omens or
 * extra hazards, so each adds a guess (STORM_PUTTS) to the strokes.
 * Usage: npx tsx scripts/balance-hopper.ts [runs=200] [team sizes, e.g. 1,2] [hearts, e.g. 3,6,12,16,22,27]
 */
import {
  HopperMatch,
  MAX_DEPTH,
  greenCourse,
  fillRoles,
  initPhysics,
  isCurse,
  rng,
  sparksFor,
  stageDepth,
  teamHearts,
} from '../shared/src/index';

const RUNS = Number(process.argv[2] ?? 200);
const SIZES = (process.argv[3] ?? '1,2,3,4,5,6').split(',').map(Number);
const HEARTS = process.argv[4]?.split(',').map(Number);
/** Strokes over par an average player takes on the first hole, and how much more on the last. */
const START = Number(process.env.START ?? 0.1);
const RISE = Number(process.env.RISE ?? 0.35);
const SPREAD = 0.95;
/** How often a card (played well enough) saves a stroke, and a Called Shot drops. */
const CARD_SAVES = Number(process.env.SAVES ?? 0.15);
const CALLED = 0.25;
const BANK = 0.06;
const STORM_LEVEL = Number(process.env.STORM ?? 0);
/** Strokes a hole costs more from storm levels 1, 2, 3 and 5 on. */
const STORM_PUTTS = [
  [1, 0.04],
  [2, 0.05],
  [3, 0.06],
  [5, 0.08],
].reduce((a, [from, more]) => a + (STORM_LEVEL >= from ? more : 0), 0);

await initPhysics();
/** No ball is ever hit here, so every hole is played on one tiny green (with its own par). */
const TINY = greenCourse('meadow').holes[0];
class Quick extends HopperMatch {
  override startHole(i: number): void {
    this.cfg.holes[i] = { ...TINY, par: this.cfg.holes[i].par };
    super.startHole(i);
  }
}

type Inside = {
  finishEntrant(e: string, pickedUp: boolean, extra?: number): void;
  heal(n: number): void;
};

function play(size: number, seed: number, cards: boolean): { won: boolean; stage: number } {
  const r = rng(seed * 7919 + size);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const base = Array.from({ length: size }, (_, i) => ({ id: 'abcdef'[i], name: `P${i}`, role: null }));
  const players = cards ? fillRoles(base) : base;
  const m = new Quick({ seed: seed * 104729, players, upgrades: {}, keepsakes: [], storm: STORM_LEVEL });
  const inside = m as unknown as Inside;
  m.startHole(0);
  if (HEARTS) m.hs.hearts = m.hs.maxHearts = HEARTS[size - 1];
  for (let guard = 0; guard < 400; guard++) {
    if (m.hs.result !== 'running') break;
    const c = m.hs.choice;
    if (c) {
      const good = c.options
        .map((o, i) => ({ o, i }))
        .filter(({ o }) => o.action !== 'prestige' && !(o.trinket && isCurse(o.trinket)));
      const pick = good.length ? good[Math.floor(r() * good.length)].i : 0;
      for (const p of m.players) if (m.hs.choice === c) m.vote(p.id, pick);
      continue;
    }
    if (m.phase !== 'playing') {
      m.advance();
      continue;
    }
    const kind = m.hs.stages[m.hs.stage].kind;
    const par = m.hole.par;
    const mu = STORM_PUTTS + START + (RISE * stageDepth(m.hs.stage)) / MAX_DEPTH;
    for (const p of m.players) {
      let strokes = Math.max(1, Math.round(par + mu + SPREAD * gauss()));
      if (cards && kind !== 'rest')
        for (let k = 0; k < sparksFor(kind); k++) {
          if (m.hs.roles[p.id] === 'sniper' && strokes <= par && r() < 0.5) {
            if (r() < CALLED) inside.heal(1);
          } else if (r() < CARD_SAVES) strokes = Math.max(1, strokes - 1);
        }
      if (cards && m.hs.roles[p.id] === 'trickster' && r() < BANK) strokes = Math.max(1, strokes - 1);
      const over = kind !== 'rest' && strokes > m.strokeLimit();
      m.strokes[p.id] = Math.min(strokes, m.strokeLimit());
      inside.finishEntrant(p.id, over);
    }
    m.step();
  }
  const out = { won: m.hs.result === 'won', stage: m.hs.stage };
  m.dispose();
  return out;
}

console.log(`${RUNS} runs a team size, hearts ${HEARTS ?? [1, 2, 3, 4, 5, 6].map(teamHearts)}`);
for (const cards of process.env.ONLY ? [process.env.ONLY === 'cards'] : [false, true]) {
  const line = SIZES.map((size) => {
    let won = 0;
    for (let s = 1; s <= RUNS; s++) if (play(size, s, cards).won) won++;
    return `${size}p ${String(Math.round((won / RUNS) * 100)).padStart(3)}%`;
  });
  console.log(`${cards ? 'with cards and roles' : 'before cards        '}  ${line.join('  ')}`);
}
