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
  private readonly MAX_DOTS = 64;
  /** v1.12 Planet Hopper Laser Sight level (0-3): a longer preview with extra bounces. */
  laser = 0;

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
    this.root.visible = false;
  }

  hide(): void {
    this.root.visible = false;
  }

  /** How much of a putt's path the preview shows: a length, and how many bounces beyond one. */
  reach(power: number): { distance: number; bounces: number } {
    const k = 1 + 0.45 * this.laser;
    return { distance: Math.min(5.5 * k, (0.6 + power * 6.5) * k), bounces: this.laser };
  }

  /**
   * @param ball ball centre
   * @param angle aim direction (0 = +X)
   * @param power 0..1
   * @param path ball centres along the putt, or null for the direction-only preview shown
   *   before charging
   */
  show(ball: THREE.Vector3, angle: number, power: number, path: Vec3[] | null): void {
    this.root.visible = true;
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
    const pts: THREE.Vector3[] = [];
    let next = 0.5;
    let travelled = 0;
    for (let i = 1; i < line.length && pts.length < this.MAX_DOTS; i++) {
      const a = new THREE.Vector3(...line[i - 1]);
      const b = new THREE.Vector3(...line[i]);
      const seg = a.distanceTo(b);
      for (; next <= travelled + seg && pts.length < this.MAX_DOTS; next += 0.2)
        pts.push(a.clone().lerp(b, seg ? (next - travelled) / seg : 0));
      travelled += seg;
    }
    const m = new THREE.Matrix4();
    const count = pts.length;
    for (let i = 0; i < count; i++) {
      const p = pts[i];
      const fade = 1 - i / Math.max(1, count);
      m.makeScale(fade + 0.3, fade + 0.3, fade + 0.3).setPosition(p.x, p.y - PHYSICS.ballRadius * 0.7, p.z);
      this.dots.setMatrixAt(i, m);
    }
    this.dots.count = count;
    this.dots.instanceMatrix.needsUpdate = true;
  }
}
