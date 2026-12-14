import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import type { ProbePass } from './probe';

/**
 * Depth of field like a miniature photograph (v2.0). The camera is focused on the ball
 * (`Renderer.focus`) with a wide sharp range: the course, from a little nearer than the ball to
 * well past the cup, stays crisp. Only things much nearer (the grass at the edge of the picture)
 * and the far distance (the trees behind, the mountains) go soft.
 *
 * Done the way big games do it, in a few small steps, all in linear HDR light so bright points
 * turn into proper round bokeh:
 *   1. prefilter: the picture at half size with each pixel's blur size (the circle of confusion,
 *      "coc": negative in front of the focus, positive behind it) in its alpha;
 *   2. tiles: the largest blur in each neighbourhood, so every pixel knows how far to look;
 *   3. gather: every pixel collects the pixels round it whose own blur reaches it, in two layers.
 *      Far things never take colour from sharp things in front of them (no halos round the ball),
 *      near things spread over what lies behind (the blur bleeds over edges, as it should).
 * The composite pass mixes the two layers over the sharp picture by the pixel's own blur size.
 */

/** The blur size of a point `z` metres away, in screen pixels (negative: in front of the focus F). */
/**
 * The largest blur behind and in front of the focus, as a share of the picture's height. Behind it
 * is slight: the view is the postcard, and only the foreground goes really soft.
 */
export const COC_FAR = 0.0035;
export const COC_NEAR = 0.008;

export const COC_GLSL = `
  float cocPx(float z, float F, vec2 maxPx) {
    float nearT = 1.0 - smoothstep(F * 0.1, F * 0.6, z);
    float farT = smoothstep(F * 4.0 + 6.0, F * 11.0 + 18.0, z);
    return farT * maxPx.x - nearT * maxPx.y;
  }`;

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const HEAD = `
  precision highp float;
  uniform sampler2D tProbe; uniform vec2 uZ; uniform vec2 uCocPx;
  varying vec2 vUv;
  float linZ(float d) { return uZ.x * uZ.y / (uZ.y - d * (uZ.y - uZ.x)); }
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  ${COC_GLSL}`;

const PREFILTER = `${HEAD}
  uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uTexel;
  vec3 tap(vec2 o) { return min(textureLod(tColor, vUv + o * uTexel, 0.0).rgb, vec3(64.0)); }
  void main() {
    float F = texelFetch(tProbe, ivec2(0, 0), 0).x;
    // 4x4 full-resolution pixels (four bilinear taps), averaged by 1 / (1 + brightness).
    vec3 a = tap(vec2(-1.0, -1.0)), b = tap(vec2(1.0, -1.0)), c = tap(vec2(-1.0, 1.0)), d = tap(vec2(1.0, 1.0));
    float wa = 1.0 / (1.0 + luma(a)), wb = 1.0 / (1.0 + luma(b)), wc = 1.0 / (1.0 + luma(c)), wd = 1.0 / (1.0 + luma(d));
    vec3 col = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
    // The blur size of the four pixels in the middle, averaged.
    float coc = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i & 1, i >> 1) - 0.5;
      coc += cocPx(linZ(textureLod(tDepth, vUv + o * uTexel, 0.0).x), F, uCocPx);
    }
    gl_FragColor = vec4(col, coc * 0.25);
  }`;

/** Largest far blur (x) and largest near blur (y) in each tile of 4x4 pixels, then in 3x3 tiles. */
const TILES_A = `${HEAD}
  uniform sampler2D tPre;
  void main() {
    ivec2 base = ivec2(gl_FragCoord.xy) * 4;
    ivec2 hi = textureSize(tPre, 0) - 1;
    float far = 0.0, near = 0.0;
    for (int y = 0; y < 4; y++)
      for (int x = 0; x < 4; x++) {
        float c = texelFetch(tPre, min(base + ivec2(x, y), hi), 0).a;
        far = max(far, c);
        near = min(near, c);
      }
    gl_FragColor = vec4(far, near, 0.0, 1.0);
  }`;

const TILES_B = `${HEAD}
  uniform sampler2D tTile;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(tTile, 0) - 1;
    float far = 0.0, near = 0.0;
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec2 c = texelFetch(tTile, clamp(p + ivec2(x, y), ivec2(0), hi), 0).xy;
        far = max(far, c.x);
        near = min(near, c.y);
      }
    gl_FragColor = vec4(far, near, 0.0, 1.0);
  }`;

const GATHER = `${HEAD}
  layout(location = 0) out highp vec4 oFar;
  layout(location = 1) out highp vec4 oNear;
  uniform sampler2D tPre; uniform sampler2D tTile; uniform vec2 uTexel; uniform float uBokeh;
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec4 c0 = texture2D(tPre, vUv);
    vec2 tile = texture2D(tTile, vUv).xy * 0.5;  // in half-resolution pixels
    float Rf = tile.x, Rn = -tile.y;
    float R = max(Rf, Rn);
    if (R < 0.6) { oFar = vec4(c0.rgb, 0.0); oNear = vec4(0.0); return; }
    float spacing = sqrt(3.14159 / float(TAPS)) * R;
    float lod = max(log2(spacing), 0.0);
    float rot = ign(gl_FragCoord.xy) * 6.2832;
    // The pixel itself belongs to the far layer.
    vec3 farAcc = c0.rgb; float farW = 1.0;
    vec3 nearAcc = vec3(0.0); float nearW = 0.0, cover = 0.0;
    for (int i = 0; i < TAPS; i++) {
      float r = sqrt((float(i) + 0.5) / float(TAPS));
      float th = float(i) * 2.39996 + rot;
      vec2 o = vec2(cos(th), sin(th)) * r * R;
      float dist = r * R;
      vec4 s = textureLod(tPre, vUv + o * uTexel, lod);
      float cs = s.a * 0.5;
      // Bright points weigh more, so they stay bright and round instead of dissolving into the average.
      float boost = 1.0 + uBokeh * min(luma(s.rgb), 12.0);
      float wf = cs > 0.0 ? clamp(cs - dist + 1.0, 0.0, 1.0) : 0.0;
      float wn = cs < 0.0 ? clamp(-cs - dist + 1.0, 0.0, 1.0) : 0.0;
      farAcc += s.rgb * (wf * boost);
      farW += wf * boost;
      nearAcc += s.rgb * (wn * boost);
      nearW += wn * boost;
      cover += wn;
    }
    oFar = vec4(farAcc / farW, 1.0);
    // How much of a pixel's surroundings is covered by near blur, against a full cover by blur of the tile's largest size.
    float alpha = nearW > 0.0 ? clamp(cover * R * R / (float(TAPS) * (Rn + 0.5) * (Rn + 0.5)), 0.0, 1.0) : 0.0;
    oNear = vec4(nearW > 0.0 ? nearAcc / nearW : vec3(0.0), alpha);
  }`;

export interface DofOptions {
  /** Taps in the gather. */
  taps: number;
}

export class DofPass extends Pass {
  private readonly pre: THREE.WebGLRenderTarget;
  private readonly tileA: THREE.WebGLRenderTarget;
  private readonly tileB: THREE.WebGLRenderTarget;
  private readonly out: THREE.WebGLRenderTarget;
  private readonly matPre: THREE.ShaderMaterial;
  private readonly matA: THREE.ShaderMaterial;
  private readonly matB: THREE.ShaderMaterial;
  private readonly matGather: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  private readonly common: Record<string, THREE.IUniform>;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    depth: THREE.DepthTexture,
    private readonly probe: ProbePass,
    opts: DofOptions,
  ) {
    super();
    this.needsSwap = false;
    const rt = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.pre = new THREE.WebGLRenderTarget(1, 1, {
      ...rt,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    const tile = { ...rt, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    this.tileA = new THREE.WebGLRenderTarget(1, 1, tile);
    // The last one is read with bilinear filtering, so the blur size changes smoothly.
    this.tileB = new THREE.WebGLRenderTarget(1, 1, { ...rt, format: THREE.RGFormat });
    this.out = new THREE.WebGLRenderTarget(1, 1, { ...rt, count: 2 });
    this.common = {
      tProbe: { value: null },
      uZ: { value: new THREE.Vector2(0.05, 600) },
      uCocPx: { value: new THREE.Vector2(10, 8) },
    };
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, glsl3 = false) =>
      new THREE.ShaderMaterial({
        glslVersion: glsl3 ? THREE.GLSL3 : null,
        uniforms: { ...this.common, ...uniforms },
        defines: { TAPS: opts.taps },
        vertexShader: VERT,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
    this.matPre = mat(PREFILTER, { tColor: { value: null }, tDepth: { value: depth }, uTexel: { value: new THREE.Vector2() } });
    this.matA = mat(TILES_A, { tPre: { value: null } });
    this.matB = mat(TILES_B, { tTile: { value: null } });
    this.matGather = mat(
      GATHER,
      { tPre: { value: null }, tTile: { value: null }, uTexel: { value: new THREE.Vector2() }, uBokeh: { value: 0.5 } },
      true,
    );
  }

  /** The far layer (rgb, and alpha 1 where it has anything) and the near layer (rgb, coverage). */
  get far(): THREE.Texture {
    return this.out.textures[0];
  }
  get near(): THREE.Texture {
    return this.out.textures[1];
  }

  override setSize(width: number, height: number): void {
    const hw = Math.max(1, width >> 1),
      hh = Math.max(1, height >> 1);
    this.pre.setSize(hw, hh);
    this.out.setSize(hw, hh);
    const tw = Math.max(1, Math.ceil(hw / 4)),
      th = Math.max(1, Math.ceil(hh / 4));
    this.tileA.setSize(tw, th);
    this.tileB.setSize(tw, th);
    // About 0.95% (far) and 0.8% (near) of the picture's height, as in the composite pass.
    this.common.uCocPx.value.set(height * COC_FAR, height * COC_NEAR);
    this.matPre.uniforms.uTexel.value.set(1 / width, 1 / height);
    this.matGather.uniforms.uTexel.value.set(1 / hw, 1 / hh);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    this.common.tProbe.value = this.probe.texture;
    this.common.uZ.value.set(this.camera.near, this.camera.far);
    const step = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => {
      this.quad.material = m;
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    };
    this.matPre.uniforms.tColor.value = read.texture;
    step(this.matPre, this.pre);
    this.matA.uniforms.tPre.value = this.pre.texture;
    step(this.matA, this.tileA);
    this.matB.uniforms.tTile.value = this.tileA.texture;
    step(this.matB, this.tileB);
    this.matGather.uniforms.tPre.value = this.pre.texture;
    this.matGather.uniforms.tTile.value = this.tileB.texture;
    step(this.matGather, this.out);
  }

  override dispose(): void {
    for (const r of [this.pre, this.tileA, this.tileB, this.out]) r.dispose();
    for (const m of [this.matPre, this.matA, this.matB, this.matGather]) m.dispose();
    this.quad.dispose();
  }
}
