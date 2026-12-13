/**
 * The workbench for the main menu's models: rounded and turned shapes, glossy toy materials,
 * and `bake`, which welds a model's still parts together so detail costs few draw calls.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../rendering/materials';

/** A box with rounded edges; edges too fine to see are left square (a dozen triangles, not 300). */
export const rbox = (w: number, h: number, d: number, r = 0.008): THREE.BufferGeometry => {
  const soft = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
  return soft > 0.0021 ? new RoundedBoxGeometry(w, h, d, 2, soft) : new THREE.BoxGeometry(w, h, d);
};

export const cyl = (top: number, bottom: number, h: number, sides = 20): THREE.CylinderGeometry =>
  new THREE.CylinderGeometry(top, bottom, h, sides);

export const ball = (r: number, w = 20, h = 14): THREE.SphereGeometry => new THREE.SphereGeometry(r, w, h);

export const ring = (r: number, tube: number, arc = Math.PI * 2, sides = 28): THREE.TorusGeometry =>
  new THREE.TorusGeometry(r, tube, 8, sides, arc);

/** A turned shape from [radius, height] pairs, listed from the bottom up. */
export const lathe = (profile: [number, number][], sides = 32): THREE.LatheGeometry =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  );

/** A flat shape pushed out to `depth` with softened edges, centred on z. */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0.004, curve = 14): THREE.ExtrudeGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: curve,
  });
  g.translate(0, 0, -Math.max(0.001, depth - bevel * 2) / 2);
  return g;
}

export function polygon(points: [number, number][]): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** A doorway: straight sides of height `h` under a half circle, standing on y = 0. */
export function arch(w: number, h: number, x = 0): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(x - w / 2, 0);
  s.lineTo(x + w / 2, 0);
  s.lineTo(x + w / 2, h);
  s.absarc(x, h, w / 2, 0, Math.PI, false);
  s.lineTo(x - w / 2, 0);
  return s;
}

export function star(outer: number, inner: number): THREE.Shape {
  return polygon(
    Array.from({ length: 10 }, (_, k): [number, number] => {
      const a = Math.PI / 2 + (k * Math.PI) / 5,
        r = k % 2 ? inner : outer;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }),
  );
}

export function pipe(points: [number, number, number][], radius: number, segments = 24): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, segments, radius, 8);
}

type Draw = (c: CanvasRenderingContext2D, s: number) => void;

/** Materials and textures for one menu, cached so parts that look alike can be welded. */
export class Kit {
  private readonly cache = new Map<string, THREE.Material>();

  /** Everything made here is pushed to `own`, to be disposed with the menu. */
  constructor(private readonly own: { dispose(): void }[]) {}

  keep<T extends { dispose(): void }>(x: T): T {
    this.own.push(x);
    return x;
  }

  private cached<T extends THREE.Material>(key: string, make: () => T): T {
    let m = this.cache.get(key) as T | undefined;
    if (!m) this.cache.set(key, (m = this.keep(make())));
    return m;
  }

  /**
   * One colour of a finish. `bake` welds different colours of a finish into one mesh, by moving
   * the colour into the vertices.
   */
  private tinted(finish: 'paint' | 'matte' | 'metal', color: string): THREE.MeshStandardMaterial {
    return this.cached(`${finish}:${color}`, () => {
      const m = this.finish(finish, false);
      m.color.set(color);
      m.userData.weld = this.cached(`${finish}:welded`, () => this.finish(finish, true));
      return m;
    });
  }

  private finish(kind: 'paint' | 'matte' | 'metal', vertexColors: boolean): THREE.MeshStandardMaterial {
    if (kind === 'paint')
      return new THREE.MeshPhysicalMaterial({
        roughness: 0.34,
        clearcoat: 0.6,
        clearcoatRoughness: 0.18,
        vertexColors,
      });
    return kind === 'matte'
      ? new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors })
      : new THREE.MeshStandardMaterial({ metalness: 0.8, roughness: 0.3, vertexColors });
  }

  /** Glossy lacquer, like a painted toy. */
  paint(color: string): THREE.MeshStandardMaterial {
    return this.tinted('paint', color);
  }

  matte(color: string): THREE.MeshStandardMaterial {
    return this.tinted('matte', color);
  }

  metal(color = '#d9deea'): THREE.MeshStandardMaterial {
    return this.tinted('metal', color);
  }

  gold(): THREE.MeshStandardMaterial {
    return this.cached(
      'gold',
      () =>
        new THREE.MeshStandardMaterial({
          color: '#ffc531',
          metalness: 0.85,
          roughness: 0.24,
          emissive: '#7a4a00',
          emissiveIntensity: 0.45,
        }),
    );
  }

  /** Lit from inside: lamps and windows. */
  glow(color: string, strength = 0.7): THREE.MeshStandardMaterial {
    return this.cached(
      `glow:${color}:${strength}`,
      () =>
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: strength,
          roughness: 0.5,
        }),
    );
  }

  /** Unlit, for flames and glints. */
  flat(color: string, opacity = 1): THREE.MeshBasicMaterial {
    return this.cached(
      `flat:${color}:${opacity}`,
      () =>
        new THREE.MeshBasicMaterial({
          color,
          transparent: opacity < 1,
          opacity,
          depthWrite: opacity >= 1,
        }),
    );
  }

  glass(color: string, opacity: number): THREE.MeshPhysicalMaterial {
    return this.cached(
      `glass:${color}:${opacity}`,
      () =>
        new THREE.MeshPhysicalMaterial({
          color,
          transparent: true,
          opacity,
          roughness: 0.04,
          clearcoat: 1,
          clearcoatRoughness: 0.02,
          depthWrite: false,
        }),
    );
  }

  texture(size: number, draw: Draw): THREE.CanvasTexture {
    return this.keep(canvasTexture(size, draw));
  }

  /** A painted surface; `key` names the picture so it is only drawn once. */
  printed(key: string, size: number, draw: Draw, roughness = 0.6): THREE.MeshStandardMaterial {
    return this.cached(
      `print:${key}`,
      () => new THREE.MeshStandardMaterial({ map: this.texture(size, draw), roughness }),
    );
  }
}

/** Add a part to a group. */
export function put(
  into: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = !mat.transparent;
  into.add(m);
  return m;
}

export function group(into: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  into.add(g);
  return g;
}

/**
 * Weld the meshes that share a material, group by group. Moving parts live in their own groups
 * (which move the welded whole); a mesh that is animated by itself is marked `userData.keep`.
 */
export function bake(root: THREE.Object3D): void {
  const sets = new Map<string, THREE.Mesh[]>();
  for (const child of [...root.children]) {
    const m = child as THREE.Mesh;
    if (!m.isMesh) {
      bake(child);
      continue;
    }
    if (!m.visible || m.userData.keep || m.children.length || Array.isArray(m.material)) continue;
    const into: THREE.Material = m.material.userData.weld ?? m.material;
    const key = `${into.uuid}:${m.castShadow}:${m.renderOrder}`;
    const set = sets.get(key);
    if (set) set.push(m);
    else sets.set(key, [m]);
  }
  for (const set of sets.values()) {
    if (set.length < 2) continue;
    const parts = set.map((m) => {
      m.updateMatrix();
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(geo.attributes))
        if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.userData.weld) {
        const n = geo.getAttribute('position').count;
        const rgb = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) mat.color.toArray(rgb, i * 3);
        geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      }
      return geo.applyMatrix4(m.matrix);
    });
    const merged = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    if (!merged) continue;
    const first = set[0].material as THREE.Material;
    const whole = new THREE.Mesh(merged, first.userData.weld ?? first);
    whole.castShadow = set[0].castShadow;
    whole.renderOrder = set[0].renderOrder;
    root.add(whole);
    for (const m of set) {
      root.remove(m);
      m.geometry.dispose();
    }
  }
}
