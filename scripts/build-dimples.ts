/**
 * Builds client/src/assets/ball-dimples.webp, the golf ball's dimple height map.
 *
 *   npx tsx scripts/build-dimples.ts
 *
 * The dimples are the ones of the full Blender test model (2026-12-13): 332 round cups spread
 * evenly over the ball (a Fibonacci sphere), each a spherical cup with a softly rounded rim. Here
 * each pixel of the map is turned into the point of the ball it covers and given that model's
 * height there, so the light ball in the game shades like the 41,000-vertex one, and the dimples
 * keep their shape near the poles (the old painted rows bunched up there).
 *
 * The layout matches three's SphereGeometry UVs: u runs round the ball (phi), v from the bottom
 * pole to the top, and the image's top row is v = 1. White is the ball's surface, dark the cups.
 */
import sharp from 'sharp';

const W = 1024,
  H = 512;
const N = 332;
/** Cup radius, as a chord on the unit sphere. */
const CUP = 0.118;

const centres: [number, number, number][] = [];
const golden = Math.PI * (3 - Math.sqrt(5));
for (let i = 0; i < N; i++) {
  const y = 1 - ((i + 0.5) * 2) / N;
  const r = Math.sqrt(1 - y * y);
  const a = i * golden;
  centres.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}

const px = Buffer.alloc(W * H);
for (let row = 0; row < H; row++) {
  const theta = (Math.PI * (row + 0.5)) / H;
  for (let col = 0; col < W; col++) {
    const phi = (2 * Math.PI * (col + 0.5)) / W;
    const x = -Math.cos(phi) * Math.sin(theta),
      y = Math.cos(theta),
      z = Math.sin(phi) * Math.sin(theta);
    let best = 9;
    for (const c of centres) {
      const dx = x - c[0],
        dy = y - c[1],
        dz = z - c[2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    const t = Math.sqrt(best) / CUP;
    // Depth 1 at a cup's centre, 0 on the land between cups.
    const depth = t < 1 ? (1 - t * t) ** 1.5 : 0;
    px[row * W + col] = Math.round(255 * (1 - depth * 0.85));
  }
}

await sharp(px, { raw: { width: W, height: H, channels: 1 } })
  .webp({ lossless: true, effort: 6 })
  .toFile('client/src/assets/ball-dimples.webp');
console.log(`ball-dimples.webp: ${W}x${H}, ${N} dimples`);
