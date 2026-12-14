import * as THREE from 'three';
import { addTranslucency } from '../lighting';

/**
 * Paint for Sakura Valley's models: baked vertex colours (see mesher.ts), plus whatever the
 * vertices say about glow, gloss, metal and sway. Shared state lives in `sakuraFx`: the world's
 * clock (for the breeze) and how dark it is (lanterns and windows light up).
 */
export const sakuraFx = {
  time: { value: 0 },
  /** 0 daylight, 1 deep night: lit windows and lanterns follow it. */
  night: { value: 0 },
};

/** How dark each mood is, for lanterns and windows. */
export function nightOf(mood: string | undefined): number {
  switch (mood) {
    case 'night':
      return 1;
    case 'dusk':
      return 0.62;
    case 'dawn':
      return 0.22;
    case 'storm':
      return 0.3;
    default:
      return 0;
  }
}

const HEAD_V = `
  attribute vec4 aFx; varying vec4 vFx; uniform float uTime;`;
const BODY_V = `
  vFx = aFx;
  #ifdef USE_INSTANCING
    vec3 sIp = instanceMatrix[3].xyz;
  #else
    vec3 sIp = vec3(0.0);
  #endif
  if (aFx.w != 0.0) {
    float ph = sIp.x * 0.37 + sIp.z * 0.23 + position.y * 1.7 + position.x * 0.9;
    transformed.x += sin(uTime * 1.5 + ph) * aFx.w;
    transformed.z += cos(uTime * 1.2 + ph * 1.3) * aFx.w * 0.7;
  }`;
const HEAD_F = `
  varying vec4 vFx; uniform float uNight;`;

interface Opts {
  roughness?: number;
  /** An alpha-cut texture (blossom cards, leaves): the colour comes from it and the vertices. */
  map?: THREE.Texture;
  /** Cards lit from outside the crown, whichever way they face. */
  soft?: boolean;
  /** A lit (emissive) look needs the cache key told apart. */
  key?: string;
}

const ALPHA_SHARPEN = `
  {
    vec2 tsz = vec2(textureSize(map, 0));
    vec2 dx = dFdx(vMapUv * tsz), dy = dFdy(vMapUv * tsz);
    float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
    diffuseColor.a *= 1.0 + lod * 0.28;
    diffuseColor.a = (diffuseColor.a - 0.5) / max(fwidth(diffuseColor.a), 0.0001) + 0.5;
  }`;

/** The one material nearly everything in the valley uses. */
export function sakuraMaterial(o: Opts = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: o.roughness ?? 0.82,
    metalness: 0,
    ...(o.map ? { map: o.map, alphaTest: 0.5, side: THREE.DoubleSide } : {}),
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sakuraFx.time;
    shader.uniforms.uNight = sakuraFx.night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${HEAD_V}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${BODY_V}`);
    let fs = shader.fragmentShader
      .replace('#include <common>', `#include <common>${HEAD_F}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.24, vFx.y);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = max(metalnessFactor, vFx.z);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Paper and glass that a flame lights from inside: faint by day, glowing at night.
        totalEmissiveRadiance += diffuseColor.rgb * max(vFx.x, 0.0) * mix(0.06, 2.6, uNight);
        // Blossom (a negative glow): light bounces about inside the crown, so its shade stays pink.
        totalEmissiveRadiance += diffuseColor.rgb * max(-vFx.x, 0.0) * mix(vec3(0.3, 0.27, 0.34), vec3(0.03, 0.035, 0.07), uNight);`,
      );
    if (o.map) {
      fs = fs.replace('#include <map_fragment>', `#include <map_fragment>${ALPHA_SHARPEN}`);
      if (o.soft) fs = fs.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');
    }
    shader.fragmentShader = fs;
    if (o.soft) {
      // Backlit petals glow warm where the sun shines through them.
      addTranslucency(shader, 0.5);
    }
  };
  mat.customProgramCacheKey = () => `sakura${o.map ? 'M' : ''}${o.soft ? 'S' : ''}${o.key ?? ''}`;
  return mat;
}

/**
 * Blossom: a sheet of little flower clusters (four variants side by side), cut out by alpha. Paint
 * comes from the texture; the vertices only darken it into the crown and tint it.
 */
export function blossomTexture(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const petals = ['#fff3f7', '#ffe0ea', '#fbc3d6', '#f6a3c0', '#ee86ac'];
  const flower = (x: number, y: number, r: number, tone: number) => {
    const rot = rnd() * 6.28;
    for (let k = 0; k < 5; k++) {
      const a = rot + (k / 5) * 6.2832;
      g.fillStyle = petals[Math.min(4, Math.max(0, tone + (rnd() < 0.3 ? 1 : 0)))];
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.55, r * 0.4, a, 0, 6.2832);
      g.fill();
    }
    g.fillStyle = '#d8527f';
    g.beginPath();
    g.arc(x, y, r * 0.16, 0, 6.2832);
    g.fill();
    g.fillStyle = 'rgba(255,225,120,0.9)';
    g.beginPath();
    g.arc(x, y, r * 0.07, 0, 6.2832);
    g.fill();
  };
  for (let q = 0; q < 4; q++) {
    const ox = (q % 2) * (S / 2),
      oy = Math.floor(q / 2) * (S / 2);
    const mid = S / 4;
    // Back flowers (deeper pink, in shade), then the sunlit ones on top.
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < (pass ? 26 : 18); i++) {
        const a = rnd() * 6.2832,
          d = Math.sqrt(rnd()) * (S / 2) * 0.36;
        const x = ox + mid + Math.cos(a) * d * (1 + 0.25 * rnd()),
          y = oy + mid + Math.sin(a) * d * 0.9;
        flower(x, y, 12 + rnd() * 9, pass ? Math.floor(rnd() * 3) : 2 + Math.floor(rnd() * 3));
      }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  return tex;
}
