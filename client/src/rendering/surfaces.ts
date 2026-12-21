import * as THREE from 'three';

/**
 * What things are made of: bark, planks, brick, brass and so on, baked by scripts/art/surfaces.py.
 * Each picture holds how light the surface is (red) and its slope across and up (green, blue). It
 * is laid on from three sides by position, so any shape can wear one without texture coordinates.
 */

export type SurfaceName =
  | 'wood'
  | 'planks'
  | 'bark'
  | 'stone'
  | 'brick'
  | 'metal'
  | 'plates'
  | 'ice'
  | 'snow'
  | 'candy'
  | 'sugar'
  | 'shingle'
  | 'marble'
  | 'blocks'
  | 'cloth'
  | 'moss'
  | 'rust';

interface Laid {
  /** Metres one picture covers. */
  size: number;
  /** How deep it looks. */
  relief: number;
  /** How strongly its light and dark show. */
  tone: number;
  /** How much rougher its dark parts are (and its light parts smoother). */
  wear: number;
}

const LAID: Record<SurfaceName, Laid> = {
  wood: { size: 0.9, relief: 1, tone: 1, wear: 0.25 },
  planks: { size: 1.1, relief: 1, tone: 1, wear: 0.25 },
  bark: { size: 1.3, relief: 1, tone: 1, wear: 0 },
  stone: { size: 1.8, relief: 0.8, tone: 0.9, wear: 0.1 },
  brick: { size: 1.25, relief: 0.9, tone: 1, wear: 0.1 },
  metal: { size: 1, relief: 1, tone: 1, wear: 0.9 },
  plates: { size: 1.2, relief: 1, tone: 1, wear: 0.7 },
  ice: { size: 1.3, relief: 0.6, tone: 1, wear: 0.2 },
  snow: { size: 1.1, relief: 0.7, tone: 0.7, wear: 0 },
  candy: { size: 0.8, relief: 0.5, tone: 0.8, wear: 0 },
  sugar: { size: 0.42, relief: 0.8, tone: 1, wear: 0 },
  shingle: { size: 1.2, relief: 1, tone: 1, wear: 0.1 },
  marble: { size: 1.6, relief: 0.7, tone: 1, wear: 0.2 },
  blocks: { size: 1.6, relief: 0.9, tone: 1, wear: 0.1 },
  cloth: { size: 0.45, relief: 0.7, tone: 0.9, wear: 0 },
  moss: { size: 0.8, relief: 0.8, tone: 1, wear: 0 },
  rust: { size: 1, relief: 1, tone: 1, wear: 0.6 },
};

const urls = import.meta.glob<string>('../assets/surfaces/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Shown until a picture has loaded: neither light nor dark, and flat. */
const plain = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
plain.needsUpdate = true;
const pictures = new Map<SurfaceName, { value: THREE.Texture }>();

export function surfacePicture(name: SurfaceName): { value: THREE.Texture } {
  let u = pictures.get(name);
  if (u) return u;
  const slot = { value: plain as THREE.Texture };
  u = slot;
  pictures.set(name, slot);
  const url = urls[`../assets/surfaces/${name}.webp`];
  if (url)
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      slot.value = t;
    });
  return slot;
}

/** Fetch them all early (at boot), so none pops in. */
export function loadSurfaces(): void {
  for (const n of Object.keys(LAID) as SurfaceName[]) surfacePicture(n);
}

export interface Dress {
  /** The way its grain (or its courses) runs. */
  along?: 'x' | 'y' | 'z';
  size?: number;
  relief?: number;
  tone?: number;
  wear?: number;
  /** Lay it by where things stand in the world, so separate pieces line up. */
  world?: boolean;
}

/** GLSL: three looks at a repeating picture, blended by which way the surface faces. */
export const SURFACE_GLSL = /* glsl */ `
  vec4 laySurface(sampler2D pic, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(5.0));
    w /= w.x + w.y + w.z;
    vec3 a = texture2D(pic, p.zy).rgb;
    vec3 b = texture2D(pic, p.xz + 0.37).rgb;
    vec3 c = texture2D(pic, p.xy + 0.71).rgb;
    vec3 g = w.x * vec3(0.0, a.b - 0.5, a.g - 0.5) + w.y * vec3(b.g - 0.5, 0.0, b.b - 0.5) + w.z * vec3(c.g - 0.5, c.b - 0.5, 0.0);
    return vec4(g * 3.0, w.x * a.r + w.y * b.r + w.z * c.r);
  }`;

const ORDER = { x: 'xyz', y: 'yzx', z: 'zxy' } as const;
/** Undoes ORDER. */
const BACK = { x: 'xyz', y: 'zxy', z: 'yzx' } as const;

/** Make a material out of something: adds the picture's shading and relief to it. Returns it. */
export function dress<M extends THREE.Material>(mat: M, name: SurfaceName, opts: Dress = {}): M {
  if (mat.userData.dressed) return mat;
  mat.userData.dressed = name;
  const L = { ...LAID[name], ...opts };
  const along = opts.along ?? 'x';
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  const uniforms = {
    uSurf: surfacePicture(name),
    uSurfK: { value: new THREE.Vector4(1 / L.size, L.relief, L.tone, L.wear) },
  };
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSurfP; varying vec3 vSurfN; varying mat3 vSurfM;',
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vSurfP = transformed;
          vSurfN = objectNormal;
          mat3 sm = mat3(1.0);
          #ifdef USE_INSTANCING
            sm = mat3(instanceMatrix);
            ${opts.world ? 'vSurfP = (instanceMatrix * vec4(transformed, 1.0)).xyz; vSurfN = normalize(sm * objectNormal);' : 'vSurfP += fract(instanceMatrix[3].xyz * 0.37) * 5.0;'}
          #endif
          ${
            opts.world
              ? 'vSurfP = (modelMatrix * vec4(vSurfP, 1.0)).xyz; vSurfN = normalize(mat3(modelMatrix) * vSurfN); vSurfM = mat3(viewMatrix);'
              : 'sm = normalMatrix * sm; vSurfM = mat3(normalize(sm[0]), normalize(sm[1]), normalize(sm[2]));'
          }
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSurfP; varying vec3 vSurfN; varying mat3 vSurfM;
        uniform sampler2D uSurf; uniform vec4 uSurfK;
        ${SURFACE_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec4 surf = laySurface(uSurf, (vSurfP * uSurfK.x).${ORDER[along]}, normalize(vSurfN).${ORDER[along]});
        float surfTone = mix(1.0, surf.a * 2.0, uSurfK.z);
        diffuseColor.rgb *= surfTone * surfTone;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (0.5 - surf.a) * uSurfK.w, 0.05, 1.0);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal - vSurfM * surf.xyz.${BACK[along]} * uSurfK.y);`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|surf:${along}${opts.world ? 'w' : ''}`;
  return mat;
}
