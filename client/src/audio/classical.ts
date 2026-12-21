import type { Theme } from '@ppp/shared';

import meadow from './music/meadow-vivaldi-spring.ogg';
import candy from './music/candy-vivaldi-mandolins.ogg';
import frozen from './music/frozen-vivaldi-winter.ogg';
import clockwork from './music/clockwork-beethoven-eroica-scherzo.ogg';
import space from './music/space-debussy-clair-de-lune.ogg';
import sakura from './music/sakura-satie-gymnopedie.ogg';
import lagoon from './music/lagoon-mendelssohn-hebrides.ogg';
import temple from './music/temple-grieg-morning-mood.ogg';

/**
 * Recorded classical music for each world (v1.20.1), in place of the made-up band. All are public
 * domain recordings from Wikimedia Commons: Vivaldi's Spring, Concerto for 2 Mandolins RV 532 and
 * Winter (The Modena Chamber Orchestra), Beethoven's "Eroica" Scherzo (Musopen Symphony),
 * Debussy's Clair de lune (Laurens Goedhart), Satie's Gymnopedie No. 1 (Robin Alciatore),
 * Mendelssohn's Hebrides (its first four minutes) and Grieg's Morning Mood (Musopen Symphony).
 * Each is turned into a seamless loop when it loads (see makeLoop). Worlds without one, and any
 * whose track fails to load, keep the band.
 */
export const CLASSICAL: Partial<Record<Theme['decorKit'], string>> = {
  meadow,
  candy,
  frozen,
  clockwork,
  space,
  sakura,
  lagoon,
  temple,
};

/** How long the end of a piece fades into its opening, in seconds. */
const XFADE = 4;
/**
 * Loudness every track is brought to (gated RMS of its loud passages, see loudness), so worlds
 * sound about equally loud. About half of what the first preview used.
 */
const TARGET_LOUDNESS = 0.044;
/** Fade in when a world's track starts, and out when it leaves, in seconds. */
const FADE_IN = 0.5;
const FADE_OUT = 0.7;
/** Decoded tracks kept in memory (decoded audio is large; compressed files are all kept). */
const KEEP_DECODED = 3;

const files = new Map<string, Promise<ArrayBuffer>>();
const decoded = new Map<string, Promise<AudioBuffer>>();

/** The compressed file, downloaded once. */
function fetchFile(url: string): Promise<ArrayBuffer> {
  let p = files.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`music ${r.status}`);
      return r.arrayBuffer();
    });
    p.catch(() => files.delete(url));
    files.set(url, p);
  }
  return p;
}

/** Download every world's track in the background, one at a time, so a new world starts fast. */
export async function prefetchAll(first?: string): Promise<void> {
  const urls = Object.values(CLASSICAL) as string[];
  if (first) urls.sort((a, b) => (a === first ? -1 : b === first ? 1 : 0));
  for (const u of urls) await fetchFile(u).catch(() => undefined);
}

/** Fetch, decode and loop-prepare a track; recent ones are reused. */
export function loadLoop(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  let p = decoded.get(url);
  if (p) {
    decoded.delete(url); // (move to the back: most recently used)
    decoded.set(url, p);
    return p;
  }
  // decodeAudioData takes the bytes over, so give it a copy and keep the file.
  p = fetchFile(url)
    .then((b) => ctx.decodeAudioData(b.slice(0)))
    .then((buf) => makeLoop(ctx, buf));
  p.catch(() => decoded.delete(url));
  decoded.set(url, p);
  while (decoded.size > KEEP_DECODED) decoded.delete(decoded.keys().next().value as string);
  return p;
}

/**
 * How loud a passage sounds, roughly as loudness meters measure it: bass is turned down (it
 * sounds quieter than it measures), the audio is cut into 0.4 s blocks, near-silent blocks and
 * those far quieter than the rest are ignored, and the rest are averaged. So a soft piano piece
 * and a full orchestra come out level by how they sound when they are playing, not by their
 * pauses.
 */
export function loudness(data: Float32Array[], start: number, end: number, rate: number): number {
  const block = Math.floor(rate * 0.4);
  const k = Math.exp((-2 * Math.PI * 150) / rate); // one-pole high-pass at about 150 Hz
  const energies: number[] = [];
  const prevIn = data.map(() => 0);
  const prevOut = data.map(() => 0);
  let sum = 0;
  let count = 0;
  for (let i = start; i < end; i++) {
    for (let c = 0; c < data.length; c++) {
      const x = data[c][i];
      const y = k * (prevOut[c] + x - prevIn[c]);
      prevIn[c] = x;
      prevOut[c] = y;
      sum += y * y;
    }
    if (++count === block) {
      energies.push(sum / (block * data.length));
      sum = 0;
      count = 0;
    }
  }
  const loudEnough = energies.filter((e) => e > 1e-7); // above about -70 dB
  if (!loudEnough.length) return 1;
  const mean = loudEnough.reduce((a, e) => a + e, 0) / loudEnough.length;
  const gated = loudEnough.filter((e) => e > mean / 10); // within 10 dB of the average
  return Math.sqrt(gated.reduce((a, e) => a + e, 0) / gated.length);
}

/**
 * Trims silence off both ends, then overlaps the last XFADE seconds onto the first with an
 * equal-power crossfade. Looping the result from 0 to its end is seamless: its last sample runs
 * straight into the piece's ending, which then fades into the opening.
 */
export function makeLoop(ctx: BaseAudioContext, src: AudioBuffer): AudioBuffer {
  const ch = src.numberOfChannels;
  const data = Array.from({ length: ch }, (_, c) => src.getChannelData(c));
  const loud = (i: number) => {
    let m = 0;
    for (const d of data) m = Math.max(m, Math.abs(d[i]));
    return m;
  };
  const quiet = 0.004; // about -48 dB
  let a = 0;
  while (a < src.length - 1 && loud(a) < quiet) a++;
  let b = src.length - 1;
  while (b > a && loud(b) < quiet) b--;
  const n = b - a + 1;
  const x = Math.min(Math.floor(XFADE * src.sampleRate), Math.floor(n / 4));
  const len = n - x;
  let peak = 0;
  for (const d of data) for (let i = a; i <= b; i++) peak = Math.max(peak, Math.abs(d[i]));
  // Level by loudness, but never so far that the loudest moment would clip.
  const gain = Math.min(TARGET_LOUDNESS / loudness(data, a, b + 1, src.sampleRate), 0.95 / (peak || 1));
  const out = ctx.createBuffer(ch, len, src.sampleRate);
  for (let c = 0; c < ch; c++) {
    const d = data[c];
    const o = out.getChannelData(c);
    for (let i = 0; i < len; i++) o[i] = d[a + i] * gain;
    for (let i = 0; i < x; i++) {
      const t = (i / x) * (Math.PI / 2);
      o[i] = d[a + i] * gain * Math.sin(t) + d[a + len + i] * gain * Math.cos(t);
    }
  }
  return out;
}

/** Plays one looped track at a time, crossfading between worlds. */
export class ClassicalPlayer {
  private cur: { src: AudioBufferSourceNode; gain: GainNode; url: string } | null = null;
  private want: string | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
  ) {}

  get playing(): string | null {
    return this.want;
  }

  private prefetched = false;

  play(url: string, onFail?: () => void): void {
    if (this.want === url) return;
    this.want = url;
    if (!this.prefetched) {
      this.prefetched = true;
      void prefetchAll(url);
    }
    void loadLoop(this.ctx, url)
      .then((buf) => {
        if (this.want !== url) return;
        this.fadeOut();
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const gain = this.ctx.createGain();
        const t = this.ctx.currentTime;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(1, t + FADE_IN);
        src.connect(gain).connect(this.out);
        src.start(t);
        this.cur = { src, gain, url };
      })
      .catch((e) => {
        console.warn('[classical] could not load', url, e);
        if (this.want !== url) return;
        this.want = null;
        onFail?.();
      });
  }

  stop(): void {
    this.want = null;
    this.fadeOut();
  }

  private fadeOut(): void {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    const t = this.ctx.currentTime;
    c.gain.gain.cancelScheduledValues(t);
    c.gain.gain.setValueAtTime(c.gain.gain.value, t);
    c.gain.gain.linearRampToValueAtTime(0, t + FADE_OUT);
    c.src.stop(t + FADE_OUT + 0.05);
  }
}
