/**
 * Case-opening music (v1.18.1), all made in code like the rest of the game's music. It follows the
 * show in parts:
 *  - spin:  a driving 140 BPM track in A minor (Am F C G): four-on-the-floor kick, claps, open hats,
 *           a rolling octave bass and a bright 16th-note saw arpeggio;
 *  - tense: as the reel slows the drums and bass drop out, the arpeggio closes down to a murmur and
 *           a riser and a high trembling note climb (the reel's heartbeat thumps carry the pulse);
 *  - hush:  everything cut for the held breath before the hit;
 *  - win:   the drop, in A major, from a short sting (common) to eight bars of full party (legendary
 *           and up), then it fades out on its own.
 * A lookahead scheduler keeps the timing tight whatever the frame rate.
 */

type Part = 'off' | 'spin' | 'tense' | 'hush' | 'win';

const BPM = 140;
const S16 = 60 / BPM / 4;
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Chord roots (MIDI, bass octave) and chord shapes for each bar. */
const MINOR = [
  { root: 45, tones: [0, 3, 7] }, // Am
  { root: 41, tones: [0, 4, 7] }, // F
  { root: 48, tones: [0, 4, 7] }, // C
  { root: 43, tones: [0, 4, 7] }, // G
];
const MAJOR = [
  { root: 45, tones: [0, 4, 7] }, // A
  { root: 50, tones: [0, 4, 7] }, // D
  { root: 52, tones: [0, 4, 7] }, // E
  { root: 45, tones: [0, 4, 7] }, // A
];
/** The arpeggio walks these chord-tone indices (0-2 = chord, 3-5 = an octave up) every 16th. */
const ARP = [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 3, 5, 4, 3, 2, 1];
/** Bass on 8ths: root, octave, root, octave... with a push at the bar's end. */
const BASS = [0, null, 12, null, 0, null, 12, null, 0, null, 12, null, 0, 12, 0, 12];

export class CaseMusic {
  private readonly out: GainNode;
  private readonly arpFilter: BiquadFilterNode;
  private timer: number | null = null;
  private part: Part = 'off';
  private step = 0;
  private nextTime = 0;
  private winBars = 0;
  private tier = 0;
  /** Called whenever it stops, on its own or not (the world's music comes back up). */
  onStop: (() => void) | null = null;

  constructor(
    private readonly ctx: AudioContext,
    dest: AudioNode,
    private readonly noiseBuf: AudioBuffer,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    this.arpFilter = ctx.createBiquadFilter();
    this.arpFilter.type = 'lowpass';
    this.arpFilter.Q.value = 6;
    this.arpFilter.frequency.value = 3200;
    this.arpFilter.connect(this.out);
  }

  /** The case has burst open: the track kicks in. */
  spin(): void {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(0.9, t);
    this.arpFilter.frequency.cancelScheduledValues(t);
    this.arpFilter.frequency.setValueAtTime(600, t);
    this.arpFilter.frequency.exponentialRampToValueAtTime(3600, t + 1.2);
    this.part = 'spin';
    this.step = 0;
    this.nextTime = t + 0.02;
    // A crash to open on.
    this.hit(t, 0.35);
    if (this.timer === null) this.timer = window.setInterval(() => this.schedule(), 25);
  }

  /** The reel is slowing for the last stretch: strip down and build. `seconds` until it stops. */
  tense(seconds: number): void {
    if (this.part !== 'spin') return;
    this.part = 'tense';
    const t = this.ctx.currentTime;
    this.arpFilter.frequency.cancelScheduledValues(t);
    this.arpFilter.frequency.setValueAtTime(this.arpFilter.frequency.value, t);
    this.arpFilter.frequency.exponentialRampToValueAtTime(420, t + 0.8);
    // Riser: filtered noise sweeping up, and a high note trembling up a fourth.
    this.riser(t, seconds);
    this.tremolo(t, seconds);
  }

  /** The held breath before the hit: silence. */
  hush(): void {
    if (this.part === 'off') return;
    this.part = 'hush';
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.06);
  }

  /** The drop: the hit lands and the party starts, longer and fuller for rarer skins (0 to 4). */
  win(tier: number): void {
    if (this.part === 'off') return;
    const t = this.ctx.currentTime;
    this.part = 'win';
    this.tier = tier;
    this.winBars = [1, 2, 4, 8, 8][tier] ?? 1;
    this.step = 0;
    this.nextTime = t + 0.01;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(0.75 + tier * 0.06, t);
    this.arpFilter.frequency.cancelScheduledValues(t);
    this.arpFilter.frequency.setValueAtTime(5000, t);
    this.hit(t, 0.4 + tier * 0.05);
    if (this.timer === null) this.timer = window.setInterval(() => this.schedule(), 25);
  }

  /** Fade out and stop (the reveal closed, or the show was skipped past). */
  stop(fade = 0.5): void {
    if (this.part === 'off') return;
    this.part = 'off';
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + fade);
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.onStop?.();
  }

  private schedule(): void {
    if (this.part === 'off' || this.part === 'hush') return;
    // (A hidden tab's timer sleeps: carry on from now instead of playing everything missed.)
    if (this.nextTime < this.ctx.currentTime - 0.5) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      if (this.part === 'win' && this.step >= this.winBars * 16) {
        this.stop(this.tier >= 3 ? 2.5 : 1.2);
        return;
      }
      this.playStep(this.step, this.nextTime);
      this.nextTime += S16;
      this.step++;
    }
  }

  private playStep(step: number, t: number): void {
    const s = step % 16;
    const win = this.part === 'win';
    const chords = win ? MAJOR : MINOR;
    const chord = chords[Math.floor(step / 16) % 4];
    const full = this.part === 'spin' || win;

    // Arpeggio: always on (muffled while tense).
    const n = ARP[s];
    const midi = chord.root + 24 + chord.tones[n % 3] + 12 * Math.floor(n / 3);
    this.saw(midi, t, S16 * 0.9, win ? 0.09 : 0.08);

    if (!full) return;
    // Drums.
    if (s % 4 === 0) this.kick(t, 0.9);
    if (s === 4 || s === 12) this.clap(t);
    if (s % 4 === 2) this.hat(t, 0.09, 0.09);
    else if (s % 2 === 1) this.hat(t, 0.03, 0.035);
    // Bass.
    const b = BASS[s];
    if (b !== null) this.bass(chord.root + b, t, S16 * 1.7);

    if (win) {
      // Chord stabs on the offbeats, and a lead that climbs the chord on the first beat of each bar.
      if (s === 2 || s === 6 || s === 10 || s === 14 || s === 15)
        chord.tones.forEach((tn) => this.stab(chord.root + 24 + tn, t, S16 * 1.2, 0.035));
      if (s === 0 && this.tier >= 2)
        this.lead(chord.root + 36 + chord.tones[((step / 16) % 3) | 0], t, S16 * 7);
      if (this.tier >= 3 && s % 2 === 0) this.sparkle(t);
    }
  }

  // ------------------------------------------------------------------------------------------
  // Voices
  // ------------------------------------------------------------------------------------------

  private env(g: GainNode, t: number, peak: number, dur: number, attack = 0.004): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  /** Two detuned saws into the arpeggio filter: a bright trance pluck. */
  private saw(midi: number, t: number, dur: number, gain: number): void {
    const f = mtof(midi);
    const g = this.ctx.createGain();
    this.env(g, t, gain, dur);
    g.connect(this.arpFilter);
    for (const det of [-9, 9]) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  private stab(midi: number, t: number, dur: number, gain: number): void {
    const g = this.ctx.createGain();
    this.env(g, t, gain, dur);
    g.connect(this.out);
    for (const det of [-12, 0, 12]) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(midi);
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  private lead(midi: number, t: number, dur: number): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.03);
    g.gain.setValueAtTime(0.07, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.out);
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = mtof(midi);
    const vib = this.ctx.createOscillator();
    const vg = this.ctx.createGain();
    vib.frequency.value = 5.5;
    vg.gain.value = 9;
    vib.connect(vg).connect(o.detune);
    o.connect(g);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.02);
    vib.stop(t + dur + 0.02);
  }

  private bass(midi: number, t: number, dur: number): void {
    const g = this.ctx.createGain();
    this.env(g, t, 0.16, dur, 0.006);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(250, t + dur);
    f.connect(g).connect(this.out);
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = mtof(midi);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private kick(t: number, gain: number): void {
    const g = this.ctx.createGain();
    this.env(g, t, gain, 0.22, 0.002);
    g.connect(this.out);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.25);
  }

  private noise(t: number, dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g, t, gain, dur, 0.002);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private clap(t: number): void {
    // Three quick slaps and a tail, the way a clap is built.
    for (let i = 0; i < 3; i++) this.noise(t + i * 0.011, 0.03, 0.22, 'bandpass', 1500, 1.4);
    this.noise(t + 0.033, 0.16, 0.2, 'bandpass', 1300, 1);
  }

  private hat(t: number, dur: number, gain: number): void {
    this.noise(t, dur, gain, 'highpass', 8000);
  }

  /** Crash: a long bright wash. */
  private hit(t: number, gain: number): void {
    this.noise(t, 1.4, gain * 0.5, 'highpass', 5000);
    this.kick(t, gain * 2.2);
  }

  private sparkle(t: number): void {
    const g = this.ctx.createGain();
    this.env(g, t, 0.025, 0.15);
    g.connect(this.out);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 2000 + Math.random() * 2400;
    o.connect(g);
    o.start(t);
    o.stop(t + 0.17);
  }

  private riser(t: number, dur: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2.5;
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t);
    src.stop(t + dur + 0.5);
  }

  private tremolo(t: number, dur: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(mtof(81), t);
    o.frequency.exponentialRampToValueAtTime(mtof(86), t + dur);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    const wob = this.ctx.createOscillator();
    wob.frequency.setValueAtTime(6, t);
    wob.frequency.linearRampToValueAtTime(14, t + dur);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0.0001, t);
    depth.gain.exponentialRampToValueAtTime(0.05, t + dur);
    wob.connect(depth).connect(g.gain);
    o.connect(g).connect(this.out);
    o.start(t);
    wob.start(t);
    o.stop(t + dur + 0.5);
    wob.stop(t + dur + 0.5);
  }
}
