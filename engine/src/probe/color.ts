/**
 * Colour maths for the probe. Contrast follows WCAG 2, and repairs are made in OKLCH
 * so a colour keeps its hue while it gets darker or lighter.
 */

export type Rgba = [number, number, number, number];

const cache = new Map<string, Rgba>();
let pen: OffscreenCanvasRenderingContext2D | null = null;

/** Reads any CSS colour the browser understands, including oklch() and color-mix(). */
export function parseColor(css: string): Rgba {
  const known = cache.get(css);
  if (known) return known;
  let value: Rgba | null = null;
  const plain = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(css);
  if (/^#[\da-f]{6}$/i.test(css)) {
    value = [parseInt(css.slice(1, 3), 16), parseInt(css.slice(3, 5), 16), parseInt(css.slice(5, 7), 16), 1];
  } else if (plain) {
    const alpha = plain[4] === undefined ? 1 : Number(plain[4]) / (plain[5] ? 100 : 1);
    value = [Number(plain[1]), Number(plain[2]), Number(plain[3]), alpha];
  } else {
    pen ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    if (pen) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = '#000';
      pen.fillStyle = css;
      pen.fillRect(0, 0, 1, 1);
      const d = pen.getImageData(0, 0, 1, 1).data;
      value = [d[0]!, d[1]!, d[2]!, d[3]! / 255];
    }
  }
  value ??= [0, 0, 0, 1];
  cache.set(css, value);
  return value;
}

/** Lays a colour with transparency over a solid one. */
export function over(top: Rgba, below: Rgba): Rgba {
  const a = top[3];
  return [
    top[0] * a + below[0] * (1 - a),
    top[1] * a + below[1] * (1 - a),
    top[2] * a + below[2] * (1 - a),
    1,
  ];
}

const linear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export const luminance = (c: Rgba): number =>
  0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);

export function contrast(a: Rgba, b: Rgba): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const hex = (c: Rgba): string =>
  '#' +
  [c[0], c[1], c[2]]
    .map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0'))
    .join('');

/** Lightness from 0 to 1, colourfulness, and the angle on the colour wheel in radians. */
export type Oklch = [number, number, number];

export function toOklch(c: Rgba): Oklch {
  const r = linear(c[0]);
  const g = linear(c[1]);
  const b = linear(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

export function fromOklch([L, C, h]: Oklch): Rgba {
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const back = (v: number): number => {
    const c = Math.min(1, Math.max(0, v));
    return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  };
  return [
    back(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    back(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    back(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    1,
  ];
}

/** How colourful a colour is: 0 for greys, about 0.3 for the strongest tones. */
export const chroma = (c: Rgba): number => toOklch(c)[1];

/**
 * Moves `color` away from `against` until the pair reaches `target`.
 * Returns null when even black or white would not be enough.
 */
export function pushApart(color: Rgba, against: Rgba, target: number, leastChroma = 0): Rgba | null {
  const goal = target + 0.25;
  const [L, ownChroma, h] = toOklch(over(color, against));
  const C = Math.max(ownChroma, leastChroma);
  const lighter = luminance(against) < 0.18;
  for (let step = 0; step <= 50; step++) {
    const next = lighter ? L + (1 - L) * (step / 50) : L * (1 - step / 50);
    // Very light and very dark colours cannot carry much chroma; let it fade with the distance moved.
    const tried = fromOklch([next, C * (1 - 0.35 * (step / 50)), h]);
    const rounded = parseColor(hex(tried));
    if (contrast(rounded, against) >= goal) return rounded;
  }
  return null;
}
