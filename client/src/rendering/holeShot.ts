import * as THREE from 'three';
import { COURSES, hashString, stageHole, type StageSpec } from '@ppp/shared';
import { buildDiorama, type Diorama } from './diorama/Diorama';
import type { Renderer } from './Renderer';
import { stageMap } from '../ui/holeMap';

/**
 * Pictures of Planet Hopper holes for the route cards (v1.19): a miniature diorama of each hole
 * (see diorama/), photographed like a model on a studio table.
 *
 * A shot is drawn straight onto the game's own canvas in a corner and copied off it at the start
 * of a frame, before that frame is drawn over it, so it never shows on screen and needs no second
 * WebGL context. One shot per frame, so opening a fork costs a few short frames, not one long one.
 */

interface Job {
  key: string;
  seed: number;
  index: number;
  spec: StageSpec;
  out: HTMLCanvasElement[];
  /** The model, once built (a frame before it is photographed). */
  built?: Diorama;
}

const W = 330,
  H = 136;
const done = new Map<string, HTMLCanvasElement>();
const queue: Job[] = [];

/** A canvas that fills in with the hole's picture (straight away if it was taken before). */
export function holeShot(seed: number, index: number, spec: StageSpec): HTMLCanvasElement {
  const key = JSON.stringify([seed, index, spec]);
  const c = document.createElement('canvas');
  c.className = 'rc-shot';
  c.width = W * 2;
  c.height = H * 2;
  const have = done.get(key);
  if (have) {
    c.getContext('2d')?.drawImage(have, 0, 0);
    c.classList.add('ready');
    return c;
  }
  const job = queue.find((j) => j.key === key);
  if (job) job.out.push(c);
  else queue.push({ key, seed, index, spec, out: [c] });
  return c;
}

/**
 * Work on the next waiting shot, if any. Call at the start of a frame, before it is drawn. Each
 * shot takes two frames, building the model in one and photographing it in the next, so neither
 * holds a frame up for long.
 */
export function runHoleShots(r: Renderer): void {
  const job = queue[0];
  if (!job) return;
  // Cards the player has already left don't need their picture.
  if (!job.out.some((c) => c.isConnected)) {
    queue.shift();
    job.built?.dispose();
    return;
  }
  let shot: HTMLCanvasElement | null = null;
  try {
    if (!job.built) {
      job.built = build(r, job);
      return;
    }
    queue.shift();
    shot = take(r, job.built, job.spec.wrong === 'upside');
  } catch (e) {
    queue.shift();
    job.built?.dispose();
    console.warn('[holeShot] could not picture a hole', e);
  }
  // If the picture can't be taken, the card gets a drawn map of the hole instead.
  if (!shot) {
    const map = stageMap(job.seed, job.index, job.spec, W, H);
    for (const c of job.out) {
      c.getContext('2d')?.drawImage(map, 0, 0, c.width, c.height);
      c.classList.add('ready', 'map');
    }
    return;
  }
  if (done.size > 24) done.delete(done.keys().next().value!);
  done.set(job.key, shot);
  for (const c of job.out) {
    c.getContext('2d')?.drawImage(shot, 0, 0, c.width, c.height);
    c.classList.add('ready');
  }
}

function build(r: Renderer, job: Job): Diorama {
  const hole = stageHole(job.seed, job.index, job.spec);
  const theme = hole.theme ?? COURSES[0].theme;
  return buildDiorama(hole, theme.decorKit, hashString(job.key), r.scene.environment);
}

/** Photograph a built diorama (and dispose of it). */
function take(r: Renderer, d: Diorama, over = false): HTMLCanvasElement {
  const gl = r.gl;

  // Seen from the front, a little above, through a long lens, like a product photo of a model;
  // moved in until the hole itself just fits the card. The island around it runs off the edges.
  const cam = new THREE.PerspectiveCamera(22, W / H, 0.5, 300);
  const yaw = THREE.MathUtils.degToRad(8),
    tilt = THREE.MathUtils.degToRad(31);
  const aim = d.focus.clone();
  const corners = d.outline;
  const place = (dist: number) => {
    cam.position.set(
      aim.x + Math.sin(yaw) * Math.cos(tilt) * dist,
      aim.y + Math.sin(tilt) * dist,
      aim.z + Math.cos(yaw) * Math.cos(tilt) * dist,
    );
    cam.lookAt(aim);
    cam.updateMatrixWorld();
  };
  const v = new THREE.Vector3();
  const fit = () => {
    let lo = 5,
      hi = 120;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      place(mid);
      const ok = corners.every(
        (c) => (v.copy(c).project(cam), Math.abs(v.x) < 0.9 && v.y < 0.88 && v.y > -0.82),
      );
      if (ok) hi = mid;
      else lo = mid;
    }
    place(hi);
  };
  fit();
  // Centre the model on screen (its corners project unevenly from an angle), then fit again.
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const c of corners) {
    v.copy(c).project(cam);
    x0 = Math.min(x0, v.x);
    x1 = Math.max(x1, v.x);
    y0 = Math.min(y0, v.y);
    y1 = Math.max(y1, v.y);
  }
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.position.distanceTo(aim);
  aim
    .addScaledVector(right, ((x0 + x1) / 2) * halfH * cam.aspect)
    .addScaledVector(up, ((y0 + y1) / 2) * halfH);
  fit();

  // Drawn as big as the canvas allows (up to 3× the card) and shrunk, for fine detail.
  const px = gl.getPixelRatio();
  const size = gl.getDrawingBufferSize(new THREE.Vector2());
  const ss = Math.min(3, size.x / W, size.y / H);
  const pw = Math.floor(W * ss),
    ph = Math.floor(H * ss);
  const prevViewport = gl.getViewport(new THREE.Vector4());
  const prevScissor = gl.getScissor(new THREE.Vector4());
  const prevScissorTest = gl.getScissorTest();
  const prevTarget = gl.getRenderTarget();
  const prevShadow = gl.shadowMap.enabled;
  const prevExposure = gl.toneMappingExposure;
  gl.setRenderTarget(null);
  gl.shadowMap.enabled = true;
  gl.shadowMap.needsUpdate = true;
  gl.toneMappingExposure = 1.05;
  gl.setViewport(0, 0, pw / px, ph / px);
  gl.setScissor(0, 0, pw / px, ph / px);
  gl.setScissorTest(true);
  gl.render(d.scene, cam);
  const sharp = document.createElement('canvas');
  sharp.width = W * 2;
  sharp.height = H * 2;
  const g = sharp.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  if (over) {
    // Upside Down: so is its picture.
    g.translate(sharp.width, sharp.height);
    g.rotate(Math.PI);
  }
  g.drawImage(gl.domElement, 0, size.y - ph, pw, ph, 0, 0, sharp.width, sharp.height);
  gl.setScissorTest(prevScissorTest);
  gl.setScissor(prevScissor);
  gl.setViewport(prevViewport);
  gl.setRenderTarget(prevTarget);
  gl.shadowMap.enabled = prevShadow;
  gl.shadowMap.needsUpdate = true;
  gl.toneMappingExposure = prevExposure;
  d.dispose();
  return tiltShift(sharp);
}

/**
 * A toy-like finish: a touch more colour, and the top and bottom of the picture softly out of
 * focus, the way a close-up photo of a model looks.
 */
function tiltShift(sharp: HTMLCanvasElement): HTMLCanvasElement {
  const w = sharp.width,
    h = sharp.height;
  const shot = document.createElement('canvas');
  shot.width = w;
  shot.height = h;
  const g = shot.getContext('2d')!;
  g.filter = 'saturate(1.2) contrast(1.05)';
  g.drawImage(sharp, 0, 0);
  const soft = document.createElement('canvas');
  soft.width = w;
  soft.height = h;
  const sg = soft.getContext('2d')!;
  sg.filter = 'blur(7px) saturate(1.2) contrast(1.05)';
  sg.drawImage(sharp, 0, 0);
  sg.filter = 'none';
  sg.globalCompositeOperation = 'destination-in';
  const band = sg.createLinearGradient(0, 0, 0, h);
  band.addColorStop(0, 'rgba(0,0,0,1)');
  band.addColorStop(0.32, 'rgba(0,0,0,0)');
  band.addColorStop(0.7, 'rgba(0,0,0,0)');
  band.addColorStop(1, 'rgba(0,0,0,1)');
  sg.fillStyle = band;
  sg.fillRect(0, 0, w, h);
  // The sharp copy fades out where the soft one takes over.
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = band;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(soft, 0, 0);
  return shot;
}
