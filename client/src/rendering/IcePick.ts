import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, toon } from './materials';

/**
 * Ice Pick: a technical ice climbing tool, frozen over. Dark steel pick with rime
 * and icicles, a frosted S-curved shaft, trigger rest and an ice spike pommel.
 * Same frame as the other putters: +Z faces the ball, the sole sits just above Y=0.
 */
const ZC = -0.07;
const V = THREE.Vector3;

function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

type Mat = 'steel' | 'clamp' | 'bevel' | 'shaft' | 'edge' | 'grip' | 'rune' | 'band' | 'frost' | 'ice' | 'core';
let mats: Record<Mat, THREE.Material> | undefined;

/** Pixel helpers for the procedural textures below. */
function painter(n: number, seed: number) {
  const rnd = seeded(seed);
  const img = new ImageData(n, n);
  const set = (x: number, y: number, r: number, g: number, b: number) => {
    const o = ((((y | 0) % n) + n) % n) * n * 4 + ((((x | 0) % n) + n) % n) * 4;
    img.data[o] = r;
    img.data[o + 1] = g;
    img.data[o + 2] = b;
    img.data[o + 3] = 255;
  };
  return { rnd, img, set };
}

/** A frost fern: a stem with side branches that split again. */
function fern(ctx: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, a: number, len: number, depth: number) {
  const ex = x + Math.cos(a) * len,
    ey = y + Math.sin(a) * len;
  ctx.lineWidth = Math.max(0.6, depth * 0.7);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  if (depth <= 0) return;
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const bx = x + (ex - x) * t,
      by = y + (ey - y) * t;
    for (const side of [-1, 1]) fern(ctx, rnd, bx, by, a + side * (0.9 + rnd() * 0.3), len * (0.42 - t * 0.2), depth - 1);
  }
}

function materials() {
  if (mats) return mats;
  // Head plate: dark blued steel with hammer marks and frost ferns creeping over it.
  const plate = canvasTexture(512, (ctx, n) => {
    const { rnd, img, set } = painter(n, 41);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = (rnd() - 0.5) * 10;
        set(x, y, 34 + v, 46 + v, 64 + v);
      }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 160; i++) {
      const x = rnd() * n,
        y = rnd() * n,
        r = 6 + rnd() * 16;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(150,175,205,.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.strokeStyle = 'rgba(215,240,255,.55)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) fern(ctx, rnd, rnd() * n, rnd() * n, rnd() * Math.PI * 2, 70 + rnd() * 60, 2);
    ctx.fillStyle = 'rgba(230,246,255,.3)';
    for (let i = 0; i < 140; i++) ctx.fillRect(rnd() * n, rnd() * n, 1, 1);
  });
  // Shaft: pale anodised metal brushed along its length, dusted with frost.
  const anodised = canvasTexture(512, (ctx, n) => {
    const { rnd, img, set } = painter(n, 13);
    const cols = Array.from({ length: n }, () => rnd());
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = 214 + cols[x] * 24 + cols[(x + 1) % n] * 10 + (rnd() - 0.5) * 8;
        set(x, y, v, v, v);
      }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (let i = 0; i < 900; i++) {
      const s = 0.8 + rnd() * 1.8;
      ctx.fillRect(rnd() * n, rnd() * n, s, s);
    }
  });
  // Ice: cracks and trapped air bubbles.
  const ice = canvasTexture(256, (ctx, n) => {
    ctx.fillStyle = 'rgb(205,214,222)';
    ctx.fillRect(0, 0, n, n);
    const rnd = seeded(77);
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 18; i++) {
      let x = rnd() * n,
        y = rnd() * n,
        a = rnd() * Math.PI * 2;
      ctx.lineWidth = 0.6 + rnd() * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 6; j++) {
        a += (rnd() - 0.5) * 1.2;
        x += Math.cos(a) * (8 + rnd() * 16);
        y += Math.sin(a) * (8 + rnd() * 16);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const r = 0.8 + rnd() * 3;
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(255,255,255,.7)';
      ctx.beginPath();
      ctx.arc(rnd() * n, rnd() * n, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  ice.repeat.set(2, 2);
  // Rubber on the trigger, spur and pommel cap.
  const rubber = canvasTexture(128, (ctx, n) => {
    const { rnd, img, set } = painter(n, 3);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = 215 + (rnd() - 0.5) * 50;
        set(x, y, v, v, v);
      }
    ctx.putImageData(img, 0, 0);
  });
  rubber.repeat.set(3, 3);
  mats = {
    steel: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: plate,
      roughnessMap: plate,
      bumpMap: plate,
      bumpScale: 0.0008,
      metalness: 0.7,
      roughness: 0.75,
    }),
    clamp: toon('#2a3548', { metalness: 0.85, roughness: 0.3 }),
    // Polished, slightly worn edges catch the light and outline the pick.
    bevel: toon('#9db2c9', { metalness: 0.92, roughness: 0.18 }),
    shaft: new THREE.MeshStandardMaterial({
      color: '#9fd0f0',
      emissive: '#2a6fb0',
      emissiveIntensity: 0.28,
      map: anodised,
      roughnessMap: anodised,
      bumpMap: anodised,
      bumpScale: 0.00025,
      metalness: 0.3,
      roughness: 0.4,
    }),
    edge: toon('#d9e8f5', { metalness: 0.9, roughness: 0.16 }),
    grip: new THREE.MeshStandardMaterial({ color: '#1f2430', map: rubber, bumpMap: rubber, bumpScale: 0.0005, roughness: 0.68 }),
    band: toon('#0b4fa8', { roughness: 0.35, metalness: 0.4, emissive: 0.25 }),
    frost: toon('#f4fbff', { roughness: 0.5, emissive: 0.15 }),
    rune: toon('#00a8ff', { emissive: 0.8, roughness: 0.3 }),
    ice: new THREE.MeshStandardMaterial({
      color: '#62c6ff',
      emissive: '#0b6dff',
      emissiveIntensity: 0.5,
      map: ice,
      bumpMap: ice,
      bumpScale: 0.0006,
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.74,
      flatShading: true,
      envMapIntensity: 0.6,
    }),
    core: toon('#22d2ff', { emissive: 0.95, roughness: 0.2 }),
  };
  return mats;
}

/** Split a geometry by its groups (ExtrudeGeometry: 0 = flat faces, 1 = sides and bevels). */
function byGroup(g: THREE.BufferGeometry) {
  return g.groups.map(({ start, count }) => {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
    }
    return out;
  });
}

/** A hexagonal ice crystal standing on its base, pointing up +Y. */
function crystalGeo(r: number, h: number) {
  const body = new THREE.CylinderGeometry(r, r * 0.86, h * 0.7, 6, 1);
  body.translate(0, h * 0.35, 0);
  const tip = new THREE.ConeGeometry(r, h * 0.3, 6, 1);
  tip.translate(0, h * 0.85, 0);
  return mergeGeometries([body.toNonIndexed(), tip.toNonIndexed()])!;
}

class Parts {
  batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(g: THREE.BufferGeometry, m: THREE.Material, at?: THREE.Matrix4) {
    if (at) g.applyMatrix4(at);
    if (!this.batches.has(m)) this.batches.set(m, []);
    const flat = g.index ? g.toNonIndexed() : g;
    if (!flat.getAttribute('uv')) {
      flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.getAttribute('position').count * 2), 2));
    }
    this.batches.get(m)!.push(flat);
  }
  /** A crystal at `base`, leaning toward `dir`, with a glowing core inside. */
  crystal(base: THREE.Vector3, dir: THREE.Vector3, r: number, h: number, spin: number, core = true) {
    const q = new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), dir.clone().normalize());
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), spin));
    const m = new THREE.Matrix4().compose(base, q, new V(1, 1, 1));
    const k = materials();
    this.add(crystalGeo(r, h), k.ice, m);
    if (core) this.add(crystalGeo(r * 0.38, h * 0.72), k.core, m);
  }
  finish(group: THREE.Group) {
    for (const [mat, parts] of this.batches) {
      for (const g of parts) for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      const mesh = new THREE.Mesh(mergeGeometries(parts)!, mat);
      mesh.castShadow = !(mat as THREE.MeshStandardMaterial).transparent;
      group.add(mesh);
    }
    return group;
  }
}

// The head is traced from a technical ice tool, turned over so it rests on the
// ground: the hook becomes the sole and the serrated pick sweeps up and out.
const K = 0.0019;
const hp = (px: number, py: number) => new THREE.Vector2((px - 255) * K, (py - 12) * K + 0.012);

function headShape() {
  const s = new THREE.Shape();
  const line = (pts: number[][]) => pts.forEach(([x, y]) => s.lineTo(hp(x, y).x, hp(x, y).y));
  const start = hp(190, 16);
  s.moveTo(start.x, start.y);
  line([[200, 10], [222, 10], [245, 16], [285, 20], [322, 22], [358, 33], [393, 56], [422, 92], [441, 130], [448, 168]]);
  // Serrated edge back from the tip: sawteeth, steep on the tip side.
  const edge = [[436, 156], [426, 136], [414, 118], [400, 103], [384, 92], [366, 84], [347, 79], [327, 77], [305, 78]];
  for (let i = 0; i < edge.length - 1; i++) {
    const [x0, y0] = edge[i],
      [x1, y1] = edge[i + 1];
    const nx = -(y1 - y0),
      ny = x1 - x0,
      l = Math.hypot(nx, ny);
    const tx = x0 + (x1 - x0) * 0.2,
      ty = y0 + (y1 - y0) * 0.2;
    line([[tx - (nx / l) * 13, ty - (ny / l) * 13], [x1, y1]]);
  }
  line([[286, 86], [270, 90], [240, 90], [232, 62], [224, 34], [208, 25], [196, 24], [190, 16]]);
  const hole = (pts: number[][]) => {
    const h = new THREE.Path();
    pts.forEach(([x, y], i) => (i ? h.lineTo(hp(x, y).x, hp(x, y).y) : h.moveTo(hp(x, y).x, hp(x, y).y)));
    h.closePath();
    s.holes.push(h);
  };
  hole([[296, 34], [314, 38], [300, 54]]);
  const round = (cx: number, cy: number, rx: number, ry: number) =>
    hole(Array.from({ length: 14 }, (_, i) => [cx + rx * Math.cos((i / 14) * 6.283), cy + ry * Math.sin((i / 14) * 6.283)]));
  round(336, 52, 8, 6);
  round(368, 72, 7, 5);
  return s;
}

const KS = 0.00198;
const JOIN = hp(255, 86).y;
const sp = (px: number, py: number) => new V((px - 255) * KS, JOIN + (py - 80) * KS, ZC);

function build() {
  const k = materials();
  const p = new Parts();
  const rnd = seeded(5);

  const head = new THREE.ExtrudeGeometry(headShape(), {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 8,
  });
  head.translate(0, 0, ZC - 0.015);
  const pos = head.getAttribute('position');
  const uv = head.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 3.5 + pos.getZ(i) * 3.5, pos.getY(i) * 3.5);
  const [faces, sides] = byGroup(head);
  p.add(faces, k.steel);
  p.add(sides, k.bevel);

  // Clamp where the shaft meets the head, with two bolts.
  const clampAt = hp(252, 70);
  p.add(new THREE.CylinderGeometry(0.033, 0.044, 0.075, 20), k.clamp, new THREE.Matrix4().makeTranslation(clampAt.x, clampAt.y + 0.012, ZC));
  p.add(new THREE.TorusGeometry(0.032, 0.006, 8, 24).rotateX(Math.PI / 2), k.edge, new THREE.Matrix4().makeTranslation(clampAt.x, clampAt.y + 0.05, ZC));
  for (const [x, y] of [[252, 40], [273, 52]]) {
    const at = hp(x, y);
    const bolt = new THREE.CylinderGeometry(0.012, 0.012, 0.046, 16).rotateX(Math.PI / 2);
    p.add(bolt, k.edge, new THREE.Matrix4().makeTranslation(at.x, at.y, ZC));
    const cap = new THREE.CylinderGeometry(0.0065, 0.0065, 0.048, 6).rotateX(Math.PI / 2);
    p.add(cap, k.core, new THREE.Matrix4().makeTranslation(at.x, at.y, ZC));
  }

  // Frost: rime along the pick, icicles hanging off it, crystals at the clamp.
  const rime = [[296, 21], [332, 25], [366, 38], [398, 62], [425, 98], [442, 136], [447, 162]].map(([x, y]) => {
    const v = hp(x, y);
    return new V(v.x, v.y - 0.003, ZC);
  });
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rime), 48, 0.0125, 7), k.ice);
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rime.map((v) => v.clone().add(new V(0, -0.003, 0)))), 48, 0.005, 5), k.frost);
  for (const [x, len] of [[310, 0.03], [326, 0.045], [342, 0.038], [358, 0.06], [372, 0.05], [386, 0.07], [400, 0.055], [413, 0.068], [425, 0.05], [436, 0.06]] as const) {
    // Hang from the frozen lower edge, never into the ground.
    const along = rime.reduce((best, v) => (Math.abs(v.x - hp(x, 0).x) < Math.abs(best.x - hp(x, 0).x) ? v : best));
    const top = along.y - 0.004;
    const l = Math.min(len * (0.8 + rnd() * 0.4), top - 0.014);
    if (l < 0.012) continue;
    const ic = new THREE.ConeGeometry(0.0055 + l * 0.08, l, 6).rotateX(Math.PI);
    p.add(ic, k.ice, new THREE.Matrix4().makeTranslation(hp(x, 0).x, top - l / 2, ZC + (rnd() - 0.5) * 0.012));
  }
  const cluster = (center: THREE.Vector3, n: number, dir: THREE.Vector3, spread: number, h: number, r: number) => {
    for (let i = 0; i < n; i++) {
      const d = dir.clone().add(new V((rnd() - 0.5) * spread, (rnd() - 0.3) * spread * 0.6, (rnd() - 0.5) * spread)).normalize();
      const base = center.clone().add(new V((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.02));
      p.crystal(base, d, r * (0.7 + rnd() * 0.5), h * (0.55 + rnd() * 0.6), rnd() * 6, rnd() > 0.4);
    }
  };
  cluster(sp(255, 98), 7, new V(0, 1, 0), 1.6, 0.06, 0.01);

  // The S-curved shaft, frosted pale metal.
  const shaft = new THREE.CatmullRomCurve3(
    [[255, 70], [252, 130], [238, 200], [216, 270], [207, 340], [219, 420], [243, 490], [255, 538]].map(([x, y]) => sp(x, y)),
  );
  const flatten = (g: THREE.BufferGeometry, z: number) =>
    g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, -ZC)).applyMatrix4(new THREE.Matrix4().makeScale(1, 1, z)).applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, ZC));
  const along = (a: number, b: number, n = 12) =>
    new THREE.CatmullRomCurve3(Array.from({ length: n + 1 }, (_, i) => shaft.getPointAt(a + ((b - a) * i) / n)));
  // Like the real tool the shaft is thickest by the head and slims toward the pommel.
  const R = (t: number) => 0.028 * (1.13 - 0.26 * t);
  /** A tube following the shaft from a to b, `extra` wider than it. */
  const sheath = (a: number, b: number, segs: number, radial: number, extra: number) => {
    const path = along(a, b, Math.max(3, Math.round(segs / 3)));
    const g = new THREE.TubeGeometry(path, segs, 1, radial);
    const pos = g.getAttribute('position');
    const c = new V();
    for (let i = 0; i <= segs; i++) {
      path.getPointAt(i / segs, c);
      const r = R(a + ((b - a) * i) / segs) + extra;
      for (let j = 0; j <= radial; j++) {
        const k = i * (radial + 1) + j;
        pos.setXYZ(k, c.x + (pos.getX(k) - c.x) * r, c.y + (pos.getY(k) - c.y) * r, c.z + (pos.getZ(k) - c.z) * r);
      }
    }
    return g;
  };
  const tube = sheath(0, 1, 110, 20, 0);
  {
    const tp = tube.getAttribute('position'),
      tuv = tube.getAttribute('uv');
    for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * 2, tp.getY(i) * 3);
  }
  // Slightly flattened, like an aluminium tool shaft.
  p.add(flatten(tube, 0.78), k.shaft);
  // A frozen sleeve of clear ice over the lower shaft.
  p.add(flatten(sheath(0.02, 0.55, 60, 14, 0.0045), 0.8), k.ice);
  // A ragged frost collar where the sleeve ends.
  {
    const c = shaft.getPointAt(0.55);
    const r = R(0.55) + 0.003;
    p.add(flatten(sheath(0.53, 0.56, 4, 9, 0.006), 0.8), k.ice);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
      p.crystal(new V(c.x + Math.cos(a) * r, c.y - 0.01, c.z + Math.sin(a) * r * 0.85), new V(Math.cos(a) * 0.8, -0.4 + rnd() * 0.9, Math.sin(a) * 0.8), 0.006, 0.022 + rnd() * 0.02, rnd() * 6, false);
    }
  }
  // Deep blue rings where the reference has its accent print, with a thin bright edge.
  for (const [a, b] of [[0.11, 0.135], [0.145, 0.16], [0.8, 0.825]]) {
    p.add(flatten(sheath(a, b, 4, 20, 0.0016), 0.78), k.band);
    for (const e of [a, b]) p.add(flatten(sheath(e - 0.002, e + 0.002, 1, 20, 0.0022), 0.78), k.edge);
  }

  // Hoarfrost: a few chunky clusters near the head.
  for (const t of [0.05, 0.12, 0.2, 0.3]) {
    const c = shaft.getPointAt(t);
    for (let i = 0; i < 3; i++) {
      const a = rnd() * Math.PI * 2;
      const base = new V(c.x + Math.cos(a) * (R(t) + 0.004), c.y + (rnd() - 0.5) * 0.02, c.z + Math.sin(a) * (R(t) + 0.004) * 0.8);
      p.crystal(base, new V(Math.cos(a), 0.7 + rnd() * 0.6, Math.sin(a)), 0.006 + rnd() * 0.003, 0.03 + rnd() * 0.03 * (1 - t), rnd() * 6, i === 0);
    }
  }

  // Trigger rest on the shaft and the spur by the pommel.
  const hook = (pts: number[][], r: number) =>
    p.add(flatten(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => sp(x, y))), 20, r, 10), 0.5), k.grip);
  hook([[212, 384], [234, 386], [252, 392], [262, 408]], 0.015);
  hook([[250, 518], [272, 524], [290, 518], [297, 500]], 0.013);

  // Pommel: a dark collar and an ice spike on top.
  const top = sp(255, 538);
  p.add(new THREE.CylinderGeometry(0.032, 0.03, 0.05, 18), k.grip, new THREE.Matrix4().makeTranslation(top.x, top.y + 0.015, ZC));
  p.add(new THREE.CylinderGeometry(0.0325, 0.0325, 0.008, 18), k.band, new THREE.Matrix4().makeTranslation(top.x, top.y + 0.043, ZC));
  const spike = new THREE.ConeGeometry(0.016, 0.05, 3);
  spike.translate(0, 0.025, 0);
  p.add(spike, k.steel, new THREE.Matrix4().compose(new V(top.x, top.y + 0.046, ZC), new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), -0.25), new V(1, 1, 0.6)));
  const tip = new THREE.ConeGeometry(0.0075, 0.022, 3);
  tip.translate(0, 0.011, 0);
  p.add(tip, k.rune, new THREE.Matrix4().compose(new V(top.x - Math.sin(-0.25) * 0.042, top.y + 0.046 + Math.cos(0.25) * 0.042, ZC), new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), -0.25), new V(1, 1, 0.6)));

  const group = p.finish(new THREE.Group());

  const glow = new THREE.SpriteMaterial({ map: glowMap(), color: '#2fb4ff', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
  const g = new THREE.Sprite(glow);
  g.position.copy(new V(hp(380, 80).x, hp(380, 80).y, ZC));
  g.scale.setScalar(0.42);
  g.name = 'ice-glow';
  group.add(g);

  // Drifting frost sparkles around the head.
  const n = 26;
  const sparks = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2,
      r = 0.05 + rnd() * 0.2;
    sparks.set([Math.cos(a) * r + 0.1, rnd() * 0.32, Math.sin(a) * r], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sparks, 3));
  const points = new THREE.Points(
    sg,
    new THREE.PointsMaterial({ map: glowMap(), color: '#d8f8ff', size: 0.018, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  points.name = 'ice-sparks';
  points.position.set(0, 0.02, ZC);
  group.add(points);
  return group;
}

let glowTex: THREE.Texture | undefined;
function glowMap() {
  return (glowTex ??= canvasTexture(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }));
}

let prototype: THREE.Group | undefined;
export function icePick() {
  prototype ??= build();
  const g = prototype.clone();
  g.name = 'putter.icepick';
  return g;
}

export function animateIcePick(group: THREE.Group, dt: number, calm: boolean) {
  if (group.name !== 'putter.icepick' || !group.visible || calm) return;
  const t = (group.userData.t = (group.userData.t ?? 0) + Math.min(dt, 0.05));
  const sparks = group.getObjectByName('ice-sparks');
  if (sparks) {
    sparks.rotation.y = t * 0.25;
    sparks.position.y = 0.03 + ((t * 0.05) % 0.06);
  }
  for (const c of group.children)
    if (c.name === 'ice-glow') (c as THREE.Sprite).material.opacity = 0.3 + 0.08 * Math.sin(t * 2.3);
}
