/** A magnifier on an edge that misses its line. Three pixels are easy to deny until somebody draws the line. */
import type { Box, Finding, Report } from '@site/engine/types';
import { asset } from '../config';
import { h } from './dom';
import { show } from './format';

const ZOOM = 4;

export function loupe(report: Report, finding: Finding): HTMLElement | null {
  const mark = finding.marks.find((m) => m.view === 'phone' && m.after);
  const { before, after } = report.shots.phone;
  if (finding.rule !== 'seam' || !mark?.after || mark.before.y > before.height || mark.after.y > after.height) return null;
  const off = mark.before.x - mark.after.x;
  // Things that are too high or too low have no edge to show here.
  if (Math.abs(off) < 0.9 || Math.abs(off) > 4.5) return null;
  const line = mark.after.x;
  const glass = (name: string, src: string, width: number, box: Box, gap: number): HTMLElement =>
    h('figure', {},
      h('div', { class: 'glass', style: `--zoom:${ZOOM};--x:${line};--y:${box.y}` },
        h('img', { src: asset(src), alt: '', loading: 'lazy', decoding: 'async', style: `width:${width * ZOOM}px` }),
        h('i', { class: `glass-line${gap ? '' : ' is-met'}` }),
        gap ? h('i', { class: 'glass-gap', style: `--from:${Math.min(0, gap)};--wide:${Math.abs(gap)}` }) : null,
        h('b', { class: gap ? 'was' : 'is' }, show(Math.abs(gap), 'px'))),
      h('figcaption', {}, name));
  return h('div', { class: 'loupe', role: 'img', 'aria-label': `The edge, four times larger. As found it is ${show(Math.abs(off), 'px')} away from the line the others start on. Repaired it stands on the line.` },
    glass('As found. The line is where the others start.', before.src, before.width, mark.before, off),
    glass('Repaired.', after.src, after.width, mark.after, 0));
}
