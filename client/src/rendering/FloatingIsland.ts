import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from './Renderer';
import { addTranslucency } from './lighting';
import { fbm, noise2, smoothstep } from './noise';

/**
 * The little floating islands the menus stand on (the main menu's island and the results
 * podium): a grassy top whose rim rolls over into layered rock, thick wind-swayed grass with
 * flowers in it, vines and roots hanging down, rocks in the cliff and a few pebbles drifting
 * beside it. Built in island space (the turf is flat at y = 0), centred on the origin.
 */

/** How much of the full detail each quality tier draws. */
export const ISLAND_DETAIL: Record<Quality, number> = { low: 0.3, medium: 0.55, high: 0.85, ultra: 1, cinematic: 1 };

export interface IslandOpts {
  /** Half width (x) and half depth (z) of the grassy top. */
  rx: number;
  rz: number;
  /** How far the rock hangs below the turf. */
  depth: number;
  seed: number;
  /** Grass blades and flowers at full detail. */
  blades: number;
  flowers: number;
  /** 0..1, from the quality tier (see ISLAND_DETAIL). */
  detail: number;
  /** Grass height at (x, z), 0 (bare) to 1 (full): clear the ground under what stands there. */
  growth?: (x: number, z: number) => number;
  /** Flat stepping stones set into the turf: [x, z, radius]. */
  stones?: [number, number, number][];
}

/** Blades in one grass clump (one instance). */
const CLUMP = 4;
/** Where the rounded rim ends and the cliff starts. */
const LIP_Y = -0.085;

const SOIL_TOP = new THREE.Color('#d9995a');
const SOIL_DEEP = new THREE.Color('#9a5f37');
const ROOT_BAND = new THREE.Color('#4a3020');
const MOSS = new THREE.Color('#3f8f2c');
const TURF = new THREE.Color('#3d8a2a');
const LIP = new THREE.Color('#4fa834');
const FLOWERS = [
  '#ffffff',
  '#ffffff',
  '#fff6e0',
  '#ff7eb6',
  '#ff9fcb',
  '#ffd23f',
  '#7fd0ff',
  '#c9a2ff',
  '#ff8a5c',
];

export class FloatingIsland {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly owned: { dispose(): void }[] = [];
  private readonly floaters: { obj: THREE.Object3D; y: number; phase: number }[] = [];
  private seed: number;

  constructor(private readonly o: IslandOpts) {
    this.seed = (Math.abs(Math.floor(o.seed * 7919)) % 2147483646) + 1;
    this.body();
    this.rocks();
    this.hanging();
    this.grass();
    this.flowers();
  }

  private rand = (): number => (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;

  /** The rim wobbles a little, so the island is not a perfect ellipse. */
  private edgeScale(a: number): number {
    return 1 + (fbm(Math.cos(a) * 1.4 + 7, Math.sin(a) * 1.4 + 7, 3, this.o.seed) - 0.5) * 0.1;
  }

  /** Point on the ellipse at angle `a`, `k` of the way out (1 = the rim). */
  private at(a: number, k: number): [number, number] {
    const s = k * this.edgeScale(a);
    return [this.o.rx * s * Math.cos(a), this.o.rz * s * Math.sin(a)];
  }

  /** How far out (x, z) is: 0 in the middle, 1 at the rim. */
  radial(x: number, z: number): number {
    const a = Math.atan2(z / this.o.rz, x / this.o.rx);
    return Math.hypot(x / this.o.rx, z / this.o.rz) / this.edgeScale(a);
  }

  /** Grass height at (x, z): the caller's clearings, and none on the stepping stones. */
  private ground(x: number, z: number): number {
    let g = this.o.growth ? this.o.growth(x, z) : 1;
    for (const [sx, sz, r] of this.o.stones ?? []) {
      const d = Math.hypot(x - sx, z - sz);
      g = Math.min(g, d < r ? 0 : 0.15 + 0.85 * smoothstep(r, r + 0.07, d));
    }
    return g;
  }

  /** Turf height `k` of the way out: flat, rounding over at the rim. */
  private topY(k: number): number {
    const t = Math.max(0, Math.min(1, (k - 0.9) / 0.1));
    return -0.03 * t * t - Math.max(0, k - 1) * 1.6;
  }

  /** The cliff at angle `a`, `t` of the way down (0 = under the rim, 1 = the bottom tip). */
  private cliff(a: number, t: number, out = 0): THREE.Vector3 {
    t = Math.max(0, Math.min(1, t));
    const y = LIP_Y - (this.o.depth - 0.1) * t;
    // A short steep shoulder under the rim, then a rocky cone down to a point.
    const k = t < 0.12 ? 0.98 - 0.4 * t : 0.932 * Math.pow((1 - t) / 0.88, 0.75);
    const [x, z] = this.at(a, Math.max(0.015, k));
    const c = Math.cos(a),
      s = Math.sin(a);
    const n = fbm(c * 2.6 + y * 3, s * 2.6 - y * 1.7, 3, this.o.seed + 3);
    // Layers of rock: each one steps out a little, then tucks back under the next.
    const ledge = smoothstep(0.25, 0.75, (((-y * 9 + n * 0.8) % 1) + 1) % 1);
    const d = ((n - 0.5) * 0.1 + ledge * 0.018) * (1 - t * 0.6) + out;
    return new THREE.Vector3(x + c * d, y, z + s * d);
  }

  /** The turf and the rock under it, as one mesh. */
  private body(): void {
    const S = Math.round(96 + 96 * this.o.detail);
    const top = [0, 0.15, 0.3, 0.45, 0.58, 0.7, 0.8, 0.87, 0.92, 0.95, 0.975, 1];
    const lip: [number, number][] = [
      [1.012, -0.048],
      [1.016, -0.066],
    ];
    const C = 22;
    const rows = top.length + lip.length + C;
    const pos = new Float32Array((rows * S + 1) * 3);
    const col = new Float32Array((rows * S + 1) * 3);
    const c = new THREE.Color();
    let v = 0;
    const put = (p: THREE.Vector3 | [number, number, number], color: THREE.Color) => {
      const [x, y, z] = p instanceof THREE.Vector3 ? [p.x, p.y, p.z] : p;
      pos.set([x, y, z], v * 3);
      col.set([color.r, color.g, color.b], v * 3);
      v++;
    };
    for (const k of top)
      for (let i = 0; i < S; i++) {
        const a = (i / S) * Math.PI * 2;
        const [x, z] = this.at(a, k);
        const y = this.topY(k) + (k < 0.9 ? (noise2(x * 9, z * 9, 5) - 0.5) * 0.006 : 0);
        c.copy(TURF)
          .multiplyScalar(0.8 + fbm(x * 3, z * 3, 3, 9) * 0.45)
          .lerp(LIP, smoothstep(0.88, 1, k));
        put([x, y, z], c);
      }
    for (const [k, y] of lip)
      for (let i = 0; i < S; i++) {
        const a = (i / S) * Math.PI * 2;
        const [x, z] = this.at(a, k);
        c.copy(LIP).multiplyScalar(0.82 + noise2(x * 7, z * 7, 6) * 0.25);
        put([x, y, z], c);
      }
    for (let r = 0; r < C; r++) {
      const t = r / (C - 1);
      for (let i = 0; i < S; i++) {
        const a = (i / S) * Math.PI * 2;
        const p = this.cliff(a, t);
        const n = fbm(Math.cos(a) * 3 + p.y * 4, Math.sin(a) * 3, 3, this.o.seed + 21);
        const band = Math.floor(-p.y * 9 + n * 1.2);
        c.copy(SOIL_TOP)
          .lerp(SOIL_DEEP, smoothstep(0, 0.9, t))
          .multiplyScalar((band % 2 ? 0.86 : 1.06) * (0.9 + n * 0.2));
        // A dark band of roots right under the turf, with moss dripping down over it.
        if (t < 0.12) c.lerp(ROOT_BAND, 1 - t / 0.12);
        if (n > 0.5 + t * 2.2) c.copy(MOSS).multiplyScalar(0.8 + n * 0.3);
        put(p, c);
      }
    }
    put([0, -this.o.depth - 0.02, 0], SOIL_DEEP);
    const idx: number[] = [];
    for (let r = 0; r < rows - 1; r++)
      for (let i = 0; i < S; i++) {
        const a = r * S + i,
          b = r * S + ((i + 1) % S),
          cc = (r + 1) * S + i,
          d = (r + 1) * S + ((i + 1) % S);
        idx.push(a, b, cc, b, d, cc);
      }
    const tip = rows * S;
    for (let i = 0; i < S; i++) idx.push((rows - 1) * S + i, (rows - 1) * S + ((i + 1) % S), tip);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);
    this.owned.push(geo, mat);
  }

  /** A lumpy stone: an icosphere pushed in and out by noise, drawn faceted. */
  private stone(seed: number): THREE.BufferGeometry {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const s = 1 + (noise2(x * 1.6 + seed, y * 1.6 + z * 1.2, seed) - 0.5) * 0.55;
      p.setXYZ(i, x * s, y * s * 0.8, z * s);
    }
    g.computeVertexNormals();
    return g;
  }

  private rocks(): void {
    const kinds = [0, 1, 2].map((k) => this.stone(31 + k * 17));
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, flatShading: true });
    this.owned.push(...kinds, mat);
    type Rock = { p: THREE.Vector3; s: THREE.Vector3; r: THREE.Euler; c: THREE.Color; float?: boolean };
    const rocks: Rock[] = [];
    const tint = () =>
      new THREE.Color(this.rand() < 0.5 ? '#b5ad9f' : '#9d9fa8').multiplyScalar(0.85 + this.rand() * 0.3);
    const spin = () => new THREE.Euler(this.rand() * 6, this.rand() * 6, this.rand() * 6);
    const n = Math.round(8 + 10 * this.o.detail);
    for (let i = 0; i < n; i++) {
      const s = 0.035 + this.rand() * 0.05;
      const p = this.cliff(this.rand() * Math.PI * 2, 0.08 + this.rand() * 0.7, -s * 0.35);
      rocks.push({ p, s: new THREE.Vector3(s, s * 0.8, s), r: spin(), c: tint() });
    }
    for (let i = 0; i < 3; i++) {
      const s = 0.05 + this.rand() * 0.04;
      const p = this.cliff(this.rand() * Math.PI * 2, 0.86 + this.rand() * 0.1, -s * 0.5);
      rocks.push({ p, s: new THREE.Vector3(s, s, s), r: spin(), c: tint() });
    }
    // A few on the turf near the rim, half sunk among the grass.
    for (let i = 0, tries = 0; i < 6 && tries < 60; tries++) {
      const a = this.rand() * Math.PI * 2,
        k = 0.8 + this.rand() * 0.16;
      const [x, z] = this.at(a, k);
      if (this.ground(x, z) < 0.9) continue;
      const s = 0.024 + this.rand() * 0.03;
      rocks.push({
        p: new THREE.Vector3(x, this.topY(k) - s * 0.3, z),
        s: new THREE.Vector3(s * 1.3, s * 0.8, s),
        r: new THREE.Euler(0, this.rand() * 6, 0),
        c: tint(),
      });
      i++;
    }
    // Stepping stones: flat, set into the turf.
    for (const [x, z, r] of this.o.stones ?? [])
      rocks.push({
        p: new THREE.Vector3(x, 0.002, z),
        s: new THREE.Vector3(r, 0.022, r * (0.8 + this.rand() * 0.15)),
        r: new THREE.Euler(0, this.rand() * 6, 0),
        c: new THREE.Color('#efe6d2').multiplyScalar(0.92 + this.rand() * 0.12),
      });
    // Pebbles drifting beside the island, each with a tuft of moss on top.
    const floats = Math.round(2 + 2 * this.o.detail);
    for (let i = 0; i < floats; i++) {
      const a = ((i + 0.3 + this.rand() * 0.4) / floats) * Math.PI * 2;
      const [x, z] = this.at(a, 1.14 + this.rand() * 0.12);
      const s = 0.035 + this.rand() * 0.035;
      rocks.push({
        p: new THREE.Vector3(x, -0.2 - this.rand() * 0.25, z),
        s: new THREE.Vector3(s, s * 0.9, s),
        r: spin(),
        c: tint(),
        float: true,
      });
    }
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion();
    const moss = new THREE.MeshStandardMaterial({ color: '#4caa35', roughness: 0.9, flatShading: true });
    const cap = new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    this.owned.push(moss, cap);
    kinds.forEach((geo, k) => {
      const mine = rocks.filter((_, i) => i % 3 === k && !_.float);
      if (!mine.length) return;
      const im = new THREE.InstancedMesh(geo, mat, mine.length);
      mine.forEach((r, i) => {
        im.setMatrixAt(i, m.compose(r.p, q.setFromEuler(r.r), r.s));
        im.setColorAt(i, r.c);
      });
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
      this.owned.push({ dispose: () => im.dispose() });
    });
    for (const r of rocks.filter((x) => x.float)) {
      const g = new THREE.Group();
      g.position.copy(r.p);
      const body = new THREE.Mesh(kinds[0], mat.clone());
      (body.material as THREE.MeshStandardMaterial).color.copy(r.c);
      body.scale.copy(r.s);
      body.rotation.set(0, r.r.y, 0);
      const top = new THREE.Mesh(cap, moss);
      top.scale.set(r.s.x * 0.95, r.s.y * 0.35, r.s.z * 0.95);
      top.position.y = r.s.y * 0.5;
      g.add(body, top);
      g.traverse((o) => (o.castShadow = true));
      this.group.add(g);
      this.owned.push(body.material as THREE.Material);
      this.floaters.push({ obj: g, y: r.p.y, phase: this.rand() * 6 });
    }
  }

  /** Vines with leaves down the cliff face, and roots dangling from the underside. */
  private hanging(): void {
    const vines: THREE.BufferGeometry[] = [];
    const roots: THREE.BufferGeometry[] = [];
    const leaves: { p: THREE.Vector3; q: THREE.Quaternion; s: number; c: THREE.Color }[] = [];
    const nv = Math.round(5 + 7 * this.o.detail);
    for (let i = 0; i < nv; i++) {
      const a = this.rand() * Math.PI * 2;
      const len = Math.min(0.1 + this.rand() * 0.28, (this.o.depth - 0.1) * 0.7);
      const steps = Math.max(4, Math.round(len / 0.025));
      const tEnd = len / (this.o.depth - 0.1);
      const pts: THREE.Vector3[] = [];
      const top = this.at(a, 1.0);
      pts.push(new THREE.Vector3(top[0], -0.03, top[1]));
      const sway = (this.rand() - 0.5) * 0.25;
      for (let k = 0; k <= steps; k++) {
        const t = (k / steps) * tEnd;
        pts.push(this.cliff(a + sway * (k / steps) ** 2, t, 0.012));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      vines.push(new THREE.TubeGeometry(curve, steps * 3, 0.0032, 4, false));
      // Leaves in pairs down the vine, turned out from the rock.
      for (let k = 2; k < steps * 2; k++) {
        const u = k / (steps * 2);
        const p = curve.getPoint(u);
        const tangent = curve.getTangent(u);
        const outward = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const side = new THREE.Vector3().crossVectors(tangent, outward).normalize();
        const dir = side
          .multiplyScalar(k % 2 ? 1 : -1)
          .addScaledVector(outward, 0.7)
          .normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.rand() * 6));
        leaves.push({
          p,
          q,
          s: 0.014 + this.rand() * 0.012 * (1 - u * 0.5),
          c: new THREE.Color().setHSL(0.27 + this.rand() * 0.06, 0.62, 0.32 + this.rand() * 0.14),
        });
      }
    }
    const nr = Math.round(4 + 5 * this.o.detail);
    for (let i = 0; i < nr; i++) {
      const a = this.rand() * Math.PI * 2;
      const start = this.cliff(a, 0.5 + this.rand() * 0.38, -0.004);
      const len = 0.08 + this.rand() * 0.16;
      const pts = [start];
      for (let k = 1; k <= 4; k++)
        pts.push(
          start
            .clone()
            .add(
              new THREE.Vector3(
                (this.rand() - 0.5) * 0.04 + Math.cos(a) * 0.02 * k,
                -len * (k / 4),
                (this.rand() - 0.5) * 0.04 + Math.sin(a) * 0.02 * k,
              ),
            ),
        );
      roots.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0042, 4, false));
    }
    const add = (geos: THREE.BufferGeometry[], color: string) => {
      if (!geos.length) return;
      const geo = mergeGeometries(geos);
      for (const g of geos) g.dispose();
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.owned.push(geo, mat);
    };
    add(vines, '#3a7a26');
    add(roots, '#6b4a2e');
    if (!leaves.length) return;
    // A leaf: a pointed oval folded down its middle.
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, 0, 0, -0.45, 0.5, 0.12, 0, 1, 0.05, 0.45, 0.5, 0.12, 0, 0.5, 0],
        3,
      ),
    );
    leaf.setIndex([0, 4, 1, 1, 4, 2, 0, 3, 4, 4, 3, 2]);
    leaf.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide });
    const im = new THREE.InstancedMesh(leaf, mat, leaves.length);
    const m = new THREE.Matrix4(),
      sc = new THREE.Vector3();
    leaves.forEach((l, i) => {
      im.setMatrixAt(i, m.compose(l.p, l.q, sc.setScalar(l.s)));
      im.setColorAt(i, l.c);
    });
    im.computeBoundingSphere();
    im.castShadow = true;
    this.group.add(im);
    this.owned.push(leaf, mat, { dispose: () => im.dispose() });
  }

  /** One clump: four curved blades leaning out from the middle, dark at the root. */
  private clump(): THREE.BufferGeometry {
    const base = new THREE.Color('#1f4f17'),
      mid = new THREE.Color('#4a9a2c'),
      tip = new THREE.Color('#b2e85e');
    const pos: number[] = [],
      uv: number[] = [],
      col: number[] = [],
      nrm: number[] = [],
      idx: number[] = [];
    const tall = [1, 0.86, 0.74, 0.62];
    for (let k = 0; k < CLUMP; k++) {
      const a = (k / CLUMP) * Math.PI * 2 + k * 0.6;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const w = 0.085 - k * 0.008;
      const first = pos.length / 3;
      const shape: [number, number][] = [
        [-w, 0],
        [w, 0],
        [-w * 0.7, 0.5],
        [w * 0.7, 0.5],
        [0, 1],
      ];
      for (const [sx, sy] of shape) {
        const y = sy * tall[k];
        // Out from the middle, curving further out towards the tip.
        const out = 0.08 + sy * sy * 0.32;
        pos.push(ca * out - sa * sx, y, sa * out + ca * sx);
        uv.push(0, sy);
        nrm.push(ca * 0.3, 1, sa * 0.3);
        const c = sy < 0.5 ? base.clone().lerp(mid, sy * 2) : mid.clone().lerp(tip, (sy - 0.5) * 2);
        col.push(c.r, c.g, c.b);
      }
      idx.push(first, first + 1, first + 2, first + 1, first + 3, first + 2, first + 2, first + 3, first + 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setIndex(idx);
    return geo;
  }

  private grassMaterial(): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 ip = instanceMatrix[3].xyz;
          #else
            vec3 ip = vec3(0.0);
          #endif
          float bend = uv.y * uv.y;
          float gust = sin(uTime * 1.7 + ip.x * 5.0 + ip.z * 3.0) * 0.5 + sin(uTime * 2.9 + ip.x * 13.0) * 0.22;
          transformed.x += gust * 0.24 * bend;
          transformed.z += cos(uTime * 1.3 + ip.z * 6.0) * 0.1 * bend;`,
        );
      // Light from behind shines through the blades.
      addTranslucency(shader, 0.55);
    };
    mat.customProgramCacheKey = () => 'island-grass';
    return mat;
  }

  private grass(): void {
    const n = Math.round((this.o.blades * this.o.detail) / CLUMP);
    if (n <= 0) return;
    const geo = this.clump();
    const mat = this.grassMaterial();
    this.owned.push(geo, mat);
    const im = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      p = new THREE.Vector3(),
      s = new THREE.Vector3(),
      c = new THREE.Color();
    const lush = new THREE.Color(0.9, 1.02, 0.88),
      dry = new THREE.Color(1.14, 1.06, 0.7);
    let i = 0;
    for (let tries = 0; i < n && tries < n * 3; tries++) {
      const a = this.rand() * Math.PI * 2;
      const k = Math.sqrt(this.rand()) * 1.02;
      const [x, z] = this.at(a, k);
      const grow = this.ground(x, z);
      if (grow <= 0.02) continue;
      const patch = fbm(x * 2.4, z * 2.4, 3, this.o.seed + 11);
      let h = (0.042 + this.rand() * 0.03 + patch * 0.035) * (0.3 + 0.7 * grow);
      let tilt = (this.rand() - 0.5) * 0.45;
      let turn = this.rand() * Math.PI * 2;
      if (k > 0.88) {
        // The rim: lean out over the edge and hang down a little, like an overgrown lawn.
        const over = smoothstep(0.88, 1.02, k);
        turn =
          Math.atan2(x / (this.o.rx * this.o.rx), z / (this.o.rz * this.o.rz)) + (this.rand() - 0.5) * 0.6;
        tilt = over * (0.7 + this.rand() * 0.6);
        h *= 1 + over * 0.45;
      }
      q.setFromEuler(e.set(tilt, turn, 0, 'YXZ'));
      const wide = 0.9 + this.rand() * 0.35;
      m.compose(p.set(x, this.topY(k) - 0.004, z), q, s.set(h * wide, h, h * wide));
      im.setMatrixAt(i, m);
      // Lusher and yellower patches; darker where something stands close by.
      c.copy(lush)
        .lerp(dry, smoothstep(0.58, 0.82, fbm(x * 1.3 + 4, z * 1.3, 3, this.o.seed + 5)))
        .multiplyScalar((0.78 + this.rand() * 0.3) * (0.55 + 0.45 * smoothstep(0.1, 1, grow)));
      im.setColorAt(i, c);
      i++;
    }
    im.count = i;
    im.computeBoundingSphere();
    im.receiveShadow = true;
    this.group.add(im);
    this.owned.push({ dispose: () => im.dispose() });
  }

  private flowers(): void {
    const n = Math.round(this.o.flowers * (0.4 + 0.6 * this.o.detail));
    if (n <= 0) return;
    // Five rounded petals round the middle, facing the sky.
    const pos: number[] = [0, 0, 0],
      idx: number[] = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const first = pos.length / 3;
      for (const [r, da] of [
        [0.55, -0.42],
        [1, -0.2],
        [1.05, 0.2],
        [0.55, 0.42],
      ])
        pos.push(Math.cos(a + da) * r, 0.08 * r, Math.sin(a + da) * r);
      idx.push(0, first + 1, first, 0, first + 2, first + 1, 0, first + 3, first + 2);
    }
    const head = new THREE.BufferGeometry();
    head.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    head.setIndex(idx);
    head.computeVertexNormals();
    const eye = new THREE.SphereGeometry(0.34, 8, 5);
    const stem = new THREE.CylinderGeometry(0.06, 0.08, 1, 4, 1, true);
    stem.translate(0, -0.5, 0);
    const petals = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    const eyes = new THREE.MeshStandardMaterial({ color: '#ffc21a', roughness: 0.55 });
    const stems = new THREE.MeshLambertMaterial({ color: '#3f8a2a' });
    this.owned.push(head, eye, stem, petals, eyes, stems);
    const heads = new THREE.InstancedMesh(head, petals, n);
    const middles = new THREE.InstancedMesh(eye, eyes, n);
    const stalks = new THREE.InstancedMesh(stem, stems, n);
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      p = new THREE.Vector3(),
      s = new THREE.Vector3();
    let i = 0;
    for (let tries = 0; i < n && tries < n * 30; tries++) {
      const a = this.rand() * Math.PI * 2;
      const k = Math.sqrt(this.rand()) * 0.95;
      const [x, z] = this.at(a, k);
      if (this.ground(x, z) < 0.8) continue;
      // In drifts, not evenly sprinkled.
      if (noise2(x * 3.2, z * 3.2, this.o.seed + 2) < 0.42) continue;
      const tall = 0.06 + this.rand() * 0.04;
      const size = 0.017 + this.rand() * 0.01;
      const y = this.topY(k) + tall;
      q.setFromEuler(e.set((this.rand() - 0.5) * 0.6, this.rand() * 6, (this.rand() - 0.5) * 0.6));
      heads.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.setScalar(size)));
      middles.setMatrixAt(i, m.compose(p.set(x, y + size * 0.12, z), q, s.setScalar(size)));
      stalks.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.set(size, tall, size)));
      heads.setColorAt(i, new THREE.Color(FLOWERS[Math.floor(this.rand() * FLOWERS.length)]));
      i++;
    }
    for (const im of [heads, middles, stalks]) {
      im.count = i;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = true;
      this.group.add(im);
      this.owned.push({ dispose: () => im.dispose() });
    }
  }

  /** Grass sways with the wind and the pebbles bob; pass 0 for no motion. */
  update(t: number): void {
    this.time.value = t;
    for (const f of this.floaters) {
      f.obj.position.y = f.y + Math.sin(t * 0.9 + f.phase) * 0.018;
      f.obj.rotation.y = f.phase + t * 0.15;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const o of this.owned) o.dispose();
  }
}

/**
 * Studio lighting for a small stage on a transparent canvas: a warm sun with soft shadows, a
 * cool fill, a pink rim from behind, sky light, and a soft room reflection so the shiny things
 * (balls, trophies, the podium) have something to reflect.
 */
export function stageLights(
  scene: THREE.Scene,
  gl: THREE.WebGLRenderer,
  reach: number,
): { sun: THREE.DirectionalLight; dispose(): void } {
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  const pm = new THREE.PMREMGenerator(gl);
  const room = new RoomEnvironment();
  const env = pm.fromScene(room, 0.04).texture;
  room.dispose();
  pm.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.42;
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x9a7a58, 1.15));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.9);
  sun.position.set(1.6, 3.2, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = cam.bottom = -reach;
  cam.right = cam.top = reach;
  cam.near = 0.5;
  cam.far = 9;
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  const fill = new THREE.DirectionalLight(0xc4dcff, 0.55);
  fill.position.set(-2.4, 1.2, 1.6);
  const rim = new THREE.DirectionalLight(0xff8fd0, 1.5);
  rim.position.set(-1.8, 1.4, -2.4);
  // Warm light bounced up from below, so the rock under the island is not lost in shadow.
  const bounce = new THREE.DirectionalLight(0xffc89a, 1.1);
  bounce.position.set(0.6, -2, 2.2);
  scene.add(sun, fill, rim, bounce);
  return { sun, dispose: () => env.dispose() };
}
