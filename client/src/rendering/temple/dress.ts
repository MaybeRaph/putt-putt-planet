import * as THREE from 'three';
import type { Haze } from '../sakura/haze';
import { nightOf } from '../sakura/material';
import { Mesher, cyl, puff, tube } from '../sakura/mesher';
import type { VistaOpts } from '../vistas';
import { bird, buildFlock } from '../vistas/flock';
import { Stage, type Plant, type Put } from '../vistas/stage';
import { buildFalls, type Fall } from './falls';
import * as M from './models';
import type { Crag, Summit } from './summit';

/**
 * Everything that stands on the crag and in the clouds round it: bent pines framing the picture,
 * the forest of pillars, the great temple, rocks that float, and what the hole itself asks for.
 */
export function dress(
  v: Summit,
  o: VistaOpts,
  haze: Haze,
): { group: THREE.Group; update: (t: number) => void; dispose: () => void } {
  const S = new Stage(o, v.heightAt, haze, 83);
  const { lo, rich, rand } = S;
  const put = (a: number, b: number, y: number, yaw: number, s = 1): Put => {
    const [x, z] = v.world(a, b);
    return { x, y, z, yaw, s, tint: S.range(0.95, 1.04) };
  };

  // ── out in the clouds ────────────────────────────────────────────────────────────────────
  const farPines: Put[][] = [[], []];
  const bushes: Put[] = [];
  const stand = (c: Crag, seed: number): void => {
    const P = M.pillar(seed, c.r, c.h, lo);
    const spot = put(c.a, c.b, v.cloudY, 0);
    S.place({ wood: P.geo, height: c.h, radius: c.r }, [{ ...spot, tint: 1 }], { far: true });
    // Pines on its head, and bushes clinging to its ledges.
    const top = v.cloudY + c.h + 0.2;
    const n = lo ? 3 : Math.round(2 + c.r * 0.7);
    for (let i = 0; i < n; i++) {
      const th = rand() * 6.28,
        d = Math.sqrt(rand()) * 0.62 * P.face(th, 0.93);
      const x = spot.x + Math.cos(th) * d,
        z = spot.z + Math.sin(th) * d;
      if (c === v.seat || c === v.wall) continue;
      farPines[i % 2].push({ x, y: top - 0.25, z, yaw: rand() * 6.28, s: S.range(0.8, 1.35) });
      bushes.push({
        x: x + S.range(-1, 1),
        y: top - 0.2,
        z: z + S.range(-1, 1),
        yaw: i,
        s: S.range(0.9, 1.8),
      });
    }
    for (let i = 0; i < (lo ? 0 : 3 + c.h * 0.28); i++) {
      const th = rand() * 6.28,
        t = S.range(0.25, 0.94);
      const d = P.face(th, t) * 0.97;
      const p: Put = {
        x: spot.x + Math.cos(th) * d,
        y: v.cloudY + t * c.h,
        z: spot.z + Math.sin(th) * d,
        yaw: -th,
        s: S.range(0.7, 1.5),
      };
      if (i % 4 === 0) farPines[1].push({ ...p, s: S.range(0.5, 0.8) });
      else bushes.push(p);
    }
  };
  v.crags.forEach((c, i) => stand(c, i + 1));
  stand(v.seat, 41);
  stand(v.wall, 43);

  const falls: Fall[] = [];
  // The great temple on its crag, with a pavilion and pines at its feet.
  {
    const top = v.cloudY + v.seat.h;
    S.place(
      M.greatTemple(1, rich),
      [{ ...put(v.seat.a + 1.5, v.seat.b, top + 1.0, v.yawOf(Math.PI)), tint: 1 }],
      { far: true },
    );
    for (let i = 0; i < 11; i++) {
      const a = 0.35 + (i / 10) * (Math.PI * 2 - 0.7);
      const p = put(
        v.seat.a - Math.cos(a) * 16.2,
        v.seat.b + Math.sin(a) * 16.2,
        top - 0.4,
        i * 1.9,
        S.range(1.1, 1.7),
      );
      farPines[i % 2].push(p);
    }
  }
  // The cliff with the falls: a pavilion at the brink, two long veils of water.
  {
    const W = v.wall;
    const top = v.cloudY + W.h;
    const out = Math.atan2(W.b, W.a) + Math.PI; // towards the course
    const face = W.r * 0.93;
    const beside = (along: number, depth: number): [number, number] => [
      W.a + Math.cos(out) * depth - Math.sin(out) * along,
      W.b + Math.sin(out) * depth + Math.cos(out) * along,
    ];
    S.place(M.pavilion(3), [put(...beside(1, face * 0.62), top + 0.6, v.yawOf(out), 2.0)], { far: true });
    for (let i = 0; i < 16; i++) {
      const p = put(
        ...beside(S.range(-0.8, 0.8) * W.r, S.range(-0.5, 0.6) * W.r),
        top - 0.3,
        i * 2.1,
        S.range(1.3, 2.2),
      );
      farPines[i % 2].push(p);
    }
    for (const [along, width, drop] of [
      [-11, 5.5, 0.96],
      [12.5, 3.4, 0.9],
    ]) {
      const [x, z] = v.world(...beside(along, face * 1.04));
      falls.push({ x, z, top: top - 0.6, bottom: top - W.h * drop, width, yaw: v.yawOf(out) });
    }
  }
  // Smaller pavilions on two of the pillars.
  S.place(
    M.pavilion(4),
    [v.crags[2], v.crags[8], v.crags[17]].map((c) =>
      put(c.a, c.b, v.cloudY + c.h + 0.5, rand() * 1.5, c.r * 0.13),
    ),
    { far: true },
  );

  // Rocks that float, bobbing slowly.
  const drift: { g: THREE.Group; y: number; k: number }[] = [];
  {
    const at: [number, number, number, number][] = [
      // beta (degrees), metres out, height over the ground, size
      [-17, 46, 8.5, 3.6],
      [13, 62, 13, 5],
      [-38, 60, 13, 4.6],
      [34, 44, 7.5, 3.2],
      [62, 66, 15, 5.4],
      [-74, 48, 10, 3.8],
      [120, 52, 10, 4.4],
      [-140, 56, 12, 4.8],
    ];
    at.slice(0, lo ? 4 : 8).forEach(([beta, rho, up, r], i) => {
      const a = THREE.MathUtils.degToRad(beta);
      const d = rho + v.reach;
      const p = put(Math.cos(a) * d, Math.sin(a) * d, v.groundY + up, rand() * 6);
      drift.push({ g: S.single(floating(i + 1, r, i % 3 === 1), p), y: p.y, k: i * 1.7 });
    });
  }

  // ── the crag ─────────────────────────────────────────────────────────────────────────────
  // Its cliff: blocks of rock all along the edge.
  for (const k of [1, 2, 3])
    S.place(
      M.buttress(k),
      v
        .edge(2.1, 0.55)
        .filter((p, i) => i % 3 === k - 1 && !o.keepOut(p.x, p.z, 0.6))
        .map((p) => {
          const ahead = !S.beside(p.x, p.z);
          return {
            x: p.x,
            y: v.groundY + (ahead ? S.range(-0.55, -0.1) : S.range(-0.4, 0.45)),
            z: p.z,
            yaw: rand() * 6.28,
            s: S.range(0.85, 1.3),
            tint: S.range(0.92, 1.05),
          };
        }),
      { shadow: 'near' },
    );
  const top =
    (m: number) =>
    (x: number, z: number): boolean =>
      v.rim(x, z) < -m;

  // ── what the hole itself asks for ────────────────────────────────────────────────────────
  const fires = S.asked('temple:brazier');
  const dark = nightOf(o.theme.mood);
  const gates = S.asked('temple:gate');
  S.place(
    M.moonGate(1),
    gates.map((p) => ({ ...p, yaw: Math.PI / 2 + p.yaw, tint: 1 })),
    { shadow: 'near' },
  );
  S.place(M.brazier(1), fires, { shadow: 'near' });
  const cols = S.asked('temple:column');
  S.place(
    M.column(1),
    cols.filter((_, i) => i % 2 === 1),
    { shadow: 'near' },
  );
  S.place(
    M.column(2),
    cols.filter((_, i) => i % 2 === 0),
    { shadow: 'near' },
  );
  {
    const m = new Mesher(9);
    const line = (pts: THREE.Vector3[], yaw: number, n: number, size: number): void => {
      const c = new THREE.CatmullRomCurve3(pts);
      m.add(tube(pts, 0.012, 4, 14), '#e9e0cc');
      for (let i = 0; i < n; i++) {
        const p = c.getPointAt((i + 0.5) / n);
        M.prayerFlag(m, p, yaw, size, M.FLAGS[i % 5], i);
      }
    };
    let any = false;
    for (const { half, yaw, at, foot } of S.strung('temple:flags', 3.0, 0.5)) {
      any = true;
      for (const t of [-1, 1]) {
        const p = at(t),
          y = foot(t);
        m.push().move(p.x, y, p.z);
        m.add(
          cyl(0.065, 0.05, p.y + 0.2 - y, 8),
          (q, _n, out) => out.set((q.y * 1.4) % 1 > 0.88 ? '#e3b04b' : '#a2452f'),
          { gloss: 0.4 },
        );
        m.at(0, p.y + 0.2 - y, 0, () =>
          m.add(puff(0.09, 1, 1, 1, 0), '#e3b04b', { metal: 0.85, gloss: 0.6 }),
        );
        m.pop();
      }
      line(
        [-1, -0.5, 0, 0.5, 1].map((t) => at(t)),
        yaw + Math.PI / 2,
        Math.max(5, Math.round(half * 4.4)),
        0.36,
      );
    }
    if (any)
      S.place({ wood: m.build(), height: 3, radius: 0 }, [{ x: 0, y: 0, z: 0, yaw: 0, s: 1 }], {
        shadow: 'near',
      });
  }
  if (dark > 0.5 && o.detail >= 2)
    for (const p of fires.slice(0, 6)) {
      const L = new THREE.PointLight('#ff9340', 14 * dark, 9, 1.5);
      L.position.set(p.x, p.y + 1.5 * p.s, p.z);
      S.group.add(L);
    }

  // Pines. Two frame the picture and lean over it; the rest bend with the wind at the brink.
  const kinds: Put[][] = [[], [], []];
  {
    const right = Math.atan2(o.view.x, -o.view.y);
    const f = S.frame(1.9, top(0.8));
    if (f.left) kinds[0].push({ ...f.left, yaw: right + Math.PI + 0.35, s: 1.12 });
    if (f.right) kinds[1].push({ ...f.right, yaw: right - 0.35, s: 1.08 });
    S.scatter(lo ? 7 : 15, 2.4, 22, 2.0, (x, z) => S.beside(x, z) && top(0.9)(x, z), [0.75, 1.25]).forEach(
      (p, i) => {
        const out = Math.atan2(p.z - v.cz, p.x - v.cx);
        kinds[i % 3].push({ ...p, yaw: -out + S.range(-0.8, 0.8) });
      },
    );
  }
  S.place(M.pine(1, 0.55, lo), kinds[0], { shadow: 'near' });
  S.place(M.pine(2, 0.4, lo), kinds[1], { shadow: 'near' });
  S.place(M.pine(3, 0.2, lo), kinds[2], { shadow: 'near' });
  S.place(M.pine(4, 0.35, true), farPines[0], { far: true });
  S.place(M.pine(5, 0.15, true), farPines[1], { far: true });
  S.place(M.shrub(6), bushes, { far: true });

  // Balustrade along the brink at the sides; rocks, columns and azaleas in the garden.
  {
    const rail: Put[] = [];
    for (const p of v.edge(3.05, -0.75)) {
      const off = Math.abs(S.offView(p.x, p.z));
      if (off < 0.42 || off > 1.5 || o.keepOut(p.x, p.z, 1.6) || !S.roomFor(p.x, p.z, 1.2) || rand() < 0.3)
        continue;
      // Along the edge: find its way there from the slope of the rim.
      const gx = v.rim(p.x + 0.3, p.z) - v.rim(p.x - 0.3, p.z),
        gz = v.rim(p.x, p.z + 0.3) - v.rim(p.x, p.z - 0.3);
      rail.push({
        x: p.x,
        y: v.heightAt(p.x, p.z) - 0.06,
        z: p.z,
        yaw: -Math.atan2(gz, gx),
        s: 1,
        lean: S.range(-0.03, 0.03),
      });
      S.taken.push({ x: p.x, z: p.z, r: 1.3 });
    }
    S.place(M.balustrade(1), rail, { shadow: 'near' });
  }
  S.place(
    M.column(3),
    S.scatter(3, 1.5, 14, 0.9, (x, z) => S.beside(x, z) && top(1.4)(x, z), [0.9, 1.1]),
    { shadow: 'near' },
  );
  S.place(
    M.column(4),
    S.scatter(2, 1.5, 14, 0.9, (x, z) => S.beside(x, z) && top(1.4)(x, z), [0.9, 1.15]),
    { shadow: 'near' },
  );
  for (const k of [1, 2, 3])
    S.place(M.rock(k), S.scatter(5, 0.9, 20, 1.1, top(1), [0.5, 1.25]), { shadow: 'near' });
  S.place(M.shrub(1, '#ef5f8c'), S.scatter(12, 0.7, 15, 0.6, top(1), [0.7, 1.3]), { shadow: 'near' });
  S.place(M.shrub(2, '#f7f0fa'), S.scatter(9, 0.7, 15, 0.6, top(1), [0.7, 1.2]), { shadow: 'near' });
  S.place(M.shrub(3), S.scatter(14, 0.7, 20, 0.6, top(0.8), [0.7, 1.5]), { shadow: 'near' });

  const water = buildFalls(falls, o.theme, v.cloudY);
  S.group.add(water.mesh);
  const cranes = lo
    ? null
    : buildFlock(
        bird('#ffffff', '#2c3038'),
        9,
        new THREE.Vector3(v.cx + o.view.x * 52, v.groundY + 15, v.cz + o.view.y * 52),
        [12, 38],
        1.5,
        rand,
      );
  if (cranes) S.group.add(cranes.mesh);
  return {
    group: S.group,
    update: (t) => {
      cranes?.update(t);
      water.update(t);
      for (const { g, y, k } of drift) g.position.y = y + Math.sin(t * 0.32 + k) * 0.7;
    },
    dispose: () => {
      S.dispose();
      water.dispose();
      cranes?.dispose();
    },
  };
}

/** A floating rock with little pines on it, and a pavilion if asked. */
function floating(seed: number, r: number, house: boolean): Plant {
  const m = M.floater(seed, r);
  const n = house ? 3 : 5;
  for (let i = 0; i < n; i++) {
    const a = i * 2.2 + seed,
      d = r * (house ? 0.66 : 0.12 + 0.12 * i);
    M.littlePine(
      m,
      Math.cos(a) * d,
      0.02 * r,
      Math.sin(a) * d,
      r * (0.17 + 0.05 * ((i * 7 + seed) % 3)),
      seed + i,
    );
  }
  if (house) {
    m.push()
      .move(0, 0.06 * r, 0)
      .scale(r * 0.17);
    M.pavilion(seed, m);
    return { wood: m.build(), height: r, radius: r };
  }
  return { wood: m.build(), height: r, radius: r };
}
