import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { RAYS_PARS, raysUniforms } from './GodRays';
import type { AoPass } from './ao';
import { COC_GLSL, type DofPass } from './dof';
import { FLARE_GLSL } from './flare';
import type { ProbePass } from './probe';

/**
 * The screen effects, folded into as few full-screen passes as possible (each one reads and
 * writes every pixel, which is what costs on integrated GPUs):
 *
 *   scene -> [light shafts] [ambient occlusion] [depth of field] [glow] -> composite -> [SMAA]
 *         -> finish -> screen
 *
 * The first four work in small buffers of their own. `composite` lays them all on the full
 * resolution picture, adds the lens flare, grades and tone maps in one go; `finish` smooths edges
 * (FXAA), scales the picture up when it was drawn smaller than the screen, and adds the film grain.
 */

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const shader = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });

/** Levels of the glow's blur, each half the size of the one before (the first is half the picture). */
const LEVELS = 6;

/**
 * Soft glow round whatever is bright (lamps, coins, neon, the sun, glints). The bright parts are
 * shrunk step by step (13 taps, so nothing shimmers) and added back up with a tent filter. Each
 * level keeps its own share, so the glow is a tight core with a wide, faint veil round it, and the
 * shares add up to one: more levels never mean more light.
 */
export class GlowPass extends Pass {
  private readonly mips: THREE.WebGLRenderTarget[] = [];
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();

  /** @param threshold brightness (linear) where glow starts; it fades in over `knee`. */
  constructor(
    private readonly threshold = 1.0,
    private readonly knee = 0.6,
  ) {
    super();
    this.needsSwap = false;
    for (let i = 0; i < LEVELS; i++)
      this.mips.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    // Thirteen taps (Jimenez, CoD: Advanced Warfare); the first step also applies the soft
    // threshold and averages by brightness, so one hot pixel can't flicker across the screen.
    this.down = shader(
      `uniform sampler2D tInput; uniform vec2 uTexel; uniform vec2 uThreshold; uniform float uFirst; varying vec2 vUv;
      vec3 fetch(vec2 o){ return min(texture2D(tInput, vUv + o * uTexel).rgb, vec3(64.0)); }
      float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
      vec3 soft(vec3 c){
        float l = luma(c);
        float k = clamp(l - uThreshold.x + uThreshold.y, 0.0, 2.0 * uThreshold.y);
        k = k * k / (4.0 * uThreshold.y + 1e-4);
        return c * (max(k, l - uThreshold.x) / max(l, 1e-4));
      }
      void main(){
        vec3 a = fetch(vec2(-2.0, 2.0)), b = fetch(vec2(0.0, 2.0)), c = fetch(vec2(2.0, 2.0));
        vec3 d = fetch(vec2(-2.0, 0.0)), e = fetch(vec2(0.0, 0.0)), f = fetch(vec2(2.0, 0.0));
        vec3 g = fetch(vec2(-2.0, -2.0)), h = fetch(vec2(0.0, -2.0)), i = fetch(vec2(2.0, -2.0));
        vec3 j = fetch(vec2(-1.0, 1.0)), k = fetch(vec2(1.0, 1.0)), l = fetch(vec2(-1.0, -1.0)), m = fetch(vec2(1.0, -1.0));
        vec3 col;
        if (uFirst > 0.5) {
          // Five boxes, each weighted by 1 / (1 + brightness).
          vec3 g0 = (a + b + d + e) * 0.25, g1 = (b + c + e + f) * 0.25, g2 = (d + e + g + h) * 0.25, g3 = (e + f + h + i) * 0.25, g4 = (j + k + l + m) * 0.25;
          g0 = soft(g0); g1 = soft(g1); g2 = soft(g2); g3 = soft(g3); g4 = soft(g4);
          float w0 = 0.125 / (1.0 + luma(g0)), w1 = 0.125 / (1.0 + luma(g1)), w2 = 0.125 / (1.0 + luma(g2)), w3 = 0.125 / (1.0 + luma(g3)), w4 = 0.5 / (1.0 + luma(g4));
          col = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
        } else {
          col = (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125 + e * 0.125;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
      {
        tInput: { value: null },
        uTexel: { value: new THREE.Vector2() },
        uThreshold: { value: new THREE.Vector2(this.threshold, this.knee) },
        uFirst: { value: 0 },
      },
    );
    // A 3x3 tent (four bilinear taps' worth), blended onto the level above by its share.
    this.up = shader(
      `uniform sampler2D tInput; uniform vec2 uTexel; uniform float uShare; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tInput, vUv + uTexel * vec2(-1.0, -1.0)).rgb * 0.0625 + texture2D(tInput, vUv + uTexel * vec2(0.0, -1.0)).rgb * 0.125
          + texture2D(tInput, vUv + uTexel * vec2(1.0, -1.0)).rgb * 0.0625 + texture2D(tInput, vUv + uTexel * vec2(-1.0, 0.0)).rgb * 0.125
          + texture2D(tInput, vUv).rgb * 0.25 + texture2D(tInput, vUv + uTexel * vec2(1.0, 0.0)).rgb * 0.125
          + texture2D(tInput, vUv + uTexel * vec2(-1.0, 1.0)).rgb * 0.0625 + texture2D(tInput, vUv + uTexel * vec2(0.0, 1.0)).rgb * 0.125
          + texture2D(tInput, vUv + uTexel * vec2(1.0, 1.0)).rgb * 0.0625;
        gl_FragColor = vec4(c * uShare, 1.0);
      }`,
      { tInput: { value: null }, uTexel: { value: new THREE.Vector2() }, uShare: { value: 1 } },
    );
    this.up.blending = THREE.AdditiveBlending;
    this.up.transparent = true;
  }

  /** The finished glow (half resolution). */
  get texture(): THREE.Texture {
    return this.mips[0].texture;
  }

  override setSize(width: number, height: number): void {
    this.mips.forEach((m, i) => m.setSize(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))));
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    const clear = renderer.autoClear;
    const step = (mat: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) => {
      mat.uniforms.tInput.value = from.texture;
      mat.uniforms.uTexel.value.set(1 / from.width, 1 / from.height);
      this.quad.material = mat;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    };
    this.down.uniforms.uFirst.value = 1;
    step(this.down, read, this.mips[0]);
    this.down.uniforms.uFirst.value = 0;
    for (let i = 1; i < LEVELS; i++) step(this.down, this.mips[i - 1], this.mips[i]);
    // Add each level back onto the one above it. A level's share falls off with its size, so the
    // core stays tight and the far reaches stay faint.
    renderer.autoClear = false;
    this.up.uniforms.uShare.value = 0.62;
    for (let i = LEVELS - 1; i > 0; i--) step(this.up, this.mips[i], this.mips[i - 1]);
    renderer.autoClear = clear;
  }

  override dispose(): void {
    for (const m of this.mips) m.dispose();
    this.down.dispose();
    this.up.dispose();
    this.quad.dispose();
  }
}

export interface CompositeOptions {
  /** Colour grade, vignette and light shafts. */
  grade: boolean;
  /** Miniature tilt-shift blur at the top and bottom of the screen (tiers without depth of field). */
  tilt: boolean;
  /** The glow to add, if any. */
  glow: THREE.Texture | null;
  ao: AoPass | null;
  dof: DofPass | null;
  /** Lens flare and sun dirt (needs the depth, and the probe's sun visibility). */
  flare: boolean;
  /** Where the probe's results are (focus distance, sun visibility). */
  probe: ProbePass | null;
  depth: THREE.DepthTexture | null;
  camera: THREE.PerspectiveCamera;
  /** Write into a small 8-bit buffer of its own, for the finish pass to read. */
  ownTarget: boolean;
}

/**
 * Everything that goes over the finished full-resolution picture, in one pass:
 * tilt blur or depth of field, ambient occlusion, light shafts, glow and lens flare, colour grade,
 * tone mapping.
 *
 * The grade: saturation and contrast, then a split tone (shadows pushed towards cool blue,
 * highlights towards warm amber) and a soft vignette, all in linear light.
 */
export class CompositePass extends Pass {
  readonly material: THREE.RawShaderMaterial;
  readonly output: THREE.WebGLRenderTarget | null;
  private readonly quad: FullScreenQuad;

  constructor(private readonly opts: CompositeOptions) {
    super();
    this.output = opts.ownTarget ? new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }) : null;
    this.needsSwap = !opts.ownTarget;
    const defines: Record<string, string> = {
      ACES_FILMIC_TONE_MAPPING: '',
      AGX_TONE_MAPPING: '',
      NEUTRAL_TONE_MAPPING: '',
    };
    const depth = !!opts.depth && (!!opts.ao || !!opts.dof || opts.flare);
    if (opts.grade) defines.GRADE = '';
    if (opts.tilt && !opts.dof) defines.TILT = '';
    if (opts.glow) defines.GLOW = '';
    if (opts.ao && depth) defines.AO = '';
    if (opts.dof && depth) defines.DOF = '';
    if (opts.flare && depth && opts.probe) defines.FLARE = '';
    if (depth) defines.DEPTH = '';
    this.material = new THREE.RawShaderMaterial({
      defines,
      glslVersion: THREE.GLSL3,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: opts.depth },
        tGlow: { value: opts.glow },
        tAo: { value: opts.ao?.texture ?? null },
        tFar: { value: opts.dof?.far ?? null },
        tNear: { value: opts.dof?.near ?? null },
        tProbe: { value: opts.probe?.texture ?? null },
        uAoRes: { value: new THREE.Vector2(1, 1) },
        uAoTint: { value: new THREE.Vector3(0.5, 0.58, 0.8) },
        // Strength, power, and the distance (m) over which it fades away.
        uAo: { value: new THREE.Vector3(0.9, 1.4, 60) },
        uCocPx: { value: new THREE.Vector2(10, 8) },
        uZ: { value: new THREE.Vector2(0.05, 600) },
        uGlow: { value: 0.13 },
        uSunUv: { value: new THREE.Vector4(0, 0, 0, 0) },
        uSunColor: { value: new THREE.Color('#ffd9a0') },
        uFlare: { value: 0.5 },
        uTone: { value: 0 },
        toneMappingExposure: { value: 1 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uRadius: { value: 3 },
        uFocus: { value: 0.47 },
        uBand: { value: 0.2 },
        uVignette: { value: 0.34 },
        uSaturation: { value: 1.08 },
        uContrast: { value: 1.12 },
        uWarm: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
        uShadowTint: { value: new THREE.Vector3(0.86, 0.95, 1.12) },
        uHighTint: { value: new THREE.Vector3(1.08, 1.0, 0.88) },
        uSplit: { value: 1 },
        uDebug: { value: 0 },
        ...raysUniforms(),
      },
      vertexShader: `precision highp float; in vec3 position; in vec2 uv; ${VERT.replace('varying', 'out')}`,
      fragmentShader: `precision highp float; precision highp sampler2D;
        #define texture2D texture
        uniform sampler2D tDiffuse; in vec2 vUv; layout(location = 0) out highp vec4 fragColor;
        #include <tonemapping_pars_fragment>
        #include <colorspace_pars_fragment>
        uniform float uTone; uniform int uDebug;
        uniform vec2 uZ; uniform vec2 uRes;
        #ifdef DEPTH
          uniform sampler2D tDepth;
          float linZ(float d) { return uZ.x * uZ.y / (uZ.y - d * (uZ.y - uZ.x)); }
        #endif
        #ifdef AO
          uniform sampler2D tAo; uniform vec2 uAoRes; uniform vec3 uAoTint; uniform vec3 uAo;
          // Ambient occlusion, upsampled in depth: of the four nearest texels, those at the pixel's
          // own distance count most, so the shade never creeps over an edge.
          float aoAt(vec2 uv, float z) {
            vec2 tc = uv * uAoRes - 0.5;
            ivec2 i0 = ivec2(floor(tc));
            vec2 f = tc - vec2(i0);
            ivec2 hi = ivec2(uAoRes) - 1;
            float sum = 0.0, wsum = 0.0;
            for (int k = 0; k < 4; k++) {
              ivec2 o = ivec2(k & 1, k >> 1);
              vec2 s = texelFetch(tAo, clamp(i0 + o, ivec2(0), hi), 0).xy;
              vec2 bw = mix(1.0 - f, f, vec2(o));
              float w = bw.x * bw.y * (1.0 / (0.01 + abs(s.y - z) / (0.04 * z + 0.05)));
              sum += s.x * w;
              wsum += w;
            }
            return sum / wsum;
          }
        #endif
        #ifdef DOF
          uniform sampler2D tFar; uniform sampler2D tNear; uniform vec2 uCocPx;
          ${COC_GLSL}
        #endif
        #if defined(FLARE) || defined(DOF)
          uniform sampler2D tProbe;
        #endif
        #ifdef GLOW
          uniform sampler2D tGlow; uniform float uGlow;
        #endif
        #ifdef FLARE
          uniform vec4 uSunUv; uniform vec3 uSunColor; uniform float uFlare;
          ${FLARE_GLSL}
        #endif
        #ifdef TILT
          uniform float uRadius; uniform float uFocus; uniform float uBand;
        #endif
        #ifdef GRADE
          uniform float uVignette; uniform float uSaturation; uniform float uContrast; uniform vec3 uWarm;
          uniform vec3 uShadowTint; uniform vec3 uHighTint; uniform float uSplit;
          ${RAYS_PARS}
        #endif

        vec3 toneMap(vec3 c) {
          if (uTone < 0.5) return ACESFilmicToneMapping(c);
          if (uTone < 1.5) return NeutralToneMapping(c);
          if (uTone < 2.5) return AgXToneMapping(c);
          // Narkowicz's ACES fit, per channel: keeps saturated colours saturated.
          return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
        }

        void main(){
          vec3 c = texture(tDiffuse, vUv).rgb;
          #ifdef DEPTH
            float z = linZ(texture(tDepth, vUv).x);
          #endif
          #ifdef DOF
            {
              float F = texelFetch(tProbe, ivec2(0, 0), 0).x;
              float coc = cocPx(z, F, uCocPx);
              vec4 far = texture(tFar, vUv);
              c = mix(c, far.rgb, smoothstep(0.4, 2.0, coc) * far.a);
              vec4 near = texture(tNear, vUv);
              c = mix(c, near.rgb, near.a);
              if (uDebug == 2) { fragColor = vec4(vec3(coc > 0.0 ? coc / uCocPx.x : 0.0, 0.0, coc < 0.0 ? -coc / uCocPx.y : 0.0), 1.0); return; }
            }
          #endif
          #ifdef TILT
            float blur = smoothstep(uBand, uBand + 0.38, abs(vUv.y - uFocus));
            if (blur > 0.02) {
              for (int i = 0; i < 8; i++) {
                float a = float(i) * 2.39996;
                float r = sqrt((float(i) + 0.5) / 8.0);
                c += texture(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * blur * uRadius / uRes).rgb;
              }
              c /= 9.0;
            }
          #endif
          #ifdef AO
            {
              float ao = pow(aoAt(vUv, z), uAo.y);
              // Not on the sky, nor on far haze, and less on very bright things (lamps, neon).
              float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
              float k = uAo.x * (1.0 - smoothstep(uAo.z * 0.4, uAo.z, z)) * (1.0 - smoothstep(2.5, 8.0, luma));
              if (uDebug == 1) { fragColor = vec4(vec3(mix(1.0, ao, k)), 1.0); return; }
              // Shade is a cool, deep tint rather than black, so colour stays alive in the corners.
              c *= mix(vec3(1.0), mix(uAoTint, vec3(1.0), ao), k);
            }
          #endif
          #ifdef FLARE
            float sunVis = texelFetch(tProbe, ivec2(1, 0), 0).x;
          #endif
          #ifdef GLOW
            vec3 glow = texture(tGlow, vUv).rgb * uGlow;
            #ifdef FLARE
              glow *= dirtGain(vUv, uSunUv, sunVis, uRes);
            #endif
            c += glow;
          #endif
          #ifdef FLARE
            c += flare(vUv, uSunUv, uSunColor, uFlare, sunVis, uRes);
          #endif
          #ifdef GRADE
            c = applyRays(c, vUv);
            float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
            c = mix(vec3(l), c, uSaturation);
            c = max(vec3(0.0), (c - 0.18) * uContrast + 0.18);
            // Split tone by brightness (linear light: 0.04 is deep shade, 0.6 is sunlit).
            float kt = smoothstep(0.03, 0.55, l);
            c *= mix(vec3(1.0), mix(uShadowTint, uHighTint, kt), uSplit);
            c *= uWarm;
            float v = smoothstep(0.95, 0.25, length(vUv - 0.5) * 1.3);
            c *= mix(1.0 - uVignette, 1.0, v);
          #endif
          fragColor = sRGBTransferOETF(vec4(toneMap(c), 1.0));
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  get uniforms(): Record<string, THREE.IUniform> {
    return this.material.uniforms;
  }

  override setSize(width: number, height: number): void {
    this.output?.setSize(width, height);
    this.uniforms.uRes.value.set(width, height);
    // The blur keeps its apparent size whatever the screen's height.
    this.uniforms.uRadius.value = (3.2 * height) / 900;
    // Depth of field, in pixels: about 0.8% of the picture's height.
    this.uniforms.uCocPx.value.set(height * 0.0095, height * 0.008);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    const u = this.uniforms;
    u.tDiffuse.value = read.texture;
    u.toneMappingExposure.value = renderer.toneMappingExposure;
    u.uZ.value.set(this.opts.camera.near, this.opts.camera.far);
    if (this.opts.ao) u.uAoRes.value.set(this.opts.ao.width, this.opts.ao.height);
    if (this.opts.probe) {
      u.tProbe.value = this.opts.probe.texture;
      this.opts.probe.sunUv(u.uSunUv.value as THREE.Vector4);
    }
    if (this.opts.dof) {
      u.tFar.value = this.opts.dof.far;
      u.tNear.value = this.opts.dof.near;
    }
    renderer.setRenderTarget(this.renderToScreen ? null : (this.output ?? write));
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.output?.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

/**
 * Edge smoothing and film grain on the finished picture. The grain goes on after the smoothing,
 * so it stays crisp: a fresh pattern every frame, about one screen pixel big, strongest in the
 * midtones.
 */
export class FinishPass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  /** @param source where to read the picture from (default: the composer's current buffer). */
  constructor(private readonly source: THREE.WebGLRenderTarget | null) {
    super();
    const fxaa = FXAAShader.fragmentShader.replace('void main()', 'void fxaaOnly()');
    this.material = shader(
      `${fxaa.replace('gl_FragColor = ApplyFXAA( tDiffuse, resolution.xy, vUv );', '')}
      uniform float uFxaa; uniform float uAmount; uniform float uTime; uniform float uSize;
      float hash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      void main(){
        vec4 c = uFxaa > 0.5 ? ApplyFXAA(tDiffuse, resolution.xy, vUv) : texture2D(tDiffuse, vUv);
        if (uAmount > 0.0) {
          vec2 px = floor(vUv / resolution / uSize);
          float n = hash(vec3(px, uTime)) + hash(vec3(px + 17.0, uTime + 3.0)) - 1.0;
          float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          c.rgb += n * uAmount * (0.4 + 0.6 * (1.0 - abs(l - 0.5) * 1.5));
        }
        gl_FragColor = c;
      }`,
      {
        tDiffuse: { value: null },
        resolution: { value: new THREE.Vector2(1, 1) },
        uFxaa: { value: 0 },
        uAmount: { value: 0 },
        uTime: { value: 0 },
        uSize: { value: 1 },
      },
    );
    this.quad = new FullScreenQuad(this.material);
  }

  get uniforms(): Record<string, THREE.IUniform> {
    return this.material.uniforms;
  }

  override setSize(width: number, height: number): void {
    this.uniforms.resolution.value.set(1 / width, 1 / height);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    this.uniforms.tDiffuse.value = (this.source ?? read).texture;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.quad.dispose();
  }
}
