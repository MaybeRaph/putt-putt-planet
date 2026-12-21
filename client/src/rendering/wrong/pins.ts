import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOWL_NAMES, LANE, PIN_HEIGHT, type Hole, type PinFall } from '@ppp/shared';
import { canvasTexture } from '../materials';

type Own = <T extends { dispose(): void }>(x: T) => T;

/** Each planet's pins (body, stripes), and the neon over the lane. */
const LOOKS: Record<string, { body: string; stripe: string; neon: string; glow?: number; metal?: number }> = {
  meadow: { body: '#fdf9ee', stripe: '#e0342c', neon: '#ff5a4a' },
  candy: { body: '#fff0f7', stripe: '#ff3f8f', neon: '#ff6fb5' },
  frozen: { body: '#e8f7ff', stripe: '#2f7fd6', neon: '#6fd0ff' },
  clockwork: { body: '#e8b45e', stripe: '#5b3416', neon: '#ffb347', metal: 0.75 },
  space: { body: '#efeaff', stripe: '#7a4dff', neon: '#5ff0ff', glow: 0.25 },
  sakura: { body: '#fff6ee', stripe: '#e5709b', neon: '#ff9cc4' },
  lagoon: { body: '#fbeccb', stripe: '#1f9a8a', neon: '#3fe0c8' },
  temple: { body: '#f4ead2', stripe: '#c9963c', neon: '#ffd36b' },
};

/** Half the outline of a real pin, foot to top (height 1). */
const OUTLINE: [number, number][] = [
  [0, 0],
  [0.082, 0],
  [0.09, 0.012],
  [0.118, 0.09],
  [0.146, 0.19],
  [0.158, 0.3],
  [0.15, 0.4],
  [0.122, 0.5],
  [0.088, 0.59],
  [0.066, 0.66],
  [0.061, 0.71],
  [0.069, 0.78],
  [0.08, 0.85],
  [0.083, 0.9],
  [0.077, 0.95],
  [0.056, 0.985],
  [0.026, 0.998],
  [0, 1],
];

function pinGeometry(body: string, stripe: string): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(OUTLINE.map(([r, y]) => new THREE.Vector2(r, y)));
  const g = new THREE.LatheGeometry(curve.getPoints(56), 28);
  g.scale(PIN_HEIGHT, PIN_HEIGHT, PIN_HEIGHT);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const a = new THREE.Color(body),
    b = new THREE.Color(stripe);
  for (let i = 0; i < n; i++) {
    const y = g.attributes.position.getY(i) / PIN_HEIGHT;
    const c = (y > 0.625 && y < 0.665) || (y > 0.7 && y < 0.74) ? b : a;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** The sign over the pins: neon tubes on a dark board. */
function paintSign(c: CanvasRenderingContext2D, s: number, name: string, neon: string): void {
  c.fillStyle = '#17122b';
  c.fillRect(0, 0, s, s);
  // The board is four times as wide as it is high; draw on the middle quarter of the square.
  c.save();
  c.translate(0, s * 0.375);
  const h = s * 0.25;
  for (let i = 0; i < 70; i++) {
    const x = (i * 97) % s,
      y = (i * 61) % h;
    c.fillStyle = i % 5 ? 'rgba(255,255,255,.28)' : neon;
    c.fillRect(x, y, 2, 2);
  }
  const tube = (draw: () => void) => {
    c.lineJoin = c.lineCap = 'round';
    c.shadowColor = neon;
    c.shadowBlur = s * 0.022;
    c.strokeStyle = neon;
    c.lineWidth = s * 0.009;
    draw();
    draw();
    c.shadowBlur = 0;
    c.strokeStyle = '#ffffff';
    c.lineWidth = s * 0.0035;
    draw();
  };
  tube(() => {
    c.beginPath();
    c.roundRect(s * 0.014, h * 0.07, s * 0.972, h * 0.86, h * 0.2);
    c.stroke();
  });
  const pin = (x: number, tilt: number) =>
    tube(() => {
      c.save();
      c.translate(x, h * 0.84);
      c.rotate(tilt);
      c.beginPath();
      OUTLINE.forEach(([r, y], i) => c[i ? 'lineTo' : 'moveTo'](r * h * 0.7, -y * h * 0.7));
      [...OUTLINE].reverse().forEach(([r, y]) => c.lineTo(-r * h * 0.7, -y * h * 0.7));
      c.stroke();
      c.restore();
    });
  pin(s * 0.09, -0.16);
  pin(s * 0.15, 0.2);
  pin(s * 0.85, -0.2);
  pin(s * 0.91, 0.16);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let size = h * 0.52;
  do c.font = `800 ${size}px "Baloo 2", "Lilita One", sans-serif`;
  while (c.measureText(name).width > s * 0.6 && (size *= 0.94) > 10);
  c.shadowColor = neon;
  c.shadowBlur = s * 0.02;
  c.strokeStyle = neon;
  c.lineWidth = s * 0.012;
  c.strokeText(name, s / 2, h * 0.53);
  c.shadowBlur = 0;
  c.fillStyle = '#fffdf6';
  c.fillText(name, s / 2, h * 0.53);
  c.restore();
}

/** Wrong Golf bowling: ten pins that go over, the marks on the lane and the sign above it. */
export class PinView {
  readonly root = new THREE.Group();
  private readonly pins: { mesh: THREE.Mesh; at: THREE.Vector3 }[] = [];
  private readonly axis = new THREE.Vector3();
  /** The sign's board: it fades when it comes between the camera and the ball. */
  board!: THREE.Mesh;

  constructor(hole: Hole, world: string, own: Own) {
    const look = LOOKS[world] ?? LOOKS.meadow;
    const geo = own(pinGeometry(look.body, look.stripe));
    const mat = own(
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: look.metal ? 0.3 : 0.24,
        metalness: look.metal ?? 0,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        emissive: new THREE.Color(look.stripe),
        emissiveIntensity: look.glow ?? 0.04,
      }),
    );
    for (const p of hole.pins!) {
      const mesh = new THREE.Mesh(geo, mat);
      const at = new THREE.Vector3(p[0], p[1], p[2]);
      mesh.position.copy(at);
      mesh.castShadow = mesh.receiveShadow = true;
      this.pins.push({ mesh, at });
      this.root.add(mesh);
    }
    this.root.add(this.boards(hole, own), this.marks(hole, own), this.sign(hole, world, look.neon, own));
  }

  /** Polished maple boards over the lane. */
  private boards(hole: Hole, own: Own): THREE.Object3D {
    const from = 1.5,
      to = hole.pins![9][0] + 0.35;
    const tex = own(
      canvasTexture(1024, (c, s) => {
        const n = 20;
        for (let i = 0; i < n; i++) {
          const y = (i * s) / n;
          const k = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
          c.fillStyle = `hsl(${32 + k * 7}, ${52 + k * 14}%, ${60 + k * 11}%)`;
          c.fillRect(0, y, s, s / n);
          // Grain, and where one board ends and the next begins.
          for (let j = 0; j < 9; j++) {
            c.strokeStyle = `rgba(110,60,20,${0.06 + 0.05 * ((i * 7 + j * 3) % 3)})`;
            c.lineWidth = 1 + (j % 2);
            const gy = y + ((j + 0.5) * s) / n / 9;
            c.beginPath();
            c.moveTo(0, gy);
            c.bezierCurveTo(s * 0.3, gy + 3 * Math.sin(i + j), s * 0.7, gy - 3 * Math.cos(i * j), s, gy);
            c.stroke();
          }
          c.fillStyle = 'rgba(70,35,10,.5)';
          c.fillRect(0, y, s, 2);
          c.fillRect(((i * 0.37) % 1) * s, y, 3, s / n);
        }
      }),
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(Math.max(1, Math.round((to - from) / 4)), 1);
    tex.anisotropy = 8;
    const mesh = new THREE.Mesh(
      own(new THREE.PlaneGeometry(to - from, LANE.half * 2).rotateX(-Math.PI / 2)),
      own(
        new THREE.MeshPhysicalMaterial({
          map: tex,
          roughness: 0.32,
          clearcoat: 0.8,
          clearcoatRoughness: 0.18,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      ),
    );
    mesh.position.set((from + to) / 2, 0.002, 0);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** The foul line, the dots and the seven arrows, inlaid in the wood. */
  private marks(hole: Hole, own: Own): THREE.Object3D {
    const head = hole.pins![0][0];
    const flat = (g: THREE.BufferGeometry, x: number, z: number, color: string) => {
      g.rotateX(-Math.PI / 2).translate(x, 0.004, z);
      const c = new THREE.Color(color);
      const n = g.attributes.position.count;
      g.setAttribute(
        'color',
        new THREE.BufferAttribute(
          new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()),
          3,
        ),
      );
      return g.index ? g.toNonIndexed() : g;
    };
    const parts: THREE.BufferGeometry[] = [
      flat(new THREE.PlaneGeometry(0.05, LANE.half * 2), 1.5, 0, '#2a2036'),
    ];
    for (let i = -3; i <= 3; i++) {
      const z = (i * LANE.half) / 4;
      const tip = new THREE.Shape([
        new THREE.Vector2(0.17, 0),
        new THREE.Vector2(-0.1, 0.055),
        new THREE.Vector2(-0.04, 0),
        new THREE.Vector2(-0.1, -0.055),
      ]);
      parts.push(flat(new THREE.ShapeGeometry(tip), head * 0.36 - Math.abs(i) * 0.2, z, '#7a2f2f'));
      if (i) parts.push(flat(new THREE.CircleGeometry(0.03, 14), 2.1, z, '#3a2a30'));
    }
    const geo = own(mergeGeometries(parts)!);
    parts.forEach((p) => p.dispose());
    const mesh = new THREE.Mesh(
      geo,
      own(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.4,
          polygonOffset: true,
          polygonOffsetFactor: -3,
        }),
      ),
    );
    mesh.receiveShadow = true;
    return mesh;
  }

  private sign(hole: Hole, world: string, neon: string, own: Own): THREE.Object3D {
    const g = new THREE.Group();
    const x = hole.pins![0][0] - 0.25;
    const wide = (LANE.half + LANE.gutter) * 2 + 0.7;
    const high = wide / 4;
    const y = 1.12;
    const dark = own(new THREE.MeshStandardMaterial({ color: '#2c2342', roughness: 0.5, metalness: 0.2 }));
    for (const k of [-1, 1]) {
      const post = new THREE.Mesh(own(new THREE.CylinderGeometry(0.07, 0.09, y + high + 0.5, 16)), dark);
      post.position.set(x, (y + high + 0.5) / 2 - 0.45, (k * (wide - 0.14)) / 2);
      post.castShadow = true;
      g.add(post);
    }
    const tex = own(canvasTexture(1024, (c, s) => paintSign(c, s, BOWL_NAMES[world] ?? 'Ten Pins', neon)));
    tex.repeat.set(1, 0.25);
    tex.offset.set(0, 0.375);
    const face = own(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: '#ffffff',
        emissiveMap: tex,
        emissiveIntensity: 1.1,
        roughness: 0.6,
      }),
    );
    const board = new THREE.Mesh(own(new THREE.BoxGeometry(0.1, high, wide)), [
      dark,
      face,
      dark,
      dark,
      dark,
      dark,
    ]);
    board.position.set(x, y + high / 2, 0);
    board.castShadow = true;
    this.board = board;
    g.add(board);
    return g;
  }

  /** @param falls the pins down on the lane being watched @param t seconds since the hole began. */
  update(falls: readonly PinFall[], t: number, tickSeconds: number): void {
    const went = new Map(falls.map((f) => [f.pin, f]));
    this.pins.forEach(({ mesh, at }, i) => {
      const f = went.get(i);
      const s = f ? t - f.tick * tickSeconds : -1;
      if (!f || s <= 0) {
        mesh.visible = true;
        mesh.position.copy(at);
        mesh.quaternion.identity();
        return;
      }
      // Over it goes, faster the harder it was hit; it slides on, bounces once, and is swept away.
      const spin = 9 + f.force * 26;
      const full = Math.PI / 2 - 0.1;
      const down = Math.sqrt((2 * full) / spin);
      const past = s - down;
      const lean =
        past < 0 ? 0.5 * spin * s * s : full - Math.abs(Math.sin(past * 13)) * 0.22 * Math.exp(-past * 7);
      const slide = f.force * 1.1 * (1 - Math.exp(-2.6 * s));
      const dx = Math.cos(f.dir),
        dz = Math.sin(f.dir);
      mesh.quaternion.setFromAxisAngle(this.axis.set(dz, 0, -dx), lean);
      const hop = f.force * Math.max(0, Math.sin(Math.min(1, s / 0.34) * Math.PI)) * 0.16;
      const swept = Math.max(0, s - 1.5);
      mesh.position.set(
        at.x + dx * slide,
        at.y + Math.sin(lean) * 0.055 + hop - swept * swept * 2.4,
        at.z + dz * slide,
      );
      mesh.visible = swept < 0.6;
    });
  }
}
