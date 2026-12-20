import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { liveSeen, liveSun, lookFor } from '../lighting';
import { SCENE_COPY_GLSL, markOverlay, sceneCopyUniforms } from '../scenePass';
import { CAUSTICS_GLSL, NOISE_GLSL, WAVES_GLSL } from '../waterGlsl';
import type { Isles } from './isles';

/**
 * The lagoon: one flat pane of water out to the horizon, coloured by how deep it is. The depth comes
 * from a small map of the sand below, so the bands (white, mint, turquoise, blue) follow every
 * sandbank, and the foam every beach.
 */
export interface Sea {
  mesh: THREE.Mesh;
  update: (time: number, camera: THREE.Vector3) => void;
  dispose: () => void;
}

/** Deepest water the map tells apart (m). */
const DEEP = 9;

function depthMap(v: Isles, n: number): { tex: THREE.DataTexture; rect: THREE.Vector4 } {
  const size = 2 * (v.reach + 135);
  const x0 = v.cx - size / 2,
    z0 = v.cz - size / 2;
  const data = new Uint16Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const y = v.heightAt(x0 + ((i + 0.5) / n) * size, z0 + ((j + 0.5) / n) * size);
      data[j * n + i] = THREE.DataUtils.toHalfFloat(THREE.MathUtils.clamp(v.seaY - y, -1, DEEP));
    }
  const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { tex, rect: new THREE.Vector4(x0, z0, 1 / size, 1 / size) };
}

export function buildSea(v: Isles, theme: Theme, detail: number): Sea {
  const look = lookFor(theme);
  const col = (h: string): THREE.Color => new THREE.Color(h);
  const { tex, rect } = depthMap(v, detail >= 3 ? 384 : detail >= 1 ? 256 : 128);
  const sun = col(look.sun);
  // What lights the water's own colour: the sky all round, and the sun by how high it stands.
  const light = col(look.ambient)
    .multiplyScalar(look.fill * 0.55)
    .add(
      sun
        .clone()
        .multiplyScalar(
          (look.sunIntensity / Math.PI) * (0.22 + 0.6 * Math.sin(THREE.MathUtils.degToRad(look.elevation))),
        ),
    );
  // (Less of the light's tint than its strength: turquoise stays turquoise in an orange evening.)
  const grey = light.r * 0.3 + light.g * 0.5 + light.b * 0.2;
  light.lerp(new THREE.Color(grey, grey, grey), 0.55);
  const geo = new THREE.CircleGeometry(590, 64);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    defines: { FINE: detail >= 1 ? 1 : 0 },
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...sceneCopyUniforms(),
      uTime: { value: 0 },
      uMap: { value: tex },
      uRect: { value: rect },
      uSunDir: { value: liveSun },
      // By night the glints line up under the moon you see, in a broad road to the shore.
      uSeen: { value: look.moon ? liveSeen : liveSun },
      uRoad: { value: look.moon?.road ?? 0 },
      uSun: { value: sun.clone().multiplyScalar(look.sunIntensity / Math.PI) },
      uLight: { value: light },
      uSkyTop: { value: col(look.skyTop) },
      uSkyMid: { value: col(look.skyMid) },
      uSkyLow: { value: col(look.skyBottom) },
      uMint: { value: col('#7df0d6') },
      uTurq: { value: col('#00c4cc') },
      uBlue: { value: col('#0078c8') },
      uDeep: { value: col('#063f8c') },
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
      ${WAVES_GLSL}
      ${CAUSTICS_GLSL}
      uniform float uTime; uniform sampler2D uMap; uniform vec4 uRect; uniform vec3 uSunDir; uniform vec3 uSeen; uniform float uRoad; uniform vec3 uSun; uniform vec3 uLight;
      uniform vec3 uSkyTop; uniform vec3 uSkyMid; uniform vec3 uSkyLow;
      uniform vec3 uMint; uniform vec3 uTurq; uniform vec3 uBlue; uniform vec3 uDeep;
      varying vec3 vW;
      vec3 skyAt(vec3 r){
        float y = max(r.y, 0.0);
        vec3 c = mix(uSkyLow, uSkyMid, smoothstep(0.0, 0.22, y));
        return mix(c, uSkyTop, smoothstep(0.15, 0.85, y));
      }
      void main(){
        vec2 p = vW.xz;
        vec3 toCam = cameraPosition - vW;
        float dist = length(toCam);
        vec3 V = toCam / dist;
        vec2 uv = (p - uRect.xy) * uRect.zw;
        vec2 edge = min(uv, 1.0 - uv);
        float inMap = smoothstep(0.0, 0.06, min(edge.x, edge.y));
        // (The shore breathes: a slow wash in and out.)
        float wash = sin(uTime * 0.55 + vn(p * 0.12) * 7.0) * 0.5 + 0.5;
        float depth = mix(${DEEP.toFixed(1)}, texture2D(uMap, clamp(uv, 0.0, 1.0)).r, inMap);

        // Waves: swells everywhere, fine ripples close by, calm glass over the shallows.
        float far = smoothstep(20.0, 190.0, dist);
        vec2 g = swell(p * 0.5, uTime) * mix(0.55, 1.1, smoothstep(0.5, 5.0, depth));
        #if FINE
          g += ripples(p, uTime) * (1.0 - far) * 1.15;
        #endif
        g += (vnd(p * 0.22 + uTime * 0.12).yz) * 0.05 * far;
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        float nv = clamp(dot(N, V), 0.0, 1.0);
        float fres = 0.02 + 0.98 * pow(1.0 - nv, 5.0);

        // The bands.
        float dz = depth + (vn(p * 0.08) - 0.5) * 0.5 * smoothstep(0.4, 2.0, depth);
        vec3 body = mix(uMint, uTurq, smoothstep(0.25, 1.15, dz));
        body = mix(body, uBlue, smoothstep(1.5, 4.2, dz));
        body = mix(body, uDeep, smoothstep(4.4, 8.5, dz));
        body *= uLight;
        // Light threads dancing over the sand.
        float through = exp(-max(depth, 0.0) * 0.75);
        #if FINE
          float ca = caustics(p * 1.15 + N.xz * 0.6, uTime * 1.1, smoothstep(0.1, 2.2, depth));
          float caFade = (1.0 - smoothstep(25.0, 75.0, dist)) * smoothstep(0.02, 0.25, depth);
          vec3 thread = uSun * max(uSunDir.y, 0.12) * (ca - 0.42) * 0.55 * caFade;
        #else
          vec3 thread = vec3(0.0);
        #endif

        // How much of what lies below is hidden: by the water's thickness along the view.
        float thick = max(depth, 0.0) / max(nv, 0.28);
        float hide = 1.0 - exp(-thick * 0.85);
        vec3 c; float a;
        if (scOn > 0.5) {
          vec2 suv = scUv();
          vec2 bend = N.xz * 0.035 * min(1.0, depth) / (1.0 + dist * 0.08);
          // (Never bend in something that stands in front of the water.)
          if (scDepth(suv + bend) < -(viewMatrix * vec4(vW, 1.0)).z - 0.05) bend = vec2(0.0);
          vec3 below = scColor(suv + bend);
          vec3 wet = below * exp(-thick * vec3(0.85, 0.10, 0.16)) * (1.0 + thread * 1.5);
          c = mix(wet, body + thread * 0.5 * through, hide);
          a = 1.0;
        } else {
          c = body + thread * through;
          a = mix(0.18, 1.0, hide);
        }

        // The sky, and the sun's road across the water.
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float s = max(dot(R, uSeen), 0.0);
        vec3 glint = uSun * (pow(s, 900.0) * 9.0 + pow(s, 140.0) * 0.7 + pow(s, 14.0) * 0.07);
        if (uRoad > 0.0) {
          // (Measured by compass only: waves stretch a moon's light towards you, not sideways.)
          float side = max(dot(normalize(R.xz + 1e-4), normalize(uSeen.xz)), 0.0);
          float sparkle = smoothstep(0.5, 0.95, vn(p * vec2(2.6, 2.6) + g * 9.0 + uTime * 0.35));
          glint += uSun * uRoad * pow(side, 70.0) * (0.16 + 1.5 * sparkle) * smoothstep(0.02, 0.5, depth);
        }
        c = mix(c, skyAt(R), fres * 0.72) + glint * (0.35 + 0.65 * fres);
        a = max(a, fres);

        // Foam: a lace of bubbles where the wash runs up the sand, and a line of small breakers.
        float w1 = depth - 0.05 - 0.14 * wash;
        vec2 rv;
        float lace = 1.0 - smoothstep(0.05, 0.32, cells(p * 2.6 + vec2(uTime * 0.08, 0.0), rv).y - cells(p * 2.6 + vec2(uTime * 0.08, 0.0), rv).x);
        float edgeFoam = (1.0 - smoothstep(0.0, 0.09, abs(w1))) * 0.9;
        float trail = (1.0 - smoothstep(0.0, 0.34, w1)) * step(0.0, w1) * lace * 0.7;
        float ring = 1.0 - smoothstep(0.0, 0.05, abs(depth - 0.52 - 0.16 * sin(uTime * 0.55 + vn(p * 0.12) * 7.0 + 1.6)));
        float foam = clamp(edgeFoam + trail + ring * lace * 0.55, 0.0, 1.0) * (1.0 - smoothstep(90.0, 200.0, dist)) * inMap;
        c = mix(c, vec3(1.0, 0.99, 0.97) * uLight * 1.35, foam);
        a = max(a, foam);
        // Dry sand above the wash shows no water at all.
        a *= smoothstep(-0.13, -0.02, depth - 0.02 + 0.1 * wash);

        gl_FragColor = vec4(c, a);
        #ifdef USE_FOG
          // The haze sits on the horizon; nearer, the lagoon keeps its colour.
          float clearC = 0.55 + 0.45 * smoothstep(180.0, 480.0, dist);
          gl_FragColor.rgb = mix(c, pppHaze(c), fogFar < 50.0 ? 1.0 : clearC);
        #endif
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'lagoon-sea';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.position.set(v.cx, v.seaY, v.cz);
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
