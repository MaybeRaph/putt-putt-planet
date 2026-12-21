import * as THREE from 'three';
import { DT, lockAt, yawFor, type Boss, type BrokenLock, type Hole } from '@ppp/shared';
import { canvasTexture } from '../materials';
import { buildFigure } from './figures';
import { V, clamp01, mix, shop, type BossMood, type Figure, type Own } from './kit';
import { standModel } from '../props';
import { dress } from '../surfaces';

/** The colour a boss's locks, chains and name are lit in. */
export const BOSS_COLOURS: Record<Boss['figure'], string> = {
  mill: '#ffb42e',
  candy: '#ff5f9e',
  king: '#5fe0ff',
  clock: '#ffb03b',
  void: '#b07bff',
  fox: '#ff6a45',
  kraken: '#ff6fa3',
  dragon: '#4fe0b8',
};

/** A link every so often along a chain (metres). */
const LINK_GAP = 0.15;
/** How wide (from its middle) and how tall each boss is, to fade it when it hides the ball. */
const HULL: Record<Boss['figure'], [number, number]> = {
  mill: [0.75, 2.6],
  candy: [1.7, 5.4],
  king: [2, 4.8],
  clock: [1.6, 4.9],
  void: [0.9, 2.6],
  fox: [1.3, 4],
  kraken: [1.6, 3.4],
  dragon: [1.5, 4.4],
};
/** How long a broken lock's pieces fly, and its chain falls (seconds). */
const FALL = 1.1;

/**
 * A little light of its own: bosses stand with their backs to the low sun, and a face you can't
 * read is no fun to fight.
 */
const lift = (m: THREE.MeshStandardMaterial): void => {
  if (m.userData.lifted) return;
  m.userData.lifted = true;
  // (On top of what it already does: most of a boss wears a surface.)
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.3;',
    );
  };
  m.customProgramCacheKey = () => `${key()}|boss-lift`;
};

interface LockView {
  root: THREE.Group;
  body: THREE.Group;
  bits: { m: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; from: THREE.Vector3 }[];
  chain: THREE.InstancedMesh;
  /** Hole time it broke at (-1: whole). */
  broke: number;
}

/**
 * A boss fight's own look: the figure, the locks with their chains, and the lid they hold over the
 * cup. Where everything is comes from the shared clock, so it matches what the ball hits.
 */
export class BossView {
  readonly root = new THREE.Group();
  readonly figure: Figure;
  readonly colour: string;
  /** A plain, unseen shape round the figure: what hides the ball is found with this. */
  readonly hull: THREE.Mesh;
  private readonly boss: Boss;
  private readonly locks: LockView[];
  private readonly lid = new THREE.Group();
  private readonly lidGems: THREE.MeshStandardMaterial[] = [];
  private readonly beam: THREE.Object3D;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private roarT = 0;
  private beatenT = -1;
  private readonly at = V();
  private readonly to = V();
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly dir = V();
  private readonly one = V(1, 1, 1);

  constructor(
    private readonly hole: Hole,
    own: Own,
  ) {
    const boss = (this.boss = hole.boss!);
    this.colour = BOSS_COLOURS[boss.figure];
    const k = shop(own);
    this.figure = buildFigure(boss.figure, own);
    const f = this.figure.root;
    const stand = new THREE.Group();
    stand.position.set(...boss.pos);
    stand.rotation.y = yawFor(boss.rotY);
    stand.scale.setScalar(boss.scale);
    stand.add(f);
    this.root.add(stand);
    // (It fades on its own: the locks and chains stay as they are.)
    stand.userData.fadeUnit = true;
    const [wide, tall] = HULL[boss.figure];
    this.hull = k.mesh(
      stand,
      new THREE.CylinderGeometry(wide, wide, tall, 12),
      own(new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })),
      0,
      tall / 2,
      0,
    );
    this.hull.castShadow = false;
    f.traverse((x) => {
      const m = (x as THREE.Mesh).material;
      if (m instanceof THREE.MeshStandardMaterial) lift(m);
    });

    const gold = k.paint('#ffc22e', {
      metalness: 0.35,
      roughness: 0.28,
      emissive: '#c87400',
      emissiveIntensity: 0.35,
    });
    const iron = dress(k.paint('#7b8299', { metalness: 0.5, roughness: 0.35 }), 'metal');
    const chainMat = k.paint('#ffd36b', {
      metalness: 0.4,
      roughness: 0.3,
      emissive: this.colour,
      emissiveIntensity: 0.28,
    });
    const dark = k.paint('#231a33', { roughness: 0.6 });
    const lit = k.glow(this.colour, 1.5);
    const rune = own(
      canvasTexture(
        128,
        (c, s) => {
          c.clearRect(0, 0, s, s);
          c.translate(s / 2, s / 2);
          c.strokeStyle = '#ffffff';
          c.lineWidth = s * 0.03;
          for (const r of [0.45, 0.34]) {
            c.beginPath();
            c.arc(0, 0, s * r, 0, Math.PI * 2);
            c.stroke();
          }
          for (let i = 0; i < 12; i++) {
            c.save();
            c.rotate((i / 12) * Math.PI * 2);
            c.fillStyle = '#ffffff';
            c.fillRect(-s * 0.012, -s * 0.43, s * 0.024, s * (i % 3 ? 0.05 : 0.09));
            c.restore();
          }
        },
        false,
      ),
    );
    const floor = own(
      new THREE.MeshBasicMaterial({
        color: this.colour,
        map: rune,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    const link = own(new THREE.TorusGeometry(0.05, 0.016, 6, 12));
    link.scale(1.45, 1, 1);
    this.locks = boss.locks.map((lock) => {
      // Enough links for the farthest this lock gets from the cup.
      const far =
        Math.hypot(lock.pos[0] - hole.cup[0], lock.pos[2] - hole.cup[2]) + (lock.orbit?.radius ?? 0);
      const links = Math.ceil((far * 1.12 + 1.5) / LINK_GAP);
      const root = new THREE.Group();
      this.root.add(root);
      const ring = k.mesh(root, new THREE.PlaneGeometry(1.15, 1.15), floor, 0, 0.012, 0);
      ring.rotation.x = -Math.PI / 2;
      ring.castShadow = ring.receiveShadow = false;
      const body = new THREE.Group();
      root.add(body);
      const bits: LockView['bits'] = [];
      const bit = (m: THREE.Object3D, vx: number, vy: number, vz: number): void => {
        bits.push({ m, v: V(vx, vy, vz), w: V(vz * 5, vx * 4, vy * 3), from: m.position.clone() });
      };
      // A fat padlock, in two halves that fly apart.
      for (const s of [1, -1]) {
        const half = standModel(body, 'set_lock_half');
        if (half) {
          half.rotation.y = s > 0 ? 0 : Math.PI;
          bit(half, s * 2.6, 3.2, s * 0.7);
        }
        const key = new THREE.CircleGeometry(0.075, 20);
        key.rotateY((s * Math.PI) / 2);
        bit(k.mesh(body, key, lit, s * 0.136, 0.4, 0), s * 1.8, 3.6, 0.4);
        const slot = new THREE.BoxGeometry(0.008, 0.16, 0.05);
        bit(k.mesh(body, slot, lit, s * 0.134, 0.31, 0), s * 1.5, 3.1, -0.3);
      }
      const bow = standModel(body, 'set_lock_bow');
      if (bow) {
        bow.position.y = 0.66;
        bit(bow, 0.3, 5, 0.5);
      }
      const chain = new THREE.InstancedMesh(link, chainMat, links);
      chain.castShadow = false;
      chain.frustumCulled = false;
      this.root.add(chain);
      return { root, body, bits, chain, broke: -1 };
    });

    // The lid: flush with the green, one gem for every lock.
    const r = Math.max(0.42, 0.3 * hole.cupScale + 0.12);
    this.lid.position.set(hole.cup[0], hole.cup[1], hole.cup[2]);
    this.root.add(this.lid);
    k.mesh(this.lid, new THREE.CylinderGeometry(r, r + 0.015, 0.03, 40), iron, 0, 0.012, 0);
    const band = k.mesh(this.lid, new THREE.TorusGeometry(r * 0.94, 0.022, 8, 44), gold, 0, 0.026, 0);
    band.rotation.x = Math.PI / 2;
    k.mesh(this.lid, new THREE.CylinderGeometry(r * 0.3, r * 0.34, 0.02, 28), gold, 0, 0.034, 0);
    k.mesh(this.lid, new THREE.BoxGeometry(r * 0.1, 0.012, r * 0.32), dark, 0, 0.045, 0);
    for (let i = 0; i < boss.locks.length; i++) {
      const a = (i / boss.locks.length) * Math.PI * 2;
      const mat = own(
        new THREE.MeshStandardMaterial({
          color: this.colour,
          emissive: this.colour,
          emissiveIntensity: 1.5,
          roughness: 0.3,
        }),
      );
      this.lidGems.push(mat);
      const g = k.mesh(
        this.lid,
        new THREE.SphereGeometry(0.055, 16, 12),
        mat,
        Math.cos(a) * r * 0.64,
        0.03,
        Math.sin(a) * r * 0.64,
      );
      g.scale.y = 0.55;
    }
    // Light out of the cup, once it opens.
    this.beamMat = own(
      new THREE.MeshBasicMaterial({
        color: this.colour,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    const cone = new THREE.CylinderGeometry(0.62, 0.24, 5, 30, 1, true);
    this.beam = k.mesh(this.root, cone, this.beamMat, hole.cup[0], hole.cup[1] + 2.5, hole.cup[2]);
    this.beam.castShadow = this.beam.receiveShadow = false;
  }

  /** The face the intro looks at, in the world, and the way it faces. */
  faceAt(): { pos: THREE.Vector3; dir: THREE.Vector3; reach: number } {
    const stand = this.figure.root.parent!;
    stand.updateMatrixWorld(true);
    return {
      pos: this.figure.face.clone().applyMatrix4(stand.matrixWorld),
      dir: V(1, 0, 0).transformDirection(stand.matrixWorld),
      reach: this.figure.reach * this.boss.scale,
    };
  }

  roar(): void {
    this.roarT = 1;
  }

  /** Beaten: everyone who is going to has holed out. */
  defeat(): void {
    if (this.beatenT < 0) this.beatenT = 0;
  }

  lockPos(i: number, log: BrokenLock[], t: number): THREE.Vector3 {
    return V(...lockAt(this.boss, i, log, t));
  }

  /** @param t seconds into the hole, on the clock everything runs on. */
  update(t: number, dt: number, log: BrokenLock[], look: THREE.Vector3 | null): void {
    const seen = log.filter((b) => b.tick * DT <= t);
    const last = seen[seen.length - 1];
    const since = last ? t - last.tick * DT : 99;
    this.roarT = Math.max(0, this.roarT - dt / 1.25);
    if (this.beatenT >= 0) this.beatenT = Math.min(1, this.beatenT + dt / 1.6);
    // It flinches, then roars.
    const roar = Math.max(
      Math.sin(clamp01(this.roarT) * Math.PI),
      Math.sin(clamp01((since - 0.35) / 1.1) * Math.PI),
    );
    const mood: BossMood = {
      t,
      dt,
      rage: seen.length / this.boss.locks.length,
      hurt: clamp01(1 - since / 0.5),
      roar: this.beatenT >= 0 ? 0 : roar,
      beaten: this.beatenT < 0 ? 0 : THREE.MathUtils.smoothstep(this.beatenT, 0, 1),
      look,
    };
    this.figure.update(mood);

    const open = seen.length >= this.boss.locks.length;
    this.locks.forEach((l, i) => {
      const hit = seen.find((b) => b.lock === i);
      l.broke = hit ? hit.tick * DT : -1;
      const age = hit ? t - l.broke : 0;
      const p = lockAt(this.boss, i, log, hit ? l.broke : t);
      l.root.position.set(p[0], p[1], p[2]);
      l.root.visible = !hit || age < FALL;
      const ring = l.root.children[0] as THREE.Mesh;
      ring.rotation.z = t * 0.6;
      ring.scale.setScalar(hit ? Math.max(0.01, 1 + age * 2.5) : 1 + Math.sin(t * 3 + i) * 0.04);
      ring.visible = !hit || age < 0.35;
      l.body.rotation.y = hit ? l.body.rotation.y : t * 0.9 + i;
      l.body.position.y = hit ? 0 : 0.05 + Math.sin(t * 2.1 + i * 1.7) * 0.035;
      for (const b of l.bits) {
        b.m.position.copy(b.from);
        b.m.rotation.set(0, 0, 0);
        b.m.scale.setScalar(1);
        if (!hit) continue;
        b.m.position.addScaledVector(b.v, age);
        b.m.position.y = Math.max(0.06, b.m.position.y - 7 * age * age);
        b.m.rotation.set(b.w.x * age, b.w.y * age, b.w.z * age);
        b.m.scale.setScalar(clamp01((FALL - age) / 0.4));
      }
      this.hang(l, p, hit ? age : 0, !!hit);
    });

    const openFor = open ? since : 0;
    this.lidGems.forEach((g, i) => {
      const off = i < seen.length;
      g.emissiveIntensity = off ? 0 : 1.2 + Math.sin(t * 4 + i) * 0.5;
      g.color.set(off ? '#3a3446' : this.colour);
    });
    // The lid jumps off and spins away.
    this.lid.visible = !open || openFor < 1.6;
    if (open) {
      this.lid.position.set(
        this.hole.cup[0] + openFor * 1.3,
        this.hole.cup[1] + Math.max(0, openFor * 5.2 - openFor * openFor * 4.4),
        this.hole.cup[2] + openFor * 0.7,
      );
      this.lid.rotation.set(openFor * 7, openFor * 3, openFor * 5);
      this.lid.scale.setScalar(clamp01((1.6 - openFor) / 0.5));
    }
    this.beamMat.opacity = open ? 0.09 + 0.26 * Math.exp(-openFor * 0.8) + Math.sin(t * 2.6) * 0.02 : 0;
    this.beam.visible = open && this.beatenT < 0;
    this.beam.rotation.y = t * 0.3;
  }

  /** How far the cup has opened: 0 shut, 1 open (the flag comes up with it). */
  cupOpen(t: number, log: BrokenLock[]): number {
    if (log.length < this.boss.locks.length) return 0;
    return clamp01((t - log[log.length - 1].tick * DT - 0.15) / 0.55);
  }

  /** Hang a lock's chain between it and the lid; a broken one drops and fades. */
  private hang(
    l: LockView,
    p: readonly [number, number, number] | number[],
    age: number,
    broken: boolean,
  ): void {
    l.chain.visible = !broken || age < FALL;
    if (!l.chain.visible) return;
    const cup = this.hole.cup;
    const from = this.at.set(p[0], p[1] + 0.5, p[2]);
    const to = this.to.set(cup[0], cup[1] + 0.06, cup[2]);
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    // Over people's heads in the middle, so it never seems to be in the way.
    const rise = Math.min(1.9, 0.75 + far * 0.17);
    const n = l.chain.count;
    const pos = (u: number, out: THREE.Vector3): THREE.Vector3 =>
      out.set(
        mix(from.x, to.x, u),
        mix(from.y, to.y, u) + Math.sin(u * Math.PI) * rise,
        mix(from.z, to.z, u),
      );
    const c = V();
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      pos(u, c);
      pos(Math.min(1, u + 0.02), this.dir)
        .sub(c)
        .normalize();
      this.q.setFromUnitVectors(V(1, 0, 0), this.dir);
      if (i % 2) this.q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2));
      let s = 1.15;
      if (broken) {
        const delay = u * 0.25;
        const a = Math.max(0, age - delay);
        c.y = Math.max(Math.min(p[1], cup[1]) + 0.03, c.y - 7 * a * a);
        s *= clamp01((FALL - age) / 0.35);
      }
      this.m4.compose(c, this.q, this.one.clone().multiplyScalar(Math.max(0.001, s)));
      l.chain.setMatrixAt(i, this.m4);
    }
    l.chain.instanceMatrix.needsUpdate = true;
  }
}

/** How far a machine that has just joined still has to fall (metres), `k` from 0 to 1. */
export const joinDrop = (k: number): number => {
  const u = 1 - clamp01(k);
  return 7 * u * u;
};
