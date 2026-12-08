import * as THREE from 'three';
import type { Theme } from '@ppp/shared';

/**
 * Putting surface. Mown in broad bands across the line of play with a fainter second cut along it
 * (still easy to judge distance by), and a finish per planet. Wherever the ground tilts, soft
 * contour bands creep downhill, so a slope, mound or funnel reads at a glance.
 */

type Kit = Theme['decorKit'];

/** Seconds, driven by the course being shown. */
export const turfClock = { value: 0 };

/** Height between two contour bands on a slope (m). */
export const CONTOUR = 0.11;

const FINISH: Record<Kit, { rough: number; metal: number; glsl: string; glow?: string }> = {
  meadow: {
    rough: 0.92,
    metal: 0,
    glsl: `float blade = h21(floor(p * 26.0));
      base *= 0.92 + 0.13 * blade + 0.03 * sin((p.x + p.y) * 9.0);`,
  },
  frozen: {
    rough: 0.7,
    metal: 0,
    glsl: `float grain = h21(floor(p * 24.0));
      base *= 0.95 + 0.07 * grain;
      base += step(0.985, grain) * 0.16;`,
  },
  candy: {
    rough: 0.6,
    metal: 0,
    glsl: `vec2 cell = floor(p * 7.0);
      float dotted = (1.0 - smoothstep(0.1, 0.17, length(fract(p * 7.0) - 0.5))) * step(0.9, h21(cell));
      base *= 0.97 + 0.04 * h21(floor(p * 28.0));
      base = mix(base, 0.55 + 0.45 * cos(6.28 * (h21(cell + 3.0) + vec3(0.0, 0.33, 0.66))), dotted);`,
  },
  clockwork: {
    rough: 0.52,
    metal: 0.28,
    glsl: `vec2 f = fract(p);
      float seam = 1.0 - smoothstep(0.008, 0.022, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      float rivet = 1.0 - smoothstep(0.022, 0.032, length(min(f, 1.0 - f) - 0.085));
      base *= 0.94 + 0.1 * h21(floor(p * vec2(60.0, 6.0)));
      base *= 1.0 - 0.3 * seam - 0.35 * rivet;`,
  },
  space: {
    rough: 0.55,
    metal: 0.2,
    glsl: `base *= 0.94 + 0.08 * h21(floor(p * 22.0));`,
    glow: `vec2 gp = abs(fract(vWPos.xz) - 0.5);
      vec2 gw = fwidth(vWPos.xz) * 1.2;
      float line = max(smoothstep(0.5 - gw.x, 0.5, gp.x), smoothstep(0.5 - gw.y, 0.5, gp.y));
      totalEmissiveRadiance += vec3(0.08, 0.34, 0.6) * line * 0.5;`,
  },
};

/**
 * The course takes only part of the scene's haze, so the far end and the cup stay clear while the
 * scenery behind still fades into the distance. Real fog (the Fog Bank omen, which ends within
 * 40 m) is left at full strength: not seeing is the point of it.
 */
export function clearAir(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <fog_fragment>',
    `#ifdef USE_FOG
      #ifdef FOG_EXP2
        float haze = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float haze = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      #ifdef FOG_EXP2
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze * 0.4);
      #else
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze * (fogFar < 50.0 ? 1.0 : 0.4));
      #endif
    #endif`,
  );
}

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** `axis` is the angle (radians, in XZ) the hole sets off in. */
export function turfMaterial(a: string, b: string, kit: Kit, axis: number): THREE.MeshStandardMaterial {
  const key = `turf:${a}:${b}:${kit}:${axis.toFixed(3)}`;
  let m = cache.get(key);
  if (m) return m;
  const F = FINISH[kit] ?? FINISH.meadow;
  m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: F.rough, metalness: F.metal });
  const uA = { value: new THREE.Color(a) },
    uB = { value: new THREE.Color(b) },
    uAxis = { value: new THREE.Vector2(Math.cos(axis), Math.sin(axis)) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uA, uB, uAxis, uClock: turfClock });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying float vLevel;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vLevel = normalize(mat3(modelMatrix) * objectNormal).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos; varying float vLevel;
        uniform vec3 uA; uniform vec3 uB; uniform vec2 uAxis; uniform float uClock;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // A square wave with edges softened to the pixel size.
        float bands(float x) {
          float w = fwidth(x) * 1.5 + 1e-4;
          return smoothstep(-w, w, abs(fract(x * 0.5) - 0.5) * 2.0 - 0.5);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 p = vWPos.xz;
        float along = dot(p, uAxis), across = dot(p, vec2(-uAxis.y, uAxis.x));
        float cut = bands(along);
        vec3 base = mix(uA, uB * 0.93, cut);
        base *= 0.968 + 0.064 * bands(across);
        ${F.glsl}
        // Slopes: contour bands that drift towards the low side.
        float tilt = smoothstep(0.0012, 0.012, 1.0 - vLevel) * step(0.3, vLevel);
        float h = vWPos.y / ${CONTOUR.toFixed(3)} + uClock * 0.45;
        float t = fract(h);
        float ridge = smoothstep(0.0, 0.55, t) * (1.0 - smoothstep(0.72, 1.0, t));
        ridge *= 1.0 - smoothstep(0.25, 0.6, fwidth(h));
        base *= 1.0 + tilt * (ridge * 0.34 - 0.1);
        diffuseColor.rgb *= pow(base, vec3(1.12));`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${F.glow ?? ''}`);
    clearAir(shader);
  };
  m.customProgramCacheKey = () => `turf-${kit}`;
  cache.set(key, m);
  return m;
}
