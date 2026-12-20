import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { fbm, noise2, ridged, smoothstep } from '../noise';
import { hazeMaterial, type Haze } from '../sakura/haze';
import { bakedLight, lightOn } from '../vistas/stage';
import type { Isles } from './isles';

const col = (h: string): THREE.Color => new THREE.Color(h);

interface Island {
  /** Middle (place coordinates), outer radius and the height of its green skirts. */
  a: number;
  b: number;
  r: number;
  skirt: number;
  /** Basalt towers: offset from the middle, radius, height, stretch along its ridge. */
  towers: { a: number; b: number; r: number; h: number; long: number; turn: number }[];
}

const ISLANDS: Island[] = [
  {
    a: 350,
    b: 8,
    r: 175,
    skirt: 40,
    towers: [
      { a: -8, b: -10, r: 30, h: 42, long: 1.55, turn: 1.25 },
      { a: 6, b: 52, r: 20, h: 24, long: 1.5, turn: 1.0 },
      { a: 10, b: -70, r: 24, h: 17, long: 1.8, turn: 1.7 },
    ],
  },
  { a: 400, b: -300, r: 120, skirt: 30, towers: [{ a: 0, b: 10, r: 26, h: 20, long: 1.7, turn: 0.8 }] },
  { a: 250, b: 390, r: 120, skirt: 26, towers: [{ a: 0, b: -8, r: 24, h: 22, long: 1.5, turn: 0.2 }] },
  { a: -420, b: 120, r: 130, skirt: 34, towers: [{ a: 0, b: 0, r: 26, h: 30, long: 1.6, turn: 1.4 }] },
];

/**
 * The big green islands on the horizon: steep jungle skirts folded into ribs, and dark basalt
 * towers standing out of them with cloud caught on their shoulders. Light is baked in.
 */
export function buildPeaks(
  v: Isles,
  theme: Theme,
  detail: number,
  haze: Haze,
): { mesh: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'lagoon-peaks';
  const mat = hazeMaterial(new THREE.MeshBasicMaterial({ vertexColors: true }), haze, 'peaks');
  const geos: THREE.BufferGeometry[] = [];
  const baked = bakedLight(theme);
  const jungleA = col('#2f7a3c'),
    jungleB = col('#6fae44'),
    shade = col('#1d5540'),
    basalt = col('#5a5a58'),
    basalt2 = col('#85806f'),
    sand = col('#f2e2b8'),
    cloud = col('#ffffff');
  ISLANDS.forEach((I, k) => {
    const big = k === 0;
    const nt = Math.round((big ? 300 : 150) * (detail >= 3 ? 1 : detail >= 1 ? 0.7 : 0.4));
    const nr = Math.round((big ? 110 : 44) * (detail >= 3 ? 1 : detail >= 1 ? 0.7 : 0.4));
    const heightAt = (a: number, b: number, th: number, t: number): number => {
      const ribs = ridged(th * 3.4 + k * 7, t * 1.3 + 2, 4, 41 + k);
      const coast = 1 - t + 0.14 * (fbm(Math.cos(th) * 2.2 + 5, Math.sin(th) * 2.2, 3, 12 + k) - 0.5);
      let h = I.skirt * Math.pow(Math.max(0, coast), 1.35) * (0.68 + 0.62 * ribs);
      for (const T of I.towers) {
        const da = a - T.a,
          db = b - T.b;
        const c = Math.cos(T.turn),
          s = Math.sin(T.turn);
        const u = (da * c + db * s) / T.long,
          w = -da * s + db * c;
        const ang = Math.atan2(w, u);
        const q = Math.hypot(u, w) / (T.r * (0.82 + 0.4 * noise2(ang * 1.7 + 3, k + T.h, 23)));
        // Sheer sides, a broken top that falls away to one end.
        const top =
          T.h * (0.8 + 0.2 * noise2(a * 0.11, b * 0.11, 29)) * (1 - 0.35 * smoothstep(-0.6, 0.9, u / T.r));
        h += top * (1 - smoothstep(0.42, 0.98, q)) + 9 * (1 - smoothstep(0.7, 1.9, q));
      }
      return h;
    };
    const w = nt + 1;
    const pos = new Float32Array((nr + 1) * w * 3);
    for (let j = 0; j <= nr; j++) {
      const t = Math.pow(j / nr, 0.85);
      for (let i = 0; i <= nt; i++) {
        const th = (i / nt) * Math.PI * 2;
        const a = Math.cos(th) * t * I.r,
          b = Math.sin(th) * t * I.r;
        const [x, z] = v.world(I.a + a, I.b + b);
        pos.set([x, v.seaY - 1.5 + heightAt(a, b, th, t), z], (j * w + i) * 3);
      }
    }
    const idx: number[] = [];
    // (The place may be mirrored: then the grid runs the other way round.)
    const p0 = v.world(0, 0),
      pa = v.world(1, 0),
      pb = v.world(0, 1);
    const hand = (pa[0] - p0[0]) * (pb[1] - p0[1]) - (pa[1] - p0[1]) * (pb[0] - p0[0]) > 0;
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < nt; i++) {
        const a = j * w + i,
          b = a + 1,
          c = a + w,
          d = c + 1;
        if (hand) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    for (let j = 0; j <= nr; j++) {
      const a = j * w,
        b = a + nt;
      const n = new THREE.Vector3()
        .fromBufferAttribute(nrm, a)
        .add(new THREE.Vector3().fromBufferAttribute(nrm, b))
        .normalize();
      nrm.setXYZ(a, n.x, n.y, n.z);
      nrm.setXYZ(b, n.x, n.y, n.z);
    }
    const cols = new Float32Array(pos.length);
    const c = new THREE.Color(),
      lit = new THREE.Color(),
      n = new THREE.Vector3();
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3],
        y = pos[i * 3 + 1] - v.seaY,
        z = pos[i * 3 + 2];
      n.fromBufferAttribute(nrm, i);
      const m = fbm(x * 0.035, z * 0.035, 3, 7);
      c.copy(jungleA)
        .lerp(jungleB, smoothstep(0.35, 0.7, m))
        .lerp(shade, smoothstep(0.55, 0.2, n.y) * 0.5);
      // Bare rock where it is too steep to grow, streaked down the face.
      const streak = noise2(x * 0.3 + z * 0.2, y * 0.03, 31);
      const rock = smoothstep(0.5, 0.3, n.y + (streak - 0.5) * 0.16) * smoothstep(16, 34, y);
      c.lerp(tmp.copy(basalt).lerp(basalt2, streak), rock * 0.92);
      c.lerp(sand, 1 - smoothstep(0.4, 2.0, y + (m - 0.5) * 2));
      c.multiplyScalar(0.88 + 0.24 * noise2(x * 0.12, z * 0.12, 9));
      lightOn(baked, n, lit);
      c.multiply(lit);
      // A scarf of cloud round the shoulders of the great one.
      if (big) {
        const band =
          smoothstep(30, 37, y) *
          (1 - smoothstep(41, 50, y)) *
          smoothstep(0.46, 0.68, fbm(x * 0.018, z * 0.018 + y * 0.03, 3, 61));
        c.lerp(
          tmp
            .copy(cloud)
            .multiply(lightOn(baked, up, lit))
            .multiplyScalar(0.95),
          band * 0.55,
        );
      }
      cols.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  return {
    mesh: group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mat.dispose();
    },
  };
}
const tmp = new THREE.Color();
const up = new THREE.Vector3(0, 1, 0);
