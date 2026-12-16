/**
 * The music's instruments (v2.0), all made in code. Plucked strings are rendered once into short
 * buffers (Karplus-Strong: a burst of noise going round a delay line, the way a string rings) and
 * retuned by playing them faster or slower; the rest are small oscillator patches.
 */
export type InstrumentId =
  'koto' | 'guitar' | 'mallet' | 'bell' | 'toy' | 'steelpan' | 'flute' | 'pad' | 'choir' | 'synth';

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Strings are rendered every few semitones, so retuning never stretches them far. */
const STEP = 4;

export class Instruments {
  /** Rendered strings, with the pitch each one really rings at. */
  private readonly strings = new Map<string, { buf: AudioBuffer; f: number }>();

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly noise: AudioBuffer,
  ) {}

  play(id: InstrumentId, midi: number, t: number, dur: number, gain: number, out: AudioNode): void {
    const f = mtof(midi);
    switch (id) {
      case 'koto':
        return this.string('koto', midi, t, gain, out);
      case 'guitar':
        return this.string('guitar', midi, t, gain, out);
      case 'mallet':
        this.partial(f, t, 0.55, gain, out);
        this.partial(f * 3.93, t, 0.09, gain * 0.35, out);
        return;
      case 'bell':
        this.partial(f, t, 1.9, gain * 0.8, out);
        this.partial(f * 2.76, t, 0.9, gain * 0.28, out);
        this.partial(f * 5.4, t, 0.35, gain * 0.14, out);
        return;
      case 'toy':
        this.partial(f, t, 0.7, gain, out, 'triangle');
        this.partial(f * 4.1, t, 0.16, gain * 0.3, out);
        return;
      case 'steelpan':
        this.partial(f, t, 0.75, gain, out, 'sine', 1.012);
        this.partial(f * 2.003, t, 0.5, gain * 0.5, out, 'sine', 1.01);
        this.partial(f * 3.01, t, 0.22, gain * 0.2, out);
        return;
      case 'flute':
        return this.flute(f, t, dur, gain, out);
      case 'pad':
        return this.chorus(f, t, dur, gain, out, [900]);
      case 'choir':
        return this.chorus(f, t, dur, gain * 1.6, out, [620, 1080]);
      case 'synth': {
        const lp = this.filter('lowpass', 1500, 4, out);
        lp.frequency.setValueAtTime(2600, t);
        lp.frequency.exponentialRampToValueAtTime(500, t + dur);
        this.partial(f, t, dur, gain * 0.7, lp, 'square');
        return;
      }
    }
  }

  /** One ringing sine (or other wave) that dies away. `bend` starts it a touch sharp, like a struck pan. */
  private partial(
    f: number,
    t: number,
    dur: number,
    gain: number,
    out: AudioNode,
    type: OscillatorType = 'sine',
    bend = 1,
  ): void {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f * bend, t);
    if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private filter(type: BiquadFilterType, f: number, q: number, out: AudioNode): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(out);
    return b;
  }

  /** Breathy wooden flute: slides into the note, with slow vibrato that grows as it is held. */
  private flute(f: number, t: number, dur: number, gain: number, out: AudioNode): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.12, dur * 0.3));
    g.gain.setValueAtTime(gain, t + dur * 0.65);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    // A small, quick scoop into the note (a big slow one made short notes sound flat).
    o.frequency.setValueAtTime(f * 0.988, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    lfo.frequency.value = 4.8;
    // Vibrato only on held notes, and only once the note has settled: on quick notes it was a wobble.
    const settle = 0.28;
    depth.gain.setValueAtTime(0, t);
    if (dur > settle + 0.15) {
      depth.gain.setValueAtTime(0, t + settle);
      depth.gain.linearRampToValueAtTime(f * 0.006, t + dur);
    }
    lfo.connect(depth).connect(o.frequency);
    o.connect(g);
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.noise;
    breath.loop = true;
    const bg = this.ctx.createGain();
    bg.gain.value = 0.22;
    bg.connect(g);
    breath.connect(this.filter('bandpass', f * 2, 5, bg));
    for (const n of [o, lfo, breath]) {
      n.start(t);
      n.stop(t + dur + 0.02);
    }
  }

  /** Two slightly detuned saws through a soft filter, or through two vowel bands for a choir. */
  private chorus(f: number, t: number, dur: number, gain: number, out: AudioNode, bands: number[]): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.15);
    g.connect(out);
    const into = bands.map((b) =>
      bands.length === 1 ? this.filter('lowpass', b, 0.4, g) : this.filter('bandpass', b, 3, g),
    );
    for (const cents of [-7, 6]) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      for (const i of into) o.connect(i);
      o.start(t);
      o.stop(t + dur * 1.15 + 0.02);
    }
  }

  private string(kind: 'koto' | 'guitar', midi: number, t: number, gain: number, out: AudioNode): void {
    const base = Math.round(midi / STEP) * STEP;
    const key = `${kind}${base}`;
    let str = this.strings.get(key);
    if (!str) this.strings.set(key, (str = this.renderString(kind, mtof(base))));
    const src = this.ctx.createBufferSource();
    src.buffer = str.buf;
    // (The delay line rings a little off the asked-for pitch; playing it back corrects that exactly.)
    src.playbackRate.value = mtof(midi) / str.f;
    const g = this.ctx.createGain();
    g.gain.value = gain * 3;
    src.connect(g).connect(out);
    src.start(t);
  }

  private renderString(kind: 'koto' | 'guitar', f: number): { buf: AudioBuffer; f: number } {
    const sr = this.ctx.sampleRate;
    const bright = kind === 'koto';
    const len = Math.floor(sr * (bright ? 2.2 : 1.5));
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const period = sr / f;
    const n = Math.max(2, Math.floor(period));
    const line = new Float32Array(n);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      // A softer pluck starts with duller noise.
      const x = Math.random() * 2 - 1;
      prev = bright ? x : prev * 0.6 + x * 0.4;
      line[i] = prev;
    }
    const loss = Math.pow(0.001, period / sr / (bright ? 2.4 : 1.4));
    let p = 0;
    let peak = 0.001;
    for (let i = 0; i < len; i++) {
      const a = line[p];
      const b = line[(p + 1) % n];
      d[i] = a;
      peak = Math.max(peak, Math.abs(a));
      line[p] = loss * (bright ? a * 0.72 + b * 0.28 : (a + b) / 2);
      p = (p + 1) % n;
    }
    for (let i = 0; i < len; i++) d[i] *= (0.9 / peak) * Math.min(1, (len - i) / (sr * 0.1));
    // The loop is a whole number of samples, and the damping filter adds its own small delay
    // (each pass mixes in the next sample along: half a sample shorter for the guitar's average,
    // 0.28 for the koto's), so it rings at sr / (n - that), sharp.
    // Up high that was tens of cents off, a different amount on every note.
    return { buf, f: sr / (n - (bright ? 0.28 : 0.5)) };
  }
}

/** A room made of fading noise: what the music's echo is played through. */
export function makeRoom(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let low = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      // Darker as it fades, like a real hall.
      low += (Math.random() * 2 - 1 - low) * (0.75 - 0.6 * k);
      d[i] = low * Math.pow(1 - k, 2.6);
    }
  }
  return buf;
}
