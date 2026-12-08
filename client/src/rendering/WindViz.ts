import * as THREE from 'three';

/**
 * Wind you can see: a striped windsock by the tee and light streaks drifting downwind round
 * the ball (the flag and grass lean the same way).
 */

/** Strongest Gale push, for scaling how hard everything blows. */
const FULL = 0.85;
export const windStrength = (w: readonly [number, number]) => Math.min(1, Math.hypot(w[0], w[1]) / FULL);

const STREAKS = 34;
const BOX = 7;

export class WindViz {
  readonly root = new THREE.Group();
  private readonly dir: THREE.Vector3;
  private readonly k: number;
  private readonly sock = new THREE.Group();
  private readonly links: THREE.Object3D[] = [];
  private readonly streaks: THREE.InstancedMesh;
  private readonly seeds: THREE.Vector3[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private t = 0;

  constructor(wind: readonly [number, number], sockAt: THREE.Vector3 | null) {
    this.k = windStrength(wind);
    this.dir = new THREE.Vector3(wind[0], 0, wind[1]).normalize();

    if (sockAt) {
      const poleGeo = new THREE.CylinderGeometry(0.035, 0.045, 2.6, 8);
      const poleMat = new THREE.MeshStandardMaterial({ color: '#eceff1', roughness: 0.6 });
      this.owned.push(poleGeo, poleMat);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 0.55;
      pole.castShadow = true;
      this.sock.position.copy(sockAt);
      this.sock.add(pole);
      const orange = new THREE.MeshStandardMaterial({
        color: '#ff7a2f',
        roughness: 0.8,
        side: THREE.DoubleSide,
      });
      const white = new THREE.MeshStandardMaterial({
        color: '#fff8ea',
        roughness: 0.8,
        side: THREE.DoubleSide,
      });
      this.owned.push(orange, white);
      // Five hoops of cloth, each a link in a chain so the sock can droop and flap.
      let parent: THREE.Object3D = new THREE.Group();
      parent.position.y = 1.82;
      parent.rotation.y = -Math.atan2(this.dir.z, this.dir.x);
      this.sock.add(parent);
      const L = 0.24;
      for (let i = 0; i < 5; i++) {
        const r0 = 0.19 - i * 0.022,
          r1 = 0.19 - (i + 1) * 0.022;
        const geo = new THREE.CylinderGeometry(r1, r0, L, 14, 1, true);
        geo.rotateZ(-Math.PI / 2);
        geo.translate(L / 2, 0, 0);
        this.owned.push(geo);
        const link = new THREE.Mesh(geo, i % 2 ? white : orange);
        link.castShadow = true;
        if (i > 0) link.position.x = L;
        parent.add(link);
        this.links.push(link);
        parent = link;
      }
      this.root.add(this.sock);
    }

    const geo = new THREE.PlaneGeometry(0.46, 0.014);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.2 + this.k * 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.owned.push(geo, mat);
    this.streaks = new THREE.InstancedMesh(geo, mat, STREAKS);
    this.streaks.frustumCulled = false;
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < STREAKS; i++)
      this.seeds.push(new THREE.Vector3(rand() * BOX, 0.15 + rand() * 1.1, rand() * BOX));
    this.root.add(this.streaks);
  }

  /** @param focus the streaks drift through a box of air round this point (the ball). */
  update(dt: number, focus: THREE.Vector3, reducedMotion: boolean): void {
    this.t += reducedMotion ? 0 : dt;
    // Limp in a breeze, nearly straight out in a gale.
    const droop = (1 - this.k) * 0.3;
    this.links.forEach((l, i) => {
      l.rotation.z = -(i === 0 ? droop * 1.4 : droop * 0.7) + Math.sin(this.t * 7 - i) * 0.05 * this.k;
      l.rotation.y = Math.sin(this.t * 4.3 - i * 0.8) * 0.07;
    });
    const speed = 0.7 + this.k * 2.2;
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -Math.atan2(this.dir.z, this.dir.x),
    );
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const wrap = (v: number) => (((v % BOX) + BOX * 1.5) % BOX) - BOX / 2;
    this.seeds.forEach((seed, i) => {
      const x = wrap(seed.x + this.dir.x * speed * this.t - focus.x) + focus.x;
      const z = wrap(seed.z + this.dir.z * speed * this.t - focus.z) + focus.z;
      p.set(x, focus.y + seed.y - 0.1, z);
      // Each streak swells and fades as it goes, so none of them pops in or out.
      s.x = Math.max(0.001, Math.sin(this.t * 1.6 + i * 1.9) * 0.7 + 0.5);
      this.streaks.setMatrixAt(i, m.compose(p, q, s));
    });
    this.streaks.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.streaks.dispose();
    for (const o of this.owned) o.dispose();
  }
}
