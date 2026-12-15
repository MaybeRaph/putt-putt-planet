import * as THREE from 'three';
import { BREEZE, worldLight } from './worldLight';
import { liveSkyLight, liveSun } from './lighting';

/**
 * Soft, dense, wind-swept grass for the ground round a hole (after the Ghost of Tsushima talk):
 * every blade is one instance of a thin, tapered ribbon, bent along a curve in the vertex shader.
 *
 *  - Clumps share a direction, a height and a colour (the CPU hands each blade its clump's values).
 *  - Colour runs from a dark, cool, shaded root through a rich middle to a warm, bright tip, and
 *    drifts between a lush and a sun-dried palette over big soft patches (see field.ts).
 *  - Lit once a vertex rather than once a pixel: a sun and sky term with rounded normals (the
 *    blades are flat, so their normals lean towards the sky), a wrap for soft terminators, the sun
 *    shining through a blade when it stands behind it, and a sheen on the tips. The shadow maps are
 *    read once a vertex too. This is what lets the field be many times denser than the old one at the
 *    same cost.
 *  - Far blades widen to a pixel, thin out (blades carry a random rank, and those above the current
 *    keep fraction collapse) and fade to the ground's colour, so the field never sparkles and never
 *    ends at a line.
 *  - Waves of wind roll across it along the world's breeze; gale holes lean it downwind.
 */

/** Longest blade the field produces (m); instances store their height as a fraction of it. */
export interface BladeLook {
  root: string;
  mid: string;
  tip: string;
  /** The sun-dried (or otherwise alternative) palette the patches drift to. */
  rootB: string;
  midB: string;
  tipB: string;
  /** Tip height (m) of the tallest blade, and the widest blade's full width (m). */
  height: number;
  width: number;
  /** Tips shining by their own light (space), and a pulse on top of it. */
  glow: number;
  glowColor: string;
  /** Glitter in the blades (frost, sugar): 0 none. */
  sparkle: number;
  /** How far the sun shines through them (0 to 1). */
  glowThrough: number;
  /** Colour of the grass seen from afar, as lush and as dry. */
  meanA: string;
  meanB: string;
}

export interface BladeOpts {
  look: BladeLook;
  field: { texture: THREE.Texture; rect: THREE.Vector4 };
  /** Course rectangle (centre x, centre z, half x, half z) and how far out the field fades. */
  cover: THREE.Vector4;
  edge: THREE.Vector2;
  wind: readonly [number, number];
  time: { value: number };
  /** Height of the picture being drawn, in pixels (kept up to date by the caller). */
  res: { value: number };
}

/** One blade, `segs` rows of two corners and a tip; position is (side -1..1, along 0..1, 0). */
export function bladeTemplate(segs: number): THREE.BufferGeometry {
  const pos = new Float32Array((segs * 2 + 1) * 3);
  for (let r = 0; r < segs; r++) {
    const u = r / segs;
    pos.set([-1, u, 0, 1, u, 0], r * 6);
  }
  pos.set([0, 1, 0], segs * 6);
  const idx: number[] = [];
  for (let r = 0; r < segs - 1; r++) {
    const a = r * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const last = (segs - 1) * 2;
  idx.push(last, last + 1, segs * 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** The share of blades still drawn at `dist` metres (the shader and the tile culling agree). */
export const THIN_FROM = 7;
export const THIN_TO = 34;
export const CULL_AT = 46;
export const MIN_KEEP = 0.14;
export function keepAt(dist: number): number {
  const t = Math.min(1, Math.max(0, (dist - THIN_FROM) / (THIN_TO - THIN_FROM)));
  return 1 - (1 - MIN_KEEP) * t * t * (3 - 2 * t);
}

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <lights_pars_begin>
#include <shadowmap_pars_vertex>

#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
  #define GRASS_SHADOWS
#endif

attribute vec3 aBase;
attribute vec4 aA; // facing, height, width, curl
attribute vec4 aB; // clump tint, clump shade, rank, phase

uniform float uTime;
uniform vec2 uBreeze;
uniform vec2 uLean;
uniform vec3 uSun;
uniform vec3 uSkyLight;
uniform float uRes;
uniform float uHeight;
uniform float uWidth;
uniform vec4 uCover;
uniform vec2 uEdge;
uniform vec3 uRoot; uniform vec3 uMid; uniform vec3 uTip;
uniform vec3 uRootB; uniform vec3 uMidB; uniform vec3 uTipB;
uniform vec3 uMeanA; uniform vec3 uMeanB;
uniform vec3 uGlowCol;
uniform vec4 uLook; // glow, sheen, sparkle, see-through
uniform vec4 uThin; // thin from, thin to, cull at, least kept
uniform sampler2D uField;
uniform vec4 uFieldRect;

uniform float fxOn; uniform sampler2D fxHeight; uniform vec4 fxRect; uniform float fxAoAmt;
uniform sampler2D fxCloud; uniform float fxCloudAmt; uniform vec2 fxCloudOff; uniform float fxCloudScale;
uniform vec2 fxSunSlope; uniform float fxFarOn;

// (centroid: a blade is thinner than a pixel, and a colour read at the pixel's middle, off the edge
// of the blade, came out far too bright or black: lone pixels that flashed as the view moved.)
centroid varying vec3 vCol;
centroid varying vec3 vWorld;
centroid varying vec2 vSide;

// Contact shade from the baked height map (the same lookup the lit materials get, see worldLight.ts).
float grassOcclusion(vec3 w) {
  vec2 uv = vec2((w.x - fxRect.x) * fxRect.z, 1.0 - (w.z - fxRect.y) * fxRect.w);
  vec2 edge = smoothstep(vec2(0.0), vec2(0.05), uv) * (1.0 - smoothstep(vec2(0.95), vec2(1.0), uv));
  vec2 hb = texture2D(fxHeight, uv).rg;
  float close = clamp((hb.r - w.y) * 5.0, 0.0, 1.0);
  float wide = clamp((hb.g - w.y) * 1.2, 0.0, 1.0);
  return 1.0 - min(0.6, close * 0.48 + wide * 0.3) * fxAoAmt * edge.x * edge.y;
}

float grassClouds(vec3 w) {
  vec2 p = (w.xz - fxSunSlope * w.y) * fxCloudScale + fxCloudOff;
  return 1.0 - fxCloudAmt * smoothstep(0.5, 0.66, texture2D(fxCloud, p).r);
}

// Sun shadow once a vertex: four soft taps of the sharp map, the coarse far map beyond it.
float grassShadow(vec3 w, vec3 n) {
  float sh = 1.0;
  #ifdef GRASS_SHADOWS
    vec4 c = directionalShadowMatrix[ 0 ] * vec4( w + n * directionalLightShadows[ 0 ].shadowNormalBias * 2.0, 1.0 );
    vec3 p = c.xyz / c.w;
    p.z += directionalLightShadows[ 0 ].shadowBias;
    vec2 e = smoothstep(vec2(0.0), vec2(0.06), p.xy) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - p.xy);
    float inside = e.x * e.y * step(p.z, 1.0);
    float sNear = 1.0;
    if (inside > 0.001) {
      vec2 r = directionalLightShadows[ 0 ].shadowRadius / directionalLightShadows[ 0 ].shadowMapSize * 0.8;
      sNear = 0.25 * (
        texture(directionalShadowMap[ 0 ], vec3(p.xy + vec2( r.x,  r.y), p.z)) +
        texture(directionalShadowMap[ 0 ], vec3(p.xy + vec2(-r.x,  r.y), p.z)) +
        texture(directionalShadowMap[ 0 ], vec3(p.xy + vec2( r.x, -r.y), p.z)) +
        texture(directionalShadowMap[ 0 ], vec3(p.xy + vec2(-r.x, -r.y), p.z)));
    }
    sh = sNear;
    #if NUM_DIR_LIGHT_SHADOWS > 1
      if (fxOn > 0.5 && fxFarOn > 0.5 && inside < 0.999) {
        vec4 fc = directionalShadowMatrix[ 1 ] * vec4( w + n * directionalLightShadows[ 1 ].shadowNormalBias, 1.0 );
        vec3 fp = fc.xyz / fc.w;
        fp.z += directionalLightShadows[ 1 ].shadowBias;
        float sFar = 1.0;
        if (all(greaterThan(fp, vec3(0.0))) && all(lessThan(fp, vec3(1.0))))
          sFar = texture(directionalShadowMap[ 1 ], fp);
        sh = mix(sFar, sNear, inside);
      }
    #endif
  #endif
  return sh;
}

void main() {
  vec3 base = aBase;
  vec3 toEye = cameraPosition - base;
  float dist = length(toEye);
  float t01 = clamp((dist - uThin.x) / (uThin.y - uThin.x), 0.0, 1.0);
  float keep = 1.0 - (1.0 - uThin.w) * t01 * t01 * (3.0 - 2.0 * t01);
  if (aB.z > keep || dist > uThin.z) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vCol = vec3(0.0);
    vWorld = base;
    vSide = vec2(0.0);
    return;
  }
  float side = position.x;
  float u = position.y;

  vec4 fld = texture2D(uField, (base.xz - uFieldRect.xy) * uFieldRect.zw);

  // Height: shorter towards the field's outer edge, and wherever something solid stands (a rock, a
  // rail, a bush): the grass parts round it instead of growing through.
  vec2 rd = max(abs(base.xz - uCover.xy) - uCover.zw, 0.0);
  float rim = 1.0 - smoothstep(uEdge.x, uEdge.y, length(rd));
  float stand = 0.0;
  if (fxOn > 0.5) {
    vec2 huv = vec2((base.x - fxRect.x) * fxRect.z, 1.0 - (base.z - fxRect.y) * fxRect.w);
    // (Only low things: a tree's crown overhead is no reason to bare the ground under it.)
    float up = texture2D(fxHeight, huv).r - base.y;
    stand = clamp((up - 0.1) * 5.0, 0.0, 1.0) * (1.0 - smoothstep(1.3, 2.2, up));
  }
  float h = aA.y * uHeight * mix(0.7, 1.08, fld.a) * rim * (1.0 - stand);

  float yaw = aA.x * 6.2831853;
  vec2 fd = vec2(cos(yaw), sin(yaw));
  vec3 F = vec3(fd.x, 0.0, fd.y);
  vec3 S = vec3(-fd.y, 0.0, fd.x);

  // Wind: waves rolling along the breeze (bands you can see travel), a quicker flutter on top
  // with every blade out of step, and on gale holes a steady lean downwind.
  vec3 B3 = vec3(uBreeze.x, 0.0, uBreeze.y);
  float along = dot(base.xz, uBreeze);
  float across = dot(base.xz, vec2(-uBreeze.y, uBreeze.x));
  float roll = sin(along * 0.42 - uTime * 1.5 + sin(across * 0.23 + uTime * 0.21) * 1.7);
  float wave = smoothstep(0.1, 1.0, roll) * (0.6 + 0.4 * sin(across * 0.17 - uTime * 0.13));
  float ph = aB.w * 6.2831853;
  float flut = 0.5 * sin(uTime * 3.1 + along * 1.9 + ph) + 0.5 * sin(uTime * 4.7 + across * 2.3 + ph * 2.7);
  vec3 wind = B3 * (0.06 + 0.2 * wave + 0.025 * flut) * h
    + S * flut * 0.02 * h
    + vec3(uLean.x, 0.0, uLean.y) * (0.5 + 0.15 * sin(uTime * 5.0 - dot(base.xz, uLean) * 2.0)) * h;

  // The blade: a quadratic curve from the root, bowing over towards its facing.
  float curl = mix(0.1, 0.62, aA.w);
  vec3 tipRest = F * (curl * h);
  vec3 P1 = vec3(0.0, 0.5 * h, 0.0) + tipRest * 0.2 + wind * 0.3;
  vec3 P2 = vec3(0.0, 0.9 * h, 0.0) + tipRest + wind;
  float v = 1.0 - u;
  vec3 P = 2.0 * v * u * P1 + u * u * P2;
  vec3 T = normalize(2.0 * v * P1 + 2.0 * u * (P2 - P1) + vec3(0.0, 1e-4, 0.0));

  // Width: tapers to a point, never thinner than about a pixel (and wider where blades are thinned).
  float pix = dist * 2.0 / (projectionMatrix[1][1] * uRes);
  if (projectionMatrix[3][3] > 0.5) pix = 2.0 / (projectionMatrix[1][1] * uRes);
  float comp = pow(keep, -0.6);
  float real = 0.5 * aA.z * uWidth * comp * (1.0 - pow(u, 1.8));
  float hw = max(real, pix * 0.62);
  // How much of that width is really blade: the rest is the field showing past it (see the end).
  // (Mown stubs a few pixels tall count as field too: they were a sprinkle of gold dots by the rails.)
  float part = clamp(real / hw, 0.0, 1.0) * smoothstep(2.0, 9.0, h / pix);
  vec3 w = base + P + S * (side * hw);
  vWorld = w;

  // Normals: rounded across the blade, then leant towards the sky so a field shades like a surface.
  vec3 V = normalize(cameraPosition - w);
  vec3 N0 = normalize(cross(T, S));
  // (Turned towards the eye smoothly: a hard flip made blades blink as the wind rolled them over.)
  N0 *= clamp(dot(N0, V) * 4.0, -1.0, 1.0);
  vec3 Nr = normalize(N0 + S * (side * 0.7) + vec3(0.0, 0.15, 0.0));
  vec3 N = normalize(mix(Nr, vec3(0.0, 1.0, 0.0), 0.42));

  // Palette: dry or lush by patch, then clump by clump.
  float dryAmt = clamp(fld.r * 1.15 + (aB.x - 0.5) * 0.7, 0.0, 1.0);
  vec3 cRoot = mix(uRoot, uRootB, dryAmt);
  vec3 cMid = mix(uMid, uMidB, dryAmt);
  vec3 cTip = mix(uTip, uTipB, dryAmt);
  vec3 alb = mix(cRoot, cMid, smoothstep(0.0, 0.42, u));
  alb = mix(alb, cTip, smoothstep(0.3, 1.0, u));
  alb *= mix(0.8, 1.16, aB.y) * mix(0.88, 1.1, fld.g);
  alb = mix(alb, alb * vec3(1.14, 1.08, 0.82) + 0.03, wave * u * u * 0.8);
  // Far away blades give way to the ground's own colour.
  float away = smoothstep(uThin.x + 4.0, uThin.z - 8.0, dist);
  vec3 mean = mix(uMeanA, uMeanB, dryAmt) * mix(0.9, 1.1, fld.g);
  alb = mix(alb, mean, away);
  // Small blades settle towards the field's own colour, or their tips would glitter.
  float fine = smoothstep(0.1, 0.8, pix / max(aA.z * uWidth, 1e-4));
  alb = mix(alb, mean, fine * 0.55);

  // Light: ambient from the sky and ground, the sun wrapped soft, the sun through the blade.
  vec3 L = normalize(uSun);
  float sh = grassShadow(w, N) * (fxOn > 0.5 ? grassClouds(w) : 1.0);
  float aoW = fxOn > 0.5 ? grassOcclusion(w) : 1.0;
  float thick = mix(1.0, 0.72, fld.a);
  float occ = mix(0.4, 1.0, smoothstep(0.0, 0.5, u)) * thick * aoW;
  vec3 Nv = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  vec3 amb = ambientLightColor + uSkyLight;
  #if NUM_HEMI_LIGHTS > 0
    amb += getHemisphereLightIrradiance(hemisphereLights[ 0 ], Nv);
  #endif
  #if NUM_POINT_LIGHTS > 0
    vec3 wv = (viewMatrix * vec4(w, 1.0)).xyz;
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
      vec3 dv = pointLights[i].position - wv;
      float d2 = dot(dv, dv);
      float edge = clamp(1.0 - d2 / max(pointLights[i].distance * pointLights[i].distance, 0.01), 0.0, 1.0);
      amb += pointLights[i].color * edge * edge / (0.6 + d2) * 0.8;
    }
  #endif
  vec3 sunC = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    sunC = directionalLights[ 0 ].color;
  #endif
  // (Seen small, every blade takes the sun the same: a low sun lit one and not the next, so a distant
  // lawn was a scatter of bright points.)
  float wrap = mix(clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0), 0.42, fine * 0.85);
  vec3 direct = sunC * wrap * sh * mix(0.55, 1.0, smoothstep(0.0, 0.5, u)) * mix(1.0, 0.85, thick * 0.5);
  float back = pow(max(dot(-V, L), 0.0), 3.0);
  vec3 through = (1.0 - 0.6 * fine) * sunC * mix(alb, alb * alb * 2.4, 0.55) * back * uLook.w * mix(0.15, 1.0, u) * sh;
  vec3 H = normalize(L + V);
  vec3 sheen = part * sunC * pow(max(dot(N, H), 0.0), 12.0) * uLook.y * u * sh * (1.0 - fine);
  // (Shade keeps a good share of sky light: blades lit by their neighbours, never black.)
  vec3 col = (alb * (amb * mix(1.5, 1.15, sh) * occ + direct) + through) * 0.3183 + sheen * 0.3183;
  // A blade drawn wider than it is takes on the lit field's colour by as much as it was widened, so
  // fine tips fade out softly instead of breaking up into bright dots.
  vec3 field = mean * (amb * 1.15 * thick * aoW + sunC * max(L.y, 0.22) * sh) * 0.3183;
  col = mix(field, col, mix(0.12, 1.0, part));
  // And none stands out far from the lawn round it, least of all the small ones.
  const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
  col *= min(1.0, mix(4.5, 1.7, max(fine, 1.0 - part)) * dot(field, LUM) / max(dot(col, LUM), 1e-4));
  // Own light (alien tips), pulsing along the wind.
  col += uGlowCol * uLook.x * pow(u, 3.0) * (0.65 + 0.35 * sin(uTime * 1.8 + ph + along * 0.3));
  vCol = col;
  vSide = vec2(side, u);

  vec4 mvPosition = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec4 uLook;
// (centroid: a blade is thinner than a pixel, and a colour read at the pixel's middle, off the edge
// of the blade, came out far too bright or black: lone pixels that flashed as the view moved.)
centroid varying vec3 vCol;
centroid varying vec3 vWorld;
centroid varying vec2 vSide;
void main() {
  // The blade's margins darken a touch: it reads as a rounded leaf, not a flat strip.
  vec3 c = clamp(vCol, 0.0, 3.0) * (1.0 - 0.2 * min(vSide.x * vSide.x, 1.0));
  if (uLook.z > 0.0) {
    // Glitter: a few bright points that wink as the view moves.
    vec3 cell = floor(vWorld * 90.0);
    float h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    c += step(0.975, h) * uLook.z * (0.5 + 0.5 * sin(dot(cameraPosition, vec3(7.0, 3.0, 5.0)) + h * 60.0)) * vSide.y;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export function bladeMaterial(o: BladeOpts): THREE.ShaderMaterial {
  const L = o.look;
  const c = (hex: string) => new THREE.Color(hex);
  const uniforms: Record<string, THREE.IUniform> = {
    ...THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]),
    uTime: o.time,
    uBreeze: { value: BREEZE.clone().normalize() },
    uLean: { value: new THREE.Vector2(...o.wind) },
    uSun: { value: liveSun },
    uSkyLight: { value: liveSkyLight },
    uRes: o.res,
    uHeight: { value: L.height },
    uWidth: { value: L.width },
    uCover: { value: o.cover },
    uEdge: { value: o.edge },
    uRoot: { value: c(L.root) },
    uMid: { value: c(L.mid) },
    uTip: { value: c(L.tip) },
    uRootB: { value: c(L.rootB) },
    uMidB: { value: c(L.midB) },
    uTipB: { value: c(L.tipB) },
    uMeanA: { value: c(L.meanA) },
    uMeanB: { value: c(L.meanB) },
    uGlowCol: { value: c(L.glowColor) },
    uLook: { value: new THREE.Vector4(L.glow, 0.12, L.sparkle, L.glowThrough) },
    uThin: { value: new THREE.Vector4(THIN_FROM, THIN_TO, CULL_AT, MIN_KEEP) },
    uField: { value: o.field.texture },
    uFieldRect: { value: o.field.rect },
    // The baked contact shade and cloud shadows are shared with every lit material.
    fxOn: worldLight.on,
    fxHeight: worldLight.height,
    fxRect: worldLight.rect,
    fxAoAmt: worldLight.ao,
    fxCloud: worldLight.cloud,
    fxCloudAmt: worldLight.cloudAmount,
    fxCloudOff: worldLight.cloudOffset,
    fxCloudScale: worldLight.cloudScale,
    fxSunSlope: worldLight.sunSlope,
    fxFarOn: worldLight.farOn,
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    lights: true,
    fog: true,
    side: THREE.DoubleSide,
  });
  mat.name = 'grass';
  return mat;
}
