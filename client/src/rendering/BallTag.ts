import * as THREE from 'three';
import { PHYSICS } from '@ppp/shared';
import { isOver, upward } from './flip';

/**
 * In-world HUD beside your own ball: a small tag with the shot number (the power while you
 * charge) and a dot per stroke, plus an arrow on the green showing which way the wind pushes.
 * Power itself is carried by the aim arrow.
 */

const R = PHYSICS.ballRadius;
const MAX_PIPS = 16;
const UP = new THREE.Vector3(0, 1, 0);

export interface TagState {
  ball: THREE.Vector3;
  /** 0..1 while a shot is being charged, else null. */
  power: number | null;
  strokes: number;
  limit: number;
  par: number;
  wind: readonly [number, number];
}

export class BallTag {
  readonly root = new THREE.Group();
  private readonly windMark: THREE.Mesh;
  private readonly tag: THREE.Sprite;
  private readonly tagCanvas = document.createElement('canvas');
  private readonly tagTex: THREE.CanvasTexture;
  private tagKey = '';

  constructor() {
    const chevron = new THREE.Shape();
    chevron.moveTo(0.13, 0);
    chevron.lineTo(-0.05, 0.1);
    chevron.lineTo(-0.01, 0);
    chevron.lineTo(-0.05, -0.1);
    chevron.closePath();
    const geo = new THREE.ShapeGeometry(chevron);
    geo.rotateX(-Math.PI / 2);
    this.windMark = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: '#7fdcff',
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        side: THREE.DoubleSide,
      }),
    );
    this.windMark.renderOrder = 7;

    this.tagCanvas.width = 300;
    this.tagCanvas.height = 164;
    this.tagTex = new THREE.CanvasTexture(this.tagCanvas);
    this.tagTex.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.tagTex,
        transparent: true,
        depthTest: false,
        toneMapped: false,
        fog: false,
      }),
    );
    this.tag.scale.set(0.6, 0.328, 1);
    this.tag.renderOrder = 12;
    this.root.add(this.windMark, this.tag);
    this.root.visible = false;
  }

  hide(): void {
    this.root.visible = false;
  }

  update(s: TagState, camera: THREE.Camera): void {
    this.root.visible = true;
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(1, 0, 0);
    fwd.normalize();
    this.root.position.copy(s.ball).setY(s.ball.y - R + 0.012);
    // Zoomed out or in the overview: grow so it stays readable.
    this.root.scale.setScalar(THREE.MathUtils.clamp(camera.position.distanceTo(s.ball) / 4.6, 1, 2.4));

    // (Turned over again on an Upside Down hole, so it can be read.)
    this.tagTex.repeat.y = upward();
    this.tagTex.offset.y = isOver() ? 1 : 0;

    const [wx, wz] = s.wind;
    this.windMark.visible = wx !== 0 || wz !== 0;
    if (this.windMark.visible) {
      const a = Math.atan2(wz, wx);
      this.windMark.position.set(Math.cos(a) * 0.46, 0, Math.sin(a) * 0.46);
      this.windMark.quaternion.setFromAxisAngle(UP, -a);
    }

    this.write(s.power !== null ? `${Math.round(s.power * 100)}%` : `Shot ${s.strokes + 1}`, s);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    this.tag.position.set(0, 0.12, 0).addScaledVector(right, 0.72);
  }

  private write(text: string, s: TagState): void {
    const n = Math.min(MAX_PIPS, Math.max(0, s.limit));
    const key = `${text}|${s.strokes}|${n}|${s.par}`;
    if (key === this.tagKey) return;
    this.tagKey = key;
    const c = this.tagCanvas.getContext('2d')!;
    const { width: w, height: h } = this.tagCanvas;
    c.clearRect(0, 0, w, h);
    c.font = "58px 'Lilita One', 'Baloo 2', sans-serif";
    const pw = Math.min(w - 10, c.measureText(text).width + 46);
    c.beginPath();
    c.roundRect((w - pw) / 2, 6, pw, 84, 42);
    c.fillStyle = '#fff8ea';
    c.fill();
    c.lineWidth = 7;
    c.strokeStyle = '#2a1f5c';
    c.stroke();
    c.fillStyle = '#2a1f5c';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, w / 2, 51);

    this.tagTex.needsUpdate = true;
    if (!n) return;
    // A dot per stroke: filled = taken, green ring = par.
    const gap = Math.min(34, (w - 26) / Math.max(1, n));
    const r = Math.min(11, gap * 0.34);
    const x0 = w / 2 - (gap * (n - 1)) / 2;
    c.beginPath();
    c.roundRect(x0 - 18, 106, gap * (n - 1) + 36, 40, 20);
    c.fillStyle = 'rgba(42,31,92,0.85)';
    c.fill();
    for (let i = 0; i < n; i++) {
      c.beginPath();
      c.arc(x0 + i * gap, 126, r, 0, Math.PI * 2);
      c.fillStyle = i < s.strokes ? '#ff5fa2' : '#fff4dc';
      c.fill();
      if (i === s.par - 1) {
        c.beginPath();
        c.arc(x0 + i * gap, 126, r + 4.5, 0, Math.PI * 2);
        c.lineWidth = 5;
        c.strokeStyle = '#8df27a';
        c.stroke();
      }
    }
    this.tagTex.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.windMark.geometry.dispose();
    (this.windMark.material as THREE.Material).dispose();
    this.tag.material.dispose();
    this.tagTex.dispose();
  }
}
