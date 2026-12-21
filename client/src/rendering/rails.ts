import * as THREE from 'three';
import type { Solid, Theme } from '@ppp/shared';
import { SURFACE_GLSL, dress, surfacePicture, type SurfaceName } from './surfaces';
import { clearAir } from './turf';

/**
 * Course rails, moulded for their planet: planks and battens under a honey cap, a candy cane on
 * dripping icing, snow lying on ice blocks, riveted plate under a brass pipe, lacquer and gold,
 * bamboo lashed with rope, carved marble, or a hull with a neon strip. Posts stand at corners and
 * open ends. Purely visual: the physics rail is still the plain box.
 */

type Kit = Theme['decorKit'];

/** What a corner belongs to: the body, the cap along the top, or painted trim. */
const BODY = 0,
  CAP = 1,
  TRIM = 2;

interface Made {
  surface: SurfaceName;
  size: number;
  relief: number;
  tone: number;
  rough: number;
  metal: number;
}
const made = (surface: SurfaceName, size: number, rough: number, metal = 0, relief = 1, tone = 1): Made => ({
  surface,
  size,
  relief,
  tone,
  rough,
  metal,
});

interface Look {
  /** Multiplies the theme's wall colour for the rail body. */
  body: number;
  bodyOf: Made;
  cap: string;
  capOf: Made;
  /** The cap's shape across the rail. */
  top: 'board' | 'pole' | 'snow' | 'coping' | 'hull';
  trimOf: { rough: number; metal: number };
  /** GLSL painting the cap (diffuseColor already holds the cap colour). */
  paint?: string;
  /** GLSL adding glow. */
  glow?: string;
}

const LOOKS: Record<Kit, Look> = {
  meadow: {
    body: 1.2,
    bodyOf: made('planks', 0.95, 0.8, 0, 1.2),
    cap: '#e6ae6a',
    capOf: made('wood', 0.8, 0.5, 0, 1, 0.9),
    top: 'board',
    trimOf: { rough: 0.6, metal: 0 },
  },
  candy: {
    body: 1,
    bodyOf: made('candy', 0.7, 0.26, 0, 0.5, 0.7),
    cap: '#fff6f8',
    capOf: made('candy', 0.6, 0.14, 0, 0.4, 0.4),
    top: 'pole',
    trimOf: { rough: 0.2, metal: 0 },
    paint: `float stripe = vRail.x * 2.3 + vRail.z;
      float w = fwidth(vRail.x * 2.3) + 0.01;
      float red = smoothstep(0.5 - w, 0.5 + w, fract(stripe)) * (1.0 - smoothstep(1.0 - w, 1.0, fract(stripe)));
      float thin = smoothstep(0.2 - w, 0.2, fract(stripe)) * (1.0 - smoothstep(0.27, 0.27 + w, fract(stripe)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.02, 0.12), max(red, thin));`,
  },
  frozen: {
    body: 1.35,
    bodyOf: made('ice', 0.9, 0.12, 0, 0.8, 1.1),
    cap: '#f4f9ff',
    capOf: made('snow', 0.8, 0.8, 0, 0.8, 0.6),
    top: 'snow',
    trimOf: { rough: 0.1, metal: 0 },
  },
  clockwork: {
    body: 0.95,
    bodyOf: made('plates', 0.92, 0.46, 0.6, 1.2),
    cap: '#d9a844',
    capOf: made('metal', 0.8, 0.3, 0.8, 1),
    top: 'pole',
    trimOf: { rough: 0.36, metal: 0.75 },
  },
  space: {
    body: 0.62,
    bodyOf: made('plates', 1.5, 0.34, 0.55, 0.5, 0.6),
    cap: '#2b2357',
    capOf: made('metal', 1, 0.28, 0.5, 0.5, 0.5),
    top: 'hull',
    trimOf: { rough: 0.3, metal: 0.5 },
    glow: `float strip = (1.0 - smoothstep(0.03, 0.045, abs(vRail.y))) * step(0.85, vUp) * step(0.5, vZone) * step(vZone, 1.5);
      totalEmissiveRadiance += vec3(0.16, 0.85, 1.0) * strip * 1.35 + vTrim * step(1.5, vZone) * 0.9;`,
  },
  sakura: {
    body: 1.05,
    bodyOf: made('wood', 0.9, 0.36, 0, 0.6, 0.8),
    cap: '#2f3038',
    capOf: made('wood', 0.8, 0.26, 0, 0.5, 0.5),
    top: 'coping',
    trimOf: { rough: 0.34, metal: 0.55 },
  },
  lagoon: {
    body: 1.1,
    bodyOf: made('planks', 0.8, 0.86, 0, 1.2),
    cap: '#dfc27a',
    capOf: made('wood', 1.6, 0.42, 0, 0.35, 0.4),
    top: 'pole',
    trimOf: { rough: 0.9, metal: 0 },
    paint: `float node = abs(fract(vRail.x / 0.52) - 0.5) * 0.52;
      diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - smoothstep(0.004, 0.016, node));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.5, 0.16), 0.3 * (1.0 - smoothstep(0.02, 0.16, node)));`,
  },
  temple: {
    body: 1,
    bodyOf: made('marble', 1.1, 0.5, 0, 1),
    cap: '#efe6d2',
    capOf: made('marble', 1, 0.34, 0, 1),
    top: 'coping',
    trimOf: { rough: 0.3, metal: 0.85 },
    paint: `float inlay = 1.0 - smoothstep(0.012, 0.02, abs(vRail.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.55, 0.17), inlay * step(0.85, vUp));`,
  },
};

// ---------- shapes ----------
type Pt = [z: number, y: number];

/** Corner positions with everything the rail's material reads. */
class Mould {
  pos: number[] = [];
  nrm: number[] = [];
  rail: number[] = [];
  zone: number[] = [];
  trim: number[] = [];
  idx: number[] = [];
  private readonly c = new THREE.Color();

  private put(p: THREE.Vector3, n: THREE.Vector3, zone: number, round: number, color: THREE.Color): number {
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.rail.push(p.x, p.z, round);
    this.zone.push(zone);
    this.trim.push(color.r, color.g, color.b);
    return this.pos.length / 3 - 1;
  }

  /**
   * Run a shape (across, up) along the rail. Its corners stay sharp where it turns more than a
   * little. `shift` may nudge each point (for snow).
   */
  run(
    shape: Pt[],
    xs: number[],
    zone: number,
    opts: {
      closed?: boolean;
      ends?: boolean;
      color?: string;
      shift?: (x: number, p: Pt, k: number) => Pt;
    } = {},
  ): this {
    const color = this.c.set(opts.color ?? '#ffffff').clone();
    const n = shape.length;
    const closed = opts.closed ?? true;
    const last = closed ? n : n - 1;
    const dir = (i: number): Pt => {
      const a = shape[i % n],
        b = shape[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // Shapes run anticlockwise seen from the end, so outwards is to the right.
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    };
    const p = new THREE.Vector3(),
      q = new THREE.Vector3();
    for (let i = 0; i < last; i++) {
      const me = dir(i);
      const soft = (o: Pt): Pt => {
        if (me[0] * o[0] + me[1] * o[1] < 0.75) return me;
        const l = Math.hypot(me[0] + o[0], me[1] + o[1]);
        return [(me[0] + o[0]) / l, (me[1] + o[1]) / l];
      };
      const na = i === 0 && !closed ? me : soft(dir((i - 1 + n) % n));
      const nb = i === last - 1 && !closed ? me : soft(dir((i + 1) % n));
      let was: [number, number] | null = null;
      for (const x of xs) {
        const at = (k: number, no: Pt) => {
          const s = opts.shift ? opts.shift(x, shape[k % n], k % n) : shape[k % n];
          return this.put(p.set(x, s[1], s[0]), q.set(0, no[1], no[0]), zone, k / n, color);
        };
        const now: [number, number] = [at(i, na), at(i + 1, nb)];
        if (was) this.idx.push(was[0], now[1], was[1], was[0], now[0], now[1]);
        was = now;
      }
    }
    if (closed && opts.ends !== false)
      for (const [x, s] of [
        [xs[0], -1],
        [xs[xs.length - 1], 1],
      ] as const) {
        const v = shape.map((_, k) => {
          const z = opts.shift ? opts.shift(x, shape[k], k) : shape[k];
          return this.put(p.set(x, z[1], z[0]), q.set(s, 0, 0), zone, 0, color);
        });
        const flat = THREE.ShapeUtils.triangulateShape(
          v.map((_, k) => new THREE.Vector2(shape[k][0], shape[k][1])),
          [],
        );
        for (const [a, b, c] of flat) this.idx.push(...(s > 0 ? [v[a], v[c], v[b]] : [v[a], v[b], v[c]]));
      }
    return this;
  }

  /** Any finished geometry, placed in rail space. */
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, zone: number, color: string): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const col = this.c.set(color).clone();
    const p = new THREE.Vector3(),
      n = new THREE.Vector3();
    for (let i = 0; i < g.attributes.position.count; i++)
      this.idx.push(
        this.put(
          p.fromBufferAttribute(g.attributes.position, i),
          n.fromBufferAttribute(g.attributes.normal, i),
          zone,
          0,
          col,
        ),
      );
    g.dispose();
    return this;
  }

  build(alongX: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('aRail', new THREE.Float32BufferAttribute(this.rail, 3));
    g.setAttribute('aZone', new THREE.Float32BufferAttribute(this.zone, 1));
    g.setAttribute('aTrim', new THREE.Float32BufferAttribute(this.trim, 3));
    // Which way the rail runs, so the material can lay its grain along it.
    g.setIndex(this.idx);
    if (!alongX) g.rotateY(-Math.PI / 2);
    return g;
  }
}

/** A rounded rectangle, anticlockwise seen from the rail's +x end looking back. */
function slab(w: number, y0: number, y1: number, r: number, steps = 3, bottom = 0.35): Pt[] {
  const out: Pt[] = [];
  const corner = (cz: number, cy: number, rr: number, a0: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (Math.PI / 2);
      out.push([cz + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  };
  const b = r * bottom;
  corner(w / 2 - r, y1 - r, r, 0);
  corner(-w / 2 + r, y1 - r, r, Math.PI / 2);
  corner(-w / 2 + b, y0 + b, b, Math.PI);
  corner(w / 2 - b, y0 + b, b, Math.PI * 1.5);
  return out;
}

const evenly = (a: number, b: number, step: number): number[] => {
  const n = Math.max(1, Math.round((b - a) / step));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};
/** Places for things that repeat along the rail, kept off its ends; none on short pieces. */
const spots = (L: number, step: number, margin: number): number[] => {
  const n = Math.floor((L - margin * 2) / step + 0.001);
  if (L < margin * 2) return [];
  return n < 1 ? [0] : evenly(-(n * step) / 2, (n * step) / 2, step);
};
const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
const shapes: Record<string, THREE.BufferGeometry> = {};
const shape = (k: string, make: () => THREE.BufferGeometry) => (shapes[k] ??= make());
const bead = () => shape('bead', () => new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2));
const spike = () =>
  shape('spike', () => new THREE.ConeGeometry(1, 1, 7, 1, true).translate(0, -0.5, 0).rotateX(0));

/** A little of everything, always the same for the same place. */
const wob = (x: number, k: number) =>
  Math.sin(x * 5.1 + k * 1.7) * 0.5 + Math.sin(x * 11.3 + k * 4.1) * 0.3 + Math.sin(x * 2.3 - k) * 0.4;

const SWEETS = ['#ffd23c', '#35c7ff', '#ffffff', '#8be05a', '#b46bff', '#ff8a3c'];

/** The rail's whole shape, `size` being the box it stands for. */
export function railGeometry(
  size: readonly [number, number, number],
  kit: Kit = 'meadow',
): THREE.BufferGeometry {
  const alongX = size[0] >= size[2];
  const L = alongX ? size[0] : size[2],
    T = alongX ? size[2] : size[0],
    H = size[1];
  const top = H / 2,
    foot = -H / 2;
  const look = LOOKS[kit] ?? LOOKS.meadow;
  const g = new Mould();
  const ends = [-L / 2, L / 2];
  const wide = T + 0.045;
  // (Low kerbs only get the cap.)
  const tall = H > 0.34;

  if (look.top === 'pole') {
    const R = wide / 2,
      up = Math.min(0.075, H * 0.3);
    const pole: Pt[] = Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2;
      return [Math.cos(a) * R, top - up + 0.024 + Math.sin(a) * up];
    });
    g.run(pole, ends, CAP);
  } else if (look.top === 'snow') {
    const n = 16;
    const mound: Pt[] = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a);
      return [
        Math.sign(c) * Math.abs(c) ** 0.7 * (wide / 2 + 0.012),
        top - 0.05 + (s > 0 ? s ** 0.8 * 0.078 : s * 0.05),
      ];
    });
    g.run(mound, evenly(-L / 2, L / 2, 0.1), CAP, {
      shift: (x, [z, y], k) => {
        const e = Math.min(1, (L / 2 - Math.abs(x)) / 0.1);
        const s = Math.sin((k / n) * Math.PI * 2);
        // Lumps on top, and tongues of snow hanging down the sides.
        const hang = s < 0.1 ? Math.max(0, wob(x + (z > 0 ? 0 : 7), 3)) * 0.05 * e : 0;
        return [
          z + Math.sign(z) * wob(x, 1) * 0.006 * e,
          y + (s > 0 ? wob(x, z > 0 ? 0 : 2) * 0.011 * e : 0) - hang,
        ];
      },
    });
  } else if (look.top === 'coping') {
    // A sloped coping over a step.
    const w = wide / 2;
    g.run(
      [
        [w, top - 0.052],
        [w, top - 0.03],
        [w - 0.012, top - 0.014],
        [0.05, top + 0.018],
        [0.03, top + 0.022],
        [-0.03, top + 0.022],
        [-0.05, top + 0.018],
        [-w + 0.012, top - 0.014],
        [-w, top - 0.03],
        [-w, top - 0.052],
        [-w + 0.014, top - 0.062],
        [-w + 0.014, top - 0.085],
        [w - 0.014, top - 0.085],
        [w - 0.014, top - 0.062],
      ],
      ends,
      CAP,
    );
  } else if (look.top === 'hull') {
    const w = wide / 2;
    g.run(
      [
        [w, top - 0.06],
        [w, top - 0.02],
        [w - 0.035, top + 0.02],
        [-w + 0.035, top + 0.02],
        [-w, top - 0.02],
        [-w, top - 0.06],
        [-w + 0.02, top - 0.078],
        [w - 0.02, top - 0.078],
      ],
      ends,
      CAP,
    );
  } else g.run(slab(wide + 0.006, top - 0.075, top + 0.022, 0.032, 4), ends, CAP);

  // The body: a skirting board, then the wall set back a little.
  const inset = 0.008;
  const w = T / 2;
  const capped = top - 0.05;
  const kick = tall ? foot + H * 0.24 : foot;
  g.run(
    tall
      ? [
          [w, foot],
          [w, kick - 0.012],
          [w - inset, kick],
          [w - inset, capped],
          [-w + inset, capped],
          [-w + inset, kick],
          [-w, kick - 0.012],
          [-w, foot],
        ]
      : [
          [w - 0.003, foot],
          [w - 0.003, capped],
          [-w + 0.003, capped],
          [-w + 0.003, foot],
        ],
    ends,
    BODY,
  );
  if (!tall) return g.build(alongX);
  const sides = [1, -1] as const;
  const mid = (kick + top - 0.08) / 2,
    clear = top - 0.08 - kick;
  const batten = (x: number, color: string, zone = TRIM, width = 0.075, out = 0.008) => {
    for (const s of sides) {
      const strip: Pt[] = [
        [s * (w + out), foot + 0.015],
        [s * (w + out), top - 0.07],
        [s * (w - 0.03), top - 0.07],
        [s * (w - 0.03), foot + 0.015],
      ];
      g.run(s > 0 ? strip : strip.reverse(), [x - width / 2, x + width / 2], zone, { color });
    }
  };
  switch (kit) {
    case 'meadow':
      for (const x of spots(L, 1.25, 0.45)) {
        batten(x, '#a5622f');
        for (const s of sides)
          for (const y of [mid - clear * 0.3, mid + clear * 0.3])
            g.add(
              bead(),
              at(x, y, s * (w + 0.007), s * (Math.PI / 2), 0, 0, 0.014, 0.01, 0.014),
              TRIM,
              '#4a4038',
            );
      }
      break;
    case 'candy':
      // Icing runs down from under the cane, and sweets are pressed into the side.
      for (const s of sides) {
        const xs = evenly(-L / 2, L / 2, 0.035);
        const lip: Pt[] = [
          [s * (w - 0.03), top - 0.05],
          [s * (w + 0.016), top - 0.05],
          [s * (w + 0.016), top - 0.1],
          [s * (w + 0.009), top - 0.115],
          [s * (w - 0.03), top - 0.115],
        ];
        const drip = (x: number) => {
          const u = (x + (s > 0 ? 0 : 0.3)) / 0.17;
          const c = 0.5 + 0.5 * Math.cos(u * Math.PI * 2);
          return c * c * (0.045 + 0.04 * Math.sin(Math.floor(u + 0.5) * 2.4) ** 2);
        };
        g.run(s > 0 ? lip.reverse() : lip, xs, TRIM, {
          color: '#fff4f8',
          shift: (x, [z, y]) => [z, y < top - 0.06 ? y - drip(x) : y],
        });
      }
      spots(L, 0.42, 0.2).forEach((x, i) => {
        for (const s of sides)
          g.add(
            bead(),
            at(x, kick + 0.035, s * (w - 0.006), s * (Math.PI / 2), 0, 0, 0.036, 0.026, 0.036),
            TRIM,
            SWEETS[(i + (s > 0 ? 0 : 3)) % 6],
          );
      });
      break;
    case 'frozen':
      for (const s of sides)
        for (const x of spots(L, 0.13, 0.12)) {
          const k = wob(x * 3.7 + s, 5);
          if (k < 0.15) continue;
          g.add(
            spike(),
            at(x, top - 0.085, s * (w + 0.006), 0, 0, 0, 0.014, 0.05 + k * 0.1, 0.014),
            TRIM,
            '#d8f2ff',
          );
        }
      break;
    case 'clockwork':
      for (const x of spots(L, 1.3, 0.4)) {
        const R = wide / 2 + 0.012;
        const collar: Pt[] = Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          return [Math.cos(a) * R, top - 0.051 + Math.sin(a) * 0.088];
        });
        g.run(collar, [x - 0.045, x + 0.045], TRIM, { color: '#a8682c' });
        for (const s of sides)
          g.add(
            bead(),
            at(x, top - 0.05, s * R, s * (Math.PI / 2), 0, 0, 0.018, 0.014, 0.018),
            TRIM,
            '#e8c070',
          );
      }
      break;
    case 'space':
      for (const s of sides) {
        const line: Pt[] = [
          [s * (w - 0.02), kick + 0.006],
          [s * (w - 0.002), kick + 0.006],
          [s * (w - 0.002), kick + 0.02],
          [s * (w - 0.02), kick + 0.02],
        ];
        g.run(s > 0 ? line : line.reverse(), ends, TRIM, { color: '#6a4dff', ends: false });
      }
      break;
    case 'sakura':
      for (const s of sides) {
        const line: Pt[] = [
          [s * (w - 0.02), top - 0.112],
          [s * (w + 0.004), top - 0.112],
          [s * (w + 0.004), top - 0.09],
          [s * (w - 0.02), top - 0.09],
        ];
        g.run(s > 0 ? line : line.reverse(), ends, TRIM, { color: '#d9a640', ends: false });
      }
      for (const x of spots(L, 1.1, 0.4)) {
        batten(x, '#26262c', TRIM, 0.09);
        for (const s of sides)
          g.add(
            bead(),
            at(x, mid, s * (w + 0.006), s * (Math.PI / 2), 0, 0, 0.026, 0.012, 0.026),
            TRIM,
            '#e0b04a',
          );
      }
      break;
    case 'lagoon':
      for (const x of spots(L, 1.2, 0.35))
        for (const k of [-1.5, -0.5, 0.5, 1.5]) {
          const R = wide / 2 + 0.009;
          const rope: Pt[] = Array.from({ length: 14 }, (_, i) => {
            const a = (i / 14) * Math.PI * 2;
            return [Math.cos(a) * R, top - 0.054 + Math.sin(a) * 0.086];
          });
          g.run(rope, [x + k * 0.026 - 0.011, x + k * 0.026 + 0.011], TRIM, {
            color: k * k > 1 ? '#f3e6c6' : '#e2cf9f',
          });
        }
      break;
    case 'temple':
      for (const x of spots(L, 1.05, 0.4)) {
        batten(x, '#ffffff', BODY, 0.13);
        for (const s of sides)
          g.add(
            bead(),
            at(x, mid, s * (w + 0.006), s * (Math.PI / 2), Math.PI / 4, 0, 0.034, 0.012, 0.034),
            TRIM,
            '#e3b84e',
          );
      }
      break;
  }
  return g.build(alongX);
}

export function railMaterial(kit: Kit, wall: string): THREE.MeshStandardMaterial {
  const L = LOOKS[kit] ?? LOOKS.meadow;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(wall).multiplyScalar(L.body),
    roughness: L.bodyOf.rough,
    metalness: L.bodyOf.metal,
  });
  const v4 = (m: Made) => ({ value: new THREE.Vector4(1 / m.size, m.relief, m.tone, 0) });
  const uniforms = {
    uCapColor: { value: new THREE.Color(L.cap) },
    uBodyPic: surfacePicture(L.bodyOf.surface),
    uCapPic: surfacePicture(L.capOf.surface),
    uBodyK: v4(L.bodyOf),
    uCapK: v4(L.capOf),
  };
  const zones = (b: number, c: number, t: number) =>
    `(vZone < 0.5 ? ${b.toFixed(3)} : vZone < 1.5 ? ${c.toFixed(3)} : ${t.toFixed(3)})`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aRail; attribute float aZone; attribute vec3 aTrim;
        varying vec3 vRail; varying float vZone; varying vec3 vTrim; varying float vUp;
        varying vec3 vSurfP; varying vec3 vSurfN; varying vec3 vAlong;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vRail = aRail; vZone = aZone; vTrim = aTrim; vUp = objectNormal.y;
        {
          // Which way the rail runs: along x, or turned a quarter for one that runs along z.
          vec3 al = abs(aRail.x - position.x) < 1e-4 && abs(aRail.y - position.z) < 1e-4 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
          vAlong = normalize(normalMatrix * al);
          vSurfP = vec3(aRail.x + dot(modelMatrix[3].xz, vec2(0.83, 0.57)), position.y, aRail.y);
          vec3 across = cross(al, vec3(0.0, 1.0, 0.0));
          vSurfN = vec3(dot(objectNormal, al), objectNormal.y, dot(objectNormal, across));
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uCapColor; uniform sampler2D uBodyPic; uniform sampler2D uCapPic; uniform vec4 uBodyK; uniform vec4 uCapK;
        varying vec3 vRail; varying float vZone; varying vec3 vTrim; varying float vUp;
        varying vec3 vSurfP; varying vec3 vSurfN; varying vec3 vAlong;
        ${SURFACE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 sn = normalize(vSurfN);
        vec4 sBody = laySurface(uBodyPic, vSurfP * uBodyK.x, sn);
        vec4 sCap = laySurface(uCapPic, vSurfP * uCapK.x, sn);
        vec4 surf = vZone < 0.5 ? sBody : sCap;
        vec4 surfK = vZone < 0.5 ? uBodyK : uCapK;
        if (vZone > 1.5) { diffuseColor.rgb = vTrim; surfK *= 0.5; }
        else if (vZone > 0.5) { diffuseColor.rgb = uCapColor; ${L.paint ?? ''} }
        float surfTone = mix(1.0, surf.a * 2.0, surfK.z);
        diffuseColor.rgb *= surfTone * surfTone;
        // Grime gathers low down on the sides.
        diffuseColor.rgb *= vZone < 0.5 ? 0.8 + 0.2 * smoothstep(-0.32, 0.1, vSurfP.y) : 1.0;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(${zones(L.bodyOf.rough, L.capOf.rough, L.trimOf.rough)} + (0.5 - surf.a) * 0.5, 0.05, 1.0);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = ${zones(L.bodyOf.metal, L.capOf.metal, L.trimOf.metal)};`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          normal = normalize(normal - (vAlong * surf.x + up * surf.y + cross(vAlong, up) * surf.z) * surfK.y);
        }`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${L.glow ?? ''}`);
    clearAir(shader);
  };
  mat.customProgramCacheKey = () => `rail-${kit}`;
  return mat;
}

interface End {
  p: THREE.Vector3;
  dir: THREE.Vector3;
}

/** Where posts belong: corners and open ends of the rails, not the joints of a straight run. */
export function postSpots(walls: readonly Solid[]): THREE.Vector3[] {
  const ends: End[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const s of walls) {
    if (s.role !== 'wall' || s.shape !== 'box' || s.color) continue;
    const alongX = s.size[0] >= s.size[2];
    const len = alongX ? s.size[0] : s.size[2];
    const thick = alongX ? s.size[2] : s.size[0];
    if (len < thick * 1.6) continue;
    q.setFromEuler(e.set(s.rot[0], s.rot[1], s.rot[2]));
    const dir = new THREE.Vector3(alongX ? 1 : 0, 0, alongX ? 0 : 1).applyQuaternion(q);
    const top = new THREE.Vector3(0, s.size[1] / 2, 0).applyQuaternion(q).add(new THREE.Vector3(...s.center));
    for (const side of [-1, 1])
      ends.push({ p: top.clone().addScaledVector(dir, side * (len / 2 - thick / 2)), dir });
  }
  const spots: THREE.Vector3[] = [];
  const used = new Array<boolean>(ends.length).fill(false);
  for (let i = 0; i < ends.length; i++) {
    if (used[i]) continue;
    const group = [ends[i]];
    used[i] = true;
    for (let j = i + 1; j < ends.length; j++) {
      const d = ends[j].p;
      if (
        used[j] ||
        Math.hypot(d.x - ends[i].p.x, d.z - ends[i].p.z) > 0.32 ||
        Math.abs(d.y - ends[i].p.y) > 0.25
      )
        continue;
      group.push(ends[j]);
      used[j] = true;
    }
    const a = group[0];
    // A corner: two rails here run more than 30 degrees apart.
    const b = group.find((g) => Math.abs(a.dir.x * g.dir.z - a.dir.z * g.dir.x) > 0.5);
    if (group.length > 1 && !b) continue;
    const at = a.p.clone();
    if (b) {
      // Where the two centrelines cross.
      const cross = a.dir.x * b.dir.z - a.dir.z * b.dir.x;
      const t = ((b.p.x - a.p.x) * b.dir.z - (b.p.z - a.p.z) * b.dir.x) / cross;
      if (Math.abs(t) < 0.35) at.addScaledVector(a.dir, t);
      at.y = Math.max(...group.map((g) => g.p.y));
    }
    if (!spots.some((s) => s.distanceTo(at) < 0.3)) spots.push(at);
  }
  return spots;
}

/** What stands at the corners: a turned shape (radius, height above the rail's top), and its knob. */
interface Post {
  shape: [r: number, y: number][];
  sides?: number;
  color: string;
  of: Made;
  /** Rings painted another colour: from, to (heights), colour. */
  bands?: [number, number, string][];
  knob: [r: number, y: number][];
  knobs: string[];
  knobOf: { surface?: SurfaceName; rough: number; metal: number; glow?: number };
}

const ball = (r: number, y: number, squash = 1): [number, number][] =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + ((i + 1) / 10) * Math.PI;
    return [Math.max(0, Math.cos(a) * r), y + (Math.sin(a) + 1) * r * squash];
  });

const POSTS: Record<Kit, Post> = {
  meadow: {
    shape: [
      [0.136, -0.6],
      [0.136, -0.03],
      [0.128, -0.012],
      [0.118, -0.004],
      [0.128, 0.012],
      [0.146, 0.022],
      [0.15, 0.036],
      [0.14, 0.048],
      [0.07, 0.056],
      [0.05, 0.066],
    ],
    color: '#9a5b2e',
    of: made('bark', 0.6, 0.85, 0, 0.35, 0.55),
    knob: ball(0.088, 0.055, 0.92),
    knobs: ['#e6ae6a'],
    knobOf: { surface: 'wood', rough: 0.5, metal: 0 },
  },
  candy: {
    shape: [
      [0.13, -0.6],
      [0.13, 0.0],
      [0.142, 0.012],
      [0.15, 0.03],
      [0.146, 0.048],
      [0.12, 0.058],
      [0, 0.06],
    ],
    color: '#fff2f7',
    of: made('candy', 0.5, 0.2, 0, 0.4, 0.4),
    bands: [
      [-0.5, -0.42, '#ff3f72'],
      [-0.34, -0.26, '#ff3f72'],
      [-0.18, -0.1, '#ff3f72'],
    ],
    knob: [
      [0.118, 0.05],
      [0.126, 0.066],
      [0.12, 0.11],
      [0.1, 0.155],
      [0.066, 0.186],
      [0.03, 0.198],
      [0, 0.2],
    ],
    knobs: ['#ff3f72', '#ffc02e', '#2fb8ff', '#74d64a', '#a35cff'],
    knobOf: { surface: 'sugar', rough: 0.45, metal: 0 },
  },
  frozen: {
    shape: [
      [0.146, -0.6],
      [0.134, -0.3],
      [0.138, 0.0],
      [0.126, 0.04],
      [0, 0.05],
    ],
    sides: 7,
    color: '#8cc8f0',
    of: made('ice', 0.7, 0.1, 0, 0.8, 1.1),
    knob: [
      [0.15, -0.005],
      [0.166, 0.016],
      [0.16, 0.05],
      [0.128, 0.094],
      [0.08, 0.122],
      [0.03, 0.133],
      [0, 0.134],
    ],
    knobs: ['#f6fbff'],
    knobOf: { surface: 'snow', rough: 0.8, metal: 0 },
  },
  clockwork: {
    shape: [
      [0.13, -0.6],
      [0.13, -0.06],
      [0.156, -0.05],
      [0.156, -0.012],
      [0.13, -0.002],
      [0.13, 0.03],
      [0.15, 0.036],
      [0.15, 0.056],
      [0.1, 0.064],
      [0.06, 0.066],
    ],
    color: '#8a5a34',
    of: made('metal', 0.7, 0.42, 0.7, 1.2),
    bands: [
      [-0.055, -0.005, '#d9a844'],
      [0.034, 0.07, '#d9a844'],
    ],
    knob: ball(0.085, 0.056),
    knobs: ['#e8b850'],
    knobOf: { surface: 'metal', rough: 0.24, metal: 0.85 },
  },
  space: {
    shape: [
      [0.15, -0.6],
      [0.14, -0.02],
      [0.115, 0.026],
      [0.06, 0.03],
      [0, 0.03],
    ],
    sides: 6,
    color: '#3a2f6e',
    of: made('metal', 1, 0.3, 0.55, 0.5, 0.5),
    knob: ball(0.062, 0.02),
    knobs: ['#6ff0ff'],
    knobOf: { rough: 0.3, metal: 0, glow: 1 },
  },
  sakura: {
    shape: [
      [0.13, -0.6],
      [0.13, 0.0],
      [0.142, 0.008],
      [0.142, 0.03],
      [0.1, 0.04],
      [0.07, 0.05],
    ],
    color: '#c0382c',
    of: made('wood', 0.8, 0.32, 0, 0.4, 0.5),
    bands: [
      [-0.5, -0.44, '#d8a53f'],
      [-0.06, 0.04, '#d8a53f'],
    ],
    knob: [
      [0.07, 0.036],
      [0.066, 0.05],
      [0.098, 0.074],
      [0.106, 0.1],
      [0.094, 0.13],
      [0.06, 0.156],
      [0.028, 0.176],
      [0.012, 0.2],
      [0, 0.208],
    ],
    knobs: ['#e2ae48'],
    knobOf: { surface: 'metal', rough: 0.28, metal: 0.85 },
  },
  lagoon: {
    shape: [
      [0.142, -0.6],
      [0.134, -0.3],
      [0.136, 0.05],
      [0.122, 0.072],
      [0, 0.082],
    ],
    color: '#a8804e',
    of: made('bark', 0.7, 0.92, 0, 0.8, 0.8),
    bands: [
      [-0.16, -0.05, '#f0e2c0'],
      [0.06, 0.1, '#e2c493'],
    ],
    knob: [
      [0.156, -0.055],
      [0.164, -0.044],
      [0.156, -0.032],
      [0.166, -0.02],
      [0.156, -0.008],
      [0.164, 0.004],
      [0.15, 0.014],
      [0.12, 0.014],
    ],
    knobs: ['#f0e2c0'],
    knobOf: { surface: 'cloth', rough: 0.95, metal: 0 },
  },
  temple: {
    shape: [
      [0.146, -0.6],
      [0.146, -0.46],
      [0.128, -0.44],
      [0.122, -0.08],
      [0.146, -0.06],
      [0.15, -0.03],
      [0.134, -0.01],
      [0.134, 0.02],
      [0.156, 0.036],
      [0.156, 0.056],
      [0.08, 0.068],
      [0.05, 0.07],
    ],
    color: '#e9dfca',
    of: made('marble', 0.8, 0.42, 0, 1),
    bands: [[-0.062, -0.026, '#e0b64c']],
    knob: ball(0.08, 0.06),
    knobs: ['#e6bc52'],
    knobOf: { surface: 'metal', rough: 0.24, metal: 0.9 },
  },
};

function turned(pts: [number, number][], sides: number, sharp: boolean): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  );
  if (!sharp) return g;
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  return flat;
}

/** Instanced posts with a knob on top (two draw calls for the whole course). */
export function buildPosts(walls: readonly Solid[], kit: Kit): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'posts';
  const spotsAt = postSpots(walls);
  const owned: { dispose(): void }[] = [];
  const dispose = () => {
    group.removeFromParent();
    for (const o of owned) o.dispose();
  };
  if (!spotsAt.length) return { group, dispose };
  const P = POSTS[kit] ?? POSTS.meadow;
  const postGeo = turned(P.shape, P.sides ?? 20, !!P.sides);
  const y = postGeo.attributes.position;
  const paint = new Float32Array(y.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < y.count; i++) {
    const h = y.getY(i);
    c.set(P.bands?.find(([a, b]) => h >= a - 1e-4 && h <= b + 1e-4)?.[2] ?? P.color).toArray(paint, i * 3);
  }
  postGeo.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  const postMat = dress(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: P.of.rough, metalness: P.of.metal }),
    P.of.surface,
    { along: 'y', size: P.of.size, relief: P.of.relief, tone: P.of.tone },
  );
  const knobGeo = turned(P.knob, 20, false);
  const K = P.knobOf;
  const knobMat = K.glow
    ? new THREE.MeshBasicMaterial({ toneMapped: false })
    : new THREE.MeshStandardMaterial({ roughness: K.rough, metalness: K.metal });
  if (K.surface) dress(knobMat, K.surface, { along: 'y', relief: 0.7 });
  const posts = new THREE.InstancedMesh(postGeo, postMat, spotsAt.length);
  const knobs = new THREE.InstancedMesh(knobGeo, knobMat, spotsAt.length);
  const m = new THREE.Matrix4();
  spotsAt.forEach((p, i) => {
    m.makeRotationY(i * 2.4).setPosition(p.x, p.y, p.z);
    posts.setMatrixAt(i, m);
    knobs.setMatrixAt(i, m);
    knobs.setColorAt(i, c.set(P.knobs[i % P.knobs.length]));
  });
  posts.castShadow = posts.receiveShadow = true;
  knobs.castShadow = true;
  group.add(posts, knobs);
  owned.push(postGeo, postMat, knobGeo, knobMat, posts, knobs);
  return { group, dispose };
}
