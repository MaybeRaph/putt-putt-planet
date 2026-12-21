import * as THREE from 'three';
import type { BossFigure } from '@ppp/shared';
import { canvasTexture } from '../materials';
import { bake } from '../landmarks';
import { rng } from '../diorama/kit';
import { TAU, V, clamp01, mix, shop, type Figure, type Own, type Shop } from './kit';
import { dress } from '../surfaces';

/**
 * The bosses themselves (v2.0), one for every planet, all made in code. Each looks along its own
 * +x, watches the ball, gets crosser with every lock you break, and slumps when it is beaten.
 */

/** A cogwheel lying in the YZ plane (its axle along x). */
function cog(k: Shop, r: number, teeth: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [da, rad] of [
      [0, r * 0.84],
      [0.22, r],
      [0.5, r],
      [0.72, r * 0.84],
    ]) {
      const x = Math.cos(a + da * step) * rad,
        y = Math.sin(a + da * step) * rad;
      if (i === 0 && da === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const hole = new THREE.Path();
    hole.absarc(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.16, 0, TAU, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: r * 0.02,
    bevelThickness: r * 0.02,
    bevelSegments: 1,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2);
  void k;
  return geo;
}

/** Meadow: the windmill grows a face (the mill itself is the hole's own machine). */
function mill(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const wood = dress(k.paint('#5b3a26', { roughness: 0.85 }), 'wood', { along: 'y' });
  const lid = k.paint('#8f3f2c', { roughness: 0.7 });
  const bone = dress(k.paint('#f6ecd2', { roughness: 0.6 }), 'wood', { along: 'y' });
  const eyes = [1, -1].map((s) => k.eye(root, V(0.5, 1.68, s * 0.4), 0.27, s, { iris: '#ffb42e', lid }));
  for (const s of [1, -1])
    k.mesh(root, new THREE.TorusGeometry(0.3, 0.045, 10, 28), wood, 0.52, 1.68, s * 0.4).rotation.y =
      Math.PI / 2;
  const brows = [1, -1].map((s) => {
    const g = new THREE.Group();
    g.position.set(0.7, 2.08, s * 0.4);
    root.add(g);
    k.mesh(g, new THREE.BoxGeometry(0.14, 0.12, 0.62), wood);
    return g;
  });
  // The gate is its mouth.
  for (let i = 0; i < 6; i++) {
    const z = (i - 2.5) * 0.18;
    k.spike(root, bone, V(0.68, 0.74, z), V(0.7, 0.55 - (i % 2) * 0.04, z), 0.07, 6);
  }
  const nose = k.mesh(root, k.blob(V(0.2, 0.17, 0.2), 0.1, 3), lid, 0.68, 1.34, 0);
  bake(root, own, [...brows, ...eyes.map((_, i) => root.children[i])]);
  void nose;
  return {
    root,
    face: V(0.7, 1.75, 0),
    reach: 5.6,
    update(m) {
      eyes.forEach((e) => e.update(m));
      brows.forEach((b, i) => {
        const s = i ? -1 : 1;
        b.rotation.x = s * mix(-0.08, 0.5, m.rage) * (1 - m.beaten) - s * m.beaten * 0.35;
        b.position.y = 2.08 + m.roar * 0.08 - m.rage * 0.05 + Math.sin(m.t * 1.3) * 0.012;
      });
    },
  };
}

/** Candy: a gumball machine with a temper. */
function candy(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const red = k.paint('#e8304f', { roughness: 0.28 });
  const gold = dress(k.paint('#ffc53d', { metalness: 0.75, roughness: 0.25 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const cream = k.paint('#fff4df', { roughness: 0.4 });
  const dark = k.paint('#35101d', { roughness: 0.9 });
  const lathe = (pts: [number, number][], mat: THREE.Material, y = 0) =>
    k.mesh(
      body,
      new THREE.LatheGeometry(
        pts.map(([r, h]) => new THREE.Vector2(r, h)),
        48,
      ),
      mat,
      0,
      y,
      0,
    );
  lathe(
    [
      [0, -0.5],
      [1.7, -0.5],
      [1.72, -0.2],
      [1.45, -0.02],
      [1.28, 0.12],
      [1.2, 0.9],
      [1.02, 1.55],
      [0.98, 1.72],
      [0, 1.72],
    ],
    red,
  );
  lathe(
    [
      [1.0, 1.6],
      [1.22, 1.62],
      [1.26, 1.74],
      [1.18, 1.86],
      [0.9, 1.88],
    ],
    gold,
  );
  lathe(
    [
      [1.46, -0.06],
      [1.56, -0.02],
      [1.5, 0.08],
      [1.34, 0.1],
    ],
    gold,
  );
  // The globe and its gumballs, shaken into place.
  const R = 1.62,
    cy = 3.15,
    r0 = 0.225;
  const r = rng(77);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 130; i++) {
    const p = V(r() - 0.5, r() - 0.5, r() - 0.5)
      .normalize()
      .multiplyScalar(Math.cbrt(r()) * (R - r0));
    p.y = p.y * 0.72 - 0.35;
    pts.push(p);
  }
  for (let it = 0; it < 40; it++)
    for (let i = 0; i < pts.length; i++) {
      pts[i].y -= 0.012;
      for (let j = 0; j < i; j++) {
        const d = pts[i].clone().sub(pts[j]);
        const l = d.length();
        if (l > 0 && l < r0 * 1.92) {
          d.multiplyScalar((r0 * 1.92 - l) / l / 2);
          pts[i].add(d);
          pts[j].sub(d);
        }
      }
      const l = pts[i].length();
      if (l > R - r0) pts[i].multiplyScalar((R - r0) / l);
    }
  const balls = new THREE.InstancedMesh(
    own(new THREE.SphereGeometry(r0, 18, 14)),
    k.paint('#ffffff', { roughness: 0.22 }),
    pts.length,
  );
  const colours = ['#ff5f8f', '#ffd23f', '#55d6ff', '#7be07b', '#b57bff', '#ff9447', '#ffffff'];
  const M = new THREE.Matrix4();
  pts.forEach((p, i) => {
    balls.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z));
    balls.setColorAt(i, new THREE.Color(colours[i % colours.length]));
  });
  const globe = new THREE.Group();
  globe.position.y = cy;
  body.add(globe);
  globe.add(balls);
  const glass = own(
    new THREE.MeshPhysicalMaterial({
      color: '#eafaff',
      transparent: true,
      opacity: 0.2,
      roughness: 0.04,
      clearcoat: 1,
      depthWrite: false,
    }),
  );
  const dome = k.mesh(globe, new THREE.SphereGeometry(R, 48, 32), glass);
  dome.castShadow = false;
  const shine = k.mesh(
    globe,
    new THREE.SphereGeometry(R * 1.004, 24, 16, 0.5, 0.7, 0.55, 0.5),
    k.paint('#ffffff', { transparent: true, opacity: 0.35, depthWrite: false }),
  );
  shine.castShadow = false;
  lathe(
    [
      [0, 1.12],
      [0.16, 1.1],
      [0.2, 0.96],
      [0.14, 0.84],
      [0.5, 0.78],
      [0.95, 0.52],
      [1.12, 0.2],
      [1.1, 0.08],
      [0, 0.08],
    ],
    red,
    cy + 1.05,
  );
  k.mesh(body, new THREE.SphereGeometry(0.2, 20, 14), gold, 0, cy + 2.28, 0);
  // Its face, on the front of the base.
  const lid = k.paint('#b81f3c', { roughness: 0.35 });
  const eyes = [1, -1].map((s) => k.eye(body, V(1.02, 1.12, s * 0.42), 0.29, s, { iris: '#7a3cff', lid }));
  const crank = new THREE.Group();
  crank.position.set(1.27, 0.68, 0);
  body.add(crank);
  k.mesh(crank, new THREE.CylinderGeometry(0.17, 0.17, 0.08, 24), gold).rotation.z = Math.PI / 2;
  k.mesh(crank, new THREE.BoxGeometry(0.1, 0.42, 0.09), gold, 0.07, 0, 0);
  k.mesh(crank, new THREE.SphereGeometry(0.075, 12, 10), cream, 0.1, 0.2, 0);
  const mouth = new THREE.Group();
  mouth.position.set(1.3, 0.26, 0);
  body.add(mouth);
  k.mesh(mouth, new THREE.BoxGeometry(0.16, 0.42, 0.92), dark);
  k.mesh(mouth, new THREE.TorusGeometry(0.34, 0.06, 10, 30), gold, 0.06, 0, 0).rotation.y = Math.PI / 2;
  mouth.children[1].scale.set(1.45, 0.72, 1);
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * 0.17;
    k.spike(mouth, cream, V(0.09, 0.2, z), V(0.11, 0.03, z), 0.075, 5);
    if (i < 4) k.spike(mouth, cream, V(0.09, -0.2, z + 0.085), V(0.11, -0.05, z + 0.085), 0.07, 5);
  }
  // Candy-cane arms, planted either side.
  const stripe = own(
    canvasTexture(64, (c, s) => {
      c.fillStyle = '#fff8f0';
      c.fillRect(0, 0, s, s);
      c.fillStyle = '#f0315a';
      for (let i = -1; i < 2; i++) {
        c.beginPath();
        c.moveTo(i * s, 0);
        c.lineTo(i * s + s / 2, 0);
        c.lineTo(i * s + s * 1.5, s);
        c.lineTo(i * s + s, s);
        c.fill();
      }
    }),
  );
  stripe.repeat.set(9, 1);
  const cane = k.paint('#ffffff', { map: stripe, roughness: 0.3 });
  const arms = [1, -1].map((s) => {
    const g = new THREE.Group();
    g.position.set(0.1, 1.45, s * 0.95);
    body.add(g);
    k.mesh(
      g,
      k.limb(
        [
          V(0, 0, 0),
          V(0.05, 0.42, s * 0.75),
          V(0.35, 0.2, s * 1.45),
          V(0.75, -0.6, s * 1.6),
          V(0.95, -1.3, s * 1.45),
        ],
        () => 0.17,
        40,
        14,
      ),
      cane,
    );
    k.mesh(g, k.blob(V(0.36, 0.3, 0.36), 0.06, 5), red, 1.0, -1.42, s * 1.45);
    k.mesh(g, k.blob(V(0.15, 0.13, 0.13), 0.04, 6, 1.6, 16), red, 1.2, -1.28, s * 1.13);
    return g;
  });
  return {
    root,
    face: V(1.3, 1.15, 0),
    reach: 6.4,
    update(m) {
      eyes.forEach((e) => e.update(m));
      const shake = m.hurt * 0.1 + m.roar * 0.05 + m.rage * 0.008;
      body.position.set(
        Math.sin(m.t * 47) * shake,
        Math.abs(Math.sin(m.t * 2.1)) * 0.03 * (1 - m.beaten),
        Math.sin(m.t * 39) * shake,
      );
      body.rotation.z = -m.beaten * 0.16;
      globe.rotation.y += m.dt * (0.1 + m.rage * 0.7 + m.roar * 4 + m.hurt * 6) * (1 - m.beaten);
      globe.rotation.x = Math.sin(m.t * 31) * shake * 0.5;
      crank.rotation.x = m.t * (0.4 + m.rage * 2.5) * (1 - m.beaten);
      mouth.scale.y = 0.75 + m.roar * 0.9 + m.rage * 0.2;
      arms.forEach(
        (a, i) =>
          (a.rotation.x = (i ? -1 : 1) * (Math.sin(m.t * 1.7 + i) * 0.05 - m.roar * 0.7 + m.beaten * 0.25)),
      );
    },
  };
}

/** Frozen: the king of the glacier, sitting over his cup. */
function king(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const ice = dress(
    own(
      new THREE.MeshPhysicalMaterial({
        color: '#9fd6f4',
        roughness: 0.2,
        flatShading: true,
        clearcoat: 0.9,
        clearcoatRoughness: 0.15,
        emissive: '#2f86cf',
        emissiveIntensity: 0.16,
      }),
    ),
    'ice',
    { size: 1.5, relief: 1.2 },
  );
  const deep = dress(
    own(
      new THREE.MeshPhysicalMaterial({
        color: '#4c93cc',
        roughness: 0.25,
        flatShading: true,
        clearcoat: 0.8,
        emissive: '#1c5fae',
        emissiveIntensity: 0.2,
      }),
    ),
    'ice',
    { size: 1.9, relief: 1.2 },
  );
  const snow = dress(k.paint('#ffffff', { roughness: 0.95 }), 'snow');
  const gold = dress(k.paint('#ffcf4d', { metalness: 0.85, roughness: 0.25 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const gem = k.glow('#ff4f7b', 0.7);
  const r = rng(41);
  /** Hewn ice: few facets, pushed about. */
  const chunk = (
    into: THREE.Object3D,
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material = ice,
  ) => {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const seen = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((n) => n.toFixed(3)).join();
      const q = seen.get(key) ?? 0.88 + r() * 0.24;
      seen.set(key, q);
      pos.setXYZ(i, pos.getX(i) * q * sx, pos.getY(i) * q * sy, pos.getZ(i) * q * sz);
    }
    geo.computeVertexNormals();
    return k.mesh(into, geo, mat, x, y, z);
  };
  // The throne: shards of ice at his back.
  const throne = new THREE.Group();
  root.add(throne);
  for (const [z, h, w] of [
    [0, 6.4, 0.95],
    [1.15, 5.5, 0.8],
    [-1.15, 5.7, 0.8],
    [2.2, 4.3, 0.75],
    [-2.2, 4.1, 0.75],
    [3.1, 2.8, 0.65],
    [-3.1, 3, 0.65],
  ] as const)
    k.spike(throne, deep, V(-1.5, -0.6, z), V(-1.9 - Math.abs(z) * 0.1, h, z * 1.18), w, 5);
  const body = new THREE.Group();
  root.add(body);
  chunk(body, 1.35, 1.7, 1.75, 0, 1, 0);
  chunk(body, 1.5, 0.8, 2.3, 0.1, 0, 0, deep);
  for (const s of [1, -1]) {
    chunk(body, 1, 0.85, 0.95, 0.05, 2.25, s * 1.75);
    k.mesh(body, k.blob(V(0.92, 0.3, 0.85), 0.12, s + 4), snow, 0.05, 2.88, s * 1.75);
    for (let i = 0; i < 4; i++)
      k.spike(
        body,
        ice,
        V(-0.4 + i * 0.3, 2.7, s * (1.9 + (i % 2) * 0.25)),
        V(-0.5 + i * 0.34, 3.6 - i * 0.12, s * (2.15 + (i % 2) * 0.35)),
        0.17,
        5,
      );
    // Arms resting forward on the arms of the throne.
    chunk(body, 0.95, 0.42, 0.48, 0.9, 1.35, s * 2.15);
    for (let i = 0; i < 5; i++)
      k.spike(
        body,
        ice,
        V(0.4 + i * 0.28, 1.05, s * 2.2),
        V(0.4 + i * 0.28, 0.55 - (i % 2) * 0.2, s * 2.2),
        0.09,
        5,
      );
  }
  const head = new THREE.Group();
  head.position.set(0.45, 3.25, 0);
  root.add(head);
  chunk(head, 0.85, 0.95, 0.85, 0, 0, 0);
  chunk(head, 0.35, 0.2, 0.8, 0.62, 0.42, 0, deep);
  chunk(head, 0.24, 0.32, 0.2, 0.9, 0.02, 0);
  k.mesh(head, new THREE.BoxGeometry(0.3, 0.14, 0.56), k.paint('#0b2440'), 0.72, -0.38, 0);
  for (let i = 0; i < 11; i++) {
    const a = (i - 5) / 5;
    k.spike(
      head,
      i % 2 ? snow : ice,
      V(0.62 - Math.abs(a) * 0.35, -0.42 - Math.abs(a) * -0.12, a * 0.72),
      V(0.85 - Math.abs(a) * 0.4, -1.75 + Math.abs(a) * 0.75, a * 0.62),
      0.2,
      6,
    );
  }
  k.mesh(
    head,
    new THREE.CylinderGeometry(0.86, 0.8, 0.26, 28, 1, true),
    own(
      new THREE.MeshStandardMaterial({
        color: '#ffcf4d',
        metalness: 0.85,
        roughness: 0.25,
        side: THREE.DoubleSide,
      }),
    ),
    0,
    0.72,
    0,
  );
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    k.spike(
      head,
      i % 3 ? gold : ice,
      V(Math.cos(a) * 0.84, 0.8, Math.sin(a) * 0.84),
      V(Math.cos(a) * 0.98, i % 3 ? 1.35 : 1.75, Math.sin(a) * 0.98),
      0.17,
      5,
    );
    if (i % 3 === 0)
      k.mesh(head, new THREE.OctahedronGeometry(0.09), gem, Math.cos(a) * 0.86, 0.72, Math.sin(a) * 0.86);
  }
  const eyes = [1, -1].map((s) =>
    k.eye(head, V(0.72, 0.16, s * 0.33), 0.2, s, {
      iris: '#39e6ff',
      lid: deep,
      white: k.paint('#0d2c4d', { roughness: 0.3 }),
      glow: 1,
    }),
  );
  bake(throne, own);
  bake(body, own);
  bake(
    head,
    own,
    eyes.map((_, i) => head.children[head.children.length - 2 + i]),
  );
  return {
    root,
    face: V(1.2, 3.3, 0),
    reach: 7.2,
    update(m) {
      eyes.forEach((e) => e.update(m));
      const breathe = Math.sin(m.t * 1.1);
      body.scale.set(1, 1 + breathe * 0.012, 1);
      head.position.y = 3.25 + breathe * 0.04 - m.beaten * 0.75;
      head.position.x = 0.45 + m.roar * 0.35 + m.beaten * 0.3;
      head.rotation.set(
        Math.sin(m.t * 33) * m.hurt * 0.08,
        Math.sin(m.t * 0.4) * 0.08,
        -0.05 + m.roar * 0.22 - m.beaten * 0.55 + Math.sin(m.t * 0.7) * 0.02,
      );
      ice.emissiveIntensity = 0.16 + m.rage * 0.35 + m.hurt * 0.6;
      root.position.y = -m.beaten * 0.6;
    },
  };
}

/** Clockwork: an alarm clock that has had enough. */
function clock(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const brass = dress(k.paint('#d9a441', { metalness: 0.85, roughness: 0.28 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const copper = dress(k.paint('#b8652f', { metalness: 0.8, roughness: 0.35 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const steel = dress(k.paint('#7d8796', { metalness: 0.85, roughness: 0.35 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const wood = dress(k.paint('#6d3f24', { roughness: 0.6 }), 'wood', { along: 'y' });
  const dark = k.paint('#1c1410', { roughness: 0.8 });
  const still = new THREE.Group();
  root.add(still);
  // The case, with the pendulum behind glass.
  k.mesh(still, new THREE.BoxGeometry(1.5, 2.3, 1.9), wood, -0.15, 0.55, 0);
  k.mesh(still, new THREE.BoxGeometry(1.75, 0.3, 2.2), brass, -0.15, -0.35, 0);
  k.mesh(still, new THREE.BoxGeometry(1.7, 0.16, 2.1), brass, -0.15, 1.72, 0);
  k.mesh(still, new THREE.BoxGeometry(0.06, 1.5, 1.2), dark, 0.62, 0.68, 0);
  for (const s of [1, -1]) k.mesh(still, new THREE.BoxGeometry(0.1, 1.62, 0.1), brass, 0.65, 0.68, s * 0.62);
  for (const y of [-0.12, 1.48]) k.mesh(still, new THREE.BoxGeometry(0.1, 0.1, 1.34), brass, 0.65, y, 0);
  const pendulum = new THREE.Group();
  pendulum.position.set(0.72, 1.45, 0);
  root.add(pendulum);
  k.mesh(pendulum, new THREE.BoxGeometry(0.03, 1.1, 0.05), brass, 0, -0.55, 0);
  k.mesh(pendulum, new THREE.CylinderGeometry(0.24, 0.24, 0.07, 30), brass, 0, -1.15, 0).rotation.z =
    Math.PI / 2;
  // The gears that drive it.
  const gears: { g: THREE.Mesh; v: number }[] = [];
  const gear = (
    r: number,
    teeth: number,
    x: number,
    y: number,
    z: number,
    v: number,
    mat: THREE.Material,
  ) => {
    const g = k.mesh(root, cog(k, r, teeth, 0.16), mat, x, y, z);
    gears.push({ g, v });
  };
  for (const s of [1, -1]) {
    gear(0.95, 14, -0.1, 0.75, s * 1.75, s * 0.5, brass);
    gear(0.6, 9, 0.12, 2.0, s * 2.05, -s * 0.78, copper);
    gear(0.45, 8, 0.2, -0.05, s * 2.65, -s * 0.9, steel);
  }
  // The head: the clock face, bells on top.
  const head = new THREE.Group();
  head.position.set(0.1, 3.35, 0);
  root.add(head);
  const drum = k.mesh(head, new THREE.CylinderGeometry(1.5, 1.5, 0.75, 56), copper);
  drum.rotation.z = Math.PI / 2;
  const rim = k.mesh(head, new THREE.TorusGeometry(1.5, 0.13, 14, 60), brass, 0.38, 0, 0);
  rim.rotation.y = Math.PI / 2;
  const dial = own(
    canvasTexture(
      512,
      (c, s) => {
        const g = c.createRadialGradient(s / 2, s / 2, s * 0.1, s / 2, s / 2, s * 0.5);
        g.addColorStop(0, '#fff6df');
        g.addColorStop(0.8, '#f2ddb2');
        g.addColorStop(1, '#c99c58');
        c.fillStyle = g;
        c.fillRect(0, 0, s, s);
        c.translate(s / 2, s / 2);
        c.fillStyle = '#3a2413';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `700 ${s * 0.085}px Georgia, serif`;
        ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
          c.save();
          c.rotate((i / 12) * TAU);
          c.fillText(n, 0, -s * 0.405);
          c.restore();
        });
        for (let i = 0; i < 60; i++) {
          c.save();
          c.rotate((i / 60) * TAU);
          c.fillRect(-s * 0.003, -s * 0.475, s * (i % 5 ? 0.006 : 0.012), s * 0.018);
          c.restore();
        }
      },
      false,
    ),
  );
  const face = k.mesh(
    head,
    new THREE.CircleGeometry(1.42, 56),
    own(
      new THREE.MeshStandardMaterial({
        map: dial,
        roughness: 0.5,
        emissive: '#ffdf9a',
        emissiveIntensity: 0.12,
      }),
    ),
    0.385,
    0,
    0,
  );
  face.rotation.y = Math.PI / 2;
  const eyes = [1, -1].map((s) =>
    k.eye(head, V(0.36, 0.26, s * 0.48), 0.31, s, { iris: '#ff5a2a', lid: brass }),
  );
  for (const s of [1, -1])
    k.mesh(head, new THREE.TorusGeometry(0.34, 0.045, 10, 30), brass, 0.42, 0.26, s * 0.48).rotation.y =
      Math.PI / 2;
  // Its hands are its moustache.
  const hand = (len: number, w: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(0.56, -0.16, 0);
    head.add(g);
    const shape = new THREE.Shape();
    shape.moveTo(0, -w);
    shape.quadraticCurveTo(len * 0.5, -w * 2.1, len, 0);
    shape.quadraticCurveTo(len * 0.5, w * 2.1, 0, w);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
    geo.rotateY(-Math.PI / 2);
    k.mesh(g, geo, dark);
    return g;
  };
  const hands = [hand(1.05, 0.075), hand(0.78, 0.095)];
  k.mesh(head, new THREE.SphereGeometry(0.15, 20, 14), brass, 0.58, -0.16, 0);
  const jaw = new THREE.Group();
  jaw.position.set(0.4, -0.62, 0);
  head.add(jaw);
  const gape = k.mesh(jaw, new THREE.CircleGeometry(0.42, 30), dark, 0.02, 0, 0);
  gape.rotation.y = Math.PI / 2;
  gape.scale.y = 0.6;
  for (let i = 0; i < 6; i++) {
    const z = (i - 2.5) * 0.125;
    k.mesh(jaw, new THREE.BoxGeometry(0.05, 0.1, 0.1), brass, 0.05, 0.17 - Math.abs(i - 2.5) * 0.025, z);
    k.mesh(jaw, new THREE.BoxGeometry(0.05, 0.1, 0.1), brass, 0.05, -0.17 + Math.abs(i - 2.5) * 0.025, z);
  }
  const bells = [1, -1].map((s) => {
    const g = new THREE.Group();
    g.position.set(0, 1.55, s * 0.85);
    g.rotation.x = s * 0.5;
    head.add(g);
    k.mesh(g, new THREE.SphereGeometry(0.6, 30, 14, 0, TAU, 0, Math.PI / 2), brass, 0, 0.14, 0);
    k.mesh(g, new THREE.CylinderGeometry(0.06, 0.06, 0.4, 10), steel);
    k.mesh(g, new THREE.SphereGeometry(0.1, 12, 10), copper, 0, 0.78, 0);
    return g;
  });
  const hammer = new THREE.Group();
  hammer.position.set(0, 1.45, 0);
  head.add(hammer);
  k.mesh(hammer, new THREE.CylinderGeometry(0.045, 0.045, 0.7, 8), steel, 0, 0.35, 0);
  k.mesh(hammer, new THREE.SphereGeometry(0.17, 16, 12), steel, 0, 0.75, 0);
  bake(still, own);
  return {
    root,
    face: V(0.6, 3.3, 0),
    reach: 7,
    update(m) {
      eyes.forEach((e) => e.update(m));
      const run = 1 - m.beaten;
      for (const g of gears) g.g.rotation.x += m.dt * g.v * (1 + m.rage * 2.2 + m.roar * 4) * run;
      pendulum.rotation.x = Math.sin(m.t * (2.2 + m.rage * 2.4)) * 0.34 * run;
      hands[0].rotation.x = Math.PI * 0.08 + Math.sin(m.t * 1.4) * 0.05 + m.t * 0.6 * m.rage * run;
      hands[1].rotation.x = Math.PI * 0.92 - Math.sin(m.t * 1.4) * 0.05 - m.t * 0.35 * m.rage * run;
      jaw.scale.set(1, 0.55 + m.roar * 1.1 + m.rage * 0.25, 1);
      const ring = clamp01(m.roar + m.hurt);
      hammer.rotation.x = Math.sin(m.t * 52) * 0.42 * ring;
      bells.forEach((b, i) => (b.position.y = 1.55 + Math.abs(Math.sin(m.t * 52 + i * 1.5)) * 0.06 * ring));
      head.rotation.set(
        Math.sin(m.t * 41) * ring * 0.03 + m.beaten * 0.35,
        Math.sin(m.t * 0.6) * 0.1,
        m.roar * 0.12 - m.beaten * 0.25,
      );
      head.position.y = 3.35 + Math.sin(m.t * (2.2 + m.rage * 2.4) * 2) * 0.03 * run - m.beaten * 0.3;
    },
  };
}

const SWIRL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Space: a black hole with eyes. */
function hollow(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const swirl = own(
    new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, rage: { value: 0 }, fade: { value: 1 } },
      vertexShader: SWIRL_VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float time, rage, fade;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);
          float arm = a * 3.0 + 7.0 / (r + 0.22) - time * (1.6 + rage * 2.6);
          float s = pow(0.5 + 0.5 * sin(arm), 3.0);
          float fine = 0.5 + 0.5 * sin(arm * 3.0 + r * 40.0);
          float edge = smoothstep(1.0, 0.55, r) * smoothstep(0.1, 0.24, r);
          float glow = exp(-r * 5.0) * 1.6;
          vec3 hot = mix(vec3(0.45, 0.16, 1.0), vec3(1.0, 0.5, 0.16), clamp(1.25 - r * 2.4 + rage * 0.35, 0.0, 1.0));
          float k = (s * (0.35 + 0.35 * fine) * edge + glow * edge) * (0.55 + rage * 0.45) * fade;
          gl_FragColor = vec4(hot * k * 1.7, k);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    }),
  );
  const pool = k.mesh(root, new THREE.PlaneGeometry(7.4, 7.4), swirl, 0, 0.012, 0);
  pool.rotation.x = -Math.PI / 2;
  pool.castShadow = pool.receiveShadow = false;
  const mouth = k.mesh(
    root,
    new THREE.CircleGeometry(0.5, 40),
    own(new THREE.MeshBasicMaterial({ color: '#000000', polygonOffset: true, polygonOffsetFactor: -5 })),
    0,
    0.016,
    0,
  );
  mouth.rotation.x = -Math.PI / 2;
  mouth.castShadow = false;
  // The thing itself, hanging over its own mouth.
  const orb = new THREE.Group();
  orb.position.y = 1.75;
  root.add(orb);
  const heart = k.mesh(
    orb,
    new THREE.SphereGeometry(0.72, 48, 32),
    own(new THREE.MeshBasicMaterial({ color: '#04020a' })),
  );
  heart.castShadow = true;
  const halo = own(
    new THREE.ShaderMaterial({
      uniforms: { rage: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN, vV;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vV;
        uniform float rage;
        void main() {
          float f = 1.0 - abs(dot(vN, vV));
          float ring = smoothstep(0.55, 0.86, f) * smoothstep(1.0, 0.9, f);
          vec3 c = mix(vec3(0.75, 0.55, 1.0), vec3(1.0, 0.62, 0.3), rage);
          gl_FragColor = vec4(c * ring * 2.4, ring);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  k.mesh(orb, new THREE.SphereGeometry(0.86, 48, 32), halo).castShadow = false;
  const disc = own(
    new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, rage: { value: 0 } },
      vertexShader: SWIRL_VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float time, rage;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float band = smoothstep(0.42, 0.5, r) * smoothstep(1.0, 0.72, r);
          float a = atan(p.y, p.x);
          float streak = 0.55 + 0.45 * sin(r * 60.0 + sin(a * 2.0 - time * 3.0) * 2.0) * sin(a * 5.0 - time * (4.0 + rage * 5.0) + r * 16.0);
          float side = 0.7 + 0.5 * cos(a - 0.6);
          vec3 c = mix(vec3(1.0, 0.92, 0.75), vec3(1.0, 0.36, 0.12), smoothstep(0.5, 0.92, r));
          c = mix(c, vec3(0.66, 0.36, 1.0), smoothstep(0.72, 1.0, r) * (1.0 - rage * 0.7));
          float k = band * streak * side;
          gl_FragColor = vec4(c * k * 2.2, k);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  const ring = k.mesh(orb, new THREE.PlaneGeometry(3.6, 3.6), disc);
  ring.rotation.set(-Math.PI / 2 + 0.3, 0.22, 0);
  ring.castShadow = ring.receiveShadow = false;
  const face = new THREE.Group();
  orb.add(face);
  const flame = k.glow('#ff9a3d', 2.2);
  const slits = [1, -1].map((s) => {
    const geo = new THREE.SphereGeometry(0.17, 24, 14);
    const e = k.mesh(face, geo, flame, 0.63, 0.12, s * 0.27);
    e.scale.set(0.3, 0.42, 1);
    e.rotation.x = -s * 0.45;
    e.castShadow = false;
    return e;
  });
  const grin = k.mesh(
    face,
    new THREE.TorusGeometry(0.28, 0.028, 8, 26, Math.PI * 0.8),
    flame,
    0.62,
    -0.08,
    0,
  );
  grin.rotation.set(Math.PI * 0.9, Math.PI / 2, 0, 'YXZ');
  grin.castShadow = false;
  // Rocks on their way in.
  const r = rng(9);
  const rocks = Array.from({ length: 16 }, () => {
    const m = k.mesh(
      root,
      new THREE.DodecahedronGeometry(0.05 + r() * 0.1, 0),
      k.paint(r() < 0.5 ? '#7d749c' : '#a69bc7', { flatShading: true }),
    );
    return { m, a: r() * TAU, d: 1.2 + r() * 1.9, y: 1.1 + r() * 1.5, v: 0.4 + r() * 0.5 };
  });
  const at = V();
  return {
    root,
    face: V(0.6, 1.75, 0),
    reach: 5.2,
    update(m) {
      swirl.uniforms.time.value = disc.uniforms.time.value = m.t;
      swirl.uniforms.rage.value = disc.uniforms.rage.value = halo.uniforms.rage.value = m.rage;
      swirl.uniforms.fade.value = 1 - m.beaten;
      const s =
        (1 + m.rage * 0.18 + m.roar * 0.14 - m.hurt * 0.16 + Math.sin(m.t * 1.6) * 0.02) *
        (1 - m.beaten * 0.96);
      orb.scale.setScalar(s);
      orb.position.y = 1.75 + Math.sin(m.t * 0.9) * 0.08;
      let yaw = Math.sin(m.t * 0.5) * 0.2;
      if (m.look) {
        at.copy(m.look);
        root.worldToLocal(at);
        yaw = Math.atan2(-at.z, at.x);
      }
      const d = Math.atan2(Math.sin(yaw - face.rotation.y), Math.cos(yaw - face.rotation.y));
      face.rotation.y += d * Math.min(1, m.dt * 5);
      face.rotation.z = -0.3;
      const blink = m.t % 3.9 < 0.14 ? 0.1 : 1;
      slits.forEach((e) => (e.scale.y = 0.42 * blink * (1 + m.roar * 0.8) * (1 - m.hurt * 0.7)));
      grin.scale.set(1 + m.roar * 0.5, 1 + m.roar * 0.9, 1);
      ring.rotation.z = m.t * 0.2;
      for (const x of rocks) {
        const life = (m.t * x.v * 0.12 * (1 + m.rage) + x.a) % 1;
        const rad = mix(x.d, 0.6, life) * (1 - m.beaten * 0.9);
        const a = x.a * 7 + m.t * x.v + life * 5;
        x.m.position.set(Math.cos(a) * rad, mix(x.y, 1.75, life), Math.sin(a) * rad);
        x.m.rotation.set(m.t * x.v, m.t, 0);
        x.m.scale.setScalar(1 - life * 0.75);
      }
    },
  };
}

/** Sakura: the nine-tailed fox who keeps the thousand gates. */
function fox(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const fur = dress(k.paint('#ffffff', { vertexColors: true, roughness: 0.92 }), 'moss', {
    size: 0.6,
    relief: 0.6,
    tone: 0.8,
  });
  const red = k.paint('#d8402c', { roughness: 0.8 });
  const ink = k.ink;
  const white = new THREE.Color('#fffaf2'),
    cream = new THREE.Color('#f0d9c4'),
    rust = new THREE.Color('#d8432e'),
    gold = new THREE.Color('#ffbf5a');
  const coat = (geo: THREE.BufferGeometry, y0: number, y1: number) =>
    k.tint(geo, (p, n, out) => {
      out.copy(cream).lerp(white, clamp01((p.y - y0) / (y1 - y0)) * 0.75 + 0.25 * clamp01(n.y + 0.4));
    });
  const body = new THREE.Group();
  root.add(body);
  k.mesh(body, coat(k.blob(V(1.15, 1, 1.25), 0.07, 2), -1, 0.6), fur, -0.35, 0.55, 0);
  k.mesh(body, coat(k.blob(V(0.78, 1.3, 0.8), 0.06, 3), -1.2, 0.8), fur, 0.3, 1.45, 0);
  for (const s of [1, -1]) {
    k.mesh(body, coat(k.blob(V(0.78, 0.62, 0.45), 0.06, 4 + s), -0.6, 0.5), fur, -0.05, 0.3, s * 1.05);
    k.mesh(
      body,
      coat(
        k.limb(
          [V(0.55, 1.7, s * 0.42), V(0.85, 1.0, s * 0.46), V(0.95, 0.3, s * 0.42), V(1, -0.3, s * 0.42)],
          (t) => mix(0.34, 0.2, t),
        ),
        -0.4,
        1.6,
      ),
      fur,
    );
    k.mesh(body, coat(k.blob(V(0.36, 0.2, 0.27), 0.05, 6), -0.2, 0.2), fur, 1.14, -0.26, s * 0.42);
    k.mesh(body, new THREE.TorusGeometry(0.225, 0.045, 8, 22), red, 0.97, 0.12, s * 0.42).rotation.x =
      Math.PI / 2;
  }
  // A ruff of long fur, and the bell round its neck.
  const r = rng(23);
  const tuft = (into: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, w: number, tip = 0): void => {
    const geo = new THREE.ConeGeometry(w, a.distanceTo(b), 7, 3);
    const c = new THREE.Color();
    k.tint(geo, (p, _n, out) => {
      c.copy(white).lerp(rust, tip * clamp01(p.y / a.distanceTo(b) + 0.35));
      out.copy(c);
    });
    const m = k.mesh(into, geo, fur);
    m.position.lerpVectors(a, b, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  };
  for (let i = 0; i < 34; i++) {
    const a = (r() - 0.5) * 3.4,
      row = i % 3;
    const y = 2.35 - row * 0.24;
    const rad = 0.42 + row * 0.13;
    const from = V(0.35 + Math.cos(a) * rad, y, Math.sin(a) * rad);
    tuft(body, from, from.clone().add(V(Math.cos(a) * 0.36, -0.52 - r() * 0.16, Math.sin(a) * 0.36)), 0.15);
  }
  k.mesh(
    body,
    new THREE.SphereGeometry(0.17, 20, 14),
    k.paint('#ffc53d', { metalness: 0.85, roughness: 0.25 }),
    1.16,
    1.88,
    0,
  );
  const head = new THREE.Group();
  head.position.set(0.6, 2.95, 0);
  root.add(head);
  k.mesh(head, coat(k.blob(V(0.66, 0.58, 0.72), 0.04, 9), -0.6, 0.4), fur);
  const snout = k.limb([V(0.3, -0.1, 0), V(0.72, -0.17, 0), V(1.08, -0.24, 0)], (t) =>
    mix(0.36, 0.13, Math.pow(t, 0.8)),
  );
  k.mesh(head, coat(snout, -0.6, 0.2), fur);
  k.mesh(head, k.blob(V(0.1, 0.08, 0.11), 0, 1, 1, 16), ink, 1.17, -0.18, 0);
  const jaw = new THREE.Group();
  jaw.position.set(0.42, -0.32, 0);
  head.add(jaw);
  k.mesh(
    jaw,
    coat(
      k.limb([V(0, 0, 0), V(0.3, -0.03, 0), V(0.56, -0.02, 0)], (t) => mix(0.2, 0.08, t), 16, 10),
      -0.4,
      0.2,
    ),
    fur,
  );
  k.mesh(jaw, k.blob(V(0.26, 0.03, 0.08), 0, 1, 1, 12), k.paint('#f2788f'), 0.3, 0.11, 0);
  for (const s of [1, -1]) {
    const ear = k.spike(head, fur, V(-0.05, 0.3, s * 0.42), V(-0.12, 1.32, s * 0.62), 0.32, 14);
    k.tint(ear.geometry, (p, _n, out) => out.copy(white).lerp(rust, clamp01(p.y * 1.7 - 0.1)));
    ear.scale.x = 0.55;
    const inner = k.spike(
      head,
      k.paint('#f7a3a0', { roughness: 0.9 }),
      V(0.07, 0.36, s * 0.43),
      V(-0.02, 1.06, s * 0.57),
      0.19,
      12,
    );
    inner.scale.x = 0.5;
    for (let i = 0; i < 4; i++)
      tuft(
        head,
        V(0.15 - i * 0.1, -0.12 - i * 0.07, s * 0.58),
        V(-0.1 - i * 0.1, -0.42 - i * 0.12, s * (1.02 - i * 0.06)),
        0.13,
      );
    // Painted marks, like a festival mask.
    for (const [x, y, z, w, turn] of [
      [0.52, 0.4, 0.3, 0.07, 0.9],
      [0.6, -0.12, 0.5, 0.05, -0.5],
      [0.55, -0.22, 0.52, 0.045, -0.7],
    ] as const) {
      const m = k.mesh(head, k.blob(V(0.05, w, 0.2), 0, 1, 1, 14), red, x, y, s * z);
      m.rotation.set(s * turn, s * -0.55, 0);
      m.castShadow = false;
    }
    k.spike(jaw, k.paint('#fffdf2'), V(0.46, 0.05, s * 0.07), V(0.47, 0.19, s * 0.075), 0.03, 6);
  }
  const mark = k.mesh(head, new THREE.OctahedronGeometry(0.1, 0), k.glow('#ff5a36', 0.9), 0.62, 0.32, 0);
  mark.scale.set(0.35, 1.5, 0.8);
  const eyes = [1, -1].map((s) =>
    k.eye(head, V(0.52, 0.09, s * 0.3), 0.155, s, { iris: '#ffc21a', lid: red, slit: true, glow: 0.7 }),
  );
  // Nine tails.
  const fire = new THREE.Color();
  const flames: THREE.Mesh[] = [];
  const tails = Array.from({ length: 9 }, (_, i) => {
    const u = (i - 4) / 4;
    const g = new THREE.Group();
    g.position.set(-1.0 - (i % 2) * 0.18, 0.25, u * 0.45);
    root.add(g);
    const h = 4.3 - Math.abs(u) * 0.9,
      w = u * 3.6;
    const pts = [
      V(0, 0, 0),
      V(-0.65, 0.55, w * 0.18),
      V(-0.95, h * 0.42, w * 0.5),
      V(-0.75, h * 0.78, w * 0.86),
      V(-0.15, h, w),
    ];
    const geo = k.limb(
      pts,
      (t) => 0.1 + 0.36 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.85) * (0.55 + t * 0.6),
      64,
      24,
    );
    const uv = geo.getAttribute('uv');
    let n = 0;
    k.tint(geo, (_p, _n, out) => {
      const t = uv.getX(n++);
      const jag = 0.72 + 0.05 * Math.sin(uv.getY(n - 1) * TAU * 4);
      out.copy(cream).lerp(white, clamp01(t * 2));
      // (Bled over a few rings, or the edge shows the mesh.)
      const dip = THREE.MathUtils.smoothstep(t, jag - 0.05, jag + 0.03);
      out.lerp(fire.copy(rust).lerp(gold, clamp01((t - jag) / 0.3)), dip);
    });
    k.mesh(g, geo, fur);
    const f = k.mesh(
      g,
      new THREE.SphereGeometry(0.13, 14, 10),
      k.glow('#6fd6ff', 1.6, { transparent: true, opacity: 0.85 }),
      -0.02,
      h + 0.24,
      w,
    );
    flames.push(f);
    return g;
  });
  bake(body, own);
  return {
    root,
    face: V(1.3, 2.95, 0),
    reach: 6.6,
    update(m) {
      eyes.forEach((e) => e.update(m));
      tails.forEach((g, i) => {
        const u = (i - 4) / 4;
        g.rotation.x =
          Math.sin(m.t * (1.1 + m.rage) + i * 0.7) * (0.05 + m.rage * 0.03) +
          u * m.roar * 0.2 +
          u * m.beaten * 0.7;
        g.rotation.z = Math.sin(m.t * 0.9 + i) * 0.03 - m.beaten * 0.4 + m.roar * -0.12;
      });
      flames.forEach((f, i) => {
        const s = (0.8 + Math.sin(m.t * 9 + i * 2) * 0.2) * (0.6 + m.rage * 0.9) * (1 - m.beaten);
        f.scale.set(s, s * 1.7, s);
      });
      jaw.rotation.z = -0.06 - m.roar * 0.55 - m.beaten * 0.1;
      head.position.set(0.6 + m.roar * 0.25, 2.95 + Math.sin(m.t * 1.2) * 0.03 - m.beaten * 0.9, 0);
      head.rotation.set(
        Math.sin(m.t * 0.6) * 0.06 + Math.sin(m.t * 37) * m.hurt * 0.07,
        Math.sin(m.t * 0.45) * 0.14,
        m.roar * 0.25 - m.beaten * 0.5,
      );
      body.scale.y = 1 + Math.sin(m.t * 1.2) * 0.01;
    },
  };
}

/** Lagoon: the kraken in its teacup. */
function kraken(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const china = own(
    canvasTexture(512, (c, s) => {
      c.fillStyle = '#fbf7ec';
      c.fillRect(0, 0, s, s);
      c.strokeStyle = '#2f62b5';
      c.fillStyle = '#2f62b5';
      c.lineWidth = s * 0.012;
      for (const y of [0.06, 0.1, 0.9, 0.94]) {
        c.beginPath();
        c.moveTo(0, y * s);
        c.lineTo(s, y * s);
        c.stroke();
      }
      // Waves and little boats, the old blue pattern.
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < 4; i++) {
          const x = ((i + (row ? 0.5 : 0)) / 4) * s,
            y = (0.34 + row * 0.34) * s;
          c.lineWidth = s * 0.009;
          for (let q = 0; q < 3; q++) {
            c.beginPath();
            c.arc(x, y + s * 0.05, s * (0.03 + q * 0.022), Math.PI, TAU);
            c.stroke();
          }
          c.beginPath();
          c.moveTo(x + s * 0.11, y);
          c.lineTo(x + s * 0.17, y);
          c.lineTo(x + s * 0.155, y + s * 0.025);
          c.lineTo(x + s * 0.12, y + s * 0.025);
          c.fill();
          c.beginPath();
          c.moveTo(x + s * 0.14, y - s * 0.07);
          c.lineTo(x + s * 0.165, y - s * 0.008);
          c.lineTo(x + s * 0.14, y - s * 0.008);
          c.fill();
        }
    }),
  );
  china.wrapS = THREE.RepeatWrapping;
  china.repeat.set(2, 1);
  const cup = k.paint('#ffffff', { map: china, roughness: 0.16 });
  const gold = dress(k.paint('#ffcb4a', { metalness: 0.85, roughness: 0.22 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const outer = [
    [1.38, -1.1],
    [1.4, -0.8],
    [1.43, -0.4],
    [1.5, -0.05],
    [1.6, 0.16],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  k.mesh(root, new THREE.LatheGeometry(outer, 60), cup);
  k.mesh(
    root,
    new THREE.LatheGeometry(
      [
        [1.6, 0.16],
        [1.55, 0.16],
        [1.42, -0.12],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
      60,
    ),
    k.paint('#fbf7ec', { roughness: 0.16, side: THREE.DoubleSide }),
  );
  k.mesh(root, new THREE.TorusGeometry(1.575, 0.028, 10, 70), gold, 0, 0.165, 0).rotation.x = Math.PI / 2;
  const ear = k.mesh(
    root,
    k.limb(
      [
        V(-1.0, 0.0, -1.05),
        V(-1.45, 0.22, -1.5),
        V(-1.75, -0.12, -1.8),
        V(-1.5, -0.5, -1.55),
        V(-1.0, -0.55, -1.05),
      ],
      () => 0.1,
      30,
      12,
    ),
    k.paint('#fbf7ec', { roughness: 0.16 }),
  );
  void ear;
  const tea = k.mesh(
    root,
    new THREE.CircleGeometry(1.47, 48),
    k.paint('#8a4a1c', { roughness: 0.08, transparent: true, opacity: 0.92 }),
    0,
    0.02,
    0,
  );
  tea.rotation.x = -Math.PI / 2;
  // The beast.
  const skin = dress(k.paint('#ffffff', { vertexColors: true, roughness: 0.42 }), 'candy', {
    size: 0.6,
    relief: 0.6,
    tone: 0.8,
  });
  const plum = new THREE.Color('#7c2a78'),
    rose = new THREE.Color('#e2608f'),
    night = new THREE.Color('#3d1450');
  const hide = (geo: THREE.BufferGeometry, seed: number) =>
    k.tint(geo, (p, n, out) => {
      const spot = Math.sin(p.x * 6 + seed) * Math.sin(p.y * 6.5 + seed * 2) * Math.sin(p.z * 6 - seed);
      out.copy(plum).lerp(night, clamp01(0.45 - p.y * 0.35));
      out.lerp(rose, clamp01((spot - 0.28) * 7) * 0.8 + clamp01(n.y - 0.35) * 0.25);
    });
  const beast = new THREE.Group();
  root.add(beast);
  const mantle = k.mesh(beast, hide(k.blob(V(1.15, 1.5, 1.2), 0.08, 5, 1.4, 48), 1), skin, -0.35, 1.65, 0);
  mantle.rotation.z = 0.28;
  k.mesh(beast, hide(k.blob(V(1.0, 0.85, 1.12), 0.05, 6), 3), skin, 0.1, 0.62, 0);
  const lid = k.paint('#8e3380', { roughness: 0.45 });
  const eyes = [1, -1].map((s) =>
    k.eye(beast, V(0.72, 0.98, s * 0.55), 0.36, s, { iris: '#ffd21f', lid, slit: true, glow: 0.5 }),
  );
  const jaw = new THREE.Group();
  jaw.position.set(0.98, 0.42, 0);
  beast.add(jaw);
  const beak = k.paint('#2a1320', { roughness: 0.35 });
  const up = k.spike(jaw, beak, V(-0.12, 0.06, 0), V(0.34, -0.06, 0), 0.24, 10);
  const low = k.spike(jaw, beak, V(-0.12, -0.1, 0), V(0.24, -0.12, 0), 0.19, 10);
  // Arms hooked over the rim.
  const hooks = Array.from({ length: 6 }, (_, i) => {
    const a = -1.35 + i * 0.54 + (i > 2 ? 2.5 : 0);
    const g = new THREE.Group();
    g.rotation.y = -a;
    root.add(g);
    k.mesh(
      g,
      hide(
        k.limb(
          [
            V(0.7, -0.1, 0),
            V(1.15, 0.42, 0.05),
            V(1.62, 0.4, 0),
            V(1.82, -0.05, -0.08),
            V(1.68, -0.42, -0.16),
            V(1.62, -0.52, 0.06),
          ],
          (t) => mix(0.23, 0.04, t),
          34,
          12,
        ),
        i,
      ),
      skin,
    );
    return g;
  });
  // A captain's hat, for some reason.
  const hat = new THREE.Group();
  hat.position.set(-0.62, 3.02, 0);
  hat.rotation.z = 0.26;
  beast.add(hat);
  k.mesh(
    hat,
    new THREE.CylinderGeometry(0.5, 0.42, 0.24, 30),
    k.paint('#22305e', { roughness: 0.8 }),
    0,
    0.1,
    0,
  );
  k.mesh(hat, k.blob(V(0.6, 0.2, 0.6), 0.03, 2), k.paint('#fbfaf4', { roughness: 0.8 }), 0, 0.3, 0);
  k.mesh(hat, new THREE.TorusGeometry(0.44, 0.035, 8, 34), gold, 0, 0.02, 0).rotation.x = Math.PI / 2;
  const peak = k.mesh(
    hat,
    new THREE.CylinderGeometry(0.4, 0.46, 0.04, 26, 1, false, 0, Math.PI),
    k.ink,
    0.2,
    -0.02,
    0,
  );
  peak.rotation.z = -0.2;
  k.mesh(hat, new THREE.TorusGeometry(0.07, 0.022, 8, 18), gold, 0.47, 0.14, 0).rotation.y = Math.PI / 2;
  const bubbles = Array.from({ length: 7 }, (_, i) =>
    k.mesh(
      root,
      new THREE.SphereGeometry(0.05 + (i % 3) * 0.025, 12, 10),
      k.paint('#e7c79a', { transparent: true, opacity: 0.6, roughness: 0.1 }),
    ),
  );
  return {
    root,
    face: V(0.9, 1.0, 0),
    reach: 5.8,
    update(m) {
      eyes.forEach((e) => e.update(m));
      const bob = Math.sin(m.t * 1.5);
      beast.position.y = bob * 0.06 + m.roar * 0.25 - m.beaten * 2.6;
      beast.rotation.set(
        Math.sin(m.t * 0.8) * 0.05 + Math.sin(m.t * 35) * m.hurt * 0.07,
        Math.sin(m.t * 0.5) * 0.16,
        m.roar * 0.16,
      );
      const squash = 1 + Math.sin(m.t * 3) * 0.02 + m.hurt * 0.1;
      mantle.scale.set(squash, 2 - squash + m.roar * 0.08, squash);
      up.rotation.z = -Math.PI / 2 - 0.25 + m.roar * 0.5;
      low.rotation.z = -Math.PI / 2 - 0.05 - m.roar * 0.55;
      hooks.forEach((g, i) => {
        g.scale.setScalar(1 - m.beaten * 0.35);
        g.position.y = Math.sin(m.t * 1.7 + i) * 0.03 - m.beaten * 0.9;
      });
      tea.scale.setScalar(1 + Math.sin(m.t * 2.3) * 0.004);
      bubbles.forEach((b, i) => {
        const u = (m.t * (0.25 + m.rage * 0.4) + i / 7) % 1;
        const a = i * 2.4;
        b.position.set(Math.cos(a) * 1.22, 0.02 + u * (0.5 + m.rage * 0.7), Math.sin(a) * 1.22);
        b.scale.setScalar(Math.sin(u * Math.PI) * (0.7 + m.rage * 0.6));
      });
    },
  };
}

/** Temple: the dragon coiled round the cloud throne. */
function dragon(own: Own): Figure {
  const k = shop(own);
  const root = new THREE.Group();
  const scales = own(
    canvasTexture(128, (c, s) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, s, s);
      const n = 4;
      for (let y = n; y >= 0; y--)
        for (let x = -1; x <= n; x++) {
          const cx = ((x + (y % 2 ? 0.5 : 0)) / n) * s + s / n / 2,
            cy = (y / n) * s;
          const g = c.createRadialGradient(cx, cy, 0, cx, cy, s / n / 1.35);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.72, '#dfe9e4');
          g.addColorStop(1, '#6f8f8a');
          c.fillStyle = g;
          c.beginPath();
          c.arc(cx, cy, s / n / 1.35, 0, TAU);
          c.fill();
        }
    }),
  );
  scales.wrapS = scales.wrapT = THREE.RepeatWrapping;
  scales.repeat.set(26, 3);
  const skin = dress(
    k.paint('#ffffff', { map: scales, vertexColors: true, roughness: 0.34, metalness: 0.15 }),
    'candy',
    { size: 0.6, relief: 0.6, tone: 0.8 },
  );
  const plain = dress(k.paint('#ffffff', { vertexColors: true, roughness: 0.4 }), 'candy', {
    size: 0.6,
    relief: 0.6,
    tone: 0.8,
  });
  const gold = dress(k.paint('#ffc648', { metalness: 0.8, roughness: 0.26 }), 'metal', { size: 0.8, relief: 0.6, tone: 0.5 });
  const fire = k.paint('#ff6a2b', { roughness: 0.75, emissive: '#ff3a10', emissiveIntensity: 0.25 });
  const jade = new THREE.Color('#1f9d86'),
    teal = new THREE.Color('#0f5d72'),
    belly = new THREE.Color('#ffe2a3');
  const pts = [
    V(-0.6, -2.2, -5),
    V(-0.9, -0.6, -4.1),
    V(-1.6, 0.8, -2.7),
    V(-2.2, 1.7, -0.9),
    V(-2.3, 1.5, 1.1),
    V(-1.6, 0.7, 2.7),
    V(-0.5, 0.9, 3.4),
    V(-0.25, 2.1, 3.1),
    V(-0.7, 3.2, 2.0),
    V(-0.95, 3.6, 0.8),
    V(-0.5, 3.55, 0.1),
    V(0.15, 3.4, 0),
  ];
  const thick = (t: number): number =>
    t < 0.25 ? mix(0.12, 0.62, t / 0.25) : mix(0.62, 0.44, (t - 0.25) / 0.75);
  const long = k.limb(pts, thick, 150, 20);
  k.tint(long, (p, n, out) => {
    out.copy(teal).lerp(jade, clamp01(n.y * 0.6 + 0.5));
    if (n.y < -0.35) out.lerp(belly, clamp01((-n.y - 0.35) * 3));
    void p;
  });
  const coil = new THREE.Group();
  root.add(coil);
  k.mesh(coil, long, skin);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  for (let i = 0; i < 44; i++) {
    const t = 0.06 + (i / 44) * 0.9;
    const p = curve.getPointAt(t),
      d = curve.getTangentAt(t);
    const up = V(0, 1, 0).addScaledVector(d, -d.y).normalize();
    const a = p.clone().addScaledVector(up, thick(t) * 0.9);
    k.spike(
      coil,
      i % 2 ? fire : gold,
      a,
      a.clone().addScaledVector(up, 0.34).addScaledVector(d, -0.22),
      0.13,
      6,
    );
  }
  // A claw either side, holding on to the throne; one of them has the pearl.
  for (const s of [1, -1]) {
    const arm = k.limb(
      [V(-1.2, 1.4, s * 1.9), V(-0.3, 1.5, s * 2.3), V(0.35, 0.75, s * 2.2), V(0.6, 0.2, s * 1.9)],
      (t) => mix(0.34, 0.17, t),
      30,
      14,
    );
    k.mesh(
      coil,
      k.tint(arm, (_p, n, out) => out.copy(teal).lerp(jade, clamp01(n.y * 0.6 + 0.5))),
      plain,
    );
    for (let i = 0; i < 4; i++) {
      const a = (i - 1.5) * 0.5;
      const from = V(0.62, 0.22, s * 1.9);
      const mid = from.clone().add(V(Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3));
      k.spike(coil, gold, mid, mid.clone().add(V(Math.cos(a) * 0.2, -0.26, Math.sin(a) * 0.2)), 0.07, 6);
      k.mesh(
        coil,
        k.tint(
          k.limb(
            [
              from,
              from
                .clone()
                .lerp(mid, 0.5)
                .add(V(0, 0.07, 0)),
              mid,
            ],
            () => 0.09,
            8,
            8,
          ),
          (_p, _n, out) => out.copy(jade),
        ),
        plain,
      );
    }
  }
  const pearl = k.glow('#fff1c9', 1.1);
  const orb = k.mesh(root, new THREE.SphereGeometry(0.27, 28, 20), pearl, 0.85, 0.42, 1.9);
  const head = new THREE.Group();
  head.position.set(0.5, 3.4, 0);
  root.add(head);
  const hide = (geo: THREE.BufferGeometry) =>
    k.tint(geo, (p, n, out) => {
      out.copy(teal).lerp(jade, clamp01(n.y * 0.7 + 0.55));
      if (n.y < -0.4) out.lerp(belly, 0.8);
      void p;
    });
  k.mesh(head, hide(k.blob(V(0.72, 0.52, 0.62), 0.05, 8)), plain);
  k.mesh(
    head,
    hide(k.limb([V(0.3, 0, 0), V(0.8, 0.02, 0), V(1.35, -0.02, 0)], (t) => mix(0.42, 0.27, t), 24, 16)),
    plain,
  );
  k.mesh(head, hide(k.blob(V(0.24, 0.2, 0.34), 0.05, 4)), plain, 1.4, 0.06, 0);
  for (const s of [1, -1]) {
    k.mesh(head, k.blob(V(0.09, 0.06, 0.07), 0, 1, 1, 12), k.ink, 1.58, 0.15, s * 0.15);
    // Antlers, brows, whiskers, ears.
    k.mesh(
      head,
      k.limb(
        [
          V(-0.1, 0.4, s * 0.28),
          V(-0.35, 0.85, s * 0.48),
          V(-0.75, 1.25, s * 0.55),
          V(-1.05, 1.75, s * 0.85),
        ],
        (t) => mix(0.11, 0.025, t),
        24,
        10,
      ),
      gold,
    );
    k.mesh(
      head,
      k.limb(
        [V(-0.5, 1.02, s * 0.52), V(-0.45, 1.35, s * 0.72), V(-0.55, 1.65, s * 0.8)],
        (t) => mix(0.06, 0.02, t),
        14,
        8,
      ),
      gold,
    );
    for (let i = 0; i < 3; i++)
      k.spike(
        head,
        fire,
        V(0.42 - i * 0.16, 0.42, s * 0.4),
        V(0.2 - i * 0.24, 0.72 + i * 0.05, s * (0.72 + i * 0.08)),
        0.09,
        6,
      );
    k.mesh(
      head,
      k.limb(
        [
          V(1.42, -0.02, s * 0.28),
          V(1.7, 0.18, s * 0.7),
          V(1.45, 0.35, s * 1.25),
          V(1.55, 0.05, s * 1.75),
          V(1.25, -0.25, s * 2.05),
        ],
        (t) => mix(0.045, 0.012, t),
        40,
        8,
      ),
      gold,
    );
  }
  // The mane.
  const r = rng(5);
  for (let i = 0; i < 30; i++) {
    const a = r() * TAU,
      rad = 0.42 + r() * 0.12,
      len = 0.6 + r() * 0.5;
    const from = V(-0.25 - r() * 0.35, Math.sin(a) * rad, Math.cos(a) * rad);
    k.spike(
      head,
      i % 3 ? fire : gold,
      from,
      from.clone().add(V(-len * 0.8, Math.sin(a) * len * 0.6 + 0.1, Math.cos(a) * len * 0.6)),
      0.13,
      6,
    );
  }
  const jaw = new THREE.Group();
  jaw.position.set(0.35, -0.25, 0);
  head.add(jaw);
  k.mesh(
    jaw,
    hide(k.limb([V(0, -0.02, 0), V(0.5, -0.1, 0), V(1.0, -0.06, 0)], (t) => mix(0.3, 0.17, t), 20, 14)),
    plain,
  );
  k.mesh(jaw, k.blob(V(0.44, 0.05, 0.13), 0.02, 2, 1, 16), k.paint('#e2506a'), 0.6, 0.12, 0);
  for (let i = 0; i < 9; i++)
    k.spike(
      jaw,
      i % 2 ? fire : gold,
      V(0.55 + (i % 3) * 0.16, -0.22, (i / 8 - 0.5) * 0.3),
      V(0.4 + (i % 3) * 0.12, -0.8 - (i % 2) * 0.12, (i / 8 - 0.5) * 0.42),
      0.075,
      6,
    );
  const tooth = k.paint('#fffbef', { roughness: 0.35 });
  for (const s of [1, -1])
    for (let i = 0; i < 5; i++) {
      k.spike(
        head,
        tooth,
        V(0.75 + i * 0.16, -0.14, s * (0.33 - i * 0.025)),
        V(0.76 + i * 0.16, -0.36 + (i % 2) * 0.07, s * (0.33 - i * 0.025)),
        0.045,
        6,
      );
      k.spike(
        jaw,
        tooth,
        V(0.48 + i * 0.13, 0.05, s * (0.21 - i * 0.015)),
        V(0.48 + i * 0.13, 0.23, s * (0.21 - i * 0.015)),
        0.035,
        6,
      );
    }
  const eyes = [1, -1].map((s) =>
    k.eye(head, V(0.44, 0.24, s * 0.36), 0.185, s, { iris: '#ffb300', lid: fire, slit: true, glow: 0.8 }),
  );
  const jawKids = jaw.children.length;
  bake(coil, own);
  bake(jaw, own);
  void jawKids;
  bake(head, own, [jaw, ...head.children.slice(-2)]);
  // Clouds it lies on.
  const cloud = k.paint('#ffffff', { roughness: 1, emissive: '#fff2e2', emissiveIntensity: 0.18 });
  const bank = new THREE.Group();
  root.add(bank);
  for (let i = 0; i < 16; i++) {
    const u = (i / 15 - 0.5) * 2;
    k.mesh(
      bank,
      k.blob(V(0.7 + r() * 0.6, 0.35 + r() * 0.3, 0.75 + r() * 0.5), 0.14, i, 1.8, 18),
      cloud,
      -1.3 - r() * 1.6,
      -0.75 - r() * 0.4,
      u * 4.6,
    );
  }
  bake(bank, own);
  return {
    root,
    face: V(1.6, 3.4, 0),
    reach: 7.2,
    update(m) {
      eyes.forEach((e) => e.update(m));
      const sway = Math.sin(m.t * 0.9);
      coil.position.y = sway * 0.05 - m.beaten * 1.1;
      head.position.set(0.5 + m.roar * 0.4, 3.4 + sway * 0.09 - m.beaten * 1.7, Math.sin(m.t * 0.55) * 0.12);
      head.rotation.set(
        Math.sin(m.t * 36) * m.hurt * 0.07,
        Math.sin(m.t * 0.5) * 0.12,
        -0.16 + m.roar * 0.32 - m.beaten * 0.35 + sway * 0.03,
      );
      jaw.rotation.z = -0.04 - m.roar * 0.6 - m.rage * 0.05 - Math.max(0, Math.sin(m.t * 0.9)) * 0.03;
      orb.position.y = 0.42 + Math.sin(m.t * 1.6) * 0.05;
      pearl.emissiveIntensity = 1.1 + m.rage * 1.4 + m.hurt * 2;
      bank.position.y = Math.sin(m.t * 0.4) * 0.06;
    },
  };
}

const FIGURES: Record<BossFigure, (own: Own) => Figure> = {
  mill,
  candy,
  king,
  clock,
  void: hollow,
  fox,
  kraken,
  dragon,
};

export const buildFigure = (id: BossFigure, own: Own): Figure => FIGURES[id](own);
