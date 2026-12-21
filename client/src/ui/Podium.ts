import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PHYSICS } from '@ppp/shared';
import { BallView } from '../rendering/BallView';
import { Particles } from '../rendering/Particles';
import { FloatingIsland, stageLights } from '../rendering/FloatingIsland';
import { smoothstep } from '../rendering/noise';
import { LATE_LAYER } from '../rendering/scenePass';
import { h } from './dom';
import { podiumLayout, stackTags, type PodiumLayout, type Standings } from './standings';

const R = PHYSICS.ballRadius;
const CONFETTI = ['#ff5fa2', '#ffd23f', '#34c3ff', '#6ad04a', '#8a5cff', '#ffffff'];

const INK = new THREE.Color('#2a1f5c');
/** How deep the steps are, front to back. */
const STEP_D = 0.44;

/**
 * The results podium: everyone's own ball (skin and hat) where they finished, the winners
 * celebrating, on glossy steps on a little grassy island. Owns its own transparent canvas,
 * like the menu island; dispose() frees it.
 */
export class Podium {
  readonly canvas: HTMLCanvasElement;
  /** Name and score over each ball, to be laid over the canvas. */
  readonly tags: HTMLElement[];
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40);
  private readonly layout: PodiumLayout;
  private readonly balls: { view: BallView; winner: boolean; next: number }[] = [];
  private readonly particles = new Particles();
  private readonly textures: THREE.Texture[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly island: FloatingIsland;
  private readonly lights: { dispose(): void };
  private readonly ro: ResizeObserver;
  private raf = 0;
  private t = 0;
  private last = performance.now();
  private disposed = false;

  constructor(
    standings: Standings,
    private readonly calm: boolean,
    detail = 1,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'podium-canvas';
    // Auras, sparks and trails: the game draws those after its water.
    this.camera.layers.enable(LATE_LAYER);
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.gl.setPixelRatio(Math.min(2, devicePixelRatio));
    this.gl.setClearColor(0x000000, 0);
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.1;
    this.layout = podiumLayout(standings);
    this.lights = stageLights(this.scene, this.gl, this.layout.halfWidth + 0.5);
    this.scene.add(this.particles.points);

    // The island: grass everywhere but under the steps, mown short round them and under any
    // ball standing on the lawn.
    const { steps, spots } = this.layout;
    const growth = (x: number, z: number): number => {
      let g = 1;
      for (const st of steps) {
        const qx = Math.abs(x - st.x) - st.w / 2,
          qz = Math.abs(z) - STEP_D / 2 - 0.02;
        const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
        g = Math.min(g, d < 0 ? 0 : 0.22 + 0.78 * smoothstep(0.01, 0.15, d));
      }
      for (const sp of spots)
        if (sp.y === 0)
          g = Math.min(
            g,
            0.3 + 0.7 * smoothstep(0.1 * sp.size, 0.28 * sp.size, Math.hypot(x - sp.x, z - sp.z)),
          );
      return g;
    };
    const rx = this.layout.halfWidth + 0.24,
      rz = 0.52;
    this.island = new FloatingIsland({
      rx,
      rz,
      depth: 0.62,
      seed: 11,
      blades: Math.round(18000 * Math.PI * rx * rz),
      flowers: Math.round(45 * Math.PI * rx * rz),
      detail,
      growth,
    });
    this.scene.add(this.island.group);
    for (const st of steps) this.step(st);

    this.tags = standings.list.map((who, i) => {
      const spot = this.layout.spots[i];
      const winner = standings.kind === 'ranked' ? who.place === 1 : standings.kind !== 'fallen';
      const holder = new THREE.Group();
      holder.position.set(spot.x, spot.y, spot.z);
      holder.scale.setScalar(spot.size);
      const view = new BallView(who.id, who.loadout, false);
      holder.add(view.root);
      this.scene.add(holder);
      view.update(new THREE.Vector3(0, R, 0), new THREE.Vector3(), 0, false, true);
      this.balls.push({ view, winner, next: 0.35 + i * 0.25 });
      return h(
        'div',
        { class: `pd-tag ${who.me ? 'me' : ''}` },
        h('b', {}, `${standings.kind === 'ranked' && winner ? '👑 ' : ''}${who.name}`),
        who.line ? h('small', {}, who.line) : null,
      );
    });

    if (!calm)
      this.balls.forEach((b, i) => {
        if (!b.winner) return;
        const s = this.layout.spots[i];
        this.particles.burst(new THREE.Vector3(s.x, s.y + 0.4, s.z), {
          count: 60,
          colors: CONFETTI,
          speed: 1.5,
          spread: 0.5,
          up: 1.6,
          life: 1.5,
          size: 0.035,
          gravity: -2.4,
        });
      });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    this.loop();
  }

  /** One glossy step: a dark foot, the coloured block, a pale cap and a medallion on the front. */
  private step(st: PodiumLayout['steps'][number]): void {
    // A touch deeper than the flat colour: the clearcoat and the room reflection lighten it.
    const color = new THREE.Color(st.color).offsetHSL(0, 0.14, -0.1);
    const gloss = (c: THREE.Color, rough = 0.42) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: rough,
        clearcoat: 0.6,
        clearcoatRoughness: 0.3,
      });
      this.owned.push(m);
      return m;
    };
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(st.x, y, z);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
      this.owned.push(geo);
      return m;
    };
    const w = st.w - 0.035;
    const h = Math.max(0.05, st.h);
    part(
      new RoundedBoxGeometry(w + 0.02, 0.045, STEP_D + 0.03, 3, 0.016),
      gloss(color.clone().lerp(INK, 0.45), 0.5),
      0.0225,
    );
    part(new RoundedBoxGeometry(w, h - 0.03, STEP_D, 4, 0.03), gloss(color), (h - 0.03) / 2);
    part(
      new RoundedBoxGeometry(w + 0.03, 0.036, STEP_D + 0.03, 3, 0.014),
      gloss(color.clone().lerp(new THREE.Color('#fff8ea'), 0.55), 0.3),
      h - 0.018,
    );
    if (h < 0.14) return;
    // The medallion: a cream disc in a gold ring with the place (or a star) on it.
    const r = Math.min(0.095, h * 0.3, w * 0.2);
    const y = Math.max(r + 0.06, (h - 0.03) / 2);
    const front = STEP_D / 2;
    const disc = part(
      new THREE.CylinderGeometry(r, r, 0.016, 40),
      gloss(new THREE.Color('#fff8ea'), 0.4),
      y,
      front,
    );
    disc.rotation.x = Math.PI / 2;
    const gold = new THREE.MeshStandardMaterial({ color: '#ffb400', metalness: 0.65, roughness: 0.28 });
    this.owned.push(gold);
    part(new THREE.TorusGeometry(r, r * 0.14, 10, 40), gold, y, front + 0.008);
    const face = part(
      new THREE.PlaneGeometry(r * 1.7, r * 1.7),
      new THREE.MeshBasicMaterial({ map: this.numeral(st.place), transparent: true, toneMapped: false }),
      y,
      front + 0.0095,
    );
    face.castShadow = false;
    this.owned.push(face.material as THREE.Material);
  }

  /** The place in big outlined digits, or a star when there are no places. */
  private numeral(n: number | null): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.lineJoin = 'round';
    x.lineWidth = 14;
    x.strokeStyle = '#2a1f5c';
    x.fillStyle = n === 1 || n === null ? '#ffc83d' : '#fff8ea';
    if (n === null) {
      x.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5,
          r = i % 2 ? 22 : 50;
        x.lineTo(64 + Math.cos(a) * r, 66 + Math.sin(a) * r);
      }
      x.closePath();
      x.stroke();
      x.fill();
    } else {
      x.font = "100px 'Lilita One', 'Baloo 2', sans-serif";
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.strokeText(String(n), 64, 70);
      x.fillText(String(n), 64, 70);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    return tex;
  }

  private resize(): void {
    const w = this.canvas.clientWidth,
      tall = this.canvas.clientHeight;
    if (!w || !tall) return;
    this.gl.setSize(w, tall, false);
    this.camera.aspect = w / tall;
    // Name tags sit over each ball, higher over one that hops.
    const heights = this.layout.spots.map(
      (s, i) => s.y + (this.balls[i].winner && !this.calm ? 0.72 : 0.5) * s.size,
    );
    // Frame just what is on this stage: from the island's underside (its front edge sits lower
    // on screen, as the camera looks down a little) to the highest name tag.
    const top = Math.max(...heights) + 0.22;
    const mid = (top - 0.8) / 2;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max((top - mid) / tan, (this.layout.halfWidth + 0.42) / (tan * this.camera.aspect));
    this.camera.position.set(0, mid + Math.sin(0.2) * dist, Math.cos(0.2) * dist);
    this.camera.lookAt(0, mid, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    // A crowd's stacked tags can rise past the canvas: make room rather than shrink the podium.
    const above = Math.ceil(Math.max(0, -this.placeTags(heights, w, tall)));
    if (this.canvas.parentElement) this.canvas.parentElement.style.marginTop = `${above}px`;
    this.frame(0);
  }

  /** Puts each tag over its ball without covering another; returns the highest top edge. */
  private placeTags(heights: number[], w: number, tall: number): number {
    const boxes = this.layout.spots.map((s, i) => {
      const v = new THREE.Vector3(s.x, heights[i], s.z).project(this.camera);
      const { offsetWidth: tw, offsetHeight: th } = this.tags[i];
      const x = THREE.MathUtils.clamp(((v.x + 1) / 2) * w, tw / 2, Math.max(tw / 2, w - tw / 2));
      return { x, y: ((1 - v.y) / 2) * tall, w: tw, h: th };
    });
    return Math.min(
      ...stackTags(boxes).map((bottom, i) => {
        this.tags[i].style.left = `${boxes[i].x.toFixed(1)}px`;
        this.tags[i].style.top = `${bottom.toFixed(1)}px`;
        return bottom - boxes[i].h;
      }),
    );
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
    for (const b of this.balls) {
      if (b.winner && !this.calm && this.t >= b.next) {
        b.view.celebrate(true);
        b.next = this.t + 2.6;
      }
      b.view.update(new THREE.Vector3(0, R, 0), new THREE.Vector3(), dt, false, this.calm);
    }
    this.island.update(this.calm ? 0 : this.t);
    this.particles.update(dt);
    this.gl.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    for (const b of this.balls) b.view.dispose();
    this.island.dispose();
    this.lights.dispose();
    for (const o of this.owned) o.dispose();
    for (const t of this.textures) t.dispose();
    this.particles.points.geometry.dispose();
    (this.particles.points.material as THREE.Material).dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
