/**
 * Two things that can be done with a living page without adding anything to it. Threads run under its words:
 * the browser paints them over the text it has already set, so nothing moves. And the page is pulled through
 * from top to bottom, to see where it catches.
 */
import type { Catch, PulledThrough, WordMark } from './contract';
import { luminance } from './color';
import { backdrop, find } from './dom';

/** The colours of the thread, by day and on dark ground. */
const LOOK: Record<WordMark['kind'], [string, string]> = {
  found: ['text-decoration: underline 2px dashed #dc2430', 'text-decoration: underline 2px dashed #ff8f96'],
  mended: ['text-decoration: underline 2px dashed #2447f0', 'text-decoration: underline 2px dashed #a9baff'],
  shown: ['background-color: #ffd21f; color: #1b2340', 'background-color: #ffd21f; color: #1b2340'],
};
const MOST = 1500;

let sheet: CSSStyleSheet | null = null;

/** Every run of letters inside an element. */
function runs(el: Element): Range[] {
  const list: Range[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node && list.length < 80; node = walk.nextNode()) {
    const text = node.nodeValue!;
    const from = text.search(/\S/);
    if (from < 0) continue;
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, text.trimEnd().length);
    list.push(range);
  }
  return list;
}

/** Lays threads under words. Each kind that is named here loses the threads it had. Returns how many pieces of text have one now. */
export function markWords(marks: WordMark[]): number {
  const all = (CSS as unknown as { highlights?: Map<string, Highlight> }).highlights;
  if (!all) return 0;
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(Object.entries(LOOK).flatMap(([kind, looks]) =>
      looks.map((look, i) => `::highlight(site-${kind}${i}) { ${look}; text-underline-offset: 0.2em; text-decoration-skip-ink: none }`)).join('\n'));
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }
  let count = 0;
  for (const { kind, paths } of marks) {
    const lists: [Range[], Range[]] = [[], []];
    for (const path of paths) {
      const el = find(path);
      if (!el || count > MOST) continue;
      const behind = backdrop(el);
      const found = runs(el);
      lists[behind.picture || luminance(behind.color) < 0.18 ? 1 : 0].push(...found);
      count += found.length;
    }
    lists.forEach((ranges, i) => {
      const highlight = new Highlight(...ranges);
      highlight.priority = kind === 'shown' ? 9 : kind === 'found' ? 2 : 1;
      all.set(`site-${kind}${i}`, highlight);
    });
  }
  return count;
}

/** What the browser says about a frame that took too long. Only some browsers write that down. */
interface LongFrame extends PerformanceEntry {
  scripts?: { duration: number; sourceURL: string; forcedStyleAndLayoutDuration: number }[];
}

/** Anything longer than this can be felt under the finger. */
const LONG = 50;

/** Long frames are told to the outermost page only, also when the work was done in a frame inside it. */
function listener(): Window & typeof globalThis {
  try {
    return window.top?.document ? (window.top as Window & typeof globalThis) : window;
  } catch {
    return window;
  }
}

const fileOf = (url: string): string => {
  if (!url || url.split(/[?#]/)[0] === location.href.split(/[?#]/)[0]) return '';
  return url.split(/[?#]/)[0]!.split('/').pop()!.slice(0, 60);
};

/** Scrolls from the top to the bottom at an even pace and notes when the next picture came late. */
export async function pullThrough(ms: number): Promise<PulledThrough> {
  const page = document.scrollingElement!;
  const start = page.scrollTop;
  const next = (): Promise<number> => new Promise(requestAnimationFrame);
  const caught: Catch[] = [];
  const long: LongFrame[] = [];
  const outer = listener();
  const watch = PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')
    ? new outer.PerformanceObserver((list) => long.push(...(list.getEntries() as LongFrame[])))
    : null;
  page.scrollTop = 0;
  for (let i = 0; i < 4; i++) await next();
  watch?.observe({ type: 'long-animation-frame' });
  const far = page.scrollHeight - page.clientHeight;
  const begin = await next();
  let [last, frames] = [begin, 0];
  while (last - begin < ms) {
    page.scrollTop = (far * (last - begin)) / ms;
    const now = await next();
    frames++;
    if (now - last > LONG) caught.push({ at: far ? page.scrollTop / far : 0, ms: Math.round(now - last), script: '', layout: 0, start: last });
    last = now;
  }
  await new Promise((r) => setTimeout(r, 60));
  watch?.disconnect();
  // Every page counts its time from its own beginning.
  const shift = outer.performance.timeOrigin - performance.timeOrigin;
  for (const frame of long) {
    const scripts = [...(frame.scripts ?? [])].sort((a, b) => b.duration - a.duration);
    const from = frame.startTime + shift;
    const mine = caught.find((c) => from < c.start! + c.ms && from + frame.duration > c.start!);
    if (!mine || !scripts[0]) continue;
    mine.script = fileOf(scripts[0].sourceURL) || 'a script in the page';
    mine.layout = Math.round(scripts.reduce((sum, s) => sum + s.forcedStyleAndLayoutDuration, 0));
  }
  page.scrollTop = start;
  return { frames, far, caught: caught.map(({ start: _, ...c }) => c) };
}
