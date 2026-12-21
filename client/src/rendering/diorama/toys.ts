import * as THREE from 'three';
import type { Hole, Obstacle, Vec3 } from '@ppp/shared';
import { merge, paint } from './kit';

/**
 * V2.0: toy versions of what stands on a hole (windmill, loop, hammer, pins…), set along the
 * model's fairway where the real ones are, so that a door shows what waits behind it. They are far
 * bigger than true to scale: the picture is small.
 */

interface Piece {
  geo: THREE.BufferGeometry;
  colour: string;
}
const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, colour: string): Piece => ({
  geo: geo.translate(x, y, z),
  colour,
});
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const rod = (top: number, bottom: number, high: number, sides = 14) =>
  new THREE.CylinderGeometry(top, bottom, high, sides);
const ball = (r: number) => new THREE.SphereGeometry(r, 18, 12);

const BIG = 1.4;
const ROLLERS = { jawbreaker: '#ff5fa2', snowball: '#ffffff', boulder: '#8b7f74', steel: '#b9c4d2' };

/** One toy, standing at the origin with the fairway running along z. */
function toy(o: Obstacle): Piece[] {
  switch (o.type) {
    case 'windmill': {
      const out = [
        at(rod(0.2, 0.32, 0.95, 10), 0, 0.47, 0, '#f3e7d0'),
        at(new THREE.ConeGeometry(0.3, 0.32, 10), 0, 1.1, 0, '#d8443a'),
        at(box(0.2, 0.24, 0.7), 0, 0.12, 0, '#4a3424'),
      ];
      for (let i = 0; i < 4; i++) {
        const sail = box(0.15, 0.62, 0.03).translate(0.05, 0.36, 0);
        sail.rotateZ((i * Math.PI) / 2 + 0.4);
        out.push(at(sail, 0, 0.88, 0.32, i % 2 ? '#ffffff' : '#ffe3c2'));
      }
      return out;
    }
    case 'spinner': {
      const out = [at(rod(0.07, 0.09, 0.34), 0, 0.17, 0, '#4a4f63')];
      for (let i = 0; i < Math.max(2, o.arms); i++) {
        const arm = box(0.36, 0.09, 0.09).translate(0.18, 0, 0);
        arm.rotateY((i / Math.max(2, o.arms)) * Math.PI * 2 + 0.5);
        out.push(at(arm, 0, 0.2, 0, i % 2 ? '#ffffff' : '#ff4b5c'));
      }
      return out;
    }
    case 'mover':
      return o.role === 'floor'
        ? [at(box(0.42, 0.07, 0.36), 0, 0.05, 0, '#ffb53d'), at(box(0.44, 0.03, 0.1), 0, 0.09, 0, '#4a4f63')]
        : [
            at(box(0.3, 0.3, 0.2), 0.08, 0.15, 0, '#ff8a3d'),
            at(box(0.31, 0.08, 0.21), 0.08, 0.17, 0, '#ffffff'),
          ];
    case 'bumper':
      return [
        at(rod(0.17, 0.19, 0.16), 0, 0.08, 0, '#ff3f5e'),
        at(rod(0.2, 0.2, 0.05), 0, 0.18, 0, '#ffffff'),
        at(rod(0.11, 0.17, 0.05), 0, 0.23, 0, '#ff3f5e'),
      ];
    case 'loop':
      return [
        at(new THREE.TorusGeometry(0.42, 0.055, 8, 30).rotateY(Math.PI / 2), -0.1, 0.44, 0, '#ff5b4d'),
        at(new THREE.TorusGeometry(0.42, 0.055, 8, 30).rotateY(Math.PI / 2), 0.1, 0.44, 0, '#ffd23f'),
      ];
    case 'pendulum': {
      const hand = rod(0.025, 0.025, 0.6).translate(0, -0.3, 0).rotateZ(0.6);
      const head = ball(0.15).translate(0, -0.62, 0).rotateZ(0.6);
      return [
        at(box(0.07, 0.95, 0.07), -0.36, 0.47, 0, '#8b5a34'),
        at(box(0.07, 0.95, 0.07), 0.36, 0.47, 0, '#8b5a34'),
        at(box(0.86, 0.08, 0.1), 0, 0.95, 0, '#8b5a34'),
        at(hand, 0, 0.92, 0, '#4a4f63'),
        at(head, 0, 0.92, 0, o.color ?? '#ffca3a'),
      ];
    }
    case 'roller':
      return [at(ball(0.21), 0.06, 0.21, 0, ROLLERS[o.look])];
    case 'magnet':
      return o.look
        ? []
        : [
            at(new THREE.TorusGeometry(0.2, 0.07, 8, 18, Math.PI), 0, 0.3, 0, '#e8283c'),
            at(rod(0.07, 0.07, 0.2), -0.2, 0.2, 0, '#e8283c'),
            at(rod(0.07, 0.07, 0.2), 0.2, 0.2, 0, '#e8283c'),
            at(rod(0.072, 0.072, 0.1), -0.2, 0.06, 0, '#eef2f6'),
            at(rod(0.072, 0.072, 0.1), 0.2, 0.06, 0, '#eef2f6'),
          ];
    case 'shutter':
      return [
        at(box(0.07, 0.62, 0.09), -0.3, 0.31, 0, '#5b3b28'),
        at(box(0.07, 0.62, 0.09), 0.3, 0.31, 0, '#5b3b28'),
        at(box(0.7, 0.08, 0.12), 0, 0.64, 0, '#5b3b28'),
        at(box(0.5, 0.42, 0.05), 0, 0.36, 0, '#e8443a'),
      ];
    case 'bridge':
      return [-0.16, 0, 0.16].map((z) => at(box(0.5, 0.05, 0.11), 0, 0.05, z, '#c98a4b'));
    case 'landmark': {
      switch (o.kind) {
        case 'castle': {
          const out = [
            at(box(0.56, 0.2, 0.18), 0, 0.42, 0, '#b9b3aa'),
            at(box(0.3, 0.26, 0.06), 0, 0.17, 0, '#d8443a'),
          ];
          for (const x of [-0.36, 0.36])
            out.push(
              at(rod(0.15, 0.16, 0.72), x, 0.36, 0, '#c9c3b8'),
              at(new THREE.ConeGeometry(0.2, 0.3, 14), x, 0.87, 0, '#3f6fb5'),
            );
          return out;
        }
        case 'volcano':
          return [
            at(rod(0.13, 0.46, 0.62), 0, 0.31, 0, '#7a4b3a'),
            at(rod(0.12, 0.13, 0.03), 0, 0.63, 0, '#ff7a1f'),
            at(ball(0.08), 0.03, 0.74, 0, '#ffb53d'),
          ];
        case 'lighthouse':
          return [
            at(rod(0.12, 0.2, 0.9), 0.3, 0.45, 0, '#ffffff'),
            at(rod(0.158, 0.17, 0.18), 0.3, 0.46, 0, '#e8443a'),
            at(rod(0.1, 0.1, 0.14), 0.3, 0.97, 0, '#ffe27a'),
            at(new THREE.ConeGeometry(0.15, 0.16, 14), 0.3, 1.12, 0, '#e8443a'),
          ];
        case 'stall':
          return [
            at(box(0.5, 0.36, 0.3), 0.36, 0.18, 0, '#c98a4b'),
            at(box(0.62, 0.08, 0.42), 0.36, 0.44, 0, '#ff5b6e'),
          ];
        default:
          return [];
      }
    }
    case 'teleporter':
      return [];
  }
}

const PAD = ['#a04dff', '#36d6ff'];
const pad = (colour: string): Piece[] => [
  at(rod(0.21, 0.21, 0.03, 24), 0, 0.02, 0, '#241a44'),
  at(new THREE.TorusGeometry(0.21, 0.045, 8, 26).rotateX(Math.PI / 2), 0, 0.05, 0, colour),
];

/** One white pin with its red ring. */
const pin = (x: number, z: number): Piece[] => [
  at(rod(0.035, 0.065, 0.24), x, 0.12, z, '#ffffff'),
  at(rod(0.05, 0.05, 0.03), x, 0.24, z, '#ff3b4e'),
  at(ball(0.058), x, 0.32, z, '#ffffff'),
];

function where(o: Obstacle): Vec3 {
  if (o.type === 'mover' || o.type === 'roller')
    return [(o.from[0] + o.to[0]) / 2, (o.from[1] + o.to[1]) / 2, (o.from[2] + o.to[2]) / 2];
  return o.type === 'teleporter' ? o.a : o.pos;
}

/** How far along the hole's line a point lies, 0 at the tee and 1 at the cup. */
function along(hole: Hole, p: Vec3): number {
  let total = 0,
    best = Infinity,
    found = 0;
  const path = hole.path;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i],
      dx = path[i + 1][0] - a[0],
      dz = path[i + 1][2] - a[2];
    const len = Math.hypot(dx, dz) || 1e-6;
    const k = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / (len * len)));
    const off = Math.hypot(p[0] - a[0] - dx * k, p[2] - a[2] - dz * k);
    if (off < best) {
      best = off;
      found = total + len * k;
    }
    total += len;
  }
  return total ? found / total : 0.5;
}

/** The toys for a hole along the model's `route`, as one mesh (null: nothing stands on it). */
export function toys(hole: Hole, route: THREE.Vector3[]): THREE.Mesh | null {
  const pieces: THREE.BufferGeometry[] = [];
  const last = route.length - 1;
  const set = (parts: Piece[], t: number) => {
    const i = Math.min(last - 1, Math.max(1, Math.round(t * last)));
    const p = route[i],
      d = new THREE.Vector3().subVectors(route[i + 1], route[i - 1]);
    for (const { geo, colour } of parts) {
      geo.scale(BIG, BIG, BIG).rotateY(Math.atan2(d.x, d.z)).translate(p.x, p.y, p.z);
      paint(geo, new THREE.Color(colour));
      pieces.push(geo);
    }
  };
  // The biggest things first; whatever would stand in something else is left out.
  const RANK = [
    'landmark',
    'windmill',
    'loop',
    'pendulum',
    'shutter',
    'spinner',
    'magnet',
    'roller',
    'mover',
  ];
  const rank = (o: Obstacle) => (RANK.indexOf(o.type) + 20) % 20;
  const taken: number[] = [];
  for (const o of [...hole.obstacles].sort((a, b) => rank(a) - rank(b))) {
    if (taken.length >= 6) break;
    const t = Math.min(0.88, Math.max(0.12, along(hole, where(o))));
    const parts = o.type === 'teleporter' && (o.look ?? 'portal') === 'portal' ? pad(PAD[0]) : toy(o);
    if (!parts.length || taken.some((x) => Math.abs(x - t) < 0.12)) continue;
    taken.push(t);
    set(parts, t);
    if (o.type === 'teleporter') set(pad(PAD[1]), Math.min(0.88, Math.max(0.12, along(hole, o.b))));
  }
  if (hole.pins) {
    // Ten pins in their triangle, just before the end of the lane.
    const rack: Piece[] = [];
    for (let row = 0; row < 4; row++)
      for (let k = 0; k <= row; k++) rack.push(...pin((k - row / 2) * 0.17, (row - 1.5) * 0.17));
    set(rack, 0.84);
  }
  if (!pieces.length) return null;
  const mesh = new THREE.Mesh(
    merge(pieces),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
