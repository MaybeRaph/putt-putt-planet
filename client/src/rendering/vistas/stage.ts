import * as THREE from 'three';
import { hazeMaterial, type Haze } from '../sakura/haze';
import { sakuraMaterial } from '../sakura/material';
import { rngOf, type Model } from '../sakura/trees';
import { lookFor, sunAt } from '../lighting';
import type { Theme } from '@ppp/shared';
import type { VistaOpts } from './index';

/**
 * What every world's scenery needs to set its things out (used by Lagoon Isles and Sky Temple):
 * the rules for where something may stand, instanced placing, and the light for far shapes that
 * wear theirs baked in.
 */

/** One placed copy of a model. */
export interface Put {
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  tint?: number;
  /** Leans by this much (radians) towards its own +x. */
  lean?: number;
}

/** A model with leaves (drawn from both sides) beside its solid part. */
export interface Plant extends Model {
  leaves?: THREE.BufferGeometry;
}

/** A cord over the course (see `Stage.strung`). */
export interface Cord {
  half: number;
  yaw: number;
  at: (t: number, drop?: number) => THREE.Vector3;
  foot: (t: number) => number;
}

/** Half the angle (radians) kept clear of tall things on either side of the way the player looks. */
const WINDOW = THREE.MathUtils.degToRad(23);

export class Stage {
  readonly group = new THREE.Group();
  readonly lo: boolean;
  readonly rich: boolean;
  readonly rand: () => number;
  readonly taken: { x: number; z: number; r: number }[] = [];
  private readonly trash: { dispose(): void }[] = [];
  private readonly solid: THREE.Material;
  private readonly leaf: THREE.Material;
  private readonly farSolid: THREE.Material;
  private readonly farLeaf: THREE.Material;
  private readonly dummy = new THREE.Object3D();
  private readonly tint = new THREE.Color();

  constructor(
    readonly o: VistaOpts,
    private readonly heightAt: (x: number, z: number) => number,
    haze: Haze,
    salt: number,
  ) {
    this.rand = rngOf(o.seed + salt);
    this.lo = o.detail < 1;
    this.rich = o.detail >= 3;
    const leafy = (key: string): THREE.MeshStandardMaterial => {
      const m = sakuraMaterial({ roughness: 0.62, soft: true, key });
      m.side = THREE.DoubleSide;
      return m;
    };
    this.solid = this.keep(sakuraMaterial({ roughness: 0.85 }));
    this.leaf = this.keep(leafy('leaf'));
    this.farSolid = this.keep(hazeMaterial(sakuraMaterial({ roughness: 0.9, key: 'F' }), haze, 'stage'));
    this.farLeaf = this.keep(hazeMaterial(leafy('leafF'), haze, 'stageL'));
  }

  keep<T extends { dispose(): void }>(t: T): T {
    this.trash.push(t);
    return t;
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
  }

  range(a: number, b: number): number {
    return a + this.rand() * (b - a);
  }

  /** Draws a model at every given place, in one call per part. */
  place(m: Plant, list: Put[], how: { shadow?: 'near' | 'far'; far?: boolean } = {}): void {
    const parts: [THREE.BufferGeometry, THREE.Material][] = [[m.wood, how.far ? this.farSolid : this.solid]];
    if (m.leaves) parts.push([m.leaves, how.far ? this.farLeaf : this.leaf]);
    for (const [geo, mat] of parts) {
      this.keep(geo);
      if (!list.length) continue;
      const mesh = this.keep(new THREE.InstancedMesh(geo, mat, list.length));
      list.forEach((p, i) => {
        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(0, p.yaw, p.lean ?? 0, 'YXZ');
        this.dummy.scale.setScalar(p.s);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
        mesh.setColorAt(i, this.tint.setScalar(p.tint ?? 1));
      });
      mesh.receiveShadow = !how.far;
      mesh.castShadow = how.shadow === 'near';
      if (how.shadow === 'far') mesh.userData.farCaster = true;
      this.group.add(mesh);
    }
  }

  /** One model in a group of its own, for things that move. */
  single(m: Plant, p: Put): THREE.Group {
    const g = new THREE.Group();
    const mesh = this.keep(new THREE.InstancedMesh(this.keep(m.wood), this.farSolid, 1));
    mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.setColorAt(0, this.tint.setScalar(p.tint ?? 1));
    mesh.frustumCulled = false;
    g.add(mesh);
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.yaw;
    g.scale.setScalar(p.s);
    this.group.add(g);
    return g;
  }

  /**
   * Cords the hole asks for between two poles over the course. `at(t, drop)` is a point on the
   * cord, t from -1 to 1; `foot(t)` the ground under it. Keeps the poles' feet clear.
   */
  strung(name: string, rise: number, sag: number): Cord[] {
    return this.o.hole.decor
      .filter((d) => d.kind === name)
      .map((d) => {
        const half = d.scale,
          top = d.pos[1] + rise;
        const at = (t: number, drop = 0): THREE.Vector3 =>
          new THREE.Vector3(
            d.pos[0] + Math.sin(d.rotY) * half * t,
            top - sag * (1 - t * t) - drop,
            d.pos[2] + Math.cos(d.rotY) * half * t,
          );
        for (const t of [-1, 1]) this.taken.push({ x: at(t).x, z: at(t).z, r: 0.5 });
        return { half, yaw: d.rotY, at, foot: (t: number) => this.heightAt(at(t).x, at(t).z) - 0.2 };
      });
  }

  /** Angle between the player's view from the tee and the way to (x, z); positive = right. */
  offView(x: number, z: number): number {
    const { eye, view } = this.o;
    const dx = x - eye.x,
      dz = z - eye.y;
    return Math.atan2(view.x * dz - view.y * dx, view.x * dx + view.y * dz);
  }

  /** Outside the window to the hero view. */
  beside = (x: number, z: number): boolean => Math.abs(this.offView(x, z)) > WINDOW;

  roomFor(x: number, z: number, r: number): boolean {
    return this.taken.every((t) => Math.hypot(t.x - x, t.z - z) > (t.r + r) * 0.8);
  }

  /** A model standing on the ground at (x, z), turned any way. */
  spot(x: number, z: number, s = 1, sink = 0.05): Put {
    return {
      x,
      y: this.heightAt(x, z) - sink * s,
      z,
      yaw: this.rand() * Math.PI * 2,
      s,
      tint: this.range(0.92, 1.05),
    };
  }

  /**
   * Tries random places round the course, `near` to `far` metres out from its edge. `r` is the
   * model's radius at size 1; `ok` has the last word.
   */
  scatter(
    want: number,
    near: number,
    far: number,
    r: number,
    ok: (x: number, z: number) => boolean,
    size: [number, number],
  ): Put[] {
    const { o, rand } = this;
    const out: Put[] = [];
    want = Math.round(want * o.density);
    for (let i = 0; i < want * 18 && out.length < want; i++) {
      const a = rand() * Math.PI * 2;
      // (Even cover: as many per square metre far out as close by.)
      const d = Math.sqrt(near * near + rand() * (far * far - near * near));
      const x = o.center.x + Math.cos(a) * (o.half.x + d);
      const z = o.center.y + Math.sin(a) * (o.half.y + d);
      const s = this.range(size[0], size[1]);
      if (o.keepOut(x, z, r * s) || !ok(x, z) || !this.roomFor(x, z, r * s)) continue;
      this.taken.push({ x, z, r: r * s });
      out.push(this.spot(x, z, s));
    }
    return out;
  }

  /**
   * Two spots that frame the picture, left and right of the view from the tee, as close in as the
   * course allows. Either may be missing.
   */
  frame(radius: number, ok: (x: number, z: number) => boolean): { left?: Put; right?: Put } {
    const { o } = this;
    const out: { left?: Put; right?: Put } = {};
    const base = Math.atan2(o.view.y, o.view.x);
    for (const side of [-1, 1] as const)
      for (let k = 0; k < 40; k++) {
        const ang = base + side * THREE.MathUtils.degToRad(27 + (k % 8) * 2.6);
        const d = 10 + Math.floor(k / 8) * 2.2 + (side > 0 ? 2 : 0);
        const x = o.eye.x + Math.cos(ang) * d,
          z = o.eye.y + Math.sin(ang) * d;
        if (o.keepOut(x, z, radius) || !ok(x, z)) continue;
        this.taken.push({ x, z, r: radius });
        out[side < 0 ? 'left' : 'right'] = { ...this.spot(x, z), yaw: 0 };
        break;
      }
    return out;
  }

  /** Where the hole itself asks for `${prefix}:${kind}` (see shared/src/hopper). */
  asked(name: string, sink = 0.05): (Put & { size: number })[] {
    return this.o.hole.decor
      .filter((d) => d.kind === name)
      .map((d) => {
        const [x, , z] = d.pos;
        this.taken.push({ x, z, r: 1.1 });
        return { x, y: this.heightAt(x, z) - sink, z, yaw: -d.rotY, s: d.scale, size: d.scale };
      });
  }
}

// ── light for shapes that wear theirs baked in ───────────────────────────────────────────────

export interface Baked {
  sun: THREE.Vector3;
  sunCol: THREE.Color;
  sky: THREE.Color;
  ground: THREE.Color;
}

/** Sun and sky as the far, baked parts of the picture see them. */
export function bakedLight(theme: Theme): Baked {
  const look = lookFor(theme);
  return {
    sun: sunAt(theme, null),
    sunCol: new THREE.Color(look.sun).multiplyScalar(look.sunIntensity / Math.PI),
    sky: new THREE.Color(look.ambient).multiplyScalar(0.55 + look.fill * 0.5),
    ground: new THREE.Color(look.bounce).multiplyScalar(0.42),
  };
}

/** Light on a surface with normal n, as a colour factor. */
export function lightOn(b: Baked, n: THREE.Vector3, out: THREE.Color): THREE.Color {
  const hemi = n.y * 0.5 + 0.5;
  const sun = Math.max(0, n.dot(b.sun));
  out.copy(b.ground).lerp(b.sky, hemi);
  out.r += b.sunCol.r * sun;
  out.g += b.sunCol.g * sun;
  out.b += b.sunCol.b * sun;
  return out;
}

/**
 * A closed tower of rock from a radius function: `f(th, t)` is how far out the face is at angle
 * `th` and height share `t` (0 foot, 1 top); `y(t)` the height. The top closes in a point, so let
 * the radius shrink to nothing at t = 1. Smooth, welded round the seam.
 */
export function tower(
  seg: number,
  rows: number,
  f: (th: number, t: number) => number,
  y: (t: number, th: number) => number,
): THREE.BufferGeometry {
  const pos: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const r = f(th, t);
      pos.push(Math.cos(th) * r, y(t, th), Math.sin(th) * r);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i,
        b = j * seg + ((i + 1) % seg),
        c = a + seg,
        d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
