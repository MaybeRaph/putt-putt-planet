import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CASES, RARITY_INFO, type CaseId } from '@ppp/shared';
import { CASE_METAL, trimCase } from './caseTrim';

/**
 * The case itself, in 3D, for the opening (v1.19): a hard-shell carry case in its planet's
 * colours, modelled in detail (ribbed shell, chrome corner guards, a brushed-metal seam, latches,
 * hinges, handle, rivets, rubber feet, an enamel badge), that drops in, rattles harder and harder
 * with light leaking from its seam, snaps its latches and throws its lid open in a burst of light.
 * The reel takes over from there.
 *
 * Owns its own WebGL context for as long as the intro lasts; dispose() frees it.
 */

const W = 1.6, // width (x)
  D = 1.05, // depth (z)
  HB = 0.44, // bottom shell height
  HL = 0.26; // lid height

/** When things happen, in seconds from the start. */
export const CASE_TIMES = { charge: 0.45, latches: 1.75, lid: 2.0, open: 2.35 };

export class CaseStage {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(28, 2, 0.1, 50);
  private readonly root = new THREE.Group();
  private readonly lid = new THREE.Group();
  private readonly clasps: THREE.Group[] = [];
  private readonly seamMat: THREE.MeshStandardMaterial;
  private readonly innerLight: THREE.PointLight;
  private readonly beams: THREE.Mesh[] = [];
  private readonly glow: THREE.Sprite;
  private readonly owned: { dispose(): void }[] = [];
  private readonly ro: ResizeObserver;
  private raf = 0;
  private t0 = 0;
  private clicked = [false, false];
  private opened = false;
  private disposed = false;

  constructor(
    id: CaseId,
    private readonly on: { click?: (i: number) => void; open?: () => void } = {},
    /** A still: no animation, for photo() (the menus' case pictures). */
    still = false,
  ) {
    const d = CASES[id];
    const glowCol = new THREE.Color(RARITY_INFO[d.rarity].color).lerp(new THREE.Color('#fff3b0'), 0.35);
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'case3d';
    this.gl = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: still,
    });
    this.gl.setPixelRatio(Math.min(2, devicePixelRatio));
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 0.95;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    const pm = new THREE.PMREMGenerator(this.gl);
    const room = new RoomEnvironment();
    this.scene.environment = this.own(pm.fromScene(room, 0.04).texture);
    room.dispose();
    pm.dispose();
    this.scene.environmentIntensity = 0.5;

    // ---- Materials ----
    const shell = this.own(
      new THREE.MeshPhysicalMaterial({
        color: d.color,
        roughness: 0.32,
        metalness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        envMapIntensity: 0.6,
      }),
    );
    const shellDark = this.own(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(d.color).multiplyScalar(0.62),
        roughness: 0.45,
        clearcoat: 0.6,
      }),
    );
    const accent = this.own(
      new THREE.MeshPhysicalMaterial({
        color: d.color2,
        roughness: 0.3,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      }),
    );
    const chrome = this.own(
      new THREE.MeshStandardMaterial({ color: CASE_METAL[id] ?? '#e9edf2', metalness: 1, roughness: 0.16 }),
    );
    const brushed = this.own(
      new THREE.MeshStandardMaterial({
        color: '#c9ced6',
        metalness: 1,
        roughness: 0.34,
        map: this.own(brushTex()),
      }),
    );
    const gold = this.own(
      new THREE.MeshStandardMaterial({ color: '#ffcf4a', metalness: 1, roughness: 0.22 }),
    );
    const rubber = this.own(new THREE.MeshStandardMaterial({ color: '#23242a', roughness: 0.85 }));
    const foam = this.own(
      new THREE.MeshStandardMaterial({ color: '#1b1c24', roughness: 1, map: this.own(foamTex()) }),
    );
    this.seamMat = this.own(
      new THREE.MeshStandardMaterial({ color: '#000000', emissive: glowCol, emissiveIntensity: 0 }),
    );

    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D = this.root) => {
      this.own(geo);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // ---- Bottom shell: a rounded hard shell, ribbed round its sides, a lip of brushed metal. ----
    mesh(new RoundedBoxGeometry(W, HB, D, 5, 0.1), shell).position.y = -HB / 2;
    // Ribs: raised bands round the shell (front, back and ends), the moulded look of a hard case.
    for (const y of [-HB * 0.32, -HB * 0.62]) {
      mesh(new RoundedBoxGeometry(W + 0.025, 0.045, D + 0.025, 3, 0.02), shellDark).position.y = y;
    }
    // The metal lip along the seam, on both halves.
    const lipGeo = frame(W + 0.04, D + 0.04, 0.085, 0.05);
    mesh(lipGeo, brushed).position.y = -0.05;
    // The seam itself: a thin strip that lights up as the case strains.
    mesh(frame(W + 0.01, D + 0.01, 0.05, 0.012), this.seamMat).position.y = -0.003;
    // Foam inside, egg-crate, with the prize's glow sat in it.
    const foamTop = mesh(new THREE.PlaneGeometry(W - 0.16, D - 0.16), foam);
    foamTop.rotation.x = -Math.PI / 2;
    foamTop.position.y = 0.002;
    // Rubber feet.
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.04, 20), rubber).position.set(
          sx * (W / 2 - 0.18),
          -HB - 0.02,
          sz * (D / 2 - 0.16),
        );

    // ---- Lid: hinged along the back edge. Everything on it hangs off a pivot at the hinge. ----
    this.lid.position.set(0, 0, -D / 2);
    this.root.add(this.lid);
    const lidBody = new THREE.Group();
    lidBody.position.set(0, 0, D / 2);
    this.lid.add(lidBody);
    mesh(new RoundedBoxGeometry(W, HL, D, 5, 0.1), shell, lidBody).position.y = HL / 2;
    mesh(lipGeo, brushed, lidBody).position.y = 0.05;
    mesh(new RoundedBoxGeometry(W + 0.025, 0.04, D + 0.025, 3, 0.018), shellDark, lidBody).position.y =
      HL * 0.55;
    // Inside of the lid: felt.
    const felt = mesh(
      new THREE.PlaneGeometry(W - 0.16, D - 0.16),
      this.own(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(d.color2).multiplyScalar(0.5),
          roughness: 1,
        }),
      ),
      lidBody,
    );
    felt.rotation.x = Math.PI / 2;
    felt.position.y = -0.002;
    // The lid's top: a raised accent panel, two long ridges either side, the badge in the middle.
    mesh(new RoundedBoxGeometry(W * 0.62, 0.05, D * 0.62, 4, 0.022), accent, lidBody).position.y = HL;
    for (const sz of [-1, 1])
      mesh(new RoundedBoxGeometry(W * 0.82, 0.04, 0.07, 3, 0.018), shellDark, lidBody).position.set(
        0,
        HL + 0.005,
        sz * D * 0.4,
      );
    // Badge: a gold-rimmed enamel disc with the case's emblem.
    const badge = new THREE.Group();
    badge.position.set(0, HL + 0.028, 0);
    lidBody.add(badge);
    mesh(new THREE.CylinderGeometry(0.25, 0.26, 0.04, 48), gold, badge);
    const ring = mesh(new THREE.TorusGeometry(0.235, 0.018, 12, 64), gold, badge);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.024;
    const face = mesh(
      new THREE.CircleGeometry(0.215, 48),
      this.own(
        new THREE.MeshPhysicalMaterial({
          map: this.own(emblemTex(d.icon, d.color, d.color2)),
          roughness: 0.2,
          clearcoat: 1,
        }),
      ),
      badge,
    );
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.022;
    // Rivets round the badge and along the lid's lip.
    const rivet = this.own(new THREE.SphereGeometry(0.018, 10, 8));
    const rivets = new THREE.InstancedMesh(rivet, chrome, 40);
    let n = 0;
    const m4 = new THREE.Matrix4();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      m4.makeTranslation(Math.cos(a) * 0.29, HL + 0.03, Math.sin(a) * 0.29);
      rivets.setMatrixAt(n++, m4);
    }
    for (let k = 0; k < 7; k++) {
      const x = -W / 2 + 0.2 + (k / 6) * (W - 0.4);
      for (const z of [-D / 2 - 0.022, D / 2 + 0.022]) {
        m4.makeTranslation(x, 0.05, z);
        rivets.setMatrixAt(n++, m4);
      }
    }
    rivets.count = n;
    rivets.castShadow = true;
    lidBody.add(rivets);

    // ---- Corner guards: chrome caps on all eight corners. ----
    const capGeo = this.own(new RoundedBoxGeometry(0.2, 0.2, 0.2, 4, 0.07));
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const lo = new THREE.Mesh(capGeo, chrome);
        lo.position.set(sx * (W / 2 - 0.05), -HB + 0.06, sz * (D / 2 - 0.05));
        lo.castShadow = true;
        this.root.add(lo);
        const hi = new THREE.Mesh(capGeo, chrome);
        hi.position.set(sx * (W / 2 - 0.05), HL - 0.06, sz * (D / 2 - 0.05) + D / 2);
        hi.castShadow = true;
        this.lid.add(hi);
      }

    // ---- Latches: a plate on the shell, a clasp that flips up off the hook on the lid. ----
    for (const sx of [-1, 1]) {
      const x = sx * W * 0.3;
      const plate = mesh(new RoundedBoxGeometry(0.2, 0.17, 0.04, 3, 0.015), chrome);
      plate.position.set(x, -0.1, D / 2 + 0.02);
      const hook = mesh(new RoundedBoxGeometry(0.14, 0.05, 0.05, 3, 0.015), chrome, lidBody);
      hook.position.set(x, 0.08, D / 2 + 0.03);
      const clasp = new THREE.Group();
      clasp.position.set(x, -0.17, D / 2 + 0.05);
      this.root.add(clasp);
      mesh(new RoundedBoxGeometry(0.15, 0.24, 0.03, 3, 0.012), brushed, clasp).position.y = 0.12;
      mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.17, 12), chrome, clasp).rotation.z = Math.PI / 2;
      // A little red catch on each clasp.
      mesh(
        new RoundedBoxGeometry(0.06, 0.04, 0.02, 2, 0.008),
        this.own(new THREE.MeshStandardMaterial({ color: '#e53935', roughness: 0.35 })),
        clasp,
      ).position.set(0, 0.2, 0.02);
      this.clasps.push(clasp);
    }

    // ---- Hinges along the back. ----
    for (const sx of [-1, 0, 1]) {
      const barrel = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 16), chrome);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(sx * W * 0.32, 0, -D / 2 - 0.02);
    }

    // ---- Carry handle on the front: a padded grip on two chrome mounts. ----
    {
      const grip = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.26, -0.02, 0),
        new THREE.Vector3(-0.22, -0.11, 0.06),
        new THREE.Vector3(0, -0.15, 0.09),
        new THREE.Vector3(0.22, -0.11, 0.06),
        new THREE.Vector3(0.26, -0.02, 0),
      ]);
      const handle = new THREE.Group();
      handle.position.set(0, -0.06, D / 2 + 0.04);
      this.root.add(handle);
      mesh(new THREE.TubeGeometry(grip, 40, 0.032, 14), rubber, handle);
      for (const sx of [-1, 1])
        mesh(new RoundedBoxGeometry(0.08, 0.1, 0.05, 3, 0.02), chrome, handle).position.set(
          sx * 0.26,
          0,
          -0.01,
        );
      trimCase(id, {
        root: this.root,
        lid: lidBody,
        handle,
        grip,
        size: { W, D, HB, HL },
        own: (x) => this.own(x),
        mesh,
      });
    }

    // ---- What's inside: light. A glow in the foam, rays when the lid comes up. ----
    this.innerLight = new THREE.PointLight(glowCol, 0, 4, 1.6);
    this.innerLight.position.set(0, 0.25, 0);
    this.root.add(this.innerLight);
    this.glow = new THREE.Sprite(
      this.own(
        new THREE.SpriteMaterial({
          map: this.own(glowTex()),
          color: glowCol,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    this.glow.position.set(0, 0.35, 0);
    this.glow.renderOrder = 5;
    this.glow.scale.setScalar(0.1);
    this.root.add(this.glow);
    const beamMat = this.own(
      new THREE.MeshBasicMaterial({
        color: glowCol,
        map: this.own(beamTex()),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    const beamGeo = this.own(new THREE.ConeGeometry(0.5, 3, 24, 1, true));
    // Its point at the root, fanning out upwards.
    beamGeo.translate(0, -1.5, 0);
    beamGeo.rotateX(Math.PI);
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(beamGeo, beamMat);
      b.rotation.set((k - 1.5) * 0.12, 0, (k - 1.5) * 0.22);
      b.scale.set(0.6 + k * 0.1, 0, 0.6 + k * 0.1);
      this.beams.push(b);
      this.root.add(b);
    }

    // ---- Stage: soft shadow under it, a key light, a coloured rim from behind. ----
    const ground = new THREE.Mesh(
      this.own(new THREE.PlaneGeometry(8, 8)),
      this.own(new THREE.ShadowMaterial({ opacity: 0.32 })),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -HB - 0.04;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const key = new THREE.DirectionalLight('#fff4e2', 2.6);
    key.position.set(2.2, 4, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -2;
    sc.right = sc.top = 2;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.01;
    const rim = new THREE.DirectionalLight(d.color2, 2.2);
    rim.position.set(-3, 2, -3);
    this.scene.add(key, rim, new THREE.HemisphereLight('#ffffff', '#40384a', 0.6));
    this.scene.add(this.root);

    this.ro = new ResizeObserver(() => this.resize());
    if (still) return;
    this.ro.observe(this.canvas);
    this.raf = requestAnimationFrame(this.frame);
  }

  /** A picture of the case standing closed, seen from the front corner, as a PNG data URL. */
  photo(w: number, h: number): string {
    this.gl.setPixelRatio(1);
    this.gl.setSize(w, h, false);
    this.pose(CASE_TIMES.charge);
    this.root.rotation.set(0, -0.55, 0);
    this.root.position.set(0, 0, 0);
    this.cam.aspect = w / h;
    this.cam.fov = 26;
    this.cam.updateProjectionMatrix();
    this.cam.position.set(2.15, 2.05, 3.55);
    this.cam.lookAt(0, -0.12, 0);
    this.gl.render(this.scene, this.cam);
    return this.canvas.toDataURL('image/png');
  }

  private own<T extends { dispose(): void }>(x: T): T {
    this.owned.push(x);
    return x;
  }

  private resize(): void {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.gl.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  private readonly frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    if (!this.t0) this.t0 = now;
    this.pose((now - this.t0) / 1000);
    this.gl.render(this.scene, this.cam);
  };

  /** Where everything is `t` seconds in. */
  private pose(t: number): void {
    const T = CASE_TIMES;
    const clamp = (x: number) => Math.min(1, Math.max(0, x));
    const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
    const backOut = (x: number) => {
      const u = clamp(x) - 1;
      return 1 + 2.4 * u * u * u + 1.4 * u * u;
    };
    // Drop in from above with a little bounce, turning to show itself off.
    const drop = clamp(t / T.charge);
    const bounce = drop < 1 ? (1 - backOut(drop)) * 1.6 : 0;
    this.root.position.y = bounce;
    // Strain: a rattle that grows until the latches go.
    const strain = clamp((t - T.charge) / (T.latches - T.charge));
    const shaking = t < T.lid ? strain * strain : Math.max(0, 1 - (t - T.lid) * 4);
    const j = (f: number, p: number) => Math.sin(t * f + p) * 0.5 + Math.sin(t * f * 1.7 + p * 3) * 0.5;
    this.root.rotation.set(
      j(61, 1) * 0.05 * shaking,
      -0.5 + (1 - ease(drop)) * 1.2 + Math.sin(t * 0.8) * 0.06 + j(47, 2) * 0.04 * shaking,
      j(73, 4) * 0.06 * shaking,
    );
    this.root.position.x = j(57, 7) * 0.03 * shaking;
    // The light inside leaks out of the seam, then pours out when the lid comes up.
    this.seamMat.emissiveIntensity = strain * strain * 4 + (t > T.latches ? 2 : 0);
    // Latches: one, then the other, snapping up.
    this.clasps.forEach((c, i) => {
      const at = T.latches + i * 0.1;
      c.rotation.x = -backOut((t - at) / 0.14) * 2.3;
      if (t >= at && !this.clicked[i]) {
        this.clicked[i] = true;
        this.on.click?.(i);
      }
    });
    // The lid: a jolt as it unlocks, then it swings up with a little overshoot.
    const lidK = (t - T.lid) / 0.42;
    this.lid.rotation.x = lidK <= 0 ? -strain * 0.025 : -backOut(lidK) * 1.95;
    const burst = clamp(lidK);
    this.innerLight.intensity = strain * 0.6 + burst * 14;
    const mat = this.glow.material as THREE.SpriteMaterial;
    mat.opacity = Math.min(1, strain * 0.25 + burst * 1.2);
    this.glow.scale.setScalar(0.3 + burst * 3.6 + Math.sin(t * 9) * 0.08 * burst);
    for (const [k, b] of this.beams.entries()) {
      const s = 0.6 + k * 0.1;
      b.scale.set(s, ease(burst * 1.4 - k * 0.08), s);
      (b.material as THREE.MeshBasicMaterial).opacity = burst * 0.85;
      b.rotation.y = t * 0.6 + k;
    }
    // Camera: a slow push in, then a lean in as it opens.
    const push = ease(t / T.open);
    const dist = 4.3 - push * 0.6 + burst * 0.45;
    this.cam.position.set(dist * 0.5, 1.75 - push * 0.25 + burst * 0.2, dist * 0.86);
    this.cam.lookAt(0, -0.2 + burst * 0.32, 0);
    if (t >= T.open && !this.opened) {
      this.opened = true;
      this.on.open?.();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.owned.forEach((o) => o.dispose());
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}

/** A flat rounded-rectangle ring (the seam's metal lip), lying in x/z, `h` tall. */
function frame(w: number, d: number, h: number, thick: number): THREE.BufferGeometry {
  const rr = (s: THREE.Shape | THREE.Path, hw: number, hd: number, r: number) => {
    s.moveTo(-hw + r, -hd);
    s.lineTo(hw - r, -hd);
    s.quadraticCurveTo(hw, -hd, hw, -hd + r);
    s.lineTo(hw, hd - r);
    s.quadraticCurveTo(hw, hd, hw - r, hd);
    s.lineTo(-hw + r, hd);
    s.quadraticCurveTo(-hw, hd, -hw, hd - r);
    s.lineTo(-hw, -hd + r);
    s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  };
  const outer = new THREE.Shape();
  rr(outer, w / 2, d / 2, 0.12);
  const hole = new THREE.Path();
  rr(hole, w / 2 - thick, d / 2 - thick, 0.1);
  outer.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: h,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, h / 2, 0);
  return geo;
}

function canvasTex(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
  srgb = true,
): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Fine streaks, like brushed aluminium. */
function brushTex(): THREE.Texture {
  const tex = canvasTex(256, 64, (g) => {
    g.fillStyle = '#d8dce2';
    g.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 260; i++) {
      const v = 200 + Math.floor(Math.random() * 55);
      g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
      g.fillRect(0, Math.random() * 64, 256, 0.6 + Math.random());
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/** Egg-crate foam: rows of soft bumps. */
function foamTex(): THREE.Texture {
  return canvasTex(256, 168, (g) => {
    g.fillStyle = '#121218';
    g.fillRect(0, 0, 256, 168);
    for (let y = 0; y < 168; y += 16)
      for (let x = (y / 16) % 2 ? 8 : 0; x < 256; x += 16) {
        const r = g.createRadialGradient(x - 2, y - 2, 1, x, y, 8);
        r.addColorStop(0, '#3a3b48');
        r.addColorStop(1, 'rgba(18,18,24,0)');
        g.fillStyle = r;
        g.fillRect(x - 8, y - 8, 16, 16);
      }
  });
}

/** The badge's face: the case's emblem on an enamel gradient. */
function emblemTex(icon: string, c1: string, c2: string): THREE.Texture {
  return canvasTex(256, 256, (g) => {
    const grad = g.createRadialGradient(100, 90, 10, 128, 128, 128);
    grad.addColorStop(0, c2);
    grad.addColorStop(1, c1);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    g.font = '150px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 128, 140);
    // A highlight across the enamel.
    const shine = g.createLinearGradient(0, 0, 256, 256);
    shine.addColorStop(0, 'rgba(255,255,255,0.35)');
    shine.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.fillStyle = shine;
    g.fillRect(0, 0, 256, 256);
  });
}

function glowTex(): THREE.Texture {
  return canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.6)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

/** A ray of light: bright at its root, fading out along it. */
function beamTex(): THREE.Texture {
  return canvasTex(8, 128, (g) => {
    const r = g.createLinearGradient(0, 0, 0, 128);
    r.addColorStop(0, 'rgba(255,255,255,0)');
    r.addColorStop(1, 'rgba(255,255,255,0.9)');
    g.fillStyle = r;
    g.fillRect(0, 0, 8, 128);
  });
}

const stills = new Map<CaseId, string>();
let line: Promise<unknown> = Promise.resolve();

/** The case's picture if it has been taken. */
export function caseStillNow(id: CaseId): string | undefined {
  return stills.get(id);
}

/**
 * The case's picture for the menus (taken once, one case at a time, then kept): the same model
 * the opening uses, standing closed.
 */
export function caseStill(id: CaseId): Promise<string> {
  const have = stills.get(id);
  if (have) return Promise.resolve(have);
  const next = line.then(
    () =>
      new Promise<string>((done, fail) =>
        requestAnimationFrame(() => {
          const ready = stills.get(id);
          if (ready) return done(ready);
          try {
            const stage = new CaseStage(id, {}, true);
            const url = stage.photo(480, 380);
            stage.dispose();
            stills.set(id, url);
            done(url);
          } catch (e) {
            fail(e);
          }
        }),
      ),
  );
  line = next.catch(() => undefined);
  return next;
}
