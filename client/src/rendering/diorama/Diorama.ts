import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Hole } from '@ppp/shared';
import { Flock, fbm, merge, paint, rng, rock, tree } from './kit';

/**
 * A miniature diorama of a Planet Hopper hole (v1.19), for the route cards: a sculpted island on
 * a block of clear resin, the way model makers build them. The island grows round the hole's own
 * route, so the fairway on it winds the same way as the hole it previews, with its rails, tee and
 * flag; a rocky peak with a waterfall stands behind it, and flock, little trees, sand and surf
 * cover the rest. Each world has its own colours and touches.
 *
 * Units: the block's top is 10 × 10, the sea's surface is at y = 0.
 */

export interface DioramaLook {
  /** Grass, its darker shade, sand, rock, moss, water, foam, wood, felt A/B, leaves, trunks. */
  grass: string;
  grassDark: string;
  sand: string;
  rock: string;
  moss: string;
  water: string;
  deep: string;
  fall: string;
  wood: string;
  feltA: string;
  feltB: string;
  leaves: string[];
  trunk: string;
  tree: 'round' | 'palm' | 'pine' | 'blossom';
  /** Behind the model: the world's sky (top, horizon) and the table it stands on. */
  backdrop: [string, string, string];
  /** A little snow (frozen) or glow (space) on top. */
  snow?: boolean;
}

export const LOOKS: Record<string, DioramaLook> = {
  meadow: {
    grass: '#5fae3e',
    grassDark: '#2f6b27',
    sand: '#efe3c2',
    rock: '#868c96',
    moss: '#4c8a34',
    water: '#2bb3c9',
    deep: '#0c6f86',
    fall: '#5fc3ff',
    wood: '#a0642f',
    feltA: '#63c24c',
    feltB: '#56b142',
    leaves: ['#3fae5a', '#5cc46b', '#2f8f4a', '#8bd36a'],
    trunk: '#6b4a2e',
    tree: 'round',
    backdrop: ['#8fc6f0', '#e6f3fb', '#d9c7a8'],
  },
  candy: {
    grass: '#9ff0cf',
    grassDark: '#5cc9a2',
    sand: '#fff0f7',
    rock: '#f7a8d0',
    moss: '#ffd1e8',
    water: '#c58cff',
    deep: '#7a3fd0',
    fall: '#ff9ad5',
    wood: '#ff5fa2',
    feltA: '#a8f2d3',
    feltB: '#8fe6c2',
    leaves: ['#ff8fc8', '#ffd36b', '#8fe8ff', '#c8a2ff'],
    trunk: '#ffffff',
    tree: 'round',
    backdrop: ['#f2a6cf', '#fde9f3', '#f5d3e2'],
  },
  frozen: {
    grass: '#e9f4fb',
    grassDark: '#b9d6ea',
    sand: '#ffffff',
    rock: '#7f97ad',
    moss: '#f4fbff',
    water: '#5fb6e6',
    deep: '#1f5f9a',
    fall: '#d9f2ff',
    wood: '#5d8fc9',
    feltA: '#c4e6f7',
    feltB: '#aed9f0',
    leaves: ['#2f6f5a', '#3f8a6c', '#e8f6ff'],
    trunk: '#4a3a30',
    tree: 'pine',
    backdrop: ['#9cc4ea', '#eef6fc', '#dfe9f2'],
    snow: true,
  },
  clockwork: {
    grass: '#9aa86a',
    grassDark: '#5f6b3a',
    sand: '#e8cf9a',
    rock: '#8a6a4a',
    moss: '#c99a3a',
    water: '#3f6a6a',
    deep: '#1d3434',
    fall: '#9fd0c8',
    wood: '#b5651d',
    feltA: '#a3afba',
    feltB: '#8f9ca8',
    leaves: ['#7f8f3a', '#a8b04a', '#c98f3a'],
    trunk: '#5a3a22',
    tree: 'round',
    backdrop: ['#d8a27c', '#fbeedd', '#b8875a'],
  },
  space: {
    grass: '#4a4f8a',
    grassDark: '#2a2d5e',
    sand: '#b6a8ff',
    rock: '#5a5470',
    moss: '#8f6bff',
    water: '#3a1f7a',
    deep: '#0b0624',
    fall: '#b9a0ff',
    wood: '#7c4dff',
    feltA: '#5359a0',
    feltB: '#474d8f',
    leaves: ['#8f6bff', '#5fe0ff', '#ff7ad9'],
    trunk: '#3a3150',
    tree: 'round',
    backdrop: ['#0d0b2a', '#3d2f7c', '#241c45'],
  },
  sakura: {
    grass: '#6fb04f',
    grassDark: '#3f7a2f',
    sand: '#f3e6d2',
    rock: '#8e8a92',
    moss: '#5a9a3a',
    water: '#3fa8b8',
    deep: '#11667a',
    fall: '#8fd8ff',
    wood: '#7a4a35',
    feltA: '#74b855',
    feltB: '#66a849',
    leaves: ['#ffb7cf', '#ff9cbf', '#ffd3e2', '#f58bb0'],
    trunk: '#5a3a30',
    tree: 'blossom',
    backdrop: ['#a7b6ea', '#fbe9ee', '#e8d2d6'],
  },
  lagoon: {
    grass: '#5cc464',
    grassDark: '#2f8a3f',
    sand: '#fff2cf',
    rock: '#7d8a8f',
    moss: '#4a9a4a',
    water: '#22c4c9',
    deep: '#0a7a8f',
    fall: '#7fe6ff',
    wood: '#d9b98a',
    feltA: '#62c86a',
    feltB: '#52b85b',
    leaves: ['#2fc99a', '#46d6a8', '#1f9f7a', '#6fe0b5'],
    trunk: '#8a6a45',
    tree: 'palm',
    backdrop: ['#6db6ee', '#e4f7fc', '#efe0c0'],
  },
  temple: {
    grass: '#79b368',
    grassDark: '#47803c',
    sand: '#efe6d2',
    rock: '#a9a08f',
    moss: '#5f9a4a',
    water: '#58b7d8',
    deep: '#1f6f8f',
    fall: '#a8e4ff',
    wood: '#c0392b',
    feltA: '#7dba6c',
    feltB: '#70aa5f',
    leaves: ['#4f9a4a', '#7fbf5a', '#e8a64a'],
    trunk: '#5a4030',
    tree: 'round',
    backdrop: ['#8db4e6', '#fdf1df', '#d8bf94'],
  },
};

export interface Diorama {
  scene: THREE.Scene;
  /** Where the camera should look, and how big the model is. */
  focus: THREE.Vector3;
  /** The model itself (block, island, peak), for framing. */
  bounds: THREE.Box3;
  outline: THREE.Vector3[];
  sun: THREE.DirectionalLight;
  dispose(): void;
}

const HALF = 5;
const FLOOR = -2.7;

/** Build the diorama for a hole in a world. */
export function buildDiorama(hole: Hole, world: string, seed: number, env: THREE.Texture | null): Diorama {
  const look = LOOKS[world] ?? LOOKS.meadow;
  const r = rng(seed);
  const C = (s: string) => new THREE.Color(s);
  const scene = new THREE.Scene();
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => (owned.push(x), x);
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  scene.background = own(backdrop(look.backdrop[0], look.backdrop[1]));
  // The table: a wide disc under the plinth that catches its shadow.
  const table = new THREE.Mesh(
    own(new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2).translate(0, FLOOR - 0.6, 0)),
    own(
      new THREE.MeshStandardMaterial({
        color: C(look.backdrop[1]).lerp(C(look.backdrop[0]), 0.3).lerp(C(look.backdrop[2]), 0.25),
        roughness: 0.9,
        // (No fog: the game's haze hooks into fog and would tint the model with today's sky.)
        // The table's edge fades out, so it melts into the sky like a studio's curved backdrop.
        transparent: true,
        alphaMap: own(tableFade()),
        depthWrite: false,
      }),
    ),
  );
  table.receiveShadow = true;
  scene.add(table);

  // ---- The route, laid onto the island: the hole's line from tee to cup, turned and fitted. ----
  const route = fitRoute(hole);
  const routeDistance = (x: number, z: number) => {
    let best = Infinity;
    for (let i = 0; i + 1 < route.length; i++) {
      const a = route[i],
        b = route[i + 1];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
    }
    return best;
  };
  const routeHeight = (x: number, z: number) => {
    let best = Infinity,
      y = route[0].y;
    for (const p of route) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < best) {
        best = d;
        y = p.y;
      }
    }
    return y;
  };
  const peak = new THREE.Vector3(-1.9, 0, -2.3);

  // ---- The island: a height field, high where the route and the peak are, sea all round. ----
  const landExact = (x: number, z: number, dr: number): number => {
    const dp = Math.hypot(x - peak.x, z - peak.z);
    const n = fbm(x * 0.45 + 3, 0, z * 0.45 + 7, 4);
    // Island shape: round the route and round the peak, with a ragged coast.
    const blob = 1 - Math.hypot(x * 0.85, z * 0.9) / (4.4 + n * 1.1);
    const mask = Math.max(1 - dr / (2.9 + n * 0.6), 1 - dp / (3.3 + n * 0.6), blob);
    let h = FLOOR + 0.25 + (mask > 0 ? Math.pow(mask, 0.6) * 3.4 : mask * 1.2);
    h += fbm(x * 1.3, 1, z * 1.3, 3) * 0.12;
    // A terrace under the fairway.
    const terrace = routeHeight(x, z);
    const k = Math.max(0, Math.min(1, (1.05 - dr) / 0.55));
    h = h + (terrace - 0.03 - h) * k * k * (3 - 2 * k);
    // Keep the block's edge under water, so the island sits inside the resin.
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > HALF - 0.9) h = Math.min(h, FLOOR + 0.25 + (HALF - edge) * 0.8 - 0.2);
    return Math.max(FLOOR, h);
  };
  // Worked out once on a grid (the ground's own vertices) and looked up from there after: the
  // flock, trees and weeds ask for it tens of thousands of times.
  const N = 110;
  const SPAN = HALF * 2 - 0.12;
  const heights = new Float32Array((N + 1) * (N + 1));
  const routeDists = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const x = -SPAN / 2 + (i / N) * SPAN,
        z = -SPAN / 2 + (j / N) * SPAN;
      const dr = routeDistance(x, z);
      routeDists[j * (N + 1) + i] = dr;
      heights[j * (N + 1) + i] = landExact(x, z, dr);
    }
  const lookup = (grid: Float32Array, x: number, z: number) => {
    const fx = Math.min(N - 1e-6, Math.max(0, ((x + SPAN / 2) / SPAN) * N)),
      fz = Math.min(N - 1e-6, Math.max(0, ((z + SPAN / 2) / SPAN) * N));
    const i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j;
    const at = (a: number, b: number) => grid[b * (N + 1) + a];
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    );
  };
  const land = (x: number, z: number) => lookup(heights, x, z);
  const distToRoute = (x: number, z: number) => lookup(routeDists, x, z);
  const ground = new THREE.PlaneGeometry(SPAN, SPAN, N, N);
  ground.rotateX(-Math.PI / 2);
  const gp = ground.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < gp.count; i++) gp.setY(i, land(gp.getX(i), gp.getZ(i)));
  ground.computeVertexNormals();
  {
    const nrm = ground.getAttribute('normal') as THREE.BufferAttribute;
    const col = new Float32Array(gp.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i),
        y = gp.getY(i),
        z = gp.getZ(i);
      const steep = 1 - nrm.getY(i);
      const g = fbm(x * 2.2, y, z * 2.2, 3);
      if (y < -0.05)
        c.copy(C(look.sand))
          .lerp(C(look.deep), Math.min(1, 0.35 - y / 1.6))
          .multiplyScalar(0.85);
      else if (y < 0.22) c.copy(C(look.sand));
      else if (steep > 0.35) c.copy(C(look.rock)).multiplyScalar(0.8 + g * 0.2);
      else c.copy(C(look.grass)).lerp(C(look.grassDark), 0.35 + g * 0.35);
      if (look.snow && y > 0.2 && steep < 0.4) c.lerp(C('#ffffff'), 0.7);
      col.set([c.r, c.g, c.b], i * 3);
    }
    ground.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const matte = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }));
  const groundMesh = new THREE.Mesh(own(ground), matte);
  groundMesh.receiveShadow = groundMesh.castShadow = true;
  scene.add(groundMesh);

  // ---- The peak: stacked sculpted rocks, mossy on top, with a waterfall down its front. ----
  const rocks: THREE.BufferGeometry[] = [];
  const peakBase = land(peak.x, peak.z);
  const stack: [number, number, number, number, number][] = [
    // dx, dz, y above base, size xz, height
    [0, 0, 0.2, 1.6, 2.5],
    [-0.5, 0.4, 1.4, 1.05, 1.9],
    [0.35, -0.3, 2.4, 0.75, 1.6],
    [1.1, 0.6, 0.1, 0.95, 1.2],
    [-1.2, -0.4, 0.0, 1.0, 1.0],
    [0.2, 1.25, -0.1, 0.8, 0.7],
  ];
  for (const [dx, dz, dy, s, hgt] of stack) {
    const g = rock(r, new THREE.Vector3(s, hgt, s * (0.85 + r() * 0.3)), C(look.rock), C(look.moss));
    g.rotateY(r() * Math.PI * 2);
    g.translate(peak.x + dx, peakBase + dy, peak.z + dz);
    rocks.push(g);
  }
  // Boulders here and there on the island and along the shore.
  for (let k = 0; k < 16; k++) {
    const x = (r() - 0.5) * 8.6,
      z = (r() - 0.5) * 8.6;
    const y = land(x, z);
    if (y < -0.4 || distToRoute(x, z) < 0.75) continue;
    const s = 0.12 + r() * 0.28;
    const g = rock(r, new THREE.Vector3(s, s * (0.6 + r() * 0.5), s), C(look.rock), C(look.moss));
    g.translate(x, y + s * 0.2, z);
    rocks.push(g);
  }
  const rockMesh = new THREE.Mesh(
    own(merge(rocks)),
    own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })),
  );
  rockMesh.castShadow = rockMesh.receiveShadow = true;
  scene.add(rockMesh);

  // The waterfall runs down the peak's face, the side turned to the camera, just clear of the
  // rock (found by casting rays at the real surface), into a pool at its foot.
  const fallDir = new THREE.Vector2(-0.2, 1).normalize();
  const face = new THREE.Raycaster();
  const faceAt = (y: number): THREE.Vector3 | null => {
    const from = new THREE.Vector3(peak.x + fallDir.x * 6, y, peak.z + fallDir.y * 6);
    face.set(from, new THREE.Vector3(-fallDir.x, 0, -fallDir.y));
    const hit = face.intersectObject(rockMesh, false)[0];
    return hit ? hit.point.add(new THREE.Vector3(fallDir.x * 0.07, 0, fallDir.y * 0.07)) : null;
  };
  rockMesh.updateMatrixWorld();
  const rows: THREE.Vector3[] = [];
  const topY = peakBase + 2.1;
  for (let k = 0; k <= 14; k++) {
    const y = topY + (0.02 - topY) * (k / 14);
    const p = faceAt(y);
    // Below the rock, it falls straight on to the water.
    rows.push(
      p ?? (rows.length ? rows[rows.length - 1].clone().setY(y) : new THREE.Vector3(peak.x, y, peak.z)),
    );
  }
  // The water can't flow back into the rock: each row at least as far out as the one above.
  const outOf = (p: THREE.Vector3) => (p.x - peak.x) * fallDir.x + (p.z - peak.z) * fallDir.y;
  for (let k = 1; k < rows.length; k++) {
    const behind = outOf(rows[k - 1]) - outOf(rows[k]);
    if (behind > 0) {
      rows[k].x += fallDir.x * behind;
      rows[k].z += fallDir.y * behind;
    }
  }
  const fallCurve = new THREE.CatmullRomCurve3(rows);
  const fallFoot = rows[rows.length - 1].clone().setY(0.04);
  {
    const seg = 28;
    const fall = new THREE.PlaneGeometry(0.42, 1, 8, seg);
    const fp = fall.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(fp.count * 3);
    const deep = C(look.fall),
      white = C('#ffffff');
    for (let i = 0; i < fp.count; i++) {
      const u = fp.getX(i) / 0.42 + 0.5;
      const t = 0.5 - fp.getY(i); // 0 top, 1 bottom
      const p = fallCurve.getPointAt(Math.min(1, Math.max(0, t)));
      // Across the fall, at right angles to the way it faces; it widens as it drops.
      const across = (u - 0.5) * (0.5 + t * 0.4);
      p.x -= fallDir.y * across;
      p.z += fallDir.x * across;
      fp.setXYZ(i, p.x, p.y, p.z);
      const streak = Math.max(0, fbm(u * 11, t * 1.6, 3, 2) - 0.05);
      const edge = Math.abs(u - 0.5) * 2;
      const c = deep
        .clone()
        .lerp(white, Math.min(1, streak * 2.2 + Math.pow(t, 4) * 0.8 + edge * edge * 0.35));
      col.set([c.r, c.g, c.b], i * 3);
    }
    fall.setAttribute('color', new THREE.BufferAttribute(col, 3));
    fall.computeVertexNormals();
    const fallMesh = new THREE.Mesh(
      own(fall),
      own(
        new THREE.MeshPhysicalMaterial({
          vertexColors: true,
          roughness: 0.15,
          clearcoat: 1,
          side: THREE.DoubleSide,
          emissive: C(look.fall),
          emissiveIntensity: 0.12,
        }),
      ),
    );
    fallMesh.castShadow = true;
    scene.add(fallMesh);
  }

  // ---- The fairway: felt in two stripes, wooden rails, a tee and a flag. ----
  const course = fairway(route, look, r);
  for (const m of course.meshes) {
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
  owned.push(course);

  // ---- Flock, trees and foam. ----
  const flock = new Flock();
  const foam = new Flock();
  const trunks: THREE.BufferGeometry[] = [];
  const greens = look.leaves.map(C);
  const grassC = C(look.grass),
    dark = C(look.grassDark);
  for (let k = 0; k < 16000; k++) {
    const x = (r() - 0.5) * 9.6,
      z = (r() - 0.5) * 9.6;
    const y = land(x, z);
    const dr = distToRoute(x, z);
    if (dr < 0.36) continue;
    if (y > 0.25) {
      // Thick flock away from the fairway, a light dusting at its edges.
      if (dr < 0.6 && r() < 0.6) continue;
      const pick = r();
      const c = pick < 0.55 ? dark : pick < 0.85 ? grassC : greens[Math.floor(r() * greens.length)];
      flock.add(
        new THREE.Vector3(x, y + 0.02, z),
        0.035 + r() * 0.05,
        look.snow && r() < 0.6 ? C('#ffffff') : c,
        r,
      );
    } else if (y > -0.08 && y < 0.1 && r() < 0.9) {
      // Surf where the sea meets the island.
      foam.add(new THREE.Vector3(x, 0.03, z), 0.05 + r() * 0.09, C('#ffffff'), r, 0.3);
    }
  }
  // Moss tufts on the peak's ledges.
  {
    const p = rockMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = rockMesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    // (A sample of the rock's triangles: about 1,500 tufts whatever its detail.)
    const step = Math.max(1, Math.floor(p.count / 3 / 3000)) * 3;
    for (let i = 0; i < p.count; i += step) {
      if (n.getY(i) < 0.6 || r() > 0.5) continue;
      flock.add(
        new THREE.Vector3(p.getX(i), p.getY(i) + 0.01, p.getZ(i)),
        0.04 + r() * 0.05,
        look.snow ? C('#ffffff') : r() < 0.5 ? dark : greens[Math.floor(r() * greens.length)],
        r,
      );
    }
  }
  // Foam at the waterfall's foot.
  for (let k = 0; k < 160; k++) {
    const a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * 0.55;
    foam.add(
      new THREE.Vector3(fallFoot.x + Math.cos(a) * d, 0.04, fallFoot.z + Math.sin(a) * d),
      0.05 + r() * 0.07,
      C('#ffffff'),
      r,
      0.35,
    );
  }
  // Trees round the island, never on the fairway.
  let planted = 0;
  for (let k = 0; k < 700 && planted < 80; k++) {
    const x = (r() - 0.5) * 9,
      z = (r() - 0.5) * 9;
    const y = land(x, z);
    if (y < 0.3 || distToRoute(x, z) < 0.7) continue;
    const near = Math.hypot(x - peak.x, z - peak.z) < 1.2;
    if (near) continue;
    planted++;
    trunks.push(
      tree(
        new THREE.Vector3(x, y, z),
        0.45 + r() * 0.55,
        greens[Math.floor(r() * greens.length)],
        C(look.trunk),
        r,
        flock,
        look.tree,
      ),
    );
  }
  const flockMat = own(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }));
  const flockMesh = flock.build(flockMat, 0);
  own(flockMesh.geometry);
  scene.add(flockMesh);
  const foamMesh = foam.build(own(new THREE.MeshStandardMaterial({ roughness: 0.6, color: '#ffffff' })), 0);
  own(foamMesh.geometry);
  foamMesh.castShadow = false;
  scene.add(foamMesh);
  if (trunks.length) {
    const t = new THREE.Mesh(own(merge(trunks)), matte);
    t.castShadow = true;
    scene.add(t);
  }

  // ---- Under the water: seaweed, a few fish and a sunken treasure, cast in the resin. ----
  {
    const under: THREE.BufferGeometry[] = [];
    const weed = C(world === 'space' ? '#5fe0ff' : world === 'candy' ? '#ff8fc8' : '#2f8a4a');
    for (let k = 0; k < 70; k++) {
      const x = (r() - 0.5) * 9.4,
        z = (r() - 0.5) * 9.4;
      const y = land(x, z);
      if (y > -0.6 || y < FLOOR + 0.05) continue;
      const h = Math.min(-y - 0.15, 0.4 + r() * 1.1);
      const stalk = new THREE.CylinderGeometry(0.012, 0.03, h, 4, 6);
      const sp = stalk.getAttribute('position') as THREE.BufferAttribute;
      const ph = r() * 6;
      for (let j = 0; j < sp.count; j++) {
        const t = sp.getY(j) / h + 0.5;
        sp.setX(j, sp.getX(j) + Math.sin(t * 3 + ph) * 0.08 * t);
      }
      stalk.translate(x, y + h / 2, z);
      paint(stalk, weed, 0.3, r);
      under.push(stalk);
    }
    // Fish: little dark shapes near the block's front faces, where they show through the resin.
    const fishC = C(look.deep).multiplyScalar(0.45);
    for (let k = 0; k < 5; k++) {
      const front = r() < 0.5;
      const along = (r() - 0.5) * 7;
      const x = front ? along : HALF - 0.5 - r() * 0.8,
        z = front ? HALF - 0.5 - r() * 0.8 : along;
      const y = -0.5 - r() * 1.4;
      if (land(x, z) > y - 0.2) continue;
      const len = 0.35 + r() * 0.35;
      const body = new THREE.SphereGeometry(1, 10, 8);
      body.scale(len * 0.5, len * 0.2, len * 0.12);
      const tail = new THREE.ConeGeometry(len * 0.16, len * 0.28, 4);
      tail.rotateZ(Math.PI / 2);
      tail.translate(-len * 0.58, 0, 0);
      const fish = merge([body, tail]);
      fish.rotateY(front ? (r() < 0.5 ? 0 : Math.PI) : Math.PI / 2);
      fish.rotateZ((r() - 0.5) * 0.4);
      fish.translate(x, y, z);
      paint(fish, fishC, 0.15, r);
      under.push(fish);
    }
    // A treasure chest half sunk in the sand, somewhere on the sea floor in view.
    for (let k = 0; k < 40; k++) {
      const x = 1 + r() * 3.2,
        z = 1.5 + r() * 2.6;
      const y = land(x, z);
      if (y > -1 || y < FLOOR + 0.1) continue;
      const chest = new THREE.BoxGeometry(0.42, 0.26, 0.28);
      chest.translate(x, y + 0.08, z);
      paint(chest, C('#7a4a22'), 0.1, r);
      const lid = new THREE.CylinderGeometry(0.14, 0.14, 0.42, 10, 1, false, 0, Math.PI);
      lid.rotateZ(Math.PI / 2);
      lid.translate(x, y + 0.21, z);
      paint(lid, C('#8a5a2a'), 0.1, r);
      const gold = new THREE.BoxGeometry(0.44, 0.04, 0.3);
      gold.translate(x, y + 0.2, z);
      paint(gold, C('#f2c14e'), 0.1, r);
      under.push(chest, lid, gold);
      break;
    }
    if (under.length) {
      const m = new THREE.Mesh(own(merge(under)), matte);
      scene.add(m);
    }
  }

  // ---- The sea: a rippled, glossy surface, and the clear resin block it is cast in. ----
  const sea = new THREE.PlaneGeometry(HALF * 2 - 0.1, HALF * 2 - 0.1, 120, 120);
  sea.rotateX(-Math.PI / 2);
  {
    const sp = sea.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i),
        z = sp.getZ(i);
      // Chop, stronger towards the open edges.
      const open = Math.min(1, Math.max(Math.abs(x), Math.abs(z)) / HALF);
      sp.setY(i, fbm(x * 1.6, 2, z * 1.6, 3) * (0.025 + open * 0.05) + Math.sin(x * 2.3 + z * 1.4) * 0.012);
    }
    sea.computeVertexNormals();
  }
  const seaMat = own(
    new THREE.MeshPhysicalMaterial({
      color: C(look.water).lerp(C(look.deep), 0.3),
      roughness: 0.06,
      metalness: 0,
      // Plain see-through rather than real refraction ("transmission"): that renders the scene
      // again into a full-size copy every shot, which made each card cost a third of a second.
      transparent: true,
      opacity: 0.82,
      envMapIntensity: 0.5,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    }),
  );
  const seaMesh = new THREE.Mesh(own(sea), seaMat);
  seaMesh.receiveShadow = true;
  scene.add(seaMesh);
  // The resin: a slab from the sea floor to the surface, its sides polished, tinted by the sea.
  const depth = -FLOOR + 0.1;
  const resin = new RoundedBoxGeometry(HALF * 2, depth, HALF * 2, 4, 0.12);
  resin.translate(0, -depth / 2 - 0.005, 0);
  const resinMat = own(
    new THREE.MeshPhysicalMaterial({
      // Deep and saturated, the way thick tinted resin looks from the side.
      color: C(look.deep).lerp(C(look.water), 0.25),
      roughness: 0.04,
      transparent: true,
      opacity: 0.58,
      envMapIntensity: 0.35,
      depthWrite: false,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      specularIntensity: 1,
    }),
  );
  const resinMesh = new THREE.Mesh(own(resin), resinMat);
  resinMesh.renderOrder = 2;
  scene.add(resinMesh);
  // A dark wooden plinth under the block.
  const plinth = new RoundedBoxGeometry(HALF * 2 + 0.5, 0.5, HALF * 2 + 0.5, 3, 0.1);
  plinth.translate(0, FLOOR - 0.35, 0);
  const plinthMesh = new THREE.Mesh(
    own(plinth),
    own(new THREE.MeshStandardMaterial({ color: '#3a2618', roughness: 0.45 })),
  );
  plinthMesh.receiveShadow = true;
  scene.add(plinthMesh);

  // ---- Light: a soft key from the upper left, a cool fill, a rim from behind. ----
  const sun = new THREE.DirectionalLight('#fff3e0', 3.2);
  sun.position.set(-6, 11, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -8;
  sc.right = sc.top = 8;
  sc.near = 1;
  sc.far = 40;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const fill = new THREE.HemisphereLight('#dfeaff', '#5a4a3a', 0.7);
  const rim = new THREE.DirectionalLight('#ffffff', 1.4);
  rim.position.set(4, 6, -9);
  scene.add(fill, rim);
  owned.push(sun, fill, rim);

  const bounds = new THREE.Box3();
  for (const o of [groundMesh, rockMesh, plinthMesh, resinMesh]) bounds.expandByObject(o);
  // Points that outline the model, for framing: the block's corners and the peak's box.
  const outline: THREE.Vector3[] = [];
  const B = HALF + 0.25;
  // (The block's top and the peak: its sides and base may run off the bottom of the card.)
  for (const x of [-B, B]) for (const z of [-B, B]) outline.push(new THREE.Vector3(x, 0.1, z));
  outline.push(new THREE.Vector3(0, FLOOR * 0.55, B));
  const rb = new THREE.Box3().setFromObject(rockMesh);
  for (const x of [rb.min.x, rb.max.x])
    for (const z of [rb.min.z, rb.max.z]) outline.push(new THREE.Vector3(x, rb.max.y, z));
  return {
    scene,
    bounds,
    outline,
    focus: bounds.getCenter(new THREE.Vector3()),
    sun,
    dispose: () => owned.forEach((o) => o.dispose()),
  };
}

/**
 * The hole's line (tee to cup) turned so it runs across the island from front-left to
 * back-right, scaled into it, smoothed, and given gentle terraces where the hole climbs.
 */
function fitRoute(hole: Hole): THREE.Vector3[] {
  const raw = hole.path.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (raw.length < 2) raw.push(new THREE.Vector3(...hole.cup));
  const tee = raw[0],
    cup = raw[raw.length - 1];
  // Turn the tee→cup direction onto the diagonal (+x, -z).
  const ang = Math.atan2(cup.z - tee.z, cup.x - tee.x) - Math.atan2(-1, 1);
  const c = Math.cos(-ang),
    s = Math.sin(-ang);
  const flat = raw.map(
    (p) =>
      new THREE.Vector3(
        (p.x - tee.x) * c - (p.z - tee.z) * s,
        p.y - tee.y,
        (p.x - tee.x) * s + (p.z - tee.z) * c,
      ),
  );
  const box = new THREE.Box3().setFromPoints(flat);
  const size = box.getSize(new THREE.Vector3());
  const k = Math.min(6.6 / Math.max(0.5, size.x), 5.6 / Math.max(0.5, size.z));
  const centre = box.getCenter(new THREE.Vector3());
  const span = Math.max(0.01, size.y);
  const pts = flat.map(
    (p) =>
      new THREE.Vector3(
        (p.x - centre.x) * k + 0.75,
        0.55 + ((p.y - box.min.y) / span) * Math.min(0.7, span * 0.25),
        (p.z - centre.z) * k + 0.85,
      ),
  );
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  return curve.getSpacedPoints(90);
}

/** The miniature fairway along a route: felt, rails, tee, cup and flag. */
function fairway(
  route: THREE.Vector3[],
  look: DioramaLook,
  r: () => number,
): { meshes: THREE.Mesh[]; dispose(): void } {
  const W = 0.5;
  const felt: THREE.BufferGeometry[] = [];
  const rails: THREE.BufferGeometry[] = [];
  const A = new THREE.Color(look.feltA),
    B = new THREE.Color(look.feltB),
    wood = new THREE.Color(look.wood);
  let along = 0;
  for (let i = 0; i + 1 < route.length; i++) {
    const a = route[i],
      b = route[i + 1];
    const d = new THREE.Vector3().subVectors(b, a);
    const len = Math.hypot(d.x, d.z);
    if (len < 1e-4) continue;
    const yaw = Math.atan2(d.x, d.z);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const seg = new THREE.BoxGeometry(W, 0.09, len + 0.02);
    seg.rotateY(yaw);
    seg.translate(mid.x, mid.y - 0.045, mid.z);
    paint(seg, Math.floor(along / 0.32) % 2 ? A : B, 0.04, r);
    felt.push(seg);
    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.06, 0.1, len + 0.05);
      rail.rotateY(yaw);
      const nx = Math.cos(yaw) * side * (W / 2 + 0.03),
        nz = -Math.sin(yaw) * side * (W / 2 + 0.03);
      rail.translate(mid.x + nx, mid.y + 0.01, mid.z + nz);
      paint(rail, wood, 0.12, r);
      rails.push(rail);
    }
    along += len;
  }
  // End caps: rails across the tee's end and behind the cup.
  for (const [p, q] of [
    [route[0], route[1]],
    [route[route.length - 1], route[route.length - 2]],
  ] as const) {
    const d = new THREE.Vector3().subVectors(q, p).setY(0).normalize();
    const cap = new THREE.BoxGeometry(W + 0.12, 0.1, 0.06);
    cap.rotateY(Math.atan2(d.x, d.z));
    cap.translate(p.x - d.x * 0.03, p.y + 0.01, p.z - d.z * 0.03);
    paint(cap, wood, 0.12, r);
    rails.push(cap);
  }
  const tee = route[1],
    cup = route[route.length - 3];
  const bits: THREE.BufferGeometry[] = [];
  const mat = new THREE.CylinderGeometry(0.12, 0.12, 0.012, 18);
  mat.translate(tee.x, tee.y + 0.006, tee.z);
  paint(mat, new THREE.Color('#2f7a3a'));
  bits.push(mat);
  const ball = new THREE.SphereGeometry(0.035, 16, 12);
  ball.translate(tee.x, tee.y + 0.05, tee.z);
  paint(ball, new THREE.Color('#ffffff'));
  bits.push(ball);
  const hole = new THREE.CylinderGeometry(0.06, 0.06, 0.012, 20);
  hole.translate(cup.x, cup.y + 0.004, cup.z);
  paint(hole, new THREE.Color('#141414'));
  bits.push(hole);
  const pole = new THREE.CylinderGeometry(0.009, 0.009, 0.62, 8);
  pole.translate(cup.x, cup.y + 0.31, cup.z);
  paint(pole, new THREE.Color('#f4f4f4'));
  bits.push(pole);
  const flag = new THREE.BufferGeometry();
  flag.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        cup.x,
        cup.y + 0.62,
        cup.z,
        cup.x + 0.2,
        cup.y + 0.55,
        cup.z + 0.03,
        cup.x,
        cup.y + 0.48,
        cup.z,
        cup.x,
        cup.y + 0.62,
        cup.z,
        cup.x,
        cup.y + 0.48,
        cup.z,
        cup.x + 0.2,
        cup.y + 0.55,
        cup.z + 0.03,
      ],
      3,
    ),
  );
  flag.computeVertexNormals();
  paint(flag, new THREE.Color('#ff3b4e'));
  bits.push(flag);
  const feltGeo = merge(felt),
    railGeo = merge(rails),
    bitGeo = merge(bits);
  const feltMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const railMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const bitMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });
  return {
    meshes: [
      new THREE.Mesh(feltGeo, feltMat),
      new THREE.Mesh(railGeo, railMat),
      new THREE.Mesh(bitGeo, bitMat),
    ],
    dispose: () => [feltGeo, railGeo, bitGeo, feltMat, railMat, bitMat].forEach((x) => x.dispose()),
  };
}

/** The world's sky as a soft studio sweep: deeper at the top, a pale glow behind the model. */
function backdrop(top: string, horizon: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 144);
  sky.addColorStop(0, top);
  sky.addColorStop(0.75, horizon);
  sky.addColorStop(1, horizon);
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 144);
  const glow = g.createRadialGradient(128, 92, 4, 128, 92, 150);
  glow.addColorStop(0, 'rgba(255,255,255,0.45)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 256, 144);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Opaque in the middle, fading to nothing at the rim (a table's alpha map). */
function tableFade(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(1, '#000');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
