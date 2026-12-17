import { expect, it } from 'vitest';
import * as THREE from 'three';
import { animateCoil, toolPutter } from '../src/rendering/ToolPutters';

it('animates only the visible Tesla instance and holds still with reduced motion', () => {
  const a = toolPutter('putter.tesla');
  const b = toolPutter('putter.tesla');
  const weights = (g: THREE.Group) =>
    g.children.flatMap((o) => (o as THREE.Mesh).morphTargetInfluences ?? []);
  animateCoil(a, 0.03, false);
  const first = weights(a);
  expect(first.length).toBe(4);
  animateCoil(a, 0.03, false);
  expect(weights(a)).not.toEqual(first);
  expect(weights(b)).toEqual([0, 0, 0, 0]);
  animateCoil(a, 0.03, true);
  expect(weights(a)).toEqual(weights(b));
  a.visible = false;
  animateCoil(a, 0.03, false);
  expect(weights(a)).toEqual(weights(b));
});
