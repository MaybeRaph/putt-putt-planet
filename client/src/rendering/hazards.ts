import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { grassTrail } from './grassTrail';
import { clearAir, turfClock } from './turf';
import { worldLight } from './worldLight';

/**
 * Sand bunkers and sticky traps, drawn as shaped surfaces instead of flat printed rectangles.
 *
 * Both are a plane over the hazard's rectangle, shaded from a small height field worked out per
 * pixel (no extra geometry): the outline is a rounded box with a ragged, hand-cut edge, and the
 * height field tilts the lighting normal, so the low golden sun picks out every ridge.
 *
 *  - Sand: dished towards the middle with a darker damp lip, raked in wavy rows across the line of
 *    play, fine grain on top. A rolling ball ploughs a groove (the grass trail map), which fills
 *    back in as the trail fades.
 *  - Sticky (caramel on Candy Canyon, bubblegum elsewhere): a glossy puddle that swells up from
 *    its edge, swirled light and dark, with slow bubbles that rise, swell and pop.
 */

type Kit = Theme['decorKit'];

/** Sand colour per planet: golden sand, snow-dusted sand, sugar, brass filings, moon dust. */
const SAND: Record<Kit, [string, string]> = {
  meadow: ['#dfbf80', '#a9844c'],
  frozen: ['#ddd6c6', '#a79f8e'],
  candy: ['#f2bfcd', '#c98396'],
  clockwork: ['#d8b77c', '#a07c45'],
  space: ['#bdb7cc', '#857e98'],
  sakura: ['#e6dccb', '#b3a68f'],
  lagoon: ['#f3dfae', '#c9a56c'],
  temple: ['#e8dcc0', '#b7a37c'],
};

const COMMON = /* glsl */ `
  varying vec3 vWPos; varying vec2 vLocal; varying vec3 vAxX; varying vec3 vAxY;
  uniform vec2 uHalf; uniform float uEdge; uniform vec3 uCol; uniform vec3 uDeep; uniform float uClock;
  uniform sampler2D uTrail; uniform vec4 uTrailRect; uniform vec2 uSunSlope;
  float hz21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hz21(i), hz21(i + vec2(1.0, 0.0)), f.x), mix(hz21(i + vec2(0.0, 1.0)), hz21(i + 1.0), f.x), f.y);
  }
  // Signed distance to the hazard's outline (negative inside), in metres, ragged by a little noise.
  float outline(vec2 q) {
    if (uEdge < 0.5) return -10.0;
    float rad = min(0.35, min(uHalf.x, uHalf.y) * 0.45);
    vec2 d = abs(q) - uHalf + rad;
    float box = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - rad;
    float fringe = vnoise(vWPos.xz * 70.0) * (1.0 - smoothstep(0.4, 1.0, fwidth(vWPos.x * 70.0)));
    return box + 0.04 + 0.07 * vnoise(vWPos.xz * 2.3) + 0.025 * vnoise(vWPos.xz * 9.0) + 0.022 * fringe;
  }
  // World-space XZ gradient of the outline distance (from its local gradient).
  vec2 outlineGrad(vec2 q) {
    float e = 0.01;
    vec2 g = vec2(outline(q + vec2(e, 0.0)) - outline(q - vec2(e, 0.0)), outline(q + vec2(0.0, e)) - outline(q - vec2(0.0, e))) / (2.0 * e);
    return (vAxX * g.x + vAxY * g.y).xz;
  }
`;

const VERT_DECL = 'varying vec3 vWPos; varying vec2 vLocal; varying vec3 vAxX; varying vec3 vAxY;';
const VERT_BODY = `
  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vLocal = position.xy;
  vAxX = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  vAxY = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
  if (uEdge < 0.5) { vLocal = vWPos.xz; vAxX = vec3(1.0, 0.0, 0.0); vAxY = vec3(0.0, 0.0, 1.0); }`;

/** How deep a rolling ball's track presses in: trail press at this spot (0..1). */
const TRAIL = /* glsl */ `
  float trailAt(vec2 xz) {
    if (uTrailRect.z <= 0.0) return 0.0;
    vec4 tr = texture2D(uTrail, clamp((xz - uTrailRect.xy) * uTrailRect.zw, 0.0, 1.0));
    return tr.r > 0.01 ? tr.r * (1.0 - smoothstep(0.1, 0.25, abs(tr.a / tr.r - vWPos.y))) : 0.0;
  }
`;

const SAND_BODY = /* glsl */ `
  vec2 q = vLocal;
  float d = outline(q);
  if (d > 0.0) discard;
  vec2 gD = outlineGrad(q);
  // Bowl: the sand drops away just inside the lip and lies flat in the middle.
  float inner = -d;
  float bowlSlope = 0.14 * (1.0 - smoothstep(0.0, 0.6, inner)) * step(0.5, uEdge);
  // Rake rows across the line of play, gently wavy, smoothed out near the lip.
  vec2 along = normalize(vAxX.xz);
  vec2 xz = vWPos.xz;
  float u = dot(xz, vec2(-along.y, along.x)) + 0.06 * sin(dot(xz, along) * 2.3) + 0.04 * vnoise(xz * 1.7);
  float rows = u / 0.055;
  float fw = fwidth(rows);
  float rakeAmt = smoothstep(0.1, 0.26, inner + (1.0 - uEdge)) * (1.0 - smoothstep(0.25, 0.6, fw));
  rakeAmt *= 0.55 + 0.45 * vnoise(vec2(floor(rows) * 3.7, dot(xz, along) * 1.4));
  float rakeSlope = 0.13 * cos(rows * 6.2832) * rakeAmt;
  // Ball tracks plough a groove: slope from the trail's neighbours.
  float e = 0.05;
  float pr = trailAt(xz);
  vec2 gT = vec2(trailAt(xz + vec2(e, 0.0)) - trailAt(xz - vec2(e, 0.0)), trailAt(xz + vec2(0.0, e)) - trailAt(xz - vec2(0.0, e))) / (2.0 * e);
  vec2 across = vec2(-along.y, along.x);
  vec2 slope = gD * bowlSlope + across * rakeSlope - gT * 0.035;
  sandN = normalize(vec3(-slope.x, 1.0, -slope.y));
  // Colour: grain, soft drifts, darker damp sand under the lip and in fresh grooves.
  float grain = hz21(floor(xz * 140.0));
  float grainAmt = 1.0 - smoothstep(0.3, 1.0, fwidth(xz.x * 140.0));
  vec3 col = uCol * (0.94 + 0.1 * vnoise(xz * 2.2));
  col *= 1.0 + (grain - 0.5) * 0.16 * grainAmt;
  col = mix(col, uDeep, (1.0 - smoothstep(0.0, 0.12, inner)) * 0.55 * uEdge);
  // The cut edge of the turf: a thin dark band of soil, and the lip on the sun's side throws a
  // soft shadow over the sand below it.
  vec2 sunH = normalize(uSunSlope + vec2(1e-4, 0.0));
  float lipShade = (1.0 - smoothstep(0.02, 0.2, inner)) * smoothstep(-0.2, 0.7, dot(normalize(gD + 1e-5), sunH));
  col *= 1.0 - lipShade * 0.4 * uEdge;
  // On the far side the cut face of the turf shows: a band of earth, so the sand reads as sunk.
  vec2 viewXZ = normalize(vWPos.xz - cameraPosition.xz + 1e-4);
  float face = smoothstep(0.1, 0.6, dot(normalize(gD + 1e-5), viewXZ));
  float band = 0.012 + 0.04 * face;
  col = mix(col, vec3(0.3, 0.21, 0.12) * (0.8 + 0.4 * face), (1.0 - smoothstep(band * 0.7, band, inner)) * 0.9 * uEdge);
  col = mix(col, uDeep, pr * 0.35);
  // Raked rows: crest a touch lighter, trough a touch darker even where the sun is flat on them.
  col *= 1.0 + 0.05 * sin(rows * 6.2832) * rakeAmt;
  diffuseColor.rgb = col;
`;

const STICKY_BODY = /* glsl */ `
  vec2 q = vLocal;
  float d = outline(q);
  if (d > 0.0) discard;
  vec2 gD = outlineGrad(q);
  float inner = -d;
  vec2 xz = vWPos.xz;
  // The puddle swells up from its edge (a rounded lip), then lies level.
  float lipSlope = -0.9 * (1.0 - smoothstep(0.0, 0.14, inner)) * uEdge;
  vec2 slope = gD * lipSlope;
  // Bubbles: one per cell, each on its own slow cycle of rise, swell and pop.
  vec2 bc = xz / 0.32;
  vec2 cell = floor(bc - 0.5);
  float bub = 0.0, popRing = 0.0;
  for (int j = 0; j < 4; j++) {
    vec2 cc = cell + vec2(float(j % 2), float(j / 2));
    float h = hz21(cc * 1.7 + 4.1);
    vec2 ctr = cc + 0.2 + 0.6 * fract(h * vec2(13.1, 7.7));
    float life = fract(uClock * (0.12 + 0.1 * fract(h * 31.0)) + h);
    float on = step(0.9, fract(h * 53.0));
    float rb = (0.03 + 0.04 * fract(h * 17.0)) * smoothstep(0.0, 0.85, life) * on;
    vec2 off = (bc - ctr) * 0.32;
    float r = length(off);
    if (life < 0.92 && r < rb) {
      float z = sqrt(max(rb * rb - r * r, 0.0));
      slope += off / max(z, 0.015) * 0.5 * on;
      bub = max(bub, on * (1.0 - r / rb));
    }
    // A ring left for a moment after the pop.
    float pt = (life - 0.92) / 0.08;
    if (life >= 0.92 && on > 0.5) popRing = max(popRing, (1.0 - pt) * (1.0 - smoothstep(0.0, 0.012, abs(r - rb * (1.0 + pt * 0.6)))));
  }
  // Slow folds in the syrup, like poured caramel: soft ripples the gloss runs along.
  vec2 wq = xz * 1.1 + 1.6 * vec2(vnoise(xz * 0.6 + uClock * 0.02), vnoise(xz * 0.6 + 7.0));
  float fold = sin((wq.x + wq.y) * 5.0 + 3.0 * vnoise(wq * 1.5));
  float fe = 0.03;
  vec2 wq2 = wq + vec2(fe, 0.0), wq3 = wq + vec2(0.0, fe);
  float fx = sin((wq2.x + wq2.y) * 5.0 + 3.0 * vnoise(wq2 * 1.5)) - fold;
  float fy = sin((wq3.x + wq3.y) * 5.0 + 3.0 * vnoise(wq3 * 1.5)) - fold;
  slope += vec2(fx, fy) / fe * 0.012;
  slope *= smoothstep(0.03, 0.12, inner + (1.0 - uEdge));
  sandN = normalize(vec3(-slope.x, 1.0, -slope.y));
  // Swirled colour: slow folds of light and dark syrup, darker where it pools by the lip.
  float sw = vnoise(xz * 1.3 + vec2(uClock * 0.03, 0.0) + 2.0 * vec2(vnoise(xz * 0.7), vnoise(xz * 0.7 + 5.0)));
  vec3 col = mix(uDeep, uCol, smoothstep(0.15, 0.9, sw));
  col = mix(col, uCol * 1.12, smoothstep(0.6, 1.0, fold) * 0.35);
  col = mix(col, uDeep * 0.8, (1.0 - smoothstep(0.0, 0.1, inner)) * 0.5 * uEdge);
  col = mix(col, uCol * 1.1, bub * 0.2);
  col *= 1.0 - popRing * 0.12;
  diffuseColor.rgb = col;
`;

function hazardShader(
  m: THREE.MeshStandardMaterial,
  body: string,
  uniforms: Record<string, THREE.IUniform>,
  key: string,
  extra = '',
): void {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uClock: turfClock,
      uTrail: grassTrail.map,
      uTrailRect: grassTrail.rect,
      uSunSlope: worldLight.sunSlope,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}\nuniform float uEdge;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${TRAIL}\n${extra}\nuniform float uFrost;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\nvec3 sandN = vec3(0.0, 1.0, 0.0);\nfloat icyFrost = 0.0;\n${body}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(sandN, 0.0)).xyz);`,
      );
    clearAir(shader);
  };
  m.customProgramCacheKey = () => key;
}

/**
 * A sand bunker. `size` is the zone's width and depth (m); pass `null` for a whole floor of sand,
 * which has no edge and is raked along world X.
 */
export function sandMaterial(kit: Kit, size: [number, number] | null): THREE.MeshStandardMaterial {
  const [a, b] = SAND[kit] ?? SAND.meadow;
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  hazardShader(
    m,
    SAND_BODY,
    {
      uHalf: { value: new THREE.Vector2(...(size ?? [1, 1])).multiplyScalar(0.5) },
      uEdge: { value: size ? 1 : 0 },
      uCol: { value: new THREE.Color(a) },
      uDeep: { value: new THREE.Color(b) },
    },
    'hazard-sand',
  );
  return m;
}

/** A sticky puddle: caramel on Candy Canyon, bubblegum anywhere else. */
export function stickyMaterial(kit: Kit, size: [number, number] | null): THREE.MeshPhysicalMaterial {
  const caramel = kit === 'candy';
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.32,
    metalness: 0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  hazardShader(
    m,
    STICKY_BODY,
    {
      uHalf: { value: new THREE.Vector2(...(size ?? [1, 1])).multiplyScalar(0.5) },
      uEdge: { value: size ? 1 : 0 },
      uCol: { value: new THREE.Color(caramel ? '#e8963a' : '#ff9cc8') },
      uDeep: { value: new THREE.Color(caramel ? '#8a3c0c' : '#d9558f') },
    },
    'hazard-sticky',
  );
  return m;
}

const ICE_BODY = /* glsl */ `
  vec2 q = vLocal;
  float d = outline(q);
  if (d > 0.0) discard;
  float inner = -d;
  vec2 xz = vWPos.xz;
  vec3 V = normalize(vWPos - cameraPosition);
  // Looking into the ice: a point at depth k below the surface shows up shifted along the view.
  vec2 into = V.xz / max(0.25, -V.y);
  // Deep fractures (two layers of cells) and trapped air, drawn at their depth so they slide
  // under the surface as the camera moves.
  float fw1 = fwidth(xz.x) * 1.6;
  vec2 v1 = voronoiEdge((xz + into * 0.05) * 1.6);
  vec2 v2 = voronoiEdge((xz + into * 0.16) * 0.85 + 11.0);
  // Only some borders crack, in runs: a fracture wanders across, it isn't a tiled grid.
  float run1 = smoothstep(0.6, 0.78, vnoise((xz + into * 0.05) * 0.8 + 3.0));
  float run2 = smoothstep(0.4, 0.7, vnoise((xz + into * 0.16) * 0.5 + 8.0));
  float crack1 = (1.0 - smoothstep(0.0, 0.01 + fw1 * 1.5, v1.x)) * step(0.3, v1.y) * run1;
  // A fracture is a plane in the ice: a bright core with a soft feathered sheen either side.
  float halo1 = (1.0 - smoothstep(0.0, 0.09, v1.x)) * step(0.3, v1.y) * run1;
  float crack2 = (1.0 - smoothstep(0.0, 0.06 + fw1, v2.x)) * run2;
  vec2 bp = (xz + into * 0.09) / 0.11;
  vec2 bc = floor(bp);
  float bh = hz21(bc + 7.3);
  float bubble = step(0.9, bh) * smoothstep(0.5, 0.65, vnoise(bc * 0.18)) * (1.0 - smoothstep(0.08, 0.13 + fwidth(bp.x), length(fract(bp) - 0.3 - 0.4 * fract(bh * vec2(17.0, 31.0)))));
  // Clouded patches deep down, clearer near the top.
  float murk = vnoise((xz + into * 0.2) * 0.9);
  float murk2 = vnoise((xz + into * 0.3) * 0.35 + 5.0);
  vec3 col = mix(uDeep, uCol, smoothstep(0.1, 0.9, 0.25 + 0.5 * murk + 0.35 * (murk2 - 0.5)));
  col = mix(col, vec3(0.78, 0.9, 0.98), halo1 * 0.22);
  col = mix(col, vec3(0.86, 0.95, 1.0), crack2 * 0.18 + crack1 * 0.5);
  col = mix(col, vec3(0.95, 0.99, 1.0), bubble * 0.6);
  // Skate scratches on the surface: faint pale lines in two directions, in patches.
  float sc = 0.0;
  for (int k = 0; k < 2; k++) {
    vec2 dir = k == 0 ? vec2(0.83, 0.56) : vec2(-0.37, 0.93);
    float lx = dot(xz, dir) * 9.0 + 2.5 * vnoise(xz * 0.7 + float(k) * 4.0);
    float lw = fwidth(lx) + 0.02;
    sc = max(sc, (1.0 - smoothstep(0.0, lw * 1.5, abs(fract(lx) - 0.5) - 0.47)) * smoothstep(0.62, 0.8, vnoise(xz * 1.2 + float(k) * 9.0)));
  }
  col = mix(col, vec3(0.9, 0.96, 1.0), sc * 0.25);
  // Frost: soft white patches (more on frost and rime), and packed snow along a patch's edge.
  float fr = smoothstep(1.0 - uFrost, 1.0, vnoise(xz * 1.4) * 0.7 + vnoise(xz * 6.0) * 0.3);
  fr = max(fr, (1.0 - smoothstep(0.02, 0.16, inner)) * uEdge);
  col = mix(col, vec3(0.9, 0.94, 0.97), fr * 0.75);
  // A gentle swell in the surface so reflections waver.
  vec2 g = vec2(vnoise(xz * 0.8 + vec2(0.05, 0.0)) - vnoise(xz * 0.8 - vec2(0.05, 0.0)), vnoise(xz * 0.8 + vec2(0.0, 0.05)) - vnoise(xz * 0.8 - vec2(0.0, 0.05))) * 0.15;
  sandN = normalize(vec3(-g.x, 1.0, -g.y));
  diffuseColor.rgb = col;
  icyFrost = fr;
`;

const VORONOI = /* glsl */ `
  // Distance to the nearest cell border (x) and a random value for the nearest cell (y).
  vec2 voronoiEdge(vec2 p) {
    vec2 n = floor(p), f = fract(p);
    vec2 mr = vec2(0.0), mg = vec2(0.0);
    float md = 8.0;
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 gg = vec2(float(i), float(j));
        vec2 o = vec2(hz21(n + gg), hz21(n + gg + 19.1));
        vec2 r = gg + o - f;
        float dd = dot(r, r);
        if (dd < md) { md = dd; mr = r; mg = gg; }
      }
    md = 8.0;
    for (int j = -2; j <= 2; j++)
      for (int i = -2; i <= 2; i++) {
        vec2 gg = mg + vec2(float(i), float(j));
        vec2 o = vec2(hz21(n + gg), hz21(n + gg + 19.1));
        vec2 r = gg + o - f;
        if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    return vec2(md, hz21(n + mg + 3.3));
  }
`;

/**
 * Ice: clear, deep and glossy. Cracks and trapped bubbles sit at depth and slide under the
 * surface as the camera moves; skate scratches and frost lie on top. `frost` (0..1) is how much
 * of it is frosted over (frost and rime floors more than clear ice).
 */
export function iceMaterial(
  size: [number, number] | null,
  base: string,
  frost: number,
): THREE.MeshPhysicalMaterial {
  const c = new THREE.Color(base);
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  hazardShader(
    m,
    ICE_BODY,
    {
      uHalf: { value: new THREE.Vector2(...(size ?? [1, 1])).multiplyScalar(0.5) },
      uEdge: { value: size ? 1 : 0 },
      uCol: { value: c.clone().multiplyScalar(1.02) },
      uDeep: { value: c.clone().lerp(new THREE.Color('#0f4a73'), 0.7) },
      uFrost: { value: frost },
    },
    'hazard-ice',
    VORONOI,
  );
  // Frosted patches are matt; clear ice is glassy.
  const own = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    own.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, icyFrost);',
    );
  };
  return m;
}
