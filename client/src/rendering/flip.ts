/**
 * Wrong Golf, Upside Down: the whole picture is turned over (see PlayScene), so whatever puts
 * something on the screen by hand, or reads a point from it, has to turn over with it.
 */
let over = false;
export const setOver = (on: boolean): void => void (over = on);
export const isOver = (): boolean => over;
/** 1, or -1 while the picture is upside down. */
export const upward = (): 1 | -1 => (over ? -1 : 1);
