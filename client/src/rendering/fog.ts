import * as THREE from 'three';

/**
 * Aerial perspective (v2.0): distance haze that takes its colour from the sky in that direction
 * (warm towards the sun, cool away from it) and lies thicker low down, so valleys fill with mist and
 * peaks stand clear, instead of one flat colour for the whole picture.
 *
 * It replaces three's own fog chunks, once, globally, so every material with `fog: true` gets it,
 * custom shaders included, as long as they include `fog_pars_vertex`, `fog_vertex`,
 * `fog_pars_fragment` and `fog_fragment` as usual. The extra values live in three plain objects
 * that are shared by every material (UniformsUtils.clone copies objects of this kind by reference),
 * and a material that doesn't get them sees zeros: no haze strength, so the classic flat fog.
 *
 * Thick fog (the Fog Bank omen, `fogFar` under 50) is always the classic flat fog, exactly as
 * before: it is gameplay.
 */

interface V4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** xyz: direction to the sun; w: how thick the haze is (0 = classic fog). */
const sun: V4 = { x: 0, y: 1, z: 0, w: 0 };
/** rgb: haze colour towards the sun; w: height (m) where the haze is thickest (the ground). */
const warm: V4 = { x: 1, y: 0.8, z: 0.6, w: 0 };
/** rgb: haze colour away from the sun; w: scale height (m): how fast it thins out going up. */
const cool: V4 = { x: 0.6, y: 0.7, z: 0.9, w: 24 };

const shared = {
  fogSun: sun,
  fogWarm: warm,
  fogCool: cool,
};

const PARS_VERT = `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogRay;
#endif`;

const VERT = `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	// Camera to point, in world axes (the view matrix is a rotation and a move).
	vFogRay = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
#endif`;

const PARS_FRAG = `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogRay;
	uniform vec4 fogSun;
	uniform vec4 fogWarm;
	uniform vec4 fogCool;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
	#ifndef FOG_EXP2
	// Haze over colour c. Density follows the air's thickness along the view ray, which thins out
	// exponentially with height; the old near and far distances still set where it starts and
	// where the world's edge is lost completely.
	vec3 pppHaze( vec3 c ) {
		float classic = smoothstep( fogNear, fogFar, vFogDepth );
		if ( fogSun.w <= 0.0 || fogFar < 50.0 ) return mix( c, fogColor, classic );
		float dist = length( vFogRay );
		vec3 d = vFogRay / max( dist, 1e-3 );
		float H = fogCool.w;
		float k = d.y / H;
		float path = abs( k ) < 1e-4 ? dist : ( 1.0 - exp( - k * dist ) ) / k;
		float clear = fogNear * 0.8;
		float tau = fogSun.w * exp( - max( cameraPosition.y - fogWarm.w, 0.0 ) / H ) * max( path - clear, 0.0 ) / max( fogFar - clear, 1.0 );
		float f = max( 1.0 - exp( - tau ), smoothstep( fogFar * 0.6, fogFar, dist ) );
		float toSun = max( dot( d, fogSun.xyz ), 0.0 );
		vec3 col = mix( fogCool.rgb, fogWarm.rgb, toSun * toSun * ( 0.4 + 0.6 * toSun ) );
		return mix( c, col, f );
	}
	#endif
#endif`;

const FRAG = `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
	#else
		gl_FragColor.rgb = pppHaze( gl_FragColor.rgb );
	#endif
#endif`;

let installed = false;

/** Call once, before any material compiles. */
export function installHaze(): void {
  if (installed) return;
  installed = true;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  chunks.fog_pars_vertex = PARS_VERT;
  chunks.fog_vertex = VERT;
  chunks.fog_pars_fragment = PARS_FRAG;
  chunks.fog_fragment = FRAG;
  const add = (u: Record<string, THREE.IUniform>): void => {
    if (!u.fogColor) return;
    for (const [k, v] of Object.entries(shared)) u[k] = { value: v };
  };
  add(THREE.UniformsLib.fog);
  for (const lib of Object.values(THREE.ShaderLib)) add(lib.uniforms);
}

export interface HazeLook {
  /** Colour towards the sun, and away from it (sRGB hex). */
  warm: THREE.ColorRepresentation;
  cool: THREE.ColorRepresentation;
  /** Thickness: 1 is clear day. */
  density: number;
  /** Scale height (m). */
  height: number;
}

const c = new THREE.Color();
const put = (v: V4, col: THREE.ColorRepresentation): void => {
  c.set(col);
  v.x = c.r;
  v.y = c.g;
  v.z = c.b;
};

/** Sets the haze for the hole on show; `groundY` is the height it lies on. Thick fog: `off`. */
export function setHaze(look: HazeLook, groundY: number, off: boolean): void {
  put(warm, look.warm);
  put(cool, look.cool);
  warm.w = groundY;
  cool.w = look.height;
  sun.w = off ? 0 : look.density * 1.5;
}

/** Direction to the sun, every frame. */
export function setHazeSun(dir: THREE.Vector3): void {
  sun.x = dir.x;
  sun.y = dir.y;
  sun.z = dir.z;
}
