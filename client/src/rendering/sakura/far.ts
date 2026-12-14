import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { fbm, noise2, ridged, smoothstep } from '../noise';
import { lookFor, sunAt } from '../lighting';
import type { Valley } from './valley';
import { hazeMaterial, makeHaze, type Haze } from './haze';

/**
 * Everything far (beyond about 100 m): the ring of land out to the horizon, the mountain, the
 * lake and its reflection. Big clean shapes: colours are painted into the vertices, the light is
 * baked into the mountain (the picture of it on the water is then just the same mesh turned upside
 * down), and the haze does the rest.
 */

const col = (hex: string) => new THREE.Color(hex);

/** Sunlight and sky light as the baked parts of the picture see them. */
interface Baked {
  sun: THREE.Vector3;
  sunCol: THREE.Color;
  sky: THREE.Color;
  ground: THREE.Color;
  /** How strong the sun is against the sky light. */
  k: number;
}

function bakedLight(theme: Theme): Baked {
  const look = lookFor(theme);
  return {
    sun: sunAt(theme, null),
    sunCol: col(look.sun).multiplyScalar(look.sunIntensity / Math.PI),
    sky: col(look.ambient).multiplyScalar(0.55 + look.fill * 0.5),
    ground: col(look.bounce).multiplyScalar(0.42),
    k: 1,
  };
}

/** Light on a surface with normal n, as a colour factor. */
function lightOn(b: Baked, nx: number, ny: number, nz: number, out: THREE.Color): THREE.Color {
  const hemi = ny * 0.5 + 0.5;
  const sun = Math.max(0, nx * b.sun.x + ny * b.sun.y + nz * b.sun.z);
  out.r = b.ground.r + (b.sky.r - b.ground.r) * hemi + b.sunCol.r * sun;
  out.g = b.ground.g + (b.sky.g - b.ground.g) * hemi + b.sunCol.g * sun;
  out.b = b.ground.b + (b.sky.b - b.ground.b) * hemi + b.sunCol.b * sun;
  return out;
}

// ── the ring of land ───────────────────────────────────────────────────────────────────────

const PAL = {
  meadowA: col('#74a548'),
  meadowB: col('#93bd5c'),
  forestA: col('#3d6c3d'),
  forestB: col('#52803f'),
  pine: col('#2b5a45'),
  blossom: col('#eaa9c1'),
  rock: col('#7d7683'),
  shore: col('#506b4a'),
  tea: col('#4d8c3f'),
  bare: col('#8b6c4d'),
  field: col('#b9b45a'),
};

export interface Ring {
  lit: THREE.Mesh;
  mirror: THREE.Mesh;
  dispose: () => void;
}

/** The ground colour of the far land, before any light. */
function landAlbedo(v: Valley, x: number, z: number, h: number, steep: number, out: THREE.Color): THREE.Color {
  const elev = h - v.groundY;
  const [a, b] = v.local(x, z);
  const n1 = fbm(x * 0.03, z * 0.03, 3, 3);
  const n2 = noise2(x * 0.09, z * 0.09, 8);
  out.copy(PAL.meadowA).lerp(PAL.meadowB, n1);
  // Hills wear woods: spring greens, with the odd pine, and patches of blossom among them.
  const wood = THREE.MathUtils.clamp(smoothstep(1.5, 9, elev) + smoothstep(90, 150, Math.hypot(a, b)) * 0.6, 0, 1);
  const forest = tmpA.copy(PAL.forestA).lerp(PAL.forestB, n2).lerp(PAL.pine, smoothstep(0.55, 0.8, fbm(x * 0.02, z * 0.02, 2, 21)) * 0.8);
  out.lerp(forest, wood * 0.92);
  const bl = smoothstep(0.6, 0.72, fbm(x * 0.045 + 9, z * 0.045, 3, 31));
  out.lerp(PAL.blossom, bl * wood * 0.62);
  // Reedy shallows round the lake.
  const lk = v.lakeDepth(a, b);
  out.lerp(PAL.shore, smoothstep(-10, 0, lk) * 0.75);
  // Steep ground shows rock.
  out.lerp(PAL.rock, smoothstep(0.62, 0.9, steep) * 0.8);
  // Tea terraces: rows of clipped green between bare earth and stone walls.
  const T = v.terraceHill;
  const dt = Math.hypot(a - T.a, b - T.b);
  if (dt < 84) {
    const on = 1 - smoothstep(66, 84, dt);
    const tread = Math.floor(elev / 2.2);
    const stripe = 0.5 + 0.5 * Math.sin((a * 0.9 + b * 0.9) * 2.1 + tread);
    const tea = tmpA.copy(PAL.tea).lerp(PAL.bare, 0.25 + 0.4 * (tread % 2)).multiplyScalar(0.85 + 0.2 * stripe);
    out.lerp(tea, on * (1 - smoothstep(0.55, 0.85, steep)) * 0.95);
  }
  // Fields along the far shore.
  if (a > 236 && lk < 0 && elev < 6) out.lerp(PAL.field, smoothstep(0.55, 0.7, n1) * 0.5);
  return out.multiplyScalar(0.94 + 0.12 * n2);
}
const tmpA = new THREE.Color();

/** The land from about 100 m to the horizon, in a polar grid (fine near, coarse far). */
export function buildRing(v: Valley, theme: Theme, detail: number, haze: Haze): Ring {
  const nt = detail >= 3 ? 288 : detail >= 1 ? 192 : 120;
  const nr = detail >= 3 ? 60 : detail >= 1 ? 40 : 24;
  const r0 = 96,
    r1 = 560;
  const w = nt + 1;
  const pos = new Float32Array((nr + 1) * w * 3);
  const colA = new Float32Array((nr + 1) * w * 3);
  const idx: number[] = [];
  const cx = v.world(0, 0)[0],
    cz = v.world(0, 0)[1];
  const lowest = v.lakeY - 5;
  const hs = new Float32Array((nr + 1) * w);
  for (let j = 0; j <= nr; j++) {
    const r = r0 * Math.pow(r1 / r0, j / nr);
    for (let i = 0; i <= nt; i++) {
      const th = (i / nt) * Math.PI * 2;
      const x = cx + Math.cos(th) * r,
        z = cz + Math.sin(th) * r;
      // The lake's depths are never drawn here (the water hides them, and the mirror needs room).
      const h = Math.max(lowest, v.heightAt(x, z));
      const k = (j * w + i) * 3;
      pos[k] = x;
      pos[k + 1] = h;
      pos[k + 2] = z;
      hs[j * w + i] = h;
    }
  }
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < nt; i++) {
      const a = j * w + i,
        b = a + 1,
        c = a + w,
        d = c + 1;
      // The deep water is left a hole.
      if (hs[a] <= lowest + 0.01 && hs[b] <= lowest + 0.01 && hs[c] <= lowest + 0.01 && hs[d] <= lowest + 0.01) continue;
      idx.push(a, b, c, b, d, c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  // Close the seam where the grid wraps round.
  for (let j = 0; j <= nr; j++) {
    const a = j * w,
      b = j * w + nt;
    const nx = nrm.getX(a) + nrm.getX(b),
      ny = nrm.getY(a) + nrm.getY(b),
      nz = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(a, nx / l, ny / l, nz / l);
    nrm.setXYZ(b, nx / l, ny / l, nz / l);
  }
  const c = new THREE.Color();
  const baked = bakedLight(theme);
  const lit = new THREE.Color();
  const bakedCol = new Float32Array(colA.length);
  for (let i = 0; i < hs.length; i++) {
    const x = pos[i * 3],
      z = pos[i * 3 + 2],
      h = pos[i * 3 + 1];
    const steep = 1 - nrm.getY(i);
    landAlbedo(v, x, z, h, steep, c);
    colA[i * 3] = c.r;
    colA[i * 3 + 1] = c.g;
    colA[i * 3 + 2] = c.b;
    lightOn(baked, nrm.getX(i), nrm.getY(i), nrm.getZ(i), lit);
    bakedCol[i * 3] = c.r * lit.r;
    bakedCol[i * 3 + 1] = c.g * lit.g;
    bakedCol[i * 3 + 2] = c.b * lit.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  // The reflection shares the grid but wears its light baked in.
  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', geo.attributes.position);
  mgeo.setAttribute('color', new THREE.BufferAttribute(bakedCol, 3));
  mgeo.setIndex(geo.index);

  const litMat = hazeMaterial(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      // The near terrain (lit the same way) wins wherever the two overlap.
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 6,
    }),
    haze,
    'ring',
  );
  const mirrorMat = hazeMaterial(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide }), mirrorHaze(haze), 'ringM');
  const mesh = new THREE.Mesh(geo, litMat);
  mesh.name = 'far-land';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  const mirror = new THREE.Mesh(mgeo, mirrorMat);
  mirror.name = 'far-land-reflection';
  mirror.frustumCulled = false;
  mirror.position.y = 2 * v.lakeY;
  mirror.scale.y = -1;
  return {
    lit: mesh,
    mirror,
    dispose: () => {
      geo.dispose();
      mgeo.dispose();
      litMat.dispose();
      mirrorMat.dispose();
    },
  };
}

/** The same haze, seen from above the water: heights count from the mirror image. */
function mirrorHaze(h: Haze): Haze {
  const u: Record<string, THREE.IUniform> = { ...h.uniforms, uMirror: { value: 1 } };
  return { uniforms: u };
}

// ── the mountain ───────────────────────────────────────────────────────────────────────────

export interface Range {
  mesh: THREE.Mesh;
  mirror: THREE.Mesh;
  dispose: () => void;
}

/**
 * Our own Fuji: a perfect cone with a gently dished crater, concave slopes that flare into the
 * foothills, gullies running down its sides, and a cap of snow reaching lower in the gullies. The
 * light is painted in, so the lit flank glows and the shaded one goes cool and blue.
 */
export function buildRange(v: Valley, theme: Theme, detail: number, haze: Haze): Range {
  const F = v.fuji;
  const [fx, fz] = v.world(F.a, F.b);
  const nt = detail >= 3 ? 320 : detail >= 1 ? 200 : 120;
  const nr = detail >= 3 ? 72 : detail >= 1 ? 48 : 28;
  const w = nt + 1;
  const pos = new Float32Array((nr + 1) * w * 3);
  const cols = new Float32Array((nr + 1) * w * 3);
  const base = v.lakeY - 6;
  const yaw = v.yawA;
  const H = F.h;
  const profile = (t: number): number => {
    // t: 0 at the summit, 1 at the foot.
    const s = 1 - t;
    let y = Math.pow(s, 1.68);
    // The crater: a shallow dish.
    y -= 0.02 * (1 - smoothstep(0, 0.045, t)) * 0.9;
    return y;
  };
  const gully = (th: number, t: number) => {
    // Radial ribs: ridged noise round the cone, finer and shallower lower down.
    const a = ridged(th * 3.1, t * 0.8 + 4, 3, 41);
    const c = noise2(th * 11, t * 2.4, 43);
    return (a - 0.5) * 0.9 + (c - 0.5) * 0.4;
  };
  const sunDir = sunAt(theme, null);
  void sunDir;
  const baked = bakedLight(theme);
  const snow = col('#f6f4ff'),
    snowShade = col('#9aa8e2');
  const rockHi = col('#6a566c'),
    rockLo = col('#47495a'),
    wood = col('#35614b'),
    lowWood = col('#3f6a47');
  const cloud = col('#fff0f0');
  const heightOf = (t: number, th: number): number => {
    const g = gully(th, t);
    return H * profile(t) * (1 + 0.035 * g * smoothstep(0.03, 0.3, t)) + 1.4 * g * smoothstep(0.05, 0.5, t) * (1 - t);
  };
  for (let j = 0; j <= nr; j++) {
    // Denser rings near the summit, where the shape is.
    const tj = Math.pow(j / nr, 0.8);
    for (let i = 0; i <= nt; i++) {
      const th = (i / nt) * Math.PI * 2;
      const rr = tj * F.r;
      // Slightly oval, so it is not a compass drawing.
      const sx = 1 + 0.06 * Math.sin(th * 2 + 0.7),
        sz = 1 - 0.04 * Math.cos(th * 3);
      const x = fx + Math.cos(th) * rr * sx,
        z = fz + Math.sin(th) * rr * sz;
      const [la, lb] = v.local(x, z);
      // Where the cone would stand in the lake it sinks out of sight.
      const sunk = smoothstep(-8, 3, v.lakeDepth(la, lb));
      const y = THREE.MathUtils.lerp(v.groundY + Math.max(heightOf(tj, th), 0), base, sunk) + (tj >= 0.999 ? -12 : 0);
      const k = (j * w + i) * 3;
      pos[k] = x;
      pos[k + 1] = Math.max(base, y);
      pos[k + 2] = z;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < nt; i++) {
      const a = j * w + i,
        b = a + 1,
        c = a + w,
        d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let j = 0; j <= nr; j++) {
    const a = j * w,
      b = j * w + nt;
    const nx = nrm.getX(a) + nrm.getX(b),
      ny = nrm.getY(a) + nrm.getY(b),
      nz = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    nrm.setXYZ(a, nx / l, ny / l, nz / l);
    nrm.setXYZ(b, nx / l, ny / l, nz / l);
  }
  const lit = new THREE.Color(),
    c = new THREE.Color();
  for (let j = 0; j <= nr; j++) {
    const t = Math.pow(j / nr, 0.8);
    for (let i = 0; i <= nt; i++) {
      const th = (i / nt) * Math.PI * 2;
      const k = j * w + i;
      const yn = THREE.MathUtils.clamp((pos[k * 3 + 1] - v.groundY) / H, 0, 1.2);
      // Snow: above a ragged line that drops down the gullies.
      const g = gully(th, 0.35);
      const streak = Math.pow(Math.max(0, noise2(th * 7.5, 0.5, 51) - 0.35) / 0.65, 1.2);
      const line = 0.5 - 0.17 * streak - 0.06 * g + 0.03 * Math.sin(th * 23);
      const snowK = smoothstep(line - 0.012, line + 0.02, yn);
      // Rock above the trees, trees below.
      c.copy(wood).lerp(lowWood, noise2(th * 5, yn * 6, 53));
      c.lerp(rockLo, smoothstep(0.12, 0.3, yn)).lerp(rockHi, smoothstep(0.25, 0.46, yn) * (0.55 + 0.45 * noise2(th * 9, yn * 5, 57)));
      // Light.
      lightOn(baked, nrm.getX(k), nrm.getY(k), nrm.getZ(k), lit);
      c.multiply(lit);
      const sn = tmpA.copy(snowShade).lerp(snow, smoothstep(0.1, 0.7, Math.max(0, nrm.getX(k) * baked.sun.x + nrm.getY(k) * baked.sun.y + nrm.getZ(k) * baked.sun.z)));
      sn.multiply(lit.clone().multiplyScalar(1.1));
      c.lerp(sn, snowK);
      // A band of cloud round the shoulders.
      const band = smoothstep(0.2, 0.27, yn) * (1 - smoothstep(0.3, 0.38, yn)) * smoothstep(0.42, 0.72, fbm(th * 6, yn * 4, 3, 61));
      c.lerp(cloud.clone().multiply(lit).multiplyScalar(1.05), band * 0.7);
      cols[k * 3] = c.r;
      cols[k * 3 + 1] = c.g;
      cols[k * 3 + 2] = c.b;
      void t;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mat = hazeMaterial(new THREE.MeshBasicMaterial({ vertexColors: true }), haze, 'range');
  const mirrorMat = hazeMaterial(new THREE.MeshBasicMaterial({ vertexColors: true }), mirrorHaze(haze), 'rangeM');
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'fuji';
  mesh.frustumCulled = false;
  void yaw;
  const mirror = new THREE.Mesh(geo, mirrorMat);
  mirror.name = 'fuji-reflection';
  mirror.frustumCulled = false;
  mirror.position.y = 2 * v.lakeY;
  mirror.scale.y = -1;
  return {
    mesh,
    mirror,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      mirrorMat.dispose();
    },
  };
}

// ── the lake ───────────────────────────────────────────────────────────────────────────────

export interface Lake {
  group: THREE.Group;
  update: (time: number, camera: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * The lake: a pane of tinted, glittering water over a mirror world (the same far land and mountain
 * upside down, and the sky). Everything about the surface is in here, so the water agent's lake
 * can replace this one function; the mirror world is added by the caller.
 */
export function buildLake(v: Valley, theme: Theme, detail: number): Lake {
  const look = lookFor(theme);
  const sunDir = sunAt(theme, null);
  const size = 1000;
  const geo = new THREE.PlaneGeometry(size, size, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: col(theme.water).multiplyScalar(0.55) },
      uShallow: { value: col(theme.water).lerp(col('#9be0c8'), 0.4) },
      uSunDir: { value: sunDir.clone() },
      uSunCol: { value: col(look.sun) },
      uSkyLow: { value: col(look.skyBottom) },
      uSkyMid: { value: col(look.skyMid) },
      uSkyTop: { value: col(look.skyTop) },
      uDetail: { value: detail },
    },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSunDir; uniform vec3 uSunCol;
      uniform vec3 uSkyLow; uniform vec3 uSkyMid; uniform vec3 uSkyTop; uniform float uDetail;
      varying vec3 vW;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        // Slow swell and fine ripples: only a hint of tilt, so the water stays a mirror.
        vec2 p = vW.xz;
        float n1 = vn(p * 0.35 + vec2(uTime * 0.05, uTime * 0.03));
        float n2 = vn(p * 1.3 + vec2(-uTime * 0.11, uTime * 0.07));
        float n3 = vn(p * 4.0 + vec2(uTime * 0.2, -uTime * 0.13));
        vec2 tilt = (vec2(n1 - 0.5, n2 - 0.5) * 0.020 + vec2(n3 - 0.5, n2 - 0.5) * 0.010) * (0.4 + 0.6 * smoothstep(20.0, 160.0, dist));
        vec3 N = normalize(vec3(tilt.x, 1.0, tilt.y));
        float cosT = clamp(dot(N, V), 0.0, 1.0);
        float fres = 0.04 + 0.96 * pow(1.0 - cosT, 4.0);
        vec3 R = reflect(-V, N);
        // Sun path across the water.
        float s = max(dot(R, uSunDir), 0.0);
        float glint = pow(s, 700.0) * 6.0 + pow(s, 60.0) * (0.25 + 0.55 * n3) + pow(s, 6.0) * 0.12;
        // The water's own colour, a little greener in the shallows.
        vec3 body = mix(uDeep, uShallow, 0.18 * n1);
        // Opaque enough to hide the depths, clear enough to see the mirror world below at a slant.
        float alpha = mix(0.86, 0.30, fres);
        vec3 c = body * alpha + uSunCol * glint * (0.5 + 0.5 * fres);
        // Ripple lines: faint lighter streaks along the water.
        float lines = smoothstep(0.62, 0.9, vn(vec2(p.x * 0.5, p.y * 7.0 + uTime * 0.12)) * vn(p * 0.2 + 4.0));
        c += uSkyLow * lines * 0.07 * fres;
        gl_FragColor = vec4(c, alpha);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'lake';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const group = new THREE.Group();
  group.add(mesh);
  const [cx, cz] = v.world(0, 0);
  mesh.position.set(cx, v.lakeY, cz);

  // The sky in the water: a dome under the surface, painted like the real one (without clouds).
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(470, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uLow: { value: col(look.skyBottom) },
        uMid: { value: col(look.skyMid) },
        uTop: { value: col(look.skyTop) },
        uSunDir: { value: sunDir.clone() },
        uSunCol: { value: col(look.sun).multiplyScalar(0.8) },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLow; uniform vec3 uMid; uniform vec3 uTop; uniform vec3 uSunDir; uniform vec3 uSunCol; varying vec3 vP;
        void main(){
          vec3 d = normalize(vP);
          // This dome hangs under the water: what you see is the sky turned over.
          vec3 r = vec3(d.x, -d.y, d.z);
          float h = max(r.y, 0.0);
          vec3 col = mix(uLow, uMid, smoothstep(-0.02, 0.22, h));
          col = mix(col, uTop, smoothstep(0.18, 0.85, h));
          float s = max(dot(r, uSunDir), 0.0);
          col += uSunCol * (pow(s, 36.0) * 0.4 + pow(s, 5.0) * 0.18);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  dome.name = 'sky-in-water';
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  group.add(dome);
  void detail;
  void ridged;
  return {
    group,
    update: (time, camera) => {
      mat.uniforms.uTime.value = time;
      mesh.position.x = camera.x;
      mesh.position.z = camera.z;
      dome.position.set(camera.x, v.lakeY, camera.z);
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      dome.geometry.dispose();
      (dome.material as THREE.Material).dispose();
    },
  };
}

export { makeHaze };
