/**
 * The models standing on the main menu's island, one per way into a screen (see menuPlaces).
 * Each stands on y = 0 facing +z, and returns its idle and hover motion.
 */
import * as THREE from 'three';
import {
  cropToCloth,
  paintFlagCloth,
  paintFlagPole,
  printBothSides,
  FLAG_H,
  FLAG_W,
} from '../rendering/flagArt';
import { dimpleTexture } from '../rendering/materials';
import {
  type Kit,
  arch,
  ball,
  cyl,
  extrude,
  group,
  lathe,
  pipe,
  polygon,
  put,
  rbox,
  ring,
  star,
} from './menuKit';
import type { PlaceState } from './menuPlaces';

/** Idle and hover motion; `hover` eases from 0 to 1. */
export type Tick = (t: number, hover: number) => void;

const BALLS = ['#ff5fa2', '#ffd23f', '#34c3ff', '#6ad04a', '#8a5cff', '#ff8a3d'];
const TAU = Math.PI * 2;

/**
 * A phase that runs at `rate` radians a second and carries on smoothly when the rate changes.
 * (Multiplying the clock by a rate that eases with the hover made things leap about, more the
 * longer the menu had been open.)
 */
function phase(): (t: number, rate: number) => number {
  let last = 0,
    at = 0;
  return (t, rate) => {
    at += Math.max(0, t - last) * rate;
    last = t;
    return at;
  };
}

/** A little flower: five petals round a yellow eye. */
function flower(k: Kit, into: THREE.Object3D, x: number, y: number, z: number, color: string): void {
  put(into, cyl(0.0025, 0.0025, y, 5), k.matte('#3f8f2c'), x, y / 2, z);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    put(into, ball(0.0085, 8, 6), k.paint(color), x + Math.cos(a) * 0.01, y, z + Math.sin(a) * 0.01).scale.y =
      0.5;
  }
  put(into, ball(0.007, 8, 6), k.paint('#ffd23f'), x, y + 0.003, z);
}

/** Wood with a soft grain running up it. */
function grain(k: Kit, key: string, base: string, line: string, boards = 0): THREE.Material {
  return k.printed(key, 256, (c, s) => {
    c.fillStyle = base;
    c.fillRect(0, 0, s, s);
    c.strokeStyle = line;
    c.lineWidth = 2;
    c.globalAlpha = 0.35;
    for (let i = 0; i < 26; i++) {
      const x = ((i * 67) % 251) + 2;
      c.beginPath();
      c.moveTo(x, 0);
      for (let y = 0; y <= s; y += 32) c.lineTo(x + Math.sin(y * 0.031 + i) * 3.5, y);
      c.stroke();
    }
    c.globalAlpha = 0.8;
    c.lineWidth = 4;
    for (let b = 1; b < boards; b++) {
      c.beginPath();
      c.moveTo((b * s) / boards, 0);
      c.lineTo((b * s) / boards, s);
      c.stroke();
    }
    c.globalAlpha = 1;
  });
}

/** The hole's own flag standing in a modelled cup on a mown disc of green: off you go. */
export function play(k: Kit, g: THREE.Group): Tick {
  put(
    g,
    lathe(
      [
        [0.175, 0],
        [0.17, 0.01],
        [0.15, 0.016],
        [0.0, 0.016],
      ],
      48,
    ),
    k.matte('#3f9a2b'),
  );
  const turf = k.printed(
    'turf',
    256,
    (c, s) => {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? '#6fd04a' : '#5cbb3b';
        c.fillRect((i * s) / 8, 0, s / 8 + 1, s);
      }
    },
    0.9,
  );
  put(g, new THREE.CircleGeometry(0.135, 48), turf, 0, 0.0172, 0).rotation.x = -Math.PI / 2;
  // The cup: a white liner standing just proud of a dark hole.
  const hole = k.printed('hole', 64, (c, s) => {
    const grd = c.createRadialGradient(s / 2, s * 0.62, 2, s / 2, s / 2, s / 2);
    grd.addColorStop(0, '#000000');
    grd.addColorStop(1, '#4a3320');
    c.fillStyle = grd;
    c.fillRect(0, 0, s, s);
  });
  put(g, new THREE.CircleGeometry(0.066, 32), hole, 0, 0.0182, 0).rotation.x = -Math.PI / 2;
  put(g, ring(0.066, 0.007), k.paint('#ffffff'), 0, 0.019, 0).rotation.x = Math.PI / 2;

  put(g, cyl(0.009, 0.012, 0.8, 12), k.printed('pole', 64, paintFlagPole, 0.3), 0, 0.41, 0);
  put(g, cyl(0.018, 0.022, 0.018), k.gold(), 0, 0.026, 0);
  put(g, ball(0.03), k.gold(), 0, 0.835, 0);

  const W = 0.34,
    H = (W * FLAG_H) / FLAG_W;
  const geo = new THREE.PlaneGeometry(W, H, 16, 6);
  geo.translate(W / 2 + 0.008, 0, 0);
  cropToCloth(geo);
  const red = k.keep(
    new THREE.MeshStandardMaterial({
      map: k.texture(256, (c, s) => paintFlagCloth(c, s, null)),
      roughness: 0.75,
      emissive: '#ff2020',
      emissiveIntensity: 0.12,
      side: THREE.DoubleSide,
    }),
  );
  printBothSides(red);
  const cloth = put(g, geo, red, 0, 0.805 - H / 2 - 0.012, 0);
  cloth.userData.keep = true;
  for (const y of [-1, 1])
    put(g, ring(0.014, 0.0035), k.gold(), 0, cloth.position.y + y * (H / 2 - 0.012), 0).rotation.x =
      Math.PI / 2;

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const rest = Float32Array.from(pos.array as Float32Array);
  const flap = phase();
  return (t, hover) => {
    const at = flap(t, 5 + hover * 4);
    for (let i = 0; i < pos.count; i++) {
      const u = (rest[i * 3] - 0.008) / W;
      const wave = Math.sin(at - u * 7);
      pos.setZ(i, wave * 0.032 * u);
      pos.setY(i, rest[i * 3 + 1] - u * u * 0.014 * (1 - hover) + wave * 0.006 * u);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

/** Two other balls at a picnic, waiting for you. */
export function friends(k: Kit, g: THREE.Group): Tick {
  const cloth = group(g);
  cloth.rotation.y = 0.14;
  const gingham = k.printed(
    'gingham',
    256,
    (c, s) => {
      c.fillStyle = '#fbfdff';
      c.fillRect(0, 0, s, s);
      c.fillStyle = 'rgba(30,150,235,0.55)';
      for (let i = 0; i < 8; i += 2) {
        c.fillRect((i * s) / 8 + s / 16, 0, s / 8, s);
        c.fillRect(0, (i * s) / 8 + s / 16, s, s / 8);
      }
      c.strokeStyle = '#1873c9';
      c.lineWidth = 10;
      c.strokeRect(5, 5, s - 10, s - 10);
    },
    0.95,
  );
  const sheet = new THREE.PlaneGeometry(0.5, 0.42, 28, 24);
  sheet.rotateX(-Math.PI / 2);
  const at = sheet.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i),
      z = at.getZ(i);
    const edge = Math.max(Math.abs(x) / 0.25, Math.abs(z) / 0.21);
    at.setY(i, 0.012 + Math.sin(x * 34 + z * 11) * Math.sin(z * 29) * 0.004 - (edge > 0.93 ? 0.006 : 0));
  }
  sheet.computeVertexNormals();
  put(cloth, sheet, gingham).castShadow = false;
  for (const side of [-1, 1])
    for (let i = 0; i < 21; i++)
      put(cloth, rbox(0.024, 0.003, 0.006, 0.001), k.matte('#fbfdff'), side * 0.261, 0.005, -0.2 + i * 0.02);

  const r = 0.085;
  const skin = k.keep(
    new THREE.MeshPhysicalMaterial({
      color: '#f8f7f2',
      roughness: 0.32,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
      bumpMap: dimpleTexture(),
      bumpScale: 8,
    }),
  );
  const pals = (
    [
      [-0.09, 0.035, 0.35],
      [0.095, -0.03, -0.35],
    ] as const
  ).map(([x, z, yaw], n) => {
    const pal = group(g, x, 0, z);
    pal.rotation.y = yaw;
    const cy = r + 0.012;
    put(pal, ball(r, 40, 28), skin, 0, cy, 0);
    const head = group(pal, 0, cy, 0);
    if (n === 0) {
      // A two-tone cap: six panels, a button and a curved bill.
      head.rotation.x = -0.12;
      for (let i = 0; i < 6; i++)
        put(
          head,
          new THREE.SphereGeometry(r + 0.005, 6, 8, (i / 6) * TAU, TAU / 6, 0, Math.PI * 0.34),
          k.paint(i % 2 ? '#ff5fa2' : '#ffd23f'),
        );
      put(head, ring(0.0785, 0.0045, TAU, 36), k.paint('#e2487f'), 0, 0.0435, 0).rotation.x = Math.PI / 2;
      put(head, ball(0.012, 10, 8), k.paint('#e2487f'), 0, r + 0.007, 0);
      const bill = new THREE.Shape();
      bill.moveTo(-0.055, 0);
      bill.quadraticCurveTo(-0.05, 0.068, 0, 0.072);
      bill.quadraticCurveTo(0.05, 0.068, 0.055, 0);
      bill.quadraticCurveTo(0, 0.022, -0.055, 0);
      const geo = extrude(bill, 0.008, 0.003);
      geo.rotateX(Math.PI / 2);
      const bp = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < bp.count; i++) bp.setY(i, bp.getY(i) - bp.getX(i) * bp.getX(i) * 4);
      geo.computeVertexNormals();
      put(head, geo, k.paint('#e2487f'), 0, 0.047, 0.058).rotation.x = 0.1;
    } else {
      // A striped party hat with a pom-pom.
      head.rotation.z = -0.22;
      const stripes = k.printed('party', 128, (c, s) => {
        c.fillStyle = '#8a5cff';
        c.fillRect(0, 0, s, s);
        c.strokeStyle = '#ffd23f';
        c.lineWidth = 14;
        for (let i = -s; i < s * 2; i += 38) {
          c.beginPath();
          c.moveTo(i, 0);
          c.lineTo(i + s * 0.6, s);
          c.stroke();
        }
      });
      put(head, new THREE.ConeGeometry(0.048, 0.11, 28, 1, true), stripes, 0, r + 0.045, 0);
      put(head, ring(0.047, 0.007), k.paint('#34c3ff'), 0, r - 0.008, 0).rotation.x = Math.PI / 2;
      put(head, new THREE.IcosahedronGeometry(0.02, 1), k.matte('#fff6e8'), 0, r + 0.108, 0);
    }
    return pal;
  });

  // The hamper, with a napkin peeking out.
  const weave = k.printed('weave', 128, (c, s) => {
    c.fillStyle = '#b9793b';
    c.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 16)
      for (let x = 0; x < s; x += 16) {
        c.fillStyle = ((x + y) / 16) % 2 ? '#d99a52' : '#c4853f';
        c.fillRect(x + 1, y + 1, 14, 14);
      }
  });
  const hamper = group(g, -0.15, 0.012, -0.13);
  hamper.rotation.y = 0.45;
  put(hamper, rbox(0.11, 0.064, 0.082, 0.012), weave, 0, 0.032, 0);
  put(hamper, rbox(0.12, 0.014, 0.092, 0.006), k.matte('#8f5a2a'), 0, 0.064, 0);
  put(hamper, ring(0.046, 0.0065, Math.PI), k.matte('#8f5a2a'), 0, 0.066, 0);
  put(hamper, rbox(0.052, 0.01, 0.04, 0.003), k.paint('#ff4d5e'), 0.035, 0.074, 0.014).rotation.z = -0.35;

  // Two glasses of lemonade with straws.
  for (const [x, z, lean] of [
    [0.16, 0.11, -0.3],
    [0.2, 0.05, 0.25],
  ] as const) {
    put(g, cyl(0.022, 0.017, 0.048), k.paint('#ffd84a'), x, 0.038, z);
    put(g, ring(0.022, 0.0028), k.paint('#ffffff'), x, 0.062, z).rotation.x = Math.PI / 2;
    put(g, cyl(0.0035, 0.0035, 0.075, 8), k.paint('#ff5fa2'), x + lean * -0.022, 0.078, z).rotation.z = lean;
  }

  const beat = phase();
  return (t, hover) => {
    // They take turns hopping, and get excited when you point at them.
    const at = beat(t, 3 + hover * 4);
    pals.forEach((pal, i) => {
      const hop = Math.sin(at + i * Math.PI);
      pal.position.y = Math.max(0, hop) * (0.018 + hover * 0.05);
    });
  };
}

/** The daily challenge's post: a lacquered mailbox whose flag is up until today's hole is played. */
export function mailbox(k: Kit, g: THREE.Group, s: PlaceState): Tick {
  const wood = grain(k, 'post', '#a9713f', '#5d3a1c');
  put(g, rbox(0.044, 0.2, 0.044, 0.008), wood, 0, 0.1, 0);
  put(g, rbox(0.022, 0.11, 0.022, 0.004), wood, 0, 0.12, 0.04).rotation.x = 0.72;
  put(g, rbox(0.09, 0.022, 0.18, 0.005), wood, 0, 0.2, 0.004);
  for (const [x, y, z, c] of [
    [-0.06, 0.06, 0.04, '#ff5fa2'],
    [0.055, 0.045, 0.06, '#ffffff'],
    [0.07, 0.07, -0.02, '#8a5cff'],
  ] as const)
    flower(k, g, x, y, z, c);
  for (const [x, z, r] of [
    [-0.035, 0.045, 0.024],
    [0.04, -0.03, 0.02],
    [0.022, 0.048, 0.016],
  ] as const)
    put(g, new THREE.DodecahedronGeometry(r), k.matte('#b9b4c4'), x, r * 0.5, z).scale.y = 0.7;

  // The box itself, turned so both its door and its flag side show.
  const box = group(g, 0, 0.21, 0);
  box.rotation.y = 0.55;
  const blue = k.paint('#2f9cf5'),
    deep = k.paint('#1b6fc4');
  put(box, extrude(arch(0.13, 0.062), 0.22, 0.008), blue);
  for (const z of [-0.096, 0.098]) put(box, extrude(arch(0.14, 0.064), 0.018, 0.005), deep, 0, -0.002, z);
  put(box, rbox(0.15, 0.014, 0.23, 0.004), deep, 0, 0, 0);
  // The door, hinged along its foot; open when something is waiting.
  put(box, extrude(arch(0.104, 0.05), 0.004, 0), k.matte('#0e2a52'), 0, 0.007, 0.1115);
  const door = group(box, 0, 0.008, 0.118);
  put(door, extrude(arch(0.11, 0.052), 0.012, 0.004), blue);
  put(door, ball(0.012, 12, 8), k.gold(), 0, 0.085, 0.01);
  if (s.dailyWaiting) {
    door.rotation.x = 1.35;
    const letter = group(box, 0.004, 0.028, 0.128);
    letter.rotation.set(-0.12, 0, 0.06);
    put(letter, rbox(0.082, 0.01, 0.075, 0.002), k.paint('#fff8ea'), 0, 0, 0);
    for (const x of [-1, 1])
      put(letter, rbox(0.05, 0.0025, 0.003, 0.001), k.paint('#d9c9a8'), x * 0.018, 0.006, -0.012).rotation.y =
        x * 0.62;
    put(letter, cyl(0.012, 0.012, 0.006, 14), k.paint('#e2262b'), 0, 0.007, 0.002);
  }

  // Today's date on a tear-off calendar.
  const day = new Date().getUTCDate();
  const sheet = k.printed('calendar', 128, (c, sz) => {
    c.fillStyle = '#fffaf0';
    c.fillRect(0, 0, sz, sz);
    c.fillStyle = '#e2262b';
    c.fillRect(0, 0, sz, sz * 0.28);
    c.fillStyle = '#fffaf0';
    for (const x of [0.28, 0.72]) {
      c.beginPath();
      c.arc(sz * x, sz * 0.14, 6, 0, TAU);
      c.fill();
    }
    c.fillStyle = '#26355e';
    c.font = `${sz * 0.56}px 'Lilita One', 'Baloo 2', sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(day), sz / 2, sz * 0.66);
  });
  put(box, new THREE.PlaneGeometry(0.066, 0.068), sheet, -0.0662, 0.05, 0.038).rotation.y = -Math.PI / 2;

  // The flag, pivoting on the side.
  put(box, cyl(0.013, 0.013, 0.016, 14), k.gold(), -0.07, 0.044, -0.048).rotation.z = Math.PI / 2;
  const arm = group(box, -0.078, 0.044, -0.048);
  const red = k.paint('#ff3347');
  put(arm, rbox(0.008, 0.17, 0.014, 0.003), red, 0, 0.085, 0);
  put(arm, rbox(0.01, 0.062, 0.078, 0.004), red, 0, 0.142, 0.038);
  const mark = put(arm, extrude(star(0.022, 0.01), 0.004, 0.001), k.gold(), -0.0065, 0.142, 0.04);
  mark.rotation.y = -Math.PI / 2;

  return (t, hover) => {
    arm.rotation.x = s.dailyWaiting ? Math.sin(t * 3) * 0.08 + hover * 0.15 : -Math.PI / 2 + hover * 0.5;
  };
}

/** A row of scalloped shingles, `width` wide and hanging `h` down from its top edge. */
function shingles(width: number, h: number, count: number, shift: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const step = width / count;
  const left = -width / 2;
  s.moveTo(left, 0);
  s.lineTo(left, -h * 0.55);
  // A shifted row starts and ends on half a shingle.
  const edges = shift
    ? [step / 2, ...Array<number>(count - 1).fill(step), step / 2]
    : Array<number>(count).fill(step);
  let x = left;
  for (const w of edges) {
    s.quadraticCurveTo(x + w / 2, -h * 1.45, x + w, -h * 0.55);
    x += w;
  }
  s.lineTo(width / 2, 0);
  s.lineTo(left, 0);
  return extrude(s, 0.009, 0.0025, 5);
}

/** The locker: a little clubhouse with a shingled roof and a golf bag by the door. */
export function shed(k: Kit, g: THREE.Group): Tick {
  const boards = grain(k, 'boards', '#f2b367', '#8a5325', 7);
  const trim = k.paint('#fff4e2');
  put(g, rbox(0.39, 0.032, 0.29, 0.01), k.matte('#c7bfb2'), 0, 0.016, 0);
  put(g, rbox(0.34, 0.215, 0.24, 0.006), boards, 0, 0.135, 0);
  for (const x of [-0.17, 0.17])
    for (const z of [-0.12, 0.12]) put(g, rbox(0.024, 0.22, 0.024, 0.005), trim, x, 0.14, z);

  // Roof: ridge running left to right, so the front slope shows its shingles.
  const eaveY = 0.232,
    ridgeY = 0.39,
    run = 0.165;
  const slant = Math.hypot(run, ridgeY - eaveY),
    pitch = Math.atan2(ridgeY - eaveY, run);
  for (const x of [-0.164, 0.164]) {
    const gable = put(
      g,
      extrude(
        polygon([
          [-0.125, 0],
          [0.125, 0],
          [0, 0.125],
        ]),
        0.012,
        0,
      ),
      boards,
      x,
      0.241,
      0,
    );
    gable.rotation.y = Math.PI / 2;
  }
  for (const side of [0, Math.PI]) {
    const half = group(g);
    half.rotation.y = side;
    const slope = group(half, 0, ridgeY, 0);
    slope.rotation.x = -(Math.PI / 2 - pitch);
    // Slope space: x across, -y down the roof, z out of it.
    put(slope, rbox(0.43, slant, 0.012, 0.003), k.paint('#b83c60'), 0, -slant / 2, -0.004);
    const rows = 5,
      step = slant / rows;
    // The camera never gets round the back.
    for (let i = 0; side === 0 && i < rows; i++)
      put(
        slope,
        shingles(0.43, step, 9, i % 2),
        k.paint(i % 2 ? '#e8577f' : '#f4749a'),
        0,
        -i * step + 0.004,
        0.006 + (rows - i) * 0.0022,
      );
    for (const x of [-0.218, 0.218])
      put(slope, rbox(0.016, slant + 0.008, 0.03, 0.005), trim, x, -slant / 2, 0.006);
  }
  put(g, cyl(0.017, 0.017, 0.455, 12), k.paint('#b83c60'), 0, ridgeY + 0.014, 0).rotation.z = Math.PI / 2;
  // Chimney, and a dormer with a lit round window.
  put(g, rbox(0.046, 0.11, 0.046, 0.005), k.matte('#c96a4a'), -0.11, 0.385, -0.045);
  put(g, rbox(0.06, 0.016, 0.06, 0.004), k.matte('#8d8796'), -0.11, 0.444, -0.045);
  put(g, rbox(0.088, 0.068, 0.07, 0.005), boards, 0.07, 0.31, 0.085);
  for (const x of [-1, 1])
    put(g, rbox(0.066, 0.013, 0.096, 0.004), k.paint('#e8577f'), 0.07 + x * 0.025, 0.354, 0.087).rotation.z =
      -x * 0.62;
  put(g, new THREE.CircleGeometry(0.022, 24), k.glow('#ffe39a', 0.55), 0.07, 0.313, 0.1215);
  put(g, ring(0.023, 0.0055), trim, 0.07, 0.313, 0.122);
  put(g, rbox(0.044, 0.004, 0.004, 0.001), trim, 0.07, 0.313, 0.123);
  put(g, rbox(0.004, 0.044, 0.004, 0.001), trim, 0.07, 0.313, 0.123);

  // The doorway: hanging kit inside, seen when the door swings.
  put(g, extrude(arch(0.116, 0.112), 0.006, 0), trim, -0.055, 0.032, 0.122);
  put(g, extrude(arch(0.096, 0.108), 0.004, 0), k.matte('#3a2230'), -0.055, 0.034, 0.1268);
  const shirt = (): THREE.Shape =>
    polygon([
      [-0.014, -0.026],
      [0.014, -0.026],
      [0.014, 0.006],
      [0.024, 0],
      [0.033, 0.014],
      [0.014, 0.026],
      [0.006, 0.022],
      [-0.006, 0.022],
      [-0.014, 0.026],
      [-0.033, 0.014],
      [-0.024, 0],
      [-0.014, 0.006],
    ]);
  put(g, extrude(shirt(), 0.004, 0.001), k.paint('#34c3ff'), -0.055, 0.104, 0.131);
  put(g, rbox(0.074, 0.004, 0.004, 0.001), k.gold(), -0.055, 0.14, 0.131);
  const hinge = group(g, -0.103, 0.034, 0.135);
  put(hinge, extrude(arch(0.096, 0.108, 0.048), 0.012, 0.003), grain(k, 'door', '#9a5a34', '#4a2812', 4));
  for (const y of [0.03, 0.1])
    put(hinge, rbox(0.05, 0.009, 0.005, 0.002), k.metal('#4b4f66'), 0.027, y, 0.007);
  put(hinge, ball(0.01, 12, 8), k.gold(), 0.078, 0.066, 0.012);
  put(g, rbox(0.13, 0.02, 0.045, 0.006), k.matte('#aaa2b4'), -0.055, 0.022, 0.158);

  // A shuttered window with a flower box.
  const wx = 0.085,
    wy = 0.138;
  put(g, rbox(0.076, 0.082, 0.014, 0.004), trim, wx, wy, 0.121);
  put(g, rbox(0.058, 0.064, 0.004, 0.001), k.glow('#bfe8ff', 0.3), wx, wy, 0.128);
  put(g, rbox(0.06, 0.006, 0.006, 0.001), trim, wx, wy, 0.131);
  put(g, rbox(0.006, 0.066, 0.006, 0.001), trim, wx, wy, 0.131);
  for (const x of [-0.052, 0.052]) {
    put(g, rbox(0.024, 0.08, 0.009, 0.003), k.paint('#2fbfae'), wx + x, wy, 0.125);
    for (let i = -2; i <= 2; i++)
      put(g, rbox(0.018, 0.005, 0.003, 0.001), k.paint('#1f8f84'), wx + x, wy + i * 0.013, 0.131);
  }
  put(g, rbox(0.092, 0.024, 0.032, 0.005), k.matte('#9a5a34'), wx, wy - 0.055, 0.135);
  ['#ff5fa2', '#ffd23f', '#ffffff', '#ff5fa2'].forEach((c, i) => {
    const x = wx - 0.033 + i * 0.022;
    put(g, ball(0.011, 8, 6), k.matte('#4fae3a'), x, wy - 0.043, 0.135);
    put(g, ball(0.0085, 8, 6), k.paint(c), x + 0.003, wy - 0.034, 0.142);
  });

  // The golf bag, leaning on the corner.
  const bag = group(g, 0.215, 0, 0.19);
  bag.rotation.z = 0.12;
  put(bag, cyl(0.044, 0.038, 0.145, 20), k.paint('#3457c9'), 0, 0.078, 0);
  for (const y of [0.014, 0.148]) put(bag, ring(0.042, 0.007), trim, 0, y, 0).rotation.x = Math.PI / 2;
  put(bag, rbox(0.05, 0.062, 0.022, 0.01), trim, 0, 0.066, 0.037);
  put(
    bag,
    pipe(
      [
        [-0.04, 0.135, 0.01],
        [-0.066, 0.09, 0.03],
        [-0.04, 0.04, 0.014],
      ],
      0.005,
    ),
    k.matte('#26355e'),
  );
  const chrome = k.metal();
  put(bag, cyl(0.0035, 0.0035, 0.1, 6), chrome, -0.016, 0.196, 0).rotation.z = 0.16;
  put(bag, ball(0.02, 14, 10), k.paint('#ff4d5e'), -0.026, 0.247, 0.004).scale.set(1.2, 0.85, 1);
  put(bag, cyl(0.0035, 0.0035, 0.11, 6), chrome, 0.008, 0.2, -0.012);
  put(bag, rbox(0.034, 0.022, 0.012, 0.005), chrome, 0.018, 0.254, -0.012).rotation.z = 0.3;
  put(bag, cyl(0.0035, 0.0035, 0.09, 6), chrome, 0.022, 0.185, 0.012).rotation.z = -0.2;
  put(bag, ball(0.016, 14, 10), k.paint('#ffd23f'), 0.033, 0.229, 0.012).scale.set(1.15, 0.85, 1);

  return (_, hover) => {
    hinge.rotation.y = -hover * 1.35;
  };
}

/** A trophy cup: a turned foot, stem and bowl with two curled handles. */
function trophy(k: Kit, into: THREE.Object3D, mat: THREE.Material): void {
  put(into, rbox(0.052, 0.014, 0.044, 0.004), k.paint('#3a1d2e'), 0, 0.007, 0);
  put(
    into,
    lathe(
      [
        [0.022, 0.014],
        [0.019, 0.019],
        [0.007, 0.024],
        [0.006, 0.034],
        [0.011, 0.038],
        [0.006, 0.042],
        [0.016, 0.047],
        [0.028, 0.06],
        [0.033, 0.084],
        [0.036, 0.087],
        [0.033, 0.089],
        [0.028, 0.084],
        [0, 0.08],
      ],
      28,
    ),
    mat,
  );
  for (const x of [-1, 1])
    put(
      into,
      pipe(
        [
          [x * 0.031, 0.079, 0],
          [x * 0.05, 0.078, 0],
          [x * 0.047, 0.06, 0],
          [x * 0.025, 0.055, 0],
        ],
        0.0042,
        16,
      ),
      mat,
    );
}

/** The collection: a velvet-backed cabinet of cups and balls with a gem turning on its crown. */
export function shelf(k: Kit, g: THREE.Group, s: PlaceState): Tick {
  const wood = k.paint('#8f3f35'),
    gold = k.gold();
  // Low enough that the capsule machine behind it still shows.
  const cabinet = group(g);
  cabinet.scale.setScalar(0.86);
  put(cabinet, rbox(0.47, 0.042, 0.17, 0.01), wood, 0, 0.021, 0);
  put(cabinet, rbox(0.478, 0.008, 0.178, 0.003), gold, 0, 0.044, 0);
  const velvet = k.printed(
    'velvet',
    256,
    (c, sz) => {
      c.fillStyle = '#3d2170';
      c.fillRect(0, 0, sz, sz);
      c.fillStyle = 'rgba(160,120,255,0.22)';
      for (let i = 0; i < 14; i += 2) {
        c.beginPath();
        c.moveTo(sz / 2, sz / 2);
        c.arc(sz / 2, sz / 2, sz, (i / 14) * TAU, ((i + 1) / 14) * TAU);
        c.fill();
      }
    },
    0.95,
  );
  put(cabinet, rbox(0.39, 0.31, 0.012, 0.002), velvet, 0, 0.195, -0.05);
  for (const x of [-0.205, 0.205]) {
    put(cabinet, rbox(0.03, 0.31, 0.04, 0.008), wood, x, 0.2, -0.042);
    const column: [number, number][] = [
      [0.022, 0.048],
      [0.022, 0.062],
      [0.012, 0.07],
      [0.019, 0.1],
      [0.011, 0.13],
      [0.011, 0.29],
      [0.018, 0.31],
      [0.012, 0.322],
      [0.022, 0.33],
      [0.022, 0.347],
    ];
    put(cabinet, lathe(column, 20), wood, x, 0, 0.045);
    for (const y of [0.066, 0.325])
      put(cabinet, ring(0.017, 0.0045), gold, x, y, 0.045).rotation.x = Math.PI / 2;
  }
  for (const y of [0.088, 0.228]) {
    put(cabinet, rbox(0.4, 0.018, 0.12, 0.004), wood, 0, y, 0);
    put(cabinet, rbox(0.4, 0.007, 0.006, 0.002), gold, 0, y, 0.061);
  }
  // The crown.
  const crown = new THREE.Shape();
  crown.moveTo(-0.235, 0);
  crown.lineTo(0.235, 0);
  crown.lineTo(0.235, 0.022);
  crown.quadraticCurveTo(0.13, 0.03, 0.08, 0.052);
  crown.quadraticCurveTo(0, 0.09, -0.08, 0.052);
  crown.quadraticCurveTo(-0.13, 0.03, -0.235, 0.022);
  crown.lineTo(-0.235, 0);
  put(cabinet, extrude(crown, 0.12, 0.008), wood, 0, 0.345, -0.002);
  put(
    cabinet,
    pipe(
      [
        [-0.228, 0.368, 0.06],
        [-0.13, 0.378, 0.06],
        [-0.072, 0.402, 0.06],
        [0, 0.421, 0.06],
        [0.072, 0.402, 0.06],
        [0.13, 0.378, 0.06],
        [0.228, 0.368, 0.06],
      ],
      0.006,
      48,
    ),
    gold,
  );
  put(cabinet, extrude(star(0.026, 0.012), 0.01, 0.003), gold, 0, 0.378, 0.063);

  // The gem, cut like the ones on the course.
  put(cabinet, cyl(0.02, 0.03, 0.022, 8), gold, 0, 0.428, 0);
  const cut: [number, number][] = [
    [0, -0.27],
    [0.12, -0.13],
    [0.215, 0],
    [0.215, 0.03],
    [0.2, 0.06],
    [0.12, 0.13],
    [0, 0.13],
  ];
  const teal = k.keep(
    new THREE.MeshPhysicalMaterial({
      color: '#0fc4b6',
      roughness: 0.06,
      clearcoat: 1,
      emissive: '#08867c',
      emissiveIntensity: 0.55,
      flatShading: true,
    }),
  );
  const gem = put(
    cabinet,
    lathe(
      cut.map(([r, y]) => [r * 0.24, y * 0.24]),
      8,
    ),
    teal,
    0,
    0.503,
    0,
  );
  gem.userData.keep = true;

  // One cup per finished world (a pewter one holds the place until the first), balls elsewhere.
  const cup = s.trophies ? gold : k.metal('#c3c6d8');
  const spots: [number, number][] = [
    [0, 0.237],
    [-0.115, 0.237],
    [0.115, 0.237],
    [-0.115, 0.097],
    [0, 0.097],
    [0.115, 0.097],
  ];
  const filled = THREE.MathUtils.clamp(s.trophies, 1, spots.length);
  const cups = spots.slice(0, filled).map(([x, y]) => {
    const c = group(cabinet, x, y, 0.008);
    trophy(k, c, cup);
    return c;
  });
  spots.slice(filled).forEach(([x, y], i) => {
    put(cabinet, ring(0.017, 0.005), gold, x, y + 0.006, 0.014).rotation.x = Math.PI / 2;
    put(cabinet, ball(0.033, 24, 16), k.paint(BALLS[(i * 5 + 2) % BALLS.length]), x, y + 0.037, 0.014);
  });

  const turn = phase();
  return (t, hover) => {
    cups.forEach((c, i) => (c.rotation.y = hover * Math.sin(t * 4 + i) * 0.9));
    gem.rotation.y = turn(t, 0.8 + hover * 3);
    gem.position.y = 0.503 + Math.sin(t * 2) * 0.006 + hover * 0.02;
  };
}

/** Cases: a capsule machine with a glass globe full of prizes. */
export function capsules(k: Kit, g: THREE.Group, s: PlaceState): Tick {
  const red = k.paint('#ff3d55'),
    dark = k.paint('#b81f38'),
    chrome = k.metal(),
    gold = k.gold();
  for (const x of [-0.09, 0.09])
    for (const z of [-0.075, 0.075]) put(g, cyl(0.02, 0.026, 0.026, 14), chrome, x, 0.013, z);
  put(g, rbox(0.232, 0.19, 0.2, 0.03), red, 0, 0.12, 0);
  for (const y of [0.04, 0.208]) put(g, rbox(0.244, 0.02, 0.212, 0.008), chrome, 0, y, 0);
  // Coin plate with its dial and slot.
  put(g, rbox(0.15, 0.085, 0.012, 0.006), k.paint('#ffe9b8'), 0, 0.151, 0.1);
  put(g, rbox(0.008, 0.032, 0.004, 0.001), k.matte('#2a1420'), 0.052, 0.158, 0.108);
  put(g, extrude(star(0.02, 0.009), 0.005, 0.0015), gold, -0.048, 0.155, 0.108);
  const knob = group(g, 0.004, 0.15, 0.113);
  put(knob, cyl(0.031, 0.035, 0.018, 24), gold).rotation.x = Math.PI / 2;
  put(knob, rbox(0.058, 0.015, 0.018, 0.007), gold, 0, 0, 0.012);
  // The chute, with a capsule that has dropped.
  put(g, extrude(arch(0.078, 0.008), 0.006, 0), k.matte('#3a0e18'), 0, 0.052, 0.101);
  put(g, rbox(0.09, 0.012, 0.042, 0.005), chrome, 0, 0.052, 0.116);
  put(g, ball(0.023, 16, 12), k.paint('#34c3ff'), 0.004, 0.08, 0.118);

  put(
    g,
    lathe(
      [
        [0.125, 0.217],
        [0.128, 0.232],
        [0.108, 0.245],
        [0.09, 0.256],
      ],
      40,
    ),
    dark,
  );
  put(g, ring(0.1, 0.009, TAU, 40), gold, 0, 0.253, 0).rotation.x = Math.PI / 2;

  const centre = 0.37;
  const prizes = group(g, 0, 0, 0);
  const spots: [number, number, number][] = [
    ...Array.from({ length: 6 }, (_, i): [number, number, number] => [
      Math.cos((i / 6) * TAU) * 0.068,
      0.29,
      Math.sin((i / 6) * TAU) * 0.068,
    ]),
    [0, 0.286, 0],
    [-0.046, 0.337, 0.028],
    [0.044, 0.34, 0.036],
    [0.012, 0.337, -0.05],
    [0, 0.366, 0.01],
  ];
  const lower = new THREE.SphereGeometry(0.033, 16, 8, 0, TAU, Math.PI / 2, Math.PI / 2);
  const upper = new THREE.SphereGeometry(0.033, 16, 8, 0, TAU, 0, Math.PI / 2);
  const clear = k.paint('#f4fbff');
  const balls = spots.map(([x, y, z], i) => {
    const c = group(prizes, x, y, z);
    c.rotation.set(Math.sin(i * 2.3) * 0.7, i, Math.cos(i * 1.7) * 0.7);
    put(c, lower.clone(), k.paint(BALLS[i % BALLS.length])).castShadow = false;
    put(c, upper.clone(), clear).castShadow = false;
    const seam = put(c, ring(0.033, 0.0028, TAU, 20), k.paint('#d9deea'));
    seam.rotation.x = Math.PI / 2;
    seam.castShadow = false;
    return c;
  });
  lower.dispose();
  upper.dispose();

  const globe = put(g, ball(0.133, 40, 28), k.glass('#cfeeff', 0.2), 0, centre, 0);
  globe.renderOrder = 1;
  // Painted-on glints.
  for (const [a0, len, r] of [
    [2.0, 0.85, 0.108],
    [2.98, 0.13, 0.108],
    [5.5, 0.4, 0.112],
  ] as const) {
    const glint = put(g, ring(r, 0.004, len, 16), k.flat('#ffffff', 0.75), 0, centre, 0.077);
    glint.rotation.z = a0;
    glint.renderOrder = 2;
  }
  put(
    g,
    lathe(
      [
        [0.072, 0.49],
        [0.066, 0.508],
        [0.044, 0.522],
        [0.012, 0.528],
        [0, 0.528],
      ],
      32,
    ),
    red,
  );
  put(g, ring(0.07, 0.008), gold, 0, 0.491, 0).rotation.x = Math.PI / 2;
  put(g, ball(0.019, 16, 12), gold, 0, 0.543, 0);

  const dial = phase();
  return (t, hover) => {
    // Waiting cases: a little double hop every few seconds.
    const beat = t % 2.6;
    const hop = s.cases && beat < 0.5 ? Math.abs(Math.sin(beat * Math.PI * 4)) * 0.03 : 0;
    g.position.y = hop;
    knob.rotation.z = -dial(t, hover * 5);
    balls.forEach((c, i) => {
      c.position.y = spots[i][1] + (hover + (hop ? 1 : 0)) * Math.abs(Math.sin(t * 9 + i * 1.7)) * 0.02;
    });
  };
}

/** Planet Hopper: a rocket on its pad, with a ringed planet circling its nose. */
export function rocket(k: Kit, g: THREE.Group): Tick {
  const white = k.paint('#f6f3ff'),
    pink = k.paint('#ff4f9a'),
    violet = k.paint('#8a5cff'),
    gold = k.gold(),
    steel = k.metal('#8d93ad');
  put(
    g,
    lathe(
      [
        [0.185, 0],
        [0.18, 0.02],
        [0.16, 0.034],
        [0, 0.034],
      ],
      40,
    ),
    steel,
  );
  const hazard = k.printed('hazard', 256, (c, s) => {
    c.fillStyle = '#ffd23f';
    c.fillRect(0, 0, s, s);
    c.strokeStyle = '#2b2940';
    c.lineWidth = 11;
    for (let i = -s; i < s * 2; i += 21) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + s, s);
      c.stroke();
    }
  });
  put(g, cyl(0.1815, 0.1835, 0.017, 48), hazard, 0, 0.0115, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    put(
      g,
      ball(0.009, 8, 6),
      k.glow(i % 2 ? '#ff5fa2' : '#7ff2ff', 1.2),
      Math.cos(a) * 0.145,
      0.038,
      Math.sin(a) * 0.145,
    );
  }
  // The gantry that holds it.
  const red = k.paint('#ff6a3d'),
    mast = group(g, -0.14, 0, -0.07);
  for (const x of [-0.022, 0.022]) put(mast, rbox(0.01, 0.4, 0.01, 0.002), red, x, 0.23, 0);
  for (let i = 0; i < 6; i++) {
    put(mast, rbox(0.056, 0.007, 0.007, 0.001), red, 0, 0.07 + i * 0.07, 0);
    if (i < 5)
      put(mast, rbox(0.082, 0.005, 0.005, 0.001), red, 0, 0.105 + i * 0.07, 0).rotation.z = i % 2 ? 1 : -1;
  }
  put(mast, rbox(0.1, 0.012, 0.012, 0.003), red, 0.058, 0.33, 0.022).rotation.y = -0.5;
  put(mast, ball(0.012, 10, 8), k.glow('#ff3347', 1), 0, 0.44, 0);

  const ship = group(g);
  put(
    ship,
    lathe(
      [
        [0.066, 0.052],
        [0.052, 0.074],
        [0.046, 0.09],
        [0.06, 0.1],
      ],
      28,
    ),
    k.metal('#4b4f66'),
  );
  put(
    ship,
    lathe(
      [
        [0.04, 0.094],
        [0.072, 0.108],
        [0.092, 0.145],
        [0.103, 0.21],
        [0.103, 0.28],
        [0.096, 0.35],
        [0.084, 0.41],
        [0.072, 0.448],
      ],
      40,
    ),
    white,
  );
  put(
    ship,
    lathe(
      [
        [0.074, 0.446],
        [0.058, 0.5],
        [0.034, 0.545],
        [0.014, 0.57],
        [0, 0.576],
      ],
      40,
    ),
    pink,
  );
  put(ship, ring(0.074, 0.008, TAU, 40), gold, 0, 0.448, 0).rotation.x = Math.PI / 2;
  put(ship, ring(0.0935, 0.009, TAU, 40), pink, 0, 0.148, 0).rotation.x = Math.PI / 2;
  put(ship, ring(0.1005, 0.0035, TAU, 40), violet, 0, 0.19, 0).rotation.x = Math.PI / 2;
  put(ship, cyl(0.003, 0.003, 0.05, 6), steel, 0, 0.596, 0);
  put(ship, ball(0.012, 10, 8), k.paint('#ff3347'), 0, 0.626, 0);
  // Portholes, rimmed and riveted.
  const port = (y: number, z: number, r: number): void => {
    put(ship, new THREE.CircleGeometry(r, 28), k.glow('#2a8fe0', 0.35), 0, y, z + 0.003);
    put(ship, ring(r, r * 0.26), gold, 0, y, z + 0.003);
    put(ship, ring(r * 0.62, r * 0.09, 1.1, 10), k.flat('#dff6ff'), 0, y, z + 0.006).rotation.z = 1.75;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.39;
      put(ship, ball(r * 0.085, 6, 4), steel, Math.cos(a) * r * 1.06, y + Math.sin(a) * r * 1.06, z + 0.012);
    }
  };
  port(0.33, 0.098, 0.039);
  port(0.235, 0.103, 0.022);
  // Three swept fins.
  const fin = new THREE.Shape();
  fin.moveTo(0.075, 0.23);
  fin.quadraticCurveTo(0.165, 0.175, 0.17, 0.052);
  fin.lineTo(0.14, 0.048);
  fin.quadraticCurveTo(0.125, 0.11, 0.065, 0.105);
  fin.lineTo(0.075, 0.23);
  for (const a of [Math.PI / 2, (Math.PI * 7) / 6, -Math.PI / 6]) {
    const f = group(ship);
    f.rotation.y = a;
    put(f, extrude(fin, 0.022, 0.006), violet);
    put(f, ball(0.014, 10, 8), gold, 0.154, 0.047, 0);
  }

  const flames = group(ship, 0, 0.056, 0);
  const drop = (r: number, len: number): THREE.LatheGeometry =>
    lathe(
      [
        [0, -len],
        [r * 0.45, -len * 0.62],
        [r, -len * 0.24],
        [r * 0.82, 0],
        [0, 0.006],
      ],
      20,
    );
  put(flames, drop(0.05, 0.14), k.flat('#ff8a2a', 0.85)).castShadow = false;
  put(flames, drop(0.028, 0.09), k.flat('#fff2a8')).castShadow = false;

  const planet = group(g);
  put(planet, ball(0.03, 20, 14), k.paint('#ffb13d'));
  put(planet, ring(0.046, 0.006, TAU, 32), k.paint('#7ff2ff')).rotation.x = Math.PI / 2 - 0.35;

  const orbit = phase();
  return (t, hover) => {
    // Hovering warms up the engine: lift-off by a hair, with a rumble.
    ship.position.set(Math.sin(t * 60) * 0.004 * hover, hover * 0.085, 0);
    flames.visible = hover > 0.05;
    flames.scale.set(hover, hover * (0.8 + Math.sin(t * 40) * 0.25), hover);
    const a = orbit(t, 0.7 + hover * 1.6) + 0.9;
    planet.position.set(Math.cos(a) * 0.17, 0.5 + Math.sin(a) * 0.035, Math.sin(a) * 0.13);
  };
}
