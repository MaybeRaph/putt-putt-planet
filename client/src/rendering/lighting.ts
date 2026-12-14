import * as THREE from 'three';
import type { Mood, Theme } from '@ppp/shared';

/**
 * Golden-hour lighting (v1.8.2, retuned v2.0). Every world is lit by a low, warm sun with long
 * shadows, a cool and clear fill in the shade, haze that is warm towards the sun and cool away from
 * it, and light shafts through the trees. The course files keep their original daytime colours
 * (other clients and the course cards use them); `goldenTheme` restyles a theme for rendering only.
 *
 * The sun also drifts slowly across the sky while you play (`sunAt`), so shadows and light
 * shafts sweep gently over the course. Shadows are redrawn every frame anyway (balls and trees
 * move), so the moving sun costs nothing extra.
 */

type Kit = Theme['decorKit'];

/** The colour grade of the final picture (see CompositePass). Colours are multipliers in linear light. */
export interface Grade {
  /** Brightness before tone mapping. */
  exposure: number;
  saturation: number;
  contrast: number;
  vignette: number;
  /** Tint of the shade and of the lit parts: the split tone. */
  shadow: [number, number, number];
  high: [number, number, number];
  /** Tint of the contact shade from ambient occlusion (sRGB hex): a deep colour, never black. */
  aoTint: string;
}

const GRADE: Grade = {
  exposure: 1,
  saturation: 1.1,
  contrast: 1.08,
  vignette: 0.3,
  shadow: [0.84, 0.95, 1.14],
  high: [1.05, 1.0, 0.92],
  aoTint: '#7381bd',
};

export interface GoldenLook {
  skyTop: string;
  /** Mid sky, between the zenith and the horizon glow. */
  skyMid: string;
  skyBottom: string;
  /** Haze colour towards the sun (the colour away from it comes from the sky). */
  fog: string;
  sun: string;
  /** Sun strength (replaces the theme's; a low sun lights the ground at a grazing angle). */
  sunIntensity: number;
  /** Fill light from the sky (hemisphere light's sky colour) and its strength. */
  ambient: string;
  fill: number;
  /** How much of the theme's ground colour the bounce light keeps (the rest is warm bounce). */
  bounce: string;
  /** Image-based lighting strength (sky reflections). */
  env: number;
  /** Sun height above the horizon and compass direction, in degrees. */
  elevation: number;
  azimuth: number;
  /** Light shafts / sunlit haze density (0 = none) and colour. */
  rays: number;
  rayColor: string;
  /** How much sunlight the drifting clouds take away where they pass (0 = no clouds). */
  clouds: number;
  /** Thickness of the distance haze (1 = clear day) and how high (m) it reaches. */
  haze: number;
  hazeHeight: number;
  grade?: Partial<Grade>;
}

export const GOLDEN: Record<Kit, GoldenLook> = {
  meadow: {
    skyTop: '#3a70c0',
    skyMid: '#86b4e6',
    skyBottom: '#ffdcae',
    fog: '#f1d3ac',
    sun: '#ffc88e',
    sunIntensity: 4.6,
    ambient: '#8eb0f0',
    fill: 0.55,
    bounce: '#7d8a4c',
    env: 0.42,
    elevation: 19,
    azimuth: 34,
    rays: 0.5,
    rayColor: '#ffd2a0',
    clouds: 0.42,
    haze: 1,
    hazeHeight: 26,
  },
  candy: {
    skyTop: '#a070d8',
    skyMid: '#f2a2d4',
    skyBottom: '#ffd8b8',
    fog: '#ffd4c8',
    sun: '#ffc09a',
    sunIntensity: 4.4,
    ambient: '#c8aef5',
    fill: 0.58,
    bounce: '#e8a0c4',
    env: 0.48,
    elevation: 20,
    azimuth: 45,
    rays: 0.45,
    rayColor: '#ffcaa8',
    clouds: 0.32,
    haze: 0.9,
    hazeHeight: 22,
    grade: { saturation: 1.2, shadow: [0.9, 0.9, 1.18], aoTint: '#8a6cc0' },
  },
  frozen: {
    skyTop: '#4670c8',
    skyMid: '#aeb8ea',
    skyBottom: '#ffd6bc',
    fog: '#ead0d4',
    sun: '#ffcaa2',
    sunIntensity: 3.9,
    ambient: '#9cbaf6',
    fill: 0.58,
    bounce: '#c8c4dc',
    env: 0.48,
    elevation: 16,
    azimuth: 56,
    rays: 0.5,
    rayColor: '#ffd6bc',
    clouds: 0.36,
    haze: 0.9,
    hazeHeight: 24,
    grade: { saturation: 1.14, shadow: [0.78, 0.92, 1.2], aoTint: '#6b7fc4' },
  },
  clockwork: {
    skyTop: '#8c5a88',
    skyMid: '#ea9a78',
    skyBottom: '#ffd29a',
    fog: '#e9b88e',
    sun: '#ffb468',
    sunIntensity: 4.4,
    ambient: '#a89ee0',
    fill: 0.5,
    bounce: '#6e5440',
    env: 0.42,
    elevation: 14,
    azimuth: 33,
    rays: 0.55,
    rayColor: '#ffb874',
    clouds: 0.3,
    haze: 1.1,
    hazeHeight: 20,
    grade: { contrast: 1.12, high: [1.1, 1.0, 0.86], shadow: [0.82, 0.92, 1.18], aoTint: '#6a5c9c' },
  },
  // Space has no atmosphere: no golden hour, only a slightly lower star for longer shadows.
  space: {
    skyTop: '#05051a',
    skyMid: '#14103a',
    skyBottom: '#2a1a5e',
    fog: '#160f38',
    sun: '#d6dcff',
    sunIntensity: 2.8,
    ambient: '#a3a8ff',
    fill: 0.55,
    bounce: '#1a1838',
    env: 0.45,
    elevation: 34,
    azimuth: 34,
    rays: 0,
    rayColor: '#000000',
    clouds: 0,
    haze: 0.8,
    hazeHeight: 30,
  },
  sakura: {
    skyTop: '#5468b8',
    skyMid: '#d4a4c8',
    skyBottom: '#ffd2b4',
    fog: '#f2cac6',
    sun: '#ffc09a',
    sunIntensity: 4.4,
    ambient: '#a8b0f2',
    fill: 0.85,
    bounce: '#b08a7c',
    env: 0.6,
    elevation: 27,
    azimuth: 118,
    rays: 0.35,
    rayColor: '#ffcaae',
    clouds: 0.26,
    haze: 1,
    hazeHeight: 26,
    grade: { shadow: [0.84, 0.92, 1.16], aoTint: '#8f86cc', contrast: 1.04 },
  },
  lagoon: {
    skyTop: '#1f6fd0',
    skyMid: '#6cb9ee',
    skyBottom: '#d9f2fb',
    fog: '#c4e6f2',
    sun: '#fff0d0',
    sunIntensity: 4.6,
    ambient: '#a8d4f5',
    fill: 0.6,
    bounce: '#e6d3a0',
    env: 0.55,
    elevation: 46,
    azimuth: 40,
    rays: 0.25,
    rayColor: '#fff2d0',
    clouds: 0.4,
    haze: 0.8,
    hazeHeight: 30,
    grade: { saturation: 1.2, high: [1.02, 1.0, 0.96], shadow: [0.84, 1.0, 1.1], aoTint: '#5f93b8' },
  },
  temple: {
    skyTop: '#3f74c4',
    skyMid: '#a9c4e8',
    skyBottom: '#ffe2bd',
    fog: '#eadccb',
    sun: '#ffd4a0',
    sunIntensity: 4.4,
    ambient: '#b0c2ee',
    fill: 0.55,
    bounce: '#b9a98a',
    env: 0.48,
    elevation: 24,
    azimuth: 36,
    rays: 0.5,
    rayColor: '#ffdcae',
    clouds: 0.36,
    haze: 1.1,
    hazeHeight: 34,
  },
};

/**
 * Times of day and weather (v2.0). Each is laid over the world's own look: `keep` is how much of
 * the world's sky, fog and light colours still show through, so dusk on the lagoon and dusk in
 * the valley stay different places.
 */
const MOODS: Record<Exclude<Mood, 'golden'>, { keep: number; look: Partial<GoldenLook> }> = {
  dawn: {
    keep: 0.35,
    look: {
      skyTop: '#5f7fc4',
      skyMid: '#c9b3e0',
      skyBottom: '#ffc9b8',
      fog: '#f0cfd0',
      sun: '#ffb8a0',
      sunIntensity: 3.4,
      ambient: '#b2b4f0',
      fill: 0.55,
      elevation: 11,
      rays: 0.8,
      rayColor: '#ffc9c0',
      clouds: 0.2,
      haze: 1.3,
      grade: { high: [1.06, 0.99, 0.94], shadow: [0.86, 0.92, 1.16] },
    },
  },
  day: {
    keep: 0.3,
    look: {
      skyTop: '#2a74d6',
      skyMid: '#74b6ee',
      skyBottom: '#dff1fb',
      fog: '#cfe6f2',
      sun: '#fff1d6',
      sunIntensity: 4.4,
      ambient: '#b2d2f5',
      fill: 0.62,
      elevation: 46,
      rays: 0.25,
      rayColor: '#fff0d0',
      clouds: 0.42,
      haze: 0.8,
      grade: { high: [1.02, 1.0, 0.97], contrast: 1.06 },
    },
  },
  dusk: {
    keep: 0.25,
    look: {
      skyTop: '#27306e',
      skyMid: '#a1588f',
      skyBottom: '#ff9a62',
      fog: '#c98a94',
      sun: '#ff7f4a',
      sunIntensity: 3.4,
      ambient: '#8a86cc',
      fill: 0.5,
      elevation: 7,
      rays: 0.9,
      rayColor: '#ff9d70',
      clouds: 0.15,
      haze: 1.3,
      grade: { saturation: 1.2, contrast: 1.14, high: [1.1, 0.98, 0.86], shadow: [0.76, 0.86, 1.22], aoTint: '#5a4f9c' },
    },
  },
  night: {
    keep: 0.12,
    look: {
      skyTop: '#060a22',
      skyMid: '#13204c',
      skyBottom: '#2b4272',
      fog: '#1d2c52',
      sun: '#a9c2ff',
      sunIntensity: 1.25,
      ambient: '#5a74b8',
      fill: 0.42,
      env: 0.5,
      elevation: 38,
      rays: 0.5,
      rayColor: '#8fb0ff',
      clouds: 0.3,
      haze: 1,
      grade: { exposure: 1.25, saturation: 1.15, vignette: 0.4, high: [0.94, 1.0, 1.1], shadow: [0.78, 0.9, 1.3], aoTint: '#3a4a90' },
    },
  },
  storm: {
    keep: 0.3,
    look: {
      skyTop: '#5c6b80',
      skyMid: '#8896a6',
      skyBottom: '#b3bcc2',
      fog: '#a3aeb6',
      sun: '#dfe6ee',
      sunIntensity: 1.7,
      ambient: '#a9b6c8',
      fill: 0.72,
      elevation: 40,
      rays: 0.15,
      rayColor: '#cfd8e2',
      clouds: 0.55,
      haze: 1.4,
      grade: { saturation: 0.9, contrast: 1.05, high: [0.98, 1.0, 1.04], shadow: [0.88, 0.96, 1.08] },
    },
  },
};

const looks = new Map<string, GoldenLook>();
/** The light a theme is drawn in: its world's look, under its mood. */
export function lookFor(theme: Pick<Theme, 'decorKit' | 'mood'>): GoldenLook {
  const g = GOLDEN[theme.decorKit];
  const mood = theme.mood;
  // (No air in space: no weather and no time of day.)
  if (!mood || mood === 'golden' || theme.decorKit === 'space') return g;
  const key = `${theme.decorKit}:${mood}`;
  let out = looks.get(key);
  if (!out) {
    const { keep, look } = MOODS[mood];
    out = { ...g, ...look, grade: { ...g.grade, ...look.grade } };
    for (const k of ['skyTop', 'skyMid', 'skyBottom', 'fog', 'sun', 'ambient', 'rayColor'] as const)
      if (look[k]) out[k] = `#${new THREE.Color(look[k]).lerp(new THREE.Color(g[k]), keep).getHexString()}`;
    looks.set(key, out);
  }
  return out;
}

/** The world's grade, with the mood's changes on top. */
export function gradeFor(theme: Pick<Theme, 'decorKit' | 'mood'>): Grade {
  return { ...GRADE, ...lookFor(theme).grade };
}

/** Haze colours: warm towards the sun, cool (the sky's) away from it. */
export function hazeColors(look: GoldenLook): { warm: THREE.Color; cool: THREE.Color } {
  const warm = new THREE.Color(look.fog);
  const cool = new THREE.Color(look.skyMid).lerp(new THREE.Color(look.skyBottom), 0.3);
  return { warm, cool };
}

/** The theme as it is rendered: golden-hour sky, fog and sun. Thick fog (an omen) keeps its grey. */
export function goldenTheme(base: Theme, mood?: Mood): Theme {
  const theme = mood ? { ...base, mood } : base;
  const g = lookFor(theme);
  const dense = theme.fogFar < 40;
  return {
    ...theme,
    skyTop: g.skyTop,
    skyBottom: g.skyBottom,
    fog: dense ? theme.fog : g.fog,
    sun: g.sun,
    sunIntensity: g.sunIntensity,
    ambient: g.ambient,
  };
}

/** How far the sun drifts while you play: degrees of compass and height, over one cycle. */
const DRIFT_AZ = 16;
const DRIFT_EL = 4;
/** Seconds for one full back-and-forth drift. */
const DRIFT_PERIOD = 300;

/** Direction towards the sun at time `t` (seconds); `t = null` is the still, central position. */
export function sunAt(
  theme: Pick<Theme, 'decorKit' | 'mood'>,
  t: number | null,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const g = lookFor(theme);
  const w = t === null ? 0 : (t / DRIFT_PERIOD) * Math.PI * 2;
  const az = THREE.MathUtils.degToRad(g.azimuth + Math.sin(w) * DRIFT_AZ);
  // Sinks a little as it swings one way: reads like the sun going down, then resets slowly.
  const el = THREE.MathUtils.degToRad(g.elevation + Math.sin(w + 1.2) * DRIFT_EL);
  return out.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
}

/**
 * The current direction towards the sun, shared by everything that draws its own sunlight
 * (water highlights). The renderer updates it every frame.
 */
export const liveSun = new THREE.Vector3(0.5, 0.35, 0.5).normalize();

/** Light from the sky picture (the environment map) as one colour, for shaders that cannot read it. */
export const liveSkyLight = new THREE.Color(0, 0, 0);

const RE_DIRECT =
  'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

/**
 * Backlit translucency for thin foliage (grass blades, leaves): when the sun is behind a leaf
 * from the camera's point of view, light shining through it adds a warm glow. Patched into
 * three's light loop, so it respects shadows (a leaf in shade doesn't glow). `strength` is how
 * much of the sun's light passes through.
 */
export function addTranslucency(shader: { fragmentShader: string }, strength: number): void {
  const chunk = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
    RE_DIRECT,
    `${RE_DIRECT}
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * ${strength.toFixed(3)}
      * pow(max(dot(-geometryViewDir, directLight.direction), 0.0), 3.0);`,
  );
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', chunk);
}
