import type { Loadout, ScoreState } from '@ppp/shared';
import type { SessionPlayer } from '../core/Session';

/** Who stands where on the results podium. No 3D here, so it can be tested on its own. */

export type PodiumKind = 'ranked' | 'team' | 'solo' | 'fallen';

export interface Standing {
  id: string;
  name: string;
  loadout: Loadout;
  /** Finishing place in a competitive game; null when nobody is ranked. */
  place: number | null;
  /** Line under the name, e.g. "23 strokes" (empty for a shared relay ball). */
  line: string;
  me: boolean;
}

export interface Standings {
  kind: PodiumKind;
  list: Standing[];
}

function card(score: ScoreState, id: string): { strokes: number; missed: number } | null {
  const holes = score.card[id];
  if (!holes) return null;
  return {
    strokes: holes.reduce<number>((a, b) => a + (b ?? 0), 0),
    missed: holes.filter((x) => x === null).length,
  };
}

export function standings(score: ScoreState, players: SessionPlayer[], me: string): Standings {
  const stand = (p: SessionPlayer, place: number | null): Standing => {
    const c = card(score, p.id);
    return {
      id: p.id,
      name: p.name,
      loadout: p.loadout,
      place,
      line: c ? `${c.strokes} stroke${c.strokes === 1 ? '' : 's'}` : '',
      me: p.id === me,
    };
  };
  const rivals = players.filter((p) => score.entrants.includes(p.id));
  if (score.mode === 'versus' && rivals.length > 1) {
    // Fewest strokes wins; someone who missed holes ranks behind everyone who played them all.
    const key = (p: SessionPlayer) => {
      const c = card(score, p.id);
      return c ? c.missed * 10_000 + c.strokes : Number.MAX_SAFE_INTEGER;
    };
    const sorted = [...rivals].sort((a, b) => key(a) - key(b));
    return {
      kind: 'ranked',
      list: sorted.map((p) => stand(p, 1 + sorted.filter((o) => key(o) < key(p)).length)),
    };
  }
  const lost = !!score.hopper && score.hopper.result !== 'won';
  return {
    kind: lost ? 'fallen' : players.length > 1 ? 'team' : 'solo',
    list: players.map((p) => stand(p, null)),
  };
}

export interface Step {
  x: number;
  w: number;
  h: number;
  /** Number painted on the front, if any. */
  place: number | null;
  color: string;
}

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** Ball scale: smaller when a step is shared. */
  size: number;
}

export interface PodiumLayout {
  steps: Step[];
  /** One per standing, in the same order. */
  spots: Spot[];
  halfWidth: number;
}

const GOLD = '#ffc83d';
const RANKED: Step[] = [
  { x: 0, w: 0.56, h: 0.5, place: 1, color: GOLD },
  { x: -0.58, w: 0.56, h: 0.34, place: 2, color: '#cfd6e6' },
  { x: 0.58, w: 0.56, h: 0.22, place: 3, color: '#e39a5c' },
];

export function podiumLayout({ kind, list }: Standings): PodiumLayout {
  const row = (i: number, n: number, gap: number) => (i - (n - 1) / 2) * gap;
  if (kind === 'ranked') {
    let outside = 0;
    const spots = list.map((s): Spot => {
      const step = RANKED.find((r) => r.place === s.place);
      if (!step) {
        // Fourth and below cheer from the grass, left and right in turn.
        const i = outside++;
        const x = (i % 2 ? 1 : -1) * (1.08 + Math.floor(i / 2) * 0.34);
        return { x, y: 0, z: 0.18, size: 0.8 };
      }
      const tied = list.filter((o) => o.place === s.place);
      const i = tied.indexOf(s);
      const n = tied.length;
      return {
        x: step.x + row(i, n, step.w / n),
        y: step.h,
        z: 0,
        size: n === 1 ? 1 : n === 2 ? 0.75 : Math.max(0.4, 1.6 / n),
      };
    });
    const halfWidth = Math.max(0.95, ...spots.map((s) => Math.abs(s.x) + 0.22));
    return { steps: RANKED, spots, halfWidth };
  }
  const n = list.length;
  const gap = 0.42;
  const w = kind === 'solo' ? 0.64 : Math.max(0.9, n * gap + 0.14);
  const h = kind === 'solo' ? 0.34 : kind === 'team' ? 0.24 : 0;
  return {
    steps: kind === 'fallen' ? [] : [{ x: 0, w, h, place: null, color: GOLD }],
    spots: list.map((_, i) => ({ x: row(i, n, gap), y: h, z: 0, size: 1 })),
    halfWidth: Math.max(0.7, w / 2 + 0.12),
  };
}

/** A name tag in screen pixels: `x` is its centre and `y` its bottom edge. */
export interface TagBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Lifts any name tag that would cover another; lower ones stay put. Returns each bottom edge. */
export function stackTags(boxes: TagBox[], gap = 2): number[] {
  const bottoms = boxes.map((b) => b.y);
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].y - boxes[a].y);
  const placed: number[] = [];
  for (const i of order) {
    const a = boxes[i];
    const covers = (j: number) =>
      Math.abs(a.x - boxes[j].x) < (a.w + boxes[j].w) / 2 + gap &&
      bottoms[i] > bottoms[j] - boxes[j].h - gap &&
      bottoms[i] - a.h - gap < bottoms[j];
    for (let hit = placed.find(covers); hit !== undefined; hit = placed.find(covers))
      bottoms[i] = bottoms[hit] - boxes[hit].h - gap;
    placed.push(i);
  }
  return bottoms;
}
