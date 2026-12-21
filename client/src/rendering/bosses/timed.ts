import * as THREE from 'three';
import {
  bridgeAt,
  joined,
  machineClock,
  shutterAt,
  yawFor,
  type BrokenLock,
  type Hole,
  type Obstacle,
  type Theme,
} from '@ppp/shared';
import { canvasTexture } from '../materials';
import { bake } from '../landmarks';
import { rng } from '../diorama/kit';
import { V, clamp01, mix, shop, type Own } from './kit';
import { dress } from '../surfaces';

/** The look of what comes and goes: gates, tentacles, fists, cogs, tails, and the cloud bridges. */

type Of<T extends Obstacle['type']> = Extract<Obstacle, { type: T }>;

export interface Timed {
  root: THREE.Group;
  /** Parts the camera should not pass through while they are down. */
  solid: THREE.Object3D[];
  /** `down` 0 to 1 (for a bridge: how much of it is there), `warn` 0 to 1, `here`: joined the fight. */
  update(s: { t: number; down: number; warn: number; here: number }): void;
}

/** Runs one of them off the hole's clock. True on the frame it lands. */
export class TimedView {
  readonly view: Timed;
  private was = false;
  constructor(
    private readonly hole: Hole,
    readonly o: Of<'shutter'> | Of<'bridge'>,
    theme: Theme,
    own: Own,
  ) {
    this.view = o.type === 'bridge' ? bridge(o, theme, own) : LOOKS[o.look](o, theme, own);
    this.view.root.position.set(...o.pos);
    this.view.root.rotation.y = yawFor(o.rotY);
  }

  update(t: number, log: BrokenLock[]): boolean {
    const clock = machineClock(this.hole, this.o, log, t);
    const here = joined(this.o.wave, log, t);
    const s =
      this.o.type === 'bridge'
        ? { down: bridgeAt(this.o, clock).there, warn: bridgeAt(this.o, clock).warn }
        : shutterAt(this.o, clock);
    this.view.root.visible = here > 0;
    this.view.update({ t, down: here < 1 ? 0 : s.down, warn: here < 1 ? 0 : s.warn, here });
    const lands = here >= 1 && s.down >= 1 && !this.was;
    this.was = here >= 1 && s.down >= 1;
    return lands && this.o.type === 'shutter';
  }
}

/** A dark patch on the green where something is about to land. */
function shadow(
  k: ReturnType<typeof shop>,
  into: THREE.Object3D,
  own: Own,
  w: number,
  d: number,
): THREE.MeshBasicMaterial {
  const soft = own(
    canvasTexture(
      64,
      (c, s) => {
        const g = c.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.6, 'rgba(255,255,255,0.8)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.clearRect(0, 0, s, s);
        c.fillStyle = g;
        c.fillRect(0, 0, s, s);
      },
      false,
    ),
  );
  const mat = own(
    new THREE.MeshBasicMaterial({
      color: '#12060c',
      map: soft,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const m = k.mesh(into, new THREE.PlaneGeometry(w, d), mat, 0, 0.01, 0);
  m.rotation.x = -Math.PI / 2;
  m.castShadow = m.receiveShadow = false;
  return mat;
}

const warnColour = new THREE.Color('#d81f2f'),
  calmColour = new THREE.Color('#12060c');
const tell = (mat: THREE.MeshBasicMaterial, warn: number, down: number, t: number): void => {
  mat.color.copy(calmColour).lerp(warnColour, warn);
  mat.opacity = mix(0.2, 0.62, Math.max(warn * (0.7 + 0.3 * Math.sin(t * 26)), down * 0.8));
};

/** A gate in the Sakura style: a red frame, and two paper doors that slide together. */
function shoji(o: Of<'shutter'>, _theme: Theme, own: Own): Timed {
  const k = shop(own);
  const root = new THREE.Group();
  const [sx, sy, sz] = o.size;
  const red = k.paint('#c8372b', { roughness: 0.55 });
  const black = k.paint('#241a1c', { roughness: 0.6 });
  const frame = new THREE.Group();
  root.add(frame);
  for (const s of [1, -1]) {
    k.mesh(
      frame,
      new THREE.CylinderGeometry(0.075, 0.09, sy + 0.62, 14),
      red,
      0,
      (sy + 0.62) / 2 - 0.05,
      s * (sz / 2 + 0.03),
    );
    k.mesh(frame, new THREE.CylinderGeometry(0.11, 0.12, 0.16, 14), black, 0, 0.05, s * (sz / 2 + 0.03));
  }
  k.mesh(frame, new THREE.BoxGeometry(0.14, 0.1, sz + 0.26), red, 0, sy + 0.12, 0);
  for (const s of [1, -1]) {
    const beam = k.mesh(
      frame,
      new THREE.BoxGeometry(0.2, 0.12, sz / 2 + 0.36),
      red,
      0,
      sy + 0.52,
      s * (sz / 4 + 0.16),
    );
    beam.rotation.x = -s * 0.07;
    const cap = k.mesh(
      frame,
      new THREE.BoxGeometry(0.28, 0.06, sz / 2 + 0.42),
      black,
      0,
      sy + 0.61,
      s * (sz / 4 + 0.18),
    );
    cap.rotation.x = -s * 0.07;
  }
  bake(frame, own);
  const paper = own(
    canvasTexture(
      256,
      (c, s) => {
        c.fillStyle = '#fff3dc';
        c.fillRect(0, 0, s, s);
        c.fillStyle = 'rgba(216,64,44,0.9)';
        c.beginPath();
        c.arc(s / 2, s / 2, s * 0.19, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#4a2c22';
        for (const x of [0, 0.32, 0.64, 0.965]) c.fillRect(x * s, 0, s * 0.035, s);
        for (const y of [0, 0.235, 0.485, 0.735, 0.965]) c.fillRect(0, y * s, s, s * 0.03);
      },
      false,
    ),
  );
  const door = own(
    new THREE.MeshStandardMaterial({
      map: paper,
      roughness: 0.8,
      emissive: '#ffb763',
      emissiveMap: paper,
      emissiveIntensity: 0.25,
    }),
  );
  const doors = [1, -1].map((s) => {
    const g = new THREE.Group();
    root.add(g);
    k.mesh(g, new THREE.BoxGeometry(sx * 0.6, sy, sz / 2 - 0.03), door, 0, sy / 2, 0);
    return { g, s };
  });
  // The lamp over it: gold while the way is open.
  const lamp = own(
    new THREE.MeshStandardMaterial({
      color: '#ffd27a',
      emissive: '#ffb02e',
      emissiveIntensity: 1.6,
      roughness: 0.5,
    }),
  );
  const bulb = k.mesh(root, new THREE.SphereGeometry(0.15, 18, 14), lamp, 0, sy + 0.32, 0);
  bulb.scale.y = 1.25;
  bulb.castShadow = false;
  const path = own(
    new THREE.MeshBasicMaterial({
      color: '#ffcf6b',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      blending: THREE.AdditiveBlending,
    }),
  );
  const glow = k.mesh(root, new THREE.PlaneGeometry(1.5, sz * 0.8), path, 0, 0.011, 0);
  glow.rotation.x = -Math.PI / 2;
  glow.castShadow = glow.receiveShadow = false;
  const gold = new THREE.Color('#ffb02e'),
    off = new THREE.Color('#5a1410');
  return {
    root,
    solid: doors.map((d) => d.g.children[0]),
    update({ t, down, warn, here }) {
      root.position.y = o.pos[1] + (1 - here) * 5 * (1 - here);
      const w = sz / 4;
      // Open: folded away behind the posts, edge on.
      for (const { g, s } of doors) {
        g.scale.z = mix(0.12, 1, down);
        g.position.z = s * mix(sz / 2 - w * 0.12, w, down);
        g.position.x = warn && down < 0.02 ? Math.sin(t * 60) * 0.008 : 0;
      }
      const open = 1 - down;
      lamp.emissive.copy(off).lerp(gold, open * (warn ? 0.55 + 0.45 * Math.sin(t * 24) : 1));
      lamp.emissiveIntensity = 0.4 + open * 1.6;
      path.opacity = 0.34 * open * (warn ? 0.5 + 0.5 * Math.sin(t * 24) : 1);
    },
  };
}

/** An arm that rears up beside the lane and slams down across it: the kraken's, or a dragon's tail. */
function limbSlam(o: Of<'shutter'>, own: Own, look: 'tentacle' | 'tail'): Timed {
  const k = shop(own);
  const root = new THREE.Group();
  const [sx, sy, sz] = o.size;
  const dark = shadow(k, root, own, sx * 2, sz * 1.1);
  const kraken = look === 'tentacle';
  // It hinges at one end of the lane; its middle line lies half its height above the floor.
  const hinge = new THREE.Group();
  hinge.position.set(0, sy * 0.42, sz / 2 + (kraken ? 0.12 : 0.55));
  root.add(hinge);
  const L = sz + (kraken ? 0.2 : 0.6);
  const skin = dress(k.paint('#ffffff', { vertexColors: true, roughness: 0.4 }), 'candy', {
    size: 0.6,
    relief: 0.6,
    tone: 0.8,
  });
  const a = new THREE.Color(kraken ? '#7c2a78' : '#0f5d72'),
    b = new THREE.Color(kraken ? '#e2608f' : '#1f9d86'),
    under = new THREE.Color(kraken ? '#ffc2c9' : '#ffe2a3');
  const pts = [
    V(0, -0.15, 0.25),
    V(0, 0.06, -L * 0.18),
    V(0.04, 0, -L * 0.5),
    V(-0.04, -0.02, -L * 0.8),
    V(0.1, 0.02, -L),
  ];
  const thick = (t: number): number => mix(sx * 0.62, kraken ? sx * 0.2 : sx * 0.3, Math.pow(t, 0.8));
  const arm = k.mesh(
    hinge,
    k.tint(k.limb(pts, thick, 60, 18), (p, n, out) => {
      const spot = Math.sin(p.z * 7) * Math.sin(p.x * 9 + p.y * 7);
      out.copy(a).lerp(b, clamp01(n.y * 0.5 + 0.35 + spot * 0.3));
      if (n.y < -0.3) out.lerp(under, clamp01((-n.y - 0.3) * 3));
    }),
    skin,
  );
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const extra = new THREE.Group();
  hinge.add(extra);
  if (kraken) {
    const cup = k.paint('#ffd3d6', { roughness: 0.5 });
    for (let i = 0; i < 13; i++) {
      const t = 0.14 + (i / 13) * 0.82;
      const p = curve.getPointAt(t);
      for (const s of [1, -1]) {
        const m = k.mesh(
          extra,
          new THREE.TorusGeometry(thick(t) * 0.27, thick(t) * 0.11, 6, 14),
          cup,
          p.x + s * thick(t) * 0.5,
          p.y - thick(t) * 0.8,
          p.z,
        );
        m.rotation.set(Math.PI / 2, s * 0.5, 0);
      }
    }
  } else {
    const fire = k.paint('#ff6a2b', { roughness: 0.75, emissive: '#ff3a10', emissiveIntensity: 0.25 });
    for (let i = 0; i < 12; i++) {
      const t = 0.08 + (i / 12) * 0.8;
      const p = curve.getPointAt(t).add(V(0, thick(t) * 0.85, 0));
      k.spike(extra, fire, p, p.clone().add(V(0, 0.26, 0.12)), 0.1, 6);
    }
    const end = curve.getPointAt(1);
    for (let i = 0; i < 9; i++) {
      const q = (i / 9) * Math.PI * 2;
      k.spike(
        extra,
        fire,
        end.clone().add(V(0, 0, 0.1)),
        end.clone().add(V(Math.cos(q) * 0.24, Math.sin(q) * 0.24, -0.55)),
        0.11,
        6,
      );
    }
  }
  bake(extra, own);
  return {
    root,
    solid: [arm],
    update({ t, down, warn, here }) {
      const up = 1.05 + Math.sin(t * 1.6 + o.phase) * 0.07 + warn * 0.28 * (1 - down);
      hinge.rotation.x = up * (1 - down * down);
      hinge.rotation.z =
        Math.sin(t * 1.1 + o.phase) * 0.1 * (1 - down) + (warn && down < 0.05 ? Math.sin(t * 40) * 0.03 : 0);
      hinge.position.y = sy * 0.42 - (1 - here) * 3.4;
      tell(dark, warn, down, t);
      dark.opacity *= here;
    },
  };
}

/** The Glacier King's fist. */
function fist(o: Of<'shutter'>, _theme: Theme, own: Own): Timed {
  const k = shop(own);
  const root = new THREE.Group();
  const [sx, sy, sz] = o.size;
  const dark = shadow(k, root, own, sx * 1.9, sz * 1.6);
  const hand = new THREE.Group();
  root.add(hand);
  const ice = dress(
    own(
      new THREE.MeshPhysicalMaterial({
        color: '#9fd6f4',
        roughness: 0.2,
        flatShading: true,
        clearcoat: 0.9,
        emissive: '#2f86cf',
        emissiveIntensity: 0.18,
      }),
    ),
    'ice',
    { size: 1.5, relief: 1.2 },
  );
  const deep = dress(
    own(
      new THREE.MeshPhysicalMaterial({
        color: '#4c93cc',
        roughness: 0.25,
        flatShading: true,
        clearcoat: 0.8,
      }),
    ),
    'ice',
    { size: 1.9, relief: 1.2 },
  );
  const lump = (x: number, y: number, z: number, a: number, b: number, c: number, mat: THREE.Material) => {
    const m = k.mesh(hand, new THREE.IcosahedronGeometry(1, 1), mat, x, y, z);
    m.scale.set(a, b, c);
    m.rotation.set(x * 3, z * 2, y);
    return m;
  };
  lump(0.05, sy * 0.55, 0, sx * 0.56, sy * 0.52, sz * 0.52, ice);
  for (let i = 0; i < 4; i++)
    lump(-sx * 0.4, sy * 0.36, (i - 1.5) * sz * 0.25, 0.23, 0.3, 0.2, i % 2 ? deep : ice);
  lump(-sx * 0.1, sy * 0.3, sz * 0.5, 0.3, 0.2, 0.17, deep);
  const arm = k.mesh(hand, new THREE.CylinderGeometry(0.3, 0.4, 3.4, 7), deep, 0.95, sy + 1.3, 0);
  arm.rotation.z = -0.62;
  for (let i = 0; i < 5; i++)
    k.spike(
      hand,
      ice,
      V(0.35 + i * 0.3, sy + 0.45 + i * 0.42, 0),
      V(0.05 + i * 0.32, sy + 0.75 + i * 0.5, 0),
      0.13,
      5,
    );
  bake(hand, own);
  return {
    root,
    solid: [hand],
    update({ t, down, warn, here }) {
      const lift = 2.5 + Math.sin(t * 1.4 + o.phase) * 0.12 + warn * 0.5 * (1 - down);
      hand.position.y = lift * (1 - down * down) + (1 - here) * 4;
      hand.position.x = warn && down < 0.05 ? Math.sin(t * 46) * 0.03 : 0;
      hand.rotation.z = (1 - down) * -0.12;
      tell(dark, warn, down, t);
      dark.opacity *= here;
    },
  };
}

/** A gate of brass bars that shoots up out of the floor, with a cog turning at either side. */
function cogGate(o: Of<'shutter'>, _theme: Theme, own: Own): Timed {
  const k = shop(own);
  const root = new THREE.Group();
  const [sx, sy, sz] = o.size;
  const brass = dress(k.paint('#d9a441', { metalness: 0.85, roughness: 0.28 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const steel = dress(k.paint('#59616d', { metalness: 0.85, roughness: 0.4 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const slot = k.mesh(root, new THREE.BoxGeometry(sx + 0.12, 0.02, sz), steel, 0, 0.004, 0);
  slot.castShadow = false;
  const gate = new THREE.Group();
  root.add(gate);
  const n = Math.max(4, Math.round(sz / 0.24));
  for (let i = 0; i < n; i++) {
    const z = ((i + 0.5) / n - 0.5) * sz;
    k.mesh(gate, new THREE.CylinderGeometry(0.06, 0.06, sy, 12), i % 2 ? brass : steel, 0, sy / 2, z);
    k.mesh(gate, new THREE.SphereGeometry(0.085, 14, 10), brass, 0, sy, z);
  }
  for (const y of [0.28, 0.72]) k.mesh(gate, new THREE.BoxGeometry(sx * 0.5, 0.09, sz), brass, 0, sy * y, 0);
  bake(gate, own);
  const lampMat = own(
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#6dff8a', emissiveIntensity: 1.4 }),
  );
  const wheels = [1, -1].map((s) => {
    const g = new THREE.Group();
    g.position.set(0, 0.34, s * (sz / 2 + 0.2));
    root.add(g);
    k.mesh(g, new THREE.CylinderGeometry(0.27, 0.27, 0.12, 10), brass).rotation.z = Math.PI / 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const t = k.mesh(
        g,
        new THREE.BoxGeometry(0.12, 0.11, 0.11),
        brass,
        0,
        Math.cos(a) * 0.3,
        Math.sin(a) * 0.3,
      );
      t.rotation.x = -a;
    }
    bake(g, own);
    const lamp = k.mesh(root, new THREE.SphereGeometry(0.075, 14, 10), lampMat, 0, 0.78, s * (sz / 2 + 0.2));
    lamp.castShadow = false;
    return { g, s };
  });
  const go = new THREE.Color('#6dff8a'),
    stop = new THREE.Color('#ff3b30');
  let was = 0;
  let turn = 0;
  return {
    root,
    solid: [gate],
    update({ t, down, warn, here }) {
      root.position.y = o.pos[1] - (1 - here) * 1.4;
      gate.position.y = (down - 1) * (sy + 0.12) + (warn && down < 0.05 ? 0.05 + Math.sin(t * 44) * 0.03 : 0);
      gate.visible = down > 0.01 || warn > 0;
      turn += Math.abs(down - was) * 2.4 + 0.004;
      was = down;
      for (const { g, s } of wheels) g.rotation.x = turn * s;
      lampMat.emissive.copy(go).lerp(stop, down > 0.5 ? 1 : warn ? 0.5 + 0.5 * Math.sin(t * 26) : 0);
    },
  };
}

const LOOKS: Record<Of<'shutter'>['look'], (o: Of<'shutter'>, theme: Theme, own: Own) => Timed> = {
  shoji,
  fist,
  cog: cogGate,
  tentacle: (o, _t, own) => limbSlam(o, own, 'tentacle'),
  tail: (o, _t, own) => limbSlam(o, own, 'tail'),
};

/** A bridge of light and cloud. Its outline stays, so you can see where it will come back. */
function bridge(o: Of<'bridge'>, _theme: Theme, own: Own): Timed {
  const k = shop(own);
  const root = new THREE.Group();
  const [sx, sy, sz] = o.size;
  const runes = own(
    canvasTexture(
      256,
      (c, s) => {
        c.fillStyle = '#fff6df';
        c.fillRect(0, 0, s, s);
        c.strokeStyle = '#e8b85a';
        c.lineWidth = s * 0.022;
        c.strokeRect(s * 0.06, s * 0.06, s * 0.88, s * 0.88);
        // The endless knot, more or less.
        c.lineWidth = s * 0.028;
        for (const q of [0.3, 0.5, 0.7]) {
          c.beginPath();
          c.moveTo(s * 0.22, q * s);
          c.lineTo(s * 0.78, q * s);
          c.moveTo(q * s, s * 0.22);
          c.lineTo(q * s, s * 0.78);
          c.stroke();
        }
        c.beginPath();
        c.arc(s / 2, s / 2, s * 0.31, 0, Math.PI * 2);
        c.stroke();
      },
      false,
    ),
  );
  runes.wrapS = THREE.RepeatWrapping;
  runes.repeat.set(Math.max(1, Math.round(sx / sz)), 1);
  const top = own(
    new THREE.MeshStandardMaterial({
      map: runes,
      emissive: '#ffd98a',
      emissiveMap: runes,
      emissiveIntensity: 0.45,
      roughness: 0.55,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const slab = k.mesh(root, new THREE.BoxGeometry(sx - 0.1, sy, sz), top, 0, -sy / 2 + 0.004, 0);
  slab.castShadow = true;
  const puffMat = own(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 1,
      emissive: '#fff0da',
      emissiveIntensity: 0.25,
      transparent: true,
    }),
  );
  const r = rng(Math.round(o.pos[0] * 31 + o.pos[2] * 17) + 7);
  const puffs = new THREE.Group();
  root.add(puffs);
  for (let i = 0; i < 14; i++) {
    const m = k.mesh(
      puffs,
      k.blob(V(0.24 + r() * 0.2, 0.16 + r() * 0.1, 0.24 + r() * 0.18), 0.12, i, 1.8, 14),
      puffMat,
      (r() - 0.5) * sx * 0.95,
      -0.22 - r() * 0.12,
      (i % 2 ? 1 : -1) * (sz / 2 - 0.12 + r() * 0.2),
    );
    m.castShadow = false;
  }
  bake(puffs, own);
  const line = own(new THREE.LineBasicMaterial({ color: '#fff0c4', transparent: true, opacity: 0.5 }));
  const box = own(new THREE.BoxGeometry(sx - 0.1, 0.01, sz));
  const edges = new THREE.LineSegments(own(new THREE.EdgesGeometry(box)), line);
  root.add(edges);
  return {
    root,
    solid: [],
    update({ t, down, warn }) {
      const k1 = clamp01(down);
      const flick = warn ? 0.55 + 0.45 * Math.sin(t * 30) : 1;
      top.opacity = k1 * (0.55 + 0.4 * flick);
      top.emissiveIntensity = 0.3 + (1 - k1) * 1.6 + warn * flick * 0.9;
      slab.visible = puffs.visible = k1 > 0.01;
      puffMat.opacity = k1 * 0.95;
      puffs.position.y = Math.sin(t * 1.2 + o.phase) * 0.025 - (1 - k1) * 0.5;
      slab.scale.set(mix(0.94, 1, k1), 1, mix(0.8, 1, k1));
      line.opacity = 0.28 + 0.2 * Math.sin(t * 2.4);
    },
  };
}
