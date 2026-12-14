import * as THREE from 'three';
import { Valley, type Hero } from '../sakura/valley';
import { buildLake, buildRange, buildRing } from '../sakura/far';
import { dress } from '../sakura/dress';
import { makeHaze } from '../sakura/haze';
import { nightOf, sakuraFx } from '../sakura/material';
import type { Vista, VistaBuilder } from './index';

/** Which hero view each hole is composed for, and how the valley is turned for it. */
const HEROES: Record<number, { hero: Hero; swing?: number; mirror?: boolean }> = {
  1: { hero: 'fuji' },
  2: { hero: 'pagoda' },
  3: { hero: 'gates' },
  4: { hero: 'fuji', swing: 0.35, mirror: true },
  5: { hero: 'village' },
  6: { hero: 'pagoda', mirror: true },
  7: { hero: 'terraces' },
  8: { hero: 'bamboo' },
  9: { hero: 'fuji', mirror: true },
};

/** Sakura Valley: the lake, the mountain and everything in between, composed per hole. */
export const sakuraVista: VistaBuilder = (o): Vista => {
  // (Planet Hopper's made-up holes take any of them, by seed.)
  const n = /^sakura-(\d)$/.exec(o.hole.id)?.[1] ?? 1 + (o.seed % 9);
  const H = HEROES[Number(n)] ?? HEROES[1];
  const valley = new Valley({
    center: o.center,
    half: o.half,
    groundY: o.groundY,
    view: o.view,
    seed: o.seed,
    hero: H.hero,
    swing: H.swing,
    mirror: H.mirror,
  });
  sakuraFx.night.value = nightOf(o.theme.mood);
  const group = new THREE.Group();
  group.name = 'sakura-vista';
  const haze = makeHaze(o.theme, valley.lakeY);
  const ring = buildRing(valley, o.theme, o.detail, haze);
  const range = buildRange(valley, o.theme, o.detail, haze);
  const lake = buildLake(valley, o.theme, o.detail);
  const things = dress(valley, o, haze);
  group.add(ring.lit, range.mesh, things.group);
  if (o.detail >= 1) group.add(ring.mirror, range.mirror, lake.group);
  return {
    group,
    heightAt: valley.heightAt,
    scatter: false,
    update: (time, _dt, camera) => {
      sakuraFx.time.value = time;
      lake.update(time, camera);
    },
    dispose: () => {
      ring.dispose();
      range.dispose();
      lake.dispose();
      things.dispose();
    },
  };
};
