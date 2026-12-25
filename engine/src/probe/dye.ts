/**
 * Dyes the page. The words, the photos and their order stay, and everything that is painted gets
 * another colour by the job it does: a button stays a button, and quiet words stay quiet. The night
 * is one of these dyes. The others are outfits to try on, and they bring letters and corners along.
 */
import { loosest, worse } from '../wear';
import { health, photosBehind, wordsOnPictures } from './checks';
import { chroma, contrast, fromOklch, hex, luminance, over, parseColor, pushApart, toOklch, type Oklch, type Rgba } from './color';
import {
  backdrop, boxOf, find, forgetPlaces, isAsleep, isPainted, isSeen, isThere, layersBehind, lookAtPaper, looksLikeButton, loudest, needed, ownText, pathOf, selectorsFor, sheetOf, stopsOf, strongSelectorFor, textElements, viewWidth, WHOLE, words, zoom, type Pseudo, type Sheet,
} from './dom';
import type { Dyed, DyeName, Health, NightReading, NightWord, RawIssue } from './contract';
import { holdStill } from './quiet';

type Styled = HTMLElement | SVGElement;
type Job = 'page' | 'panel' | 'deep' | 'band' | 'press';

/** What one element should look like. */
type Wish = Record<string, string>;

const STYLE = 'site-dye';
const turn = (degrees: number): number => (degrees * Math.PI) / 180;
const tone = (l: number, c: number, h: number): Rgba => parseColor(hex(fromOklch([l, c, h])));
const between = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const isDark = (c: Rgba): boolean => luminance(c) < 0.18;
/** The distance between two angles, in degrees. */
const gap = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)) / turn(1));

/** A colour for each job, made from the old one. */
interface Recipe {
  scheme: 'light' | 'dark';
  page: (old: Oklch) => Rgba;
  /** `step` is how much lighter or darker than the page the old one was. */
  panel: (old: Oklch, step: number) => Rgba;
  deep: (old: Oklch) => Rgba;
  band: (old: Oklch) => Rgba;
  press: (old: Oklch, page: Rgba) => Rgba;
  /** The angle and the strength of coloured words, such as links. */
  accent: (old: Oklch) => [number, number];
  /** The angle of the hint of colour in all other words. */
  tint: number;
  letters?: { head: string; headWeight: string; headSpacing: string; headStretch?: string; text: string };
  corners?: { press: string; panel: string; picture: string };
  /** A line sewn along the inside of buttons and boxes. */
  stitch?: { press: string; panel: string; picture: string };
}

const RECIPES: Record<Exclude<DyeName, 'mend'>, (hue: number, own: number) => Recipe> = {
  night: (hue, own) => ({
    scheme: 'dark',
    page: ([, c, h]) => tone(0.185, between(c, 0.01, 0.022), c > 0.006 ? h : own),
    panel: ([, c, h], step) => tone(0.185 + between(Math.abs(step) * 1.25, 0.045, 0.1), between(c, 0.012, 0.045), c > 0.006 ? h : own),
    deep: ([l, c, h]) => tone(Math.abs(l - 0.185) < 0.03 || l > 0.27 ? 0.145 : between(l, 0.13, 0.24), Math.min(c, 0.06), h),
    band: ([l, c, h]) => tone(between(l * 0.66, 0.3, 0.44), Math.min(c, 0.15), h),
    press: ([l, c, h], page) => {
      // A strong colour stays what it is. A black button would sink into the night, so it turns light.
      if (c < 0.05) return l < 0.55 ? tone(0.9, 0.012, own) : tone(0.32, 0.015, own);
      const same = tone(l, c, h);
      return contrast(same, page) < 1.9 ? tone(0.52, c, h) : same;
    },
    accent: ([, c, h]) => [h, Math.min(c, 0.15)],
    tint: own || hue,
  }),
  linen: (hue) => ({
    scheme: 'light',
    page: () => tone(0.968, 0.012, hue),
    panel: () => tone(0.932, 0.02, hue),
    deep: () => tone(0.33, 0.045, hue),
    band: () => tone(0.87, 0.045, hue),
    press: () => tone(0.36, 0.07, hue),
    accent: () => [hue, 0.1],
    tint: hue,
    letters: { head: 'Young Serif', headWeight: '400', headSpacing: '-0.012em', text: 'Jost' },
    corners: { press: '0', panel: '0', picture: '0' },
  }),
  denim: (hue) => {
    // Jeans are blue and sewn with golden thread. A page with a cool colour of its own is the cloth, and one with a warm colour is the thread.
    const cool = gap(hue, turn(255)) < 80;
    const [cloth, yarn] = cool ? [hue, turn(76)] : [turn(262), hue];
    return {
      scheme: 'light',
      page: () => tone(0.985, 0.006, cloth),
      panel: () => tone(0.935, 0.03, cloth),
      deep: () => tone(0.34, 0.095, cloth),
      band: () => tone(0.42, 0.12, cloth),
      press: () => tone(0.8, 0.15, yarn),
      accent: () => [cloth, 0.14],
      tint: cloth,
      letters: { head: 'Archivo', headWeight: '800', headSpacing: '-0.01em', headStretch: '75%', text: 'Atkinson' },
      corners: { press: '999px', panel: '16px', picture: '16px' },
      stitch: { press: '1.5px dashed currentcolor', panel: `2px dashed ${hex(tone(0.74, 0.14, yarn))}`, picture: `2px dashed ${hex(tone(0.84, 0.13, yarn))}` },
    };
  },
  velvet: (own) => {
    const metal = turn(86);
    // Dark orange and dark yellow turn to mud. Those pages wear wine red.
    const hue = gap(own, turn(75)) < 42 ? turn(16) : own;
    return {
      scheme: 'dark',
      page: () => tone(0.215, 0.062, hue),
      panel: () => tone(0.268, 0.075, hue),
      deep: () => tone(0.155, 0.045, hue),
      band: () => tone(0.33, 0.1, hue),
      press: () => tone(0.86, 0.062, metal),
      accent: () => [metal, 0.075],
      tint: metal,
      letters: { head: 'Bodoni Moda', headWeight: '500', headSpacing: '0', text: 'Jost' },
      corners: { press: '0', panel: '0', picture: '0' },
      stitch: { press: '1px solid currentcolor', panel: '', picture: '' },
    };
  },
};

/** The letters an outfit needs, as files next to our other ones. */
const LETTERS: Record<string, { file: string; more: FontFaceDescriptors }> = {
  'Young Serif': { file: 'young-serif.woff2', more: {} },
  Archivo: { file: 'archivo.woff2', more: { weight: '500 850', stretch: '62% 100%' } },
  Atkinson: { file: 'atkinson.woff2', more: { weight: '200 800' } },
  'Bodoni Moda': { file: 'bodoni-moda.woff2', more: { weight: '400 900' } },
  Jost: { file: 'jost.woff2', more: { weight: '100 900' } },
};

/** The colour people would name first when they talk about this page, as an angle. */
function brandHue(all: Element[]): number {
  const angles = new Map<number, number>();
  for (const el of all) {
    const style = getComputedStyle(el);
    const box = boxOf(el);
    const vote = (css: string, weight: number): void => {
      const color = parseColor(css);
      if (color[3] < 0.5) return;
      const [, c, h] = toOklch(color);
      if (c < 0.045) return;
      const slot = Math.round(h / turn(15));
      angles.set(slot, (angles.get(slot) ?? 0) + weight * c);
    };
    if (looksLikeButton(el)) vote(style.backgroundColor, 9000);
    else vote(style.backgroundColor, Math.min(6000, box.w * box.h * 0.05));
    if (!ownText(el)) continue;
    // The colour of the name above the door says more than the colour of a hundred words.
    const name = box.y < 160 && el.closest('[class*="logo" i], [class*="brand" i]') !== null;
    vote(style.color, name ? 26_000 : el.matches('h1, h2, h3') ? 2600 : el.matches('a, b, strong') ? 900 : 120);
  }
  const [best] = [...angles].sort((a, b) => b[1] - a[1]);
  return best ? best[0] * turn(15) : turn(255);
}

/** The size of something painted, on the screen of the phone. */
interface Size {
  w: number;
  h: number;
}

function jobOf({ w, h }: Size, button: boolean, color: Rgba, page: Oklch): Job {
  const [l, c] = toOklch(color);
  const across = viewWidth() * zoom();
  if (button && (c > 0.05 || l < 0.6)) return 'press';
  if (c > 0.09 && w < across * 0.5 && w * h < across * screen.height * 0.03) return 'press';
  if (l < 0.45) return 'deep';
  if (c > 0.09) return 'band';
  return Math.abs(l - page[0]) < 0.012 && c < 0.03 ? 'page' : 'panel';
}

/** A line, like the three of a menu button, or a dot. Nothing stands on it: it is drawn, and not a ground. */
const isStroke = ({ w, h }: Size): boolean => Math.min(w, h) <= 6 || Math.max(w, h) <= 16;

/** The room inside the borders and paddings of something. */
function innerSize(style: CSSStyleDeclaration): Size {
  const px = (prop: string): number => parseFloat(style.getPropertyValue(prop)) || 0;
  const around = (sides: string[]): number => (style.boxSizing === 'border-box' ? sides.reduce((sum, side) => sum + px(`border-${side}-width`) + px(`padding-${side}`), 0) : 0);
  return { w: Math.max(0, px('width') - around(['left', 'right'])) * zoom(), h: Math.max(0, px('height') - around(['top', 'bottom'])) * zoom() };
}

interface Ground {
  was: Rgba;
  is: Rgba;
}

interface Mixed {
  name: DyeName;
  wishes: Map<Styled, Wish>;
  /** The same for everything that ::before and ::after paint. */
  signs: Map<Pseudo, Map<Styled, Wish>>;
  recipe: Recipe | null;
  base: Health;
  photos: Set<Element>;
  /** The new colour of all words, also of those that get theirs handed down. */
  inks: Map<Styled, string>;
  /** Headlines that fit on one line today, how large they are and how wide. A name in a bar has neighbours, so it may not get any wider. */
  short: Map<Styled, { size: number; width: number; inBar: boolean }>;
  /** Show the night now, and not only on a dark screen. */
  atOnce: boolean;
  /** How the page writes down that it is dark, such as html.dark. Empty when it leaves that to the browser. */
  mark: string;
  /** The ground of the page turns from light to dark, or back. */
  turns: boolean;
}

let mixed: Mixed | null = null;

const wishFor = (wishes: Map<Styled, Wish>, el: Element): Wish => {
  const known = wishes.get(el as Styled) ?? {};
  wishes.set(el as Styled, known);
  return known;
};

/** Where a colour that is handed down starts, so that one line can do for all the words inside. */
function holderOf(el: Element, ground: (at: Element) => Element | Sheet): Element {
  const { color } = getComputedStyle(el);
  const stands = ground(el);
  let top = el;
  for (let at = el.parentElement; at && at !== document.documentElement; at = at.parentElement) {
    if (getComputedStyle(at).color !== color || ground(at) !== stands) break;
    top = at;
  }
  return top;
}

/** A small copy of a picture. Pictures from another website can be shown, but nobody may read their pixels. */
function pixelsOf(img: HTMLImageElement, width = 60, height = 40): Uint8ClampedArray | null {
  if (!img.complete || !img.naturalWidth) return null;
  try {
    const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(img, 0, 0, width, height);
    return pen.getImageData(0, 0, width, height).data;
  } catch {
    return null;
  }
}

/** A drawing in one plain colour on nothing, such as many a logo, disappears when its ground takes on the same colour. */
function vanishes(img: HTMLImageElement, { was, is }: Ground): boolean {
  const [black, white]: Rgba[] = [[0, 0, 0, 1], [255, 255, 255, 1]];
  const lost = (ink: Rgba): boolean => contrast(ink, was) >= 2.5 && contrast(ink, is) < Math.min(3.2, contrast(ink, was) * 0.75);
  if (!lost(black!) && !lost(white!)) return false;
  const data = pixelsOf(img) ?? [];
  let [clear, dark, light, seen] = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 40) clear++;
    else {
      seen++;
      const c: Rgba = [data[i]!, data[i + 1]!, data[i + 2]!, 1];
      if (chroma(c) >= 0.05) continue;
      if (luminance(c) < 0.12) dark++;
      if (luminance(c) > 0.7) light++;
    }
  }
  return clear > 400 && ((lost(black!) && dark > seen * 0.85) || (lost(white!) && light > seen * 0.85));
}

/** A photo that was cut out has no edge that could be rounded or sewn. */
const isCutOut = (el: Element): boolean => {
  const data = el instanceof HTMLImageElement ? pixelsOf(el, 12, 12) : null;
  return data !== null && [0, 11, 132, 143].filter((at) => data[at * 4 + 3]! < 100).length > 1;
};

/** Small icons are often a picture in the background of an empty box. */
async function iconOf(el: Element, style: CSSStyleDeclaration): Promise<HTMLImageElement | null> {
  const url = /^url\("([^"]+)"\)$/.exec(style.backgroundImage)?.[1];
  const { w, h } = boxOf(el);
  if (!url || w > 60 || h > 60 || words(el)) return null;
  const img = new Image();
  img.src = url;
  const late = new Promise<void>((done) => setTimeout(done, 300));
  await Promise.race([img.decode().catch(() => undefined), late]);
  return img;
}

const FLIP = 'invert(1) hue-rotate(180deg)';
const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon, text, use';

/** Drawings bring colours of their own along. Dark lines that were made for a light ground turn light, and the other way round. */
function redraw(svg: SVGSVGElement, { was, is }: Ground, wish: (shape: Element) => Wish): void {
  const shapes = [...svg.querySelectorAll<SVGElement>(SHAPES)].slice(0, 60).filter((shape) => !shape.closest('defs, mask, clipPath, symbol'));
  const drawn = shapes.flatMap((shape) => {
    const style = getComputedStyle(shape);
    return (['fill', 'stroke'] as const)
      .filter((prop) => /^(rgb|#|oklch|color)/.test(style[prop]) && (prop === 'fill' || parseFloat(style.strokeWidth) > 0))
      .map((prop) => ({ shape, prop, own: true, color: parseColor(style[prop]) }))
      .filter(({ color }) => color[3] > 0.1);
  });
  // Lines that take the colour of the words turn with them. To find those, the words get a colour nobody uses, for a moment.
  const [had, rank] = [svg.style.getPropertyValue('color'), svg.style.getPropertyPriority('color')];
  svg.style.setProperty('color', 'rgb(1, 2, 3)', 'important');
  for (const line of drawn) line.own = getComputedStyle(line.shape)[line.prop] !== 'rgb(1, 2, 3)';
  svg.style.removeProperty('color');
  if (had) svg.style.setProperty('color', had, rank);
  const gone = drawn.filter(({ own, color }) => own && contrast(over(color, was), was) >= 2 && contrast(over(color, is), is) < 2.4);
  // A picture with light and dark in it stands on its own ground and needs no help.
  const inside = drawn.some(({ color }) => chroma(color) < 0.05 && contrast(over(color, was), was) < 1.4 && contrast(over(color, is), is) > 6);
  if (inside) return;
  for (const { shape, prop, color } of gone) {
    const fresh = pushApart(color, is, chroma(color) < 0.05 ? 9 : 4.5);
    if (fresh) wish(shape)[prop] = hex(fresh);
  }
}

/** Words that were made for a photo. A gradient is dyed like any other ground, and its words with it. */
const wordsOnPhotos = (): Set<Element> => new Set(wordsOnPictures(400, 1e6).map((w) => find(w.path)!).filter((el) => {
  const { picture, photo } = backdrop(el);
  return photo || !picture;
}));

/** Works out a new colour for everything on the page as it is now. Nothing changes yet. */
export async function mix(name: DyeName, home = '', atOnce = false, mark = ''): Promise<void> {
  holdStill();
  rinse();
  lookAtPaper();
  const wishes = new Map<Styled, Wish>();
  const photos = wordsOnPhotos();
  const short: Mixed['short'] = new Map();
  const inks: Mixed['inks'] = new Map();
  const signs: Mixed['signs'] = new Map();
  mixed = { name, wishes, signs, recipe: null, base: health(), photos, inks, short, atOnce, mark, turns: false };
  if (name === 'mend') return;

  const all = [...document.body.querySelectorAll('*')].slice(0, 1600).filter((el) => !el.closest('svg') && !/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|BR|OPTION)$/.test(el.tagName) && isSeen(el));
  const hue = brandHue(all);
  const plain = [document.body, document.documentElement].find((el) => parseColor(getComputedStyle(el).backgroundColor)[3] > 0);
  const old = plain ? over(parseColor(getComputedStyle(plain).backgroundColor), [255, 255, 255, 1]) : ([255, 255, 255, 1] as Rgba);
  const page = toOklch(old);
  const recipe = RECIPES[name](hue, page[1] > 0.006 ? page[2] : hue);
  mixed.recipe = recipe;

  // A page that is dark already keeps its dark grounds as the page, or everything would turn into a footer.
  const newPage = recipe.page(page);
  mixed.turns = isDark(old) !== isDark(newPage);
  const grounds = new Map<Element | Sheet, Ground>();
  wishFor(wishes, plain ?? document.body)['background-color'] = hex(newPage);
  grounds.set(document.documentElement, { was: old, is: newPage });
  if (plain) grounds.set(plain, { was: old, is: newPage });

  /** What `el` stands on, looking from `at` upwards. An empty box behind it counts like an element that holds it. */
  const standsOn = (el: Element, from: Element | null = el): Element | Sheet => {
    for (const { el: at, pseudo, sheet, part } of layersBehind(el, from)) {
      const key = pseudo ? sheet! : at;
      if (part >= WHOLE && grounds.has(key)) return key;
    }
    return document.documentElement;
  };
  const groundOf = (el: Element, at?: Element | null): Ground => grounds.get(standsOn(el, at))!;

  /** A fine line keeps its distance to the ground, so that a faint one stays faint. */
  const hairline = (was: Rgba, around: Ground): Rgba => {
    const [l] = toOklch(around.is);
    const [own, c, h] = toOklch(was);
    if (c > 0.08) return tone(isDark(around.is) ? 0.7 : 0.55, Math.min(recipe.accent([0, c, h])[1], 0.14), recipe.accent([0, c, h])[0]);
    const far = between(Math.abs(own - toOklch(around.was)[0]), 0.06, 0.62);
    return tone(isDark(around.is) ? l + far : l - far, 0.015, recipe.tint);
  };

  /** Gives something painted its new colour, and tells what the things on it stand on from now on. */
  const repaint = (style: CSSStyleDeclaration, size: Size, button: boolean, under: Ground, wish: () => Wish): Ground | null => {
    const color = parseColor(style.backgroundColor);
    const paint = (c: Rgba): Rgba => {
      const solid = over(c, under.was);
      const job = jobOf(size, button, solid, page);
      const lch = toOklch(solid);
      if (job === 'page') return newPage;
      if (job === 'panel') return recipe.panel(lch, lch[0] - page[0]);
      return job === 'press' ? recipe.press(lch, under.is) : recipe[job](lch);
    };
    const clear = (c: Rgba): string => (c[3] > 0.99 ? '' : Math.round(c[3] * 255).toString(16).padStart(2, '0'));
    if (/gradient/.test(style.backgroundImage) && !/url\(/.test(style.backgroundImage)) {
      const stops = style.backgroundImage.match(/rgba?\([^)]+\)/g) ?? [];
      if (!stops.length) return null;
      if (/text/.test(style.backgroundClip)) {
        // Here the gradient is the ink of the words.
        wish()['background-image'] = style.backgroundImage.replace(/rgba?\([^)]+\)/g, (stop) => hex(inkFor(recipe, over(parseColor(stop), under.was), under.was, under.is)));
        return null;
      }
      const middle = parseColor(stops[Math.floor(stops.length / 2)]!);
      wish()['background-image'] = style.backgroundImage.replace(/rgba?\([^)]+\)/g, (stop) => {
        const c = parseColor(stop);
        return c[3] < 0.02 ? stop : `${hex(paint(c))}${clear(c)}`;
      });
      return { was: over(middle, under.was), is: over([...paint(middle).slice(0, 3), middle[3]] as Rgba, under.is) };
    }
    if (color[3] <= 0.04) return null;
    if (isStroke(size)) {
      const line = over(color, under.was);
      wish()['background-color'] = hex(contrast(line, under.was) < 2 ? hairline(line, under) : inkFor(recipe, line, under.was, under.is));
      return null;
    }
    const fresh = paint(color);
    wish()['background-color'] = `${hex(fresh)}${clear(color)}`;
    return { was: over(color, under.was), is: over([fresh[0], fresh[1], fresh[2], color[3]], under.is) };
  };

  /** Lines around and between things, one side at a time when they differ. */
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const reline = (style: CSSStyleDeclaration, around: Ground, wish: () => Wish, stays = (): boolean => false): void => {
    const of = (side: string, what: string): string => style.getPropertyValue(`border-${side}-${what}`);
    const sides = SIDES.filter((side) => parseFloat(of(side, 'width')) > 0 && of(side, 'style') !== 'none' && parseColor(of(side, 'color'))[3] > 0.04);
    if (!sides.length || stays()) return;
    const lines = sides.map((side) => hex(hairline(over(parseColor(of(side, 'color')), around.was), around)));
    if (sides.length === 4 && new Set(lines).size === 1) wish()['border-color'] = lines[0]!;
    else sides.forEach((side, i) => (wish()[`border-${side}-color`] = lines[i]!));
  };

  /** The new colour of something that continues a larger box, such as its corner or its edge. */
  const alike = (color: Rgba): string => {
    const twin = [...grounds.values()].find(({ was }) => hex(was) === hex(color));
    const lch = toOklch(color);
    const job = jobOf({ w: 400, h: 400 }, false, color, page);
    return hex(twin?.is ?? (job === 'page' ? newPage : job === 'panel' ? recipe.panel(lch, lch[0] - page[0]) : job === 'press' ? recipe.press(lch, newPage) : recipe[job](lch)));
  };

  /** A box without any size is a little triangle, and its borders are its colour. */
  const point = (style: CSSStyleDeclaration, wish: () => Wish): void => {
    for (const side of SIDES) {
      const color = parseColor(style.getPropertyValue(`border-${side}-color`));
      if (parseFloat(style.getPropertyValue(`border-${side}-width`)) >= 3 && color[3] > 0.5) wish()[`border-${side}-color`] = alike(color);
    }
  };

  /** Waves and slopes between two sections are drawings as wide as the page, in the colour of the section below. */
  const slope = (svg: SVGSVGElement): void => {
    for (const shape of [...svg.querySelectorAll<SVGElement>(SHAPES)].slice(0, 12)) {
      const { fill } = getComputedStyle(shape);
      if (/^(rgb|oklch|color)/.test(fill) && parseColor(fill)[3] > 0.04) wishFor(wishes, shape).fill = alike(parseColor(fill));
    }
  };

  const onPhoto = photosBehind();
  /** Nearly solid paint over a photo. It is dyed like any other ground, and the photo stays a hint behind it. */
  const thick = new Set<Element | Sheet>();
  /** A veil over a photo belongs to that photo, and so do the words on it. */
  const isVeil = (el: Element, style: CSSStyleDeclaration, opacity: number, sheet?: Sheet): boolean => {
    const paints = [style.backgroundColor, ...(style.backgroundImage.match(/rgba?\([^)]+\)/g) ?? [])].map((css) => parseColor(css)[3]);
    const seen = Math.max(...paints) * opacity;
    if (seen < 0.04 || seen > 0.97 || /fixed|sticky/.test(style.position) || (el.matches('header, nav') && boxOf(el).h < 120)) return false;
    // A photo in an empty box can also lie below the paint of the element that holds it.
    if (!onPhoto(el, sheet ? el : undefined) && !backdrop(el).photo) return false;
    if (seen >= 0.8) thick.add(sheet ?? el);
    return seen < 0.8;
  };

  const PSEUDOS = ['::before', '::after'] as const;
  const signFor = (el: Element, pseudo: Pseudo): Wish => {
    const list = signs.get(pseudo) ?? new Map<Styled, Wish>();
    signs.set(pseudo, list);
    return wishFor(list, el);
  };

  // First everything that others stand on. A header can lie on a section that comes after it.
  for (const el of all) {
    const style = getComputedStyle(el);
    const size = boxOf(el);
    if (el !== plain && !isStroke(size) && !isVeil(el, style, Number(style.opacity))) {
      const ground = repaint(style, size, looksLikeButton(el), groundOf(el, el.parentElement), () => wishFor(wishes, el));
      if (ground) grounds.set(el, ground);
    }
    for (const pseudo of PSEUDOS) {
      const sheet = sheetOf(el, pseudo);
      const own = getComputedStyle(el, pseudo);
      if (!sheet || /url\(/.test(own.backgroundImage) || isVeil(el, own, sheet.veil, sheet)) continue;
      const ground = repaint(own, innerSize(own), el.matches('a[href], button, [role="button"]'), groundOf(el), () => signFor(el, pseudo));
      if (ground) grounds.set(sheet, ground);
    }
  }

  // Icons have a colour for words as well, even without any words in them.
  const icons = new Set<Styled>();
  let looked = 0;
  for (const el of all) {
    const style = getComputedStyle(el);
    const size = boxOf(el);
    const button = looksLikeButton(el);
    const wish = (): Wish => wishFor(wishes, el);
    const around = groundOf(el);
    if (el !== plain && isStroke(size) && parseColor(style.backgroundColor)[3] > 0.04 && !onPhoto(el)) repaint(style, size, button, around, wish);
    if (el instanceof HTMLImageElement && size.w <= 340 && size.h <= 140 && vanishes(el, around) && !onPhoto(el)) wish().filter = FLIP;
    if (style.backgroundImage.startsWith('url(') && looked < 12) {
      const icon = await iconOf(el, style);
      if (icon) looked++;
      if (icon && vanishes(icon, around)) wish().filter = FLIP;
    }
    // The line around a see-through button on a photo was made for that photo.
    const inside = innerSize(style);
    if (inside.w + inside.h < 3 && size.w > 5 && !el.childElementCount && !ownText(el) && !/caret/i.test(el.className.toString())) point(style, wish);
    else if (!el.matches('img, iframe')) reline(style, around, wish, () => !grounds.has(el) && onPhoto(el));
    for (const pseudo of PSEUDOS) {
      const own = getComputedStyle(el, pseudo);
      if (!isThere(own) || /url\(/.test(own.backgroundImage)) continue;
      const sign = (): Wish => signFor(el, pseudo);
      const tiny = innerSize(own);
      const sheet = sheetOf(el, pseudo);
      if (!sheet) repaint(own, tiny, false, around, sign);
      else if (!grounds.has(sheet)) continue;
      if (tiny.w + tiny.h < 3) point(own, sign);
      else reline(own, around, sign);
      if (!/^["'].*[^\s"'].*["']/.test(own.content)) continue;
      if (own.color === style.color) {
        if (!ownText(el)) icons.add(el as Styled);
      } else sign().color = hex(inkFor(recipe, over(parseColor(own.color), around.was), around.was, around.is));
    }
    if (recipe.corners) {
      const own = grounds.has(el) ? jobOf(size, button, over(parseColor(style.backgroundColor), groundOf(el, el.parentElement).was), page) : null;
      const kind = button ? 'press' : el.matches('img, video') ? (isCutOut(el) ? null : 'picture') : own === 'panel' && el !== plain ? 'panel' : null;
      const { w, h } = size;
      // What reaches from one side of the screen to the other has no corners anybody could see.
      if (kind && w < viewWidth() * zoom() - 8 && (kind !== 'picture' || (w > 60 && h > 60)) && !/50%/.test(style.borderTopLeftRadius)) {
        wish()['border-radius'] = recipe.corners[kind];
        const thread = recipe.stitch?.[kind] ?? '';
        const whole = kind === 'press' ? grounds.has(el) : h > 90 && w > 110 && (kind === 'panel' || (el instanceof HTMLImageElement && !/\.(svg|png|gif)([?#]|$)/i.test(el.currentSrc)));
        if (thread && whole) {
          Object.assign(wish(), { outline: thread, 'outline-offset': kind === 'press' ? '-5px' : '-9px' });
          // The seam takes the place of the old border.
          if (kind === 'press') for (const prop of Object.keys(wish())) if (/^border-.*color$/.test(prop)) wish()[prop] = hex(grounds.get(el)!.is);
        }
      }
    }
  }
  for (const svg of [...document.querySelectorAll('svg')].filter((el) => !el.parentElement?.closest('svg') && isSeen(el)).slice(0, 80)) {
    const { w, h } = boxOf(svg);
    if (w >= viewWidth() * zoom() * 0.9 && h < 300 && !words(svg)) slope(svg);
    if (w > 340 || h > 140 || (onPhoto(svg) && !thick.has(standsOn(svg)))) continue;
    icons.add(svg);
    redraw(svg, groundOf(svg), (shape) => wishFor(wishes, shape));
  }

  const texts = [...textElements(1200), ...document.querySelectorAll<HTMLElement>('input:not([type="hidden"]), select, textarea')].filter((el) => isSeen(el) && !isPainted(el));
  for (const el of [...texts, ...icons]) {
    const style = getComputedStyle(el);
    if ((photos.has(el) || (icons.has(el) && onPhoto(el))) && !thick.has(standsOn(el))) {
      // Words on a photo were made for that photo.
      inks.set(el, hex(parseColor(style.color)));
      continue;
    }
    const ground = standsOn(el);
    const { was, is } = grounds.get(ground)!;
    const ink = over(parseColor(style.color), was);
    const holder = holderOf(el, (at) => standsOn(el, at));
    // White on a strong blue stays white when the blue stays as well.
    const kept = contrast(was, is) < 1.04 && contrast(ink, is) >= needed(style);
    const fresh = hex(kept ? ink : inkFor(recipe, ink, was, is, ground instanceof Element ? looksLikeButton(ground) : ground.el.matches('a[href], button')));
    wishFor(wishes, holder).color ??= fresh;
    inks.set(el, fresh);
  }
  wishFor(wishes, document.body).color ??= hex(inkFor(recipe, over(parseColor(getComputedStyle(document.body).color), old), old, newPage));

  const { letters } = recipe;
  if (letters) {
    if (home) await fetchLetters([letters.head, letters.text], home);
    const { fontFamily: usual } = getComputedStyle(document.body);
    wishFor(wishes, document.body)['font-family'] = stack(letters.text, usual);
    for (const el of texts) {
      const style = getComputedStyle(el);
      const head = isHeadline(el, style);
      if (head) {
        const wish = wishFor(wishes, el);
        Object.assign(wish, { 'font-family': stack(letters.head, style.fontFamily), 'font-weight': letters.headWeight, 'letter-spacing': letters.headSpacing });
        if (letters.headStretch) wish['font-stretch'] = letters.headStretch;
        const size = parseFloat(style.fontSize);
        if (boxOf(el).h < size * 1.9) short.set(el, { size, width: reach(el), inBar: el.closest('header, nav') !== null });
      } else if (style.fontFamily !== usual && !drawsSigns(style)) wishFor(wishes, el)['font-family'] = stack(letters.text, style.fontFamily);
    }
  }
}

/** How far the words of an element reach from side to side. */
function reach(el: Element): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect().width;
}

/** The new letters first, and the old ones behind them for signs the new ones don't have. */
const stack = (name: string, old: string): string => `"${name}", ${old}`;

/** Some typefaces hold small pictures instead of letters. */
const drawsSigns = (style: CSSStyleDeclaration): boolean => /icon|awesome|material|symbol|glyph/i.test(style.fontFamily.split(',')[0]!);

function isHeadline(el: Element, style: CSSStyleDeclaration): boolean {
  if (drawsSigns(style) || looksLikeButton(el)) return false;
  return el.closest('h1, h2, h3') !== null || parseFloat(style.fontSize) >= 22 || el.closest('[class*="logo" i], [class*="brand" i]') !== null;
}

async function fetchLetters(names: string[], home: string): Promise<void> {
  const wait = Promise.all(names.map(async (name) => {
    if ([...document.fonts].some((f) => f.family.replace(/["']/g, '') === name && f.status === 'loaded')) return;
    const { file, more } = LETTERS[name]!;
    const face = new FontFace(name, `url(${home}${file})`, more);
    document.fonts.add(face);
    await face.load();
  })).catch(() => undefined);
  await Promise.race([wait, new Promise((r) => setTimeout(r, 1800))]);
}

/** Words keep their rank: what stood out still does, and what was quiet stays quiet but readable. */
function inkFor(recipe: Recipe, ink: Rgba, was: Rgba, is: Rgba, onButton = false): Rgba {
  const lch = toOklch(ink);
  // Plain white or black can't get any louder, and the words on a button are there to be read.
  const loud = onButton || lch[0] > 0.97 || lch[0] < 0.2 ? 12 : contrast(ink, was);
  const night = isDark(is);
  const coloured = lch[1] > 0.08 && loud < 12;
  let fresh: Rgba;
  if (coloured) {
    const [h, c] = recipe.accent(lch);
    fresh = tone(night ? 0.78 : 0.42, c, h);
  } else {
    const l = loud >= 9 ? (night ? 0.95 : 0.26) : loud >= 5.6 ? (night ? 0.88 : 0.36) : night ? 0.79 : 0.45;
    fresh = tone(l, 0.016, recipe.tint);
  }
  return contrast(fresh, is) >= 4.6 ? fresh : (pushApart(fresh, is, 4.5) ?? (night ? [255, 255, 255, 1] : [0, 0, 0, 1]));
}

const same = (prop: string, now: string, wanted: string): boolean => {
  if (/color$|^fill$|^stroke$/.test(prop)) {
    const [a, b] = [parseColor(now.split(/(?<=\))\s/)[0]!), parseColor(wanted)];
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 3 && Math.abs(a[3] - b[3]) < 0.02;
  }
  if (prop === 'background-image') {
    const colours = (css: string): Rgba[] => (css.match(/rgba?\([^)]+\)|#[\da-f]{6,8}/gi) ?? []).map(parseColor);
    const [a, b] = [colours(now), colours(wanted)];
    return a.length === b.length && a.every((c, i) => c.every((value, k) => Math.abs(value - b[i]![k]!) < (k < 3 ? 2 : 0.02)));
  }
  return now.replace(/["'\s]/g, '').toLowerCase() === wanted.replace(/["'\s]/g, '').toLowerCase();
};
/** Things that are written differently once the browser has read them, and rarely lose to anything. */
const TRUSTED = new Set(['letter-spacing', 'font-stretch', 'outline', 'outline-offset', 'border-radius', 'filter', 'font-weight']);

interface Line {
  selector: string;
  prop: string;
  value: string;
  strong: boolean;
}

const LETTERING = new Set(['font-family', 'font-weight', 'letter-spacing', 'font-stretch', 'font-size']);
const HANDED_DOWN = new Set(['color', 'font-family', 'font-weight', 'letter-spacing', 'font-stretch']);

/** Turns wishes into lines, one for everything that shares a wish. */
function linesFor(wishes: Map<Styled, Wish>, strong: boolean, all: Map<Styled, Wish>, pseudo: Pseudo = ''): Line[] {
  const styleOf = (el: Element): CSSStyleDeclaration => getComputedStyle(el, pseudo || null);
  const groups = new Map<string, Styled[]>();
  for (const [el, wish] of wishes) {
    for (const [prop, value] of Object.entries(wish)) {
      const up = el.parentElement as Styled | null;
      if (!strong && !pseudo && HANDED_DOWN.has(prop) && up && all.get(up)?.[prop] === value && getComputedStyle(up).getPropertyValue(prop) === getComputedStyle(el).getPropertyValue(prop)) continue;
      const key = `${prop}|${value}`;
      groups.set(key, [...(groups.get(key) ?? []), el]);
    }
  }
  return [...groups].flatMap(([key, els]) => {
    const at = key.indexOf('|');
    const [prop, value] = [key.slice(0, at), key.slice(at + 1)];
    if (els.includes(document.body)) {
      const rest = els.filter((el) => el !== document.body);
      return [{ selector: `body${pseudo}`, prop, value, strong }, ...(rest.length ? linesFor(new Map(rest.map((el) => [el, { [prop]: value }])), strong, all, pseudo) : [])];
    }
    const now = styleOf(els[0]!).getPropertyValue(prop);
    // Somebody else may come along when the same line would change nothing for them, or the same thing.
    const fine = (el: Element): boolean => all.get(el as Styled)?.[prop] === value
      || (!all.get(el as Styled)?.[prop] && ((pseudo !== '' && !isThere(styleOf(el))) || (!isSeen(el) && styleOf(el).getPropertyValue(prop) === now)));
    return selectorsFor(els, fine).map(({ selector }) => ({ selector: `${selector}${pseudo}`, prop, value, strong }));
  });
}

/** One block for each list of things that look alike, the way a person would write it. */
function write(lines: Line[], scheme: Recipe['scheme'] | null, night: boolean, mark = ''): string {
  const blocks = new Map<string, Map<string, string>>();
  for (const { selector, prop, value, strong } of lines) {
    const block = blocks.get(selector) ?? new Map<string, string>();
    block.set(prop, `${value}${strong ? ' !important' : ''}`);
    // A line that is written again belongs at the end, or an earlier one would win.
    blocks.delete(selector);
    blocks.set(selector, block);
  }
  const bodies = new Map<string, string[]>();
  for (const [selector, block] of blocks) {
    const text = [...block].map(([prop, value]) => `  ${prop}: ${value};`).join('\n');
    const list = bodies.get(text) ?? [];
    bodies.delete(text);
    bodies.set(text, [...list, selector]);
  }
  const css = [
    ...(scheme && !night ? [`:root {\n  color-scheme: ${scheme};\n}`] : []),
    ...[...bodies].map(([body, selectors]) => `${selectors.join(',\n')} {\n${body}\n}`),
    ...(scheme ? ['::placeholder {\n  color: inherit;\n  opacity: 0.75;\n}'] : []),
  ].join('\n\n');
  if (!night) return css;
  const inside = (mark.startsWith('body') ? css.replace(/^body(?=[ ,:])/gm, '&') : css).replace(/^(?=.)/gm, '  ');
  // A page with a switch of its own is only dark while its mark is there, whatever the browser says.
  if (mark) return `${mark} {\n  color-scheme: dark;\n${inside ? `\n${inside}\n` : ''}}`;
  return `:root {\n  color-scheme: light dark;\n}\n\n@media (prefers-color-scheme: dark) {\n${inside}\n}`;
}

function put(css: string): void {
  let style = document.getElementById(STYLE);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE;
  }
  style.textContent = css;
  document.head.append(style);
}

/** Puts the dye on, looks where the page still has its old colours, and says it louder there. */
export function dip(sheer: string[] = []): Dyed {
  if (!mixed) return { css: '', lowest: 0, weak: 0, trouble: 'Nothing was mixed.', letters: '', ink: '' };
  const { name, wishes, signs, recipe, base, photos, inks, atOnce, mark, turns } = mixed;
  const inkOfPage = (): string => hex(parseColor(getComputedStyle(document.body).color));
  for (const el of sheer.map(find) as (Styled | null)[]) {
    if (!el) continue;
    wishFor(wishes, el).color = inkOfPage();
    inks.set(el, inkOfPage());
  }
  const night = name === 'night' || name === 'mend';
  let lines: Line[] = [];
  const show = (): string => {
    const css = write(lines, recipe?.scheme ?? null, night, mark);
    forgetPlaces();
    put(night && atOnce ? css.replace('color-scheme: light dark', 'color-scheme: dark').replace('(prefers-color-scheme: dark)', 'all') : css);
    lookAtPaper();
    return css;
  };
  const settle = (fresh: Map<Styled, Wish>): string => {
    lines.push(...linesFor(fresh, false, wishes));
    if (fresh === wishes) for (const [pseudo, list] of signs) lines.push(...linesFor(list, false, list, pseudo));
    let css = show();
    for (let round = 0; round < 4; round++) {
      const lost = new Map<Styled, Wish>();
      // Links and buttons often have a colour of their own, so what their holder got never reaches them.
      for (const [el, ink] of inks) {
        const { color } = getComputedStyle(el);
        if (same('color', color, ink)) continue;
        let top = el;
        for (let at = el.parentElement; at && at !== document.body && getComputedStyle(at).color === color && !wishes.get(at as Styled)?.color; at = at.parentElement) top = at as Styled;
        const wish = wishFor(wishes, top);
        wish.color = top === el || !wish.color ? ink : wish.color;
      }
      for (const [el, wish] of wishes) {
        const style = getComputedStyle(el);
        for (const [prop, value] of Object.entries(wish)) {
          const asked = prop === 'border-color' ? 'border-top-color' : prop;
          if (TRUSTED.has(prop) || same(asked, style.getPropertyValue(asked), value)) continue;
          lost.set(el, { ...lost.get(el), [prop]: value });
        }
      }
      let missed = 0;
      for (const [pseudo, list] of round < 2 ? signs : []) {
        const late = new Map([...list].map(([el, wish]) => [el, Object.fromEntries(Object.entries(wish).filter(([prop, value]) => !same(prop, getComputedStyle(el, pseudo).getPropertyValue(prop), value)))]));
        const more = linesFor(late, true, list, pseudo);
        missed += more.length;
        lines.push(...more);
      }
      if (!lost.size && !missed) break;
      if (round < 2) lines.push(...linesFor(lost, round > 0, wishes));
      else {
        const name = round < 3 ? strongSelectorFor : (el: Element): string => loudest(strongSelectorFor(el));
        for (const [el, wish] of lost) for (const [prop, value] of Object.entries(wish)) lines.push({ selector: name(el), prop, value, strong: true });
      }
      css = show();
    }
    return css;
  };
  let css = settle(wishes);

  // A name that fitted on one line should still do that in wider letters.
  const large = new Map<Styled, Wish>();
  for (const [el, { size, width, inBar }] of mixed.short) {
    if (boxOf(el).h < size * 1.9 && !inBar) continue;
    const old = (el as HTMLElement).style.whiteSpace;
    const room = inBar ? width : el.getBoundingClientRect().width;
    (el as HTMLElement).style.whiteSpace = 'nowrap';
    const needs = reach(el);
    (el as HTMLElement).style.whiteSpace = old;
    if (needs > room + 1 && needs < room * 2.2) large.set(el, { 'font-size': `${Math.floor(size * Math.max(0.6, (room / needs) * (inBar ? 1 : 0.97)) * 10) / 10}px` });
  }
  if (large.size) {
    for (const [el, wish] of large) Object.assign(wishFor(wishes, el), wish);
    css = settle(large);
  }

  // What is still hard to read gets pushed until it isn't.
  const pale = weakWords(photos);
  if (pale.length) {
    const more = new Map<Styled, Wish>();
    for (const { el, need, ground } of pale) {
      const better = pushApart(parseColor(getComputedStyle(el).color), ground, need) ?? (isDark(ground) ? ([255, 255, 255, 1] as Rgba) : ([0, 0, 0, 1] as Rgba));
      more.set(el, { color: hex(better) });
      wishFor(wishes, el).color = hex(better);
      inks.set(el, hex(better));
    }
    css = settle(more);
  }
  /** What got worse. A page that moves by itself is looked at without its dye before the dye gets the blame. */
  const troubles = (): string => {
    const style = document.getElementById(STYLE) as HTMLStyleElement | null;
    if (!worse(health(), base) || !style) return '';
    style.disabled = true;
    const allowed = loosest(base, health());
    style.disabled = false;
    return worse(health(), allowed);
  };
  let trouble = troubles();
  let letters = '';
  if (trouble && recipe?.letters) {
    letters = trouble;
    // The colours can stay when it is the letters that don't fit.
    lines = lines.filter((line) => !LETTERING.has(line.prop));
    for (const wish of wishes.values()) for (const prop of LETTERING) delete wish[prop];
    css = show();
    trouble = troubles();
  }
  const { lowest, weak } = readWords(photos);
  // A page that had nothing to mend needs no lines at all.
  return { css: name === 'mend' && !lines.length ? '' : css, lowest, weak, trouble, letters, ink: turns ? inkOfPage() : '' };
}

/** Takes the dye out again. */
export function rinse(): void {
  document.getElementById(STYLE)?.remove();
  lookAtPaper();
}

/** The ground that is hardest for some words, or null when only the screen can tell. On a gradient it is one of its ends. */
function hardest(el: Element, gradients: boolean): { ground: Rgba; value: number } | null {
  const { picture, stops, color } = backdrop(el);
  if (picture && !(gradients && stops.length)) return null;
  const ink = parseColor(getComputedStyle(el).color);
  return (picture ? stops : [color])
    .map((ground) => ({ ground, value: contrast(over(ink, ground), ground) }))
    .reduce((worst, one) => (one.value < worst.value ? one : worst));
}

function weakWords(photos: Set<Element>, gradients = true): { el: Styled; value: number; need: number; ground: Rgba }[] {
  const out: { el: Styled; value: number; need: number; ground: Rgba }[] = [];
  for (const el of textElements(1200)) {
    if (photos.has(el) || isPainted(el) || isAsleep(el)) continue;
    const found = hardest(el, gradients);
    const need = needed(getComputedStyle(el));
    if (found && found.value < need) out.push({ el, need, ...found });
  }
  return out;
}

function readWords(photos: Set<Element>): { lowest: number; weak: number; all: number; dusk: number } {
  let [lowest, all, dark] = [21, 0, 0];
  for (const el of textElements(1200)) {
    if (photos.has(el) || isPainted(el) || isAsleep(el)) continue;
    const found = hardest(el, false);
    if (!found) continue;
    all++;
    if (isDark(found.ground)) dark++;
    lowest = Math.min(lowest, found.value);
  }
  return { lowest: Math.round(lowest * 10) / 10, weak: weakWords(photos, false).length, all, dusk: all ? dark / all : 1 };
}

/** Words that are still too pale. Some of them only come into view with the repairs, like the end of a table that was cut off. */
export function stillPale(): RawIssue | null {
  lookAtPaper();
  const photos = new Set<Element>(wordsOnPictures(400, 1e6).map((w) => find(w.path)!));
  const nodes = weakWords(photos, false).slice(0, 30).map(({ el, value, need }) => ({
    path: pathOf(el), box: boxOf(el), text: words(el).slice(0, 90), value: Math.round(value * 100) / 100,
    data: { fg: hex(parseColor(getComputedStyle(el).color)), bg: hex(backdrop(el).color), need },
  }));
  return nodes.length ? { rule: 'contrast', nodes } : null;
}

/** What the page tells browsers about light and dark, in its CSS or in the head. */
function says(): NightReading['says'] {
  const css = getComputedStyle(document.documentElement).colorScheme;
  const head = document.head.querySelector('meta[name="color-scheme" i]')?.getAttribute('content') ?? '';
  const text = css && css !== 'normal' ? css : head;
  const [light, dark] = [/\blight\b/i.test(text), /\bdark\b/i.test(text)];
  if (light && dark) return 'both';
  if (dark) return 'dark';
  return light ? (/\bonly\b/i.test(text) ? 'only light' : 'light') : 'nothing';
}

/** Everything that is written on the two outermost elements, the way a stylesheet would ask for it. */
function marks(): string[] {
  return [document.documentElement, document.body].flatMap((el) => {
    const tag = el.tagName.toLowerCase();
    const plain = (text: string): boolean => /^[a-z][\w-]{0,40}$/i.test(text);
    return [
      ...[...el.classList].filter(plain).map((name) => `${tag}.${name}`),
      ...[...el.attributes].filter(({ name, value }) => /^data-|theme|mode|scheme/.test(name) && plain(value)).map(({ name, value }) => `${tag}[${name}="${value}"]`),
    ];
  });
}

/** The page as it is painted at this moment. Asked by day and again at night, it tells what the page does in between. */
export function nightReading(): NightReading {
  holdStill();
  lookAtPaper();
  const photos = new Set<Element>(wordsOnPictures(400, 1e6).map((w) => find(w.path)!));
  const { lowest, weak, all, dusk } = readWords(photos);
  const look = textElements(400).map((el) => {
    const style = getComputedStyle(el);
    return `${style.color}${hex(backdrop(el).color)}`;
  });
  const worst: NightWord[] = weakWords(photos).sort((a, b) => a.value - b.value).slice(0, 3)
    .map(({ el, value }) => ({ path: pathOf(el), box: boxOf(el), text: words(el).slice(0, 60), value: Math.round(value * 10) / 10 }));
  return { says: says(), look: look.join(' '), lowest, weak, words: all, dusk, worst, marks: marks() };
}

/** How much light a picture of the page gives off, next to a screen that is plain white. */
export async function lightOf(shot: string): Promise<number> {
  const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
  const pen = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
  pen.drawImage(bitmap, 0, 0);
  const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += luminance([data[i]!, data[i + 1]!, data[i + 2]!, 1]);
  return sum / (data.length / 4);
}
