import * as THREE from 'three';
import { COSMETIC_BY_ID } from '@ppp/shared';
import models from './putters.json';
import { toon } from './materials';

type Model = keyof typeof models;
type Slot = keyof typeof models.blade;
const cache = new Map<string, THREE.BufferGeometry>();

// One indexed mesh per finish, shared across skins, previews and players.
function geometry(model: Model, slot: Slot) {
  const key = model + slot;
  let g = cache.get(key);
  if (!g) {
    const [data, indices] = models[model][slot];
    const positions = [],
      normals = [];
    for (let i = 0; i < data.length; i += 6) {
      positions.push(data[i] / 100000, data[i + 1] / 100000, data[i + 2] / 100000);
      normals.push(data[i + 3], data[i + 4], data[i + 5]);
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Int8BufferAttribute(normals, 3, true));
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
  const model: Model = ['fang', 'rocket'].includes(shape)
    ? 'fang'
    : ['mallet', 'hammer', 'star', 'flamingo'].includes(shape)
      ? 'mallet'
      : 'blade';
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
  const group = new THREE.Group();
  group.name = c.id;
  for (const slot of Object.keys(finishes) as Slot[]) {
    const mesh = new THREE.Mesh(geometry(model, slot), finishes[slot]);
    mesh.name = slot;
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
