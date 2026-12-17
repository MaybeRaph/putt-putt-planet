import * as THREE from 'three';
import {
  SABER_COLORS,
  saberBlade,
  saberColor,
  saberFinish,
  saberHilt,
  type Loadout,
  type SaberFinish,
} from '@ppp/shared';
import { canvasTexture, toon } from './materials';

/**
 * Star Saber built from parts: hilt, blade layout, metal finish and blade colour.
 * Same frame as the other putters: the blade points down at the ball with its tip
 * just above Y=0, the hilt sits above it, all on the axis x=0, z=AZ.
 */
const AZ = -0.051;
const MOUTH = 0.745;
const TIP = 0.012;

type Part = 'metal' | 'accent' | 'grip' | 'dark' | 'leather' | 'glow';
type Mats = Record<Part, THREE.Material>;

const FINISHES: Record<SaberFinish, { metal: string; accent: string; grip: string; m: number; r: number }> = {
  Silver: { metal: '#c9d3df', accent: '#e2ab52', grip: '#262537', m: 0.78, r: 0.2 },
  Gold: { metal: '#e3b04b', accent: '#f1ece2', grip: '#3b2117', m: 0.82, r: 0.18 },
  Black: { metal: '#2f313b', accent: '#c9d3df', grip: '#121319', m: 0.6, r: 0.28 },
  Copper: { metal: '#c47a4b', accent: '#3a3d48', grip: '#2b1d17', m: 0.75, r: 0.24 },
};

// Small procedural surfaces: brushed metal, grainy rubber and pebbled leather.
// Kept light (multiplying near-white) so the finish colour still reads.
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const surfaces = new Map<string, THREE.CanvasTexture>();
function surface(kind: 'metal' | 'rubber' | 'leather') {
  let t = surfaces.get(kind);
  if (t) return t;
  const rnd = seeded(kind === 'metal' ? 7 : kind === 'rubber' ? 19 : 31);
  t = canvasTexture(256, (ctx, n) => {
    const img = ctx.createImageData(n, n);
    const px = (x: number, y: number, v: number) => {
      const o = (((y + n) % n) * n + ((x + n) % n)) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.max(0, Math.min(255, v));
      img.data[o + 3] = 255;
    };
    if (kind === 'metal') {
      // Fine lathe lines around the hilt, with a little speckle.
      const rows = Array.from({ length: n }, () => rnd());
      for (let y = 0; y < n; y++) {
        const line = 222 + 22 * rows[y] + 10 * rows[(y + 1) % n];
        for (let x = 0; x < n; x++) px(x, y, line + (rnd() - 0.5) * 12);
      }
    } else if (kind === 'rubber') {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) px(x, y, 226 + (rnd() - 0.5) * 34);
      for (let i = 0; i < 900; i++) px(Math.floor(rnd() * n), Math.floor(rnd() * n), 170);
    } else {
      // Pebbled grain: cells that are light in the middle and dark at the seams.
      const pts = Array.from({ length: 170 }, () => [rnd() * n, rnd() * n]);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          let a = 1e9,
            b = 1e9;
          for (const [qx, qy] of pts) {
            const dx = Math.min(Math.abs(x - qx), n - Math.abs(x - qx));
            const dy = Math.min(Math.abs(y - qy), n - Math.abs(y - qy));
            const d = dx * dx + dy * dy;
            if (d < a) [a, b] = [d, a];
            else if (d < b) b = d;
          }
          const seam = Math.sqrt(b) - Math.sqrt(a);
          px(x, y, 178 + 72 * Math.min(1, seam / 4) + (rnd() - 0.5) * 14);
        }
    }
    ctx.putImageData(img, 0, 0);
  });
  t.repeat.set(kind === 'metal' ? 1 : 3, kind === 'metal' ? 0.3 : 3);
  surfaces.set(kind, t);
  return t;
}

const finishes = new Map<string, THREE.MeshStandardMaterial>();
function textured(kind: 'metal' | 'rubber' | 'leather', color: string, metalness: number, roughness: number) {
  const key = kind + color + metalness + roughness;
  let m = finishes.get(key);
  if (!m) {
    const map = surface(kind);
    m = new THREE.MeshStandardMaterial({
      color,
      map,
      roughnessMap: map,
      bumpMap: map,
      bumpScale: kind === 'leather' ? 0.0011 : kind === 'rubber' ? 0.0005 : 0.00025,
      metalness,
      // The roughness map is mostly bright, so this is close to the final roughness.
      roughness: roughness * 1.08,
    });
    finishes.set(key, m);
  }
  return m;
}

const geos = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) geos.set(key, (g = make()));
  return g;
}

/** A solid turned band from y0 to y1 with softly bevelled edges. */
function band(y0: number, y1: number, r0: number, r1 = r0, b = 0.0025) {
  return cached(`band${y0},${y1},${r0},${r1},${b}`, () => {
    const pts = [
      [0.0001, y0],
      [r0 - b, y0],
      [r0, y0 + b],
      [r1, y1 - b],
      [r1 - b, y1],
      [0.0001, y1],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, 40);
    // Texture by real size (one tile per 12.5 cm) so short and long bands match.
    const uv = g.getAttribute('uv'),
      pos = g.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, pos.getY(i) * 8);
    return g;
  });
}

function box(w: number, h: number, d: number) {
  return cached(`box${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
}

function put(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Radial copies of a small part around the hilt axis. */
function around(parent: THREE.Object3D, n: number, r: number, y: number, g: THREE.BufferGeometry, m: THREE.Material, tilt = 0, phase = 0) {
  for (let i = 0; i < n; i++) {
    const a = phase + (i / n) * Math.PI * 2;
    const mesh = put(parent, g, m, Math.sin(a) * r, y, Math.cos(a) * r);
    mesh.rotation.set(0, a, 0);
    mesh.rotateX(tilt);
  }
}

interface Hilt {
  group: THREE.Group;
  /** Where a second blade leaves the top, local +Y pointing out. */
  top: THREE.Object3D;
  /** Shroud radius at the mouth, for the cross-guard vents. */
  guardR: number;
  /** Blade thickness that suits this emitter. */
  bladeR?: number;
}

function anchor(parent: THREE.Object3D, y: number) {
  const a = new THREE.Object3D();
  a.position.y = y;
  parent.add(a);
  return a;
}

function ranger(k: Mats): Hilt {
  const g = new THREE.Group();
  put(g, band(0.737, 0.747, 0.037), k.dark);
  put(g, band(0.745, 0.8, 0.051, 0.046), k.metal);
  put(g, band(0.79, 0.796, 0.0478), k.glow);
  put(g, band(0.8, 0.812, 0.049), k.accent);
  put(g, band(0.812, 0.845, 0.041), k.metal);
  put(g, band(0.845, 1.02, 0.039), k.metal);
  for (let i = 0; i < 7; i++) put(g, band(0.853 + i * 0.0235, 0.865 + i * 0.0235, 0.045), k.grip);
  put(g, band(1.02, 1.034, 0.047), k.accent);
  put(g, band(1.034, 1.098, 0.043, 0.046), k.metal);
  put(g, band(1.062, 1.071, 0.0485), k.accent);
  put(g, band(1.098, 1.122, 0.046, 0.026), k.metal);
  // Activation switch on the side.
  put(g, box(0.012, 0.04, 0.022), k.accent, 0.044, 0.828);
  put(g, box(0.006, 0.012, 0.012), k.glow, 0.051, 0.834);
  return { group: g, top: anchor(g, 1.122), guardR: 0.05 };
}

function duelist(k: Mats): Hilt {
  const g = new THREE.Group();
  put(g, band(0.737, 0.747, 0.033), k.dark);
  put(g, band(0.745, 0.79, 0.044, 0.037), k.metal);
  put(g, band(0.785, 0.789, 0.0395), k.glow);
  put(g, band(0.79, 0.797, 0.056, 0.056, 0.002), k.accent);
  put(g, band(0.797, 0.842, 0.036), k.metal);
  // The grip and pommel bend away, like a duelling hilt.
  const bent = new THREE.Group();
  bent.position.y = 0.84;
  bent.rotation.z = 0.2;
  g.add(bent);
  put(bent, band(0, 0.17, 0.035), k.metal);
  for (let i = 0; i < 6; i++) put(bent, band(0.012 + i * 0.026, 0.028 + i * 0.026, 0.039), k.grip);
  put(bent, band(0.17, 0.181, 0.041), k.accent);
  put(bent, band(0.181, 0.25, 0.037, 0.031), k.metal);
  put(bent, band(0.25, 0.276, 0.031, 0.011), k.accent);
  return { group: g, top: anchor(bent, 0.276), guardR: 0.046, bladeR: 0.04 };
}

function relic(k: Mats): Hilt {
  const g = new THREE.Group();
  put(g, band(0.737, 0.747, 0.035), k.dark);
  put(g, band(0.745, 0.792, 0.047, 0.043), k.accent);
  // Four claws reaching past the mouth.
  around(g, 4, 0.046, 0.752, box(0.012, 0.064, 0.012), k.metal, -0.28, Math.PI / 4);
  put(g, band(0.792, 0.806, 0.047), k.metal);
  put(g, band(0.806, 1.0, 0.0375), k.leather);
  for (let i = 0; i < 10; i++) {
    const ring = put(g, band(-0.005, 0.005, 0.0412, 0.0412, 0.003), k.leather, 0, 0.818 + i * 0.0192);
    ring.rotation.z = 0.16;
    ring.rotation.x = 0.05;
  }
  put(g, band(1.0, 1.015, 0.046), k.metal);
  // Caged crystal pommel.
  around(g, 4, 0.032, 1.045, box(0.009, 0.062, 0.009), k.metal);
  put(g, cached('crystal', () => new THREE.IcosahedronGeometry(0.026, 1)), k.glow, 0, 1.045);
  put(g, band(1.074, 1.1, 0.045, 0.018), k.accent);
  return { group: g, top: anchor(g, 1.1), guardR: 0.048, bladeR: 0.042 };
}

function heavy(k: Mats): Hilt {
  const g = new THREE.Group();
  put(g, band(0.735, 0.747, 0.045), k.dark);
  put(g, band(0.745, 0.815, 0.064, 0.058), k.metal);
  around(g, 8, 0.059, 0.783, box(0.01, 0.046, 0.012), k.dark, 0, Math.PI / 8);
  put(g, band(0.815, 0.83, 0.061), k.accent);
  put(g, band(0.83, 1.0, 0.05), k.metal);
  for (let i = 0; i < 4; i++) put(g, band(0.84 + i * 0.041, 0.866 + i * 0.041, 0.056, 0.056, 0.004), k.grip);
  put(g, box(0.014, 0.11, 0.032), k.accent, 0.052, 0.915);
  put(g, box(0.006, 0.012, 0.014), k.glow, 0.06, 0.89);
  put(g, box(0.006, 0.012, 0.014), k.glow, 0.06, 0.94);
  put(g, band(1.0, 1.016, 0.059), k.accent);
  put(g, band(1.016, 1.085, 0.056, 0.061), k.metal);
  around(g, 6, 0.06, 1.05, cached('bolt', () => new THREE.SphereGeometry(0.0065, 10, 8)), k.accent);
  put(g, band(1.085, 1.112, 0.061, 0.038), k.metal);
  return { group: g, top: anchor(g, 1.112), guardR: 0.062 };
}

function original(k: Mats, parts: (slot: 'body' | 'steel' | 'rubber') => THREE.BufferGeometry): Hilt {
  const g = new THREE.Group();
  const baked = new THREE.Group();
  baked.position.z = -AZ; // the baked parts already sit on the axis
  g.add(baked);
  put(baked, parts('body'), k.metal);
  put(baked, parts('steel'), k.accent);
  put(baked, parts('rubber'), k.grip);
  return { group: g, top: anchor(g, 1.129), guardR: 0.055 };
}

function bladeGeo(r: number, len: number) {
  return cached(`blade${r},${len}`, () => {
    const pts: THREE.Vector2[] = [new THREE.Vector2(0.0001, 0), new THREE.Vector2(r, 0)];
    pts.push(new THREE.Vector2(r, len - r));
    for (let i = 1; i <= 5; i++) {
      const a = (i / 5) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.cos(a) * r, len - r + Math.sin(a) * r));
    }
    pts[pts.length - 1].x = 0.0001;
    return new THREE.LatheGeometry(pts, 24);
  });
}

// A soft camera-facing glow also visible in the Locker without bloom.
const halos = new Map<string, THREE.ShaderMaterial>();
function halo(tint: string, len: number) {
  const key = tint + len;
  let mat = halos.get(key);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(tint) }, halfLen: { value: len / 2 }, flick: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      vertexShader: `
        varying vec2 coord;
        void main(){
          coord = position.xy;
          vec3 axis = modelViewMatrix[1].xyz;
          vec3 side = vec3(axis.y,-axis.x,0.);
          side *= length(axis) / max(length(side), .001);
          vec3 p = modelViewMatrix[3].xyz + position.y * axis + position.x * side;
          p.z += .05 * length(axis);
          gl_Position = projectionMatrix * vec4(p,1.);
        }`,
      fragmentShader: `
        varying vec2 coord;
        uniform vec3 tint;
        uniform float halfLen;
        uniform float flick;
        void main(){
          float d=length(vec2(coord.x,max(abs(coord.y)-halfLen+.04,0.)));
          float alpha=1.-smoothstep(.025,.155,d);
          vec3 col=mix(vec3(1.),tint,smoothstep(.005,.039,d));
          gl_FragColor=vec4(col,alpha*alpha*.86*flick);
          #include <colorspace_fragment>
        }`,
    });
    halos.set(key, mat);
  }
  return mat;
}

const rims = new Map<string, THREE.ShaderMaterial>();
function rim(tint: string) {
  let mat = rims.get(tint);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(tint).multiplyScalar(1.5) } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec3 n; varying vec3 v;
        void main(){
          vec4 p = modelViewMatrix * vec4(position,1.);
          n = normalize(normalMatrix * normal); v = normalize(-p.xyz);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        varying vec3 n; varying vec3 v;
        uniform vec3 tint;
        void main(){
          float edge = 1. - abs(dot(normalize(n), normalize(v)));
          gl_FragColor = vec4(tint, smoothstep(.0,.55,edge));
          #include <colorspace_fragment>
        }`,
    });
    rims.set(tint, mat);
  }
  return mat;
}

/** One blade leaving its parent along local +Y. */
function blade(tint: string, len: number, r: number) {
  const g = new THREE.Group();
  // Like the original saber: a thick white-hot core with the colour burning at its edges.
  const core = toon(new THREE.Color('#ffffff').lerp(new THREE.Color(tint), 0.22), { emissive: 1.8, roughness: 0.35 });
  g.add(new THREE.Mesh(bladeGeo(r * 0.92, len), core));
  g.add(new THREE.Mesh(bladeGeo(r, len + r * 0.15), rim(tint)));
  const h = new THREE.Mesh(
    cached(`halo${len}`, () => new THREE.PlaneGeometry(0.32, len + 0.3)),
    halo(tint, len),
  );
  h.position.y = len / 2;
  h.renderOrder = 2;
  // A gentle hum in the glow.
  h.onBeforeRender = () => {
    const t = performance.now() / 1000;
    (h.material as THREE.ShaderMaterial).uniforms.flick.value =
      0.93 + 0.04 * Math.sin(t * 23) + 0.03 * Math.sin(t * 37.3);
  };
  g.add(h);
  return g;
}

export function buildSaber(
  l: Partial<Pick<Loadout, 'saberColor' | 'saberHilt' | 'saberBlade' | 'saberFinish'>>,
  bakedPart: (slot: 'body' | 'steel' | 'rubber') => THREE.BufferGeometry,
) {
  const tint = SABER_COLORS[saberColor(l.saberColor)];
  const f = FINISHES[saberFinish(l.saberFinish)];
  const k: Mats = {
    metal: textured('metal', f.metal, f.m, f.r),
    accent: textured('metal', f.accent, 0.7, 0.24),
    grip: textured('rubber', f.grip, 0, 0.78),
    dark: toon('#0d0e13', { roughness: 0.5, metalness: 0.4 }),
    leather: textured('leather', '#7a4a2e', 0, 0.72),
    glow: toon(tint, { emissive: 1.8, roughness: 0.3 }),
  };
  const kind = saberHilt(l.saberHilt);
  const hilt =
    kind === 'Duelist' ? duelist(k)
    : kind === 'Relic' ? relic(k)
    : kind === 'Heavy' ? heavy(k)
    : kind === 'Original'
      ? original(
          {
            ...k,
            metal: toon(f.metal, { metalness: f.m, roughness: f.r }),
            accent: toon(f.accent, { metalness: 0.7, roughness: 0.24 }),
            grip: toon(f.grip, { roughness: 0.62 }),
          },
          bakedPart,
        )
    : ranger(k);
  const root = new THREE.Group();
  root.position.z = AZ;
  root.add(hilt.group);

  const main = blade(tint, MOUTH - TIP, hilt.bladeR ?? 0.047);
  main.position.y = MOUTH;
  main.rotation.z = Math.PI;
  hilt.group.add(main);

  const layout = saberBlade(l.saberBlade);
  if (layout === 'Twin') {
    const top = blade(tint, 0.6, hilt.bladeR ?? 0.047);
    hilt.top.add(top);
  }
  if (layout === 'Guard') {
    for (const side of [1, -1]) {
      const vent = put(hilt.group, cached('vent', () => new THREE.CylinderGeometry(0.013, 0.015, 0.03, 16)), k.metal, side * (hilt.guardR + 0.008), 0.772);
      vent.rotation.z = Math.PI / 2;
      const q = blade(tint, 0.12, 0.026);
      q.position.set(side * (hilt.guardR + 0.02), 0.772, 0);
      q.rotation.z = -side * Math.PI / 2;
      hilt.group.add(q);
    }
  }
  const group = new THREE.Group();
  group.add(root);
  return group;
}
