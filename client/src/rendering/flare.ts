/**
 * Lens flare and sun dirt, drawn by the composite pass (v2.0). Only when the sun is in the picture
 * (or just outside it) and not hidden: `vis`, from the probe, is how much of it can be seen. All
 * of it is gentle: a soft horizontal glint through the sun, a few pale ghosts along the line
 * through the middle of the picture, and the glow brightening in smudges near the sun, as on a
 * lens that has been in a pocket.
 */
export const FLARE_GLSL = `
  float fh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + 1.0), f.x), f.y); }

  // How strongly the sun is felt: its visibility, fading as it moves off the edge of the picture.
  float sunFelt(vec4 sun, float vis) {
    vec2 off = max(abs(sun.xy - 0.5) - 0.5, 0.0);
    return vis * sun.w * (1.0 - smoothstep(0.0, 0.45, length(off)));
  }

  // Smudges on the lens: glow gains brightness where they are, round the sun only.
  float dirtGain(vec2 uv, vec4 sun, float vis, vec2 res) {
    float k = sunFelt(sun, vis);
    if (k < 0.004) return 1.0;
    float aspect = res.x / res.y;
    vec2 p = (uv - sun.xy) * vec2(aspect, 1.0);
    float near = exp(-dot(p, p) * 1.6);
    float smudge = fn(uv * vec2(7.0, 4.0) + 3.1) * 0.65 + fn(uv * vec2(19.0, 11.0)) * 0.35;
    float scratch = pow(max(0.0, fn(uv * vec2(80.0, 2.0) + 9.0) - 0.62) * 2.6, 2.0);
    return 1.0 + k * near * (smoothstep(0.45, 0.85, smudge) * 1.1 + scratch * 0.8);
  }

  vec3 flare(vec2 uv, vec4 sun, vec3 col, float amount, float vis, vec2 res) {
    float k = sunFelt(sun, vis) * amount;
    if (k < 0.004) return vec3(0.0);
    float aspect = res.x / res.y;
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    vec2 s = (sun.xy - 0.5) * vec2(aspect, 1.0);
    vec2 d = p - s;
    // Glint: a thin streak across the sun, long and faint, tinted a little cool at its ends.
    float streak = exp(-abs(d.y) * 70.0) * exp(-abs(d.x) * 1.7);
    vec3 acc = mix(col, vec3(0.7, 0.85, 1.0), smoothstep(0.1, 0.9, abs(d.x))) * streak * 0.13;
    // A soft ring of light round the sun.
    float rr = length(d);
    acc += col * exp(-pow((rr - 0.075) / 0.018, 2.0)) * 0.05;
    // Ghosts: the sun mirrored through the lens, along the line to the middle of the picture.
    vec2 axis = -s;
    for (int i = 0; i < 4; i++) {
      float t = i == 0 ? 0.4 : i == 1 ? 0.9 : i == 2 ? 1.5 : 2.1;
      float size = i == 0 ? 0.05 : i == 1 ? 0.09 : i == 2 ? 0.035 : 0.12;
      vec3 tint = i == 0 ? vec3(1.0, 0.75, 0.5) : i == 1 ? vec3(0.6, 0.85, 1.0) : i == 2 ? vec3(1.0, 0.6, 0.8) : vec3(0.7, 1.0, 0.8);
      float dd = length(p - (s + axis * t)) / size;
      // A disc with a brighter rim, soft at its edge.
      float g = smoothstep(1.0, 0.82, dd) * (0.35 + 0.65 * smoothstep(0.35, 0.95, dd));
      acc += tint * col * g * (i == 3 ? 0.012 : 0.02);
    }
    return acc * k;
  }
`;
