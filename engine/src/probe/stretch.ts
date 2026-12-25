/**
 * Pulls at the page until something tears. Words get longer, the way they do in another language or
 * with a long name in them. Letters get larger, the way many people set them. And the page is turned
 * round for languages that read from right to left. What counts is the first step at which a word is
 * cut off, runs into another one or leaves its box.
 */
import { boxOf, find, isCutAway, isSeen, pathOf, short, textElements, viewWidth, words } from './dom';
import type { Pull, StretchResult, Tear, TearKind } from './contract';

const ARABIC = /\p{Script=Arabic}/u;
/** Arabic letters that never join the next one, so nothing can be drawn out after them. */
const LOOSE = /[اأإآدذرزژوؤةىء]/;
const VOWEL = /[aeiouyäöüàáâãèéêëìíîïòóôõùúûæøåœаеёиоуыэюя]/i;

/** The same words, longer by a share of their own length. Numbers stay as they are. */
export function longer(text: string, by: number): string {
  let owed = 0;
  return text.replace(/[\p{L}\p{M}'’]+/gu, (word) => {
    owed += word.length * by;
    let extra = Math.round(owed);
    owed -= extra;
    if (extra <= 0) return word;
    const letters = [...word];
    if (ARABIC.test(word)) {
      const places = letters.flatMap((c, i) => (i < letters.length - 1 && !LOOSE.test(c) && ARABIC.test(c) && ARABIC.test(letters[i + 1]!) ? [i] : []));
      if (places.length) return drawnOut(letters, places, extra, () => 'ـ');
    }
    let places = letters.flatMap((c, i) => (VOWEL.test(c) ? [i] : []));
    // A capital at the start is not repeated when there is something else to pull at.
    if (places.length > 1 && letters.length > 2 && letters[0] !== letters[0]!.toLowerCase() && letters[1] === letters[1]!.toLowerCase()) places = places.filter((i) => i > 0);
    if (!places.length) places = [letters.length - 1];
    return drawnOut(letters, places, extra, (c) => c.toLowerCase() === c || letters.length === 1 || letters[1] !== letters[1]!.toLowerCase() ? c : c.toLowerCase());
  });
}

function drawnOut(letters: string[], places: number[], extra: number, more: (letter: string) => string): string {
  const times = new Map<number, number>();
  for (let i = 0; i < extra; i++) {
    const at = places[i % places.length]!;
    times.set(at, (times.get(at) ?? 0) + 1);
  }
  return letters.map((c, i) => c + more(c).repeat(times.get(i) ?? 0)).join('');
}

/** How to get the page back to the way it was. */
let back: (() => void)[] = [];

function release(): void {
  for (const step of back.reverse()) step();
  back = [];
}

function pullWords(by: number): void {
  for (const el of textElements(700)) {
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !/\p{L}/u.test(node.textContent ?? '')) continue;
      const was = node.textContent ?? '';
      node.textContent = longer(was, by);
      back.push(() => (node.textContent = was));
    }
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('input[type="submit"], input[type="button"]')) {
    const was = el.value;
    el.value = longer(was, by);
    back.push(() => (el.value = was));
  }
}

function pullSize(times: number): void {
  const all = [...textElements(700), ...document.querySelectorAll<HTMLElement>('input, select, textarea, button')];
  const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
  for (const [i, el] of all.entries()) {
    const was = [el.style.getPropertyValue('font-size'), el.style.getPropertyPriority('font-size')] as const;
    el.style.setProperty('font-size', `${sizes[i]! * times}px`, 'important');
    back.push(() => (was[0] ? el.style.setProperty('font-size', ...was) : el.style.removeProperty('font-size')));
  }
}

function turnRound(): void {
  const root = document.documentElement;
  // Some things wait outside on the left, such as a link for people who use the keyboard. In a page that reads from
  // the right they would wait on the other side. Left where they are, they would make the page miles wide.
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    if (el.getBoundingClientRect().right + scrollX > 0 || !/absolute|fixed/.test(getComputedStyle(el).position)) continue;
    const own = [el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')] as const;
    el.style.setProperty('display', 'none', 'important');
    back.push(() => (own[0] ? el.style.setProperty('display', ...own) : el.style.removeProperty('display')));
  }
  const was = root.getAttribute('dir');
  root.setAttribute('dir', was === 'rtl' ? 'ltr' : 'rtl');
  back.push(() => (was === null ? root.removeAttribute('dir') : root.setAttribute('dir', was)));
}

const scrolls = (style: CSSStyleDeclaration): boolean => /auto|scroll/.test(style.overflowX);
const hides = (style: CSSStyleDeclaration): boolean => /hidden|clip/.test(style.overflowX + style.overflowY);

/** The box people see around some words: a button, a badge, a card with a colour of its own. */
export function boxAround(el: Element): Element | null {
  for (let at: Element | null = el, depth = 0; at && at !== document.body && depth < 4; at = at.parentElement, depth++) {
    const style = getComputedStyle(at);
    if (style.display === 'inline') continue;
    const painted = !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(style.backgroundColor) || parseFloat(style.borderTopWidth) > 0 || style.backgroundImage !== 'none';
    if (painted || hides(style)) return at;
  }
  return null;
}

/** Words in a row that can be pushed sideways may reach past the box around it. */
function slidesInside(el: Element, box: Element): boolean {
  for (let at: Element | null = el; at; at = at.parentElement) {
    if (scrolls(getComputedStyle(at))) return true;
    if (at === box) return false;
  }
  return false;
}

/** What stays on the screen while the page moves lies on a layer of its own, and may cover the rest. */
function layerOf(el: Element): Element | null {
  for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) {
    if (/fixed|sticky/.test(getComputedStyle(at).position)) return at;
  }
  return null;
}

export interface Torn {
  el: HTMLElement;
  kind: TearKind;
}

interface Line {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The lines of some words, as tall as the lines are set and not as the letters could be. */
function linesOf(el: Element, style: CSSStyleDeclaration): Line[] {
  const range = document.createRange();
  range.selectNodeContents(el);
  const set = parseFloat(style.lineHeight);
  const lines: Line[] = [];
  for (const r of range.getClientRects()) {
    if (r.width < 2 || lines.length > 40) continue;
    const spare = set && r.height > set && r.height < set * 1.9 ? (r.height - set) / 2 : 0;
    lines.push({ left: r.left, right: r.right, top: r.top + spare, bottom: r.bottom - spare });
  }
  return lines;
}

const around = (lines: Line[]): Line => ({
  left: Math.min(...lines.map((l) => l.left)),
  top: Math.min(...lines.map((l) => l.top)),
  right: Math.max(...lines.map((l) => l.right)),
  bottom: Math.max(...lines.map((l) => l.bottom)),
});

/** True when a good part of one line lies on a line of somebody else. */
const collide = (one: Line[], other: Line[]): boolean =>
  one.some((a) => other.some((b) => {
    const [x, y] = [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
    return x > 3 && y > 4 && x * y > Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)) * 0.16;
  }));

/** A menu that waits next to the screen is not part of the picture until somebody opens it. */
const waiting = new WeakSet<Element>();

/** Every place where words are cut off, lie on top of each other or stick out of something. */
export function look(root: Element = document.body): Torn[] {
  const wide = viewWidth();
  const out: Torn[] = [];
  const texts: { el: HTMLElement; lines: Line[]; box: Line; layer: Element | null }[] = [];
  for (const el of textElements(500, root)) {
    // The quick links lie on top of the page on purpose, and they can take a second line.
    if (el.closest('.quick-contact') || waiting.has(el)) continue;
    const style = getComputedStyle(el);
    const lines = linesOf(el, style);
    if (!lines.length) continue;
    const r = around(lines);
    // Words below the edge of a frame can't lie on top of anything.
    if (!isCutAway(el)) texts.push({ el, lines, box: r, layer: layerOf(el) });
    let kind: TearKind | null = null;
    // Downwards only the lines count. Empty room below them may be cut off without anybody noticing.
    if (hides(style) && (el.scrollWidth > el.clientWidth + 2 || r.bottom > el.getBoundingClientRect().bottom + 2)) kind = 'cut';
    for (let at = el.parentElement, depth = 0; !kind && at && at !== document.body && depth < 6; at = at.parentElement, depth++) {
      const s = getComputedStyle(at);
      if (scrolls(s)) break;
      if (!hides(s)) continue;
      const b = at.getBoundingClientRect();
      if (r.right > b.right + 2 || r.left < b.left - 2 || r.bottom > b.bottom + 3) kind = 'cut';
      break;
    }
    if (!kind) {
      const box = boxAround(el);
      if (box && !slidesInside(el, box)) {
        const b = box.getBoundingClientRect();
        if (r.right > b.right + 1.5 || r.left < b.left - 1.5 || r.bottom > b.bottom + 3 || r.top < b.top - 3) kind = 'spill';
      }
    }
    if (!kind && (r.right > wide + 1.5 || r.left < -1.5)) {
      let inside = false;
      for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) if (scrolls(getComputedStyle(at))) inside = true;
      if (!inside) kind = 'out';
    }
    if (kind) out.push({ el, kind });
  }
  for (const [i, a] of texts.entries()) {
    for (const b of texts.slice(i + 1, i + 24)) {
      if (a.layer !== b.layer || a.box.right < b.box.left || b.box.right < a.box.left || a.box.bottom < b.box.top || b.box.bottom < a.box.top) continue;
      if (a.el.contains(b.el) || b.el.contains(a.el) || out.some((t) => t.el === b.el) || !collide(a.lines, b.lines)) continue;
      out.push({ el: b.el, kind: 'over' });
    }
  }
  return out;
}

const keyOf = (t: Torn): string => `${pathOf(t.el)}|${t.kind}`;

/** What is already torn before anybody pulls. That is a fault of its own and does not count here. */
let before: Set<string> | null = null;

const noteBefore = (): void => {
  if (before) return;
  for (const el of textElements(500)) {
    const { left, right } = el.getBoundingClientRect();
    if (left >= viewWidth() - 1 || right <= 1) waiting.add(el);
  }
  before = new Set(look().map(keyOf));
};

const describe = (torn: Torn[]): Tear[] =>
  torn.slice(0, 12).map(({ el, kind }) => ({ kind, path: pathOf(el), box: boxOf(el), text: short(words(el), 60) }));

const WORDS = [10, 20, 30, 40, 60, 80, 100];
const SIZES = [115, 130, 150, 175, 200];

function pulled(pull: Pull): Torn[] {
  release();
  if (pull.words) pullWords(pull.words / 100);
  if (pull.size && pull.size !== 100) pullSize(pull.size / 100);
  if (pull.turned) turnRound();
  return look().filter((t) => !before!.has(keyOf(t)));
}

/** Holds the page at one step, for a picture or for somebody who wants to see it. `{}` lets go again. */
export function pullPage(pull: Pull): Tear[] {
  release();
  noteBefore();
  return pull.words || pull.turned || (pull.size && pull.size !== 100) ? describe(pulled(pull)) : [];
}

/** The share of the words that grow when somebody chooses larger text in the settings of the browser. */
function follow(): number {
  const texts = textElements(500);
  const was = texts.map((el) => parseFloat(getComputedStyle(el).fontSize));
  const root = document.documentElement;
  const own = [root.style.getPropertyValue('font-size'), root.style.getPropertyPriority('font-size')] as const;
  const now = parseFloat(getComputedStyle(root).fontSize);
  // A page that nails its root to a number of pixels ignores the setting, however its words are sized.
  const nailed = [...document.styleSheets].some((sheet) => {
    try {
      return [...sheet.cssRules].some((rule) => rule instanceof CSSStyleRule && /(^|,)\s*(html|:root)\s*(,|$)/.test(rule.selectorText) && /px/.test(rule.style.fontSize));
    } catch {
      return false;
    }
  });
  root.style.setProperty('font-size', `${now * 1.5}px`, 'important');
  let all = 0;
  let grown = 0;
  for (const [i, el] of texts.entries()) {
    const letters = words(el).length;
    all += letters;
    if (parseFloat(getComputedStyle(el).fontSize) > was[i]! * 1.2) grown += letters;
  }
  if (own[0]) root.style.setProperty('font-size', ...own);
  else root.style.removeProperty('font-size');
  return nailed || !all ? 0 : Math.round((grown / all) * 100);
}

let last: StretchResult | null = null;

/** Pulls step by step. The page is back to normal afterwards. */
export function stretch(again = false): StretchResult {
  if (last && !again) return last;
  release();
  before = null;
  noteBefore();
  const start = performance.now();
  const run = (steps: number[], pull: (step: number) => Pull): { steps: { at: number; tears: number }[]; holds: number; from: Tear[] } => {
    const done: { at: number; tears: number }[] = [];
    let holds = 0;
    let whole = true;
    const from = new Map<string, Torn>();
    for (const at of steps) {
      // Very long pages get fewer steps, so nobody has to wait for this.
      if (performance.now() - start > 2600) break;
      const torn = pulled(pull(at));
      done.push({ at, tears: torn.length });
      if (torn.length) whole = false;
      else if (whole) holds = at;
      for (const t of torn) if (!from.has(keyOf(t))) from.set(keyOf(t), t);
    }
    return { steps: done, holds, from: describe([...from.values()]) };
  };
  const byWords = run(WORDS, (at) => ({ words: at }));
  const bySize = run(SIZES, (at) => ({ size: at }));
  const turned = pulled({ turned: true });
  release();
  last = {
    words: { steps: byWords.steps, holds: byWords.holds, tears: byWords.from },
    size: { steps: bySize.steps, holds: bySize.steps.length && bySize.holds === 0 ? 100 : bySize.holds, tears: bySize.from },
    turned: turned.length,
    follow: follow(),
    opted: document.head.querySelector('meta[name="text-scale" i][content*="scale" i]') !== null,
  };
  return last;
}

/** Breaking a word is the last way out. Where that would already happen at today's size, it is no help. */
function breaksToday(el: Element): boolean {
  const { style } = el as HTMLElement;
  const [own, tall] = [style.overflowWrap, el.getBoundingClientRect().height];
  style.overflowWrap = 'anywhere';
  const breaks = el.getBoundingClientRect().height > tall + 2;
  style.overflowWrap = own;
  return breaks;
}

/** What to change so that the same words fit next time. */
export function mend(el: Element, kind: string): { target: Element; decls: Record<string, string> }[] {
  const out: { target: Element; decls: Record<string, string> }[] = [];
  const style = getComputedStyle(el);
  const own: Record<string, string> = {};
  if (/nowrap|pre$/.test(style.whiteSpace)) own['white-space'] = 'normal';
  if ((kind === 'out' || kind === 'spill') && !breaksToday(el)) own['overflow-wrap'] = 'anywhere';
  const fixed = (at: Element, side: 'width' | 'height'): boolean => /px|r?em|v[wh]/.test(String((at as HTMLElement).computedStyleMap().get(side)));
  const box = boxAround(el);
  for (const target of new Set([el, box].filter((e): e is Element => e !== null))) {
    if (target.matches('img, svg, input, select, textarea')) continue;
    const s = getComputedStyle(target);
    const decls: Record<string, string> = target === el ? own : {};
    if (fixed(target, 'height')) {
      decls.height = 'auto';
      decls['min-height'] = `${Math.round(target.getBoundingClientRect().height)}px`;
    }
    if (fixed(target, 'width')) {
      decls.width = 'auto';
      decls['min-width'] = `min(${Math.round(target.getBoundingClientRect().width)}px, 100%)`;
      decls['max-width'] = '100%';
    }
    if (hides(s) && target.querySelector('img, video') === null) {
      decls.overflow = 'visible';
      if (s.textOverflow === 'ellipsis') decls['text-overflow'] = 'clip';
      if (s.maxHeight !== 'none') decls['max-height'] = 'none';
    }
    if (Object.keys(decls).length) out.push({ target, decls });
  }
  // Things in a row need leave to drop to the next line.
  for (let at = el.parentElement, depth = 0; at && at !== document.body && depth < 3; at = at.parentElement, depth++) {
    const s = getComputedStyle(at);
    if (/flex/.test(s.display) && /row/.test(s.flexDirection) && s.flexWrap === 'nowrap' && at.children.length > 1) {
      out.push({ target: at, decls: { 'flex-wrap': 'wrap' } });
      break;
    }
  }
  if (kind === 'over') {
    const size = parseFloat(style.fontSize);
    const line = parseFloat(style.lineHeight);
    if (/px/.test(String((el as HTMLElement).computedStyleMap().get('line-height'))) && line) out.push({ target: el, decls: { 'line-height': String(Math.max(1.15, Math.round((line / size) * 100) / 100)) } });
  }
  return out;
}

export const tornBy = (issue: { path: string; kind: string }[]): { el: Element; kind: string }[] =>
  issue.flatMap(({ path, kind }) => {
    const el = find(path);
    return el && isSeen(el) ? [{ el, kind }] : [];
  });
