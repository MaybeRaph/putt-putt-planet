import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Solid, Theme } from '@ppp/shared';
import { canvasTexture, woodTexture } from './materials';
import { clearAir } from './turf';

/**
 * Course rails. Every rail is a body with a rounded cap along the top, dressed for its planet:
 * wood with a honey cap, candy cane, glazed ice, riveted brass, or a neon strip in space. Posts
 * stand at corners and open ends. Purely visual: the physics rail is still the plain box.
 */

type Kit = Theme['decorKit'];

/** How far the cap sticks out past the rail's faces (both sides together). */
const LIP = 0.045;
const CAP_H = 0.095;
/** The cap's top above the rail's top. */
const CAP_RISE = 0.022;

/** Body plus cap in one geometry (`aCap` tells the shader which is which). */
export function railGeometry(
  size: readonly [number, number, number],
  bakePlanks: boolean,
): THREE.BufferGeometry {
  const [sx, sy, sz] = size;
  const r = Math.min(0.06, Math.min(sx, sy, sz) / 2.2);
  const body = new RoundedBoxGeometry(sx, sy, sz, 2, r);
  if (bakePlanks) {
    // Bake the plank repeat into the rail's UVs so every rail shares one material.
    const uv = body.attributes.uv as THREE.BufferAttribute;
    const rx = Math.max(1, Math.max(sx, sz) / 1.4);
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * rx);
  }
  const alongX = sx >= sz;
  const cap = new RoundedBoxGeometry(
    sx + (alongX ? 0.02 : LIP),
    CAP_H,
    sz + (alongX ? LIP : 0.02),
    3,
    CAP_H * 0.46,
  );
  cap.translate(0, sy / 2 - CAP_H / 2 + CAP_RISE, 0);
  for (const [g, v] of [
    [body, 0],
    [cap, 1],
  ] as const) {
    const n = g.attributes.position.count;
    g.setAttribute('aCap', new THREE.BufferAttribute(new Float32Array(n).fill(v), 1));
    // How far each point is from the rail's centreline (for the neon strip and the rivets).
    const p = g.attributes.position as THREE.BufferAttribute;
    const at = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      at[i * 2] = alongX ? p.getX(i) : p.getZ(i);
      at[i * 2 + 1] = alongX ? p.getZ(i) : p.getX(i);
    }
    g.setAttribute('aRail', new THREE.BufferAttribute(at, 2));
  }
  const merged = mergeGeometries([body, cap], false)!;
  body.dispose();
  cap.dispose();
  return merged;
}

interface Look {
  /** Multiplies the theme's wall colour for the rail body. */
  body: number;
  map: 'wood' | 'panels' | 'ice' | null;
  rough: number;
  metal: number;
  cap: string;
  capRough: number;
  capMetal: number;
  /** GLSL painting the cap (diffuseColor already holds the cap colour). */
  paint: string;
  /** GLSL adding glow. */
  glow?: string;
  post: string;
  knob: string[];
}

const LOOKS: Record<Kit, Look> = {
  meadow: {
    body: 1.15,
    map: 'wood',
    rough: 0.82,
    metal: 0,
    cap: '#e3ab68',
    capRough: 0.55,
    capMetal: 0,
    paint: `diffuseColor.rgb *= 0.92 + 0.08 * sin(vRail.x * 5.0 + sin(vRail.y * 60.0) * 1.5) + 0.05 * sin(vRail.y * 140.0);`,
    post: '#8a5128',
    knob: ['#e3ab68'],
  },
  candy: {
    body: 1,
    map: null,
    rough: 0.32,
    metal: 0,
    cap: '#fff6f8',
    capRough: 0.22,
    capMetal: 0,
    paint: `float stripe = (vWorld.x + vWorld.z + vWorld.y) * 2.4;
      float red = smoothstep(0.5 - fwidth(stripe), 0.5 + fwidth(stripe), fract(stripe));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.05, 0.22), red);`,
    post: '#ffe3ee',
    knob: ['#ff3f72', '#ffc933', '#35c7ff', '#7be05a'],
  },
  frozen: {
    body: 1.05,
    map: 'ice',
    rough: 0.22,
    metal: 0.05,
    cap: '#f4fbff',
    capRough: 0.4,
    capMetal: 0,
    paint: `diffuseColor.rgb *= 0.94 + 0.08 * sin(vWorld.x * 7.0) * sin(vWorld.z * 6.0);`,
    post: '#6fa8d8',
    knob: ['#ffffff'],
  },
  clockwork: {
    body: 0.95,
    map: 'panels',
    rough: 0.5,
    metal: 0.55,
    cap: '#d9a844',
    capRough: 0.36,
    capMetal: 0.72,
    paint: `vec2 rv = vec2((fract(vRail.x / 0.42) - 0.5) * 0.42, vRail.y);
      float rivet = 1.0 - smoothstep(0.03, 0.04, length(rv));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, rivet);`,
    post: '#7c4a20',
    knob: ['#d9a844'],
  },
  space: {
    body: 0.62,
    map: null,
    rough: 0.34,
    metal: 0.6,
    cap: '#2b2357',
    capRough: 0.3,
    capMetal: 0.5,
    paint: '',
    glow: `float strip = (1.0 - smoothstep(0.03, 0.045, abs(vRail.y))) * step(0.85, vUp) * vCap;
      totalEmissiveRadiance += vec3(0.16, 0.85, 1.0) * strip * 1.35;`,
    post: '#3a2f6e',
    knob: ['#6ff0ff'],
  },
  sakura: {
    body: 1,
    map: 'wood',
    rough: 0.5,
    metal: 0,
    cap: '#33343c',
    capRough: 0.34,
    capMetal: 0,
    paint: `diffuseColor.rgb *= 0.94 + 0.06 * sin(vRail.x * 5.0 + sin(vRail.y * 60.0) * 1.5);`,
    post: '#b8322a',
    knob: ['#d8a53f'],
  },
  lagoon: {
    body: 1.1,
    map: 'wood',
    rough: 0.85,
    metal: 0,
    cap: '#e9d3a4',
    capRough: 0.7,
    capMetal: 0,
    paint: `diffuseColor.rgb *= 0.9 + 0.1 * sin(vRail.x * 4.0 + sin(vRail.y * 50.0) * 1.5) + 0.05 * sin(vRail.y * 120.0);`,
    post: '#b78f58',
    knob: ['#fff3d8'],
  },
  temple: {
    body: 1,
    map: null,
    rough: 0.62,
    metal: 0,
    cap: '#efe6d2',
    capRough: 0.4,
    capMetal: 0,
    paint: `float vein = sin(vWorld.x * 3.1 + sin(vWorld.z * 4.3) * 1.7 + sin(vWorld.x * 11.0) * 0.4);
      diffuseColor.rgb *= 0.93 + 0.07 * smoothstep(-0.2, 0.6, vein);
      float inlay = 1.0 - smoothstep(0.012, 0.02, abs(vRail.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.55, 0.17), inlay * step(0.85, vUp));`,
    post: '#d9cdb4',
    knob: ['#e0b64c'],
  },
};

let panelTex: THREE.CanvasTexture | null = null;
function panels(): THREE.CanvasTexture {
  panelTex ??= canvasTexture(256, (c, s) => {
    c.fillStyle = '#e8e2da';
    c.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 128) {
      c.fillStyle = 'rgba(60,35,15,0.45)';
      c.fillRect(x, 0, 3, s);
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.fillRect(x + 3, 0, 2, s);
      for (let y = 32; y < s; y += 64) {
        for (const dx of [18, 110]) {
          c.fillStyle = 'rgba(70,45,20,0.55)';
          c.beginPath();
          c.arc(x + dx, y, 6, 0, 7);
          c.fill();
          c.fillStyle = 'rgba(255,255,255,0.6)';
          c.beginPath();
          c.arc(x + dx - 2, y - 2, 2, 0, 7);
          c.fill();
        }
      }
    }
  });
  return panelTex;
}

let iceTex: THREE.CanvasTexture | null = null;
function iceBlocks(): THREE.CanvasTexture {
  iceTex ??= canvasTexture(256, (c, s) => {
    c.fillStyle = '#e4f0f8';
    c.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 86) {
      const g = c.createLinearGradient(x, 0, x + 86, s);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.45, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(130,180,220,0.45)');
      c.fillStyle = g;
      c.fillRect(x, 0, 86, s);
      c.fillStyle = 'rgba(90,150,200,0.5)';
      c.fillRect(x, 0, 3, s);
    }
  });
  return iceTex;
}

export function railMaterial(kit: Kit, wall: string): THREE.MeshStandardMaterial {
  const L = LOOKS[kit] ?? LOOKS.meadow;
  const map =
    L.map === 'wood' ? woodTexture() : L.map === 'panels' ? panels() : L.map === 'ice' ? iceBlocks() : null;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(wall).multiplyScalar(L.body),
    map,
    roughness: L.rough,
    metalness: L.metal,
  });
  const cap = { value: new THREE.Color(L.cap) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCapColor = cap;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aCap; attribute vec2 aRail; varying float vCap; varying vec2 vRail; varying vec3 vWorld; varying float vUp;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvCap = aCap; vRail = aRail; vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vUp = objectNormal.y;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uCapColor; varying float vCap; varying vec2 vRail; varying vec3 vWorld; varying float vUp;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vCap > 0.5) { diffuseColor.rgb = uCapColor; ${L.paint} }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${L.capRough.toFixed(3)}, vCap);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, ${L.capMetal.toFixed(3)}, vCap);`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${L.glow ?? ''}`);
    clearAir(shader);
  };
  mat.customProgramCacheKey = () => `rail-${kit}`;
  return mat;
}

interface End {
  p: THREE.Vector3;
  dir: THREE.Vector3;
}

/** Where posts belong: corners and open ends of the rails, not the joints of a straight run. */
export function postSpots(walls: readonly Solid[]): THREE.Vector3[] {
  const ends: End[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const s of walls) {
    if (s.role !== 'wall' || s.shape !== 'box' || s.color) continue;
    const alongX = s.size[0] >= s.size[2];
    const len = alongX ? s.size[0] : s.size[2];
    const thick = alongX ? s.size[2] : s.size[0];
    if (len < thick * 1.6) continue;
    q.setFromEuler(e.set(s.rot[0], s.rot[1], s.rot[2]));
    const dir = new THREE.Vector3(alongX ? 1 : 0, 0, alongX ? 0 : 1).applyQuaternion(q);
    const top = new THREE.Vector3(0, s.size[1] / 2, 0).applyQuaternion(q).add(new THREE.Vector3(...s.center));
    for (const side of [-1, 1])
      ends.push({ p: top.clone().addScaledVector(dir, side * (len / 2 - thick / 2)), dir });
  }
  const spots: THREE.Vector3[] = [];
  const used = new Array<boolean>(ends.length).fill(false);
  for (let i = 0; i < ends.length; i++) {
    if (used[i]) continue;
    const group = [ends[i]];
    used[i] = true;
    for (let j = i + 1; j < ends.length; j++) {
      const d = ends[j].p;
      if (
        used[j] ||
        Math.hypot(d.x - ends[i].p.x, d.z - ends[i].p.z) > 0.32 ||
        Math.abs(d.y - ends[i].p.y) > 0.25
      )
        continue;
      group.push(ends[j]);
      used[j] = true;
    }
    const a = group[0];
    // A corner: two rails here run more than 30 degrees apart.
    const b = group.find((g) => Math.abs(a.dir.x * g.dir.z - a.dir.z * g.dir.x) > 0.5);
    if (group.length > 1 && !b) continue;
    const at = a.p.clone();
    if (b) {
      // Where the two centrelines cross.
      const cross = a.dir.x * b.dir.z - a.dir.z * b.dir.x;
      const t = ((b.p.x - a.p.x) * b.dir.z - (b.p.z - a.p.z) * b.dir.x) / cross;
      if (Math.abs(t) < 0.35) at.addScaledVector(a.dir, t);
      at.y = Math.max(...group.map((g) => g.p.y));
    }
    if (!spots.some((s) => s.distanceTo(at) < 0.3)) spots.push(at);
  }
  return spots;
}

/** Instanced posts with a knob on top (two draw calls for the whole course). */
export function buildPosts(walls: readonly Solid[], kit: Kit): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'posts';
  const spots = postSpots(walls);
  const owned: { dispose(): void }[] = [];
  const dispose = () => {
    group.removeFromParent();
    for (const o of owned) o.dispose();
  };
  if (!spots.length) return { group, dispose };
  const L = LOOKS[kit] ?? LOOKS.meadow;
  const above = 0.065,
    below = 0.45;
  const postGeo = new THREE.CylinderGeometry(0.122, 0.128, above + below, 14);
  postGeo.translate(0, (above - below) / 2, 0);
  const postMat = new THREE.MeshStandardMaterial({
    color: L.post,
    roughness: L.rough,
    metalness: L.metal,
    ...(kit === 'meadow' ? { map: woodTexture() } : {}),
  });
  const knobGeo =
    kit === 'space'
      ? new THREE.SphereGeometry(0.07, 12, 8)
      : new THREE.SphereGeometry(0.128, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  if (kit === 'space') knobGeo.translate(0, 0.05, 0);
  else knobGeo.scale(1, kit === 'candy' || kit === 'frozen' ? 0.95 : 0.55, 1);
  const knobMat =
    kit === 'space'
      ? new THREE.MeshBasicMaterial({ toneMapped: false })
      : new THREE.MeshStandardMaterial({ roughness: L.capRough, metalness: L.capMetal });
  const posts = new THREE.InstancedMesh(postGeo, postMat, spots.length);
  const knobs = new THREE.InstancedMesh(knobGeo, knobMat, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => {
    posts.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z));
    knobs.setMatrixAt(i, m.makeTranslation(p.x, p.y + above, p.z));
    knobs.setColorAt(i, new THREE.Color(L.knob[i % L.knob.length]));
  });
  posts.castShadow = posts.receiveShadow = true;
  knobs.castShadow = true;
  group.add(posts, knobs);
  owned.push(postGeo, postMat, knobGeo, knobMat, posts, knobs);
  return { group, dispose };
}
