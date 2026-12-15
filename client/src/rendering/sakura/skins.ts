/**
 * The Sakura Case's ball designs, painted like every other skin on a square that wraps round the
 * ball (x goes round it, y runs from pole to pole). `rnd` gives every player the same picture.
 */

type Ctx = CanvasRenderingContext2D;

/** A five-petalled cherry blossom with notched petals and a golden heart. */
function flower(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  turn: number,
  petal: string,
  heart = '#ffc94a',
): void {
  ctx.save();
  ctx.translate(x, y);
  // (The picture is stretched to twice its width round the ball.)
  ctx.scale(0.5, 1);
  ctx.rotate(turn);
  ctx.fillStyle = petal;
  ctx.strokeStyle = 'rgba(214,70,120,0.55)';
  ctx.lineWidth = Math.max(0.6, r * 0.05);
  for (let k = 0; k < 5; k++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(r * 0.62, -r * 0.3, r * 0.5, -r * 0.95, r * 0.14, -r);
    ctx.lineTo(0, -r * 0.82);
    ctx.lineTo(-r * 0.14, -r);
    ctx.bezierCurveTo(-r * 0.5, -r * 0.95, -r * 0.62, -r * 0.3, 0, 0);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = heart;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, 7);
  ctx.fill();
  ctx.restore();
}

/** Draws one of the designs; false when `pattern` is not one of them. */
export function drawSakuraPattern(
  ctx: Ctx,
  s: number,
  pattern: string,
  a: string,
  b: string,
  rnd: () => number,
): boolean {
  switch (pattern) {
    // A rice cake in its pickled cherry leaf, dusted with flour.
    case 'mochi': {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 70; i++) {
        ctx.beginPath();
        ctx.arc(rnd() * s, rnd() * s * 0.55, 0.5 + rnd() * 1.1, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = b;
      ctx.beginPath();
      ctx.moveTo(0, s);
      for (let x = 0; x <= s; x += 2)
        ctx.lineTo(x, s * (0.6 + 0.07 * Math.sin((x / s) * Math.PI * 4)) + (x % 4 ? 1.2 : 0));
      ctx.lineTo(s, s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(225,240,190,0.55)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const x = ((i + 0.5) * s) / 4;
        ctx.beginPath();
        ctx.moveTo(x, s * 0.62);
        ctx.lineTo(x, s);
        for (let k = 0; k < 5; k++)
          for (const d of [-1, 1]) {
            ctx.moveTo(x, s * (0.72 + k * 0.06));
            ctx.lineTo(x + d * s * 0.1, s * (0.66 + k * 0.06));
          }
        ctx.stroke();
      }
      return true;
    }
    // A thread ball: chrysanthemums wound in coloured silk, and a belt round the middle.
    case 'temari': {
      const silk = [b, '#ffffff', '#2e8b6a', '#f48fb1', b];
      for (const [cx, cy] of [
        [0.25, 0.5],
        [0.75, 0.5],
        [0, 0.12],
        [1, 0.12],
        [0.5, 0.12],
        [0, 0.88],
        [1, 0.88],
        [0.5, 0.88],
      ])
        for (let k = 0; k < 9; k++) {
          const r = s * (0.34 - k * 0.035);
          ctx.strokeStyle = silk[k % silk.length];
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i <= 16; i++) {
            const t = (i / 16) * Math.PI * 2;
            const q = i % 2 ? r * 0.62 : r;
            ctx.lineTo(cx * s + Math.cos(t) * q * 0.6, cy * s + Math.sin(t) * q);
          }
          ctx.stroke();
        }
      return true;
    }
    // Vermilion patches on white, under a net of scales.
    case 'koi': {
      const spot = (x: number, y: number, r: number, color: string): void => {
        ctx.fillStyle = color;
        for (let i = 0; i < 9; i++) {
          const t = rnd() * 6.28,
            d = rnd() * r * 0.7;
          ctx.beginPath();
          ctx.arc(x + Math.cos(t) * d * 1.3, y + Math.sin(t) * d, r * (0.45 + rnd() * 0.3), 0, 7);
          ctx.fill();
        }
      };
      spot(s * 0.22, s * 0.36, s * 0.15, b);
      spot(s * 0.55, s * 0.62, s * 0.17, b);
      spot(s * 0.8, s * 0.3, s * 0.12, b);
      spot(s * 0.36, s * 0.66, s * 0.05, '#20242c');
      spot(s * 0.72, s * 0.5, s * 0.045, '#20242c');
      ctx.strokeStyle = 'rgba(70,40,40,0.3)';
      ctx.lineWidth = 0.9;
      const r = s / 18;
      for (let row = 0; row < 20; row++)
        for (let col = -1; col < 10; col++) {
          ctx.beginPath();
          ctx.arc(col * r * 2 + (row % 2 ? r : 0), row * r * 0.95, r, 0.1, Math.PI - 0.1);
          ctx.stroke();
        }
      return true;
    }
    // Paper over bamboo ribs, lit from inside, with a blossom crest.
    case 'lantern': {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, a);
      g.addColorStop(0.5, b);
      g.addColorStop(1, a);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (const x of [0.25, 0.75]) {
        ctx.fillStyle = '#b3261e';
        ctx.beginPath();
        ctx.ellipse(x * s, s * 0.5, s * 0.09, s * 0.18, 0, 0, 7);
        ctx.fill();
        flower(ctx, x * s, s * 0.5, s * 0.15, 0, '#fff4e0', '#b3261e');
      }
      ctx.fillStyle = 'rgba(90,30,10,0.32)';
      for (let i = 2; i < 18; i++) ctx.fillRect(0, (i * s) / 19, s, 1.1);
      ctx.fillStyle = '#241a1c';
      ctx.fillRect(0, 0, s, s * 0.13);
      ctx.fillRect(0, s * 0.87, s, s * 0.13);
      ctx.fillStyle = '#e0a63c';
      ctx.fillRect(0, s * 0.13, s, 1.8);
      ctx.fillRect(0, s * 0.87 - 1.8, s, 1.8);
      return true;
    }
    // Dark glaze that broke once and was mended with gold.
    case 'kintsugi': {
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(120,150,165,0.1)' : 'rgba(0,0,0,0.14)';
        ctx.beginPath();
        ctx.arc(rnd() * s, rnd() * s, 3 + rnd() * 9, 0, 7);
        ctx.fill();
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const crack = (x: number, y: number, dir: number, len: number, w: number): void => {
        const pts: [number, number][] = [[x, y]];
        for (let k = 0; k < len; k++) {
          dir += (rnd() - 0.5) * 1.3;
          x += Math.cos(dir) * 7;
          y += Math.sin(dir) * 7;
          pts.push([x, y]);
          if (w > 1.2 && rnd() < 0.3)
            crack(x, y, dir + (rnd() < 0.5 ? 1 : -1) * 1.1, 3 + Math.floor(rnd() * 4), w * 0.6);
        }
        for (const [color, width] of [
          ['#8a5a12', w + 0.9],
          [b, w],
          ['#fff3c0', w * 0.3],
        ] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          for (const [px, py] of pts) ctx.lineTo(px, py);
          ctx.stroke();
        }
      };
      for (let i = 0; i < 5; i++) crack(s * (0.1 + i * 0.2), s * (0.25 + rnd() * 0.5), rnd() * 6.28, 9, 2.6);
      return true;
    }
    // Blossom on blossom, in three sizes.
    case 'blossom': {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, '#ffb3d0');
      g.addColorStop(1, a);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 34; i++)
        flower(ctx, rnd() * s, rnd() * s, s * (0.05 + rnd() * 0.04), rnd() * 6, '#ff9cc4', '#ff5c97');
      for (let i = 0; i < 14; i++)
        flower(
          ctx,
          ((i * 0.382) % 1) * s,
          s * (0.14 + (i / 14) * 0.76),
          s * (0.13 + rnd() * 0.05),
          rnd() * 6,
          b,
          '#ffc23c',
        );
      return true;
    }
  }
  return false;
}
