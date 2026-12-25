/**
 * The page through other eyes: for people who mix up red and green, and for everybody whose
 * connection drops before the big photo has arrived.
 */
import { chroma, contrast, hex, luminance, over, parseColor, pushApart, type Rgba } from './color';
import type { ColourPair } from './contract';
import type { Spotted } from './design';
import { backdrop, find, isSeen, looksLikeButton, ownText, words } from './dom';

const linear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const display = (v: number): number => {
  const c = Math.min(1, Math.max(0, v));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
};

/** How colours arrive when the green or the red cones are missing. Machado, Oliveira and Fernandes, 2009. */
const EYES = {
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
} as const;

export function seenBy(eye: keyof typeof EYES, c: Rgba): Rgba {
  const m = EYES[eye];
  const [r, g, b] = [linear(c[0]), linear(c[1]), linear(c[2])];
  return [display(m[0] * r + m[1] * g + m[2] * b), display(m[3] * r + m[4] * g + m[5] * b), display(m[6] * r + m[7] * g + m[8] * b), 1];
}

/** How different two colours look, on a scale where 2 is hardly visible and 20 is plain to see. */
export function apart(a: Rgba, b: Rgba): number {
  const lab = (c: Rgba): [number, number, number] => {
    const [r, g, bl] = [linear(c[0]), linear(c[1]), linear(c[2])];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const [p, q] = [lab(a), lab(b)];
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Colours that carry a meaning on this page and turn into one for some visitors. */
export function colourPairs(): ColourPair[] {
  interface Use {
    el: Element;
    text: string;
  }
  const used = new Map<string, { color: Rgba; uses: Use[]; weight: number }>();
  let at: Element = document.body;
  const note = (color: Rgba, text: string, weight: number): void => {
    if (color[3] < 0.6 || chroma(color) < 0.06) return;
    const key = hex(color);
    const known = used.get(key) ?? { color, uses: [], weight: 0 };
    known.weight += weight;
    if (known.uses.length < 30) known.uses.push({ el: at, text });
    used.set(key, known);
  };
  /** Two colours matter most where they stand side by side, in one table or one list. */
  const together = (a: Use[], b: Use[]): [string, string] => {
    for (const like of [true, false]) {
      for (const x of a) {
        const holder = x.el.closest('table, ul, ol, dl, form, section');
        const y = holder && b.find((u) => holder.contains(u.el) && (!like || u.el.tagName === x.el.tagName));
        if (y) return [x.text, y.text];
      }
    }
    return [a[0]!.text, b[0]!.text];
  };
  for (const el of [...document.body.querySelectorAll('*')].slice(0, 1200)) {
    if (!isSeen(el) || el.closest('svg')) continue;
    at = el;
    const style = getComputedStyle(el);
    const text = ownText(el);
    if (looksLikeButton(el)) note(parseColor(style.backgroundColor), `the button “${words(el).slice(0, 24)}”`, 400);
    else if (text && el.matches('a[href]')) note(parseColor(style.color), 'links', 120);
    else if (text.length > 1 && text.length < 60) note(parseColor(style.color), `“${text.slice(0, 24)}”`, 20);
  }
  const all = [...used.values()].sort((a, b) => b.weight - a.weight).slice(0, 12);
  const pairs: (ColourPair & { gap: number })[] = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i]!, all[j]!];
      if (apart(a.color, b.color) < 11) continue;
      for (const eye of ['deutan', 'protan'] as const) {
        const [x, y] = [seenBy(eye, a.color), seenBy(eye, b.color)];
        const gap = apart(x, y);
        if (gap > 5) continue;
        pairs.push({ a: hex(a.color), b: hex(b.color), seen: [hex(x), hex(y)], use: together(a.uses, b.uses), gap });
        break;
      }
    }
  }
  return pairs.sort((a, b) => a.gap - b.gap).slice(0, 3).map(({ gap: _, ...pair }) => pair);
}

/** Links inside a text that only their colour gives away. */
export function hiddenLinks(): Spotted[] {
  const out: Spotted[] = [];
  for (const el of document.querySelectorAll('p a[href], li a[href], td a[href], dd a[href]')) {
    const holder = el.parentElement!;
    if (out.length > 8 || ownText(holder).length < 20 || !ownText(el) || el.closest('nav, footer, header') || looksLikeButton(el) || !isSeen(el)) continue;
    const [link, text] = [getComputedStyle(el), getComputedStyle(holder)];
    if (/underline/.test(link.textDecorationLine) || parseFloat(link.borderBottomWidth) > 0 || /inset|\d+px/.test(link.boxShadow === 'none' ? '' : link.boxShadow)) continue;
    if (Number(link.fontWeight) - Number(text.fontWeight) >= 200 || parseColor(link.backgroundColor)[3] > 0.1) continue;
    const ground = backdrop(el).color;
    const value = contrast(over(parseColor(link.color), ground), over(parseColor(text.color), ground));
    if (value < 3) out.push({ rule: 'link-in-text', el, value: Math.round(value * 100) / 100 });
  }
  return out;
}

/** What is behind the words when the photo never arrives. */
function without(el: Element): Rgba {
  const layers: Rgba[] = [];
  for (let at: Element | null = el; at; at = at.parentElement) {
    const c = parseColor(getComputedStyle(at).backgroundColor);
    if (c[3] > 0) layers.push(c);
    if (c[3] > 0.99) break;
  }
  return layers.reverse().reduce<Rgba>((below, layer) => over(layer, below), [255, 255, 255, 1]);
}

/** Words that vanish together with the background photo they were written on. */
export function photoGone(items: { path: string; data?: Record<string, string | number> }[]): Spotted[] {
  const out: Spotted[] = [];
  for (const item of items) {
    const el = find(item.path);
    const photo = find(String(item.data?.picture ?? ''));
    if (!el || !photo || photo.matches('img, video, canvas') || !/url\(/.test(getComputedStyle(photo).backgroundImage)) continue;
    const ink = parseColor(String(item.data?.fg ?? '#000'));
    const value = Math.round(contrast(ink, without(el)) * 100) / 100;
    if (value < 3) out.push({ rule: 'photo-gone', el, value, data: { photo: String(item.data!.picture), fg: hex(ink) } });
  }
  return out;
}

/** A colour of the page that can stand in for the photo, dark under light words and light under dark ones. */
export function standIn(fg: string): string {
  const ink = parseColor(fg);
  const wantsDark = luminance(ink) > 0.35;
  const own = [...document.querySelectorAll('h1, h2, h3, a, button, header, footer')]
    .filter(isSeen)
    .flatMap((el) => [parseColor(getComputedStyle(el).color), parseColor(getComputedStyle(el).backgroundColor)])
    .filter((c) => c[3] > 0.9 && (wantsDark ? luminance(c) < 0.16 : luminance(c) > 0.7) && contrast(c, ink) >= 4.5)
    .sort((a, b) => chroma(b) - chroma(a))[0];
  if (own && chroma(own) > 0.02) return hex(own);
  return hex(pushApart(wantsDark ? [70, 66, 64, 1] : [236, 234, 230, 1], ink, 7) ?? (wantsDark ? [34, 32, 32, 1] : [250, 250, 250, 1]));
}

