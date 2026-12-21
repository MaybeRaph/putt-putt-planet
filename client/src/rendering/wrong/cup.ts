import * as THREE from 'three';
import { PHYSICS, type Loadout } from '@ppp/shared';
import { BallView } from '../BallView';

const R = PHYSICS.ballRadius;
/** Half as wide again as the ball, so the ball at the end fits in it. */
const CUP_R = R * 1.42;
const CUP_H = R * 2.3;

/**
 * Wrong Golf, Bring the Cup: the thing you putt. A cup with its flag still in it, that scoots along
 * upright, leans into its turns and wobbles when it is hit.
 */
export class RollingCup {
  readonly group = new THREE.Group();
  private readonly flag = new THREE.Group();
  private readonly cloth: THREE.Mesh;
  private readonly rest: Float32Array;
  private readonly made: { dispose(): void }[] = [];
  private t = 0;
  private lean = new THREE.Vector2();
  private last = new THREE.Vector2();

  constructor(colour: string, ghost: boolean) {
    // A pale ball still gets a flag that can be seen.
    const hsl = { h: 0, s: 0, l: 0 };
    new THREE.Color(colour).getHSL(hsl);
    if (hsl.l > 0.8 || (hsl.s < 0.12 && hsl.l > 0.55)) colour = '#ff4d5e';
    const own = <T extends { dispose(): void }>(x: T): T => (this.made.push(x), x);
    const fade = ghost ? { transparent: true, opacity: 0.5 } : {};
    const wall: [number, number][] = [
      [0.02, 0.02],
      [CUP_R * 0.8, 0.02],
      [CUP_R * 0.86, 0.05],
      [CUP_R * 0.96, CUP_H - 0.02],
      [CUP_R * 1.0, CUP_H],
      [CUP_R * 1.07, CUP_H],
      [CUP_R * 1.09, CUP_H - 0.015],
      [CUP_R * 1.06, CUP_H - 0.05],
      [CUP_R * 0.93, 0.02],
      [CUP_R * 0.9, 0],
      [0, 0],
    ];
    const cup = new THREE.Mesh(
      own(
        new THREE.LatheGeometry(
          wall.map(([a, b]) => new THREE.Vector2(a, b)),
          36,
        ),
      ),
      own(
        new THREE.MeshPhysicalMaterial({
          color: '#fbf8f0',
          roughness: 0.35,
          clearcoat: 0.6,
          side: THREE.DoubleSide,
          ...fade,
        }),
      ),
    );
    cup.castShadow = !ghost;
    // A band in the player's own colour, to tell the cups apart.
    const band = new THREE.Mesh(
      own(new THREE.CylinderGeometry(CUP_R * 1.035, CUP_R * 1.005, CUP_H * 0.2, 36, 1, true)),
      own(
        new THREE.MeshStandardMaterial({ color: colour, roughness: 0.45, side: THREE.DoubleSide, ...fade }),
      ),
    );
    band.position.y = CUP_H * 0.6;
    const pole = new THREE.Mesh(
      own(new THREE.CylinderGeometry(0.014, 0.018, 0.95, 12)),
      own(new THREE.MeshStandardMaterial({ color: '#f7f2e6', roughness: 0.35, ...fade })),
    );
    pole.position.y = 0.475 + 0.02;
    pole.castShadow = !ghost;
    const W = 0.36;
    const cloth = own(new THREE.PlaneGeometry(W, 0.24, 10, 3));
    cloth.translate(W / 2 + 0.012, 0, 0);
    // A pennant: it narrows to a point.
    const p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - 0.92 * Math.max(0, p.getX(i) / W)));
    this.rest = Float32Array.from(p.array as Float32Array);
    this.cloth = new THREE.Mesh(
      cloth,
      own(
        new THREE.MeshStandardMaterial({
          color: colour,
          roughness: 0.7,
          side: THREE.DoubleSide,
          emissive: colour,
          emissiveIntensity: 0.12,
          ...fade,
        }),
      ),
    );
    this.cloth.position.y = 0.84;
    this.cloth.castShadow = !ghost;
    this.flag.add(pole, this.cloth);
    this.group.add(cup, band, this.flag);
    this.group.position.y = -R;
  }

  update(vel: THREE.Vector3, dt: number, heading: number, still: boolean): void {
    this.t += dt;
    const speed = Math.hypot(vel.x, vel.z);
    // It leans back as it sets off and forward as it brakes, like a glass on a tray.
    const ax = dt > 0 ? (vel.x - this.last.x) / dt : 0,
      az = dt > 0 ? (vel.z - this.last.y) / dt : 0;
    this.last.set(vel.x, vel.z);
    const k = Math.min(1, dt * 9);
    const cap = (v: number) => THREE.MathUtils.clamp(v * 0.035, -0.42, 0.42);
    this.lean.x += (cap(ax) - this.lean.x) * k;
    this.lean.y += (cap(az) - this.lean.y) * k;
    const shake = still ? 0 : Math.sin(this.t * 26) * Math.min(0.05, speed * 0.008);
    this.group.rotation.set(-this.lean.y + shake, 0, this.lean.x + shake * 0.6);
    // The pennant trails behind.
    this.flag.rotation.y = heading + Math.PI / 2;
    const p = this.cloth.geometry.attributes.position as THREE.BufferAttribute;
    const wave = still ? 0.012 : 0.02 + Math.min(0.04, speed * 0.006);
    for (let i = 0; i < p.count; i++) {
      const x = this.rest[i * 3];
      p.setZ(i, Math.sin(this.t * (5 + speed) - x * 15) * wave * (x / 0.36) * 1.6);
    }
    p.needsUpdate = true;
  }

  dispose(): void {
    this.made.forEach((m) => m.dispose());
  }
}

/** The ball that waits where the hole should be, and hops into the cup that gets to it. */
export class WaitingBall {
  readonly root = new THREE.Group();
  private readonly ball: BallView;
  private readonly at: THREE.Vector3;
  private readonly still = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private t = 0;
  private hop = -1;
  private readonly into = new THREE.Vector3();

  constructor(cup: THREE.Vector3, loadout: Loadout) {
    this.at = cup.clone().setY(cup.y + R + 0.05);
    this.ball = new BallView('waiting', { ...loadout, trail: 'trail.none' }, false);
    const tee = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.62, R * 0.26, 0.07, 24),
      new THREE.MeshStandardMaterial({ color: '#ffe08a', roughness: 0.4 }),
    );
    tee.position.copy(cup).setY(cup.y + 0.035);
    tee.receiveShadow = tee.castShadow = true;
    // Rings on the green, so the goal can be found from the tee.
    const rings = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.47, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false }),
    );
    rings.position.copy(cup).setY(cup.y + 0.012);
    this.root.add(this.ball.root, tee, rings);
  }

  /** The cup has arrived: in you go. */
  jump(cup: THREE.Vector3): void {
    this.hop = 0;
    this.into.copy(cup);
  }

  update(dt: number, calm: boolean): void {
    this.t += dt;
    const p = this.pos.copy(this.at);
    if (this.hop >= 0) {
      this.hop += dt;
      const k = Math.min(1, this.hop / 0.42);
      p.lerp(this.into, k);
      p.y += Math.sin(k * Math.PI) * 0.7;
      // (Another cup may still be on its way: after a moment there is a ball again.)
      if (this.hop > 1.6) this.hop = -1;
      this.ball.visibleBall = this.hop < 0 || k < 1;
    } else {
      this.ball.visibleBall = true;
      // It can't wait: a little bounce every few seconds.
      const beat = this.t % 2.6;
      if (!calm && beat < 0.7) p.y += Math.abs(Math.sin((beat / 0.35) * Math.PI)) * (beat < 0.35 ? 0.2 : 0.1);
    }
    this.ball.update(p, this.still, dt, false, calm);
  }

  dispose(): void {
    this.ball.dispose();
    this.root.removeFromParent();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose?.();
    });
  }
}
