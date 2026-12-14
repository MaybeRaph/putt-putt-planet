import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

/**
 * Ambient occlusion from the scene's depth (v2.0): ground-truth AO in the style of GTAO (Jimenez et
 * al. 2016). Normals come from the depth itself. For each pixel a couple of screen-space slices
 * are marched both ways, the highest horizon on each side is found, and the visible arc of the
 * cosine-weighted hemisphere is integrated exactly. Short range (under a metre): it is the contact
 * shade between rails and turf, under eaves, round the ball, not a wide dirty vignette.
 *
 * The picture is made at half resolution (cinematic: a little more) with a fixed 4x4 pattern of
 * slice angles and step offsets, so nothing crawls or flickers when the camera moves; two
 * depth-aware blurs (7 taps each) take the pattern out again. The result (r: openness, g: view
 * distance) is laid on in the composite pass by a depth-aware upsample, see post.ts.
 */

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const AO_FRAG = `
  uniform sampler2D tDepth;
  uniform vec2 uRes;
  uniform vec4 uProj;     // 1/P00, 1/P11, P20/P00, P21/P11
  uniform vec2 uZ;        // camera near, far
  uniform float uRadius;  // metres
  uniform float uPxScale; // pixels a metre spans at distance 1 (at this resolution)
  varying vec2 vUv;
  const float PI = 3.14159265;
  const float HALF_PI = 1.57079633;

  float linZ(float d) { return uZ.x * uZ.y / (uZ.y - d * (uZ.y - uZ.x)); }
  vec3 viewAt(vec2 uv) {
    float z = linZ(textureLod(tDepth, uv, 0.0).x);
    return vec3((uv * 2.0 - 1.0) * uProj.xy * z + uProj.zw * z, -z);
  }

  void main() {
    float depth = textureLod(tDepth, vUv, 0.0).x;
    if (depth >= 1.0) { gl_FragColor = vec4(1.0, uZ.y, 0.0, 1.0); return; }
    vec3 P = viewAt(vUv);
    float z = -P.z;
    vec2 tx = 1.0 / uRes;
    // The normal, from whichever neighbour on each axis lies closer in depth (clean at edges).
    vec3 pL = viewAt(vUv - vec2(tx.x, 0.0)), pR = viewAt(vUv + vec2(tx.x, 0.0));
    vec3 pD = viewAt(vUv - vec2(0.0, tx.y)), pU = viewAt(vUv + vec2(0.0, tx.y));
    vec3 dx = abs(pR.z - P.z) < abs(P.z - pL.z) ? pR - P : P - pL;
    vec3 dy = abs(pU.z - P.z) < abs(P.z - pD.z) ? pU - P : P - pD;
    vec3 N = normalize(cross(dx, dy));
    vec3 V = normalize(-P);
    float rpx = min(uRadius * uPxScale / z, 90.0);
    if (rpx < 2.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }

    // A 4x4 pattern (ordered, then spread by the R2 sequence): the blur removes it exactly.
    ivec2 ip = ivec2(gl_FragCoord.xy) & 3;
    int bx = ip.x ^ ip.y;
    int idx = (bx & 1) * 8 + (ip.y & 1) * 4 + ((bx >> 1) & 1) * 2 + ((ip.y >> 1) & 1);
    float nSlice = fract(0.5 + float(idx) * 0.7548776662);
    float nStep = fract(0.5 + float(idx) * 0.5698402910);
    // Samples further than the radius count for nothing; the last 60% fade out.
    float fRange = uRadius * 0.6;
    float fMul = -1.0 / fRange;
    float fAdd = (uRadius - fRange) / fRange + 1.0;

    float vis = 0.0;
    for (int s = 0; s < SLICES; s++) {
      float phi = (float(s) + nSlice) / float(SLICES) * PI;
      vec2 om = vec2(cos(phi), sin(phi));
      vec3 dirV = vec3(om, 0.0);
      vec3 ortho = dirV - dot(dirV, V) * V;
      vec3 axis = normalize(cross(ortho, V));
      vec3 projN = N - axis * dot(N, axis);
      float projLen = length(projN);
      float cosN = clamp(dot(projN, V) / (projLen + 1e-5), 0.0, 1.0);
      float n = sign(dot(ortho, projN)) * acos(cosN);
      float low0 = cos(n + HALF_PI), low1 = cos(n - HALF_PI);
      float hc0 = low0, hc1 = low1;
      for (int k = 0; k < STEPS; k++) {
        float t = (float(k) + nStep) / float(STEPS);
        t *= t;
        vec2 off = om * (1.6 + t * (rpx - 1.6)) * tx;
        vec3 d0 = viewAt(vUv + off) - P, d1 = viewAt(vUv - off) - P;
        float l0 = length(d0) + 1e-5, l1 = length(d1) + 1e-5;
        hc0 = max(hc0, mix(low0, dot(d0, V) / l0, clamp(l0 * fMul + fAdd, 0.0, 1.0)));
        hc1 = max(hc1, mix(low1, dot(d1, V) / l1, clamp(l1 * fMul + fAdd, 0.0, 1.0)));
      }
      float h0 = -acos(clamp(hc1, -1.0, 1.0)), h1 = acos(clamp(hc0, -1.0, 1.0));
      h0 = n + clamp(h0 - n, -HALF_PI, HALF_PI);
      h1 = n + clamp(h1 - n, -HALF_PI, HALF_PI);
      float sn = sin(n);
      vis += projLen * ((cosN + 2.0 * h0 * sn - cos(2.0 * h0 - n)) + (cosN + 2.0 * h1 * sn - cos(2.0 * h1 - n))) * 0.25;
    }
    gl_FragColor = vec4(clamp(vis / float(SLICES), 0.0, 1.0), z, 0.0, 1.0);
  }`;

/** Seven taps, weighted by closeness in depth so the shade never leaks over an edge. */
const BLUR_FRAG = `
  uniform sampler2D tIn; uniform vec2 uDir; varying vec2 vUv;
  void main() {
    vec2 c = textureLod(tIn, vUv, 0.0).xy;
    float sum = c.x * 4.0, wsum = 4.0;
    for (int i = 1; i <= 3; i++) {
      float tent = 4.0 - float(i);
      for (int sgn = 0; sgn < 2; sgn++) {
        vec2 s = textureLod(tIn, vUv + uDir * (sgn == 0 ? float(i) : -float(i)), 0.0).xy;
        float w = tent * exp(-3.0 * abs(s.y - c.y) / (0.03 * c.y + 0.02));
        sum += s.x * w;
        wsum += w;
      }
    }
    gl_FragColor = vec4(sum / wsum, c.y, 0.0, 1.0);
  }`;

export interface AoOptions {
  /** Size of the AO picture as a fraction of the scene's. */
  scale: number;
  slices: number;
  steps: number;
}

export class AoPass extends Pass {
  private readonly gen: THREE.ShaderMaterial;
  private readonly blur: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  private readonly rtA: THREE.WebGLRenderTarget;
  private readonly rtB: THREE.WebGLRenderTarget;
  /** World radius of the shade (metres) and how many pixels a metre spans, at this resolution. */
  radius = 0.9;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    depth: THREE.DepthTexture,
    private readonly opts: AoOptions,
  ) {
    super();
    this.needsSwap = false;
    const rt = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false } as const;
    this.rtA = new THREE.WebGLRenderTarget(1, 1, rt);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, rt);
    this.gen = new THREE.ShaderMaterial({
      defines: { SLICES: opts.slices, STEPS: opts.steps },
      uniforms: {
        tDepth: { value: depth },
        uRes: { value: new THREE.Vector2(1, 1) },
        uProj: { value: new THREE.Vector4() },
        uZ: { value: new THREE.Vector2(0.05, 600) },
        uRadius: { value: this.radius },
        uPxScale: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: AO_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { tIn: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });
  }

  /** The finished picture (r: openness 0..1, g: view distance in metres). */
  get texture(): THREE.Texture {
    return this.rtA.texture;
  }

  get width(): number {
    return this.rtA.width;
  }

  get height(): number {
    return this.rtA.height;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width * this.opts.scale));
    const h = Math.max(1, Math.round(height * this.opts.scale));
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
    this.gen.uniforms.uRes.value.set(w, h);
  }

  override render(renderer: THREE.WebGLRenderer): void {
    const cam = this.camera;
    const u = this.gen.uniforms;
    const e = cam.projectionMatrix.elements;
    u.uProj.value.set(1 / e[0], 1 / e[5], e[8] / e[0], e[9] / e[5]);
    u.uZ.value.set(cam.near, cam.far);
    u.uRadius.value = this.radius;
    // Pixels per metre at distance 1: the projection's vertical scale times half the height.
    u.uPxScale.value = (e[5] * this.rtA.height) / 2;
    this.quad.material = this.gen;
    renderer.setRenderTarget(this.rtA);
    this.quad.render(renderer);
    this.quad.material = this.blur;
    this.blur.uniforms.tIn.value = this.rtA.texture;
    this.blur.uniforms.uDir.value.set(1 / this.rtA.width, 0);
    renderer.setRenderTarget(this.rtB);
    this.quad.render(renderer);
    this.blur.uniforms.tIn.value = this.rtB.texture;
    this.blur.uniforms.uDir.value.set(0, 1 / this.rtA.height);
    renderer.setRenderTarget(this.rtA);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.rtA.dispose();
    this.rtB.dispose();
    this.gen.dispose();
    this.blur.dispose();
    this.quad.dispose();
  }
}
