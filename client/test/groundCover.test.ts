import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { COURSES, computeBounds, obstacleSolids, type Hole, type Solid, type Theme } from '@ppp/shared';
import { Footprint } from '../src/rendering/footprint';
import { GroundCover, TILE } from '../src/rendering/GroundCover';
import { postSpots } from '../src/rendering/rails';

function footprint(hole: Hole) {
  const all: Solid[] = [...hole.solids, ...hole.obstacles.flatMap(obstacleSolids)];
  const b = computeBounds(all);
  return { foot: new Footprint(all, hole.zones, b.min, b.max), b };
}

type Kit = Theme['decorKit'];

function cover(kit: Kit, hole: Hole) {
  const { foot, b } = footprint(hole);
  return new GroundCover({
    kit,
    center: new THREE.Vector2((b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2),
    half: new THREE.Vector2((b.max[0] - b.min[0]) / 2, (b.max[2] - b.min[2]) / 2),
    groundY: -0.32,
    seed: 7,
    // No canvas or shaders run here: the fringe and the instance placement are plain geometry.
    amount: 40000,
    distance: (x, z) => foot.distance(x, z),
    heightAt: () => -0.32,
    grassBase: '#3f8a35',
    grassTip: '#a6dd6a',
  });
}

const tiles = (g: THREE.Group) =>
  g.children.filter((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh);

type GrassMesh = THREE.Mesh<THREE.InstancedBufferGeometry>;
/** The grass tiles at one level of detail (0 = close up). */
const grass = (g: THREE.Group, lod: number) =>
  g.children.filter((c): c is GrassMesh => c.name.startsWith('grass:') && c.name.endsWith(`:${lod}`));

describe('ground cover', () => {
  const hole = COURSES[0].holes[0];
  const { foot } = footprint(hole);

  it('measures zero on the course and grows away from it', () => {
    expect(foot.distance(hole.tee[0], hole.tee[2])).toBe(0);
    expect(foot.distance(hole.tee[0] + 500, hole.tee[2])).toBeGreaterThan(100);
  });

  it('keeps the course clear on every planet', () => {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    for (const kit of ['meadow', 'candy', 'frozen', 'clockwork', 'space'] as const) {
      const c = cover(kit, hole);
      expect(tiles(c.group).length, kit).toBeGreaterThan(0);
      for (const im of tiles(c.group))
        for (let i = 0; i < im.count; i += 7) {
          im.getMatrixAt(i, m);
          p.setFromMatrixPosition(m);
          // (Tufts spread a few centimetres round their spot.)
          expect(foot.distance(p.x, p.z), kit).toBeGreaterThan(0);
        }
      c.dispose();
    }
  });

  it('grows grass on every planet, and never on the course', () => {
    for (const kit of ['meadow', 'candy', 'frozen', 'clockwork', 'space', 'sakura', 'lagoon', 'temple'] as const) {
      const c = cover(kit, hole);
      let blades = 0;
      for (const m of grass(c.group, 0)) {
        blades += m.geometry.instanceCount;
        const base = m.geometry.getAttribute('aBase');
        for (let i = 0; i < m.geometry.instanceCount; i += 97)
          expect(foot.distance(base.getX(i), base.getZ(i)), kit).toBeGreaterThan(0);
      }
      expect(blades, kit).toBeGreaterThan(10000);
      c.dispose();
    }
  });

  it('splits the grass into tiles small enough to be culled', () => {
    const c = cover('meadow', hole);
    const near = grass(c.group, 0);
    expect(near.length).toBeGreaterThan(8);
    for (const m of near) expect(m.geometry.boundingSphere!.radius).toBeLessThan(TILE * 1.2);
    c.dispose();
  });

  it('draws fewer blades, and simpler ones, far away', () => {
    const c = cover('meadow', hole);
    const watcher = c.group.children.find((o) => o.renderOrder === -1000)!;
    const renderer = { getDrawingBufferSize: (v: THREE.Vector2) => v.set(1280, 720), getRenderTarget: () => null };
    const drawn = (x: number): { blades: number; detailed: number } => {
      const camera = new THREE.PerspectiveCamera();
      camera.position.set(x, 1, 0);
      camera.updateMatrixWorld();
      (watcher.onBeforeRender as (...a: unknown[]) => void)(renderer, null, camera);
      const on = [0, 1, 2].map((lod) =>
        grass(c.group, lod).filter((m) => m.visible).reduce((n, m) => n + m.geometry.instanceCount, 0),
      );
      return { blades: on[0] + on[1] + on[2], detailed: on[0] };
    };
    const near = drawn(0);
    const far = drawn(45);
    expect(near.detailed).toBeGreaterThan(0);
    expect(far.detailed).toBeLessThan(near.detailed);
    expect(far.blades).toBeLessThan(near.blades * 0.6);
    c.dispose();
  });
});

describe('rail posts', () => {
  it('stand at the corners of a boxed lane, not along its straight runs', () => {
    const rail = (x: number, z: number, len: number, turned: boolean): Solid => ({
      shape: 'box',
      role: 'wall',
      center: [x, 0, z],
      size: [len, 0.72, 0.2],
      rot: [0, turned ? Math.PI / 2 : 0, 0],
      surface: 'grass',
    });
    // A 6 x 2 box whose long sides are each two pieces meeting in the middle.
    const spots = postSpots([
      rail(-1.5, -1, 3.2, false),
      rail(1.5, -1, 3.2, false),
      rail(-1.5, 1, 3.2, false),
      rail(1.5, 1, 3.2, false),
      rail(-3, 0, 2.2, true),
      rail(3, 0, 2.2, true),
    ]);
    expect(spots.map((s) => [Math.round(s.x), Math.round(s.z)]).sort()).toEqual(
      [
        [-3, -1],
        [-3, 1],
        [3, -1],
        [3, 1],
      ].sort(),
    );
  });
});
