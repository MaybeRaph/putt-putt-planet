import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { type FrameHook, beforeScene } from './scenePass';
import { bakeCloudNoise, cloudNoise } from './cloudNoise';

/**
 * Volumetric clouds (v2.0). A slab of cumulus is ray-marched in a small picture (a quarter or a
 * third of the screen's size, only where the view points above the horizon), once a frame in a
 * `beforeScene` hook. Each frame is jittered and blended into the last one (reprojected by the
 * camera's turn alone: the clouds are kilometres away, so moving the camera moves nothing), which
 * is what turns a handful of steps into soft, clean shapes. The sky dome looks the picture up by
 * direction and puts it over the sky, so hills and trees cover the clouds by ordinary depth tests,
 * and the water's mirror can read it too.
 *
 * Style over physics: flat dark-ish bases, bright round tops, a cool shade colour in the hollows,
 * and a bright silver lining towards the sun. The light comes from the sky's own colours, so the
 * same clouds turn gold at dusk, grey in a storm and moonlit at night.
 */

export interface CloudStyle {
  /** Slab altitudes above the camera, metres. */
  base: number;
  top: number;
  /** Fraction of the sky under cloud, 0..1. */
  cover: number;
  /** Thickness of the cloud (extinction scale): high = dense and dark underneath. */
  density: number;
  /** 0 round cumulus .. 1 long streaks along the wind (stretches the noise, flattens the tops). */
  bands: number;
  /** How much the fine noise eats the edges, 0..1. */
  erode: number;
  /** Silver lining towards the sun, 0..2. */
  silver: number;
  /** Drift speed as a multiple of the breeze. */
  speed: number;
  /** Size of the clouds: noise tile in metres. */
  tile: number;
}

/** The sky's colours and sun, shared by reference (they change while the sun drifts). */
export interface CloudLight {
  sunDir: THREE.Vector3;
  /** The horizon haze that distant clouds melt into. */
  haze: THREE.Color;
  /** Colour of the shaded hollows and bases (the sky's light, in shadow). */
  shade: THREE.Color;
  /** Colour of the sunlit tops: the sun's tint on white, as bright as the sun is. */
  lit: THREE.Color;
}

/** Cloud steps and sun steps per tier, and the picture's size relative to the screen's. */
const QUALITY = {
  1: { steps: 36, light: 3, scale: 0.25 },
  2: { steps: 52, light: 4, scale: 0.34 },
} as const;

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const CLOUD_DENSITY_GLSL = /* glsl */ `
float cnRemap(float v, float a, float b, float c, float d){ return c + (clamp(v, a, b) - a) / max(b - a, 1e-4) * (d - c); }
float cnHg(float c, float g){ return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5); }
`;

export const CLOUD_FRAG = /* glsl */ `
precision highp float;
uniform sampler3D uShape; uniform sampler3D uDetail; uniform sampler2D uHist;
uniform vec2 uRes; uniform vec2 uJitter; uniform float uFrame; uniform float uBlend;
uniform mat4 uProjInv; uniform mat4 uCamWorld; uniform mat4 uPrevVP;
uniform vec3 uSunDir; uniform vec3 uHaze;
uniform vec3 uShade; uniform vec3 uLit;
uniform float uBase; uniform float uTop; uniform float uCover; uniform float uDensity;
uniform float uBands; uniform float uErode; uniform float uSilver; uniform float uTile;
uniform vec2 uOff; uniform float uEvolve; uniform vec2 uWind; uniform float uFar;
varying vec2 vUv;
${CLOUD_DENSITY_GLSL}


// Density 0..1 of the cloud at p (camera at the origin; y is height above it). 'full' adds the fine erosion.
float cloudAt(vec3 p, bool full){
  float hf = (p.y - uBase) / (uTop - uBase);
  if (hf <= 0.0 || hf >= 1.0) return 0.0;
  // Streaks run along the wind: squeeze the noise across it.
  vec2 a = vec2(dot(p.xz, uWind), dot(p.xz, vec2(-uWind.y, uWind.x)));
  a.x *= mix(1.0, 0.28, uBands);
  vec3 q = vec3(a.x + uOff.x, p.y * mix(1.0, 1.6, uBands), a.y + uOff.y) / uTile;
  q.y += uEvolve;
  // Where the sky is clear or thick, on a scale much larger than a single cloud.
  float m = texture(uShape, vec3(q.xz * 0.23 + 0.31, 0.5 + q.y * 0.1)).r;
  float cov = clamp(uCover + (m - 0.25) * 1.3, 0.0, 1.0);
  if (cov <= 0.001) return 0.0;
  vec4 s = texture(uShape, q);
  float fbm = s.g * 0.625 + s.b * 0.25 + s.a * 0.125;
  float n = s.r * 0.55 + fbm * 0.95;
  // Height profile: a flat base, a round top that climbs higher where the sky is thicker.
  float prof = smoothstep(0.0, 0.06 + 0.1 * uBands, hf) * smoothstep(1.0, 0.2 + 0.6 * cov, hf);
  n *= mix(0.55, 1.0, prof) * prof;
  float thr = 1.08 - 0.5 * cov;
  float d = smoothstep(thr, thr + 0.07, n);
  if (full && d > 0.0) {
    vec3 dn = texture(uDetail, q * 3.1 + vec3(0.0, 0.0, uEvolve * 2.0)).rgb;
    float df = dn.r * 0.625 + dn.g * 0.25 + dn.b * 0.125;
    d = clamp(d - (1.0 - df) * uErode * 0.5 * (1.0 - 0.6 * d), 0.0, 1.0);
  }
  return d;
}
void main(){
  vec2 px = gl_FragCoord.xy + uJitter;
  vec2 ndc = px / uRes * 2.0 - 1.0;
  vec3 vd = (uProjInv * vec4(ndc, 1.0, 1.0)).xyz;
  vec3 dir = normalize(mat3(uCamWorld) * vd);

  // Last frame's answer for the same direction.
  vec4 pc = uPrevVP * vec4(dir, 0.0);
  vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
  bool ok = pc.w > 0.0 && puv.x > 0.0 && puv.x < 1.0 && puv.y > 0.0 && puv.y < 1.0;
  vec4 hist = ok ? texture(uHist, puv) : vec4(0.0);

  vec4 res = vec4(0.0);
  float y = dir.y;
  float t0 = uBase / max(y, 1e-3);
  if (y > 0.02 && t0 < uFar) {
    float t1 = min(uTop / y, uFar);
    float dt = (t1 - t0) / float(STEPS);
    // Interleaved gradient noise, shifted by the golden ratio every frame.
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.61803398);
    float t = t0 + dt * jit;
    float cosS = dot(dir, uSunDir);
    float phase = 1.0 + uSilver * 0.35 * cnHg(cosS, 0.7);
    float T = 1.0;
    vec3 L = vec3(0.0);
    float tw = 0.0, tsum = 0.0;
    float lstep = clamp(uTile * 0.016, 40.0, 200.0);
    for (int i = 0; i < STEPS; i++) {
      vec3 p = dir * t;
      float d = cloudAt(p, true);
      if (d > 0.003) {
        // Optical depth towards the sun, a few growing steps (hollows in the cloud lie in its own shade).
        float od = 0.0;
        for (int k = 0; k < LSTEPS; k++) {
          float s = lstep * (float(k) * float(k) * 0.9 + 0.6 + jit * 0.4);
          od += cloudAt(p + uSunDir * s, k == 0) * s;
        }
        float hf = clamp((p.y - uBase) / (uTop - uBase), 0.0, 1.0);
        float beer = exp(-od * uDensity * 4.0 * 0.001);
        // A little multiple scattering: deep cloud still glows, just less.
        float lit = beer + 0.18 * exp(-od * uDensity * 4.0 * 0.00025) * (1.0 - beer);
        // A soft painted step between light and shade.
        lit = smoothstep(0.06, 0.8, lit);
        vec3 shadeC = uShade * mix(0.8, 1.2, smoothstep(0.0, 0.9, hf));
        vec3 S = mix(shadeC, uLit * phase, lit);
        float sigma = d * dt * uDensity * 0.0035;
        float a = 1.0 - exp(-sigma);
        L += T * a * S;
        tw += T * a * t;
        tsum += T * a;
        T *= 1.0 - a;
        if (T < 0.015) break;
      }
      t += dt;
    }
    float opacity = 1.0 - T;
    if (opacity > 0.001) {
      float tm = tw / max(tsum, 1e-4);
      // Distance melts clouds into the horizon haze, and they thin out before the far limit.
      float fade = 1.0 - exp(-tm / 11000.0);
      vec3 col = L / opacity;
      col = mix(col, uHaze, fade * 0.8);
      opacity *= 1.0 - smoothstep(0.6, 1.0, tm / uFar);
      res = vec4(col * opacity, opacity);
    }
  }
  gl_FragColor = mix(res, hist, ok ? 1.0 - uBlend : 0.0);
}`;

export class Clouds {
  /** What the sky dome reads (shared uniform objects: set once, updated in place). */
  readonly uniforms = {
    uCloudTex: { value: null as THREE.Texture | null },
    uCloudVP: { value: new THREE.Matrix4() },
    uCloudOn: { value: 0 },
  };
  private tier: 0 | 1 | 2 = 0;
  private style: CloudStyle | null = null;
  private targets: THREE.WebGLRenderTarget[] = [];
  private flip = 0;
  private frame = 0;
  private size = new THREE.Vector2();
  private fresh = 0;
  private quad: FullScreenQuad | null = null;
  private mat: THREE.ShaderMaterial | null = null;
  private readonly prevVP = new THREE.Matrix4();
  private readonly view = new THREE.Matrix4();
  private distance = 0;
  private evolve = 0;
  private readonly wind = new THREE.Vector2(1, 0);
  private readonly hook = (f: FrameHook): void => this.draw(f);

  constructor(private readonly light: CloudLight) {}

  /** 0 = no volumetric clouds (the dome paints its own). */
  setTier(gl: THREE.WebGLRenderer, tier: 0 | 1 | 2): void {
    this.tier = tier;
    this.release();
    if (tier === 0) return;
    bakeCloudNoise(gl);
    const n = cloudNoise();
    const q = QUALITY[tier];
    this.mat = new THREE.ShaderMaterial({
      defines: { STEPS: q.steps, LSTEPS: q.light },
      uniforms: {
        uShape: { value: n.shape },
        uDetail: { value: n.detail },
        uHist: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) },
        uJitter: { value: new THREE.Vector2() },
        uFrame: { value: 0 },
        uBlend: { value: 1 },
        uProjInv: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uPrevVP: { value: new THREE.Matrix4() },
        uSunDir: { value: this.light.sunDir },
        uHaze: { value: this.light.haze },
        uShade: { value: this.light.shade },
        uLit: { value: this.light.lit },
        uBase: { value: 1100 },
        uTop: { value: 2400 },
        uCover: { value: 0.5 },
        uDensity: { value: 1 },
        uBands: { value: 0 },
        uErode: { value: 0.5 },
        uSilver: { value: 1 },
        uTile: { value: 6500 },
        uOff: { value: new THREE.Vector2() },
        uEvolve: { value: 0 },
        uWind: { value: new THREE.Vector2(1, 0) },
        uFar: { value: 30000 },
      },
      vertexShader: VERT,
      fragmentShader: CLOUD_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat);
    this.size.set(0, 0);
    this.refresh();
    beforeScene.add(this.hook);
  }

  /** New look (world or mood): restarts the blend so the old clouds do not smear into the new. */
  setStyle(style: CloudStyle | null): void {
    this.style = style;
    this.uniforms.uCloudOn.value = style && this.tier > 0 && style.cover > 0 ? 1 : 0;
    this.refresh();
  }

  /** Where the clouds are: metres of drift along the wind, and how far they have changed shape. */
  setMotion(distance: number, evolve: number, wind: THREE.Vector2): void {
    this.distance = distance;
    this.evolve = evolve;
    if (wind.lengthSq() > 1e-6) this.wind.copy(wind).normalize();
  }

  private refresh(): void {
    this.fresh = 0;
    const u = this.mat?.uniforms;
    const s = this.style;
    if (!u || !s) return;
    u.uBase.value = s.base;
    u.uTop.value = s.top;
    u.uCover.value = s.cover;
    u.uDensity.value = s.density;
    u.uBands.value = s.bands;
    u.uErode.value = s.erode;
    u.uSilver.value = s.silver;
    u.uTile.value = s.tile;
    u.uFar.value = 30000;
  }

  private release(): void {
    beforeScene.delete(this.hook);
    for (const t of this.targets) t.dispose();
    this.targets = [];
    this.quad?.dispose();
    this.mat?.dispose();
    this.quad = null;
    this.mat = null;
    this.uniforms.uCloudTex.value = null;
    this.uniforms.uCloudOn.value = 0;
  }

  /** Make sure both pictures are as big as the screen needs; false if the screen is not ready. */
  private fit(gl: THREE.WebGLRenderer): boolean {
    const q = QUALITY[this.tier as 1 | 2];
    const full = gl.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(2, Math.ceil(full.x * q.scale)),
      h = Math.max(2, Math.ceil(full.y * q.scale));
    if (this.size.x === w && this.size.y === h && this.targets.length) return true;
    for (const t of this.targets) t.dispose();
    this.targets = [0, 1].map(
      () =>
        new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: false,
        }),
    );
    this.size.set(w, h);
    this.fresh = 0;
    return true;
  }

  private draw(f: FrameHook): void {
    const { mat, quad, style } = this;
    if (!mat || !quad || !style || this.uniforms.uCloudOn.value < 0.5 || this.tier === 0) return;
    const { gl, camera } = f;
    this.fit(gl);
    camera.updateMatrixWorld();
    const [read, write] = this.flip ? [this.targets[1], this.targets[0]] : [this.targets[0], this.targets[1]];
    const u = mat.uniforms;
    // The camera's turn alone (position removed): the clouds are too far away to be moved by walking.
    this.view.copy(camera.matrixWorldInverse).setPosition(0, 0, 0);
    this.prevVP.copy(this.uniforms.uCloudVP.value);
    this.uniforms.uCloudVP.value.multiplyMatrices(camera.projectionMatrix, this.view);
    // 2 3 5 8 jitter (Halton) over eight frames, in pixels.
    const n = this.frame % 8;
    u.uJitter.value.set(halton(n + 1, 2) - 0.5, halton(n + 1, 3) - 0.5);
    u.uFrame.value = this.frame++;
    u.uRes.value.copy(this.size);
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uPrevVP.value.copy(this.prevVP);
    u.uHist.value = read.texture;
    // Running average over the first frames after a change, then a steady 1/6 blend.
    u.uBlend.value = Math.max(1 / 6, 1 / (this.fresh + 1));
    this.fresh++;
    // Noise offsets: the clouds travel along +wind (the same way their shadows do on the ground).
    u.uOff.value.set(-this.distance, 0);
    u.uWind.value.copy(this.wind);
    u.uEvolve.value = this.evolve;
    const prev = gl.getRenderTarget();
    const auto = gl.autoClear;
    try {
      gl.autoClear = false;
      gl.setRenderTarget(write);
      quad.render(gl);
    } finally {
      gl.setRenderTarget(prev);
      gl.autoClear = auto;
    }
    this.uniforms.uCloudTex.value = write.texture;
    this.flip ^= 1;
  }

  dispose(): void {
    this.release();
  }
}

function halton(i: number, b: number): number {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
}
