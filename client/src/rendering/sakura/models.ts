import * as THREE from 'three';
import { Mesher, box, cyl, lathe, puff, sheet, speckle, tube, type Fx, type Paint } from './mesher';
import type { Model } from './trees';

/**
 * Buildings and furniture of Sakura Valley: torii, pagoda, stone lanterns, village houses,
 * a shrine. Built from bevelled boxes, turned shapes and curved sheets, painted by vertex and
 * merged into one geometry each, so every model is a single draw call.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const col = (c: string) => new THREE.Color(c);

/** Lacquer with age: streaks that run down, paler patches where the sun bleached it, dirt at the foot. */
function lacquer(base: string, wear = 1): Paint {
  const c = col(base);
  const dark = c.clone().multiplyScalar(0.7);
  const pale = c.clone().lerp(col('#e89a78'), 0.35);
  return (p, _n, out) => {
    const streak = speckle(Math.round(p.x * 26), 3, Math.round(p.z * 26));
    const patch = speckle(Math.floor(p.x * 5), Math.floor(p.y * 9), Math.floor(p.z * 5));
    out.copy(c).lerp(dark, streak * 0.34 * wear).lerp(pale, Math.max(0, patch - 0.72) * 1.4 * wear);
    out.lerp(dark, THREE.MathUtils.clamp(1 - p.y / 0.7, 0, 1) * 0.35 * wear);
  };
}

/** Stone with lichen: grey, a little warmer in places, green on the tops and low down. */
function stone(base = '#9a989d', moss = 0.5): Paint {
  const c = col(base);
  const m = col('#668a45');
  return (p, n, out) => {
    const s = speckle(Math.floor(p.x * 7), Math.floor(p.y * 7), Math.floor(p.z * 7));
    out.copy(c).multiplyScalar(0.86 + 0.28 * s);
    const k = THREE.MathUtils.clamp(n.y * 0.9 + 0.2 - p.y * 0.0, 0, 1) * moss * (0.35 + 0.65 * speckle(Math.floor(p.x * 5), 1, Math.floor(p.z * 5)));
    out.lerp(m, k * 0.7);
  };
}

const BLACK = '#1d1a1f';
const GLOSS: Fx = { gloss: 0.55 };

// ── torii ──────────────────────────────────────────────────────────────────────────────────

/**
 * A vermilion torii, 4 m to the top of its pillars and 3 m between them: two pillars that swell a
 * little in the middle and lean in, a straight tie beam (nuki), and the double beam on top whose
 * ends sweep up. Black caps, a black collar at the foot, and the red worn by weather.
 */
export function torii(seed = 1): Model {
  const m = new Mesher(seed);
  m.jitter = 0.02;
  const H = 4.0,
    S = 1.5,
    r0 = 0.175,
    r1 = 0.14;
  const red = lacquer('#c9392a');
  const dark = lacquer('#8f2a22', 0.6);
  for (const s of [-1, 1]) {
    m.push().move(s * S, 0, 0).roll(-s * 0.02);
    // Plinth: dark stone with a bevel.
    m.at(0, 0.13, 0, () => m.add(box(0.52, 0.26, 0.52, 0.05), stone('#757379', 0.8)));
    // Pillar: swells at the middle (entasis), black collar at the foot.
    const pillar = lathe(
      [
        [r0 * 1.1, 0.24],
        [r0 * 1.06, 0.5],
        [r0 * 1.01, 1.2],
        [(r0 + r1) / 2 + 0.008, 2.3],
        [r1 * 1.01, H - 0.1],
        [r1 * 0.9, H + 0.1],
        [0.001, H + 0.1],
      ],
      18,
    );
    const lac = lacquer('#c9392a');
    m.add(pillar, (p, n, o) => {
      (lac as (p: THREE.Vector3, n: THREE.Vector3, o: THREE.Color) => void)(p, n, o);
      // The black collar, ragged at its top edge.
      const edge = 0.72 + 0.06 * speckle(Math.round(p.x * 40), 0, Math.round(p.z * 40));
      if (p.y < edge) o.set(BLACK).multiplyScalar(0.9 + 0.2 * speckle(Math.round(p.x * 20), 1, Math.round(p.z * 20)));
    }, GLOSS);
    m.pop();
  }
  // Tie beam, with a wedge (kusabi) where it meets each pillar.
  m.at(0, H * 0.77, 0, () => {
    m.add(box(2 * S + 0.8, 0.2, 0.2, 0.03), red, GLOSS);
    for (const s of [-1, 1])
      for (const side of [-1, 1]) m.at(s * (S + side * (r0 + 0.07)), 0, 0, () => m.add(box(0.12, 0.4, 0.26, 0.02), dark, GLOSS));
  });
  // The double beam: shimaki below, kasagi above. Both curve up at the ends.
  const L = 2 * S + 1.95;
  const curve = (rise: number, top: number) => (u: number, v: number, w: number): [number, number, number] => [(u - 0.5) * L * w, top + rise * Math.pow(Math.abs(2 * u - 1), 2.6), (v - 0.5) * 0.5];
  const shimaki = curve(0.18, H + 0.14);
  m.add(
    sheet(18, 2, (u, v) => shimaki(u, v, 0.94).map((q, i) => (i === 2 ? q * 0.78 : q)) as [number, number, number], 0.16),
    (p, n, out) => {
      out.set(Math.abs(p.x) > L * 0.47 * 0.94 ? col(BLACK) : col('#c9392a'));
      if (n.y > 0.3) out.set(BLACK);
      out.multiplyScalar(0.92 + 0.16 * speckle(Math.round(p.x * 12), 2, Math.round(p.z * 12)));
    },
    GLOSS,
  );
  const kasagi = curve(0.34, H + 0.38);
  m.add(sheet(20, 2, (u, v) => kasagi(u, v, 1), 0.22), (p, n, out) => {
    out.set(n.y < -0.3 ? col('#7d2b25') : col(BLACK));
    out.multiplyScalar(0.9 + 0.2 * speckle(Math.round(p.x * 14), 5, Math.round(p.z * 14)));
  }, GLOSS);
  // The plaque strut between the beams, with a gold-bordered tablet.
  m.at(0, H * 0.77 + 0.1 + 0.42, 0, () => {
    m.add(box(0.16, 0.84, 0.2, 0.02), red, GLOSS);
    m.at(0, 0, 0.11, () => m.add(box(0.34, 0.56, 0.03, 0.01), '#1d1a1f', GLOSS));
    m.at(0, 0, 0.128, () => m.add(box(0.26, 0.46, 0.01, 0), '#2a2420', { metal: 0.2 }));
    m.at(0, 0.25, 0.134, () => m.add(box(0.24, 0.02, 0.01), '#d8a53f', { metal: 0.9, gloss: 0.6 }));
    m.at(0, -0.25, 0.134, () => m.add(box(0.24, 0.02, 0.01), '#d8a53f', { metal: 0.9, gloss: 0.6 }));
  });
  return { wood: m.build(), height: H + 0.7, radius: S + 1 };
}

// ── stone lantern (ishidoro) ───────────────────────────────────────────────────────────────

/**
 * A stone lantern about 2 m tall: stepped plinth, slim shaft, lotus platform, a fire box with
 * lit windows, a flared six-sided roof and a jewel on top. The windows glow at dusk and night.
 */
export function lantern(seed = 1, lo = false): Model {
  const m = new Mesher(seed);
  m.jitter = 0.04;
  const rock = stone('#a2a0a5', 0.7);
  const hex = (r0: number, r1: number, h: number) => cyl(r0, r1, h, 6);
  m.add(hex(0.42, 0.38, 0.14), rock);
  m.push().move(0, 0.14, 0).add(hex(0.3, 0.26, 0.1), rock).pop();
  m.push().move(0, 0.24, 0).add(lathe([[0.15, 0], [0.13, 0.05], [0.12, 0.3], [0.125, 0.62], [0.15, 0.7], [0.2, 0.74]], lo ? 8 : 12), rock).pop();
  // Lotus platform: a flared dish.
  m.push().move(0, 0.98, 0).add(lathe([[0.2, 0], [0.34, 0.03], [0.4, 0.09], [0.37, 0.14], [0.3, 0.17]], lo ? 6 : 12), rock).pop();
  // Fire box: four posts of stone round a lit core with four little windows.
  m.push().move(0, 1.15, 0);
  m.add(box(0.36, 0.34, 0.36, 0.02), rock);
  for (let i = 0; i < 4; i++) {
    m.push().turn((i * Math.PI) / 2).move(0, 0.17, 0.181);
    m.add(box(0.2, 0.22, 0.02), '#ffcf80', { glow: 1 });
    m.pop();
  }
  m.pop();
  // Roof: hexagonal, eaves flaring up at the corners, with a ridge of stone at each.
  m.push().move(0, 1.5, 0);
  m.add(lathe([[0.02, 0.34], [0.12, 0.24], [0.3, 0.1], [0.5, 0.0], [0.56, 0.04], [0.5, -0.02], [0.28, -0.03], [0.02, -0.03]], 6), rock);
  m.push().move(0, 0.34, 0).add(lathe([[0.1, 0], [0.12, 0.05], [0.07, 0.1], [0.1, 0.14], [0.04, 0.2], [0.0, 0.26]], 10), rock).pop();
  m.pop();
  return { wood: m.build(), height: 2.0, radius: 0.55 };
}

// ── pagoda ─────────────────────────────────────────────────────────────────────────────────

/**
 * A five-storey pagoda (gojunoto), 24 m with its spire. Each storey is a plastered body in a
 * timber frame with a lit window, under deep, curved eaves that sweep up at the corners and stand
 * on rows of brackets. Hip ridges, bells at the corners, and the spire (sorin) with its nine
 * rings. Taller storeys narrow evenly, as on the real ones.
 */
export function pagoda(seed = 1): Model {
  const m = new Mesher(seed);
  m.jitter = 0.015;
  const wood = lacquer('#8c3326', 0.7);
  const timber = col('#6a3b2e');
  const plaster = col('#f0e6d0');
  const tile = col('#4c5663');
  const grey = col('#2c3038');
  const bronze = '#c4a04a';

  // Podium: two stone steps and a railing round the first floor.
  m.at(0, 0.45, 0, () => m.add(box(14.6, 0.9, 14.6, 0.08), stone('#8d8b92', 0.5)));
  m.at(0, 1.05, 0, () => m.add(box(12.6, 0.3, 12.6, 0.06), stone('#a5a3a8', 0.3)));
  let y = 1.2;
  const tiers = 5;
  let topR = 0;
  for (let i = 0; i < tiers; i++) {
    const bw = 5.5 - 0.68 * i; // body width
    const bh = 2.5 - 0.12 * i;
    const R = 6.6 - 0.86 * i; // eave half-width
    const rise = 1.5 - 0.08 * i;
    const lift = 0.7 - 0.04 * i; // corner sweep
    const t = Math.max(0.5, bw * 0.28); // top square of the roof
    // Body: plaster panels, dark posts at the corners and a band top and bottom.
    m.push().move(0, y, 0);
    m.at(0, bh / 2, 0, () => m.add(box(bw, bh, bw, 0.03), plaster));
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) m.at(sx * (bw / 2 - 0.05), bh / 2, sz * (bw / 2 - 0.05), () => m.add(box(0.32, bh + 0.06, 0.32, 0.04), wood, GLOSS));
    m.at(0, 0.12, 0, () => m.add(box(bw + 0.2, 0.24, bw + 0.2, 0.03), timber));
    m.at(0, bh - 0.18, 0, () => m.add(box(bw + 0.24, 0.36, bw + 0.24, 0.03), timber));
    // A window on every face: a dark frame, lattice bars and warm light behind them.
    for (let f = 0; f < 4; f++)
      m.push().turn((f * Math.PI) / 2).move(0, bh * 0.5, bw / 2 + 0.01).at(0, 0, 0, () => {
        const ww = Math.min(1.5, bw * 0.4),
          wh = bh * 0.56;
        m.add(box(ww + 0.2, wh + 0.2, 0.06, 0.02), timber);
        m.at(0, 0, 0.04, () => m.add(box(ww, wh, 0.02), '#ffbd62', { glow: 1 }));
        for (let b = -1; b <= 1; b++) m.at((b * ww) / 4, 0, 0.07, () => m.add(box(0.05, wh, 0.03), timber));
        m.at(0, 0, 0.07, () => m.add(box(ww, 0.05, 0.03), timber));
      }).pop();
    m.pop();

    // Brackets under the eaves: stepped blocks along each face, and the cut ends of the rafters.
    const yEave = y + bh;
    for (let f = 0; f < 4; f++) {
      m.push().turn((f * Math.PI) / 2);
      const n = 6;
      for (let k = 0; k < n; k++) {
        const x = ((k + 0.5) / n - 0.5) * (bw + 1.0);
        m.at(x, yEave - 0.35, bw / 2 + 0.12, () => {
          m.add(box(0.3, 0.22, 0.34, 0.03), wood);
          m.at(0, 0.18, 0.2, () => m.add(box(0.26, 0.18, 0.52, 0.03), timber));
        });
      }
      // Rafter ends along the edge of the eave (little pale squares, as seen from below).
      const rn = 22;
      for (let k = 0; k < rn; k++) {
        const x = ((k + 0.5) / rn - 0.5) * 2 * R * 0.96;
        const cl = Math.pow(Math.abs(x / R), 4.5) * lift * 0.9;
        m.at(x, yEave + 0.02 + cl - 0.05, R - 0.12, () => m.add(box(0.14, 0.14, 0.12), '#e6dcc4'));
      }
      m.pop();
    }

    // Roof: four curved faces joined at the hips; steeper near the top, easing out at the eave and
    // kicking up at its edge, with the corners swept higher.
    const face = (u: number, v: number): [number, number, number] => {
      // v: 0 at the eave edge, 1 at the top.
      const x = (2 * u - 1) * THREE.MathUtils.lerp(R, t, v);
      const z = THREE.MathUtils.lerp(R, t, v);
      const dd = v;
      const kick = 0.18 * Math.pow(1 - dd, 6);
      const corner = lift * Math.pow(Math.abs(2 * u - 1), 4.2) * Math.pow(1 - dd, 1.4);
      const yy = yEave + 0.02 + rise * Math.pow(dd, 1.55) + kick + corner;
      return [x, yy, z];
    };
    const roofPaint: Paint = (p, n, out) => {
      const q = Math.max(Math.abs(p.x), Math.abs(p.z));
      if (n.y < -0.2) {
        out.copy(grey);
        return;
      }
      // Rows of tiles along the roof, a little lighter on every other row, ragged ends at the edge.
      const row = Math.floor((R - q) * 2.6);
      out.copy(tile).multiplyScalar(0.88 + 0.2 * (row & 1) + 0.12 * (speckle(row, 7, Math.round((p.x + p.z) * 5)) - 0.5));
      if (n.y < 0.3) out.copy(grey);
    };
    for (let f = 0; f < 4; f++) {
      m.push().turn((f * Math.PI) / 2);
      // (the parametrisation faces down, so run it the other way round: v cross u must point up)
      m.add(sheet(14, 7, (u, v) => face(1 - u, v), 0.16), roofPaint, { gloss: 0.3 });
      m.pop();
    }
    // Hip ridges: a dark tube over each corner seam, ending in a ridge cap; a bell hangs under it.
    for (let f = 0; f < 4; f++) {
      m.push().turn((f * Math.PI) / 2 + Math.PI / 4);
      const diag = (k: number): THREE.Vector3 => {
        const [x, yy, z] = face(1, k);
        return V(0, yy + 0.07, Math.hypot(x, z));
      };
      const pts = [0, 0.25, 0.5, 0.75, 1].map(diag);
      m.add(tube(pts, 0.12, 6, 16), grey, { gloss: 0.3 });
      const e = pts[0];
      m.at(e.x, e.y + 0.05, e.z + 0.05, () => m.add(lathe([[0.17, 0], [0.22, 0.12], [0.14, 0.26], [0.02, 0.34]], 8), grey, { gloss: 0.3 }));
      // Bell: bronze, on a short chain from the swept tip.
      m.at(e.x, e.y - 0.12, e.z + 0.18, () =>
        m.add(lathe([[0.02, 0.0], [0.09, -0.03], [0.12, -0.2], [0.16, -0.3], [0.1, -0.3], [0.0, -0.18]], 8), bronze, {
          metal: 1,
          gloss: 0.6,
          sway: (p) => 0.05 * THREE.MathUtils.clamp((e.y - 0.1 - p.y) / 0.35, 0, 1),
        }),
      );
      m.pop();
    }
    y = yEave + rise - 0.05;
    topR = t;
  }
  // The spire: a pillar, nine bronze rings, a water-flame and the jewel.
  m.at(0, y - 0.1, 0, () => {
    m.add(lathe([[0.55, 0], [0.5, 0.18], [0.2, 0.3], [0.14, 0.5]], 12), bronze, { metal: 0.8, gloss: 0.5 });
    m.add(cyl(0.1, 0.1, 4.0, 8), '#7d5a36');
    for (let k = 0; k < 9; k++) m.at(0, 0.95 + k * 0.26, 0, () => m.add(lathe([[0.08, 0], [0.32 - k * 0.016, 0.06], [0.28 - k * 0.016, 0.1], [0.08, 0.14]], 10), bronze, { metal: 1, gloss: 0.6 }));
    m.at(0, 3.5, 0, () => m.add(lathe([[0.2, 0], [0.34, 0.15], [0.28, 0.4], [0.1, 0.65], [0.0, 0.85]], 10), bronze, { metal: 1, gloss: 0.6 }));
  });
  void topR;
  const g = m.build();
  return { wood: g, height: y + 4.2, radius: 8 };
}

// ── village houses ─────────────────────────────────────────────────────────────────────────

/**
 * A small tiled house: white walls, a dark timber frame, a hipped roof with a slight curve, and
 * a window or two that light up in the evening. Meant to be seen from far away, as a speck of the
 * village on the opposite shore; a dozen triangles' worth of detail is plenty.
 */
export function house(seed = 1, lo = false): Model {
  const m = new Mesher(seed);
  m.jitter = 0.05;
  const w = 3.4 + (seed % 3) * 0.6,
    d = 2.8 + ((seed >> 2) % 2) * 0.7,
    h = 2.1;
  const R = Math.max(w, d) / 2 + 0.6;
  m.at(0, h / 2, 0, () => m.add(box(w, h, d, lo ? 0 : 0.04), '#eadfca'));
  m.at(0, 0.12, 0, () => m.add(box(w + 0.1, 0.24, d + 0.1), '#5b4a40'));
  if (!lo)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) m.at(sx * w * 0.5, h / 2, sz * d * 0.5, () => m.add(box(0.14, h, 0.14), '#4a352d'));
  // Hipped roof: two long slopes and two short ones sharing the ridge.
  const Rx = w / 2 + 0.65,
    Rz = d / 2 + 0.65;
  const rise = 1.3;
  const rf = (u: number, v: number): [number, number, number] => {
    // A grid over the footprint, lifted into a ridge along x with sloped ends; slight curve.
    const x = (u - 0.5) * 2 * Rx,
      z = (v - 0.5) * 2 * Rz;
    const ax = Math.abs(x) / Rx,
      az = Math.abs(z) / Rz;
    const k = Math.min(1 - az, (1 - ax) * 1.5);
    const kk = THREE.MathUtils.clamp(k, 0, 1);
    return [x, h + 0.05 + rise * Math.pow(kk, 0.9) + 0.14 * Math.pow(Math.max(0, 1 - kk * 4), 3) * 0, z];
  };
  const tile = col('#4b5461');
  m.add(sheet(lo ? 4 : 10, lo ? 4 : 10, (u, v) => rf(u, v), 0.14), (p, n, out) => {
    out.copy(n.y < 0 ? col('#2c3038') : tile);
    if (n.y > 0.1) out.multiplyScalar(0.9 + 0.2 * ((Math.floor(p.z * 3) + Math.floor(p.x * 0.3)) & 1));
  });
  // Windows with light behind them.
  m.at(w * 0.2, 1.2, d / 2 + 0.01, () => m.add(box(0.8, 0.7, 0.04), '#ffbd62', { glow: 1 }));
  m.at(-w * 0.28, 1.2, d / 2 + 0.01, () => m.add(box(0.6, 0.6, 0.04), '#ffbd62', { glow: 0.9 }));
  return { wood: m.build(), height: h + rise + 0.2, radius: R };
}

// ── shrine ─────────────────────────────────────────────────────────────────────────────────

/** A small roadside shrine (hokora): a raised floor, a lacquered box with doors, a curved roof, and a shimenawa. */
export function shrine(seed = 1): Model {
  const m = new Mesher(seed);
  const red = lacquer('#b8352a');
  const wood = col('#5e4033');
  m.at(0, 0.18, 0, () => m.add(box(2.0, 0.36, 1.7, 0.04), stone('#8d8b92', 0.6)));
  m.at(0, 0.5, 0, () => m.add(box(1.5, 0.28, 1.3, 0.03), wood));
  // Four posts and the walls between them.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) m.at(sx * 0.66, 1.15, sz * 0.52, () => m.add(box(0.12, 1.2, 0.12, 0.02), red, GLOSS));
  m.at(0, 1.1, -0.05, () => m.add(box(1.26, 1.0, 1.1, 0.02), '#f0e6d0'));
  m.at(0, 1.1, 0.51, () => m.add(box(0.9, 0.8, 0.04, 0.01), '#5a2f22'));
  m.at(0, 1.1, 0.54, () => m.add(box(0.04, 0.8, 0.03), '#d8a53f', { metal: 1 }));
  m.at(0, 1.78, 0, () => m.add(box(1.6, 0.14, 1.4, 0.02), wood));
  // Roof: gabled, curved, with upswept ends.
  const roof = sheet(12, 6, (u, v) => {
    const x = (u - 0.5) * 2.5,
      z = (v - 0.5) * 2.3;
    const ridge = 0.78 * Math.pow(1 - Math.abs(z) / 1.15, 1.25);
    const sweep = 0.25 * Math.pow(Math.abs(u * 2 - 1), 3);
    return [x, 1.85 + ridge + sweep * 0.3, z];
  }, 0.12);
  m.add(roof, (_p, n, out) => out.copy(n.y < 0 ? col('#2c3038') : col('#4c5663')), { gloss: 0.3 });
  // A rope with paper streamers across the front, and a tiny lamp.
  const rope = [V(-0.8, 1.52, 0.7), V(-0.4, 1.46, 0.75), V(0, 1.44, 0.78), V(0.4, 1.46, 0.75), V(0.8, 1.52, 0.7)];
  m.add(tube(rope, 0.05, 6, 20), '#d8cfa4', { sway: 0.01 });
  for (const x of [-0.45, 0, 0.45])
    m.at(x, 1.38, 0.78, () => m.add(box(0.12, 0.26, 0.015), '#fff8f0', { sway: 0.03 }));
  m.at(-1.15, 0.36, 0.85, () => m.add(puff(0.2, 1, 0.8, seed, 0.2), '#7e8c70'));
  return { wood: m.build(), height: 2.8, radius: 1.5 };
}

// ── paper lantern ──────────────────────────────────────────────────────────────────────────

/** A round paper lantern (chochin): ribbed, red with a black cap and foot, lit from inside. */
export function paperLantern(seed = 1): Model {
  const m = new Mesher(seed);
  const red = col('#d23a2b');
  m.add(
    lathe([[0.0, -0.22], [0.07, -0.2], [0.15, -0.14], [0.19, -0.05], [0.2, 0.04], [0.17, 0.14], [0.1, 0.2], [0.07, 0.22], [0.0, 0.22]], 12),
    (p, _n, out) => {
      out.copy(red);
      // Ribs.
      const rib = Math.sin(p.y * 90) > 0.6 ? 0.82 : 1;
      out.multiplyScalar(rib);
      if (Math.abs(p.y) > 0.19) out.set(BLACK);
    },
    { glow: 1, sway: 0.02 },
  );
  return { wood: m.build(), height: 0.5, radius: 0.25 };
}
