import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DEFAULT_LOADOUT, type Cosmetic, type Loadout } from '@ppp/shared';
import { BallView, buildHat, buildPutter } from '../rendering/BallView';

/**
 * Pictures of balls, putters and hats for the menus, taken from the models the game itself uses.
 * One is taken per frame while someone waits for them, then kept. The little studio closes again
 * once the queue is empty.
 */

const SIZE = 192;
const taken = new Map<string, HTMLCanvasElement>();
const waiting = new Map<string, { item: Cosmetic; done: ((pic: HTMLCanvasElement) => void)[] }>();
let studio: Studio | null = null;
let raf = 0;

const wanted = (c: Cosmetic): boolean =>
  (c.slot === 'ball' || c.slot === 'putter' || c.slot === 'hat') && !c.id.endsWith('.none');

/** The picture if it has been taken already. */
export const photoNow = (id: string): HTMLCanvasElement | undefined => taken.get(id);

/** Call `done` with the item's picture, now or a few frames on. False: this kind has none. */
export function photo(item: Cosmetic, done: (pic: HTMLCanvasElement) => void): boolean {
  if (!wanted(item)) return false;
  const have = taken.get(item.id);
  if (have) {
    done(have);
    return true;
  }
  const line = waiting.get(item.id);
  if (line) line.done.push(done);
  else waiting.set(item.id, { item, done: [done] });
  raf ||= requestAnimationFrame(next);
  return true;
}

function next(): void {
  raf = 0;
  const [first] = waiting.values();
  if (!first) {
    studio?.close();
    studio = null;
    return;
  }
  waiting.delete(first.item.id);
  try {
    studio ??= new Studio();
    const pic = studio.take(first.item);
    taken.set(first.item.id, pic);
    for (const done of first.done) done(pic);
  } catch {
    // No graphics to spare: the drawn swatch stays.
    waiting.clear();
  }
  raf = requestAnimationFrame(next);
}

class Studio {
  private readonly gl = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  private readonly scene = new THREE.Scene();
  private readonly room: THREE.WebGLRenderTarget;
  private last: BallView | null = null;

  constructor() {
    this.gl.setSize(SIZE, SIZE, false);
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 0.92;
    const set = new RoomEnvironment();
    const maker = new THREE.PMREMGenerator(this.gl);
    this.room = maker.fromScene(set);
    maker.dispose();
    set.dispose();
    this.scene.environment = this.room.texture;
    this.scene.environmentIntensity = 0.4;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9c8fd0, 0.95));
    const key = new THREE.DirectionalLight(0xfff2dc, 2.3);
    key.position.set(-1.6, 2.4, 2.2);
    this.scene.add(key);
  }

  take(item: Cosmetic): HTMLCanvasElement {
    const holder = new THREE.Group();
    this.scene.add(holder);
    let ball: BallView | null = null;
    // From the front, a little from above. Auras are left out: they would fill the tile.
    const from = new THREE.Vector3(0.45, 0.42, 1);
    if (item.slot === 'ball') {
      ball = new BallView('photo', { ...DEFAULT_LOADOUT, hat: 'hat.none', ball: item.id } as Loadout, false);
      ball.pose();
      holder.add(ball.root);
      from.set(0, 0.12, 1);
    } else if (item.slot === 'hat') {
      const hat = buildHat(item.id);
      holder.add(hat);
    } else {
      const putter = buildPutter(item.id);
      putter.rotation.set(0, 0.5, 0);
      holder.add(putter);
      from.set(0.2, 0.25, 1);
    }
    holder.updateMatrixWorld(true);
    const { mid, half } =
      item.slot === 'ball' ? { mid: new THREE.Vector3(), half: 0.16 * 1.04 } : frame(holder, item.slot, from);
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 20);
    cam.position.copy(mid).addScaledVector(from.normalize(), 5);
    if (item.slot === 'putter') cam.up.set(0.55, 1, 0).normalize();
    cam.lookAt(mid);
    this.gl.render(this.scene, cam);
    const pic = document.createElement('canvas');
    pic.width = pic.height = SIZE;
    const ctx = pic.getContext('2d')!;
    ctx.drawImage(this.gl.domElement, 0, 0);
    if (item.slot === 'putter') {
      // The shaft runs out of the picture: let it fade.
      const fade = ctx.createLinearGradient(SIZE * 0.3, SIZE * 0.3, SIZE * 0.08, SIZE * 0.04);
      fade.addColorStop(0, '#000');
      fade.addColorStop(1, 'transparent');
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, SIZE, SIZE);
    }
    this.scene.remove(holder);
    // One ball stays until the next is done: with none left, its shaders would be built anew each time.
    if (ball) {
      this.last?.dispose();
      this.last = ball;
    }
    return pic;
  }

  close(): void {
    this.last?.dispose();
    this.room.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}

/** Where to look and how wide, so the thing just fits. Of a putter only the head and some shaft. */
function frame(
  what: THREE.Object3D,
  slot: string,
  from: THREE.Vector3,
): { mid: THREE.Vector3; half: number } {
  const box = new THREE.Box3().setFromObject(what, true);
  if (slot === 'putter') box.max.y = Math.min(box.max.y, box.min.y + 0.34);
  const mid = box.getCenter(new THREE.Vector3());
  const cam = new THREE.Object3D();
  cam.position.copy(from);
  if (slot === 'putter') cam.up.set(0.55, 1, 0).normalize();
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const x = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0),
    y = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  let half = 0;
  const p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(
      mid,
    );
    half = Math.max(half, Math.abs(p.dot(x)), Math.abs(p.dot(y)));
  }
  return { mid, half: half * (slot === 'hat' ? 0.92 : 1.02) };
}
