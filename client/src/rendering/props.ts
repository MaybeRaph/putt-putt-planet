import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Theme } from '@ppp/shared';
import propsUrl from '../assets/props.glb?url';
import { dress, loadSurfaces, type Dress, type SurfaceName } from './surfaces';

/**
 * The scenery props modelled in Blender (scripts/art/props.py): crates, sweets, snowmen, rocks...
 * Their colours and soft shading are painted on the corners; a material's name says what the part
 * is made of, and "tint" lets the game colour it.
 */

type Kit = Theme['decorKit'];

interface Stuff {
  surface?: SurfaceName;
  opts?: Dress;
  rough: number;
  metal?: number;
  /** Shines in its own colour. */
  glow?: number;
  env?: number;
}

const STUFF: Record<string, Stuff> = {
  timber: { surface: 'wood', rough: 0.78 },
  timber_y: { surface: 'wood', opts: { along: 'y' }, rough: 0.78 },
  timber_z: { surface: 'wood', opts: { along: 'z' }, rough: 0.78 },
  bark: { surface: 'bark', opts: { along: 'y', size: 0.8 }, rough: 0.95 },
  iron: { surface: 'metal', rough: 0.46, metal: 0.65 },
  brass: { surface: 'metal', rough: 0.34, metal: 0.8 },
  copper: { surface: 'metal', rough: 0.4, metal: 0.72 },
  painted: { surface: 'metal', opts: { relief: 0.5, tone: 0.5 }, rough: 0.42, metal: 0.1 },
  cut_stone: { surface: 'stone', opts: { size: 1.4 }, rough: 0.9 },
  stone: { surface: 'stone', rough: 0.92 },
  stone_dark: { surface: 'stone', opts: { size: 0.5 }, rough: 0.6 },
  brick: { surface: 'brick', rough: 0.9 },
  clay: { surface: 'stone', opts: { relief: 0.3, tone: 0.5 }, rough: 0.8 },
  paper: { surface: 'cloth', opts: { relief: 0.3, tone: 0.4 }, rough: 0.8 },
  candy: { surface: 'candy', opts: { relief: 0.35, tone: 0.5 }, rough: 0.17 },
  sugar: { surface: 'sugar', rough: 0.5 },
  icing: { surface: 'candy', opts: { relief: 0.4, tone: 0.4 }, rough: 0.28 },
  cake: { surface: 'stone', opts: { size: 0.5, relief: 0.35, tone: 0.4 }, rough: 0.9 },
  cloth: { surface: 'cloth', rough: 0.9 },
  snow: { surface: 'snow', rough: 0.8, glow: 0.06 },
  ice: { surface: 'ice', rough: 0.14, glow: 0.12 },
  crystal: { surface: 'ice', opts: { relief: 0.3, tone: 0.9 }, rough: 0.1, glow: 0.2 },
  lamp: { rough: 0.4, glow: 1.3 },
  skin: { surface: 'candy', opts: { relief: 0.5 }, rough: 0.38, glow: 0.08 },
  moss: { surface: 'moss', rough: 0.95 },
  cap: { surface: 'candy', opts: { size: 0.5, relief: 0.4, tone: 0.6 }, rough: 0.42 },
};

export interface PropPart {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  m: THREE.Matrix4;
}
interface Loaded {
  geo: THREE.BufferGeometry;
  stuff: string;
  tint: boolean;
}

const models = new Map<string, Loaded[]>();
let enabled = true;

/** Never rejects: without them the plain shapes in decor.ts stand in. */
export async function loadProps(): Promise<void> {
  loadSurfaces();
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  try {
    const gltf = await loader.loadAsync(propsUrl);
    gltf.scene.updateMatrixWorld(true);
    for (const root of gltf.scene.children) {
      const parts: Loaded[] = [];
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const name = (mesh.material as THREE.Material).name;
        parts.push({
          geo: metres(mesh.geometry, mesh.matrixWorld),
          stuff: name.replace('_tint', ''),
          tint: name.endsWith('_tint'),
        });
      });
      models.set(root.name, parts);
    }
  } catch (e) {
    console.warn('[boot] prop models failed to load; using the plain ones', e);
  }
}

/** The file packs positions into small numbers; surfaces are laid by position, so undo that. */
function metres(geo: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(out, i * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function setPropsEnabled(on: boolean): void {
  enabled = on;
}
export const propsActive = () => enabled && models.size > 0;

const mats = new Map<string, THREE.Material>();

/** A shared material for something the props are made of. */
export function stuffMaterial(stuff: string, tint = '#ffffff', extraGlow = 0): THREE.Material {
  const key = `${stuff}:${tint}:${extraGlow}`;
  let m = mats.get(key);
  if (m) return m;
  const S = STUFF[stuff] ?? { rough: 0.8 };
  const glow = (S.glow ?? 0) + extraGlow;
  const mat = new THREE.MeshStandardMaterial({
    color: tint,
    vertexColors: true,
    roughness: S.rough,
    metalness: S.metal ?? 0,
  });
  if (glow > 0) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSelf = { value: glow };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSelf;')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uSelf;',
        );
    };
    mat.customProgramCacheKey = () => 'self';
  }
  m = S.surface ? dress(mat, S.surface, S.opts) : mat;
  mats.set(key, m);
  return m;
}

/** What stands in for each kind of decor (more than once: more often). */
const PICKS: Record<string, string[]> = {
  crate: ['crate_1', 'crate_2', 'barrel_1', 'barrel_2'],
  chimney: ['chimney_1', 'chimney_2'],
  pipe: ['pipe_1', 'pipe_2'],
  gear: ['gear_1', 'gear_2', 'gear_3'],
  lollipop: ['lollipop_1', 'lollipop_2'],
  gumdrop: ['gumdrop_1', 'gumdrop_2', 'gumdrop_3', 'gumdrop_1', 'jellybean_1', 'jellybean_2'],
  candycane: ['candycane_1'],
  donut: ['donut_1', 'donut_2', 'donut_4', 'cupcake_1', 'cupcake_2'],
  snowman: ['snowman_1'],
  crystal: ['crystal_1', 'crystal_2'],
  iceblock: ['iceblock_1'],
  antenna: ['antenna_1'],
  alienplant: ['alienplant_1', 'alienplant_2', 'alienplant_3'],
  mushroom: ['mushroom_1', 'mushroom_1', 'mushroom_2'],
  rock: ['rock_1', 'rock_2', 'rock_3', 'rock_4'],
  spacerock: ['rock_1', 'rock_2', 'rock_3', 'rock_4'],
  pebble: ['pebble_1', 'pebble_2'],
};
const SIZE: Record<string, number> = { mushroom: 1.15, pebble: 1.5, rock: 0.62, spacerock: 0.72, alienplant: 1.2 };

/** What colour a world's stone is. */
export const STONE: Record<Kit, string> = {
  meadow: '#cda983',
  candy: '#f3a8d0',
  frozen: '#a9c3dd',
  clockwork: '#a8846a',
  space: '#7d70b4',
  sakura: '#a9a3aa',
  lagoon: '#c9b993',
  temple: '#c9b89c',
};
const SWEETS = ['#ff3f86', '#ffb52e', '#8a55e0', '#19c3a4', '#ff6b3d', '#4aa8ff', '#8fd83a'];
const GEMS: Partial<Record<Kit, string[]>> = {
  frozen: ['#8fd4ff', '#a9e4ff', '#7fb8ff'],
  space: ['#7df0ff', '#d58bff', '#ff8bd8', '#8b9bff'],
};

const pickOf = <T>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length) % a.length];

/** The modelled version of a kind of decor, or null if there is none. `far`: the lighter one. */
export function propPartsFor(
  kind: string,
  kit: Kit,
  color: string | undefined,
  r: () => number,
  far = false,
): PropPart[] | null {
  if (!propsActive() || !PICKS[kind]) return null;
  let name = pickOf(r, PICKS[kind]);
  if (kind === 'crystal' && kit !== 'frozen') name = name.replace('crystal', 'geode');
  const parts = (far && models.get(`${name}_far`)) || models.get(name);
  if (!parts) return null;
  const s = SIZE[kind] ?? 1;
  const m = new THREE.Matrix4().makeScale(s, s, s);
  let tint = color ?? '#ffffff';
  if (!color) {
    if (kind === 'gumdrop' || kind === 'lollipop') tint = pickOf(r, SWEETS);
    else if (kind === 'crystal') tint = pickOf(r, GEMS[kit] ?? GEMS.space!);
    else if (kind === 'rock' || kind === 'spacerock' || kind === 'pebble') tint = STONE[kit];
  }
  const shine = kind === 'crystal' && kit === 'space' ? 0.5 : 0;
  return parts.map((p) => ({
    geo: p.geo,
    mat: stuffMaterial(p.stuff, p.tint ? tint : '#ffffff', p.tint ? shine : 0),
    m,
  }));
}

/** One model on its own (its parts, at its own size). */
export function propModel(name: string, tint = '#ffffff'): PropPart[] | null {
  const parts = models.get(name);
  return parts
    ? parts.map((p) => ({
        geo: p.geo,
        mat: stuffMaterial(p.stuff, p.tint ? tint : '#ffffff'),
        m: new THREE.Matrix4(),
      }))
    : null;
}
