/**
 * The look of the v1.16 obstacles: the swinging hammer, the rolling jawbreaker or snowball and
 * the floor magnet. Their shapes and motion come from the shared simulation (sim/obstacles.ts);
 * this only dresses them, in the colours of the world they stand in.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { magnetOn, pendulumDims, yawFor, type Obstacle, type Theme } from '@ppp/shared';
import { canvasTexture } from './materials';

export interface Machine {
  /** Parts that stay put. */
  still: THREE.Group;
  /** Follows the obstacle's pose, if it moves. */
  moving?: THREE.Group;
  /** Effects driven by the obstacle clock. */
  update?: (t: number) => void;
  /** Meshes the camera should not pass through. */
  solid: THREE.Object3D[];
}

type Own = <T extends { dispose(): void }>(x: T) => T;
type Of<T extends Obstacle['type']> = Extract<Obstacle, { type: T }>;

const TAU = Math.PI * 2;

/** Little kit shared by the three builders. */
function bench(own: Own) {
  const mesh = (
    into: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(own(geo), mat);
    m.position.set(x, y, z);
    m.castShadow = !mat.transparent;
    m.receiveShadow = true;
    into.add(m);
    return m;
  };
  const rbox = (w: number, h: number, d: number, r = 0.04) =>
    new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
  const paint = (color: string, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
    own(
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.38,
        clearcoat: 0.6,
        clearcoatRoughness: 0.2,
        ...extra,
      }),
    );
  return { mesh, rbox, paint };
}

/** Diagonal stripes, for candy canes and hazard paint. */
function stripes(own: Own, a: string, b: string, repeat: number): THREE.CanvasTexture {
  const tex = own(
    canvasTexture(128, (c, s) => {
      c.fillStyle = a;
      c.fillRect(0, 0, s, s);
      c.strokeStyle = b;
      c.lineWidth = s / 4;
      for (let i = -s; i <= s * 2; i += s / 2) {
        c.beginPath();
        c.moveTo(i, 0);
        c.lineTo(i - s, s);
        c.stroke();
      }
    }),
  );
  tex.repeat.set(1, repeat);
  return tex;
}

interface Palette {
  post: string;
  stripe?: string;
  cap: string;
  head: string;
  band: string;
  face: string;
  glow?: boolean;
}

const HAMMERS: Record<Theme['decorKit'], Palette> = {
  meadow: { post: '#a8683a', cap: '#ffd23f', head: '#c98c55', band: '#55596e', face: '#e0574a' },
  candy: { post: '#ffffff', stripe: '#ff4f8b', cap: '#8a5cff', head: '#ff6fa8', band: '#fff3f8', face: '#ffd23f' },
  frozen: { post: '#8fd2f5', cap: '#ffffff', head: '#bfeaff', band: '#2f8fd0', face: '#ffffff' },
  clockwork: { post: '#7d7f8c', cap: '#e2a93b', head: '#565a68', band: '#e2a93b', face: '#ffb13d' },
  space: { post: '#e9ebf7', cap: '#8a5cff', head: '#6c5bd6', band: '#e9ebf7', face: '#7ff2ff', glow: true },
  sakura: { post: '#c8372d', cap: '#39424f', head: '#8a5a3c', band: '#e2b04a', face: '#f7efe4' },
  lagoon: { post: '#cda66b', cap: '#fff6df', head: '#b27c3e', band: '#17a8b8', face: '#ffe9b0' },
  temple: { post: '#ddd3bf', cap: '#e7c15a', head: '#b9ad97', band: '#e7c15a', face: '#2f7f86' },
};

export function buildPendulum(o: Of<'pendulum'>, theme: Theme, own: Own): Machine {
  const { mesh, rbox, paint } = bench(own);
  const c = HAMMERS[theme.decorKit];
  const { pivot, head, length, postZ } = pendulumDims(o);
  const post = paint(c.stripe ? '#ffffff' : c.post, c.stripe ? { map: stripes(own, c.post, c.stripe, 4) } : {});
  const trim = paint(c.cap);
  const iron = own(new THREE.MeshStandardMaterial({ color: '#aeb4c6', metalness: 0.75, roughness: 0.32 }));

  const still = new THREE.Group();
  still.position.set(...o.pos);
  still.rotation.y = yawFor(o.rotY);
  // The posts stand on the ground beside the rails, which is a step below the green.
  const sunk = 0.34;
  for (const z of [-postZ, postZ]) {
    mesh(still, rbox(0.36, 0.14, 0.36, 0.05), trim, 0, 0.07 - sunk, z);
    mesh(still, rbox(0.2, pivot + 0.2 + sunk, 0.2), post, 0, (pivot + 0.2 - sunk) / 2, z);
    mesh(still, new THREE.SphereGeometry(0.14, 20, 14), trim, 0, pivot + 0.34, z);
    // A brace into the corner under the beam.
    const brace = mesh(still, rbox(0.11, 0.5, 0.11), post, 0, pivot - 0.12, z - Math.sign(z) * 0.2);
    brace.rotation.x = -Math.sign(z) * 0.82;
  }
  mesh(still, rbox(0.26, 0.2, postZ * 2 + 0.34, 0.07), post, 0, pivot + 0.16, 0);
  mesh(still, new THREE.CylinderGeometry(0.085, 0.085, 0.4, 20), iron, 0, pivot, 0).rotation.z = Math.PI / 2;

  const moving = new THREE.Group();
  const arm = length - head[1] / 2;
  mesh(moving, new THREE.CylinderGeometry(0.05, 0.05, arm, 14), iron, 0, -arm / 2, 0);
  const body = paint(c.head, theme.decorKit === 'frozen' ? { roughness: 0.08, clearcoat: 1 } : {});
  mesh(moving, rbox(head[0], head[1], head[2], 0.1), body, 0, -length, 0);
  const band = paint(c.band, c.glow ? { emissive: c.band, emissiveIntensity: 0.35 } : {});
  for (const y of [-0.19, 0.19])
    mesh(moving, rbox(head[0] + 0.035, 0.075, head[2] + 0.035, 0.03), band, 0, -length + y, 0);
  // The two striking faces.
  const face = paint(c.face, c.glow ? { emissive: c.face, emissiveIntensity: 0.6 } : {});
  for (const z of [-1, 1])
    mesh(moving, new THREE.CylinderGeometry(0.15, 0.17, 0.05, 28), face, 0, -length, z * (head[2] / 2)).rotation.x =
      (z * Math.PI) / 2;

  return { still, moving, solid: still.children.slice() };
}

/** A sweet with stripes swirling round it, so that it can be seen to roll. */
function jawbreakerSkin(own: Own): THREE.CanvasTexture {
  return own(
    canvasTexture(256, (c, s) => {
      const colors = ['#ff4f8b', '#fff3f8', '#34c3ff', '#ffd23f', '#8a5cff', '#fff3f8'];
      c.fillStyle = colors[0];
      c.fillRect(0, 0, s, s);
      const band = s / colors.length;
      for (let i = -colors.length; i < colors.length * 2; i++) {
        c.fillStyle = colors[((i % colors.length) + colors.length) % colors.length];
        c.beginPath();
        c.moveTo(i * band, 0);
        c.lineTo((i + 1) * band, 0);
        c.lineTo((i + 1) * band - s / 2, s);
        c.lineTo(i * band - s / 2, s);
        c.fill();
      }
    }),
  );
}

function snowSkin(own: Own): THREE.CanvasTexture {
  return own(
    canvasTexture(256, (c, s) => {
      c.fillStyle = '#f4fbff';
      c.fillRect(0, 0, s, s);
      for (let i = 0; i < 90; i++) {
        c.fillStyle = i % 3 ? 'rgba(150,196,236,0.35)' : 'rgba(255,255,255,0.9)';
        c.beginPath();
        c.arc((i * 97) % s, (i * 151) % s, 3 + ((i * 7) % 11), 0, TAU);
        c.fill();
      }
    }),
  );
}

/** Weathered rock, mossy in patches. */
function rockSkin(own: Own): THREE.CanvasTexture {
  return own(
    canvasTexture(256, (c, s) => {
      c.fillStyle = '#9d968c';
      c.fillRect(0, 0, s, s);
      const tones = ['#867f76', '#b4ada2', '#7f8c5a'];
      for (let i = 0; i < 110; i++) {
        c.fillStyle = tones[i % 11 === 0 ? 2 : i % 2];
        c.beginPath();
        c.ellipse((i * 97) % s, (i * 151) % s, 4 + ((i * 7) % 13), 3 + ((i * 5) % 9), i, 0, TAU);
        c.fill();
      }
    }),
  );
}

/** A riveted steel ball with a painted band, so that it can be seen to roll. */
function steelSkin(own: Own): THREE.CanvasTexture {
  return own(
    canvasTexture(256, (c, s) => {
      c.fillStyle = '#c3c8d8';
      c.fillRect(0, 0, s, s);
      c.fillStyle = '#e2a93b';
      c.fillRect(0, s * 0.4, s, s * 0.2);
      c.fillStyle = '#6b7086';
      for (let x = s / 24; x < s; x += s / 12)
        for (const y of [s * 0.35, s * 0.65]) {
          c.beginPath();
          c.arc(x, y, 5, 0, TAU);
          c.fill();
        }
      for (let x = 0; x < s; x += s / 4) c.fillRect(x, 0, 3, s);
    }),
  );
}

/** A sphere with shallow lumps, never by enough to be seen passing through anything. */
function lumpy(radius: number, depth: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 36, 26);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + depth * Math.sin(v.x * 23 + 1) * Math.sin(v.y * 19 + 2) * Math.sin(v.z * 21 + 3);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildRoller(o: Of<'roller'>, _theme: Theme, own: Own): Machine {
  const { mesh } = bench(own);
  const moving = new THREE.Group();
  const smooth = () => new THREE.SphereGeometry(o.radius, 40, 28);
  const skins: Record<Of<'roller'>['look'], () => [THREE.BufferGeometry, THREE.Material]> = {
    jawbreaker: () => [
      smooth(),
      new THREE.MeshPhysicalMaterial({
        map: jawbreakerSkin(own),
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      }),
    ],
    snowball: () => [
      lumpy(o.radius, 0.035),
      new THREE.MeshStandardMaterial({ map: snowSkin(own), roughness: 0.85 }),
    ],
    boulder: () => [
      lumpy(o.radius, 0.07),
      new THREE.MeshStandardMaterial({ map: rockSkin(own), roughness: 0.95, flatShading: true }),
    ],
    steel: () => [
      smooth(),
      new THREE.MeshStandardMaterial({ map: steelSkin(own), metalness: 0.7, roughness: 0.3 }),
    ],
  };
  const [geo, skin] = skins[o.look]();
  mesh(moving, geo, own(skin));

  // The groove it runs in, with an arrow at each end, painted on the floor.
  const still = new THREE.Group();
  const dx = o.to[0] - o.from[0],
    dz = o.to[2] - o.from[2];
  const run = Math.hypot(dx, dz);
  const long = run + o.radius * 1.4;
  const groove = own(
    canvasTexture(256, (c, s) => {
      c.clearRect(0, 0, s, s);
      c.fillStyle = 'rgba(30,20,60,0.28)';
      c.beginPath();
      c.roundRect(4, s * 0.2, s - 8, s * 0.6, s * 0.3);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.85)';
      c.lineWidth = 9;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const [x, way] of [
        [s * 0.14, -1],
        [s * 0.86, 1],
      ]) {
        c.beginPath();
        c.moveTo(x - way * 10, s * 0.34);
        c.lineTo(x + way * 10, s * 0.5);
        c.lineTo(x - way * 10, s * 0.66);
        c.stroke();
      }
    }),
  );
  const paintOn = own(
    new THREE.MeshBasicMaterial({
      map: groove,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const strip = mesh(
    still,
    new THREE.PlaneGeometry(long, o.radius * 1.3),
    paintOn,
    (o.from[0] + o.to[0]) / 2,
    o.from[1] + 0.006,
    (o.from[2] + o.to[2]) / 2,
  );
  strip.rotation.set(-Math.PI / 2, 0, Math.atan2(-dz, dx));
  return { still, moving, solid: [] };
}

/** The field: a soft violet pool with rings drawing in and a dashed rim, shown only on the green. */
const FIELD_VERTEX = `#include <fog_pars_vertex>
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const FIELD_FRAGMENT = `#include <fog_pars_fragment>
  uniform sampler2D green;
  uniform float time;
  uniform float power;
  uniform vec3 glow;
  uniform vec3 line;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0 || texture2D(green, vUv).r < 0.5) discard;
    float pool = mix(0.75, 0.34, smoothstep(0.0, 0.55, d)) * (1.0 - smoothstep(0.55, 1.0, d));
    pool *= 0.28 + 0.72 * power;
    float rings = 0.0;
    for (int i = 0; i < 3; i++) {
      float k = fract(time * 0.55 + float(i) / 3.0);
      float r = 1.0 - k * 0.86;
      float ring = 1.0 - smoothstep(0.012, 0.012 + 0.03 * r, abs(d - r * 0.965));
      rings = max(rings, ring * sin(k * 3.14159) * 0.7);
    }
    float rim = (1.0 - smoothstep(0.008, 0.02, abs(d - 0.975))) * step(0.42, fract(atan(p.y, p.x) * 5.0)) * 0.55;
    float white = max(rings * power, rim);
    gl_FragColor = vec4(mix(glow, line, white), max(pool, white));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export function buildMagnet(o: Of<'magnet'>, _theme: Theme, own: Own, onGreen: (x: number, z: number) => boolean): Machine {
  const { mesh, rbox, paint } = bench(own);
  const still = new THREE.Group();
  still.position.set(...o.pos);
  // Where there is green under the field, so it never hangs out over the rails.
  const cover = own(
    canvasTexture(
      96,
      (c, s) => {
        c.fillStyle = '#000000';
        c.fillRect(0, 0, s, s);
        c.fillStyle = '#ffffff';
        for (let py = 0; py < s; py++)
          for (let px = 0; px < s; px++) {
            const x = o.pos[0] + ((px + 0.5) / s - 0.5) * o.radius * 2;
            const z = o.pos[2] + ((py + 0.5) / s - 0.5) * o.radius * 2;
            if (onGreen(x, z)) c.fillRect(px, py, 1, 1);
          }
      },
      false,
    ),
  );
  const field = own(
    new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        green: { value: cover },
        time: { value: 0 },
        power: { value: 1 },
        glow: { value: new THREE.Color('#9650ff') },
        line: { value: new THREE.Color('#eee0ff') },
      },
      vertexShader: FIELD_VERTEX,
      fragmentShader: FIELD_FRAGMENT,
      fog: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const pool = mesh(still, new THREE.PlaneGeometry(o.radius * 2, o.radius * 2), field, 0, 0.008, 0);
  pool.rotation.x = -Math.PI / 2;
  pool.castShadow = false;
  const steel = own(new THREE.MeshStandardMaterial({ color: '#d7dcec', metalness: 0.8, roughness: 0.28 }));
  mesh(still, new THREE.CylinderGeometry(0.2, 0.22, 0.016, 32), steel, 0, 0.008, 0).castShadow = false;

  // The horseshoe hangs over the middle, well clear of the ball.
  const shoe = new THREE.Group();
  shoe.position.y = 1.35;
  still.add(shoe);
  const red = paint('#ff3d55', { emissive: '#ff1f3d', emissiveIntensity: 0.25 });
  mesh(shoe, new THREE.TorusGeometry(0.22, 0.085, 14, 30, Math.PI), red);
  for (const x of [-0.22, 0.22]) {
    mesh(shoe, new THREE.CylinderGeometry(0.085, 0.085, 0.2, 18), red, x, -0.1, 0);
    mesh(shoe, rbox(0.18, 0.11, 0.18, 0.025), steel, x, -0.255, 0);
  }

  const update = (t: number): void => {
    const on = magnetOn(o, t);
    field.uniforms.time.value = t;
    field.uniforms.power.value = on ? 1 : 0;
    red.emissiveIntensity = on ? 0.45 : 0.05;
    shoe.position.y = 1.35 + Math.sin(t * 2.2) * 0.05;
    shoe.rotation.y = t * 0.7;
  };
  return { still, update, solid: [] };
}
