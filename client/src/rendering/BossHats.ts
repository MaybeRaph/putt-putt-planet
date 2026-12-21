import * as THREE from 'three';
import { PHYSICS } from '@ppp/shared';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, toon } from './materials';

/**
 * V2.0: a hat from each boss, won the first time it goes down. Measured in ball radii: the origin
 * sits on top of the ball, whose centre is 0.85 below. Every hat is built once and then copied, so
 * a crew wearing the same one shares its shapes.
 */

const R = PHYSICS.ballRadius;
const made = new Map<string, THREE.Group>();
const UNDER = -0.85;

export function bossHat(id: string): THREE.Group | null {
  const build = HATS[id];
  if (!build) return null;
  let hat = made.get(id);
  if (!hat) {
    hat = new THREE.Group();
    build(hat);
    hat.scale.setScalar(R);
    hat.name = 'boss-hat';
    made.set(id, hat);
  }
  return hat.clone();
}

/** Sails, gears, clouds and tentacles. Parts say what they do in `userData`. */
export function moveBossHat(hat: THREE.Object3D, dt: number, speed: number, calm: boolean): void {
  if (hat.children[0]?.name !== 'boss-hat' || calm) return;
  const t = (hat.userData.t = ((hat.userData.t as number | undefined) ?? 0) + dt);
  hat.traverse((o) => {
    const { turn, sway, at, float } = o.userData as {
      turn?: number;
      sway?: number;
      at?: number;
      float?: number;
    };
    if (turn) o.rotation.y += dt * turn * (1 + speed * 0.8);
    if (sway) o.rotation.x = Math.sin(t * 2.2 + (at ?? 0)) * sway * (1 + Math.min(1, speed) * 0.6);
    if (float) o.position.y = (at ?? 0) + Math.sin(t * 1.8) * float;
  });
}

type Vec = [number, number, number];

/** Add one piece. */
function put(
  to: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: Vec = [0, 0, 0],
  rot: Vec = [0, 0, 0],
  scale: number | Vec = 1,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  if (typeof scale === 'number') m.scale.setScalar(scale);
  else m.scale.set(...scale);
  m.castShadow = true;
  to.add(m);
  return m;
}

/** A moving part: its children go round, sway or bob together. */
function part(to: THREE.Object3D, move: Record<string, number>, pos: Vec = [0, 0, 0], rot: Vec = [0, 0, 0]) {
  const holder = new THREE.Group();
  holder.position.set(...pos);
  holder.rotation.set(...rot);
  const g = new THREE.Group();
  g.userData = move;
  holder.add(g);
  to.add(holder);
  return g;
}

const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const tube = (top: number, bottom: number, high: number, sides = 24) =>
  new THREE.CylinderGeometry(top, bottom, high, sides);
const globe = (r: number, detail = 20) => new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7));
const ring = (r: number, thick: number, sides = 40) => new THREE.TorusGeometry(r, thick, 8, sides);

/** Several copies of a shape as one mesh. */
function many(
  geo: THREE.BufferGeometry,
  places: { p: Vec; r?: Vec; s?: number | Vec }[],
): THREE.BufferGeometry {
  const q = new THREE.Quaternion(),
    e = new THREE.Euler();
  return mergeGeometries(
    places.map(({ p, r = [0, 0, 0], s = 1 }) => {
      const k = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
      return geo
        .clone()
        .applyMatrix4(
          new THREE.Matrix4().compose(new THREE.Vector3(...p), q.setFromEuler(e.set(...r)).clone(), k),
        );
    }),
  )!;
}
const circle = <T>(n: number, f: (a: number, i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2, i));

/** A cog lying flat, its teeth pointing outwards. */
function cog(r: number, teeth: number, depth: number, thick: number, hole: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2,
      w = (Math.PI * 2) / teeth;
    for (const [k, rr] of [
      [0, r],
      [0.18, r + depth],
      [0.46, r + depth],
      [0.62, r],
    ]) {
      const x = Math.cos(a + w * k) * rr,
        y = Math.sin(a + w * k) * rr;
      if (i || k) s.lineTo(x, y);
      else s.moveTo(x, y);
    }
  }
  s.closePath();
  if (hole) s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true));
  return new THREE.ExtrudeGeometry(s, {
    depth: thick,
    bevelEnabled: true,
    bevelSize: 0.02,
    bevelThickness: 0.02,
    bevelSegments: 2,
    curveSegments: 24,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, -thick / 2, 0);
}

/** A tube along `points` that thins out towards its end. */
function arm(points: THREE.Vector3[], r0: number, r1: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const n = 26,
    sides = 9;
  const geo = new THREE.TubeGeometry(curve, n, 1, sides);
  const at = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3(),
    v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, p);
    const r = r0 + (r1 - r0) * Math.pow(i / n, 0.8);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      v.fromBufferAttribute(at, k).sub(p).multiplyScalar(r).add(p);
      at.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return geo;
}

function windmill(hat: THREE.Group): void {
  const wood = toon('#7a4a2b'),
    red = toon('#d8443a', { roughness: 0.5 }),
    wall = toon('#f6ecd9'),
    cloth = toon('#fffaf0').clone();
  cloth.side = THREE.DoubleSide;
  put(hat, globe(1.04, 28), toon('#6fc04a'), [0, UNDER, 0], [0, 0, 0], [1, 1, 1]).geometry =
    new THREE.SphereGeometry(1.04, 28, 8, 0, Math.PI * 2, 0, 0.82);
  put(hat, tube(0.35, 0.5, 1, 10), wall, [0, 0.58, 0]);
  put(hat, tube(0.53, 0.56, 0.14, 10), toon('#a9a099'), [0, 0.17, 0]);
  put(hat, tube(0.4, 0.42, 0.07, 10), wood, [0, 0.82, 0]);
  put(hat, new THREE.ConeGeometry(0.5, 0.52, 10), red, [0, 1.33, 0]);
  put(hat, globe(0.07, 10), toon('#ffcf4d', { metalness: 0.6 }), [0, 1.6, 0]);
  put(hat, box(0.2, 0.32, 0.06), wood, [0, 0.36, 0.45], [-0.15, 0, 0]);
  put(hat, box(0.13, 0.15, 0.05), toon('#ffd76a', { emissive: 0.6 }), [0, 0.68, 0.4], [-0.15, 0, 0]);
  const sails = part(hat, { turn: 1.6 }, [0, 0.98, 0.42], [Math.PI / 2 - 0.12, 0, 0]);
  put(sails, tube(0.09, 0.09, 0.2, 12), wood);
  const beam = box(0.06, 0.05, 0.98).translate(0, 0.05, 0.5),
    sheet = box(0.24, 0.02, 0.72).translate(0.13, 0.05, 0.6),
    slat = many(
      box(0.26, 0.035, 0.03),
      [0.28, 0.5, 0.72, 0.95].map((z) => ({ p: [0.13, 0.055, z] as Vec })),
    );
  for (const a of circle(4, (x) => x)) {
    put(sails, beam, wood, [0, 0, 0], [0, a, 0]);
    put(sails, sheet, cloth, [0, 0, 0], [0, a, 0]);
    put(sails, slat, red, [0, 0, 0], [0, a, 0]);
  }
}

/** Candy stripes that wind round a ball. */
function stripes(a: string, b: string, c: string): THREE.MeshStandardMaterial {
  const mat = toon('#ffffff', { roughness: 0.18 }).clone();
  mat.map = canvasTexture(256, (g, s) => {
    const n = 6;
    for (let i = 0; i < n * 2; i++) {
      g.fillStyle = [a, '#ffffff', b, '#ffffff', c, '#ffffff'][i % 6];
      g.beginPath();
      const x = (i / n) * s - s;
      g.moveTo(x, 0);
      g.bezierCurveTo(x + s * 0.1, s * 0.35, x + s * 0.4, s * 0.65, x + s * 0.5, s);
      g.lineTo(x + s * 0.5 + s / n, s);
      g.bezierCurveTo(x + s * 0.4 + s / n, s * 0.65, x + s * 0.1 + s / n, s * 0.35, x + s / n, 0);
      g.fill();
    }
  });
  return mat;
}

function jawbreaker(hat: THREE.Group): void {
  // A pleated paper cup, and three gobstoppers in it.
  const cup = tube(0.72, 0.5, 0.42, 36);
  const at = cup.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) {
    const a = Math.atan2(at.getZ(i), at.getX(i));
    const k = 1 + (Math.round((a / Math.PI) * 18) % 2 ? 0.07 : -0.03);
    at.setXYZ(i, at.getX(i) * k, at.getY(i), at.getZ(i) * k);
  }
  cup.computeVertexNormals();
  put(hat, cup, toon('#7a3df0', { roughness: 0.6 }), [0, 0.18, 0]);
  const a = part(hat, { turn: 0.5 }, [0, 0.62, 0], [0.12, 0, 0.1]);
  put(a, globe(0.56, 32), stripes('#ff4f9a', '#ffc93d', '#ff7a45'));
  const b = part(hat, { turn: -0.8 }, [0.05, 1.32, 0.02], [-0.1, 0, -0.14]);
  put(b, globe(0.4, 28), stripes('#3cc8ff', '#7a5cff', '#37e0b0'));
  const c = part(hat, { turn: 1.2 }, [-0.02, 1.82, 0], [0.1, 0, 0.2]);
  put(c, globe(0.26, 24), stripes('#7ddb3c', '#ffe14d', '#ff5fa2'));
  put(
    hat,
    many(
      globe(0.045, 8),
      circle(14, (x, i) => ({ p: [Math.cos(x) * 0.74, 0.4 + (i % 2) * 0.03, Math.sin(x) * 0.74] as Vec })),
    ),
    toon('#ffffff', { roughness: 0.3 }),
  );
}

function glacier(hat: THREE.Group): void {
  const ice = toon('#8fdcff', { roughness: 0.08, metalness: 0.15, emissive: 0.22, flat: true });
  const deep = toon('#4aa9ee', { roughness: 0.1, metalness: 0.2, emissive: 0.2, flat: true });
  const silver = toon('#e9f4fb', { metalness: 0.75, roughness: 0.2 });
  put(hat, tube(0.74, 0.7, 0.2, 40), silver, [0, 0.02, 0]);
  put(hat, ring(0.75, 0.045), silver, [0, 0.13, 0], [Math.PI / 2, 0, 0]);
  put(hat, ring(0.71, 0.05), silver, [0, -0.09, 0], [Math.PI / 2, 0, 0]);
  // A splinter of ice: six sides, a point on top.
  const splinter = mergeGeometries([
    tube(0.1, 0.13, 0.6, 6).translate(0, 0.3, 0),
    new THREE.ConeGeometry(0.1, 0.4, 6).translate(0, 0.8, 0),
  ])!;
  const spikes = (n: number, off: number, r: number, high: (i: number) => number, lean: number) =>
    many(
      splinter,
      circle(n, (a0, i) => {
        const a = a0 + off;
        const h = high(i);
        return {
          p: [Math.sin(a) * r, 0.02, Math.cos(a) * r] as Vec,
          r: [lean * Math.cos(a), 0, -lean * Math.sin(a)] as Vec,
          s: [0.85 + h * 0.35, h, 0.85 + h * 0.35] as Vec,
        };
      }),
    );
  put(
    hat,
    spikes(8, 0, 0.68, (i) => (i === 0 ? 1.45 : i % 2 ? 0.8 : 1.15), 0.2),
    ice,
  );
  put(
    hat,
    spikes(8, Math.PI / 8, 0.62, (i) => 0.55 + (i % 3) * 0.1, 0.42),
    deep,
  );
  put(
    hat,
    many(
      globe(0.13, 10),
      circle(16, (a, i) => ({
        p: [Math.sin(a) * 0.77, -0.05 + (i % 2) * 0.05, Math.cos(a) * 0.77] as Vec,
        s: 0.8 + (i % 3) * 0.2,
      })),
    ),
    toon('#ffffff', { roughness: 0.9 }),
  );
  put(
    hat,
    new THREE.OctahedronGeometry(0.16),
    toon('#ff4f7d', { roughness: 0.08, emissive: 0.35 }),
    [0, 0.08, 0.86],
    [0, 0, 0],
    [0.8, 1.15, 0.6],
  );
}

function escapement(hat: THREE.Group): void {
  const brass = toon('#e0ab48', { metalness: 0.75, roughness: 0.26 }),
    copper = toon('#b96a3a', { metalness: 0.7, roughness: 0.32 }),
    leather = toon('#5b3520', { roughness: 0.7 }),
    ink = toon('#2b2130');
  const brim = part(hat, { turn: 0.35 }, [0, 0.02, 0]);
  put(brim, cog(0.96, 18, 0.13, 0.1, 0.4), brass);
  put(hat, tube(0.6, 0.62, 0.92, 32), leather, [0, 0.5, 0]);
  put(hat, tube(0.635, 0.635, 0.1, 32), copper, [0, 0.16, 0]);
  put(hat, tube(0.625, 0.625, 0.07, 32), copper, [0, 0.93, 0]);
  const lid = part(hat, { turn: -0.9 }, [0.12, 1.02, 0]);
  put(lid, cog(0.34, 12, 0.08, 0.07, 0.12), brass);
  const small = part(hat, { turn: 1.4 }, [-0.36, 1.02, 0.12]);
  put(small, cog(0.15, 8, 0.06, 0.07, 0.05), copper);
  // The dial on the front, its hands going round.
  put(hat, tube(0.4, 0.4, 0.08, 36), brass, [0, 0.54, 0.6], [Math.PI / 2, 0, 0]);
  put(hat, tube(0.33, 0.33, 0.03, 36), toon('#fff6de'), [0, 0.54, 0.635], [Math.PI / 2, 0, 0]);
  put(
    hat,
    many(
      box(0.022, 0.075, 0.02),
      circle(12, (a) => ({
        p: [Math.sin(a) * 0.27, 0.54 + Math.cos(a) * 0.27, 0.655] as Vec,
        r: [0, 0, -a] as Vec,
      })),
    ),
    ink,
  );
  const long = part(hat, { turn: -1.8 }, [0, 0.54, 0.665], [Math.PI / 2, 0, 0]);
  put(long, box(0.03, 0.015, 0.26).translate(0, 0, -0.11), ink);
  const short = part(hat, { turn: -0.15 }, [0, 0.54, 0.675], [Math.PI / 2, 0, 0]);
  put(short, box(0.045, 0.015, 0.17).translate(0, 0, -0.07), toon('#c8342c'));
  put(hat, globe(0.035, 10), brass, [0, 0.54, 0.69]);
  // A wind-up key at the side.
  const key = part(hat, { turn: 0.8 }, [0.62, 0.55, 0], [0, 0, -Math.PI / 2]);
  put(key, tube(0.04, 0.04, 0.3, 10), copper, [0, 0.12, 0]);
  put(key, many(ring(0.12, 0.045, 20), [{ p: [0.12, 0.32, 0] }, { p: [-0.12, 0.32, 0] }]), brass);
}

function torii(hat: THREE.Group): void {
  const red = toon('#e0452c', { roughness: 0.45 }),
    dark = toon('#2a2230', { roughness: 0.6 }),
    straw = toon('#e6cf94'),
    paper = toon('#ffffff');
  const post = tube(0.062, 0.078, 0.98, 12),
    foot = tube(0.1, 0.11, 0.12, 12);
  const top = (w: number, high: number, deep: number) => {
    // The top beam curves up towards its ends.
    const geo = new THREE.BoxGeometry(w, high, deep, 14, 1, 1);
    const at = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++)
      at.setY(i, at.getY(i) + Math.pow(Math.abs(at.getX(i)) / (w / 2), 2.4) * 0.12);
    geo.computeVertexNormals();
    return geo;
  };
  const gate = (z: number, k: number) => {
    const g = new THREE.Group();
    g.position.z = z;
    g.scale.setScalar(k);
    put(
      g,
      many(post, [
        { p: [-0.42, 0.44, 0], r: [0, 0, -0.05] },
        { p: [0.42, 0.44, 0], r: [0, 0, 0.05] },
      ]),
      red,
    );
    put(g, many(foot, [{ p: [-0.45, -0.02, 0] }, { p: [0.45, -0.02, 0] }]), dark);
    put(g, box(1.06, 0.09, 0.09), red, [0, 0.7, 0]);
    put(g, top(1.26, 0.1, 0.14), red, [0, 0.95, 0]);
    put(g, top(1.36, 0.06, 0.2), dark, [0, 1.03, 0]);
    put(g, box(0.09, 0.17, 0.1), dark, [0, 0.825, 0]);
    hat.add(g);
  };
  gate(-0.42, 0.86);
  gate(0, 1);
  gate(0.42, 1.14);
  // A rope with paper streamers across the front gate.
  const rope = new THREE.CatmullRomCurve3(
    [-0.44, -0.2, 0, 0.2, 0.44].map((x) => new THREE.Vector3(x, 0.72 + x * x * 0.55, 0.52)),
  );
  put(hat, new THREE.TubeGeometry(rope, 20, 0.035, 8), straw);
  put(
    hat,
    many(
      box(0.07, 0.16, 0.012),
      [-0.25, 0, 0.25].map((x) => ({ p: [x, 0.6 + x * x * 0.6, 0.53] as Vec, r: [0, 0, 0.12] as Vec })),
    ),
    paper,
  );
  // Blossom at its feet.
  put(
    hat,
    many(
      new THREE.IcosahedronGeometry(0.13, 1),
      circle(15, (a, i) => ({
        p: [
          Math.sin(a) * (0.72 + (i % 2) * 0.06),
          -0.12 + (i % 3) * 0.05,
          Math.cos(a) * (0.72 + (i % 2) * 0.06),
        ] as Vec,
        s: 0.8 + ((i * 7) % 5) * 0.12,
      })),
    ),
    toon('#ffb7d2', { roughness: 0.9, flat: true }),
  );
}

function kraken(hat: THREE.Group): void {
  const skin = toon('#8b4fd6', { roughness: 0.32 }),
    pale = toon('#ffb0a0', { roughness: 0.5 }),
    white = toon('#ffffff', { roughness: 0.15 }),
    ink = toon('#1c1230', { roughness: 0.1 }),
    china = toon('#f7fbff', { roughness: 0.15 }),
    blue = toon('#2f7fd1', { roughness: 0.25 });
  const head = part(hat, { float: 0.02, at: 0 });
  put(head, globe(0.62, 32), skin, [0, 0.42, 0], [0, 0, 0], [1, 0.95, 0.95]);
  put(head, globe(0.5, 28), skin, [0, 0.82, -0.18], [-0.35, 0, 0], [1, 1.15, 1]);
  put(
    head,
    many(
      globe(0.07, 10),
      [
        [-0.34, 1.02, 0.02],
        [0.4, 0.9, -0.05],
        [0.12, 1.25, -0.02],
        [-0.18, 1.3, -0.2],
      ].map((p, i) => ({ p: p as Vec, s: [1, 0.7, 1.2, 0.8][i] })),
    ),
    pale,
  );
  for (const s of [-1, 1]) {
    put(head, globe(0.2, 20), white, [s * 0.25, 0.5, 0.46]);
    put(head, globe(0.12, 16), ink, [s * 0.235, 0.49, 0.57], [0, 0, 0], [0.85, 1.1, 0.8]);
    put(head, globe(0.035, 8), white, [s * 0.2, 0.55, 0.665]);
    put(head, globe(0.07, 10), pale, [s * 0.44, 0.33, 0.42], [0, 0, 0], [1, 0.6, 0.6]);
  }
  put(head, new THREE.TorusGeometry(0.07, 0.022, 8, 14, Math.PI), ink, [0, 0.34, 0.585], [0.1, 0, Math.PI]);
  // Its tea cup, worn at a tilt.
  const cup = new THREE.Group();
  cup.position.set(0.16, 1.42, -0.2);
  cup.rotation.set(-0.12, 0.4, -0.28);
  put(cup, tube(0.27, 0.16, 0.26, 24), china);
  put(cup, ring(0.27, 0.025, 28), blue, [0, 0.13, 0], [Math.PI / 2, 0, 0]);
  put(cup, tube(0.25, 0.25, 0.01, 24), toon('#a5622a', { roughness: 0.1 }), [0, 0.115, 0]);
  put(cup, ring(0.09, 0.028, 18), china, [0.27, 0.01, 0]);
  put(cup, tube(0.36, 0.3, 0.04, 28), china, [0, -0.14, 0]);
  put(cup, ring(0.36, 0.02, 28), blue, [0, -0.12, 0], [Math.PI / 2, 0, 0]);
  head.add(cup);
  // Eight arms over the ball, their tips curling away from it.
  circle(8, (a, i) => {
    const turn = new THREE.Group();
    turn.rotation.y = a + Math.PI / 8;
    hat.add(turn);
    const low = 1.12 + (i % 2) * 0.22;
    const on = (q: number, r: number, side = 0) =>
      new THREE.Vector3(side, UNDER + Math.cos(q) * r, Math.sin(q) * r);
    const bend = i % 2 ? 0.1 : -0.1;
    const line = [
      on(0.2, 1.08),
      on(0.5, 1.17, bend * 0.5),
      on(0.5 + (low - 0.5) * 0.5, 1.12, bend),
      on(low, 1.13, 0),
      on(low + 0.17, 1.27, -bend),
      on(low + 0.1, 1.42, -bend * 1.4),
      on(low - 0.03, 1.36, -bend),
    ];
    const g = part(turn, { sway: 0.035, at: i * 1.7 }, [0, UNDER, 0]);
    const shift = line.map((p) => p.clone().setY(p.y - UNDER));
    put(g, arm(shift, 0.19, 0.035), skin);
    put(
      g,
      many(
        globe(0.045, 8),
        [0.62, 0.8, 0.98].map((q, k) => ({
          p: [bend * (0.6 + k * 0.1) + 0.11, Math.cos(q) * 1.2, Math.sin(q) * 1.2] as Vec,
          s: 1.1 - k * 0.2,
        })),
      ),
      pale,
    );
  });
}

function throne(hat: THREE.Group): void {
  const gold = toon('#ffcf4d', { metalness: 0.7, roughness: 0.25 }),
    tile = toon('#1f9c94', { roughness: 0.4 }).clone(),
    stone = toon('#f5efe2'),
    red = toon('#b93a2b');
  /** A roof with corners that sweep up. */
  const roof = (r: number, high: number) => {
    const geo = new THREE.ConeGeometry(r, high, 32, 6, true);
    const at = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i),
        z = at.getZ(i);
      const out = Math.hypot(x, z) / r,
        a = Math.atan2(z, x);
      // Round into a square, hollow the slope, then lift the corners.
      const sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const corner = Math.pow(Math.abs(Math.sin(2 * a)), 3);
      const k = 1 + (Math.min(sq, 1.3) - 1) * 0.95;
      at.setXYZ(
        i,
        x * k,
        at.getY(i) - Math.sin(out * Math.PI) * high * 0.16 + corner * out * out * out * 0.13,
        z * k,
      );
    }
    geo.computeVertexNormals();
    return geo;
  };
  tile.side = THREE.DoubleSide;
  const house = part(hat, { float: 0.035, at: 0 });
  put(house, box(0.8, 0.12, 0.8), stone, [0, 0.16, 0]);
  put(house, box(0.92, 0.07, 0.92), gold, [0, 0.08, 0]);
  put(
    house,
    many(
      tube(0.05, 0.05, 0.36, 10),
      [-1, 1].flatMap((x) => [-1, 1].map((z) => ({ p: [x * 0.31, 0.4, z * 0.31] as Vec }))),
    ),
    red,
  );
  put(house, box(0.46, 0.34, 0.46), toon('#ffe9a8', { emissive: 0.5 }), [0, 0.4, 0]);
  put(house, roof(0.62, 0.36), tile, [0, 0.74, 0]);
  put(house, box(0.42, 0.2, 0.42), red, [0, 0.86, 0]);
  put(house, roof(0.44, 0.38), tile, [0, 1.12, 0]);
  put(house, tube(0.02, 0.05, 0.24, 10), gold, [0, 1.38, 0]);
  put(house, globe(0.075, 12), gold, [0, 1.44, 0]);
  put(
    house,
    many(globe(0.045, 10), [
      ...[-1, 1].flatMap((x) => [-1, 1].map((z) => ({ p: [x * 0.57, 0.68, z * 0.57] as Vec }))),
      ...[-1, 1].flatMap((x) => [-1, 1].map((z) => ({ p: [x * 0.41, 1.05, z * 0.41] as Vec, s: 0.8 }))),
    ]),
    gold,
  );
  // Clouds that drift round it.
  const sky = part(hat, { turn: 0.3 });
  put(
    sky,
    many(
      globe(0.24, 14),
      circle(13, (a, i) => ({
        p: [
          Math.sin(a) * (0.72 + (i % 2) * 0.1),
          -0.07 + ((i * 5) % 4) * 0.045,
          Math.cos(a) * (0.72 + (i % 2) * 0.1),
        ] as Vec,
        s: [1.1, 0.72 + ((i * 3) % 4) * 0.12, 1.1] as Vec,
      })),
    ),
    toon('#ffffff', { roughness: 1, emissive: 0.12 }),
  );
}

function horizon(hat: THREE.Group): void {
  const metal = toon('#3a3357', { metalness: 0.6, roughness: 0.35 });
  put(hat, tube(0.42, 0.56, 0.16, 28), metal, [0, 0.12, 0]);
  put(hat, ring(0.44, 0.035), toon('#ff9d3c', { emissive: 1.2 }), [0, 0.2, 0], [Math.PI / 2, 0, 0]);
  put(
    hat,
    many(
      box(0.07, 0.34, 0.07),
      circle(3, (a) => ({
        p: [Math.sin(a) * 0.45, 0.34, Math.cos(a) * 0.45] as Vec,
        r: [0.3 * Math.cos(a), 0, -0.3 * Math.sin(a)] as Vec,
      })),
    ),
    metal,
  );
  const hole = part(hat, { float: 0.05, at: 0 }, [0, 1.06, 0]);
  put(hole, globe(0.4, 32), new THREE.MeshBasicMaterial({ color: '#030208' }));
  // The ring of light bent round it, seen from the front and from the back.
  const halo = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
  put(hole, ring(0.43, 0.022, 56), halo).castShadow = false;
  put(hole, ring(0.43, 0.016, 56), halo, [0, 0, 0], [0, Math.PI / 2, 0]).castShadow = false;
  const glow = canvasTexture(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    const c = s / 2;
    for (let i = 0; i < 260; i++) {
      const r = 0.42 + ((i * 0.6180339) % 1) * 0.56;
      const from = i * 2.39996,
        long = 0.5 + ((i * 0.381966) % 1) * 2.2;
      const hot = 1 - (r - 0.42) / 0.56;
      g.strokeStyle = `hsla(${14 + hot * 34}, 100%, ${50 + hot * 38}%, ${0.12 + hot * 0.5})`;
      g.lineWidth = 1.4 + hot * 1.6;
      g.beginPath();
      g.arc(c, c, r * c, from, from + long);
      g.stroke();
    }
  });
  const disc = new THREE.RingGeometry(0.46, 1.12, 64).rotateX(-Math.PI / 2);
  const at = disc.attributes.position as THREE.BufferAttribute,
    uv = disc.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getX(i) / 2.24, 0.5 + at.getZ(i) / 2.24);
  const tilt = new THREE.Group();
  tilt.rotation.set(0.24, 0, 0.16);
  hole.add(tilt);
  const spin = part(tilt, { turn: 1.5 });
  put(
    spin,
    disc,
    new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  ).castShadow = false;
  put(spin, globe(0.05, 10), toon('#59d5ff', { emissive: 1 }), [1, 0, 0]);
  put(spin, globe(0.035, 10), toon('#ff5fa2', { emissive: 1 }), [-0.6, 0, 0.72]);
}

const HATS: Record<string, (hat: THREE.Group) => void> = {
  'hat.windmill': windmill,
  'hat.jawbreaker': jawbreaker,
  'hat.glacier': glacier,
  'hat.escapement': escapement,
  'hat.torii': torii,
  'hat.kraken': kraken,
  'hat.throne': throne,
  'hat.horizon': horizon,
};
