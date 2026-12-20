import * as THREE from 'three';
import type { Mood, Theme } from '@ppp/shared';
import { type CloudLight, type CloudStyle, Clouds } from './clouds';
import type { GoldenLook } from './lighting';
import { BREEZE } from './worldLight';

/**
 * The sky (v2.0). One dome drawn after the solid scene (so hills and trees hide it before it ever
 * shades a pixel), no textures:
 *  - a painted gradient from the look's colours, mixed in square-root space (richer in the middle
 *    than a plain linear blend), a warm glow round a low sun that hugs the horizon, dithered;
 *  - a sun with a corona, or at night a moon with phase, maria and a soft halo;
 *  - stars in three sizes, a Milky Way with dust lanes and now and then a shooting star, faded in
 *    by the mood (full at night and in space, a few at dusk and dawn);
 *  - aurora curtains (frozen world), a candy rainbow, and for space nebulae and a ringed planet;
 *  - high cirrus streaks, and clouds: either the volumetric slab from clouds.ts (quality tiers
 *    with `clouds` > 0) or the painted cumulus below (Low and Medium, and the reflection map).
 * `lookFor(theme)` in lighting.ts decides the colours and the sun's height; this file decides
 * what is in the air for each world and mood.
 */

type Kit = Theme['decorKit'];

export interface SkyStyle {
  cloudLit: string;
  cloudShade: string;
  /** Painted cumulus coverage 0..1. */
  clouds: number;
  /** Painted cloud layer shape: 0 = puffy cumulus, 1 = long layered (sunset) bands. */
  layered: number;
  cirrus: number;
  /** Extra effect: 0 none, 1 rainbow, 2 aurora, 3 space. */
  extra: number;
  /** Sun halo strength. */
  halo: number;
  /** The volumetric cloud slab for this world (golden hour; moods adjust it). */
  vol: Partial<CloudStyle>;
}

/** Cloud styles per world, for the golden-hour light (sky colours and the sun: lighting.ts). */
export const SKY: Record<Kit, SkyStyle> = {
  meadow: {
    cloudLit: '#ffe4c2',
    cloudShade: '#8f90c2',
    clouds: 0.5,
    layered: 0.25,
    cirrus: 0.6,
    extra: 0,
    halo: 0.95,
    vol: { cover: 0.5 },
  },
  candy: {
    cloudLit: '#ffe4cf',
    cloudShade: '#c486c9',
    clouds: 0.55,
    layered: 0.2,
    cirrus: 0.4,
    extra: 1,
    halo: 0.95,
    // Small, round, rather soft puffs.
    vol: { cover: 0.52, erode: 0.3, tile: 5200, bands: 0 },
  },
  frozen: {
    cloudLit: '#ffe6d6',
    cloudShade: '#9ca5d8',
    clouds: 0.35,
    layered: 0.4,
    cirrus: 0.8,
    extra: 2,
    halo: 0.85,
    vol: { cover: 0.36, bands: 0.55, base: 1500, top: 2500, density: 0.8 },
  },
  clockwork: {
    cloudLit: '#ffd39e',
    cloudShade: '#8a5076',
    clouds: 0.6,
    layered: 1,
    cirrus: 0.6,
    extra: 0,
    halo: 1.15,
    // Long smoky bands lit from the side.
    vol: { cover: 0.58, bands: 0.9, base: 1300, top: 2100, density: 1.1, tile: 7800 },
  },
  space: {
    cloudLit: '#ff7ad9',
    cloudShade: '#3a1f8a',
    clouds: 0,
    layered: 0,
    cirrus: 0,
    extra: 3,
    halo: 0.15,
    vol: { cover: 0 },
  },
  sakura: {
    cloudLit: '#ffdccb',
    cloudShade: '#9a86b8',
    clouds: 0.5,
    layered: 0.45,
    cirrus: 0.8,
    extra: 0,
    halo: 1,
    // Long bands that catch the low light.
    vol: { cover: 0.5, bands: 0.75, base: 1500, top: 2400, density: 0.95 },
  },
  lagoon: {
    cloudLit: '#ffffff',
    cloudShade: '#a9c4e6',
    clouds: 0.6,
    layered: 0.05,
    cirrus: 0.5,
    extra: 0,
    halo: 0.6,
    // Towering white trade-wind cumulus with flat bases.
    vol: { cover: 0.42, base: 900, top: 3600, density: 1.15, erode: 0.5, bands: 0, tile: 7200 },
  },
  temple: {
    cloudLit: '#fff0d8',
    cloudShade: '#9fa6cf',
    clouds: 0.5,
    layered: 0.2,
    cirrus: 0.9,
    extra: 0,
    halo: 1,
    // Low, broken cloud with the peaks standing in it.
    vol: { cover: 0.34, base: 1100, top: 2300, density: 0.8, erode: 0.8, tile: 5200, bands: 0.3 },
  },
};

/** What a mood adds to the sky: how dark it is, which light hangs in it, and how the clouds change. */
interface MoodSky {
  stars: number;
  moon: boolean;
  aurora: number;
  /** Multiplies the sun's halo and the strength of the light on the clouds. */
  halo: number;
  light: number;
  vol: Partial<CloudStyle> & { coverMul?: number };
}

const MOOD_SKY: Record<Mood, MoodSky> = {
  golden: { stars: 0, moon: false, aurora: 0.3, halo: 0.75, light: 1, vol: {} },
  dawn: { stars: 0.1, moon: false, aurora: 0.15, halo: 1, light: 0.95, vol: { coverMul: 0.8, bands: 0.5 } },
  day: { stars: 0, moon: false, aurora: 0.1, halo: 0.55, light: 1, vol: { coverMul: 1.05 } },
  dusk: { stars: 0.4, moon: false, aurora: 0.3, halo: 1.1, light: 0.85, vol: { coverMul: 0.9, bands: 0.7 } },
  night: { stars: 1, moon: true, aurora: 1, halo: 0.7, light: 0.34, vol: { coverMul: 0.6 } },
  storm: {
    stars: 0,
    moon: false,
    aurora: 0,
    halo: 0.1,
    light: 0.55,
    vol: { cover: 0.97, base: 650, top: 1900, density: 2.1, bands: 0.35, erode: 0.7, speed: 18, tile: 5200 },
  },
};

const BASE_VOL: CloudStyle = {
  base: 1100,
  top: 2500,
  cover: 0.5,
  density: 1,
  bands: 0.1,
  erode: 0.55,
  silver: 1,
  speed: 9,
  tile: 6500,
};

/** The cloud slab for a world in a mood. */
export function cloudStyleFor(kit: Kit, mood: Mood | undefined): CloudStyle {
  const m = MOOD_SKY[mood ?? 'golden'];
  const { coverMul, ...mv } = m.vol;
  const s: CloudStyle = { ...BASE_VOL, ...SKY[kit].vol, ...mv };
  if (coverMul && !('cover' in mv)) s.cover = Math.min(1, s.cover * coverMul);
  // Clear tropical nights: nothing but high wisps, so moon and stars have the sky.
  if (kit === 'lagoon' && mood === 'night') s.cover = 0;
  return s;
}

export const SKY_VERT = `varying vec3 vP;
void main(){ vP = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;

export const SKY_FRAG = /* glsl */ `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom;
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uHalo;
uniform vec3 uCloudLit; uniform vec3 uCloudShade;
uniform float uClouds; uniform float uLayered; uniform float uCirrus; uniform float uExtra;
uniform float uTime; uniform float uDetail;
uniform float uMoon; uniform float uMoonSize; uniform float uStars; uniform float uAurora;
uniform sampler2D uCloudTex; uniform mat4 uCloudVP; uniform float uCloudOn;
varying vec3 vP;

// (pow() of a negative number is undefined, even squared.)
float sq(float x){ return x * x; }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec2 p){
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < 6; i++){
    if (float(i) >= uDetail) break;
    s += a * vn(p); n += a; p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5;
  }
  return s / n;
}
float fbm3(vec3 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++){ s += a * vn3(p); p = p * 2.07 + 3.1; a *= 0.5; }
  return s / 0.9375;
}
// Gradients mixed in square-root space: richer mid tones than a linear blend.
vec3 mixG(vec3 a, vec3 b, float t){ vec3 m = mix(sqrt(a), sqrt(b), t); return m * m; }

// ---------------------------------------------------------------------------------------------
// Stars: three sizes on a 3D cell grid, so no pole pinching. Each cell may hold one star.
// ---------------------------------------------------------------------------------------------
vec3 starLayer(vec3 d, float scale, float density, float bright, float t){
  vec3 p = d * scale;
  vec3 c = floor(p);
  float r = h31(c + 11.0);
  if (r > density) return vec3(0.0);
  vec3 o = h33(c + 5.0) * 0.7 + 0.15;
  float px = length(fwidth(p));
  float dist = length(p - c - o);
  float g = exp(-dist * dist / (px * px * 0.32 + 1e-6));
  float mag = pow(h31(c + 23.0), 3.0);
  float tw = 0.8 + 0.2 * sin(t * (1.2 + r * 5.0) + r * 90.0);
  vec3 tint = mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.68), h31(c + 3.7));
  return tint * g * (0.25 + mag * bright) * tw;
}
vec3 stars(vec3 d, float t, float amount, float inBand){
  vec3 s = starLayer(d, 46.0, 0.16, 3.2, t) + starLayer(d, 110.0, 0.12 + inBand * 0.2, 1.6, t) + starLayer(d, 240.0, 0.1 + inBand * 0.35, 1.0, t);
  // Few stars at dusk and dawn: only the brightest show.
  s = max(s - (1.0 - amount) * 0.55, 0.0) * mix(0.6, 1.0, amount);
  return s;
}

// The Milky Way: a tilted band of unresolved starlight with dark dust lanes and a bright core.
vec3 milkyWay(vec3 d, out float band){
  vec3 n = normalize(vec3(0.35, 0.78, 0.52));
  vec3 a = normalize(cross(n, vec3(0.0, 1.0, 0.1)));
  vec3 b = cross(n, a);
  float lat = dot(d, n);
  float lon = atan(dot(d, b), dot(d, a));
  float core = exp(-lon * lon * 0.6);
  band = exp(-lat * lat / (0.012 + 0.012 * core));
  float cloud = fbm3(d * 5.0 + 1.3);
  float dust = smoothstep(0.52, 0.72, fbm3(d * 9.0 + vec3(4.0, 1.0, 7.0)));
  float grain = fbm3(d * 24.0);
  vec3 warm = vec3(1.0, 0.82, 0.62), cool = vec3(0.62, 0.74, 1.0);
  vec3 c = mix(cool, warm, core * 0.8 + 0.1) * (0.22 + 0.5 * cloud + 0.35 * grain) * band;
  c *= 1.0 - 0.75 * dust * band;
  c *= 0.6 + 0.9 * core;
  return c * 0.55;
}

// A shooting star now and then: a short bright streak with a tail, on a random line across the sky.
vec3 shootingStar(vec3 d, float t){
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float period = 7.0 + float(k) * 4.3;
    float tt = t / period + float(k) * 0.37;
    float slot = floor(tt);
    float f = fract(tt) * period;
    if (f > 0.9 || h21(vec2(slot, float(k) + 3.0)) > 0.55) continue;
    float u = f / 0.9;
    vec3 r = h33(vec3(slot, float(k) * 9.0, 1.3));
    vec3 a = normalize(vec3(r.x * 2.0 - 1.0, 0.25 + r.y * 0.7, r.z * 2.0 - 1.0));
    vec3 tg = normalize(cross(a, vec3(0.0, 1.0, 0.0)) + vec3(0.0, -0.35, 0.0) * (0.5 + r.y));
    tg = normalize(tg - a * dot(tg, a));
    vec3 nrm = cross(a, tg);
    float along = dot(d, tg), perp = dot(d, nrm), fwd = dot(d, a);
    if (fwd < 0.9) continue;
    float head = (u - 0.5) * 0.3;
    float behind = head - along;
    float tail = exp(-behind * 14.0) * step(0.0, behind) * smoothstep(0.0, 0.01, behind + 0.001);
    float w = abs(perp);
    acc += vec3(0.85, 0.92, 1.0) * tail * exp(-w * w / 4e-6) * sin(u * 3.14159) * 7.0 * step(along, head + 0.0015);
  }
  return acc;
}

// Aurora curtains: tall, folded drapes with a bright lower edge, standing along two stretches of sky.
vec3 aurora(vec3 d, float t){
  float h = d.y;
  float az = atan(d.z, d.x);
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float centre = 1.1 + fk * 2.5 + 0.25 * sin(t * 0.02 + fk);
    float da = atan(sin(az - centre), cos(az - centre));
    float span = smoothstep(1.4, 0.3, abs(da));
    if (span <= 0.0) continue;
    float fold = sin(da * 4.0 + t * 0.11 + fk * 1.7) * 0.5 + sin(da * 9.0 - t * 0.07 + h * 4.0) * 0.25;
    float u = h - (0.1 + fk * 0.08 + fold * 0.05);
    float lean = da + 0.3 * sin(u * 5.0 + t * 0.09 + fk) + 0.3 * fold;
    float rays = 0.4 + 0.6 * vn(vec2(lean * 40.0 + t * 0.3, fk * 7.0 + u * 1.5));
    rays *= 0.65 + 0.35 * sin(lean * 96.0 + vn(vec2(lean * 7.0, t * 0.2)) * 6.0);
    float edge = smoothstep(-0.012, 0.02, u);
    float tall = exp(-max(u, 0.0) * (2.6 + 2.0 * fk));
    float pulse = 0.6 + 0.4 * sin(t * 0.4 + lean * 3.0 + fk * 2.0 + u * 6.0);
    vec3 c = mix(vec3(0.22, 1.0, 0.5), vec3(0.68, 0.34, 1.0), smoothstep(0.12, 0.8, u + fk * 0.1));
    c = mix(c, vec3(0.62, 1.0, 0.85), exp(-max(u, 0.0) * 38.0) * 0.7);
    acc += c * (edge * tall * rays * pulse * span);
  }
  return acc * smoothstep(0.0, 0.06, h);
}

// Candy rainbow: a wide, saturated primary bow and a faint secondary, round the point opposite the sun.
vec3 rainbow(vec3 d, out float amount){
  vec3 anti = -uSunDir;
  float ang = acos(clamp(dot(d, anti), -1.0, 1.0));
  float t = (ang - 0.62) / 0.15;
  amount = 0.0;
  vec3 c = vec3(0.0);
  if (t > 0.0 && t < 1.0) {
    c = clamp(abs(fract((1.0 - t) * 0.82 + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    c = mix(c, vec3(1.0), 0.25);
    amount = sin(t * 3.14159);
  }
  float t2 = (ang - 0.88) / 0.12;
  if (t2 > 0.0 && t2 < 1.0) {
    vec3 c2 = clamp(abs(fract(t2 * 0.82 + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    c = mix(c, mix(c2, vec3(1.0), 0.35), 0.5);
    amount = max(amount, sin(t2 * 3.14159) * 0.3);
  }
  return c;
}

// ---------------------------------------------------------------------------------------------
// Space: a gas giant with rings, lit by the sun, and nebulae.
// ---------------------------------------------------------------------------------------------
vec3 ringedPlanet(vec3 d, vec3 col){
  vec3 pc = normalize(vec3(-0.62, 0.3, -0.72));
  float R = 0.115;
  vec3 N = normalize(vec3(0.28, 0.9, 0.34));
  vec3 L = uSunDir;
  // Ray (origin 0, direction d) against the sphere at pc.
  float b = dot(d, pc);
  float disc = b * b - (1.0 - R * R);
  float tS = 1e9;
  if (disc > 0.0) tS = b - sqrt(disc);
  // Ring plane through the planet.
  float dn = dot(d, N);
  float tR = 1e9, rho = 0.0;
  if (abs(dn) > 1e-4) {
    float t = dot(pc, N) / dn;
    if (t > 0.0) { vec3 q = d * t - pc; rho = length(q) / R; tR = t; }
  }
  bool onRing = tR < 1e8 && rho > 1.4 && rho < 2.45;
  // Planet
  vec3 pcol = col;
  bool hitP = tS < 1e8 && tS > 0.0;
  if (hitP) {
    vec3 hp = d * tS;
    vec3 nrm = normalize(hp - pc);
    float lat = dot(nrm, N);
    float bands = sin(lat * 11.0 + 1.5 * vn(vec2(lat * 5.0, 1.0)) + 0.6 * sin(nrm.x * 6.0 + lat * 3.0)) * 0.4999 + 0.5;
    vec3 base = mix(vec3(0.86, 0.62, 0.42), vec3(0.98, 0.9, 0.74), bands);
    base = mix(base, vec3(0.62, 0.36, 0.38), smoothstep(0.55, 0.9, vn(vec2(lat * 9.0 + 3.0, atan(nrm.z, nrm.x) * 2.0))) * 0.45);
    float lit = smoothstep(-0.08, 0.5, dot(nrm, L));
    // The ring's shadow across the planet.
    float ts = -dot(hp - pc, N) / (dot(L, N) + 1e-5);
    if (ts > 0.0) { vec3 qs = (hp - pc) + L * ts; float rs = length(qs) / R; if (rs > 1.4 && rs < 2.45) lit *= 0.35; }
    float rim = pow(1.0 - clamp(dot(nrm, -d), 0.0, 1.0), 3.0);
    pcol = base * (0.04 + lit * 1.5) + vec3(0.45, 0.6, 1.0) * rim * 0.25 * lit;
    col = pcol;
  }
  if (onRing && (tR < tS || !hitP)) {
    float bandR = 0.5 + 0.5 * sin(rho * 62.0) * sin(rho * 23.0 + 1.0);
    float gap = smoothstep(0.012, 0.0, abs(rho - 1.95));
    float a = (0.35 + 0.55 * bandR) * (1.0 - gap) * smoothstep(1.4, 1.5, rho) * smoothstep(2.45, 2.35, rho);
    vec3 rp = d * tR;
    // The planet's shadow falls across the far side of the ring.
    vec3 rc = rp - pc;
    float sb = dot(rc, L);
    float sh = 1.0;
    if (sb < 0.0) { float dd = length(rc - L * sb); sh = smoothstep(R * 0.9, R * 1.05, dd); }
    vec3 rc2 = mix(vec3(0.7, 0.62, 0.5), vec3(0.95, 0.86, 0.72), bandR);
    col = mix(col, rc2 * (0.1 + 1.2 * sh), a * 0.9);
  }
  return col;
}

// ---------------------------------------------------------------------------------------------
// The old painted cumulus (Low, Medium, and the reflection map).
// ---------------------------------------------------------------------------------------------
float cloud(vec2 uv){
  vec2 w = vec2(fbm(uv * 0.7 + 3.1), fbm(uv * 0.7 - 5.7));
  vec2 q = uv + (w - 0.5) * 1.6;
  q.x *= mix(1.0, 0.32, uLayered);
  float base = fbm(q);
  float billow = 1.0 - abs(vn(q * 3.1) * 2.0 - 1.0);
  return base + billow * 0.12;
}

void main(){
  vec3 d = normalize(vP);
  float h = d.y;
  float s = max(dot(d, uSunDir), 0.0);
  float sunH = uSunDir.y;
  // 1 with the sun on the horizon, 0 well up.
  float low = 1.0 - smoothstep(0.08, 0.5, sunH);
  float toward = dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-4)) * 0.5 + 0.5;

  // Gradient: horizon -> mid -> zenith, a brighter haze band at the horizon, a deeper zenith.
  vec3 col = mixG(uBottom, uMid, smoothstep(-0.02, 0.24, h));
  col = mixG(col, uTop, smoothstep(0.16, 0.9, h));
  col = mix(col, col * vec3(0.9, 0.93, 1.0), smoothstep(0.5, 1.0, h) * 0.35);
  col = mix(col, uBottom * 1.05, smoothstep(0.09, 0.0, abs(h)) * 0.5);
  if (h < 0.0) col = mix(uBottom, uBottom * 0.92, smoothstep(0.0, -0.3, h));

  // The light in the sky: a glow along the horizon on the sun's side that gets longer and warmer as
  // the sun drops, a wide aureole, and a cooler, dimmer sky opposite.
  vec3 glowCol = mix(uSunColor, uSunColor * vec3(1.0, 0.7, 0.55), low * 0.6);
  float hglow = exp(-max(h, 0.0) * mix(7.0, 11.0, low));
  col += glowCol * pow(toward, mix(3.0, 1.6, low)) * hglow * (0.2 + 0.22 * low) * uHalo;
  col *= mix(0.9, 1.0, toward);
  col += vec3(1.0, 0.55, 0.62) * uHalo * 0.09 * (1.0 - toward) * (1.0 - toward) * exp(-sq((h - 0.07) / 0.08)) * low;

  if (uMoon < 0.5) {
    // Sun: soft-edged disc, a tight corona, a wide warm glow.
    float disc = smoothstep(0.99935, 0.99975, s);
    col += uSunColor * (disc * 7.0 + pow(s, 280.0) * 1.1 * uHalo + pow(s, 36.0) * 0.42 * uHalo + pow(s, 5.0) * 0.2 * uHalo);
  } else {
    // Moon: a lit sphere (a gibbous phase) with dim maria, and a faint halo ring.
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDir));
    vec3 mu = cross(uSunDir, mr);
    vec2 q = vec2(dot(d, mr), dot(d, mu)) / (0.027 * uMoonSize);
    float rr = length(q);
    vec3 mc = uSunColor * 1.0;
    if (rr < 1.15 && s > 0.99) {
      vec3 nrm = vec3(q, sqrt(max(1.0 - rr * rr, 0.0)));
      // (The lagoon's big moon is full.)
      vec3 Lm = normalize(vec3(0.8, 0.35, uMoonSize > 1.5 ? 4.0 : 0.5));
      float lit = smoothstep(-0.05, 0.18, dot(nrm, Lm));
      float mare = smoothstep(0.38, 0.62, fbm3(vec3(q * 1.3, 2.0) + 5.0));
      float crater = smoothstep(0.78, 0.9, vn(q * 7.0));
      float alb = 0.62 + 0.38 * mare - 0.12 * crater;
      float edge = smoothstep(1.0, 0.93, rr);
      // (A big moon shows its face: not so bright that it burns out.)
      if (uMoonSize > 1.5) alb = 0.34 + 0.62 * mare - 0.14 * crater;
      col = mix(col, mc * alb * (0.07 + lit * (uMoonSize > 1.5 ? 1.0 : 2.6)), edge);
    }
    col += mc * (pow(s, 600.0) * 1.2 / (uMoonSize * uMoonSize) + pow(s, 60.0) * 0.3 + pow(s, 7.0) * 0.07) * uHalo;
    // 22 degree halo.
    float ring = exp(-sq((acos(clamp(s, -1.0, 1.0)) - 0.384) / 0.03));
    col += mc * ring * 0.05 * uHalo;
  }

  if (uExtra > 2.5) {
    // Space: nebulae, the galaxy band, a ringed planet and stars.
    float neb = fbm3(d * 2.1 + 7.0);
    float neb2 = fbm3(d * 3.6 - 3.0 + uTime * 0.002);
    vec3 nebCol = mix(uCloudShade, uCloudLit, smoothstep(0.4, 0.7, neb2));
    col += nebCol * smoothstep(0.42, 0.8, neb) * 0.5;
    col += mix(vec3(0.15, 0.55, 0.9), vec3(0.9, 0.3, 0.7), neb2) * pow(smoothstep(0.5, 0.78, fbm3(d * 5.5 + 11.0)), 2.0) * 0.22;
    float band;
    col += milkyWay(d, band) * 1.4;
    col += stars(d, uTime, 1.0, band);
    col = ringedPlanet(d, col);
  } else {
    if (uStars > 0.01 && h > -0.05) {
      float band;
      vec3 mw = milkyWay(d, band);
      float vis = smoothstep(-0.02, 0.2, h) * uStars;
      // The moon's glow and the haze wash the faint starlight out.
      float wash = 1.0 - 0.8 * smoothstep(0.0, 0.5, pow(s, 12.0) * 2.5) * uMoon;
      col += (mw * 1.15 * smoothstep(0.35, 1.0, uStars) + stars(d, uTime, uStars, band)) * vis * wash;
      if (uStars > 0.7) col += shootingStar(d, uTime) * vis;
    }
    if (h > -0.02) {
      vec2 uv = d.xz / (max(h, 0.0) + 0.14) * 0.95;
      vec2 drift = vec2(uTime * 0.006, uTime * 0.002);

      // High cirrus streaks.
      if (uCirrus > 0.0) {
        vec2 cp = uv * vec2(0.35, 1.6) + drift * 1.6;
        float ci = smoothstep(0.55, 0.85, fbm(cp + 11.0)) * smoothstep(0.02, 0.3, h);
        col = mix(col, uCloudLit, ci * 0.45 * uCirrus);
      }

      if (uExtra > 1.5 && uAurora > 0.01) col += aurora(d, uTime) * uAurora * 1.15;

      if (uExtra > 0.5 && uExtra < 1.5) {
        float am;
        vec3 rb = rainbow(d, am);
        col = mix(col, rb * 1.05, am * 0.36 * smoothstep(0.0, 0.2, h) * (1.0 - uStars));
      }

      // Painted cumulus (when the volumetric slab is off).
      if (uClouds > 0.0) {
        vec2 p = uv * 0.55 + drift;
        float c = cloud(p);
        float edge = 0.62 - uClouds * 0.2;
        float cov = smoothstep(edge, edge + 0.12, c);
        cov *= smoothstep(-0.01, 0.12, h) * (0.75 + 0.25 * smoothstep(0.9, 0.3, h));
        if (cov > 0.001) {
          vec2 toSun = normalize(uSunDir.xz + 1e-4) * 0.09;
          float occl = cloud(p + toSun) - c;
          float lit = clamp(0.62 - occl * 4.5, 0.0, 1.0);
          lit *= mix(0.75, 1.1, smoothstep(edge, edge + 0.35, c));
          lit = smoothstep(0.1, 0.9, lit);
          vec3 litCol = uCloudLit * mix(vec3(1.02, 0.86, 0.9), vec3(1.06, 1.0, 0.92), toward);
          vec3 cc = mix(uCloudShade * mix(0.85, 1.05, toward), litCol, lit);
          float thin = 1.0 - smoothstep(edge, edge + 0.1, c);
          cc += uSunColor * (pow(s, 4.0) * thin * 0.7 + pow(s, 24.0) * 0.5);
          cc = mix(cc, uBottom, smoothstep(0.18, 0.0, h) * 0.55);
          col = mix(col, cc, cov);
        }
      }
    }
  }

  // Volumetric clouds, drawn in a small picture by clouds.ts and found again by direction.
  if (uCloudOn > 0.5) {
    vec4 cp = uCloudVP * vec4(d, 0.0);
    if (cp.w > 0.0) {
      vec2 cuv = cp.xy / cp.w * 0.5 + 0.5;
      if (cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) {
        vec4 cl = texture2D(uCloudTex, cuv);
        col = col * (1.0 - cl.a) + cl.rgb;
      }
    }
  }

  #ifndef ENV
  // Dither: a triangular noise about one 8-bit step, so smooth gradients do not band.
  float g1 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float g2 = fract(52.9829189 * fract(dot(gl_FragCoord.yx + 17.0, vec2(0.06711056, 0.00583715))));
  col *= 1.0 + (g1 + g2 - 1.0) * 0.016;
  #endif
  // One invalid pixel would spread through the whole reflection map, so never let one out.
  gl_FragColor = vec4(min(max(col, vec3(0.0)), vec3(60.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The tier knobs the dome reads. */
export interface SkyTier {
  clouds: 0 | 1 | 2;
  skyDetail: number;
}

const WIND = BREEZE.clone().normalize();

/**
 * The sky dome and its clouds. The renderer owns one, adds `mesh` to the scene and calls
 * `setTier`, `applyTheme` and `update`.
 */
export class SkyDome {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private readonly clouds: Clouds;
  private readonly light: CloudLight = {
    sunDir: new THREE.Vector3(),
    haze: new THREE.Color(),
    shade: new THREE.Color(),
    lit: new THREE.Color(),
  };
  private tier: SkyTier = { clouds: 0, skyDetail: 5 };
  private style: CloudStyle | null = null;
  private volumetric = false;
  private paintedCover = 0;
  private paintedCirrus = 0;
  private dense = false;
  private gl: THREE.WebGLRenderer | null = null;
  /** Metres the clouds have drifted along the breeze, and how far their shapes have changed. */
  private distance = 0;
  private evolve = 0;
  /** How much the clouds dim the ground's sun, 0..1 (cloud shadows agree with the sky). */
  shadow = 0;
  /** The clouds drift and change shape (off with the moving-sun setting). */
  driftOn = true;
  /** Reduced motion: stars, aurora and clouds all stand still. */
  reducedMotion = false;
  /** Seconds of animation time (stands still with reduced motion). */
  private clock = 0;

  /** @param sunDir the renderer's sun direction, shared (it moves while you play). */
  constructor(sunDir: THREE.Vector3) {
    this.light.sunDir = sunDir;
    this.clouds = new Clouds(this.light);
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color('#5fb4ff') },
        uMid: { value: new THREE.Color('#9fd2ff') },
        uBottom: { value: new THREE.Color('#e8f6ff') },
        uSunDir: { value: sunDir },
        uSunColor: { value: new THREE.Color('#fff4dc') },
        uHalo: { value: 0.35 },
        uCloudLit: { value: new THREE.Color('#ffffff') },
        uCloudShade: { value: new THREE.Color('#a9b7e0') },
        uClouds: { value: 0.55 },
        uLayered: { value: 0 },
        uCirrus: { value: 0.5 },
        uExtra: { value: 0 },
        uTime: { value: 0 },
        uDetail: { value: 5 },
        uMoon: { value: 0 },
        uMoonSize: { value: 1 },
        uStars: { value: 0 },
        uAurora: { value: 0 },
        ...this.clouds.uniforms,
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), this.material);
    // After everything solid, so the depth test spares the shader every pixel a hill or tree covers
    // (the dome sits on the far plane). Transparent things are drawn later still.
    this.mesh.renderOrder = 900;
    this.mesh.frustumCulled = false;
  }

  /** Quality: the cloud tier and noise octaves. Also after a context restore (noise is redrawn). */
  setTier(gl: THREE.WebGLRenderer, tier: SkyTier): void {
    this.gl = gl;
    this.tier = tier;
    this.material.uniforms.uDetail.value = tier.skyDetail;
    this.clouds.setTier(gl, tier.clouds);
    this.applyClouds();
  }

  /** Colours, sun and clouds for a theme in its mood (`theme` is already the golden-hour theme). */
  applyTheme(theme: Theme, look: GoldenLook): void {
    const u = this.material.uniforms;
    const kit = theme.decorKit;
    const st = SKY[kit];
    const mood = kit === 'space' ? 'night' : (theme.mood ?? 'golden');
    const ms = MOOD_SKY[mood];
    this.dense = theme.fogFar < 40;
    u.uTop.value.set(theme.skyTop);
    u.uBottom.value.set(theme.skyBottom);
    u.uMid.value.set(look.skyMid);
    u.uSunColor.value.set(theme.sun);
    u.uHalo.value = st.halo * ms.halo;
    u.uCloudLit.value.set(st.cloudLit);
    u.uCloudShade.value.set(st.cloudShade);
    // Night and storm change the cloud colours too: lit by the moon, or by a grey sky.
    if (mood === 'night' || mood === 'storm') {
      u.uCloudLit.value.lerp(u.uSunColor.value, 0.6);
      u.uCloudShade.value.lerp(u.uMid.value, 0.6);
    }
    // A low sun paints the clouds: burning edges, dusky undersides.
    if (mood === 'golden' || mood === 'dusk' || mood === 'dawn') {
      u.uCloudLit.value.lerp(u.uSunColor.value, 0.7);
      u.uCloudShade.value.lerp(u.uTop.value, 0.35).lerp(u.uMid.value, 0.35);
    }
    this.paintedCover = st.clouds * (mood === 'storm' ? 1.6 : mood === 'night' ? 0.6 : 1);
    if (kit === 'lagoon' && mood === 'night') this.paintedCover = 0;
    this.paintedCirrus = st.cirrus * (mood === 'storm' ? 0.2 : 1);
    u.uLayered.value = mood === 'storm' ? 0.6 : st.layered;
    u.uExtra.value = st.extra;
    u.uMoon.value = ms.moon && kit !== 'space' ? 1 : 0;
    u.uMoonSize.value = look.moon?.size ?? 1;
    u.uStars.value = kit === 'space' ? 1 : ms.stars;
    u.uAurora.value = st.extra === 2 ? ms.aurora : 0;

    // Light on the clouds: the sun's tint on white (dimmer by night and under storm), and the
    // sky's own colours for the shaded sides.
    const L = this.light;
    L.haze.set(theme.skyBottom);
    const sun = new THREE.Color(theme.sun);
    sun.multiplyScalar(1 / Math.max(sun.r, sun.g, sun.b, 0.01));
    L.lit.set('#ffffff').lerp(sun, mood === 'night' ? 0.6 : mood === 'day' || mood === 'storm' ? 0.4 : 0.88).multiplyScalar(1.3 * ms.light);
    L.shade.set(st.cloudShade).lerp(u.uMid.value, mood === 'night' || mood === 'storm' ? 0.7 : 0.4);
    if (mood === 'night') L.shade.multiplyScalar(0.4);
    else if (mood === 'storm') L.shade.multiplyScalar(0.55);
    this.style = kit === 'space' ? null : cloudStyleFor(kit, mood);
    this.shadow = this.style ? Math.min(look.clouds, 0.15 + 0.5 * this.style.cover) * (mood === 'storm' ? 0.55 : 1) : 0;

    if (this.dense) {
      // Heavy fog (the Fog Bank omen): the sky itself turns to fog, so the course cannot be read
      // against it.
      for (const k of ['uTop', 'uMid', 'uBottom'] as const) u[k].value.set(theme.fog);
      u.uSunColor.value.set(theme.fog).multiplyScalar(0.15);
      this.paintedCover = 0;
      this.paintedCirrus = 0;
      u.uExtra.value = 0;
      u.uStars.value = 0;
      u.uMoon.value = 0;
      u.uAurora.value = 0;
      this.shadow = 0;
    }
    this.applyClouds();
  }

  private applyClouds(): void {
    const u = this.material.uniforms;
    this.volumetric = this.tier.clouds > 0 && !this.dense && !!this.style && this.style.cover > 0;
    // Painted cumulus only where there is no volumetric slab.
    u.uClouds.value = this.volumetric || this.dense ? 0 : this.paintedCover;
    u.uCirrus.value = this.paintedCirrus;
    this.clouds.setStyle(this.volumetric ? this.style : null);
  }

  /** Advances the sky's own clock and clouds. */
  update(dt: number, time: number): void {
    if (!this.reducedMotion) this.clock = time;
    if (this.driftOn && !this.reducedMotion) {
      this.distance += BREEZE.length() * (this.style?.speed ?? 0) * dt;
      this.evolve += dt * 0.0006;
    }
    this.material.uniforms.uTime.value = this.clock;
    this.clouds.setMotion(this.distance, this.evolve, WIND);
  }

  /** A copy of the dome for the reflection map: painted clouds, no volumetric picture, no dither. */
  envMaterial(): THREE.ShaderMaterial {
    const m = this.material.clone();
    m.uniforms = THREE.UniformsUtils.clone(this.material.uniforms);
    m.uniforms.uSunDir.value = this.light.sunDir.clone();
    m.uniforms.uCloudOn.value = 0;
    m.uniforms.uClouds.value = this.dense ? 0 : this.paintedCover * 0.9;
    m.uniforms.uCirrus.value = this.paintedCirrus;
    m.uniforms.uDetail.value = 3;
    m.defines = { ENV: '' };
    return m;
  }

  dispose(): void {
    this.clouds.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
    void this.gl;
  }
}
