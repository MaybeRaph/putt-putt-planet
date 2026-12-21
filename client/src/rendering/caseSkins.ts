import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { canvasTexture } from './materials';

/**
 * The ball skins. Their paint, relief, polish and light are baked by scripts/art/case_skins.py (the
 * Lagoon and Temple Cases) and ball_skins.py (the shop and the other Cases); this puts them on a
 * ball and adds what moves: tentacles that sway, clouds that drift, an eye that looks round and a
 * dragon.
 */

const R = 0.16;
const files = import.meta.glob<string>('../assets/skins/*.{webp,glb}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const url = (name: string): string | undefined => files[`../assets/skins/${name}`];

interface Look {
  /** The baked pictures' name, where it isn't the item's. */
  art?: string;
  /** How strongly its relief catches the light, and how far it really stands out. */
  relief?: number;
  stand?: number;
  coat?: number;
  /** Mother-of-pearl colours that change with the angle. */
  sheen?: number;
  glow?: number;
  /** Turns a second its picture drifts round the ball; how far its lower half sways. */
  drift?: number;
  sway?: number;
  extra?: (ghost: boolean) => SkinExtra;
}

/** Something solid that rolls with the ball. */
export interface SkinExtra {
  group: THREE.Group;
  update(dt: number): void;
  dispose(): void;
}

/** By item name: ball.melon is melon. */
const LOOKS: Partial<Record<string, Look>> = {
  beach: { coat: 0.8 },
  dotty: { coat: 0.4 },
  melon: { coat: 0.35 },
  eight: { coat: 1, stand: 0.6 },
  half: { coat: 0.6 },
  galaxy: { coat: 1, stand: 0, glow: 0.9, drift: 0.006 },
  rainbow: { coat: 0.8 },
  swirl: { coat: 1 },
  gold: { relief: 1.05, coat: 0.3 },
  frost: { coat: 0.8, sheen: 0.25 },
  clover: { coat: 0.15 },
  ladybug: { coat: 1 },
  sunflower: { coat: 0.1 },
  honeycomb: { coat: 0.8, glow: 0.45 },
  gaia: { coat: 0.2, glow: 1 },
  gumdrop: { coat: 0.4, sheen: 0.2 },
  licorice: { coat: 0.7 },
  jawbreaker: { coat: 0.8 },
  sprinklebomb: { coat: 0.6, glow: 0.7 },
  caramel: { coat: 1 },
  sugarnova: { coat: 1, sheen: 0.7, glow: 1 },
  snowball: {},
  glacier: { coat: 0.8 },
  icicle: { coat: 0.8 },
  aurora: { coat: 0.8, glow: 1 },
  diamonddust: { coat: 1, sheen: 1, glow: 0.8 },
  absolutezero: { coat: 1, sheen: 0.4, glow: 1 },
  brass: { relief: 1.05, coat: 0.2 },
  rivet: { coat: 0.1 },
  cogwork: { relief: 1.05 },
  circuit: { coat: 0.5, glow: 1 },
  chronos: { coat: 0.4, glow: 1 },
  moonrock: {},
  redplanet: {},
  ringworld: { coat: 0.3 },
  nebula: { coat: 1, stand: 0, glow: 0.9, drift: 0.005 },
  eventhorizon: { coat: 0.6, glow: 1 },
  mochi: { coat: 0.1 },
  temari: { coat: 0.15 },
  koi: { coat: 0.9, sheen: 0.35 },
  lantern: { glow: 0.95 },
  kintsugi: { coat: 1 },
  hanami: { coat: 0.2, glow: 0.8 },
  coconut: { relief: 1.1 },
  starfish: { relief: 1, coat: 0.15 },
  reef: { relief: 1, coat: 0.5 },
  jellyfish: { coat: 1, glow: 1.15, sway: 0.013, stand: 0.6 },
  pearl: { coat: 1, sheen: 1, stand: 0 },
  leviathan: { relief: 1, coat: 0.45, sheen: 0.35, glow: 1, extra: () => new LeviathanEye() },
  jade: { coat: 1, stand: 0 },
  mosaic: { relief: 1, coat: 0.25, stand: 0.6 },
  mandala: { coat: 0.6, stand: 0.6 },
  sunstone: { relief: 1.1, glow: 1 },
  bronze: { relief: 1.05, coat: 0.1 },
  skydragon: {
    art: 'sky',
    coat: 0.8,
    drift: -0.012,
    glow: 0.7,
    stand: 0,
    extra: (ghost) => new Dragon(ghost),
  },
};

/** Whether an item's paint is baked. */
export const isBakedSkin = (id: string): boolean => id.startsWith('ball.') && id.slice(5) in LOOKS;

/** The picture of a skin for the menus, if it was baked (balls and putters). */
export const skinThumb = (id: string): string | undefined => url(`${id.split('.')[1]}.thumb.webp`);

const loader = new THREE.TextureLoader();
const textures = new Map<string, Promise<THREE.Texture | null>>();
function picture(file: string, srgb: boolean): Promise<THREE.Texture | null> {
  let t = textures.get(file);
  if (!t) {
    const at = url(file);
    t = at
      ? loader.loadAsync(at).then(
          (tex) => {
            if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = THREE.RepeatWrapping;
            tex.anisotropy = 8;
            return tex;
          },
          () => null,
        )
      : Promise.resolve(null);
    textures.set(file, t);
  }
  return t;
}

/** Heights are baked from -0.06 to 0.14 of the ball's radius. */
const LOW = -0.06 * R;
const SPAN = 0.2 * R;

export class CaseSkin {
  readonly mat: THREE.MeshPhysicalMaterial;
  readonly geometry = new THREE.SphereGeometry(R, 96, 64);
  readonly extra: SkinExtra | null;
  private readonly time = { value: 0 };
  private readonly look: Look;
  private gone = false;

  constructor(id: string, color: string, ghost: boolean) {
    const name = id.slice(5);
    const look = (this.look = LOOKS[name]!);
    this.mat = new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.5,
      clearcoat: look.coat ?? 0,
      clearcoatRoughness: 0.12,
      iridescence: look.sheen ?? 0,
      iridescenceIOR: 1.6,
      iridescenceThicknessRange: [240, 520],
      emissiveIntensity: look.glow ?? 0,
      transparent: ghost,
      opacity: ghost ? 0.5 : 1,
    });
    this.extra = look.extra?.(ghost) ?? null;
    const art = look.art ?? name;
    const all = [
      picture(`${art}.color.webp`, true),
      picture(`${art}.relief.webp`, false),
      picture(`${art}.surf.webp`, false),
      picture(`${art}.glow.webp`, true),
    ];
    void Promise.all(all).then(([map, relief, surf, glow]) => {
      if (this.gone || !map || !relief || !surf) return;
      this.dress(map, relief, surf, glow);
    });
  }

  private dress(
    map: THREE.Texture,
    relief: THREE.Texture,
    surf: THREE.Texture,
    glow: THREE.Texture | null,
  ): void {
    const { mat, look } = this;
    mat.color.set(0xffffff);
    mat.map = map;
    mat.roughnessMap = mat.metalnessMap = surf;
    mat.roughness = mat.metalness = 1;
    const stand = look.stand ?? 1;
    if (stand) {
      mat.displacementMap = surf;
      mat.displacementScale = SPAN * stand;
      mat.displacementBias = LOW * stand;
    }
    if (glow) {
      mat.emissiveMap = glow;
      mat.emissive.set(0xffffff);
    }
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uRelief: { value: relief },
        uSkin: { value: new THREE.Vector3(look.relief ?? 1, look.drift ?? 0, look.sway ?? 0) },
        uTime: this.time,
      });
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'void main() {',
          `uniform sampler2D uRelief;
          uniform vec3 uSkin;
          uniform float uTime;
          uniform mat3 normalMatrix;
          vec2 skinUv;
          void main() {
            skinUv = vMapUv;
            skinUv.x += uTime * uSkin.y
              + sin(vMapUv.y * 34.0 + uTime * 1.7) * uSkin.z * smoothstep(0.62, 0.25, vMapUv.y);`,
        )
        .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, skinUv);')
        .replace(
          '#include <normal_fragment_maps>',
          // The way round the ball and the way up it, at this spot.
          `float skA = 6.2831853 * vMapUv.x, skB = 3.1415927 * (1.0 - vMapUv.y);
          vec3 skE = vec3(sin(skA), 0.0, cos(skA));
          vec3 skN = vec3(cos(skA) * cos(skB), sin(skB), -sin(skA) * cos(skB));
          vec2 skS = 3.0 * uSkin.x * (vec2(
            texture2D(uRelief, vec2(skinUv.x, 0.5 + 0.5 * clamp(skinUv.y, 0.002, 0.998))).r,
            texture2D(uRelief, vec2(skinUv.x, 0.5 * clamp(skinUv.y, 0.002, 0.998))).r) - 0.5);
          normal = normalize(normal + normalize(normalMatrix * skE) * skS.x + normalize(normalMatrix * skN) * skS.y);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#ifdef USE_EMISSIVEMAP
            totalEmissiveRadiance *= texture2D(emissiveMap, skinUv).rgb;
          #endif
          // The same bright edge as every other ball has, turned away from the camera.
          float rim = pow(1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition))), 3.0);
          totalEmissiveRadiance += (diffuseColor.rgb * 0.4 + 0.06) * rim;
          totalEmissiveRadiance += diffuseColor.rgb * 0.1;`,
        );
    };
    mat.customProgramCacheKey = () => 'case-skin';
    mat.needsUpdate = true;
  }

  update(dt: number): void {
    this.time.value += dt;
    this.extra?.update(dt);
  }

  dispose(): void {
    this.gone = true;
    this.geometry.dispose();
    this.extra?.dispose();
  }
}

// ---------- the Leviathan's eye ----------
let iris: THREE.Texture | null = null;
/** Painted round the eye: across is the way round, down is the way out from the middle. */
function irisTexture(): THREE.Texture {
  iris ??= canvasTexture(512, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const streak = Array.from({ length: s }, rnd);
    const soft = streak.map((_, i) => (streak[i] + streak[(i + 1) % s] + streak[(i + s - 1) % s]) / 3);
    const lerp = THREE.MathUtils.lerp;
    const ss = THREE.MathUtils.smoothstep;
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const a = (x / s) * Math.PI * 2,
          r = y / s;
        // A tall slit, wider when it stares.
        const slit = (0.075 * 0.4) / Math.hypot(0.4 * Math.cos(a), 0.075 * Math.sin(a));
        const fibre = soft[(x * 3) % s] * 0.6 + soft[(x * 7 + 90) % s] * 0.4;
        const k = ss(r, 0.05, 0.6);
        let c = [lerp(255, 226, k), lerp(238, 120, k), lerp(110, 12, k)];
        const f = 0.62 + 0.62 * fibre;
        c = c.map((v) => v * f);
        const ring = ss(r, 0.6, 0.7);
        c = [lerp(c[0], 60, ring), lerp(c[1], 22, ring), lerp(c[2], 6, ring)];
        const white = ss(r, 0.74, 0.86);
        c = [lerp(c[0], 24, white), lerp(c[1], 52, white), lerp(c[2], 48, white)];
        const dark = 1 - ss(r, slit * 0.86, slit * 1.08);
        const i = (y * s + x) * 4;
        for (let n = 0; n < 3; n++) img.data[i + n] = lerp(c[n], n === 2 ? 14 : 6, dark);
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  });
  return iris;
}

/** Where the baked socket is (EYE in case_skins.py). */
const EYE = new THREE.Vector3(0, 0.42, 0.91).normalize();
const EYE_R = 0.365 * R;

class LeviathanEye implements SkinExtra {
  readonly group = new THREE.Group();
  private readonly ball: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly lids: THREE.Mesh[] = [];
  private readonly lidMat = new THREE.MeshStandardMaterial({
    color: '#0d6f66',
    roughness: 0.38,
    metalness: 0.3,
  });
  private t = Math.random() * 5;
  private blink = 2.5;
  private look = 0;
  private readonly want = new THREE.Vector2();
  private readonly gaze = new THREE.Vector2();

  constructor() {
    this.group.position.copy(EYE).multiplyScalar(R * 0.765);
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), EYE);
    const map = irisTexture();
    // Its pole looks out of the socket; only the front of it is ever seen.
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(EYE_R, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(Math.PI / 2),
      new THREE.MeshPhysicalMaterial({
        map,
        roughness: 0.25,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        emissive: '#ffffff',
        emissiveMap: map,
        emissiveIntensity: 0.55,
      }),
    );
    // The picture runs from the middle outwards: v is 1 at the pole.
    const uv = this.ball.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (1 - uv.getY(i)) * 1.15);
    this.group.add(this.ball);
    for (const side of [1, -1]) {
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(EYE_R * 1.07, 32, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        this.lidMat,
      );
      lid.userData.side = side;
      lid.castShadow = true;
      this.lids.push(lid);
      this.group.add(lid);
    }
    this.update(0);
  }

  update(dt: number): void {
    this.t += dt;
    if ((this.blink -= dt) < -0.75) this.blink = 3 + Math.random() * 4;
    if ((this.look -= dt) < 0) {
      this.look = 1.4 + Math.random() * 2.6;
      this.want.set((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.4);
    }
    this.gaze.lerp(this.want, 1 - Math.exp(-dt * 3.2));
    this.ball.rotation.set(-this.gaze.y, this.gaze.x, 0);
    // Slow lids: down in a third of a second, a moment shut, and up again.
    const b = -this.blink;
    const shut =
      b < 0 ? 0 : THREE.MathUtils.smoothstep(b, 0, 0.3) * (1 - THREE.MathUtils.smoothstep(b, 0.4, 0.75));
    const open = 0.98 + Math.sin(this.t * 0.9) * 0.05;
    for (const lid of this.lids) {
      const side = lid.userData.side as number;
      const lift = (side > 0 ? open : open + 0.12) * (1 - shut) + 0.02 * shut;
      lid.rotation.x = side > 0 ? -lift : Math.PI + lift;
    }
  }

  dispose(): void {
    this.ball.geometry.dispose();
    this.ball.material.dispose();
    this.lidMat.dispose();
    for (const lid of this.lids) lid.geometry.dispose();
  }
}

// ---------- the Sky Dragon's dragon ----------
let dragonModel: Promise<Map<string, THREE.Mesh> | null> | null = null;
function loadDragon(): Promise<Map<string, THREE.Mesh> | null> {
  const at = url('dragon.glb');
  dragonModel ??= at
    ? new GLTFLoader().loadAsync(at).then(
        (g) => {
          const parts = new Map<string, THREE.Mesh>();
          g.scene.traverse((o) => {
            if (o instanceof THREE.Mesh) parts.set(o.name, o);
          });
          return parts;
        },
        () => null,
      )
    : Promise.resolve(null);
  return dragonModel;
}

class Dragon implements SkinExtra {
  readonly group = new THREE.Group();
  private readonly mats: THREE.Material[];
  private gone = false;

  constructor(ghost: boolean) {
    const see = { transparent: ghost, opacity: ghost ? 0.5 : 1, vertexColors: true };
    const skin = new THREE.MeshPhysicalMaterial({
      ...see,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
    });
    const light = new THREE.MeshBasicMaterial({ ...see, color: new THREE.Color(1.35, 1.35, 1.35) });
    this.mats = [skin, light];
    this.group.scale.setScalar(R);
    void loadDragon().then((parts) => {
      if (!parts || this.gone) return;
      for (const [name, part] of parts) {
        const m = new THREE.Mesh(part.geometry, name === 'glow' ? light : skin);
        m.scale.copy(part.scale);
        m.castShadow = !ghost && name !== 'glow';
        m.receiveShadow = !ghost;
        m.layers.mask = this.group.layers.mask;
        this.group.add(m);
      }
    });
  }

  /** It glides on round the ball, against the clouds. */
  update(dt: number): void {
    this.group.rotation.y += dt * 0.22;
  }

  dispose(): void {
    this.gone = true;
    for (const m of this.mats) m.dispose();
  }
}
