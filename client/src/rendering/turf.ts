import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { grassTrail } from './grassTrail';
import { worldLight } from './worldLight';

/**
 * Putting surface. Mown in broad bands across the line of play with a fainter second cut along it
 * (still easy to judge distance by), and a finish per planet. Wherever the ground tilts, soft
 * contour bands creep downhill, so a slope, mound or funnel reads at a glance.
 */

type Kit = Theme['decorKit'];

/** Seconds, driven by the course being shown. */
export const turfClock = { value: 0 };

/** Height between two contour bands on a slope (m). */
export const CONTOUR = 0.11;

/**
 * Short grass on the green, drawn with depth: each pixel follows the view ray down through a bed
 * of tapered blades and shades by how deep it hits, so the turf has tufts that shift as the camera
 * moves, with no extra geometry (the cup, pads and decals stay on top). `value` is the number of
 * steps down the bed; 0 turns it off (Low quality). Set by the renderer.
 */
export const turfGrass = { value: 0 };

/**
 * The cup on the hole being played: centre (x, y = green level, z) and radius; w = 0 for none.
 * The turf is cut away inside it so the modelled cup below shows. Set by CourseView each frame.
 */
export const turfCup = { value: new THREE.Vector4(0, 0, 0, 0) };

/** Depth of the grass bed and spacing of its blades (m). */
export const grassShape = { value: new THREE.Vector2(0.1, 0.045) };

/** `hue`: how far single blades stray between yellow- and blue-green on the grass bed. */
const FINISH: Record<Kit, { rough: number; metal: number; hue: number; glsl: string; glow?: string }> = {
  meadow: {
    hue: 1,
    rough: 0.92,
    metal: 0,
    glsl: `float blade = h21(floor(p * 26.0));
      base *= 0.92 + 0.13 * blade + 0.03 * sin((p.x + p.y) * 9.0);`,
  },
  frozen: {
    hue: 0.3,
    rough: 0.7,
    metal: 0,
    glsl: `float grain = h21(floor(p * 24.0));
      base *= 0.95 + 0.07 * grain;
      base += step(0.985, grain) * 0.16;`,
  },
  candy: {
    hue: 0.6,
    rough: 0.6,
    metal: 0,
    glsl: `vec2 cell = floor(p * 7.0);
      float dotted = (1.0 - smoothstep(0.1, 0.17, length(fract(p * 7.0) - 0.5))) * step(0.9, h21(cell));
      base *= 0.97 + 0.04 * h21(floor(p * 28.0));
      base = mix(base, 0.55 + 0.45 * cos(6.28 * (h21(cell + 3.0) + vec3(0.0, 0.33, 0.66))), dotted);`,
  },
  clockwork: {
    hue: 0.5,
    rough: 0.52,
    metal: 0.28,
    glsl: `vec2 f = fract(p);
      float seam = 1.0 - smoothstep(0.008, 0.022, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      float rivet = 1.0 - smoothstep(0.022, 0.032, length(min(f, 1.0 - f) - 0.085));
      base *= 0.94 + 0.1 * h21(floor(p * vec2(60.0, 6.0)));
      base *= 1.0 - 0.3 * seam - 0.35 * rivet;`,
  },
  space: {
    hue: 0.4,
    rough: 0.55,
    metal: 0.2,
    glsl: `base *= 0.94 + 0.08 * h21(floor(p * 22.0));`,
    glow: `vec2 gp = abs(fract(vWPos.xz) - 0.5);
      vec2 gw = fwidth(vWPos.xz) * 1.2;
      float line = max(smoothstep(0.5 - gw.x, 0.5, gp.x), smoothstep(0.5 - gw.y, 0.5, gp.y));
      totalEmissiveRadiance += vec3(0.08, 0.34, 0.6) * line * 0.5;`,
  },
  sakura: {
    hue: 0.9,
    rough: 0.92,
    metal: 0,
    glsl: `float blade = h21(floor(p * 26.0));
      base *= 0.92 + 0.13 * blade + 0.03 * sin((p.x + p.y) * 9.0);`,
  },
  lagoon: {
    hue: 1,
    rough: 0.9,
    metal: 0,
    glsl: `float blade = h21(floor(p * 26.0));
      base *= 0.93 + 0.12 * blade;`,
  },
  temple: {
    hue: 0.8,
    rough: 0.92,
    metal: 0,
    glsl: `float blade = h21(floor(p * 26.0));
      base *= 0.92 + 0.13 * blade + 0.03 * sin((p.x - p.y) * 7.0);`,
  },
};

/**
 * The course takes only part of the scene's haze, so the far end and the cup stay clear while the
 * scenery behind still fades into the distance. Real fog (the Fog Bank omen, which ends within
 * 40 m) is left at full strength: not seeing is the point of it.
 */
export function clearAir(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <fog_fragment>',
    `#ifdef USE_FOG
      #ifdef FOG_EXP2
        float haze = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float haze = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      #ifdef FOG_EXP2
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze * 0.4);
      #else
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze * (fogFar < 50.0 ? 1.0 : 0.4));
      #endif
    #endif`,
  );
}

/** The bed's average tone, used where it is too far away to draw blade by blade. */
const GRASS_MEAN = '0.89';

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** `axis` is the angle (radians, in XZ) the hole sets off in. */
export function turfMaterial(a: string, b: string, kit: Kit, axis: number): THREE.MeshStandardMaterial {
  const key = `turf:${a}:${b}:${kit}:${axis.toFixed(3)}`;
  let m = cache.get(key);
  if (m) return m;
  const F = FINISH[kit] ?? FINISH.meadow;
  m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: F.rough, metalness: F.metal });
  const uA = { value: new THREE.Color(a) },
    uB = { value: new THREE.Color(b) },
    uAxis = { value: new THREE.Vector2(Math.cos(axis), Math.sin(axis)) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uA,
      uB,
      uAxis,
      uClock: turfClock,
      uGrass: turfGrass,
      uBed: grassShape,
      uTrail: grassTrail.map,
      uTrailRect: grassTrail.rect,
      uSunSlope: worldLight.sunSlope,
      uCup: turfCup,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm; varying float vLevel;',
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);
        vLevel = vWNrm.y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm; varying float vLevel;
        uniform vec3 uA; uniform vec3 uB; uniform vec2 uAxis; uniform float uClock; uniform float uGrass; uniform vec2 uBed; uniform sampler2D uTrail; uniform vec4 uTrailRect; uniform vec2 uSunSlope; uniform vec4 uCup;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // A square wave with edges softened to the pixel size.
        float bands(float x) {
          float w = fwidth(x) * 1.5 + 1e-4;
          return smoothstep(-w, w, abs(fract(x * 0.5) - 0.5) * 2.0 - 0.5);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uCup.w > 0.0 && abs(vWPos.y - uCup.y) < 0.08 && distance(vWPos.xz, uCup.xz) < uCup.w) discard;
        vec2 p = vWPos.xz;
        float along = dot(p, uAxis), across = dot(p, vec2(-uAxis.y, uAxis.x));
        float cut = bands(along);
        vec3 base = mix(uA, uB * 0.93, cut);
        base *= 0.968 + 0.064 * bands(across);
        ${F.glsl}
        // Slopes: contour bands that drift towards the low side.
        float tilt = smoothstep(0.0012, 0.012, 1.0 - vLevel) * step(0.3, vLevel);
        float h = vWPos.y / ${CONTOUR.toFixed(3)} + uClock * 0.45;
        float t = fract(h);
        float ridge = smoothstep(0.0, 0.55, t) * (1.0 - smoothstep(0.72, 1.0, t));
        ridge *= 1.0 - smoothstep(0.25, 0.6, fwidth(h));
        base *= 1.0 + tilt * (ridge * 0.34 - 0.1);
        // Grass bed: follow the view ray down through two interleaved grids of blades, cell by
        // cell, and colour the first blade it meets. Like real fairway turf the blades are dense
        // and matted (each leans its own way, plus the mowing stripe's lean), solid (lit on the
        // side facing the sun, dark only deep down) and vary between yellow- and blue-green.
        // Where blades would be under a few pixels wide it settles to the bed's average tone, so
        // the far green doesn't shimmer.
        vec3 bed = vec3(${GRASS_MEAN});
        // Where a ball has rolled (or sits), the blades are pressed down the way it went.
        float press = 0.0;
        vec2 pressDir = vec2(0.0);
        if (uTrailRect.z > 0.0) {
          vec2 tuv = (vWPos.xz - uTrailRect.xy) * uTrailRect.zw;
          vec4 tr = texture2D(uTrail, clamp(tuv, 0.0, 1.0));
          if (tr.r > 0.01) {
            press = tr.r * (1.0 - smoothstep(0.08, 0.2, abs(tr.a / tr.r - vWPos.y)));
            pressDir = tr.gb / tr.r;
          }
        }
        if (uGrass > 0.5) {
          // Soft patches of thicker and thinner grass, a hand or two across: they hold up at any
          // distance, where single blades can't.
          vec2 pc = p * 3.2, pi = floor(pc), pf = fract(pc);
          pf = pf * pf * (3.0 - 2.0 * pf);
          float patchy = mix(mix(h21(pi), h21(pi + vec2(1.0, 0.0)), pf.x),
            mix(h21(pi + vec2(0.0, 1.0)), h21(pi + 1.0), pf.x), pf.y);
          base *= 0.95 + 0.1 * patchy;
          vec2 foot = fwidth(vWPos.xz) / uBed.y;
          float detail = 1.0 - smoothstep(0.1, 0.34, max(foot.x, foot.y));
          if (detail > 0.001) {
            vec3 V = normalize(vWPos - cameraPosition);
            float run = uBed.x / max(0.3, -dot(V, normalize(vWNrm)));
            vec2 D = V.xz * run / uBed.y;
            vec2 lean = uAxis * (cut * 2.0 - 1.0) * 0.08 * (1.0 - press) + pressDir * press * 0.2;
            vec2 sunH = normalize(uSunSlope + vec2(1e-4, 0.0));
            vec2 inv = 1.0 / max(abs(D), vec2(1e-4));
            vec2 dir = vec2(D.x < 0.0 ? -1.0 : 1.0, D.y < 0.0 ? -1.0 : 1.0);
            float best = 2.0, tone = 0.5, side = 0.0;
            for (int g = 0; g < 2; g++) {
              vec2 o = vWPos.xz / uBed.y + float(g) * vec2(0.5, 0.37);
              vec2 cell = floor(o);
              vec2 next = mix(o - cell, cell + 1.0 - o, step(0.0, D)) * inv;
              float s0 = 0.0;
              for (int i = 0; i < 10; i++) {
                if (float(i) >= uGrass || s0 > 1.0 || s0 > best) break;
                float h = h21(cell + float(g) * 31.7);
                vec4 hv = fract(h * vec4(13.7, 71.3, 39.1, 3.7));
                vec2 hw = fract(h * vec2(5.3, 9.1));
                float t = (0.55 + 0.45 * hv.z) * (1.0 - 0.75 * press);
                float r = 0.22 + 0.08 * hw.x;
                vec2 bl = (fract(h * vec2(17.9, 29.3)) * 2.0 - 1.0) * 0.11 * (1.0 - press) + lean;
                vec2 c = cell + 0.5 + max(0.0, 0.5 - r - length(bl)) * (hv.xy * 2.0 - 1.0);
                // Each blade is a thin cone, tip at depth s0 = 1 - t, widening to r at the soil.
                // Where the ray is relative to its leaning axis at depth s: a + b s. It is inside
                // the blade where |a + b s| <= k (s - s0), k = r / t: a quadratic in s.
                vec2 a = o - c - bl, b = D + bl;
                float k2 = (r * r) / (t * t), s0b = 1.0 - t;
                float qa = dot(b, b) - k2, qb = dot(a, b) + k2 * s0b, qc = dot(a, a) - k2 * s0b * s0b;
                float disc = qb * qb - qa * qc;
                if (disc > 0.0 && abs(qa) > 1e-5) {
                  float q = sqrt(disc);
                  float x1 = (-qb - q) / qa, x2 = (-qb + q) / qa;
                  float sk = qa > 0.0 ? min(x1, x2) : max(x1, x2);
                  if (sk >= max(s0b, 0.0) && sk <= 1.0 && sk < best) {
                    best = sk;
                    tone = hv.w;
                    // The blade's side facing the sun is lit.
                    side = dot(normalize(a + b * sk + 1e-5), sunH);
                    break;
                  }
                }
                if (next.x < next.y) { s0 = next.x; next.x += inv.x; cell.x += dir.x; }
                else { s0 = next.y; next.y += inv.y; cell.y += dir.y; }
              }
            }
            vec3 blade = vec3(0.5);
            if (best < 1.5) {
              float level = 1.0 - best;
              vec3 hue = mix(vec3(1.0 + 0.09 * ${F.hue.toFixed(2)}, 1.0 + 0.05 * ${F.hue.toFixed(2)}, 1.0 - 0.2 * ${F.hue.toFixed(2)}),
                vec3(1.0 - 0.1 * ${F.hue.toFixed(2)}, 1.0, 1.0 + 0.05 * ${F.hue.toFixed(2)}), tone);
              blade = hue * mix(0.64, 1.04, smoothstep(0.0, 0.5, level)) * (0.88 + 0.24 * side);
              // Golden hour: the sunny side of a blade warms to gold, the shaded side cools a
              // little, and looking into the low sun the upper blades glow.
              blade *= mix(vec3(0.95, 0.99, 1.05), vec3(1.09, 1.01, 0.84), side * 0.5 + 0.5);
              float into = max(0.0, dot(normalize(V.xz + vec2(1e-4, 0.0)), sunH));
              blade *= 1.0 + into * into * smoothstep(0.45, 1.0, level) * vec3(0.32, 0.22, 0.04);
            }
            bed = mix(bed, blade, detail);
          }
        }
        // Pressed blades lie along the roll: lighter where they lean away from the camera, darker
        // where they lean towards it, like a track across a dewy green.
        vec2 look = normalize(vWPos.xz - cameraPosition.xz + 1e-4);
        bed *= 1.0 + press * (0.1 + 0.3 * dot(pressDir, look));
        base *= bed / ${GRASS_MEAN};
        diffuseColor.rgb *= pow(base, vec3(1.12));`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${F.glow ?? ''}`);
    clearAir(shader);
  };
  m.customProgramCacheKey = () => `turf-${kit}`;
  cache.set(key, m);
  return m;
}
