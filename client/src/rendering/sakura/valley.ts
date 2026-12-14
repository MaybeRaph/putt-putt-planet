import * as THREE from 'three';
import { fbm, noise2, ridged, smoothstep } from '../noise';

/**
 * The shape of Sakura Valley: one place, seen from nine holes.
 *
 * The valley is laid out once, in its own coordinates (a, b) round the course: `a` runs towards the
 * mountain across the lake, `b` to the right of it. Each hole then turns the whole valley about the
 * course (and may flip it), so that the hero of that hole (the mountain over the lake, the pagoda
 * in blossom, the gates up the hill...) lies straight ahead of the tee camera. Nothing tall ever
 * stands within the window to the hero, and every other direction is a pleasant view as well.
 */

export type Hero = 'fuji' | 'pagoda' | 'gates' | 'village' | 'terraces' | 'bamboo';

/** Where each hero lies, as an angle in the valley's own coordinates (radians). */
const HERO_AT: Record<Hero, number> = {
  fuji: 0,
  pagoda: THREE.MathUtils.degToRad(27),
  gates: THREE.MathUtils.degToRad(-40),
  village: THREE.MathUtils.degToRad(-12),
  terraces: THREE.MathUtils.degToRad(128),
  bamboo: THREE.MathUtils.degToRad(-128),
};

export interface ValleyOpts {
  center: THREE.Vector2;
  half: THREE.Vector2;
  groundY: number;
  /** Unit vector (x, z) the player looks along from the tee. */
  view: THREE.Vector2;
  seed: number;
  hero: Hero;
  /** Turn the hero away from dead ahead by this much (radians), to the right when positive. */
  swing?: number;
  /** Flip the valley left for right. */
  mirror?: boolean;
}

/** A spot in the valley: world x, z and ground height. */
export interface Spot {
  x: number;
  z: number;
  y: number;
  /** World yaw (radians about Y) looking away from the course. */
  yaw: number;
}

export class Valley {
  readonly groundY: number;
  /** The level of the lake, a step below the meadow. */
  readonly lakeY: number;
  /** How far the course reaches from its middle. */
  readonly reach: number;
  private readonly cx: number;
  private readonly cz: number;
  private readonly hx: number;
  private readonly hz: number;
  private readonly cosR: number;
  private readonly sinR: number;
  private readonly flip: 1 | -1;
  private readonly seed: number;
  /** Lake: middle, half sizes, in the valley's coordinates. */
  private readonly lake: { a: number; b: number; ra: number; rb: number };
  /** Rises that carry the landmarks. */
  readonly pagodaSite: { a: number; b: number };
  readonly gateRoad: { beta: number; from: number; to: number };
  readonly terraceHill: { a: number; b: number };
  /** The mountain's foot. */
  readonly fuji: { a: number; b: number; h: number; r: number };

  constructor(o: ValleyOpts) {
    this.groundY = o.groundY;
    this.lakeY = o.groundY - 1.25;
    this.cx = o.center.x;
    this.cz = o.center.y;
    this.hx = o.half.x;
    this.hz = o.half.y;
    this.reach = Math.max(o.half.x, o.half.y);
    this.seed = o.seed;
    this.flip = o.mirror ? -1 : 1;
    const ang = Math.atan2(o.view.y, o.view.x);
    // Turn the valley so that the hero's direction becomes the view direction.
    const R = ang - this.flip * HERO_AT[o.hero] + (o.swing ?? 0) * this.flip * -1;
    this.cosR = Math.cos(R);
    this.sinR = Math.sin(R);
    const M = this.reach;
    this.lake = { a: 150 + M * 0.5, b: -6, ra: 100, rb: 112 };
    this.pagodaSite = { a: 132 + M * 0.35, b: 62 + M * 0.2 };
    this.gateRoad = { beta: HERO_AT.gates, from: 46 + M * 0.6, to: 112 + M * 0.5 };
    this.terraceHill = { a: -46 - M * 0.3, b: 96 + M * 0.3 };
    this.fuji = { a: 345, b: 14, h: 78, r: 185 };
  }

  // ── frames ───────────────────────────────────────────────────────────────────────────────

  /** World (x, z) of a point of the valley. */
  world(a: number, b: number): [number, number] {
    const sb = b * this.flip;
    return [this.cx + a * this.cosR - sb * this.sinR, this.cz + a * this.sinR + sb * this.cosR];
  }

  /** Valley coordinates of a world point. */
  local(x: number, z: number): [number, number] {
    const dx = x - this.cx,
      dz = z - this.cz;
    return [dx * this.cosR + dz * this.sinR, (-dx * this.sinR + dz * this.cosR) * this.flip];
  }

  /** World yaw of the valley's `a` axis (the way to the mountain). */
  get yawA(): number {
    return Math.atan2(this.sinR, this.cosR);
  }

  /** A landmark site given in the valley's coordinates. */
  spot(a: number, b: number): Spot {
    const [x, z] = this.world(a, b);
    return { x, z, y: this.heightAt(x, z), yaw: Math.atan2(z - this.cz, x - this.cx) };
  }

  /** Metres from the course's footprint (a rectangle: cheap). */
  private rect(x: number, z: number): number {
    return Math.hypot(Math.max(0, Math.abs(x - this.cx) - this.hx), Math.max(0, Math.abs(z - this.cz) - this.hz));
  }

  // ── the lake ─────────────────────────────────────────────────────────────────────────────

  /**
   * Metres inside the lake's shore (negative on land). A wobbly ellipse; the wobble keeps the
   * shore from looking drawn with a compass.
   */
  lakeDepth(a: number, b: number): number {
    const L = this.lake;
    const da = (a - L.a) / L.ra,
      db = (b - L.b) / L.rb;
    const wob = 1 + 0.2 * (fbm(a * 0.013 + 3, b * 0.013 - 2, 3, this.seed + 5) - 0.5) * 2;
    const q = Math.sqrt(da * da + db * db) * wob;
    let depth = (1 - q) * 96;
    // Headlands reach into the water for what is built by it: the pagoda's knoll, and the hill the
    // way of the gates climbs.
    const P = this.pagodaSite;
    depth -= 110 * (1 - smoothstep(18, 38, Math.hypot(a - P.a, b - P.b)));
    const G = this.gateRoad;
    const along = a * Math.cos(G.beta) + b * Math.sin(G.beta);
    const across = -a * Math.sin(G.beta) + b * Math.cos(G.beta);
    const past = Math.max(0, along - (G.to + 16), G.from - along);
    depth -= 110 * (1 - smoothstep(18, 44, Math.hypot(past, across)));
    return depth;
  }

  // ── height ───────────────────────────────────────────────────────────────────────────────

  /** Ground height at a world point. Flat at groundY under and round the course. */
  heightAt = (x: number, z: number): number => {
    const [a, b] = this.local(x, z);
    return this.groundY + this.relief(a, b, this.rect(x, z), x, z);
  };

  /** Height above the meadow at valley coordinates (a, b); `d` is the distance from the course. */
  private relief(a: number, b: number, d: number, x: number, z: number): number {
    const M = this.reach;
    const rho = Math.hypot(a, b);
    const free = smoothstep(7, 26, d);
    const seed = this.seed;
    // The meadow breathes a little.
    let h = (fbm(x * 0.035, z * 0.035, 2, seed) - 0.45) * 1.3 * free;

    // The lake's bowl, and the way to the mountain (kept low so nothing hides it).
    const lakeS = this.lakeDepth(a, b);
    const inLake = smoothstep(-30, 4, lakeS);
    const beta = Math.atan2(b, a);
    const fujiLane = Math.exp(-(((beta - Math.atan2(this.fuji.b, this.fuji.a)) / 0.42) ** 2)) * smoothstep(120, 220, rho);

    // Wooded hills climb with distance, but not over the lake or across the mountain's view.
    const noiseHills = 0.3 + 0.7 * fbm(a * 0.012 + 7, b * 0.012, 3, seed + 11);
    let hills = smoothstep(46 + M, 150 + M, rho) * 30 * noiseHills;
    hills += smoothstep(150, 320, rho) * 36 * (0.3 + 0.7 * ridged(a * 0.006, b * 0.006, 3, seed + 17));
    hills *= (1 - inLake) * (1 - 0.78 * fujiLane);

    // The way of the gates: a spur climbing straight away from the course to a shrine yard.
    const G = this.gateRoad;
    const ca = Math.cos(G.beta),
      sa = Math.sin(G.beta);
    const along = a * ca + b * sa;
    const across = -a * sa + b * ca;
    const roadMask = Math.exp(-((across / 11) ** 2)) * smoothstep(G.from - 30, G.from - 8, along);
    hills *= 1 - 0.9 * roadMask * (1 - smoothstep(G.to + 40, G.to + 70, along));
    const spurW = 17 + 12 * smoothstep(G.from, G.to + 20, along);
    const spur =
      24 * smoothstep(G.from - 14, G.to, along) * (1 - smoothstep(G.to + 24, G.to + 60, along)) * Math.exp(-((across / spurW) ** 2));
    h += hills + spur;

    // The pagoda's wooded knoll: round, with a flat top to build on.
    {
      const P = this.pagodaSite;
      const dd = Math.hypot(a - P.a, b - P.b);
      const knoll = 6 * (1 - smoothstep(8, 34, dd));
      h = THREE.MathUtils.lerp(h, knoll + 0.6 * hills * smoothstep(24, 40, dd), 1 - smoothstep(22, 40, dd));
      // (the top itself is a level terrace)
      h = THREE.MathUtils.lerp(h, 6, 1 - smoothstep(7, 10.5, dd));
    }

    // Tea terraces: a hill cut into steps.
    {
      const T = this.terraceHill;
      const dd = Math.hypot(a - T.a, b - T.b);
      const mound = 28 * (1 - smoothstep(8, 78, dd));
      if (mound > 0.05) {
        const step = 2.2;
        const q = mound / step;
        const terraced = (Math.floor(q) + smoothstep(0.72, 0.98, q - Math.floor(q))) * step;
        h = THREE.MathUtils.lerp(h, terraced + hills * 0.1, 1 - smoothstep(60, 92, dd));
      }
    }

    // The lake: a reedy bank, a shelf of shallows, then the deep.
    if (lakeS > -12) {
      const lakeLevel = this.lakeY - this.groundY;
      const bank = smoothstep(-12, 0, lakeS);
      const deep = smoothstep(1, 12, lakeS);
      const bed = lakeLevel - 2.2 * smoothstep(0, 8, lakeS) - 120 * deep;
      h = THREE.MathUtils.lerp(h, bed, bank);
    }
    // The far shore: a low strip, then foothills under the mountain.
    const F = this.fuji;
    if (lakeS < 0) {
      const foot = smoothstep(F.a - 120, F.a - 40, a) * (1 - smoothstep(60, 160, Math.abs(b - F.b)));
      h += 18 * foot * (0.4 + 0.6 * fbm(a * 0.02, b * 0.02, 3, seed + 23));
    }
    return h * (1 - 0 * M);
  }
}

export { noise2 };
