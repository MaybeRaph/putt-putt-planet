import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, toon } from './materials';

const V = THREE.Vector3;
const tau = Math.PI * 2;
const metal = (color: string, roughness = 0.27) => toon(color, { roughness, metalness: 0.65 });

// Bake repeated rings, teeth and windings together once. Each ball gets its own
// transforms but shares the geometry and materials with the locker preview.
export class Parts {
  batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
    g.translate(x, y, z);
    if (!this.batches.has(m)) this.batches.set(m, []);
    this.batches.get(m)!.push(g.index ? g.toNonIndexed() : g);
  }
  band(m: THREE.Material, x: number, y: number, z: number, r: number, h: number, top = r) {
    this.add(new THREE.CylinderGeometry(top, r, h, 32), m, x, y, z);
  }
  box(m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, r: number) {
    this.add(new RoundedBoxGeometry(w, h, d, 2, r), m, x, y, z);
  }
  tube(m: THREE.Material, points: THREE.Vector3[], radius: number, steps = 36) {
    this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, radius, 8, false), m);
  }
  finish() {
    const group = new THREE.Group();
    for (const [mat, parts] of this.batches) {
      const mesh = new THREE.Mesh(mergeGeometries(parts)!, mat);
      mesh.castShadow = !mat.transparent && !(mat instanceof THREE.MeshBasicMaterial);
      group.add(mesh);
    }
    return group;
  }
}

function coil() {
  const p = new Parts(),
    gold = metal('#c39249'),
    silver = metal('#d7e4ef', 0.17),
    iron = metal('#394054');
  const wire = metal('#e7894d', 0.31),
    enamel = toon('#703420', { roughness: 0.35 });
  const z = -0.069;
  // The two terminal balls sit either side of the contact point.
  for (const sign of [-1, 1]) {
    const x = 0.157 * sign;
    p.add(new THREE.SphereGeometry(0.068, 32, 20), silver, x, 0.079, z);
    p.band(gold, x, 0.15, z, 0.025, 0.068);
    p.band(enamel, x, 0.292, z, 0.048, 0.234);
    const helix = [];
    for (let i = 0; i <= 320; i++) {
      const a = (tau * i) / 16;
      helix.push(new V(x + 0.049 * Math.cos(a), 0.182 + (i * 0.219) / 320, z + 0.049 * Math.sin(a)));
    }
    p.tube(wire, helix, 0.0051, 400);
    for (const y of [0.173, 0.412]) {
      p.band(iron, x, y, z, 0.057, 0.026);
      p.band(silver, x, y, z, 0.059, 0.012);
    }
    p.band(gold, x, 0.436, z, 0.043, 0.029, 0.036);
  }
  p.tube(
    gold,
    [-1, -0.92, -0.62, 0, 0.62, 0.92, 1].map((k) => new V(0.157 * k, 0.492 - 0.055 * k ** 4, z)),
    0.021,
  );
  p.band(iron, 0, 0.513, z, 0.04, 0.062, 0.026);
  p.band(gold, 0, 0.588, z, 0.017, 0.117);
  const spring = [new V(0, 0.638, z)];
  for (let i = 0; i <= 100; i++) {
    const a = (i * tau) / 40;
    spring.push(new V(0.058 * Math.sin(a), 0.664 + (0.17 * i) / 100, z + 0.058 * Math.cos(a)));
  }
  spring.push(new V(0, 0.86, z));
  p.tube(gold, spring, 0.015, 150);
  p.band(gold, 0, 0.97, z, 0.018, 0.247);
  p.band(iron, 0, 0.976, z, 0.024, 0.172);
  for (let i = 0; i < 7; i++) p.band(gold, 0, 0.9 + i * 0.025, z, 0.025, 0.006);
  p.band(silver, 0, 1.096, z, 0.031, 0.026, 0.026);
  p.add(new THREE.SphereGeometry(0.026, 20, 12), gold, 0, 1.11, z);

  // Moving forks with a luminous centre and softer blue corona. No strobing.
  const spark = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 3.8, 5.4) });
  const aura = new THREE.MeshBasicMaterial({
    color: 0x318aff,
    transparent: true,
    opacity: 0.27,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  function arc(points: number[][], radius: number) {
    const path = points.map(([x, y, d]) => new V(x, y, z + d));
    for (const [mat, r] of [
      [spark, radius],
      [aura, radius * 2.4],
      [aura, radius * 4.1],
    ] as const)
      p.tube(mat, path, r, points.length * 3);
  }
  arc(
    [
      [-0.136, 0.086, 0.035],
      [-0.085, 0.122, 0.052],
      [-0.063, 0.102, 0.058],
      [-0.025, 0.15, 0.062],
      [0.008, 0.126, 0.067],
      [0.045, 0.138, 0.059],
      [0.072, 0.091, 0.055],
      [0.127, 0.08, 0.029],
    ],
    0.0045,
  );
  arc(
    [
      [-0.025, 0.15, 0.062],
      [-0.047, 0.19, 0.067],
      [-0.033, 0.199, 0.06],
      [-0.064, 0.235, 0.058],
    ],
    0.0018,
  );
  arc(
    [
      [0.071, 0.092, 0.055],
      [0.04, 0.071, 0.052],
      [0.05, 0.061, 0.05],
      [0.008, 0.036, 0.055],
    ],
    0.002,
  );
  for (const s of [-1, 1])
    arc(
      [
        [s * 0.19, 0.107, 0],
        [s * 0.24, 0.132, 0.007],
        [s * 0.218, 0.165, 0.01],
        [s * 0.25, 0.188, 0.015],
      ],
      0.002,
    );
  const group = p.finish();
  // Two displacement waves share the same field across the core, halo and
  // branches. Anchor the terminals and never modulate brightness.
  for (const child of group.children) {
    const mesh = child as THREE.Mesh;
    if (mesh.material !== spark && mesh.material !== aura) continue;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    geo.morphTargetsRelative = true;
    geo.morphAttributes.position = [0, Math.PI / 2].map((phase) => {
      const offsets = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i);
        const free = THREE.MathUtils.smoothstep(Math.hypot(Math.abs(x) - 0.157, y - 0.079), 0.053, 0.106);
        offsets[i * 3] = free * 0.009 * Math.cos(y * 31 + phase);
        offsets[i * 3 + 1] = free * 0.019 * Math.sin(x * 47 + y * 14 + phase);
        offsets[i * 3 + 2] = free * 0.006 * Math.sin(x * 21 - phase);
      }
      return new THREE.BufferAttribute(offsets, 3);
    });
    mesh.updateMorphTargets();
  }
  return group;
}

function trimmer() {
  const p = new Parts(),
    lime = toon('#b6d400', { roughness: 0.39 }),
    rubber = toon('#191c23', { roughness: 0.55 });
  const shell = toon('#30343a', { roughness: 0.3 }),
    steel = metal('#e0e5ec'),
    z = -0.067;
  const grip = lime.clone();
  grip.bumpMap = canvasTexture(
    512,
    (ctx, s) => {
      ctx.fillStyle = '#888';
      ctx.fillRect(0, 0, s, s);
      for (let j = 0; j < 32; j++)
        for (let i = 0; i < 24; i++) {
          const x = ((i + 0.5 + (j % 2) * 0.35) * s) / 24,
            y = (j + 0.5) * 16;
          ctx.fillStyle = '#222';
          ctx.beginPath();
          ctx.ellipse(x, y, 5, 3, 0, 0, tau);
          ctx.fill();
        }
    },
    false,
  );
  grip.bumpScale = 0.003;
  grip.map = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#a9bb80';
    for (let j = 0; j < 32; j++)
      for (let i = 0; i < 24; i++) {
        ctx.beginPath();
        ctx.ellipse(((i + 0.5 + (j % 2) * 0.35) * s) / 24, (j + 0.5) * 16, 5, 3, 0, 0, tau);
        ctx.fill();
      }
  });
  // A continuous oval handle, with a narrow waist at the neck and soft end cap.
  const profile = new THREE.CatmullRomCurve3(
    [
      [0.058, 0.184, 0.045],
      [0.088, 0.23, 0.058],
      [0.082, 0.29, 0.062],
      [0.071, 0.393, 0.058],
      [0.084, 0.54, 0.073],
      [0.106, 0.77, 0.086],
      [0.103, 1.005, 0.082],
      [0.09, 1.085, 0.069],
      [0.06, 1.115, 0.047],
      [0.001, 1.129, 0.001],
    ].map(([x, y, d]) => new V(x, y, d)),
  );
  for (const side of [0, 1, 2, 3]) {
    const pos = [],
      uv = [],
      idx = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48,
        v = profile.getPoint(t);
      const edge = 0.59 + 0.13 * Math.sin(t * Math.PI);
      const cuts = [-Math.PI - edge, -Math.PI + edge, -edge, edge, Math.PI - edge];
      for (let j = 0; j <= 24; j++) {
        const a = THREE.MathUtils.lerp(cuts[side], cuts[side + 1], j / 24);
        pos.push(v.x * Math.sin(a), v.y, z + v.z * Math.cos(a) - 0.045 * t);
        uv.push(j / 24, t);
        const k = i * 25 + j;
        if (i * j) idx.push(k - 26, k - 25, k, k - 26, k, k - 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    p.add(geo, side === 0 ? rubber : side === 2 ? shell : grip);
  }
  const buttonZ = -0.006;
  p.add(new THREE.CylinderGeometry(0.048, 0.048, 0.012, 36).rotateX(Math.PI / 2), rubber, 0, 0.615, buttonZ);
  p.add(
    new THREE.TorusGeometry(0.022, 0.003, 8, 34, Math.PI * 1.68).rotateZ(2.07),
    steel,
    0,
    0.615,
    buttonZ + 0.007,
  );
  p.box(steel, 0, 0.635, buttonZ + 0.008, 0.006, 0.026, 0.004, 0.002);
  p.box(lime, 0, 0.75, -0.005, 0.012, 0.038, 0.011, 0.005);
  p.box(lime, 0, 0.241, -0.013, 0.096, 0.093, 0.019, 0.009);
  for (let i = 0; i < 2; i++)
    p.box(rubber, 0, 0.234 + i * 0.017, -0.004, 0.05 - i * 0.02, 0.008, 0.007, 0.002);
  p.box(rubber, 0, 0.178, z, 0.176, 0.079, 0.081, 0.019);
  p.box(lime, 0, 0.088, z, 0.393, 0.165, 0.077, 0.017);
  p.box(rubber, 0, 0.088, z, 0.367, 0.151, 0.081, 0.013);
  const foil = metal('#bdc4ce').clone();
  foil.map = canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#efefef';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#222833';
    for (let i = 0; i < 38; i++)
      for (let j = 0; j < 28; j++) {
        const x = ((i + (j % 2) * 0.5) * s) / 38,
          y = (j * s) / 28;
        ctx.beginPath();
        ctx.moveTo(x - 5.5, y);
        ctx.lineTo(x, y - 14);
        ctx.lineTo(x + 5.5, y);
        ctx.lineTo(x, y + 14);
        ctx.fill();
      }
  });
  foil.map.anisotropy = 4;
  p.box(foil, 0, 0.088, z, 0.35, 0.112, 0.091, 0.008);
  for (let i = 0; i < 45; i++)
    for (const y of [0.021, 0.155]) {
      p.add(new THREE.BoxGeometry(0.0046, 0.032, 0.086), steel, (i - 22) * 0.00775, y, z);
    }
  return p.finish();
}

export function animateCoil(group: THREE.Group, dt: number, calm: boolean) {
  if (group.name !== 'putter.tesla' || !group.visible) return;
  const t = (group.userData.phase = (group.userData.phase ?? 0) + (calm ? 0 : Math.min(dt, 0.05) * 8));
  for (const child of group.children) {
    const weights = (child as THREE.Mesh).morphTargetInfluences;
    if (!weights) continue;
    weights[0] = calm ? 0 : Math.sin(t);
    weights[1] = calm ? 0 : Math.cos(t);
  }
}

const prototypes = new Map<string, THREE.Group>();
export function toolPutter(id: 'putter.tesla' | 'putter.hedge') {
  let model = prototypes.get(id);
  if (!model) {
    model = id === 'putter.tesla' ? coil() : trimmer();
    model.name = id;
    prototypes.set(id, model);
  }
  return model.clone();
}
