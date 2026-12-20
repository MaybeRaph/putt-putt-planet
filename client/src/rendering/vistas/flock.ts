import * as THREE from 'three';
import { Mesher, lathe, sheet } from '../sakura/mesher';

/** Birds wheeling over a place: one instanced draw, flown and flapped in the vertex shader. */
export interface Flock {
  mesh: THREE.InstancedMesh;
  update: (time: number) => void;
  dispose: () => void;
}

/**
 * `geo` has its body along x and its wings along z. Each bird circles `centre` at its own radius
 * (between the two given), height and pace.
 */
export function buildFlock(
  geo: THREE.BufferGeometry,
  n: number,
  centre: THREE.Vector3,
  radius: [number, number],
  size: number,
  rand: () => number,
): Flock {
  const time = { value: 0 };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // The matrix carries no turn or size, only numbers: where, how far out, how fast, which phase.
        vec3 bC = instanceMatrix[3].xyz; float bR = instanceMatrix[0].x; float bW = instanceMatrix[1].y; float bP = instanceMatrix[2].z;
        float bA = bP + uTime * bW;
        float beat = sin(uTime * 6.5 + bP * 9.0) * smoothstep(-0.2, 0.5, sin(uTime * 0.5 + bP * 5.0));
        float wing = abs(transformed.z);
        transformed.y += wing * wing * (0.12 + 0.55 * beat) * ${size.toFixed(2)};
        transformed *= ${size.toFixed(2)};
        float bank = 0.35 * sign(bW); float cb = cos(bank), sb = sin(bank);
        transformed.yz = vec2(transformed.y * cb - transformed.z * sb, transformed.y * sb + transformed.z * cb);
        float h = -bA - 1.5708 * sign(bW); float ch = cos(h), sh = sin(h);
        transformed = vec3(ch * transformed.x + sh * transformed.z, transformed.y, -sh * transformed.x + ch * transformed.z);
        transformed += bC + vec3(cos(bA) * bR, sin(uTime * 0.31 + bP * 3.0) * 1.6, sin(bA) * bR);`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;`,
      )
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);');
  };
  mat.customProgramCacheKey = () => `flock${size}`;
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const r = radius[0] + rand() * (radius[1] - radius[0]);
    m.set(
      r,
      0,
      0,
      centre.x + (rand() - 0.5) * 14,
      0,
      (rand() < 0.5 ? -1 : 1) * (4.2 / r),
      0,
      centre.y + (rand() - 0.3) * 9,
      0,
      0,
      rand() * 6.28,
      centre.z + (rand() - 0.5) * 14,
      0,
      0,
      0,
      1,
    );
    mesh.setMatrixAt(i, m);
  }
  mesh.frustumCulled = false;
  mesh.name = 'flock';
  return {
    mesh,
    update: (t) => (time.value = t),
    dispose: () => {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}

/** A white bird: body along x, wings along z; the shader above flaps them by how far out they are. */
export function bird(body: string, tip: string): THREE.BufferGeometry {
  const m = new Mesher(5);
  m.add(
    lathe(
      [
        [0.005, -0.42],
        [0.07, -0.2],
        [0.085, 0.05],
        [0.05, 0.28],
        [0.004, 0.42],
      ],
      8,
    ).rotateZ(-Math.PI / 2),
    body,
  );
  for (const s of [-1, 1])
    m.add(
      sheet(2, 6, (u, v) => {
        const k = s > 0 ? v : 1 - v;
        const c = 0.17 * (1 - k * 0.75);
        return [(0.5 - u) * 2 * c - 0.14 * k * k, 0.03, s * (0.04 + k * 0.95)];
      }),
      (p, _n, out) => out.set(Math.abs(p.z) > 0.72 ? tip : body),
    );
  return m.build();
}
