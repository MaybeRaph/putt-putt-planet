import * as THREE from 'three';
import type { Theme } from '@ppp/shared';
import { lookFor } from '../lighting';
import { NOISE_GLSL } from '../waterGlsl';

/** A long veil of water: where its middle is, from what height to what height, and how wide. */
export interface Fall {
  x: number;
  z: number;
  top: number;
  bottom: number;
  width: number;
  /** World yaw of the way it faces (its +x). */
  yaw: number;
}

/** Waterfalls that come apart into mist on their way down. */
export function buildFalls(
  falls: Fall[],
  theme: Theme,
  cloudY: number,
): { mesh: THREE.Group; update: (t: number) => void; dispose: () => void } {
  const look = lookFor(theme);
  const light = new THREE.Color(look.ambient)
    .multiplyScalar(0.35 + look.fill * 0.5)
    .add(new THREE.Color(look.sun).multiplyScalar((look.sunIntensity / Math.PI) * 0.6));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uLight: { value: light },
      uCloud: { value: cloudY },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute float aSeed;
      varying vec2 vUv; varying float vY; varying float vSeed; varying float vLen;
      uniform float uTime;
      void main(){
        vUv = uv; vSeed = aSeed;
        vec4 w = modelMatrix * vec4(position, 1.0);
        // The wind plays with the lower half.
        float t = 1.0 - uv.y;
        w.x += sin(uTime * 0.5 + aSeed * 5.0 + t * 3.0) * t * t * 1.6;
        vY = w.y;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      uniform float uTime; uniform vec3 uLight; uniform float uCloud;
      varying vec2 vUv; varying float vY; varying float vSeed;
      void main(){
        float t = 1.0 - vUv.y;
        float side = abs(vUv.x - 0.5) * 2.0;
        // Strands that fall faster the further down they are.
        float fall = pow(t, 0.8) * 7.0 - uTime * 0.85;
        float a = vn(vec2(vUv.x * 16.0 + vSeed * 9.0, fall * 1.1));
        float b = vn(vec2(vUv.x * 37.0 - vSeed * 4.0, fall * 2.3));
        float strand = a * 0.62 + b * 0.38;
        float body = smoothstep(1.0, 0.55, side + (strand - 0.5) * 0.5);
        float broken = smoothstep(t * 0.55 - 0.1, t * 0.55 + 0.32, strand);
        float al = body * mix(0.95, broken * 0.85, smoothstep(0.15, 0.8, t)) * (1.0 - smoothstep(0.72, 1.0, t) * 0.65);
        al *= smoothstep(0.0, 0.015, t) * smoothstep(uCloud - 2.0, uCloud + 5.0, vY);
        vec3 c = uLight * mix(vec3(0.62, 0.78, 0.86), vec3(1.0), smoothstep(0.3, 0.75, strand + t * 0.3));
        gl_FragColor = vec4(c, al);
        #ifdef USE_FOG
          gl_FragColor.rgb = mix(c, pppHaze(c), 0.6);
        #endif
      }`,
  });
  const group = new THREE.Group();
  group.name = 'temple-falls';
  const geos: THREE.BufferGeometry[] = [];
  falls.forEach((f, i) => {
    const h = f.top - f.bottom;
    // A veil that leaves the lip in an arc and widens on its way down.
    const geo = new THREE.PlaneGeometry(1, 1, 6, 30);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const seed = new Float32Array(p.count).fill(i * 0.37 + 0.2);
    const c = Math.cos(f.yaw),
      s = -Math.sin(f.yaw);
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k),
        t = 0.5 - p.getY(k);
      const across = u * f.width * (1 + 0.9 * t * t);
      const out = 2.6 * Math.sqrt(t) - 0.8 + 0.7 * Math.cos(u * 3);
      p.setXYZ(k, f.x + c * out - s * across, f.top - h * t, f.z + s * out + c * across);
    }
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.computeBoundingSphere();
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    group.add(mesh);
  });
  return {
    mesh: group,
    update: (t) => (mat.uniforms.uTime.value = t),
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mat.dispose();
    },
  };
}
