import { over, parseColor, type Rgba } from './color';
import type { Box } from '../types';

const round = (n: number): number => Math.round(n * 10) / 10;

/** Where the page lives. A page that was put into a frame by hand only knows it from its base line. */
export const pageUrl = (): URL => new URL(location.protocol === 'about:' ? document.baseURI : location.href);

/**
 * innerWidth and innerHeight grow when something sticks out of the page, so the size of the
 * screen comes from these instead.
 */
export const viewWidth = (): number => document.documentElement.clientWidth;

/**
 * How far the phone shrinks this page to make it fit: 1 when it was made for phones, about 0.4
 * when it was only made for desktops.
 */
export const zoom = (): number => Math.min(1, screen.width / Math.max(1, viewWidth()));

/** The height of the first screen in the pixels of the page. */
export const fold = (): number => screen.height / zoom();

/** Pages that read from right to left can stick out on the left, and pictures are taken from the far edge. */
export function frame(): { zoom: number; left: number } {
  const at = scrollY;
  scrollTo({ left: -1e6, top: at, behavior: 'instant' });
  const left = Math.max(0, -scrollX);
  scrollTo({ left: 0, top: at, behavior: 'instant' });
  return { zoom: zoom(), left };
}

/** Where something sits, in the pixels people see on their screen. */
export function pageBox(rect: DOMRect | DOMRectReadOnly): Box {
  const k = zoom();
  return {
    x: round((rect.left + scrollX) * k),
    y: round((rect.top + scrollY) * k),
    w: round(rect.width * k),
    h: round(rect.height * k),
  };
}

export const boxOf = (el: Element): Box => pageBox(el.getBoundingClientRect());

/** Seen by a person: laid out, painted and inside the width of the page. */
export function isSeen(el: Element): boolean {
  const seen = el.checkVisibility({
    opacityProperty: true,
    visibilityProperty: true,
    contentVisibilityAuto: true,
  });
  if (!seen) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const left = r.left + scrollX;
  return left + r.width > 0 && r.bottom + scrollY > 0 && left < viewWidth() * 1.5;
}

/** True when a frame around it cuts something off, like the lower half of a list that scrolls inside the page. */
export function isCutAway(el: Element): boolean {
  const r = el.getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  for (let at = el.parentElement; at && at !== document.body; at = at.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(at);
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const b = at.getBoundingClientRect();
    if (x < b.left || x > b.right || y < b.top || y > b.bottom) return true;
  }
  return false;
}

/** The words that sit directly inside an element, not those of its children. */
export function ownText(el: Element): string {
  let text = '';
  for (const node of el.childNodes) text += node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '') : node.nodeName === 'BR' ? ' ' : '';
  return text.replace(/\s+/g, ' ').trim();
}

export const words = (el: Element): string =>
  ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The pieces of text in an element that people can see. Icons often carry words that only screen readers get. */
export function wordsInSight(el: Element): Text[] {
  const found: Text[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode as Text;
    if (!node.data.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const at = range.getBoundingClientRect();
    let seen = at.width > 4 && at.height > 4 && at.right > 0;
    for (let up = node.parentElement; seen && up; up = up === el ? null : up.parentElement) {
      const s = getComputedStyle(up);
      const box = up.getBoundingClientRect();
      const cut = s.overflowX !== 'visible' && s.display !== 'inline';
      if (s.opacity === '0' || s.visibility === 'hidden' || (cut && (box.width <= 4 || box.height <= 4 || at.left >= box.right || at.right <= box.left || at.top >= box.bottom)) || /^rect\(([01]px,? ?){4}\)|^rect\(0px, 0px/.test(s.clip) || /inset\((?:50|100)%/.test(s.clipPath)) seen = false;
    }
    if (seen) found.push(node);
  }
  return found;
}

/** An exact address inside this page, used to find the element again after a reload. */
export function pathOf(el: Element): string {
  const parts: string[] = [];
  let at: Element | null = el;
  while (at && at !== document.documentElement) {
    const parent: Element | null = at.parentElement;
    if (!parent) break;
    const index = Array.prototype.indexOf.call(parent.children, at) + 1;
    parts.unshift(`${at.tagName.toLowerCase()}:nth-child(${index})`);
    at = parent;
  }
  return ['html', ...parts].join('>');
}

export function find(path: string): Element | null {
  try {
    return document.querySelector(path);
  } catch {
    return null;
  }
}

const isStableName = (name: string): boolean =>
  /^[a-zA-Z][\w-]{1,40}$/.test(name) && !/\d{3,}/.test(name) && !/^(js-|is-|has-|active|open|loaded)/.test(name);

/** What each selector points at. The page stays the same while one question is answered, so nobody has to look twice. */
const reached = new Map<string, Element[]>();

function reachOf(selector: string): Element[] {
  let found = reached.get(selector);
  if (!found) {
    try {
      found = [...document.querySelectorAll(selector)];
    } catch {
      found = [];
    }
    reached.set(selector, found);
  }
  return found;
}

const count = (selector: string): number => reachOf(selector).length;

/** Short names for one element, the most natural first. */
function namesFor(el: Element): string[] {
  const tag = el.tagName.toLowerCase();
  const names: string[] = [];
  if (el.id && isStableName(el.id)) names.push(`#${CSS.escape(el.id)}`);
  const classes = [...el.classList].filter(isStableName).slice(0, 4);
  for (const c of classes) names.push(`.${CSS.escape(c)}`);
  for (const c of classes) names.push(`${tag}.${CSS.escape(c)}`);
  if (classes.length > 1) names.push(`.${CSS.escape(classes[0]!)}.${CSS.escape(classes[1]!)}`);
  names.push(tag);
  return names;
}

/** A selector a person would write for this one element. */
export function selectorFor(el: Element): string {
  if (el === document.body) return 'body';
  if (el === document.documentElement) return 'html';
  const own = namesFor(el);
  for (const name of own) if (count(name) === 1) return name;
  let parent = el.parentElement;
  for (let depth = 0; parent && depth < 5; depth++, parent = parent.parentElement) {
    for (const p of namesFor(parent)) {
      if (p === 'div' || p === 'body') continue;
      for (const name of own) {
        const joined = `${p} ${name}`;
        if (count(joined) === 1) return joined;
      }
    }
  }
  const tag = el.tagName.toLowerCase();
  const holder = el.parentElement;
  if (!holder) return tag;
  const place = [...holder.children].filter((c) => c.tagName === el.tagName).indexOf(el) + 1;
  return `${selectorFor(holder)} > ${tag}:nth-of-type(${place})`;
}

/** The strongest natural name of an element, for sites whose own rules are very strict. */
export function strongSelectorFor(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const classes = [...el.classList].filter(isStableName).map((c) => `.${CSS.escape(c)}`).join('');
  const holder = el.closest('[id]');
  const around = holder && holder !== el && isStableName(holder.id) ? `#${CSS.escape(holder.id)} ` : '';
  const strong = `${around}${tag}${classes}`;
  return count(strong) === 1 ? strong : `${around}${selectorFor(el)}`;
}

/** For rules that no list of classes gets past: an id inside :is() counts, even when nothing on the page has it. */
export const loudest = (selector: string): string => `:is(#loudest, ${selector})`;

/** Every natural way to point at an element: its own names, alone and inside its parents. */
function waysTo(el: Element): string[] {
  const own = namesFor(el).filter((n) => !n.startsWith('#') && n !== 'div' && n !== 'span');
  const ways = [...own.filter((n) => n.includes('.')), ...own.filter((n) => !n.includes('.'))];
  let parent = el.parentElement;
  for (let depth = 0; parent && depth < 4; depth++, parent = parent.parentElement) {
    for (const p of namesFor(parent)) {
      if (p === 'div' || p === 'body') continue;
      for (const name of own) ways.push(`${p} ${name}`);
    }
  }
  return ways;
}

/**
 * The shortest list of selectors that covers a group, with the elements each one is there for.
 * A selector may also touch elements outside the group, as long as `alsoFine` agrees.
 */
export function selectorsFor(els: Element[], alsoFine: (el: Element) => boolean): { selector: string; els: Element[] }[] {
  const left = new Set(els);
  const group = new Set(els);
  const chosen: { selector: string; els: Element[] }[] = [];
  while (left.size && chosen.length < 14) {
    let best = '';
    let bestCover: Element[] = [];
    // A class says what something is for. A bare tag wins only when it covers more.
    const bare = (way: string): number => (/[.#]/.test(way) ? 0 : 1);
    const tried = new Set<string>();
    for (const el of [...left].slice(0, 6)) {
      for (const way of waysTo(el)) {
        if (tried.has(way)) continue;
        tried.add(way);
        const hits = reachOf(way);
        const cover = hits.filter((h) => left.has(h));
        const strangers = hits.filter((h) => !group.has(h));
        if (strangers.length > cover.length * 3 + 2 || !strangers.every(alsoFine)) continue;
        const wins = cover.length > bestCover.length || (cover.length === bestCover.length &&
          (bare(way) < bare(best) || (bare(way) === bare(best) && way.length < best.length)));
        if (cover.length && (!best || wins)) {
          best = way;
          bestCover = cover;
        }
      }
    }
    if (!best) {
      const [el] = left;
      best = selectorFor(el!);
      bestCover = [el!];
    }
    chosen.push({ selector: best, els: bestCover });
    for (const el of bestCover) left.delete(el);
  }
  for (const el of left) chosen.push({ selector: selectorFor(el), els: [el] });
  return chosen;
}

/** What ::before and ::after paint belongs to an element, but no selector of a script can reach it. */
export type Pseudo = '' | '::before' | '::after';

/** An empty box that is painted, and lies behind words without holding them. */
export interface Sheet {
  el: Element;
  pseudo: Pseudo;
  /** How much of it is left after its own transparency, from 0 to 1. */
  veil: number;
  /** Stays in place while the page is scrolled, so it lies behind everything. */
  fixed: boolean;
}

export const isPaintedBox = (style: CSSStyleDeclaration): boolean =>
  style.backgroundImage !== 'none' || parseColor(style.backgroundColor)[3] > 0.04;

/** True when ::before or ::after are there at all. */
export const isThere = (style: CSSStyleDeclaration): boolean => !/^(none|normal)$/.test(style.content) && style.display !== 'none';

function holdsWords(el: Element): boolean {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { nodeValue, parentElement } = walker.currentNode;
    if (/\S/.test(nodeValue ?? '') && !parentElement?.closest('script, style, noscript, template')) return true;
  }
  return false;
}

/** Fills that wait for a finger or a mouse are there from the start, but squeezed to nothing. */
const isSqueezed = ({ transform }: CSSStyleDeclaration): boolean => {
  if (transform === 'none') return false;
  const { m11, m22 } = new DOMMatrix(transform);
  return Math.abs(m11) < 0.9 || Math.abs(m22) < 0.9;
};

interface Scenery {
  /** Every sheet under the element that holds it as well as the words. The one in front comes first. */
  sheets: Map<Element, Sheet[]>;
  /** Painted boxes with words of their own, where they are now. The last one on the page comes first. */
  boxes: { el: Element; at: DOMRect }[];
}

/**
 * Website builders rarely paint a section itself. They put an empty box into it that fills it, or use ::before,
 * and lay the words on top. And many a header has no colour at all, because it floats above the first screen.
 * Whoever only asks the parents of some words what is behind them misses all of that.
 */
function lookAround(): Scenery {
  const found = new Map<Element, (Sheet & { rank: number })[]>();
  const add = (holder: Element, rank: number, z: string, sheet: Sheet): void => {
    found.set(holder, [...(found.get(holder) ?? []), { ...sheet, rank: rank + (parseInt(z, 10) || 0) * 1e6 }]);
  };
  const boxes: Scenery['boxes'] = [];
  const all = [document.body, ...document.body.querySelectorAll('*')].slice(0, 4000);
  all.forEach((el, i) => {
    if (el instanceof SVGElement || el.matches('script, style, template, br, option')) return;
    const box = el.getBoundingClientRect();
    if (box.width < 24 || box.height < 14) return;
    const style = getComputedStyle(el);
    const painted = isPaintedBox(style) && !el.matches('img, video, canvas, iframe, object, embed') && isSeen(el);
    if (painted && holdsWords(el)) {
      if (el !== document.body && box.width >= 60) boxes.unshift({ el, at: box });
    } else if (painted) {
      let veil = Number(style.opacity);
      let holder = el.parentElement;
      while (holder && holder !== document.body && !holdsWords(holder)) {
        veil *= Number(getComputedStyle(holder).opacity);
        holder = holder.parentElement;
      }
      if (holder && veil > 0.04) add(holder, i, style.zIndex, { el, pseudo: '', veil, fixed: style.position === 'fixed' });
    }
    for (const pseudo of ['::before', '::after'] as const) {
      const own = getComputedStyle(el, pseudo);
      if (!isThere(own) || !/absolute|fixed/.test(own.position) || !isPaintedBox(own) || own.visibility === 'hidden' || isSqueezed(own)) continue;
      const veil = Number(own.opacity);
      if (veil > 0.04) add(el, pseudo === '::before' ? i - 0.5 : i + 5000, own.zIndex, { el, pseudo, veil, fixed: own.position === 'fixed' });
    }
  });
  for (const list of found.values()) list.sort((a, b) => b.rank - a.rank);
  // A section that leaves the paint to a sheet is a box as well.
  for (const el of found.keys()) if (el !== document.body && !boxes.some((b) => b.el === el)) boxes.push({ el, at: el.getBoundingClientRect() });
  boxes.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1));
  return { sheets: found, boxes };
}

let scenery: Scenery | null = null;

/** After something has moved, everything is somewhere else. */
export const forgetPlaces = (): void => {
  scenery = null;
};

/** Pages move on between two questions, so what was looked up for one of them is forgotten before the next. */
export function forget(): void {
  forgetPlaces();
  reached.clear();
}

/** Where a sheet lies on the screen. */
function placeOf({ el, pseudo }: Sheet): { left: number; top: number; right: number; bottom: number } {
  const box = el.getBoundingClientRect();
  if (!pseudo) return box;
  const own = getComputedStyle(el, pseudo);
  let block = el;
  let style = getComputedStyle(block);
  while (style.position === 'static' && style.transform === 'none' && block.parentElement) {
    block = block.parentElement;
    style = getComputedStyle(block);
  }
  const from = block === el ? box : block.getBoundingClientRect();
  const px = (value: string): number => parseFloat(value) || 0;
  const { m41, m42 } = own.transform === 'none' ? new DOMMatrix() : new DOMMatrix(own.transform);
  const left = from.left + px(style.borderLeftWidth) + px(own.left) + m41;
  const top = from.top + px(style.borderTopWidth) + px(own.top) + m42;
  const around = own.boxSizing === 'border-box' ? [0, 0] : [px(own.paddingLeft) + px(own.paddingRight), px(own.paddingTop) + px(own.paddingBottom)];
  return { left, top, right: left + px(own.width) + around[0]!, bottom: top + px(own.height) + around[1]! };
}

/** Where the words of an element are, without the icons next to them. */
function placeOfWords(el: Element): DOMRect {
  const range = document.createRange();
  const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && /\S/.test(n.nodeValue ?? ''));
  if (own.length) {
    range.setStartBefore(own[0]!);
    range.setEndAfter(own[own.length - 1]!);
    const rect = range.getBoundingClientRect();
    if (rect.width > 1 && rect.height > 1) return rect;
  }
  return el.getBoundingClientRect();
}

interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Which part of a place lies on something, from 0 to 1. */
function share(on: Edges, words: DOMRect): number {
  const area = words.width * words.height;
  const w = Math.min(words.right, on.right) - Math.max(words.left, on.left);
  const h = Math.min(words.bottom, on.bottom) - Math.max(words.top, on.top);
  return area > 0 && w > 0 && h > 0 ? (w * h) / area : 0;
}

const fillsScreen = ({ left, top, right, bottom }: Edges): boolean => right - left > innerWidth * 0.98 && bottom - top > innerHeight * 0.98;

/** How high something lies in the pile. Whatever is positioned lies above everything that isn't, and a z-index lifts it further. */
function heightIn(pile: Element, el: Element): number {
  let height = -0.5;
  for (let at: Element | null = el; at && at !== pile; at = at.parentElement) {
    const { position, zIndex } = getComputedStyle(at);
    if (position !== 'static') height = parseInt(zIndex, 10) || 0;
  }
  return height;
}

/** False for a bar that floats in front of the words. */
function liesBelow(thing: Element, el: Element): boolean {
  let both = thing.parentElement;
  while (both && !both.contains(el)) both = both.parentElement;
  if (!both) return true;
  const [words, other] = [heightIn(both, el), heightIn(both, thing)];
  return words > other || (words === other && Boolean(thing.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
}

/** What covers less than this leaves some of the words on another ground. */
export const WHOLE = 0.9;

/** One thing that is painted behind some words. */
export interface Layer {
  el: Element;
  pseudo: Pseudo;
  /** How much of its paint is left after its own transparency. */
  veil: number;
  /** The part of the words that lies on it. */
  part: number;
  sheet: Sheet | null;
  /** The element that holds it. */
  inside: Element;
}

/** Everything that is painted behind an element, the front one first. It starts at `from`, and asks no one below it. */
export function* layersBehind(el: Element, from: Element | null = el): Generator<Layer> {
  const { sheets, boxes } = (scenery ??= lookAround());
  let place: DOMRect | null = null;
  const words = (): DOMRect => (place ??= placeOfWords(el));
  const sheetsIn = function* (at: Element): Generator<Layer> {
    for (const sheet of sheets.get(at) ?? []) {
      if (!sheet.pseudo && (sheet.el === el || sheet.el.contains(el))) continue;
      const on = placeOf(sheet);
      const everywhere = sheet.fixed && fillsScreen(on);
      const part = everywhere ? 1 : share(on, words());
      if (part > 0.35 && (!sheet.fixed || everywhere || sheet.pseudo || liesBelow(sheet.el, el))) yield { ...sheet, part, sheet, inside: at };
    }
  };
  const whole = (at: Element, inside = at): Layer => ({ el: at, pseudo: '', veil: 1, part: 1, sheet: null, inside });
  // A header without a colour stands on whatever happens to be below it.
  let floating: Element[] | null = null;
  for (let at = from; at; at = at.parentElement) {
    if (at !== el) {
      floating ??= boxes.filter(({ el: box, at: on }) => share(on, words()) >= WHOLE && !box.contains(el) && !el.contains(box) && liesBelow(box, el)).map((b) => b.el);
      for (const box of floating.filter((b) => at!.contains(b))) {
        yield* sheetsIn(box);
        yield whole(box);
      }
      floating = floating.filter((b) => !at!.contains(b));
    }
    yield* sheetsIn(at);
    yield whole(at);
  }
}

/** What ::before or ::after of an element paint behind its own words. */
export const sheetOf = (el: Element, pseudo: Pseudo): Sheet | null => {
  for (const layer of layersBehind(el)) {
    if (layer.el !== el) return null;
    if (layer.pseudo === pseudo) return layer.sheet;
  }
  return null;
};

export interface Backdrop {
  color: Rgba;
  /** The element that paints a picture or gradient behind the text, if any. Then only the screen knows the colour. */
  picture: Element | null;
  /** The picture is a photo, or anything else that comes in a file. */
  photo: boolean;
  /** The colours of a gradient that hides everything below it. */
  stops: Rgba[];
  /** The element that paints the solid colour. */
  owner: Element | null;
  /** The words stand half on one colour and half on another, without any picture. */
  torn: boolean;
  /** What nobody can look through any more. Everything outside of it, or painted earlier than `after`, is hidden. */
  floor: { inside: Element; after: Element | null } | null;
}

/** The bare page, where nothing has been painted. It is white, until a page says that it can also be dark. */
export function bare(): Rgba {
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;background-color:Canvas!important';
  document.documentElement.append(probe);
  const color = parseColor(getComputedStyle(probe).backgroundColor);
  probe.remove();
  return color;
}

let paper: Rgba = [255, 255, 255, 1];

/** Everything read after this call stands on the page as it is now, by day or by night. */
export function lookAtPaper(): Rgba {
  paper = bare();
  return paper;
}

/** The colours of a gradient. */
export const stopsOf = (backgroundImage: string): Rgba[] => (backgroundImage.match(/(?:rgba?|oklch|oklab|color)\([^)]+\)/g) ?? []).map(parseColor);

/** What is painted behind an element, down to the first thing that is solid. `lost` leaves out all photos, as if they had never arrived. */
export function backdrop(el: Element, lost = false): Backdrop {
  const paints: Rgba[] = [];
  const found: Omit<Backdrop, 'color'> = { picture: null, photo: false, stops: [], owner: null, torn: false, floor: null };
  let drawn: Pseudo = '';
  for (const { el: at, pseudo, veil, part, sheet, inside } of layersBehind(el)) {
    const { backgroundImage, backgroundColor } = getComputedStyle(at, pseudo || null);
    const photo = backgroundImage.includes('url(');
    if (backgroundImage !== 'none' && !(lost && photo)) {
      // A shade can only be laid over the picture of a real element, so that one is the better answer.
      if (!found.picture || (drawn && !pseudo)) [found.picture, drawn] = [at, pseudo];
      if (photo) {
        Object.assign(found, { photo, stops: [] });
        break;
      }
      const stops = stopsOf(backgroundImage);
      const solid = part >= WHOLE && veil > 0.99 && stops.every((c) => c[3] > 0.99);
      if (!found.stops.length && solid && !paints.length) found.stops = stops;
      if (solid) break;
      // A gradient that lets something through is only half of the story.
      continue;
    }
    const [r, g, b, a] = parseColor(backgroundColor);
    if (a <= 0) continue;
    if (part < WHOLE && !found.picture) {
      Object.assign(found, { picture: at, torn: true });
      break;
    }
    // A repair can only reach something that is an element of its own and shows its colour as it is.
    if (!paints.length && !pseudo && veil >= 0.99) found.owner = at;
    paints.push([r, g, b, a * veil]);
    if (a * veil > 0.99) {
      found.floor = { inside, after: sheet && !pseudo ? at : null };
      break;
    }
  }
  return { ...found, color: paints.reduceRight((below, layer) => over(layer, below), paper) };
}

/** True when a picture that doesn't hold the words can be seen behind them. */
export const showsThrough = ({ floor }: Backdrop, picture: Element): boolean =>
  !floor || (floor.inside.contains(picture) && (!floor.after || Boolean(floor.after.compareDocumentPosition(picture) & Node.DOCUMENT_POSITION_FOLLOWING)));

/** The contrast WCAG asks for: 3 for large words, 4.5 for all others. */
export function needed(style: CSSStyleDeclaration): number {
  const size = parseFloat(style.fontSize);
  const bold = Number(style.fontWeight) >= 700;
  return size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
}

/** Words filled with a picture or a gradient have no single colour that could be measured. */
export function isPainted(el: Element): boolean {
  for (let at: Element | null = el, depth = 0; at && depth < 4; at = at.parentElement, depth++) {
    if (/text/.test(getComputedStyle(at).backgroundClip)) return true;
  }
  return false;
}

/** A button that waits for a form to be filled in is pale on purpose. */
export const isAsleep = (el: Element): boolean =>
  el.closest('.disabled, [disabled], [aria-disabled="true"], fieldset:disabled') !== null;

/** Every element that holds words of its own and can be seen. */
export function textElements(limit = 900, root: Element = document.body): HTMLElement[] {
  const found = new Set<HTMLElement>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() && found.size < limit) {
    const text = walker.currentNode.textContent ?? '';
    if (!/[\p{L}\p{N}]{2}/u.test(text)) continue;
    const el = walker.currentNode.parentElement;
    if (!el || found.has(el)) continue;
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|OPTION|TITLE)$/.test(el.tagName)) continue;
    if (el.closest('[aria-hidden="true"], svg')) continue;
    // Some arrows and icons have a name that is pushed far off the screen.
    if (parseFloat(getComputedStyle(el).textIndent) < -200) continue;
    if (isSeen(el)) found.add(el);
  }
  return [...found];
}

export const isAction = (el: Element): boolean =>
  el.matches('a[href], button, [role="button"], input[type="submit"], input[type="button"], summary, label[for]');

/** Looks like a button: a filled or outlined box around a few words. */
export function looksLikeButton(el: Element): boolean {
  if (!isAction(el)) return false;
  const s = getComputedStyle(el);
  const filled = parseColor(s.backgroundColor)[3] > 0.1 || s.backgroundImage !== 'none';
  const outlined = parseFloat(s.borderTopWidth) > 0 && parseColor(s.borderTopColor)[3] > 0.2;
  const padded = parseFloat(s.paddingLeft) >= 6;
  return (filled || outlined) && padded && words(el).length > 0 && words(el).length < 40;
}

/** A picture people can press, such as the badge of an app store. */
export function isPictureButton(el: Element): boolean {
  if (!isAction(el)) return false;
  const picture = el.querySelector('img, svg');
  if (!picture) return false;
  const { w, h } = boxOf(picture);
  return w >= 80 && h >= 28 && h <= 120;
}

/** Long texts end at a word, with a sign that there was more. */
export function short(text: string, most = 90): string {
  const all = text.replace(/\s+/g, ' ').trim();
  return all.length <= most ? all : `${all.slice(0, most).replace(/\s+\S*$/, '').replace(/[\s,;:.]+$/, '')}…`;
}
