import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { lookFor } from '../lighting';

/**
 * Aerial perspective for everything far: the scene's own fog agrees with this out to about 150 m,
 * then the haze goes on thickening (never quite to the sky's colour, or the mountain would vanish),
 * and valley mist lies low over the water and the fields, so ridges stand out in layers.
 */
export interface Haze {
  uniforms: Record<string, THREE.IUniform>;
}

export function makeHaze(theme: Theme, lakeY: number): Haze {
  // Distance is cool and clear (the sky's own colour), with the warm haze only low down.
  const mid = new THREE.Color(lookFor(theme).skyMid);
  const fog = new THREE.Color(theme.fog).lerp(mid, 0.35);
  const sky = mid.clone().lerp(new THREE.Color(theme.skyBottom), 0.3);
  const dense = theme.fogFar < 40;
  return {
    uniforms: {
      uHazeCol: { value: fog },
      uHazeFar: { value: fog.clone().lerp(sky, 0.55) },
      uHazeNear: { value: dense ? theme.fogNear : theme.fogNear * 1.1 },
      uHazeEnd: { value: dense ? theme.fogFar : theme.fogFar * 1.9 },
      uHazeMax: { value: 0.34 },
      uMist: { value: 0.12 },
      uLakeY: { value: lakeY },
      uMirror: { value: 0 },
    },
  };
}

const HEAD_V = `
  varying vec3 vHzW; varying float vHzD;`;
const BODY_V = `
  {
    vec4 hzp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      hzp = instanceMatrix * hzp;
    #endif
    vHzW = (modelMatrix * hzp).xyz;
    vHzD = -(viewMatrix * vec4(vHzW, 1.0)).z;
  }`;
const HEAD_F = `
  varying vec3 vHzW; varying float vHzD;
  uniform vec3 uHazeCol; uniform vec3 uHazeFar; uniform float uHazeNear; uniform float uHazeEnd;
  uniform float uHazeMax; uniform float uMist; uniform float uLakeY; uniform float uMirror;`;
const BODY_F = `
  {
    // The scene's linear fog first (so the near ground and the far ground meet without a seam)...
    float hzs = smoothstep(uHazeNear, uHazeEnd, vHzD);
    float far = smoothstep(150.0, 330.0, vHzD);
    // ...then a cap on the haze that falls from 1 to HazeMax, so the mountain never melts away.
    float hzf = min(hzs, mix(1.0, uHazeMax, far));
    float wy = uMirror > 0.5 ? 2.0 * uLakeY - vHzW.y : vHzW.y;
    // Height clears the air: summits and ridges stand out of the haze.
    hzf *= 1.0 - 0.7 * far * smoothstep(4.0, 80.0, wy - uLakeY);
    // Mist lies low: thick on the water and the fields, gone above the ridges.
    float mist = uMist * (1.0 - smoothstep(0.0, 38.0, wy - uLakeY)) * smoothstep(70.0, 260.0, vHzD);
    hzf = 1.0 - (1.0 - hzf) * (1.0 - mist);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uHazeCol, uHazeFar, far), hzf);
  }`;

/**
 * Makes `mat` use the haze instead of the scene's fog. Chains any shader tweak it already has.
 * The key tells the program apart from the plain material.
 */
export function hazeMaterial<T extends THREE.Material>(mat: T, haze: Haze, key: string): T {
  const prev = mat.onBeforeCompile;
  (mat as unknown as { fog: boolean }).fog = false;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    Object.assign(shader.uniforms, haze.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${HEAD_V}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>`)
      .replace('#include <project_vertex>', `#include <project_vertex>${BODY_V}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${HEAD_F}`)
      .replace('#include <fog_fragment>', BODY_F);
  };
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${prevKey()}|haze${key}`;
  return mat;
}
