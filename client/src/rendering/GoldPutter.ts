import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture } from './materials';

/**
 * Golden Putter: a gold-plated milled blade with a plumber's neck hosel, a raised
 * back cavity panel with an engraved mark, and a gold shaft.
 * Same frame as the other putters: +Z faces the ball, the sole sits just above Y=0,
 * heel and hosel toward -X, the shaft leaning up toward the grip at about (-0.32, 1.13, -0.075).
 */
const V = THREE.Vector3;

function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

type Mat = 'polish' | 'sole' | 'shaft' | 'satin' | 'milled' | 'mirror' | 'grip' | 'cap' | 'paint';
let mats: Record<Mat, THREE.Material> | undefined;
let engraving: THREE.MeshStandardMaterial | undefined;

/** Fine parallel milling or brushing lines; used as roughness and bump. */
function lines(seed: number, count: number, strength: number, base: number) {
  const rnd = seeded(seed);
  return canvasTexture(
    512,
    (ctx, n) => {
      ctx.fillStyle = `rgb(${base},${base},${base})`;
      ctx.fillRect(0, 0, n, n);
      for (let i = 0; i < count; i++) {
        const y = rnd() * n,
          v = base + (rnd() - 0.5) * strength;
        ctx.strokeStyle = `rgba(${v},${v},${v},${0.35 + rnd() * 0.5})`;
        ctx.lineWidth = 0.5 + rnd() * 1.2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(n, y + (rnd() - 0.5) * 2);
        ctx.stroke();
      }
      // A few faint handling marks.
      for (let i = 0; i < 40; i++) {
        const x = rnd() * n,
          y = rnd() * n,
          r = 6 + rnd() * 26;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,255,255,${0.04 + rnd() * 0.05})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    },
    false,
  );
}

/**
 * A small photo-studio reflection: dark walls, a big softbox overhead and two strip
 * lights. Polished gold only looks like gold when it reflects strong darks and brights,
 * so the putter carries its own studio instead of the course's sky.
 */
function studio() {
  const face = (draw: (c: CanvasRenderingContext2D, n: number) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#948a78');
    g.addColorStop(0.45, '#958a73');
    g.addColorStop(0.6, '#7d7360');
    g.addColorStop(1, '#857b66');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    draw(ctx, 128);
    return c;
  };
  /** A softbox: soft-edged bright rectangle, x and width as fractions of the wall. */
  const box =
    (x: number, w: number, y0 = 0.06, y1 = 0.62, glow = 'rgba(255,248,232,1)') =>
    (ctx: CanvasRenderingContext2D, n: number) => {
      const g = ctx.createLinearGradient(x * n, 0, (x + w) * n, 0);
      g.addColorStop(0, 'rgba(255,248,232,0)');
      g.addColorStop(0.06, glow);
      g.addColorStop(0.94, glow);
      g.addColorStop(1, 'rgba(255,248,232,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x * n, y0 * n, w * n, (y1 - y0) * n);
    };
  /** A dark flag (a black card off camera) that gives flat faces a hard dark band. */
  const flag = (x: number, w: number) => (ctx: CanvasRenderingContext2D, n: number) => {
    ctx.fillStyle = '#6a6048';
    ctx.fillRect(x * n, 0.02 * n, w * n, 0.66 * n);
  };
  const both = (...f: ((c: CanvasRenderingContext2D, n: number) => void)[]) => (ctx: CanvasRenderingContext2D, n: number) => f.forEach((d) => d(ctx, n));
  const sides = [
    face(both(box(0.1, 0.35), flag(0.5, 0.12), box(0.7, 0.12))), // +x
    face(both(flag(0.08, 0.12), box(0.25, 0.4), box(0.78, 0.1, 0.1, 0.5))), // -x
    face((ctx, n) => {
      // +y: the big overhead softbox.
      ctx.fillStyle = '#fff6e6';
      ctx.fillRect(n * 0.12, n * 0.12, n * 0.76, n * 0.76);
    }),
    face((ctx, n) => {
      // -y: the table top, warm and mid grey.
      ctx.fillStyle = '#8a8276';
      ctx.fillRect(0, 0, n, n);
    }),
    face(both(box(0.04, 0.16, 0.1, 0.55), flag(0.22, 0.07), box(0.3, 0.46), flag(0.8, 0.14))), // +z
    face(both(box(0.12, 0.3), flag(0.44, 0.09), box(0.55, 0.38, 0.02, 0.58))), // -z
  ];
  const cube = new THREE.CubeTexture(sides);
  cube.colorSpace = THREE.SRGBColorSpace;
  cube.needsUpdate = true;
  return cube;
}

function materials() {
  if (mats) return mats;
  const envMap = studio();
  // Real gold reflects warm yellow; the colour is the reflectance, so keep it bright.
  const GOLD = '#cda93f';
  const brushed = lines(7, 900, 70, 150);
  const milled = lines(19, 60, 60, 150);
  const leather = canvasTexture(256, (ctx, n) => {
    const rnd = seeded(5);
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(0, 0, n, n);
    for (let i = 0; i < 2600; i++) {
      const v = 90 + rnd() * 90;
      ctx.fillStyle = `rgba(${v},${v},${v},.6)`;
      ctx.beginPath();
      ctx.arc(rnd() * n, rnd() * n, 0.6 + rnd() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // Spiral wrap seams.
    ctx.strokeStyle = 'rgba(20,20,20,.9)';
    ctx.lineWidth = 3;
    for (let i = -2; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * (n / 4));
      ctx.lineTo(n, i * (n / 4) + n / 3);
      ctx.stroke();
    }
  });
  leather.repeat.set(1, 3);
  mats = {
    polish: new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.1, envMap, envMapIntensity: 1.9 }),
    // The sole band is the brightest, flattest mirror on the head.
    sole: new THREE.MeshStandardMaterial({ color: '#dcbb5a', metalness: 1, roughness: 0.05, envMap, envMapIntensity: 2 }),
    // Rounder surfaces smear the softboxes into one long streak.
    shaft: new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.34, envMap, envMapIntensity: 1.8 }),
    satin: new THREE.MeshStandardMaterial({
      color: '#c2aa48',
      metalness: 1,
      roughness: 0.13,
      roughnessMap: brushed,
      bumpMap: brushed,
      bumpScale: 0.00025,
      envMap,
      envMapIntensity: 1.75,
    }),
    milled: new THREE.MeshStandardMaterial({
      color: '#c4a443',
      metalness: 1,
      roughness: 0.3,
      roughnessMap: milled,
      bumpMap: milled,
      bumpScale: 0.00012,
      envMap,
      envMapIntensity: 1.7,
    }),
    mirror: new THREE.MeshStandardMaterial({ color: '#dab24a', metalness: 1, roughness: 0.09, envMap, envMapIntensity: 1.9 }),
    grip: new THREE.MeshStandardMaterial({
      color: '#22191a',
      map: leather,
      bumpMap: leather,
      bumpScale: 0.0012,
      roughness: 0.62,
    }),
    cap: new THREE.MeshStandardMaterial({ color: '#15110f', roughness: 0.35 }),
    paint: new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.5 }),
  };
  return mats;
}

/** Engraved mark on the back panel: our own script word and a little flag, paint-filled. */
function engravingMat() {
  if (engraving) return engraving;
  const map = canvasTexture(512, (ctx, n) => {
    ctx.clearRect(0, 0, n, n);
    ctx.translate(n / 2, n / 2);
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#fffaf0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 600 96px Georgia, "Times New Roman", serif';
    ctx.fillText('Putt-Putt', 0, -6);
    // Underline flourish.
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-170, 52);
    ctx.bezierCurveTo(-60, 74, 80, 30, 190, 46);
    ctx.stroke();
    // Small flag on a pin.
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(206, 40);
    ctx.lineTo(206, -40);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(208, -40);
    ctx.lineTo(244, -28);
    ctx.lineTo(208, -16);
    ctx.fill();
  });
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  engraving = new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    roughness: 0.55,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  return engraving;
}

/** Planar UVs from two axes, scaled to metres. */
function planarUV(g: THREE.BufferGeometry, a: 'x' | 'y' | 'z', b: 'x' | 'y' | 'z', s = 4) {
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const get = { x: (i: number) => p.getX(i), y: (i: number) => p.getY(i), z: (i: number) => p.getZ(i) };
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = get[a](i) * s;
    uv[i * 2 + 1] = get[b](i) * s;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function roundRect(x0: number, y0: number, x1: number, y1: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r);
  s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

const bevel = (size: number, segs = 3) => ({
  bevelEnabled: true,
  bevelSize: size,
  bevelThickness: size,
  bevelSegments: segs,
  curveSegments: 10,
});

class Parts {
  private lists = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(g: THREE.BufferGeometry, m: THREE.Material) {
    const geo = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    geo.clearGroups();
    (this.lists.get(m) ?? this.lists.set(m, []).get(m)!).push(geo);
  }
  finish(group: THREE.Group) {
    for (const [m, list] of this.lists) {
      const mesh = new THREE.Mesh(mergeGeometries(list)!, m);
      mesh.castShadow = !(m as THREE.MeshStandardMaterial).transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}

// Head dimensions (metres, game scale).
const HL = 0.166; // half length, heel to toe
const TOP = 0.066; // top line height
const FACE = 0.03; // face slab thickness
const BACK = -0.068; // back of the flange
const FL = 0.02; // flange height

function build() {
  const k = materials();
  const p = new Parts();

  // Face slab, seen from the front: flat top line, a soft rocker in the sole.
  {
    const s = new THREE.Shape();
    const r = 0.012;
    s.moveTo(-HL + r, 0.012);
    s.bezierCurveTo(-0.07, 0.003, 0.07, 0.003, HL - r, 0.012);
    s.quadraticCurveTo(HL, 0.013, HL, 0.012 + r);
    s.lineTo(HL, TOP - 0.006);
    s.quadraticCurveTo(HL, TOP, HL - 0.006, TOP);
    s.lineTo(-HL + 0.006, TOP);
    s.quadraticCurveTo(-HL, TOP, -HL, TOP - 0.006);
    s.lineTo(-HL, 0.012 + r);
    s.quadraticCurveTo(-HL, 0.013, -HL + r, 0.012);
    const g = new THREE.ExtrudeGeometry(s, { depth: FACE - 0.003, ...bevel(0.0015) });
    g.translate(0, 0, -FACE + 0.0015);
    p.add(planarUV(g, 'x', 'y', 3), k.satin);
  }

  // Back flange, seen from above, with chamfered back corners.
  {
    const s = new THREE.Shape();
    const z0 = -FACE + 0.004;
    s.moveTo(-HL + 0.004, -z0);
    s.lineTo(HL - 0.004, -z0);
    s.lineTo(HL - 0.004, -(BACK + 0.006));
    s.lineTo(HL - 0.01, -BACK);
    s.lineTo(-HL + 0.01, -BACK);
    s.lineTo(-HL + 0.004, -(BACK + 0.006));
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: FL - 0.0115, ...bevel(0.0015) });
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.0085, 0);
    p.add(planarUV(g, 'x', 'z', 3), k.sole);
  }

  // Sloped facet from the top line down onto the flange, heel to toe.
  {
    const s = new THREE.Shape();
    s.moveTo(0, TOP - 0.004);
    s.lineTo(0, FL - 0.003);
    s.lineTo(0.026, FL - 0.003);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 2 * HL - 0.026, ...bevel(0.0015, 2) });
    // Shape lies in its own XY = our (Z, Y); the extrusion runs along our X.
    g.rotateY(Math.PI / 2);
    g.translate(-HL + 0.013, 0, -FACE + 0.002);
    p.add(planarUV(g, 'x', 'y', 3), k.polish);
  }

  // Raised centre panel (the cavity bumper) with a mirror-polished inset plate.
  const PZ = -0.058;
  const PX = -0.012; // the pad sits slightly toward the heel // back of the panel
  {
    const g = new THREE.ExtrudeGeometry(roundRect(PX - 0.078, 0.01, PX + 0.078, TOP - 0.021, 0.0095), { depth: -PZ - FACE - 0.002, ...bevel(0.002) });
    g.translate(0, 0, PZ + 0.002);
    p.add(planarUV(g, 'x', 'y', 3), k.satin);
    // One crisp step: the mirror plate stands just proud of the pad.
    const plate = new THREE.ExtrudeGeometry(roundRect(PX - 0.069, 0.0155, PX + 0.069, TOP - 0.0265, 0.006), { depth: 0.0008, ...bevel(0.0005, 2) });
    plate.translate(0, 0, PZ - 0.0026);
    p.add(plate, k.mirror);
    // Sloped shoulders from the panel down to the flange, like the reference's angled sides.
    for (const side of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(0, FL - 0.003);
      sh.lineTo(0, TOP - 0.026);
      sh.lineTo(0.034, FL - 0.003);
      sh.closePath();
      const w = new THREE.ExtrudeGeometry(sh, { depth: -PZ - FACE - 0.004, ...bevel(0.001, 2) });
      if (side < 0) w.scale(-1, 1, 1);
      w.translate(PX + side * 0.077, 0, PZ + 0.003);
      if (side < 0) {
        // Mirroring flips the winding; turn the faces back out.
        const idx = w.getAttribute('position');
        for (let i = 0; i < idx.count; i += 3) {
          const ax = idx.getX(i),
            ay = idx.getY(i),
            az = idx.getZ(i);
          idx.setXYZ(i, idx.getX(i + 1), idx.getY(i + 1), idx.getZ(i + 1));
          idx.setXYZ(i + 1, ax, ay, az);
        }
        w.computeVertexNormals();
      }
      p.add(planarUV(w, 'x', 'y', 3), k.satin);
    }
  }
  // The engraved mark sits on the mirror plate, facing the back.
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.084, 0.042), engravingMat());
  mark.position.set(PX, (TOP - 0.011) / 2, PZ - 0.0036);
  mark.rotation.y = Math.PI;
  mark.name = 'engraving';

  // Sight dot on the top line and a small stamped number on the flange edge.
  {
    const dot = new THREE.CylinderGeometry(0.0022, 0.0022, 0.001, 12);
    dot.translate(0, TOP + 0.0032, -FACE / 2);
    p.add(dot, k.paint);
  }

  // Plumber's neck hosel: a milled post up from the heel, a jog, then the ferrule socket.
  const S0 = new V(-0.128, 0.245, -0.022);
  const S1 = new V(-0.322, 1.13, -0.075);
  const dir = S1.clone().sub(S0).normalize();
  {
    const shape = roundRect(-0.0055, -0.0195, 0.0055, 0.0195, 0.0015);
    const path = new THREE.CatmullRomCurve3(
      [new V(-0.118, TOP - 0.01, -0.017), new V(-0.118, 0.1, -0.017), new V(-0.118, 0.18, -0.017), new V(-0.118, 0.205, -0.0175), new V(-0.121, 0.222, -0.019), S0.clone().addScaledVector(dir, 0.004)],
      false,
      'centripetal',
    );
    const g = new THREE.ExtrudeGeometry(shape, { steps: 60, extrudePath: path, bevelEnabled: false });
    // Taper: a touch wider at the foot, narrowing into the ferrule at the top.
    {
      const pos = g.getAttribute('position');
      const pts = path.getSpacedPoints(80);
      const c = new V();
      for (let i = 0; i < pos.count; i++) {
        c.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        let best = pts[0];
        for (const q of pts) if (Math.abs(q.y - c.y) < Math.abs(best.y - c.y)) best = q;
        const t = THREE.MathUtils.clamp((c.y - TOP) / (S0.y - TOP), 0, 1);
        const f = THREE.MathUtils.lerp(1.1, 0.95, t) * (1 - 0.3 * THREE.MathUtils.smoothstep(t, 0.72, 1));
        pos.setX(i, best.x + (c.x - best.x) * f);
      }
    }
    // Extrusions along a path come out flat-shaded slice by slice; weld and smooth them.
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const smooth = mergeVertices(g, 1e-6);
    smooth.computeVertexNormals();
    p.add(planarUV(smooth, 'x', 'y', 5), k.milled);
    // Blend where the post meets the head.
    const foot = new THREE.CylinderGeometry(0.019, 0.026, 0.011, 20);
    foot.scale(1, 1, 0.55);
    foot.translate(-0.118, TOP + 0.004, -0.017);
    p.add(foot, k.satin);
  }
  const along = (g: THREE.BufferGeometry, from: number, len: number) => {
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), dir));
    g.translate(S0.x + dir.x * from, S0.y + dir.y * from, S0.z + dir.z * from);
    return g;
  };
  // Ferrule socket with a fine collar line, like the reference's connector.
  p.add(along(new THREE.CylinderGeometry(0.0124, 0.0128, 0.01, 40), 0, 0.01), k.shaft);
  p.add(along(new THREE.CylinderGeometry(0.0088, 0.0124, 0.004, 40), 0.01, 0.004), k.shaft);
  // Gold shaft with a step down partway up.
  const total = S1.distanceTo(S0);
  const gripAt = total - 0.27;
  p.add(planarUV(along(new THREE.CylinderGeometry(0.0086, 0.0088, 0.366, 40, 1, true), 0.014, 0.366), 'x', 'y', 2), k.shaft);
  p.add(along(new THREE.CylinderGeometry(0.0096, 0.0086, 0.008, 28), 0.38, 0.008), k.shaft);
  p.add(planarUV(along(new THREE.CylinderGeometry(0.0098, 0.0096, gripAt - 0.388, 28, 1, true), 0.388, gripAt - 0.388), 'x', 'y', 2), k.shaft);
  // Leather grip, slightly tapered, with a gold trim ring and a dark end cap.
  {
    const g = new THREE.CylinderGeometry(0.023, 0.0175, 0.27, 28, 1, true);
    const pos = g.getAttribute('position'),
      uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, (pos.getY(i) + 0.135) * 4);
    p.add(along(g, gripAt, 0.27), k.grip);
    p.add(along(new THREE.TorusGeometry(0.0182, 0.0022, 8, 28).rotateX(Math.PI / 2), gripAt + 0.006, 0), k.polish);
    p.add(along(new THREE.CylinderGeometry(0.0238, 0.0232, 0.012, 28), gripAt + 0.27, 0.012), k.cap);
    p.add(along(new THREE.TorusGeometry(0.0234, 0.0016, 8, 28).rotateX(Math.PI / 2), gripAt + 0.27, 0), k.polish);
  }

  const group = new THREE.Group();
  p.finish(group);
  group.add(mark);
  return group;
}

let proto: THREE.Group | undefined;
export function goldPutter() {
  proto ??= build();
  const g = proto.clone();
  g.name = 'putter.gold';
  return g;
}
