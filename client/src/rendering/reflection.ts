import * as THREE from 'three';
import type { FrameHook } from './scenePass';

/**
 * A planar mirror for water: the scene seen from under the surface, drawn small (a quarter of the
 * pixels) into a texture with mip levels, which the water shader samples blurred and bent by its
 * ripples. Clipped at the plane (oblique near plane) so nothing below the water shows.
 */
export class PlanarMirror {
  readonly target: THREE.WebGLRenderTarget;
  /** World position -> mirror picture (divide xy by w). */
  readonly matrix = new THREE.Matrix4();
  private readonly cam = new THREE.PerspectiveCamera();
  private readonly size = new THREE.Vector2();
  private readonly v = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly q = new THREE.Vector4();
  private readonly clip = new THREE.Vector4();

  constructor(private readonly scale = 0.5) {
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.cam.layers.set(0);
  }

  /** Draws the scene mirrored in the plane y = `level`; `hide` are left out (grass and the like). */
  render(f: FrameHook, level: number, hide: THREE.Object3D[]): void {
    const { gl, camera: main, scene } = f;
    const { cam, v, q, clip } = this;
    gl.getDrawingBufferSize(this.size);
    const w = Math.max(16, Math.round(this.size.x * this.scale)),
      h = Math.max(16, Math.round(this.size.y * this.scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);

    // The camera as the water sees it: upside down below the surface.
    main.updateMatrixWorld();
    const p = main.position;
    this.up.set(0, 1, 0).applyQuaternion(main.quaternion);
    main.getWorldDirection(v);
    cam.fov = main.fov * 1.1;
    cam.aspect = main.aspect;
    cam.near = main.near;
    cam.far = main.far;
    cam.up.set(this.up.x, -this.up.y, this.up.z);
    cam.position.set(p.x, 2 * level - p.y, p.z);
    cam.lookAt(p.x + v.x, 2 * level - (p.y + v.y), p.z + v.z);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // World -> picture (texture) space, before the oblique clip changes the depth row.
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);

    // Oblique near plane (Lengyel): everything under the water plane is clipped away.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -level).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + e[8]) / e[0];
    q.y = (Math.sign(clip.y) + e[9]) / e[5];
    q.z = -1;
    q.w = (1 + e[10]) / e[14];
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - 0.003;
    e[14] = clip.w;

    const prevTarget = gl.getRenderTarget();
    const shadows = gl.shadowMap.autoUpdate;
    const prevVis = hide.map((o) => o.visible);
    try {
      for (const o of hide) o.visible = false;
      // The sun's shadow maps are drawn once, by the real picture.
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(this.target);
      gl.clear();
      gl.render(scene, cam);
    } finally {
      hide.forEach((o, i) => (o.visible = prevVis[i]));
      gl.shadowMap.autoUpdate = shadows;
      gl.setRenderTarget(prevTarget);
    }
  }

  dispose(): void {
    this.target.dispose();
  }
}
