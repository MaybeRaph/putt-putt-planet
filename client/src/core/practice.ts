/** Small pieces of the lobby's practice green that need no scene (see PlayScene). */

/** A joining ball falls, bounces once and settles in this long. */
export const DROP_SECONDS = 0.8;
const FALL = 0.55;

/** Height above its resting place, `t` seconds after a ball appears. */
export function dropHeight(t: number): number {
  if (t >= DROP_SECONDS) return 0;
  if (t < FALL) return 2.4 * (1 - (t / FALL) ** 2);
  return 0.22 * Math.sin((Math.PI * (t - FALL)) / (DROP_SECONDS - FALL));
}

/**
 * Camera view offset [x, y] that centres the course in what the lobby panel leaves free: a panel
 * down the right side shifts the picture left, one along the bottom shifts it up.
 */
export function viewShift(
  width: number,
  height: number,
  panel: { left: number; top: number; width: number; height: number } | null,
): [number, number] {
  if (!panel || !panel.width) return [0, 0];
  if (panel.width < width * 0.7) return [Math.round((width - panel.left) / 2), 0];
  return [0, Math.round((height - panel.top) / 2)];
}
