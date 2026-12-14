import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { fbm, noise2, smoothstep } from './noise';
import { addTranslucency } from './lighting';
import { BREEZE } from './worldLight';

/**
 * What lies on the ground round a hole. Every planet has its own grass (green, candy floss pink,
 * frosted, brass or faintly glowing violet) with its own things among it: daisies in the meadow,
 * snow drifts and glints in the lagoon, sprinkles and icing in the canyon, cogs and bolts in the
 * factory, pebbles and crystals out in space. Round the course itself runs a narrow mown (or
 * iced, or riveted) fringe.
 *
 * Dense things are instanced in square tiles, so tiles outside the view are never drawn and far
 * tiles draw only part of their instances. Sparse things stay in one or a few batches: splitting
 * them would cost more draw calls than it saves.
 */

type Kit = Theme['decorKit'];

export interface GroundCoverOpts {
  kit: Kit;
  center: THREE.Vector2;
  /** Half extents of the course footprint. */
  half: THREE.Vector2;
  groundY: number;
  seed: number;
  /** Detail budget, in grass blades (the quality tier's number; 40000 = full). */
  amount: number;
  /** Metres from (x, z) to the course (0 = on it). */
  distance: (x: number, z: number) => number;
  heightAt: (x: number, z: number) => number;
  grassBase: string;
  grassTip: string;
  /** Gale holes: push on the ball [x, z]; the grass leans the same way. */
  wind?: readonly [number, number];
}

interface Item {
  x: number;
  y: number;
  z: number;
  turn: number;
  tiltX: number;
  sx: number;
  sy: number;
  sz: number;
  color: THREE.Color;
}

/** Side of one culling tile (metres). */
export const TILE = 8;
/** Scenery grows this far beyond the course. */
const EXTENT = 18;
/** Width of the fringe round the course. */
export const FRINGE = 0.62;

/** Blades in one clump (one instance). */
export const CLUMP = 3;

/** Per-clump tints: sun-dried and lush. */
const DRY = new THREE.Color(1.1, 1.02, 0.74);
const LUSH = new THREE.Color(0.93, 1.0, 1.02);

interface Grass {
  /** Blades at the full detail budget. */
  blades: number;
  /** Height, relative to the meadow's. */
  tall: number;
  /** 0 = even everywhere; higher leaves more thin patches where what lies on the ground shows. */
  bare: number;
  /** How brightly the tips shine by their own light. */
  glow: number;
}

const GRASS: Record<Kit, Grass> = {
  meadow: { blades: 45000, tall: 1, bare: 0, glow: 0 },
  candy: { blades: 36000, tall: 0.9, bare: 0.25, glow: 0 },
  frozen: { blades: 34000, tall: 0.95, bare: 0.35, glow: 0 },
  clockwork: { blades: 34000, tall: 0.95, bare: 0.38, glow: 0 },
  space: { blades: 36000, tall: 0.95, bare: 0.32, glow: 0.55 },
  sakura: { blades: 45000, tall: 0.9, bare: 0.08, glow: 0 },
  lagoon: { blades: 20000, tall: 1.1, bare: 0.62, glow: 0 },
  temple: { blades: 42000, tall: 0.85, bare: 0.15, glow: 0 },
};

const FRINGE_LOOK: Partial<Record<Kit, { a: string; b: string; stripe: number }>> = {
  meadow: { a: '#6fbf45', b: '#86d155', stripe: 0.42 },
  frozen: { a: '#c9dbec', b: '#dcebf7', stripe: 0.5 },
  candy: { a: '#fff6fb', b: '#ffdcee', stripe: 0.34 },
  clockwork: { a: '#6d625c', b: '#81746b', stripe: 0.9 },
  sakura: { a: '#7fae4c', b: '#98c262', stripe: 0.42 },
  lagoon: { a: '#ecd7a8', b: '#f7e8c6', stripe: 0.5 },
  temple: { a: '#8fae6a', b: '#a6c480', stripe: 0.45 },
};

export class GroundCover {
  readonly group = new THREE.Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly time = { value: 0 };
  private seed: number;

  constructor(private readonly o: GroundCoverOpts) {
    this.group.name = 'cover';
    this.seed = ((o.seed + 101) % 2147483646) + 1;
    const f = o.amount / 40000;
    const n = (full: number) => Math.round(full * f);
    this.grass(n(GRASS[o.kit].blades), GRASS[o.kit]);
    switch (o.kit) {
      case 'meadow':
        this.daisies(n(700));
        break;
      case 'frozen':
        this.drifts(n(380));
        this.glints(n(1100));
        break;
      case 'candy':
        this.sprinkles(n(2600));
        this.dollops(n(260));
        break;
      case 'clockwork':
        this.cogs(n(150));
        this.bolts(n(480));
        break;
      case 'space':
        this.pebbles(n(1100));
        this.crystals(n(260));
        break;
    }
    this.fringe();
  }

  update(time: number): void {
    this.time.value = time;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }

  private rand = (): number => (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;

  /**
   * Random spots round the course, denser close to it, none on it. `clear` is how far from the
   * course a spot must be; `make` turns a spot into an instance (or rejects it).
   */
  private scatter(
    count: number,
    clear: number,
    make: (x: number, y: number, z: number, d: number) => Item | null,
  ): Item[] {
    const { center, half, distance, heightAt } = this.o;
    const items: Item[] = [];
    for (let tries = 0; items.length < count && tries < count * 4; tries++) {
      const t = Math.pow(this.rand(), 1.6);
      const x = center.x + (this.rand() * 2 - 1) * (half.x + EXTENT * t + 0.5);
      const z = center.y + (this.rand() * 2 - 1) * (half.y + EXTENT * t + 0.5);
      const d = distance(x, z);
      if (d < clear) continue;
      const it = make(x, heightAt(x, z), z, d);
      if (it) items.push(it);
    }
    return items;
  }

  /** One InstancedMesh per tile, each culled on its own; dense tiles are thinned when far away. */
  private tiled(geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], shadows = true): void {
    this.owned.push(geo, mat);
    const side = items.length > 2500 ? TILE : items.length > 700 ? TILE * 2 : Infinity;
    const tiles = new Map<string, Item[]>();
    for (const it of items) {
      const key = `${Math.floor(it.x / side) || 0},${Math.floor(it.z / side) || 0}`;
      let list = tiles.get(key);
      if (!list) tiles.set(key, (list = []));
      list.push(it);
    }
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      p = new THREE.Vector3(),
      s = new THREE.Vector3();
    for (const list of tiles.values()) {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((it, i) => {
        q.setFromEuler(e.set(it.tiltX, it.turn, 0, 'YXZ'));
        m.compose(p.set(it.x, it.y, it.z), q, s.set(it.sx, it.sy, it.sz));
        im.setMatrixAt(i, m);
        im.setColorAt(i, it.color);
      });
      im.computeBoundingSphere();
      im.receiveShadow = shadows;
      const full = list.length;
      const middle = im.boundingSphere!.center.clone();
      // Spots were drawn at random, so drawing only the first part thins a tile evenly.
      if (side === TILE)
        im.onBeforeRender = (_r, _s, camera) => {
          const far = smoothstep(13, 32, camera.position.distanceTo(middle));
          im.count = Math.max(1, Math.ceil(full * (1 - 0.62 * far)));
        };
      this.group.add(im);
      this.owned.push({ dispose: () => im.dispose() });
    }
  }

  /**
   * Blades with GPU wind sway, planted in clumps of three: cropped short right beside the course,
   * long a little further out. Cheap on purpose (three triangles a blade, matte lighting), so
   * there can be a lot of it.
   */
  private grass(blades: number, look: Grass): void {
    if (blades <= 0) return;
    const geo = this.clump();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // Contact shade and cloud shadows once a vertex: the blades are tiny and overlap many times.
    mat.userData.worldLightPerVertex = true;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      // Gale holes: the blades lean downwind (world space, so undo each clump's own turn).
      shader.uniforms.uLean = { value: new THREE.Vector2(...(this.o.wind ?? [0, 0])) };
      shader.uniforms.uTipGlow = { value: look.glow };
      shader.uniforms.uBreeze = { value: BREEZE.clone().normalize() };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uTime;\nuniform vec2 uLean;\nuniform vec2 uBreeze;\nvarying float vTip;\nvarying float vWave;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        vTip = uv.y;
        float bend = uv.y * uv.y;
        float gust = sin(uTime * 1.6 + ip.x * 0.35 + ip.z * 0.22) * 0.5 + sin(uTime * 2.7 + ip.x * 1.3) * 0.25;
        transformed.x += gust * 0.18 * bend;
        transformed.z += cos(uTime * 1.2 + ip.z * 0.5) * 0.08 * bend;
        vWave = 0.0;
        #ifdef USE_INSTANCING
          // Waves of wind rolling across the field with the breeze (as in Ghost of Tsushima): the
          // blades bow downwind and their lighter tips catch the sun as each wave passes.
          float along = dot(ip.xz, uBreeze);
          float across = dot(ip.xz, vec2(-uBreeze.y, uBreeze.x));
          float wave = sin(along * 0.42 - uTime * 1.5 + sin(across * 0.23 + uTime * 0.21) * 1.7);
          wave = smoothstep(0.2, 1.0, wave) * (0.6 + 0.4 * sin(across * 0.17 - uTime * 0.13));
          vWave = wave;
          float push = (0.75 + 0.25 * sin(uTime * 5.0 - dot(ip.xz, uLean) * 2.0)) * bend * 0.55;
          vec3 lean = vec3(uLean.x, 0.0, uLean.y) * push
            + vec3(uBreeze.x, 0.0, uBreeze.y) * (wave * 0.5 * bend * length(instanceMatrix[1].xyz));
          // inverse of the instance rotation and scale
          transformed.x += dot(lean, instanceMatrix[0].xyz) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
          transformed.z += dot(lean, instanceMatrix[2].xyz) / dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz);
        #endif`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uTipGlow;\nvarying float vTip;\nvarying float vWave;',
        )
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 + vWave * vTip * 0.3;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uTipGlow * vTip * vTip;',
        );
      // Low sun behind the blades: they glow as the light shines through them.
      addTranslucency(shader, 0.6);
    };
    mat.customProgramCacheKey = () => 'cover-grass';

    const items = this.scatter(Math.ceil(blades / CLUMP), 0.16, (x, y, z, d) => {
      // Patches thin out but never empty, so no view of the tee is left bare by chance.
      if (noise2(x * 0.8, z * 0.8, 41) < look.bare && this.rand() < 0.75) return null;
      // Thinner and shorter on the mown strip right beside the rails.
      if (d < FRINGE && this.rand() < 0.6) return null;
      const grown = smoothstep(FRINGE * 0.6, 1.9, d);
      const h = (0.07 + this.rand() * 0.06 + grown * (0.07 + this.rand() * 0.19)) * look.tall;
      const wide = 0.85 + this.rand() * 0.55;
      return {
        x,
        y: y - 0.02,
        z,
        turn: this.rand() * Math.PI * 2,
        tiltX: 0,
        sx: wide,
        sy: h,
        sz: wide,
        // Brightness in drifts, and clumps of sun-dried and lush blades (Ghost of Tsushima's
        // clumping): no two patches of lawn quite the same green.
        color: new THREE.Color()
          .setScalar(0.72 + fbm(x * 0.18, z * 0.18, 3, 77) * 0.45 + this.rand() * 0.12)
          .multiply(DRY.clone().lerp(LUSH, smoothstep(0.35, 0.7, fbm(x * 0.11 + 7, z * 0.11, 2, 19)))),
      };
    });
    this.tiled(geo, mat, items);
  }

  /** Three blades leaning apart from one spot, one unit tall. */
  private clump(): THREE.BufferGeometry {
    const w = 0.036;
    // One blade: across, up.
    const shape = [-w, 0, w, 0, -w * 0.65, 0.58, w * 0.65, 0.58, 0, 1];
    const base = new THREE.Color(this.o.grassBase),
      tip = new THREE.Color(this.o.grassTip);
    const pos: number[] = [],
      uv: number[] = [],
      col: number[] = [],
      nrm: number[] = [],
      idx: number[] = [];
    const heights = [1, 0.8, 0.66];
    for (let k = 0; k < CLUMP; k++) {
      const a = (k / CLUMP) * Math.PI * 2;
      const cos = Math.cos(a),
        sin = Math.sin(a);
      const first = pos.length / 3;
      for (let i = 0; i < 5; i++) {
        const y = shape[i * 2 + 1] * heights[k];
        // Offset from the middle, leaning further out towards the tip.
        const out = 0.045 + shape[i * 2 + 1] * 0.05;
        pos.push(cos * out - sin * shape[i * 2], y, sin * out + cos * shape[i * 2]);
        uv.push(0, y);
        nrm.push(0, 1, 0);
        const c = base.clone().lerp(tip, shape[i * 2 + 1]);
        col.push(c.r, c.g, c.b);
      }
      for (const i of [0, 1, 2, 1, 3, 2, 2, 3, 4]) idx.push(first + i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setIndex(idx);
    return geo;
  }

  private daisies(count: number): void {
    // Five petals round a yellow eye, facing the sky.
    const pos: number[] = [],
      col: number[] = [];
    const tri = (pts: number[][], c: THREE.Color) => {
      for (const p of pts) {
        pos.push(p[0], p[1], p[2]);
        col.push(c.r, c.g, c.b);
      }
    };
    const white = new THREE.Color('#ffffff'),
      eye = new THREE.Color('#ffb400');
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const at = (da: number, r: number, y: number) => [Math.cos(a + da) * r, y, Math.sin(a + da) * r];
      tri([[0, 1, 0], at(0.55, 0.7, 1.03), at(0, 1, 1)], white);
      tri([[0, 1, 0], at(0, 1, 1), at(-0.55, 0.7, 1.03)], white);
      tri([[0, 1.12, 0], at(0.63, 0.3, 1.05), at(-0.63, 0.3, 1.05)], eye);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const tints = ['#ffffff', '#ffffff', '#ffe27a', '#ffb3d1', '#cdb8ff'];
    const items = this.scatter(count, 0.35, (x, y, z, d) => {
      // Daisies come in drifts, not evenly.
      if (noise2(x * 0.35, z * 0.35, 313) < 0.55) return null;
      const r = 0.035 + this.rand() * 0.025;
      return {
        x,
        y,
        z,
        turn: this.rand() * 6.28,
        tiltX: (this.rand() - 0.5) * 0.5,
        sx: r,
        sy: d < FRINGE ? 0.06 : 0.1 + this.rand() * 0.12,
        sz: r,
        color: new THREE.Color(tints[Math.floor(this.rand() * tints.length)]),
      };
    });
    this.tiled(geo, mat, items);
  }

  /** Soft mounds of snow. */
  private drifts(count: number): void {
    const geo = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: '#f3f9ff', roughness: 0.82 });
    const items = this.scatter(count, 0.5, (x, y, z, d) => {
      const r = 0.12 + Math.pow(this.rand(), 2) * (d < 2 ? 0.3 : 0.9);
      return {
        x,
        y: y - 0.03,
        z,
        turn: this.rand() * 6.28,
        tiltX: 0,
        sx: r * (1 + this.rand() * 0.7),
        sy: r * (0.24 + this.rand() * 0.2),
        sz: r,
        color: new THREE.Color().setScalar(0.9 + this.rand() * 0.14),
      };
    });
    this.tiled(geo, mat, items);
  }

  /** Points of light twinkling on the snow. */
  private glints(count: number): void {
    const items = this.scatter(count, 0.2, (x, y, z) => ({
      x,
      y: y + 0.03,
      z,
      turn: this.rand(),
      tiltX: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      color: new THREE.Color('#ffffff'),
    }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        items.flatMap((i) => [i.x, i.y, i.z]),
        3,
      ),
    );
    geo.setAttribute(
      'phase',
      new THREE.Float32BufferAttribute(
        items.map((i) => i.turn),
        1,
      ),
    );
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.time },
      vertexShader: `uniform float uTime; attribute float phase; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vA = pow(max(0.0, sin(uTime * 1.7 + phase * 43.0)), 14.0);
          gl_PointSize = clamp(60.0 / -mv.z, 1.0, 7.0) * (0.4 + vA);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float vA;
        void main(){
          vec2 p = gl_PointCoord - 0.5;
          float star = max(0.0, 1.0 - 2.0 * length(p)) + max(0.0, 0.12 - abs(p.x * p.y) * 8.0) * 2.0;
          gl_FragColor = vec4(vec3(1.6, 1.75, 2.0), star * vA);
        }`,
    });
    const points = new THREE.Points(geo, mat);
    this.group.add(points);
    this.owned.push(geo, mat);
  }

  private sprinkles(count: number): void {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 5, 1);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.45 });
    const tints = ['#ff4f9a', '#ffd23f', '#35c7ff', '#7be05a', '#a066ff', '#ffffff'];
    const items = this.scatter(count, 0.22, (x, y, z) => ({
      x,
      y: y + 0.018,
      z,
      turn: this.rand() * 6.28,
      tiltX: 0,
      sx: 0.065 + this.rand() * 0.04,
      sy: 0.012,
      sz: 0.012,
      color: new THREE.Color(tints[Math.floor(this.rand() * tints.length)]),
    }));
    this.tiled(geo, mat, items);
  }

  /** Piped icing: a swirl that comes to a point. */
  private dollops(count: number): void {
    const profile = [
      [1, 0],
      [0.98, 0.18],
      [0.72, 0.34],
      [0.78, 0.46],
      [0.48, 0.62],
      [0.5, 0.74],
      [0.2, 0.9],
      [0, 1.18],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(profile, 10);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.55 });
    const tints = ['#fff7fb', '#fff7fb', '#ffc4e2', '#c9f1ff', '#fff0b8'];
    const items = this.scatter(count, 0.55, (x, y, z, d) => {
      const r = 0.07 + Math.pow(this.rand(), 2) * (d < 2 ? 0.12 : 0.36);
      return {
        x,
        y: y - 0.01,
        z,
        turn: this.rand() * 6.28,
        tiltX: 0,
        sx: r,
        sy: r * (0.7 + this.rand() * 0.4),
        sz: r,
        color: new THREE.Color(tints[Math.floor(this.rand() * tints.length)]),
      };
    });
    this.tiled(geo, mat, items);
  }

  /** Cogs lying about the factory yard. */
  private cogs(count: number): void {
    const teeth = 9;
    const shape = new THREE.Shape();
    for (let k = 0; k < teeth * 4; k++) {
      const a = (k / (teeth * 4)) * Math.PI * 2;
      const r = k % 4 < 2 ? 1 : 0.74;
      if (k === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    const bore = new THREE.Path();
    bore.absarc(0, 0, 0.3, 0, Math.PI * 2, true);
    shape.holes.push(bore);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 6 });
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.5 });
    const tints = ['#b08540', '#9c622e', '#76787f', '#b99a58'];
    const items = this.scatter(count, 0.5, (x, y, z, d) => {
      const r = 0.1 + Math.pow(this.rand(), 2) * (d < 2 ? 0.18 : 0.6);
      return {
        x,
        y: y + 0.005,
        z,
        turn: this.rand() * 6.28,
        tiltX: (this.rand() - 0.5) * 0.3,
        sx: r,
        sy: 0.04 + r * 0.12,
        sz: r,
        color: new THREE.Color(tints[Math.floor(this.rand() * tints.length)]),
      };
    });
    this.tiled(geo, mat, items);
  }

  private bolts(count: number): void {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 6);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.6 });
    const items = this.scatter(count, 0.22, (x, y, z) => {
      const r = 0.025 + this.rand() * 0.03;
      return {
        x,
        y: y + r * 0.35,
        z,
        turn: this.rand() * 6.28,
        tiltX: this.rand() < 0.3 ? Math.PI / 2 : 0,
        sx: r,
        sy: r * 0.9,
        sz: r,
        color: new THREE.Color(this.rand() < 0.6 ? '#9a9ca3' : '#c28d45'),
      };
    });
    this.tiled(geo, mat, items);
  }

  private pebbles(count: number): void {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    const items = this.scatter(count, 0.3, (x, y, z) => {
      const r = 0.05 + Math.pow(this.rand(), 3) * 0.4;
      return {
        x,
        y: y + r * 0.2,
        z,
        turn: this.rand() * 6.28,
        tiltX: this.rand() * 6.28,
        sx: r,
        sy: r * 0.7,
        sz: r,
        color: new THREE.Color().setHSL(0.69, 0.28, 0.22 + this.rand() * 0.2),
      };
    });
    this.tiled(geo, mat, items);
  }

  /** Glowing shards. */
  private crystals(count: number): void {
    const geo = new THREE.OctahedronGeometry(1, 0);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const tints = ['#62e9ff', '#b07bff', '#ff7ad9'];
    const items = this.scatter(count, 0.6, (x, y, z) => {
      const h = 0.1 + Math.pow(this.rand(), 2) * 0.55;
      return {
        x,
        y: y + h * 0.5,
        z,
        turn: this.rand() * 6.28,
        tiltX: (this.rand() - 0.5) * 0.7,
        sx: h * 0.22,
        sy: h,
        sz: h * 0.22,
        color: new THREE.Color(tints[Math.floor(this.rand() * tints.length)]),
      };
    });
    this.tiled(geo, mat, items, false);
  }

  /** The tidy band round the course, traced from its real outline and faded at the outer edge. */
  private fringe(): void {
    const look = FRINGE_LOOK[this.o.kit];
    if (!look) return;
    const { center, half, groundY, distance } = this.o;
    const step = 0.2;
    const x0 = center.x - half.x - FRINGE - step,
      z0 = center.y - half.y - FRINGE - step;
    const nx = Math.ceil(((half.x + FRINGE + step) * 2) / step) + 1,
      nz = Math.ceil(((half.y + FRINGE + step) * 2) / step) + 1;
    const dist = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) dist[j * nx + i] = distance(x0 + i * step, z0 + j * step);
    const index = new Int32Array(nx * nz).fill(-1);
    const pos: number[] = [],
      col: number[] = [],
      idx: number[] = [];
    const vertex = (i: number, j: number): number => {
      const k = j * nx + i;
      if (index[k] >= 0) return index[k];
      index[k] = pos.length / 3;
      const x = x0 + i * step,
        z = z0 + j * step;
      // A slightly wandering outer edge, so it reads as cut turf rather than a stencil.
      const edge = FRINGE - 0.22 + (noise2(x * 1.7, z * 1.7, 59) - 0.5) * 0.3;
      pos.push(x, groundY + 0.012, z);
      col.push(1, 1, 1, 1 - smoothstep(edge - 0.1, edge + 0.12, dist[k]));
      return index[k];
    };
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const c = [
          dist[j * nx + i],
          dist[j * nx + i + 1],
          dist[(j + 1) * nx + i],
          dist[(j + 1) * nx + i + 1],
        ];
        // Skip what lies under the course, and what is beyond the band.
        if (Math.max(...c) <= 0 || Math.min(...c) > FRINGE) continue;
        const a = vertex(i, j),
          b = vertex(i + 1, j),
          d = vertex(i, j + 1),
          e = vertex(i + 1, j + 1);
        idx.push(a, d, b, b, d, e);
      }
    if (!idx.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: this.o.kit === 'clockwork' ? 0.5 : 0.92,
      metalness: this.o.kit === 'clockwork' ? 0.45 : 0,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const a = new THREE.Color(look.a),
      b = new THREE.Color(look.b);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uA = { value: a };
      shader.uniforms.uB = { value: b };
      shader.uniforms.uStripe = { value: look.stripe };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vAt; uniform vec3 uA; uniform vec3 uB; uniform float uStripe;',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float band = step(0.5, fract((vAt.x + vAt.y) / (uStripe * 2.0)));
          float fine = fract(sin(dot(floor(vAt * 26.0), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= mix(uA, uB, band) * (0.93 + 0.1 * fine);`,
        );
    };
    mat.customProgramCacheKey = () => `fringe-${this.o.kit}`;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'fringe';
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.owned.push(geo, mat);
  }
}
