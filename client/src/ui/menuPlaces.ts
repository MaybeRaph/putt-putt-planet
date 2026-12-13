import * as THREE from 'three';
import { Kit, bake, put } from './menuKit';
import { capsules, friends, mailbox, play, rocket, shed, shelf, type Tick } from './menuModels';

/**
 * The places standing on the main menu's island. They are the main menu: each one is the way
 * into a screen, and some show something about your save (cases waiting, today's hole unplayed,
 * worlds finished). There is one layout for wide windows and one for tall (phone) ones.
 */

export type PlaceId = 'play' | 'friends' | 'rocket' | 'mailbox' | 'capsules' | 'shed' | 'shelf';

export interface PlaceState {
  /** Cases waiting to be opened (the capsule machine hops). */
  cases: number;
  /** Today's daily challenge not played yet (the mailbox flag is up). */
  dailyWaiting: boolean;
  /** Worlds finished (cups on the shelf). */
  trophies: number;
}

export interface Place {
  id: PlaceId;
  icon: string;
  name: string;
  root: THREE.Group;
  /** Where its name tag hangs, in island space, and whether it hangs below that point. */
  tag: THREE.Vector3;
  under: boolean;
  /** What stands on the ground, in the place's own space: the grass is cleared there. */
  foot: THREE.Box3;
  /** Idle and hover motion; `hover` eases from 0 to 1. */
  tick: Tick;
}

interface Spot {
  at: [number, number];
  yaw: number;
}

interface Def {
  icon: string;
  name: string;
  /** Click area: width, height, depth, and how far it is shifted sideways. */
  hit: [number, number, number, number?];
  /** Height of the name tag; with `under`, the tag hangs below, that far in front instead. */
  top: number;
  under?: number;
  wide: Spot;
  tall: Spot;
}

const spot = (x: number, z: number, yaw = 0): Spot => ({ at: [x, z], yaw });

/** In the order the tags are tabbed through. Front-row tags hang below, clear of what's behind. */
const PLACES: Record<PlaceId, Def> = {
  play: {
    icon: '⛳',
    name: 'Play Solo',
    hit: [0.4, 0.88, 0.24, 0.1],
    top: 0.88,
    wide: spot(-0.34, -0.12),
    tall: spot(-0.02, -0.31),
  },
  friends: {
    icon: '👥',
    name: 'Play with Friends',
    hit: [0.54, 0.3, 0.44],
    top: 0.34,
    under: 0.23,
    wide: spot(-0.6, 0.38),
    tall: spot(-0.42, 0.62),
  },
  rocket: {
    icon: '🪐',
    name: 'Planet Hopper',
    hit: [0.4, 0.66, 0.36],
    top: 0.72,
    wide: spot(1.14, -0.32, -0.2),
    tall: spot(0.53, -0.95, -0.15),
  },
  mailbox: {
    icon: '📅',
    name: 'Daily Challenge',
    hit: [0.3, 0.46, 0.26],
    top: 0.48,
    wide: spot(-1.16, 0.15, 0.35),
    tall: spot(-0.6, 0.04, 0.3),
  },
  capsules: {
    icon: '💼',
    name: 'Cases',
    hit: [0.3, 0.56, 0.26],
    top: 0.58,
    wide: spot(0.45, -0.5, -0.1),
    tall: spot(0.58, -0.2, -0.25),
  },
  shed: {
    icon: '🎽',
    name: 'Locker',
    hit: [0.54, 0.46, 0.36, 0.02],
    top: 0.49,
    wide: spot(-0.74, -0.42, 0.32),
    tall: spot(-0.52, -0.98, 0.25),
  },
  shelf: {
    icon: '💎',
    name: 'Collection',
    hit: [0.44, 0.48, 0.2],
    top: 0.5,
    under: 0.14,
    wide: spot(0.74, 0.5, -0.28),
    tall: spot(0.42, 0.66, -0.2),
  },
};

/** Half width and half depth of the island's turf in each layout. */
export const ISLAND = { wide: [1.39, 0.86], tall: [0.86, 1.33] } as const;

/** Stand every place (and its tag) where the wide or the tall layout wants it. */
export function arrange(places: Place[], tall: boolean): void {
  for (const p of places) {
    const d = PLACES[p.id];
    const { at, yaw } = tall ? d.tall : d.wide;
    p.root.position.set(at[0], 0, at[1]);
    p.root.rotation.y = yaw;
    p.under = d.under !== undefined;
    p.tag.set(at[0], p.under ? 0 : d.top, at[1] + (d.under ?? 0));
  }
}

const BUILD: Record<PlaceId, (k: Kit, g: THREE.Group, s: PlaceState) => Tick> = {
  play,
  friends,
  rocket,
  mailbox,
  capsules,
  shed,
  shelf,
};

/** The bounds of whatever reaches the ground, in the root's space. */
function footprint(root: THREE.Group): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(),
    part = new THREE.Box3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    m.geometry.computeBoundingBox();
    part.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
    if (part.min.y < 0.04) box.union(part);
  });
  return box;
}

/**
 * Build the places, in the wide layout. `own` collects what was made here (the rest is shared
 * and cached). Each root also holds an invisible box, so thin shapes are still easy to click.
 */
export function buildPlaces(state: PlaceState, own: { dispose(): void }[]): Place[] {
  const kit = new Kit(own);
  const unseen = kit.keep(new THREE.MeshBasicMaterial());
  const places = (Object.keys(PLACES) as PlaceId[]).map((id): Place => {
    const { icon, name, hit } = PLACES[id];
    const root = new THREE.Group();
    root.userData.place = id;
    const tick = BUILD[id](kit, root, state);
    // Measured before welding, which would join a roof to the walls under it.
    const foot = footprint(root);
    bake(root);
    const area = put(root, new THREE.BoxGeometry(hit[0], hit[1], hit[2]), unseen, hit[3] ?? 0, hit[1] / 2, 0);
    area.visible = false;
    return { id, icon, name, root, tag: new THREE.Vector3(), under: false, foot, tick };
  });
  arrange(places, false);
  return places;
}
