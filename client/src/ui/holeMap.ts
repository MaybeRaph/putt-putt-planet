import { stageHole, type Hole, type StageSpec } from '@ppp/shared';

/**
 * A little top-down map of a Planet Hopper hole (v1.19), for the route cards: the fairway in its
 * world's colours, rails, hazards, moving machinery, the line from tee to cup and the flag. Turned
 * so the tee is at the bottom and the cup at the top, and fitted to the canvas.
 */

type Pt = [number, number];

const ZONE_FILL: Record<string, string> = {
  water: '#3fa7e0',
  sand: '#f1d58a',
  ice: '#d8f3ff',
  sticky: '#b98ad8',
  boost: '#ffd23f',
  conveyor: '#8a94a6',
  lowGravity: '#c9b8ff',
  oneWay: '#ffe9a8',
  spring: '#ff8fc0',
};

const maps = new Map<string, HTMLCanvasElement>();

/** A drawn map of the stage behind a route (cached: the cards are rebuilt on every vote). */
export function stageMap(seed: number, index: number, spec: StageSpec, w = 280, h = 150): HTMLCanvasElement {
  const key = JSON.stringify([seed, index, spec, w, h]);
  const hit = maps.get(key);
  if (hit) return copy(hit);
  const canvas = document.createElement('canvas');
  try {
    drawHoleMap(canvas, stageHole(seed, index, spec), w, h);
  } catch {
    // A map is a nicety: a hole that will not build here just shows the card's backdrop.
    canvas.width = canvas.height = 1;
  }
  if (maps.size > 24) maps.delete(maps.keys().next().value!);
  maps.set(key, canvas);
  return copy(canvas);
}

function copy(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.style.cssText = src.style.cssText;
  c.getContext('2d')?.drawImage(src, 0, 0);
  return c;
}

export function drawHoleMap(canvas: HTMLCanvasElement, hole: Hole, w: number, h: number): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const first = canvas.getContext('2d');
  if (!first) return;
  let g: CanvasRenderingContext2D = first;
  g.scale(dpr, dpr);
  const theme = hole.theme;
  const floorA = theme?.floorA ?? '#5fbf4f';
  const wall = theme?.wall ?? '#a8683a';
  const block = theme?.block ?? wall;
  const water = theme?.water ?? ZONE_FILL.water;

  // Turn the hole so the tee is at the bottom and the cup at the top.
  const [tx, , tz] = hole.tee;
  const [cx, , cz] = hole.cup;
  const ang = Math.atan2(cz - tz, cx - tx) + Math.PI / 2;
  const cos = Math.cos(-ang),
    sin = Math.sin(-ang);
  const turn = (x: number, z: number): Pt => [x * cos - z * sin, x * sin + z * cos];

  // Shapes in world x/z, then fitted.
  const floors: { pts: Pt[]; y: number; circle?: number }[] = [];
  const rails: Pt[][] = [];
  const blocks: { pts: Pt[]; circle?: number }[] = [];
  for (const s of hole.solids) {
    const yaw = s.rot?.[1] ?? 0;
    const round = s.shape === 'cylinder' || s.shape === 'dome' || s.shape === 'funnel';
    let pts: Pt[];
    if (s.shape === 'ribbon') pts = ribbon(s.path ?? [], s.left, s.right, s.size[2]);
    else if (round) pts = [[s.center[0], s.center[2]]];
    else pts = box(s.center[0], s.center[2], s.size[0], s.size[2], yaw);
    if (!pts.length) continue;
    const top = s.center[1] + (s.shape === 'box' ? s.size[1] / 2 : 0);
    if (s.role === 'floor') floors.push({ pts, y: top, circle: round ? s.size[0] / 2 : undefined });
    else if (s.role === 'wall' && !round) rails.push(pts);
    else blocks.push({ pts, circle: round ? s.size[0] / 2 : undefined });
  }

  // Fit everything on the floor (and the tee and cup) into the canvas.
  const all: Pt[] = [];
  for (const f of floors)
    if (f.circle) {
      const [x, z] = f.pts[0];
      all.push([x - f.circle, z - f.circle], [x + f.circle, z + f.circle]);
    } else all.push(...f.pts);
  all.push([tx, tz], [cx, cz]);
  const turned = all.map(([x, z]) => turn(x, z));
  const xs = turned.map((p) => p[0]),
    ys = turned.map((p) => p[1]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const pad = 14;
  const scale = Math.min((w - pad * 2) / Math.max(1, maxX - minX), (h - pad * 2) / Math.max(1, maxY - minY));
  const ox = w / 2 - ((minX + maxX) / 2) * scale,
    oy = h / 2 - ((minY + maxY) / 2) * scale;
  const at = (x: number, z: number): Pt => {
    const [a, b] = turn(x, z);
    return [ox + a * scale, oy + b * scale];
  };
  const path = (pts: Pt[]) => {
    g.beginPath();
    pts.forEach(([x, z], i) => {
      const [a, b] = at(x, z);
      if (i) g.lineTo(a, b);
      else g.moveTo(a, b);
    });
    g.closePath();
  };
  const disc = (x: number, z: number, r: number) => {
    const [a, b] = at(x, z);
    g.beginPath();
    g.arc(a, b, Math.max(1.5, r * scale), 0, Math.PI * 2);
  };
  const shape = (f: { pts: Pt[]; circle?: number }) =>
    f.circle ? disc(f.pts[0][0], f.pts[0][1], f.circle) : path(f.pts);

  // The fairway: a soft shadow under it, then lower floors first, higher ones lighter.
  const ys2 = floors.map((f) => f.y);
  const lo = Math.min(...ys2),
    hi = Math.max(...ys2);
  floors.sort((a, b) => a.y - b.y);
  g.save();
  g.translate(0, 4);
  g.fillStyle = 'rgba(20, 12, 50, 0.28)';
  for (const f of floors) {
    shape(f);
    g.fill();
  }
  g.restore();
  // An ink outline round the whole fairway, drawn under it so only its edge shows.
  g.lineJoin = 'round';
  g.strokeStyle = '#2a1f5c';
  g.lineWidth = 3;
  for (const f of floors) {
    shape(f);
    g.stroke();
  }
  for (const f of floors) {
    const t = hi > lo ? (f.y - lo) / (hi - lo) : 0;
    shape(f);
    g.fillStyle = shade(floorA, -0.1 + t * 0.28);
    g.fill();
  }

  // Hazard and surface patches, drawn on a layer of their own and cut to the fairway's shape
  // (water beside the course read as stray squares on the sky).
  const main = g;
  const layer = document.createElement('canvas');
  layer.width = canvas.width;
  layer.height = canvas.height;
  const mask = document.createElement('canvas');
  mask.width = canvas.width;
  mask.height = canvas.height;
  const lg = layer.getContext('2d'),
    mg = mask.getContext('2d');
  for (const z of hole.zones) {
    if (!lg) break;
    g = lg;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pts = box(z.center[0], z.center[2], z.size[0], z.size[2], z.rotY ?? 0);
    path(pts);
    g.fillStyle = z.kind === 'water' ? water : (ZONE_FILL[z.kind] ?? '#ffffff');
    g.globalAlpha = z.kind === 'water' ? 0.95 : 0.85;
    g.fill();
    g.globalAlpha = 1;
    if (z.kind === 'boost' || z.kind === 'conveyor' || z.kind === 'oneWay') {
      // An arrow for which way it pushes.
      const [a, b] = at(z.center[0], z.center[2]);
      const [a2, b2] = at(z.center[0] + Math.cos(z.dir) * 0.8, z.center[2] + Math.sin(z.dir) * 0.8);
      const d = Math.atan2(b2 - b, a2 - a);
      g.save();
      g.translate(a, b);
      g.rotate(d);
      g.fillStyle = 'rgba(42, 31, 92, 0.75)';
      g.beginPath();
      g.moveTo(6, 0);
      g.lineTo(-4, -4);
      g.lineTo(-4, 4);
      g.closePath();
      g.fill();
      g.restore();
    }
  }
  if (lg && mg) {
    g = mg;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#000';
    for (const f of floors) {
      shape(f);
      g.fill();
    }
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.globalCompositeOperation = 'destination-in';
    lg.drawImage(mask, 0, 0);
    main.save();
    main.setTransform(1, 0, 0, 1, 0, 0);
    main.drawImage(layer, 0, 0);
    main.restore();
  }
  g = main;

  // Rails and blocks.
  g.lineJoin = 'round';
  for (const r of rails) {
    path(r);
    g.fillStyle = wall;
    g.fill();
    g.strokeStyle = shade(wall, -0.35);
    g.lineWidth = 1;
    g.stroke();
  }
  for (const b of blocks) {
    shape(b);
    g.fillStyle = block;
    g.fill();
    g.strokeStyle = shade(block, -0.4);
    g.lineWidth = 1.2;
    g.stroke();
  }

  // Machinery: a red disc where it stands, a dashed track where it travels.
  for (const o of hole.obstacles) {
    if (o.type === 'landmark' || (o.type === 'magnet' && o.look === 'none')) continue;
    if (o.type === 'shutter' || o.type === 'bridge') {
      // A gate is a red bar across the lane; a bridge that comes and goes, a dashed slab.
      const c = Math.cos(o.rotY),
        s = Math.sin(o.rotY);
      const [l, w] = [o.size[0] / 2, o.size[2] / 2];
      const corner = (x: number, z: number) => at(o.pos[0] + x * c - z * s, o.pos[2] + x * s + z * c);
      g.beginPath();
      for (const [i, [x, z]] of [[-l, -w], [l, -w], [l, w], [-l, w]].entries()) {
        const [a, b] = corner(x, z);
        if (i) g.lineTo(a, b);
        else g.moveTo(a, b);
      }
      g.closePath();
      if (o.type === 'bridge') {
        g.fillStyle = 'rgba(255, 244, 214, 0.9)';
        g.fill();
        g.setLineDash([3, 3]);
      } else {
        g.fillStyle = '#ff4d6d';
        g.fill();
      }
      g.strokeStyle = '#2a1f5c';
      g.lineWidth = 1.2;
      g.stroke();
      g.setLineDash([]);
      continue;
    }
    const travel = o.type === 'mover' || o.type === 'roller' ? [o.from, o.to] : null;
    if (travel) {
      const [a1, b1] = at(travel[0][0], travel[0][2]);
      const [a2, b2] = at(travel[1][0], travel[1][2]);
      g.setLineDash([3, 3]);
      g.strokeStyle = 'rgba(230, 40, 80, 0.8)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(a1, b1);
      g.lineTo(a2, b2);
      g.stroke();
      g.setLineDash([]);
    }
    const p = 'pos' in o ? o.pos : 'a' in o ? o.a : travel ? travel[0] : null;
    if (!p) continue;
    const [a, b] = at(p[0], p[2]);
    g.beginPath();
    g.arc(a, b, 4.2, 0, Math.PI * 2);
    g.fillStyle = o.type === 'teleporter' ? '#9a6bff' : '#ff4d6d';
    g.fill();
    g.strokeStyle = '#2a1f5c';
    g.lineWidth = 1.5;
    g.stroke();
  }

  // Pins.
  for (const p of hole.pins ?? []) {
    const [x, y] = at(p[0], p[2]);
    g.beginPath();
    g.arc(x, y, 2.4, 0, Math.PI * 2);
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = '#d0342c';
    g.stroke();
  }
  // A boss's locks.
  for (const k of hole.boss?.locks ?? []) {
    const phase = k.orbit?.phase ?? 0,
      r = k.orbit?.radius ?? 0;
    const [a, b] = at(k.pos[0] + Math.cos(phase) * r, k.pos[2] + Math.sin(phase) * r);
    g.fillStyle = '#ffc531';
    g.strokeStyle = '#2a1f5c';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(a, b - 3, 2.6, Math.PI, 0);
    g.stroke();
    g.beginPath();
    g.rect(a - 4, b - 3, 8, 6.5);
    g.fill();
    g.stroke();
  }

  // The line a good shot takes, the tee and the flag.
  g.setLineDash([2, 4]);
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  g.lineWidth = 2;
  g.beginPath();
  hole.path.forEach((q, i) => {
    const [a, b] = at(q[0], q[2]);
    if (i) g.lineTo(a, b);
    else g.moveTo(a, b);
  });
  g.stroke();
  g.setLineDash([]);
  const [ta, tb] = at(tx, tz);
  g.beginPath();
  g.arc(ta, tb, 4, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.strokeStyle = '#2a1f5c';
  g.lineWidth = 1.6;
  g.stroke();
  const [ca, cb] = at(cx, cz);
  g.beginPath();
  g.arc(ca, cb, 3.6, 0, Math.PI * 2);
  g.fillStyle = '#1a1230';
  g.fill();
  g.strokeStyle = '#2a1f5c';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(ca, cb);
  g.lineTo(ca, cb - 15);
  g.stroke();
  g.beginPath();
  g.moveTo(ca, cb - 15);
  g.lineTo(ca + 9, cb - 11.5);
  g.lineTo(ca, cb - 8);
  g.closePath();
  g.fillStyle = '#ff4d6d';
  g.fill();
  g.stroke();
}

/** Corners of a box footprint turned by `yaw` (its x axis runs along (cos, -sin)). */
function box(x: number, z: number, sx: number, sz: number, yaw: number): Pt[] {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const ax: Pt = [c * (sx / 2), -s * (sx / 2)];
  const az: Pt = [s * (sz / 2), c * (sz / 2)];
  return [
    [x - ax[0] - az[0], z - ax[1] - az[1]],
    [x + ax[0] - az[0], z + ax[1] - az[1]],
    [x + ax[0] + az[0], z + ax[1] + az[1]],
    [x - ax[0] + az[0], z - ax[1] + az[1]],
  ];
}

/** Outline of a ribbon: its own edge lines, or its centreline widened. */
function ribbon(
  path: number[][],
  left: number[][] | undefined,
  right: number[][] | undefined,
  width: number,
): Pt[] {
  if (left?.length && right?.length)
    return [...left.map((p): Pt => [p[0], p[2]]), ...[...right].reverse().map((p): Pt => [p[0], p[2]])];
  if (path.length < 2) return [];
  const l: Pt[] = [],
    r: Pt[] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(path.length - 1, i + 1)];
    const dx = b[0] - a[0],
      dz = b[2] - a[2];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len,
      nz = dx / len;
    l.push([path[i][0] + (nx * width) / 2, path[i][2] + (nz * width) / 2]);
    r.push([path[i][0] - (nx * width) / 2, path[i][2] - (nz * width) / 2]);
  }
  return [...l, ...r.reverse()];
}

/** Lighten (k > 0) or darken (k < 0) a hex colour. */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const mix = (c: number) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}
