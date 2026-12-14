import * as THREE from 'three';
import { Mesher, box, cyl, lathe, puff, tube, type Fx } from './mesher';

/**
 * Trees for Sakura Valley, grown in code. Each tree is a few merged geometries:
 *  - `wood`: bark and the lumpy blossom pads (vertex-painted),
 *  - `cards`: little cut-out sprays of flowers round the pads (alpha-tested).
 */
export interface Model {
  wood: THREE.BufferGeometry;
  cards?: THREE.BufferGeometry;
  /** Height in metres, for placement. */
  height: number;
  /** Rough radius on the ground. */
  radius: number;
}

export function rngOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const BARK = ['#6b5450', '#775f58', '#80685c'];
const PAD_TOP = '#fff0f5';
const PAD_MID = '#fcc8da';
const PAD_LOW = '#ee9dbb';

export type CherryKind = 'broad' | 'twisted' | 'weeping' | 'young';

interface Spec {
  /** Height of the trunk's first fork. */
  trunk: number;
  /** Spread of the main limbs from vertical (radians). */
  spread: number;
  limbs: number;
  limbLen: number;
  /** 0 branches rise, 1 they arch over and hang. */
  droop: number;
  lean: number;
  twist: number;
  radius: number;
  pad: number;
  depth: number;
}

const SPECS: Record<CherryKind, Spec> = {
  broad: { trunk: 1.5, spread: 0.95, limbs: 4, limbLen: 2.7, droop: 0.28, lean: 0.06, twist: 0.35, radius: 0.24, pad: 1.55, depth: 3 },
  twisted: { trunk: 1.0, spread: 1.15, limbs: 3, limbLen: 2.5, droop: 0.2, lean: 0.34, twist: 0.8, radius: 0.28, pad: 1.4, depth: 3 },
  weeping: { trunk: 2.0, spread: 0.75, limbs: 5, limbLen: 2.3, droop: 0.85, lean: 0.05, twist: 0.3, radius: 0.2, pad: 1.0, depth: 3 },
  young: { trunk: 1.2, spread: 0.6, limbs: 3, limbLen: 2.1, droop: 0.15, lean: 0.1, twist: 0.3, radius: 0.13, pad: 1.1, depth: 3 },
};

/** A grown cherry tree, about 5 to 7 m tall. `lo` is the Low-quality version: fewer pads, no cards. */
export function cherry(kind: CherryKind, seed: number, lo = false): Model {
  const S = SPECS[kind];
  const rand = rngOf(seed * 7919 + kind.length * 131);
  const wood = new Mesher(seed);
  const cards = new Mesher(seed + 1);
  wood.jitter = 0.05;
  const bark = BARK[Math.floor(rand() * BARK.length)];
  const pads: { p: THREE.Vector3; r: number; down: boolean }[] = [];
  let top = 0;
  let reach = 0;

  const grow = (p0: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number): void => {
    const n = Math.max(3, Math.round(len * 2.2));
    const pts = [p0.clone()];
    const d = dir.clone().normalize();
    for (let i = 1; i <= n; i++) {
      const last = pts[pts.length - 1];
      // Bend a little each step: a random wander, up towards the light, down under the weight.
      d.x += (rand() - 0.5) * S.twist * 0.7;
      d.z += (rand() - 0.5) * S.twist * 0.7;
      d.y += (0.12 * (1 - S.droop) - 0.2 * S.droop * (1 - depth / (S.depth + 1))) * (depth > 0 ? 1 : 0.4) + (depth === 0 ? S.lean * 0.1 : 0);
      d.normalize();
      pts.push(last.clone().addScaledVector(d, len / n));
    }
    const r1 = r0 * (depth === S.depth ? 0.45 : 0.6);
    // (Each limb starts a little inside the one it grows from, or a bend leaves a slit between them.)
    const joint = pts[0].clone().addScaledVector(pts[1].clone().sub(pts[0]).normalize(), -r0 * 0.9);
    wood.add(tube([joint, ...pts.slice(1)], (t) => r0 + (r1 - r0) * t, depth > 1 ? 7 : 6, pts.length * 3), bark);
    const end = pts[pts.length - 1];
    top = Math.max(top, end.y);
    reach = Math.max(reach, Math.hypot(end.x, end.z));
    if (depth >= S.depth) {
      pads.push({ p: end.clone().addScaledVector(d, 0.2), r: S.pad * (0.75 + rand() * 0.5), down: S.droop > 0.6 });
      return;
    }
    // Side shoots along the way carry pads too: the crown fills in between the ends.
    if (depth >= 1) for (const k of [0.55]) pads.push({ p: pts[Math.floor(pts.length * k)].clone(), r: S.pad * 0.65 * (0.8 + rand() * 0.4), down: false });
    const kids = depth === 0 ? S.limbs : 2 + (rand() < 0.5 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const a = (k / kids) * Math.PI * 2 + rand() * 1.2 + depth;
      const spread = S.spread * (0.7 + rand() * 0.6);
      const kid = new THREE.Vector3(Math.cos(a) * Math.sin(spread), Math.cos(spread) * (depth === 0 ? 1 : 0.7), Math.sin(a) * Math.sin(spread));
      // Children grow along the parent, not from the world.
      kid.addScaledVector(d, 0.8).normalize();
      grow(end.clone(), kid, len * (0.62 + rand() * 0.12), r1 * 0.78, depth + 1);
    }
  };

  // The trunk rises, leaning, then forks into the limbs.
  const lean = new THREE.Vector3((rand() - 0.5) * 2 * S.lean, 1, (rand() - 0.5) * 2 * S.lean).normalize();
  const tr: THREE.Vector3[] = [V(0, -0.15, 0)];
  const tn = 5;
  for (let i = 1; i <= tn; i++) {
    const t = i / tn;
    tr.push(V(Math.sin(t * 3 + seed) * S.twist * 0.18 * t + lean.x * t * S.trunk, t * S.trunk, Math.cos(t * 2.4 + seed) * S.twist * 0.14 * t + lean.z * t * S.trunk));
  }
  // The foot flares into the root.
  wood.add(tube(tr, (t) => S.radius * (1.35 - 0.35 * Math.min(1, t * 3)) * (1 - 0.22 * t), 9, 18), (p, _n, out) => {
    out.set(bark);
    // Moss at the foot.
    const m = THREE.MathUtils.clamp(1 - p.y / 0.8, 0, 1);
    out.lerp(new THREE.Color('#5b6a3e'), m * 0.5);
  });
  const fork = tr[tr.length - 1];
  grow(fork.clone(), V(0, 1, 0).addScaledVector(lean, 0.5), S.limbLen, S.radius * 0.85, 0);

  // Blossom: a pad of lumpy cloud and a fringe of flower sprays on every pad.
  const sway: Fx = { sway: 0.035, glow: -1 };
  const sorted = pads.sort((a, b) => a.p.y - b.p.y);
  for (const [i, pad] of sorted.entries()) {
    const r = pad.r;
    wood.push().move(pad.p.x, pad.p.y, pad.p.z).turn(rand() * 6.28);
    wood.add(puff(r, lo ? 1 : 2, 0.58, seed + i, 0.16), (p, n, out) => {
      // Light on top and outside, deep rose underneath and inside: the crown reads as layers.
      const up = THREE.MathUtils.clamp((p.y - (pad.p.y - r * 0.45)) / (r * 0.9), 0, 1);
      out.set(PAD_LOW).lerp(tmpA.set(PAD_MID), Math.min(1, up * 1.6)).lerp(tmpB.set(PAD_TOP), Math.max(0, up - 0.5) * 1.3 * (0.5 + 0.5 * n.y));
    }, sway);
    wood.pop();
    if (lo) continue;
    const count = Math.round(22 * r * r + 10);
    for (let k = 0; k < count; k++) {
      // A point on the pad's skin, weighted to the top and the outside.
      const u = rand() * 6.28;
      const v = Math.acos(1 - rand() * 1.9);
      const dx = Math.sin(v) * Math.cos(u),
        dy = Math.cos(v) * 0.62,
        dz = Math.sin(v) * Math.sin(u);
      const off = 0.82 + rand() * 0.3;
      const pos = V(pad.p.x + dx * r * off, pad.p.y + dy * r * off, pad.p.z + dz * r * off);
      const nrm = V(dx, Math.cos(v), dz).normalize();
      const size = 0.62 + rand() * 0.5;
      cards.push().move(pos.x, pos.y, pos.z);
      // Face outward, spin about the facing.
      cards.m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), nrm)));
      cards.roll(rand() * 6.28);
      const q = Math.floor(rand() * 4);
      const geo = new THREE.PlaneGeometry(size, size);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 0.5 + (q % 2) * 0.5, uv.getY(j) * 0.5 + Math.floor(q / 2) * 0.5);
      const shade = 0.78 + 0.28 * THREE.MathUtils.clamp((pos.y - pad.p.y) / (r * 0.6) * 0.5 + 0.5, 0, 1);
      cards.add(geo, tmpA.setRGB(shade, shade * 0.97, shade * 0.98), sway);
      cards.pop();
      top = Math.max(top, pos.y);
      reach = Math.max(reach, Math.hypot(pos.x, pos.z));
    }
  }
  // Weeping branches hang long fringes below the pads.
  if (kind === 'weeping' && !lo)
    for (const pad of sorted) {
      for (let k = 0; k < 3; k++) {
        const a = rand() * 6.28;
        const root = V(pad.p.x + Math.cos(a) * pad.r * 0.7, pad.p.y - pad.r * 0.1, pad.p.z + Math.sin(a) * pad.r * 0.7);
        const len = 0.9 + rand() * 0.9;
        const pts = [root, root.clone().add(V(Math.cos(a) * 0.15, -len * 0.5, Math.sin(a) * 0.15)), root.clone().add(V(Math.cos(a) * 0.22, -len, Math.sin(a) * 0.22))];
        wood.add(tube(pts, 0.012, 4, 6), '#50403a');
        for (let c = 0; c < 4; c++) {
          const t = (c + 1) / 5;
          cards.push().move(root.x + Math.cos(a) * 0.2 * t, root.y - len * t, root.z + Math.sin(a) * 0.2 * t).turn(rand() * 6.28);
          const geo = new THREE.PlaneGeometry(0.4, 0.4);
          const uv = geo.attributes.uv as THREE.BufferAttribute;
          const q = Math.floor(rand() * 4);
          for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 0.5 + (q % 2) * 0.5, uv.getY(j) * 0.5 + Math.floor(q / 2) * 0.5);
          cards.add(geo, tmpA.setRGB(0.95, 0.93, 0.95), { sway: 0.05, glow: -1 });
          cards.pop();
        }
      }
    }
  const w = wood.build();
  const c = lo ? undefined : cards.build();
  return { wood: w, cards: c, height: top + 0.6, radius: reach + 0.6 };
}
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

// ── other trees and plants ────────────────────────────────────────────────────────────────

/** A Japanese maple: a slender trunk and tiers of red-orange leaves. The accent against the pink. */
export function maple(seed: number): Model {
  const rand = rngOf(seed * 31 + 5);
  const m = new Mesher(seed);
  const trunk = [V(0, 0, 0), V(0.1, 0.8, 0.05), V(-0.05, 1.6, 0.1), V(0.08, 2.3, -0.05)];
  m.add(tube(trunk, (t) => 0.11 - 0.05 * t, 7, 12), '#4a3a36');
  const reds = ['#d8452b', '#e8662f', '#c4302f', '#f08a35'];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.28 + rand();
    const h = 1.5 + rand() * 1.5;
    const d = 0.4 + rand() * 0.9;
    m.push().move(Math.cos(a) * d, h, Math.sin(a) * d);
    m.add(puff(0.75 + rand() * 0.3, 2, 0.55, seed + i, 0.22), { top: reds[i % reds.length], bottom: '#7a2a2a', y0: h - 0.4, y1: h + 0.5 }, { sway: 0.03 });
    m.pop();
  }
  m.push().move(0, 3.0, 0).add(puff(0.8, 2, 0.6, seed + 9, 0.2), { top: '#f08a35', bottom: '#c4302f', y0: 2.8, y1: 3.4 }, { sway: 0.03 }).pop();
  return { wood: m.build(), height: 3.7, radius: 1.5 };
}

/** A round pruned azalea: Japanese gardens clip them into soft mounds, here in bloom. */
export function azalea(seed: number): Model {
  const m = new Mesher(seed);
  const cols = ['#e8508a', '#f06ea0', '#d93d7c'];
  const col = cols[seed % cols.length];
  m.add(puff(0.62, 2, 0.62, seed, 0.1), { top: col, bottom: '#2d5a3a', y0: -0.2, y1: 0.4 }, { sway: 0.01 });
  m.push().move(0.35, -0.05, 0.1).add(puff(0.42, 1, 0.6, seed + 1, 0.12), { top: col, bottom: '#2d5a3a', y0: -0.2, y1: 0.3 }).pop();
  return { wood: m.build(), height: 0.5, radius: 0.8 };
}

/** A clump of bamboo: tall green culms with nodes, sprays of leaves at the top. */
export function bamboo(seed: number, lo = false): Model {
  const rand = rngOf(seed * 13 + 1);
  const m = new Mesher(seed);
  m.jitter = 0.05;
  const n = lo ? 5 : 9;
  const cols = ['#7fa844', '#6a9a3e', '#8db04e', '#5f8e44'];
  let top = 0;
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.28,
      d = Math.sqrt(rand()) * 0.55;
    const h = 5 + rand() * 3;
    const lean = (rand() - 0.5) * 0.35;
    const x = Math.cos(a) * d,
      z = Math.sin(a) * d;
    const c = cols[i % cols.length];
    const segs = Math.round(h / 0.55);
    // Culm: a tapering green tube; nodes: little paler rings.
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      pts.push(V(x + lean * h * t * t + Math.sin(i + t * 3) * 0.05, t * h, z + lean * 0.6 * h * t * t));
    }
    m.add(tube(pts, (t) => 0.045 - 0.022 * t, 6, 12), { top: c, bottom: '#58803a', y0: 0, y1: h }, { sway: (p) => 0.003 * p.y * p.y * 0.08 });
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      const q = new THREE.CatmullRomCurve3(pts).getPointAt(t);
      m.push().move(q.x, q.y, q.z).add(cyl(0.052 - 0.024 * t, 0.052 - 0.024 * t, 0.025, 6), '#b9c870', { sway: 0.003 * q.y * q.y * 0.08 }).pop();
    }
    const end = pts[pts.length - 1];
    top = Math.max(top, end.y);
    // Leaves: long thin blades in sprays near the top, bending down.
    for (let g = 0; g < (lo ? 3 : 6); g++) {
      const ty = h * (0.62 + rand() * 0.38);
      const q = new THREE.CatmullRomCurve3(pts).getPointAt(ty / h);
      const la = rand() * 6.28;
      const len = 0.7 + rand() * 0.5;
      const lp = [q, q.clone().add(V(Math.cos(la) * len * 0.5, len * 0.12, Math.sin(la) * len * 0.5)), q.clone().add(V(Math.cos(la) * len, -len * 0.18, Math.sin(la) * len))];
      m.add(tube(lp, (t) => 0.055 * (1 - t) + 0.004, 3, 6), { top: '#a8cf5c', bottom: '#5a9a45', y0: h * 0.4, y1: h }, { sway: 0.05 });
    }
  }
  return { wood: m.build(), height: top, radius: 1.0 };
}

/** A conifer for the hills: a dark layered cedar (sugi), cone-like with soft tiers. */
export function cedar(seed: number, lo = false): Model {
  const rand = rngOf(seed + 99);
  const m = new Mesher(seed);
  const h = 6.5 + rand() * 2;
  m.add(cyl(0.16, 0.07, h * 0.5, 6), '#4a3830');
  const tiers = lo ? 4 : 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = (1.45 - 1.05 * t) * (0.9 + rand() * 0.2);
    const y = h * (0.18 + 0.72 * t);
    m.push().move(0, y, 0).turn(rand() * 3);
    m.add(lathe([[0.02, r * 0.18], [r, -0.1], [r * 0.82, -0.36], [0.02, -0.32]], lo ? 7 : 10), { top: '#2e5a3a', bottom: '#1d3f30', y0: y - 0.4, y1: y + 0.3 }, { sway: 0.02 });
    m.pop();
  }
  return { wood: m.build(), height: h, radius: 1.5 };
}

/** A mossy boulder: a lumpy stone with moss on top and on the shaded side. */
export function mossRock(seed: number): Model {
  const m = new Mesher(seed);
  m.jitter = 0.06;
  const rand = rngOf(seed + 5);
  const main = puff(0.55 + rand() * 0.2, 2, 0.72, seed, 0.28);
  m.push().turn(rand() * 6.28);
  m.add(main, (p, n, out) => {
    out.set('#8c8790');
    // Moss climbs the top, and the north.
    const moss = THREE.MathUtils.clamp(n.y * 1.4 - 0.15 + 0.25 * (rand() - 0.5), 0, 1);
    out.lerp(tmpA.set('#5d8a3e'), moss * 0.9);
    out.multiplyScalar(0.8 + 0.2 * Math.min(1, (p.y + 0.3) / 0.7));
  });
  m.pop();
  m.push().move(0.5, 0, 0.15).add(puff(0.28, 1, 0.7, seed + 3, 0.3), '#8f8a93').pop();
  return { wood: m.build(), height: 0.7, radius: 0.8 };
}

export { box };
