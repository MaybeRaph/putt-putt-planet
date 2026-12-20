import * as THREE from 'three';
import { makeHaze } from '../sakura/haze';
import { nightOf, sakuraFx } from '../sakura/material';
import { buildClouds } from '../temple/clouds';
import { dress } from '../temple/dress';
import { buildRanges } from '../temple/far';
import { Summit, type Hero } from '../temple/summit';
import type { Vista, VistaBuilder } from './index';

/** The hero views holes take in turn, by seed. */
const VIEWS: { hero: Hero; swing?: number; mirror?: boolean }[] = [
  { hero: 'temple', swing: 0.08 },
  { hero: 'pillars' },
  { hero: 'falls', swing: -0.08 },
  { hero: 'temple', swing: -0.1, mirror: true },
  { hero: 'pillars', mirror: true },
];

/** Sky Temple: a crag among pillars of rock, high over a sea of clouds, composed per hole. */
export const templeVista: VistaBuilder = (o): Vista => {
  const summit = new Summit({
    ...VIEWS[o.seed % VIEWS.length],
    center: o.center,
    half: o.half,
    groundY: o.groundY,
    view: o.view,
    seed: o.seed,
  });
  sakuraFx.night.value = nightOf(o.theme.mood);
  const haze = makeHaze(o.theme, summit.cloudY);
  // The air is thick just over the clouds: pillars rise out of it.
  haze.uniforms.uMist.value = 0.5;
  const group = new THREE.Group();
  group.name = 'temple-vista';
  const ranges = buildRanges(summit, o.theme, o.detail, haze);
  const clouds = buildClouds(summit, o.theme, o.detail);
  const things = dress(summit, o, haze);
  group.add(ranges.mesh, things.group, clouds.mesh);
  return {
    group,
    heightAt: summit.heightAt,
    grows: (x, z) => summit.rim(x, z) < -0.5,
    scatter: false,
    update: (time, _dt, camera) => {
      sakuraFx.time.value = time;
      clouds.update(time, camera);
      things.update(time);
    },
    dispose: () => {
      ranges.dispose();
      clouds.dispose();
      things.dispose();
    },
  };
};
