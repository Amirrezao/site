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
  scrollTo(-1e6, at);
  const left = Math.max(0, -scrollX);
  scrollTo(0, at);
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

const count = (selector: string): number => {
  try {
    return document.querySelectorAll(selector).length;
  } catch {
    return 0;
  }
};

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
  return document.querySelectorAll(strong).length === 1 ? strong : `${around}${selectorFor(el)}`;
}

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
export function selectorsFor(
  els: Element[],
  alsoFine: (el: Element) => boolean,
  /** What each selector reaches. Asking for many groups in a row is much faster with one memory for all of them. */
  known = new Map<string, Element[]>(),
): { selector: string; els: Element[] }[] {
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
        let hits = known.get(way);
        if (!hits) {
          try {
            hits = [...document.querySelectorAll(way)];
          } catch {
            hits = [];
          }
          known.set(way, hits);
        }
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

export interface Backdrop {
  color: Rgba;
  /** The element that paints a picture or gradient behind the text, if any. */
  picture: Element | null;
  /** The element that paints the solid colour. */
  owner: Element | null;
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

/** What is painted behind an element, walking up until something solid is found. */
export function backdrop(el: Element): Backdrop {
  const layers: Rgba[] = [];
  let picture: Element | null = null;
  let owner: Element | null = null;
  let at: Element | null = el;
  while (at) {
    const style = getComputedStyle(at);
    if (style.backgroundImage !== 'none' && !picture) {
      picture = at;
      break;
    }
    const c = parseColor(style.backgroundColor);
    if (c[3] > 0) {
      layers.push(c);
      owner ??= at;
      if (c[3] > 0.99) break;
    }
    at = at.parentElement;
  }
  let color: Rgba = paper;
  for (const layer of layers.reverse()) color = over(layer, color);
  return { color, picture, owner };
}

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
