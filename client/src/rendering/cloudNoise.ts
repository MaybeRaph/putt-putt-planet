import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Tiling 3D noise for the volumetric clouds and the cloud sea, drawn on the GPU at start-up (a
 * few milliseconds): one small draw per layer of two volumes.
 *
 *  - `shape` 64^3: r = billowy value-noise fbm eroded by Worley (the "Perlin-Worley" of cloud
 *    rendering), g, b, a = inverted Worley cells at 3, 6 and 12 per tile. Big soft puffs.
 *  - `detail` 32^3: inverted Worley cells at 4, 8 and 12 per tile (r, g, b), for eroding edges.
 *
 * Both repeat seamlessly (RepeatWrapping on every axis) and are sampled with linear filtering.
 * A render target's contents are lost with the WebGL context, so `bakeCloudNoise` simply runs
 * again whenever the quality is set (the renderer does that after a context restore as well).
 */

const SHAPE = 64;
const DETAIL = 32;

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */ `
precision highp float;
precision highp int;
uniform float uZ;
uniform int uMode;
varying vec2 vUv;

// PCG hash on integer lattice points, wrapped to the tile so the volume repeats.
vec3 hash3(ivec3 c, int period){
  c = ivec3(((c.x % period) + period) % period, ((c.y % period) + period) % period, ((c.z % period) + period) % period);
  uvec3 v = uvec3(c) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v & 0xffffu) / 65535.0;
}

float worley(vec3 p, int freq){
  vec3 q = p * float(freq);
  ivec3 i = ivec3(floor(q));
  vec3 f = q - vec3(i);
  float d = 8.0;
  for (int z = -1; z <= 1; z++)
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        ivec3 g = ivec3(x, y, z);
        vec3 r = vec3(g) + hash3(i + g, freq) - f;
        d = min(d, dot(r, r));
      }
  return 1.0 - clamp(sqrt(d), 0.0, 1.0);
}

float vnoise(vec3 p, int freq){
  vec3 q = p * float(freq);
  ivec3 i = ivec3(floor(q));
  vec3 f = q - vec3(i);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash3(i, freq).x, hash3(i + ivec3(1,0,0), freq).x, f.x),
                mix(hash3(i + ivec3(0,1,0), freq).x, hash3(i + ivec3(1,1,0), freq).x, f.x), f.y);
  float b = mix(mix(hash3(i + ivec3(0,0,1), freq).x, hash3(i + ivec3(1,0,1), freq).x, f.x),
                mix(hash3(i + ivec3(0,1,1), freq).x, hash3(i + ivec3(1,1,1), freq).x, f.x), f.y);
  return mix(a, b, f.z);
}

void main(){
  vec3 p = vec3(vUv, uZ);
  if (uMode == 0) {
    float w1 = worley(p, 3), w2 = worley(p, 6), w3 = worley(p, 12);
    float v = vnoise(p, 4) * 0.55 + vnoise(p, 8) * 0.3 + vnoise(p, 16) * 0.15;
    // Value noise lifted by the Worley cells: round puffs with a noisy skin.
    float pw = clamp((v - (1.0 - w1) * 0.65) / (1.0 - (1.0 - w1) * 0.65), 0.0, 1.0);
    gl_FragColor = vec4(pw, w1, w2, w3);
  } else {
    gl_FragColor = vec4(worley(p, 4), worley(p, 8), worley(p, 12), 1.0);
  }
}`;

interface Volumes {
  shape: THREE.WebGL3DRenderTarget;
  detail: THREE.WebGL3DRenderTarget;
}
let volumes: Volumes | null = null;

function target(n: number): THREE.WebGL3DRenderTarget {
  const rt = new THREE.WebGL3DRenderTarget(n, n, n, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  rt.texture.wrapS = rt.texture.wrapT = rt.texture.wrapR = THREE.RepeatWrapping;
  return rt;
}

/** The two noise volumes (their contents are drawn by `bakeCloudNoise`). */
export function cloudNoise(): { shape: THREE.Texture; detail: THREE.Texture } {
  volumes ??= { shape: target(SHAPE), detail: target(DETAIL) };
  return { shape: volumes.shape.texture, detail: volumes.detail.texture };
}

/** Draws both volumes. Cheap (about 330k pixels in all); safe to call again at any time. */
export function bakeCloudNoise(gl: THREE.WebGLRenderer): void {
  cloudNoise();
  const v = volumes!;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uZ: { value: 0 }, uMode: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
  const quad = new FullScreenQuad(mat);
  const prev = gl.getRenderTarget();
  const prevAuto = gl.autoClear;
  try {
    gl.autoClear = false;
    for (const [mode, rt, n] of [
      [0, v.shape, SHAPE],
      [1, v.detail, DETAIL],
    ] as const) {
      mat.uniforms.uMode.value = mode;
      for (let z = 0; z < n; z++) {
        mat.uniforms.uZ.value = (z + 0.5) / n;
        gl.setRenderTarget(rt, z);
        quad.render(gl);
      }
    }
  } finally {
    gl.setRenderTarget(prev);
    gl.autoClear = prevAuto;
    quad.dispose();
    mat.dispose();
  }
}
