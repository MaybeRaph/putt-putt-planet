import * as THREE from 'three';
import { fbm, noise2, smoothstep } from '../noise';

/**
 * The shape of Sky Temple: a course on a flat-topped crag standing in a sea of clouds, with more
 * pillars of rock all round it. Laid out once in its own coordinates (a, b) round the course, then
 * turned so that the hole's hero view (the temple, the pillars, the falls) lies ahead of the tee.
 */
export type Hero = 'temple' | 'pillars' | 'falls';

const deg = THREE.MathUtils.degToRad;
const HERO_AT: Record<Hero, number> = { temple: 0, pillars: deg(-62), falls: deg(56) };

export interface SummitOpts {
  center: THREE.Vector2;
  half: THREE.Vector2;
  groundY: number;
  view: THREE.Vector2;
  seed: number;
  hero: Hero;
  swing?: number;
  mirror?: boolean;
}

/** A pillar of rock: where, how thick, and how high it stands over the clouds. */
export interface Crag {
  a: number;
  b: number;
  r: number;
  h: number;
}

export class Summit {
  readonly groundY: number;
  /** The top of the clouds. */
  readonly cloudY: number;
  readonly reach: number;
  readonly cx: number;
  readonly cz: number;
  readonly crags: Crag[];
  /** The great temple's own crag, and the cliff the falls come down. */
  readonly seat: Crag;
  readonly wall: Crag;
  private readonly hx: number;
  private readonly hz: number;
  private readonly cosR: number;
  private readonly sinR: number;
  private readonly flip: 1 | -1;
  private readonly seed: number;
  private readonly view: THREE.Vector2;

  constructor(o: SummitOpts) {
    this.groundY = o.groundY;
    this.cloudY = o.groundY - 4.2;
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
    const at = (beta: number, rho: number, r: number, h: number): Crag => ({
      a: Math.cos(deg(beta)) * (rho + M),
      b: Math.sin(deg(beta)) * (rho + M),
      r,
      h,
    });
    this.seat = at(0, 138, 20, 12);
    this.wall = at(56, 150, 34, 41);
    this.crags = [
      // Round the temple: a few to either side, none in front of it.
      at(-16, 168, 8, 34),
      at(-20, 96, 5, 17),
      at(15, 182, 10, 41),
      at(21, 104, 5.5, 20),
      at(27, 190, 12, 46),
      at(-30, 178, 12, 45),
      // The forest of pillars.
      at(-49, 92, 5.5, 24),
      at(-54, 128, 8, 37),
      at(-58, 172, 11, 50),
      at(-63, 108, 6.5, 29),
      at(-67, 150, 9, 43),
      at(-72, 84, 5, 19),
      at(-76, 124, 8, 34),
      at(-84, 170, 13, 47),
      // Either side of the falls, and behind the player.
      at(40, 118, 6, 25),
      at(72, 108, 7, 27),
      at(84, 150, 10, 40),
      at(104, 100, 8, 30),
      at(128, 150, 13, 44),
      at(156, 110, 9, 31),
      at(-176, 160, 14, 46),
      at(-146, 104, 8, 29),
      at(-118, 140, 11, 40),
      at(-100, 92, 6, 22),
    ];
  }

  world(a: number, b: number): [number, number] {
    const sb = b * this.flip;
    return [this.cx + a * this.cosR - sb * this.sinR, this.cz + a * this.sinR + sb * this.cosR];
  }

  /** World yaw that turns a model's +x along the place's `beta`. */
  yawOf(beta: number): number {
    const [x, z] = this.world(Math.cos(beta), Math.sin(beta));
    return -Math.atan2(z - this.cz, x - this.cx);
  }

  /** Metres past the crag's edge at (x, z); negative on top of it. */
  rim(x: number, z: number): number {
    const dx = x - this.cx,
      dz = z - this.cz;
    const l = Math.hypot(dx, dz) || 1;
    const ahead = (dx * this.view.x + dz * this.view.y) / l;
    // The drop comes right behind the green, so the clouds open up below it.
    const wide = THREE.MathUtils.lerp(19, 4.2, smoothstep(-0.3, 0.75, ahead));
    const wob = 0.8 + 0.44 * fbm(x * 0.07 + 5, z * 0.07 - 2, 3, this.seed + 3);
    const d = Math.hypot(Math.max(0, Math.abs(dx) - this.hx), Math.max(0, Math.abs(dz) - this.hz));
    return d - wide * wob;
  }

  /** Points round the crag's edge, about `step` metres apart, `out` metres past it. */
  edge(step: number, out: number): { x: number; z: number; yaw: number }[] {
    const pts: { x: number; z: number; yaw: number }[] = [];
    let last: [number, number] | null = null;
    for (let i = 0; i < 720; i++) {
      const th = (i / 720) * Math.PI * 2;
      const c = Math.cos(th),
        s = Math.sin(th);
      let lo = 0,
        hi = this.hx + this.hz + 40;
      for (let k = 0; k < 14; k++) {
        const m = (lo + hi) / 2;
        if (this.rim(this.cx + c * m, this.cz + s * m) < out) lo = m;
        else hi = m;
      }
      const x = this.cx + c * lo,
        z = this.cz + s * lo;
      if (last && Math.hypot(x - last[0], z - last[1]) < step) continue;
      last = [x, z];
      pts.push({ x, z, yaw: -th });
    }
    return pts;
  }

  /** Height of the crag's top, and the plunge into the clouds round it. */
  heightAt = (x: number, z: number): number => {
    const r = this.rim(x, z);
    const d = Math.hypot(
      Math.max(0, Math.abs(x - this.cx) - this.hx),
      Math.max(0, Math.abs(z - this.cz) - this.hz),
    );
    const bumps =
      (fbm(x * 0.1, z * 0.1, 3, this.seed) - 0.42) * 1.3 * smoothstep(2.5, 8, d) * smoothstep(0, -5, r);
    const lip = 0.12 * noise2(x * 0.8, z * 0.8, 3) * smoothstep(-2.4, 0, r) * smoothstep(1.5, 3, d);
    return this.groundY + bumps + lip - 30 * smoothstep(-0.4, 4.6, r);
  };
}
