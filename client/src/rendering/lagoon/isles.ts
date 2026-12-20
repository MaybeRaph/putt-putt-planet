import * as THREE from 'three';
import { fbm, noise2, smoothstep } from '../noise';

/**
 * The shape of Lagoon Isles: a course on a sandy islet in a wide turquoise lagoon.
 *
 * Like Sakura's valley, the place is laid out once, in its own coordinates (a, b) round the
 * course: `a` runs towards the great peak on the far side of the lagoon, `b` to the right of it.
 * Each hole turns the whole place so that its own hero view (the peak, the limestone stacks, the
 * village on stilts) lies straight ahead of the tee.
 */
export type Hero = 'peak' | 'stacks' | 'village';

const deg = THREE.MathUtils.degToRad;
const HERO_AT: Record<Hero, number> = { peak: 0, stacks: deg(-58), village: deg(47) };

export interface IslesOpts {
  center: THREE.Vector2;
  half: THREE.Vector2;
  groundY: number;
  view: THREE.Vector2;
  seed: number;
  hero: Hero;
  swing?: number;
  mirror?: boolean;
}

/** A round thing in the lagoon, in the place's own coordinates. */
export interface Round {
  a: number;
  b: number;
  r: number;
  h: number;
}

export class Isles {
  readonly groundY: number;
  readonly seaY: number;
  readonly reach: number;
  /** Middle of the course (x, z). */
  readonly cx: number;
  readonly cz: number;
  private readonly hx: number;
  private readonly hz: number;
  private readonly cosR: number;
  private readonly sinR: number;
  private readonly flip: 1 | -1;
  private readonly seed: number;
  private readonly view: THREE.Vector2;
  /** Sandy islets with palms. */
  readonly motus: Round[];
  /** Limestone stacks standing in the water. */
  readonly stacks: Round[];
  readonly village: { a: number; b: number; beta: number };

  constructor(o: IslesOpts) {
    this.groundY = o.groundY;
    this.seaY = o.groundY - 0.95;
    this.cx = o.center.x;
    this.cz = o.center.y;
    this.hx = o.half.x;
    this.hz = o.half.y;
    this.reach = Math.max(o.half.x, o.half.y);
    this.seed = o.seed;
    this.view = o.view;
    this.flip = o.mirror ? -1 : 1;
    const R = Math.atan2(o.view.y, o.view.x) - this.flip * (HERO_AT[o.hero] + (o.swing ?? 0));
    this.cosR = Math.cos(R);
    this.sinR = Math.sin(R);
    const M = this.reach;
    const at = (beta: number, rho: number, r: number, h: number): Round => ({
      a: Math.cos(deg(beta)) * (rho + M),
      b: Math.sin(deg(beta)) * (rho + M),
      r,
      h,
    });
    this.motus = [
      at(19, 92, 17, 1.5),
      at(-27, 64, 12, 1.2),
      at(84, 62, 16, 1.5),
      at(150, 74, 20, 1.6),
      at(-112, 66, 15, 1.4),
      at(-8, 176, 26, 2.2),
    ];
    // (Low enough, for how far off each one stands, that the sky shows over them from the tee.)
    this.stacks = [
      at(-45, 150, 11, 25),
      at(-53, 190, 17, 41),
      at(-66, 138, 9, 18),
      at(-74, 176, 15, 32),
      at(-61, 270, 26, 56),
      at(-88, 220, 19, 36),
      at(-38, 250, 14, 30),
      at(112, 190, 16, 36),
      at(128, 140, 8, 19),
      at(176, 210, 21, 46),
      at(-150, 170, 13, 30),
      at(30, 268, 12, 25),
    ];
    const beta = HERO_AT.village;
    this.village = { a: Math.cos(beta) * (58 + M), b: Math.sin(beta) * (58 + M), beta };
  }

  world(a: number, b: number): [number, number] {
    const sb = b * this.flip;
    return [this.cx + a * this.cosR - sb * this.sinR, this.cz + a * this.sinR + sb * this.cosR];
  }

  local(x: number, z: number): [number, number] {
    const dx = x - this.cx,
      dz = z - this.cz;
    return [dx * this.cosR + dz * this.sinR, (-dx * this.sinR + dz * this.cosR) * this.flip];
  }

  /** World yaw (about Y, for Object3D.rotation) that turns a model's +x along the place's `beta`. */
  yawOf(beta: number): number {
    const [x, z] = this.world(Math.cos(beta), Math.sin(beta));
    return -Math.atan2(z - this.cz, x - this.cx);
  }

  /** Metres from the course's footprint (a rectangle: cheap). */
  private rect(x: number, z: number): number {
    return Math.hypot(
      Math.max(0, Math.abs(x - this.cx) - this.hx),
      Math.max(0, Math.abs(z - this.cz) - this.hz),
    );
  }

  /** Metres out to sea from the home islet's waterline (negative on the islet). */
  shore(x: number, z: number): number {
    const dx = x - this.cx,
      dz = z - this.cz;
    const l = Math.hypot(dx, dz) || 1;
    // Only a strip of beach lies ahead, so the lagoon opens up right past the green; the islet's
    // woods are to the sides and behind.
    const ahead = (dx * this.view.x + dz * this.view.y) / l;
    const wide = THREE.MathUtils.lerp(24, 6.5, smoothstep(-0.35, 0.75, ahead));
    const wob = 0.72 + 0.62 * fbm(x * 0.045 + 11, z * 0.045 - 4, 3, this.seed + 3);
    return this.rect(x, z) - wide * wob;
  }

  /** Height of the sand: islets above the water, the lagoon's floor below it. */
  heightAt = (x: number, z: number): number => {
    const { groundY, seaY } = this;
    const d = this.rect(x, z);
    const s = this.shore(x, z);
    const free = smoothstep(2.5, 9, d);
    // The islet: low dunes, dipping into the water over a few metres of beach.
    const dunes = (fbm(x * 0.09, z * 0.09, 3, this.seed) - 0.4) * 1.1 * free * smoothstep(-3, -9, s);
    const land = groundY + dunes;
    // The floor: a pale shelf, sandbanks that all but break the surface, then the deep.
    const banks = smoothstep(0.5, 0.68, fbm(x * 0.021 + 31, z * 0.021, 3, this.seed + 9));
    const shelf =
      0.25 + 0.85 * smoothstep(0, 11, s) + 1.9 * smoothstep(9, 42, s) + 6.2 * smoothstep(46, 120, s);
    const ripple = (noise2(x * 0.35, z * 0.35, 5) - 0.5) * 0.12;
    let h = THREE.MathUtils.lerp(
      land,
      seaY - shelf * (1 - 0.82 * banks * smoothstep(14, 34, s)) + ripple,
      smoothstep(-5, 2.2, s),
    );
    if (s > 12) {
      const [a, b] = this.local(x, z);
      for (const m of this.motus) {
        const q = Math.hypot(a - m.a, b - m.b) / m.r;
        if (q > 3.2) continue;
        const w = q * (0.82 + 0.4 * noise2(a * 0.09 + m.a, b * 0.09, 17));
        const top = seaY + m.h * (1 - smoothstep(0.25, 1.05, w)) - 2.4 * smoothstep(0.95, 2.6, w);
        h = Math.max(h, top);
      }
      for (const m of this.stacks) {
        const q = Math.hypot(a - m.a, b - m.b) - m.r;
        if (q < 22) h = Math.max(h, seaY - 0.5 - 6 * smoothstep(0, 22, q));
      }
    }
    return h;
  };
}
