import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { liveSun, lookFor } from '../lighting';
import { SCENE_COPY_GLSL, markOverlay, sceneCopyUniforms } from '../scenePass';
import { NOISE_GLSL } from '../waterGlsl';
import type { Summit } from './summit';

/**
 * The sea of clouds: one flat pane whose shader follows each ray down into a height map of piled
 * billows, so heaps of cloud stand up, hide one another, catch the sun and lap softly round the
 * rock. A slab some metres deep costs a couple of dozen texture reads a pixel.
 */
export interface Clouds {
  mesh: THREE.Mesh;
  update: (time: number, camera: THREE.Vector3) => void;
  dispose: () => void;
}

/** How deep the billows are cut (m). */
const SLAB = 15;

/** A tiling map of cauliflower heads: rounded cells on rounded cells. r = large heaps, g = small. */
function billows(n: number): THREE.DataTexture {
  const hash = (x: number, y: number, k: number): number => {
    const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  /** Rounded domes round random points, `c` to a side of the tile; 0..1. */
  const domes = (u: number, v: number, c: number, k: number): number => {
    const x = u * c,
      y = v * c;
    const i = Math.floor(x),
      j = Math.floor(y);
    let best = 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const a = (i + di + c) % c,
          b = (j + dj + c) % c;
        const px = i + di + 0.15 + 0.7 * hash(a, b, k),
          py = j + dj + 0.15 + 0.7 * hash(a, b, k + 1);
        const r = 0.72 + 0.5 * hash(a, b, k + 2);
        const q = 1 - ((x - px) ** 2 + (y - py) ** 2) / (r * r);
        if (q > 0) best = Math.max(best, Math.sqrt(q) * (0.55 + 0.45 * hash(a, b, k + 3)));
      }
    return best;
  };
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = i / n,
        v = j / n;
      const d8 = domes(u, v, 13, 5),
        d16 = domes(u, v, 29, 9),
        d32 = domes(u, v, 61, 13);
      const big = domes(u, v, 6, 1) * 0.66 + d8 * 0.23 + d16 * 0.08 + d32 * 0.03;
      const small = d8 * 0.55 + d16 * 0.3 + d32 * 0.15;
      data.set([big * 255, small * 255, 0, 255], (j * n + i) * 4);
    }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function buildClouds(v: Summit, theme: Theme, detail: number): Clouds {
  const look = lookFor(theme);
  const col = (h: string): THREE.Color => new THREE.Color(h);
  const n = detail >= 3 ? 512 : 256;
  const tex = billows(n);
  const geo = new THREE.CircleGeometry(592, 64);
  geo.rotateX(-Math.PI / 2);
  const sky = col(look.ambient).lerp(col(look.skyMid), 0.5);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    defines: { STEPS: detail >= 3 ? 26 : detail >= 1 ? 16 : 8, SHADE: detail >= 3 ? 5 : detail >= 1 ? 3 : 1 },
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...sceneCopyUniforms(),
      uTime: { value: 0 },
      uMap: { value: tex },
      uN: { value: n },
      uTop: { value: v.cloudY },
      uSunDir: { value: liveSun },
      uSun: { value: col(look.sun).multiplyScalar((look.sunIntensity / Math.PI) * 0.62) },
      uSky: { value: sky.multiplyScalar(0.2 + look.fill * 0.42) },
      uLow: { value: col(look.skyBottom) },
      uFwd: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vW;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      ${SCENE_COPY_GLSL}
      ${NOISE_GLSL}
      uniform float uTime; uniform sampler2D uMap; uniform float uN; uniform float uTop;
      uniform vec3 uSunDir; uniform vec3 uSun; uniform vec3 uSky; uniform vec3 uLow;
      varying vec3 vW;
      const float SLAB = ${SLAB.toFixed(1)};
      const float BIG = 1.0 / 310.0; const float SMALL = 1.0 / 170.0;
      // Height (world y) of the cloud tops over p. The two layers drift apart, so heads boil slowly.
      float top(vec2 p, float lod, float swellK){
        float a = textureLod(uMap, (p + vec2(uTime * 0.9, uTime * 0.25)) * BIG, lod).r;
        float b = textureLod(uMap, (p.yx + vec2(uTime * 0.35, -uTime * 0.8)) * SMALL + 0.37, lod + 0.6).g;
        return uTop - SLAB * (1.0 - clamp((a * 0.86 + b * 0.26) * swellK, 0.0, 1.0));
      }
      void main(){
        vec3 rd = normalize(vW - cameraPosition);
        float down = max(-rd.y, 0.012);
        float t0 = distance(vW, cameraPosition);
        float span = min(SLAB / down, 190.0);
        float lod = log2(max(1.0, t0 * 0.0011 * uN * BIG / sqrt(down) * 2.6)) + 0.8;
        float swellK = 0.78 + 0.42 * vn(vW.xz * 0.011 + 3.0);
        // Walk into the slab until the ray is under the cloud's surface.
        float st = span / float(STEPS);
        float prev = 0.0, hit = span, over = 0.0;
        float dPrev = vW.y - top(vW.xz, lod, swellK);
        for (int i = 1; i <= STEPS; i++) {
          float t = st * float(i);
          vec3 q = vW + rd * t;
          float d = q.y - top(q.xz, lod, swellK);
          if (d < 0.0) { hit = mix(prev, t, dPrev / max(dPrev - d, 1e-4)); over = 1.0; break; }
          prev = t; dPrev = d;
        }
        vec3 P = vW + rd * hit;
        // The lie of the surface there.
        float e = max(1.3, t0 * 0.012);
        float h0 = top(P.xz, lod, swellK);
        vec3 N = normalize(vec3(h0 - top(P.xz + vec2(e, 0.0), lod, swellK), e * 0.85, h0 - top(P.xz + vec2(0.0, e), lod, swellK)));
        float hgt = clamp((h0 - uTop + SLAB) / SLAB, 0.0, 1.0);
        // Other heads between here and the sun.
        float lit = 1.0;
        vec3 L = normalize(vec3(uSunDir.x, max(uSunDir.y, 0.16), uSunDir.z));
        for (int i = 1; i <= SHADE; i++) {
          float s = float(i * i) * 0.9 + 0.8;
          vec3 q = vec3(P.x, h0, P.z) + L * s;
          lit -= clamp((top(q.xz, lod, swellK) - q.y) * 0.42, 0.0, 1.0) / float(SHADE) * 1.5;
        }
        lit = clamp(lit, 0.0, 1.0);
        float wrap = clamp(dot(N, L) * 0.62 + 0.38, 0.0, 1.0);
        float ahead = max(dot(rd, uSunDir), 0.0);
        vec3 c = uSky * mix(0.42, 1.05, smoothstep(0.2, 0.85, hgt)) * (0.7 + 0.3 * N.y);
        c += uSun * wrap * wrap * mix(0.06, 1.0, lit);
        // Light bleeding through the thin edges that face the sun.
        c += uSun * pow(ahead, 7.0) * 0.5 * (0.35 + 0.65 * hgt) * (1.0 - N.y * 0.5);

        float a = 1.0;
        if (scOn > 0.5) {
          // Rock in the slab stands out of the cloud, and fades into it softly.
          vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
          float tScene = scDepth(scUv()) / max(dot(rd, fwd), 0.05) - t0;
          float soft = 1.2 + 1.6 * vn(P.xz * 0.35 + uTime * 0.1);
          a = smoothstep(-soft, soft * 0.6, tScene - hit);
          // (The hollows are full of thin mist.)
          a = max(a, 1.0 - exp(-max(min(tScene, hit), 0.0) * 0.06));
        }
        gl_FragColor = vec4(c, a);
        #ifdef USE_FOG
          // Towards the horizon heads and hollows melt into one bright floor.
          float far = smoothstep(150.0, 520.0, t0);
          vec3 level = uSky * 0.85 + uSun * (0.22 + 0.4 * max(uSunDir.y, 0.0));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, level, far * 0.45);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, pppHaze(gl_FragColor.rgb), fogFar < 50.0 ? 1.0 : 0.35 + 0.65 * far);
        #endif
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'temple-clouds';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.position.set(v.cx, v.cloudY, v.cz);
  markOverlay(mesh);
  return {
    mesh,
    update: (time, camera) => {
      mat.uniforms.uTime.value = time;
      mesh.position.x = camera.x;
      mesh.position.z = camera.z;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}
