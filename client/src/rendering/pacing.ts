/**
 * Half-rate VSync. A browser always syncs to the monitor, so 'Full' VSync is simply drawing every
 * frame it offers. On a fast screen a GPU that needs nearly a refresh per frame can't keep every
 * one, so frames land 8, 17, 8, 25 ms apart: a high average frame rate that still looks like
 * stutter. Half rate draws every other refresh of a 120 or 144 Hz screen instead (60 or 72 fps),
 * evenly spaced.
 *
 * The screen's own rate is never guessed: browsers tick on clocks that don't match it (4 ms steps
 * on a 120 Hz screen here). A frame is drawn once about 16.7 ms have passed since the last one, up
 * to half a browser tick early, so it lands on whole ticks: 60 fps at 120 (or 240) Hz, 72 at 144,
 * and no change at all on a 60 Hz screen.
 */

const LOCKED = 1 / 60;

export class FramePacer {
  /** True on half-rate VSync. */
  capped = false;
  private acc = 0;
  /** Recent gaps between browser frames (s): their short end is the browser's tick. */
  private readonly gaps: number[] = [];

  /**
   * Called once a browser frame with the real time since the last one (s). Returns the time to
   * advance the game by, or 0 to skip this one (draw nothing).
   */
  tick(gap: number): number {
    if (gap > 0.002 && gap < 0.05) {
      this.gaps.push(gap);
      if (this.gaps.length > 60) this.gaps.shift();
    }
    this.acc += gap;
    if (this.capped && this.acc < LOCKED - this.browserTick() / 2) return 0;
    const dt = this.acc;
    this.acc = 0;
    return dt;
  }

  private browserTick(): number {
    if (this.gaps.length < 10) return 1 / 120;
    const s = this.gaps.slice().sort((a, b) => a - b);
    return Math.min(1 / 60, s[Math.floor(s.length * 0.1)]);
  }
}
