import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { RAYS_PARS, raysUniforms } from './GodRays';

/**
 * The screen effects, folded into as few full-screen passes as possible (each one reads and
 * writes every pixel, which is what costs on integrated GPUs):
 *
 *   scene -> [light shafts] -> [glow] -> composite -> finish -> screen
 *
 * Shafts and glow work in small buffers of their own. `composite` does the miniature blur, adds
 * both, grades and tone maps in one go; `finish` smooths edges (FXAA) and adds the film grain.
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

/** Levels of the glow's blur, each half the size of the one before. */
const LEVELS = 4;

/**
 * Soft glow round whatever is brighter than the threshold (lamps, coins, neon, glints). The
 * bright parts are shrunk step by step and added back up, all well below screen resolution.
 */
export class GlowPass extends Pass {
  private readonly mips: THREE.WebGLRenderTarget[] = [];
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();

  constructor(private readonly threshold = 1.2) {
    super();
    this.needsSwap = false;
    for (let i = 0; i < LEVELS; i++)
      this.mips.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    // Four bilinear taps; on the first step only what clears the threshold is kept.
    this.down = shader(
      `uniform sampler2D tInput; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
      vec3 tap(vec2 o){
        vec3 c = min(texture2D(tInput, vUv + o * uTexel).rgb, vec3(24.0));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        return uThreshold > 0.0 ? c * smoothstep(uThreshold, uThreshold + 0.15, l) : c;
      }
      void main(){
        gl_FragColor = vec4((tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, -1.0))) * 0.25, 1.0);
      }`,
      { tInput: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: threshold } },
    );
    this.up = shader(
      `uniform sampler2D tInput; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tInput, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tInput, vUv + uTexel * vec2(0.5, -0.5)).rgb
          + texture2D(tInput, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tInput, vUv + uTexel * vec2(0.5, 0.5)).rgb;
        gl_FragColor = vec4(c * 0.25, 1.0);
      }`,
      { tInput: { value: null }, uTexel: { value: new THREE.Vector2() } },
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
    this.down.uniforms.uThreshold.value = this.threshold;
    step(this.down, read, this.mips[0]);
    this.down.uniforms.uThreshold.value = 0;
    for (let i = 1; i < LEVELS; i++) step(this.down, this.mips[i - 1], this.mips[i]);
    // Add each level back onto the one above it.
    renderer.autoClear = false;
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
  /** Miniature tilt-shift blur at the top and bottom of the screen. */
  tilt: boolean;
  /** The glow to add, if any. */
  glow: THREE.Texture | null;
  /** Write into a small 8-bit buffer of its own, for the finish pass to read. */
  ownTarget: boolean;
}

/**
 * Tilt blur, glow, light shafts, colour grade and tone mapping in one pass.
 *
 * The grade: saturation and contrast, then a golden-hour split tone (shadows pushed towards cool
 * teal-blue, highlights towards warm amber) and a soft vignette, all in linear light.
 */
export class CompositePass extends Pass {
  readonly material: THREE.RawShaderMaterial;
  readonly output: THREE.WebGLRenderTarget | null;
  private readonly quad: FullScreenQuad;

  constructor(opts: CompositeOptions) {
    super();
    this.output = opts.ownTarget ? new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }) : null;
    this.needsSwap = !opts.ownTarget;
    const defines: Record<string, string> = { ACES_FILMIC_TONE_MAPPING: '' };
    if (opts.grade) defines.GRADE = '';
    if (opts.tilt) defines.TILT = '';
    if (opts.glow) defines.GLOW = '';
    this.material = new THREE.RawShaderMaterial({
      defines,
      uniforms: {
        tDiffuse: { value: null },
        tGlow: { value: opts.glow },
        uGlow: { value: 0.13 },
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
        ...raysUniforms(),
      },
      vertexShader: `precision highp float; attribute vec3 position; attribute vec2 uv; ${VERT}`,
      fragmentShader: `precision highp float;
        uniform sampler2D tDiffuse; varying vec2 vUv;
        #include <tonemapping_pars_fragment>
        #include <colorspace_pars_fragment>
        #ifdef GLOW
          uniform sampler2D tGlow; uniform float uGlow;
        #endif
        #ifdef TILT
          uniform vec2 uRes; uniform float uRadius; uniform float uFocus; uniform float uBand;
        #endif
        #ifdef GRADE
          uniform float uVignette; uniform float uSaturation; uniform float uContrast; uniform vec3 uWarm;
          uniform vec3 uShadowTint; uniform vec3 uHighTint; uniform float uSplit;
          ${RAYS_PARS}
        #endif
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          #ifdef TILT
            float blur = smoothstep(uBand, uBand + 0.38, abs(vUv.y - uFocus));
            if (blur > 0.02) {
              for (int i = 0; i < 8; i++) {
                float a = float(i) * 2.39996;
                float r = sqrt((float(i) + 0.5) / 8.0);
                c += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * blur * uRadius / uRes).rgb;
              }
              c /= 9.0;
            }
          #endif
          #ifdef GLOW
            c += texture2D(tGlow, vUv).rgb * uGlow;
          #endif
          #ifdef GRADE
            c = applyRays(c, vUv);
            float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
            c = mix(vec3(l), c, uSaturation);
            c = max(vec3(0.0), (c - 0.18) * uContrast + 0.18);
            // Split tone by brightness (linear light: 0.04 is deep shade, 0.6 is sunlit).
            float k = smoothstep(0.03, 0.55, l);
            c *= mix(vec3(1.0), mix(uShadowTint, uHighTint, k), uSplit);
            c *= uWarm;
            float v = smoothstep(0.95, 0.25, length(vUv - 0.5) * 1.3);
            c *= mix(1.0 - uVignette, 1.0, v);
          #endif
          gl_FragColor = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0));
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
    this.uniforms.uRadius.value = (3.2 * height) / Math.max(1, window.innerHeight);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    this.uniforms.tDiffuse.value = read.texture;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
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
