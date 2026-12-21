import * as THREE from 'three';
import { fbm, smoothstep } from '../noise';
import { plantModel } from '../props';
import { dress as wear } from '../surfaces';
import type { VistaOpts } from '../vistas';
import { hazeMaterial, type Haze } from './haze';
import { blossomTexture, nightOf, sakuraMaterial } from './material';
import { Mesher, cyl, puff, tube } from './mesher';
import { house, lantern, pagoda, paperLantern, shrine, torii } from './models';
import { azalea, bamboo, cedar, cherry, maple, mossRock, rngOf, type Model } from './trees';
import type { Valley } from './valley';

/**
 * Everything that stands in Sakura Valley: blossom trees framing the view, gates up the hill,
 * the pagoda, lanterns, the village across the lake, woods on the hills. Placed by rule, the same
 * every time for a hole: nothing tall inside the window to the hero view, nothing on the course.
 */

interface Put {
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  tint?: number;
}

/** The point of a line nearest to (x, z). */
function nearestOn(path: readonly (readonly number[])[], x: number, z: number): THREE.Vector3 {
  const best = new THREE.Vector3(x, 0, z);
  let d = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, , az] = path[i];
    const vx = path[i + 1][0] - ax,
      vz = path[i + 1][2] - az;
    const t = THREE.MathUtils.clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
    const e = Math.hypot(ax + vx * t - x, az + vz * t - z);
    if (e < d) {
      d = e;
      best.set(ax + vx * t, 0, az + vz * t);
    }
  }
  return best;
}

/** Blossom, in the shade and in the light: four trees, four pinks. */
const BLOSSOM: [string, string][] = [
  ['#d86a98', '#ffeef4'],
  ['#c95086', '#ffd9e6'],
  ['#d5608f', '#ffe2ec'],
  ['#e088ab', '#fff6f8'],
];

/** Half the angle (radians) kept clear of trees on either side of the way the player looks. */
const WINDOW = THREE.MathUtils.degToRad(23);

export interface Dress {
  group: THREE.Group;
  dispose: () => void;
}

export function dress(v: Valley, o: VistaOpts, haze: Haze): Dress {
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(t: T): T => {
    trash.push(t);
    return t;
  };
  const rand = rngOf(o.seed + 41);
  const range = (a: number, b: number): number => a + rand() * (b - a);
  const lo = o.detail < 1;
  const rich = o.detail >= 3;

  const wood = keep(sakuraMaterial({ roughness: 0.85 }));
  const petalMap = lo ? null : keep(blossomTexture());
  const petals = petalMap ? keep(sakuraMaterial({ roughness: 0.7, map: petalMap, soft: true })) : null;
  // Beyond about 90 m things wear the valley's own haze, like the hills they stand on.
  const farWood = keep(hazeMaterial(sakuraMaterial({ roughness: 0.85, key: 'F' }), haze, 'dress'));

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  /** Draws a model at every given place, in one call per part. */
  const place = (m: Model, list: Put[], how: { shadow?: 'near' | 'far'; far?: boolean } = {}): void => {
    if (!list.length) return;
    const parts: [THREE.BufferGeometry, THREE.Material][] = [[m.wood, how.far ? farWood : wood]];
    if (m.cards && petals && !how.far) parts.push([m.cards, petals]);
    for (const [geo, mat] of parts) {
      keep(geo);
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      keep(mesh);
      list.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, tint.setScalar(p.tint ?? 1));
      });
      mesh.receiveShadow = !how.far;
      if (mat !== petals) {
        mesh.castShadow = how.shadow === 'near';
        if (how.shadow === 'far') mesh.userData.farCaster = true;
      }
      group.add(mesh);
    }
  };

  /** The same for a plant modelled in Blender; the one grown in code stands in if it never loaded. */
  const plant = (
    name: string,
    colours: [string, string] | undefined,
    list: Put[],
    shadow: 'near' | 'far',
    plain: () => Model,
    size = 1,
  ): void => {
    if (!list.length) return;
    const parts = plantModel(name, 'sakura', colours);
    if (!parts) return place(plain(), list, { shadow });
    for (const p of parts) {
      const mesh = keep(new THREE.InstancedMesh(p.geo, p.mat, list.length));
      list.forEach((q, i) => {
        dummy.position.set(q.x, q.y, q.z);
        dummy.rotation.set(0, q.yaw, 0);
        dummy.scale.setScalar(q.s * size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, tint.setScalar(q.tint ?? 1));
      });
      mesh.receiveShadow = true;
      mesh.castShadow = shadow === 'near';
      if (shadow === 'far') mesh.userData.farCaster = true;
      group.add(mesh);
    }
  };

  // ── rules ────────────────────────────────────────────────────────────────────────────────
  /** Angle between the player's view from the tee and the way to (x, z); positive = right. */
  const offView = (x: number, z: number): number => {
    const dx = x - o.eye.x,
      dz = z - o.eye.y;
    return Math.atan2(o.view.x * dz - o.view.y * dx, o.view.x * dx + o.view.y * dz);
  };
  const dry = (x: number, z: number, margin: number): boolean => {
    const [a, b] = v.local(x, z);
    return v.lakeDepth(a, b) < -margin;
  };
  const taken: { x: number; z: number; r: number }[] = [];
  const roomFor = (x: number, z: number, r: number): boolean =>
    taken.every((t) => Math.hypot(t.x - x, t.z - z) > (t.r + r) * 0.8);
  const spot = (x: number, z: number, s = 1, sink = 0.05): Put => ({
    x,
    y: v.heightAt(x, z) - sink * s,
    z,
    yaw: rand() * Math.PI * 2,
    s,
    tint: range(0.92, 1.05),
  });
  /** Tries random places round the course, `near` to `far` metres from its middle. */
  const scatter = (
    want: number,
    near: number,
    far: number,
    r: number,
    ok: (x: number, z: number) => boolean,
    size: [number, number],
  ): Put[] => {
    const out: Put[] = [];
    for (let i = 0; i < want * 14 && out.length < want; i++) {
      const a = rand() * Math.PI * 2;
      // (Even cover: as many per square metre far out as close by.)
      const d = Math.sqrt(near * near + rand() * (far * far - near * near));
      const x = o.center.x + Math.cos(a) * (o.half.x + d);
      const z = o.center.y + Math.sin(a) * (o.half.y + d);
      const s = range(size[0], size[1]);
      if (o.keepOut(x, z, r * s) || !dry(x, z, 2) || !ok(x, z) || !roomFor(x, z, r * s)) continue;
      taken.push({ x, z, r: r * s });
      out.push(spot(x, z, s));
    }
    return out;
  };
  const beside = (x: number, z: number): boolean => Math.abs(offView(x, z)) > WINDOW;

  // ── landmarks (first, so the woods grow round them) ──────────────────────────────────────
  {
    const p = v.spot(v.pagodaSite.a, v.pagodaSite.b);
    taken.push({ x: p.x, z: p.z, r: 9 });
    place(pagoda(3), [{ ...p, yaw: -p.yaw + 0.5, s: 1.1 }], { shadow: 'far', far: true });

    // The way of the gates: a tunnel of torii climbing to a small shrine.
    const G = v.gateRoad;
    const gates: Put[] = [];
    const lamps: Put[] = [];
    const along = (d: number, side = 0): Put => {
      const q = v.spot(
        Math.cos(G.beta) * d - Math.sin(G.beta) * side,
        Math.sin(G.beta) * d + Math.cos(G.beta) * side,
      );
      taken.push({ x: q.x, z: q.z, r: 2.4 });
      // (A gate's opening looks along its z axis: down the road.)
      return { x: q.x, y: q.y - 0.1, z: q.z, yaw: Math.PI / 2 - q.yaw, s: 1 };
    };
    for (let d = G.from - 14, i = 0; d < G.to + 4; d += 5.2, i++) {
      gates.push({ ...along(d), s: i === 0 ? 1.75 : 1.3 });
      if (i % 3 === 1) for (const side of [-3.4, 3.4]) lamps.push({ ...along(d + 2.6, side), s: 1.2 });
    }
    place(torii(1), gates, { shadow: 'far' });
    place(lantern(2, !rich), lamps);
    place(shrine(1), [{ ...along(G.to + 12), s: 2.6 }], { shadow: 'far' });

    // The village on the far shore: little roofs along the water, lit windows at dusk.
    const homes: Put[] = [];
    for (let i = 0; i < (lo ? 16 : 34); i++) {
      const b = -78 + (i / 34) * 150 + range(-3, 3);
      let a = 190;
      while (a < 330 && v.lakeDepth(a, b) > -5) a += 2;
      a += range(0, 16);
      const q = v.spot(a, b);
      homes.push({
        x: q.x,
        y: q.y - 0.1,
        z: q.z,
        yaw: range(-0.4, 0.4) - v.yawA,
        s: range(1.5, 2.2),
        tint: range(0.9, 1.06),
      });
    }
    place(house(2, true), homes, { far: true });
  }

  // ── what the hole itself asks for, right by the green ────────────────────────────────────
  {
    const asked = (kind: string): Put[] =>
      o.hole.decor
        .filter((d) => d.kind === `sakura:${kind}`)
        .map((d) => {
          const [x, , z] = d.pos;
          // (Bamboo and stones stand on the green, the rest on the ground beside it.)
          const onGreen = kind === 'bamboo' || kind === 'stone';
          if (!onGreen) taken.push({ x, z, r: kind === 'torii' ? 2.6 : 0.8 });
          return {
            x,
            y: onGreen ? d.pos[1] : v.heightAt(x, z) - 0.05,
            z,
            yaw: (kind === 'torii' ? Math.PI / 2 : 0) - d.rotY,
            s: d.scale,
          };
        });
    place(torii(5), asked('torii'), { shadow: 'near' });
    place(lantern(3, lo), asked('lantern'), { shadow: 'near' });
    place(mossRock(9), asked('stone'), { shadow: 'near' });
    place(bamboo(5, true), asked('bamboo'), { shadow: 'near' });

    // Strings of paper lanterns over the green: two posts, a sagging rope, a lantern every metre.
    const lanterns: Put[] = [];
    const glows: THREE.Vector3[] = [];
    const ropes = new Mesher(7);
    for (const d of o.hole.decor) {
      if (d.kind !== 'sakura:string') continue;
      const half = d.scale;
      const top = d.pos[1] + 2.9;
      const at = (t: number, drop = 0): THREE.Vector3 =>
        new THREE.Vector3(
          d.pos[0] + Math.sin(d.rotY) * half * t,
          top - 0.55 * (1 - t * t) - drop,
          d.pos[2] + Math.cos(d.rotY) * half * t,
        );
      for (const t of [-1, 1]) {
        const p = at(t);
        const foot = v.heightAt(p.x, p.z) - 0.2;
        taken.push({ x: p.x, z: p.z, r: 0.5 });
        ropes
          .push()
          .move(p.x, foot, p.z) // (cyl() stands on its own base)
          .add(cyl(0.06, 0.05, p.y + 0.15 - foot, 8), '#3a2a28')
          .pop();
      }
      ropes.add(
        tube(
          [-1, -0.5, 0, 0.5, 1].map((t) => at(t)),
          0.014,
          4,
          12,
        ),
        '#2a2224',
      );
      const n = Math.max(3, Math.round(half * 2.1));
      for (let i = 0; i < n; i++) {
        const p = at(((i + 0.5) / n) * 2 - 1, 0.24);
        lanterns.push({ x: p.x, y: p.y, z: p.z, yaw: i, s: 1.05 });
      }
      glows.push(at(0, 0.5));
    }
    if (lanterns.length) {
      place({ wood: ropes.build(), height: 3, radius: 0 }, [{ x: 0, y: 0, z: 0, yaw: 0, s: 1 }]);
      place(paperLantern(1), lanterns);
    }
    // After sunset the lanterns light what is round them (a few real lights: the course's own).
    const dark = nightOf(o.theme.mood);
    if (dark > 0.5 && o.detail >= 2) {
      // (A stone lantern's light hangs a little towards the green: inside, it only burnt its own roof.)
      for (const p of asked('lantern')) {
        const at = new THREE.Vector3(p.x, p.y + 1.75 * p.s, p.z);
        const near = nearestOn(o.hole.path, p.x, p.z).setY(at.y);
        glows.push(at.add(near.sub(at).clampLength(0, 0.75)));
      }
      for (const p of glows.slice(0, 6)) {
        const L = new THREE.PointLight('#ff9d4a', 15 * dark, 10, 1.5);
        L.position.copy(p);
        group.add(L);
      }
    }
  }

  // ── blossom ──────────────────────────────────────────────────────────────────────────────
  const kinds = ['broad', 'twisted', 'weeping', 'young'] as const;
  const byKind: Put[][] = kinds.map(() => []);
  // Two old trees frame the picture, left and right, with their branches reaching in.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 24; k++) {
      const ang = Math.atan2(o.view.y, o.view.x) + side * THREE.MathUtils.degToRad(31 + (k % 8) * 2.2);
      const d = 11.5 + Math.floor(k / 8) * 2.5 + (side > 0 ? 2.5 : 0);
      const x = o.eye.x + Math.cos(ang) * d,
        z = o.eye.y + Math.sin(ang) * d;
      if (o.keepOut(x, z, 2.6) || !dry(x, z, 1)) continue;
      taken.push({ x, z, r: 3 });
      byKind[side < 0 ? 0 : 1].push({ ...spot(x, z, 1.05), yaw: side * 0.7 });
      break;
    }
  }
  const near = scatter(Math.round((lo ? 12 : 24) * o.density), 4, 30, 3.1, beside, [0.8, 1.15]);
  near.forEach((p, i) => byKind[[0, 1, 0, 2, 3, 1][i % 6]].push(p));
  kinds.forEach((k, i) =>
    plant(`cherry_${i + 1}`, BLOSSOM[i], byKind[i], 'near', () => cherry(k, 3 + i * 5, lo)),
  );

  // Low things close by: clipped azaleas, mossy stones, lanterns, a maple or two for contrast.
  const anywhere = (): boolean => true;
  const low = (n: number, far: number, r: number, size: [number, number]): Put[] =>
    scatter(Math.round(n * o.density), 0.5, far, r, anywhere, size);
  plant('rock_2', undefined, low(14, 16, 0.7, [0.6, 1.7]), 'near', () => mossRock(1), 0.5);
  plant('rock_3', undefined, low(10, 22, 0.8, [0.5, 2.2]), 'near', () => mossRock(4), 0.5);
  plant('azalea_1', ['#a81f5c', '#ff8fbe'], low(12, 14, 0.8, [0.7, 1.4]), 'near', () => azalea(1));
  plant('azalea_2', ['#c43a72', '#ffd0e2'], low(10, 18, 0.8, [0.6, 1.3]), 'near', () => azalea(2));
  place(lantern(1, lo), scatter(5, 0.2, 5, 0.6, anywhere, [0.8, 1.0]), { shadow: 'near' });
  plant(
    'maple_1',
    ['#8f1a16', '#ff7a30'],
    scatter(Math.round(5 * o.density), 4, 26, 1.7, beside, [0.9, 1.3]),
    'near',
    () => maple(2),
    1.1,
  );
  place(
    bamboo(2, !rich),
    scatter(
      Math.round(14 * o.density),
      7,
      40,
      1.3,
      (x, z) => {
        const [a] = v.local(x, z);
        return a < 4 && beside(x, z);
      },
      [0.9, 1.3],
    ),
    { shadow: 'far' },
  );

  // ── the middle distance ──────────────────────────────────────────────────────────────────
  const mid = scatter(
    Math.round((lo ? 24 : 64) * o.density),
    30,
    92,
    3.0,
    (x, z) => Math.abs(offView(x, z)) > WINDOW * 0.75,
    [0.9, 1.4],
  );
  plant(
    'cherry_5',
    BLOSSOM[0],
    mid.filter((_, i) => i % 3 !== 1),
    'far',
    () => cherry('broad', 23, true),
    1.15,
  );
  plant(
    'pine_2',
    ['#173c2c', '#5f9150'],
    mid.filter((_, i) => i % 3 === 1),
    'far',
    () => cedar(3, true),
    1.25,
  );

  // ── woods on the hills ───────────────────────────────────────────────────────────────────
  if (!lo) {
    const want = Math.round((rich ? 2600 : 1300) * o.density);
    const geo = keep(puff(1, rich ? 2 : 1, 0.8, 5, 0.34));
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = 0.5 + 0.5 * smoothstep(-0.6, 0.7, pos.getY(i));
      col.set([k * 0.96, k, k * (1.12 - 0.12 * k)], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = keep(
      wear(hazeMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), haze, 'woods'), 'moss', {
        size: 1.5,
        relief: 2,
        tone: 1.15,
      }),
    );
    const mesh = keep(new THREE.InstancedMesh(geo, mat, want));
    const GREENS = ['#4f8a46', '#6b9c4b', '#3f7447', '#86ab55', '#35664a'].map((c) => new THREE.Color(c));
    const PINKS = ['#f3b3c9', '#f9cfdc', '#e893b1'].map((c) => new THREE.Color(c));
    let n = 0;
    for (let i = 0; i < want * 5 && n < want; i++) {
      const a = rand() * Math.PI * 2;
      const d = 92 + Math.pow(rand(), 0.8) * 210;
      const [x, z] = v.world(Math.cos(a) * d, Math.sin(a) * d);
      const [va, vb] = v.local(x, z);
      if (v.lakeDepth(va, vb) > -3) continue;
      const y = v.heightAt(x, z);
      const up = y - v.groundY;
      // Woods thicken up the slopes and gather in groves on the flat.
      if (fbm(x * 0.03, z * 0.03, 2, 77) + smoothstep(2, 16, up) * 0.5 < 0.52) continue;
      if (Math.hypot(va - v.pagodaSite.a, vb - v.pagodaSite.b) < 11) continue;
      const pink = fbm(x * 0.045 + 9, z * 0.045, 3, 31) > 0.5 + 0.06 * rand();
      const s = range(2.2, 4.6) * (0.8 + d / 300);
      dummy.position.set(x, y + s * 0.42, z);
      dummy.rotation.set(0, rand() * 6.28, 0);
      dummy.scale.set(s, s * range(0.8, pink ? 1 : 1.5), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      const set = pink ? PINKS : GREENS;
      mesh.setColorAt(n, tint.copy(set[Math.floor(rand() * set.length)]).multiplyScalar(range(0.88, 1.08)));
      n++;
    }
    mesh.count = n;
    mesh.name = 'woods';
    group.add(mesh);
  }

  return {
    group,
    dispose: () => {
      for (const t of trash) t.dispose();
    },
  };
}
