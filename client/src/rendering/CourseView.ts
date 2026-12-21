import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  inYawBox,
  CASES,
  PHYSICS,
  caseOfItem,
  computeBounds,
  greenHeights,
  dirVec,
  kinematicParts,
  joined,
  machineClock,
  machinePose,
  obstacleSolids,
  domeGrid,
  domeGridIndex,
  funnelGrid,
  funnelGridIndex,
  funnelHeightAt,
  solidRibbon,
  type BrokenLock,
  type PinFall,
  type Collectible,
  type Hole,
  type Obstacle,
  type Solid,
  type Theme,
  type Tunnel,
  type Vec3,
  type Zone,
} from '@ppp/shared';
import { canvasTexture, checkerMaterial, darken, toon } from './materials';
import { standModel } from './props';
import { dress, type SurfaceName } from './surfaces';
import { buildPosts, railGeometry, railMaterial } from './rails';
import { turfClock, turfCup, turfMaterial } from './turf';
import { iceMaterial, sandMaterial, stickyMaterial } from './hazards';
import { buildDecor } from './decor';
import { setSceneryFade } from './fade';
import { buildWater, splashAt, type WaterBuild } from './water';
import { SplashFx } from './splash';
import { buildMagnet, buildPendulum, buildRoller, type Machine } from './machines';
import { buildCave, buildLandmark, buildPipe, buildWindmill } from './landmarks';
import { FLAG_H, FLAG_W, cropToCloth, paintFlagCloth, paintFlagPole, printBothSides } from './flagArt';
import { Footprint } from './footprint';
import { Landscape } from './Landscape';
import { VISTAS, type Vista } from './vistas';
import { DT, hashString } from '@ppp/shared';
import { BossView, joinDrop } from './bosses/BossView';
import { TimedView } from './bosses/timed';
import { PinView } from './wrong/pins';

/** Frozen-looking floor surfaces (ice patches' texture, world-space UVs). */
const isFrozen = (s: Solid['surface']): boolean =>
  s === 'ice' || s === 'slick' || s === 'frost' || s === 'rime';

/**
 * Turns a Hole (schema data) into a Three.js scene graph. Owns every geometry/material/texture
 * it creates and frees them in dispose(). Moving parts and collectibles are animated in update().
 */
import { TeeSign, signSpot } from './TeeSign';
import { WindViz, windStrength } from './WindViz';

type Kit = Theme['decorKit'];
/** What a world's blocks are made of, how rough and how metal. */
const BLOCK_OF: Record<Kit, [SurfaceName, number, number]> = {
  meadow: ['blocks', 0.9, 0],
  candy: ['candy', 0.3, 0],
  frozen: ['ice', 0.25, 0],
  clockwork: ['plates', 0.5, 0.45],
  space: ['plates', 0.45, 0.3],
  sakura: ['wood', 0.6, 0],
  lagoon: ['wood', 0.75, 0],
  temple: ['marble', 0.45, 0],
};
/** And the banks under the greens. */
const BANK_OF: Record<Kit, SurfaceName> = {
  meadow: 'stone',
  candy: 'candy',
  frozen: 'snow',
  clockwork: 'plates',
  space: 'plates',
  sakura: 'stone',
  lagoon: 'stone',
  temple: 'blocks',
};

export class CourseView {
  readonly root = new THREE.Group();
  /** Meshes the camera must not pass through, and the aim preview reflects off. */
  readonly colliders: THREE.Object3D[] = [];
  /** Other pieces that may hide the ball from the camera (raised terraces); they fade too. */
  private readonly occluders: THREE.Object3D[] = [];
  readonly bounds: { min: THREE.Vector3; max: THREE.Vector3 };
  readonly groundY: number;
  private readonly owned: { dispose(): void }[] = [];
  private readonly movers: { o: Obstacle; obj: THREE.Object3D }[] = [];
  /** Obstacle effects that run on the obstacle clock (a magnet's rings). */
  private readonly effects: { o: Obstacle; run: (t: number) => void }[] = [];
  /** Boss holes: the locks broken so far (set every frame), and the boss itself. */
  broken: BrokenLock[] = [];
  readonly boss: BossView | null = null;
  /** Bowling holes: the pins, and which of them are down (set every frame). */
  private pins: PinView | null = null;
  pinFalls: readonly PinFall[] = [];
  /** Gates, tentacles and bridges that come and go; and where one came down this frame. */
  private readonly timed: TimedView[] = [];
  readonly slams: { at: THREE.Vector3; look: string }[] = [];
  /** What only joins a boss fight later on: hidden, then dropped (or grown) into place. */
  private readonly late: { wave: number; obj: THREE.Object3D; y: number; grow: boolean }[] = [];
  private readonly items = new Map<
    string,
    { c: Collectible; obj: THREE.Object3D; base: THREE.Vector3; taken: boolean; t: number }
  >();
  private readonly bumpers = new Map<string, { obj: THREE.Object3D; pulse: number }>();
  private readonly animTextures: { tex: THREE.Texture; dir: THREE.Vector2; speed: number }[] = [];
  private readonly waterMats: THREE.ShaderMaterial[] = [];
  private waterBuild: WaterBuild | null = null;
  private splashFx: SplashFx | null = null;
  private readonly spinners: { obj: THREE.Object3D; speed: number }[] = [];
  private readonly springs: { obj: THREE.Object3D; pulse: number; z: Zone }[] = [];
  private readonly tubes: { t: Tunnel; mats: THREE.MeshStandardMaterial[]; base: number; fade: number }[] =
    [];
  private flag!: THREE.Group;
  private flagCloth!: THREE.Mesh;
  private flagLift = 0;
  private readonly flagNumber: string | null;
  /** The cloth's flat shape, which the waving starts from each frame. */
  private clothRest!: Float32Array;
  private colliderDebug: THREE.Group | null = null;
  private landscape: Landscape | null = null;
  private skirtIndex = 0;
  private clock = 0;

  constructor(
    readonly hole: Hole,
    readonly theme: Theme,
    opts: {
      decorDensity?: number;
      ownedItems?: Set<string>;
      grass?: number;
      /** Tier detail, 0 to 4 (see Renderer's TIERS). */
      detail?: number;
      teeSign?: boolean;
      signAhead?: number[];
      /** The number printed on the flag (a star when not given). */
      flagNumber?: string;
    } = {},
  ) {
    this.root.name = `hole:${hole.id}`;
    this.flagNumber = opts.flagNumber ?? null;
    const all: Solid[] = [...hole.solids];
    for (const o of hole.obstacles) all.push(...obstacleSolids(o));
    const b = computeBounds(all);
    this.bounds = { min: new THREE.Vector3(...b.min), max: new THREE.Vector3(...b.max) };
    const floorTops = greenHeights(hole.solids);
    // Ground sits just under the lowest green so courses look built into the landscape
    // (raised sections become terraces). In space the course floats high above a moon surface.
    this.groundY = Math.min(...floorTops) - (theme.decorKit === 'space' ? 9 : 0.32);

    for (const s of hole.solids) this.addSolid(s);
    this.flushStatic();
    const posts = this.own(buildPosts(hole.solids, theme.decorKit));
    this.root.add(posts.group);
    for (const o of hole.obstacles) this.addObstacle(o);
    for (const z of hole.zones) {
      const from = this.root.children.length;
      this.addZone(z);
      if (z.wave)
        for (const obj of this.root.children.slice(from))
          this.late.push({ wave: z.wave, obj, y: obj.position.y, grow: true });
    }
    if (hole.boss) {
      this.boss = new BossView(hole, (x) => this.own(x));
      this.root.add(this.boss.root);
      this.occluders.push(this.boss.hull);
    }
    const models = this.groundCover(this.groundY + 1);
    this.courseCover = new Footprint(all, [], b.min, b.max, models);
    this.addWater();
    for (const t of hole.tunnels ?? []) this.addTunnel(t);
    for (const c of hole.collectibles) this.addItem(c, opts.ownedItems?.has(c.id) ?? false);
    const from = this.root.children.length;
    this.addCup();
    if (hole.pins || hole.wrong === 'cup') {
      // Wrong Golf: ten pins, or the ball itself, stand where the hole would be.
      for (const o of this.root.children.slice(from)) o.visible = false;
      this.cupAt.set(0, -999, 0, 0);
      turfCup.value.copy(this.cupAt);
    }
    if (hole.pins) {
      this.pins = new PinView(hole, theme.decorKit, (x) => this.own(x));
      this.root.add(this.pins.root);
      this.occluders.push(this.pins.board);
    }
    this.addTee();

    // Exact footprint of the course (floors, rails, blocks, ponds): grass and scenery grow right
    // up to it, but never through it.
    const foot = new Footprint(all, hole.zones, b.min, b.max, models);
    const solidFoot = this.courseCover;
    // Keep the camera's usual spot behind the tee clear of trees.
    const t0 = hole.tee,
      t1 = hole.path[1] ?? hole.cup;
    const tl = Math.hypot(t1[0] - t0[0], t1[2] - t0[2]) || 1;
    const bx = t0[0] - ((t1[0] - t0[0]) / tl) * 3.5,
      bz = t0[2] - ((t1[2] - t0[2]) / tl) * 3.5;
    const nearCourse = (x: number, z: number, margin: number) => foot.near(x, z, margin);
    // In-world HUD: the tee sign and the windsock need clear ground and a clear view.
    const spot = opts.teeSign
      ? signSpot(
          t0,
          t1,
          (x, z, m) => foot.near(x, z, m),
          hole.decor,
          opts.signAhead && { ahead: opts.signAhead },
        )
      : null;
    if (spot) {
      this.sign = new TeeSign(spot, t0[1], this.groundY);
      this.root.add(this.sign.root);
      this.sign.root.traverse((o) => (o as THREE.Mesh).isMesh && this.occluders.push(o));
    }
    const [wx, wz] = hole.wind ?? [0, 0];
    let sockAt: { x: number; z: number } | null = null;
    if (wx || wz) {
      // The sock stands across the fairway from the sign.
      sockAt = signSpot(t0, t1, (x, z, m) => foot.near(x, z, m), hole.decor, {
        half: 0.4,
        first: spot?.side === 1 ? -1 : 1,
      });
      this.wind = new WindViz([wx, wz], sockAt ? new THREE.Vector3(sockAt.x, t0[1], sockAt.z) : null);
      this.root.add(this.wind.root);
    }
    /** Within `margin` of a sight line from the tee camera to the sign or the windsock. */
    const hidesSign = (x: number, z: number, margin: number) =>
      [spot, sockAt].some((to) => {
        if (!to) return false;
        const vx = to.x - bx,
          vz = to.z - bz;
        const k = Math.min(1, Math.max(0, ((x - bx) * vx + (z - bz) * vz) / (vx * vx + vz * vz || 1)));
        return Math.hypot(x - bx - vx * k, z - bz - vz * k) < 1.3 + margin;
      });
    const keepOut = (x: number, z: number, margin: number) =>
      foot.near(x, z, margin) ||
      (Math.abs(x - bx) < 3 + margin && Math.abs(z - bz) < 3 + margin) ||
      hidesSign(x, z, margin);
    const onCourse = (x: number, z: number, margin: number) => solidFoot.near(x, z, margin);
    this.scenery = {
      nearCourse,
      keepOut,
      onCourse,
      distance: (x, z) => foot.distance(x, z),
      eye: new THREE.Vector2(bx, bz),
      view: new THREE.Vector2((t1[0] - t0[0]) / tl, (t1[2] - t0[2]) / tl),
    };
    this.buildScenery(opts.decorDensity ?? 1, opts.grass ?? 40000, opts.detail ?? 2);
  }

  /**
   * The ground under everything built so far that comes lower than `below`: castle towers,
   * volcano crags, a waterfall's trough and other models reach past the solids, and grass, trees
   * and ponds must not grow through them.
   */
  private groundCover(below: number): [number, number][][] {
    const out: [number, number][][] = [];
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.root.updateMatrixWorld(true);
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // (Glows and haze take up no ground.)
      if (mats.every((m) => m.transparent && m.opacity < 0.5)) return;
      const pos = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.getIndex();
      const n = index ? index.count : pos.count;
      for (let i = 0; i + 2 < n; i += 3) {
        for (let k = 0; k < 3; k++)
          v[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
        if (Math.min(v[0].y, v[1].y, v[2].y) < below) out.push(v.map((p) => [p.x, p.z] as [number, number]));
      }
    });
    return out;
  }

  /** Footprint tests the scenery is placed with (kept so it can be rebuilt). */
  private readonly scenery: {
    nearCourse: (x: number, z: number, margin: number) => boolean;
    keepOut: (x: number, z: number, margin: number) => boolean;
    onCourse: (x: number, z: number, margin: number) => boolean;
    distance: (x: number, z: number) => number;
    eye: THREE.Vector2;
    view: THREE.Vector2;
  };
  private decor: THREE.Group | null = null;
  /** The world's own surroundings (see vistas/). */
  private vista: Vista | null = null;
  /** Where the camera last was (for the vista's billboards and parallax). */
  readonly camAt = new THREE.Vector3();
  /** The tee sign (in-world HUD), when there was room for one. */
  sign: TeeSign | null = null;
  /** Windsock and drifting streaks, on windy holes. */
  wind: WindViz | null = null;

  /** Show or hide the in-world HUD pieces (the Classic HUD setting). */
  setWorldHud(on: boolean): void {
    if (this.sign) this.sign.root.visible = on;
    if (this.wind) this.wind.root.visible = on;
  }

  /** Terrain, grass and decor round the course. */
  private buildScenery(decorDensity: number, grass: number, detail: number): void {
    const { hole, theme } = this;
    const center = new THREE.Vector2(
      (this.bounds.min.x + this.bounds.max.x) / 2,
      (this.bounds.min.z + this.bounds.max.z) / 2,
    );
    const half = new THREE.Vector2(
      (this.bounds.max.x - this.bounds.min.x) / 2,
      (this.bounds.max.z - this.bounds.min.z) / 2,
    );
    // (Thick fog hides everything past the course: no vista either.)
    const build = theme.fogFar < 40 ? undefined : VISTAS[theme.decorKit];
    this.vista =
      build?.({
        hole,
        theme,
        kit: theme.decorKit,
        center,
        half,
        bounds: this.bounds,
        groundY: this.groundY,
        seed: hashString(hole.id) % 100000,
        distance: this.scenery.distance,
        keepOut: this.scenery.keepOut,
        view: this.scenery.view,
        eye: this.scenery.eye,
        detail,
        density: decorDensity,
      }) ?? null;
    const v = this.vista;
    if (v) this.root.add(v.group);
    this.landscape = new Landscape({
      center,
      half,
      vista: v ?? undefined,
      groundY: this.groundY,
      kit: theme.decorKit,
      seed: hashString(hole.id) % 100000,
      keepOut: this.scenery.nearCourse,
      distance: this.scenery.distance,
      wind: hole.wind,
      grass: v?.cover === false ? 0 : grass,
      // No far mountains in thick fog (the Fog Bank omen hides everything past the course).
      haze: theme.fogFar < 40 ? undefined : { fog: theme.fog, sky: theme.skyBottom },
    });
    this.root.add(this.landscape.group);
    this.decor = buildDecor(
      hole.id,
      theme.decorKit,
      hole.decor,
      this.bounds,
      this.scenery.keepOut,
      this.groundY,
      decorDensity,
      this.landscape.heightAt,
      this.scenery.onCourse,
      v?.scatter !== false,
    );
    this.root.add(this.decor);
  }

  private disposeScenery(): void {
    this.landscape?.dispose();
    this.landscape = null;
    this.vista?.group.removeFromParent();
    this.vista?.dispose();
    this.vista = null;
    if (this.decor) {
      this.decor.removeFromParent();
      this.decor.children.forEach((c) => {
        const im = c as THREE.InstancedMesh;
        im.dispose();
        // Per-batch wrappers only (the shapes they share are cached for the next hole).
        if (im.geometry.userData.wrapper) im.geometry.dispose();
      });
      this.decor = null;
    }
  }

  /**
   * Swap the scenery for the current graphics settings (classic or stylised models, density,
   * grass) without touching the course itself, so a quality change shows at once mid-hole.
   */
  rebuildScenery(decorDensity: number, grass: number, detail: number): void {
    this.disposeScenery();
    this.buildScenery(decorDensity, grass, detail);
  }

  private own<T extends { dispose(): void }>(x: T): T {
    this.owned.push(x);
    return x;
  }

  // ------------------------------------------------------------------------------------------

  private solidGeometry(s: Solid, rounded: boolean): THREE.BufferGeometry {
    if (s.shape === 'cylinder')
      return this.own(new THREE.CylinderGeometry(s.size[0] / 2, s.size[0] / 2, s.size[1], 24));
    if (rounded) {
      const r = Math.min(0.06, Math.min(...s.size) / 2.2);
      return this.own(new RoundedBoxGeometry(s.size[0], s.size[1], s.size[2], 2, r));
    }
    return this.own(new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]));
  }

  /** Smooth strip (slide, corkscrew): checker top, earthy sides, and a curtain down to the ground. */
  private addRibbon(s: Solid): void {
    const { left, right } = solidRibbon(s);
    // Lanes run into round greens and over each other's ends at exactly the same height. Each is
    // drawn a hair lower than the one before, so one always wins instead of the two flickering.
    const sink = 0.0015 * (this.ribbonIndex++ % 6);
    const n = left.length;
    const th = s.size[1];
    const pos: number[] = [];
    const top: number[] = [],
      side: number[] = [];
    // Rows: left top, right top, left bottom, right bottom.
    for (let i = 0; i < n; i++) {
      const l = left[i],
        r = right[i];
      pos.push(l[0], l[1], l[2], r[0], r[1], r[2], l[0], l[1] - th, l[2], r[0], r[1] - th, r[2]);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = i * 4,
        b = a + 4;
      top.push(a + 1, a, b, a + 1, b, b + 1);
      side.push(a, a + 2, b + 2, a, b + 2, b); // left side
      side.push(a + 1, b + 1, b + 3, a + 1, b + 3, a + 3); // right side
      side.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2); // bottom
    }
    // The sides get corners of their own: sharing them with the top bent the top's light at its edges.
    const own = pos.length / 3;
    pos.push(...pos);
    for (let i = 0; i < side.length; i++) side[i] += own;
    const geo = this.own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // World-space UVs (for ice/frost textures; the checker is world-space already).
    const uvs: number[] = [];
    for (let i = 0; i < pos.length; i += 3) uvs.push(pos[i] / 3, pos[i + 2] / 3);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex([...top, ...side]);
    geo.addGroup(0, top.length, 0);
    geo.addGroup(top.length, side.length, 1);
    geo.computeVertexNormals();
    // (A double-sided copy: the cached toon material is shared by every floor's sides.)
    this.ribbonSideMat ??= this.floorSide();
    const sideMat = this.ribbonSideMat;
    // Painted ribbons (a volcano's flanks) keep their colour over the checker.
    const mesh = new THREE.Mesh(geo, [s.color ? toon(s.color) : this.floorTopMaterial(s), sideMat]);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.position.y = -sink;
    this.root.add(mesh);
    // A bridge (green with nothing under it, well off the ground) turns see-through when the ball
    // rolls beneath it.
    if (s.skirt === false && Math.min(...left.map((p) => p[1])) - this.groundY > 0.9)
      this.occluders.push(mesh);
    if (s.skirt === false || this.theme.decorKit === 'space') return;
    // Earth curtains under both edges so a slide reads as a bank, not a floating plank.
    const cpos: number[] = [];
    const cidx: number[] = [];
    const bottom = this.groundY - 0.6;
    for (const edge of [left, right]) {
      const base = cpos.length / 3;
      for (const p of edge) cpos.push(p[0], p[1] - th, p[2], p[0], bottom, p[2]);
      for (let i = 0; i < n - 1; i++) {
        const a = base + i * 2;
        cidx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
    const cg = this.own(new THREE.BufferGeometry());
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
    cg.setIndex(cidx);
    cg.computeVertexNormals();
    const skirtMat = (this.skirtMaterial() as THREE.MeshStandardMaterial).clone();
    skirtMat.side = THREE.DoubleSide;
    skirtMat.map = null;
    this.own(skirtMat);
    const curtain = new THREE.Mesh(cg, skirtMat);
    curtain.receiveShadow = true;
    this.root.add(curtain);
  }

  private railIndex = 0;
  private ribbonIndex = 0;

  /**
   * Rails that overlap (a curve's joints, a block against a rail) would share faces and flicker,
   * so each is drawn a few millimetres bigger than its neighbours. Physics is unchanged.
   */
  private railSize(size: Solid['size']): [number, number, number] {
    const grow = 0.004 * (1 + (this.railIndex++ % 3));
    const alongX = size[0] >= size[2];
    return [size[0] + (alongX ? 0 : grow), size[1] + grow, size[2] + (alongX ? grow : 0)];
  }

  /**
   * @param separate keep a floor as its own mesh instead of merging it into the static batch.
   *   Obstacle tracks (the loop-the-loop) are added after the batch is flushed, and they stand
   *   between the camera and the ball, so they must be real, fadeable pieces.
   */
  private addSolid(s: Solid, separate = false): void {
    if (s.shape === 'ribbon') {
      this.addRibbon(s);
      return;
    }
    if (s.shape === 'dome') {
      this.addDome(s);
      return;
    }
    if (s.shape === 'funnel') {
      this.addFunnel(s);
      return;
    }
    let mesh: THREE.Mesh;
    const t = this.theme;
    if (s.role === 'floor') {
      // Floors never move or fade: they are baked into a few merged meshes (one per material).
      // (Painted pieces such as planks sit a hair proud, so they never flicker into the green.)
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(s.center[0], s.center[1] + (s.color ? 0.003 : 0), s.center[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(s.rot[0], s.rot[1], s.rot[2])),
        new THREE.Vector3(1, 1, 1),
      );
      const geo =
        s.shape === 'cylinder'
          ? new THREE.CylinderGeometry(s.size[0] / 2, s.size[0] / 2, s.size[1], 24)
          : new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]);
      if (isFrozen(s.surface)) {
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++)
          uv.setXY(i, (uv.getX(i) * s.size[0]) / 3, (uv.getY(i) * s.size[2]) / 3);
      }
      const mats = s.color
        ? [toon(s.color)]
        : s.shape === 'box'
          ? [
              this.floorSide(),
              this.floorSide(),
              this.floorTopMaterial(s),
              this.floorSide(),
              this.floorSide(),
              this.floorSide(),
            ]
          : [this.floorSide(), this.floorTopMaterial(s), this.floorSide()];
      // Raised terraces can stand between the camera and a ball on the tier below, so they stay
      // separate pieces that can fade; everything low is merged.
      const raised =
        separate || (this.theme.decorKit !== 'space' && computeBounds([s]).max[1] - this.groundY > 0.9);
      if (raised) {
        const grp = new THREE.Group();
        const mesh = new THREE.Mesh(this.own(geo), s.color ? mats[0] : mats);
        mesh.applyMatrix4(m);
        mesh.receiveShadow = true;
        mesh.castShadow = separate;
        grp.add(mesh);
        if (!s.color) this.addSkirt(s, grp);
        this.root.add(grp);
        grp.traverse((o) => (o as THREE.Mesh).isMesh && this.occluders.push(o));
        return;
      }
      this.queueStatic(geo, m, mats);
      if (!s.color) this.addSkirt(s);
      geo.dispose();
      return;
    } else if (s.role === 'wall') {
      // Plain rails get the planet's dressing (cap and all); painted ones stay as authored.
      const dressed = !s.color && s.shape === 'box';
      const geo = dressed
        ? this.own(railGeometry(this.railSize(s.size), this.theme.decorKit))
        : this.solidGeometry(s, true);
      mesh = new THREE.Mesh(geo, s.color ? toon(s.color) : dressed ? this.railMat() : this.woodMaterial());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.colliders.push(mesh);
    } else {
      mesh = new THREE.Mesh(this.solidGeometry(s, true), this.blockMaterial(s.color ?? t.block));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.colliders.push(mesh);
    }
    mesh.position.set(...s.center);
    mesh.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    this.root.add(mesh);
  }

  /**
   * A low mound in the green: a smooth bell that rises out of the floor with no rim, with the
   * green's world-space checker running over it and analytic normals for soft shading. It casts
   * no shadow of its own (a dark blob made it read as a hole).
   */
  private addDome(s: Solid): void {
    const around = 48,
      rings = 16;
    const pts = domeGrid(s.center, s.size, around, rings);
    const a = s.size[0] / 2,
      h = Math.max(0.01, s.size[1]);
    const pos = new Float32Array(pts.length * 3);
    const nrm = new Float32Array(pts.length * 3);
    pts.forEach((p, i) => {
      pos.set(p, i * 3);
      const dx = p[0] - s.center[0],
        dz = p[2] - s.center[2];
      const rho = Math.hypot(dx, dz);
      const slope = rho > 1e-6 && rho < a ? ((h * Math.PI) / (2 * a)) * Math.sin((Math.PI * rho) / a) : 0;
      const n = new THREE.Vector3(
        rho > 1e-6 ? (slope * dx) / rho : 0,
        1,
        rho > 1e-6 ? (slope * dz) / rho : 0,
      ).normalize();
      nrm.set([n.x, n.y, n.z], i * 3);
    });
    const geo = this.own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pts.length * 2), 2));
    geo.setIndex(domeGridIndex(around, rings));
    const mesh = new THREE.Mesh(geo, this.floorTopMaterial(s));
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.root.add(mesh);
  }

  /**
   * A funnel basin: its top (the green's checker, smooth normals) and a dark shell underneath,
   * 0.18 m thick, whose inner lip lines the hole. Seen from the green below it reads as a solid
   * bowl hanging over the course. It can fade like a raised terrace when it hides a ball.
   */
  private addFunnel(s: Solid): void {
    const around = 48,
      rings = 18;
    const top = funnelGrid(s.center, s.size, around, rings);
    const idx = funnelGridIndex(around, rings);
    const th = 0.18;
    const pos: number[] = [];
    for (const p of top) pos.push(p[0], p[1], p[2]);
    for (const p of top) pos.push(p[0], p[1] - th, p[2]);
    const n = top.length;
    const index: number[] = [...idx];
    const shell: number[] = [];
    // Underside: the same grid shifted down, facing down.
    for (let k = 0; k < idx.length; k += 3) shell.push(idx[k] + n, idx[k + 2] + n, idx[k + 1] + n);
    // Hole lip (ring 0) and outer edge (last ring): quads joining top and underside.
    for (const ring of [0, rings])
      for (let j = 0; j < around; j++) {
        const a = ring * around + j,
          b = ring * around + ((j + 1) % around);
        if (ring === 0) shell.push(a, a + n, b, b, a + n, b + n);
        else shell.push(a, b, a + n, b, b + n, a + n);
      }
    const geo = this.own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uvs: number[] = [];
    for (let i = 0; i < pos.length; i += 3) uvs.push(pos[i] / 3, pos[i + 2] / 3);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex([...index, ...shell]);
    geo.addGroup(0, index.length, 0);
    geo.addGroup(index.length, shell.length, 1);
    geo.computeVertexNormals();
    // Analytic normals on the top (smooth across the collar and the well).
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const R = s.size[0] / 2;
    for (let i = 0; i < n; i++) {
      const dx = pos[i * 3] - s.center[0],
        dz = pos[i * 3 + 2] - s.center[2];
      const rho = Math.hypot(dx, dz);
      const e = 0.01;
      const slope =
        (funnelHeightAt(s.size, Math.min(R, rho + e)) - funnelHeightAt(s.size, Math.max(0, rho - e))) /
        (2 * e);
      const v = new THREE.Vector3((-slope * dx) / (rho || 1), 1, (-slope * dz) / (rho || 1)).normalize();
      nrm.setXYZ(i, v.x, v.y, v.z);
    }
    this.ribbonSideMat ??= this.floorSide();
    const mesh = new THREE.Mesh(geo, [this.floorTopMaterial(s), this.ribbonSideMat]);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    const grp = new THREE.Group();
    grp.add(mesh);
    this.root.add(grp);
    this.occluders.push(mesh);
  }

  /** Wood-plank rail material tinted with the world's wall colour (one per hole, shared by every rail). */
  private woodMat: THREE.Material | null = null;
  private woodMaterial(): THREE.Material {
    this.woodMat ??= this.own(
      dress(new THREE.MeshStandardMaterial({ color: this.theme.wall, roughness: 0.8 }), 'planks', {
        world: true,
      }),
    );
    return this.woodMat;
  }

  private railMaterialCache: THREE.Material | null = null;
  private railMat(): THREE.Material {
    this.railMaterialCache ??= this.own(railMaterial(this.theme.decorKit, this.theme.wall));
    return this.railMaterialCache;
  }

  /** Static geometry waiting to be merged, by material. */
  private readonly staticBatches = new Map<THREE.Material, THREE.BufferGeometry[]>();

  /** Queue a geometry (placed by `m`) for merging; `mats` is indexed by its groups' materialIndex. */
  private queueStatic(geo: THREE.BufferGeometry, m: THREE.Matrix4, mats: THREE.Material[]): void {
    const flat = geo.index ? geo.toNonIndexed() : geo.clone();
    flat.applyMatrix4(m);
    const groups = geo.groups.length
      ? geo.groups
      : [{ start: 0, count: flat.attributes.position.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0] ?? mats[0];
      const part = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const a = flat.attributes[name] as THREE.BufferAttribute | undefined;
        if (!a) continue;
        part.setAttribute(
          name,
          new THREE.BufferAttribute(
            a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize),
            a.itemSize,
          ),
        );
      }
      let list = this.staticBatches.get(mat);
      if (!list) this.staticBatches.set(mat, (list = []));
      list.push(part);
    }
    flat.dispose();
  }

  /** Merge everything queued into one mesh per material. */
  private flushStatic(): void {
    for (const [mat, parts] of this.staticBatches) {
      const merged = mergeGeometries(parts, false);
      for (const p of parts) p.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(this.own(merged), mat);
      mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    this.staticBatches.clear();
  }

  private readonly partMats = new Map<string, THREE.Material>();
  /** Moving platforms are planks; bars and blades are painted metal. */
  private partMaterial(look: string, color: string): THREE.Material {
    const key = `${look}:${color}`;
    let m = this.partMats.get(key);
    if (!m) {
      const planks = look === 'platform';
      m = dress(
        this.own(
          new THREE.MeshStandardMaterial({
            color,
            roughness: planks ? 0.8 : 0.42,
            metalness: planks ? 0 : 0.15,
          }),
        ),
        planks ? 'planks' : 'metal',
        planks ? {} : { relief: 0.5, tone: 0.6 },
      );
      this.partMats.set(key, m);
    }
    return m;
  }

  private readonly blockMats = new Map<string, THREE.Material>();
  private blockMaterial(color: string): THREE.Material {
    let m = this.blockMats.get(color);
    if (!m) {
      const [of, rough, metal] = BLOCK_OF[this.theme.decorKit];
      m = dress(this.own(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })), of, {
        world: true,
        along: 'x',
      });
      this.blockMats.set(color, m);
    }
    return m;
  }

  /** Visual-only earth "skirt" under a floor down to the terrain, so raised greens read as terraces. */
  private sideMat: THREE.Material | null = null;
  private floorSide(): THREE.Material {
    this.sideMat ??= dress(
      this.own(
        new THREE.MeshStandardMaterial({
          color: darken(this.theme.ground, 0.62),
          roughness: 0.92,
          side: THREE.DoubleSide,
        }),
      ),
      BANK_OF[this.theme.decorKit],
      { world: true },
    );
    return this.sideMat;
  }

  private addSkirt(s: Solid, into?: THREE.Group): void {
    if (this.theme.decorKit === 'space' || s.shape !== 'box' || s.skirt === false) return;
    if (Math.abs(s.rot[0]) > 0.6 || Math.abs(s.rot[2]) > 0.6) return;
    const bb = computeBounds([s]);
    const top = bb.min[1] + 0.02;
    const bottom = this.groundY - 0.6;
    if (top - bottom < 0.05) return;
    const inset = 0.004 * (this.skirtIndex++ % 5);
    const pitch = s.rot[2];
    const len = s.size[0] * Math.cos(pitch) - inset * 2;
    const geo = new THREE.BoxGeometry(len, top - bottom, s.size[2] - inset * 2);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(s.center[0], (top + bottom) / 2, s.center[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s.rot[1], 0)),
      new THREE.Vector3(1, 1, 1),
    );
    if (into) {
      const mesh = new THREE.Mesh(this.own(geo), this.skirtMaterial());
      mesh.applyMatrix4(m);
      mesh.receiveShadow = true;
      into.add(mesh);
      return;
    }
    this.queueStatic(geo, m, [this.skirtMaterial()]);
    geo.dispose();
  }

  private skirtMat: THREE.Material | null = null;
  private skirtMaterial(): THREE.Material {
    this.skirtMat ??= dress(
      this.own(
        new THREE.MeshStandardMaterial({
          color: darken(this.theme.ground, 0.7),
          roughness: 0.95,
          // Banks only fill in under the course: wherever one lies flat against a floor, rail or
          // block, the other surface wins instead of the two flickering.
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 4,
        }),
      ),
      BANK_OF[this.theme.decorKit],
      { world: true },
    );
    return this.skirtMat;
  }

  /** The way the hole sets off, snapped to 45 degrees: the turf is mown across it. */
  private playAxis(): number {
    const [t0, t1] = [this.hole.tee, this.hole.path[1] ?? this.hole.cup];
    const a = Math.atan2(t1[2] - t0[2], t1[0] - t0[0]);
    return Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
  }

  private readonly iceMats = new Map<string, THREE.Material>();
  private sandFloor: THREE.Material | null = null;
  private stickyFloor: THREE.Material | null = null;
  private ribbonSideMat: THREE.Material | null = null;
  private floorTopMaterial(s: Solid): THREE.Material {
    const t = this.theme;
    switch (s.surface) {
      case 'sand':
        return (this.sandFloor ??= this.own(sandMaterial(t.decorKit, null)));
      case 'ice':
      case 'slick':
      case 'frost':
      case 'rime': {
        // One material per hole and look; box floors bake their size into the UVs (see addSolid).
        // Slick Greens look like ice; frost is paler; rime is a thin frost the green shows through.
        const key = s.surface === 'slick' ? 'ice' : s.surface;
        let m = this.iceMats.get(key);
        if (!m) {
          const base =
            key === 'ice'
              ? '#9ccbe3'
              : key === 'frost'
                ? '#c4dce6'
                : `#${new THREE.Color(t.floorA).lerp(new THREE.Color('#d6e8ee'), 0.62).getHexString()}`;
          this.iceMats.set(
            key,
            (m = this.own(iceMaterial(null, base, key === 'ice' ? 0.12 : key === 'frost' ? 0.55 : 0.4))),
          );
        }
        return m;
      }
      case 'sticky':
        return (this.stickyFloor ??= this.own(stickyMaterial(t.decorKit, null)));
      case 'rubber':
        return toon('#ff6f91');
      default: // grass, candy, metal: themed checker
        return turfMaterial(t.floorA, t.floorB, t.decorKit, this.playAxis());
    }
  }

  // ------------------------------------------------------------------------------------------
  // Zones
  // ------------------------------------------------------------------------------------------

  /**
   * A covered stretch: an arched tube swept along the centreline, with a rim at each mouth. It
   * fades to see-through while a ball rolls inside, and never blocks the camera or aim line.
   */
  private addTunnel(t: Tunnel): void {
    const kit = this.theme.decorKit;
    const look: Record<string, { a: string; b: string; rim: string; opacity: number; metal: number }> = {
      meadow: { a: '#8a5a32', b: '#a8743f', rim: '#d9b98a', opacity: 1, metal: 0 },
      candy: { a: '#ff8fb8', b: '#fff2f6', rim: '#ff5d9a', opacity: 1, metal: 0 },
      frozen: { a: '#a9d8ee', b: '#d8f1fb', rim: '#ffffff', opacity: 0.72, metal: 0.1 },
      clockwork: { a: '#b8893f', b: '#8f6a33', rim: '#e0c07a', opacity: 1, metal: 0.65 },
      space: { a: '#7fe0ff', b: '#4a6cff', rim: '#c8f4ff', opacity: 0.55, metal: 0.3 },
      sakura: { a: '#b93a2c', b: '#8f2c24', rim: '#2e2b33', opacity: 1, metal: 0 },
      lagoon: { a: '#c99a5e', b: '#e2bd85', rim: '#f6ecd2', opacity: 1, metal: 0 },
      temple: { a: '#cfc2a4', b: '#b5a98d', rim: '#e0b65a', opacity: 1, metal: 0 },
    };
    const L = look[kit] ?? look.meadow;
    const pts = t.points.map((p) => new THREE.Vector3(...p));
    const n = pts.length;
    const rho = t.width / 2 + 0.28;
    const rise = 1.05;
    const seg = 18;
    // Frames: tangent averaged at joints, widened by the mitre so the tube keeps its width round bends.
    const frames = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(n - 1, i + 1)];
      const dir = new THREE.Vector3().subVectors(b, a);
      dir.y = 0;
      dir.normalize();
      let k = 1;
      if (i > 0 && i < n - 1) {
        const d0 = new THREE.Vector3()
          .subVectors(p, pts[i - 1])
          .setY(0)
          .normalize();
        k = 1 / Math.max(0.5, d0.dot(dir));
      }
      return { p, side: new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(k) };
    });
    let len = 0;
    const along = pts.map((p, i) => (i ? (len += p.distanceTo(pts[i - 1])) : 0));
    const pos: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const { p, side } = frames[i];
      for (let j = 0; j <= seg; j++) {
        const th = (Math.PI * j) / seg;
        pos.push(
          p.x + side.x * rho * Math.cos(th),
          p.y - 0.05 + rise * rho * Math.sin(th),
          p.z + side.z * rho * Math.cos(th),
        );
        uv.push(along[i] / 1.2, j / seg);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < seg; j++) {
        const a = i * (seg + 1) + j,
          b = a + seg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const geo = this.own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const map = this.own(
      canvasTexture(128, (c, sz) => {
        c.fillStyle = L.a;
        c.fillRect(0, 0, sz, sz);
        c.fillStyle = L.b;
        if (kit === 'meadow') {
          // bark: long grain lines
          c.strokeStyle = 'rgba(60,35,15,0.35)';
          c.lineWidth = 3;
          for (let k = 0; k < 9; k++) {
            c.beginPath();
            c.moveTo(0, (k * sz) / 9 + 4);
            c.lineTo(sz, (k * sz) / 9 + 4 + ((k % 3) - 1) * 3);
            c.stroke();
          }
        } else if (kit === 'clockwork') {
          c.fillRect(0, 0, sz / 6, sz);
          c.fillStyle = 'rgba(255,240,200,0.6)';
          for (let k = 0; k < 6; k++) c.fillRect(sz / 12 - 3, (k * sz) / 6 + 8, 6, 6);
        } else c.fillRect(0, 0, sz / 2, sz);
      }),
    );
    const outer = this.own(
      new THREE.MeshStandardMaterial({
        map,
        roughness: kit === 'frozen' || kit === 'space' ? 0.25 : 0.75,
        metalness: L.metal,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: L.opacity,
        depthWrite: L.opacity >= 1,
      }),
    );
    const tube = new THREE.Mesh(geo, outer);
    tube.castShadow = L.opacity >= 1;
    tube.receiveShadow = true;
    this.root.add(tube);
    // Rims at both mouths.
    const rimMat = this.own(
      new THREE.MeshStandardMaterial({
        color: L.rim,
        roughness: 0.5,
        metalness: L.metal,
        transparent: true,
        opacity: 1,
      }),
    );
    for (const i of [0, n - 1]) {
      const { p, side } = frames[i];
      const ring = new THREE.Mesh(this.own(new THREE.TorusGeometry(rho, 0.09, 8, 24, Math.PI)), rimMat);
      ring.position.set(p.x, p.y - 0.05, p.z);
      ring.scale.set(1, rise, 1);
      // The torus lies in its XY plane: point its X axis along the tube's sideways direction.
      ring.rotation.y = -Math.atan2(side.z, side.x);
      ring.castShadow = true;
      this.root.add(ring);
    }
    this.tubes.push({ t, mats: [outer, rimMat], base: L.opacity, fade: 0 });
  }

  /** True when `b` is inside the tube (near its centreline and under the arch). */
  private inTube(t: Tunnel, b: THREE.Vector3): boolean {
    const r = t.width / 2 + 0.6;
    for (let i = 0; i < t.points.length - 1; i++) {
      const a = t.points[i],
        c = t.points[i + 1];
      const abx = c[0] - a[0],
        abz = c[2] - a[2];
      const l2 = abx * abx + abz * abz || 1e-6;
      const k = Math.max(0, Math.min(1, ((b.x - a[0]) * abx + (b.z - a[2]) * abz) / l2));
      const y = a[1] + (c[1] - a[1]) * k;
      if (Math.hypot(b.x - a[0] - abx * k, b.z - a[2] - abz * k) < r && b.y > y - 0.4 && b.y < y + 1.4)
        return true;
    }
    return false;
  }

  /** Ground the course itself covers (greens, rails, blocks), without the water. */
  private courseCover!: Footprint;

  /** Ponds, brooks and lagoons: each level of water zones becomes one body of water. */
  private addWater(): void {
    const w = buildWater(this.hole.zones, {
      theme: this.theme,
      groundY: this.groundY,
      bankMat: this.skirtMaterial(),
      blocked: (x, z, margin = 0.12) => this.courseCover.near(x, z, margin),
    });
    this.owned.push(...w.owned);
    this.waterMats.push(...w.animated);
    if (w.group.children.length) this.root.add(w.group);
    this.waterBuild = w;
    if (w.ponds.length) {
      this.splashFx = this.own(new SplashFx());
      this.root.add(this.splashFx.group);
    }
  }

  /** A ball has gone into the water at `at`: rings across the pond and a crown of water. */
  splash(at: THREE.Vector3): void {
    if (this.waterBuild) splashAt(this.waterBuild, at, this.splashFx);
  }

  private addZone(z: Zone): void {
    const floorY = z.center[1] - z.size[1] / 2 + 0.05;
    const mkPlane = (mat: THREE.Material, y: number) => {
      const m = new THREE.Mesh(this.own(new THREE.PlaneGeometry(z.size[0], z.size[2])), mat);
      m.rotation.set(-Math.PI / 2, 0, 0);
      const g = new THREE.Group();
      g.position.set(z.center[0], y, z.center[2]);
      g.rotation.y = z.rotY;
      g.add(m);
      m.receiveShadow = true;
      this.root.add(g);
      return g;
    };
    switch (z.kind) {
      case 'sand':
        mkPlane(this.own(sandMaterial(this.theme.decorKit, [z.size[0], z.size[2]])), floorY + 0.003);
        break;
      case 'ice': {
        const mat = this.own(iceMaterial([z.size[0], z.size[2]], '#9ccbe3', 0.12));
        mkPlane(mat, floorY + 0.003);
        break;
      }
      case 'sticky':
        mkPlane(this.own(stickyMaterial(this.theme.decorKit, [z.size[0], z.size[2]])), floorY + 0.003);
        break;
      case 'spring': {
        // Launch pad: a round striped pad on a squat coil.
        const r = Math.min(z.size[0], z.size[2]) / 2 - 0.02;
        const g = new THREE.Group();
        g.position.set(z.center[0], floorY, z.center[2]);
        const coil = new THREE.Mesh(
          this.own(new THREE.TorusGeometry(r * 0.62, 0.035, 6, 20)),
          this.own(new THREE.MeshStandardMaterial({ color: '#cfd8dc', metalness: 0.7, roughness: 0.3 })),
        );
        coil.rotation.x = Math.PI / 2;
        coil.position.y = 0.02;
        const tex = this.own(
          canvasTexture(128, (c, sz) => {
            for (let k = 5; k >= 1; k--) {
              c.fillStyle = k % 2 ? '#ff3d5a' : '#fff4e0';
              c.beginPath();
              c.arc(sz / 2, sz / 2, (sz / 2) * (k / 5), 0, 7);
              c.fill();
            }
            c.fillStyle = '#ffd23f';
            c.beginPath();
            c.moveTo(sz / 2, sz * 0.28);
            c.lineTo(sz * 0.66, sz * 0.5);
            c.lineTo(sz * 0.34, sz * 0.5);
            c.fill();
          }),
        );
        const disk = new THREE.Mesh(this.own(new THREE.CylinderGeometry(r, r, 0.06, 28)), [
          this.own(new THREE.MeshStandardMaterial({ color: '#b71c3a', roughness: 0.5 })),
          this.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 })),
          this.own(new THREE.MeshStandardMaterial({ color: '#b71c3a', roughness: 0.5 })),
        ]);
        disk.position.y = 0.06;
        disk.rotation.y = z.rotY;
        disk.castShadow = true;
        disk.receiveShadow = true;
        g.add(coil, disk);
        this.root.add(g);
        this.springs.push({ obj: disk, pulse: 0, z });
        break;
      }
      case 'boost':
      case 'conveyor': {
        const boost = z.kind === 'boost';
        const tex = this.own(
          canvasTexture(128, (c, s) => {
            c.fillStyle = boost ? '#ff9f1c' : '#455a64';
            c.fillRect(0, 0, s, s);
            c.fillStyle = boost ? '#fff3b0' : '#ffca28';
            for (let k = 0; k < 2; k++) {
              const ox = k * (s / 2);
              c.beginPath();
              c.moveTo(ox + 8, 10);
              c.lineTo(ox + s / 2 - 12, s / 2);
              c.lineTo(ox + 8, s - 10);
              c.lineTo(ox + 26, s - 10);
              c.lineTo(ox + s / 2 + 6, s / 2);
              c.lineTo(ox + 26, 10);
              c.fill();
            }
          }),
        );
        // Texture u runs along the plane's local X; orient the plane so +u matches zone.dir.
        const mat = this.own(
          new THREE.MeshToonMaterial({
            map: tex,
            emissive: boost ? 0xff7b00 : 0x000000,
            emissiveIntensity: boost ? 0.35 : 0,
            polygonOffset: true,
            polygonOffsetFactor: -2,
          }),
        );
        const g = mkPlane(mat, floorY + 0.004);
        // Make the texture flow along `dir` irrespective of zone rotation.
        g.rotation.y = -z.dir;
        const m = g.children[0] as THREE.Mesh;
        const d = dirVec(z.dir);
        const lx = Math.abs(d[0]) * z.size[0] + Math.abs(d[2]) * z.size[2];
        const lz = Math.abs(d[2]) * z.size[0] + Math.abs(d[0]) * z.size[2];
        m.geometry.dispose();
        m.geometry = this.own(new THREE.PlaneGeometry(lx, lz));
        tex.repeat.set(lx / 1.2, lz / 1.2);
        this.animTextures.push({ tex, dir: new THREE.Vector2(-1, 0), speed: boost ? 1.6 : 0.4 * z.strength });
        break;
      }
      case 'water':
        // Drawn as whole bodies of water in addWater().
        break;
      case 'lowGravity': {
        const mat = this.own(
          new THREE.MeshBasicMaterial({
            color: 0x9d7bff,
            transparent: true,
            opacity: 0.12,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        const m = new THREE.Mesh(this.own(new THREE.BoxGeometry(z.size[0], z.size[1], z.size[2])), mat);
        m.position.set(...z.center);
        m.rotation.y = z.rotY;
        this.root.add(m);
        break;
      }
      case 'oneWay': {
        // A row of little flaps showing the allowed direction.
        const g = new THREE.Group();
        g.position.set(z.center[0], floorY, z.center[2]);
        g.rotation.y = -z.dir;
        const across = Math.abs(Math.sin(z.dir)) * z.size[0] + Math.abs(Math.cos(z.dir)) * z.size[2];
        const arrow = new THREE.Mesh(
          this.own(new THREE.ConeGeometry(0.16, 0.4, 3)),
          toon('#29b6f6', { emissive: 0.4 }),
        );
        const flapGeo = this.own(new THREE.BoxGeometry(0.04, 0.26, 0.22));
        const n = Math.max(2, Math.floor(across / 0.32));
        for (let i = 0; i < n; i++) {
          const f = new THREE.Mesh(flapGeo, toon('#4fc3f7', { transparent: 0.7 }));
          f.position.set(0, 0.13, -across / 2 + (i + 0.5) * (across / n));
          f.rotation.z = -0.35;
          g.add(f);
        }
        const a = arrow.clone();
        a.rotation.z = -Math.PI / 2;
        a.position.set(0, 0.45, 0);
        g.add(a);
        this.spinners.push({ obj: a, speed: 0 });
        this.root.add(g);
        break;
      }
    }
  }

  // ------------------------------------------------------------------------------------------
  // Obstacles
  // ------------------------------------------------------------------------------------------

  private addMachine(o: Obstacle, m: Machine): void {
    this.root.add(m.still);
    if (o.wave) this.late.push({ wave: o.wave, obj: m.still, y: m.still.position.y, grow: false });
    if (m.moving) {
      this.root.add(m.moving);
      this.movers.push({ o, obj: m.moving });
    }
    if (m.update) this.effects.push({ o, run: m.update });
    this.colliders.push(...m.solid);
  }

  private addObstacle(o: Obstacle): void {
    const own = <T extends { dispose(): void }>(x: T): T => this.own(x);
    if (o.type === 'shutter' || o.type === 'bridge') {
      const v = new TimedView(this.hole, o, this.theme, own);
      this.timed.push(v);
      this.root.add(v.view.root);
      for (const part of v.view.solid)
        part.traverse((x) => (x as THREE.Mesh).isMesh && this.occluders.push(x));
      return;
    }
    if (o.type === 'magnet' && o.look === 'none') return;
    if (o.type === 'pendulum') return this.addMachine(o, buildPendulum(o, this.theme, own));
    if (o.type === 'roller') return this.addMachine(o, buildRoller(o, this.theme, own));
    if (o.type === 'landmark') {
      const m = buildLandmark(o, this.theme, own, this.hole.cupScale);
      for (const part of m.tall) part.traverse((x) => (x as THREE.Mesh).isMesh && this.occluders.push(x));
      return this.addMachine(o, m);
    }
    if (o.type === 'magnet') {
      const onGreen = (x: number, z: number): boolean =>
        this.hole.solids.some(
          (s) =>
            s.role === 'floor' &&
            s.shape === 'box' &&
            inYawBox([x, s.center[1], z], s.center, s.size, s.rot[1]),
        );
      return this.addMachine(o, buildMagnet(o, this.theme, own, onGreen));
    }
    if (o.type === 'windmill') {
      const m = buildWindmill(o, this.theme.decorKit, own);
      this.movers.push({ o, obj: m.sails });
      this.root.add(m.sails);
      return this.addMachine(o, m);
    }
    // Static parts are rendered like solids.
    for (const s of obstacleSolids(o)) {
      if (o.type === 'bumper') continue; // custom look below
      this.addSolid(s, true);
    }
    const parts = kinematicParts(o);
    if (parts) {
      const g = new THREE.Group();
      for (const p of parts) {
        const color =
          p.look === 'blade'
            ? '#fff3e0'
            : p.look === 'bar'
              ? '#ef476f'
              : p.look === 'platform'
                ? '#8d6e63'
                : '#ffb703';
        const geo =
          p.shape === 'box'
            ? this.own(
                new RoundedBoxGeometry(
                  p.size[0],
                  p.size[1],
                  p.size[2],
                  2,
                  Math.min(0.05, Math.min(...p.size) / 2.2),
                ),
              )
            : this.own(new THREE.CylinderGeometry(p.size[0] / 2, p.size[0] / 2, p.size[1], 20));
        const m = new THREE.Mesh(geo, this.partMaterial(p.look, color));
        m.position.set(...p.offset);
        m.quaternion.set(...p.rot);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
        this.colliders.push(m);
      }
      if (o.type === 'mover' && o.role === 'floor') {
        // Checker top so platforms read as walkable.
        const top = new THREE.Mesh(
          this.own(new THREE.PlaneGeometry(o.size[0] * 0.96, o.size[2] * 0.96)),
          checkerMaterial('#a1887f', '#8d6e63', 0.5),
        );
        top.rotation.x = -Math.PI / 2;
        top.position.y = o.size[1] / 2 + 0.003;
        g.add(top);
      }
      this.root.add(g);
      this.movers.push({ o, obj: g });
    }
    switch (o.type) {
      case 'bumper': {
        const g = new THREE.Group();
        g.position.set(...o.pos);
        const body = new THREE.Mesh(
          this.own(new THREE.CylinderGeometry(o.radius, o.radius * 1.05, o.height, 24)),
          toon('#ff4f8b'),
        );
        body.position.y = o.height / 2;
        body.castShadow = true;
        g.add(body);
        const look = standModel(g, 'set_bumper');
        if (look) {
          look.scale.set(o.radius, o.height, o.radius);
          body.visible = false;
        }
        this.root.add(g);
        this.colliders.push(body);
        this.bumpers.set(o.id, { obj: g, pulse: 0 });
        break;
      }
      case 'teleporter': {
        if (o.look === 'pipe') {
          const index = this.hole.obstacles.filter((x) => x.type === 'teleporter').indexOf(o);
          const pipe = buildPipe(o, index, own);
          this.root.add(pipe);
          // (The glass itself never blocks the view: the ball is meant to be seen inside it.)
          pipe.traverse((x) => {
            const m = x as THREE.Mesh;
            if (m.isMesh && !(m.material as THREE.Material).transparent) this.occluders.push(m);
          });
          break;
        }
        if (o.look === 'cave') {
          // Half toward the player, half in toward the green: its arch stays off the rail beside it.
          const aim = (p: Vec3) => {
            const dx = p[0] - o.a[0],
              dz = p[2] - o.a[2],
              l = Math.hypot(dx, dz) || 1;
            return [dx / l, dz / l];
          };
          const [t, c] = [aim(this.hole.tee), aim(this.hole.cup)];
          this.root.add(
            buildCave(o, this.theme.decorKit, own, [o.a[0] + t[0] + c[0], o.a[1], o.a[2] + t[1] + c[1]]),
          );
          break;
        }
        // A gold entry pad is the jackpot kind: it warps a slow ball to the green.
        const ends = [
          [o.a, o.maxSpeed !== undefined ? '#ffb300' : '#7c4dff'],
          [o.b, '#00e5ff'],
        ] as const;
        // (The boss draws its own black hole; only the way out needs a pad.)
        for (const [p, col] of o.look === 'hole' ? ends.slice(1) : ends) {
          const g = new THREE.Group();
          g.position.set(p[0], p[1] + 0.01, p[2]);
          const pad = new THREE.Mesh(
            this.own(new THREE.CircleGeometry(o.radius, 28)),
            toon(col, { emissive: 0.6 }),
          );
          pad.rotation.x = -Math.PI / 2;
          const ring = new THREE.Mesh(
            this.own(new THREE.TorusGeometry(o.radius, 0.04, 6, 28)),
            toon('#ffffff', { emissive: 0.8 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.15;
          const ring2 = ring.clone();
          ring2.scale.setScalar(0.7);
          ring2.position.y = 0.35;
          g.add(pad, ring, ring2);
          this.spinners.push({ obj: ring, speed: 2 }, { obj: ring2, speed: -3 });
          this.root.add(g);
        }
        // exit arrow
        const d = dirVec(o.exitDir);
        const arrow = new THREE.Mesh(
          this.own(new THREE.ConeGeometry(0.12, 0.3, 3)),
          toon('#00e5ff', { emissive: 0.6 }),
        );
        arrow.position.set(o.b[0] + d[0] * 0.7, o.b[1] + 0.05, o.b[2] + d[2] * 0.7);
        arrow.rotation.set(Math.PI / 2, 0, 0);
        arrow.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -o.exitDir - Math.PI / 2);
        this.root.add(arrow);
        break;
      }
    }
  }

  // ------------------------------------------------------------------------------------------
  // Items, cup, tee, ground
  // ------------------------------------------------------------------------------------------

  private coinParts: {
    body: THREE.BufferGeometry;
    mark: THREE.BufferGeometry;
    gold: THREE.Material;
    face: THREE.Material;
  } | null = null;

  /**
   * A chunky toy coin: thick, with a rounded rolled rim standing proud of a dished face, and the
   * game's own mark (a flag on its pin) raised on both sides. Polished gold that catches the sun.
   */
  private coinModel(): THREE.Object3D {
    if (!this.coinParts) {
      const R = 0.19,
        T = 0.035;
      // Half profile (front face to rim); mirrored for the back.
      const half: [number, number][] = [
        [0, T * 0.55],
        [R * 0.7, T * 0.62],
        [R * 0.76, T * 0.9],
        [R * 0.84, T * 1.18],
        [R * 0.93, T * 1.15],
        [R * 0.99, T * 0.85],
        [R, T * 0.35],
      ];
      const prof = [
        ...half,
        ...half
          .slice()
          .reverse()
          .map(([r, y]) => [r, -y] as [number, number]),
      ];
      const body = this.own(
        // Lathe profiles run bottom to top, or the faces turn inside out.
        new THREE.LatheGeometry(
          prof.reverse().map(([r, y]) => new THREE.Vector2(r, y)),
          40,
        ),
      );
      const flag = new THREE.Shape();
      flag.moveTo(-0.055, -0.085);
      flag.lineTo(-0.03, -0.085);
      flag.lineTo(-0.03, 0.02);
      flag.lineTo(0.075, 0.048);
      flag.lineTo(-0.03, 0.09);
      flag.lineTo(-0.055, 0.09);
      flag.closePath();
      const mark = this.own(
        new THREE.ExtrudeGeometry(flag, {
          depth: 0.012,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.006,
          bevelSegments: 2,
        }),
      );
      mark.translate(0, 0, T * 0.55 - 0.004);
      this.coinParts = {
        body,
        mark,
        gold: this.own(
          new THREE.MeshStandardMaterial({
            color: '#ffc531',
            metalness: 0.85,
            roughness: 0.24,
            emissive: '#7a4a00',
            emissiveIntensity: 0.45,
          }),
        ),
        face: this.own(
          new THREE.MeshStandardMaterial({
            color: '#fff0a6',
            metalness: 0.7,
            roughness: 0.18,
            emissive: '#8a6200',
            emissiveIntensity: 0.5,
          }),
        ),
      };
    }
    const p = this.coinParts;
    const g = new THREE.Group();
    const body = new THREE.Mesh(p.body, p.gold);
    body.rotation.x = Math.PI / 2;
    const front = new THREE.Mesh(p.mark, p.face);
    const back = new THREE.Mesh(p.mark, p.face);
    back.rotation.y = Math.PI;
    g.add(body, front, back);
    return g;
  }

  private gemParts = new Map<
    number,
    { geo: THREE.BufferGeometry; outer: THREE.Material; core: THREE.Material }
  >();

  /**
   * A cut gem: a flat table on top, a short crown of facets, a girdle and a long pointed pavilion,
   * flat-shaded so every facet flashes as it turns, with a glowing core showing through.
   */
  private gemModel(ghost: number): THREE.Object3D {
    let p = this.gemParts.get(ghost);
    if (!p) {
      const prof: [number, number][] = [
        [0, 0.13],
        [0.12, 0.13],
        [0.2, 0.06],
        [0.215, 0.03],
        [0.215, 0.0],
        [0.12, -0.13],
        [0, -0.27],
      ];
      const geo = this.own(
        new THREE.LatheGeometry(
          prof.reverse().map(([r, y]) => new THREE.Vector2(r, y)),
          8,
        ),
      );
      const fade = ghost < 1 ? { transparent: true, opacity: ghost } : {};
      p = {
        geo,
        outer: this.own(
          new THREE.MeshPhysicalMaterial({
            color: '#0fc4b6',
            metalness: 0.1,
            roughness: 0.06,
            clearcoat: 1,
            clearcoatRoughness: 0.02,
            emissive: '#08867c',
            emissiveIntensity: 0.55,
            flatShading: true,
            ...fade,
          }),
        ),
        core: this.own(new THREE.MeshBasicMaterial({ color: '#b9fff7', ...fade })),
      };
      this.gemParts.set(ghost, p);
    }
    const g = new THREE.Group();
    const outer = new THREE.Mesh(p.geo, p.outer);
    const core = new THREE.Mesh(p.geo, p.core);
    core.scale.setScalar(0.42);
    core.position.y = 0.01;
    // The core only shows through the ghost of an owned gem; on a solid one it adds a bright
    // sparkle at the table when seen from above.
    g.add(outer, core);
    g.scale.setScalar(1.05);
    return g;
  }

  private addItem(c: Collectible, alreadyOwned: boolean): void {
    let obj: THREE.Object3D;
    const ghost = alreadyOwned ? 0.45 : 1;
    switch (c.kind) {
      case 'coin':
        obj = this.coinModel();
        break;
      case 'gem':
        obj = this.gemModel(ghost);
        break;
      case 'golden': {
        obj = new THREE.Group();
        const s = new THREE.Mesh(
          this.own(new THREE.SphereGeometry(0.2, 20, 14)),
          toon('#ffc400', { emissive: 0.7, transparent: ghost }),
        );
        const halo = new THREE.Mesh(
          this.own(new THREE.TorusGeometry(0.32, 0.025, 6, 30)),
          toon('#fff59d', { emissive: 1 }),
        );
        obj.add(s, halo);
        break;
      }
      case 'crate': {
        obj = new THREE.Group();
        standModel(obj, 'set_gift');
        break;
      }
      case 'case': {
        // v1.11 hidden case: a little briefcase in its planet's colours, gold trim and handle,
        // a glowing ring beneath and a faint beam so a sharp eye spots it from across the hole.
        const def = CASES[caseOfItem(c.id) ?? 'meadow'];
        obj = new THREE.Group();
        standModel(obj, 'set_case', def.color);
        const ring = new THREE.Mesh(
          this.own(new THREE.TorusGeometry(0.36, 0.03, 8, 40)),
          new THREE.MeshBasicMaterial({ color: def.color2, transparent: true, opacity: 0.85 }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.24;
        ring.name = 'case-ring';
        const beam = new THREE.Mesh(
          this.own(new THREE.CylinderGeometry(0.16, 0.3, 3, 20, 1, true)),
          new THREE.MeshBasicMaterial({
            color: def.color2,
            transparent: true,
            opacity: 0.18,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        beam.position.y = 1.3;
        beam.name = 'case-beam';
        obj.add(ring, beam);
        break;
      }
    }
    obj.traverse((o) => ((o as THREE.Mesh).castShadow = o.name !== 'case-beam' && o.name !== 'case-ring'));
    obj.position.set(...c.pos);
    this.root.add(obj);
    this.items.set(c.id, { c, obj, base: new THREE.Vector3(...c.pos), taken: false, t: 0 });
  }

  /** Depth of the cup (m): deep enough for a sunk ball to sit below the green. */
  private static readonly CUP_DEPTH = 0.36;
  private cupAt = new THREE.Vector4();

  /**
   * The cup, modelled: the green is cut away inside it (see turfCup) and a lathed liner sits in the
   * hole, a white rolled lip at the top, a wall that darkens with depth, a flat bottom with a
   * ferrule the flagstick stands in. A sunk ball drops visibly into it.
   */
  private addCup(): void {
    const [x, y, z] = this.hole.cup;
    const r = PHYSICS.cupRadius * this.hole.cupScale;
    const D = CourseView.CUP_DEPTH;
    // The cut is only in the turf; on any other floor a dark disc still marks the hole.
    const plain = new Set(['grass', 'candy', 'metal', undefined]);
    const onTurf = !this.hole.solids.some((s) => {
      if (s.role !== 'floor' || plain.has(s.surface)) return false;
      const bb = computeBounds([s]);
      return (
        x >= bb.min[0] && x <= bb.max[0] && z >= bb.min[2] && z <= bb.max[2] && Math.abs(bb.max[1] - y) < 0.1
      );
    });
    // The lip and the flag ignore the scenery haze, so the goal can be found from the tee.
    // Not in real fog (the Fog Bank omen): there, barely seeing the cup is the point.
    const foggy = this.theme.fogFar < 40;
    // Profile from the outer edge of the lip, over it, down the wall, across the floor.
    const prof: [number, number][] = [
      [r + 0.04, 0.002],
      [r + 0.028, 0.011],
      [r + 0.012, 0.014],
      [r + 0.002, 0.006],
      [r - 0.004, -0.012],
      [r - 0.008, -0.045],
      [r - 0.012, -D + 0.04],
      [r - 0.024, -D + 0.008],
      [r - 0.05, -D],
      [0.05, -D],
      [0.045, -D + 0.03],
      [0.0, -D + 0.03],
    ];
    const geo = this.own(
      new THREE.LatheGeometry(
        prof.map(([a, b]) => new THREE.Vector2(a, b)),
        40,
      ),
    );
    // Shade by depth: bright plastic lip, then a wall that falls off into the dark like a real cup.
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const lip = new THREE.Color('#fbf8f0'),
      wall = new THREE.Color('#9aa0a4'),
      deep = new THREE.Color('#2b2e31');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py > -0.02) c.copy(lip);
      else c.lerpColors(wall, deep, Math.min(1, (-py - 0.02) / (D * 0.8)));
      cols.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const liner = new THREE.Mesh(
      geo,
      this.own(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.38,
          metalness: 0.05,
          side: THREE.DoubleSide,
          fog: foggy,
        }),
      ),
    );
    liner.position.set(x, y, z);
    liner.receiveShadow = true;
    this.root.add(liner);
    if (onTurf) this.cupAt.set(x, y, z, r);
    else {
      const disc = new THREE.Mesh(
        this.own(new THREE.CircleGeometry(r, 32)),
        this.own(
          new THREE.MeshBasicMaterial({ color: '#141414', polygonOffset: true, polygonOffsetFactor: -4 }),
        ),
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, y + 0.004, z);
      this.root.add(disc);
    }
    turfCup.value.copy(this.cupAt);

    this.flag = new THREE.Group();
    this.flag.position.set(x, y, z);
    // The stick: glossy fibreglass in red and white bands, a touch thinner at the top.
    const poleTex = this.own(canvasTexture(64, paintFlagPole));
    poleTex.repeat.set(1, 2);
    // The stick stands in the ferrule at the bottom of the cup.
    const foot = -D + 0.03;
    const poleLen = 2.12 - foot;
    const pole = new THREE.Mesh(
      this.own(new THREE.CylinderGeometry(0.022, 0.03, poleLen, 16)),
      this.own(
        new THREE.MeshPhysicalMaterial({
          map: poleTex,
          roughness: 0.32,
          clearcoat: 0.8,
          clearcoatRoughness: 0.15,
          fog: foggy,
        }),
      ),
    );
    pole.position.y = foot + poleLen / 2;
    pole.castShadow = true;

    // The cloth: a 16 x 6 grid so it can ripple, with a sleeve sewn round the stick.
    const W = FLAG_W,
      H = FLAG_H;
    const clothGeo = this.own(new THREE.PlaneGeometry(W, H, 16, 6));
    clothGeo.translate(W / 2 + 0.02, 0, 0);
    this.clothRest = Float32Array.from(clothGeo.attributes.position.array as Float32Array);
    const clothTex = this.own(canvasTexture(256, (c, sz) => paintFlagCloth(c, sz, this.flagNumber), true));
    clothTex.wrapS = clothTex.wrapT = THREE.ClampToEdgeWrapping;
    cropToCloth(clothGeo);
    this.flagCloth = new THREE.Mesh(
      clothGeo,
      this.own(
        new THREE.MeshPhysicalMaterial({
          map: clothTex,
          roughness: 0.78,
          sheen: 0.5,
          sheenRoughness: 0.5,
          sheenColor: new THREE.Color('#ffb0a0'),
          emissive: '#ff2020',
          emissiveIntensity: 0.12,
          side: THREE.DoubleSide,
          fog: foggy,
        }),
      ),
    );
    printBothSides(this.flagCloth.material as THREE.Material);
    this.flagCloth.position.y = 1.84;
    this.flagCloth.castShadow = true;
    // A far-off flag flies a little bigger, and in calm air it hangs broadside to the camera
    // (edge-on it vanished from the tee). In wind it points downwind, which is information.
    const at = new THREE.Vector3(),
      right = new THREE.Vector3();
    const calm = windStrength(this.hole.wind ?? [0, 0]) <= 0;
    this.flagCloth.onBeforeRender = (_r, _s, camera) => {
      // Only for the player's own view: the mirror camera of a pond sees it from the other side, and
      // turning it for both made the flag flip to and fro every frame.
      if (!camera.userData.main) return;
      const far = camera.position.distanceTo(this.flagCloth.getWorldPosition(at));
      this.flagCloth.scale.setScalar(THREE.MathUtils.clamp(far / 11, 1, 1.55));
      if (!calm) return;
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      this.flagCloth.rotation.y = Math.atan2(-right.z, right.x);
    };
    // The sleeve's clips, and a polished gold ball on top.
    const gold = this.own(
      new THREE.MeshStandardMaterial({
        color: '#ffc531',
        metalness: 0.85,
        roughness: 0.22,
        emissive: '#7a4a00',
        emissiveIntensity: 0.5,
        fog: foggy,
      }),
    );
    const clipGeo = this.own(new THREE.TorusGeometry(0.034, 0.008, 6, 16));
    for (const cy of [1.84 + H / 2 - 0.03, 1.84 - H / 2 + 0.03]) {
      const clip = new THREE.Mesh(clipGeo, gold);
      clip.rotation.x = Math.PI / 2;
      clip.position.y = cy;
      this.flag.add(clip);
    }
    const cap = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.03, 0.022, 0.05, 16)), gold);
    cap.position.y = 2.14;
    const knob = new THREE.Mesh(this.own(new THREE.SphereGeometry(0.07, 24, 16)), gold);
    knob.position.y = 2.22;
    knob.castShadow = true;
    this.flag.add(pole, this.flagCloth, cap, knob);
    this.root.add(this.flag);
  }

  private addTee(): void {
    const [x, y, z] = this.hole.tee;
    const a = this.hole.path[1];
    const mat = new THREE.Mesh(
      this.own(new THREE.PlaneGeometry(0.9, 0.9)),
      toon('#ffffff', { transparent: 0.35 }),
    );
    mat.rotation.x = -Math.PI / 2;
    mat.rotation.z = Math.atan2(a[2] - z, a[0] - x);
    mat.position.set(x, y + 0.003, z);
    this.root.add(mat);
  }

  // ------------------------------------------------------------------------------------------
  // Runtime
  // ------------------------------------------------------------------------------------------

  /** Hide collectibles that are not active in this run. */
  syncItems(active: Set<string>): void {
    for (const [id, it] of this.items)
      if (!active.has(id) && !it.taken) {
        it.taken = true;
        it.obj.visible = false;
      }
  }

  /** Put everything that was picked up back (the Card Green starts a hole over without reloading). */
  restoreItems(): void {
    for (const it of this.items.values()) {
      it.taken = false;
      it.obj.visible = true;
      it.obj.scale.setScalar(1);
    }
  }

  /** Animate an item being collected (flies up to the ball, shrinks). */
  collect(id: string): THREE.Vector3 | null {
    const it = this.items.get(id);
    if (!it || it.taken) return null;
    it.taken = true;
    it.t = 0;
    return it.obj.position.clone();
  }

  itemKind(id: string) {
    return this.items.get(id)?.c.kind;
  }

  /** A ball was just launched: bounce the spring pad under it (each launch, every ball). */
  pulseSpring(at: THREE.Vector3): void {
    for (const sp of this.springs)
      if (
        Math.hypot(at.x - sp.z.center[0], at.z - sp.z.center[2]) <
        Math.max(sp.z.size[0], sp.z.size[2]) / 2 + 0.4
      )
        sp.pulse = 1;
  }

  private readonly occRay = new THREE.Raycaster();
  /** Objects faded because they stand between the camera and the ball. */
  private readonly faded = new Map<
    THREE.Object3D,
    {
      alpha: number;
      hit: boolean;
      mats: {
        mesh: THREE.Mesh;
        orig: THREE.Material | THREE.Material[];
        fade: THREE.Material | THREE.Material[];
      }[];
    }
  >();

  private occList: THREE.Object3D[] | null = null;
  private occCandidates(): THREE.Object3D[] {
    this.occList ??= [...this.colliders, ...this.occluders];
    return this.occList;
  }

  /** The whole object a mesh belongs to (an obstacle's group, or the mesh itself). */
  private fadeUnit(o: THREE.Object3D): THREE.Object3D {
    let u = o;
    while (u.parent && u.parent !== this.root && !u.userData.fadeUnit) u = u.parent;
    return u;
  }

  /**
   * Fade rails, blocks and machinery standing between the camera and the ball (or around the
   * camera), so the ball and the line of the shot always stay visible. They come back when clear.
   */
  updateOcclusion(cam: THREE.Vector3, ball: THREE.Vector3, dt: number): void {
    this.camAt.copy(cam);
    setSceneryFade(ball);
    for (const f of this.faded.values()) f.hit = false;
    const from = ball.clone().add(new THREE.Vector3(0, 0.12, 0));
    for (const lift of [0, 0.35]) {
      const to = cam.clone().add(new THREE.Vector3(0, -lift, 0));
      const dir = to.clone().sub(from);
      const far = dir.length();
      if (far < 1e-3) continue;
      this.occRay.set(from, dir.divideScalar(far));
      this.occRay.near = 0.25;
      this.occRay.far = far + 0.3;
      for (const hit of this.occRay.intersectObjects(this.occCandidates(), false)) {
        const u = this.fadeUnit(hit.object);
        if (!u.visible) continue;
        let f = this.faded.get(u);
        if (!f) {
          f = { alpha: 1, hit: true, mats: [] };
          u.traverse((m) => {
            const mesh = m as THREE.Mesh;
            if (!mesh.isMesh) return;
            const orig = mesh.material;
            const fadeOne = (x: THREE.Material) => {
              const c = x.clone();
              // clone() drops shader tweaks (turf bands, rail caps): carry them over.
              c.onBeforeCompile = x.onBeforeCompile;
              c.customProgramCacheKey = x.customProgramCacheKey;
              c.transparent = true;
              c.depthWrite = false;
              this.owned.push(c);
              return c;
            };
            f!.mats.push({ mesh, orig, fade: Array.isArray(orig) ? orig.map(fadeOne) : fadeOne(orig) });
          });
          this.faded.set(u, f);
        }
        f.hit = true;
      }
    }
    // Faded copies of the materials are made once per object and kept for next time.
    const k = 1 - Math.exp(-dt * 10);
    for (const f of this.faded.values()) {
      if (!f.hit && f.alpha >= 1) continue;
      f.alpha = f.alpha + ((f.hit ? 0.28 : 1) - f.alpha) * k;
      if (!f.hit && f.alpha > 0.985) f.alpha = 1;
      for (const m of f.mats) {
        m.mesh.material = f.alpha >= 1 ? m.orig : m.fade;
        for (const x of Array.isArray(m.fade) ? m.fade : [m.fade]) x.opacity = f.alpha;
      }
    }
  }

  pulseBumper(id: string): void {
    const b = this.bumpers.get(id);
    if (b) b.pulse = 1;
  }

  /** Where the boss looks instead of at the nearest ball (the camera, while it is introduced). */
  bossLook: THREE.Vector3 | null = null;

  /**
   * @param simTime obstacle clock (seconds since hole start)
   * @param dt frame delta
   * @param balls ball positions (magnet effect on items, flag lift)
   */
  update(simTime: number, dt: number, balls: THREE.Vector3[]): void {
    this.clock += dt;
    turfClock.value = this.clock;
    turfCup.value.copy(this.cupAt);
    this.landscape?.update(this.clock);
    this.vista?.update?.(this.clock, dt, this.camAt);
    const log = this.broken;
    for (const m of this.movers) {
      const p = machinePose(this.hole, m.o, log, simTime);
      m.obj.position.set(...p.p);
      m.obj.quaternion.set(...p.q);
      if (!m.o.wave) continue;
      const k = joined(m.o.wave, log, simTime);
      m.obj.visible = k > 0;
      m.obj.position.y += joinDrop(k);
    }
    for (const l of this.late) {
      const k = joined(l.wave, log, simTime);
      l.obj.visible = k > 0;
      if (l.grow) l.obj.scale.setScalar(Math.max(0.001, 1 - (1 - k) ** 3));
      else l.obj.position.y = l.y + joinDrop(k);
    }
    for (const e of this.effects) e.run(machineClock(this.hole, e.o, log, simTime));
    this.slams.length = 0;
    for (const v of this.timed)
      if (v.update(simTime, log) && v.o.type === 'shutter')
        this.slams.push({ at: v.view.root.position, look: v.o.look });
    // (Nothing swings through the boss's close-up.)
    if (this.bossLook) for (const v of this.timed) if (v.o.type === 'shutter') v.view.root.visible = false;
    if (this.boss) {
      // It watches whoever is nearest.
      const at = this.boss.figure.root.parent!.position;
      let near: THREE.Vector3 | null = null;
      for (const b of balls) if (!near || b.distanceToSquared(at) < near.distanceToSquared(at)) near = b;
      this.boss.update(simTime, dt, log, this.bossLook ?? near);
      const up = this.boss.cupOpen(simTime, log);
      this.flag.visible = up > 0;
      this.flag.scale.setScalar(Math.max(0.001, up + Math.sin(up * Math.PI) * 0.25));
    }
    this.pins?.update(this.pinFalls, simTime, DT);
    const now = performance.now() / 1000;
    for (const [, it] of this.items) {
      if (it.taken) {
        if (it.obj.visible) {
          it.t += dt;
          const k = it.t / 0.35;
          it.obj.position.y += dt * 3;
          it.obj.scale.setScalar(Math.max(0.001, 1 + k * 0.6 - k * k * 1.6));
          if (k >= 1) it.obj.visible = false;
        }
        continue;
      }
      const ph = it.base.x * 0.7 + it.base.z * 0.3;
      it.obj.position.copy(it.base);
      it.obj.position.y += Math.sin(now * 2.4 + ph) * 0.06;
      it.obj.rotation.y = now * (it.c.kind === 'coin' ? 2.4 : 1.2) + ph;
      // magnetic lean towards nearby balls
      for (const b of balls) {
        const d = b.distanceTo(it.base);
        if (d < 1.4) it.obj.position.lerp(b, (1 - d / 1.4) * 0.35);
      }
    }
    for (const [, b] of this.bumpers) {
      if (b.pulse > 0) b.pulse = Math.max(0, b.pulse - dt * 4);
      const s = 1 + Math.sin(b.pulse * Math.PI) * 0.25;
      b.obj.scale.set(s, 1 + b.pulse * 0.1, s);
    }
    for (const a of this.animTextures) a.tex.offset.x += a.dir.x * a.speed * dt * 0.8;
    this.splashFx?.update();
    for (const sp of this.springs) {
      sp.pulse = Math.max(0, sp.pulse - dt * 3);
      sp.obj.position.y = 0.06 + Math.sin(sp.pulse * Math.PI) * 0.18;
    }
    for (const tb of this.tubes) {
      const inside = balls.some((b) => this.inTube(tb.t, b));
      tb.fade += ((inside ? 1 : 0) - tb.fade) * Math.min(1, dt * 6);
      const o = tb.base * (1 - 0.78 * tb.fade);
      for (const m of tb.mats) {
        m.opacity = m === tb.mats[0] ? o : 1 - 0.7 * tb.fade;
        m.depthWrite = o >= 0.99;
      }
    }
    for (const s of this.spinners) {
      if (s.speed) s.obj.rotation.z += s.speed * dt;
      else s.obj.position.y = 0.45 + Math.sin(now * 3) * 0.06;
    }
    // Flag: ripples from the stick out (more at the fly end, and faster in wind), droops a
    // little in calm air, and lifts when a ball approaches the cup.
    const pos = this.flagCloth.geometry.attributes.position as THREE.BufferAttribute;
    const rest = this.clothRest;
    const [wx, wz] = this.hole.wind ?? [0, 0];
    const blow = windStrength([wx, wz]);
    if (blow > 0) this.flagCloth.rotation.y = -Math.atan2(wz, wx);
    const speed = 4 + blow * 7,
      amp = 0.07 + blow * 0.03,
      droop = 0.06 * (1 - Math.min(1, blow));
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3],
        y = rest[i * 3 + 1];
      const f = Math.max(0, x - 0.02) / 0.74;
      const wave = Math.sin(x * 7.5 - now * speed + y * 2.2) + 0.35 * Math.sin(x * 13 - now * speed * 1.7);
      pos.setZ(i, wave * amp * f);
      pos.setY(i, y - droop * f * f + Math.cos(x * 7.5 - now * speed) * 0.012 * f);
      pos.setX(i, x - Math.abs(wave) * 0.015 * f);
    }
    pos.needsUpdate = true;
    this.flagCloth.geometry.computeVertexNormals();
    const cup = new THREE.Vector3(...this.hole.cup);
    let near = false;
    for (const b of balls) if (b.distanceTo(cup) < 2.2) near = true;
    this.flagLift += ((near ? 1 : 0) - this.flagLift) * Math.min(1, dt * 4);
    this.flag.position.y = this.hole.cup[1] + this.flagLift * 0.9;
  }

  /** Debug: wireframe of every physics collider (solids, obstacle parts). */
  toggleColliderDebug(show: boolean): void {
    if (this.colliderDebug) {
      this.root.remove(this.colliderDebug);
      this.colliderDebug.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      this.colliderDebug = null;
    }
    if (!show) return;
    const g = new THREE.Group();
    const mat = toon('#ff00ff');
    const wire = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });
    void mat;
    const all = [...this.hole.solids, ...this.hole.obstacles.flatMap((o) => obstacleSolids(o))];
    for (const s of all) {
      if (s.shape === 'ribbon' || s.shape === 'dome' || s.shape === 'funnel') continue;
      const geo =
        s.shape === 'box'
          ? new THREE.BoxGeometry(...s.size)
          : new THREE.CylinderGeometry(s.size[0] / 2, s.size[0] / 2, s.size[1], 12);
      const m = new THREE.Mesh(geo, wire);
      m.position.set(...s.center);
      m.rotation.set(...s.rot);
      g.add(m);
    }
    for (const z of this.hole.zones) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(...z.size),
        new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true }),
      );
      m.position.set(...z.center);
      m.rotation.y = z.rotY;
      g.add(m);
    }
    this.colliderDebug = g;
    this.root.add(g);
  }

  dispose(): void {
    if (turfCup.value.equals(this.cupAt)) turfCup.value.set(0, 0, 0, 0);
    this.sign?.dispose();
    this.wind?.dispose();
    setSceneryFade(null);
    this.toggleColliderDebug(false);
    this.root.removeFromParent();
    this.disposeScenery();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }
}
