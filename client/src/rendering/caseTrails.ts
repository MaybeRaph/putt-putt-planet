import * as THREE from 'three';
import { PHYSICS } from '@ppp/shared';

/** The Lagoon Case's Sea Foam and the Temple Case's Incense: trails that are more than a ribbon. */

const R = PHYSICS.ballRadius;

/** What a ball leaves behind it (BallView's own ribbon is one of these too). */
export interface Trail {
  readonly mesh: THREE.Object3D;
  reset(): void;
  update(p: THREE.Vector3, speed: number, dt: number, visible: boolean): void;
  dispose(): void;
}

interface Node {
  p: THREE.Vector3;
  age: number;
  /** How far the ball had rolled by here: the pattern stays where it was laid. */
  run: number;
}

const N = 110;
const GAP = 0.06;
const BITS = 44;

const STRAND_VERTEX = /* glsl */ `
  attribute vec4 aHere; attribute vec4 aNext; attribute vec4 aRun; // run, next run, side, strand
  attribute float aFade;
  varying float vFade;
  uniform float uTime;
  varying float vAge; varying float vSide; varying float vRun; varying float vStrand;
  vec3 at(vec3 p, float a, float run) {
    #ifdef SMOKE
      float k = aRun.w * 2.4, amp = 0.012 + 0.12 * a;
      p.y += a * (0.3 + 0.08 * aRun.w) + sin(run * 8.0 + k) * amp * 0.4;
      p.x += (sin(run * 6.0 + uTime * 0.9 + k) + 0.5 * sin(run * 14.0 - uTime * 0.7 + k * 2.0)) * amp;
      p.z += (cos(run * 5.0 - uTime * 0.8 + k) + 0.5 * sin(run * 12.0 + uTime * 0.6 + k)) * amp;
    #endif
    return p;
  }
  void main() {
    vFade = aFade; vAge = aHere.w; vSide = aRun.z; vRun = aRun.x; vStrand = aRun.w;
    vec3 a = at(aHere.xyz, aHere.w, aRun.x), b = at(aNext.xyz, aNext.w, aRun.y);
    #ifdef SMOKE
      vec4 v = modelViewMatrix * vec4(a, 1.0), n = modelViewMatrix * vec4(b, 1.0);
      vec2 d = n.xy - v.xy;
      d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
      v.xy += vec2(-d.y, d.x) * aRun.z * (0.016 + 0.07 * vAge);
      gl_Position = projectionMatrix * v;
    #else
      vec2 d = b.xz - a.xz;
      d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
      a.xz += vec2(-d.y, d.x) * aRun.z * (0.075 + 0.075 * sqrt(vAge)) * (0.85 + 0.15 * sin(aRun.x * 11.0));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(a, 1.0);
    #endif
  }`;

const STRAND_FRAGMENT = /* glsl */ `
  uniform vec3 uA; uniform vec3 uB; uniform float uOpacity;
  varying float vAge; varying float vSide; varying float vRun; varying float vStrand; varying float vFade;
  vec2 cell(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
  void main() {
    float gone = clamp(1.0 - vAge, 0.0, 1.0);
    #ifdef SMOKE
      float core = exp(-vSide * vSide * 5.0);
      float a = core * pow(gone, 1.4) * smoothstep(0.0, 0.06, vAge) * (0.95 - 0.18 * vStrand);
      vec3 c = mix(uA, uB, smoothstep(0.1, 0.9, vAge));
    #else
      // A lace of foam: holes open up in it as it dries, and its edge stays the longest.
      vec2 q = vec2(vRun * 17.0, vSide * 2.3), i = floor(q);
      float near = 9.0, next = 9.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 g = i + vec2(x, y);
        float d = distance(q, g + 0.15 + 0.7 * cell(g));
        if (d < near) { next = near; near = d; } else next = min(next, d);
      }
      float lace = 1.0 - smoothstep(0.05 + 0.1 * gone, 0.14 + 0.42 * gone * gone, next - near);
      float side = abs(vSide) + 0.07 * sin(vRun * 23.0);
      float hem = smoothstep(0.72, 0.84, side) * (1.0 - smoothstep(0.9, 1.0, side));
      float in_ = 1.0 - smoothstep(0.88, 0.98, side);
      float white = max(lace * in_ * gone, hem * sqrt(gone));
      float a = max(white * 0.92, in_ * 0.3 * gone) * smoothstep(0.0, 0.05, vAge);
      vec3 c = mix(uA, uB, white);
    #endif
    gl_FragColor = vec4(c, a * vFade * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const BIT_VERTEX = /* glsl */ `
  attribute vec3 aLook; // size, how much of its life is gone, seed
  uniform float uHigh;
  varying vec2 vLook;
  void main() {
    vLook = aLook.yz;
    vec4 v = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * v;
    gl_PointSize = aLook.x * projectionMatrix[1][1] * uHigh / -v.z;
  }`;

const BIT_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vLook;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float r = length(q), t = vLook.x;
    if (r > 1.0 || t >= 1.0) discard;
    #ifdef SMOKE
      // An ember, cooling from yellow to red.
      vec3 c = mix(vec3(3.2, 1.5, 0.4), vec3(1.5, 0.16, 0.03), smoothstep(0.1, 0.8, t));
      float a = exp(-r * r * 4.0) * (1.0 - t) * (0.75 + 0.25 * sin(t * 40.0 + vLook.y * 9.0));
    #else
      // A bubble: a bright rim, a window of light, and at the end it pops.
      float pop = smoothstep(0.9, 1.0, t);
      float rim = smoothstep(0.62, 0.92, r) * (1.0 - smoothstep(0.93, 1.0, r));
      float shine = 1.0 - smoothstep(0.12, 0.24, length(q - vec2(-0.38, -0.4)));
      vec3 c = mix(vec3(0.72, 0.95, 1.0), vec3(1.0), max(rim * 0.6, shine));
      c += 0.12 * cos(vec3(0.0, 2.1, 4.2) + q.x * 4.0 + q.y * 3.0 + vLook.y * 6.0);
      float a = max(max(rim * 0.95, shine), 0.2) * (1.0 - pop);
    #endif
    gl_FragColor = vec4(c, a * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const size = new THREE.Vector2();

export class StrandTrail implements Trail {
  readonly mesh = new THREE.Group();
  private readonly nodes: Node[] = [];
  private readonly strands: number;
  private readonly life: number;
  private readonly smoke: boolean;
  private readonly time = { value: 0 };
  private readonly high = { value: 400 };
  private readonly ribbon: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bits: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bit = Array.from({ length: BITS }, () => ({
    v: new THREE.Vector3(),
    t: 1,
    life: 1,
    size: 0,
  }));
  private nextBit = 0;
  private owed = 0;
  private run = 0;

  constructor(kind: 'foam' | 'smoke', color: string, color2: string, ghost: boolean) {
    this.smoke = kind === 'smoke';
    this.strands = this.smoke ? 3 : 1;
    this.life = this.smoke ? 1.9 : 1.5;
    const defines: Record<string, string> = this.smoke ? { SMOKE: '1' } : {};
    const shared = {
      defines,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    } as const;
    const opacity = { value: ghost ? 0.4 : 1 };
    const total = N * 2 * this.strands;
    const geo = new THREE.BufferGeometry();
    // Never read, but three.js wants to know how many corners there are.
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    for (const name of ['aHere', 'aNext', 'aRun'])
      geo.setAttribute(
        name,
        new THREE.BufferAttribute(new Float32Array(total * 4), 4).setUsage(THREE.DynamicDrawUsage),
      );
    geo.setAttribute(
      'aFade',
      new THREE.BufferAttribute(new Float32Array(total), 1).setUsage(THREE.DynamicDrawUsage),
    );
    const index: number[] = [];
    for (let s = 0; s < this.strands; s++)
      for (let i = 0; i < N - 1; i++) {
        const a = (s * N + i) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    geo.setIndex(index);
    this.ribbon = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        ...shared,
        vertexShader: STRAND_VERTEX,
        fragmentShader: STRAND_FRAGMENT,
        uniforms: {
          uTime: this.time,
          uA: { value: new THREE.Color(color) },
          uB: { value: new THREE.Color(color2) },
          uOpacity: opacity,
        },
      }),
    );
    const dots = new THREE.BufferGeometry();
    dots.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BITS * 3), 3));
    dots.setAttribute('aLook', new THREE.BufferAttribute(new Float32Array(BITS * 3).fill(1), 3));
    this.bits = new THREE.Points(
      dots,
      new THREE.ShaderMaterial({
        ...shared,
        vertexShader: BIT_VERTEX,
        fragmentShader: BIT_FRAGMENT,
        uniforms: { uHigh: this.high, uOpacity: opacity },
      }),
    );
    this.bits.onBeforeRender = (gl) => {
      const target = gl.getRenderTarget();
      this.high.value = target ? target.height : gl.getDrawingBufferSize(size).y;
      this.bits.material.uniformsNeedUpdate = true;
    };
    for (const m of [this.ribbon, this.bits]) {
      m.frustumCulled = false;
      m.renderOrder = 2;
      this.mesh.add(m);
    }
    this.ribbon.renderOrder = 1;
  }

  reset(): void {
    this.nodes.length = 0;
    for (const b of this.bit) b.t = 1;
  }

  update(p: THREE.Vector3, speed: number, dt: number, visible: boolean): void {
    this.time.value += dt;
    const { nodes } = this;
    for (const n of nodes) n.age += dt / this.life;
    while (nodes.length && nodes[nodes.length - 1].age >= 1) nodes.pop();
    const at = p.clone();
    at.y += this.smoke ? R * 0.2 : -R * 0.9;
    const moving = visible && speed > 0.35;
    if (moving) {
      const last = nodes[0];
      const far = last ? last.p.distanceTo(at) : GAP;
      if (far > 1.2) nodes.length = 0;
      if (!nodes.length) nodes.unshift({ p: at.clone(), age: 0, run: this.run });
      else if (far >= GAP) {
        // A fast ball covers a lot of ground in one frame: fill in what lies between.
        const steps = Math.ceil(far / GAP);
        for (let k = 1; k <= steps; k++) {
          const f = k / steps;
          nodes.unshift({ p: last.p.clone().lerp(at, f), age: last.age * (1 - f), run: this.run + far * f });
        }
        this.run += far;
        nodes.length = Math.min(nodes.length, N - 1);
      }
      this.owed += dt * Math.min(speed, 6) * (this.smoke ? 3 : 7);
      while (this.owed > 1) {
        this.owed--;
        this.spawn(at);
      }
    }
    this.draw(moving ? at : null);
    this.moveBits(dt);
  }

  private spawn(at: THREE.Vector3): void {
    const i = this.nextBit++ % BITS;
    const b = this.bit[i];
    b.t = 0;
    const wide = this.smoke ? 0.07 : 0.2;
    (this.bits.geometry.attributes.position as THREE.BufferAttribute).setXYZ(
      i,
      at.x + (Math.random() - 0.5) * wide,
      at.y + (this.smoke ? 0 : 0.03),
      at.z + (Math.random() - 0.5) * wide,
    );
    b.v.set((Math.random() - 0.5) * 0.25, 0.12 + Math.random() * 0.22, (Math.random() - 0.5) * 0.25);
    b.life = (this.smoke ? 1 : 0.8) + Math.random() * 0.7;
    b.size = this.smoke ? 0.012 + Math.random() * 0.012 : 0.025 + Math.random() ** 2 * 0.07;
  }

  private moveBits(dt: number): void {
    const pos = this.bits.geometry.attributes.position as THREE.BufferAttribute;
    const look = this.bits.geometry.attributes.aLook as THREE.BufferAttribute;
    let any = false;
    this.bit.forEach((b, i) => {
      if (b.t < 1) {
        any = true;
        b.t = Math.min(1, b.t + dt / b.life);
        const w = this.time.value * 5 + i * 2.4;
        pos.setXYZ(
          i,
          pos.getX(i) + (b.v.x + Math.sin(w) * 0.06) * dt,
          pos.getY(i) + b.v.y * dt,
          pos.getZ(i) + (b.v.z + Math.cos(w * 0.8) * 0.06) * dt,
        );
      }
      look.setXYZ(i, b.size * (this.smoke ? 1 : Math.min(1, 0.4 + b.t * 3)), b.t, i / BITS);
    });
    this.bits.visible = any;
    pos.needsUpdate = look.needsUpdate = true;
  }

  private draw(head: THREE.Vector3 | null): void {
    const list = head
      ? [{ p: head, age: 0, run: this.run + (this.nodes[0]?.p.distanceTo(head) ?? 0) }, ...this.nodes]
      : this.nodes;
    this.ribbon.visible = list.length > 1;
    if (!this.ribbon.visible) return;
    const here = this.ribbon.geometry.attributes.aHere as THREE.BufferAttribute;
    const next = this.ribbon.geometry.attributes.aNext as THREE.BufferAttribute;
    const run = this.ribbon.geometry.attributes.aRun as THREE.BufferAttribute;
    const fade = this.ribbon.geometry.attributes.aFade as THREE.BufferAttribute;
    const last = list.length - 1;
    for (let i = 0; i < N; i++) {
      const a = list[Math.min(i, last)];
      // The last piece has nothing after it: it goes on the way it came.
      const end = i >= last;
      const b = end ? list[last - 1] : list[i + 1];
      const k = end ? -1 : 1;
      const age = a.age;
      // The oldest end thins out, however young the trail still is.
      const left = Math.max(0, Math.min(1, (last - i) / 9));
      for (let s = 0; s < this.strands; s++)
        for (const side of [0, 1]) {
          const v = (s * N + i) * 2 + side;
          here.setXYZW(v, a.p.x, a.p.y, a.p.z, age);
          next.setXYZW(
            v,
            a.p.x + (b.p.x - a.p.x) * k,
            a.p.y + (b.p.y - a.p.y) * k,
            a.p.z + (b.p.z - a.p.z) * k,
            end ? age : b.age,
          );
          fade.setX(v, left);
          run.setXYZW(v, a.run, a.run + (b.run - a.run) * k, side * 2 - 1, s);
        }
    }
    here.needsUpdate = next.needsUpdate = run.needsUpdate = fade.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    for (const m of [this.ribbon, this.bits]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
