/**
 * Seams that miss each other by a hair. One to four pixels are too little to see what is wrong and
 * enough to feel that something is. A ruler finds them in no time.
 */
import type { Spotted } from './design';
import { isSeen } from './dom';

interface Part {
  el: Element;
  r: DOMRect;
}

const LEAST = 0.9;
const MOST = 4.5;

const middle = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)]!;
};

const isOff = (d: number): boolean => Math.abs(d) >= LEAST && Math.abs(d) <= MOST;

/** Children of one holder that stand side by side, or under each other. */
function groups(parts: Part[]): { rows: Part[][]; column: Part[] } {
  const rows: Part[][] = [];
  for (const part of [...parts].sort((a, b) => a.r.left - b.r.left)) {
    const row = rows.find((list) => list.some(({ r }) => Math.min(r.bottom, part.r.bottom) - Math.max(r.top, part.r.top) > Math.min(r.height, part.r.height) * 0.6 && r.right <= part.r.left + 1));
    if (row) row.push(part);
    else rows.push([part]);
  }
  const column = [...parts].sort((a, b) => a.r.top - b.r.top).filter((p, i, all) => i === 0 || p.r.top >= all[i - 1]!.r.bottom - 1);
  return { rows: rows.filter((r) => r.length > 1), column };
}

/** A row can be lined up by its tops, by its middles or by its feet. One of them is enough. */
const LINES: ((r: DOMRect) => number)[] = [(r) => r.top, (r) => r.top + r.height / 2, (r) => r.bottom];

function isLinedUp(parts: Part[]): boolean {
  return LINES.some((line) => {
    const at = middle(parts.map((p) => line(p.r)));
    return parts.every((p) => Math.abs(line(p.r) - at) < LEAST);
  });
}

const alike = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(6, Math.min(a, b) * 0.12);

/** What is out of line, by how much and in which direction. `x` and `y` lead back to the seam. */
export function seams(): Spotted[] {
  const out: Spotted[] = [];
  const seen = new Set<Element>();
  const add = (el: Element, value: number, data: Record<string, string | number>): void => {
    if (seen.has(el) || out.length >= 8) return;
    seen.add(el);
    out.push({ rule: 'seam', el, value: Math.round(value * 10) / 10, data });
  };
  for (const holder of document.body.querySelectorAll('*')) {
    if (holder.children.length < 2 || holder.children.length > 14 || holder.closest('svg, [class*="slide" i], [class*="carousel" i]')) continue;
    const parts = [...holder.children]
      .filter((el) => isSeen(el) && !/^(absolute|fixed)$/.test(getComputedStyle(el).position) && !/^(BR|SCRIPT|STYLE|WBR)$/.test(el.tagName))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width >= 20 && r.height >= 14);
    if (parts.length < 2) continue;
    const { rows, column } = groups(parts);
    for (const row of rows) {
      const same = row.filter((p) => alike(p.r.height, middle(row.map((q) => q.r.height))));
      if (same.length < 3 || isLinedUp(same)) continue;
      const top = middle(same.map((p) => p.r.top));
      // Only one that is out of line among others that agree is a mistake. Anything else is a choice.
      if (same.filter((p) => Math.abs(p.r.top - top) < LEAST).length <= same.length / 2) continue;
      for (const p of same) if (isOff(p.r.top - top)) add(p.el, Math.abs(p.r.top - top), { x: 0, y: Math.round((top - p.r.top) * 10) / 10, side: 'top' });
    }
    // In a column the edges on the left count, but only for things that were meant to start there.
    const blocks = column.filter(({ el }) => !/center|right|end/.test(getComputedStyle(el).textAlign) || el.querySelector('img') !== null);
    if (blocks.length < 3) continue;
    const left = middle(blocks.map((p) => p.r.left));
    const right = middle(blocks.map((p) => p.r.right));
    const onLine = blocks.filter((p) => Math.abs(p.r.left - left) < LEAST).length;
    if (onLine < 2) continue;
    for (const p of blocks) {
      const [l, r] = [p.r.left - left, p.r.right - right];
      if (!isOff(l)) continue;
      add(p.el, Math.abs(l), Math.abs(l - r) <= 1 ? { x: Math.round(-l * 10) / 10, y: 0, side: 'left' } : { x: Math.round(-l * 10) / 10, y: 0, side: 'edge' });
    }
  }
  return out;
}

/** Moves one thing back to its seam. */
export function straighten(el: Element, data: Record<string, string | number>): Record<string, string> {
  const x = Number(data.x ?? 0);
  const y = Number(data.y ?? 0);
  if (data.side === 'edge') {
    const margin = parseFloat(getComputedStyle(el).marginLeft) || 0;
    return { 'margin-left': `${Math.round((margin + x) * 10) / 10}px` };
  }
  return { translate: y ? `${x}px ${y}px` : `${x}px` };
}
