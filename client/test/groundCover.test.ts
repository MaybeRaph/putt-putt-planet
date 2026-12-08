import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { COURSES, computeBounds, obstacleSolids, type Hole, type Solid } from '@ppp/shared';
import { Footprint } from '../src/rendering/footprint';
import { CLUMP, GroundCover, TILE } from '../src/rendering/GroundCover';
import { postSpots } from '../src/rendering/rails';

function footprint(hole: Hole) {
  const all: Solid[] = [...hole.solids, ...hole.obstacles.flatMap(obstacleSolids)];
  const b = computeBounds(all);
  return { foot: new Footprint(all, hole.zones, b.min, b.max), b };
}

type Kit = 'meadow' | 'candy' | 'frozen' | 'clockwork' | 'space';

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

  it('grows grass on every planet', () => {
    for (const kit of ['meadow', 'candy', 'frozen', 'clockwork', 'space'] as const) {
      const c = cover(kit, hole);
      // Grass clumps are the instances whose geometry has CLUMP blades of five points.
      const clumps = tiles(c.group)
        .filter((im) => im.geometry.getAttribute('position').count === CLUMP * 5)
        .reduce((n, im) => n + im.count, 0);
      expect(clumps * CLUMP, kit).toBeGreaterThan(25000);
      c.dispose();
    }
  });

  it('splits dense cover into tiles small enough to be culled', () => {
    const c = cover('meadow', hole);
    const blades = tiles(c.group).filter((im) => im.geometry.getAttribute('uv'));
    expect(blades.length).toBeGreaterThan(8);
    for (const im of blades) expect(im.boundingSphere!.radius).toBeLessThan(TILE * 1.2);
    c.dispose();
  });

  it('draws only part of a far tile', () => {
    const c = cover('meadow', hole);
    const im = tiles(c.group).sort((a, b) => b.count - a.count)[0];
    const full = im.count;
    const camera = new THREE.PerspectiveCamera();
    const draw = () => (im.onBeforeRender as (...a: unknown[]) => void)(null, null, camera);
    camera.position.copy(im.boundingSphere!.center);
    draw();
    expect(im.count).toBe(full);
    camera.position.x += 200;
    draw();
    expect(im.count).toBeLessThan(full * 0.5);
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
