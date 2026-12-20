import * as THREE from 'three';
import { fbm, noise2, ridged, smoothstep } from '../noise';
import { Mesher, box, cyl, lathe, puff, sheet, speckle, tube, type Paint } from '../sakura/mesher';
import { rngOf } from '../sakura/trees';
import { tower, type Plant } from '../vistas/stage';

/** Models of Sky Temple, built in code: rock pillars, wind-bent pines, halls, gates and flags. */

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const tA = new THREE.Color();
type PaintFn = (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void;

const GOLD = '#e3b04b';
const GILT = { metal: 0.85, gloss: 0.6 };
const TEAL = '#2b8f93';
/** Pale temple stone, worn and a little mossy where rain lies. */
const stone = (base = '#ddd2ba', moss = 0.25): Paint => {
  const c = new THREE.Color(base);
  return (p, n, out) => {
    const s = speckle(Math.round(p.x * 7), Math.round(p.y * 7), Math.round(p.z * 7));
    const w = noise2(p.x * 1.7 + p.z, p.y * 1.3, 4);
    out.copy(c).multiplyScalar(0.84 + 0.12 * s + 0.16 * w);
    out.lerp(tA.set('#7f9a58'), moss * smoothstep(0.55, 0.95, n.y) * smoothstep(0.4, 0.75, w));
  };
};
/** How far out a rounded square reaches at angle `a` (1 at its sides); higher `k`, sharper corners. */
const squared = (a: number, k: number): number =>
  Math.pow(Math.pow(Math.abs(Math.cos(a)), k) + Math.pow(Math.abs(Math.sin(a)), k), -1 / k);
/** 1 up to `from`, then rounding off to nothing at 1. */
const domed = (t: number, from: number): number =>
  Math.sqrt(Math.max(0, 1 - Math.pow(smoothstep(from, 1, t), 2)));

// ── rock ─────────────────────────────────────────────────────────────────────────────────────

/** Sandstone in beds, stained down its face, green wherever something can hold on. `h`: its top. */
const rockPaint =
  (seed: number, h: number, green: number): PaintFn =>
  (p, n, out) => {
    const strata = noise2(p.y * 0.55 + noise2(p.x * 0.2, p.z * 0.2, seed) * 2, 3.3, seed + 1);
    const streak = noise2(Math.atan2(p.z, p.x) * 7, p.y * 0.06, seed + 2);
    const s2 = fbm(p.x * 0.28 + p.y * 0.1, p.z * 0.28 - p.y * 0.07, 3, seed + 3);
    out.set('#c2a684').lerp(tA.set('#ecd7ae'), smoothstep(0.35, 0.75, strata));
    out.lerp(tA.set('#cf8a58'), smoothstep(0.5, 0.8, s2) * 0.5);
    out.lerp(tA.set('#7d6c5c'), smoothstep(0.62, 0.88, streak) * 0.5);
    // Cracks and the undersides of ledges are dark.
    out.multiplyScalar(0.8 + 0.25 * smoothstep(-0.5, 0.3, n.y));
    const g = smoothstep(0.35, 0.7, n.y + (s2 - 0.5) * 0.8) * green;
    out.lerp(
      tA.set(s2 > 0.5 ? '#6f9a4c' : '#44743f'),
      Math.max(g, green * smoothstep(0.93, 0.99, p.y / h) * 0.9),
    );
  };

export interface Pillar {
  geo: THREE.BufferGeometry;
  /** Where the face is, for things that cling to it: radius at angle `th`, height share `t`. */
  face: (th: number, t: number) => number;
}

/** How far a pillar's foot goes on below the clouds (m). */
const FOOT = 16;

/**
 * A quartz pillar `h` metres tall standing in the clouds: squared off, split by upright cracks,
 * stepped by its beds, with a flat green head.
 */
export function pillar(seed: number, r: number, h: number, lo: boolean): Pillar {
  const turn = speckle(seed, 2, 3) * 3;
  const pinch = 0.35 + 0.35 * speckle(seed, 4, 1);
  const face = (th: number, t: number): number => {
    const c = Math.cos(th),
      s = Math.sin(th);
    const plan = squared(th + turn, 5) * (0.8 + 0.4 * noise2(c * 1.3 + seed, s * 1.3, seed));
    const crack = ridged(c * 2.6 + seed * 3, s * 2.6 + t * 0.35, 3, seed + 5);
    const bed = t * h * 0.42 + noise2(c * 1.4, s * 1.4, seed + 9) * 1.6;
    const ledge = Math.abs((bed % 1) - 0.5) * 2;
    const waist = 1 - 0.2 * Math.exp(-(((t - pinch) / 0.2) ** 2)) + 0.16 * Math.pow(1 - t, 3);
    const blocks = 0.88 + 0.24 * noise2(c * 2.2 + seed, s * 2.2 + Math.floor(bed) * 1.7, seed + 11);
    const cut = 1 + 0.05 * smoothstep(0.5, 1, ledge) - 0.16 * smoothstep(0.62, 0.95, crack);
    return r * 0.86 * plan * waist * blocks * cut * domed(t, 0.955);
  };
  // (More rows near the head, where it rounds off.)
  const up = (t: number): number => 1 - Math.pow(1 - t, 1.25);
  const g = tower(
    lo ? 24 : 60,
    lo ? 22 : Math.round(34 + h * 0.6),
    (th, t) => face(th, up(t)),
    (t, th) =>
      -FOOT +
      up(t) * (h + FOOT) +
      1.1 * noise2(Math.cos(th) * 1.5 + seed, Math.sin(th) * 1.5, seed + 4) * smoothstep(0.9, 1, up(t)),
  );
  const m = new Mesher(seed);
  m.jitter = 0;
  m.speck = 0.05;
  m.add(g, rockPaint(seed, h, 1));
  return { geo: m.build(), face: (th, t) => face(th, (t * h + FOOT) / (h + FOOT)) };
}

/** A block of the home crag's own cliff: its head level with the ground, its foot in the cloud. */
export function buttress(seed: number): Plant {
  const m = new Mesher(seed);
  const turn = speckle(seed, 5, 1) * 3;
  const H = 16;
  const g = tower(
    26,
    22,
    (th, t) => {
      const c = Math.cos(th),
        s = Math.sin(th);
      const bed = Math.floor(t * 7 + noise2(c, s, seed) * 1.2);
      const block = 0.74 + 0.34 * noise2(c * 1.6 + seed, s * 1.6 + bed * 2.1, seed + 2);
      return 1.75 * squared(th + turn, 4) * block * (1 + 0.25 * (1 - t)) * domed(t, 0.93);
    },
    (t, th) =>
      -H + t * H + 0.35 * noise2(Math.cos(th) * 1.4, Math.sin(th) * 1.4 + seed, 6) * smoothstep(0.9, 1, t),
  );
  m.add(g, rockPaint(seed, 1e6, 0.85));
  return { wood: m.build(), height: 1, radius: 1.8 };
}

/** A flake of rock floating in the air, green on top, pointed below. `r` across its top. */
export function floater(seed: number, r: number): Mesher {
  const deep = r * (1.5 + 0.7 * speckle(seed, 1, 1));
  const g = tower(
    44,
    26,
    (th, t) => {
      const c = Math.cos(th),
        s = Math.sin(th);
      const plan = 0.75 + 0.45 * noise2(c * 1.4 + seed, s * 1.4, seed);
      const bed = Math.floor(t * 6 + noise2(c * 1.5, s * 1.5, seed + 2) * 2);
      const spikes =
        (0.5 + 0.8 * ridged(c * 2.6, s * 2.6 + t * 1.4 + seed, 3, seed + 3)) *
        (0.8 + 0.4 * noise2(c * 1.8, s * 1.8 + bed * 1.9, seed + 5));
      const body =
        Math.pow(Math.min(1, t / 0.88), 0.85) * THREE.MathUtils.lerp(spikes, 1, smoothstep(0.55, 0.9, t));
      return r * plan * body * domed(t, 0.88);
    },
    (t, th) =>
      -deep *
        Math.pow(1 - Math.min(1, t / 0.9), 0.9) *
        (0.62 + 0.75 * noise2(Math.cos(th) * 1.6 + seed, Math.sin(th) * 1.6, seed + 8)) +
      0.06 * r * noise2(Math.cos(th) * 2, Math.sin(th) * 2, seed + 7) * smoothstep(0.8, 1, t) +
      0.05 * r * smoothstep(0.88, 1, t),
  );
  const m = new Mesher(seed);
  m.jitter = 0;
  const paint = rockPaint(seed, 1e6, 1);
  m.add(g, (p, n, out) => {
    paint(p, n, out);
    if (p.y < 0) out.multiplyScalar(0.72 + 0.28 * smoothstep(-deep, 0, p.y));
  });
  return m;
}

/** A low rock for the garden, split and tilted. */
export function rock(seed: number): Plant {
  const m = new Mesher(seed);
  const rand = rngOf(seed * 31);
  for (let i = 0; i < 3; i++) {
    const r = [0.8, 0.5, 0.34][i];
    const g = tower(
      18,
      12,
      (th, t) => {
        const block = noise2(Math.cos(th) * 1.7 + i, Math.sin(th) * 1.7 + Math.floor(t * 4) * 1.3, seed + i);
        return r * squared(th + i + seed, 4) * (0.7 + 0.45 * block) * domed(t, 0.7);
      },
      (t) => -0.3 + t * r * (i ? 1.5 : 2.2),
    );
    m.push()
      .move([0, 0.75, -0.55][i], 0, [0, 0.25, 0.45][i])
      .turn(rand() * 6)
      .roll((rand() - 0.5) * 0.4);
    m.add(g, rockPaint(seed + i, 1e6, 0.8)).pop();
  }
  return { wood: m.build(), height: 1.6, radius: 1.1 };
}

// ── pines ────────────────────────────────────────────────────────────────────────────────────

/** Tufts of needles standing up and out all over a flat pad of radius r at c. */
function needles(c: THREE.Vector3, r: number, squash: number, rand: () => number): THREE.BufferGeometry {
  const pos: number[] = [],
    nrm: number[] = [];
  const tufts = Math.round(70 * r);
  for (let k = 0; k < tufts; k++) {
    const a = k * 2.39996,
      d = Math.sqrt((k + 0.5) / tufts);
    const b = V(
      c.x + Math.cos(a) * d * r * 0.95,
      c.y + squash * r * 0.8 * Math.sqrt(Math.max(0, 1 - d * d)) - 0.02,
      c.z + Math.sin(a) * d * r * 0.95,
    );
    const out = V(Math.cos(a) * d * 0.9, 0.85 - 0.35 * d, Math.sin(a) * d * 0.9);
    const n = out
      .clone()
      .add(V(0, 0.8, 0))
      .normalize();
    for (let q = 0; q < 4; q++) {
      const dir = out
        .clone()
        .add(V(rand() - 0.5, rand() * 0.4 - 0.1, rand() - 0.5))
        .normalize();
      const side = V(-dir.z, 0, dir.x).normalize().multiplyScalar(0.026);
      for (const p of [
        b.clone().add(side),
        b.clone().sub(side),
        b.clone().addScaledVector(dir, 0.2 + rand() * 0.13),
      ]) {
        pos.push(p.x, p.y, p.z);
        nrm.push(n.x, n.y, n.z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

/**
 * A wind-bent mountain pine: a crooked trunk leaning along +x with flat pads of needles, all
 * swept the same way.
 */
export function pine(seed: number, lean = 0.5, lo = false): Plant {
  const rand = rngOf(seed * 71 + 5);
  const w = new Mesher(seed),
    l = new Mesher(seed + 1);
  l.jitter = 0.1;
  const h = 4.2 + rand() * 1.6;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push(
      V(
        h * lean * t * t + Math.sin(t * 7 + seed) * 0.32 * t,
        h * t - 0.2,
        Math.cos(t * 5 + seed * 2) * 0.35 * t,
      ),
    );
  }
  const bark: PaintFn = (p, _n, out) => {
    const s = speckle(Math.round(p.x * 11), Math.round(p.y * 7), Math.round(p.z * 11));
    out
      .set('#6d4a38')
      .lerp(tA.set('#a3745a'), s * 0.7)
      .multiplyScalar(0.75 + 0.35 * s);
  };
  const girth = (t: number): number => (0.2 + 0.16 * Math.pow(1 - t, 4)) * (1 - 0.72 * t);
  w.add(tube(pts, girth, lo ? 6 : 9, lo ? 10 : 24), bark);
  const trunk = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const pads = lo ? 5 : 9;
  for (let i = 0; i < pads; i++) {
    const t = 0.36 + (i / (pads - 1)) * 0.64;
    const from = trunk.getPointAt(t);
    const last = i === pads - 1;
    const yaw = i * 2.5 + seed + rand() * 0.5;
    // Boughs reach further down low, and all of them with the wind.
    const len = last ? 0.1 : (1.9 - 1.05 * t) * (0.8 + rand() * 0.4);
    const c = V(
      from.x + Math.cos(yaw) * len + 0.45 * lean,
      from.y + 0.1 + 0.16 * len,
      from.z + Math.sin(yaw) * len,
    );
    if (!last) {
      const mid = from
        .clone()
        .lerp(c, 0.55)
        .add(V(0, -0.1, 0));
      w.add(
        tube([from, mid, c.clone().add(V(0, -0.08, 0))], (q) => 0.075 * (1 - 0.6 * q), 5, 8),
        bark,
      );
    }
    const r = (1.12 - 0.42 * t) * (0.85 + rand() * 0.3);
    const squash = 0.26;
    l.push().move(c.x, c.y, c.z);
    l.add(
      puff(r * 0.9, lo ? 1 : 2, squash, seed + i, 0.22),
      { top: '#4f8a44', bottom: '#1f4630', y0: c.y - 0.3, y1: c.y + 0.3 },
      { sway: 0.02 },
    ).pop();
    if (!lo)
      l.add(
        needles(c, r, squash, rand),
        (p, _n, out) => out.set('#2f6a35').lerp(tA.set('#6fa848'), smoothstep(c.y, c.y + 0.42, p.y)),
        // (Negative gloss: quite matt, or the low sun turns the tips to frost.)
        { sway: 0.025, gloss: -1 },
      );
  }
  return { wood: w.build(), leaves: l.build(), height: h + 0.6, radius: 0.5 };
}

/** A pine about 4 m tall at size 1, baked into `m`: a crooked stem and four flat pads. */
export function littlePine(m: Mesher, x: number, y: number, z: number, size: number, seed: number): void {
  m.push()
    .move(x, y, z)
    .turn(seed * 1.3)
    .scale(size);
  m.add(
    tube([V(0, -0.3, 0), V(0.25, 1.2, 0.1), V(0.1, 2.4, 0), V(0.7, 3.5, 0)], (t) => 0.2 - 0.13 * t, 5, 8),
    '#7a5644',
  );
  for (const [px, py, pz, r] of [
    [0.9, 1.9, 0.3, 1.0],
    [-0.8, 2.4, -0.3, 1.05],
    [0.4, 3.0, 0.7, 0.95],
    [0.7, 3.7, 0, 1.1],
  ])
    m.at(px, py, pz, () =>
      m.add(puff(r, 1, 0.3, seed + py, 0.2), (_p, n, out) =>
        out.set('#1f4a30').lerp(tA.set('#6fa64c'), smoothstep(-0.4, 0.8, n.y)),
      ),
    );
  m.pop();
}

/** A dwarf azalea with blossom, or plain juniper when no colour is given. */
export function shrub(seed: number, flower?: string): Plant {
  const m = new Mesher(seed);
  m.jitter = 0.1;
  const rand = rngOf(seed * 17 + 2);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.9 + seed,
      d = i ? 0.28 : 0;
    m.push().move(Math.cos(a) * d, 0.14 + rand() * 0.1, Math.sin(a) * d);
    m.add(
      puff(0.36 - 0.03 * i, 2, 0.78, seed + i, 0.25),
      (p, _n, out) => {
        const s = speckle(Math.round(p.x * 19), Math.round(p.y * 19), Math.round(p.z * 19));
        out.set('#2f6138').lerp(tA.set('#7fb04e'), smoothstep(0.05, 0.5, p.y) * 0.8);
        if (flower && s > 0.52 && p.y > 0.14) out.set(flower).multiplyScalar(0.85 + 0.2 * s);
      },
      { sway: 0.01 },
    ).pop();
  }
  return { wood: m.build(), height: 0.6, radius: 0.6 };
}

// ── buildings ────────────────────────────────────────────────────────────────────────────────

/**
 * One square roof with swept corners: teal tiles in ribs, gold along its hips and eaves. `R` half
 * the eave, `t` half the top, `rise` from `y` up, `lift` how far the corners sweep.
 */
function roof(m: Mesher, y: number, R: number, t: number, rise: number, lift: number, fine: boolean): void {
  const face = (u: number, v: number): [number, number, number] => {
    const q = THREE.MathUtils.lerp(R, t, v);
    const k = Math.abs(2 * u - 1);
    const up =
      rise * Math.pow(v, 1.5) + 0.2 * Math.pow(1 - v, 6) + lift * Math.pow(k, 4) * Math.pow(1 - v, 1.4);
    return [(2 * u - 1) * q, y + up, q];
  };
  for (let f = 0; f < 4; f++) {
    m.push().turn((f * Math.PI) / 2);
    m.add(
      sheet(fine ? 30 : 12, fine ? 8 : 5, (u, v) => face(1 - u, v), 0.16),
      (p, n, out) => {
        if (n.y < -0.2) {
          out.set('#8a4b34');
          return;
        }
        const q = Math.max(Math.abs(p.x), Math.abs(p.z)),
          along = Math.min(Math.abs(p.x), Math.abs(p.z));
        const rib = Math.sin(along * 9) * 0.5 + 0.5;
        out
          .set(TEAL)
          .lerp(tA.set('#5cc0b8'), 0.3 * rib + 0.2 * speckle(Math.round(q * 3), 2, Math.round(along * 3)));
        if (n.y < 0.3) out.set(GOLD);
      },
      { gloss: 0.55 },
    );
    m.turn(Math.PI / 4);
    const hip = [0, 0.3, 0.65, 1].map((k) => {
      const [x, yy, z] = face(1, k);
      return V(0, yy + 0.06, Math.hypot(x, z));
    });
    m.add(tube(hip, 0.035 * R ** 0.6 + 0.05, 6, 12), GOLD, GILT);
    m.at(0, hip[0].y + 0.02, hip[0].z, () =>
      m.add(
        lathe(
          [
            [0.02, 0],
            [0.16, 0.12],
            [0.1, 0.34],
            [0.001, 0.62],
          ],
          8,
        ),
        GOLD,
        GILT,
      ),
    );
    m.pop();
  }
}

/** Red columns round a square of half width `q`, `n` to a side. */
function colonnade(m: Mesher, y: number, q: number, n: number, h: number, r: number): void {
  const paint: PaintFn = (p, _n, out) => {
    const k = p.y - y;
    out.set('#b5462f').multiplyScalar(0.92 + 0.1 * speckle(Math.round(p.x), 3, Math.round(p.y * 3)));
    if (k < h * 0.07 || k > h * 0.9) out.set(GOLD);
  };
  for (let i = 0; i < n - 1; i++) {
    const o = ((i / (n - 1)) * 2 - 1) * q;
    for (const [x, z] of [
      [o, q],
      [q, -o],
      [-o, -q],
      [-q, o],
    ])
      m.at(x, y, z, () => m.add(cyl(r, r * 0.92, h, 10), paint, { gloss: 0.4 }));
  }
}

/** A flight of steps down along +x from height y1 at x0, `w` wide. */
function steps(m: Mesher, x0: number, y0: number, y1: number, w: number): void {
  const n = Math.max(3, Math.round((y1 - y0) / 0.3));
  const run = 0.42;
  for (let i = 0; i < n; i++) {
    const top = y1 - ((i + 1) / (n + 1)) * (y1 - y0);
    m.at(x0 + (i + 0.5) * run, (top + y0) / 2, 0, () => m.add(box(run, top - y0, w, 0), stone('#e6dcc6', 0)));
  }
  for (const s of [-1, 1]) {
    const z = s * (w / 2 + 0.16);
    m.add(tube([V(x0, y1 + 0.35, z), V(x0 + n * run, y0 + 0.35, z)], 0.2, 6, 3), stone());
  }
}

/** A stone terrace of half width `q` with a gilt band and a rail round its top, open on +x. */
function terrace(m: Mesher, y: number, q: number, h: number): void {
  const pale = stone('#efe6d2', 0);
  m.at(0, y + h / 2, 0, () => m.add(box(q * 2, h, q * 2, 0.08), stone()));
  m.at(0, y + h - 0.12, 0, () => m.add(box(q * 2 + 0.3, 0.24, q * 2 + 0.3, 0.05), pale));
  m.at(0, y + h * 0.5, 0, () => m.add(box(q * 2 + 0.06, 0.16, q * 2 + 0.06), GOLD, GILT));
  const n = Math.round(q * 1.1);
  for (let f = 0; f < 4; f++) {
    m.push().turn((-f * Math.PI) / 2);
    for (let i = 0; i < n; i++) {
      const o = ((i / (n - 1)) * 2 - 1) * (q - 0.2);
      if (f === 0 && Math.abs(o) < 2.1) continue;
      m.at(q - 0.2, y + h, o, () => {
        m.at(0, 0.47, 0, () => m.add(box(0.24, 0.95, 0.24, 0.03), pale));
        m.at(0, 0.95, 0, () => m.add(puff(0.16, 1, 1, 1, 0), GOLD, GILT));
      });
    }
    for (const s of f === 0 ? [-1, 1] : [0]) {
      const w = f === 0 ? q - 2.2 : q * 2 - 0.4;
      m.at(q - 0.2, y + h + 0.62, s * (2.1 + w / 2), () => m.add(box(0.12, 0.14, w), pale));
    }
    m.pop();
  }
}

/** The great temple: three teal roofs on red columns over a double terrace; its stairs face +x. */
export function greatTemple(seed: number, fine: boolean): Plant {
  const m = new Mesher(seed);
  m.jitter = 0.015;
  terrace(m, -1.2, 12.5, 3.6);
  steps(m, 12.5, -1.2, 2.4, 4);
  terrace(m, 2.4, 9.6, 1.7);
  steps(m, 9.6, 2.4, 4.1, 4);
  let y = 4.1;
  // Each storey: half body, body height, half eave, half top of the roof, its rise, its sweep.
  const storeys: [number, number, number, number, number, number][] = [
    [5.6, 4.0, 9.7, 5.2, 2.7, 1.2],
    [3.9, 2.4, 6.9, 3.4, 2.2, 1.0],
    [2.5, 2.1, 4.8, 0.35, 3.6, 0.8],
  ];
  storeys.forEach(([bw, bh, R, t, rise, lift], i) => {
    const y0 = y;
    m.at(0, y0 + bh / 2, 0, () =>
      m.add(box(bw * 2, bh, bw * 2, 0.03), (p, n, out) => {
        // Plaster, red at its foot, with a painted band under the eaves.
        const k = p.y - y0;
        out.set('#f3e7cd');
        if (k > bh * 0.8) out.set(Math.sin((Math.abs(n.x) > 0.5 ? p.z : p.x) * 4) > 0 ? '#2f7f86' : GOLD);
        else if (k < 0.3) out.set('#a2452f');
      }),
    );
    colonnade(m, y0, bw + (i ? 0.55 : 1.7), i === 0 ? 6 : 5, bh + 0.1, i ? 0.16 : 0.26);
    // Lattice windows that light up in the evening.
    for (let f = 0; f < 4; f++) {
      m.push()
        .turn((f * Math.PI) / 2)
        .move(0, y0 + bh * 0.44, bw + 0.02);
      const w = bw * 0.42,
        h = bh * 0.56;
      for (const s of i === 0 ? [-0.62, 0, 0.62] : [-0.45, 0.45])
        m.at(s * bw, 0, 0, () => {
          m.add(box(w + 0.24, h + 0.24, 0.08), '#8f3a28');
          m.at(0, 0, 0.05, () => m.add(box(w, h, 0.03), '#ffc566', { glow: 1 }));
          for (let b = -1; b <= 1; b++)
            m.at((b * w) / 4, 0, 0.08, () => m.add(box(0.07, h, 0.04), '#8f3a28'));
          m.at(0, h * 0.18, 0.08, () => m.add(box(w, 0.07, 0.04), '#8f3a28'));
        });
      m.pop();
    }
    roof(m, y0 + bh, R, t, rise, lift, fine);
    y += bh + rise - 0.1;
  });
  const spire: [number, number][] = [
    [0.7, 0],
    [0.6, 0.25],
    [0.28, 0.5],
    [0.42, 0.9],
    [0.62, 1.3],
    [0.42, 1.75],
    [0.16, 2.1],
    [0.2, 2.4],
    [0.05, 3.2],
    [0.001, 4],
  ];
  m.at(0, y - 0.1, 0, () => m.add(lathe(spire, 14), GOLD, GILT));
  return { wood: m.build(), height: y + 4, radius: 13 };
}

/** A small open pavilion: red columns, one teal roof and a lamp inside. */
export function pavilion(seed: number, into = new Mesher(seed)): Plant {
  const m = into;
  m.at(0, 0.1, 0, () => m.add(box(5, 0.9, 5, 0.06), stone()));
  colonnade(m, 0.55, 1.9, 3, 2.5, 0.14);
  m.at(0, 2.95, 0, () => m.add(box(4.2, 0.32, 4.2, 0.03), '#2f7f86'));
  roof(m, 3.1, 3.5, 0.25, 2.1, 0.75, false);
  const knob: [number, number][] = [
    [0.32, 0],
    [0.16, 0.24],
    [0.3, 0.6],
    [0.14, 0.95],
    [0.001, 1.5],
  ];
  m.at(0, 5.1, 0, () => m.add(lathe(knob, 10), GOLD, GILT));
  m.at(0, 2.3, 0, () => m.add(puff(0.34, 1, 1.1, 2, 0), '#ffc566', { glow: 1 }));
  return { wood: m.build(), height: 6.6, radius: 2.9 };
}

// ── on the course ────────────────────────────────────────────────────────────────────────────

/**
 * A moon gate, 3.2 m between its feet at size 1: a ring of pale stone with gold let into it, under
 * a little teal roof. Spans x.
 */
export function moonGate(seed: number): Plant {
  const m = new Mesher(seed);
  m.jitter = 0.01;
  const R = 1.92, // inner radius
    cy = 1.42,
    W = 0.36,
    D = 0.46;
  const a0 = -Math.asin((cy - 0.05) / (R + W / 2));
  const sweep = Math.PI - 2 * a0;
  // The ring, from foot to foot: blocks with fine joints between them and a bigger one on top.
  const n = 21;
  for (let i = 0; i < n; i++) {
    const a1 = a0 + (sweep * i) / n + 0.0025,
      a2 = a0 + (sweep * (i + 1)) / n - 0.0025;
    const key = i === (n - 1) / 2;
    const g = new THREE.BoxGeometry(1, 1, 1, 4, 1, 1);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const a = THREE.MathUtils.lerp(a2, a1, p.getX(k) + 0.5);
      const r = R + (p.getY(k) + 0.5) * (W + (key ? 0.12 : 0)) - (key ? 0.04 : 0);
      p.setXYZ(k, Math.cos(a) * r, cy + Math.sin(a) * r, p.getZ(k) * (key ? D + 0.1 : D));
    }
    g.computeVertexNormals();
    m.add(g, stone(i % 2 ? '#e4d9c2' : '#d8ccb2', 0.12));
  }
  // Gold lines on both faces, and studs of gold and jade.
  for (const s of [-1, 1]) {
    const arc = (r: number): THREE.Vector3[] =>
      Array.from({ length: 25 }, (_, i) => {
        const a = a0 + (sweep * i) / 24;
        return V(Math.cos(a) * r, cy + Math.sin(a) * r, s * (D / 2 + 0.004));
      });
    for (const r of [R + 0.1, R + W - 0.09]) m.add(tube(arc(r), 0.03, 6, 72), GOLD, GILT);
    for (let i = 1; i < 12; i++) {
      const a = a0 + (sweep * i) / 12,
        r = R + W / 2;
      m.push()
        .move(Math.cos(a) * r, cy + Math.sin(a) * r, s * (D / 2))
        .scale(1, 1, 0.4);
      m.add(puff(0.055, 1, 1, 1, 0), i % 2 ? GOLD : '#3fb7b0', i % 2 ? GILT : { gloss: 0.8 }).pop();
    }
    // The feet.
    m.at(s * 1.66, 0.16, 0, () => m.add(box(0.62, 0.5, 0.78, 0.05), stone('#cfc2a6', 0.5)));
    m.at(s * 1.66, 0.43, 0, () => m.add(box(0.7, 0.08, 0.86, 0.02), stone('#efe6d2', 0.2)));
  }
  // The roof on top: two slopes with a curl at each end.
  const top = cy + R + W - 0.02;
  m.at(0, top + 0.02, 0, () => m.add(box(1.5, 0.16, 0.62, 0.03), '#a2452f'));
  const L = 2.3;
  const curl = (u: number): number => Math.pow(Math.abs(2 * u - 1), 3.4);
  for (const s of [-1, 1]) {
    const f = (u: number, v: number): [number, number, number] => {
      const q = s > 0 ? v : 1 - v;
      return [(u - 0.5) * L, top + 0.46 - 0.4 * Math.pow(q, 0.8) + 0.2 * curl(u), s * q * 0.72];
    };
    m.add(
      sheet(26, 5, f, 0.07),
      (p, nn, out) => {
        out.set(TEAL).lerp(tA.set('#63c8be'), Math.sin(p.x * 34) > 0.2 ? 0.4 : 0);
        if (nn.y < 0.25) out.set(GOLD);
      },
      { gloss: 0.5 },
    );
  }
  const ridge = [0, 0.25, 0.5, 0.75, 1].map((u) => V((u - 0.5) * (L + 0.1), top + 0.5 + 0.22 * curl(u), 0));
  m.add(tube(ridge, 0.055, 7, 24), GOLD, GILT);
  const jewel: [number, number][] = [
    [0.1, 0],
    [0.06, 0.1],
    [0.12, 0.22],
    [0.05, 0.36],
    [0.001, 0.56],
  ];
  m.at(0, top + 0.5, 0, () => m.add(lathe(jewel, 10), GOLD, GILT));
  return { wood: m.build(), height: top + 1, radius: 0.5 };
}

/** A bronze fire bowl on three legs, its flame lit after sunset. */
export function brazier(seed: number): Plant {
  const m = new Mesher(seed);
  const bronze: Paint = (p, _n, out) =>
    out
      .set('#8a6a3c')
      .lerp(tA.set('#4f8f7c'), smoothstep(0.5, 0.8, noise2(p.x * 9, p.y * 9 + p.z * 5, seed)) * 0.6);
  const worn = { metal: 0.7, gloss: 0.42 };
  m.at(0, 0, 0, () => m.add(cyl(0.44, 0.4, 0.22, 8), stone()));
  for (let i = 0; i < 3; i++) {
    const c = Math.cos(i * 2.094),
      s = Math.sin(i * 2.094);
    const leg = [V(c * 0.32, 0.2, s * 0.32), V(c * 0.22, 0.48, s * 0.22), V(c * 0.3, 0.78, s * 0.3)];
    m.add(tube(leg, 0.05, 6, 8), bronze, worn);
  }
  const bowl: [number, number][] = [
    [0.04, 0],
    [0.26, 0.06],
    [0.4, 0.22],
    [0.42, 0.38],
    [0.47, 0.42],
    [0.46, 0.46],
    [0.38, 0.44],
    [0.3, 0.28],
    [0.02, 0.22],
  ];
  m.at(0, 0.7, 0, () => m.add(lathe(bowl, 18), bronze, worn));
  for (const s of [-1, 1])
    m.at(s * 0.44, 1.16, 0, () => m.add(new THREE.TorusGeometry(0.09, 0.025, 6, 12), GOLD, GILT));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7,
      d = i ? 0.13 : 0;
    const flame: [number, number][] = [
      [0.01, 0],
      [0.13, 0.1],
      [0.1, 0.28],
      [0.001, i ? 0.46 : 0.7],
    ];
    m.at(Math.cos(a) * d, 1.02, Math.sin(a) * d, () =>
      m.add(
        lathe(flame, 9),
        { top: '#ffdf7a', bottom: '#ff7a22', y0: 1.02, y1: 1.5 },
        { glow: 1, sway: (p) => Math.max(0, p.y - 1.1) * 0.12 },
      ),
    );
  }
  return { wood: m.build(), height: 1.7, radius: 0.5 };
}

/** An old column with a gold collar; odd seeds have lost their top, which lies beside them. */
export function column(seed: number): Plant {
  const m = new Mesher(seed);
  const broken = seed % 2 === 1;
  const h = broken ? 1.7 : 3.1;
  const st = stone('#e2d7bf', 0.5);
  const shaft = (len: number, rag: boolean): THREE.BufferGeometry =>
    tower(
      32,
      14,
      (th, t) => (t > 0.985 ? 0.001 : 0.32 * (1 - 0.07 * Math.abs(Math.sin(th * 8))) * (1 - 0.1 * t)),
      (t, th) => {
        const bite = rag ? 0.34 * noise2(Math.cos(th) * 1.8 + seed, Math.sin(th) * 1.8, 3) : 0;
        return Math.min(t / 0.985, 1) * len - bite * smoothstep(0.8, 0.985, t);
      },
    );
  const turned = (y: number, pts: [number, number][], paint: Paint, fx = {}): void => {
    m.at(0, y, 0, () => m.add(lathe(pts, 22), paint, fx));
  };
  m.at(0, 0.12, 0, () => m.add(box(1.0, 0.34, 1.0, 0.04), st));
  turned(
    0.28,
    [
      [0.44, 0],
      [0.46, 0.08],
      [0.36, 0.18],
      [0.34, 0.24],
    ],
    st,
  );
  m.at(0, 0.5, 0, () => m.add(shaft(h, broken), st));
  turned(
    0.86,
    [
      [0.31, 0],
      [0.35, 0.03],
      [0.35, 0.13],
      [0.31, 0.16],
    ],
    GOLD,
    GILT,
  );
  if (broken) {
    m.push()
      .move(1.35, 0.3, 0.45)
      .turn(0.5)
      .roll(Math.PI / 2 + 0.05)
      .add(shaft(1.15, true), st)
      .pop();
  } else {
    turned(
      h + 0.48,
      [
        [0.29, 0],
        [0.4, 0.14],
        [0.46, 0.26],
        [0.46, 0.34],
      ],
      st,
    );
    m.at(0, h + 0.88, 0, () => m.add(box(1.0, 0.16, 1.0, 0.03), st));
    turned(
      h + 0.94,
      [
        [0.26, 0],
        [0.3, 0.1],
        [0.12, 0.2],
        [0.24, 0.44],
        [0.1, 0.7],
        [0.001, 0.95],
      ],
      GOLD,
      GILT,
    );
  }
  return { wood: m.build(), height: h + 1, radius: 0.65 };
}

/** Three metres of old balustrade along z, two posts with gilt caps. */
export function balustrade(seed: number): Plant {
  const m = new Mesher(seed);
  const st = stone('#e2d7bf', 0.4);
  const turned = (pts: [number, number][], paint: Paint, fx = {}): void =>
    void m.add(lathe(pts, 10), paint, fx);
  for (const z of [-1.4, 1.4]) {
    m.at(0, 0.4, z, () => m.add(box(0.28, 1.1, 0.28, 0.03), st));
    m.at(0, 0.95, z, () =>
      turned(
        [
          [0.12, 0],
          [0.17, 0.08],
          [0.15, 0.2],
          [0.001, 0.36],
        ],
        GOLD,
        GILT,
      ),
    );
  }
  m.at(0, 0.76, 0, () => m.add(box(0.2, 0.15, 2.6, 0.03), st));
  m.at(0, 0.08, 0, () => m.add(box(0.22, 0.26, 2.6, 0.03), st));
  for (let i = 0; i < 6; i++)
    m.at(0, 0.2, -1.1 + i * 0.44, () =>
      turned(
        [
          [0.06, 0],
          [0.1, 0.14],
          [0.05, 0.32],
          [0.08, 0.5],
        ],
        st,
      ),
    );
  return { wood: m.build(), height: 1.2, radius: 1.5 };
}

/** The five colours of prayer flags, in their order: sky, wind, fire, water, earth. */
export const FLAGS = ['#3f7fd0', '#f7f3ea', '#d8473a', '#3f9c5a', '#f2c23e'];

/** Adds one prayer flag hanging from its cord at (x, y, z), turned by `yaw`. */
export function prayerFlag(
  m: Mesher,
  at: THREE.Vector3,
  yaw: number,
  size: number,
  colour: string,
  k: number,
): void {
  const { x, y, z } = at;
  m.push().move(x, y, z).turn(yaw);
  m.add(
    sheet(
      5,
      5,
      (u, v) => [(u - 0.5) * size, -(1 - v) * size * 1.15, 0.12 * size * Math.sin(u * 5 + k) * (1 - v)],
      0.006,
    ),
    (p, _n, out) => {
      out.set(colour);
      // Lines of faded writing.
      const row = (y - p.y) / size;
      const ink = speckle(Math.round(p.x * 22), Math.round(row * 9), Math.round(p.z * 22));
      if (row > 0.25 && row < 0.95 && ink > 0.62) out.multiplyScalar(0.72);
    },
    { sway: (p) => Math.max(0, y - p.y) * 0.2 },
  ).pop();
}
