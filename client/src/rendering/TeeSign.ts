import * as THREE from 'three';
import { propModel } from './props';
import { dress } from './surfaces';

/** The wooden sign beside the tee: hole number, name, par, strokes, and the hole's tip note. */

export interface SignInfo {
  /** Big badge: the hole number, or an icon. */
  badge: string;
  name: string;
  /** Small line under the name (world, sector...). */
  meta: string;
  par: number;
  strokes: number;
  tip: string | null;
  /** Planet Hopper omen, when the hole carries one. */
  warn: string | null;
  /** [label, value] for the two tiles, instead of par and strokes. */
  tiles?: [[string, string], [string, string]];
}

export interface SignSpot {
  x: number;
  z: number;
  /** Rotation about Y so the board faces the tee camera. */
  yaw: number;
  /** -1 left of the tee shot, 1 right of it. */
  side: -1 | 1;
}

const W = 2.0;
const H = 1.3;
/** The whole sign is built at W x H and shown a little smaller. */
const SCALE = 0.85;

/**
 * A clear patch beside the tee, in view of the starting camera (left side first), or null.
 * `blocked(x, z, margin)` is true within `margin` of the course.
 */
export function signSpot(
  tee: readonly [number, number, number],
  ahead: readonly [number, number, number],
  blocked: (x: number, z: number, margin: number) => boolean,
  props: readonly { pos: readonly number[] }[] = [],
  /** Half the width to keep clear, which side to try first, and how far ahead of the tee. */
  { half = (W * SCALE) / 2, first = -1 as -1 | 1, ahead: alongs = [1.9, 1.2, 2.7, 0.5, -0.2] } = {},
): SignSpot | null {
  const len = Math.hypot(ahead[0] - tee[0], ahead[2] - tee[2]) || 1;
  const fx = (ahead[0] - tee[0]) / len,
    fz = (ahead[2] - tee[2]) / len;
  const rx = -fz,
    rz = fx;
  const camX = tee[0] - fx * 4.1,
    camZ = tee[2] - fz * 4.1;
  for (const out of [1.6, 2, 2.4, 2.8, 3.3, 3.9])
    for (const along of alongs)
      for (const side of [first, -first as -1 | 1]) {
        const x = tee[0] + fx * along + rx * out * side,
          z = tee[2] + fz * along + rz * out * side;
        const yaw = Math.atan2(camX - x, camZ - z);
        // Its own width, edge to edge.
        const ex = Math.cos(yaw),
          ez = -Math.sin(yaw);
        const clear = [-1, -0.5, 0, 0.5, 1].every(
          (k) => !blocked(x + ex * k * half, z + ez * k * half, 0.15),
        );
        if (!clear) continue;
        if (props.some((p) => Math.hypot(p.pos[0] - x, p.pos[2] - z) < 1.1)) continue;
        return { x, z, yaw, side };
      }
  return null;
}

function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const DISPLAY = "'Lilita One', 'Baloo 2', sans-serif";

export class TeeSign {
  readonly root = new THREE.Group();
  private readonly face = document.createElement('canvas');
  private readonly note = document.createElement('canvas');
  private readonly faceTex: THREE.CanvasTexture;
  private readonly noteTex: THREE.CanvasTexture;
  private readonly noteMesh: THREE.Mesh;
  private readonly owned: { dispose(): void }[] = [];
  private key = '';

  constructor(spot: SignSpot, teeY: number, groundY: number) {
    this.root.position.set(spot.x, teeY, spot.z);
    this.root.rotation.y = spot.yaw;
    this.root.scale.setScalar(SCALE);
    const carved = propModel('sign');
    const panel = new THREE.Group();
    panel.position.y = 1.32;
    panel.rotation.x = -0.14;
    for (const p of carved ?? []) {
      const mesh = new THREE.Mesh(p.geo, p.mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    if (!carved) this.plainWood(panel, teeY, groundY);

    this.face.width = 768;
    this.face.height = 500;
    this.faceTex = this.texture(this.face);
    const front = this.plane(W, H, this.faceTex);
    front.position.z = 0.047;
    panel.add(front);

    this.note.width = 768;
    this.note.height = 220;
    this.noteTex = this.texture(this.note);
    this.noteMesh = this.plane(1.9, 1.9 * (220 / 768), this.noteTex);
    this.noteMesh.position.set(0.04, 0.38, 0.12);
    this.noteMesh.rotation.z = -0.025;
    this.noteMesh.visible = false;
    this.root.add(panel, this.noteMesh);
  }

  /** Boards and posts made here, for when the carved one isn't loaded. */
  private plainWood(panel: THREE.Group, teeY: number, groundY: number): void {
    const wood = dress(new THREE.MeshStandardMaterial({ color: '#b5763f', roughness: 0.85 }), 'wood');
    this.owned.push(wood);
    const bottom = (Math.max(groundY - 0.5, teeY - 1.4) - teeY) / SCALE;
    const top = 2.05;
    const postGeo = new THREE.CylinderGeometry(0.07, 0.08, top - bottom, 10);
    this.owned.push(postGeo);
    for (const x of [-W / 2 - 0.02, W / 2 + 0.02]) {
      const post = new THREE.Mesh(postGeo, wood);
      post.position.set(x, (top + bottom) / 2, -0.04);
      post.castShadow = true;
      this.root.add(post);
    }

    const boardGeo = new THREE.BoxGeometry(W + 0.12, H + 0.1, 0.09);
    const roofGeo = new THREE.BoxGeometry(W + 0.42, 0.09, 0.24);
    this.owned.push(boardGeo, roofGeo);
    const board = new THREE.Mesh(boardGeo, wood);
    board.castShadow = true;
    const roof = new THREE.Mesh(roofGeo, wood);
    roof.position.y = H / 2 + 0.1;
    roof.castShadow = true;
    panel.add(board, roof);
  }

  private texture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    this.owned.push(t);
    return t;
  }

  /** Lit like the scenery, with a little self-light so the lettering reads in shade. */
  private plane(w: number, h: number, map: THREE.CanvasTexture): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshStandardMaterial({
      map,
      emissive: '#ffffff',
      emissiveMap: map,
      emissiveIntensity: 0.28,
      color: '#b8b0a4',
      roughness: 1,
      transparent: true,
      alphaTest: 0.05,
    });
    this.owned.push(geo, mat);
    return new THREE.Mesh(geo, mat);
  }

  set(info: SignInfo): void {
    const key = JSON.stringify(info);
    if (key === this.key) return;
    this.key = key;
    this.drawFace(info);
    this.drawNote(info.warn ?? info.tip, !!info.warn);
  }

  private drawFace(info: SignInfo): void {
    const c = this.face.getContext('2d')!;
    const { width: w, height: h } = this.face;
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#f6e3bd';
    c.beginPath();
    c.roundRect(10, 10, w - 20, h - 20, 30);
    c.fill();
    c.lineWidth = 10;
    c.strokeStyle = '#6b4423';
    c.stroke();

    // Number badge
    c.fillStyle = '#2f7d4a';
    c.beginPath();
    c.arc(110, 112, 70, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff8ea';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `82px ${DISPLAY}`;
    c.fillText(info.badge, 110, 117);

    // Name (shrinks to fit) and the line under it
    c.textAlign = 'left';
    c.fillStyle = '#3b2410';
    let size = 82;
    do c.font = `${size}px ${DISPLAY}`;
    while (c.measureText(info.name).width > w - 240 && (size -= 4) > 40);
    c.fillText(info.name, 205, 96);
    c.font = `38px ${DISPLAY}`;
    c.fillStyle = '#8a6136';
    c.fillText(info.meta, 207, 160, w - 240);

    c.fillStyle = '#6b4423';
    c.fillRect(48, 214, w - 96, 6);

    // Par and the flip-tile stroke counter
    c.textAlign = 'center';
    c.font = `46px ${DISPLAY}`;
    c.fillStyle = '#8a6136';
    const [left, right] = info.tiles ?? [
      ['PAR', String(info.par)],
      ['STROKES', String(info.strokes)],
    ];
    c.fillText(left[0], 210, 276);
    c.fillText(right[0], 550, 276);
    this.tile(c, 210, left[1], '#fff8ea', '#3b2410');
    this.tile(c, 550, right[1], '#2a1f5c', '#fff8ea');
    this.faceTex.needsUpdate = true;
  }

  private tile(c: CanvasRenderingContext2D, x: number, text: string, bg: string, fg: string): void {
    c.fillStyle = bg;
    c.beginPath();
    c.roundRect(x - 82, 312, 164, 150, 18);
    c.fill();
    c.fillStyle = fg;
    let size = 124;
    do c.font = `${size}px ${DISPLAY}`;
    while (c.measureText(text).width > 144 && (size -= 4) > 48);
    c.fillText(text, x, 394);
    c.fillStyle = 'rgba(0,0,0,0.22)';
    c.fillRect(x - 82, 385, 164, 4);
  }

  private drawNote(text: string | null, warn: boolean): void {
    this.noteMesh.visible = !!text;
    if (!text) return;
    const c = this.note.getContext('2d')!;
    const { width: w, height: h } = this.note;
    c.clearRect(0, 0, w, h);
    let size = 46;
    let lines: string[];
    do {
      c.font = `700 ${size}px 'Baloo 2', sans-serif`;
      lines = wrap(c, text, w - 90);
    } while (lines.length > 3 && (size -= 3) > 26);
    const lh = size * 1.14;
    const boxH = Math.min(h - 16, lines.length * lh + 44);
    c.fillStyle = warn ? '#ffe0e8' : '#fffdf4';
    c.fillRect(14, 14, w - 28, boxH);
    // Drawing pin
    c.fillStyle = '#e5484d';
    c.beginPath();
    c.arc(w / 2, 20, 14, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#3b2a4d';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    lines.forEach((l, i) => c.fillText(l, w / 2, 14 + 26 + lh * (i + 0.5)));
    this.noteTex.needsUpdate = true;
    // Hang the note just under the board.
    this.noteMesh.position.y = 0.57 - (1.9 * (h / w)) / 2;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const o of this.owned) o.dispose();
  }
}
