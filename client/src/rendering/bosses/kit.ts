import * as THREE from 'three';
import { fbm } from '../diorama/kit';
import { bench } from '../landmarks';

/** What every boss figure is built from: paint, lumps, limbs, and a pair of eyes that follow you. */

export type Own = <T extends { dispose(): void }>(x: T) => T;

/** How the boss is feeling this frame. */
export interface BossMood {
  t: number;
  dt: number;
  /** 0 with every lock on, 1 when the last one has gone. */
  rage: number;
  /** 1 just after a lock broke, fading to 0. */
  hurt: number;
  /** 1 in the middle of a roar (the intro, and with every broken lock). */
  roar: number;
  /** 0 to 1 once it is beaten. */
  beaten: number;
  /** What it is looking at (world space). */
  look: THREE.Vector3 | null;
}

export interface Figure {
  /** Built looking along its own +x. */
  root: THREE.Group;
  /** Where its face is, in the figure's own space, and how far back the intro stands to see it. */
  face: THREE.Vector3;
  reach: number;
  update(m: BossMood): void;
}

export const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const TAU = Math.PI * 2;
export const mix = THREE.MathUtils.lerp;
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

type Tint = (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void;

export function shop(own: Own) {
  const base = bench(own);
  const { mesh, paint } = base;

  /** Paint a geometry point by point. */
  const tint = (geo: THREE.BufferGeometry, f: Tint): THREE.BufferGeometry => {
    const pos = geo.getAttribute('position'),
      nrm = geo.getAttribute('normal');
    const out = new Float32Array(pos.count * 3);
    const p = V(),
      n = V(),
      c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nrm, i);
      f(p, n, c);
      out.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
    return geo;
  };

  /** A lump of clay: a ball stretched to `size` and pushed about by noise. */
  const blob = (size: THREE.Vector3, rough = 0.06, seed = 1, freq = 1.6, seg = 36): THREE.BufferGeometry => {
    const geo = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const p = V();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const k = 1 + rough * fbm(p.x * freq + seed * 7.3, p.y * freq + seed, p.z * freq - seed * 3.1, 3);
      pos.setXYZ(i, p.x * k * size.x, p.y * k * size.y, p.z * k * size.z);
    }
    geo.computeVertexNormals();
    // The seam of the sphere: both of its edges get the same normal.
    const n = geo.getAttribute('normal') as THREE.BufferAttribute;
    const row = seg + 1;
    for (let r = 0; r * row < n.count; r++) {
      const a = r * row,
        b = a + seg;
      const x = n.getX(a) + n.getX(b),
        y = n.getY(a) + n.getY(b),
        z = n.getZ(a) + n.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      for (const i of [a, b]) n.setXYZ(i, x / l, y / l, z / l);
    }
    return geo;
  };

  /** A limb along a curve, as thick at `t` (0 to 1) as `r(t)` says. */
  const limb = (
    pts: THREE.Vector3[],
    r: (t: number) => number,
    seg = 40,
    sides = 14,
  ): THREE.BufferGeometry => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const frames = curve.computeFrenetFrames(seg, false);
    const pos: number[] = [],
      uv: number[] = [],
      index: number[] = [];
    const p = V(),
      d = V();
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      curve.getPointAt(t, p);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * TAU;
        d.copy(frames.normals[i])
          .multiplyScalar(Math.cos(a))
          .addScaledVector(frames.binormals[i], Math.sin(a));
        const rad = Math.max(0.001, r(t));
        pos.push(p.x + d.x * rad, p.y + d.y * rad, p.z + d.z * rad);
        uv.push(t, k / sides);
        if (i < seg && k < sides) {
          const q = i * (sides + 1) + k;
          index.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  };

  /** A cone from `a` to `b`: spikes, teeth, horns. */
  const spike = (
    into: THREE.Object3D,
    mat: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    r: number,
    sides = 8,
  ): THREE.Mesh => {
    const m = mesh(into, new THREE.ConeGeometry(r, a.distanceTo(b), sides), mat);
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    return m;
  };

  const eyeWhite = paint('#fffdf4', { roughness: 0.18, emissive: '#fff6d8', emissiveIntensity: 0.12 });
  const ink = paint('#120c18', { roughness: 0.2 });
  const shine = paint('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.9 });

  /**
   * An eye of radius `r` at (x, y, z), looking along +x. `side` is +1 for the one at +z: the lids
   * slope down towards the nose when it is cross.
   */
  const eye = (
    into: THREE.Object3D,
    at: THREE.Vector3,
    r: number,
    side: number,
    o: { iris: string; lid: THREE.Material; white?: THREE.Material; slit?: boolean; glow?: number },
  ): Eye => {
    const g = new THREE.Group();
    g.position.copy(at);
    into.add(g);
    mesh(g, new THREE.SphereGeometry(r, 28, 20), o.white ?? eyeWhite).castShadow = false;
    const turn = new THREE.Group();
    g.add(turn);
    const cap = (rad: number, spread: number, mat: THREE.Material, sz = 1): THREE.Mesh => {
      const geo = new THREE.SphereGeometry(rad, 28, 10, 0, TAU, 0, spread);
      geo.rotateZ(-Math.PI / 2);
      const m = mesh(turn, geo, mat);
      m.scale.z = sz;
      m.castShadow = false;
      return m;
    };
    const iris = paint(o.iris, { roughness: 0.25, emissive: o.iris, emissiveIntensity: o.glow ?? 0.35 });
    cap(r * 1.012, 0.62, iris);
    cap(r * 1.026, 0.34, ink, o.slit ? 0.36 : 1);
    const spark = mesh(turn, new THREE.SphereGeometry(r * 0.13, 10, 8), shine, r * 0.93, r * 0.36, r * 0.24);
    spark.castShadow = false;
    const hood = (down: boolean): THREE.Group => {
      const lid = new THREE.Group();
      const geo = new THREE.SphereGeometry(r * 1.1, 26, 12, 0, TAU, 0, Math.PI / 2);
      if (down) geo.rotateX(Math.PI);
      mesh(lid, geo, o.lid).castShadow = false;
      g.add(lid);
      return lid;
    };
    return new Eye(g, turn, hood(false), hood(true), iris, side);
  };

  return { ...base, tint, blob, limb, spike, eye, ink };
}

export type Shop = ReturnType<typeof shop>;

const at = V();

export class Eye {
  private blink = 0;
  private readonly offset: number;
  constructor(
    private readonly g: THREE.Group,
    private readonly turn: THREE.Group,
    private readonly top: THREE.Group,
    private readonly low: THREE.Group,
    readonly iris: THREE.MeshStandardMaterial,
    private readonly side: number,
  ) {
    this.offset = 2.7;
  }

  update(m: BossMood): void {
    // Follows whatever it is looking at, a little behind.
    let yaw = Math.sin(m.t * 0.5) * 0.12,
      pitch = -0.06;
    if (m.look) {
      at.copy(m.look);
      this.g.parent!.worldToLocal(at).sub(this.g.position);
      yaw = THREE.MathUtils.clamp(Math.atan2(-at.z, at.x), -0.65, 0.65);
      pitch = THREE.MathUtils.clamp(Math.atan2(at.y, Math.hypot(at.x, at.z)), -0.6, 0.45);
    }
    const k = Math.min(1, m.dt * 6);
    this.turn.rotation.order = 'YZX';
    this.turn.rotation.y += (yaw - this.turn.rotation.y) * k;
    this.turn.rotation.z += (pitch - this.turn.rotation.z) * k;
    const beat = (m.t + this.offset) % 4.3;
    this.blink = beat < 0.16 ? Math.sin((beat / 0.16) * Math.PI) : 0;
    const shut = Math.max(this.blink, m.hurt * 0.9, m.beaten);
    // Lids: up and round when calm, low and slanting in when cross.
    const cross = 0.35 + 0.65 * m.rage;
    const open = mix(0.95, 0.55, cross);
    this.top.rotation.set(-this.side * mix(0.1, 0.5, cross) * (1 - m.beaten), 0, mix(open, -0.05, shut));
    this.low.rotation.z = mix(-0.95 + cross * 0.25, 0.05, shut);
    this.iris.emissiveIntensity = 0.35 + m.rage * 0.9 + m.roar * 0.8;
  }
}
