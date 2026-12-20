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
  contrast: 1.14,
  vignette: 0.38,
  shadow: [0.94, 0.95, 1.06],
  high: [1.08, 1.0, 0.86],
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
  /** How far the light breaks up into separate beams fanning out from the sun or moon (0 = a soft glow). */
  beams?: number;
  /** Night: how low the moon is seen (share of its light's height), its size, and its road on the sea. */
  moon?: { low: number; size: number; road: number };
  /** How much sunlight the drifting clouds take away where they pass (0 = no clouds). */
  clouds: number;
  /** Thickness of the distance haze (1 = clear day) and how high (m) it reaches. */
  haze: number;
  hazeHeight: number;
  grade?: Partial<Grade>;
}

export const GOLDEN: Record<Kit, GoldenLook> = {
  meadow: {
    skyTop: '#5a5a94',
    skyMid: '#c98c88',
    skyBottom: '#ff9238',
    fog: '#e08434',
    sun: '#ffb272',
    sunIntensity: 4.6,
    ambient: '#9aa4d8',
    fill: 0.72,
    bounce: '#7d8a4c',
    env: 0.5,
    elevation: 14,
    azimuth: 18,
    rays: 0.85,
    rayColor: '#ff8c34',
    clouds: 0.3,
    haze: 0.75,
    hazeHeight: 26,
  },
  candy: {
    skyTop: '#6c4cac',
    skyMid: '#e07aa4',
    skyBottom: '#ff9a60',
    fog: '#f2906c',
    sun: '#ffb486',
    sunIntensity: 4.5,
    ambient: '#b8a0e4',
    fill: 0.74,
    bounce: '#e8a0c4',
    env: 0.48,
    elevation: 15,
    azimuth: 20,
    rays: 0.8,
    rayColor: '#ff9258',
    clouds: 0.25,
    haze: 0.75,
    hazeHeight: 22,
    grade: { saturation: 1.2, shadow: [0.9, 0.9, 1.18], aoTint: '#8a6cc0' },
  },
  frozen: {
    skyTop: '#46549c',
    skyMid: '#b98cb0',
    skyBottom: '#ffa060',
    fog: '#e09a74',
    sun: '#ffb684',
    sunIntensity: 4.2,
    ambient: '#9aaae4',
    fill: 0.72,
    bounce: '#c8c4dc',
    env: 0.48,
    elevation: 13,
    azimuth: 20,
    rays: 0.6,
    rayColor: '#ff9c5c',
    clouds: 0.28,
    haze: 0.75,
    hazeHeight: 24,
    grade: { saturation: 1.14, shadow: [0.78, 0.92, 1.2], aoTint: '#6b7fc4' },
  },
  clockwork: {
    skyTop: '#584460',
    skyMid: '#c07a58',
    skyBottom: '#ff8c2c',
    fog: '#d47a30',
    sun: '#ffaa62',
    sunIntensity: 4.5,
    ambient: '#a09cc4',
    fill: 1.05,
    bounce: '#6e5440',
    env: 0.55,
    elevation: 13,
    azimuth: 18,
    rays: 0.75,
    rayColor: '#ff8630',
    clouds: 0.24,
    haze: 0.8,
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
    grade: {
      exposure: 1.15,
      contrast: 1.06,
      vignette: 0.3,
      shadow: [0.84, 0.95, 1.14],
      high: [1.05, 1, 0.92],
    },
  },
  sakura: {
    skyTop: '#5a569c',
    skyMid: '#d98a94',
    skyBottom: '#ff9448',
    fog: '#e89060',
    sun: '#ffb47a',
    sunIntensity: 4.5,
    ambient: '#aca8e0',
    fill: 0.85,
    bounce: '#b08a7c',
    env: 0.5,
    elevation: 13,
    azimuth: -17,
    rays: 0.8,
    rayColor: '#ff9040',
    clouds: 0.2,
    haze: 0.75,
    hazeHeight: 26,
    grade: { shadow: [0.84, 0.92, 1.16], aoTint: '#8f86cc', contrast: 1.1 },
  },
  lagoon: {
    skyTop: '#4058a4',
    skyMid: '#dc9088',
    skyBottom: '#ff9c48',
    fog: '#ea985c',
    sun: '#ffb67c',
    sunIntensity: 4.5,
    ambient: '#a4b0e0',
    fill: 0.74,
    bounce: '#e6d3a0',
    env: 0.55,
    elevation: 14,
    azimuth: 18,
    rays: 0.75,
    rayColor: '#ff9848',
    clouds: 0.28,
    haze: 0.7,
    hazeHeight: 30,
    grade: { saturation: 1.2, high: [1.02, 1.0, 0.96], shadow: [0.84, 1.0, 1.1], aoTint: '#5f93b8' },
  },
  temple: {
    skyTop: '#505c9c',
    skyMid: '#cc9890',
    skyBottom: '#ff9c44',
    fog: '#e2944c',
    sun: '#ffb476',
    sunIntensity: 4.5,
    ambient: '#a4aadc',
    fill: 0.72,
    bounce: '#b9a98a',
    env: 0.48,
    elevation: 14,
    azimuth: 17,
    rays: 0.85,
    rayColor: '#ff9444',
    clouds: 0.26,
    haze: 0.8,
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
      grade: {
        saturation: 1.2,
        contrast: 1.14,
        high: [1.1, 0.98, 0.86],
        shadow: [0.76, 0.86, 1.22],
        aoTint: '#5a4f9c',
      },
    },
  },
  night: {
    keep: 0.12,
    look: {
      skyTop: '#04071a',
      skyMid: '#16204f',
      skyBottom: '#5a5590',
      fog: '#1d2c52',
      sun: '#a9c2ff',
      sunIntensity: 1.75,
      ambient: '#41588f',
      fill: 0.72,
      env: 0.8,
      // A low moon: its light comes through the trees and over the walls in beams.
      elevation: 25,
      rays: 0.95,
      rayColor: '#93b2ff',
      clouds: 0.3,
      haze: 1,
      grade: {
        exposure: 1.12,
        saturation: 1.12,
        vignette: 0.48,
        high: [0.92, 1.0, 1.12],
        shadow: [0.72, 0.86, 1.32],
        aoTint: '#2c3a80',
      },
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

/**
 * Where a world's weather is its own: laid over the mood, with `keep` in place of the mood's. The
 * lagoon's noon is clear and blue to the horizon; at the temple the light comes up off the clouds.
 */
const KIT_MOODS: Partial<Record<Kit, Partial<Record<Mood, { keep?: number; look: Partial<GoldenLook> }>>>> = {
  lagoon: {
    day: {
      keep: 0,
      look: {
        skyTop: '#1668d8',
        skyMid: '#58b4f4',
        skyBottom: '#d2f1fb',
        fog: '#c6ebf7',
        sun: '#fff2da',
        sunIntensity: 4.3,
        ambient: '#b4dcf6',
        fill: 0.66,
        elevation: 43,
        rays: 0.12,
        clouds: 0.3,
        haze: 0.3,
        grade: { high: [1.01, 1.0, 0.98], shadow: [0.9, 1.0, 1.1], saturation: 1.22, contrast: 1.08, aoTint: '#4f8fb8' },
      },
    },
    dusk: { look: { skyTop: '#2b3a86', skyMid: '#c4669a', skyBottom: '#ffa766', fog: '#e39a92', haze: 0.7 } },
    // Clear tropical nights: the moon stands over the sea, not in mist.
    // A huge moon low over the water throws its beams through the palms; all else is deep blue.
    night: {
      keep: 0,
      look: {
        skyTop: '#01040f',
        skyMid: '#040f2b',
        skyBottom: '#12305c',
        fog: '#0c2244',
        sun: '#b4ccff',
        sunIntensity: 1.7,
        ambient: '#2b4a8c',
        fill: 0.66,
        env: 0.4,
        elevation: 24,
        rays: 0.42,
        rayColor: '#a4c4ff',
        beams: 1,
        moon: { low: 0.27, size: 2, road: 1 },
        haze: 0.35,
        grade: {
          exposure: 0.92,
          saturation: 1.16,
          contrast: 1.18,
          vignette: 0.55,
          high: [0.94, 1.0, 1.1],
          shadow: [0.66, 0.84, 1.3],
          aoTint: '#1c2c66',
        },
      },
    },
  },
  temple: {
    day: {
      keep: 0.05,
      look: {
        skyTop: '#1a5ec8',
        skyMid: '#62aeee',
        skyBottom: '#dcf0fa',
        fog: '#cfe4f3',
        sunIntensity: 4.2,
        elevation: 38,
        rays: 0.12,
        clouds: 0.2,
        haze: 0.28,
        grade: { high: [1.03, 1.0, 0.96], shadow: [0.88, 0.98, 1.12], saturation: 1.22, contrast: 1.09 },
      },
    },
    dawn: { look: { skyTop: '#5b78c8', skyMid: '#d9a9cf', skyBottom: '#ffd0a8', fog: '#f4cfc4', haze: 0.8 } },
    // (A little higher than elsewhere, or the pines shade the whole summit.)
    dusk: { look: { elevation: 12, fill: 0.72, haze: 0.8, rays: 0.6 } },
    night: {
      look: { skyTop: '#050a26', skyMid: '#1c2f6a', skyBottom: '#56699f', fog: '#2a3c6c', rays: 0.35, haze: 0.4 },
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
    const own = KIT_MOODS[theme.decorKit]?.[mood];
    const keep = own?.keep ?? MOODS[mood].keep;
    const look = { ...MOODS[mood].look, ...own?.look };
    out = { ...g, ...look, grade: { ...g.grade, ...MOODS[mood].look.grade, ...own?.look.grade } };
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
  // (Brighter than white paper: mist in front of a low sun glows.)
  const warm = new THREE.Color(look.fog).multiplyScalar(1.08);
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
const DRIFT_AZ = 7;
const DRIFT_EL = 2;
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
 * Where the sun is SEEN, given where its light comes from. At golden hour it hangs lower than its
 * light, down among the trees at the end of the hole, while the shadows stay short enough to play in.
 */
export function seenSun(
  theme: Pick<Theme, 'decorKit' | 'mood'>,
  dir: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.copy(dir);
  const mood = theme.mood ?? 'golden';
  if (theme.decorKit !== 'space' && mood === 'night') {
    // The moon hangs low, in the picture, with its beams fanning out round it.
    out.y *= lookFor(theme).moon?.low ?? 0.6;
    return out.normalize();
  }
  if (theme.decorKit === 'space' || (mood !== 'golden' && mood !== 'dusk' && mood !== 'dawn')) return out;
  out.y *= 0.52;
  return out.normalize();
}

/**
 * The current direction towards the sun, shared by everything that draws its own sunlight
 * (water highlights). The renderer updates it every frame.
 */
export const liveSun = new THREE.Vector3(0.5, 0.35, 0.5).normalize();
/** Where that sun or moon is seen in the sky (see seenSun): what a road of light on water points at. */
export const liveSeen = new THREE.Vector3(0.5, 0.35, 0.5).normalize();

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
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * ${(strength * 0.4).toFixed(3)}
      * pow(max(dot(-geometryViewDir, directLight.direction), 0.0), 3.0);`,
  );
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', chunk);
}
