/**
 * The game's own icon set (v1.14 UI prototype). Emoji draw differently on every system (and
 * not at all on some Windows fonts), so everything the UI repeats has a drawn icon instead:
 * one stroke weight, rounded ends, filled where a solid shape reads better at 16 px.
 */

const NS = 'http://www.w3.org/2000/svg';

/** 24x24 path data. Filled shapes start with 'F:'. */
const PATHS: Record<string, string[]> = {
  coin: [
    'F:M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z',
    'M12 6.5v11M9.2 9.3c.6-1.2 1.6-1.8 2.8-1.8 1.7 0 2.8 1 2.8 2.2 0 2.9-5.6 1.7-5.6 4.6 0 1.3 1.2 2.2 2.8 2.2 1.3 0 2.3-.6 2.8-1.7',
  ],
  dust: [
    'F:M12 2l2.3 6.2L21 10l-6.7 1.8L12 18l-2.3-6.2L3 10l6.7-1.8Z',
    'F:M19 15l.9 2.1 2.1.9-2.1.9L19 21l-.9-2.1-2.1-.9 2.1-.9Z',
  ],
  star: ['F:M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9Z'],
  back: ['M15 5l-7 7 7 7'],
  left: ['M15 5l-7 7 7 7'],
  right: ['M9 5l7 7-7 7'],
  gear: [
    'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
    'M19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.7 7.7 0 0 1-2 1.2L14.8 21h-4l-.3-2.4a7.7 7.7 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-2.4L4.6 9.9l2-3.4 1.9.7a7.7 7.7 0 0 1 2-1.2L10.8 3.6h4l.3 2.4a7.7 7.7 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 2.4Z',
  ],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  lock: [
    'F:M6 10h12a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 6 10Z',
    'M8 10V7.5a4 4 0 0 1 8 0V10',
  ],
  play: ['F:M7 4.5v15l12.5-7.5Z'],
  card: ['M5 3.5h14v17H5Z', 'M8.5 8h7M8.5 12h7M8.5 16h4'],
  camera: ['M4 7.5h3.5L9 5h6l1.5 2.5H20v11.5H4Z', 'M12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z'],
  people: [
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
    'M2.5 20c.5-3.6 3.1-5.5 6.5-5.5s6 1.9 6.5 5.5',
    'M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2',
  ],
  door: ['M5 21V4h9v17', 'M14 6h5v15', 'M11 12.5v.5'],
  bag: ['M5 8h14l-1.2 12H6.2Z', 'M9 8V6.5a3 3 0 0 1 6 0V8'],
  trophy: [
    'M7 4h10v5a5 5 0 0 1-10 0Z',
    'M7 6H4v1.5A3 3 0 0 0 7 10.5M17 6h3v1.5a3 3 0 0 1-3 3',
    'M12 14v3.5M8.5 20.5h7l-1-3h-5Z',
  ],
  flag: ['M6 21V3.5', 'F:M6 4h11l-2.5 3.8L17 11.5H6Z'],
  sparkle: ['F:M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6Z'],
  eye: [
    'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z',
    'M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z',
  ],
  sound: ['F:M4 9.5h3.5L12 5.5v13l-4.5-4H4Z', 'M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11'],
  monitor: ['M3.5 5h17v11h-17Z', 'M9 20h6M12 16v4'],
  hand: [
    'M12 3.5a1.5 1.5 0 0 1 3 0V11M15 6.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7c-2.5 0-4.2-1.1-5.6-3.1L3.4 15a1.6 1.6 0 0 1 2.6-1.8L8 15.5V6a1.5 1.5 0 0 1 3 0v5M12 3.5V11',
  ],
  keyboard: ['M2.5 6.5h19v11h-19Z', 'M6 10h.5M9.5 10h.5M13 10h.5M16.5 10h1.5M7 14h10'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M4 21c.7-4.2 3.8-6.5 8-6.5s7.3 2.3 8 6.5'],
  home: ['M3.5 11L12 4l8.5 7', 'M6 9.5V20h12V9.5', 'M10 20v-5h4v5'],
  link: [
    'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1',
    'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  ],
  wifi: [
    'M2.5 9a14 14 0 0 1 19 0',
    'M5.5 12.5a9.5 9.5 0 0 1 13 0',
    'M8.7 16a5 5 0 0 1 6.6 0',
    'F:M12 18.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2Z',
  ],
  globe: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    'M3 12h18',
    'M12 3c2.6 2.5 3.8 5.5 3.8 9s-1.2 6.5-3.8 9c-2.6-2.5-3.8-5.5-3.8-9S9.4 5.5 12 3Z',
  ],
  key: ['M7.5 11.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'M10.3 12.7L20 3', 'M16.5 6.5L19 9', 'M14 9l2 2'],
  gem: ['M7 4h10l4 5-9 11L3 9Z', 'M3 9h18', 'M8.5 9L12 20l3.5-11', 'M9.5 4l-1 5M14.5 4l1 5'],
  ball: ['F:M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z'],
  gift: [
    'M4 9h16v4H4Z',
    'M5.5 13v7.5h13V13',
    'M12 9v11.5',
    'M12 9c-1-3-5-4.5-5.5-2S10 9 12 9c2 0 6-1 5.5-2.9S13 6 12 9Z',
  ],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7v5l3.5 2'],
  refresh: [
    'M20 11a8 8 0 0 0-14.3-4.6L4 8',
    'M4 3.5V8h4.5',
    'M4 13a8 8 0 0 0 14.3 4.6L20 16',
    'M20 20.5V16h-4.5',
  ],
  map: ['M3.5 6l5.5-2 6 2 5.5-2v14l-5.5 2-6-2-5.5 2Z', 'M9 4v14M15 6v14'],
  medal: [
    'M7.5 3l3 6M16.5 3l-3 6',
    'M12 9a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z',
    'F:M12 12.2l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3Z',
  ],
  case: ['M3.5 8h17v11.5h-17Z', 'M9 8V5.5h6V8', 'M3.5 12.5h17', 'M10.5 12.5v2h3v-2'],
  drop: ['M12 3.5c3 4 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.3 3-6.5 6-10.5Z'],
  target: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z',
    'F:M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
  ],
  club: ['M15.5 3l-6 15', 'M9.5 18H4.5v2.5h6.5Z'],
  bounce: ['M3 6l6 12 5-8 7 10'],
  mail: ['M3.5 6h17v12h-17Z', 'M3.5 6.5l8.5 7 8.5-7'],
  plus: ['M12 5v14M5 12h14'],
  close: ['M6.5 6.5l11 11M17.5 6.5l-11 11'],
  crown: ['F:M3.5 8l4.6 3.6L12 5l3.9 6.6L20.5 8l-1.8 10.5H5.3Z'],
  heart: ['F:M12 20.5s-8-4.9-8-10.6A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.9c0 5.7-8 10.6-8 10.6Z'],
  calendar: [
    'F:M5 5.5h14A1.5 1.5 0 0 1 20.5 7v3h-17V7A1.5 1.5 0 0 1 5 5.5Z',
    'M3.5 10v8.5A1.5 1.5 0 0 0 5 20h14a1.5 1.5 0 0 0 1.5-1.5V10M8 3.5v4M16 3.5v4',
  ],
  down: ['M5 9l7 7 7-7'],
};

/** An inline SVG icon, `size` px square, coloured by `currentColor`. */
export function icon(name: keyof typeof PATHS | string, size = 18, cls = ''): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `ic ic-${name} ${cls}`.trim());
  for (const d of PATHS[name] ?? []) {
    const p = document.createElementNS(NS, 'path');
    const filled = d.startsWith('F:');
    p.setAttribute('d', filled ? d.slice(2) : d);
    if (filled) p.setAttribute('class', 'fill');
    svg.append(p);
  }
  return svg;
}

export const ICONS = Object.keys(PATHS);
