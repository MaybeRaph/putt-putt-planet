import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CaseId } from '@ppp/shared';

/**
 * What sets a world's case apart from the plain carry case (case3d.ts): fittings laid over the same
 * shell, so the lid, latches and opening work the same for every case.
 */
export interface TrimBench {
  /** The bottom half, and the lid (both with the seam at y = 0). */
  root: THREE.Object3D;
  lid: THREE.Object3D;
  /** The carry handle's group and the line its grip follows. */
  handle: THREE.Object3D;
  grip: THREE.Curve<THREE.Vector3>;
  /** Width, depth, bottom height, lid height. */
  size: { W: number; D: number; HB: number; HL: number };
  own: <T extends { dispose(): void }>(x: T) => T;
  mesh: (geo: THREE.BufferGeometry, mat: THREE.Material, parent?: THREE.Object3D) => THREE.Mesh;
}

/** The metal of the corner guards and latches, where it is not chrome. */
export const CASE_METAL: Partial<Record<CaseId, string>> = { lagoon: '#e2b96a', temple: '#ffc83d' };

export function trimCase(id: CaseId, b: TrimBench): void {
  if (id === 'lagoon') trimLagoon(b);
  else if (id === 'temple') trimTemple(b);
}

/** A closed line round the case, `out` beyond its sides. */
function roundTheCase(b: TrimBench, out: number, y: number): THREE.CatmullRomCurve3 {
  const { W, D } = b.size;
  const r = 0.1 + out;
  const x = W / 2 + out - r,
    z = D / 2 + out - r;
  const pts: THREE.Vector3[] = [];
  const corners: [number, number, number][] = [
    [x, z, 0],
    [-x, z, 1],
    [-x, -z, 2],
    [x, -z, 3],
  ];
  for (const [cx, cz, q] of corners)
    for (let k = 0; k <= 4; k++) {
      const a = (q + k / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r));
    }
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.1);
}

/** Lagoon: a sea chest. Rope round it, teak boards on the lid, two scallop shells. */
function trimLagoon(b: TrimBench): void {
  const { W, D, HB, HL } = b.size;
  const rope = (along: number): THREE.Material => {
    const tex = b.own(ropeTex());
    tex.repeat.set(Math.round(along * 14), 1);
    return b.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  };
  const band = (y: number, parent: THREE.Object3D) => {
    const line = roundTheCase(b, 0.02, y);
    b.mesh(new THREE.TubeGeometry(line, 220, 0.034, 10, true), rope(line.getLength()), parent);
  };
  band(HL * 0.55, b.lid);
  band(-HB * 0.62, b.root);
  b.mesh(new THREE.TubeGeometry(b.grip, 48, 0.043, 12), rope(0.7), b.handle);

  const teak = b.own(new THREE.MeshStandardMaterial({ map: b.own(teakTex()), roughness: 0.6 }));
  for (const sz of [-1, 1])
    b.mesh(new RoundedBoxGeometry(W * 0.84, 0.06, 0.13, 3, 0.02), teak, b.lid).position.set(0, HL + 0.012, sz * D * 0.385);

  const pearl = b.own(
    new THREE.MeshPhysicalMaterial({ color: '#ffe3d6', roughness: 0.28, clearcoat: 1, iridescence: 0.7 }),
  );
  const rib = b.own(new THREE.SphereGeometry(1, 14, 10));
  for (const sx of [-1, 1]) {
    const shell = new THREE.Group();
    shell.position.set(sx * W * 0.375, HL + 0.02, 0.06);
    b.lid.add(shell);
    for (let k = -4; k <= 4; k++) {
      const a = k * 0.27;
      const m = b.mesh(rib, pearl, shell);
      const long = 0.085 - Math.abs(k) * 0.005;
      m.scale.set(0.021, 0.026, long);
      m.position.set(Math.sin(a) * long, 0.012, -Math.cos(a) * long);
      m.rotation.y = -a;
    }
    const heel = b.mesh(rib, pearl, shell);
    heel.scale.set(0.05, 0.024, 0.022);
    heel.position.z = 0.004;
  }
}

/** Temple: a gate. Rows of round studs, curled roof ridges of jade, a red tassel on the handle. */
function trimTemple(b: TrimBench): void {
  const { W, D, HB, HL } = b.size;
  const gold = b.own(new THREE.MeshStandardMaterial({ color: '#ffcf4a', metalness: 1, roughness: 0.24 }));
  const jade = b.own(
    new THREE.MeshPhysicalMaterial({ color: '#2fa58e', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }),
  );
  const red = b.own(new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.7 }));

  const places: THREE.Vector3[] = [];
  for (const y of [-HB * 0.47, -HB * 0.79]) {
    for (let k = 0; k < 9; k++) {
      const x = (k / 8 - 0.5) * (W - 0.42);
      for (const sz of [-1, 1]) {
        // (The latches and the handle sit over the upper row in front.)
        if (sz > 0 && y > -HB * 0.6 && (Math.abs(Math.abs(x) - W * 0.3) < 0.13 || Math.abs(x) < 0.28)) continue;
        places.push(new THREE.Vector3(x, y, sz * (D / 2 + 0.004)));
      }
    }
    for (let k = 0; k < 5; k++)
      for (const sx of [-1, 1]) places.push(new THREE.Vector3(sx * (W / 2 + 0.004), y, (k / 4 - 0.5) * (D - 0.42)));
  }
  const studs = new THREE.InstancedMesh(b.own(new THREE.SphereGeometry(0.034, 16, 12)), gold, places.length);
  const m4 = new THREE.Matrix4();
  places.forEach((p, i) => studs.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)));
  studs.castShadow = true;
  b.root.add(studs);

  for (const sz of [-1, 1]) {
    const ridge = new THREE.CatmullRomCurve3(
      [
        [-0.76, 0.075],
        [-0.7, 0.04],
        [-0.56, 0.015],
        [0, 0.01],
        [0.56, 0.015],
        [0.7, 0.04],
        [0.76, 0.075],
      ].map(([x, y]) => new THREE.Vector3(x, HL + y, sz * D * 0.4)),
    );
    b.mesh(new THREE.TubeGeometry(ridge, 60, 0.042, 12), jade, b.lid);
    for (const u of [0, 1]) {
      const p = ridge.getPointAt(u);
      b.mesh(new THREE.SphereGeometry(0.047, 16, 12), gold, b.lid).position.copy(p);
    }
    for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const ring = b.mesh(new THREE.TorusGeometry(0.044, 0.01, 8, 24), gold, b.lid);
      ring.position.copy(ridge.getPointAt(u));
      ring.rotation.y = Math.PI / 2;
    }
  }

  const tassel = new THREE.Group();
  tassel.position.copy(b.grip.getPointAt(0.5)).add(new THREE.Vector3(0, -0.04, 0.02));
  b.handle.add(tassel);
  b.mesh(new THREE.SphereGeometry(0.034, 16, 12), gold, tassel);
  b.mesh(new THREE.CylinderGeometry(0.02, 0.046, 0.15, 14), red, tassel).position.y = -0.095;
}

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** One twist of a laid rope (repeats along it and round it). */
function ropeTex(): THREE.Texture {
  return paint(64, 64, (g) => {
    g.fillStyle = '#d9b982';
    g.fillRect(0, 0, 64, 64);
    for (let k = -2; k < 4; k++) {
      const x = k * 32;
      g.lineWidth = 9;
      g.strokeStyle = '#8a6434';
      g.beginPath();
      g.moveTo(x, 64);
      g.lineTo(x + 64, 0);
      g.stroke();
      g.lineWidth = 6;
      g.strokeStyle = '#f2dcae';
      g.beginPath();
      g.moveTo(x + 14, 64);
      g.lineTo(x + 78, 0);
      g.stroke();
    }
  });
}

function teakTex(): THREE.Texture {
  return paint(256, 64, (g) => {
    g.fillStyle = '#a8703c';
    g.fillRect(0, 0, 256, 64);
    for (let k = 0; k < 46; k++) {
      // (Fixed, not random: the case looks the same every time.)
      const y = (k * 37) % 64;
      g.strokeStyle = k % 3 ? 'rgba(92,52,22,0.35)' : 'rgba(232,176,112,0.4)';
      g.lineWidth = 0.6 + (k % 4) * 0.4;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(80, y + ((k * 13) % 7) - 3, 170, y - ((k * 11) % 7) + 3, 256, y);
      g.stroke();
    }
  });
}
