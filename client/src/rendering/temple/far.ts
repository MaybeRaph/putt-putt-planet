import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { fbm, noise2, ridged, smoothstep } from '../noise';
import { hazeMaterial, type Haze } from '../sakura/haze';
import { bakedLight, lightOn } from '../vistas/stage';
import type { Summit } from './summit';

/**
 * The ranges on the horizon: three rings of granite ridges, each fainter than the one before, with
 * the clouds filling the valleys between them. Light is baked in.
 */
export function buildRanges(
  v: Summit,
  theme: Theme,
  detail: number,
  haze: Haze,
): { mesh: THREE.Mesh; dispose: () => void } {
  const k = detail >= 3 ? 1 : detail >= 1 ? 0.65 : 0.4;
  const nt = Math.round(760 * k),
    nr = Math.round(64 * k);
  const R0 = 235 + v.reach,
    R1 = 575;
  const pos = new Float32Array(nt * (nr + 1) * 3);
  const cloud = v.cloudY;
  const heightAt = (x: number, z: number, t: number): number => {
    // Where ranges run at all: long curving bands with gaps between them.
    const band = fbm(x * 0.0052 + 7, z * 0.0052 - 3, 3, 21);
    const body = smoothstep(0.42, 0.66, band);
    const crest = Math.pow(ridged(x * 0.0125, z * 0.0125, 5, 33), 1.5);
    const teeth = ridged(x * 0.045, z * 0.045, 3, 37);
    const grow = THREE.MathUtils.lerp(34, 92, smoothstep(0.05, 0.9, t));
    return body * (grow * crest * (0.72 + 0.4 * teeth) + 7) - 8;
  };
  for (let j = 0; j <= nr; j++) {
    const t = j / nr;
    for (let i = 0; i < nt; i++) {
      const th = (i / nt) * Math.PI * 2;
      const r = THREE.MathUtils.lerp(R0, R1, t);
      const x = Math.cos(th) * r,
        z = Math.sin(th) * r;
      const edge = smoothstep(0, 0.1, t);
      pos.set([v.cx + x, cloud - 10 + (heightAt(x, z, t) + 10) * edge, v.cz + z], (j * nt + i) * 3);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < nt; i++) {
      const a = j * nt + i,
        b = j * nt + ((i + 1) % nt);
      idx.push(a, b, a + nt, b, b + nt, a + nt);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const cols = new Float32Array(pos.length);
  const baked = bakedLight(theme);
  const col = (h: string): THREE.Color => new THREE.Color(h);
  const granite = col('#9a948c'),
    pale = col('#cdc3b2'),
    pine = col('#3c6a4a'),
    moss = col('#6d9454');
  const c = new THREE.Color(),
    lit = new THREE.Color(),
    n = new THREE.Vector3();
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3],
      y = pos[i * 3 + 1] - cloud,
      z = pos[i * 3 + 2];
    n.fromBufferAttribute(nrm, i);
    const s = noise2(x * 0.16 + z * 0.1, y * 0.05, 5);
    c.copy(granite).lerp(pale, s);
    const green =
      smoothstep(0.52, 0.8, n.y + (noise2(x * 0.05, z * 0.05, 8) - 0.5) * 0.4) *
      (1 - 0.6 * smoothstep(40, 75, y));
    c.lerp(s > 0.5 ? moss : pine, green * 0.9);
    c.multiply(lightOn(baked, n, lit));
    cols.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mat = hazeMaterial(new THREE.MeshBasicMaterial({ vertexColors: true }), haze, 'ranges');
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'temple-ranges';
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
