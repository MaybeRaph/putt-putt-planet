import type * as THREE from 'three';
import type { Hole, Theme } from '@ppp/shared';
import { lagoonVista } from './lagoon';
import { sakuraVista } from './sakura';
import { templeVista } from './temple';

/**
 * Vistas (v2.0): the place a hole stands in. Every world can bring its own: the land round the
 * course, its landmarks and whatever fills the horizon, composed so that the view from the tee is
 * a postcard. A world without one keeps the general `Landscape`.
 */
type Kit = Theme['decorKit'];

export interface VistaOpts {
  hole: Hole;
  theme: Theme;
  kit: Kit;
  /** Middle and half extents of the course footprint (x, z). */
  center: THREE.Vector2;
  half: THREE.Vector2;
  bounds: { min: THREE.Vector3; max: THREE.Vector3 };
  /** Ground level just under the lowest green. */
  groundY: number;
  seed: number;
  /** Metres from (x, z) to the course (0 = on it). */
  distance: (x: number, z: number) => number;
  /** True within `margin` of the course, the tee camera or the sign: nothing may stand there. */
  keepOut: (x: number, z: number, margin: number) => boolean;
  /** Unit vector (x, z) the player looks along from the tee: put the hero view this way. */
  view: THREE.Vector2;
  /** Where the tee camera stands (x, z). */
  eye: THREE.Vector2;
  /** 0 (Low: no models, no effects) to 4 (Cinematic). */
  detail: number;
  /** Scenery density multiplier of the quality tier. */
  density: number;
}

export interface Vista {
  group: THREE.Group;
  /** The lie of the land; must equal groundY near the course. Omit to keep the usual hills. */
  heightAt?: (x: number, z: number) => number;
  /** false: draw no ground mesh (open sea, sky). Default true. */
  terrain?: boolean;
  /** Where grass may grow (omit: everywhere). */
  grows?: (x: number, z: number) => boolean;
  /** false: no grass or ground litter. Default true. */
  cover?: boolean;
  /** false: no scattered props beyond the hole's own decor. Default true. */
  scatter?: boolean;
  /** true: keep the usual far mountains and cliffs as well. Default false. */
  backdrop?: boolean;
  update?: (time: number, dt: number, camera: THREE.Vector3) => void;
  dispose: () => void;
}

export type VistaBuilder = (o: VistaOpts) => Vista;

export const VISTAS: Partial<Record<Kit, VistaBuilder>> = {
  sakura: sakuraVista,
  lagoon: lagoonVista,
  temple: templeVista,
};
