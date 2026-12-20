import type { Collectible, Obstacle, Solid, Vec3, Zone } from '../schema';
import { pick, range } from '../rng';
import { coinLine, item, pillar, zone } from '../courses/builder';
import { greens, lane, type Station } from '../courses/shapes';
import { ROLLS, STONE, lerp, type Built, type Ctx } from './piecekit';

/**
 * Drawn routes: holes made up from scratch along a smooth curve, as a pen would draw them. Each
 * family is a way of drawing (a snake, a horseshoe, a snail shell, a string of rooms...), and every
 * hole takes its own turn lengths, widths, hills and furniture, so two holes of one family still
 * differ. A drawing that crosses itself is thrown away and drawn again.
 */
export type RouteId =
  | 'serpent'
  | 'horseshoe'
  | 'hook'
  | 'snail'
  | 'omega'
  | 'meander'
  | 'lightning'
  | 'rooms'
  | 'ballroom'
  | 'causeway'
  | 'coaster'
  | 'islets';

/** A stretch of the drawing. */
interface Seg {
  len: number;
  /** How far it turns over its length (radians, + to the left). */
  turn?: number;
  /** A round room this wide (radius) fills the stretch. */
  room?: number;
  /** A bridge: no rails, water below. */
  bridge?: boolean;
  /** Width of the lane here, as a share of the hole's own. */
  w?: number;
}

/** How the ground rises and falls along a route. */
type Ground = 'flat' | 'down' | 'up' | 'hill' | 'waves' | 'coaster';

interface Family {
  minDepth: number;
  draw: (c: Ctx, w: number) => Seg[];
  grounds: Ground[];
  /** Lane width, as a share of the usual. */
  width?: number;
  /** Size of the green, as a share of the usual. */
  green?: number;
  /** How far bends are banked (m a side), as a share of the usual. */
  bank?: number;
  tips: string[];
  nouns: string[];
}

const DEG = Math.PI / 180;
const arc = (radius: number, deg: number): Seg => ({ len: Math.abs(deg) * DEG * radius, turn: deg * DEG });
const go = (len: number, w?: number): Seg => ({ len, w });
const room = (radius: number): Seg => ({ len: radius * 2, room: radius });
const bridge = (len: number, w = 0.55): Seg => ({ len, bridge: true, w });

const FAMILIES: Record<RouteId, Family> = {
  serpent: {
    minDepth: 0,
    draw: (c, w) => {
      const n = 2 + Math.round(c.t * 1.6 + c.r());
      const out: Seg[] = [go(range(c.r, 2, 3.4))];
      let side = 1;
      for (let k = 0; k <= n; k++) {
        // Half a bend to leave the line and half to come back to it.
        const a = range(c.r, 85, 150) * (k === 0 || k === n ? 0.5 : 1);
        out.push(arc(w / 2 + range(c.r, 1, 2), a * side), go(range(c.r, 0.5, 1.8)));
        side = -side;
      }
      return out;
    },
    grounds: ['flat', 'down', 'waves', 'flat'],
    tips: [
      'Use the banks: a firm putt can ride round a bend.',
      'Cut the corners, or let the banks carry you.',
    ],
    nouns: ['Serpent', 'Wriggle', 'Slalom', 'Snake'],
  },
  horseshoe: {
    minDepth: 0,
    draw: (c, w) => {
      const R = w / 2 + range(c.r, 1.4, 3.4);
      const out = [go(range(c.r, 3, 6)), arc(R, range(c.r, 165, 200)), go(range(c.r, 2, 5.5))];
      // Some come back the other way for a second pass.
      if (c.r() < 0.35 + 0.4 * c.t)
        out.push(arc(w / 2 + range(c.r, 1.2, 2), -range(c.r, 150, 185)), go(range(c.r, 2, 4)));
      return out;
    },
    grounds: ['flat', 'up', 'down', 'hill'],
    bank: 1.25,
    tips: ['One big bend: hug the bank and keep your speed.'],
    nouns: ['Horseshoe', 'Hairpin', 'U-Turn', 'Switchback'],
  },
  hook: {
    minDepth: 0,
    draw: (c, w) => [
      go(range(c.r, 4, 7.5)),
      arc(range(c.r, 5, 8), -range(c.r, 15, 45)),
      go(range(c.r, 0.5, 2.5)),
      arc(w / 2 + range(c.r, 1.3, 2.2), range(c.r, 195, 245)),
      go(range(c.r, 0.3, 1.2)),
    ],
    grounds: ['flat', 'down', 'hill'],
    tips: ['The green is tucked inside the hook: go round, not through.'],
    nouns: ['Hook', 'Crook', 'Fishhook', 'Curl'],
  },
  snail: {
    minDepth: 1,
    draw: (c, w) => {
      const gap = w + 0.85;
      const quarters = 4 + Math.round(c.t * 1.6 + c.r());
      const inner = w / 2 + 1.75;
      const out: Seg[] = [go(range(c.r, 2.5, 4.5))];
      for (let k = quarters; k > 0; k--) out.push(arc(inner + (gap * k) / 4, 90));
      // The green turns in to the middle of the shell.
      out.push(arc(w / 2 + 0.5, 75));
      return out;
    },
    grounds: ['flat', 'down', 'up'],
    width: 0.88,
    green: 0.72,
    bank: 1.5,
    tips: ['Round and round to the middle: a full-power putt rides the bank a long way.'],
    nouns: ['Snail Shell', 'Whirl', 'Coil', 'Spiral Walk'],
  },
  omega: {
    minDepth: 1,
    draw: (c, w) => {
      const a = range(c.r, 55, 85);
      return [
        go(range(c.r, 2, 3.5)),
        arc(w / 2 + range(c.r, 1, 1.6), -a),
        arc(w / 2 + range(c.r, 1.9, 2.9), 180 + 2 * a - range(c.r, 10, 40)),
        arc(w / 2 + range(c.r, 1, 1.6), -a),
        go(range(c.r, 2, 4)),
      ];
    },
    grounds: ['flat', 'hill', 'down'],
    bank: 1.2,
    tips: ['Out, all the way round, and away again.'],
    nouns: ['Balloon', 'Omega', 'Roundel', 'Big Wheel'],
  },
  meander: {
    minDepth: 0,
    draw: (c) => {
      const n = 4 + Math.round(c.t * 2 + c.r());
      const out: Seg[] = [go(range(c.r, 1.8, 3))];
      let heading = 0,
        side = c.r() < 0.5 ? 1 : -1;
      for (let k = 0; k < n; k++) {
        let a = side * range(c.r, 25, 70);
        if (Math.abs(heading + a) > 85) a = -a;
        heading += a;
        out.push({ ...arc(range(c.r, 3, 6), a), w: pick(c.r, [0.62, 1, 1.35, 1.6]) });
        side = c.r() < 0.75 ? -side : side;
        if (c.r() < 0.4) out.push(go(range(c.r, 1.5, 3), pick(c.r, [0.6, 1, 1.5])));
      }
      return out;
    },
    grounds: ['waves', 'flat', 'down', 'hill'],
    tips: ['It opens up and squeezes in: slow down for the narrows.'],
    nouns: ['Meander', 'Ramble', 'Narrows', 'Wander'],
  },
  lightning: {
    minDepth: 1,
    draw: (c, w) => {
      const n = 2 + Math.round(c.t * 1.5 + c.r());
      const out: Seg[] = [go(range(c.r, 2.5, 4.5))];
      let side = 1;
      const first = range(c.r, 45, 65);
      out.push(arc(w / 2 + 0.55, first * side));
      for (let k = 0; k < n; k++) {
        out.push(go(range(c.r, 2.8, 5)));
        side = -side;
        out.push(arc(w / 2 + 0.55, range(c.r, 95, 130) * side));
      }
      out.push(go(range(c.r, 2, 3.5)));
      return out;
    },
    grounds: ['flat', 'down', 'up'],
    width: 0.92,
    bank: 0.4,
    tips: ['Sharp corners: bank the ball off the rail to turn them.'],
    nouns: ['Lightning', 'Zigzag', 'Thunderbolt', 'Dogleg'],
  },
  rooms: {
    minDepth: 0,
    draw: (c) => {
      const n = 2 + Math.round(c.t * 1.3 + c.r() * 0.8);
      const out: Seg[] = [go(range(c.r, 1.8, 3))];
      let heading = 0;
      for (let k = 0; k < n; k++) {
        out.push(room(range(c.r, 2, 2.9)), go(0.5, 0.68));
        let a = (c.r() < 0.5 ? 1 : -1) * range(c.r, 25, 80);
        if (Math.abs(heading + a) > 95) a = -a;
        heading += a;
        out.push({ ...arc(range(c.r, 1.5, 2.4), a), w: 0.68 }, go(0.5, 0.68));
      }
      return out;
    },
    grounds: ['flat', 'down', 'flat'],
    bank: 0,
    tips: ['Room to room: line up with the way out before you leave.'],
    nouns: ['Parlours', 'Chambers', 'Beads', 'Gallery'],
  },
  ballroom: {
    minDepth: 1,
    draw: (c) => [
      go(range(c.r, 1.8, 3.2)),
      room(range(c.r, 3.9, 4.9)),
      go(0.6, 0.75),
      { ...arc(2.2, pick(c.r, [-1, 1]) * range(c.r, 0, 75)), w: 0.75 },
      go(range(c.r, 0.5, 1.6), 0.75),
    ],
    grounds: ['flat'],
    tips: ['Wide open: there are a dozen lines through, and only one way out.'],
    nouns: ['Ballroom', 'Arena', 'Playground', 'Great Hall'],
  },
  causeway: {
    minDepth: 2,
    draw: (c) => {
      const out: Seg[] = [go(range(c.r, 2, 3))];
      const n = 1 + Math.round(c.t + c.r());
      for (let k = 0; k < n; k++)
        out.push(
          { len: range(c.r, 4, 6), bridge: true, w: lerp(0.85, 0.66, c.t) },
          { ...arc(range(c.r, 2.6, 4), pick(c.r, [-1, 1]) * range(c.r, 30, 85)) },
          go(range(c.r, 0.8, 1.6)),
        );
      return out;
    },
    grounds: ['flat'],
    tips: ['No rails over the water: straight and steady does it.'],
    nouns: ['Causeway', 'Boardwalk', 'Tightrope', 'Long Dock'],
  },
  coaster: {
    minDepth: 3,
    draw: (c, w) => [
      go(range(c.r, 3.5, 5)),
      arc(w / 2 + range(c.r, 2, 3.4), range(c.r, 70, 120)),
      go(range(c.r, 3, 5)),
      arc(w / 2 + range(c.r, 2, 3), -range(c.r, 90, 175)),
      go(range(c.r, 3, 5.5)),
    ],
    grounds: ['coaster'],
    bank: 1.5,
    tips: ['Down the big drop and up the other side: let it run.'],
    nouns: ['Coaster', 'Big Dipper', 'Plunge', 'Swoop'],
  },
  islets: {
    minDepth: 1,
    draw: (c) => {
      const n = 2 + Math.round(c.t * 1.2 + c.r() * 0.7);
      const out: Seg[] = [go(range(c.r, 1.4, 2.2)), bridge(range(c.r, 1.8, 2.4), lerp(0.62, 0.5, c.t))];
      let heading = 0;
      for (let k = 0; k < n; k++) {
        let a = (c.r() < 0.5 ? 1 : -1) * range(c.r, 30, 75);
        if (Math.abs(heading + a) > 85) a = -a;
        heading += a;
        // (The turn is made on the island: in by one bridge, out by another.)
        const R = range(c.r, 1.45, 1.95);
        out.push({ len: R * 2, turn: a * DEG, room: R }, bridge(range(c.r, 1.8, 2.8), lerp(0.62, 0.5, c.t)));
      }
      return out;
    },
    grounds: ['flat'],
    bank: 0,
    tips: ['Island to island: stop on each one and line up the next bridge.'],
    nouns: ['Islets', 'Stepping Stones', 'Archipelago', 'Lily Pads'],
  },
};

export const ROUTE_IDS = Object.keys(FAMILIES) as RouteId[];
export const routeMinDepth = (id: RouteId): number => FAMILIES[id].minDepth;
export const routeNouns = (id: RouteId): string[] => FAMILIES[id].nouns;

/** A point of a finished drawing. */
interface Pt {
  x: number;
  z: number;
  y: number;
  /** Heading (radians). */
  a: number;
  /** How hard it turns here (1/m, + to the left). */
  k: number;
  w: number;
  /** Distance from the tee. */
  s: number;
  seg: number;
}

const STEP = 0.35;
/** Room past the cup. */
const BEHIND = 1.35;

/** Walks the drawing and notes a point every third of a metre. */
function trace(segs: Seg[], w: number, side: number): Pt[] {
  const out: Pt[] = [];
  let x = 0,
    z = 0,
    a = 0,
    s = 0;
  segs.forEach((g, seg) => {
    const n = Math.max(1, Math.round(g.len / STEP));
    const d = g.len / n,
      turn = ((g.turn ?? 0) * side) / n;
    for (let i = 0; i < n; i++) {
      const u = (i / n) * g.len;
      const round = g.room ? 2 * Math.sqrt(Math.max(0, g.room ** 2 - (u - g.len / 2) ** 2)) : 0;
      out.push({ x, z, y: 0, a, k: turn / d, w: Math.max(w * (g.w ?? 1), round), s, seg });
      a += turn / 2;
      x += Math.cos(a) * d;
      z += Math.sin(a) * d;
      a += turn / 2;
      s += d;
    }
  });
  const g = segs[segs.length - 1];
  out.push({ x, z, y: 0, a, k: 0, w: g.room ? w * 0.6 : w * (g.w ?? 1), s, seg: segs.length - 1 });
  return out;
}

/** Widths ease from one to the next, except round a room, whose curve is its own. */
function easeWidths(p: Pt[], segs: Seg[]): void {
  const raw = p.map((q) => q.w);
  p.forEach((q, i) => {
    if (segs[q.seg].room) return;
    let sum = 0,
      n = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(p.length - 1, i + 3); j++) {
      if (segs[p[j].seg].room) continue;
      sum += raw[j];
      n++;
    }
    q.w = sum / n;
  });
}

/** Does the drawing keep clear of itself, rails and a little ground between included? */
function clearOfItself(p: Pt[]): boolean {
  for (let i = 0; i < p.length; i += 2)
    for (let j = i + 2; j < p.length; j += 2) {
      const need = (p[i].w + p[j].w) / 2 + 0.62;
      // Close along the route is close in space too.
      if (p[j].s - p[i].s < need * 1.5) continue;
      if (Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z) < need) return false;
    }
  // No bend may be tighter than its lane is wide.
  return p.every((q) => Math.abs(q.k) < 1e-6 || q.w / 2 + 0.25 < 1 / Math.abs(q.k) || q.w < 0.1);
}

const smooth = (u: number) => {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
};

/** Raises and lowers the route. Ends, rooms and bridges stay level. */
function shapeGround(p: Pt[], segs: Seg[], kind: Ground, c: Ctx, end: number): void {
  if (kind === 'flat') return;
  const level = (q: Pt) => !!segs[q.seg].room || !!segs[q.seg].bridge;
  // Where the ground may change: well after the tee, well before the cup.
  const from = 1.6,
    to = end - 2.6;
  const free: number[] = [];
  p.forEach((q) => {
    if (q.s >= from && q.s <= to && !level(q)) free.push(q.s);
  });
  if (free.length < 8) return;
  const steps: { a: number; b: number; dy: number }[] = [];
  const span = to - from;
  if (kind === 'down' || kind === 'up') {
    const n = span > 11 ? 3 : 2;
    const run = span / n;
    for (let k = 0; k < n; k++) {
      const len = Math.min(run * 0.75, 3.4);
      const a = from + run * k + (run - len) * c.r();
      steps.push({ a, b: a + len, dy: kind === 'down' ? -range(c.r, 0.3, 0.55) : range(c.r, 0.2, 0.32) });
    }
  } else if (kind === 'hill') {
    const mid = from + span * range(c.r, 0.4, 0.6);
    const h = range(c.r, 0.4, 0.65);
    const run = Math.min(3.6, span * 0.36);
    steps.push({ a: mid - run - 0.5, b: mid - 0.5, dy: h }, { a: mid + 0.5, b: mid + 0.5 + run, dy: -h });
  } else if (kind === 'coaster') {
    const drop = range(c.r, 1.3, 1.8);
    const up = drop * range(c.r, 0.32, 0.45);
    steps.push(
      { a: from, b: from + span * 0.36, dy: -drop },
      { a: from + span * 0.44, b: from + span * 0.66, dy: up },
      { a: from + span * 0.74, b: to, dy: -range(c.r, 0.5, 0.8) },
    );
  } else {
    const n = Math.max(2, Math.round(span / 5));
    const run = span / n;
    for (let k = 0; k < n; k++) {
      const a = from + run * k,
        h = range(c.r, 0.22, 0.34);
      steps.push({ a, b: a + run / 2, dy: h }, { a: a + run / 2, b: a + run, dy: -h });
    }
  }
  // A step that would tilt a room or a bridge is left out (its drop with it).
  const ok = steps.filter((st) => !p.some((q) => level(q) && q.s > st.a - 0.2 && q.s < st.b + 0.2));
  for (const q of p) for (const st of ok) q.y += st.dy * smooth((q.s - st.a) / (st.b - st.a));
  const low = p[p.length - 1].y;
  for (const q of p) q.y -= low;
}

/** Furniture that stands across a straight stretch of lane. */
type Gear =
  | 'sand'
  | 'boost'
  | 'bumpers'
  | 'pendulum'
  | 'roller'
  | 'mover'
  | 'windmill'
  | 'posts'
  | 'magnet'
  | 'spinner'
  | 'ice';

function gearPool(c: Ctx, depth: number): Gear[] {
  const socks = c.socks ?? 0;
  const pool: Gear[] = ['posts', 'bumpers', 'boost'];
  if (!socks) pool.push('sand', 'sand');
  if (depth >= 2) pool.push('spinner', 'roller');
  if (depth >= 3) pool.push('pendulum', 'mover');
  if (depth >= 5) pool.push('windmill', 'magnet');
  if (depth >= 6 && socks < 2) pool.push('ice');
  const own: Record<string, Gear[]> = {
    meadow: ['posts', 'windmill'],
    candy: ['bumpers', 'roller'],
    frozen: socks < 2 ? ['ice', 'roller'] : ['roller'],
    clockwork: ['pendulum', 'mover', 'spinner'],
    space: ['magnet', 'boost'],
    sakura: ['pendulum', 'bumpers'],
    lagoon: ['roller', 'boost'],
    temple: ['pendulum', 'spinner'],
  };
  pool.push(...(own[c.world] ?? []).filter((g) => depth >= 2 || pool.includes(g)));
  return pool;
}

/** Builds one drawn hole. */
export function drawnRoute(id: RouteId, c: Ctx, depth: number): Built {
  const F = FAMILIES[id];
  const r = c.r;
  let pts: Pt[] = [];
  let segs: Seg[] = [];
  let G = 0;
  let cupS = 0;
  let clear = false;
  for (let tries = 0; tries < 80 && !clear; tries++) {
    // A drawing that will not fit is tried again a little smaller.
    G = lerp(1.95, 1.5, c.t) * (F.green ?? 1) * (tries < 40 ? 1 : 0.85);
    const w = lerp(2.5, 1.95, c.t) * (F.width ?? 1) * range(r, 0.92, 1.12) * (tries < 40 ? 1 : 0.9);
    segs = [...F.draw(c, w), { len: G + BEHIND - 0.15, room: G }];
    // The last room is cut off flat behind the cup.
    segs[segs.length - 1].room = G;
    pts = trace(segs, w, c.s);
    easeWidths(pts, segs);
    // Once past the middle of the last room, the green keeps its width and then rounds off.
    const last = pts.filter((q) => q.seg === segs.length - 1);
    const s0 = last[0].s;
    cupS = s0 + G * range(r, 0.95, 1.15);
    for (const q of last) {
      const u = q.s - s0;
      const enter = Math.max(w * 0.98, 2 * Math.sqrt(Math.max(0, G * G - (G - Math.min(u, G)) ** 2)));
      const left = pts[pts.length - 1].s - q.s;
      q.w =
        u <= G
          ? enter
          : Math.max(G * 1.15, 2 * G * Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - left / 1.2) ** 2 * 0.7)));
    }
    clear = clearOfItself(pts);
  }
  const total = pts[pts.length - 1].s;
  const ground = pick(r, F.grounds);
  shapeGround(pts, segs, ground, c, cupS);
  // Overshoot comes back: the green lifts behind the cup (less and less, deeper in).
  const lip = lerp(0.3, 0.1, c.t);
  for (const q of pts)
    if (q.s > cupS + 0.75) q.y += lip * smooth((q.s - cupS - 0.75) / (total - cupS - 0.75));

  const bankMax = lerp(0.5, 0.26, c.t) * (F.bank ?? 1);
  const bankOf = (q: Pt) => {
    if (segs[q.seg].room || segs[q.seg].bridge || Math.abs(q.k) < 1e-6) return 0;
    return -Math.sign(q.k) * bankMax * Math.min(1, Math.abs(q.k) * 3);
  };
  const raw = pts.map(bankOf);
  // Banks rise and fall away over a metre or so.
  const banks = raw.map((_, i) => {
    let sum = 0,
      n = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(raw.length - 1, i + 3); j++) {
      sum += raw[j];
      n++;
    }
    return segs[pts[i].seg].room ? 0 : sum / n;
  });
  const stations: Station[] = pts.map((q, i) => ({ x: q.x, z: q.z, y: q.y, w: q.w, bank: banks[i] }));
  // A little green behind the tee.
  stations.unshift({ ...stations[0], x: -0.75 });
  const shape = lane(stations);

  const near = (x: number, z: number): Pt => {
    let best = pts[0],
      d = Infinity;
    for (const q of pts) {
      const e = Math.hypot(q.x - x, q.z - z);
      if (e < d) {
        d = e;
        best = q;
      }
    }
    return best;
  };
  const solids: Solid[] = greens([shape], {
    wallH: ground === 'coaster' ? 0.55 : 0.42,
    open: (x, z) => !!segs[near(x, z).seg].bridge,
  });
  const zones: Zone[] = [];
  const obstacles: Obstacle[] = [];
  const collectibles: Collectible[] = [];
  const keep: [number, number, number][] = [];
  const stone = STONE[c.world];
  const at = (s: number): Pt => pts.reduce((b, q) => (Math.abs(q.s - s) < Math.abs(b.s - s) ? q : b));
  const off = (q: Pt, l: number, along = 0): Vec3 => [
    q.x + Math.cos(q.a) * along - Math.sin(q.a) * l,
    q.y,
    q.z + Math.sin(q.a) * along + Math.cos(q.a) * l,
  ];
  let hard = 0;

  // ---- Water under and beside the bridges.
  segs.forEach((g, i) => {
    if (!g.bridge) return;
    const own = pts.filter((q) => q.seg === i);
    const a = own[0],
      b = own[own.length - 1];
    const m = own[Math.floor(own.length / 2)];
    const len = b.s - a.s + STEP;
    zones.push(zone('water', m.x, m.z, len + 1.4, m.w + 5, m.y, { rotY: -m.a }));
    hard += 0.7 + len * 0.06;
  });

  // ---- Rooms: each has something in the middle to play round.
  const sideStep = new Map<number, number>();
  const taken: { x: number; z: number; r: number }[] = [];
  const free = (p: Vec3, rad: number) =>
    taken.every((q) => Math.hypot(q.x - p[0], q.z - p[2]) > q.r + rad + 0.75);
  let bumps = 0;
  const bumper = (p: Vec3, radius = 0.32) => {
    if (bumps >= 4) return;
    obstacles.push({
      type: 'bumper',
      id: `rb${bumps++}`,
      pos: p,
      radius,
      height: 0.4,
      strength: 1,
      phase: 0,
    });
    taken.push({ x: p[0], z: p[2], r: radius });
  };
  const used = new Set<string>();
  segs.forEach((g, i) => {
    if (!g.room || i === segs.length - 1) return;
    const R = g.room;
    const own = pts.filter((q) => q.seg === i);
    const m = own[Math.floor(own.length / 2)];
    const big = R > 3.4;
    const socks = c.socks ?? 0;
    const kinds = ['stone', 'posts'];
    if (R > 1.9) kinds.push('bumpers');
    if (R > 1.9 && !socks) kinds.push('sand');
    if (depth >= 2 && R > 1.9) kinds.push('spinner');
    if (depth >= 4 && R > 1.9) kinds.push('magnet');
    if (id === 'islets') kinds.splice(0, kinds.length, 'none', 'none', 'post');
    const fresh = kinds.filter((k) => !used.has(k) || k === 'none');
    const kind = pick(r, fresh.length ? fresh : kinds);
    used.add(kind);
    const coinRing = (rad: number, n: number) => {
      for (let k = 0; k < n; k++) {
        const a = m.a + ((k + 0.5) / n) * Math.PI * 2;
        collectibles.push(item(c.id, 'coin', m.x + Math.cos(a) * rad, m.y, m.z + Math.sin(a) * rad));
      }
    };
    switch (kind) {
      case 'stone': {
        // A great stone (or a ring of posts in a big room): left or right of it?
        const d = Math.min(2.6, R * range(r, 0.6, 0.8));
        solids.push(pillar(m.x, m.z, d, m.y, 0.75, stone));
        taken.push({ x: m.x, z: m.z, r: d / 2 });
        sideStep.set(i, (d / 2 + (R - d / 2) / 2) * (r() < 0.5 ? 1 : -1));
        hard += 0.5;
        break;
      }
      case 'posts':
      case 'post': {
        const n = kind === 'post' ? 1 : big ? 7 : 4;
        for (let k = 0; k < n; k++) {
          const a = m.a + ((k + 0.5) / n) * Math.PI * 2;
          const rad = n === 1 ? 0 : R * (big && k % 2 ? 0.62 : 0.45);
          const l = n === 1 ? R * 0.42 * (r() < 0.5 ? 1 : -1) : 0;
          solids.push(
            pillar(
              m.x + Math.cos(a) * rad - Math.sin(m.a) * l,
              m.z + Math.sin(a) * rad + Math.cos(m.a) * l,
              0.4,
              m.y,
              0.6,
              stone,
            ),
          );
        }
        hard += n === 1 ? 0.15 : 0.35;
        break;
      }
      case 'bumpers':
        for (let k = 0; k < (big ? 4 : 3); k++) {
          const a = m.a + 0.5 + (k / (big ? 4 : 3)) * Math.PI * 2;
          bumper([m.x + Math.cos(a) * R * 0.48, m.y, m.z + Math.sin(a) * R * 0.48], big ? 0.42 : 0.3);
        }
        hard += 0.4;
        break;
      case 'sand': {
        const e = R * range(r, 0.85, 1.05);
        zones.push(
          zone(c.world === 'candy' ? 'sticky' : 'sand', m.x, m.z, e, e, m.y, { rotY: -m.a + Math.PI / 4 }),
        );
        taken.push({ x: m.x, z: m.z, r: e * 0.7 });
        sideStep.set(i, R * 0.72 * (r() < 0.5 ? 1 : -1));
        hard += 0.35;
        break;
      }
      case 'spinner':
        obstacles.push({
          type: 'spinner',
          id: `rs${i}`,
          pos: [m.x, m.y, m.z],
          length: Math.min(4.4, R * 1.15),
          arms: big ? 3 : 2,
          speed: lerp(0.6, 1.3, c.t) * (r() < 0.5 ? 1 : -1),
          height: 0.3,
          thickness: 0.18,
          phase: r() * 6,
        });
        taken.push({ x: m.x, z: m.z, r: Math.min(2.2, R * 0.58) });
        hard += 0.55;
        break;
      case 'magnet':
        obstacles.push({
          type: 'magnet',
          id: `rm${i}`,
          pos: [m.x - Math.sin(m.a) * R * 0.45, m.y, m.z + Math.cos(m.a) * R * 0.45],
          radius: R * 0.8,
          strength: 4,
          period: 0,
          phase: 0,
        });
        hard += 0.4;
        break;
    }
    // Big rooms have more going on round the edge, and something worth the trip.
    if (big) {
      for (const sd of [1, -1]) {
        const p = off(m, sd * R * 0.8, range(r, -0.8, 0.8));
        if (r() < 0.5) bumper(p, 0.34);
        else solids.push(pillar(p[0], p[2], 0.8, m.y, 0.65, stone));
      }
      const p = off(m, (r() < 0.5 ? 1 : -1) * R * 0.45, R * 0.62);
      collectibles.push(item(c.id, 'gem', p[0], m.y, p[2]));
      hard += 0.3;
    } else if (kind === 'none') collectibles.push(item(c.id, 'coin', m.x, m.y, m.z));
    if (kind === 'stone' || kind === 'sand') coinRing(R * 0.74, 4);
  });

  // ---- Furniture on the straights that are level and long enough for it.
  const spots: Pt[] = [];
  const quiet = (q: Pt, reach: number) =>
    pts.every(
      (p) =>
        Math.abs(p.s - q.s) > reach ||
        (Math.abs(p.k) < 0.02 && Math.abs(p.y - q.y) < 0.02 && !segs[p.seg].room && !segs[p.seg].bridge),
    );
  for (const q of pts)
    if (q.w > 1.5 && q.s > 2.6 && q.s < cupS - G - 0.9 && quiet(q, 0.75) && spots.every((p) => q.s - p.s > 3))
      spots.push(q);
  const want = Math.min(spots.length, 1 + Math.round(c.t * 2 + (c.boss ? 1 : 0)));
  const pool = gearPool(c, depth);
  for (let n = 0; n < want; n++) {
    const q = spots.splice(Math.floor(r() * spots.length), 1)[0];
    const roomy = quiet(q, 1.5);
    const choices = pool.filter((g) => !used.has(`g:${g}`) && (roomy || !['windmill', 'boost'].includes(g)));
    if (!choices.length) break;
    const g = pick(r, choices);
    used.add(`g:${g}`);
    const half = q.w / 2;
    const rot = { rotY: -q.a };
    switch (g) {
      case 'sand':
        zones.push(zone(c.world === 'candy' ? 'sticky' : 'sand', q.x, q.z, 1.5, q.w * 0.6, q.y, rot));
        hard += 0.25;
        break;
      case 'ice':
        zones.push(zone('ice', q.x, q.z, 1.5, q.w, q.y, rot));
        hard += 0.25;
        break;
      case 'boost':
        zones.push(zone('boost', q.x, q.z, 1.1, q.w * 0.55, q.y, { dir: q.a, strength: 7.5, ...rot }));
        hard -= 0.1;
        break;
      case 'bumpers': {
        const sd = r() < 0.5 ? 1 : -1;
        const a = off(q, sd * half * 0.5, -0.45),
          b = off(q, -sd * half * 0.5, 0.75);
        if (free(a, 0.28)) bumper(a, 0.28);
        if (free(b, 0.28)) bumper(b, 0.28);
        hard += 0.3;
        break;
      }
      case 'posts':
        for (const [l, d] of [
          [half * 0.45, -0.5],
          [-half * 0.45, 0.5],
        ]) {
          const p = off(q, l, d);
          solids.push(pillar(p[0], p[2], 0.4, q.y, 0.6, stone));
        }
        hard += 0.25;
        break;
      case 'spinner': {
        const p: Vec3 = [q.x, q.y, q.z];
        const len = Math.min(2, q.w * 0.78);
        if (!free(p, len / 2)) break;
        obstacles.push({
          type: 'spinner',
          id: `gs${n}`,
          pos: p,
          length: len,
          arms: 2,
          speed: lerp(0.7, 1.6, c.t) * (r() < 0.5 ? 1 : -1),
          height: 0.3,
          thickness: 0.18,
          phase: r() * 6,
        });
        taken.push({ x: q.x, z: q.z, r: len / 2 });
        hard += 0.5;
        break;
      }
      case 'roller': {
        const radius = Math.max(0.22, Math.min(0.34, q.w * 0.15));
        obstacles.push({
          type: 'roller',
          id: `gr${n}`,
          from: off(q, half - radius - 0.08),
          to: off(q, -(half - radius - 0.08)),
          radius,
          period: lerp(4.2, 2.8, c.t),
          look: ROLLS[c.world] ?? 'steel',
          phase: r() * 6,
        });
        hard += 0.45;
        break;
      }
      case 'pendulum':
        obstacles.push({
          type: 'pendulum',
          id: `gp${n}`,
          pos: [q.x, q.y, q.z],
          rotY: q.a,
          width: q.w,
          period: lerp(3.4, 2.5, c.t),
          swing: 1,
          phase: r() * 6,
        });
        hard += 0.45;
        break;
      case 'mover': {
        const travel = q.w * 0.25;
        const a = off(q, travel),
          b = off(q, -travel);
        obstacles.push({
          type: 'mover',
          id: `gm${n}`,
          size: [0.4, 0.5, q.w * 0.48],
          from: [a[0], q.y + 0.25, a[2]],
          to: [b[0], q.y + 0.25, b[2]],
          period: lerp(3.8, 2.6, c.t),
          rotY: q.a,
          role: 'block',
          phase: r() * 6,
        });
        hard += 0.45;
        break;
      }
      case 'windmill': {
        const p: Vec3 = [q.x, q.y, q.z];
        if (!free(p, 1)) break;
        obstacles.push({
          type: 'windmill',
          id: `gw${n}`,
          pos: p,
          rotY: q.a,
          speed: lerp(0.7, 1.2, c.t),
          bladeLength: Math.min(1.9, q.w * 0.85),
          tunnelWidth: 0.8,
          baseWidth: q.w + 0.4,
          phase: r() * 6,
        });
        taken.push({ x: q.x, z: q.z, r: 1 });
        hard += 0.6;
        break;
      }
      case 'magnet': {
        const p = off(q, half * 0.7 * (r() < 0.5 ? 1 : -1));
        obstacles.push({
          type: 'magnet',
          id: `gg${n}`,
          pos: p,
          radius: 1.7,
          strength: 4,
          period: 0,
          phase: 0,
        });
        hard += 0.35;
        break;
      }
    }
  }

  // ---- Coins along the line (outside of bends, where a firm putt runs), a gem off it.
  const runs = 2 + Math.round(r());
  for (let k = 0; k < runs; k++) {
    const q = at(range(r, 0.15, 0.85) * cupS);
    if (segs[q.seg].room) continue;
    const l = -Math.sign(q.k) * q.w * 0.2;
    const e = at(q.s + 1.3);
    if (segs[e.seg].room) continue;
    collectibles.push(...coinLine(c.id, off(q, l), off(e, l), 3));
  }
  if (!collectibles.some((x) => x.kind === 'gem')) {
    const q = at(range(r, 0.45, 0.8) * cupS);
    const p = off(q, q.w * 0.32 * (r() < 0.5 ? 1 : -1));
    collectibles.push(item(c.id, 'gem', p[0], q.y, p[2]));
  }

  // ---- The cup, a little off the middle of its green.
  const cq = at(cupS);
  const cup = off(cq, range(r, -0.35, 0.35) * G * 0.7);
  cup[1] = 0;
  const path: Vec3[] = [];
  pts.forEach((q, i) => {
    if (q.s >= cupS - 0.6 || (i % 3 && i !== 0)) return;
    // Round the stone, not through it.
    const l = sideStep.get(q.seg);
    if (l === undefined) path.push([q.x, q.y + Math.abs(banks[i]) / 2, q.z]);
    else {
      const own = pts.filter((p) => p.seg === q.seg);
      const u = (q.s - own[0].s) / (own[own.length - 1].s - own[0].s || 1);
      path.push(off(q, l * Math.sin(Math.PI * Math.max(0, Math.min(1, u)))));
    }
  });
  path.push(cup);

  const bends = segs.reduce((n, g) => n + Math.abs(g.turn ?? 0), 0);
  lastRouteFeatures = { id, clear, ground, length: cupS, bends, hard };
  return {
    par: routePar(cupS, bends, hard, ground, c),
    tee: [0, pts[0].y, 0],
    cup,
    path,
    solids,
    zones,
    obstacles,
    collectibles: spread(collectibles),
    tip: pick(r, F.tips),
    keep,
  };
}

/** Inputs to the par of the most recently drawn route (for tooling). */
export let lastRouteFeatures = { id: '', clear: true, ground: '', length: 0, bends: 0, hard: 0 };

/** Par from how long a route is, how much it turns and what stands on it. */
function routePar(length: number, bends: number, hard: number, ground: Ground, c: Ctx): number {
  const est =
    1.5 + length / 24 + bends * 0.1 + hard * 0.45 - (ground === 'down' || ground === 'coaster' ? 0.3 : 0);
  const raw = est + 0.4 - 0.9 * c.t - (c.boss ? 0.6 : 0);
  return Math.max(c.boss ? 3 : 2, Math.min(c.t > 0.5 ? 7 : 6, Math.round(raw)));
}

/** Two pickups never share a spot (their ids come from where they lie). */
function spread(list: Collectible[]): Collectible[] {
  const out: Collectible[] = [];
  for (const a of list)
    if (out.every((b) => a.id !== b.id && Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]) > 0.3))
      out.push(a);
  return out;
}
