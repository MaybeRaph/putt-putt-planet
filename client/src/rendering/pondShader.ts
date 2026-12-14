import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { lookFor } from './lighting';
import { clearAir } from './turf';
import { MAX_RINGS, waterShared } from './waterFx';
import { CAUSTICS_GLSL, NOISE_GLSL, SCENE_WORLD_GLSL, WAVES_GLSL } from './waterGlsl';
import { SCENE_COPY_GLSL } from './scenePass';

/**
 * The pond shader (v2.0). A pond is a surface quad cut to the zones' shape (see water.ts); this
 * draws what lies under it by itself, so it needs no pond bed geometry (and no hole in the
 * terrain): a sloping bed of pebbles, sand and weed found by following the refracted ray down,
 * lit by moving caustics and the sun through the shadow map and the clouds; koi swimming under it;
 * then the surface on top: layered ripples, splash rings, the sky and (on the top tiers) a real
 * mirror image, sun glitter, and thin foam along the shore and round whatever stands in the water.
 *
 * Anything the scene copy shows below the surface (reeds, piers) is taken from the copy and
 * refracted; the terrain under the pond is not, because the pond's own bed replaces it.
 */

type Kit = Theme['decorKit'];

export const MAX_FISH = 8;

const KITS: Kit[] = ['meadow', 'candy', 'frozen', 'clockwork', 'space', 'sakura', 'lagoon', 'temple'];

export interface PondStyle {
  /** Colour of clear shallow water, of the depths, and the light each metre absorbs (red, green, blue). */
  tint: string;
  deep: string;
  absorb: [number, number, number];
  /** Bed: two stones, the sand between them, and the moss in the deeper parts. */
  bedA: string;
  bedB: string;
  bedC: string;
  moss: string;
  /** Pebble size (m) and the deepest the bed goes (m). */
  peb: number;
  depth: number;
  /** Strength of the fine ripples and swells, and how fast time runs (thick liquids are slow). */
  ripple: number;
  swell: number;
  slow: number;
  /** How much of the sky the surface gives back at a grazing angle, and sun glitter. */
  reflect: number;
  glint: number;
  foam: string;
}

const hsl = (hex: string, h: number, s: number, l: number): string =>
  `#${new THREE.Color(hex).offsetHSL(h, s, l).getHexString()}`;

/** Per-world look; the colours follow the course's own `theme.water`. */
export function styleFor(kit: Kit, water: string): PondStyle {
  const base = {
    tint: hsl(water, 0, 0.05, 0.14),
    deep: hsl(water, 0, 0.1, -0.22),
    absorb: [1.7, 0.55, 0.4] as [number, number, number],
    bedA: '#8a7f6a',
    bedB: '#b4a78c',
    bedC: '#c7b88e',
    moss: '#3d5a2c',
    peb: 0.26,
    depth: 1.0,
    ripple: 1,
    swell: 1,
    slow: 1,
    reflect: 1,
    glint: 1,
    foam: '#f4fbff',
  };
  switch (kit) {
    case 'sakura':
      // Koi pond: clear, a little green, with a dark silty bed.
      return { ...base, tint: hsl(water, 0.01, 0.05, 0.16), deep: hsl(water, 0.0, 0.0, -0.27), bedA: '#5d5851', bedB: '#8f867a', bedC: '#7b6d58', moss: '#33502a', depth: 1.15, absorb: [1.5, 0.5, 0.42] };
    case 'temple':
      return { ...base, bedA: '#b5ae9b', bedB: '#d9d1bc', bedC: '#e2d8be', moss: '#5a7a46', absorb: [1.4, 0.42, 0.32] };
    case 'lagoon':
      return { ...base, tint: '#8cf3e4', deep: hsl(water, 0, 0.0, -0.12), bedA: '#cdbb92', bedB: '#e3d2a8', bedC: '#f4e7c4', moss: '#2f8a55', absorb: [0.95, 0.2, 0.17], peb: 0.4, depth: 1.1 };
    case 'frozen':
      return { ...base, tint: hsl(water, 0, 0.0, 0.12), deep: hsl(water, 0.0, 0.0, -0.3), absorb: [2.4, 0.95, 0.45], bedA: '#34425e', bedB: '#56688a', bedC: '#6f84a8', moss: '#2a4a5a', depth: 0.8, swell: 0.7, slow: 0.7, foam: '#ffffff' };
    case 'candy':
      // Grape soda: thick, glossy and slow, with bubbles.
      return { ...base, tint: hsl(water, 0, 0.0, 0.1), deep: hsl(water, 0, 0.05, -0.12), absorb: [1.6, 3.6, 0.8], bedA: '#b682ee', bedB: '#d8aaf5', bedC: '#f0d0fa', moss: '#a05ad8', depth: 0.7, ripple: 0.45, swell: 0.7, slow: 0.55, glint: 1.4, foam: '#fff4fb' };
    case 'clockwork':
      // Coolant oil: nearly black, with a rainbow sheen.
      return { ...base, tint: '#1d3a46', deep: '#04080a', absorb: [3.6, 3.2, 3.0], bedA: '#2a2420', bedB: '#3a322a', bedC: '#4a3d30', moss: '#2a2420', depth: 0.7, ripple: 0.6, swell: 0.8, slow: 0.6, reflect: 1.35, foam: '#ffe9c4' };
    case 'space':
      // Plasma: dark glass with a slow glow swirling in it.
      return { ...base, tint: '#2b1a7a', deep: '#06001c', absorb: [3, 3, 3], bedA: '#1a1040', bedB: '#2a1860', bedC: '#3a2880', moss: '#1a1040', depth: 0.8, ripple: 0.4, swell: 0.6, slow: 0.5, reflect: 0.8, foam: '#bfeaff' };
    case 'meadow':
    default:
      return base;
  }
}

export interface PondUniformsIn {
  shape: Record<string, THREE.IUniform>;
  theme: Theme;
  /** Level of the water surface, of the terrain under the pond, and how deep the bed goes (m). */
  surfaceY: number;
  groundY: number;
  depth: number;
  fish: number;
}

const VERT = /* glsl */ `
#include <fog_pars_vertex>
varying vec3 vW;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

function fragment(sdf: string, edge: number): string {
  return /* glsl */ `
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <shadowmap_pars_fragment>
${sdf}
${SCENE_COPY_GLSL}
${SCENE_WORLD_GLSL}
${NOISE_GLSL}
${WAVES_GLSL}
${CAUSTICS_GLSL}
#if NUM_DIR_LIGHT_SHADOWS > 0
  uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
#endif
uniform float uTime;
uniform vec3 uSunDir; uniform vec3 uSunRad; uniform vec3 uSunGlow; uniform vec3 uAmb;
uniform vec3 uSkyTop; uniform vec3 uSkyMid; uniform vec3 uSkyHor;
uniform vec3 uTint; uniform vec3 uDeep; uniform vec3 uAbsorb;
uniform vec3 uBedA; uniform vec3 uBedB; uniform vec3 uBedC; uniform vec3 uMoss; uniform vec3 uFoam;
uniform float uSurf; uniform float uGround; uniform float uDmax; uniform float uPeb;
uniform float uRippleAmt; uniform float uSwellAmt; uniform float uSlow; uniform float uReflect; uniform float uGlint;
uniform float uFogMax; uniform float uTier;
uniform vec4 uRing[${MAX_RINGS}];
uniform sampler2D uMirror; uniform float uMirrorOn; uniform mat4 uMirrorMat; uniform float uMirrorLevel;
uniform float uWorldOn; uniform sampler2D uCloud; uniform float uCloudAmt; uniform vec2 uCloudOff;
uniform float uCloudScale; uniform vec2 uSunSlope;
uniform vec4 uFish[${MAX_FISH}]; uniform vec4 uFishB[${MAX_FISH}]; uniform int uFishN;
varying vec3 vW;

float shadowAt(vec3 w){
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    vec4 c = directionalShadowMatrix[ 0 ] * vec4(w, 1.0);
    return getShadow(directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity,
      directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, c);
  #else
    return 1.0;
  #endif
}
// Sunlight let through the drifting clouds (the same lookup as the rest of the world).
float cloudThrough(vec3 w){
  if (uWorldOn < 0.5) return 1.0;
  vec2 p = (w.xz - uSunSlope * w.y) * uCloudScale + uCloudOff;
  return 1.0 - uCloudAmt * smoothstep(0.5, 0.66, texture2D(uCloud, p).r);
}
vec3 skyAt(vec3 r){
  float y = max(r.y, 0.0);
  vec3 c = mix(uSkyHor, uSkyMid, smoothstep(0.0, 0.22, y));
  c = mix(c, uSkyTop, smoothstep(0.15, 0.85, y));
  float s = max(dot(r, uSunDir), 0.0);
  return c + uSunGlow * (pow(s, 6.0) * 0.18 + pow(s, 48.0) * 0.45);
}

// Rings from splashes: slope of the surface, and a little foam where the front is fresh.
vec2 ringSlope(vec2 p, out float foam){
  vec2 g = vec2(0.0); foam = 0.0;
  for (int i = 0; i < ${MAX_RINGS}; i++) {
    vec4 r = uRing[i];
    float age = uTime - r.z;
    if (age < 0.0 || age > 6.0 || r.w <= 0.0) continue;
    vec2 d = p - r.xy;
    float L = length(d) + 1e-4;
    float x = L - age * 1.6;
    float w = 0.2 + age * 0.1;
    float env = exp(-x * x / (w * w));
    float fade = exp(-age * 0.5) * smoothstep(0.0, 0.12, age);
    float amp = r.w * 0.06 / (0.4 + L) * fade;
    float k = 12.0 / (1.0 + age * 0.3);
    g += amp * env * (-k * sin(k * x) - 2.0 * x / (w * w) * cos(k * x)) * (d / L) * 0.45;
    foam += env * r.w * exp(-age * 1.1) * smoothstep(0.0, 0.08, age) / (0.7 + L);
  }
  return g;
}

// ---- The bed. Depth under the surface (m) at a point: shallow at the shore, deepest in the middle.
float bedDepth(float shore){
  return 0.05 + uDmax * pow(smoothstep(0.0, uDmax * 1.5 + 0.5, shore), 0.8);
}

// A koi from above, in its own frame (x along the body, head at +x): coverage and its colours.
float koi(vec2 q, float len, float ph, float seed, out vec3 col){
  float s = q.x / len;
  float sway = sin(ph - s * 5.5) * (0.33 - s * 0.45) * 0.1;
  float v = q.y / len - sway;
  float bw = 0.15 * pow(clamp(1.0 - pow(abs((s - 0.05) / 0.52), 2.2), 0.0, 1.0), 0.55);
  float body = smoothstep(bw + 0.014, bw - 0.014, abs(v)) * step(-0.5, s) * step(s, 0.52);
  float ts = clamp((-0.42 - s) / 0.38, -1.0, 2.0);
  float flap = sin(ph - s * 5.5 + 0.8) * 0.06 * clamp(ts, 0.0, 1.0);
  float hw = 0.03 + 0.12 * pow(clamp(ts, 0.0, 1.0), 0.7);
  float vf = abs(v - flap);
  float fin = smoothstep(hw + 0.016, hw - 0.01, vf) * smoothstep(-0.02, 0.03, ts) * smoothstep(1.03, 0.95, ts)
    * smoothstep(max(0.0, ts - 0.55) * 0.22 - 0.01, max(0.0, ts - 0.55) * 0.22 + 0.02, vf);
  float pec = smoothstep(0.075, 0.04, length(vec2(s - 0.2, abs(v) - (bw * 0.9 + 0.03)) * vec2(1.0, 2.3)));
  float n = vn(vec2(s * 5.0 + seed * 17.0, v * 9.0 + seed * 3.0));
  float n2 = vn(vec2(s * 9.0 - seed * 11.0, v * 13.0 + 4.0));
  vec3 cream = vec3(1.0, 0.9, 0.78), red = vec3(1.0, 0.24, 0.05), black = vec3(0.05, 0.04, 0.05);
  col = mix(cream, red, smoothstep(0.46, 0.56, n));
  if (seed > 0.7) col = mix(col, black, smoothstep(0.6, 0.7, n2) * 0.9);
  col = mix(col, red, smoothstep(0.5, 0.4, length(vec2(s - 0.36, v * 1.5))) * step(0.3, seed));
  col = mix(col, cream, fin * (1.0 - body) * 0.7);
  return max(max(body, fin * 0.75), pec * 0.7);
}

// The bed's colour and slope at a point (pebbles, sand, moss, and a kit's own floor).
vec3 bedAlbedo(vec2 q, float D, out vec2 slope){
  slope = vec2(0.0);
  vec3 sand = uBedC * (0.82 + 0.3 * vn(q * 11.0)) * (0.9 + 0.2 * vn(q * 2.3));
  #if KIT == 6
    // Rippled white sand with darker patches of sea grass.
    float rp = sin(q.x * 7.0 + 2.5 * vn(q * 0.9) + q.y * 3.0);
    slope = vec2(cos(q.x * 7.0 + 2.5 * vn(q * 0.9) + q.y * 3.0) * 0.18, 0.05);
    vec2 rv0; vec3 c0 = cells(q / (uPeb * 1.6), rv0);
    vec3 col = sand * (0.95 + 0.08 * rp);
    float shell = step(0.93, c0.z) * smoothstep(0.2, 0.1, c0.x);
    col = mix(col, uBedA, smoothstep(0.55, 0.62, vn(q * 0.45 + 3.0)) * 0.55);
    return mix(col, vec3(1.0, 0.93, 0.85), shell * 0.7);
  #elif KIT == 1 || KIT == 3 || KIT == 4
    return mix(uBedA, uBedB, vn(q * 0.8)) * (0.8 + 0.3 * vn(q * 5.0));
  #else
    vec2 rv; vec3 c = cells(q / uPeb, rv);
    float id = c.z;
    vec3 stone = mix(uBedA, uBedB, id) * (0.72 + 0.5 * h21(vec2(id * 91.0, 3.0)));
    stone = mix(stone, stone * 1.4, step(0.9, id));
    float dome = clamp(1.0 - (c.x * c.x) / 0.36, 0.0, 1.0);
    slope = -rv * 1.7 * dome;
    float edge = smoothstep(0.02, 0.16, c.y - c.x);
    float gap = smoothstep(0.42, 0.62, c.x);
    vec3 col = mix(stone * (0.55 + 0.45 * edge), sand, gap);
    // Moss creeps over the deeper stones.
    col = mix(col, uMoss * (0.8 + 0.4 * vn(q * 7.0)), smoothstep(0.35, 1.1, D) * smoothstep(0.35, 0.65, vn(q * 0.7 + 5.0)) * 0.7);
    return col;
  #endif
}

// Weed: clumps that sway, drawn on a plane above the bed so they have some depth of their own.
float weedMask(vec2 q, float t){
  vec2 g = q / 1.5;
  vec2 rv; vec3 c = cells(g, rv);
  float has = step(0.5, c.z);
  vec2 sw = vec2(sin(t * 0.7 + c.z * 20.0), cos(t * 0.6 + c.z * 13.0)) * 0.06;
  float a = atan(rv.y + sw.y, rv.x + sw.x);
  float blades = 0.8 + 0.2 * sin(a * 9.0 + c.z * 30.0 + sin(t * 0.8 + a * 3.0) * 0.4);
  float r = length(rv + sw) * (1.0 + 0.5 * vn(q * 6.0));
  return has * smoothstep(0.42, 0.12, r) * smoothstep(0.1, 0.6, blades);
}

#if KIT == 1
// Soda bubbles rising through the body: rings with a highlight, in three layers.
float bubbles(vec2 q, float t){
  float acc = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 rv; vec3 c = cells(q * (4.0 + fk * 2.3) + vec2(fk * 7.0, 0.0), rv);
    float life = fract(t * (0.12 + 0.1 * c.z) + c.z * 9.0 + fk * 0.33);
    float R = (0.16 + 0.12 * c.z) * smoothstep(0.0, 0.2, life) * smoothstep(1.0, 0.85, life);
    float rim = smoothstep(R, R - 0.05, c.x) - smoothstep(R - 0.05, R - 0.13, c.x);
    float hi = smoothstep(R * 0.4, 0.0, length(rv + vec2(R * 0.35, -R * 0.35)));
    acc += (rim * 0.8 + hi * 0.9) * step(0.5, h21(vec2(c.z * 50.0, fk)));
  }
  return acc;
}
#endif

#if KIT == 4
// Plasma: slow folded glow.
vec3 plasma(vec2 p, float t){
  vec2 w = vec2(vn(p * 0.5 + t * 0.07), vn(p * 0.5 - t * 0.05 + 8.0));
  vec2 q = p * 0.9 + (w - 0.5) * 3.2;
  float a = vn(q * 1.3 + t * 0.09);
  float b = vn(q * 2.6 - t * 0.12 + 3.0);
  float ridge = pow(1.0 - abs(a * 2.0 - 1.0), 3.0) + 0.6 * pow(1.0 - abs(b * 2.0 - 1.0), 4.0);
  vec3 c = mix(vec3(0.35, 0.08, 0.9), vec3(0.1, 0.85, 1.0), smoothstep(0.2, 0.9, a + 0.3 * b));
  return c * (0.18 + 1.35 * ridge) + vec3(1.0, 0.25, 0.7) * pow(b, 5.0) * 0.5;
}
#endif

void main(){
  vec2 p = vW.xz;
  float sd = waterSdf(p) - ${edge.toFixed(3)};
  if (sd > 0.0) discard;
  float shore = -sd;
  vec3 eye = cameraPosition - vW;
  float dist = length(eye);
  vec3 V = eye / dist;
  vec2 uv = scUv();
  float t = uTime * uSlow;

  // ---- The surface: swells, ripples, splash rings; calm against the bank.
  float lod = 1.0 - smoothstep(10.0, 48.0, dist);
  float ringFoam;
  vec2 g = swell(p, t) * uSwellAmt + ripples(p, t) * uRippleAmt * lod + ringSlope(p, ringFoam);
  g *= mix(0.5, 1.0, smoothstep(0.0, 0.7, shore));
  #if KIT == 2
    float iceAmt = 1.0 - smoothstep(0.1, 0.62, shore * (0.75 + 0.5 * vn(p * 0.9)) + (vn(p * 3.1) - 0.5) * 0.28);
    g *= 1.0 - 0.9 * iceAmt;
  #endif
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  float NdV = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);

  // ---- Down through the water to the bed.
  vec3 T = refract(-V, N, 0.752);
  float tz = max(-T.y, 0.22);
  float D0 = bedDepth(shore);
  vec2 pb = p + T.xz * (D0 / tz);
  float D = bedDepth(max(-(waterSdf(pb) - ${edge.toFixed(3)}), 0.0));
  pb = p + T.xz * (D / tz);
  float path = D / tz;
  vec3 Lr = normalize(vec3(uSunDir.x * 0.75, uSunDir.y + 0.25, uSunDir.z * 0.75));
  vec2 sunDrift = Lr.xz / Lr.y;
  vec3 bedW = vec3(pb.x, uSurf - D, pb.y);

  vec2 slope;
  vec3 alb = bedAlbedo(pb, D, slope);
  float sunBed = shadowAt(bedW + vec3(0.0, 0.06, 0.0)) * cloudThrough(bedW);
  float blur = smoothstep(0.1, 1.2, D);
  float cs = 0.5 + 1.25 * caustics(pb + sunDrift * D * 0.5, t, blur);
  vec3 nb = normalize(vec3(-slope.x, 1.0, -slope.y));
  float diff = max(dot(nb, Lr), 0.0);
  vec3 atten = exp(-uAbsorb * D * 0.55);
  vec3 bed = alb * (uSunRad * diff * sunBed * cs * atten + uAmb * (0.5 + 0.5 * smoothstep(0.0, 0.5, D)) * atten);
  #if KIT == 1 || KIT == 3 || KIT == 4
    bed *= 0.0;
  #endif

  // Weed above the bed, and fish above that.
  float dW = min(D * 0.55, 0.4);
  vec2 pw = p + T.xz * (dW / tz);
  float weed = weedMask(pw, t) * smoothstep(0.12, 0.4, D) * float(${'KIT == 0 || KIT == 5 || KIT == 7 || KIT == 6 ? 1 : 0'});
  bed = mix(bed, uMoss * (uSunRad * 0.55 * sunBed + uAmb) * exp(-uAbsorb * dW * 0.9) * (0.7 + 0.5 * cs * 0.4), weed * 0.85);

  float fishCov = 0.0; vec3 fishCol = vec3(0.0); float fishDepth = 0.0;
  for (int i = 0; i < ${MAX_FISH}; i++) {
    if (i >= uFishN) break;
    vec4 f = uFish[i]; vec4 fb = uFishB[i];
    vec2 dir = vec2(cos(f.z), sin(f.z));
    // On the bed: its shadow.
    vec2 sq = (pb + sunDrift * max(D - fb.z, 0.0)) - f.xy;
    if (dot(sq, sq) < fb.x * fb.x * 0.3) {
      vec3 dummy;
      float sc = koi(vec2(dot(sq, dir), dot(sq, vec2(-dir.y, dir.x))), fb.x, f.w, fb.y, dummy);
      bed *= 1.0 - 0.5 * sc * smoothstep(0.1, 0.4, D);
    }
    vec2 d = (p + T.xz * (fb.z / tz)) - f.xy;
    if (dot(d, d) < fb.x * fb.x * 0.3) {
      vec3 c;
      float cov = koi(vec2(dot(d, dir), dot(d, vec2(-dir.y, dir.x))), fb.x, f.w, fb.y, c);
      if (cov > fishCov) { fishCov = cov; fishCol = c; fishDepth = fb.z; }
    }
  }
  vec3 sunHere = uSunRad * shadowAt(vec3(p.x, uSurf, p.y)) * cloudThrough(vW);
  if (fishCov > 0.0) {
    vec3 fc = fishCol * (sunHere * 0.6 + uAmb) * exp(-uAbsorb * fishDepth * 1.1);
    bed = mix(bed, fc, fishCov * 0.92);
  }

  // Whatever the scene copy shows standing in the water (not the terrain: the bed replaces that).
  float objMask = 0.0; vec3 objCol = vec3(0.0); float foamAcc = 0.0; float foamObj = 0.0;
  float dS = -(viewMatrix * vec4(vW, 1.0)).z;
  if (scOn > 0.5 && uTier > 0.5) {
    vec2 off = N.xz * vec2(scRes.y / scRes.x, 1.0) * (0.06 / (1.0 + dist * 0.12));
    vec2 uvR = uv + off;
    float dR = scDepth(uvR);
    if (dR < dS - 0.01) { uvR = uv; dR = scDepth(uv); }
    vec3 spw = scWorld(uvR, dR);
    if (spw.y > uGround + 0.04 && spw.y < uSurf + 0.0005 && spw.y > uSurf - uDmax) {
      objMask = 1.0;
      objCol = scColor(uvR) * exp(-uAbsorb * max(dR - dS, 0.0) * 0.8);
    }
    // Foam where something pierces the surface: look at the neighbours for scene points within a hand's breadth.
    float Rw = 0.07;
    float rpx = clamp(Rw * uProj.y * scRes.y * 0.5 / dS, 1.5, 14.0);
    vec2 px = vec2(rpx) / scRes;
    for (int i = 0; i < 4; i++) {
      vec2 o = i == 0 ? vec2(px.x, 0.0) : i == 1 ? vec2(-px.x, 0.0) : i == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y);
      float dn = scDepth(uv + o);
      vec3 pn = scWorld(uv + o, dn);
      float near = length(pn - vW);
      if (pn.y > uGround + 0.04 && pn.y > uSurf - 0.12) foamAcc += max(1.0 - near / (Rw * 1.6), 0.0);
    }
    foamObj = smoothstep(0.5, 1.3, foamAcc) * (1.0 - smoothstep(14.0, 40.0, dist));
  }

  // ---- Light through the water: what is seen, what the water itself adds.
  vec3 trans = exp(-uAbsorb * path);
  vec3 body = mix(uTint * 0.9, uDeep, smoothstep(0.15, 1.0, D)) * (sunHere * 0.5 + uAmb * 1.3);
  vec3 seen = bed;
  seen = mix(seen, objCol, objMask);
  vec3 col = seen * trans + body * (1.0 - trans);
  #if KIT == 1
    float bub = bubbles(pw, uTime);
    col += (uSunRad * 0.25 + uAmb) * bub * 0.9 * smoothstep(0.1, 0.4, D);
  #endif
  #if KIT == 4
    vec3 pl = plasma(pb * 0.9, uTime);
    col += pl * (0.55 + 0.45 * smoothstep(0.0, 1.2, shore)) * (0.5 + 0.5 * (1.0 - F));
  #endif
  #if KIT == 2
    // Ice grows out from the bank: a pale, cracked sheet that thins into the dark water.
    vec2 rvI; vec3 ci = cells(p * 1.6, rvI);
    float crack = 1.0 - smoothstep(0.0, 0.07, ci.y - ci.x);
    vec3 iceCol = mix(vec3(0.62, 0.8, 0.95), vec3(0.88, 0.96, 1.0), vn(p * 2.0)) * (1.0 - 0.35 * crack);
    col = mix(col, iceCol * (sunHere * 0.8 + uAmb * 1.4), iceAmt * 0.92);
  #endif

  // ---- The sky in the surface (the mirror image on the top tier, else painted).
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = skyAt(R);
  if (uMirrorOn > 0.5 && abs(uMirrorLevel - uSurf) < 0.02) {
    vec4 mc = uMirrorMat * vec4(p.x, uSurf, p.y, 1.0);
    vec2 uvM = mc.xy / mc.w + N.xz * 0.22 / (1.0 + dist * 0.05);
    float lodM = clamp(1.2 + log2(1.0 + (length(g) * 14.0 + dist * 0.04)), 0.0, 5.0);
    vec3 m = textureLod(uMirror, uvM, lodM).rgb;
    vec2 e = smoothstep(vec2(0.0), vec2(0.06), uvM) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - uvM);
    refl = mix(refl, m, e.x * e.y * step(0.0, mc.w));
  }
  #if KIT == 3
    // Oil: a thin film that shifts through the rainbow with angle and thickness.
    float film = vn(p * 0.8 + vec2(t * 0.05, 0.0)) * 2.0 + (1.0 - NdV) * 1.6 + length(g) * 6.0;
    vec3 irid = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + film));
    refl *= mix(vec3(1.0), irid * 1.7, 0.75);
    col += irid * 0.05 * (uSunRad * 0.5 + uAmb);
  #endif
  // (Held back and tinted by the water, so a pond never turns into a mirror of the rails and reads as water from the tee.)
  float Fr = clamp(F * uReflect, 0.0, 0.6);
  vec3 hue = uTint / max(max(uTint.r, uTint.g), max(uTint.b, 0.001));
  refl = mix(refl, hue * (dot(refl, vec3(0.3, 0.5, 0.2)) * 1.25 + 0.04), 0.6);
  col = mix(col, refl, Fr);

  // ---- Sun glitter.
  float sp = max(dot(R, uSunDir), 0.0);
  float glint = pow(sp, 520.0) * 7.0 + pow(sp, 60.0) * 0.3 + pow(sp, 7.0) * 0.04;
  vec2 sc = p * 21.0;
  vec2 si = floor(sc);
  float spark = step(0.992, h21(si + floor(uTime * 2.7 + h21(si) * 6.0))) * smoothstep(0.35, 0.02, length(fract(sc) - 0.5));
  glint += spark * pow(sp, 5.0) * 4.0 * lod;
  col += uSunGlow * glint * uGlint * (sunHere.g > 0.0 ? clamp(sunHere.g / max(uSunRad.g, 0.001), 0.0, 1.0) : 0.0);

  // ---- Foam: a thin broken line along the shore, a ripple that laps in and out, and rings round things.
  float fn = vn(p * 5.0 + vec2(uTime * 0.35, -uTime * 0.2)) * 0.6 + vn(p * 12.0 - uTime * 0.5) * 0.4;
  float foam = smoothstep(0.07, 0.015, shore + (fn - 0.5) * 0.1);
  float lap = 0.22 + 0.07 * sin(uTime * 1.3 + fn * 3.0);
  foam = max(foam, smoothstep(0.02, 0.0, abs(shore - lap)) * smoothstep(0.45, 0.75, fn) * 0.55);
  foam = max(foam, foamObj * smoothstep(0.3, 0.7, fn + 0.25) * 0.9);
  foam = max(foam, clamp(ringFoam, 0.0, 1.0) * smoothstep(0.35, 0.65, fn));
  #if KIT == 1
    foam = max(foam * 0.6, smoothstep(0.1, 0.0, shore) * 0.7);
  #endif
  vec3 foamLit = uFoam * (sunHere * 0.6 + uAmb * 1.2) * 1.1;
  col = mix(col, foamLit, clamp(foam, 0.0, 1.0) * 0.9);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Water keeps most of its colour in haze, and in thick fog still reads as a hazard.
  #ifdef USE_FOG
    float haze = smoothstep(fogNear, fogFar, vFogDepth);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze * (fogFar < 50.0 ? uFogMax : 0.4));
  #endif
}`;
}

/**
 * Builds the pond material for one body: `shape` are the SDF uniforms of its zones.
 * Returns the material; its `uniforms.uFish*` are filled by the pond's fish.
 */
export function pondMaterial(sdf: string, edge: number, a: PondUniformsIn): THREE.ShaderMaterial {
  const { theme } = a;
  const kit = theme.decorKit;
  const look = lookFor(theme);
  const st = styleFor(kit, theme.water);
  const col = (h: string) => new THREE.Color(h);
  const sun = new THREE.Color(theme.sun);
  const sunGlow = sun.clone();
  const sunRad = sun.clone().multiplyScalar((theme.sunIntensity * 1.35) / Math.PI);
  const sky = new THREE.Color(look.skyMid);
  const amb = sky.clone().multiplyScalar(look.env).add(new THREE.Color(theme.ambient).multiplyScalar((look.fill * 0.9) / Math.PI));
  const fishes = Array.from({ length: MAX_FISH }, () => new THREE.Vector4());
  const fishB = Array.from({ length: MAX_FISH }, () => new THREE.Vector4());
  const mat = new THREE.ShaderMaterial({
    defines: { KIT: KITS.indexOf(kit) },
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...waterShared,
      ...a.shape,
      uSunRad: { value: sunRad },
      uSunGlow: { value: sunGlow },
      uAmb: { value: amb },
      uSkyTop: { value: col(theme.skyTop) },
      uSkyMid: { value: sky },
      uSkyHor: { value: col(theme.skyBottom) },
      uTint: { value: col(st.tint) },
      uDeep: { value: col(st.deep) },
      uAbsorb: { value: new THREE.Vector3(...st.absorb) },
      uBedA: { value: col(st.bedA) },
      uBedB: { value: col(st.bedB) },
      uBedC: { value: col(st.bedC) },
      uMoss: { value: col(st.moss) },
      uFoam: { value: col(st.foam) },
      uSurf: { value: a.surfaceY },
      uGround: { value: a.groundY },
      uDmax: { value: a.depth * st.depth },
      uPeb: { value: st.peb },
      uRippleAmt: { value: st.ripple },
      uSwellAmt: { value: st.swell },
      uSlow: { value: st.slow },
      uReflect: { value: st.reflect },
      uGlint: { value: st.glint },
      uFogMax: { value: 0.8 },
      uTier: { value: 1 },
      uFish: { value: fishes },
      uFishB: { value: fishB },
      uFishN: { value: 0 },
    },
    fog: true,
    lights: true,
    vertexShader: VERT,
    fragmentShader: fragment(sdf, edge),
  });
  // Like the rest of the course, ponds keep part of their colour in the haze (see fragment).
  void clearAir;
  return mat;
}
