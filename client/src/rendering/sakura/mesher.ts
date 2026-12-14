import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * A little kit for building models in code (Sakura Valley). Pieces (bevelled boxes, lathes, tubes,
 * curved sheets...) are placed with a transform stack and baked into ONE geometry with painted
 * vertex colours, so a whole pagoda is a single draw call and costs nothing to light.
 *
 * Besides colour, every vertex carries `aFx` = (glow, gloss, metal, sway): lanterns and windows
 * that light up at dusk, lacquer and brass that shine, bamboo and paper that move in the breeze.
 * `sakuraMaterial` reads them.
 */

/** What a vertex also carries. */
export interface Fx {
  /** 0..1: lit from inside at dusk and night. */
  glow?: number;
  /** 0..1: lacquer, glaze, wet stone. */
  gloss?: number;
  /** 0..1: brass and iron. */
  metal?: number;
  /** How far it moves in the wind (metres at the top). A function gets the model-space point. */
  sway?: number | ((p: THREE.Vector3) => number);
}

export type Colour = THREE.ColorRepresentation;
/** Flat colour, a vertical gradient (model-space y), or anything you like. */
export type Paint =
  | Colour
  | { top: Colour; bottom: Colour; y0: number; y1: number }
  | ((p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void);

/** Cheap hash of a point: a hand-painted speckle that stays put. */
export function speckle(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export class Mesher {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly fx: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  private readonly stack: THREE.Matrix4[] = [];
  /** The current placement of whatever is added next. */
  m = new THREE.Matrix4();
  /** Brightness jitter per piece (hand-painted unevenness), and per-vertex speckle. */
  jitter = 0.03;
  speck = 0.025;
  private readonly rand: () => number;
  private readonly tmpP = new THREE.Vector3();
  private readonly tmpN = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();
  private readonly tmpD = new THREE.Color();

  constructor(seed = 1) {
    let a = seed >>> 0;
    this.rand = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  // ── placement ────────────────────────────────────────────────────────────────────────────

  push(): this {
    this.stack.push(this.m.clone());
    return this;
  }
  pop(): this {
    this.m = this.stack.pop() ?? new THREE.Matrix4();
    return this;
  }
  /** Run `f` in a child placement: whatever it does to the transform is undone after. */
  at(x: number, y: number, z: number, f: () => void, ry = 0): this {
    this.push().move(x, y, z);
    if (ry) this.turn(ry);
    f();
    return this.pop();
  }
  move(x: number, y: number, z: number): this {
    this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    return this;
  }
  turn(ry: number): this {
    this.m.multiply(new THREE.Matrix4().makeRotationY(ry));
    return this;
  }
  tilt(rx: number): this {
    this.m.multiply(new THREE.Matrix4().makeRotationX(rx));
    return this;
  }
  roll(rz: number): this {
    this.m.multiply(new THREE.Matrix4().makeRotationZ(rz));
    return this;
  }
  scale(x: number, y = x, z = x): this {
    this.m.multiply(new THREE.Matrix4().makeScale(x, y, z));
    return this;
  }

  // ── adding ───────────────────────────────────────────────────────────────────────────────

  /** Bakes `geo` (position and normal; it is disposed) at the current placement. */
  add(geo: THREE.BufferGeometry, paint: Paint, fx: Fx = {}): this {
    const pa = geo.attributes.position as THREE.BufferAttribute;
    const na = geo.attributes.normal as THREE.BufferAttribute;
    const ua = geo.attributes.uv as THREE.BufferAttribute | undefined;
    const n = pa.count;
    const base = this.pos.length / 3;
    const nm = new THREE.Matrix3().getNormalMatrix(this.m);
    const flip = this.m.determinant() < 0;
    const k = 1 + (this.rand() - 0.5) * 2 * this.jitter;
    const gl = fx.glow ?? 0,
      gs = fx.gloss ?? 0,
      mt = fx.metal ?? 0;
    const p = this.tmpP,
      nv = this.tmpN,
      c = this.tmpC;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pa, i).applyMatrix4(this.m);
      nv.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      this.paintAt(paint, p, nv, c);
      const sp = 1 + (speckle(p.x * 9, p.y * 9, p.z * 9) - 0.5) * 2 * this.speck;
      c.multiplyScalar(k * sp);
      this.pos.push(p.x, p.y, p.z);
      this.nrm.push(nv.x, nv.y, nv.z);
      this.col.push(c.r, c.g, c.b);
      this.uv.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0);
      const sw = typeof fx.sway === 'function' ? fx.sway(p) : (fx.sway ?? 0);
      this.fx.push(gl, gs, mt, sw);
    }
    const index = geo.index;
    const count = index ? index.count : n;
    for (let i = 0; i < count; i += 3) {
      const a = index ? index.getX(i) : i,
        b = index ? index.getX(i + 1) : i + 1,
        d = index ? index.getX(i + 2) : i + 2;
      if (flip) this.idx.push(base + a, base + d, base + b);
      else this.idx.push(base + a, base + b, base + d);
    }
    geo.dispose();
    return this;
  }

  private paintAt(paint: Paint, p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color): void {
    if (typeof paint === 'function') {
      out.set(0xffffff);
      paint(p, n, out);
    } else if (typeof paint === 'object' && !(paint instanceof THREE.Color) && 'y0' in paint) {
      const t = THREE.MathUtils.clamp((p.y - paint.y0) / (paint.y1 - paint.y0), 0, 1);
      out.set(paint.bottom).lerp(this.tmpD.set(paint.top), t);
    } else out.set(paint as Colour);
  }

  /** Everything added so far as one geometry. The mesher is empty afterwards. */
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 4));
    g.setIndex(this.pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    this.pos.length = this.nrm.length = this.col.length = this.fx.length = this.uv.length = this.idx.length = 0;
    return g;
  }
}

// ── shapes ─────────────────────────────────────────────────────────────────────────────────

/** A box, with rounded edges when `r` > 0. */
export function box(w: number, h: number, d: number, r = 0, seg = 2): THREE.BufferGeometry {
  if (r <= 0) return new THREE.BoxGeometry(w, h, d);
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
}

/** A frustum standing on y = 0 (`r0` at the bottom, `r1` at the top). */
export function cyl(r0: number, r1: number, h: number, seg = 12, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
  g.translate(0, h / 2, 0);
  return g;
}

/** Turned shape from (radius, y) points, bottom to top. */
export function lathe(points: [number, number][], seg = 16): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)),
    seg,
  );
}

/** A tube along a smooth curve through `pts`; `radius(t)` goes from the first point (0) to the last (1). */
export function tube(
  pts: THREE.Vector3[],
  radius: number | ((t: number) => number),
  radial = 8,
  steps = Math.max(6, pts.length * 4),
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const rf = typeof radius === 'number' ? () => radius : radius;
  const frames = curve.computeFrenetFrames(steps, false);
  const pos: number[] = [],
    nrm: number[] = [],
    idx: number[] = [];
  const p = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, p);
    const r = rf(t);
    const N = frames.normals[i],
      B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      n.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
      nrm.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j,
        b = a + radial + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

/**
 * A curved sheet: `f(u, v)` for u, v in 0..1 gives a point. It faces the way (v cross u) does (up,
 * for u along x and v along z). `thick` > 0 turns it into a slab: a second skin `thick` below and a
 * flat-shaded rim round the four edges.
 */
export function sheet(
  nu: number,
  nv: number,
  f: (u: number, v: number) => [number, number, number],
  thick = 0,
): THREE.BufferGeometry {
  const pos: number[] = [],
    nrm: number[] = [],
    idx: number[] = [];
  const P = (u: number, v: number) => new THREE.Vector3(...f(u, v));
  const e = 1e-3;
  const normalAt = (u: number, v: number): THREE.Vector3 => {
    const du = P(Math.min(1, u + e), v).sub(P(Math.max(0, u - e), v));
    const dv = P(u, Math.min(1, v + e)).sub(P(u, Math.max(0, v - e)));
    return dv.cross(du).normalize();
  };
  const skin = (sign: 1 | -1, drop: number) => {
    const base = pos.length / 3;
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = i / nu,
          v = j / nv;
        const p = P(u, v),
          n = normalAt(u, v).multiplyScalar(sign);
        pos.push(p.x, p.y - drop, p.z);
        nrm.push(n.x, n.y, n.z);
      }
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j,
          b = a + nv + 1;
        if (sign === 1) idx.push(a, a + 1, b, a + 1, b + 1, b);
        else idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
  };
  skin(1, 0);
  if (thick > 0) {
    skin(-1, thick);
    const mid = P(0.5, 0.5);
    // One flat quad between two top-edge points and the same two lower down.
    const side = (u0: number, v0: number, u1: number, v1: number) => {
      const a = P(u0, v0),
        b = P(u1, v1);
      const c = b.clone().setY(b.y - thick),
        d = a.clone().setY(a.y - thick);
      const n = b.clone().sub(a).cross(new THREE.Vector3(0, 1, 0)).normalize();
      if (n.dot(a.clone().sub(mid)) < 0) n.negate();
      const base = pos.length / 3;
      for (const q of [a, b, c, d]) {
        pos.push(q.x, q.y, q.z);
        nrm.push(n.x, n.y, n.z);
      }
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      if (face.dot(n) >= 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    for (let i = 0; i < nu; i++) {
      side(i / nu, 0, (i + 1) / nu, 0);
      side(i / nu, 1, (i + 1) / nu, 1);
    }
    for (let j = 0; j < nv; j++) {
      side(0, j / nv, 0, (j + 1) / nv);
      side(1, j / nv, 1, (j + 1) / nv);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}

/** A soft lump: an icosphere pushed about by noise, flattened by `squash`. */
export function puff(r: number, detail: number, squash: number, seed: number, lump = 0.18): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + lump * (speckle(Math.round(v.x * 40) / 40 + seed, Math.round(v.y * 40) / 40, Math.round(v.z * 40) / 40 + seed * 3) - 0.5) * 2;
    p.setXYZ(i, v.x * k, v.y * k * squash, v.z * k);
  }
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  // Welded neighbours share normals (icosphere vertices are split per face), so the lump is soft.
  const m = mergeSoft(g);
  m.computeVertexNormals();
  return m;
}

/** Welds vertices at the same place so computeVertexNormals gives smooth shading. */
function mergeSoft(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  const map = new Map<string, number>();
  const pos: number[] = [];
  const idx: number[] = [];
  const key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  const count = g.index ? g.index.count : p.count;
  for (let i = 0; i < count; i++) {
    const vi = g.index ? g.index.getX(i) : i;
    const k = key(vi);
    let id = map.get(k);
    if (id === undefined) {
      id = pos.length / 3;
      map.set(k, id);
      pos.push(p.getX(vi), p.getY(vi), p.getZ(vi));
    }
    idx.push(id);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  g.dispose();
  return out;
}
