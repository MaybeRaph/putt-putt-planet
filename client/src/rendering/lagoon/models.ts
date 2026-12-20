import * as THREE from 'three';
import { fbm, noise2, ridged, smoothstep } from '../noise';
import { Mesher, box, cyl, lathe, puff, sheet, speckle, tube, type Paint } from '../sakura/mesher';
import { rngOf } from '../sakura/trees';
import { tower, type Plant } from '../vistas/stage';

/** Models of Lagoon Isles, built in code: palms, boats, huts on stilts, limestone and a kraken. */

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const col = (c: string): THREE.Color => new THREE.Color(c);
const tA = new THREE.Color();

/** Sun-bleached wood with grain along its length. */
export function wood(base: string, pale = '#e6cfa6'): Paint {
  const c = col(base),
    p1 = col(pale);
  return (p, n, out) => {
    const g = speckle(Math.round(p.x * 18), Math.round(p.y * 18), Math.round(p.z * 18));
    out
      .copy(c)
      .lerp(p1, 0.16 + 0.22 * Math.max(0, n.y) + 0.14 * g)
      .multiplyScalar(0.86 + 0.2 * g);
  };
}
const THATCH: Paint = (p, n, out) => {
  const s = speckle(Math.round(p.x * 16), 1, Math.round(p.z * 16));
  out.set('#b98b4c').lerp(tA.set('#e9cb86'), 0.25 + 0.5 * s * Math.max(0, n.y));
  if (n.y < 0) out.multiplyScalar(0.55);
};

/**
 * One feathered leaf (palm, fern): a bending rib with a row of leaflets down each side that hang a
 * little. `flat` triangles, seen from both sides.
 */
function frond(
  base: THREE.Vector3,
  yaw: number,
  rise: number,
  len: number,
  droop: number,
  leafLen: number,
  pairs: number,
  hang: number,
): THREE.BufferGeometry {
  const pos: number[] = [],
    nrm: number[] = [];
  const dir = V(Math.cos(yaw), 0, Math.sin(yaw));
  const side = V(-dir.z, 0, dir.x);
  const at = (t: number): THREE.Vector3 =>
    base
      .clone()
      .addScaledVector(dir, len * (t - 0.12 * t * t))
      .add(V(0, len * (rise * t - droop * t * t), 0));
  const push = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3): void => {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z);
      nrm.push(n.x, n.y, n.z);
    }
  };
  for (let i = 0; i < pairs; i++) {
    const t0 = 0.1 + (i / pairs) * 0.9;
    const t1 = t0 + (0.9 / pairs) * 1.05;
    const a = at(t0),
      b = at(Math.min(1, t1));
    const along = at(Math.min(1, t0 + 0.05))
      .sub(at(t0 - 0.05))
      .normalize();
    const size = leafLen * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t0 * 0.84)), 0.7);
    for (const s of [-1, 1]) {
      const out = side.clone().multiplyScalar(s).addScaledVector(along, 0.75).normalize();
      const tip = a
        .clone()
        .addScaledVector(out, size)
        .add(V(0, -size * hang * (0.75 + 0.5 * speckle(i, s, yaw)), 0));
      const mid = a
        .clone()
        .lerp(tip, 0.45)
        .addScaledVector(along, size * 0.1)
        .add(V(0, size * 0.07, 0));
      const n = V(0, 1, 0)
        .addScaledVector(side, s * 0.45)
        .addScaledVector(along, -0.1)
        .normalize();
      push(a, mid, b, n);
      push(a, tip, mid, n);
    }
  }
  // The rib itself, a thin blade.
  for (let i = 0; i < 7; i++) {
    const a = at(i / 7),
      b = at((i + 1) / 7);
    const w = 0.035 * (1 - i / 8);
    const n = V(0, 1, 0);
    push(
      a.clone().addScaledVector(side, w),
      b.clone().addScaledVector(side, w * 0.8),
      b.clone().addScaledVector(side, -w * 0.8),
      n,
    );
    push(
      a.clone().addScaledVector(side, w),
      b.clone().addScaledVector(side, -w * 0.8),
      a.clone().addScaledVector(side, -w),
      n,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

/** A coconut palm, 5 to 8 m, its trunk sweeping out along +x before it turns up to the light. */
export function palm(seed: number, lean = 0.5, lo = false): Plant {
  const rand = rngOf(seed * 97 + 13);
  const w = new Mesher(seed),
    l = new Mesher(seed + 1);
  l.jitter = 0.09;
  const h = 5.4 + rand() * 2.2;
  const reach = h * lean;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    pts.push(
      V(
        reach * Math.pow(t, 0.8) * (1.12 - 0.12 * t),
        h * Math.pow(t, 1.18) - 0.2,
        Math.sin(t * 2.6 + seed) * 0.22 * t,
      ),
    );
  }
  const steps = lo ? 12 : 46;
  w.add(
    tube(
      pts,
      (t) => (0.17 + 0.13 * Math.pow(1 - t, 5)) * (1 - 0.36 * t) * (1 + (lo ? 0 : 0.085 * ((t * 23) % 1))),
      lo ? 6 : 10,
      steps,
    ),
    (p, _n, out) => {
      const ring = (p.y * 4.2) % 1;
      out.set('#cbb28d').lerp(tA.set('#94795c'), ring > 0.72 ? 0.55 : 0.1);
      out.lerp(
        tA.set('#e6d2ab'),
        0.25 * speckle(Math.round(p.x * 9), Math.round(p.y * 9), Math.round(p.z * 9)),
      );
    },
  );
  const top = pts[7].clone();
  const n = lo ? 8 : 15;
  for (let i = 0; i < n; i++) {
    const ring = i % 3;
    const yaw = (i / n) * Math.PI * 2 * 2.0 + rand() * 0.5;
    const rise = [0.62, 0.3, 0.02][ring] + rand() * 0.12;
    const droop = [0.72, 0.78, 0.8][ring] + rand() * 0.16;
    const len = 2.7 + rand() * 0.8;
    l.add(
      frond(top, yaw, rise, len, droop, 0.82, lo ? 8 : 19, 0.62),
      (p, _m, out) => {
        const out01 = Math.min(1, Math.hypot(p.x - top.x, p.z - top.z) / len);
        out
          .set(ring === 2 ? '#6b9636' : '#4f9a3a')
          .lerp(tA.set(ring === 2 ? '#c8b65a' : '#a6d45a'), out01 * 0.75);
      },
      { sway: (p) => 0.035 + 0.05 * Math.min(1, Math.hypot(p.x - top.x, p.z - top.z) / len) },
    );
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28 + seed;
    w.push().move(top.x + Math.cos(a) * 0.2, top.y - 0.18, top.z + Math.sin(a) * 0.2);
    w.add(puff(0.13, 1, 1.1, seed + i, 0.05), i % 2 ? '#7a5a34' : '#7d9a3c').pop();
  }
  return { wood: w.build(), leaves: l.build(), height: h + 1, radius: 0.5 };
}

/** A clump of big tropical leaves, some with a flower spike. */
export function jungle(seed: number, flower?: string): Plant {
  const rand = rngOf(seed * 41 + 7);
  const l = new Mesher(seed),
    w = new Mesher(seed + 1);
  l.jitter = 0.1;
  const n = 11;
  for (let i = 0; i < n; i++) {
    const yaw = i * 2.4 + rand() * 0.4;
    const len = 0.75 + rand() * 0.55;
    const up = 0.35 + 0.75 * (i / n);
    const wide = 0.2 + rand() * 0.09;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    // A broad leaf: a curved sheet, folded a little along its middle.
    l.add(
      sheet(6, 2, (u, v) => {
        const k = Math.max(0.006, Math.sin(Math.PI * Math.pow(u, 0.75)) * wide);
        const across = (v - 0.5) * 2 * k;
        const along = u * len * (1 - 0.15 * u);
        const y = up * u * len * 1.5 - 0.85 * u * u * len - Math.abs(v - 0.5) * k * -0.7;
        return [c * along - s * across, y + 0.02, s * along + c * across];
      }),
      (p, _n, out) => {
        const t = Math.min(1, Math.hypot(p.x, p.z) / len);
        out.set('#1f6a38').lerp(tA.set(i % 3 === 0 ? '#8ccc4c' : '#4fa844'), t * 0.8);
      },
      { gloss: 0.35, sway: 0.02 },
    );
  }
  if (flower)
    for (let i = 0; i < 3; i++) {
      const a = rand() * 6.28,
        r = 0.18 + rand() * 0.2,
        h = 0.75 + rand() * 0.3;
      w.add(
        tube(
          [
            V(0, 0, 0),
            V(Math.cos(a) * r * 0.5, h * 0.6, Math.sin(a) * r * 0.5),
            V(Math.cos(a) * r, h, Math.sin(a) * r),
          ],
          0.014,
          5,
          6,
        ),
        '#4f8a3a',
      );
      for (let k = 0; k < 5; k++) {
        const b = (k / 5) * 6.28;
        w.push()
          .move(Math.cos(a) * r + Math.cos(b) * 0.07, h + 0.02, Math.sin(a) * r + Math.sin(b) * 0.07)
          .scale(1, 0.45, 1)
          .add(puff(0.085, 1, 1, seed + k, 0.1), flower)
          .pop();
      }
      w.push()
        .move(Math.cos(a) * r, h + 0.06, Math.sin(a) * r)
        .add(puff(0.035, 1, 1, 3), '#ffe066')
        .pop();
    }
  else w.add(puff(0.12, 1, 0.5, seed), '#2c5c34');
  return { wood: w.build(), leaves: l.build(), height: 1.2, radius: 0.8 };
}

/** Beach grass: a tuft of thin arching blades. */
export function tuft(seed: number): Plant {
  const rand = rngOf(seed * 19 + 3);
  const l = new Mesher(seed),
    w = new Mesher(seed);
  for (let i = 0; i < 26; i++) {
    const a = rand() * 6.28,
      len = 0.35 + rand() * 0.4,
      out = 0.12 + rand() * 0.3;
    const c = Math.cos(a),
      s = Math.sin(a);
    const x0 = (rand() - 0.5) * 0.22,
      z0 = (rand() - 0.5) * 0.22;
    l.add(
      sheet(4, 1, (u, v) => {
        const k = (v - 0.5) * 0.028 * (1 - u * 0.9);
        return [x0 + c * out * u * u - s * k, len * (u - 0.22 * u * u), z0 + s * out * u * u + c * k];
      }),
      { bottom: '#4d7a36', top: '#e4dc8c', y0: 0, y1: 0.55 },
      { sway: (p) => p.y * 0.07 },
    );
  }
  w.add(puff(0.1, 1, 0.35, seed), '#d9c48e');
  return { wood: w.build(), leaves: l.build(), height: 0.6, radius: 0.35 };
}

/** A smooth granite boulder, split and rounded by the sea, dark and wet at its foot. */
export function boulder(seed: number): Plant {
  const m = new Mesher(seed);
  const rand = rngOf(seed + 77);
  const paint: Paint = (p, n, out) => {
    const s = fbm(p.x * 2.4 + seed, p.y * 1.4 + p.z * 2.1, 3, seed);
    out
      .set('#a08b78')
      .lerp(tA.set('#d8c4a8'), smoothstep(0.35, 0.7, s))
      .lerp(tA.set('#6c6058'), smoothstep(0.62, 0.8, noise2(p.x * 6, p.z * 6 + p.y * 2, seed)) * 0.5);
    out.multiplyScalar(0.72 + 0.28 * smoothstep(0.0, 0.5, p.y) + 0.08 * n.y);
  };
  const lump = (r: number, sq: number, k: number): void => {
    const g = puff(r, 3, sq, 0, 0);
    const a = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        y = a.getY(i),
        z = a.getZ(i);
      const f = 0.82 + 0.42 * fbm(x * 1.1 + k, y * 1.1 + z * 0.8 - k, 3, seed + k);
      a.setXYZ(i, x * f, y * f, z * f);
    }
    g.computeVertexNormals();
    m.add(g, paint);
  };
  m.at(0, 0.28, 0, () => lump(0.85, 0.85, 1), rand() * 6);
  m.at(0.75, 0.12, 0.3, () => lump(0.52, 0.8, 2), rand() * 6);
  if (seed % 2) m.at(-0.5, 0.1, -0.62, () => lump(0.4, 0.75, 3), rand() * 6);
  return { wood: m.build(), height: 1.1, radius: 1.1 };
}

/** A tangle of driftwood: a bleached trunk with two bare limbs. */
export function driftwood(seed: number): Plant {
  const m = new Mesher(seed);
  const p = wood('#a89578', '#efe3cc');
  m.add(
    tube(
      [V(-1.3, 0.1, 0), V(-0.4, 0.16, 0.12), V(0.5, 0.15, -0.06), V(1.3, 0.36, 0.1)],
      (t) => 0.17 - 0.1 * t,
      8,
      18,
    ),
    p,
  );
  m.add(
    tube([V(0.3, 0.16, 0), V(0.65, 0.42, 0.3), V(0.8, 0.82, 0.42)], (t) => 0.07 - 0.05 * t, 6, 10),
    p,
  );
  m.add(
    tube([V(-0.5, 0.16, 0.1), V(-0.75, 0.4, -0.3), V(-1.15, 0.5, -0.52)], (t) => 0.065 - 0.045 * t, 6, 10),
    p,
  );
  return { wood: m.build(), height: 0.8, radius: 1.2 };
}

/** Small finds on the sand: a starfish, a spiral shell, a scallop. */
export function starfish(seed: number): Plant {
  const m = new Mesher(seed);
  const c = ['#ff7f50', '#f2a65a', '#e9637a'][seed % 3];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283;
    m.add(
      tube(
        [
          V(0, 0.02, 0),
          V(Math.cos(a) * 0.1, 0.03, Math.sin(a) * 0.1),
          V(Math.cos(a + 0.12) * 0.21, 0.01, Math.sin(a + 0.12) * 0.21),
        ],
        (t) => 0.048 - 0.036 * t,
        6,
        7,
      ),
      { top: c, bottom: '#c9583c', y0: 0, y1: 0.07 },
    );
  }
  return { wood: m.build(), height: 0.08, radius: 0.22 };
}
export function shell(seed: number): Plant {
  const m = new Mesher(seed);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const a = t * Math.PI * 5;
    const r = 0.1 * Math.pow(1 - t, 1.2);
    pts.push(V(Math.cos(a) * r, 0.07 + t * 0.2, Math.sin(a) * r));
  }
  m.push()
    .roll(-1.25)
    .add(
      tube(pts, (t) => 0.078 * (1 - t) + 0.006, 8, 70),
      (p, _n, out) => {
        out.set('#fff1df').lerp(tA.set('#e79b78'), 0.5 + 0.5 * Math.sin(p.x * 70));
      },
      { gloss: 0.5 },
    );
  m.pop();
  return { wood: m.build(), height: 0.15, radius: 0.18 };
}

/** A coral head under the water: branches, or a brain of soft lumps. */
export function coral(seed: number): Plant {
  const m = new Mesher(seed);
  const rand = rngOf(seed * 23);
  const c = ['#ff8a6b', '#f7c04a', '#c86bd6', '#5bd6c0', '#ff6f9c'][seed % 5];
  if (seed % 2) {
    for (let i = 0; i < 9; i++) {
      const a = rand() * 6.28,
        o = 0.15 + rand() * 0.35,
        h = 0.4 + rand() * 0.5;
      m.add(
        tube(
          [
            V(0, -0.1, 0),
            V(Math.cos(a) * o * 0.5, h * 0.5, Math.sin(a) * o * 0.5),
            V(Math.cos(a) * o, h, Math.sin(a) * o),
          ],
          (t) => 0.07 - 0.03 * t,
          6,
          8,
        ),
        { top: '#fff0dc', bottom: c, y0: 0.3, y1: 1.0 },
      );
    }
  } else
    for (let i = 0; i < 5; i++)
      m.at((rand() - 0.5) * 0.7, 0.05, (rand() - 0.5) * 0.7, () =>
        m.add(puff(0.28 + rand() * 0.15, 2, 0.75, seed + i, 0.12), {
          top: c,
          bottom: '#6a5a6a',
          y0: -0.1,
          y1: 0.4,
        }),
      );
  return { wood: m.build(), height: 0.8, radius: 0.6 };
}

/** An outrigger canoe, 4.6 m long along x: painted hull, two curved booms and a float. */
export function canoe(seed: number): Plant {
  const m = new Mesher(seed);
  const hull = ['#e2523f', '#1e9aa8', '#f0a83a'][seed % 3];
  const L = 4.6;
  const half = (u: number): number =>
    0.33 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 2.6)), 0.6);
  const keel = (u: number): number => 0.5 * Math.pow(Math.abs(2 * u - 1), 3.2);
  for (const s of [-1, 1]) {
    const f = (u: number, v: number): [number, number, number] => {
      const vv = s > 0 ? 1 - v : v;
      const out = Math.sin((vv * Math.PI) / 2);
      return [
        (u - 0.5) * L,
        0.08 + keel(u) + (0.46 + 0.1 * keel(u)) * (1 - Math.cos((vv * Math.PI) / 2)),
        s * half(u) * out,
      ];
    };
    const paint: Paint = (p, _n, out) => out.set(p.y > 0.46 + keel(p.x / L + 0.5) ? '#fff4dd' : hull);
    m.add(sheet(22, 6, f), paint, { gloss: 0.4 });
    m.add(
      sheet(22, 6, (u, v) => {
        const q = f(u, 1 - v);
        return [q[0], q[1], q[2] * 0.9];
      }),
      '#8f6a42',
    );
  }
  for (const x of [-1.2, 0, 1.2]) m.at(x, 0.48, 0, () => m.add(box(0.26, 0.04, 0.56, 0.01), wood('#a87444')));
  for (const x of [-0.85, 0.85])
    m.add(
      tube([V(x, 0.56, -0.3), V(x, 0.66, 0.6), V(x, 0.46, 1.35), V(x, 0.16, 1.55)], 0.034, 6, 14),
      wood('#9c6f42'),
    );
  m.add(
    tube(
      [V(-1.45, 0.3, 1.55), V(-1, 0.12, 1.55), V(1, 0.12, 1.55), V(1.45, 0.3, 1.55)],
      (t) => 0.085 * Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * t)), 0.5),
      8,
      18,
    ),
    wood('#c79a62'),
  );
  return { wood: m.build(), height: 1, radius: 1.9 };
}

/** A thatched beach parasol with a low table under it. */
export function parasol(seed: number): Plant {
  const m = new Mesher(seed);
  m.add(cyl(0.06, 0.05, 2.35, 8), wood('#9c7246'));
  for (const [y, r, h] of [
    [1.92, 1.35, 0.62],
    [2.2, 0.85, 0.5],
  ] as const) {
    const g = lathe(
      [
        [r * 0.96, -0.09],
        [r, 0],
        [r * 0.6, h * 0.55],
        [0.05, h],
      ],
      28,
    );
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.02) p.setY(i, p.getY(i) - 0.14 * speckle(i, seed, 3));
    g.computeVertexNormals();
    m.at(0, y, 0, () => m.add(g, THATCH));
  }
  m.at(0, 1.98, 0, () =>
    m.add(
      lathe(
        [
          [0.05, 0.4],
          [1.2, -0.02],
        ],
        20,
      ),
      '#7c5a30',
    ),
  );
  for (const s of [-1, 1]) {
    // Two loungers.
    m.at(s * 0.75, 0, 0.35, () => {
      const c = seed % 2 ? '#ff7a59' : '#19b4bd';
      m.add(
        sheet(
          8,
          1,
          (u, v) => [(v - 0.5) * 0.52, 0.27 + 0.5 * Math.max(0, 0.36 - u) * 1.6, (u - 0.5) * 1.6],
          0.06,
        ),
        (p, _n, out) => out.set(Math.floor((p.x + 10) * 9) % 2 ? c : '#fff6e6'),
      );
      for (const z of [-0.5, 0.6]) m.at(0, 0, z, () => m.add(box(0.5, 0.27, 0.06, 0.01), wood('#a87a4a')));
    });
  }
  return { wood: m.build(), height: 2.8, radius: 1.35 };
}

/** A surfboard stuck in the sand by its tail. */
export function surfboard(seed: number): Plant {
  const m = new Mesher(seed);
  const c = ['#ff7a59', '#19b4bd', '#ffd04f'][seed % 3];
  m.push().tilt(-0.14).scale(1, 1, 0.22);
  m.add(
    lathe(
      [
        [0.02, -0.2],
        [0.2, 0.1],
        [0.275, 0.7],
        [0.26, 1.35],
        [0.15, 1.85],
        [0.005, 2.1],
      ],
      22,
    ),
    (p, _n, out) => {
      out.set('#fff8ea');
      if (Math.abs(p.x) < 0.025) out.set('#8a6a4a');
      else if (Math.abs(p.x) > 0.11 && p.y > 0.5) out.set(c);
      if (p.y < 0.42) out.set(c);
    },
    { gloss: 0.7 },
  );
  m.pop();
  return { wood: m.build(), height: 2, radius: 0.4 };
}

/** A bamboo torch with a woven cup and a flame that lights up after sunset. */
export function torch(seed: number): Plant {
  const m = new Mesher(seed);
  m.add(cyl(0.045, 0.04, 1.5, 8), (p, _n, out) => out.set((p.y * 3) % 1 > 0.9 ? '#7e5c2c' : '#d0a656'));
  m.at(0, 1.45, 0, () =>
    m.add(
      lathe(
        [
          [0.04, 0],
          [0.11, 0.12],
          [0.14, 0.3],
          [0.1, 0.31],
          [0.08, 0.2],
        ],
        12,
      ),
      (p, _n, out) =>
        out.set(
          speckle(Math.round(p.x * 40), Math.round(p.y * 30), Math.round(p.z * 40)) > 0.5
            ? '#8a5c2c'
            : '#b8823e',
        ),
    ),
  );
  m.at(0, 1.74, 0, () =>
    m.add(
      lathe(
        [
          [0.01, -0.04],
          [0.085, 0.06],
          [0.06, 0.18],
          [0.002, 0.4],
        ],
        10,
      ),
      { top: '#ffd76a', bottom: '#ff8a2a', y0: 1.72, y1: 2.05 },
      { glow: 1, sway: (p) => Math.max(0, p.y - 1.75) * 0.14 },
    ),
  );
  m.add(tube([V(0.05, 1.3, 0), V(0.09, 1.05, 0.02), V(0.07, 0.85, 0.05)], 0.018, 5, 6), '#e2523f', {
    sway: 0.01,
  });
  return { wood: m.build(), height: 2.1, radius: 0.2 };
}

/**
 * A beach gateway, 3 m between its posts at size 1: two crossed bamboo legs a side, a driftwood
 * beam, a swag of leaves and flowers and a carved fish.
 */
export function arch(seed: number): Plant {
  const m = new Mesher(seed),
    l = new Mesher(seed + 1);
  const H = 3.1,
    S = 1.5;
  for (const s of [-1, 1]) {
    m.add(
      tube(
        [V(s * (S + 0.16), -0.1, -0.26), V(s * S, H * 0.6, 0), V(s * (S - 0.08), H + 0.35, 0.16)],
        0.075,
        9,
        12,
      ),
      wood('#b98a4e'),
    );
    m.add(
      tube(
        [V(s * (S + 0.16), -0.1, 0.26), V(s * S, H * 0.6, 0.02), V(s * (S - 0.08), H + 0.3, -0.16)],
        0.07,
        9,
        12,
      ),
      wood('#a87a42'),
    );
    for (const y of [0.62, 0.95])
      m.at(s * (S - 0.01), H * y, 0, () =>
        m.add(new THREE.TorusGeometry(0.13, 0.035, 6, 12).rotateX(Math.PI / 2), '#efe0bd'),
      );
  }
  const beam = (t: number): THREE.Vector3 =>
    V((t - 0.5) * (2 * S + 1.1), H + 0.06 + 0.22 * Math.sin(t * Math.PI), 0);
  m.add(
    tube([0, 0.25, 0.5, 0.75, 1].map(beam), (t) => 0.1 + 0.02 * Math.sin(t * 17), 9, 26),
    wood('#a88c66', '#f0e4cc'),
  );
  const flowers = ['#ff5f7e', '#ffd04f', '#ffffff', '#ff8a4c'];
  for (let i = 0; i < 19; i++) {
    const t = 0.09 + (i / 18) * 0.82;
    const p = beam(t);
    for (let k = 0; k < 2; k++)
      l.add(
        frond(p.clone().add(V(0, 0.04, 0.05 - 0.1 * k)), i * 2.1 + k * 2.6, 0.15, 0.55, 0.9, 0.17, 6, 0.4),
        { bottom: '#2f7a3c', top: '#86c850', y0: H - 0.4, y1: H + 0.4 },
        { sway: 0.015 },
      );
    if (i % 2) {
      m.push().move(p.x, p.y - 0.06, i % 4 === 1 ? 0.13 : -0.13);
      for (let k = 0; k < 5; k++)
        m.at(Math.cos(k * 1.257) * 0.07, Math.sin(k * 1.257) * 0.07, 0, () =>
          m.add(puff(0.06, 1, 1, k, 0.05), flowers[(i >> 1) % 4]),
        );
      m.add(puff(0.04, 1, 1, 2), '#ffb52e').pop();
    }
  }
  return { wood: m.build(), leaves: l.build(), height: H + 0.5, radius: 0.4 };
}

/** One arm of the kraken: rises from the sand, curls over towards +x, suckers on the inside. */
export function tentacle(seed: number): Plant {
  const m = new Mesher(seed);
  const rand = rngOf(seed * 61);
  const H = 4.4 + rand() * 0.8;
  const curl = 1 + rand() * 0.25;
  const pts = [
    V(0, -0.7, 0),
    V(-0.42, 0.7, 0.05),
    V(-0.62, 1.9, 0.12),
    V(-0.3, 3.1, 0.05),
    V(0.45, H * 0.86, -0.1),
    V(1.3, H * 0.93, -0.12),
    V(1.85, H * 0.76, 0),
    V(1.74, H * 0.58, 0.1),
    V(1.36 / curl, H * 0.6, 0.1),
  ];
  const R = (t: number): number => 0.5 * Math.pow(1 - t, 0.75) + 0.045;
  const sway = (p: THREE.Vector3): number => 0.035 * smoothstep(0.6, H, p.y);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  m.add(
    tube(pts, R, 16, 70),
    (p, n, out) => {
      const s = noise2(p.x * 3.2 + p.z * 2, p.y * 3.2, seed);
      out
        .set('#8a2f6b')
        .lerp(tA.set('#d4557f'), smoothstep(0.45, 0.75, s) * 0.75)
        .lerp(tA.set('#4c1d4e'), 1 - smoothstep(0, 1.5, p.y));
      void n;
    },
    { gloss: 0.75, sway },
  );
  // Suckers in two rows on the side the arm curls to.
  const frames = 26;
  for (let i = 2; i < frames; i++) {
    const t = 0.16 + (i / frames) * 0.8;
    const c = curve.getPointAt(t),
      d = curve.getTangentAt(t);
    const inside = V(d.y, -d.x, 0).normalize();
    const r = R(t);
    for (const s of [-1, 1]) {
      const n = inside
        .clone()
        .multiplyScalar(0.86)
        .add(V(0, 0, s * 0.5))
        .normalize();
      const q = c.clone().addScaledVector(n, r * 0.96);
      m.push();
      m.m.multiply(
        new THREE.Matrix4().compose(q, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n), V(1, 1, 1)),
      );
      m.add(
        lathe(
          [
            [r * 0.34, -0.02],
            [r * 0.36, 0.05],
            [r * 0.22, 0.055],
            [0.001, 0.015],
          ],
          10,
        ),
        '#f6b9c6',
        { gloss: 0.6, sway: sway(q) },
      );
      m.pop();
    }
  }
  // Sand thrown up where it breaks through.
  m.at(0, -0.1, 0, () =>
    m.add(
      lathe(
        [
          [1.25, -0.1],
          [0.92, 0.16],
          [0.62, 0.22],
          [0.45, 0.02],
        ],
        18,
      ),
      '#e9d3a0',
    ),
  );
  return { wood: m.build(), height: H, radius: 0.9 };
}

/** A hut on stilts over the water, its thatched roof sweeping low; the porch looks along +x. */
export function bungalow(seed: number): Plant {
  const m = new Mesher(seed);
  const plank = wood('#b5824c');
  for (const x of [-1.9, 0, 1.9, 2.9])
    for (const z of [-1.6, 1.6]) m.at(x, -3.2, z, () => m.add(cyl(0.1, 0.1, 4.3, 7), wood('#8a6a48')));
  m.at(0.5, 1.1, 0, () => m.add(box(5.4, 0.16, 3.9, 0.03), plank));
  m.at(-0.35, 2.15, 0, () => m.add(box(3.5, 2.0, 3.1, 0.04), wood('#d6a866', '#f6e4bc')));
  for (const z of [-0.85, 0.85])
    m.at(1.42, 2.15, z, () => m.add(box(0.06, 1.1, 0.8, 0.01), '#ffe3a0', { glow: 1 }));
  for (const s of [-1, 1])
    m.at(-0.3, 2.25, s * 1.56, () => m.add(box(1.5, 0.8, 0.05, 0.01), '#ffe3a0', { glow: 1 }));
  m.at(1.43, 2.0, 0, () => m.add(box(0.07, 1.6, 0.7, 0.01), '#7a5230'));
  for (const z of [-1.8, 1.8]) m.at(2.7, 1.18, z, () => m.add(cyl(0.07, 0.07, 2.1, 7), plank));
  // Roof: hipped, concave, shaggy at the eaves.
  const eave = (u: number, v: number): [number, number, number] => {
    const a = u * Math.PI * 2;
    const sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const k = 1 - v;
    const rag = v < 0.02 ? -0.16 * speckle(Math.round(u * 60), seed, 1) : 0;
    return [
      0.25 +
        Math.cos(a) * Math.min(sq, 1.28) * (3.3 * k * k * 0.35 + 3.3 * k * 0.65) +
        (v > 0.9 ? Math.cos(a) * 0.5 : 0),
      2.95 + 2.1 * Math.pow(v, 1.15) + rag,
      -Math.sin(a) * Math.min(sq, 1.28) * 2.65 * k,
    ];
  };
  m.add(sheet(40, 7, eave), THATCH);
  m.at(0.25, 5.02, 0, () => m.add(box(1.5, 0.22, 0.3, 0.08), '#8a6230'));
  return { wood: m.build(), height: 5.2, radius: 3.4 };
}

/** Four metres of boardwalk along x, with posts and a rope. */
export function boardwalk(seed: number): Plant {
  const m = new Mesher(seed);
  m.jitter = 0.12;
  for (let i = 0; i < 12; i++)
    m.at(-2 + (i + 0.5) * (4 / 12), 0.95, 0, () => m.add(box(0.3, 0.07, 1.5, 0.012), wood('#b98c58')));
  for (const s of [-1, 1]) {
    m.at(0, 0.86, s * 0.6, () => m.add(box(4, 0.14, 0.12), wood('#8f6a42')));
    m.at(-1.9, -2.6, s * 0.78, () => m.add(cyl(0.085, 0.08, 4.35, 7), wood('#94704a')));
    m.add(
      tube([V(-1.9, 1.62, s * 0.78), V(0, 1.4, s * 0.78), V(2.1, 1.62, s * 0.78)], 0.028, 5, 10),
      '#f0e2c0',
    );
  }
  return { wood: m.build(), height: 1.7, radius: 2 };
}

/** A sailing boat, far off: a hull and a curved sail. */
export function sailboat(seed: number): Plant {
  const m = new Mesher(seed);
  m.add(
    sheet(14, 5, (u, v) => {
      const a = (v - 0.5) * Math.PI;
      const k = Math.pow(Math.sin(Math.PI * (0.08 + 0.86 * u)), 0.6);
      return [
        (u - 0.5) * 6,
        0.9 - 0.95 * Math.cos(a) * k + 0.3 * Math.pow(Math.abs(2 * u - 1), 2),
        Math.sin(a) * 0.95 * k,
      ];
    }),
    '#7c4a2c',
  );
  m.add(
    sheet(14, 1, (u, v) => {
      const k = Math.pow(Math.sin(Math.PI * (0.08 + 0.86 * u)), 0.6);
      return [(u - 0.5) * 6, 0.8, (v - 0.5) * 1.8 * k];
    }),
    wood('#c79a62'),
  );
  m.add(cyl(0.07, 0.05, 7, 6), wood('#8a6240'));
  const c = ['#fff6e6', '#ff8a5c', '#ffd36a'][seed % 3];
  for (const s of [0, 1])
    m.add(
      sheet(8, 8, (u, v) => {
        const w = (1 - v) * 2.9;
        const x = 0.12 + (s ? 1 - u : u) * w;
        return [x, 1.5 + v * 5.2, 0.6 * Math.sin((x / 3) * Math.PI) * (1 - v * 0.6) + (s ? 0.02 : 0)];
      }),
      c,
    );
  return { wood: m.build(), height: 7, radius: 3 };
}

/**
 * A limestone stack `h` metres tall: undercut by the waves, fluted and stained, hung with green
 * and crowned with jungle.
 */
export function stack(seed: number, r: number, h: number, lo: boolean): THREE.BufferGeometry {
  const seg = lo ? 26 : 64,
    rows = lo ? 18 : 44;
  const m = new Mesher(seed);
  m.jitter = 0;
  m.speck = 0.05;
  const sq = 0.75 + 0.3 * speckle(seed, 1, 2);
  const f = (th: number, t: number): number => {
    const y = t * h;
    // Foot cut back by the sea, a belly above it, shoulders that round off at the top.
    const under = 0.8 + 0.22 * smoothstep(0.5, 3.4, y);
    const body = 1 - 0.3 * Math.pow(t, 1.6);
    const dome = Math.sqrt(Math.max(0, 1 - Math.pow(smoothstep(0.72, 1, t), 1.7)));
    const big = 0.78 + 0.5 * noise2(Math.cos(th) * 1.5 + seed, Math.sin(th) * 1.5 + t * 1.6, seed);
    const flute = (ridged(th * 4.2, t * 1.1 + seed, 3, seed + 5) - 0.5) * 0.2;
    const ledge = 0.05 * Math.sin(t * h * 0.9 + noise2(th * 2, t * 4, 9) * 5);
    return Math.max(0, r * under * body * dome * (big + (flute + ledge) * smoothstep(0, 0.08, t)));
  };
  const g = tower(
    seg,
    rows,
    f,
    (t, th) => t * h * (1 - 0.1 * noise2(Math.cos(th) * 2, Math.sin(th) * 2 + seed, 3) * t) - 1.2,
  );
  g.scale(1, 1, sq);
  g.computeVertexNormals();
  m.add(g, (p, n, out) => {
    const s = noise2(p.x * 0.5 + p.z * 0.5, p.y * 0.07, seed + 2);
    const s2 = fbm(p.x * 0.22, p.y * 0.16 + p.z * 0.22, 3, seed + 3);
    out
      .set('#b9ac98')
      .lerp(tA.set('#efe4cf'), smoothstep(0.4, 0.75, s))
      .lerp(tA.set('#6d665f'), smoothstep(0.58, 0.8, s2) * 0.75);
    out.lerp(
      tA.set('#cf8e56'),
      smoothstep(0.6, 0.78, noise2(p.x * 0.18, p.z * 0.18 + p.y * 0.05, seed + 8)) * 0.4,
    );
    const green = smoothstep(0.3, 0.62, n.y + (s2 - 0.5) * 0.9) * smoothstep(3, 8, p.y);
    out.lerp(tA.set(s > 0.5 ? '#4f9440' : '#2f7438'), Math.max(green, smoothstep(0.8, 0.97, p.y / h)) * 0.95);
    out.lerp(tA.set('#4b463f'), 1 - smoothstep(-0.4, 1.0, p.y));
  });
  return m.build();
}
