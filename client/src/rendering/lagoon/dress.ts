import * as THREE from 'three';
import { nightOf } from '../sakura/material';
import type { Haze } from '../sakura/haze';
import { Mesher, cyl, puff, tube } from '../sakura/mesher';
import { paperLantern } from '../sakura/models';
import { bird, buildFlock } from '../vistas/flock';
import { Stage, type Put } from '../vistas/stage';
import type { VistaOpts } from '../vistas';
import type { Isles } from './isles';
import * as M from './models';

/**
 * Everything that stands on and round the islet: palms leaning into the picture, boats pulled up
 * on the sand, the village on stilts, limestone stacks and what the hole itself asks for.
 */
export function dress(
  v: Isles,
  o: VistaOpts,
  haze: Haze,
): { group: THREE.Group; update: (t: number) => void; dispose: () => void } {
  const S = new Stage(o, v.heightAt, haze, 71);
  const { lo, rich, rand } = S;
  /** On the islet, at least `m` metres above the waterline. */
  const ashore =
    (m: number) =>
    (x: number, z: number): boolean =>
      v.shore(x, z) < -m;
  const put = (a: number, b: number, yaw: number, s: number, y?: number): Put => {
    const [x, z] = v.world(a, b);
    return { x, y: y ?? v.heightAt(x, z) - 0.1, z, yaw, s, tint: S.range(0.94, 1.05) };
  };

  // ── out in the lagoon ────────────────────────────────────────────────────────────────────
  v.stacks.forEach((k, i) => {
    const geo = M.stack(i + 1, k.r, k.h, lo);
    S.place({ wood: geo, height: k.h, radius: k.r }, [{ ...put(k.a, k.b, i * 1.7, 1, v.seaY), tint: 1 }], {
      far: true,
    });
  });
  {
    // Their jungle crowns: clumps of green all over the tops.
    const crowns: Put[] = [];
    v.stacks.forEach((k) => {
      const n = lo ? 5 : Math.round(8 + k.r * 1.1);
      for (let i = 0; i < n; i++) {
        const a = rand() * 6.28,
          d = Math.sqrt(rand()) * k.r * 0.46;
        crowns.push(
          put(
            k.a + Math.cos(a) * d,
            k.b + Math.sin(a) * d * 0.8,
            rand() * 6,
            S.range(1.5, 3.1),
            v.seaY + k.h * (0.97 - 0.13 * (d / (k.r * 0.46)) ** 2) - 1.4,
          ),
        );
      }
    });
    const m = new Mesher(4);
    m.add(puff(1, 2, 0.78, 5, 0.2), { top: '#79b548', bottom: '#1f5c38', y0: -0.6, y1: 0.7 });
    S.place({ wood: m.build(), height: 1, radius: 1 }, crowns, { far: true });
  }
  // Palms and bushes on the other islets.
  {
    const far: Put[][] = [[], []];
    const green: Put[] = [];
    v.motus.forEach((m) => {
      const n = Math.round((lo ? 3 : 8) * (m.r / 14));
      for (let i = 0; i < n * 3; i++) {
        const a = rand() * 6.28,
          d = Math.sqrt(rand()) * m.r * 0.72;
        const p = put(
          m.a + Math.cos(a) * d,
          m.b + Math.sin(a) * d,
          -a + S.range(-0.7, 0.7) + v.yawOf(0),
          S.range(0.9, 1.4),
        );
        if (p.y < v.seaY + 0.45) continue;
        if (i < n) far[i % 2].push(p);
        else green.push({ ...p, s: S.range(1.2, 2.4) });
      }
    });
    S.place(M.palm(5, 0.5, !rich), far[0], { far: true });
    S.place(M.palm(8, 0.25, !rich), far[1], { far: true });
    S.place(M.jungle(4), green, { far: true });
  }
  // The village: a boardwalk running out from a sandbank, huts on either hand.
  {
    const W = v.village;
    const walk: Put[] = [],
      huts: Put[] = [];
    const c = Math.cos(W.beta),
      s = Math.sin(W.beta);
    const yaw = v.yawOf(W.beta);
    const across = (d: number, side: number): [number, number] => [
      W.a + c * d - s * side,
      W.b + s * d + c * side,
    ];
    for (let i = 0; i < 15; i++) walk.push(put(...across(i * 4 - 6, 0), yaw, 1, v.seaY));
    for (let i = 0; i < 5; i++)
      for (const side of [-1, 1]) {
        const d = 3 + i * 10.5 + (side > 0 ? 4 : 0);
        huts.push({
          ...put(
            ...across(d, side * 7.4),
            yaw + (side * Math.PI) / 2 + S.range(-0.1, 0.1),
            S.range(0.95, 1.12),
            v.seaY,
          ),
        });
        if (i % 2 === 0) walk.push(put(...across(d, side * 2.7), yaw + Math.PI / 2, 1, v.seaY));
      }
    S.place(M.boardwalk(2), walk, { far: true });
    S.place(M.bungalow(3), huts, { far: true, shadow: 'far' });
  }
  S.place(
    M.sailboat(1),
    [put(150 + v.reach, 38, 0.6, 1.2, v.seaY - 0.2), put(118 + v.reach, -44, 2.4, 1, v.seaY - 0.2)],
    { far: true },
  );
  S.place(
    M.sailboat(2),
    [put(205 + v.reach, -18, -0.5, 1.3, v.seaY - 0.2), put(-140, 90, 1, 1.2, v.seaY - 0.2)],
    { far: true },
  );

  // ── what the hole itself asks for ────────────────────────────────────────────────────────
  const torches = S.asked('lagoon:torch');
  const dark = nightOf(o.theme.mood);
  {
    S.place(M.torch(1), torches, { shadow: 'near' });
    S.place(
      M.arch(2),
      S.asked('lagoon:arch').map((p) => ({ ...p, yaw: Math.PI / 2 + p.yaw })),
      { shadow: 'near' },
    );
    const arms = S.asked('lagoon:tentacle', 0);
    S.place(
      M.tentacle(1),
      arms.filter((_, i) => i % 2 === 0),
      { shadow: 'near' },
    );
    S.place(
      M.tentacle(2),
      arms.filter((_, i) => i % 2 === 1),
      { shadow: 'near' },
    );
    S.place(M.parasol(1), S.asked('lagoon:parasol'), { shadow: 'near' });

    // Strings of lanterns and shells between two bamboo poles.
    const lights: Put[] = [];
    const glows: THREE.Vector3[] = [];
    const ropes = new Mesher(7);
    for (const { half, at, foot } of S.strung('lagoon:string', 2.9, 0.55)) {
      for (const t of [-1, 1]) {
        const p = at(t),
          y = foot(t);
        ropes
          .push()
          .move(p.x, y, p.z)
          .add(cyl(0.06, 0.05, p.y + 0.15 - y, 8), M.wood('#c0924e'))
          .pop();
      }
      ropes.add(
        tube(
          [-1, -0.5, 0, 0.5, 1].map((t) => at(t)),
          0.014,
          4,
          12,
        ),
        '#efe2c2',
      );
      const n = Math.max(3, Math.round(half * 2.1));
      for (let i = 0; i < n; i++) {
        const p = at(((i + 0.5) / n) * 2 - 1, 0.24);
        lights.push({ x: p.x, y: p.y, z: p.z, yaw: i, s: 1.05 });
      }
      glows.push(at(0, 0.5));
    }
    if (lights.length) {
      S.place({ wood: ropes.build(), height: 3, radius: 0 }, [{ x: 0, y: 0, z: 0, yaw: 0, s: 1 }]);
      S.place(paperLantern(1), lights);
    }
    if (dark > 0.5 && o.detail >= 2) {
      for (const p of torches) glows.push(new THREE.Vector3(p.x, p.y + 2 * p.s, p.z));
      for (const p of glows.slice(0, 6)) {
        const L = new THREE.PointLight('#ff9a42', 13 * dark, 9, 1.5);
        L.position.copy(p);
        S.group.add(L);
      }
    }
  }

  // ── the islet ────────────────────────────────────────────────────────────────────────────
  const kinds: Put[][] = [[], [], []];
  {
    // Two palms frame the picture: they lean in over it from either side.
    const right = Math.atan2(o.view.x, -o.view.y); // (yaw that turns +x to the player's left)
    const f = S.frame(1.2, ashore(0.4));
    if (f.left) kinds[0].push({ ...f.left, yaw: right + Math.PI + 0.5, s: 1.02 });
    if (f.right) kinds[1].push({ ...f.right, yaw: right - 0.45, s: 1.0 });
  }
  // The rest lean out to sea, away from the course, as palms on a beach do.
  S.scatter(lo ? 9 : 21, 2.5, 26, 1.5, (x, z) => S.beside(x, z) && v.shore(x, z) < 0.2, [0.85, 1.2]).forEach(
    (p, i) => {
      const out = Math.atan2(p.z - v.cz, p.x - v.cx);
      kinds[i % 3].push({ ...p, yaw: -out + S.range(-0.9, 0.9) });
    },
  );
  S.place(M.palm(1, 0.62, lo), kinds[0], { shadow: 'near' });
  S.place(M.palm(2, 0.42, lo), kinds[1], { shadow: 'near' });
  S.place(M.palm(3, 0.2, lo), kinds[2], { shadow: 'near' });

  const beach = (x: number, z: number): boolean => {
    const s = v.shore(x, z);
    return s > -4.5 && s < -0.6;
  };
  S.place(
    M.canoe(1),
    S.scatter(2, 1.5, 20, 1.9, beach, [0.95, 1.05]).map((p) => ({ ...p, y: p.y - 0.02 })),
    { shadow: 'near' },
  );
  S.place(
    M.canoe(2),
    S.scatter(
      1,
      1.5,
      22,
      1.9,
      (x, z) => S.beside(x, z) && v.shore(x, z) > 2 && v.shore(x, z) < 8,
      [1, 1],
    ).map((p) => ({ ...p, y: v.seaY - 0.16 })),
    { shadow: 'near' },
  );
  S.place(
    M.parasol(2),
    S.scatter(2, 2, 14, 1.8, (x, z) => ashore(1.5)(x, z) && S.beside(x, z), [0.95, 1.05]),
    { shadow: 'near' },
  );
  S.place(M.surfboard(1), S.scatter(2, 1, 12, 0.5, ashore(1), [0.9, 1.05]), { shadow: 'near' });
  S.place(M.surfboard(2), S.scatter(1, 1, 12, 0.5, ashore(1), [0.9, 1.05]), { shadow: 'near' });
  S.place(
    M.driftwood(1),
    S.scatter(4, 0.8, 18, 1.3, (x, z) => v.shore(x, z) < 0.4, [0.7, 1.15]),
    { shadow: 'near' },
  );
  for (const k of [1, 2, 3])
    S.place(
      M.boulder(k),
      S.scatter(5, 1, 24, 1.2, (x, z) => v.shore(x, z) < 5 && (S.beside(x, z) || v.shore(x, z) < 2), [
        0.55,
        k === 2 ? 2.1 : 1.4,
      ]),
      { shadow: 'near' },
    );
  // Woods floor: big leaves and flowers, thicker away from the green.
  const inland = ashore(2.5);
  S.place(M.jungle(1), S.scatter(16, 0.9, 24, 0.75, inland, [0.75, 1.5]), { shadow: 'near' });
  S.place(M.jungle(2, '#ff4f74'), S.scatter(11, 0.8, 16, 0.75, inland, [0.75, 1.25]), { shadow: 'near' });
  S.place(M.jungle(3, '#ffb03a'), S.scatter(9, 0.8, 18, 0.75, inland, [0.75, 1.25]), { shadow: 'near' });
  S.place(M.tuft(1), S.scatter(lo ? 30 : 110, 0.35, 22, 0.25, ashore(1.4), [0.7, 1.3]));
  S.place(M.tuft(2), S.scatter(lo ? 20 : 80, 0.35, 12, 0.25, ashore(1.4), [0.6, 1.1]));
  S.place(
    M.starfish(1),
    S.scatter(7, 0.4, 12, 0.3, (x, z) => v.shore(x, z) > -5 && v.shore(x, z) < 2.5, [0.8, 1.4]),
  );
  S.place(M.shell(1), S.scatter(9, 0.3, 12, 0.25, ashore(0.4), [0.8, 1.5]));
  if (!lo)
    for (const k of [1, 2, 3, 5]) {
      const reef = (x: number, z: number): boolean =>
        v.shore(x, z) > 4 && v.shore(x, z) < 40 && v.heightAt(x, z) < v.seaY - 0.65;
      S.place(
        M.coral(k),
        S.scatter(14, 4, 44, 0.7, reef, [0.6, 1.3]).map((p) => ({
          ...p,
          s: Math.min(p.s, (v.seaY - p.y) * 1.05),
        })),
      );
    }

  const birds = lo
    ? null
    : buildFlock(
        bird('#ffffff', '#3c4450'),
        11,
        new THREE.Vector3(v.cx + o.view.x * 46, v.groundY + 17, v.cz + o.view.y * 46),
        [9, 34],
        1.25,
        rand,
      );
  if (birds) S.group.add(birds.mesh);
  return {
    group: S.group,
    update: (t) => birds?.update(t),
    dispose: () => {
      S.dispose();
      birds?.dispose();
    },
  };
}
