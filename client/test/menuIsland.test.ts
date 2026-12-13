import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ISLAND, arrange, buildPlaces } from '../src/ui/menuPlaces';

const state = { cases: 0, dailyWaiting: true, trophies: 0 };

const meshes = (root: THREE.Object3D) => {
  let n = 0;
  root.traverse((o) => ((o as THREE.Mesh).isMesh ? n++ : 0));
  return n;
};

// The models paint their own textures: a canvas and an image that do nothing will do here.
const nothing = () => ({ addColorStop() {} });
const context = new Proxy({} as Record<string | symbol, unknown>, {
  get: (set, key) => set[key] ?? nothing,
});
beforeAll(() => {
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => context }),
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }),
  });
});
afterAll(() => vi.unstubAllGlobals());

describe('main menu island', () => {
  it('has a place for everywhere the menu goes, standing apart on the turf in both layouts', () => {
    const places = buildPlaces(state, []);
    expect(places.map((p) => p.id).sort()).toEqual([
      'capsules',
      'friends',
      'mailbox',
      'play',
      'rocket',
      'shed',
      'shelf',
    ]);
    for (const tall of [false, true]) {
      arrange(places, tall);
      const [w, d] = ISLAND[tall ? 'tall' : 'wide'];
      for (const p of places) {
        const { x, z } = p.root.position;
        expect((x / w) ** 2 + (z / d) ** 2, `${p.id} tall=${tall}`).toBeLessThan(1);
        // Clear of the ball in the middle, and of each other.
        expect(Math.hypot(x, z), p.id).toBeGreaterThan(0.3);
        for (const q of places)
          if (q !== p)
            expect(p.root.position.distanceTo(q.root.position), `${p.id}/${q.id}`).toBeGreaterThan(0.35);
        expect(() => [0, 0.5, 1].forEach((hover) => p.tick(1.3, hover))).not.toThrow();
      }
    }
  });

  it('shows your save: a cup per finished world, and a letter while the daily is unplayed', () => {
    const of = (s: typeof state, id: string) => meshes(buildPlaces(s, []).find((p) => p.id === id)!.root);
    expect(of({ ...state, trophies: 3 }, 'shelf')).toBeGreaterThan(of({ ...state, trophies: 1 }, 'shelf'));
    // Never an empty shelf, and never more cups than it has room for.
    expect(of(state, 'shelf')).toBe(of({ ...state, trophies: 1 }, 'shelf'));
    expect(of({ ...state, trophies: 50 }, 'shelf')).toBe(of({ ...state, trophies: 6 }, 'shelf'));
    expect(of(state, 'mailbox')).toBe(of({ ...state, dailyWaiting: false }, 'mailbox') + 1);
  });
});
