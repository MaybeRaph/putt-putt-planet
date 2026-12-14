import * as THREE from 'three';
import { markLate } from './scenePass';
import { addRing, waterShared } from './waterFx';

/**
 * A ball hitting the water (v2.0): a crown of water thrown up and falling back, a thin jet in its
 * middle, droplets on arcs, and rings that run out across the surface (those are the water
 * shader's, see `addRing`). All of it is animated in the vertex shaders from the moment of the
 * splash, so a splash costs a few uniforms and one write of 40 droplets, nothing a frame.
 * Drawn after the water (see scenePass.ts: markLate).
 */

/** Splashes alive at once, droplets for each, columns in a crown. */
const POOL = 3;
const DROPS = 44;
const COLS = 28;
const ROWS = 6;
/** Seconds a splash lasts. */
const LIFE = 1.7;
const G = 7;

const crownVert = /* glsl */ `
attribute vec2 aUv;
uniform float uAge; uniform float uPower;
varying float vV; varying float vFade; varying vec3 vN;
float hash(float n){ return fract(sin(n * 91.7) * 437.58); }
void main(){
  float col = floor(aUv.x * ${COLS}.0 + 0.5);
  float a0 = aUv.x * 6.2831853;
  float tooth = 0.62 + 0.25 * sin(a0 * 5.0 + hash(1.0) * 6.0) + 0.13 * hash(col);
  float rise = smoothstep(0.0, 0.16, uAge);
  float fall = 1.0 - smoothstep(0.3, 1.15, uAge);
  float H = (0.3 + 0.4 * uPower) * tooth * rise * fall;
  float R = 0.1 + 0.3 * uPower * (1.0 - exp(-uAge * 3.2));
  float a = aUv.x * 6.2831853;
  float rad = R * (0.8 + 0.5 * pow(aUv.y, 1.3)) * (0.95 + 0.1 * hash(col + 3.0));
  vec3 p = vec3(cos(a) * rad, aUv.y * H, sin(a) * rad);
  vV = aUv.y;
  vFade = (1.0 - smoothstep(0.55, 1.45, uAge)) * (1.0 - 0.85 * aUv.y);
  vN = normalize(vec3(cos(a), 0.5, sin(a)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const crownFrag = /* glsl */ `
uniform vec3 uColor;
varying float vV; varying float vFade; varying vec3 vN;
void main(){
  float a = vFade * 0.6 * (0.25 + 0.9 * vV * vV);
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(uColor * 0.8, vec3(1.6), vV * vV), a);
}`;

const dropVert = /* glsl */ `
attribute vec3 aVel; attribute float aBirth; attribute vec3 aOrigin; attribute float aSize;
uniform float uNow;
varying float vA;
void main(){
  float age = uNow - aBirth;
  vec3 p = aOrigin + aVel * age;
  p.y -= 0.5 * ${G.toFixed(1)} * age * age;
  float alive = step(0.0, age) * step(age, ${LIFE.toFixed(1)}) * step(aOrigin.y, p.y);
  vA = alive;
  vec3 world = p + position * aSize * alive;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
const dropFrag = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main(){ if (vA < 0.5) discard; gl_FragColor = vec4(uColor * 1.15, 0.85); }`;

export class SplashFx {
  readonly group = new THREE.Group();
  private readonly crowns: { mesh: THREE.Mesh; born: number }[] = [];
  private readonly drops: THREE.InstancedMesh;
  private readonly aVel: THREE.InstancedBufferAttribute;
  private readonly aBirth: THREE.InstancedBufferAttribute;
  private readonly aOrigin: THREE.InstancedBufferAttribute;
  private readonly aSize: THREE.InstancedBufferAttribute;
  private readonly owned: { dispose(): void }[] = [];
  private next = 0;

  constructor(color: THREE.ColorRepresentation = '#dff4ff') {
    this.group.name = 'splash';
    const light = new THREE.Color(color);
    // A crown: columns of a curved sheet that flares out at the top.
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let r = 0; r <= ROWS; r++)
      for (let c = 0; c <= COLS; c++) {
        pos.push(0, 0, 0);
        uv.push(c / COLS, r / ROWS);
      }
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const a = r * (COLS + 1) + c;
        idx.push(a, a + 1, a + COLS + 1, a + 1, a + COLS + 2, a + COLS + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.owned.push(geo);
    for (let i = 0; i < POOL; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uAge: { value: 9 }, uPower: { value: 1 }, uColor: { value: light } },
        vertexShader: crownVert,
        fragmentShader: crownFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.crowns.push({ mesh, born: -100 });
      this.owned.push(mat);
    }
    // Droplets: little spheres on ballistic arcs, worked out in the vertex shader.
    const dgeo = new THREE.IcosahedronGeometry(1, 0);
    const n = POOL * DROPS;
    const mk = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
    this.aVel = mk(3);
    this.aBirth = mk(1);
    this.aOrigin = mk(3);
    this.aSize = mk(1);
    this.aBirth.array.fill(-100);
    dgeo.setAttribute('aVel', this.aVel);
    dgeo.setAttribute('aBirth', this.aBirth);
    dgeo.setAttribute('aOrigin', this.aOrigin);
    dgeo.setAttribute('aSize', this.aSize);
    const dmat = new THREE.ShaderMaterial({
      uniforms: { uNow: waterShared.uTime, uColor: { value: light } },
      vertexShader: dropVert,
      fragmentShader: dropFrag,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.drops = new THREE.InstancedMesh(dgeo, dmat, n);
    this.drops.frustumCulled = false;
    this.group.add(this.drops);
    this.owned.push(dgeo, dmat, { dispose: () => this.drops.dispose() });
    markLate(this.group);
  }

  /** A splash at (x, y, z), y being the water's surface. `power` is about 1 for a ball. */
  splash(x: number, y: number, z: number, power = 1): void {
    const now = waterShared.uTime.value as number;
    const k = this.next++ % POOL;
    const c = this.crowns[k];
    c.born = now;
    c.mesh.position.set(x, y, z);
    c.mesh.visible = true;
    (c.mesh.material as THREE.ShaderMaterial).uniforms.uPower.value = power;
    for (let i = 0; i < DROPS; i++) {
      const j = k * DROPS + i;
      const a = Math.random() * Math.PI * 2;
      // Most droplets climb steeply and stay near; a few are thrown wide and low.
      const wide = Math.random() < 0.3;
      const h = (wide ? 1.2 + Math.random() * 1.2 : 0.3 + Math.random() * 0.9) * (0.7 + 0.3 * power);
      const up = (wide ? 1.6 + Math.random() * 1.6 : 3 + Math.random() * 2.6) * (0.75 + 0.25 * power);
      this.aVel.setXYZ(j, Math.cos(a) * h, up, Math.sin(a) * h);
      this.aOrigin.setXYZ(j, x + Math.cos(a) * 0.1, y + 0.02, z + Math.sin(a) * 0.1);
      this.aBirth.setX(j, now + Math.random() * 0.06);
      this.aSize.setX(j, 0.025 + Math.random() * 0.04);
    }
    for (const a of [this.aVel, this.aBirth, this.aOrigin, this.aSize]) a.needsUpdate = true;
    addRing(x, z, 1.1 * power);
    // A second ring a moment later: the water closing over the hole.
    addRing(x, z, 0.7 * power, 0.14);
  }

  update(): void {
    const now = waterShared.uTime.value as number;
    for (const c of this.crowns) {
      if (!c.mesh.visible) continue;
      const age = now - c.born;
      (c.mesh.material as THREE.ShaderMaterial).uniforms.uAge.value = age;
      if (age > LIFE) c.mesh.visible = false;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }
}
