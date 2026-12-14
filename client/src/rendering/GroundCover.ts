import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { noise2, smoothstep } from './noise';
import { BREEZE } from './worldLight';
import { FIELD_EXTENT, FieldMap, HeightGrid } from './field';
import {
  CULL_AT,
  bladeMaterial,
  bladeTemplate,
  keepAt,
  type BladeLook,
} from './grassBlades';

/**
 * What lies on the ground round a hole. Every planet has its own grass (green, candy floss pink,
 * frosted, brass or faintly glowing violet) with its own things among it: daisies in the meadow,
 * snow drifts and glints in the lagoon, sprinkles and icing in the canyon, cogs and bolts in the
 * factory, pebbles and crystals out in space. Round the course itself runs a narrow mown (or
 * iced, or riveted) fringe.
 *
 * The grass itself is many thin blades, planted in clumps (see grassBlades.ts for how one is drawn).
 * Blades are made in typed arrays, in square tiles: tiles outside the view are never drawn, near
 * tiles draw their blades with more segments, far tiles draw only some of them. Other dense things
 * are instanced in tiles too; sparse things stay in one or a few batches, as splitting them would
 * cost more draw calls than it saves.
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
  /** The ground's patches (shared with the terrain's paint); made here if the caller has none. */
  field?: FieldMap;
  /** Where the ground really is (the terrain mesh's own heights), for blades to stand on. */
  ground?: HeightGrid;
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
const EXTENT = FIELD_EXTENT;
/** Width of the fringe round the course. */
export const FRINGE = 0.62;
/** No blade roots closer than this to the course (m). */
const CLEAR = 0.12;

interface Grass extends BladeLook {
  /** Share of the full planting this world grows. */
  density: number;
}

const grassKind = (
  palette: [string, string, string, string, string, string, string, string],
  rest: Omit<BladeLook, 'root' | 'mid' | 'tip' | 'rootB' | 'midB' | 'tipB' | 'meanA' | 'meanB'> & {
    density: number;
  },
): Grass => ({
  root: palette[0],
  mid: palette[1],
  tip: palette[2],
  rootB: palette[3],
  midB: palette[4],
  tipB: palette[5],
  meanA: palette[6],
  meanB: palette[7],
  ...rest,
});

/**
 * Per world: dark cool root, rich middle, warm bright tip (lush), the same three for the dry
 * patches, and the average colour seen from afar. Heights and widths are in metres.
 */
const GRASS: Record<Kit, Grass> = {
  meadow: grassKind(
    ['#1d4a22', '#3f9c33', '#a6d455', '#4d5a1e', '#8ea83c', '#d2cf6a', '#3f8a34', '#7f9a3a'],
    { height: 0.42, width: 0.03, glow: 0, glowColor: '#000000', sparkle: 0, glowThrough: 0.9, density: 1 },
  ),
  candy: grassKind(
    ['#c8408a', '#ff8fc6', '#fff3fa', '#46a89a', '#8fe8cf', '#f4fff9', '#e87db4', '#8fd8c8'],
    { height: 0.3, width: 0.026, glow: 0, glowColor: '#000000', sparkle: 0.5, glowThrough: 0.7, density: 0.8 },
  ),
  frozen: grassKind(
    ['#1f4468', '#6a9bc0', '#f2faff', '#4a6a88', '#a8c4dc', '#ffffff', '#9ab8d4', '#c8dcee'],
    { height: 0.2, width: 0.02, glow: 0, glowColor: '#000000', sparkle: 0.35, glowThrough: 0.8, density: 0.55 },
  ),
  clockwork: grassKind(
    ['#33260f', '#a07f34', '#f2d890', '#4a3414', '#c8a24a', '#f8e4a8', '#7a6030', '#a88a46'],
    { height: 0.5, width: 0.018, glow: 0, glowColor: '#000000', sparkle: 0, glowThrough: 0.8, density: 0.5 },
  ),
  space: grassKind(
    ['#140a34', '#5a30c0', '#c8a0ff', '#10214a', '#2a62c8', '#8ae0ff', '#3a2a78', '#2a4a88'],
    { height: 0.38, width: 0.022, glow: 0.7, glowColor: '#6ff0ff', sparkle: 0, glowThrough: 0.5, density: 0.7 },
  ),
  sakura: grassKind(
    ['#1f4a26', '#4c9a40', '#a4cf6a', '#465a24', '#7fa648', '#c6cf7a', '#4a8a3e', '#789a48'],
    { height: 0.27, width: 0.026, glow: 0, glowColor: '#000000', sparkle: 0, glowThrough: 0.9, density: 1 },
  ),
  lagoon: grassKind(
    ['#27381a', '#6a9a3a', '#ece28c', '#4a4a20', '#b8a850', '#f4eab0', '#8a9a5a', '#c8b872'],
    { height: 0.5, width: 0.018, glow: 0, glowColor: '#000000', sparkle: 0, glowThrough: 0.9, density: 0.3 },
  ),
  temple: grassKind(
    ['#1e4428', '#4a8a46', '#a6cc7c', '#3c4c2a', '#7a9a54', '#c4cc88', '#45803f', '#748f52'],
    { height: 0.26, width: 0.024, glow: 0, glowColor: '#000000', sparkle: 0, glowThrough: 0.8, density: 0.9 },
  ),
};

/** The grass's average colours, lush and dry, as the ground under and beyond it should show. */
export function grassMean(kit: Kit): [THREE.Color, THREE.Color] {
  return [new THREE.Color(GRASS[kit].meanA), new THREE.Color(GRASS[kit].meanB)];
}

interface Tile {
  /** Its corner (x, z), the middle height of its blades and how many there are. */
  x0: number;
  z0: number;
  my: number;
  n: number;
  /** One mesh per level of detail, sharing the same instance buffers. */
  meshes: THREE.Mesh[];
  geos: THREE.InstancedBufferGeometry[];
}

/** A tile's plantings: blades' roots (x, y, z), shape bytes and clump bytes. */
interface Planting {
  n: number;
  base: Float32Array;
  a: Uint8Array;
  b: Uint8Array;
  ymin: number;
  ymax: number;
}

/** A small, fast, seedable generator (the blades are made in the hundreds of thousands). */
function xorshift(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const v2 = new THREE.Vector2();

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
  readonly field: FieldMap;
  private readonly ownsField: boolean;
  private readonly tiles: Tile[] = [];
  private readonly res = { value: 1080 };

  constructor(private readonly o: GroundCoverOpts) {
    this.group.name = 'cover';
    this.seed = ((o.seed + 101) % 2147483646) + 1;
    this.ownsField = !o.field;
    const T1 = performance.now(); this.field = o.field ?? new FieldMap(o.center, o.half, o.kit, o.seed); console.warn("field ms", Math.round(performance.now() - T1));
    const f = o.amount / 40000;
    const n = (full: number) => Math.round(full * f);
    const T0 = performance.now(); this.grass(f, GRASS[o.kit]); console.warn("grass ms", Math.round(performance.now() - T0));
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
    if (this.ownsField) this.field.dispose();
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
   * Plants one tile: a jittered grid of clumps (so they spread evenly, like real turf), thinned by
   * distance from the course and by the ground's patches. Each clump gets a facing, a height, a
   * tint and a few blades; blades in one clump share them and differ a little.
   */
  private plant(
    tx: number,
    tz: number,
    cell: number,
    kind: Grass,
    ground: HeightGrid,
    scratch: { base: Float32Array; a: Uint8Array; b: Uint8Array; order: Uint32Array },
  ): Planting | null {
    const { distance } = this.o;
    const rnd = xorshift(Math.imul(tx + 1013, 73856093) ^ Math.imul(tz - 3331, 19349663) ^ Math.imul(this.o.seed + 7, 83492791));
    const x0 = tx * TILE,
      z0 = tz * TILE;
    const nc = Math.max(1, Math.round(TILE / cell));
    const c = TILE / nc;
    const cells = nc * nc;
    const { base, a, b, order } = scratch;
    for (let i = 0; i < cells; i++) order[i] = i;
    for (let i = cells - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      const t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    const wind = Math.atan2(BREEZE.y, BREEZE.x);
    const fld = new Float32Array(4);
    // Where the clump is wide and blades few, make the blades wider so the field still looks full.
    const widen = Math.pow(c / 0.15, 0.55);
    let n = 0,
      ymin = Infinity,
      ymax = -Infinity;
    for (let q = 0; q < cells; q++) {
      const ci = order[q];
      const px = x0 + ((ci % nc) + rnd()) * c;
      const pz = z0 + (((ci / nc) | 0) + rnd()) * c;
      const d = distance(px, pz);
      if (d < CLEAR + 0.02 || d > EXTENT) continue;
      this.field.read(px, pz, fld);
      // Thinner beside the rails (mown), thinning out far from the course.
      let p = kind.density * (0.3 + 0.7 * fld[3]) * (d < FRINGE ? 0.75 : 1);
      if (d > 9) p *= 1 - 0.65 * smoothstep(9, EXTENT, d);
      if (rnd() > p) continue;
      // Clump: facing, height, tint, shade, curl and how many blades.
      const mow = smoothstep(0.5, 3.2, d);
      const hClump = (0.17 + 0.83 * mow) * (0.6 + 0.4 * rnd());
      let yaw = wind + (rnd() - 0.5) * 2.4;
      if (d < 1) {
        // Beside the rails the blades lean away from them.
        const e = 0.1;
        const gx = distance(px + e, pz) - distance(px - e, pz),
          gz = distance(px, pz + e) - distance(px, pz - e);
        const w = 1 - smoothstep(0.25, 1, d);
        yaw = Math.atan2(Math.sin(yaw) * (1 - w) + gz * w, Math.cos(yaw) * (1 - w) + gx * w);
      }
      const tint = rnd(),
        shade = rnd(),
        curl = 0.25 + 0.6 * rnd();
      const k = 4 + ((rnd() * 5) | 0) + (c > 0.2 ? 2 : 0);
      // (The ground is smooth over a clump, and only a clump beside the course needs each blade checked.)
      const gy = ground.at(px, pz) - 0.012;
      const near = d < 0.6;
      for (let m = 0; m < k; m++) {
        const r = Math.sqrt(rnd()) * c * 0.42,
          ang = rnd() * 6.2831853;
        const bx = px + Math.cos(ang) * r,
          bz = pz + Math.sin(ang) * r;
        if (near && distance(bx, bz) < CLEAR) continue;
        const y = gy;
        const i3 = n * 3,
          i4 = n * 4;
        base[i3] = bx;
        base[i3 + 1] = y;
        base[i3 + 2] = bz;
        const ym = yaw + (rnd() - 0.5) * 0.9;
        a[i4] = ((ym / 6.2831853 + 8) % 1) * 255;
        a[i4 + 1] = Math.min(255, hClump * (0.72 + 0.5 * rnd()) * 255);
        a[i4 + 2] = (0.6 + 0.4 * rnd()) * widen * 255;
        a[i4 + 3] = Math.min(255, (curl + (rnd() - 0.5) * 0.3) * 255);
        b[i4] = Math.min(255, Math.max(0, (tint + (rnd() - 0.5) * 0.12) * 255));
        b[i4 + 1] = Math.min(255, Math.max(0, (shade + (rnd() - 0.5) * 0.2) * 255));
        b[i4 + 3] = rnd() * 255;
        if (y < ymin) ymin = y;
        if (y > ymax) ymax = y;
        n++;
      }
    }
    if (!n) return null;
    // Blades come out clump by clump in random order, so any first part of them is an even sample.
    for (let i = 0; i < n; i++) b[i * 4 + 2] = Math.min(255, (i / n) * 255);
    return {
      n,
      base: base.slice(0, n * 3),
      a: a.slice(0, n * 4),
      b: b.slice(0, n * 4),
      ymin,
      ymax,
    };
  }

  /**
   * The grass: tiles of blades (see grassBlades.ts). `f` is the quality tier's share of full detail
   * (1 = High): lower tiers plant fewer, wider clumps and use fewer segments per blade.
   */
  private grass(f: number, kind: Grass): void {
    if (f <= 0) return;
    const { center, half, distance, heightAt } = this.o;
    const reach = Math.max(half.x, half.y) + EXTENT + 2;
    const min = new THREE.Vector2(center.x - reach, center.y - reach);
    const max = new THREE.Vector2(center.x + reach, center.y + reach);
    const ground = this.o.ground ?? HeightGrid.sample(min, max, 1, heightAt);
    const mat = bladeMaterial({
      look: kind,
      field: this.field,
      cover: new THREE.Vector4(center.x, center.y, half.x, half.y),
      edge: new THREE.Vector2(EXTENT - 8, EXTENT - 0.5),
      wind: this.o.wind ?? [0, 0],
      time: this.time,
      res: this.res,
    });
    const segs = f >= 2.5 ? 7 : f >= 1.5 ? 6 : f >= 0.9 ? 5 : 4;
    const lods = [bladeTemplate(segs), bladeTemplate(3), bladeTemplate(2)];
    this.owned.push(mat, ...lods);
    // Clump spacing: tighter at higher tiers.
    const cell = 0.15 / Math.sqrt(Math.min(1, Math.max(0.1, f / 3)));
    const maxCells = Math.pow(Math.ceil(TILE / cell) + 1, 2);
    const cap = maxCells * 10;
    const scratch = {
      base: new Float32Array(cap * 3),
      a: new Uint8Array(cap * 4),
      b: new Uint8Array(cap * 4),
      order: new Uint32Array(maxCells),
    };
    const i0 = Math.floor((center.x - half.x - EXTENT) / TILE),
      i1 = Math.floor((center.x + half.x + EXTENT) / TILE);
    const j0 = Math.floor((center.y - half.y - EXTENT) / TILE),
      j1 = Math.floor((center.y + half.y + EXTENT) / TILE);
    for (let tz = j0; tz <= j1; tz++)
      for (let tx = i0; tx <= i1; tx++) {
        // How close to the course the tile comes (sampled; the tile may lie wholly under it).
        let dMin = Infinity;
        for (let k = 0; k < 49; k++)
          dMin = Math.min(dMin, distance(tx * TILE + (k % 7) * (TILE / 6), tz * TILE + Math.floor(k / 7) * (TILE / 6)));
        if (dMin > EXTENT) continue;
        const pl = this.plant(tx, tz, dMin > 8 ? cell * 1.7 : cell, kind, ground, scratch);
        if (pl) this.addTile(tx, tz, pl, lods, mat, kind);
      }
    // A speck of a mesh drawn first each frame: it is how the tiles learn where the camera is.
    const sentinel = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)),
      new THREE.ShaderMaterial({
        vertexShader: 'void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
        fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
      }),
    );
    sentinel.frustumCulled = false;
    sentinel.renderOrder = -1000;
    sentinel.onBeforeRender = (renderer, _scene, camera) => this.watch(renderer, camera);
    this.group.add(sentinel);
    this.owned.push(sentinel.geometry, sentinel.material as THREE.Material);
  }

  private addTile(
    tx: number,
    tz: number,
    pl: Planting,
    lods: THREE.BufferGeometry[],
    mat: THREE.Material,
    kind: Grass,
  ): void {
    const base = new THREE.InstancedBufferAttribute(pl.base, 3);
    const a = new THREE.InstancedBufferAttribute(pl.a, 4, true);
    const b = new THREE.InstancedBufferAttribute(pl.b, 4, true);
    const mx = (tx + 0.5) * TILE,
      mz = (tz + 0.5) * TILE;
    const my = (pl.ymin + pl.ymax) / 2;
    const radius = Math.hypot(TILE / 2, TILE / 2, (pl.ymax - pl.ymin) / 2 + kind.height * 1.3) + 0.5;
    const tile: Tile = { x0: tx * TILE, z0: tz * TILE, my, n: pl.n, meshes: [], geos: [] };
    for (const [li, template] of lods.entries()) {
      const g = new THREE.InstancedBufferGeometry();
      g.index = template.index;
      g.setAttribute('position', template.getAttribute('position'));
      g.setAttribute('aBase', base);
      g.setAttribute('aA', a);
      g.setAttribute('aB', b);
      g.instanceCount = pl.n;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(mx, my, mz), radius);
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      mesh.visible = li === 0;
      mesh.name = `grass:${tx},${tz}:${li}`;
      this.group.add(mesh);
      tile.meshes.push(mesh);
      tile.geos.push(g);
      this.owned.push(g);
    }
    this.tiles.push(tile);
  }

  /**
   * Each frame, from the camera: which level of detail every tile draws and how many of its blades
   * (the shader drops the rest anyway; this just spares it the work).
   */
  private watch(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const rt = renderer.getRenderTarget();
    this.res.value = rt ? rt.height : renderer.getDrawingBufferSize(v2).y;
    const c = camera.matrixWorld.elements;
    const cx = c[12],
      cy = c[13],
      cz = c[14];
    for (const t of this.tiles) {
      const dx = Math.max(t.x0 - cx, 0, cx - (t.x0 + TILE)),
        dz = Math.max(t.z0 - cz, 0, cz - (t.z0 + TILE));
      const dist = Math.hypot(dx, dz, Math.max(0, cy - t.my - 0.4));
      const level = dist < 16 ? 0 : dist < 32 ? 1 : 2;
      const count = dist > CULL_AT ? 0 : Math.ceil(t.n * keepAt(dist)) + 1;
      for (let i = 0; i < 3; i++) {
        t.meshes[i].visible = i === level && count > 0;
        t.geos[i].instanceCount = Math.min(t.n, count);
      }
    }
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
