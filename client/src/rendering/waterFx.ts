import * as THREE from 'three';
import { beforeScene, sceneCopyUniforms, type FrameHook } from './scenePass';
import { liveSun } from './lighting';
import { worldLight } from './worldLight';
import { PlanarMirror } from './reflection';

/**
 * What every body of water shares (v2.0): the quality knobs, the clock, the sun, ripple rings from
 * splashes, and the one planar mirror per frame. Ponds, the ocean and waterfalls register here;
 * one frame hook (see `beforeScene`) keeps them all up to date.
 */

export type WaterTier = 0 | 1 | 2;

/** `tier`: 0 painted, 1 see-through, 2 also mirrors the scene (see TIERS in Renderer.ts). */
export const waterFx = { tier: 2 as WaterTier, calm: false };

/** Called when the quality tier or the reduced-motion setting changes. */
export function setWaterTier(tier: WaterTier, calm = false): void {
  waterFx.tier = tier;
  waterFx.calm = calm;
}

/** Most splash rings alive at once. */
export const MAX_RINGS = 8;

/**
 * Uniforms shared by every water shader. `uSceneCopy*` come from scenePass (the picture so far),
 * the sun and cloud shadows from the world's light.
 */
export const waterShared: Record<string, THREE.IUniform> = {
  uTime: { value: 0 },
  /** Perspective scale of the camera (x, y), for reading the scene copy's depth. */
  uProj: { value: new THREE.Vector2(1, 1) },
  uSunDir: { value: liveSun },
  /** Splash rings: x, z, birth time, strength. */
  uRing: { value: Array.from({ length: MAX_RINGS }, () => new THREE.Vector4(0, 0, -100, 0)) },
  uMirror: { value: null as THREE.Texture | null },
  uMirrorOn: { value: 0 },
  uMirrorMat: { value: new THREE.Matrix4() },
  /** Surface level the mirror's picture was drawn for. */
  uMirrorLevel: { value: -1e4 },
  uWorldOn: worldLight.on,
  uCloud: worldLight.cloud,
  uCloudAmt: worldLight.cloudAmount,
  uCloudOff: worldLight.cloudOffset,
  uCloudScale: worldLight.cloudScale,
  uSunSlope: worldLight.sunSlope,
  ...sceneCopyUniforms(),
};

/** A body of water the frame hook looks after. */
export interface WaterBody {
  /** Level of the surface (m) and where it is, for culling and for choosing the mirror's plane. */
  y: number;
  box: THREE.Box3;
  /** The surface meshes: switched off while out of view, which also spares the scene copy. */
  surface: THREE.Object3D;
  /** True if the mirror may show this body (open water, not a brook). */
  mirrors?: boolean;
  update?(dt: number, time: number, camera: THREE.Camera): void;
}

const bodies = new Set<WaterBody>();
let mirror: PlanarMirror | null = null;
let frame = 0;
let ringAt = 0;
let hooked = false;
/** Water time, which runs slower for players who asked for reduced motion. */
let clock = 0;

const frustum = new THREE.Frustum();
const proj = new THREE.Matrix4();
const centre = new THREE.Vector3();

/** Adds a body to the frame hook; returns the function that takes it out again. */
export function registerWater(b: WaterBody): () => void {
  bodies.add(b);
  if (!hooked) {
    beforeScene.add(onFrame);
    hooked = true;
  }
  return () => {
    bodies.delete(b);
    if (!bodies.size && hooked) {
      beforeScene.delete(onFrame);
      hooked = false;
      mirror?.dispose();
      mirror = null;
      waterShared.uMirrorOn.value = 0;
      waterShared.uMirror.value = null;
    }
  };
}

/** Sends a ring across the water from (x, z). `strength` is about 1 for a ball. */
export function addRing(x: number, z: number, strength = 1, delay = 0): void {
  (waterShared.uRing.value as THREE.Vector4[])[ringAt].set(x, z, (waterShared.uTime.value as number) + delay, strength);
  ringAt = (ringAt + 1) % MAX_RINGS;
}

/** Objects the mirror leaves out (grass, small scatter): found once per scene, then remembered. */
const skip = new WeakMap<THREE.Object3D, THREE.Object3D[]>();

function smallThings(scene: THREE.Object3D): THREE.Object3D[] {
  let list = skip.get(scene);
  if (list) return list;
  list = [];
  scene.traverse((o) => {
    // Grass and ground cover (the biggest single draw), and instanced litter under a decimetre or two.
    if (o.name === 'cover') list!.push(o);
  });
  skip.set(scene, list);
  return list;
}

/** Forgets the remembered lists (a new hole has new grass). */
export function resetWaterScene(): void {
  frame = 0;
}

function onFrame(f: FrameHook): void {
  clock += f.dt * (waterFx.calm ? 0.35 : 1);
  waterShared.uTime.value = clock;
  const tier = waterFx.tier;
  f.camera.updateMatrixWorld();
  (waterShared.uProj.value as THREE.Vector2).set(f.camera.projectionMatrix.elements[0], f.camera.projectionMatrix.elements[5]);
  proj.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(proj);

  let best: WaterBody | null = null;
  let bestScore = 0;
  for (const b of bodies) {
    const seen = frustum.intersectsBox(b.box);
    b.surface.visible = seen;
    if (!seen) continue;
    b.update?.(f.dt, clock, f.camera);
    if (tier >= 2 && b.mirrors !== false) {
      // The biggest, nearest level wins: its on-screen size is about its area over its distance squared.
      const d = Math.max(2, b.box.getCenter(centre).distanceTo(f.camera.position));
      const size = b.box.max.x - b.box.min.x + (b.box.max.z - b.box.min.z);
      const score = (size * size) / (d * d);
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
  }

  if (!best || tier < 2) {
    waterShared.uMirrorOn.value = 0;
    return;
  }
  mirror ??= new PlanarMirror(0.4);
  // Every third frame: the picture is small and soft, and the water is moving anyway.
  if (frame++ % 3 === 0 || waterShared.uMirror.value !== mirror.target.texture) {
    mirror.render(f, best.y, smallThings(f.scene));
    waterShared.uMirror.value = mirror.target.texture;
    (waterShared.uMirrorMat.value as THREE.Matrix4).copy(mirror.matrix);
  }
  // Water at other levels would show this plane's picture: they fall back to the painted sky.
  waterShared.uMirrorOn.value = 1;
  waterShared.uMirrorLevel.value = best.y;
}
