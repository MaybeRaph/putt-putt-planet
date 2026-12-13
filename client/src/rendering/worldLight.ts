import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Two cheap lighting extras borrowed from big-budget outdoor games, patched into every lit
 * material of the hole (v1.14):
 *
 *  - Height-map ambient occlusion (CryEngine's "height map AO"): when a hole loads, its heights are
 *    drawn once from straight above into a small texture and blurred. A surface lower than the
 *    blurred heights round it is tucked into a corner, so it gets less sky light: rails, signs,
 *    rocks and trees sit in soft contact shade instead of floating on the grass. One texture read
 *    per pixel, nothing redrawn per frame.
 *  - Cloud shadows: a tiling noise texture drifting over the world dims only the sunlight (shade
 *    stays as it was), like the clouds passing over the fields in open-world games.
 *
 * Shared materials are also drawn by the menu's own small renderers, so everything here only
 * switches on while the game's renderer draws (`worldLight.on`).
 */
/** The world's breeze, metres a second: the clouds drift with it and waves run through the grass. */
export const BREEZE = new THREE.Vector2(0.62, 0.25);

export const worldLight = {
  on: { value: 0 },
  /** Blurred heights: red = close round (contact), green = wider (sky cover). */
  height: { value: emptyHeights() as THREE.Texture },
  /** Baked area: min x, min z, 1/size x, 1/size z. */
  rect: { value: new THREE.Vector4(0, 0, 0, 0) },
  /** Strength of the contact shade. */
  ao: { value: 1.3 },
  cloud: { value: cloudTexture() },
  cloudAmount: { value: 0 },
  cloudOffset: { value: new THREE.Vector2() },
  /** Cloud tiles per metre (a tile is 48 m, so a cloud's shadow is about 10 m across). */
  cloudScale: { value: 1 / 48 },
  /** Sun direction's xz over its height: shadows fall along the sun. */
  sunSlope: { value: new THREE.Vector2() },
  /** 1 while the far shadow map (the whole landscape, drawn once a hole) is ready. */
  farOn: { value: 0 },
};

function emptyHeights(): THREE.DataTexture {
  const t = new THREE.DataTexture(
    new Float32Array([-1e4, -1e4, 0, 1]),
    1,
    1,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  t.needsUpdate = true;
  return t;
}

/** Tiling, soft value-noise clouds (128 x 128, a few octaves). */
function cloudTexture(): THREE.DataTexture {
  const N = 128;
  let seed = 9173;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const octave = (period: number) => {
    const g = Array.from({ length: period * period }, rand);
    const at = (x: number, y: number) => g[((y + period) % period) * period + ((x + period) % period)];
    return (u: number, v: number) => {
      const x = u * period,
        y = v * period;
      const x0 = Math.floor(x),
        y0 = Math.floor(y);
      const fx = x - x0,
        fy = y - y0;
      const sx = fx * fx * (3 - 2 * fx),
        sy = fy * fy * (3 - 2 * fy);
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      return a + (b - a) * sy;
    };
  };
  const layers = [4, 8, 16, 32].map(octave);
  const weights = [0.52, 0.27, 0.14, 0.07];
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let v = 0;
      layers.forEach((f, i) => (v += f(x / N, y / N) * weights[i]));
      const i = (y * N + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(Math.min(1, Math.max(0, v)) * 255);
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Uniforms and the two lookups, shared by both stages. */
const FX_PARS = `
  uniform float fxOn; uniform sampler2D fxHeight; uniform vec4 fxRect; uniform float fxAoAmt;
  uniform sampler2D fxCloud; uniform float fxCloudAmt; uniform vec2 fxCloudOff; uniform float fxCloudScale;
  uniform vec2 fxSunSlope; uniform float fxFarOn;
  // Less sky light where the ground round a point stands higher than it (corners, contact).
  float fxOcclusion(vec3 w) {
    vec2 uv = vec2((w.x - fxRect.x) * fxRect.z, 1.0 - (w.z - fxRect.y) * fxRect.w);
    vec2 edge = smoothstep(vec2(0.0), vec2(0.05), uv) * (1.0 - smoothstep(vec2(0.95), vec2(1.0), uv));
    vec2 hb = texture2D(fxHeight, uv).rg;
    float near = clamp((hb.r - w.y) * 5.0, 0.0, 1.0);
    float wide = clamp((hb.g - w.y) * 1.2, 0.0, 1.0);
    return 1.0 - min(0.6, near * 0.48 + wide * 0.3) * fxAoAmt * edge.x * edge.y;
  }
  // Sunlight let through the drifting clouds (looked up along the sun, so walls agree with floors).
  float fxSunThrough(vec3 w) {
    vec2 p = (w.xz - fxSunSlope * w.y) * fxCloudScale + fxCloudOff;
    return 1.0 - fxCloudAmt * smoothstep(0.5, 0.66, texture2D(fxCloud, p).r);
  }`;

/** World position of the vertex, after instancing. */
const WORLD = `
  vec4 fxP = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    fxP = batchingMatrix * fxP;
  #endif
  #ifdef USE_INSTANCING
    fxP = instanceMatrix * fxP;
  #endif`;

const DIR_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';

/**
 * Far shadows. The sun's own shadow map is sharp but only covers the course; past it, the second
 * directional light (no light of its own, see Renderer) holds a coarse shadow map of the whole
 * landscape, drawn once a hole. Read only where the sharp map doesn't reach, and blended in over
 * its last few per cent so there is no seam.
 */
const FAR = `
  float fxFar = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
    if (fxOn > 0.5 && fxFarOn > 0.5 && receiveShadow) {
      vec3 fxNc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
      vec2 fxE = smoothstep(vec2(0.0), vec2(0.06), fxNc.xy) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - fxNc.xy);
      float fxIn = fxE.x * fxE.y * step(fxNc.z, 1.0);
      if (fxIn < 0.999) {
        // One hardware-filtered tap (2x2 compare, bilinear): the map is coarse and soft anyway.
        vec4 fxC = vDirectionalShadowCoord[ 1 ];
        vec3 fxP = fxC.xyz / fxC.w;
        fxP.z += directionalLightShadows[ 1 ].shadowBias;
        float fxF = 1.0;
        if (all(greaterThan(fxP, vec3(0.0))) && all(lessThan(fxP, vec3(1.0)))) {
          #ifdef SHADOWMAP_TYPE_PCF
            fxF = texture(directionalShadowMap[ 1 ], fxP);
          #endif
        }
        fxFar = mix(fxF, 1.0, fxIn);
      }
    }
  #endif`;

const AO = `
  if (fxOn > 0.5) {
    float fxA = FX_AO;
    reflectedLight.indirectDiffuse *= fxA;
    reflectedLight.indirectSpecular *= fxA;
    // A little in the sun too: stylised contact shade keeps things grounded.
    float fxD = mix(1.0, fxA, 0.4);
    reflectedLight.directDiffuse *= fxD;
    reflectedLight.directSpecular *= fxD;
  }`;

/**
 * Adds the extras to one compiled shader; returns false (and leaves it alone) if it can't.
 * `perVertex` looks both up once a vertex instead of once a pixel: for the grass, whose blades are
 * small and overlap many times over, that is most of the cost saved for no visible difference.
 */
function patch(shader: THREE.WebGLProgramParametersWithUniforms, perVertex: boolean): boolean {
  let vs = shader.vertexShader,
    fs = shader.fragmentShader;
  if (!vs.includes('#include <project_vertex>') || !fs.includes('#include <aomap_fragment>')) return false;
  if (fs.includes('#include <lights_fragment_begin>'))
    fs = fs.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin);
  const at = fs.indexOf(DIR_INFO);
  if (at < 0 || !fs.includes('IncidentLight directLight;')) return false;
  // The clouds dim the sun as soon as its colour is read (before its shadow and shading).
  fs =
    fs.slice(0, at + DIR_INFO.length) +
    // The far light only carries the far shadow map: skip its lighting (and its own lookup).
    '\n    directLight.color *= fxSun * fxFar;\n    directLight.visible = directLight.visible && UNROLLED_LOOP_INDEX == 0;' +
    fs.slice(at + DIR_INFO.length);
  const sun = perVertex ? 'fxVSun' : 'fxOn > 0.5 ? fxSunThrough(fxWorld) : 1.0';
  fs = fs.replace('IncidentLight directLight;', `IncidentLight directLight;\nfloat fxSun = ${sun};\n${FAR}`);
  if (perVertex) {
    fs = fs.replace(
      '#include <common>',
      '#include <common>\nuniform float fxOn; uniform float fxFarOn; varying float fxVAo; varying float fxVSun;',
    );
    vs = vs
      .replace(
        '#include <common>',
        `#include <common>\n${FX_PARS}\nvarying float fxVAo; varying float fxVSun;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n${WORLD}\nvec3 fxW = (modelMatrix * fxP).xyz;
        fxVAo = fxOn > 0.5 ? fxOcclusion(fxW) : 1.0;
        fxVSun = fxOn > 0.5 ? fxSunThrough(fxW) : 1.0;`,
      );
  } else {
    fs = fs.replace('#include <common>', `#include <common>\n${FX_PARS}\nvarying vec3 fxWorld;`);
    vs = vs
      .replace('#include <common>', '#include <common>\nvarying vec3 fxWorld;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n${WORLD}\nfxWorld = (modelMatrix * fxP).xyz;`,
      );
  }
  fs = fs.replace(
    '#include <aomap_fragment>',
    `#include <aomap_fragment>\n${AO.replace('FX_AO', perVertex ? 'fxVAo' : 'fxOcclusion(fxWorld)')}`,
  );
  shader.vertexShader = vs;
  shader.fragmentShader = fs;
  Object.assign(shader.uniforms, {
    fxOn: worldLight.on,
    fxHeight: worldLight.height,
    fxRect: worldLight.rect,
    fxAoAmt: worldLight.ao,
    fxCloud: worldLight.cloud,
    fxCloudAmt: worldLight.cloudAmount,
    fxCloudOff: worldLight.cloudOffset,
    fxCloudScale: worldLight.cloudScale,
    fxSunSlope: worldLight.sunSlope,
    fxFarOn: worldLight.farOn,
  });
  return true;
}

type Lit =
  THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial | THREE.MeshToonMaterial;
const isLit = (m: THREE.Material): m is Lit =>
  !!(
    (m as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
    (m as THREE.MeshLambertMaterial).isMeshLambertMaterial ||
    (m as THREE.MeshPhongMaterial).isMeshPhongMaterial ||
    (m as THREE.MeshToonMaterial).isMeshToonMaterial
  );

/** Patches every lit material under `root` (once each; shared materials stay patched). */
export function enhanceMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      if (!isLit(m) || m.userData.worldLight) continue;
      m.userData.worldLight = true;
      // The cache key must still tell apart materials whose own patches differ.
      const key = m.customProgramCacheKey();
      const own = m.onBeforeCompile;
      const perVertex = !!m.userData.worldLightPerVertex;
      m.onBeforeCompile = (shader, renderer) => {
        own.call(m, shader, renderer);
        patch(shader, perVertex);
      };
      m.customProgramCacheKey = () => `${key}|wl${perVertex ? 'v' : 'p'}`;
      m.needsUpdate = true;
    }
  });
}

// ------------------------------------------------------------------------------------------
// Height bake
// ------------------------------------------------------------------------------------------

const HEIGHT_VERT = `
  varying float vY;
  void main() {
    vec4 p = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
    #endif
    p = modelMatrix * p;
    vY = p.y;
    gl_Position = projectionMatrix * viewMatrix * p;
  }`;

const QUAD_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

let targets: THREE.WebGLRenderTarget[] = [];
let heightMat: THREE.ShaderMaterial | null = null;
let blurMat: THREE.ShaderMaterial | null = null;
let packMat: THREE.ShaderMaterial | null = null;
const quad = new FullScreenQuad();

function materials(): {
  height: THREE.ShaderMaterial;
  blur: THREE.ShaderMaterial;
  pack: THREE.ShaderMaterial;
} {
  heightMat ??= new THREE.ShaderMaterial({
    uniforms: { uBase: { value: 0 } },
    vertexShader: HEIGHT_VERT,
    fragmentShader:
      'uniform float uBase; varying float vY; void main(){ gl_FragColor = vec4(vY - uBase, 0.0, 0.0, 1.0); }',
    side: THREE.DoubleSide,
  });
  // 13-tap Gaussian along one axis (sigma = 3 taps).
  blurMat ??= new THREE.ShaderMaterial({
    uniforms: { tIn: { value: null }, uStep: { value: new THREE.Vector2() } },
    vertexShader: QUAD_VERT,
    fragmentShader: `uniform sampler2D tIn; uniform vec2 uStep; varying vec2 vUv;
      void main(){
        float s = 0.0, w = 0.0;
        for (int i = -6; i <= 6; i++) {
          float f = float(i);
          float k = exp(-f * f / 18.0);
          s += texture2D(tIn, vUv + uStep * f).r * k;
          w += k;
        }
        gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  packMat ??= new THREE.ShaderMaterial({
    uniforms: { tNear: { value: null }, tWide: { value: null }, uBase: { value: 0 } },
    vertexShader: QUAD_VERT,
    fragmentShader: `uniform sampler2D tNear; uniform sampler2D tWide; uniform float uBase; varying vec2 vUv;
      void main(){ gl_FragColor = vec4(texture2D(tNear, vUv).r + uBase, texture2D(tWide, vUv).r + uBase, 0.0, 1.0); }`,
    depthTest: false,
    depthWrite: false,
  });
  return { height: heightMat, blur: blurMat, pack: packMat };
}

/** Things that don't shade the ground: grass and small scatter, glass and water, effects. */
function skipInBake(o: THREE.Object3D): boolean {
  if (o.name === 'cover' || o.userData.noBake) return true;
  if ((o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) return true;
  const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  if (!(o as THREE.Mesh).isMesh || !mat) return false;
  const list = Array.isArray(mat) ? mat : [mat];
  return list.some(
    (m) => m.transparent || !m.depthWrite || (m as THREE.ShaderMaterial).isShaderMaterial || !m.visible,
  );
}

/**
 * Bakes the heights of everything under `root` round the box `min`..`max` (plus a margin), and
 * patches its materials. Called once when a hole loads (a few small draws).
 */
export function bakeGround(
  gl: THREE.WebGLRenderer,
  root: THREE.Object3D,
  min: THREE.Vector3,
  max: THREE.Vector3,
): void {
  enhanceMaterials(root);
  const margin = 9;
  const size = Math.max(max.x - min.x, max.z - min.z) + margin * 2;
  const cx = (min.x + max.x) / 2,
    cz = (min.z + max.z) / 2;
  const res = Math.min(512, Math.max(256, 2 ** Math.ceil(Math.log2(size / 0.06))));
  const texel = size / res;
  if (!targets.length || targets[0].width !== res) {
    targets.forEach((t) => t.dispose());
    const opts = {
      type: THREE.HalfFloatType,
      format: THREE.RedFormat,
      depthBuffer: false,
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
    };
    targets = [
      new THREE.WebGLRenderTarget(res, res, { ...opts, depthBuffer: true }),
      new THREE.WebGLRenderTarget(res, res, opts),
      new THREE.WebGLRenderTarget(res, res, opts),
      new THREE.WebGLRenderTarget(res, res, opts),
      // What the materials read: close and wide heights side by side, 2 bytes each.
      new THREE.WebGLRenderTarget(res, res, { ...opts, format: THREE.RGFormat }),
    ];
  }
  const [raw, tmp, near, wide, out] = targets;
  const mats = materials();
  const base = min.y - 2;

  // Heights from straight above (the highest surface wins the depth test).
  const top = max.y + 60;
  const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.1, top - base + 1);
  cam.up.set(0, 0, -1);
  cam.position.set(cx, top, cz);
  cam.lookAt(cx, base, cz);
  cam.updateMatrixWorld();

  const hidden: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && o.visible && skipInBake(o)) {
      o.visible = false;
      hidden.push(o);
    }
  });
  const parent = root.parent;
  const stage = new THREE.Scene();
  stage.overrideMaterial = mats.height;
  stage.add(root);
  mats.height.uniforms.uBase.value = base;

  const prevTarget = gl.getRenderTarget();
  const prevColor = gl.getClearColor(new THREE.Color());
  const prevAlpha = gl.getClearAlpha();
  const prevAuto = gl.autoClear;
  const prevShadow = gl.shadowMap.autoUpdate;
  try {
    gl.shadowMap.autoUpdate = false;
    gl.autoClear = true;
    gl.setClearColor(0x000000, 1);
    gl.setRenderTarget(raw);
    gl.render(stage, cam);

    const blur = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, dx: number, dy: number) => {
      mats.blur.uniforms.tIn.value = from.texture;
      mats.blur.uniforms.uStep.value.set(dx / res, dy / res);
      quad.material = mats.blur;
      gl.setRenderTarget(to);
      quad.render(gl);
    };
    // Close round: sigma about 12 cm; wider: about 60 cm more on top of that.
    const n = 0.12 / 3 / texel,
      w = 0.6 / 3 / texel;
    blur(raw, tmp, n, 0);
    blur(tmp, near, 0, n);
    blur(near, tmp, w, 0);
    blur(tmp, wide, 0, w);
    mats.pack.uniforms.tNear.value = near.texture;
    mats.pack.uniforms.tWide.value = wide.texture;
    mats.pack.uniforms.uBase.value = base;
    quad.material = mats.pack;
    gl.setRenderTarget(out);
    quad.render(gl);
  } finally {
    gl.setRenderTarget(prevTarget);
    gl.setClearColor(prevColor, prevAlpha);
    gl.autoClear = prevAuto;
    gl.shadowMap.autoUpdate = prevShadow;
    stage.remove(root);
    parent?.add(root);
    for (const o of hidden) o.visible = true;
  }
  worldLight.height.value = out.texture;
  worldLight.rect.value.set(cx - size / 2, cz - size / 2, 1 / size, 1 / size);
}
