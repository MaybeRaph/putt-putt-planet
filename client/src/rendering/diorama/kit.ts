import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Pieces for the route-card dioramas (v1.19): sculpted rocks, flocked foliage, little trees,
 * foam. Everything is made in code, shaded with vertex colours so a whole diorama is a handful of
 * draw calls, and modelled like a hand-made miniature: lumpy, crumbly, a little too detailed.
 */

/** Seeded random numbers. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Smooth 3D value noise in about [-1, 1]. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const xf = x - xi,
    yf = y - yi,
    zf = z - zi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf),
    w = zf * zf * (3 - 2 * zf);
  const h = (a: number, b: number, c: number) => {
    let n = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) & 0xffff) / 32767.5 - 1;
  };
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(
      l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u),
      l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u),
      v,
    ),
    w,
  );
}

/** Layered noise (a few octaves), about [-1, 1]. */
export function fbm(x: number, y: number, z: number, octaves = 4): number {
  let a = 0,
    amp = 0.5,
    f = 1;
  for (let i = 0; i < octaves; i++) {
    a += amp * noise3(x * f, y * f, z * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return a * 1.6;
}

/** Paint a geometry one colour (as vertex colours), with a little variation. */
export function paint(
  geo: THREE.BufferGeometry,
  colour: THREE.Color,
  vary = 0,
  r: () => number = Math.random,
): void {
  const n = geo.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = 1 + (r() - 0.5) * vary;
    c[i * 3] = colour.r * k;
    c[i * 3 + 1] = colour.g * k;
    c[i * 3 + 2] = colour.b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

/**
 * A sculpted rock: a ball pushed about by noise into ridges and ledges, faceted like carved
 * plaster, grey with darker cracks and lighter edges.
 */
export function rock(
  r: () => number,
  size: THREE.Vector3,
  base: THREE.Color,
  moss: THREE.Color | null,
): THREE.BufferGeometry {
  // Welded, so the normals come out smooth: sculpted plaster, not cut gems.
  const ball = new THREE.IcosahedronGeometry(1, Math.max(size.x, size.y) > 0.6 ? 5 : 2);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const geo = mergeVertices(ball);
  ball.dispose();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const off = [r() * 100, r() * 100, r() * 100];
  const v = new THREE.Vector3();
  const ridges = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Ridges (folded noise) and strata (squashed steps) make it read as rock, not a blob.
    const ridge = 1 - Math.abs(fbm(v.x * 1.7 + off[0], v.y * 1.7 + off[1], v.z * 1.7 + off[2], 4));
    const strata = Math.round(v.y * 3.2) / 3.2 - v.y;
    const d =
      0.72 + ridge * 0.34 + strata * 0.18 + fbm(v.x * 5 + off[1], v.y * 5, v.z * 5 + off[2], 2) * 0.06;
    ridges[i] = ridge;
    v.multiplyScalar(d);
    pos.setXYZ(i, v.x * size.x, v.y * size.y, v.z * size.z);
  }
  geo.computeVertexNormals();
  // Painted like a model rock: dark washes in the crevices, dry-brushed light crests, moss on
  // the ledges.
  const n = geo.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const white = new THREE.Color('#ffffff');
  for (let i = 0; i < pos.count; i++) {
    const ny = n.getY(i);
    const px = pos.getX(i),
      py = pos.getY(i),
      pz = pos.getZ(i);
    const grain = fbm(px * 3, py * 3, pz * 3, 2);
    const ridge = ridges[i];
    c.copy(base).multiplyScalar(0.28 + ny * 0.2 + grain * 0.16 + ridge * ridge * 0.75);
    if (ridge > 0.86) c.lerp(white, 0.22);
    if (moss && ny > 0.5 && fbm(px * 1.4 + 9, py * 1.4, pz * 1.4, 3) > -0.1)
      c.copy(moss).multiplyScalar(0.7 + grain * 0.3);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * Flock: the static grass and foam-rubber clumps model makers sprinkle on. Many tiny lumpy
 * blobs, as one instanced mesh, each its own shade.
 */
export class Flock {
  private readonly mats: THREE.Matrix4[] = [];
  private readonly cols: THREE.Color[] = [];
  add(at: THREE.Vector3, size: number, colour: THREE.Color, r: () => number, squash = 0.7): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6));
    m.compose(at, q, new THREE.Vector3(size, size * squash, size * (0.8 + r() * 0.4)));
    this.mats.push(m);
    this.cols.push(colour.clone().multiplyScalar(0.75 + r() * 0.5));
  }
  get count(): number {
    return this.mats.length;
  }
  build(material: THREE.Material, detail = 0): THREE.InstancedMesh {
    const geo = new THREE.IcosahedronGeometry(1, detail);
    const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, this.mats.length));
    this.mats.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, this.cols[i]);
    });
    mesh.count = this.mats.length;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** A little model tree: a thin trunk and a crown of flocked clumps. Adds the crown to `flock`. */
export function tree(
  at: THREE.Vector3,
  height: number,
  leaves: THREE.Color,
  trunk: THREE.Color,
  r: () => number,
  flock: Flock,
  shape: 'round' | 'palm' | 'pine' | 'blossom' = 'round',
): THREE.BufferGeometry {
  const lean = new THREE.Vector3((r() - 0.5) * 0.25, 1, (r() - 0.5) * 0.25).normalize();
  const trunkGeo = new THREE.CylinderGeometry(height * 0.025, height * 0.045, height * 0.75, 6, 3);
  trunkGeo.translate(0, height * 0.375, 0);
  trunkGeo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean));
  trunkGeo.translate(at.x, at.y, at.z);
  paint(trunkGeo, trunk, 0.2, r);
  const top = at.clone().addScaledVector(lean, height * 0.72);
  if (shape === 'palm') {
    // Fronds: clumps fanned out and drooping from the top.
    for (let f = 0; f < 7; f++) {
      const a = (f / 7) * Math.PI * 2 + r() * 0.4;
      for (let k = 1; k <= 5; k++) {
        const t = k / 5;
        const p = top
          .clone()
          .add(
            new THREE.Vector3(
              Math.cos(a) * t * height * 0.42,
              -t * t * height * 0.22,
              Math.sin(a) * t * height * 0.42,
            ),
          );
        flock.add(p, height * (0.07 - t * 0.03), leaves, r, 0.35);
      }
    }
  } else if (shape === 'pine') {
    for (let k = 0; k < 18; k++) {
      const t = k / 18;
      const a = r() * Math.PI * 2;
      const rad = (1 - t) * height * 0.24;
      const p = at
        .clone()
        .add(new THREE.Vector3(Math.cos(a) * rad, height * (0.25 + t * 0.8), Math.sin(a) * rad));
      flock.add(p, height * (0.1 - t * 0.05), leaves, r, 0.6);
    }
  } else {
    const n = shape === 'blossom' ? 16 : 12;
    for (let k = 0; k < n; k++) {
      const d = new THREE.Vector3(r() - 0.5, (r() - 0.3) * 0.8, r() - 0.5).normalize();
      const p = top.clone().addScaledVector(d, height * (0.12 + r() * 0.16));
      flock.add(p, height * (0.1 + r() * 0.06), leaves, r, 0.75);
    }
  }
  return trunkGeo;
}

/** Merge a list of geometries that all carry positions, normals and colours. */
export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const ready = list.map((g) => {
    const x = g.index ? g.toNonIndexed() : g;
    if (!x.getAttribute('normal')) x.computeVertexNormals();
    for (const name of Object.keys(x.attributes))
      if (!['position', 'normal', 'color'].includes(name)) x.deleteAttribute(name);
    return x;
  });
  return mergeGeometries(ready, false) ?? new THREE.BufferGeometry();
}
