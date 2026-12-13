/**
 * The course flag's look, shared by the flags on the holes and the one on the main menu:
 * a banded fibreglass stick and a red cloth with a sewn sleeve, white piping and a roundel.
 */
import * as THREE from 'three';

export const FLAG_W = 0.74;
export const FLAG_H = 0.46;

export function paintFlagPole(c: CanvasRenderingContext2D, sz: number): void {
  for (let i = 0; i < 8; i++) {
    c.fillStyle = i % 2 ? '#fbfbf6' : '#e2262b';
    c.fillRect(0, (i * sz) / 8, sz, sz / 8);
  }
}

/** Paint the cloth into the middle band of a square canvas. `num` null draws a gold star. */
export function paintFlagCloth(c: CanvasRenderingContext2D, sz: number, num: string | null): void {
  const h = sz * (FLAG_H / FLAG_W);
  const y0 = (sz - h) / 2;
  // Red cloth, a little lighter at the fly end, with a woven grain.
  const g = c.createLinearGradient(0, 0, sz, 0);
  g.addColorStop(0, '#c9141c');
  g.addColorStop(1, '#ff3b3b');
  c.fillStyle = '#c9141c';
  c.fillRect(0, 0, sz, sz);
  c.fillStyle = g;
  c.fillRect(0, y0, sz, h);
  c.globalAlpha = 0.07;
  c.fillStyle = '#000';
  for (let i = 0; i < sz; i += 3) c.fillRect(i, y0, 1, h);
  for (let j = 0; j < h; j += 3) c.fillRect(0, y0 + j, sz, 1);
  c.globalAlpha = 1;
  // The sleeve, and white piping along the other three edges.
  c.fillStyle = '#f6f1e6';
  c.fillRect(0, y0, sz * 0.07, h);
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.fillRect(sz * 0.07, y0, 2, h);
  c.strokeStyle = '#fff6e8';
  c.lineWidth = 5;
  c.strokeRect(sz * 0.07 + 6, y0 + 6, sz * 0.93 - 12, h - 12);
  // A white roundel with the hole's number (or a gold star), readable from the tee.
  const cx = sz * 0.56,
    cy = sz / 2,
    r = h * 0.34;
  c.fillStyle = '#fffaf0';
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fill();
  if (num) {
    c.font = `${Math.round(r * (num.length > 1 ? 1.3 : 1.55))}px 'Lilita One', 'Baloo 2', sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 6;
    c.strokeStyle = '#7a0a0e';
    c.fillStyle = '#d4161d';
    c.strokeText(num, cx, cy + r * 0.06);
    c.fillText(num, cx, cy + r * 0.06);
  } else {
    c.fillStyle = '#ffbf1f';
    c.strokeStyle = '#b26b00';
    c.lineWidth = 3;
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 ? r * 0.36 : r * 0.78;
      c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
    c.stroke();
  }
}

/** Only the middle band of the square image is the cloth: squeeze the plane's UVs into it. */
export function cropToCloth(geo: THREE.BufferGeometry): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const k = FLAG_H / FLAG_W;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 0.5 - k / 2 + uv.getY(i) * k);
}

/** Printed on both sides: seen from the back, the roundel reads the right way round too. */
export function printBothSides(mat: THREE.Material): void {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `vec2 flagUv = vMapUv;
      if (!gl_FrontFacing && abs(flagUv.x - 0.56) < 0.2) flagUv.x = 1.12 - flagUv.x;
      diffuseColor *= texture2D(map, flagUv);`,
    );
  };
}
