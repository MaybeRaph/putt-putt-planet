/**
 * GLSL shared by the water shaders (ponds, ocean): hashes and noise, wave slopes, caustics, the
 * sky seen in the water, absorption and the helpers that read the scene copy (see scenePass.ts).
 * Lengths are metres; colours are linear.
 */

export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
// Value noise with its slope: xyz = value, d/dx, d/dy.
vec3 vnd(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f);
  float a = h21(i), b = h21(i+vec2(1,0)), c = h21(i+vec2(0,1)), d = h21(i+vec2(1,1));
  float k = a - b - c + d;
  return vec3(a + (b-a)*u.x + (c-a)*u.y + k*u.x*u.y, du * vec2((b-a) + k*u.y, (c-a) + k*u.x));
}
// Jittered cells: x, y = distance to the nearest and second nearest centre, z = id of the nearest,
// rv = vector to the nearest centre.
vec3 cells(vec2 p, out vec2 rv){
  vec2 ip = floor(p), fp = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0; vec2 best = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + h22(ip + g) - fp;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(ip + g + 7.7); best = r; }
    else if (d < d2) d2 = d;
  }
  rv = best;
  return vec3(sqrt(d1), sqrt(d2), id);
}
`;

/**
 * Slow swells (wavelengths from a few metres down to 1.5 m) and fine ripples (10 to 70 cm, in
 * gusting patches): both as the surface's slope d(height)/d(x, z).
 */
export const WAVES_GLSL = /* glsl */ `
vec2 swell(vec2 p, float t){
  vec2 g = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float a = 0.9 + fi * 1.7;
    vec2 d = vec2(cos(a), sin(a));
    float k = 1.3 + fi * 0.9;
    float ph = dot(d, p) * k + t * (0.55 + 0.2 * fi) + 1.7 * sin(dot(p, vec2(d.y, -d.x)) * 0.6 + fi);
    g += d * (k * 0.0135 * cos(ph));
  }
  return g;
}
vec2 ripples(vec2 p, float t){
  float gust = 0.4 + 0.6 * smoothstep(0.25, 0.75, vn(p * 0.28 + vec2(t * 0.04, -t * 0.03)));
  vec2 g = vnd(p * 1.5 + vec2(t * 0.20, t * 0.11)).yz * (1.5 * 0.034);
  g += vnd(p * 3.7 - vec2(t * 0.31, -t * 0.12) + 4.1).yz * (3.7 * 0.0125);
  g += vnd(p * 8.9 + vec2(-t * 0.42, t * 0.5) + 9.7).yz * (8.9 * 0.0042) * gust;
  return g;
}
`;

/**
 * Caustics: bright folded threads that drift and breathe. `blur` (0..1) softens them with depth,
 * as the light has spread by the time it reaches the bed.
 */
export const CAUSTICS_GLSL = /* glsl */ `
float caustics(vec2 q, float t, float blur){
  float a = 0.0;
  vec2 w = vec2(vn(q * 0.55 + t * 0.13), vn(q * 0.55 + 7.3 - t * 0.11)) * 2.2;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 o = vec2(sin(t * 0.31 + fi * 2.1), cos(t * 0.27 + fi * 1.3)) * 0.7;
    float n = vn((q + w) * (1.15 + fi * 0.62) + o + fi * 5.3);
    a += pow(1.0 - abs(n * 2.0 - 1.0), mix(7.0, 2.5, blur));
  }
  return a;
}
`;

/** Reading the scene copy: the world point behind a pixel. Needs uniforms scOn/scTex/scRes and uProj. */
export const SCENE_WORLD_GLSL = /* glsl */ `
uniform vec2 uProj;
vec3 scWorld(vec2 uv, float d){
  vec2 ndc = uv * 2.0 - 1.0;
  vec3 vp = vec3(ndc.x * d / uProj.x, ndc.y * d / uProj.y, -d);
  return cameraPosition + vp * mat3(viewMatrix);
}
`;
