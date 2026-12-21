import * as THREE from 'three';
import { animateCoil } from '../rendering/ToolPutters';
import { animateIcePick } from '../rendering/IcePick';
import { PHYSICS, type Loadout } from '@ppp/shared';
import { BallView, buildPutter } from '../rendering/BallView';
import { Particles } from '../rendering/Particles';
import { FloatingIsland, stageLights } from '../rendering/FloatingIsland';
import { smoothstep } from '../rendering/noise';
import { LATE_LAYER } from '../rendering/scenePass';
import { audio } from '../audio/Audio';
import { h } from './dom';
import { ISLAND, arrange, buildPlaces, type Place, type PlaceId, type PlaceState } from './menuPlaces';

const R = PHYSICS.ballRadius;
const CONFETTI = ['#ff5fa2', '#ffd23f', '#34c3ff', '#6ad04a', '#8a5cff', '#ffffff'];
/** Per layout: how far the camera looks down, and the half width/height to fit. */
const VIEW = {
  wide: { pitch: 0.34, fit: [1.45, 0.98] },
  tall: { pitch: 0.72, fit: [0.95, 1.38] },
} as const;
/** Stepping stones from the front of the island up to the ball, per layout: [x, z, radius]. */
const PATH: Record<'wide' | 'tall', [number, number, number][]> = {
  wide: [
    [0.14, 0.73, 0.075],
    [0.03, 0.56, 0.07],
    [0.08, 0.4, 0.066],
  ],
  tall: [
    [0.04, 1.17, 0.075],
    [-0.05, 0.98, 0.07],
    [0.04, 0.8, 0.072],
    [-0.03, 0.62, 0.068],
    [0.02, 0.45, 0.064],
  ],
};

/**
 * The main menu's island: your own ball (skin + hat) stands in the middle with your putter
 * beside it, and around it are places that open screens (see menuPlaces).
 * It idles with small hops, turns to look at the pointer, spins when dragged and plays its
 * victory animation (with confetti) when poked. Owns its own transparent WebGL canvas so the
 * course backdrop shows through; dispose() frees it when the menu closes.
 */
export class MenuHero {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 40);
  /** Turns as a whole (ball + putter) to look at the pointer / follow drags. */
  private readonly char = new THREE.Group();
  /** The island itself, rebuilt when the window turns from wide to tall or back. */
  private island: FloatingIsland | null = null;
  private upright: boolean | null = null;
  private readonly lights: { dispose(): void };
  private ball: BallView | null = null;
  private putter: THREE.Group | null = null;
  private readonly shadow: THREE.Mesh;
  private readonly particles = new Particles();
  private readonly ro: ResizeObserver;
  private raf = 0;
  private t = 0;
  private last = performance.now();
  private disposed = false;
  /** Yaw of the character, its drag spin velocity and the pointer-follow target. */
  private yaw = -0.35;
  private spin = 0;
  private lookYaw = -0.35;
  private drag: { x: number; moved: number } | null = null;
  private nextHop = 1.6;
  private hopT = -1;
  reducedMotion = false;
  /** Called when the ball is poked (click/tap without dragging). */
  onPoke: (() => void) | null = null;
  /** Called when a place on the island is clicked. */
  onOpen: ((id: PlaceId) => void) | null = null;
  /** Name tags over the places: real buttons, to be laid over the canvas by the menu. */
  readonly tags: HTMLButtonElement[];
  private readonly places: Place[];
  private readonly lift: number[];
  private readonly own: { dispose(): void }[] = [];
  private hover: PlaceId | null = null;
  private readonly ray = new THREE.Raycaster();

  constructor(
    state: PlaceState,
    private readonly detail = 1,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hero-canvas';
    // Auras, sparks and trails: the game draws those after its water.
    this.camera.layers.enable(LATE_LAYER);
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.gl.setPixelRatio(Math.min(2, devicePixelRatio));
    this.gl.setClearColor(0x000000, 0);
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 0.86;

    // Warm key with soft shadows, cool fill, a pink rim from behind and a soft room to reflect.
    this.lights = stageLights(this.scene, this.gl, 1.75);

    // Soft contact shadow under the ball (shrinks as it hops).
    const sc = document.createElement('canvas');
    sc.width = sc.height = 64;
    const cx = sc.getContext('2d')!;
    const grd = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(20,30,10,0.45)');
    grd.addColorStop(1, 'rgba(20,30,10,0)');
    cx.fillStyle = grd;
    cx.fillRect(0, 0, 64, 64);
    const shTex = new THREE.CanvasTexture(sc);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.006;

    this.scene.add(this.char, this.shadow, this.particles.points);

    this.places = buildPlaces(state, this.own);
    this.lift = this.places.map(() => 0);
    for (const p of this.places) {
      this.scene.add(p.root);
      p.root.traverse((o) => (o.receiveShadow = true));
    }
    this.tags = this.places.map((p) =>
      h(
        'button',
        {
          class: `place-tag p-${p.id}`,
          title: p.name,
          'aria-label': p.name,
          onclick: () => this.onOpen?.(p.id),
          onpointerenter: () => this.setHover(p.id),
          onpointerleave: () => this.setHover(null),
          onfocus: () => this.setHover(p.id),
          onblur: () => this.setHover(null),
        },
        h('span', { class: 'pt-ico' }, p.icon),
        h('span', { class: 'pt-name' }, p.name),
        p.id === 'capsules' && state.cases ? h('i', { class: 'pt-count' }, String(state.cases)) : null,
      ),
    );

    this.canvas.addEventListener('pointerleave', this.onLeaveCanvas);
    this.canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    this.loop();
  }

  setLoadout(l: Loadout): void {
    this.ball?.dispose();
    this.putter?.removeFromParent();
    this.ball = new BallView('hero', l, false);
    this.char.add(this.ball.root);
    // The full-size putter is ~7 ball radii tall; at half size it reads as the ball's club.
    this.putter = buildPutter(l.putter, l);
    this.putter.scale.setScalar(0.5);
    this.putter.position.set(R * 1.35, 0, 0.02);
    this.putter.rotation.set(0.05, -0.5, -0.32);
    this.char.add(this.putter);
    this.ball.update(new THREE.Vector3(0, R, 0), new THREE.Vector3(), 0, false, true);
    this.frame(0);
  }

  /** Poke: play the equipped victory animation with a burst of confetti. */
  poke(): void {
    if (!this.ball) return;
    // Its own idle hop would add to the jump and carry it out of the picture.
    this.hopT = -1;
    this.nextHop = 3;
    this.ball.celebrateWithin(this.headroom(this.ball));
    this.particles.burst(new THREE.Vector3(0, R * 2, 0), {
      count: 70,
      colors: CONFETTI,
      speed: 1.6,
      spread: 0.5,
      up: 1.5,
      life: 1.2,
      size: 0.035,
      gravity: -2.6,
    });
    this.onPoke?.();
  }

  /** How far the ball can rise before its hat leaves the top of the picture. */
  private headroom(ball: BallView): number {
    this.ray.setFromCamera(new THREE.Vector2(0, 1), this.camera);
    const { origin, direction } = this.ray.ray;
    // The height at which the top edge of the view passes over the ball (z = 0).
    const top = origin.y - (origin.z / direction.z) * direction.y;
    return top - R - ball.crownHeight() - 0.04;
  }

  /** The place under a pointer position, if any. */
  private placeAt(x: number, y: number): PlaceId | null {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const at = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
    this.ray.setFromCamera(at, this.camera);
    const hit = this.ray.intersectObjects(
      this.places.map((p) => p.root),
      true,
    )[0];
    for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent)
      if (o.userData.place) return o.userData.place as PlaceId;
    return null;
  }

  private setHover(id: PlaceId | null): void {
    if (id === this.hover) return;
    this.hover = id;
    this.canvas.style.cursor = id ? 'pointer' : '';
    this.places.forEach((p, i) => this.tags[i].classList.toggle('on', p.id === id));
  }

  private readonly onLeaveCanvas = (): void => this.setHover(null);

  private readonly onDown = (e: PointerEvent): void => {
    this.drag = { x: e.clientX, moved: 0 };
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (this.drag) {
      const dx = e.clientX - this.drag.x;
      this.drag.x = e.clientX;
      this.drag.moved += Math.abs(dx);
      this.yaw += dx * 0.012;
      this.spin = dx * 0.6;
      this.lookYaw = this.yaw;
      return;
    }
    if (e.target === this.canvas) this.setHover(this.placeAt(e.clientX, e.clientY));
    // Look towards the pointer (only roughly: a gentle head turn, not a full spin).
    const r = this.canvas.getBoundingClientRect();
    if (!r.width) return;
    const nx = ((e.clientX - (r.left + r.width / 2)) / Math.max(320, window.innerWidth / 2)) * 1.0;
    this.lookYaw = Math.max(-1, Math.min(1, nx)) * 0.9 - 0.15;
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (!this.drag) return;
    const tap = this.drag.moved < 6;
    this.drag = null;
    if (!tap) return;
    const place = this.placeAt(e.clientX, e.clientY);
    if (!place) return this.poke();
    audio.ui('click');
    this.onOpen?.(place);
  };

  /**
   * Grow the island for one layout: the grass is cleared under each place (and kept short round
   * it), mown round the ball and absent on the stepping stones.
   */
  private buildIsland(upright: boolean): void {
    this.upright = upright;
    this.island?.dispose();
    const feet = this.places.map((p) => {
      const { min, max } = p.foot;
      const yaw = p.root.rotation.y;
      return {
        x: p.root.position.x,
        z: p.root.position.z,
        cos: Math.cos(yaw),
        sin: Math.sin(yaw),
        cx: (min.x + max.x) / 2,
        cz: (min.z + max.z) / 2,
        hx: (max.x - min.x) / 2,
        hz: (max.z - min.z) / 2,
      };
    });
    const growth = (x: number, z: number): number => {
      // Mown round the ball, so it stands on the lawn rather than in it.
      let g = 0.3 + 0.7 * smoothstep(0.14, 0.34, Math.hypot(x, z));
      for (const f of feet) {
        const dx = x - f.x,
          dz = z - f.z;
        // Distance to the footprint, a rectangle with well rounded corners (plates are round).
        const rr = Math.min(f.hx, f.hz) * 0.7;
        const qx = Math.abs(dx * f.cos - dz * f.sin - f.cx) - f.hx + rr;
        const qz = Math.abs(dx * f.sin + dz * f.cos - f.cz) - f.hz + rr;
        const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rr;
        g = Math.min(g, d < -0.02 ? 0 : 0.18 + 0.82 * smoothstep(-0.02, 0.15, d));
      }
      return g;
    };
    const [rx, rz] = upright ? ISLAND.tall : ISLAND.wide;
    this.island = new FloatingIsland({
      rx,
      rz,
      depth: 0.9,
      seed: 4,
      blades: 70000,
      flowers: 170,
      detail: this.detail,
      growth,
      stones: PATH[upright ? 'tall' : 'wide'],
    });
    this.scene.add(this.island.group);
  }

  private resize(): void {
    const w = this.canvas.clientWidth,
      tall = this.canvas.clientHeight;
    if (!w || !tall) return;
    this.gl.setSize(w, tall, false);
    this.camera.aspect = w / tall;
    // Tall windows get their own layout; then back off until the whole island fits.
    const upright = this.camera.aspect < 1;
    const view = upright ? VIEW.tall : VIEW.wide;
    arrange(this.places, upright);
    if (upright !== this.upright) this.buildIsland(upright);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    // Tags are a fixed size, so a short stage needs relatively more headroom for them.
    const headroom = tall / Math.max(120, tall - 40);
    const dist = Math.max((view.fit[1] * headroom) / tan, view.fit[0] / (tan * this.camera.aspect));
    this.camera.position.set(0, Math.sin(view.pitch) * dist, Math.cos(view.pitch) * dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    // The camera only moves on resize, so the name tags are placed here.
    this.places.forEach((p, i) => {
      const v = p.tag.clone().project(this.camera);
      const tag = this.tags[i];
      tag.classList.toggle('under', p.under);
      tag.style.left = `${(((v.x + 1) / 2) * w).toFixed(1)}px`;
      tag.style.top = `${(((1 - v.y) / 2) * tall).toFixed(1)}px`;
    });
    this.frame(0);
  }

  private readonly loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frame(dt);
  };

  private frame(dt: number): void {
    if (this.disposed) return;
    this.t += dt;
    const calm = this.reducedMotion;
    // Turning: drag spin coasts to a stop, then the ball eases back to look at the pointer.
    if (!this.drag) {
      if (Math.abs(this.spin) > 0.01) {
        this.yaw += this.spin * dt;
        this.spin *= Math.pow(0.04, dt);
        this.lookYaw = this.yaw;
      } else {
        const d = Math.atan2(Math.sin(this.lookYaw - this.yaw), Math.cos(this.lookYaw - this.yaw));
        this.yaw += d * Math.min(1, dt * 3);
      }
    }
    this.char.rotation.y = this.yaw;

    // Idle: a little hop every few seconds (squash on landing), plus a slow breathing sway.
    let y = 0;
    if (!calm) {
      this.nextHop -= dt;
      if (this.nextHop <= 0 && this.hopT < 0) {
        this.hopT = 0;
        this.nextHop = 2.4 + Math.random() * 2.2;
      }
      if (this.hopT >= 0) {
        this.hopT += dt;
        const k = this.hopT / 0.42;
        if (k >= 1) {
          this.hopT = -1;
          this.ball?.impact(0.55);
        } else y = Math.sin(k * Math.PI) * 0.14;
      }
      this.char.rotation.z = Math.sin(this.t * 1.7) * 0.03;
    }
    if (this.ball) this.ball.update(new THREE.Vector3(0, R + y, 0), new THREE.Vector3(), dt, false, calm);
    if (this.putter) animateCoil(this.putter, dt, calm);
    if (this.putter) animateIcePick(this.putter, dt, calm);
    if (this.putter) this.putter.rotation.z = -0.32 + (calm ? 0 : Math.sin(this.t * 1.7 + 0.6) * 0.04);
    // The shadow stays on the turf, shrinking while the ball is up.
    const lift = this.ball ? Math.max(0, this.ball.root.position.y - R) : 0;
    this.shadow.scale.setScalar(Math.max(0.35, 1 - lift * 1.6));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.25, 1 - lift * 1.4);

    this.places.forEach((p, i) => {
      const want = p.id === this.hover ? 1 : 0;
      this.lift[i] += (want - this.lift[i]) * Math.min(1, dt * 10);
      p.root.scale.setScalar(1 + this.lift[i] * 0.09);
      p.tick(calm ? 0 : this.t, this.lift[i]);
    });
    this.island?.update(calm ? 0 : this.t);
    this.particles.update(dt);
    this.gl.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.removeEventListener('pointerleave', this.onLeaveCanvas);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.ball?.dispose();
    this.island?.dispose();
    this.lights.dispose();
    for (const p of this.places) p.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const x of this.own) x.dispose();
    this.shadow.geometry.dispose();
    const sm = this.shadow.material as THREE.MeshBasicMaterial;
    sm.map?.dispose();
    sm.dispose();
    this.particles.points.geometry.dispose();
    (this.particles.points.material as THREE.Material).dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
