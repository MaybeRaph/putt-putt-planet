import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { fbm, noise2, smoothstep } from './noise';

/**
 * The field map: big soft patches across the ground round a hole (sun-dried and lush, thin and
 * thick, a drift of flowers, petals or frost), drawn once into a small texture. The grass reads
 * it per blade, the ground reads it per pixel, so the two always agree: the soil under a dry patch
 * is dry-coloured too, and where the blades fade out in the distance the ground carries on with
 * the same colours instead of ending at a line.
 *
 * Channels: r = dry, g = lush and deep, b = drift (the kit's flowers, petals or frost),
 * a = how thick and tall the grass grows there.
 */

type Kit = Theme['decorKit'];

/** Metres from the course to where the field has faded out into the plain terrain. */
export const FIELD_EXTENT = 20;

/** Frequencies (patches per metre) and thresholds, per world. */
const SHAPE: Record<Kit, { dry: number; lush: number; drift: number; thin: number }> = {
  meadow: { dry: 0.05, lush: 0.09, drift: 0.22, thin: 0.12 },
  sakura: { dry: 0.04, lush: 0.08, drift: 0.3, thin: 0.15 },
  lagoon: { dry: 0.05, lush: 0.1, drift: 0.12, thin: 0.5 },
  temple: { dry: 0.04, lush: 0.1, drift: 0.2, thin: 0.3 },
  frozen: { dry: 0.04, lush: 0.08, drift: 0.2, thin: 0.35 },
  candy: { dry: 0.06, lush: 0.1, drift: 0.25, thin: 0.2 },
  clockwork: { dry: 0.04, lush: 0.09, drift: 0.2, thin: 0.35 },
  space: { dry: 0.05, lush: 0.08, drift: 0.2, thin: 0.3 },
};

export class FieldMap {
  readonly texture: THREE.DataTexture;
  /** Min x, min z, 1/size, 1/size (the same layout as the other baked maps). */
  readonly rect = new THREE.Vector4();
  private readonly res: number;
  private readonly size: number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly data: Uint8Array;

  constructor(
    center: THREE.Vector2,
    half: THREE.Vector2,
    kit: Kit,
    seed: number,
  ) {
    const reach = Math.max(half.x, half.y) + FIELD_EXTENT + 8;
    this.size = reach * 2;
    this.res = 128;
    this.x0 = center.x - reach;
    this.z0 = center.y - reach;
    this.rect.set(this.x0, this.z0, 1 / this.size, 1 / this.size);
    const S = SHAPE[kit];
    const s = (seed % 997) * 7;
    const res = this.res;
    const data = new Uint8Array(res * res * 4);
    const step = this.size / res;
    for (let j = 0; j < res; j++)
      for (let i = 0; i < res; i++) {
        const x = this.x0 + (i + 0.5) * step,
          z = this.z0 + (j + 0.5) * step;
        const k = (j * res + i) * 4;
        const dry = smoothstep(0.42, 0.7, fbm(x * S.dry + 3.1, z * S.dry - 1.7, 3, s + 11));
        const lush = smoothstep(0.35, 0.68, fbm(x * S.lush - 5.3, z * S.lush + 2.2, 3, s + 23));
        const drift = smoothstep(0.5, 0.72, fbm(x * S.drift + 8.9, z * S.drift + 4.4, 3, s + 37));
        // Thin patches where the ground shows through; thick, tall grass elsewhere.
        const thick = 1 - S.thin * smoothstep(0.55, 0.3, noise2(x * 0.45 + 1.3, z * 0.45 - 6.1, s + 53));
        data[k] = Math.round(dry * 255);
        data[k + 1] = Math.round(lush * 255);
        data[k + 2] = Math.round(drift * 255);
        data[k + 3] = Math.round(Math.max(0.15, thick) * 255);
      }
    this.data = data;
    this.texture = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  /** One channel (0 dry, 1 lush, 2 drift, 3 thickness) at a spot, 0..1 (nearest cell). */
  at(x: number, z: number, channel: 0 | 1 | 2 | 3): number {
    const i = Math.min(this.res - 1, Math.max(0, Math.floor(((x - this.x0) / this.size) * this.res)));
    const j = Math.min(this.res - 1, Math.max(0, Math.floor(((z - this.z0) / this.size) * this.res)));
    return this.data[(j * this.res + i) * 4 + channel] / 255;
  }

  /** All four channels at a spot into `out` (the grass planting asks for them together). */
  read(x: number, z: number, out: Float32Array): void {
    const i = Math.min(this.res - 1, Math.max(0, Math.floor(((x - this.x0) / this.size) * this.res)));
    const j = Math.min(this.res - 1, Math.max(0, Math.floor(((z - this.z0) / this.size) * this.res)));
    const k = (j * this.res + i) * 4;
    out[0] = this.data[k] / 255;
    out[1] = this.data[k + 1] / 255;
    out[2] = this.data[k + 2] / 255;
    out[3] = this.data[k + 3] / 255;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

/** Heights on a regular grid, read back with bilinear blending (blades stand on the ground). */
export class HeightGrid {
  constructor(
    private readonly x0: number,
    private readonly z0: number,
    private readonly step: number,
    private readonly nx: number,
    private readonly nz: number,
    private readonly h: Float32Array,
  ) {}

  /** Samples `fn` over a box at `step` metres. */
  static sample(
    min: THREE.Vector2,
    max: THREE.Vector2,
    step: number,
    fn: (x: number, z: number) => number,
  ): HeightGrid {
    const nx = Math.ceil((max.x - min.x) / step) + 2,
      nz = Math.ceil((max.y - min.y) / step) + 2;
    const h = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = fn(min.x + i * step, min.y + j * step);
    return new HeightGrid(min.x, min.y, step, nx, nz, h);
  }

  at(x: number, z: number): number {
    const fx = Math.min(this.nx - 1.001, Math.max(0, (x - this.x0) / this.step)),
      fz = Math.min(this.nz - 1.001, Math.max(0, (z - this.z0) / this.step));
    const i = Math.floor(fx),
      j = Math.floor(fz);
    const u = fx - i,
      v = fz - j;
    const k = j * this.nx + i;
    const a = this.h[k] + (this.h[k + 1] - this.h[k]) * u;
    const b = this.h[k + this.nx] + (this.h[k + this.nx + 1] - this.h[k + this.nx]) * u;
    return a + (b - a) * v;
  }
}
