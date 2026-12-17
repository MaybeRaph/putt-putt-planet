import * as THREE from 'three';
import { COSMETIC_BY_ID } from '@ppp/shared';
import models from './putters.json';
import { canvasTexture, toon } from './materials';

type Model = keyof typeof models;
type Slot = keyof typeof models.blade;
const special = new Map<string, Model>([
  ['putter.wood', 'wood'],
  ['putter.rocket', 'rocket'],
  ['putter.flamingo', 'flamingo'],
  ['putter.hammer', 'hammer'],
  ['putter.hockey', 'hockey'],
  ['putter.cane', 'cane'],
]);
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
    g.setIndex(indices);
    cache.set(key, g);
  }
  return g;
}

// Local +Z faces the ball, with the sole immediately above Y=0.
export function buildPutter(id: string) {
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
  const group = new THREE.Group();
  group.name = c.id;
  for (const slot of Object.keys(models[model]) as Slot[]) {
    const mesh = new THREE.Mesh(geometry(model, slot), finishes[slot]);
    mesh.name = slot;
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
