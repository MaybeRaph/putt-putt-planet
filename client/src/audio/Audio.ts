import type { BossFigure, CardId, Theme } from '@ppp/shared';
import { Music } from './Music';
import { CaseMusic } from './caseMusic';
// A real putter strike (CC0: "putt.wav" by 170129 on freesound.org, sound 408260), inlined as a
// data URL so it loads the same way in the browser, the desktop app and on phones.
import puttWav from './putt.wav?inline';

/**
 * WebAudio engine. Almost every sound is synthesised at runtime; the putter strike is a short
 * recording (with a synthesised fallback until it has decoded).
 * Bus layout: sfx + music + ambience -> master -> compressor -> destination.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  musicBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  music: Music | null = null;
  private caseMusic: CaseMusic | null = null;
  /** The world's music, ducked while a case opens. */
  private worldBus!: GainNode;
  private vol = { master: 0.8, music: 0.5, sfx: 0.8 };
  private pickupStreak = 0;
  private lastPickup = 0;
  private lastSlam = 0;
  private lastWall = 0;
  private puttBuf: AudioBuffer | null = null;
  /** A world tune asked for before audio was unlocked; it starts on unlock. */
  private pendingTheme: { theme: Theme; layers: number } | null = null;

  /** Must be called from a user gesture (browsers block autoplay). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(this.ctx.destination);
    this.master = this.ctx.createGain();
    this.master.connect(comp);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = this.ctx.createGain();
    this.musicBus.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.worldBus = this.ctx.createGain();
    this.worldBus.connect(this.musicBus);
    this.music = new Music(this.ctx, this.worldBus, this.noiseBuf);
    this.caseMusic = new CaseMusic(this.ctx, this.musicBus, this.noiseBuf);
    this.caseMusic.onStop = () => this.worldBus.gain.setTargetAtTime(1, this.ctx!.currentTime + 0.3, 0.6);
    const ctx = this.ctx;
    void fetch(puttWav)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => (this.puttBuf = buf))
      .catch(() => undefined);
    this.setVolumes(this.vol.master, this.vol.music, this.vol.sfx);
    const p = this.pendingTheme;
    this.pendingTheme = null;
    if (p) this.music.play(p.theme, p.layers);
  }

  setVolumes(master: number, music: number, sfx: number): void {
    this.vol = { master, music, sfx };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(master, t, 0.05);
    this.musicBus.gain.setTargetAtTime(music * 0.55, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(sfx, t, 0.05);
  }

  playTheme(theme: Theme | null, layers = 1): void {
    if (!this.music) {
      this.pendingTheme = theme ? { theme, layers } : null;
      return;
    }
    if (!theme) this.music.stop();
    else this.music.play(theme, layers);
  }

  // ------------------------------------------------------------------------------------------
  // Synth primitives
  // ------------------------------------------------------------------------------------------

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    opts: { slide?: number; delay?: number; attack?: number } = {},
  ): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (opts.delay ?? 0);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opts.slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + (opts.attack ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(
    dur: number,
    gain: number,
    filter: BiquadFilterType,
    freq: number,
    opts: { q?: number; sweep?: number; delay?: number } = {},
  ): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + (opts.delay ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (opts.sweep) f.frequency.exponentialRampToValueAtTime(freq * opts.sweep, t + dur);
    f.Q.value = opts.q ?? 1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------------------------------
  // Game sounds
  // ------------------------------------------------------------------------------------------

  /** A putt, and what this putter adds to it. */
  putt(power: number, putter = ''): void {
    this.putterVoice(putter, 0.35 + power * 0.65);
    if (this.ctx && this.puttBuf) {
      // The recorded "tock": louder and a touch brighter the harder you hit, with a little
      // variation so repeated putts don't sound identical.
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.puttBuf;
      src.playbackRate.value = 0.92 + power * 0.16 + (Math.random() - 0.5) * 0.04;
      const g = this.ctx.createGain();
      g.gain.value = 0.45 + power * 0.85;
      src.connect(g).connect(this.sfxBus);
      src.start(t);
      if (power > 0.7) this.tone(110, 0.1, 'sine', (power - 0.7) * 0.8, { slide: 0.6 });
      return;
    }
    this.noise(0.05, 0.5 + power * 0.4, 'bandpass', 2400 + power * 1500, { q: 2 });
    this.tone(180 + power * 120, 0.12, 'sine', 0.5, { slide: 0.5 });
    this.tone(900, 0.04, 'triangle', 0.2);
  }

  /** Looks only, like the putters themselves: a quiet second sound under the strike. */
  private putterVoice(id: string, v: number): void {
    const off = 1 + (Math.random() - 0.5) * 0.03;
    switch (id.replace('putter.', '')) {
      case 'gong':
        // A bronze gong: partials that don't quite agree, ringing on.
        for (const [k, gain, long] of [
          [1, 0.3, 1.9],
          [1.48, 0.16, 1.5],
          [2.03, 0.14, 1.2],
          [2.74, 0.08, 0.9],
          [3.91, 0.05, 0.5],
        ])
          this.tone(98 * k * off, long, 'sine', gain * v, { slide: 0.985 });
        this.noise(0.5, 0.06 * v, 'bandpass', 1800, { q: 1.5, sweep: 0.5 });
        break;
      case 'paddle':
        this.tone(230 * off, 0.12, 'triangle', 0.3 * v, { slide: 0.7 });
        this.noise(0.38, 0.22 * v, 'bandpass', 700, { q: 0.9, sweep: 3.2, delay: 0.03 });
        this.noise(0.25, 0.1 * v, 'highpass', 3200, { delay: 0.1 });
        break;
      case 'wood':
      case 'hammer':
        this.tone(310 * off, 0.09, 'triangle', 0.34 * v, { slide: 0.72 });
        this.tone(790 * off, 0.045, 'sine', 0.16 * v);
        break;
      case 'bamboo':
        // A hollow cane, and its short echo.
        this.tone(520 * off, 0.12, 'sine', 0.36 * v, { slide: 0.93 });
        this.tone(1240 * off, 0.05, 'triangle', 0.12 * v);
        this.tone(520 * off, 0.1, 'sine', 0.1 * v, { delay: 0.13, slide: 0.93 });
        break;
      case 'hockey':
        this.noise(0.07, 0.4 * v, 'bandpass', 1500, { q: 0.8, sweep: 0.5 });
        this.tone(150 * off, 0.08, 'sine', 0.3 * v, { slide: 0.6 });
        break;
      case 'cane':
      case 'lollipop':
        this.tone(1180 * off, 0.07, 'triangle', 0.16 * v);
        this.tone(420 * off, 0.09, 'sine', 0.26 * v, { slide: 2.1, delay: 0.015 });
        break;
      case 'flamingo':
        this.tone(330 * off, 0.13, 'sawtooth', 0.09 * v, { slide: 1.35 });
        this.tone(440 * off, 0.16, 'sawtooth', 0.08 * v, { slide: 0.7, delay: 0.11 });
        break;
      case 'rocket':
        this.noise(0.55, 0.3 * v, 'bandpass', 500, { q: 0.8, sweep: 4 });
        this.tone(70, 0.3, 'sine', 0.24 * v, { slide: 1.6 });
        break;
      case 'star':
        for (let i = 0; i < 4; i++)
          this.tone(1047 * [1, 1.26, 1.5, 2][i] * off, 0.4, 'sine', 0.09 * v, { delay: i * 0.045 });
        break;
      case 'gold':
        this.tone(1568 * off, 0.7, 'sine', 0.13 * v);
        this.tone(2637 * off, 0.45, 'sine', 0.06 * v);
        break;
      case 'neon':
        this.tone(440 * off, 0.16, 'square', 0.07 * v, { slide: 2 });
        this.tone(660 * off, 0.2, 'sine', 0.1 * v, { delay: 0.05, slide: 0.5 });
        break;
      case 'icepick':
        this.tone(2350 * off, 0.24, 'sine', 0.12 * v);
        this.tone(3620 * off, 0.16, 'sine', 0.07 * v, { delay: 0.02 });
        this.noise(0.12, 0.14 * v, 'highpass', 5200, { delay: 0.02 });
        break;
      case 'wrench':
        this.tone(640 * off, 0.3, 'square', 0.05 * v, { slide: 0.97 });
        this.tone(1710 * off, 0.26, 'triangle', 0.1 * v);
        this.tone(2390 * off, 0.18, 'sine', 0.07 * v);
        break;
      case 'hedge':
        this.noise(0.05, 0.24 * v, 'highpass', 4200);
        this.noise(0.06, 0.24 * v, 'highpass', 3400, { delay: 0.08 });
        break;
      case 'tesla':
        for (let i = 0; i < 4; i++)
          this.noise(0.035, 0.26 * v, 'highpass', 2600 + i * 700, { delay: i * 0.042 });
        this.tone(118, 0.28, 'sawtooth', 0.12 * v, { slide: 1.7 });
        break;
      case 'saber':
        this.tone(96, 0.42, 'sawtooth', 0.13 * v, { slide: 1.9 });
        this.tone(192, 0.36, 'square', 0.05 * v, { slide: 0.6, delay: 0.03 });
        this.noise(0.24, 0.12 * v, 'bandpass', 2200, { q: 3, sweep: 0.4 });
        break;
    }
  }

  wall(speed: number): void {
    const now = performance.now();
    if (now - this.lastWall < 40) return;
    this.lastWall = now;
    const v = Math.min(1, speed / 12);
    this.tone(320 + Math.random() * 60, 0.09, 'triangle', 0.15 + v * 0.35, { slide: 0.6 });
    this.noise(0.04, 0.1 + v * 0.3, 'highpass', 1800);
  }

  land(speed: number): void {
    this.tone(140, 0.1, 'sine', Math.min(0.5, speed * 0.06), { slide: 0.6 });
  }

  /** A Club Card taking effect. */
  card(id: CardId): void {
    switch (id) {
      case 'lob':
        this.noise(0.35, 0.3, 'bandpass', 500, { q: 1.5, sweep: 5 });
        this.tone(260, 0.3, 'sine', 0.25, { slide: 2.6 });
        break;
      case 'curve':
        this.noise(0.4, 0.22, 'bandpass', 900, { q: 4, sweep: 2.2 });
        break;
      case 'brake':
        this.noise(0.22, 0.55, 'bandpass', 3200, { q: 5, sweep: 0.35 });
        this.tone(120, 0.14, 'sine', 0.5, { slide: 0.5, delay: 0.1 });
        break;
      case 'gust':
        this.noise(0.7, 0.55, 'bandpass', 380, { q: 1.2, sweep: 3 });
        this.noise(0.5, 0.25, 'highpass', 2500, { sweep: 0.4, delay: 0.08 });
        break;
      case 'split':
        for (let i = 0; i < 3; i++)
          this.tone(420 + i * 160, 0.1, 'triangle', 0.32, { delay: i * 0.05, slide: 1.5 });
        break;
      case 'called':
        this.tone(660, 0.09, 'square', 0.12);
        this.tone(990, 0.2, 'triangle', 0.3, { delay: 0.09 });
        break;
      case 'second':
        // The putt played backwards.
        this.noise(0.45, 0.3, 'bandpass', 2600, { q: 2, sweep: 0.25 });
        this.tone(880, 0.4, 'sine', 0.28, { slide: 0.4 });
        this.tone(523, 0.3, 'triangle', 0.25, { delay: 0.36 });
        break;
      case 'beacon':
        for (let i = 0; i < 3; i++)
          this.tone(523 * [1, 1.26, 1.5][i], 0.5, 'sine', 0.24, { delay: i * 0.09 });
        break;
      case 'ghost':
        this.tone(330, 0.9, 'sine', 0.22, { slide: 1.9, attack: 0.15 });
        this.tone(337, 0.9, 'sine', 0.18, { slide: 1.8, attack: 0.2 });
        this.noise(0.8, 0.12, 'bandpass', 1400, { q: 6, sweep: 2 });
        break;
      case 'skipper':
        for (let i = 0; i < 3; i++)
          this.tone(620 + i * 90, 0.06, 'sine', 0.3, { delay: i * 0.07, slide: 1.4 });
        break;
      case 'sticky':
        this.noise(0.28, 0.4, 'lowpass', 700, { q: 3, sweep: 0.4 });
        this.tone(210, 0.22, 'sine', 0.35, { slide: 0.5 });
        break;
      case 'heavy':
        this.tone(74, 0.5, 'sine', 0.8, { slide: 0.6 });
        this.tone(190, 0.18, 'square', 0.12, { slide: 0.5 });
        this.noise(0.2, 0.35, 'lowpass', 420);
        break;
      case 'swap':
        this.tone(440, 0.26, 'triangle', 0.3, { slide: 1.8 });
        this.tone(880, 0.26, 'triangle', 0.3, { slide: 0.55, delay: 0.1 });
        this.noise(0.3, 0.2, 'bandpass', 1500, { q: 2, sweep: 2.4 });
        break;
    }
  }

  /** The world turns over. */
  turnOver(): void {
    this.noise(0.9, 0.4, 'bandpass', 300, { q: 1.2, sweep: 4 });
    this.tone(180, 0.9, 'sine', 0.35, { slide: 2.4 });
    this.tone(700, 0.4, 'triangle', 0.16, { slide: 0.5, delay: 0.45 });
  }

  /** A stone's skip off the water. */
  skip(): void {
    this.noise(0.16, 0.45, 'bandpass', 1900, { q: 1.4, sweep: 1.8 });
    this.tone(520, 0.12, 'sine', 0.4, { slide: 1.9 });
  }

  /** So many pins going over: the crack of the first, and the clatter of the rest. */
  pins(count: number): void {
    this.noise(0.09, Math.min(0.95, 0.45 + count * 0.06), 'bandpass', 1500, { q: 0.8 });
    this.tone(330, 0.07, 'square', 0.2, { slide: 0.6 });
    for (let i = 0; i < Math.min(16, count * 2); i++) {
      const delay = 0.05 + i * 0.045 + Math.random() * 0.03;
      const f = 700 + Math.random() * 900;
      this.tone(f, 0.06, 'triangle', 0.24, { delay, slide: 0.8 });
      this.noise(0.04, 0.24, 'bandpass', f * 2.2, { q: 2.5, delay });
    }
  }

  /** A boss's roar, each in its own voice. */
  roar(figure: BossFigure, loud = 1): void {
    const deep = { mill: 72, candy: 118, king: 55, clock: 96, void: 38, fox: 150, kraken: 62, dragon: 48 }[
      figure
    ];
    const g = 0.42 * loud;
    this.tone(deep, 1.1, 'sawtooth', g * 0.55, { slide: 0.55, attack: 0.12 });
    this.tone(deep * 1.51, 0.95, 'sawtooth', g * 0.32, { slide: 0.5, attack: 0.16 });
    this.tone(deep * 0.5, 1.3, 'sine', g, { slide: 0.7, attack: 0.08 });
    this.noise(1.05, g * 0.9, 'lowpass', 340 + deep * 5, { sweep: 0.35, q: 2 });
    if (figure === 'clock')
      for (let i = 0; i < 16; i++)
        this.tone(2100 + (i % 2) * 340, 0.06, 'square', 0.05 * loud, { delay: i * 0.05 });
    if (figure === 'fox' || figure === 'dragon')
      this.tone(deep * 4, 0.8, 'triangle', g * 0.3, { slide: 1.7, attack: 0.2 });
    if (figure === 'king')
      [3100, 3900, 4700].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.04 * loud, { delay: 0.1 + i * 0.09 }));
    if (figure === 'kraken' || figure === 'candy')
      for (let i = 0; i < 7; i++)
        this.tone(240 + i * 60, 0.09, 'sine', 0.12 * loud, { delay: 0.1 + i * 0.09, slide: 1.8 });
  }

  /** One of a boss's locks smashed: the crack, the falling chain, and a note higher each time. */
  lockBreak(broken: number): void {
    this.noise(0.14, 0.8, 'highpass', 2200);
    this.tone(150, 0.3, 'sine', 0.6, { slide: 0.4 });
    this.tone(1240, 0.2, 'square', 0.12, { slide: 0.7 });
    for (let i = 0; i < 9; i++)
      this.tone(2600 - i * 130 + (i % 2) * 420, 0.05, 'square', 0.05, { delay: 0.14 + i * 0.045 });
    const up = [1, 1.25, 1.5, 2][Math.min(3, broken)];
    this.tone(523 * up, 0.5, 'triangle', 0.26, { delay: 0.05 });
    this.tone(784 * up, 0.5, 'triangle', 0.18, { delay: 0.14 });
  }

  /** The lid flies off the cup. */
  cupOpens(): void {
    [1, 1.26, 1.5, 2, 2.52, 3].forEach((n, i) =>
      this.tone(392 * n, 0.5, 'triangle', 0.2, { delay: 0.25 + i * 0.07 }),
    );
    this.noise(0.9, 0.25, 'highpass', 5000, { delay: 0.3, sweep: 1.4 });
  }

  /** A gate, fist or tentacle coming down. `near` 0 to 1. */
  slam(look: string, near: number): void {
    const now = performance.now();
    if (near < 0.05 || now - this.lastSlam < 70) return;
    this.lastSlam = now;
    const g = near * near;
    if (look === 'shoji') {
      this.noise(0.09, 0.4 * g, 'bandpass', 1100, { q: 2 });
      this.tone(420, 0.07, 'triangle', 0.3 * g, { slide: 0.6 });
    } else if (look === 'cog') {
      this.tone(980, 0.16, 'square', 0.12 * g, { slide: 0.8 });
      this.noise(0.12, 0.4 * g, 'bandpass', 2300, { q: 4 });
    } else {
      this.tone(74, 0.32, 'sine', 0.75 * g, { slide: 0.45 });
      this.noise(0.24, 0.55 * g, 'lowpass', look === 'fist' ? 900 : 520, { sweep: 0.3 });
    }
  }

  /** The boss goes down. */
  bossDown(figure: BossFigure): void {
    this.roar(figure, 0.8);
    for (let i = 0; i < 6; i++) {
      this.tone(96 - i * 8, 0.4, 'sine', 0.5, { delay: 0.5 + i * 0.13, slide: 0.4 });
      this.noise(0.3, 0.35, 'lowpass', 700, { delay: 0.5 + i * 0.13, sweep: 0.3 });
    }
    [1, 1.25, 1.5, 2, 1.5, 2, 2.5, 3].forEach((n, i) => {
      this.tone(523 * n, 0.34, 'square', 0.1, { delay: 1.2 + i * 0.1 });
      this.tone(261 * n, 0.34, 'triangle', 0.17, { delay: 1.2 + i * 0.1 });
    });
  }

  bumper(): void {
    this.tone(520, 0.22, 'square', 0.18, { slide: 1.8 });
    this.tone(260, 0.25, 'sine', 0.35, { slide: 2.2 });
  }

  boost(): void {
    this.noise(0.4, 0.35, 'bandpass', 600, { q: 3, sweep: 6 });
    this.tone(300, 0.35, 'sawtooth', 0.08, { slide: 3 });
  }

  teleport(): void {
    this.tone(400, 0.35, 'sine', 0.3, { slide: 4 });
    this.tone(800, 0.3, 'triangle', 0.15, { slide: 0.3, delay: 0.1 });
  }

  splash(): void {
    this.noise(0.5, 0.6, 'lowpass', 1800, { sweep: 0.2 });
    this.tone(220, 0.2, 'sine', 0.3, { slide: 0.4 });
  }

  poof(): void {
    this.noise(0.3, 0.4, 'bandpass', 900, { sweep: 0.3, q: 0.8 });
  }

  lipOut(): void {
    this.tone(660, 0.06, 'triangle', 0.3);
    this.tone(560, 0.08, 'triangle', 0.25, { delay: 0.06 });
  }

  cup(): void {
    // ball rattling into the cup
    for (let i = 0; i < 4; i++)
      this.tone(1100 - i * 150, 0.06, 'triangle', 0.25 - i * 0.05, { delay: i * 0.055 });
    this.tone(140, 0.25, 'sine', 0.5, { delay: 0.22, slide: 0.7 });
  }

  /** One more trick in the combo: a pluck that climbs the scale with every link (step 0, 1, 2...). */
  trick(step: number): void {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = 523 * Math.pow(2, scale[Math.min(step, scale.length - 1)] / 12);
    this.tone(f, 0.16, 'triangle', 0.24);
    this.tone(f * 2, 0.1, 'sine', 0.1, { delay: 0.03 });
  }

  /** A trick combo dropping in the cup: a rising run, longer and brighter for bigger tiers. */
  trickCash(tier: number): void {
    const run = [1, 1.26, 1.5, 2, 2.52, 3, 4].slice(0, 3 + tier);
    run.forEach((n, i) => this.tone(660 * n, 0.22, 'square', 0.07, { delay: i * 0.065 }));
    if (tier >= 2) this.noise(0.5, 0.2, 'highpass', 4000, { delay: run.length * 0.065 });
  }

  pickup(kind: 'coin' | 'gem' | 'golden' | 'crate'): void {
    const now = performance.now();
    this.pickupStreak = now - this.lastPickup < 1500 ? this.pickupStreak + 1 : 0;
    this.lastPickup = now;
    const base = 880 * Math.pow(2, Math.min(12, this.pickupStreak) / 12);
    if (kind === 'coin') {
      this.tone(base, 0.08, 'square', 0.12);
      this.tone(base * 1.5, 0.15, 'square', 0.12, { delay: 0.06 });
    } else {
      const notes = kind === 'golden' ? [1, 1.25, 1.5, 2, 2.5] : [1, 1.26, 1.5, 2];
      notes.forEach((n, i) => this.tone(base * n * 0.75, 0.25, 'triangle', 0.2, { delay: i * 0.07 }));
    }
  }

  fanfare(big: boolean): void {
    const seq = big ? [1, 1.25, 1.5, 2, 1.5, 2, 2.5] : [1, 1.25, 1.5, 2];
    seq.forEach((n, i) => {
      this.tone(523 * n, 0.3, 'square', 0.1, { delay: i * 0.1 });
      this.tone(523 * n * 0.5, 0.3, 'triangle', 0.15, { delay: i * 0.1 });
    });
  }

  sad(): void {
    [1, 0.94, 0.89, 0.84].forEach((n, i) => this.tone(330 * n, 0.3, 'triangle', 0.15, { delay: i * 0.18 }));
  }

  ui(kind: 'click' | 'hover' | 'back' | 'buy' | 'error' = 'click'): void {
    if (kind === 'hover') this.tone(1200, 0.03, 'sine', 0.04);
    else if (kind === 'back') this.tone(500, 0.08, 'triangle', 0.15, { slide: 0.7 });
    else if (kind === 'buy')
      [1, 1.5, 2].forEach((n, i) => this.tone(700 * n, 0.12, 'square', 0.1, { delay: i * 0.06 }));
    else if (kind === 'error') this.tone(160, 0.2, 'square', 0.12);
    else this.tone(800, 0.05, 'triangle', 0.18, { slide: 1.4 });
  }

  /** Case reel: one tick per skin passing the marker (v1.11). */
  caseTick(pitch = 1): void {
    this.tone(1500 * pitch, 0.025, 'square', 0.05);
  }

  /** Case about to burst open: a riser climbing over `dur` seconds, with a quickening rattle. */
  caseCharge(dur: number): void {
    this.tone(110, dur, 'sawtooth', 0.07, { slide: 8, attack: dur * 0.8 });
    this.tone(165, dur, 'triangle', 0.1, { slide: 6, attack: dur * 0.8 });
    let t = 0;
    for (let i = 0; t < dur; i++) {
      this.noise(0.05, 0.12 + (t / dur) * 0.25, 'bandpass', 900 + (t / dur) * 3000, { q: 3, delay: t });
      t += 0.16 * Math.pow(0.9, i) + 0.03;
    }
  }

  /** The case bursting open: a boom, a crack and a bright shimmer. */
  caseBurst(): void {
    this.tone(90, 0.6, 'sine', 0.55, { slide: 0.35 });
    this.noise(0.5, 0.5, 'lowpass', 600, { sweep: 0.3 });
    this.noise(0.25, 0.35, 'highpass', 3000);
    [1, 1.5, 2, 3, 4].forEach((n, i) => this.tone(880 * n, 0.5, 'sine', 0.05, { delay: 0.05 + i * 0.04 }));
  }

  /**
   * Case-opening music (see caseMusic.ts): it kicks in when the case bursts, builds as the reel
   * slows, cuts for the held breath and drops on the win. The world's music ducks meanwhile.
   */
  caseMusicSpin(): void {
    if (!this.ctx || !this.caseMusic) return;
    this.worldBus.gain.setTargetAtTime(0.08, this.ctx.currentTime, 0.15);
    this.caseMusic.spin();
  }

  caseMusicTense(seconds: number): void {
    this.caseMusic?.tense(seconds);
  }

  caseMusicHush(): void {
    this.caseMusic?.hush();
  }

  caseMusicWin(tier: number): void {
    this.caseMusic?.win(tier);
  }

  caseMusicStop(): void {
    this.caseMusic?.stop();
  }

  /** A heartbeat while the reel slows to a stop. */
  caseThump(): void {
    this.tone(58, 0.22, 'sine', 0.5, { slide: 0.6 });
    this.tone(52, 0.2, 'sine', 0.35, { slide: 0.6, delay: 0.16 });
  }

  /** The reel landing: an impact sized by rarity (0 common to 4 mythic). */
  caseLand(tier: number): void {
    this.tone(70 + tier * 8, 0.5, 'sine', 0.4 + tier * 0.08, { slide: 0.4 });
    this.noise(0.3, 0.25 + tier * 0.08, 'lowpass', 1200 + tier * 600, { sweep: 0.4 });
    this.tone(660 * (1 + tier * 0.25), 0.4, 'triangle', 0.12, { slide: 1.5 });
  }

  /** The win: fanfare, coin chimes and (for the best) a long cascade. */
  caseJackpot(tier: number): void {
    const root = 523;
    const seq =
      tier >= 3 ? [1, 1.25, 1.5, 2, 1.5, 2, 2.5, 3, 4] : tier >= 1 ? [1, 1.25, 1.5, 2, 2.5] : [1, 1.5, 2];
    seq.forEach((n, i) => {
      this.tone(root * n, 0.35, 'square', 0.09, { delay: i * 0.085 });
      this.tone(root * n * 0.5, 0.35, 'triangle', 0.14, { delay: i * 0.085 });
    });
    const coins = [4, 10, 22, 40, 70][tier] ?? 4;
    for (let i = 0; i < coins; i++)
      this.tone(1800 + Math.random() * 1600, 0.12, 'sine', 0.05, {
        delay: 0.2 + Math.random() * (0.6 + tier * 0.6),
      });
    if (tier >= 3) {
      this.tone(root * 4, 1.6, 'sine', 0.08, { delay: seq.length * 0.085, attack: 0.05 });
      this.tone(root * 2, 1.6, 'triangle', 0.1, { delay: seq.length * 0.085, attack: 0.05 });
      this.tone(65, 1.2, 'sine', 0.5, { delay: 0.02, slide: 0.5 });
    }
  }

  levelUp(): void {
    [1, 1.25, 1.5, 2, 2.5, 3].forEach((n, i) => this.tone(440 * n, 0.25, 'square', 0.1, { delay: i * 0.08 }));
  }

  xpTick(): void {
    this.tone(1400 + Math.random() * 200, 0.03, 'sine', 0.05);
  }

  emote(): void {
    this.tone(700, 0.08, 'sine', 0.2, { slide: 1.5 });
  }

  turn(): void {
    this.tone(660, 0.1, 'sine', 0.2);
    this.tone(990, 0.15, 'sine', 0.2, { delay: 0.1 });
  }
}

export const audio = new AudioEngine();
