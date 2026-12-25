/**
 * Small numbers on the page, for one picture. A model that looks at it can say "r12" and mean
 * exactly one thing. They are gone before anything else is measured.
 */
import type { Box } from '../types';
import { boxOf, find } from './dom';

const LAYER = 'data-site-marks';

export function hideMarks(): void {
  document.querySelector(`[${LAYER}]`)?.remove();
}

const apart = (a: Box, b: Box): boolean => a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y;

export function showMarks(items: { path: string; id: string }[]): void {
  hideMarks();
  const layer = document.createElement('div');
  layer.setAttribute(LAYER, '');
  layer.style.cssText = 'all:initial;position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
  const taken: Box[] = [];
  for (const { path, id } of items) {
    const el = find(path);
    if (!el) continue;
    const { x, y, w, h } = boxOf(el);
    const label: Box = { x: 0, y: 0, w: 14 + id.length * 10, h: 21 };
    // The label goes into the first corner where it covers no other label.
    const corners = [[x - 2, y - 12], [x + w - label.w + 2, y - 12], [x - 2, y + h - 9], [x + w - label.w + 2, y + h - 9], [x + w / 2, y - 12]];
    const [left, top] = corners.find(([cx, cy]) => taken.every((t) => apart(t, { ...label, x: cx!, y: cy! }))) ?? corners[0]!;
    taken.push({ ...label, x: left!, y: top! });
    const line = document.createElement('div');
    line.style.cssText = `all:initial;position:absolute;left:${x - 1}px;top:${y - 1}px;width:${w + 2}px;height:${h + 2}px;box-sizing:border-box;border:1px solid #d0007a`;
    const tag = document.createElement('div');
    tag.textContent = id;
    tag.style.cssText = `all:initial;position:absolute;left:${Math.max(0, left!)}px;top:${Math.max(0, top!)}px;padding:0 5px;background:#d0007a;color:#fff;font:700 17px/21px Arial,sans-serif;white-space:nowrap`;
    layer.append(line, tag);
  }
  document.documentElement.append(layer);
}
