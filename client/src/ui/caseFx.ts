/**
 * Full-screen particle layer for case openings (v1.18.1): confetti, sparks, coins, stars and
 * shock rings, drawn on one 2D canvas above the menus. It removes itself once nothing is left.
 */

type Kind = 'confetti' | 'spark' | 'coin' | 'star';

interface Bit {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  size: number;
  color: string;
  life: number;
  age: number;
  gravity: number;
  drag: number;
  /** Confetti flutter phase. */
  ph: number;
}

interface Ring {
  x: number;
  y: number;
  color: string;
  age: number;
  life: number;
  max: number;
  width: number;
}

export interface BurstOpts {
  count?: number;
  colors?: string[];
  kinds?: Kind[];
  speed?: number;
  /** Direction (radians, 0 = right, -PI/2 = up) and spread round it; default all round. */
  angle?: number;
  spread?: number;
  size?: number;
  life?: number;
  gravity?: number;
}

const GOLD = ['#ffd23f', '#ffc400', '#fff1a8', '#ffb000'];

export class CaseFx {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private bits: Bit[] = [];
  private rings: Ring[] = [];
  private flashColor = '#ffffff';
  private flashAmt = 0;
  private flashDecay = 4;
  private raf = 0;
  private last = 0;
  private rainLeft = 0;
  private rainColors: string[] = GOLD;
  private rainRate = 0;
  private rainAcc = 0;
  private dpr = 1;

  constructor() {
    const c = this.canvas;
    c.className = 'case-fx';
    document.body.append(c);
    this.resize();
    addEventListener('resize', this.resize);
  }

  private readonly resize = (): void => {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(innerWidth * this.dpr);
    this.canvas.height = Math.round(innerHeight * this.dpr);
  };

  private wake(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** A spray of bits from (x, y), in CSS pixels. */
  burst(x: number, y: number, o: BurstOpts = {}): void {
    const n = o.count ?? 80;
    const colors = o.colors ?? GOLD;
    const kinds = o.kinds ?? ['confetti', 'spark'];
    const sp = o.speed ?? 900;
    for (let i = 0; i < n; i++) {
      const a =
        o.angle !== undefined
          ? o.angle + (Math.random() - 0.5) * (o.spread ?? Math.PI * 2)
          : Math.random() * Math.PI * 2;
      const v = sp * (0.25 + Math.random() * 0.75);
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      this.bits.push({
        kind,
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        rot: Math.random() * 6.28,
        spin: (Math.random() - 0.5) * 18,
        size:
          (o.size ?? 1) *
          (kind === 'spark'
            ? 3 + Math.random() * 3
            : kind === 'coin'
              ? 9 + Math.random() * 5
              : 6 + Math.random() * 6),
        color: colors[Math.floor(Math.random() * colors.length)],
        life: (o.life ?? 2.2) * (0.6 + Math.random() * 0.6),
        age: 0,
        gravity: o.gravity ?? (kind === 'spark' ? 500 : 900),
        drag: kind === 'confetti' ? 2.4 : kind === 'spark' ? 1.6 : 0.9,
        ph: Math.random() * 6.28,
      });
    }
    this.wake();
  }

  /** An expanding ring from (x, y). */
  ring(
    x: number,
    y: number,
    color: string,
    max = Math.hypot(innerWidth, innerHeight) * 0.6,
    life = 0.7,
    width = 18,
  ): void {
    this.rings.push({ x, y, color, age: 0, life, max, width });
    this.wake();
  }

  /** The whole screen lights up in `color`, fading at `decay` per second. */
  flash(color: string, amount = 0.8, decay = 4): void {
    this.flashColor = color;
    this.flashAmt = Math.max(this.flashAmt, amount);
    this.flashDecay = decay;
    this.wake();
  }

  /** Bits falling from the top of the screen for `seconds`, `rate` a second. */
  rain(seconds: number, colors: string[], rate = 90): void {
    this.rainLeft = Math.max(this.rainLeft, seconds);
    this.rainColors = colors;
    this.rainRate = rate;
    this.wake();
  }

  /** Stops any rain (what is already falling keeps falling). */
  stopRain(): void {
    this.rainLeft = 0;
  }

  private readonly frame = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.rainLeft > 0) {
      this.rainLeft -= dt;
      this.rainAcc += this.rainRate * dt;
      while (this.rainAcc >= 1) {
        this.rainAcc--;
        const kind: Kind = Math.random() < 0.3 ? 'coin' : Math.random() < 0.5 ? 'star' : 'confetti';
        this.bits.push({
          kind,
          x: Math.random() * innerWidth,
          y: -20,
          vx: (Math.random() - 0.5) * 120,
          vy: 150 + Math.random() * 250,
          rot: Math.random() * 6.28,
          spin: (Math.random() - 0.5) * 10,
          size: kind === 'coin' ? 10 + Math.random() * 6 : 7 + Math.random() * 6,
          color: this.rainColors[Math.floor(Math.random() * this.rainColors.length)],
          life: 4,
          age: 0,
          gravity: 350,
          drag: 0.6,
          ph: Math.random() * 6.28,
        });
      }
    }
    const ctx = this.ctx;
    const d = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(d, 0, 0, d, 0, 0);

    if (this.flashAmt > 0.002) {
      ctx.globalAlpha = this.flashAmt;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, innerWidth, innerHeight);
      this.flashAmt *= Math.exp(-this.flashDecay * dt);
    } else this.flashAmt = 0;

    for (const r of this.rings) {
      r.age += dt;
      const k = r.age / r.life;
      if (k >= 1) continue;
      const e = 1 - Math.pow(1 - k, 3);
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k) + 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 20 + e * r.max, 0, Math.PI * 2);
      ctx.stroke();
    }
    this.rings = this.rings.filter((r) => r.age < r.life);

    for (const b of this.bits) {
      b.age += dt;
      const f = Math.exp(-b.drag * dt);
      b.vx *= f;
      b.vy = b.vy * f + b.gravity * dt;
      if (b.kind === 'confetti') b.vx += Math.sin(b.age * 7 + b.ph) * 260 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      const k = b.age / b.life;
      ctx.globalAlpha = k > 0.75 ? Math.max(0, (1 - k) * 4) : 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      const s = b.size;
      if (b.kind === 'confetti') {
        ctx.fillStyle = b.color;
        ctx.fillRect(
          -s / 2,
          (-s / 4) * Math.abs(Math.cos(b.age * 9 + b.ph)),
          s,
          (s / 2) * Math.abs(Math.cos(b.age * 9 + b.ph)) + 1,
        );
      } else if (b.kind === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 2.2, s * 0.5, Math.atan2(b.vy, b.vx) - b.rot, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'coin') {
        const w = Math.abs(Math.cos(b.age * 6 + b.ph));
        ctx.fillStyle = '#b07800';
        ctx.beginPath();
        ctx.ellipse(0, 1.5, s * w + 1, s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * w + 0.5, s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(-s * w * 0.3, -s * 0.6, Math.max(1, s * w * 0.25), s * 0.5);
      } else {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? s * 0.45 : s;
          const a = (i / 10) * Math.PI * 2;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.fill();
      }
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    }
    this.bits = this.bits.filter((b) => b.age < b.life && b.y < innerHeight + 60);
    ctx.globalAlpha = 1;

    if (this.bits.length || this.rings.length || this.flashAmt > 0 || this.rainLeft > 0)
      this.raf = requestAnimationFrame(this.frame);
    else this.raf = 0;
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    removeEventListener('resize', this.resize);
    this.canvas.remove();
  }
}

/** One shared layer: created on first use, kept while a case show runs. */
let shared: CaseFx | null = null;
export function caseFx(): CaseFx {
  return (shared ??= new CaseFx());
}
