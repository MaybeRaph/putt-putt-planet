import * as THREE from 'three';
import { PHYSICS } from '@ppp/shared';

/**
 * Grass the balls have rolled over. A map of the hole, redrawn each frame: every ball presses a
 * soft disc into it, noting which way it was rolling and how high it was, and the whole map
 * springs back over a few seconds. The green reads it to flatten its blades and turn their sheen
 * towards or away from the camera, so a putt leaves a fading track (see turf.ts).
 *
 * Stored premultiplied by the press, (press, press·dir.x, press·dir.z, press·height), so fading
 * every channel together keeps the direction and height intact.
 */
export const grassTrail = {
  map: { value: emptyMap() as THREE.Texture },
  /** Min x, min z, 1/size, 1/size; a zero size means no trail. */
  rect: { value: new THREE.Vector4(0, 0, 0, 0) },
};

/** Most balls pressed at once (six players and some spare). */
const MAX_BALLS = 8;
/** Radius of the patch a ball presses down (m). */
const RADIUS = 0.15;
/** Seconds for a track to fade to about a third. */
const SPRING = 8;
/** Size of one cell of the map (m), within the resolution limits below. */
const TEXEL = 0.035;

function emptyMap(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
}

export interface PressingBall {
  pos: readonly number[];
  vel: readonly number[];
  phase: string;
}

export class GrassTrail {
  private targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private readonly rect = new THREE.Vector4();
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly balls = Array.from({ length: MAX_BALLS }, () => new THREE.Vector4());
  private readonly dirs = Array.from({ length: MAX_BALLS }, () => new THREE.Vector2());
  private readonly mat: THREE.ShaderMaterial;
  private readonly clear = new THREE.Color();

  constructor(private readonly gl: THREE.WebGLRenderer) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uPrev: { value: null },
        uKeep: { value: 1 },
        uRect: { value: this.rect },
        uBall: { value: this.balls },
        uDir: { value: this.dirs },
        uCount: { value: 0 },
      },
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vUv;
        uniform sampler2D uPrev; uniform float uKeep; uniform vec4 uRect;
        uniform vec4 uBall[${MAX_BALLS}]; uniform vec2 uDir[${MAX_BALLS}]; uniform int uCount;
        void main() {
          vec4 o = texture2D(uPrev, vUv) * uKeep;
          vec2 w = uRect.xy + vUv / uRect.zw;
          for (int i = 0; i < ${MAX_BALLS}; i++) {
            if (i >= uCount) break;
            float a = 1.0 - smoothstep(${(RADIUS * 0.45).toFixed(3)}, ${RADIUS.toFixed(3)}, length(w - uBall[i].xy));
            o = mix(o, vec4(1.0, uDir[i], uBall[i].z), a * uBall[i].w);
          }
          gl_FragColor = o;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** A new hole: an untouched map over its bounds, plus a margin. */
  reset(min: THREE.Vector3, max: THREE.Vector3): void {
    const size = Math.max(max.x - min.x, max.z - min.z) + 4;
    const res = Math.min(1024, Math.max(256, 2 ** Math.ceil(Math.log2(size / TEXEL))));
    this.rect.set(min.x - 2, min.z - 2, 1 / size, 1 / size);
    if (this.targets?.[0].width !== res) {
      this.targets?.forEach((t) => t.dispose());
      const make = () =>
        new THREE.WebGLRenderTarget(res, res, {
          type: THREE.HalfFloatType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: false,
          generateMipmaps: false,
        });
      this.targets = [make(), make()];
    }
    const prev = this.gl.getRenderTarget();
    const alpha = this.gl.getClearAlpha();
    this.gl.getClearColor(this.clear);
    this.gl.setClearColor(0x000000, 0);
    for (const t of this.targets!) {
      this.gl.setRenderTarget(t);
      this.gl.clear(true, false, false);
    }
    this.gl.setClearColor(this.clear, alpha);
    this.gl.setRenderTarget(prev);
    grassTrail.map.value = this.targets![0].texture;
  }

  /** Presses the balls in and lets the rest spring back. `on` is false when the green is flat. */
  update(dt: number, balls: readonly PressingBall[], on: boolean): void {
    if (!this.targets || !on) {
      grassTrail.rect.value.set(0, 0, 0, 0);
      return;
    }
    grassTrail.rect.value.copy(this.rect);
    let n = 0;
    for (const b of balls) {
      if (b.phase === 'holed' || n >= MAX_BALLS) continue;
      const sp = Math.hypot(b.vel[0], b.vel[2]);
      this.balls[n].set(b.pos[0], b.pos[2], b.pos[1] - PHYSICS.ballRadius, 1);
      this.dirs[n].set(sp > 0.05 ? b.vel[0] / sp : 0, sp > 0.05 ? b.vel[2] / sp : 0);
      n++;
    }
    const u = this.mat.uniforms;
    u.uCount.value = n;
    u.uKeep.value = Math.exp(-dt / SPRING);
    if (n === 0 && dt === 0) return;
    const [src, dst] = this.targets;
    u.uPrev.value = src.texture;
    const prev = this.gl.getRenderTarget();
    this.gl.setRenderTarget(dst);
    this.gl.render(this.scene, this.cam);
    this.gl.setRenderTarget(prev);
    this.targets = [dst, src];
    grassTrail.map.value = dst.texture;
  }

  dispose(): void {
    this.targets?.forEach((t) => t.dispose());
    this.targets = null;
    this.mat.dispose();
    grassTrail.rect.value.set(0, 0, 0, 0);
  }
}
