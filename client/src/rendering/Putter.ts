import * as THREE from 'three';
import { COSMETIC_BY_ID, SABER_COLORS, saberColor } from '@ppp/shared';
import models from './putters.json';
import { canvasTexture, toon } from './materials';

type Model = keyof typeof models;
type Slot = keyof typeof models.blade;
const special = new Map<string, Model>([
  ['putter.saber', 'saber'],
  ['putter.wood', 'wood'],
  ['putter.bamboo', 'bamboo'],
  ['putter.lollipop', 'lollipop'],
  ['putter.icepick', 'icepick'],
  ['putter.wrench', 'wrench'],
  ['putter.rocket', 'rocket'],
  ['putter.flamingo', 'flamingo'],
  ['putter.hammer', 'hammer'],
  ['putter.hockey', 'hockey'],
  ['putter.cane', 'cane'],
]);
let wrapper: THREE.MeshStandardMaterial | undefined;
function badge() {
  if (wrapper) return wrapper;
  const map = canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#ffda28';
    ctx.fillRect(0, 0, s, s);
    ctx.translate(s / 2, s / 2);
    ctx.rotate(-0.15);
    ctx.textAlign = 'center';
    ctx.font = 'italic 900 76px "Lilita One",sans-serif';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#fff2a4';
    ctx.fillStyle = '#cf0635';
    for (const [word, y] of [
      ['Putt', -6],
      ['Pop', 55],
    ] as const) {
      ctx.strokeText(word, 0, y);
      ctx.fillText(word, 0, y);
    }
  });
  wrapper = new THREE.MeshStandardMaterial({ map, roughness: 0.35 });
  return wrapper;
}

let forged: THREE.MeshStandardMaterial | undefined;
function wornSteel() {
  if (forged) return forged;
  const map = canvasTexture(512, (ctx, s) => {
    let seed = 29;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const image = ctx.createImageData(s, s);
    const grain = Array.from({ length: s * s }, random);
    const noise = (x: number, y: number, scale: number) => {
      const a = x / scale,
        b = y / scale,
        i = Math.floor(a),
        j = Math.floor(b);
      const at = (u: number, v: number) => grain[(u % (s / scale)) + s * (v % (s / scale))];
      return THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(at(i, j), at(i + 1, j), a - i),
        THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), a - i),
        b - j,
      );
    };
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const age = noise(x, y, 64) * 0.38 + noise(x, y, 16) * 0.31 + noise(x, y, 4) * 0.21 + random() * 0.1;
        const m = THREE.MathUtils.smoothstep(age, 0.49, 0.57);
        const light =
          (random() - 0.5) * 42 + 20 * Math.sin(y * 0.8) * random() - Math.max(0, age - 0.6) * 270;
        const offset = (y * s + x) * 4;
        image.data[offset] = 116 + 7 * m + light;
        image.data[offset + 1] = 122 - 72 * m + light;
        image.data[offset + 2] = 126 - 106 * m + light;
        image.data[offset + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  forged = new THREE.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.0017,
    metalnessMap: map,
    metalness: 0.86,
    roughness: 0.56,
  });
  return forged;
}

let plank: THREE.MeshStandardMaterial | undefined;
function timber() {
  if (plank) return plank;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const map = canvasTexture(512, (ctx, size) => {
    ctx.fillStyle = '#bcaa91';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3400; i++) {
      const x = rnd() * size,
        y = rnd() * size;
      ctx.strokeStyle = rnd() < 0.55 ? 'rgba(70,40,21,.19)' : 'rgba(255,246,216,.25)';
      ctx.lineWidth = 0.3 + rnd() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 4 * rnd() - 2, y + 23, x + 6 * rnd() - 3, y + rnd() * 100);
      ctx.stroke();
    }
  });
  plank = new THREE.MeshStandardMaterial({ map, roughness: 0.87, bumpMap: map, bumpScale: 0.00045 });
  return plank;
}
const cache = new Map<string, THREE.BufferGeometry>();

// One indexed mesh per finish, shared across skins, previews and players.
function geometry(model: Model, slot: Slot) {
  const key = model + slot;
  let g = cache.get(key);
  if (!g) {
    const [data, indices] = (models[model] as Partial<typeof models.blade>)[slot]!;
    const positions = [],
      normals = [];
    for (let i = 0; i < data.length; i += 6) {
      positions.push(data[i] / 100000, data[i + 1] / 100000, data[i + 2] / 100000);
      normals.push(data[i + 3], data[i + 4], data[i + 5]);
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Int8BufferAttribute(normals, 3, true));
    if (model === 'wood' && slot === 'body') {
      const uv = [];
      for (let i = 0; i < positions.length; i += 3)
        uv.push(
          0.5 + 4.6 * (positions[i] + 0.18 * positions[i + 1] - 0.24 * positions[i + 2]),
          positions[i + 1] / 1.15,
        );
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    }
    if ((model === 'lollipop' && slot === 'steel') || model === 'wrench') {
      const uv = [];
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i],
          y = positions[i + 1],
          z = positions[i + 2];
        if (model === 'lollipop') uv.push(0.5 + (z < -0.179 ? -x : x) / 0.229, 0.5 + (y - 0.166) / 0.229);
        else uv.push(0.5 + 2.25 * (x - z * 0.6), 1.85 * y + 0.7 * z);
      }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    }

    g.setIndex(indices);
    cache.set(key, g);
  }
  return g;
}

// A soft camera-facing glow also visible in the Locker without bloom.
const haloGeometry = new THREE.PlaneGeometry(0.32, 0.97);
const halos = new Map<string, THREE.ShaderMaterial>();
function bladeHalo(tint: string) {
  let mat = halos.get(tint);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(tint) } },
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
        void main(){
          float d=length(vec2(coord.x,max(abs(coord.y)-.34,0.)));
          float alpha=1.-smoothstep(.025,.155,d);
          vec3 col=mix(vec3(1.),tint,smoothstep(.005,.039,d));
          gl_FragColor=vec4(col,alpha*alpha*.86);
          #include <colorspace_fragment>
        }`,
    });
    halos.set(tint, mat);
  }
  return mat;
}

// Local +Z faces the ball, with the sole immediately above Y=0.
export function buildPutter(id: string, color?: string) {
  const item = COSMETIC_BY_ID.get(id);
  const c = item?.slot === 'putter' ? item : COSMETIC_BY_ID.get('putter.classic')!;
  const shape = c.shape ?? 'blade';
  const base: Model = ['fang', 'rocket'].includes(shape)
    ? 'fang'
    : ['mallet', 'hammer', 'star', 'flamingo'].includes(shape)
      ? 'mallet'
      : 'blade';
  const model = special.get(c.id) ?? base;
  const wood = c.id === 'putter.wood' || shape === 'bamboo';
  const silver = c.id === 'putter.classic';
  const glow = c.id === 'putter.neon' || shape === 'star' ? 0.55 : c.rarity === 'legendary' ? 0.8 : 0;
  const finishes = {
    body: toon(silver ? '#e4e7eb' : c.color, {
      metalness: wood ? 0.12 : silver || c.id === 'putter.gold' ? 0.73 : 0.42,
      roughness: wood ? 0.43 : 0.22,
    }),
    steel: toon(wood ? '#cc985b' : '#e1e5ec', { metalness: 0.72, roughness: 0.17 }),
    rubber: toon('#1e222b', { roughness: 0.76 }),
    trim: toon(c.color2 ?? (silver ? '#495773' : '#dbb678'), {
      metalness: 0.28,
      roughness: 0.27,
      emissive: glow,
    }),
    sight: toon('#fbfaf7', { metalness: 0.32, roughness: 0.35 }),
  };
  if (model === 'wood')
    Object.assign(finishes, {
      body: timber(),
      trim: toon('#70513c'),
      rubber: toon('#32221b'),
      steel: toon('#6f402a', { metalness: 0.35 }),
      sight: toon('#d5bea0'),
    });
  if (model === 'hockey')
    Object.assign(finishes, {
      body: toon('#24252b', { roughness: 0.37 }),
      trim: toon('#c41632'),
      sight: toon('#f6f4e9'),
      rubber: toon('#11141b'),
    });
  if (model === 'cane')
    Object.assign(finishes, {
      body: toon('#fff4de', { roughness: 0.22 }),
      trim: toon('#c00026', { roughness: 0.21 }),
      sight: toon('#e92a3a', { roughness: 0.24 }),
    });
  if (model === 'flamingo')
    Object.assign(finishes, {
      body: toon('#ff558e', { roughness: 0.31 }),
      trim: toon('#dc2154', { roughness: 0.35 }),
      sight: toon('#ffad65'),
      rubber: toon('#211824', { roughness: 0.29 }),
      steel: toon('#fff3d4'),
    });
  if (model === 'rocket')
    Object.assign(finishes, {
      body: toon('#eee7d9', { roughness: 0.26, metalness: 0.32 }),
      trim: toon('#d62332', { roughness: 0.23, metalness: 0.22 }),
      rubber: toon('#163047', { roughness: 0.37 }),
      steel: toon('#e7a341', { metalness: 0.61, roughness: 0.23 }),
      sight: toon('#089fd5', { metalness: 0.32, roughness: 0.12, emissive: 0.14 }),
    });
  if (model === 'hammer')
    Object.assign(finishes, {
      body: toon('#904020', { roughness: 0.37 }),
      trim: toon('#b71d23', { roughness: 0.32 }),
      rubber: toon('#412118'),
      steel: toon('#e5aa4e', { metalness: 0.66, roughness: 0.24 }),
      sight: toon('#dca668'),
    });
  if (model === 'lollipop')
    Object.assign(finishes, {
      body: toon('#ff649f', { roughness: 0.25 }),
      trim: toon('#ec0044', { roughness: 0.26 }),
      sight: toon('#fffaed', { roughness: 0.32 }),
      steel: badge(),
    });
  if (model === 'icepick')
    Object.assign(finishes, {
      body: toon('#6dbdec', { roughness: 0.15, metalness: 0.25 }),
      trim: toon('#337fbf', { roughness: 0.2, metalness: 0.34 }),
      sight: toon('#d4f7ff', { roughness: 0.17, emissive: 0.16 }),
      steel: toon('#a6dbff', { roughness: 0.23 }),
    });
  if (model === 'wrench')
    Object.assign(finishes, {
      body: wornSteel(),
      trim: toon('#913d1b', { roughness: 0.74 }),
      rubber: toon('#42382e', { roughness: 0.69 }),
      steel: toon('#989995', { metalness: 0.68, roughness: 0.41 }),
    });

  if (model === 'bamboo')
    Object.assign(finishes, {
      body: toon('#699a2b', { roughness: 0.41 }),
      trim: toon('#356321', { roughness: 0.52 }),
      sight: toon('#d3c36a'),
      steel: toon('#9fc434', { roughness: 0.42 }),
      rubber: toon('#2e3211'),
    });
  const group = new THREE.Group();
  if (model === 'saber') {
    const tint = SABER_COLORS[saberColor(color)];
    Object.assign(finishes, {
      body: toon('#c5d0de', { metalness: 0.68, roughness: 0.23 }),
      steel: toon('#e7b35f', { metalness: 0.58, roughness: 0.27 }),
      rubber: toon('#252439', { roughness: 0.43 }),
      trim: toon(tint, { emissive: 1.5, roughness: 0.35 }),
      sight: toon('#ffffff', { emissive: 2 }),
    });
    const halo = new THREE.Mesh(haloGeometry, bladeHalo(tint));
    halo.position.set(0, 0.385, -0.051);
    group.add(halo);
  }
  group.name = c.id;
  for (const slot of Object.keys(models[model]) as Slot[]) {
    const mesh = new THREE.Mesh(geometry(model, slot), finishes[slot]);
    mesh.name = slot;
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
