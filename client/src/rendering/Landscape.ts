import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { fbm, noise2, ridged, smoothstep } from './noise';
import { natureActive, rockMaterial, rockModels } from './nature';
import { GroundCover, grassMean } from './GroundCover';
import { FieldMap, HeightGrid } from './field';
import type { Vista } from './vistas';

type Kit = Theme['decorKit'];

/** Per-world terrain palette: low grass, high grass, dirt, rock, peak. */
const PALETTE: Record<
  Kit,
  {
    g1: string;
    g2: string;
    dirt: string;
    rock: string;
    rock2: string;
    peak: string;
    grassBase: string;
    grassTip: string;
  }
> = {
  meadow: {
    g1: '#4f9e3f',
    g2: '#76c257',
    dirt: '#8a6a48',
    rock: '#8a7f75',
    rock2: '#a89c8e',
    peak: '#eef3f8',
    grassBase: '#3f8a35',
    grassTip: '#a6dd6a',
  },
  candy: {
    g1: '#ff9ccb',
    g2: '#ffc2e0',
    dirt: '#d98bb5',
    rock: '#b07ccf',
    rock2: '#cfa3e6',
    peak: '#fff4fb',
    grassBase: '#ff7fb8',
    grassTip: '#ffe0f0',
  },
  frozen: {
    g1: '#dbe8f2',
    g2: '#eef5fb',
    dirt: '#b9c9d6',
    rock: '#6f8296',
    rock2: '#8fa2b5',
    peak: '#ffffff',
    grassBase: '#5f84ab',
    grassTip: '#f2f8fc',
  },
  clockwork: {
    g1: '#7a6553',
    g2: '#8c7561',
    dirt: '#5e4b3d',
    rock: '#55473d',
    rock2: '#6e5c4f',
    peak: '#a07b5c',
    grassBase: '#8a6c30',
    grassTip: '#e6c06a',
  },
  space: {
    g1: '#2f2a50',
    g2: '#3b3560',
    dirt: '#2a2645',
    rock: '#4a4470',
    rock2: '#5b5488',
    peak: '#7d74c4',
    grassBase: '#4a3f7a',
    grassTip: '#9f8cff',
  },
  sakura: {
    g1: '#5c8a3f',
    g2: '#8fb358',
    dirt: '#8a6d55',
    rock: '#77727a',
    rock2: '#a09aa2',
    peak: '#f7f4fb',
    grassBase: '#47753a',
    grassTip: '#c0d878',
  },
  lagoon: {
    g1: '#ecd8a8',
    g2: '#f8eac8',
    dirt: '#cfae78',
    rock: '#68745a',
    rock2: '#8f9a72',
    peak: '#5c9a4c',
    grassBase: '#3c8a42',
    grassTip: '#b9e36c',
  },
  temple: {
    g1: '#6f9a58',
    g2: '#9cbc78',
    dirt: '#a08f74',
    rock: '#a3977f',
    rock2: '#c9bda4',
    peak: '#eee6d4',
    grassBase: '#4f7f42',
    grassTip: '#c6da84',
  },
};

/** GLSL run on the terrain colour; `p` is the spot on the ground, `near` fades it with distance. */
const GROUND_PAINT: Record<Kit, string> = {
  // Clumps of darker and sunnier turf.
  meadow: `diffuseColor.rgb *= 1.0 + near * (gNoise(p * 0.9) - 0.5) * 0.28 + near * (gNoise(p * 7.0) - 0.5) * 0.14;`,
  // Wind-packed snow with soft blue hollows.
  frozen: `float drift = smoothstep(0.35, 0.75, gNoise(vec2(p.x * 0.55 + gNoise(p * 0.2) * 3.0, p.y * 1.5)));
    diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.8, 0.88, 1.04), vec3(1.07), drift), near);`,
  // Marbled icing.
  candy: `float swirl = sin(p.x * 1.4 + gNoise(p * 0.6) * 7.0) * sin(p.y * 1.1 + gNoise(p * 0.5 + 9.0) * 7.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.9, 0.95), near * smoothstep(0.1, 0.45, swirl) * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.42, 0.68), near * smoothstep(0.35, 0.8, -swirl) * 0.45);`,
  // Riveted floor plates, scuffed and oily.
  clockwork: `vec2 plate = p / 1.7; plate.x += step(1.0, mod(plate.y, 2.0)) * 0.5;
    vec2 f = fract(plate), id = floor(plate);
    float seam = 1.0 - smoothstep(0.0, 0.035, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    float rivet = 1.0 - smoothstep(0.025, 0.04, length(abs(f - 0.5) - 0.41));
    vec3 steel = vec3(0.25, 0.19, 0.15) * (0.8 + 0.45 * gHash(id)) * (0.85 + 0.3 * gNoise(p * 3.0));
    steel = mix(steel, vec3(0.06, 0.045, 0.035), seam);
    steel = mix(steel, vec3(0.62, 0.44, 0.22), rivet);
    diffuseColor.rgb = mix(diffuseColor.rgb, steel, near);`,
  // Moon dust with the odd pale fleck.
  space: `diffuseColor.rgb *= 1.0 + near * ((gNoise(p * 1.3) - 0.5) * 0.4 + (gNoise(p * 9.0) - 0.5) * 0.3);
    diffuseColor.rgb += near * step(0.985, gHash(floor(p * 9.0))) * 0.12;`,
  // Mossy turf with fallen petals drifted into the hollows.
  sakura: `diffuseColor.rgb *= 1.0 + near * (gNoise(p * 0.9) - 0.5) * 0.28 + near * (gNoise(p * 7.0) - 0.5) * 0.14;
    float bed = smoothstep(0.46, 0.78, gNoise(p * 0.55 + 4.0));
    float petals = 0.0;
    for (int k = 0; k < 2; k++) {
      vec2 q = p * (k == 0 ? 13.0 : 19.0) + float(k) * 7.3;
      vec2 c = floor(q);
      float r = gHash(c);
      vec2 f = fract(q) - 0.5 - (vec2(gHash(c + 7.1), gHash(c + 3.7)) - 0.5) * 0.5;
      float a = r * 40.0;
      f = vec2(f.x * cos(a) - f.y * sin(a), (f.x * sin(a) + f.y * cos(a)) * 1.6);
      // (Petals smaller than a pixel would glitter: they thin out into the bed's even tint.)
      float px = length(fwidth(q));
      float seen = 1.0 - smoothstep(0.08, 0.3, px);
      petals = max(petals, seen * smoothstep(0.33 + px * 0.6, 0.25 - px * 0.6, length(f)) * step(1.0 - bed * 0.75 - 0.04, r));
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.5, 0.62), max(near * petals * 0.85, bed * 0.1));`,
  // Rippled beach sand.
  lagoon: `float ripple = sin(p.x * 9.0 + gNoise(p * 0.8) * 9.0 + p.y * 3.0);
    diffuseColor.rgb *= 1.0 + near * (ripple * 0.035 + (gNoise(p * 14.0) - 0.5) * 0.08);`,
  // Old paving showing through the moss.
  temple: `vec2 slab = p / 1.3; slab.x += step(1.0, mod(slab.y, 2.0)) * 0.5;
    vec2 sf = fract(slab);
    float joint = 1.0 - smoothstep(0.0, 0.06, min(min(sf.x, 1.0 - sf.x), min(sf.y, 1.0 - sf.y)));
    float paved = smoothstep(0.48, 0.62, gNoise(p * 0.35 + 2.0));
    vec3 flag = vec3(0.6, 0.53, 0.42) * (0.82 + 0.3 * gHash(floor(slab))) * (1.0 - 0.5 * joint);
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + near * (gNoise(p * 2.0) - 0.5) * 0.3), flag, near * paved * 0.85);`,
};

export interface LandscapeOpts {
  center: THREE.Vector2;
  /** Half extents of the course footprint. */
  half: THREE.Vector2;
  groundY: number;
  kit: Kit;
  seed: number;
  /** True if (x, z) is within `margin` of the course footprint. */
  keepOut: (x: number, z: number, margin: number) => boolean;
  /** Metres from (x, z) to the course (0 = on it). */
  distance: (x: number, z: number) => number;
  /** Ground detail budget, in grass blades (0 = none). */
  grass: number;
  /** Gale holes: push on the ball [x, z]; the grass leans the same way. */
  wind?: readonly [number, number];
  /** Horizon haze colours for the distant mountain layers (omit to leave them out, e.g. in thick fog). */
  haze?: { fog: string; sky: string };
  /** The world's own surroundings: they decide the lie of the land and what else is drawn. */
  vista?: Vista;
}

/** Deterministic 0..1 value for a hole seed and a slot (per-hole variety in the scenery). */
const vary = (seed: number, slot: number): number =>
  noise2(seed * 0.731 + slot * 12.9898, slot * 4.1414 + 0.5, 911);

/**
 * Crater field: scattered bowls with raised rims (space). One candidate crater per grid cell,
 * so the cost per sample is constant however many craters there are.
 */
function craters(x: number, z: number, seed: number): number {
  const cell = 30;
  const cx = Math.floor(x / cell),
    cz = Math.floor(z / cell);
  let h = 0;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const gx = cx + i,
        gz = cz + j;
      if (noise2(gx * 7.31, gz * 3.17, seed) < 0.45) continue; // roughly half the cells are empty
      const r = 5 + noise2(gx * 1.93, gz * 5.71, seed + 1) * 9;
      const ox = (gx + 0.2 + 0.6 * noise2(gx * 9.1, gz * 2.3, seed + 2)) * cell;
      const oz = (gz + 0.2 + 0.6 * noise2(gx * 4.7, gz * 8.9, seed + 3)) * cell;
      const q = Math.hypot(x - ox, z - oz) / r;
      if (q > 1.8) continue;
      const bowl = q < 1 ? -r * 0.34 * (1 - q * q) : 0;
      const rim = r * 0.2 * Math.exp(-(((q - 1) / 0.22) ** 2));
      h += bowl + rim;
    }
  return h;
}

/** Wind-blown dunes: long asymmetric crests that wander with the noise. */
function dunes(x: number, z: number, seed: number, angle: number): number {
  const u = x * Math.cos(angle) + z * Math.sin(angle);
  const wobble = fbm(x * 0.02, z * 0.02, 2, seed) * 9;
  const k = (u * 0.085 + wobble) % (Math.PI * 2);
  const s = Math.sin(k);
  // Gentle windward slope, sharper lee side.
  return (s > 0 ? s : s * 0.35) * 0.5 + 0.18;
}

/** Stepped shelves (glacier terraces, mesa tiers): flat treads with steep risers between. */
function shelves(h: number, step: number): number {
  const t = h / step;
  const f = t - Math.floor(t);
  return (Math.floor(t) + smoothstep(0.72, 0.98, f)) * step;
}

/**
 * Terrain + rock spires + grass field around a hole. Flat near the course, rolling hills
 * further out, and ridged cliffs/mountains on the horizon (aerial haze comes from fog).
 */
export class Landscape {
  readonly group = new THREE.Group();
  private readonly owned: { dispose(): void }[] = [];
  private cover: GroundCover | null = null;
  /** The ground's patches (dry, lush, drifts), shared by the grass and the terrain's paint. */
  private field: FieldMap | null = null;
  /** The terrain mesh's own heights, for blades to stand on (null without a mesh). */
  private ground: HeightGrid | null = null;

  /** Per-hole character: how strong each landform is and which way ridges and dunes run. */
  private readonly style: {
    swell: number;
    feature: number;
    ridge: number;
    angle: number;
    tint: number;
    light: number;
  };

  /** Stylised look (smooth painted terrain, model cliffs, hazier distance) on the model tiers. */
  private readonly stylized = natureActive();

  constructor(private readonly o: LandscapeOpts) {
    this.group.name = 'landscape';
    const s = o.seed;
    this.style = {
      swell: 0.6 + vary(s, 1) * 0.9,
      feature: 0.55 + vary(s, 2) * 0.95,
      ridge: 0.5 + vary(s, 3) * 1.0,
      angle: vary(s, 4) * Math.PI * 2,
      tint: (vary(s, 5) - 0.5) * 0.07,
      light: (vary(s, 6) - 0.5) * 0.09,
    };
    if (o.grass > 0) this.field = new FieldMap(o.center, o.half, o.kit, o.seed);
    if (o.vista?.terrain !== false) this.buildTerrain();
    if (!o.vista || o.vista.backdrop) {
      if (o.haze) this.buildBackdrop(o.haze);
      this.buildRocks();
    }
    if (o.grass > 0) this.buildCover();
  }

  /** Grass, snow, sprinkles, cogs or pebbles: what lies on this planet's ground. */
  private buildCover(): void {
    const P = PALETTE[this.o.kit];
    this.cover = new GroundCover({
      kit: this.o.kit,
      center: this.o.center,
      half: this.o.half,
      groundY: this.o.groundY,
      seed: this.o.seed,
      amount: this.o.grass,
      distance: this.o.distance,
      heightAt: this.heightAt,
      grassBase: P.grassBase,
      grassTip: P.grassTip,
      wind: this.o.wind,
      field: this.field ?? undefined,
      ground: this.ground ?? undefined,
      grows: this.o.vista?.grows,
    });
    this.group.add(this.cover.group);
  }

  /** Paints each planet's bare ground in its own way (shader detail on top of vertex colours). */
  private paintGround(mat: THREE.MeshStandardMaterial): void {
    const { kit, center, half, groundY } = this.o;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uMid = { value: center };
      shader.uniforms.uHalf = { value: half };
      shader.uniforms.uGround = { value: groundY };
      const [meanA, meanB] = grassMean(kit);
      shader.uniforms.uField = { value: this.field?.texture ?? null };
      shader.uniforms.uFieldRect = { value: this.field?.rect ?? new THREE.Vector4() };
      shader.uniforms.uMeanA = { value: meanA };
      shader.uniforms.uMeanB = { value: meanB };
      shader.uniforms.uUnder = { value: this.field ? 1 : 0 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vAt; uniform vec2 uMid; uniform vec2 uHalf; uniform float uGround;
          uniform sampler2D uField; uniform vec4 uFieldRect; uniform vec3 uMeanA; uniform vec3 uMeanB; uniform float uUnder;
          float gHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float gNoise(vec2 p){
            vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x),
                       mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Fades out up the hills and into the distance, where it would only shimmer.
          float near = (1.0 - smoothstep(0.4, 2.0, abs(vAt.y - uGround)))
            * (1.0 - smoothstep(14.0, 34.0, length(max(abs(vAt.xz - uMid) - uHalf, 0.0))));
          vec2 p = vAt.xz;
          // Under the grass the ground wears the grass's own average colour, patch by patch, and keeps
          // it well beyond the blades: the field melts into the land instead of ending at a line.
          if (uUnder > 0.5) {
            vec4 fld = texture2D(uField, (p - uFieldRect.xy) * uFieldRect.zw);
            vec3 under = mix(uMeanA, uMeanB, fld.r) * mix(0.9, 1.1, fld.g);
            float rd = length(max(abs(p - uMid) - uHalf, 0.0));
            float level = 1.0 - smoothstep(0.5, 3.0, abs(vAt.y - uGround));
            diffuseColor.rgb = mix(diffuseColor.rgb, under, (1.0 - smoothstep(16.0, 60.0, rd)) * mix(0.5, 1.0, level));
          }
          ${GROUND_PAINT[kit]}`,
        );
    };
    mat.customProgramCacheKey = () => `ground-${kit}`;
  }

  /** Distance (XZ) from the course footprint rectangle. */
  private distToCourse(x: number, z: number): number {
    const dx = Math.max(0, Math.abs(x - this.o.center.x) - this.o.half.x);
    const dz = Math.max(0, Math.abs(z - this.o.center.y) - this.o.half.y);
    return Math.hypot(dx, dz);
  }

  heightAt = (x: number, z: number): number => {
    if (this.o.vista?.heightAt) return this.o.vista.heightAt(x, z);
    const d = this.distToCourse(x, z);
    const s = this.o.seed;
    const space = this.o.kit === 'space';
    const hills = (fbm(x * 0.045, z * 0.045, 4, s) - 0.42) * 7 * smoothstep(5, 26, d);
    const mount = ridged(x * 0.011, z * 0.011, 5, s + 9) * (space ? 18 : 52) * smoothstep(34, 95, d);
    const cliffs = Math.max(0, ridged(x * 0.035, z * 0.035, 3, s + 3) - 0.55) * 26 * smoothstep(18, 40, d);
    let h = hills + mount + cliffs;
    // Everything below only starts well clear of the course, so the scenery frames the hole
    // without ever rising into the playable area or between the camera and the ball.
    const mid = smoothstep(16, 46, d);
    if (mid > 0) {
      const st = this.style;
      // A long ridge crossing the view somewhere beyond the course (direction varies per hole).
      const ax = Math.cos(st.angle),
        az = Math.sin(st.angle);
      const across = (x - this.o.center.x) * -az + (z - this.o.center.y) * ax;
      const offset = across - (48 + Math.max(this.o.half.x, this.o.half.y)) * (vary(s, 7) > 0.5 ? 1 : -1);
      const spine = Math.exp(-((offset / 16) ** 2)) * (0.55 + 0.45 * fbm(x * 0.03, z * 0.03, 3, s + 61));
      const swell = (fbm(x * 0.016, z * 0.016, 3, s + 21) - 0.42) * 22 * st.swell;
      switch (this.o.kit) {
        case 'meadow':
          // Rolling downs and one grassy ridge.
          h += (swell + spine * 15 * st.ridge) * mid;
          break;
        case 'candy': {
          // Gumdrop mounds (smooth domes) and soft sugar dunes.
          const drop = Math.pow(noise2(x * 0.045, z * 0.045, s + 31), 3) * 34 * st.feature;
          h += (swell * 0.5 + drop + dunes(x, z, s + 33, st.angle) * 4 * st.ridge) * mid;
          break;
        }
        case 'frozen': {
          // Glacier shelves: stepped ice terraces with sheer faces, and a knife-edge ridge.
          const ice = (fbm(x * 0.02, z * 0.02, 3, s + 41) - 0.3) * 30 * st.feature;
          h += (shelves(Math.max(0, ice), 5.5) + spine * 20 * st.ridge + swell * 0.35) * mid;
          break;
        }
        case 'clockwork': {
          // Mesa country: flat-topped tiers above a dune floor.
          const m = fbm(x * 0.019, z * 0.019, 3, s + 51);
          const mesa = (smoothstep(0.5, 0.56, m) * 11 + smoothstep(0.62, 0.67, m) * 9) * st.feature;
          h += (mesa + dunes(x, z, s + 53, st.angle) * 3.2 * st.ridge + swell * 0.3) * mid;
          break;
        }
        case 'space':
          // Regolith dunes and a crater rim ridge; the crater bowls come below.
          h += (dunes(x, z, s + 71, st.angle) * 2.6 * st.ridge + spine * 12 * st.ridge + swell * 0.4) * mid;
          break;
      }
    }
    if (space) h += craters(x, z, s + 5) * (0.7 + 0.5 * this.style.feature) * smoothstep(8, 20, d);
    return this.o.groundY + h;
  };

  private buildTerrain(): void {
    const { center, half, kit } = this.o;
    const size = Math.max(half.x, half.y) * 2 + 240;
    const seg = 200;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const heights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + center.x,
        z = pos.getZ(i) + center.y;
      heights[i] = this.heightAt(x, z);
      pos.setXYZ(i, x, heights[i], z);
    }
    // (Vertices run row by row from the corner, one step apart.)
    this.ground = new HeightGrid(center.x - size / 2, center.y - size / 2, size / seg, seg + 1, seg + 1, heights);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const P = PALETTE[kit];
    // Each hole shifts the sector's palette a little, so two holes on one planet don't look alike.
    const shade = (hex: string) => new THREE.Color(hex).offsetHSL(this.style.tint, 0, this.style.light);
    const c = {
      g1: shade(P.g1),
      g2: shade(P.g2),
      dirt: shade(P.dirt),
      rock: shade(P.rock),
      rock2: shade(P.rock2),
      peak: new THREE.Color(P.peak),
    };
    // Rock strata: faint horizontal bands on steep faces (cliffs, mesa walls, crater rims).
    const strata = kit === 'clockwork' || kit === 'frozen' || kit === 'space' ? 0.16 : 0.08;
    const col = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    const rockTmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i) - this.o.groundY,
        z = pos.getZ(i);
      const steep = 1 - nrm.getY(i);
      const n = noise2(x * 0.15, z * 0.15, 7);
      tmp.copy(c.g1).lerp(c.g2, fbm(x * 0.08, z * 0.08, 3, 2));
      tmp.lerp(c.dirt, smoothstep(0.25, 0.4, steep) * 0.6);
      rockTmp.copy(c.rock).lerp(c.rock2, n);
      tmp.lerp(rockTmp, smoothstep(0.33, 0.5, steep + y * 0.006));
      tmp.lerp(c.peak, smoothstep(30, 42, y + n * 6) * (1 - smoothstep(0.55, 0.75, steep)));
      const band = Math.floor((y + n * 1.5) / 2.4) % 2 === 0 ? 1 : 1 - strata;
      tmp.multiplyScalar(1 - (1 - band) * smoothstep(0.3, 0.55, steep));
      col.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      flatShading: !this.stylized,
    });
    this.paintGround(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    this.group.add(mesh);
    this.owned.push(geo, mat);
  }

  /**
   * Two rings of far-off mountains beyond the terrain's edge, each hazier than the last, for a
   * sense of depth. They are plain unlit silhouettes (two small meshes, two draw calls), so they
   * cost next to nothing even on low-end machines.
   */
  private buildBackdrop(haze: { fog: string; sky: string }): void {
    const { center, half, kit, seed } = this.o;
    const P = PALETTE[kit];
    const edge = Math.max(half.x, half.y) + 118;
    const fog = new THREE.Color(haze.fog);
    const sky = new THREE.Color(haze.sky);
    // The stylised look pushes the distance further into the sky colour (soft blue aerial haze).
    const hz = this.stylized && kit !== 'space' ? 0.12 : 0;
    const layers = [
      { r: edge, amp: kit === 'space' ? 26 : 46, base: 10, mix: 0.5 + hz, seed: seed + 201, freq: 3.1 },
      { r: edge + 80, amp: kit === 'space' ? 40 : 78, base: 18, mix: 0.76 + hz, seed: seed + 301, freq: 2.2 },
    ];
    const n = 120;
    for (const [li, L] of layers.entries()) {
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      const low = new THREE.Color(P.rock).lerp(fog, L.mix);
      const high = new THREE.Color(kit === 'space' ? P.peak : P.rock2)
        .lerp(fog, L.mix)
        .lerp(sky, 0.25 + 0.15 * li + hz);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        // Sample the noise on a circle so the ring closes without a seam.
        const nx = Math.cos(a) * L.freq,
          nz = Math.sin(a) * L.freq;
        let hgt =
          L.base +
          ridged(nx + 7, nz + 3, 4, L.seed) * L.amp * (0.55 + 0.45 * fbm(nx * 0.6, nz * 0.6, 2, L.seed + 5));
        // Sector silhouettes: flat-topped mesas, stepped ice, rounded candy hills.
        if (kit === 'clockwork') hgt = shelves(hgt, 14) + 4;
        else if (kit === 'frozen') hgt = hgt * 1.15 + (i % 2) * 5;
        else if (kit === 'candy') hgt = L.base + (hgt - L.base) * 0.7 + Math.sin(a * 9 + L.seed) * 4;
        const x = center.x + Math.cos(a) * L.r,
          z = center.y + Math.sin(a) * L.r;
        pos.push(x, this.o.groundY - 30, z, x, this.o.groundY + hgt, z);
        col.push(low.r, low.g, low.b, high.r, high.g, high.b);
        if (i < n) {
          const k = i * 2;
          idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `backdrop:${li}`;
      mesh.frustumCulled = false;
      mesh.renderOrder = -1;
      this.group.add(mesh);
      this.owned.push(geo, mat);
    }
  }

  /** Big faceted rock spires and boulders (like cliffs rising out of the hills). */
  private buildRocks(): void {
    if (this.stylized && this.buildModelRocks()) return;
    const { center, half, kit, seed } = this.o;
    const P = PALETTE[kit];
    const variants: THREE.BufferGeometry[] = [];
    for (let v = 0; v < 4; v++) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i);
        const k = 0.7 + 0.55 * noise2(x * 1.7 + v * 5, z * 1.7 + y * 1.3, 40 + v);
        p.setXYZ(i, x * k, y * k, z * k);
      }
      g.computeVertexNormals();
      variants.push(g);
      this.owned.push(g);
    }
    const mats = [
      new THREE.MeshStandardMaterial({ color: P.rock, roughness: 0.95, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: P.rock2, roughness: 0.95, flatShading: true }),
    ];
    this.owned.push(...mats);
    let r = seed;
    const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const R = Math.max(half.x, half.y);
    for (let v = 0; v < variants.length; v++) {
      const count = 5;
      const im = new THREE.InstancedMesh(variants[v], mats[v % 2], count);
      const m = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        const a = rand() * Math.PI * 2;
        const dist = R + 16 + rand() * 40;
        const x = center.x + Math.cos(a) * dist,
          z = center.y + Math.sin(a) * dist;
        const tall = kit === 'space' ? 3 + rand() * 4 : 5 + rand() * 9;
        const w = 2.2 + rand() * 3;
        m.compose(
          new THREE.Vector3(x, this.heightAt(x, z) + tall * 0.35, z),
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler((rand() - 0.5) * 0.2, rand() * 6, (rand() - 0.5) * 0.2),
          ),
          new THREE.Vector3(w, tall, w * (0.8 + rand() * 0.4)),
        );
        im.setMatrixAt(i, m);
      }
      im.castShadow = true;
      im.receiveShadow = true;
      this.group.add(im);
      this.owned.push({ dispose: () => im.dispose() });
    }
  }

  /**
   * Stylised: painted cliff rocks (the nature kit's boulders, scaled up into chunky buttes and
   * spires) standing round the course at a distance.
   */
  private buildModelRocks(): boolean {
    const rocks = rockModels();
    const mat = rockMaterial(this.o.kit);
    if (!rocks.length || !mat) return false;
    const { center, half, kit, seed } = this.o;
    let r = seed;
    const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const R = Math.max(half.x, half.y);
    const per = 7;
    const m = new THREE.Matrix4();
    for (const [v, rock] of rocks.entries()) {
      const im = new THREE.InstancedMesh(rock.geo, mat, per);
      const box = rock.geo.boundingBox!.clone().applyMatrix4(rock.local);
      for (let i = 0; i < per; i++) {
        const a = rand() * Math.PI * 2;
        const dist = R + 14 + rand() * 44;
        const x = center.x + Math.cos(a) * dist,
          z = center.y + Math.sin(a) * dist;
        // Buttes (wide, flat-topped) and spires (tall, narrow), sized in metres.
        const spire = (i + v) % 3 === 0;
        const tall = (kit === 'space' ? 3 : 5) + rand() * (spire ? 12 : 6);
        const wide = spire ? 3 + rand() * 2.5 : 6 + rand() * 6;
        const sx = wide / rock.size.x,
          sy = tall / rock.size.y,
          sz = (wide * (0.8 + rand() * 0.4)) / rock.size.z;
        const base = this.heightAt(x, z) - 0.6 - box.min.y * sy;
        m.compose(
          new THREE.Vector3(x, base, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 6.28, 0)),
          new THREE.Vector3(sx, sy, sz),
        );
        im.setMatrixAt(i, m.multiply(rock.local));
      }
      // Well outside the shadow map round the course: they cast into the far one only.
      im.castShadow = false;
      im.userData.farCaster = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      im.name = `cliffs:${v}`;
      this.group.add(im);
      this.owned.push({ dispose: () => im.dispose() });
    }
    return true;
  }

  update(time: number): void {
    this.cover?.update(time);
  }

  dispose(): void {
    this.cover?.dispose();
    this.cover = null;
    this.field?.dispose();
    this.field = null;
    this.group.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }
}
