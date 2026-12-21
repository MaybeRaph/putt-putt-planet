/**
 * The big models that give a set-piece hole its character (v1.16): the volcano's lava and crags,
 * the castle's roofs and battlements, the lighthouse on its island, the piers under a bridge,
 * and the drop pipes. All scenery: whatever a ball can hit is an ordinary solid in the hole.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BASALT, PHYSICS, pipeLine, pipeRadius, windmillVisual, yawFor, type Obstacle, type Theme, type Vec3 } from '@ppp/shared';
import { canvasTexture } from './materials';
import type { Machine } from './machines';
import { standModel } from './props';
import { dress, type Dress, type SurfaceName } from './surfaces';

type Own = <T extends { dispose(): void }>(x: T) => T;
type Kit = Theme['decorKit'];
type Landmark = Extract<Obstacle, { type: 'landmark' }>;
type Teleporter = Extract<Obstacle, { type: 'teleporter' }>;
type Windmill = Extract<Obstacle, { type: 'windmill' }>;

export interface LandmarkModel extends Machine {
  /** Tall parts that turn see-through when they come between the camera and the ball. */
  tall: THREE.Object3D[];
}

interface Look {
  rock: string;
  lava: string;
  stone: string;
  roof: string;
  trim: string;
  flag: string;
  tower: [string, string];
  lamp: string;
}

const LOOKS: Record<Kit, Look> = {
  meadow: { rock: '#7d6a52', lava: '#ff4a12', stone: '#bcb4a2', roof: '#c4503f', trim: '#f4ead2', flag: '#ffd23f', tower: ['#f6f1e4', '#d9493c'], lamp: '#fff2a8' },
  candy: { rock: '#7b4a30', lava: '#ff5d9a', stone: '#ffaccb', roof: '#8a5cff', trim: '#fff3f8', flag: '#ffd23f', tower: ['#fff3f8', '#ff5d9a'], lamp: '#ffe4a0' },
  frozen: { rock: '#cfe8f6', lava: '#6fe3ff', stone: '#c4e5f6', roof: '#3b8fd0', trim: '#ffffff', flag: '#ff6b6b', tower: ['#ffffff', '#2f8fd0'], lamp: '#d8fbff' },
  clockwork: { rock: '#6b5848', lava: '#ffb13d', stone: '#a88450', roof: '#565a68', trim: '#e2a93b', flag: '#e2a93b', tower: ['#c99a4b', '#565a68'], lamp: '#ffd27a' },
  space: { rock: '#5c5272', lava: '#7ff2ff', stone: '#9298c0', roof: '#6c5bd6', trim: '#e9ebf7', flag: '#7ff2ff', tower: ['#e9ebf7', '#6c5bd6'], lamp: '#a8fbff' },
  sakura: { rock: '#6f6a70', lava: '#ff5a2c', stone: '#cfc7bd', roof: '#39424f', trim: '#c8372d', flag: '#ff9fc0', tower: ['#f7efe4', '#c8372d'], lamp: '#ffdf9a' },
  lagoon: { rock: '#6b6a5a', lava: '#ff6a2a', stone: '#e6d6b4', roof: '#c08a4a', trim: '#fff6df', flag: '#ff7a59', tower: ['#fffaf0', '#17a8b8'], lamp: '#fff2b8' },
  temple: { rock: '#9b907e', lava: '#ffb13d', stone: '#ddd3bf', roof: '#2f7f86', trim: '#e7c15a', flag: '#e7c15a', tower: ['#f4ecdb', '#2f7f86'], lamp: '#ffe9ad' },
};

const TAU = Math.PI * 2;

const MILLS: Record<Kit, { body: string; stone: string; cobble: string; trim: string; roof: string; sail: string; flag: string }> = {
  meadow: { body: '#e4674a', stone: '#b9b0a0', cobble: '#d2c9b6', trim: '#f4ead2', roof: '#5b4a5e', sail: '#f7f0dc', flag: '#ffd23f' },
  candy: { body: '#ff7fb0', stone: '#e9b6c8', cobble: '#fff0f6', trim: '#fff6fa', roof: '#7d52e8', sail: '#fff3f8', flag: '#ffd23f' },
  frozen: { body: '#4f94c4', stone: '#b9d6e6', cobble: '#e2f2fb', trim: '#ffffff', roof: '#2d5f96', sail: '#eef8ff', flag: '#ff6b6b' },
  clockwork: { body: '#9a6a3c', stone: '#8d7c66', cobble: '#b59b72', trim: '#e2a93b', roof: '#4d515f', sail: '#e9d9b0', flag: '#e2a93b' },
  space: { body: '#6c5bd6', stone: '#8a90b6', cobble: '#c3c8e4', trim: '#e9ebf7', roof: '#3a3170', sail: '#d8fbff', flag: '#7ff2ff' },
  sakura: { body: '#c8372d', stone: '#a7a09a', cobble: '#cfc7bd', trim: '#f7efe4', roof: '#39424f', sail: '#fff3f6', flag: '#ff9fc0' },
  lagoon: { body: '#e8c98f', stone: '#cdbb94', cobble: '#e6d6b4', trim: '#fff6df', roof: '#b27c3e', sail: '#fffaf0', flag: '#ff7a59' },
  temple: { body: '#e9dfc9', stone: '#c2b69f', cobble: '#ddd3bf', trim: '#e7c15a', roof: '#2f7f86', sail: '#fff8e6', flag: '#e7c15a' },
};
/** How thick a ribbon of green is (see the course builder). */
const FLOOR_T = 0.4;

export function bench(own: Own) {
  const mesh = (
    into: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(own(eased(geo)), mat);
    m.position.set(x, y, z);
    m.castShadow = !mat.transparent;
    m.receiveShadow = true;
    into.add(m);
    return m;
  };
  const paint = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    own(new THREE.MeshStandardMaterial({ color, roughness: 0.72, ...extra }));
  /** Paint on something with a grain: wood, stone, brass... */
  const made = (
    of: SurfaceName,
    color: string,
    extra: THREE.MeshStandardMaterialParameters = {},
    lay: Dress = {},
  ) => dress(paint(color, extra), of, lay);
  const glow = (color: string, k = 0.9, extra: THREE.MeshStandardMaterialParameters = {}) =>
    paint(color, { emissive: color, emissiveIntensity: k, roughness: 0.4, ...extra });
  return { mesh, paint, made, glow };
}

/** Nothing real has a knife edge: a plain box gets its edges eased, so they catch the light. */
function eased(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.type !== 'BoxGeometry') return geo;
  const { width: w, height: h, depth: d } = (geo as THREE.BoxGeometry).parameters;
  const thin = Math.min(w, h, d);
  if (thin < 0.035) return geo;
  geo.dispose();
  return new RoundedBoxGeometry(w, h, d, 1, Math.min(0.025, thin * 0.16));
}

/**
 * Melts the meshes under `group` that share a paint into one, so a model of dozens of stones costs
 * a few draw calls. Anything in `keep` (moving parts, or pieces that fade on their own) is left be.
 */
export function bake(group: THREE.Object3D, own: Own, keep: THREE.Object3D[] = []): void {
  group.updateMatrixWorld(true);
  const into = group.matrixWorld.clone().invert();
  const by = new Map<THREE.Material, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => {
    if (keep.includes(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      const mat = m.material as THREE.Material;
      (by.get(mat) ?? by.set(mat, []).get(mat)!).push(m);
    }
    for (const child of o.children) walk(child);
  };
  for (const child of group.children) walk(child);
  for (const [mat, meshes] of by) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((m) => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      return g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(into, m.matrixWorld));
    });
    // Only what every piece has can be joined.
    for (const name of Object.keys(parts[0].attributes))
      if (!parts.every((g) => g.attributes[name])) for (const g of parts) g.deleteAttribute(name);
    for (const g of parts)
      for (const name of Object.keys(g.attributes)) if (!parts[0].attributes[name]) g.deleteAttribute(name);
    const merged = mergeGeometries(parts);
    for (const g of parts) g.dispose();
    if (!merged) continue;
    const one = new THREE.Mesh(own(merged), mat);
    one.castShadow = meshes[0].castShadow;
    one.receiveShadow = meshes[0].receiveShadow;
    for (const m of meshes) m.removeFromParent();
    group.add(one);
  }
}

/** Segments round the playable mound: the same as its green, so the skin lies flat on it. */
const MOUND_N = 40;
/** A random number from a whole one, the same every time. */
const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Cracked basalt: plates of slightly different shade with dark seams. Tiles both ways. */
function basalt(own: Own, base: string): THREE.CanvasTexture {
  const tex = own(
    canvasTexture(256, (c, s) => {
      const cells = 8;
      const col = new THREE.Color(base).convertLinearToSRGB();
      const img = c.createImageData(s, s);
      for (let y = 0; y < s; y++)
        for (let x = 0; x < s; x++) {
          const gx = (x / s) * cells,
            gy = (y / s) * cells;
          let a = 9,
            b = 9,
            id = 0;
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const cx = Math.floor(gx) + i,
                cy = Math.floor(gy) + j;
              const k = ((cx + cells) % cells) + ((cy + cells) % cells) * cells;
              const d = Math.hypot(gx - cx - hash(k), gy - cy - hash(k + 91));
              if (d < a) {
                b = a;
                a = d;
                id = k;
              } else if (d < b) b = d;
            }
          const grain = 0.94 + hash(x * 7 + y * 131) * 0.12;
          const shade = (b - a < 0.07 ? 0.52 : 0.86 + hash(id + 17) * 0.3) * grain;
          const p = (y * s + x) * 4;
          img.data[p] = col.r * 255 * shade;
          img.data[p + 1] = col.g * 255 * shade;
          img.data[p + 2] = col.b * 255 * shade;
          img.data[p + 3] = 255;
        }
      c.putImageData(img, 0, 0);
    }),
  );
  return tex;
}

/** Molten stuff on the move: bright veins and darker rafts of crust. Tiles both ways. */
function molten(own: Own, color: string): THREE.CanvasTexture {
  return own(
    canvasTexture(128, (c, s) => {
      const hot = new THREE.Color(color).convertLinearToSRGB();
      const img = c.createImageData(s, s);
      const w = (Math.PI * 2) / s;
      for (let y = 0; y < s; y++)
        for (let x = 0; x < s; x++) {
          const n =
            Math.sin(x * w * 2 + Math.sin(y * w * 3) * 1.6) +
            Math.sin(y * w * 2 + Math.sin(x * w * 4) * 1.3) +
            Math.sin((x + y) * w * 5) * 0.6;
          // Crust where the noise is low, glowing where it is high.
          const k = Math.max(0, Math.min(1, (n + 1.6) / 3.4));
          const lift = Math.max(0, k - 0.62) * 2.4;
          const dim = 0.5 + Math.min(1, k * 1.7) * 0.5;
          const p = (y * s + x) * 4;
          img.data[p] = Math.min(255, (hot.r * dim + lift * 0.55) * 255);
          img.data[p + 1] = Math.min(255, (hot.g * dim + lift * 0.55) * 255);
          img.data[p + 2] = Math.min(255, (hot.b * dim + lift * 0.25) * 255);
          img.data[p + 3] = 255;
        }
      c.putImageData(img, 0, 0);
    }),
  );
}

/** Where the rivers run on the mound (white), from the crater (top) down the slope. */
function rivers(own: Own): THREE.CanvasTexture {
  return own(
    canvasTexture(
      512,
      (c, s) => {
        c.fillStyle = '#000';
        c.fillRect(0, 0, s, s);
        c.lineCap = 'round';
        const runs = 7;
        for (let i = 0; i < runs; i++) {
          const x0 = ((i + 0.3 + hash(i) * 0.4) / runs) * s;
          const reach = s * (0.55 + hash(i + 5) * 0.45);
          const at = (y: number) => x0 + Math.sin(y * 0.021 + i) * 13 + Math.sin(y * 0.057 + i * 3) * 6;
          // A soft glow round a solid core, fattening as it runs down.
          for (const [grow, alpha] of [
            [2, 0.3],
            [1, 1],
          ])
            for (let y = 0; y < reach; y += 8) {
              c.strokeStyle = `rgba(255,255,255,${alpha})`;
              c.lineWidth = (4 + (y / s) * 8 + (y > reach - 24 ? 4 : 0)) * grow;
              c.beginPath();
              c.moveTo(at(y), y);
              c.lineTo(at(y + 8), y + 8);
              c.stroke();
            }
          // It splits, now and then.
          if (i % 2 === 0) {
            c.strokeStyle = '#fff';
            c.lineWidth = 5;
            c.beginPath();
            c.moveTo(at(reach * 0.4), reach * 0.4);
            c.quadraticCurveTo(at(reach * 0.5) + 22, reach * 0.55, at(reach * 0.6) + 30, reach * 0.72);
            c.stroke();
          }
        }
      },
      false,
    ),
  );
}

/** A surface of rings and segments, as the triangles of a flat-shaded mesh. */
function skin(
  cols: number,
  rows: number,
  at: (s: number, r: number) => THREE.Vector3,
  keep: (s: number, r: number) => boolean,
  paintAt?: (s: number, r: number) => THREE.Color,
  lift = 0,
): THREE.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [],
    col: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let s = 0; s < cols; s++) {
      if (!keep(s, r)) continue;
      const quad: [number, number][] = [
        [s, r],
        [s + 1, r + 1],
        [s + 1, r],
        [s, r],
        [s, r + 1],
        [s + 1, r + 1],
      ];
      const color = paintAt?.(s, r);
      for (let t = 0; t < 6; t += 3) {
        const p = quad.slice(t, t + 3).map(([a, b]) => at(a % cols, b));
        const n = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0])).normalize();
        p.forEach((v, k) => {
          const [a, b] = quad[t + k];
          pos.push(v.x + n.x * lift, v.y + n.y * lift, v.z + n.z * lift);
          uv.push(a / cols, b / rows);
          if (color) col.push(color.r, color.g, color.b);
        });
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function volcano(o: Landmark, kit: Kit, own: Own, cupScale: number): LandmarkModel {
  const { mesh, paint, glow } = bench(own);
  const L = LOOKS[kit];
  const [outer, h, inner] = o.size;
  const Ro = outer / 2,
    Ri = inner / 2;
  const still = new THREE.Group();
  still.position.set(...o.pos);
  const lava = glow(L.lava, 0.5);
  const flow = molten(own, L.lava);
  const hot = own(new THREE.MeshBasicMaterial({ map: flow, color: new THREE.Color(1.35, 1.35, 1.35) }));

  // ── The mound you putt up: cracked basalt with rivers in it, lying flat on the green.
  const ring = (rows: [number, number][]) =>
    skin(
      MOUND_N,
      rows.length - 1,
      (s, r) => {
        const a = (s / MOUND_N) * TAU;
        return new THREE.Vector3(Math.cos(a) * rows[r][0], rows[r][1] + 0.006, Math.sin(a) * rows[r][0]);
      },
      () => true,
    );
  const slope = ring([
    [Ro, 0.005],
    [Ri, h],
  ]);
  const crown = ring([
    [Ri, h],
    // Right up to the lip of the cup, which is cut into the green underneath.
    [Math.min(PHYSICS.cupRadius * cupScale + 0.045, Ri - 0.05), h],
  ]);
  const rock0 = basalt(own, BASALT[kit]);
  rock0.repeat.set(7, 1);
  const stoneSkin = own(new THREE.MeshStandardMaterial({ map: rock0, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  mesh(still, slope, stoneSkin).castShadow = false;
  mesh(still, crown, stoneSkin).castShadow = false;
  const run = flow.clone();
  own(run);
  run.repeat.set(9, 1);
  const streams = own(
    new THREE.MeshBasicMaterial({
      map: run,
      alphaMap: rivers(own),
      color: new THREE.Color(1.35, 1.35, 1.35),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
  );
  const running = mesh(still, slope.clone(), streams, 0, 0.003, 0);
  running.castShadow = false;
  // The glowing lip of the crater.
  const lip = mesh(still, new THREE.TorusGeometry(Ri, 0.035, 8, 48), lava, 0, h + 0.004, 0);
  lip.rotation.x = Math.PI / 2;
  lip.scale.z = 0.4;

  // ── The mountain itself, smoking behind the green.
  const peakAt = 6.3;
  const H = 4.2,
    rim = 0.72;
  const tone = { rock: `#${new THREE.Color(BASALT[kit]).lerp(new THREE.Color(L.rock), 0.6).multiplyScalar(1.5).getHexString()}` };
  const tall: THREE.Object3D[] = [];
  const lay = (name: string, x: number, z: number, wide: number, high: number, turn: number) => {
    const g = standModel(still, name, tone, { lava: hot });
    if (!g) return;
    g.position.set(x, 0, z);
    g.scale.set(wide, high, wide);
    g.rotation.y = turn;
    for (const m of g.children as THREE.Mesh[]) {
      if (m.name === 'lava') {
        m.geometry = own(flowing(m.geometry));
        m.castShadow = false;
      } else if (kit === 'frozen') m.geometry = own(snowed(m.geometry));
    }
    tall.push(g);
  };
  lay('set_volcano', peakAt, 0, 1, 1, 0);
  const pool = mesh(still, new THREE.CircleGeometry(rim * 0.8, 24), hot, peakAt, H - 0.32, 0);
  pool.rotation.x = -Math.PI / 2;
  pool.castShadow = false;
  // Jagged crags either side of it.
  [
    [-1.6, 4.85, 0.62, 1.5],
    [-1.12, 5.05, 0.95, 2.8],
    [-0.62, 5.2, 0.6, 1.7],
    [0.66, 5.2, 0.7, 2.0],
    [1.14, 5.0, 0.98, 2.6],
    [1.6, 4.8, 0.55, 1.3],
  ].forEach(([a, d, r, ht], i) => lay(`set_crag_${1 + (i % 2)}`, Math.cos(a) * d, Math.sin(a) * d, r * 1.05, ht, i * 2.2));

  // ── Smoke rolling off the top: dark where it leaves the throat, pale as it thins.
  const soft = own(
    canvasTexture(64, (c, n) => {
      const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.68)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, n, n);
    }),
  );
  const sooty = new THREE.Color(kit === 'frozen' ? '#dfeefb' : '#352c35'),
    pale = new THREE.Color(kit === 'frozen' ? '#ffffff' : '#a79fac');
  const puffs = Array.from({ length: 14 }, (_, i) => {
    const mat = own(new THREE.SpriteMaterial({ map: soft, transparent: true, depthWrite: false, fog: false }));
    const p = new THREE.Sprite(mat);
    still.add(p);
    return { p, mat, off: i / 14 };
  });
  // Sparks thrown up out of the throat.
  const sparks = new Float32Array(48 * 3);
  const embers = own(new THREE.BufferGeometry());
  embers.setAttribute('position', new THREE.BufferAttribute(sparks, 3));
  const spray = new THREE.Points(
    embers,
    own(new THREE.PointsMaterial({ map: soft, color: new THREE.Color(L.lava).multiplyScalar(1.8), size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })),
  );
  spray.frustumCulled = false;
  still.add(spray);
  // And the odd glowing rock, lobbed away from the players.
  const bombs = Array.from({ length: 3 }, () => mesh(still, new THREE.IcosahedronGeometry(0.13, 0), hot));
  for (const b of bombs) b.castShadow = false;

  const update = (t: number) => {
    run.offset.y = (t * 0.22) % 1;
    flow.offset.set((t * 0.03) % 1, (t * 0.14) % 1);
    for (const { p, mat, off } of puffs) {
      const k = (t * 0.085 + off) % 1;
      p.position.set(peakAt + k * k * 1.5 + Math.sin(off * 40 + k * 5) * 0.25, H + 0.05 + k * 3.4, Math.sin(off * 23) * (0.15 + k * 0.6));
      p.scale.setScalar(0.65 + k * 2.3);
      mat.color.lerpColors(sooty, pale, k);
      mat.opacity = Math.min(1, k * 7) * (1 - k) * 0.9;
    }
    for (let i = 0; i < 48; i++) {
      const k = (t * (0.45 + hash(i) * 0.3) + hash(i + 7)) % 1;
      const a = hash(i + 3) * TAU,
        out = 0.12 + hash(i + 11) * 0.75;
      sparks[i * 3] = peakAt + Math.cos(a) * out * k;
      sparks[i * 3 + 1] = H - 0.3 + (1.5 + hash(i + 13) * 1.6) * k - 1.1 * k * k;
      sparks[i * 3 + 2] = Math.sin(a) * out * k;
    }
    embers.attributes.position.needsUpdate = true;
    bombs.forEach((b, i) => {
      const s = (t + i * 2.1) % 6.3;
      const throwNo = Math.floor((t + i * 2.1) / 6.3) * 3 + i;
      const y = H - 0.2 + (3 + hash(throwNo) * 1.4) * s - 3.6 * s * s;
      b.visible = y > 0;
      b.position.set(peakAt + (0.7 + hash(throwNo + 1) * 1.2) * s, y, (hash(throwNo + 2) - 0.5) * 3.4 * s);
      b.rotation.set(s * 5, s * 3, 0);
    });
  };
  update(0);
  bake(still, own, [...tall, running, spray, ...bombs, ...puffs.map((x) => x.p)]);
  return { still, update, solid: [], tall };
}

/** Texture coordinates for lava running down a mountain standing at the middle. */
function flowing(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = from.clone();
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) uv.set([(Math.atan2(p.getZ(i), -p.getX(i)) / TAU) * 5, p.getY(i) * 0.45], i * 2);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Snow lying on whatever faces up. */
function snowed(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = from.clone();
  const n = geo.attributes.normal,
    c = geo.attributes.color,
    p = geo.attributes.position;
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = THREE.MathUtils.smoothstep(n.getY(i) + Math.sin(p.getX(i) * 7 + p.getZ(i) * 9) * 0.08, 0.3, 0.55);
    out.set([c.getX(i), c.getY(i), c.getZ(i)].map((v) => v + (1.35 - v) * k), i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

function castle(o: Landmark, kit: Kit, own: Own): LandmarkModel {
  const { mesh, paint, made } = bench(own);
  const L = LOOKS[kit];
  const still = new THREE.Group();
  still.position.set(...o.pos);
  const [, H, span] = o.size;
  const tints = { wall: L.stone, roof: L.roof, trim: L.trim, cloth: L.flag };
  const tall: THREE.Object3D[] = [];
  const flags: THREE.Object3D[] = [];
  const top = H - 0.2;
  for (const z of [-span / 2, span / 2]) {
    const tower = new THREE.Group();
    tower.position.set(0, 0, z);
    still.add(tower);
    // Blocks round the solid tower, battlements, a turret with a pointed roof and a pennant.
    if (!standModel(tower, 'set_tower', tints)) mesh(tower, new THREE.CylinderGeometry(0.77, 0.8, top, 28), paint(L.stone), 0, top / 2, 0);
    const flag = standModel(tower, 'set_pennant', tints);
    flag?.position.set(0.01, top + 2.55, 0);
    if (flag) flags.push(flag);
    tall.push(tower);
  }
  // Battlements over the arch, and a shield on its face.
  const walk = standModel(still, 'set_battlement', tints);
  walk?.position.set(0, 1.84, 0);
  // Timber frame the gate slides in.
  const wood = made('wood', '#8a5c38', {}, { along: 'y' });
  for (const z of [-1, 1]) mesh(still, new THREE.BoxGeometry(0.42, 1.22, 0.1), wood, 0, 0.6, z * 1.04);
  const update = (t: number) => {
    flags.forEach((f, i) => (f.rotation.y = 0.5 + Math.sin(t * 1.3 + i * 2) * 0.28 + Math.sin(t * 3.1 + i) * 0.08));
  };
  update(0);
  return { still, update, solid: [], tall };
}

function lighthouse(o: Landmark, kit: Kit, own: Own): LandmarkModel {
  const { mesh, paint } = bench(own);
  const L = LOOKS[kit];
  const still = new THREE.Group();
  still.position.set(...o.pos);
  const tower = new THREE.Group();
  still.add(tower);
  const tints = { tower_a: L.tower[0], tower_b: L.tower[1], roof: L.roof, trim: L.trim, rock: L.rock, lamp: L.lamp };
  if (!standModel(tower, 'set_lighthouse', tints)) mesh(tower, new THREE.CylinderGeometry(0.62, 0.92, 2.7, 24), paint(L.tower[1]), 0, 2.3, 0);
  // Two soft beams sweeping overhead.
  const beamMat = own(
    new THREE.MeshBasicMaterial({ color: L.lamp, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
  );
  const beams = new THREE.Group();
  beams.position.y = 4.06;
  still.add(beams);
  for (const s of [-1, 1]) {
    const g = new THREE.ConeGeometry(0.42, 3.6, 18, 1, true);
    g.translate(0, -1.8, 0);
    g.rotateZ((s * Math.PI) / 2);
    const m = mesh(beams, g, beamMat);
    m.castShadow = false;
    m.receiveShadow = false;
  }
  return { still, update: (t) => (beams.rotation.y = t * 0.55), solid: [], tall: [tower] };
}

/** Stone legs and a beam under a bridge. `pos` is the middle of the span, on the bridge's deck. */
function piers(o: Landmark, kit: Kit, own: Own): LandmarkModel {
  const { mesh, made } = bench(own);
  const L = LOOKS[kit];
  const still = new THREE.Group();
  still.position.set(o.pos[0], 0, o.pos[2]);
  const [w, H] = o.size;
  const stone = made('brick', L.stone, { roughness: 0.9 }, { size: 0.9 });
  const trim = made('stone', L.trim, {}, { relief: 0.5, tone: 0.6 });
  const under = H - FLOOR_T;
  const sunk = 0.34;
  for (const x of [-w / 2 + 0.12, w / 2 - 0.12])
    for (const z of [-(w / 2 + 0.34), w / 2 + 0.34]) {
      // The stone stops inside its cap, so the two tops never share a face.
      mesh(still, new THREE.BoxGeometry(0.3, under + sunk - 0.05, 0.3), stone, x, (under - sunk - 0.05) / 2, z);
      mesh(still, new THREE.BoxGeometry(0.42, 0.1, 0.42), trim, x, under - 0.05, z);
    }
  for (const x of [-w / 2 + 0.12, w / 2 - 0.12])
    mesh(still, new THREE.BoxGeometry(0.2, 0.14, w + 0.92), trim, x, under - 0.085, 0);
  bake(still, own);
  return { still, solid: [], tall: [] };
}

const FALLS: Record<Kit, string> = {
  meadow: '#57c7ef',
  candy: '#8a4a2c',
  frozen: '#bdeeff',
  clockwork: '#ffa51f',
  space: '#7ff2ff',
  sakura: '#6fc4e8',
  lagoon: '#36d3dc',
  temple: '#a9e2f5',
};

/**
 * A stream stepping down beside the terraces: water (or cocoa, or molten brass) in a stone trough
 * at the height of each tier, pouring over each ledge. `pos` is at the first ledge, beside the
 * green; `size` is [top height, tier length, which side].
 */
function falls(o: Landmark, kit: Kit, own: Own): LandmarkModel {
  const { mesh, made, glow } = bench(own);
  const L = LOOKS[kit];
  const [H, len, side] = o.size;
  const still = new THREE.Group();
  still.position.set(o.pos[0], 0, o.pos[2] + side * 0.78);
  const stone = made('brick', L.stone, { roughness: 0.9 }, { size: 0.9 });
  const rock = made('stone', L.rock, { roughness: 0.92 });
  const streaks = own(
    canvasTexture(128, (c, s) => {
      c.fillStyle = FALLS[kit];
      c.fillRect(0, 0, s, s);
      c.fillStyle = 'rgba(255,255,255,0.45)';
      for (let i = 0; i < 26; i++) c.fillRect((i * 47) % s, (i * 29) % s, 18 + (i % 3) * 8, 3);
    }),
  );
  const water = own(
    new THREE.MeshStandardMaterial({
      map: streaks,
      roughness: 0.2,
      emissive: FALLS[kit],
      emissiveIntensity: kit === 'clockwork' || kit === 'space' ? 0.55 : 0.12,
    }),
  );
  const foam = glow('#ffffff', 0.25, { transparent: true, opacity: 0.8 });
  const sunk = 0.34;
  const steps = [
    { x0: -len - 0.6, x1: 0, y: H - 0.08 },
    { x0: 0, x1: len, y: H / 2 - 0.08 },
    { x0: len, x1: len + 2.1, y: 0.05 },
  ];
  steps.forEach((s, i) => {
    const w = s.x1 - s.x0,
      cx = (s.x0 + s.x1) / 2;
    mesh(still, new THREE.BoxGeometry(w, s.y + sunk - 0.04, 0.95), stone, cx, (s.y - sunk - 0.04) / 2, 0);
    const top = mesh(still, new THREE.PlaneGeometry(w, 0.62), water, cx, s.y, 0);
    top.rotation.x = -Math.PI / 2;
    top.castShadow = false;
    // Kerb stones along both banks.
    for (let x = s.x0 + 0.25; x < s.x1; x += 0.52)
      for (const z of [-0.41, 0.41]) {
        const m = mesh(still, pebble(0.19 + ((x * 7 + z * 3) % 1) * 0.03, x * 3 + z), rock, x, s.y + 0.02, z);
        m.rotation.set(x * 3, x * 5 + z, 0);
        m.scale.y = 0.75;
      }
    if (i === 0) return;
    // The fall itself, and the foam where it lands.
    const drop = steps[i - 1].y - s.y;
    const sheet = mesh(still, new THREE.PlaneGeometry(0.6, drop), water, s.x0 + 0.05, s.y + drop / 2, 0);
    sheet.rotation.set(0, Math.PI / 2, 0);
    for (let k = 0; k < 7; k++) {
      const b = mesh(still, new THREE.IcosahedronGeometry(0.08 + (k % 3) * 0.03, 1), foam, s.x0 + 0.14 + (k % 2) * 0.1, s.y + 0.03, -0.27 + k * 0.09);
      b.castShadow = false;
    }
  });
  bake(still, own);
  return { still, update: (t) => streaks.offset.set((t * 0.5) % 1, (t * 0.9) % 1), solid: [], tall: [] };
}

/**
 * The rest-stop shop: a market stall with a striped awning, a sign, wares on the counter, a
 * golf-ball shopkeeper and a welcome mat where you park. The counter and side boards are
 * ordinary solids in the hole.
 */
function stall(o: Landmark, kit: Kit, own: Own): LandmarkModel {
  const { mesh, paint, made, glow } = bench(own);
  const C = LOOKS[kit];
  const still = new THREE.Group();
  still.position.set(...o.pos);
  const wood = made('wood', '#8f5f3a', { roughness: 0.82 }, { along: 'y' });
  const top = made('wood', '#d09a62', { roughness: 0.55 }, { along: 'z' });
  const [light, dark] = [made('cloth', C.tower[0]), made('cloth', C.tower[1])];
  const gold = glow('#ffc83d', 0.45, { metalness: 0.4 });
  const ink = paint('#2a2230', { roughness: 0.5 });

  // The counter: a top plank and a striped front.
  mesh(still, new THREE.BoxGeometry(0.58, 0.08, 2.14), top, 0, 0.56, 0);
  for (let i = 0; i < 8; i++)
    mesh(still, new THREE.BoxGeometry(0.03, 0.4, 0.22), i % 2 ? dark : light, 0.24, 0.27, -0.875 + i * 0.25);
  // Posts and awning. The awning fades when it comes between the camera and the ball.
  for (const z of [-1.02, 1.02]) {
    mesh(still, new THREE.CylinderGeometry(0.045, 0.055, 1.85, 8), wood, -0.42, 0.92, z);
    mesh(still, new THREE.CylinderGeometry(0.04, 0.05, 1.5, 8), wood, 0.16, 0.75, z);
  }
  const awning = new THREE.Group();
  awning.position.set(-0.08, 1.7, 0);
  awning.rotation.z = -0.3;
  still.add(awning);
  for (let i = 0; i < 8; i++) {
    const z = -1.0 + i * 0.285;
    const cloth = i % 2 ? dark : light;
    mesh(awning, new THREE.BoxGeometry(0.95, 0.06, 0.285), cloth, 0, 0, z);
    // Scalloped hem.
    const hem = mesh(awning, new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12, 1, false, 0, Math.PI), cloth, 0.475, -0.02, z);
    hem.rotation.z = -Math.PI / 2;
  }

  // The sign, turned towards the tee.
  const face = own(
    canvasTexture(512, (ctx, s) => {
      ctx.fillStyle = '#fff3d6';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#3a2a5c';
      ctx.font = `900 ${s * 0.36}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.save();
      // The board is three times as wide as tall: squash the letters to suit.
      ctx.translate(s / 2, s / 2);
      ctx.scale(0.62, 1.9);
      ctx.fillText('SHOP', 0, 0);
      ctx.restore();
    }),
  );
  const sign = new THREE.Group();
  sign.position.set(-0.3, 2.14, 0);
  sign.rotation.y = Math.atan2(-o.pos[0], -o.pos[2]); // the tee is at the origin
  still.add(sign);
  mesh(sign, new THREE.BoxGeometry(1.34, 0.46, 0.08), wood);
  mesh(sign, new THREE.PlaneGeometry(1.2, 0.36), own(new THREE.MeshStandardMaterial({ map: face, roughness: 0.8 })), 0, 0, 0.045);
  for (const x of [-0.76, 0.76]) {
    const coin = mesh(sign, new THREE.CylinderGeometry(0.14, 0.14, 0.06, 20), gold, x, 0, 0.02);
    coin.rotation.x = Math.PI / 2;
  }

  // Wares: a donut, a die, a bubble and a jar of coins.
  const donut = mesh(still, new THREE.TorusGeometry(0.1, 0.05, 10, 20), paint('#ff8fb8'), 0.02, 0.66, -0.66);
  donut.rotation.x = Math.PI / 2;
  const die = mesh(still, new THREE.BoxGeometry(0.17, 0.17, 0.17), paint('#f8f4ec'), 0.02, 0.69, -0.22);
  die.rotation.y = 0.6;
  for (const [y, z] of [[0.02, 0], [0.04, 0.04], [-0.02, -0.04]])
    mesh(still, new THREE.SphereGeometry(0.018, 8, 6), ink, 0.11, 0.69 + y, -0.22 + z);
  mesh(still, new THREE.SphereGeometry(0.13, 20, 14), paint('#aee6ff', { transparent: true, opacity: 0.55, roughness: 0.1 }), 0.02, 0.73, 0.24);
  mesh(still, new THREE.CylinderGeometry(0.11, 0.11, 0.2, 16), paint('#d8f0ff', { transparent: true, opacity: 0.45, roughness: 0.1 }), 0.02, 0.7, 0.68);
  mesh(still, new THREE.CylinderGeometry(0.09, 0.09, 0.1, 16), gold, 0.02, 0.65, 0.68);

  // The shopkeeper: a golf ball in a cap, bobbing behind the counter.
  const keeper = new THREE.Group();
  keeper.position.set(-0.52, 0.86, 0);
  still.add(keeper);
  mesh(keeper, new THREE.SphereGeometry(0.27, 24, 18), paint('#f7f5ef', { roughness: 0.45 }));
  for (const z of [-0.09, 0.09]) mesh(keeper, new THREE.SphereGeometry(0.04, 10, 8), ink, 0.25, 0.03, z);
  const cap = mesh(keeper, new THREE.SphereGeometry(0.24, 20, 10, 0, TAU, 0, Math.PI / 2), dark, 0, 0.13, 0);
  cap.scale.y = 0.7;
  mesh(keeper, new THREE.BoxGeometry(0.2, 0.03, 0.26), dark, 0.27, 0.15, 0);
  mesh(still, new THREE.CylinderGeometry(0.2, 0.24, 0.6, 14), wood, -0.52, 0.3, 0);

  // Welcome mat: park here.
  const weave = own(
    canvasTexture(256, (ctx, s) => {
      ctx.fillStyle = C.tower[1];
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = C.tower[0];
      ctx.lineWidth = s * 0.07;
      ctx.strokeRect(s * 0.09, s * 0.06, s * 0.82, s * 0.88);
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.ellipse(s / 2, s / 2, s * 0.24, s * 0.12, 0, 0, TAU);
      ctx.fill();
    }),
  );
  const mat = mesh(still, new THREE.PlaneGeometry(0.72, 1.7), own(new THREE.MeshStandardMaterial({ map: weave, roughness: 0.95 })), 0.62, 0.008, 0);
  mat.rotation.x = -Math.PI / 2;
  mat.castShadow = false;

  bake(still, own, [awning, keeper]);
  return {
    still,
    update: (t) => {
      keeper.position.y = 0.86 + Math.sin(t * 2.4) * 0.025;
      keeper.rotation.y = Math.sin(t * 0.7) * 0.35;
    },
    solid: [],
    tall: [awning],
  };
}

export function buildLandmark(o: Landmark, theme: Theme, own: Own, cupScale = 1): LandmarkModel {
  if (o.kind === 'volcano') return volcano(o, theme.decorKit, own, cupScale);
  const build = { castle, lighthouse, piers, falls, stall }[o.kind];
  return build(o, theme.decorKit, own);
}

/**
 * The windmill: a stone base with the tunnel through it, a gallery, a boarded eight-sided tower
 * under a shingled cap, and four lattice sails. The tunnel and the sails sit exactly where the
 * physics has them (see the obstacle's solids and blades).
 */
export function buildWindmill(o: Windmill, kit: Kit, own: Own): LandmarkModel & { sails: THREE.Group } {
  const { mesh, paint, made, glow } = bench(own);
  const C = MILLS[kit];
  const { depth, tunnelH, hubH, height } = windmillVisual(o);
  const W = o.baseWidth;
  const still = new THREE.Group();
  still.position.set(...o.pos);
  still.rotation.y = yawFor(o.rotY);
  const mill = new THREE.Group();
  still.add(mill);

  const stone = made('blocks', C.stone, { roughness: 0.92 }, { size: 1.2 });
  const cobble = made('stone', C.cobble, { roughness: 0.9 }, { size: 0.9 });
  const wall = made('planks', C.body, { roughness: 0.68 }, { size: 0.85 });
  const trim = made('wood', C.trim, { roughness: 0.55 }, { along: 'y', relief: 0.6, tone: 0.6 });
  const wood = made('wood', '#8a6043', { roughness: 0.8 }, { along: 'y' });
  const roof = made('shingle', C.roof, { roughness: 0.75 }, { size: 0.8 });
  const roofDark = made('shingle', shade(C.roof, 0.78), { roughness: 0.75 }, { size: 0.8 });
  const iron = made('metal', '#5d5a66', { metalness: 0.6, roughness: 0.45 });
  const lit = glow('#ffd27a', 0.7);
  const dark = paint('#2a2230', { roughness: 1 });

  const box = (
    mat: THREE.Material,
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    into: THREE.Object3D = mill,
  ) => mesh(into, new THREE.BoxGeometry(sx, sy, sz), mat, x, y, z);

  // ── The stone base, with an arched way through.
  const base = 1.0;
  const half = o.tunnelWidth / 2;
  const spring = tunnelH - 0.2;
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0);
  shape.lineTo(-half, 0);
  shape.lineTo(-half, spring);
  shape.absarc(0, spring, half, Math.PI, 0, true);
  shape.lineTo(half, 0);
  shape.lineTo(W / 2, 0);
  shape.lineTo(W / 2, base);
  shape.lineTo(-W / 2, base);
  shape.closePath();
  const hewn = new THREE.ExtrudeGeometry(shape, { depth: depth - 0.04, bevelEnabled: false, curveSegments: 20 });
  // Drawn across (x) and through (z); turned so it runs through along the fairway.
  hewn.translate(0, 0, -(depth - 0.04) / 2);
  hewn.rotateY(Math.PI / 2);
  mesh(mill, hewn, stone);
  // Voussoirs round each mouth, and quoins up the corners.
  for (const sx of [-1, 1]) {
    const x = sx * (depth / 2 - 0.01);
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI;
      const m = box(cobble, 0.08, 0.15, 0.17, x, spring + Math.sin(a) * (half + 0.075), Math.cos(a) * (half + 0.075));
      m.rotation.x = Math.PI / 2 - a;
    }
    for (const sz of [-1, 1]) {
      for (let k = 0; k * 0.16 < spring - 0.08; k++)
        box(cobble, 0.08, 0.14, k % 2 ? 0.15 : 0.19, x, 0.08 + k * 0.16, sz * (half + 0.085));
      for (let k = 0; k < 6; k++)
        box(cobble, 0.09, 0.15, k % 2 ? 0.17 : 0.25, x, 0.08 + k * 0.162, sz * (W / 2 - (k % 2 ? 0.075 : 0.115)));
    }
  }

  // ── The gallery the miller walks round.
  box(wood, depth + 0.07, 0.09, W + 0.09, 0, base + 0.045, 0);
  const deck = base + 0.09;
  const posts: [number, number][] = [];
  const gx = depth / 2,
    gz = W / 2;
  for (let k = 0; k <= 3; k++) posts.push([-gx, -gz + (k * W) / 3], [gx, -gz + (k * W) / 3]);
  posts.push([0, -gz], [0, gz]);
  for (const [x, z] of posts) box(trim, 0.05, 0.3, 0.05, x, deck + 0.15, z);
  for (const x of [-gx, gx]) box(trim, 0.045, 0.045, W, x, deck + 0.3, 0);
  for (const z of [-gz, gz]) box(trim, depth, 0.043, 0.047, 0, deck + 0.3, z);

  // ── The tower: eight boarded sides, narrowing as it climbs.
  const taper = 0.8;
  const hx = 0.5,
    hz = Math.min(0.98, W * 0.37);
  const towerH = height - deck;
  const face = Math.cos(Math.PI / 8);
  const shell = new THREE.CylinderGeometry(taper, 1, towerH, 8, 1, false, Math.PI / 8);
  shell.scale(hx / face, 1, hz / face);
  mesh(mill, shell, wall, 0, deck + towerH / 2, 0);
  const shrink = (y: number) => 1 - (1 - taper) * ((y - deck) / towerH);
  const corner = (k: number, y: number) => {
    const a = Math.PI / 8 + (k * Math.PI) / 4;
    return new THREE.Vector3(Math.sin(a) * (hx / face) * shrink(y), y, Math.cos(a) * (hz / face) * shrink(y));
  };
  const beam = (mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const m = mesh(mill, new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6), mat);
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  };
  for (let k = 0; k < 8; k++) {
    beam(trim, corner(k, deck), corner(k, height), 0.036);
    for (const y of [deck + 0.05, height - 0.06]) beam(trim, corner(k, y), corner(k + 1, y), 0.04);
  }
  // Windows: a warm light behind crossed bars, shutters thrown open.
  const window = (x: number, y: number, z: number, turn: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = turn;
    mill.add(g);
    box(trim, 0.3, 0.36, 0.05, 0, 0, 0, g);
    box(lit, 0.22, 0.28, 0.02, 0, 0, 0.026, g);
    box(trim, 0.22, 0.026, 0.016, 0, 0, 0.042, g);
    box(trim, 0.026, 0.28, 0.02, 0, 0, 0.044, g);
    box(wood, 0.36, 0.045, 0.1, 0, -0.205, 0.02, g);
    for (const s of [-1, 1]) box(roof, 0.11, 0.33, 0.028, s * 0.213, 0, 0.012, g);
  };
  for (const s of [-1, 1]) window(0, deck + 0.55, s * hz * shrink(deck + 0.55), s > 0 ? 0 : Math.PI);
  window(hx * shrink(deck + 0.55), deck + 0.55, 0, Math.PI / 2);
  window(-hx * shrink(deck + 0.36) , deck + 0.36, 0, -Math.PI / 2);
  // The miller's lamp by each mouth.
  for (const sx of [-1, 1]) {
    const x = sx * (depth / 2 - 0.005);
    box(iron, 0.04, 0.03, 0.03, x, 0.78, half + 0.32);
    box(lit, 0.07, 0.11, 0.07, x + sx * 0.02, 0.7, half + 0.32);
    box(iron, 0.09, 0.025, 0.09, x + sx * 0.02, 0.77, half + 0.32);
  }

  // ── The cap: courses of shingles, a pointed roof and a pennant.
  const tier = (rBot: number, rTop: number, h: number, y: number, mat: THREE.Material, turn = 0) => {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, 8, 1, false, Math.PI / 8 + turn);
    g.scale((hx * taper) / face, 1, (hz * taper) / face);
    mesh(mill, g, mat, 0, y + h / 2, 0);
  };
  tier(1.3, 1.18, 0.14, height - 0.02, roofDark);
  tier(1.2, 0.98, 0.2, height + 0.1, roof);
  tier(1.04, 0.74, 0.2, height + 0.28, roofDark);
  tier(0.8, 0.48, 0.22, height + 0.46, roof);
  tier(0.55, 0.02, 0.4, height + 0.66, roofDark);
  if (kit === 'frozen') {
    const snow = paint('#f4fbff', { flatShading: true });
    tier(1.11, 0.99, 0.05, height + 0.29, snow);
    tier(0.35, 0.005, 0.25, height + 0.845, snow);
  }
  mesh(mill, new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6), iron, 0, height + 1.2, 0);
  mesh(mill, new THREE.SphereGeometry(0.07, 12, 10), trim, 0, height + 1.06, 0);
  const flag = new THREE.Shape();
  flag.moveTo(0, 0);
  flag.lineTo(0.34, -0.09);
  flag.lineTo(0, -0.18);
  mesh(mill, new THREE.ShapeGeometry(flag), paint(C.flag, { side: THREE.DoubleSide }), 0.015, height + 1.41, 0);

  // The windshaft: out of the tower to the sails.
  const front = -depth / 2 - 0.12;
  const face0 = -hx * shrink(hubH);
  const shaft = mesh(mill, new THREE.CylinderGeometry(0.085, 0.085, face0 - front, 14), wood, (face0 + front) / 2, hubH, 0);
  shaft.rotation.z = Math.PI / 2;
  const collar = mesh(mill, new THREE.CylinderGeometry(0.15, 0.17, 0.1, 8), dark, face0 - 0.02, hubH, 0);
  collar.rotation.z = Math.PI / 2;
  bake(mill, own);

  // ── The sails, drawn round the hub and turned by the physics' own pose.
  const sails = new THREE.Group();
  const cloth = made('cloth', C.sail, { roughness: 0.85 });
  const tip = o.bladeLength + 0.04;
  for (let k = 0; k < 4; k++) {
    const sail = new THREE.Group();
    sail.rotation.x = (k * Math.PI) / 2;
    sails.add(sail);
    box(wood, 0.07, tip - 0.06, 0.07, 0, (tip + 0.06) / 2, -0.15, sail);
    box(wood, 0.04, tip - 0.42, 0.04, 0, (tip + 0.42) / 2, 0.17, sail);
    for (let y = 0.44; y <= tip - 0.01; y += (tip - 0.455) / 7) box(wood, 0.03, 0.03, 0.32, 0, y, 0.01, sail);
    box(cloth, 0.012, tip - 0.52, 0.2, 0.024, (tip + 0.42) / 2, -0.04, sail);
  }
  const boss = mesh(sails, new THREE.CylinderGeometry(0.17, 0.17, 0.13, 8), wood, 0, 0, 0);
  boss.rotation.z = Math.PI / 2;
  const cap = mesh(sails, new THREE.SphereGeometry(0.09, 14, 10), iron, -0.07, 0, 0);
  cap.scale.x = 0.7;
  bake(sails, own);

  const solid: THREE.Object3D[] = [];
  for (const g of [still, sails]) g.traverse((x) => (x as THREE.Mesh).isMesh && solid.push(x));
  return { still, solid, tall: [], sails };
}

/** A worn stone, a little different for each seed. */
function pebble(r: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(r, 2);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.11 * Math.sin(v.x * 9 / r * 0.2 + seed) + 0.1 * Math.sin(v.z * 11 / r * 0.2 + seed * 2 + v.y * 6);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** A colour, darkened. */
function shade(color: string, k: number): string {
  return `#${new THREE.Color(color).multiplyScalar(k).getHexString()}`;
}

const FLUMES = ['#ff6f91', '#4fc3f7', '#a78bfa'];

/**
 * A drop pipe from `a` (up on the deck) to `b` (below): a see-through flume with banded joints,
 * a mouth to aim at and a spout pointing the way the ball will come out.
 */
export function buildPipe(o: Teleporter, index: number, own: Own): THREE.Group {
  const { mesh, paint, glow } = bench(own);
  const group = new THREE.Group();
  const color = o.prize ? '#ffc629' : FLUMES[index % FLUMES.length];
  const R = pipeRadius(o);
  const curve = new THREE.CatmullRomCurve3(
    pipeLine(o).map((p) => new THREE.Vector3(...p)),
    false,
    'centripetal',
  );
  // Clear enough to watch the ball go by: one side of the glass only, faintly tinted.
  const glass = own(
    new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.4, roughness: 0.1, clearcoat: 1, depthWrite: false, emissive: color, emissiveIntensity: 0.12 }),
  );
  mesh(group, new THREE.TubeGeometry(curve, 96, R, 20, false), glass).castShadow = false;
  const band = paint(color, { roughness: 0.3, metalness: o.prize ? 0.6 : 0.15 });
  const ring = (at: number, r: number, tube: number, mat: THREE.Material = band) => {
    const m = mesh(group, new THREE.TorusGeometry(r, tube, 10, 36), mat, 0, 0, 0);
    m.position.copy(curve.getPointAt(at));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangentAt(at).normalize());
    return m;
  };
  for (let k = 1; k < 4; k++) ring(k / 4, R + 0.012, 0.028);
  ring(1, R + 0.02, 0.05);
  // The mouth: a fat rim standing on the deck, facing the tee, over a dark throat.
  const rim = o.prize ? glow('#ffc629', 0.55, { metalness: 0.5 }) : band;
  const mouth = mesh(group, new THREE.TorusGeometry(o.radius, 0.06, 12, 36), rim, o.a[0] + 0.06, o.a[1] + o.radius * 0.82, o.a[2]);
  mouth.rotation.y = Math.PI / 2;
  const throat = mesh(group, new THREE.CircleGeometry(o.radius - 0.03, 32), paint('#1b1724', { roughness: 1 }), o.a[0] + 0.16, o.a[1] + o.radius * 0.82, o.a[2]);
  throat.rotation.y = -Math.PI / 2;
  throat.castShadow = false;
  // And a lip on the floor so the target reads from the tee.
  const lip = mesh(group, new THREE.RingGeometry(o.radius * 0.55, o.radius, 32), rim, o.a[0], o.a[1] + 0.012, o.a[2]);
  lip.rotation.x = -Math.PI / 2;
  lip.castShadow = false;
  return group;
}

/** A rocky cave mouth at `a` facing the player, and the hole the ball pops out of at `b`. */
export function buildCave(o: Teleporter, kit: Kit, own: Own, faces: Vec3): THREE.Group {
  const { mesh, paint, glow } = bench(own);
  const L = LOOKS[kit];
  const group = new THREE.Group();
  const mouth = new THREE.Group();
  mouth.position.set(...o.a);
  mouth.rotation.y = Math.atan2(faces[0] - o.a[0], faces[2] - o.a[2]);
  group.add(mouth);
  standModel(mouth, 'set_cave', { rock: L.rock })?.scale.setScalar(o.radius);
  const dark = paint('#171320', { roughness: 1 });
  const back = mesh(mouth, new THREE.CircleGeometry(o.radius + 0.06, 24, 0, Math.PI), dark, 0, 0.01, -0.22);
  back.castShadow = false;
  const floor = mesh(mouth, new THREE.CircleGeometry(o.radius, 28), glow(L.lava, 0.35), 0, 0.012, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const exit = mesh(group, new THREE.RingGeometry(0.12, 0.24, 28), dark, o.b[0], o.b[1] + 0.012, o.b[2]);
  exit.rotation.x = -Math.PI / 2;
  exit.castShadow = false;
  return group;
}
