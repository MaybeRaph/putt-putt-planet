import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import type { Theme } from '@ppp/shared';
import { Ambience } from './Ambience';
import { setNatureEnabled, tickNature } from './nature';
import { SkyDome } from './sky';
import { gradeFor, hazeColors, liveSkyLight, liveSeen,
  liveSun, lookFor, seenSun, sunAt } from './lighting';
import { installHaze, setHaze, setHazeSun } from './fog';
import { ScenePass, beforeScene } from './scenePass';
import { GodRaysPass } from './GodRays';
import { CompositePass, FinishPass, GlowPass } from './post';
import { AoPass } from './ao';
import { DofPass } from './dof';
import { ProbePass } from './probe';
import { BREEZE, bakeGround, worldLight } from './worldLight';
import { turfGrass } from './turf';
import { GrassTrail, type PressingBall } from './grassTrail';
import { FramePacer } from './pacing';

export type Quality = 'low' | 'medium' | 'high' | 'ultra' | 'cinematic';
/** Anti-aliasing setting: the preset's own choice, or a fixed method. */
export type AntiAlias = 'auto' | 'off' | 'fxaa' | 'msaa2' | 'msaa4' | 'msaa8' | 'smaa';
type EdgeFilter = 'none' | 'fxaa' | 'smaa';

/** What each anti-aliasing choice means: MSAA samples on the scene, plus an edge filter pass. */
const AA: Record<Exclude<AntiAlias, 'auto'>, { samples: number; filter: EdgeFilter }> = {
  off: { samples: 0, filter: 'none' },
  fxaa: { samples: 0, filter: 'fxaa' },
  msaa2: { samples: 2, filter: 'none' },
  msaa4: { samples: 4, filter: 'none' },
  msaa8: { samples: 8, filter: 'none' },
  smaa: { samples: 4, filter: 'smaa' },
};

interface Tier {
  /** Max device pixel ratio. */
  dpr: number;
  /** Shadow map size (0 = no shadows). */
  shadow: number;
  /** Softening of shadow edges (texels). */
  shadowRadius: number;
  /** Far shadow map size: the whole landscape past the course, drawn once a hole (0 = none). */
  far: number;
  /** MSAA samples on the scene render target ("Auto" anti-aliasing). */
  samples: number;
  /** Edge filter after tone mapping ("Auto" anti-aliasing): smooths what MSAA can't, such as
   * the cut-out edges of leaves. */
  filter: EdgeFilter;
  /** Scenery density and grass blades on the courses. */
  decor: number;
  grass: number;
  /** Soft glow round bright things. */
  bloom: boolean;
  grade: boolean;
  /** Miniature tilt-shift blur at the top and bottom of the screen. */
  tilt: boolean;
  /** Atmosphere motes drifting around the camera. */
  motes: number;
  /** Stylised scenery models (false = the classic procedural low-poly props). */
  models: boolean;
  /** Noise octaves in the sky's clouds. */
  skyDetail: number;
  /** Light shafts: march steps per pixel (0 = off) and the resolution scale they run at. */
  rays: number;
  rayScale: number;
  /** Height-map contact shade and cloud shadows (see worldLight.ts). */
  world: boolean;
  /** Steps down the green's grass bed (see turf.ts); 0 = flat turf. */
  turf: number;
  /** 0 (Low) to 4 (Cinematic): what vistas and models scale their detail by. */
  detail: number;
  /** Screen-space ambient occlusion: 0 none, 1 half resolution, 2 full. */
  ao: 0 | 1 | 2;
  /** Depth of field that keeps the ball sharp, in place of the flat tilt blur. */
  dof: boolean;
  /** Lens flare and sun dirt when the sun is in view (see flare.ts). */
  flare: boolean;
  /** Sky: 0 painted clouds, 1 volumetric clouds, 2 finer ones. */
  clouds: 0 | 1 | 2;
  /** Water: 0 painted, 1 see-through (scene copy, see scenePass.ts), 2 also mirrors the scene. */
  water: 0 | 1 | 2;
}

/**
 * Quality tiers. Every tier renders through one MSAA scene target (the canvas itself has no
 * MSAA backbuffer, which would be wasted memory under post-processing).
 *
 * Tuned for v1.8 on an Apple M2 at 1440x810 (Retina), meadow hole 6 (frame times, GPU-synced):
 *  - Low     ~2 ms   classic procedural props, no shadows or post effects (weak/mobile GPUs).
 *  - Medium  ~13 ms  stylised models, painted sky, shadows; no AO or bloom.
 *  - High    + softer shadows, glow, motes, denser grass.
 *  - Ultra   2x pixel ratio, sharper shadows, more grass and motes, tilt-shift.
 * v1.13: no screen-space ambient occlusion on any tier (on Ultra it drew the whole scene a second
 * time, 4.6 ms of a 14 ms frame at 1080p on the M2, and could not be told apart with it off), and
 * "Auto" anti-aliasing is one method per tier: Low 2x MSAA, Medium and High FXAA, Ultra SMAA.
 * The MSAA and SMAA choices remain in Settings.
 */
/** Frames from a hole's load to its shader warm-up, and from that to its warm-up draw. */
const WARM_COMPILE = 2;
const WARM_DRAW = 45;

export const TIERS: Record<Quality, Tier> = {
  low: {
    dpr: 1,
    shadow: 0,
    shadowRadius: 1,
    far: 0,
    samples: 2,
    filter: 'none',
    decor: 0.5,
    grass: 0,
    bloom: false,
    grade: false,
    tilt: false,
    motes: 0,
    models: false,
    skyDetail: 3,
    rays: 0,
    rayScale: 0.5,
    world: false,
    turf: 0,
    detail: 0,
    ao: 0,
    dof: false,
    flare: false,
    clouds: 0,
    water: 0,
  },
  medium: {
    dpr: 1.5,
    shadow: 2048,
    shadowRadius: 1,
    far: 1024,
    samples: 0,
    filter: 'fxaa',
    decor: 1,
    grass: 16000,
    bloom: false,
    grade: true,
    tilt: false,
    motes: 0,
    models: true,
    skyDetail: 4,
    rays: 12,
    rayScale: 0.35,
    world: true,
    turf: 4,
    detail: 1,
    ao: 0,
    dof: false,
    flare: false,
    clouds: 0,
    water: 1,
  },
  high: {
    dpr: 1.5,
    shadow: 2048,
    shadowRadius: 2,
    far: 2048,
    samples: 0,
    filter: 'fxaa',
    decor: 1,
    grass: 40000,
    bloom: true,
    grade: true,
    tilt: false,
    motes: 260,
    models: true,
    skyDetail: 5,
    rays: 16,
    rayScale: 0.4,
    world: true,
    turf: 5,
    detail: 2,
    ao: 1,
    dof: false,
    flare: true,
    clouds: 1,
    water: 1,
  },
  ultra: {
    dpr: 2,
    shadow: 3072,
    shadowRadius: 2,
    far: 2048,
    samples: 0,
    filter: 'smaa',
    decor: 1.3,
    grass: 70000,
    bloom: true,
    grade: true,
    tilt: false,
    motes: 700,
    models: true,
    skyDetail: 6,
    rays: 14,
    rayScale: 0.38,
    world: true,
    turf: 6,
    detail: 3,
    ao: 1,
    dof: true,
    flare: true,
    clouds: 1,
    water: 2,
  },
  // v2.0: for desktop graphics cards (aim: 60 fps at 1440p on an RTX 2060).
  cinematic: {
    dpr: 2,
    shadow: 4096,
    shadowRadius: 2,
    far: 4096,
    samples: 0,
    filter: 'smaa',
    decor: 1.5,
    grass: 120000,
    bloom: true,
    grade: true,
    tilt: false,
    motes: 1200,
    models: true,
    skyDetail: 6,
    rays: 28,
    rayScale: 0.5,
    world: true,
    turf: 8,
    detail: 4,
    ao: 2,
    dof: true,
    flare: true,
    clouds: 2,
    water: 2,
  },
};

/** Tone mapping curve (see CompositePass): 0 ACES, 1 Khronos neutral, 2 AgX, 3 ACES per channel. */
const TONE = 0;

/** Time between backdrop frames (a hair under 1/30 s, so a 60 Hz screen draws every other one). */
const SOFT_FRAME = 0.031;

/** Owns the WebGL renderer, scene, camera, lights, sky, environment lighting and post-processing. */
export class Renderer {
  /** Backdrop mode (see setSoft). */
  private soft = false;
  /** Seconds since the backdrop was last drawn. */
  private pending = 0;
  /** SMAA, when chosen (FXAA lives in the finish pass). */
  private smaa: SMAAPass | null = null;
  private fxaa = false;
  readonly gl: THREE.WebGLRenderer;
  /** The VSync setting: every frame, or an even 60 fps (see pacing.ts). */
  readonly pacer: FramePacer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  private readonly farSun: THREE.DirectionalLight;
  /** The hole whose landscape the far shadow map shows, and whether it must be drawn again. */
  private farRoot: THREE.Object3D | null = null;
  private farDirty = false;
  private readonly farDir = new THREE.Vector3();
  readonly hemi: THREE.HemisphereLight;
  private readonly skyDome: SkyDome;
  private readonly sky: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly pmrem: THREE.PMREMGenerator;
  private envTex: THREE.Texture | null = null;
  private composer: EffectComposer | null = null;
  private bloom: GlowPass | null = null;
  private finish: FinishPass | null = null;
  private rays: GodRaysPass | null = null;
  private grade: CompositePass | null = null;
  private ao: AoPass | null = null;
  private dof: DofPass | null = null;
  private probe: ProbePass | null = null;
  /**
   * Where the camera is focused (the ball): depth of field keeps it sharp. Null means the middle
   * of the view. Set it every frame; it is smoothed here.
   */
  focus: THREE.Vector3 | null = null;
  /** Lets the sun drift slowly across the sky while you play. */
  private dynamicSun = true;
  /** Centre and radius the shadow camera is fitted to (the sun is re-aimed every frame). */
  private readonly shadowCenter = new THREE.Vector3();
  private shadowRadius = 20;
  /** Anti-aliasing setting (auto = the quality tier's choice). */
  private aa: AntiAlias = 'auto';
  /** Frame counter: the film grain gets a fresh pattern every frame. */
  private frame = 0;
  /** Film grain 0..100 (0 = off). */
  private grainLevel = 0;
  private readonly ambience = new Ambience();
  private time = 0;
  private lastDt = 0;
  quality: Quality = 'high';
  contextLost = false;
  private lastTheme: Theme | null = null;
  /** Direction towards the sun (per world; drives the sky and the shadows). */
  private readonly sunDir = new THREE.Vector3(0.55, 0.75, 0.38).normalize();
  /** Where the sun stands in the sky (a little lower than its light comes from, see seenSun). */
  private readonly skySun = this.sunDir.clone();
  /** The ground has been baked for the hole on show (see bakeGround). */
  private grounded = false;
  /** How far the drifting clouds have moved (metres). */
  private readonly cloudDrift = new THREE.Vector2();

  constructor(container: HTMLElement) {
    installHaze();
    this.gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.pacer = new FramePacer();
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.0;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.gl.domElement);
    this.gl.domElement.id = 'game-canvas';
    // Mobile GPUs can drop the context under memory pressure: allow WebGL to restore it, then
    // rebuild the post stack and sky lighting (three.js re-uploads meshes/textures by itself).
    this.gl.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      console.warn('[render] WebGL context lost');
      this.contextLost = true;
    });
    this.gl.domElement.addEventListener('webglcontextrestored', () => {
      console.warn('[render] WebGL context restored');
      this.contextLost = false;
      this.setQuality(this.quality);
      if (this.lastTheme) this.applyTheme(this.lastTheme);
    });
    const glc = this.gl.getContext();
    const dbg = glc.getExtension('WEBGL_debug_renderer_info');
    console.info(
      `[render] ${dbg ? glc.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'GPU'} | maxTex ${glc.getParameter(glc.MAX_TEXTURE_SIZE)} | dpr ${devicePixelRatio} | ${innerWidth}x${innerHeight}`,
    );
    this.pmrem = new THREE.PMREMGenerator(this.gl);

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 600);
    this.camera.userData.main = true;
    this.scene.fog = new THREE.Fog(0xcfe9ff, 40, 200);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x88aa77, 0.55);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target);
    // Carries only the far shadow map (no light of its own; worldLight.ts skips it when shading).
    this.farSun = new THREE.DirectionalLight(0xffffff, 0);
    this.farSun.shadow.autoUpdate = false;
    this.farSun.shadow.bias = -0.002;
    this.farSun.shadow.normalBias = 0.12;
    this.farSun.shadow.radius = 3;
    this.scene.add(this.farSun, this.farSun.target);
    // Overlays and late effects are drawn on layers of their own (see scenePass.ts).
    for (const l of [this.hemi, this.sun, this.farSun]) l.layers.enableAll();
    this.camera.layers.enableAll();

    this.skyDome = new SkyDome(this.skySun);
    this.skyMat = this.skyDome.material;
    this.sky = this.skyDome.mesh;
    this.scene.add(this.sky);

    this.scene.add(this.ambience.points);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(q: Quality): void {
    if (!(q in TIERS)) q = 'high';
    this.quality = q;
    const T = TIERS[q];
    setNatureEnabled(T.models);
    this.skyDome.setTier(this.gl, T);
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, T.dpr));
    this.gl.shadowMap.enabled = T.shadow > 0;
    if (T.shadow) {
      this.sun.shadow.mapSize.set(T.shadow, T.shadow);
      this.sun.shadow.radius = T.shadowRadius;
    }
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.farSun.shadow.map?.dispose();
    this.farSun.shadow.map = null;
    this.farSun.castShadow = false;
    worldLight.farOn.value = 0;
    this.farDirty = true;
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    this.finish = null;
    this.smaa = null;
    this.rays = null;
    this.grade = null;
    this.ao = null;
    this.dof = null;
    this.probe = null;
    const size = this.gl.getDrawingBufferSize(new THREE.Vector2());
    // Only the buffer the scene is drawn into needs MSAA (RenderPass draws into readBuffer =
    // renderTarget2); the ping-pong partner stays single-sampled.
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(this.gl, rt);
    const aa = this.aa === 'auto' ? { samples: T.samples, filter: T.filter } : AA[this.aa];
    const glc = this.gl.getContext() as WebGL2RenderingContext;
    this.composer.renderTarget2.samples = Math.min(aa.samples, glc.getParameter(glc.MAX_SAMPLES) as number);
    // Light shafts, ambient occlusion, depth of field and the lens flare read the scene's depth,
    // so the scene target keeps a depth texture.
    const raysOn = T.rays > 0 && T.shadow > 0 && T.grade;
    if (raysOn || T.water > 0 || T.ao > 0 || T.dof || T.flare)
      this.composer.renderTarget2.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
    const depth = this.composer.renderTarget2.depthTexture;
    this.composer.addPass(new ScenePass(this.scene, this.camera, depth, T.water > 0));
    // None of these draws on the scene itself: they make small pictures the composite pass lays on.
    if (depth && (T.dof || T.flare)) {
      this.probe = new ProbePass(this.camera, depth);
      this.composer.addPass(this.probe);
    }
    if (depth && T.ao > 0) {
      this.ao = new AoPass(this.camera, depth, { scale: 0.5, slices: 2, steps: T.ao === 2 ? 5 : 3 });
      this.composer.addPass(this.ao);
    }
    if (depth && T.dof && this.probe) {
      this.dof = new DofPass(this.camera, depth, this.probe, { taps: this.quality === 'cinematic' ? 40 : 20 });
      this.composer.addPass(this.dof);
    }
    if (T.bloom) {
      // Soft threshold: only the brightest things glow (lamps, coins, neon, the sun), so large pale
      // lit surfaces (ice, snow, sky) never wash out.
      this.bloom = new GlowPass(1.0, 0.7);
      this.composer.addPass(this.bloom);
    }
    this.fxaa = aa.filter === 'fxaa';
    const smaa = aa.filter === 'smaa';
    this.grade = new CompositePass({
      grade: T.grade,
      tilt: T.tilt,
      glow: this.bloom?.texture ?? null,
      ao: this.ao,
      dof: this.dof,
      flare: T.flare,
      probe: this.probe,
      depth,
      camera: this.camera,
      // SMAA reads the composer's buffers; otherwise a small 8-bit one will do.
      ownTarget: !smaa,
    });
    if (raysOn) {
      // The shafts are drawn early (before the glow) but laid on by the composite pass.
      this.rays = new GodRaysPass(this.camera, this.sun, depth!, this.grade.uniforms, {
        steps: T.rays,
        scale: T.rayScale,
      });
      this.composer.insertPass(this.rays, 1);
      this.configureRays();
    }
    this.composer.addPass(this.grade);
    this.configureGrade();
    // Edge filters work on the finished picture (after tone mapping), before the grain.
    if (smaa) {
      this.smaa = new SMAAPass();
      this.smaa.enabled = !this.soft;
      this.composer.addPass(this.smaa);
    }
    this.finish = new FinishPass(this.grade.output);
    this.composer.addPass(this.finish);
    this.setGrain(this.grainLevel);
    this.ambience.setCount(T.motes);
    this.resize();
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((mm) => (mm.needsUpdate = true));
    });
  }

  /** Anti-aliasing method; rebuilds the post stack when it changes. */
  setAntiAlias(aa: AntiAlias): void {
    if (!(aa in AA) && aa !== 'auto') aa = 'auto';
    if (aa === this.aa) return;
    this.aa = aa;
    this.setQuality(this.quality);
  }

  /** Moving sun on or off; off puts the sun back in its resting place. */
  setDynamicSun(on: boolean): void {
    if (on === this.dynamicSun) return;
    this.dynamicSun = on;
    this.skyDome.driftOn = on;
    if (!on && this.lastTheme) {
      sunAt(this.lastTheme, null, this.sunDir);
      this.aimSun();
    }
  }

  /** Reduced motion: stars, aurora, clouds and the things in the air stand still. */
  setReducedMotion(on: boolean): void {
    this.skyDome.reducedMotion = on;
  }

  /** The finish pass smooths edges (not behind menus: the blur does it) and adds grain. */
  private setUpFinish(): void {
    const f = this.finish;
    if (!f) return;
    const fxaa = this.fxaa && !this.soft;
    f.uniforms.uFxaa.value = fxaa ? 1 : 0;
    // With nothing to do it is switched off, and the pass before it draws to the screen itself.
    f.enabled = fxaa || this.grainLevel > 0;
  }

  /** Film grain strength, 0 (off) to 100. */
  setGrain(level: number): void {
    this.grainLevel = Math.max(0, Math.min(100, level || 0));
    // v1.8.0 topped out at 0.17, far too strong; 100 is now a clearly visible but tasteful grain.
    if (this.finish) this.finish.uniforms.uAmount.value = Math.pow(this.grainLevel / 100, 1.2) * 0.055;
    this.setUpFinish();
  }

  applyTheme(theme: Theme): void {
    this.lastTheme = theme;
    const look = lookFor(theme);
    this.skyDome.applyTheme(theme, look);
    sunAt(theme, this.dynamicSun ? this.time : null, this.sunDir);
    seenSun(theme, this.sunDir, this.skySun);
    liveSun.copy(this.sunDir);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(theme.fog);
    // Heavy fog (the Fog Bank omen): exact distances from the camera, and the sky itself turns
    // to fog (see SkyDome.applyTheme) so the course can't be read against it.
    const dense = theme.fogFar < 40;
    fog.near = dense ? theme.fogNear : theme.fogNear * 1.1;
    fog.far = dense ? theme.fogFar : theme.fogFar * 1.9;
    this.sun.color.set(theme.sun);
    this.sun.intensity = theme.sunIntensity * 1.35;
    this.hemi.color.set(theme.ambient);
    this.hemi.groundColor.set(theme.ground).lerp(new THREE.Color(look.bounce), 0.6);
    this.hemi.intensity = look.fill;
    this.scene.environmentIntensity = look.env;
    liveSkyLight.set(look.skyMid).lerp(new THREE.Color(look.skyBottom), 0.35).multiplyScalar(look.env * Math.PI);
    worldLight.cloudAmount.value = dense ? 0 : this.skyDome.shadow;
    this.configureRays();
    this.configureGrade();
    this.ambience.applyTheme(theme);
    this.buildEnvironment();
  }

  /** Image-based lighting from the current sky (soft ambient + sky reflections). */
  private buildEnvironment(): void {
    const envScene = new THREE.Scene();
    const skyMat = this.skyDome.envMaterial();
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat);
    envScene.add(mesh);
    const rt = this.pmrem.fromScene(envScene, 0.02);
    this.envTex?.dispose();
    this.envTex = rt.texture;
    this.scene.environment = this.envTex;
    mesh.geometry.dispose();
    skyMat.dispose();
  }

  /** Fit the sun's shadow camera around the current hole and point the sky's sun glow. */
  fitShadow(min: THREE.Vector3, max: THREE.Vector3): void {
    const c = min.clone().add(max).multiplyScalar(0.5);
    const r = min.distanceTo(max) / 2 + 3;
    this.shadowCenter.copy(c);
    this.shadowRadius = r;
    this.groundY = min.y;
    this.aimSun();
    this.configureRays();
    this.configureGrade();
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = 1;
    cam.far = r * 2 + 40;
    cam.updateProjectionMatrix();
  }

  /**
   * Bakes the contact shade round a freshly built hole (or its rebuilt scenery) and adds the
   * world-lighting extras to its materials. Cheap (a few small draws), once per hole.
   */
  bakeGround(root: THREE.Object3D, min: THREE.Vector3, max: THREE.Vector3): void {
    if (this.contextLost) return;
    try {
      bakeGround(this.gl, root, min, max);
      this.grounded = true;
    } catch (e) {
      console.warn('[render] ground bake failed', e);
      this.grounded = false;
    }
    this.farRoot = root;
    this.farDirty = true;
    // A couple of frames on, once the balls and their trimmings exist.
    this.warmIn = WARM_COMPILE + WARM_DRAW;
    try {
      (this.trail ??= new GrassTrail(this.gl)).reset(min, max);
    } catch (e) {
      console.warn('[render] grass trail failed', e);
      this.trail?.dispose();
      this.trail = null;
    }
  }

  /** Where balls roll over the green, its grass is pressed down for a few seconds. */
  private trail: GrassTrail | null = null;

  /** Presses the balls into the green's grass; call once a frame (dt 0 while paused). */
  pressGrass(dt: number, balls: readonly PressingBall[]): void {
    if (this.contextLost) return;
    this.trail?.update(dt, balls, TIERS[this.quality].turf > 0);
  }

  /** Lowest point of the current hole: the light-shaft haze lies on it. */
  private groundY = 0;

  /** Points the sun (light, shadows, sky disc, water glints) along `sunDir`. */
  private aimSun(): void {
    const dir = this.sunDir;
    this.sun.position.copy(this.shadowCenter).addScaledVector(dir, this.shadowRadius + 15);
    this.sun.target.position.copy(this.shadowCenter);
    if (this.lastTheme) seenSun(this.lastTheme, dir, this.skySun);
    else this.skySun.copy(dir);
    this.skyMat.uniforms.uSunDir.value.copy(this.skySun);
    this.rays?.seenSun.copy(this.skySun);
    liveSun.copy(dir);
    liveSeen.copy(this.skySun);
    setHazeSun(this.skySun);
    const up = Math.max(0.15, dir.y);
    worldLight.sunSlope.value.set(dir.x / up, dir.z / up);
    // A moving sun redraws the far shadows now and then (every couple of degrees).
    if (this.farDir.dot(dir) < Math.cos(THREE.MathUtils.degToRad(2))) this.farDirty = true;
  }

  /**
   * Draws the far shadow map: every tree, rock and hill round the hole, from the sun, into one
   * coarse map (about 6 to 12 cm a texel). Only on a new hole, a quality change or a sun that has
   * moved, so it costs one extra shadow pass then and a single lookup a pixel (past the course)
   * after that. Far scenery that stays out of the sharp map (it never reaches the course) is
   * marked `farCaster` and casts into this one only.
   */
  private bakeFar(): THREE.Object3D[] {
    this.farDirty = false;
    const size = TIERS[this.quality].far;
    const root = this.farRoot;
    if (!size || !this.gl.shadowMap.enabled || !root?.parent) {
      worldLight.farOn.value = 0;
      return [];
    }
    const c = this.shadowCenter;
    const box = new THREE.Box3().setFromObject(root);
    const reach = Math.min(
      130,
      Math.max(box.max.x - c.x, c.x - box.min.x, box.max.z - c.z, c.z - box.min.z, this.shadowRadius) + 4,
    );
    const L = this.farSun;
    L.shadow.mapSize.set(size, size);
    L.position.copy(c).addScaledVector(this.sunDir, reach + 60);
    L.target.position.copy(c);
    const cam = L.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 1;
    cam.far = (reach + 60) * 2;
    cam.updateProjectionMatrix();
    const lit: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (o.userData.farCaster && !o.castShadow) {
        o.castShadow = true;
        lit.push(o);
      }
    });
    // Drawn by this frame's shadow pass; after that it stays as it is (autoUpdate is off).
    L.castShadow = true;
    L.shadow.needsUpdate = true;
    worldLight.farOn.value = 1;
    this.farDir.copy(this.sunDir);
    return lit;
  }

  /** Colour grade and distance haze of the world and time of day on show. */
  private configureGrade(): void {
    const theme = this.lastTheme;
    if (!theme) return;
    const look = lookFor(theme);
    const { warm, cool } = hazeColors(look);
    setHaze(
      { warm, cool, density: look.haze, height: look.hazeHeight },
      this.groundY,
      theme.fogFar < 40 || !TIERS[this.quality].grade,
    );
    const g = gradeFor(theme);
    this.gl.toneMappingExposure = g.exposure;
    if (!this.grade) return;
    const u = this.grade.uniforms;
    u.uTone.value = TONE;
    u.uVignette.value = g.vignette;
    u.uSaturation.value = g.saturation;
    u.uContrast.value = g.contrast;
    u.uShadowTint.value.set(...g.shadow);
    u.uHighTint.value.set(...g.high);
    const ao = new THREE.Color(g.aoTint);
    u.uAoTint.value.set(ao.r, ao.g, ao.b);
    // Contact shade is laid on after the fog, so it has to end where the fog does: in the Fog Bank
    // omen (fog ends at ~11 m) it used to draw dark outlines of trees and rocks through the fog.
    u.uAo.value.z = theme.fogFar < 40 ? theme.fogFar * 0.8 : 60;
    u.uSunColor.value.set(theme.sun);
  }

  /** Per-world light-shaft colour and strength (none in space or in thick fog). */
  private configureRays(): void {
    const theme = this.lastTheme;
    if (!this.rays || !theme) return;
    const look = lookFor(theme);
    const dense = theme.fogFar < 40;
    this.rays.seenSun.copy(this.skySun);
    this.rays.configure(look.rayColor, dense ? look.rays * 0.4 : look.rays, this.groundY, dense ? 0 : look.beams);
  }

  /**
   * Behind the menus the course is only a backdrop: it is blurred, so it needs no edge smoothing,
   * and it is drawn about 30 times a second. The resolution is left alone.
   */
  setSoft(on: boolean): void {
    if (this.soft === on) return;
    this.soft = on;
    this.pending = Infinity;
    if (this.smaa) this.smaa.enabled = !on;
    this.setUpFinish();
    this.gl.domElement.classList.toggle('soft', on);
  }

  resize(): void {
    // A resized canvas is blank until the next frame is drawn.
    this.pending = Infinity;
    const w = window.innerWidth,
      h = window.innerHeight;
    this.gl.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 68 : 52;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    if (this.finish) this.finish.uniforms.uSize.value = Math.max(1, this.gl.getPixelRatio() * 0.9);
  }

  /**
   * Compile every shader and upload every texture the scene uses, now (while a new hole loads and
   * its intro holds still on the cup) instead of the first time each piece comes into view: that
   * stall, mid-flyover, was the intro's remaining hitch (v1.9).
   */
  warmUp(): void {
    if (this.contextLost) return;
    const prev = this.gl.getRenderTarget();
    try {
      // For the target the scene is drawn into (the composer's): its programs differ from the
      // screen's (tone mapping and colour space are applied later, in the finish pass).
      if (this.composer) this.gl.setRenderTarget(this.composer.renderTarget2);
      this.gl.compile(this.scene, this.camera);
      const seen = new Set<THREE.Texture>();
      this.scene.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!mat) return;
        for (const m of Array.isArray(mat) ? mat : [mat])
          for (const v of Object.values(m))
            if (v && (v as THREE.Texture).isTexture && !seen.has(v as THREE.Texture)) {
              seen.add(v as THREE.Texture);
              this.gl.initTexture(v as THREE.Texture);
            }
      });
    } catch (e) {
      console.warn('[render] warm-up failed', e);
    } finally {
      this.gl.setRenderTarget(prev);
    }
  }

  render(dt = 1 / 60): void {
    if (this.contextLost) return;
    if (this.soft) {
      this.pending += dt;
      if (this.pending < SOFT_FRAME) return;
      dt = Math.min(0.1, this.pending);
      this.pending = 0;
    }
    this.time += dt;
    this.lastDt = dt;
    this.skyDome.update(dt, this.time);
    if (this.dynamicSun && this.lastTheme) {
      sunAt(this.lastTheme, this.time, this.sunDir);
      this.aimSun();
    }
    tickNature(this.time);
    // Clouds drift with the moving sun (both stay put when it is switched off).
    if (this.dynamicSun) this.cloudDrift.addScaledVector(BREEZE, dt);
    worldLight.cloudOffset.value.copy(this.cloudDrift).multiplyScalar(-worldLight.cloudScale.value);
    if (this.probe) {
      this.probe.focus = this.focus;
      this.probe.dt = dt;
      this.probe.sunDir.copy(this.sunDir);
    }
    this.frame = (this.frame + 1) % 100000;
    if (this.finish) this.finish.uniforms.uTime.value = this.frame;
    this.sky.position.copy(this.camera.position);
    this.ambience.update(
      this.time,
      this.camera,
      this.scene.fog as THREE.Fog,
      window.innerHeight * this.gl.getPixelRatio(),
    );
    // The far bake switches the far trees on as shadow casters for one frame. The near map must
    // not draw them too (that frame went about 15% darker: the shadow flicker in v1.15.0), so it
    // keeps last frame's picture then. Not before it has one, though: the bake waits a frame.
    const near = this.sun.shadow;
    const farLit = this.farDirty && near.map ? this.bakeFar() : [];
    if (farLit.length) {
      near.autoUpdate = false;
      near.needsUpdate = false;
    }
    try {
      if (this.warmIn > 0) {
        this.warmIn--;
        if (this.warmIn === WARM_DRAW) this.warmCompile();
        else if (this.warmIn === 0) this.warmDraw();
      }
      this.draw();
    } finally {
      for (const o of farLit) o.castShadow = false;
      near.autoUpdate = true;
    }
  }

  /** Frames left in the hole's warm-up (see warmCompile and warmDraw; 0 = nothing to do). */
  private warmIn = 0;

  /**
   * Finishes what warmUp() starts, in two steps, so nothing compiles mid-play: the ball, putter,
   * aim line, trails and the shadow variants of each only appear once the intro ends or the first
   * shot is hit, and each first-time compile stalled its frame for 15 to 50 ms then.
   *
   * First every shader the hole can need, hidden things included, goes to the driver, which
   * builds them on its own threads (KHR_parallel_shader_compile) while play goes on.
   */
  private warmCompile(): void {
    const hidden = this.showHidden();
    const prev = this.gl.getRenderTarget();
    try {
      if (this.composer) this.gl.setRenderTarget(this.composer.renderTarget2);
      void this.gl.compileAsync(this.scene, this.camera).catch(() => undefined);
    } catch (e) {
      console.warn('[render] warm-up failed', e);
    } finally {
      this.gl.setRenderTarget(prev);
      for (const o of hidden) o.visible = false;
    }
  }

  /**
   * Then, once those are built, one draw of everything with nothing culled: Metal (ANGLE) only
   * finishes a shader on its first real draw. It goes into the composer's scene buffer, which the
   * next frame clears, and only a pixel of it is touched, so nothing of it is ever seen. (Drawn
   * as a whole frame straight away it took up to 2 s on an M2, and could flash black.)
   */
  private warmDraw(): void {
    const hidden = this.showHidden();
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
    });
    // The far shadows keep their last bake: everything shown here must not land in it.
    const farBake = this.farSun.shadow.needsUpdate;
    this.farSun.shadow.needsUpdate = false;
    const rt = this.composer?.renderTarget2 ?? null;
    const prev = this.gl.getRenderTarget();
    const t = performance.now();
    try {
      if (rt) {
        rt.scissor.set(0, 0, 1, 1);
        rt.scissorTest = true;
      }
      worldLight.on.value = this.grounded && TIERS[this.quality].world ? 1 : 0;
      turfGrass.value = TIERS[this.quality].turf;
      this.gl.setRenderTarget(rt);
      if (!rt) this.gl.setScissor(0, 0, 1, 1);
      if (!rt) this.gl.setScissorTest(true);
      this.gl.render(this.scene, this.camera);
    } catch (e) {
      console.warn('[render] warm-up failed', e);
    } finally {
      worldLight.on.value = 0;
      if (rt) rt.scissorTest = false;
      else this.gl.setScissorTest(false);
      this.gl.setRenderTarget(prev);
      this.farSun.shadow.needsUpdate = farBake;
      for (const o of hidden) o.visible = false;
      for (const o of culled) o.frustumCulled = true;
    }
    console.info(`[render] warm-up drew everything in ${Math.round(performance.now() - t)} ms`);
  }

  /** Shows everything hidden in the scene; returns what to hide again. */
  private showHidden(): THREE.Object3D[] {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        o.visible = true;
        hidden.push(o);
      }
    });
    return hidden;
  }

  private draw(): void {
    if (this.composer) {
      // The composer ping-pongs two buffers and only renderTarget2 is multisampled. With an odd
      // number of swapping passes (such as the finish pass alone) the
      // scene landed in the plain buffer every other frame, so edges flickered between smooth
      // and jagged. Always start the frame from the multisampled buffer.
      const c = this.composer;
      if (c.readBuffer !== c.renderTarget2) c.swapBuffers();
      worldLight.on.value = this.grounded && TIERS[this.quality].world ? 1 : 0;
      turfGrass.value = TIERS[this.quality].turf;
      try {
        for (const hook of beforeScene)
          hook({ gl: this.gl, scene: this.scene, camera: this.camera, dt: this.lastDt, time: this.time });
        c.render();
      } finally {
        // Off again for the menus' own little renderers, which share some materials.
        worldLight.on.value = 0;
      }
    } else {
      turfGrass.value = TIERS[this.quality].turf;
      this.gl.render(this.scene, this.camera);
    }
  }
}
