import * as THREE from 'three';
import { PHYSICS } from '@ppp/shared';
import { BallView } from '../rendering/BallView';
import { Particles } from '../rendering/Particles';
import { flat } from '../rendering/materials';
import { h } from './dom';
import { podiumLayout, stackTags, type PodiumLayout, type Standings } from './standings';

const R = PHYSICS.ballRadius;
const CONFETTI = ['#ff5fa2', '#ffd23f', '#34c3ff', '#6ad04a', '#8a5cff', '#ffffff'];

/**
 * The results podium: everyone's own ball (skin and hat) where they finished, the winners
 * celebrating. Owns its own transparent canvas, like the menu island; dispose() frees it.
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
  private readonly ro: ResizeObserver;
  private raf = 0;
  private t = 0;
  private last = performance.now();
  private disposed = false;

  constructor(
    standings: Standings,
    private readonly calm: boolean,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'podium-canvas';
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.gl.setPixelRatio(Math.min(2, devicePixelRatio));
    this.gl.setClearColor(0x000000, 0);
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.1;
    this.scene.add(new THREE.HemisphereLight(0xfff6e8, 0x7a9a6a, 1.7));
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.4);
    sun.position.set(1.4, 3, 2.4);
    this.scene.add(sun);

    this.layout = podiumLayout(standings);
    const wide = this.layout.halfWidth + 0.28;
    const turf = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.02, 0.08, 20), flat('#6ad04a'));
    turf.scale.set(wide, 1, 0.5);
    turf.position.y = -0.04;
    const dirt = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.55, 0.18, 20), flat('#b9773f'));
    dirt.scale.set(wide, 1, 0.5);
    dirt.position.y = -0.17;
    this.scene.add(turf, dirt, this.particles.points);

    for (const s of this.layout.steps) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(s.w - 0.03, s.h, 0.42), flat(s.color));
      block.position.set(s.x, s.h / 2, 0);
      this.scene.add(block);
      if (s.place === null) continue;
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2, 0.2),
        new THREE.MeshBasicMaterial({ map: this.numeral(s.place), transparent: true, toneMapped: false }),
      );
      face.position.set(s.x, Math.max(0.11, s.h / 2), 0.212);
      this.scene.add(face);
    }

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

  private numeral(n: number): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.font = "100px 'Lilita One', 'Baloo 2', sans-serif";
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineWidth = 14;
    x.strokeStyle = '#2a1f5c';
    x.strokeText(String(n), 64, 68);
    x.fillStyle = '#fff8ea';
    x.fillText(String(n), 64, 68);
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
    // Frame just what is on this stage: from under the turf to the highest name tag.
    const top = Math.max(...heights) + 0.22;
    const mid = (top - 0.26) / 2;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max((top - mid) / tan, (this.layout.halfWidth + 0.15) / (tan * this.camera.aspect));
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
    this.particles.update(dt);
    this.gl.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    for (const b of this.balls) b.view.dispose();
    for (const o of this.scene.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh) continue;
      m.geometry.dispose();
      if ((m.material as THREE.MeshBasicMaterial).map) (m.material as THREE.Material).dispose();
    }
    for (const t of this.textures) t.dispose();
    this.particles.points.geometry.dispose();
    (this.particles.points.material as THREE.Material).dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
