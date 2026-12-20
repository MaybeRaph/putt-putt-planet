import * as THREE from 'three';
import { dress } from '../lagoon/dress';
import { buildPeaks } from '../lagoon/far';
import { Isles, type Hero } from '../lagoon/isles';
import { buildSea } from '../lagoon/sea';
import { makeHaze } from '../sakura/haze';
import { nightOf, sakuraFx } from '../sakura/material';
import type { Vista, VistaBuilder } from './index';

/** The hero views holes take in turn, by seed. */
const VIEWS: { hero: Hero; swing?: number; mirror?: boolean }[] = [
  { hero: 'peak', swing: -0.12 },
  { hero: 'stacks' },
  { hero: 'village', swing: 0.12 },
  { hero: 'peak', swing: 0.14, mirror: true },
  { hero: 'stacks', mirror: true },
];

/** Lagoon Isles: an islet in a turquoise lagoon under green peaks, composed per hole. */
export const lagoonVista: VistaBuilder = (o): Vista => {
  const isles = new Isles({
    ...VIEWS[o.seed % VIEWS.length],
    center: o.center,
    half: o.half,
    groundY: o.groundY,
    view: o.view,
    seed: o.seed,
  });
  sakuraFx.night.value = nightOf(o.theme.mood);
  const haze = makeHaze(o.theme, isles.seaY);
  const group = new THREE.Group();
  group.name = 'lagoon-vista';
  const peaks = buildPeaks(isles, o.theme, o.detail, haze);
  const sea = buildSea(isles, o.theme, o.detail);
  const things = dress(isles, o, haze);
  group.add(peaks.mesh, things.group, sea.mesh);
  return {
    group,
    heightAt: isles.heightAt,
    scatter: false,
    cover: false,
    update: (time, _dt, camera) => {
      sakuraFx.time.value = time;
      sea.update(time, camera);
      things.update(time);
    },
    dispose: () => {
      peaks.dispose();
      sea.dispose();
      things.dispose();
    },
  };
};
