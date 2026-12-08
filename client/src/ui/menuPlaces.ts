import * as THREE from 'three';
import { flat, toon } from '../rendering/materials';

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
  /** Idle and hover motion; `hover` eases from 0 to 1. */
  tick(t: number, hover: number): void;
}

type Add = (
  geo: THREE.BufferGeometry,
  mat: THREE.Material | string,
  x: number,
  y: number,
  z: number,
  into?: THREE.Object3D,
) => THREE.Mesh;

const WOOD = '#9a6a3f';
const BALLS = ['#ff5fa2', '#ffd23f', '#34c3ff', '#6ad04a', '#8a5cff', '#ff8a3d'];

function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

function tube(top: number, bottom: number, h: number, sides = 12): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(top, bottom, h, sides);
}

/** A flat shape given as [x, y] corners, extruded `depth` thick and centred on z. */
function slab(points: [number, number][], depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** The flag and cup: off you go. */
function play(add: Add, own: THREE.Material[]): Place['tick'] {
  add(tube(0.12, 0.12, 0.008, 24), '#4fae3a', 0, 0.002, 0);
  add(new THREE.CircleGeometry(0.078, 22), '#1f2a1a', 0, 0.008, 0).rotation.x = -Math.PI / 2;
  add(tube(0.01, 0.01, 0.78, 6), '#f4f4f4', 0, 0.39, 0);
  add(new THREE.SphereGeometry(0.02, 8, 6), '#ffd23f', 0, 0.79, 0);
  const cloth = new THREE.PlaneGeometry(0.28, 0.18, 8, 2);
  cloth.translate(0.14, 0, 0);
  const pink = new THREE.MeshStandardMaterial({ color: '#ff5fa2', roughness: 0.8, side: THREE.DoubleSide });
  own.push(pink);
  add(cloth, pink, 0.008, 0.68, 0);
  const pos = cloth.getAttribute('position') as THREE.BufferAttribute;
  return (t, hover) => {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setZ(i, Math.sin(t * 5 + hover * t * 4 - x * 24) * 0.03 * (x / 0.28));
    }
    pos.needsUpdate = true;
  };
}

/** Two other balls on a picnic blanket, waiting for you. */
function friends(add: Add, g: THREE.Group): Place['tick'] {
  add(tube(0.23, 0.23, 0.012, 22), '#34c3ff', 0, 0.006, 0);
  add(tube(0.16, 0.16, 0.015, 22), '#eaf8ff', 0, 0.0075, 0);
  const pals = (
    [
      ['#ffd23f', -0.09, 0.02, 0.35],
      ['#8a5cff', 0.095, -0.035, -0.35],
    ] as const
  ).map(([cap, x, z, yaw]) => {
    const pal = new THREE.Group();
    pal.position.set(x, 0, z);
    pal.rotation.y = yaw;
    g.add(pal);
    add(new THREE.SphereGeometry(0.088, 20, 14), toon('#f6f4ee'), 0, 0.096, 0, pal);
    const crown = new THREE.SphereGeometry(0.093, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.34);
    add(crown, toon(cap), 0, 0.096, 0, pal);
    add(box(0.075, 0.012, 0.055), toon(cap), 0, 0.14, 0.088, pal);
    return pal;
  });
  return (t, hover) => {
    // They take turns hopping, and get excited when you point at them.
    pals.forEach((pal, i) => {
      const hop = Math.sin(t * 3 + hover * t * 4 + i * Math.PI);
      pal.position.y = Math.max(0, hop) * (0.018 + hover * 0.05);
    });
  };
}

function mailbox(add: Add, g: THREE.Group, s: PlaceState): Place['tick'] {
  add(box(0.045, 0.2, 0.045), WOOD, 0, 0.1, 0);
  add(box(0.22, 0.07, 0.13), '#34a8ff', 0, 0.23, 0);
  const lid = new THREE.CylinderGeometry(0.065, 0.065, 0.22, 14, 1, false, 0, Math.PI);
  lid.rotateZ(Math.PI / 2);
  add(lid, '#5cbcff', 0, 0.265, 0);
  add(box(0.09, 0.012, 0.008), '#1c3a66', -0.02, 0.255, 0.066);
  const arm = new THREE.Group();
  // On the open side: against the shed's roof next door a red flag disappears.
  arm.position.set(-0.118, 0.24, 0.02);
  g.add(arm);
  add(box(0.016, 0.17, 0.016), '#ff3347', 0, 0.085, 0, arm);
  add(box(0.095, 0.065, 0.012), '#ff3347', -0.045, 0.14, 0, arm);
  if (s.dailyWaiting) add(box(0.08, 0.055, 0.008), '#fff8ea', 0.02, 0.34, 0.02).rotation.z = 0.2;
  return (t, hover) => {
    arm.rotation.z = s.dailyWaiting ? Math.sin(t * 3) * 0.08 + hover * 0.15 : Math.PI / 2 - hover * 0.5;
  };
}

function shed(add: Add, g: THREE.Group): Place['tick'] {
  add(box(0.36, 0.24, 0.26), '#e8a45c', 0, 0.12, 0);
  add(
    slab(
      [
        [-0.23, 0],
        [0.23, 0],
        [0, 0.17],
      ],
      0.32,
    ),
    '#d94f70',
    0,
    0.238,
    0,
  );
  const hinge = new THREE.Group();
  hinge.position.set(-0.11, 0, 0.133);
  g.add(hinge);
  add(box(0.11, 0.17, 0.012), '#7a4a2a', 0.055, 0.085, 0, hinge);
  add(new THREE.SphereGeometry(0.011, 8, 6), '#ffd23f', 0.09, 0.08, 0.012, hinge);
  add(new THREE.CircleGeometry(0.042, 16), '#bfe8ff', 0.085, 0.15, 0.132);
  add(new THREE.TorusGeometry(0.044, 0.009, 6, 18), '#fff8ea', 0.085, 0.15, 0.133);
  // A cap on a peg: this is where the wardrobe lives.
  add(new THREE.SphereGeometry(0.035, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#34c3ff', 0.085, 0.05, 0.14);
  add(box(0.05, 0.008, 0.036), '#34c3ff', 0.085, 0.052, 0.175);
  return (_, hover) => {
    hinge.rotation.y = -hover * 1.1;
  };
}

function shelf(add: Add, g: THREE.Group, s: PlaceState): Place['tick'] {
  for (const x of [-0.19, 0.19]) add(box(0.028, 0.34, 0.12), WOOD, x, 0.17, 0);
  for (const y of [0.09, 0.24]) add(box(0.42, 0.026, 0.13), '#b9773f', 0, y, 0);
  // One cup per finished world; a plain one holds the place until the first.
  const gold = s.trophies ? toon('#ffc83d', { metalness: 0.5, roughness: 0.35 }) : toon('#c9c9d6');
  const cups: THREE.Group[] = [];
  const spots: [number, number][] = [
    [0, 0.253],
    [-0.11, 0.253],
    [0.11, 0.253],
    [-0.11, 0.103],
    [0, 0.103],
    [0.11, 0.103],
  ];
  for (const [x, y] of spots.slice(0, THREE.MathUtils.clamp(s.trophies, 1, spots.length))) {
    const cup = new THREE.Group();
    cup.position.set(x, y, 0.01);
    g.add(cup);
    cups.push(cup);
    add(tube(0.022, 0.028, 0.016), gold, 0, 0.008, 0, cup);
    add(tube(0.007, 0.007, 0.028, 8), gold, 0, 0.028, 0, cup);
    add(tube(0.036, 0.019, 0.048), gold, 0, 0.065, 0, cup);
    for (const side of [-1, 1])
      add(new THREE.TorusGeometry(0.017, 0.0045, 6, 12), gold, side * 0.037, 0.067, 0, cup);
  }
  return (t, hover) => {
    cups.forEach((c, i) => (c.rotation.y = hover * Math.sin(t * 4 + i) * 0.9));
  };
}

function capsules(add: Add, g: THREE.Group, s: PlaceState, own: THREE.Material[]): Place['tick'] {
  add(box(0.23, 0.2, 0.2), '#ff4d5e', 0, 0.1, 0);
  add(box(0.07, 0.05, 0.012), '#4a1620', 0, 0.04, 0.102);
  const knob = new THREE.Group();
  knob.position.set(0, 0.135, 0.108);
  g.add(knob);
  const dial = tube(0.036, 0.036, 0.022, 16);
  dial.rotateX(Math.PI / 2);
  add(dial, '#ffd23f', 0, 0, 0, knob);
  add(box(0.055, 0.014, 0.012), '#fff8ea', 0, 0, 0.016, knob);
  add(tube(0.12, 0.125, 0.032, 18), '#ffd23f', 0, 0.214, 0);
  const prizes = new THREE.Group();
  prizes.position.y = 0.23;
  g.add(prizes);
  const spots: [number, number, number][] = [
    [-0.06, 0.04, 0.03],
    [0.01, 0.035, 0.06],
    [0.065, 0.045, 0.01],
    [0.02, 0.04, -0.05],
    [-0.05, 0.04, -0.04],
    [-0.02, 0.095, 0.02],
    [0.045, 0.095, -0.015],
  ];
  const ball = new THREE.SphereGeometry(0.037, 10, 8);
  spots.forEach(([x, y, z], i) => add(ball, BALLS[i % BALLS.length], x, y, z, prizes));
  const glass = new THREE.MeshStandardMaterial({
    color: '#dff4ff',
    transparent: true,
    opacity: 0.28,
    roughness: 0.1,
    depthWrite: false,
  });
  own.push(glass);
  add(new THREE.SphereGeometry(0.132, 20, 14), glass, 0, 0.335, 0).castShadow = false;
  add(tube(0.045, 0.07, 0.038, 14), '#ff4d5e', 0, 0.472, 0);
  return (t, hover) => {
    // Waiting cases: a little double hop every few seconds.
    const beat = t % 2.6;
    const hop = s.cases && beat < 0.5 ? Math.abs(Math.sin(beat * Math.PI * 4)) * 0.03 : 0;
    g.position.y = hop;
    knob.rotation.z = -hover * (t * 5);
    prizes.children.forEach((c, i) => {
      c.position.y = spots[i][1] + (hover + (hop ? 1 : 0)) * Math.abs(Math.sin(t * 9 + i * 1.7)) * 0.022;
    });
  };
}

function rocket(add: Add, g: THREE.Group, own: THREE.Material[]): Place['tick'] {
  add(tube(0.15, 0.17, 0.028, 10), '#9aa0b5', 0, 0.014, 0);
  const ship = new THREE.Group();
  g.add(ship);
  const fin: [number, number][] = [
    [0, 0],
    [0.1, 0],
    [0, 0.17],
  ];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const m = add(slab(fin, 0.022), '#8a5cff', Math.cos(a) * 0.07, 0.05, -Math.sin(a) * 0.07, ship);
    m.rotation.y = a;
  }
  add(tube(0.05, 0.065, 0.05), '#4b4f66', 0, 0.085, 0, ship);
  add(tube(0.09, 0.098, 0.32, 14), '#f4f1ff', 0, 0.265, 0, ship);
  add(tube(0.1, 0.101, 0.04, 14), '#ff5fa2', 0, 0.15, 0, ship);
  add(new THREE.ConeGeometry(0.09, 0.18, 14), '#ff5fa2', 0, 0.515, 0, ship);
  add(new THREE.CircleGeometry(0.038, 16), '#34c3ff', 0, 0.31, 0.096, ship);
  add(new THREE.TorusGeometry(0.041, 0.011, 8, 18), '#ffd23f', 0, 0.31, 0.097, ship);
  const fire = new THREE.MeshBasicMaterial({ color: '#ffb13d' });
  own.push(fire);
  const flame = new THREE.ConeGeometry(0.048, 0.13, 10);
  flame.rotateX(Math.PI);
  const jet = add(flame, fire, 0, 0.005, 0, ship);
  jet.castShadow = false;
  return (t, hover) => {
    // Hovering warms up the engine: lift-off by a hair, with a rumble.
    ship.position.set(Math.sin(t * 60) * 0.004 * hover, hover * 0.085, 0);
    jet.visible = hover > 0.05;
    jet.scale.set(hover, hover * (0.8 + Math.sin(t * 40) * 0.25), hover);
  };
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
    hit: [0.36, 0.84, 0.2, 0.11],
    top: 0.82,
    wide: spot(-0.34, -0.12),
    tall: spot(-0.02, -0.31),
  },
  friends: {
    icon: '👥',
    name: 'Play with Friends',
    hit: [0.48, 0.26, 0.42],
    top: 0.3,
    under: 0.22,
    wide: spot(-0.6, 0.38),
    tall: spot(-0.42, 0.62),
  },
  rocket: {
    icon: '🪐',
    name: 'Planet Hopper',
    hit: [0.32, 0.62, 0.32],
    top: 0.66,
    wide: spot(1.12, -0.24, -0.2),
    tall: spot(0.53, -0.95, -0.15),
  },
  mailbox: {
    icon: '📅',
    name: 'Daily Challenge',
    hit: [0.3, 0.42, 0.22],
    top: 0.45,
    wide: spot(-1.16, 0.15, 0.35),
    tall: spot(-0.6, -0.14, 0.3),
  },
  capsules: {
    icon: '💼',
    name: 'Cases',
    hit: [0.3, 0.52, 0.26],
    top: 0.53,
    wide: spot(0.5, -0.46, -0.12),
    tall: spot(0.58, -0.2, -0.25),
  },
  shed: {
    icon: '🎽',
    name: 'Locker',
    hit: [0.46, 0.42, 0.34],
    top: 0.47,
    wide: spot(-0.74, -0.42, 0.32),
    tall: spot(-0.56, -0.9, 0.25),
  },
  shelf: {
    icon: '💎',
    name: 'Collection',
    hit: [0.44, 0.38, 0.18],
    top: 0.43,
    under: 0.14,
    wide: spot(0.68, 0.32, -0.28),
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

/**
 * Build the places, in the wide layout. `own` collects materials made here (the rest are shared
 * and cached). Each root also holds an invisible box, so thin shapes are still easy to click.
 */
export function buildPlaces(state: PlaceState, own: THREE.Material[]): Place[] {
  const unseen = new THREE.MeshBasicMaterial();
  own.push(unseen);
  const places = (Object.keys(PLACES) as PlaceId[]).map((id): Place => {
    const { icon, name, hit } = PLACES[id];
    const root = new THREE.Group();
    root.userData.place = id;
    const add: Add = (geo, mat, x, y, z, into = root) => {
      const m = new THREE.Mesh(geo, typeof mat === 'string' ? flat(mat) : mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      into.add(m);
      return m;
    };
    const build: Record<PlaceId, () => Place['tick']> = {
      play: () => play(add, own),
      friends: () => friends(add, root),
      rocket: () => rocket(add, root, own),
      mailbox: () => mailbox(add, root, state),
      capsules: () => capsules(add, root, state, own),
      shed: () => shed(add, root),
      shelf: () => shelf(add, root, state),
    };
    const tick = build[id]();
    const area = add(box(hit[0], hit[1], hit[2]), unseen, hit[3] ?? 0, hit[1] / 2, 0);
    area.visible = false;
    return { id, icon, name, root, tag: new THREE.Vector3(), under: false, tick };
  });
  arrange(places, false);
  return places;
}
