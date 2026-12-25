import axe from 'axe-core';
import { assistantFaults } from './assistant';
import { businessFaults } from './business';
import { contrast, hex, luminance, parseColor, pushApart, type Rgba } from './color';
import {
  backdrop, boxOf, find, fold, isAsleep, isCutAway, isPainted, isPaintedBox, isPictureButton, isSeen, looksLikeButton, needed, ownText, pageBox, pathOf, showsThrough, textElements, viewWidth, words, zoom,
} from './dom';
import { designFaults, edgeContrast } from './design';
import { errands } from './errands';
import { hiddenLinks, photoGone } from './eyes';
import { wrongLanguage } from './language';
import { seams } from './seams';
import { stretch } from './stretch';
import type { Box, View } from '../types';
import { plainPhone } from './phone';
import type { Health, PhotoReading, PictureWords, RawIssue, RawNode, Reading } from './contract';

/** Below this, a phone shows a desktop page made small, not a page for phones. */
const SHRUNK = 0.9;

const node = (el: Element, value?: number, data?: RawNode['data']): RawNode => ({
  path: pathOf(el),
  box: boxOf(el),
  text: (words(el) || el.getAttribute('alt') || el.getAttribute('src')?.split('/').pop() || '').slice(0, 90),
  ...(value === undefined ? {} : { value: Math.round(value * 100) / 100 }),
  ...(data ? { data } : {}),
});

/** Groups what was found under one rule, and drops the rule when nothing was. */
class Findings {
  private readonly byRule = new Map<string, RawNode[]>();

  add(rule: string, item: RawNode): void {
    const list = this.byRule.get(rule);
    if (list) list.push(item);
    else this.byRule.set(rule, [item]);
  }

  drop(...rules: string[]): void {
    for (const rule of rules) this.byRule.delete(rule);
  }

  list(): RawIssue[] {
    return [...this.byRule].map(([rule, nodes]) => ({ rule, nodes }));
  }
}

const AXE_RULES = [
  'color-contrast',
  'target-size',
  'image-alt',
  'input-image-alt',
  'label',
  'select-name',
  'link-name',
  'button-name',
  'input-button-name',
  'html-has-lang',
  'meta-viewport',
  'frame-title',
] as const;

async function runAxe(out: Findings, rules: readonly string[]): Promise<void> {
  const result = await axe.run(document, {
    runOnly: { type: 'rule', values: [...rules] },
    rules: { 'target-size': { enabled: rules.includes('target-size') } },
    resultTypes: ['violations'],
    selectors: false,
    elementRef: true,
    xpath: false,
  });
  for (const v of result.violations) {
    for (const n of v.nodes) {
      const el = (n as unknown as { element?: Element }).element;
      if (!el) continue;
      if (v.id === 'html-has-lang' || v.id === 'meta-viewport') {
        out.add(v.id, node(el));
        continue;
      }
      if (!isSeen(el)) continue;
      if (v.id === 'color-contrast') {
        const d = [...n.any, ...n.all][0]?.data as
          | { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string }
          | undefined;
        if (!d?.contrastRatio || !d.fgColor || !d.bgColor || isPainted(el) || isAsleep(el)) continue;
        out.add('contrast', node(el, d.contrastRatio, {
          fg: d.fgColor,
          bg: d.bgColor,
          need: parseFloat(d.expectedContrastRatio ?? '4.5'),
        }));
      } else if (v.id === 'target-size') {
        const b = boxOf(el);
        out.add('tap-tiny', node(el, Math.min(b.w, b.h)));
      } else {
        out.add(v.id, node(el));
      }
    }
  }
}

/**
 * axe leaves out words it is not sure about, for example when a box next to them touches theirs.
 * If a neighbour of the same kind, in the same colours, is too pale, these are too.
 */
function addTwins(out: Findings): void {
  const pale = out.list().find((i) => i.rule === 'contrast')?.nodes.slice(0, 20) ?? [];
  const known = new Set(pale.map((n) => n.path));
  for (const n of pale) {
    const el = find(n.path);
    if (!el) continue;
    const behind = backdrop(el);
    const ink = getComputedStyle(el).color;
    const names = [...el.classList].map((c) => `.${CSS.escape(c)}`).join('');
    const kin = names ? document.querySelectorAll(`${el.tagName}${names}`) : (el.parentElement?.children ?? []);
    for (const other of [...kin].slice(0, 40)) {
      if (other.tagName !== el.tagName || other.className !== el.className || known.has(pathOf(other))) continue;
      const style = getComputedStyle(other);
      const under = backdrop(other);
      if (style.color !== ink || under.picture || behind.picture || hex(under.color) !== hex(behind.color)) continue;
      if (!isSeen(other) || !ownText(other) || isAsleep(other)) continue;
      const twin = node(other, n.value, { fg: hex(parseColor(style.color)), bg: hex(under.color), need: needed(style) });
      if ((twin.value ?? 21) >= needed(style)) continue;
      known.add(twin.path);
      out.add('contrast', twin);
    }
  }
}

interface Picture {
  el: Element;
  box: Box;
}

function pictures(): Picture[] {
  const all: Picture[] = [];
  for (const el of document.querySelectorAll('img, picture, video, canvas')) {
    if (el.tagName === 'PICTURE') continue;
    if (!isSeen(el)) continue;
    const box = boxOf(el);
    if (box.w * box.h > 9000) all.push({ el, box });
  }
  return all;
}

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Tight boxes around the words themselves, so an empty right half of a column is not measured. */
export function wordsBox(el: Element): Box {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rect = range.getBoundingClientRect();
  return rect.width > 1 ? pageBox(rect) : boxOf(el);
}

/** Words that sit on a photo or a gradient: their contrast can only be read from the painted pixels. */
export function wordsOnPictures(limit: number, lowest: number): PictureWords[] {
  const pics = pictures();
  const out: PictureWords[] = [];
  for (const el of textElements()) {
    if (out.length >= limit) break;
    const box = wordsBox(el);
    if (box.y > lowest || isPainted(el)) continue;
    const style = getComputedStyle(el);
    // A button brings its own ground along, unless it is only an outline.
    if (looksLikeButton(el) && isPaintedBox(style)) continue;
    const behind = backdrop(el);
    const source =
      (behind.torn ? null : behind.picture) ??
      pics.find(
        (p) =>
          !el.contains(p.el) &&
          showsThrough(behind, p.el) &&
          overlap(p.box, box) > box.w * box.h * 0.6,
      )?.el;
    if (!source || isCutAway(el)) continue;
    if (parseFloat(style.fontSize) < 9) continue;
    out.push({
      ...node(el, undefined, { fg: hex(parseColor(style.color)), picture: pathOf(source) }),
      box,
      need: needed(style),
    });
  }
  return out;
}

/** Looks up all photos once, and then tells for anything on the page whether it lies on one of them. What ::after paints lies on `el` itself. */
export function photosBehind(): (el: Element, on?: Element | null) => boolean {
  const pics = pictures();
  return (el, on = el.parentElement) => {
    const behind = backdrop(on ?? el);
    if (behind.photo) return true;
    const box = boxOf(el);
    return pics.some((p) => p.el !== el && (on === el || !el.contains(p.el)) && showsThrough(behind, p.el) && overlap(p.box, box) > box.w * box.h * 0.6);
  };
}

const VEILS = [0, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.72, 0.8];

/**
 * Reads the contrast of words on a photo from a screenshot taken with the words hidden.
 * The value kept is one that nine out of ten pixels reach.
 */
export async function contrastOnPicture(
  items: { box: Box; fg: string; need: number }[],
  shot: string,
  origin: { x: number; y: number },
  scale: number,
): Promise<PhotoReading[]> {
  const blob = await (await fetch(shot)).blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return items.map(() => ({ value: 21, veil: 0, stronger: '' }));
  pen.drawImage(bitmap, 0, 0);
  return items.map(({ box, fg, need }) => {
    const x = Math.max(0, Math.round((box.x - origin.x) * scale));
    const y = Math.max(0, Math.round((box.y - origin.y) * scale));
    const w = Math.min(bitmap.width - x, Math.round(box.w * scale));
    const h = Math.min(bitmap.height - y, Math.round(box.h * scale));
    if (w < 2 || h < 2) return { value: 21, veil: 0, stronger: '' };
    const data = pen.getImageData(x, y, w, h).data;
    const ink = parseColor(fg);
    const shade = luminance(ink) > 0.35 ? 0 : 255;
    const stride = Math.max(4, Math.floor(data.length / 4 / 3000) * 4);
    const reading = (veil: number, by = ink): { value: number; under: Rgba } => {
      const all: { value: number; under: Rgba }[] = [];
      for (let i = 0; i < data.length; i += stride) {
        const [r, g, b] = [0, 1, 2].map((c) => data[i + c]! * (1 - veil) + shade * veil);
        const under: Rgba = [r!, g!, b!, 1];
        all.push({ value: contrast(by, under), under });
      }
      all.sort((a, b) => a.value - b.value);
      return all[Math.floor(all.length * 0.1)] ?? { value: 21, under: ink };
    };
    const { value, under } = reading(0);
    const stronger = value < need ? pushApart(ink, under, need) : null;
    // Dark words may get darker and light ones lighter, but white words are not turned black.
    const sameSide = stronger && luminance(ink) < luminance(under) === luminance(stronger) < luminance(ink);
    return {
      value: Math.round(value * 100) / 100,
      veil: VEILS.find((v) => reading(v).value >= need + 0.3) ?? 0.8,
      stronger: sameSide && reading(0, stronger).value >= need ? hex(stronger) : '',
    };
  });
}

const GENERIC_TITLE = /^(welcome|home|homepage|untitled|hello|index)\b[\s!.,-]*$|welcome to (our|my|the)\b.*\b(web ?site|site|page|home ?page)|^welcome to\b.{0,40}$/i;

function readingChecks(out: Findings, view: View): void {
  const texts = textElements();
  for (const el of texts) {
    const style = getComputedStyle(el);
    const size = parseFloat(style.fontSize);
    const text = ownText(el);
    const box = wordsBox(el);
    const letters = text.length;
    const lineHeight = style.lineHeight === 'normal' ? size * 1.2 : parseFloat(style.lineHeight);
    const lines = Math.max(1, Math.round(box.h / zoom() / lineHeight));
    if (view === 'phone') {
      if (size < 12 && letters > 1) out.add('text-tiny', node(el, size));
      else if (size < 15 && letters > 90 && lines >= 2) out.add('text-small', node(el, size));
      if (lines >= 3 && letters > 110 && lineHeight / size < 1.32) {
        out.add('lines-tight', node(el, lineHeight / size));
      }
      if (lines >= 7 && style.textAlign === 'center' && letters > 220) out.add('long-centred', node(el, lines));
    } else if (lines >= 2 && letters > 140) {
      const perLine = letters / lines;
      if (perLine > 95) out.add('lines-long', node(el, Math.round(perLine)));
    }
  }
}

function touchChecks(out: Findings): void {
  for (const el of document.querySelectorAll('a[href], button, [role="button"], input, select, textarea')) {
    if (!isSeen(el)) continue;
    const box = boxOf(el);
    const style = getComputedStyle(el);
    if (looksLikeButton(el) && box.h < 40 && box.h >= 24) out.add('tap-small', node(el, box.h));
    if (el.matches('input:not([type="checkbox"], [type="radio"], [type="submit"], [type="button"], [type="hidden"], [type="range"], [type="color"], [type="file"]), select, textarea')) {
      const size = parseFloat(style.fontSize);
      if (size < 16) out.add('input-zoom', node(el, size));
    }
  }
  for (const el of textElements()) {
    const phone = plainPhone(el);
    if (phone) out.add('phone-plain', node(el, undefined, phone));
  }
}

/** Icons need less contrast than words, but they still have to be seen. */
function iconChecks(out: Findings): void {
  for (const el of document.querySelectorAll('a[href], button, [role="button"]')) {
    const svg = el.querySelector('svg');
    if (!svg || words(el) || !isSeen(el)) continue;
    const behind = backdrop(el);
    if (behind.picture) continue;
    const { color } = getComputedStyle(svg);
    // A drawing with colours of its own looks different from what the colour of its words says.
    const follows = [svg, ...svg.querySelectorAll('*')].slice(0, 60).some((shape) => {
      const { fill, stroke } = getComputedStyle(shape);
      return fill === color || stroke === color;
    });
    const ink = parseColor(color);
    const value = contrast(ink, behind.color);
    if (follows && value < 3) out.add('contrast', node(el, value, { fg: hex(ink), bg: hex(behind.color), need: 3 }));
  }
}

/** Anything that pushes the page wider than the screen. */
export function sideways(): { extra: number; nodes: RawNode[] } {
  const doc = document.documentElement;
  const extra = Math.round(Math.max(doc.scrollWidth, document.body.scrollWidth) - viewWidth());
  if (extra <= 1) return { extra: 0, nodes: [] };
  const rtl = getComputedStyle(document.body).direction === 'rtl';
  const guilty: Element[] = [];
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    const out = rtl ? -(r.left + scrollX) : r.right + scrollX - viewWidth();
    if (r.width < 2 || out <= 1) continue;
    if (!el.checkVisibility()) continue;
    let clipped = false;
    for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(up).overflowX)) {
        clipped = true;
        break;
      }
    }
    if (clipped) continue;
    if (guilty.some((g) => g.contains(el) && (rtl ? g.getBoundingClientRect().left <= r.left + 1 : g.getBoundingClientRect().right >= r.right - 1))) continue;
    guilty.push(el);
    if (guilty.length > 12) break;
  }
  const deepest = guilty.filter((g) => !guilty.some((o) => o !== g && g.contains(o)));
  return { extra, nodes: deepest.slice(0, 6).map((el) => node(el, boxOf(el).w)) };
}

function clarityChecks(out: Findings): void {
  const heading = [...document.querySelectorAll('h1')].find(isSeen) ??
    [...document.querySelectorAll('h2, [class*="title" i], [class*="hero" i] p')].find(isSeen);
  if (heading && GENERIC_TITLE.test(words(heading))) out.add('headline-empty', node(heading));

  const first = screen.height;
  const actions = [...document.querySelectorAll('a, button, [role="button"], input[type="submit"]')]
    .filter((el) => (looksLikeButton(el) || isPictureButton(el)) && isSeen(el) && boxOf(el).y < first && boxOf(el).h >= 20 * zoom());
  const search = [...document.querySelectorAll('input')].some((el) => isSeen(el) && boxOf(el).y < first);
  if (!actions.length && !search && document.body.scrollHeight > fold() * 1.4) {
    out.add('no-action', node(heading ?? document.body, 0));
  }
}

const meta = (selector: string): string =>
  document.head.querySelector(selector)?.getAttribute('content')?.trim() ?? '';

function sharingChecks(out: Findings): void {
  const root = node(document.documentElement);
  if (zoom() < SHRUNK) out.add('no-viewport', root);
  if (meta('meta[name="description"]').length < 40) out.add('no-description', root);
  if (!meta('meta[property="og:image"], meta[name="og:image"], meta[name="twitter:image"]')) out.add('no-share-picture', root);
  if (document.title.trim().length < 5 || /^(home|index|untitled|page|new page)$/i.test(document.title.trim())) {
    out.add('no-title', root);
  }
}

/** Other languages make most texts about a third longer. Below that, a page has no room to spare. */
const ROOM = 30;

function stretchChecks(out: Findings): void {
  const { words: long, size } = stretch(true);
  for (const [rule, side, enough] of [['stretch', long, ROOM], ['text-grows', size, 200]] as const) {
    if (side.holds >= enough || !side.tears.length) continue;
    for (const tear of side.tears) {
      const el = find(tear.path);
      if (el) out.add(rule, node(el, side.holds, { kind: tear.kind }));
    }
  }
}

export async function runChecks(view: View): Promise<RawIssue[]> {
  const out = new Findings();
  if (view === 'phone') {
    await runAxe(out, AXE_RULES);
    addTwins(out);
    readingChecks(out, view);
    touchChecks(out);
    iconChecks(out);
    clarityChecks(out);
    sharingChecks(out);
    const off = seams();
    // What sits in a box that misses its seam is off for the same reason.
    const design = designFaults().filter((f) => f.rule !== 'crooked' || !off.some((s) => s.el.contains(f.el)));
    for (const f of [...design, ...businessFaults(), ...off, ...hiddenLinks(), ...photoGone(wordsOnPictures(14, 3400))]) out.add(f.rule, node(f.el, f.value, f.data));
    const strange = wrongLanguage();
    if (strange) out.add('lang-wrong', node(document.documentElement, undefined, strange));
    stretchChecks(out);
    for (const f of assistantFaults()) out.add(f.rule, node(document.documentElement, f.value, f.data));
    const wide = sideways();
    if (wide.extra > 4) {
      for (const n of wide.nodes.length ? wide.nodes : [node(document.body)]) {
        out.add('sideways', { ...n, value: wide.extra });
      }
    }
    // On a shrunken desktop page every size is wrong for the same reason. One line repairs it, not twenty.
    if (zoom() < SHRUNK) out.drop('text-tiny', 'text-small', 'input-zoom', 'tap-tiny', 'tap-small', 'sideways', 'crooked', 'seam', 'phone-far', 'hours-far', 'address-far', 'stretch', 'text-grows');
  } else {
    readingChecks(out, view);
  }
  return out.list();
}

/** Reads one kind of value again for elements found earlier. */
export function readAgain(rule: string, paths: string[]): Reading[] {
  const far = /^(phone|hours|address)-far$/.exec(rule)?.[1];
  if (far) {
    const errand = errands().find((e) => e.name === (far === 'phone' ? 'call' : far));
    return paths.map(() => ({ box: errand?.box ?? null, value: errand?.screens ?? null, need: 0 }));
  }
  if (rule === 'stretch' || rule === 'text-grows') {
    const { words: long, size } = stretch();
    return paths.map(() => ({ box: null, value: rule === 'stretch' ? long.holds : size.holds, need: 0 }));
  }
  if (rule === 'seam') {
    const left = seams();
    return paths.map((path) => {
      const el = find(path);
      return { box: el ? boxOf(el) : null, value: left.find((s) => s.el === el)?.value ?? 0, need: 0 };
    });
  }
  return paths.map((path) => {
    const el = find(path);
    if (!el) return { box: null, value: null, need: 0 };
    const box = boxOf(el);
    const style = getComputedStyle(el);
    const size = parseFloat(style.fontSize);
    let value: number | null = null;
    if (rule === 'contrast') {
      const b = backdrop(el);
      value = b.picture ? null : contrast(parseColor(style.color), b.color);
    } else if (rule === 'tap-tiny') value = Math.min(box.w, box.h);
    else if (rule === 'tap-small') value = box.h;
    else if (rule === 'text-tiny' || rule === 'text-small' || rule === 'input-zoom') value = size;
    else if (rule === 'button-blends') value = edgeContrast(el);
    else if (rule === 'photo-gone') value = photoGone([{ path, data: { picture: photoOf(el), fg: hex(parseColor(style.color)) } }])[0]?.value ?? standing(el, style);
    else if (rule === 'lines-tight') {
      value = (style.lineHeight === 'normal' ? size * 1.2 : parseFloat(style.lineHeight)) / size;
    } else if (rule === 'lines-long') {
      const lineHeight = style.lineHeight === 'normal' ? size * 1.2 : parseFloat(style.lineHeight);
      value = ownText(el).length / Math.max(1, Math.round(wordsBox(el).h / zoom() / lineHeight));
    }
    return { box, value: value === null ? null : Math.round(value * 100) / 100, need: needed(style) };
  });
}

/** The photo some words were written on. */
const photoOf = (el: Element): string => {
  const { picture } = backdrop(el);
  return picture ? pathOf(picture) : '';
};

/** The contrast of words against the plain colour under their photo. */
function standing(el: Element, style: CSSStyleDeclaration): number {
  const photo = backdrop(el).picture;
  const ground = photo ? parseColor(getComputedStyle(photo).backgroundColor) : backdrop(el).color;
  return contrast(parseColor(style.color), ground);
}

/** How many things sit side by side in menus and bars. When a repair makes one too wide, it drops to the next line. */
function rows(texts: Element[], boxes: Box[]): number {
  let pairs = 0;
  for (let i = 1; i < texts.length; i++) {
    const el = texts[i]!;
    const before = texts[i - 1]!;
    if (!el.closest('nav, header, footer, [class*="nav" i], [class*="menu" i], [class*="bar" i]')) continue;
    if (el.contains(before) || before.contains(el)) continue;
    const a = boxes[i - 1]!;
    const b = boxes[i]!;
    if (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > Math.min(a.h, b.h) * 0.4) pairs++;
  }
  return pairs;
}

export function health(): Health {
  // The bar with the quick links lies on top of the page on purpose.
  const texts = textElements(260).filter((el) => !el.closest('.quick-contact'));
  let clipped = 0;
  const boxes = texts.map((el) => {
    const style = getComputedStyle(el);
    if (/hidden|clip/.test(style.overflowX + style.overflowY) &&
        (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 3)) clipped++;
    return wordsBox(el);
  });
  let collisions = 0;
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]!;
    for (let j = i + 1; j < Math.min(boxes.length, i + 40); j++) {
      const b = boxes[j]!;
      const shared = overlap(a, b);
      if (shared < 24) continue;
      if (texts[i]!.contains(texts[j]!) || texts[j]!.contains(texts[i]!)) continue;
      if (shared > Math.min(a.w * a.h, b.w * b.h) * 0.2) collisions++;
    }
  }
  return { sideways: sideways().extra, clipped, collisions, text: texts.length, rows: rows(texts, boxes) };
}
