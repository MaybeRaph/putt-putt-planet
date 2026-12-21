import * as THREE from 'three';
import { PHYSICS, type Vec3 } from '@ppp/shared';

export type Palette = 'default' | 'colorblind' | 'contrast';

/** Aim colours. The colourblind palette (blue -> orange -> vermillion) is Okabe-Ito based. */
export const PALETTES: Record<Palette, [string, string, string]> = {
  default: ['#4cff7a', '#ffe14d', '#ff4d4d'],
  colorblind: ['#56b4e9', '#e69f00', '#d55e00'],
  contrast: ['#ffffff', '#ffff00', '#ff00ff'],
};

export function powerColor(p: number, palette: Palette): THREE.Color {
  const [a, b, c] = PALETTES[palette].map((h) => new THREE.Color(h));
  return p < 0.5 ? a.lerp(b, p * 2) : b.lerp(c, (p - 0.5) * 2);
}

/**
 * Aim arrow (length and colour = power, plus tick marks so power never relies on colour alone)
 * and a short dotted preview of the path the putt will take (see ShotPredictor).
 */
export class AimView {
  readonly root = new THREE.Group();
  private readonly arrow: THREE.Mesh;
  private readonly arrowMat: THREE.MeshBasicMaterial;
  private readonly dots: THREE.InstancedMesh;
  private readonly ticks: THREE.Mesh[] = [];
  palette: Palette = 'default';
  private readonly MAX_DOTS = 260;
  /** Where a Lob comes down. */
  private readonly spot: THREE.Mesh;
  /** v1.12 Planet Hopper Laser Sight level (0-3): a longer preview with extra bounces. */
  laser = 0;
  /** V2.0 Sniper: the preview reaches twice as far. */
  sniper = false;

  constructor() {
    const shape = new THREE.Shape();
    // unit arrow along +X, length 1
    shape.moveTo(0, -0.05);
    shape.lineTo(0.78, -0.05);
    shape.lineTo(0.78, -0.13);
    shape.lineTo(1, 0);
    shape.lineTo(0.78, 0.13);
    shape.lineTo(0.78, 0.05);
    shape.lineTo(0, 0.05);
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    this.arrowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    this.arrow = new THREE.Mesh(geo, this.arrowMat);
    this.arrow.renderOrder = 10;
    this.root.add(this.arrow);
    const tickGeo = new THREE.PlaneGeometry(0.03, 0.22);
    tickGeo.rotateX(-Math.PI / 2);
    const tickMat = new THREE.MeshBasicMaterial({
      color: 0x222222,
      depthTest: false,
      transparent: true,
      opacity: 0.6,
    });
    for (let i = 1; i <= 4; i++) {
      const t = new THREE.Mesh(tickGeo, tickMat);
      t.renderOrder = 11;
      this.ticks.push(t);
      this.root.add(t);
    }
    this.dots = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.035, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
      this.MAX_DOTS,
    );
    this.dots.frustumCulled = false;
    this.root.add(this.dots);
    this.spot = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.28, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false }),
    );
    this.spot.renderOrder = 10;
    this.root.add(this.spot);
    this.root.visible = false;
  }

  hide(): void {
    this.root.visible = false;
  }

  /** How much of a putt's path the preview shows: a length, and how many bounces beyond one. */
  reach(power: number): { distance: number; bounces: number } {
    const k = (1 + 0.45 * this.laser) * (this.sniper ? 2 : 1);
    return {
      distance: Math.min(5.5 * k, (0.6 + power * 6.5) * k),
      bounces: this.laser + (this.sniper ? 1 : 0),
    };
  }

  /**
   * @param ball ball centre
   * @param angle aim direction (0 = +X)
   * @param power 0..1
   * @param path ball centres along the putt, or null for the direction-only preview shown
   *   before charging
   * @param also paths of a Split's side balls
   * @param lands the path is a Lob's: ring the spot where it comes down (`lost`: off the course)
   */
  show(
    ball: THREE.Vector3,
    angle: number,
    power: number,
    path: Vec3[] | null,
    also: Vec3[][] = [],
    lands: 'no' | 'yes' | 'lost' = 'no',
  ): void {
    this.root.visible = true;
    this.arrow.visible = true;
    const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const ground = ball.clone().setY(ball.y - PHYSICS.ballRadius + 0.02);
    const len = 0.35 + power * 2.2;
    this.arrow.position.copy(ground).addScaledVector(dir, PHYSICS.ballRadius + 0.05);
    this.arrow.rotation.y = -angle;
    this.arrow.scale.set(len, 1, 1 + power * 0.6);
    this.arrowMat.color.copy(powerColor(power, this.palette));
    this.ticks.forEach((t, i) => {
      const k = (i + 1) / 5;
      t.visible = power >= k;
      t.position.copy(this.arrow.position).addScaledVector(dir, (0.35 + k * 2.2) * 0.78 * 0.98);
      t.position.y += 0.002;
      t.rotation.y = -angle;
    });

    // Dots along the path, evenly spaced, starting clear of the ball.
    const line = path ?? [
      [ball.x, ball.y, ball.z],
      [ball.x + dir.x * this.reach(power).distance, ball.y, ball.z + dir.z * this.reach(power).distance],
    ];
    const m = new THREE.Matrix4();
    let n = 0;
    for (const l of [line as Vec3[], ...also]) {
      const pts = this.dotted(l, this.MAX_DOTS - n);
      pts.forEach((p, i) => {
        // A lob's dots stay big to the end: the landing is what you are aiming.
        const size = lands !== 'no' ? 1.15 : 1.3 - i / pts.length;
        m.makeScale(size, size, size).setPosition(p.x, p.y - PHYSICS.ballRadius * 0.7, p.z);
        this.dots.setMatrixAt(n++, m);
      });
    }
    this.dots.count = n;
    const end = path?.[path.length - 1];
    this.spot.visible = lands !== 'no' && !!end;
    if (end) this.spot.position.set(end[0], end[1] - PHYSICS.ballRadius + 0.03, end[2]);
    // Size as well as colour, so red against white never has to be told apart.
    this.spot.scale.setScalar(lands === 'lost' ? 0.55 : 1);
    (this.spot.material as THREE.MeshBasicMaterial).color.set(lands === 'lost' ? '#ff4f5a' : '#ffffff');
    this.dots.instanceMatrix.needsUpdate = true;
  }

  /** While a Gust is ready: only an arrow at the rolling ball, along the wind. */
  showWind(ball: THREE.Vector3, angle: number): void {
    this.show(ball, angle, 0.45, [], []);
    this.arrowMat.color.set('#9fe8ff');
    this.ticks.forEach((t) => (t.visible = false));
  }

  private dotted(line: Vec3[], most: number): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    let next = 0.5;
    let travelled = 0;
    for (let i = 1; i < line.length && pts.length < most; i++) {
      const a = new THREE.Vector3(...line[i - 1]);
      const b = new THREE.Vector3(...line[i]);
      const seg = a.distanceTo(b);
      for (; next <= travelled + seg && pts.length < most; next += 0.2)
        pts.push(a.clone().lerp(b, seg ? (next - travelled) / seg : 0));
      travelled += seg;
    }
    return pts;
  }
}
