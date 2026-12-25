/**
 * Design faults a ruler can find. Every check here counts or compares something, so it either is
 * there or it is not. Matters of taste are left to people.
 */
import { chroma, contrast, luminance, over, parseColor, type Rgba } from './color';
import { backdrop, boxOf, fold, isSeen, looksLikeButton, ownText, textElements, words, zoom } from './dom';
import { images } from './pictures';

export interface Spotted {
  rule: string;
  el: Element;
  value?: number;
  data?: Record<string, string | number>;
}

const FEW = 12;

/** The first name in a font stack, with all the system stacks counted as one. */
function family(el: Element): string {
  const first = getComputedStyle(el).fontFamily.split(',')[0]!.replace(/["']/g, '').trim();
  return /^(-apple-system|system-ui|BlinkMacSystemFont|Segoe UI|Helvetica( Neue)?|Arial|sans-serif|ui-sans-serif|Roboto)$/i.test(first) ? 'system' : first;
}

const isIcon = (name: string): boolean => /icon|awesome|glyph|symbols|fontello|dashicons/i.test(name);

function typefaces(texts: Element[]): Spotted[] {
  const used = new Map<string, { letters: number; el: Element }>();
  for (const el of texts) {
    const name = family(el);
    if (isIcon(name) || /mono|code|consol|courier/i.test(name)) continue;
    const known = used.get(name) ?? { letters: 0, el };
    known.letters += ownText(el).length;
    used.set(name, known);
  }
  const total = [...used.values()].reduce((sum, u) => sum + u.letters, 0);
  const real = [...used].filter(([, u]) => u.letters >= FEW && u.letters > total * 0.004);
  if (real.length <= 3) return [];
  return real.map(([name, u]) => ({ rule: 'many-fonts', el: u.el, value: real.length, data: { name } }));
}

function sizes(texts: Element[]): Spotted[] {
  const used = new Map<number, { letters: number; el: Element }>();
  for (const el of texts) {
    const size = Math.round(parseFloat(getComputedStyle(el).fontSize));
    const known = used.get(size) ?? { letters: 0, el };
    known.letters += ownText(el).length;
    used.set(size, known);
  }
  const real = [...used.values()].filter((u) => u.letters >= 4);
  return real.length > 11 ? [{ rule: 'many-sizes', el: real[0]!.el, value: real.length }] : [];
}

const hueOf = (c: Rgba): number => {
  const [r, g, b] = [c[0] / 255, c[1] / 255, c[2] / 255];
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
};

/** Strong colours that have nothing to do with each other. Shades of one colour count once. */
function colours(): Spotted[] {
  const groups: { hue: number; el: Element; area: number }[] = [];
  const note = (color: Rgba, el: Element, area: number): void => {
    if (color[3] < 0.5 || chroma(color) < 0.07 || area < 60) return;
    const hue = hueOf(color);
    const near = groups.find((g) => Math.abs(((g.hue - hue + 540) % 360) - 180) < 24);
    if (near) near.area += area;
    else groups.push({ hue, el, area });
  };
  for (const el of [...document.body.querySelectorAll('*')].slice(0, 1200)) {
    if (el.closest('svg') || !isSeen(el)) continue;
    const style = getComputedStyle(el);
    const { w, h } = boxOf(el);
    note(parseColor(style.backgroundColor), el, w * h);
    const letters = ownText(el).length;
    if (letters) note(parseColor(style.color), el, letters * parseFloat(style.fontSize) * 4);
  }
  const real = groups.filter((g) => g.area > 900);
  return real.length > 5 ? real.slice(0, 8).map((g) => ({ rule: 'many-colours', el: g.el, value: real.length })) : [];
}

/** Edges that nearly line up. A few pixels off look like a mistake, a clear step looks like a decision. */
function edges(texts: Element[]): Spotted[] {
  const lines = new Map<number, Element[]>();
  for (const el of texts) {
    const style = getComputedStyle(el);
    if (!/block|flex|grid|list-item/.test(style.display) || /center|right|end/.test(style.textAlign)) continue;
    // Words in a box of their own keep a distance from its edge, and that is right.
    if (/absolute|fixed/.test(style.position) || parseColor(style.backgroundColor)[3] > 0.1) continue;
    if (el.closest('nav, table, ul, ol, button, a, [class*="slide" i], [class*="carousel" i]')) continue;
    if (ownText(el).length < 8) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const x = Math.round((range.getBoundingClientRect().left + scrollX) * zoom());
    if (x < 0 || x > screen.width * 0.6) continue;
    lines.set(x, [...(lines.get(x) ?? []), el]);
  }
  const all = [...lines].sort((a, b) => b[1].length - a[1].length);
  const main = all[0];
  if (!main || main[1].length < 3) return [];
  const off = all.slice(1).filter(([x]) => Math.abs(x - main[0]) >= 3 && Math.abs(x - main[0]) <= 11);
  return off.flatMap(([x, list]) => list.map((el) => ({ rule: 'crooked', el, value: Math.abs(x - main[0]) }))).slice(0, 6);
}

function headings(): Spotted[] {
  const all = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter((el) => isSeen(el) && words(el));
  if (all.length < 2) return [];
  const level = (el: Element): number => Number(el.tagName[1]);
  const out: Spotted[] = [];
  for (let i = 1; i < all.length; i++) {
    if (level(all[i]!) - level(all[i - 1]!) > 1) out.push({ rule: 'heading-jumps', el: all[i]!, data: { from: level(all[i - 1]!), to: level(all[i]!) } });
  }
  if (!all.some((el) => level(el) === 1)) out.unshift({ rule: 'no-h1', el: all[0]! });
  return out;
}

/** The button that matters has to stand out from what is around it. */
export function edgeContrast(el: Element): number | null {
  const holder = el.parentElement;
  if (!holder) return null;
  const behind = backdrop(holder);
  if (behind.picture) return null;
  const style = getComputedStyle(el);
  if (style.backgroundImage !== 'none') return null;
  const ground = over(parseColor(style.backgroundColor), behind.color);
  let best = contrast(ground, behind.color);
  if (parseFloat(style.borderTopWidth) >= 1) best = Math.max(best, contrast(over(parseColor(style.borderTopColor), behind.color), behind.color));
  const ring = /rgba?\([^)]+\)|#[\da-f]{6}/i.exec(style.boxShadow)?.[0];
  if (ring && /inset|0px 0px 0px/.test(style.boxShadow)) best = Math.max(best, contrast(over(parseColor(ring), behind.color), behind.color));
  return Math.round(best * 100) / 100;
}

function mainButton(): Spotted[] {
  const all = [...document.querySelectorAll('a[href], button, input[type="submit"]')]
    .filter((el) => looksLikeButton(el) && isSeen(el) && boxOf(el).y < fold() && !el.closest('nav, header nav'))
    .map((el) => ({ el, box: boxOf(el), value: edgeContrast(el) }))
    .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h);
  const main = all[0];
  return main && main.value !== null && main.value < 1.6 && luminance(backdrop(main.el).color) > 0.02
    ? [{ rule: 'button-blends', el: main.el, value: main.value }]
    : [];
}

function blurry(): Spotted[] {
  return images()
    .filter((i) => !i.background && i.natural[0] > 1 && i.shown[0] > 120 && i.natural[0] < i.shown[0] * 0.97 && !/\.svg/i.test(i.src))
    .map((i) => ({ rule: 'blurry-pictures', el: document.querySelector(i.path)!, value: i.natural[0], data: { shown: i.shown[0] } }))
    .filter((s) => s.el)
    .slice(0, 6);
}

export function designFaults(): Spotted[] {
  const texts = textElements();
  return [...typefaces(texts), ...sizes(texts), ...colours(), ...edges(texts), ...headings(), ...mainButton(), ...blurry()];
}
