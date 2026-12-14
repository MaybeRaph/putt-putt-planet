import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

/**
 * Two numbers the screen effects need, found on the GPU (reading them back to the CPU would stall
 * the frame) and smoothed over a few frames, in a 2x1 picture:
 *
 *   texel 0, x: the distance (m) the camera is focused at: the point `focus` is looking at, or,
 *               with no focus, whatever lies at the centre of the view;
 *   texel 1, x: how much of the sun can be seen (0 to 1): the share of a small disc round it that
 *               is open sky. Lens flare and sun dirt fade with it, so they come and go as the sun
 *               passes behind a tree or a rail.
 */
const FRAG = `
  uniform sampler2D tPrev; uniform sampler2D tDepth;
  uniform vec2 uZ;
  uniform vec2 uFocus;  // distance to the focus point in metres (0 = look at the centre), blend this frame
  uniform vec4 uSun;    // sun's place on screen (uv), the radius to test (uv, height units), 1 if in front
  uniform vec2 uBlend;  // x: sun smoothing this frame, y: aspect
  varying vec2 vUv;
  float linZ(float d) { return uZ.x * uZ.y / (uZ.y - d * (uZ.y - uZ.x)); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 prev = texelFetch(tPrev, p, 0);
    if (p.x == 0) {
      float want = uFocus.x;
      if (want <= 0.0) {
        // Centre of the view: the mean of a few taps (a thin pole alone must not pull the focus).
        want = 0.0;
        for (int i = 0; i < 5; i++) {
          vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? (i == 1 ? 1.0 : -1.0) : 0.0, i < 3 ? 0.0 : (i == 3 ? 1.0 : -1.0)) * 0.04;
          want += min(linZ(textureLod(tDepth, vec2(0.5) + o, 0.0).x), 80.0);
        }
        want /= 5.0;
      }
      gl_FragColor = vec4(prev.x <= 0.0 ? want : mix(prev.x, want, uFocus.y), 0.0, 0.0, 1.0);
    } else {
      float vis = 0.0;
      if (uSun.w > 0.5) {
        for (int i = 0; i < 24; i++) {
          float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 24.0);
          vec2 uv = uSun.xy + vec2(cos(a) / uBlend.y, sin(a)) * r * uSun.z;
          bool inside = uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0;
          vis += inside ? step(0.99999, textureLod(tDepth, uv, 0.0).x) : 1.0;
        }
        vis /= 24.0;
      }
      gl_FragColor = vec4(mix(prev.x, vis, uBlend.x), 0.0, 0.0, 1.0);
    }
  }`;

export class ProbePass extends Pass {
  private readonly mat: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private rts: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private flip = 0;
  /** Where the focus is (null = the centre of the view). */
  focus: THREE.Vector3 | null = null;
  /** Direction to the sun. */
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  /** Seconds since the last frame. */
  dt = 1 / 60;
  private readonly tmp = new THREE.Vector3();
  private readonly ndc = new THREE.Vector4();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    depth: THREE.DepthTexture,
  ) {
    super();
    this.needsSwap = false;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
    this.rts = [new THREE.WebGLRenderTarget(2, 1, opts), new THREE.WebGLRenderTarget(2, 1, opts)];
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tPrev: { value: null },
        tDepth: { value: depth },
        uZ: { value: new THREE.Vector2(0.05, 600) },
        uFocus: { value: new THREE.Vector2(0, 1) },
        uSun: { value: new THREE.Vector4() },
        uBlend: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  /** The 2x1 picture with the results. */
  get texture(): THREE.Texture {
    return this.rts[this.flip].texture;
  }

  /** The sun's place on screen: x, y in uv, w = 1 when it is in front of the camera. */
  sunUv(out: THREE.Vector4): THREE.Vector4 {
    const cam = this.camera;
    this.tmp.copy(cam.position).addScaledVector(this.sunDir, 100);
    this.ndc.set(this.tmp.x, this.tmp.y, this.tmp.z, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
    if (this.ndc.w <= 0) return out.set(0.5, 0.5, 0, 0);
    return out.set(this.ndc.x / this.ndc.w / 2 + 0.5, this.ndc.y / this.ndc.w / 2 + 0.5, 0, 1);
  }

  override render(renderer: THREE.WebGLRenderer): void {
    const cam = this.camera;
    const u = this.mat.uniforms;
    const prev = this.rts[this.flip];
    this.flip ^= 1;
    const out = this.rts[this.flip];
    u.tPrev.value = prev.texture;
    u.uZ.value.set(cam.near, cam.far);
    // Distance along the view axis, as the depth buffer measures it.
    const f = this.focus;
    let dist = 0;
    if (f) {
      this.tmp.copy(f).applyMatrix4(cam.matrixWorldInverse);
      dist = Math.max(0.3, -this.tmp.z);
    }
    u.uFocus.value.set(dist, 1 - Math.exp(-this.dt * 9));
    const sun = this.sunUv(u.uSun.value as THREE.Vector4);
    // About 2.5 degrees round the sun, as a fraction of the picture's height.
    sun.z = 0.5 * Math.tan(THREE.MathUtils.degToRad(2.5)) * cam.projectionMatrix.elements[5];
    u.uBlend.value.set(1 - Math.exp(-this.dt * 10), cam.aspect);
    this.quad.material = this.mat;
    renderer.setRenderTarget(out);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.rts[0].dispose();
    this.rts[1].dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}
