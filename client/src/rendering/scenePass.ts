import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

/**
 * Draws the scene in two steps (v2.0), so that see-through things can look at what lies behind
 * them:
 *
 *   1. everything solid (layer 0): course, scenery, sky;
 *   2. the picture so far and its depth are copied into `sceneCopy`;
 *   3. overlays (water, cloud seas, mist), which read that copy to bend, tint and fade softly
 *      against whatever is behind them, then anything that must lie over them (splashes, spray).
 *
 * On tiers without the copy (`sceneCopy.on` = 0) everything is drawn in one go and an overlay's
 * shader must fall back to something that needs no copy.
 */

/** Meshes that read `sceneCopy`. Use `markOverlay`. */
export const OVERLAY_LAYER = 1;
/** Drawn after the overlays (particles above water). Use `markLate`. */
export const LATE_LAYER = 2;

/** Uniforms shared by every overlay. `tex`: rgb = linear HDR colour, a = distance along the view axis (m). */
export const sceneCopy = {
  on: { value: 0 },
  tex: { value: null as THREE.Texture | null },
  /** Size of the picture in pixels: uv = gl_FragCoord.xy / res. */
  res: { value: new THREE.Vector2(1, 1) },
};

/** What an overlay's fragment shader needs to read the copy (uniforms: `sceneCopyUniforms()`). */
export const SCENE_COPY_GLSL = /* glsl */ `
  uniform float scOn; uniform sampler2D scTex; uniform vec2 scRes;
  vec2 scUv() { return gl_FragCoord.xy / scRes; }
  vec3 scColor(vec2 uv) { return texture2D(scTex, uv).rgb; }
  /** Metres along the view axis to the surface behind (compare with -viewPosition.z). */
  float scDepth(vec2 uv) { return texture2D(scTex, uv).a; }
`;
export const sceneCopyUniforms = (): Record<string, THREE.IUniform> => ({
  scOn: sceneCopy.on,
  scTex: sceneCopy.tex,
  scRes: sceneCopy.res,
});

export function markOverlay<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => c.layers.set(OVERLAY_LAYER));
  return o;
}
export function markLate<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => c.layers.set(LATE_LAYER));
  return o;
}

export interface FrameHook {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  dt: number;
  time: number;
}
/**
 * Called once a frame before the scene is drawn, for effects with a small picture of their own
 * (mirror images, low-resolution clouds). Restore the render target. Remove your hook on dispose.
 */
export const beforeScene = new Set<(f: FrameHook) => void>();

export class ScenePass extends Pass {
  private readonly copy: THREE.WebGLRenderTarget | null;
  private readonly quad: FullScreenQuad;
  private readonly mat: THREE.ShaderMaterial;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    /** The scene target's depth; without it there is no copy. */
    private readonly depth: THREE.DepthTexture | null,
    withCopy: boolean,
  ) {
    super();
    this.clear = true;
    this.needsSwap = false;
    this.copy =
      withCopy && depth
        ? new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.HalfFloatType,
            depthBuffer: false,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
          })
        : null;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null },
        tDepth: { value: depth },
        uNear: { value: 0.05 },
        uFar: { value: 600 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D tColor; uniform sampler2D tDepth; uniform float uNear; uniform float uFar; varying vec2 vUv;
        void main(){
          float d = texture2D(tDepth, vUv).x;
          float z = uNear * uFar / (uFar - d * (uFar - uNear));
          gl_FragColor = vec4(min(texture2D(tColor, vUv).rgb, vec3(60.0)), z);
        }`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  override setSize(w: number, h: number): void {
    this.copy?.setSize(w, h);
  }

  private hasOverlay(): boolean {
    let found = false;
    const look = (o: THREE.Object3D): void => {
      if (found || !o.visible) return;
      if (o.layers.isEnabled(OVERLAY_LAYER) && !(o as THREE.Light).isLight) {
        found = true;
        return;
      }
      for (const c of o.children) look(c);
    };
    look(this.scene);
    return found;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    const target = this.renderToScreen ? null : read;
    const { camera } = this;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    const copying = !!this.copy && this.hasOverlay();
    sceneCopy.on.value = 0;
    try {
      renderer.setRenderTarget(target);
      renderer.clear();
      if (copying) camera.layers.set(0);
      else camera.layers.enableAll();
      renderer.render(this.scene, camera);
      if (copying && this.copy) {
        this.mat.uniforms.tColor.value = read.texture;
        this.mat.uniforms.uNear.value = camera.near;
        this.mat.uniforms.uFar.value = camera.far;
        renderer.setRenderTarget(this.copy);
        this.quad.render(renderer);
        sceneCopy.tex.value = this.copy.texture;
        sceneCopy.res.value.set(this.copy.width, this.copy.height);
        sceneCopy.on.value = 1;
        camera.layers.disableAll();
        camera.layers.enable(OVERLAY_LAYER);
        camera.layers.enable(LATE_LAYER);
        const shadows = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(target);
        renderer.render(this.scene, camera);
        renderer.shadowMap.autoUpdate = shadows;
      }
    } finally {
      camera.layers.enableAll();
      renderer.autoClear = autoClear;
    }
  }

  override dispose(): void {
    this.copy?.dispose();
    if (sceneCopy.tex.value === this.copy?.texture) sceneCopy.tex.value = null;
    sceneCopy.on.value = 0;
    this.mat.dispose();
    this.quad.dispose();
  }
}
