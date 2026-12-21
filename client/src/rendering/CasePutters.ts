import * as THREE from 'three';
import { canvasTexture, toon } from './materials';
import { Parts } from './ToolPutters';

/** The Lagoon Case's Canoe Paddle and the Temple Case's Gong Mallet. */

const V = THREE.Vector3;
const TAU = Math.PI * 2;

/** How a wooden thing is painted: fine grain along it, in the wood's own browns. */
function grain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  base: string,
  dark: string,
  pale: string,
): void {
  let seed = 17;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * w,
      y = rnd() * h,
      l = 40 + rnd() * 220;
    ctx.strokeStyle = rnd() < 0.6 ? dark : pale;
    ctx.globalAlpha = 0.08 + rnd() * 0.16;
    ctx.lineWidth = 0.6 + rnd() * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(
      x + rnd() * 8 - 4,
      y + l / 3,
      x + rnd() * 8 - 4,
      y + (l * 2) / 3,
      x + rnd() * 6 - 3,
      y + l,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** The paddle's blade, painted like an island canoe: a sun, waves and rows of teeth. */
function bladePaint(): THREE.Texture {
  return canvasTexture(1024, (ctx, s) => {
    grain(ctx, s, s, '#b8743a', '#5f3413', '#efc58c');
    const ink = '#2a1509',
      sea = '#0c9aa8',
      foam = '#fff3da',
      red = '#d4472b';
    const band = (y: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.94;
      ctx.fillRect(0, y, s, h);
      ctx.globalAlpha = 1;
    };
    const teeth = (y: number, h: number, n: number, c: string) => {
      ctx.fillStyle = c;
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.moveTo((i * s) / n, y);
        ctx.lineTo(((i + 0.5) * s) / n, y + h);
        ctx.lineTo(((i + 1) * s) / n, y);
        ctx.fill();
      }
    };
    // From the shaft down: teeth, a wave, the sun, teeth, and a dipped sea-blue tip.
    band(150, 14, ink);
    band(164, 66, foam);
    teeth(164, 66, 14, ink);
    band(230, 14, ink);
    band(262, 96, sea);
    ctx.strokeStyle = foam;
    ctx.lineWidth = 13;
    for (let i = -1; i < 7; i++) {
      const x = (i * s) / 6;
      ctx.beginPath();
      ctx.arc(x + 70, 326, 44, Math.PI, TAU * 0.98);
      ctx.arc(x + 98, 322, 17, 0, Math.PI * 1.3);
      ctx.stroke();
    }
    band(358, 12, ink);
    ctx.save();
    ctx.translate(s / 2, 535);
    for (let k = 0; k < 16; k++) {
      ctx.rotate(TAU / 16);
      ctx.fillStyle = k % 2 ? red : ink;
      ctx.beginPath();
      ctx.moveTo(-17, -78);
      ctx.lineTo(0, -138);
      ctx.lineTo(17, -78);
      ctx.fill();
    }
    for (const [r, c] of [
      [76, ink],
      [66, '#ffc93c'],
      [44, red],
      [30, foam],
      [14, ink],
    ] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.fill();
    }
    ctx.restore();
    band(700, 12, ink);
    band(712, 52, foam);
    teeth(712, 52, 18, red);
    band(764, 12, ink);
    band(776, s - 776, sea);
    teeth(776, 40, 18, foam);
    // A scuffed edge where it has met the reef.
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#e9c79a';
    let seed = 5;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) ctx.fillRect(rnd() * s, 800 + rnd() * 224, 1 + rnd() * 3, 3 + rnd() * 26);
    ctx.globalAlpha = 1;
  });
}

function paddle(): THREE.Group {
  const p = new Parts();
  const z = -0.062;
  const lean = (y: number) => z - 0.055 * y;
  const paint = new THREE.MeshPhysicalMaterial({
    map: bladePaint(),
    roughness: 0.42,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
  });
  const woodMap = canvasTexture(256, (ctx, s) => grain(ctx, s, s, '#a5642e', '#4f2a10', '#e6b479'));
  const wood = new THREE.MeshPhysicalMaterial({
    map: woodMap,
    roughness: 0.45,
    clearcoat: 0.45,
    clearcoatRoughness: 0.3,
  });
  const rope = toon('#e4cfa0', { roughness: 0.95 });
  const dark = toon('#3a1c0c', { roughness: 0.6 });
  const teal = toon('#0c9aa8', { roughness: 0.4 });

  // The blade: a leaf, thick down the middle and thin at the edge.
  const top = 0.44,
    rows = 44,
    cols = 22;
  const half = (v: number) => {
    // v: 0 at the sole, 1 where it meets the shaft.
    const tip = Math.sqrt(Math.min(1, v / 0.13)) * 0.62 + 0.38;
    const body = 0.128 * (1 - 0.1 * v);
    const neck = THREE.MathUtils.smoothstep(v, 0.6, 1);
    return THREE.MathUtils.lerp(body * tip, 0.019, neck);
  };
  for (const face of [1, -1]) {
    const pos: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let i = 0; i <= rows; i++) {
      const v = i / rows,
        y = 0.004 + v * top,
        w = half(v);
      for (let j = 0; j <= cols; j++) {
        const u = (j / cols) * 2 - 1;
        const edge = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 5));
        const spine = 0.012 * Math.exp(-((u * w) ** 2) / 0.0005) * THREE.MathUtils.smoothstep(v, 0.1, 0.4);
        const thick =
          (0.009 + 0.012 * THREE.MathUtils.smoothstep(v, 0.55, 1)) * edge * Math.min(1, 0.35 + v * 6) +
          spine * edge;
        pos.push(u * w, y, lean(y) + face * thick);
        uv.push(0.5 + (face * u * w) / 0.27, 0.02 + v * 0.98);
        if (i && j) {
          const k = i * (cols + 1) + j,
            a = k - cols - 2,
            b = k - cols - 1,
            c = k - 1;
          if (face > 0) idx.push(a, b, k, a, k, c);
          else idx.push(a, k, b, a, c, k);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    p.add(geo, paint);
  }

  const along = (from: number, to: number) => [from, (from + to) / 2, to].map((y) => new V(0, y, lean(y)));
  p.tube(wood, along(0.4, 1.08), 0.0185, 24);
  // Rope: a real winding, tight round the shaft, at the throat and at the grip.
  const wind = (from: number, to: number, r: number, thick: number, m: THREE.Material) => {
    const turns = Math.round((to - from) / (thick * 1.86));
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= turns * 14; i++) {
      const a = (i / 14) * TAU,
        y = from + ((to - from) * i) / (turns * 14);
      pts.push(new V(Math.cos(a) * r, y, lean(y) + Math.sin(a) * r));
    }
    p.tube(m, pts, thick, turns * 14);
  };
  wind(0.45, 0.56, 0.022, 0.0058, rope);
  wind(0.76, 0.985, 0.0215, 0.006, rope);
  for (const y of [0.442, 0.567, 0.75, 0.994]) p.band(teal, 0, y, lean(y), 0.0275, 0.012);
  // Two feathers of loose rope with a shell bead each, at the throat.
  for (const [side, long] of [
    [1, 0.13],
    [-1, 0.095],
  ] as const) {
    const y = 0.455;
    const end = new V(side * 0.052, y - long, lean(y) + 0.034);
    p.tube(
      rope,
      [new V(side * 0.018, y, lean(y) + 0.018), new V(side * 0.05, y - long * 0.4, lean(y) + 0.036), end],
      0.0042,
      16,
    );
    p.add(
      new THREE.SphereGeometry(0.012, 14, 10),
      side > 0 ? teal : toon('#fff1dc', { roughness: 0.3 }),
      end.x,
      end.y - 0.008,
      end.z,
    );
  }
  // A carved cross grip.
  const y = 1.095;
  const grip = new THREE.CapsuleGeometry(0.0225, 0.098, 8, 20).rotateZ(Math.PI / 2);
  p.add(grip, wood, 0, y, lean(y));
  for (const x of [-0.052, 0.052])
    p.add(new THREE.CylinderGeometry(0.0245, 0.0245, 0.008, 24).rotateZ(Math.PI / 2), dark, x, y, lean(y));
  p.band(dark, 0, 1.066, lean(1.066), 0.0235, 0.014, 0.021);
  return p.finish();
}

function gong(): THREE.Group {
  const p = new Parts();
  const z = -0.1;
  const lean = (y: number) => z - 0.05 * (y - 0.1);
  const lacquer = new THREE.MeshPhysicalMaterial({
    color: '#a31621',
    roughness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  const black = new THREE.MeshPhysicalMaterial({
    color: '#1b1214',
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
  });
  const gold = toon('#e8b04a', { metalness: 0.75, roughness: 0.24 });
  const silk = toon('#d92232', { roughness: 0.62 });
  const cord = toon('#c21a2a', { roughness: 0.8 });
  // Padded with felt, stitched down over the edge.
  const felt = new THREE.MeshStandardMaterial({
    roughness: 1,
    map: canvasTexture(256, (ctx, s) => {
      let seed = 23;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      ctx.fillStyle = '#efe3cb';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 5000; i++) {
        ctx.strokeStyle = rnd() < 0.5 ? 'rgba(150,120,80,.16)' : 'rgba(255,255,255,.3)';
        const x = rnd() * s,
          y = rnd() * s,
          a = rnd() * TAU;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6);
        ctx.stroke();
      }
    }),
  });
  const y0 = 0.1;
  const turned = (profile: [number, number][], m: THREE.Material, segments = 48) => {
    // Profile: (radius, forward). The head lies along Z, towards the ball.
    const pts = new THREE.SplineCurve(profile.map(([r, f]) => new THREE.Vector2(r, f))).getPoints(
      profile.length * 6,
    );
    p.add(new THREE.LatheGeometry(pts, segments).rotateX(Math.PI / 2), m, 0, y0, z);
  };
  turned(
    [
      [0.0001, 0.094],
      [0.045, 0.0925],
      [0.078, 0.083],
      [0.0935, 0.062],
      [0.0955, 0.042],
      [0.09, 0.03],
    ],
    felt,
  );
  turned(
    [
      [0.078, 0.034],
      [0.082, 0.015],
      [0.084, -0.02],
      [0.08, -0.052],
      [0.068, -0.075],
      [0.045, -0.088],
      [0.0001, -0.092],
    ],
    lacquer,
  );
  const hoop = (f: number, r: number, tube: number, m: THREE.Material) =>
    p.add(new THREE.TorusGeometry(r, tube, 12, 56), m, 0, y0, z + f);
  hoop(0.03, 0.0895, 0.0066, gold);
  hoop(0.019, 0.0835, 0.0042, gold);
  hoop(-0.052, 0.081, 0.0048, gold);
  // Red cord zigzags between the felt and the gold hoop.
  const zig: THREE.Vector3[] = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * TAU,
      out = i % 2;
    const r = out ? 0.0965 : 0.092;
    zig.push(new V(Math.cos(a) * r, y0 + Math.sin(a) * r, z + (out ? 0.062 : 0.034)));
  }
  p.tube(cord, zig, 0.0026, 220);
  // Gold studs, and a flower on the back of the head.
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU;
    p.add(
      new THREE.SphereGeometry(0.0062, 10, 8),
      gold,
      Math.cos(a) * 0.0845,
      y0 + Math.sin(a) * 0.0845,
      z - 0.017,
    );
  }
  for (let i = 0; i < 8; i++) {
    const petal = new THREE.SphereGeometry(0.0125, 12, 8).scale(1.45, 0.8, 0.45);
    petal.translate(0.024, 0, 0).rotateZ((i / 8) * TAU);
    p.add(petal, gold, 0, y0, z - 0.0905);
  }
  p.add(new THREE.SphereGeometry(0.0115, 14, 10), silk, 0, y0, z - 0.092);

  // The shaft: lacquer, gold bands, a wrapped grip and a finial.
  const line = (from: number, to: number) => [from, (from + to) / 2, to].map((y) => new V(0, y, lean(y)));
  p.tube(lacquer, line(0.16, 1.05), 0.0165, 20);
  p.band(gold, 0, 0.19, lean(0.19), 0.027, 0.026, 0.021);
  for (const y of [0.216, 0.42, 0.434, 0.6, 0.614, 0.735, 1.005]) p.band(gold, 0, y, lean(y), 0.0205, 0.0075);
  for (const y of [0.427, 0.607]) p.band(black, 0, y, lean(y), 0.0192, 0.008);
  p.tube(black, line(0.74, 1.0), 0.0195, 12);
  // Diamond wrapping: two silk cords crossing up the grip.
  for (const way of [1, -1]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 120; i++) {
      const a = way * (i / 120) * TAU * 5,
        y = 0.745 + (0.25 * i) / 120;
      pts.push(new V(Math.cos(a) * 0.0208, y, lean(y) + Math.sin(a) * 0.0208));
    }
    p.tube(silk, pts, 0.0036, 160);
  }
  const top = 1.05;
  p.band(gold, 0, top - 0.026, lean(top), 0.024, 0.02, 0.0185);
  p.add(new THREE.SphereGeometry(0.029, 24, 16).scale(1, 1.08, 1), gold, 0, top + 0.008, lean(top));
  p.add(new THREE.ConeGeometry(0.0115, 0.034, 18), gold, 0, top + 0.05, lean(top));
  // A tassel on a loop of cord.
  const tx = 0.062,
    tz = lean(0.96) + 0.012;
  p.tube(
    silk,
    [new V(0.012, 1.02, lean(1.02)), new V(0.045, 1.035, tz), new V(tx, 0.985, tz), new V(tx, 0.94, tz)],
    0.0036,
    26,
  );
  p.add(new THREE.SphereGeometry(0.0145, 16, 12), gold, tx, 0.933, tz);
  p.add(new THREE.SphereGeometry(0.0165, 16, 12).scale(1, 0.85, 1), silk, tx, 0.912, tz);
  p.band(gold, tx, 0.9, tz, 0.0155, 0.0065);
  const threads: number[] = [];
  const around = 40;
  for (let i = 0; i <= 8; i++)
    for (let j = 0; j <= around; j++) {
      const f = i / 8,
        a = (j / around) * TAU;
      const r = (0.0135 + 0.0125 * f ** 0.7) * (j % 2 ? 1 : 0.8);
      threads.push(
        tx + Math.cos(a) * r + 0.006 * f * f,
        0.898 - f * 0.125 - (j % 4 ? 0 : 0.004 * f),
        tz + Math.sin(a) * r,
      );
    }
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(threads, 3));
  const idx: number[] = [];
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j,
        b = a + around + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  // (Every part of one material needs the same attributes to be joined.)
  skirt.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((threads.length / 3) * 2), 2));
  skirt.setIndex(idx);
  skirt.computeVertexNormals();
  p.add(skirt, silk);
  return p.finish();
}

/** Lean the shaft to the side from this height up, so it doesn't stand in front of the ball. */
function leanOver(club: THREE.Group, from: number, slope: number): THREE.Group {
  for (const m of club.children) {
    const at = (m as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const up = Math.max(0, at.getY(i) - from);
      // (Bending in gently over the first few centimetres.)
      at.setX(i, at.getX(i) + slope * (up < 0.1 ? up * up * 5 : up - 0.05));
    }
    (m as THREE.Mesh).geometry.computeBoundingSphere();
  }
  return club;
}

const models = new Map<string, THREE.Group>();
export const isCasePutter = (id: string): boolean => id === 'putter.paddle' || id === 'putter.gong';
export function casePutter(id: string): THREE.Group {
  let model = models.get(id);
  if (!model) {
    model = id === 'putter.gong' ? leanOver(gong(), 0.16, -0.32) : leanOver(paddle(), 0.02, -0.36);
    model.name = id;
    models.set(id, model);
  }
  return model.clone();
}
