import { DT } from '../config';
import { block, coinLine, makeHole, room, slab, wall, zone } from '../courses/builder';
import { getCourse } from '../courses/index';
import { Match } from '../match/Match';
import { CourseSchema, type Course, type HoleInput, type Vec3 } from '../schema';
import { POOL_CARDS, type HeldCard } from './cards';
import { stageHole } from './generate';
import type { StageSpec } from './defs';

/**
 * The Card Green: where the Club Cards are tried out before they go into runs. One hole built for
 * each card, then real Planet Hopper holes. Every hole can be finished without a card.
 */

const STONE = '#bcb4a2';

/** Lob: two tall walls to weave round, or to sail over. */
function overTheWall(): HoleInput {
  return makeHole({
    id: 'lab-lob',
    name: 'Over the Wall',
    par: 3,
    fairway: false,
    points: [
      [0, 0, 0],
      [4.6, 0, 1.9],
      [6.6, 0, 1.9],
      [8.4, 0, -1.9],
      [10.4, 0, -1.9],
      [12, 0, 0],
    ],
    solids: [
      ...room(-1.4, -2.8, 13.6, 2.8, 0),
      block(5.6, -0.85, 0.4, 3.9, 0, 0.85, 0, STONE),
      block(9.4, 0.85, 0.4, 3.9, 0, 0.85, 0, STONE),
    ],
    collectibles: coinLine('lab-lob', [7.1, 0, 0], [7.9, 0, 0], 2),
    tip: 'Weave round both walls, or lob straight over them.',
  });
}

/** Curve: a block squarely in the way of a straight putt. */
function roundTheBend(): HoleInput {
  return makeHole({
    id: 'lab-curve',
    name: 'Round the Bend',
    par: 2,
    fairway: false,
    points: [
      [0, 0, 0],
      [3.4, 0, -2],
      [6.4, 0, -2],
      [9.4, 0, 0],
    ],
    solids: [...room(-1.4, -3.4, 11, 3.4, 0), block(4.9, 0, 2.6, 2.6, 0, 0.7, 0, STONE)],
    collectibles: coinLine('lab-curve', [4, 0, 2.1], [5.8, 0, 2.1], 3),
    tip: 'Set off to one side and bend the ball back in behind the block.',
  });
}

/** Brake: down a ramp onto ice, with the cup beside the drop. */
function cliffEdge(): HoleInput {
  const path: Vec3[] = [
    [0, 0.6, 0],
    [3.5, 0.6, 0],
    [6.5, 0, 0],
    [13, 0, 0],
  ];
  return makeHole({
    id: 'lab-brake',
    name: 'Cliff Edge',
    par: 3,
    points: path,
    fairway: { width: 3.2, openEnd: true },
    cup: [11.9, 0, 0.85],
    path: [...path.slice(0, 3), [11.9, 0, 0.85]],
    zones: [zone('ice', 9.75, 0, 6.5, 3.2, 0), zone('water', 16.5, 0, 7, 12, -0.2)],
    collectibles: coinLine('lab-brake', [8, 0, -0.9], [11, 0, -0.9], 4),
    tip: 'The ice runs straight off the edge. Brake beside the cup.',
  });
}

/** Gust: the cup is down a side street, a right angle from the way you putt. */
function sideStreet(): HoleInput {
  return makeHole({
    id: 'lab-gust',
    name: 'Side Street',
    par: 2,
    fairway: false,
    points: [
      [0, 0, 0],
      [6, 0, 0],
      [6, 0, 6.6],
    ],
    solids: [
      ...room(-1.4, -1.2, 9.6, 1.2, 0, [{ side: 'zmax', from: 5, to: 7 }]),
      slab(5, 1.2, 7, 7.8, 0),
      wall([4.9, 0, 1.4], [4.9, 0, 8]),
      wall([7.1, 0, 1.4], [7.1, 0, 8]),
      wall([4.8, 0, 7.9], [7.2, 0, 7.9]),
    ],
    collectibles: coinLine('lab-gust', [6, 0, 2.4], [6, 0, 5], 3),
    tip: 'Look down the side street, putt past it, and blow as you go by.',
  });
}

/** Split: three doors that never open together. */
function threeDoors(): HoleInput {
  const doors = [-1.5, 0, 1.5];
  return makeHole({
    id: 'lab-split',
    name: 'Three Doors',
    par: 3,
    fairway: false,
    points: [
      [0, 0, 0],
      [6, 0, 0],
      [10.5, 0, 0],
    ],
    solids: [
      ...room(-1.4, -2.6, 12, 2.6, 0),
      // Posts either side of each door.
      ...[-2.35, -0.75, 0.75, 2.35].map((z) =>
        block(6, z, 0.4, Math.abs(z) > 1 ? 0.5 : 0.6, 0, 0.7, 0, STONE),
      ),
    ],
    obstacles: doors.map((z, i) => ({
      type: 'mover' as const,
      id: `door${i}`,
      size: [0.24, 0.6, 0.86] as Vec3,
      from: [6, 0.3, z] as Vec3,
      to: [6, 1.5, z] as Vec3,
      period: 3,
      rotY: 0,
      role: 'block' as const,
      phase: i,
    })),
    collectibles: doors.flatMap((z, i) => coinLine(`lab-split-${i}`, [7.2, 0, z], [8, 0, z], 2)),
    tip: 'One door is always shut. Three balls can try all three.',
  });
}

/** Real holes from a run, to see what the cards do to them. */
const REAL: { world: string; piece: string; depth: number }[] = [
  { world: 'candy', piece: 'pinball', depth: 5 },
  { world: 'temple', piece: 'switchbacks', depth: 6 },
  { world: 'lagoon', piece: 'islets', depth: 5 },
];

export function cardCourse(): Course {
  const look = getCourse('meadow')!;
  const course = CourseSchema.parse({
    id: 'card-green',
    name: 'Card Green',
    world: look.world,
    description: 'Try the Club Cards.',
    theme: look.theme,
    holes: [overTheWall(), roundTheBend(), cliffEdge(), sideStreet(), threeDoors()],
  });
  REAL.forEach(({ world, piece, depth }, i) => {
    const spec: StageSpec = {
      kind: 'hole',
      sector: 1,
      world,
      depth,
      variant: 0,
      omen: null,
      reward: null,
      shaping: [],
    };
    course.holes.push(stageHole(2026, 5 + i, spec, 0, piece));
  });
  return course;
}

/** Seconds between holing out on the Card Green and the ball being back on the tee. */
const AGAIN = 1.6;

/** Solo practice with every card in hand, on one hole for as long as you like. */
export class CardLab extends Match {
  private again = AGAIN;

  constructor(player: { id: string; name: string }, course = cardCourse()) {
    super({ mode: 'solo', holes: course.holes, players: [player] });
  }

  override hand(): HeldCard[] {
    return POOL_CARDS.map((card) => ({ card, level: 1 }));
  }

  /** As many putts as you want. */
  override strokeLimit(): number {
    return 99;
  }

  override startHole(index: number): void {
    this.collected.length = 0;
    this.again = AGAIN;
    super.startHole(index);
  }

  /** The next hole along, or the one before (it goes round). */
  go(by: number): void {
    const n = this.cfg.holes.length;
    this.startHole((((this.holeIndex + by) % n) + n) % n);
  }

  /** Back to the tee, whenever you like. */
  override reposition(): boolean {
    this.startHole(this.holeIndex);
    return true;
  }

  protected override checkHoleEnd(): void {
    if (!this.done[this.players[0].id]) return;
    this.again -= DT;
    if (this.again <= 0) this.startHole(this.holeIndex);
  }
}
