import type { Theme } from '@ppp/shared';
import { Instruments, makeRoom, type InstrumentId } from './instruments';
import { CLASSICAL, ClassicalPlayer } from './classical';

const SCALES: Record<Theme['music']['scale'], number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  pentatonic: [0, 2, 4, 7, 9],
};

type Kit = Theme['decorKit'];
type Drum = 'kick' | 'snare' | 'hat' | 'shaker' | 'taiko' | 'rim' | 'tick';

/** Who plays what on each world (v2.0). Patterns are 16th notes in a bar; '.' is a rest. */
interface Band {
  pad: InstrumentId;
  arp: InstrumentId;
  lead: InstrumentId;
  /** Chord tones the arpeggio steps through (0 to 7). */
  arpLine: string;
  drums: Partial<Record<Drum, string>>;
  /** Root of each bar's chord, as scale degrees. */
  chords: number[];
  /** How much of the arpeggio and lead goes through the room (0 to 1). */
  wet: number;
  arpGain: number;
  leadGain: number;
}

const BANDS: Record<Kit, Band> = {
  meadow: {
    pad: 'pad',
    arp: 'guitar',
    lead: 'flute',
    arpLine: '0.2.4.2.5.4.2.4.',
    drums: { shaker: 'x.x.x.x.x.x.x.x.', kick: 'x.......x.......', rim: '....x.......x...' },
    chords: [0, 4, 5, 3],
    wet: 0.3,
    arpGain: 0.11,
    leadGain: 0.07,
  },
  candy: {
    pad: 'pad',
    arp: 'toy',
    lead: 'bell',
    arpLine: '0.4.2.4.0.5.2.4.',
    drums: { kick: 'x...x...x...x...', hat: '..x...x...x...x.', snare: '....x.......x...' },
    chords: [0, 1, 4, 0],
    wet: 0.22,
    arpGain: 0.06,
    leadGain: 0.06,
  },
  frozen: {
    pad: 'choir',
    arp: 'bell',
    lead: 'flute',
    arpLine: '0...4...2...5...',
    drums: { kick: 'x.........x.....', shaker: '....x.......x...' },
    chords: [0, 3, 6, 4],
    wet: 0.6,
    arpGain: 0.05,
    leadGain: 0.06,
  },
  clockwork: {
    pad: 'pad',
    arp: 'guitar',
    lead: 'mallet',
    arpLine: '0.02.0420.02.042',
    drums: { tick: 'x.x.x.x.x.x.x.x.', kick: 'x.....x.x.......', rim: '....x..x....x...' },
    chords: [0, 5, 3, 4],
    wet: 0.2,
    arpGain: 0.08,
    leadGain: 0.1,
  },
  space: {
    pad: 'choir',
    arp: 'synth',
    lead: 'bell',
    arpLine: '0.2.4.5.7.5.4.2.',
    drums: { kick: 'x.......x.......', hat: '....x.......x.x.' },
    chords: [0, 3, 4, 1],
    wet: 0.65,
    arpGain: 0.035,
    leadGain: 0.05,
  },
  sakura: {
    pad: 'pad',
    arp: 'koto',
    lead: 'flute',
    arpLine: '0...2.4.5...4.2.',
    drums: { taiko: 'x.......x..x....', rim: '......x.......x.' },
    chords: [0, 3, 4, 1],
    wet: 0.5,
    arpGain: 0.12,
    leadGain: 0.085,
  },
  lagoon: {
    pad: 'pad',
    arp: 'mallet',
    lead: 'steelpan',
    arpLine: '0..4..2.5..4..2.',
    drums: { shaker: 'x.xxx.xxx.xxx.xx', kick: 'x.....x.x.......', rim: '...x..x...x.x...' },
    chords: [0, 3, 4, 3],
    wet: 0.25,
    arpGain: 0.11,
    leadGain: 0.07,
  },
  temple: {
    pad: 'choir',
    arp: 'koto',
    lead: 'bell',
    arpLine: '0.....4...5.....',
    drums: { taiko: 'x...........x...', shaker: '........x.......' },
    chords: [0, 6, 3, 4],
    wet: 0.7,
    arpGain: 0.1,
    leadGain: 0.06,
  },
};

/**
 * A written song (v1.19) in place of the made-up tune, for worlds that have one. Bars are in
 * eighth notes; a melody note is [semitones above the song's middle C, eighths], `null` a rest.
 * Chords are [bass MIDI note, pad voicing as semitones above middle C].
 */
interface Song {
  bpm: number;
  /** MIDI note of the song's middle C. */
  root: number;
  /** Sections in play order; each is a list of bars. */
  form: string[];
  sections: Record<string, { chords: [number, number[]][]; tune: [number | null, number][][] }>;
}

// Meadow chords: C, G, Am, F, Em, Dm (bass note, voicing).
const C: [number, number[]] = [36, [0, 4, 7]];
const G: [number, number[]] = [43, [-1, 2, 7]];
const Am: [number, number[]] = [45, [0, 4, 9]];
const F: [number, number[]] = [41, [0, 5, 9]];
const Em: [number, number[]] = [40, [-1, 4, 7]];
const Dm: [number, number[]] = [38, [2, 5, 9]];

const SONGS: Partial<Record<Kit, Song>> = {
  /** "First Tee": a sunny folk tune. Verse, verse again with a new ending, a lifted middle, verse. */
  meadow: {
    bpm: 100,
    root: 72,
    form: ['A', 'A2', 'B', 'A3'],
    sections: {
      A: {
        chords: [C, G, Am, F, C, G, F, C],
        tune: [
          [
            [4, 2],
            [7, 2],
            [12, 3],
            [11, 1],
          ],
          [
            [14, 2],
            [11, 2],
            [7, 4],
          ],
          [
            [9, 2],
            [12, 2],
            [16, 3],
            [14, 1],
          ],
          [
            [12, 6],
            [null, 2],
          ],
          [
            [4, 2],
            [7, 2],
            [12, 2],
            [16, 2],
          ],
          [
            [14, 3],
            [12, 1],
            [11, 2],
            [14, 2],
          ],
          [
            [12, 2],
            [9, 2],
            [11, 2],
            [7, 2],
          ],
          [
            [12, 6],
            [null, 2],
          ],
        ],
      },
      A2: {
        chords: [C, G, Am, F, C, G, F, C],
        tune: [
          [
            [4, 2],
            [7, 2],
            [12, 3],
            [11, 1],
          ],
          [
            [14, 2],
            [11, 2],
            [7, 4],
          ],
          [
            [9, 2],
            [12, 2],
            [16, 3],
            [14, 1],
          ],
          [
            [12, 6],
            [null, 2],
          ],
          [
            [16, 2],
            [19, 2],
            [16, 2],
            [12, 2],
          ],
          [
            [14, 4],
            [11, 2],
            [14, 2],
          ],
          [
            [17, 2],
            [16, 2],
            [14, 2],
            [11, 2],
          ],
          [[12, 8]],
        ],
      },
      B: {
        chords: [F, G, Em, Am, F, G, Dm, G],
        tune: [
          [
            [17, 4],
            [16, 2],
            [14, 2],
          ],
          [
            [14, 4],
            [11, 4],
          ],
          [
            [16, 4],
            [14, 2],
            [11, 2],
          ],
          [
            [12, 6],
            [null, 2],
          ],
          [
            [9, 2],
            [12, 2],
            [17, 4],
          ],
          [
            [19, 4],
            [17, 2],
            [14, 2],
          ],
          [
            [17, 2],
            [14, 2],
            [12, 2],
            [9, 2],
          ],
          [
            [11, 4],
            [14, 2],
            [7, 2],
          ],
        ],
      },
      A3: {
        chords: [C, G, Am, F, C, G, F, C],
        tune: [
          [
            [4, 2],
            [7, 2],
            [12, 3],
            [11, 1],
          ],
          [
            [14, 2],
            [11, 2],
            [7, 4],
          ],
          [
            [9, 2],
            [12, 2],
            [16, 3],
            [14, 1],
          ],
          [
            [12, 6],
            [null, 2],
          ],
          [
            [4, 2],
            [7, 2],
            [12, 2],
            [16, 2],
          ],
          [
            [14, 3],
            [12, 1],
            [11, 2],
            [14, 2],
          ],
          [
            [12, 2],
            [9, 2],
            [11, 2],
            [7, 2],
          ],
          [[12, 8]],
        ],
      },
    },
  },
};

/** A song laid out bar by bar: chord, and the tune's notes by 16th step. */
interface SongBar {
  bass: number;
  voicing: number[];
  next: number;
  notes: Map<number, [number, number]>;
  /** Last bar of its section (the drums play a fill). */
  end: boolean;
}

function layOut(song: Song): SongBar[] {
  const bars: SongBar[] = [];
  for (const name of song.form) {
    const sec = song.sections[name];
    sec.chords.forEach(([bass, voicing], i) => {
      const notes = new Map<number, [number, number]>();
      let at = 0;
      for (const [p, len] of sec.tune[i]) {
        if (p !== null) notes.set(at * 2, [p, len * 2]);
        at += len;
      }
      bars.push({ bass, voicing, next: bass, notes, end: i === sec.chords.length - 1 });
    });
  }
  bars.forEach((b, i) => (b.next = bars[(i + 1) % bars.length].bass));
  return bars;
}

const SONG_BARS: Partial<Record<Kit, SongBar[]>> = Object.fromEntries(
  Object.entries(SONGS).map(([k, s]) => [k, layOut(s)]),
);

/** Wind (or the hum of space) behind the music: low-pass cut-off and loudness. */
const AIR: Record<Kit, [number, number]> = {
  meadow: [450, 0.05],
  candy: [450, 0.05],
  frozen: [700, 0.12],
  clockwork: [300, 0.05],
  space: [180, 0.2],
  sakura: [520, 0.06],
  lagoon: [620, 0.11],
  temple: [560, 0.13],
};

/** Notes of the tune in one bar, and how many bars a phrase of it lasts. */
const TUNE_STEPS = 8;
const PHRASE = 8;

/**
 * Procedural, layered background music + ambience. Every world has its own band (see BANDS), and
 * the tune is a short motif that comes back, answered and varied, so it is something to hum rather
 * than a string of random notes. Layers fade in with player count: 1 = pad, bass, arpeggio and a
 * quiet tune, 2 = fuller, 3 = + drums, 4 = everything. A lookahead scheduler keeps timing tight
 * regardless of frame rate.
 */
export class Music {
  private timer: number | null = null;
  private theme: Theme | null = null;
  private step = 0;
  private nextTime = 0;
  private readonly layerGains: GainNode[] = [];
  /** The arpeggio's and the tune's way into the room. */
  private readonly sends: GainNode[] = [];
  private readonly inst: Instruments;
  private ambience: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private seed = 1;
  private events = 1;
  private motif: (number | null)[] = [];
  private tunes = 0;
  /** Recorded classical music for worlds that have a track (see classical.ts). */
  readonly classical: ClassicalPlayer;
  private readonly classicalGain: GainNode;
  /** Worlds whose recording failed to load this session; they play the band instead. */
  private readonly noTrack = new Set<Theme['decorKit']>();

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: GainNode,
    private readonly noise: AudioBuffer,
  ) {
    this.inst = new Instruments(ctx, noise);
    this.classicalGain = ctx.createGain();
    this.classicalGain.connect(out);
    this.classical = new ClassicalPlayer(ctx, this.classicalGain);
    const room = ctx.createConvolver();
    room.buffer = makeRoom(ctx, 2.6);
    room.connect(out);
    for (let i = 0; i < 5; i++) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      this.layerGains.push(g);
      if (i !== 1 && i !== 3) continue;
      const send = ctx.createGain();
      send.gain.value = 0.3;
      g.connect(send).connect(room);
      this.sends.push(send);
    }
  }

  play(theme: Theme, layers: number): void {
    const before = this.theme;
    this.theme = theme;
    this.setLayers(layers);
    const kit = theme.decorKit;
    const track = this.noTrack.has(kit) ? undefined : CLASSICAL[kit];
    if (track) {
      // A recording plays in place of the band; the world's air stays underneath.
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
      if (before?.decorKit !== theme.decorKit || this.classical.playing !== track) {
        this.classical.play(track, () => {
          this.noTrack.add(kit);
          if (this.theme?.decorKit === kit) this.play(this.theme, layers);
        });
        this.stopAmbience();
        this.startAmbience(theme);
      }
      return;
    }
    this.classical.stop();
    if (before === theme && this.timer !== null) return;
    const band = BANDS[theme.decorKit];
    for (const s of this.sends) s.gain.setTargetAtTime(band.wet, this.ctx.currentTime, 0.5);
    // (Keep the tune going from hole to hole; a new world starts its own.)
    if (before?.decorKit !== theme.decorKit) this.restart();
    this.stopAmbience();
    this.startAmbience(theme);
    if (this.timer === null) {
      this.nextTime = this.ctx.currentTime + 0.1;
      this.restart();
      this.timer = window.setInterval(() => this.schedule(), 25);
    }
  }

  private restart(): void {
    this.step = 0;
    this.motif = [];
  }

  setLayers(n: number): void {
    const t = this.ctx.currentTime;
    // pad + bass, arpeggio, drums, tune, ambience
    const targets = [0.5, n >= 2 ? 0.75 : 0.5, n >= 3 ? 0.45 : 0.13, n >= 4 ? 0.8 : 0.5, 0.4];
    this.layerGains.forEach((g, i) => g.gain.setTargetAtTime(targets[i], t, 0.8));
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.theme = null;
    this.classical.stop();
    this.stopAmbience();
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private schedule(): void {
    if (!this.theme) return;
    const spb = 60 / (SONGS[this.theme.decorKit]?.bpm ?? this.theme.music.bpm) / 4; // 16th note
    // (A hidden tab's timer sleeps: carry on from now instead of playing everything missed.)
    if (this.nextTime < this.ctx.currentTime - 0.5) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime, spb);
      this.nextTime += spb;
      this.step++;
    }
    this.events = (this.events * 16807) % 2147483647;
    if (this.events / 2147483647 < 0.012) this.ambientEvent();
  }

  /** MIDI note of a scale degree (7 notes to the octave, or 5 on pentatonic worlds). */
  private note(degree: number, octave: number): number {
    const sc = SCALES[this.theme!.music.scale];
    const d = ((degree % sc.length) + sc.length) % sc.length;
    const o = Math.floor(degree / sc.length);
    return this.theme!.music.root + sc[d] + 12 * (octave + o);
  }

  /** The degree of a chord's nth tone, counting on into the next octaves. */
  private chordTone(chord: number, n: number): number {
    const size = SCALES[this.theme!.music.scale].length;
    const shape = size === 5 ? [0, 2, 3] : [0, 2, 4];
    return chord + shape[n % 3] + size * Math.floor(n / 3);
  }

  private drum(kind: Drum, t: number): void {
    const g = this.ctx.createGain();
    g.connect(this.layerGains[2]);
    if (kind === 'kick' || kind === 'taiko') {
      const deep = kind === 'taiko';
      const o = this.ctx.createOscillator();
      o.frequency.setValueAtTime(deep ? 105 : 130, t);
      o.frequency.exponentialRampToValueAtTime(deep ? 58 : 45, t + (deep ? 0.22 : 0.14));
      g.gain.setValueAtTime(deep ? 0.95 : 0.6, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (deep ? 0.6 : 0.22));
      o.connect(g);
      o.start(t);
      o.stop(t + (deep ? 0.65 : 0.25));
      if (!deep) return;
    }
    // [filter, frequency, seconds, loudness] (the taiko's is the stick on its skin)
    const [type, freq, dur, gain] = (
      {
        snare: ['bandpass', 1800, 0.14, 0.26],
        hat: ['highpass', 7000, 0.04, 0.11],
        shaker: ['bandpass', 6200, 0.06, 0.13],
        rim: ['bandpass', 2100, 0.035, 0.34],
        tick: ['bandpass', 4200, 0.015, 0.3],
        taiko: ['bandpass', 420, 0.07, 0.5],
        kick: ['lowpass', 100, 0.01, 0.01],
      } as const
    )[kind];
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const hit = this.ctx.createGain();
    hit.gain.setValueAtTime(gain, t);
    hit.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(hit).connect(this.layerGains[2]);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  /** A new motif: a bar of rhythm and shape, as steps above the chord's root (null = hold or rest). */
  private compose(): void {
    const m: (number | null)[] = [];
    let at = 1 + Math.floor(this.rand() * 3);
    for (let i = 0; i < TUNE_STEPS; i++) {
      const strong = i % 4 === 0;
      if (!strong && this.rand() < (i % 2 ? 0.55 : 0.22)) {
        m.push(null);
        continue;
      }
      m.push(at);
      // Mostly steps, now and then a leap that the next notes walk back from.
      const leap = this.rand() < 0.18 ? 2 : 1;
      at += (this.rand() < (at > 3 ? 0.25 : at < 1 ? 0.8 : 0.5) ? 1 : -1) * leap;
    }
    this.motif = m;
  }

  private playStep(step: number, t: number, spb: number): void {
    const kit = this.theme!.decorKit;
    if (SONGS[kit]) return this.playSong(SONGS[kit], SONG_BARS[kit]!, step, t, spb);
    const band = BANDS[kit];
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const chord = band.chords[bar % band.chords.length];
    const night = this.theme!.mood === 'night';
    if (s === 0) {
      for (const n of [0, 1, 2])
        this.inst.play(
          band.pad,
          this.note(this.chordTone(chord, n), 0),
          t,
          spb * 16,
          0.035,
          this.layerGains[0],
        );
      if (bar % (PHRASE * 2) === 0) {
        this.seed = 1 + ((this.tunes++ * 7919 + this.theme!.music.root * 131) % 2147483000);
        // (Small seeds make small first numbers: spin it up.)
        for (let i = 0; i < 4; i++) this.rand();
        this.compose();
      }
    }
    const bass = (n: number, len: number, gain: number): void => {
      const m = this.note(this.chordTone(chord, n), -2);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(this.layerGains[0]);
      o.start(t);
      o.stop(t + len + 0.05);
    };
    if (s === 0 || s === 8) bass(0, spb * 6, 0.22);
    if (s === 14 && bar % 2) bass(2, spb * 2, 0.11);

    // Arpeggio, its loudness breathing with the beat.
    const a = band.arpLine[s];
    if (a !== '.') {
      const soft = (s % 4 === 0 ? 1 : 0.72) * (0.88 + this.rand() * 0.2) * (night ? 0.75 : 1);
      const midi = this.note(this.chordTone(chord, Number(a)), 0);
      this.inst.play(band.arp, midi, t, spb * 2, band.arpGain * soft, this.layerGains[1]);
    }
    for (const [kind, line] of Object.entries(band.drums) as [Drum, string][])
      if (line[s] === 'x') this.drum(kind, t);

    // The tune: played for one phrase, silent for the next. Call, answer, call, close on the root.
    if (Math.floor(bar / PHRASE) % 2 === 1 || s % 2) return;
    const i = s / 2;
    const part = bar % 4;
    if (part === 3 && i > 0) return;
    let n = this.motif[i];
    if (n === null || n === undefined) return;
    if (part === 1 && i >= 4) n += 1;
    const strong = i % 4 === 0;
    const degree =
      part === 3 ? this.chordTone(chord, 0) : strong ? this.chordTone(chord, Math.abs(n) % 4) : chord + n;
    let hold = 1;
    while (i + hold < TUNE_STEPS && (this.motif[i + hold] ?? null) === null) hold++;
    const len = spb * 2 * (part === 3 ? 6 : hold) * 0.96;
    this.inst.play(
      band.lead,
      this.note(degree, 1),
      t,
      len,
      band.leadGain * (strong ? 1 : 0.8),
      this.layerGains[3],
    );
  }

  /** One 16th step of a written song: pad, bass, picked guitar, drums and the tune. */
  private playSong(song: Song, bars: SongBar[], step: number, t: number, spb: number): void {
    const band = BANDS[this.theme!.decorKit];
    const n = Math.floor(step / 16);
    const bar = bars[n % bars.length];
    const pass = Math.floor(n / bars.length);
    const s = step % 16;
    const night = this.theme!.mood === 'night';
    const c = song.root - 12;
    if (s === 0)
      for (const v of bar.voicing) this.inst.play(band.pad, c + v, t, spb * 16, 0.03, this.layerGains[0]);

    // Bass: root on one, fifth on three, and a step walking into the next chord.
    const bass = (m: number, len: number, gain: number): void => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(this.layerGains[0]);
      o.start(t);
      o.stop(t + len + 0.05);
    };
    if (s === 0) bass(bar.bass, spb * 7, 0.18);
    if (s === 8) bass(bar.bass + 7, spb * 5, 0.12);
    if (s === 14 && bar.next !== bar.bass) bass(bar.next + (bar.next > bar.bass ? -2 : 2), spb * 2, 0.09);

    // Guitar, finger-picked: thumb on the low notes, fingers on the chord above.
    const [lo, mid, hi] = bar.voicing.map((v) => c + v);
    const pick: Record<number, number> = {
      0: lo - 12,
      2: hi,
      4: mid,
      6: mid + 12,
      8: lo - 5,
      10: hi,
      11: mid,
      12: lo - 12,
      14: hi,
    };
    if (pick[s] !== undefined) {
      const soft = (s % 4 === 0 ? 0.85 : 0.6) * (0.9 + this.rand() * 0.18) * (night ? 0.75 : 1);
      this.inst.play(band.arp, pick[s], t, spb * 2, band.arpGain * soft, this.layerGains[1]);
    }

    // Shaker on the eighths, kick on one and three, rim on two and four, a fill at each section's end.
    const fill = bar.end;
    if (s % 2 === 0) this.drum('shaker', t);
    if (s === 0 || s === 8 || (fill && (s === 12 || s === 14))) this.drum('kick', t);
    if (s === 4 || s === 12 || (fill && (s === 13 || s === 15))) this.drum('rim', t);

    // The tune: flute the first time round, then the flute with a mallet an octave above.
    const note = bar.notes.get(s);
    if (!note) return;
    const [p, len] = note;
    const dur = spb * len * 0.96;
    const strong = s % 8 === 0;
    this.inst.play(band.lead, song.root + p, t, dur, band.leadGain * (strong ? 1 : 0.82), this.layerGains[3]);
    if (pass % 2 === 1) this.inst.play('mallet', song.root + p + 12, t, dur, 0.035, this.layerGains[3]);
  }

  // ------------------------------------------------------------------------------------------
  // Ambience
  // ------------------------------------------------------------------------------------------

  private startAmbience(theme: Theme): void {
    const storm = theme.mood === 'storm';
    const [cut, loud] = storm ? [2600, 0.16] : AIR[theme.decorKit];
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    f.type = 'lowpass';
    f.frequency.value = cut;
    g.gain.value = loud;
    src.connect(f).connect(g);
    g.connect(this.layerGains[4]);
    src.start();
    // Waves on the lagoon and gusts at the temple: the same noise, swelling slowly.
    if (!storm && (theme.decorKit === 'lagoon' || theme.decorKit === 'temple')) {
      const lfo = this.ctx.createOscillator();
      const depth = this.ctx.createGain();
      lfo.frequency.value = theme.decorKit === 'lagoon' ? 0.13 : 0.07;
      depth.gain.value = loud * 0.75;
      lfo.connect(depth).connect(g.gain);
      lfo.start();
      src.onended = () => lfo.stop();
    }
    this.ambience = { src, gain: g };
  }

  private stopAmbience(): void {
    if (!this.ambience) return;
    this.ambience.src.stop();
    this.ambience.gain.disconnect();
    this.ambience = null;
  }

  /** Occasional ambient flourish: birdsong, chimes, ticks, bleeps. */
  private ambientEvent(): void {
    if (!this.theme) return;
    const start = this.ctx.currentTime + 0.05;
    const { decorKit: kit, mood } = this.theme;
    const chirp = (
      f: number,
      d: number,
      type: OscillatorType,
      gain: number,
      slide: number,
      wait = 0,
    ): void => {
      const t = start + wait;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(this.layerGains[4]);
      o.start(t);
      o.stop(t + d + 0.05);
    };
    const r = Math.random();
    const green = kit === 'meadow' || kit === 'sakura' || kit === 'lagoon' || kit === 'temple';
    if (mood === 'storm') return;
    // Crickets after dark.
    if (green && (mood === 'night' || mood === 'dusk'))
      for (let i = 0; i < 6; i++) chirp(4300 + r * 300, 0.035, 'sine', 0.018, 1, i * 0.06);
    else if (kit === 'meadow')
      for (let i = 0; i < 3; i++) chirp(2600 + Math.random() * 900, 0.08, 'sine', 0.05, 1.4, i * 0.11);
    else if (kit === 'sakura') {
      // A bush warbler: one long note, then a quick flick up and down.
      chirp(1750, 0.75, 'sine', 0.028, 1.01);
      chirp(2300, 0.09, 'sine', 0.045, 1.35, 0.78);
      chirp(3000, 0.16, 'sine', 0.04, 0.72, 0.9);
    } else if (kit === 'lagoon')
      for (let i = 0; i < 3; i++) chirp(1500 - i * 90, 0.2, 'triangle', 0.022, 0.72, i * 0.26);
    else if (kit === 'temple') {
      const f = [523, 587, 784][Math.floor(r * 3)];
      chirp(f, 3.2, 'sine', 0.035, 1);
      chirp(f * 2.76, 1.4, 'sine', 0.012, 1);
    } else if (kit === 'candy') chirp(1568 + Math.random() * 400, 0.6, 'sine', 0.04, 1);
    else if (kit === 'clockwork') for (let i = 0; i < 4; i++) chirp(1800, 0.02, 'square', 0.03, 1, i * 0.5);
    else if (kit === 'space') chirp(300 + Math.random() * 600, 0.5, 'sine', 0.04, 2.5);
    else chirp(1300, 1.2, 'sine', 0.02, 1.02);
  }
}
